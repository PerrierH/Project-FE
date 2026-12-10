import type { Item, Stats, Unit, UnitClass, Weapon } from '../core/types';
import type { GameMap } from '../core/grid';
import type { MapDef } from '../data/maps';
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
  /** Carte tirée au sort une fois, pour qu'un rechargement reprenne le même combat. */
  mapId?: string;
  generatedMap?: MapDef;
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

export interface BattleState {
  nodeId: string;
  mapId: string;
  map: GameMap;
  units: Unit[];
  turn: number;
  side: 'player' | 'enemy';
  /** Déplacement encore annulable : le menu sera rouvert à la reprise. */
  pendingMove?: { unitId: string; origin: { x: number; y: number } };
  logs: string[];
}

export interface RunState {
  nodes: RunNode[];
  /** Absente des anciennes sauvegardes, qui gardent leurs cartes fixes. */
  generatedMaps?: boolean;
  currentNodeId: string | null; // null = départ (étage 0 accessible)
  /** Nœud de combat entamé mais pas encore gagné (anti-fuite par rechargement). */
  pendingNodeId?: string | null;
  battle?: BattleState;
  roster: RosterUnit[];
  gold: number;
  /** Sceaux de maître en stock (promotion au niveau 10). */
  seals: number;
  /** Boss de cette run (voir BOSSES dans encounters.ts). */
  bossId?: string;
  /** Reliques passives obtenues pendant la run (voir RELICS). */
  relics?: string[];
}

