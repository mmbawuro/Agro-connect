const express = require('express');
const { rateLimit } = require('express-rate-limit');
const {
  createInquiry,
  listBuyerInquiries,
  listSellerInquiries,
  updateSellerInquiry
} = require('../controllers/inquiry-controller');
const { requireAuth, requireRole } = require('../middleware/require-auth');
const {
  productIdParam,
  inquiryIdParam,
  createInquiryValidators,
  updateInquiryValidators
} = require('../validators/inquiries');

const router = express.Router();
const customerAuth = [requireAuth, requireRole('customer')];
const inquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many inquiry requests. Please wait before trying again.' }
});

router.post('/products/:productId/inquiries',
  ...customerAuth,
  inquiryLimiter,
  productIdParam,
  ...createInquiryValidators,
  createInquiry
);
router.get('/buyer/inquiries', ...customerAuth, listBuyerInquiries);
router.get('/seller/inquiries', ...customerAuth, listSellerInquiries);
router.patch('/seller/inquiries/:id',
  ...customerAuth,
  inquiryIdParam,
  ...updateInquiryValidators,
  updateSellerInquiry
);

module.exports = router;
