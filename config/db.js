const mysql = require('mysql2');
require('dotenv').config();

const requiredEnvironmentVariables = ['MYSQL_DATABASE', 'MYSQL_USER'];

for (const variable of requiredEnvironmentVariables) {
  if (!process.env[variable]) {
    throw new Error(`Missing required environment variable: ${variable}`);
  }
}

if (process.env.NODE_ENV === 'production') {
  for (const variable of ['MYSQL_HOST', 'MYSQL_PASSWORD']) {
    if (!process.env[variable]) {
      throw new Error(`Missing required production environment variable: ${variable}`);
    }
  }
  if (process.env.MYSQL_SSL !== 'true') {
    throw new Error('MYSQL_SSL must be true in production to protect database credentials in transit');
  }
}

const port = Number(process.env.MYSQL_PORT || 3306);
const connectionLimit = Number(process.env.MYSQL_CONNECTION_LIMIT || 5);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('MYSQL_PORT must be an integer between 1 and 65535');
}

if (!Number.isInteger(connectionLimit) || connectionLimit < 1 || connectionLimit > 100) {
  throw new Error('MYSQL_CONNECTION_LIMIT must be an integer between 1 and 100');
}

if (process.env.MYSQL_SSL !== undefined && !['true', 'false'].includes(process.env.MYSQL_SSL)) {
  throw new Error('MYSQL_SSL must be true or false');
}

const callbackPool = mysql.createPool({
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port,
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE,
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
