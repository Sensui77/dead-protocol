import * as THREE from 'three';
import { CutterOrientation } from './types';

export interface PBRTexturePair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

let cachedFloor: PBRTexturePair | null = null;
let cachedWall: PBRTexturePair | null = null;
let cachedSuitArmor: PBRTexturePair | null = null;
let cachedSuitUndersuit: PBRTexturePair | null = null;
let cachedBone: PBRTexturePair | null = null;
const cachedFlesh = new Map<string, PBRTexturePair>();

export function createFloorGrateTextures(): PBRTexturePair {
  if (cachedFloor) return cachedFloor;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 256;
  b.height = 256;
  const btx = b.getContext('2d')!;

  ctx.fillStyle = '#181b20';
  ctx.fillRect(0, 0, 256, 256);

  btx.fillStyle = '#909090';
  btx.fillRect(0, 0, 256, 256);

  // Heavy deck grate bars
  ctx.strokeStyle = '#2b313a';
  ctx.lineWidth = 5;
  btx.strokeStyle = '#e5e5e5';
  btx.lineWidth = 5;

  for (let i = 0; i <= 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();

    btx.beginPath();
    btx.moveTo(i, 0);
    btx.lineTo(i, 256);
    btx.stroke();

    btx.beginPath();
    btx.moveTo(0, i);
    btx.lineTo(256, i);
    btx.stroke();
  }

  // Recessed drainage slots + cross mesh
  ctx.fillStyle = '#0c0e11';
  btx.fillStyle = '#181818';
  for (let x = 6; x < 256; x += 32) {
    for (let y = 6; y < 256; y += 32) {
      ctx.fillRect(x, y, 20, 20);
      btx.fillRect(x, y, 20, 20);

      // Diagonal grate cross-wire
      ctx.fillStyle = '#232830';
      ctx.fillRect(x + 8, y, 4, 20);
      btx.fillStyle = '#888888';
      btx.fillRect(x + 8, y, 4, 20);

      ctx.fillStyle = '#0c0e11';
      btx.fillStyle = '#181818';
    }
  }

  // Rivets at corners
  ctx.fillStyle = '#404854';
  btx.fillStyle = '#ffffff';
  for (let x = 0; x < 256; x += 64) {
    for (let y = 0; y < 256; y += 64) {
      ctx.fillRect(x + 2, y + 2, 3, 3);
      btx.fillRect(x + 2, y + 2, 3, 3);
    }
  }

  // Subtle industrial grime
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  for (let i = 0; i < 65; i++) {
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 4 + Math.random() * 12, 4 + Math.random() * 12);
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(22, 22);

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(22, 22);

  cachedFloor = { map, bumpMap };
  return cachedFloor;
}

export function createFloorGrateTexture(): THREE.CanvasTexture {
  return createFloorGrateTextures().map;
}

export function createWallPanelTextures(): PBRTexturePair {
  if (cachedWall) return cachedWall;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 256;
  b.height = 256;
  const btx = b.getContext('2d')!;

  ctx.fillStyle = '#1c2026';
  ctx.fillRect(0, 0, 256, 256);

  btx.fillStyle = '#606060';
  btx.fillRect(0, 0, 256, 256);

  // Raised ribbed bulkhead panels
  ctx.fillStyle = '#262c34';
  ctx.fillRect(10, 14, 108, 206);
  ctx.fillRect(138, 14, 108, 206);

  btx.fillStyle = '#c8c8c8';
  btx.fillRect(10, 14, 108, 206);
  btx.fillRect(138, 14, 108, 206);

  // Inner recessed vent louvers
  ctx.fillStyle = '#181c22';
  btx.fillStyle = '#383838';
  for (let y = 38; y < 180; y += 22) {
    ctx.fillRect(24, y, 80, 8);
    ctx.fillRect(152, y, 80, 8);
    btx.fillRect(24, y, 80, 8);
    btx.fillRect(152, y, 80, 8);
  }

  ctx.strokeStyle = '#0f1216';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 14, 108, 206);
  ctx.strokeRect(138, 14, 108, 206);

  btx.strokeStyle = '#1a1a1a';
  btx.lineWidth = 4;
  btx.strokeRect(10, 14, 108, 206);
  btx.strokeRect(138, 14, 108, 206);

  // Corner bolts
  ctx.fillStyle = '#4e5864';
  btx.fillStyle = '#ffffff';
  for (const px of [16, 108, 144, 236]) {
    for (const py of [20, 210]) {
      ctx.fillRect(px, py, 4, 4);
      btx.fillRect(px, py, 4, 4);
    }
  }

  // Hazard stripe along base
  ctx.fillStyle = '#38290e';
  ctx.fillRect(0, 228, 256, 28);
  ctx.fillStyle = '#a06c14';
  for (let x = -32; x < 280; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 256);
    ctx.lineTo(x + 14, 256);
    ctx.lineTo(x + 28, 228);
    ctx.lineTo(x + 14, 228);
    ctx.closePath();
    ctx.fill();
  }
  btx.fillStyle = '#999999';
  btx.fillRect(0, 228, 256, 28);

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  cachedWall = { map, bumpMap };
  return cachedWall;
}

