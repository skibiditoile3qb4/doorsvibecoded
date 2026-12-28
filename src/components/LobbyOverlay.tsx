import React, { useState } from 'react';
import {
  Award,
  BookOpen,
  Coins,
  DoorOpen,
  Flame,
  Flashlight,
  Globe,
  HelpCircle,
  KeyRound,
  Play,
  Skull,
  Sparkles,
  Users,
  X,
  Zap,
  Crown,
} from 'lucide-react';
import { BESTIARY, ITEM_DEFINITIONS } from '../game/ItemDefinitions';
import { BASE_CONTROLS, ROLE_INFO, ROLE_ORDER } from '../game/Roles';
import { MultiplayerModal } from './MultiplayerModal';
import { FloorMode, ItemType, PartyView, PlayerRole, SaveProfile } from '../types/game';

interface LobbyOverlayProps {
  profile: SaveProfile;
  party: PartyView;
  selectedFloor: FloorMode;
  onSelectFloor: (floor: FloorMode) => void;
  onStartRun: (floor: FloorMode, gear: ItemType[]) => void;
  onSetIdentity: (name: string, role: PlayerRole) => void;
  onConnect: (url: string) => void;
  onDisconnect: () => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onRefreshRooms: () => void;
}

const FLOOR_OPTIONS: { mode: FloorMode; title: string; subtitle: string; range: string; accent: string }[] = [
  {
    mode: 'hotel',
    title: 'Hollowmere Inn — Ground Floor',
    subtitle: 'The full run: Gale chases, Inkbound corridors, the Courtyard, the Archive, and the Dynamo finale.',
    range: 'Doors 0000 – 0100',
    accent: 'border-amber-500/60 bg-amber-950/30',
  },
  {
    mode: 'library_practice',
    title: 'The Archive',
    subtitle: 'Jump to Door 50: slip past the Warden, collect clue books, crack the padlock.',
    range: 'Doors 0048 – 0051',
    accent: 'border-rose-500/50 bg-rose-950/25',
  },
  {
    mode: 'greenhouse_practice',
    title: 'The Conservatory',
    subtitle: 'Pitch-dark glasshouse with Thornbind traps, Gazers, and rising winds.',
    range: 'Doors 0088 – 0100',
    accent: 'border-emerald-500/50 bg-emerald-950/25',
  },
  {
    mode: 'door100_practice',
    title: 'The Dynamo Room',
    subtitle: 'Restore power from 10 circuit switches, then ride the Service Lift out.',
    range: 'Doors 0098 – 0100',
    accent: 'border-sky-500/50 bg-sky-950/25',
  },
  {
    mode: 'mines_preview',
    title: 'The Deepworks — Floor 2',
    subtitle: 'Underground minecart tunnels, bigger chases, and no power puzzle needed.',
    range: 'Doors 0100 – 0115',
    accent: 'border-purple-500/50 bg-purple-950/25',
  },
];

const PRE_RUN_ITEMS: ItemType[] = ['lighter', 'lockpick', 'vitamins', 'flashlight'];

const roleIcon = (type: ItemType) => {
  switch (type) {
    case 'lighter':
      return <Flame className="h-5 w-5 text-amber-400" />;
    case 'flashlight':
      return <Flashlight className="h-5 w-5 text-sky-300" />;
    case 'lockpick':
      return <KeyRound className="h-5 w-5 text-yellow-300" />;
    case 'vitamins':
      return <Zap className="h-5 w-5 text-emerald-400" />;
    default:
      return <Sparkles className="h-5 w-5" />;
  }
};

