const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alchimie-v12-'));
process.env.DB_PATH = path.join(temporaryRoot, 'forum.sqlite3');
process.env.ADMIN_PASSWORD = 'Alchimie-Test-Administrator-Password-2026';
process.env.MODERATION_PASSWORD = 'Alchimie-Test-Moderation-Password-2026';

const db = require('../db/database');
const { getTopicTitleMaxLength } = require('../utils/site-settings');
const { resolveMentionedUsers } = require('../utils/mentions');
const { formatPostBody } = require('../utils/sanitize');
const { hasSmtpConfig, smtpTransportOptions } = require('../utils/email');
const {
  assertActiveStickerUsage, parseStickerTags, recordStickerUsage,
} = require('../utils/stickers');

test.after(() => {
  db.close();
  fs.rmSync(temporaryRoot, { recursive: true, force: true });
});

test('1.2 migration is additive and initializes title and sticker structures', () => {
  assert.equal(getTopicTitleMaxLength(), 60);
  const tables = db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'sticker%' ORDER BY name"
  ).all().map((row) => row.name);
  assert.deepEqual(tables, ['sticker_favorites', 'sticker_reports', 'sticker_tags', 'stickers']);
  db.prepare("UPDATE site_settings SET value = '120' WHERE key = 'topic_title_max_length'").run();
  assert.equal(getTopicTitleMaxLength(), 120);
  db.prepare("UPDATE site_settings SET value = '9999' WHERE key = 'topic_title_max_length'").run();
  assert.equal(getTopicTitleMaxLength(), 120);
});

test('mentions are case-insensitive, deduplicated, bounded and safely linked', () => {
  const insert = db.prepare(
    "INSERT INTO users (username, password_hash, role, email_verified_at) VALUES (?, 'hash', ?, datetime('now'))"
  );
  const alice = insert.run('Alice', 'admin').lastInsertRowid;
  insert.run('Bob_47', 'member');
  const recipients = resolveMentionedUsers('@alice salut @ALICE et @Bob_47', 99999);
  assert.deepEqual(recipients.map((user) => user.username), ['Alice', 'Bob_47']);
  assert.match(formatPostBody('Bonjour @alice'), /href="\/membre\/Alice"/);
  assert.match(formatPostBody('Bonjour @alice'), /role-name-admin/);
  assert.throws(
    () => resolveMentionedUsers('@Alice @Bob_47 @Alpha @Bravo @Charlie @Delta', 99999),
    /au maximum 5/
  );
  db.prepare(
    "INSERT INTO sanctions (user_id, type, issued_by) VALUES (?, 'ban', ?)"
  ).run(alice, db.prepare("SELECT id FROM users WHERE role = 'developer' LIMIT 1").get().id);
  assert.equal(resolveMentionedUsers('@Alice', 99999).length, 0);
});

test('native sticker tags are normalized and removed stickers stop rendering', () => {
  const uploader = db.prepare("SELECT id FROM users WHERE username = 'Bob_47'").get().id;
  const token = 'a'.repeat(48);
  db.prepare(
    `INSERT INTO uploaded_images
     (token, user_id, storage_name, original_name, mime_type, byte_size, purpose, visibility)
     VALUES (?, ?, ?, 'sticker.webp', 'image/webp', 4, 'sticker', 'public')`
  ).run(token, uploader, `${token}.webp`);
  const stickerId = db.prepare(
    "INSERT INTO stickers (image_token, uploader_id, label, normalized_label) VALUES (?, ?, 'Chat drôle', 'chat drole')"
  ).run(token, uploader).lastInsertRowid;
  assert.deepEqual(parseStickerTags(' Chat, drôle, CHAT ').map((tag) => tag.normalized), ['chat', 'drole']);
  assert.match(formatPostBody(`[sticker]/media/${token}[/sticker]`), /native-sticker-image/);
  assert.doesNotThrow(() => assertActiveStickerUsage(`[sticker]/media/${token}[/sticker]`));
  recordStickerUsage(`[sticker]/media/${token}[/sticker]`);
  assert.equal(db.prepare('SELECT usage_count FROM stickers WHERE id = ?').get(stickerId).usage_count, 1);
  db.prepare("UPDATE stickers SET status = 'retired' WHERE id = ?").run(stickerId);
  assert.match(formatPostBody(`[sticker]/media/${token}[/sticker]`), /native-sticker-image/);
  assert.throws(() => assertActiveStickerUsage(`[sticker]/media/${token}[/sticker]`), /plus disponible/);
  db.prepare("UPDATE stickers SET status = 'removed' WHERE id = ?").run(stickerId);
  assert.match(formatPostBody(`[sticker]/media/${token}[/sticker]`), /Sticker indisponible/);
});