export function createWallPanelTexture(): THREE.CanvasTexture {
  return createWallPanelTextures().map;
}

export function createSuitArmorTextures(): PBRTexturePair {
  if (cachedSuitArmor) return cachedSuitArmor;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 256;
  b.height = 256;
  const btx = b.getContext('2d')!;

  ctx.fillStyle = '#3a424c';
  ctx.fillRect(0, 0, 256, 256);
  btx.fillStyle = '#a0a0a0';
  btx.fillRect(0, 0, 256, 256);

  // Armor bevel plates
  ctx.strokeStyle = '#181c22';
  ctx.lineWidth = 4;
  btx.strokeStyle = '#202020';
  btx.lineWidth = 4;
  for (let y = 16; y < 256; y += 64) {
    ctx.strokeRect(8, y, 240, 48);
    btx.strokeRect(8, y, 240, 48);
  }

  // Scratches & edge wear
  ctx.strokeStyle = 'rgba(190, 210, 230, 0.28)';
  ctx.lineWidth = 1.5;
  btx.strokeStyle = '#606060';
  btx.lineWidth = 1.5;
  for (let i = 0; i < 45; i++) {
    const sx = Math.random() * 240;
    const sy = Math.random() * 240;
    const dx = (Math.random() - 0.5) * 26;
    const dy = (Math.random() - 0.5) * 14;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + dx, sy + dy);
    ctx.stroke();

    btx.beginPath();
    btx.moveTo(sx, sy);
    btx.lineTo(sx + dx, sy + dy);
    btx.stroke();
  }

  // Titanium rivets
  ctx.fillStyle = '#7b8794';
  btx.fillStyle = '#ffffff';
  for (let y = 22; y < 256; y += 64) {
    for (const x of [16, 234]) {
      ctx.fillRect(x, y, 5, 5);
      btx.fillRect(x, y, 5, 5);
    }
  }

  const map = new THREE.CanvasTexture(c);
  const bumpMap = new THREE.CanvasTexture(b);
  cachedSuitArmor = { map, bumpMap };
  return cachedSuitArmor;
}

export function createSuitUndersuitTextures(): PBRTexturePair {
  if (cachedSuitUndersuit) return cachedSuitUndersuit;

  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 128;
  b.height = 128;
  const btx = b.getContext('2d')!;

  ctx.fillStyle = '#1b2027';
  ctx.fillRect(0, 0, 128, 128);
  btx.fillStyle = '#505050';
  btx.fillRect(0, 0, 128, 128);

  // Ribbed ballistic neoprene flex ridges
  for (let y = 0; y < 128; y += 12) {
    ctx.fillStyle = '#252b33';
    ctx.fillRect(0, y, 128, 6);
    btx.fillStyle = '#d0d0d0';
    btx.fillRect(0, y, 128, 6);
  }

  // Cross carbon weave
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  for (let x = 0; x < 128; x += 8) {
    ctx.fillRect(x, 0, 2, 128);
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);

  cachedSuitUndersuit = { map, bumpMap };
  return cachedSuitUndersuit;
}

export function createNecroFleshTextures(baseHex: string, veinHex: string): PBRTexturePair {
  const key = `${baseHex}|${veinHex}`;
  const hit = cachedFlesh.get(key);
  if (hit) return hit;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 256;
  b.height = 256;
  const btx = b.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  btx.fillStyle = '#707070';
  btx.fillRect(0, 0, 256, 256);

  // Striated wet muscle tissue fibers
  for (let i = 0; i < 80; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const len = 18 + Math.random() * 48;
    ctx.strokeStyle = i % 3 === 0 ? '#7a1212' : veinHex;
    ctx.lineWidth = 1.5 + Math.random() * 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + (Math.random() - 0.5) * 18, y + len * 0.5, x + (Math.random() - 0.5) * 14, y + len);
    ctx.stroke();

    btx.strokeStyle = i % 2 === 0 ? '#d8d8d8' : '#2c2c2c';
    btx.lineWidth = 2 + Math.random() * 2.5;
    btx.beginPath();
    btx.moveTo(x, y);
    btx.lineTo(x + (Math.random() - 0.5) * 10, y + len);
    btx.stroke();
  }

  // Dark coagulated gore blotches
  ctx.fillStyle = 'rgba(42, 4, 4, 0.45)';
  for (let i = 0; i < 16; i++) {
    ctx.beginPath();
    ctx.arc(Math.random() * 256, Math.random() * 256, 6 + Math.random() * 14, 0, Math.PI * 2);
    ctx.fill();
  }

  const pair: PBRTexturePair = {
    map: new THREE.CanvasTexture(c),
    bumpMap: new THREE.CanvasTexture(b)
  };
  cachedFlesh.set(key, pair);
  return pair;
}

