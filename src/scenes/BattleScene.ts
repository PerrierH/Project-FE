import Phaser from 'phaser';
import type { Item, Unit } from '../core/types';
import type { GameMap } from '../core/grid';
import { attackRange, inBounds, manhattan, movementRange, pathTo, terrainAt } from '../core/grid';
import { forecast, healAmount, isEffective, resolveCombat } from '../core/combat';
import { XP_PER_LEVEL, describeGains, grantXp, xpForFight } from '../core/leveling';
import type { LevelUp } from '../core/leveling';
import { decideAction } from '../core/ai';
import { createMap, mapById } from '../data/maps';
import type { MapDef } from '../data/maps';
import { WALK_SPRITES, ensureAnimations, preloadAssets } from '../ui/helpers';
import { showStatSheet } from '../ui/statSheet';
import { drawSandboxTerrain } from '../ui/sandboxTerrain';
import type { BattleState, NodeType, RunState } from '../run/run';
import { isSandbox, resetSandbox } from '../run/sandbox';
import {
  addStats,
  applyBattleOutcome,
  battleGold,
  canPromote,
  clearRun,
  hasRelic,
  loadProfile,
  loadRun,
  promote,
  relicStatBonus,
  relicXpMultiplier,
  rosterClass,
  rosterWeapon,
  saveProfile,
  saveRun,
  subStats,
} from '../run/run';

export const TILE = 48;
const UI_HEIGHT = 120;

export interface BattleSetup {
  players: Unit[];
  enemies: Unit[];
  nodeType: NodeType;
  mapId: string;
  floor: number;
  snapshot?: BattleState;
  generatedMap?: MapDef;
}

type Phase =
  | { kind: 'idle' }
  | { kind: 'unitSelected'; unit: Unit; moveTiles: Map<string, number>; attackTiles: Set<string> }
  | { kind: 'menu'; unit: Unit; origin: { x: number; y: number }; targets: Unit[] }
  | { kind: 'itemSelect'; unit: Unit; origin: { x: number; y: number }; targets: Unit[] }
  | { kind: 'targetSelect'; unit: Unit; origin: { x: number; y: number }; targets: Unit[] }
  | { kind: 'busy' }
  | { kind: 'enemyTurn' }
  | { kind: 'gameOver'; victory: boolean };

export class BattleScene extends Phaser.Scene {
  private map!: GameMap;
  private units: Unit[] = [];
  private phase: Phase = { kind: 'idle' };
  private turn = 1;
  private side: BattleState['side'] = 'player';

  private tileLayer!: Phaser.GameObjects.Graphics;
  private crackMarks = new Map<string, Phaser.GameObjects.Rectangle>();
  private sandboxTerrain?: Phaser.GameObjects.Graphics;
  private highlightLayer!: Phaser.GameObjects.Graphics;
  private unitSprites = new Map<string, Phaser.GameObjects.Container>();
  private infoText!: Phaser.GameObjects.Text;
  private forecastText!: Phaser.GameObjects.Text;
  private logText!: Phaser.GameObjects.Text;
  private logLines: string[] = [];
  private hoverTile = { x: -1, y: -1 };
  private turnText!: Phaser.GameObjects.Text;
  private banner!: Phaser.GameObjects.Text;
  private menu: Phaser.GameObjects.Container | null = null;
  private nodeType: NodeType = 'combat';
  private floor = 0;
  private mapDef!: MapDef;

  constructor() {
    super('battle');
  }

  preload(): void {
    preloadAssets(this);
  }

  create(data: BattleSetup): void {
    ensureAnimations(this);

    if (data.generatedMap && (data.mapId !== data.generatedMap.id || !data.generatedMap.proceduralStyle)) {
      throw new Error('Carte générée incompatible avec le combat.');
    }
    this.mapDef = data.generatedMap ?? mapById(data.mapId);
    this.map = data.snapshot?.map ?? createMap(this.mapDef);
    // Adapte le canvas aux dimensions de la carte.
    this.scale.resize(this.map.width * TILE, this.map.height * TILE + UI_HEIGHT);
    this.units = data.snapshot?.units ?? [...data.players, ...data.enemies];
    this.nodeType = data.nodeType;
    this.floor = data.floor;
    this.phase = { kind: 'idle' };
    this.turn = data.snapshot?.turn ?? 1;
    this.side = data.snapshot?.side ?? 'player';
    this.hoverTile = { x: -1, y: -1 };
    this.menu = null;
    this.unitSprites.clear();

    this.tileLayer = this.add.graphics();
    this.drawMap();
    this.highlightLayer = this.add.graphics();

    for (const unit of this.units) {
      if (unit.currentHp > 0) this.createUnitSprite(unit);
    }

    this.createUi();
    this.logLines = data.snapshot?.logs ?? [];
    this.logText.setText(this.logLines.join('\n'));
    this.setupInput();
    if (this.checkGameEnd()) return;
    if (this.side === 'enemy') {
      this.startEnemyTurn();
      return;
    }
    if (data.snapshot?.pendingMove) {
      const { unitId, origin } = data.snapshot.pendingMove;
      const unit = this.units.find((u) => u.id === unitId && u.team === 'player' && u.currentHp > 0 && !u.hasActed);
      if (!unit) throw new Error('Unité du déplacement sauvegardé introuvable.');
      this.openActionMenu(unit, origin, this.enemiesInWeaponRange(unit));
      return;
    }
    this.saveBattle();
    this.showBanner(`Tour ${this.turn} — Phase joueur`, 0x4da6ff);
  }

  private saveBattle(run: RunState | null = loadRun()): void {
    if (!run?.pendingNodeId) throw new Error('Impossible de sauvegarder un combat sans nœud actif.');
    const pendingMove = this.phase.kind === 'menu'
      ? { unitId: this.phase.unit.id, origin: { ...this.phase.origin } }
      : undefined;
    const playersRemaining = this.units.some((u) => u.team === 'player' && u.currentHp > 0 && !u.hasActed);
    run.battle = {
      nodeId: run.pendingNodeId,
      mapId: this.mapDef.id,
      map: this.map,
      units: this.units,
      turn: this.turn,
      side: this.side === 'enemy' || !playersRemaining ? 'enemy' : 'player',
      pendingMove,
      logs: [...this.logLines],
    };
    saveRun(run);
  }

