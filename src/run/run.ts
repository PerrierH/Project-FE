import type { Item, Stats, Unit, UnitClass, Weapon } from '../core/types';
import { statsAtLevel } from '../core/leveling';
import { CLASSES, PROMOTIONS, PROMOTION_LEVEL, WEAPONS, WEAPON_UPGRADES } from '../data/gamedata';
import { CHARACTERS, characterById } from '../data/characters';
import { randomBossId } from '../data/encounters';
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

export type NodeType = 'combat' | 'elite' | 'rest' | 'shop' | 'event' | 'recruit' | 'boss';

/** Équipe maximale déployée en combat (nombre de cases de départ par carte). */
export const MAX_TEAM = 5;
export const START_GOLD = 50;

export interface RunNode {
  id: string;
  floor: number;
  idx: number; // position horizontale dans l'étage
  type: NodeType;
  children: string[]; // ids des nœuds accessibles à l'étage suivant
}

export interface RosterUnit {
  charId: string;
  level: number;
  xp: number;
  stats: Stats; // stats courantes (niveaux et boons inclus)
  currentHp: number;
  items: Item[];
  dead: boolean;
  /** A utilisé un Sceau de maître : classe avancée et arme améliorée. */
  promoted?: boolean;
}

export interface RunState {
  nodes: RunNode[];
  currentNodeId: string | null; // null = départ (étage 0 accessible)
  /** Nœud de combat entamé mais pas encore gagné (anti-fuite par rechargement). */
  pendingNodeId?: string | null;
  roster: RosterUnit[];
  gold: number;
  /** Sceaux de maître en stock (promotion au niveau 10). */
  seals: number;
  /** Boss de cette run (voir BOSSES dans encounters.ts). */
  bossId?: string;
}

export function loadRun(): RunState | null {
  const run = storage.load<RunState>(KEYS.run);
  if (!run) return null;
  // Compatibilité avec les sauvegardes d'avant les niveaux / l'or.
  run.gold ??= 0;
  run.seals ??= 0;
  run.bossId ??= randomBossId();
  for (const r of run.roster) {
    r.level ??= 1;
    r.xp ??= 0;
  }
  return run;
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
        type =
          r < 0.4 ? 'combat'
          : r < 0.55 ? 'elite'
          : r < 0.65 ? 'rest'
          : r < 0.75 ? 'shop'
          : r < 0.87 ? 'event'
          : 'recruit';
      }
      floor.push({ id: `n${f}-${i}`, floor: f, idx: i, type, children: [] });
    }
    floors.push(floor);
    nodes.push(...floor);
  }

  // Chaque étage propose au moins un combat.
  for (const floor of floors) {
    if (floor.every((n) => n.type !== 'combat' && n.type !== 'elite' && n.type !== 'boss')) floor[0].type = 'combat';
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

export function makeRosterUnit(charId: string, level = 1): RosterUnit {
  const c = characterById(charId);
  const stats = statsAtLevel(c.baseStats, CLASSES[c.klassKey].growths, level);
  return {
    charId,
    level,
    xp: 0,
    stats,
    currentHp: stats.hp,
    items: [{ name: 'Vulnéraire', heals: 10, uses: 3 }],
    dead: false,
  };
}

export function startRun(charIds: string[]): RunState {
  const roster = charIds.map((charId) => makeRosterUnit(charId));
  const run: RunState = {
    nodes: generateRunMap(),
    currentNodeId: null,
    pendingNodeId: null,
    roster,
    gold: START_GOLD,
    seals: 0,
    bossId: randomBossId(),
  };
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
        klass: rosterClass(r),
        stats: { ...r.stats },
        level: r.level,
        xp: r.xp,
        currentHp: r.currentHp,
        weapon: rosterWeapon(r),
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
      r.stats = { ...u.stats };
      r.level = u.level;
      r.xp = u.xp;
      r.items = u.items.map((it) => ({ ...it }));
    }
  }
}

export function aliveUnits(run: RunState): RosterUnit[] {
  return run.roster.filter((r) => !r.dead);
}

/** Classe actuelle d'un membre (avancée s'il a été promu). */
export function rosterClass(r: RosterUnit): UnitClass {
  const c = characterById(r.charId);
  return CLASSES[r.promoted ? PROMOTIONS[c.klassKey].to : c.klassKey];
}

export function rosterWeapon(r: RosterUnit): Weapon {
  const c = characterById(r.charId);
  return WEAPONS[r.promoted ? (WEAPON_UPGRADES[c.weaponKey] ?? c.weaponKey) : c.weaponKey];
}

export function canPromote(run: RunState, r: RosterUnit): boolean {
  return !r.dead && !r.promoted && r.level >= PROMOTION_LEVEL && run.seals > 0;
}

/** Consomme un Sceau de maître : classe avancée, bonus de stats, arme améliorée, niveau remis à 1. */
export function promote(run: RunState, r: RosterUnit): string {
  const c = characterById(r.charId);
  const promo = PROMOTIONS[c.klassKey];
  const before = r.stats;
  r.stats = { ...before };
  (Object.keys(promo.bonus) as Array<keyof Stats>).forEach((k) => (r.stats[k] += promo.bonus[k]));
  r.currentHp = Math.min(r.stats.hp, r.currentHp + promo.bonus.hp);
  r.promoted = true;
  r.level = 1;
  r.xp = 0;
  run.seals--;
  return `${c.name} devient ${CLASSES[promo.to].name} ! Arme : ${rosterWeapon(r).name}.`;
}

/** Or gagné à la fin d'un combat. */
export function battleGold(type: NodeType, floor: number): number {
  const base = type === 'elite' ? 50 + floor * 8 : 25 + floor * 5;
  return base + Math.floor(Math.random() * 11);
}

/** Personnages jamais recrutés dans cette run. */
export function recruitCandidates(run: RunState): string[] {
  const owned = new Set(run.roster.map((r) => r.charId));
  return CHARACTERS.filter((c) => !owned.has(c.id)).map((c) => c.id);
}

/** Niveau d'une recrue : légèrement sous la moyenne de l'équipe. */
export function recruitLevel(run: RunState): number {
  const alive = aliveUnits(run);
  if (alive.length === 0) return 1;
  const avg = alive.reduce((s, r) => s + r.level, 0) / alive.length;
  return Math.max(1, Math.round(avg) - 1);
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
