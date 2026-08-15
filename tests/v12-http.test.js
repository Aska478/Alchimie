const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { spawn } = require('node:child_process');
const Database = require('better-sqlite3');
const { hashPasswordSync } = require('../utils/passwords');

const projectRoot = path.join(__dirname, '..');

async function availablePort() {
  const probe = net.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await once(probe, 'close');
  return port;
}

async function stopServer(child) {
  if (child.exitCode !== null) return;
  child.kill('SIGTERM');
  await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 5000))]);
  if (child.exitCode === null) child.kill('SIGKILL');
}

function csrfFrom(html) {
  const value = html.match(/name="csrf_token" value="([a-f0-9]{64})"/)?.[1];
  assert.ok(value, 'un jeton CSRF doit être présent');
  return value;
}

function browser(baseUrl, forwardedFor) {
  const cookies = new Map();
  return async (pathname, options = {}) => {
    const headers = new Headers(options.headers || {});
    headers.set('X-Forwarded-For', forwardedFor);
    if (cookies.size) headers.set('Cookie', [...cookies].map(([key, value]) => `${key}=${value}`).join('; '));
    if (options.method && options.method !== 'GET' && !headers.has('Origin')) headers.set('Origin', baseUrl);
    const response = await fetch(`${baseUrl}${pathname}`, { ...options, headers, redirect: 'manual' });
    const values = typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie() : [response.headers.get('set-cookie')].filter(Boolean);
    values.forEach((value) => {
      const [pair] = value.split(';');
      const index = pair.indexOf('=');
      if (index > 0) cookies.set(pair.slice(0, index), pair.slice(index + 1));
    });
    return response;
  };
}

async function login(client, username, password) {
  let response = await client('/connexion');
  const csrf = csrfFrom(await response.text());
  response = await client('/connexion', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ csrf_token: csrf, username, password }),
  });
  assert.equal(response.status, 302);
}

