// Deterministic random numbers. Every player in a run receives the same seed from the
// server, so they all generate identical rooms, drawer loot, and puzzle codes.

let roomState = 1;

/** Seeds the shared room/loot stream. Call once at run start (before building rooms). */
export function seedRoomRng(seed: number): void {
  roomState = seed >>> 0 || 1;
}

/** Next value from the shared room/loot stream (mulberry32). */
export function rnd(): number {
  roomState = (roomState + 0x6d2b79f5) | 0;
  let t = roomState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Independent stream derived from the seed + a salt. MUST match server/server.mjs subRng(). */
export function subRng(seed: number, salt: number): () => number {
  let s = ((seed ^ Math.imul(salt, 0x9e3779b1)) >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Correct breaker switch pattern for a given stage (shared by every client and the server). */
export function breakerPatternFor(seed: number, stage: number): boolean[] {
  const r = subRng(seed, 0x100 + stage);
  return Array.from({ length: 10 }, () => r() < 0.5);
}
