import { ParsedLevel } from './levels';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CoinItem,
  EnemySlug,
  Flagpole,
  FloatingText,
  Particle,
  Player,
  PowerupItem,
  TILE_SIZE,
  TileCell,
} from './types';

interface StarPoint {
  x: number;
  y: number;
  size: number;
  phase: number;
  speed: number;
}

interface Building {
  x: number;
  w: number;
  h: number;
  spire: boolean;
  beacon: boolean;
  windowColor: string;
  trimColor: string;
  cols: number;
  rows: number;
  seed: number;
}

// Deterministic pseudo-random generator for clean, jitter-free night skyline
function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const STARS: StarPoint[] = (() => {
  const rand = seededRandom(4207);
  return Array.from({ length: 75 }, () => ({
    x: Math.floor(rand() * CANVAS_WIDTH),
    y: Math.floor(rand() * (CANVAS_HEIGHT * 0.58)),
    size: rand() > 0.78 ? 3 : 2,
    phase: rand() * Math.PI * 2,
    speed: 1.5 + rand() * 3,
  }));
})();

function createSkyline(seed: number, spanWidth: number, minH: number, maxH: number, isNear: boolean): Building[] {
  const rand = seededRandom(seed);
  const buildings: Building[] = [];
  let cursor = 0;
  const winColors = isNear ? ['#38BDF8', '#FDE047', '#F472B6', '#34D399'] : ['#FBBF24', '#38BDF8', '#818CF8'];
  const trimColors = isNear ? ['#38BDF8', '#A855F7', '#22D3EE', '#F59E0B'] : ['#1E3A8A', '#312E81'];

  while (cursor < spanWidth) {
    const w = Math.floor(46 + rand() * (isNear ? 68 : 54));
    const h = Math.floor(minH + rand() * (maxH - minH));
    buildings.push({
      x: cursor,
      w,
      h,
      spire: rand() > 0.55,
      beacon: rand() > 0.65,
      windowColor: winColors[Math.floor(rand() * winColors.length)],
      trimColor: trimColors[Math.floor(rand() * trimColors.length)],
      cols: Math.max(2, Math.floor((w - 14) / 12)),
      rows: Math.max(3, Math.floor((h - 24) / 16)),
      seed: Math.floor(rand() * 10000),
    });
    cursor += w + Math.floor(rand() * (isNear ? 24 : 10));
  }
  return buildings;
}

const FAR_BUILDINGS = createSkyline(1337, 2600, 140, 290, false);
const NEAR_BUILDINGS = createSkyline(9001, 3400, 95, 220, true);

