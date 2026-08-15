const db = require('../db/database');

const MAX_MENTIONS = 5;
const USERNAME_PATTERN = /(^|[^A-Za-z0-9_@-])@([A-Za-z0-9_-]{3,20})\b/g;

function extractMentionNames(body) {
  const names = [];
  const seen = new Set();
  for (const match of String(body || '').matchAll(USERNAME_PATTERN)) {
    const normalized = match[2].toLowerCase();
    if (!seen.has(normalized)) {
      seen.add(normalized);
      names.push(match[2]);
    }
  }
  return names;
}

function resolveMentionedUsers(body, actorId) {
  const names = extractMentionNames(body);
  if (names.length > MAX_MENTIONS) {
    const error = new Error(`Un message peut mentionner au maximum ${MAX_MENTIONS} utilisateurs.`);
    error.code = 'TOO_MANY_MENTIONS';
    throw error;
  }
  if (!names.length) return [];
  const findUser = db.prepare(
    `SELECT users.id, users.username, users.role
     FROM users
     WHERE users.username = ? COLLATE NOCASE AND users.id != ?
       AND NOT EXISTS (
         SELECT 1 FROM sanctions active
         WHERE active.user_id = users.id AND active.revoked_at IS NULL
           AND (active.type = 'ban' OR active.ends_at > datetime('now'))
       )`
  );
  return names.map((name) => findUser.get(name, actorId)).filter(Boolean);
}

module.exports = { MAX_MENTIONS, USERNAME_PATTERN, extractMentionNames, resolveMentionedUsers };
