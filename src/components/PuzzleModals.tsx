import React, { useState } from 'react';
import {
  Award,
  ChevronDown,
  ChevronUp,
  Coins,
  DoorOpen,
  Lock,
  Play,
  RotateCcw,
  Settings,
  Skull,
  Sparkles,
  Trophy,
  Unlock,
  X,
  Zap,
} from 'lucide-react';
import { FloorMode, GameSettings, HudSnapshot, LibrarySymbol } from '../types/game';

interface PuzzleModalsProps {
  hud: HudSnapshot;
  settings: GameSettings;
  onUpdateSettings: (partial: Partial<GameSettings>) => void;
  onResume: () => void;
  onReturnLobby: () => void;
  onRetryRun: (floor: FloorMode) => void;
  onSubmitLibraryCode: (digits: number[]) => boolean;
  onToggleBreaker: (index: number) => void;
}

const SYMBOL_GLYPHS: Record<LibrarySymbol, string> = {
  circle: '●',
  triangle: '▲',
  square: '■',
  diamond: '◆',
  star: '★',
};

export const PuzzleModals: React.FC<PuzzleModalsProps> = ({
  hud,
  settings,
  onUpdateSettings,
  onResume,
  onReturnLobby,
  onRetryRun,
  onSubmitLibraryCode,
  onToggleBreaker,
}) => {
  const [padDigits, setPadDigits] = useState<number[]>([0, 0, 0, 0, 0]);
  const [padError, setPadError] = useState(false);

  const cycleDigit = (idx: number, delta: number) => {
    setPadError(false);
    setPadDigits((prev) => {
      const next = [...prev];
      next[idx] = (next[idx] + delta + 10) % 10;
      return next;
    });
  };

  // =========================================================================
  // 1. LIBRARY DOOR 0050 PADLOCK MODAL
  // =========================================================================
  if (hud.phase === 'padlock_puzzle') {
    const collectedBooks = hud.libraryState.books.filter((b) => b.collected);
    const symbolMap = new Map<LibrarySymbol, number>();
    collectedBooks.forEach((b) => symbolMap.set(b.symbol, b.digit));

    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
        <div className="max-w-xl w-full rounded-2xl border border-amber-500/40 bg-stone-950 p-6 shadow-2xl">
          <div className="flex items-center justify-between border-b border-stone-800 pb-3 mb-4">
            <div className="flex items-center gap-2.5">
              <Lock className="w-5 h-5 text-amber-400" />
              <h2 className="font-hollow text-xl text-amber-100">Door 0050 Heavy Padlock</h2>
            </div>
            <button
              onClick={onResume}
              className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-800 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Clue Summary */}
          <div className="mb-5 rounded-xl border border-stone-800 bg-stone-900/70 p-4 text-xs space-y-2">
            <div className="flex items-center justify-between text-amber-200 font-semibold">
              <span>Collected Book Clues ({collectedBooks.length} / 8)</span>
              <span>
                {hud.libraryState.hasPaper ? 'Cipher Paper Found ✓' : 'Missing Desk Paper!'}
              </span>
            </div>

            {hud.libraryState.hasPaper ? (
              <div className="flex items-center justify-center gap-3 py-1">
                {hud.libraryState.orderSymbols.map((sym, i) => (
                  <div
                    key={i}
                    className="flex flex-col items-center rounded-lg border border-amber-500/35 bg-stone-950 px-3 py-1.5"
                  >
                    <span className="text-lg text-amber-300">{SYMBOL_GLYPHS[sym]}</span>
                    <span className="font-mono-doors text-[11px] text-cyan-300">
                      {symbolMap.has(sym) ? symbolMap.get(sym) : '?'}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-stone-400">
                Collect Books on the shelves & read the Cipher Paper on the back Librarian Desk to see the exact digit order.
              </div>
            )}
          </div>

          {/* 5 Digital Tumblers */}
          <div className="flex justify-center gap-3 my-5">
            {padDigits.map((digit, idx) => (
              <div
                key={idx}
                className="flex flex-col items-center rounded-xl border border-amber-500/40 bg-stone-900 px-3 py-2"
              >
                <button
                  onClick={() => cycleDigit(idx, 1)}
                  className="p-1 text-stone-300 hover:text-amber-300 cursor-pointer"
                >
                  <ChevronUp className="w-5 h-5" />
                </button>
                <div className="font-mono-doors text-3xl font-bold text-amber-100 my-1">
                  {digit}
                </div>
                <button
                  onClick={() => cycleDigit(idx, -1)}
                  className="p-1 text-stone-300 hover:text-amber-300 cursor-pointer"
                >
                  <ChevronDown className="w-5 h-5" />
                </button>
              </div>
            ))}
          </div>

          {padError && (
            <p className="text-center text-xs text-rose-400 mb-3">
              Incorrect combination! Check your collected book symbols and Cipher Paper order.
            </p>
          )}

          <div className="flex gap-3">
            <button
              onClick={onResume}
              className="flex-1 rounded-xl border border-stone-700 bg-stone-900 py-2.5 text-sm font-semibold text-stone-300 hover:bg-stone-800 cursor-pointer"
            >
              Back to Archive
            </button>
            <button
              onClick={() => {
                const ok = onSubmitLibraryCode(padDigits);
                if (!ok) setPadError(true);
              }}
              className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 py-2.5 text-sm font-bold text-stone-950 cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              TRY COMBINATION
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. DOOR 100 ELECTRICAL BREAKER BOX MODAL
  // =========================================================================
  if (hud.phase === 'breaker_puzzle') {
    const bs = hud.breakerState;
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4">
        <div className="max-w-xl w-full rounded-2xl border border-sky-500/45 bg-slate-950 p-6 shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
            <div className="flex items-center gap-2.5">
              <Zap className="w-5 h-5 text-yellow-400" />
              <h2 className="font-hollow text-xl text-sky-100">
                Circuit Breaker Panel — Stage {bs.stage} / 3
              </h2>
            </div>
            <button
              onClick={onResume}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <p className="text-xs text-slate-300 mb-4">
            Flip the numbered breaker switches below so they match the lit indicator lamps at the top!
          </p>

          {/* Target Indicator Lamps */}
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-3 mb-4">
            <div className="text-[11px] uppercase tracking-wider text-slate-400 mb-2 text-center">
              Required Circuit Pattern
            </div>
            <div className="grid grid-cols-5 gap-2">
              {bs.targetPattern.map((on, idx) => (
                <div
                  key={idx}
                  className={`rounded-lg border py-1.5 text-center font-mono-doors text-xs font-bold ${
                    on
                      ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.45)]'
                      : 'border-slate-700 bg-slate-950 text-slate-600'
                  }`}
                >
                  #{idx + 1} {on ? 'ON' : 'OFF'}
                </div>
              ))}
            </div>
          </div>

          {/* Interactive Breaker Switches */}
          <div className="grid grid-cols-5 gap-2.5 mb-5">
            {bs.playerPattern.map((on, idx) => (
              <button
                key={idx}
                onClick={() => onToggleBreaker(idx)}
                className={`flex flex-col items-center justify-center rounded-xl border py-3 transition cursor-pointer ${
                  on
                    ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500'
                }`}
              >
                <span className="font-mono-doors text-xs font-bold">SW {idx + 1}</span>
                <span className="mt-1 text-[11px] font-semibold">
                  {on ? '▲ ON' : '▼ OFF'}
                </span>
              </button>
            ))}
          </div>

          <button
            onClick={onResume}
            className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            Close Panel
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 3. PAUSE & SETTINGS MODAL
  // =========================================================================
  if (hud.phase === 'paused') {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
        <div className="max-w-md w-full rounded-2xl border border-amber-500/35 bg-stone-950 p-6 shadow-2xl">
          <div className="flex items-center gap-2.5 border-b border-stone-800 pb-3 mb-5">
            <Settings className="w-5 h-5 text-amber-400" />
            <h2 className="font-hollow text-2xl text-amber-100">Paused — Settings</h2>
          </div>

          <div className="space-y-4 text-sm">
            <div>
              <div className="flex justify-between text-stone-300 mb-1">
                <span>Master Audio Volume</span>
                <span className="font-mono-doors text-amber-300">
                  {Math.round(settings.masterVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.masterVolume}
                onChange={(e) => onUpdateSettings({ masterVolume: Number(e.target.value) })}
                className="w-full accent-amber-400 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-stone-300 mb-1">
                <span>Mouse Sensitivity</span>
                <span className="font-mono-doors text-amber-300">
                  {settings.mouseSensitivity.toFixed(1)}x
                </span>
              </div>
              <input
                type="range"
                min={0.3}
                max={2.5}
                step={0.1}
                value={settings.mouseSensitivity}
                onChange={(e) => onUpdateSettings({ mouseSensitivity: Number(e.target.value) })}
                className="w-full accent-amber-400 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-stone-300 mb-1">
                <span>Mouse Smoothing</span>
                <span className="font-mono-doors text-amber-300">
                  {settings.mouseSmoothing <= 0.15
                    ? 'Raw'
                    : settings.mouseSmoothing <= 0.45
                    ? 'Balanced'
                    : settings.mouseSmoothing <= 0.75
                    ? 'Smooth'
                    : 'Floaty'}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.mouseSmoothing}
                onChange={(e) => onUpdateSettings({ mouseSmoothing: Number(e.target.value) })}
                className="w-full accent-amber-400 cursor-pointer"
              />
              <p className="text-[11px] text-stone-500 mt-0.5">
                Higher = buttery &amp; cinematic, lower = instant &amp; precise.
              </p>
            </div>

            <div>
              <div className="flex justify-between text-stone-300 mb-1">
                <span>Field of View (FOV)</span>
                <span className="font-mono-doors text-amber-300">{settings.fov}°</span>
              </div>
              <input
                type="range"
                min={60}
                max={100}
                step={2}
                value={settings.fov}
                onChange={(e) => onUpdateSettings({ fov: Number(e.target.value) })}
                className="w-full accent-amber-400 cursor-pointer"
              />
            </div>

            <label className="flex items-center justify-between rounded-xl border border-stone-800 bg-stone-900/60 px-3.5 py-2.5 cursor-pointer">
              <span className="text-stone-300">Auto Pointer Lock on Click</span>
              <input
                type="checkbox"
                checked={settings.pointerLockEnabled}
                onChange={(e) => onUpdateSettings({ pointerLockEnabled: e.target.checked })}
                className="accent-amber-400 w-4 h-4"
              />
            </label>
          </div>

          <div className="mt-6 space-y-2.5">
            <button
              onClick={onResume}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 py-3 font-hollow font-bold tracking-wider text-stone-950 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              RESUME RUN
            </button>
            <button
              onClick={onReturnLobby}
              className="w-full rounded-xl border border-stone-700 bg-stone-900 hover:bg-stone-800 py-2.5 text-sm font-semibold text-stone-300 cursor-pointer"
            >
              Return to Inn Lobby
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 4. GUIDING LIGHT DEATH SCREEN
  // =========================================================================
  if (hud.phase === 'dead' && hud.deathReport) {
    const rep = hud.deathReport;
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-gradient-to-b from-slate-950 via-cyan-950/85 to-black p-6">
        <div className="max-w-xl w-full rounded-3xl border border-cyan-400/40 bg-slate-950/85 backdrop-blur-md p-8 text-center shadow-[0_0_90px_rgba(34,211,238,0.28)]">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-cyan-300/40 bg-cyan-950/70">
            <Skull className="w-7 h-7 text-cyan-300" />
          </div>

          <h2 className="font-hollow text-2xl md:text-3xl font-bold text-cyan-100 animate-guiding">
            {rep.guidingTip.title}
          </h2>

          <div className="mt-5 space-y-2.5 text-sm md:text-base text-cyan-100/90 leading-relaxed">
            {rep.guidingTip.lines.map((line, i) => (
              <p key={i} className="italic">
                "{line}"
              </p>
            ))}
          </div>

          <div className="mt-6 grid grid-cols-3 gap-3 rounded-2xl border border-cyan-500/25 bg-black/45 p-4 text-xs">
            <div>
              <div className="text-slate-400">Door Reached</div>
              <div className="mt-1 font-mono-doors text-lg font-bold text-white">
                {String(rep.doorReached).padStart(4, '0')}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Gold Found</div>
              <div className="mt-1 font-mono-doors text-lg font-bold text-amber-300">
                {rep.goldCollected}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Tokens Earned</div>
              <div className="mt-1 font-mono-doors text-lg font-bold text-cyan-300">
                +{rep.tokensEarned}
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-col sm:flex-row gap-3">
            <button
              onClick={() => onRetryRun(hud.floorMode)}
              className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 py-3 font-hollow font-bold tracking-wider text-slate-950 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              TRY AGAIN
            </button>
            <button
              onClick={onReturnLobby}
              className="flex-1 rounded-xl border border-cyan-500/40 bg-slate-900 hover:bg-slate-800 py-3 text-sm font-semibold text-cyan-100 cursor-pointer"
            >
              Return to Lobby
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 5. ESCAPE VICTORY SCREEN
  // =========================================================================
  if (hud.phase === 'victory' && hud.victoryReport) {
    const vic = hud.victoryReport;
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-gradient-to-b from-amber-950/90 via-stone-950 to-black p-6">
        <div className="max-w-xl w-full rounded-3xl border border-amber-400/50 bg-stone-950/90 p-8 text-center shadow-[0_0_90px_rgba(245,158,11,0.3)]">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-amber-400/50 bg-amber-950/70">
            <Trophy className="w-8 h-8 text-amber-300" />
          </div>

          <h2 className="font-hollow text-3xl md:text-4xl font-extrabold tracking-widest text-amber-100">
            YOU ESCAPED!
          </h2>
          <p className="mt-2 text-sm text-amber-300/90">
            The Service Lift descends deep beneath the Inn toward The Deepworks...
          </p>

          <div className="mt-6 grid grid-cols-3 gap-3 rounded-2xl border border-amber-500/30 bg-black/50 p-4 text-xs">
            <div>
              <div className="text-stone-400">Doors Cleared</div>
              <div className="mt-1 font-mono-doors text-lg font-bold text-white">
                {String(vic.doorReached).padStart(4, '0')}
              </div>
            </div>
            <div>
              <div className="text-stone-400">Run Time</div>
              <div className="mt-1 font-mono-doors text-lg font-bold text-sky-300">
                {Math.floor(vic.timeSeconds / 60)}m {vic.timeSeconds % 60}s
              </div>
            </div>
            <div>
              <div className="text-stone-400 flex items-center justify-center gap-1">
                <Coins className="w-3.5 h-3.5 text-amber-400" /> Tokens
              </div>
              <div className="mt-1 font-mono-doors text-lg font-bold text-amber-300">
                +{vic.tokensEarned}
              </div>
            </div>
          </div>

          {vic.badgesUnlocked.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Award className="w-4 h-4 text-cyan-300" />
              {vic.badgesUnlocked.map((b) => (
                <span
                  key={b}
                  className="rounded-full border border-cyan-500/35 bg-cyan-950/50 px-2.5 py-0.5 text-xs text-cyan-200"
                >
                  {b}
                </span>
              ))}
            </div>
          )}

          <div className="mt-7 flex flex-col sm:flex-row gap-3">
            <button
              onClick={() => onRetryRun('mines_preview')}
              className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 py-3 font-hollow font-bold tracking-wider text-stone-950 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              DESCEND: THE DEEPWORKS
            </button>
            <button
              onClick={onReturnLobby}
              className="flex-1 flex items-center justify-center gap-2 rounded-xl border border-stone-700 bg-stone-900 hover:bg-stone-800 py-3 text-sm font-semibold text-stone-200 cursor-pointer"
            >
              <DoorOpen className="w-4 h-4" />
              Return to Lobby
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
