import type { MoveType, Terrain, TerrainType, Unit } from './types';

export const TERRAIN: Record<TerrainType, Terrain> = {
  plain: { type: 'plain', name: 'Plaine', moveCost: 1, avoidBonus: 0, defBonus: 0, color: 0x7ec850 },
  forest: { type: 'forest', name: 'Forêt', moveCost: 2, avoidBonus: 20, defBonus: 1, color: 0x3d8b3d },
  mountain: { type: 'mountain', name: 'Montagne', moveCost: 3, avoidBonus: 30, defBonus: 2, color: 0x9c8a6e },
  fort: { type: 'fort', name: 'Fort', moveCost: 2, avoidBonus: 20, defBonus: 2, color: 0x8888aa },
  wall: { type: 'wall', name: 'Mur', moveCost: Infinity, avoidBonus: 0, defBonus: 0, color: 0x44444f },
  water: { type: 'water', name: 'Eau', moveCost: Infinity, avoidBonus: 0, defBonus: 0, color: 0x3366cc },
  road: { type: 'road', name: 'Route', moveCost: 1, avoidBonus: 0, defBonus: 0, color: 0xd8c878 },
  bridge: { type: 'bridge', name: 'Pont', moveCost: 1, avoidBonus: 0, defBonus: 0, color: 0xb09050 },
  house: { type: 'house', name: 'Maison', moveCost: Infinity, avoidBonus: 0, defBonus: 0, color: 0xa06040 },
  cracked: { type: 'cracked', name: 'Mur fissuré (à briser)', moveCost: Infinity, avoidBonus: 0, defBonus: 0, color: 0xb0743c },
};

export interface GameMap {
  width: number;
  height: number;
  tiles: TerrainType[][]; // [y][x]
}

export function terrainAt(map: GameMap, x: number, y: number): Terrain {
  return TERRAIN[map.tiles[y][x]];
}

/** Coût d'entrée d'un terrain selon le type de déplacement (Infinity = infranchissable). */
export function moveCostFor(terrain: Terrain, moveType: MoveType = 'foot'): number {
  const t = terrain.type;
  if (t === 'wall' || t === 'house' || t === 'cracked') return Infinity;
  switch (moveType) {
    case 'flying':
      return 1;
    case 'mounted':
    case 'armor':
      if (t === 'mountain' || t === 'water') return Infinity;
      return t === 'forest' ? 3 : terrain.moveCost;
    case 'brigand':
      return t === 'mountain' ? 2 : terrain.moveCost;
    default:
      return terrain.moveCost;
  }
}

export function inBounds(map: GameMap, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < map.width && y < map.height;
}

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** Champ de déplacement Dijkstra : coûts + parents pour reconstruire les chemins. */
export interface MoveField {
  /** Coût pour atteindre chaque case (inclut les cases traversables mais occupées par un allié). */
  costs: Map<string, number>;
  /** Case précédente sur le chemin optimal, pour chaque case atteinte. */
  parents: Map<string, string>;
  /** Cases où l'unité peut réellement terminer son déplacement. */
  stoppable: Set<string>;
}

/**
 * Dijkstra : toutes les cases atteignables avec le mouvement de l'unité.
 * On ne traverse pas les ennemis ; on peut traverser les alliés mais pas s'y arrêter.
 */
export function movementField(map: GameMap, unit: Unit, units: Unit[]): MoveField {
  const costs = new Map<string, number>();
  const parents = new Map<string, string>();
  const occupied = new Map<string, Unit>();
  for (const u of units) {
    if (u.currentHp > 0 && u !== unit) occupied.set(`${u.x},${u.y}`, u);
  }

  const frontier: Array<{ x: number; y: number; cost: number }> = [{ x: unit.x, y: unit.y, cost: 0 }];
  costs.set(`${unit.x},${unit.y}`, 0);

  while (frontier.length > 0) {
    frontier.sort((a, b) => a.cost - b.cost);
    const current = frontier.shift()!;
    const currentKey = `${current.x},${current.y}`;
    if (current.cost > (costs.get(currentKey) ?? Infinity)) continue; // entrée obsolète
    for (const [dx, dy] of DIRS) {
      const nx = current.x + dx;
      const ny = current.y + dy;
      if (!inBounds(map, nx, ny)) continue;
      const blocker = occupied.get(`${nx},${ny}`);
      if (blocker && blocker.team !== unit.team) continue;
      const stepCost = moveCostFor(terrainAt(map, nx, ny), unit.klass.moveType);
      const newCost = current.cost + stepCost;
      if (newCost > unit.klass.move) continue;
      const key = `${nx},${ny}`;
      if (newCost < (costs.get(key) ?? Infinity)) {
        costs.set(key, newCost);
        parents.set(key, currentKey);
        frontier.push({ x: nx, y: ny, cost: newCost });
      }
    }
  }

  // On ne peut pas terminer son déplacement sur une case occupée (même alliée).
  const stoppable = new Set<string>();
  for (const key of costs.keys()) {
    if (!occupied.has(key)) stoppable.add(key);
  }
  return { costs, parents, stoppable };
}

/** Cases où l'unité peut terminer son déplacement, avec leur coût. */
export function movementRange(map: GameMap, unit: Unit, units: Unit[]): Map<string, number> {
  const field = movementField(map, unit, units);
  const result = new Map<string, number>();
  for (const key of field.stoppable) result.set(key, field.costs.get(key)!);
  return result;
}

/** Cases attaquables depuis l'ensemble des cases de déplacement (portée de l'arme). */
export function attackRange(
  map: GameMap,
  unit: Unit,
  moveTiles: Iterable<string>,
): Set<string> {
  const result = new Set<string>();
  const { minRange, maxRange } = unit.weapon;
  for (const key of moveTiles) {
    const [x, y] = key.split(',').map(Number);
    for (let dx = -maxRange; dx <= maxRange; dx++) {
      for (let dy = -maxRange; dy <= maxRange; dy++) {
        const dist = Math.abs(dx) + Math.abs(dy);
        if (dist < minRange || dist > maxRange) continue;
        const tx = x + dx;
        const ty = y + dy;
        if (inBounds(map, tx, ty)) result.add(`${tx},${ty}`);
      }
    }
  }
  return result;
}

export function manhattan(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/** Chemin optimal vers une case atteignable, reconstruit via les parents Dijkstra. */
export function pathTo(
  map: GameMap,
  unit: Unit,
  units: Unit[],
  targetX: number,
  targetY: number,
): Array<{ x: number; y: number }> {
  const origin = { x: unit.x, y: unit.y };
  if (targetX === origin.x && targetY === origin.y) return [origin];

  const field = movementField(map, unit, units);
  const targetKey = `${targetX},${targetY}`;
  if (!field.costs.has(targetKey)) return [];

  const path: Array<{ x: number; y: number }> = [];
  let key: string | undefined = targetKey;
  while (key !== undefined) {
    const [x, y] = key.split(',').map(Number);
    path.unshift({ x, y });
    if (x === origin.x && y === origin.y) break;
    key = field.parents.get(key);
  }
  return path;
}
