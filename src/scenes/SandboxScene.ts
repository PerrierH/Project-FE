import Phaser from 'phaser';
import { CHARACTERS } from '../data/characters';
import { createMap, fixSpawns } from '../data/maps';
import { SANDBOX_MAP, sandboxEnemies } from '../data/sandboxMap';
import { generateBattleMap } from '../data/generatedMap';
import { MAX_TEAM, RELICS, applyRest, loadRun, makeRosterUnit, rosterToUnits, saveRun } from '../run/run';
import { endSandbox, resetSandbox } from '../run/sandbox';
import { makeButton, resizeToMenu } from '../ui/helpers';

export class SandboxScene extends Phaser.Scene {
  constructor() { super('sandbox'); }

  create(): void {
    resizeToMenu(this);
    const run = loadRun();
    if (!run) throw new Error('La sandbox ne contient aucune équipe.');
    const cx = this.scale.width / 2;
    this.add.text(cx, 35, '🧪 Sandbox', { fontSize: '30px', color: '#e8ecff' }).setOrigin(0.5);
    this.add.text(cx, 75, 'Session temporaire : aucune modification de ta vraie run.', {
      fontSize: '14px', color: '#aabbdd',
    }).setOrigin(0.5);
    this.add.text(cx, 105, `Équipe : ${run.roster.map((r) => `${r.charId}${r.dead ? ' ☠' : ''}`).join(' · ')}`, {
      fontSize: '14px', color: '#ffdd88',
    }).setOrigin(0.5);
    this.add.text(cx, 130, `${run.gold} or · ${run.seals} sceaux · ${run.relics?.length ?? 0} reliques`, {
      fontSize: '14px', color: '#aabbdd',
    }).setOrigin(0.5);
    const button = (y: number, label: string, action: () => void, disabled = false) =>
      makeButton(this, cx, y, label, action, { width: 470, height: 39, fontSize: '16px', disabled });
    const launchBattle = (kind: 'fixed' | 'generated' | 'castle'): void => {
      const map = kind === 'fixed' ? SANDBOX_MAP : generateBattleMap('sandbox-generated', kind === 'castle');
      const players = rosterToUnits(run, map.playerSpawns);
      const enemies = sandboxEnemies(map);
      fixSpawns(createMap(map), [...players, ...enemies]);
      run.currentNodeId = 'sandbox';
      run.pendingNodeId = 'sandbox';
      delete run.battle;
      saveRun(run);
      this.scene.start('battle', {
        players, enemies, nodeType: 'elite', mapId: map.id, floor: 2, generatedMap: kind === 'fixed' ? undefined : map,
      });
    };
    const noTeam = !run.roster.some((r) => !r.dead);
    button(160, '⚔ Terrain de test fixe (combat élite)', () => launchBattle('fixed'), noTeam);
    button(205, '🎲 Nouvelle carte générée (combat élite)', () => launchBattle('generated'), noTeam);
    button(250, '🏰 Forteresse générée (combat élite)', () => launchBattle('castle'), noTeam);
    button(295, '👥 Choisir l’équipe', () => this.scene.start('sandbox-roster'));
    button(340, '✨ Activer ou retirer des reliques', () => this.scene.start('sandbox-relics'));
    button(385, '🛒 Boutique', () => this.scene.start('shop'));
    button(430, '❓ Événement', () => this.scene.start('event'));
    button(475, '🤝 Recrutement', () => this.scene.start('recruit'));
    button(520, '🏆 Récompense et relique aléatoire', () => this.scene.start('reward', { relic: true }));
    button(565, '🏕 Repos : soigner l’équipe', () => {
      applyRest(run);
      saveRun(run);
      this.scene.restart();
    });
    button(610, '↻ Réinitialiser la sandbox', () => {
      if (!confirm('Réinitialiser l’équipe et les ressources de la sandbox ?')) return;
      resetSandbox();
      this.scene.restart();
    });
    button(655, '← Quitter la sandbox', () => {
      endSandbox();
      this.scene.start('title', {});
    });
    this.add.text(cx, 710, 'Combat : bouton « Quitter le combat » pour revenir ici.\nLes essais sont perdus au rechargement ou à la sortie.', {
      fontSize: '13px', color: '#8899bb', align: 'center',
    }).setOrigin(0.5);
  }
}

export class SandboxRosterScene extends Phaser.Scene {
  constructor() { super('sandbox-roster'); }

  create(): void {
    resizeToMenu(this);
    const run = loadRun();
    if (!run) throw new Error('La sandbox ne contient aucune équipe.');
    const cx = this.scale.width / 2;
    this.add.text(cx, 26, '👥 Équipe de test', { fontSize: '25px', color: '#e8ecff' }).setOrigin(0.5);
    this.add.text(cx, 57, `Choisis jusqu’à ${MAX_TEAM} unités. Nouvelles recrues : niveau 10.`, {
      fontSize: '14px', color: '#aabbdd',
    }).setOrigin(0.5);
    CHARACTERS.forEach((character, i) => {
      const unit = run.roster.find((r) => r.charId === character.id);
      const label = `${unit ? '✓' : '+'} ${character.name} — ${character.blurb}${unit?.promoted ? ' ★' : ''}${unit?.dead ? ' ☠' : ''}`;
      makeButton(this, cx, 90 + i * 36, label, () => {
        if (unit) run.roster = run.roster.filter((r) => r.charId !== character.id);
        else run.roster.push(makeRosterUnit(character.id, 10));
        saveRun(run);
        this.scene.restart();
      }, { width: 590, height: 32, fontSize: '13px', disabled: !unit && run.roster.length >= MAX_TEAM });
    });
    makeButton(this, cx, 686, '← Retour', () => this.scene.start('sandbox'), { width: 240 });
  }
}

export class SandboxRelicsScene extends Phaser.Scene {
  constructor() { super('sandbox-relics'); }

  create(): void {
    resizeToMenu(this);
    const run = loadRun();
    if (!run) throw new Error('La sandbox ne contient aucune équipe.');
    const cx = this.scale.width / 2;
    this.add.text(cx, 38, '✨ Reliques de test', { fontSize: '26px', color: '#e8ecff' }).setOrigin(0.5);
    this.add.text(cx, 72, 'Clique pour activer ou retirer une relique.', { fontSize: '14px', color: '#aabbdd' }).setOrigin(0.5);
    RELICS.forEach((relic, i) => {
      const active = (run.relics ?? []).includes(relic.id);
      makeButton(this, cx, 118 + i * 60, `${active ? '✓' : '+'} ${relic.icon} ${relic.name} — ${relic.desc}`, () => {
        run.relics = active ? (run.relics ?? []).filter((id) => id !== relic.id) : [...(run.relics ?? []), relic.id];
        saveRun(run);
        this.scene.restart();
      }, { width: 660, height: 48, fontSize: '14px' });
    });
    makeButton(this, cx, 665, '← Retour', () => this.scene.start('sandbox'), { width: 240 });
  }
}