export function loadRun(): RunState | null {
  const run = storage.load<RunState>(KEYS.run);
  if (!run) return null;
  // Compatibilité avec les sauvegardes d'avant les niveaux / l'or.
  run.gold ??= 0;
  run.seals ??= 0;
  run.relics ??= [];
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

const FLOORS = 15;
const SHOP_FLOOR = 7;

export function generateRunMap(): RunNode[] {
  const nodes: RunNode[] = [];
  const floors: RunNode[][] = [];

  for (let f = 0; f < FLOORS; f++) {
    const count = f === 0 ? 3 : f === FLOORS - 1 ? 1 : 3 + (Math.random() < 0.5 ? 1 : 0);
    const floor: RunNode[] = [];
    for (let i = 0; i < count; i++) {
      let type: NodeType;
      if (f === 0) type = 'combat';
      else if (f === FLOORS - 1) type = 'boss';
      else {
        const r = Math.random();
        type =
          r < 0.4 ? 'combat'
          : r < 0.55 ? (f >= 3 ? 'elite' : 'combat')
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

  // Connexions : chaque nœud rejoint le(s) nœud(s) le(s) plus proche(s) au-dessus.
  for (let f = 0; f < FLOORS - 1; f++) {
    const a = floors[f];
    const b = floors[f + 1];
    for (const node of a) {
      const t = a.length === 1 ? 0.5 : node.idx / (a.length - 1);
      const target = Math.round(t * (b.length - 1));
      node.children.push(b[target].id);
      if (b.length > 1) {
        const direction = Math.random() < 0.5 ? -1 : 1;
        const alt = b[target + direction] ?? b[target - direction];
        node.children.push(alt.id);
        const extra = b[target - direction];
        if (extra && extra !== alt && Math.random() < 0.4) node.children.push(extra.id);
      }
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
  // La boutique reste facultative mais est proposée quel que soit le chemin suivi.
  const shop = floors[SHOP_FLOOR][Math.floor(floors[SHOP_FLOOR].length / 2)];
  const alternative = floors[SHOP_FLOOR][0];
  shop.type = 'shop';
  alternative.type = 'combat';
  for (const parent of floors[SHOP_FLOOR - 1]) {
    for (const node of [shop, alternative]) {
      if (!parent.children.includes(node.id)) parent.children.push(node.id);
    }
  }

  for (let f = 1; f < FLOORS - 1; f++) {
    const floor = floors[f];
    for (const node of floor) {
      if (node.type === 'rest' && floors[f - 1].some((parent) =>
        parent.type === 'rest' && parent.children.includes(node.id))) node.type = 'event';
    }
    if (floor.every((node) => node.type !== 'combat' && node.type !== 'elite')) floor[0].type = 'combat';
    if (new Set(floor.filter((node) => node.type !== 'rest').map((node) => node.type)).size < 2) {
      const first = floor.find((node) => node.type !== 'rest')!;
      const target = floor.find((node) => node !== first && node !== shop)!;
      target.type = first.type === 'combat' ? 'event' : 'combat';
    }
    for (const parent of floors[f - 1]) {
      const types = new Set(floor.filter((node) => parent.children.includes(node.id)).map((node) => node.type));
      if (types.size < 2) {
        const alternativeNode = floor.find((node) =>
          !types.has(node.type) && !(parent.type === 'rest' && node.type === 'rest'));
        if (!alternativeNode) throw new Error('Impossible de proposer des choix de chemin différents.');
        parent.children.push(alternativeNode.id);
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
    generatedMaps: true,
    currentNodeId: null,
    pendingNodeId: null,
    roster,
    gold: START_GOLD,
    seals: 0,
    bossId: randomBossId(),
    relics: [],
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
  const bonus = relicStatBonus(run);
  return run.roster
    .filter((r) => !r.dead)
    .map((r, i) => {
      const c = characterById(r.charId);
      return {
        id: r.charId,
        name: c.name,
        team: 'player' as const,
        klass: rosterClass(r),
        stats: addStats(r.stats, bonus),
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
  const bonus = relicStatBonus(run);
  const rations = hasRelic(run, 'rations');
  for (const r of run.roster) {
    const u = battleUnits.find((b) => b.id === r.charId);
    if (!u) continue;
    if (u.currentHp <= 0) {
      r.dead = true; // permadeath pour la run
      r.currentHp = 0;
    } else {
      // Les bonus de reliques sont temporaires : on ne les fige pas dans le roster.
      r.stats = subStats(u.stats, bonus);
      r.currentHp = rations ? Math.min(r.stats.hp, u.currentHp + Math.ceil(r.stats.hp * 0.25)) : u.currentHp;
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
export function battleGold(type: NodeType, floor: number, run?: RunState): number {
  const base = type === 'elite' ? 50 + floor * 8 : 25 + floor * 5;
  const gold = base + Math.floor(Math.random() * 11);
  return run && hasRelic(run, 'purse') ? Math.round(gold * 1.3) : gold;
}

// ---------- Reliques (effets passifs pour toute la run) ----------

export interface Relic {
  id: string;
  icon: string;
  name: string;
  desc: string;
  /** Bonus de stats appliqué à toute l'équipe pendant les combats. */
  stats?: Partial<Stats>;
}

export const RELICS: Relic[] = [
  { id: 'might', icon: '⚔', name: 'Anneau de force', desc: '+1 Force en combat pour toute l\'équipe', stats: { str: 1 } },
  { id: 'guard', icon: '🛡', name: 'Amulette de garde', desc: '+1 Défense en combat pour toute l\'équipe', stats: { def: 1 } },
  { id: 'clover', icon: '🍀', name: 'Trèfle porte-bonheur', desc: '+3 Chance en combat pour toute l\'équipe', stats: { lck: 3 } },
  { id: 'lens', icon: '🔍', name: 'Lentille de précision', desc: '+2 Compétence en combat pour toute l\'équipe', stats: { skl: 2 } },
  { id: 'scroll', icon: '📜', name: 'Parchemin ancien', desc: '+25 % d\'XP gagnée' },
  { id: 'purse', icon: '👛', name: 'Bourse sans fond', desc: '+30 % d\'or après chaque combat' },
  { id: 'banner', icon: '🚩', name: 'Étendard', desc: 'Soigne 3 PV à toute l\'équipe au début de chaque tour' },
  { id: 'rations', icon: '🍖', name: 'Rations', desc: 'Soigne 25 % des PV max après chaque victoire' },
];

export function relicById(id: string): Relic {
  const r = RELICS.find((x) => x.id === id);
  if (!r) throw new Error(`Relique inconnue : ${id}`);
  return r;
}

export function hasRelic(run: RunState, id: string): boolean {
  return (run.relics ?? []).includes(id);
}

/** Tire des reliques que la run ne possède pas encore. */
export function drawRelics(run: RunState, count: number): Relic[] {
  const pool = RELICS.filter((r) => !hasRelic(run, r.id));
  const result: Relic[] = [];
  while (result.length < count && pool.length > 0) {
    result.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  return result;
}

export function relicStatBonus(run: RunState): Partial<Stats> {
  const total: Partial<Stats> = {};
  for (const id of run.relics ?? []) {
    const stats = relicById(id).stats;
    if (!stats) continue;
    for (const key of Object.keys(stats) as Array<keyof Stats>) total[key] = (total[key] ?? 0) + (stats[key] ?? 0);
  }
  return total;
}

export function addStats(base: Stats, bonus: Partial<Stats>): Stats {
  const out = { ...base };
  for (const key of Object.keys(bonus) as Array<keyof Stats>) out[key] += bonus[key] ?? 0;
  return out;
}

export function subStats(base: Stats, bonus: Partial<Stats>): Stats {
  const out = { ...base };
  for (const key of Object.keys(bonus) as Array<keyof Stats>) out[key] -= bonus[key] ?? 0;
  return out;
}

/** Multiplicateur d'XP selon les reliques. */
export function relicXpMultiplier(run: RunState | null): number {
  return run && hasRelic(run, 'scroll') ? 1.25 : 1;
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
