import type { Stats } from './types';

export const MAX_LEVEL = 20;
export const XP_PER_LEVEL = 100;
/** Multiplicateur d'XP des combats : règle la vitesse pour atteindre le niveau de promotion. */
const XP_RATE = 14;

const STAT_KEYS: Array<keyof Stats> = ['hp', 'str', 'skl', 'spd', 'def', 'lck'];

export const STAT_LABELS: Record<keyof Stats, string> = {
  hp: 'PV',
  str: 'Force',
  skl: 'Comp',
  spd: 'Vit',
  def: 'Déf',
  lck: 'Chance',
};

/** Tout ce qui peut gagner de l'expérience : unité de combat ou membre du roster. */
export interface Levelable {
  level: number;
  xp: number;
  stats: Stats;
  currentHp: number;
}

export interface LevelUp {
  level: number;
  gains: Partial<Stats>;
}

/** Ajoute de l'XP et applique les montées de niveau (gains aléatoires selon les croissances). */
export function grantXp(target: Levelable, growths: Stats, amount: number): LevelUp[] {
  const ups: LevelUp[] = [];
  if (target.level >= MAX_LEVEL) return ups;
  target.xp += amount;
  while (target.xp >= XP_PER_LEVEL && target.level < MAX_LEVEL) {
    target.xp -= XP_PER_LEVEL;
    target.level++;
    const gains: Partial<Stats> = {};
    for (const key of STAT_KEYS) {
      if (Math.random() * 100 < growths[key]) {
        target.stats[key]++;
        gains[key] = 1;
        if (key === 'hp') target.currentHp++;
      }
    }
    ups.push({ level: target.level, gains });
  }
  if (target.level >= MAX_LEVEL) target.xp = 0;
  return ups;
}

/** XP gagnée pour un combat : plus l'ennemi est fort, plus on apprend ; tuer rapporte gros. */
export function xpForFight(playerLevel: number, foeLevel: number, killed: boolean): number {
  const diff = foeLevel - playerLevel;
  let xp = clamp(8 + 3 * diff, 2, 30);
  if (killed) xp += clamp(20 + 4 * diff, 5, 60);
  return xp * XP_RATE;
}

export function describeGains(gains: Partial<Stats>): string {
  const parts = STAT_KEYS.filter((k) => gains[k]).map((k) => `+1 ${STAT_LABELS[k]}`);
  return parts.length > 0 ? parts.join(', ') : 'aucun gain…';
}

/** Stats attendues d'un personnage de niveau donné (croissances moyennes), pour les recrues. */
export function statsAtLevel(base: Stats, growths: Stats, level: number): Stats {
  const out = { ...base };
  for (const key of STAT_KEYS) out[key] += Math.round(((level - 1) * growths[key]) / 100);
  return out;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
