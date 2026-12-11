import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { getWoolTextures } from './proceduralTextures';

interface GlbSheepModelProps {
  url: string;
  coatColorHex?: string;
  faceColorHex?: string;
  wireframe?: boolean;
  onBodyClick?: () => void;
}

/**
 * Generates clean box-projected UVs AND sculptural cavity ambient-occlusion vertex colors
 * for untextured AI-reconstructed .GLB meshes (e.g. Hunyuan3D Turbo white_mesh.glb) so eye sockets,
 * nostrils, ear hollows, under-belly, hooves, and wool folds show rich 3D depth instead of flat clay.
 */
function enhanceUntexturedGeometry(
  geometry: THREE.BufferGeometry,
  coatHex: string,
  faceHex: string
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
  // Accumulate neighbor normal divergence across triangles to darken recessed creases (eyes, ears, nostrils, joints)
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
  const tmpColor = new THREE.Color();
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const yNorm = (pos.getY(i) - box.min.y) / Math.max(size.y, 0.001);
    const ny = norm.getY(i);

    // Local cavity darkness for crisp eye sockets, nostrils, ear hollows & fleece folds
    const avgCrease = creaseCount[i] > 0 ? creaseScore[i] / creaseCount[i] : 0;
    const cavityDark = Math.min(0.45, avgCrease * 1.45);

    // Subtle anatomical AO (under-belly darker, dorsal back sunlit)
    const verticalAo = 0.72 + Math.min(1, yNorm * 1.2) * 0.28 + Math.max(0, ny) * 0.1;

    // Lower legs & hooves gently blend toward darker face/hoof tone
    const legMix = yNorm < 0.24 ? Math.pow(1 - yNorm / 0.24, 1.4) * 0.65 : 0;

    tmpColor.copy(coatColor).lerp(faceColor, legMix);
    tmpColor.lerp(shadowColor, cavityDark);
    tmpColor.multiplyScalar(Math.min(1.08, verticalAo));

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

export function GlbSheepModel({
  url,
  coatColorHex = '#f2ede1',
  faceColorHex = '#2d2622',
  wireframe = false,
  onBodyClick,
}: GlbSheepModelProps) {
  const { scene } = useGLTF(url);
  const groupRef = useRef<THREE.Group>(null);
  const woolTex = useMemo(() => getWoolTextures(), []);

  const normalizedScene = useMemo(() => {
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

        if (!hasTexture) {
          enhanceUntexturedGeometry(geo, coatColorHex, faceColorHex);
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
          // Full-color PBR textured .GLB (Microsoft TRELLIS.2 / Hunyuan3D-2.1 / Tripo3D / Meshy):
          // Preserve exact photographic eyes, face markings, and wool textures!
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

    return clone;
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

  return (
    <group ref={groupRef}>
      <primitive
        object={normalizedScene}
        onClick={(e: { stopPropagation: () => void }) => {
          e.stopPropagation();
          onBodyClick?.();
        }}
      />
    </group>
  );
}
