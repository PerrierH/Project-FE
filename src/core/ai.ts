import type { Unit } from './types';
import type { GameMap } from './grid';
import { manhattan, movementRange } from './grid';
import { forecast } from './combat';

export interface AiDecision {
  moveTo: { x: number; y: number };
  target: Unit | null;
}

/**
 * IA simple de type FE :
 * 1. Si une cible est attaquable depuis une case atteignable → y aller et attaquer
 *    (choisit la cible avec le meilleur ratio dégâts attendus / risque).
 * 2. Sinon, avancer vers l'unité joueuse la plus proche.
 */
export function decideAction(map: GameMap, unit: Unit, units: Unit[]): AiDecision {
  const players = units.filter((u) => u.team === 'player' && u.currentHp > 0);
  if (players.length === 0) return { moveTo: { x: unit.x, y: unit.y }, target: null };

  const range = movementRange(map, unit, units);
  range.set(`${unit.x},${unit.y}`, 0); // rester sur place est permis

  let best: { score: number; moveTo: { x: number; y: number }; target: Unit } | null = null;

  for (const key of range.keys()) {
    const [x, y] = key.split(',').map(Number);
    for (const target of players) {
      const dist = manhattan({ x, y }, target);
      if (dist < unit.weapon.minRange || dist > unit.weapon.maxRange) continue;

      // Simule la position pour la prévision.
      const ox = unit.x;
      const oy = unit.y;
      unit.x = x;
      unit.y = y;
      const f = forecast(map, unit, target);
      const counter = f.canCounter ? forecast(map, target, unit) : null;
      unit.x = ox;
      unit.y = oy;

      const expected = (f.damage * f.hit) / 100 * (f.doubles ? 2 : 1);
      const risk = counter ? (counter.damage * counter.hit) / 100 : 0;
      const killBonus = expected >= target.currentHp ? 50 : 0;
      const score = expected - risk * 0.5 + killBonus;

      if (best === null || score > best.score) {
        best = { score, moveTo: { x, y }, target };
      }
    }
  }

  if (best) return { moveTo: best.moveTo, target: best.target };

  // Pas de cible : avance vers le joueur le plus proche.
  const nearest = players.reduce((a, b) => (manhattan(unit, a) <= manhattan(unit, b) ? a : b));
  let bestTile = { x: unit.x, y: unit.y };
  let bestDist = manhattan(unit, nearest);
  for (const key of range.keys()) {
    const [x, y] = key.split(',').map(Number);
    const d = manhattan({ x, y }, nearest);
    if (d < bestDist) {
      bestDist = d;
      bestTile = { x, y };
    }
  }
  return { moveTo: bestTile, target: null };
}
