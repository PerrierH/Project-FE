import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { openDatabase } from './database.ts';
import type { ResetMailer } from './mail.ts';

const COOKIE = 'fe-session';
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const RESET_MILLISECONDS = 30 * 60 * 1000;
const MAX_BODY = 1024 * 1024;
const SAVE_KEYS = new Set(['fe-profile-v1', 'fe-run-v1']);

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function recoverableEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@,;:<>()\[\]"\\]+@[^\s@,;:<>()\[\]"\\]+\.[^\s@,;:<>()\[\]"\\]+$/.test(email);
}

function passwordHash(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

async function body(req: IncomingMessage, limit = MAX_BODY): Promise<Record<string, unknown>> {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new HttpError(415, 'Une requête JSON est requise.');
  }
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of req) {
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length += data.length;
    if (length > limit) throw new HttpError(413, 'Requête trop volumineuse.');
    chunks.push(data);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new HttpError(400, 'JSON invalide.');
  }
  if (!object(parsed)) throw new HttpError(400, 'Objet JSON attendu.');
  return parsed;
}

export function createApp(options: { databasePath: string; origin: string; secureCookies?: boolean; sendResetMail?: ResetMailer }) {
  const db = openDatabase(options.databasePath);
  const attempts = new Map<string, { count: number; until: number }>();
  const dummySalt = randomBytes(16).toString('hex');

  function rateLimitKey(key: string, limit: number): void {
    const now = Date.now();
    for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
    const entry = attempts.get(key) ?? { count: 0, until: now + 15 * 60 * 1000 };
    if (++entry.count > limit) throw new HttpError(429, 'Trop de tentatives. Réessayez dans 15 minutes.');
    attempts.set(key, entry);
  }

  function rateLimit(req: IncomingMessage, kind: string, limit: number): void {
    rateLimitKey(`${kind}:${req.socket.remoteAddress}`, limit);
  }

  function cookieToken(req: IncomingMessage): string | undefined {
    const token = req.headers.cookie?.split(';').map((part) => part.trim())
      .find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
  }

  function sessionUser(req: IncomingMessage): { id: number; email: string; isAdmin: boolean } | null {
    const token = cookieToken(req);
    if (!token) return null;
    const row = db.prepare(`
      SELECT users.id, users.email, users.is_admin FROM sessions JOIN users ON users.id = sessions.user_id
      WHERE token_hash = ? AND expires_at > ?
    `).get(tokenHash(token), Date.now());
    if (!row) return null;
    if (typeof row.id !== 'number' || typeof row.email !== 'string' || (row.is_admin !== 0 && row.is_admin !== 1)) {
      throw new Error('Invalid user record');
    }
    return { id: row.id, email: row.email, isAdmin: row.is_admin === 1 };
  }

  function setCookie(res: ServerResponse, token: string, seconds = SESSION_SECONDS): void {
    res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${seconds}${options.secureCookies ? '; Secure' : ''}`);
  }

  function login(req: IncomingMessage, res: ServerResponse, userId: number): void {
    const previous = cookieToken(req);
    if (previous) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(previous));
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
    const token = randomBytes(32).toString('base64url');
    db.prepare('INSERT INTO sessions(token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .run(tokenHash(token), userId, Date.now() + SESSION_SECONDS * 1000);
    setCookie(res, token);
  }

  function json(res: ServerResponse, code: number, value: unknown): void {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(value));
  }

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const path = req.url?.split('?')[0];
    if (!['GET', 'HEAD'].includes(req.method ?? '') && req.headers.origin !== options.origin) {
      throw new HttpError(403, 'Origine de la requête refusée.');
    }

    if (req.method === 'GET' && path === '/api/session') {
      json(res, 200, { user: sessionUser(req) });
      return;
    }
    if (req.method === 'GET' && path === '/api/admin/tools') {
      const user = sessionUser(req);
      if (!user || req.headers['x-fe-account'] !== String(user.id)) {
        throw new HttpError(401, 'Session expirée ou compte connecté différent.');
      }
      if (!user.isAdmin) throw new HttpError(403, 'Accès réservé aux administrateurs.');
      json(res, 200, { tools: ['sandbox', 'editor'] });
      return;
    }
    if (req.method === 'POST' && path === '/api/auth/forgot-password') {
      rateLimit(req, path, 10);
      if (!options.sendResetMail) throw new HttpError(503, 'La récupération par e-mail n’est pas configurée.');
      const input = await body(req, 4096);
      if (typeof input.email !== 'string') throw new HttpError(400, 'E-mail requis.');
      const email = input.email.trim().toLowerCase();
      if (!recoverableEmail(email)) throw new HttpError(400, 'E-mail invalide.');
      rateLimitKey(`reset-email:${tokenHash(email)}`, 3);
      const row = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (row) {
        if (typeof row.id !== 'number') throw new Error('Invalid user id');
        const token = randomBytes(32).toString('base64url');
        db.prepare('DELETE FROM password_resets WHERE expires_at <= ?').run(Date.now());
        db.prepare('INSERT INTO password_resets(token_hash, user_id, expires_at) VALUES (?, ?, ?)')
          .run(tokenHash(token), row.id, Date.now() + RESET_MILLISECONDS);
        const link = `${options.origin}/#reset=${token}`;
        const sendResetMail = options.sendResetMail;
        void Promise.resolve().then(() => sendResetMail(email, link)).catch(() => {
          console.error('Échec de l’envoi SMTP du lien de réinitialisation.');
        });
      }
      json(res, 202, { ok: true });
      return;
    }
    if (req.method === 'POST' && path === '/api/auth/reset-password') {
      rateLimit(req, path, 20);
      const input = await body(req, 4096);
      if (typeof input.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(input.token) ||
          typeof input.password !== 'string' || input.password.length < 12 || input.password.length > 128) {
        throw new HttpError(400, 'Lien invalide ou mot de passe hors limites (12 à 128 caractères).');
      }
      const hashToken = tokenHash(input.token);
      const row = db.prepare('SELECT user_id FROM password_resets WHERE token_hash = ? AND expires_at > ?')
        .get(hashToken, Date.now());
      if (!row || typeof row.user_id !== 'number') throw new HttpError(400, 'Ce lien est invalide ou a expiré.');
      const salt = randomBytes(16).toString('hex');
      const hash = (await passwordHash(input.password, salt)).toString('hex');
      db.exec('BEGIN IMMEDIATE');
      try {
        const valid = db.prepare('SELECT user_id FROM password_resets WHERE token_hash = ? AND user_id = ? AND expires_at > ?')
          .get(hashToken, row.user_id, Date.now());
        if (!valid) throw new HttpError(400, 'Ce lien est invalide ou a expiré.');
        db.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?').run(hash, salt, row.user_id);
        db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(row.user_id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.user_id);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      json(res, 200, { ok: true });
      return;
    }
    if (req.method === 'POST' && (path === '/api/auth/register' || path === '/api/auth/login')) {
      rateLimit(req, path, path.endsWith('register') ? 10 : 30);
      const input = await body(req, 4096);
      if (typeof input.email !== 'string' || typeof input.password !== 'string') {
        throw new HttpError(400, 'E-mail et mot de passe requis.');
      }
      const email = input.email.trim().toLowerCase();
      const password = input.password;
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length > 128) {
        throw new HttpError(400, 'E-mail invalide ou mot de passe trop long.');
      }
      if (path.endsWith('register')) {
        if (!recoverableEmail(email)) throw new HttpError(400, 'E-mail invalide.');
        if (password.length < 12) throw new HttpError(400, 'Le mot de passe doit contenir au moins 12 caractères.');
        const salt = randomBytes(16).toString('hex');
        const hash = (await passwordHash(password, salt)).toString('hex');
        let id: number;
        db.exec('BEGIN');
        try {
          const result = db.prepare(`
            INSERT INTO users(email, password_hash, salt, created_at) VALUES (?, ?, ?, ?)
            ON CONFLICT(email) DO NOTHING
          `).run(email, hash, salt, Date.now());
          if (result.changes === 0) throw new HttpError(409, 'Un compte utilise déjà cet e-mail.');
          id = Number(result.lastInsertRowid);
          db.prepare('INSERT INTO saves(user_id, updated_at) VALUES (?, ?)').run(id, Date.now());
          login(req, res, id);
          db.exec('COMMIT');
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
        json(res, 201, { user: { id, email, isAdmin: false } });
        return;
      }
      const row = db.prepare('SELECT id, password_hash, salt, is_admin FROM users WHERE email = ?').get(email);
      const hash = await passwordHash(password, typeof row?.salt === 'string' ? row.salt : dummySalt);
      const expected = typeof row?.password_hash === 'string' ? Buffer.from(row.password_hash, 'hex') : Buffer.alloc(64);
      if (!row || expected.length !== hash.length || !timingSafeEqual(hash, expected)) {
        throw new HttpError(401, 'E-mail ou mot de passe incorrect.');
      }
      if (typeof row.id !== 'number' || (row.is_admin !== 0 && row.is_admin !== 1)) throw new Error('Invalid user record');
      login(req, res, row.id);
      json(res, 200, { user: { id: row.id, email, isAdmin: row.is_admin === 1 } });
      return;
    }
    if (req.method === 'POST' && path === '/api/auth/logout') {
      const user = sessionUser(req);
      if (user && req.headers['x-fe-account'] !== String(user.id)) {
        throw new HttpError(401, 'Le compte connecté a changé. Rechargez la page.');
      }
      const token = cookieToken(req);
      if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(token));
      setCookie(res, '', 0);
      json(res, 200, { ok: true });
      return;
    }
    if (path === '/api/save') {
      const user = sessionUser(req);
      if (!user) throw new HttpError(401, 'Session expirée. Reconnectez-vous pour synchroniser.');
      if (req.headers['x-fe-account'] !== String(user.id)) {
        throw new HttpError(401, 'Le compte connecté a changé. Rechargez la page.');
      }
      if (req.method === 'GET') {
        const row = db.prepare('SELECT revision, data FROM saves WHERE user_id = ?').get(user.id);
        if (!row || typeof row.data !== 'string') throw new Error('Missing save record');
        json(res, 200, { revision: row.revision, values: JSON.parse(row.data) });
        return;
      }
      if (req.method === 'PUT') {
        const input = await body(req);
        if (!Number.isSafeInteger(input.revision) || typeof input.revision !== 'number' ||
            input.revision < 0 || !object(input.values) ||
            Object.entries(input.values).some(([key, value]) => !SAVE_KEYS.has(key) || !object(value))) {
          throw new HttpError(400, 'Format de sauvegarde invalide.');
        }
        const result = db.prepare('UPDATE saves SET data = ?, revision = revision + 1, updated_at = ? WHERE user_id = ? AND revision = ?')
          .run(JSON.stringify(input.values), Date.now(), user.id, input.revision);
        if (result.changes === 0) throw new HttpError(409, 'Une sauvegarde plus récente existe sur le serveur.');
        json(res, 200, { revision: input.revision + 1 });
        return;
      }
    }
    throw new HttpError(404, 'Route introuvable.');
  }

  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    void route(req, res).catch((error: unknown) => {
      if (res.destroyed) return;
      if (error instanceof HttpError) json(res, error.status, { error: error.message });
      else {
        console.error('API request failed:', error);
        json(res, 500, { error: 'Erreur interne du serveur.' });
      }
    });
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  server.maxRequestsPerSocket = 100;
  return { server, close: () => db.close() };
}
