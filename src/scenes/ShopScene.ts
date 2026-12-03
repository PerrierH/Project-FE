import Phaser from 'phaser';
import type { ShopOffer } from '../data/shop';
import { drawShopStock } from '../data/shop';
import type { RunState } from '../run/run';
import { aliveUnits, loadRun, saveRun } from '../run/run';
import { characterById } from '../data/characters';
import { makeButton, resizeToMenu } from '../ui/helpers';

/** Boutique : on dépense l'or gagné en combat, puis on choisit qui reçoit l'achat. */
export class ShopScene extends Phaser.Scene {
  private run!: RunState;
  private stock: ShopOffer[] = [];
  private sold = new Set<string>();
  private pending: ShopOffer | null = null;
  private message = '';

  constructor() {
    super('shop');
  }

  create(): void {
    resizeToMenu(this);
    const run = loadRun();
    if (!run) {
      this.scene.start('title', {});
      return;
    }
    this.run = run;
    this.stock = drawShopStock();
    this.sold.clear();
    this.pending = null;
    this.message = 'Bienvenue, voyageur !';
    this.render();
  }

  private render(): void {
    this.children.removeAll(true);
    const { width } = this.scale;
    const cx = width / 2;

    this.add.text(cx, 40, '🛒 Boutique', { fontSize: '30px', fontStyle: 'bold', color: '#e8ecff' }).setOrigin(0.5);
    this.add.text(cx, 82, `💰 ${this.run.gold} or   🎖 ${this.run.seals} sceau${this.run.seals > 1 ? 'x' : ''}`, { fontSize: '20px', color: '#ffcc55' }).setOrigin(0.5);
    this.add.text(cx, 112, this.message, { fontSize: '15px', color: '#9db8d8' }).setOrigin(0.5);

    if (this.pending) {
      this.renderRecipients(this.pending, cx);
    } else {
      this.renderStock(cx);
    }
    makeButton(this, cx, this.scale.height - 50, 'Quitter la boutique →', () => this.leave(), { width: 300 });
  }

  private renderStock(cx: number): void {
    this.stock.forEach((offer, i) => {
      const isSold = this.sold.has(offer.id);
      const canPay = this.run.gold >= offer.price;
      makeButton(
        this,
        cx,
        170 + i * 64,
        isSold ? `${offer.label} — vendu` : `${offer.label} — ${offer.price} or`,
        () => {
          if (offer.teamWide) {
            this.run.gold -= offer.price;
            this.message = offer.apply(aliveUnits(this.run)[0], this.run);
            this.sold.add(offer.id);
            saveRun(this.run);
          } else {
            this.pending = offer;
            this.message = 'Qui doit recevoir cet achat ?';
          }
          this.render();
        },
        { width: 620, height: 52, fontSize: '16px', disabled: isSold || !canPay },
      );
    });
  }

  private renderRecipients(offer: ShopOffer, cx: number): void {
    this.add.text(cx, 160, `${offer.label} — ${offer.price} or`, { fontSize: '16px', color: '#e8ecff' }).setOrigin(0.5);
    aliveUnits(this.run).forEach((unit, i) => {
      const name = characterById(unit.charId).name;
      makeButton(
        this,
        cx,
        215 + i * 56,
        `${name} — niv. ${unit.level} — ${unit.currentHp}/${unit.stats.hp} PV`,
        () => {
          this.run.gold -= offer.price;
          const result = offer.apply(unit, this.run);
          this.sold.add(offer.id);
          this.pending = null;
          this.message = `${name} : ${result}`;
          saveRun(this.run);
          this.render();
        },
        { width: 460, height: 46, fontSize: '16px' },
      );
    });
    makeButton(
      this,
      cx,
      215 + aliveUnits(this.run).length * 56 + 10,
      'Annuler',
      () => {
        this.pending = null;
        this.message = '';
        this.render();
      },
      { width: 200, height: 40, fontSize: '15px' },
    );
  }

  private leave(): void {
    saveRun(this.run);
    this.scene.start('runmap');
  }
}
