import type { MapDef } from './maps';

type Theme = 'river' | 'forest' | 'village' | 'castle';
type Point = { x: number; y: number };

// Les plans structurent les voies et les obstacles ; les lisières varient ensuite.
const PLANS: Record<Theme, string[]> = {
  river: [
    `PFFPPRRPPHHPPFP
PFFPPRRPPPPPPFP
PPPPPRRRRRRRPPP
PPHPPPTPPRRPPPP
PPPPRRRRRRRPPPP
~~~~B~~~~B~~~~~
PPPPRRRRRRRPPPP
PFFPPRRPPPHHPPP
PFFPPRRRRRRPPPP
PPPPPRRPPPPPPFP
PPHXPPRPPFPPPFP
PPPPPPPPPPPPPPP
PPPPPPPPPPPPPPP`,
    `PPFPPPHHPPFPPPP
PPFFPPRRPPFFPPP
PPPPPRRRRRRRPPP
PHPPPRPPTPPPPPP
PPPRRRPPPPPHPPP
~~~B~~~~PPPPPPP
PPPRRRR~~~~B~~~
PPPRRRRRRRRRPPP
PFFPPPPPPPRPPFP
PFFPHPPPXPRPPFP
PPPPPPRRRRRPPPP
PPPPPPPPPPPPPPP
PPPPPPPPPPPPPPP`,
    `PPPPPHHPPPPFFPP
PPFPPPRPPPPFFPP
PPFPRRRRRRRPPPP
PPPPPRPPPPPHPPP
PPPRRRRTRRRRHPP
~~~B~~~~~~~B~~~
PPPRPPPPPPPRPPP
PPPRPPFPPPPRPPP
PPPRRRRRRRRRPPP
PPPPPXFFPPPPPPP
PHPPPPFFPPPHPPP
PPPPPPPPPPPPPPP
PPPPPPPPPPPPPPP`,
  ],
  forest: [
    `FF??PPPHHPP??FF
FF??PPRRRPP??FF
F???PPRPPPP???F
F??PPPRRRRPP??F
F??PPPPPPPRP??F
F?PXMMMTPPRPP?F
PPPPMMPPPPRPPPP
PPPRRRRRRRRPPPP
F??PRPPPMMMPP?F
F??PRPPPMMMPP?F
F??PRPPPPHPP??F
FF?PPPPPPPPP?FF
FF?PPPPPPPPP?FF`,
    `??FFPPPHHPPFF??
??FFPPRRRPPFF??
??FPPPRPPPPPF??
?FFPPPRPPMMMPF?
?FPPPRRRPMMMPF?
PPPPPRPPPPPPPPP
PPMMPRPPTPXMMPP
PPMMPRRRRRRMMPP
PPPPPPPPPPRPPPP
?FPPHPPPPPRPPF?
?FFPPPPPPPRPFF?
??FFPPPPPPPFF??
??FFPPPPPPPFF??`,
    `FF??PPPHHPP??FF
F???PPRRRPP???F
F??PPPRPPPPPP?F
F?PPMPRRRRRPP?F
PPPMMMPPPPRPPPP
PPPMMMPPTPRPPPP
PPPPPPPPPPRPPPP
PPPRRRRRRRRPPPP
PPPRPXMMMMPPPPP
F?PRPPMMMPPPH?F
F?PRPPPPPPP???F
FF?PPPPPPPP??FF
FF?PPPPPPPP??FF`,
  ],
  village: [
    `PPPPPHHPPHHPPPP
PPPPPRRPPPPPPPP
PHHPPRRRRRRHPPP
PPPPPRRPPPPPPPP
PPPPPRRRRRRRPTP
PFFPPRRPHHPPRXP
PFFPPRRPPPPPRPP
PPPPPRRRRRRRRPP
PHHPPPRPPPPPPPP
PPPPPPRPPHHPFPP
PPPPPPRPPPPPFPP
PPPPPPPPPPPPPPP
PPPPPPPPPPPPPPP`,
    `PPHHPPRRPPPHHPP
PPPPPPRRPPPPPPP
PPPRRRRRRRRRPPP
PHHPRPPPPPPPHPP
PPPRRPPHHPPPTPP
PPPRRPPPPPPFFPP
PPPRRRRRRRRFFPP
PPPPPPPPPPPRPPP
PPHHPPFFPXPRPPP
PPPPPPFFPPPRHPP
PPPRRRRRRRRRPPP
PPPPPPPPPPPPPPP
PPPPPPPPPPPPPPP`,
    `PPHPPPHHPPPHHPP
PPPRRRRRRRRRPPP
PPPRPPPPPPPRPPP
PPPRPHHPPHPRPTP
PPPRPPPPPPPRPPP
PPPRRRRRRRRRPPP
PPPPPPPRPPPPPPP
PPFFPPPRPXHHPPP
PPFFPRRRRRRPPPP
PPPPPRPPPPPPPPP
PHHPPRPPPPPHPPP
PPPPPPPPPPPPPPP
PPPPPPPPPPPPPPP`,
  ],
  castle: [
    `PPWWWWWWWWWWWPP
PPWPPPPPPPPPWPP
PPWPPPPTPPPPWPP
PPW?PWPRPWP?WPP
PPWPPWPRPWPPWPP
PPWPPWPRPWPPWPP
PPW?PPPRPPP?WPP
PPWRRRRRRRRRWPP
PPWWWRWWWXWWWPP
PPPPPRPPPPPPPPP
PPPPPRRRRRPPPPP
PPPPPPPPPPPPPPP
PPPPPPPPPPPPPPP`,
    `PPWWWWWWWWWWWPP
PPWPPPPPPPPPWPP
PPWPPPPTPPPPWPP
PPWPRRRRRRRPWPP
PPWPWPPPPPWPWPP
PPWPWPPPPPWPWPP
PPWPRRRRRRRPWPP
PPW?PPPPPPP?WPP
PPWXWWWWWRWWWPP
PPPPPPPPPRPPPPP
PPPPPRRRRRPPPPP
PPPPPPPPPPPPPPP
PPPPPPPPPPPPPPP`,
    `PPWWWWWWWWWWWPP
PPWPPPPPPPPPWPP
PPWPPPPTPPPPWPP
PPW?PPRRRPP?WPP
PPWPWPRPRPWPWPP
PPWPWPRPRPWPWPP
PPW?PPRRRPP?WPP
PPWRRRRPRRRRWPP
PPWWWRWWWXWWWPP
PPPPPRPPPPPPPPP
PPPPPRRRRRPPPPP
PPPPPPPPPPPPPPP
PPPPPPPPPPPPPPP`,
  ],
};

