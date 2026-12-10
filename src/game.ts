import Phaser from 'phaser';
import { BattleScene, TILE } from './scenes/BattleScene';
import { TitleScene } from './scenes/TitleScene';
import { RosterScene } from './scenes/RosterScene';
import { RunMapScene } from './scenes/RunMapScene';
import { RewardScene } from './scenes/RewardScene';
import { ShopScene } from './scenes/ShopScene';
import { EventScene } from './scenes/EventScene';
import { RecruitScene } from './scenes/RecruitScene';
import { SandboxScene, SandboxRosterScene, SandboxRelicsScene } from './scenes/SandboxScene';

const MAP_WIDTH = 15;
const MAP_HEIGHT = 13;
const UI_HEIGHT = 120;

export function startGame(): Phaser.Game {
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: MAP_WIDTH * TILE,
    height: MAP_HEIGHT * TILE + UI_HEIGHT,
    backgroundColor: '#1a1a2e',
    pixelArt: true,
    scene: [TitleScene, RosterScene, RunMapScene, BattleScene, RewardScene, ShopScene, EventScene, RecruitScene,
      SandboxScene, SandboxRosterScene, SandboxRelicsScene],
  });
}
