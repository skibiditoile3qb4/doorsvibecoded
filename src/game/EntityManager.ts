import * as THREE from 'three';
import { SoundEngine } from '../audio/SoundEngine';
import { EntityId } from '../types/game';
import { BuiltRoom, RoomBuilder3D } from './RoomBuilder3D';

// =============================================================================
// HOLLOWMERE monsters.
//
// Multiplayer model:
//  - The room HOST runs simulate() (movement, targeting, damage decisions).
//  - Everyone else calls applySnapshot() with the host's broadcast.
//  - Everyone runs perceive() locally: sounds, warnings, and mesh animation.
// =============================================================================

export interface TargetInfo {
  id: string;
  pos: THREE.Vector3;
  yaw: number;
  pitch: number;
  hiding: boolean;
  crouching: boolean;
  sprinting: boolean;
  hasCharm: boolean;
  alive: boolean;
}

export interface SimCallbacks {
  getTargets: () => TargetInfo[];
  damage: (targetId: string, amount: number, source: EntityId) => void;
  eject: (targetId: string) => void;
  forceOpen: (roomIdx: number) => void;
  encountered: (id: EntityId) => void;
}

export type EntityKind = 'gale' | 'tollwraith' | 'whisperling' | 'gazers' | 'inkbound' | 'warden' | 'stillwalker';

export interface EntitySnap {
  id: string;
  kind: EntityKind;
  x: number;
  y: number;
  z: number;
  ry: number;
  ph: string;
  f: string | null; // focus target id
  r: number; // room index
}

export interface EntityEvent {
  t: 'flicker' | 'shatter' | 'heartbeat';
  r?: number;
  target?: string;
}

export interface EntityBlip {
  x: number;
  z: number;
  kind: EntityKind;
}

export interface PerceiveWarn {
  eyes: boolean;
  screech: boolean;
  halt: 'NONE' | 'turn' | 'run';
  chase: boolean;
}

interface Ent {
  id: string;
  kind: EntityKind;
  pos: THREE.Vector3;
  target: THREE.Vector3; // replica interpolation target
  ry: number;
  ph: string;
  focus: string | null;
  r: number;
  mesh: THREE.Object3D | null;
  t: number; // generic timer
  n: number; // generic counter
  dir: number; // +1 forward / -1 back (rush)
  start: THREE.Vector3;
  end: THREE.Vector3;
  flag: boolean;
  acc: number;
  dirVec: THREE.Vector3; // room direction (stillwalker)
  wps: THREE.Vector3[];
  wi: number;
  snd: number; // local sound cooldown
}

let entIdCounter = 1;

export class EntityManager {
  private scene: THREE.Scene;
  private builder: RoomBuilder3D;
  private sound: SoundEngine;
  private cb: SimCallbacks | null = null;

  private ents = new Map<string, Ent>();
  private events: EntityEvent[] = [];
  private knownIds = new Set<string>();

  // host-only state
  private hideTimers: Record<string, number> = {};
  private gazeAcc: Record<string, number> = {};
  private heartCd: Record<string, number> = {};
  private screechCd = 8;
  private roomDark = false;
  private frenzy = false;

  // shared state (host computes, replicas receive)
  public hideStress: Record<string, number> = {};

  public warn: PerceiveWarn = { eyes: false, screech: false, halt: 'NONE', chase: false };

  constructor(scene: THREE.Scene, builder: RoomBuilder3D, sound: SoundEngine) {
    this.scene = scene;
    this.builder = builder;
    this.sound = sound;
  }

  public setCallbacks(cb: SimCallbacks): void {
    this.cb = cb;
  }

  public reset(): void {
    for (const e of this.ents.values()) this.removeMesh(e);
    this.ents.clear();
    this.events = [];
    this.knownIds.clear();
    this.hideTimers = {};
    this.gazeAcc = {};
    this.heartCd = {};
    this.hideStress = {};
    this.screechCd = 8;
    this.roomDark = false;
    this.frenzy = false;
    this.warn = { eyes: false, screech: false, halt: 'NONE', chase: false };
  }

