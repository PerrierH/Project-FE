import Phaser from 'phaser';
import type { RosterUnit, RunNode, RunState } from '../run/run';
import {
  applyRest,
  canPromote,
  clearRun,
  loadRun,
  nodeById,
  promote,
  reachableNodes,
  relicById,
  rosterClass,
  rosterToUnits,
  rosterWeapon,
  saveRun,
} from '../run/run';
import { bossById, generateEnemies } from '../data/encounters';
import { createMap, fixSpawns } from '../data/maps';
import { prepareBattleMap } from '../run/battleMap';
import { characterById } from '../data/characters';
import { CLASSES, PROMOTIONS } from '../data/gamedata';
import { ensureAnimations, makeButton, resizeToMenu } from '../ui/helpers';
import { showStatSheet } from '../ui/statSheet';
import { isSandbox } from '../run/sandbox';

const NODE_ICON: Record<string, string> = {
  combat: '⚔',
  elite: '☠',
  rest: '🏕',
  shop: '🛒',
  event: '❓',
  recruit: '🤝',
  boss: '👑',
};

const NODE_LABEL: Record<string, string> = {
  combat: 'Combat',
  elite: 'Élite',
  rest: 'Repos',
  shop: 'Boutique',
  event: 'Événement',
  recruit: 'Recrue',
  boss: 'Boss',
};

/** Carte de progression de la run, à la Slay the Spire. */
export class RunMapScene extends Phaser.Scene {
  private run!: RunState;
  private mapView?: Phaser.GameObjects.Container;
  private mapStartFloor = 0;

  constructor() {
    super('runmap');
  }

  create(): void {
    if (isSandbox()) {
      this.scene.start('sandbox');
      return;
    }
    resizeToMenu(this);
    ensureAnimations(this);
    const run = loadRun();
    if (!run) {
      this.scene.start('title', {});
      return;
    }
    this.run = run;
    this.mapView = undefined;
    const floorCount = Math.max(...run.nodes.map((node) => node.floor)) + 1;
    const nextFloor = reachableNodes(run)[0]?.floor ?? 0;
    this.mapStartFloor = Phaser.Math.Clamp(nextFloor - 1, 0, Math.max(0, floorCount - 6));

    // Un combat entamé doit être terminé : on reprend son dernier état sauvegardé.
    if (run.pendingNodeId) {
      this.launchBattle(nodeById(run, run.pendingNodeId));
      return;
    }

    const { width, height } = this.scale;
    this.add
      .text(width / 2, 36, '🗺 Carte de la run', { fontSize: '26px', fontStyle: 'bold', color: '#e8ecff' })
      .setOrigin(0.5);

    this.drawRoster();
    this.drawMap(width, height);

    makeButton(this, 110, 36, '← Menu', () => this.scene.start('title', {}), { width: 150, height: 36 });
    this.add
      .text(width - 20, 36, `💰 ${this.run.gold} or   🎖 ${this.run.seals}`, { fontSize: '20px', fontStyle: 'bold', color: '#ffcc55' })
      .setOrigin(1, 0.5);
    if ((this.run.relics ?? []).length > 0) {
      const names = this.run.relics!.map((id) => `${relicById(id).icon} ${relicById(id).name}`).join('   ');
      this.add
        .text(width / 2, 66, `Reliques : ${names}`, { fontSize: '13px', color: '#99ddbb', wordWrap: { width: width - 40 }, align: 'center' })
        .setOrigin(0.5, 0);
    }
  }

  // ---------- Rendu du roster en bas ----------

