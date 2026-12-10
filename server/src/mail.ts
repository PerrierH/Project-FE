import nodemailer from 'nodemailer';

export type ResetMailer = (email: string, url: string) => Promise<void>;

export function configureResetMailer(env: NodeJS.ProcessEnv, origin: string): ResetMailer | undefined {
  const { SMTP_HOST: host, SMTP_PORT: portValue, SMTP_USER: user, SMTP_PASSWORD: password, SMTP_FROM: from } = env;
  if (!host && !portValue && !user && !password && !from) return undefined;
  const port = Number(portValue);
  if (!host || !from || !Number.isInteger(port) || port < 1 || port > 65535 ||
      Boolean(user) !== Boolean(password) || /[\r\n]/.test(from)) {
    throw new Error('Configuration SMTP invalide : vérifiez SMTP_HOST, SMTP_PORT, SMTP_FROM et les identifiants.');
  }
  const url = new URL(origin);
  if (url.origin !== origin || (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) {
    throw new Error('APP_ORIGIN doit être une origine HTTPS exacte (HTTP autorisé uniquement en local).');
  }
  const transport = nodemailer.createTransport({
    host, port, secure: port === 465, requireTLS: port !== 465,
    auth: user && password ? { user, pass: password } : undefined,
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
  });
  return async (email, link) => {
    await transport.sendMail({
      from, to: { name: '', address: email }, subject: 'Project FE : réinitialisation du mot de passe',
      text: `Pour choisir un nouveau mot de passe, ouvre ce lien :\n\n${link}\n\nCe lien expire dans 30 minutes et ne peut être utilisé qu'une fois. Si tu n'as rien demandé, ignore cet e-mail.`,
    });
  };
}
