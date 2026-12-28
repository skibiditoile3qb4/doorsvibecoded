import * as THREE from 'three';
import { ItemType, LibrarySymbol } from '../types/game';
import { RoomBlueprint } from './RoomGenerator';
import { rnd } from './Rng';

export interface WalkRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y?: number; // floor elevation (for Library mezzanine)
  requiresOpenedDoor?: boolean;
}

export interface LocalBoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
}

export interface RoomLightRef {
  light: THREE.PointLight;
  bulbMesh: THREE.Mesh;
  baseIntensity: number;
  shattered: boolean;
}

export interface InteractiveHandle {
  id: string;
  kind:
    | 'exit_door'
    | 'dupe_door'
    | 'closet'
    | 'drawer'
    | 'key_pickup'
    | 'bell'
    | 'lever'
    | 'book'
    | 'cipher_paper'
    | 'shop_item'
    | 'breaker_switch'
    | 'breaker_box'
    | 'elevator_escape'
    | 'item_pickup';
  mesh: THREE.Object3D;
  prompt: string;
  used: boolean;
  doorNumber?: number;
  locked?: boolean;
  closetInsidePos?: THREE.Vector3; // world space
  closetExitPos?: THREE.Vector3; // world space
  closetFaceYaw?: number;
  drawerGroup?: THREE.Object3D;
  lootType?: 'empty' | 'gold' | 'key' | 'timothy' | 'item';
  lootItem?: ItemType;
  goldAmount?: number;
  bookId?: string;
  bookSymbol?: LibrarySymbol;
  bookDigit?: number;
  shopItem?: ItemType;
  shopCost?: number;
  doorPivot?: THREE.Object3D;
  padlockMesh?: THREE.Object3D;
}

export interface SnareTrap {
  worldPos: THREE.Vector3;
  radius: number;
  triggered: boolean;
  mesh: THREE.Object3D;
}

export interface BuiltRoom {
  blueprint: RoomBlueprint;
  group: THREE.Group;
  walkRects: WalkRect[];
  colliders: LocalBoxCollider[];
  crouchBeams: { minZ: number; maxZ: number; minX: number; maxX: number }[];
  lights: RoomLightRef[];
  interactives: InteractiveHandle[];
  closetWorldPositions: { inside: THREE.Vector3; outside: THREE.Vector3; yaw: number }[];
  snareTraps: SnareTrap[];
  guidingDoorLight?: THREE.PointLight;
  gateMesh?: THREE.Object3D;
  gateLocked?: boolean;
  keyRoomDoor?: InteractiveHandle;
  stairsZone?: { minX: number; maxX: number; zBottom: number; zTop: number; yBottom: number; yTop: number };
}

class TextureFactory {
  private cache = new Map<string, THREE.CanvasTexture>();

  private makeCanvas(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    draw(ctx);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  public getWoodFloor(): THREE.CanvasTexture {
    const key = 'wood_floor';
    if (this.cache.has(key)) return this.cache.get(key)!;
    const tex = this.makeCanvas(256, 256, (ctx) => {
      ctx.fillStyle = '#3b2416';
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 32) {
        ctx.fillStyle = y % 64 === 0 ? '#442a1a' : '#352014';
        ctx.fillRect(0, y, 256, 30);
        ctx.fillStyle = '#1f120b';
        ctx.fillRect(0, y + 30, 256, 2);
        for (let x = (y % 64 === 0 ? 0 : 64); x < 256; x += 128) {
          ctx.fillRect(x, y, 2, 32);
        }
      }
      // Subtle grain
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      for (let i = 0; i < 180; i++) {
        ctx.fillRect(Math.random() * 256, Math.random() * 256, 18 + Math.random() * 32, 1);
      }
    });
    tex.repeat.set(3, 3);
    this.cache.set(key, tex);
    return tex;
  }

  public getCarpet(): THREE.CanvasTexture {
    const key = 'carpet';
    if (this.cache.has(key)) return this.cache.get(key)!;
    const tex = this.makeCanvas(256, 256, (ctx) => {
      ctx.fillStyle = '#5c181d';
      ctx.fillRect(0, 0, 256, 256);
      // Gold ornate border lines
      ctx.fillStyle = '#a87d36';
      ctx.fillRect(10, 0, 8, 256);
      ctx.fillRect(238, 0, 8, 256);
      // Diamond pattern
      ctx.strokeStyle = '#7d242a';
      ctx.lineWidth = 4;
      for (let y = 0; y < 256; y += 64) {
        for (let x = 32; x < 224; x += 64) {
          ctx.beginPath();
          ctx.moveTo(x + 32, y + 6);
          ctx.lineTo(x + 58, y + 32);
          ctx.lineTo(x + 32, y + 58);
          ctx.lineTo(x + 6, y + 32);
          ctx.closePath();
          ctx.stroke();
        }
      }
    });
    tex.repeat.set(1, 4);
    this.cache.set(key, tex);
    return tex;
  }

  public getWallpaper(): THREE.CanvasTexture {
    const key = 'wallpaper';
    if (this.cache.has(key)) return this.cache.get(key)!;
    const tex = this.makeCanvas(256, 256, (ctx) => {
      ctx.fillStyle = '#4f3a2c';
      ctx.fillRect(0, 0, 256, 256);
      // Vertical stripes
      ctx.fillStyle = '#443124';
      for (let x = 0; x < 256; x += 32) {
        ctx.fillRect(x, 0, 14, 175);
      }
      // Lower wooden wainscoting
      ctx.fillStyle = '#2d1c12';
      ctx.fillRect(0, 175, 256, 81);
      ctx.fillStyle = '#593d28';
      ctx.fillRect(0, 173, 256, 6);
      for (let x = 12; x < 256; x += 64) {
        ctx.strokeStyle = '#1d110a';
        ctx.lineWidth = 3;
        ctx.strokeRect(x, 188, 42, 54);
      }
    });
    tex.repeat.set(3, 1);
    this.cache.set(key, tex);
    return tex;
  }

  public getBathroomTile(): THREE.CanvasTexture {
    const key = 'bath_tile';
    if (this.cache.has(key)) return this.cache.get(key)!;
    const tex = this.makeCanvas(256, 256, (ctx) => {
      for (let y = 0; y < 256; y += 32) {
        for (let x = 0; x < 256; x += 32) {
          const even = ((x + y) / 32) % 2 === 0;
          ctx.fillStyle = even ? '#c7c2b6' : '#2a2c2b';
          ctx.fillRect(x, y, 32, 32);
          ctx.strokeStyle = '#191919';
          ctx.strokeRect(x, y, 32, 32);
        }
      }
    });
    tex.repeat.set(3, 4);
    this.cache.set(key, tex);
    return tex;
  }

