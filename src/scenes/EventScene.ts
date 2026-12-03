import Phaser from 'phaser';
import { randomEvent } from '../data/events';
import { loadRun, saveRun } from '../run/run';
import { makeButton, resizeToMenu } from '../ui/helpers';

/** Événement aléatoire sur la carte : un dilemme, des conséquences. */
export class EventScene extends Phaser.Scene {
  constructor() {
    super('event');
  }

  create(): void {
    resizeToMenu(this);
    const run = loadRun();
    if (!run) {
      this.scene.start('title', {});
      return;
    }
    const event = randomEvent();
    const { width, height } = this.scale;
    const cx = width / 2;

    this.add.text(cx, 90, event.title, { fontSize: '32px', fontStyle: 'bold', color: '#e8ecff' }).setOrigin(0.5);
    this.add
      .text(cx, 170, event.text, { fontSize: '18px', color: '#aabbdd', align: 'center', wordWrap: { width: 560 } })
      .setOrigin(0.5, 0);
    this.add.text(width - 20, 20, `💰 ${run.gold} or`, { fontSize: '16px', color: '#ffcc55' }).setOrigin(1, 0);

    event.choices.forEach((choice, i) => {
      makeButton(
        this,
        cx,
        height * 0.5 + i * 70,
        choice.label,
        () => {
          const result = choice.resolve(run);
          saveRun(run);
          this.showResult(result);
        },
        { width: 600, height: 54, fontSize: '16px', disabled: choice.enabled ? !choice.enabled(run) : false },
      );
    });
  }

  private showResult(result: string): void {
    this.children.removeAll(true);
    const { width, height } = this.scale;
    this.add
      .text(width / 2, height * 0.38, result, { fontSize: '20px', color: '#e8ecff', align: 'center', wordWrap: { width: 560 } })
      .setOrigin(0.5);
    makeButton(this, width / 2, height * 0.58, 'Continuer →', () => this.scene.start('runmap'), { width: 260 });
  }
}
