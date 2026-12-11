import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { GlbEyePlacement, GlbEyesConfig } from '../../types/sheep';
import { detectGlbHeadAndEyes } from './glbEyeDetector';
import { getFaceSkinTextures, getSheepIrisTexture, getWoolTextures } from './proceduralTextures';

interface GlbSheepModelProps {
  url: string;
  coatColorHex?: string;
  faceColorHex?: string;
  wireframe?: boolean;
  eyesConfig?: GlbEyesConfig | null;
  eyePickStep?: 'left' | 'right' | null;
  onPickEyePoint?: (side: 'left' | 'right', placement: GlbEyePlacement) => void;
  onBodyClick?: () => void;
}

/**
 * Computes a horizon-locked orientation quaternion so the sheep's horizontal rectangular
 * pupil and upper/lower eyelids always stay naturally level with gravity.
 */
function buildLevelEyeQuaternion(normalTuple: [number, number, number]): THREE.Quaternion {
  const fwd = new THREE.Vector3(normalTuple[0], normalTuple[1], normalTuple[2]);
  if (fwd.lengthSq() < 0.0001) fwd.set(0, 0, 1);
  fwd.normalize();

  const worldUp = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(worldUp, fwd);
  if (right.lengthSq() < 0.0001) {
    right.set(1, 0, 0);
  } else {
    right.normalize();
  }
  const up = new THREE.Vector3().crossVectors(fwd, right).normalize();

  const mat = new THREE.Matrix4().makeBasis(right, up, fwd);
  return new THREE.Quaternion().setFromRotationMatrix(mat);
}

/**
 * Generates clean box-projected UVs AND sculptural cavity ambient-occlusion vertex colors
 * for untextured AI-reconstructed .GLB meshes (e.g. Hunyuan3D Turbo white_mesh.glb) so eye sockets,
 * nostrils, ear hollows, under-belly, hooves, and wool folds show rich 3D depth instead of flat clay.
 */
