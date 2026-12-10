import { AccountStorage, api, isObject } from '../save/accountStorage';
import type { SyncStatus, User } from '../save/accountStorage';
import { KEYS, storage, useStorage } from '../save/storage';

function readUser(data: unknown): User | null {
  if (!isObject(data) || !('user' in data)) throw new Error('Réponse de connexion invalide.');
  if (data.user === null) return null;
  if (!isObject(data.user) || typeof data.user.id !== 'number' || typeof data.user.email !== 'string' ||
      typeof data.user.isAdmin !== 'boolean') {
    throw new Error('Compte invalide.');
  }
  return { id: data.user.id, email: data.user.email, isAdmin: data.user.isAdmin };
}

export async function initializeAccount(onPause: (paused: boolean) => void, onSandbox: () => void): Promise<void> {
  const local = storage;
  const bar = document.createElement('nav');
  bar.id = 'account-bar';
  bar.setAttribute('aria-label', 'Compte et sauvegarde');
  const identity = document.createElement('span');
  const sync = document.createElement('span');
  sync.setAttribute('role', 'status');
  sync.setAttribute('aria-live', 'polite');
  const retry = document.createElement('button');
  retry.textContent = 'Réessayer la synchronisation';
  const reconnect = document.createElement('button');
  reconnect.textContent = 'Se reconnecter';
  const serverChoice = document.createElement('button');
  serverChoice.textContent = 'Conserver le serveur';
  const localChoice = document.createElement('button');
  localChoice.textContent = 'Conserver ce navigateur';
  const importButton = document.createElement('button');
  importButton.textContent = 'Importer ma sauvegarde locale';
  const logout = document.createElement('button');
  logout.textContent = 'Déconnexion';
  const connectButton = document.createElement('button');
  connectButton.textContent = 'Se connecter';
  const adminButton = document.createElement('button');
  adminButton.textContent = 'Administration';
  bar.append(identity, sync, retry, reconnect, serverChoice, localChoice, importButton, adminButton, logout, connectButton);
  bar.querySelectorAll('button').forEach((button) => { button.hidden = true; });
  document.body.append(bar);
  const gate = document.createElement('section');
  gate.id = 'account-gate';
  gate.innerHTML = `
    <form>
      <h1>PROJECT FE</h1>
      <p>Connecte-toi pour retrouver ta run et ton combat sur ton compte.</p>
      <fieldset>
        <label>E-mail<input name="email" type="email" autocomplete="username" maxlength="254" required /></label>
        <label>Mot de passe<input name="password" type="password" autocomplete="current-password" maxlength="128" required /></label>
        <button type="submit">Se connecter</button>
        <button type="button" id="account-forgot">Mot de passe oublié ?</button>
        <button type="button" id="account-mode">Créer un compte</button>
        <button type="button" id="account-guest">Jouer en local sans compte</button>
      </fieldset>
      <p id="account-note">Inscription : mot de passe de 12 caractères minimum.</p>
      <p role="alert"></p>
      <p role="status"></p>
      <p>La vérification d'e-mail à l'inscription n'est pas encore disponible.</p>
    </form>
    <form id="forgot-form" hidden>
      <h1>Mot de passe oublié</h1>
      <p>Indique l'e-mail de ton compte pour recevoir un lien de réinitialisation.</p>
      <fieldset>
        <label>E-mail<input name="email" type="email" autocomplete="email" maxlength="254" required /></label>
        <button type="submit">Envoyer le lien</button>
        <button type="button" data-back>Retour à la connexion</button>
      </fieldset>
      <p role="status"></p><p role="alert"></p>
    </form>
    <form id="reset-form" hidden>
      <h1>Nouveau mot de passe</h1>
      <p>Choisis un mot de passe de 12 à 128 caractères.</p>
      <fieldset>
        <label>Nouveau mot de passe<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required /></label>
        <label>Confirmer le mot de passe<input name="confirm" type="password" autocomplete="new-password" minlength="12" maxlength="128" required /></label>
        <button type="submit">Enregistrer le mot de passe</button>
        <button type="button" data-back>Retour à la connexion</button>
      </fieldset>
      <p role="alert"></p>
    </form>`;
  document.body.append(gate);
  const form = gate.querySelector('form')!;
  const fieldset = gate.querySelector('fieldset')!;
  const email = gate.querySelector<HTMLInputElement>('[name="email"]')!;
  const password = gate.querySelector<HTMLInputElement>('[name="password"]')!;
  const submit = gate.querySelector<HTMLButtonElement>('[type="submit"]')!;
  const mode = gate.querySelector<HTMLButtonElement>('#account-mode')!;
  const guest = gate.querySelector<HTMLButtonElement>('#account-guest')!;
  const errorText = form.querySelector<HTMLParagraphElement>('[role="alert"]')!;
  const loginStatus = form.querySelector<HTMLParagraphElement>('[role="status"]')!;
  const forgotForm = gate.querySelector<HTMLFormElement>('#forgot-form')!;
  const forgotFieldset = forgotForm.querySelector('fieldset')!;
  const forgotEmail = forgotForm.querySelector<HTMLInputElement>('[name="email"]')!;
  const forgotStatus = forgotForm.querySelector<HTMLParagraphElement>('[role="status"]')!;
  const forgotError = forgotForm.querySelector<HTMLParagraphElement>('[role="alert"]')!;
  const resetForm = gate.querySelector<HTMLFormElement>('#reset-form')!;
  const resetFieldset = resetForm.querySelector('fieldset')!;
  const newPassword = resetForm.querySelector<HTMLInputElement>('[name="password"]')!;
  const confirmPassword = resetForm.querySelector<HTMLInputElement>('[name="confirm"]')!;
  const resetError = resetForm.querySelector<HTMLParagraphElement>('[role="alert"]')!;
  const fragment = new URLSearchParams(location.hash.slice(1));
  let resetToken: string | null = fragment.has('reset') ? fragment.get('reset') : null;
  if (resetToken !== null) {
    history.replaceState(history.state, '', `${location.pathname}${location.search}`);
    form.hidden = true;
    resetForm.hidden = false;
  }
  let registering = false;
  let store: AccountStorage | undefined;
  let user: User | null = null;
  let started = false;
  let busy = false;
  let adminOpen = false;
  let lastStatus: SyncStatus = { kind: 'saved', message: '' };
  let releaseLock: (() => void) | undefined;
  let lockedUser: number | undefined;
  let ready: () => void = () => { throw new Error('Account initialization not ready'); };
  const initialized = new Promise<void>((resolve) => { ready = resolve; });

  function showStatus(status: SyncStatus): void {
    lastStatus = status;
    sync.textContent = status.message;
    sync.dataset.kind = status.kind;
    retry.hidden = status.kind !== 'error';
    reconnect.hidden = status.kind !== 'error';
    serverChoice.hidden = localChoice.hidden = status.kind !== 'conflict';
    onPause(busy || adminOpen || status.kind === 'error' || status.kind === 'conflict');
  }
  function activate(): void {
    started = true;
    gate.hidden = true;
    ready();
  }
  function showError(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    errorText.textContent = message;
    if (started) showStatus({ kind: store?.conflict ? 'conflict' : 'error', message });
  }
  async function exclusive(userId: number): Promise<void> {
    if (lockedUser === userId) return;
    releaseLock?.();
    if (!navigator.locks) throw new Error('Ce navigateur ne permet pas de verrouiller la sauvegarde. Utilisez un navigateur récent sur localhost ou HTTPS.');
    await new Promise<void>((resolve, reject) => {
      void navigator.locks.request(`fe-account:${userId}`, { ifAvailable: true }, async (lock) => {
        if (!lock) { reject(new Error('Ce compte est déjà ouvert dans un autre onglet. Fermez cet onglet avant de continuer.')); return; }
        lockedUser = userId;
        resolve();
        await new Promise<void>((unlock) => { releaseLock = unlock; });
        lockedUser = undefined;
      }).catch(reject);
    });
  }
  async function connect(account: User): Promise<void> {
    await exclusive(account.id);
    user = account;
    store = await AccountStorage.open(account, showStatus);
    useStorage(store);
    identity.textContent = account.email;
    logout.hidden = false;
    adminButton.hidden = !account.isAdmin;
    importButton.hidden = !Object.values(KEYS).some((key) => local.load(key) !== null);
    if (store.conflict) {
      showStatus({ kind: 'conflict', message: 'Le brouillon local et la sauvegarde serveur diffèrent. Choisissez lequel conserver.' });
      return;
    }
    await store.flush();
    activate();
  }
  async function operation(action: () => Promise<void>): Promise<void> {
    if (busy) return;
    busy = true;
    bar.querySelectorAll('button').forEach((button) => { button.disabled = true; });
    onPause(true);
    try { await action(); }
    catch (error) { showError(error); }
    finally {
      busy = false;
      bar.querySelectorAll('button').forEach((button) => { button.disabled = false; });
      showStatus(lastStatus);
    }
  }
  retry.addEventListener('click', () => {
    void operation(async () => { await store?.flush(); if (store) activate(); });
  });
  reconnect.addEventListener('click', () => location.reload());
  for (const [button, source] of [[serverChoice, 'server'], [localChoice, 'local']] as const) {
    button.addEventListener('click', () => {
      if (!confirm(source === 'server' ? 'Abandonner le brouillon de ce navigateur et charger le serveur ?' : 'Remplacer la sauvegarde serveur par celle de ce navigateur ?')) return;
      void operation(async () => {
        await store?.resolveConflict(source);
        if (started) location.reload();
        else activate();
      });
    });
  }
  importButton.addEventListener('click', () => {
    if (!confirm('Remplacer la sauvegarde de ce compte par votre sauvegarde locale ? La sauvegarde locale d’origine sera conservée.')) return;
    void operation(async () => {
      const values: Record<string, unknown> = {};
      for (const key of Object.values(KEYS)) {
        const value = local.load(key);
        if (value !== null) values[key] = value;
      }
      await store?.importLocal(values);
      location.reload();
    });
  });
  logout.addEventListener('click', () => {
    void operation(async () => {
      await store?.flush();
      await api('/api/auth/logout', { method: 'POST', headers: { 'X-FE-Account': String(user?.id) } });
      releaseLock?.();
      sessionStorage.removeItem('fe-guest-mode');
      location.reload();
    });
  });
  connectButton.addEventListener('click', () => { sessionStorage.removeItem('fe-guest-mode'); location.reload(); });
  adminButton.addEventListener('click', () => {
    if (!user || adminOpen) return;
    const account = user;
    adminOpen = true;
    showStatus(lastStatus);
    void import('../admin/admin').then(({ openAdmin }) => openAdmin(account, onSandbox, () => {
      adminOpen = false;
      showStatus(lastStatus);
    })).catch((error: unknown) => {
      adminOpen = false;
      showError(error);
      showStatus(lastStatus);
    });
  });
  function playLocal(): void {
    sessionStorage.setItem('fe-guest-mode', 'true');
    useStorage(local);
    releaseLock?.();
    store = undefined;
    bar.querySelectorAll('button').forEach((button) => { button.hidden = true; });
    connectButton.hidden = false;
    identity.textContent = 'Mode local sans compte';
    sync.textContent = 'Sauvegarde dans ce navigateur uniquement';
    onPause(false);
    activate();
  }
  guest.addEventListener('click', playLocal);
  gate.querySelector<HTMLButtonElement>('#account-forgot')!.addEventListener('click', () => {
    forgotEmail.value = email.value;
    forgotStatus.textContent = forgotError.textContent = '';
    form.hidden = true;
    forgotForm.hidden = false;
    forgotEmail.focus();
  });
  gate.querySelectorAll<HTMLButtonElement>('[data-back]').forEach((button) => button.addEventListener('click', () => {
    resetToken = null;
    newPassword.value = confirmPassword.value = '';
    forgotForm.hidden = resetForm.hidden = true;
    form.hidden = false;
    errorText.textContent = '';
    loginStatus.textContent = '';
  }));
  forgotForm.addEventListener('submit', (event) => {
    event.preventDefault();
    forgotFieldset.disabled = true;
    forgotStatus.textContent = forgotError.textContent = '';
    void (async () => {
      try {
        await api('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email: forgotEmail.value }) });
        forgotStatus.textContent = 'Si un compte existe pour cet e-mail, un lien lui sera envoyé.';
      } catch (error) {
        forgotError.textContent = error instanceof Error ? error.message : String(error);
      } finally { forgotFieldset.disabled = false; }
    })();
  });
  resetForm.addEventListener('submit', (event) => {
    event.preventDefault();
    resetError.textContent = '';
    if (newPassword.value !== confirmPassword.value) {
      resetError.textContent = 'Les mots de passe ne correspondent pas.';
      return;
    }
    resetFieldset.disabled = true;
    void (async () => {
      try {
        await api('/api/auth/reset-password', {
          method: 'POST', body: JSON.stringify({ token: resetToken, password: newPassword.value }),
        });
        resetToken = null;
        newPassword.value = confirmPassword.value = '';
        resetForm.hidden = true;
        form.hidden = false;
        sessionStorage.removeItem('fe-guest-mode');
        loginStatus.textContent = 'Mot de passe modifié. Tu peux te connecter.';
      } catch (error) {
        resetError.textContent = error instanceof Error ? error.message : String(error);
      } finally { resetFieldset.disabled = false; }
    })();
  });
  mode.addEventListener('click', () => {
    registering = !registering;
    submit.textContent = registering ? 'Créer mon compte' : 'Se connecter';
    mode.textContent = registering ? 'J’ai déjà un compte' : 'Créer un compte';
    password.autocomplete = registering ? 'new-password' : 'current-password';
    password.minLength = registering ? 12 : 1;
    errorText.textContent = '';
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    fieldset.disabled = true;
    errorText.textContent = '';
    void (async () => {
      try {
        const account = readUser(await api(`/api/auth/${registering ? 'register' : 'login'}`, {
          method: 'POST', body: JSON.stringify({ email: email.value, password: password.value }),
        }));
        password.value = '';
        if (!account) throw new Error('Connexion refusée.');
        sessionStorage.removeItem('fe-guest-mode');
        await connect(account);
      } catch (error) { showError(error); }
      finally { fieldset.disabled = false; }
    })();
  });
  window.addEventListener('online', () => {
    if (store && !store.conflict) void store.flush().catch(showError);
  });
  if (resetToken === null) {
    if (sessionStorage.getItem('fe-guest-mode') === 'true') playLocal();
    else {
      fieldset.disabled = true;
      try {
        const account = readUser(await api('/api/session'));
        if (account) await connect(account);
      } catch (error) { showError(error); }
      finally { fieldset.disabled = false; }
    }
  }
  return initialized;
}
