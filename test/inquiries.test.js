const test = require('node:test');
const assert = require('node:assert/strict');
const { validationResult } = require('express-validator');

process.env.MYSQL_DATABASE ||= 'agro_connect_market';
process.env.MYSQL_USER ||= 'test';

const { requireRole } = require('../middleware/require-auth');
const { queryPool } = require('../config/db');
const {
  createInquiry,
  listBuyerInquiries,
  listSellerInquiries
} = require('../controllers/inquiry-controller');
const {
  productIdParam,
  inquiryIdParam,
  createInquiryValidators,
  updateInquiryValidators
} = require('../validators/inquiries');

async function validate(validators, req) {
  await Promise.all(validators.map((validator) => validator.run(req)));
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
    }
  };
}

test('new inquiries snapshot buyer and seller names for later history retention', async () => {
  const originalGetConnection = queryPool.getConnection;
  const calls = [];
  let committed = false;
  const connection = {
    async beginTransaction() {},
    async execute(sql, parameters) {
      calls.push({ sql, parameters });
      if (sql.includes('FROM products p')) {
        return [[{ id: '18', sellerId: '44', name: 'Temporary millet', sellerName: 'Test seller' }], []];
      }
      if (sql.includes('INSERT INTO inquiries')) {
        return [{ insertId: '72' }, []];
      }
      return [{ insertId: '91' }, []];
    },
    async commit() { committed = true; },
    async rollback() {},
    release() {}
  };
  queryPool.getConnection = async () => connection;
  const response = responseRecorder();
  try {
    await createInquiry({
      params: { productId: '18' },
      body: { message: 'Please share the current price and available grade.', requestedQuantity: '25' },
      user: { id: '43', fullName: 'Test buyer' }
    }, response, (error) => { throw error; });
  } finally {
    queryPool.getConnection = originalGetConnection;
  }

  const insert = calls.find(({ sql }) => sql.includes('INSERT INTO inquiries'));
  assert.equal(response.statusCode, 201);
  assert.equal(committed, true);
  assert.match(insert.sql, /buyer_name_snapshot, seller_name_snapshot/);
  assert.deepEqual(insert.parameters, [
    '18', '43', '44', 'Temporary millet', 'Test buyer', 'Test seller', '25',
    'Please share the current price and available grade.'
  ]);
});

test('buyer and seller inquiry history uses name snapshots after participant deletion', async () => {
  const originalExecute = queryPool.execute;
  const queries = [];
  queryPool.execute = async (sql) => {
    queries.push(sql);
    return [[], []];
  };
  try {
    await listBuyerInquiries({ user: { id: '43' } }, responseRecorder(), (error) => { throw error; });
    await listSellerInquiries({ user: { id: '44' } }, responseRecorder(), (error) => { throw error; });
  } finally {
    queryPool.execute = originalExecute;
  }

  assert.match(queries[0], /COALESCE\(u\.full_name, i\.seller_name_snapshot\) AS sellerName/);
  assert.match(queries[0], /LEFT JOIN users u ON u\.id = i\.seller_id/);
  assert.match(queries[1], /COALESCE\(u\.full_name, i\.buyer_name_snapshot\) AS buyerName/);
  assert.match(queries[1], /LEFT JOIN users u ON u\.id = i\.buyer_id/);
});

test('inquiry creation accepts a valid message with or without a requested quantity', async () => {
  const withQuantity = { body: { message: 'Please share the current price and available grade.', requestedQuantity: '25' }, params: {} };
  assert.deepEqual(await validate(createInquiryValidators, withQuantity), []);
  assert.equal(withQuantity.body.requestedQuantity, '25');

  const withoutQuantity = { body: { message: 'Please share the current price and available grade.' }, params: {} };
  assert.deepEqual(await validate(createInquiryValidators, withoutQuantity), []);
});

test('inquiry validation rejects short messages and non-positive requested quantities', async () => {
  const req = { body: { message: 'Hello', requestedQuantity: '0' }, params: {} };
  const errors = await validate(createInquiryValidators, req);
  assert.ok(errors.some((error) => error.path === 'message'));
  assert.ok(errors.some((error) => error.path === 'requestedQuantity'));
});

test('seller response validation requires a response and accepts inquiry closure', async () => {
  const invalidResponse = { body: { status: 'responded', sellerResponse: ' ' }, params: {} };
  assert.ok((await validate(updateInquiryValidators, invalidResponse)).some((error) => error.path === 'sellerResponse'));

  const closure = { body: { status: 'closed' }, params: {} };
  assert.deepEqual(await validate(updateInquiryValidators, closure), []);
});

test('inquiry route parameters must be positive integer IDs', async () => {
  const invalidProduct = { body: {}, params: { productId: '0' } };
  const invalidInquiry = { body: {}, params: { id: '-2' } };
  assert.equal((await validate([productIdParam], invalidProduct)).length, 1);
  assert.equal((await validate([inquiryIdParam], invalidInquiry)).length, 1);
});

test('dual-role customers can access both buyer and seller inquiry actions', () => {
  for (const role of ['customer', 'buyer', 'seller']) {
    let continued = false;
    requireRole('customer')(
      { user: { role }, accepts: () => false },
      responseRecorder(),
      () => { continued = true; }
    );
    assert.equal(continued, true);
  }
});
