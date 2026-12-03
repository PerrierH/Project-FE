import Phaser from 'phaser';
import { STAT_LABELS } from '../core/leveling';
import type { Stats } from '../core/types';
import { characterById } from '../data/characters';
import { CLASSES, WEAPONS } from '../data/gamedata';
import type { RunState } from '../run/run';
import { MAX_TEAM, aliveUnits, loadRun, makeRosterUnit, recruitCandidates, recruitLevel, saveRun } from '../run/run';
import { ensureAnimations, makeButton, resizeToMenu } from '../ui/helpers';

const STAT_KEYS: Array<keyof Stats> = ['hp', 'str', 'skl', 'spd', 'def', 'lck'];

/** Un voyageur propose de rejoindre l'équipe ; si elle est pleine, il faut remplacer quelqu'un. */
export class RecruitScene extends Phaser.Scene {
  private run!: RunState;
  private charId = '';
  private level = 1;

  constructor() {
    super('recruit');
  }

  create(): void {
    resizeToMenu(this);
    ensureAnimations(this);
    const run = loadRun();
    if (!run) {
      this.scene.start('title', {});
      return;
    }
    this.run = run;

    const candidates = recruitCandidates(run);
    if (candidates.length === 0) {
      run.gold += 40;
      saveRun(run);
      this.showMessage('Personne à recruter ici… mais un marchand vous laisse 40 or.');
      return;
    }
    this.charId = candidates[Math.floor(Math.random() * candidates.length)];
    this.level = recruitLevel(run);
    this.render();
  }

  private render(): void {
    this.children.removeAll(true);
    const { width } = this.scale;
    const cx = width / 2;
    const c = characterById(this.charId);
    const klass = CLASSES[c.klassKey];
    const weapon = WEAPONS[c.weaponKey];
    const recruit = makeRosterUnit(this.charId, this.level);

    this.add.text(cx, 36, '🤝 Un voyageur propose ses services', { fontSize: '24px', fontStyle: 'bold', color: '#e8ecff' }).setOrigin(0.5);

    this.add.sprite(cx, 190, klass.sprite).setOrigin(0.5, 1).setScale(5).play(`${klass.sprite}-idle`);
    this.add
      .text(cx, 205, `${c.name} — ${klass.name} niv. ${this.level}`, { fontSize: '22px', fontStyle: 'bold', color: '#ffdd88' })
      .setOrigin(0.5, 0);
    this.add.text(cx, 238, `« ${c.blurb} »  ·  ${weapon.name}`, { fontSize: '15px', color: '#aabbdd' }).setOrigin(0.5, 0);
    this.add
      .text(cx, 268, STAT_KEYS.map((k) => `${STAT_LABELS[k]} ${recruit.stats[k]}`).join('   '), {
        fontSize: '16px',
        color: '#e8ecff',
      })
      .setOrigin(0.5, 0);

    const alive = aliveUnits(this.run);
    if (alive.length < MAX_TEAM) {
      makeButton(this, cx, 350, `Recruter ${c.name}`, () => this.recruit(null), { width: 360 });
    } else {
      this.add
        .text(cx, 320, `L'équipe est complète (${MAX_TEAM}). Qui remplacer ?`, { fontSize: '16px', color: '#9db8d8' })
        .setOrigin(0.5);
      alive.forEach((u, i) => {
        const name = characterById(u.charId).name;
        makeButton(
          this,
          cx,
          370 + i * 52,
          `Remplacer ${name} (niv. ${u.level})`,
          () => this.recruit(u.charId),
          { width: 420, height: 44, fontSize: '16px' },
        );
      });
    }
    makeButton(this, cx, this.scale.height - 60, 'Refuser et continuer →', () => this.scene.start('runmap'), { width: 360 });
  }

  /** `replacedId` : membre renvoyé de l'équipe si elle était complète. */
  private recruit(replacedId: string | null): void {
    if (replacedId) this.run.roster = this.run.roster.filter((r) => r.charId !== replacedId);
    this.run.roster.push(makeRosterUnit(this.charId, this.level));
    saveRun(this.run);
    this.showMessage(`${characterById(this.charId).name} rejoint l'équipe !`);
  }

  private showMessage(text: string): void {
    this.children.removeAll(true);
    const { width, height } = this.scale;
    this.add
      .text(width / 2, height * 0.38, text, { fontSize: '20px', color: '#e8ecff', align: 'center', wordWrap: { width: 560 } })
      .setOrigin(0.5);
    makeButton(this, width / 2, height * 0.58, 'Continuer →', () => this.scene.start('runmap'), { width: 260 });
  }
}
