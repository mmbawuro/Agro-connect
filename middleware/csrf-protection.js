const { randomBytes, timingSafeEqual } = require('node:crypto');

function csrfToken(req, res, next) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = randomBytes(32).toString('hex');
  }

  req.session.save((error) => {
    if (error) {
      return next(error);
    }
    res.json({ csrfToken: req.session.csrfToken });
  });
}

function csrfProtection(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  const expected = req.session && req.session.csrfToken;
  const provided = req.get('x-csrf-token') || req.body._csrf;

  if (typeof expected !== 'string' || typeof provided !== 'string') {
    return res.status(403).json({ error: 'Your session token is missing or expired. Refresh and try again.' });
  }

  const expectedBuffer = Buffer.from(expected);
  const providedBuffer = Buffer.from(provided);

  if (expectedBuffer.length !== providedBuffer.length || !timingSafeEqual(expectedBuffer, providedBuffer)) {
    return res.status(403).json({ error: 'Your session token is invalid. Refresh and try again.' });
  }

  next();
}

module.exports = { csrfProtection, csrfToken };
