import Phaser from 'phaser';
import { ensureAnimations, makeButton, preloadAssets, resizeToMenu } from '../ui/helpers';
import { clearRun, loadProfile, loadRun } from '../run/run';
import { endSandbox } from '../run/sandbox';

export class TitleScene extends Phaser.Scene {
  constructor() {
    super('title');
  }

  preload(): void {
    preloadAssets(this);
  }

  create(data: { message?: string }): void {
    endSandbox();
    resizeToMenu(this);
    ensureAnimations(this);
    const { width } = this.scale;
    const cx = width / 2;

    this.add
      .text(cx, 120, 'PROJECT FE', { fontSize: '52px', fontStyle: 'bold', color: '#e8ecff' })
      .setOrigin(0.5);
    this.add
      .text(cx, 175, 'Un roguelike tactique à la Fire Emblem', { fontSize: '18px', color: '#8899bb' })
      .setOrigin(0.5);

    if (data?.message) {
      this.add
        .text(cx, 240, data.message, { fontSize: '22px', color: '#ffdd88', align: 'center' })
        .setOrigin(0.5);
    }

    const profile = loadProfile();
    this.add
      .text(
        cx,
        300,
        `Runs jouées : ${profile.runsPlayed}   ·   Victoires : ${profile.runsWon}   ·   Combats gagnés : ${profile.battlesWon}`,
        { fontSize: '14px', color: '#667088' },
      )
      .setOrigin(0.5);

    const run = loadRun();
    let y = 380;

    if (run) {
      makeButton(this, cx, y, '▶ Continuer la run', () => this.scene.start('runmap'), { width: 300 });
      y += 64;
      makeButton(
        this,
        cx,
        y,
        '🗑 Abandonner la run',
        () => {
          clearRun();
          this.scene.restart({});
        },
        { width: 300 },
      );
      y += 64;
    }

    makeButton(this, cx, y, '⚔ Nouvelle run', () => this.scene.start('roster'), { width: 300 });
    this.add
      .text(cx, this.scale.height - 40, 'Sauvegarde automatique — état de synchronisation affiché en haut', {
        fontSize: '12px',
        color: '#445066',
      })
      .setOrigin(0.5);
  }
}