export const LobbyOverlay: React.FC<LobbyOverlayProps> = ({
  profile,
  party,
  selectedFloor,
  onSelectFloor,
  onStartRun,
  onSetIdentity,
  onConnect,
  onDisconnect,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onRefreshRooms,
}) => {
  const [selectedGear, setSelectedGear] = useState<ItemType[]>([]);
  const [showBestiary, setShowBestiary] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [showMultiplayer, setShowMultiplayer] = useState(false);
  const [name, setName] = useState(profile.name || '');

  const totalTokenCost = selectedGear.reduce((sum, item) => sum + (ITEM_DEFINITIONS[item].preRunCostKnobs || 0), 0);

  const toggleGear = (item: ItemType) => {
    const cost = ITEM_DEFINITIONS[item].preRunCostKnobs || 0;
    if (selectedGear.includes(item)) setSelectedGear((prev) => prev.filter((i) => i !== item));
    else if (totalTokenCost + cost <= profile.tokens) setSelectedGear((prev) => [...prev, item]);
  };

  const inParty = !!party.roomCode;
  const canStart = !inParty || party.isHost;
  const startLabel = inParty ? (party.isHost ? 'START PARTY RUN' : 'WAITING FOR HOST…') : 'ENTER ELEVATOR (SOLO)';
  const myRole = ROLE_INFO[party.role];

  return (
    <div className="absolute inset-0 z-20 flex flex-col justify-between overflow-y-auto bg-gradient-to-b from-black/75 via-black/45 to-black/90 p-5 md:p-8">
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-950/60 shadow-lg shadow-amber-950/50">
            <DoorOpen className="h-6 w-6 text-amber-300" />
          </div>
          <div>
            <h1 className="font-hollow text-3xl font-extrabold tracking-[0.2em] text-amber-100 drop-shadow md:text-5xl">HOLLOWMERE</h1>
            <p className="text-xs uppercase tracking-[0.28em] text-amber-400/80">Inn of Lost Guests • Co-op Horror</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Stat icon={<Coins className="h-4 w-4 text-amber-400" />} value={profile.tokens} label="Tokens" tone="amber" />
          <Stat icon={<DoorOpen className="h-4 w-4 text-stone-300" />} value={String(profile.bestDoor).padStart(4, '0')} label="Best" />
          <Stat icon={<Award className="h-4 w-4 text-cyan-400" />} value={profile.badges.length} label="Badges" />
          <Stat icon={<Skull className="h-4 w-4 text-rose-400" />} value={profile.deaths} label="Deaths" />
          <button
            onClick={() => setShowMultiplayer(true)}
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
              party.netStatus === 'online'
                ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-200'
                : 'border-cyan-500/40 bg-cyan-950/40 text-cyan-200 hover:bg-cyan-900/50'
            }`}
          >
            <Globe className="h-4 w-4" />
            {party.roomCode ? `Room ${party.roomCode}` : party.netStatus === 'online' ? 'Online' : 'Multiplayer'}
          </button>
          <button
            onClick={() => setShowBestiary(true)}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-600/70 bg-stone-900/90 px-3 py-2 text-xs font-medium text-stone-200 transition hover:border-amber-400/60 hover:text-amber-200"
          >
            <BookOpen className="h-4 w-4" /> Monsters
          </button>
          <button
            onClick={() => setShowControls(true)}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-600/70 bg-stone-900/90 px-3 py-2 text-xs font-medium text-stone-200 transition hover:border-amber-400/60 hover:text-amber-200"
          >
            <HelpCircle className="h-4 w-4" /> Controls
          </button>
        </div>
      </div>

      {/* Main grid */}
      <div className="mx-auto my-6 grid w-full max-w-6xl grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Floors */}
        <div className="rounded-2xl border border-stone-800/90 bg-stone-950/80 p-5 backdrop-blur-md lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-hollow text-lg tracking-wider text-amber-200">Choose Your Floor</h2>
            <span className="text-xs text-stone-400">Shared seed • identical rooms for everyone</span>
          </div>
          <div className="space-y-2.5">
            {FLOOR_OPTIONS.map((opt) => {
              const active = selectedFloor === opt.mode;
              return (
                <button
                  key={opt.mode}
                  onClick={() => onSelectFloor(opt.mode)}
                  className={`w-full cursor-pointer rounded-xl border p-3.5 text-left transition ${
                    active ? `${opt.accent} shadow-lg ring-1 ring-amber-400/60` : 'border-stone-800 bg-stone-900/55 hover:border-stone-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-stone-100">{opt.title}</span>
                    <span className="rounded border border-amber-500/25 bg-black/50 px-2 py-0.5 font-mono text-xs text-amber-300">{opt.range}</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-stone-400">{opt.subtitle}</p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          {/* Party & roles */}
          <div className="rounded-2xl border border-stone-800/90 bg-stone-950/80 p-5 backdrop-blur-md">
            <div className="mb-3 flex items-center gap-2">
              <Users className="h-4 w-4 text-amber-400" />
              <h2 className="font-hollow text-base tracking-wider text-amber-200">Your Role</h2>
            </div>

            <label className="mb-3 block">
              <span className="mb-1 block text-[11px] uppercase tracking-wider text-stone-500">Guest name</span>
              <input
                value={name}
                maxLength={16}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => onSetIdentity(name, party.role)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onSetIdentity(name, party.role);
                }}
                placeholder="Enter a name"
                className="w-full rounded-lg border border-stone-700 bg-black/50 px-3 py-2 text-sm text-stone-100 placeholder:text-stone-600 focus:border-amber-400/60 focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              {ROLE_ORDER.map((r) => {
                const info = ROLE_INFO[r];
                const picked = party.role === r;
                return (
                  <button
                    key={r}
                    onClick={() => onSetIdentity(name, r)}
                    className="cursor-pointer rounded-xl border p-2.5 text-left transition"
                    style={{
                      borderColor: picked ? info.color : 'rgb(41 37 36)',
                      background: picked ? `${info.color}1f` : 'rgba(12,10,9,0.6)',
                    }}
                  >
                    <div className="flex items-center gap-1.5 text-sm font-bold" style={{ color: info.color }}>
                      <span>{info.icon}</span> {info.label}
                    </div>
                    <div className="mt-0.5 text-[11px] font-semibold text-stone-200">{info.ability}</div>
                    <div className="mt-0.5 text-[10px] leading-snug text-stone-500">{info.abilityDesc}</div>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-stone-500">
              Your ability is on <span className="font-mono text-stone-300">R</span>. Everyone can ping (T), give items (G), emote (Y), and chat (Enter).
            </p>
          </div>

          {/* Party roster */}
          <div className="rounded-2xl border border-stone-800/90 bg-stone-950/80 p-5 backdrop-blur-md">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-hollow text-base tracking-wider text-amber-200">Party</h2>
              {inParty ? (
                <span className="font-mono text-xs text-amber-300">Room {party.roomCode}</span>
              ) : (
                <span className="text-xs text-stone-500">Solo</span>
              )}
            </div>
            {inParty ? (
              <div className="space-y-1.5">
                {party.members.map((m) => {
                  const info = ROLE_INFO[m.role];
                  return (
                    <div key={m.id} className="flex items-center gap-2.5 rounded-lg border border-stone-800 bg-black/35 px-3 py-2">
                      <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: m.color }} />
                      <span className="flex-1 truncate text-sm text-stone-100">
                        {m.name}
                        {m.isSelf && <span className="ml-1 text-[10px] text-stone-500">(you)</span>}
                      </span>
                      {m.isHost && <Crown className="h-3.5 w-3.5 text-amber-300" />}
                      <span className="text-[11px] font-semibold" style={{ color: info.color }}>
                        {info.icon} {info.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-stone-500">
                Playing solo. Open <span className="text-cyan-300">Multiplayer</span> to connect to a server and invite friends with a room code.
              </p>
            )}
            <div className="mt-3 rounded-lg border border-stone-800 bg-stone-900/50 px-3 py-2 text-[11px] text-stone-400">
              <span className="font-semibold" style={{ color: myRole.color }}>
                {myRole.icon} {myRole.label}:
              </span>{' '}
              {myRole.tagline}
            </div>
          </div>

          {/* Pre-run gear */}
          <div className="flex flex-1 flex-col justify-between rounded-2xl border border-stone-800/90 bg-stone-950/80 p-5 backdrop-blur-md">
            <div>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-hollow text-base tracking-wider text-amber-200">Pre-Run Supplies</h2>
                <span className="text-xs text-amber-300">
                  {totalTokenCost} / {profile.tokens} Tokens
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {PRE_RUN_ITEMS.map((item) => {
                  const def = ITEM_DEFINITIONS[item];
                  const cost = def.preRunCostKnobs || 0;
                  const picked = selectedGear.includes(item);
                  const affordable = picked || totalTokenCost + cost <= profile.tokens;
                  return (
                    <button
                      key={item}
                      onClick={() => toggleGear(item)}
                      disabled={!affordable}
                      className={`flex cursor-pointer flex-col justify-between rounded-xl border p-3 text-left transition ${
                        picked
                          ? 'border-amber-400 bg-amber-950/45'
                          : affordable
                          ? 'border-stone-800 bg-stone-900/65 hover:border-stone-600'
                          : 'cursor-not-allowed border-stone-900 bg-stone-950/40 opacity-45'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        {roleIcon(item)}
                        <span className="font-mono text-xs text-amber-300">{cost} Tokens</span>
                      </div>
                      <div className="mt-2">
                        <div className="text-sm font-semibold text-stone-100">{def.name}</div>
                        <div className="line-clamp-2 text-[11px] text-stone-400">{def.description}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              onClick={() => canStart && onStartRun(selectedFloor, selectedGear)}
              disabled={!canStart}
              className="mt-5 flex w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-amber-600 via-amber-500 to-yellow-600 py-3.5 font-hollow text-base font-bold tracking-[0.16em] text-stone-950 shadow-xl shadow-amber-950/50 transition hover:from-amber-500 hover:to-yellow-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-5 w-5 fill-current" />
              {startLabel}
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 text-xs text-stone-400">
        <div className="flex flex-wrap items-center gap-2">
          <span className="uppercase tracking-wider text-stone-500">Badges:</span>
          {profile.badges.length === 0 ? (
            <span className="italic text-stone-500">None yet. Open your first door to earn one!</span>
          ) : (
            profile.badges.map((b) => (
              <span key={b} className="rounded-full border border-cyan-500/35 bg-cyan-950/40 px-2.5 py-0.5 text-cyan-200">
                {b}
              </span>
            ))
          )}
        </div>
        <div>WASD move • Mouse look • E interact • R ability • T ping • G give • Y emote • Enter chat • Hold Tab roster</div>
      </div>

      {showMultiplayer && (
        <MultiplayerModal
          party={party}
          onClose={() => setShowMultiplayer(false)}
          onConnect={onConnect}
          onDisconnect={onDisconnect}
          onCreateRoom={onCreateRoom}
          onJoinRoom={onJoinRoom}
          onLeaveRoom={onLeaveRoom}
          onRefreshRooms={onRefreshRooms}
        />
      )}

      {showBestiary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <div className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-amber-500/30 bg-stone-950 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-stone-800 pb-3">
              <h3 className="font-hollow text-2xl text-amber-200">Monster Field Guide</h3>
              <button onClick={() => setShowBestiary(false)} className="cursor-pointer rounded-lg p-1.5 text-stone-400 hover:bg-stone-800 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {BESTIARY.map((e) => {
                const seen = profile.entitiesEncountered.includes(e.id);
                return (
                  <div key={e.id} className="rounded-xl border border-stone-800 bg-stone-900/70 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-stone-100">{e.name}</span>
                      <div className="flex items-center gap-1.5">
                        {seen && <span className="rounded border border-emerald-500/30 bg-emerald-950 px-1.5 py-0.5 text-[10px] text-emerald-300">Encountered</span>}
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                            e.threat === 'Boss'
                              ? 'border border-rose-500/30 bg-rose-950 text-rose-300'
                              : e.threat === 'Lethal'
                              ? 'border border-amber-500/30 bg-amber-950 text-amber-300'
                              : 'bg-stone-800 text-stone-300'
                          }`}
                        >
                          {e.threat}
                        </span>
                      </div>
                    </div>
                    <p className="mt-1.5 text-xs text-cyan-300/90">
                      <span className="text-stone-400">Warning:</span> {e.cue}
                    </p>
                    <p className="mt-1 text-xs text-stone-300">
                      <span className="text-stone-400">Survive:</span> {e.counterplay}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {showControls && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-amber-500/30 bg-stone-950 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-stone-800 pb-3">
              <h3 className="font-hollow text-xl text-amber-200">Controls</h3>
              <button onClick={() => setShowControls(false)} className="cursor-pointer rounded-lg p-1.5 text-stone-400 hover:bg-stone-800 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-2 text-sm text-stone-300">
              {[
                ['Move', 'W A S D / Arrows'],
                ['Look', 'Mouse (click to lock) or hold & drag · J / L'],
                ['Interact / hide / exit wardrobe', 'E or Left Click'],
                ['Use held light or item', 'F or Right Click'],
                ['Crouch (silent)', 'C or Ctrl'],
                ['Sprint', 'Shift'],
                ['Inventory slots', '1 – 6 or Scroll'],
                ['Role ability', 'R'],
                ['Warden heartbeat (when hiding)', 'Q / E on the beat'],
              ].map(([a, b]) => (
                <div key={a} className="flex justify-between gap-4 border-b border-stone-900 pb-1.5">
                  <span className="text-stone-400">{a}</span>
                  <span className="text-right font-mono text-amber-200">{b}</span>
                </div>
              ))}
              {BASE_CONTROLS.map((c) => (
                <div key={c.key} className="flex justify-between gap-4 border-b border-stone-900 pb-1.5">
                  <span className="text-stone-400">{c.action}</span>
                  <span className="font-mono text-cyan-200">{c.key}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const Stat: React.FC<{ icon: React.ReactNode; value: React.ReactNode; label: string; tone?: 'amber' }> = ({ icon, value, label, tone }) => (
  <div className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm ${tone === 'amber' ? 'border-amber-500/30' : 'border-stone-700/70'} bg-stone-950/85`}>
    {icon}
    <span className="font-semibold text-stone-100">{value}</span>
    <span className="text-xs text-stone-400">{label}</span>
  </div>
);

