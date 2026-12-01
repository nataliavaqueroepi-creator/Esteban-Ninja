import { CoinItem, EnemySlug, Flagpole, LevelDefinition, TILE_SIZE, TileCell, TileKind } from './types';

export interface ParsedLevel {
  definition: LevelDefinition;
  widthCols: number;
  heightRows: number;
  widthPx: number;
  heightPx: number;
  tiles: TileCell[][];
  coins: CoinItem[];
  enemies: EnemySlug[];
  spawnX: number;
  spawnY: number;
  flagpole: Flagpole;
}

export const LEVEL_META: Omit<LevelDefinition, 'rows'>[] = [
  {
    id: 1,
    code: '1-1',
    name: 'Distrito Neón',
    subtitle: 'Avenida futurista nocturna con bloques sorpresa y babosas verdes',
    skyColors: ['#040817', '#0D1B3E', '#1C2E5A'],
    accentColor: '#38BDF8',
  },
  {
    id: 2,
    code: '1-2',
    name: 'Puentes Aéreos',
    subtitle: 'Plataformas flotantes sobre el abismo de la gran metrópoli',
    skyColors: ['#06071A', '#161645', '#2A1D54'],
    accentColor: '#C084FC',
  },
  {
    id: 3,
    code: '1-3',
    name: 'Torres del Horizonte',
    subtitle: 'Desafío final entre rascacielos iluminados y babosas veloces',
    skyColors: ['#030B16', '#0A253B', '#14435C'],
    accentColor: '#22D3EE',
  },
];

export const TOTAL_LEVELS = LEVEL_META.length;

export function isSolidTile(kind: TileKind): boolean {
  return kind !== 'EMPTY';
}

export function isOneWayPlatform(kind: TileKind): boolean {
  return kind === 'PLATFORM';
}

class LevelBuilder {
  private readonly rows = 17;
  private readonly cols: number;
  private readonly grid: TileCell[][];
  private readonly coins: CoinItem[] = [];
  private readonly enemies: EnemySlug[] = [];
  private coinId = 1;
  private enemyId = 1;
  private flagCol: number;
  public spawnX = 3 * TILE_SIZE;
  public spawnY = 12 * TILE_SIZE;

  constructor(cols: number) {
    this.cols = cols;
    this.flagCol = cols - 10;
    this.grid = Array.from({ length: this.rows }, () =>
      Array.from({ length: cols }, () => ({
        kind: 'EMPTY' as TileKind,
        bumpOffset: 0,
        bumpVel: 0,
        hitsLeft: 1,
      }))
    );

    // Fill baseline futuristic street (rows 14..16)
    for (let c = 0; c < cols; c++) {
      this.setTile(c, 14, 'GROUND');
      this.setTile(c, 15, 'GROUND_DEEP');
      this.setTile(c, 16, 'GROUND_DEEP');
    }
  }

  public setTile(c: number, r: number, kind: TileKind, hitsLeft = 1): void {
    if (r < 0 || r >= this.rows || c < 0 || c >= this.cols) return;
    this.grid[r][c] = { kind, bumpOffset: 0, bumpVel: 0, hitsLeft };
  }

  public carvePit(startCol: number, width: number): void {
    for (let c = startCol; c < startCol + width; c++) {
      this.setTile(c, 14, 'EMPTY');
      this.setTile(c, 15, 'EMPTY');
      this.setTile(c, 16, 'EMPTY');
    }
  }

  public addPipe(col: number, heightTiles: number, baseRow = 14): void {
    const topRow = baseRow - heightTiles;
    this.setTile(col, topRow, 'PIPE_TL');
    this.setTile(col + 1, topRow, 'PIPE_TR');
    for (let r = topRow + 1; r < baseRow; r++) {
      this.setTile(col, r, 'PIPE_BL');
      this.setTile(col + 1, r, 'PIPE_BR');
    }
  }

  public addPlatform(startCol: number, row: number, width: number): void {
    for (let c = startCol; c < startCol + width; c++) {
      this.setTile(c, row, 'PLATFORM');
    }
  }

