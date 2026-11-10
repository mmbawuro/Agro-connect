const bcrypt = require('bcrypt');
const { randomBytes } = require('node:crypto');
const { validationResult } = require('express-validator');
const { queryPool: pool } = require('../config/db');
const { cookieName, cookieOptions } = require('../config/session');

const bcryptRounds = 12;
const dummyPasswordHash = bcrypt.hash(randomBytes(32).toString('hex'), bcryptRounds);

function sendValidationErrors(req, res) {
  const errors = validationResult(req);
  if (errors.isEmpty()) {
    return false;
  }

  res.status(400).json({
    error: 'Please correct the highlighted fields.',
    details: errors.array().map(({ path, msg }) => ({ field: path, message: msg }))
  });
  return true;
}

function regenerateSession(req, userId) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) {
        return reject(error);
      }

      req.session.userId = String(userId);
      req.session.save((saveError) => {
        if (saveError) {
          return reject(saveError);
        }
        resolve();
      });
    });
  });
}

async function register(req, res, next) {
  if (sendValidationErrors(req, res)) {
    return;
  }

  const { fullName, email, password, phone, state } = req.body;
  const role = 'customer';

  try {
    const passwordHash = await bcrypt.hash(password, bcryptRounds);
    const [result] = await pool.execute(
      `INSERT INTO users (full_name, email, password_hash, role, phone, state)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [fullName, email, passwordHash, role, phone || null, state || null]
    );

    await regenerateSession(req, result.insertId);
    res.status(201).json({
      user: {
        id: String(result.insertId),
        fullName,
        email,
        role
      }
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    next(error);
  }
}

async function login(req, res, next) {
  if (sendValidationErrors(req, res)) {
    return;
  }

  try {
    const [rows] = await pool.execute(
      `SELECT id, full_name AS fullName, email, password_hash AS passwordHash, role
       FROM users
       WHERE email = ? AND is_active = TRUE
       LIMIT 1`,
      [req.body.email]
    );

    const user = rows[0];
    const passwordHash = user ? user.passwordHash : await dummyPasswordHash;
    const passwordMatches = await bcrypt.compare(req.body.password, passwordHash);

    if (!passwordMatches) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }

    await regenerateSession(req, user.id);
    res.json({
      user: {
        id: String(user.id),
        fullName: user.fullName,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    next(error);
  }
}

function me(req, res) {
  const { id, fullName, email, role } = req.user;
  res.json({ user: { id: String(id), fullName, email, role } });
}

function logout(req, res, next) {
  req.session.destroy((error) => {
    if (error) {
      return next(error);
    }

    res.clearCookie(cookieName, {
      path: cookieOptions.path,
      httpOnly: cookieOptions.httpOnly,
      secure: cookieOptions.secure,
      sameSite: cookieOptions.sameSite
    });
    res.status(204).end();
  });
}

module.exports = { register, login, me, logout };
