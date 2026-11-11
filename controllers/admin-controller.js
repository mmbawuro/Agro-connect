const fs = require('node:fs/promises');
const path = require('node:path');
const { validationResult } = require('express-validator');
const { queryPool: pool } = require('../config/db');

const uploadDirectory = path.join(__dirname, '..', 'public', 'uploads');
const pageLimit = 50;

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

function readListFilters(query, allowedStatuses) {
  const role = query.role || '';
  const status = query.status || '';
  const search = query.q || '';
  const page = query.page === undefined ? '1' : query.page;

  if (typeof role !== 'string' || (role && !['customer', 'admin'].includes(role))) {
    return { error: 'Choose a valid user role.' };
  }
  if (typeof status !== 'string' || (status && !allowedStatuses.includes(status))) {
    return { error: 'Choose a valid status filter.' };
  }
  if (typeof search !== 'string' || search.length > 100) {
    return { error: 'Search terms must be 100 characters or fewer.' };
  }
  if (typeof page !== 'string' || !/^[1-9]\d{0,5}$/.test(page) || Number(page) > 10000) {
    return { error: 'Page must be a positive whole number up to 10,000.' };
  }

  return { role, status, search: search.trim(), page: Number(page) };
}

function escapeLikeValue(value) {
  return value.replace(/[!%_]/g, '!$&');
}

async function getOverview(req, res, next) {
  try {
    const [[userCounts], [productCounts], [inquiryCounts], [activity]] = await Promise.all([
      pool.execute(
        `SELECT COUNT(*) AS total,
                SUM(role = 'customer') AS customers,
                SUM(role = 'admin') AS administrators,
                SUM(is_active = TRUE) AS active
         FROM users`
      ),
      pool.execute(
        `SELECT COUNT(*) AS total,
                SUM(status = 'pending') AS pending,
                SUM(status = 'approved') AS approved,
                SUM(status = 'rejected') AS rejected
         FROM products`
      ),
      pool.execute(
        `SELECT COUNT(*) AS total, SUM(status = 'new') AS newInquiries
         FROM inquiries`
      ),
      pool.execute(
        `SELECT activityType, description, createdAt
         FROM (
           SELECT 'user' AS activityType,
                  CONCAT('New ', u.role, ' account: ', u.full_name) AS description,
                  u.created_at AS createdAt
           FROM users u
           UNION ALL
           SELECT 'listing' AS activityType,
                  CONCAT('Listing submitted: ', p.name, ' by ', u.full_name) AS description,
                  p.created_at AS createdAt
           FROM products p JOIN users u ON u.id = p.seller_id
           UNION ALL
           SELECT 'inquiry' AS activityType,
                  CONCAT('Purchase inquiry: ', i.product_name_snapshot, ' from ',
                         COALESCE(i.buyer_name_snapshot, u.full_name, 'Deleted account')) AS description,
                  i.created_at AS createdAt
           FROM inquiries i LEFT JOIN users u ON u.id = i.buyer_id
         ) AS recent_activity
         ORDER BY createdAt DESC
         LIMIT 15`
      )
    ]);

    res.json({
      metrics: {
        users: userCounts[0],
        products: productCounts[0],
        inquiries: inquiryCounts[0]
      },
      activity
    });
  } catch (error) {
    next(error);
  }
}

