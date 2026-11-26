import * as THREE from 'three';
import {
  BlastDoor,
  ColliderBox,
  GameMode,
  HazardTurbine,
  KinesisObject,
  StasisStation,
  SupplyCrate,
  WallSpikeTrap
} from './types';
import {
  createDiegeticWallSign,
  createFloorGrateTextures,
  createWallPanelTextures
} from './textures';

export class LevelWorld {
  public group = new THREE.Group();
  public colliders: ColliderBox[] = [];
  public turbines: HazardTurbine[] = [];
  public spikeTraps: WallSpikeTrap[] = [];
  public stasisStations: StasisStation[] = [];
  public blastDoors: BlastDoor[] = [];
  public crates: SupplyCrate[] = [];
  public zoneLights: THREE.PointLight[] = [];

  // Campaign objective objects
  public fuseCore: KinesisObject | null = null;
  public fuseSocketPos = new THREE.Vector3(3.8, 1.35, -19.4);
  public fuseSocketRing!: THREE.Mesh;
  public fuseSocketLight!: THREE.PointLight;
  public fuseInserted = false;
  public fuseTriggeredAmbush = false;
  public tramDoor!: BlastDoor;
  public quarantineDoor!: BlastDoor;
  public tramBeaconLight!: THREE.PointLight;
  public tramTriggerZ = -35.8;
  private tramDisplayCanvas!: HTMLCanvasElement;
  private tramDisplayCtx!: CanvasRenderingContext2D;
  private tramDisplayTex!: THREE.CanvasTexture;
  private lastTramText = '';

