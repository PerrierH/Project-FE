/**
 * Simulateur d'équilibrage : joue des runs complètes sans interface.
 * Usage : npx tsx tools/sim.ts [nombre de runs] [graine]
 */
import type { Unit } from '../src/core/types';
import type { GameMap } from '../src/core/grid';
import { inBounds, manhattan, moveCostFor, movementRange, terrainAt } from '../src/core/grid';
import { decideAction } from '../src/core/ai';
import { forecast, healAmount, resolveCombat } from '../src/core/combat';
import { grantXp, xpForFight } from '../src/core/leveling';
import { CHARACTERS } from '../src/data/characters';
import { createMap, fixSpawns } from '../src/data/maps';
import { prepareBattleMap } from '../src/run/battleMap';
import { BOSSES, generateEnemies } from '../src/data/encounters';
import { drawShopStock } from '../src/data/shop';
import { randomEvent } from '../src/data/events';
import {
  applyBattleOutcome,
  applyRest,
  battleGold,
  canPromote,
  drawBoons,
  drawRelics,
  generateRunMap,
  hasRelic,
  MAX_TEAM,
  promote,
  reachableNodes,
  recruitCandidates,
  makeRosterUnit,
  nodeById,
  recruitLevel,
  relicXpMultiplier,
  rosterToUnits,
  type RunState,
  type NodeType,
} from '../src/run/run';

const MAX_TURNS = 50;
const levelStats: Record<string, { sum: number; n: number; max: number }> = {};
let promotions = 0;
let currentRun: RunState | null = null;
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

function foesOf(unit: Unit, units: Unit[]): Unit[] {
  return units.filter((u) => u.team !== unit.team && u.currentHp > 0);
}

/** Joueur « raisonnable » : meilleure attaque possible, soigne si bas, sinon avance. */
function playerTurn(map: GameMap, unit: Unit, units: Unit[], breakOpens?: Record<string, Array<{ x: number; y: number }>>): void {
  if (unit.currentHp < unit.stats.hp * 0.35) {
    const potion = unit.items.find((i) => i.uses > 0);
    if (potion) {
      unit.currentHp = Math.min(unit.stats.hp, unit.currentHp + potion.heals);
      potion.uses--;
      return;
    }
  }
  const foes = foesOf(unit, units);
  if (foes.length === 0) return;
  const range = movementRange(map, unit, units);
  range.set(`${unit.x},${unit.y}`, 0);
  if (unit.weapon.type === 'staff') {
    let best: { x: number; y: number; target: Unit; missing: number } | undefined;
    for (const key of range.keys()) {
      const [x, y] = key.split(',').map(Number);
      for (const ally of units) {
        if (ally === unit || ally.team !== 'player' || ally.currentHp <= 0) continue;
        const distance = manhattan({ x, y }, ally);
        const missing = ally.stats.hp - ally.currentHp;
        if (missing > 0 && distance >= unit.weapon.minRange && distance <= unit.weapon.maxRange &&
            (!best || missing > best.missing)) best = { x, y, target: ally, missing };
      }
    }
    if (best) {
      unit.x = best.x;
      unit.y = best.y;
      best.target.currentHp = Math.min(best.target.stats.hp, best.target.currentHp + healAmount(unit));
      grantXp(unit, unit.klass.growths, Math.round(40 * relicXpMultiplier(currentRun)));
    } else {
      const allies = units.filter((ally) => ally !== unit && ally.team === 'player' && ally.currentHp > 0);
      if (allies.length) {
        const nearest = allies.reduce((a, b) => manhattan(unit, a) <= manhattan(unit, b) ? a : b);
        if (manhattan(unit, nearest) > 1) advance(unit, nearest, range);
      }
    }
    return;
  }
  let best: { score: number; x: number; y: number; target: Unit } | null = null;
  for (const key of range.keys()) {
    const [x, y] = key.split(',').map(Number);
    for (const target of foes) {
      const d = manhattan({ x, y }, target);
      if (d < unit.weapon.minRange || d > unit.weapon.maxRange) continue;
      const ox = unit.x;
      const oy = unit.y;
      unit.x = x;
      unit.y = y;
      const f = forecast(map, unit, target);
      const c = f.canCounter ? forecast(map, target, unit) : null;
      unit.x = ox;
      unit.y = oy;
      const expected = ((f.damage * f.hit) / 100) * (f.doubles ? 2 : 1);
      const risk = c ? (c.damage * c.hit) / 100 : 0;
      const terrain = terrainAt(map, x, y);
      const score = expected - risk * 0.7 + (expected >= target.currentHp ? 50 : 0) + terrain.defBonus * 1.5 + terrain.avoidBonus / 15;
      if (!best || score > best.score) best = { score, x, y, target };
    }
  }
  if (best) {
    unit.x = best.x;
    unit.y = best.y;
    fight(map, unit, best.target);
    return;
  }
  advanceTowardsEnemy(map, unit, foes, range, breakOpens);
}