  public addBlockPattern(startCol: number, row: number, pattern: string): void {
    for (let i = 0; i < pattern.length; i++) {
      const ch = pattern[i];
      const c = startCol + i;
      if (ch === 'B') this.setTile(c, row, 'BRICK');
      else if (ch === '?') this.setTile(c, row, 'QUESTION_COIN', 1);
      else if (ch === 'M') this.setTile(c, row, 'QUESTION_MULTI', 4);
      else if (ch === 'H') this.setTile(c, row, 'QUESTION_HEART', 1);
      else if (ch === 'R') this.setTile(c, row, 'QUESTION_STAR', 1);
      else if (ch === 'S') this.setTile(c, row, 'STAIR');
    }
  }

  public addCoinLine(startCol: number, row: number, count: number, step = 1): void {
    for (let i = 0; i < count; i++) {
      this.addCoin(startCol + i * step, row);
    }
  }

  public addCoinArc(centerCol: number, baseRow: number, width: number): void {
    const half = Math.floor(width / 2);
    for (let dx = -half; dx <= half; dx++) {
      const dist = Math.abs(dx);
      const yLift = dist === 0 ? 1.3 : dist === 1 ? 0.8 : 0.1;
      this.coins.push({
        id: this.coinId++,
        x: (centerCol + dx) * TILE_SIZE + TILE_SIZE / 2,
        y: (baseRow - yLift) * TILE_SIZE + TILE_SIZE / 2,
        collected: false,
        bobOffset: ((centerCol + dx) * 0.45) % (Math.PI * 2),
      });
    }
  }

  public addCoin(col: number, row: number): void {
    this.coins.push({
      id: this.coinId++,
      x: col * TILE_SIZE + TILE_SIZE / 2,
      y: row * TILE_SIZE + TILE_SIZE / 2,
      collected: false,
      bobOffset: (col * 0.4 + row * 0.25) % (Math.PI * 2),
    });
  }

  public addSlug(col: number, standingOnRow: number, variant: 'normal' | 'fast' = 'normal', patrolEdge = true): void {
    const speed = variant === 'fast' ? 114 : 68;
    this.enemies.push({
      id: this.enemyId++,
      x: col * TILE_SIZE,
      y: standingOnRow * TILE_SIZE - 24,
      w: 30,
      h: 24,
      vx: -speed,
      vy: 0,
      speed,
      facing: -1,
      variant,
      alive: true,
      squashed: false,
      squashTimer: 0,
      animTimer: (col * 0.6) % 10,
      patrolTurnAtEdge: patrolEdge,
    });
  }

  public addFinaleStaircaseAndFlag(stairStartCol: number, steps = 5): void {
    for (let s = 0; s < steps; s++) {
      const col = stairStartCol + s;
      for (let h = 0; h <= s; h++) {
        this.setTile(col, 13 - h, 'STAIR');
      }
    }
    // Flat landing ledge at top of stairs
    const topCol = stairStartCol + steps;
    for (let h = 0; h < steps; h++) {
      this.setTile(topCol, 13 - h, 'STAIR');
    }
    this.flagCol = topCol + 5;
  }

  public build(levelIndex: number): ParsedLevel {
    const meta = LEVEL_META[levelIndex % LEVEL_META.length];
    const groundRow = 14;
    const flagpole: Flagpole = {
      x: this.flagCol * TILE_SIZE + TILE_SIZE / 2,
      topY: (groundRow - 9) * TILE_SIZE,
      bottomY: groundRow * TILE_SIZE,
      flagY: (groundRow - 8.4) * TILE_SIZE,
      reached: false,
      castleX: (this.flagCol + 4) * TILE_SIZE,
    };

    return {
      definition: { ...meta, rows: [] },
      widthCols: this.cols,
      heightRows: this.rows,
      widthPx: this.cols * TILE_SIZE,
      heightPx: this.rows * TILE_SIZE,
      tiles: this.grid,
      coins: this.coins,
      enemies: this.enemies,
      spawnX: this.spawnX,
      spawnY: this.spawnY,
      flagpole,
    };
  }
}

