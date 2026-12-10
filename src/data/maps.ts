import { inBounds, moveCostFor, terrainAt } from '../core/grid';
import type { GameMap } from '../core/grid';
import type { TerrainType, Unit } from '../core/types';
import { SANDBOX_MAP } from './sandboxMap';

/**
 * Cartes du Crap a Snap Pack v3.1 {Aura Wolf} (FE-Repo), transcrites case par
 * case depuis leurs rendus PNG (public/sprites/map-*.png).
 * P=plaine/sol, F=forêt, M=montagne, T=fort/trône, W=mur/bâtiment, H=maison,
 * R=route, B=pont, ~=eau
 */

export interface MapDef {
  id: string;
  name: string;
  /** Clé de texture Phaser + nom de fichier dans public/sprites/. */
  image: string;
  /** Rendu par cases plutôt que par une image complète. */
  proceduralStyle?: 'field' | 'castle';
  layout: string;
  /** Cases rendues franchissables quand l'obstacle cassable "x,y" tombe (ex. tronc sur une rivière). */
  breakOpens?: Record<string, Array<{ x: number; y: number }>>;
  playerSpawns: Array<{ x: number; y: number }>;
  enemySpawns: Array<{ x: number; y: number }>;
  bossSpawn: { x: number; y: number };
}

export const CHAR_TO_TERRAIN: Record<string, TerrainType> = {
  P: 'plain',
  F: 'forest',
  M: 'mountain',
  T: 'fort',
  W: 'wall',
  H: 'house',
  R: 'road',
  B: 'bridge',
  '~': 'water',
  X: 'cracked',
};

