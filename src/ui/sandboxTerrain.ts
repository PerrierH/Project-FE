import Phaser from 'phaser';
import type { GameMap } from '../core/grid';

/** Décor original en pixel art, dessiné à partir des cases jouables. */
export function drawSandboxTerrain(graphics: Phaser.GameObjects.Graphics, map: GameMap, tileSize: number, style: 'field' | 'castle' = 'field'): void {
  const scale = tileSize / 16;
  graphics.clear();

  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const terrain = map.tiles[y][x];
      const noise = (n: number): number => {
        let value = Math.imul(x + 19, 73856093) ^ Math.imul(y + 31, 19349663) ^ Math.imul(n + 11, 83492791);
        value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
        return (value ^ (value >>> 16)) >>> 0;
      };
      const rect = (color: number, left: number, top: number, width: number, height: number): void => {
        graphics.fillStyle(color);
        graphics.fillRect((x * 16 + left) * scale, (y * 16 + top) * scale, width * scale, height * scale);
      };
      const neighbor = (dx: number, dy: number, type: string): boolean =>
        map.tiles[y + dy]?.[x + dx] === type;

      // Une prairie texturée continue, sans contours de case intégrés.
      if (style === 'castle') {
        rect(0xaaa593, 0, 0, 16, 16);
        rect(0xc9c2ad, 0, 0, 16, 1);
        rect(0x858272, 0, 15, 16, 1);
        rect(0x969282, 7, 1, 1, 6);
        rect(0x969282, 3, 8, 1, 7);
        rect(0x969282, 12, 8, 1, 7);
        rect(0xbab5a1, (noise(0) >>> 4) % 14, 3 + noise(1) % 9, 2, 1);
      } else {
        rect(0x9bd5a5, 0, 0, 16, 16);
        const grass = [0x82c795, 0x72bd8b, 0xb5e1ac, 0xc3e6b5];
        for (let i = 0; i < 24; i++) {
          const n = noise(i);
          rect(grass[n % grass.length], (n >>> 4) % 16, (n >>> 9) % 16, 1, 1);
        }
        for (let i = 0; i < 3; i++) {
          const n = noise(i + 30);
          const gx = (n >>> 4) % 14;
          const gy = 2 + (n >>> 9) % 12;
          rect(0x67ad7e, gx, gy, 1, 2);
          rect(0xbde4ac, gx + 1, gy - 1, 1, 2);
        }
      }

      switch (terrain) {
        case 'forest': {
          // Trois petits conifères par case, avec des silhouettes et des ombres lisibles.
          const tree = (tx: number, ty: number, light: number): void => {
            rect(0x628f6a, tx + 1, ty + 11, 5, 2);
            rect(0x775a3b, tx + 3, ty + 9, 2, 4);
            rect(0x315e50, tx, ty + 7, 7, 3);
            rect(0x356f56, tx + 1, ty + 4, 5, 5);
            rect(0x41865e, tx + 2, ty + 2, 3, 5);
            rect(light, tx + 3, ty, 1, 4);
            rect(light, tx + 2, ty + 5, 1, 2);
            rect(0x6daa75, tx + 1, ty + 8, 2, 1);
          };
          tree(1, 1, 0x77b982);
          tree(8, 0, 0x89c78b);
          break;
        }
        case 'mountain': {
          const edgeLeft = !neighbor(-1, 0, 'mountain');
          const edgeRight = !neighbor(1, 0, 'mountain');
          const left = edgeLeft ? 2 : 0;
          const right = edgeRight ? 14 : 16;
          const peak = 6 + noise(90) % 3;
          const rise = noise(91) % 2;
          rect(0x7ca67c, left, 12, right - left, 3);
          rect(0x826b58, left, 10, right - left, 3);
          rect(0x9e8369, left, 7, right - left, 4);
          rect(0xbda387, peak - 5, 5 - rise, 10, 4 + rise);
          rect(0xd5c0a3, peak - 3, 3 - rise, 6, 4);
          rect(0xefe0bd, peak - 1, 2 - rise, 3, 3);
          rect(0xf8ebc7, peak, 2 - rise, 1, 2);
          rect(0x8c7663, peak + 2, 6, 2, 4);
          rect(0x7f6d5f, peak + 4, 9, 3, 3);
          rect(0xe4cfaa, peak - 4, 8, 3, 2);
          rect(0x6d604f, peak - 4, 12, 2, 1);
          break;
        }
        case 'road': {
          const connects = (dx: number, dy: number): boolean =>
            neighbor(dx, dy, 'road') || neighbor(dx, dy, 'bridge');
          const left = connects(-1, 0), right = connects(1, 0);
          const up = connects(0, -1), down = connects(0, 1);
          const base = style === 'castle' ? 0x84454a : 0xe7d59d;
          const center = style === 'castle' ? 0xa65758 : 0xf5e7ae;
          rect(base, 3, 3, 10, 10);
          if (left || (!left && !right && !up && !down)) rect(base, 0, 3, 8, 10);
          if (right || (!left && !right && !up && !down)) rect(base, 8, 3, 8, 10);
          if (up) rect(base, 3, 0, 10, 8);
          if (down) rect(base, 3, 8, 10, 8);
          if (left && up && neighbor(-1, -1, 'road')) rect(base, 0, 0, 8, 8);
          if (right && up && neighbor(1, -1, 'road')) rect(base, 8, 0, 8, 8);
          if (left && down && neighbor(-1, 1, 'road')) rect(base, 0, 8, 8, 8);
          if (right && down && neighbor(1, 1, 'road')) rect(base, 8, 8, 8, 8);
          rect(center, 5, 5, 6, 6);
          if (left || (!left && !right && !up && !down)) rect(center, 0, 5, 8, 6);
          if (right || (!left && !right && !up && !down)) rect(center, 8, 5, 8, 6);
          if (up) rect(center, 5, 0, 6, 8);
          if (down) rect(center, 5, 8, 6, 8);
          for (let i = 0; i < 3; i++) {
            const n = noise(i + 50);
            rect(style === 'castle' ? 0xc27b71 : i % 2 ? 0xfaf0bd : 0xd9c38b,
              5 + (n >>> 4) % 6, 5 + ((n >>> 9) % 6), 1, 1);
          }
          break;
        }
        case 'water': {
          rect(0x376f95, 0, 0, 16, 16);
          rect(0x4389a8, 0, 2, 16, 11);
          rect(0x306685, 0, 13, 16, 3);
          if (!neighbor(0, -1, 'water') && !neighbor(0, -1, 'bridge')) {
            rect(0x8c7455, 0, 0, 16, 2);
            rect(0xd4be83, 0, 0, 16, 1);
            for (let bank = 0; bank < 16; bank += 4) {
              const thickness = 1 + noise(bank + 110) % 2;
              rect(0x8c7455, bank, 1, 3, thickness);
              rect(0xbba576, bank, 1, 2, 1);
            }
          }
          if (!neighbor(0, 1, 'water') && !neighbor(0, 1, 'bridge')) {
            rect(0x766e58, 0, 14, 16, 2);
            rect(0xd2bc82, 0, 15, 16, 1);
            for (let bank = 0; bank < 16; bank += 4) {
              const thickness = 1 + noise(bank + 120) % 2;
              rect(0x766e58, bank, 15 - thickness, 3, thickness);
              rect(0xbba576, bank, 14, 2, 1);
            }
          }
          for (let i = 0; i < 8; i++) {
            const n = noise(i + 70);
            const px = (n >>> 4) % 14;
            const py = 3 + ((n >>> 9) % 10);
            rect(i % 3 === 0 ? 0x8dc5c3 : 0x65a9b5, px, py, 1 + (n % 2), 1);
          }
          break;
        }
        case 'bridge': {
          const leftEdge = !neighbor(-1, 0, 'bridge');
          const rightEdge = !neighbor(1, 0, 'bridge');
          const left = leftEdge ? 2 : 0;
          const right = rightEdge ? 14 : 16;
          rect(0x5a7180, 0, 0, 16, 16);
          rect(0x8b6643, left, 0, right - left, 16);
          for (let row = 0; row < 16; row += 4) {
            rect(0xe5c68b, left, row, right - left, 1);
            rect(0xc7a06a, left, row + 1, right - left, 2);
            rect(0x76513a, left, row + 3, right - left, 1);
          }
          if (leftEdge) {
            rect(0x6d5943, 0, 0, 2, 16);
            rect(0xd7bd8c, 0, 0, 1, 16);
          }
          if (rightEdge) {
            rect(0x6d5943, 14, 0, 2, 16);
            rect(0xd7bd8c, 14, 0, 1, 16);
          }
          break;
        }
        case 'house':
          rect(0x71a77a, 1, 13, 15, 2);
          rect(0x69543f, 2, 7, 12, 8);
          rect(0xe1cca0, 3, 7, 10, 7);
          rect(0xf5e5bb, 3, 8, 9, 1);
          rect(0x74503a, 2, 12, 12, 2);
          rect(0x7e4939, 1, 6, 14, 2);
          rect(0xb96549, 2, 4, 12, 2);
          rect(0xce8057, 3, 3, 10, 1);
          rect(0xe9a46c, 5, 2, 6, 1);
          rect(0xf3bd81, 5, 3, 4, 1);
          rect(0x624936, 7, 10, 3, 4);
          rect(0x5e8583, 4, 9, 2, 2);
          rect(0x5e8583, 11, 9, 1, 2);
          rect(0x95816a, 11, 1, 2, 3);
          break;
        case 'fort':
          if (style === 'castle') {
            rect(0x786447, 2, 12, 12, 3);
            rect(0xd0aa5d, 3, 2, 10, 11);
            rect(0x694a32, 4, 3, 8, 9);
            rect(0xb94f46, 5, 4, 6, 6);
            rect(0xe4c273, 4, 9, 8, 2);
            rect(0x6d4c32, 3, 11, 10, 2);
            break;
          }
          rect(0x729e75, 1, 13, 14, 2);
          rect(0x76695a, 2, 6, 12, 8);
          rect(0xd0c3a5, 3, 7, 10, 6);
          rect(0xf2e5c4, 3, 7, 10, 1);
          rect(0x8e8472, 1, 4, 14, 4);
          rect(0xe8dbc0, 2, 4, 3, 2);
          rect(0xe8dbc0, 7, 4, 3, 2);
          rect(0xe8dbc0, 12, 4, 2, 2);
          rect(0x5e5145, 6, 9, 4, 4);
          rect(0xe4d5a4, 11, 1, 1, 3);
          rect(0xc85f49, 12, 1, 3, 2);
          break;
        case 'wall':
        case 'cracked':
          rect(0x786c5b, 0, 0, 16, 16);
          rect(0xd6c6a5, 0, 0, 16, 3);
          rect(0xada18d, 0, 3, 16, 11);
          rect(0x776b5b, 0, 7, 16, 1);
          rect(0x776b5b, 0, 13, 16, 1);
          rect(0xe7d9bb, 0, 3, 16, 1);
          rect(0x776b5b, 5, 4, 1, 3);
          rect(0x776b5b, 11, 8, 1, 5);
          rect(0xcbbda2, 1, 5, 2, 1);
          rect(0xcbbda2, 7, 9, 2, 1);
          if (terrain === 'cracked') {
            rect(0x51483c, 8, 3, 1, 3);
            rect(0x51483c, 6, 6, 3, 1);
            rect(0x51483c, 6, 7, 1, 3);
            rect(0x51483c, 6, 10, 3, 1);
            rect(0x51483c, 8, 11, 1, 3);
          }
          break;
      }
    }
  }
}
