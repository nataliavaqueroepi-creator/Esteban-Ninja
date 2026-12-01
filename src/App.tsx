import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Coins,
  Flag,
  Heart,
  Music,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { retroAudio } from './game/audio';
import { RetroPlatformerEngine } from './game/engine';
import { TOTAL_LEVELS } from './game/levels';
import { drawBoyNinjaSprite } from './game/renderer';
import { CANVAS_HEIGHT, CANVAS_WIDTH, HudSnapshot } from './game/types';

const HERO_PHOTO_PATH = '/assets/aistudio/WhatsApp_Image_2026-12-01_at_11.07.23_d1c686d2.jpeg';

const INITIAL_HUD: HudSnapshot = {
  status: 'TITLE',
  score: 0,
  highScore: 0,
  coins: 0,
  totalCoinsInLevel: 0,
  lives: 3,
  levelIndex: 0,
  levelCode: '1-1',
  levelName: 'Distrito Neón',
  enemiesDefeated: 0,
  starActive: false,
  levelBonus: 0,
  totalLevels: TOTAL_LEVELS,
};

function HeroSpritePreview() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    let rafId = 0;
    const start = performance.now();

    const render = (now: number) => {
      const t = (now - start) / 1000;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const frame = Math.floor(t * 7) % 4;
      drawBoyNinjaSprite(ctx, 16, 12, 4, 1, 'run', t, frame);
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={96}
      height={112}
      className="pixelated h-20 w-[68px] sm:h-24 sm:w-20 shrink-0"
      aria-label="Sprite pixel-art de Esteban"
    />
  );
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<RetroPlatformerEngine | null>(null);
  const dpadRef = useRef<HTMLDivElement | null>(null);
  const dpadPointerId = useRef<number | null>(null);
  const jumpPointerId = useRef<number | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [muted, setMuted] = useState(false);
  const [bgmOn, setBgmOn] = useState(true);
  const [photoError, setPhotoError] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [isCompactLandscape, setIsCompactLandscape] = useState(false);
  const [touchVisual, setTouchVisual] = useState({ left: false, right: false, jump: false });

  // Detect iPhone / touch devices and compact landscape orientation
  useEffect(() => {
    const updateViewportFlags = () => {
      const coarse = window.matchMedia('(pointer: coarse)').matches;
      const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
      setIsTouchDevice(coarse || hasTouch || window.innerWidth < 1024);
      setIsCompactLandscape(window.innerHeight <= 500 && window.innerWidth > window.innerHeight);
    };
    updateViewportFlags();
    window.addEventListener('resize', updateViewportFlags);
    window.addEventListener('orientationchange', updateViewportFlags);
    return () => {
      window.removeEventListener('resize', updateViewportFlags);
      window.removeEventListener('orientationchange', updateViewportFlags);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new RetroPlatformerEngine(canvas, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    engine.startLoop();

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  // Unlock Web Audio synchronously on first iPhone/desktop interaction
  useEffect(() => {
    const unlockAudio = () => {
      retroAudio.unlock();
    };
    window.addEventListener('touchstart', unlockAudio, { passive: true });
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio);
    return () => {
      window.removeEventListener('touchstart', unlockAudio);
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, []);

  const resetTouchStates = useCallback(() => {
    dpadPointerId.current = null;
    jumpPointerId.current = null;
    engineRef.current?.clearInputs();
    setTouchVisual({ left: false, right: false, jump: false });
  }, []);

  const handleStart = useCallback(() => {
    retroAudio.unlock();
    resetTouchStates();
    engineRef.current?.startNewGame();
  }, [resetTouchStates]);

  const handleNextLevel = useCallback(() => {
    retroAudio.unlock();
    resetTouchStates();
    engineRef.current?.nextLevel();
  }, [resetTouchStates]);

  const handleTogglePause = useCallback(() => {
    retroAudio.unlock();
    resetTouchStates();
    engineRef.current?.togglePause();
  }, [resetTouchStates]);

  const handleToggleMute = useCallback(() => {
    retroAudio.unlock();
    setMuted((prev) => {
      const next = !prev;
      retroAudio.setMuted(next);
      if (!next && bgmOn && engineRef.current?.getStatus() === 'PLAYING') {
        retroAudio.startBgm();
      }
      return next;
    });
  }, [bgmOn]);

  const handleToggleBgm = useCallback(() => {
    retroAudio.unlock();
    setBgmOn((prev) => {
      const next = !prev;
      retroAudio.setBgmEnabled(next);
      if (next && !muted && engineRef.current?.getStatus() === 'PLAYING') {
        retroAudio.startBgm();
      }
      return next;
    });
  }, [muted]);

  // Keyboard bindings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;

      const gameKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'];
      if (gameKeys.includes(e.code)) {
        e.preventDefault();
      }

      const status = engine.getStatus();

      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (status === 'PLAYING' || status === 'PAUSED') {
          engine.togglePause();
        }
        return;
      }

      if (e.code === 'Enter') {
        if (status === 'TITLE' || status === 'GAME_OVER' || status === 'VICTORY') {
          engine.startNewGame();
        } else if (status === 'LEVEL_CLEAR') {
          engine.nextLevel();
        } else if (status === 'PAUSED') {
          engine.togglePause();
        }
        return;
      }

      if (e.code === 'KeyR' && (status === 'GAME_OVER' || status === 'VICTORY')) {
        engine.startNewGame();
        return;
      }

      if (status === 'TITLE' && e.code === 'Space') {
        engine.startNewGame();
        return;
      }

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        engine.setInput('left', true);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        engine.setInput('right', true);
      } else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        engine.setInput('jump', true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        engine.setInput('left', false);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        engine.setInput('right', false);
      } else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        engine.setInput('jump', false);
      }
    };

    const onBlur = () => {
      resetTouchStates();
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [resetTouchStates]);

  // Unified slide-friendly Left/Right D-pad for effortless thumb control on iPhone
  const applyDpadFromClientX = useCallback((clientX: number) => {
    const el = dpadRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const relX = (clientX - rect.left) / rect.width;
    const goLeft = relX < 0.48;
    const goRight = relX >= 0.52;
    engineRef.current?.setInput('left', goLeft);
    engineRef.current?.setInput('right', goRight);
    setTouchVisual((prev) =>
      prev.left === goLeft && prev.right === goRight ? prev : { ...prev, left: goLeft, right: goRight }
    );
  }, []);

  const handleDpadDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    dpadPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    applyDpadFromClientX(e.clientX);
  };

  const handleDpadMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dpadPointerId.current !== e.pointerId) return;
    e.preventDefault();
    applyDpadFromClientX(e.clientX);
  };

  const handleDpadUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dpadPointerId.current !== e.pointerId) return;
    e.preventDefault();
    dpadPointerId.current = null;
    engineRef.current?.setInput('left', false);
    engineRef.current?.setInput('right', false);
    setTouchVisual((prev) => ({ ...prev, left: false, right: false }));
  };

  // Multi-touch Jump button with pointer capture
  const handleJumpDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    jumpPointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    engineRef.current?.setInput('jump', true);
    setTouchVisual((prev) => ({ ...prev, jump: true }));
  };

  const handleJumpUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (jumpPointerId.current !== e.pointerId) return;
    e.preventDefault();
    jumpPointerId.current = null;
    engineRef.current?.setInput('jump', false);
    setTouchVisual((prev) => ({ ...prev, jump: false }));
  };

  const formattedScore = String(hud.score).padStart(6, '0');
  const formattedHigh = String(hud.highScore).padStart(6, '0');
  const showOverlay = hud.status !== 'PLAYING';

  return (
    <div
      className={`safe-shell bg-[#070B14] text-slate-100 flex flex-col items-center ${
        isCompactLandscape
          ? 'h-[100dvh] justify-between overflow-hidden'
          : 'min-h-[100dvh] justify-between md:justify-center'
      }`}
    >
      <div
        className={`w-full max-w-[1080px] flex flex-col ${
          isCompactLandscape ? 'h-full gap-1.5' : 'flex-1 md:flex-none justify-between md:justify-center gap-2.5 sm:gap-3'
        }`}
      >
        {/* Compact Responsive Retro HUD Bar */}
        <header
          className={`flex items-center justify-between gap-2 sm:gap-4 bg-[#0D1424] border border-slate-800 rounded-xl shrink-0 ${
            isCompactLandscape ? 'px-3 py-1.5' : 'px-3 py-2 sm:px-4 sm:py-3'
          }`}
        >
          <div className="flex items-center gap-3 sm:gap-6 min-w-0">
            {/* Score */}
            <div className="flex flex-col min-w-0">
              <span className="text-[10px] sm:text-[11px] font-medium text-slate-400 leading-none mb-1">
                Puntos
              </span>
              <span className="font-pixel text-[11px] sm:text-base text-amber-300 tabular-nums tracking-wide">
                {formattedScore}
              </span>
            </div>

            {/* Coins */}
            <div className="flex flex-col">
              <span className="text-[10px] sm:text-[11px] font-medium text-slate-400 leading-none mb-1">
                Monedas
              </span>
              <div className="flex items-center gap-1 font-pixel text-[11px] sm:text-base text-yellow-400 tabular-nums">
                <Coins className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-yellow-400 shrink-0" aria-hidden="true" />
                <span>{String(hud.coins).padStart(2, '0')}</span>
              </div>
            </div>

            {/* Level */}
            <div className="flex flex-col">
              <span className="text-[10px] sm:text-[11px] font-medium text-slate-400 leading-none mb-1">
                Nivel
              </span>
              <div className="flex items-baseline gap-2">
                <span className="font-pixel text-[11px] sm:text-base text-sky-300 tabular-nums">
                  {hud.levelCode}
                </span>
                <span className="hidden md:inline text-xs text-slate-400 truncate max-w-[150px]">
                  {hud.levelName}
                </span>
              </div>
            </div>

            {/* Lives */}
            <div className="flex flex-col">
              <span className="text-[10px] sm:text-[11px] font-medium text-slate-400 leading-none mb-1">
                Vidas
              </span>
              <div className="flex items-center gap-1" aria-label={`Vidas restantes: ${hud.lives}`}>
                <div className="hidden sm:flex items-center gap-0.5">
                  {Array.from({ length: Math.min(5, Math.max(0, hud.lives)) }).map((_, i) => (
                    <Heart
                      key={i}
                      className="w-4 h-4 text-rose-500 fill-rose-500 shrink-0"
                      aria-hidden="true"
                    />
                  ))}
                  {hud.lives === 0 && (
                    <Heart className="w-4 h-4 text-slate-700 shrink-0" aria-hidden="true" />
                  )}
                </div>
                <Heart
                  className={`sm:hidden w-3.5 h-3.5 shrink-0 ${
                    hud.lives > 0 ? 'text-rose-500 fill-rose-500' : 'text-slate-700'
                  }`}
                  aria-hidden="true"
                />
                <span className="font-pixel text-[11px] sm:text-xs text-slate-200 tabular-nums">
                  ×{hud.lives}
                </span>
              </div>
            </div>

            {/* High Score (desktop) */}
            <div className="hidden lg:flex flex-col">
              <span className="text-[11px] font-medium text-slate-400 leading-none mb-1">Récord</span>
              <div className="flex items-center gap-1.5 font-pixel text-sm text-slate-300 tabular-nums">
                <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                <span>{formattedHigh}</span>
              </div>
            </div>
          </div>

          {/* Functional Controls — minimum 40x40px touch targets on mobile */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleBgm}
              className={`inline-flex items-center justify-center gap-1.5 h-10 min-w-10 px-2.5 sm:px-3 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                bgmOn && !muted
                  ? 'bg-slate-800/90 border-slate-700 text-sky-300 hover:bg-slate-800'
                  : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300'
              }`}
              title={bgmOn ? 'Desactivar música' : 'Activar música'}
              aria-label={bgmOn ? 'Desactivar música' : 'Activar música'}
            >
              <Music className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span className="hidden sm:inline">Música</span>
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              className={`inline-flex items-center justify-center h-10 w-10 sm:h-10 sm:w-10 rounded-lg border transition-colors shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                !muted
                  ? 'bg-slate-800/90 border-slate-700 text-slate-200 hover:bg-slate-800'
                  : 'bg-slate-900 border-slate-800 text-rose-400 hover:text-rose-300'
              }`}
              title={muted ? 'Activar sonido' : 'Silenciar sonido'}
              aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            {(hud.status === 'PLAYING' || hud.status === 'PAUSED') && (
              <button
                type="button"
                onClick={handleTogglePause}
                className="inline-flex items-center justify-center gap-1.5 h-10 min-w-10 px-2.5 sm:px-3 rounded-lg border border-slate-700 bg-slate-800/90 text-slate-100 text-xs font-medium hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
                aria-label={hud.status === 'PAUSED' ? 'Continuar partida' : 'Pausar partida'}
              >
                {hud.status === 'PAUSED' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                <span className="hidden sm:inline">{hud.status === 'PAUSED' ? 'Seguir' : 'Pausa'}</span>
              </button>
            )}

            {hud.status !== 'TITLE' && (
              <button
                type="button"
                onClick={handleStart}
                className="hidden sm:inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-lg border border-slate-700 bg-slate-900 text-slate-200 text-xs font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
                title="Reiniciar partida"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reiniciar</span>
              </button>
            )}
          </div>
        </header>

        {/* Main 16:9 HTML5 Canvas Arcade Viewport */}
        <main
          className={`relative w-full bg-[#040817] rounded-xl overflow-hidden border border-slate-800 shadow-2xl ${
            isCompactLandscape
              ? 'flex-1 min-h-0 flex items-center justify-center'
              : 'aspect-[960/544] my-auto md:my-0'
          }`}
        >
          <canvas
            ref={canvasRef}
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            className={`pixelated block ${
              isCompactLandscape ? 'h-full w-auto max-w-full aspect-[960/544]' : 'w-full h-full'
            }`}
          />

          {/* Compact iPhone Landscape floating corner touch controls (inside game frame so zero wasted height!) */}
          {isTouchDevice && isCompactLandscape && hud.status === 'PLAYING' && (
            <div className="touch-gamepad absolute inset-x-3 bottom-2.5 flex items-end justify-between pointer-events-none z-20">
              <div
                ref={dpadRef}
                onPointerDown={handleDpadDown}
                onPointerMove={handleDpadMove}
                onPointerUp={handleDpadUp}
                onPointerCancel={handleDpadUp}
                className="pointer-events-auto flex items-center gap-2 p-1.5 rounded-2xl bg-slate-950/65 backdrop-blur-sm border border-slate-700/70"
                role="group"
                aria-label="Dirección izquierda y derecha"
              >
                <div
                  className={`w-14 h-14 rounded-xl flex items-center justify-center transition-transform ${
                    touchVisual.left
                      ? 'bg-sky-400 text-slate-950 scale-95'
                      : 'bg-slate-800/80 text-slate-100'
                  }`}
                >
                  <ArrowLeft className="w-6 h-6" />
                </div>
                <div
                  className={`w-14 h-14 rounded-xl flex items-center justify-center transition-transform ${
                    touchVisual.right
                      ? 'bg-sky-400 text-slate-950 scale-95'
                      : 'bg-slate-800/80 text-slate-100'
                  }`}
                >
                  <ArrowRight className="w-6 h-6" />
                </div>
              </div>

              <button
                type="button"
                onPointerDown={handleJumpDown}
                onPointerUp={handleJumpUp}
                onPointerCancel={handleJumpUp}
                className={`pointer-events-auto h-16 px-5 rounded-2xl font-pixel text-xs flex items-center gap-1.5 border shadow-lg transition-transform ${
                  touchVisual.jump
                    ? 'bg-amber-300 text-slate-950 border-white scale-95'
                    : 'bg-amber-400/90 text-slate-950 border-amber-200/80'
                }`}
                aria-label="Saltar"
              >
                <ArrowUp className="w-5 h-5" />
                <span>SALTAR</span>
              </button>
            </div>
          )}

          {/* OVERLAYS: Fixed full-viewport on mobile/iPhone so they NEVER clip inside a short portrait canvas; contained inside canvas on desktop (md+) */}
          {showOverlay && (
            <div className="fixed md:absolute inset-0 z-30 bg-[#050914]/82 backdrop-blur-[3px] flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
              {/* START SCREEN */}
              {hud.status === 'TITLE' && (
                <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto bg-[#0C1324]/95 border border-slate-700/80 rounded-2xl p-5 sm:p-7 flex flex-col gap-5 shadow-2xl">
                  <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
                    {/* Esteban photo -> pixel ninja hero */}
                    <div className="flex items-center gap-3 shrink-0 bg-[#080E1C] border border-slate-800 rounded-xl p-2.5 sm:p-3">
                      {!photoError ? (
                        <img
                          src={HERO_PHOTO_PATH}
                          alt="Esteban protagonista de Neo Ninja Bros"
                          referrerPolicy="no-referrer"
                          onError={() => setPhotoError(true)}
                          className="w-[68px] h-20 sm:w-20 sm:h-24 rounded-lg object-cover object-top border border-amber-400/60"
                        />
                      ) : (
                        <div className="w-[68px] h-20 sm:w-20 sm:h-24 rounded-lg bg-gradient-to-b from-blue-900 to-slate-900 border border-slate-700 flex items-center justify-center text-xs text-slate-300 text-center p-2">
                          Esteban
                        </div>
                      )}
                      <HeroSpritePreview />
                    </div>

                    {/* Title & briefing */}
                    <div className="flex-1 text-center sm:text-left">
                      <p className="text-xs font-medium text-sky-400 mb-1.5">
                        Aventura Retro · 3 Niveles Nocturnos
                      </p>
                      <h1 className="font-pixel text-lg sm:text-2xl leading-snug text-amber-300 drop-shadow-[0_3px_0_rgba(120,53,15,1)] text-balance">
                        NEO NINJA BROS
                      </h1>
                      <p className="font-pixel text-xs sm:text-sm text-sky-300 mt-1.5 tracking-wide">
                        con Esteban
                      </p>
                      <p className="mt-2.5 text-xs sm:text-sm text-slate-300 leading-relaxed">
                        Acompaña a Esteban por la ciudad futurista de noche: golpea los bloques{' '}
                        <span className="font-semibold text-amber-300">?</span> desde abajo, recoge monedas de
                        oro, salta sobre las babosas verdes y llega a la bandera final.
                      </p>
                    </div>
                  </div>

                  {/* Controls summary — adapts copy between touch (iPhone) and desktop */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 border-t border-slate-800 pt-4 text-xs text-slate-300">
                    {isTouchDevice ? (
                      <>
                        <div className="flex items-center justify-center sm:justify-start gap-2">
                          <span className="px-2 py-1 rounded bg-slate-800 border border-slate-700 font-semibold text-sky-300">
                            ← →
                          </span>
                          <span>Desliza el pulgar para correr</span>
                        </div>
                        <div className="flex items-center justify-center sm:justify-start gap-2">
                          <span className="px-2 py-1 rounded bg-amber-400/20 border border-amber-400/40 font-semibold text-amber-300">
                            SALTAR
                          </span>
                          <span>Salta y pisa las babosas</span>
                        </div>
                        <div className="flex items-center justify-center sm:justify-start gap-2">
                          <span className="px-2 py-1 rounded bg-slate-800 border border-slate-700 font-semibold text-emerald-300">
                            ?
                          </span>
                          <span>Golpea bloques desde abajo</span>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center justify-center sm:justify-start gap-2">
                          <kbd className="px-2 py-1 rounded bg-slate-800 border border-slate-700 font-mono text-slate-100">
                            ← →
                          </kbd>
                          <span>Correr izquierda / derecha</span>
                        </div>
                        <div className="flex items-center justify-center sm:justify-start gap-2">
                          <kbd className="px-2 py-1 rounded bg-slate-800 border border-slate-700 font-mono text-slate-100">
                            Espacio
                          </kbd>
                          <span>Saltar y pisar babosas</span>
                        </div>
                        <div className="flex items-center justify-center sm:justify-start gap-2">
                          <kbd className="px-2 py-1 rounded bg-slate-800 border border-slate-700 font-mono text-slate-100">
                            P
                          </kbd>
                          <span>Pausar partida</span>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Primary CTA */}
                  <div className="flex flex-col-reverse sm:flex-row items-center justify-between gap-3">
                    <span className="text-xs text-slate-400">
                      Récord actual: <strong className="text-amber-300 tabular-nums">{formattedHigh}</strong> pts
                    </span>
                    <button
                      type="button"
                      onClick={handleStart}
                      className="w-full sm:w-auto min-h-[50px] inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-[0.98] text-slate-950 font-pixel text-xs sm:text-sm transition-all cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-white"
                    >
                      <Play className="w-4 h-4 fill-slate-950" />
                      <span>Jugar</span>
                    </button>
                  </div>
                </div>
              )}

              {/* PAUSE OVERLAY */}
              {hud.status === 'PAUSED' && (
                <div className="w-full max-w-sm bg-[#0C1324] border border-slate-700 rounded-2xl p-6 text-center flex flex-col gap-5 shadow-2xl">
                  <div>
                    <p className="text-xs text-amber-300 font-medium mb-1">Neo Ninja Bros con Esteban</p>
                    <h2 className="font-pixel text-lg text-sky-300">PAUSA</h2>
                    <p className="mt-2 text-sm text-slate-300">
                      Nivel {hud.levelCode} · {hud.levelName}
                    </p>
                  </div>
                  <div className="flex flex-col gap-2.5">
                    <button
                      type="button"
                      onClick={handleTogglePause}
                      className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-[0.98] text-slate-950 font-pixel text-xs transition-all cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-slate-950" />
                      <span>Continuar</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleBgm}
                      className="sm:hidden w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-800/90 text-slate-200 text-sm font-medium transition-colors cursor-pointer"
                    >
                      <Music className="w-4 h-4" />
                      <span>{bgmOn ? 'Desactivar música' : 'Activar música'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleStart}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Reiniciar partida</span>
                    </button>
                  </div>
                </div>
              )}

              {/* LEVEL CLEAR / VICTORY OVERLAY */}
              {(hud.status === 'LEVEL_CLEAR' || hud.status === 'VICTORY') && (
                <div className="w-full max-w-md bg-[#0C1324]/95 border border-emerald-500/40 rounded-2xl p-6 sm:p-7 text-center flex flex-col gap-5 shadow-2xl">
                  <div className="flex flex-col items-center gap-2">
                    <Flag className="w-8 h-8 text-emerald-400" />
                    <h2 className="font-pixel text-sm sm:text-lg text-emerald-300 leading-relaxed">
                      {hud.status === 'VICTORY'
                        ? '¡BIEN HECHO, ESTEBAN!'
                        : `¡NIVEL ${hud.levelCode} SUPERADO!`}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-300">
                      {hud.status === 'VICTORY'
                        ? 'Esteban conquistó toda la ciudad futurista nocturna.'
                        : `Esteban llegó a la bandera de ${hud.levelName}.`}
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-3 border-y border-slate-800 py-4 text-center">
                    <div>
                      <div className="text-[11px] text-slate-400">Puntos</div>
                      <div className="font-pixel text-xs sm:text-sm text-amber-300 mt-1 tabular-nums">
                        {hud.score}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Monedas</div>
                      <div className="font-pixel text-xs sm:text-sm text-yellow-400 mt-1 tabular-nums">
                        {hud.coins}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Bandera</div>
                      <div className="font-pixel text-xs sm:text-sm text-emerald-400 mt-1 tabular-nums">
                        +{hud.levelBonus}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={hud.status === 'VICTORY' ? handleStart : handleNextLevel}
                    className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 active:scale-[0.98] text-slate-950 font-pixel text-xs transition-all cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-slate-950" />
                    <span>{hud.status === 'VICTORY' ? 'Jugar de nuevo' : 'Siguiente nivel'}</span>
                  </button>
                </div>
              )}

              {/* GAME OVER OVERLAY */}
              {hud.status === 'GAME_OVER' && (
                <div className="w-full max-w-md bg-[#0C1324]/95 border border-rose-500/40 rounded-2xl p-6 sm:p-7 text-center flex flex-col gap-5 shadow-2xl">
                  <div>
                    <h2 className="font-pixel text-xl sm:text-2xl text-rose-400 drop-shadow-[0_3px_0_rgba(136,19,55,0.9)]">
                      GAME OVER
                    </h2>
                    <p className="mt-2.5 text-xs sm:text-sm text-slate-300">
                      Esteban se quedó sin vidas en {hud.levelName}. ¡Inténtalo otra vez!
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-3 border-y border-slate-800 py-4 text-center">
                    <div>
                      <div className="text-[11px] text-slate-400">Puntos</div>
                      <div className="font-pixel text-xs sm:text-sm text-amber-300 mt-1 tabular-nums">
                        {hud.score}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Monedas</div>
                      <div className="font-pixel text-xs sm:text-sm text-yellow-400 mt-1 tabular-nums">
                        {hud.coins}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Récord</div>
                      <div className="font-pixel text-xs sm:text-sm text-sky-300 mt-1 tabular-nums">
                        {hud.highScore}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleStart}
                    className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-[0.98] text-slate-950 font-pixel text-xs transition-all cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Reiniciar</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </main>

        {/* Quiet Footer Hint on Desktop */}
        <footer className="hidden lg:flex items-center justify-between text-xs text-slate-400 px-1">
          <span>
            Neo Ninja Bros con Esteban · Flechas ← → para moverte · Espacio para saltar · P para pausar
          </span>
          <span>
            Golpea bloques ? desde abajo · Salta sobre babosas verdes · Llega a la bandera
          </span>
        </footer>

        {/* Ergonomic iPhone / Mobile Portrait Thumb-Zone Arcade Controller */}
        {isTouchDevice && !isCompactLandscape && (
          <section
            className="touch-gamepad w-full bg-[#0C1324] border border-slate-800 rounded-2xl p-3.5 flex flex-col gap-3 shrink-0"
            aria-label="Controles táctiles de juego"
          >
            <div className="flex items-center justify-between text-[11px] text-slate-400 px-0.5">
              <span className="font-medium text-slate-300">Neo Ninja Bros con Esteban</span>
              <span>Gira el iPhone para pantalla completa</span>
            </div>

            <div className="flex items-center justify-between gap-4">
              {/* Unified slide-capable Left/Right D-Pad */}
              <div
                ref={dpadRef}
                onPointerDown={handleDpadDown}
                onPointerMove={handleDpadMove}
                onPointerUp={handleDpadUp}
                onPointerCancel={handleDpadUp}
                className="flex items-center gap-2.5 p-1.5 rounded-2xl bg-[#070B14] border border-slate-800"
                role="group"
                aria-label="Mover a izquierda o derecha"
              >
                <div
                  className={`w-[72px] h-[68px] rounded-xl border flex flex-col items-center justify-center gap-1 transition-all ${
                    touchVisual.left
                      ? 'bg-sky-400 border-sky-200 text-slate-950 scale-95'
                      : 'bg-slate-800/90 border-slate-700 text-slate-100'
                  }`}
                >
                  <ArrowLeft className="w-7 h-7" />
                </div>
                <div
                  className={`w-[72px] h-[68px] rounded-xl border flex flex-col items-center justify-center gap-1 transition-all ${
                    touchVisual.right
                      ? 'bg-sky-400 border-sky-200 text-slate-950 scale-95'
                      : 'bg-slate-800/90 border-slate-700 text-slate-100'
                  }`}
                >
                  <ArrowRight className="w-7 h-7" />
                </div>
              </div>

              {/* Large Right-Thumb Jump Button */}
              <button
                type="button"
                onPointerDown={handleJumpDown}
                onPointerUp={handleJumpUp}
                onPointerCancel={handleJumpUp}
                className={`h-[80px] min-w-[112px] px-5 rounded-2xl border font-pixel text-xs flex flex-col items-center justify-center gap-1.5 shadow-lg transition-all ${
                  touchVisual.jump
                    ? 'bg-amber-300 border-white text-slate-950 scale-95'
                    : 'bg-amber-400 border-amber-200/80 text-slate-950'
                }`}
                aria-label="Saltar"
              >
                <ArrowUp className="w-6 h-6" />
                <span>SALTAR</span>
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
