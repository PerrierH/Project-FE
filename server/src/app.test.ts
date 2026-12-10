import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from './app.ts';
import { openDatabase } from './database.ts';
import { configureResetMailer } from './mail.ts';

const origin = 'http://localhost:5173';
const password = 'Only a test password 123!';

test('migrates existing accounts and saves without granting admin access', () => {
  const directory = mkdtempSync(join(tmpdir(), 'fe-migration-'));
  const databasePath = join(directory, 'test.sqlite');
  try {
    const old = new DatabaseSync(databasePath);
    old.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE saves (user_id INTEGER PRIMARY KEY REFERENCES users(id), revision INTEGER NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL);
      INSERT INTO users VALUES (1, 'old@example.test', 'hash', 'salt', 1);
      INSERT INTO saves VALUES (1, 3, '{"fe-run-v1":{"turn":4}}', 1);
      PRAGMA user_version = 1;
    `);
    old.close();
    const db = openDatabase(databasePath);
    try {
      assert.equal(db.prepare('SELECT is_admin FROM users WHERE id = 1').get()?.is_admin, 0);
      assert.equal(db.prepare('SELECT data FROM saves WHERE user_id = 1').get()?.data, '{"fe-run-v1":{"turn":4}}');
      assert.equal(db.prepare('PRAGMA user_version').get()?.user_version, 3);
    } finally { db.close(); }
  } finally { rmSync(directory, { recursive: true }); }
});

test('accounts, sessions and isolated persistent saves', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'fe-accounts-'));
  const databasePath = join(directory, 'test.sqlite');
  let app = createApp({ databasePath, origin });
  let url = '';
  const accounts = new Map<string, number>();
  async function listen(): Promise<void> {
    await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve));
    const address = app.server.address();
    assert.ok(address && typeof address !== 'string');
    url = `http://127.0.0.1:${address.port}`;
  }
  async function stop(): Promise<void> {
    await new Promise<void>((resolve, reject) => app.server.close((error) => error ? reject(error) : resolve()));
    app.close();
  }
  function request(method: string, path: string, cookie = '', data?: unknown, requestOrigin = origin): Promise<Response> {
    return fetch(`${url}${path}`, {
      method,
      headers: { Origin: requestOrigin, Cookie: cookie, 'Content-Type': 'application/json', 'X-FE-Account': String(accounts.get(cookie) ?? '') },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  }
  async function register(email: string): Promise<string> {
    const response = await request('POST', '/api/auth/register', '', { email, password, isAdmin: true });
    assert.equal(response.status, 201);
    const cookie = response.headers.get('set-cookie');
    assert.ok(cookie);
    assert.ok(cookie.includes('HttpOnly') && cookie.includes('SameSite=Strict'));
    const token = cookie.split(';')[0];
    accounts.set(token, (await response.json()).user.id);
    return token;
  }
  await listen();
  try {
    let alice = '';
    let bob = '';
    const values = {
      'fe-profile-v1': { runsPlayed: 2, runsWon: 0, battlesWon: 1 },
      'fe-run-v1': { pendingNodeId: 'n0-0', battle: { turn: 3, units: [{ currentHp: 7 }] } },
    };
    await t.test('rejects invalid registration and untrusted origins', async () => {
      assert.equal((await request('POST', '/api/auth/register', '', { email: 'invalid', password })).status, 400);
      assert.equal((await request('POST', '/api/auth/register', '', { email: 'a@example.test>', password })).status, 400);
      assert.equal((await request('POST', '/api/auth/register', '', { email: 'a@example.test', password: 'short' })).status, 400);
      assert.equal((await request('POST', '/api/auth/register', '', { email: 'a@example.test', password }, 'https://other.invalid')).status, 403);
      assert.equal((await request('GET', '/api/save')).status, 401);
      assert.equal((await request('POST', '/api/auth/forgot-password', '', { email: 'a@example.test' })).status, 503);
    });

    await t.test('password reset links expire, are single-use and revoke only the affected account sessions', async () => {
      const directory = mkdtempSync(join(tmpdir(), 'fe-reset-'));
      const databasePath = join(directory, 'test.sqlite');
      const messages: { email: string; link: string }[] = [];
      const app = createApp({
        databasePath, origin,
        sendResetMail: async (email, link) => { messages.push({ email, link }); },
      });
      await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve));
      const address = app.server.address();
      assert.ok(address && typeof address !== 'string');
      const base = `http://127.0.0.1:${address.port}`;
      const request = (method: string, path: string, data?: unknown, cookie = '', requestOrigin = origin) => fetch(`${base}${path}`, {
        method,
        headers: { Origin: requestOrigin, Cookie: cookie, 'Content-Type': 'application/json' },
        body: data === undefined ? undefined : JSON.stringify(data),
      });
      try {
        const alice = await request('POST', '/api/auth/register', { email: 'alice@example.test', password });
        const aliceCookie = alice.headers.get('set-cookie')!.split(';')[0];
        const aliceId = (await alice.json()).user.id;
        const secondLogin = await request('POST', '/api/auth/login', { email: 'alice@example.test', password });
        const secondCookie = secondLogin.headers.get('set-cookie')!.split(';')[0];
        const bob = await request('POST', '/api/auth/register', { email: 'bob@example.test', password });
        const bobCookie = bob.headers.get('set-cookie')!.split(';')[0];
        const db = new DatabaseSync(databasePath);
        try {
          db.prepare('UPDATE saves SET revision = 2, data = ? WHERE user_id = ?')
            .run('{"fe-run-v1":{"turn":4}}', aliceId);
          const absent = await request('POST', '/api/auth/forgot-password', { email: 'absent@example.test' });
          assert.equal((await request('POST', '/api/auth/forgot-password', { email: 'alice@example.test>' })).status, 400);
          const found = await request('POST', '/api/auth/forgot-password', { email: ' ALICE@example.test ' });
          assert.equal(absent.status, 202);
          assert.equal(found.status, 202);
          assert.deepEqual(await found.json(), await absent.json());
          assert.equal(messages.length, 1);
          assert.equal(messages[0].email, 'alice@example.test');
          assert.equal((await request('POST', '/api/auth/forgot-password', { email: 'alice@example.test' }, '', 'https://other.invalid')).status, 403);
          const firstLink = new URL(messages[0].link);
          assert.equal(firstLink.origin, origin);
          const firstToken = new URLSearchParams(firstLink.hash.slice(1)).get('reset');
          assert.ok(firstToken);
          assert.equal(db.prepare('SELECT token_hash FROM password_resets WHERE token_hash = ?').get(firstToken), undefined);
          db.prepare('UPDATE password_resets SET expires_at = 0').run();
          assert.equal((await request('POST', '/api/auth/reset-password', { token: firstToken, password })).status, 400);
          await request('POST', '/api/auth/forgot-password', { email: 'alice@example.test' });
          await request('POST', '/api/auth/forgot-password', { email: 'alice@example.test' });
          const tokens = messages.slice(1).map(({ link }) => new URLSearchParams(new URL(link).hash.slice(1)).get('reset'));
          assert.equal(tokens.length, 2);
          assert.equal((await request('POST', '/api/auth/forgot-password', { email: 'alice@example.test' })).status, 429);
          assert.equal((await request('POST', '/api/auth/reset-password', { token: tokens[0], password: 'short' })).status, 400);
          const newPassword = 'A different test password!';
          const results = await Promise.all(tokens.map((token) =>
            request('POST', '/api/auth/reset-password', { token, password: newPassword })));
          assert.deepEqual(results.map((response) => response.status).sort(), [200, 400]);
          assert.equal((await request('POST', '/api/auth/reset-password', { token: tokens[0], password: newPassword })).status, 400);
          assert.equal((await (await request('GET', '/api/session', undefined, aliceCookie)).json()).user, null);
          assert.equal((await (await request('GET', '/api/session', undefined, secondCookie)).json()).user, null);
          assert.equal((await (await request('GET', '/api/session', undefined, bobCookie)).json()).user.email, 'bob@example.test');
          assert.equal((await request('POST', '/api/auth/login', { email: 'alice@example.test', password })).status, 401);
          const login = await request('POST', '/api/auth/login', { email: 'alice@example.test', password: newPassword });
          assert.equal(login.status, 200);
          assert.equal(db.prepare('SELECT data FROM saves WHERE user_id = ?').get(aliceId)?.data, '{"fe-run-v1":{"turn":4}}');
          assert.equal(db.prepare('SELECT COUNT(*) AS count FROM password_resets WHERE user_id = ?').get(aliceId)?.count, 0);
        } finally { db.close(); }
      } finally {
        await new Promise<void>((resolve, reject) => app.server.close((error) => error ? reject(error) : resolve()));
        app.close();
        rmSync(directory, { recursive: true });
      }
    });

    await t.test('SMTP reset configuration requires complete settings and a trusted origin', () => {
      assert.equal(configureResetMailer({}, origin), undefined);
      assert.throws(() => configureResetMailer({ SMTP_HOST: 'mail.example.test' }, origin), /Configuration SMTP/);
      const env = { SMTP_HOST: 'mail.example.test', SMTP_PORT: '587', SMTP_FROM: 'noreply@example.test' };
      assert.throws(() => configureResetMailer(env, 'http://example.test'), /APP_ORIGIN/);
      assert.throws(() => configureResetMailer({ ...env, SMTP_USER: 'user' }, origin), /Configuration SMTP/);
      assert.equal(typeof configureResetMailer(env, origin), 'function');
    });
    await t.test('registers normalized emails with salted hashes and opaque sessions', async () => {
      alice = await register(' Alice@EXAMPLE.test ');
      bob = await register('bob@example.test');
      assert.equal((await request('POST', '/api/auth/register', '', { email: 'alice@example.test', password })).status, 409);
      const session = await (await request('GET', '/api/session', alice)).json();
      assert.equal(session.user.email, 'alice@example.test');
      assert.equal(Object.keys(session.user).sort().join(','), 'email,id,isAdmin');
      assert.equal(session.user.isAdmin, false);
      const db = new DatabaseSync(databasePath);
      try {
        const users = db.prepare('SELECT password_hash, salt FROM users ORDER BY id').all();
        assert.notEqual(users[0].password_hash, password);
        assert.notEqual(users[0].password_hash, users[1].password_hash);
        assert.notEqual(users[0].salt, users[1].salt);
        assert.equal(db.prepare('SELECT token_hash FROM sessions WHERE token_hash = ?').get(alice.split('=')[1]), undefined);
      } finally { db.close(); }
    });
    await t.test('restricts admin tools and immediately applies local role changes', async () => {
      assert.equal((await request('GET', '/api/admin/tools')).status, 401);
      assert.equal((await request('GET', '/api/admin/tools', alice)).status, 403);
      assert.equal((await request('POST', '/api/admin/tools', alice, { isAdmin: true })).status, 404);
      const env = { ...process.env, DATABASE_PATH: databasePath };
      assert.notEqual(spawnSync(process.execPath, ['server/src/admin.ts', 'grant', 'absent@example.test'], { env }).status, 0);
      execFileSync(process.execPath, ['server/src/admin.ts', 'grant', 'ALICE@example.test'], { env });
      assert.equal((await (await request('GET', '/api/session', alice)).json()).user.isAdmin, true);
      const tools = await request('GET', '/api/admin/tools', alice);
      assert.equal(tools.status, 200);
      assert.deepEqual(await tools.json(), { tools: ['sandbox', 'editor'] });
      assert.equal((await request('GET', '/api/admin/tools', bob)).status, 403);
      const wrongAccount = await fetch(`${url}/api/admin/tools`, {
        headers: { Cookie: alice, 'X-FE-Account': String(accounts.get(bob)) },
      });
      assert.equal(wrongAccount.status, 401);
      execFileSync(process.execPath, ['server/src/admin.ts', 'revoke', 'alice@example.test'], { env });
      assert.equal((await request('GET', '/api/admin/tools', alice)).status, 403);
    });
    await t.test('protects saves per account and rejects stale revisions', async () => {
      assert.deepEqual(await (await request('GET', '/api/save', alice)).json(), { revision: 0, values: {} });
      assert.equal((await request('PUT', '/api/save', alice, { revision: 0, values })).status, 200);
      assert.deepEqual(await (await request('GET', '/api/save', alice)).json(), { revision: 1, values });
      assert.deepEqual(await (await request('GET', '/api/save', bob)).json(), { revision: 0, values: {} });
      assert.equal((await request('PUT', '/api/save', bob, { revision: 0, values: { 'fe-run-v1': { id: 'bob' } } })).status, 200);
      assert.equal((await request('PUT', '/api/save', alice, { revision: 0, values: {} })).status, 409);
      assert.equal((await request('PUT', '/api/save', alice, { revision: 1, values: { arbitrary: {} } })).status, 400);
      assert.equal((await request('PUT', '/api/save', alice, { revision: 1, values }, 'https://other.invalid')).status, 403);
      const wrongAccount = await fetch(`${url}/api/save`, { headers: { Cookie: bob, 'X-FE-Account': String(accounts.get(alice)) } });
      assert.equal(wrongAccount.status, 401);
      const wrongLogout = await fetch(`${url}/api/auth/logout`, {
        method: 'POST', headers: { Origin: origin, Cookie: bob, 'X-FE-Account': String(accounts.get(alice)) },
      });
      assert.equal(wrongLogout.status, 401);
      assert.equal((await (await request('GET', '/api/session', bob)).json()).user.id, accounts.get(bob));
    });
    await t.test('persists saves and sessions across server restart', async () => {
      await stop();
      app = createApp({ databasePath, origin });
      await listen();
      assert.deepEqual(await (await request('GET', '/api/save', alice)).json(), { revision: 1, values });
    });
    await t.test('uses generic login errors and revokes sessions on logout', async () => {
      const wrong = await request('POST', '/api/auth/login', '', { email: 'alice@example.test', password: 'wrong password' });
      const absent = await request('POST', '/api/auth/login', '', { email: 'absent@example.test', password });
      assert.equal(wrong.status, 401);
      assert.deepEqual(await wrong.json(), await absent.json());
      assert.equal((await request('POST', '/api/auth/logout', alice)).status, 200);
      assert.equal((await request('GET', '/api/save', alice)).status, 401);
      const login = await request('POST', '/api/auth/login', '', { email: 'ALICE@example.test', password });
      assert.equal(login.status, 200);
      alice = login.headers.get('set-cookie')!.split(';')[0];
      accounts.set(alice, (await login.json()).user.id);
      assert.deepEqual(await (await request('GET', '/api/save', alice)).json(), { revision: 1, values });
      const db = new DatabaseSync(databasePath);
      try { db.prepare('UPDATE sessions SET expires_at = 0').run(); } finally { db.close(); }
      assert.equal((await request('GET', '/api/save', alice)).status, 401);
    });
    await t.test('limits authentication attempts', async () => {
      let response: Response | undefined;
      for (let i = 0; i < 31; i++) response = await request('POST', '/api/auth/login', '', {});
      assert.equal(response?.status, 429);
    });
  } finally {
    await stop();
    rmSync(directory, { recursive: true });
  }
});
