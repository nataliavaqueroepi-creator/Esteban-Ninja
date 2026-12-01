export const TILE_SIZE = 32;
export const CANVAS_WIDTH = 960;
export const CANVAS_HEIGHT = 544; // 17 tiles tall, 30 tiles wide

export type GameStatus =
  | 'TITLE'
  | 'PLAYING'
  | 'PAUSED'
  | 'LEVEL_CLEAR'
  | 'VICTORY'
  | 'GAME_OVER';

export type TileKind =
  | 'EMPTY'
  | 'GROUND'
  | 'GROUND_DEEP'
  | 'BRICK'
  | 'QUESTION_COIN'
  | 'QUESTION_MULTI'
  | 'QUESTION_HEART'
  | 'QUESTION_STAR'
  | 'USED'
  | 'PLATFORM'
  | 'STAIR'
  | 'PIPE_TL'
  | 'PIPE_TR'
  | 'PIPE_BL'
  | 'PIPE_BR';

export interface TileCell {
  kind: TileKind;
  bumpOffset: number; // Animated upward bounce when hit from below
  bumpVel: number;
  hitsLeft: number; // For multi-coin question blocks
}

export interface Player {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  onGround: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  jumpHeld: boolean;
  invulnTimer: number;
  starTimer: number;
  animTimer: number;
  runFrame: number;
  stompCombo: number;
  skidding: boolean;
  flagSliding: boolean;
  flagWalking: boolean;
  dead: boolean;
  deathTimer: number;
}

export interface EnemySlug {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  speed: number;
  facing: 1 | -1;
  variant: 'normal' | 'fast';
  alive: boolean;
  squashed: boolean;
  squashTimer: number;
  animTimer: number;
  patrolTurnAtEdge: boolean;
}

export interface CoinItem {
  id: number;
  x: number;
  y: number;
  collected: boolean;
  bobOffset: number;
}

export interface PowerupItem {
  id: number;
  kind: 'heart' | 'star' | 'pop_coin';
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  collected: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface Flagpole {
  x: number; // World X of pole center
  topY: number;
  bottomY: number;
  flagY: number;
  reached: boolean;
  castleX: number;
}

export interface LevelDefinition {
  id: number;
  code: string;
  name: string;
  subtitle: string;
  skyColors: [string, string, string];
  accentColor: string;
  rows: string[];
}

export interface HudSnapshot {
  status: GameStatus;
  score: number;
  highScore: number;
  coins: number;
  totalCoinsInLevel: number;
  lives: number;
  levelIndex: number;
  levelCode: string;
  levelName: string;
  enemiesDefeated: number;
  starActive: boolean;
  levelBonus: number;
  totalLevels: number;
}

export interface InputState {
  left: boolean;
  right: boolean;
  jump: boolean;
  jumpPressedThisFrame: boolean;
}