test('topic composers stay constrained and native stickers use a distinct pictogram', () => {
  const stylesheet = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'style.css'), 'utf8');
  const toolbar = fs.readFileSync(path.join(__dirname, '..', 'views', 'partials', 'editor-toolbar.ejs'), 'utf8');
  assert.match(stylesheet, /\.topic-composer \{ min-width: 0;[^}]*grid-template-columns: minmax\(0,1fr\)/);
  assert.match(stylesheet, /\.editor-frame \{ width: 100%; min-width: 0; max-width: 100%/);
  assert.match(stylesheet, /\.editor-toolbar \{ min-width: 0;[^}]*flex-wrap: wrap/);
  assert.match(toolbar, /data-editor-native-stickers[^>]*>[\s\S]*?glyphicon-tags/);
});

test('mention suggestions follow the caret and stay inside the visible viewport', () => {
  const editor = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'editor.js'), 'utf8');
  const stylesheet = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'style.css'), 'utf8');
  assert.match(editor, /document\.body\.appendChild\(suggestions\)/);
  assert.match(editor, /const getCaretPosition = \(\) =>/);
  assert.match(editor, /window\.innerWidth - popupWidth - viewportPadding/);
  assert.match(editor, /window\.innerHeight - belowTop - viewportPadding/);
  assert.match(stylesheet, /\.mention-suggestions \{ position: fixed; z-index: 2500;/);
});

test('the public header uses the Alchimie logos and keeps the topic author badge inline', () => {
  const header = fs.readFileSync(path.join(__dirname, '..', 'views', 'partials', 'header.ejs'), 'utf8');
  const post = fs.readFileSync(path.join(__dirname, '..', 'views', 'partials', 'public-post.ejs'), 'utf8');
  const stylesheet = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'style.css'), 'utf8');
  assert.match(header, /href="\/images\/favicon-64\.png"/);
  assert.match(header, /src="\/images\/alchimie-header-logo\.png"/);
  assert.match(post, /class="post-author-line"/);
  assert.match(stylesheet, /\.post-author-line \{ min-width: 0; display: flex; align-items: center;/);
  assert.match(stylesheet, /\.topic-author-badge \{ flex: 0 0 auto;/);
});

test('SMTP delivery requires a complete sender and enforces modern TLS', () => {
  const previous = Object.fromEntries(
    ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM']
      .map((key) => [key, process.env[key]])
  );
  Object.assign(process.env, {
    SMTP_HOST: 'smtp.example.test', SMTP_PORT: '587', SMTP_SECURE: 'false',
    SMTP_USER: 'alchimie', SMTP_PASS: 'secret', MAIL_FROM: 'Alchimie <noreply@example.test>',
  });
  assert.equal(hasSmtpConfig(), true);
  const options = smtpTransportOptions();
  assert.equal(options.secure, false);
  assert.equal(options.requireTLS, true);
  assert.equal(options.tls.minVersion, 'TLSv1.2');
  assert.equal(options.tls.rejectUnauthorized, true);
  process.env.SMTP_PORT = '465';
  assert.equal(smtpTransportOptions().secure, true);
  Object.entries(previous).forEach(([key, value]) => {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  });
});
