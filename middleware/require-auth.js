const { queryPool: pool } = require('../config/db');

function requireAuth(req, res, next) {
  if (!req.session.userId) {
    if (req.accepts('html')) {
      const intendedPath = (req.originalUrl || '').split('?')[0];
      const returnTo = {
        '/buyer/dashboard': '/buyer/dashboard',
        '/buyer-dashboard.html': '/buyer/dashboard',
        '/seller/dashboard': '/seller/dashboard',
        '/seller-dashboard.html': '/seller/dashboard',
        '/admin/dashboard': '/admin/dashboard'
      }[intendedPath];
      return res.redirect(returnTo ? `/login?returnTo=${encodeURIComponent(returnTo)}` : '/login');
    }
    return res.status(401).json({ error: 'Please log in to continue.' });
  }

  pool.execute(
    `SELECT id, full_name AS fullName, email, role, is_active AS isActive
     FROM users
     WHERE id = ? AND is_active = TRUE`,
    [req.session.userId]
  ).then(([rows]) => {
    if (rows.length === 0) {
      return req.session.destroy((error) => {
        if (error) {
          return next(error);
        }
        res.clearCookie('agro.connect.sid', {
          path: '/',
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax'
        });
        if (req.accepts('html')) {
          return res.redirect('/login');
        }
        res.status(401).json({ error: 'Your account is unavailable. Please log in again.' });
      });
    }

    req.user = rows[0];
    next();
  }).catch(next);
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      if (req.accepts('html')) {
        return res.redirect('/login');
      }
      return res.status(401).json({ error: 'Please log in to continue.' });
    }
    const hasRequiredRole = roles.includes(req.user.role)
      || (roles.includes('customer') && ['buyer', 'seller'].includes(req.user.role));
    if (!hasRequiredRole) {
      if (req.accepts('html')) {
        return res.status(403).send('Forbidden: You do not have permission to access this resource.');
      }
      return res.status(403).json({ error: 'You do not have permission to access this resource.' });
    }
    next();
  };
}

module.exports = { requireAuth, requireRole };