  // ---------- Rendu ----------

  private drawMap(): void {
    if (this.mapDef.id === 'sandbox' || this.mapDef.proceduralStyle) {
      this.sandboxTerrain = this.add.graphics().setDepth(-1);
      drawSandboxTerrain(this.sandboxTerrain, this.map, TILE, this.mapDef.proceduralStyle);
      this.add.rectangle(0, 0, this.map.width * TILE, this.map.height * TILE, 0x172b32, 0.18)
        .setOrigin(0).setDepth(-0.5);
    } else {
      this.sandboxTerrain = undefined;
      this.add.image(0, 0, this.mapDef.image).setOrigin(0).setScale(TILE / 16).setDepth(-1);
    }
    // Quadrillage discret pour lire les cases.
    this.tileLayer.clear();
    this.tileLayer.lineStyle(1, 0x000000, 0.12);
    for (let x = 0; x <= this.map.width; x++) {
      this.tileLayer.lineBetween(x * TILE, 0, x * TILE, this.map.height * TILE);
    }
    for (let y = 0; y <= this.map.height; y++) {
      this.tileLayer.lineBetween(0, y * TILE, this.map.width * TILE, y * TILE);
    }
    // Repère des murs fissurés (cassables depuis une case adjacente).
    this.crackMarks.clear();
    for (let y = 0; y < this.map.height; y++) {
      for (let x = 0; x < this.map.width; x++) {
        if (this.map.tiles[y][x] !== 'cracked') continue;
        const mark = this.add
          .rectangle(x * TILE + TILE / 2, y * TILE + TILE / 2, TILE - 6, TILE - 6, 0xffaa33, 0.18)
          .setStrokeStyle(2, 0xffaa33, 0.9)
          .setDepth(0);
        this.crackMarks.set(`${x},${y}`, mark);
      }
    }
  }

  private createUnitSprite(unit: Unit): void {
    const container = this.add.container(0, 0);
    // Ombre colorée aux pieds pour identifier l'équipe d'un coup d'œil.
    const teamMark = this.add
      .ellipse(0, TILE * 0.36, TILE * 0.72, TILE * 0.26, unit.team === 'player' ? 0x3366ee : 0xdd2222, 0.55)
      .setStrokeStyle(1.5, unit.team === 'player' ? 0x99bbff : 0xff9999, 0.9);
    // Sprite GBA ×3, pieds alignés sur le bas de la case (les montés dépassent vers le haut).
    const variant = unit.team === 'enemy' ? `${unit.klass.sprite}-enemy` : unit.klass.sprite;
    const sprite = this.add
      .sprite(0, TILE * 0.46, variant)
      .setOrigin(0.5, 1)
      .setScale(3)
      .setName('body');
    sprite.play(`${variant}-idle`);
    if (unit.team === 'enemy') sprite.setFlipX(true);
    const hpBg = this.add.rectangle(0, TILE * 0.44, TILE * 0.7, 5, 0x222222);
    const hpBar = this.add
      .rectangle(-TILE * 0.35, TILE * 0.44, TILE * 0.7, 5, 0x44ee66)
      .setOrigin(0, 0.5);
    hpBar.setName('hp');
    container.add([teamMark, sprite, hpBg, hpBar]);
    if (unit.klass.promoted) {
      container.add(
        this.add.text(-TILE * 0.42, -TILE * 0.5, '★', { fontSize: '14px', color: '#ffdd55', stroke: '#000000', strokeThickness: 3 }),
      );
    }
    this.unitSprites.set(unit.id, container);
    this.syncUnitSprite(unit);
  }

  private syncUnitSprite(unit: Unit): void {
    const sprite = this.unitSprites.get(unit.id);
    if (!sprite) return;
    if (unit.currentHp <= 0) {
      this.unitSprites.delete(unit.id);
      this.tweens.add({
        targets: sprite,
        alpha: 0,
        y: sprite.y - 12,
        duration: 500,
        onComplete: () => sprite.destroy(),
      });
      return;
    }
    this.restoreFacing(unit);
    sprite.setPosition(unit.x * TILE + TILE / 2, unit.y * TILE + TILE / 2);
    const hpBar = sprite.getByName('hp') as Phaser.GameObjects.Rectangle;
    const ratio = unit.currentHp / unit.stats.hp;
    hpBar.setScale(ratio, 1);
    hpBar.fillColor = ratio > 0.5 ? 0x44ee66 : ratio > 0.25 ? 0xeecc44 : 0xee4444;
    sprite.setAlpha(unit.hasActed && unit.team === 'player' ? 0.45 : 1);
  }

  private drawHighlights(): void {
    this.highlightLayer.clear();
    if (this.phase.kind === 'unitSelected') {
      for (const key of this.phase.attackTiles) {
        const [x, y] = key.split(',').map(Number);
        this.highlightLayer.fillStyle(0xff3333, 0.35);
        this.highlightLayer.fillRect(x * TILE, y * TILE, TILE, TILE);
      }
      for (const key of this.phase.moveTiles.keys()) {
        const [x, y] = key.split(',').map(Number);
        this.highlightLayer.fillStyle(0x3388ff, 0.45);
        this.highlightLayer.fillRect(x * TILE, y * TILE, TILE, TILE);
      }
    } else if (this.phase.kind === 'targetSelect') {
      for (const target of this.phase.targets) {
        this.highlightLayer.lineStyle(3, 0xff2222, 1);
        this.highlightLayer.strokeRect(target.x * TILE + 2, target.y * TILE + 2, TILE - 4, TILE - 4);
      }
    }
  }