function enhanceUntexturedGeometry(
  geometry: THREE.BufferGeometry,
  coatHex: string,
  faceHex: string,
  eyeSocketsWorld?: THREE.Vector3[],
  meshWorldMatrix?: THREE.Matrix4
): void {
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();

  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  const box = geometry.boundingBox!;
  if (!pos || !norm || !box) return;

  const size = new THREE.Vector3();
  box.getSize(size);
  const scale = Math.max(size.x, size.y, size.z, 0.001);

  // 1. Box-projected UVs if absent
  if (!geometry.attributes.uv) {
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const x = (pos.getX(i) - box.min.x) / scale;
      const y = (pos.getY(i) - box.min.y) / scale;
      const z = (pos.getZ(i) - box.min.z) / scale;

      const nx = Math.abs(norm.getX(i));
      const ny = Math.abs(norm.getY(i));
      const nz = Math.abs(norm.getZ(i));

      if (nx >= ny && nx >= nz) {
        uvs[i * 2] = z * 2.5;
        uvs[i * 2 + 1] = y * 2.5;
      } else if (ny >= nx && ny >= nz) {
        uvs[i * 2] = x * 2.5;
        uvs[i * 2 + 1] = z * 2.5;
      } else {
        uvs[i * 2] = x * 2.5;
        uvs[i * 2 + 1] = y * 2.5;
      }
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }

  // 2. Sculpted Cavity / Crease Ambient Occlusion + Hoof/Lower-Leg Gradient vertex colors
  const index = geometry.index;
  const creaseScore = new Float32Array(pos.count);
  const creaseCount = new Uint16Array(pos.count);

  if (index) {
    const arr = index.array;
    for (let i = 0; i < arr.length; i += 3) {
      const a = arr[i];
      const b = arr[i + 1];
      const c = arr[i + 2];

      const dab =
        norm.getX(a) * norm.getX(b) + norm.getY(a) * norm.getY(b) + norm.getZ(a) * norm.getZ(b);
      const dbc =
        norm.getX(b) * norm.getX(c) + norm.getY(b) * norm.getY(c) + norm.getZ(b) * norm.getZ(c);
      const dca =
        norm.getX(c) * norm.getX(a) + norm.getY(c) * norm.getY(a) + norm.getZ(c) * norm.getZ(a);

      creaseScore[a] += (1 - dab) + (1 - dca);
      creaseCount[a] += 2;
      creaseScore[b] += (1 - dab) + (1 - dbc);
      creaseCount[b] += 2;
      creaseScore[c] += (1 - dbc) + (1 - dca);
      creaseCount[c] += 2;
    }
  }

  const coatColor = new THREE.Color(coatHex || '#f2ede1');
  const faceColor = new THREE.Color(faceHex || '#322923');
  const shadowColor = coatColor.clone().multiplyScalar(0.56);
  const socketShadeColor = new THREE.Color('#231b16');
  const tmpColor = new THREE.Color();
  const vWorld = new THREE.Vector3();
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const yNorm = (pos.getY(i) - box.min.y) / Math.max(size.y, 0.001);
    const ny = norm.getY(i);

    const avgCrease = creaseCount[i] > 0 ? creaseScore[i] / creaseCount[i] : 0;
    const cavityDark = Math.min(0.45, avgCrease * 1.45);
    const verticalAo = 0.72 + Math.min(1, yNorm * 1.2) * 0.28 + Math.max(0, ny) * 0.1;
    const legMix = yNorm < 0.24 ? Math.pow(1 - yNorm / 0.24, 1.4) * 0.65 : 0;

    tmpColor.copy(coatColor).lerp(faceColor, legMix);
    tmpColor.lerp(shadowColor, cavityDark);
    tmpColor.multiplyScalar(Math.min(1.08, verticalAo));

    // Soft organic orbital socket shading painted right into the mesh behind each detected eye
    if (eyeSocketsWorld && eyeSocketsWorld.length > 0 && meshWorldMatrix) {
      vWorld.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(meshWorldMatrix);
      for (const eyePos of eyeSocketsWorld) {
        const d2 = vWorld.distanceToSquared(eyePos);
        if (d2 < 0.0036) {
          const falloff = Math.exp(-d2 / 0.00085);
          tmpColor.lerp(socketShadeColor, falloff * 0.58);
        }
      }
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

interface GlbSheepEyeProps {
  placement: GlbEyePlacement;
  side: 'left' | 'right';
  radius: number;
  lidColorHex: string;
}

/**
 * Lifelike anatomical 3D sheep eyeball assembly mounted flush onto AI-reconstructed .GLB heads:
 * dark orbital rim + warm ivory sclera + golden-amber striated iris + horizontal rectangular
 * sheep pupil + glossy wet cornea catchlight + natural blinking eyelids & subtle micro-glances.
 */
function GlbSheepEye({ placement, side, radius, lidColorHex }: GlbSheepEyeProps) {
  const eyeballRef = useRef<THREE.Group>(null);
  const upperLidRef = useRef<THREE.Group>(null);
  const lowerLidRef = useRef<THREE.Group>(null);

  const irisTex = useMemo(() => getSheepIrisTexture(), []);
  const faceTex = useMemo(() => getFaceSkinTextures(), []);
  const quat = useMemo(() => buildLevelEyeQuaternion(placement.normal), [placement.normal]);

  // Scale relative to standard 0.033 parametric eye radius
  const s = radius / 0.033;
  const sideSign = side === 'left' ? 1 : -1;

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    // Natural periodic sheep blink every ~4.6 seconds
    const blinkCycle = t % 4.6;
    const blink =
      blinkCycle > 4.35
        ? Math.sin(((blinkCycle - 4.35) / 0.25) * Math.PI)
        : 0;

    if (upperLidRef.current) {
      upperLidRef.current.rotation.x = -0.56 + blink * 1.05;
    }
    if (lowerLidRef.current) {
      lowerLidRef.current.rotation.x = 0.52 - blink * 0.38;
    }
    if (eyeballRef.current) {
      eyeballRef.current.rotation.y = Math.sin(t * 0.55) * 0.07;
      eyeballRef.current.rotation.x = Math.sin(t * 0.38 + 1.1) * 0.03;
    }
  });

  return (
    <group position={placement.pos} quaternion={quat} scale={[s * 1.08, s * 0.78, s * 0.44]}>
      {/* Soft face-blended orbital skin fold (low-profile, merges flush into mesh) */}
      <mesh position={[0, 0, -0.002]} scale={[1.12, 1.0, 0.5]}>
        <torusGeometry args={[0.0335, 0.0042, 12, 24]} />
        <meshStandardMaterial color={lidColorHex} roughness={0.86} />
      </mesh>

      {/* Animated Low-Profile Anatomical Eyeball (zero marble bulge in side silhouette!) */}
      <group ref={eyeballRef}>
        {/* Deep dark-brown sclera */}
        <mesh>
          <sphereGeometry args={[0.033, 22, 20]} />
          <meshStandardMaterial color="#241d17" roughness={0.14} metalness={0.08} />
        </mesh>

        {/* Golden-amber striated iris + horizontal rectangular sheep pupil */}
        <mesh position={[0, 0, 0.017]} scale={[1.04, 1.0, 0.74]}>
          <sphereGeometry args={[0.0295, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.56]} />
          <meshStandardMaterial
            map={irisTex}
            transparent
            roughness={0.07}
            metalness={0.12}
            emissive="#3b260c"
            emissiveIntensity={0.14}
          />
        </mesh>

        {/* Crisp front cornea iris disc */}
        <mesh position={[0, 0, 0.0334]}>
          <circleGeometry args={[0.0255, 28]} />
          <meshStandardMaterial
            map={irisTex}
            transparent
            roughness={0.05}
            metalness={0.14}
            emissive="#4a300e"
            emissiveIntensity={0.18}
          />
        </mesh>

        {/* Subtle glossy wet cornea catchlight */}
        <mesh position={[-0.007 * sideSign, 0.008, 0.0346]}>
          <circleGeometry args={[0.004, 12]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.88} />
        </mesh>
      </group>

      {/* Articulated Upper Eyelid hugging eye into an organic almond socket */}
      <group ref={upperLidRef} rotation={[-0.56, 0, 0]}>
        <mesh scale={[1.07, 1.06, 1.07]}>
          <sphereGeometry args={[0.0352, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.54]} />
          <meshStandardMaterial
            color={lidColorHex}
            map={faceTex.map}
            roughness={0.88}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh position={[0, 0.001, 0.036]} rotation={[0.32, 0, 0]} scale={[1.04, 0.22, 0.32]}>
          <torusGeometry args={[0.024, 0.002, 6, 16, Math.PI]} />
          <meshStandardMaterial color="#1f1814" roughness={0.85} />
        </mesh>
      </group>

      {/* Articulated Lower Eyelid */}
      <group ref={lowerLidRef} rotation={[0.52, 0, 0]}>
        <mesh rotation={[Math.PI, 0, 0]} scale={[1.05, 1.04, 1.05]}>
          <sphereGeometry args={[0.0348, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.46]} />
          <meshStandardMaterial
            color={lidColorHex}
            map={faceTex.map}
            roughness={0.88}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>
    </group>
  );
}

