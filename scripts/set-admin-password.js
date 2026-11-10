require('dotenv').config();
const bcrypt = require('bcrypt');
const { queryPool: pool } = require('../config/db');

const adminEmail = 'admin@agroconnect.com';
const bcryptRounds = 12;

async function setAdminPassword() {
  const password = process.env.ADMIN_PASSWORD;
  if (!password || Buffer.byteLength(password, 'utf8') < 16 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('Set ADMIN_PASSWORD in .env to a value between 16 and 72 bytes.');
  }

  const [admins] = await pool.execute(
    'SELECT id FROM users WHERE email = ? AND role = ? LIMIT 1',
    [adminEmail, 'admin']
  );
  if (admins.length === 0) {
    throw new Error(`${adminEmail} does not exist as an administrator. Run npm run seed:admin first.`);
  }

  const passwordHash = await bcrypt.hash(password, bcryptRounds);
  const [result] = await pool.execute(
    'UPDATE users SET password_hash = ? WHERE id = ? AND role = ?',
    [passwordHash, admins[0].id, 'admin']
  );
  if (result.affectedRows !== 1) {
    throw new Error('The administrator password was not updated.');
  }

  console.log(`Administrator password updated for ${adminEmail}.`);
}

setAdminPassword()
  .catch((error) => {
    console.error('Unable to set the administrator password:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