  private removeMesh(e: Ent): void {
    if (e.mesh) {
      this.scene.remove(e.mesh);
      e.mesh = null;
    }
  }

  private hasKind(kind: EntityKind): boolean {
    for (const e of this.ents.values()) if (e.kind === kind) return true;
    return false;
  }

  private removeKind(kind: EntityKind): void {
    for (const e of [...this.ents.values()]) if (e.kind === kind) this.removeEnt(e.id);
  }

  private removeEnt(id: string): void {
    const e = this.ents.get(id);
    if (!e) return;
    this.removeMesh(e);
    this.ents.delete(id);
    this.knownIds.delete(id);
  }

  private spawn(kind: EntityKind, pos: THREE.Vector3, roomIdx: number): Ent {
    const e: Ent = {
      id: `${kind}-${entIdCounter++}`,
      kind,
      pos: pos.clone(),
      target: pos.clone(),
      ry: 0,
      ph: 'idle',
      focus: null,
      r: roomIdx,
      mesh: null,
      t: 0,
      n: 0,
      dir: 1,
      start: pos.clone(),
      end: pos.clone(),
      flag: false,
      acc: 0,
      dirVec: new THREE.Vector3(0, 0, -1),
      wps: [],
      wi: 0,
      snd: 0,
    };
    this.ents.set(e.id, e);
    return e;
  }

