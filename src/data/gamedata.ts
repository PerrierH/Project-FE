import type { Stats, UnitClass, Weapon } from '../core/types';

const g = (hp: number, str: number, skl: number, spd: number, def: number, lck: number): Stats => ({
  hp,
  str,
  skl,
  spd,
  def,
  lck,
});

export const CLASSES: Record<string, UnitClass> = {
  lord: { name: 'Lord', move: 5, color: 0x4da6ff, glyph: 'L', sprite: 'lord', frameH: 16, growths: g(80, 45, 45, 45, 30, 45) },
  cavalier: { name: 'Cavalier', move: 7, moveType: 'mounted', color: 0xffa64d, glyph: 'C', sprite: 'cavalier', frameH: 32, growths: g(75, 40, 40, 40, 35, 30) },
  fighter: { name: 'Fighter', move: 5, color: 0xff6666, glyph: 'F', sprite: 'fighter', frameH: 16, growths: g(90, 50, 30, 30, 25, 25) },
  archer: { name: 'Archer', move: 5, color: 0x66dd99, glyph: 'A', sprite: 'archer', frameH: 16, growths: g(70, 40, 50, 45, 20, 35) },
  myrmidon: { name: 'Myrmidon', move: 6, color: 0xcc88ff, glyph: 'M', sprite: 'myrmidon', frameH: 16, growths: g(70, 35, 50, 60, 15, 40) },
  soldier: { name: 'Soldier', move: 5, color: 0xdddddd, glyph: 'S', sprite: 'soldier', frameH: 16, growths: g(80, 40, 35, 30, 40, 20) },
  brigand: { name: 'Brigand', move: 5, moveType: 'brigand', color: 0xbb5544, glyph: 'B', sprite: 'brigand', frameH: 16, growths: g(85, 50, 30, 35, 20, 20) },
  mage: { name: 'Mage', move: 5, resBonus: 5, color: 0xdd66aa, glyph: 'M', sprite: 'mage', frameH: 16, growths: g(60, 50, 45, 45, 15, 40) },
  cleric: { name: 'Clerc', move: 5, resBonus: 5, color: 0xffffff, glyph: 'C', sprite: 'cleric', frameH: 16, growths: g(60, 30, 40, 45, 15, 50) },
  // Classes réservées aux ennemis.
  thief: { name: 'Voleur', move: 6, moveType: 'brigand', color: 0x99aa66, glyph: 'T', sprite: 'thief', frameH: 16, growths: g(65, 30, 45, 65, 15, 40) },
  hero: { name: 'Héros', move: 5, color: 0x88aacc, glyph: 'H', sprite: 'hero', frameH: 16, growths: g(80, 45, 50, 40, 35, 30) },
  wyvern: { name: 'Cavalier wyverne', move: 7, moveType: 'flying', color: 0x77aa55, glyph: 'W', sprite: 'wyvern', frameH: 32, growths: g(80, 50, 40, 40, 40, 25) },
  // Classes promues (Sceau de maître), marquées d'une étoile en jeu.
  greatLord: { name: 'Great Lord', move: 6, moveType: 'mounted', color: 0x4da6ff, glyph: 'L', sprite: 'greatlord', frameH: 32, promoted: true, growths: g(85, 50, 50, 50, 35, 50) },
  paladin: { name: 'Paladin', move: 8, moveType: 'mounted', color: 0xffa64d, glyph: 'P', sprite: 'paladin', frameH: 32, promoted: true, growths: g(80, 45, 45, 45, 40, 35) },
  warrior: { name: 'Warrior', move: 5, color: 0xff6666, glyph: 'W', sprite: 'warrior', frameH: 32, promoted: true, growths: g(95, 55, 35, 35, 30, 30) },
  sniper: { name: 'Sniper', move: 6, color: 0x66dd99, glyph: 'S', sprite: 'sniper', frameH: 16, promoted: true, growths: g(75, 45, 55, 50, 25, 40) },
  swordmaster: { name: 'Swordmaster', move: 7, color: 0xcc88ff, glyph: 'S', sprite: 'swordmaster', frameH: 16, promoted: true, growths: g(75, 40, 55, 65, 20, 45) },
  general: { name: 'General', move: 5, moveType: 'armor', color: 0xdddddd, glyph: 'G', sprite: 'general', frameH: 32, promoted: true, growths: g(85, 45, 40, 30, 45, 25) },
  berserker: { name: 'Berserker', move: 6, moveType: 'brigand', color: 0xbb5544, glyph: 'B', sprite: 'berserker', frameH: 32, promoted: true, growths: g(90, 55, 35, 40, 25, 25) },
  sage: { name: 'Sage', move: 6, resBonus: 7, color: 0xdd66aa, glyph: 'S', sprite: 'sage', frameH: 16, promoted: true, growths: g(70, 55, 50, 50, 20, 40) },
  bishop: { name: 'Évêque', move: 6, resBonus: 7, color: 0xffffff, glyph: 'B', sprite: 'bishop', frameH: 16, promoted: true, growths: g(70, 40, 45, 45, 20, 50) },
};

