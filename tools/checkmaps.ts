import { MAPS, createMap } from '../src/data/maps';
import { TERRAIN } from '../src/core/grid';

for (const def of Object.values(MAPS)) {
  const map = createMap(def);
  const rows = def.layout.split('\n');
  const issues: string[] = [];
  if (rows.some((r) => r.length !== map.width)) issues.push('lignes de longueurs différentes');
  // Les murs fissurés se brisent en jeu : ils comptent comme franchissables pour la connexité.
  const walk = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < map.width && y < map.height && (map.tiles[y][x] === 'cracked' || TERRAIN[map.tiles[y][x]].moveCost !== Infinity);
  const check = (label: string, p: { x: number; y: number }) => {
    if (!walk(p.x, p.y)) issues.push(`${label} (${p.x},${p.y}) sur terrain infranchissable ou hors carte`);
  };
  def.playerSpawns.forEach((p, i) => check(`joueur ${i}`, p));
  def.enemySpawns.forEach((p, i) => check(`ennemi ${i}`, p));
  check('boss', def.bossSpawn);
  check('boss', def.bossSpawn);
  const all = [...def.playerSpawns, ...def.enemySpawns].map((p) => `${p.x},${p.y}`);
  const dup = all.filter((k, i) => all.indexOf(k) !== i);
  if (dup.length) issues.push(`spawns en double : ${[...new Set(dup)].join(' ')}`);

  // Zones franchissables connexes : tous les spawns doivent être dans la même.
  const seen = new Set<string>();
  const start = def.playerSpawns[0];
  const q = [start];
  seen.add(`${start.x},${start.y}`);
  while (q.length) {
    const c = q.pop()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = c.x + dx, ny = c.y + dy, k = `${nx},${ny}`;
      if (walk(nx, ny) && !seen.has(k)) { seen.add(k); q.push({ x: nx, y: ny }); }
    }
  }
  for (const p of [...def.enemySpawns, def.bossSpawn]) {
    if (walk(p.x, p.y) && !seen.has(`${p.x},${p.y}`)) issues.push(`spawn (${p.x},${p.y}) isolé du camp joueur`);
  }
  let blocked = 0;
  for (const row of map.tiles) for (const t of row) if (TERRAIN[t].moveCost === Infinity) blocked++;
  console.log(`${def.id} ${map.width}x${map.height} bloquées=${blocked} ${issues.length ? '\n  ' + issues.join('\n  ') : 'OK'}`);
}
