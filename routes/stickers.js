const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const { requireModerationAccess } = require('../middleware/moderation-access');
const { MODERATION_ROLES, logModeration } = require('../utils/moderation');
const {
  normalizeStickerText, parseStickerTags, searchableStickerText,
} = require('../utils/stickers');

const router = express.Router();
const CATALOG_PAGE_SIZE = 30;
const searchLimiter = rateLimit({ windowMs: 60 * 1000, limit: 90, standardHeaders: true, legacyHeaders: false });

function stickerById(id) {
  return db.prepare(
    `SELECT stickers.*, uploaded_images.byte_size, uploaded_images.mime_type
     FROM stickers JOIN uploaded_images ON uploaded_images.token = stickers.image_token
     WHERE stickers.id = ?`
  ).get(id);
}

function escapeLike(value) {
  return String(value || '').replace(/[\\%_]/g, '\\$&');
}

function tagsForStickers(stickers) {
  if (!stickers.length) return stickers;
  const statement = db.prepare('SELECT tag FROM sticker_tags WHERE sticker_id = ? ORDER BY normalized_tag');
  return stickers.map((sticker) => ({ ...sticker, tags: statement.all(sticker.id).map((row) => row.tag) }));
}

router.get('/api/stickers', requireAuth, searchLimiter, (req, res) => {
  const tab = ['popular', 'recent', 'favorites', 'mine'].includes(req.query.tab) ? req.query.tab : 'popular';
  const query = searchableStickerText(req.query.q, 50);
  const likeQuery = escapeLike(query);
  const page = Math.min(100, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
  const parameters = [req.user.id, query, `${likeQuery}%`, `%${likeQuery}%`];
  let tabFilter = '';
  let order = 'stickers.usage_count DESC, stickers.id DESC';
  if (tab === 'recent') order = 'stickers.id DESC';
  if (tab === 'favorites') tabFilter = 'AND favorites.user_id IS NOT NULL';
  if (tab === 'mine') tabFilter = 'AND stickers.uploader_id = ?';
  if (tab === 'mine') parameters.push(req.user.id);
  parameters.push(CATALOG_PAGE_SIZE, (page - 1) * CATALOG_PAGE_SIZE);
  const stickers = db.prepare(
    `SELECT stickers.id, stickers.image_token, stickers.label, stickers.usage_count,
      stickers.uploader_id, users.username AS uploader_name,
      CASE WHEN favorites.user_id IS NULL THEN 0 ELSE 1 END AS is_favorite
     FROM stickers JOIN users ON users.id = stickers.uploader_id
     LEFT JOIN sticker_favorites favorites ON favorites.sticker_id = stickers.id AND favorites.user_id = ?
     WHERE stickers.status = 'active'
       AND (? = '' OR stickers.normalized_label LIKE ? ESCAPE '\\' OR EXISTS (
         SELECT 1 FROM sticker_tags searched
         WHERE searched.sticker_id = stickers.id AND searched.normalized_tag LIKE ? ESCAPE '\\'
       )) ${tabFilter}
     ORDER BY CASE WHEN ? != '' AND stickers.normalized_label = ? THEN 0 ELSE 1 END, ${order}
     LIMIT ? OFFSET ?`
  ).all(...parameters.slice(0, -2), query, query, ...parameters.slice(-2));
  res.set('Cache-Control', 'private, no-store');
  return res.json({ stickers: tagsForStickers(stickers), page, hasMore: stickers.length === CATALOG_PAGE_SIZE });
});

router.post('/api/stickers', requireAuth, (req, res) => {
  const imageToken = String(req.body.image_token || '').toLowerCase();
  const label = normalizeStickerText(req.body.label, 50);
  const tags = parseStickerTags(req.body.tags);
  if (!/^[a-f0-9]{48}$/.test(imageToken) || label.length < 2 || !tags.length) {
    return res.status(400).json({ error: 'Ajoute un nom et au moins un tag valide.' });
  }
  const image = db.prepare(
    `SELECT token FROM uploaded_images
     WHERE token = ? AND user_id = ? AND purpose = 'sticker' AND visibility = 'public'`
  ).get(imageToken, req.user.id);
  if (!image) return res.status(404).json({ error: 'Image de sticker introuvable.' });
  const activeCount = db.prepare(
    "SELECT COUNT(*) AS c FROM stickers WHERE uploader_id = ? AND status = 'active'"
  ).get(req.user.id).c;
  if (activeCount >= 500) return res.status(409).json({ error: 'Tu as déjà 500 stickers actifs.' });
  try {
    const create = db.transaction(() => {
      const result = db.prepare(
        `INSERT INTO stickers (image_token, uploader_id, label, normalized_label)
         VALUES (?, ?, ?, ?)`
      ).run(imageToken, req.user.id, label, searchableStickerText(label, 50));
      const insertTag = db.prepare(
        'INSERT INTO sticker_tags (sticker_id, tag, normalized_tag) VALUES (?, ?, ?)'
      );
      tags.forEach((tag) => insertTag.run(result.lastInsertRowid, tag.tag, tag.normalized));
      return result.lastInsertRowid;
    });
    const id = create();
    return res.status(201).json({ ok: true, id: Number(id), url: `/media/${imageToken}` });
  } catch (error) {
    if (String(error.code || '').startsWith('SQLITE_CONSTRAINT')) {
      return res.status(409).json({ error: 'Cette image est déjà publiée comme sticker.' });
    }
    throw error;
  }
});

router.post('/api/stickers/:id/favori', requireAuth, (req, res) => {
  const sticker = db.prepare("SELECT id FROM stickers WHERE id = ? AND status = 'active'").get(req.params.id);
  if (!sticker) return res.status(404).json({ error: 'Sticker introuvable.' });
  const existing = db.prepare('SELECT 1 FROM sticker_favorites WHERE user_id = ? AND sticker_id = ?').get(req.user.id, sticker.id);
  if (existing) db.prepare('DELETE FROM sticker_favorites WHERE user_id = ? AND sticker_id = ?').run(req.user.id, sticker.id);
  else db.prepare('INSERT INTO sticker_favorites (user_id, sticker_id) VALUES (?, ?)').run(req.user.id, sticker.id);
  return res.json({ ok: true, favorite: !existing });
});

router.post('/api/stickers/:id/signaler', requireAuth, (req, res) => {
  const sticker = db.prepare("SELECT id FROM stickers WHERE id = ? AND status = 'active'").get(req.params.id);
  if (!sticker) return res.status(404).json({ error: 'Sticker introuvable.' });
  const reason = normalizeStickerText(req.body.reason, 300);
  if (reason.length < 3) return res.status(400).json({ error: 'Précise brièvement le problème.' });
  db.prepare(
    `INSERT INTO sticker_reports (sticker_id, reporter_id, reason) VALUES (?, ?, ?)
     ON CONFLICT(sticker_id, reporter_id) DO UPDATE SET reason = excluded.reason, status = 'open', created_at = datetime('now')`
  ).run(sticker.id, req.user.id, reason);
  return res.json({ ok: true });
});

router.post('/api/stickers/:id/retirer', requireAuth, (req, res) => {
  const result = db.prepare(
    "UPDATE stickers SET status = 'retired', updated_at = datetime('now') WHERE id = ? AND uploader_id = ? AND status = 'active'"
  ).run(req.params.id, req.user.id);
  if (!result.changes) return res.status(404).json({ error: 'Sticker introuvable.' });
  return res.json({ ok: true });
});

router.post('/api/stickers/:id/modifier', requireAuth, (req, res) => {
  const sticker = db.prepare(
    "SELECT * FROM stickers WHERE id = ? AND uploader_id = ? AND status = 'active'"
  ).get(req.params.id, req.user.id);
  if (!sticker) return res.status(404).json({ error: 'Sticker introuvable.' });
  const label = normalizeStickerText(req.body.label, 50);
  const tags = parseStickerTags(req.body.tags);
  if (label.length < 2 || !tags.length) return res.status(400).json({ error: 'Ajoute un nom et au moins un tag valide.' });
  const update = db.transaction(() => {
    db.prepare(
      "UPDATE stickers SET label = ?, normalized_label = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(label, searchableStickerText(label, 50), sticker.id);
    db.prepare('DELETE FROM sticker_tags WHERE sticker_id = ?').run(sticker.id);
    const insert = db.prepare('INSERT INTO sticker_tags (sticker_id, tag, normalized_tag) VALUES (?, ?, ?)');
    tags.forEach((tag) => insert.run(sticker.id, tag.tag, tag.normalized));
  });
  update();
  return res.json({ ok: true });
});

router.get('/admin/stickers', requireAuth, requireRole(...MODERATION_ROLES), requireModerationAccess, (req, res) => {
  const reports = db.prepare(
    `SELECT sticker_reports.*, stickers.label, stickers.image_token,
      (SELECT GROUP_CONCAT(tag, ', ') FROM sticker_tags WHERE sticker_id = stickers.id) AS sticker_tags,
      reporter.username AS reporter_name, uploader.username AS uploader_name
     FROM sticker_reports JOIN stickers ON stickers.id = sticker_reports.sticker_id
     JOIN users reporter ON reporter.id = sticker_reports.reporter_id
     JOIN users uploader ON uploader.id = stickers.uploader_id
     WHERE sticker_reports.status = 'open' ORDER BY sticker_reports.id DESC LIMIT 100`
  ).all();
  return res.render('admin/stickers', { reports, pageTitle: 'Stickers signalés' });
});

router.post('/admin/stickers/:id/moderer', requireAuth, requireRole(...MODERATION_ROLES), requireModerationAccess, (req, res) => {
  const sticker = stickerById(req.params.id);
  if (!sticker) return res.status(404).render('error', { message: 'Sticker introuvable.', statusCode: 404 });
  const action = ['dismiss', 'update'].includes(req.body.action) ? req.body.action : 'remove';
  const replacementLabel = normalizeStickerText(req.body.label, 50);
  const replacementTags = parseStickerTags(req.body.tags);
  if (action === 'update' && (replacementLabel.length < 2 || !replacementTags.length)) {
    req.session.toast = { type: 'error', message: 'Le nom et au moins un tag sont nécessaires.' };
    return res.redirect('/admin/stickers');
  }
  const tx = db.transaction(() => {
    if (action === 'remove') {
      db.prepare("UPDATE stickers SET status = 'removed', updated_at = datetime('now') WHERE id = ?").run(sticker.id);
    } else if (action === 'update') {
      db.prepare(
        "UPDATE stickers SET label = ?, normalized_label = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(replacementLabel, searchableStickerText(replacementLabel, 50), sticker.id);
      db.prepare('DELETE FROM sticker_tags WHERE sticker_id = ?').run(sticker.id);
      const insert = db.prepare('INSERT INTO sticker_tags (sticker_id, tag, normalized_tag) VALUES (?, ?, ?)');
      replacementTags.forEach((tag) => insert.run(sticker.id, tag.tag, tag.normalized));
    }
    db.prepare(
      `UPDATE sticker_reports SET status = ? WHERE sticker_id = ? AND status = 'open'`
    ).run(action === 'dismiss' ? 'dismissed' : 'resolved', sticker.id);
  });
  tx();
  logModeration(
    req.user.id, sticker.uploader_id,
    action === 'remove' ? 'sticker_removed' : 'sticker_report_resolved',
    `Sticker #${sticker.id} « ${sticker.label} » ${action === 'remove' ? 'retiré' : action === 'update' ? 'corrigé' : 'conservé'}`
  );
  req.session.toast = { type: 'success', message: action === 'remove' ? 'Le sticker a été retiré.' : action === 'update' ? 'Le sticker a été corrigé.' : 'Le signalement a été classé.' };
  return res.redirect('/admin/stickers');
});

module.exports = router;
