const { queryPool: pool } = require('../config/db');
const { parseMarketplaceFilters, buildMarketplaceWhere } = require('../models/marketplace-query');
const { getProductImageUrl } = require('../services/product-image-storage');

async function addSignedProductImageUrls(products) {
  return Promise.all(products.map(async (product) => ({
    ...product,
    imageUrl: await getProductImageUrl(product.imageUrl)
  })));
}

const productSelect = `SELECT p.id, p.category_id AS categoryId, c.name AS category,
                              c.group_name AS categoryGroup, p.name, p.description,
                              p.quantity, p.quantity_unit AS quantityUnit,
                              p.price_per_unit AS pricePerUnit, p.currency,
                              p.state, p.local_government_area AS localGovernmentArea,
                              u.full_name AS sellerName, p.created_at AS createdAt,
                              (SELECT pi.image_path FROM product_images pi
                               WHERE pi.product_id = p.id
                               ORDER BY pi.display_order, pi.id LIMIT 1) AS imageUrl,
                              (SELECT pi.alt_text FROM product_images pi
                               WHERE pi.product_id = p.id
                               ORDER BY pi.display_order, pi.id LIMIT 1) AS imageAlt`;

function reportFilterError(req, res) {
  const result = parseMarketplaceFilters(req.query);
  if (!result.error) {
    return result.filters;
  }
  res.status(400).json({ error: result.error });
  return null;
}

async function listCategories(req, res, next) {
  try {
    const [categories] = await pool.execute(
      `SELECT id, name, group_name AS \`group\`
       FROM categories
       WHERE is_active = TRUE
       ORDER BY group_name, name`
    );
    res.json({ categories });
  } catch (error) {
    next(error);
  }
}

async function listFeaturedProducts(req, res, next) {
  try {
    const [products] = await pool.execute(
      `${productSelect}
       FROM products p
       JOIN categories c ON c.id = p.category_id
       JOIN users u ON u.id = p.seller_id
       WHERE p.status = 'approved'
         AND p.availability = 'available'
         AND u.is_active = TRUE
         AND c.is_active = TRUE
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT 4`
    );
    res.json({ products: await addSignedProductImageUrls(products) });
  } catch (error) {
    next(error);
  }
}

async function listProducts(req, res, next) {
  const filters = reportFilterError(req, res);
  if (!filters) {
    return;
  }

  const where = buildMarketplaceWhere(filters);

  try {
    const [countRows] = await pool.execute(
      `SELECT COUNT(*) AS total
       FROM products p
       JOIN categories c ON c.id = p.category_id
       JOIN users u ON u.id = p.seller_id
       WHERE ${where.sql}`,
      where.parameters
    );
    const [products] = await pool.execute(
      `${productSelect}
       FROM products p
       JOIN categories c ON c.id = p.category_id
       JOIN users u ON u.id = p.seller_id
       WHERE ${where.sql}
       ORDER BY ${where.orderBy}
       LIMIT ? OFFSET ?`,
      [...where.parameters, filters.pageSize, filters.offset]
    );

    const total = Number(countRows[0].total);
    res.json({
      products: await addSignedProductImageUrls(products),
      pagination: {
        page: filters.page,
        pageSize: filters.pageSize,
        total,
        totalPages: Math.ceil(total / filters.pageSize)
      }
    });
  } catch (error) {
    next(error);
  }
}

async function getProduct(req, res, next) {
  if (!/^[1-9]\d{0,19}$/.test(req.params.id)) {
    return res.status(400).json({ error: 'Product listing was not found.' });
  }

  try {
    const [products] = await pool.execute(
      `${productSelect}
       FROM products p
       JOIN categories c ON c.id = p.category_id
       JOIN users u ON u.id = p.seller_id
       WHERE p.id = ?
         AND p.status = 'approved'
         AND p.availability = 'available'
         AND u.is_active = TRUE
         AND c.is_active = TRUE
       LIMIT 1`,
      [req.params.id]
    );

    if (products.length === 0) {
      return res.status(404).json({ error: 'Product listing was not found.' });
    }
    res.json({
      product: {
        ...products[0],
        imageUrl: await getProductImageUrl(products[0].imageUrl)
      }
    });
  } catch (error) {
    next(error);
  }
}

module.exports = { listCategories, listFeaturedProducts, listProducts, getProduct };
