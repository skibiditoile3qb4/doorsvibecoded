import React, { useState } from 'react';
import { Crown, Globe, LogIn, LogOut, Plug, PlugZap, Plus, RefreshCw, Users, X } from 'lucide-react';
import { SERVER_URL_PLACEHOLDER } from '../config';
import { PartyView } from '../types/game';
import { ROLE_INFO } from '../game/Roles';

interface MultiplayerModalProps {
  party: PartyView;
  onClose: () => void;
  onConnect: (url: string) => void;
  onDisconnect: () => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onRefreshRooms: () => void;
}

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  party,
  onClose,
  onConnect,
  onDisconnect,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onRefreshRooms,
}) => {
  const [url, setUrl] = useState(party.serverUrl);
  const [code, setCode] = useState('');

  const online = party.netStatus === 'online';
  const connecting = party.netStatus === 'connecting';

  const statusColor = online
    ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]'
    : connecting
    ? 'bg-amber-400 animate-pulse'
    : party.netStatus === 'error'
    ? 'bg-rose-500'
    : 'bg-stone-600';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-cyan-500/35 bg-stone-950 p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-stone-800 pb-3">
          <div className="flex items-center gap-2.5">
            <Globe className="h-5 w-5 text-cyan-300" />
            <h3 className="font-hollow text-2xl text-cyan-100">Multiplayer Relay</h3>
          </div>
          <button onClick={onClose} className="cursor-pointer rounded-lg p-1.5 text-stone-400 hover:bg-stone-800 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Server connection */}
        <section className="rounded-xl border border-stone-800 bg-stone-900/60 p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-400">Server URL</span>
            <span className="flex items-center gap-2 text-xs text-stone-300">
              <span className={`inline-block h-2.5 w-2.5 rounded-full ${statusColor}`} />
              {online ? 'Connected' : connecting ? 'Connecting…' : party.netStatus === 'error' ? 'Error' : 'Offline'}
            </span>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={SERVER_URL_PLACEHOLDER}
              spellCheck={false}
              className="flex-1 rounded-lg border border-stone-700 bg-black/60 px-3 py-2 font-mono text-sm text-cyan-100 placeholder:text-stone-600 focus:border-cyan-400/60 focus:outline-none"
            />
            {online || connecting ? (
              <button
                onClick={onDisconnect}
                className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-rose-500/40 bg-rose-950/40 px-4 py-2 text-sm font-semibold text-rose-200 hover:bg-rose-900/50"
              >
                <Plug className="h-4 w-4" /> Disconnect
              </button>
            ) : (
              <button
                onClick={() => onConnect(url)}
                className="flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-bold text-stone-950 hover:bg-cyan-400"
              >
                <PlugZap className="h-4 w-4" /> Connect
              </button>
            )}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-stone-500">
            Paste the public URL of your Hollowmere server (wss:// for hosted servers, ws://localhost:8787 for local testing).
            Run it with <code className="text-stone-300">node server/server.mjs</code>. Solo play works without a server.
          </p>
          {party.netError && (
            <p className="mt-2 rounded-lg border border-rose-500/30 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">{party.netError}</p>
          )}
        </section>

        {/* Room */}
        <section className="mt-4 rounded-xl border border-stone-800 bg-stone-900/60 p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-stone-400">
            <Users className="h-4 w-4" /> Party Room
          </div>

          {party.roomCode ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-950/30 px-4 py-3">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-amber-300/80">Room code</div>
                  <div className="font-mono text-3xl font-bold tracking-[0.3em] text-amber-100">{party.roomCode}</div>
                  <div className="mt-0.5 text-[11px] text-stone-400">
                    Share this code with friends. {party.isHost ? 'You are the host.' : `Host: ${party.hostName ?? '…'}`}
                  </div>
                </div>
                <button
                  onClick={onLeaveRoom}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border border-stone-700 bg-stone-900 px-3 py-2 text-xs font-semibold text-stone-200 hover:bg-stone-800"
                >
                  <LogOut className="h-4 w-4" /> Leave room
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {party.members.map((m) => {
                  const role = ROLE_INFO[m.role];
                  return (
                    <div key={m.id} className="flex items-center gap-3 rounded-lg border border-stone-800 bg-black/40 px-3 py-2">
                      <span className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: m.color }} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-sm font-semibold text-stone-100">
                          <span className="truncate">{m.name}</span>
                          {m.isHost && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" />}
                          {m.isSelf && <span className="text-[10px] text-stone-500">(you)</span>}
                        </div>
                        <div className="text-[11px]" style={{ color: role.color }}>
                          {role.icon} {role.label} · {role.ability}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              {!party.isHost && (
                <p className="text-[11px] text-stone-400">Only the host can start the run. Waiting for them to press Start…</p>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  onClick={onCreateRoom}
                  disabled={!online}
                  className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-bold text-stone-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" /> Create room
                </button>
                <div className="flex flex-1 gap-2">
                  <input
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 4))}
                    placeholder="CODE"
                    maxLength={4}
                    disabled={!online}
                    className="w-full rounded-lg border border-stone-700 bg-black/60 px-3 py-2 text-center font-mono text-sm tracking-[0.3em] text-amber-100 placeholder:text-stone-600 focus:outline-none disabled:opacity-40"
                  />
                  <button
                    onClick={() => onJoinRoom(code)}
                    disabled={!online || code.length < 4}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/40 px-4 py-2 text-sm font-semibold text-amber-200 hover:bg-amber-900/50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <LogIn className="h-4 w-4" /> Join
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs text-stone-400">Public rooms</span>
                  <button
                    onClick={onRefreshRooms}
                    disabled={!online}
                    className="flex cursor-pointer items-center gap-1 text-xs text-cyan-300 hover:text-cyan-200 disabled:opacity-40"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Refresh
                  </button>
                </div>
                {party.rooms.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-stone-800 px-3 py-4 text-center text-xs text-stone-500">
                    {online ? 'No rooms yet. Create one and share the code!' : 'Connect to a server to see rooms.'}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {party.rooms.map((r) => (
                      <div key={r.code} className="flex items-center justify-between gap-3 rounded-lg border border-stone-800 bg-black/40 px-3 py-2">
                        <div className="min-w-0">
                          <div className="font-mono text-sm font-bold tracking-widest text-amber-100">{r.code}</div>
                          <div className="truncate text-[11px] text-stone-400">
                            Host {r.hostName} · {r.players}/{r.maxPlayers} players{r.running ? ' · run in progress' : ''}
                          </div>
                        </div>
                        <button
                          onClick={() => onJoinRoom(r.code)}
                          disabled={r.running || r.players >= r.maxPlayers}
                          className="cursor-pointer rounded-md border border-cyan-500/40 px-3 py-1 text-xs font-semibold text-cyan-200 hover:bg-cyan-950/50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {r.running ? 'In run' : r.players >= r.maxPlayers ? 'Full' : 'Join'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
