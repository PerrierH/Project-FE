import assert from 'node:assert/strict';
import { generateRunMap, makeRosterUnit, rosterToUnits, type RunState } from '../src/run/run';
import { BOSSES, generateEnemies } from '../src/data/encounters';
import { BOSS_MAP_ID, BATTLE_MAP_IDS, createMap, fixSpawns, mapById } from '../src/data/maps';
import { CHARACTERS } from '../src/data/characters';
import { inBounds, moveCostFor, terrainAt } from '../src/core/grid';
import type { Unit } from '../src/core/types';
import { prepareBattleMap } from '../src/run/battleMap';

const originalRandom = Math.random;
try {
  for (let seed = -2; seed < 3000; seed++) {
    let state = seed + 1;
    Math.random = () => {
      if (seed === -2) return 0;
      if (seed === -1) return 0.999999;
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 0x100000000;
    };
    const nodes = generateRunMap();
    const byId = new Map(nodes.map((node) => [node.id, node]));
    assert.equal(byId.size, nodes.length);
    assert.equal(Math.max(...nodes.map((node) => node.floor)), 14);
    assert.equal(nodes.filter((node) => node.type === 'boss').length, 1);
    assert.equal(nodes.filter((node) => node.floor === 14 && node.type === 'boss').length, 1);
    assert.equal(nodes.filter((node) => node.floor === 0).length, 3);
    assert.ok(nodes.filter((node) => node.floor === 0).every((node) => node.type === 'combat'));
    for (const parent of nodes.filter((node) => node.floor === 6)) {
      const options = parent.children.map((id) => byId.get(id)!);
      assert.ok(options.some((node) => node.floor === 7 && node.type === 'shop'));
      assert.ok(options.some((node) => node.floor === 7 && node.type !== 'shop'));
    }
    const visited = new Set(nodes.filter((node) => node.floor === 0).map((node) => node.id));
    const paths = nodes.filter((node) => node.floor === 0).map((node) => ({ node, offeredShop: false }));
    const seenStates = new Set<string>();
    while (paths.length) {
      const { node, offeredShop } = paths.pop()!;
      const stateKey = `${node.id}:${offeredShop}`;
      if (seenStates.has(stateKey)) continue;
      seenStates.add(stateKey);
      if (node.type === 'boss') {
        assert.ok(offeredShop, `No optional shop on a path, seed ${seed}`);
        continue;
      }
      const children = node.children.map((id) => {
        const child = byId.get(id);
        assert.ok(child, `Missing child ${id}`);
        assert.equal(child.floor, node.floor + 1);
        assert.ok(node.type !== 'rest' || child.type !== 'rest', `Consecutive rests, seed ${seed}`);
        visited.add(id);
        return child;
      });
      assert.equal(new Set(node.children).size, node.children.length);
      if (node.floor < 13) {
        assert.ok(new Set(children.map((child) => child.type)).size >= 2, `Missing varied choices, seed ${seed}`);
      }
      const shopAvailable = children.some((child) => child.type === 'shop') && children.some((child) => child.type !== 'shop');
      for (const child of children) paths.push({ node: child, offeredShop: offeredShop || shopAvailable });
    }
    assert.equal(visited.size, nodes.length, `Unreachable node, seed ${seed}`);
    for (let floor = 0; floor < 14; floor++) {
      assert.ok(nodes.some((node) => node.floor === floor && (node.type === 'combat' || node.type === 'elite')));
    }
  }
  Math.random = () => 0.25;
  const map = mapById(BATTLE_MAP_IDS[0]);
  const withoutId = (units: ReturnType<typeof generateEnemies>) => units.map(({ id: _id, ...unit }) => unit);
  assert.deepEqual(withoutId(generateEnemies('combat', 3, map)), withoutId(generateEnemies('combat', 3, map, undefined, 6)));
  const oldLate = generateEnemies('combat', 13, map);
  const longLate = generateEnemies('combat', 13, map, undefined, 15);
  assert.ok(longLate[0].level < oldLate[0].level);
  assert.equal(generateEnemies('combat', 0, map, undefined, 15)[0].level, 1);
  assert.equal(generateEnemies('combat', 8, map, undefined, 15)[0].level, 8);
  assert.equal(generateEnemies('combat', 11, map, undefined, 15)[0].level, 12);
  const bossMap = mapById(BOSS_MAP_ID);
  const oldBoss = generateEnemies('boss', 5, bossMap, 'general', 6);
  const longBoss = generateEnemies('boss', 14, bossMap, 'general', 15);
  assert.equal(oldBoss[0].level, 11);
  assert.equal(longBoss[0].level, 20);
  assert.equal(longBoss[1].level, 14);
  assert.ok(longBoss[0].stats.hp > oldBoss[0].stats.hp);

  const run: RunState = {
    nodes: [], currentNodeId: null, roster: CHARACTERS.slice(0, 5).map((c) => makeRosterUnit(c.id)),
    gold: 0, seals: 0,
  };
  function checkPositions(units: Unit[], mapId: string): void {
    const terrain = createMap(mapById(mapId));
    fixSpawns(terrain, units);
    const positions = new Set(units.map((unit) => `${unit.x},${unit.y}`));
    assert.equal(positions.size, units.length, `Overlapping units on ${mapId}`);
    for (const unit of units) {
      assert.ok(inBounds(terrain, unit.x, unit.y));
      assert.notEqual(moveCostFor(terrainAt(terrain, unit.x, unit.y), unit.klass.moveType), Infinity);
    }
  }
  for (const mapId of BATTLE_MAP_IDS) {
    const battleMap = mapById(mapId);
    for (let floor = 0; floor < 14; floor++) {
      const expected = floor < 6 ? 5 : floor < 12 ? 6 : 7;
      for (const type of ['combat', 'elite'] as const) {
        const enemies = generateEnemies(type, floor, battleMap, undefined, 15);
        assert.equal(enemies.length, expected, `${type} floor ${floor + 1} on ${mapId}`);
        if (type === 'elite') assert.equal(enemies[0].klass.promoted, true);
        checkPositions([...rosterToUnits(run, battleMap.playerSpawns), ...enemies], mapId);
      }
    }
    for (const [floor, expected] of [[0, 5], [2, 6], [4, 7]]) {
      assert.equal(generateEnemies('combat', floor, battleMap, undefined, 6).length, expected);
    }
  }
  for (const boss of BOSSES) {
    const enemies = generateEnemies('boss', 14, bossMap, boss.id, 15);
    assert.equal(enemies.length, 7, boss.id);
    checkPositions([...rosterToUnits(run, bossMap.playerSpawns), ...enemies], BOSS_MAP_ID);
  }
  const generatedRun: RunState = {
    ...run, generatedMaps: true,
    nodes: [{ id: 'n0-0', floor: 0, idx: 0, type: 'combat', children: [] }],
  };
  const node = generatedRun.nodes[0];
  const generated = prepareBattleMap(generatedRun, node);
  assert.equal(node.mapId, generated.id);
  assert.equal(node.generatedMap, generated);
  generatedRun.pendingNodeId = node.id;
  generatedRun.battle = {
    nodeId: node.id, mapId: generated.id, map: createMap(generated), units: [], turn: 3, side: 'player', logs: [],
  };
  generatedRun.battle.map.tiles[5][5] = 'plain';
  const restored = JSON.parse(JSON.stringify(generatedRun)) as RunState;
  assert.deepEqual(prepareBattleMap(restored, restored.nodes[0]), generated);
  assert.deepEqual(restored.battle?.map, generatedRun.battle.map);
  assert.throws(() => prepareBattleMap({ ...restored, battle: { ...restored.battle!, mapId: 'other' } }, restored.nodes[0]));
  const legacy: RunState = { ...run, nodes: [{ id: 'old', floor: 0, idx: 0, type: 'combat', children: [], mapId: BATTLE_MAP_IDS[0] }] };
  assert.equal(prepareBattleMap(legacy, legacy.nodes[0]).id, BATTLE_MAP_IDS[0]);
  const legacyBoss = { id: 'old-boss', floor: 5, idx: 0, type: 'boss' as const, children: [] };
  assert.equal(prepareBattleMap(legacy, legacyBoss).id, BOSS_MAP_ID);
  const newBoss = { id: 'new-boss', floor: 14, idx: 0, type: 'boss' as const, children: [] };
  const fortress = prepareBattleMap({ ...run, generatedMaps: true }, newBoss);
  assert.equal(fortress.proceduralStyle, 'castle');
  assert.equal(fortress.layout.split('\n')[fortress.bossSpawn.y][fortress.bossSpawn.x], 'T');
} finally {
  Math.random = originalRandom;
}
console.log('Run generation: 3000 seeded maps and extreme random values, all paths and constraints verified.');
