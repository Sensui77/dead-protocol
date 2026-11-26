import * as THREE from 'three';
import { sound } from './audio';
import { EnemyEntity, LimbState } from './enemyRig';
import { LevelWorld } from './level';
import { PlayerRig } from './playerRig';
import {
  CutterOrientation,
  EnemyKind,
  GameMode,
  GamePhase,
  GameStats,
  KinesisObject,
  LimbId,
  PickupItem,
  PickupKind,
  SupplyCrate
} from './types';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
}

interface Projectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  kind: 'stasis' | 'acid';
  life: number;
  radius: number;
}

interface BeamFlash {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface ExplosionFlash {
  light: THREE.PointLight;
  sphere: THREE.Mesh;
  life: number;
  maxLife: number;
}

export class GameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private onStats: (stats: GameStats) => void;

  private mode: GameMode = 'campaign';
  private phase: GamePhase = 'menu';
  private level!: LevelWorld;
  private playerRig!: PlayerRig;

  // Player locomotion & stats
  private playerPos = new THREE.Vector3(0, 0, 17);
  private playerVel = new THREE.Vector3();
  private playerYaw = 0; // 0 faces -Z
  private playerPitch = -0.04;
  private moveRelYaw = 0;
  private quickTurnRemaining = 0;
  private hp = 100;
  private maxHp = 100;
  private stasis = 100;
  private maxStasis = 100;
  private medGels = 1;
  private mag = 10;
  private maxMag = 10;
  private reserve = 24;
  private orientation: CutterOrientation = 'horizontal';
  private reloadTimer = 0;
  private fireCooldown = 0;
  private recoil = 0;
  private muzzleFlash = 0;
  private hurtTimer = 0;
  private damageFlash = 0;

  // Melee, Lunge & Dodge state
  private meleeTimer = 0;
  private meleeDuration = 0.34;
  private meleeStep = 0;
  private meleeComboReset = 0;
  private meleeHitApplied = false;
  private meleeLungeVel = new THREE.Vector3();
  private batonChargeCooldown = 0;
  private stompTimer = 0;
  private stompHitApplied = false;
  private dodgeTimer = 0;
  private dodgeDuration = 0.38;
  private dodgeCooldown = 0;
  private dodgeDir = 0;
  private dodgeVel = new THREE.Vector3();
  private iFrameTimer = 0;
  private counterWindow = 0;

  // Over-the-Shoulder Camera state
  private camFollowPos = new THREE.Vector3(0, 0, 17);
  private camSafeDist = 2.02;
  private camSafeShoulder = 0.52;
  private camSafeHeight = 1.5;
  private camShake = 0;
  private camRoll = 0;
  private camPitchKick = 0;
  private camYawKick = 0;
  private camPunch = new THREE.Vector3();
  private currentFov = 60;
  private aimCameraBlend = 0;

  // Entities & pools
  private enemies: EnemyEntity[] = [];
  private kinesisObjects: KinesisObject[] = [];
  private heldKinesis: KinesisObject | null = null;
  private focusedKinesis: KinesisObject | null = null;
  private kinesisBracket!: THREE.Mesh;
  private kinesisTether!: THREE.Mesh;
  private pickups: PickupItem[] = [];
  private particles: Particle[] = [];
  private projectiles: Projectile[] = [];
  private beamFlashes: BeamFlash[] = [];
  private explosionFlashes: ExplosionFlash[] = [];
  private bloodDecals: THREE.Mesh[] = [];
  private locatorLine!: THREE.Line;
  private locatorTimer = 0;

  // Input state
  private keys = new Set<string>();
  private pointerLocked = false;
  private wasEverLocked = false;
  private lastMouseX: number | null = null;
  private lastMouseY: number | null = null;
  private rmbDown = false;

  // Loop & Game Feel
  private rafId = 0;
  private lastTime = 0;
  private elapsedSeconds = 0;
  private hitStopTimer = 0;
  private idCounter = 0;

  // Progression & Spawner
  private zone2Triggered = false;
  private zone4Triggered = false;
  private alarmTimer = 0;
  private tramCountdown = -1;
  private tramWaveTimer = 0;
  private wave = 1;
  private endlessWaveTimer = 0;
  private objectiveHint = 'CLEAR DECK-04 TO EVACUATION TRAM';

  // Run Stats
  private kills = 0;
  private limbsSevered = 0;
  private perfectDodges = 0;
  private stompKills = 0;
  private envKills = 0;
  private shotsFired = 0;
  private shotsHit = 0;

  // Reusable shared geometries/materials
  private bloodMat = new THREE.MeshBasicMaterial({ color: 0x8a0707 });
  private sparkMat = new THREE.MeshBasicMaterial({ color: 0xffcc44 });
  private stasisSparkMat = new THREE.MeshBasicMaterial({ color: 0x33eeff });
  private acidMat = new THREE.MeshBasicMaterial({ color: 0x99ff22 });
  private cubeGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
  private decalMat = new THREE.MeshBasicMaterial({
    color: 0x4b0303,
    transparent: true,
    opacity: 0.85,
    depthWrite: false
  });
  private decalGeo = new THREE.CircleGeometry(0.45, 10);

  constructor(container: HTMLElement, onStats: (stats: GameStats) => void) {
    this.container = container;
    this.onStats = onStats;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050608);
    this.scene.fog = new THREE.FogExp2(0x05070a, 0.036);

    this.camera = new THREE.PerspectiveCamera(60, container.clientWidth / container.clientHeight, 0.1, 90);

    this.setupEvents();
    this.startNewRun('campaign', 'menu');
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  public startNewRun(mode: GameMode, initialPhase: GamePhase = 'playing'): void {
    this.mode = mode;
    this.phase = initialPhase;

    while (this.scene.children.length > 0) {
      this.scene.remove(this.scene.children[0]);
    }

    const hemi = new THREE.HemisphereLight(0x2b3c4d, 0x0b0c10, 0.72);
    this.scene.add(hemi);

    this.enemies = [];
    this.kinesisObjects = [];
    this.heldKinesis = null;
    this.focusedKinesis = null;
    this.pickups = [];
    this.particles = [];
    this.projectiles = [];
    this.beamFlashes = [];
    this.explosionFlashes = [];
    this.bloodDecals = [];

    this.level = new LevelWorld(this.scene, mode);
    this.playerRig = new PlayerRig(this.scene);
    this.playerRig.onFootstep = (sprinting, injured) => {
      sound.playFootstep(sprinting, injured);
    };
    this.scene.add(this.playerRig.root);

    this.kinesisBracket = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshBasicMaterial({ color: 0x33eeff, wireframe: true, transparent: true, opacity: 0.75 })
    );
    this.kinesisBracket.visible = false;
    this.scene.add(this.kinesisBracket);

    const tetherGeo = new THREE.CylinderGeometry(0.015, 0.015, 1, 6);
    tetherGeo.rotateX(Math.PI / 2);
    this.kinesisTether = new THREE.Mesh(
      tetherGeo,
      new THREE.MeshBasicMaterial({ color: 0x44ffff, transparent: true, opacity: 0.75 })
    );
    this.kinesisTether.visible = false;
    this.scene.add(this.kinesisTether);

    const locGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.locatorLine = new THREE.Line(
      locGeo,
      new THREE.LineBasicMaterial({ color: 0x22eeff, transparent: true, opacity: 0.9 })
    );
    this.locatorLine.visible = false;
    this.scene.add(this.locatorLine);
    this.locatorTimer = 0;

    if (mode === 'campaign') {
      this.playerPos.set(0, 0, 17);
      this.objectiveHint = 'REACH EXTRACTION TRAM (PRESS [B] FOR LOCATOR)';
    } else {
      this.playerPos.set(0, 0, -24);
      this.objectiveHint = 'SURVIVE CONTAINMENT BREACH';
    }
    this.camFollowPos.copy(this.playerPos);
    this.playerYaw = 0;
    this.playerPitch = -0.04;
    this.playerVel.set(0, 0, 0);
    this.moveRelYaw = 0;
    this.quickTurnRemaining = 0;
    this.lastMouseX = null;
    this.lastMouseY = null;
    this.rmbDown = false;
    this.keys.clear();
    this.hp = 100;
    this.stasis = 100;
    this.medGels = 1;
    this.mag = 10;
    this.reserve = 26;
    this.orientation = 'horizontal';
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.recoil = 0;
    this.muzzleFlash = 0;
    this.hurtTimer = 0;
    this.damageFlash = 0;
    this.meleeTimer = 0;
    this.meleeStep = 0;
    this.meleeLungeVel.set(0, 0, 0);
    this.batonChargeCooldown = 0;
    this.stompTimer = 0;
    this.dodgeTimer = 0;
    this.dodgeCooldown = 0;
    this.iFrameTimer = 0;
    this.counterWindow = 0;
    this.hitStopTimer = 0;

    this.camSafeDist = 2.02;
    this.camSafeShoulder = 0.52;
    this.camSafeHeight = 1.5;
    this.camShake = 0;
    this.camRoll = 0;
    this.camPitchKick = 0;
    this.camYawKick = 0;
    this.camPunch.set(0, 0, 0);
    this.currentFov = 60;
    this.aimCameraBlend = 0;

    this.kills = 0;
    this.limbsSevered = 0;
    this.perfectDodges = 0;
    this.stompKills = 0;
    this.envKills = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.elapsedSeconds = 0;

    this.zone2Triggered = false;
    this.zone4Triggered = false;
    this.alarmTimer = 0;
    this.tramCountdown = -1;
    this.tramWaveTimer = 0;
    this.wave = 1;
    this.endlessWaveTimer = 2.0;

    this.populateObjects(mode);

    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.syncCameraAimImmediate();

