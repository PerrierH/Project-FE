import type { SaveStorage } from '../save/storage';
import { KEYS, storage, useStorage } from '../save/storage';
import { makeRosterUnit, saveRun } from './run';
import type { RunState } from './run';

let originalStorage: SaveStorage | undefined;

class SandboxStorage implements SaveStorage {
  private values = new Map<string, string>();

  load<T>(key: string): T | null {
    const value = this.values.get(key);
    return value === undefined ? null : JSON.parse(value) as T;
  }

  save<T>(key: string, value: T): void {
    this.values.set(key, JSON.stringify(value));
  }

  remove(key: string): void {
    this.values.delete(key);
  }
}

export function isSandbox(): boolean {
  return originalStorage !== undefined;
}

export function startSandbox(): void {
  if (originalStorage) throw new Error('Une sandbox est déjà active.');
  originalStorage = storage;
  useStorage(new SandboxStorage());
  resetSandbox();
}

export function resetSandbox(): void {
  if (!isSandbox()) throw new Error('Aucune sandbox active.');
  const roster = ['rosa', 'bruno', 'lys', 'lilina', 'serra'].map((id) => makeRosterUnit(id, 10));
  roster[0].currentHp = Math.max(1, roster[0].stats.hp - 8);
  const run: RunState = {
    nodes: [{ id: 'sandbox', floor: 2, idx: 0, type: 'elite', children: [], mapId: 'sandbox' }],
    currentNodeId: null,
    pendingNodeId: null,
    roster,
    gold: 1000,
    seals: 5,
    bossId: 'general',
    relics: [],
  };
  storage.remove(KEYS.profile);
  saveRun(run);
}

export function endSandbox(): void {
  if (!originalStorage) return;
  useStorage(originalStorage);
  originalStorage = undefined;
}
