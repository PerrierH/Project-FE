import type { CombatForecast, Unit, Weapon, WeaponType } from './types';
import type { GameMap } from './grid';
import { manhattan, terrainAt } from './grid';

/**
 * Triangle physique : épée > hache > lance > épée. Triangle magique : feu > vent > foudre > feu.
 * Arcs, bâtons et magie vs physique sont neutres. Retourne +1/0/-1 pour avantage/neutre/désavantage.
 */
export function weaponTriangle(attacker: WeaponType, defender: WeaponType): number {
  const beats: Partial<Record<WeaponType, WeaponType>> = {
    sword: 'axe',
    axe: 'lance',
    lance: 'sword',
    fire: 'wind',
    wind: 'thunder',
    thunder: 'fire',
  };
  if (beats[attacker] === defender) return 1;
  if (beats[defender] === attacker) return -1;
  return 0;
}

const TRIANGLE_DMG = 1;
const TRIANGLE_HIT = 15;
const DOUBLE_THRESHOLD = 4;

export function isMagic(weapon: Weapon): boolean {
  return weapon.type === 'fire' || weapon.type === 'thunder' || weapon.type === 'wind';
}

/** Résistance magique d'une unité (dérivée de la Défense et de sa classe). */
export function resistance(unit: Pick<Unit, 'klass' | 'stats'>): number {
  return Math.floor(unit.stats.def / 2) + (unit.klass.resBonus ?? 0);
}

/** Efficacité selon le type de cible : puissance de l'arme triplée. */
export function isEffective(attacker: Unit, defender: Unit): boolean {
  switch (attacker.weapon.type) {
    case 'bow': return defender.klass.moveType === 'flying';
    case 'lance': return defender.klass.moveType === 'mounted';
    case 'axe': return defender.klass.moveType === 'armor';
    default: return false;
  }
}

function attackMight(attacker: Unit, defender: Unit): number {
  return attacker.weapon.might * (isEffective(attacker, defender) ? 3 : 1);
}

/** PV rendus par un bâton de soin. */
export function healAmount(healer: Unit): number {
  return healer.weapon.might + Math.floor(healer.stats.str / 2);
}

export function canCounterAttack(defender: Unit, attacker: Unit): boolean {
  if (defender.weapon.type === 'staff') return false;
  const dist = manhattan(defender, attacker);
  return dist >= defender.weapon.minRange && dist <= defender.weapon.maxRange;
}

/** Prévision de combat (formules GBA simplifiées). */
export function forecast(map: GameMap, attacker: Unit, defender: Unit): CombatForecast {
  const tri = weaponTriangle(attacker.weapon.type, defender.weapon.type);
  const defTerrain = terrainAt(map, defender.x, defender.y);

  const atkPower = attacker.stats.str + attackMight(attacker, defender) + tri * TRIANGLE_DMG;
  // La magie ignore la Défense (et le terrain) : elle est réduite par la Résistance.
  const mitigation = isMagic(attacker.weapon) ? resistance(defender) : defender.stats.def + defTerrain.defBonus;
  const damage = Math.max(0, atkPower - mitigation);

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
