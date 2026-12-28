import * as THREE from 'three';
import { PlayerRole } from '../types/game';
import { ROLE_INFO } from './Roles';

// State packet received from the server for a teammate.
export interface RemoteState {
  id: string;
  name: string;
  color: string;
  role: PlayerRole;
  x: number;
  y: number;
  z: number;
  ry: number;
  rp: number;
  cr: boolean;
  sp: boolean;
  hd: boolean;
  lt: boolean;
  hp: number;
  al: boolean;
  dr: number;
  held: string;
  ho: string;
}

interface Avatar {
  root: THREE.Group;
  body: THREE.Mesh;
  bodyMat: THREE.MeshStandardMaterial;
  head: THREE.Mesh;
  visor: THREE.Mesh;
  tag: THREE.Sprite;
  lantern: THREE.PointLight;
  emote: THREE.Sprite | null;
  emoteUntil: number;
  target: THREE.Vector3;
  state: RemoteState;
  ready: boolean;
}

export class RemotePlayers {
  private group = new THREE.Group();
  private avatars = new Map<string, Avatar>();
  private pings: { sprite: THREE.Sprite; until: number }[] = [];
  private labelCache = new Map<string, THREE.CanvasTexture>();

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  private makeLabel(text: string, color: string, size = 'name'): THREE.CanvasTexture {
    const key = `${size}|${text}|${color}`;
    const cached = this.labelCache.get(key);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    const isEmote = size === 'emote';
    canvas.width = isEmote ? 128 : 256;
    canvas.height = isEmote ? 128 : 64;
    const ctx = canvas.getContext('2d')!;
    if (isEmote) {
      ctx.font = '86px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 64, 66);
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(0, 6, 256, 52);
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 8, 252, 48);
      ctx.fillStyle = '#f5f5f4';
      ctx.font = 'bold 26px Inter, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text.slice(0, 18), 128, 33);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.labelCache.set(key, tex);
    return tex;
  }

  private makeSprite(tex: THREE.Texture, scaleX: number, scaleY: number): THREE.Sprite {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sprite.scale.set(scaleX, scaleY, 1);
    sprite.renderOrder = 10;
    return sprite;
  }

  private build(state: RemoteState): Avatar {
    const role = ROLE_INFO[state.role] ?? ROLE_INFO.runner;
    const root = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(state.color),
      roughness: 0.6,
      metalness: 0.1,
      emissive: new THREE.Color(state.color),
      emissiveIntensity: 0.12,
    });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.75, 4, 10), bodyMat);
    body.position.y = 0.75;
    root.add(body);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xe7d6bf, roughness: 0.7 })
    );
    head.position.y = 1.5;
    root.add(head);

    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.07, 0.06),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(role.color) })
    );
    visor.position.set(0, 1.52, -0.19);
    root.add(visor);

    const tag = this.makeSprite(this.makeLabel(`${role.icon} ${state.name}`, state.color), 1.7, 0.42);
    tag.position.y = 2.05;
    root.add(tag);

    const lantern = new THREE.PointLight(0xffd7a0, 0, 9, 1.6);
    lantern.position.set(0.18, 1.35, -0.35);
    root.add(lantern);

    this.group.add(root);
    return {
      root,
      body,
      bodyMat,
      head,
      visor,
      tag,
      lantern,
      emote: null,
      emoteUntil: 0,
      target: new THREE.Vector3(state.x, state.y, state.z),
      state,
      ready: true,
    };
  }

  public upsert(state: RemoteState): void {
    let av = this.avatars.get(state.id);
    if (!av) {
      av = this.build(state);
      this.avatars.set(state.id, av);
      av.root.position.set(state.x, Math.max(0, state.y - 1.65), state.z);
    }
    av.state = state;
    const eye = state.hd ? 0 : state.cr ? 0.92 : 1.65;
    const feet = state.hd ? 0 : Math.max(0, state.y - eye);
    av.target.set(state.x, feet, state.z);
    av.root.visible = state.al;
    av.body.scale.y = state.cr ? 0.62 : 1;
    av.body.position.y = state.cr ? 0.5 : 0.75;
    av.head.position.y = state.cr ? 1.1 : 1.5;
    av.visor.position.y = state.cr ? 1.12 : 1.52;
    av.tag.position.y = state.cr ? 1.6 : 2.05;
    av.lantern.intensity = state.lt && state.al ? 1.4 : 0;
    av.bodyMat.transparent = state.hd;
    av.bodyMat.opacity = state.hd ? 0.28 : 1;
    av.root.rotation.y = state.ry;
    if (!state.al) {
      av.root.rotation.x = Math.PI / 2;
    } else {
      av.root.rotation.x = 0;
    }
  }

  public remove(id: string): void {
    const av = this.avatars.get(id);
    if (!av) return;
    this.group.remove(av.root);
    this.avatars.delete(id);
  }

  public clear(): void {
    for (const id of [...this.avatars.keys()]) this.remove(id);
    for (const p of this.pings) this.group.remove(p.sprite);
    this.pings = [];
  }

  public showEmote(id: string, emote: string): void {
    const av = this.avatars.get(id);
    if (!av) return;
    const glyph = emote === 'wave' ? '👋' : emote === 'point' ? '👉' : emote === 'shrug' ? '🤷' : '💃';
    if (av.emote) av.root.remove(av.emote);
    av.emote = this.makeSprite(this.makeLabel(glyph, '#fff', 'emote'), 0.7, 0.7);
    av.emote.position.y = 2.55;
    av.root.add(av.emote);
    av.emoteUntil = performance.now() + 2600;
  }

  public showPing(x: number, y: number, z: number, label: string, color: string, seconds = 9): void {
    const sprite = this.makeSprite(this.makeLabel(label, color), 1.5, 0.38);
    sprite.position.set(x, y + 0.6, z);
    this.group.add(sprite);
    this.pings.push({ sprite, until: performance.now() + seconds * 1000 });
  }

  public update(dt: number): void {
    const now = performance.now();
    const k = 1 - Math.exp(-dt * 12);
    for (const av of this.avatars.values()) {
      av.root.position.lerp(av.target, k);
      if (av.emote && now > av.emoteUntil) {
        av.root.remove(av.emote);
        av.emote = null;
      }
      if (av.state.al) {
        av.root.position.y += Math.sin(now * 0.006 + av.root.id) * 0.012;
      }
    }
    this.pings = this.pings.filter((p) => {
      if (now > p.until) {
        this.group.remove(p.sprite);
        return false;
      }
      p.sprite.material.opacity = Math.min(1, (p.until - now) / 1500);
      return true;
    });
  }

  public getStates(): RemoteState[] {
    return [...this.avatars.values()].map((a) => a.state);
  }
}