  private drawRoster(): void {
    const { width, height } = this.scale;
    const y = height - 72;
    this.add.rectangle(0, y - 36, width, 110, 0x14141e).setOrigin(0);
    this.add.text(16, y - 28, 'Équipe (clic sur un personnage = fiche de stats) :', { fontSize: '13px', color: '#8899bb' });

    const members = this.run.roster;
    const step = Math.min(128, (width - 100) / members.length);
    members.forEach((r, i) => {
      const c = characterById(r.charId);
      const klass = rosterClass(r);
      const x = 60 + step / 2 + i * step;
      const sprite = this.add.sprite(x, y + 16, klass.sprite).setOrigin(0.5, 1).setScale(2.2);
      if (r.dead) {
        sprite.setTint(0x444444);
        sprite.setAlpha(0.5);
      } else {
        sprite.play(`${klass.sprite}-idle`);
      }
      sprite.setInteractive({ useHandCursor: true });
      sprite.on('pointerdown', () =>
        showStatSheet(this, {
          name: c.name,
          team: 'player',
          klass,
          level: r.level,
          xp: r.xp,
          currentHp: r.currentHp,
          stats: r.stats,
          weapon: rosterWeapon(r),
          items: r.items,
          promoted: r.promoted,
          dead: r.dead,
          showGrowths: true,
        }),
      );
      const star = r.promoted ? '★' : '';
      this.add
        .text(x, y + 22, r.dead ? `${c.name} ☠` : `${star}${c.name} niv.${r.level}\n${r.currentHp}/${r.stats.hp} PV`, {
          fontSize: '12px',
          color: r.dead ? '#775555' : r.promoted ? '#ffdd88' : '#ccddee',
          align: 'center',
        })
        .setOrigin(0.5, 0);

      if (canPromote(this.run, r)) {
        const btn = this.add
          .text(x, y + 62, '⭐ Promouvoir', { fontSize: '11px', color: '#222200', backgroundColor: '#ffdd55', padding: { x: 4, y: 2 } })
          .setOrigin(0.5)
          .setInteractive({ useHandCursor: true });
        btn.on('pointerdown', () => this.askPromotion(r));
      }
    });
  }

  private askPromotion(r: RosterUnit): void {
    const { width, height } = this.scale;
    const c = characterById(r.charId);
    const to = CLASSES[PROMOTIONS[c.klassKey].to];
    const overlay = this.add.container(0, 0).setDepth(20);
    const block = this.add.rectangle(0, 0, width, height, 0x000000, 0.7).setOrigin(0).setInteractive();
    const panel = this.add.rectangle(width / 2, height / 2, 520, 220, 0x1c2238).setStrokeStyle(3, 0xffdd88);
    const text = this.add
      .text(
        width / 2,
        height / 2 - 60,
        `Utiliser un Sceau de maître sur ${c.name} ?\n${rosterClass(r).name} → ${to.name}\nBonus de stats, arme améliorée, niveau remis à 1.`,
        { fontSize: '16px', color: '#e8ecff', align: 'center' },
      )
      .setOrigin(0.5);
    overlay.add([block, panel, text]);
    const yes = makeButton(this, width / 2 - 110, height / 2 + 60, 'Promouvoir', () => {
      const message = promote(this.run, r);
      saveRun(this.run);
      overlay.destroy();
      yes.destroy();
      no.destroy();
      this.showPromotionResult(message);
    }, { width: 190, height: 42, fontSize: '16px' });
    const no = makeButton(this, width / 2 + 110, height / 2 + 60, 'Annuler', () => {
      overlay.destroy();
      yes.destroy();
      no.destroy();
    }, { width: 190, height: 42, fontSize: '16px' });
    yes.setDepth(21);
    no.setDepth(21);
  }

  private showPromotionResult(message: string): void {
    const { width, height } = this.scale;
    const overlay = this.add.container(0, 0).setDepth(20);
    const block = this.add.rectangle(0, 0, width, height, 0x000000, 0.7).setOrigin(0).setInteractive();
    const text = this.add
      .text(width / 2, height / 2 - 20, `⭐ ${message}`, { fontSize: '20px', color: '#ffdd88', align: 'center', wordWrap: { width: 520 } })
      .setOrigin(0.5);
    overlay.add([block, text]);
    block.on('pointerdown', () => this.scene.restart());
    this.add.text(width / 2, height / 2 + 50, '(clic pour continuer)', { fontSize: '14px', color: '#9db8d8' }).setOrigin(0.5).setDepth(21);
  }

  // ---------- Rendu de la carte ----------

