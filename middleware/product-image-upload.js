const multer = require('multer');

const allowedTypes = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp']
]);

const uploadProductImage = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
    fields: 10,
    parts: 11
  },
  fileFilter(req, file, callback) {
    if (!allowedTypes.has(file.mimetype)) {
      const error = new Error('Upload a JPEG, PNG, or WebP product image.');
      error.status = 400;
      return callback(error);
    }
    callback(null, true);
  }
});

function getImageExtension(file) {
  if (!file || !allowedTypes.has(file.mimetype)) {
    const error = new Error('Upload a JPEG, PNG, or WebP product image.');
    error.status = 400;
    throw error;
  }

  const { mimetype, buffer } = file;
  const isJpeg = mimetype === 'image/jpeg'
    && buffer.length >= 3
    && buffer[0] === 0xff
    && buffer[1] === 0xd8
    && buffer[2] === 0xff;
  const isPng = mimetype === 'image/png'
    && buffer.length >= 8
    && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isWebp = mimetype === 'image/webp'
    && buffer.length >= 12
    && buffer.toString('ascii', 0, 4) === 'RIFF'
    && buffer.toString('ascii', 8, 12) === 'WEBP';

  if (!isJpeg && !isPng && !isWebp) {
    const error = new Error('The uploaded file is not a valid JPEG, PNG, or WebP image.');
    error.status = 400;
    throw error;
  }

  return allowedTypes.get(mimetype);
}

module.exports = { uploadProductImage, getImageExtension };
