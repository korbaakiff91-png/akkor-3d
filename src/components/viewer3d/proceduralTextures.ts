import * as THREE from 'three';

function seededRandom(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export interface WoolTextureBundle {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  fuzzAlphaMap: THREE.CanvasTexture;
}

// Single shared GPU-cached neutral wool textures (tinted in GPU via material `color` — zero VRAM leaks!)
let sharedWoolBundle: WoolTextureBundle | null = null;

/**
 * Generates shared neutral curled sheep fleece PBR textures (albedo shading, bump, roughness, fuzz alpha)
 * ONCE in GPU memory. Color tinting happens on the GPU via `material.color`, preventing WebGL context loss
 * when users upload photos or change coat colors repeatedly.
 */
export function getWoolTextures(): WoolTextureBundle {
  if (sharedWoolBundle) return sharedWoolBundle;

  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  const fuzzCanvas = document.createElement('canvas');
  albedoCanvas.width = bumpCanvas.width = roughCanvas.width = fuzzCanvas.width = size;
  albedoCanvas.height = bumpCanvas.height = roughCanvas.height = fuzzCanvas.height = size;

  const aCtx = albedoCanvas.getContext('2d')!;
  const bCtx = bumpCanvas.getContext('2d')!;
  const rCtx = roughCanvas.getContext('2d')!;
  const fCtx = fuzzCanvas.getContext('2d')!;

  // Neutral grayscale-warm base (multiplied by material.color on GPU!)
  aCtx.fillStyle = '#c4c0b8';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#383838';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#ebebeb';
  rCtx.fillRect(0, 0, size, size);
  fCtx.fillStyle = '#000000';
  fCtx.fillRect(0, 0, size, size);

  const rand = seededRandom(4219);

  // Layer 1: High-definition organic wool tufts tiled seamlessly across edges
  for (let i = 0; i < 620; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const radius = 10 + rand() * 19;
    const shadeVal = Math.round(182 + rand() * 72);
    const bumpVal = Math.round(90 + rand() * 155);

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const cx = x + ox;
        const cy = y + oy;
        if (cx < -radius || cx > size + radius || cy < -radius || cy > size + radius) continue;

        const grad = aCtx.createRadialGradient(
          cx - radius * 0.2,
          cy - radius * 0.2,
          radius * 0.1,
          cx,
          cy,
          radius
        );
        grad.addColorStop(0, `rgb(${shadeVal},${shadeVal},${Math.max(0, shadeVal - 4)})`);
        grad.addColorStop(1, 'rgba(170,166,158,0)');
        aCtx.fillStyle = grad;
        aCtx.beginPath();
        aCtx.arc(cx, cy, radius, 0, Math.PI * 2);
        aCtx.fill();

        const bGrad = bCtx.createRadialGradient(cx, cy, 1, cx, cy, radius);
        bGrad.addColorStop(0, `rgb(${bumpVal},${bumpVal},${bumpVal})`);
        bGrad.addColorStop(1, 'rgba(40,40,40,0)');
        bCtx.fillStyle = bGrad;
        bCtx.beginPath();
        bCtx.arc(cx, cy, radius, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  // Layer 2: Crisp fine curled wool locks & micro-ridge contrast
  for (let i = 0; i < 1650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 3.5 + rand() * 7.5;
    const startA = rand() * Math.PI * 2;
    const spanA = Math.PI * (0.8 + rand() * 0.9);
    const isBright = rand() > 0.35;

    aCtx.strokeStyle = isBright ? 'rgba(255,255,252,0.65)' : 'rgba(182,178,168,0.52)';
    aCtx.lineWidth = 1.6 + rand() * 1.8;
    aCtx.beginPath();
    aCtx.arc(x, y, r, startA, startA + spanA);
    aCtx.stroke();

    bCtx.strokeStyle = isBright ? 'rgba(245,245,245,0.62)' : 'rgba(180,180,180,0.45)';
    bCtx.lineWidth = 1.4 + rand() * 1.3;
    bCtx.beginPath();
    bCtx.arc(x, y, r, startA, startA + spanA);
    bCtx.stroke();

    rCtx.strokeStyle = isBright ? 'rgba(210,210,210,0.4)' : 'rgba(245,245,245,0.45)';
    rCtx.lineWidth = 1.5;
    rCtx.beginPath();
    rCtx.arc(x, y, r, startA, startA + spanA);
    rCtx.stroke();

    if (i % 2 === 0) {
      fCtx.strokeStyle = isBright ? 'rgba(255,255,255,0.72)' : 'rgba(180,180,180,0.42)';
      fCtx.lineWidth = 1.5 + rand() * 1.5;
      fCtx.beginPath();
      fCtx.arc(x, y, r * 0.9, startA, startA + spanA * 0.85);
      fCtx.stroke();
    }
  }

  const configure = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3.2, 3.2);
    tex.anisotropy = 8;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  sharedWoolBundle = {
    map: configure(albedoCanvas, true),
    bumpMap: configure(bumpCanvas, false),
    roughnessMap: configure(roughCanvas, false),
    fuzzAlphaMap: configure(fuzzCanvas, false),
  };
  return sharedWoolBundle;
}

let cachedHornTex: { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } | null = null;

/**
 * Generates ridged keratin growth-ring textures for realistic ram horns.
 */
export function getHornTextures() {
  if (cachedHornTex) return cachedHornTex;
  const w = 256;
  const h = 128;
  const aCanvas = document.createElement('canvas');
  const bCanvas = document.createElement('canvas');
  aCanvas.width = bCanvas.width = w;
  aCanvas.height = bCanvas.height = h;
  const aCtx = aCanvas.getContext('2d')!;
  const bCtx = bCanvas.getContext('2d')!;

  const grad = aCtx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, '#8d7557');
  grad.addColorStop(0.55, '#bfa57d');
  grad.addColorStop(0.9, '#cbb590');
  grad.addColorStop(1, '#5d4a35');
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, w, h);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  for (let x = 0; x < w; x += 6) {
    aCtx.fillStyle = 'rgba(55, 40, 24, 0.32)';
    aCtx.fillRect(x, 0, 2, h);
    aCtx.fillStyle = 'rgba(245, 232, 206, 0.22)';
    aCtx.fillRect(x + 2, 0, 2, h);

    bCtx.fillStyle = '#303030';
    bCtx.fillRect(x, 0, 2, h);
    bCtx.fillStyle = '#e8e8e8';
    bCtx.fillRect(x + 2, 0, 2.5, h);
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;

  cachedHornTex = { map, bumpMap };
  return cachedHornTex;
}

let sharedFaceSkinTex: { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } | null = null;

/**
 * Generates shared neutral short-haired coat texture for face, ears, and lower legs.
 * Tinted via GPU `material.color` so changing colors allocates ZERO extra GPU memory.
 */
export function getFaceSkinTextures() {
  if (sharedFaceSkinTex) return sharedFaceSkinTex;

  const size = 512;
  const aCanvas = document.createElement('canvas');
  const bCanvas = document.createElement('canvas');
  aCanvas.width = bCanvas.width = size;
  aCanvas.height = bCanvas.height = size;

  const aCtx = aCanvas.getContext('2d')!;
  const bCtx = bCanvas.getContext('2d')!;

  aCtx.fillStyle = '#ececec';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const rand = seededRandom(8842);
  for (let i = 0; i < 3200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 5 + rand() * 9;
    aCtx.strokeStyle = rand() > 0.5 ? 'rgba(255,255,255,0.42)' : 'rgba(165,165,165,0.42)';
    aCtx.lineWidth = 1.2;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + (rand() - 0.5) * 2.2, y + len);
    aCtx.stroke();

    bCtx.strokeStyle = rand() > 0.5 ? 'rgba(225,225,225,0.48)' : 'rgba(50,50,50,0.48)';
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x, y + len);
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.4, 2.4);
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2.4, 2.4);
  bumpMap.anisotropy = 8;

  sharedFaceSkinTex = { map, bumpMap };
  return sharedFaceSkinTex;
}

