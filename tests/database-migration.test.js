const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const Database = require('better-sqlite3');

const projectRoot = path.join(__dirname, '..');

function startDatabase(environment) {
  const result = spawnSync(process.execPath, ['-e', "const db=require('./db/database'); db.close();"], {
    cwd: projectRoot,
    env: environment,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
}

test('restarting keeps already-encrypted e-mails byte-for-byte stable', (context) => {
  const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alchimie-migration-'));
  context.after(() => fs.rmSync(temporaryRoot, { recursive: true, force: true }));
  const databasePath = path.join(temporaryRoot, 'forum.sqlite3');
  const environment = {
    ...process.env,
    NODE_ENV: 'development',
    DB_PATH: databasePath,
    DATA_ENCRYPTION_KEY: '7b0a87cc2393d8f42c8cffc4820017a48f039702a380c06438a59ee4b1add54f',
    ADMIN_USERNAME: 'MigrationAdmin',
    ADMIN_EMAIL: 'migration-admin@example.test',
    ADMIN_PASSWORD: 'Migration-Only-Admin-Password-987654321',
    MODERATION_PASSWORD: 'Migration-Only-Moderation-Password-987654321',
  };

  startDatabase(environment);
  const firstDatabase = new Database(databasePath, { readonly: true, fileMustExist: true });
  const first = firstDatabase.prepare(
    "SELECT email, email_lookup_hash FROM users WHERE username = 'MigrationAdmin'"
  ).get();
  firstDatabase.close();
  assert.match(first.email, /^enc:v1:/);
  assert.match(first.email_lookup_hash, /^[a-f0-9]{64}$/);

  startDatabase(environment);
  const secondDatabase = new Database(databasePath, { readonly: true, fileMustExist: true });
  const second = secondDatabase.prepare(
    "SELECT email, email_lookup_hash FROM users WHERE username = 'MigrationAdmin'"
  ).get();
  assert.equal(secondDatabase.pragma('quick_check', { simple: true }), 'ok');
  secondDatabase.close();

  assert.deepEqual(second, first);
});
