const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const projectRoot = path.join(__dirname, '..');

function loadDatabaseConfig(environment, assertionScript) {
  return spawnSync(process.execPath, ['-e', assertionScript], {
    cwd: projectRoot,
    encoding: 'utf8',
    env: { ...process.env, ...environment }
  });
}

test('database config parses MYSQL_URL credentials and retains TLS configuration', () => {
  const certificate = '-----BEGIN CERTIFICATE-----\\nexample\\n-----END CERTIFICATE-----';
  const result = loadDatabaseConfig({
    NODE_ENV: 'production',
    MYSQL_URL: 'mysql://market%40user:p%40ss%3Aword@db.example.test:26627/market-db',
    MYSQL_SSL: 'true',
    MYSQL_SSL_CA: certificate
  }, `
    const { sessionPool } = require('./config/db');
    const connection = sessionPool.config.connectionConfig;
    const expected = {
      host: 'db.example.test',
      port: 26627,
      user: 'market@user',
      password: 'p@ss:word',
      database: 'market-db',
      ca: '-----BEGIN CERTIFICATE-----\\nexample\\n-----END CERTIFICATE-----'
    };
    for (const [key, value] of Object.entries(expected)) {
      const actual = key === 'ca' ? connection.ssl.ca : connection[key];
      if (actual !== value) {
        throw new Error('Unexpected database connection configuration');
      }
    }
    console.log('ok');
  `);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), 'ok');
});

test('database config continues to support separate connection variables', () => {
  const result = loadDatabaseConfig({
    NODE_ENV: 'development',
    MYSQL_URL: '',
    MYSQL_HOST: 'localhost',
    MYSQL_PORT: '3307',
    MYSQL_DATABASE: 'agro_test',
    MYSQL_USER: 'test_user',
    MYSQL_PASSWORD: 'test_password'
  }, `
    const { sessionPool } = require('./config/db');
    const connection = sessionPool.config.connectionConfig;
    if (connection.host !== 'localhost'
        || connection.port !== 3307
        || connection.database !== 'agro_test'
        || connection.user !== 'test_user'
        || connection.password !== 'test_password') {
      throw new Error('Unexpected database connection configuration');
    }
    console.log('ok');
  `);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), 'ok');
});

test('database config rejects unsupported connection URL protocols', () => {
  const result = loadDatabaseConfig({
    NODE_ENV: 'production',
    MYSQL_URL: 'postgres://user:password@db.example.test/database',
    MYSQL_SSL: 'true'
  }, "require('./config/db')");

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /MYSQL_URL must include a mysql:\/\/ host/);
});

test('production database config requires explicit opt-in to disable TLS for testing', () => {
  const connectionUrl = 'mysql://test_user:test_password@db.example.test:3306/agro_test';
  const denied = loadDatabaseConfig({
    NODE_ENV: 'production',
    MYSQL_URL: connectionUrl,
    MYSQL_SSL: 'false',
    MYSQL_SSL_ALLOW_INSECURE_TEST: 'false'
  }, "require('./config/db')");

  assert.notEqual(denied.status, 0);
  assert.match(denied.stderr, /MYSQL_SSL must be true in production/);

  const allowed = loadDatabaseConfig({
    NODE_ENV: 'production',
    MYSQL_URL: connectionUrl,
    MYSQL_SSL: 'false',
    MYSQL_SSL_ALLOW_INSECURE_TEST: 'true'
  }, `
    const { sessionPool } = require('./config/db');
    if (sessionPool.config.connectionConfig.ssl) {
      throw new Error('TLS should be disabled for this explicit test');
    }
    console.log('ok');
  `);

  assert.equal(allowed.status, 0, allowed.stderr);
  assert.match(allowed.stderr, /MYSQL TLS is disabled by MYSQL_SSL_ALLOW_INSECURE_TEST/);
  assert.equal(allowed.stdout.trim(), 'ok');
});