    if (initialPhase === 'playing') {
      sound.init();
      this.requestLock();
    }
    this.emitStats();
  }

  private nextId(prefix: string): string {
    return `${prefix}_${++this.idCounter}`;
  }

  private populateObjects(mode: GameMode): void {
    if (this.level.fuseCore) {
      this.scene.add(this.level.fuseCore.mesh);
      this.kinesisObjects.push(this.level.fuseCore);
    }

    const addCanister = (x: number, z: number) => {
      const obj = this.level.createCanisterObject(this.nextId('can'), x, z);
      this.scene.add(obj.mesh);
      this.kinesisObjects.push(obj);
    };
    const addRebar = (x: number, z: number) => {
      const obj = this.level.createRebarObject(this.nextId('reb'), x, z);
      this.scene.add(obj.mesh);
      this.kinesisObjects.push(obj);
    };

    if (mode === 'campaign') {
      addCanister(4.5, 10.2);
      addCanister(-4.8, 3.0);
      addCanister(4.8, -2.5);
      addRebar(-6.5, 5.2);
      addRebar(6.5, 4.0);
      addCanister(-8.0, -9.5);
      addCanister(8.0, -14.0);
      addCanister(0, -17.0);
      addRebar(-9.5, -18.0);
      addRebar(9.5, -11.0);
      addCanister(-9.0, -25.0);
      addCanister(9.0, -25.0);
      addCanister(0, -32.0);
      addRebar(-11.0, -28.0);
      addRebar(11.0, -28.0);
      addRebar(0, -22.5);

      this.spawnEnemy('stalker', new THREE.Vector3(0.5, 0, 3.2), false);
    } else {
      addCanister(-8.5, -13);
      addCanister(8.5, -13);
      addCanister(-9.5, -28);
      addCanister(9.5, -28);
      addCanister(0, -31);
      addRebar(-10, -22);
      addRebar(10, -22);
      addRebar(-3, -10);
      addRebar(3, -10);
    }
  }

  private spawnEnemy(kind: EnemyKind, pos: THREE.Vector3, alerted = true): EnemyEntity {
    const e = new EnemyEntity(this.nextId(kind), kind, pos);
    e.alerted = alerted;
    this.scene.add(e.root);
    this.enemies.push(e);
    return e;
  }

  public requestLock(): void {
    try {
      this.renderer.domElement.requestPointerLock();
    } catch {
      // Ignore if blocked
    }
  }

  public resumeGame(): void {
    if (this.phase === 'paused') {
      this.phase = 'playing';
      sound.init();
      this.requestLock();
      this.emitStats();
    }
  }

  private setupEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('contextmenu', this.onContextMenu);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('contextmenu', this.onContextMenu);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  private onResize = (): void => {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (this.pointerLocked) {
      this.wasEverLocked = true;
    } else if (this.wasEverLocked && this.phase === 'playing') {
      this.phase = 'paused';
      this.rmbDown = false;
      this.keys.clear();
    }
    this.emitStats();
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    const sens = this.rmbDown ? 0.0014 : 0.00215;
    if (this.pointerLocked) {
      this.playerYaw -= e.movementX * sens;
      this.playerPitch = Math.max(-0.78, Math.min(0.72, this.playerPitch - e.movementY * sens));
    } else {
      if (this.lastMouseX !== null && this.lastMouseY !== null) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.playerYaw -= dx * sens * 1.3;
        this.playerPitch = Math.max(-0.78, Math.min(0.72, this.playerPitch - dy * sens * 1.3));
      }
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    sound.init();
    if (!this.pointerLocked) {
      this.requestLock();
    }

    if (e.button === 2) {
      if (!this.rmbDown) sound.playAimServo(true);
      this.rmbDown = true;
    } else if (e.button === 0) {
      this.handlePrimaryFireOrMelee();
    } else if (e.button === 1) {
      e.preventDefault();
      this.toggleCutterOrientation();
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 2) {
      if (this.rmbDown) sound.playAimServo(false);
      this.rmbDown = false;
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (this.phase !== 'playing') return;

    const firstPress = !this.keys.has(code);
    this.keys.add(code);
    if (!firstPress) return;

    if (code === 'KeyP' || (code === 'Escape' && !this.pointerLocked)) {
      this.phase = 'paused';
      this.rmbDown = false;
      this.keys.clear();
      this.emitStats();
      return;
    }

    if (code === 'KeyQ') {
      this.toggleCutterOrientation();
    } else if (code === 'KeyR') {
      this.startReload();
    } else if (code === 'KeyC' || code === 'KeyZ') {
      this.castStasis();
    } else if (code === 'KeyE') {
      this.triggerKinesis();
    } else if (code === 'KeyF') {
      this.triggerStompOrInteract();
    } else if (code === 'KeyH' || code === 'Digit1') {
      this.useMedGel();
    } else if (code === 'KeyB' || code === 'KeyG') {
      this.triggerLocatorBeam();
    } else if (code === 'KeyX') {
      if (this.quickTurnRemaining <= 0.02) {
        this.quickTurnRemaining = Math.PI;
        sound.playQuickTurn();
      }
    } else if (code === 'Space') {
      e.preventDefault();
      const dir = this.keys.has('KeyA') ? -1 : this.keys.has('KeyD') ? 1 : 0;
      this.triggerDodge(dir, false);
    } else if (code === 'KeyA' || code === 'KeyD') {
      if (!this.rmbDown && this.hasIncomingMeleeThreat()) {
        this.triggerDodge(code === 'KeyA' ? -1 : 1, true);
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private toggleCutterOrientation(): void {
    this.orientation = this.orientation === 'horizontal' ? 'vertical' : 'horizontal';
    sound.playCutterRotate();
  }

  private startReload(): void {
    if (this.reloadTimer > 0 || this.mag >= this.maxMag || this.reserve <= 0) return;
    this.reloadTimer = 0.65;
    sound.playReload();
  }

  private useMedGel(): void {
    if (this.medGels <= 0 || this.hp >= this.maxHp) return;
    this.medGels--;
    this.hp = Math.min(this.maxHp, this.hp + 52);
    sound.playHeal();
    this.spawnParticles(this.playerPos.clone().add(new THREE.Vector3(0, 1.3, 0)), 10, 0x22ff66, 2.5);
  }

  private triggerLocatorBeam(): void {
    const goal = this.getCurrentObjectivePos();
    const pts = this.level.buildBreadcrumbPath(this.playerPos, goal);
    this.locatorLine.geometry.setFromPoints(pts);
    this.locatorLine.visible = true;
    this.locatorTimer = 3.0;
    sound.playLocatorPing();
  }

  private getCurrentObjectivePos(): THREE.Vector3 {
    if (this.mode === 'endless') return new THREE.Vector3(0, 0, -28);
    if (!this.level.fuseInserted) {
      if (this.heldKinesis?.kind === 'fuse') {
        return this.level.fuseSocketPos.clone();
      }
      if (this.level.fuseCore && this.level.fuseCore.active) {
        return this.level.fuseCore.pos.clone();
      }
      return this.level.fuseSocketPos.clone();
    }
    if (!this.level.tramDoor.isOpen) {
      return new THREE.Vector3(0, 0, -34.2);
    }
    return new THREE.Vector3(0, 0, -37.2);
  }

  private hasIncomingMeleeThreat(): EnemyEntity | null {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.attackState === 'windup' || (e.attackState === 'strike' && !e.swingHitApplied)) {
        const d = e.pos.distanceTo(this.playerPos);
        if (d < (e.kind === 'brute' ? 4.4 : 3.5)) {
          return e;
        }
      }
    }
    return null;
  }

  private pickSafeSideDirection(): number {
    const right = new THREE.Vector3(Math.cos(this.playerYaw), 0, -Math.sin(this.playerYaw));
    const chest = this.playerPos.clone().add(new THREE.Vector3(0, 1.1, 0));
    const hitR = this.level.raycastWorld(chest, right, 2.4, ['crate']);
    const hitL = this.level.raycastWorld(chest, right.clone().negate(), 2.4, ['crate']);
    const spaceR = hitR ? hitR.dist : 2.4;
    const spaceL = hitL ? hitL.dist : 2.4;
    if (Math.abs(spaceR - spaceL) > 0.35) {
      return spaceR > spaceL ? 1 : -1;
    }
    return Math.random() < 0.5 ? 1 : -1;
  }

  private triggerDodge(dir: number, reactiveCallisto: boolean): void {
    if (this.dodgeTimer > 0 || this.dodgeCooldown > 0 || this.stompTimer > 0) return;

    const threat = this.hasIncomingMeleeThreat();
    const isPerfect = Boolean(threat) || reactiveCallisto;

    let resolvedDir = dir;
    if (resolvedDir === 0 && threat && !this.keys.has('KeyS')) {
      resolvedDir = this.pickSafeSideDirection();
    }

    this.dodgeDir = resolvedDir;
    this.dodgeDuration = 0.38;
    this.dodgeTimer = this.dodgeDuration;
    this.dodgeCooldown = isPerfect ? 0.24 : 0.58;
    this.iFrameTimer = 0.44;
    this.meleeTimer = 0;
    this.meleeLungeVel.set(0, 0, 0);

    const right = new THREE.Vector3(Math.cos(this.playerYaw), 0, -Math.sin(this.playerYaw));
    const fwd = new THREE.Vector3(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));

    if (resolvedDir === 0) {
      this.dodgeVel.copy(fwd).multiplyScalar(-10.2);
    } else {
      this.dodgeVel.copy(right).multiplyScalar(resolvedDir * 11.2);
    }

    if (threat) {
      threat.attackState = 'recover';
      threat.attackTimer = 1.0;
      threat.swingHitApplied = true;
      threat.exposedTimer = 1.5;
      this.counterWindow = 1.5;
      this.perfectDodges++;
      this.hitStopTimer = 0.045;
      this.camPunch.addScaledVector(right, resolvedDir * 0.08);
    }

    sound.playDodgeWeave(Boolean(threat));
  }

  private handlePrimaryFireOrMelee(): void {
    if (this.heldKinesis) {
      this.throwHeldKinesis();
      return;
    }

    if (this.rmbDown) {
      this.firePlasmaCutter();
    } else {
      this.swingStunBaton();
    }
  }

  private computeAimConvergePoint(): { origin: THREE.Vector3; dir: THREE.Vector3; point: THREE.Vector3 } {
    this.syncCameraAimImmediate();
    const camPos = this.camera.position.clone();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();

    const shoulder = this.playerPos.clone().add(new THREE.Vector3(0, 1.45, 0));
    const forwardDist = Math.max(0.2, shoulder.sub(camPos).dot(dir) - 0.15);
    const origin = camPos.clone().addScaledVector(dir, forwardDist);

    let bestDist = 45;
    const worldHit = this.level.raycastWorld(origin, dir, 45);
    if (worldHit) bestDist = worldHit.dist;

    for (const e of this.enemies) {
      if (!e.alive) continue;
      e.root.updateMatrixWorld(true);
      for (const limb of e.limbs.values()) {
        if (!limb.intact) continue;
        const pA = new THREE.Vector3();
        const pB = new THREE.Vector3();
        limb.boneStart.getWorldPosition(pA);
        limb.boneEnd.getWorldPosition(pB);
        const hit = this.raySegmentDistance(origin, dir, bestDist, pA, pB, limb.hitRadius + 0.04);
        if (hit && hit.t < bestDist) {
          bestDist = hit.t;
        }
      }
    }

    return {
      origin,
      dir,
      point: origin.clone().addScaledVector(dir, bestDist)
    };
  }

  private firePlasmaCutter(): void {
    if (this.fireCooldown > 0 || this.reloadTimer > 0) return;
    if (this.mag <= 0) {
      sound.playDryFire();
      if (this.reserve > 0) this.startReload();
      return;
    }

    this.mag--;
    this.fireCooldown = 0.25;
    this.recoil = 1.0;
    this.muzzleFlash = 1.0;
    this.camShake = Math.max(this.camShake, 0.065);
    this.camPitchKick += 0.016;
    this.camYawKick += (Math.random() - 0.5) * 0.008;
    this.shotsFired++;
    sound.playPlasmaShot();

    this.scene.updateMatrixWorld(true);
    const muzzle = new THREE.Vector3();
    this.playerRig.muzzleAnchor.getWorldPosition(muzzle);

    const { point: convergePoint } = this.computeAimConvergePoint();
    const shotDir = convergePoint.clone().sub(muzzle).normalize();

    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
    const spreadAxis = this.orientation === 'horizontal' ? camRight : camUp;

    const worldHit = this.level.raycastWorld(muzzle, shotDir, 45);
    const maxShotDist = worldHit ? worldHit.dist : 45;

    let hitPropDist = maxShotDist;
    let hitCanister: KinesisObject | null = null;
    for (const k of this.kinesisObjects) {
      if (!k.active || k.kind !== 'canister') continue;
      const toObj = k.pos.clone().sub(muzzle);
      const t = toObj.dot(shotDir);
      if (t > 0 && t < hitPropDist) {
        const perp = toObj.lengthSq() - t * t;
        if (perp <= (k.radius + 0.14) ** 2) {
          hitPropDist = t;
          hitCanister = k;
        }
      }
    }

    const offsets = [-0.16, 0, 0.16];
    let bestEnemy: EnemyEntity | null = null;
    let bestLimb: LimbState | null = null;
    let bestDist = hitPropDist;
    let bestHitPoint = muzzle.clone().addScaledVector(shotDir, maxShotDist);

    const priorityScore = (id: LimbId): number => {
      if (id === 'sac' || id === 'backCore') return 4;
      if (id === 'legL' || id === 'legR' || id === 'armL' || id === 'armR') return 3;
      if (id === 'head') return 2;
      return 1;
    };
    let bestPrio = 0;

    for (const e of this.enemies) {
      if (!e.alive) continue;
      e.root.updateMatrixWorld(true);

      for (const limb of e.limbs.values()) {
        if (!limb.intact) continue;
        const pA = new THREE.Vector3();
        const pB = new THREE.Vector3();
        limb.boneStart.getWorldPosition(pA);
        limb.boneEnd.getWorldPosition(pB);

        for (const off of offsets) {
          const rOrig = muzzle.clone().addScaledVector(spreadAxis, off * 0.25);
          const rEnd = muzzle
            .clone()
            .addScaledVector(shotDir, hitPropDist)
            .addScaledVector(spreadAxis, off);
          const rDir = rEnd.sub(rOrig).normalize();

          const res = this.raySegmentDistance(
            rOrig,
            rDir,
            hitPropDist,
            pA,
            pB,
            limb.hitRadius + 0.08
          );
          if (res !== null) {
            const prio = priorityScore(limb.id);
            if (res.t < bestDist - 0.35 || (Math.abs(res.t - bestDist) <= 0.45 && prio > bestPrio)) {
              bestDist = res.t;
              bestEnemy = e;
              bestLimb = limb;
              bestPrio = prio;
              bestHitPoint = res.hitPoint;
            }
          }
        }
      }
    }

    this.spawnPlasmaBeamFlash(
      muzzle,
      bestEnemy ? bestHitPoint : muzzle.clone().addScaledVector(shotDir, hitPropDist)
    );

    if (bestEnemy && bestLimb) {
      this.shotsHit++;
      this.applyPlasmaLimbHit(bestEnemy, bestLimb, bestHitPoint);
    } else if (hitCanister) {
      this.shotsHit++;
      this.detonateCanister(hitCanister);
    } else if (worldHit) {
      if (worldHit.collider.tag === 'crate') {
        const crate = this.level.crates.find((c) => c.collider.id === worldHit.collider.id && !c.broken);
        if (crate) {
          crate.hp -= 35;
          if (crate.hp <= 0) this.shatterCrate(crate);
        }
      }
      sound.playArmorDeflect();
      this.spawnParticles(worldHit.point, 8, 0xffaa33, 4.2);
    }

    if (this.mag === 0 && this.reserve > 0) {
      this.startReload();
    }
  }

  private raySegmentDistance(
    rayOrigin: THREE.Vector3,
    rayDir: THREE.Vector3,
    maxDist: number,
    segA: THREE.Vector3,
    segB: THREE.Vector3,
    radius: number
  ): { t: number; hitPoint: THREE.Vector3 } | null {
    const u = rayDir;
    const v = segB.clone().sub(segA);
    const w = rayOrigin.clone().sub(segA);

    const a = u.dot(u);
    const b = u.dot(v);
    const c = v.dot(v);
    const d = u.dot(w);
    const e = v.dot(w);
    const D = a * c - b * b;

    let sc: number;
    let tc: number;

    if (D < 1e-5) {
      sc = 0;
      tc = c > 1e-5 ? e / c : 0;
    } else {
      sc = (b * e - c * d) / D;
      tc = (a * e - b * d) / D;
    }

    sc = Math.max(0, Math.min(maxDist, sc));
    tc = Math.max(0, Math.min(1, tc));

    const pSeg = segA.clone().addScaledVector(v, tc);
    sc = Math.max(0, Math.min(maxDist, pSeg.clone().sub(rayOrigin).dot(u)));
    const pRay = rayOrigin.clone().addScaledVector(u, sc);

    if (pRay.distanceToSquared(pSeg) <= radius * radius) {
      return { t: sc, hitPoint: pSeg };
    }
    return null;
  }

  private applyPlasmaLimbHit(enemy: EnemyEntity, limb: LimbState, hitPoint: THREE.Vector3): void {
    if (limb.armored) {
      sound.playArmorDeflect();
      this.spawnParticles(hitPoint, 12, 0xffcc44, 5.5);
      enemy.alerted = true;
      return;
    }

    let dmg = 34;

    const isLegOrHead = limb.id === 'legL' || limb.id === 'legR' || limb.id === 'head';
    const isArm = limb.id === 'armL' || limb.id === 'armR';
    if (this.orientation === 'horizontal' && isLegOrHead && !enemy.crawling) {
      dmg *= 1.55;
    } else if (this.orientation === 'vertical' && (isArm || enemy.crawling)) {
      dmg *= 1.55;
    }

    if (enemy.exposedTimer > 0 || this.counterWindow > 0) {
      dmg *= 1.95;
      enemy.exposedTimer = 0;
      this.counterWindow = 0;
    }

    if (limb.id === 'torso') {
      sound.playFleshHit();
      this.spawnParticles(hitPoint, 7, 0x990808, 3.0);
      enemy.hp -= 16;
      enemy.stunTimer = Math.max(enemy.stunTimer, 0.12);
      if (enemy.hp <= 0) this.killEnemy(enemy, false);
      return;
    }

    if (limb.id === 'sac') {
      limb.hp -= dmg;
      sound.playFleshHit();
      this.spawnParticles(hitPoint, 14, 0x99ff22, 4.5);
      if (limb.hp <= 0) {
        enemy.severLimb('sac');
        this.spawnExplosion(hitPoint, 0x88ff22, 3.4, 95, true);
      }
      return;
    }

    if (limb.id === 'backCore') {
      dmg *= 1.7;
      limb.hp -= dmg;
      enemy.hp -= dmg;
      sound.playFleshHit();
      this.spawnParticles(hitPoint, 12, 0xff8822, 4.5);
      if (limb.hp <= 0 || enemy.hp <= 0) {
        this.killEnemy(enemy, true);
      }
      return;
    }

    limb.hp -= dmg;
    enemy.hp -= dmg * 0.45;
    enemy.alerted = true;
    enemy.stunTimer = Math.max(enemy.stunTimer, 0.24);
    this.spawnParticles(hitPoint, 10, 0xaa0808, 4.2);

    if (limb.hp <= 0) {
      const didSever = enemy.severLimb(limb.id);
      if (didSever) {
        this.limbsSevered++;
        this.hitStopTimer = 0.05;
        this.camShake = Math.max(this.camShake, 0.1);
        sound.playLimbSever();
        this.spawnParticles(hitPoint, 22, 0xbb0a0a, 6.0);
        this.spawnBloodDecal(enemy.pos);

        enemy.hp -= enemy.maxHp * 0.36;
        enemy.stunTimer = Math.max(enemy.stunTimer, 0.55);

        if (limb.id === 'armL' || limb.id === 'armR') {
          this.spawnSeveredBlade(hitPoint);
        }

        if (enemy.hp <= 0 || enemy.checkLethalDismemberment()) {
          this.killEnemy(enemy, false);
        }
      }
    } else {
      sound.playFleshHit();
    }
  }

  private spawnSeveredBlade(pos: THREE.Vector3): void {
    const bladeGroup = new THREE.Group();
    const p = new THREE.Vector3(pos.x, 0.28, pos.z);
    bladeGroup.position.copy(p);
    bladeGroup.rotation.x = Math.PI / 2;

    const bone = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.85, 0.14),
      new THREE.MeshStandardMaterial({ color: 0xb8a38b, roughness: 0.45 })
    );
    const tip = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.24, 0.15),
      new THREE.MeshStandardMaterial({ color: 0x8a0909, roughness: 0.3 })
    );
    tip.position.y = 0.32;
    bladeGroup.add(bone, tip);
    this.scene.add(bladeGroup);

    const kObj: KinesisObject = {
      id: this.nextId('blade'),
      kind: 'blade',
      mesh: bladeGroup,
      pos: p,
      vel: new THREE.Vector3((Math.random() - 0.5) * 4, 3.5, (Math.random() - 0.5) * 4),
      radius: 0.25,
      mass: 0.6,
      thrown: false,
      thrownByPlayer: false,
      active: true,
      life: 45,
      spinAxis: new THREE.Vector3(0, 1, 0),
      damage: 110
    };
    this.kinesisObjects.push(kObj);

    const blades = this.kinesisObjects.filter((k) => k.kind === 'blade' && k.active);
    if (blades.length > 10) {
      blades[0].active = false;
      this.scene.remove(blades[0].mesh);
    }
  }

  private swingStunBaton(): void {
    if (this.meleeTimer > 0 || this.stompTimer > 0 || this.dodgeTimer > 0) return;

    if (this.meleeComboReset <= 0) {
      this.meleeStep = 0;
    } else {
      this.meleeStep = (this.meleeStep + 1) % 3;
    }

    const counterBoost = this.counterWindow > 0 ? 1.18 : 1.0;
    this.meleeDuration = (this.meleeStep === 2 ? 0.44 : 0.31) / counterBoost;
    this.meleeTimer = this.meleeDuration;
    this.meleeComboReset = 0.95;
    this.meleeHitApplied = false;

    const fwd = new THREE.Vector3(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));

    // Callisto-style soft magnetic forward lunge toward nearest in-front threat
    let bestTarget: EnemyEntity | null = null;
    let bestDist = 3.2;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const toE = e.pos.clone().sub(this.playerPos);
      toE.y = 0;
      const d = toE.length();
      if (d < bestDist && d > 0.2 && toE.divideScalar(d).dot(fwd) > 0.35) {
        bestDist = d;
        bestTarget = e;
      }
    }

    if (bestTarget) {
      const toTarget = bestTarget.pos.clone().sub(this.playerPos);
      const targetYaw = Math.atan2(-toTarget.x, -toTarget.z);
      let diff = targetYaw - this.playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerYaw += diff * 0.45;
    }

    const lungeDir = new THREE.Vector3(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    const lungeSpd = (this.meleeStep === 2 ? 6.2 : 4.2) * counterBoost;
    this.meleeLungeVel.copy(lungeDir).multiplyScalar(lungeSpd);

    sound.playMeleeSwing(this.meleeStep);
  }

  private resolveMeleeHit(): void {
    const fwd = new THREE.Vector3(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    const reach = this.meleeStep === 2 ? 2.7 : 2.4;
    let hitAnything = false;

    const batonCharged = this.batonChargeCooldown <= 0;

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const toEnemy = e.pos.clone().sub(this.playerPos);
      toEnemy.y = 0;
      const dist = toEnemy.length();
      if (dist > reach + e.radius) continue;
      const dir = dist > 0.01 ? toEnemy.clone().divideScalar(dist) : fwd;
      if (dir.dot(fwd) < 0.22 && dist > 0.95) continue;

      hitAnything = true;
      const isCounter = e.exposedTimer > 0 || this.counterWindow > 0;
      let dmg = this.meleeStep === 2 ? 66 : 38;
      if (isCounter) {
        dmg *= 1.8;
        e.exposedTimer = 0;
        this.counterWindow = 0;
      }

      const enemyFwd = new THREE.Vector3(Math.sin(e.yaw), 0, Math.cos(e.yaw));
      const hittingFront = dir.dot(enemyFwd) < -0.25;
      if (e.kind === 'brute' && hittingFront && !isCounter && e.stasisTimer <= 0) {
        dmg *= 0.35;
        sound.playArmorDeflect();
      }

      e.hp -= dmg;
      e.alerted = true;
      e.attackState = 'idle';
      e.stunTimer = Math.max(e.stunTimer, batonCharged ? 1.15 : 0.55);

      const pushForce = this.meleeStep === 2 ? 12.8 : isCounter ? 9.8 : 5.4;
      e.knockbackVel.copy(fwd).multiplyScalar(pushForce);

      const impactPos = e.pos.clone().add(new THREE.Vector3(0, 1.1, 0));
      this.spawnParticles(impactPos, batonCharged ? 16 : 10, batonCharged ? 0x33ddff : 0xaa0909, 5);

      if (e.hp <= 0) {
        this.killEnemy(e, false);
      }
    }

    for (const c of this.level.crates) {
      if (c.broken) continue;
      const toC = c.pos.clone().sub(this.playerPos);
      toC.y = 0;
      const d = toC.length();
      if (d < 2.25 && toC.normalize().dot(fwd) > 0.25) {
        this.shatterCrate(c);
        hitAnything = true;
      }
    }

    if (hitAnything) {
      sound.playMeleeImpact(batonCharged);
      if (batonCharged) {
        this.batonChargeCooldown = 2.6;
        this.muzzleFlash = Math.max(this.muzzleFlash, 0.75);
      }
      this.hitStopTimer = this.meleeStep === 2 ? 0.07 : 0.045;
      this.camShake = Math.max(this.camShake, this.meleeStep === 2 ? 0.16 : 0.09);
      this.camPunch.addScaledVector(fwd, -0.07);
    }
  }

  private triggerStompOrInteract(): void {
    for (const s of this.level.stasisStations) {
      if (s.cooldown <= 0 && s.pos.distanceTo(this.playerPos) < 2.5 && this.stasis < this.maxStasis) {
        this.stasis = this.maxStasis;
        s.cooldown = 16;
        sound.playPickup();
        this.spawnParticles(s.pos.clone(), 16, 0x22eeff, 3.5);
        return;
      }
    }

    if (this.stompTimer > 0 || this.dodgeTimer > 0) return;
    this.stompTimer = 0.42;
    this.stompHitApplied = false;
    this.meleeTimer = 0;
    this.meleeLungeVel.set(0, 0, 0);
  }

  private resolveBootStomp(): void {
    sound.playStomp();
    this.camShake = Math.max(this.camShake, 0.19);
    this.camPunch.y -= 0.1;
    const fwd = new THREE.Vector3(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    const stompSpot = this.playerPos.clone().addScaledVector(fwd, 0.85);
    this.spawnParticles(stompSpot.clone().add(new THREE.Vector3(0, 0.1, 0)), 14, 0x8899aa, 4.5);

    for (const c of this.level.crates) {
      if (c.broken) continue;
      const d = Math.hypot(c.pos.x - stompSpot.x, c.pos.z - stompSpot.z);
      if (d < 1.65) {
        this.shatterCrate(c);
      }
    }

    for (const e of this.enemies) {
      const d = Math.hypot(e.pos.x - stompSpot.x, e.pos.z - stompSpot.z);
      if (d > 1.75) continue;

      if (e.alive && (e.crawling || e.stunTimer > 0.3)) {
        e.hp -= 105;
        this.hitStopTimer = 0.06;
        sound.playLimbSever();
        this.spawnParticles(e.pos.clone().add(new THREE.Vector3(0, 0.35, 0)), 18, 0xaa0808, 5);
        this.spawnBloodDecal(e.pos);
        if (e.hp <= 0) {
          this.stompKills++;
          this.killEnemy(e, false);
        }
      } else if (!e.alive && !e.corpseStomped) {
        e.corpseStomped = true;
        this.hitStopTimer = 0.04;
        sound.playLimbSever();
        this.spawnParticles(e.pos.clone().add(new THREE.Vector3(0, 0.25, 0)), 16, 0x990707, 4.5);
        this.spawnBloodDecal(e.pos);
        const dropKind: PickupKind =
          this.hp < 55 && Math.random() < 0.45 ? 'med' : Math.random() < 0.72 ? 'ammo' : 'stasis';
        this.spawnPickup(dropKind, e.pos);
      }
    }
  }

  private castStasis(): void {
    if (this.stasis < 25) {
      sound.playDryFire();
      return;
    }
    this.stasis -= 25;
    sound.playStasisCast();

    const origin = this.playerPos.clone().add(new THREE.Vector3(0, 1.45, 0));
    const { point } = this.computeAimConvergePoint();
    const dir = point.sub(origin).normalize();

    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x33eeff })
    );
    sphere.position.copy(origin);
    this.scene.add(sphere);

    this.projectiles.push({
      mesh: sphere,
      pos: origin,
      vel: dir.multiplyScalar(28),
      kind: 'stasis',
      life: 2.0,
      radius: 0.22
    });
  }

  private detonateStasisBlast(center: THREE.Vector3): void {
    sound.playStasisHit();
    this.spawnParticles(center, 26, 0x33eeff, 6.5);

    const ring = new THREE.Mesh(
      new THREE.SphereGeometry(2.6, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0x22ccff, wireframe: true, transparent: true, opacity: 0.7 })
    );
    ring.position.copy(center);
    this.scene.add(ring);
    const light = new THREE.PointLight(0x22eeff, 4, 9);
    light.position.copy(center);
    this.scene.add(light);
    this.explosionFlashes.push({ light, sphere: ring, life: 0.35, maxLife: 0.35 });

    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.pos.distanceTo(center) <= 3.1) {
        e.stasisTimer = 4.8;
      }
    }

    for (const t of this.level.turbines) {
      if (t.pos.distanceTo(center) <= 3.6) {
        t.stasisTimer = 5.8;
      }
    }
  }

  private findBestKinesisTarget(): KinesisObject | null {
    this.syncCameraAimImmediate();
    const camOrig = this.camera.position.clone();
    const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();

    let bestObj: KinesisObject | null = null;
    let bestScore = -1;

    for (const k of this.kinesisObjects) {
      if (!k.active || k.thrown) continue;
      const dist = k.pos.distanceTo(this.playerPos);
      if (dist > 15.5) continue;

      const toObj = k.pos.clone().sub(camOrig);
      const len = toObj.length();
      if (len < 0.5) continue;
      const dot = toObj.divideScalar(len).dot(camDir);
      if (dot < 0.88) continue;

      if (!this.level.hasLineOfSight(this.playerPos, k.pos)) continue;
      const score = dot * 10 - dist * 0.25;
      if (score > bestScore) {
        bestScore = score;
        bestObj = k;
      }
    }
    return bestObj;
  }

  private findGrabbableEnemy(): EnemyEntity | null {
    const camOrig = this.camera.position.clone();
    const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();

    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.kind === 'brute') continue;
      const canGrab = e.crawling || e.stasisTimer > 0 || e.stunTimer > 0.1 || e.exposedTimer > 0;
      if (!canGrab) continue;

      const dist = e.pos.distanceTo(this.playerPos);
      if (dist > 11.5) continue;
      const center = e.pos.clone().add(new THREE.Vector3(0, 0.9, 0));
      const dot = center.sub(camOrig).normalize().dot(camDir);
      if (dot > 0.9 && this.level.hasLineOfSight(this.playerPos, e.pos)) {
        return e;
      }
    }
    return null;
  }

  private triggerKinesis(): void {
    if (this.heldKinesis) {
      if (this.heldKinesis.kind === 'fuse' && this.heldKinesis.pos.distanceTo(this.level.fuseSocketPos) < 3.4) {
        this.insertFuseCore();
        return;
      }
      if (this.heldKinesis.kind === 'enemy' && this.heldKinesis.enemyRef) {
        const e = this.heldKinesis.enemyRef as EnemyEntity;
        e.pos.y = 0;
        this.heldKinesis = null;
        return;
      }
      this.heldKinesis.vel.set(0, 0, 0);
      this.heldKinesis = null;
      return;
    }

    const obj = this.focusedKinesis || this.findBestKinesisTarget();
    if (obj) {
      this.heldKinesis = obj;
      obj.thrown = false;
      sound.playKinesisGrab();

      if (obj.kind === 'fuse' && !this.level.fuseTriggeredAmbush) {
        this.triggerFuseLockdownAmbush();
      }
      return;
    }

    const grabbableEnemy = this.findGrabbableEnemy();
    if (grabbableEnemy) {
      const proxy: KinesisObject = {
        id: this.nextId('grp_enemy'),
        kind: 'enemy',
        mesh: grabbableEnemy.root,
        pos: grabbableEnemy.pos.clone(),
        vel: new THREE.Vector3(),
        radius: grabbableEnemy.radius,
        mass: 1.2,
        thrown: false,
        thrownByPlayer: false,
        active: true,
        life: 3,
        spinAxis: new THREE.Vector3(0, 1, 0),
        enemyRef: grabbableEnemy,
        damage: 90
      };
      this.heldKinesis = proxy;
      grabbableEnemy.stunTimer = 2.0;
      sound.playKinesisGrab();
    }
  }

  private throwHeldKinesis(): void {
    const obj = this.heldKinesis;
    if (!obj) return;
    this.heldKinesis = null;

    const { point } = this.computeAimConvergePoint();
    const dir = point.sub(obj.pos).normalize();

    if (obj.kind === 'enemy' && obj.enemyRef) {
      const e = obj.enemyRef as EnemyEntity;
      e.pos.y = 0;
      e.knockbackVel.copy(dir).setY(0).normalize().multiplyScalar(22);
      e.stunTimer = 1.2;
      sound.playKinesisThrow();
      return;
    }

    obj.vel.copy(dir).multiplyScalar(obj.kind === 'rebar' || obj.kind === 'blade' ? 32 : 25);
    obj.thrown = true;
    obj.thrownByPlayer = true;
    sound.playKinesisThrow();
  }

  private triggerFuseLockdownAmbush(): void {
    this.level.fuseTriggeredAmbush = true;
    this.objectiveHint = 'SLOT POWER CORE INTO QUARANTINE DOOR SOCKET';
    sound.playAlarmPulse();

    this.spawnEnemy('stalker', new THREE.Vector3(-10.2, 0, -8.5));
    this.spawnEnemy('twitcher', new THREE.Vector3(10.2, 0, -10.5));
    this.spawnEnemy('spitter', new THREE.Vector3(-9.5, 0, -18.0));
    this.spawnEnemy('brute', new THREE.Vector3(0, 0, -17.5));
  }

  private insertFuseCore(): void {
    if (this.level.fuseInserted || !this.level.fuseCore) return;
    this.level.fuseInserted = true;
    this.heldKinesis = null;
    this.level.fuseCore.active = false;
    this.level.fuseCore.thrown = false;
    this.level.fuseCore.pos.copy(this.level.fuseSocketPos).add(new THREE.Vector3(0, 0, 0.25));
    this.level.fuseCore.mesh.position.copy(this.level.fuseCore.pos);
    this.level.fuseSocketLight.color.setHex(0x22ff66);
    (this.level.fuseSocketRing.material as THREE.MeshStandardMaterial).color.setHex(0x22ff66);
    (this.level.fuseSocketRing.material as THREE.MeshStandardMaterial).emissive.setHex(0x11cc44);

    this.level.unlockDoor(this.level.quarantineDoor);
    sound.playDoorOpen();
    sound.playPickup();
    this.objectiveHint = 'ENTER REACTOR BAY & HOLD FOR EXTRACTION TRAM';
  }

  private shatterCrate(crate: SupplyCrate): void {
    if (crate.broken) return;
    crate.broken = true;
    crate.collider.blocksPlayer = false;
    crate.collider.blocksProjectiles = false;
    this.scene.remove(crate.mesh);
    sound.playMeleeImpact(false);
    this.spawnParticles(crate.pos.clone(), 12, 0x667788, 4.5);

    const bias = crate.lootBias;
    const roll = Math.random();
    const kind: PickupKind =
      bias === 'ammo'
        ? 'ammo'
        : bias === 'med'
          ? 'med'
          : bias === 'stasis'
            ? 'stasis'
            : roll < 0.55
              ? 'ammo'
              : roll < 0.8
                ? 'med'
                : 'stasis';

    this.spawnPickup(kind, crate.pos);
  }

  private spawnPickup(kind: PickupKind, pos: THREE.Vector3): void {
    const group = new THREE.Group();
    const p = new THREE.Vector3(pos.x, 0.3, pos.z);
    group.position.copy(p);

    const color = kind === 'ammo' ? 0x33ddff : kind === 'med' ? 0x22ff66 : 0x2299ff;
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.2, 0.22),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.2,
        roughness: 0.3
      })
    );
    group.add(box);
    this.scene.add(group);

    this.pickups.push({
      id: this.nextId('pk'),
      kind,
      pos: p,
      mesh: group,
      vel: new THREE.Vector3((Math.random() - 0.5) * 2.5, 3.2, (Math.random() - 0.5) * 2.5),
      life: 90,
      collected: false
    });
  }

  private detonateCanister(can: KinesisObject): void {
    if (!can.active) return;
    can.active = false;
    this.scene.remove(can.mesh);
    this.spawnExplosion(can.pos, 0xff5511, 5.2, 210, false);
  }

  private spawnExplosion(
    center: THREE.Vector3,
    colorHex: number,
    radius: number,
    damage: number,
    isAcid: boolean
  ): void {
    sound.playExplosion();
    this.camShake = Math.max(this.camShake, 0.34);
    this.spawnParticles(center, 34, colorHex, 9.5);

    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 0.72, 12, 12),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.65 })
    );
    sphere.position.copy(center);
    this.scene.add(sphere);

    const light = new THREE.PointLight(colorHex, 7, 16);
    light.position.copy(center).add(new THREE.Vector3(0, 0.6, 0));
    this.scene.add(light);

    this.explosionFlashes.push({ light, sphere, life: 0.42, maxLife: 0.42 });

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dist = e.pos.distanceTo(center);
      if (dist <= radius) {
        const falloff = 1 - (dist / radius) * 0.55;
        e.hp -= damage * falloff;
        e.stunTimer = Math.max(e.stunTimer, 0.9);
        const push = e.pos.clone().sub(center).setY(0).normalize().multiplyScalar(11 * falloff);
        e.knockbackVel.add(push);

        if (!isAcid && falloff > 0.45) {
          const candidates: LimbId[] = ['legL', 'legR', 'armL', 'armR'];
          const pick = candidates[Math.floor(Math.random() * candidates.length)];
          if (e.severLimb(pick)) {
            this.limbsSevered++;
            this.spawnBloodDecal(e.pos);
          }
        }

        if (e.hp <= 0 || e.checkLethalDismemberment()) {
          this.killEnemy(e, false);
        }
      }
    }

    for (const c of this.level.crates) {
      if (!c.broken && c.pos.distanceTo(center) <= radius) {
        this.shatterCrate(c);
      }
    }
    for (const other of this.kinesisObjects) {
      if (other.active && other.kind === 'canister' && other.pos.distanceTo(center) <= radius * 0.85) {
        this.detonateCanister(other);
      }
    }

    const pDist = this.playerPos.distanceTo(center);
    if (pDist < radius * 0.7 && this.iFrameTimer <= 0) {
      this.damagePlayer(isAcid ? 18 : 26);
    }
  }

  private killEnemy(e: EnemyEntity, envKill: boolean): void {
    if (!e.alive) return;
    e.alive = false;
    e.attackState = 'idle';
    this.kills++;
    if (envKill) this.envKills++;
    sound.playMonsterDeath();
    this.spawnBloodDecal(e.pos);

    if (this.heldKinesis?.enemyRef === e) {
      this.heldKinesis = null;
    }

    const dead = this.enemies.filter((x) => !x.alive);
    if (dead.length > 14) {
      const oldest = dead[0];
      this.scene.remove(oldest.root);
      this.enemies = this.enemies.filter((x) => x !== oldest);
    }
  }

  private damagePlayer(amount: number): void {
    if (this.iFrameTimer > 0 || this.phase !== 'playing') return;
    this.hp = Math.max(0, this.hp - amount);
    this.hurtTimer = 0.34;
    this.damageFlash = 1.0;
    this.camShake = Math.max(this.camShake, 0.24);
    this.camPitchKick -= 0.04;
    this.iFrameTimer = 0.5;
    sound.playPlayerHurt();
    this.spawnParticles(this.playerPos.clone().add(new THREE.Vector3(0, 1.2, 0)), 10, 0xaa0808, 3.5);

    if (this.hp <= 0) {
      this.phase = 'dead';
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
      this.emitStats();
    }
  }

  private spawnPlasmaBeamFlash(start: THREE.Vector3, end: THREE.Vector3): void {
    const dir = end.clone().sub(start);
    const len = Math.max(0.1, dir.length());
    const mid = start.clone().addScaledVector(dir, 0.5);

    const geo = new THREE.BoxGeometry(
      this.orientation === 'horizontal' ? 0.24 : 0.03,
      this.orientation === 'horizontal' ? 0.03 : 0.24,
      len
    );
    const mat = new THREE.MeshBasicMaterial({ color: 0x66ffff, transparent: true, opacity: 0.9 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(mid);
    mesh.lookAt(end);
    this.scene.add(mesh);
    this.beamFlashes.push({ mesh, life: 0.09, maxLife: 0.09 });
  }

  private spawnParticles(pos: THREE.Vector3, count: number, colorHex: number, speed: number): void {
    const mat =
      colorHex === 0x33eeff || colorHex === 0x22eeff
        ? this.stasisSparkMat
        : colorHex === 0x99ff22 || colorHex === 0x22ff66
          ? this.acidMat
          : colorHex === 0xffaa33 || colorHex === 0xffcc44 || colorHex === 0xff5511
            ? this.sparkMat
            : this.bloodMat;

    for (let i = 0; i < count; i++) {
      if (this.particles.length > 140) break;
      const m = new THREE.Mesh(this.cubeGeo, mat);
      m.position.copy(pos);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * speed * 2,
          Math.random() * speed * 1.2 + 0.8,
          (Math.random() - 0.5) * speed * 2
        ),
        life: 0.35 + Math.random() * 0.3,
        maxLife: 0.65,
        gravity: 14
      });
    }
  }

  private spawnBloodDecal(pos: THREE.Vector3): void {
    if (this.bloodDecals.length > 35) {
      const old = this.bloodDecals.shift()!;
      this.scene.remove(old);
    }
    const m = new THREE.Mesh(this.decalGeo, this.decalMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(
      pos.x + (Math.random() - 0.5) * 0.4,
      0.02 + this.bloodDecals.length * 0.0005,
      pos.z + (Math.random() - 0.5) * 0.4
    );
    m.scale.setScalar(0.75 + Math.random() * 0.7);
    this.scene.add(m);
    this.bloodDecals.push(m);
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.phase === 'playing') {
      if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      } else {
        this.elapsedSeconds += rawDt;
        this.updatePlaying(rawDt, now / 1000);
      }
      this.emitStats();
    } else {
      this.updateCamera(rawDt);
    }

    this.renderer.render(this.scene, this.camera);
  };

  private updatePlaying(dt: number, nowSec: number): void {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.recoil = Math.max(0, this.recoil - dt * 6);
    this.muzzleFlash = Math.max(0, this.muzzleFlash - dt * 13);
    this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.5);
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    this.iFrameTimer = Math.max(0, this.iFrameTimer - dt);
    this.counterWindow = Math.max(0, this.counterWindow - dt);
    this.batonChargeCooldown = Math.max(0, this.batonChargeCooldown - dt);
    this.meleeComboReset = Math.max(0, this.meleeComboReset - dt);
    this.camShake = Math.max(0, this.camShake - dt * 1.45);

    this.stasis = Math.min(this.maxStasis, this.stasis + dt * 4.5);
    sound.tickHeartbeat(nowSec, this.hp / this.maxHp);

    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const needed = this.maxMag - this.mag;
        const take = Math.min(needed, this.reserve);
        this.mag += take;
        this.reserve -= take;
      }
    }

    if (this.meleeTimer > 0) {
      this.meleeTimer -= dt;
      if (!this.meleeHitApplied && this.meleeTimer <= this.meleeDuration * 0.55) {
        this.meleeHitApplied = true;
        this.resolveMeleeHit();
      }
    }

    if (this.stompTimer > 0) {
      this.stompTimer -= dt;
      if (!this.stompHitApplied && this.stompTimer <= 0.19) {
        this.stompHitApplied = true;
        this.resolveBootStomp();
      }
    }

    this.updatePlayerMovement(dt);
    this.updateProgression(dt);

    const alarmOn =
      (this.level.fuseTriggeredAmbush && !this.level.fuseInserted) || this.tramCountdown > 0;
    this.level.update(dt, alarmOn, nowSec);
    if (alarmOn) {
      this.alarmTimer -= dt;
      if (this.alarmTimer <= 0) {
        this.alarmTimer = 2.6;
        sound.playAlarmPulse();
      }
    }

    for (const t of this.level.turbines) {
      const dz = Math.abs(this.playerPos.z - t.pos.z);
      const dx = Math.abs(this.playerPos.x - t.pos.x);
      if (t.stasisTimer <= 0 && dz < t.halfDepth + 0.3 && dx < t.radius) {
        this.damagePlayer(26);
        this.playerPos.z = this.playerPos.z > t.pos.z ? t.pos.z + 1.25 : t.pos.z - 1.25;
      }
    }

    this.updateEnemies(dt, nowSec);
    this.updateProjectiles(dt);
    this.updatePickups(dt, nowSec);
    this.updateVisualFX(dt);

    const injured = this.hp <= 28;
    const isSprinting =
      this.keys.has('ShiftLeft') && !this.rmbDown && this.dodgeTimer <= 0 && !injured && this.playerVel.length() > 4.6;

    this.playerRig.root.position.copy(this.playerPos);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.playerRig.update(
      dt,
      {
        moveSpeed: Math.hypot(this.playerVel.x, this.playerVel.z),
        moveRelYaw: this.moveRelYaw,
        isSprinting,
        isAiming: this.rmbDown,
        aimPitch: this.playerPitch,
        hp: this.hp,
        maxHp: this.maxHp,
        stasis: this.stasis,
        maxStasis: this.maxStasis,
        medGels: this.medGels,
        mag: this.mag,
        reserve: this.reserve,
        orientation: this.orientation,
        reloading: this.reloadTimer > 0,
        counterWindow: this.counterWindow,
        meleeTimer: this.meleeTimer,
        meleeDuration: this.meleeDuration,
        meleeStep: this.meleeStep,
        stompTimer: this.stompTimer,
        dodgeTimer: this.dodgeTimer,
        dodgeDir: this.dodgeDir,
        recoil: this.recoil,
        muzzleFlash: this.muzzleFlash,
        hurtTimer: this.hurtTimer,
        batonCharged: this.batonChargeCooldown <= 0,
        holdingKinesis: Boolean(this.heldKinesis),
        dead: this.hp <= 0
      },
      nowSec
    );

    // Update camera and sync matrices BEFORE kinesis tether and 3-dot laser sight
    this.updateCamera(dt);
    this.scene.updateMatrixWorld(true);
    this.updateKinesis(dt, nowSec);

    if (this.rmbDown && this.reloadTimer <= 0) {
      const muzzle = new THREE.Vector3();
      this.playerRig.muzzleAnchor.getWorldPosition(muzzle);
      const { point } = this.computeAimConvergePoint();
      const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
      const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
      this.playerRig.updateLaserSight(
        true,
        muzzle,
        point,
        this.orientation,
        camRight,
        camUp,
        this.counterWindow > 0
      );
    } else {
      this.playerRig.updateLaserSight(
        false,
        new THREE.Vector3(),
        new THREE.Vector3(),
        this.orientation,
        new THREE.Vector3(),
        new THREE.Vector3(),
        false
      );
    }

    if (this.locatorTimer > 0) {
      this.locatorTimer -= dt;
      if (this.locatorTimer <= 0) {
        this.locatorLine.visible = false;
      }
    }
  }

  private updatePlayerMovement(dt: number): void {
    const turnSpd = 2.0 * dt;
    if (this.keys.has('ArrowLeft')) this.playerYaw += turnSpd;
    if (this.keys.has('ArrowRight')) this.playerYaw -= turnSpd;
    if (this.keys.has('ArrowUp')) this.playerPitch = Math.min(0.72, this.playerPitch + turnSpd * 0.7);
    if (this.keys.has('ArrowDown')) this.playerPitch = Math.max(-0.78, this.playerPitch - turnSpd * 0.7);

    // Smooth 180° Quick-Turn (KeyX)
    if (this.quickTurnRemaining > 0) {
      const step = Math.min(this.quickTurnRemaining, (Math.PI / 0.2) * dt);
      this.playerYaw += step;
      this.quickTurnRemaining -= step;
    }

    // Eased Callisto Dodge-Weave
    if (this.dodgeTimer > 0) {
      this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
      const tNorm = 1 - this.dodgeTimer / this.dodgeDuration;
      const speedScale = Math.max(0.24, 1.32 * (1 - tNorm * 0.72));
      this.playerPos.addScaledVector(this.dodgeVel, dt * speedScale);
      this.playerVel.copy(this.dodgeVel).multiplyScalar(speedScale * 0.5);
      this.level.resolveCircleCollisions(this.playerPos, 0.42);
      return;
    }

    // Boot Stomp pause on ground
    if (this.stompTimer > 0) {
      this.playerVel.lerp(new THREE.Vector3(0, 0, 0), 1 - Math.exp(-18 * dt));
      return;
    }

    // Smooth Magnetic Melee Lunge
    if (this.meleeTimer > 0 && this.meleeLungeVel.lengthSq() > 0.04) {
      this.playerPos.addScaledVector(this.meleeLungeVel, dt);
      this.meleeLungeVel.multiplyScalar(Math.exp(-12 * dt));
      this.level.resolveCircleCollisions(this.playerPos, 0.42);

      // Keep clear of enemy centers so melee lunges never clip into monster torsos
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const dx = this.playerPos.x - e.pos.x;
        const dz = this.playerPos.z - e.pos.z;
        const dSq = dx * dx + dz * dz;
        const minD = e.radius + 0.65;
        if (dSq > 0.0001 && dSq < minD * minD) {
          const d = Math.sqrt(dSq);
          this.playerPos.x += (dx / d) * (minD - d);
          this.playerPos.z += (dz / d) * (minD - d);
          this.meleeLungeVel.set(0, 0, 0);
        }
      }
    }

    const fwd = new THREE.Vector3(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    const right = new THREE.Vector3(Math.cos(this.playerYaw), 0, -Math.sin(this.playerYaw));

    const move = new THREE.Vector3();
    if (this.keys.has('KeyW')) move.add(fwd);
    if (this.keys.has('KeyS')) move.sub(fwd);
    if (this.keys.has('KeyD')) move.add(right);
    if (this.keys.has('KeyA')) move.sub(right);

    const injured = this.hp <= 28;
    if (move.lengthSq() > 0) {
      move.normalize();
      const sprinting = this.keys.has('ShiftLeft') && !this.rmbDown && this.meleeTimer <= 0 && !injured;
      const targetSpeed = (this.rmbDown ? 3.1 : sprinting ? 6.6 : 4.5) * (injured ? 0.8 : 1.0);
      const targetVel = move.multiplyScalar(targetSpeed);
      const accel = this.rmbDown ? 15 : sprinting ? 14 : 18;
      this.playerVel.lerp(targetVel, 1 - Math.exp(-accel * dt));
    } else {
      const decel = 16;
      this.playerVel.lerp(new THREE.Vector3(0, 0, 0), 1 - Math.exp(-decel * dt));
      if (this.playerVel.lengthSq() < 0.004) {
        this.playerVel.set(0, 0, 0);
      }
    }

    if (this.playerVel.lengthSq() > 0.02) {
      const fwdDot = this.playerVel.dot(fwd);
      const rightDot = this.playerVel.dot(right);
      this.moveRelYaw = Math.atan2(-rightDot, fwdDot);
      this.playerPos.addScaledVector(this.playerVel, dt);
      this.level.resolveCircleCollisions(this.playerPos, 0.42);
    } else {
      this.moveRelYaw = 0;
    }
  }

  private updateProgression(dt: number): void {
    if (this.mode === 'campaign') {
      if (!this.zone2Triggered && this.playerPos.z < 5.5) {
        this.zone2Triggered = true;
        this.objectiveHint = 'SLOW TURBINE WITH STASIS [C] & REACH CELLBLOCK';
        this.spawnEnemy('stalker', new THREE.Vector3(-5.2, 0, -2.5));
        this.spawnEnemy('spitter', new THREE.Vector3(5.5, 0, -3.5));
      }

      if (this.playerPos.z < -6.8 && !this.level.fuseTriggeredAmbush && !this.level.fuseInserted) {
        this.objectiveHint = 'PULL POWER CORE [E] IN WEST CELLBLOCK';
      }

      if (!this.zone4Triggered && this.playerPos.z < -21.2) {
        this.zone4Triggered = true;
        this.tramCountdown = 55;
        this.tramWaveTimer = 1.0;
        this.objectiveHint = 'SURVIVE UNTIL EVACUATION TRAM ARRIVES';
        sound.playAlarmPulse();
      }

      if (this.tramCountdown > 0) {
        this.tramCountdown = Math.max(0, this.tramCountdown - dt);
        this.tramWaveTimer -= dt;
        if (this.tramWaveTimer <= 0) {
          this.tramWaveTimer = 11.5;
          const aliveCount = this.enemies.filter((e) => e.alive).length;
          if (aliveCount < 7) {
            if (this.tramCountdown > 35) {
              this.spawnEnemy('stalker', new THREE.Vector3(-11, 0, -24));
              this.spawnEnemy('twitcher', new THREE.Vector3(11, 0, -32));
            } else if (this.tramCountdown > 18) {
              this.spawnEnemy('spitter', new THREE.Vector3(-11, 0, -33));
              this.spawnEnemy('stalker', new THREE.Vector3(11, 0, -24));
              this.spawnEnemy('twitcher', new THREE.Vector3(0, 0, -34));
            } else {
              this.spawnEnemy('brute', new THREE.Vector3(0, 0, -34));
              this.spawnEnemy('stalker', new THREE.Vector3(-11, 0, -28));
            }
          }
        }

        this.level.updateTramDisplay(this.tramCountdown, this.level.tramDoor.isOpen);

        if (this.tramCountdown <= 0) {
          this.level.unlockDoor(this.level.tramDoor);
          this.level.tramBeaconLight.intensity = 6;
          this.level.updateTramDisplay(0, true);
          sound.playDoorOpen();
          this.objectiveHint = 'TRAM DOCKED! BOARD NORTH EXTRACTION GATE!';
        }
      } else {
        this.level.updateTramDisplay(-1, this.level.tramDoor.isOpen);
      }

      if (this.level.tramDoor.isOpen && this.playerPos.z < this.level.tramTriggerZ) {
        this.phase = 'victory';
        if (document.pointerLockElement === this.renderer.domElement) {
          document.exitPointerLock();
        }
        this.emitStats();
      }
    } else {
      const aliveCount = this.enemies.filter((e) => e.alive).length;
      if (aliveCount === 0) {
        this.endlessWaveTimer -= dt;
        if (this.endlessWaveTimer <= 0) {
          this.spawnEndlessWave();
          this.wave++;
          this.endlessWaveTimer = 4.5;
        }
      }
    }
  }

  private spawnEndlessWave(): void {
    const spawns = [
      new THREE.Vector3(-10, 0, -10),
      new THREE.Vector3(10, 0, -10),
      new THREE.Vector3(-11, 0, -32),
      new THREE.Vector3(11, 0, -32),
      new THREE.Vector3(0, 0, -34),
      new THREE.Vector3(0, 0, -9)
    ];

    const count = Math.min(9, 3 + Math.floor(this.wave * 1.1));
    for (let i = 0; i < count; i++) {
      const sp = spawns[(i + this.wave) % spawns.length].clone();
      sp.x += (Math.random() - 0.5) * 1.5;
      let kind: EnemyKind = 'stalker';
      if (this.wave >= 2 && i % 4 === 1) kind = 'twitcher';
      if (this.wave >= 2 && i % 4 === 2) kind = 'spitter';
      if (this.wave >= 3 && i === 0) kind = 'brute';
      this.spawnEnemy(kind, sp);
    }

    if (this.kinesisObjects.filter((k) => k.kind === 'canister' && k.active).length < 4) {
      const can = this.level.createCanisterObject(
        this.nextId('can'),
        (Math.random() - 0.5) * 16,
        -12 - Math.random() * 18
      );
      this.scene.add(can.mesh);
      this.kinesisObjects.push(can);
    }
    this.objectiveHint = `CONTAINMENT BREACH // WAVE ${this.wave}`;
  }

  private updateEnemies(dt: number, nowSec: number): void {
    for (const e of this.enemies) {
      if (!e.alive) {
        e.updateVisuals(dt, nowSec);
        continue;
      }

      if (this.heldKinesis?.enemyRef === e) {
        e.updateVisuals(dt, nowSec);
        continue;
      }

      if (e.stasisTimer > 0) e.stasisTimer = Math.max(0, e.stasisTimer - dt);
      const timeScale = e.stasisTimer > 0 ? 0.18 : 1.0;
      const effDt = dt * timeScale;

      if (e.stunTimer > 0) e.stunTimer = Math.max(0, e.stunTimer - effDt);
      if (e.exposedTimer > 0) e.exposedTimer = Math.max(0, e.exposedTimer - dt);
      if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - effDt);

      if (e.knockbackVel.lengthSq() > 0.05) {
        const speedBefore = e.knockbackVel.length();
        e.pos.addScaledVector(e.knockbackVel, dt);
        e.knockbackVel.multiplyScalar(Math.pow(0.03, dt));
        const hitWall = this.level.resolveCircleCollisions(e.pos, e.radius);

        for (const trap of this.level.spikeTraps) {
          const d = e.pos.distanceTo(new THREE.Vector3(trap.pos.x, 0, trap.pos.z));
          if (d < 1.45) {
            e.pos.set(trap.pos.x + trap.normal.x * 0.4, 0.85, trap.pos.z + trap.normal.z * 0.4);
            sound.playLimbSever();
            this.spawnParticles(e.pos.clone(), 24, 0xbb0808, 6);
            this.killEnemy(e, true);
            break;
          }
        }
        if (!e.alive) continue;

        if (hitWall && speedBefore > 10.5) {
          e.hp -= 55;
          e.stunTimer = Math.max(e.stunTimer, 0.9);
          e.knockbackVel.set(0, 0, 0);
          sound.playMeleeImpact(false);
          this.spawnParticles(e.pos.clone().add(new THREE.Vector3(0, 1.0, 0)), 14, 0xaa0808, 4.5);
          if (e.hp <= 0) {
            this.killEnemy(e, true);
            continue;
          }
        }

        if (speedBefore > 9) {
          for (const other of this.enemies) {
            if (other === e || !other.alive) continue;
            if (other.pos.distanceTo(e.pos) < other.radius + e.radius + 0.25) {
              other.hp -= 40;
              other.stunTimer = Math.max(other.stunTimer, 0.85);
              other.knockbackVel.copy(e.knockbackVel).multiplyScalar(0.55);
              sound.playMeleeImpact(false);
              this.spawnParticles(other.pos.clone().add(new THREE.Vector3(0, 1, 0)), 10, 0xaa0808, 4);
              if (other.hp <= 0) this.killEnemy(other, true);
            }
          }
        }
      }

      for (const t of this.level.turbines) {
        if (t.stasisTimer <= 0) {
          const dz = Math.abs(e.pos.z - t.pos.z);
          const dx = Math.abs(e.pos.x - t.pos.x);
          if (dz < t.halfDepth + 0.4 && dx < t.radius) {
            sound.playLimbSever();
            this.spawnParticles(e.pos.clone().add(new THREE.Vector3(0, 1, 0)), 26, 0xbb0808, 7);
            this.killEnemy(e, true);
            break;
          }
        }
      }
      if (!e.alive) continue;

      const toPlayer = this.playerPos.clone().sub(e.pos);
      toPlayer.y = 0;
      const dist = toPlayer.length();

      if (!e.alerted && (dist < 14 || this.level.hasLineOfSight(e.pos, this.playerPos))) {
        e.alerted = true;
      }
      if (!e.alerted) {
        e.vel.set(0, 0, 0);
        e.updateVisuals(dt, nowSec);
        continue;
      }

      if (e.stunTimer <= 0 && e.attackState !== 'recover') {
        const targetYaw = Math.atan2(toPlayer.x, toPlayer.z);
        let diff = targetYaw - e.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const turnRate = e.kind === 'brute' ? 3.2 : 7.5;
        e.yaw += diff * Math.min(1, effDt * turnRate);
      }

      if (e.stunTimer > 0) {
        e.vel.set(0, 0, 0);
        e.updateVisuals(dt, nowSec);
        continue;
      }

      if (e.attackState === 'windup') {
        e.vel.set(0, 0, 0);
        e.attackTimer -= effDt;
        if (e.attackTimer <= 0) {
          if (e.kind === 'spitter') {
            this.fireAcidSpit(e);
            e.attackState = 'recover';
            e.attackTimer = 0.65;
          } else {
            e.attackState = 'strike';
            e.attackTimer = 0.18;
            e.swingHitApplied = false;
            const lungeDir = dist > 0.1 ? toPlayer.clone().normalize() : new THREE.Vector3(0, 0, 1);
            e.pos.addScaledVector(lungeDir, e.kind === 'brute' ? 0.65 : 0.45);
          }
        }
      } else if (e.attackState === 'strike') {
        e.vel.set(0, 0, 0);
        e.attackTimer -= effDt;
        if (!e.swingHitApplied && e.attackTimer <= 0.12) {
          e.swingHitApplied = true;
          const hitRange = e.kind === 'brute' ? 2.65 : 2.15;
          if (dist <= hitRange && e.hasAttackArm()) {
            this.damagePlayer(e.kind === 'brute' ? 32 : e.crawling ? 14 : 22);
          }
        }
        if (e.attackTimer <= 0) {
          if (e.comboRemaining > 0 && dist < 2.8) {
            e.comboRemaining--;
            e.attackState = 'windup';
            e.attackTimer = 0.42;
            e.activeSwingSide = e.activeSwingSide === 'right' ? 'left' : 'right';
            sound.playMonsterTelegraph(e.kind);
          } else {
            e.attackState = 'recover';
            e.attackTimer = e.kind === 'brute' ? 0.85 : 0.5;
            e.attackCooldown = e.kind === 'brute' ? 1.15 : 0.7;
          }
        }
      } else if (e.attackState === 'recover') {
        e.vel.set(0, 0, 0);
        e.attackTimer -= effDt;
        if (e.attackTimer <= 0) {
          e.attackState = 'idle';
        }
      } else {
        const hasLOS = this.level.hasLineOfSight(e.pos, this.playerPos);

        if (e.kind === 'spitter' && !e.crawling && hasLOS && dist > 4.5 && dist < 17 && e.attackCooldown <= 0) {
          e.attackState = 'windup';
          e.attackTimer = 0.78;
          sound.playMonsterTelegraph('spitter');
        } else if (dist <= (e.kind === 'brute' ? 2.35 : 1.9) && e.attackCooldown <= 0 && e.hasAttackArm()) {
          e.attackState = 'windup';
          e.attackTimer = e.kind === 'brute' ? 0.76 : e.kind === 'twitcher' ? 0.48 : 0.62;
          e.comboRemaining = e.kind === 'stalker' && !e.crawling ? 1 : 0;
          e.activeSwingSide = Math.random() < 0.5 ? 'right' : 'left';
          sound.playMonsterTelegraph(e.kind);
        } else if (e.crawling && dist <= 1.5 && e.attackCooldown <= 0) {
          e.attackState = 'windup';
          e.attackTimer = 0.55;
          e.comboRemaining = 0;
          sound.playMonsterTelegraph(e.kind);
        } else {
          let moveTarget = this.playerPos;
          if (!hasLOS) {
            if (e.shouldRecalcPath(dt) || !e.cachedWaypoint) {
              e.cachedWaypoint = this.level.getFlowStep(e.pos, this.playerPos);
            }
            moveTarget = e.cachedWaypoint;
          }
          const steer = moveTarget.clone().sub(e.pos);
          steer.y = 0;
          if (steer.lengthSq() > 0.01) {
            steer.normalize();
            let spd = e.speed;
            if (e.crawling) spd *= 0.42;
            if (e.berserk) spd *= 1.25;
            if (e.kind === 'spitter' && hasLOS && dist < 8) spd *= -0.55;

            if (e.kind === 'twitcher' && !e.crawling) {
              const side = new THREE.Vector3(-steer.z, 0, steer.x);
              steer.addScaledVector(side, Math.sin(nowSec * 14 + e.pos.z) * 0.45).normalize();
            }

            e.vel.copy(steer).multiplyScalar(spd);
            e.pos.addScaledVector(e.vel, effDt);
          }
        }
      }

      for (const other of this.enemies) {
        if (other === e || !other.alive) continue;
        const dx = e.pos.x - other.pos.x;
        const dz = e.pos.z - other.pos.z;
        const dSq = dx * dx + dz * dz;
        const minD = e.radius + other.radius;
        if (dSq > 0.0001 && dSq < minD * minD) {
          const d = Math.sqrt(dSq);
          const push = (minD - d) * 0.5;
          e.pos.x += (dx / d) * push;
          e.pos.z += (dz / d) * push;
        }
      }

      const pDx = e.pos.x - this.playerPos.x;
      const pDz = e.pos.z - this.playerPos.z;
      const pDistSq = pDx * pDx + pDz * pDz;
      const minPD = e.radius + 0.42;
      if (pDistSq > 0.0001 && pDistSq < minPD * minPD) {
        const pd = Math.sqrt(pDistSq);
        const push = minPD - pd;
        e.pos.x += (pDx / pd) * push;
        e.pos.z += (pDz / pd) * push;
      }

      this.level.resolveCircleCollisions(e.pos, e.radius);
      e.updateVisuals(dt, nowSec);
    }
  }

  private fireAcidSpit(e: EnemyEntity): void {
    const start = e.pos.clone().add(new THREE.Vector3(0, 1.45, 0));
    const target = this.playerPos.clone().add(new THREE.Vector3(0, 1.25, 0));
    const dir = target.sub(start).normalize();

    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 7, 7),
      new THREE.MeshBasicMaterial({ color: 0xaaff22 })
    );
    mesh.position.copy(start);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      pos: start,
      vel: dir.multiplyScalar(17.5),
      kind: 'acid',
      life: 2.5,
      radius: 0.18
    });
  }

  private updateKinesis(dt: number, nowSec: number): void {
    this.focusedKinesis = this.heldKinesis ? null : this.findBestKinesisTarget();

    if (this.focusedKinesis) {
      this.kinesisBracket.visible = true;
      this.kinesisBracket.position.copy(this.focusedKinesis.pos);
      this.kinesisBracket.rotation.y += dt * 3;
      this.kinesisBracket.rotation.x += dt * 2;
    } else {
      this.kinesisBracket.visible = false;
    }

    if (this.heldKinesis) {
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
      const left = new THREE.Vector3(-1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
      const shoulderOrigin = this.playerPos.clone().add(new THREE.Vector3(0, 1.38, 0));
      const rawHoldPos = shoulderOrigin.clone().addScaledVector(fwd, 2.05).addScaledVector(left, 0.36);
      const holdVec = rawHoldPos.clone().sub(shoulderOrigin);
      const holdDist = holdVec.length();
      const holdDir = holdVec.clone().divideScalar(Math.max(0.01, holdDist));
      const wallBlock = this.level.raycastWorld(shoulderOrigin, holdDir, holdDist);
      const safeDist = wallBlock
        ? Math.max(0.75, wallBlock.dist - this.heldKinesis.radius - 0.15)
        : holdDist;
      const targetHoldPos = shoulderOrigin.clone().addScaledVector(holdDir, safeDist);

      if (this.heldKinesis.kind === 'enemy' && this.heldKinesis.enemyRef) {
        const e = this.heldKinesis.enemyRef as EnemyEntity;
        e.pos.lerp(new THREE.Vector3(targetHoldPos.x, 0.45, targetHoldPos.z), Math.min(1, dt * 14));
        this.heldKinesis.pos.copy(e.pos).add(new THREE.Vector3(0, 0.9, 0));
      } else {
        this.heldKinesis.pos.lerp(targetHoldPos, Math.min(1, dt * 15));
        this.heldKinesis.mesh.position.copy(this.heldKinesis.pos);
        this.heldKinesis.mesh.rotation.y += dt * 3;

        if (
          this.heldKinesis.kind === 'fuse' &&
          this.heldKinesis.pos.distanceTo(this.level.fuseSocketPos) < 2.2
        ) {
          this.insertFuseCore();
        }
      }

      const emitWorld = new THREE.Vector3();
      this.playerRig.kinesisEmitterAnchor.getWorldPosition(emitWorld);
      const tetherEnd = this.heldKinesis ? this.heldKinesis.pos : targetHoldPos;
      const dist = emitWorld.distanceTo(tetherEnd);
      this.kinesisTether.visible = true;
      this.kinesisTether.position.copy(emitWorld).lerp(tetherEnd, 0.5);
      this.kinesisTether.lookAt(tetherEnd);
      this.kinesisTether.scale.set(1, 1, Math.max(0.05, dist));
    } else {
      this.kinesisTether.visible = false;
    }

    for (const k of this.kinesisObjects) {
      if (!k.active || k === this.heldKinesis) continue;

      if (k.kind === 'blade' && !k.thrown) {
        k.life -= dt;
        if (k.life <= 0) {
          k.active = false;
          this.scene.remove(k.mesh);
          continue;
        }
      }

      if (k.vel.lengthSq() > 0.01) {
        const step = k.vel.clone().multiplyScalar(dt);
        k.pos.add(step);

        if (k.thrown) {
          k.mesh.rotation.x += dt * 12;
          if (k.kind === 'fuse' && k.pos.distanceTo(this.level.fuseSocketPos) < 2.2) {
            this.insertFuseCore();
            continue;
          }

          let hitEnemy = false;
          for (const e of this.enemies) {
            if (!e.alive) continue;
            const ec = e.pos.clone().add(new THREE.Vector3(0, e.crawling ? 0.35 : 1.0, 0));
            if (ec.distanceTo(k.pos) <= e.radius + k.radius + 0.35) {
              hitEnemy = true;
              if (k.explosive) {
                this.detonateCanister(k);
              } else {
                sound.playLimbSever();
                this.hitStopTimer = 0.055;
                this.spawnParticles(k.pos.clone(), 20, 0xaa0808, 6);
                e.hp -= k.damage;
                e.stunTimer = 0.8;
                e.knockbackVel.copy(k.vel).setY(0).normalize().multiplyScalar(11);
                if (k.kind === 'rebar' || k.kind === 'blade') {
                  const targetLimb: LimbId = Math.random() < 0.5 ? 'legL' : 'armR';
                  if (e.severLimb(targetLimb)) this.limbsSevered++;
                }
                if (e.hp <= 0 || e.checkLethalDismemberment()) {
                  this.killEnemy(e, false);
                }
                k.vel.multiplyScalar(-0.2);
                k.vel.y = 2;
                k.thrown = false;
              }
              break;
            }
          }
          if (hitEnemy) continue;

          const wallHit = this.level.raycastWorld(
            k.pos.clone().sub(step),
            k.vel.clone().normalize(),
            step.length() + k.radius
          );
          if (wallHit) {
            if (k.explosive) {
              this.detonateCanister(k);
            } else {
              sound.playArmorDeflect();
              this.spawnParticles(wallHit.point, 8, 0xffaa33, 4);
              k.pos.copy(wallHit.point).addScaledVector(wallHit.normal, k.radius + 0.05);
              k.vel.set(0, 0, 0);
              k.thrown = false;
            }
            continue;
          }
        } else {
          k.vel.y -= 16 * dt;
          const floorY = k.kind === 'canister' ? 0.48 : 0.28;
          if (k.pos.y <= floorY) {
            k.pos.y = floorY;
            k.vel.set(0, 0, 0);
          }
        }
        k.mesh.position.copy(k.pos);
      } else if (k.kind === 'fuse') {
        k.mesh.position.y = k.pos.y + Math.sin(nowSec * 3) * 0.06;
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      const step = p.vel.clone().multiplyScalar(dt);
      const nextPos = p.pos.clone().add(step);

      let remove = p.life <= 0;

      const wallHit = this.level.raycastWorld(p.pos, p.vel.clone().normalize(), step.length() + p.radius);
      if (wallHit) {
        if (p.kind === 'stasis') {
          this.detonateStasisBlast(wallHit.point);
        } else {
          this.spawnParticles(wallHit.point, 6, 0x99ff22, 3);
        }
        remove = true;
      }

      if (!remove && p.kind === 'stasis') {
        for (const e of this.enemies) {
          if (!e.alive) continue;
          const ec = e.pos.clone().add(new THREE.Vector3(0, 1.0, 0));
          if (ec.distanceTo(nextPos) < e.radius + 0.45) {
            this.detonateStasisBlast(nextPos);
            remove = true;
            break;
          }
        }
        if (!remove) {
          for (const t of this.level.turbines) {
            if (t.pos.distanceTo(nextPos) < t.radius + 0.6) {
              this.detonateStasisBlast(nextPos);
              remove = true;
              break;
            }
          }
        }
      } else if (!remove && p.kind === 'acid') {
        const pCenter = this.playerPos.clone().add(new THREE.Vector3(0, 1.15, 0));
        if (pCenter.distanceTo(nextPos) < 0.58) {
          this.damagePlayer(18);
          this.spawnParticles(nextPos, 10, 0x99ff22, 4);
          remove = true;
        }
      }

      if (remove) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      } else {
        p.pos.copy(nextPos);
        p.mesh.position.copy(nextPos);
      }
    }
  }

  private updatePickups(dt: number, nowSec: number): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.life -= dt;
      if (pk.vel.lengthSq() > 0.01) {
        pk.vel.y -= 15 * dt;
        pk.pos.addScaledVector(pk.vel, dt);
        if (pk.pos.y <= 0.25) {
          pk.pos.y = 0.25;
          pk.vel.set(0, 0, 0);
        }
      }
      pk.mesh.position.set(pk.pos.x, pk.pos.y + Math.sin(nowSec * 3.5 + i) * 0.05, pk.pos.z);
      pk.mesh.rotation.y += dt * 1.8;

      const d = Math.hypot(pk.pos.x - this.playerPos.x, pk.pos.z - this.playerPos.z);
      if (d < 1.3) {
        let collected = false;
        if (pk.kind === 'ammo') {
          this.reserve += 8;
          collected = true;
        } else if (pk.kind === 'med') {
          if (this.hp < this.maxHp && this.medGels >= 3) {
            this.hp = Math.min(this.maxHp, this.hp + 40);
            collected = true;
          } else if (this.medGels < 3) {
            this.medGels++;
            collected = true;
          } else if (this.hp < this.maxHp) {
            this.hp = Math.min(this.maxHp, this.hp + 40);
            collected = true;
          }
        } else if (pk.kind === 'stasis') {
          this.stasis = Math.min(this.maxStasis, this.stasis + 50);
          collected = true;
        }

        if (collected) {
          sound.playPickup();
          this.scene.remove(pk.mesh);
          this.pickups.splice(i, 1);
          continue;
        }
      }

      if (pk.life <= 0) {
        this.scene.remove(pk.mesh);
        this.pickups.splice(i, 1);
      }
    }
  }

  private updateVisualFX(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.04) {
        p.mesh.position.y = 0.04;
        p.vel.multiplyScalar(0.3);
      }
      p.mesh.scale.setScalar(Math.max(0.01, p.life / p.maxLife));
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
      }
    }

    for (let i = this.beamFlashes.length - 1; i >= 0; i--) {
      const b = this.beamFlashes[i];
      b.life -= dt;
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, b.life / b.maxLife);
      if (b.life <= 0) {
        this.scene.remove(b.mesh);
        b.mesh.geometry.dispose();
        (b.mesh.material as THREE.Material).dispose();
        this.beamFlashes.splice(i, 1);
      }
    }

    for (let i = this.explosionFlashes.length - 1; i >= 0; i--) {
      const ex = this.explosionFlashes[i];
      ex.life -= dt;
      const t = Math.max(0, ex.life / ex.maxLife);
      ex.light.intensity = 7 * t;
      ex.sphere.scale.setScalar(1 + (1 - t) * 0.45);
      (ex.sphere.material as THREE.MeshBasicMaterial).opacity = t * 0.6;
      if (ex.life <= 0) {
        this.scene.remove(ex.light, ex.sphere);
        ex.sphere.geometry.dispose();
        (ex.sphere.material as THREE.Material).dispose();
        this.explosionFlashes.splice(i, 1);
      }
    }
  }

  private syncCameraAimImmediate(): void {
    const effPitch = this.playerPitch + this.camPitchKick;
    const effYaw = this.playerYaw + this.camYawKick;

    const pivot = this.playerPos.clone().add(new THREE.Vector3(0, this.camSafeHeight, 0));
    const right = new THREE.Vector3(Math.cos(effYaw), 0, -Math.sin(effYaw));
    const shoulderPivot = pivot.clone().addScaledVector(right, this.camSafeShoulder);

    const lookDir = new THREE.Vector3(
      -Math.sin(effYaw) * Math.cos(effPitch),
      Math.sin(effPitch),
      -Math.cos(effYaw) * Math.cos(effPitch)
    ).normalize();

    const backDir = lookDir.clone().negate();
    const camPos = shoulderPivot.clone().addScaledVector(backDir, this.camSafeDist);
    camPos.y = Math.max(0.32, Math.min(3.92, camPos.y));

    this.camera.position.copy(camPos);
    this.camera.lookAt(shoulderPivot.clone().addScaledVector(lookDir, 14));
    this.camera.updateMatrixWorld(true);
  }

  private updateCamera(dt: number): void {
    const injured = this.hp <= 28;
    const speedMag = Math.hypot(this.playerVel.x, this.playerVel.z);
    const sprinting =
      this.keys.has('ShiftLeft') && !this.rmbDown && this.dodgeTimer <= 0 && !injured && speedMag > 4.6;

    this.aimCameraBlend = THREE.MathUtils.lerp(
      this.aimCameraBlend,
      this.rmbDown ? 1 : 0,
      1 - Math.exp(-15 * dt)
    );

    // Dynamic FOV (tight tactical zoom on aim, rush on sprint, subtle melee focus)
    const targetFov = this.rmbDown ? 44 : sprinting ? 66 : this.meleeTimer > 0 ? 57 : 60;
    this.currentFov = THREE.MathUtils.lerp(this.currentFov, targetFov, 1 - Math.exp(-14 * dt));
    if (Math.abs(this.camera.fov - this.currentFov) > 0.04) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Critically-damped spring follow pivot for physical weight
    this.camFollowPos.lerp(this.playerPos, 1 - Math.exp(-24 * dt));

    // Decay directional kick & camera trauma
    this.camPitchKick *= Math.exp(-14 * dt);
    this.camYawKick *= Math.exp(-14 * dt);
    this.camPunch.multiplyScalar(Math.exp(-14 * dt));

    const effPitch = this.playerPitch + this.camPitchKick;
    const effYaw = this.playerYaw + this.camYawKick;

    // Context height (dodge dip, stomp lift -> impact slam)
    let desiredHeight = this.rmbDown ? 1.53 : sprinting ? 1.44 : 1.5;
    if (this.dodgeTimer > 0) {
      desiredHeight -= Math.sin((this.dodgeTimer / this.dodgeDuration) * Math.PI) * 0.18;
    } else if (this.stompTimer > 0.22) {
      desiredHeight += 0.06;
    }
    this.camSafeHeight = THREE.MathUtils.lerp(this.camSafeHeight, desiredHeight, 1 - Math.exp(-16 * dt));

    // Stride figure-8 bob + subtle breathing sway
    const moveFactor = Math.min(1, speedMag / 4.5);
    const bobAmp = this.rmbDown ? 0.004 : sprinting ? 0.032 : 0.015;
    const bobX = Math.cos(this.playerRig.walkPhase) * bobAmp * moveFactor;
    const bobY = Math.abs(Math.sin(this.playerRig.walkPhase)) * bobAmp * 0.9 * moveFactor;
    const breathAmp = (injured ? 0.012 : 0.005) * (1 - this.aimCameraBlend * 0.72);
    const breathY = Math.sin(this.elapsedSeconds * (injured ? 4.2 : 1.7)) * breathAmp;

    const pivot = this.camFollowPos.clone().add(new THREE.Vector3(0, this.camSafeHeight + bobY + breathY, 0));
    const right = new THREE.Vector3(Math.cos(effYaw), 0, -Math.sin(effYaw));

    // Stage 1: Horizontal shoulder probe (slides shoulder inward instead of clipping right wall!)
    const desiredShoulder = this.rmbDown ? 0.44 : sprinting ? 0.46 : 0.52;
    const wallRightHit = this.level.raycastWorld(pivot, right, desiredShoulder + 0.28, ['crate']);
    const targetShoulder = wallRightHit
      ? Math.max(0.12, wallRightHit.dist - 0.28)
      : desiredShoulder;
    const shoulderRate = targetShoulder < this.camSafeShoulder ? 24 : 10;
    this.camSafeShoulder = THREE.MathUtils.lerp(
      this.camSafeShoulder,
      targetShoulder,
      1 - Math.exp(-shoulderRate * dt)
    );

    const shoulderPivot = pivot
      .clone()
      .addScaledVector(right, this.camSafeShoulder + bobX)
      .add(this.camPunch);

    const lookDir = new THREE.Vector3(
      -Math.sin(effYaw) * Math.cos(effPitch),
      Math.sin(effPitch),
      -Math.cos(effYaw) * Math.cos(effPitch)
    ).normalize();
    const backDir = lookDir.clone().negate();

    // Stage 2: 3-point backward whisker probe with fast-in / smooth-out anti-clipping
    const desiredDist = this.rmbDown ? 1.14 : sprinting ? 1.84 : this.meleeTimer > 0 ? 1.74 : 2.02;
    let minAllowedDist = desiredDist;
    const upVec = new THREE.Vector3(0, 1, 0);
    const whiskerOffsets = [
      new THREE.Vector3(0, 0, 0),
      upVec.clone().multiplyScalar(0.12),
      right.clone().multiplyScalar(-0.12)
    ];

    for (const off of whiskerOffsets) {
      const origin = shoulderPivot.clone().add(off);
      const hit = this.level.raycastWorld(origin, backDir, desiredDist + 0.3, ['crate']);
      if (hit) {
        minAllowedDist = Math.min(minAllowedDist, Math.max(0.36, hit.dist - 0.28));
      }
    }

    const distRate = minAllowedDist < this.camSafeDist ? 28 : 8.5;
    this.camSafeDist = THREE.MathUtils.lerp(
      this.camSafeDist,
      minAllowedDist,
      1 - Math.exp(-distRate * dt)
    );

    const camPos = shoulderPivot.clone().addScaledVector(backDir, this.camSafeDist);
    camPos.y = Math.max(0.32, Math.min(3.92, camPos.y));

    if (this.camShake > 0.002) {
      camPos.x += (Math.random() - 0.5) * this.camShake;
      camPos.y += (Math.random() - 0.5) * this.camShake;
    }

    this.camera.position.copy(camPos);
    const lookTarget = shoulderPivot.clone().addScaledVector(lookDir, 14);
    this.camera.lookAt(lookTarget);

    // Callisto dodge roll + subtle sprint stride banking
    const targetRoll =
      this.dodgeTimer > 0
        ? this.dodgeDir * 0.14
        : sprinting
          ? Math.cos(this.playerRig.walkPhase) * 0.015
          : 0;
    this.camRoll = THREE.MathUtils.lerp(this.camRoll, targetRoll, 1 - Math.exp(-16 * dt));
    this.camera.rotateZ(this.camRoll);
    this.camera.updateMatrixWorld(true);
  }

  private emitStats(): void {
    this.onStats({
      mode: this.mode,
      phase: this.phase,
      kills: this.kills,
      limbsSevered: this.limbsSevered,
      perfectDodges: this.perfectDodges,
      stompKills: this.stompKills,
      envKills: this.envKills,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      wave: this.wave,
      elapsedSeconds: this.elapsedSeconds,
      objectiveHint: this.objectiveHint,
      pointerLocked: this.pointerLocked,
      hasFocusedKinesis: Boolean(this.focusedKinesis && !this.heldKinesis),
      isAiming: this.rmbDown,
      damageFlash: this.damageFlash
    });
  }
}