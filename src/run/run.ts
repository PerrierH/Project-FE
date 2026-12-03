import type { Item, Stats, Unit } from '../core/types';
import { CLASSES, WEAPONS } from '../data/gamedata';
import { characterById } from '../data/characters';
import { KEYS, storage } from '../save/storage';

// ---------- Profil (méta-progression entre les runs) ----------

export interface Profile {
  runsPlayed: number;
  runsWon: number;
  battlesWon: number;
}

export function loadProfile(): Profile {
  return storage.load<Profile>(KEYS.profile) ?? { runsPlayed: 0, runsWon: 0, battlesWon: 0 };
}

export function saveProfile(p: Profile): void {
  storage.save(KEYS.profile, p);
}

// ---------- État d'une run ----------

export type NodeType = 'combat' | 'elite' | 'rest' | 'boss';

export interface RunNode {
  id: string;
  floor: number;
  idx: number; // position horizontale dans l'étage
  type: NodeType;
  children: string[]; // ids des nœuds accessibles à l'étage suivant
}

export interface RosterUnit {
  charId: string;
  stats: Stats; // stats courantes (boons inclus)
  currentHp: number;
  items: Item[];
  dead: boolean;
}

export interface RunState {
  nodes: RunNode[];
  currentNodeId: string | null; // null = départ (étage 0 accessible)
  /** Nœud de combat entamé mais pas encore gagné (anti-fuite par rechargement). */
  pendingNodeId?: string | null;
  roster: RosterUnit[];
}

export function loadRun(): RunState | null {
  return storage.load<RunState>(KEYS.run);
}

export function saveRun(run: RunState): void {
  storage.save(KEYS.run, run);
}

export function clearRun(): void {
  storage.remove(KEYS.run);
}

// ---------- Génération de la carte à nœuds ----------

const FLOORS = 6;

export function generateRunMap(): RunNode[] {
  const nodes: RunNode[] = [];
  const floors: RunNode[][] = [];

  for (let f = 0; f < FLOORS; f++) {
    const count = f === 0 ? 2 : f === FLOORS - 1 ? 1 : 2 + (Math.random() < 0.5 ? 1 : 0);
    const floor: RunNode[] = [];
    for (let i = 0; i < count; i++) {
      let type: NodeType;
      if (f === 0) type = 'combat';
      else if (f === FLOORS - 1) type = 'boss';
      else {
        const r = Math.random();
        type = r < 0.55 ? 'combat' : r < 0.75 ? 'elite' : 'rest';
      }
      floor.push({ id: `n${f}-${i}`, floor: f, idx: i, type, children: [] });
    }
    floors.push(floor);
    nodes.push(...floor);
  }

  // Un étage ne peut pas être 100% repos : force un combat si besoin.
  for (const floor of floors) {
    if (floor.length > 0 && floor.every((n) => n.type === 'rest')) floor[0].type = 'combat';
  }

  // Connexions : chaque nœud rejoint le(s) nœud(s) le(s) plus proche(s) au-dessus.
  for (let f = 0; f < FLOORS - 1; f++) {
    const a = floors[f];
    const b = floors[f + 1];
    for (const node of a) {
      const t = a.length === 1 ? 0.5 : node.idx / (a.length - 1);
      const target = Math.round(t * (b.length - 1));
      node.children.push(b[target].id);
      // Parfois une bifurcation supplémentaire.
      const alt = target + (Math.random() < 0.5 ? -1 : 1);
      if (b[alt] && Math.random() < 0.6) node.children.push(b[alt].id);
    }
    // Chaque nœud du dessus doit être atteignable.
    for (const node of b) {
      if (!a.some((p) => p.children.includes(node.id))) {
        const t = b.length === 1 ? 0.5 : node.idx / (b.length - 1);
        const parent = a[Math.round(t * (a.length - 1))];
        parent.children.push(node.id);
      }
    }
  }
  return nodes;
}

// ---------- Cycle de vie de la run ----------

export function startRun(charIds: string[]): RunState {
  const roster: RosterUnit[] = charIds.map((charId) => {
    const c = characterById(charId);
    return {
      charId,
      stats: { ...c.baseStats },
      currentHp: c.baseStats.hp,
      items: [{ name: 'Vulnéraire', heals: 10, uses: 3 }],
      dead: false,
    };
  });
  const run: RunState = { nodes: generateRunMap(), currentNodeId: null, pendingNodeId: null, roster };
  const profile = loadProfile();
  profile.runsPlayed++;
  saveProfile(profile);
  saveRun(run);
  return run;
}