async function listUsers(req, res, next) {
  const filters = readListFilters(req.query, ['active', 'inactive']);
  if (filters.error) {
    return res.status(400).json({ error: filters.error });
  }

  const conditions = [];
  const parameters = [];
  if (filters.role) {
    conditions.push('u.role = ?');
    parameters.push(filters.role);
  }
  if (filters.status) {
    conditions.push('u.is_active = ?');
    parameters.push(filters.status === 'active');
  }
  if (filters.search) {
    conditions.push("(u.full_name LIKE ? ESCAPE '!' OR u.email LIKE ? ESCAPE '!' OR u.phone LIKE ? ESCAPE '!')");
    const searchTerm = `%${escapeLikeValue(filters.search)}%`;
    parameters.push(searchTerm, searchTerm, searchTerm);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  try {
    const [[countRows], [users]] = await Promise.all([
      pool.execute(`SELECT COUNT(*) AS total FROM users u ${where}`, parameters),
      pool.execute(
        `SELECT u.id, u.full_name AS fullName, u.email, u.role, u.phone, u.state,
                u.is_active AS isActive, u.created_at AS createdAt,
                (SELECT COUNT(*) FROM products p WHERE p.seller_id = u.id) AS productCount
         FROM users u
         ${where}
         ORDER BY u.created_at DESC, u.id DESC
         LIMIT ? OFFSET ?`,
        [...parameters, pageLimit, (filters.page - 1) * pageLimit]
      )
    ]);
    const total = Number(countRows[0].total);
    res.json({
      users,
      pagination: {
        page: filters.page,
        pageSize: pageLimit,
        total,
        totalPages: Math.ceil(total / pageLimit)
      }
    });
  } catch (error) {
    next(error);
  }
}

async function updateUserStatus(req, res, next) {
  if (sendValidationErrors(req, res)) {
    return;
  }
  if (String(req.params.id) === String(req.user.id) && req.body.isActive === false) {
    return res.status(400).json({ error: 'You cannot deactivate your own administrator account.' });
  }

  let connection;
  let transactionStarted = false;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [targets] = await connection.execute(
      'SELECT id, role, is_active AS isActive FROM users WHERE id = ? FOR UPDATE',
      [req.params.id]
    );
    if (targets.length === 0) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'User was not found.' });
    }

    const target = targets[0];
    if (target.role === 'admin' && target.isActive && req.body.isActive === false) {
      const [admins] = await connection.execute(
        'SELECT id FROM users WHERE role = ? AND is_active = TRUE FOR UPDATE',
        ['admin']
      );
      if (admins.length <= 1) {
        await connection.rollback();
        transactionStarted = false;
        return res.status(409).json({ error: 'The last active administrator cannot be deactivated.' });
      }
    }

    await connection.execute(
      'UPDATE users SET is_active = ? WHERE id = ?',
      [req.body.isActive, req.params.id]
    );
    await connection.commit();
    transactionStarted = false;
    res.json({ id: String(req.params.id), isActive: req.body.isActive });
  } catch (error) {
    if (transactionStarted && connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Unable to roll back administrator user update:', rollbackError);
      }
    }
    next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function deleteUser(req, res, next) {
  if (sendValidationErrors(req, res)) {
    return;
  }
  const userId = String(req.params.id);
  if (userId === String(req.user.id)) {
    return res.status(400).json({ error: 'You cannot delete your own administrator account.' });
  }

  let connection;
  let transactionStarted = false;
  let imagePaths = [];
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [targets] = await connection.execute(
      'SELECT id, role, is_active AS isActive FROM users WHERE id = ? FOR UPDATE',
      [userId]
    );
    if (targets.length === 0) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'User was not found.' });
    }

    const target = targets[0];
    if (target.role === 'admin' && target.isActive) {
      const [activeAdmins] = await connection.execute(
        'SELECT id FROM users WHERE role = ? AND is_active = TRUE FOR UPDATE',
        ['admin']
      );
      if (activeAdmins.length <= 1) {
        await connection.rollback();
        transactionStarted = false;
        return res.status(409).json({ error: 'The last active administrator cannot be deleted.' });
      }
    }

    const [images] = await connection.execute(
      `SELECT pi.image_path AS imagePath
       FROM product_images pi
       JOIN products p ON p.id = pi.product_id
       WHERE p.seller_id = ?
       FOR UPDATE`,
      [userId]
    );
    imagePaths = images.map((image) => image.imagePath);

    await connection.execute('DELETE FROM products WHERE seller_id = ?', [userId]);
    await connection.execute('DELETE FROM users WHERE id = ?', [userId]);
    await connection.commit();
    transactionStarted = false;

    for (const imagePath of imagePaths) {
      await removeImage(imagePath);
    }

    res.json({ id: userId, deleted: true });
  } catch (error) {
    if (transactionStarted && connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Unable to roll back administrator account deletion:', rollbackError);
      }
    }
    next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function listProducts(req, res, next) {
  const filters = readListFilters(req.query, ['pending', 'approved', 'rejected']);
  if (filters.error) {
    return res.status(400).json({ error: filters.error });
  }

  const conditions = [];
  const parameters = [];
  if (filters.status) {
    conditions.push('p.status = ?');
    parameters.push(filters.status);
  }
  if (filters.search) {
    conditions.push("(p.name LIKE ? ESCAPE '!' OR u.full_name LIKE ? ESCAPE '!')");
    const searchTerm = `%${escapeLikeValue(filters.search)}%`;
    parameters.push(searchTerm, searchTerm);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  try {
    const [[countRows], [products]] = await Promise.all([
      pool.execute(
        `SELECT COUNT(*) AS total
         FROM products p
         JOIN users u ON u.id = p.seller_id
         ${where}`,
        parameters
      ),
      pool.execute(
        `SELECT p.id, p.name, p.description, p.quantity, p.quantity_unit AS quantityUnit,
                p.price_per_unit AS pricePerUnit, p.currency, p.state,
                p.local_government_area AS localGovernmentArea, p.status, p.availability,
                p.created_at AS createdAt, c.name AS category, u.id AS sellerId,
                u.full_name AS sellerName, u.email AS sellerEmail,
                (SELECT pi.image_path FROM product_images pi
                 WHERE pi.product_id = p.id ORDER BY pi.display_order, pi.id LIMIT 1) AS imageUrl
         FROM products p
         JOIN users u ON u.id = p.seller_id
         JOIN categories c ON c.id = p.category_id
         ${where}
         ORDER BY FIELD(p.status, 'pending', 'approved', 'rejected'), p.created_at DESC, p.id DESC
         LIMIT ? OFFSET ?`,
        [...parameters, pageLimit, (filters.page - 1) * pageLimit]
      )
    ]);
    const total = Number(countRows[0].total);
    res.json({
      products,
      pagination: {
        page: filters.page,
        pageSize: pageLimit,
        total,
        totalPages: Math.ceil(total / pageLimit)
      }
    });
  } catch (error) {
    next(error);
  }
}

async function updateProductStatus(req, res, next) {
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
      `SELECT p.id, p.seller_id AS sellerId, p.name, p.status, c.name AS category
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?
       FOR UPDATE`,
      [req.params.id]
    );
    if (products.length === 0) {
      await connection.rollback();
      transactionStarted = false;
      return res.status(404).json({ error: 'Product listing was not found.' });
    }

    const product = products[0];
    if (product.status !== req.body.status) {
      await connection.execute(
        'UPDATE products SET status = ? WHERE id = ?',
        [req.body.status, req.params.id]
      );
      await connection.execute(
        `INSERT INTO notifications (user_id, product_id, type, message)
         VALUES (?, ?, ?, ?)`,
        [
          product.sellerId,
          product.id,
          req.body.status === 'approved' ? 'listing_approved' : 'listing_rejected',
          req.body.status === 'approved'
            ? `Your ${product.category} product "${product.name}" has been approved and is now available in the marketplace.`
            : `Your ${product.category} product "${product.name}" has been rejected. Please review the product details.`
        ]
      );
    }

    await connection.commit();
    transactionStarted = false;
    res.json({ id: String(req.params.id), status: req.body.status });
  } catch (error) {
    if (transactionStarted && connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Unable to roll back administrator product review:', rollbackError);
      }
    }
    next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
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
      'SELECT id FROM products WHERE id = ? FOR UPDATE',
      [req.params.id]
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
    await connection.execute('DELETE FROM products WHERE id = ?', [req.params.id]);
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
        console.error('Unable to roll back administrator product deletion:', rollbackError);
      }
    }
    next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function listCategories(req, res, next) {
  try {
    const [categories] = await pool.execute(
      `SELECT c.id, c.name, c.group_name AS \`group\`, c.is_active AS isActive,
              (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS productCount
       FROM categories c
       ORDER BY c.group_name, c.name`
    );
    res.json({ categories });
  } catch (error) {
    next(error);
  }
}

async function updateCategoryStatus(req, res, next) {
  if (sendValidationErrors(req, res)) {
    return;
  }
  try {
    const [result] = await pool.execute(
      'UPDATE categories SET is_active = ? WHERE id = ?',
      [req.body.isActive, req.params.id]
    );
    if (result.affectedRows === 0) {
      const [rows] = await pool.execute('SELECT id FROM categories WHERE id = ?', [req.params.id]);
      if (rows.length === 0) {
        return res.status(404).json({ error: 'Category was not found.' });
      }
    }
    res.json({ id: String(req.params.id), isActive: req.body.isActive });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getOverview,
  listUsers,
  updateUserStatus,
  deleteUser,
  listProducts,
  updateProductStatus,
  deleteProduct,
  listCategories,
  updateCategoryStatus
};
