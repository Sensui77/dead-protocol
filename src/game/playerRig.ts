import * as THREE from 'three';
import {
  createSuitArmorTextures,
  createSuitUndersuitTextures,
  CutterHoloDisplay
} from './textures';
import { CutterOrientation } from './types';

export interface PlayerAnimState {
  moveSpeed: number;
  moveRelYaw: number;
  isSprinting: boolean;
  isAiming: boolean;
  aimPitch: number;
  hp: number;
  maxHp: number;
  stasis: number;
  maxStasis: number;
  medGels: number;
  mag: number;
  reserve: number;
  orientation: CutterOrientation;
  reloading: boolean;
  counterWindow: number;
  meleeTimer: number;
  meleeDuration: number;
  meleeStep: number;
  stompTimer: number;
  dodgeTimer: number;
  dodgeDir: number; // -1 left, 1 right, 0 back
  recoil: number;
  muzzleFlash: number;
  hurtTimer: number;
  batonCharged: boolean;
  holdingKinesis: boolean;
  dead: boolean;
}

export class PlayerRig {
  public root = new THREE.Group();
  public bodyPivot = new THREE.Group();
  public pelvis = new THREE.Group();
  public torso = new THREE.Group();
  public head = new THREE.Group();
  public armL = new THREE.Group();
  public elbowL = new THREE.Group();
  public armR = new THREE.Group();
  public elbowR = new THREE.Group();
  public legL = new THREE.Group();
  public kneeL = new THREE.Group();
  public legR = new THREE.Group();
  public kneeR = new THREE.Group();

  // Weapons
  public cutterGroup = new THREE.Group();
  public cutterHead = new THREE.Group();
  public holoMesh: THREE.Mesh;
  public holoDisplay = new CutterHoloDisplay();
  public muzzleAnchor = new THREE.Object3D();
  public muzzleLight: THREE.PointLight;
  public batonGroup = new THREE.Group();
  public batonTipMat: THREE.MeshStandardMaterial;

  // Laser sight (3 parallel beams + hit dots)
  public laserGroup = new THREE.Group();
  public laserBeams: THREE.Mesh[] = [];
  public laserDots: THREE.Mesh[] = [];
  private laserBeamMat: THREE.MeshBasicMaterial;
  private laserDotMat: THREE.MeshBasicMaterial;

  // Diegetic RIG indicators
  private rigSegments: THREE.MeshStandardMaterial[] = [];
  private stasisSegments: THREE.MeshStandardMaterial[] = [];
  private medPips: THREE.MeshStandardMaterial[] = [];
  public kinesisEmitterAnchor = new THREE.Object3D();
  private kinesisRingMat: THREE.MeshStandardMaterial;

  // Shoulder flashlight
  public flashlight: THREE.SpotLight;
  public flashlightTarget = new THREE.Object3D();

  // Animation state & stride callback
  public walkPhase = 0;
  private lastStepHalf = 0;
  private currentHeadAngle = 0;
  private pelvisYaw = 0;
  private crouchBlend = 0;
  private aimBlend = 0;
  public onFootstep?: (sprinting: boolean, injured: boolean) => void;