test('1.2 public flows keep follow activity separate from mention notifications', { timeout: 40_000 }, async (context) => {
  const port = await availablePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'alchimie-v12-http-'));
  const dbPath = path.join(root, 'forum.sqlite3');
  const encryptionKey = '7b0a87cc2393d8f42c8cffc4820017a48f039702a380c06438a59ee4b1add54f';
  let stdout = '';
  let stderr = '';
  const child = spawn(process.execPath, ['server.js'], {
    cwd: projectRoot,
    env: {
      ...process.env,
      DB_PATH: dbPath,
      SESSION_DB_PATH: path.join(root, 'sessions.sqlite3'),
      UPLOAD_DIR: path.join(root, 'uploads'),
      HOST: '127.0.0.1', PORT: String(port), SITE_URL: baseUrl,
      NODE_ENV: 'development', TRUST_PROXY: 'loopback',
      SESSION_SECRET: 'v12-http-session-secret-0123456789abcdefghijklmnopqrstuvwxyz',
      SECURITY_LOG_KEY: '18f4f404eb7f51408eed29106a4d36d5a28e6922c542201fed9a9be32d5f856b',
      DATA_ENCRYPTION_KEY: encryptionKey,
      ADMIN_USERNAME: 'admin', ADMIN_EMAIL: 'admin@example.test',
      ADMIN_PASSWORD: 'Local-V12-Admin-Password-987654321',
      MODERATION_PASSWORD: 'Local-V12-Moderation-Password-987654321',
      SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', MAIL_FROM: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  context.after(async () => {
    await stopServer(child);
    fs.rmSync(root, { recursive: true, force: true });
  });
  const diagnostics = () => `stdout:\n${stdout}\nstderr:\n${stderr}`;
  const admin = browser(baseUrl, '198.51.100.40');
  for (let attempt = 0; attempt < 150; attempt += 1) {
    try { if ((await admin('/connexion')).status === 200) break; } catch { /* démarrage */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (attempt === 149) assert.fail(diagnostics());
  }

  const data = new Database(dbPath);
  const alicePassword = 'Local-V12-Alice-Password-987654321';
  const aliceId = Number(data.prepare(
    "INSERT INTO users (username, password_hash, email_verified_at) VALUES ('Alice', ?, datetime('now'))"
  ).run(hashPasswordSync(alicePassword)).lastInsertRowid);
  await login(admin, 'admin', 'Local-V12-Admin-Password-987654321');

  let response = await admin('/f/blabla');
  let csrf = csrfFrom(await response.text());
  response = await admin('/f/blabla/nouveau-sujet', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      csrf_token: csrf,
      title: 'Sujet de validation des notifications Alchimie',
      body: 'Bonjour @Alice, cette mention doit produire une notification.',
    }),
  });
  assert.equal(response.status, 302, diagnostics());
  const threadId = Number(response.headers.get('location').match(/\/t\/(\d+)/)?.[1]);
  assert.ok(threadId);
  assert.equal(data.prepare("SELECT kind FROM notifications WHERE user_id = ?").get(aliceId).kind, 'mention');

  response = await admin('/api/utilisateurs/suggestions?q=Al', { headers: { Accept: 'application/json' } });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).users.map((user) => user.username), ['Alice']);
  response = await admin('/api/stickers?q=%25', { headers: { Accept: 'application/json' } });
  assert.equal(response.status, 200, diagnostics());
  assert.deepEqual((await response.json()).stickers, []);

  const alice = browser(baseUrl, '198.51.100.41');
  await login(alice, 'Alice', alicePassword);
  response = await alice('/notifications/fragment', { headers: { Accept: 'application/json' } });
  let fragment = await response.json();
  assert.equal(fragment.unreadNotifications, 1);
  const notificationId = Number(fragment.html.match(/data-notification-id="(\d+)"/)?.[1]);
  response = await alice('/');
  csrf = csrfFrom(await response.text());
  response = await alice(`/notifications/${notificationId}/supprimer`, {
    method: 'POST', headers: { Accept: 'application/json', 'X-CSRF-Token': csrf },
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).unreadNotifications, 0);

  data.prepare('INSERT OR IGNORE INTO thread_follows (user_id, thread_id) VALUES (?, ?)').run(aliceId, threadId);
  data.prepare("UPDATE posts SET created_at = datetime('now', '-10 seconds') WHERE thread_id = ?").run(threadId);
  response = await admin(`/t/${threadId}`);
  csrf = csrfFrom(await response.text());
  response = await admin(`/t/${threadId}/repondre`, {
    method: 'POST', headers: {
      Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ csrf_token: csrf, body: 'Activité du topic suivi, sans réponse ni mention.' }),
  });
  assert.equal(response.status, 201, diagnostics());
  assert.equal(data.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ?').get(aliceId).c, 0);

  const pendingToken = crypto.createHash('sha256').update('ancien').digest('hex');
  const emailLookup = crypto.createHmac('sha256', Buffer.from(encryptionKey, 'hex'))
    .update('user-email:pending@example.test').digest('hex');
  data.prepare(
    `INSERT INTO pending_registrations
     (username, email, email_lookup_hash, password_hash, avatar_color, token_hash, expires_at)
     VALUES ('PendingUser', 'pending@example.test', ?, 'hash', '#6f91bd', ?, datetime('now', '+1 hour'))`
  ).run(emailLookup, pendingToken);
  const guest = browser(baseUrl, '198.51.100.42');
  response = await guest('/renvoyer-validation');
  csrf = csrfFrom(await response.text());
  response = await guest('/renvoyer-validation', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ csrf_token: csrf, username: 'PendingUser', email: 'pending@example.test' }),
  });
  assert.equal(response.status, 200, diagnostics());
  assert.match(await response.text(), /Si une inscription correspond/);
  assert.notEqual(data.prepare("SELECT token_hash FROM pending_registrations WHERE username = 'PendingUser'").get().token_hash, pendingToken);
  data.close();
});
