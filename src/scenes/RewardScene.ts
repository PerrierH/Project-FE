import Phaser from 'phaser';
import { drawBoons, loadRun, saveRun } from '../run/run';
import { ensureAnimations, makeButton, resizeToMenu } from '../ui/helpers';

/** Choix de récompense après un combat gagné. */
export class RewardScene extends Phaser.Scene {
  constructor() {
    super('reward');
  }

  create(data: { gold?: number; seal?: boolean }): void {
    resizeToMenu(this);
    ensureAnimations(this);
    const run = loadRun();
    if (!run) {
      this.scene.start('title', {});
      return;
    }

    const { width, height } = this.scale;
    const cx = width / 2;

    this.add
      .text(cx, height * 0.25, '🏆 Victoire !', { fontSize: '40px', fontStyle: 'bold', color: '#ffdd88' })
      .setOrigin(0.5);
    this.add
      .text(cx, height * 0.25 + 50, 'Choisis une récompense pour ton équipe :', {
        fontSize: '18px',
        color: '#aabbdd',
      })
      .setOrigin(0.5);
    if (data?.gold) {
      this.add
        .text(cx, height * 0.25 + 84, `💰 +${data.gold} or  (total : ${run.gold})`, { fontSize: '18px', color: '#ffcc55' })
        .setOrigin(0.5);
    }
    if (data?.seal) {
      this.add
        .text(cx, height * 0.25 + 112, '🎖 Sceau de maître obtenu !', { fontSize: '18px', color: '#ffee88' })
        .setOrigin(0.5);
    }

    const boons = drawBoons(2);
    boons.forEach((boon, i) => {
      makeButton(
        this,
        cx,
        height * 0.45 + i * 80,
        boon.label,
        () => {
          boon.apply(run);
          saveRun(run);
          this.scene.start('runmap');
        },
        { width: 520, height: 60, fontSize: '17px' },
      );
    });
  }
}
