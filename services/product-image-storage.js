const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { DeleteObjectCommand, PutObjectCommand, S3Client } = require('@aws-sdk/client-s3');
const { getImageExtension } = require('../middleware/product-image-upload');

const uploadDirectory = path.join(__dirname, '..', 'public', 'uploads');
const storageType = process.env.IMAGE_STORAGE || (process.env.NODE_ENV === 'production' ? '' : 'local');

if (!['local', 's3'].includes(storageType)) {
  throw new Error('Set IMAGE_STORAGE to local or s3; production storage must be selected explicitly.');
}

let s3Client;
let bucket;
let publicBaseUrl;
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

  // PLACEHOLDER: until S3_PUBLIC_BASE_URL is set, image URLs are derived from the
  // bucket's own address. This only displays images if the bucket allows public
  // reads at that address (R2/MinIO API endpoints usually don't). Set
  // S3_PUBLIC_BASE_URL to your public bucket or CDN URL to replace this.
  // Accept an endpoint given as a bare host (e.g. "s3.example.com") by assuming HTTPS.
  const endpointValue = process.env.S3_ENDPOINT
    ? (/^[a-z][a-z0-9+.-]*:\/\//i.test(process.env.S3_ENDPOINT)
      ? process.env.S3_ENDPOINT
      : `https://${process.env.S3_ENDPOINT}`)
    : '';

  let publicBaseUrlValue = process.env.S3_PUBLIC_BASE_URL;
  if (!publicBaseUrlValue) {
    publicBaseUrlValue = endpointValue
      ? `${endpointValue.replace(/\/$/, '')}/${encodeURIComponent(process.env.S3_BUCKET)}`
      : `https://${process.env.S3_BUCKET}.s3.${process.env.S3_REGION}.amazonaws.com`;
    console.warn('S3_PUBLIC_BASE_URL is not set; using the bucket address as a placeholder image URL base. '
      + 'Set S3_PUBLIC_BASE_URL so uploaded product images display reliably.');
  }

  publicBaseUrl = new URL(publicBaseUrlValue);
  if (publicBaseUrl.protocol !== 'https:' || publicBaseUrl.username || publicBaseUrl.password
      || publicBaseUrl.search || publicBaseUrl.hash) {
    throw new Error('S3_PUBLIC_BASE_URL must be an HTTPS URL without credentials, query, or fragment.');
  }
  publicBaseUrl = publicBaseUrl.toString().replace(/\/$/, '');
  imageOrigin = new URL(publicBaseUrl).origin;
  bucket = process.env.S3_BUCKET;

  const endpoint = endpointValue ? new URL(endpointValue) : undefined;
  if (endpoint && endpoint.protocol !== 'https:' && process.env.NODE_ENV === 'production') {
    throw new Error('S3_ENDPOINT must use HTTPS in production.');
  }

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
    CacheControl: 'public, max-age=31536000, immutable'
  }));

  return { url: `${publicBaseUrl}/${key}` };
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

  let url;
  try {
    url = new URL(imagePath);
  } catch {
    return;
  }

  const base = new URL(publicBaseUrl);
  const basePath = base.pathname.replace(/\/$/, '');
  const key = url.pathname.startsWith(`${basePath}/`)
    ? url.pathname.slice(basePath.length + 1)
    : '';

  if (url.origin !== base.origin || url.search || url.hash
      || !/^products\/[a-f0-9-]+\.(jpg|png|webp)$/i.test(key)) {
    return;
  }

  try {
    await s3Client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  } catch (error) {
    console.error('Unable to remove a product image from object storage:', error);
  }
}

module.exports = { imageOrigin, saveProductImage, removeProductImage };
