const bcrypt = require('bcrypt');
const db = require('./db');

function findUserByEmail(email) {
  return db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || '').toLowerCase().trim());
}

function verifyLogin(email, password) {
  const user = findUserByEmail(email);
  if (!user) return null;
  const ok = bcrypt.compareSync(String(password || ''), user.password_hash);
  return ok ? user : null;
}

function requireLogin(req, res, next) {
  if (req.session && req.session.userId) return next();
  return res.redirect('/admin/login');
}

function requireAdmin(req, res, next) {
  if (req.session && req.session.role === 'admin') return next();
  return res.status(403).send('Admins only.');
}

// Makes the logged-in user's basic info available to every admin view
// without each route handler having to pass it explicitly.
function currentUserLocals(req, res, next) {
  res.locals.currentUser = req.session && req.session.userId
    ? { id: req.session.userId, name: req.session.name, role: req.session.role }
    : null;
  next();
}

module.exports = { findUserByEmail, verifyLogin, requireLogin, requireAdmin, currentUserLocals };