export function drawBackground(
  ctx: CanvasRenderingContext2D,
  cameraX: number,
  time: number,
  level: ParsedLevel
): void {
  const [skyTop, skyMid, skyBot] = level.definition.skyColors;
  const grad = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
  grad.addColorStop(0, skyTop);
  grad.addColorStop(0.55, skyMid);
  grad.addColorStop(1, skyBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // Pixel stars
  for (const s of STARS) {
    const sx = ((s.x - cameraX * 0.04) % CANVAS_WIDTH + CANVAS_WIDTH) % CANVAS_WIDTH;
    const twinkle = 0.45 + 0.55 * Math.sin(time * s.speed + s.phase);
    ctx.fillStyle = `rgba(241, 245, 249, ${twinkle.toFixed(2)})`;
    ctx.fillRect(Math.floor(sx), s.y, s.size, s.size);
  }

  // Pixel crescent moon with soft halo
  const moonX = 770;
  const moonY = 76;
  ctx.fillStyle = 'rgba(254, 240, 138, 0.10)';
  ctx.fillRect(moonX - 28, moonY - 28, 56, 56);
  ctx.fillStyle = 'rgba(254, 240, 138, 0.16)';
  ctx.fillRect(moonX - 22, moonY - 22, 44, 44);
  ctx.fillStyle = '#FEF08A';
  ctx.fillRect(moonX - 14, moonY - 16, 28, 32);
  ctx.fillRect(moonX - 18, moonY - 12, 36, 24);
  ctx.fillStyle = skyTop;
  ctx.fillRect(moonX - 4, moonY - 14, 20, 24);
  ctx.fillRect(moonX, moonY - 18, 16, 28);

  // Far parallax futuristic skyline (0.16x)
  const farSpan = 2600;
  const farOffset = (cameraX * 0.16) % farSpan;
  for (const b of FAR_BUILDINGS) {
    for (let wrap = -1; wrap <= 1; wrap++) {
      const bx = Math.floor(b.x - farOffset + wrap * farSpan);
      if (bx + b.w < -20 || bx > CANVAS_WIDTH + 20) continue;
      const by = CANVAS_HEIGHT - 80 - b.h;

      ctx.fillStyle = '#0A1228';
      ctx.fillRect(bx, by, b.w, b.h + 100);
      ctx.fillStyle = b.trimColor;
      ctx.fillRect(bx, by, b.w, 2);

      if (b.spire) {
        const spireX = bx + Math.floor(b.w / 2) - 1;
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(spireX, by - 26, 3, 26);
        if (b.beacon) {
          const blink = Math.sin(time * 3.5 + b.seed) > 0.2;
          ctx.fillStyle = blink ? '#FB7185' : '#4C0519';
          ctx.fillRect(spireX - 1, by - 30, 5, 5);
        }
      }

      // Lit pixel windows
      for (let r = 0; r < b.rows; r++) {
        for (let c = 0; c < b.cols; c++) {
          const hash = (b.seed + r * 31 + c * 17) % 11;
          if (hash < 4) {
            ctx.fillStyle = hash === 0 ? '#FEF08A' : b.windowColor;
            ctx.globalAlpha = 0.45;
            ctx.fillRect(bx + 7 + c * 12, by + 10 + r * 16, 6, 8);
            ctx.globalAlpha = 1;
          }
        }
      }
    }
  }

  // Elevated futuristic monorail track + animated glowing hover-train
  const railY = 334;
  ctx.fillStyle = '#0F1B35';
  ctx.fillRect(0, railY, CANVAS_WIDTH, 8);
  ctx.fillStyle = level.definition.accentColor;
  ctx.globalAlpha = 0.45;
  ctx.fillRect(0, railY + 2, CANVAS_WIDTH, 2);
  ctx.globalAlpha = 1;

  // Monorail support pillars (parallax 0.28x)
  const pillarStep = 180;
  const pillarOffset = (cameraX * 0.28) % pillarStep;
  ctx.fillStyle = '#0B1429';
  for (let px = -pillarOffset; px < CANVAS_WIDTH + pillarStep; px += pillarStep) {
    ctx.fillRect(Math.floor(px), railY + 8, 12, CANVAS_HEIGHT - railY);
  }

  // Zipping neon hover-train
  const trainLoop = CANVAS_WIDTH + 600;
  const trainX = ((time * 140 - cameraX * 0.28) % trainLoop + trainLoop) % trainLoop - 220;
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(Math.floor(trainX), railY - 12, 132, 11);
  ctx.fillStyle = level.definition.accentColor;
  ctx.fillRect(Math.floor(trainX) + 4, railY - 9, 124, 3);
  ctx.fillStyle = '#FEF08A';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(Math.floor(trainX) + 10 + i * 20, railY - 6, 12, 3);
  }
  ctx.fillStyle = '#38BDF8';
  ctx.fillRect(Math.floor(trainX) + 128, railY - 9, 6, 6);

  // Near parallax futuristic towers (0.38x)
  const nearSpan = 3400;
  const nearOffset = (cameraX * 0.38) % nearSpan;
  for (const b of NEAR_BUILDINGS) {
    for (let wrap = -1; wrap <= 1; wrap++) {
      const bx = Math.floor(b.x - nearOffset + wrap * nearSpan);
      if (bx + b.w < -20 || bx > CANVAS_WIDTH + 20) continue;
      const by = CANVAS_HEIGHT - 60 - b.h;

      ctx.fillStyle = '#101B36';
      ctx.fillRect(bx, by, b.w, b.h + 80);
      // Neon roof trim
      ctx.fillStyle = b.trimColor;
      ctx.fillRect(bx, by, b.w, 3);
      ctx.fillStyle = '#0A1024';
      ctx.fillRect(bx + 2, by + 3, b.w - 4, 4);

      for (let r = 0; r < b.rows; r++) {
        for (let c = 0; c < b.cols; c++) {
          const hash = (b.seed + r * 19 + c * 23) % 9;
          if (hash < 4) {
            ctx.fillStyle = hash === 1 ? '#FDE047' : b.windowColor;
            ctx.globalAlpha = 0.7;
            ctx.fillRect(bx + 8 + c * 12, by + 12 + r * 16, 6, 8);
            ctx.globalAlpha = 1;
          }
        }
      }
    }
  }

  // Subtle dark chasm glow at bottom of screen so abyss pits stand out clearly
  const pitGlow = ctx.createLinearGradient(0, CANVAS_HEIGHT - 84, 0, CANVAS_HEIGHT);
  pitGlow.addColorStop(0, 'rgba(2, 6, 23, 0)');
  pitGlow.addColorStop(0.75, 'rgba(2, 6, 23, 0.72)');
  pitGlow.addColorStop(1, 'rgba(239, 68, 68, 0.28)');
  ctx.fillStyle = pitGlow;
  ctx.fillRect(0, CANVAS_HEIGHT - 84, CANVAS_WIDTH, 84);
}

export function drawTiles(
  ctx: CanvasRenderingContext2D,
  level: ParsedLevel,
  cameraX: number,
  time: number
): void {
  const startCol = Math.max(0, Math.floor(cameraX / TILE_SIZE) - 1);
  const endCol = Math.min(level.widthCols - 1, Math.ceil((cameraX + CANVAS_WIDTH) / TILE_SIZE) + 1);
  const accent = level.definition.accentColor;

  for (let r = 0; r < level.heightRows; r++) {
    for (let c = startCol; c <= endCol; c++) {
      const cell = level.tiles[r][c];
      if (cell.kind === 'EMPTY') continue;
      const sx = Math.floor(c * TILE_SIZE - cameraX);
      const sy = Math.floor(r * TILE_SIZE + cell.bumpOffset);
      drawSingleTile(ctx, cell, sx, sy, time, accent);
    }
  }
}

