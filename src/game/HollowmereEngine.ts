import * as THREE from 'three';
import { PROFILE_STORAGE_KEY, SERVER_URL_STORAGE_KEY } from '../config';
import { SoundEngine } from '../audio/SoundEngine';
import { NetClient, NetStatus } from '../net/NetClient';
import {
  BookClue,
  BreakerPuzzleState,
  ChatLine,
  DeathReport,
  EntityId,
  FeedLine,
  FloorMode,
  GamePhase,
  GameSettings,
  HudSnapshot,
  InventorySlot,
  ItemType,
  LibraryPuzzleState,
  LibrarySymbol,
  PartyMemberView,
  PartyView,
  PingView,
  PlayerRole,
  RoomBrowserEntry,
  SaveProfile,
  VictoryReport,
} from '../types/game';
import { EntityEvent, EntityManager, EntitySnap, TargetInfo } from './EntityManager';
import { GUIDANCE, ITEM_DEFINITIONS } from './ItemDefinitions';
import { RemotePlayers, RemoteState } from './RemotePlayers';
import { BuiltRoom, InteractiveHandle, RoomBuilder3D } from './RoomBuilder3D';
import { RoomGenerator } from './RoomGenerator';
import { breakerPatternFor, seedRoomRng, subRng } from './Rng';
import { ROLE_INFO } from './Roles';

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------

const DEFAULT_PROFILE: SaveProfile = {
  tokens: 150,
  deaths: 0,
  wins: 0,
  bestDoor: 0,
  badges: [],
  entitiesEncountered: [],
  name: '',
  role: 'runner',
};

const FLOOR_CONFIG: Record<FloorMode, { startDoor: number; targetDoor: number; requiresPower: boolean; label: string }> = {
  hotel: { startDoor: 0, targetDoor: 100, requiresPower: true, label: 'Hollowmere Inn' },
  library_practice: { startDoor: 48, targetDoor: 51, requiresPower: false, label: 'The Archive' },
  greenhouse_practice: { startDoor: 88, targetDoor: 100, requiresPower: true, label: 'The Conservatory' },
  door100_practice: { startDoor: 98, targetDoor: 100, requiresPower: true, label: 'The Dynamo Room' },
  mines_preview: { startDoor: 100, targetDoor: 115, requiresPower: false, label: 'The Deepworks' },
};

const LIBRARY_SYMBOLS: LibrarySymbol[] = ['circle', 'triangle', 'square', 'diamond', 'star'];
const EMOTE_IDS = ['wave', 'point', 'shrug', 'dance'];
const EMOTE_LABEL: Record<string, string> = { wave: 'waves', point: 'points', shrug: 'shrugs', dance: 'dances' };
const AVATAR_COLORS = ['#fbbf24'];

interface WorldEvt {
  action: string;
  roomIdx: number;
  objId: string;
  by: string;
  byName?: string;
  data?: Record<string, unknown>;
}

interface RosterEntry {
  id: string;
  name: string;
  color: string;
  role: PlayerRole;
  alive: boolean;
  state: RemoteState | null;
}

interface RunInfo {
  seed: number;
  floorMode: FloorMode;
  startDoor: number;
  targetDoor: number;
  requiresPower: boolean;
  hostId: string;
}

// -----------------------------------------------------------------------------
// Helpers: deterministic puzzle data derived from the shared seed
// -----------------------------------------------------------------------------

function createLibraryState(seed: number): LibraryPuzzleState {
  const r = subRng(seed, 0x51);
  const syms = [...LIBRARY_SYMBOLS];
  for (let i = syms.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [syms[i], syms[j]] = [syms[j], syms[i]];
  }
  const code = syms.map(() => Math.floor(r() * 10));
  const books: BookClue[] = syms.map((sym, i) => ({ id: `b_${i}`, symbol: sym, digit: code[i], collected: false }));
  for (let j = 0; j < 3; j++) {
    books.push({ id: `b_${5 + j}`, symbol: syms[j], digit: code[j], collected: false });
  }
  for (let i = books.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [books[i], books[j]] = [books[j], books[i]];
  }
  return { code, orderSymbols: syms, books, hasPaper: false, unlocked: false };
}

function forwardOf(yaw: number, pitch: number): THREE.Vector3 {
  return new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
}

function verbFor(action: string): string {
  switch (action) {
    case 'drawer':
      return 'searched a drawer';
    case 'key':
      return 'grabbed a key';
    case 'book':
      return 'pulled a clue book from the shelves';
    case 'paper':
      return 'read the cipher sheet';
    case 'switch':
      return 'flipped a circuit switch';
    case 'lever':
      return 'pulled the boiler lever';
    case 'shop':
      return 'bought from Mr. Tallow';
    case 'unlock':
      return 'unlocked a door';
    default:
      return 'did something';
  }
}

// -----------------------------------------------------------------------------
// Engine
// -----------------------------------------------------------------------------

export class HollowmereEngine {
  private container: HTMLElement;
  private onHudUpdate: (hud: HudSnapshot) => void;
  private onProfileUpdate: (profile: SaveProfile) => void;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private sound = new SoundEngine();
  private generator = new RoomGenerator();
  private builder = new RoomBuilder3D();
  private entities: EntityManager;
  private remote: RemotePlayers;
  private net = new NetClient();

  private ambientLight: THREE.AmbientLight;
  private playerSpotLight: THREE.SpotLight;
  private playerSpotTarget: THREE.Object3D;
  private playerPointLight: THREE.PointLight;
  private rainGroup: THREE.Group;

  private profile: SaveProfile;
  private settings: GameSettings = {
    masterVolume: 0.7,
    mouseSensitivity: 1.0,
    mouseSmoothing: 0.3,
    fov: 75,
    pointerLockEnabled: true,
  };
  private pendingGear: ItemType[] = [];
  private preRunPurchases: ItemType[] = [];

  // ---- identity / party ----
  private myId = 'solo';
  private myColor = AVATAR_COLORS[0];
  private identityName = 'Guest';
  private identityRole: PlayerRole = 'runner';
  private serverUrl = '';
  private netError: string | null = null;
  private roomCode: string | null = null;
  private hostId: string | null = null;
  private roomRunning = false;
  private roster = new Map<string, RosterEntry>();
  private roomBrowser: RoomBrowserEntry[] = [];
  private feed: FeedLine[] = [];
  private chat: ChatLine[] = [];
  private pingList: { id: number; pos: THREE.Vector3; label: string; color: string; until: number }[] = [];
  private pendingEvents: EntityEvent[] = [];
  private chatOpen = false;
  private emoteIdx = 0;
  private abilityCd = 0;
  private senseTimer = 0;
  private runnerBoostTimer = 0;
  private feedCounter = 1;
  private chatCounter = 1;
  private pingCounter = 1;
  private stateAccum = 0;
  private entityAccum = 0;

  // ---- run ----
  private phase: GamePhase = 'lobby';
  private floorMode: FloorMode = 'hotel';
  private run: RunInfo | null = null;
  private rooms: BuiltRoom[] = [];
  private activeRoomIdx = 0;
  private currentDoor = 0;
  private targetDoor = 100;
  private requestedDoors = new Set<number>();
  private hp = 100;
  private maxHp = 100;
  private stamina = 100;
  private gold = 0;
  private tokensRun = 0;
  private elapsedSeconds = 0;
  private roomIdleTimer = 0;
  private beaconHint: string | null = null;
  private beaconSpawned = false;
  private tutorialMessage: string | null = null;
  private subtitleText: string | null = null;
  private subtitleTimer = 0;
  private damageFlashTimer = 0;
  private charmFlashTimer = 0;
  private snarePinnedTimer = 0;
  private speedBoostTimer = 0;
  private lightFlickerTimer = 0;
  private headBobPhase = 0;
  private stepDistAccum = 0;

  // ---- player ----
  private playerPos = new THREE.Vector3(0, 1.65, -2.6);
  private isCrouching = false;
  private isSprinting = false;
  private isHiding = false;
  private hidingExit = new THREE.Vector3();
  private inventory: (InventorySlot | null)[] = [null, null, null, null, null, null];
  private selectedSlot = 0;
  private activeLightOn = false;

  // heartbeat minigame (Warden)
  private heartbeatActive = false;
  private heartbeatPrompt: 'Q' | 'E' | null = null;
  private heartbeatWindow = 0;
  private heartbeatBeats = 0;
  private heartbeatTimer = 0;
  private heartbeatCooldown = 0;

  // ---- puzzles (state shared via server echoes) ----
  private libraryState: LibraryPuzzleState = { code: [0, 0, 0, 0, 0], orderSymbols: [], books: [], hasPaper: false, unlocked: false };
  private breakerState: BreakerPuzzleState = {
    switchesRequired: 10,
    switchesCollected: 0,
    stage: 1,
    targetPattern: Array(10).fill(false),
    playerPattern: Array(10).fill(false),
    powered: false,
  };
  // solo-mode authority (mirrors server rules when not in a room)
  private localUsed = new Set<string>();
  private localPartyRoom = 0;
  private localBreaker: { stage: number; player: boolean[] } = { stage: 1, player: Array(10).fill(false) };
  private localPowered = false;

  private interactPrompt: string | null = null;
  private hoveredInteractive: InteractiveHandle | null = null;
  private hoveredRoom: BuiltRoom | null = null;
  private deathReport: DeathReport | null = null;
  private victoryReport: VictoryReport | null = null;
  private elevatorProgress = 0;
  private elevatorMessage = '';
  private elevatorTimer = 0;
  private swingingDoors: { pivot: THREE.Object3D; targetRot: number }[] = [];

  // ---- input & camera ----
  private keys = new Set<string>();
  private pointerLocked = false;
  private pointerLockFailed = false;
  private lastLockAttempt = 0;
  private isDraggingLook = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private targetYaw = 0;
  private targetPitch = 0;
  private yaw = 0;
  private pitch = 0;
  private lookVelX = 0;
  private lookVelY = 0;
  private camRoll = 0;
  private strafeLean = 0;
  private currentFov = 75;
  private smoothForward = new THREE.Vector3(0, 0, -1);

  // ---- loop ----
  private animFrameId = 0;
  private lastTime = performance.now();
  private hudSyncAccum = 0;
  private destroyed = false;
  private lobbyTime = 0;

  constructor(
    container: HTMLElement,
    onHudUpdate: (hud: HudSnapshot) => void,
    onProfileUpdate: (profile: SaveProfile) => void
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onProfileUpdate = onProfileUpdate;
    this.profile = this.loadProfile();
    this.identityName = this.profile.name || 'Guest';
    this.identityRole = this.profile.role || 'runner';
    try {
      this.serverUrl = localStorage.getItem(SERVER_URL_STORAGE_KEY) || '';
    } catch {
      this.serverUrl = '';
    }
    this.onProfileUpdate({ ...this.profile });

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x050406);
    this.scene.fog = new THREE.FogExp2(0x070609, 0.036);

    this.camera = new THREE.PerspectiveCamera(this.settings.fov, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 90);
    this.currentFov = this.settings.fov;

    this.ambientLight = new THREE.AmbientLight(0x2a2433, 0.28);
    this.scene.add(this.ambientLight);

    this.playerSpotLight = new THREE.SpotLight(0xeef6ff, 0, 30, 0.46, 0.45, 1.3);
    this.playerSpotTarget = new THREE.Object3D();
    this.scene.add(this.playerSpotLight, this.playerSpotTarget);
    this.playerSpotLight.target = this.playerSpotTarget;

    this.playerPointLight = new THREE.PointLight(0xffa952, 0, 11, 1.5);
    this.scene.add(this.playerPointLight);

    this.rainGroup = this.createRainParticles();
    this.rainGroup.visible = false;
    this.scene.add(this.rainGroup);

    this.remote = new RemotePlayers(this.scene);
    this.entities = new EntityManager(this.scene, this.builder, this.sound);
    this.entities.setCallbacks({
      getTargets: () => this.getTargets(),
      damage: (id, amt, src) => this.routeDamage(id, amt, src),
      eject: (id) => this.routeEject(id),
      forceOpen: (roomIdx) => {
        if (roomIdx === this.activeDoor()) this.sendWorld('door', roomIdx, '');
      },
      encountered: (id) => this.recordEntitySeen(id),
    });

