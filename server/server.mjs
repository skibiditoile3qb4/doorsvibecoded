// =============================================================================
// HOLLOWMERE — multiplayer relay + run authority server
//
// Run locally:      node server/server.mjs            (PORT env, default 8787)
// Health check:     GET http://localhost:8787/health
// Room browser:     GET http://localhost:8787/rooms
// Game connects to: ws://localhost:8787   (or wss://your-domain for hosted)
//
// Responsibilities:
//  - Rooms with 4-letter join codes, host migration, late-disconnect cleanup
//  - Shared run seed so every player generates identical floors & loot
//  - Authoritative shared world state: doors, drawers, keys, clue books,
//    breaker puzzle, levers, shop stock, escape (first claim wins)
//  - Relays player transforms, chat, pings, emotes, abilities, gifts
//  - Relays monster state from the room HOST (the host runs the AI)
// =============================================================================

import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';

const PORT = Number(process.env.PORT) || 8787;
const MAX_PLAYERS = 8;
const MAX_CHAT = 160;
const ROLES = new Set(['runner', 'medic', 'locksmith', 'lookout']);
const COLORS = ['#f59e0b', '#38bdf8', '#f472b6', '#a3e635', '#c084fc', '#fb7185', '#2dd4bf', '#e879f9'];
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const OBJECT_ACTIONS = new Set(['drawer', 'key', 'book', 'paper', 'switch', 'lever', 'shop', 'unlock']);
const EMOTES = new Set(['wave', 'point', 'shrug', 'dance']);
const FLOORS = {
  hotel: { startDoor: 0, targetDoor: 100, requiresPower: true },
  library_practice: { startDoor: 48, targetDoor: 51, requiresPower: false },
  greenhouse_practice: { startDoor: 88, targetDoor: 100, requiresPower: true },
  door100_practice: { startDoor: 98, targetDoor: 100, requiresPower: true },
  mines_preview: { startDoor: 100, targetDoor: 115, requiresPower: false },
};

const clients = new Map(); // id -> client
const rooms = new Map(); // code -> room
let idCounter = 1;
let colorCounter = 0;

// MUST match src/game/Rng.ts subRng() exactly (used for breaker validation)
function subRng(seed, salt) {
  let s = ((seed ^ Math.imul(salt, 0x9e3779b1)) >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function breakerPattern(seed, stage) {
  const r = subRng(seed, 0x100 + stage);
  const out = [];
  for (let i = 0; i < 10; i++) out.push(r() < 0.5);
  return out;
}

function breakerMatches(run) {
  const target = breakerPattern(run.seed, run.breaker.stage);
  return run.breaker.player.every((v, i) => v === target[i]);
}

const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max) : '');
const num = (v, lo, hi, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
};

function send(ws, msg) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}
function sendTo(id, msg) {
  const c = clients.get(id);
  if (c) send(c.ws, msg);
}
function broadcastRoom(room, msg, exceptId = null) {
  for (const id of room.members) if (id !== exceptId) sendTo(id, msg);
}
function roomOf(client) {
  return client.roomCode ? rooms.get(client.roomCode) : null;
}
function summarize(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    running: !!room.run,
    floorMode: room.run ? room.run.floorMode : null,
    partyDoor: room.run ? room.run.partyRoom : null,
    members: [...room.members].map((id) => {
      const c = clients.get(id);
      return { id, name: c.name, color: c.color, role: c.role, alive: c.alive };
    }),
  };
}
function pushRoomState(room) {
  broadcastRoom(room, { type: 'room:state', room: summarize(room) });
}
function listRooms() {
  return [...rooms.values()].map((r) => ({
    code: r.code,
    hostName: clients.get(r.hostId)?.name ?? 'Unknown',
    players: r.members.size,
    maxPlayers: MAX_PLAYERS,
    running: !!r.run,
    floorMode: r.run ? r.run.floorMode : null,
  }));
}
function assignHost(room) {
  const alive = [...room.members].find((id) => clients.get(id)?.alive);
  room.hostId = alive ?? [...room.members][0] ?? null;
  if (room.hostId) broadcastRoom(room, { type: 'host:changed', hostId: room.hostId });
}
function checkWiped(room) {
  if (!room.run || room.members.size === 0) return;
  const anyAlive = [...room.members].some((id) => clients.get(id)?.alive);
  if (!anyAlive) {
    room.run = null;
    broadcastRoom(room, { type: 'run:ended', reason: 'wiped' });
  }
}
function leaveRoom(client, reason) {
  const room = roomOf(client);
  if (!room) return;
  room.members.delete(client.id);
  client.roomCode = null;
  client.alive = true;
  if (room.members.size === 0) {
    rooms.delete(room.code);
    return;
  }
  if (room.hostId === client.id) assignHost(room);
  broadcastRoom(room, { type: 'player:left', id: client.id, name: client.name, reason });
  checkWiped(room);
  pushRoomState(room);
}
function makeRoomCode() {
  for (let attempt = 0; attempt < 300; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    if (!rooms.has(code)) return code;
  }
  return null;
}
function createRun(floorMode) {
  const cfg = FLOORS[floorMode];
  return {
    dropped: new Set(),
    seed: Math.floor(Math.random() * 0xffffffff) >>> 0,
    floorMode,
    startDoor: cfg.startDoor,
    targetDoor: cfg.targetDoor,
    requiresPower: cfg.requiresPower,
    partyRoom: cfg.startDoor,
    used: new Set(),
    breaker: { stage: 1, player: Array(10).fill(false) },
    powered: false,
  };
}

