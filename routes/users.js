const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db/database');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const suggestionsLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 45,
  standardHeaders: true,
  legacyHeaders: false,
});

router.get('/api/utilisateurs/suggestions', requireAuth, suggestionsLimiter, (req, res) => {
  const prefix = String(req.query.q || '').trim().slice(0, 20);
  if (!/^[A-Za-z0-9_-]{1,20}$/.test(prefix)) return res.json({ users: [] });
  const users = db.prepare(
    `SELECT username, role, avatar_url
     FROM users
     WHERE username LIKE ? ESCAPE '\\' COLLATE NOCASE AND id != ?
       AND NOT EXISTS (
         SELECT 1 FROM sanctions active
         WHERE active.user_id = users.id AND active.revoked_at IS NULL
           AND (active.type = 'ban' OR active.ends_at > datetime('now'))
       )
     ORDER BY CASE WHEN lower(username) = lower(?) THEN 0 ELSE 1 END, username COLLATE NOCASE
     LIMIT 8`
  ).all(`${prefix.replace(/[\\%_]/g, '\\$&')}%`, req.user.id, prefix);
  res.set('Cache-Control', 'private, no-store');
  return res.json({ users });
});

module.exports = router;
