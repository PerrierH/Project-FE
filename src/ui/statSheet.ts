import Phaser from 'phaser';
import type { Item, MoveType, Stats, Team, UnitClass, Weapon } from '../core/types';
import { XP_PER_LEVEL } from '../core/leveling';

const MOVE_LABEL: Record<MoveType, string> = {
  foot: 'infanterie',
  mounted: 'monté : ni montagne ni eau, forêt lente',
  armor: 'armure : ni montagne ni eau, forêt lente',
  flying: 'vol : ignore le relief et l\'eau',
  brigand: 'agile : montagne facilitée',
};

export interface StatSheetData {
  name: string;
  team: Team;
  klass: UnitClass;
  level: number;
  xp: number;
  currentHp: number;
  stats: Stats;
  weapon: Weapon;
  items: Item[];
  promoted?: boolean;
  dead?: boolean;
  /** Affiche les taux de croissance (unités du joueur uniquement). */
  showGrowths?: boolean;
}

const ROWS: { key: keyof Stats; label: string }[] = [
  { key: 'str', label: 'Force' },
  { key: 'skl', label: 'Compétence' },
  { key: 'spd', label: 'Vitesse' },
  { key: 'lck', label: 'Chance' },
  { key: 'def', label: 'Défense' },
];

const WEAPON_TYPES: Record<string, string> = { sword: 'Épée', lance: 'Lance', axe: 'Hache', bow: 'Arc', fire: 'Feu', thunder: 'Foudre', wind: 'Vent', staff: 'Bâton' };

/** Fiche de statistiques façon Fire Emblem ; un clic (ou Échap) la ferme. */
export function showStatSheet(scene: Phaser.Scene, d: StatSheetData): void {
  const { width, height } = scene.scale;
  const cx = width / 2;
  const cy = height / 2;
  const w = Math.min(560, width - 20);
  const h = 400;
  const left = cx - w / 2 + 24;
  const top = cy - h / 2;

  const objs: Phaser.GameObjects.GameObject[] = [];
  const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
    objs.push(o);
    if ('setDepth' in o) (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(50);
    return o;
  };

  const block = add(scene.add.rectangle(0, 0, width, height, 0x000000, 0.75).setOrigin(0).setInteractive());
  add(scene.add.rectangle(cx, cy, w, h, 0x1c2238).setStrokeStyle(3, d.promoted ? 0xffdd88 : 0x6688cc));

  const star = d.promoted ? '★ ' : '';
  add(scene.add.text(left, top + 14, `${star}${d.name}`, { fontSize: '24px', fontStyle: 'bold', color: d.promoted ? '#ffdd88' : '#e8ecff' }));
  add(scene.add.text(left, top + 46, `${d.klass.name}  ·  Niv. ${d.level}  ·  Mvt ${d.klass.move} (${MOVE_LABEL[d.klass.moveType ?? 'foot']})${d.dead ? '  ·  ☠ tombé' : ''}`, { fontSize: '15px', color: '#aabbdd' }));

  const sprite = d.team === 'enemy' ? `${d.klass.sprite}-enemy` : d.klass.sprite;
  if (scene.textures.exists(sprite)) {
    const spr = add(scene.add.sprite(cx + w / 2 - 70, top + 80, sprite).setOrigin(0.5, 1).setScale(4));
    if (!d.dead && scene.anims.exists(`${sprite}-idle`)) spr.play(`${sprite}-idle`);
  }

  // PV et XP
  const barW = 220;
  const hpRatio = Math.max(0, Math.min(1, d.currentHp / d.stats.hp));
  add(scene.add.text(left, top + 82, `PV ${d.currentHp} / ${d.stats.hp}`, { fontSize: '15px', color: '#ffffff' }));
  add(scene.add.rectangle(left + 110, top + 91, barW, 10, 0x333344).setOrigin(0, 0.5));
  add(scene.add.rectangle(left + 110, top + 91, barW * hpRatio, 10, hpRatio > 0.5 ? 0x55cc77 : hpRatio > 0.25 ? 0xddbb44 : 0xdd5555).setOrigin(0, 0.5));
  add(scene.add.text(left, top + 106, `XP ${d.xp} / ${XP_PER_LEVEL}`, { fontSize: '15px', color: '#ffffff' }));
  add(scene.add.rectangle(left + 110, top + 115, barW, 10, 0x333344).setOrigin(0, 0.5));
  add(scene.add.rectangle(left + 110, top + 115, barW * Math.min(1, d.xp / XP_PER_LEVEL), 10, 0x66aaff).setOrigin(0, 0.5));

  // Statistiques (barres sur 30)
  const rowsTop = top + 146;
  ROWS.forEach((row, i) => {
    const y = rowsTop + i * 28;
    const v = d.stats[row.key];
    add(scene.add.text(left, y, row.label, { fontSize: '15px', color: '#ccddee' }));
    add(scene.add.text(left + 110, y, String(v), { fontSize: '15px', fontStyle: 'bold', color: '#ffffff' }));
    add(scene.add.rectangle(left + 150, y + 9, 180, 8, 0x333344).setOrigin(0, 0.5));
    add(scene.add.rectangle(left + 150, y + 9, 180 * Math.min(1, v / 30), 8, 0x88aaff).setOrigin(0, 0.5));
    if (d.showGrowths) {
      add(scene.add.text(left + 350, y, `+${d.klass.growths[row.key]} %`, { fontSize: '13px', color: '#99ddbb' }));
    }
  });
  if (d.showGrowths) {
    add(scene.add.text(left + 350, rowsTop - 20, 'Croissance / niv.', { fontSize: '11px', color: '#779988' }));
  }

  // Arme et objets
  const w2 = d.weapon;
  const infoTop = rowsTop + ROWS.length * 28 + 8;
  add(scene.add.text(
    left,
    infoTop,
    `⚔ ${w2.name} (${WEAPON_TYPES[w2.type] ?? w2.type})  Puiss. ${w2.might}  Préc. ${w2.hit}  Crit ${w2.crit}  Portée ${w2.minRange === w2.maxRange ? w2.maxRange : `${w2.minRange}-${w2.maxRange}`}`,
    { fontSize: '13px', color: '#ffdd88' },
  ));
  add(scene.add.text(
    left,
    infoTop + 22,
    d.items.length > 0 ? `🎒 ${d.items.map((i) => `${i.name} (${i.uses})`).join(', ')}` : '🎒 Aucun objet',
    { fontSize: '13px', color: '#aabbdd' },
  ));
  add(scene.add.text(cx, cy + h / 2 - 16, '(clic ou Échap pour fermer)', { fontSize: '12px', color: '#778' }).setOrigin(0.5));

  const close = (): void => {
    scene.input.keyboard?.off('keydown-ESC', close);
    objs.forEach((o) => o.destroy());
  };
  block.on('pointerdown', close);
  scene.input.keyboard?.once('keydown-ESC', close);
}
