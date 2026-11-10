const mysql = require('mysql2');
require('dotenv').config();

const requiredEnvironmentVariables = ['MYSQL_DATABASE', 'MYSQL_USER'];

for (const variable of requiredEnvironmentVariables) {
  if (!process.env[variable]) {
    throw new Error(`Missing required environment variable: ${variable}`);
  }
}

const port = Number(process.env.MYSQL_PORT || 3306);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('MYSQL_PORT must be an integer between 1 and 65535');
}

const callbackPool = mysql.createPool({
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port,
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
  timezone: 'Z',
  supportBigNumbers: true,
  bigNumberStrings: true
});

module.exports = {
  queryPool: callbackPool.promise(),
  sessionPool: callbackPool
};
