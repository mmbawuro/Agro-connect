const express = require('express');
const { rateLimit } = require('express-rate-limit');
const {
  getOverview,
  listUsers,
  updateUserStatus,
  deleteUser,
  listProducts,
  updateProductStatus,
  deleteProduct,
  listCategories,
  updateCategoryStatus
} = require('../controllers/admin-controller');
const { requireAuth, requireRole } = require('../middleware/require-auth');
const {
  userIdParam,
  productIdParam,
  categoryIdParam,
  userStatusValidator,
  productStatusValidator,
  categoryStatusValidator
} = require('../validators/admin');

const router = express.Router();
const adminAuth = [requireAuth, requireRole('admin')];
const adminWriteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many administrator changes. Please wait before trying again.' }
});

router.get('/overview', ...adminAuth, getOverview);
router.get('/users', ...adminAuth, listUsers);
router.patch('/users/:id/status',
  ...adminAuth,
  adminWriteLimiter,
  userIdParam,
  userStatusValidator,
  updateUserStatus
);
router.delete('/users/:id',
  ...adminAuth,
  adminWriteLimiter,
  userIdParam,
  deleteUser
);
router.get('/products', ...adminAuth, listProducts);
router.patch('/products/:id/status',
  ...adminAuth,
  adminWriteLimiter,
  productIdParam,
  productStatusValidator,
  updateProductStatus
);
router.delete('/products/:id',
  ...adminAuth,
  adminWriteLimiter,
  productIdParam,
  deleteProduct
);
router.get('/categories', ...adminAuth, listCategories);
router.patch('/categories/:id/status',
  ...adminAuth,
  adminWriteLimiter,
  categoryIdParam,
  categoryStatusValidator,
  updateCategoryStatus
);

module.exports = router;