export const MAPS: Record<string, MapDef> = {
  ow12: {
    id: 'ow12',
    name: 'La rivière',
    image: 'map-ow12',
    layout: `
WWPWPPPPPWWWPFR
FPWFPPHPPWWWPRR
PPPPPPPFPWRWRRR
FPWWWPRPRRRRRR~
FPWWWRRRRPPPP~~
PPFRRRRRPP~~~~~
PFPPF~BB~~P~~~~
P~~~~PRRPPPPPP~
~~PPPPRRFPWWWP~
XFPPPHRPPPWWWPP
PPFPPRRPHPWRWPP
FFPPHRRRRPRRRPF
PPFFRRRFRRRPFPP
`.trim(),
    breakOpens: { '0,9': [{ x: 0, y: 8 }] },
    playerSpawns: [
      { x: 1, y: 11 },
      { x: 0, y: 11 },
      { x: 0, y: 10 },
      { x: 1, y: 10 },
      { x: 2, y: 11 },
    ],
    enemySpawns: [
      { x: 6, y: 4 },
      { x: 9, y: 4 },
      { x: 3, y: 2 },
      { x: 7, y: 1 },
      { x: 10, y: 2 },
      { x: 12, y: 1 },
      { x: 8, y: 2 },
      { x: 5, y: 5 },
      { x: 7, y: 9 },
      { x: 13, y: 1 },
    ],
    bossSpawn: { x: 10, y: 2 },
  },

  town5: {
    id: 'town5',
    name: 'Le village',
    image: 'map-town5',
    layout: `
PPPPPPWWWPWWWPF
PPWWWPWPPPWPWPP
PPWPWPPPPPPPPPP
PPPPPPPFPPPPFPP
PPPWWWPPPPFFPPW
WWWWWWPPPPPPPPP
WWWPPPPPPPPPPPP
PPFPPPPWWWWWPPP
PPPPPPPWPWWWPPP
PWWWPPPPPPPPPFP
PWPWPPPPPFPPPPW
PPPPPWWWWPPPFPP
FPWWWWWWWWWPPPP
`.trim(),
    playerSpawns: [
      { x: 0, y: 12 },
      { x: 1, y: 12 },
      { x: 0, y: 11 },
      { x: 1, y: 11 },
      { x: 2, y: 11 },
    ],
    enemySpawns: [
      { x: 7, y: 1 },
      { x: 8, y: 2 },
      { x: 13, y: 1 },
      { x: 5, y: 2 },
      { x: 9, y: 2 },
      { x: 13, y: 6 },
      { x: 10, y: 6 },
      { x: 5, y: 6 },
      { x: 12, y: 7 },
      { x: 13, y: 3 },
    ],
    bossSpawn: { x: 8, y: 2 },
  },

  ow20: {
    id: 'ow20',
    name: 'Le lac',
    image: 'map-ow20',
    layout: `
FPPPPPPPPPPPPMMM
PWWWPFFPPFPHPPPP
PWWWPPPPPPPRPWWW
FWRWPRRPPRRRPWWW
PPRRRRPPPRHRRWRW
HPFPPP~~PRRRRRRP
RRPHPP~~~PRPPPRP
PPPPHP~~PPPPFRRH
PPPPP~~~P~~~PPRP
WPP~~~~~~~~~PFPF
PPP~~~~~~~~~~PPP
PFPP~~~~~~~~~~PP
`.trim(),
    playerSpawns: [
      { x: 0, y: 8 },
      { x: 1, y: 9 },
      { x: 2, y: 9 },
      { x: 0, y: 10 },
      { x: 1, y: 10 },
    ],
    enemySpawns: [
      { x: 5, y: 2 },
      { x: 8, y: 2 },
      { x: 10, y: 2 },
      { x: 8, y: 4 },
      { x: 5, y: 4 },
      { x: 11, y: 6 },
      { x: 13, y: 5 },
      { x: 10, y: 6 },
      { x: 14, y: 6 },
      { x: 12, y: 8 },
    ],
    bossSpawn: { x: 8, y: 2 },
  },

  ow3: {
    id: 'ow3',
    name: 'La plaine',
    image: 'map-ow3',
    layout: `
PFFPFPFFWPFPPFPP
PPPFPFFFPWWPPPFF
FPFFFPFPWWWPFPPP
PPPFFPPFWWWPWWPF
PPPPFPWPWRWPPWPP
PPPPMPPMMRRRRPWW
PPPPWPPPWRRPRRRP
PPPPPPTWPRRPPTRP
FFPHMFPWPRFPMPPW
FFFPWWPPPPPWPMMP
PFPPFFPPPPMWWWPP
FFPPPPPRRWPWWWPF
FPTFPPPRPMPWPWPF
PFPPHPPRRFRRRPPP
FPPHPPRRRRRTPFPW
FFFPPTPFPPPRPPWW
`.trim(),
    playerSpawns: [
      { x: 1, y: 12 },
      { x: 0, y: 13 },
      { x: 2, y: 13 },
      { x: 2, y: 11 },
      { x: 3, y: 11 },
    ],
    enemySpawns: [
      { x: 9, y: 5 },
      { x: 12, y: 5 },
      { x: 14, y: 6 },
      { x: 11, y: 4 },
      { x: 13, y: 7 },
      { x: 6, y: 7 },
      { x: 10, y: 7 },
      { x: 9, y: 8 },
      { x: 12, y: 9 },
      { x: 14, y: 3 },
    ],
    bossSpawn: { x: 13, y: 7 },
  },

  ow11: {
    id: 'ow11',
    name: 'Les remparts',
    image: 'map-ow11',
    layout: `
FPPWWWPPWFWMMMM
PPPWWWPTWPMMMMM
RRRWTWPPPPPMMMM
PTRPPRRPPFPMMPM
WPPFPPPTPWWPFPP
PWWPPWWPPPPPPPF
PPPWWWPFPPPWWWP
PPPPFFPPPPPWWWP
PPPPPPPPPPPWRWP
PPPWWWPPPPPPPPF
PPPWWWPPPPHPPFP
FPPWRWPPFPPPPPM
PHFPPPPPPPPPMMM
PPPPPPPPFPMMPMM
PPPPPFPMMMMPMPM
`.trim(),
    playerSpawns: [
      { x: 0, y: 13 },
      { x: 1, y: 13 },
      { x: 2, y: 13 },
      { x: 1, y: 14 },
      { x: 3, y: 13 },
    ],
    enemySpawns: [
      { x: 6, y: 3 },
      { x: 8, y: 3 },
      { x: 9, y: 5 },
      { x: 12, y: 5 },
      { x: 10, y: 6 },
      { x: 7, y: 7 },
      { x: 9, y: 8 },
      { x: 12, y: 9 },
      { x: 13, y: 4 },
      { x: 6, y: 1 },
    ],
    bossSpawn: { x: 6, y: 3 },
  },

  castle5: {
    id: 'castle5',
    name: 'La salle du trône',
    image: 'map-castle5',
    layout: `
PWPPPPPPPPPPWWWWWWW
PWWPWWWPPPPPWWWWWWW
PWWPWWWPWPWPWWPPPWW
PPPPPPWPPPPPWPPTPPW
PPPPPPWPPPPPWPPPPPW
PPWWWWWPPWPPWWPPPWW
WPWPPPWPPPPWWWPPPWW
PPWPPPWPPWWWWWPPPWW
PPWPPPWPPWWWPPPPPPP
WWWXWWWPPWWWPPPPPPP
WPPPWPPPPPPPWPPPWPP
WPPPWPWPPPPPPPPPPPP
WPPPXPPPPWPPPPWPPPW
`.trim(),
    playerSpawns: [
      { x: 1, y: 11 },
      { x: 1, y: 10 },
      { x: 2, y: 10 },
      { x: 3, y: 10 },
      { x: 2, y: 11 },
    ],
    enemySpawns: [
      { x: 8, y: 4 },
      { x: 10, y: 5 },
      { x: 7, y: 7 },
      { x: 11, y: 3 },
      { x: 15, y: 5 },
      { x: 9, y: 2 },
      { x: 7, y: 9 },
      { x: 13, y: 4 },
      { x: 8, y: 8 },
      { x: 17, y: 4 },
    ],
    bossSpawn: { x: 15, y: 3 }, // le trône (bonus défensif, comme dans FE)
  },
};

