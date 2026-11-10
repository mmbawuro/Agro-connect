const test = require('node:test');
const assert = require('node:assert/strict');
const { validationResult } = require('express-validator');
const { getImageExtension } = require('../middleware/product-image-upload');
const { productFields, productIdParam } = require('../validators/products');

async function validateProduct(body) {
  const req = { body, params: {}, headers: {}, query: {} };
  await Promise.all(productFields.map((validator) => validator.run(req)));
  return validationResult(req).array();
}

test('product validation accepts a valid grains or legumes listing', async () => {
  const errors = await validateProduct({
    categoryId: '4',
    name: 'Clean sorghum',
    description: 'Clean, dry red sorghum harvested this season.',
    quantity: '250',
    quantityUnit: 'kg',
    pricePerUnit: '480',
    state: 'Kaduna',
    localGovernmentArea: 'Zaria'
  });
  assert.deepEqual(errors, []);
});

test('product validation rejects unsupported quantity units and negative prices', async () => {
  const errors = await validateProduct({
    categoryId: '4',
    name: 'Sorghum',
    description: 'Clean sorghum, ready for collection.',
    quantity: '-1',
    quantityUnit: 'crate',
    pricePerUnit: '-10',
    state: 'Kaduna'
  });
  assert.ok(errors.some((error) => error.path === 'quantity'));
  assert.ok(errors.some((error) => error.path === 'quantityUnit'));
  assert.ok(errors.some((error) => error.path === 'pricePerUnit'));
});

test('product image validation accepts matching JPEG, PNG, and WebP signatures', () => {
  assert.equal(getImageExtension({
    mimetype: 'image/jpeg',
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0])
  }), '.jpg');
  assert.equal(getImageExtension({
    mimetype: 'image/png',
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  }), '.png');
  assert.equal(getImageExtension({
    mimetype: 'image/webp',
    buffer: Buffer.from('RIFF0000WEBP')
  }), '.webp');
});

test('product image validation rejects spoofed MIME types and unsupported formats', () => {
  assert.throws(
    () => getImageExtension({ mimetype: 'image/png', buffer: Buffer.from('<svg></svg>') }),
    { status: 400 }
  );
  assert.throws(
    () => getImageExtension({ mimetype: 'image/svg+xml', buffer: Buffer.from('<svg></svg>') }),
    { status: 400 }
  );
});

test('product IDs must be positive integers', async () => {
  const req = { params: { id: '0' }, body: {}, headers: {}, query: {} };
  await productIdParam.run(req);
  assert.equal(validationResult(req).isEmpty(), false);
});
