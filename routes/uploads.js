const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const db = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const { getPrivateConversation } = require('../utils/private-messages');
const { processUploadedImage } = require('../utils/image-upload');
const { logSecurityEvent } = require('../utils/security');
const { canUseGifAvatar } = require('../utils/points');

const router = express.Router();
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const MAX_DAILY_AVATARS = 5;
const MAX_DAILY_UPLOADS = 20;
const MAX_DAILY_STICKERS = 25;
const MAX_DAILY_BYTES = 50 * 1024 * 1024;
const MAX_ACTIVE_UPLOADS = 2;
const MAX_ACTIVE_UPLOADS_PER_USER = 1;
const MAX_STORED_UPLOADS = Math.max(100, Number.parseInt(process.env.MAX_STORED_UPLOADS, 10) || 10000);
const MAX_STORED_UPLOAD_BYTES = Math.max(100 * 1024 * 1024, Number.parseInt(process.env.MAX_STORED_UPLOAD_BYTES, 10) || 5 * 1024 * 1024 * 1024);
const uploadDirectory = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.join(__dirname, '..', 'storage', 'uploads');
fs.mkdirSync(uploadDirectory, { recursive: true, mode: 0o700 });
try { fs.chmodSync(uploadDirectory, 0o700); } catch (_error) { /* système sans chmod */ }

const parseImageBody = express.raw({ type: () => true, limit: MAX_IMAGE_BYTES });
const activeUploadsByUser = new Map();
let activeUploads = 0;
const AVATAR_CROP_POSITIONS = new Set([
  'centre', 'north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest',
]);

function validCsrf(req) {
  const expected = String(req.session.csrfToken || '');
  const received = String(req.get('x-csrf-token') || '');
  return /^[a-f0-9]{64}$/.test(expected)
    && /^[a-f0-9]{64}$/.test(received)
    && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received));
}

function originalFileName(req, extension) {
  let decoded = '';
  try { decoded = decodeURIComponent(String(req.get('x-file-name') || '')); } catch (_error) { decoded = ''; }
  const base = path.basename(decoded);
  const stem = base.slice(0, Math.max(0, base.length - path.extname(base).length))
    .replace(/[^a-zA-Z0-9À-ÿ._ -]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 110);
  return `${stem || 'image'}.${extension}`;
}

function safeDownloadName(value) {
  return String(value || 'image.webp')
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}._ -]/gu, '_')
    .replace(/^\.+/, '')
    .slice(0, 120) || 'image.webp';
}

function acquireUploadSlot(req, res, next) {
  const userId = req.user.id;
  const userActive = activeUploadsByUser.get(userId) || 0;
  if (activeUploads >= MAX_ACTIVE_UPLOADS || userActive >= MAX_ACTIVE_UPLOADS_PER_USER) {
    logSecurityEvent(req, {
      type: 'upload_concurrency_reached',
      severity: 'warning',
      statusCode: 429,
      details: 'Traitement d’image simultané refusé',
    });
    res.set('Retry-After', '5');
    return res.status(429).json({ error: 'Une image est déjà en cours de traitement. Réessaie dans quelques secondes.' });
  }

  activeUploads += 1;
  activeUploadsByUser.set(userId, userActive + 1);
  let released = false;
  req.releaseUploadSlot = () => {
    if (released) return;
    released = true;
    activeUploads = Math.max(0, activeUploads - 1);
    const remaining = Math.max(0, (activeUploadsByUser.get(userId) || 1) - 1);
    if (remaining) activeUploadsByUser.set(userId, remaining);
    else activeUploadsByUser.delete(userId);
  };
  return next();
}

