export type FloorMode =
  | 'hotel'
  | 'library_practice'
  | 'greenhouse_practice'
  | 'door100_practice'
  | 'mines_preview';

export type GamePhase =
  | 'lobby'
  | 'elevator'
  | 'playing'
  | 'paused'
  | 'padlock_puzzle'
  | 'breaker_puzzle'
  | 'dead'
  | 'victory';

export type RoomTemplateId =
  | 'reception'
  | 'long_hall'
  | 'turn_left'
  | 'turn_right'
  | 'bedroom'
  | 'twin_dupe'
  | 'locked_salon'
  | 'bathroom'
  | 'storage'
  | 'dining'
  | 'library_corridor'
  | 'dark_hall'
  | 'basement'
  | 'courtyard'
  | 'seek_corridor'
  | 'library_boss'
  | 'tallow_shop'
  | 'greenhouse'
  | 'door100_electrical'
  | 'mines_tunnel';

export type ItemType =
  | 'key'
  | 'lighter'
  | 'flashlight'
  | 'candle'
  | 'lockpick'
  | 'vitamins'
  | 'bandage'
  | 'battery'
  | 'crucifix';

export interface ItemDefinition {
  type: ItemType;
  name: string;
  description: string;
  maxCharge: number;
  preRunCostKnobs?: number; // cost in Tokens
  shopCostGold?: number;
  consumable?: boolean;
}

export interface InventorySlot {
  id: string;
  type: ItemType;
  name: string;
  charge: number;
  maxCharge: number;
  keyDoorNumber?: number;
}

export type EntityId =
  | 'gale'
  | 'tollwraith'
  | 'whisperling'
  | 'gazers'
  | 'hush'
  | 'inkbound'
  | 'warden'
  | 'stillwalker'
  | 'thornbind'
  | 'pip'
  | 'mimic';

export type PlayerRole = 'runner' | 'medic' | 'locksmith' | 'lookout';

export interface GuidanceTip {
  entity: EntityId | 'general';
  title: string;
  lines: string[];
}

export type LibrarySymbol = 'circle' | 'triangle' | 'square' | 'diamond' | 'star';

export interface BookClue {
  id: string;
  symbol: LibrarySymbol;
  digit: number;
  collected: boolean;
}

export interface LibraryPuzzleState {
  code: number[];
  orderSymbols: LibrarySymbol[];
  books: BookClue[];
  hasPaper: boolean;
  unlocked: boolean;
}

export interface BreakerPuzzleState {
  switchesRequired: number;
  switchesCollected: number;
  stage: number; // 1, 2, 3
  targetPattern: boolean[];
  playerPattern: boolean[];
  powered: boolean;
}

export interface PartyMemberView {
  id: string;
  name: string;
  color: string;
  role: PlayerRole;
  alive: boolean;
  hp: number;
  door: number;
  status: string;
  hiding: boolean;
  lantern: boolean;
  isSelf: boolean;
  isHost: boolean;
  distance: number; // meters, Infinity if unknown
  ready: boolean; // ability ready (self only shows real value)
}

export interface FeedLine {
  id: number;
  text: string;
  color: string;
  t: number;
}

export interface ChatLine {
  id: number;
  name: string;
  color: string;
  text: string;
  self: boolean;
}

export interface PingView {
  id: number;
  label: string;
  color: string;
  x: number; // percent of screen width
  y: number; // percent of screen height
  onScreen: boolean;
  dist: number;
}

export interface RoomBrowserEntry {
  code: string;
  hostName: string;
  players: number;
  maxPlayers: number;
  running: boolean;
  floorMode: FloorMode | null;
}

export interface PartyView {
  serverUrl: string;
  netStatus: 'offline' | 'connecting' | 'online' | 'error';
  netError: string | null;
  selfId: string;
  selfName: string;
  role: PlayerRole;
  roomCode: string | null;
  isHost: boolean;
  hostName: string | null;
  runActive: boolean;
  members: PartyMemberView[];
  feed: FeedLine[];
  chat: ChatLine[];
  pings: PingView[];
  rooms: RoomBrowserEntry[];
  abilityName: string;
  abilityDesc: string;
  abilityReady: boolean;
  abilityCooldown: number;
  nearestAlly: { name: string; dist: number } | null;
  radar: { u: number; v: number; kind: 'monster' | 'ally'; color: string }[];
  senseActive: boolean;
}

export interface GameSettings {
  masterVolume: number;
  mouseSensitivity: number;
  mouseSmoothing: number; // 0 = raw/instant, 1 = very smooth/floaty
  fov: number;
  pointerLockEnabled: boolean;
}

export interface SaveProfile {
  tokens: number;
  deaths: number;
  wins: number;
  bestDoor: number;
  badges: string[];
  entitiesEncountered: EntityId[];
  name: string;
  role: PlayerRole;
}

export interface DeathReport {
  killer: EntityId | 'general';
  doorReached: number;
  goldCollected: number;
  tokensEarned: number;
  timeSeconds: number;
  guidingTip: GuidanceTip;
}

export interface VictoryReport {
  floorCompleted: FloorMode;
  doorReached: number;
  goldCollected: number;
  tokensEarned: number;
  timeSeconds: number;
  entitiesSurvived: number;
  badgesUnlocked: string[];
  escapedBy: string;
}

export interface HudSnapshot {
  phase: GamePhase;
  floorMode: FloorMode;
  currentDoor: number;
  targetDoor: number;
  roomLabel: string;
  hp: number;
  maxHp: number;
  stamina: number;
  gold: number;
  tokens: number;
  isCrouching: boolean;
  isSprinting: boolean;
  isHiding: boolean;
  hideStress: number;
  heartbeatActive: boolean;
  heartbeatPrompt: 'Q' | 'E' | null;
  heartbeatWindow: number;
  speedBoostTimer: number;
  lightFlickerActive: boolean;
  haltWarning: 'NONE' | 'turn' | 'run';
  chaseActive: boolean;
  screechWarning: boolean;
  eyesWarning: boolean;
  snarePinnedTimer: number;
  charmFlashTimer: number;
  damageFlashTimer: number;
  inventory: (InventorySlot | null)[];
  selectedSlot: number;
  activeLightOn: boolean;
  interactPrompt: string | null;
  subtitles: string | null;
  beaconHint: string | null;
  tutorialMessage: string | null;
  libraryState: LibraryPuzzleState;
  breakerState: BreakerPuzzleState;
  chatOpen: boolean;
  pointerLocked: boolean;
  pointerLockFailed: boolean;
  elapsedSeconds: number;
  deathReport: DeathReport | null;
  victoryReport: VictoryReport | null;
  elevatorProgress: number;
  elevatorMessage: string;
  role: PlayerRole;
  party: PartyView;
}