  private createUi(): void {
    const uiY = this.map.height * TILE;
    this.add.rectangle(0, uiY, this.map.width * TILE, UI_HEIGHT, 0x14141e).setOrigin(0);
    this.turnText = this.add.text(12, uiY + 8, '', { fontSize: '14px', color: '#88aaff' });
    if (isSandbox()) {
      this.add.text(this.map.width * TILE - 12, uiY + 8, 'Quitter le combat', {
        fontSize: '14px', color: '#ffdd88', backgroundColor: '#27335c', padding: { x: 8, y: 4 },
      }).setOrigin(1, 0).setInteractive({ useHandCursor: true }).on('pointerdown', () => {
        if (this.phase.kind === 'busy' || this.phase.kind === 'enemyTurn' || this.phase.kind === 'gameOver') return;
        const run = loadRun();
        if (!run) throw new Error('La sandbox ne contient aucune équipe.');
        run.pendingNodeId = null;
        delete run.battle;
        saveRun(run);
        this.scene.start('sandbox');
      });
    }
    this.infoText = this.add.text(12, uiY + 30, '', { fontSize: '13px', color: '#ffffff', lineSpacing: 4 });
    this.forecastText = this.add
      .text(380, uiY + 30, '', { fontSize: '13px', color: '#ffdd88', lineSpacing: 4 })
      .setWordWrapWidth(this.map.width * TILE - 392);
    this.logText = this.add
      .text(380, uiY + 8, '', { fontSize: '12px', color: '#9db8d8', lineSpacing: 2 })
      .setWordWrapWidth(this.map.width * TILE - 392);
    this.logLines = [];
    this.add.text(12, uiY + UI_HEIGHT - 20, 'Clic droit : annuler / fiche d\'une unité (ou touche I)  ·  survolez un ennemi encadré pour la prévision', {
      fontSize: '11px',
      color: '#667088',
    });
    this.banner = this.add
      .text(this.map.width * TILE * 0.5, this.map.height * TILE * 0.5, '', {
        fontSize: '32px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: '#000000aa',
        padding: { x: 24, y: 12 },
      })
      .setOrigin(0.5)
      .setDepth(10)
      .setVisible(false);
    this.updateTurnText();
  }

  private updateTurnText(): void {
    const remaining = this.units.filter((u) => u.team === 'player' && u.currentHp > 0 && !u.hasActed).length;
    this.turnText.setText(`Tour ${this.turn} — à jouer : ${remaining}`);
  }

  private showBanner(message: string, _tint: number, onDone?: () => void): void {
    this.banner.setText(message).setVisible(true).setAlpha(0);
    this.tweens.add({
      targets: this.banner,
      alpha: 1,
      duration: 250,
      yoyo: true,
      hold: 700,
      onComplete: () => {
        this.banner.setVisible(false);
        onDone?.();
      },
    });
  }

  // ---------- Entrées ----------

