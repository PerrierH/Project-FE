import type { CombatForecast, Unit, WeaponType } from './types';
import type { GameMap } from './grid';
import { manhattan, terrainAt } from './grid';

/**
 * Triangle des armes : épée > hache > lance > épée. Les arcs sont neutres.
 * Retourne +1/0/-1 pour avantage/neutre/désavantage.
 */
export function weaponTriangle(attacker: WeaponType, defender: WeaponType): number {
  const beats: Partial<Record<WeaponType, WeaponType>> = {
    sword: 'axe',
    axe: 'lance',
    lance: 'sword',
  };
  if (beats[attacker] === defender) return 1;
  if (beats[defender] === attacker) return -1;
  return 0;
}

const TRIANGLE_DMG = 1;
const TRIANGLE_HIT = 15;
const DOUBLE_THRESHOLD = 4;

/** Les arcs sont efficaces contre les unités volantes : puissance de l'arme triplée. */
export function isEffective(attacker: Unit, defender: Unit): boolean {
  return attacker.weapon.type === 'bow' && defender.klass.moveType === 'flying';
}

function attackMight(attacker: Unit, defender: Unit): number {
  return attacker.weapon.might * (isEffective(attacker, defender) ? 3 : 1);
}

export function canCounterAttack(defender: Unit, attacker: Unit): boolean {
  const dist = manhattan(defender, attacker);
  return dist >= defender.weapon.minRange && dist <= defender.weapon.maxRange;
}

/** Prévision de combat (formules GBA simplifiées). */
export function forecast(map: GameMap, attacker: Unit, defender: Unit): CombatForecast {
  const tri = weaponTriangle(attacker.weapon.type, defender.weapon.type);
  const defTerrain = terrainAt(map, defender.x, defender.y);

  const atkPower = attacker.stats.str + attackMight(attacker, defender) + tri * TRIANGLE_DMG;
  const damage = Math.max(0, atkPower - (defender.stats.def + defTerrain.defBonus));

  const hitRate = attacker.weapon.hit + attacker.stats.skl * 2 + attacker.stats.lck;
  const avoid = defender.stats.spd * 2 + defender.stats.lck + defTerrain.avoidBonus;
  const hit = clamp(hitRate - avoid + tri * TRIANGLE_HIT, 0, 100);

  const crit = clamp(attacker.weapon.crit + Math.floor(attacker.stats.skl / 2) - defender.stats.lck, 0, 100);

  return {
    damage,
    hit,
    crit,
    doubles: attacker.stats.spd >= defender.stats.spd + DOUBLE_THRESHOLD,
    canCounter: canCounterAttack(defender, attacker),
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export interface CombatStrike {
  attacker: Unit;
  defender: Unit;
  damage: number;
  hit: boolean;
  crit: boolean;
  lethal: boolean;
}

/**
 * Résout un round de combat complet : attaque, contre-attaque, doubles.
 * Mute les currentHp et renvoie la séquence des coups pour l'affichage.
 */
export function resolveCombat(map: GameMap, attacker: Unit, defender: Unit): CombatStrike[] {
  const strikes: CombatStrike[] = [];
  const atkForecast = forecast(map, attacker, defender);
  const defForecast = forecast(map, defender, attacker);

  const sequence: Array<[Unit, Unit, CombatForecast]> = [[attacker, defender, atkForecast]];
  if (atkForecast.canCounter) sequence.push([defender, attacker, defForecast]);
  if (atkForecast.doubles) sequence.push([attacker, defender, atkForecast]);
  else if (atkForecast.canCounter && defForecast.doubles) sequence.push([defender, attacker, defForecast]);

  for (const [striker, target, f] of sequence) {
    if (striker.currentHp <= 0 || target.currentHp <= 0) break;
    const hit = Math.random() * 100 < f.hit;
    const crit = hit && Math.random() * 100 < f.crit;
    const damage = hit ? (crit ? f.damage * 3 : f.damage) : 0;
    target.currentHp = Math.max(0, target.currentHp - damage);
    strikes.push({ attacker: striker, defender: target, damage, hit, crit, lethal: target.currentHp <= 0 });
  }
  return strikes;
}