function buildLevel1(): ParsedLevel {
  const b = new LevelBuilder(146);
  b.spawnX = 3 * TILE_SIZE;
  b.spawnY = 12 * TILE_SIZE;

  // Opening surprise block & coin trail
  b.addBlockPattern(12, 11, '?');
  b.addCoinLine(9, 13, 3);
  b.addBlockPattern(17, 11, 'B?B?B');
  b.addBlockPattern(19, 8, '?');
  b.addCoinLine(18, 10, 3);
  b.addSlug(21, 14, 'normal');

  // First retro green pipe
  b.addPipe(27, 2);
  b.addCoinArc(28, 11, 3);
  b.addSlug(33, 14, 'normal');

  // First abyss pit with inviting gold coin arc
  b.carvePit(37, 3);
  b.addCoinArc(38, 12, 3);

  // Elevated hover-platform section + patrolling slug
  b.addPlatform(43, 11, 6);
  b.addCoinLine(44, 10, 4);
  b.addSlug(46, 11, 'normal');
  b.addSlug(49, 14, 'normal');

  // High bonus hover-platform with multi-coin block
  b.addPlatform(51, 8, 5);
  b.addCoinLine(52, 7, 3);
  b.addBlockPattern(58, 11, 'B?M?B');
  b.addPipe(65, 3);
  b.addSlug(62, 14, 'normal');

  // Second abyss with mid-air floating rescue/path platform
  b.carvePit(70, 4);
  b.addPlatform(71, 11, 2);
  b.addCoinLine(71, 10, 2);

  // Double-tier neon brick arena with Extra Heart & Turbo Star
  b.addBlockPattern(78, 11, 'B?H?B');
  b.addSlug(80, 14, 'normal');
  b.addSlug(86, 14, 'normal');
  b.addPlatform(85, 8, 6);
  b.addBlockPattern(87, 5, '?R?');
  b.addCoinLine(86, 7, 4);

  // Pipe canyon + patrolling slugs
  b.addPipe(94, 2);
  b.addSlug(99, 14, 'normal');
  b.addPipe(103, 3);
  b.addCoinArc(100, 11, 3);

  // Third abyss with sky-bridge platforms
  b.carvePit(108, 3);
  b.addCoinArc(109, 12, 3);
  b.addPlatform(113, 11, 5);
  b.addSlug(115, 11, 'normal');
  b.addBlockPattern(114, 8, 'B?B');
  b.addCoinLine(114, 7, 3);

  // Final sprint before staircase
  b.addSlug(122, 14, 'normal');
  b.addBlockPattern(121, 11, '??');
  b.addFinaleStaircaseAndFlag(128, 5);

  return b.build(0);
}

function buildLevel2(): ParsedLevel {
  const b = new LevelBuilder(156);
  b.spawnX = 3 * TILE_SIZE;
  b.spawnY = 12 * TILE_SIZE;

  // Warm-up blocks & first slug
  b.addBlockPattern(10, 11, 'B?B');
  b.addCoinLine(10, 10, 3);
  b.addSlug(16, 14, 'normal');

  // Aerial bridge #1 over wide neon chasm
  b.carvePit(20, 14);
  b.addPlatform(21, 12, 4);
  b.addCoinLine(22, 11, 2);
  b.addPlatform(27, 10, 5);
  b.addSlug(29, 10, 'normal');
  b.addBlockPattern(28, 7, 'B?B');
  b.addCoinLine(28, 6, 3);

  // Mid island with pipe & multi-coin surprise
  b.addPipe(37, 2);
  b.addBlockPattern(41, 11, '?M?');
  b.addSlug(45, 14, 'fast');

  // Aerial bridge #2 with dual paths (high star path & lower coin path)
  b.carvePit(50, 16);
  b.addPlatform(51, 12, 4);
  b.addPlatform(57, 11, 4);
  b.addCoinLine(58, 10, 2);
  b.addPlatform(56, 8, 5);
  b.addBlockPattern(58, 5, 'R');
  b.addCoinLine(57, 7, 3);
  b.addPlatform(63, 12, 3);

  // Rooftop plaza with patrolling slugs
  b.addSlug(70, 14, 'normal');
  b.addSlug(75, 14, 'fast');
  b.addBlockPattern(71, 11, 'B?H?B');
  b.addPipe(80, 3);
  b.addCoinArc(81, 10, 3);

  // Stepping pits with floating hover decks
  b.carvePit(86, 4);
  b.addPlatform(87, 11, 2);
  b.addCoinLine(87, 10, 2);
  b.addSlug(93, 14, 'fast');

  b.carvePit(98, 4);
  b.addPlatform(99, 10, 3);
  b.addCoinLine(99, 9, 3);

  // High-altitude neon highway
  b.addBlockPattern(106, 11, 'B?B?B');
  b.addPlatform(113, 10, 6);
  b.addSlug(116, 10, 'fast');
  b.addCoinLine(114, 9, 4);
  b.addPlatform(121, 8, 5);
  b.addBlockPattern(122, 5, '?M?');
  b.addPipe(129, 2);
  b.addSlug(133, 14, 'normal');

  b.addFinaleStaircaseAndFlag(138, 5);
  return b.build(1);
}