/** Cartes utilisées pour les nœuds combat/élite ; le boss a la sienne. */
export const BATTLE_MAP_IDS = ['ow12', 'town5', 'ow20', 'ow3', 'ow11'];
export const BOSS_MAP_ID = 'castle5';

export function mapById(id: string): MapDef {
  const m = id === SANDBOX_MAP.id ? SANDBOX_MAP : MAPS[id];
  if (!m) throw new Error(`Carte inconnue : ${id}`);
  return m;
}

export function createMap(def: MapDef): GameMap {
  const rows = def.layout.split('\n');
  const tiles = rows.map((row) => [...row].map((c) => CHAR_TO_TERRAIN[c] ?? 'plain'));
  return { width: tiles[0].length, height: tiles.length, tiles };
}

/**
 * Garantit qu'aucune unité ne démarre sur un mur, hors carte ou sur la case d'une autre :
 * une unité mal placée est déplacée vers la case libre franchissable la plus proche.
 */
export function fixSpawns(map: GameMap, units: Unit[]): void {
  const taken = new Set<string>();
  const usable = (u: Unit, x: number, y: number): boolean =>
    inBounds(map, x, y) && moveCostFor(terrainAt(map, x, y), u.klass.moveType) !== Infinity && !taken.has(`${x},${y}`);
  for (const u of units) {
    if (!usable(u, u.x, u.y)) {
      const seen = new Set([`${u.x},${u.y}`]);
      const queue = [{ x: u.x, y: u.y }];
      let found: { x: number; y: number } | undefined;
      while (queue.length > 0 && !found) {
        const c = queue.shift()!;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = c.x + dx;
          const ny = c.y + dy;
          const key = `${nx},${ny}`;
          if (seen.has(key) || nx < -1 || ny < -1 || nx > map.width || ny > map.height) continue;
          seen.add(key);
          if (usable(u, nx, ny)) {
            found = { x: nx, y: ny };
            break;
          }
          queue.push({ x: nx, y: ny });
        }
      }
      if (found) {
        u.x = found.x;
        u.y = found.y;
      }
    }
    taken.add(`${u.x},${u.y}`);
  }
}

export function randomBattleMapId(): string {
  return BATTLE_MAP_IDS[Math.floor(Math.random() * BATTLE_MAP_IDS.length)];
}
