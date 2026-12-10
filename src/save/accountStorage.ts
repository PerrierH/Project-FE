import { KEYS } from './storage';
import type { SaveStorage } from './storage';

export interface User {
  id: number;
  email: string;
  isAdmin: boolean;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(path, {
    ...init,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    signal: AbortSignal.timeout(15000),
  });
  let data: unknown;
  try { data = await response.json(); }
  catch { throw new Error('Réponse API illisible. Vérifiez que le serveur est démarré.'); }
  if (!response.ok) {
    throw new ApiError(response.status, isObject(data) && typeof data.error === 'string' ? data.error : `Erreur HTTP ${response.status}`);
  }
  return data;
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

interface Document {
  revision: number;
  values: Record<string, unknown>;
}
interface Cache extends Document {
  dirty: boolean;
}
export type SyncStatus = { kind: 'saving' | 'saved' | 'error' | 'conflict'; message: string };

function document(value: unknown): Document {
  if (!isObject(value) || typeof value.revision !== 'number' || !Number.isSafeInteger(value.revision) ||
      value.revision < 0 || !isObject(value.values) ||
      Object.entries(value.values).some(([key, entry]) => !Object.values<string>(KEYS).includes(key) || !isObject(entry))) {
    throw new Error('Format de sauvegarde serveur ou de brouillon invalide.');
  }
  return { revision: value.revision, values: value.values };
}

export class AccountStorage implements SaveStorage {
  private user: User;
  private record: Cache;
  private onStatus: (status: SyncStatus) => void;
  private pending: Promise<void> | null = null;
  private generation = 0;
  conflict = false;

  private constructor(user: User, record: Cache, onStatus: (status: SyncStatus) => void) {
    this.user = user;
    this.record = record;
    this.onStatus = onStatus;
  }

  static async open(user: User, onStatus: (status: SyncStatus) => void): Promise<AccountStorage> {
    const remote = document(await api('/api/save', { headers: { 'X-FE-Account': String(user.id) } }));
    const raw = localStorage.getItem(`fe-account-save:${user.id}`);
    let record: Cache = { ...remote, dirty: false };
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      const local = document(parsed);
      if (!isObject(parsed) || typeof parsed.dirty !== 'boolean') throw new Error('Brouillon de compte invalide.');
      if (parsed.dirty) record = { ...local, dirty: true };
    }
    const store = new AccountStorage(user, record, onStatus);
    if (record.dirty && record.revision !== remote.revision) {
      if (JSON.stringify(record.values) === JSON.stringify(remote.values)) store.record = { ...remote, dirty: false };
      else store.conflict = true;
    }
    store.persist();
    return store;
  }

  load<T>(key: string): T | null {
    const value = this.record.values[key];
    return value === undefined ? null : JSON.parse(JSON.stringify(value)) as T;
  }

  save<T>(key: string, value: T): void {
    if (!Object.values<string>(KEYS).includes(key) || !isObject(value)) throw new Error('Clé ou valeur de sauvegarde invalide.');
    this.record.values[key] = JSON.parse(JSON.stringify(value));
    this.changed();
  }

  remove(key: string): void {
    delete this.record.values[key];
    this.changed();
  }

  private persist(): void {
    try { localStorage.setItem(`fe-account-save:${this.user.id}`, JSON.stringify(this.record)); }
    catch (error) {
      this.onStatus({ kind: 'error', message: `Brouillon non enregistré : ${String(error)}` });
      throw error;
    }
  }

  private changed(): void {
    this.generation++;
    this.record.dirty = true;
    this.persist();
    void this.flush().catch((error: unknown) => console.error('Account save synchronization failed:', error));
  }

  flush(): Promise<void> {
    if (this.pending) return this.pending;
    if (!this.record.dirty && !this.conflict) {
      this.onStatus({ kind: 'saved', message: 'Sauvegarde synchronisée' });
      return Promise.resolve();
    }
    this.pending = this.upload().finally(() => { this.pending = null; });
    return this.pending;
  }

  private async upload(): Promise<void> {
    try {
      if (this.conflict) throw new ApiError(409, 'Deux sauvegardes différentes existent. Choisissez laquelle conserver.');
      while (this.record.dirty) {
        this.onStatus({ kind: 'saving', message: 'Sauvegarde serveur en cours…' });
        const generation = this.generation;
        const sent = JSON.stringify({ revision: this.record.revision, values: this.record.values });
        let response: unknown;
        try {
          response = await api('/api/save', { method: 'PUT', headers: { 'X-FE-Account': String(this.user.id) }, body: sent });
        } catch (error) {
          if (error instanceof ApiError && error.status === 409) {
            const remote = document(await api('/api/save', { headers: { 'X-FE-Account': String(this.user.id) } }));
            const sentValues: unknown = JSON.parse(sent).values;
            if (JSON.stringify(remote.values) === JSON.stringify(sentValues)) response = { revision: remote.revision };
            else this.conflict = true;
          }
          if (response === undefined) throw error;
        }
        if (!isObject(response) || typeof response.revision !== 'number' || !Number.isSafeInteger(response.revision)) {
          throw new Error('Révision de sauvegarde invalide.');
        }
        this.record.revision = response.revision;
        this.record.dirty = generation !== this.generation;
        this.persist();
      }
      this.onStatus({ kind: 'saved', message: 'Sauvegarde synchronisée' });
    } catch (error) {
      this.onStatus({
        kind: this.conflict ? 'conflict' : 'error',
        message: `${error instanceof Error ? error.message : String(error)} Le brouillon reste dans ce navigateur.`,
      });
      throw error;
    }
  }

  async resolveConflict(source: 'server' | 'local'): Promise<void> {
    const remote = document(await api('/api/save', { headers: { 'X-FE-Account': String(this.user.id) } }));
    this.record = { revision: remote.revision, values: source === 'server' ? remote.values : this.record.values, dirty: source === 'local' };
    this.conflict = false;
    this.generation++;
    this.persist();
    await this.flush();
  }

  async importLocal(values: Record<string, unknown>): Promise<void> {
    this.record.values = JSON.parse(JSON.stringify(values));
    this.changed();
    await this.flush();
  }
}
