# HOLLOWMERE multiplayer relay

The game runs in the browser. This small Node server gives players rooms, join codes,
shared runs, and synced world state.

## Run locally

```bash
npm install            # installs the "ws" dependency
node server/server.mjs # listens on ws://localhost:8787 (set PORT to change it)
```

In the game: **Multiplayer → Server URL → `ws://localhost:8787` → Connect**.

## Host it

Any Node host works (Render, Railway, Fly.io, a VPS). Start command: `node server/server.mjs`.
Your game page must use the matching secure address, e.g. `wss://your-server.example.com`,
when the game itself is served over `https://`.

Health check: `GET /health`. Public room list: `GET /rooms`.

## What the server does

- Rooms with 4-letter codes, up to 8 players, host migration when the host leaves or dies.
- One shared seed per run, so every player generates the same floors, drawer loot, and puzzle codes.
- Authoritative shared world state: first claim wins for drawers, keys, clue books, switches, levers, and the shop.
- Relays player positions, chat, pings, emotes, role abilities, and item gifts.
- Relays monster state from the room host, who runs the monster AI. Damage is routed to the player it hits.
