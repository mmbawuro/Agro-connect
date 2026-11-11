const session = require('express-session');
const MySQLStoreFactory = require('express-mysql-session');
const { sessionPool } = require('./db');

const sessionSecret = process.env.SESSION_SECRET;

if (!sessionSecret || sessionSecret.startsWith('replace-with-') || Buffer.byteLength(sessionSecret) < 32) {
  throw new Error('SESSION_SECRET must contain at least 32 bytes of cryptographically random data');
}

const MySQLStore = MySQLStoreFactory(session);
const store = new MySQLStore({
  clearExpired: true,
  checkExpirationInterval: 15 * 60 * 1000,
  expiration: 12 * 60 * 60 * 1000,
  createDatabaseTable: false,
  endConnectionOnClose: false
}, sessionPool);

const name = 'agro.connect.sid';
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
  maxAge: 12 * 60 * 60 * 1000
};

const middleware = session({
  name,
  secret: sessionSecret,
  store,
  proxy: process.env.NODE_ENV === 'production',
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: cookieOptions
});

module.exports = {
  middleware,
  store,
  cookieName: name,
  cookieOptions
};