  public getMetalGrate(): THREE.CanvasTexture {
    const key = 'metal_grate';
    if (this.cache.has(key)) return this.cache.get(key)!;
    const tex = this.makeCanvas(256, 256, (ctx) => {
      ctx.fillStyle = '#25282c';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = '#3b4147';
      ctx.lineWidth = 4;
      for (let i = 0; i < 256; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 256);
        ctx.moveTo(0, i);
        ctx.lineTo(256, i);
        ctx.stroke();
      }
    });
    tex.repeat.set(3, 4);
    this.cache.set(key, tex);
    return tex;
  }

  public getGrassWet(): THREE.CanvasTexture {
    const key = 'grass_wet';
    if (this.cache.has(key)) return this.cache.get(key)!;
    const tex = this.makeCanvas(256, 256, (ctx) => {
      ctx.fillStyle = '#182817';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 500; i++) {
        ctx.fillStyle = rnd() > 0.5 ? '#20371e' : '#111c10';
        ctx.fillRect(rnd() * 256, rnd() * 256, 4, 4);
      }
    });
    tex.repeat.set(4, 4);
    this.cache.set(key, tex);
    return tex;
  }

  public getDoorPlaque(number: number, scratched = false): THREE.CanvasTexture {
    const label = scratched
      ? `${String(number).padStart(4, '0').slice(0, 2)}??`
      : String(number).padStart(4, '0');
    const key = `plaque_${label}_${scratched ? 's' : 'c'}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const tex = this.makeCanvas(256, 110, (ctx) => {
      ctx.fillStyle = '#b9934c';
      ctx.fillRect(0, 0, 256, 110);
      ctx.strokeStyle = '#60451b';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, 248, 102);

      ctx.fillStyle = '#1e1508';
      ctx.font = 'bold 54px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 128, 57);

      if (scratched) {
        ctx.strokeStyle = '#2a0909';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(20, 20);
        ctx.lineTo(230, 88);
        ctx.moveTo(220, 18);
        ctx.lineTo(42, 92);
        ctx.stroke();
      }
    });
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    this.cache.set(key, tex);
    return tex;
  }

  public getPainting(seekEye = false): THREE.CanvasTexture {
    const key = seekEye ? 'painting_eye' : 'painting_hotel';
    if (this.cache.has(key)) return this.cache.get(key)!;
    const tex = this.makeCanvas(256, 256, (ctx) => {
      ctx.fillStyle = '#3d2817';
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = seekEye ? '#120f14' : '#2a2c38';
      ctx.fillRect(22, 22, 212, 212);
      if (seekEye) {
        // Seek black eye motif
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(128, 128, 68, 38, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#09090b';
        ctx.beginPath();
        ctx.arc(128, 128, 22, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Vintage hotel landscape
        ctx.fillStyle = '#73513a';
        ctx.beginPath();
        ctx.arc(128, 118, 46, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1a1f24';
        ctx.fillRect(22, 165, 212, 69);
      }
    });
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    this.cache.set(key, tex);
    return tex;
  }
}

export class RoomBuilder3D {
  private textures = new TextureFactory();

  // Shared basic materials
  private matWood: THREE.MeshStandardMaterial;
  private matDarkWood: THREE.MeshStandardMaterial;
  private matWall: THREE.MeshStandardMaterial;
  private matCeiling: THREE.MeshStandardMaterial;
  private matCarpet: THREE.MeshStandardMaterial;
  private matBrass: THREE.MeshStandardMaterial;
  private matTile: THREE.MeshStandardMaterial;
  private matMetal: THREE.MeshStandardMaterial;
  private matGrass: THREE.MeshStandardMaterial;
  private matGlass: THREE.MeshStandardMaterial;

  constructor() {
    this.matWood = new THREE.MeshStandardMaterial({
      map: this.textures.getWoodFloor(),
      roughness: 0.78,
      metalness: 0.08,
    });
    this.matDarkWood = new THREE.MeshStandardMaterial({
      color: 0x2c190f,
      roughness: 0.65,
      metalness: 0.12,
    });
    this.matWall = new THREE.MeshStandardMaterial({
      map: this.textures.getWallpaper(),
      roughness: 0.85,
      metalness: 0.04,
    });
    this.matCeiling = new THREE.MeshStandardMaterial({
      color: 0x221712,
      roughness: 0.9,
    });
    this.matCarpet = new THREE.MeshStandardMaterial({
      map: this.textures.getCarpet(),
      roughness: 0.92,
    });
    this.matBrass = new THREE.MeshStandardMaterial({
      color: 0xc9a050,
      roughness: 0.35,
      metalness: 0.78,
    });
    this.matTile = new THREE.MeshStandardMaterial({
      map: this.textures.getBathroomTile(),
      roughness: 0.45,
      metalness: 0.1,
    });
    this.matMetal = new THREE.MeshStandardMaterial({
      map: this.textures.getMetalGrate(),
      roughness: 0.55,
      metalness: 0.65,
    });
    this.matGrass = new THREE.MeshStandardMaterial({
      map: this.textures.getGrassWet(),
      roughness: 0.95,
    });
    this.matGlass = new THREE.MeshStandardMaterial({
      color: 0x8fb8cc,
      transparent: true,
      opacity: 0.28,
      roughness: 0.15,
    });
  }

  public buildRoom(
    bp: RoomBlueprint,
    options?: {
      libraryBooks?: { id: string; symbol: LibrarySymbol; digit: number; collected: boolean }[];
      playerGold?: number;
    }
  ): BuiltRoom {
    const group = new THREE.Group();
    group.position.copy(bp.worldOrigin);
    group.rotation.y = bp.worldYaw;

    const walkRects: WalkRect[] = [];
    const colliders: LocalBoxCollider[] = [];
    const crouchBeams: { minZ: number; maxZ: number; minX: number; maxX: number }[] = [];
    const lights: RoomLightRef[] = [];
    const interactives: InteractiveHandle[] = [];
    const closetWorldPositions: { inside: THREE.Vector3; outside: THREE.Vector3; yaw: number }[] = [];
    const snareTraps: SnareTrap[] = [];

    const H = bp.template === 'library_boss' || bp.template === 'door100_electrical' ? 8.2 : bp.template === 'courtyard' ? 12 : 4.6;
    const W = bp.width;
    const L = bp.length;
    const halfW = W / 2;

    if (bp.template !== 'reception') {
      walkRects.push({ minX: -1.05, maxX: 1.05, minZ: -0.9, maxZ: 0.9 });
    }

    const toWorld = (lx: number, ly: number, lz: number): THREE.Vector3 => {
      const v = new THREE.Vector3(lx, ly, lz);
      v.applyAxisAngle(new THREE.Vector3(0, 1, 0), bp.worldYaw);
      v.add(bp.worldOrigin);
      return v;
    };

    const addBox = (
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
      mat: THREE.Material,
      solid = false
    ): THREE.Mesh => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      m.position.set(x, y, z);
      group.add(m);
      if (solid) {
        colliders.push({
          minX: x - sx / 2,
          maxX: x + sx / 2,
          minZ: z - sz / 2,
          maxZ: z + sz / 2,
          minY: y - sy / 2,
          maxY: y + sy / 2,
        });
      }
      return m;
    };

    const addSconceOrCeilingLight = (
      x: number,
      y: number,
      z: number,
      colorHex: number,
      intensity: number,
      distance: number
    ) => {
      const bulbMat = new THREE.MeshBasicMaterial({
        color: bp.isDark ? 0x1e1a16 : colorHex,
      });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), bulbMat);
      bulb.position.set(x, y, z);
      group.add(bulb);

      const fixture = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.14, 0.16, 8), this.matBrass);
      fixture.position.set(x, y + 0.14, z);
      group.add(fixture);

      const light = new THREE.PointLight(colorHex, bp.isDark ? 0.0 : intensity, distance, 1.5);
      light.position.set(x, y - 0.12, z);
      group.add(light);

      lights.push({
        light,
        bulbMesh: bulb,
        baseIntensity: intensity,
        shattered: bp.isDark,
      });
    };

    const addWallWithDoorway = (
      zPos: number,
      width: number,
      height: number,
      doorCenterX = 0,
      doorW = 2.4,
      doorH = 3.2
    ) => {
      const leftEdge = -width / 2;
      const rightEdge = width / 2;
      const doorLeft = doorCenterX - doorW / 2;
      const doorRight = doorCenterX + doorW / 2;

      if (doorLeft > leftEdge + 0.05) {
        const w = doorLeft - leftEdge;
        addBox(leftEdge + w / 2, height / 2, zPos, w, height, 0.35, this.matWall);
      }
      if (rightEdge > doorRight + 0.05) {
        const w = rightEdge - doorRight;
        addBox(doorRight + w / 2, height / 2, zPos, w, height, 0.35, this.matWall);
      }
      // Header above door
      if (height > doorH) {
        const hh = height - doorH;
        addBox(doorCenterX, doorH + hh / 2, zPos, doorW, hh, 0.35, this.matWall);
      }
      // Door frame trim
      addBox(doorLeft - 0.08, doorH / 2, zPos, 0.18, doorH, 0.44, this.matDarkWood);
      addBox(doorRight + 0.08, doorH / 2, zPos, 0.18, doorH, 0.44, this.matDarkWood);
      addBox(doorCenterX, doorH + 0.1, zPos, doorW + 0.34, 0.2, 0.44, this.matDarkWood);
    };

    const addExitDoor = (
      x: number,
      z: number,
      doorNumber: number,
      optionsDoor: {
        locked?: boolean;
        isDupe?: boolean;
        isPadlock50?: boolean;
        rotY?: number;
        seekBlueGlow?: boolean;
      } = {}
    ): InteractiveHandle => {
      const doorGroup = new THREE.Group();
      doorGroup.position.set(x, 0, z);
      if (optionsDoor.rotY) doorGroup.rotation.y = optionsDoor.rotY;

      const pivot = new THREE.Group();
      pivot.position.set(-1.1, 0, 0);
      doorGroup.add(pivot);

      const leaf = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 3.15, 0.14),
        optionsDoor.isPadlock50 ? this.matDarkWood : new THREE.MeshStandardMaterial({ color: 0x4b2b18, roughness: 0.65 })
      );
      leaf.position.set(1.1, 1.58, 0);
      pivot.add(leaf);

      // Brass plaque
      const plaque = new THREE.Mesh(
        new THREE.PlaneGeometry(0.88, 0.36),
        new THREE.MeshBasicMaterial({
          map: this.textures.getDoorPlaque(doorNumber, Boolean(optionsDoor.isDupe)),
        })
      );
      plaque.position.set(1.1, 2.28, 0.08);
      pivot.add(plaque);

      // Handle
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), this.matBrass);
      knob.position.set(1.96, 1.32, 0.11);
      pivot.add(knob);

      let padlockMesh: THREE.Object3D | undefined;
      if (optionsDoor.locked || optionsDoor.isPadlock50) {
        const lockGrp = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.36, 0.12),
          optionsDoor.isPadlock50
            ? new THREE.MeshStandardMaterial({ color: 0x2a313c, metalness: 0.8, roughness: 0.3 })
            : this.matBrass
        );
        body.position.set(1.96, 1.05, 0.15);
        lockGrp.add(body);
        const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.03, 8, 16, Math.PI), this.matMetal);
        shackle.position.set(1.96, 1.24, 0.15);
        lockGrp.add(shackle);
        pivot.add(lockGrp);
        padlockMesh = lockGrp;
      }

      if (optionsDoor.seekBlueGlow) {
        const glow = new THREE.PointLight(0x38bdf8, 2.2, 8);
        glow.position.set(0, 2.2, 0.8);
        doorGroup.add(glow);
      }

      group.add(doorGroup);

      // Add seamless walkable threshold bridge through real exit doorways
      if (!optionsDoor.isDupe) {
        if (optionsDoor.rotY && Math.abs(optionsDoor.rotY) > 0.5) {
          walkRects.push({
            minX: x - 0.9,
            maxX: x + 0.9,
            minZ: z - 1.05,
            maxZ: z + 1.05,
            requiresOpenedDoor: true,
          });
        } else {
          walkRects.push({
            minX: x - 1.05,
            maxX: x + 1.05,
            minZ: z - 0.9,
            maxZ: z + 0.9,
            requiresOpenedDoor: true,
          });
        }
      }

      const handle: InteractiveHandle = {
        id: `door_${bp.doorIndex}_${doorNumber}_${optionsDoor.isDupe ? 'dupe' : 'real'}`,
        kind: optionsDoor.isDupe ? 'dupe_door' : 'exit_door',
        mesh: leaf,
        doorPivot: pivot,
        padlockMesh,
        doorNumber,
        locked: Boolean(optionsDoor.locked || optionsDoor.isPadlock50),
        used: false,
        prompt: optionsDoor.isPadlock50
          ? `[E] Enter 5-Digit Code (Door ${String(doorNumber).padStart(4, '0')})`
          : optionsDoor.locked
          ? `[E] Unlock Door ${String(doorNumber).padStart(4, '0')}`
          : `[E] Open Door ${String(doorNumber).padStart(4, '0')}`,
      };
      interactives.push(handle);
      return handle;
    };

    const addCloset = (x: number, z: number, rotY: number) => {
      const closetGrp = new THREE.Group();
      closetGrp.position.set(x, 0, z);
      closetGrp.rotation.y = rotY;

      const matCloset = new THREE.MeshStandardMaterial({ color: 0x3b2214, roughness: 0.7 });
      // Back & sides
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.95, 0.12), matCloset);
      back.position.set(0, 1.48, -0.58);
      closetGrp.add(back);

      const left = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.95, 1.2), matCloset);
      left.position.set(-0.82, 1.48, 0);
      closetGrp.add(left);

      const right = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.95, 1.2), matCloset);
      right.position.set(0.82, 1.48, 0);
      closetGrp.add(right);

      const top = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.16, 1.25), matCloset);
      top.position.set(0, 2.95, 0);
      closetGrp.add(top);

      // Slatted front doors
      const frontLeft = new THREE.Mesh(new THREE.BoxGeometry(0.76, 2.75, 0.08), this.matDarkWood);
      frontLeft.position.set(-0.4, 1.42, 0.56);
      closetGrp.add(frontLeft);

      const frontRight = new THREE.Mesh(new THREE.BoxGeometry(0.76, 2.75, 0.08), this.matDarkWood);
      frontRight.position.set(0.4, 1.42, 0.56);
      closetGrp.add(frontRight);

      // Slats visual hint
      for (let s = 0.6; s < 2.4; s += 0.25) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.04, 0.11), this.matBrass);
        slat.position.set(0, s, 0.57);
        closetGrp.add(slat);
      }

      group.add(closetGrp);

      // Compute collider around closet footprint in local space
      const isZAligned = Math.abs(Math.sin(rotY)) < 0.5;
      const hx = isZAligned ? 0.92 : 0.65;
      const hz = isZAligned ? 0.65 : 0.92;
      colliders.push({
        minX: x - hx,
        maxX: x + hx,
        minZ: z - hz,
        maxZ: z + hz,
      });

      const localInside = new THREE.Vector3(0, 0, 0);
      localInside.applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY).add(new THREE.Vector3(x, 0, z));
      const localOutside = new THREE.Vector3(0, 0, 1.35);
      localOutside.applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY).add(new THREE.Vector3(x, 0, z));

      const worldInside = toWorld(localInside.x, 0, localInside.z);
      const worldOutside = toWorld(localOutside.x, 0, localOutside.z);
      const faceYaw = bp.worldYaw + rotY + Math.PI;

      closetWorldPositions.push({ inside: worldInside, outside: worldOutside, yaw: faceYaw });

      interactives.push({
        id: `closet_${bp.doorIndex}_${x}_${z}`,
        kind: 'closet',
        mesh: closetGrp,
        prompt: '[E] Hide in Wardrobe',
        used: false,
        closetInsidePos: worldInside,
        closetExitPos: worldOutside,
        closetFaceYaw: faceYaw,
      });
    };

    const addDresser = (
      x: number,
      z: number,
      rotY: number,
      lootAssigner: () => {
        lootType: 'empty' | 'gold' | 'key' | 'timothy' | 'item';
        lootItem?: ItemType;
        goldAmount?: number;
      }
    ) => {
      const dresser = new THREE.Group();
      dresser.position.set(x, 0, z);
      dresser.rotation.y = rotY;

      const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.25, 0.72), this.matDarkWood);
      body.position.set(0, 0.63, 0);
      dresser.add(body);

      const isZAligned = Math.abs(Math.sin(rotY)) < 0.5;
      colliders.push({
        minX: x - (isZAligned ? 0.8 : 0.42),
        maxX: x + (isZAligned ? 0.8 : 0.42),
        minZ: z - (isZAligned ? 0.42 : 0.8),
        maxZ: z + (isZAligned ? 0.42 : 0.8),
      });

      // 3 drawers stacked vertically
      for (let d = 0; d < 3; d++) {
        const drawerGrp = new THREE.Group();
        drawerGrp.position.set(0, 0.25 + d * 0.35, 0.05);

        const face = new THREE.Mesh(
          new THREE.BoxGeometry(1.32, 0.28, 0.68),
          new THREE.MeshStandardMaterial({ color: 0x4f2e1a, roughness: 0.7 })
        );
        drawerGrp.add(face);

        const knobL = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), this.matBrass);
        knobL.position.set(-0.36, 0, 0.36);
        drawerGrp.add(knobL);
        const knobR = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), this.matBrass);
        knobR.position.set(0.36, 0, 0.36);
        drawerGrp.add(knobR);

        dresser.add(drawerGrp);
        const loot = lootAssigner();

        interactives.push({
          id: `drawer_${bp.doorIndex}_${x}_${z}_${d}`,
          kind: 'drawer',
          mesh: face,
          drawerGroup: drawerGrp,
          prompt: '[E] Search Drawer',
          used: false,
          ...loot,
        });
      }

      group.add(dresser);
    };

    const addKeyObject = (x: number, y: number, z: number, doorNumber: number) => {
      const keyGrp = new THREE.Group();
      keyGrp.position.set(x, y, z);

      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.028, 8, 16), this.matBrass);
      keyGrp.add(ring);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 8), this.matBrass);
      stem.rotation.z = Math.PI / 2;
      stem.position.set(0.22, 0, 0);
      keyGrp.add(stem);
      const tag = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.12, 0.03),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xca8a04, emissiveIntensity: 0.45 })
      );
      tag.position.set(-0.18, -0.08, 0);
      keyGrp.add(tag);

      // Generous invisible raycast collider
      const hitProxy = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 0.45, 0.45),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      keyGrp.add(hitProxy);

      // Subtle glint light so keys are fair to spot
      const glint = new THREE.PointLight(0xfde68a, 0.95, 3.2);
      glint.position.set(0, 0.16, 0);
      keyGrp.add(glint);

      group.add(keyGrp);
      interactives.push({
        id: `key_${doorNumber}`,
        kind: 'key_pickup',
        mesh: keyGrp,
        doorNumber,
        prompt: `[E] Pick up Key ${String(doorNumber).padStart(4, '0')}`,
        used: false,
      });
    };

    const addPainting = (x: number, y: number, z: number, rotY: number, eye = false) => {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.25, 0.08), this.matDarkWood);
      frame.position.set(x, y, z);
      frame.rotation.y = rotY;
      const canvas = new THREE.Mesh(
        new THREE.PlaneGeometry(1.38, 1.04),
        new THREE.MeshStandardMaterial({ map: this.textures.getPainting(eye), roughness: 0.7 })
      );
      canvas.position.z = 0.05;
      frame.add(canvas);
      group.add(frame);
    };

    // Random loot generator for drawers (guarantees key placement if needed)
    let keyPlacedInRoom = !bp.isLocked;
    let drawerCounter = 0;
    const nextLoot = (): {
      lootType: 'empty' | 'gold' | 'key' | 'timothy' | 'item';
      lootItem?: ItemType;
      goldAmount?: number;
    } => {
      drawerCounter++;
      if (!keyPlacedInRoom && bp.template !== 'reception' && drawerCounter >= 3) {
        keyPlacedInRoom = true;
        return { lootType: 'key' };
      }
      const r = rnd();
      if (r < 0.025) return { lootType: 'timothy' };
      if (r < 0.34) return { lootType: 'gold', goldAmount: 5 + Math.floor(rnd() * 20) };
      if (r < 0.45) {
        const items: ItemType[] = ['battery', 'bandage', 'lighter', 'vitamins', 'lockpick', 'candle'];
        const weights = [0.28, 0.24, 0.16, 0.14, 0.1, 0.08];
        let acc = 0;
        const roll = rnd();
        let chosen: ItemType = 'battery';
        for (let i = 0; i < items.length; i++) {
          acc += weights[i];
          if (roll <= acc) {
            chosen = items[i];
            break;
          }
        }
        return { lootType: 'item', lootItem: chosen };
      }
      return { lootType: 'empty' };
    };

    // =========================================================================
    // TEMPLATE BUILDERS
    // =========================================================================

    if (bp.template === 'turn_left' || bp.template === 'turn_right') {
      const isLeft = bp.template === 'turn_left';
      const dir = isLeft ? -1 : 1;

      // Leg 1: x [-3..3], z [-10..0]
      walkRects.push({ minX: -2.85, maxX: 2.85, minZ: -9.85, maxZ: 0.4 });
      // Leg 2: x [0..dir*7], z [-10..-4]
      if (isLeft) {
        walkRects.push({ minX: -7.4, maxX: 2.85, minZ: -9.85, maxZ: -4.15 });
      } else {
        walkRects.push({ minX: -2.85, maxX: 7.4, minZ: -9.85, maxZ: -4.15 });
      }

      // Floors & ceilings
      addBox(0, -0.1, -5, 6.2, 0.2, 10.2, this.matWood);
      addBox(0, H + 0.1, -5, 6.2, 0.2, 10.2, this.matCeiling);
      addBox(dir * 5, -0.1, -7, 4.4, 0.2, 6.2, this.matWood);
      addBox(dir * 5, H + 0.1, -7, 4.4, 0.2, 6.2, this.matCeiling);

      // Carpet L-bend
      addBox(0, 0.01, -3.5, 2.2, 0.02, 7.0, this.matCarpet);
      addBox(dir * 3.5, 0.01, -7, 7.0, 0.02, 2.2, this.matCarpet);

      // Entrance wall at z = 0
      addWallWithDoorway(0, 6.2, H);
      // Far wall at z = -10
      addBox(dir * 2, H / 2, -10, 10.2, H, 0.35, this.matWall);
      // Outer side wall opposite turn
      addBox(-dir * 3, H / 2, -5, 0.35, H, 10.2, this.matWall);
      // Inner leg 1 wall up to z = -4
      addBox(dir * 3, H / 2, -2, 0.35, H, 4.2, this.matWall);
      // Leg 2 front wall at z = -4 from x = dir*3 to dir*7
      addBox(dir * 5, H / 2, -4, 4.2, H, 0.35, this.matWall);

      // Exit doorway at x = dir*7, z = -7 rotated 90deg
      const exitWallGrp = new THREE.Group();
      exitWallGrp.position.set(dir * 7, 0, -7);
      exitWallGrp.rotation.y = isLeft ? Math.PI / 2 : -Math.PI / 2;
      const sideL = new THREE.Mesh(new THREE.BoxGeometry(1.8, H, 0.35), this.matWall);
      sideL.position.set(-2.1, H / 2, 0);
      exitWallGrp.add(sideL);
      const sideR = new THREE.Mesh(new THREE.BoxGeometry(1.8, H, 0.35), this.matWall);
      sideR.position.set(2.1, H / 2, 0);
      exitWallGrp.add(sideR);
      const topH = new THREE.Mesh(new THREE.BoxGeometry(2.4, H - 3.2, 0.35), this.matWall);
      topH.position.set(0, 3.2 + (H - 3.2) / 2, 0);
      exitWallGrp.add(topH);
      group.add(exitWallGrp);

      addExitDoor(dir * 7, -7, bp.exitDoorNumber, {
        locked: bp.isLocked,
        rotY: isLeft ? Math.PI / 2 : -Math.PI / 2,
      });

      addSconceOrCeilingLight(0, H - 0.35, -7, 0xffd599, 2.2, 14);
      addCloset(-dir * 2.2, -5, isLeft ? Math.PI / 2 : -Math.PI / 2);
      addDresser(-dir * 2.35, -8.3, isLeft ? Math.PI / 2 : -Math.PI / 2, nextLoot);
      addPainting(-dir * 2.78, 2.2, -3.5, isLeft ? Math.PI / 2 : -Math.PI / 2, bp.doorIndex > 29 && bp.doorIndex < 34);
    } else if (bp.template === 'reception') {
      // Door 0000: Warm Grand Lobby Reception
      walkRects.push({ minX: -halfW + 0.3, maxX: halfW - 0.3, minZ: -L + 0.3, maxZ: 0.4 });
      addBox(0, -0.1, -L / 2, W, 0.2, L, this.matWood);
      addBox(0, H + 0.1, -L / 2, W, 0.2, L, this.matCeiling);
      addBox(0, 0.015, -L / 2, 3.6, 0.02, L - 1, this.matCarpet);

      // Back wall (where elevator sits)
      addBox(0, H / 2, 0, W, H, 0.35, this.matWall);
      // Elevator steel doors behind player
      addBox(0, 1.6, -0.2, 2.8, 3.2, 0.12, this.matMetal);

      // Side walls
      addBox(-halfW, H / 2, -L / 2, 0.35, H, L, this.matWall);
      addBox(halfW, H / 2, -L / 2, 0.35, H, L, this.matWall);
      addWallWithDoorway(-L, W, H, 0);

      // Reception Check-in Desk on Left
      addBox(-4.2, 0.65, -8.5, 2.2, 1.3, 6.2, this.matDarkWood, true);
      // Hotel Bell on desk!
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.matBrass);
      bell.position.set(-3.4, 1.32, -7.2);
      group.add(bell);
      interactives.push({
        id: 'reception_bell',
        kind: 'bell',
        mesh: bell,
        prompt: '[E] Ring Front Desk Bell',
        used: false,
      });

      // Key Rack behind desk with Key 0001
      addBox(-6.6, 2.1, -8.5, 0.15, 1.5, 2.4, this.matDarkWood);
      addKeyObject(-6.35, 2.0, -8.5, 1);

      // Drawers & Sofa & Closet
      addDresser(5.8, -6.5, -Math.PI / 2, nextLoot);
      addDresser(5.8, -11.5, -Math.PI / 2, nextLoot);
      addCloset(5.6, -15.0, -Math.PI / 2);

      // Luggage cart / armchairs
      addBox(4.4, 0.45, -3.5, 1.4, 0.9, 1.4, new THREE.MeshStandardMaterial({ color: 0x5c1a1b }), true);

      addSconceOrCeilingLight(0, H - 0.35, -5.5, 0xffd28a, 3.2, 18);
      addSconceOrCeilingLight(0, H - 0.35, -13.0, 0xffd28a, 3.0, 18);
      addExitDoor(0, -L, bp.exitDoorNumber, { locked: true });
    } else if (bp.template === 'library_boss') {
      // DOOR 50: THE LIBRARY BOSS ARENA (2-Story Grand Hall)
      walkRects.push({ minX: -halfW + 0.4, maxX: halfW - 0.4, minZ: -L + 0.4, maxZ: 0.4, y: 0 });
      // Upper mezzanine walkways (left & right & rear)
      walkRects.push({ minX: -halfW + 0.4, maxX: -5.5, minZ: -L + 0.4, maxZ: -3.5, y: 3.6 });
      walkRects.push({ minX: 5.5, maxX: halfW - 0.4, minZ: -L + 0.4, maxZ: -3.5, y: 3.6 });
      walkRects.push({ minX: -halfW + 0.4, maxX: halfW - 0.4, minZ: -L + 0.4, maxZ: -L + 4.5, y: 3.6 });

      addBox(0, -0.1, -L / 2, W, 0.2, L, this.matWood);
      addBox(0, H + 0.1, -L / 2, W, 0.2, L, this.matCeiling);
      addBox(0, 0.02, -L / 2, 5.2, 0.03, L - 1, this.matCarpet);

      // Walls
      addWallWithDoorway(0, W, H, 0);
      addWallWithDoorway(-L, W, H, 0);
      addBox(-halfW, H / 2, -L / 2, 0.4, H, L, this.matWall);
      addBox(halfW, H / 2, -L / 2, 0.4, H, L, this.matWall);

      // Upper Mezzanine Balconies
      addBox(-8.2, 3.5, -16.5, 5.4, 0.25, 26, this.matDarkWood);
      addBox(8.2, 3.5, -16.5, 5.4, 0.25, 26, this.matDarkWood);
      addBox(0, 3.5, -L + 2.2, 11.2, 0.25, 4.4, this.matDarkWood);

      // Railings on mezzanine
      addBox(-5.6, 4.1, -16.5, 0.15, 1.0, 26, this.matDarkWood);
      addBox(5.6, 4.1, -16.5, 0.15, 1.0, 26, this.matDarkWood);

      // Grand Staircase on left side going up from z=-4 to z=-11
      for (let s = 0; s < 10; s++) {
        const sy = (s + 1) * 0.36;
        const sz = -4.2 - s * 0.65;
        addBox(-7.4, sy / 2, sz, 2.8, sy, 0.7, this.matDarkWood);
      }

      // Tall Bookshelf aisles on ground floor (with center walkway open for Figure patrol)
      const shelfMat = new THREE.MeshStandardMaterial({ color: 0x3b2113, roughness: 0.78 });
      const shelfCoords = [
        [-4.8, -8.5],
        [-4.8, -14.5],
        [-4.8, -20.5],
        [4.8, -8.5],
        [4.8, -14.5],
        [4.8, -20.5],
        [-9.2, -16.0],
        [9.2, -16.0],
      ];
      shelfCoords.forEach(([sx, sz]) => {
        addBox(sx, 1.65, sz, 1.3, 3.3, 3.8, shelfMat, true);
      });

      // Central Librarian Desk near rear with Solution Paper!
      addBox(0, 0.55, -24.5, 3.2, 1.1, 1.6, this.matDarkWood, true);
      const paperMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.03, 0.58),
        new THREE.MeshBasicMaterial({ color: 0xfef3c7 })
      );
      paperMesh.position.set(0.3, 1.12, -24.5);
      group.add(paperMesh);
      const paperGlow = new THREE.PointLight(0xfde68a, 1.1, 3.5);
      paperGlow.position.set(0.3, 1.35, -24.5);
      group.add(paperGlow);
      interactives.push({
        id: 'library_cipher_paper',
        kind: 'cipher_paper',
        mesh: paperMesh,
        prompt: '[E] Read Cipher Solution Paper',
        used: false,
      });

      // Spawn glowing Books on shelves (ground + balcony)
      const bookSpots = [
        [-4.05, 1.5, -8.0],
        [-4.05, 1.9, -14.8],
        [-4.05, 1.3, -20.0],
        [4.05, 1.7, -8.8],
        [4.05, 1.4, -14.2],
        [4.05, 2.0, -21.0],
        [-9.2, 4.9, -12.0],
        [9.2, 4.9, -19.0],
      ];
      const bookColors = [0xdc2626, 0x2563eb, 0x16a34a, 0xd97706, 0x9333ea, 0x0891b2, 0xe11d48, 0xca8a04];
      const books = options?.libraryBooks || [];
      bookSpots.forEach(([bx, by, bz], idx) => {
        const bookInfo = books[idx];
        if (!bookInfo || bookInfo.collected) return;
        const bMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.38, 0.14),
          new THREE.MeshStandardMaterial({
            color: bookColors[idx % bookColors.length],
            emissive: bookColors[idx % bookColors.length],
            emissiveIntensity: 0.35,
          })
        );
        bMesh.position.set(bx, by, bz);
        bMesh.rotation.z = 0.25;
        const bLight = new THREE.PointLight(0xfef08a, 0.6, 2.6);
        bMesh.add(bLight);
        group.add(bMesh);
        interactives.push({
          id: `book_${bookInfo.id}`,
          kind: 'book',
          mesh: bMesh,
          bookId: bookInfo.id,
          bookSymbol: bookInfo.symbol,
          bookDigit: bookInfo.digit,
          prompt: '[E] Collect Clue Book',
          used: false,
        });
      });

      // Plenty of Wardrobes for stealth
      addCloset(-10.0, -5.0, Math.PI / 2);
      addCloset(10.0, -5.0, -Math.PI / 2);
      addCloset(-10.0, -25.0, Math.PI / 2);
      addCloset(10.0, -25.0, -Math.PI / 2);

      // Warm eerie chandeliers
      addSconceOrCeilingLight(0, H - 0.5, -8, 0xffaa66, 3.0, 24);
      addSconceOrCeilingLight(0, H - 0.5, -18, 0xffaa66, 3.0, 24);
      addSconceOrCeilingLight(0, H - 0.5, -26, 0xffaa66, 2.8, 22);

      addExitDoor(0, -L, bp.exitDoorNumber, { isPadlock50: true });
    } else if (bp.template === 'tallow_shop') {
      // DOOR 52: JEFF'S SHOP SAFE HAVEN
      walkRects.push({ minX: -halfW + 0.3, maxX: halfW - 0.3, minZ: -L + 0.3, maxZ: 0.4 });
      addBox(0, -0.1, -L / 2, W, 0.2, L, this.matWood);
      addBox(0, H + 0.1, -L / 2, W, 0.2, L, this.matCeiling);
      addBox(0, 0.015, -L / 2, 3.0, 0.02, L - 1, this.matCarpet);
      addWallWithDoorway(0, W, H, 0);
      addWallWithDoorway(-L, W, H, 0);
      addBox(-halfW, H / 2, -L / 2, 0.35, H, L, this.matWall);
      addBox(halfW, H / 2, -L / 2, 0.35, H, L, this.matWall);

      // Jeff's Counter Booth on the Left
      addBox(-3.6, 0.6, -8, 2.2, 1.2, 7.2, this.matDarkWood, true);
      // Dark booth window behind counter with Jeff's glowing eyes!
      addBox(-5.1, 2.0, -8, 0.5, 2.6, 7.0, new THREE.MeshBasicMaterial({ color: 0x050505 }));
      const jeffEyeL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      jeffEyeL.position.set(-4.75, 1.9, -8.25);
      const jeffEyeR = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      jeffEyeR.position.set(-4.75, 1.9, -7.75);
      group.add(jeffEyeL, jeffEyeR);

      // El Goblino sitting on a red stool on the right!
      const goblino = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.28, 0.55, 6, 8),
        new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.8 })
      );
      goblino.position.set(4.1, 0.7, -8.5);
      group.add(goblino);

      // 4 Shop items laid along the counter
      const shopCatalog: { item: ItemType; cost: number; color: number; label: string }[] = [
        { item: 'flashlight', cost: 150, color: 0x94a3b8, label: 'Flashlight' },
        { item: 'vitamins', cost: 100, color: 0x22c55e, label: 'Vitamins' },
        { item: 'lockpick', cost: 80, color: 0xfbbf24, label: 'Lockpick' },
        { item: 'crucifix', cost: 250, color: 0x38bdf8, label: 'Crucifix' },
      ];
      shopCatalog.forEach((offer, idx) => {
        const iz = -5.5 - idx * 1.65;
        const itemMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.45, 0.35, 0.45),
          new THREE.MeshStandardMaterial({
            color: offer.color,
            emissive: offer.color,
            emissiveIntensity: 0.28,
          })
        );
        itemMesh.position.set(-2.9, 1.38, iz);
        group.add(itemMesh);
        interactives.push({
          id: `shop_${offer.item}`,
          kind: 'shop_item',
          mesh: itemMesh,
          shopItem: offer.item,
          shopCost: offer.cost,
          prompt: `[E] Buy ${offer.label} (${offer.cost} Gold)`,
          used: false,
        });
      });

      addSconceOrCeilingLight(0, H - 0.35, -8, 0xffd599, 3.0, 18);
      addExitDoor(0, -L, bp.exitDoorNumber);
    } else if (bp.template === 'courtyard') {
      // OUTDOOR STARRY COURTYARD
      walkRects.push({ minX: -halfW + 0.4, maxX: halfW - 0.4, minZ: -L + 0.4, maxZ: 0.4 });
      addBox(0, -0.1, -L / 2, W, 0.2, L, this.matGrass);
      // Stone central walkway
      addBox(0, 0.01, -L / 2, 3.6, 0.04, L, this.matTile);
      addBox(0, 0.01, -L / 2, 12, 0.03, 3.4, this.matTile);

      // Exterior stone hedge walls (open sky above!)
      addWallWithDoorway(0, W, 5.5, 0);
      addWallWithDoorway(-L, W, 5.5, 0);
      addBox(-halfW, 2.75, -L / 2, 0.6, 5.5, L, this.matWall);
      addBox(halfW, 2.75, -L / 2, 0.6, 5.5, L, this.matWall);

      // Hedge blocks
      const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x163317, roughness: 0.95 });
      addBox(-5.2, 1.1, -6.5, 4.0, 2.2, 3.5, hedgeMat, true);
      addBox(5.2, 1.1, -6.5, 4.0, 2.2, 3.5, hedgeMat, true);
      addBox(-5.2, 1.1, -17.5, 4.0, 2.2, 3.5, hedgeMat, true);
      addBox(5.2, 1.1, -17.5, 4.0, 2.2, 3.5, hedgeMat, true);

      // Central Statue & Moonlit Fountain
      addBox(0, 0.4, -L / 2, 3.2, 0.8, 3.2, this.matTile, true);
      const statue = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.75, 2.6, 10),
        new THREE.MeshStandardMaterial({ color: 0x737373, roughness: 0.8 })
      );
      statue.position.set(0, 2.0, -L / 2);
      group.add(statue);

      // Cool moonlight from sky
      const moon = new THREE.PointLight(0x93c5fd, 2.5, 36);
      moon.position.set(0, 10, -L / 2);
      group.add(moon);

      addExitDoor(0, -L, bp.exitDoorNumber);
    } else if (bp.template === 'greenhouse') {
      // THE GREENHOUSE (DOORS 90–99): Dark, glass roof, plants, Snare traps, Closets!
      walkRects.push({ minX: -halfW + 0.3, maxX: halfW - 0.3, minZ: -L + 0.3, maxZ: 0.4 });
      addBox(0, -0.1, -L / 2, W, 0.2, L, this.matGrass);
      // Dark stone path down center
      addBox(0, 0.01, -L / 2, 2.6, 0.03, L, this.matMetal);

      // Glass walls & metal ribs
      addWallWithDoorway(0, W, H, 0);
      addWallWithDoorway(-L, W, H, bp.hasDupe ? bp.exitLocalX : 0);
      addBox(-halfW, H / 2, -L / 2, 0.3, H, L, this.matGlass);
      addBox(halfW, H / 2, -L / 2, 0.3, H, L, this.matGlass);
      addBox(0, H, -L / 2, W, 0.12, L, this.matGlass);

      // Overgrown planter boxes along walls
      const plantMat = new THREE.MeshStandardMaterial({ color: 0x18381a, roughness: 0.95 });
      addBox(-4.3, 0.55, -5.5, 1.8, 1.1, 4.0, plantMat, true);
      addBox(4.3, 0.55, -10.5, 1.8, 1.1, 4.0, plantMat, true);

      // Dim eerie moonlight filtering through glass
      const ghMoon = new THREE.PointLight(0x4b6e7f, 0.42, 16);
      ghMoon.position.set(0, H - 0.6, -L / 2);
      group.add(ghMoon);

      // Closets (essential because Rush spawns without flickering lights!)
      addCloset(-4.2, -11.5, Math.PI / 2);
      addCloset(4.2, -5.0, -Math.PI / 2);

      // Snare floor traps (1-2 per Greenhouse room!)
      const snareCount = 1 + (rnd() < 0.55 ? 1 : 0);
      for (let s = 0; s < snareCount; s++) {
        const sx = (rnd() - 0.5) * 4.2;
        const sz = -4.0 - s * 5.2 - rnd() * 2.0;
        const snareGrp = new THREE.Group();
        snareGrp.position.set(sx, 0.04, sz);
        const pad = new THREE.Mesh(
          new THREE.CylinderGeometry(0.85, 0.95, 0.06, 12),
          new THREE.MeshStandardMaterial({ color: 0x161a14, roughness: 1 })
        );
        snareGrp.add(pad);
        // Spiky thorns
        for (let k = 0; k < 6; k++) {
          const spike = new THREE.Mesh(
            new THREE.ConeGeometry(0.08, 0.35, 5),
            new THREE.MeshStandardMaterial({ color: 0x3b1f1b })
          );
          const ang = (k / 6) * Math.PI * 2;
          spike.position.set(Math.cos(ang) * 0.45, 0.16, Math.sin(ang) * 0.45);
          snareGrp.add(spike);
        }
        group.add(snareGrp);
        snareTraps.push({
          worldPos: toWorld(sx, 0, sz),
          radius: 1.05,
          triggered: false,
          mesh: snareGrp,
        });
      }

      if (bp.hasDupe && bp.dupeFakeNumber) {
        addExitDoor(-bp.exitLocalX, -L + 0.08, bp.dupeFakeNumber, { isDupe: true });
        addExitDoor(bp.exitLocalX, -L, bp.exitDoorNumber);
      } else {
        addExitDoor(0, -L, bp.exitDoorNumber);
      }
    } else if (bp.template === 'door100_electrical') {
      // DOOR 100: ELECTRICAL FINALE
      walkRects.push({ minX: -halfW + 0.4, maxX: halfW - 0.4, minZ: -L + 0.4, maxZ: 0.4 });
      addBox(0, -0.1, -L / 2, W, 0.2, L, this.matMetal);
      addBox(0, H + 0.1, -L / 2, W, 0.2, L, this.matCeiling);
      addWallWithDoorway(0, W, H, 0);
      addBox(0, H / 2, -L, W, H, 0.4, this.matWall);
      addBox(-halfW, H / 2, -L / 2, 0.4, H, L, this.matWall);
      addBox(halfW, H / 2, -L / 2, 0.4, H, L, this.matWall);

      // Industrial Server/Electrical Racks creating stealth loop corridors for Figure
      const rackMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.4 });
      addBox(-4.5, 1.8, -10.0, 2.2, 3.6, 5.2, rackMat, true);
      addBox(4.5, 1.8, -10.0, 2.2, 3.6, 5.2, rackMat, true);
      addBox(-4.5, 1.8, -21.0, 2.2, 3.6, 5.2, rackMat, true);
      addBox(4.5, 1.8, -21.0, 2.2, 3.6, 5.2, rackMat, true);

      // Freight Elevator at back center (z = -L + 0.5)
      const elevGrp = new THREE.Group();
      const elevDoor = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 0.5), this.matMetal);
      elevDoor.position.set(0, 1.7, -L + 0.4);
      elevGrp.add(elevDoor);
      const elevBtn = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.55, 0.16),
        new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.7 })
      );
      elevBtn.position.set(1.9, 1.4, -L + 0.55);
      elevGrp.add(elevBtn);
      group.add(elevGrp);

      const elevGlow = new THREE.PointLight(0xef4444, 1.6, 8);
      elevGlow.position.set(0, 3.3, -L + 1.1);
      group.add(elevGlow);
      interactives.push({
        id: 'door100_elevator',
        kind: 'elevator_escape',
        mesh: elevGrp,
        prompt: '[E] Escape in Freight Elevator (Needs Breaker Power)',
        used: false,
      });

      // Main Breaker Box in right alcove
      const breakerBox = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 1.8, 0.45),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.35 })
      );
      breakerBox.position.set(9.8, 1.5, -16.0);
      group.add(breakerBox);
      const breakerLed = new THREE.PointLight(0x38bdf8, 1.2, 5);
      breakerLed.position.set(8.9, 1.8, -16.0);
      group.add(breakerLed);
      interactives.push({
        id: 'door100_breaker_box',
        kind: 'breaker_box',
        mesh: breakerBox,
        prompt: '[E] Open Breaker Panel (Collect 10 Breaker Switches)',
        used: false,
      });

      // 10 Glowing Breaker Switches scattered around racks & alcoves
      const swCoords = [
        [-8.8, 1.2, -5.0],
        [8.8, 1.2, -5.5],
        [-2.8, 1.1, -9.0],
        [2.8, 1.1, -11.5],
        [-9.2, 1.3, -15.5],
        [-2.8, 1.1, -20.0],
        [2.8, 1.1, -22.5],
        [-8.8, 1.2, -27.0],
        [8.8, 1.2, -26.5],
        [0, 1.1, -15.5],
      ];
      swCoords.forEach(([bx, by, bz], idx) => {
        const sw = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.32, 0.16),
          new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.7 })
        );
        sw.position.set(bx, by, bz);
        const swLight = new THREE.PointLight(0xfacc15, 0.7, 3.0);
        sw.add(swLight);
        group.add(sw);
        interactives.push({
          id: `breaker_sw_${idx}`,
          kind: 'breaker_switch',
          mesh: sw,
          prompt: '[E] Collect Breaker Switch',
          used: false,
        });
      });

      // Closets to hide from Figure!
      addCloset(-9.8, -8.5, Math.PI / 2);
      addCloset(9.8, -8.5, -Math.PI / 2);
      addCloset(-9.8, -22.0, Math.PI / 2);
      addCloset(9.8, -22.0, -Math.PI / 2);

      // Dim industrial lights
      addSconceOrCeilingLight(0, H - 0.5, -10, 0x94a3b8, 0.9, 16);
      addSconceOrCeilingLight(0, H - 0.5, -24, 0x94a3b8, 0.9, 16);
    } else if (bp.template === 'seek_corridor') {
      // SEEK CHASE CORRIDOR: collapsed fallen beams to crouch under, branching Guiding Light doors!
      walkRects.push({ minX: -halfW + 0.3, maxX: halfW - 0.3, minZ: -L + 0.3, maxZ: 0.4 });
      addBox(0, -0.1, -L / 2, W, 0.2, L, this.matWood);
      addBox(0, H + 0.1, -L / 2, W, 0.2, L, this.matCeiling);
      addBox(0, 0.015, -L / 2, 2.6, 0.02, L - 0.5, this.matCarpet);
      addWallWithDoorway(0, W, H, 0);
      addBox(-halfW, H / 2, -L / 2, 0.35, H, L, this.matWall);
      addBox(halfW, H / 2, -L / 2, 0.35, H, L, this.matWall);

      // Red-crimson tense Seek chase lighting + Guiding Light at the real exit!
      addSconceOrCeilingLight(0, H - 0.35, -7, 0xff5a45, 2.2, 16);
      addSconceOrCeilingLight(0, H - 0.35, -16, 0xff5a45, 2.2, 16);

      // Collapsed wooden beam obstacle across center that player must CROUCH under!
      if (bp.seekStage === 2 || bp.seekStage === 4) {
        addBox(0, 2.4, -11.0, W - 0.4, 1.5, 0.9, this.matDarkWood); // leaves 0..1.65m space underneath!
        crouchBeams.push({ minX: -halfW, maxX: halfW, minZ: -11.6, maxZ: -10.4 });
      }

      // Fallen bookcase obstacle on one side
      if (bp.seekStage === 1 || bp.seekStage === 3) {
        const side = bp.seekStage === 1 ? -1.4 : 1.4;
        addBox(side, 0.75, -10.5, 2.4, 1.5, 2.6, this.matDarkWood, true);
      }

      // Guiding Light dual doors (one real glowing cyan, one boarded/fake!)
      if (bp.seekStage === 2 || bp.seekStage === 3) {
        addWallWithDoorway(-L, W, H, bp.exitLocalX);
        addExitDoor(bp.exitLocalX, -L, bp.exitDoorNumber, { seekBlueGlow: true });
        // Fake boarded door on the opposite side
        addBox(-bp.exitLocalX, 1.6, -L + 0.18, 2.0, 3.1, 0.12, this.matDarkWood, true);
      } else {
        addWallWithDoorway(-L, W, H, 0);
        addExitDoor(0, -L, bp.exitDoorNumber, { seekBlueGlow: true });
      }
    } else {
      // =======================================================================
      // STANDARD & VARIATION STRAIGHT HOTEL / MINES ROOMS
      // =======================================================================
      walkRects.push({ minX: -halfW + 0.3, maxX: halfW - 0.3, minZ: -L + 0.3, maxZ: 0.4 });

      const floorMat =
        bp.template === 'bathroom'
          ? this.matTile
          : bp.template === 'basement' || bp.template === 'mines_tunnel'
          ? this.matMetal
          : this.matWood;

      addBox(0, -0.1, -L / 2, W, 0.2, L, floorMat);
      addBox(0, H + 0.1, -L / 2, W, 0.2, L, this.matCeiling);

      if (bp.surface === 'wood' && bp.template !== 'storage') {
        addBox(0, 0.012, -L / 2, Math.min(2.8, W - 2), 0.02, L - 0.8, this.matCarpet);
      }

      // Entrance wall & side walls
      addWallWithDoorway(0, W, H, 0);
      addBox(-halfW, H / 2, -L / 2, 0.35, H, L, this.matWall);
      addBox(halfW, H / 2, -L / 2, 0.35, H, L, this.matWall);

      // Exit wall: support Twin/Dupe 2-door layout vs single door
      if (bp.hasDupe && bp.dupeFakeNumber !== undefined) {
        addWallWithDoorway(-L, W, H, bp.exitLocalX);
        addExitDoor(bp.exitLocalX, -L, bp.exitDoorNumber);
        // Dupe door placed flush on the opposite wall section
        addExitDoor(-bp.exitLocalX, -L + 0.16, bp.dupeFakeNumber, { isDupe: true });
      } else {
        addWallWithDoorway(-L, W, H, 0);
        addExitDoor(0, -L, bp.exitDoorNumber, { locked: bp.isLocked });
      }

      // Template-specific furnishings & flavor!
      const eyePainting = bp.doorIndex >= 29 && bp.doorIndex <= 33;

      if (bp.template === 'bedroom') {
        // Canopy / Guest Bed on left
        addBox(-2.8, 0.4, -7.2, 2.8, 0.8, 3.4, new THREE.MeshStandardMaterial({ color: 0x611b1e }), true);
        addBox(-3.9, 1.2, -7.2, 0.25, 2.4, 3.4, this.matDarkWood);
        addDresser(-3.8, -3.5, Math.PI / 2, nextLoot);
        addDresser(3.8, -8.5, -Math.PI / 2, nextLoot);
        addCloset(3.6, -4.5, -Math.PI / 2);
        addPainting(0, 2.3, -L + 0.25, 0, eyePainting);
      } else if (bp.template === 'bathroom') {
        // Stalls & vanity sink counter
        addBox(-2.9, 1.3, -5.0, 2.0, 2.6, 0.14, this.matDarkWood, true);
        addBox(-2.9, 1.3, -8.2, 2.0, 2.6, 0.14, this.matDarkWood, true);
        addBox(3.1, 0.55, -6.5, 1.2, 1.1, 3.4, new THREE.MeshStandardMaterial({ color: 0xd6d3d1 }), true);
        addDresser(3.0, -10.2, -Math.PI / 2, nextLoot);
        addCloset(-2.8, -10.5, Math.PI / 2);
      } else if (bp.template === 'storage') {
        // Tall warehouse crates & shelves
        const crateMat = new THREE.MeshStandardMaterial({ color: 0x5c4028, roughness: 0.9 });
        addBox(-2.6, 0.8, -5.2, 1.6, 1.6, 1.6, crateMat, true);
        addBox(2.5, 1.2, -8.2, 1.8, 2.4, 1.8, crateMat, true);
        addDresser(-3.4, -9.8, Math.PI / 2, nextLoot);
        addDresser(3.4, -4.2, -Math.PI / 2, nextLoot);
        addCloset(-3.4, -11.8, Math.PI / 2);
      } else if (bp.template === 'dining') {
        // Long Grand Banquet Table in center with candles!
        addBox(0, 0.55, -L / 2, 2.2, 1.1, 8.5, this.matDarkWood, true);
        for (let cz = -6.0; cz >= -12.0; cz -= 3.0) {
          const candle = new THREE.Mesh(
            new THREE.CylinderGeometry(0.06, 0.08, 0.35, 8),
            new THREE.MeshBasicMaterial({ color: 0xfef3c7 })
          );
          candle.position.set(0, 1.28, cz);
          group.add(candle);
        }
        addDresser(-4.9, -6.5, Math.PI / 2, nextLoot);
        addDresser(4.9, -11.5, -Math.PI / 2, nextLoot);
        addCloset(-4.8, -13.0, Math.PI / 2);
        addCloset(4.8, -5.5, -Math.PI / 2);
      } else if (bp.template === 'library_corridor') {
        // Bookshelves lining walls
        for (let z = -3.5; z >= -12.5; z -= 4.5) {
          addBox(-3.3, 1.6, z, 0.9, 3.2, 2.4, this.matDarkWood, true);
          addBox(3.3, 1.6, z, 0.9, 3.2, 2.4, this.matDarkWood, true);
        }
        addDresser(-3.2, -13.5, Math.PI / 2, nextLoot);
        addCloset(3.0, -7.5, -Math.PI / 2);
      } else if (bp.template === 'basement') {
        // Boiler tanks & iron gate over exit unlocked by pulling a Lever!
        const pipeMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.4 });
        addBox(-3.2, 1.5, -6.5, 1.6, 3.0, 2.4, pipeMat, true);
        addBox(3.2, 1.5, -9.5, 1.6, 3.0, 2.4, pipeMat, true);

        // Lever on left boiler pillar
        const leverBase = new THREE.Group();
        leverBase.position.set(-2.3, 1.4, -6.5);
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.45, 0.3), this.matMetal);
        const stick = new THREE.Mesh(
          new THREE.BoxGeometry(0.38, 0.08, 0.08),
          new THREE.MeshStandardMaterial({ color: 0xdc2626 })
        );
        stick.position.set(0.18, 0.1, 0);
        leverBase.add(box, stick);
        group.add(leverBase);

        // Gate blocking exit until lever pulled
        const gate = new THREE.Mesh(
          new THREE.BoxGeometry(2.3, 3.1, 0.14),
          new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.35 })
        );
        gate.position.set(0, 1.55, -L + 0.35);
        group.add(gate);

        interactives.push({
          id: `lever_${bp.doorIndex}`,
          kind: 'lever',
          mesh: stick,
          prompt: '[E] Pull Gate Power Lever',
          used: false,
        });
        addCloset(3.2, -5.0, -Math.PI / 2);
        addDresser(-3.2, -11.5, Math.PI / 2, nextLoot);

        // Attach gate reference
        setTimeout(() => {}, 0);
        return {
          blueprint: bp,
          group,
          walkRects,
          colliders,
          crouchBeams,
          lights: (() => {
            addSconceOrCeilingLight(0, H - 0.35, -5.5, 0xffaa66, 1.8, 14);
            addSconceOrCeilingLight(0, H - 0.35, -11.5, 0xffaa66, 1.8, 14);
            return lights;
          })(),
          interactives,
          closetWorldPositions,
          snareTraps,
          gateMesh: gate,
          gateLocked: true,
        };
      } else if (bp.template === 'mines_tunnel') {
        // Floor 2 Preview: Wooden mining beams + iron rails + minecart
        for (let z = -3; z >= -15; z -= 4) {
          addBox(-3.1, 2.2, z, 0.35, 4.4, 0.35, this.matDarkWood);
          addBox(3.1, 2.2, z, 0.35, 4.4, 0.35, this.matDarkWood);
          addBox(0, 4.2, z, W, 0.35, 0.35, this.matDarkWood);
        }
        // Minecart tracks
        addBox(-0.65, 0.04, -L / 2, 0.1, 0.08, L, this.matMetal);
        addBox(0.65, 0.04, -L / 2, 0.1, 0.08, L, this.matMetal);
        // Parked minecart on side
        addBox(1.8, 0.55, -9, 1.2, 1.1, 1.8, this.matMetal, true);
        addCloset(-2.4, -7.5, Math.PI / 2);
        addCloset(2.4, -13.5, -Math.PI / 2);
      } else {
        // Roomy halls: a row of wardrobes down BOTH walls (more places to hide for big parties)
        for (let zc = -4.0; zc > -L + 2.6; zc -= 4.0) {
          addCloset(-halfW + 0.85, zc, Math.PI / 2);
          addCloset(halfW - 0.85, zc, -Math.PI / 2);
        }
        for (let zd = -6.0; zd > -L + 2.6; zd -= 8.0) {
          addDresser(-halfW + 0.6, zd, Math.PI / 2, nextLoot);
          addDresser(halfW - 0.6, zd - 4.0, -Math.PI / 2, nextLoot);
        }
        addPainting(-halfW + 0.25, 2.25, -4.5, Math.PI / 2, eyePainting);
        addPainting(halfW - 0.25, 2.25, -9.0, -Math.PI / 2, eyePainting);

        // If locked_salon and somehow key not yet in drawer, put on small side table
        if (bp.isLocked && !keyPlacedInRoom) {
          addBox(-2.2, 0.45, -7.8, 1.1, 0.9, 1.1, this.matDarkWood, true);
          addKeyObject(-2.2, 0.94, -7.8, bp.exitDoorNumber);
          keyPlacedInRoom = true;
        }
      }

      // Lights along corridor
      addSconceOrCeilingLight(0, H - 0.35, -L * 0.3, 0xffd28a, 2.4, 16);
      addSconceOrCeilingLight(0, H - 0.35, -L * 0.72, 0xffd28a, 2.4, 16);
    }

    return {
      blueprint: bp,
      group,
      walkRects,
      colliders,
      crouchBeams,
      lights,
      interactives,
      closetWorldPositions,
      snareTraps,
    };
  }

  // =========================================================================
  // 3D ENTITY MODEL FACTORIES
  // =========================================================================

  public createRushMesh(): THREE.Group {
    const grp = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0x0b0b0e })
    );
    grp.add(core);
    // Distorted smoke rings
    for (let i = 0; i < 4; i++) {
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.95, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0x16161b, transparent: true, opacity: 0.65 })
      );
      puff.position.set((Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.2);
      grp.add(puff);
    }
    // Hollow glowing white eyes + wide gaping mouth
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), eyeMat);
    eyeL.position.set(-0.42, 0.25, 0.98);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), eyeMat);
    eyeR.position.set(0.42, 0.25, 0.98);
    const pupilL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    pupilL.position.set(-0.42, 0.25, 1.15);
    const pupilR = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    pupilR.position.set(0.42, 0.25, 1.15);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.45, 0.25), eyeMat);
    mouth.position.set(0, -0.35, 1.0);
    const light = new THREE.PointLight(0x94a3b8, 2.0, 12);
    grp.add(eyeL, eyeR, pupilL, pupilR, mouth, light);
    return grp;
  }

  public createAmbushMesh(): THREE.Group {
    const grp = new THREE.Group();
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(1.1, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0xd1fae5 })
    );
    head.scale.set(0.95, 1.28, 0.95);
    grp.add(head);

    const black = new THREE.MeshBasicMaterial({ color: 0x020617 });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), black);
    eyeL.position.set(-0.38, 0.34, 0.9);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), black);
    eyeR.position.set(0.38, 0.34, 0.9);
    const mouth = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.25, 0.85, 10), black);
    mouth.rotation.x = Math.PI / 2;
    mouth.position.set(0, -0.45, 0.88);
    const glow = new THREE.PointLight(0x34d399, 3.2, 16);
    grp.add(eyeL, eyeR, mouth, glow);
    return grp;
  }

  public createEyesMesh(): THREE.Group {
    const grp = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.7, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0x1e1b4b })
    );
    grp.add(core);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xc084fc });
    for (let i = 0; i < 14; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 14);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), eyeMat);
      eye.position.set(
        Math.sin(phi) * Math.cos(theta) * 0.82,
        Math.cos(phi) * 0.82,
        Math.sin(phi) * Math.sin(theta) * 0.82
      );
      grp.add(eye);
    }
    const glow = new THREE.PointLight(0x8b5cf6, 3.0, 12);
    grp.add(glow);
    return grp;
  }

  public createScreechMesh(): THREE.Group {
    const grp = new THREE.Group();
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0x09090b })
    );
    grp.add(sphere);
    const face = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xe5e7eb })
    );
    face.position.set(0, 0, 0.18);
    grp.add(face);
    const black = new THREE.MeshBasicMaterial({ color: 0x000000 });
    const eL = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), black);
    eL.position.set(-0.12, 0.08, 0.46);
    const eR = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), black);
    eR.position.set(0.12, 0.08, 0.46);
    const smile = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.08), black);
    smile.position.set(0, -0.1, 0.45);
    grp.add(eL, eR, smile);

    // Dark tentacles
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const tent = new THREE.Mesh(
        new THREE.ConeGeometry(0.08, 0.75, 6),
        new THREE.MeshBasicMaterial({ color: 0x09090b })
      );
      tent.position.set(Math.cos(ang) * 0.55, Math.sin(ang) * 0.55, 0);
      tent.rotation.z = ang - Math.PI / 2;
      grp.add(tent);
    }
    return grp;
  }

  public createFigureMesh(): THREE.Group {
    const grp = new THREE.Group();
    const flesh = new THREE.MeshStandardMaterial({ color: 0x6b1414, roughness: 0.75 });
    const bone = new THREE.MeshStandardMaterial({ color: 0xd6c7b2, roughness: 0.6 });

    // Torso & exposed ribs
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.45, 1.15, 6, 10), flesh);
    torso.position.set(0, 1.95, 0);
    grp.add(torso);

    for (let r = 0; r < 4; r++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.045, 6, 12), bone);
      rib.rotation.x = Math.PI / 2;
      rib.position.set(0, 1.65 + r * 0.22, 0);
      grp.add(rib);
    }

    // Long slender legs
    const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 1.1, 6, 8), flesh);
    legL.position.set(-0.26, 0.72, 0);
    const legR = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 1.1, 6, 8), flesh);
    legR.position.set(0.26, 0.72, 0);
    grp.add(legL, legR);

    // Long arms
    const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 1.2, 6, 8), flesh);
    armL.position.set(-0.62, 1.75, 0.15);
    armL.rotation.z = 0.16;
    const armR = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 1.2, 6, 8), flesh);
    armR.position.set(0.62, 1.75, 0.15);
    armR.rotation.z = -0.16;
    grp.add(armL, armR);

    // Iconic blind gaping circular mouth head!
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 12), flesh);
    head.position.set(0, 2.95, 0);
    grp.add(head);

    const maw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.22, 0.26, 12),
      new THREE.MeshBasicMaterial({ color: 0x050202 })
    );
    maw.rotation.x = Math.PI / 2;
    maw.position.set(0, 2.95, 0.34);
    grp.add(maw);

    // Teeth ring around maw
    for (let t = 0; t < 10; t++) {
      const ang = (t / 10) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 4), bone);
      tooth.position.set(Math.cos(ang) * 0.28, 2.95 + Math.sin(ang) * 0.28, 0.44);
      tooth.rotation.z = ang + Math.PI / 2;
      grp.add(tooth);
    }

    const aura = new THREE.PointLight(0x991b1b, 1.5, 9);
    aura.position.set(0, 2.4, 0.4);
    grp.add(aura);

    return grp;
  }

  public createSeekMesh(): THREE.Group {
    const grp = new THREE.Group();
    const goo = new THREE.MeshStandardMaterial({ color: 0x050507, roughness: 0.25, metalness: 0.35 });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.95, 6, 10), goo);
    torso.position.set(0, 1.55, 0);
    grp.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 12), goo);
    head.position.set(0, 2.38, 0);
    grp.add(head);

    // Single stark white cyclops eye!
    const eyeWhite = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    eyeWhite.scale.set(1.2, 0.8, 0.5);
    eyeWhite.position.set(0, 2.38, 0.27);
    const pupil = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x000000 })
    );
    pupil.position.set(0, 2.38, 0.34);
    grp.add(eyeWhite, pupil);

    const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.85, 6, 8), goo);
    legL.position.set(-0.2, 0.55, 0);
    const legR = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.85, 6, 8), goo);
    legR.position.set(0.2, 0.55, 0);
    const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.8, 6, 8), goo);
    armL.position.set(-0.46, 1.55, 0.25);
    armL.rotation.x = -0.6;
    const armR = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.8, 6, 8), goo);
    armR.position.set(0.46, 1.55, 0.25);
    armR.rotation.x = -0.6;
    grp.add(legL, legR, armL, armR);

    const redAura = new THREE.PointLight(0xdc2626, 2.0, 9);
    redAura.position.set(0, 2.0, 0.6);
    grp.add(redAura);

    return grp;
  }

  public createHaltMesh(): THREE.Group {
    const grp = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 });
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.85, 2.4, 12), mat);
    body.rotation.x = Math.PI;
    body.position.y = 1.6;
    grp.add(body);
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    eyeL.position.set(-0.24, 2.1, 0.55);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    eyeR.position.set(0.24, 2.1, 0.55);
    const light = new THREE.PointLight(0x22d3ee, 3.0, 12);
    light.position.y = 1.8;
    grp.add(eyeL, eyeR, light);
    return grp;
  }

  public disposeRoom(room: BuiltRoom): void {
    room.group.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) {
        (obj as THREE.Mesh).geometry.dispose();
      }
    });
  }
}