  private drawMap(width: number, height: number): void {
    const floors = Math.max(...this.run.nodes.map((n) => n.floor)) + 1;
    const visibleFloors = Math.min(6, floors);
    const lastFloor = Math.min(floors - 1, this.mapStartFloor + visibleFloors - 1);
    const topY = 145;
    const bottomY = height - 180;
    const floorY = (f: number): number => bottomY - ((f - this.mapStartFloor) * (bottomY - topY)) / Math.max(1, visibleFloors - 1);
    const nodeX = (node: RunNode): number => {
      const siblings = this.run.nodes.filter((n) => n.floor === node.floor).length;
      return width / 2 + (node.idx - (siblings - 1) / 2) * 180;
    };

    const reachable = new Set(reachableNodes(this.run).map((n) => n.id));
    const current = this.run.currentNodeId;
    this.mapView?.destroy();
    const view = this.add.container(0, 0);
    this.mapView = view;

    if (floors > visibleFloors) {
      view.add(this.add.text(width / 2, 100, `Étages ${this.mapStartFloor + 1}–${lastFloor + 1} / ${floors}`,
        { fontSize: '13px', color: '#aabbdd' }).setOrigin(0.5));
      const changePage = (direction: number): void => {
        this.mapStartFloor = Phaser.Math.Clamp(this.mapStartFloor + direction * 5, 0, floors - visibleFloors);
        this.drawMap(width, height);
      };
      view.add(makeButton(this, 100, 100, '↓ Précédents', () => changePage(-1),
        { width: 150, height: 28, fontSize: '12px', disabled: this.mapStartFloor === 0 }));
      view.add(makeButton(this, width - 100, 100, 'Suivants ↑', () => changePage(1),
        { width: 150, height: 28, fontSize: '12px', disabled: lastFloor === floors - 1 }));
    }

    for (let floor = this.mapStartFloor; floor <= lastFloor; floor++) {
      view.add(this.add.text(18, floorY(floor), `${floor + 1}`, { fontSize: '13px', color: '#8899bb' }).setOrigin(0, 0.5));
    }

    // Arêtes d'abord.
    const lines = this.add.graphics();
    view.add(lines);
    for (const node of this.run.nodes) {
      if (node.floor < this.mapStartFloor || node.floor >= lastFloor) continue;
      for (const childId of node.children) {
        const child = nodeById(this.run, childId);
        const active = (current === node.id || (current === null && node.floor === 0)) && reachable.has(childId);
        lines.lineStyle(active ? 3 : 2, active ? 0x88aaff : 0x333a55, active ? 1 : 0.8);
        lines.lineBetween(nodeX(node), floorY(node.floor), nodeX(child), floorY(child.floor));
      }
    }

    // Nœuds.
    for (const node of this.run.nodes) {
      if (node.floor < this.mapStartFloor || node.floor > lastFloor) continue;
      const x = nodeX(node);
      const y = floorY(node.floor);
      const isCurrent = node.id === current;
      const canGo = reachable.has(node.id);

      const circle = this.add
        .circle(x, y, 26, isCurrent ? 0x3a4a7a : canGo ? 0x27456c : 0x1c2238)
        .setStrokeStyle(3, isCurrent ? 0xffdd88 : canGo ? 0x66aaff : 0x333a55);
      view.add(circle);
      view.add(this.add.text(x, y, NODE_ICON[node.type], { fontSize: '22px' }).setOrigin(0.5));
      view.add(this.add
        .text(x, y + 38, node.type === 'boss' ? bossById(this.run.bossId).title : NODE_LABEL[node.type], { fontSize: '12px', color: canGo ? '#aabbdd' : '#556077' })
        .setOrigin(0.5));

      if (canGo) {
        circle.setInteractive({ useHandCursor: true });
        circle.on('pointerover', () => circle.setFillStyle(0x3a5a8c));
        circle.on('pointerout', () => circle.setFillStyle(0x27456c));
        circle.on('pointerdown', () => this.enterNode(node));
      }
    }
  }

  // ---------- Entrée dans un nœud ----------

  private enterNode(node: RunNode): void {
    this.run.currentNodeId = node.id;

    if (node.type === 'rest') {
      applyRest(this.run);
      saveRun(this.run);
      this.scene.restart();
      return;
    }

    if (node.type === 'shop' || node.type === 'event' || node.type === 'recruit') {
      saveRun(this.run);
      this.scene.start(node.type);
      return;
    }

    this.run.pendingNodeId = node.id;
    saveRun(this.run);
    this.launchBattle(node);
  }

  private launchBattle(node: RunNode): void {
    const snapshot = this.run.battle;
    const mapDef = prepareBattleMap(this.run, node);
    saveRun(this.run);
    if (snapshot) {
      this.scene.start('battle', {
        players: [],
        enemies: [],
        nodeType: node.type,
        mapId: snapshot.mapId,
        floor: node.floor,
        snapshot,
        generatedMap: node.generatedMap,
      });
      return;
    }
    const players = rosterToUnits(this.run, mapDef.playerSpawns);
    if (players.length === 0) {
      clearRun();
      this.scene.start('title', { message: 'Toute l\'équipe est tombée…' });
      return;
    }
    const runFloors = Math.max(...this.run.nodes.map((entry) => entry.floor)) + 1;
    const enemies = generateEnemies(node.type, node.floor, mapDef, this.run.bossId, runFloors);
    fixSpawns(createMap(mapDef), [...players, ...enemies]);
    this.scene.start('battle', { players, enemies, nodeType: node.type, mapId: mapDef.id, floor: node.floor, generatedMap: node.generatedMap });
  }
}
