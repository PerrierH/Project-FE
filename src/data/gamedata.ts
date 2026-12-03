import type { UnitClass, Weapon } from '../core/types';

export const CLASSES: Record<string, UnitClass> = {
  lord: { name: 'Lord', move: 5, color: 0x4da6ff, glyph: 'L', sprite: 'lord', frameH: 16 },
  cavalier: { name: 'Cavalier', move: 7, color: 0xffa64d, glyph: 'C', sprite: 'cavalier', frameH: 32 },
  fighter: { name: 'Fighter', move: 5, color: 0xff6666, glyph: 'F', sprite: 'fighter', frameH: 16 },
  archer: { name: 'Archer', move: 5, color: 0x66dd99, glyph: 'A', sprite: 'archer', frameH: 16 },
  myrmidon: { name: 'Myrmidon', move: 6, color: 0xcc88ff, glyph: 'M', sprite: 'myrmidon', frameH: 16 },
  soldier: { name: 'Soldier', move: 5, color: 0xdddddd, glyph: 'S', sprite: 'soldier', frameH: 16 },
  brigand: { name: 'Brigand', move: 5, color: 0xbb5544, glyph: 'B', sprite: 'brigand', frameH: 16 },
};

export const WEAPONS: Record<string, Weapon> = {
  ironSword: { name: 'Épée de fer', type: 'sword', might: 5, hit: 90, crit: 0, minRange: 1, maxRange: 1 },
  ironLance: { name: 'Lance de fer', type: 'lance', might: 7, hit: 80, crit: 0, minRange: 1, maxRange: 1 },
  ironAxe: { name: 'Hache de fer', type: 'axe', might: 8, hit: 70, crit: 0, minRange: 1, maxRange: 1 },
  ironBow: { name: 'Arc de fer', type: 'bow', might: 6, hit: 85, crit: 0, minRange: 2, maxRange: 2 },
  killingEdge: { name: 'Lame tueuse', type: 'sword', might: 9, hit: 75, crit: 30, minRange: 1, maxRange: 1 },
};