export function createBoneTextures(): PBRTexturePair {
  if (cachedBone) return cachedBone;

  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = 128;
  b.height = 128;
  const btx = b.getContext('2d')!;

  ctx.fillStyle = '#a89780';
  ctx.fillRect(0, 0, 128, 128);
  btx.fillStyle = '#909090';
  btx.fillRect(0, 0, 128, 128);

  // Calcified bone grain + marrow cracks
  for (let i = 0; i < 42; i++) {
    const x = Math.random() * 128;
    const y = Math.random() * 128;
    ctx.strokeStyle = i % 4 === 0 ? '#5c1410' : '#7b6a55';
    ctx.lineWidth = 1 + Math.random() * 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 8, y + 18 + Math.random() * 34);
    ctx.stroke();

    btx.strokeStyle = '#404040';
    btx.lineWidth = 1.5;
    btx.beginPath();
    btx.moveTo(x, y);
    btx.lineTo(x, y + 20);
    btx.stroke();
  }

  cachedBone = {
    map: new THREE.CanvasTexture(c),
    bumpMap: new THREE.CanvasTexture(b)
  };
  return cachedBone;
}

export function createDiegeticWallSign(
  lines: string[],
  style: 'blood' | 'stencil' | 'caution' = 'stencil'
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#181c21';
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = style === 'caution' ? '#cc7a00' : style === 'blood' ? '#520c0c' : '#2e3b46';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 240);

  if (style === 'blood') {
    ctx.fillStyle = '#6e0b0b';
    for (let i = 0; i < 24; i++) {
      const bx = 30 + Math.random() * 450;
      const by = 40 + Math.random() * 170;
      ctx.beginPath();
      ctx.arc(bx, by, 4 + Math.random() * 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(bx - 2, by, 4, 15 + Math.random() * 45);
    }
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const startY = 128 - ((lines.length - 1) * 44) / 2;
  lines.forEach((line, idx) => {
    ctx.font = idx === 0 ? 'bold 38px monospace' : 'bold 26px monospace';
    if (style === 'blood') {
      ctx.fillStyle = '#c81919';
    } else if (style === 'caution') {
      ctx.fillStyle = idx === 0 ? '#ffaa22' : '#d6d6d6';
    } else {
      ctx.fillStyle = idx === 0 ? '#5ad2ff' : '#a9bac7';
    }
    ctx.fillText(line, 256, startY + idx * 46);
  });

  return new THREE.CanvasTexture(c);
}

export class CutterHoloDisplay {
  public canvas: HTMLCanvasElement;
  public ctx: CanvasRenderingContext2D;
  public texture: THREE.CanvasTexture;
  private lastKey = '';

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 192;
    this.canvas.height = 128;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.update(10, 20, 'horizontal', false, false);
  }

  public update(
    mag: number,
    reserve: number,
    orientation: CutterOrientation,
    reloading: boolean,
    counterReady: boolean
  ): void {
    const key = `${mag}|${reserve}|${orientation}|${reloading}|${counterReady}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, 192, 128);

    // Translucent holo frame + corner brackets
    ctx.fillStyle = counterReady ? 'rgba(255, 130, 10, 0.28)' : 'rgba(8, 38, 58, 0.36)';
    ctx.fillRect(6, 6, 180, 116);

    // Subtle horizontal scanlines
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    for (let y = 10; y < 118; y += 6) {
      ctx.fillRect(8, y, 176, 2);
    }

    const accent = reloading ? '#ffaa22' : counterReady ? '#ff8822' : '#33eeff';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, 180, 116);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (reloading) {
      ctx.fillStyle = '#ffbb33';
      ctx.font = 'bold 28px monospace';
      ctx.fillText('RELOAD', 96, 54);
    } else {
      ctx.fillStyle = mag === 0 ? '#ff3344' : mag <= 3 ? '#ffaa22' : '#55eeff';
      ctx.font = 'bold 54px monospace';
      ctx.fillText(String(mag).padStart(2, '0'), 66, 50);

      ctx.fillStyle = 'rgba(120,220,255,0.45)';
      ctx.fillRect(112, 20, 2, 56);

      ctx.fillStyle = '#99ddee';
      ctx.font = 'bold 26px monospace';
      ctx.fillText(String(reserve).padStart(2, '0'), 148, 50);
    }

    // Orientation emitter reticle bar at bottom
    ctx.fillStyle = accent;
    if (orientation === 'horizontal') {
      ctx.fillRect(34, 96, 124, 8);
      ctx.fillRect(28, 92, 6, 16);
      ctx.fillRect(158, 92, 6, 16);
    } else {
      ctx.fillRect(92, 82, 8, 34);
      ctx.fillRect(86, 78, 20, 5);
      ctx.fillRect(86, 115, 20, 5);
    }

    this.texture.needsUpdate = true;
  }
}