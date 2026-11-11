const test = require('node:test');
const assert = require('node:assert/strict');
const { validationResult } = require('express-validator');

process.env.MYSQL_DATABASE ||= 'agro_connect_market';
process.env.MYSQL_USER ||= 'test';

const { requireRole } = require('../middleware/require-auth');
const { queryPool } = require('../config/db');
const { listUsers, deleteUser } = require('../controllers/admin-controller');
const {
  userIdParam,
  productIdParam,
  categoryIdParam,
  userStatusValidator,
  productStatusValidator,
  categoryStatusValidator
} = require('../validators/admin');

async function validate(validators, req) {
  await Promise.all(validators.map((validator) => validator.run(req)));
  return validationResult(req).array();
}

function responseRecorder() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

function deletionConnection({ target, admins = [], images = [] }) {
  const calls = [];
  let committed = false;
  let rolledBack = false;
  const connection = {
    async beginTransaction() {},
    async execute(sql, parameters) {
      calls.push({ sql, parameters });
      if (sql.includes('FROM users WHERE id = ? FOR UPDATE')) {
        return [[target].filter(Boolean), []];
      }
      if (sql.includes('FROM users WHERE role = ? AND is_active = TRUE FOR UPDATE')) {
        return [admins, []];
      }
      if (sql.includes('FROM product_images')) {
        return [images, []];
      }
      return [{ affectedRows: 1 }, []];
    },
    async commit() { committed = true; },
    async rollback() { rolledBack = true; },
    release() {}
  };
  return { connection, calls, committed: () => committed, rolledBack: () => rolledBack };
}

test('administrator user listing rejects invalid filters before querying the database', async () => {
  const originalExecute = queryPool.execute;
  let queried = false;
  queryPool.execute = async () => {
    queried = true;
    return [[], []];
  };

  const response = responseRecorder();
  try {
    await listUsers({ query: { role: ['seller', 'admin'] } }, response, (error) => { throw error; });
  } finally {
    queryPool.execute = originalExecute;
  }

  assert.equal(response.statusCode, 400);
  assert.match(response.body.error, /valid user role/);
  assert.equal(queried, false);
});

test('administrator account deletion protects the current administrator', async () => {
  const originalGetConnection = queryPool.getConnection;
  let connected = false;
  queryPool.getConnection = async () => { connected = true; };
  const response = responseRecorder();
  try {
    await deleteUser({ params: { id: '12' }, user: { id: '12' } }, response, (error) => { throw error; });
  } finally {
    queryPool.getConnection = originalGetConnection;
  }
  assert.equal(response.statusCode, 400);
  assert.match(response.body.error, /own administrator account/);
  assert.equal(connected, false);
});

test('administrator account deletion rejects invalid IDs before connecting to the database', async () => {
  const originalGetConnection = queryPool.getConnection;
  let connected = false;
  queryPool.getConnection = async () => { connected = true; };
  const req = { params: { id: 'not-an-id' }, user: { id: '7' } };
  const response = responseRecorder();
  try {
    await validate([userIdParam], req);
    await deleteUser(req, response, (error) => { throw error; });
  } finally {
    queryPool.getConnection = originalGetConnection;
  }
  assert.equal(response.statusCode, 400);
  assert.match(response.body.error, /correct the highlighted fields/);
  assert.equal(connected, false);
});

test('administrator account deletion prevents removing the last active administrator', async () => {
  const originalGetConnection = queryPool.getConnection;
  const fake = deletionConnection({
    target: { id: '12', role: 'admin', isActive: 1 },
    admins: [{ id: '12' }]
  });
  queryPool.getConnection = async () => fake.connection;
  const response = responseRecorder();
  try {
    await deleteUser({ params: { id: '12' }, user: { id: '7' } }, response, (error) => { throw error; });
  } finally {
    queryPool.getConnection = originalGetConnection;
  }
  assert.equal(response.statusCode, 409);
  assert.match(response.body.error, /last active administrator/);
  assert.equal(fake.rolledBack(), true);
  assert.equal(fake.committed(), false);
  assert.equal(fake.calls.some(({ sql }) => sql.startsWith('DELETE FROM users')), false);
});

