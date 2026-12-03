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
import { BOSS_MAP_ID, createMap, fixSpawns, mapById, randomBattleMapId } from '../data/maps';
import { characterById } from '../data/characters';
import { CLASSES, PROMOTIONS } from '../data/gamedata';
import { ensureAnimations, makeButton, resizeToMenu } from '../ui/helpers';
import { showStatSheet } from '../ui/statSheet';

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
        .text(x, y + 38, node.type === 'boss' ? bossById(this.run.bossId).title : NODE_LABEL[node.type], { fontSize: '12px', color: canGo ? '#aabbdd' : '#556077' })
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
    if (snapshot) {
      if (snapshot.nodeId !== node.id || (node.mapId && snapshot.mapId !== node.mapId)) {
        throw new Error('La sauvegarde du combat ne correspond pas au nœud en cours.');
      }
      this.scene.start('battle', {
        players: [],
        enemies: [],
        nodeType: node.type,
        mapId: snapshot.mapId,
        floor: node.floor,
        snapshot,
      });
      return;
    }
    // Le boss a sa carte (salle du trône) ; les autres combats tirent au sort.
    if (node.type !== 'boss' && !node.mapId) {
      node.mapId = randomBattleMapId();
      saveRun(this.run);
    }
    const mapId = node.type === 'boss' ? BOSS_MAP_ID : node.mapId!;
    const mapDef = mapById(mapId);
    const players = rosterToUnits(this.run, mapDef.playerSpawns);
    if (players.length === 0) {
      clearRun();
      this.scene.start('title', { message: 'Toute l\'équipe est tombée…' });
      return;
    }
    const enemies = generateEnemies(node.type, node.floor, mapDef, this.run.bossId);
    fixSpawns(createMap(mapDef), [...players, ...enemies]);
    this.scene.start('battle', { players, enemies, nodeType: node.type, mapId, floor: node.floor });
  }
}