export function nodeById(run: RunState, id: string): RunNode {
  const n = run.nodes.find((x) => x.id === id);
  if (!n) throw new Error(`Nœud inconnu : ${id}`);
  return n;
}

export function reachableNodes(run: RunState): RunNode[] {
  if (run.currentNodeId === null) return run.nodes.filter((n) => n.floor === 0);
  return nodeById(run, run.currentNodeId).children.map((id) => nodeById(run, id));
}

/** Construit les unités jouables pour un combat à partir du roster vivant. */
export function rosterToUnits(run: RunState, spawns: Array<{ x: number; y: number }>): Unit[] {
  return run.roster
    .filter((r) => !r.dead)
    .map((r, i) => {
      const c = characterById(r.charId);
      return {
        id: r.charId,
        name: c.name,
        team: 'player' as const,
        klass: CLASSES[c.klassKey],
        stats: { ...r.stats },
        currentHp: r.currentHp,
        weapon: WEAPONS[c.weaponKey],
        items: r.items.map((it) => ({ ...it })),
        x: spawns[i % spawns.length].x,
        y: spawns[i % spawns.length].y,
        hasActed: false,
        isLord: false,
      };
    });
}

/** Réinjecte l'état post-combat (PV, objets, morts) dans le roster. */
export function applyBattleOutcome(run: RunState, battleUnits: Unit[]): void {
  for (const r of run.roster) {
    const u = battleUnits.find((b) => b.id === r.charId);
    if (!u) continue;
    if (u.currentHp <= 0) {
      r.dead = true; // permadeath pour la run
      r.currentHp = 0;
    } else {
      r.currentHp = u.currentHp;
      r.items = u.items.map((it) => ({ ...it }));
    }
  }
}

// ---------- Récompenses (boons) ----------

export interface Boon {
  id: string;
  label: string;
  apply: (run: RunState) => void;
}

const ALL_BOONS: Boon[] = [
  {
    id: 'heal',
    label: '🧪 Soins : +12 PV pour toute l\'équipe',
    apply: (run) => {
      for (const r of run.roster) {
        if (!r.dead) r.currentHp = Math.min(r.stats.hp, r.currentHp + 12);
      }
    },
  },
  {
    id: 'str',
    label: '💪 Entraînement : +1 Force pour tous',
    apply: (run) => run.roster.forEach((r) => r.stats.str++),
  },
  {
    id: 'spd',
    label: '🏃 Agilité : +1 Vitesse pour tous',
    apply: (run) => run.roster.forEach((r) => r.stats.spd++),
  },
  {
    id: 'def',
    label: '🛡 Armures : +1 Défense pour tous',
    apply: (run) => run.roster.forEach((r) => r.stats.def++),
  },
  {
    id: 'hp',
    label: '❤ Vigueur : +4 PV max pour tous',
    apply: (run) =>
      run.roster.forEach((r) => {
        r.stats.hp += 4;
        if (!r.dead) r.currentHp += 4;
      }),
  },
  {
    id: 'vuln',
    label: '🎒 Ravitaillement : un Vulnéraire neuf pour chacun',
    apply: (run) =>
      run.roster.forEach((r) => {
        if (!r.dead) r.items.push({ name: 'Vulnéraire', heals: 10, uses: 3 });
      }),
  },
];

export function drawBoons(count: number): Boon[] {
  const pool = [...ALL_BOONS];
  const result: Boon[] = [];
  while (result.length < count && pool.length > 0) {
    result.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  return result;
}

export function boonById(id: string): Boon {
  const b = ALL_BOONS.find((x) => x.id === id);
  if (!b) throw new Error(`Boon inconnu : ${id}`);
  return b;
}

/** Nœud repos : soigne 50 % des PV max. */
export function applyRest(run: RunState): void {
  for (const r of run.roster) {
    if (!r.dead) r.currentHp = Math.min(r.stats.hp, r.currentHp + Math.floor(r.stats.hp / 2));
  }
}
