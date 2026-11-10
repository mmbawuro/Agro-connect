const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { register, login, me, logout } = require('../controllers/auth-controller');
const { requireAuth } = require('../middleware/require-auth');
const { csrfToken } = require('../middleware/csrf-protection');
const { registrationValidators, loginValidators } = require('../validators/auth');

const router = express.Router();
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait before trying again.' }
});
const registrationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  skipFailedRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many account creation attempts. Please try again later.' }
});
const csrfTokenLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many security-token requests. Please try again later.' }
});

router.get('/csrf-token', csrfTokenLimiter, csrfToken);

router.post('/register',
  registrationLimiter,
  ...registrationValidators,
  register
);

router.post('/login',
  loginLimiter,
  ...loginValidators,
  login
);

router.get('/me', requireAuth, me);
router.post('/logout', requireAuth, logout);

module.exports = router;
