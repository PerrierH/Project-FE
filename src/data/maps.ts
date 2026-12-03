import type { GameMap } from '../core/grid';
import type { TerrainType } from '../core/types';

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
  layout: string;
  playerSpawns: Array<{ x: number; y: number }>;
  enemySpawns: Array<{ x: number; y: number }>;
  bossSpawn: { x: number; y: number };
}

const CHAR_TO_TERRAIN: Record<string, TerrainType> = {
  P: 'plain',
  F: 'forest',
  M: 'mountain',
  T: 'fort',
  W: 'wall',
  H: 'house',
  R: 'road',
  B: 'bridge',
  '~': 'water',
};

export const MAPS: Record<string, MapDef> = {
  ow12: {
    id: 'ow12',
    name: 'La rivière',
    image: 'map-ow12',
    layout: `
FPMMPPPPPWWWPFF
FMMFPHPPPWWWPPP
PPPPPPFFPWRRRR~
FWWWWPRPPRRRR~~
FWWWWRRPPPPPP~~
PPFRPPRPPP~~~~~
PFFP~~BB~~~~~~~
P~~~~PPRPPPPPP~
~~PPPPPRPPWWWP~
PFFPHPRPFPWWWPP
PPFPPRRPHPWWWPP
PPPPHRPPRPPRRPP
PPFFPPPRRPRRPFF
`.trim(),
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
PPPWWPWPPWWWWPP
PPWWWPWPPWWWWPP
PPWWWPPPPPPPPPP
PPPPPPPFFPPFFPP
PPPWWWPFFPFFFPW
WWWWWWPPPPFFPWW
WWWWPPPPPPPPPPW
PPFPPPWWWWPPPPP
PPPPPPWWWWPPFPP
PWWWPPPPPPPPFPP
PWWWPPPPPPFFPPW
PPPPWWPPPPPFPPW
PPPPPPWPPPPPFPW
`.trim(),
    playerSpawns: [
      { x: 0, y: 12 },
      { x: 1, y: 12 },
      { x: 0, y: 11 },
      { x: 1, y: 11 },
      { x: 2, y: 11 },
    ],
    enemySpawns: [
      { x: 7, y: 0 },
      { x: 8, y: 2 },
      { x: 13, y: 1 },
      { x: 5, y: 2 },
      { x: 9, y: 2 },
      { x: 13, y: 6 },
      { x: 10, y: 6 },
      { x: 5, y: 6 },
      { x: 11, y: 8 },
      { x: 13, y: 3 },
    ],
    bossSpawn: { x: 8, y: 2 },
  },

  ow20: {
    id: 'ow20',
    name: 'Le lac',
    image: 'map-ow20',
    layout: `
PPPPPPPPPPPPPMMM
PWWWPFFFPFPHPFPP
PWWWPPPPPPPPWWWP
PWWWPPPPPFPPWWWP
PPPPPPPPPPHPWWWP
HPFPPP~~~PPPPPPP
PPPHPP~~~PPPPFPP
PPPPHP~~~~PPFFPH
PPPP~~~~~~~~PFPP
PPP~~~~~~~~~PMMP
PPP~~~~~~~~~~PPP
FPP~~~~~~~~~~PFP
`.trim(),
    playerSpawns: [
      { x: 0, y: 9 },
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
PFFPFPFFMPFPPFPP
PPPFPFFFPMMPPPFF
FPFFFPFPWWWPFPPP
PPPFFPPFWWWPMMPF
PPPPFPMPPRPPPMPP
PPPPMPPMMRRRRPMM
PPPPMPPPMRRPRRRP
PPPPPPTMPRRPPTRP
FFPHMFPMPRFPMPPM
FFFPMMPPPFPMPMMP
PFPPFFPPPPMPTTPP
FFPPPPPRRMPPWWPF
FPTFPPPRPMPPWWPF
PFPPHPPRRFRRRPPP
FPPHPPRRRRRTPFPM
FFFPPTPFPPPRPPMM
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
FPPWWWPPMFMMMMM
PPPWWWPTMPMMMMM
RRRWTWPPPPPMMMM
PTRPPRRPPFPMMPM
MPPFPPPTPMMPFPP
PMMPPMMPPPPPPPF
PPPMMMPFPPPWWWP
PPPPFFPPPMMWWWP
PPPPPPPPPPPWRWP
PPPWWWPPPPPPPPF
PPPWWWPPPPHPPFP
FPPWRWPPFPPPPPM
PHFPPPPPPPPPMMM
PPPPPPPPFPMMPMM
PPPPPFPPMMMPMPM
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
WPPWPPPPPPPWPPWPPPW
WPWPWPPPPPPWPPPPPPW
WWWWWWPPPPPWPPWPPPW
WPPPPWPPPPPPPPWTWPW
WPPPPWPPPPPPPPPPPPW
WPWWWWPPPPPPPPPPPPW
WPPPPWPPPPPPWWPWWPW
WPWPPWPPPPPPWPPPPWW
WPWWPWPPPPPPWWWWWWW
WPPPPPPPPPWWWWWWWWW
PPPPPPPPPPWWWWWWWWW
WWWWWPPPPPWWWWWWWWW
WWWWWPPPPPWWWWWWWWW
`.trim(),
    playerSpawns: [
      { x: 0, y: 10 },
      { x: 1, y: 10 },
      { x: 2, y: 10 },
      { x: 3, y: 10 },
      { x: 1, y: 9 },
    ],
    enemySpawns: [
      { x: 8, y: 4 },
      { x: 10, y: 5 },
      { x: 7, y: 7 },
      { x: 12, y: 4 },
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
  const m = MAPS[id];
  if (!m) throw new Error(`Carte inconnue : ${id}`);
  return m;
}

export function createMap(def: MapDef): GameMap {
  const rows = def.layout.split('\n');
  const tiles = rows.map((row) => [...row].map((c) => CHAR_TO_TERRAIN[c] ?? 'plain'));
  return { width: tiles[0].length, height: tiles.length, tiles };
}

export function randomBattleMapId(): string {
  return BATTLE_MAP_IDS[Math.floor(Math.random() * BATTLE_MAP_IDS.length)];
}