test('administrator account deletion removes seller listings transactionally', async () => {
  const originalGetConnection = queryPool.getConnection;
  const fake = deletionConnection({
    target: { id: '23', role: 'customer', isActive: 1 },
    images: [{ imagePath: '/uploads/nonexistent-test-file.jpg' }]
  });
  queryPool.getConnection = async () => fake.connection;
  const response = responseRecorder();
  try {
    await deleteUser({ params: { id: '23' }, user: { id: '7' } }, response, (error) => { throw error; });
  } finally {
    queryPool.getConnection = originalGetConnection;
  }

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body, { id: '23', deleted: true });
  assert.equal(fake.committed(), true);
  assert.equal(fake.rolledBack(), false);
  assert.deepEqual(fake.calls.slice(-2).map(({ sql, parameters }) => [sql, parameters]), [
    ['DELETE FROM products WHERE seller_id = ?', ['23']],
    ['DELETE FROM users WHERE id = ?', ['23']]
  ]);
});

test('administrator user search parameterizes filters and returns bounded pagination', async () => {
  const originalExecute = queryPool.execute;
  const calls = [];
  queryPool.execute = async (sql, parameters) => {
    calls.push({ sql, parameters });
    return sql.includes('COUNT(*)')
      ? [[{ total: '51' }], []]
      : [[], []];
  };

  const response = responseRecorder();
  try {
    await listUsers({
      query: { role: 'customer', status: 'active', q: 'a!%_b', page: '2' }
    }, response, (error) => { throw error; });
  } finally {
    queryPool.execute = originalExecute;
  }

  const searchTerm = '%a!!!%!_b%';
  assert.equal(response.statusCode, 200);
  assert.equal(calls.length, 2);
  assert.match(calls[0].sql, /u\.role = \?/);
  assert.match(calls[0].sql, /u\.is_active = \?/);
  assert.match(calls[0].sql, /u\.full_name LIKE \? ESCAPE '!'/);
  assert.doesNotMatch(calls[0].sql, /a!%_b/);
  assert.deepEqual(calls[0].parameters, ['customer', true, searchTerm, searchTerm, searchTerm]);
  assert.deepEqual(calls[1].parameters, ['customer', true, searchTerm, searchTerm, searchTerm, 50, 50]);
  assert.deepEqual(response.body.pagination, {
    page: 2,
    pageSize: 50,
    total: 51,
    totalPages: 2
  });
});

test('administrator ID parameters require positive integer IDs', async () => {
  for (const [validator, key] of [[userIdParam, 'id'], [productIdParam, 'id'], [categoryIdParam, 'id']]) {
    const req = { params: { [key]: '0' }, body: {} };
    assert.equal((await validate([validator], req)).length, 1);
  }
});

test('administrator account and category changes require boolean active status', async () => {
  const validUser = { body: { isActive: 'false' }, params: {} };
  assert.deepEqual(await validate([userStatusValidator], validUser), []);
  assert.equal(validUser.body.isActive, false);

  const invalidCategory = { body: { isActive: 'maybe' }, params: {} };
  assert.equal((await validate([categoryStatusValidator], invalidCategory)).length, 1);
});

test('listing moderation permits only approved and rejected status', async () => {
  const approved = { body: { status: 'approved' }, params: {} };
  const rejected = { body: { status: 'rejected' }, params: {} };
  const pending = { body: { status: 'pending' }, params: {} };
  assert.deepEqual(await validate([productStatusValidator], approved), []);
  assert.deepEqual(await validate([productStatusValidator], rejected), []);
  assert.equal((await validate([productStatusValidator], pending)).length, 1);
});

test('administrator-only endpoints deny buyer and seller accounts', () => {
  for (const role of ['buyer', 'seller']) {
    const response = responseRecorder();
    let continued = false;
    requireRole('admin')({ user: { role }, accepts: () => false }, response, () => { continued = true; });
    assert.equal(response.statusCode, 403);
    assert.equal(continued, false);
  }
});
