const express = require('express');
const helmet = require('helmet');
const path = require('node:path');
const healthRouter = require('./routes/health');
const authRouter = require('./routes/auth');
const sellerProductsRouter = require('./routes/seller-products');
const marketplaceRouter = require('./routes/marketplace');
const inquiryRouter = require('./routes/inquiries');
const adminRouter = require('./routes/admin');
const notificationsRouter = require('./routes/notifications');
const { requireAuth, requireRole } = require('./middleware/require-auth');
const notFound = require('./middleware/not-found');
const errorHandler = require('./middleware/error-handler');
const { middleware: sessionMiddleware } = require('./config/session');
const { csrfProtection } = require('./middleware/csrf-protection');
const { imageOrigin } = require('./services/product-image-storage');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', process.env.NODE_ENV === 'production' ? 1 : false);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'", 'https://cdn.jsdelivr.net', 'data:'],
      formAction: ["'self'"],
      frameAncestors: ["'self'"],
      imgSrc: ["'self'", 'data:', 'https://images.unsplash.com', ...(imageOrigin ? [imageOrigin] : [])],
      objectSrc: ["'none'"],
      scriptSrc: ["'self'", 'https://cdn.jsdelivr.net'],
      styleSrc: ["'self'", 'https://cdn.jsdelivr.net']
    }
  }
}));

app.use(express.json({ limit: '20kb' }));
app.use(express.urlencoded({ extended: false, limit: '20kb' }));
app.use(sessionMiddleware);
app.use('/api', csrfProtection);
app.use('/api', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/seller', sellerProductsRouter);
app.use('/api', marketplaceRouter);
app.use('/api', inquiryRouter);
app.use('/api/admin', adminRouter);
app.use('/api/notifications', notificationsRouter);
app.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'login.html'));
});
app.get('/register', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'register.html'));
});
app.get('/seller/dashboard', requireAuth, requireRole('customer'), (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'seller-dashboard.html'));
});
app.get('/seller-dashboard.html', requireAuth, requireRole('customer'), (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'seller-dashboard.html'));
});
app.get('/public/seller-dashboard.html', requireAuth, requireRole('customer'), (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'seller-dashboard.html'));
});
app.get('/buyer/dashboard', requireAuth, requireRole('customer'), (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'buyer-dashboard.html'));
});
app.get('/buyer-dashboard.html', requireAuth, requireRole('customer'), (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'buyer-dashboard.html'));
});
app.get('/public/buyer-dashboard.html', requireAuth, requireRole('customer'), (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'buyer-dashboard.html'));
});
app.get('/admin/dashboard', requireAuth, requireRole('admin'), (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'admin-dashboard.html'));
});
app.get('/marketplace', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'marketplace.html'));
});
app.get('/marketplace/product/:id', (req, res) => {
  res.redirect(`/product.html?id=${encodeURIComponent(req.params.id)}`);
});
app.use('/public', express.static(path.join(__dirname, 'public'), {
  maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0
}));
app.use(express.static(path.join(__dirname, 'public'), {
  index: 'index.html',
  maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0
}));
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});
app.use(notFound);
app.use(errorHandler);

module.exports = app;
