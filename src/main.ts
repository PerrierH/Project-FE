import { initializeAccount } from './account/account';
import './account/account.css';
import { startSandbox } from './run/sandbox';

let game: import('phaser').Game | undefined;
let blocked = false;
window.addEventListener('hashchange', () => {
  if (new URLSearchParams(location.hash.slice(1)).has('reset')) location.reload();
});

async function main(): Promise<void> {
  await initializeAccount((pause) => {
    blocked = pause;
    if (game) {
      if (pause) game.pause();
      else game.resume();
    }
    const container = document.getElementById('game');
    if (container) container.inert = pause;
  }, () => {
    if (!game || !game.scene.isActive('title')) {
      throw new Error('Retourne au menu titre avant de lancer la sandbox.');
    }
    startSandbox();
    game.scene.getScene('title').scene.start('sandbox');
  });
  const { startGame } = await import('./game');
  game = startGame();
  if (blocked) game.pause();
}

void main().catch((error: unknown) => {
  console.error('Game initialization failed:', error);
  const message = document.createElement('p');
  message.setAttribute('role', 'alert');
  message.textContent = `Démarrage impossible : ${error instanceof Error ? error.message : String(error)}. Rechargez la page pour réessayer.`;
  document.body.append(message);
});
