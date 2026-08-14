const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const Database = require('better-sqlite3');
const packageInfo = require('../package.json');

const projectRoot = path.join(__dirname, '..');
const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alchimie-v11-'));
const dbPath = path.join(testRoot, 'forum.sqlite3');
const sessionPath = path.join(testRoot, 'sessions.sqlite3');
const uploadPath = path.join(testRoot, 'uploads');
const port = 3197;
const baseUrl = `http://127.0.0.1:${port}`;
const testEnv = {
  ...process.env,
  NODE_ENV: 'development',
  HOST: '127.0.0.1',
  PORT: String(port),
  SITE_URL: baseUrl,
  SITE_NAME: 'Alchimie test 1.1',
  DB_PATH: dbPath,
  SESSION_DB_PATH: sessionPath,
  UPLOAD_DIR: uploadPath,
  SESSION_SECRET: 'a'.repeat(96),
  SECURITY_LOG_KEY: 'b'.repeat(64),
  DATA_ENCRYPTION_KEY: 'c'.repeat(64),
  ADMIN_USERNAME: 'TestDev',
  ADMIN_EMAIL: 'testdev@example.test',
  ADMIN_PASSWORD: 'TestPassword!123',
  MODERATION_PASSWORD: 'test-moderation-password',
  POST_MERGE_WINDOW_SECONDS: '300',
};

Object.assign(process.env, testEnv);
const bootstrapDb = require('../db/database');
const admin = bootstrapDb.prepare("SELECT * FROM users WHERE username = 'TestDev'").get();
assert(admin, 'Le compte de test doit exister.');
const existingForum = bootstrapDb.prepare("SELECT id FROM forums WHERE slug = 'blabla'").get();
let forumId = existingForum?.id;
if (!forumId) {
  const categoryId = bootstrapDb.prepare(
    "INSERT INTO categories (name, position) VALUES ('Discussions', 1)"
  ).run().lastInsertRowid;
  forumId = bootstrapDb.prepare(
    "INSERT INTO forums (category_id, name, slug, position) VALUES (?, 'Blabla général', 'blabla', 1)"
  ).run(categoryId).lastInsertRowid;
}
const threadId = bootstrapDb.prepare(
  "INSERT INTO threads (forum_id, user_id, title, post_count, created_at, last_post_at) VALUES (?, ?, 'Topic suivi 1.1', 1, datetime('now', '-10 seconds'), datetime('now', '-10 seconds'))"
).run(forumId, admin.id).lastInsertRowid;
bootstrapDb.prepare(
  "INSERT INTO posts (thread_id, user_id, body, created_at) VALUES (?, ?, 'Message initial', datetime('now', '-10 seconds'))"
).run(threadId, admin.id);
bootstrapDb.close();

let server;
let cookie = '';

function updateCookie(response) {
  const header = response.headers.get('set-cookie');
  if (header) cookie = header.split(';')[0];
}

async function request(url, options = {}) {
  const headers = new Headers(options.headers || {});
  if (cookie) headers.set('Cookie', cookie);
  const response = await fetch(`${baseUrl}${url}`, { ...options, headers, redirect: 'manual' });
  updateCookie(response);
  return response;
}

function csrfFrom(html) {
  const token = html.match(/name="csrf_token" value="([a-f0-9]{64})"/)?.[1];
  assert(token, 'Le jeton CSRF doit être présent.');
  return token;
}

function formBody(values) {
  return new URLSearchParams(values);
}

function rowFor(html, title) {
  return [...html.matchAll(/<tr class="([^"]*)">([\s\S]*?)<\/tr>/g)]
    .find((match) => match[2].includes(`>${title}</a>`));
}

async function waitForServer(child) {
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Démarrage du serveur trop long.')), 10000);
    child.stdout.on('data', (chunk) => {
      if (String(chunk).includes('lancé sur')) {
        clearTimeout(timeout);
        resolve();
      }
    });
    child.stderr.on('data', (chunk) => process.stderr.write(chunk));
    child.once('exit', (code) => reject(new Error(`Le serveur de test s’est arrêté (${code}).`)));
  });
}