const reserveUpload = db.transaction((image) => {
  if (image.purpose === 'avatar') {
    const dailyAvatars = db.prepare(
      "SELECT COUNT(*) AS uploads FROM uploaded_images WHERE user_id = ? AND purpose = 'avatar' AND created_at >= datetime('now', '-1 day')"
    ).get(image.userId).uploads;
    if (dailyAvatars >= MAX_DAILY_AVATARS) {
      return { ok: false, reason: 'avatar_quota' };
    }
  }

  if (image.purpose === 'sticker') {
    const dailyStickers = db.prepare(
      "SELECT COUNT(*) AS uploads FROM uploaded_images WHERE user_id = ? AND purpose = 'sticker' AND created_at >= datetime('now', '-1 day')"
    ).get(image.userId).uploads;
    if (dailyStickers >= MAX_DAILY_STICKERS) return { ok: false, reason: 'sticker_quota' };
  }

  const usage = db.prepare(
    `SELECT COUNT(*) AS uploads, COALESCE(SUM(byte_size), 0) AS bytes
     FROM uploaded_images WHERE user_id = ? AND created_at >= datetime('now', '-1 day')`
  ).get(image.userId);
  if (image.purpose !== 'sticker' && (usage.uploads >= MAX_DAILY_UPLOADS || usage.bytes + image.byteSize > MAX_DAILY_BYTES)) {
    return { ok: false, reason: 'user_quota' };
  }

  const globalUsage = db.prepare(
    'SELECT COUNT(*) AS uploads, COALESCE(SUM(byte_size), 0) AS bytes FROM uploaded_images'
  ).get();
  if (globalUsage.uploads >= MAX_STORED_UPLOADS || globalUsage.bytes + image.byteSize > MAX_STORED_UPLOAD_BYTES) {
    return { ok: false, reason: 'global_capacity' };
  }

  db.prepare(
    `INSERT INTO uploaded_images
     (token, user_id, storage_name, original_name, mime_type, byte_size, purpose, is_animated, visibility, conversation_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    image.token,
    image.userId,
    image.storageName,
    image.originalName,
    image.mime,
    image.byteSize,
    image.purpose,
    image.isAnimated ? 1 : 0,
    image.visibility,
    image.conversationId
  );
  return { ok: true };
});

function claimPrivateUploads(userId, conversationId, body) {
  const tokens = [...new Set(
    [...String(body || '').matchAll(/\/media\/([a-f0-9]{48})(?:\b|$)/gi)].map((match) => match[1].toLowerCase())
  )];
  if (!tokens.length) return;
  const claim = db.prepare(
    `UPDATE uploaded_images SET visibility = 'private', conversation_id = ?
     WHERE token = ? AND user_id = ? AND visibility = 'private_pending'`
  );
  tokens.forEach((token) => claim.run(conversationId, token, userId));
}

router.post('/api/images', requireAuth, (req, res, next) => {
  if (!validCsrf(req)) {
    logSecurityEvent(req, { type: 'upload_csrf_failed', severity: 'warning', statusCode: 403 });
    return res.status(403).json({ error: 'La vérification de sécurité a expiré. Recharge la page.' });
  }
  return next();
}, acquireUploadSlot, (req, res, next) => {
  parseImageBody(req, res, (error) => {
    if (!error) return next();
    req.releaseUploadSlot?.();
    const tooLarge = error.type === 'entity.too.large';
    logSecurityEvent(req, {
      type: tooLarge ? 'upload_too_large' : 'upload_invalid_file',
      severity: 'warning',
      statusCode: tooLarge ? 413 : 400,
      details: tooLarge ? 'Image source supérieure à 5 Mo' : 'Corps d’upload illisible',
    });
    return res.status(tooLarge ? 413 : 400).json({
      error: tooLarge ? 'L’image dépasse la limite de 5 Mo.' : 'Image illisible.',
    });
  });
}, async (req, res) => {
  let destination = '';
  let committed = false;
  try {
    const requestedScope = String(req.query.scope || 'public');
    if (!['public', 'private', 'avatar', 'sticker'].includes(requestedScope)) {
      return res.status(400).json({ error: 'Type d’upload invalide.' });
    }
    const isAvatarUpload = requestedScope === 'avatar';
    const isStickerUpload = requestedScope === 'sticker';
    if (isAvatarUpload && req.body.length > MAX_AVATAR_BYTES) {
      return res.status(413).json({ error: 'La photo de profil dépasse la limite de 2 Mo.' });
    }

    const conversationId = Number.parseInt(req.query.conversation_id, 10) || null;
    let visibility = 'public';
    if (requestedScope === 'private') {
      if (conversationId) {
        if (!getPrivateConversation(conversationId, req.user.id)) {
          return res.status(404).json({ error: 'Conversation privée introuvable.' });
        }
        visibility = 'private';
      } else {
        visibility = 'private_pending';
      }
    }

    const cropPosition = AVATAR_CROP_POSITIONS.has(String(req.query.position || ''))
      ? String(req.query.position)
      : 'centre';
    const processed = await processUploadedImage(req.body, {
      maxOutputDimension: isAvatarUpload ? 512 : (isStickerUpload ? 1024 : 4096),
      square: isAvatarUpload,
      position: cropPosition,
    });
    const isAnimated = processed.pages > 1;
    const frameHeight = processed.frameHeight || Math.max(1, Math.round(processed.height / processed.pages));
    if (isAvatarUpload) {
      if (!['jpeg', 'png', 'gif'].includes(processed.sourceFormat)) {
        return res.status(415).json({ error: 'La photo de profil doit être au format PNG, JPEG/JPG ou GIF.' });
      }
      if (isAnimated && !canUseGifAvatar(req.user)) {
        return res.status(403).json({ error: 'Les avatars GIF sont accessibles à partir du rang Platine (5 000 points).' });
      }
      const invalidAnimatedDimensions = isAnimated && (
        processed.width < 64 || frameHeight < 64
        || processed.width > 1024 || frameHeight > 1600
      );
      const invalidStaticDimensions = !isAnimated && (
        processed.width < 128 || frameHeight < 128
        || processed.width > 2048 || frameHeight > 2048
        || processed.width !== frameHeight
      );
      if (invalidAnimatedDimensions || invalidStaticDimensions) {
        return res.status(415).json({
          error: isAnimated
            ? 'Le GIF doit mesurer entre 64 px et 1 024 × 1 600 px.'
            : 'La photo doit être carrée, entre 128 × 128 px et 2 048 × 2 048 px.',
        });
      }
    }
    if (isStickerUpload && (processed.width > 1024 || frameHeight > 1024)) {
      return res.status(415).json({ error: 'Un sticker doit mesurer au maximum 1 024 px de côté.' });
    }

    const token = crypto.randomBytes(24).toString('hex');
    const storageName = `${crypto.randomBytes(24).toString('hex')}.${processed.extension}`;
    destination = path.join(uploadDirectory, storageName);
    await fs.promises.writeFile(destination, processed.buffer, { flag: 'wx', mode: 0o600 });

    const reservation = reserveUpload({
      token,
      userId: req.user.id,
      storageName,
      originalName: originalFileName(req, processed.extension),
      mime: processed.mime,
      byteSize: processed.byteSize,
      purpose: isAvatarUpload ? 'avatar' : (isStickerUpload ? 'sticker' : 'message'),
      isAnimated,
      visibility,
      conversationId: visibility === 'private' ? conversationId : null,
    });
    if (!reservation.ok) {
      await fs.promises.unlink(destination).catch(() => {});
      destination = '';
      if (reservation.reason === 'global_capacity') {
        logSecurityEvent(req, {
          type: 'upload_capacity_reached',
          severity: 'critical',
          statusCode: 507,
          details: 'Capacité globale du stockage des images atteinte',
        });
        return res.status(507).json({ error: 'Le stockage des images est momentanément indisponible.' });
      }
      if (reservation.reason === 'avatar_quota') {
        return res.status(429).json({ error: 'Tu peux envoyer au maximum 5 photos de profil par période de 24 heures.' });
      }
      if (reservation.reason === 'sticker_quota') {
        return res.status(429).json({ error: 'Tu peux envoyer au maximum 25 stickers par période de 24 heures.' });
      }
      return res.status(429).json({ error: 'Ton quota d’images des dernières 24 heures est atteint.' });
    }
    committed = true;
    return res.status(201).json({
      url: `/media/${token}`,
      mime: processed.mime,
      purpose: isAvatarUpload ? 'avatar' : (isStickerUpload ? 'sticker' : 'message'),
    });
  } catch (error) {
    if (!committed && destination) await fs.promises.unlink(destination).catch(() => {});
    const rejectedCodes = new Set([
      'UNSUPPORTED_IMAGE',
      'INVALID_IMAGE',
      'INVALID_DIMENSIONS',
      'ANIMATION_TOO_LARGE',
      'ANIMATION_DIMENSIONS',
      'OUTPUT_TOO_LARGE',
    ]);
    if (rejectedCodes.has(error.code)) {
      const statusCode = error.code === 'OUTPUT_TOO_LARGE' ? 413 : 415;
      logSecurityEvent(req, {
        type: error.code === 'INVALID_DIMENSIONS' ? 'upload_invalid_dimensions' : 'upload_invalid_file',
        severity: 'warning',
        statusCode,
        details: `Image refusée par le décodeur (${error.code})`,
      });
      return res.status(statusCode).json({ error: error.message });
    }
    console.error('[upload] Enregistrement impossible:', error.message);
    return res.status(500).json({ error: 'L’image n’a pas pu être enregistrée.' });
  } finally {
    req.releaseUploadSlot?.();
  }
});

router.get('/media/:token([a-f0-9]{48})', (req, res) => {
  const image = db.prepare('SELECT * FROM uploaded_images WHERE token = ?').get(req.params.token);
  if (!image) return res.status(404).end();
  if (image.purpose === 'sticker') {
    const sticker = db.prepare('SELECT status FROM stickers WHERE image_token = ?').get(image.token);
    if (sticker?.status === 'removed') return res.status(404).end();
  }
  if (image.visibility !== 'public') {
    const allowed = req.user && (
      image.user_id === req.user.id
      || (image.conversation_id && getPrivateConversation(image.conversation_id, req.user.id))
    );
    if (!allowed) return res.status(404).end();
  }
  if (!/^[a-f0-9]{48}\.(?:png|jpe?g|gif|webp)$/i.test(image.storage_name)) {
    logSecurityEvent(req, {
      type: 'upload_integrity_mismatch',
      severity: 'critical',
      statusCode: 404,
      details: 'Nom de stockage invalide dans la base',
    });
    return res.status(404).end();
  }
  if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(image.mime_type)) return res.status(404).end();

  const absolutePath = path.resolve(uploadDirectory, image.storage_name);
  if (path.dirname(absolutePath) !== uploadDirectory) return res.status(404).end();
  let stat;
  try { stat = fs.lstatSync(absolutePath); } catch { return res.status(404).end(); }
  if (stat.isSymbolicLink() || !stat.isFile() || stat.size !== image.byte_size) {
    logSecurityEvent(req, {
      type: 'upload_integrity_mismatch',
      severity: 'critical',
      statusCode: 404,
      details: 'Fichier média absent, irrégulier ou de taille inattendue',
    });
    return res.status(404).end();
  }

  res.set({
    'Content-Type': image.mime_type,
    'Content-Disposition': `inline; filename="${safeDownloadName(image.original_name)}"`,
    'Cache-Control': image.visibility === 'public' ? 'public, max-age=31536000, immutable' : 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  });
  return res.sendFile(absolutePath);
});

module.exports = { router, claimPrivateUploads };