  // Grid pathfinding (1m cells over X [-16..16), Z [-40..22))
  private readonly gridMinX = -16;
  private readonly gridMinZ = -40;
  private readonly gridW = 32;
  private readonly gridH = 62;
  private blockedGrid = new Uint8Array(32 * 62);
  private distGrid = new Int16Array(32 * 62);
  private lastBfsTargetKey = '';
  private wallMat: THREE.MeshStandardMaterial;
  private floorMat: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene, mode: GameMode) {
    const floorTex = createFloorGrateTextures();
    const wallTex = createWallPanelTextures();

    this.floorMat = new THREE.MeshStandardMaterial({
      map: floorTex.map,
      bumpMap: floorTex.bumpMap,
      bumpScale: 0.03,
      roughness: 0.72,
      metalness: 0.38
    });
    this.wallMat = new THREE.MeshStandardMaterial({
      map: wallTex.map,
      bumpMap: wallTex.bumpMap,
      bumpScale: 0.03,
      roughness: 0.62,
      metalness: 0.44
    });

    this.buildGeometry(mode);
    scene.add(this.group);
    this.rebuildNavGrid();
  }

  private addBox(
    id: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    blocksPlayer = true,
    blocksProjectiles = true,
    isMetal = true
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    this.group.add(mesh);

    if (blocksPlayer || blocksProjectiles) {
      this.colliders.push({
        id,
        minX: x - w / 2,
        maxX: x + w / 2,
        minY: y - h / 2,
        maxY: y + h / 2,
        minZ: z - d / 2,
        maxZ: z + d / 2,
        blocksPlayer,
        blocksProjectiles,
        isMetal
      });
    }
    return mesh;
  }

  private addSign(
    x: number,
    y: number,
    z: number,
    rotY: number,
    lines: string[],
    style: 'blood' | 'stencil' | 'caution'
  ): void {
    const tex = createDiegeticWallSign(lines, style);
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.5), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    this.group.add(mesh);
  }

  private addBlastDoor(
    id: string,
    x: number,
    z: number,
    width: number,
    isOpen = false,
    lockedReason?: string
  ): BlastDoor {
    const doorGroup = new THREE.Group();
    doorGroup.position.set(x, 0, z);
    this.group.add(doorGroup);

    const leafMat = new THREE.MeshStandardMaterial({ color: 0x323942, metalness: 0.72, roughness: 0.34 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x181b20, metalness: 0.75, roughness: 0.42 });
    const hazardBarMat = new THREE.MeshStandardMaterial({ color: 0x7a5418, metalness: 0.5, roughness: 0.4 });

    const leftLeaf = new THREE.Mesh(new THREE.BoxGeometry(width / 2, 3.6, 0.45), leafMat);
    leftLeaf.position.set(-width / 4, 1.8, 0);
    const leftRib = new THREE.Mesh(new THREE.BoxGeometry(width / 2 - 0.2, 0.18, 0.52), hazardBarMat);
    leftRib.position.set(0, -0.4, 0);
    leftLeaf.add(leftRib);

    const rightLeaf = new THREE.Mesh(new THREE.BoxGeometry(width / 2, 3.6, 0.45), leafMat);
    rightLeaf.position.set(width / 4, 1.8, 0);
    const rightRib = leftRib.clone();
    rightLeaf.add(rightRib);

    const header = new THREE.Mesh(new THREE.BoxGeometry(width + 0.8, 0.7, 0.7), frameMat);
    header.position.set(0, 3.9, 0);

    const statusMat = new THREE.MeshStandardMaterial({
      color: isOpen ? 0x22ff66 : 0xff2222,
      emissive: isOpen ? 0x11cc44 : 0xcc1111,
      emissiveIntensity: 2.0
    });
    const statusBar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 0.74), statusMat);
    statusBar.position.set(0, 3.55, 0);

    const statusLight = new THREE.PointLight(isOpen ? 0x22ff66 : 0xff2222, 2.2, 8);
    statusLight.position.set(0, 3.4, 0.8);

    doorGroup.add(leftLeaf, rightLeaf, header, statusBar, statusLight);

    const collider: ColliderBox = {
      id,
      minX: x - width / 2,
      maxX: x + width / 2,
      minY: 0,
      maxY: 3.8,
      minZ: z - 0.35,
      maxZ: z + 0.35,
      blocksPlayer: !isOpen,
      blocksProjectiles: !isOpen,
      isMetal: true,
      tag: 'door'
    };
    this.colliders.push(collider);

    const door: BlastDoor = {
      id,
      pos: new THREE.Vector3(x, 0, z),
      width,
      height: 3.6,
      axis: 'x',
      mesh: doorGroup,
      leftLeaf,
      rightLeaf,
      statusLight,
      statusMat,
      collider,
      isOpen,
      openProgress: isOpen ? 1 : 0,
      lockedReason
    };
    this.blastDoors.push(door);
    return door;
  }

  private addTurbine(id: string, x: number, z: number): void {
    const group = new THREE.Group();
    group.position.set(x, 1.75, z);
    this.group.add(group);

    const housingMat = new THREE.MeshStandardMaterial({ color: 0x262b32, metalness: 0.78, roughness: 0.34 });
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xa27e22, metalness: 0.85, roughness: 0.25 });

    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.2, 8, 22), housingMat);
    group.add(ring);

    const bladeGroup = new THREE.Group();
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.55, 10), housingMat);
    hub.rotation.x = Math.PI / 2;
    bladeGroup.add(hub);

    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.82, 0.08), bladeMat);
      const ang = (i * Math.PI) / 2;
      blade.position.set(Math.cos(ang) * 0.92, Math.sin(ang) * 0.92, 0);
      blade.rotation.z = ang + Math.PI / 2;
      blade.rotation.x = 0.35;
      bladeGroup.add(blade);
    }
    group.add(bladeGroup);

    const light = new THREE.PointLight(0xff5522, 2.5, 9);
    light.position.set(0, 0.9, 1.2);
    group.add(light);

    this.turbines.push({
      id,
      pos: new THREE.Vector3(x, 1.75, z),
      axis: 'z',
      radius: 1.85,
      halfDepth: 0.7,
      mesh: group,
      bladeGroup,
      light,
      speed: 10.5,
      baseSpeed: 10.5,
      stasisTimer: 0,
      angle: 0
    });
  }

  private addSpikeTrap(id: string, x: number, z: number, normalX: number, normalZ: number): void {
    const group = new THREE.Group();
    group.position.set(x, 1.5, z);
    group.lookAt(x + normalX, 1.5, z + normalZ);
    this.group.add(group);

    const base = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 2.2, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x3b1f1a, metalness: 0.6, roughness: 0.45 })
    );
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(2.96, 2.34, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x8a5b12, metalness: 0.7, roughness: 0.4 })
    );
    frame.position.z = -0.02;
    group.add(frame, base);

    const spikeMat = new THREE.MeshStandardMaterial({ color: 0xb5c0ca, metalness: 0.9, roughness: 0.2 });
    const bloodTipMat = new THREE.MeshStandardMaterial({ color: 0x800a0a, metalness: 0.5, roughness: 0.28 });

    for (let ix = -1; ix <= 1; ix += 0.5) {
      for (let iy = -0.7; iy <= 0.7; iy += 0.46) {
        const spike = new THREE.Mesh(
          new THREE.ConeGeometry(0.085, 0.68, 5),
          ix === 0 ? bloodTipMat : spikeMat
        );
        spike.rotation.x = Math.PI / 2;
        spike.position.set(ix, iy, 0.34);
        group.add(spike);
      }
    }

    const hazardLight = new THREE.PointLight(0xff4422, 1.6, 5);
    hazardLight.position.set(0, 1.1, 0.5);
    group.add(hazardLight);

    this.spikeTraps.push({
      id,
      pos: new THREE.Vector3(x, 1.5, z),
      normal: new THREE.Vector3(normalX, 0, normalZ).normalize(),
      halfWidth: 1.5,
      halfHeight: 1.4,
      mesh: group
    });
  }

  private addStasisStation(id: string, x: number, z: number, rotY: number): void {
    const group = new THREE.Group();
    group.position.set(x, 1.35, z);
    group.rotation.y = rotY;
    this.group.add(group);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 1.25, 0.25),
      new THREE.MeshStandardMaterial({ color: 0x1b2b38, metalness: 0.7, roughness: 0.35 })
    );
    const conduit = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 1.4, 6),
      new THREE.MeshStandardMaterial({ color: 0x2a3540, metalness: 0.8 })
    );
    conduit.position.set(0, 1.1, 0);
    const ringMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.045, 6, 16),
      new THREE.MeshStandardMaterial({ color: 0x22eeff, emissive: 0x00bbff, emissiveIntensity: 2.4 })
    );
    ringMesh.position.set(0, 0.1, 0.15);
    const light = new THREE.PointLight(0x00ccff, 2.5, 7);
    light.position.set(0, 0.2, 0.6);

    group.add(body, conduit, ringMesh, light);
    this.stasisStations.push({
      id,
      pos: new THREE.Vector3(x, 1.35, z),
      mesh: group,
      ringMesh,
      light,
      cooldown: 0
    });
  }

  public spawnCrate(
    id: string,
    x: number,
    z: number,
    lootBias: SupplyCrate['lootBias'] = 'random'
  ): SupplyCrate {
    const group = new THREE.Group();
    group.position.set(x, 0.38, z);
    this.group.add(group);

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.76, 0.76),
      new THREE.MeshStandardMaterial({ color: 0x454e59, metalness: 0.45, roughness: 0.55 })
    );
    box.castShadow = true;

    const rim = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.12, 0.8),
      new THREE.MeshStandardMaterial({ color: 0x1c2026, metalness: 0.75, roughness: 0.4 })
    );
    rim.position.y = 0.33;
    const rimBot = rim.clone();
    rimBot.position.y = -0.33;

    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.79, 0.11, 0.79),
      new THREE.MeshStandardMaterial({
        color: lootBias === 'med' ? 0x22dd66 : lootBias === 'stasis' ? 0x22bbff : 0xddaa22,
        emissive: lootBias === 'med' ? 0x118833 : lootBias === 'stasis' ? 0x0066aa : 0x775500,
        emissiveIntensity: 0.95
      })
    );
    group.add(box, rim, rimBot, strip);

    const collider: ColliderBox = {
      id,
      minX: x - 0.4,
      maxX: x + 0.4,
      minY: 0,
      maxY: 0.78,
      minZ: z - 0.4,
      maxZ: z + 0.4,
      blocksPlayer: true,
      blocksProjectiles: true,
      isMetal: true,
      tag: 'crate'
    };
    this.colliders.push(collider);

    const crate: SupplyCrate = {
      id,
      pos: new THREE.Vector3(x, 0.38, z),
      mesh: group,
      collider,
      hp: 30,
      broken: false,
      lootBias
    };
    this.crates.push(crate);
    return crate;
  }

  public createCanisterObject(id: string, x: number, z: number): KinesisObject {
    const group = new THREE.Group();
    group.position.set(x, 0.48, z);

    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.92, 10),
      new THREE.MeshStandardMaterial({ color: 0xb81d1d, roughness: 0.32, metalness: 0.55 })
    );
    cyl.castShadow = true;
    const capTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.08, 10),
      new THREE.MeshStandardMaterial({ color: 0x22262b, metalness: 0.8 })
    );
    capTop.position.y = 0.44;
    const capBot = capTop.clone();
    capBot.position.y = -0.44;

    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.23, 0.23, 0.18, 10),
      new THREE.MeshStandardMaterial({ color: 0xffcc00, emissive: 0x664400, emissiveIntensity: 0.75 })
    );
    band.position.y = 0.2;
    group.add(cyl, capTop, capBot, band);

    return {
      id,
      kind: 'canister',
      mesh: group,
      pos: new THREE.Vector3(x, 0.48, z),
      vel: new THREE.Vector3(),
      radius: 0.32,
      mass: 1,
      thrown: false,
      thrownByPlayer: false,
      active: true,
      life: 9999,
      spinAxis: new THREE.Vector3(1, 0.4, 0).normalize(),
      explosive: true,
      damage: 190
    };
  }

  public createRebarObject(id: string, x: number, z: number): KinesisObject {
    const group = new THREE.Group();
    group.position.set(x, 0.8, z);

    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.02, 1.45, 6),
      new THREE.MeshStandardMaterial({ color: 0x778899, metalness: 0.85, roughness: 0.3 })
    );
    rod.rotation.x = Math.PI / 2;
    const tipGlow = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.24, 6),
      new THREE.MeshStandardMaterial({ color: 0xffaa33, emissive: 0xff6600, emissiveIntensity: 0.85 })
    );
    tipGlow.rotation.x = -Math.PI / 2;
    tipGlow.position.z = -0.8;
    group.add(rod, tipGlow);

    return {
      id,
      kind: 'rebar',
      mesh: group,
      pos: new THREE.Vector3(x, 0.8, z),
      vel: new THREE.Vector3(),
      radius: 0.24,
      mass: 0.7,
      thrown: false,
      thrownByPlayer: false,
      active: true,
      life: 9999,
      spinAxis: new THREE.Vector3(0, 0, 1),
      explosive: false,
      damage: 135
    };
  }

  private addZoneLight(
    x: number,
    y: number,
    z: number,
    color: number,
    intensity: number,
    dist: number
  ): THREE.PointLight {
    const l = new THREE.PointLight(color, intensity, dist, 1.5);
    l.position.set(x, y, z);
    this.group.add(l);
    this.zoneLights.push(l);
    return l;
  }

  private buildGeometry(mode: GameMode): void {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(34, 66), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -10);
    floor.receiveShadow = true;
    this.group.add(floor);

    const ceilMat = new THREE.MeshStandardMaterial({ color: 0x0c0e11, roughness: 0.9 });
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(34, 66), ceilMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, 4.3, -10);
    this.group.add(ceiling);

    // Overhead structural bulkhead girders + running conduit pipes
    const beamMat = new THREE.MeshStandardMaterial({ color: 0x161a20, metalness: 0.65, roughness: 0.45 });
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x2c343d, metalness: 0.75, roughness: 0.35 });

    for (let z = -34; z <= 18; z += 4.5) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(28, 0.36, 0.42), beamMat);
      beam.position.set(0, 4.12, z);
      this.group.add(beam);
    }

    for (const px of [-2.4, 2.4]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 60, 8), pipeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(px, 3.88, -10);
      this.group.add(pipe);
    }

    // ZONE 1: CRYO-INTAKE BAY (X: [-7..7], Z: [8..20])
    this.addBox('z1_south', 0, 2.15, 20.5, 15, 4.3, 1, this.wallMat);
    this.addBox('z1_west', -7.5, 2.15, 14, 1, 4.3, 14, this.wallMat);
    this.addBox('z1_east', 7.5, 2.15, 14, 1, 4.3, 14, this.wallMat);
    this.addBox('z1_n_l', -4.85, 2.15, 8, 5.3, 4.3, 0.8, this.wallMat);
    this.addBox('z1_n_r', 4.85, 2.15, 8, 5.3, 4.3, 0.8, this.wallMat);
    this.addBox('z1_n_top', 0, 3.9, 8, 4.4, 0.8, 0.8, this.wallMat, false, true);

    this.addSign(
      -6.92,
      1.9,
      14.5,
      Math.PI / 2,
      ['CUT OFF THEIR LIMBS', 'Q: ROTATE BEAM | F: STOMP'],
      'blood'
    );
    this.addSign(
      6.92,
      1.9,
      14.5,
      -Math.PI / 2,
      ['CLOSE COMBAT PROTOCOL', 'LMB (HIP): BATON | A/D: WEAVE'],
      'caution'
    );
    this.addZoneLight(0, 3.6, 15, 0xffaa66, 3.2, 16);
    this.addZoneLight(-4, 3.4, 10, 0x88ccff, 2.2, 12);

    this.addStasisStation('stasis_z1', -6.85, 10.2, Math.PI / 2);
    this.spawnCrate('crate_z1_1', -3.6, 12.2, 'ammo');
    this.spawnCrate('crate_z1_2', 3.8, 14.5, 'med');

    // ZONE 2: TURBINE CORRIDOR (X: [-8.5..8.5], Z: [-6..8])
    this.addBox('z2_west', -9, 2.15, 1, 1, 4.3, 15, this.wallMat);
    this.addBox('z2_east', 9, 2.15, 1, 1, 4.3, 15, this.wallMat);
    this.addBox('z2_n_l', -5.6, 2.15, -6, 6.8, 4.3, 0.8, this.wallMat);
    this.addBox('z2_n_r', 5.6, 2.15, -6, 6.8, 4.3, 0.8, this.wallMat);
    this.addBox('z2_n_top', 0, 3.95, -6, 4.4, 0.7, 0.8, this.wallMat, false, true);

    if (mode === 'campaign') {
      this.addTurbine('turbine_z2', 0, -6);
      this.addSign(
        -4.4,
        2.0,
        -5.55,
        0,
        ['TURBINE MALFUNCTION', 'CAST STASIS [C] TO SLOW'],
        'caution'
      );
    }

    this.addSpikeTrap('spike_z2_e', 8.42, 1.2, -1, 0);
    this.addSpikeTrap('spike_z2_w', -8.42, -2.0, 1, 0);
    this.addSign(8.42, 3.1, 1.2, -Math.PI / 2, ['GRP KINESIS [E]', 'HURL FOES INTO SPIKES'], 'stencil');

    this.addZoneLight(0, 3.6, 2, 0x99bbdd, 3.0, 16);
    this.addZoneLight(0, 3.5, -3.5, 0xff6633, 2.8, 12);
    this.spawnCrate('crate_z2_1', -6.2, 4.5, 'ammo');
    this.spawnCrate('crate_z2_2', 6.2, -3.5, 'stasis');

    // ZONE 3: SECURITY CELLBLOCK (X: [-12..12], Z: [-20..-6])
    this.addBox('z3_west', -12.5, 2.15, -13, 1, 4.3, 15, this.wallMat);
    this.addBox('z3_east', 12.5, 2.15, -13, 1, 4.3, 15, this.wallMat);
    this.addBox('z3_pil_l', -5.5, 2.15, -13, 1.8, 4.3, 1.8, this.wallMat);
    this.addBox('z3_pil_r', 5.5, 2.15, -13, 1.8, 4.3, 1.8, this.wallMat);

    this.addBox('z3_n_l', -7.35, 2.15, -20, 10.3, 4.3, 0.8, this.wallMat);
    this.addBox('z3_n_r', 7.35, 2.15, -20, 10.3, 4.3, 0.8, this.wallMat);

    this.quarantineDoor = this.addBlastDoor(
      'door_quarantine',
      0,
      -20,
      4.4,
      mode === 'endless',
      mode === 'campaign' ? 'POWER CORE REQUIRED' : undefined
    );

    this.addSpikeTrap('spike_z3_w', -11.92, -10.0, 1, 0);
    this.addSpikeTrap('spike_z3_e', 11.92, -16.0, -1, 0);
    this.addStasisStation('stasis_z3', 11.85, -8.5, -Math.PI / 2);

    this.addZoneLight(-7, 3.5, -13, 0x7799bb, 3.2, 16);
    this.addZoneLight(7, 3.5, -13, 0x7799bb, 3.2, 16);

    this.spawnCrate('crate_z3_1', -9.2, -8.5, 'ammo');
    this.spawnCrate('crate_z3_2', 9.0, -17.5, 'med');
    this.spawnCrate('crate_z3_3', 0, -13, 'stasis');

    if (mode === 'campaign') {
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.55, 0.8, 8),
        new THREE.MeshStandardMaterial({ color: 0x2a3038, metalness: 0.7 })
      );
      ped.position.set(-9.5, 0.4, -14.5);
      this.group.add(ped);

      const fuseGroup = new THREE.Group();
      fuseGroup.position.set(-9.5, 1.15, -14.5);
      const fuseCoreMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.22, 0.72, 10),
        new THREE.MeshStandardMaterial({
          color: 0xff8800,
          emissive: 0xff5500,
          emissiveIntensity: 2.2,
          roughness: 0.25
        })
      );
      const fuseCaps = new THREE.Mesh(
        new THREE.CylinderGeometry(0.25, 0.25, 0.14, 10),
        new THREE.MeshStandardMaterial({ color: 0x333a42, metalness: 0.8 })
      );
      fuseCaps.position.y = 0.34;
      const fuseCapB = fuseCaps.clone();
      fuseCapB.position.y = -0.34;
      const fuseLight = new THREE.PointLight(0xff6600, 2.5, 7);
      fuseGroup.add(fuseCoreMesh, fuseCaps, fuseCapB, fuseLight);

      this.fuseCore = {
        id: 'power_fuse',
        kind: 'fuse',
        mesh: fuseGroup,
        pos: new THREE.Vector3(-9.5, 1.15, -14.5),
        vel: new THREE.Vector3(),
        radius: 0.35,
        mass: 1,
        thrown: false,
        thrownByPlayer: false,
        active: true,
        life: 99999,
        spinAxis: new THREE.Vector3(0, 1, 0),
        damage: 45
      };

      const socketBox = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 1.2, 0.35),
        new THREE.MeshStandardMaterial({ color: 0x22272e, metalness: 0.7 })
      );
      socketBox.position.copy(this.fuseSocketPos);
      this.group.add(socketBox);

      this.fuseSocketRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.28, 0.055, 6, 16),
        new THREE.MeshStandardMaterial({ color: 0xff6600, emissive: 0xff4400, emissiveIntensity: 2.2 })
      );
      this.fuseSocketRing.position.copy(this.fuseSocketPos).add(new THREE.Vector3(0, 0, 0.2));
      this.group.add(this.fuseSocketRing);

      this.fuseSocketLight = new THREE.PointLight(0xff5500, 2.8, 9);
      this.fuseSocketLight.position.copy(this.fuseSocketPos).add(new THREE.Vector3(0, 0.2, 0.8));
      this.group.add(this.fuseSocketLight);

      this.addSign(3.8, 2.6, -19.55, 0, ['FUSE SOCKET', 'SLOT POWER CORE [E]'], 'caution');
    }

    // ZONE 4: REACTOR CORE & TRAM EXTRACTION BAY (X: [-14..14], Z: [-36..-20])
    this.addBox('z4_west', -14.5, 2.15, -28, 1, 4.3, 17, this.wallMat);
    this.addBox('z4_east', 14.5, 2.15, -28, 1, 4.3, 17, this.wallMat);
    this.addBox('z4_pil_l', -6.0, 2.15, -28, 2.0, 4.3, 2.0, this.wallMat);
    this.addBox('z4_pil_r', 6.0, 2.15, -28, 2.0, 4.3, 2.0, this.wallMat);

    this.addBox('z4_n_l', -8.65, 2.15, -36, 11.7, 4.3, 0.9, this.wallMat);
    this.addBox('z4_n_r', 8.65, 2.15, -36, 11.7, 4.3, 0.9, this.wallMat);

    this.tramDoor = this.addBlastDoor('door_tram', 0, -36, 5.6, false, 'TRAM EN ROUTE');

    this.addBox('tram_back', 0, 2.15, -39.5, 6.6, 4.3, 0.8, this.wallMat);
    this.addBox('tram_w', -3.2, 2.15, -37.8, 0.8, 4.3, 4.2, this.wallMat);
    this.addBox('tram_e', 3.2, 2.15, -37.8, 0.8, 4.3, 4.2, this.wallMat);
    this.tramBeaconLight = new THREE.PointLight(0xffaa22, 0, 18);
    this.tramBeaconLight.position.set(0, 3.2, -37.5);
    this.group.add(this.tramBeaconLight);

    this.tramDisplayCanvas = document.createElement('canvas');
    this.tramDisplayCanvas.width = 256;
    this.tramDisplayCanvas.height = 96;
    this.tramDisplayCtx = this.tramDisplayCanvas.getContext('2d')!;
    this.tramDisplayTex = new THREE.CanvasTexture(this.tramDisplayCanvas);
    const tramScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 1.15),
      new THREE.MeshBasicMaterial({ map: this.tramDisplayTex })
    );
    tramScreen.position.set(0, 3.85, -35.45);
    this.group.add(tramScreen);
    this.updateTramDisplay(-1, false);

    this.addSpikeTrap('spike_z4_w', -13.92, -28.0, 1, 0);
    this.addSpikeTrap('spike_z4_e', 13.92, -28.0, -1, 0);
    this.addStasisStation('stasis_z4', 13.85, -22.5, -Math.PI / 2);

    this.addZoneLight(0, 3.7, -28, 0x88bbee, 3.5, 20);
    this.addZoneLight(-9, 3.5, -24, 0xff9944, 2.4, 14);
    this.addZoneLight(9, 3.5, -32, 0x66aaff, 2.4, 14);

    this.spawnCrate('crate_z4_1', -10.5, -23.0, 'ammo');
    this.spawnCrate('crate_z4_2', 10.5, -33.0, 'med');
    this.spawnCrate('crate_z4_3', -10.5, -33.0, 'stasis');
    this.spawnCrate('crate_z4_4', 0, -24.5, 'ammo');

    if (mode === 'endless') {
      this.addBlastDoor('endless_south_lock', 0, -6, 4.4, false, 'CONTAINMENT LOCK');
    }
  }

  public rebuildNavGrid(): void {
    this.blockedGrid.fill(0);
    const pad = 0.42;
    for (let gz = 0; gz < this.gridH; gz++) {
      const wz = this.gridMinZ + gz + 0.5;
      for (let gx = 0; gx < this.gridW; gx++) {
        const wx = this.gridMinX + gx + 0.5;
        let blocked = false;
        for (const c of this.colliders) {
          if (!c.blocksPlayer) continue;
          if (c.tag === 'crate') continue;
          if (
            wx + pad > c.minX &&
            wx - pad < c.maxX &&
            wz + pad > c.minZ &&
            wz - pad < c.maxZ
          ) {
            blocked = true;
            break;
          }
        }
        this.blockedGrid[gz * this.gridW + gx] = blocked ? 1 : 0;
      }
    }
    this.lastBfsTargetKey = '';
  }

  private worldToGrid(x: number, z: number): [number, number] {
    const gx = Math.max(0, Math.min(this.gridW - 1, Math.floor(x - this.gridMinX)));
    const gz = Math.max(0, Math.min(this.gridH - 1, Math.floor(z - this.gridMinZ)));
    return [gx, gz];
  }

  private gridToWorld(gx: number, gz: number): THREE.Vector3 {
    return new THREE.Vector3(this.gridMinX + gx + 0.5, 0, this.gridMinZ + gz + 0.5);
  }

  public computeFlowField(target: THREE.Vector3): void {
    const [tx, tz] = this.worldToGrid(target.x, target.z);
    const key = `${tx},${tz}`;
    if (key === this.lastBfsTargetKey) return;
    this.lastBfsTargetKey = key;

    this.distGrid.fill(-1);
    const queue = new Int16Array(this.gridW * this.gridH * 2);
    let head = 0;
    let tail = 0;

    const startIdx = tz * this.gridW + tx;
    this.distGrid[startIdx] = 0;
    queue[tail++] = tx;
    queue[tail++] = tz;

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];

    while (head < tail) {
      const cx = queue[head++];
      const cz = queue[head++];
      const curD = this.distGrid[cz * this.gridW + cx];

      for (let i = 0; i < 4; i++) {
        const nx = cx + dirs[i][0];
        const nz = cz + dirs[i][1];
        if (nx < 0 || nx >= this.gridW || nz < 0 || nz >= this.gridH) continue;
        const nIdx = nz * this.gridW + nx;
        if (this.blockedGrid[nIdx] || this.distGrid[nIdx] !== -1) continue;
        this.distGrid[nIdx] = curD + 1;
        queue[tail++] = nx;
        queue[tail++] = nz;
      }
    }
  }

  public getFlowStep(from: THREE.Vector3, target: THREE.Vector3): THREE.Vector3 {
    this.computeFlowField(target);
    const [gx, gz] = this.worldToGrid(from.x, from.z);
    let bestD = this.distGrid[gz * this.gridW + gx];
    if (bestD === -1) bestD = 9999;
    let bestX = gx;
    let bestZ = gz;

    const neighbors = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1]
    ];

    for (const [dx, dz] of neighbors) {
      const nx = gx + dx;
      const nz = gz + dz;
      if (nx < 0 || nx >= this.gridW || nz < 0 || nz >= this.gridH) continue;
      if (dx !== 0 && dz !== 0) {
        if (
          this.blockedGrid[gz * this.gridW + (gx + dx)] ||
          this.blockedGrid[(gz + dz) * this.gridW + gx]
        ) {
          continue;
        }
      }
      const nIdx = nz * this.gridW + nx;
      const d = this.distGrid[nIdx];
      if (d !== -1 && d < bestD) {
        bestD = d;
        bestX = nx;
        bestZ = nz;
      }
    }

    return this.gridToWorld(bestX, bestZ);
  }

  public buildBreadcrumbPath(from: THREE.Vector3, goal: THREE.Vector3): THREE.Vector3[] {
    this.lastBfsTargetKey = '';
    this.computeFlowField(goal);

    const pts: THREE.Vector3[] = [new THREE.Vector3(from.x, 0.12, from.z)];
    let [cx, cz] = this.worldToGrid(from.x, from.z);
    const [tx, tz] = this.worldToGrid(goal.x, goal.z);

    for (let step = 0; step < 36; step++) {
      if (cx === tx && cz === tz) break;
      let curD = this.distGrid[cz * this.gridW + cx];
      if (curD === -1) curD = 9999;

      let nextX = cx;
      let nextZ = cz;
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1]
      ]) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nx >= this.gridW || nz < 0 || nz >= this.gridH) continue;
        if (dx !== 0 && dz !== 0) {
          if (
            this.blockedGrid[cz * this.gridW + (cx + dx)] ||
            this.blockedGrid[(cz + dz) * this.gridW + cx]
          ) {
            continue;
          }
        }
        const d = this.distGrid[nz * this.gridW + nx];
        if (d !== -1 && d < curD) {
          curD = d;
          nextX = nx;
          nextZ = nz;
        }
      }

      if (nextX === cx && nextZ === cz) break;
      cx = nextX;
      cz = nextZ;
      const wp = this.gridToWorld(cx, cz);
      wp.y = 0.14;
      pts.push(wp);
    }

    pts.push(new THREE.Vector3(goal.x, 0.16, goal.z));
    this.lastBfsTargetKey = '';
    return pts;
  }

  public resolveCircleCollisions(pos: THREE.Vector3, radius: number): boolean {
    let collided = false;
    for (const c of this.colliders) {
      if (!c.blocksPlayer) continue;
      const closestX = Math.max(c.minX, Math.min(pos.x, c.maxX));
      const closestZ = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        collided = true;
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          pos.x += (dx / dist) * push;
          pos.z += (dz / dist) * push;
        } else {
          const dLeft = Math.abs(pos.x - c.minX);
          const dRight = Math.abs(c.maxX - pos.x);
          const dTop = Math.abs(pos.z - c.minZ);
          const dBot = Math.abs(c.maxZ - pos.z);
          const m = Math.min(dLeft, dRight, dTop, dBot);
          if (m === dLeft) pos.x = c.minX - radius;
          else if (m === dRight) pos.x = c.maxX + radius;
          else if (m === dTop) pos.z = c.minZ - radius;
          else pos.z = c.maxZ + radius;
        }
      }
    }
    return collided;
  }

  public raycastWorld(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    ignoreTags?: string[]
  ): { dist: number; point: THREE.Vector3; normal: THREE.Vector3; collider: ColliderBox } | null {
    let bestT = maxDist;
    let bestCollider: ColliderBox | null = null;
    const bestNormal = new THREE.Vector3();

    for (const c of this.colliders) {
      if (!c.blocksProjectiles) continue;
      if (ignoreTags && c.tag && ignoreTags.includes(c.tag)) continue;

      let tMin = 0;
      let tMax = bestT;
      let hitNx = 0;
      let hitNy = 0;
      let hitNz = 0;

      if (Math.abs(dir.x) < 1e-6) {
        if (origin.x < c.minX || origin.x > c.maxX) continue;
      } else {
        const inv = 1 / dir.x;
        let t1 = (c.minX - origin.x) * inv;
        let t2 = (c.maxX - origin.x) * inv;
        let nx = -1;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
          nx = 1;
        }
        if (t1 > tMin) {
          tMin = t1;
          hitNx = nx;
          hitNy = 0;
          hitNz = 0;
        }
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }

      if (Math.abs(dir.y) < 1e-6) {
        if (origin.y < c.minY || origin.y > c.maxY) continue;
      } else {
        const inv = 1 / dir.y;
        let t1 = (c.minY - origin.y) * inv;
        let t2 = (c.maxY - origin.y) * inv;
        let ny = -1;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
          ny = 1;
        }
        if (t1 > tMin) {
          tMin = t1;
          hitNx = 0;
          hitNy = ny;
          hitNz = 0;
        }
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }

      if (Math.abs(dir.z) < 1e-6) {
        if (origin.z < c.minZ || origin.z > c.maxZ) continue;
      } else {
        const inv = 1 / dir.z;
        let t1 = (c.minZ - origin.z) * inv;
        let t2 = (c.maxZ - origin.z) * inv;
        let nz = -1;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
          nz = 1;
        }
        if (t1 > tMin) {
          tMin = t1;
          hitNx = 0;
          hitNy = 0;
          hitNz = nz;
        }
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) continue;
      }

      if (tMin >= 0 && tMin < bestT) {
        bestT = tMin;
        bestCollider = c;
        bestNormal.set(hitNx, hitNy, hitNz);
      }
    }

    if (!bestCollider) return null;
    return {
      dist: bestT,
      point: origin.clone().addScaledVector(dir, bestT),
      normal: bestNormal,
      collider: bestCollider
    };
  }

  public hasLineOfSight(a: THREE.Vector3, b: THREE.Vector3): boolean {
    const start = a.clone();
    start.y = 1.2;
    const end = b.clone();
    end.y = 1.2;
    const dir = end.sub(start);
    const dist = dir.length();
    if (dist < 0.01) return true;
    dir.divideScalar(dist);
    const hit = this.raycastWorld(start, dir, dist - 0.1);
    return hit === null;
  }

  public update(dt: number, lockdownAlarmActive: boolean, timeSec: number): void {
    for (const t of this.turbines) {
      if (t.stasisTimer > 0) {
        t.stasisTimer = Math.max(0, t.stasisTimer - dt);
      }
      const mult = t.stasisTimer > 0 ? 0.13 : 1.0;
      t.angle += dt * t.baseSpeed * mult;
      t.bladeGroup.rotation.z = t.angle;
      t.light.color.setHex(t.stasisTimer > 0 ? 0x22ccff : 0xff5522);
      t.light.intensity = t.stasisTimer > 0 ? 3.2 : 2.2 + Math.sin(timeSec * 12) * 0.6;
    }

    for (const d of this.blastDoors) {
      const target = d.isOpen ? 1 : 0;
      if (Math.abs(d.openProgress - target) > 0.001) {
        d.openProgress = THREE.MathUtils.lerp(d.openProgress, target, Math.min(1, dt * 4.5));
        const offset = d.openProgress * (d.width * 0.46);
        d.leftLeaf.position.x = -d.width / 4 - offset;
        d.rightLeaf.position.x = d.width / 4 + offset;
      }
      if (d.isOpen && d.openProgress > 0.65 && d.collider.blocksPlayer) {
        d.collider.blocksPlayer = false;
        d.collider.blocksProjectiles = false;
        this.rebuildNavGrid();
      }
    }

    for (const s of this.stasisStations) {
      if (s.cooldown > 0) {
        s.cooldown = Math.max(0, s.cooldown - dt);
        s.ringMesh.rotation.z += dt * 0.5;
        s.light.intensity = 0.4;
      } else {
        s.ringMesh.rotation.z += dt * 2.5;
        s.light.intensity = 2.4 + Math.sin(timeSec * 4) * 0.4;
      }
    }

    if (lockdownAlarmActive) {
      const pulse = Math.max(0, Math.sin(timeSec * 6.5));
      for (const l of this.zoneLights) {
        l.color.setRGB(1.0, 0.15 + 0.15 * pulse, 0.1);
        l.intensity = 1.6 + pulse * 2.5;
      }
    }
  }

  public updateTramDisplay(secondsLeft: number, docked: boolean): void {
    const label = docked
      ? 'TRAM DOCKED // BOARD'
      : secondsLeft >= 0
        ? `TRAM ETA: ${Math.ceil(secondsLeft)}s`
        : 'TRAM STANDBY';
    if (label === this.lastTramText) return;
    this.lastTramText = label;

    const ctx = this.tramDisplayCtx;
    ctx.fillStyle = '#0d1115';
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = docked ? '#22ff66' : secondsLeft >= 0 ? '#ffaa22' : '#3399cc';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 88);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = docked ? '#33ff77' : secondsLeft >= 0 ? '#ffbb33' : '#66ccff';
    ctx.font = 'bold 26px monospace';
    ctx.fillText(label, 128, 48);
    this.tramDisplayTex.needsUpdate = true;
  }

  public unlockDoor(door: BlastDoor): void {
    if (door.isOpen) return;
    door.isOpen = true;
    door.statusLight.color.setHex(0x22ff66);
    door.statusMat.color.setHex(0x22ff66);
    door.statusMat.emissive.setHex(0x11cc44);
  }
}