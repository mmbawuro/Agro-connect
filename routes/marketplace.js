const express = require('express');
const {
  listCategories,
  listFeaturedProducts,
  listProducts,
  getProduct
} = require('../controllers/marketplace-controller');

const router = express.Router();

router.get('/products/featured', listFeaturedProducts);
router.get('/products/categories', listCategories);
router.get('/products', listProducts);
router.get('/products/:id', getProduct);

module.exports = router;