  private setupInput(): void {
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      const x = Math.floor(pointer.worldX / TILE);
      const y = Math.floor(pointer.worldY / TILE);
      if (pointer.rightButtonDown()) {
        if (this.phase.kind === 'idle' && this.unitAt(x, y)) this.openStatSheet(x, y);
        else this.cancel();
        return;
      }
      if (x < 0 || y < 0 || x >= this.map.width || y >= this.map.height) return;
      this.handleClick(x, y);
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      const x = Math.floor(pointer.worldX / TILE);
      const y = Math.floor(pointer.worldY / TILE);
      this.handleHover(x, y);
    });

    this.input.mouse?.disableContextMenu();
    this.input.keyboard?.on('keydown-I', () => {
      if (this.phase.kind === 'idle' || this.phase.kind === 'unitSelected') this.openStatSheet(this.hoverTile.x, this.hoverTile.y);
    });
  }

  private openStatSheet(x: number, y: number): void {
    const unit = this.unitAt(x, y);
    if (!unit) return;
    showStatSheet(this, {
      name: unit.name,
      team: unit.team,
      klass: unit.klass,
      level: unit.level,
      xp: unit.xp,
      currentHp: unit.currentHp,
      stats: unit.stats,
      weapon: unit.weapon,
      items: unit.items,
      promoted: unit.klass.promoted,
      showGrowths: unit.team === 'player',
    });
  }

  private cancel(): void {
    if (this.phase.kind === 'unitSelected') {
      this.phase = { kind: 'idle' };
      this.drawHighlights();
    } else if (this.phase.kind === 'menu') {
      this.cancelMove();
    } else if (this.phase.kind === 'itemSelect' || this.phase.kind === 'targetSelect') {
      // Retour au menu d'action.
      const { unit, origin, targets } = this.phase;
      this.forecastText.setText('');
      this.logText.setVisible(true);
      this.openActionMenu(unit, origin, targets);
    }
  }

  /** Annule le déplacement : l'unité revient à sa case d'origine, re-sélectionnée. */
  private cancelMove(): void {
    if (this.phase.kind !== 'menu') return;
    const { unit, origin } = this.phase;
    this.closeMenu();
    unit.x = origin.x;
    unit.y = origin.y;
    this.syncUnitSprite(unit);
    this.phase = { kind: 'idle' };
    this.saveBattle();
    this.trySelectUnit(unit.x, unit.y);
  }

  private handleHover(x: number, y: number): void {
    this.hoverTile = { x, y };
    if (x < 0 || y < 0 || x >= this.map.width || y >= this.map.height) {
      this.infoText.setText('');
      return;
    }
    const unit = this.unitAt(x, y);
    const t = terrainAt(this.map, x, y);
    const lines = [`${t.name}  (évit. +${t.avoidBonus}, déf. +${t.defBonus})`];
    if (unit) {
      lines.unshift(
        `${unit.name} — ${unit.klass.name} niv. ${unit.level}${unit.team === 'player' ? ` (XP ${unit.xp}/${XP_PER_LEVEL})` : ''}  PV ${unit.currentHp}/${unit.stats.hp}`,
        `${unit.weapon.name}  For ${unit.stats.str}  Comp ${unit.stats.skl}  Vit ${unit.stats.spd}  Déf ${unit.stats.def}` +
          (unit.items.length > 0 ? `  ·  ${unit.items.map((i) => `${i.name} (${i.uses})`).join(', ')}` : ''),
      );
    }
    this.infoText.setText(lines.join('\n'));

    // Prévision de combat pendant la sélection de cible.
    if (this.phase.kind === 'targetSelect' && unit && this.phase.targets.includes(unit)) {
      const me = this.phase.unit;
      const f = forecast(this.map, me, unit);
      const counter = f.canCounter ? forecast(this.map, unit, me) : null;
      const defAfter = Math.max(0, unit.currentHp - f.damage * (f.doubles ? 2 : 1));
      const atkAfter = counter
        ? Math.max(0, me.currentHp - counter.damage * (counter.doubles ? 2 : 1))
        : me.currentHp;
      this.logText.setVisible(false);
      this.forecastText.setText(
        [
          `⚔ ${me.name} attaque ${unit.name}`,
          `Dégâts ${f.damage}${f.doubles ? ' ×2' : ''}${isEffective(me, unit) ? ' (efficace !)' : ''}  Préc. ${f.hit}%  Crit. ${f.crit}%`,
          counter
            ? `Riposte : ${counter.damage}${counter.doubles ? ' ×2' : ''}${isEffective(unit, me) ? ' (efficace !)' : ''} dégâts à ${counter.hit}%`
            : 'Pas de riposte possible',
          `PV : ${unit.name} ${unit.currentHp}→${defAfter}  ·  ${me.name} ${me.currentHp}→${atkAfter}`,
        ].join('\n'),
      );
    } else if (this.phase.kind !== 'targetSelect') {
      this.forecastText.setText('');
      this.logText.setVisible(true);
    }
  }

  private handleClick(x: number, y: number): void {
    switch (this.phase.kind) {
      case 'idle':
        this.trySelectUnit(x, y);
        break;
      case 'unitSelected':
        this.tryMoveOrAttackFrom(x, y);
        break;
      case 'targetSelect':
        this.tryAttackTarget(x, y);
        break;
      case 'menu':
      case 'itemSelect':
        // Les clics passent par les boutons du menu.
        break;
      default:
        break;
    }
  }

  private trySelectUnit(x: number, y: number): void {
    const unit = this.unitAt(x, y);
    if (!unit || unit.team !== 'player' || unit.hasActed || unit.currentHp <= 0) return;
    const moveTiles = movementRange(this.map, unit, this.units);
    moveTiles.set(`${unit.x},${unit.y}`, 0);
    const attackTiles = attackRange(this.map, unit, moveTiles.keys());
    this.phase = { kind: 'unitSelected', unit, moveTiles, attackTiles };
    this.drawHighlights();
  }

  private tryMoveOrAttackFrom(x: number, y: number): void {
    if (this.phase.kind !== 'unitSelected') return;
    const { unit, moveTiles } = this.phase;
    const key = `${x},${y}`;

    const clicked = this.unitAt(x, y);
    if (clicked && clicked.team === 'player' && clicked !== unit && !clicked.hasActed) {
      // Re-sélection d'une autre unité.
      this.phase = { kind: 'idle' };
      this.trySelectUnit(x, y);
      return;
    }

    if (!moveTiles.has(key)) {
      this.cancel();
      return;
    }

    const origin = { x: unit.x, y: unit.y };
    const path = pathTo(this.map, unit, this.units, x, y);
    this.phase = { kind: 'busy' };
    this.highlightLayer.clear();
    this.animateMove(unit, path, () => {
      unit.x = x;
      unit.y = y;
      this.syncUnitSprite(unit);
      const targets = this.enemiesInWeaponRange(unit);
      this.openActionMenu(unit, origin, targets);
    });
  }

  private tryAttackTarget(x: number, y: number): void {
    if (this.phase.kind !== 'targetSelect') return;
    const { unit, targets } = this.phase;
    const clicked = this.unitAt(x, y);
    if (clicked && targets.includes(clicked)) {
      this.phase = { kind: 'busy' };
      this.highlightLayer.clear();
      this.forecastText.setText('');
      this.logText.setVisible(true);
      this.playCombat(unit, clicked, () => this.finishAction(unit));
    }
    // Clic ailleurs : on reste en sélection de cible (clic droit pour revenir au menu).
  }

  // ---------- Menu d'action ----------

  private closeMenu(): void {
    this.menu?.destroy();
    this.menu = null;
  }

  private buildMenu(
    unit: Unit,
    entries: Array<{ label: string; onClick: () => void }>,
  ): void {
    this.closeMenu();
    const WIDTH = 150;
    const ROW = 28;
    const height = entries.length * ROW + 8;

    let px = (unit.x + 1) * TILE + 8;
    if (px + WIDTH > this.map.width * TILE - 4) px = unit.x * TILE - WIDTH - 8;
    let py = unit.y * TILE - 8;
    py = Math.max(4, Math.min(py, this.map.height * TILE - height - 4));

    this.menu = this.add.container(px, py).setDepth(20);
    const bg = this.add
      .rectangle(0, 0, WIDTH, height, 0x1c2238, 0.96)
      .setOrigin(0)
      .setStrokeStyle(2, 0x5a6ea0);
    this.menu.add(bg);

    entries.forEach((entry, i) => {
      const row = this.add
        .rectangle(4, 4 + i * ROW, WIDTH - 8, ROW - 2, 0x1c2238, 0)
        .setOrigin(0)
        .setInteractive({ useHandCursor: true });
      const label = this.add.text(14, 4 + i * ROW + 5, entry.label, { fontSize: '14px', color: '#e8ecff' });
      row.on('pointerover', () => row.setFillStyle(0x3a4a7a, 1));
      row.on('pointerout', () => row.setFillStyle(0x1c2238, 0));
      row.on(
        'pointerdown',
        (pointer: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
          // Empêche le clic d'atteindre la carte sous le menu.
          event.stopPropagation();
          if (pointer.rightButtonDown()) return;
          entry.onClick();
        },
      );
      this.menu!.add([row, label]);
    });
  }

  private openActionMenu(unit: Unit, origin: { x: number; y: number }, targets: Unit[]): void {
    this.phase = { kind: 'menu', unit, origin, targets };
    this.saveBattle();
    this.highlightLayer.clear();
    this.drawHighlights();

    const entries: Array<{ label: string; onClick: () => void }> = [];
    if (targets.length > 0) {
      entries.push({
        label: '⚔ Attaquer',
        onClick: () => {
          this.closeMenu();
          this.phase = { kind: 'targetSelect', unit, origin, targets };
          this.drawHighlights();
        },
      });
    }
    if (unit.weapon.type === 'staff') {
      for (const ally of this.units) {
        if (ally === unit || ally.team !== unit.team || ally.currentHp <= 0 || ally.currentHp >= ally.stats.hp) continue;
        const d = manhattan(unit, ally);
        if (d < unit.weapon.minRange || d > unit.weapon.maxRange) continue;
        entries.push({ label: `💚 Soigner ${ally.name}`, onClick: () => this.healAlly(unit, ally) });
      }
    }
    if (unit.items.some((i) => i.uses > 0)) {
      entries.push({
        label: '🎒 Objet',
        onClick: () => this.openItemMenu(unit, origin, targets),
      });
    }
    if (unit.team === 'player' && this.canPromoteUnit(unit)) {
      entries.push({ label: '⭐ Promouvoir', onClick: () => this.promoteUnit(unit) });
    }
    if (unit.team === 'player') {
      const crack = this.adjacentCrackedWall(unit);
      if (crack) {
        entries.push({
          label: '🔨 Briser le mur',
          onClick: () => {
            this.closeMenu();
            this.breakWall(unit, crack);
          },
        });
      }
    }
    entries.push({
      label: '⏳ Attendre',
      onClick: () => {
        this.closeMenu();
        this.finishAction(unit);
      },
    });
    entries.push({ label: '✖ Annuler', onClick: () => this.cancelMove() });

    this.buildMenu(unit, entries);
  }

  private adjacentCrackedWall(unit: Unit): { x: number; y: number } | undefined {
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dx, dy] of dirs) {
      const x = unit.x + dx;
      const y = unit.y + dy;
      if (inBounds(this.map, x, y) && this.map.tiles[y][x] === 'cracked') return { x, y };
    }
    return undefined;
  }

  /** Brise un mur fissuré : la case devient franchissable et l'action de l'unité est consommée. */
  private breakWall(unit: Unit, wall: { x: number; y: number }): void {
    this.map.tiles[wall.y][wall.x] = 'plain';
    const key = `${wall.x},${wall.y}`;
    this.crackMarks.get(key)?.destroy();
    this.crackMarks.delete(key);
    for (const o of this.mapDef.breakOpens?.[key] ?? []) this.map.tiles[o.y][o.x] = 'bridge';
    if (this.sandboxTerrain) drawSandboxTerrain(this.sandboxTerrain, this.map, TILE, this.mapDef.proceduralStyle);
    const cx = wall.x * TILE + TILE / 2;
    const cy = wall.y * TILE + TILE / 2;
    for (let i = 0; i < 8; i++) {
      const dust = this.add.circle(cx, cy, 5, 0xddccaa, 0.8).setDepth(6);
      this.tweens.add({
        targets: dust,
        x: cx + Phaser.Math.Between(-26, 26),
        y: cy + Phaser.Math.Between(-26, 26),
        alpha: 0,
        duration: 450,
        onComplete: () => dust.destroy(),
      });
    }
    this.addLog(`🔨 ${unit.name} brise le mur !`);
    this.floatText(unit, '🔨 Mur brisé !', '#ffcc66', 16);
    this.finishAction(unit);
  }

  private canPromoteUnit(unit: Unit): boolean {
    const run = loadRun();
    const r = run?.roster.find((m) => m.charId === unit.id);
    return !!run && !!r && canPromote(run, { ...r, level: unit.level });
  }

  /** Utilise un Sceau de maître en plein combat : la promotion consomme l'action de l'unité. */
  private promoteUnit(unit: Unit): void {
    const run = loadRun();
    const r = run?.roster.find((m) => m.charId === unit.id);
    if (!run || !r) return;
    // Le roster est resynchronisé sur l'état du combat avant la promotion.
    const bonus = relicStatBonus(run);
    r.stats = subStats(unit.stats, bonus);
    r.currentHp = unit.currentHp;
    r.level = unit.level;
    r.xp = unit.xp;
    const message = promote(run, r);
    unit.klass = rosterClass(r);
    unit.weapon = rosterWeapon(r);
    unit.stats = addStats(r.stats, bonus);
    unit.currentHp = r.currentHp;
    unit.level = r.level;
    unit.xp = r.xp;
    this.unitSprites.get(unit.id)?.destroy();
    this.createUnitSprite(unit);

    this.addLog(`⭐ ${message}`);
    this.floatText(unit, '⭐ PROMOTION !', '#ffdd55', 18);
    this.finishAction(unit, run);
  }

  private openItemMenu(unit: Unit, origin: { x: number; y: number }, targets: Unit[]): void {
    this.phase = { kind: 'itemSelect', unit, origin, targets };
    const entries = unit.items
      .filter((item) => item.uses > 0)
      .map((item) => ({
        label: `${item.name} (${item.uses})`,
        onClick: () => this.useItem(unit, item),
      }));
    entries.push({ label: '← Retour', onClick: () => this.openActionMenu(unit, origin, targets) });
    this.buildMenu(unit, entries);
  }

  private useItem(unit: Unit, item: Item): void {
    this.closeMenu();
    const healed = Math.min(item.heals, unit.stats.hp - unit.currentHp);
    unit.currentHp += healed;
    item.uses--;
    if (item.uses <= 0) unit.items = unit.items.filter((i) => i !== item);
    this.addLog(`${unit.name} utilise ${item.name} : +${healed} PV`);
    this.showHealNumber(unit, healed);
    this.syncUnitSprite(unit);
    this.finishAction(unit);
  }

  private healAlly(unit: Unit, ally: Unit): void {
    this.closeMenu();
    this.phase = { kind: 'busy' };
    const healed = Math.min(healAmount(unit), ally.stats.hp - ally.currentHp);
    ally.currentHp += healed;
    this.addLog(`💚 ${unit.name} soigne ${ally.name} : +${healed} PV`);
    this.showHealNumber(ally, healed);
    this.syncUnitSprite(ally);
    if (unit.team !== 'player') {
      this.finishAction(unit);
      return;
    }
    const gain = Math.round(40 * relicXpMultiplier(loadRun()));
    const ups = grantXp(unit, unit.klass.growths, gain);
    unit.hasActed = true;
    this.saveBattle();
    this.floatText(unit, `+${gain} XP`, '#88ccff', 14, 14);
    for (const up of ups) {
      this.addLog(`✨ ${unit.name} passe niv. ${up.level} : ${describeGains(up.gains)}`);
    }
    this.syncUnitSprite(unit);
    if (ups.length === 0) {
      this.finishAction(unit);
      return;
    }
    this.time.delayedCall(350, () => this.floatText(unit, `NIVEAU ${unit.level} !`, '#ffdd55', 22, -8));
    this.time.delayedCall(1100, () => this.finishAction(unit));
  }

  private showHealNumber(unit: Unit, amount: number): void {
    this.floatText(unit, `+${amount}`, '#55ff88', 18);
  }

  private floatText(unit: Unit, label: string, color: string, size: number, dy = 0): void {
    const text = this.add
      .text(unit.x * TILE + TILE / 2, unit.y * TILE + dy, label, {
        fontSize: `${size}px`,
        fontStyle: 'bold',
        color,
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(5);
    this.tweens.add({ targets: text, y: text.y - 24, alpha: 0, duration: 900, onComplete: () => text.destroy() });
  }

  private showBattleXp(player: Unit, gain: number, ups: LevelUp[], onDone: () => void): void {
    if (gain === 0) {
      onDone();
      return;
    }
    this.floatText(player, `+${gain} XP`, '#88ccff', 14, 14);
    if (ups.length === 0) {
      onDone();
      return;
    }
    for (const up of ups) {
      this.addLog(`✨ ${player.name} passe niv. ${up.level} : ${describeGains(up.gains)}`);
    }
    this.syncUnitSprite(player);
    this.time.delayedCall(350, () => this.floatText(player, `NIVEAU ${player.level} !`, '#ffdd55', 22, -8));
    this.time.delayedCall(1100, onDone);
  }

  private finishAction(unit: Unit, run?: RunState): void {
    this.closeMenu();
    unit.hasActed = true;
    this.syncUnitSprite(unit);
    this.highlightLayer.clear();
    this.phase = { kind: 'idle' };
    this.updateTurnText();
    this.saveBattle(run);

    if (this.checkGameEnd()) return;

    const remaining = this.units.filter((u) => u.team === 'player' && u.currentHp > 0 && !u.hasActed);
    if (remaining.length === 0) this.startEnemyTurn();
  }

  // ---------- Combat ----------

  private addLog(line: string): void {
    this.logLines.push(line);
    this.logLines = this.logLines.slice(-5);
    this.logText.setText(this.logLines.join('\n'));
  }

  private playCombat(attacker: Unit, defender: Unit, onDone: () => void): void {
    const strikes = resolveCombat(this.map, attacker, defender);
    const player = attacker.team === 'player' ? attacker : defender;
    const foe = player === attacker ? defender : attacker;
    const gain = player.team === 'player' && player.currentHp > 0
      ? Math.round(xpForFight(player.level, foe.level, foe.currentHp <= 0) * relicXpMultiplier(loadRun()))
      : 0;
    const ups = gain > 0 ? grantXp(player, player.klass.growths, gain) : [];
    // Résultat et XP sont validés ensemble avant les animations : recharger ne relance pas les dés.
    attacker.hasActed = true;
    this.saveBattle();
    let i = 0;
    const playNext = (): void => {
      if (i >= strikes.length) {
        this.syncUnitSprite(attacker);
        this.syncUnitSprite(defender);
        this.showBattleXp(player, gain, ups, onDone);
        return;
      }
      const strike = strikes[i++];
      const atkSprite = this.unitSprites.get(strike.attacker.id);
      const defSprite = this.unitSprites.get(strike.defender.id);
      if (!atkSprite || !defSprite) {
        playNext();
        return;
      }
      this.playStrikeAnimation(strike.attacker, strike.defender, atkSprite, defSprite, strike.hit, strike.crit, () => {
        this.showDamageNumber(strike.defender, strike.hit ? strike.damage : null, strike.crit);
        this.addLog(
          `${strike.attacker.name} → ${strike.defender.name} : ` +
            (strike.hit ? `${strike.damage} dégâts${strike.crit ? ' CRIT !' : ''}` : 'raté') +
            (strike.lethal ? ' ☠ vaincu' : ''),
        );
        this.syncUnitSprite(strike.defender);
        this.time.delayedCall(450, playNext);
      });
    };
    playNext();
  }

  private bodyOf(unit: Unit): Phaser.GameObjects.Sprite | undefined {
    return this.unitSprites.get(unit.id)?.getByName('body') as Phaser.GameObjects.Sprite | undefined;
  }

  private faceToward(unit: Unit, dx: number): void {
    if (dx !== 0) this.bodyOf(unit)?.setFlipX(dx < 0);
  }

  private restoreFacing(unit: Unit): void {
    this.bodyOf(unit)?.setFlipX(unit.team === 'enemy');
  }

  /** Corps à corps : recul, fente et coup ; à distance : projectile. Puis recul et flash du défenseur. */
  private playStrikeAnimation(
    attacker: Unit,
    defender: Unit,
    atkSprite: Phaser.GameObjects.Container,
    defSprite: Phaser.GameObjects.Container,
    hit: boolean,
    crit: boolean,
    onImpact: () => void,
  ): void {
    const tx = defender.x - attacker.x;
    const ty = defender.y - attacker.y;
    const len = Math.hypot(tx, ty) || 1;
    const ux = tx / len;
    const uy = ty / len;
    const bx = atkSprite.x;
    const by = atkSprite.y;
    this.faceToward(attacker, tx);
    atkSprite.setDepth(4);

    const impact = (): void => {
      this.showImpactEffect(defender, defSprite, ux, uy, hit, crit);
      onImpact();
    };
    const back = (): void => {
      this.tweens.add({
        targets: atkSprite,
        x: bx,
        y: by,
        duration: 160,
        onComplete: () => atkSprite.setDepth(0),
      });
    };

    if (Math.abs(tx) + Math.abs(ty) <= 1) {
      this.tweens.add({
        targets: atkSprite,
        x: bx - ux * 7,
        y: by - uy * 7,
        duration: 110,
        onComplete: () => {
          this.tweens.add({
            targets: atkSprite,
            x: bx + ux * 24,
            y: by + uy * 24,
            duration: 80,
            ease: 'Quad.easeIn',
            onComplete: () => {
              impact();
              back();
            },
          });
        },
      });
      return;
    }

    // Attaque à distance : léger recul puis projectile.
    this.tweens.add({ targets: atkSprite, x: bx - ux * 5, y: by - uy * 5, duration: 120, yoyo: true });
    const proj = this.add
      .rectangle(bx, by - TILE * 0.1, 18, 4, 0xffe066)
      .setStrokeStyle(1, 0x553300)
      .setRotation(Math.atan2(ty, tx))
      .setDepth(5);
    this.time.delayedCall(120, () => {
      this.tweens.add({
        targets: proj,
        x: defSprite.x,
        y: defSprite.y - TILE * 0.1,
        duration: 80 + len * 40,
        onComplete: () => {
          proj.destroy();
          atkSprite.setDepth(0);
          impact();
        },
      });
    });
  }

  private showImpactEffect(
    defender: Unit,
    defSprite: Phaser.GameObjects.Container,
    ux: number,
    uy: number,
    hit: boolean,
    crit: boolean,
  ): void {
    const cx = defSprite.x;
    const cy = defSprite.y - TILE * 0.1;
    if (!hit) {
      // Esquive : le défenseur se décale sur le côté.
      this.tweens.add({ targets: defSprite, x: defSprite.x - uy * 10, y: defSprite.y + ux * 10, duration: 100, yoyo: true });
      return;
    }
    const slash = this.add.graphics().setDepth(5);
    slash.lineStyle(crit ? 5 : 3, crit ? 0xffee44 : 0xffffff, 1);
    slash.lineBetween(cx - 16, cy - 16, cx + 16, cy + 16);
    if (crit) slash.lineBetween(cx + 16, cy - 16, cx - 16, cy + 16);
    this.tweens.add({ targets: slash, alpha: 0, duration: 220, onComplete: () => slash.destroy() });

    const body = this.bodyOf(defender);
    body?.setTintFill(crit ? 0xffee44 : 0xffffff);
    this.time.delayedCall(110, () => body?.active && body.clearTint());
    this.tweens.add({ targets: defSprite, x: defSprite.x + ux * 9, y: defSprite.y + uy * 9, duration: 90, yoyo: true });
    if (crit) this.cameras.main.shake(140, 0.006);
  }

  private showDamageNumber(unit: Unit, damage: number | null, crit: boolean): void {
    const text = this.add
      .text(unit.x * TILE + TILE / 2, unit.y * TILE, damage === null ? 'Raté !' : crit ? `${damage} CRIT!` : `${damage}`, {
        fontSize: crit ? '22px' : '18px',
        fontStyle: 'bold',
        color: damage === null ? '#cccccc' : crit ? '#ffee44' : '#ff5555',
        stroke: '#000000',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(5);
    this.tweens.add({ targets: text, y: text.y - 24, alpha: 0, duration: 650, onComplete: () => text.destroy() });
  }

  private animateMove(unit: Unit, path: Array<{ x: number; y: number }>, onDone: () => void): void {
    const sprite = this.unitSprites.get(unit.id);
    if (!sprite || path.length <= 1) {
      onDone();
      return;
    }
    const points = path.slice(1).map((p) => ({ x: p.x * TILE + TILE / 2, y: p.y * TILE + TILE / 2 }));
    const body = this.bodyOf(unit);
    const baseY = body?.y ?? 0;
    const variant = unit.team === 'enemy' ? `${unit.klass.sprite}-enemy` : unit.klass.sprite;
    const walkKey = WALK_SPRITES.has(unit.klass.sprite) ? `${variant}-walk` : undefined;
    sprite.setDepth(4);
    let i = 0;
    const step = (): void => {
      if (i >= points.length) {
        sprite.setDepth(0);
        if (body) {
          body.y = baseY;
          if (walkKey) {
            body.setTexture(variant);
            body.play(`${variant}-idle`);
          }
        }
        this.restoreFacing(unit);
        onDone();
        return;
      }
      const p = points[i++];
      const dx = p.x - sprite.x;
      const dy = p.y - sprite.y;
      if (body && walkKey) {
        // Feuille de marche : côté dessiné vers la gauche (miroir vers la droite), puis bas et haut.
        const dir = dx !== 0 ? 'l' : dy > 0 ? 'd' : 'u';
        body.setFlipX(dir === 'l' && dx > 0);
        const anim = `${walkKey}-${dir}`;
        if (body.texture.key !== walkKey || body.anims.currentAnim?.key !== anim) body.play(anim);
      } else {
        this.faceToward(unit, dx);
      }
      const dust = this.add.circle(sprite.x, sprite.y + TILE * 0.4, 5, 0xddddcc, 0.6).setDepth(1);
      this.tweens.add({ targets: dust, alpha: 0, scale: 2, duration: 300, onComplete: () => dust.destroy() });
      // Sans feuille de marche : petit saut à chaque case pour donner une impression de pas.
      if (body && !walkKey) this.tweens.add({ targets: body, y: baseY - 7, duration: 65, yoyo: true });
      this.tweens.add({ targets: sprite, x: p.x, y: p.y, duration: 130, onComplete: step });
    };
    step();
  }

  // ---------- Tour ennemi ----------

  private startEnemyTurn(): void {
    this.side = 'enemy';
    this.phase = { kind: 'enemyTurn' };
    this.saveBattle();
    this.showBanner(`Tour ${this.turn} — Phase ennemie`, 0xcc2222, () => {
      const enemies = this.units.filter((u) => u.team === 'enemy' && u.currentHp > 0 && !u.hasActed);
      this.runEnemyActions(enemies, 0);
    });
  }

  private runEnemyActions(enemies: Unit[], index: number): void {
    if (this.checkGameEnd()) return;
    if (index >= enemies.length) {
      this.endEnemyTurn();
      return;
    }
    const enemy = enemies[index];
    if (enemy.currentHp <= 0) {
      this.runEnemyActions(enemies, index + 1);
      return;
    }
    const decision = decideAction(this.map, enemy, this.units);
    const path = pathTo(this.map, enemy, this.units, decision.moveTo.x, decision.moveTo.y);
    this.animateMove(enemy, path, () => {
      enemy.x = decision.moveTo.x;
      enemy.y = decision.moveTo.y;
      this.syncUnitSprite(enemy);
      if (decision.target && decision.target.currentHp > 0) {
        this.playCombat(enemy, decision.target, () => {
          this.saveBattle();
          this.time.delayedCall(200, () => this.runEnemyActions(enemies, index + 1));
        });
      } else {
        enemy.hasActed = true;
        this.saveBattle();
        this.time.delayedCall(120, () => this.runEnemyActions(enemies, index + 1));
      }
    });
  }

  private endEnemyTurn(): void {
    if (this.checkGameEnd()) return;
    this.turn++;
    for (const u of this.units) u.hasActed = false;
    const run = loadRun();
    if (run && hasRelic(run, 'banner')) {
      for (const u of this.units) {
        if (u.team !== 'player' || u.currentHp <= 0 || u.currentHp >= u.stats.hp) continue;
        u.currentHp = Math.min(u.stats.hp, u.currentHp + 3);
        this.floatText(u, '+3 PV', '#66ee88', 14);
      }
    }
    for (const u of this.units) this.syncUnitSprite(u);
    this.phase = { kind: 'idle' };
    this.side = 'player';
    this.updateTurnText();
    this.saveBattle();
    this.showBanner(`Tour ${this.turn} — Phase joueur`, 0x4da6ff);
  }

  // ---------- Fin de partie ----------

  private checkGameEnd(): boolean {
    if (this.phase.kind === 'gameOver') return true;
    const lordDead = this.units.some((u) => u.isLord && u.currentHp <= 0);
    const playersAlive = this.units.some((u) => u.team === 'player' && u.currentHp > 0);
    const enemiesAlive = this.units.some((u) => u.team === 'enemy' && u.currentHp > 0);

    if (lordDead || !playersAlive) {
      this.gameOver(false);
      return true;
    }
    if (!enemiesAlive) {
      this.gameOver(true);
      return true;
    }
    return false;
  }

  private gameOver(victory: boolean): void {
    this.phase = { kind: 'gameOver', victory };
    const run = loadRun();

    if (victory && run) {
      applyBattleOutcome(run, this.units.filter((u) => u.team === 'player'));
      run.pendingNodeId = null;
      delete run.battle;
      const profile = loadProfile();
      profile.battlesWon++;

      if (this.nodeType === 'boss') {
        profile.runsWon++;
        saveProfile(profile);
        clearRun();
        this.endBanner('🏆 RUN TERMINÉE !', () =>
          this.scene.start('title', { message: '🏆 Run victorieuse ! Le chef de guerre est tombé !' }),
        );
        return;
      }

      saveProfile(profile);
      const gold = battleGold(this.nodeType, this.floor, run);
      run.gold += gold;
      // Les élites laissent tomber un Sceau de maître et une relique au choix.
      const seal = this.nodeType === 'elite';
      if (seal) run.seals++;
      saveRun(run);
      this.endBanner('🏆 VICTOIRE !', () => this.scene.start('reward', { gold, seal, relic: seal }));
      return;
    }

    if (isSandbox()) {
      resetSandbox();
      this.endBanner('💀 DÉFAITE…', () => this.scene.start('sandbox'));
      return;
    }

    // Défaite : la run s'arrête là (permadeath).
    clearRun();
    this.endBanner('💀 DÉFAITE…', () =>
      this.scene.start('title', { message: '💀 La run s\'arrête ici. L\'équipe est perdue…' }),
    );
  }

  private endBanner(text: string, onClick: () => void): void {
    this.banner
      .setText(`${text}\n(clic pour continuer)`)
      .setVisible(true)
      .setAlpha(1)
      .setAlign('center');
    this.input.once('pointerdown', onClick);
  }

  // ---------- Utilitaires ----------

  private unitAt(x: number, y: number): Unit | undefined {
    return this.units.find((u) => u.currentHp > 0 && u.x === x && u.y === y);
  }

  private enemiesInWeaponRange(unit: Unit): Unit[] {
    if (unit.weapon.type === 'staff') return [];
    return this.units.filter((u) => {
      if (u.team === unit.team || u.currentHp <= 0) return false;
      const d = manhattan(unit, u);
      return d >= unit.weapon.minRange && d <= unit.weapon.maxRange;
    });
  }
}