function pickState(msg) {
  return {
    x: num(msg.x, -20000, 20000),
    y: num(msg.y, -10, 40, 1.65),
    z: num(msg.z, -20000, 20000),
    ry: num(msg.ry, -1000, 1000),
    rp: num(msg.rp, -2, 2),
    cr: !!msg.cr,
    sp: !!msg.sp,
    hd: !!msg.hd,
    lt: !!msg.lt,
    hp: num(msg.hp, 0, 100, 100),
    al: msg.al !== false,
    dr: Math.round(num(msg.dr, 0, 999)),
    held: clean(msg.held, 24),
    ho: clean(msg.ho, 24),
  };
}

function handleMessage(client, msg) {
  switch (msg.type) {
    case 'hello': {
      client.name = clean(msg.name, 16) || 'Guest';
      if (ROLES.has(msg.role)) client.role = msg.role;
      send(client.ws, { type: 'hello:ok', id: client.id, name: client.name });
      const room = roomOf(client);
      if (room) pushRoomState(room);
      return;
    }

    case 'rooms:list':
      send(client.ws, { type: 'rooms:list', rooms: listRooms() });
      return;

    case 'room:create': {
      if (roomOf(client)) return send(client.ws, { type: 'error', message: 'Leave your current room first.' });
      const code = makeRoomCode();
      if (!code) return send(client.ws, { type: 'error', message: 'Server is out of room codes.' });
      const room = { code, hostId: client.id, members: new Set([client.id]), run: null, createdAt: Date.now() };
      rooms.set(code, room);
      client.roomCode = code;
      client.alive = true;
      send(client.ws, { type: 'room:joined', code });
      pushRoomState(room);
      return;
    }

    case 'room:join': {
      const code = clean(msg.code, 8).toUpperCase();
      const room = rooms.get(code);
      if (!room) return send(client.ws, { type: 'error', message: `No room with code ${code}.` });
      if (roomOf(client)) return send(client.ws, { type: 'error', message: 'Leave your current room first.' });
      if (room.members.size >= MAX_PLAYERS) return send(client.ws, { type: 'error', message: 'That room is full.' });
      if (room.run) return send(client.ws, { type: 'error', message: 'A run is in progress. Join when the host starts the next one.' });
      room.members.add(client.id);
      client.roomCode = code;
      client.alive = true;
      send(client.ws, { type: 'room:joined', code });
      broadcastRoom(room, { type: 'player:joined', id: client.id, name: client.name }, client.id);
      pushRoomState(room);
      return;
    }

    case 'room:leave':
      leaveRoom(client, 'left');
      send(client.ws, { type: 'room:left' });
      return;

    case 'run:start': {
      const room = roomOf(client);
      if (!room) return send(client.ws, { type: 'error', message: 'Join a room first.' });
      if (room.hostId !== client.id) return send(client.ws, { type: 'error', message: 'Only the room host can start a run.' });
      if (room.run) return send(client.ws, { type: 'error', message: 'A run is already in progress.' });
      const floorMode = FLOORS[msg.floorMode] ? msg.floorMode : 'hotel';
      room.run = createRun(floorMode);
      for (const id of room.members) {
        const c = clients.get(id);
        if (c) c.alive = true;
      }
      broadcastRoom(room, {
        type: 'run:start',
        seed: room.run.seed,
        floorMode,
        startDoor: room.run.startDoor,
        targetDoor: room.run.targetDoor,
        requiresPower: room.run.requiresPower,
        hostId: room.hostId,
      });
      pushRoomState(room);
      return;
    }

    case 'state': {
      const room = roomOf(client);
      if (!room) return;
      const now = Date.now();
      if (now - (client.lastStateAt || 0) < 40) return; // ~25 Hz cap
      client.lastStateAt = now;
      const payload = pickState(msg);
      for (const id of room.members) if (id !== client.id) sendTo(id, { type: 'state', id: client.id, ...payload });
      return;
    }

    case 'world:req': {
      const room = roomOf(client);
      if (!room || !room.run) return send(client.ws, { type: 'world:reject', action: msg.action });
      const run = room.run;
      const action = clean(msg.action, 20);
      const roomIdx = Math.round(num(msg.roomIdx, 0, 999));
      const objId = clean(msg.objId, 64);
      const data = msg.data && typeof msg.data === 'object' ? msg.data : {};
      let accept = false;
      let outData = {};

      if (action === 'door') {
        if (roomIdx === run.partyRoom) {
          run.partyRoom += 1;
          accept = true;
          outData = { partyRoom: run.partyRoom };
        }
      } else if (action === 'escape') {
        if (run.powered || (!run.requiresPower && run.partyRoom >= run.targetDoor)) accept = true;
      } else if (action === 'breaker-toggle') {
        const idx = Number(data.index);
        if (!run.powered && Number.isInteger(idx) && idx >= 0 && idx < 10) {
          run.breaker.player[idx] = !run.breaker.player[idx];
          outData = { index: idx, value: run.breaker.player[idx] };
          accept = true;
        }
      } else if (action === 'breaker-stage') {
        const stage = Number(data.stage);
        if (stage === run.breaker.stage + 1 && stage <= 3 && breakerMatches(run)) {
          run.breaker.stage = stage;
          run.breaker.player = Array(10).fill(false);
          outData = { stage };
          accept = true;
        }
      } else if (action === 'breaker-power') {
        if (run.breaker.stage === 3 && breakerMatches(run) && !run.powered) {
          run.powered = true;
          accept = true;
        }
      } else if (action === 'subdoor') {
        // Doors open and close repeatedly; not a first-claim-wins object.
        accept = true;
        outData = { open: !!data.open };
      } else if (OBJECT_ACTIONS.has(action)) {
        const key = `${roomIdx}:${objId}`;
        if (!run.used.has(key)) {
          run.used.add(key);
          accept = true;
        }
      }

      if (!accept) return send(client.ws, { type: 'world:reject', action, roomIdx, objId });
      broadcastRoom(room, {
        type: 'world',
        action,
        roomIdx,
        objId,
        by: client.id,
        byName: client.name,
        data: outData,
        partyRoom: run.partyRoom,
        powered: run.powered,
      });
      if (action === 'escape') {
        room.run = null;
        pushRoomState(room);
      }
      return;
    }

    case 'entity:state': {
      const room = roomOf(client);
      if (!room || !room.run || room.hostId !== client.id) return;
      const list = Array.isArray(msg.list) ? msg.list.slice(0, 80) : [];
      const events = Array.isArray(msg.events) ? msg.events.slice(0, 16) : [];
      const hs = msg.hs && typeof msg.hs === 'object' ? msg.hs : {};
      broadcastRoom(room, { type: 'entity:state', list, events, hs }, client.id);
      return;
    }

    case 'entity:hit': {
      const room = roomOf(client);
      if (!room || !room.run || room.hostId !== client.id) return;
      const targetId = clean(msg.targetId, 24);
      if (!room.members.has(targetId)) return;
      sendTo(targetId, {
        type: 'entity:hit',
        amount: num(msg.amount, 0, 100),
        source: clean(msg.source, 24),
      });
      return;
    }

    case 'entity:eject': {
      const room = roomOf(client);
      if (!room || !room.run || room.hostId !== client.id) return;
      const targetId = clean(msg.targetId, 24);
      if (room.members.has(targetId)) sendTo(targetId, { type: 'entity:eject' });
      return;
    }

    case 'noise': {
      // Clients relay breaker flips / padlock rattles / pulled books to the host, whose
      // simulation is the only one that runs monster AI. Radius is clamped to keep it safe.
      const room = roomOf(client);
      if (!room || !room.run) return;
      broadcastRoom(
        room,
        {
          type: 'noise',
          x: num(msg.x, -20000, 20000),
          z: num(msg.z, -20000, 20000),
          radius: num(msg.radius, 1, 80, 20),
        },
        client.id
      );
      return;
    }

    case 'chat': {
      const room = roomOf(client);
      if (!room) return;
      const text = clean(msg.text, MAX_CHAT);
      if (!text) return;
      broadcastRoom(room, { type: 'chat', id: client.id, name: client.name, color: client.color, text, t: Date.now() });
      return;
    }

    case 'ping': {
      const room = roomOf(client);
      if (!room) return;
      broadcastRoom(room, {
        type: 'ping',
        from: client.id,
        name: client.name,
        color: client.color,
        x: num(msg.x, -20000, 20000),
        y: num(msg.y, -10, 40),
        z: num(msg.z, -20000, 20000),
      });
      return;
    }

    case 'emote': {
      const room = roomOf(client);
      if (!room || !EMOTES.has(msg.emote)) return;
      broadcastRoom(room, { type: 'emote', from: client.id, name: client.name, emote: msg.emote });
      return;
    }

    case 'ability': {
      const room = roomOf(client);
      if (!room) return;
      const kind = clean(msg.kind, 16);
      const targetId = clean(msg.targetId, 24);
      if (kind === 'heal' && !room.members.has(targetId)) return;
      broadcastRoom(room, {
        type: 'ability',
        kind,
        from: client.id,
        fromName: client.name,
        targetId,
        amount: kind === 'heal' ? 30 : 0,
      });
      return;
    }

    case 'drop:add': {
      const room = roomOf(client);
      if (!room || !room.run) return;
      const id = clean(msg.id, 48);
      const type = clean(msg.item?.type, 16);
      if (!id || !type || room.run.dropped.has(id)) return;
      room.run.dropped.add(id);
      broadcastRoom(room, {
        type: 'drop:add',
        id,
        door: Math.round(num(msg.door, 0, 999)),
        x: num(msg.x, -20000, 20000),
        y: num(msg.y, 0, 30, 1.65),
        z: num(msg.z, -20000, 20000),
        by: client.id,
        item: {
          type,
          charge: num(msg.item.charge, 0, 999, 1),
          maxCharge: num(msg.item.maxCharge, 0, 999, 1),
          keyDoorNumber: msg.item.keyDoorNumber ? Math.round(num(msg.item.keyDoorNumber, 0, 999)) : undefined,
        },
      }, client.id);
      return;
    }
    case 'drop:remove': {
      const room = roomOf(client);
      if (!room || !room.run) return;
      const id = clean(msg.id, 48);
      if (!id || !room.run.dropped.has(id)) return;
      room.run.dropped.delete(id);
      broadcastRoom(room, { type: 'drop:remove', id }, client.id);
      return;
    }

    case 'dead': {
      const room = roomOf(client);
      if (!room) return;
      client.alive = false;
      broadcastRoom(room, { type: 'player:died', id: client.id, name: client.name });
      if (room.hostId === client.id) assignHost(room);
      checkWiped(room);
      pushRoomState(room);
      return;
    }

    default:
      return;
  }
}

