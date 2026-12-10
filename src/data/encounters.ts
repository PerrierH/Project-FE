import type { Stats, Unit } from '../core/types';
import { CLASSES, WEAPONS } from './gamedata';
import type { MapDef } from './maps';
import type { NodeType } from '../run/run';

let enemyId = 0;

/** Réglage de difficulté (voir tools/sim.ts) : décalage de Force appliqué à tous les ennemis. */
const STR_OFFSET = -3;

interface EnemyTemplate {
  name: string;
  klassKey: keyof typeof CLASSES;
  weaponKey: keyof typeof WEAPONS;
  stats: Stats;
}

const TEMPLATES: EnemyTemplate[] = [
  { name: 'Soldat', klassKey: 'soldier', weaponKey: 'ironLance', stats: { hp: 20, str: 5, skl: 3, spd: 3, def: 5, lck: 0 } },
  { name: 'Brigand', klassKey: 'brigand', weaponKey: 'ironAxe', stats: { hp: 24, str: 7, skl: 2, spd: 5, def: 3, lck: 0 } },
  { name: 'Guerrier', klassKey: 'fighter', weaponKey: 'ironAxe', stats: { hp: 24, str: 8, skl: 3, spd: 4, def: 4, lck: 0 } },
  { name: 'Archer', klassKey: 'archer', weaponKey: 'ironBow', stats: { hp: 18, str: 5, skl: 6, spd: 5, def: 3, lck: 0 } },
  { name: 'Mercenaire', klassKey: 'myrmidon', weaponKey: 'killingEdge', stats: { hp: 21, str: 6, skl: 8, spd: 9, def: 3, lck: 1 } },
  { name: 'Cavalier', klassKey: 'cavalier', weaponKey: 'ironLance', stats: { hp: 22, str: 6, skl: 4, spd: 5, def: 6, lck: 0 } },
  { name: 'Mage', klassKey: 'mage', weaponKey: 'fire', stats: { hp: 17, str: 6, skl: 5, spd: 5, def: 2, lck: 0 } },
];

/** Ennemis plus rares, qui apparaissent à partir du 3e étage. */
const ADVANCED_TEMPLATES: EnemyTemplate[] = [
  { name: 'Voleur', klassKey: 'thief', weaponKey: 'ironSword', stats: { hp: 19, str: 4, skl: 7, spd: 10, def: 2, lck: 2 } },
  { name: 'Héros', klassKey: 'hero', weaponKey: 'steelSword', stats: { hp: 26, str: 7, skl: 7, spd: 6, def: 6, lck: 1 } },
  { name: 'Cavalier wyverne', klassKey: 'wyvern', weaponKey: 'steelLance', stats: { hp: 26, str: 8, skl: 5, spd: 6, def: 7, lck: 0 } },
  { name: 'Mage de foudre', klassKey: 'mage', weaponKey: 'thunder', stats: { hp: 19, str: 7, skl: 6, spd: 6, def: 3, lck: 1 } },
];

/** Unités promues (★) : une par combat d'élite. */
const ELITE_TEMPLATES: EnemyTemplate[] = [
  { name: 'Général', klassKey: 'general', weaponKey: 'steelLance', stats: { hp: 32, str: 9, skl: 5, spd: 3, def: 11, lck: 0 } },
  { name: 'Berserker', klassKey: 'berserker', weaponKey: 'steelAxe', stats: { hp: 34, str: 11, skl: 5, spd: 7, def: 4, lck: 0 } },
  { name: 'Maître d\'armes', klassKey: 'swordmaster', weaponKey: 'silverEdge', stats: { hp: 27, str: 8, skl: 11, spd: 13, def: 4, lck: 3 } },
  { name: 'Tireur d\'élite', klassKey: 'sniper', weaponKey: 'steelBow', stats: { hp: 26, str: 8, skl: 10, spd: 8, def: 5, lck: 2 } },
  { name: 'Paladin', klassKey: 'paladin', weaponKey: 'steelLance', stats: { hp: 30, str: 9, skl: 7, spd: 8, def: 8, lck: 1 } },
  { name: 'Sage', klassKey: 'sage', weaponKey: 'elwind', stats: { hp: 25, str: 10, skl: 8, spd: 8, def: 4, lck: 2 } },
];

export interface BossDef {
  id: string;
  title: string;
  template: EnemyTemplate;
  /** Bonus de PV par rapport au gabarit. */
  extraHp: number;
  /** Indices dans TEMPLATES de l'escorte. */
  retinue: number[];
}

