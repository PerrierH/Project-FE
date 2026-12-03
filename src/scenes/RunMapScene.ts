import Phaser from 'phaser';
import type { RunNode, RunState } from '../run/run';
import {
  applyRest,
  clearRun,
  loadRun,
  nodeById,
  reachableNodes,
  rosterToUnits,
  saveRun,
} from '../run/run';
import { generateEnemies } from '../data/encounters';
import { BOSS_MAP_ID, mapById, randomBattleMapId } from '../data/maps';
import { characterById } from '../data/characters';
import { CLASSES } from '../data/gamedata';
import { ensureAnimations, makeButton, resizeToMenu } from '../ui/helpers';

const NODE_ICON: Record<string, string> = {
  combat: '⚔',
  elite: '☠',
  rest: '🏕',
  boss: '👑',
};

const NODE_LABEL: Record<string, string> = {
  combat: 'Combat',
  elite: 'Élite',
  rest: 'Repos',
  boss: 'Boss',
};

/** Carte de progression de la run, à la Slay the Spire. */
export class RunMapScene extends Phaser.Scene {
  private run!: RunState;

  constructor() {
    super('runmap');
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

    // Un combat entamé doit être terminé : on le relance directement.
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
  }

  // ---------- Rendu du roster en bas ----------

  private drawRoster(): void {
    const { width, height } = this.scale;
    const y = height - 72;
    this.add.rectangle(0, y - 36, width, 110, 0x14141e).setOrigin(0);
    this.add.text(16, y - 28, 'Équipe :', { fontSize: '13px', color: '#8899bb' });

    const alive = this.run.roster;
    alive.forEach((r, i) => {
      const c = characterById(r.charId);
      const klass = CLASSES[c.klassKey];
      const x = 90 + i * 128;
      const sprite = this.add.sprite(x, y + 16, klass.sprite).setOrigin(0.5, 1).setScale(2.2);
      if (r.dead) {
        sprite.setTint(0x444444);
        sprite.setAlpha(0.5);
      } else {
        sprite.play(`${klass.sprite}-idle`);
      }
      this.add
        .text(x, y + 22, r.dead ? `${c.name} ☠` : `${c.name}  ${r.currentHp}/${r.stats.hp} PV`, {
          fontSize: '12px',
          color: r.dead ? '#775555' : '#ccddee',
        })
        .setOrigin(0.5, 0);
    });
  }

  // ---------- Rendu de la carte ----------

  private drawMap(width: number, height: number): void {
    const floors = Math.max(...this.run.nodes.map((n) => n.floor)) + 1;
    const topY = 120;
    const bottomY = height - 160;
    const floorY = (f: number): number => bottomY - (f * (bottomY - topY)) / (floors - 1);
    const nodeX = (node: RunNode): number => {
      const siblings = this.run.nodes.filter((n) => n.floor === node.floor).length;
      return width / 2 + (node.idx - (siblings - 1) / 2) * 180;
    };

    const reachable = new Set(reachableNodes(this.run).map((n) => n.id));
    const current = this.run.currentNodeId;

    // Arêtes d'abord.
    const lines = this.add.graphics();
    for (const node of this.run.nodes) {
      for (const childId of node.children) {
        const child = nodeById(this.run, childId);
        const active = (current === node.id || (current === null && node.floor === 0)) && reachable.has(childId);
        lines.lineStyle(active ? 3 : 2, active ? 0x88aaff : 0x333a55, active ? 1 : 0.8);
        lines.lineBetween(nodeX(node), floorY(node.floor), nodeX(child), floorY(child.floor));
      }
    }

    // Nœuds.
    for (const node of this.run.nodes) {
      const x = nodeX(node);
      const y = floorY(node.floor);
      const isCurrent = node.id === current;
      const canGo = reachable.has(node.id);

      const circle = this.add
        .circle(x, y, 26, isCurrent ? 0x3a4a7a : canGo ? 0x27456c : 0x1c2238)
        .setStrokeStyle(3, isCurrent ? 0xffdd88 : canGo ? 0x66aaff : 0x333a55);
      this.add.text(x, y, NODE_ICON[node.type], { fontSize: '22px' }).setOrigin(0.5);
      this.add
        .text(x, y + 38, NODE_LABEL[node.type], { fontSize: '12px', color: canGo ? '#aabbdd' : '#556077' })
        .setOrigin(0.5);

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

    this.run.pendingNodeId = node.id;
    saveRun(this.run);
    this.launchBattle(node);
  }

  private launchBattle(node: RunNode): void {
    // Le boss a sa carte (salle du trône) ; les autres combats tirent au sort.
    const mapId = node.type === 'boss' ? BOSS_MAP_ID : randomBattleMapId();
    const mapDef = mapById(mapId);
    const players = rosterToUnits(this.run, mapDef.playerSpawns);
    if (players.length === 0) {
      clearRun();
      this.scene.start('title', { message: 'Toute l\'équipe est tombée…' });
      return;
    }
    const enemies = generateEnemies(node.type, node.floor, mapDef);
    this.scene.start('battle', { players, enemies, nodeType: node.type, mapId });
  }
}