  /** Host only. Called when the party's active room changes. */
  public onEnterRoom(room: BuiltRoom, prevRoom: BuiltRoom | null): void {
    const bp = room.blueprint;
    const toWorld = (lx: number, ly: number, lz: number) =>
      new THREE.Vector3(lx, ly, lz).applyAxisAngle(new THREE.Vector3(0, 1, 0), bp.worldYaw).add(bp.worldOrigin);

    this.roomDark = bp.isDark;
    this.removeKind('gazers');
    this.removeKind('stillwalker');
    this.removeKind('whisperling');
    this.screechCd = bp.isDark ? 6 + Math.random() * 6 : 12;

    if (!bp.isSeekChase) this.removeKind('inkbound');
    if (bp.template !== 'library_boss' && bp.template !== 'door100_electrical') this.removeKind('warden');

    if (bp.isSeekChase) {
      this.cb?.encountered('inkbound');
      if (!this.hasKind('inkbound')) {
        const back = new THREE.Vector3(0, 0, 10.5).applyAxisAngle(new THREE.Vector3(0, 1, 0), bp.worldYaw);
        const e = this.spawn('inkbound', bp.worldOrigin.clone().add(back), bp.doorIndex);
        e.t = 1.1; // grace
        e.pos.y = 1.1;
      }
      return;
    }

    if (bp.template === 'library_boss') {
      this.spawnWarden(bp.doorIndex, [toWorld(0, 0, -10), toWorld(-7.2, 0, -10), toWorld(-7.2, 0, -22), toWorld(0, 0, -22), toWorld(7.2, 0, -22), toWorld(7.2, 0, -10)], 2);
      return;
    }
    if (bp.template === 'door100_electrical') {
      this.spawnWarden(bp.doorIndex, [toWorld(0, 0, -14), toWorld(-7.8, 0, -14), toWorld(-7.8, 0, -26), toWorld(0, 0, -26), toWorld(7.8, 0, -26), toWorld(7.8, 0, -6), toWorld(-7.8, 0, -6)], 3);
      return;
    }

    if (bp.template === 'reception' || bp.template === 'courtyard' || bp.template === 'tallow_shop') return;

    if (bp.isHaltRoom) {
      this.cb?.encountered('stillwalker');
      const sw = this.spawn('stillwalker', bp.worldOrigin.clone(), bp.doorIndex);
      sw.ph = 'turn';
      sw.t = 2.6;
      sw.dirVec = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), bp.worldYaw);
      sw.pos.y = 0.2;
      return;
    }

    const hasChaser = this.hasKind('gale') || this.hasKind('tollwraith');
    if (!hasChaser && bp.doorIndex >= 3) {
      const isGh = bp.template === 'greenhouse';
      const isMines = bp.template === 'mines_tunnel';
      const chaserChance = isGh ? 0.42 : isMines ? 0.34 : Math.min(0.26, 0.1 + bp.doorIndex * 0.002);
      const ambushChance = bp.doorIndex >= 14 ? (isMines ? 0.15 : isGh ? 0.12 : 0.065) : 0;
      const roll = Math.random();
      if (roll < ambushChance) {
        this.startChaser(room, prevRoom, true);
      } else if (roll < ambushChance + chaserChance) {
        this.startChaser(room, prevRoom, false);
      }
    }

    if (bp.doorIndex >= 7 && Math.random() < (bp.template === 'greenhouse' ? 0.28 : 0.16)) {
      this.cb?.encountered('gazers');
      const center = bp.turnDelta !== 0
        ? new THREE.Vector3(0, 1.8, -6.5)
        : new THREE.Vector3(0, 1.85, -bp.length * 0.52);
      center.applyAxisAngle(new THREE.Vector3(0, 1, 0), bp.worldYaw).add(bp.worldOrigin);
      this.spawn('gazers', center, bp.doorIndex);
    }
  }

  private startChaser(room: BuiltRoom, prevRoom: BuiltRoom | null, ambush: boolean): void {
    const bp = room.blueprint;
    const back = new THREE.Vector3(0, 1.7, 26).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      prevRoom ? prevRoom.blueprint.worldYaw : bp.worldYaw
    );
    const start = bp.worldOrigin.clone().add(back);
    const end = bp.exitWorldPos.clone().add(new THREE.Vector3(0, 1.7, 0));
    const e = this.spawn(ambush ? 'tollwraith' : 'gale', start, bp.doorIndex);
    e.end.copy(end);
    e.start.copy(start);
    e.n = ambush ? 2 + Math.floor(Math.random() * 2) : 0;
    e.ph = 'flicker';
    e.t = bp.isDark ? 1.8 : 2.3;
    e.dir = 1;
    this.cb?.encountered(ambush ? 'tollwraith' : 'gale');
    if (!bp.isDark) this.events.push({ t: 'flicker', r: bp.doorIndex });
  }

  private spawnWarden(roomIdx: number, waypoints: THREE.Vector3[], startWp: number): void {
    this.cb?.encountered('warden');
    const e = this.spawn('warden', waypoints[startWp], roomIdx);
    e.wps = waypoints;
    e.wi = startWp;
    e.pos.y = 0;
    e.t = 0;
  }

  /** Host only. Speeds up the Warden after the power is restored. */
  public setFrenzy(on: boolean): void {
    this.frenzy = on;
  }

  /** Host only. Runs the monster AI for one frame. */
  public simulate(dt: number): void {
    if (!this.cb) return;
    const targets = this.cb.getTargets();
    const alive = targets.filter((t) => t.alive);

    // Hush: punishes staying hidden too long
    for (const tg of targets) {
      if (!tg.alive) continue;
      if (tg.hiding) {
        const grace = this.hasKind('warden') ? 9.5 : 6;
        this.hideTimers[tg.id] = (this.hideTimers[tg.id] ?? 0) + dt;
        const over = this.hideTimers[tg.id] - grace;
        if (over > 0) {
          this.hideStress[tg.id] = Math.min(1, over / 3.2);
          if (this.hideStress[tg.id] >= 1) {
            this.hideTimers[tg.id] = 0;
            this.hideStress[tg.id] = 0;
            this.cb.eject(tg.id);
            this.cb.damage(tg.id, 35, 'hush');
            this.cb.encountered('hush');
          }
        } else {
          this.hideStress[tg.id] = 0;
        }
      } else {
        this.hideTimers[tg.id] = Math.max(0, (this.hideTimers[tg.id] ?? 0) - dt * 2.5);
        this.hideStress[tg.id] = 0;
      }
    }

    // Whisperling spawns in dark rooms behind a random exposed player
    if (this.roomDark && alive.length > 0 && !this.hasKind('whisperling') && !this.hasKind('gale') && !this.hasKind('tollwraith')) {
      this.screechCd -= dt;
      if (this.screechCd <= 0) {
        this.screechCd = 12 + Math.random() * 10;
        const exposed = alive.filter((t) => !t.hiding);
        if (exposed.length > 0 && Math.random() < 0.75) {
          const tg = exposed[Math.floor(Math.random() * exposed.length)];
          const fwd = this.forwardOf(tg.yaw, 0);
          const pos = tg.pos.clone().addScaledVector(fwd, -2.1);
          pos.y = tg.pos.y - 0.15;
          const e = this.spawn('whisperling', pos, -1);
          e.focus = tg.id;
          e.t = 2.65;
          this.cb.encountered('whisperling');
        }
      }
    } else if (!this.roomDark) {
      this.screechCd = 8;
    }

    for (const e of [...this.ents.values()]) {
      switch (e.kind) {
        case 'gale':
        case 'tollwraith':
          this.simChaser(e, dt, targets);
          break;
        case 'whisperling':
          this.simWhisperling(e, dt, targets);
          break;
        case 'gazers':
          this.simGazers(e, dt, targets);
          break;
        case 'inkbound':
          this.simInkbound(e, dt, alive);
          break;
        case 'warden':
          this.simWarden(e, dt, targets);
          break;
        case 'stillwalker':
          this.simStillwalker(e, dt, alive);
          break;
      }
    }

    for (const id of Object.keys(this.heartCd)) {
      this.heartCd[id] = Math.max(0, this.heartCd[id] - dt);
    }
  }

  private forwardOf(yaw: number, pitch: number): THREE.Vector3 {
    return new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
  }

  private simChaser(e: Ent, dt: number, targets: TargetInfo[]): void {
    const speed = e.kind === 'tollwraith' ? 34 : 27;
    if (e.ph === 'flicker') {
      e.t -= dt;
      if (e.t <= 0) e.ph = 'approach';
      return;
    }
    if (e.ph === 'pause') {
      e.t -= dt;
      if (e.t <= 0) {
        e.dir *= -1;
        e.ph = 'approach';
      }
      return;
    }
    const goal = e.dir === 1 ? e.end : e.start;
    const to = goal.clone().sub(e.pos);
    const d = to.length();
    if (d < 0.8) {
      if (e.kind === 'tollwraith' && e.n > 0) {
        e.n--;
        e.ph = 'pause';
        e.t = 1.9 + Math.random() * 0.9;
      } else {
        this.removeEnt(e.id);
      }
      return;
    }
    to.normalize();
    e.pos.addScaledVector(to, speed * dt);
    e.ry = Math.atan2(to.x, to.z);

    for (const tg of targets) {
      if (!tg.alive) continue;
      const dist = e.pos.distanceTo(tg.pos);
      if (!e.flag && dist < 11) {
        e.flag = true;
        this.events.push({ t: 'shatter', r: e.r });
        this.cb?.forceOpen(e.r);
      }
      if (dist < 4.6 && !tg.hiding) {
        this.cb?.damage(tg.id, 100, e.kind);
        this.removeEnt(e.id);
        return;
      }
    }
  }

  private simWhisperling(e: Ent, dt: number, targets: TargetInfo[]): void {
    e.t -= dt;
    const f = targets.find((t) => t.id === e.focus);
    if (!f || !f.alive) {
      this.removeEnt(e.id);
      return;
    }
    const toE = e.pos.clone().sub(f.pos).normalize();
    if (this.forwardOf(f.yaw, f.pitch).dot(toE) > 0.72) {
      this.removeEnt(e.id); // looked at it: banished
      return;
    }
    if (e.t <= 0) {
      this.cb?.damage(f.id, 40, 'whisperling');
      this.removeEnt(e.id);
    }
  }

  private simGazers(e: Ent, dt: number, targets: TargetInfo[]): void {
    e.ry += dt * 0.9;
    e.pos.y = 1.85 + Math.sin(performance.now() * 0.003) * 0.14;
    for (const tg of targets) {
      if (!tg.alive) continue;
      const dist = e.pos.distanceTo(tg.pos);
      if (dist >= 14) {
        this.gazeAcc[tg.id] = Math.max(0, (this.gazeAcc[tg.id] ?? 0) - dt * 8);
        continue;
      }
      const toE = e.pos.clone().sub(tg.pos).normalize();
      const looking = !tg.hiding && this.forwardOf(tg.yaw, tg.pitch).dot(toE) > 0.56;
      if (looking) {
        this.gazeAcc[tg.id] = (this.gazeAcc[tg.id] ?? 0) + 36 * dt;
        if (this.gazeAcc[tg.id] >= 5) {
          this.gazeAcc[tg.id] -= 5;
          this.cb?.damage(tg.id, 5, 'gazers');
        }
      } else {
        this.gazeAcc[tg.id] = Math.max(0, (this.gazeAcc[tg.id] ?? 0) - dt * 8);
      }
    }
  }

  private simInkbound(e: Ent, dt: number, alive: TargetInfo[]): void {
    e.t -= dt;
    if (alive.length === 0) return;
    let best: TargetInfo | null = null;
    let bestD = Infinity;
    for (const tg of alive) {
      const d = Math.hypot(tg.pos.x - e.pos.x, tg.pos.z - e.pos.z);
      if (d < bestD) {
        bestD = d;
        best = tg;
      }
    }
    if (!best) return;
    e.focus = best.id;
    const dir = new THREE.Vector3(best.pos.x - e.pos.x, 0, best.pos.z - e.pos.z);
    if (dir.length() < 1.45) {
      this.cb?.damage(best.id, 100, 'inkbound');
      this.removeEnt(e.id);
      return;
    }
    if (e.t > 0) return;
    dir.normalize();
    e.pos.addScaledVector(dir, 8.45 * dt);
    e.pos.y = 1.1;
    e.ry = Math.atan2(dir.x, dir.z);
  }

  private simWarden(e: Ent, dt: number, targets: TargetInfo[]): void {
    const speed = this.frenzy ? 7.4 : 3.9;
    let best: TargetInfo | null = null;
    let bestD = Infinity;
    for (const tg of targets) {
      if (!tg.alive) continue;
      const d = Math.hypot(tg.pos.x - e.pos.x, tg.pos.z - e.pos.z);
      const hear = tg.hiding ? 0 : tg.crouching ? 1.9 : tg.sprinting ? 22 : 11.5;
      if ((this.frenzy || d < hear) && d < bestD) {
        bestD = d;
        best = tg;
      }
    }
    if (best) {
      e.focus = best.id;
      e.t = 3.2;
    } else if (e.t > 0) {
      e.t -= dt;
      if (e.t <= 0) e.focus = null;
    }

    const focusT = e.focus ? targets.find((t) => t.id === e.focus && t.alive) : undefined;
    if (e.focus && !focusT) e.focus = null;

    let goal: THREE.Vector3;
    if (focusT) goal = focusT.pos;
    else goal = e.wps[e.wi];

    const mv = new THREE.Vector3(goal.x - e.pos.x, 0, goal.z - e.pos.z);
    const d = mv.length();
    if (!focusT && d < 0.65) {
      e.wi = (e.wi + 1) % e.wps.length;
    } else if (focusT && d < 1.2) {
      // stand near the target
    } else if (d > 0.01) {
      mv.normalize();
      e.pos.addScaledVector(mv, speed * (focusT ? 1.38 : 1) * dt);
      e.ry = Math.atan2(mv.x, mv.z);
    }
    e.pos.y = 0;

    if (focusT) {
      const dy = Math.abs(focusT.pos.y - 1.6);
      const dist = Math.hypot(focusT.pos.x - e.pos.x, focusT.pos.z - e.pos.z);
      if (focusT.hiding) {
        if (dist < 4.5 && (this.heartCd[focusT.id] ?? 0) <= 0) {
          this.heartCd[focusT.id] = 8;
          this.events.push({ t: 'heartbeat', target: focusT.id });
        }
      } else if (dist < 1.55 && dy < 1.8) {
        this.cb?.damage(focusT.id, 100, 'warden');
      }
    }
  }

  private simStillwalker(e: Ent, dt: number, alive: TargetInfo[]): void {
    e.t -= dt;
    if (e.t <= 0) {
      e.n++;
      if (e.n >= 6) {
        this.removeEnt(e.id);
        return;
      }
      e.ph = e.ph === 'turn' ? 'run' : 'turn';
      e.t = 2.4 + Math.random() * 1.1;
    }
    if (alive.length === 0) return;
    let best = alive[0];
    let bestD = Infinity;
    for (const tg of alive) {
      const d = tg.pos.distanceTo(e.pos);
      if (d < bestD) {
        bestD = d;
        best = tg;
      }
    }
    e.focus = best.id;
    const sign = e.ph === 'turn' ? 1 : -1;
    const goal = best.pos.clone().addScaledVector(e.dirVec, sign * 6.5);
    goal.y = 0.2;
    e.pos.lerp(goal, 1 - Math.exp(-dt * 6));
    e.ry = Math.atan2(best.pos.x - e.pos.x, best.pos.z - e.pos.z);

    const facing = this.forwardOf(best.yaw, 0).dot(e.dirVec);
    const wrong = e.ph === 'turn' ? facing > 0.6 : facing < -0.6;
    if (wrong && e.t < 1.4 && !best.hiding) {
      e.acc += 18 * dt;
      if (e.acc >= 6) {
        e.acc -= 6;
        this.cb?.damage(best.id, 6, 'stillwalker');
      }
    }
  }

  /** Host: entities as a snapshot to broadcast. */
  public snapshot(): EntitySnap[] {
    return [...this.ents.values()].map((e) => ({
      id: e.id,
      kind: e.kind,
      x: round2(e.pos.x),
      y: round2(e.pos.y),
      z: round2(e.pos.z),
      ry: round2(e.ry),
      ph: e.ph,
      f: e.focus,
      r: e.r,
    }));
  }

  /** Replica: apply the host's snapshot. */
  public applySnapshot(list: EntitySnap[], hs: Record<string, number>): void {
    const seen = new Set<string>();
    for (const s of list) {
      seen.add(s.id);
      let e = this.ents.get(s.id);
      if (!e) {
        e = this.spawn(s.kind, new THREE.Vector3(s.x, s.y, s.z), s.r);
        e.id = s.id;
        this.ents.delete(`${s.kind}-${entIdCounter - 1}`);
        this.ents.set(s.id, e);
        e.pos.set(s.x, s.y, s.z);
      }
      e.kind = s.kind;
      e.target.set(s.x, s.y, s.z);
      e.ry = s.ry;
      e.ph = s.ph;
      e.focus = s.f;
      e.r = s.r;
    }
    for (const id of [...this.ents.keys()]) if (!seen.has(id)) this.removeEnt(id);
    this.hideStress = { ...hs };
  }

  public drainEvents(): EntityEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  public list(): EntityBlip[] {
    return [...this.ents.values()].map((e) => ({ x: e.pos.x, z: e.pos.z, kind: e.kind }));
  }

  /** Every client: keep meshes synced with entity state. */
  public update(dt: number, isHost: boolean): void {
    const now = performance.now();
    for (const e of this.ents.values()) {
      if (!isHost) {
        e.pos.lerp(e.target, 1 - Math.exp(-dt * 12));
      }
      if (!e.mesh) {
        e.mesh = this.makeMesh(e.kind);
        this.scene.add(e.mesh);
      }
      e.mesh.position.copy(e.pos);
      if (e.kind === 'gazers') {
        e.mesh.position.y = e.pos.y;
        e.mesh.rotation.y = e.ry;
      } else if (e.kind === 'gale' || e.kind === 'tollwraith' || e.kind === 'warden' || e.kind === 'inkbound' || e.kind === 'stillwalker' || e.kind === 'whisperling') {
        e.mesh.rotation.y = e.ry;
      }
      if (e.kind === 'warden') e.mesh.position.y = Math.abs(Math.sin(now * 0.008)) * 0.16;
    }
  }

  private makeMesh(kind: EntityKind): THREE.Group {
    switch (kind) {
      case 'gale':
        return this.builder.createRushMesh();
      case 'tollwraith':
        return this.builder.createAmbushMesh();
      case 'whisperling':
        return this.builder.createScreechMesh();
      case 'gazers':
        return this.builder.createEyesMesh();
      case 'inkbound':
        return this.builder.createSeekMesh();
      case 'warden':
        return this.builder.createFigureMesh();
      case 'stillwalker':
        return this.builder.createHaltMesh();
    }
  }

  /** Every client: sounds and warnings from the local player's point of view. */
  public perceive(dt: number, local: { id: string; pos: THREE.Vector3; forward: THREE.Vector3; hiding: boolean }): PerceiveWarn {
    const w = this.warn;
    w.eyes = false;
    w.screech = false;
    w.halt = 'NONE';
    w.chase = false;

    for (const e of this.ents.values()) {
      const d = e.pos.distanceTo(local.pos);
      e.snd -= dt;

      if (!this.knownIds.has(e.id)) {
        this.knownIds.add(e.id);
        this.playSpawnSound(e.kind, d);
      }

      switch (e.kind) {
        case 'gazers': {
          if (d < 14 && !local.hiding) {
            const toE = e.pos.clone().sub(local.pos).normalize();
            if (local.forward.dot(toE) > 0.56) w.eyes = true;
          }
          if (d < 16 && e.snd <= 0) {
            const looking = w.eyes;
            e.snd = looking ? 0.25 : 0.75;
            this.sound.playEyesChime(looking);
          }
          break;
        }
        case 'whisperling':
          if (d < 8) w.screech = true;
          break;
        case 'stillwalker':
          if (e.focus === local.id) w.halt = e.ph === 'turn' ? 'turn' : 'run';
          break;
        case 'inkbound':
          if (d < 25) {
            w.chase = true;
            if (e.snd <= 0) {
              e.snd = 0.36;
              this.sound.playSeekBeat();
            }
          }
          break;
        case 'warden':
          if (d < 30 && e.snd <= 0) {
            e.snd = 0.55;
            this.sound.playFigureStep(d);
          }
          break;
        case 'gale':
        case 'tollwraith':
          if (d < 45 && e.snd <= 0) {
            e.snd = 0.14;
            const factor = Math.max(0.1, 1 - d / 45);
            if (e.kind === 'gale') this.sound.playRushPass(factor);
            else this.sound.playAmbushRebound(factor);
          }
          break;
      }
    }
    return w;
  }

  private playSpawnSound(kind: EntityKind, d: number): void {
    switch (kind) {
      case 'gale':
        this.sound.playRushPass(Math.max(0.2, 1 - d / 45));
        break;
      case 'tollwraith':
        this.sound.playAmbushRebound(0.5);
        break;
      case 'whisperling':
        this.sound.playPsst();
        break;
      case 'gazers':
        this.sound.playEyesChime(false);
        break;
      case 'stillwalker':
        this.sound.playEyesChime(true);
        break;
      case 'warden':
        this.sound.playFigureRoar(0.85);
        break;
      case 'inkbound':
        this.sound.playSeekBeat();
        break;
    }
  }

  public clearVisuals(): void {
    for (const e of this.ents.values()) this.removeMesh(e);
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
