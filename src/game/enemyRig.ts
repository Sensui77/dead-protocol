import * as THREE from 'three';
import {
  createBoneTextures,
  createNecroFleshTextures,
  createSuitArmorTextures
} from './textures';
import { EnemyKind, LimbId } from './types';

export interface LimbState {
  id: LimbId;
  hp: number;
  maxHp: number;
  intact: boolean;
  armored?: boolean;
  mesh: THREE.Object3D;
  stumpMesh?: THREE.Object3D;
  boneStart: THREE.Object3D;
  boneEnd: THREE.Object3D;
  hitRadius: number;
}

export type EnemyAttackState = 'idle' | 'windup' | 'strike' | 'recover';

export class EnemyEntity {
  public id: string;
  public kind: EnemyKind;
  public root = new THREE.Group();
  public bodyGroup = new THREE.Group();
  public torsoGroup = new THREE.Group();
  public headGroup = new THREE.Group();
  public armLGroup = new THREE.Group();
  public elbowLGroup = new THREE.Group();
  public armRGroup = new THREE.Group();
  public elbowRGroup = new THREE.Group();
  public legLGroup = new THREE.Group();
  public kneeLGroup = new THREE.Group();
  public legRGroup = new THREE.Group();
  public kneeRGroup = new THREE.Group();

  public pos = new THREE.Vector3();
  public vel = new THREE.Vector3();
  public yaw = 0;
  public radius = 0.44;

  public hp: number;
  public maxHp: number;
  public speed: number;
  public alive = true;
  public crawling = false;
  public berserk = false;
  public corpseStomped = false;
  public deathTimer = 0;

  // Combat & Status
  public stasisTimer = 0;
  public stunTimer = 0;
  public knockbackVel = new THREE.Vector3();
  public exposedTimer = 0;
  public attackState: EnemyAttackState = 'idle';
  public attackTimer = 0;
  public attackCooldown = 0;
  public comboRemaining = 0;
  public activeSwingSide: 'left' | 'right' = 'right';
  public swingHitApplied = false;
  public telegraphFlash = false;
  public alerted = false;

  // Limb registry
  public limbs: Map<LimbId, LimbState> = new Map();
  private statusMaterials: THREE.MeshStandardMaterial[] = [];
  private eyeMat: THREE.MeshStandardMaterial;
  private weakMat?: THREE.MeshStandardMaterial;
  private animPhase = Math.random() * Math.PI * 2;
  private pathRecalcTimer = Math.random() * 0.25;
  public cachedWaypoint: THREE.Vector3 | null = null;