  constructor(scene: THREE.Scene) {
    this.root.add(this.bodyPivot);

    const armorTex = createSuitArmorTextures();
    const fabricTex = createSuitUndersuitTextures();

    const suitFabric = new THREE.MeshStandardMaterial({
      map: fabricTex.map,
      bumpMap: fabricTex.bumpMap,
      bumpScale: 0.02,
      roughness: 0.72,
      metalness: 0.22
    });
    const suitArmor = new THREE.MeshStandardMaterial({
      map: armorTex.map,
      bumpMap: armorTex.bumpMap,
      bumpScale: 0.025,
      color: 0x56606b,
      roughness: 0.38,
      metalness: 0.65
    });
    const suitTrim = new THREE.MeshStandardMaterial({
      map: armorTex.map,
      bumpMap: armorTex.bumpMap,
      bumpScale: 0.018,
      color: 0x7b5c2e,
      roughness: 0.4,
      metalness: 0.6
    });
    const gunMetal = new THREE.MeshStandardMaterial({
      color: 0x161a20,
      roughness: 0.35,
      metalness: 0.8
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0x22ccff,
      emissive: 0x11aaee,
      emissiveIntensity: 1.8,
      roughness: 0.15,
      metalness: 0.85
    });

    // PELVIS + ARTICULATED LEGS (total standing leg height: 0.42 thigh + 0.44 shin + 0.04 sole = 0.90)
    this.pelvis.position.set(0, 0.9, 0);
    this.bodyPivot.add(this.pelvis);

    const pelvisBlock = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.16, 0.24), suitFabric);
    pelvisBlock.position.set(0, 0.02, 0);
    const hipBelt = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.09, 0.27), gunMetal);
    hipBelt.position.set(0, 0.09, 0);
    const groinGuard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.28), suitArmor);
    groinGuard.position.set(0, -0.02, -0.01);
    this.pelvis.add(pelvisBlock, hipBelt, groinGuard);

    this.legL.position.set(-0.145, -0.02, 0);
    this.legR.position.set(0.145, -0.02, 0);

    const buildLeg = (leg: THREE.Group, knee: THREE.Group, sideSign: number) => {
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.082, 0.4, 8), suitFabric);
      thigh.position.set(0, -0.2, 0);
      thigh.castShadow = true;

      const thighPlate = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, 0.18), suitArmor);
      thighPlate.position.set(sideSign * 0.02, -0.19, -0.02);

      // Side hydraulic piston
      const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 6), suitTrim);
      piston.position.set(sideSign * 0.09, -0.21, 0.02);

      knee.position.set(0, -0.41, 0);

      const kneeJoint = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), gunMetal);
      const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.06), suitArmor);
      kneePad.position.set(0, 0.01, -0.075);

      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.068, 0.38, 8), suitArmor);
      shin.position.set(0, -0.2, 0);
      shin.castShadow = true;

      const shinGreave = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, 0.07), suitTrim);
      shinGreave.position.set(0, -0.19, -0.065);

      // Heavy Magnetic-Clamp Gravity Boot facing -Z!
      const bootGroup = new THREE.Group();
      bootGroup.position.set(0, -0.41, -0.01);

      const ankle = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.1, 0.18), gunMetal);
      ankle.position.set(0, 0.01, 0.01);
      const toeCap = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.1, 0.19), suitTrim);
      toeCap.position.set(0, -0.02, -0.09);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.045, 0.31), gunMetal);
      sole.position.set(0, -0.055, -0.045);
      const heelClamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.035, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x22ddff, emissive: 0x0088cc, emissiveIntensity: 1.2 })
      );
      heelClamp.position.set(0, -0.02, 0.11);

      bootGroup.add(ankle, toeCap, sole, heelClamp);
      knee.add(kneeJoint, kneePad, shin, shinGreave, bootGroup);
      leg.add(thigh, thighPlate, piston, knee);
      this.pelvis.add(leg);
    };

    buildLeg(this.legL, this.kneeL, -1);
    buildLeg(this.legR, this.kneeR, 1);

    // TORSO (anchored cleanly at waist y = 0.90 inside bodyPivot)
    this.torso.position.set(0, 0.9, 0);
    this.bodyPivot.add(this.torso);

    const abdomen = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.22), suitFabric);
    abdomen.position.set(0, 0.14, 0);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 0.28), suitArmor);
    chest.position.set(0, 0.42, 0);
    chest.castShadow = true;

    const sternumPlate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.08), suitTrim);
    sternumPlate.position.set(0, 0.42, -0.13);

    // Clavicle collar frame
    const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.042, 6, 12), gunMetal);
    collarRing.rotation.x = Math.PI / 2;
    collarRing.position.set(0, 0.61, 0);

    const shoulderPadL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.15, 0.27), suitTrim);
    shoulderPadL.position.set(-0.3, 0.54, 0);
    shoulderPadL.rotation.z = 0.18;
    const shoulderPadR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.15, 0.27), suitTrim);
    shoulderPadR.position.set(0.3, 0.54, 0);
    shoulderPadR.rotation.z = -0.18;

    this.torso.add(abdomen, chest, sternumPlate, collarRing, shoulderPadL, shoulderPadR);

    // HERO BACKPACK + DIEGETIC SPINE RIG (on +Z side facing player camera!)
    const rigSpineFrame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 0.075), gunMetal);
    rigSpineFrame.position.set(0, 0.34, 0.155);
    rigSpineFrame.rotation.x = 0.06;
    this.torso.add(rigSpineFrame);

    // Metallic protective rib brackets along the spine RIG
    for (let r = 0; r < 4; r++) {
      const ribGuard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.022, 0.085), suitArmor);
      ribGuard.position.set(0, 0.14 + r * 0.12, 0.165);
      this.torso.add(ribGuard);
    }

    // 8 Diegetic Health Plasma Vertebrae
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x22eeff,
        emissive: 0x22eeff,
        emissiveIntensity: 1.9,
        roughness: 0.2
      });
      this.rigSegments.push(mat);
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.042, 0.036), mat);
      seg.position.set(0, 0.12 + i * 0.056, 0.192);
      this.torso.add(seg);
    }

    // Left Scapula: Stasis Capacitor Module + Coiled Conduit
    const stasisHousing = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.3, 0.075), gunMetal);
    stasisHousing.position.set(-0.15, 0.4, 0.155);
    this.torso.add(stasisHousing);

    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x00aaff,
        emissive: 0x0099ff,
        emissiveIntensity: 1.8,
        roughness: 0.2
      });
      this.stasisSegments.push(mat);
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.045, 0.03), mat);
      seg.position.set(-0.15, 0.3 + i * 0.062, 0.185);
      this.torso.add(seg);
    }

    // Right Scapula: GRP Thruster / Battery Pod for balanced Dead Space silhouette
    const thrusterPod = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.28, 0.085), suitArmor);
    thrusterPod.position.set(0.15, 0.42, 0.155);
    const podVent = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, 0.06, 8), gunMetal);
    podVent.rotation.x = Math.PI / 2;
    podVent.position.set(0.15, 0.33, 0.19);
    const podLed = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.02, 0.02),
      new THREE.MeshStandardMaterial({ color: 0xffaa22, emissive: 0xff7700, emissiveIntensity: 1.5 })
    );
    podLed.position.set(0.15, 0.5, 0.195);
    this.torso.add(thrusterPod, podVent, podLed);

    // 3 Glowing Med-Gel Cylinder Vials on lower-right belt
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x22ff66,
        emissive: 0x11dd44,
        emissiveIntensity: 1.6,
        roughness: 0.2
      });
      this.medPips.push(mat);
      const pip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.085, 6), mat);
      pip.rotation.z = -0.18;
      pip.position.set(0.11 + i * 0.044, 0.08, 0.165);
      this.torso.add(pip);
    }

    // HEAD & ICONIC 3-SLIT CEC ENGINEER HELMET
    this.head.position.set(0, 0.64, 0);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.08, 8), suitFabric);
    neck.position.set(0, 0.03, 0);

    const helmetShell = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.27), suitArmor);
    helmetShell.position.set(0, 0.15, 0);
    helmetShell.castShadow = true;

    // Angled brow crest & ear comms pods
    const browRidge = new THREE.Mesh(new THREE.BoxGeometry(0.255, 0.08, 0.28), suitTrim);
    browRidge.position.set(0, 0.25, -0.01);
    browRidge.rotation.x = 0.16;

    const earPodL = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 8), gunMetal);
    earPodL.rotation.z = Math.PI / 2;
    earPodL.position.set(-0.13, 0.14, 0);
    const earPodR = earPodL.clone();
    earPodR.position.x = 0.13;

    // Recessed visor dark shield + 3 glowing cyan engineering slits!
    const visorRecess = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.03), gunMetal);
    visorRecess.position.set(0, 0.16, -0.13);
    this.head.add(neck, helmetShell, browRidge, earPodL, earPodR, visorRecess);

    for (let s = 0; s < 3; s++) {
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.018, 0.025), visorMat);
      slit.position.set(0, 0.125 + s * 0.032, -0.142);
      this.head.add(slit);
    }

    // Callisto Protocol Biometric Neck Implant Glow on back of collar
    const neckImplant = new THREE.Mesh(
      new THREE.BoxGeometry(0.13, 0.03, 0.035),
      new THREE.MeshStandardMaterial({ color: 0x22ff99, emissive: 0x11cc77, emissiveIntensity: 1.4 })
    );
    neckImplant.position.set(0, 0.05, 0.135);
    this.head.add(neckImplant);
    this.torso.add(this.head);

    // Shoulder Flashlight mounted on left shoulder looking forward (-Z)
    this.flashlight = new THREE.SpotLight(0xdff4ff, 5.6, 36, Math.PI / 4.2, 0.45, 1.3);
    this.flashlight.position.set(-0.27, 0.58, -0.17);
    this.flashlightTarget.position.set(0, 0.4, -12);
    this.torso.add(this.flashlight, this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    // LEFT ARM + ELBOW + GRP KINESIS GAUNTLET
    this.armL.position.set(-0.33, 0.5, 0);
    const upperArmL = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.06, 0.26, 8), suitFabric);
    upperArmL.position.set(0, -0.13, 0);
    this.elbowL.position.set(0, -0.27, 0);
    const elbowPadL = new THREE.Mesh(new THREE.SphereGeometry(0.065, 7, 7), suitArmor);
    const foreArmL = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.055, 0.26, 8), suitArmor);
    foreArmL.position.set(0, -0.13, 0);

    // GRP Emitter Rails + Plasma Coil
    const grpRailL = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.22, 0.03), gunMetal);
    grpRailL.position.set(-0.065, -0.17, 0);
    const grpRailR = grpRailL.clone();
    grpRailR.position.x = 0.065;

    this.kinesisRingMat = new THREE.MeshStandardMaterial({
      color: 0x00d9ff,
      emissive: 0x00aaff,
      emissiveIntensity: 1.4
    });
    const grpCoil = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.015, 6, 12), this.kinesisRingMat);
    grpCoil.position.set(0, -0.22, 0);
    grpCoil.rotation.x = Math.PI / 2;

    const gloveL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.09), gunMetal);
    gloveL.position.set(0, -0.29, 0);

    this.kinesisEmitterAnchor.position.set(0, -0.34, 0);
    this.elbowL.add(elbowPadL, foreArmL, grpRailL, grpRailR, grpCoil, gloveL, this.kinesisEmitterAnchor);
    this.armL.add(upperArmL, this.elbowL);
    this.torso.add(this.armL);

    // RIGHT ARM + ELBOW + 211-V PLASMA CUTTER + STUN BATON
    this.armR.position.set(0.33, 0.5, 0);
    const upperArmR = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.06, 0.26, 8), suitFabric);
    upperArmR.position.set(0, -0.13, 0);
    this.elbowR.position.set(0, -0.27, 0);
    const elbowPadR = new THREE.Mesh(new THREE.SphereGeometry(0.065, 7, 7), suitArmor);
    const foreArmR = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.055, 0.26, 8), suitArmor);
    foreArmR.position.set(0, -0.13, 0);
    const gloveR = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.09), gunMetal);
    gloveR.position.set(0, -0.29, 0);

    this.elbowR.add(elbowPadR, foreArmR, gloveR);
    this.armR.add(upperArmR, this.elbowR);

    // 211-V Plasma Cutter attached at right hand (rotated -PI/2 so -Z muzzle aligns forward when arm aims)
    this.cutterGroup.position.set(0, -0.31, -0.02);
    this.cutterGroup.rotation.x = -Math.PI / 2;
    const cutterHousing = new THREE.Mesh(
      new THREE.BoxGeometry(0.088, 0.105, 0.29),
      new THREE.MeshStandardMaterial({ color: 0x8a5b1e, roughness: 0.38, metalness: 0.65 })
    );
    cutterHousing.position.set(0, 0.01, -0.06);

    const cutterGrip = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.13, 0.075), gunMetal);
    cutterGrip.position.set(0, -0.07, 0.03);
    cutterGrip.rotation.x = 0.2;

    // Glowing cyan energy cartridge on side
    const cutterCell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.13, 8),
      new THREE.MeshStandardMaterial({ color: 0x33eeff, emissive: 0x11bbff, emissiveIntensity: 1.8 })
    );
    cutterCell.rotation.x = Math.PI / 2;
    cutterCell.position.set(-0.05, 0.01, -0.08);

    // Top sight rail
    const cutterSight = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.03, 0.18), gunMetal);
    cutterSight.position.set(0, 0.075, -0.06);

    this.cutterGroup.add(cutterHousing, cutterGrip, cutterCell, cutterSight);

    // Rotating Twin-Clamp Muzzle Head
    this.cutterHead.position.set(0, 0.015, -0.24);
    const clampMat = new THREE.MeshStandardMaterial({ color: 0x99a5b2, metalness: 0.85, roughness: 0.22 });
    const prongL = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.044, 0.15), clampMat);
    prongL.position.set(-0.072, 0, 0);
    const prongR = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.044, 0.15), clampMat);
    prongR.position.set(0.072, 0, 0);
    const prongCore = new THREE.Mesh(
      new THREE.BoxGeometry(0.068, 0.036, 0.09),
      new THREE.MeshStandardMaterial({ color: 0x33ddff, emissive: 0x11bbff, emissiveIntensity: 1.9 })
    );
    this.cutterHead.add(prongL, prongR, prongCore);
    this.cutterGroup.add(this.cutterHead);

    this.muzzleAnchor.position.set(0, 0.015, -0.31);
    this.cutterGroup.add(this.muzzleAnchor);

    // Dynamic Weapon Muzzle Flash Light (permanent light at 0 intensity -> zero shader hitch!)
    this.muzzleLight = new THREE.PointLight(0x55eeff, 0, 11, 1.5);
    this.muzzleLight.position.set(0, 0.04, -0.35);
    this.cutterGroup.add(this.muzzleLight);

    // 3D Diegetic Holographic Ammo/Mode Projection
    this.holoMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 0.185),
      new THREE.MeshBasicMaterial({
        map: this.holoDisplay.texture,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    this.holoMesh.position.set(-0.09, 0.21, -0.05);
    this.holoMesh.rotation.y = 0.12;
    this.cutterGroup.add(this.holoMesh);
    this.elbowR.add(this.cutterGroup);

    // Callisto Stun Baton attached at right hand
    this.batonGroup.position.set(0, -0.31, -0.02);
    this.batonGroup.rotation.x = -Math.PI / 2;
    const batonHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.3, 8), gunMetal);
    batonHandle.rotation.x = Math.PI / 2;
    const knuckleGuard = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.09, 0.14), suitArmor);
    knuckleGuard.position.set(0, -0.05, 0);

    const batonShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.021, 0.025, 0.56, 8),
      new THREE.MeshStandardMaterial({ color: 0x8899aa, metalness: 0.88, roughness: 0.22 })
    );
    batonShaft.rotation.x = Math.PI / 2;
    batonShaft.position.set(0, 0, -0.36);

    this.batonTipMat = new THREE.MeshStandardMaterial({
      color: 0x44ddff,
      emissive: 0x00aaff,
      emissiveIntensity: 2.0
    });
    const batonForkL = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.03, 0.2), this.batonTipMat);
    batonForkL.position.set(-0.026, 0, -0.66);
    const batonForkR = batonForkL.clone();
    batonForkR.position.x = 0.026;
    const batonCore = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.08), gunMetal);
    batonCore.position.set(0, 0, -0.56);

    this.batonGroup.add(batonHandle, knuckleGuard, batonShaft, batonCore, batonForkL, batonForkR);
    this.elbowR.add(this.batonGroup);

    this.torso.add(this.armR);

    // 3-Beam Laser Sight in World Space
    this.laserBeamMat = new THREE.MeshBasicMaterial({
      color: 0x22eeff,
      transparent: true,
      opacity: 0.56,
      depthWrite: false
    });
    this.laserDotMat = new THREE.MeshBasicMaterial({ color: 0x99ffff });

    const beamGeo = new THREE.CylinderGeometry(0.004, 0.004, 1, 5);
    beamGeo.rotateX(Math.PI / 2);
    const dotGeo = new THREE.SphereGeometry(0.022, 6, 6);

    for (let i = 0; i < 3; i++) {
      const beam = new THREE.Mesh(beamGeo, this.laserBeamMat);
      const dot = new THREE.Mesh(dotGeo, this.laserDotMat);
      this.laserBeams.push(beam);
      this.laserDots.push(dot);
      this.laserGroup.add(beam, dot);
    }
    this.laserGroup.visible = false;
    scene.add(this.laserGroup);
  }

  public update(dt: number, state: PlayerAnimState, timeSec: number): void {
    const hpFrac = Math.max(0, Math.min(1, state.hp / state.maxHp));
    const injured = hpFrac <= 0.3 && !state.dead;

    // Diegetic Spine RIG Health Bars
    const activeSegs = Math.ceil(hpFrac * 8);
    let rigColor = 0x22eeff;
    let rigPulse = 1.65;
    if (hpFrac <= 0.35) {
      rigColor = 0xff2233;
      rigPulse = 1.2 + Math.sin(timeSec * 14) * 0.9;
    } else if (hpFrac <= 0.65) {
      rigColor = 0xffaa22;
      rigPulse = 1.5;
    }
    for (let i = 0; i < 8; i++) {
      const m = this.rigSegments[i];
      if (i < activeSegs) {
        m.color.setHex(rigColor);
        m.emissive.setHex(rigColor);
        m.emissiveIntensity = rigPulse;
      } else {
        m.color.setHex(0x181c20);
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
      }
    }

    // Diegetic Stasis Arc
    const stasisCharges = Math.floor((state.stasis / state.maxStasis) * 4 + 0.01);
    const partialFrac = ((state.stasis / state.maxStasis) * 4) % 1;
    for (let i = 0; i < 4; i++) {
      const m = this.stasisSegments[i];
      if (i < stasisCharges) {
        m.color.setHex(0x22baff);
        m.emissive.setHex(0x0099ff);
        m.emissiveIntensity = 1.8;
      } else if (i === stasisCharges && partialFrac > 0.15) {
        m.color.setHex(0x114466);
        m.emissive.setHex(0x005588);
        m.emissiveIntensity = partialFrac * 1.1;
      } else {
        m.color.setHex(0x12161b);
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
      }
    }

    // Diegetic Hip Med-Gel Vials
    for (let i = 0; i < 3; i++) {
      const m = this.medPips[i];
      if (i < state.medGels) {
        m.color.setHex(0x22ff66);
        m.emissive.setHex(0x11dd44);
        m.emissiveIntensity = 1.5;
      } else {
        m.color.setHex(0x121a14);
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
      }
    }

    // Baton tip & Kinesis coil glow
    this.batonTipMat.emissiveIntensity = state.batonCharged ? 2.2 + Math.sin(timeSec * 16) * 0.7 : 0.35;
    this.batonTipMat.emissive.setHex(state.batonCharged ? 0x33ddff : 0x113344);
    this.kinesisRingMat.emissiveIntensity = state.holdingKinesis ? 3.0 + Math.sin(timeSec * 20) * 0.8 : 0.9;
    this.kinesisRingMat.emissive.setHex(state.holdingKinesis ? 0x55ffff : 0x0088cc);

    // Muzzle dynamic illumination flash
    this.muzzleLight.intensity = state.muzzleFlash * 5.8;

    // 3D Weapon Holo Display
    this.holoDisplay.update(
      state.mag,
      state.reserve,
      state.orientation,
      state.reloading,
      state.counterWindow > 0
    );

    // Rotating Plasma Cutter Clamps
    const targetHeadRot = state.orientation === 'vertical' ? Math.PI / 2 : 0;
    this.currentHeadAngle += (targetHeadRot - this.currentHeadAngle) * Math.min(1, dt * 20);
    this.cutterHead.rotation.z = this.currentHeadAngle;

    if (state.dead) {
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, -Math.PI / 2.08, dt * 6);
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, 0.25, dt * 6);
      this.kneeL.rotation.x = THREE.MathUtils.lerp(this.kneeL.rotation.x, -0.5, dt * 6);
      this.kneeR.rotation.x = THREE.MathUtils.lerp(this.kneeR.rotation.x, -0.8, dt * 6);
      this.laserGroup.visible = false;
      return;
    }

    // Smooth aim & crouch state blends
    this.aimBlend = THREE.MathUtils.lerp(this.aimBlend, state.isAiming ? 1 : 0, Math.min(1, dt * 15));
    const targetCrouch = state.dodgeTimer > 0 ? 0.65 : state.isAiming ? 0.24 : state.isSprinting ? 0.16 : 0;
    this.crouchBlend = THREE.MathUtils.lerp(this.crouchBlend, targetCrouch, Math.min(1, dt * 14));

    // Independent Lower-Body Heading vs Upper-Body Aim Heading
    const isLockedAim = state.isAiming || state.meleeTimer > 0 || state.holdingKinesis || state.stompTimer > 0;
    let walkDirSign = 1;
    let targetPelvisYaw = 0;

    if (state.moveSpeed > 0.35 && state.dodgeTimer <= 0 && state.stompTimer <= 0) {
      if (Math.abs(state.moveRelYaw) > Math.PI * 0.62) {
        // Walking backward: backpedal smoothly instead of twisting spine backwards
        walkDirSign = -1;
        const backRel = state.moveRelYaw > 0 ? state.moveRelYaw - Math.PI : state.moveRelYaw + Math.PI;
        targetPelvisYaw = THREE.MathUtils.clamp(-backRel, -0.5, 0.5);
      } else if (isLockedAim) {
        // Tactical strafe blading
        targetPelvisYaw = THREE.MathUtils.clamp(state.moveRelYaw * 0.45, -0.38, 0.38);
      } else {
        // Athletic free movement turn
        targetPelvisYaw = THREE.MathUtils.clamp(state.moveRelYaw * 0.85, -0.9, 0.9);
      }
    } else if (isLockedAim) {
      targetPelvisYaw = 0.16; // Classic bladed shooting stance
    }

    this.pelvisYaw = THREE.MathUtils.lerp(this.pelvisYaw, targetPelvisYaw, Math.min(1, dt * 12));
    this.pelvis.rotation.y = this.pelvisYaw;

    // Walk cycle + stride-synced footsteps
    const moving = state.moveSpeed > 0.3 && state.stompTimer <= 0 && state.dodgeTimer <= 0;
    if (moving) {
      const rate = state.isSprinting ? 12.2 : state.isAiming ? 6.4 : 8.6;
      this.walkPhase += dt * rate * walkDirSign;
      const halfStep = Math.floor(this.walkPhase / Math.PI);
      if (halfStep !== this.lastStepHalf) {
        this.lastStepHalf = halfStep;
        this.onFootstep?.(state.isSprinting, injured);
      }
    } else {
      // Settle smoothly to rest pose
      const targetPhase = Math.round(this.walkPhase / Math.PI) * Math.PI;
      this.walkPhase = THREE.MathUtils.lerp(this.walkPhase, targetPhase, Math.min(1, dt * 10));
      this.lastStepHalf = Math.floor(this.walkPhase / Math.PI);
    }

    // Athletic knee-bent locomotion & crouch drop compensation
    const baseHipFlex = this.crouchBlend * 0.62;
    const baseKneeFlex = -this.crouchBlend * 1.15;
    const hipDrop = 0.88 * (1 - Math.cos(baseHipFlex * 0.72));

    this.bodyPivot.position.y = 0;
    this.bodyPivot.rotation.set(0, 0, 0);
    this.pelvis.position.y = 0.9 - hipDrop;
    this.torso.position.y = 0.9 - hipDrop;

    const swingAmp = moving ? (state.isSprinting ? 0.68 : state.isAiming ? 0.32 : 0.48) : 0;
    const strideL = Math.sin(this.walkPhase);
    const strideR = -strideL;

    // Legs with natural negative-X knee bend on lift
    this.legL.rotation.x = strideL * swingAmp + baseHipFlex;
    this.legR.rotation.x = strideR * swingAmp + baseHipFlex;

    const liftL = moving ? Math.max(0, strideL) * (state.isSprinting ? 0.82 : 0.46) : 0;
    const liftR = moving ? Math.max(0, strideR) * (state.isSprinting ? 0.82 : 0.46) : 0;
    this.kneeL.rotation.x = baseKneeFlex - liftL;
    this.kneeR.rotation.x = baseKneeFlex - liftR;

    // Subtle hip roll & bounce from stride
    const strideBob = moving ? Math.abs(Math.cos(this.walkPhase)) * (state.isSprinting ? 0.042 : 0.02) : 0;
    this.pelvis.position.y += strideBob;
    this.torso.position.y += strideBob;
    this.pelvis.rotation.z = moving ? Math.cos(this.walkPhase) * 0.035 : 0;

    // Torso lean & twist
    let torsoPitch = state.isSprinting && !state.isAiming ? -0.18 : -0.05 * this.aimBlend;
    let torsoRoll = 0;
    let torsoYaw = isLockedAim ? 0 : this.pelvisYaw * 0.42;

    if (injured) {
      torsoPitch -= 0.14;
      torsoRoll += 0.12 + (moving ? Math.sin(this.walkPhase) * 0.07 : 0);
    }

    // Callisto Side-Weave / Evade Choreography
    if (state.dodgeTimer > 0) {
      const t = Math.sin(Math.min(1, state.dodgeTimer / 0.38) * Math.PI);
      torsoRoll = -state.dodgeDir * 0.5 * t;
      torsoPitch -= 0.28 * t;
      torsoYaw = state.dodgeDir * 0.25 * t;
    }

    // Hurt flinch
    if (state.hurtTimer > 0) {
      const flinch = Math.sin(state.hurtTimer * 28) * 0.14;
      torsoPitch += 0.24 * (state.hurtTimer / 0.34);
      torsoRoll += flinch;
    }

    // Heavy Boot Stomp (F)
    if (state.stompTimer > 0) {
      const p = 1 - state.stompTimer / 0.42;
      if (p < 0.36) {
        const lift = p / 0.36;
        this.legR.rotation.x = 1.32 * lift;
        this.kneeR.rotation.x = -1.35 * lift;
        torsoPitch = 0.14 * lift;
      } else if (p < 0.62) {
        const slam = (p - 0.36) / 0.26;
        this.legR.rotation.x = 1.32 * (1 - slam * 1.12);
        this.kneeR.rotation.x = -1.35 * (1 - slam * 0.92);
        this.pelvis.position.y -= 0.08 * slam;
        this.torso.position.y -= 0.08 * slam;
        torsoPitch = -0.32 * slam;
      } else {
        const rec = (p - 0.62) / 0.38;
        this.legR.rotation.x = -0.16 * (1 - rec);
        this.kneeR.rotation.x = -0.1 * (1 - rec);
        torsoPitch = -0.32 * (1 - rec);
      }
    }

    // Weapon visibility: Aiming OR shooting OR reloading shows Cutter; otherwise Stun Baton ready!
    const showCutter = state.isAiming || state.reloading || state.recoil > 0.02;
    this.cutterGroup.visible = showCutter;
    this.batonGroup.visible = !showCutter;
    this.holoMesh.visible = state.isAiming || state.reloading;

    if (showCutter) {
      // Articulated two-handed Plasma Cutter stance with upward muzzle kick recoil
      const totalAim = Math.PI / 2 + state.aimPitch + state.recoil * 0.26;
      const upperPitch = totalAim * 0.62;
      const elbowPitch = totalAim * 0.38;

      this.armR.rotation.set(upperPitch, -0.04, 0.03);
      this.elbowR.rotation.set(elbowPitch, 0.04, 0);
      this.armR.position.set(0.3, 0.5, -state.recoil * 0.06);

      if (state.reloading) {
        this.armR.rotation.x -= 0.38;
        this.elbowR.rotation.x += 0.35;
        this.armR.rotation.z = 0.35;
      }

      if (state.holdingKinesis) {
        // Extend left GRP gauntlet forward while aiming
        this.armL.rotation.set(1.25 + state.aimPitch * 0.75, 0.14, -0.05);
        this.elbowL.rotation.set(0.22, 0, 0);
      } else {
        // Two-handed Dead Space brace beneath right wrist
        this.armL.rotation.set(0.92 + state.aimPitch * 0.65, 0.38, -0.18);
        this.elbowL.rotation.set(0.84, -0.25, 0);
      }
    } else {
      // Stun Baton Ready + 3-Hit Combo
      this.armR.position.set(0.33, 0.5, 0);
      if (state.meleeTimer > 0) {
        const progress = 1 - state.meleeTimer / state.meleeDuration;
        const swing = Math.sin(progress * Math.PI);
        if (state.meleeStep === 0) {
          // Forehand diagonal slash
          torsoYaw = (progress - 0.5) * 0.95;
          this.armR.rotation.set(1.15, -0.85 + progress * 1.9, -0.75);
          this.elbowR.rotation.set(0.45 - swing * 0.25, 0, 0);
        } else if (state.meleeStep === 1) {
          // Backhand cross slash
          torsoYaw = (0.5 - progress) * 1.05;
          this.armR.rotation.set(1.1, 1.05 - progress * 2.0, 0.7);
          this.elbowR.rotation.set(0.48 - swing * 0.3, 0, 0);
        } else {
          // Heavy Callisto Overhead Smash
          torsoPitch -= swing * 0.4;
          this.armR.rotation.set(2.55 - progress * 2.15, 0, 0.08);
          this.elbowR.rotation.set(0.75 - progress * 0.55, 0, 0);
        }
      } else if (state.dodgeTimer > 0) {
        // Tight brawler guard while weaving
        this.armR.rotation.set(0.95, 0.25, -0.35);
        this.elbowR.rotation.set(0.95, 0, 0);
      } else {
        const bob = moving ? Math.sin(this.walkPhase) * (state.isSprinting ? 0.24 : 0.12) : 0;
        this.armR.rotation.set(0.38 + bob, -0.12, -0.12);
        this.elbowR.rotation.set(0.55 + (state.isSprinting ? 0.3 : 0), 0, 0);
      }

      if (state.holdingKinesis) {
        this.armL.rotation.set(1.22 + state.aimPitch * 0.7, 0.12, -0.06);
        this.elbowL.rotation.set(0.2, 0, 0);
      } else if (state.dodgeTimer > 0) {
        this.armL.rotation.set(0.95, -0.25, 0.35);
        this.elbowL.rotation.set(0.95, 0, 0);
      } else if (injured && !moving) {
        // Clutch ribs slightly when badly wounded
        this.armL.rotation.set(0.65, -0.45, 0.2);
        this.elbowL.rotation.set(0.9, 0, 0);
      } else {
        const armSwingL = moving ? -Math.sin(this.walkPhase) * (state.isSprinting ? 0.45 : 0.22) : 0;
        this.armL.rotation.set(0.24 + armSwingL, 0.06, 0.1);
        this.elbowL.rotation.set(0.38 + (state.isSprinting ? 0.35 : 0), 0, 0);
      }
    }

    this.torso.rotation.set(torsoPitch, torsoYaw, torsoRoll);
    this.head.rotation.x = state.aimPitch * 0.42;
    this.flashlight.position.set(-0.27, 0.58, -0.17);
    this.flashlightTarget.position.set(0, 0.48 + Math.sin(state.aimPitch) * 10, -10);
  }

  public updateLaserSight(
    visible: boolean,
    muzzleWorld: THREE.Vector3,
    targetWorld: THREE.Vector3,
    orientation: CutterOrientation,
    camRight: THREE.Vector3,
    camUp: THREE.Vector3,
    counterReady: boolean
  ): void {
    this.laserGroup.visible = visible;
    if (!visible) return;

    this.laserBeamMat.color.setHex(counterReady ? 0xffaa22 : 0x22eeff);
    this.laserDotMat.color.setHex(counterReady ? 0xffdd55 : 0x99ffff);

    const spreadDir = orientation === 'horizontal' ? camRight : camUp;
    const offsets = [-0.14, 0, 0.14];

    for (let i = 0; i < 3; i++) {
      const start = muzzleWorld.clone().addScaledVector(spreadDir, offsets[i] * 0.22);
      const end = targetWorld.clone().addScaledVector(spreadDir, offsets[i]);

      const dir = end.clone().sub(start);
      const len = Math.max(0.05, dir.length());
      const mid = start.clone().addScaledVector(dir, 0.5);

      const beam = this.laserBeams[i];
      beam.position.copy(mid);
      beam.lookAt(end);
      beam.scale.set(1, 1, len);

      const dot = this.laserDots[i];
      dot.position.copy(end);
    }
  }
}