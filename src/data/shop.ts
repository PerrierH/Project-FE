import { grantXp } from '../core/leveling';
import type { RosterUnit, RunState } from '../run/run';
import { rosterClass } from '../run/run';

export interface ShopOffer {
  id: string;
  label: string;
  price: number;
  /** Offre d'équipe : pas de destinataire à choisir. */
  teamWide?: boolean;
  /** Applique l'achat au membre choisi ; renvoie un message de résultat. */
  apply: (unit: RosterUnit, run: RunState) => string;
}

function statOffer(id: string, label: string, price: number, key: 'str' | 'skl' | 'spd' | 'def' | 'lck', name: string): ShopOffer {
  return {
    id,
    label,
    price,
    apply: (u) => {
      u.stats[key]++;
      return `+1 ${name}`;
    },
  };
}

const POOL: ShopOffer[] = [
  {
    id: 'seal',
    label: '🎖 Sceau de maître (promotion au niv. 10)',
    price: 120,
    teamWide: true,
    apply: (_u, run) => {
      run.seals++;
      return `Sceaux de maître : ${run.seals}`;
    },
  },
  {
    id: 'vuln',
    label: '🧪 Vulnéraire (soigne 10 PV, 3 usages)',
    price: 20,
    apply: (u) => {
      u.items.push({ name: 'Vulnéraire', heals: 10, uses: 3 });
      return 'reçoit un Vulnéraire';
    },
  },
  {
    id: 'elixir',
    label: '⚗ Élixir (soigne 40 PV, 1 usage)',
    price: 40,
    apply: (u) => {
      u.items.push({ name: 'Élixir', heals: 40, uses: 1 });
      return 'reçoit un Élixir';
    },
  },
  {
    id: 'hp',
    label: '❤ Baie de vie (+5 PV max)',
    price: 50,
    apply: (u) => {
      u.stats.hp += 5;
      u.currentHp += 5;
      return '+5 PV max';
    },
  },
  statOffer('str', '💪 Tonique de force (+1 Force)', 60, 'str', 'Force'),
  statOffer('def', '🛡 Bouclier béni (+1 Défense)', 60, 'def', 'Défense'),
  statOffer('spd', '🏃 Bottes légères (+1 Vitesse)', 60, 'spd', 'Vitesse'),
  statOffer('skl', '🎯 Lunette de précision (+1 Compétence)', 55, 'skl', 'Compétence'),
  {
    id: 'tome',
    label: '📖 Parchemin d\'expérience (+60 XP)',
    price: 45,
    apply: (u) => {
      const ups = grantXp(u, rosterClass(u).growths, 60);
      return ups.length > 0 ? `+60 XP et passe niveau ${u.level} !` : '+60 XP';
    },
  },
];

/** Tire 5 offres ; le Vulnéraire est toujours en rayon. */
export function drawShopStock(): ShopOffer[] {
  const rest = POOL.filter((o) => o.id !== 'vuln');
  const picked: ShopOffer[] = POOL.filter((o) => o.id === 'vuln');
  while (picked.length < 5 && rest.length > 0) {
    picked.push(rest.splice(Math.floor(Math.random() * rest.length), 1)[0]);
  }
  return picked;
}