  constructor(id: string, kind: EnemyKind, spawnPos: THREE.Vector3) {
    this.id = id;
    this.kind = kind;
    this.pos.copy(spawnPos);
    this.root.position.copy(spawnPos);
    this.root.add(this.bodyGroup);

    const scale = kind === 'brute' ? 1.44 : kind === 'twitcher' ? 0.96 : 1.04;
    this.bodyGroup.scale.setScalar(scale);
    this.radius = kind === 'brute' ? 0.68 : 0.44;

    if (kind === 'brute') {
      this.maxHp = 320;
      this.speed = 2.65;
    } else if (kind === 'twitcher') {
      this.maxHp = 115;
      this.speed = 5.4;
    } else if (kind === 'spitter') {
      this.maxHp = 120;
      this.speed = 3.0;
    } else {
      this.maxHp = 135;
      this.speed = 3.75;
    }
    this.hp = this.maxHp;

    const fleshHex =
      kind === 'brute'
        ? '#3b2422'
        : kind === 'twitcher'
          ? '#65513c'
          : kind === 'spitter'
            ? '#3b5134'
            : '#633731';
    const veinHex = kind === 'spitter' ? '#6fa822' : '#4a0d0b';

    const fleshTex = createNecroFleshTextures(fleshHex, veinHex);
    const boneTex = createBoneTextures();
    const armorTex = createSuitArmorTextures();

    const fleshMat = new THREE.MeshStandardMaterial({
      map: fleshTex.map,
      bumpMap: fleshTex.bumpMap,
      bumpScale: 0.032,
      roughness: 0.56,
      metalness: 0.08
    });
    const boneMat = new THREE.MeshStandardMaterial({
      map: boneTex.map,
      bumpMap: boneTex.bumpMap,
      bumpScale: 0.025,
      color: kind === 'brute' ? 0x3b3532 : 0xb5a18b,
      roughness: 0.45,
      metalness: 0.18
    });
    const stumpMat = new THREE.MeshStandardMaterial({
      color: 0x6f0505,
      emissive: 0x260101,
      roughness: 0.25
    });
    const armorMat = new THREE.MeshStandardMaterial({
      map: armorTex.map,
      bumpMap: armorTex.bumpMap,
      bumpScale: 0.028,
      color: kind === 'brute' ? 0x24262c : 0x364452,
      roughness: 0.35,
      metalness: 0.78
    });

    this.eyeMat = new THREE.MeshStandardMaterial({
      color: kind === 'spitter' ? 0xaaff22 : 0xff4422,
      emissive: kind === 'spitter' ? 0x88dd00 : 0xff2200,
      emissiveIntensity: 1.7
    });

    this.statusMaterials.push(fleshMat, boneMat, armorMat);

    // TORSO
    this.torsoGroup.position.set(0, 0.96, 0);
    this.bodyGroup.add(this.torsoGroup);

    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.14, 0.22, 7), fleshMat);
    waist.position.set(0, 0.09, 0);

    const chestMesh = new THREE.Mesh(
      new THREE.BoxGeometry(kind === 'brute' ? 0.68 : 0.44, 0.46, kind === 'brute' ? 0.44 : 0.28),
      kind === 'brute' ? armorMat : kind === 'twitcher' ? armorMat : fleshMat
    );
    chestMesh.position.set(0, 0.37, 0);
    chestMesh.castShadow = true;

    // Dorsal spine vertebrae & hunched hump silhouette
    for (let v = 0; v < 4; v++) {
      const vert = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.09), boneMat);
      vert.position.set(0, 0.14 + v * 0.13, -0.15);
      vert.rotation.x = 0.25;
      this.torsoGroup.add(vert);
    }

    // Exposed ribcage slats
    for (let r = 0; r < 3; r++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.045, 0.32), boneMat);
      rib.position.set(0, 0.2 + r * 0.12, 0.015);
      rib.rotation.z = (r - 1) * 0.06;
      this.torsoGroup.add(rib);
    }

    // Iconic Dead Space Stalker tiny vestigial human hands jutting from lower ribs!
    if (kind === 'stalker') {
      const vestL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.22, 0.07), fleshMat);
      vestL.position.set(-0.12, 0.2, 0.18);
      vestL.rotation.set(0.45, 0.2, -0.2);
      const vestR = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.22, 0.07), fleshMat);
      vestR.position.set(0.12, 0.18, 0.18);
      vestR.rotation.set(0.45, -0.2, 0.2);
      this.torsoGroup.add(vestL, vestR);
    }

    // Twitcher sparking broken stasis vest module
    if (kind === 'twitcher') {
      const stasisVest = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.18, 0.08),
        new THREE.MeshStandardMaterial({
          color: 0x33ddff,
          emissive: 0x00aaff,
          emissiveIntensity: 2.2
        })
      );
      stasisVest.position.set(0.11, 0.38, 0.14);
      stasisVest.rotation.z = 0.24;
      this.torsoGroup.add(stasisVest);
    }

    // Brute massive chitin shoulder horns
    if (kind === 'brute') {
      const hump = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.28, 0.36), armorMat);
      hump.position.set(0, 0.62, -0.04);
      const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 6), boneMat);
      hornL.position.set(-0.34, 0.68, 0.06);
      hornL.rotation.z = 0.45;
      hornL.rotation.x = 0.3;
      const hornR = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 6), boneMat);
      hornR.position.set(0.34, 0.68, 0.06);
      hornR.rotation.z = -0.45;
      hornR.rotation.x = 0.3;
      this.torsoGroup.add(hump, hornL, hornR);
    }

    this.torsoGroup.add(waist, chestMesh);

    const torsoStart = new THREE.Object3D();
    torsoStart.position.set(0, 0.05, 0);
    const torsoEnd = new THREE.Object3D();
    torsoEnd.position.set(0, 0.58, 0);
    this.torsoGroup.add(torsoStart, torsoEnd);

    this.limbs.set('torso', {
      id: 'torso',
      hp: 9999,
      maxHp: 9999,
      intact: true,
      armored: kind === 'brute',
      mesh: chestMesh,
      boneStart: torsoStart,
      boneEnd: torsoEnd,
      hitRadius: (kind === 'brute' ? 0.36 : 0.24) * scale
    });

    // Brute Rear Weakspot Spine Core
    if (kind === 'brute') {
      this.weakMat = new THREE.MeshStandardMaterial({
        color: 0xff6611,
        emissive: 0xff4400,
        emissiveIntensity: 2.3,
        roughness: 0.28
      });
      const backCoreMesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 9, 9), this.weakMat);
      backCoreMesh.position.set(0, 0.34, -0.25);
      this.torsoGroup.add(backCoreMesh);

      const coreStart = new THREE.Object3D();
      coreStart.position.set(0, 0.22, -0.26);
      const coreEnd = new THREE.Object3D();
      coreEnd.position.set(0, 0.45, -0.26);
      this.torsoGroup.add(coreStart, coreEnd);

      this.limbs.set('backCore', {
        id: 'backCore',
        hp: 160,
        maxHp: 160,
        intact: true,
        mesh: backCoreMesh,
        boneStart: coreStart,
        boneEnd: coreEnd,
        hitRadius: 0.35
      });
    }

    // Spitter Volatile Acid Sac Cluster
    if (kind === 'spitter') {
      this.weakMat = new THREE.MeshStandardMaterial({
        color: 0xaaff22,
        emissive: 0x77dd00,
        emissiveIntensity: 2.2,
        roughness: 0.22
      });
      const sacGroup = new THREE.Group();
      const mainSac = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), this.weakMat);
      mainSac.position.set(-0.24, 0.57, 0.08);
      const subSac = new THREE.Mesh(new THREE.SphereGeometry(0.12, 7, 7), this.weakMat);
      subSac.position.set(-0.12, 0.66, -0.02);
      sacGroup.add(mainSac, subSac);
      this.torsoGroup.add(sacGroup);

      const sacStart = new THREE.Object3D();
      sacStart.position.set(-0.24, 0.48, 0.08);
      const sacEnd = new THREE.Object3D();
      sacEnd.position.set(-0.24, 0.67, 0.08);
      this.torsoGroup.add(sacStart, sacEnd);

      this.limbs.set('sac', {
        id: 'sac',
        hp: 40,
        maxHp: 40,
        intact: true,
        mesh: sacGroup,
        boneStart: sacStart,
        boneEnd: sacEnd,
        hitRadius: 0.25
      });
    }

    // HEAD & DISTORTED JAW
    this.headGroup.position.set(0, 0.62, 0.08);
    const skull = new THREE.Mesh(
      new THREE.BoxGeometry(0.23, 0.24, 0.25),
      kind === 'brute' ? armorMat : fleshMat
    );
    skull.position.set(0, 0.14, 0);
    const craniumPlate = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.08, 0.22), boneMat);
    craniumPlate.position.set(0, 0.26, -0.01);
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.19), boneMat);
    jaw.position.set(0, 0.01, 0.07);
    jaw.rotation.x = 0.28; // Unhinged gaping jaw

    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.032, 0.03), this.eyeMat);
    eyeL.position.set(-0.06, 0.17, 0.125);
    const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.032, 0.03), this.eyeMat);
    eyeR.position.set(0.06, 0.17, 0.125);

    const headPartGroup = new THREE.Group();
    headPartGroup.add(skull, craniumPlate, jaw, eyeL, eyeR);
    this.headGroup.add(headPartGroup);

    const neckStump = this.createGoreStump(stumpMat, boneMat, 0.075, 0.12, true);
    neckStump.visible = false;
    this.headGroup.add(neckStump);

    const hStart = new THREE.Object3D();
    hStart.position.set(0, 0.04, 0);
    const hEnd = new THREE.Object3D();
    hEnd.position.set(0, 0.26, 0.02);
    this.headGroup.add(hStart, hEnd);

    this.limbs.set('head', {
      id: 'head',
      hp: kind === 'brute' ? 999 : 46,
      maxHp: 46,
      intact: true,
      armored: kind === 'brute',
      mesh: headPartGroup,
      stumpMesh: neckStump,
      boneStart: hStart,
      boneEnd: hEnd,
      hitRadius: 0.22 * scale
    });
    this.torsoGroup.add(this.headGroup);

    // ARTICULATED ARMS WITH ELONGATED BONE SCYTHES
    const buildArm = (side: 'left' | 'right'): LimbState => {
      const sign = side === 'left' ? -1 : 1;
      const group = side === 'left' ? this.armLGroup : this.armRGroup;
      const elbow = side === 'left' ? this.elbowLGroup : this.elbowRGroup;
      group.position.set(sign * (kind === 'brute' ? 0.44 : 0.3), 0.5, 0);

      const armMeshGroup = new THREE.Group();
      const shoulderBulb = new THREE.Mesh(
        new THREE.SphereGeometry(kind === 'brute' ? 0.14 : 0.085, 7, 7),
        kind === 'brute' ? armorMat : fleshMat
      );
      const upper = new THREE.Mesh(
        new THREE.CylinderGeometry(kind === 'brute' ? 0.105 : 0.068, kind === 'brute' ? 0.095 : 0.058, 0.36, 7),
        fleshMat
      );
      upper.position.set(0, -0.18, 0);

      elbow.position.set(0, -0.36, 0);
      const elbowBone = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 6), boneMat);

      const fore = new THREE.Mesh(
        new THREE.CylinderGeometry(kind === 'brute' ? 0.095 : 0.06, kind === 'brute' ? 0.085 : 0.05, 0.34, 7),
        kind === 'brute' ? armorMat : fleshMat
      );
      fore.position.set(0, -0.17, 0.03);
      fore.rotation.x = -0.2;

      // Brute Armored Shield Plate on forearm
      if (kind === 'brute') {
        const shield = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.36, 0.12), armorMat);
        shield.position.set(0, -0.18, 0.12);
        elbow.add(shield);
      }

      // Necromorph Elongated Bone Scythe Blade + Serrated Spine!
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.54, 0.12), boneMat);
      blade.position.set(0, -0.5, 0.16);
      blade.rotation.x = -0.45;
      const bladeTip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 5), boneMat);
      bladeTip.position.set(0, -0.78, 0.29);
      bladeTip.rotation.x = Math.PI - 0.45;

      const aEnd = new THREE.Object3D();
      aEnd.position.set(0, -0.76, 0.26);

      elbow.add(elbowBone, fore, blade, bladeTip, aEnd);
      armMeshGroup.add(shoulderBulb, upper, elbow);

      const stump = this.createGoreStump(stumpMat, boneMat, 0.068, 0.14, false);
      stump.visible = false;

      group.add(armMeshGroup, stump);
      this.torsoGroup.add(group);

      const aStart = new THREE.Object3D();
      aStart.position.set(0, -0.04, 0);
      group.add(aStart);

      const armHp = kind === 'brute' ? 115 : kind === 'twitcher' ? 42 : 48;
      return {
        id: side === 'left' ? 'armL' : 'armR',
        hp: armHp,
        maxHp: armHp,
        intact: true,
        mesh: armMeshGroup,
        stumpMesh: stump,
        boneStart: aStart,
        boneEnd: aEnd,
        hitRadius: 0.21 * scale
      };
    };

    this.limbs.set('armL', buildArm('left'));
    this.limbs.set('armR', buildArm('right'));

    // ARTICULATED LEGS WITH KNEES & CLAWED FEET
    const buildLeg = (side: 'left' | 'right'): LimbState => {
      const sign = side === 'left' ? -1 : 1;
      const group = side === 'left' ? this.legLGroup : this.legRGroup;
      const knee = side === 'left' ? this.kneeLGroup : this.kneeRGroup;
      group.position.set(sign * (kind === 'brute' ? 0.21 : 0.15), 0.94, 0);

      const legMeshGroup = new THREE.Group();
      const thigh = new THREE.Mesh(
        new THREE.CylinderGeometry(kind === 'brute' ? 0.13 : 0.088, kind === 'brute' ? 0.11 : 0.072, 0.46, 7),
        fleshMat
      );
      thigh.position.set(0, -0.23, 0);

      knee.position.set(0, -0.46, 0);
      const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), boneMat);
      const shin = new THREE.Mesh(
        new THREE.CylinderGeometry(kind === 'brute' ? 0.105 : 0.07, kind === 'brute' ? 0.085 : 0.055, 0.44, 7),
        boneMat
      );
      shin.position.set(0, -0.22, -0.02);

      const foot = new THREE.Mesh(
        new THREE.BoxGeometry(kind === 'brute' ? 0.18 : 0.12, 0.08, 0.24),
        boneMat
      );
      foot.position.set(0, -0.44, 0.04);

      const lEnd = new THREE.Object3D();
      lEnd.position.set(0, -0.46, 0);

      knee.add(kneeCap, shin, foot, lEnd);
      legMeshGroup.add(thigh, knee);

      const stump = this.createGoreStump(stumpMat, boneMat, 0.075, 0.15, false);
      stump.visible = false;

      group.add(legMeshGroup, stump);
      this.bodyGroup.add(group);

      const lStart = new THREE.Object3D();
      lStart.position.set(0, -0.06, 0);
      group.add(lStart);

      const legHp = kind === 'brute' ? 120 : kind === 'twitcher' ? 40 : 45;
      return {
        id: side === 'left' ? 'legL' : 'legR',
        hp: legHp,
        maxHp: legHp,
        intact: true,
        mesh: legMeshGroup,
        stumpMesh: stump,
        boneStart: lStart,
        boneEnd: lEnd,
        hitRadius: 0.21 * scale
      };
    };

    this.limbs.set('legL', buildLeg('left'));
    this.limbs.set('legR', buildLeg('right'));
  }

  private createGoreStump(
    stumpMat: THREE.Material,
    boneMat: THREE.Material,
    radius: number,
    height: number,
    upward: boolean
  ): THREE.Group {
    const g = new THREE.Group();
    const dir = upward ? 1 : -1;
    const gore = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.25, height * 0.75, 6), stumpMat);
    gore.position.y = dir * height * 0.35;
    const boneShard = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.55, height * 0.85, 5), boneMat);
    boneShard.position.y = dir * height * 0.75;
    if (!upward) boneShard.rotation.x = Math.PI;
    g.add(gore, boneShard);
    return g;
  }

  public shouldRecalcPath(dt: number): boolean {
    this.pathRecalcTimer -= dt;
    if (this.pathRecalcTimer <= 0) {
      this.pathRecalcTimer = 0.22 + Math.random() * 0.12;
      return true;
    }
    return false;
  }

  public severLimb(id: LimbId): boolean {
    const limb = this.limbs.get(id);
    if (!limb || !limb.intact) return false;
    limb.intact = false;
    limb.hp = 0;
    limb.mesh.visible = false;
    if (limb.stumpMesh) limb.stumpMesh.visible = true;

    if (id === 'legL' || id === 'legR') {
      this.crawling = true;
    }
    if (id === 'head') {
      this.berserk = true;
    }
    return true;
  }

  public countSeveredMajorLimbs(): number {
    let count = 0;
    for (const id of ['head', 'armL', 'armR', 'legL', 'legR'] as LimbId[]) {
      const l = this.limbs.get(id);
      if (l && !l.intact) count++;
    }
    return count;
  }

  public checkLethalDismemberment(): boolean {
    const armL = this.limbs.get('armL')?.intact ?? true;
    const armR = this.limbs.get('armR')?.intact ?? true;
    const legL = this.limbs.get('legL')?.intact ?? true;
    const legR = this.limbs.get('legR')?.intact ?? true;

    if (!armL && !armR) return true;
    if (!legL && !legR && (!armL || !armR)) return true;
    if (this.countSeveredMajorLimbs() >= 3) return true;
    return false;
  }

  public hasAttackArm(): boolean {
    return (this.limbs.get('armL')?.intact ?? false) || (this.limbs.get('armR')?.intact ?? false);
  }

  public updateVisuals(dt: number, timeSec: number): void {
    const timeFactor = this.stasisTimer > 0 ? 0.18 : 1;
    const effDt = dt * timeFactor;

    const inStasis = this.stasisTimer > 0;
    const exposed = this.exposedTimer > 0;
    for (const m of this.statusMaterials) {
      if (inStasis) {
        m.emissive.setHex(0x0088ff);
        m.emissiveIntensity = 0.78 + Math.sin(timeSec * 8) * 0.25;
      } else if (exposed) {
        m.emissive.setHex(0xaa5500);
        m.emissiveIntensity = 0.48 + Math.sin(timeSec * 20) * 0.25;
      } else {
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
      }
    }

    if (this.attackState === 'windup') {
      this.eyeMat.emissive.setHex(0xff0022);
      this.eyeMat.emissiveIntensity = 3.6 + Math.sin(timeSec * 30) * 1.2;
      this.telegraphFlash = true;
    } else {
      this.eyeMat.emissive.setHex(this.kind === 'spitter' ? 0x88dd00 : 0xff2200);
      this.eyeMat.emissiveIntensity = inStasis ? 0.5 : 1.7;
      this.telegraphFlash = false;
    }

    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;

    // Articulated crumple collapse on death
    if (!this.alive) {
      this.deathTimer += dt;
      const p = Math.min(1, this.deathTimer * 4.5);
      this.bodyGroup.rotation.x = THREE.MathUtils.lerp(this.bodyGroup.rotation.x, -Math.PI / 2.04, p);
      this.bodyGroup.position.y = THREE.MathUtils.lerp(this.bodyGroup.position.y, 0.22, p);
      this.kneeLGroup.rotation.x = THREE.MathUtils.lerp(this.kneeLGroup.rotation.x, 0.7, p);
      this.kneeRGroup.rotation.x = THREE.MathUtils.lerp(this.kneeRGroup.rotation.x, 0.5, p);
      return;
    }

    const moveMag = this.vel.length();
    const animSpeed = this.crawling ? 8.5 : this.kind === 'twitcher' ? 15.5 : 9.2;
    if (moveMag > 0.2) {
      this.animPhase += effDt * animSpeed;
    }

    // Crawling desperation drag when legged
    if (this.crawling) {
      this.bodyGroup.position.y = THREE.MathUtils.lerp(this.bodyGroup.position.y, -0.58, dt * 10);
      this.bodyGroup.rotation.x = THREE.MathUtils.lerp(this.bodyGroup.rotation.x, 1.22, dt * 10);
      this.torsoGroup.rotation.z = Math.sin(this.animPhase) * 0.18;
      this.armLGroup.rotation.x = -2.2 + Math.sin(this.animPhase) * 0.55;
      this.armRGroup.rotation.x = -2.2 - Math.sin(this.animPhase) * 0.55;
      this.elbowLGroup.rotation.x = -0.35;
      this.elbowRGroup.rotation.x = -0.35;
      this.legLGroup.rotation.x = -0.25;
      this.legRGroup.rotation.x = -0.25;
      this.kneeLGroup.rotation.x = 0.2;
      this.kneeRGroup.rotation.x = 0.2;
      return;
    }

    // Standing / Stalking / Twitching gait
    this.bodyGroup.position.y = THREE.MathUtils.lerp(this.bodyGroup.position.y, 0, dt * 10);
    const leanFwd = this.kind === 'twitcher' ? 0.28 : this.kind === 'brute' ? 0.2 : 0.16;
    this.bodyGroup.rotation.x = THREE.MathUtils.lerp(this.bodyGroup.rotation.x, leanFwd, dt * 8);

    if (this.kind === 'twitcher' && !inStasis) {
      this.headGroup.rotation.z = Math.sin(timeSec * 36) * 0.38;
      this.headGroup.rotation.y = Math.cos(timeSec * 29) * 0.32;
    } else if (this.berserk) {
      this.torsoGroup.rotation.z = Math.sin(timeSec * 15) * 0.22;
    } else {
      this.headGroup.rotation.set(0, 0, Math.sin(this.animPhase * 0.5) * 0.08);
      this.torsoGroup.rotation.z = Math.sin(this.animPhase * 0.5) * 0.07;
    }

    const legAmp = moveMag > 0.2 ? 0.62 : 0;
    const lPhase = Math.sin(this.animPhase);
    this.legLGroup.rotation.x = lPhase * legAmp - 0.15;
    this.legRGroup.rotation.x = -lPhase * legAmp - 0.15;
    // Monster knees flex backward (+X for +Z facing rig)
    this.kneeLGroup.rotation.x = 0.28 + Math.max(0, -lPhase) * 0.55;
    this.kneeRGroup.rotation.x = 0.28 + Math.max(0, lPhase) * 0.55;

    if (this.stunTimer > 0 || this.exposedTimer > 0) {
      // Wide-open staggered counter posture
      this.torsoGroup.rotation.x = -0.26;
      this.torsoGroup.rotation.y = 0;
      this.armLGroup.rotation.set(-0.2, 0, -0.78);
      this.armRGroup.rotation.set(-0.2, 0, 0.78);
      this.elbowLGroup.rotation.x = -0.3;
      this.elbowRGroup.rotation.x = -0.3;
    } else if (this.attackState === 'windup') {
      const side = this.activeSwingSide;
      if (side === 'right') {
        this.torsoGroup.rotation.y = -0.48;
        this.armRGroup.rotation.set(-2.35, 0, 0.45);
        this.elbowRGroup.rotation.x = -0.45;
        this.armLGroup.rotation.set(-0.4, 0, -0.2);
        this.elbowLGroup.rotation.x = -0.5;
      } else {
        this.torsoGroup.rotation.y = 0.48;
        this.armLGroup.rotation.set(-2.35, 0, -0.45);
        this.elbowLGroup.rotation.x = -0.45;
        this.armRGroup.rotation.set(-0.4, 0, 0.2);
        this.elbowRGroup.rotation.x = -0.5;
      }
      this.torsoGroup.rotation.x = -0.18;
    } else if (this.attackState === 'strike') {
      const side = this.activeSwingSide;
      if (side === 'right') {
        this.torsoGroup.rotation.y = 0.58;
        this.armRGroup.rotation.set(-0.25, 0.5, -0.42);
        this.elbowRGroup.rotation.x = -0.1;
      } else {
        this.torsoGroup.rotation.y = -0.58;
        this.armLGroup.rotation.set(-0.25, -0.5, 0.42);
        this.elbowLGroup.rotation.x = -0.1;
      }
      this.torsoGroup.rotation.x = 0.36;
    } else if (this.attackState === 'recover') {
      this.torsoGroup.rotation.x = 0.28;
      this.torsoGroup.rotation.y = 0;
      this.armLGroup.rotation.set(-0.3, 0, -0.35);
      this.armRGroup.rotation.set(-0.3, 0, 0.35);
      this.elbowLGroup.rotation.x = -0.4;
      this.elbowRGroup.rotation.x = -0.4;
    } else {
      this.torsoGroup.rotation.x = 0.12;
      this.torsoGroup.rotation.y = Math.sin(this.animPhase) * 0.09;
      this.armLGroup.rotation.set(-0.78 + Math.cos(this.animPhase) * 0.28, 0, -0.18);
      this.armRGroup.rotation.set(-0.78 - Math.cos(this.animPhase) * 0.28, 0, 0.18);
      this.elbowLGroup.rotation.x = -0.62;
      this.elbowRGroup.rotation.x = -0.62;
    }
  }
}