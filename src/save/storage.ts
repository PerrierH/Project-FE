/**
 * Couche de persistance.
 *
 * Les scènes utilisent une interface synchrone. En mode compte, elle est
 * alimentée au démarrage puis synchronisée via une file persistante locale.
 */

export interface SaveStorage {
  load<T>(key: string): T | null;
  save<T>(key: string, value: T): void;
  remove(key: string): void;
}

class BrowserLocalStorage implements SaveStorage {
  load<T>(key: string): T | null {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  save<T>(key: string, value: T): void {
    localStorage.setItem(key, JSON.stringify(value));
  }

  remove(key: string): void {
    localStorage.removeItem(key);
  }
}

export let storage: SaveStorage = new BrowserLocalStorage();

export function useStorage(next: SaveStorage): void {
  storage = next;
}

export const KEYS = {
  profile: 'fe-profile-v1',
  run: 'fe-run-v1',
} as const;