function buildLevel3(): ParsedLevel {
  const b = new LevelBuilder(164);
  b.spawnX = 3 * TILE_SIZE;
  b.spawnY = 12 * TILE_SIZE;

  // Fast intro with pipes and turbo slugs
  b.addBlockPattern(10, 11, '?B?');
  b.addSlug(15, 14, 'fast');
  b.addPipe(19, 2);
  b.carvePit(23, 3);
  b.addCoinArc(24, 12, 3);

  // Skyscraper climb
  b.addPlatform(28, 11, 5);
  b.addSlug(30, 11, 'normal');
  b.addPlatform(35, 8, 5);
  b.addBlockPattern(36, 5, 'B?M?B');
  b.addCoinLine(36, 7, 3);

  // Abyss gauntlet with hover pads
  b.carvePit(42, 13);
  b.addPlatform(43, 11, 3);
  b.addCoinLine(43, 10, 3);
  b.addPlatform(48, 9, 4);
  b.addSlug(50, 9, 'fast');
  b.addPlatform(53, 11, 2);

  // Mid tower with Extra Heart & Star
  b.addPipe(58, 3);
  b.addSlug(63, 14, 'fast');
  b.addBlockPattern(62, 11, 'B?H?B');
  b.addPlatform(69, 8, 5);
  b.addBlockPattern(71, 5, 'R');
  b.addCoinLine(70, 7, 3);

  // Twin pipes & slug ambush
  b.addPipe(77, 2);
  b.addSlug(81, 14, 'fast');
  b.addSlug(85, 14, 'normal');
  b.addPipe(89, 3);
  b.addCoinArc(84, 11, 5);

  // Dramatic final chasm run
  b.carvePit(94, 4);
  b.addPlatform(95, 11, 2);
  b.addCoinLine(95, 10, 2);

  b.addSlug(101, 14, 'fast');
  b.addBlockPattern(102, 11, 'B?M?B');
  b.carvePit(109, 4);
  b.addPlatform(110, 10, 3);
  b.addCoinLine(110, 9, 3);

  b.addPlatform(117, 11, 6);
  b.addSlug(120, 11, 'fast');
  b.addPlatform(125, 8, 5);
  b.addCoinLine(126, 7, 3);
  b.addSlug(133, 14, 'fast');
  b.addPipe(137, 2);
  b.addSlug(141, 14, 'normal');

  b.addFinaleStaircaseAndFlag(145, 6);
  return b.build(2);
}

export function parseLevel(levelIndex: number): ParsedLevel {
  const idx = ((levelIndex % TOTAL_LEVELS) + TOTAL_LEVELS) % TOTAL_LEVELS;
  if (idx === 0) return buildLevel1();
  if (idx === 1) return buildLevel2();
  return buildLevel3();
}
