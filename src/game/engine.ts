import { retroAudio } from './audio';
import { isOneWayPlatform, isSolidTile, parseLevel, ParsedLevel, TOTAL_LEVELS } from './levels';
import {
  drawBackground,
  drawCoins,
  drawEnemies,
  drawFlagpoleAndCitadel,
  drawFloatingTexts,
  drawParticles,
  drawPlayer,
  drawPowerups,
  drawTiles,
} from './renderer';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  FloatingText,
  GameStatus,
  HudSnapshot,
  InputState,
  Particle,
  Player,
  PowerupItem,
  TILE_SIZE,
} from './types';

const HIGH_SCORE_KEY = 'neo_ninja_bros_highscore_v1';

// Tuned Nintendo-crisp platformer physics
const GRAVITY = 1480;
const JUMP_VELOCITY = -625;
const MOVE_ACCEL = 1950;
const AIR_ACCEL = 1350;
const FRICTION = 1650;
const MAX_SPEED = 255;
const STAR_MAX_SPEED = 325;
const COYOTE_TIME = 0.11;
const JUMP_BUFFER_TIME = 0.13;

export class RetroPlatformerEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudChange: (hud: HudSnapshot) => void;

  private status: GameStatus = 'TITLE';
  private levelIndex = 0;
  private level: ParsedLevel;
  private player: Player;
  private powerups: PowerupItem[] = [];
  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];

  private score = 0;
  private highScore = 0;
  private coinsCollected = 0;
  private lives = 3;
  private enemiesDefeated = 0;
  private levelBonus = 0;

  private cameraX = 0;
  private time = 0;
  private powerupId = 1;
  private fireworkTimer = 0;
  private clearSequenceTimer = 0;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private hudSyncTimer = 0;

  private input: InputState = {
    left: false,
    right: false,
    jump: false,
    jumpPressedThisFrame: false,
  };

  constructor(canvas: HTMLCanvasElement, onHudChange: (hud: HudSnapshot) => void) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas 2D context unavailable');
    }
    this.ctx = context;
    this.ctx.imageSmoothingEnabled = false;
    this.onHudChange = onHudChange;

    this.highScore = this.loadHighScore();
    this.level = parseLevel(0);
    this.player = this.createPlayer(this.level.spawnX, this.level.spawnY);
    this.emitHud();
  }

  private loadHighScore(): number {
    try {
      const raw = localStorage.getItem(HIGH_SCORE_KEY);
      return raw ? Math.max(0, parseInt(raw, 10) || 0) : 0;
    } catch {
      return 0;
    }
  }

  private saveHighScore(val: number): void {
    if (val > this.highScore) {
      this.highScore = val;
      try {
        localStorage.setItem(HIGH_SCORE_KEY, String(val));
      } catch {
        // Ignore storage errors
      }
    }
  }

  private createPlayer(x: number, y: number): Player {
    return {
      x,
      y,
      w: 28,
      h: 40,
      vx: 0,
      vy: 0,
      facing: 1,
      onGround: false,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      jumpHeld: false,
      invulnTimer: 0,
      starTimer: 0,
      animTimer: 0,
      runFrame: 0,
      stompCombo: 0,
      skidding: false,
      flagSliding: false,
      flagWalking: false,
      dead: false,
      deathTimer: 0,
    };
  }

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
      this.lastTimestamp = now;
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    retroAudio.stopBgm();
  }

  public setInput(key: 'left' | 'right' | 'jump', pressed: boolean): void {
    if (key === 'jump' && pressed && !this.input.jump) {
      this.input.jumpPressedThisFrame = true;
    }
    this.input[key] = pressed;
  }

  public clearInputs(): void {
    this.input.left = false;
    this.input.right = false;
    this.input.jump = false;
    this.input.jumpPressedThisFrame = false;
  }

  public startNewGame(): void {
    this.score = 0;
    this.lives = 3;
    this.enemiesDefeated = 0;
    this.levelIndex = 0;
    this.loadLevel(0);
    this.status = 'PLAYING';
    retroAudio.startBgm();
    this.emitHud();
  }

  public nextLevel(): void {
    if (this.levelIndex + 1 < TOTAL_LEVELS) {
      this.levelIndex += 1;
      this.loadLevel(this.levelIndex);
      this.status = 'PLAYING';
      retroAudio.startBgm();
      this.emitHud();
    } else {
      this.startNewGame();
    }
  }

  public togglePause(): void {
    if (this.status === 'PLAYING') {
      this.status = 'PAUSED';
      retroAudio.stopBgm();
      this.clearInputs();
      this.emitHud();
    } else if (this.status === 'PAUSED') {
      this.status = 'PLAYING';
      retroAudio.startBgm();
      this.emitHud();
    }
  }

  public getStatus(): GameStatus {
    return this.status;
  }

  private loadLevel(idx: number): void {
    this.level = parseLevel(idx);
    this.player = this.createPlayer(this.level.spawnX, this.level.spawnY);
    this.powerups = [];
    this.particles = [];
    this.floatingTexts = [];
    this.coinsCollected = 0;
    this.levelBonus = 0;
    this.cameraX = 0;
    this.clearSequenceTimer = 0;
    retroAudio.setTempoMultiplier(1);
    this.clearInputs();
  }

  private addScore(points: number, worldX?: number, worldY?: number, color = '#FEF08A'): void {
    this.score += points;
    this.saveHighScore(this.score);
    if (worldX !== undefined && worldY !== undefined) {
      this.spawnFloatingText(worldX, worldY, `+${points}`, color);
    }
    this.emitHud();
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string): void {
    this.floatingTexts.push({
      x,
      y,
      vy: -52,
      text,
      color,
      life: 0.85,
      maxLife: 0.85,
    });
  }

  private spawnBurst(x: number, y: number, color: string, count = 10, speed = 150): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = speed * (0.45 + Math.random() * 0.7);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 60,
        size: Math.random() > 0.4 ? 4 : 6,
        color,
        life: 0.45 + Math.random() * 0.3,
        maxLife: 0.75,
        gravity: 480,
      });
    }
  }

  private emitHud(): void {
    this.onHudChange({
      status: this.status,
      score: this.score,
      highScore: this.highScore,
      coins: this.coinsCollected,
      totalCoinsInLevel: this.level.coins.length,
      lives: this.lives,
      levelIndex: this.levelIndex,
      levelCode: this.level.definition.code,
      levelName: this.level.definition.name,
      enemiesDefeated: this.enemiesDefeated,
      starActive: this.player.starTimer > 0,
      levelBonus: this.levelBonus,
      totalLevels: TOTAL_LEVELS,
    });
  }

  private update(dt: number): void {
    this.time += dt;

    if (this.status === 'TITLE') {
      // Gentle scenic camera drift across the futuristic night skyline on title screen
      this.cameraX = ((this.time * 28) % Math.max(1, this.level.widthPx - CANVAS_WIDTH));
      return;
    }

    if (this.status === 'PAUSED' || this.status === 'GAME_OVER') {
      this.updateParticlesAndTexts(dt);
      return;
    }

    if (this.status === 'LEVEL_CLEAR' || this.status === 'VICTORY') {
      this.updateParticlesAndTexts(dt);
      this.fireworkTimer -= dt;
      if (this.fireworkTimer <= 0) {
        this.fireworkTimer = 0.48;
        const fx = this.cameraX + 160 + Math.random() * (CANVAS_WIDTH - 320);
        const fy = 80 + Math.random() * 170;
        const colors = ['#FACC15', '#38BDF8', '#FB7185', '#4ADE80', '#C084FC'];
        const col = colors[Math.floor(Math.random() * colors.length)];
        this.spawnBurst(fx, fy, col, 16, 185);
      }
      return;
    }

    // PLAYING state
    this.updateTileBumps(dt);
    this.updatePlayer(dt);
    this.updateEnemies(dt);
    this.updateCoins();
    this.updatePowerups(dt);
    this.updateParticlesAndTexts(dt);
    this.updateCamera(dt);

    this.input.jumpPressedThisFrame = false;

    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.15) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }
  }

  private updateTileBumps(dt: number): void {
    for (let r = 0; r < this.level.heightRows; r++) {
      for (let c = 0; c < this.level.widthCols; c++) {
        const cell = this.level.tiles[r][c];
        if (cell.bumpOffset !== 0 || cell.bumpVel !== 0) {
          cell.bumpOffset += cell.bumpVel * dt;
          cell.bumpVel += 900 * dt;
          if (cell.bumpOffset >= 0) {
            cell.bumpOffset = 0;
            cell.bumpVel = 0;
          }
        }
      }
    }
  }

  private updatePlayer(dt: number): void {
    const p = this.player;

    if (p.dead) {
      p.deathTimer -= dt;
      p.vy += GRAVITY * dt;
      p.y += p.vy * dt;
      if (p.deathTimer <= 0) {
        if (this.lives > 0) {
          // Respawn at safe point (start of level or mid-level checkpoint)
          const checkpointX =
            p.x > this.level.widthPx * 0.48 ? Math.floor(this.level.widthPx * 0.46) : this.level.spawnX;
          const safeX = this.findSafeGroundX(checkpointX);
          this.player = this.createPlayer(safeX, 11 * TILE_SIZE);
          this.player.invulnTimer = 2.0;
          this.cameraX = Math.max(0, Math.min(this.level.widthPx - CANVAS_WIDTH, safeX - 280));
          this.emitHud();
        } else {
          this.status = 'GAME_OVER';
          retroAudio.playGameOver();
          this.emitHud();
        }
      }
      return;
    }

    // Flagpole victory sequence
    if (p.flagSliding) {
      const flag = this.level.flagpole;
      const slideSpeed = 240;
      p.vx = 0;
      p.vy = 0;
      p.x = flag.x - p.w / 2 - 4;
      p.facing = 1;
      if (p.y + p.h < flag.bottomY) {
        p.y = Math.min(flag.bottomY - p.h, p.y + slideSpeed * dt);
      }
      if (flag.flagY < flag.bottomY - 46) {
        flag.flagY = Math.min(flag.bottomY - 46, flag.flagY + slideSpeed * dt);
      }
      if (p.y + p.h >= flag.bottomY - 1 && flag.flagY >= flag.bottomY - 47) {
        p.flagSliding = false;
        p.flagWalking = true;
      }
      return;
    }

    if (p.flagWalking) {
      const targetX = this.level.flagpole.castleX + 46;
      p.vx = 135;
      p.facing = 1;
      p.onGround = true;
      p.x += p.vx * dt;
      p.animTimer += dt * 10;
      p.runFrame = Math.floor(p.animTimer) % 4;
      this.clearSequenceTimer += dt;
      if (p.x >= targetX || this.clearSequenceTimer > 2.2) {
        this.status = this.levelIndex + 1 >= TOTAL_LEVELS ? 'VICTORY' : 'LEVEL_CLEAR';
        this.fireworkTimer = 0.05;
        this.emitHud();
      }
      return;
    }

    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.starTimer > 0) {
      p.starTimer = Math.max(0, p.starTimer - dt);
      retroAudio.setTempoMultiplier(p.starTimer > 0 ? 1.26 : 1);
      if (Math.random() < 0.35) {
        this.particles.push({
          x: p.x + Math.random() * p.w,
          y: p.y + Math.random() * p.h,
          vx: (Math.random() - 0.5) * 40,
          vy: -20 - Math.random() * 40,
          size: 4,
          color: Math.random() > 0.5 ? '#FEF08A' : '#38BDF8',
          life: 0.3,
          maxLife: 0.3,
          gravity: 0,
        });
      }
    }

    // Horizontal movement
    const maxSpd = p.starTimer > 0 ? STAR_MAX_SPEED : MAX_SPEED;
    const accel = p.onGround ? MOVE_ACCEL : AIR_ACCEL;
    const moveDir = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);

    p.skidding = false;
    if (moveDir !== 0) {
      if (p.onGround && Math.sign(p.vx) !== 0 && Math.sign(p.vx) !== moveDir && Math.abs(p.vx) > 90) {
        p.skidding = true;
        if (Math.random() < 0.4) {
          this.particles.push({
            x: p.x + p.w / 2,
            y: p.y + p.h - 2,
            vx: -moveDir * (40 + Math.random() * 50),
            vy: -30 - Math.random() * 30,
            size: 4,
            color: '#94A3B8',
            life: 0.25,
            maxLife: 0.25,
            gravity: 120,
          });
        }
      }
      p.vx += moveDir * accel * dt;
      if (Math.abs(p.vx) > maxSpd) {
        p.vx = Math.sign(p.vx) * maxSpd;
      }
      p.facing = moveDir > 0 ? 1 : -1;
    } else {
      const decel = (p.onGround ? FRICTION : FRICTION * 0.35) * dt;
      if (Math.abs(p.vx) <= decel) {
        p.vx = 0;
      } else {
        p.vx -= Math.sign(p.vx) * decel;
      }
    }

    // Coyote time & jump buffer
    if (p.onGround) {
      p.coyoteTimer = COYOTE_TIME;
      p.stompCombo = 0;
    } else {
      p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
    }

    if (this.input.jumpPressedThisFrame) {
      p.jumpBufferTimer = JUMP_BUFFER_TIME;
    } else {
      p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);
    }

    if (p.jumpBufferTimer > 0 && p.coyoteTimer > 0) {
      p.vy = JUMP_VELOCITY;
      p.onGround = false;
      p.coyoteTimer = 0;
      p.jumpBufferTimer = 0;
      p.jumpHeld = true;
      retroAudio.playJump();
      // Jump takeoff dust puff
      for (let i = 0; i < 5; i++) {
        this.particles.push({
          x: p.x + 6 + Math.random() * 16,
          y: p.y + p.h - 2,
          vx: (Math.random() - 0.5) * 90,
          vy: -20 - Math.random() * 40,
          size: 4,
          color: '#CBD5E1',
          life: 0.22,
          maxLife: 0.22,
          gravity: 160,
        });
      }
    }

    // Variable jump height (release Space early for crisp short hops)
    if (!this.input.jump && p.jumpHeld && p.vy < -220) {
      p.vy *= 0.55;
      p.jumpHeld = false;
    }
    if (p.vy >= 0) {
      p.jumpHeld = false;
    }

    // Apply gravity
    p.vy = Math.min(820, p.vy + GRAVITY * dt);

    // Axis-separated movement & tile collisions
    this.movePlayerX(p.vx * dt);
    this.movePlayerY(p.vy * dt);

    // Run cycle animation
    if (p.onGround && Math.abs(p.vx) > 20) {
      p.animTimer += dt * (Math.abs(p.vx) / 26);
      p.runFrame = Math.floor(p.animTimer) % 4;
    } else {
      p.animTimer = 0;
      p.runFrame = 0;
    }

    // Check Flagpole goal!
    const flag = this.level.flagpole;
    if (!flag.reached && p.x + p.w >= flag.x - 10 && p.x <= flag.x + 14 && p.y + p.h >= flag.topY - 12) {
      flag.reached = true;
      p.flagSliding = true;
      const heightRatio = Math.max(
        0,
        Math.min(1, (flag.bottomY - (p.y + p.h)) / (flag.bottomY - flag.topY))
      );
      const poleBonus = Math.round((500 + heightRatio * 1500) / 100) * 100;
      this.levelBonus = poleBonus;
      this.addScore(poleBonus, flag.x, p.y - 12, '#4ADE80');
      retroAudio.playFlagpole();
      this.spawnBurst(flag.x, p.y, '#FACC15', 18, 190);
      return;
    }

    // Check Abyss Pit fall
    if (p.y > CANVAS_HEIGHT + 44) {
      this.triggerPlayerDeath(true);
    }
  }

  private movePlayerX(dx: number): void {
    const p = this.player;
    p.x += dx;

    // Clamp to level bounds
    if (p.x < 0) {
      p.x = 0;
      p.vx = 0;
    }
    if (p.x + p.w > this.level.widthPx) {
      p.x = this.level.widthPx - p.w;
      p.vx = 0;
    }

    const leftCol = Math.floor(p.x / TILE_SIZE);
    const rightCol = Math.floor((p.x + p.w - 0.01) / TILE_SIZE);
    const topRow = Math.floor((p.y + 2) / TILE_SIZE);
    const bottomRow = Math.floor((p.y + p.h - 2) / TILE_SIZE);

    for (let r = topRow; r <= bottomRow; r++) {
      if (r < 0 || r >= this.level.heightRows) continue;
      for (let c = leftCol; c <= rightCol; c++) {
        if (c < 0 || c >= this.level.widthCols) continue;
        const kind = this.level.tiles[r][c].kind;
        if (!isSolidTile(kind) || isOneWayPlatform(kind)) continue;

        if (dx > 0) {
          p.x = c * TILE_SIZE - p.w;
          p.vx = 0;
        } else if (dx < 0) {
          p.x = (c + 1) * TILE_SIZE;
          p.vx = 0;
        }
      }
    }
  }

  private movePlayerY(dy: number): void {
    const p = this.player;
    const prevBottom = p.y + p.h;
    p.y += dy;
    p.onGround = false;

    const leftCol = Math.floor((p.x + 3) / TILE_SIZE);
    const rightCol = Math.floor((p.x + p.w - 3) / TILE_SIZE);
    const topRow = Math.floor(p.y / TILE_SIZE);
    const bottomRow = Math.floor((p.y + p.h - 0.01) / TILE_SIZE);

    if (dy >= 0) {
      // Falling / standing check
      for (let c = leftCol; c <= rightCol; c++) {
        if (c < 0 || c >= this.level.widthCols) continue;
        if (bottomRow < 0 || bottomRow >= this.level.heightRows) continue;
        const kind = this.level.tiles[bottomRow][c].kind;
        if (!isSolidTile(kind)) continue;

        const tileTop = bottomRow * TILE_SIZE;
        if (isOneWayPlatform(kind)) {
          // One-way hover platform: land only when crossing from above
          if (prevBottom <= tileTop + 8) {
            p.y = tileTop - p.h;
            p.vy = 0;
            p.onGround = true;
            return;
          }
        } else {
          p.y = tileTop - p.h;
          p.vy = 0;
          p.onGround = true;
          return;
        }
      }
    } else if (dy < 0) {
      // Jumping upward: check ceiling / ? blocks hit from below!
      let hitBlockCol = -1;
      let hitBlockRow = -1;
      let bestDist = Infinity;
      const playerCenterX = p.x + p.w / 2;

      for (let c = leftCol; c <= rightCol; c++) {
        if (c < 0 || c >= this.level.widthCols) continue;
        if (topRow < 0 || topRow >= this.level.heightRows) continue;
        const kind = this.level.tiles[topRow][c].kind;
        if (!isSolidTile(kind) || isOneWayPlatform(kind)) continue;

        const tileCenterX = c * TILE_SIZE + TILE_SIZE / 2;
        const dist = Math.abs(tileCenterX - playerCenterX);
        if (dist < bestDist) {
          bestDist = dist;
          hitBlockCol = c;
          hitBlockRow = topRow;
        }
      }

      if (hitBlockCol !== -1 && hitBlockRow !== -1) {
        p.y = (hitBlockRow + 1) * TILE_SIZE;
        p.vy = 35; // Crisp head-bonk rebound
        this.handleBlockHitFromBelow(hitBlockCol, hitBlockRow);
      }
    }
  }

  private handleBlockHitFromBelow(col: number, row: number): void {
    const cell = this.level.tiles[row][col];
    const worldX = col * TILE_SIZE + TILE_SIZE / 2;
    const worldY = row * TILE_SIZE;

    // Stomp any green slug standing directly on top of the bumped block!
    for (const e of this.level.enemies) {
      if (!e.alive || e.squashed) continue;
      const onBlockX = e.x + e.w > col * TILE_SIZE && e.x < (col + 1) * TILE_SIZE;
      const onBlockY = Math.abs(e.y + e.h - worldY) < 10;
      if (onBlockX && onBlockY) {
        this.defeatSlug(e, 200);
      }
    }

    if (
      cell.kind === 'QUESTION_COIN' ||
      cell.kind === 'QUESTION_MULTI' ||
      cell.kind === 'QUESTION_HEART' ||
      cell.kind === 'QUESTION_STAR'
    ) {
      cell.bumpVel = -165;
      cell.hitsLeft -= 1;

      if (cell.kind === 'QUESTION_COIN' || cell.kind === 'QUESTION_MULTI') {
        this.coinsCollected += 1;
        this.addScore(100, worldX, worldY - 18, '#FACC15');
        retroAudio.playCoin();
        this.spawnBurst(worldX, worldY - 8, '#FACC15', 8, 120);
        this.powerups.push({
          id: this.powerupId++,
          kind: 'pop_coin',
          x: worldX,
          y: worldY - 12,
          vx: 0,
          vy: -290,
          life: 0.45,
          collected: false,
        });
      } else if (cell.kind === 'QUESTION_HEART') {
        retroAudio.playBlockReward();
        this.powerups.push({
          id: this.powerupId++,
          kind: 'heart',
          x: worldX,
          y: worldY - 18,
          vx: 0,
          vy: -140,
          life: 12,
          collected: false,
        });
        this.spawnBurst(worldX, worldY - 8, '#FB7185', 10, 140);
      } else if (cell.kind === 'QUESTION_STAR') {
        retroAudio.playBlockReward();
        this.powerups.push({
          id: this.powerupId++,
          kind: 'star',
          x: worldX,
          y: worldY - 18,
          vx: 90 * this.player.facing,
          vy: -220,
          life: 12,
          collected: false,
        });
        this.spawnBurst(worldX, worldY - 8, '#38BDF8', 12, 150);
      }

      if (cell.hitsLeft <= 0) {
        cell.kind = 'USED';
      }
    } else if (cell.kind === 'BRICK') {
      cell.bumpVel = -140;
      retroAudio.playBlockBump();
      this.spawnBurst(worldX, worldY + 12, '#FB923C', 6, 110);
    } else {
      retroAudio.playBlockBump();
    }
  }

  private updateEnemies(dt: number): void {
    const p = this.player;

    for (const e of this.level.enemies) {
      if (!e.alive && !e.squashed) continue;

      if (e.squashed) {
        e.squashTimer -= dt;
        if (e.squashTimer <= 0) {
          e.squashed = false;
        }
        continue;
      }

      // Only actively simulate enemies near the viewport so they stay in position until approached
      if (e.x < this.cameraX - 260 || e.x > this.cameraX + CANVAS_WIDTH + 220) {
        continue;
      }

      // Apply gravity
      e.vy = Math.min(700, e.vy + GRAVITY * dt);

      // Horizontal patrol
      e.x += e.vx * dt;
      const leftCol = Math.floor(e.x / TILE_SIZE);
      const rightCol = Math.floor((e.x + e.w - 0.01) / TILE_SIZE);
      const midRow = Math.floor((e.y + e.h / 2) / TILE_SIZE);

      let hitWall = false;
      if (e.vx < 0 && leftCol >= 0 && midRow >= 0 && midRow < this.level.heightRows) {
        const k = this.level.tiles[midRow][leftCol].kind;
        if (isSolidTile(k) && !isOneWayPlatform(k)) {
          e.x = (leftCol + 1) * TILE_SIZE;
          hitWall = true;
        }
      } else if (e.vx > 0 && rightCol < this.level.widthCols && midRow >= 0 && midRow < this.level.heightRows) {
        const k = this.level.tiles[midRow][rightCol].kind;
        if (isSolidTile(k) && !isOneWayPlatform(k)) {
          e.x = rightCol * TILE_SIZE - e.w;
          hitWall = true;
        }
      }

      if (e.x <= 0 || e.x + e.w >= this.level.widthPx) {
        hitWall = true;
      }

      // Vertical landing
      const prevBottom = e.y + e.h;
      e.y += e.vy * dt;
      const footRow = Math.floor((e.y + e.h) / TILE_SIZE);
      const centerCol = Math.floor((e.x + e.w / 2) / TILE_SIZE);
      let onFloor = false;

      if (footRow >= 0 && footRow < this.level.heightRows && centerCol >= 0 && centerCol < this.level.widthCols) {
        const below = this.level.tiles[footRow][centerCol].kind;
        if (isSolidTile(below) && (!isOneWayPlatform(below) || prevBottom <= footRow * TILE_SIZE + 8)) {
          e.y = footRow * TILE_SIZE - e.h;
          e.vy = 0;
          onFloor = true;
        }
      }

      // Smart patrol: turn around before walking off ledges or pits
      if (onFloor && e.patrolTurnAtEdge && !hitWall) {
        const lookAheadX = e.vx < 0 ? e.x - 3 : e.x + e.w + 3;
        const lookCol = Math.floor(lookAheadX / TILE_SIZE);
        if (lookCol < 0 || lookCol >= this.level.widthCols || footRow >= this.level.heightRows) {
          hitWall = true;
        } else {
          const aheadBelow = this.level.tiles[footRow][lookCol].kind;
          if (!isSolidTile(aheadBelow)) {
            hitWall = true;
          }
        }
      }

      if (hitWall) {
        e.vx = -e.vx;
        e.facing = e.vx >= 0 ? 1 : -1;
      }

      if (e.y > CANVAS_HEIGHT + 80) {
        e.alive = false;
        continue;
      }

      // Player vs Green Slug collision
      if (!p.dead && !p.flagSliding && !p.flagWalking) {
        const overlap =
          p.x + 3 < e.x + e.w - 2 &&
          p.x + p.w - 3 > e.x + 2 &&
          p.y + 4 < e.y + e.h &&
          p.y + p.h > e.y + 2;

        if (overlap) {
          if (p.starTimer > 0) {
            // Turbo star obliterates slugs on contact!
            this.defeatSlug(e, 300);
          } else {
            // Stomp check: player descending & feet above slug's vertical midpoint
            const isStomp = p.vy > 0 && p.y + p.h - p.vy * dt <= e.y + e.h * 0.65;
            if (isStomp) {
              p.stompCombo += 1;
              const comboPoints = Math.min(800, 200 * p.stompCombo);
              this.defeatSlug(e, comboPoints);
              p.vy = this.input.jump ? -490 : -370;
              p.onGround = false;
            } else if (p.invulnTimer <= 0) {
              this.damagePlayer();
            }
          }
        }
      }
    }
  }

  private defeatSlug(e: ParsedLevel['enemies'][number], points: number): void {
    e.alive = false;
    e.squashed = true;
    e.squashTimer = 0.45;
    this.enemiesDefeated += 1;
    retroAudio.playStomp(this.player.stompCombo || 1);
    this.addScore(points, e.x + e.w / 2, e.y - 6, '#4ADE80');
    this.spawnBurst(e.x + e.w / 2, e.y + e.h / 2, '#4ADE80', 12, 160);
  }

  private damagePlayer(): void {
    this.lives -= 1;
    retroAudio.playHurt();
    this.spawnBurst(this.player.x + this.player.w / 2, this.player.y + this.player.h / 2, '#FB7185', 14, 170);

    if (this.lives <= 0) {
      this.lives = 0;
      this.player.dead = true;
      this.player.vy = -440;
      this.player.vx = 0;
      this.player.deathTimer = 1.05;
      retroAudio.stopBgm();
    } else {
      // Retro knockback + brief invulnerability blink
      this.player.invulnTimer = 2.0;
      this.player.vy = -340;
      this.player.vx = -this.player.facing * 160;
      this.spawnFloatingText(this.player.x + 14, this.player.y - 10, '-1 VIDA', '#FB7185');
    }
    this.emitHud();
  }

  private triggerPlayerDeath(fellInAbyss: boolean): void {
    if (this.player.dead) return;
    this.lives = Math.max(0, this.lives - 1);
    this.player.dead = true;
    this.player.vx = 0;
    this.player.vy = fellInAbyss ? -420 : -460;
    this.player.deathTimer = 1.0;
    if (fellInAbyss) {
      retroAudio.playFall();
    } else {
      retroAudio.playHurt();
    }
    if (this.lives <= 0) {
      retroAudio.stopBgm();
    }
    this.emitHud();
  }

  private findSafeGroundX(approxX: number): number {
    const startCol = Math.max(2, Math.floor(approxX / TILE_SIZE));
    for (let offset = 0; offset < 24; offset++) {
      for (const dir of [-1, 1]) {
        const c = startCol + offset * dir;
        if (c < 2 || c >= this.level.widthCols - 10) continue;
        if (this.level.tiles[14][c].kind === 'GROUND' && this.level.tiles[13][c].kind === 'EMPTY') {
          return c * TILE_SIZE;
        }
      }
    }
    return this.level.spawnX;
  }

  private updateCoins(): void {
    const p = this.player;
    if (p.dead) return;

    const px = p.x + p.w / 2;
    const py = p.y + p.h / 2;

    for (const coin of this.level.coins) {
      if (coin.collected) continue;
      const dx = px - coin.x;
      const dy = py - coin.y;
      if (dx * dx + dy * dy < 27 * 27) {
        coin.collected = true;
        this.coinsCollected += 1;
        this.addScore(50, coin.x, coin.y - 12, '#FACC15');
        retroAudio.playCoin();
        this.spawnBurst(coin.x, coin.y, '#FDE047', 7, 110);
      }
    }
  }

  private updatePowerups(dt: number): void {
    const p = this.player;

    for (const item of this.powerups) {
      if (item.collected) continue;
      item.life -= dt;
      if (item.life <= 0) {
        item.collected = true;
        continue;
      }

      if (item.kind === 'pop_coin') {
        item.vy += 900 * dt;
        item.y += item.vy * dt;
        continue;
      }

      // Heart & Star physics
      item.vy = Math.min(500, item.vy + 900 * dt);
      item.x += item.vx * dt;
      item.y += item.vy * dt;

      const footRow = Math.floor((item.y + 12) / TILE_SIZE);
      const col = Math.floor(item.x / TILE_SIZE);
      if (footRow >= 0 && footRow < this.level.heightRows && col >= 0 && col < this.level.widthCols) {
        if (isSolidTile(this.level.tiles[footRow][col].kind)) {
          item.y = footRow * TILE_SIZE - 12;
          item.vy = item.kind === 'star' ? -270 : 0;
        }
      }

      // Player pickup
      if (!p.dead) {
        const dx = p.x + p.w / 2 - item.x;
        const dy = p.y + p.h / 2 - item.y;
        if (dx * dx + dy * dy < 30 * 30) {
          item.collected = true;
          if (item.kind === 'heart') {
            this.lives = Math.min(9, this.lives + 1);
            retroAudio.playOneUp();
            this.spawnFloatingText(item.x, item.y - 14, '+1 VIDA', '#FB7185');
            this.spawnBurst(item.x, item.y, '#FB7185', 14, 150);
            this.emitHud();
          } else if (item.kind === 'star') {
            p.starTimer = 8.0;
            retroAudio.playOneUp();
            this.addScore(500, item.x, item.y - 14, '#38BDF8');
            this.spawnFloatingText(item.x, item.y - 30, 'TURBO!', '#FDE047');
            this.spawnBurst(item.x, item.y, '#FDE047', 16, 180);
          }
        }
      }
    }

    this.powerups = this.powerups.filter((i) => !i.collected);
  }

  private updateParticlesAndTexts(dt: number): void {
    for (const pt of this.particles) {
      pt.life -= dt;
      pt.vy += pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);

    for (const ft of this.floatingTexts) {
      ft.life -= dt;
      ft.y += ft.vy * dt;
    }
    this.floatingTexts = this.floatingTexts.filter((ft) => ft.life > 0);
  }

  private updateCamera(dt: number): void {
    const targetX = this.player.x - CANVAS_WIDTH * 0.34 + this.player.facing * 45;
    const clampedTarget = Math.max(0, Math.min(this.level.widthPx - CANVAS_WIDTH, targetX));
    this.cameraX += (clampedTarget - this.cameraX) * Math.min(1, dt * 8.5);
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    drawBackground(ctx, this.cameraX, this.time, this.level);
    drawFlagpoleAndCitadel(ctx, this.level.flagpole, this.cameraX, this.time, this.level.definition.accentColor);
    drawTiles(ctx, this.level, this.cameraX, this.time);
    drawCoins(ctx, this.level.coins, this.cameraX, this.time);
    drawPowerups(ctx, this.powerups, this.cameraX, this.time);
    drawEnemies(ctx, this.level.enemies, this.cameraX, this.time);

    if (this.status !== 'TITLE') {
      drawPlayer(ctx, this.player, this.cameraX, this.time);
    }

    drawParticles(ctx, this.particles, this.cameraX);
    drawFloatingTexts(ctx, this.floatingTexts, this.cameraX);
  }
}
