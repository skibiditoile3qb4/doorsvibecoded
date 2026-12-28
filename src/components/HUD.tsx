import React, { useEffect, useState } from 'react';
import {
  Battery,
  BookOpen,
  Coins,
  Cross,
  Crown,
  DoorOpen,
  EyeOff,
  Flame,
  Flashlight,
  Gift,
  Heart,
  Key,
  KeyRound,
  MapPin,
  MessageSquare,
  Pause,
  Plus,
  Radio,
  Send,
  Smile,
  Sparkles,
  Users,
  Volume2,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { BASE_CONTROLS, ROLE_INFO, ROLE_ORDER } from '../game/Roles';
import { HudSnapshot, ItemType, LibrarySymbol } from '../types/game';

interface HUDProps {
  hud: HudSnapshot;
  onSelectSlot: (idx: number) => void;
  onUseHeld: () => void;
  onPause: () => void;
  onHeartbeatInput: (key: 'Q' | 'E') => void;
  onAbility: () => void;
  onPing: () => void;
  onGive: () => void;
  onEmote: () => void;
  onOpenChat: () => void;
  onSendChat: (text: string) => void;
  onCloseChat: () => void;
}

const SYMBOL_GLYPHS: Record<LibrarySymbol, string> = {
  circle: '●',
  triangle: '▲',
  square: '■',
  diamond: '◆',
  star: '★',
};

const renderSlotIcon = (type: ItemType, activeLight: boolean) => {
  switch (type) {
    case 'key':
      return <Key className="h-5 w-5 text-amber-300" />;
    case 'lighter':
      return <Flame className={`h-5 w-5 ${activeLight ? 'animate-pulse text-orange-400' : 'text-amber-500'}`} />;
    case 'flashlight':
      return <Flashlight className={`h-5 w-5 ${activeLight ? 'text-sky-200' : 'text-stone-300'}`} />;
    case 'candle':
      return <Sparkles className={`h-5 w-5 ${activeLight ? 'text-yellow-200' : 'text-amber-200/70'}`} />;
    case 'lockpick':
      return <KeyRound className="h-5 w-5 text-yellow-300" />;
    case 'vitamins':
      return <Zap className="h-5 w-5 text-emerald-400" />;
    case 'bandage':
      return <Plus className="h-5 w-5 text-rose-400" />;
    case 'battery':
      return <Battery className="h-5 w-5 text-sky-400" />;
    case 'crucifix':
      return <Cross className="h-5 w-5 text-cyan-300" />;
  }
};

export const HUD: React.FC<HUDProps> = ({
  hud,
  onSelectSlot,
  onUseHeld,
  onPause,
  onHeartbeatInput,
  onAbility,
  onPing,
  onGive,
  onEmote,
  onOpenChat,
  onSendChat,
  onCloseChat,
}) => {
  const [showRoster, setShowRoster] = useState(false);
  const [chatDraft, setChatDraft] = useState('');

  // Hold Tab for the party roster & abilities
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Tab' && hud.phase === 'playing' && !hud.chatOpen) {
        e.preventDefault();
        setShowRoster(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Tab') setShowRoster(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [hud.phase, hud.chatOpen]);

  // ---------------------------------------------------------------------------
  // Elevator transition
  // ---------------------------------------------------------------------------
  if (hud.phase === 'elevator') {
    const pct = Math.round(hud.elevatorProgress * 100);
    return (
      <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/95 p-6 text-center">
        <div className="w-full max-w-md rounded-2xl border border-amber-500/35 bg-stone-950/90 p-8 shadow-2xl">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-amber-400/40 bg-amber-950/60">
            <DoorOpen className="h-7 w-7 animate-pulse text-amber-300" />
          </div>
          <h2 className="font-hollow text-2xl tracking-[0.18em] text-amber-100">ELEVATOR IN TRANSIT</h2>
          <p className="mt-2 text-sm text-amber-300/90">{hud.elevatorMessage}</p>
          <div className="mt-6 h-2.5 w-full overflow-hidden rounded-full bg-stone-800">
            <div className="h-full bg-gradient-to-r from-amber-600 to-yellow-400 transition-all duration-100" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {hud.party.members.map((m) => (
              <span key={m.id} className="rounded-full border border-stone-700 bg-stone-900 px-2.5 py-0.5 text-xs text-stone-300">
                {m.name}
              </span>
            ))}
          </div>
          <p className="mt-5 text-xs text-stone-500">
            Tip: Watch the lights, listen for whispers, and stick with your party. Hold Tab for everyone's abilities.
          </p>
        </div>
      </div>
    );
  }

  if (hud.phase !== 'playing') return null;

  const party = hud.party;
  const heldItem = hud.inventory[hud.selectedSlot];
  const collectedBooks = hud.libraryState.books.filter((b) => b.collected);
  const roleInfo = ROLE_INFO[hud.role];
  const abilityPct = party.abilityReady ? 100 : Math.max(0, 100 - (party.abilityCooldown / Math.max(1, ROLE_INFO[hud.role].cooldown)) * 100);

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {/* Cinematic overlays */}
      <div
        className="absolute inset-0"
        style={{ background: 'radial-gradient(ellipse at center, transparent 52%, rgba(0,0,0,0.42) 100%)' }}
      />
      <div
        className="animate-grain absolute -inset-[100px] opacity-[0.05] mix-blend-overlay"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`,
          backgroundSize: '256px 256px',
        }}
      />
      {hud.damageFlashTimer > 0 && <div className="absolute inset-0 bg-red-700/35" style={{ opacity: Math.min(1, hud.damageFlashTimer * 2) }} />}
      {hud.charmFlashTimer > 0 && <div className="absolute inset-0 animate-pulse border-[12px] border-cyan-300/80 bg-cyan-400/15" />}
      {hud.hp <= 30 && <div className="absolute inset-0" style={{ boxShadow: 'inset 0 0 110px rgba(185, 28, 28, 0.72)' }} />}
      {hud.chaseActive && <div className="absolute inset-0" style={{ boxShadow: 'inset 0 0 160px rgba(0, 0, 0, 0.85)' }} />}
      {hud.lightFlickerActive && <div className="absolute inset-0 bg-black/20" />}
      {hud.screechWarning && <div className="absolute inset-0" style={{ boxShadow: 'inset 0 0 130px rgba(0, 0, 0, 0.95)' }} />}

      {hud.isHiding && hud.hideStress > 0.1 && (
        <div
          className="animate-danger-pulse absolute inset-0 flex flex-col items-center justify-center"
          style={{ boxShadow: `inset 0 0 ${80 + hud.hideStress * 120}px rgba(220, 38, 38, ${0.45 + hud.hideStress * 0.45})` }}
        >
          <div className="font-hollow text-4xl font-black tracking-[0.22em] text-red-500 drop-shadow-[0_0_20px_rgba(239,68,68,0.9)] md:text-6xl">
            GET OUT
          </div>
        </div>
      )}

      {hud.haltWarning !== 'NONE' && (
        <div className="animate-halt-flash absolute inset-0 flex items-center justify-center bg-cyan-950/35">
          <div className="rounded-xl border-2 border-cyan-300/80 bg-black/75 px-8 py-4 text-center shadow-[0_0_50px_rgba(34,211,238,0.6)]">
            <div className="font-hollow text-4xl font-black tracking-[0.18em] text-cyan-200 md:text-5xl">
              {hud.haltWarning === 'turn' ? 'TURN AROUND' : 'RUN FORWARD'}
            </div>
          </div>
        </div>
      )}

      {hud.eyesWarning && (
        <div className="absolute inset-0 flex items-start justify-center pt-20" style={{ boxShadow: 'inset 0 0 100px rgba(139, 92, 246, 0.75)' }}>
          <div className="flex items-center gap-2 rounded-full border border-violet-400/60 bg-violet-950/85 px-4 py-1.5 text-sm font-semibold text-violet-100">
            <EyeOff className="h-4 w-4" /> LOOK AWAY FROM THE GAZERS!
          </div>
        </div>
      )}

      {/* Top row */}
      <div className="flex items-start justify-between gap-3 p-4 md:p-5">
        {/* Top-left: vitals, state, ability */}
        <div className="flex max-w-xs flex-col gap-2">
          <div className="rounded-xl border border-stone-700/70 bg-black/65 px-3.5 py-2.5 shadow-lg backdrop-blur-sm">
            <div className="flex items-center gap-2.5">
              <Heart className="h-4 w-4 shrink-0 fill-rose-500/40 text-rose-400" />
              <div className="h-2.5 w-36 overflow-hidden rounded-full bg-stone-800">
                <div
                  className={`h-full transition-all duration-150 ${hud.hp > 50 ? 'bg-emerald-400' : hud.hp > 25 ? 'bg-amber-400' : 'bg-rose-500'}`}
                  style={{ width: `${Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100))}%` }}
                />
              </div>
              <span className="font-mono text-xs font-bold text-stone-100">{hud.hp}</span>
            </div>
            <div className="mt-1.5 flex items-center gap-2.5">
              <Zap className="h-3.5 w-3.5 shrink-0 text-sky-400" />
              <div className="h-1.5 w-36 overflow-hidden rounded-full bg-stone-800">
                <div className="h-full bg-sky-400 transition-all duration-100" style={{ width: `${hud.stamina}%` }} />
              </div>
              <span className="text-[10px] text-stone-400">{hud.speedBoostTimer > 0 ? 'BOOST' : 'STM'}</span>
            </div>
            <div className="mt-2 flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1 font-semibold text-amber-300">
                <Coins className="h-3.5 w-3.5" /> {hud.gold} Gold
              </span>
              <span className="text-stone-500">|</span>
              <span className="text-stone-300">{hud.tokens} Tokens</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {hud.isCrouching && <Pill tone="cyan">SNEAKING (SILENT)</Pill>}
            {hud.isHiding && <Pill tone="amber">HIDING</Pill>}
            {hud.snarePinnedTimer > 0 && <Pill tone="rose">PINNED ({hud.snarePinnedTimer.toFixed(1)}s)</Pill>}
            {hud.heartbeatActive && <Pill tone="rose">HOLD YOUR BREATH: {hud.heartbeatPrompt ?? '…'}</Pill>}
            {party.senseActive && <Pill tone="violet">SENSE RADAR</Pill>}
          </div>

          {/* Role ability card */}
          <div
            className="rounded-xl border bg-black/70 px-3 py-2 shadow-lg backdrop-blur-sm"
            style={{ borderColor: `${roleInfo.color}66` }}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider" style={{ color: roleInfo.color }}>
                  {roleInfo.icon} {roleInfo.label}
                </div>
                <div className="text-xs font-semibold text-stone-100">{party.abilityName}</div>
              </div>
              <button
                onClick={onAbility}
                className="pointer-events-auto cursor-pointer rounded-md border px-2 py-1 font-mono text-[11px] font-bold"
                style={{
                  borderColor: party.abilityReady ? roleInfo.color : '#44403c',
                  color: party.abilityReady ? roleInfo.color : '#a8a29e',
                }}
              >
                {party.abilityReady ? '[R] READY' : `[R] ${party.abilityCooldown}s`}
              </button>
            </div>
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-stone-800">
              <div className="h-full transition-all" style={{ width: `${abilityPct}%`, background: roleInfo.color }} />
            </div>
          </div>

          {/* Party list */}
          <div className="w-72 rounded-xl border border-stone-800/80 bg-black/60 p-2.5 shadow-lg backdrop-blur-sm">
            <div className="mb-1.5 flex items-center justify-between text-[10px] uppercase tracking-wider text-stone-400">
              <span className="flex items-center gap-1.5">
                <Users className="h-3 w-3" /> Party ({party.members.length})
              </span>
              <span className="flex items-center gap-1">
                {party.netStatus === 'online' ? <Wifi className="h-3 w-3 text-emerald-400" /> : <WifiOff className="h-3 w-3 text-stone-500" />}
                {party.roomCode ? `Room ${party.roomCode}` : 'Solo'}
              </span>
            </div>
            <div className="space-y-1.5">
              {party.members.map((m) => {
                const info = ROLE_INFO[m.role];
                const hpPct = Math.max(0, Math.min(100, m.hp));
                return (
                  <div key={m.id} className={`rounded-lg border px-2 py-1.5 ${m.alive ? 'border-stone-800 bg-stone-950/70' : 'border-stone-900 bg-stone-950/40 opacity-50'}`}>
                    <div className="flex items-center gap-1.5">
                      <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: m.color }} />
                      <span className="truncate text-xs font-semibold text-stone-100">{m.name}</span>
                      {m.isHost && <Crown className="h-3 w-3 shrink-0 text-amber-300" />}
                      <span className="ml-auto shrink-0 text-[10px] font-semibold" style={{ color: info.color }}>
                        {info.icon} {info.label}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <div className="h-1 flex-1 overflow-hidden rounded-full bg-stone-800">
                        <div
                          className={`h-full ${hpPct > 50 ? 'bg-emerald-400' : hpPct > 25 ? 'bg-amber-400' : 'bg-rose-500'}`}
                          style={{ width: `${hpPct}%` }}
                        />
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-stone-400">
                        {m.alive ? `${m.hp} HP` : 'DOWN'}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[10px] text-stone-400">
                      <span className="truncate">{m.status}</span>
                      <span className="shrink-0 font-mono">
                        Dr {String(m.door).padStart(4, '0')}
                        {!m.isSelf && Number.isFinite(m.distance) && ` · ${Math.round(m.distance)}m`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            {party.nearestAlly && (
              <div className="mt-1.5 text-[10px] text-cyan-300/90">
                Nearest: {party.nearestAlly.name} ({party.nearestAlly.dist}m) · [G] give item
              </div>
            )}
          </div>

          {/* Archive objective */}
          {hud.currentDoor === 49 && (
            <div className="rounded-xl border border-amber-500/45 bg-stone-950/85 p-3 text-xs">
              <div className="mb-1 flex items-center justify-between font-semibold text-amber-200">
                <span className="flex items-center gap-1.5">
                  <BookOpen className="h-3.5 w-3.5" /> Archive Clues
                </span>
                <span>{collectedBooks.length} / 8 books</span>
              </div>
              {hud.libraryState.hasPaper ? (
                <div className="text-[11px] text-cyan-200">
                  Order: {hud.libraryState.orderSymbols.map((s) => SYMBOL_GLYPHS[s]).join(' → ')}
                </div>
              ) : (
                <div className="text-[11px] text-stone-400">Read the cipher sheet on the back desk.</div>
              )}
              {collectedBooks.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {collectedBooks.map((b) => (
                    <span key={b.id} className="rounded border border-amber-500/30 bg-amber-950/50 px-1.5 py-0.5 font-mono text-[11px] text-amber-200">
                      {SYMBOL_GLYPHS[b.symbol]}={b.digit}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Dynamo objective */}
          {hud.currentDoor === 99 && (
            <div className="rounded-xl border border-sky-500/45 bg-stone-950/85 p-3 text-xs">
              <div className="font-semibold text-sky-200">The Dynamo Room</div>
              {!hud.breakerState.powered ? (
                <div className="text-stone-300">
                  Circuit switches: {hud.breakerState.switchesCollected} / {hud.breakerState.switchesRequired}
                </div>
              ) : (
                <div className="animate-pulse font-bold text-rose-300">POWER ON! Take the Service Lift!</div>
              )}
            </div>
          )}
        </div>

        {/* Top-right: chamber, connection, pause */}
        <div className="flex items-start gap-2.5">
          <div className="flex flex-col items-end gap-2">
            <div className="rounded-xl border border-amber-500/45 bg-gradient-to-b from-amber-950/85 to-stone-950/90 px-4 py-2 text-right shadow-lg">
              <div className="text-[10px] uppercase tracking-[0.22em] text-amber-400/80">{hud.roomLabel}</div>
              <div className="font-hollow text-xl font-bold tracking-widest text-amber-200 md:text-2xl">
                DOOR {String(hud.currentDoor).padStart(4, '0')}
              </div>
              <div className="text-[10px] text-stone-400">Goal: {String(hud.targetDoor).padStart(4, '0')}</div>
            </div>
            <div className="rounded-lg border border-stone-700/70 bg-black/65 px-3 py-1 text-[11px] text-stone-300">
              {party.roomCode ? (
                <span>
                  <Radio className="mr-1 inline h-3 w-3 text-emerald-400" />
                  Party {party.roomCode} · {party.isHost ? 'you host the monsters' : `host ${party.hostName ?? ''}`}
                </span>
              ) : (
                <span className="text-stone-500">Solo run</span>
              )}
            </div>
          </div>
          <button
            onClick={onPause}
            className="pointer-events-auto cursor-pointer rounded-xl border border-stone-700/80 bg-black/70 p-2.5 text-stone-200 transition hover:border-amber-400/60 hover:text-amber-200"
            title="Pause / Settings [Esc]"
          >
            <Pause className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Feed (right) */}
      <div className="absolute right-4 top-44 w-64 space-y-1 md:right-5">
        {party.feed.map((line, i) => (
          <div
            key={line.id}
            className="rounded-md border border-stone-800/70 bg-black/55 px-2.5 py-1 text-[11px] shadow backdrop-blur-sm"
            style={{ color: line.color, opacity: 0.45 + (i / Math.max(1, party.feed.length)) * 0.55 }}
          >
            {line.text}
          </div>
        ))}
      </div>

      {/* Pings */}
      {party.pings.map((p) => (
        <div
          key={p.id}
          className="absolute -translate-x-1/2 -translate-y-full text-center"
          style={{ left: `${p.x}%`, top: `${p.y}%` }}
        >
          <div className="flex items-center gap-1 rounded-md border bg-black/70 px-2 py-0.5 text-[11px] font-semibold shadow-lg" style={{ borderColor: p.color, color: p.color }}>
            <MapPin className="h-3 w-3" />
            {p.label} {p.onScreen ? '' : '⟶'} {p.dist}m
          </div>
        </div>
      ))}

      {/* Radar (Lookout sense) */}
      {party.senseActive && (
        <div className="absolute bottom-40 right-5 h-36 w-36 rounded-full border border-violet-400/60 bg-black/70 shadow-[0_0_30px_rgba(167,139,250,0.35)]">
          <div className="absolute inset-0 rounded-full border border-violet-400/20" style={{ transform: 'scale(0.5)' }} />
          <div className="absolute left-1/2 top-1 -translate-x-1/2 text-[9px] font-bold text-violet-300">FWD</div>
          <div className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-300" />
          {party.radar.map((b, i) => (
            <div
              key={i}
              className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{
                left: `${50 + b.u * 46}%`,
                top: `${50 - b.v * 46}%`,
                background: b.color,
                boxShadow: `0 0 8px ${b.color}`,
              }}
            />
          ))}
        </div>
      )}

      {/* Crosshair / prompts / heartbeat */}
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        {hud.heartbeatActive && hud.heartbeatPrompt ? (
          <div className="flex flex-col items-center gap-3">
            <div className="flex h-28 w-28 items-center justify-center rounded-full border-4 border-rose-500 bg-black/80 shadow-[0_0_40px_rgba(244,63,94,0.65)]">
              <span className="font-hollow text-5xl font-black text-white">{hud.heartbeatPrompt}</span>
            </div>
            <div className="h-2 w-40 overflow-hidden rounded-full bg-stone-800">
              <div className="h-full bg-rose-400" style={{ width: `${Math.round(hud.heartbeatWindow * 100)}%` }} />
            </div>
            <div className="pointer-events-auto flex gap-3">
              <button onClick={() => onHeartbeatInput('Q')} className="cursor-pointer rounded-lg border border-stone-600 bg-stone-900 px-4 py-1.5 text-sm font-bold text-white">
                Press Q
              </button>
              <button onClick={() => onHeartbeatInput('E')} className="cursor-pointer rounded-lg border border-stone-600 bg-stone-900 px-4 py-1.5 text-sm font-bold text-white">
                Press E
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="h-2 w-2 rounded-full bg-white/85 shadow-[0_0_6px_rgba(255,255,255,0.9)] ring-2 ring-black/40" />
            {hud.interactPrompt && (
              <div className="mt-4 rounded-lg border border-amber-400/45 bg-black/80 px-3.5 py-1.5 text-xs font-semibold text-amber-100 shadow-lg md:text-sm">
                {hud.interactPrompt}
              </div>
            )}
          </>
        )}
      </div>

      {/* Roster overlay (hold Tab) */}
      {showRoster && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/55 p-6">
          <div className="w-full max-w-3xl rounded-2xl border border-amber-500/35 bg-stone-950/95 p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-stone-800 pb-2">
              <h3 className="font-hollow text-xl text-amber-100">Party Roster & Abilities</h3>
              <span className="text-[11px] text-stone-500">Release Tab to close</span>
            </div>
            <div className="space-y-2">
              {party.members.map((m) => {
                const info = ROLE_INFO[m.role];
                return (
                  <div key={m.id} className="grid grid-cols-12 items-center gap-2 rounded-lg border border-stone-800 bg-black/40 px-3 py-2">
                    <div className="col-span-3 flex items-center gap-2">
                      <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: m.color }} />
                      <span className="truncate text-sm font-semibold text-stone-100">{m.name}</span>
                      {m.isHost && <Crown className="h-3.5 w-3.5 text-amber-300" />}
                    </div>
                    <div className="col-span-3 text-xs font-semibold" style={{ color: info.color }}>
                      {info.icon} {info.label}
                      <div className="text-[10px] font-normal text-stone-400">{info.ability}</div>
                    </div>
                    <div className="col-span-3 text-[11px] text-stone-300">{m.status}</div>
                    <div className="col-span-3 text-right font-mono text-xs text-stone-400">
                      {m.alive ? `${m.hp} HP` : 'DOWN'} · Dr {String(m.door).padStart(4, '0')}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {ROLE_ORDER.map((r) => (
                <div key={r} className="rounded-lg border border-stone-800 bg-stone-900/60 p-2.5">
                  <div className="text-xs font-bold" style={{ color: ROLE_INFO[r].color }}>
                    {ROLE_INFO[r].icon} {ROLE_INFO[r].label}: {ROLE_INFO[r].ability}
                  </div>
                  <div className="mt-0.5 text-[11px] text-stone-400">{ROLE_INFO[r].abilityDesc}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-stone-800 pt-2 text-[11px] text-stone-400">
              {BASE_CONTROLS.map((c) => (
                <span key={c.key}>
                  <span className="font-mono text-cyan-200">{c.key}</span> {c.action}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Chat (bottom-left) */}
      <div className="pointer-events-auto absolute bottom-28 left-4 w-80 md:bottom-32">
        <div className="mb-1.5 space-y-0.5 rounded-lg bg-black/35 p-2">
          {party.chat.slice(-7).map((c) => (
            <div key={c.id} className="text-xs leading-snug text-stone-100 drop-shadow">
              <span className="font-semibold" style={{ color: c.color }}>
                {c.self ? 'You' : c.name}:
              </span>{' '}
              <span className="text-stone-200">{c.text}</span>
            </div>
          ))}
        </div>
        {hud.chatOpen ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (chatDraft.trim()) onSendChat(chatDraft);
              setChatDraft('');
              onCloseChat();
            }}
            className="flex items-center gap-2 rounded-lg border border-cyan-400/50 bg-black/85 px-2 py-1.5"
          >
            <input
              autoFocus
              value={chatDraft}
              maxLength={160}
              onChange={(e) => setChatDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setChatDraft('');
                  onCloseChat();
                }
              }}
              placeholder="Say something to your party… (Enter to send, Esc to cancel)"
              className="min-w-0 flex-1 bg-transparent text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none"
            />
            <button type="submit" className="cursor-pointer text-cyan-300 hover:text-cyan-200">
              <Send className="h-4 w-4" />
            </button>
          </form>
        ) : (
          <button onClick={onOpenChat} className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-700/70 bg-black/55 px-2.5 py-1 text-[11px] text-stone-300 hover:border-cyan-400/50">
            <MessageSquare className="h-3.5 w-3.5" /> Chat <span className="font-mono text-cyan-200">[Enter]</span>
          </button>
        )}
      </div>

      {/* Bottom: subtitles, hints, held item, hotbar, action bar */}
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-2.5 p-4">
        {hud.tutorialMessage && (
          <div className="max-w-lg rounded-xl border border-amber-400/45 bg-amber-950/85 px-4 py-2 text-center text-xs text-amber-100 shadow-lg md:text-sm">
            {hud.tutorialMessage}
          </div>
        )}
        {hud.beaconHint && (
          <div className="max-w-lg animate-guiding rounded-xl border border-cyan-400/45 bg-cyan-950/80 px-4 py-2 text-center text-xs text-cyan-100 md:text-sm">
            ✦ {hud.beaconHint}
          </div>
        )}
        {hud.subtitles && (
          <div className="flex items-center gap-2 rounded-lg border border-stone-700/80 bg-black/80 px-4 py-1.5 text-xs text-stone-100 shadow-lg md:text-sm">
            <Volume2 className="h-4 w-4 shrink-0 text-amber-300" />
            <span>{hud.subtitles}</span>
          </div>
        )}

        {heldItem && (
          <div className="flex items-center gap-2 rounded-full border border-stone-800 bg-black/65 px-3 py-1 text-xs text-stone-300">
            <span className="font-semibold text-amber-200">{heldItem.name}</span>
            <button onClick={onUseHeld} className="pointer-events-auto cursor-pointer rounded bg-stone-800 px-2 py-0.5 text-[10px] text-amber-300 hover:bg-stone-700">
              [F / Right-Click] Use
            </button>
          </div>
        )}

        <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-stone-700/80 bg-stone-950/85 p-2 shadow-2xl backdrop-blur-md">
          {hud.inventory.map((slot, idx) => {
            const selected = idx === hud.selectedSlot;
            return (
              <button
                key={idx}
                onClick={() => onSelectSlot(idx)}
                className={`relative flex h-14 w-14 cursor-pointer flex-col items-center justify-center rounded-xl border transition ${
                  selected ? 'border-amber-400 bg-amber-950/50 ring-2 ring-amber-400/40' : 'border-stone-800 bg-stone-900/80 hover:border-stone-600'
                }`}
              >
                <span className="absolute left-1.5 top-1 font-mono text-[10px] text-stone-500">{idx + 1}</span>
                {slot ? (
                  <>
                    {renderSlotIcon(slot.type, selected && hud.activeLightOn)}
                    {slot.maxCharge > 5 ? (
                      <div className="mt-1 h-1 w-9 overflow-hidden rounded-full bg-stone-800">
                        <div className="h-full bg-amber-400" style={{ width: `${Math.round((slot.charge / slot.maxCharge) * 100)}%` }} />
                      </div>
                    ) : slot.charge > 1 ? (
                      <span className="mt-0.5 text-[10px] font-bold text-stone-200">x{slot.charge}</span>
                    ) : slot.keyDoorNumber ? (
                      <span className="mt-0.5 font-mono text-[9px] text-amber-200">{String(slot.keyDoorNumber).padStart(4, '0')}</span>
                    ) : null}
                  </>
                ) : (
                  <span className="text-[10px] text-stone-700">—</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Social action bar */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 text-[11px]">
          <ActionButton onClick={onPing} icon={<MapPin className="h-3.5 w-3.5" />} label="Ping" keyHint="T" />
          <ActionButton onClick={onGive} icon={<Gift className="h-3.5 w-3.5" />} label="Give" keyHint="G" />
          <ActionButton onClick={onEmote} icon={<Smile className="h-3.5 w-3.5" />} label="Emote" keyHint="Y" />
          <ActionButton onClick={onOpenChat} icon={<MessageSquare className="h-3.5 w-3.5" />} label="Chat" keyHint="Enter" />
          <ActionButton onClick={onAbility} icon={<Plus className="h-3.5 w-3.5" />} label={roleInfo.ability} keyHint="R" tone={roleInfo.color} />
          <span className="flex items-center gap-1 text-stone-500">
            <Users className="h-3.5 w-3.5" /> Hold Tab
          </span>
        </div>
      </div>
    </div>
  );
};

const Pill: React.FC<{ tone: 'cyan' | 'amber' | 'rose' | 'violet'; children: React.ReactNode }> = ({ tone, children }) => {
  const cls =
    tone === 'cyan'
      ? 'border-cyan-400/40 bg-cyan-950/75 text-cyan-200'
      : tone === 'amber'
      ? 'border-amber-400/40 bg-amber-950/75 text-amber-200'
      : tone === 'violet'
      ? 'border-violet-400/50 bg-violet-950/75 text-violet-200'
      : 'border-rose-400/60 bg-rose-950/85 text-rose-200';
  return <span className={`rounded-md border px-2.5 py-0.5 text-[11px] font-semibold ${cls}`}>{children}</span>;
};

const ActionButton: React.FC<{
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  keyHint: string;
  tone?: string;
}> = ({ onClick, icon, label, keyHint, tone }) => (
  <button
    onClick={onClick}
    className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-700/70 bg-black/60 px-2.5 py-1.5 text-stone-200 transition hover:border-amber-400/50"
    style={tone ? { color: tone } : undefined}
  >
    {icon}
    {label}
    <span className="rounded bg-stone-800 px-1 font-mono text-[9px] text-stone-400">{keyHint}</span>
  </button>
);
