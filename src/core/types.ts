/** Types de base du jeu — tout est data-driven. */

export type Team = 'player' | 'enemy';

export type WeaponType = 'sword' | 'lance' | 'axe' | 'bow' | 'fire' | 'thunder' | 'wind' | 'staff';

export interface Weapon {
  name: string;
  type: WeaponType;
  might: number;
  hit: number;
  crit: number;
  minRange: number;
  maxRange: number;
}

export interface Stats {
  hp: number;
  str: number;
  skl: number;
  spd: number;
  def: number;
  lck: number;
}

/** Type de déplacement : détermine le coût de chaque terrain (voir moveCostFor). */
export type MoveType = 'foot' | 'mounted' | 'armor' | 'flying' | 'brigand';

export interface UnitClass {
  name: string;
  move: number;
  /** Par défaut : infanterie ('foot'). */
  moveType?: MoveType;
  /** Résistance magique = Déf / 2 + ce bonus (les mages encaissent bien la magie). */
  resBonus?: number;
  color: number;
  /** Lettre affichée en secours si le sprite manque. */
  glyph: string;
  /** Clé du spritesheet dans public/sprites/<sprite>-stand.png */
  sprite: string;
  /** Hauteur d'une frame du spritesheet stand (16 infanterie, 32 monté). */
  frameH: number;
  /** Probabilité (en %) de gagner +1 dans chaque stat à chaque niveau. */
  growths: Stats;
  /** Classe avancée obtenue par promotion. */
  promoted?: boolean;
}

export interface Item {
  name: string;
  /** PV rendus à l'utilisation. */
  heals: number;
  uses: number;
}

export interface Unit {
  id: string;
  name: string;
  team: Team;
  klass: UnitClass;
  stats: Stats;
  level: number;
  xp: number;
  currentHp: number;
  weapon: Weapon;
  items: Item[];
  x: number;
  y: number;
  hasActed: boolean;
  isLord: boolean;
}

export type TerrainType =
  | 'plain'
  | 'forest'
  | 'mountain'
  | 'fort'
  | 'wall'
  | 'water'
  | 'road'
  | 'bridge'
  | 'house'
  | 'cracked';

export interface Terrain {
  type: TerrainType;
  name: string;
  moveCost: number; // Infinity = infranchissable
  avoidBonus: number;
  defBonus: number;
  color: number;
}

export interface CombatForecast {
  damage: number;
  hit: number;
  crit: number;
  doubles: boolean;
  canCounter: boolean;
}
