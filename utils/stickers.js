const db = require('../db/database');

const MAX_STICKER_TAGS = 8;

function normalizeStickerText(value, maximum = 50) {
  return String(value || '')
    .normalize('NFKC')
    .replace(/[<>\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maximum);
}

function searchableStickerText(value, maximum = 50) {
  return normalizeStickerText(value, maximum)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function parseStickerTags(value) {
  const seen = new Set();
  const tags = [];
  for (const raw of String(value || '').split(/[,\n]/)) {
    const tag = normalizeStickerText(raw, 24);
    const normalized = searchableStickerText(tag, 24);
    if (tag.length < 2 || seen.has(normalized)) continue;
    seen.add(normalized);
    tags.push({ tag, normalized });
    if (tags.length >= MAX_STICKER_TAGS) break;
  }
  return tags;
}

function stickerTokens(body) {
  return [...new Set(
    [...String(body || '').matchAll(/\[sticker\]\s*\/media\/([a-f0-9]{48})\s*\[\/sticker\]/gi)]
      .map((match) => match[1].toLowerCase())
  )];
}

function recordStickerUsage(body) {
  const update = db.prepare(
    `UPDATE stickers SET usage_count = usage_count + 1, updated_at = datetime('now')
     WHERE image_token = ? AND status = 'active'`
  );
  stickerTokens(body).forEach((token) => update.run(token));
}

function assertActiveStickerUsage(body) {
  const tokens = stickerTokens(body);
  if (!tokens.length) return;
  const find = db.prepare("SELECT 1 FROM stickers WHERE image_token = ? AND status = 'active'");
  if (tokens.some((token) => !find.get(token))) {
    const error = new Error('Un sticker Alchimie utilisé dans ce message n’est plus disponible.');
    error.code = 'STICKER_UNAVAILABLE';
    throw error;
  }
}

module.exports = {
  MAX_STICKER_TAGS,
  assertActiveStickerUsage,
  normalizeStickerText,
  parseStickerTags,
  recordStickerUsage,
  searchableStickerText,
  stickerTokens,
};