/** Niveau minimal pour utiliser un Sceau de maître. */
export const PROMOTION_LEVEL = 10;

export interface PromotionDef {
  to: keyof typeof CLASSES;
  /** Bonus de stats immédiat à la promotion. */
  bonus: Stats;
}

export const PROMOTIONS: Record<string, PromotionDef> = {
  lord: { to: 'greatLord', bonus: g(3, 2, 2, 2, 2, 2) },
  cavalier: { to: 'paladin', bonus: g(3, 2, 2, 1, 3, 1) },
  fighter: { to: 'warrior', bonus: g(4, 3, 2, 1, 1, 1) },
  archer: { to: 'sniper', bonus: g(2, 1, 3, 2, 1, 1) },
  myrmidon: { to: 'swordmaster', bonus: g(2, 1, 2, 4, 1, 1) },
  soldier: { to: 'general', bonus: g(4, 2, 1, 0, 5, 1) },
  brigand: { to: 'berserker', bonus: g(5, 4, 1, 2, 0, 0) },
  mage: { to: 'sage', bonus: g(3, 3, 2, 2, 1, 1) },
  cleric: { to: 'bishop', bonus: g(3, 2, 2, 2, 1, 2) },
};

export const WEAPONS: Record<string, Weapon> = {
  ironSword: { name: 'Épée de fer', type: 'sword', might: 5, hit: 90, crit: 0, minRange: 1, maxRange: 1 },
  ironLance: { name: 'Lance de fer', type: 'lance', might: 7, hit: 80, crit: 0, minRange: 1, maxRange: 1 },
  ironAxe: { name: 'Hache de fer', type: 'axe', might: 8, hit: 70, crit: 0, minRange: 1, maxRange: 1 },
  ironBow: { name: 'Arc de fer', type: 'bow', might: 6, hit: 85, crit: 0, minRange: 2, maxRange: 2 },
  killingEdge: { name: 'Lame tueuse', type: 'sword', might: 9, hit: 75, crit: 30, minRange: 1, maxRange: 1 },
  steelSword: { name: 'Épée d\'acier', type: 'sword', might: 8, hit: 85, crit: 0, minRange: 1, maxRange: 1 },
  steelLance: { name: 'Lance d\'acier', type: 'lance', might: 10, hit: 75, crit: 0, minRange: 1, maxRange: 1 },
  steelAxe: { name: 'Hache d\'acier', type: 'axe', might: 11, hit: 65, crit: 0, minRange: 1, maxRange: 1 },
  steelBow: { name: 'Arc d\'acier', type: 'bow', might: 9, hit: 80, crit: 0, minRange: 2, maxRange: 2 },
  silverEdge: { name: 'Lame d\'argent', type: 'sword', might: 12, hit: 80, crit: 30, minRange: 1, maxRange: 1 },
  // Tomes : portée 1-2, la Résistance remplace la Défense. Le bâton soigne un allié adjacent.
  fire: { name: 'Feu', type: 'fire', might: 5, hit: 85, crit: 0, minRange: 1, maxRange: 2 },
  thunder: { name: 'Foudre', type: 'thunder', might: 6, hit: 80, crit: 5, minRange: 1, maxRange: 2 },
  wind: { name: 'Vent', type: 'wind', might: 4, hit: 95, crit: 0, minRange: 1, maxRange: 2 },
  elfire: { name: 'Elfeu', type: 'fire', might: 9, hit: 80, crit: 0, minRange: 1, maxRange: 2 },
  elthunder: { name: 'Elfoudre', type: 'thunder', might: 10, hit: 75, crit: 5, minRange: 1, maxRange: 2 },
  elwind: { name: 'Elvent', type: 'wind', might: 8, hit: 90, crit: 0, minRange: 1, maxRange: 2 },
  heal: { name: 'Soin', type: 'staff', might: 10, hit: 100, crit: 0, minRange: 1, maxRange: 1 },
  mend: { name: 'Soin+', type: 'staff', might: 16, hit: 100, crit: 0, minRange: 1, maxRange: 1 },
};

/** Arme remplacée à la promotion. */
export const WEAPON_UPGRADES: Record<string, string> = {
  ironSword: 'steelSword',
  ironLance: 'steelLance',
  ironAxe: 'steelAxe',
  ironBow: 'steelBow',
  killingEdge: 'silverEdge',
  fire: 'elfire',
  thunder: 'elthunder',
  wind: 'elwind',
  heal: 'mend',
};
