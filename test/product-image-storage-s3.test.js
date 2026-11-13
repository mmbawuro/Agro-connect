const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client
} = require('@aws-sdk/client-s3');

process.env.IMAGE_STORAGE = 's3';
process.env.S3_BUCKET = 'agro-connect-test';
process.env.S3_REGION = 'eu-west-004';
process.env.S3_ACCESS_KEY_ID = 'test-access-key';
process.env.S3_SECRET_ACCESS_KEY = 'test-secret-key';
process.env.S3_ENDPOINT = 'https://s3.eu-west-004.backblazeb2.com';
delete process.env.S3_PUBLIC_BASE_URL;

const requests = [];
S3Client.prototype.send = async function send(command) {
  requests.push(command);
  return {};
};

const {
  getProductImageUrl,
  removeProductImage,
  saveProductImage
} = require('../services/product-image-storage');

test('private B2 storage uploads images, signs viewing URLs, and removes only managed objects', async () => {
  const image = await saveProductImage({
    mimetype: 'image/png',
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  });

  assert.match(image.url, /^s3:\/\/agro-connect-test\/products\/[a-f0-9-]+\.png$/i);
  assert.ok(requests[0] instanceof PutObjectCommand);
  assert.equal(requests[0].input.Bucket, 'agro-connect-test');
  assert.match(requests[0].input.Key, /^products\/[a-f0-9-]+\.png$/i);
  assert.equal(requests[0].input.ContentType, 'image/png');
  assert.equal(requests[0].input.CacheControl, 'private, max-age=900');

  const viewUrl = await getProductImageUrl(image.url);
  const signedUrl = new URL(viewUrl);
  assert.equal(signedUrl.origin, 'https://s3.eu-west-004.backblazeb2.com');
  assert.match(signedUrl.pathname, /agro-connect-test\/products\/[a-f0-9-]+\.png$/i);
  assert.equal(signedUrl.searchParams.get('X-Amz-Algorithm'), 'AWS4-HMAC-SHA256');
  assert.equal(signedUrl.searchParams.get('X-Amz-Expires'), '900');
  assert.ok(signedUrl.searchParams.get('X-Amz-Signature'));
  assert.ok(signedUrl.pathname.endsWith(requests[0].input.Key));

  await removeProductImage('s3://other-bucket/products/unrelated.png');
  assert.equal(requests.length, 1);

  await removeProductImage(image.url);
  assert.ok(requests[1] instanceof DeleteObjectCommand);
  assert.equal(requests[1].input.Bucket, 'agro-connect-test');
  assert.equal(requests[1].input.Key, requests[0].input.Key);
});
