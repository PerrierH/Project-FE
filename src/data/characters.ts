import type { Stats } from '../core/types';
import { CLASSES, WEAPONS } from './gamedata';

/** Un personnage du casernement, sélectionnable avant la run. */
export interface Character {
  id: string;
  name: string;
  klassKey: keyof typeof CLASSES;
  weaponKey: keyof typeof WEAPONS;
  baseStats: Stats;
  blurb: string;
}

export const CHARACTERS: Character[] = [
  {
    id: 'alm',
    name: 'Alm',
    klassKey: 'lord',
    weaponKey: 'ironSword',
    baseStats: { hp: 20, str: 6, skl: 7, spd: 8, def: 5, lck: 7 },
    blurb: 'Équilibré et chanceux',
  },
  {
    id: 'rosa',
    name: 'Rosa',
    klassKey: 'cavalier',
    weaponKey: 'ironLance',
    baseStats: { hp: 22, str: 7, skl: 5, spd: 6, def: 7, lck: 3 },
    blurb: 'Mobile et solide',
  },
  {
    id: 'bruno',
    name: 'Bruno',
    klassKey: 'fighter',
    weaponKey: 'ironAxe',
    baseStats: { hp: 26, str: 9, skl: 4, spd: 4, def: 4, lck: 2 },
    blurb: 'Frappe fort, encaisse mal',
  },
  {
    id: 'lys',
    name: 'Lys',
    klassKey: 'archer',
    weaponKey: 'ironBow',
    baseStats: { hp: 18, str: 5, skl: 8, spd: 7, def: 3, lck: 5 },
    blurb: 'Attaque à distance sans riposte',
  },
  {
    id: 'kaito',
    name: 'Kaito',
    klassKey: 'myrmidon',
    weaponKey: 'killingEdge',
    baseStats: { hp: 19, str: 5, skl: 10, spd: 11, def: 3, lck: 4 },
    blurb: 'Rapide, critique souvent',
  },
  {
    id: 'edda',
    name: 'Edda',
    klassKey: 'soldier',
    weaponKey: 'ironLance',
    baseStats: { hp: 23, str: 6, skl: 5, spd: 5, def: 7, lck: 1 },
    blurb: 'Mur de lance fiable',
  },
  {
    id: 'gorm',
    name: 'Gorm',
    klassKey: 'brigand',
    weaponKey: 'ironAxe',
    baseStats: { hp: 25, str: 8, skl: 3, spd: 6, def: 3, lck: 1 },
    blurb: 'Brute épaisse repentie',
  },
  {
    id: 'perrin',
    name: 'Perrin',
    klassKey: 'cavalier',
    weaponKey: 'ironSword',
    baseStats: { hp: 20, str: 6, skl: 7, spd: 7, def: 5, lck: 4 },
    blurb: 'Cavalier fine lame',
  },
  {
    id: 'lilina',
    name: 'Lilina',
    klassKey: 'mage',
    weaponKey: 'fire',
    baseStats: { hp: 17, str: 6, skl: 6, spd: 7, def: 2, lck: 6 },
    blurb: 'Mage de feu, frappe à 2 cases',
  },
  {
    id: 'serra',
    name: 'Serra',
    klassKey: 'cleric',
    weaponKey: 'heal',
    baseStats: { hp: 18, str: 2, skl: 3, spd: 5, def: 2, lck: 7 },
    blurb: 'Soigne un allié adjacent',
  },
  {
    id: 'merlinus',
    name: 'Merlinus',
    klassKey: 'mage',
    weaponKey: 'thunder',
    baseStats: { hp: 21, str: 5, skl: 4, spd: 3, def: 3, lck: 3 },
    blurb: 'Marchand lent, foudre dure',
  },
  {
    id: 'roy',
    name: 'Roy',
    klassKey: 'lord',
    weaponKey: 'ironSword',
    baseStats: { hp: 21, str: 6, skl: 6, spd: 7, def: 6, lck: 6 },
    blurb: 'Jeune lord polyvalent',
  },
  {
    id: 'lyn',
    name: 'Lyn',
    klassKey: 'myrmidon',
    weaponKey: 'ironSword',
    baseStats: { hp: 18, str: 5, skl: 8, spd: 10, def: 3, lck: 5 },
    blurb: 'Lame vive, esquive tout',
  },
  {
    id: 'hector',
    name: 'Hector',
    klassKey: 'fighter',
    weaponKey: 'ironAxe',
    baseStats: { hp: 27, str: 9, skl: 4, spd: 4, def: 5, lck: 2 },
    blurb: 'Hache lourde, robuste',
  },
  {
    id: 'rebecca',
    name: 'Rebecca',
    klassKey: 'archer',
    weaponKey: 'ironBow',
    baseStats: { hp: 17, str: 5, skl: 8, spd: 8, def: 3, lck: 6 },
    blurb: 'Tireuse précise, anti-volants',
  },
];

export function characterById(id: string): Character {
  const c = CHARACTERS.find((ch) => ch.id === id);
  if (!c) throw new Error(`Personnage inconnu : ${id}`);
  return c;
}