export const BOSSES: BossDef[] = [
  {
    id: 'blademaster',
    title: 'Chef de guerre',
    template: { name: 'Chef de guerre', klassKey: 'swordmaster', weaponKey: 'silverEdge', stats: { hp: 30, str: 9, skl: 10, spd: 11, def: 6, lck: 3 } },
    extraHp: 8,
    retinue: [0, 1, 3, 5, 0, 1],
  },
  {
    id: 'general',
    title: 'Général Bastion',
    template: { name: 'Général Bastion', klassKey: 'general', weaponKey: 'steelLance', stats: { hp: 38, str: 11, skl: 6, spd: 4, def: 12, lck: 1 } },
    extraHp: 6,
    retinue: [0, 0, 3, 3, 0, 3],
  },
  {
    id: 'warlord',
    title: 'Seigneur Brutus',
    template: { name: 'Seigneur Brutus', klassKey: 'berserker', weaponKey: 'steelAxe', stats: { hp: 46, str: 15, skl: 6, spd: 8, def: 6, lck: 1 } },
    extraHp: 8,
    retinue: [1, 1, 2, 5, 1, 2],
  },
  {
    id: 'marksman',
    title: 'Tireur royal',
    template: { name: 'Tireur royal', klassKey: 'sniper', weaponKey: 'steelBow', stats: { hp: 36, str: 11, skl: 13, spd: 10, def: 7, lck: 3 } },
    extraHp: 8,
    retinue: [3, 3, 0, 5, 3, 0],
  },
];

export function randomBossId(): string {
  return BOSSES[Math.floor(Math.random() * BOSSES.length)].id;
}

export function bossById(id: string | undefined): BossDef {
  return BOSSES.find((b) => b.id === id) ?? BOSSES[0];
}

function makeEnemy(t: EnemyTemplate, boost: number, x: number, y: number, name?: string): Unit {
  const str = Math.max(1, t.stats.str + Math.ceil(boost / 2) + STR_OFFSET);
  return {
    id: `e${enemyId++}`,
    name: name ?? t.name,
    team: 'enemy',
    klass: CLASSES[t.klassKey],
    level: 1 + boost,
    xp: 0,
    stats: {
      hp: t.stats.hp + boost * 2,
      str,
      skl: t.stats.skl + Math.ceil(boost / 2),
      spd: t.stats.spd + Math.floor(boost / 2),
      def: t.stats.def + Math.floor(boost / 2),
      lck: t.stats.lck,
    },
    currentHp: t.stats.hp + boost * 2,
    weapon: WEAPONS[t.weaponKey],
    items: [],
    x,
    y,
    hasActed: false,
    isLord: false,
  };
}

/** Génère la composition ennemie selon le type de nœud, l'étage et la carte. */
export function generateEnemies(type: NodeType, floor: number, map: MapDef, bossId?: string, runFloors = 6): Unit[] {
  const spawns = [...map.enemySpawns];
  const take = (): { x: number; y: number } => spawns.shift() ?? map.bossSpawn;
  const rand = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
  // Spread the six-floor difficulty curve across longer runs and strengthen their finish.
  const progress = runFloors > 6 ? floor / (runFloors - 1) : 0;
  const extraBoost = Math.round(Math.max(0, runFloors - 6) * progress * 0.45);
  const lateBoost = runFloors > 6 ? Math.max(0, Math.floor((floor - 5) / 3)) : 0;

  if (type === 'boss') {
    const def = bossById(bossId);
    const boss = makeEnemy(def.template, 10 + extraBoost + lateBoost + (runFloors > 6 ? 2 : 0), map.bossSpawn.x, map.bossSpawn.y);
    boss.stats.hp += def.extraHp;
    boss.currentHp = boss.stats.hp;
    const retinue = def.retinue.map((i) => {
      const s = take();
      return makeEnemy(TEMPLATES[i], 6 + extraBoost + lateBoost, s.x, s.y);
    });
    return [boss, ...retinue];
  }

  const stage = runFloors > 6 ? floor * 5 / (runFloors - 1) : floor;
  const scaled = Math.round(stage * 1.5) + extraBoost + lateBoost;
  const boost = type === 'elite' ? scaled + 1 : scaled;
  const count = Math.min(5 + Math.floor(stage / 2), spawns.length);
  const pool = stage >= 2 ? [...TEMPLATES, ...ADVANCED_TEMPLATES] : TEMPLATES;
  const units: Unit[] = [];
  for (let i = 0; i < count; i++) {
    const s = take();
    // Un combat d'élite compte toujours une unité promue.
    const template = type === 'elite' && i === 0 ? rand(ELITE_TEMPLATES) : rand(pool);
    units.push(makeEnemy(template, boost, s.x, s.y));
  }
  return units;
}