function drawSingleTile(
  ctx: CanvasRenderingContext2D,
  cell: TileCell,
  x: number,
  y: number,
  time: number,
  accent: string
): void {
  const T = TILE_SIZE;
  switch (cell.kind) {
    case 'GROUND': {
      // Dark steel road deck with neon curb & cyber grid
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(x, y, T, T);
      // Glowing futuristic curb strip
      ctx.fillStyle = accent;
      ctx.fillRect(x, y, T, 4);
      ctx.fillStyle = '#E0F2FE';
      ctx.fillRect(x + 4, y + 1, 10, 2);
      // Sub-pavement brick joints
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(x, y + 14, T, 2);
      ctx.fillRect(x + 15, y + 4, 2, 10);
      ctx.fillRect(x + 6, y + 16, 2, 16);
      ctx.fillRect(x + 24, y + 16, 2, 16);
      // Highlight bevel
      ctx.fillStyle = '#334155';
      ctx.fillRect(x + 2, y + 6, 11, 2);
      ctx.fillRect(x + 19, y + 6, 11, 2);
      break;
    }
    case 'GROUND_DEEP': {
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(x, y, T, T);
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(x + 2, y + 2, 12, 12);
      ctx.fillRect(x + 18, y + 2, 12, 12);
      ctx.fillRect(x + 10, y + 18, 12, 12);
      ctx.fillRect(x + 26, y + 18, 6, 12);
      ctx.fillRect(x, y + 18, 8, 12);
      break;
    }
    case 'BRICK': {
      // Retro neon-copper / twilight pixel bricks
      ctx.fillStyle = '#7C2D12';
      ctx.fillRect(x, y, T, T);
      ctx.fillStyle = '#C2410C';
      ctx.fillRect(x + 2, y + 2, 13, 12);
      ctx.fillRect(x + 17, y + 2, 13, 12);
      ctx.fillRect(x + 9, y + 17, 14, 13);
      ctx.fillRect(x + 2, y + 17, 5, 13);
      ctx.fillRect(x + 25, y + 17, 5, 13);
      // Top pixel highlight
      ctx.fillStyle = '#FB923C';
      ctx.fillRect(x + 2, y + 2, 13, 2);
      ctx.fillRect(x + 17, y + 2, 13, 2);
      ctx.fillRect(x + 9, y + 17, 14, 2);
      // Dark outline
      ctx.fillStyle = '#431407';
      ctx.fillRect(x, y + T - 2, T, 2);
      break;
    }
    case 'QUESTION_COIN':
    case 'QUESTION_MULTI':
    case 'QUESTION_HEART':
    case 'QUESTION_STAR': {
      // Glowing Golden Surprise ? Block (matching the glowing ? blocks in the user's photo!)
      const pulse = 0.5 + 0.5 * Math.sin(time * 6);
      ctx.fillStyle = '#78350F';
      ctx.fillRect(x, y, T, T);
      ctx.fillStyle = pulse > 0.5 ? '#F59E0B' : '#D97706';
      ctx.fillRect(x + 2, y + 2, T - 4, T - 4);
      // Bright bevel highlight
      ctx.fillStyle = '#FEF08A';
      ctx.fillRect(x + 2, y + 2, T - 4, 3);
      ctx.fillRect(x + 2, y + 2, 3, T - 4);
      // Bottom/right shadow
      ctx.fillStyle = '#B45309';
      ctx.fillRect(x + 4, y + T - 5, T - 6, 3);
      ctx.fillRect(x + T - 5, y + 4, 3, T - 6);
      // 4 Corner pixel rivets
      ctx.fillStyle = '#78350F';
      ctx.fillRect(x + 5, y + 5, 2, 2);
      ctx.fillRect(x + T - 7, y + 5, 2, 2);
      ctx.fillRect(x + 5, y + T - 7, 2, 2);
      ctx.fillRect(x + T - 7, y + T - 7, 2, 2);

      // Crisp pixel-art '?' mark with drop shadow
      const qBob = Math.round(Math.sin(time * 5) * 1);
      drawQuestionGlyph(ctx, x + 10, y + 7 + qBob, '#78350F');
      drawQuestionGlyph(ctx, x + 9, y + 6 + qBob, '#FFFFFF');
      break;
    }
    case 'USED': {
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(x, y, T, T);
      ctx.fillStyle = '#334155';
      ctx.fillRect(x + 2, y + 2, T - 4, T - 4);
      ctx.fillStyle = '#475569';
      ctx.fillRect(x + 2, y + 2, T - 4, 2);
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(x + 5, y + 5, 2, 2);
      ctx.fillRect(x + T - 7, y + 5, 2, 2);
      ctx.fillRect(x + 5, y + T - 7, 2, 2);
      ctx.fillRect(x + T - 7, y + T - 7, 2, 2);
      break;
    }
    case 'PLATFORM': {
      // Futuristic floating hover-platform with glowing thrusters underneath
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(x, y, T, 14);
      ctx.fillStyle = '#334155';
      ctx.fillRect(x + 1, y + 2, T - 2, 10);
      ctx.fillStyle = accent;
      ctx.fillRect(x, y, T, 3);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(x + 4, y + 1, 8, 1);
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(x + 15, y + 3, 2, 9);
      // Animated hover-thruster glow under platform
      const flameH = Math.sin(time * 18 + x * 0.1) > 0 ? 5 : 3;
      ctx.fillStyle = accent;
      ctx.fillRect(x + 6, y + 14, 4, flameH);
      ctx.fillRect(x + 22, y + 14, 4, flameH);
      ctx.fillStyle = '#E0F2FE';
      ctx.fillRect(x + 7, y + 14, 2, Math.max(2, flameH - 2));
      ctx.fillRect(x + 23, y + 14, 2, Math.max(2, flameH - 2));
      break;
    }
    case 'STAIR': {
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(x, y, T, T);
      ctx.fillStyle = '#334155';
      ctx.fillRect(x + 2, y + 2, T - 4, T - 4);
      ctx.fillStyle = '#64748B';
      ctx.fillRect(x + 2, y + 2, T - 4, 3);
      ctx.fillRect(x + 2, y + 2, 3, T - 4);
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(x + 5, y + T - 5, T - 7, 3);
      ctx.fillRect(x + T - 5, y + 5, 3, T - 7);
      ctx.fillStyle = accent;
      ctx.fillRect(x + 10, y + 10, 12, 12);
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(x + 12, y + 12, 8, 8);
      break;
    }
    case 'PIPE_TL':
    case 'PIPE_TR':
    case 'PIPE_BL':
    case 'PIPE_BR': {
      const isTop = cell.kind === 'PIPE_TL' || cell.kind === 'PIPE_TR';
      const isLeft = cell.kind === 'PIPE_TL' || cell.kind === 'PIPE_BL';
      const inset = isTop ? 0 : 3;
      const drawX = isLeft ? x + inset : x;
      const drawW = T - inset;

      // Pipe dark outline & green body
      ctx.fillStyle = '#052E16';
      ctx.fillRect(drawX, y, drawW, T);
      ctx.fillStyle = '#16A34A';
      ctx.fillRect(drawX + (isLeft ? 2 : 0), y + (isTop ? 2 : 0), drawW - 2, T - (isTop ? 2 : 0));

      if (isLeft) {
        // Bright specular highlight band
        ctx.fillStyle = '#4ADE80';
        ctx.fillRect(drawX + 5, y + (isTop ? 2 : 0), 6, T - (isTop ? 2 : 0));
        ctx.fillStyle = '#86EFAC';
        ctx.fillRect(drawX + 7, y + (isTop ? 2 : 0), 2, T - (isTop ? 2 : 0));
      } else {
        // Shaded right edge
        ctx.fillStyle = '#15803D';
        ctx.fillRect(drawX + drawW - 10, y + (isTop ? 2 : 0), 8, T - (isTop ? 2 : 0));
      }

      if (isTop) {
        // Pipe lip rim
        ctx.fillStyle = '#052E16';
        ctx.fillRect(drawX, y + 14, drawW, 3);
        ctx.fillStyle = '#86EFAC';
        ctx.fillRect(drawX + (isLeft ? 2 : 0), y + 2, drawW - 2, 2);
      }
      break;
    }
  }
}

function drawQuestionGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.fillStyle = color;
  // Top bar
  ctx.fillRect(x + 2, y, 8, 3);
  // Left tip
  ctx.fillRect(x, y + 2, 3, 4);
  // Right curve
  ctx.fillRect(x + 9, y + 2, 3, 6);
  // Middle bend
  ctx.fillRect(x + 5, y + 7, 5, 3);
  ctx.fillRect(x + 5, y + 9, 3, 4);
  // Bottom dot
  ctx.fillRect(x + 5, y + 15, 3, 3);
}

export function drawFlagpoleAndCitadel(
  ctx: CanvasRenderingContext2D,
  flagpole: Flagpole,
  cameraX: number,
  time: number,
  accent: string
): void {
  const px = Math.floor(flagpole.x - cameraX);
  if (px < -180 || px > CANVAS_WIDTH + 220) return;

  // Futuristic neon citadel behind the flagpole
  const cx = Math.floor(flagpole.castleX - cameraX);
  const groundY = flagpole.bottomY;
  // Base structure
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(cx, groundY - 120, 116, 120);
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(cx + 4, groundY - 116, 108, 116);
  // Battlements / futuristic skyline crown
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(cx + 4 + i * 22, groundY - 134, 14, 18);
    ctx.fillStyle = accent;
    ctx.fillRect(cx + 4 + i * 22, groundY - 134, 14, 3);
  }
  // Glowing neon portal arch
  const portalGlow = flagpole.reached ? '#22C55E' : accent;
  ctx.fillStyle = '#020617';
  ctx.fillRect(cx + 38, groundY - 58, 40, 58);
  ctx.fillStyle = portalGlow;
  ctx.globalAlpha = 0.28 + 0.16 * Math.sin(time * 5);
  ctx.fillRect(cx + 42, groundY - 54, 32, 54);
  ctx.globalAlpha = 1;
  ctx.fillStyle = portalGlow;
  ctx.fillRect(cx + 36, groundY - 60, 44, 3);
  ctx.fillRect(cx + 36, groundY - 60, 3, 60);
  ctx.fillRect(cx + 77, groundY - 60, 3, 60);

  // Upper illuminated windows
  ctx.fillStyle = '#FDE047';
  ctx.fillRect(cx + 18, groundY - 98, 14, 18);
  ctx.fillRect(cx + 84, groundY - 98, 14, 18);
  ctx.fillStyle = accent;
  ctx.fillRect(cx + 48, groundY - 96, 20, 14);

  // Flagpole base pedestal
  ctx.fillStyle = '#334155';
  ctx.fillRect(px - 14, groundY - 14, 28, 14);
  ctx.fillStyle = accent;
  ctx.fillRect(px - 14, groundY - 14, 28, 3);

  // Pole shaft
  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(px - 3, flagpole.topY, 6, groundY - 14 - flagpole.topY);
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(px - 2, flagpole.topY, 2, groundY - 14 - flagpole.topY);

  // Golden top orb finial
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(px - 8, flagpole.topY - 14, 16, 16);
  ctx.fillStyle = '#FEF08A';
  ctx.fillRect(px - 5, flagpole.topY - 11, 6, 6);

  // Waving crimson & gold retro star flag
  const fy = Math.floor(flagpole.flagY);
  const wave1 = Math.round(Math.sin(time * 7) * 2);
  const wave2 = Math.round(Math.sin(time * 7 + 1.4) * 3);
  ctx.fillStyle = '#EF4444';
  ctx.fillRect(px - 36, fy + wave1, 18, 22);
  ctx.fillRect(px - 18, fy + Math.round(wave1 * 0.5), 15, 22);
  ctx.fillStyle = '#DC2626';
  ctx.fillRect(px - 46, fy + 2 + wave2, 12, 18);
  // Gold pixel star on flag
  ctx.fillStyle = '#FDE047';
  ctx.fillRect(px - 24, fy + 6 + wave1, 4, 10);
  ctx.fillRect(px - 27, fy + 9 + wave1, 10, 4);
}

