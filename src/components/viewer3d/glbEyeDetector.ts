import * as THREE from 'three';
import type { GlbEyePlacement } from '../../types/sheep';

export interface DetectedGlbHeadEyes {
  snoutTip: THREE.Vector3;
  faceForward: THREE.Vector3;
  eyeRadius: number;
  left: GlbEyePlacement;
  right: GlbEyePlacement;
}

/**
 * Automatically detects the sheep's head, snout tip, face forward direction (even when the head
 * is turned toward the camera in the input photo!), and snaps left/right 3D eye placements
 * directly onto the normalized .GLB skull surface with outward gaze normals.
 */
export function detectGlbHeadAndEyes(normalizedRoot: THREE.Object3D): DetectedGlbHeadEyes | null {
  normalizedRoot.updateMatrixWorld(true);

  const verts: Array<{ p: THREE.Vector3; n: THREE.Vector3 }> = [];
  const box = new THREE.Box3();
  const vPos = new THREE.Vector3();
  const vNorm = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();

  normalizedRoot.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    const geo = mesh.geometry;
    const posAttr = geo.attributes.position;
    if (!posAttr) return;
    if (!geo.attributes.normal) {
      geo.computeVertexNormals();
    }
    const normAttr = geo.attributes.normal;
    normalMat.getNormalMatrix(mesh.matrixWorld);

    // Subsample only if mesh is extremely dense (>35k vertices) to stay instant (<5ms)
    const step = posAttr.count > 35000 ? Math.ceil(posAttr.count / 35000) : 1;
    for (let i = 0; i < posAttr.count; i += step) {
      vPos.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
      vNorm.fromBufferAttribute(normAttr, i).applyMatrix3(normalMat).normalize();
      box.expandByPoint(vPos);
      verts.push({ p: vPos.clone(), n: vNorm.clone() });
    }
  });

  if (verts.length < 120) return null;

  const size = new THREE.Vector3();
  box.getSize(size);
  const nSx = size.x;
  const nSy = size.y;
  const nSz = size.z;
  if (nSy < 0.25) return null;

  const useX = nSx >= nSz;
  const aSpan = useX ? nSx : nSz;
  const aMin = useX ? box.min.x : box.min.z;
  const aMax = useX ? box.max.x : box.max.z;

  // 1. Identify which end along the longest horizontal axis is the elevated HEAD vs rear/tail
  let loY = 0;
  let loC = 0;
  let hiY = 0;
  let hiC = 0;
  for (const { p } of verts) {
    const a = useX ? p.x : p.z;
    const t = (a - aMin) / Math.max(aSpan, 0.001);
    if (t < 0.16) {
      loY += p.y;
      loC++;
    } else if (t > 0.84) {
      hiY += p.y;
      hiC++;
    }
  }
  const headSign = hiY / Math.max(1, hiC) >= loY / Math.max(1, loC) ? 1 : -1;
  const headEdge = headSign === 1 ? aMax : aMin;

  // 2. Gather upper-body neck anchor (24%-48% from head edge) & head cluster (front 35%, upper half)
  const neckAnchor = new THREE.Vector3();
  let ankC = 0;
  const headVerts: Array<{ p: THREE.Vector3; n: THREE.Vector3 }> = [];

  for (const item of verts) {
    const a = useX ? item.p.x : item.p.z;
    const frac = ((headEdge - a) * headSign) / Math.max(aSpan, 0.001);
    if (frac >= 0.24 && frac <= 0.48 && item.p.y > box.min.y + nSy * 0.52) {
      neckAnchor.add(item.p);
      ankC++;
    }
    if (frac <= 0.35 && item.p.y > box.min.y + nSy * 0.52) {
      headVerts.push(item);
    }
  }
  if (headVerts.length < 40) return null;
  if (ankC > 0) neckAnchor.divideScalar(ankC);

  let headMaxY = -Infinity;
  for (const { p } of headVerts) {
    if (p.y > headMaxY) headMaxY = p.y;
  }

  // 3. Locate the exact snout tip (strictly below ear/crown band so protruding ears are excluded!)
  let muzzleVerts = headVerts.filter(
    ({ p }) => p.y < headMaxY - 0.27 && p.y > headMaxY - 0.58
  );
  if (muzzleVerts.length < 15) {
    muzzleVerts = headVerts.filter(({ p }) => p.y < headMaxY - 0.18);
  }
  if (muzzleVerts.length < 8) return null;

  const scored = muzzleVerts
    .map((item) => ({
      item,
      dist: Math.hypot(item.p.x - neckAnchor.x, item.p.z - neckAnchor.z),
    }))
    .sort((a, b) => b.dist - a.dist);

  const topN = Math.max(8, Math.floor(scored.length * 0.03));
  const snoutTip = new THREE.Vector3();
  for (let i = 0; i < topN; i++) {
    snoutTip.add(scored[i].item.p);
  }
  snoutTip.divideScalar(topN);

  // 4. Compute skull center behind & above snout -> yields exact horizontal face forward vector
  const skullCenter = new THREE.Vector3();
  let skC = 0;
  for (const { p } of headVerts) {
    const d = Math.hypot(p.x - snoutTip.x, p.z - snoutTip.z);
    if (d > 0.13 && d < 0.36 && p.y > snoutTip.y + 0.05) {
      skullCenter.add(p);
      skC++;
    }
  }
  if (skC > 0) {
    skullCenter.divideScalar(skC);
  } else {
    skullCenter.copy(neckAnchor);
  }

  const faceForward = new THREE.Vector3(
    snoutTip.x - skullCenter.x,
    0,
    snoutTip.z - skullCenter.z
  );
  if (faceForward.lengthSq() < 0.0001) {
    faceForward.set(useX ? headSign : 0, 0, useX ? 0 : headSign);
  } else {
    faceForward.normalize();
  }

  // Horizontal right vector (perpendicular to faceForward)
  const faceRight = new THREE.Vector3(-faceForward.z, 0, faceForward.x).normalize();

  const headHeight = THREE.MathUtils.clamp(headMaxY - snoutTip.y, 0.28, 0.46);
  const eyeY = snoutTip.y + headHeight * 0.46;
  const eyeBack = headHeight * 0.27;
  const eyeCenter = new THREE.Vector3(
    snoutTip.x - faceForward.x * eyeBack,
    eyeY,
    snoutTip.z - faceForward.z * eyeBack
  );
  const eyeRadius = THREE.MathUtils.clamp(headHeight * 0.064, 0.022, 0.029);

  // 5. Snap each eye onto the actual skull surface on left (-1) & right (+1) sides
  const snapSideEye = (side: -1 | 1): GlbEyePlacement => {
    const dir = new THREE.Vector3()
      .copy(faceForward)
      .multiplyScalar(0.76)
      .addScaledVector(faceRight, side * 0.65)
      .normalize();

    let bestItem: { p: THREE.Vector3; n: THREE.Vector3 } | null = null;
    let bestScore = -Infinity;

    for (const item of headVerts) {
      const relX = item.p.x - eyeCenter.x;
      const relZ = item.p.z - eyeCenter.z;
      const df = relX * faceForward.x + relZ * faceForward.z;
      const dl = relX * faceRight.x + relZ * faceRight.z;
      const dy = item.p.y - eyeY;

      // Stay tightly on front-lateral cheek/orbital ridge (excludes far-out ear tips: |dl| < 0.165)
      if (df > -0.045 && df < 0.085 && Math.abs(dy) < 0.048 && dl * side > 0.045 && dl * side < 0.165) {
        const score = relX * dir.x + relZ * dir.z - Math.abs(dy) * 0.35;
        if (score > bestScore) {
          bestScore = score;
          bestItem = item;
        }
      }
    }

    if (!bestItem) {
      const fallbackPos = eyeCenter
        .clone()
        .addScaledVector(faceRight, side * 0.115)
        .addScaledVector(faceForward, 0.02);
      return {
        pos: [fallbackPos.x, fallbackPos.y, fallbackPos.z],
        normal: [dir.x, 0.06, dir.z],
      };
    }

    // Average nearby surface normals so eye sits cleanly tangent to the face
    const avgNormal = new THREE.Vector3();
    let nCount = 0;
    for (const item of headVerts) {
      if (item.p.distanceToSquared(bestItem.p) < 0.0022) {
        avgNormal.add(item.n);
        nCount++;
      }
    }
    if (nCount > 0 && avgNormal.lengthSq() > 0.0001) {
      avgNormal.normalize();
      // Ensure normal points generally outward in dir
      if (avgNormal.dot(dir) < 0.1) avgNormal.copy(dir);
    } else {
      avgNormal.copy(dir);
    }

    // Blend mesh surface normal with natural forward-3/4 sheep gaze so irises face cleanly outward
    const gaze = avgNormal.multiplyScalar(0.32).addScaledVector(dir, 0.68).normalize();
    // Recess eyeball gently into the eye socket so it looks anatomically embedded, not bulging
    const placed = bestItem.p.clone().addScaledVector(gaze, -eyeRadius * 0.14);

    return {
      pos: [placed.x, placed.y, placed.z],
      normal: [gaze.x, gaze.y, gaze.z],
    };
  };

  return {
    snoutTip,
    faceForward,
    eyeRadius,
    left: snapSideEye(-1),
    right: snapSideEye(1),
  };
}