function advanceTowardsEnemy(
  map: GameMap, unit: Unit, foes: Unit[], range: Map<string, number>,
  breakOpens?: Record<string, Array<{ x: number; y: number }>>,
): void {
  const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
  const distances = new Map<string, number>();
  const queue: Array<{ x: number; y: number }> = [];
  const walkable = (x: number, y: number): boolean =>
    inBounds(map, x, y) && (map.tiles[y][x] === 'cracked' ||
      Number.isFinite(moveCostFor(terrainAt(map, x, y), unit.klass.moveType)));
  for (const foe of foes) {
    for (let y = Math.max(0, foe.y - unit.weapon.maxRange); y <= Math.min(map.height - 1, foe.y + unit.weapon.maxRange); y++) {
      for (let x = Math.max(0, foe.x - unit.weapon.maxRange); x <= Math.min(map.width - 1, foe.x + unit.weapon.maxRange); x++) {
        const distance = manhattan({ x, y }, foe);
        const key = `${x},${y}`;
        if (distance < unit.weapon.minRange || distance > unit.weapon.maxRange || !walkable(x, y) || distances.has(key)) continue;
        distances.set(key, 0);
        queue.push({ x, y });
      }
    }
  }
  for (let i = 0; i < queue.length; i++) {
    const tile = queue[i];
    const distance = distances.get(`${tile.x},${tile.y}`)! + 1;
    for (const [dx, dy] of directions) {
      const x = tile.x + dx, y = tile.y + dy, key = `${x},${y}`;
      if (!walkable(x, y) || distances.has(key)) continue;
      distances.set(key, distance);
      queue.push({ x, y });
    }
  }
  let best = distances.get(`${unit.x},${unit.y}`) ?? Infinity;
  for (const key of range.keys()) {
    const distance = distances.get(key) ?? Infinity;
    if (distance < best) {
      best = distance;
      [unit.x, unit.y] = key.split(',').map(Number);
    }
  }
  for (const [dx, dy] of directions) {
    const x = unit.x + dx, y = unit.y + dy;
    if (!inBounds(map, x, y) || map.tiles[y][x] !== 'cracked' || (distances.get(`${x},${y}`) ?? Infinity) >= best) continue;
    map.tiles[y][x] = 'plain';
    for (const opened of breakOpens?.[`${x},${y}`] ?? []) map.tiles[opened.y][opened.x] = 'bridge';
    break;
  }
}

function advance(unit: Unit, nearest: Unit, range: Map<string, number>): void {
  let tile = { x: unit.x, y: unit.y };
  let dist = manhattan(unit, nearest);
  for (const key of range.keys()) {
    const [x, y] = key.split(',').map(Number);
    const d = manhattan({ x, y }, nearest);
    if (d < dist) {
      dist = d;
      tile = { x, y };
    }
  }
  unit.x = tile.x;
  unit.y = tile.y;
}

function fight(map: GameMap, attacker: Unit, defender: Unit): void {
  const strikes = resolveCombat(map, attacker, defender);
  if (process.env.SIM_TRACE) {
    console.log(
      `  ${attacker.name}(${attacker.team[0]}) -> ${defender.name}: ` +
        strikes.map((s) => `${s.attacker.name[0]}${s.hit ? s.damage : 'x'}${s.lethal ? '☠' : ''}`).join(' ') +
        ` | HP ${attacker.currentHp}/${defender.currentHp}`,
    );
  }
  const player = attacker.team === 'player' ? attacker : defender;
  const foe = player === attacker ? defender : attacker;
  if (player.team === 'player' && player.currentHp > 0) {
    const mult = relicXpMultiplier(currentRun);
    grantXp(player, player.klass.growths, Math.round(xpForFight(player.level, foe.level, foe.currentHp <= 0) * mult));
  }
}

interface BattleResult {
  won: boolean;
  turns: number;
  timedOut: boolean;
  deaths: number;
  hpLeftPct: number;
}