export function GlbSheepModel({
  url,
  coatColorHex = '#f2ede1',
  faceColorHex = '#2d2622',
  wireframe = false,
  eyesConfig = null,
  eyePickStep = null,
  onPickEyePoint,
  onBodyClick,
}: GlbSheepModelProps) {
  const { scene } = useGLTF(url);
  const groupRef = useRef<THREE.Group>(null);
  const woolTex = useMemo(() => getWoolTextures(), []);

  const { normalizedScene, hasEmbeddedTexture, autoDetected } = useMemo(() => {
    const clone = scene.clone(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const targetSize = 1.95;
    const scale = targetSize / maxDim;

    clone.scale.setScalar(scale);
    clone.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    clone.updateMatrixWorld(true);

    // Detect orbital eye sockets BEFORE vertex coloring so we can paint subtle recessed socket shadows right onto the mesh!
    const detected = detectGlbHeadAndEyes(clone);
    const eyeSocketsWorld: THREE.Vector3[] = [];
    if (detected) {
      eyeSocketsWorld.push(
        new THREE.Vector3(...detected.left.pos),
        new THREE.Vector3(...detected.right.pos)
      );
    }

    let embeddedTextureFound = false;

    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        const geo = mesh.geometry.clone();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const hasTexture = mats.some(
          (m) => m && 'map' in m && Boolean((m as THREE.MeshStandardMaterial).map)
        );
        if (hasTexture) embeddedTextureFound = true;

        if (!hasTexture) {
          enhanceUntexturedGeometry(geo, coatColorHex, faceColorHex, eyeSocketsWorld, mesh.matrixWorld);
          mesh.geometry = geo;
          mesh.material = new THREE.MeshStandardMaterial({
            vertexColors: true,
            map: woolTex.map,
            bumpMap: woolTex.bumpMap,
            bumpScale: 0.032,
            roughnessMap: woolTex.roughnessMap,
            roughness: 0.88,
            metalness: 0.03,
            side: THREE.DoubleSide,
          });
        } else {
          // Full-color PBR textured .GLB (Microsoft TRELLIS.2 / Hunyuan3D-2.1 / Tripo3D / Meshy)
          geo.computeVertexNormals();
          mesh.geometry = geo;
          mats.forEach((m) => {
            if (m && 'metalness' in m) {
              const std = m as THREE.MeshStandardMaterial;
              if (std.metalness > 0.45) std.metalness = 0.1;
              if (std.roughness < 0.35) std.roughness = 0.55;
              std.side = THREE.DoubleSide;
              std.needsUpdate = true;
            }
          });
        }
      }
    });

    return {
      normalizedScene: clone,
      hasEmbeddedTexture: embeddedTextureFound,
      autoDetected: detected,
    };
  }, [scene, coatColorHex, faceColorHex, woolTex]);

  useEffect(() => {
    normalizedScene.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          if (m && 'wireframe' in m) {
            (m as THREE.MeshStandardMaterial).wireframe = wireframe;
          }
        });
      }
    });
  }, [normalizedScene, wireframe]);

  // Subtle lifelike breathing motion for AI-generated .GLB models
  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    const t = clock.getElapsedTime();
    const breath = Math.pow(0.5 + 0.5 * Math.sin(t * 2.2), 1.6);
    groupRef.current.scale.set(1 + breath * 0.012, 1 + breath * 0.008, 1 + breath * 0.005);
  });

  // Automatically enable 3D sheep eyes for untextured AI .GLB models (or whenever explicitly enabled)
  const showEyes = eyesConfig ? eyesConfig.enabled : !hasEmbeddedTexture;
  const eyeScaleMultiplier = eyesConfig?.scale ?? 1.0;
  const baseEyeRadius = (autoDetected?.eyeRadius ?? 0.026) * eyeScaleMultiplier;

  const leftEye = eyesConfig?.left ?? autoDetected?.left ?? null;
  const rightEye = eyesConfig?.right ?? autoDetected?.right ?? null;

  // Blend eyelid tone slightly lighter than dark face so eyelids harmonize smoothly with wool/face
  const lidColorHex = useMemo(() => {
    const c = new THREE.Color(coatColorHex || '#f2ede1');
    const f = new THREE.Color(faceColorHex || '#3a3029');
    return `#${c.lerp(f, 0.35).getHexString()}`;
  }, [coatColorHex, faceColorHex]);

  const handleMeshClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (eyePickStep && onPickEyePoint && groupRef.current) {
      // Convert clicked world-space hit point + face normal into the sheep group's local coordinates
      const localPos = groupRef.current.worldToLocal(e.point.clone());
      const worldNormal = new THREE.Vector3(0, 0, 1);
      if (e.face) {
        const normalMat = new THREE.Matrix3().getNormalMatrix(e.object.matrixWorld);
        worldNormal.copy(e.face.normal).applyMatrix3(normalMat).normalize();
      }
      // Seat low-profile eye directly flush onto the clicked mesh surface
      const placed = localPos.addScaledVector(worldNormal, -0.003);
      onPickEyePoint(eyePickStep, {
        pos: [
          Number(placed.x.toFixed(4)),
          Number(placed.y.toFixed(4)),
          Number(placed.z.toFixed(4)),
        ],
        normal: [
          Number(worldNormal.x.toFixed(4)),
          Number(worldNormal.y.toFixed(4)),
          Number(worldNormal.z.toFixed(4)),
        ],
      });
      return;
    }
    onBodyClick?.();
  };

  return (
    <group ref={groupRef}>
      <primitive object={normalizedScene} onClick={handleMeshClick} />

      {/* Animated Lifelike 3D Sheep Eyes mounted flush on the .GLB head */}
      {showEyes && !wireframe && leftEye && (
        <GlbSheepEye
          placement={leftEye}
          side="left"
          radius={baseEyeRadius}
          lidColorHex={lidColorHex}
        />
      )}
      {showEyes && !wireframe && rightEye && (
        <GlbSheepEye
          placement={rightEye}
          side="right"
          radius={baseEyeRadius}
          lidColorHex={lidColorHex}
        />
      )}
    </group>
  );
}
