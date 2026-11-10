const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { validationResult } = require('express-validator');
const { queryPool: pool } = require('../config/db');
const { getImageExtension } = require('../middleware/product-image-upload');

const uploadDirectory = path.join(__dirname, '..', 'public', 'uploads');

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

async function saveImage(file) {
  if (!file) {
    return null;
  }

  const extension = getImageExtension(file);
  const filename = `${randomUUID()}${extension}`;
  const absolutePath = path.join(uploadDirectory, filename);
  await fs.mkdir(uploadDirectory, { recursive: true });
  await fs.writeFile(absolutePath, file.buffer, { flag: 'wx' });

  return {
    filename,
    url: `/uploads/${filename}`,
    absolutePath
  };
}

async function removeImage(imagePath) {
  if (!imagePath || !/^\/uploads\/[a-f0-9-]+\.(jpg|png|webp)$/i.test(imagePath)) {
    return;
  }

  try {
    await fs.unlink(path.join(uploadDirectory, path.basename(imagePath)));
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('Unable to remove a product image file:', error);
    }
  }
}

function productInput(req) {
  const { categoryId, name, description, quantity, quantityUnit, pricePerUnit, state, localGovernmentArea } = req.body;
  return {
    categoryId,
    name,
    description,
    quantity,
    quantityUnit,
    pricePerUnit,
    state,
    localGovernmentArea: localGovernmentArea || null
  };
}

async function listCategories(req, res, next) {
  try {
    const [categories] = await pool.execute(
      'SELECT id, name, group_name AS `group` FROM categories WHERE is_active = TRUE ORDER BY group_name, name'
    );
    res.json({ categories });
  } catch (error) {
    next(error);
  }
}

async function listSellerProducts(req, res, next) {
  try {
    const [products] = await pool.execute(
      `SELECT p.id, p.category_id AS categoryId, c.name AS category, p.name, p.description,
              p.quantity, p.quantity_unit AS quantityUnit, p.price_per_unit AS pricePerUnit,
              p.currency, p.state, p.local_government_area AS localGovernmentArea,
              p.status, p.availability, p.created_at AS createdAt, p.updated_at AS updatedAt,
              (SELECT pi.image_path FROM product_images pi
               WHERE pi.product_id = p.id ORDER BY pi.display_order, pi.id LIMIT 1) AS imageUrl
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.seller_id = ?
       ORDER BY p.created_at DESC, p.id DESC`,
      [req.user.id]
    );
    res.json({ products });
  } catch (error) {
    next(error);
  }
}

