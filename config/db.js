const mysql = require('mysql2');
require('dotenv').config();

function parseMysqlUrl(connectionString) {
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('MYSQL_URL must be a valid mysql:// connection URL');
  }

  if (url.protocol !== 'mysql:' || !url.hostname || !url.username || !url.password
      || !url.pathname || url.pathname === '/') {
    throw new Error('MYSQL_URL must include a mysql:// host, username, password, and database');
  }
  if (url.search || url.hash) {
    throw new Error('MYSQL_URL must not include query parameters or a fragment; configure TLS with MYSQL_SSL and MYSQL_SSL_CA');
  }

  let user;
  let password;
  let database;
  try {
    user = decodeURIComponent(url.username);
    password = decodeURIComponent(url.password);
    database = decodeURIComponent(url.pathname.slice(1));
  } catch {
    throw new Error('MYSQL_URL contains invalid percent-encoding');
  }

  if (!user || !password || !database) {
    throw new Error('MYSQL_URL must include a mysql:// host, username, password, and database');
  }

  return {
    host: url.hostname,
    port: Number(url.port || 3306),
    user,
    password,
    database
  };
}

const mysqlUrl = process.env.MYSQL_URL;
let connectionDetails;

if (mysqlUrl) {
  connectionDetails = parseMysqlUrl(mysqlUrl);
} else {
  for (const variable of ['MYSQL_DATABASE', 'MYSQL_USER']) {
    if (!process.env[variable]) {
      throw new Error(`Missing required environment variable: ${variable}`);
    }
  }

  connectionDetails = {
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE
  };
}

if (process.env.NODE_ENV === 'production') {
  if (!mysqlUrl) {
    for (const variable of ['MYSQL_HOST', 'MYSQL_PASSWORD']) {
      if (!process.env[variable]) {
        throw new Error(`Missing required production environment variable: ${variable}`);
      }
    }
  }
  const insecureTestMode = process.env.MYSQL_SSL === 'false'
    && process.env.MYSQL_SSL_ALLOW_INSECURE_TEST === 'true';
  if (process.env.MYSQL_SSL !== 'true' && !insecureTestMode) {
    throw new Error('MYSQL_SSL must be true in production to protect database credentials in transit');
  }
  if (insecureTestMode) {
    console.warn('MYSQL TLS is disabled by MYSQL_SSL_ALLOW_INSECURE_TEST; do not use with real credentials or data.');
  }
}

const connectionLimit = Number(process.env.MYSQL_CONNECTION_LIMIT || 5);

if (!Number.isInteger(connectionDetails.port) || connectionDetails.port < 1 || connectionDetails.port > 65535) {
  throw new Error('MySQL port must be an integer between 1 and 65535');
}

if (!Number.isInteger(connectionLimit) || connectionLimit < 1 || connectionLimit > 100) {
  throw new Error('MYSQL_CONNECTION_LIMIT must be an integer between 1 and 100');
}

if (process.env.MYSQL_SSL !== undefined && !['true', 'false'].includes(process.env.MYSQL_SSL)) {
  throw new Error('MYSQL_SSL must be true or false');
}

const callbackPool = mysql.createPool({
  ...connectionDetails,
  waitForConnections: true,
  connectionLimit,
  maxIdle: Math.min(connectionLimit, 5),
  idleTimeout: 45_000,
  queueLimit: 0,
  charset: 'utf8mb4',
  timezone: 'Z',
  supportBigNumbers: true,
  bigNumberStrings: true,
  ssl: process.env.MYSQL_SSL === 'true'
    ? process.env.MYSQL_SSL_CA
      ? { ca: process.env.MYSQL_SSL_CA.replace(/\\n/g, '\n') }
      : {}
    : undefined
});

module.exports = {
  queryPool: callbackPool.promise(),
  sessionPool: callbackPool
};
