import { forecast, isEffective, resolveCombat } from '../src/core/combat';
import type { GameMap } from '../src/core/grid';
import type { Unit, WeaponType } from '../src/core/types';
import { CLASSES, WEAPONS } from '../src/data/gamedata';

function equal(actual: unknown, expected: unknown, label: string): void {
  if (actual !== expected) throw new Error(`${label}: expected ${expected}, got ${actual}`);
}

function unit(weapon: WeaponType, klassKey: string): Unit {
  return {
    id: klassKey,
    name: klassKey,
    team: 'player',
    klass: CLASSES[klassKey],
    stats: { hp: 100, str: 8, skl: 0, spd: 0, def: 5, lck: 0 },
    level: 1,
    xp: 0,
    currentHp: 100,
    weapon: { ...WEAPONS.ironLance, type: weapon, might: 6, hit: 100, crit: 0 },
    items: [],
    x: 0,
    y: 0,
    hasActed: false,
    isLord: false,
  };
}

const map: GameMap = { width: 2, height: 1, tiles: [['plain', 'plain']] };
const effectiveCases: Array<[WeaponType, string]> = [
  ['lance', 'cavalier'],
  ['lance', 'paladin'],
  ['lance', 'greatLord'],
  ['axe', 'general'],
  ['bow', 'wyvern'],
];

for (const [weapon, klass] of effectiveCases) {
  const attacker = unit(weapon, 'soldier');
  const defender = unit(weapon, klass);
  defender.x = 1;
  equal(isEffective(attacker, defender), true, `${weapon} vs ${klass}`);
  equal(forecast(map, attacker, defender).damage, 21, `${weapon} effective might`);
}

for (const [weapon, klass] of [
  ['lance', 'wyvern'], ['lance', 'general'], ['lance', 'soldier'],
  ['axe', 'cavalier'], ['axe', 'soldier'], ['bow', 'cavalier'],
  ['sword', 'general'], ['fire', 'general'], ['staff', 'general'],
] satisfies Array<[WeaponType, string]>) {
  equal(isEffective(unit(weapon, 'soldier'), unit(weapon, klass)), false, `${weapon} vs ${klass}`);
}

// An enemy's effective axe counter keeps the weapon triangle's disadvantage.
const attacker = unit('sword', 'general');
const defender = unit('axe', 'fighter');
defender.team = 'enemy';
defender.x = 1;
const counter = forecast(map, defender, attacker);
equal(counter.damage, 20, 'effective counter with triangle disadvantage');
equal(counter.hit, 85, 'triangle accuracy unchanged');
// Guarantee hits without altering the production random source.
defender.weapon.hit = 200;
const strikes = resolveCombat(map, attacker, defender);
equal(strikes.length, 2, 'attack and counter');
equal(strikes[0].damage, 10, 'ordinary attack with triangle advantage');
equal(strikes[1].damage, 20, 'resolved effective counter');
equal(attacker.currentHp, 80, 'counter HP loss');
equal(defender.currentHp, 90, 'ordinary HP loss');

console.log('Combat effectiveness checks passed.');
