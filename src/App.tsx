/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { type FormEvent, type PointerEvent, useEffect, useRef, useState } from 'react';
import { RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { NewYearEngine } from './scene/engine';
import type { ScenePhase, TitleLayout } from './scene/types';
import { buildPersonalWish } from './scene/wishes';

interface ActiveWish {
  id: number;
  name: string;
  line: string;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<NewYearEngine | null>(null);
  const wishCounterRef = useRef(0);
  const hintTimerRef = useRef<number | null>(null);

  const [phase, setPhase] = useState<ScenePhase>('idle');
  const [muted, setMuted] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [activeWish, setActiveWish] = useState<ActiveWish | null>(null);
  const [showTapHint, setShowTapHint] = useState(false);
  const [titleLayout, setTitleLayout] = useState<TitleLayout | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let engine: NewYearEngine | null = null;

    const mountEngine = () => {
      if (cancelled) return;
      engine = new NewYearEngine(canvas, {
        onPhaseChange: (nextPhase) => {
          setPhase(nextPhase);
          if (nextPhase === 'celebration') {
            setShowTapHint(true);
            if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
            hintTimerRef.current = window.setTimeout(() => {
              setShowTapHint(false);
            }, 7200);
          } else {
            setShowTapHint(false);
          }
        },
        onUserLaunch: () => {
          setShowTapHint(false);
        },
        onLayoutChange: (layout) => {
          setTitleLayout(layout);
        },
      });
      engineRef.current = engine;
      setTitleLayout(engine.getTitleLayout());

      // Ensure Cinzel & Cormorant Garamond are ready before any title text sampling/drawing
      if (document.fonts) {
        void Promise.allSettled([
          document.fonts.load('500 40px "Cinzel"'),
          document.fonts.load('600 84px "Cinzel"'),
          document.fonts.ready,
        ]).then(() => {
          if (!cancelled && engineRef.current === engine) {
            engine?.refreshTypography();
          }
        });
      }
    };

    mountEngine();

    const handleResize = () => {
      engineRef.current?.resize(window.innerWidth, window.innerHeight);
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);

    return () => {
      cancelled = true;
      if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      engine?.destroy();
      engineRef.current = null;
    };
  }, []);

  const handleStart = () => {
    setActiveWish(null);
    engineRef.current?.startExperience();
  };

  const handleWatchAgain = () => {
    setActiveWish(null);
    engineRef.current?.watchAgain();
  };

  const handleToggleMute = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.sound.unlock();
    const nextMuted = engine.sound.toggleMute();
    setMuted(nextMuted);
  };

  const handleCanvasPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (phase !== 'celebration') return;
    engineRef.current?.handlePointerLaunch(e.clientX, e.clientY);
  };

  const handleWishSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const raw = nameInput.trim();
    if (!raw) return;

    wishCounterRef.current += 1;
    const wish = buildPersonalWish(raw, wishCounterRef.current);
    setActiveWish({
      id: wishCounterRef.current,
      name: wish.name,
      line: wish.line,
    });
    setNameInput('');
    engineRef.current?.launchPersonalWish(wish.name);
  };

  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-[#070d18] select-none">
      {/* Full-screen live HTML5 canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        className={`block h-full w-full ${phase === 'celebration' ? 'cursor-crosshair' : 'cursor-default'}`}
        aria-label="Interactive New Year 2027 night city and fireworks sky"
      />

      {/* Idle phase: unobstructed night city with one restrained button */}
      {phase === 'idle' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 pb-[14vh]">
          <button
            type="button"
            onClick={handleStart}
            className="pointer-events-auto min-h-[48px] rounded-[2px] border border-[#e7d8b9]/45 bg-[#09111e]/30 px-10 py-3.5 text-[18px] font-medium tracking-[0.14em] text-[#f3ead8] transition-colors duration-300 hover:border-[#f0e0bd]/80 hover:bg-[#e7d8b9]/12 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e7d8b9] whitespace-nowrap"
          >
            Light the Sky
          </button>
        </div>
      )}

      {/* Celebration controls: quiet typography floating cleanly at the edges */}
      {phase === 'celebration' && (
        <>
          <header className="pointer-events-none fixed inset-x-0 top-0 flex items-center justify-end gap-5 px-5 pt-3 sm:gap-7 sm:px-8 sm:pt-5">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
              className="pointer-events-auto flex min-h-[44px] items-center gap-2 text-[15px] tracking-[0.06em] text-[#ede3cf]/82 transition-colors duration-200 hover:text-[#faf4e8] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e7d8b9] whitespace-nowrap shrink-0"
            >
              {muted ? <VolumeX className="h-4 w-4 stroke-[1.5]" /> : <Volume2 className="h-4 w-4 stroke-[1.5]" />}
              <span>{muted ? 'Unmute' : 'Mute'}</span>
            </button>

            <button
              type="button"
              onClick={handleWatchAgain}
              className="pointer-events-auto flex min-h-[44px] items-center gap-2 text-[15px] tracking-[0.06em] text-[#ede3cf]/82 transition-colors duration-200 hover:text-[#faf4e8] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e7d8b9] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-4 w-4 stroke-[1.5]" />
              <span>Watch again</span>
            </button>
          </header>

          {/* Personal wish strictly positioned below "2027" using the shared TitleLayout coordinates */}
          {activeWish && (
            <div
              key={activeWish.id}
              style={{
                top: titleLayout ? `${titleLayout.wishTopY}px` : '52%',
              }}
              className="pointer-events-none fixed inset-x-0 flex flex-col items-center px-6 text-center animate-gentle-fade"
            >
              <p
                style={{
                  fontSize: titleLayout ? `${titleLayout.wishNameSize}px` : '22px',
                  fontFamily: '"Cinzel", "Cormorant Garamond", Georgia, serif',
                }}
                className="font-medium tracking-[0.12em] text-[#f5dfb0] drop-shadow-[0_1px_6px_rgba(4,8,16,0.85)]"
              >
                For {activeWish.name}
              </p>
              <p
                style={{
                  fontSize: titleLayout ? `${titleLayout.wishLineSize}px` : '16px',
                  maxWidth: titleLayout ? `${titleLayout.wishMaxWidth}px` : '34rem',
                }}
                className="mt-1 italic leading-snug tracking-[0.02em] text-[#f3ead8]/92 drop-shadow-[0_1px_6px_rgba(4,8,16,0.85)]"
              >
                {activeWish.line}
              </p>
            </div>
          )}

          {/* Bottom edge: faint tap cue + minimal underline name wish input */}
          <footer className="pointer-events-none fixed inset-x-0 bottom-0 flex flex-col items-center gap-1.5 px-5 pb-[calc(max(12px,env(safe-area-inset-bottom))+24px)] lg:pb-5">
            {showTapHint && !activeWish && (
              <p className="text-[14px] italic tracking-[0.05em] text-[#e7d8b9]/65 transition-opacity duration-700 animate-quiet-breathe">
                Tap anywhere in the sky to launch a rocket
              </p>
            )}

            <form
              onSubmit={handleWishSubmit}
              className="pointer-events-auto flex w-full max-w-sm items-end gap-4 pb-0.5"
              aria-label="Personal New Year wish"
            >
              <label htmlFor="wish-name-input" className="sr-only">
                Your name
              </label>
              <input
                id="wish-name-input"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Write a name for a wish"
                maxLength={28}
                autoComplete="off"
                className="min-h-[40px] flex-1 border-b border-[#e7d8b9]/35 bg-transparent pb-1.5 text-[16px] tracking-[0.04em] text-[#f3ead8] placeholder:text-[#e7d8b9]/48 transition-colors duration-200 focus:border-[#f0e0bd]/80 focus:outline-none"
              />
              <button
                type="submit"
                disabled={nameInput.trim().length === 0}
                className="min-h-[40px] border-b border-transparent pb-1.5 text-[15px] tracking-[0.08em] text-[#f3e4c3] transition-colors duration-200 hover:border-[#f3e4c3]/65 hover:text-[#ffffff] disabled:cursor-default disabled:text-[#e7d8b9]/35 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e7d8b9] whitespace-nowrap shrink-0"
              >
                Send wish
              </button>
            </form>
          </footer>
        </>
      )}

      {/* Subtle mute toggle available during launch/formation as well */}
      {(phase === 'launch' || phase === 'formation') && (
        <div className="pointer-events-none fixed right-5 top-3 sm:right-8 sm:top-5">
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="pointer-events-auto flex min-h-[44px] items-center gap-2 text-[15px] tracking-[0.06em] text-[#ede3cf]/75 transition-colors duration-200 hover:text-[#faf4e8] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e7d8b9] whitespace-nowrap"
          >
            {muted ? <VolumeX className="h-4 w-4 stroke-[1.5]" /> : <Volume2 className="h-4 w-4 stroke-[1.5]" />}
            <span>{muted ? 'Unmute' : 'Mute'}</span>
          </button>
        </div>
      )}

      {/* Fixed developer credit visible in every scene */}
      <p className="pointer-events-none fixed bottom-[max(12px,env(safe-area-inset-bottom))] right-[max(12px,env(safe-area-inset-right))] z-10 whitespace-nowrap font-serif text-[11px] leading-none tracking-[0.04em] text-[#f5efe3]/70 drop-shadow-[0_1px_3px_rgba(4,8,16,0.92)] sm:text-[12px]">
        Developed By Khalid Mahmud Rahat
      </p>
    </main>
  );
}
