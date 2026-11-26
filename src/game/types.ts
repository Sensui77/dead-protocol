import * as THREE from 'three';

export type GameMode = 'campaign' | 'endless';
export type GamePhase = 'menu' | 'playing' | 'paused' | 'dead' | 'victory';
export type CutterOrientation = 'horizontal' | 'vertical';
export type EnemyKind = 'stalker' | 'twitcher' | 'spitter' | 'brute';
export type LimbId = 'head' | 'armL' | 'armR' | 'legL' | 'legR' | 'torso' | 'sac' | 'backCore';

export interface ColliderBox {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  blocksPlayer: boolean;
  blocksProjectiles: boolean;
  isMetal?: boolean;
  tag?: string;
}

export interface HazardTurbine {
  id: string;
  pos: THREE.Vector3;
  axis: 'x' | 'z';
  radius: number;
  halfDepth: number;
  mesh: THREE.Group;
  bladeGroup: THREE.Group;
  light: THREE.PointLight;
  speed: number;
  baseSpeed: number;
  stasisTimer: number;
  angle: number;
}

export interface WallSpikeTrap {
  id: string;
  pos: THREE.Vector3;
  normal: THREE.Vector3;
  halfWidth: number;
  halfHeight: number;
  mesh: THREE.Group;
}

export interface StasisStation {
  id: string;
  pos: THREE.Vector3;
  mesh: THREE.Group;
  ringMesh: THREE.Mesh;
  light: THREE.PointLight;
  cooldown: number;
}

export interface BlastDoor {
  id: string;
  pos: THREE.Vector3;
  width: number;
  height: number;
  axis: 'x' | 'z'; // orientation of doorway width
  mesh: THREE.Group;
  leftLeaf: THREE.Mesh;
  rightLeaf: THREE.Mesh;
  statusLight: THREE.PointLight;
  statusMat: THREE.MeshStandardMaterial;
  collider: ColliderBox;
  isOpen: boolean;
  openProgress: number; // 0..1
  lockedReason?: string;
}

export interface SupplyCrate {
  id: string;
  pos: THREE.Vector3;
  mesh: THREE.Group;
  collider: ColliderBox;
  hp: number;
  broken: boolean;
  lootBias?: 'ammo' | 'med' | 'stasis' | 'random';
}

export type KinesisKind = 'canister' | 'blade' | 'rebar' | 'crate' | 'fuse' | 'enemy';

export interface KinesisObject {
  id: string;
  kind: KinesisKind;
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  radius: number;
  mass: number;
  thrown: boolean;
  thrownByPlayer: boolean;
  active: boolean;
  life: number;
  spinAxis: THREE.Vector3;
  enemyRef?: unknown;
  crateRef?: SupplyCrate;
  explosive?: boolean;
  damage: number;
}

export type PickupKind = 'ammo' | 'med' | 'stasis';

export interface PickupItem {
  id: string;
  kind: PickupKind;
  pos: THREE.Vector3;
  mesh: THREE.Group;
  vel: THREE.Vector3;
  life: number;
  collected: boolean;
}

export interface GameStats {
  mode: GameMode;
  phase: GamePhase;
  kills: number;
  limbsSevered: number;
  perfectDodges: number;
  stompKills: number;
  envKills: number;
  shotsFired: number;
  shotsHit: number;
  wave: number;
  elapsedSeconds: number;
  objectiveHint: string;
  pointerLocked: boolean;
  hasFocusedKinesis: boolean;
  isAiming: boolean;
  damageFlash: number;
}
