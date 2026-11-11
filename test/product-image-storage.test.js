const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { removeProductImage, saveProductImage } = require('../services/product-image-storage');

test('local product images remain available during development and are removed by their URL', async () => {
  const image = await saveProductImage({
    mimetype: 'image/jpeg',
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0])
  });
  const filename = path.basename(image.url);
  const imagePath = path.join(__dirname, '..', 'public', 'uploads', filename);

  try {
    assert.match(image.url, /^\/uploads\/[a-f0-9-]+\.jpg$/i);
    await fs.access(imagePath);
  } finally {
    await removeProductImage(image.url);
  }

  await assert.rejects(fs.access(imagePath), { code: 'ENOENT' });
});
