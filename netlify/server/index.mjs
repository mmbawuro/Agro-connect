import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { onShutdown, onStart } from '@netlify/server';

if (process.env.NODE_ENV !== 'production') {
  throw new Error('Set NODE_ENV=production in Netlify runtime environment variables.');
}
if (process.env.IMAGE_STORAGE !== 's3') {
  throw new Error('Set IMAGE_STORAGE=s3 and configure persistent product-image storage before deploying.');
}

const require = createRequire(import.meta.url);
const app = require('../../app.js');
const { queryPool: pool } = require('../../config/db.js');
const { store: sessionStore } = require('../../config/session.js');

onStart(async () => {
  await Promise.all([
    pool.query('SELECT 1 FROM users LIMIT 0'),
    pool.query('SELECT 1 FROM sessions LIMIT 0'),
    sessionStore.onReady()
  ]);
});

onShutdown(async ({ drained }) => {
  await drained;
  try {
    await sessionStore.close();
  } finally {
    await pool.end();
  }
});

export default createServer(app);
