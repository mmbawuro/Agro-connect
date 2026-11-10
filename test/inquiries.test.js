const test = require('node:test');
const assert = require('node:assert/strict');
const { validationResult } = require('express-validator');

process.env.MYSQL_DATABASE ||= 'agro_connect_market';
process.env.MYSQL_USER ||= 'test';

const { requireRole } = require('../middleware/require-auth');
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
