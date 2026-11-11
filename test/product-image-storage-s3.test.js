const test = require('node:test');
const assert = require('node:assert/strict');
const { DeleteObjectCommand, PutObjectCommand, S3Client } = require('@aws-sdk/client-s3');

process.env.IMAGE_STORAGE = 's3';
process.env.S3_BUCKET = 'agro-connect-test';
process.env.S3_REGION = 'eu-west-1';
process.env.S3_ACCESS_KEY_ID = 'test-access-key';
process.env.S3_SECRET_ACCESS_KEY = 'test-secret-key';
process.env.S3_PUBLIC_BASE_URL = 'https://images.example.test/agro';
delete process.env.S3_ENDPOINT;

const requests = [];
S3Client.prototype.send = async function send(command) {
  requests.push(command);
  return {};
};

const { removeProductImage, saveProductImage } = require('../services/product-image-storage');

test('S3 image storage uploads validated images and removes only managed objects', async () => {
  const image = await saveProductImage({
    mimetype: 'image/png',
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  });

  assert.match(image.url, /^https:\/\/images\.example\.test\/agro\/products\/[a-f0-9-]+\.png$/i);
  assert.ok(requests[0] instanceof PutObjectCommand);
  assert.equal(requests[0].input.Bucket, 'agro-connect-test');
  assert.match(requests[0].input.Key, /^products\/[a-f0-9-]+\.png$/i);
  assert.equal(requests[0].input.ContentType, 'image/png');

  await removeProductImage('https://unrelated.example.test/products/unrelated.png');
  assert.equal(requests.length, 1);

  await removeProductImage(image.url);
  assert.ok(requests[1] instanceof DeleteObjectCommand);
  assert.equal(requests[1].input.Bucket, 'agro-connect-test');
  assert.equal(requests[1].input.Key, requests[0].input.Key);
});
