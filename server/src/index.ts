import { resolve } from 'node:path';
import { createApp } from './app.ts';
import { configureResetMailer } from './mail.ts';

const port = Number(process.env.API_PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid API_PORT');
const origin = process.env.APP_ORIGIN ?? 'http://localhost:5173';
const app = createApp({
  databasePath: resolve(process.env.DATABASE_PATH ?? 'data/project-fe.sqlite'),
  origin,
  secureCookies: process.env.NODE_ENV === 'production',
  sendResetMail: configureResetMailer(process.env, origin),
});
app.server.listen(port, '127.0.0.1', () => {
  console.log(`Project FE API: http://127.0.0.1:${port}`);
});
app.server.on('error', (error) => { console.error(error); process.exitCode = 1; });
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => { app.server.close(() => app.close()); });
}
