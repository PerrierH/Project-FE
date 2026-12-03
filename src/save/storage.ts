/**
 * Couche de persistance.
 *
 * Le jeu ne parle QUE à l'interface SaveStorage : le jour où on veut des
 * comptes utilisateur, on écrit un HttpStorage (API backend) qui implémente
 * la même interface, sans toucher au reste du code.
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

export const storage: SaveStorage = new BrowserLocalStorage();

export const KEYS = {
  profile: 'fe-profile-v1',
  run: 'fe-run-v1',
} as const;
