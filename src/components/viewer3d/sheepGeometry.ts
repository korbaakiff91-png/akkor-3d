import * as THREE from 'three';

/**
 * Deterministic smooth 3D trigonometric value noise for organic 3D wool-lock vertex displacement.
 */
function woolNoise3D(x: number, y: number, z: number): number {
  const n1 =
    Math.sin(x * 11.3 + z * 9.7) *
    Math.cos(y * 12.1 - z * 8.3) *
    Math.sin(z * 10.7 + x * 6.9);
  const n2 =
    Math.sin(x * 23.7 - y * 19.1 + 1.3) *
    Math.cos(z * 21.3 + x * 17.9 - 0.7);
  const n3 = Math.sin((x + y + z) * 34.0) * 0.35;
  return n1 * 0.55 + n2 * 0.32 + n3 * 0.13;
}

/**
 * Builds ONE seamless, anatomically lofted sheep torso mesh from chest/brisket to hindquarters,
 * with real 3D curly wool-lock vertex displacement so the silhouette has organic fleece tufts
 * instead of smooth sphere seams.
 */
export function createAnatomicalSheepBodyGeometry(
  woolDisplacement = 0.032
): THREE.BufferGeometry {
  const segZ = 56; // lengthwise along spine (back -> front)
  const segR = 44; // radial around torso cross-section

  // Anatomical spine length: z from -0.76 (rump) to +0.68 (brisket)
  const zMin = -0.76;
  const zMax = 0.68;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iz = 0; iz <= segZ; iz++) {
    const u = iz / segZ; // 0 = rear rump, 1 = front chest/brisket
    const z = zMin + u * (zMax - zMin);

    // Smooth dome cap taper at rump (u->0) and brisket (u->1)
    const capT = Math.sin(u * Math.PI);
    const baseEnv = Math.pow(Math.max(0, capT), 0.44);

    // Real sheep torso anatomical profile along spine:
    // - Full rounded hindquarters around u=0.22
    // - Slight natural flank/loin tuck around u=0.45
    // - Deep barrel ribcage around u=0.65
    // - Broad chest/shoulder around u=0.80
    const rumpFullness = Math.exp(-Math.pow((u - 0.22) / 0.19, 2)) * 0.085;
    const ribBarrel = Math.exp(-Math.pow((u - 0.62) / 0.24, 2)) * 0.07;
    const shoulderWidth = Math.exp(-Math.pow((u - 0.80) / 0.14, 2)) * 0.045;
    const flankWaist = -Math.exp(-Math.pow((u - 0.42) / 0.11, 2)) * 0.028;

    const halfWidth = Math.max(0.004, (0.375 + rumpFullness + ribBarrel * 0.65 + shoulderWidth + flankWaist) * baseEnv);
    const topHeight = Math.max(0.004, (0.34 + Math.exp(-Math.pow((u - 0.78) / 0.16, 2)) * 0.055 + rumpFullness * 0.35) * baseEnv);
    const botDepth = Math.max(0.004, (0.35 + ribBarrel * 0.95 + Math.exp(-Math.pow((u - 0.84) / 0.15, 2)) * 0.05) * baseEnv);

    // Slight natural spine contour (gentle dip at back, subtle rise at withers & croup)
    const spineY =
      Math.exp(-Math.pow((u - 0.79) / 0.14, 2)) * 0.045 +
      Math.exp(-Math.pow((u - 0.20) / 0.16, 2)) * 0.025 -
      Math.exp(-Math.pow((u - 0.50) / 0.22, 2)) * 0.015;

    for (let ir = 0; ir <= segR; ir++) {
      const v = ir / segR;
      const theta = v * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Slightly flatter broad back (top) and deeper rounded chest/belly (bottom)
      const isTop = sinT >= 0;
      const ry = isTop ? topHeight : botDepth;

      // Squircle-like natural ovine ribcage cross-section (not a pure circle)
      const xRaw = cosT * halfWidth * (1 - 0.08 * Math.pow(sinT, 2));
      const yRaw =
        spineY +
        (isTop
          ? Math.pow(sinT, 0.88) * ry
          : -Math.pow(Math.abs(sinT), 0.94) * ry);

      // 3D curly fleece vertex displacement (reduced at exact poles to stay manifold)
      const poleFade = Math.sin(u * Math.PI);
      const woolLock = woolNoise3D(xRaw * 2.2, yRaw * 2.2, z * 2.0);
      const disp = woolDisplacement * poleFade * (0.55 + woolLock * 0.85);

      const dirLen = Math.hypot(xRaw, yRaw - spineY, (z - (zMin + zMax) * 0.5) * 0.25) || 1;
      const x = xRaw + (xRaw / dirLen) * disp;
      const y = yRaw + ((yRaw - spineY) / dirLen) * disp;
      const zOut = z + (((z - (zMin + zMax) * 0.5) * 0.25) / dirLen) * disp * 0.4;

      positions.push(x, y, zOut);
      uvs.push(u * 2.6, v * 2.2);
    }
  }

  for (let iz = 0; iz < segZ; iz++) {
    for (let ir = 0; ir < segR; ir++) {
      const a = iz * (segR + 1) + ir;
      const b = (iz + 1) * (segR + 1) + ir;
      const c = (iz + 1) * (segR + 1) + (ir + 1);
      const d = iz * (segR + 1) + (ir + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a seamless anatomical sheep neck loft (thick wool collar tapering smoothly toward head).
 */
export function createAnatomicalNeckGeometry(): THREE.BufferGeometry {
  const segLen = 28;
  const segR = 28;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segLen; i++) {
    const u = i / segLen; // 0 = chest base, 1 = head junction
    const cap = Math.sin(Math.min(1, u * 0.92 + 0.04) * Math.PI);
    const rx = (0.25 * (1 - u * 0.42) + 0.03 * Math.sin(u * Math.PI)) * Math.pow(cap, 0.2);
    const ry = (0.27 * (1 - u * 0.40) + 0.025 * Math.sin(u * Math.PI)) * Math.pow(cap, 0.2);

    // Graceful upward & forward neck curve
    const cy = u * 0.27;
    const cz = u * 0.34;
    const pitch = 0.68 - u * 0.22;

    for (let j = 0; j <= segR; j++) {
      const v = j / segR;
      const th = v * Math.PI * 2;
      const lx = Math.cos(th) * rx;
      const ly = Math.sin(th) * ry;

      const wool = woolNoise3D(lx * 3.5, ly * 3.5, u * 4.0) * 0.018 * (1 - u * 0.55);
      const x = lx + Math.cos(th) * wool;
      const y = cy + (ly + Math.sin(th) * wool) * Math.cos(pitch);
      const z = cz - (ly + Math.sin(th) * wool) * Math.sin(pitch);

      positions.push(x, y, z);
      uvs.push(u * 1.4, v * 1.6);
    }
  }

  for (let i = 0; i < segLen; i++) {
    for (let j = 0; j < segR; j++) {
      const a = i * (segR + 1) + j;
      const b = (i + 1) * (segR + 1) + j;
      const c = (i + 1) * (segR + 1) + (j + 1);
      const d = i * (segR + 1) + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds ONE seamless, anatomically sculpted ovine skull-to-snout head mesh
 * featuring a true Roman-nose convex bridge, sculpted eye-socket brows, zygomatic cheeks,
 * and tapered soft muzzle — zero cartoon sphere/capsule seams.
 */
export function createAnatomicalSheepHeadGeometry(): THREE.BufferGeometry {
  const segZ = 44; // back of cranium (-0.15) -> nose tip (+0.415)
  const segR = 36;
  const zMin = -0.15;
  const zMax = 0.415;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iz = 0; iz <= segZ; iz++) {
    const u = iz / segZ; // 0 = back skull, 0.36 = eye/brow line, 0.72 = nose bridge, 1.0 = nose tip
    const z = zMin + u * (zMax - zMin);
    // Softer, blunter dome cap at the muzzle tip (real sheep have a broad soft snout, never a sharp cone)
    const capExp = u > 0.75 ? 0.28 : 0.38;
    const cap = Math.pow(Math.max(0, Math.sin(u * Math.PI)), capExp);

    // Width profile: broad skull & brow ridge tapering cleanly to a soft rounded sheep muzzle
    const skullW = Math.exp(-Math.pow((u - 0.27) / 0.25, 2)) * 0.146;
    const cheekW = Math.exp(-Math.pow((u - 0.50) / 0.20, 2)) * 0.056;
    const muzzleW = Math.exp(-Math.pow((u - 0.87) / 0.25, 2)) * 0.079;
    const rx = Math.max(0.003, (skullW + cheekW + muzzleW) * cap);

    // Height profile: rounded cranium -> gentle convex ovine nose bridge -> full soft lips
    const craniumH = Math.exp(-Math.pow((u - 0.25) / 0.25, 2)) * 0.152;
    const bridgeH = Math.exp(-Math.pow((u - 0.60) / 0.23, 2)) * 0.094;
    const tipH = Math.exp(-Math.pow((u - 0.90) / 0.20, 2)) * 0.068;
    const ry = Math.max(0.003, (craniumH + bridgeH + tipH) * cap);

    // Centerline curves gracefully downward toward the nose (natural ovine head angle)
    const centerY = 0.032 - Math.pow(u, 1.52) * 0.138 + Math.sin(u * Math.PI) * 0.02;

    for (let ir = 0; ir <= segR; ir++) {
      const v = ir / segR;
      const theta = v * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Slightly squircle cross-section on muzzle for authentic broad ovine lip pad
      const muzzleSquircle = u > 0.65 ? 1 + 0.05 * Math.cos(4 * theta) * ((u - 0.65) / 0.35) : 1;
      let x = cosT * rx * muzzleSquircle;
      let y = centerY + sinT * ry;

      // Sculpted brow ridge & subtle recessed eye-socket hollow (u ~ 0.37..0.52)
      const eyeZone = Math.exp(-Math.pow((u - 0.44) / 0.085, 2));
      const sideFactor = Math.exp(-Math.pow((Math.abs(cosT) - 0.86) / 0.24, 2));
      if (sinT > 0.22 && sinT < 0.72) {
        // Bony supraorbital brow arch sheltering the eye from above
        x *= 1 + eyeZone * sideFactor * 0.1;
        y += eyeZone * sideFactor * 0.008;
      } else if (sinT >= -0.18 && sinT <= 0.22) {
        // Natural orbital socket recess so eyeballs nestle deeply in the skull
        x *= 1 - eyeZone * sideFactor * 0.075;
      } else if (sinT < -0.18 && sinT > -0.68) {
        // Gentle cheek contour below eye
        x *= 1 - eyeZone * sideFactor * 0.055;
      }

      // Characteristic convex Roman-nose arch along upper dorsal bridge
      if (sinT > 0.45 && u > 0.44 && u < 0.88) {
        const romanArch = Math.sin(((u - 0.44) / 0.44) * Math.PI) * 0.015 * sinT;
        y += romanArch;
      }

      // Subtle philtrum (lip cleft) indentation right at nose tip
      if (u > 0.90 && sinT < 0.18 && Math.abs(cosT) < 0.28) {
        y -= 0.005 * (1 - Math.abs(cosT) * 3.5);
      }

      positions.push(x, y, z);
      uvs.push(u * 1.6, v * 1.5);
    }
  }

  for (let iz = 0; iz < segZ; iz++) {
    for (let ir = 0; ir < segR; ir++) {
      const a = iz * (segR + 1) + ir;
      const b = (iz + 1) * (segR + 1) + ir;
      const c = (iz + 1) * (segR + 1) + (ir + 1);
      const d = iz * (segR + 1) + (ir + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a realistic curved leaf-shaped ovine ear pinna (thin outer shell with concave inner ear bowl).
 */
export function createSculptedEarGeometry(side: 1 | -1): THREE.BufferGeometry {
  const segL = 18;
  const segW = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segL; i++) {
    const u = i / segL; // 0 = ear root at skull, 1 = rounded ear tip
    const widthProfile = Math.sin(Math.pow(u, 0.72) * Math.PI) * 0.068;
    const thickness = (0.016 * (1 - u * 0.65) + 0.004);
    const lengthX = u * 0.21 * side;
    const droopY = -Math.pow(u, 1.8) * 0.035;

    for (let j = 0; j <= segW; j++) {
      const v = j / segW;
      const th = v * Math.PI * 2;
      const cosT = Math.cos(th); // forward-back width
      const sinT = Math.sin(th); // upper-lower thickness

      // Cupped concave underside facing slightly forward/down
      const cup = (1 - Math.abs(cosT)) * 0.014 * Math.sin(u * Math.PI);
      const z = cosT * widthProfile;
      const y = droopY + sinT * thickness + (sinT < 0 ? cup : cup * 0.35);

      positions.push(lengthX, y, z);
      uvs.push(u, v);
    }
  }

  for (let i = 0; i < segL; i++) {
    for (let j = 0; j < segW; j++) {
      const a = i * (segW + 1) + j;
      const b = (i + 1) * (segW + 1) + j;
      const c = (i + 1) * (segW + 1) + (j + 1);
      const d = i * (segW + 1) + (j + 1);
      if (side === 1) {
        indices.push(a, b, d);
        indices.push(b, c, d);
      } else {
        indices.push(a, d, b);
        indices.push(b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an anatomically sculpted leg segment (muscular taper -> bony joint -> tendon contour).
 */
export function createSculptedLimbGeometry(
  length: number,
  topRadius: number,
  midRadius: number,
  botRadius: number,
  bowZ = 0
): THREE.BufferGeometry {
  const segY = 18;
  const segR = 16;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segY; i++) {
    const u = i / segY; // 0 = top joint, 1 = bottom joint
    const y = -u * length;
    const zCurve = Math.sin(u * Math.PI) * bowZ;

    // Smooth 3-point radius interpolation with subtle muscle/joint flare
    const r =
      u < 0.5
        ? THREE.MathUtils.lerp(topRadius, midRadius, Math.pow(u * 2, 0.85))
        : THREE.MathUtils.lerp(midRadius, botRadius, Math.pow((u - 0.5) * 2, 1.15));

    for (let j = 0; j <= segR; j++) {
      const v = j / segR;
      const th = v * Math.PI * 2;
      // Slightly oval front-to-back cross-section (real cannon bone + rear flexor tendon)
      const x = Math.cos(th) * r * 0.92;
      const z = zCurve + Math.sin(th) * r * 1.12;
      positions.push(x, y, z);
      uvs.push(v, u * 1.5);
    }
  }

  for (let i = 0; i < segY; i++) {
    for (let j = 0; j < segR; j++) {
      const a = i * (segR + 1) + j;
      const b = (i + 1) * (segR + 1) + j;
      const c = (i + 1) * (segR + 1) + (j + 1);
      const d = i * (segR + 1) + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a realistic curved hoof toe half (two mirrored halves form an authentic cloven ovine hoof).
 */
export function createHoofToeGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.026, 0);
  shape.quadraticCurveTo(0.032, 0.045, 0.016, 0.072);
  shape.quadraticCurveTo(0.004, 0.078, 0, 0.068);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.056,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 3,
  });
  // Rotate so flat sole rests at y=0 and toe points forward (+Z)
  geo.rotateX(Math.PI / 2);
  geo.translate(-0.013, 0.056, -0.026);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sculpted Anatolian fat-tail (broad bi-lobed cushion tapering to an S-tip)
 * with subtle 3D wool displacement.
 */
export function createFatTailGeometry(): THREE.BufferGeometry {
  const segY = 24;
  const segR = 24;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segY; i++) {
    const u = i / segY; // 0 = root, 1 = tip
    const y = -u * 0.44;
    const cap = Math.pow(Math.max(0, Math.sin(u * Math.PI)), 0.42);

    // Broad fatty cushion in upper/mid section, tapering sharply near bottom tip
    const widthX = (0.215 * Math.exp(-Math.pow((u - 0.38) / 0.34, 2)) + 0.035) * cap;
    const depthZ = (0.135 * Math.exp(-Math.pow((u - 0.36) / 0.35, 2)) + 0.03) * cap;
    const zOff = -0.03 - Math.sin(u * Math.PI) * 0.045;

    for (let j = 0; j <= segR; j++) {
      const v = j / segR;
      const th = v * Math.PI * 2;
      const cosT = Math.cos(th);
      const sinT = Math.sin(th);

      // Authentic central vertical cleft dividing the two fat lobes on the back face
      const backCleft =
        sinT < -0.2 && Math.abs(cosT) < 0.45 && u > 0.15 && u < 0.78
          ? (1 - Math.abs(cosT) / 0.45) * 0.032 * Math.sin(u * Math.PI)
          : 0;

      const wool = woolNoise3D(cosT * 2.5, u * 4.5, sinT * 2.5) * 0.014 * cap;
      const x = cosT * widthX + cosT * wool;
      const z = zOff + sinT * depthZ + backCleft + sinT * wool;

      positions.push(x, y, z);
      uvs.push(v * 1.4, u * 1.4);
    }
  }

  for (let i = 0; i < segY; i++) {
    for (let j = 0; j < segR; j++) {
      const a = i * (segR + 1) + j;
      const b = (i + 1) * (segR + 1) + j;
      const c = (i + 1) * (segR + 1) + (j + 1);
      const d = i * (segR + 1) + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a tapered organic wool-displaced upper-leg sleeve (shoulder/breech thigh skirt)
 * so the torso fleece flows naturally down onto the upper limbs instead of looking like stick legs.
 */
export function createWoollyLegSleeveGeometry(
  length: number,
  topRadius: number,
  botRadius: number
): THREE.BufferGeometry {
  const segY = 16;
  const segR = 20;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segY; i++) {
    const u = i / segY; // 0 = top tucked in torso, 1 = bottom wool cuff above knee/hock
    const y = 0.08 - u * length;
    const env = Math.sin(Math.min(1, u * 0.9 + 0.05) * Math.PI);
    const rBase = THREE.MathUtils.lerp(topRadius, botRadius, Math.pow(u, 0.85)) * (0.35 + 0.65 * Math.pow(env, 0.22));

    for (let j = 0; j <= segR; j++) {
      const v = j / segR;
      const th = v * Math.PI * 2;
      const cosT = Math.cos(th);
      const sinT = Math.sin(th);
      const wool = woolNoise3D(cosT * 3.2, y * 5.2, sinT * 3.2) * 0.016 * (1 - u * 0.45);
      const x = cosT * (rBase * 0.92 + wool);
      const z = sinT * (rBase * 1.12 + wool);
      positions.push(x, y, z);
      uvs.push(v * 1.3, u * 1.3);
    }
  }

  for (let i = 0; i < segY; i++) {
    for (let j = 0; j < segR; j++) {
      const a = i * (segR + 1) + j;
      const b = (i + 1) * (segR + 1) + j;
      const c = (i + 1) * (segR + 1) + (j + 1);
      const d = i * (segR + 1) + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