/** Génère une carte tactique dont tous les départs restent reliés à pied et à cheval. */
export function generateBattleMap(id: string, boss = false, random: () => number = Math.random): MapDef {
  const pick = (max: number): number => Math.floor(random() * max);
  const theme: Theme = boss ? 'castle' : (['river', 'forest', 'village'] as const)[pick(3)];
  const plan = PLANS[theme][pick(PLANS[theme].length)];
  const mirror = random() < 0.5;
  const tiles = plan.split('\n').map((row) =>
    [...(mirror ? [...row].reverse().join('') : row)].map((tile) =>
      tile === '?' ? (random() < 0.5 ? (theme === 'castle' ? 'W' : 'F') : 'P') : tile),
  );
  const height = tiles.length, width = tiles[0].length;
  if (width !== 15 || height !== 13 || tiles.some((row) => row.length !== width)) {
    throw new Error('Dimensions invalides pour le plan de carte générée.');
  }
  if (theme !== 'castle') {
    const original = tiles.map((row) => [...row]);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const tile = original[y][x];
        const nearForest = [[1, 0], [-1, 0], [0, 1], [0, -1]]
          .some(([dx, dy]) => original[y + dy]?.[x + dx] === 'F');
        if (tile === 'F' && random() < 0.15) tiles[y][x] = 'P';
        else if (tile === 'P' && nearForest && random() < 0.2) tiles[y][x] = 'F';
      }
    }
  }
  const passable = (x: number, y: number): boolean =>
    x >= 0 && x < width && y >= 0 && y < height && !['M', 'W', 'H', 'X', '~'].includes(tiles[y][x]);
  const bossSpawn = theme === 'castle'
    ? { x: tiles[2].indexOf('T'), y: 2 }
    : { x: 0, y: 0 };

  // Only select spawns in the same component, including the throne for a boss.
  const anchor = theme === 'castle' ? bossSpawn : { x: 7, y: 11 };
  if (!passable(anchor.x, anchor.y)) throw new Error('Point de départ inaccessible sur le plan de carte générée.');
  const reachable = new Set([`${anchor.x},${anchor.y}`]);
  const queue = [anchor];
  for (let i = 0; i < queue.length; i++) {
    const { x, y } = queue[i];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, key = `${nx},${ny}`;
      if (passable(nx, ny) && !reachable.has(key)) {
        reachable.add(key);
        queue.push({ x: nx, y: ny });
      }
    }
  }
  const candidates = (minY: number, maxY: number): Point[] =>
    queue.filter(({ x, y }) => y >= minY && y <= maxY && tiles[y][x] !== 'T');
  const startX = 3 + pick(9);
  const playerSpawns = candidates(10, 12)
    .sort((a, b) => (Math.abs(a.x - startX) + Math.abs(a.y - 11)) - (Math.abs(b.x - startX) + Math.abs(b.y - 11)))
    .slice(0, 5);
  const enemyCandidates = candidates(1, 4)
    .filter(({ x }) => theme !== 'castle' || (x >= 3 && x <= 11));
  for (let i = enemyCandidates.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [enemyCandidates[i], enemyCandidates[j]] = [enemyCandidates[j], enemyCandidates[i]];
  }
  const enemySpawns = enemyCandidates.slice(0, 9);
  if (playerSpawns.length < 5 || enemySpawns.length < 9) {
    throw new Error('La carte générée ne possède pas assez de positions accessibles.');
  }
  if (theme !== 'castle') {
    bossSpawn.x = enemySpawns[0].x;
    bossSpawn.y = enemySpawns[0].y;
  }
  const names: Record<Theme, string> = {
    river: 'La traversée', forest: 'La vallée boisée', village: 'Les abords du village', castle: 'La forteresse',
  };
  return {
    id, name: names[theme], image: '', proceduralStyle: theme === 'castle' ? 'castle' : 'field',
    layout: tiles.map((row) => row.join('')).join('\n'), playerSpawns, enemySpawns, bossSpawn,
  };
}