export function drawCoins(
  ctx: CanvasRenderingContext2D,
  coins: CoinItem[],
  cameraX: number,
  time: number
): void {
  for (const coin of coins) {
    if (coin.collected) continue;
    const sx = Math.floor(coin.x - cameraX);
    if (sx < -24 || sx > CANVAS_WIDTH + 24) continue;
    const sy = Math.floor(coin.y + Math.sin(time * 4.5 + coin.bobOffset) * 3);
    drawPixelCoin(ctx, sx, sy, time + coin.bobOffset);
  }
}

export function drawPixelCoin(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  t: number
): void {
  // 4-frame spin width
  const phase = Math.floor(t * 7) % 4;
  const widths = [18, 12, 6, 12];
  const w = widths[phase];
  const h = 22;
  const x = Math.floor(cx - w / 2);
  const y = Math.floor(cy - h / 2);

  // Dark gold outline
  ctx.fillStyle = '#92400E';
  ctx.fillRect(x - 1, y + 2, w + 2, h - 4);
  ctx.fillRect(x + 1, y, w - 2, h);

  // Bright gold fill
  ctx.fillStyle = '#FACC15';
  ctx.fillRect(x + 1, y + 2, Math.max(2, w - 2), h - 4);

  // Specular shine & inner slot
  if (w >= 12) {
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(x + 3, y + 4, 3, h - 8);
    ctx.fillStyle = '#D97706';
    ctx.fillRect(Math.floor(cx) - 1, y + 6, 2, h - 12);
  } else {
    ctx.fillStyle = '#FEF9C3';
    ctx.fillRect(x + 2, y + 3, 2, h - 6);
  }
}

