const { validationResult } = require('express-validator');
const { queryPool: pool } = require('../config/db');
const { getProductImageUrl } = require('../services/product-image-storage');

function sendValidationErrors(req, res) {
  const errors = validationResult(req);
  if (errors.isEmpty()) {
    return false;
  }

  res.status(400).json({
    error: 'Please correct the highlighted fields.',
    details: errors.array().map(({ path, msg }) => ({ field: path, message: msg }))
  });
  return true;
}

async function createInquiry(req, res, next) {
  if (sendValidationErrors(req, res)) {
    return;
  }

  let connection;
  let transactionStarted = false;

  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [products] = await connection.execute(
      `SELECT p.id, p.seller_id AS sellerId, p.name, s.full_name AS sellerName
       FROM products p
       JOIN users s ON s.id = p.seller_id AND s.is_active = TRUE
       JOIN categories c ON c.id = p.category_id AND c.is_active = TRUE
       WHERE p.id = ?
         AND p.status = 'approved'
         AND p.availability = 'available'
       FOR UPDATE`,
      [req.params.productId]
    );

    if (products.length === 0) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'This product is no longer available for inquiries.' });
    }

    if (String(products[0].sellerId) === String(req.user.id)) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(403).json({ error: 'You cannot send an inquiry to your own listing.' });
    }

    const requestedQuantity = req.body.requestedQuantity || null;
    const [result] = await connection.execute(
      `INSERT INTO inquiries
         (product_id, buyer_id, seller_id, product_name_snapshot,
          buyer_name_snapshot, seller_name_snapshot, requested_quantity, message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        products[0].id,
        req.user.id,
        products[0].sellerId,
        products[0].name,
        req.user.fullName,
        products[0].sellerName,
        requestedQuantity,
        req.body.message
      ]
    );

    await connection.execute(
      `INSERT INTO notifications (user_id, inquiry_id, product_id, type, message)
       VALUES (?, ?, ?, 'new_inquiry', ?)`,
      [
        products[0].sellerId,
        result.insertId,
        products[0].id,
        `You received a new inquiry about ${products[0].name}.`
      ]
    );

    await connection.commit();
    transactionStarted = false;
    res.status(201).json({
      inquiry: {
        id: String(result.insertId),
        productId: String(products[0].id),
        productName: products[0].name,
        requestedQuantity,
        message: req.body.message,
        status: 'new'
      }
    });
  } catch (error) {
    if (transactionStarted && connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Unable to roll back inquiry creation:', rollbackError);
      }
    }
    next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function listBuyerInquiries(req, res, next) {
  try {
    const [inquiries] = await pool.execute(
      `SELECT i.id, i.product_id AS productId, i.product_name_snapshot AS productName,
              i.requested_quantity AS requestedQuantity, i.message, i.seller_response AS sellerResponse,
              i.status, i.created_at AS createdAt, i.updated_at AS updatedAt,
              COALESCE(u.full_name, i.seller_name_snapshot) AS sellerName,
              p.state, p.local_government_area AS localGovernmentArea,
              (SELECT pi.image_path FROM product_images pi
               WHERE pi.product_id = i.product_id ORDER BY pi.display_order, pi.id LIMIT 1) AS imageUrl
       FROM inquiries i
       LEFT JOIN users u ON u.id = i.seller_id
       LEFT JOIN products p ON p.id = i.product_id
       WHERE i.buyer_id = ?
       ORDER BY i.created_at DESC, i.id DESC`,
      [req.user.id]
    );
    const inquiriesWithSignedImages = await Promise.all(inquiries.map(async (inquiry) => ({
      ...inquiry,
      imageUrl: await getProductImageUrl(inquiry.imageUrl)
    })));
    res.json({ inquiries: inquiriesWithSignedImages });
  } catch (error) {
    next(error);
  }
}

async function listSellerInquiries(req, res, next) {
  try {
    const [inquiries] = await pool.execute(
      `SELECT i.id, i.product_id AS productId, i.product_name_snapshot AS productName,
              i.requested_quantity AS requestedQuantity, i.message, i.seller_response AS sellerResponse,
              i.status, i.created_at AS createdAt, i.updated_at AS updatedAt,
              COALESCE(u.full_name, i.buyer_name_snapshot) AS buyerName,
              u.email AS buyerEmail, u.phone AS buyerPhone,
              p.quantity_unit AS quantityUnit
       FROM inquiries i
       LEFT JOIN users u ON u.id = i.buyer_id
       LEFT JOIN products p ON p.id = i.product_id
       WHERE i.seller_id = ?
       ORDER BY FIELD(i.status, 'new', 'responded', 'closed'), i.created_at DESC, i.id DESC`,
      [req.user.id]
    );
    res.json({ inquiries });
  } catch (error) {
    next(error);
  }
}

async function updateSellerInquiry(req, res, next) {
  if (sendValidationErrors(req, res)) {
    return;
  }

  let connection;
  let transactionStarted = false;

  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [inquiries] = await connection.execute(
      `SELECT id, buyer_id AS buyerId, product_id AS productId, product_name_snapshot AS productName,
              status, seller_response AS sellerResponse
       FROM inquiries
       WHERE id = ? AND seller_id = ?
       FOR UPDATE`,
      [req.params.id, req.user.id]
    );

    if (inquiries.length === 0) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'Inquiry was not found.' });
    }

    const inquiry = inquiries[0];
    const sellerResponse = req.body.status === 'responded' ? req.body.sellerResponse.trim() : null;
    const responseChanged = req.body.status === 'responded'
      && (inquiry.status !== 'responded' || inquiry.sellerResponse !== sellerResponse);
    const statusChanged = inquiry.status !== req.body.status;
    await connection.execute(
      `UPDATE inquiries
       SET status = ?, seller_response = COALESCE(?, seller_response)
       WHERE id = ? AND seller_id = ?`,
      [req.body.status, sellerResponse, req.params.id, req.user.id]
    );

    if (responseChanged || statusChanged) {
      const isFollowUp = inquiry.status === 'responded';
      await connection.execute(
        `INSERT INTO notifications (user_id, inquiry_id, product_id, type, message)
         VALUES (?, ?, ?, 'inquiry_update', ?)`,
        [
          inquiry.buyerId,
          inquiry.id,
          inquiry.productId,
          req.body.status === 'responded'
            ? `${isFollowUp ? 'You have received a new response' : 'A seller has responded'} regarding your ${inquiry.productName} inquiry.`
            : `Your inquiry about ${inquiry.productName} was closed by the seller.`
        ]
      );
    }

    await connection.commit();
    transactionStarted = false;
    res.json({
      inquiry: {
        id: String(inquiry.id),
        status: req.body.status,
        sellerResponse
      }
    });
  } catch (error) {
    if (transactionStarted && connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Unable to roll back inquiry update:', rollbackError);
      }
    }
    next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

module.exports = {
  createInquiry,
  listBuyerInquiries,
  listSellerInquiries,
  updateSellerInquiry
};
