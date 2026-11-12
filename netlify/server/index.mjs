import { createServer } from 'node:http';
import { onShutdown, onStart } from '@netlify/server';
import app from '../../app.js';
import database from '../../config/db.js';
import sessionConfig from '../../config/session.js';

if (process.env.NODE_ENV !== 'production') {
  throw new Error('Set NODE_ENV=production in Netlify runtime environment variables.');
}
if (process.env.IMAGE_STORAGE !== 's3') {
  throw new Error('Set IMAGE_STORAGE=s3 and configure persistent product-image storage before deploying.');
}

const { queryPool: pool } = database;
const { store: sessionStore } = sessionConfig;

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
