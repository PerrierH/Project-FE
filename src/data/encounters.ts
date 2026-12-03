import type { Stats, Unit } from '../core/types';
import { CLASSES, WEAPONS } from './gamedata';
import type { MapDef } from './maps';
import type { NodeType } from '../run/run';

let enemyId = 0;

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
];

function makeEnemy(t: EnemyTemplate, boost: number, x: number, y: number, name?: string): Unit {
  return {
    id: `e${enemyId++}`,
    name: name ?? t.name,
    team: 'enemy',
    klass: CLASSES[t.klassKey],
    level: 1 + boost,
    xp: 0,
    stats: {
      hp: t.stats.hp + boost * 2,
      str: t.stats.str + Math.ceil(boost / 2),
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
export function generateEnemies(type: NodeType, floor: number, map: MapDef): Unit[] {
  const spawns = [...map.enemySpawns];
  const take = (): { x: number; y: number } => spawns.shift() ?? map.bossSpawn;
  const rand = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

  if (type === 'boss') {
    const boss = makeEnemy(TEMPLATES[4], 5, map.bossSpawn.x, map.bossSpawn.y, 'Chef de guerre');
    boss.stats.hp += 10;
    boss.currentHp = boss.stats.hp;
    const retinue = [0, 1, 3, 5].map((i) => makeEnemy(TEMPLATES[i], 3, take().x, take().y));
    return [boss, ...retinue];
  }

  const boost = type === 'elite' ? floor + 2 : floor;
  const count = Math.min(3 + Math.floor(floor / 2) + (type === 'elite' ? 1 : 0), spawns.length);
  const units: Unit[] = [];
  for (let i = 0; i < count; i++) {
    const s = take();
    units.push(makeEnemy(rand(TEMPLATES), boost, s.x, s.y));
  }
  return units;
}