async function createProduct(req, res, next) {
  if (sendValidationErrors(req, res)) {
    return;
  }

  let savedImage;
  let connection;
  let transactionStarted = false;

  try {
    savedImage = await saveImage(req.file);
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [categories] = await connection.execute(
      'SELECT id, name FROM categories WHERE id = ? AND is_active = TRUE',
      [req.body.categoryId]
    );
    if (categories.length === 0) {
      await connection.rollback();
      transactionStarted = false;
      await removeImage(savedImage && savedImage.url);
      return res.status(400).json({ error: 'Choose an active grains or legumes category.' });
    }

    const input = productInput(req);
    const [result] = await connection.execute(
      `INSERT INTO products
         (seller_id, category_id, name, description, quantity, quantity_unit,
          price_per_unit, state, local_government_area, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [
        req.user.id, input.categoryId, input.name, input.description, input.quantity,
        input.quantityUnit, input.pricePerUnit, input.state, input.localGovernmentArea
      ]
    );

    if (savedImage) {
      await connection.execute(
        'INSERT INTO product_images (product_id, image_path, alt_text) VALUES (?, ?, ?)',
        [result.insertId, savedImage.url, input.name]
      );
    }

    await connection.execute(
      `INSERT INTO notifications (user_id, product_id, type, message)
       SELECT id, ?, 'system', ?
       FROM users
       WHERE role = 'admin' AND is_active = TRUE`,
      [result.insertId, `A new ${categories[0].name} product has been submitted for approval.`]
    );

    await connection.commit();
    transactionStarted = false;
    res.status(201).json({
      product: { id: String(result.insertId), ...input, status: 'pending', availability: 'available', imageUrl: savedImage?.url || null }
    });
  } catch (error) {
    if (transactionStarted && connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Unable to roll back product creation:', rollbackError);
      }
    }
    await removeImage(savedImage && savedImage.url);
    next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function updateProduct(req, res, next) {
  if (sendValidationErrors(req, res)) {
    return;
  }

  let savedImage;
  let oldImagePaths = [];
  let connection;
  let transactionStarted = false;

  try {
    savedImage = await saveImage(req.file);
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [existing] = await connection.execute(
      `SELECT p.id, p.availability,
              (SELECT pi.image_path FROM product_images pi
               WHERE pi.product_id = p.id ORDER BY pi.display_order, pi.id LIMIT 1) AS imagePath
       FROM products p
       WHERE p.id = ? AND p.seller_id = ?
       FOR UPDATE`,
      [req.params.id, req.user.id]
    );

    if (existing.length === 0) {
      await connection.rollback();
      transactionStarted = false;
      await removeImage(savedImage && savedImage.url);
      return res.status(404).json({ error: 'Product listing was not found.' });
    }

    const [categories] = await connection.execute(
      'SELECT id FROM categories WHERE id = ? AND is_active = TRUE',
      [req.body.categoryId]
    );
    if (categories.length === 0) {
      await connection.rollback();
      transactionStarted = false;
      await removeImage(savedImage && savedImage.url);
      return res.status(400).json({ error: 'Choose an active grains or legumes category.' });
    }

    const input = productInput(req);
    await connection.execute(
      `UPDATE products
       SET category_id = ?, name = ?, description = ?, quantity = ?, quantity_unit = ?,
           price_per_unit = ?, state = ?, local_government_area = ?, status = 'pending'
       WHERE id = ? AND seller_id = ?`,
      [
        input.categoryId, input.name, input.description, input.quantity, input.quantityUnit,
        input.pricePerUnit, input.state, input.localGovernmentArea, req.params.id, req.user.id
      ]
    );

    if (savedImage) {
      const [images] = await connection.execute(
        'SELECT image_path AS imagePath FROM product_images WHERE product_id = ?',
        [req.params.id]
      );
      oldImagePaths = images.map((image) => image.imagePath);
      await connection.execute('DELETE FROM product_images WHERE product_id = ?', [req.params.id]);
      await connection.execute(
        'INSERT INTO product_images (product_id, image_path, alt_text) VALUES (?, ?, ?)',
        [req.params.id, savedImage.url, input.name]
      );
    }

    await connection.commit();
    transactionStarted = false;
    for (const imagePath of oldImagePaths) {
      await removeImage(imagePath);
    }
    res.json({
      product: {
        id: String(req.params.id),
        ...input,
        status: 'pending',
        availability: existing[0].availability,
        imageUrl: savedImage?.url || existing[0].imagePath
      }
    });
  } catch (error) {
    if (transactionStarted && connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Unable to roll back product update:', rollbackError);
      }
    }
    await removeImage(savedImage && savedImage.url);
    next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function updateAvailability(req, res, next) {
  if (sendValidationErrors(req, res)) {
    return;
  }

  try {
    const [result] = await pool.execute(
      'UPDATE products SET availability = ? WHERE id = ? AND seller_id = ?',
      [req.body.availability, req.params.id, req.user.id]
    );

    if (result.affectedRows === 0) {
      const [rows] = await pool.execute(
        'SELECT id FROM products WHERE id = ? AND seller_id = ?',
        [req.params.id, req.user.id]
      );
      if (rows.length === 0) {
        return res.status(404).json({ error: 'Product listing was not found.' });
      }
    }

    res.json({ id: String(req.params.id), availability: req.body.availability });
  } catch (error) {
    next(error);
  }
}

async function deleteProduct(req, res, next) {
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
      'SELECT id FROM products WHERE id = ? AND seller_id = ? FOR UPDATE',
      [req.params.id, req.user.id]
    );

    if (products.length === 0) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'Product listing was not found.' });
    }

    const [images] = await connection.execute(
      'SELECT image_path AS imagePath FROM product_images WHERE product_id = ?',
      [req.params.id]
    );
    await connection.execute(
      'DELETE FROM products WHERE id = ? AND seller_id = ?',
      [req.params.id, req.user.id]
    );
    await connection.commit();
    transactionStarted = false;
    for (const image of images) {
      await removeImage(image.imagePath);
    }
    res.status(204).end();
  } catch (error) {
    if (transactionStarted && connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Unable to roll back product deletion:', rollbackError);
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
  listCategories,
  listSellerProducts,
  createProduct,
  updateProduct,
  updateAvailability,
  deleteProduct
};