export function drawPowerups(
  ctx: CanvasRenderingContext2D,
  items: PowerupItem[],
  cameraX: number,
  time: number
): void {
  for (const item of items) {
    if (item.collected) continue;
    const sx = Math.floor(item.x - cameraX);
    const sy = Math.floor(item.y);

    if (item.kind === 'pop_coin') {
      drawPixelCoin(ctx, sx, sy, time * 2.5);
    } else if (item.kind === 'heart') {
      // Pixel 1-UP heart
      const bob = Math.round(Math.sin(time * 6) * 2);
      const hx = sx - 10;
      const hy = sy - 10 + bob;
      ctx.fillStyle = '#881337';
      ctx.fillRect(hx + 2, hy, 6, 14);
      ctx.fillRect(hx + 12, hy, 6, 14);
      ctx.fillRect(hx, hy + 2, 20, 10);
      ctx.fillRect(hx + 4, hy + 12, 12, 5);
      ctx.fillRect(hx + 7, hy + 16, 6, 3);

      ctx.fillStyle = '#FB7185';
      ctx.fillRect(hx + 2, hy + 2, 6, 8);
      ctx.fillRect(hx + 12, hy + 2, 6, 8);
      ctx.fillRect(hx + 4, hy + 4, 12, 8);
      ctx.fillRect(hx + 6, hy + 12, 8, 4);
      ctx.fillRect(hx + 8, hy + 15, 4, 2);

      ctx.fillStyle = '#FFE4E6';
      ctx.fillRect(hx + 4, hy + 4, 3, 3);
    } else if (item.kind === 'star') {
      // Spinning golden turbo star
      const pulse = Math.sin(time * 12) > 0 ? '#FEF08A' : '#38BDF8';
      const stx = sx - 11;
      const sty = sy - 11;
      ctx.fillStyle = '#B45309';
      ctx.fillRect(stx + 8, sty, 6, 22);
      ctx.fillRect(stx, sty + 7, 22, 6);
      ctx.fillRect(stx + 4, sty + 4, 14, 14);
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(stx + 9, sty + 2, 4, 18);
      ctx.fillRect(stx + 2, sty + 8, 18, 4);
      ctx.fillRect(stx + 6, sty + 6, 10, 10);
      ctx.fillStyle = pulse;
      ctx.fillRect(stx + 8, sty + 8, 6, 6);
    }
  }
}

export function drawEnemies(
  ctx: CanvasRenderingContext2D,
  enemies: EnemySlug[],
  cameraX: number,
  time: number
): void {
  for (const e of enemies) {
    if (!e.alive && !e.squashed) continue;
    const sx = Math.floor(e.x - cameraX);
    if (sx < -50 || sx > CANVAS_WIDTH + 50) continue;
    const sy = Math.floor(e.y);
    drawGreenSlug(ctx, sx, sy, e, time);
  }
}

function drawGreenSlug(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  slug: EnemySlug,
  time: number
): void {
  const facing = slug.facing;
  const isFast = slug.variant === 'fast';

  if (slug.squashed) {
    // Flattened slime splat
    ctx.fillStyle = '#14532D';
    ctx.fillRect(x - 4, y + 16, 38, 8);
    ctx.fillStyle = isFast ? '#10B981' : '#22C55E';
    ctx.fillRect(x - 2, y + 17, 34, 6);
    ctx.fillStyle = '#86EFAC';
    ctx.fillRect(x + 4, y + 18, 12, 2);
    // Squished X eyes
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(x + 8, y + 19, 3, 3);
    ctx.fillRect(x + 19, y + 19, 3, 3);
    return;
  }

  const squish = Math.sin(time * (isFast ? 14 : 9) + slug.animTimer) > 0 ? 1 : 0;
  const bodyColor = isFast ? '#10B981' : '#22C55E';
  const brightColor = isFast ? '#34D399' : '#4ADE80';
  const darkColor = '#14532D';
  const spotColor = isFast ? '#38BDF8' : '#15803D';

  ctx.save();
  if (facing === 1) {
    ctx.translate(x + slug.w, y);
    ctx.scale(-1, 1);
  } else {
    ctx.translate(x, y);
  }

  // Slime trail droplet behind tail
  ctx.fillStyle = 'rgba(74, 222, 128, 0.55)';
  ctx.fillRect(30, 21, 5, 3);
  if (squish === 1) {
    ctx.fillRect(36, 22, 3, 2);
  }

  // Outline & plump pixel slug body (facing LEFT in local coords)
  ctx.fillStyle = darkColor;
  ctx.fillRect(2, 10 + squish, 26, 14 - squish);
  ctx.fillRect(6, 6 + squish, 16, 18 - squish);
  ctx.fillRect(0, 16, 30, 8);

  // Main green slug fill
  ctx.fillStyle = bodyColor;
  ctx.fillRect(4, 10 + squish, 22, 12 - squish);
  ctx.fillRect(8, 8 + squish, 12, 14 - squish);
  ctx.fillRect(2, 17, 26, 5);

  // Bright top dome highlight
  ctx.fillStyle = brightColor;
  ctx.fillRect(9, 9 + squish, 10, 4);
  ctx.fillRect(6, 12 + squish, 14, 3);

  // Toxic spots / speed stripes on back
  ctx.fillStyle = spotColor;
  ctx.fillRect(15, 11 + squish, 4, 4);
  ctx.fillRect(21, 14 + squish, 4, 4);
  if (isFast) {
    ctx.fillStyle = '#E0F2FE';
    ctx.fillRect(16, 11 + squish, 2, 3);
  }

  // Undulating slug foot wave
  ctx.fillStyle = '#86EFAC';
  ctx.fillRect(3 + squish * 2, 21, 6, 3);
  ctx.fillRect(13 - squish * 2, 21, 6, 3);
  ctx.fillRect(22 + squish, 21, 5, 3);

  // Bouncy antennae stalks
  const antBob = squish === 1 ? -1 : 1;
  ctx.fillStyle = darkColor;
  ctx.fillRect(5, 2 + antBob, 3, 7);
  ctx.fillRect(11, 3 - antBob, 3, 6);
  // Glowing neon-yellow antenna bulbs
  ctx.fillStyle = '#D9F99D';
  ctx.fillRect(4, 0 + antBob, 5, 4);
  ctx.fillRect(10, 1 - antBob, 5, 4);

  // Cute angry pixel eyes facing left
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(4, 12 + squish, 5, 5);
  ctx.fillRect(10, 12 + squish, 4, 5);
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(4, 14 + squish, 3, 3);
  ctx.fillRect(10, 14 + squish, 2, 3);
  // Angry pixel brow
  ctx.fillStyle = darkColor;
  ctx.fillRect(4, 11 + squish, 4, 2);
  ctx.fillRect(10, 11 + squish, 4, 2);

  ctx.restore();
}