function battle(run: RunState, type: NodeType, floor: number): BattleResult {
  if (!run.currentNodeId) throw new Error('Nœud de combat manquant dans la simulation.');
  const def = prepareBattleMap(run, nodeById(run, run.currentNodeId));
  const map = createMap(def);
  const players = rosterToUnits(run, def.playerSpawns);
  const runFloors = Math.max(...run.nodes.map((node) => node.floor)) + 1;
  const enemies = generateEnemies(type, floor, def, run.bossId, runFloors);
  const units = [...players, ...enemies];
  fixSpawns(map, units);
  const startAlive = players.length;
  const lvKey = `${type}@${floor}`;
  const lv = (levelStats[lvKey] ??= { sum: 0, n: 0, max: 0 });
  lv.sum += players.reduce((s, p) => s + p.level, 0) / players.length;
  lv.max += Math.max(...players.map((p) => p.level));
  lv.n++;
  let turns = 0;
  while (turns < MAX_TURNS) {
    turns++;
    for (const p of players) {
      if (p.currentHp <= 0) continue;
      playerTurn(map, p, units, def.breakOpens);
      if (enemies.every((e) => e.currentHp <= 0)) break;
    }
    if (enemies.every((e) => e.currentHp <= 0)) break;
    for (const e of enemies) {
      if (e.currentHp <= 0) continue;
      const d = decideAction(map, e, units);
      e.x = d.moveTo.x;
      e.y = d.moveTo.y;
      if (d.target && d.target.currentHp > 0) fight(map, e, d.target);
      if (players.every((p) => p.currentHp <= 0)) break;
      if (hasRelic(run, 'banner')) {
        for (const player of players) {
          if (player.currentHp > 0) player.currentHp = Math.min(player.stats.hp, player.currentHp + 3);
        }
      }
    }
    if (players.every((p) => p.currentHp <= 0)) break;
  }
  const won = enemies.every((e) => e.currentHp <= 0) && players.some((p) => p.currentHp > 0);
  const alive = players.filter((p) => p.currentHp > 0);
  if (won) applyBattleOutcome(run, players);
  return {
    won,
    turns,
    timedOut: !won && turns === MAX_TURNS && players.some((player) => player.currentHp > 0),
    deaths: startAlive - alive.length,
    hpLeftPct: alive.reduce((s, p) => s + p.currentHp, 0) / Math.max(1, players.reduce((s, p) => s + p.stats.hp, 0)),
  };
}

function shopVisit(run: RunState): void {
  const stock = drawShopStock();
  for (const offer of stock) {
    const alive = run.roster.filter((r) => !r.dead);
    if (alive.length === 0) return;
    if (offer.id === 'seal' && run.gold >= offer.price) {
      run.gold -= offer.price;
      offer.apply(alive[0], run);
    } else if (['str', 'def', 'spd', 'skl', 'hp', 'tome', 'elixir'].includes(offer.id) && run.gold >= offer.price + 20) {
      run.gold -= offer.price;
      offer.apply(pick(alive), run);
    }
  }
}

interface RunResult {
  won: boolean;
  reached: number;
  bossId: string;
  deathFloor: number;
  timedOut: boolean;
  byType: Record<string, { w: number; n: number; deaths: number; hp: number }>;
}

