import assert from 'node:assert/strict';
import { createMap, fixSpawns, mapById } from '../src/data/maps';
import { SANDBOX_MAP, sandboxEnemies } from '../src/data/sandboxMap';
import { generateBattleMap } from '../src/data/generatedMap';
import { moveCostFor, movementRange, terrainAt } from '../src/core/grid';
import { KEYS, storage, useStorage } from '../src/save/storage';
import type { SaveStorage } from '../src/save/storage';
import { loadRun, rosterToUnits, saveProfile } from '../src/run/run';
import { endSandbox, isSandbox, resetSandbox, startSandbox } from '../src/run/sandbox';

const real: SaveStorage = {
  load: <T>(key: string) => key === KEYS.run ? { original: true } as T : { runsPlayed: 4 } as T,
  save: () => { throw new Error('La sandbox a modifié la progression normale.'); },
  remove: () => { throw new Error('La sandbox a supprimé la progression normale.'); },
};
useStorage(real);
startSandbox();
assert.equal(isSandbox(), true);
const run = loadRun();
assert.ok(run);
assert.equal(run.roster.length, 5);
assert.ok(run.roster.some((r) => r.currentHp < r.stats.hp));
saveProfile({ runsPlayed: 99, runsWon: 0, battlesWon: 99 });
assert.deepEqual(real.load(KEYS.run), { original: true });

const map = createMap(mapById('sandbox'));
assert.ok(map.tiles.every((row) => row.length === map.width));
assert.deepEqual(new Set(map.tiles.flat()), new Set(['plain', 'forest', 'mountain', 'fort', 'water', 'bridge', 'cracked', 'wall', 'house', 'road']));
const units = [...rosterToUnits(run, SANDBOX_MAP.playerSpawns), ...sandboxEnemies()];
const positions = units.map((unit) => `${unit.x},${unit.y}`);
fixSpawns(map, units);
assert.deepEqual(units.map((unit) => `${unit.x},${unit.y}`), positions);
assert.equal(new Set(positions).size, units.length);
assert.ok(units.every((unit) => Number.isFinite(moveCostFor(terrainAt(map, unit.x, unit.y), unit.klass.moveType))));
assert.ok(units.some((unit) => unit.klass.moveType === 'flying'));
assert.ok(units.some((unit) => unit.klass.moveType === 'mounted'));
assert.ok(units.some((unit) => unit.klass.moveType === 'armor'));
assert.deepEqual(new Set(sandboxEnemies().map((unit) => unit.weapon.type)), new Set(['sword', 'lance', 'axe', 'bow', 'fire', 'thunder', 'wind']));
assert.ok(movementRange(map, units[0], units).size > 1);

const generatedLayouts = new Set<string>();
const themes = new Set<string>();
const structures = new Map<string, Set<string>>();
for (let seed = -2; seed < 1000; seed++) {
  let state = Math.imul(seed + 1, 2654435761) >>> 0;
  const random = (): number => {
    if (seed === -2) return 0;
    if (seed === -1) return 0.999999;
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  for (const boss of [false, true]) {
  const generated = generateBattleMap('test-generated', boss, random);
  generatedLayouts.add(generated.layout);
  themes.add(generated.name);
  const layouts = structures.get(generated.name) ?? new Set<string>();
  layouts.add(generated.layout.replace(/[FP]/g, 'P'));
  structures.set(generated.name, layouts);
  const generatedMap = createMap(generated);
  assert.equal(generatedMap.width, 15);
  assert.equal(generatedMap.height, 13);
  assert.ok(generatedMap.tiles.every((row) => row.length === generatedMap.width));
  assert.ok(generatedMap.tiles.flat().includes('fort'));
  assert.ok(generatedMap.tiles.flat().includes('cracked'));
  if (generated.name === 'La traversée') {
    assert.ok(generatedMap.tiles.flat().includes('water'));
    assert.ok(generatedMap.tiles.flat().filter((tile) => tile === 'bridge').length >= 2);
    for (let y = 0; y < generatedMap.height; y++) {
      for (let x = 0; x < generatedMap.width; x++) {
        if (generatedMap.tiles[y][x] !== 'bridge') continue;
        assert.ok([y - 1, y + 1].some((row) => generatedMap.tiles[row]?.[x] === 'road'),
          `Pont sans accès routier, seed ${seed}`);
      }
    }
  }
  if (generated.name === 'Les abords du village') {
    assert.ok(generatedMap.tiles.some((row) => row.some((tile, x) => tile === 'house' && row[x + 1] === 'house')));
  }
  if (boss) {
    assert.equal(generatedMap.tiles[generated.bossSpawn.y][generated.bossSpawn.x], 'fort');
    assert.ok(generated.enemySpawns.every(({ x }) => x >= 3 && x <= 11), 'Gardes hors de la forteresse');
  }
  const players = rosterToUnits(run, generated.playerSpawns);
  const enemies = sandboxEnemies(generated);
  assert.equal(enemies.length, 9);
  const all = [...players, ...enemies];
  const initial = all.map(({ x, y }) => `${x},${y}`);
  fixSpawns(generatedMap, all);
  assert.deepEqual(all.map(({ x, y }) => `${x},${y}`), initial);
  assert.equal(new Set(initial).size, all.length);
  for (const moveType of ['foot', 'mounted', 'armor'] as const) {
    const seen = new Set<string>();
    const queue = [generated.playerSpawns[0]];
    seen.add(`${queue[0].x},${queue[0].y}`);
    for (let i = 0; i < queue.length; i++) {
      const { x, y } = queue[i];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, key = `${nx},${ny}`;
        if (nx < 0 || nx >= generatedMap.width || ny < 0 || ny >= generatedMap.height || seen.has(key)) continue;
        if (!Number.isFinite(moveCostFor(terrainAt(generatedMap, nx, ny), moveType))) continue;
        seen.add(key);
        queue.push({ x: nx, y: ny });
      }
    }
    for (const unit of all) assert.ok(seen.has(`${unit.x},${unit.y}`), `${moveType} spawn unreachable, seed ${seed}`);
    assert.ok(seen.has(`${generated.bossSpawn.x},${generated.bossSpawn.y}`), `boss unreachable, seed ${seed}`);
  }
  }
}
assert.ok(generatedLayouts.size > 950);
assert.deepEqual(themes, new Set(['La traversée', 'La forteresse', 'Les abords du village', 'La vallée boisée']));
for (const [theme, layouts] of structures) assert.ok(layouts.size >= 3, `${theme} manque de plans distincts`);
resetSandbox();
assert.equal(loadRun()?.gold, 1000);
endSandbox();
assert.equal(isSandbox(), false);
assert.equal(storage, real);
assert.deepEqual(storage.load(KEYS.run), { original: true });
console.log('Sandbox isolation and 2000 generated field and boss maps checked.');