export function drawPlayer(
  ctx: CanvasRenderingContext2D,
  player: Player,
  cameraX: number,
  time: number
): void {
  // Invulnerability blink
  if (player.invulnTimer > 0 && !player.dead && Math.floor(time * 20) % 2 === 0) {
    return;
  }

  const sx = Math.floor(player.x - cameraX - 2);
  const sy = Math.floor(player.y - 4);

  // Turbo star golden-cyan aura
  if (player.starTimer > 0) {
    const auraColor = Math.floor(time * 16) % 2 === 0 ? 'rgba(250, 204, 21, 0.35)' : 'rgba(56, 189, 248, 0.35)';
    ctx.fillStyle = auraColor;
    ctx.fillRect(sx - 4, sy - 4, 40, 52);
  }

  const moving = Math.abs(player.vx) > 15;
  const pose = player.dead
    ? 'hurt'
    : player.flagSliding
    ? 'slide'
    : !player.onGround
    ? 'jump'
    : player.skidding
    ? 'skid'
    : moving
    ? 'run'
    : 'idle';

  drawBoyNinjaSprite(ctx, sx, sy, 2, player.facing, pose, time, player.runFrame);
}

/**
 * Draws our pixel-art Boy Ninja inspired directly by the user's attached photo:
 * - Woven straw hat with dark navy band
 * - Fluttering red ninja headband tails
 * - Tousled brown hair & expressive eyes
 * - Blue long-sleeve shirt with vibrant green & gold wave chest pattern
 * - Bright red shorts & dark sneakers with yellow accents
 */
