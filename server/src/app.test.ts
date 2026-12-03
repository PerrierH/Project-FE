import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from './app.ts';

const origin = 'http://localhost:5173';
const password = 'Only a test password 123!';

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
    const response = await request('POST', '/api/auth/register', '', { email, password });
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
      assert.equal((await request('POST', '/api/auth/register', '', { email: 'a@example.test', password: 'short' })).status, 400);
      assert.equal((await request('POST', '/api/auth/register', '', { email: 'a@example.test', password }, 'https://other.invalid')).status, 403);
      assert.equal((await request('GET', '/api/save')).status, 401);
    });
    await t.test('registers normalized emails with salted hashes and opaque sessions', async () => {
      alice = await register(' Alice@EXAMPLE.test ');
      bob = await register('bob@example.test');
      assert.equal((await request('POST', '/api/auth/register', '', { email: 'alice@example.test', password })).status, 409);
      const session = await (await request('GET', '/api/session', alice)).json();
      assert.equal(session.user.email, 'alice@example.test');
      assert.equal(Object.keys(session.user).sort().join(','), 'email,id');
      const db = new DatabaseSync(databasePath);
      try {
        const users = db.prepare('SELECT password_hash, salt FROM users ORDER BY id').all();
        assert.notEqual(users[0].password_hash, password);
        assert.notEqual(users[0].password_hash, users[1].password_hash);
        assert.notEqual(users[0].salt, users[1].salt);
        assert.equal(db.prepare('SELECT token_hash FROM sessions WHERE token_hash = ?').get(alice.split('=')[1]), undefined);
      } finally { db.close(); }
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
