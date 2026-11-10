const express = require('express');
const { body } = require('express-validator');
const { rateLimit } = require('express-rate-limit');
const {
  listCategories,
  listSellerProducts,
  createProduct,
  updateProduct,
  updateAvailability,
  deleteProduct
} = require('../controllers/seller-products-controller');
const { uploadProductImage } = require('../middleware/product-image-upload');
const { requireAuth, requireRole } = require('../middleware/require-auth');
const { productFields, productIdParam } = require('../validators/products');

const router = express.Router();
const sellerAuth = [requireAuth, requireRole('customer')];
const listingWriteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many listing changes. Please wait before trying again.' }
});

router.get('/categories', ...sellerAuth, listCategories);
router.get('/products', ...sellerAuth, listSellerProducts);
router.post('/products',
  ...sellerAuth,
  listingWriteLimiter,
  uploadProductImage.single('image'),
  ...productFields,
  createProduct
);
router.put('/products/:id',
  ...sellerAuth,
  listingWriteLimiter,
  productIdParam,
  uploadProductImage.single('image'),
  ...productFields,
  updateProduct
);
router.patch('/products/:id/availability',
  ...sellerAuth,
  listingWriteLimiter,
  productIdParam,
  body('availability')
    .isIn(['available', 'unavailable']).withMessage('Choose available or unavailable.'),
  updateAvailability
);
router.delete('/products/:id',
  ...sellerAuth,
  listingWriteLimiter,
  productIdParam,
  deleteProduct
);

module.exports = router;