// ----------------------------------------------------------------------------
// HTTP (health, room list) + WebSocket
// ----------------------------------------------------------------------------
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };

const httpServer = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors);
    return res.end();
  }
  if (req.url === '/health') {
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, players: clients.size, rooms: rooms.size }));
  }
  if (req.url === '/rooms') {
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ rooms: listRooms() }));
  }
  res.writeHead(200, { ...cors, 'Content-Type': 'text/plain' });
  res.end('Hollowmere relay is running. Connect with a WebSocket.');
});

const wss = new WebSocketServer({ server: httpServer, maxPayload: 64 * 1024 });

wss.on('connection', (ws) => {
  const client = {
    id: `p${idCounter++}`,
    ws,
    name: 'Guest',
    color: COLORS[colorCounter++ % COLORS.length],
    role: 'runner',
    roomCode: null,
    alive: true,
    lastStateAt: 0,
    windowStart: Date.now(),
    windowCount: 0,
  };
  clients.set(client.id, client);
  send(ws, { type: 'welcome', id: client.id, color: client.color });

  ws.on('message', (raw) => {
    const now = Date.now();
    if (now - client.windowStart > 1000) {
      client.windowStart = now;
      client.windowCount = 0;
    }
    if (++client.windowCount > 240) return; // crude rate limit
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;
    try {
      handleMessage(client, msg);
    } catch (err) {
      console.error('handler error', err);
    }
  });

  ws.on('close', () => {
    leaveRoom(client, 'disconnected');
    clients.delete(client.id);
  });
  ws.on('error', () => {});
});

// Keep connections alive through hosting proxies (Render, Fly, Railway, etc.)
setInterval(() => {
  for (const ws of wss.clients) if (ws.readyState === WebSocket.OPEN) ws.ping();
}, 25000);

httpServer.listen(PORT, () => {
  console.log(`Hollowmere relay listening on http://localhost:${PORT}  (ws://localhost:${PORT})`);
});
