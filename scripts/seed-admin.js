require('dotenv').config();
const { randomBytes } = require('node:crypto');
const bcrypt = require('bcrypt');
const { queryPool: pool } = require('../config/db');

const adminName = 'Agro Connect Admin';
const adminEmail = 'admin@agroconnect.com';
const bcryptRounds = 12;

async function seedAdmin() {
  const [existingUsers] = await pool.execute(
    'SELECT id, role FROM users WHERE email = ? LIMIT 1',
    [adminEmail]
  );

  if (existingUsers.length > 0) {
    if (existingUsers[0].role !== 'admin') {
      throw new Error(`${adminEmail} already belongs to a non-admin account; no role was changed.`);
    }
    console.log('The Agro Connect administrator account already exists; no credentials were changed.');
    return;
  }

  const passwordFromEnvironment = process.env.ADMIN_PASSWORD;
  const password = passwordFromEnvironment || randomBytes(24).toString('base64url');
  if (Buffer.byteLength(password, 'utf8') < 16 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('ADMIN_PASSWORD must be between 16 and 72 bytes for secure bcrypt hashing.');
  }

  const passwordHash = await bcrypt.hash(password, bcryptRounds);
  const [result] = await pool.execute(
    `INSERT IGNORE INTO users (full_name, email, password_hash, role)
     VALUES (?, ?, ?, 'admin')`,
    [adminName, adminEmail, passwordHash]
  );

  const [createdUsers] = await pool.execute(
    'SELECT id, role FROM users WHERE email = ? LIMIT 1',
    [adminEmail]
  );
  if (createdUsers.length === 0 || createdUsers[0].role !== 'admin') {
    throw new Error(`${adminEmail} could not be created as an administrator.`);
  }
  if (result.affectedRows !== 1) {
    console.log('The Agro Connect administrator account was created concurrently; no credentials were changed.');
    return;
  }

  console.log('Administrator account created: admin@agroconnect.com');
  if (passwordFromEnvironment) {
    console.log('The configured ADMIN_PASSWORD was used; it was not printed.');
  } else {
    console.log(`One-time administrator password: ${password}`);
    console.log('Save this password securely. It will not be shown again.');
  }
}

seedAdmin()
  .catch((error) => {
    console.error('Unable to seed the administrator account:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