    this.setupNetHandlers();
    this.bindEvents();
    this.buildLobbyBackdrop();
    this.syncHud();
    this.loop();
  }

  // ===========================================================================
  // PUBLIC API (used by React)
  // ===========================================================================

  public getSettings(): GameSettings {
    return { ...this.settings };
  }

  public updateSettings(partial: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...partial };
    this.sound.setVolume(this.settings.masterVolume);
    this.currentFov = this.settings.fov;
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();
  }

  public setPendingGear(items: ItemType[]): void {
    this.pendingGear = [...items];
  }

  public setIdentity(name: string, role: PlayerRole): void {
    this.identityName = (name.trim() || 'Guest').slice(0, 16);
    this.identityRole = role;
    this.profile.name = this.identityName;
    this.profile.role = role;
    this.saveProfile();
    if (this.net.isOpen) this.net.send('hello', { name: this.identityName, role });
    this.syncHud();
  }

  public connectServer(url: string): void {
    this.serverUrl = url.trim();
    try {
      localStorage.setItem(SERVER_URL_STORAGE_KEY, this.serverUrl);
    } catch {
      // ignore
    }
    this.net.connect(this.serverUrl);
    this.syncHud();
  }

  public disconnectServer(): void {
    this.net.close();
    this.roomCode = null;
    this.hostId = null;
    this.roomRunning = false;
    this.roster.clear();
    this.remote.clear();
    this.myId = 'solo';
    this.syncHud();
  }

  public createRoom(): void {
    this.netError = null;
    this.net.send('room:create');
  }

  public joinRoom(code: string): void {
    this.netError = null;
    this.net.send('room:join', { code: code.trim().toUpperCase() });
  }

  public leaveRoom(): void {
    this.net.send('room:leave');
  }

  public refreshRooms(): void {
    this.net.send('rooms:list');
  }

  public get isHost(): boolean {
    return !this.roomCode || this.hostId === this.myId;
  }

  /** Lobby "Enter Elevator": online host starts the party run, otherwise a solo run. */
  public startRunFromLobby(floorMode: FloorMode): void {
    this.sound.init();
    if (this.roomCode) {
      if (!this.isHost) {
        this.netError = 'Only the room host can start the run.';
        this.syncHud();
        return;
      }
      this.net.send('run:start', { floorMode });
      return;
    }
    this.startSoloRun(floorMode);
  }

  private startSoloRun(floorMode: FloorMode): void {
    const cfg = FLOOR_CONFIG[floorMode];
    this.beginRun({
      seed: (Math.random() * 0xffffffff) >>> 0,
      floorMode,
      startDoor: cfg.startDoor,
      targetDoor: cfg.targetDoor,
      requiresPower: cfg.requiresPower,
      hostId: this.myId,
    });
  }

  public pauseGame(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.keys.clear();
      this.exitPointerLockSafe();
      this.syncHud();
    }
  }

  public resumeGame(): void {
    if (this.phase === 'paused' || this.phase === 'padlock_puzzle' || this.phase === 'breaker_puzzle') {
      this.phase = 'playing';
      this.requestPointerLockSafe();
      this.syncHud();
    }
  }

  public returnToLobby(): void {
    this.entities.reset();
    this.remote.clear();
    this.sound.setRainIntensity(0);
    this.exitPointerLockSafe();
    this.chatOpen = false;
    this.phase = 'lobby';
    this.buildLobbyBackdrop();
    this.syncHud();
  }

  public submitLibraryCode(digits: number[]): boolean {
    const target = this.libraryState.code;
    const match = digits.length === 5 && digits.every((d, i) => d === target[i]);
    if (!match) {
      this.sound.playLockedDoor();
      return false;
    }
    this.libraryState.unlocked = true;
    this.sound.playUnlock();
    this.awardBadge('Archivist');
    const room = this.rooms[this.activeRoomIdx];
    const door = room?.interactives.find((i) => i.kind === 'exit_door' && i.locked);
    if (room && door) {
      this.sendUnlockAndOpen(room, door);
    }
    this.resumeGame();
    this.showSubtitle('The archive padlock springs open!', 3.5);
    return true;
  }

  public toggleBreakerSwitch(index: number): void {
    if (this.phase !== 'breaker_puzzle' || this.breakerState.powered) return;
    this.sound.playToggleClick();
    this.sendWorld('breaker-toggle', 0, '', { index });
  }

  public selectSlot(slotIdx: number): void {
    if (slotIdx < 0 || slotIdx >= 6) return;
    this.selectedSlot = slotIdx;
    this.sound.playToggleClick();
    const item = this.inventory[slotIdx];
    if (!item || (item.type !== 'flashlight' && item.type !== 'lighter' && item.type !== 'candle')) {
      this.activeLightOn = false;
    }
    this.syncHud();
  }

  public useHeldItem(): void {
    if (this.phase !== 'playing') return;
    const slot = this.getHeldSlot();
    if (!slot) return;

    if (slot.type === 'flashlight' || slot.type === 'lighter' || slot.type === 'candle') {
      if (slot.charge <= 0) {
        this.showSubtitle(`${slot.name} is empty!`, 1.8);
        return;
      }
      this.activeLightOn = !this.activeLightOn;
      this.sound.playToggleClick();
      this.syncHud();
      return;
    }

    if (slot.type === 'vitamins') {
      this.speedBoostTimer = 10;
      this.hp = Math.min(this.maxHp, this.hp + 12);
      this.stamina = 100;
      this.sound.playPickup('item');
      this.showSubtitle('Stimulant Tonic kicked in! Speed boost!', 2.2);
      this.consumeHeldItem();
      return;
    }

    if (slot.type === 'bandage') {
      if (this.hp >= this.maxHp) {
        this.showSubtitle('Health is already full.', 1.5);
        return;
      }
      this.hp = Math.min(this.maxHp, this.hp + 35);
      this.sound.playPickup('item');
      this.showSubtitle('Applied a Bandage Pack (+35 HP).', 2.0);
      this.consumeHeldItem();
    }
  }

  public setChatOpen(open: boolean): void {
    this.chatOpen = open;
    this.keys.clear();
    if (open) this.exitPointerLockSafe();
    else if (this.phase === 'playing') this.requestPointerLockSafe();
    this.syncHud();
  }

  public sendChat(text: string): void {
    const clean = text.trim().slice(0, 160);
    if (!clean) return;
    if (this.net.isOpen && this.roomCode) {
      this.net.send('chat', { text: clean });
    } else {
      this.pushChat({ name: this.identityName, color: this.myColor, text: clean, self: true });
    }
  }

  public tryInteract(): void {
    if (this.phase !== 'playing' || this.chatOpen) return;

    if (this.isHiding) {
      this.exitCloset(false);
      return;
    }

    const h = this.hoveredInteractive;
    const room = this.hoveredRoom;
    if (!h || !room) return;

    switch (h.kind) {
      case 'bell':
        this.sound.playBell();
        this.showSubtitle('The front bell rings across the Foyer. Somewhere, something answers.', 2.4);
        this.sendPing('The bell', true);
        break;

      case 'closet': {
        if (!h.closetInsidePos || !h.closetExitPos) return;
        this.isHiding = true;
        this.isCrouching = false;
        this.playerPos.copy(h.closetInsidePos);
        this.playerPos.y = 1.55;
        this.hidingExit.copy(h.closetExitPos);
        this.targetYaw = h.closetFaceYaw ?? this.targetYaw;
        this.yaw = this.targetYaw;
        this.targetPitch = 0;
        this.pitch = 0;
        this.sound.playDoorOpen();
        break;
      }

      case 'drawer': {
        if (h.used) {
          this.showSubtitle('The drawer is empty.', 1.2);
          return;
        }
        if (this.needsSlot(h) && this.inventory.every((s) => s !== null)) {
          this.showSubtitle('Inventory full. Drop or use something first.', 2.0);
          return;
        }
        this.sendWorld('drawer', room.blueprint.doorIndex, h.id);
        break;
      }

      case 'key_pickup': {
        if (h.used) return;
        if (this.inventory.every((s) => s !== null)) {
          this.showSubtitle('Inventory full!', 1.8);
          return;
        }
        this.sendWorld('key', room.blueprint.doorIndex, h.id);
        break;
      }

      case 'lever': {
        if (h.used) return;
        this.sendWorld('lever', room.blueprint.doorIndex, h.id);
        break;
      }

      case 'book': {
        if (h.used) return;
        this.sendWorld('book', room.blueprint.doorIndex, h.id);
        break;
      }

      case 'cipher_paper': {
        if (h.used) return;
        this.sendWorld('paper', room.blueprint.doorIndex, h.id);
        break;
      }

      case 'shop_item': {
        if (h.used || !h.shopItem || h.shopCost === undefined) return;
        if (this.gold < h.shopCost) {
          this.sound.playLockedDoor();
          this.showSubtitle(`Mr. Tallow: "That costs ${h.shopCost} gold, friend."`, 2.2);
          return;
        }
        if (this.inventory.every((s) => s !== null)) {
          this.showSubtitle('Inventory full!', 1.8);
          return;
        }
        this.sendWorld('shop', room.blueprint.doorIndex, h.id);
        break;
      }

      case 'breaker_switch': {
        if (h.used) return;
        this.sendWorld('switch', room.blueprint.doorIndex, h.id);
        break;
      }

      case 'breaker_box': {
        const collected = this.countBreakerSwitches(room);
        if (collected < 10) {
          this.sound.playLockedDoor();
          this.showSubtitle(`The circuit panel needs all 10 switches (${collected}/10).`, 2.6);
          return;
        }
        if (this.breakerState.powered) {
          this.showSubtitle('Power is already on. Get to the Service Lift!', 2.2);
          return;
        }
        this.phase = 'breaker_puzzle';
        this.keys.clear();
        this.exitPointerLockSafe();
        this.syncHud();
        break;
      }

      case 'elevator_escape': {
        if (!this.breakerState.powered) {
          this.sound.playLockedDoor();
          this.showSubtitle('The Service Lift is dead. Restore power at the circuit panel first.', 2.6);
          return;
        }
        this.sendWorld('escape', room.blueprint.doorIndex, h.id);
        break;
      }

      case 'dupe_door': {
        h.used = true;
        this.recordEntitySeen('mimic');
        this.sound.playJumpscare();
        this.applyDamage(35, 'mimic');
        this.showSubtitle('That was the Mimic Door! Read the plaque carefully next time.', 2.8);
        break;
      }

      case 'exit_door': {
        if (room.gateLocked) {
          this.sound.playLockedDoor();
          this.showSubtitle('An iron gate blocks the way. Someone must pull the boiler lever.', 2.5);
          return;
        }
        if (h.used) return;

        if (h.doorNumber === 50 && h.locked && !this.libraryState.unlocked) {
          this.phase = 'padlock_puzzle';
          this.keys.clear();
          this.exitPointerLockSafe();
          this.syncHud();
          return;
        }

        if (h.locked) {
          const held = this.getHeldSlot();
          if (held?.type === 'lockpick') {
            this.consumeHeldItem();
            this.sendUnlockAndOpen(room, h);
            return;
          }
          const keyIdx = this.inventory.findIndex((s) => s?.type === 'key' && s.keyDoorNumber === h.doorNumber);
          if (keyIdx !== -1) {
            this.inventory[keyIdx] = null;
            this.sendUnlockAndOpen(room, h);
            return;
          }
          this.sound.playLockedDoor();
          this.showSubtitle(`Locked. Find the key for Door ${String(h.doorNumber).padStart(4, '0')}.`, 2.4);
          return;
        }

        this.sendWorld('door', room.blueprint.doorIndex, h.id);
        break;
      }
    }
  }

  // ===========================================================================
  // ROLE ABILITY, PINGS, GIFTS, EMOTES  (multiplayer interactions)
  // ===========================================================================

  public useAbility(): void {
    if (this.phase !== 'playing') return;
    if (this.abilityCd > 0) {
      this.showSubtitle(`${ROLE_INFO[this.identityRole].ability} recharging (${Math.ceil(this.abilityCd)}s)`, 1.4);
      return;
    }
    const role = this.identityRole;
    const info = ROLE_INFO[role];

    switch (role) {
      case 'runner':
        this.runnerBoostTimer = 4;
        this.stamina = 100;
        this.abilityCd = info.cooldown;
        this.showSubtitle('Second Wind! Full speed for 4 seconds.', 2.0);
        this.broadcastFeed(`${this.identityName} used Second Wind`);
        break;

      case 'medic': {
        const ally = this.nearestAlly(3.5);
        if (ally) {
          this.net.send('ability', { kind: 'heal', targetId: ally.id });
          this.abilityCd = info.cooldown;
          this.showSubtitle(`Field Dressing on ${ally.name}!`, 2.0);
        } else {
          this.hp = Math.min(this.maxHp, this.hp + 15);
          this.abilityCd = info.cooldown;
          this.showSubtitle('No teammate nearby. You patch yourself up (+15 HP).', 2.2);
          this.broadcastFeed(`${this.identityName} patched themself up`);
        }
        break;
      }

      case 'locksmith': {
        const room = this.rooms[this.activeRoomIdx];
        const door = room?.interactives.find(
          (i) => i.kind === 'exit_door' && i.locked && !i.used && this.distTo(i.mesh) < 3.5
        );
        if (door && room) {
          this.abilityCd = info.cooldown;
          this.sendUnlockAndOpen(room, door);
          this.broadcastFeed(`${this.identityName} picked a lock`);
        } else {
          this.showSubtitle('No locked door within reach.', 1.8);
        }
        break;
      }

      case 'lookout':
        this.senseTimer = 7;
        this.abilityCd = info.cooldown;
        this.showSubtitle('Sense Radar online for 7 seconds.', 2.0);
        break;
    }
    this.syncHud();
  }

  public pingWorld(): void {
    if (this.phase !== 'playing') return;
    const forward = forwardOf(this.yaw, this.pitch);
    const raycaster = new THREE.Raycaster(this.camera.position.clone(), forward, 0.1, 26);
    const room = this.rooms[this.activeRoomIdx];
    let point = this.camera.position.clone().addScaledVector(forward, 8);
    if (room) {
      const hits = raycaster.intersectObject(room.group, true);
      if (hits.length > 0) point = hits[0].point.clone();
    }
    this.sendPing('Here!', false, point);
  }

  private sendPing(label: string, world = false, at?: THREE.Vector3): void {
    const p = at ?? this.playerPos.clone().addScaledVector(forwardOf(this.yaw, 0), 3);
    if (world) p.copy(this.rooms[this.activeRoomIdx]?.blueprint.worldOrigin ?? p);
    if (this.net.isOpen && this.roomCode) {
      this.net.send('ping', { x: p.x, y: p.y, z: p.z, label });
    } else {
      this.addPing(this.myId, this.identityName, this.myColor, p, label);
    }
    this.sound.playPingChime();
  }

  public giveSelectedItem(): void {
    if (this.phase !== 'playing') return;
    const item = this.inventory[this.selectedSlot];
    if (!item) {
      this.showSubtitle('Select an item in your hotbar to give it away.', 1.8);
      return;
    }
    const ally = this.nearestAlly(3.5);
    if (!ally) {
      this.showSubtitle('No teammate within 3.5m.', 1.8);
      return;
    }
    this.net.send('give', {
      targetId: ally.id,
      item: { type: item.type, charge: item.charge, maxCharge: item.maxCharge, keyDoorNumber: item.keyDoorNumber },
    });
    this.inventory[this.selectedSlot] = null;
    this.activeLightOn = false;
    this.showSubtitle(`Gave ${item.name} to ${ally.name}.`, 2.0);
    this.broadcastFeed(`${this.identityName} gave ${item.name} to ${ally.name}`);
    this.sound.playPickup('item');
    this.syncHud();
  }

  public sendEmote(): void {
    const emote = EMOTE_IDS[this.emoteIdx % EMOTE_IDS.length];
    this.emoteIdx++;
    if (this.net.isOpen && this.roomCode) this.net.send('emote', { emote });
    else this.broadcastFeed(`${this.identityName} ${EMOTE_LABEL[emote]}`);
    this.showSubtitle(`You ${EMOTE_LABEL[emote]}.`, 1.2);
  }

  public dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.animFrameId);
    this.net.close();
    this.removeEvents();
    this.clearRooms();
    this.entities.reset();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  // ===========================================================================
  // NETWORK
  // ===========================================================================

  private setupNetHandlers(): void {
    this.net.onStatus((status: NetStatus, error: string | null) => {
      this.netError = error;
      if (status === 'online') {
        this.netError = null;
        this.net.send('hello', { name: this.identityName, role: this.identityRole });
      }
      if (status === 'offline' || status === 'error') {
        if (this.roomCode) {
          this.roomCode = null;
          this.hostId = null;
          this.roster.clear();
          this.remote.clear();
          this.myId = 'solo';
          if (this.phase === 'playing' || this.phase === 'paused') {
            this.showSubtitle('Lost connection to the party. Continuing solo.', 3);
          }
        }
      }
      this.syncHud();
    });

    this.net.on('welcome', (m) => {
      this.myId = m.id;
      this.myColor = m.color || this.myColor;
      this.syncHud();
    });
    this.net.on('hello:ok', () => this.syncHud());
    this.net.on('room:joined', (m) => {
      this.roomCode = m.code;
      this.netError = null;
      this.syncHud();
    });
    this.net.on('room:left', () => {
      this.roomCode = null;
      this.hostId = null;
      this.roster.clear();
      this.remote.clear();
      this.syncHud();
    });
    this.net.on('room:state', (m) => this.applyRoomState(m.room));
    this.net.on('rooms:list', (m) => {
      this.roomBrowser = m.rooms ?? [];
      this.syncHud();
    });
    this.net.on('error', (m) => {
      this.netError = m.message;
      this.showSubtitle(m.message, 3);
      this.syncHud();
    });
    this.net.on('run:start', (m) => {
      this.hostId = m.hostId;
      this.beginRun({
        seed: m.seed,
        floorMode: m.floorMode,
        startDoor: m.startDoor,
        targetDoor: m.targetDoor,
        requiresPower: m.requiresPower,
        hostId: m.hostId,
      });
    });
    this.net.on('run:ended', (m) => {
      this.roomRunning = false;
      if (this.phase === 'playing' || this.phase === 'paused' || this.phase === 'breaker_puzzle' || this.phase === 'padlock_puzzle') {
        this.showSubtitle(m.reason === 'wiped' ? 'The whole party has fallen.' : 'The run has ended.', 3.5);
        this.returnToLobby();
      }
      this.syncHud();
    });
    this.net.on('state', (m) => this.applyRemoteState(m as RemoteState));
    this.net.on('player:left', (m) => {
      this.roster.delete(m.id);
      this.remote.remove(m.id);
      this.broadcastFeed(`${m.name} left the party`);
      this.syncHud();
    });
    this.net.on('player:joined', (m) => this.broadcastFeed(`${m.name} joined the party`));
    this.net.on('player:died', (m) => {
      const r = this.roster.get(m.id);
      if (r) r.alive = false;
      this.broadcastFeed(`${m.name} has fallen`, '#fca5a5');
      this.syncHud();
    });
    this.net.on('host:changed', (m) => {
      const wasHost = this.isHost;
      this.hostId = m.hostId;
      if (wasHost !== this.isHost) this.entities.reset();
      this.broadcastFeed(this.isHost ? 'You are now the party host (monster AI)' : 'Host changed', '#fde68a');
      this.syncHud();
    });
    this.net.on('world', (m) => this.handleWorld(m as WorldEvt & { partyRoom?: number }));
    this.net.on('world:reject', () => {
      /* another guest claimed it first */
    });
    this.net.on('entity:state', (m) => {
      if (this.isHost) return;
      this.entities.applySnapshot(m.list as EntitySnap[], m.hs ?? {});
      if (Array.isArray(m.events)) this.applyEntityEvents(m.events as EntityEvent[]);
    });
    this.net.on('entity:hit', (m) => this.applyDamage(Number(m.amount) || 0, m.source as EntityId));
    this.net.on('entity:eject', () => this.exitCloset(true));
    this.net.on('chat', (m) => {
      this.pushChat({ name: m.name, color: m.color, text: m.text, self: m.id === this.myId });
    });
    this.net.on('ping', (m) => {
      if (m.from === this.myId) return;
      this.addPing(m.from, m.name, m.color, new THREE.Vector3(m.x, m.y, m.z), 'Pinged here');
      this.sound.playPingChime();
    });
    this.net.on('emote', (m) => {
      if (m.from === this.myId) return;
      this.remote.showEmote(m.from, m.emote);
      this.broadcastFeed(`${m.name} ${EMOTE_LABEL[m.emote] ?? 'gestures'}`);
    });
    this.net.on('ability', (m) => {
      if (m.kind === 'heal' && m.targetId === this.myId) {
        this.hp = Math.min(this.maxHp, this.hp + (m.amount || 30));
        this.sound.playPickup('item');
        this.showSubtitle(`${m.fromName} patched you up (+${m.amount || 30} HP)!`, 2.4);
      }
      if (m.from !== this.myId) {
        const label = m.kind === 'heal' ? 'healed a teammate' : 'used an ability';
        this.broadcastFeed(`${m.fromName} ${label}`, '#86efac');
      }
    });
    this.net.on('give', (m) => {
      const it = m.item;
      if (!it || !it.type) return;
      if (this.addItemToInventory(it.type as ItemType, it.keyDoorNumber, it.charge)) {
        this.sound.playPickup('item');
        this.showSubtitle(`${m.fromName} gave you ${ITEM_DEFINITIONS[it.type as ItemType]?.name ?? 'an item'}!`, 2.4);
      }
    });
    this.net.on('disconnected', () => {
      /* status listener handles the UI */
    });
  }

  private applyRoomState(room: {
    code: string;
    hostId: string;
    running: boolean;
    members: { id: string; name: string; color: string; role: PlayerRole; alive: boolean }[];
  }): void {
    this.roomCode = room.code;
    this.hostId = room.hostId;
    this.roomRunning = room.running;
    const seen = new Set<string>();
    for (const m of room.members) {
      seen.add(m.id);
      const prev = this.roster.get(m.id);
      this.roster.set(m.id, {
        id: m.id,
        name: m.name,
        color: m.color,
        role: m.role,
        alive: m.alive,
        state: prev?.state ?? null,
      });
    }
    for (const id of [...this.roster.keys()]) {
      if (!seen.has(id)) {
        this.roster.delete(id);
        this.remote.remove(id);
      }
    }
    this.syncHud();
  }

  private applyRemoteState(s: RemoteState): void {
    const r = this.roster.get(s.id);
    if (!r) return;
    r.state = s;
    r.alive = s.al;
    this.remote.upsert({ ...s, role: r.role, name: r.name, color: r.color });
  }

  private routeDamage(targetId: string, amount: number, source: EntityId): void {
    if (targetId === this.myId) this.applyDamage(amount, source);
    else if (this.roomCode) this.net.send('entity:hit', { targetId, amount, source });
  }

  private routeEject(targetId: string): void {
    if (targetId === this.myId) this.exitCloset(true);
    else if (this.roomCode) this.net.send('entity:eject', { targetId });
  }

  /** Sends a world request. Solo runs use the local authority (same rules as the server). */
  private sendWorld(action: string, roomIdx: number, objId: string, data: Record<string, unknown> = {}): void {
    if (this.roomCode && this.net.isOpen) {
      this.net.send('world:req', { action, roomIdx, objId, data });
      return;
    }
    const verdict = this.localAuthority(action, roomIdx, objId, data);
    if (!verdict.accept) return;
    this.handleWorld({
      action,
      roomIdx,
      objId,
      by: this.myId,
      byName: this.identityName,
      data: verdict.data,
    });
  }

  private localAuthority(
    action: string,
    roomIdx: number,
    objId: string,
    data: Record<string, unknown>
  ): { accept: boolean; data: Record<string, unknown> } {
    const key = `${roomIdx}:${objId}`;
    if (action === 'door') {
      if (roomIdx === this.localPartyRoom) {
        this.localPartyRoom += 1;
        return { accept: true, data: { partyRoom: this.localPartyRoom } };
      }
      return { accept: false, data: {} };
    }
    if (action === 'escape') {
      const ok = this.localPowered || (this.run && !this.run.requiresPower && this.localPartyRoom >= this.run.targetDoor);
      return { accept: !!ok, data: {} };
    }
    if (action === 'breaker-toggle') {
      const idx = Number(data.index);
      if (this.localPowered || !Number.isInteger(idx)) return { accept: false, data: {} };
      this.localBreaker.player[idx] = !this.localBreaker.player[idx];
      return { accept: true, data: { index: idx, value: this.localBreaker.player[idx] } };
    }
    if (action === 'breaker-stage') {
      const stage = Number(data.stage);
      const target = breakerPatternFor(this.run?.seed ?? 0, this.localBreaker.stage);
      const matches = this.localBreaker.player.every((v, i) => v === target[i]);
      if (stage === this.localBreaker.stage + 1 && stage <= 3 && matches) {
        this.localBreaker.stage = stage;
        this.localBreaker.player = Array(10).fill(false);
        return { accept: true, data: { stage } };
      }
      return { accept: false, data: {} };
    }
    if (action === 'breaker-power') {
      const target = breakerPatternFor(this.run?.seed ?? 0, 3);
      const matches = this.localBreaker.player.every((v, i) => v === target[i]);
      if (this.localBreaker.stage === 3 && matches && !this.localPowered) {
        this.localPowered = true;
        return { accept: true, data: {} };
      }
      return { accept: false, data: {} };
    }
    if (OBJECT_ACTIONS_SOLO.has(action)) {
      if (this.localUsed.has(key)) return { accept: false, data: {} };
      this.localUsed.add(key);
      return { accept: true, data: {} };
    }
    return { accept: false, data: {} };
  }

  // ===========================================================================
  // WORLD EVENTS (authoritative echoes from the server, or solo authority)
  // ===========================================================================

  private handleWorld(evt: WorldEvt & { partyRoom?: number; powered?: boolean }): void {
    const byMe = evt.by === this.myId;
    const byName = byMe ? 'You' : evt.byName || 'A guest';

    switch (evt.action) {
      case 'door':
        this.applyDoorOpened(evt.roomIdx, byMe, byName);
        return;

      case 'escape':
        this.triggerVictory(byName);
        return;

      case 'breaker-toggle': {
        const idx = Number(evt.data?.index);
        if (Number.isInteger(idx)) this.breakerState.playerPattern[idx] = !!evt.data?.value;
        const stage = this.breakerState.stage;
        const matches = this.breakerState.playerPattern.every((v, i) => v === this.breakerState.targetPattern[i]);
        if (byMe && matches) {
          if (stage < 3) this.sendWorld('breaker-stage', 0, '', { stage: stage + 1 });
          else this.sendWorld('breaker-power', 0, '');
        }
        this.syncHud();
        return;
      }

      case 'breaker-stage': {
        const stage = Number(evt.data?.stage) || this.breakerState.stage + 1;
        this.breakerState.stage = stage;
        this.breakerState.targetPattern = breakerPatternFor(this.run?.seed ?? 0, stage);
        this.breakerState.playerPattern = Array(10).fill(false);
        this.showSubtitle(`Circuit stage ${stage} of 3 complete!`, 2.4);
        this.syncHud();
        return;
      }

      case 'breaker-power': {
        this.breakerState.powered = true;
        this.entities.setFrenzy(true);
        this.sound.playUnlock();
        this.showSubtitle('POWER RESTORED! The Warden is roused. Run for the Service Lift!', 5);
        this.broadcastFeed('The Dynamo Room hums to life!', '#fde68a');
        this.syncHud();
        return;
      }
    }

    const room = this.rooms.find((r) => r.blueprint.doorIndex === evt.roomIdx);
    if (!room) return;
    const h = room.interactives.find((i) => i.id === evt.objId);
    if (!h) return;

    this.markObject(h, room, evt.action);
    if (byMe) this.grantReward(h, room, evt.action);
    if (!byMe) this.broadcastFeed(`${byName} ${verbFor(evt.action)}`);
    this.syncHud();
  }

  private markObject(h: InteractiveHandle, room: BuiltRoom, action: string): void {
    switch (action) {
      case 'drawer':
        h.used = true;
        this.sound.playDrawer();
        if (h.drawerGroup) h.drawerGroup.position.z += 0.44;
        break;
      case 'key':
        h.used = true;
        h.mesh.visible = false;
        break;
      case 'book': {
        h.used = true;
        h.mesh.visible = false;
        const entry = this.libraryState.books.find((b) => b.id === h.bookId);
        if (entry) entry.collected = true;
        break;
      }
      case 'paper':
        h.used = true;
        this.libraryState.hasPaper = true;
        break;
      case 'switch':
        h.used = true;
        h.mesh.visible = false;
        break;
      case 'shop':
        h.used = true;
        h.mesh.visible = false;
        break;
      case 'lever':
        h.used = true;
        h.mesh.rotation.z = -0.6;
        room.gateLocked = false;
        if (room.gateMesh) room.gateMesh.position.y += 2.8;
        break;
      case 'unlock':
        h.locked = false;
        if (h.padlockMesh) h.padlockMesh.visible = false;
        break;
    }
  }

  private grantReward(h: InteractiveHandle, room: BuiltRoom, action: string): void {
    switch (action) {
      case 'drawer': {
        if (h.lootType === 'gold') {
          const amt = h.goldAmount || 10;
          this.gold += amt;
          this.sound.playPickup('gold');
          this.showSubtitle(`Found ${amt} gold.`, 1.8);
        } else if (h.lootType === 'key') {
          const doorNum = room.blueprint.exitDoorNumber;
          if (this.addItemToInventory('key', doorNum)) {
            this.sound.playPickup('key');
            this.showSubtitle(`Found the key for Door ${String(doorNum).padStart(4, '0')}!`, 2.4);
          }
        } else if (h.lootType === 'item' && h.lootItem) {
          if (this.addItemToInventory(h.lootItem)) {
            this.sound.playPickup('item');
            this.showSubtitle(`Found a ${ITEM_DEFINITIONS[h.lootItem].name}!`, 2.2);
          }
        } else if (h.lootType === 'timothy') {
          this.recordEntitySeen('pip');
          this.sound.playJumpscare();
          this.applyDamage(5, 'pip');
          this.showSubtitle('Pip the spider leaped out of the drawer (-5 HP)!', 2.2);
        } else {
          this.showSubtitle('Nothing but dust.', 1.2);
        }
        break;
      }
      case 'key': {
        const doorNum = h.doorNumber || room.blueprint.exitDoorNumber;
        if (this.addItemToInventory('key', doorNum)) {
          this.sound.playPickup('key');
          this.showSubtitle(`Picked up the key for Door ${String(doorNum).padStart(4, '0')}!`, 2.4);
        }
        break;
      }
      case 'lever':
        this.sound.playUnlock();
        this.showSubtitle('The boiler gate rattles open!', 2.4);
        break;
      case 'book': {
        this.sound.playPickup('item');
        const count = this.libraryState.books.filter((b) => b.collected).length;
        this.showSubtitle(`Clue book ${count}/8: ${(h.bookSymbol ?? 'circle').toUpperCase()} = ${h.bookDigit}`, 3.5);
        break;
      }
      case 'paper':
        this.sound.playDrawer();
        this.showSubtitle(`Cipher order: ${this.libraryState.orderSymbols.map((s) => s.toUpperCase()).join(' > ')}`, 5);
        break;
      case 'switch': {
        this.sound.playPickup('item');
        const count = this.countBreakerSwitches(room);
        this.showSubtitle(`Circuit switch (${count}/10)`, 2.2);
        break;
      }
      case 'shop': {
        if (!h.shopItem || h.shopCost === undefined) break;
        this.gold -= h.shopCost;
        if (this.addItemToInventory(h.shopItem)) {
          this.sound.playPickup('gold');
          this.showSubtitle(`Bought ${ITEM_DEFINITIONS[h.shopItem].name}. Mr. Tallow nods.`, 2.5);
        }
        break;
      }
      case 'unlock':
        this.sound.playUnlock();
        this.showSubtitle('Unlocked!', 1.6);
        break;
    }
  }

  private countBreakerSwitches(room: BuiltRoom): number {
    return room.interactives.filter((i) => i.kind === 'breaker_switch' && i.used).length;
  }

  private applyDoorOpened(roomIdx: number, byMe: boolean, byName: string): void {
    const r = this.rooms.find((x) => x.blueprint.doorIndex === roomIdx);
    if (r) {
      const door = r.interactives.find((i) => i.kind === 'exit_door');
      if (door && !door.used) {
        door.used = true;
        door.locked = false;
        if (door.padlockMesh) door.padlockMesh.visible = false;
        if (door.doorPivot) this.swingingDoors.push({ pivot: door.doorPivot, targetRot: 1.65 });
      }
    }
    if (roomIdx !== this.activeDoor()) return;
    this.advanceRoom(byMe, byName);
  }

  private advanceRoom(byMe: boolean, byName: string): void {
    const prevRoom = this.rooms[this.activeRoomIdx] || null;
    this.activeRoomIdx += 1;
    const newActive = this.rooms[this.activeRoomIdx];
    if (!newActive) return;
    this.currentDoor = newActive.blueprint.doorIndex;
    this.roomIdleTimer = 0;
    this.beaconHint = null;
    this.beaconSpawned = false;

    const tail = this.rooms[this.rooms.length - 1];
    if (tail === newActive && newActive.blueprint.template !== 'door100_electrical') {
      const next = this.buildRoomAt(
        newActive.blueprint.doorIndex + 1,
        newActive.blueprint.exitWorldPos,
        newActive.blueprint.exitWorldYaw
      );
      this.rooms.push(next);
    }

    while (this.activeRoomIdx > 1) {
      const old = this.rooms.shift();
      this.activeRoomIdx--;
      if (old) {
        this.scene.remove(old.group);
        this.builder.disposeRoom(old);
      }
    }

    this.sound.setRainIntensity(newActive.blueprint.rainIntensity);
    this.rainGroup.visible = newActive.blueprint.rainIntensity > 0;

    if (this.isHost) this.entities.onEnterRoom(newActive, prevRoom);

    const opened = prevRoom?.blueprint.exitDoorNumber ?? newActive.blueprint.doorIndex;
    this.broadcastFeed(`${byName} opened Door ${String(opened).padStart(4, '0')}`, byMe ? '#fde68a' : '#e2e8f0');

    if (byMe) {
      if (opened === 1) this.awardBadge('First Step');
      if (opened === 42) this.awardBadge('Into the Rain');
      if (opened === 38 || opened === 78) this.awardBadge('Chase Survivor');
      if (opened === 50) this.awardBadge('Archivist');
      if (opened % 5 === 0) this.tokensRun += 5;
      if (newActive.blueprint.doorIndex > this.profile.bestDoor) {
        this.profile.bestDoor = newActive.blueprint.doorIndex;
        this.saveProfile();
      }
      if (!this.run?.requiresPower && newActive.blueprint.doorIndex >= this.targetDoor) {
        this.sendWorld('escape', 0, '');
      }
    }

    if (newActive.blueprint.template === 'tallow_shop') {
      this.showSubtitle('Mr. Tallow\'s Sundries. Spend your gold before it gets dark.', 3);
    } else if (newActive.blueprint.template === 'greenhouse') {
      this.showSubtitle('The Conservatory. Stay together and watch the floor.', 3);
    }
    this.tutorialMessage = null;
  }

  private activeDoor(): number {
    return this.rooms[this.activeRoomIdx]?.blueprint.doorIndex ?? -1;
  }

  private sendUnlockAndOpen(room: BuiltRoom, h: InteractiveHandle): void {
    this.sendWorld('unlock', room.blueprint.doorIndex, h.id);
    this.sendWorld('door', room.blueprint.doorIndex, h.id);
  }

  private needsSlot(h: InteractiveHandle): boolean {
    return h.lootType === 'key' || h.lootType === 'item';
  }

  private applyEntityEvents(evs: EntityEvent[]): void {
    for (const ev of evs) {
      if (ev.t === 'flicker' && typeof ev.r === 'number') this.flickerRooms(ev.r);
      else if (ev.t === 'shatter' && typeof ev.r === 'number') this.shatterRooms(ev.r);
      else if (ev.t === 'heartbeat' && ev.target === this.myId) this.startHeartbeat();
    }
  }

  private flickerRooms(roomIdx: number): void {
    this.lightFlickerTimer = 1.2;
    const targets = this.rooms.filter((r) => r.blueprint.doorIndex === roomIdx || r.blueprint.doorIndex === roomIdx - 1);
    targets.forEach((room) => {
      room.lights.forEach((l) => {
        if (l.shattered) return;
        l.light.intensity = 0.22;
        setTimeout(() => {
          if (!l.shattered) l.light.intensity = l.baseIntensity;
        }, 140);
        setTimeout(() => {
          if (!l.shattered) l.light.intensity = 0.08;
        }, 280);
        setTimeout(() => {
          if (!l.shattered) l.light.intensity = l.baseIntensity;
        }, 440);
        setTimeout(() => {
          if (!l.shattered) l.light.intensity = 0.14;
        }, 600);
        setTimeout(() => {
          if (!l.shattered) l.light.intensity = l.baseIntensity;
        }, 760);
      });
    });
    this.sound.playLightFlicker();
  }

  private shatterRooms(roomIdx: number): void {
    const targets = this.rooms.filter((r) => r.blueprint.doorIndex === roomIdx || r.blueprint.doorIndex === roomIdx - 1);
    targets.forEach((room) => {
      room.lights.forEach((l) => {
        l.shattered = true;
        l.light.intensity = 0;
        (l.bulbMesh.material as THREE.MeshBasicMaterial).color.setHex(0x111111);
      });
      room.blueprint.isDark = true;
    });
    if (targets.length > 0) this.sound.playBulbShatter();
  }

  // ===========================================================================
  // RUN LIFECYCLE
  // ===========================================================================

  private beginRun(info: RunInfo): void {
    this.sound.init();
    this.run = info;
    this.floorMode = info.floorMode;
    this.targetDoor = info.targetDoor;
    this.hostId = info.hostId;
    this.roomRunning = true;
    this.preRunPurchases = [...this.pendingGear];
    this.deathReport = null;
    this.victoryReport = null;
    this.chatOpen = false;

    let totalCost = 0;
    for (const item of this.preRunPurchases) totalCost += ITEM_DEFINITIONS[item].preRunCostKnobs || 0;
    if (totalCost > this.profile.tokens) {
      this.preRunPurchases = [];
    } else if (totalCost > 0) {
      this.profile.tokens -= totalCost;
      this.saveProfile();
    }

    this.phase = 'elevator';
    this.elevatorProgress = 0;
    this.elevatorTimer = 2.6;
    this.elevatorMessage = `Descending into ${FLOOR_CONFIG[info.floorMode].label}...`;
    this.sound.playBell();
    this.syncHud();
  }

  private initializeRunWorld(): void {
    const info = this.run;
    if (!info) return;

    this.entities.reset();
    this.clearRooms();
    this.generator.reset();
    this.swingingDoors = [];
    this.requestedDoors.clear();

    this.libraryState = createLibraryState(info.seed);
    this.breakerState = {
      switchesRequired: 10,
      switchesCollected: 0,
      stage: 1,
      targetPattern: breakerPatternFor(info.seed, 1),
      playerPattern: Array(10).fill(false),
      powered: false,
    };
    this.localUsed = new Set();
    this.localPartyRoom = info.startDoor;
    this.localBreaker = { stage: 1, player: Array(10).fill(false) };
    this.localPowered = false;

    this.hp = 100;
    this.gold = 0;
    this.tokensRun = 0;
    this.elapsedSeconds = 0;
    this.isCrouching = false;
    this.isSprinting = false;
    this.isHiding = false;
    this.stamina = 100;
    this.speedBoostTimer = 0;
    this.runnerBoostTimer = 0;
    this.abilityCd = 0;
    this.senseTimer = 0;
    this.snarePinnedTimer = 0;
    this.damageFlashTimer = 0;
    this.charmFlashTimer = 0;
    this.activeLightOn = false;
    this.roomIdleTimer = 0;
    this.beaconHint = null;
    this.beaconSpawned = false;
    this.heartbeatActive = false;
    this.heartbeatCooldown = 0;
    this.pingList = [];
    this.remote.clear();

    this.inventory = [null, null, null, null, null, null];
    this.selectedSlot = 0;
    this.preRunPurchases.forEach((type) => this.addItemToInventory(type));

    if (
      (info.floorMode === 'greenhouse_practice' || info.floorMode === 'door100_practice' || info.floorMode === 'mines_preview') &&
      !this.inventory.some((s) => s?.type === 'flashlight' || s?.type === 'lighter')
    ) {
      this.addItemToInventory('flashlight');
    }

    this.targetDoor = info.targetDoor;
    this.currentDoor = info.startDoor;

    // Shared seed => identical rooms for every guest.
    seedRoomRng(info.seed);
    const r0 = this.buildRoomAt(info.startDoor, new THREE.Vector3(0, 0, 0), 0);
    const r1 = this.buildRoomAt(info.startDoor + 1, r0.blueprint.exitWorldPos, r0.blueprint.exitWorldYaw);
    this.rooms = [r0, r1];
    this.activeRoomIdx = 0;

    this.playerPos.set(0, 1.65, -2.6);
    this.yaw = 0;
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.lookVelX = 0;
    this.lookVelY = 0;
    this.camRoll = 0;
    this.strafeLean = 0;
    this.currentFov = this.settings.fov;
    this.smoothForward.set(0, 0, -1);

    this.tutorialMessage =
      info.startDoor === 0
        ? 'Welcome to Hollowmere. Find the key for Door 0001 hidden in the Foyer.'
        : `Entered ${FLOOR_CONFIG[info.floorMode].label}. Reach Door ${String(info.targetDoor).padStart(4, '0')}!`;

    this.sound.setRainIntensity(r0.blueprint.rainIntensity);
    this.phase = 'playing';
    if (this.isHost) this.entities.onEnterRoom(r0, null);
    this.requestPointerLockSafe();
    this.syncHud();
  }

  private buildRoomAt(doorIndex: number, anchorPos: THREE.Vector3, anchorYaw: number): BuiltRoom {
    const floor = this.run?.floorMode ?? 'hotel';
    const bp = this.generator.createBlueprint(doorIndex, floor, anchorPos, anchorYaw);
    const built = this.builder.buildRoom(bp, { libraryBooks: this.libraryState.books });
    this.scene.add(built.group);
    return built;
  }

  private createRainParticles(): THREE.Group {
    const grp = new THREE.Group();
    const geom = new THREE.BufferGeometry();
    const count = 240;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 18;
      positions[i * 3 + 1] = Math.random() * 10;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 18;
    }
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    grp.add(new THREE.Points(geom, new THREE.PointsMaterial({ color: 0x93c5fd, size: 0.08, transparent: true, opacity: 0.55 })));
    return grp;
  }

  private buildLobbyBackdrop(): void {
    this.clearRooms();
    this.generator.reset();
    const bp = this.generator.createBlueprint(0, 'hotel', new THREE.Vector3(0, 0, 0), 0);
    const built = this.builder.buildRoom(bp);
    this.scene.add(built.group);
    this.rooms = [built];
    this.activeRoomIdx = 0;
    this.camera.position.set(0, 1.9, -2.5);
    this.camera.rotation.set(0.05, 0.2, 0, 'YXZ');
  }

  private clearRooms(): void {
    for (const r of this.rooms) {
      this.scene.remove(r.group);
      this.builder.disposeRoom(r);
    }
    this.rooms = [];
  }

  private finishDeath(killer: EntityId | 'general'): void {
    this.phase = 'dead';
    this.keys.clear();
    this.entities.reset();
    this.sound.setRainIntensity(0);
    this.sound.playGuidingLight();
    this.exitPointerLockSafe();
    this.isHiding = false;
    this.heartbeatActive = false;

    const earned = Math.max(5, this.tokensRun + Math.floor(this.gold / 20));
    this.profile.deaths += 1;
    this.profile.tokens += earned;
    this.saveProfile();

    this.deathReport = {
      killer,
      doorReached: this.currentDoor,
      goldCollected: this.gold,
      tokensEarned: earned,
      timeSeconds: Math.floor(this.elapsedSeconds),
      guidingTip: GUIDANCE[killer] || GUIDANCE.general,
    };
    if (this.roomCode && this.net.isOpen) this.net.send('dead');
    this.syncHud();
  }

  private triggerVictory(escapedBy: string): void {
    if (this.phase === 'victory' || this.phase === 'dead') return;
    this.phase = 'victory';
    this.keys.clear();
    this.entities.reset();
    this.sound.setRainIntensity(0);
    this.sound.playCrucifixBanish();
    this.exitPointerLockSafe();
    this.awardBadge('Hollowmere Escapee');

    const bonus = this.floorMode === 'hotel' ? 150 : 60;
    const earned = this.tokensRun + bonus + Math.floor(this.gold / 15);
    this.profile.wins += 1;
    this.profile.tokens += earned;
    this.profile.bestDoor = Math.max(this.profile.bestDoor, this.targetDoor);
    this.saveProfile();

    this.victoryReport = {
      floorCompleted: this.floorMode,
      doorReached: this.targetDoor,
      goldCollected: this.gold,
      tokensEarned: earned,
      timeSeconds: Math.floor(this.elapsedSeconds),
      entitiesSurvived: this.profile.entitiesEncountered.length,
      badgesUnlocked: [...this.profile.badges],
      escapedBy,
    };
    this.syncHud();
  }

  private applyDamage(amount: number, source: EntityId | string): void {
    if (this.phase !== 'playing' || amount <= 0) return;
    const charmIdx = this.inventory.findIndex((s) => s?.type === 'crucifix');
    if (charmIdx !== -1 && amount >= 30) {
      this.inventory[charmIdx] = null;
      this.charmFlashTimer = 1.1;
      this.sound.playCrucifixBanish();
      this.showSubtitle('Your Ward Charm shattered the blow in blue light!', 3);
      this.syncHud();
      return;
    }
    this.hp = Math.max(0, this.hp - amount);
    this.damageFlashTimer = 0.45;
    if (source in GUIDANCE) this.recordEntitySeen(source as EntityId);
    if (this.hp <= 0) {
      this.finishDeath((source in GUIDANCE ? source : 'general') as EntityId | 'general');
    }
  }

  private recordEntitySeen(id: EntityId): void {
    if (!this.profile.entitiesEncountered.includes(id)) {
      this.profile.entitiesEncountered.push(id);
      this.saveProfile();
    }
  }

  private awardBadge(badge: string): void {
    if (!this.profile.badges.includes(badge)) {
      this.profile.badges.push(badge);
      this.saveProfile();
    }
  }

  private showSubtitle(text: string, duration = 2.6): void {
    this.subtitleText = text;
    this.subtitleTimer = duration;
  }

  private broadcastFeed(text: string, color = '#e2e8f0'): void {
    this.feed.push({ id: this.feedCounter++, text, color, t: performance.now() });
    if (this.feed.length > 8) this.feed.shift();
  }

  private pushChat(line: { name: string; color: string; text: string; self: boolean }): void {
    this.chat.push({ id: this.chatCounter++, ...line });
    if (this.chat.length > 40) this.chat.shift();
    this.sound.playChatBlip();
  }

  private addPing(_from: string, name: string, color: string, pos: THREE.Vector3, label: string): void {
    const id = this.pingCounter++;
    this.pingList.push({ id, pos: pos.clone(), label: `${name}: ${label}`, color, until: performance.now() + 9000 });
    if (this.pingList.length > 8) this.pingList.shift();
    this.remote.showPing(pos.x, pos.y, pos.z, `${name}`, color, 9);
    this.broadcastFeed(`${name} pinged a spot`, color);
  }

  private loadProfile(): SaveProfile {
    try {
      const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (raw) return { ...DEFAULT_PROFILE, ...JSON.parse(raw) };
    } catch {
      // ignore
    }
    return { ...DEFAULT_PROFILE };
  }

  private saveProfile(): void {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(this.profile));
    } catch {
      // ignore
    }
    this.onProfileUpdate({ ...this.profile });
  }

  // ===========================================================================
  // INVENTORY
  // ===========================================================================

  private getHeldSlot(): InventorySlot | null {
    return this.inventory[this.selectedSlot] || null;
  }

  private consumeHeldItem(): void {
    const slot = this.inventory[this.selectedSlot];
    if (!slot) return;
    slot.charge -= 1;
    if (slot.charge <= 0) {
      this.inventory[this.selectedSlot] = null;
      this.activeLightOn = false;
    }
    this.syncHud();
  }

  private addItemToInventory(type: ItemType, keyDoorNumber?: number, charge?: number): boolean {
    if (type === 'battery') {
      const flash = this.inventory.find((s) => s?.type === 'flashlight');
      if (flash) {
        flash.charge = Math.min(flash.maxCharge, flash.charge + 45);
        this.showSubtitle('Battery recharged your Flashlight (+45%).', 2.2);
        return true;
      }
    }

    if (type === 'vitamins' || type === 'lockpick' || type === 'bandage') {
      const existing = this.inventory.find((s) => s?.type === type);
      if (existing && existing.charge < existing.maxCharge) {
        existing.charge += 1;
        return true;
      }
    }

    const emptyIdx = this.inventory.findIndex((s) => s === null);
    if (emptyIdx === -1) {
      this.showSubtitle('Inventory full (6 slots)!', 2.0);
      return false;
    }

    const def = ITEM_DEFINITIONS[type];
    this.inventory[emptyIdx] = {
      id: `${type}_${Math.random().toString(36).slice(2, 7)}`,
      type,
      name: keyDoorNumber ? `Key ${String(keyDoorNumber).padStart(4, '0')}` : def.name,
      charge: charge ?? (type === 'lockpick' || type === 'vitamins' ? 1 : def.maxCharge),
      maxCharge: def.maxCharge,
      keyDoorNumber,
    };
    if (type === 'key') this.selectedSlot = emptyIdx;
    return true;
  }

  // ===========================================================================
  // INPUT
  // ===========================================================================

  private handleResize = (): void => {
    const w = this.container.clientWidth;
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.syncHud();
  };

  private handlePointerLockError = (): void => {
    this.pointerLockFailed = true;
    this.syncHud();
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing' || this.chatOpen) return;
    const sens = 0.0021 * this.settings.mouseSensitivity;

    let dx = 0;
    let dy = 0;
    if (this.pointerLocked) {
      const coalesced = (e as MouseEvent & { getCoalescedEvents?: () => MouseEvent[] }).getCoalescedEvents?.();
      const events = coalesced && coalesced.length > 0 ? coalesced : [e];
      for (const ev of events) {
        dx += ev.movementX;
        dy += ev.movementY;
      }
    } else if (this.isDraggingLook) {
      dx = (e.clientX - this.lastMouseX) * 1.35;
      dy = (e.clientY - this.lastMouseY) * 1.35;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
    if (dx === 0 && dy === 0) return;

    dx = Math.max(-140, Math.min(140, dx));
    dy = Math.max(-140, Math.min(140, dy));
    this.targetYaw -= dx * sens;
    this.targetPitch = Math.max(-1.45, Math.min(1.45, this.targetPitch - dy * sens));
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing' || this.chatOpen) return;
    if (!this.container.contains(e.target as Node)) return;
    this.sound.init();

    if (e.button === 0) {
      if (!this.pointerLocked) {
        this.requestPointerLockSafe();
        this.isDraggingLook = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
      this.tryInteract();
    } else if (e.button === 2) {
      this.useHeldItem();
    }
  };

  private handleMouseUp = (): void => {
    this.isDraggingLook = false;
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.phase === 'playing') e.preventDefault();
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing' || this.chatOpen) return;
    const dir = e.deltaY > 0 ? 1 : -1;
    this.selectSlot((this.selectedSlot + dir + 6) % 6);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;

    if (this.chatOpen) {
      if (code === 'Escape') this.setChatOpen(false);
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.phase === 'playing') this.pauseGame();
      else if (this.phase === 'paused' || this.phase === 'padlock_puzzle' || this.phase === 'breaker_puzzle') this.resumeGame();
      return;
    }

    if (this.phase !== 'playing') return;
    if (e.repeat && code !== 'KeyQ' && code !== 'KeyE') return;
    this.sound.init();
    this.keys.add(code);

    if (this.heartbeatActive && (code === 'KeyQ' || code === 'KeyE')) {
      this.submitHeartbeat(code === 'KeyQ' ? 'Q' : 'E');
      return;
    }

    if (code === 'Enter' || code === 'NumpadEnter') {
      this.setChatOpen(true);
    } else if (code === 'KeyE') {
      this.tryInteract();
    } else if (code === 'KeyF') {
      this.useHeldItem();
    } else if (code === 'KeyR') {
      this.useAbility();
    } else if (code === 'KeyT') {
      this.pingWorld();
    } else if (code === 'KeyG') {
      this.giveSelectedItem();
    } else if (code === 'KeyY') {
      this.sendEmote();
    } else if (code === 'KeyC' || code === 'ControlLeft' || code === 'ControlRight') {
      this.isCrouching = !this.isCrouching;
    } else if (code >= 'Digit1' && code <= 'Digit6') {
      this.selectSlot(Number(code.replace('Digit', '')) - 1);
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('pointerlockerror', this.handlePointerLockError);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  private removeEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('pointerlockerror', this.handlePointerLockError);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
  }

  public requestPointerLockSafe(): void {
    if (!this.settings.pointerLockEnabled || this.chatOpen) return;
    try {
      const el = this.renderer.domElement;
      if (document.pointerLockElement === el || !el.requestPointerLock) return;
      const now = performance.now();
      if (now - this.lastLockAttempt < 1400) return;
      this.lastLockAttempt = now;
      const res = el.requestPointerLock({ unadjustedMovement: true } as PointerLockOptions) as unknown as Promise<void> | undefined;
      if (res && typeof res.catch === 'function') {
        res.catch(() => {
          try {
            const plain = el.requestPointerLock() as unknown as Promise<void> | undefined;
            if (plain && typeof plain.catch === 'function') {
              plain.catch(() => {
                this.pointerLockFailed = true;
                this.syncHud();
              });
            }
          } catch {
            this.pointerLockFailed = true;
          }
        });
      }
    } catch {
      this.pointerLockFailed = true;
    }
  }

  public exitPointerLockSafe(): void {
    try {
      if (document.pointerLockElement) document.exitPointerLock();
    } catch {
      // ignore
    }
  }

  // ===========================================================================
  // HEARTBEAT MINIGAME (Warden)
  // ===========================================================================

  private startHeartbeat(): void {
    if (!this.isHiding || this.heartbeatActive) return;
    this.heartbeatActive = true;
    this.heartbeatBeats = 4;
    this.heartbeatPrompt = Math.random() < 0.5 ? 'Q' : 'E';
    this.heartbeatTimer = 0.95;
    this.heartbeatWindow = 1;
    this.sound.playHeartbeat();
    this.showSubtitle('The Warden is sniffing your wardrobe! Press Q / E on the beat!', 3);
  }

  private submitHeartbeat(key: 'Q' | 'E'): void {
    if (!this.heartbeatActive || !this.heartbeatPrompt) return;
    if (key === this.heartbeatPrompt) {
      this.sound.playToggleClick();
      this.heartbeatBeats--;
      this.heartbeatPrompt = null;
      if (this.heartbeatBeats <= 0) {
        this.heartbeatActive = false;
        this.heartbeatCooldown = 6;
        this.showSubtitle('You held your breath. The Warden moves on.', 2.2);
      } else {
        this.heartbeatPrompt = Math.random() < 0.5 ? 'Q' : 'E';
        this.heartbeatTimer = 0.72;
      }
    } else {
      this.failHeartbeat();
    }
  }

  private failHeartbeat(): void {
    this.heartbeatActive = false;
    this.heartbeatPrompt = null;
    this.heartbeatCooldown = 3.5;
    this.sound.playFigureRoar(1);
    this.exitCloset(true);
    this.applyDamage(45, 'warden');
    this.showSubtitle('The Warden heard you and tore the wardrobe open!', 2.6);
  }

  // ===========================================================================
  // RAYCAST / INTERACTION HOVER
  // ===========================================================================

  private distTo(obj: THREE.Object3D): number {
    const wp = new THREE.Vector3();
    obj.getWorldPosition(wp);
    return wp.distanceTo(this.playerPos);
  }

  private updateRaycastHover(): void {
    if (this.isHiding) {
      this.hoveredInteractive = null;
      this.interactPrompt = '[E] Step out of the wardrobe';
      return;
    }
    const forward = forwardOf(this.yaw, this.pitch);
    const raycaster = new THREE.Raycaster(this.playerPos, forward, 0.1, 3.6);

    let bestHandle: InteractiveHandle | null = null;
    let bestRoom: BuiltRoom | null = null;
    let bestDist = 999;

    const candidateRooms = [this.rooms[this.activeRoomIdx], this.rooms[this.activeRoomIdx + 1]].filter(Boolean) as BuiltRoom[];
    for (const room of candidateRooms) {
      const meshes: THREE.Object3D[] = [];
      const map = new Map<THREE.Object3D, InteractiveHandle>();
      for (const h of room.interactives) {
        if (h.used && h.kind !== 'closet' && h.kind !== 'exit_door') continue;
        meshes.push(h.mesh);
        map.set(h.mesh, h);
        h.mesh.traverse((c) => map.set(c, h));
      }
      const hits = raycaster.intersectObjects(meshes, true);
      if (hits.length > 0 && hits[0].distance < bestDist) {
        const h = map.get(hits[0].object);
        if (h) {
          bestDist = hits[0].distance;
          bestHandle = h;
          bestRoom = room;
        }
      }
    }

    if (!bestHandle && this.rooms[this.activeRoomIdx]) {
      const room = this.rooms[this.activeRoomIdx];
      for (const h of room.interactives) {
        if (h.used) continue;
        if (h.kind === 'key_pickup' || h.kind === 'book' || h.kind === 'breaker_switch' || h.kind === 'cipher_paper') {
          const wp = new THREE.Vector3();
          h.mesh.getWorldPosition(wp);
          const d = wp.distanceTo(this.playerPos);
          if (d < 2.2 && forward.dot(wp.clone().sub(this.playerPos).normalize()) > 0.72 && d < bestDist) {
            bestDist = d;
            bestHandle = h;
            bestRoom = room;
          }
        }
      }
    }

    this.hoveredInteractive = bestHandle;
    this.hoveredRoom = bestRoom;
    this.interactPrompt = bestHandle ? bestHandle.prompt : null;
  }

  // ===========================================================================
  // PARTY / TARGETS
  // ===========================================================================

  private getTargets(): TargetInfo[] {
    const list: TargetInfo[] = [];
    list.push({
      id: this.myId,
      pos: this.playerPos.clone(),
      yaw: this.yaw,
      pitch: this.pitch,
      hiding: this.isHiding,
      crouching: this.isCrouching,
      sprinting: this.isSprinting,
      hasCharm: this.inventory.some((s) => s?.type === 'crucifix'),
      alive: this.phase === 'playing' || this.phase === 'paused',
    });
    for (const r of this.roster.values()) {
      if (r.id === this.myId || !r.state || !r.alive || !r.state.al) continue;
      const s = r.state;
      list.push({
        id: r.id,
        pos: new THREE.Vector3(s.x, s.y, s.z),
        yaw: s.ry,
        pitch: s.rp,
        hiding: s.hd,
        crouching: s.cr,
        sprinting: s.sp,
        hasCharm: s.held === 'Ward Charm',
        alive: true,
      });
    }
    return list;
  }

  private nearestAlly(maxDist: number): { id: string; name: string; dist: number } | null {
    let best: { id: string; name: string; dist: number } | null = null;
    for (const r of this.roster.values()) {
      if (r.id === this.myId || !r.state || !r.alive) continue;
      const d = Math.hypot(r.state.x - this.playerPos.x, r.state.z - this.playerPos.z);
      if (d <= maxDist && (!best || d < best.dist)) best = { id: r.id, name: r.name, dist: d };
    }
    return best;
  }

  private statusOf(hiding: boolean, crouching: boolean, sprinting: boolean, lantern: boolean, held: string): string {
    if (hiding) return 'Hiding in a wardrobe';
    if (crouching) return 'Sneaking';
    if (sprinting) return 'Sprinting';
    if (lantern) return held ? `Holding ${held}, light on` : 'Light on';
    if (held) return `Holding ${held}`;
    return 'Exploring';
  }

  private buildParty(): PartyView {
    const members: PartyMemberView[] = [];
    const selfAlive = this.phase !== 'dead';
    const selfHeld = this.getHeldSlot()?.name ?? '';
    members.push({
      id: this.myId,
      name: this.identityName,
      color: this.myColor,
      role: this.identityRole,
      alive: selfAlive,
      hp: Math.ceil(this.hp),
      door: this.currentDoor,
      status: selfAlive ? this.statusOf(this.isHiding, this.isCrouching, this.isSprinting, this.activeLightOn, selfHeld) : 'Down',
      hiding: this.isHiding,
      lantern: this.activeLightOn,
      isSelf: true,
      isHost: this.isHost,
      distance: 0,
      ready: this.abilityCd <= 0,
    });
    for (const r of this.roster.values()) {
      if (r.id === this.myId) continue;
      const s = r.state;
      const dist = s ? Math.hypot(s.x - this.playerPos.x, s.z - this.playerPos.z) : Infinity;
      members.push({
        id: r.id,
        name: r.name,
        color: r.color,
        role: r.role,
        alive: r.alive && (s ? s.al : true),
        hp: s ? Math.ceil(s.hp) : 100,
        door: s ? s.dr : 0,
        status: r.alive ? this.statusOf(!!s?.hd, !!s?.cr, !!s?.sp, !!s?.lt, s?.held ?? '') : 'Down',
        hiding: !!s?.hd,
        lantern: !!s?.lt,
        isSelf: false,
        isHost: r.id === this.hostId,
        distance: dist,
        ready: true,
      });
    }

    const ally = this.nearestAlly(12);
    const info = ROLE_INFO[this.identityRole];

    const camPos = this.camera.position;
    this.camera.updateMatrixWorld();
    const pings: PingView[] = this.pingList.map((p) => {
      const v = p.pos.clone().project(this.camera);
      const onScreen = v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
      const x = Math.max(4, Math.min(96, (v.x + 1) * 50));
      const y = Math.max(6, Math.min(94, (1 - v.y) * 50));
      return {
        id: p.id,
        label: p.label,
        color: p.color,
        x,
        y,
        onScreen,
        dist: Math.round(p.pos.distanceTo(camPos)),
      };
    });

    const radar: PartyView['radar'] = [];
    if (this.senseTimer > 0) {
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);
      const push = (x: number, z: number, kind: 'monster' | 'ally', color: string) => {
        const dx = x - this.playerPos.x;
        const dz = z - this.playerPos.z;
        const u = (dx * rightX + dz * rightZ) / 30;
        const v = (dx * fwdX + dz * fwdZ) / 30;
        if (Math.hypot(u, v) <= 1.02) radar.push({ u, v, kind, color });
      };
      for (const b of this.entities.list()) push(b.x, b.z, 'monster', '#f87171');
      for (const r of this.roster.values()) if (r.id !== this.myId && r.state && r.alive) push(r.state.x, r.state.z, 'ally', r.color);
    }

    return {
      serverUrl: this.serverUrl,
      netStatus: this.net.status,
      netError: this.netError,
      selfId: this.myId,
      selfName: this.identityName,
      role: this.identityRole,
      roomCode: this.roomCode,
      isHost: this.isHost,
      hostName: this.hostId ? this.roster.get(this.hostId)?.name ?? (this.hostId === this.myId ? this.identityName : null) : null,
      runActive: this.roomRunning,
      members,
      feed: this.feed.slice(-6),
      chat: this.chat.slice(-30),
      pings,
      rooms: this.roomBrowser,
      abilityName: info.ability,
      abilityDesc: info.abilityDesc,
      abilityReady: this.abilityCd <= 0,
      abilityCooldown: Math.ceil(this.abilityCd),
      nearestAlly: ally ? { name: ally.name, dist: Number(ally.dist.toFixed(1)) } : null,
      radar,
      senseActive: this.senseTimer > 0,
    };
  }

  // ===========================================================================
  // MAIN LOOP
  // ===========================================================================

  private loop = (): void => {
    if (this.destroyed) return;
    this.animFrameId = requestAnimationFrame(this.loop);

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (this.phase === 'lobby') {
      this.lobbyTime += dt;
      const t = now * 0.00025;
      this.camera.position.set(Math.sin(t) * 1.6, 1.85, -3.5 + Math.cos(t) * 0.8);
      this.camera.lookAt(0, 1.8, -14);
      this.remote.update(dt);
      this.renderer.render(this.scene, this.camera);
      this.hudSyncAccum += dt;
      if (this.hudSyncAccum >= 0.25) {
        this.hudSyncAccum = 0;
        this.syncHud();
      }
      return;
    }

    if (this.phase === 'elevator') {
      this.elevatorTimer -= dt;
      this.elevatorProgress = Math.min(1, 1 - this.elevatorTimer / 2.6);
      if (this.elevatorTimer <= 0) this.initializeRunWorld();
      this.hudSyncAccum += dt;
      if (this.hudSyncAccum >= 0.05) {
        this.hudSyncAccum = 0;
        this.syncHud();
      }
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.phase === 'playing') this.updateGameplay(dt);
    else this.remote.update(dt);

    this.renderer.render(this.scene, this.camera);
  };

  private updateGameplay(dt: number): void {
    this.elapsedSeconds += dt;
    const room = this.rooms[this.activeRoomIdx];
    if (!room) return;

    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= dt;
      if (this.subtitleTimer <= 0) this.subtitleText = null;
    }
    if (this.damageFlashTimer > 0) this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
    if (this.charmFlashTimer > 0) this.charmFlashTimer = Math.max(0, this.charmFlashTimer - dt);
    if (this.speedBoostTimer > 0) this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt);
    if (this.snarePinnedTimer > 0) this.snarePinnedTimer = Math.max(0, this.snarePinnedTimer - dt);
    if (this.runnerBoostTimer > 0) this.runnerBoostTimer = Math.max(0, this.runnerBoostTimer - dt);
    if (this.senseTimer > 0) this.senseTimer = Math.max(0, this.senseTimer - dt);
    if (this.abilityCd > 0) this.abilityCd = Math.max(0, this.abilityCd - dt);
    if (this.lightFlickerTimer > 0) this.lightFlickerTimer = Math.max(0, this.lightFlickerTimer - dt);
    if (this.heartbeatCooldown > 0) this.heartbeatCooldown = Math.max(0, this.heartbeatCooldown - dt);
    this.pingList = this.pingList.filter((p) => p.until > performance.now());

    for (let i = this.swingingDoors.length - 1; i >= 0; i--) {
      const sd = this.swingingDoors[i];
      sd.pivot.rotation.y += (sd.targetRot - sd.pivot.rotation.y) * Math.min(1, dt * 8);
      if (Math.abs(sd.targetRot - sd.pivot.rotation.y) < 0.01) {
        sd.pivot.rotation.y = sd.targetRot;
        this.swingingDoors.splice(i, 1);
      }
    }

    this.roomIdleTimer += dt;
    if (!this.beaconSpawned && this.roomIdleTimer > 16 && (room.blueprint.isDark || room.blueprint.isLocked || room.blueprint.template === 'library_boss')) {
      this.beaconSpawned = true;
      const exitDoor = room.interactives.find((i) => i.kind === 'exit_door');
      if (exitDoor) {
        const wp = new THREE.Vector3();
        exitDoor.mesh.getWorldPosition(wp);
        const gl = new THREE.PointLight(0x38bdf8, 2.0, 9);
        gl.position.copy(wp).add(new THREE.Vector3(0, 0.5, 0));
        this.scene.add(gl);
        room.guidingDoorLight = gl;
      }
      this.beaconHint = 'A Lantern Beacon glows softly around the real exit.';
    }

    if (this.keys.has('ArrowLeft') || this.keys.has('KeyJ')) this.targetYaw += dt * 2.1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyL')) this.targetYaw -= dt * 2.1;

    this.updateMovement(dt);
    this.ensureInKeptRooms();

    // Inkbound chase: the exit bursts open for whoever reaches it first
    if (room.blueprint.isSeekChase && !this.isHiding) {
      const exitDoor = room.interactives.find((i) => i.kind === 'exit_door' && !i.used);
      if (exitDoor && !this.requestedDoors.has(room.blueprint.doorIndex)) {
        const doorWp = new THREE.Vector3();
        exitDoor.mesh.getWorldPosition(doorWp);
        if (Math.hypot(this.playerPos.x - doorWp.x, this.playerPos.z - doorWp.z) < 2.9) {
          this.requestedDoors.add(room.blueprint.doorIndex);
          this.sendWorld('door', room.blueprint.doorIndex, exitDoor.id);
        }
      }
    }

    if (room.snareTraps.length > 0 && !this.isHiding) {
      for (const trap of room.snareTraps) {
        if (trap.triggered) continue;
        const dx = this.playerPos.x - trap.worldPos.x;
        const dz = this.playerPos.z - trap.worldPos.z;
        if (dx * dx + dz * dz < trap.radius * trap.radius) {
          trap.triggered = true;
          this.snarePinnedTimer = 2.4;
          this.recordEntitySeen('thornbind');
          this.sound.playJumpscare();
          this.applyDamage(15, 'thornbind');
          this.showSubtitle('Thornbind! You are pinned in place.', 2.4);
        }
      }
    }

    this.updateHandheldLight(dt);

    if (this.rainGroup.visible) {
      this.rainGroup.position.set(this.playerPos.x, 0, this.playerPos.z);
      const attr = (this.rainGroup.children[0] as THREE.Points).geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        let ry = attr.getY(i) - dt * 13;
        if (ry < 0) ry = 10;
        attr.setY(i, ry);
      }
      attr.needsUpdate = true;
    }

    // ---- monsters: host simulates, everyone perceives ----
    if (this.isHost) {
      this.entities.simulate(dt);
    }
    const evs = this.entities.drainEvents();
    if (evs.length > 0) {
      this.applyEntityEvents(evs);
      this.pendingEvents.push(...evs);
    }
    this.entities.update(dt, this.isHost);
    const fwd = forwardOf(this.yaw, this.pitch);
    const warn = this.entities.perceive(dt, { id: this.myId, pos: this.playerPos, forward: fwd, hiding: this.isHiding });

    if (this.heartbeatActive) this.updateHeartbeat(dt);

    this.updateRaycastHover();

    // ---- camera feel (smoothing, lean, sway, shake, FOV kick) ----
    const nowMs = performance.now();
    const smoothRate = 14 + (1 - this.settings.mouseSmoothing) * 72;
    const lookK = 1 - Math.exp(-dt * smoothRate);
    const prevYaw = this.yaw;
    const prevPitch = this.pitch;
    this.yaw += (this.targetYaw - this.yaw) * lookK;
    this.pitch += (this.targetPitch - this.pitch) * lookK;
    const invDt = 1 / Math.max(dt, 0.001);
    const velK = Math.min(1, dt * 11);
    this.lookVelX += ((this.yaw - prevYaw) * invDt - this.lookVelX) * velK;
    this.lookVelY += ((this.pitch - prevPitch) * invDt - this.lookVelY) * velK;

    const movingNow = this.stepDistAccum > 0 && !this.isHiding;
    const bobOffset = movingNow ? Math.sin(this.headBobPhase) * 0.045 : 0;
    const breathAmp = this.isSprinting ? 0.004 : 0.011;
    const breathY = Math.sin(nowMs * 0.0016) * breathAmp;
    const breathRoll = Math.sin(nowMs * 0.0011) * 0.0045;

    let shakeX = 0;
    let shakeY = 0;
    let shakeRoll = 0;
    if (this.damageFlashTimer > 0) {
      const s = this.damageFlashTimer * 0.05;
      shakeX = (Math.random() - 0.5) * s;
      shakeY = (Math.random() - 0.5) * s;
      shakeRoll = (Math.random() - 0.5) * s * 0.9;
    }
    const stress = this.isHiding ? this.entities.hideStress[this.myId] ?? 0 : 0;
    if (stress > 0.05) {
      const s = stress * 0.012;
      shakeX += (Math.random() - 0.5) * s;
      shakeY += (Math.random() - 0.5) * s;
    }

    if (this.isHiding) this.strafeLean += (0 - this.strafeLean) * Math.min(1, dt * 8);
    const flickTilt = Math.max(-0.05, Math.min(0.05, -this.lookVelX * 0.014));
    const rollTarget = this.strafeLean + flickTilt + breathRoll + shakeRoll;
    this.camRoll += (rollTarget - this.camRoll) * Math.min(1, dt * 12);
    const roll = Math.max(-0.09, Math.min(0.09, this.camRoll));

    this.camera.position.set(this.playerPos.x + shakeX, this.playerPos.y + bobOffset + breathY + shakeY, this.playerPos.z);
    this.camera.rotation.set(this.pitch, this.yaw, roll, 'YXZ');

    const fovTarget = this.settings.fov + (this.isSprinting || this.runnerBoostTimer > 0 ? 7 : 0) + (this.isCrouching ? -5 : 0);
    this.currentFov += (fovTarget - this.currentFov) * Math.min(1, dt * 7);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.01) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    this.smoothForward.lerp(fwd, 1 - Math.exp(-dt * 16)).normalize();
    this.playerSpotLight.position.copy(this.camera.position);
    this.playerSpotTarget.position.copy(this.camera.position).addScaledVector(this.smoothForward, 6);
    this.playerPointLight.position.copy(this.camera.position).addScaledVector(this.smoothForward, 0.45);

    this.remote.update(dt);

    // ---- networking cadence ----
    if (this.net.isOpen && this.roomCode) {
      this.stateAccum += dt;
      if (this.stateAccum >= 0.1) {
        this.stateAccum = 0;
        const held = this.getHeldSlot();
        this.net.send('state', {
          x: this.playerPos.x,
          y: this.camera.position.y,
          z: this.playerPos.z,
          ry: this.yaw,
          rp: this.pitch,
          cr: this.isCrouching,
          sp: this.isSprinting,
          hd: this.isHiding,
          lt: this.activeLightOn,
          hp: Math.ceil(this.hp),
          al: this.phase === 'playing' || this.phase === 'paused',
          dr: this.currentDoor,
          held: held?.name ?? '',
          ho: this.heartbeatActive ? 'Holding breath' : '',
        });
      }
      if (this.isHost && this.roomRunning) {
        this.entityAccum += dt;
        if (this.entityAccum >= 0.1) {
          this.entityAccum = 0;
          this.net.send('entity:state', {
            list: this.entities.snapshot(),
            hs: this.entities.hideStress,
            events: this.pendingEvents.splice(0),
          });
        }
      }
    } else {
      this.pendingEvents = [];
    }

    void warn;
    this.lastWarn = warn;

    this.hudSyncAccum += dt;
    if (this.hudSyncAccum >= 0.05) {
      this.hudSyncAccum = 0;
      this.syncHud();
    }
  }

  private lastWarn: { eyes: boolean; screech: boolean; halt: 'NONE' | 'turn' | 'run'; chase: boolean } = {
    eyes: false,
    screech: false,
    halt: 'NONE',
    chase: false,
  };

  private updateHeartbeat(dt: number): void {
    this.heartbeatTimer -= dt;
    if (this.heartbeatPrompt) {
      this.heartbeatWindow = Math.max(0, this.heartbeatTimer / 0.85);
      if (this.heartbeatTimer <= 0) this.failHeartbeat();
    } else if (this.heartbeatTimer <= 0) {
      this.heartbeatPrompt = Math.random() < 0.5 ? 'Q' : 'E';
      this.heartbeatTimer = 0.85;
      this.heartbeatWindow = 1;
      this.sound.playHeartbeat();
    }
    if (!this.isHiding) {
      this.heartbeatActive = false;
      this.heartbeatPrompt = null;
    }
  }

  private updateHandheldLight(dt: number): void {
    const held = this.getHeldSlot();
    if (!this.activeLightOn || !held || (held.type !== 'flashlight' && held.type !== 'lighter' && held.type !== 'candle')) {
      this.playerSpotLight.intensity = 0;
      this.playerPointLight.intensity = 0;
      return;
    }

    if (held.type === 'candle') {
      if (this.lastWarn.eyes || this.lastWarn.screech || this.lightFlickerTimer > 0) {
        this.activeLightOn = false;
        this.playerSpotLight.intensity = 0;
        this.playerPointLight.intensity = 0;
        this.showSubtitle('Your candle snuffed itself out. Something is close.', 2.2);
        return;
      }
      held.charge = Math.max(0, held.charge - dt * 1.4);
      this.playerSpotLight.intensity = 0;
      this.playerPointLight.color.setHex(0xfde68a);
      this.playerPointLight.distance = 8.5;
      this.playerPointLight.intensity = 1.65 + Math.sin(performance.now() * 0.025) * 0.15;
    } else if (held.type === 'lighter') {
      held.charge = Math.max(0, held.charge - dt * 3.4);
      this.playerSpotLight.intensity = 0;
      this.playerPointLight.color.setHex(0xff9f43);
      this.playerPointLight.distance = 11.5;
      this.playerPointLight.intensity = 2.1 + Math.sin(performance.now() * 0.04) * 0.25;
    } else if (held.type === 'flashlight') {
      held.charge = Math.max(0, held.charge - dt * 7.5);
      this.playerPointLight.intensity = 0;
      this.playerSpotLight.color.setHex(0xf1f5f9);
      this.playerSpotLight.intensity = 4.6;
    }

    if (held.charge <= 0) {
      this.activeLightOn = false;
      this.playerSpotLight.intensity = 0;
      this.playerPointLight.intensity = 0;
      this.sound.playToggleClick();
      this.showSubtitle(`${held.name} ran out!`, 2.0);
    }
  }

  private updateMovement(dt: number): void {
    if (this.isHiding || this.snarePinnedTimer > 0 || this.chatOpen) {
      this.isSprinting = false;
      return;
    }

    let forwardInput = 0;
    let strafeInput = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forwardInput += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forwardInput -= 1;
    if (this.keys.has('KeyA')) strafeInput -= 1;
    if (this.keys.has('KeyD')) strafeInput += 1;

    const wantsSprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const moving = forwardInput !== 0 || strafeInput !== 0;

    const leanTarget = moving ? -strafeInput * 0.038 : 0;
    this.strafeLean += (leanTarget - this.strafeLean) * Math.min(1, dt * 10);

    const role = this.identityRole;
    const runnerBonus = role === 'runner' ? 1.12 : 1;
    const staminaDrain = role === 'runner' ? 18 : 24;
    if (wantsSprint && moving && !this.isCrouching && this.stamina > 2) {
      this.isSprinting = true;
      this.stamina = Math.max(0, this.stamina - dt * staminaDrain);
    } else {
      this.isSprinting = false;
      this.stamina = Math.min(100, this.stamina + dt * (role === 'runner' ? 26 : 18));
    }

    let moveSpeed = this.isCrouching ? 3.2 : this.isSprinting ? 8.6 * runnerBonus : 5.8;
    if (this.lastWarn.chase) moveSpeed = this.isCrouching ? 4.4 : this.isSprinting ? 10.8 : 8.7;
    if (this.speedBoostTimer > 0) moveSpeed *= 1.38;
    if (this.runnerBoostTimer > 0) moveSpeed *= 1.35;

    const floorElev = this.computeFloorElevation(this.playerPos);
    const targetEyeY = floorElev + (this.isCrouching ? 0.92 : 1.65);
    this.playerPos.y += (targetEyeY - this.playerPos.y) * Math.min(1, dt * 14);

    if (!moving) {
      this.stepDistAccum = 0;
      return;
    }

    const forwardVec = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const rightVec = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const moveDir = new THREE.Vector3().addScaledVector(forwardVec, forwardInput).addScaledVector(rightVec, strafeInput).normalize();

    const stepX = moveDir.x * moveSpeed * dt;
    const stepZ = moveDir.z * moveSpeed * dt;

    const candX = new THREE.Vector3(this.playerPos.x + stepX, this.playerPos.y, this.playerPos.z);
    if (this.isPositionWalkable(candX)) this.playerPos.x = candX.x;
    const candZ = new THREE.Vector3(this.playerPos.x, this.playerPos.y, this.playerPos.z + stepZ);
    if (this.isPositionWalkable(candZ)) this.playerPos.z = candZ.z;

    const distMoved = Math.hypot(stepX, stepZ);
    this.headBobPhase += distMoved * (this.isCrouching ? 2.8 : 3.6);
    this.stepDistAccum += distMoved;
    const stride = this.isCrouching ? 1.55 : 2.1;
    if (this.stepDistAccum >= stride) {
      this.stepDistAccum = 0;
      const room = this.rooms[this.activeRoomIdx];
      this.sound.playFootstep(room?.blueprint.surface || 'wood', this.isCrouching);
    }
  }

  private localOf(room: BuiltRoom, worldPos: THREE.Vector3): THREE.Vector3 {
    const local = worldPos.clone().sub(room.blueprint.worldOrigin);
    local.applyAxisAngle(new THREE.Vector3(0, 1, 0), -room.blueprint.worldYaw);
    return local;
  }

  private insideRoom(room: BuiltRoom, worldPos: THREE.Vector3): boolean {
    const local = this.localOf(room, worldPos);
    return room.walkRects.some(
      (r) => !r.requiresOpenedDoor && local.x >= r.minX && local.x <= r.maxX && local.z >= r.minZ && local.z <= r.maxZ
    );
  }

  /** Keeps a laggard in a kept room when the party has moved on without them. */
  private ensureInKeptRooms(): void {
    if (this.activeRoomIdx === 0) return;
    const kept = this.rooms.slice(Math.max(0, this.activeRoomIdx - 1), this.activeRoomIdx + 2);
    for (const r of kept) if (this.insideRoom(r, this.playerPos)) return;
    const behind = this.rooms[Math.max(0, this.activeRoomIdx - 1)];
    if (!behind) return;
    const spot = behind.blueprint.worldOrigin
      .clone()
      .add(new THREE.Vector3(0, 0, -2).applyAxisAngle(new THREE.Vector3(0, 1, 0), behind.blueprint.worldYaw));
    this.playerPos.x = spot.x;
    this.playerPos.z = spot.z;
  }

  private computeFloorElevation(worldPos: THREE.Vector3): number {
    const room = this.rooms[this.activeRoomIdx];
    if (!room || room.blueprint.template !== 'library_boss') return 0;
    const local = this.localOf(room, worldPos);
    if (local.x >= -9.2 && local.x <= -5.8 && local.z <= -3.8 && local.z >= -10.8) {
      const t = Math.max(0, Math.min(1, (-local.z - 4.0) / 6.5));
      return t * 3.6;
    }
    if (worldPos.y > 2.6) {
      const onBalcony = local.x <= -5.5 || local.x >= 5.5 || local.z <= -room.blueprint.length + 4.5;
      if (onBalcony) return 3.6;
    }
    return 0;
  }

  private isPositionWalkable(worldPos: THREE.Vector3): boolean {
    const margin = 0.34;
    const candidateRooms = [this.rooms[this.activeRoomIdx - 1], this.rooms[this.activeRoomIdx], this.rooms[this.activeRoomIdx + 1]].filter(
      Boolean
    ) as BuiltRoom[];

    for (const room of candidateRooms) {
      const isNextRoom = room === this.rooms[this.activeRoomIdx + 1];
      if (isNextRoom) {
        const curRoom = this.rooms[this.activeRoomIdx];
        const opened = curRoom?.interactives.some((i) => i.kind === 'exit_door' && i.used);
        if (!opened) continue;
      }

      const local = this.localOf(room, worldPos);
      const exitOpened = room.interactives.some((i) => i.kind === 'exit_door' && i.used);
      const inWalkRect = room.walkRects.some((r) => {
        if (r.requiresOpenedDoor && !exitOpened) return false;
        const elevMatch = r.y === undefined || Math.abs(worldPos.y - 1.65 - r.y) < 2.2 || r.y === 0;
        return elevMatch && local.x >= r.minX + margin && local.x <= r.maxX - margin && local.z >= r.minZ + margin && local.z <= r.maxZ - margin;
      });
      if (!inWalkRect) continue;

      const hitCollider = room.colliders.some((c) => {
        const yOverlap = c.maxY === undefined || (worldPos.y - 1.5 < c.maxY && worldPos.y > (c.minY ?? 0));
        return yOverlap && local.x >= c.minX - margin && local.x <= c.maxX + margin && local.z >= c.minZ - margin && local.z <= c.maxZ + margin;
      });
      if (hitCollider) return false;

      if (!this.isCrouching) {
        const hitBeam = room.crouchBeams.some(
          (b) => local.x >= b.minX && local.x <= b.maxX && local.z >= b.minZ - margin && local.z <= b.maxZ + margin
        );
        if (hitBeam) return false;
      }
      return true;
    }
    return false;
  }

  private exitCloset(forced: boolean): void {
    if (!this.isHiding) return;
    this.isHiding = false;
    this.heartbeatActive = false;
    this.playerPos.copy(this.hidingExit);
    this.playerPos.y = 1.65;
    if (!forced) this.sound.playDoorOpen();
  }

  private syncHud(): void {
    const activeRoom = this.rooms[this.activeRoomIdx];
    const breakerLive: BreakerPuzzleState = {
      ...this.breakerState,
      switchesCollected: activeRoom ? this.countBreakerSwitches(activeRoom) : 0,
      targetPattern: [...this.breakerState.targetPattern],
      playerPattern: [...this.breakerState.playerPattern],
    };
    const snapshot: HudSnapshot = {
      phase: this.phase,
      floorMode: this.floorMode,
      currentDoor: this.currentDoor,
      targetDoor: this.targetDoor,
      roomLabel: activeRoom ? activeRoom.blueprint.label : FLOOR_CONFIG[this.floorMode].label,
      hp: Math.ceil(this.hp),
      maxHp: this.maxHp,
      stamina: Math.round(this.stamina),
      gold: this.gold,
      tokens: this.profile.tokens,
      isCrouching: this.isCrouching,
      isSprinting: this.isSprinting,
      isHiding: this.isHiding,
      hideStress: this.entities.hideStress[this.myId] ?? 0,
      heartbeatActive: this.heartbeatActive,
      heartbeatPrompt: this.heartbeatPrompt,
      heartbeatWindow: this.heartbeatWindow,
      speedBoostTimer: this.speedBoostTimer,
      lightFlickerActive: this.lightFlickerTimer > 0,
      haltWarning: this.lastWarn.halt,
      chaseActive: this.lastWarn.chase,
      screechWarning: this.lastWarn.screech,
      eyesWarning: this.lastWarn.eyes,
      snarePinnedTimer: this.snarePinnedTimer,
      charmFlashTimer: this.charmFlashTimer,
      damageFlashTimer: this.damageFlashTimer,
      inventory: this.inventory.map((s) => (s ? { ...s } : null)),
      selectedSlot: this.selectedSlot,
      activeLightOn: this.activeLightOn,
      interactPrompt: this.interactPrompt,
      subtitles: this.subtitleText,
      beaconHint: this.beaconHint,
      tutorialMessage: this.tutorialMessage,
      libraryState: {
        ...this.libraryState,
        books: this.libraryState.books.map((b) => ({ ...b })),
        code: [...this.libraryState.code],
        orderSymbols: [...this.libraryState.orderSymbols],
      },
      breakerState: breakerLive,
      chatOpen: this.chatOpen,
      pointerLocked: this.pointerLocked,
      pointerLockFailed: this.pointerLockFailed,
      elapsedSeconds: Math.floor(this.elapsedSeconds),
      deathReport: this.deathReport,
      victoryReport: this.victoryReport,
      elevatorProgress: this.elevatorProgress,
      elevatorMessage: this.elevatorMessage,
      role: this.identityRole,
      party: this.buildParty(),
    };
    this.onHudUpdate(snapshot);
  }

}

const OBJECT_ACTIONS_SOLO = new Set(['drawer', 'key', 'book', 'paper', 'switch', 'lever', 'shop', 'unlock']);
