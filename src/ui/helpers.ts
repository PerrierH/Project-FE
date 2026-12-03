import Phaser from 'phaser';
import { CLASSES } from '../data/gamedata';
import { MAPS } from '../data/maps';

/** Classes disposant d'une feuille de marche (32×32, 4 images par direction : gauche, bas, haut). */
export const WALK_SPRITES = new Set(['lord', 'cavalier', 'fighter', 'archer', 'myrmidon', 'soldier', 'brigand', 'mage', 'sage', 'cleric', 'bishop']);

/** Charge toutes les textures du jeu (une seule fois, depuis la scène titre). */
export function preloadAssets(scene: Phaser.Scene): void {
  for (const map of Object.values(MAPS)) {
    if (!scene.textures.exists(map.image)) {
      scene.load.image(map.image, `sprites/${map.image}.png`);
    }
  }
  for (const klass of Object.values(CLASSES)) {
    const frameConfig = { frameWidth: 16, frameHeight: klass.frameH };
    if (!scene.textures.exists(klass.sprite)) {
      scene.load.spritesheet(klass.sprite, `sprites/${klass.sprite}-stand.png`, frameConfig);
    }
    if (!scene.textures.exists(`${klass.sprite}-enemy`)) {
      scene.load.spritesheet(`${klass.sprite}-enemy`, `sprites/${klass.sprite}-stand-enemy.png`, frameConfig);
    }
    if (WALK_SPRITES.has(klass.sprite)) {
      for (const suffix of ['', '-enemy']) {
        const key = `${klass.sprite}${suffix}-walk`;
        if (!scene.textures.exists(key)) {
          scene.load.spritesheet(key, `sprites/${klass.sprite}-walk${suffix}.png`, { frameWidth: 32, frameHeight: 32 });
        }
      }
    }
  }
}

/** Taille du canvas pour les scènes de menu (les combats s'adaptent à la carte). */
export const MENU_WIDTH = 720;
export const MENU_HEIGHT = 744;

export function resizeToMenu(scene: Phaser.Scene): void {
  if (scene.scale.width !== MENU_WIDTH || scene.scale.height !== MENU_HEIGHT) {
    scene.scale.resize(MENU_WIDTH, MENU_HEIGHT);
  }
}

/** Crée les animations idle si nécessaire (globales au jeu). */
export function ensureAnimations(scene: Phaser.Scene): void {
  for (const klass of Object.values(CLASSES)) {
    for (const variant of [klass.sprite, `${klass.sprite}-enemy`]) {
      const key = `${variant}-idle`;
      if (!scene.anims.exists(key)) {
        scene.anims.create({
          key,
          frames: scene.anims.generateFrameNumbers(variant, { frames: [0, 1, 2, 1] }),
          frameRate: 4,
          repeat: -1,
        });
      }
      if (WALK_SPRITES.has(klass.sprite)) {
        const walk = `${variant}-walk`;
        const dirs: Array<[string, number]> = [['l', 0], ['d', 4], ['u', 8]];
        for (const [dir, first] of dirs) {
          if (scene.anims.exists(`${walk}-${dir}`)) continue;
          scene.anims.create({
            key: `${walk}-${dir}`,
            frames: scene.anims.generateFrameNumbers(walk, { start: first, end: first + 3 }),
            frameRate: 12,
            repeat: -1,
          });
        }
      }
    }
  }
}

export interface ButtonOptions {
  width?: number;
  height?: number;
  fontSize?: string;
  disabled?: boolean;
}

/** Bouton texte simple réutilisable. */
export function makeButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  onClick: () => void,
  opts: ButtonOptions = {},
): Phaser.GameObjects.Container {
  const width = opts.width ?? 240;
  const height = opts.height ?? 44;
  const container = scene.add.container(x, y);
  const bg = scene.add
    .rectangle(0, 0, width, height, opts.disabled ? 0x2a2a38 : 0x27335c, 1)
    .setStrokeStyle(2, opts.disabled ? 0x44445a : 0x5a6ea0);
  const text = scene.add
    .text(0, 0, label, {
      fontSize: opts.fontSize ?? '18px',
      color: opts.disabled ? '#777788' : '#e8ecff',
    })
    .setOrigin(0.5);
  container.add([bg, text]);
  if (!opts.disabled) {
    bg.setInteractive({ useHandCursor: true });
    bg.on('pointerover', () => bg.setFillStyle(0x3a4a7a));
    bg.on('pointerout', () => bg.setFillStyle(0x27335c));
    bg.on('pointerdown', onClick);
  }
  return container;
}
