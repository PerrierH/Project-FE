import Phaser from 'phaser';
import { CHARACTERS } from '../data/characters';
import { CLASSES, WEAPONS } from '../data/gamedata';
import { ensureAnimations, makeButton, resizeToMenu } from '../ui/helpers';
import { startRun } from '../run/run';

const TEAM_SIZE = 5;

/** Écran de préparation : choisis ton équipe avant la run, façon FE. */
export class RosterScene extends Phaser.Scene {
  private selected = new Set<string>();
  private rows = new Map<string, Phaser.GameObjects.Rectangle>();
  private counter!: Phaser.GameObjects.Text;
  private startButton: Phaser.GameObjects.Container | null = null;

  constructor() {
    super('roster');
  }

  create(): void {
    resizeToMenu(this);
    ensureAnimations(this);
    this.selected.clear();
    this.rows.clear();

    const { width } = this.scale;
    const cx = width / 2;

    this.add
      .text(cx, 44, '⚔ Préparation de la run', { fontSize: '30px', fontStyle: 'bold', color: '#e8ecff' })
      .setOrigin(0.5);
    this.counter = this.add
      .text(cx, 84, '', { fontSize: '17px', color: '#ffdd88' })
      .setOrigin(0.5);

    const top = 118;
    const rowH = 36;
    CHARACTERS.forEach((c, i) => {
      const y = top + i * rowH;
      const klass = CLASSES[c.klassKey];
      const weapon = WEAPONS[c.weaponKey];

      const row = this.add
        .rectangle(cx, y, width - 80, rowH - 8, 0x1c2238, 0.9)
        .setStrokeStyle(2, 0x333a55)
        .setInteractive({ useHandCursor: true });
      this.rows.set(c.id, row);

      const sprite = this.add.sprite(70, y + 8, klass.sprite).setOrigin(0.5, 1).setScale(klass.frameH === 32 ? 1.1 : 1.8);
      sprite.play(`${klass.sprite}-idle`);

      this.add.text(105, y - 15, `${c.name} — ${klass.name}`, {
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#e8ecff',
      });
      this.add.text(105, y + 1, `${weapon.name} · ${c.blurb}`, { fontSize: '11px', color: '#8899bb' });
      this.add.text(
        width - 330,
        y - 9,
        `PV ${c.baseStats.hp}  For ${c.baseStats.str}  Comp ${c.baseStats.skl}  Vit ${c.baseStats.spd}  Déf ${c.baseStats.def}  Chc ${c.baseStats.lck}`,
        { fontSize: '12px', color: '#aabbdd' },
      );

      row.on('pointerdown', () => this.toggle(c.id));
    });

    makeButton(this, 120, this.scale.height - 50, '← Retour', () => this.scene.start('title', {}), {
      width: 170,
      height: 40,
    });

    this.refresh();
  }

  private toggle(id: string): void {
    if (this.selected.has(id)) this.selected.delete(id);
    else if (this.selected.size < TEAM_SIZE) this.selected.add(id);
    this.refresh();
  }

  private refresh(): void {
    this.counter.setText(`Équipe : ${this.selected.size}/${TEAM_SIZE}`);
    for (const [id, row] of this.rows) {
      const on = this.selected.has(id);
      row.setFillStyle(on ? 0x27456c : 0x1c2238, 0.95);
      row.setStrokeStyle(2, on ? 0x66aaff : 0x333a55);
    }
    this.startButton?.destroy();
    const ready = this.selected.size === TEAM_SIZE;
    this.startButton = makeButton(
      this,
      this.scale.width - 170,
      this.scale.height - 50,
      ready ? '▶ Lancer la run' : `Choisis ${TEAM_SIZE} unités`,
      () => {
        if (!ready) return;
        startRun([...this.selected]);
        this.scene.start('runmap');
      },
      { width: 230, height: 44, disabled: !ready },
    );
  }
}
