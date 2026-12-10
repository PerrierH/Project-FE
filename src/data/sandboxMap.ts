import type { MapDef } from './maps';
import type { Unit } from '../core/types';
import { CLASSES, WEAPONS } from './gamedata';

export const SANDBOX_MAP: MapDef = {
  id: 'sandbox',
  name: 'Terrain d’entraînement',
  image: '',
  layout: `
PPPPPPPPPPPPPPP
PFFPPMMMMMPPPPP
PFFPPMMPPPPTPPP
PPPPPPPPPPPPPPP
PPPPPPPPPPPPPPP
PPPPPPPPPPPPPPP
~~~~~~~BB~~~~~~
PPPPPPPXPPPPPPP
PPPPPPPWPPPPPPP
PPPHPPPWPPPPHPP
PPPPPPPPPPPPPPP
PPPPPPPPPPPPPPP
PPPRRRRRRRRRPPP
`.trim(),
  playerSpawns: [{ x: 4, y: 11 }, { x: 5, y: 11 }, { x: 6, y: 11 }, { x: 7, y: 11 }, { x: 8, y: 11 }],
  enemySpawns: [{ x: 2, y: 3 }, { x: 4, y: 3 }, { x: 6, y: 3 }, { x: 8, y: 3 }, { x: 10, y: 3 }, { x: 12, y: 3 }, { x: 3, y: 1 }, { x: 11, y: 2 }],
  bossSpawn: { x: 11, y: 2 },
};

export function sandboxEnemies(map: MapDef = SANDBOX_MAP): Unit[] {
  const types = [
    ['Épéiste', 'myrmidon', 'ironSword'],
    ['Lancier monté', 'cavalier', 'ironLance'],
    ['Combattant', 'fighter', 'ironAxe'],
    ['Archer', 'archer', 'ironBow'],
    ['Mage de feu', 'mage', 'fire'],
    ['Mage de foudre', 'mage', 'thunder'],
    ['Wyverne', 'wyvern', 'steelLance'],
    ['Général', 'general', 'steelLance'],
    ['Mage de vent', 'mage', 'wind'],
  ] as const;
  return types.map(([name, klass, weapon], index) => {
    const spawn = index < map.enemySpawns.length
      ? map.enemySpawns[index]
      : { x: 13, y: 1 };
    const stats = { hp: 24, str: 6, skl: 5, spd: 5, def: klass === 'general' ? 10 : 4, lck: 2 };
    return {
      id: `sandbox-enemy-${index}`, name, team: 'enemy', klass: CLASSES[klass],
      level: 8, xp: 0, stats, currentHp: stats.hp, weapon: WEAPONS[weapon],
      items: [], ...spawn, hasActed: false, isLord: false,
    };
  });
}
