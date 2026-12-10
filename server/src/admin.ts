import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { openDatabase } from './database.ts';

const [action, input, ...extra] = process.argv.slice(2);
const email = input?.trim().toLowerCase();
if (!['grant', 'revoke'].includes(action) || !email || extra.length > 0) {
  throw new Error('Usage : npm run admin -- grant|revoke adresse@email');
}
const databasePath = resolve(process.env.DATABASE_PATH ?? 'data/project-fe.sqlite');
if (!existsSync(databasePath)) throw new Error('Base introuvable. Démarrez le serveur et créez d’abord le compte.');
const db = openDatabase(databasePath);
try {
  const result = db.prepare('UPDATE users SET is_admin = ? WHERE email = ?').run(action === 'grant' ? 1 : 0, email);
  if (result.changes !== 1) throw new Error('Compte introuvable. Créez-le avant de modifier ses droits.');
  console.log(action === 'grant' ? 'Droits administrateur accordés.' : 'Droits administrateur retirés.');
} finally {
  db.close();
}