export function drawBoyNinjaSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  px: number, // Pixel unit size (2 in game -> 32x44px sprite)
  facing: 1 | -1,
  pose: 'idle' | 'run' | 'jump' | 'skid' | 'slide' | 'hurt',
  time: number,
  runFrame = 0
): void {
  ctx.save();
  const spriteW = 16 * px;
  if (facing === -1) {
    ctx.translate(x + spriteW, y);
    ctx.scale(-1, 1);
  } else {
    ctx.translate(x, y);
  }

  const p = (gx: number, gy: number, gw: number, gh: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(gx * px, gy * px, gw * px, gh * px);
  };

  const bob = pose === 'idle' ? (Math.sin(time * 5) > 0.3 ? 1 : 0) : 0;
  const scarfWave = Math.round(Math.sin(time * (pose === 'run' || pose === 'jump' ? 18 : 6)) * 1);

  // 1. Flowing RED NINJA SCARF TAILS behind hat/neck
  p(0, 6 + bob + scarfWave, 4, 2, '#DC2626');
  p(1, 5 + bob, 4, 2, '#EF4444');
  p(-2, 7 + bob - scarfWave, 3, 2, '#EF4444');

  // 2. STRAW HAT (exact tribute to the boy's photo!)
  // Hat crown
  p(4, 0 + bob, 8, 2, '#E8C67A');
  p(3, 2 + bob, 10, 2, '#D9B162');
  p(5, 1 + bob, 5, 1, '#F5DFA6'); // highlight
  // Dark navy hat ribbon band
  p(3, 3 + bob, 10, 1, '#1E293B');
  // Wide straw brim
  p(1, 4 + bob, 14, 2, '#E8C67A');
  p(2, 5 + bob, 12, 1, '#B88D3E');

  // 3. TOUSLED BROWN HAIR & FACE
  p(3, 6 + bob, 3, 3, '#5C3A21'); // back hair
  p(4, 6 + bob, 9, 5, '#F5C6A5'); // warm face
  p(5, 6 + bob, 7, 1, '#6B4226'); // bangs under hat
  p(11, 6 + bob, 2, 1, '#5C3A21');
  // Eyes & smile (looking right in local coords)
  p(8, 7 + bob, 2, 2, '#0F172A');
  p(12, 7 + bob, 1, 2, '#0F172A');
  p(8, 7 + bob, 1, 1, '#FFFFFF'); // eye glint
  p(10, 10 + bob, 2, 1, '#D97757'); // happy determined smile
  // Ninja red scarf collar around neck
  p(4, 11 + bob, 8, 1, '#EF4444');

  // 4. BLUE LONG-SLEEVE SHIRT WITH GREEN & GOLD WAVE CHEST STRIPE
  p(4, 12 + bob, 8, 5, '#1D4ED8');
  p(5, 12 + bob, 6, 5, '#2563EB');
  // Iconic colorful green + yellow graphic wave across chest (from the photo!)
  p(5, 13 + bob, 6, 2, '#22C55E');
  p(6, 14 + bob, 4, 2, '#FACC15');
  p(8, 13 + bob, 2, 1, '#38BDF8');

  // Arms (blue long sleeves + hands)
  if (pose === 'jump') {
    // Heroic upward leap arms
    p(2, 10, 2, 4, '#1D4ED8');
    p(2, 9, 2, 2, '#F5C6A5');
    p(12, 10, 2, 4, '#2563EB');
    p(13, 9, 2, 2, '#F5C6A5');
  } else if (pose === 'slide') {
    // Holding flagpole
    p(11, 11, 3, 2, '#2563EB');
    p(13, 11, 2, 2, '#F5C6A5');
    p(3, 12, 2, 4, '#1D4ED8');
  } else if (pose === 'run') {
    const swing = runFrame % 2 === 0 ? 1 : -1;
    p(2, 12 + swing, 2, 4, '#1D4ED8');
    p(2, 15 + swing, 2, 2, '#F5C6A5');
    p(12, 12 - swing, 2, 4, '#2563EB');
    p(12, 15 - swing, 2, 2, '#F5C6A5');
  } else {
    p(2, 12 + bob, 2, 4, '#1D4ED8');
    p(2, 16 + bob, 2, 1, '#F5C6A5');
    p(12, 12 + bob, 2, 4, '#2563EB');
    p(12, 16 + bob, 2, 1, '#F5C6A5');
  }

  // 5. BRIGHT RED SHORTS
  p(4, 17 + bob, 8, 2, '#EF4444');
  p(4, 18 + bob, 3, 1, '#DC2626');
  p(9, 18 + bob, 3, 1, '#DC2626');

  // 6. LEGS & DARK SNEAKERS WITH YELLOW ACCENTS
  if (pose === 'jump') {
    // Dynamic Mario/ninja mid-air stride
    p(3, 19, 3, 2, '#F5C6A5');
    p(2, 20, 4, 2, '#1E293B');
    p(3, 21, 2, 1, '#FACC15');

    p(10, 18, 3, 2, '#F5C6A5');
    p(11, 19, 4, 2, '#1E293B');
    p(13, 20, 2, 1, '#FACC15');
  } else if (pose === 'run') {
    const f = runFrame % 4;
    if (f === 0 || f === 2) {
      // Wide stride
      p(3, 19, 2, 2, '#F5C6A5');
      p(2, 20, 4, 2, '#1E293B');
      p(4, 21, 2, 1, '#FACC15');

      p(10, 19, 2, 2, '#F5C6A5');
      p(10, 20, 4, 2, '#1E293B');
      p(12, 21, 2, 1, '#FACC15');
    } else if (f === 1) {
      // Mid-step A
      p(5, 19, 2, 2, '#F5C6A5');
      p(5, 20, 4, 2, '#1E293B');
      p(7, 21, 2, 1, '#FACC15');
      p(9, 19, 2, 1, '#F5C6A5');
      p(9, 20, 3, 2, '#1E293B');
    } else {
      // Mid-step B
      p(6, 19, 2, 2, '#F5C6A5');
      p(6, 20, 4, 2, '#1E293B');
      p(8, 21, 2, 1, '#FACC15');
    }
  } else if (pose === 'skid') {
    p(3, 19, 2, 2, '#F5C6A5');
    p(2, 20, 4, 2, '#1E293B');
    p(9, 19, 2, 2, '#F5C6A5');
    p(9, 20, 4, 2, '#1E293B');
  } else {
    // Idle / slide standing
    p(5, 19 + bob, 2, 2, '#F5C6A5');
    p(4, 20 + bob, 4, 2, '#1E293B');
    p(6, 21 + bob, 2, 1, '#FACC15');

    p(9, 19 + bob, 2, 2, '#F5C6A5');
    p(9, 20 + bob, 4, 2, '#1E293B');
    p(11, 21 + bob, 2, 1, '#FACC15');
  }

  ctx.restore();
}

export function drawParticles(
  ctx: CanvasRenderingContext2D,
  particles: Particle[],
  cameraX: number
): void {
  for (const pt of particles) {
    const alpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pt.color;
    ctx.fillRect(Math.floor(pt.x - cameraX), Math.floor(pt.y), pt.size, pt.size);
  }
  ctx.globalAlpha = 1;
}

export function drawFloatingTexts(
  ctx: CanvasRenderingContext2D,
  texts: FloatingText[],
  cameraX: number
): void {
  ctx.save();
  ctx.font = 'bold 12px "Press Start 2P", monospace';
  ctx.textAlign = 'center';
  for (const ft of texts) {
    const alpha = Math.max(0, Math.min(1, ft.life / ft.maxLife));
    ctx.globalAlpha = alpha;
    const tx = Math.floor(ft.x - cameraX);
    const ty = Math.floor(ft.y);
    ctx.fillStyle = '#020617';
    ctx.fillText(ft.text, tx + 2, ty + 2);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, tx, ty);
  }
  ctx.restore();
}