function simulateRun(): RunResult {
  const chars = [...CHARACTERS];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  const run: RunState = {
    nodes: generateRunMap(),
    generatedMaps: true,
    currentNodeId: null,
    pendingNodeId: null,
    roster: chars.slice(0, MAX_TEAM).map((c) => makeRosterUnit(c.id)),
    gold: 50,
    seals: 0,
    bossId: pick(BOSSES).id,
    relics: [],
  };
  currentRun = run;
  const res: RunResult = { won: false, reached: 0, bossId: run.bossId!, deathFloor: -1, timedOut: false, byType: {} };
  for (;;) {
    const options = reachableNodes(run);
    if (options.length === 0) break;
    const fights = options.filter((n) => ['combat', 'elite', 'boss'].includes(n.type));
    const node = fights.length > 0 && Math.random() < 0.7 ? pick(fights) : pick(options);
    run.currentNodeId = node.id;
    res.reached = node.floor;
    if (node.type === 'rest') applyRest(run);
    else if (node.type === 'shop') shopVisit(run);
    else if (node.type === 'recruit') {
      const c = recruitCandidates(run);
      if (run.roster.filter((r) => !r.dead).length < MAX_TEAM && c.length > 0) {
        run.roster.push(makeRosterUnit(pick(c), recruitLevel(run)));
      }
    } else if (node.type === 'event') {
      const event = randomEvent();
      const choice = event.id === 'fountain' ? event.choices[1]
        : event.id === 'chest' ? event.choices[0]
        : event.id === 'trainer' && run.gold < 40 ? event.choices[1]
        : event.choices[0];
      choice.resolve(run);
    } else {
      for (const r of run.roster) while (canPromote(run, r)) (promote(run, r), promotions++);
      const b = battle(run, node.type, node.floor);
      const fk = `${node.type}@${node.floor}`;
      const ft = (res.byType[fk] ??= { w: 0, n: 0, deaths: 0, hp: 0 });
      ft.n++;
      ft.deaths += b.deaths;
      if (b.won) {
        ft.w++;
        ft.hp += b.hpLeftPct;
      }
      const t = (res.byType[node.type] ??= { w: 0, n: 0, deaths: 0, hp: 0 });
      t.n++;
      t.deaths += b.deaths;
      if (b.won) {
        t.w++;
        t.hp += b.hpLeftPct;
        run.gold += battleGold(node.type, node.floor, run);
        if (node.type === 'elite') {
          run.seals++;
          const relic = pick(drawRelics(run, 2).concat([]));
          if (relic) run.relics!.push(relic.id);
        }
        if (node.type === 'boss') {
          res.won = true;
          return res;
        }
        drawBoons(2)[0].apply(run);
      } else {
        res.deathFloor = node.floor;
        res.timedOut = b.timedOut;
        return res;
      }
    }
    if (run.roster.every((r) => r.dead)) break;
  }
  return res;
}

const N = Number(process.argv[2] ?? 300);
if (!Number.isSafeInteger(N) || N < 1) throw new Error('Le nombre de runs doit être un entier positif.');
const seedArg = process.argv[3];
if (seedArg !== undefined) {
  let state = Number(seedArg);
  if (!Number.isSafeInteger(state) || state < 0 || state > 0xffffffff) throw new Error('La graine doit être un entier entre 0 et 4294967295.');
  Math.random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
const results: RunResult[] = [];
for (let i = 0; i < N; i++) results.push(simulateRun());

const pct = (x: number, n: number): string => `${((100 * x) / Math.max(1, n)).toFixed(0)}%`;
console.log(`\n=== ${N} runs simulées ===`);
if (seedArg !== undefined) console.log(`Graine : ${seedArg}`);
const wins = results.filter((r) => r.won).length;
console.log(`Victoires de run : ${(100 * wins / N).toFixed(1)}% (${wins}/${N})`);
console.log(`Combats interrompus après ${MAX_TURNS} tours : ${results.filter((r) => r.timedOut).length} (comptés comme défaites)`);
console.log(`Promotions par run : ${(promotions / N).toFixed(2)}`);
const deathsByFloor: Record<number, number> = {};
for (const r of results) if (r.deathFloor >= 0) deathsByFloor[r.deathFloor] = (deathsByFloor[r.deathFloor] ?? 0) + 1;
console.log('Défaites par étage :', JSON.stringify(deathsByFloor));
const types: Record<string, { w: number; n: number; deaths: number; hp: number }> = {};
for (const r of results) {
  for (const [k, v] of Object.entries(r.byType)) {
    const t = (types[k] ??= { w: 0, n: 0, deaths: 0, hp: 0 });
    t.w += v.w;
    t.n += v.n;
    t.deaths += v.deaths;
    t.hp += v.hp;
  }
}
for (const [k, v] of Object.entries(types).sort(([a], [b]) => a.localeCompare(b))) {
  console.log(
    `${k.padEnd(7)} victoire ${pct(v.w, v.n)} · morts/combat ${(v.deaths / v.n).toFixed(2)} · PV restants ${pct(v.hp, v.w)} (${v.n} combats)`,
  );
}
for (const [k, v] of Object.entries(levelStats).sort(([a], [b]) => a.localeCompare(b))) {
  console.log(`niveau ${k.padEnd(8)} moyen ${(v.sum / v.n).toFixed(1)} · meilleur ${(v.max / v.n).toFixed(1)}`);
}
for (const b of BOSSES) {
  const fights = results.filter((r) => r.bossId === b.id && r.byType.boss);
  console.log(`Boss ${b.id.padEnd(11)} atteint ${fights.length} fois, battu ${pct(fights.filter((r) => r.won).length, fights.length)}`);
}
