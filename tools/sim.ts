/**
 * Simulateur d'équilibrage : joue des runs complètes sans interface.
 * Usage : npx tsx tools/sim.ts [nombre de runs]
 */
import type { Unit } from '../src/core/types';
import type { GameMap } from '../src/core/grid';
import { manhattan, movementRange, terrainAt } from '../src/core/grid';
import { decideAction } from '../src/core/ai';
import { forecast, resolveCombat } from '../src/core/combat';
import { grantXp, xpForFight } from '../src/core/leveling';
import { CHARACTERS } from '../src/data/characters';
import { BOSS_MAP_ID, BATTLE_MAP_IDS, createMap, mapById } from '../src/data/maps';
import { BOSSES, generateEnemies } from '../src/data/encounters';
import { drawShopStock } from '../src/data/shop';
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
  recruitLevel,
  relicXpMultiplier,
  rosterToUnits,
  type RunState,
  type NodeType,
} from '../src/run/run';

const MAX_TURNS = 25;
const levelStats: Record<string, { sum: number; n: number; max: number }> = {};
let promotions = 0;
let currentRun: RunState | null = null;
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

function foesOf(unit: Unit, units: Unit[]): Unit[] {
  return units.filter((u) => u.team !== unit.team && u.currentHp > 0);
}

/** Joueur « raisonnable » : meilleure attaque possible, soigne si bas, sinon avance. */
function playerTurn(map: GameMap, unit: Unit, units: Unit[]): void {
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
  const nearest = foes.reduce((a, b) => (manhattan(unit, a) <= manhattan(unit, b) ? a : b));
  // Joue en défense : on laisse l'ennemi venir plutôt que de s'avancer en ordre dispersé.
  if (manhattan(unit, nearest) > 11) {
    advance(unit, nearest, range);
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
  deaths: number;
  hpLeftPct: number;
}

function battle(run: RunState, type: NodeType, floor: number): BattleResult {
  const def = mapById(type === 'boss' ? BOSS_MAP_ID : pick(BATTLE_MAP_IDS));
  const map = createMap(def);
  const players = rosterToUnits(run, def.playerSpawns);
  const enemies = generateEnemies(type, floor, def, run.bossId);
  const units = [...players, ...enemies];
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
      playerTurn(map, p, units);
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
    }
    if (players.every((p) => p.currentHp <= 0)) break;
  }
  const won = enemies.every((e) => e.currentHp <= 0) && players.some((p) => p.currentHp > 0);
  const alive = players.filter((p) => p.currentHp > 0);
  if (won) applyBattleOutcome(run, players);
  return {
    won,
    turns,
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
  byType: Record<string, { w: number; n: number; deaths: number; hp: number }>;
}

function simulateRun(): RunResult {
  const chars = [...CHARACTERS].sort(() => Math.random() - 0.5).slice(0, 5);
  const run: RunState = {
    nodes: generateRunMap(),
    currentNodeId: null,
    pendingNodeId: null,
    roster: chars.map((c) => makeRosterUnit(c.id)),
    gold: 50,
    seals: 0,
    bossId: pick(BOSSES).id,
    relics: [],
  };
  currentRun = run;
  const res: RunResult = { won: false, reached: 0, bossId: run.bossId!, deathFloor: -1, byType: {} };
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
      // événements ignorés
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
        return res;
      }
    }
    if (run.roster.every((r) => r.dead)) break;
  }
  return res;
}

const N = Number(process.argv[2] ?? 300);
const results: RunResult[] = [];
for (let i = 0; i < N; i++) results.push(simulateRun());

const pct = (x: number, n: number): string => `${((100 * x) / Math.max(1, n)).toFixed(0)}%`;
console.log(`\n=== ${N} runs simulées ===`);
console.log(`Victoires de run : ${pct(results.filter((r) => r.won).length, N)}`);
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