const earTagCache = new Map<string, THREE.CanvasTexture>();

/**
 * Draws a crisp official Turkish yellow Ministry Ear Tag texture with the sheep's actual tag code.
 */
export function getEarTagTexture(earTag: string): THREE.CanvasTexture {
  const cached = earTagCache.get(earTag);
  if (cached) return cached;

  // Keep cache bounded so VRAM never grows unboundedly
  if (earTagCache.size > 20) {
    const firstKey = earTagCache.keys().next().value;
    if (firstKey) {
      earTagCache.get(firstKey)?.dispose();
      earTagCache.delete(firstKey);
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(2, 2);

  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = '#ca8a04';
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, 120, 120);

  ctx.fillStyle = '#713f12';
  ctx.beginPath();
  ctx.arc(64, 19, 6, 0, Math.PI * 2);
  ctx.fill();

  const cleaned = earTag.trim().toUpperCase();
  const parts = cleaned.split('-');
  const prefix = parts.length >= 2 ? `${parts[0]}-${parts[1]}` : 'TR';
  const serial = parts.length >= 3 ? parts.slice(2).join('') : cleaned.slice(-6);

  ctx.fillStyle = '#1c1917';
  ctx.font = 'bold 18px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(prefix, 64, 54);

  ctx.font = 'bold 26px monospace';
  ctx.fillText(serial.slice(-6), 64, 92);

  ctx.font = 'bold 11px sans-serif';
  ctx.fillStyle = '#422006';
  ctx.fillText('AKKOR', 64, 113);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  earTagCache.set(earTag, tex);
  return tex;
}

/**
 * Builds a realistic tapering curved spiral horn BufferGeometry (thick grooved base -> sleek rounded tip).
 */
export function createTaperedHornGeometry(side: 1 | -1): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector3(0.065 * side, 0.055, -0.015),
    new THREE.Vector3(0.16 * side, 0.13, -0.05),
    new THREE.Vector3(0.26 * side, 0.11, -0.13),
    new THREE.Vector3(0.32 * side, 0.0, -0.15),
    new THREE.Vector3(0.30 * side, -0.12, -0.05),
    new THREE.Vector3(0.26 * side, -0.15, 0.06),
    new THREE.Vector3(0.32 * side, -0.10, 0.15),
  ];

  const curve = new THREE.CatmullRomCurve3(pts);
  const tubularSegments = 40;
  const radialSegments = 12;
  const frames = curve.computeFrenetFrames(tubularSegments, false);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const center = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];

    const ridge = 1 + Math.sin(t * Math.PI * 36) * 0.045 * (1 - t * 0.6);
    const radius = (0.052 * Math.pow(1 - t, 0.72) + 0.008) * ridge;

    for (let j = 0; j <= radialSegments; j++) {
      const v = (j / radialSegments) * Math.PI * 2;
      const sin = Math.sin(v);
      const cos = -Math.cos(v);

      const rx = radius * 1.12;
      const ry = radius * 0.88;

      const nx = cos * N.x + sin * B.x;
      const ny = cos * N.y + sin * B.y;
      const nz = cos * N.z + sin * B.z;

      positions.push(
        center.x + rx * cos * N.x + ry * sin * B.x,
        center.y + rx * cos * N.y + ry * sin * B.y,
        center.z + rx * cos * N.z + ry * sin * B.z
      );

      const nVec = new THREE.Vector3(nx, ny, nz).normalize();
      normals.push(nVec.x, nVec.y, nVec.z);
      uvs.push(t * 2, j / radialSegments);
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * (radialSegments + 1) + j;
      const b = (i + 1) * (radialSegments + 1) + j;
      const c = (i + 1) * (radialSegments + 1) + (j + 1);
      const d = i * (radialSegments + 1) + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

let cachedIrisTex: THREE.CanvasTexture | null = null;

/**
 * Generates a high-detail radial-striated golden-amber ovine iris texture with dark limbal ring,
 * authentic horizontal rectangular sheep pupil, and crisp wet corneal catchlights (for circular iris lens).
 */
export function getSheepIrisTexture(): THREE.CanvasTexture {
  if (cachedIrisTex) return cachedIrisTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  // Transparent outside iris circle
  ctx.clearRect(0, 0, size, size);

  const irisR = 122;
  const irisGrad = ctx.createRadialGradient(cx, cy, 24, cx, cy, irisR);
  irisGrad.addColorStop(0, '#b98944');
  irisGrad.addColorStop(0.42, '#8b5c24');
  irisGrad.addColorStop(0.75, '#583712');
  irisGrad.addColorStop(0.91, '#2b1a09');
  irisGrad.addColorStop(1, '#120b05');

  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fill();

  // Detailed radial warm hazel-amber iris stroma fibers
  const rand = seededRandom(519);
  for (let i = 0; i < 220; i++) {
    const a = (i / 220) * Math.PI * 2;
    const r0 = 32 + rand() * 16;
    const r1 = 96 + rand() * 20;
    ctx.strokeStyle = rand() > 0.45 ? 'rgba(220, 178, 108, 0.34)' : 'rgba(42, 22, 6, 0.42)';
    ctx.lineWidth = 1.4 + rand() * 1.1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Subtle upper eyelid ambient shadow across top of iris
  const shadowGrad = ctx.createLinearGradient(0, cy - irisR, 0, cy);
  shadowGrad.addColorStop(0, 'rgba(12, 8, 5, 0.55)');
  shadowGrad.addColorStop(0.45, 'rgba(12, 8, 5, 0.14)');
  shadowGrad.addColorStop(1, 'rgba(12, 8, 5, 0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fill();

  // Authentic horizontal rounded-rectangle sheep pupil
  ctx.fillStyle = '#050507';
  ctx.beginPath();
  ctx.roundRect(cx - 64, cy - 24, 128, 48, 22);
  ctx.fill();

  // Soft bluish pupil depth sheen
  ctx.fillStyle = 'rgba(140, 175, 210, 0.16)';
  ctx.beginPath();
  ctx.roundRect(cx - 46, cy - 14, 92, 16, 8);
  ctx.fill();

  // Primary & secondary wet corneal specular catchlights
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.beginPath();
  ctx.ellipse(cx - 38, cy - 38, 19, 13, -0.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.beginPath();
  ctx.arc(cx + 36, cy + 32, 7, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedIrisTex = tex;
  return tex;
}

let cachedPastureTex: { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } | null = null;

/**
 * Generates organic meadow grass & earth PBR textures for the pasture pedestal.
 */
export function getPastureFloorTextures() {
  if (cachedPastureTex) return cachedPastureTex;
  const size = 256;
  const aCanvas = document.createElement('canvas');
  const bCanvas = document.createElement('canvas');
  aCanvas.width = bCanvas.width = size;
  aCanvas.height = bCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;
  const bCtx = bCanvas.getContext('2d')!;

  aCtx.fillStyle = '#486b3a';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);

  const rand = seededRandom(7331);
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 6 + rand() * 18;
    const isSoil = rand() < 0.22;
    const g = aCtx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, isSoil ? 'rgba(92,74,52,0.35)' : 'rgba(96,138,66,0.32)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    aCtx.fillStyle = g;
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();
  }

  for (let i = 0; i < 1600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 3 + rand() * 5;
    const ang = (rand() - 0.5) * 1.4;
    aCtx.strokeStyle = rand() > 0.4 ? 'rgba(116, 162, 78, 0.45)' : 'rgba(54, 88, 42, 0.5)';
    aCtx.lineWidth = 1;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    aCtx.stroke();

    bCtx.strokeStyle = rand() > 0.5 ? 'rgba(210,210,210,0.45)' : 'rgba(55,55,55,0.45)';
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);

  cachedPastureTex = { map, bumpMap };
  return cachedPastureTex;
}