async function run() {
  server = spawn(process.execPath, ['server.js'], {
    cwd: projectRoot,
    env: testEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await waitForServer(server);

  let response = await request('/connexion');
  let csrf = csrfFrom(await response.text());
  response = await request('/connexion', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formBody({ csrf_token: csrf, username: 'TestDev', password: 'TestPassword!123' }),
  });
  assert.strictEqual(response.status, 302, 'La connexion doit réussir.');

  response = await request(`/t/${threadId}`);
  csrf = csrfFrom(await response.text());
  const sendReply = (body) => request(`/t/${threadId}/repondre`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formBody({ csrf_token: csrf, body, reply_to_post_id: '' }),
  });

  response = await sendReply('Première réponse');
  let payload = await response.json();
  assert.strictEqual(response.status, 201);
  assert.strictEqual(payload.merged, false);
  assert.strictEqual(payload.isFollowing, true);

  await new Promise((resolve) => setTimeout(resolve, 3200));
  response = await sendReply('Deuxième réponse rapprochée');
  payload = await response.json();
  assert.strictEqual(response.status, 201);
  assert.strictEqual(payload.merged, true);

  const checkDb = new Database(dbPath);
  const posts = checkDb.prepare('SELECT * FROM posts WHERE thread_id = ? ORDER BY id').all(threadId);
  assert.strictEqual(posts.length, 2, 'Le second message doit être fusionné au précédent.');
  assert(posts[1].body.includes('[suite-message]'));
  assert(posts[1].body.includes('Deuxième réponse rapprochée'));
  assert.strictEqual(checkDb.prepare('SELECT post_count FROM threads WHERE id = ?').get(threadId).post_count, 2);
  assert.strictEqual(checkDb.prepare('SELECT activity_version FROM threads WHERE id = ?').get(threadId).activity_version, 2);
  assert.strictEqual(checkDb.prepare('SELECT message_count FROM users WHERE id = ?').get(admin.id).message_count, 1);
  assert.strictEqual(checkDb.prepare('SELECT points FROM users WHERE id = ?').get(admin.id).points, 1);
  assert(checkDb.prepare('SELECT 1 FROM thread_follows WHERE user_id = ? AND thread_id = ?').get(admin.id, threadId));
  assert.strictEqual(
    checkDb.prepare('SELECT last_read_activity_version FROM thread_reads WHERE user_id = ? AND thread_id = ?').get(admin.id, threadId).last_read_activity_version,
    2
  );

  const otherUserId = checkDb.prepare(
    "INSERT INTO users (username, password_hash, email_verified_at) VALUES ('Autre', ?, datetime('now'))"
  ).run(admin.password_hash).lastInsertRowid;
  const otherPostId = checkDb.prepare(
    'INSERT INTO posts (thread_id, user_id, body) VALUES (?, ?, ?)'
  ).run(threadId, otherUserId, 'Nouveau message').lastInsertRowid;
  checkDb.prepare("UPDATE threads SET post_count = post_count + 1, last_post_at = datetime('now'), activity_version = activity_version + 1 WHERE id = ?").run(threadId);
  const plainThreadId = checkDb.prepare(
    "INSERT INTO threads (forum_id, user_id, title, post_count) VALUES (?, ?, 'Topic non suivi 1.1', 1)"
  ).run(forumId, otherUserId).lastInsertRowid;
  checkDb.prepare('INSERT INTO posts (thread_id, user_id, body) VALUES (?, ?, ?)').run(plainThreadId, otherUserId, 'Sans suivi');

  response = await request('/f/blabla');
  const followedForumHtml = await response.text();
  assert(rowFor(followedForumHtml, 'Topic suivi 1.1')?.[1].includes('thread-unread'));
  assert(!rowFor(followedForumHtml, 'Topic non suivi 1.1')?.[1].includes('thread-unread'));
  const followedRow = rowFor(followedForumHtml, 'Topic suivi 1.1')?.[2] || '';
  assert.strictEqual((followedRow.match(/href="\/membre\/TestDev"/g) || []).length, 1, 'Un topic ne doit rendre son auteur qu’une fois.');
  assert.strictEqual((followedRow.match(/<time\b/g) || []).length, 1, 'Un topic ne doit rendre sa date qu’une fois.');
  assert(!followedForumHtml.includes('thread-mobile-meta'), 'La liste ne doit plus contenir de copie mobile des métadonnées.');
  assert(followedForumHtml.includes('maxlength="36"'), 'Le formulaire doit limiter les titres à 36 caractères.');
  assert(followedForumHtml.includes(`/css/style.css?v=${packageInfo.version}`), 'La feuille de style doit être versionnée contre le cache.');

  response = await request(`/t/${threadId}`);
  const threadHtml = await response.text();
  assert(!threadHtml.includes('post-mobile-identity'), 'Les messages ne doivent plus dupliquer le pseudo pour le mobile.');
  const otherPostArticle = threadHtml.match(new RegExp(`<article[^>]+id="post-${otherPostId}"[\\s\\S]*?<\\/article>`))?.[0] || '';
  assert.strictEqual((otherPostArticle.match(/href="\/membre\/Autre"/g) || []).length, 1, 'Un message ne doit rendre son auteur qu’une fois.');

  cookie = '';
  response = await request('/f/blabla');
  assert(!(await response.text()).includes('thread-unread'));

  response = await request('/inscription');
  assert((await response.text()).includes('courriers indésirables'));

  response = await request('/connexion');
  csrf = csrfFrom(await response.text());
  response = await request('/connexion', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formBody({ csrf_token: csrf, username: 'TestDev', password: 'TestPassword!123' }),
  });
  assert.strictEqual(response.status, 302);
  response = await request('/compte');
  csrf = csrfFrom(await response.text());
  response = await request('/api/images?scope=avatar', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'image/svg+xml',
      'X-CSRF-Token': csrf,
      'X-File-Name': 'avatar-test.svg',
    },
    body: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
  });
  assert.strictEqual(response.status, 415, 'Un SVG doit être refusé.');
  const avatar = fs.readFileSync(path.join(projectRoot, 'public', 'images', 'default-avatar.jpeg'));
  response = await request('/api/images?scope=avatar', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'image/jpeg',
      'X-CSRF-Token': csrf,
      'X-File-Name': 'avatar-test.jpeg',
    },
    body: avatar,
  });
  const avatarPayload = await response.json();
  assert.strictEqual(response.status, 201);
  assert.strictEqual(avatarPayload.purpose, 'avatar');
  response = await request('/compte/profil', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formBody({
      csrf_token: csrf,
      avatar_url: avatarPayload.url,
      profile_bg_url: '',
      youtube_url: '',
      bio: 'Profil de test',
    }),
  });
  assert.strictEqual(response.status, 302);
  assert.strictEqual(checkDb.prepare('SELECT avatar_url FROM users WHERE id = ?').get(admin.id).avatar_url, avatarPayload.url);
  assert.strictEqual(checkDb.prepare("SELECT purpose FROM uploaded_images WHERE token = ?").get(avatarPayload.url.split('/').pop()).purpose, 'avatar');

  cookie = '';
  response = await request('/connexion');
  csrf = csrfFrom(await response.text());
  response = await request('/connexion', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formBody({ csrf_token: csrf, username: 'Autre', password: 'TestPassword!123' }),
  });
  assert.strictEqual(response.status, 302);
  response = await request('/compte');
  csrf = csrfFrom(await response.text());
  response = await request('/compte/profil', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formBody({
      csrf_token: csrf,
      avatar_url: avatarPayload.url,
      profile_bg_url: '',
      youtube_url: '',
      bio: '',
    }),
  });
  assert.strictEqual(response.status, 200, 'Un membre ne doit pas pouvoir utiliser l’upload privé d’un autre.');
  assert((await response.text()).includes('Envoie ta photo depuis ce formulaire'));

  cookie = '';
  response = await request('/connexion');
  csrf = csrfFrom(await response.text());
  response = await request('/connexion', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formBody({ csrf_token: csrf, username: 'TestDev', password: 'TestPassword!123' }),
  });
  assert.strictEqual(response.status, 302);

  response = await request(`/f/blabla`);
  csrf = csrfFrom(await response.text());
  const threadCountBefore = checkDb.prepare('SELECT COUNT(*) AS c FROM threads').get().c;
  response = await request('/f/blabla/nouveau-sujet', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formBody({ csrf_token: csrf, title: 'x'.repeat(37), body: 'Titre trop long', is_black: '' }),
  });
  assert.strictEqual(response.status, 302);
  assert.strictEqual(checkDb.prepare('SELECT COUNT(*) AS c FROM threads').get().c, threadCountBefore, 'Un titre de 37 caractères doit être refusé.');

  response = await request(`/admin/connexion?return_to=${encodeURIComponent(`/t/${threadId}/editer-titre`)}`);
  csrf = csrfFrom(await response.text());
  response = await request('/admin/connexion', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formBody({ csrf_token: csrf, return_to: `/t/${threadId}/editer-titre`, password: 'test-moderation-password' }),
  });
  assert.strictEqual(response.status, 302);

  response = await request(`/t/${threadId}/editer-titre`);
  csrf = csrfFrom(await response.text());
  response = await request(`/t/${threadId}/editer-titre`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formBody({ csrf_token: csrf, title: 'y'.repeat(37) }),
  });
  assert.strictEqual(response.status, 400, 'Le renommage doit aussi refuser 37 caractères.');

  response = await request(`/t/${threadId}/editer-titre`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formBody({ csrf_token: csrf, title: 'Titre administré proprement' }),
  });
  assert.strictEqual(response.status, 302);
  assert.strictEqual(checkDb.prepare('SELECT title FROM threads WHERE id = ?').get(threadId).title, 'Titre administré proprement');
  assert(checkDb.prepare("SELECT 1 FROM moderation_logs WHERE action = 'thread_title_edited' AND actor_id = ?").get(admin.id));

  response = await request(`/message/${otherPostId}/editer`);
  csrf = csrfFrom(await response.text());
  response = await request(`/message/${otherPostId}/editer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formBody({ csrf_token: csrf, body: 'Message corrigé par le développeur' }),
  });
  assert.strictEqual(response.status, 302);
  assert.strictEqual(checkDb.prepare('SELECT body FROM posts WHERE id = ?').get(otherPostId).body, 'Message corrigé par le développeur');
  assert(checkDb.prepare("SELECT 1 FROM moderation_logs WHERE action = 'post_edited' AND actor_id = ? AND target_user_id = ?").get(admin.id, otherUserId));

  checkDb.prepare("UPDATE users SET role = 'moderator' WHERE id = ?").run(admin.id);
  response = await request(`/t/${threadId}/editer-titre`);
  assert.strictEqual(response.status, 403, 'Un modérateur ne doit pas pouvoir renommer un topic.');
  response = await request(`/message/${otherPostId}/editer`);
  assert.strictEqual(response.status, 403, 'Un modérateur ne doit pas pouvoir modifier le message d’un autre membre.');

  checkDb.close();
  console.log('OK  suivi conditionnel et suivi automatique');
  console.log('OK  fusion des messages consécutifs sans double comptage');
  console.log('OK  avertissement e-mail d’inscription');
  console.log('OK  upload sécurisé, SVG refusé et propriété de l’avatar contrôlée');
  console.log('OK  affichage sans pseudo/date dupliqués et ressources anti-cache');
  console.log('OK  titres limités à 36 caractères');
  console.log('OK  édition staff tracée et refusée aux modérateurs');
}

run().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
}).finally(async () => {
  if (server && !server.killed) {
    server.kill('SIGTERM');
    await new Promise((resolve) => server.once('exit', resolve));
  }
  fs.rmSync(testRoot, { recursive: true, force: true });
});
