import { grantXp } from '../core/leveling';
import type { Stats } from '../core/types';
import { characterById } from './characters';
import type { RunState } from '../run/run';
import { aliveUnits, rosterClass } from '../run/run';

export interface EventChoice {
  label: string;
  enabled?: (run: RunState) => boolean;
  /** Applique les effets et renvoie le texte du résultat. */
  resolve: (run: RunState) => string;
}

export interface GameEvent {
  id: string;
  title: string;
  text: string;
  choices: EventChoice[];
}

const randomItem = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

function hurtAll(run: RunState, ratio: number): void {
  for (const r of aliveUnits(run)) {
    r.currentHp = Math.max(1, r.currentHp - Math.ceil(r.stats.hp * ratio));
  }
}

function xpAll(run: RunState, amount: number): number {
  let levelUps = 0;
  for (const r of aliveUnits(run)) {
    levelUps += grantXp(r, rosterClass(r).growths, amount).length;
  }
  return levelUps;
}

export const EVENTS: GameEvent[] = [
  {
    id: 'fountain',
    title: '⛲ Fontaine étrange',
    text: 'Une fontaine scintille au bord de la route. Son eau est-elle bonne à boire ?',
    choices: [
      {
        label: 'Boire (pile ou face)',
        resolve: (run) => {
          if (Math.random() < 0.5) {
            for (const r of aliveUnits(run)) r.currentHp = r.stats.hp;
            return 'L\'eau est pure ! Toute l\'équipe retrouve tous ses PV.';
          }
          hurtAll(run, 0.3);
          return 'L\'eau était viciée… tout le monde perd 30 % de ses PV.';
        },
      },
      {
        label: 'Remplir des gourdes (un Vulnéraire chacun)',
        resolve: (run) => {
          for (const r of aliveUnits(run)) r.items.push({ name: 'Vulnéraire', heals: 10, uses: 3 });
          return 'Chacun repart avec un Vulnéraire.';
        },
      },
      { label: 'Passer son chemin', resolve: () => 'Vous poursuivez sans vous arrêter.' },
    ],
  },
  {
    id: 'chest',
    title: '📦 Coffre abandonné',
    text: 'Un coffre ferré traîne dans un fossé. Piégé ? Peut-être.',
    choices: [
      {
        label: 'Ouvrir',
        resolve: (run) => {
          if (Math.random() < 0.6) {
            run.gold += 60;
            return 'Jackpot ! +60 or.';
          }
          hurtAll(run, 0.2);
          return 'Piège ! Des fléchettes touchent tout le monde (−20 % PV).';
        },
      },
      { label: 'Laisser', resolve: () => 'Prudence avant tout.' },
    ],
  },
  {
    id: 'trainer',
    title: '⚔ Maître d\'armes',
    text: 'Un vétéran propose d\'entraîner votre troupe, contre quelques pièces.',
    choices: [
      {
        label: 'Entraînement complet (−40 or, +50 XP chacun)',
        enabled: (run) => run.gold >= 40,
        resolve: (run) => {
          run.gold -= 40;
          const ups = xpAll(run, 50);
          return `Séance intense : +50 XP pour tous${ups > 0 ? ` (${ups} niveau${ups > 1 ? 'x' : ''} gagné${ups > 1 ? 's' : ''} !)` : ''}.`;
        },
      },
      {
        label: 'Regarder de loin (gratuit, +15 XP chacun)',
        resolve: (run) => {
          xpAll(run, 15);
          return 'Vous glanez quelques astuces : +15 XP pour tous.';
        },
      },
    ],
  },
  {
    id: 'altar',
    title: '🕯 Autel oublié',
    text: 'Un vieil autel couvert de mousse, encore tiède. Il semble écouter.',
    choices: [
      {
        label: 'Prier (un allié au hasard gagne +2 dans une stat)',
        resolve: (run) => {
          const r = randomItem(aliveUnits(run));
          const key = randomItem<keyof Stats>(['str', 'skl', 'spd', 'def', 'lck']);
          r.stats[key] += 2;
          return `${characterById(r.charId).name} est béni : +2 ${key.toUpperCase()}.`;
        },
      },
      {
        label: 'Offrir son sang (−25 % PV, +1 Force pour tous)',
        resolve: (run) => {
          hurtAll(run, 0.25);
          for (const r of aliveUnits(run)) r.stats.str++;
          return 'L\'autel accepte votre offrande : +1 Force pour tous.';
        },
      },
      { label: 'Partir', resolve: () => 'Vous laissez l\'autel à son silence.' },
    ],
  },
];

export function randomEvent(): GameEvent {
  return randomItem(EVENTS);
}
