const test = require('node:test');
const assert = require('node:assert/strict');
const { validationResult } = require('express-validator');
const bcrypt = require('bcrypt');

process.env.MYSQL_DATABASE ||= 'agro_connect_market';
process.env.MYSQL_USER ||= 'test';

const { csrfProtection } = require('../middleware/csrf-protection');
const { requireAuth, requireRole } = require('../middleware/require-auth');
const { registrationValidators } = require('../validators/auth');
const { queryPool } = require('../config/db');
const { login, register } = require('../controllers/auth-controller');
const { store: sessionStore } = require('../config/session');

test.after(async () => {
  await sessionStore.close();
});

async function validateRegistration(body) {
  const req = { body, headers: {}, query: {}, params: {} };
  await Promise.all(registrationValidators.map((validator) => validator.run(req)));
  return validationResult(req).array();
}

function responseRecorder() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
    redirect(url) {
      this.redirectUrl = url;
      return this;
    }
  };
}

test('CSRF middleware allows safe requests without a token', () => {
  let continued = false;
  csrfProtection({ method: 'GET' }, responseRecorder(), () => { continued = true; });
  assert.equal(continued, true);
});

test('CSRF middleware requires a matching token for state changes', () => {
  const response = responseRecorder();
  let continued = false;

  csrfProtection(
    { method: 'POST', session: { csrfToken: 'expected-token' }, get: () => 'wrong-token', body: {} },
    response,
    () => { continued = true; }
  );

  assert.equal(response.statusCode, 403);
  assert.equal(continued, false);
});

test('CSRF middleware accepts a matching token', () => {
  let continued = false;
  csrfProtection(
    { method: 'POST', session: { csrfToken: 'expected-token' }, get: () => 'expected-token', body: {} },
    responseRecorder(),
    () => { continued = true; }
  );
  assert.equal(continued, true);
});

test('authentication middleware rejects users without a session', () => {
  const response = responseRecorder();
  requireAuth({ session: {}, accepts: () => false }, response, () => assert.fail('Unauthenticated request continued'));
  assert.equal(response.statusCode, 401);
});

test('unauthenticated dashboard requests preserve their intended destination', () => {
  const response = responseRecorder();
  requireAuth({
    session: {},
    originalUrl: '/seller/dashboard?ignored=true',
    accepts: () => 'html'
  }, response, () => assert.fail('Unauthenticated request continued'));
  assert.equal(response.redirectUrl, '/login?returnTo=%2Fseller%2Fdashboard');
});

test('role authorization lets every customer use either dashboard but keeps admin separate', () => {
  for (const role of ['customer', 'buyer', 'seller']) {
    let continued = false;
    requireRole('customer')(
      { user: { role }, accepts: () => false },
      responseRecorder(),
      () => { continued = true; }
    );
    assert.equal(continued, true);
  }

  const response = responseRecorder();
  requireRole('customer')({ user: { role: 'admin' }, accepts: () => false }, response, () => assert.fail('Admin continued into a customer dashboard'));
  assert.equal(response.statusCode, 403);
});

test('authenticated customers receive HTTP 403 when opening an admin page', () => {
  const response = responseRecorder();
  requireRole('admin')(
    { user: { role: 'customer' }, accepts: () => 'html' },
    response,
    () => assert.fail('Customer continued into the admin dashboard')
  );
  assert.equal(response.statusCode, 403);
  assert.match(response.body, /Forbidden/);
});

test('login performs a bcrypt comparison for missing and existing accounts with the same generic error', async () => {
  const originalExecute = queryPool.execute;
  const originalCompare = bcrypt.compare;
  const comparedHashes = [];
  queryPool.execute = async (_sql, parameters) => {
    assert.deepEqual(parameters, ['person@example.ng']);
    return parameters[0] === 'person@example.ng' && comparedHashes.length === 0
      ? [[], []]
      : [[{
        id: 7,
        fullName: 'Test User',
        email: 'person@example.ng',
        passwordHash: '$2b$12$existing-user-hash',
        role: 'customer'
      }], []];
  };
  bcrypt.compare = async (_password, passwordHash) => {
    comparedHashes.push(passwordHash);
    return false;
  };

  const responses = [];
  try {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const request = {
        body: { email: 'person@example.ng', password: 'wrong-password' }
      };
      const response = responseRecorder();
      await login(request, response, (error) => { throw error; });
      responses.push(response);
    }
  } finally {
    queryPool.execute = originalExecute;
    bcrypt.compare = originalCompare;
  }

  assert.equal(comparedHashes.length, 2);
  assert.match(comparedHashes[0], /^\$2[aby]\$12\$/);
  assert.equal(comparedHashes[1], '$2b$12$existing-user-hash');
  for (const response of responses) {
    assert.equal(response.statusCode, 401);
    assert.deepEqual(response.body, { error: 'Email or password is incorrect.' });
  }
});

test('registration ignores submitted roles and stores only a password hash', async () => {
  const originalExecute = queryPool.execute;
  const originalHash = bcrypt.hash;
  let inserted;
  queryPool.execute = async (sql, parameters) => {
    inserted = { sql, parameters };
    return [{ insertId: 12 }, []];
  };
  bcrypt.hash = async (password, rounds) => {
    assert.equal(password, 'secure-test-password');
    assert.equal(rounds, 12);
    return '$2b$12$test-hash-not-a-plaintext-password';
  };

  const request = {
    body: {
      fullName: 'Test Customer',
      email: 'test-customer@example.ng',
      password: 'secure-test-password',
      role: 'admin'
    },
    session: {
      regenerate(callback) { callback(); },
      save(callback) { callback(); }
    }
  };
  const response = responseRecorder();
  try {
    await register(request, response, (error) => { throw error; });
  } finally {
    queryPool.execute = originalExecute;
    bcrypt.hash = originalHash;
  }

  assert.match(inserted.sql, /INSERT INTO users/);
  assert.equal(inserted.parameters[2], '$2b$12$test-hash-not-a-plaintext-password');
  assert.equal(inserted.parameters[2].includes('secure-test-password'), false);
  assert.equal(inserted.parameters[3], 'customer');
  assert.equal(response.statusCode, 201);
  assert.equal(response.body.user.role, 'customer');
});

test('registration validates customer information without requiring a buyer or seller role', async () => {
  const base = {
    fullName: 'Ada Farmer',
    email: 'ada@example.ng',
    password: 'secure-8'
  };

  assert.deepEqual(await validateRegistration(base), []);
  assert.deepEqual(await validateRegistration({ ...base, role: 'admin' }), []);
});

test('registration validation rejects short passwords', async () => {
  const errors = await validateRegistration({
    fullName: 'Ada Farmer',
    email: 'ada@example.ng',
    password: '1234567',
    role: 'buyer'
  });
  assert.ok(errors.some((error) => error.path === 'password'));
});

test('registration validation accepts passwords with exactly eight characters', async () => {
  const errors = await validateRegistration({
    fullName: 'Ada Farmer',
    email: 'ada@example.ng',
    password: '12345678',
    role: 'buyer'
  });
  assert.deepEqual(errors, []);
});
