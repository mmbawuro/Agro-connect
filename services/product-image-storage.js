const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client
} = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { getImageExtension } = require('../middleware/product-image-upload');

const uploadDirectory = path.join(__dirname, '..', 'public', 'uploads');
const storageType = process.env.IMAGE_STORAGE || (process.env.NODE_ENV === 'production' ? '' : 'local');

if (!['local', 's3'].includes(storageType)) {
  throw new Error('Set IMAGE_STORAGE to local or s3; production storage must be selected explicitly.');
}

let s3Client;
let bucket;
let imageOrigin;

if (storageType === 's3') {
  const requiredVariables = [
    'S3_BUCKET',
    'S3_REGION',
    'S3_ACCESS_KEY_ID',
    'S3_SECRET_ACCESS_KEY'
  ];

  for (const variable of requiredVariables) {
    if (!process.env[variable]) {
      throw new Error(`Missing required environment variable: ${variable}`);
    }
  }

  bucket = process.env.S3_BUCKET;
  const endpointValue = process.env.S3_ENDPOINT;
  let endpoint;
  if (endpointValue) {
    try {
      endpoint = new URL(endpointValue);
    } catch {
      throw new Error('S3_ENDPOINT must be a valid HTTP or HTTPS URL.');
    }

    if (!['http:', 'https:'].includes(endpoint.protocol) || !endpoint.hostname
        || endpoint.pathname !== '/' || endpoint.username || endpoint.password
        || endpoint.search || endpoint.hash) {
      throw new Error('S3_ENDPOINT must be an HTTP or HTTPS origin without credentials, path, query, or fragment.');
    }
  }
  if (endpoint && endpoint.protocol !== 'https:' && process.env.NODE_ENV === 'production') {
    throw new Error('S3_ENDPOINT must use HTTPS in production.');
  }
  imageOrigin = endpoint
    ? endpoint.origin
    : `https://${bucket}.s3.${process.env.S3_REGION}.amazonaws.com`;

  s3Client = new S3Client({
    region: process.env.S3_REGION,
    endpoint: endpoint && endpoint.toString(),
    forcePathStyle: Boolean(endpoint),
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY
    }
  });
}

async function saveProductImage(file) {
  if (!file) {
    return null;
  }

  const extension = getImageExtension(file);
  const filename = `${randomUUID()}${extension}`;

  if (storageType === 'local') {
    await fs.mkdir(uploadDirectory, { recursive: true });
    await fs.writeFile(path.join(uploadDirectory, filename), file.buffer, { flag: 'wx' });
    return { url: `/uploads/${filename}` };
  }

  const key = `products/${filename}`;
  await s3Client.send(new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: file.buffer,
    ContentLength: file.buffer.length,
    ContentType: file.mimetype,
    CacheControl: 'private, max-age=900'
  }));

  return { url: `s3://${bucket}/${key}` };
}

async function getProductImageUrl(imagePath) {
  if (typeof imagePath !== 'string' || imagePath.length === 0 || imagePath.startsWith('/uploads/')) {
    return imagePath || null;
  }

  if (!s3Client) {
    return imagePath;
  }

  let storedObject;
  try {
    storedObject = new URL(imagePath);
  } catch {
    return imagePath;
  }

  const key = storedObject.pathname.slice(1);
  if (storedObject.protocol !== 's3:' || storedObject.hostname !== bucket
      || !/^products\/[a-f0-9-]+\.(jpg|png|webp)$/i.test(key)) {
    return imagePath;
  }

  return getSignedUrl(
    s3Client,
    new GetObjectCommand({ Bucket: bucket, Key: key }),
    { expiresIn: 900 }
  );
}

async function removeLocalImage(imagePath) {
  if (!/^\/uploads\/[a-f0-9-]+\.(jpg|png|webp)$/i.test(imagePath)) {
    return;
  }

  try {
    await fs.unlink(path.join(uploadDirectory, path.basename(imagePath)));
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('Unable to remove a product image file:', error);
    }
  }
}

async function removeProductImage(imagePath) {
  if (typeof imagePath !== 'string' || imagePath.length === 0) {
    return;
  }

  if (imagePath.startsWith('/uploads/')) {
    return removeLocalImage(imagePath);
  }

  if (!s3Client) {
    return;
  }

  let storedObject;
  try {
    storedObject = new URL(imagePath);
  } catch {
    return;
  }

  const key = storedObject.pathname.slice(1);
  if (storedObject.protocol !== 's3:' || storedObject.hostname !== bucket
      || !/^products\/[a-f0-9-]+\.(jpg|png|webp)$/i.test(key)) {
    return;
  }

  try {
    await s3Client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  } catch (error) {
    console.error('Unable to remove a product image from object storage:', error);
  }
}

module.exports = { imageOrigin, getProductImageUrl, saveProductImage, removeProductImage };
