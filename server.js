require('dotenv').config();

const app = require('./app');
const { queryPool: pool } = require('./config/db');
const { store: sessionStore } = require('./config/session');

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

let server;

let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.log(`${signal} received; shutting down Agro-Connect Market`);

  if (!server) {
    Promise.resolve(sessionStore.close())
      .then(() => pool.end())
      .catch((closeError) => {
        console.error('Error while closing database resources:', closeError);
        process.exitCode = 1;
      });
    return;
  }

  server.close(async (error) => {
    if (error) {
      console.error('Error while closing the HTTP server:', error);
      process.exitCode = 1;
    }

    try {
      await sessionStore.close();
      await pool.end();
    } catch (closeError) {
      console.error('Error while closing database resources:', closeError);
      process.exitCode = 1;
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

async function startServer() {
  await Promise.all([
    pool.query('SELECT 1 FROM users LIMIT 0'),
    pool.query('SELECT 1 FROM sessions LIMIT 0'),
    sessionStore.onReady()
  ]);

  server = app.listen(port, host, () => {
    console.log(`Agro-Connect Market listening on http://${host}:${port}`);
  });

  server.on('error', (error) => {
    console.error('Unable to start the HTTP server:', error);
    process.exitCode = 1;
  });

  if (shuttingDown) {
    server.close();
  }
}

startServer().catch(async (error) => {
  console.error('Unable to start Agro-Connect Market. Verify the database schema and connection settings:', error);
  process.exitCode = 1;
  try {
    await sessionStore.close();
    await pool.end();
  } catch (poolError) {
    console.error('Error while closing the MySQL connection pool:', poolError);
  }
});
