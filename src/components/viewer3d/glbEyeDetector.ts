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
 * Automatically detects the sheep's skull crown, unbiased snout tip, and zero-skew face forward axis
 * (immune to body/neck asymmetry even when the sheep's head is turned toward the camera in the photo),
 * then snaps symmetrical left & right 3D eye placements directly into the lateral orbital eye sockets
 * just beneath the ear bases on the normalized .GLB mesh surface.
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

  // 2. Gather upper-body anchor (24%-50% from head edge) & head cluster (front 36%, upper half)
  const bodyAnchor = new THREE.Vector3();
  let bodyC = 0;
  const headVerts: Array<{ p: THREE.Vector3; n: THREE.Vector3 }> = [];

  for (const item of verts) {
    const a = useX ? item.p.x : item.p.z;
    const frac = ((headEdge - a) * headSign) / Math.max(aSpan, 0.001);
    if (frac >= 0.24 && frac <= 0.5 && item.p.y > box.min.y + nSy * 0.5) {
      bodyAnchor.add(item.p);
      bodyC++;
    }
    if (frac <= 0.36 && item.p.y > box.min.y + nSy * 0.52) {
      headVerts.push(item);
    }
  }
  if (headVerts.length < 40) return null;
  if (bodyC > 0) bodyAnchor.divideScalar(bodyC);

  let headMaxY = -Infinity;
  for (const { p } of headVerts) {
    if (p.y > headMaxY) headMaxY = p.y;
  }

  // 3. Step A: Rough snout tip via max horizontal distance from bodyAnchor (strictly below ear band)
  let muzzleVerts = headVerts.filter(
    ({ p }) => p.y < headMaxY - 0.27 && p.y > headMaxY - 0.56
  );
  if (muzzleVerts.length < 15) {
    muzzleVerts = headVerts.filter(({ p }) => p.y < headMaxY - 0.18);
  }
  if (muzzleVerts.length < 8) return null;

  const roughSorted = muzzleVerts
    .map((item) => ({
      item,
      dist: Math.hypot(item.p.x - bodyAnchor.x, item.p.z - bodyAnchor.z),
    }))
    .sort((a, b) => b.dist - a.dist);

  const rN = Math.max(12, Math.floor(roughSorted.length * 0.06));
  const roughSnout = new THREE.Vector3();
  for (let i = 0; i < rN; i++) {
    roughSnout.add(roughSorted[i].item.p);
  }
  roughSnout.divideScalar(rN);

  // 4. Step B: Pure skull crown centroid strictly above & near roughSnout (zero neck/shoulder skew!)
  const crownVerts = headVerts.filter(
    ({ p }) =>
      p.y > headMaxY - 0.13 &&
      Math.hypot(p.x - roughSnout.x, p.z - roughSnout.z) < 0.42
  );
  const crown = new THREE.Vector3();
  if (crownVerts.length >= 6) {
    for (const { p } of crownVerts) crown.add(p);
    crown.divideScalar(crownVerts.length);
  } else {
    crown.copy(bodyAnchor);
  }

  // 5. Step C: Unbiased FaceForward = normalize(snout - crown), refined iteratively along face axis
  const faceForward = new THREE.Vector3(roughSnout.x - crown.x, 0, roughSnout.z - crown.z);
  if (faceForward.lengthSq() < 0.0001) {
    faceForward.set(useX ? headSign : 0, 0, useX ? 0 : headSign);
  } else {
    faceForward.normalize();
  }

  const snoutTip = roughSnout.clone();
  const nearCrownMuzzle = muzzleVerts.filter(
    ({ p }) => Math.hypot(p.x - crown.x, p.z - crown.z) < 0.45
  );
  const refinePool = nearCrownMuzzle.length >= 12 ? nearCrownMuzzle : muzzleVerts;

  for (let iter = 0; iter < 2; iter++) {
    const byFwd = refinePool
      .map((item) => ({
        item,
        f: (item.p.x - crown.x) * faceForward.x + (item.p.z - crown.z) * faceForward.z,
      }))
      .sort((a, b) => b.f - a.f);
    const k = Math.max(12, Math.floor(byFwd.length * 0.05));
    snoutTip.set(0, 0, 0);
    for (let i = 0; i < k; i++) snoutTip.add(byFwd[i].item.p);
    snoutTip.divideScalar(k);

    const nextFwd = new THREE.Vector3(snoutTip.x - crown.x, 0, snoutTip.z - crown.z);
    if (nextFwd.lengthSq() > 0.0004) {
      faceForward.copy(nextFwd).normalize();
    }
  }

  // Horizontal lateral axis perpendicular to unbiased faceForward
  const faceRight = new THREE.Vector3(-faceForward.z, 0, faceForward.x).normalize();

  const headHeight = THREE.MathUtils.clamp(headMaxY - snoutTip.y, 0.28, 0.46);
  const eyeY = snoutTip.y + headHeight * 0.51;
  const eyeRadius = THREE.MathUtils.clamp(headHeight * 0.062, 0.022, 0.028);

  // 6. Measure exact front nose-bridge depth along face centerline at eyeY
  let bridgeFront = -Infinity;
  for (const { p } of headVerts) {
    const relX = p.x - snoutTip.x;
    const relZ = p.z - snoutTip.z;
    const dl = relX * faceRight.x + relZ * faceRight.z;
    const df = relX * faceForward.x + relZ * faceForward.z;
    if (Math.abs(dl) < 0.05 && Math.abs(p.y - eyeY) < 0.03 && df > bridgeFront) {
      bridgeFront = df;
    }
  }

  // Orbital eye sockets sit ~5.5cm behind the nose bridge on the outer front-lateral corners under each ear
  const targetDf = (bridgeFront > -50 ? bridgeFront : -0.09) - 0.055;
  const eyeCenter = new THREE.Vector3(
    snoutTip.x + faceForward.x * targetDf,
    eyeY,
    snoutTip.z + faceForward.z * targetDf
  );

  // 7. Snap each eye symmetrically onto the actual lateral orbital socket surface
  const snapSideEye = (side: -1 | 1): GlbEyePlacement => {
    const dir = new THREE.Vector3()
      .copy(faceForward)
      .multiplyScalar(0.62)
      .addScaledVector(faceRight, side * 0.78)
      .normalize();

    let bestItem: { p: THREE.Vector3; n: THREE.Vector3 } | null = null;
    let bestScore = -Infinity;

    for (const item of headVerts) {
      const relX = item.p.x - eyeCenter.x;
      const relZ = item.p.z - eyeCenter.z;
      const df = relX * faceForward.x + relZ * faceForward.z;
      const dl = relX * faceRight.x + relZ * faceRight.z;
      const dy = item.p.y - eyeY;

      // Tightly anchored at the lateral orbital socket plane (never slides forward onto narrow nose bridge!)
      if (df > -0.045 && df < 0.04 && Math.abs(dy) < 0.028 && dl * side > 0.095 && dl * side < 0.148) {
        const score = dl * side * 0.78 + df * 0.42 - Math.abs(dy) * 0.65;
        if (score > bestScore) {
          bestScore = score;
          bestItem = item;
        }
      }
    }

    if (!bestItem) {
      const fallbackPos = eyeCenter
        .clone()
        .addScaledVector(faceRight, side * 0.125);
      return {
        pos: [fallbackPos.x, fallbackPos.y, fallbackPos.z],
        normal: [dir.x, 0.04, dir.z],
      };
    }

    // Average nearby surface normals so the eyeball sits flush inside the cheek contour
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
      if (avgNormal.dot(dir) < 0.1) avgNormal.copy(dir);
    } else {
      avgNormal.copy(dir);
    }

    const gaze = avgNormal.multiplyScalar(0.48).addScaledVector(dir, 0.52).normalize();
    // Tuck eyeball slightly into the socket so it sits organically flush without poking past cheek silhouette
    const placed = bestItem.p.clone().addScaledVector(gaze, -eyeRadius * 0.24);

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
