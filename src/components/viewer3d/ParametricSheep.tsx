import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Sheep } from '../../types/sheep';
import { getBreedProfile } from '../../utils/breeds';
import { getPregnancyInfo } from '../../utils/formatters';
import {
  createTaperedHornGeometry,
  getEarTagTexture,
  getFaceSkinTextures,
  getHornTextures,
  getSheepIrisTexture,
  getWoolTextures,
} from './proceduralTextures';
import {
  createAnatomicalNeckGeometry,
  createAnatomicalSheepBodyGeometry,
  createAnatomicalSheepHeadGeometry,
  createFatTailGeometry,
  createHoofToeGeometry,
  createSculptedEarGeometry,
  createSculptedLimbGeometry,
  createWoollyLegSleeveGeometry,
} from './sheepGeometry';

export type SheepAnimationMode = 'idle' | 'walk' | 'graze';

interface ParametricSheepProps {
  sheep: Sheep;
  animationMode?: SheepAnimationMode;
  wireframe?: boolean;
  onBodyClick?: () => void;
}

interface LegRefs {
  hip: THREE.Group | null;
  knee: THREE.Group | null;
}

/**
 * Film-grade procedural 3D sheep built from continuous sculpted anatomical meshes:
 *  - Seamless 3D wool-displaced torso + outer translucent fuzzy wool shell + MeshPhysicalMaterial wool sheen
 *  - Seamless sculpted Roman-nose ovine skull-to-snout head + animated chewing jaw + glossy amber iris eyes + blinking eyelids
 *  - Sculpted curved leaf ears + official printed Turkish yellow ear tag + tapered ribbed spiral ram horns
 *  - Multi-joint sculpted limbs (upper leg -> knee/hock -> cannon bone -> dewclaws -> curved cloven hooves)
 *  - Smooth transitions between 'idle' (breathing/chewing/blinking/flicks), 'walk' (4-beat gait), and 'graze'
 */
export function ParametricSheep({
  sheep,
  animationMode = 'idle',
  wireframe = false,
  onBodyClick,
}: ParametricSheepProps) {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const ribcageRef = useRef<THREE.Group>(null);
  const neckRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const jawRef = useRef<THREE.Group>(null);
  const leftEarRef = useRef<THREE.Group>(null);
  const rightEarRef = useRef<THREE.Group>(null);
  const leftLidRef = useRef<THREE.Group>(null);
  const rightLidRef = useRef<THREE.Group>(null);
  const leftLowerLidRef = useRef<THREE.Group>(null);
  const rightLowerLidRef = useRef<THREE.Group>(null);
  const leftEyeBallRef = useRef<THREE.Group>(null);
  const rightEyeBallRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Group>(null);

  const legsRef = useRef<[LegRefs, LegRefs, LegRefs, LegRefs]>([
    { hip: null, knee: null },
    { hip: null, knee: null },
    { hip: null, knee: null },
    { hip: null, knee: null },
  ]);

  const attentionTimerRef = useRef(0);
  const blendRef = useRef({ walk: 0, graze: 0 });

  const weight = sheep.weight_stats?.latest_weight_kg ?? sheep.birth_weight_kg ?? 65;
  const bcs = sheep.bcs_score || 3.2;
  const breed = useMemo(() => getBreedProfile(sheep.breed), [sheep.breed]);
  const pregnancy = useMemo(() => getPregnancyInfo(sheep), [sheep]);

  // Age & biological morphology traits derived strictly from the entered sheep record
  const ageMonths = useMemo(() => {
    if (!sheep.birth_date) return 18;
    const born = new Date(sheep.birth_date).getTime();
    if (Number.isNaN(born)) return 18;
    return Math.max(0, (Date.now() - born) / (1000 * 60 * 60 * 24 * 30.44));
  }, [sheep.birth_date]);

  const isLamb = ageMonths < 5.5 || weight < 28;
  const isRam = sheep.gender === 'male';
  const woolVol = Math.max(0.65, Math.min(1.25, breed.woolVolume));

  const scaleFactor = useMemo(() => {
    const clamped = Math.max(12, Math.min(140, weight));
    return 0.66 + ((clamped - 12) / 128) * 0.5;
  }, [weight]);

  const girthScale = useMemo(() => {
    return 0.87 + ((Math.max(1, Math.min(5, bcs)) - 1) / 4) * 0.27;
  }, [bcs]);

  // Breed + gender + age + wool anatomical proportions
  const bodyWidth = girthScale * breed.bodyWidthScale * (isRam ? 1.05 : 0.98) * (0.88 + woolVol * 0.12);
  const bodyHeight = (0.94 + woolVol * 0.08) * (isRam ? 1.03 : 0.99);
  const bodyLength = breed.bodyLengthScale * (isLamb ? 0.92 : 1.0);
  const legScale = breed.legLengthScale * (isLamb ? 1.08 : 1.0);
  const headScale = (isRam ? 1.06 : 0.95) * (isLamb ? 1.13 : 1.0);
  const neckScaleX = (isRam ? 1.16 : 0.92) * (0.86 + woolVol * 0.14);
  const neckScaleY = (isRam ? 1.12 : 0.94) * (0.88 + woolVol * 0.12);
  const hornScale = isLamb ? 0.44 : isRam ? 1.0 : 0.62;
  const pregFactor =
    pregnancy.isPregnant && !isRam
      ? 0.55 + ((pregnancy.progressPct ?? 65) / 100) * 0.45
      : 0;

  // Exact ground-contact vertical coordinates (hoof sole stays flush at y=0 for every breed/legLength!)
  const bodyBaseY = 0.26 + 0.72 * legScale;
  const frontHipY = 0.66 * legScale + 0.056;
  const backHipY = 0.68 * legScale + 0.056;
  const frontKneeY = -0.34 * legScale;
  const backKneeY = -0.36 * legScale;
  const hoofY = -0.32 * legScale - 0.056;

  const coatHex = sheep.coat_color_hex || breed.defaultCoatHex || '#f4f0e6';
  const faceHex = sheep.face_color_hex || breed.defaultFaceHex || '#2d2622';

  // Authentic Anatolian dark eye-ring / muzzle / ear-tip markings on spotted white-faced breeds
  const showSpottedFace = useMemo(() => {
    if (breed.facePattern !== 'spotted') return false;
    const c = new THREE.Color(faceHex);
    const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    return lum > 0.42;
  }, [breed.facePattern, faceHex]);

  const spotHex = '#2a2422';
  const woolTex = useMemo(() => getWoolTextures(), []);
  const faceTex = useMemo(() => getFaceSkinTextures(), []);
  const hornTex = useMemo(() => getHornTextures(), []);
  const irisTex = useMemo(() => getSheepIrisTexture(), []);
  const earTagTex = useMemo(() => getEarTagTexture(sheep.ear_tag), [sheep.ear_tag]);

  const sheenHex = useMemo(() => {
    const c = new THREE.Color(coatHex);
    c.offsetHSL(0, -0.08, 0.1);
    return `#${c.getHexString()}`;
  }, [coatHex]);

  // Continuous sculpted anatomical geometries (memoized once)
  const geometries = useMemo(
    () => ({
      bodyCore: createAnatomicalSheepBodyGeometry(0.032),
      bodyFuzz: createAnatomicalSheepBodyGeometry(0.045),
      neck: createAnatomicalNeckGeometry(),
      head: createAnatomicalSheepHeadGeometry(),
      leftEar: createSculptedEarGeometry(1),
      rightEar: createSculptedEarGeometry(-1),
      leftHorn: createTaperedHornGeometry(1),
      rightHorn: createTaperedHornGeometry(-1),
      fatTail: createFatTailGeometry(),
      legSleeveFront: createWoollyLegSleeveGeometry(0.28, 0.125, 0.068),
      legSleeveBack: createWoollyLegSleeveGeometry(0.31, 0.145, 0.072),
      upperLegFront: createSculptedLimbGeometry(0.32, 0.088, 0.062, 0.052, 0.012),
      upperLegBack: createSculptedLimbGeometry(0.34, 0.098, 0.066, 0.052, -0.024),
      lowerLeg: createSculptedLimbGeometry(0.32, 0.048, 0.036, 0.039, 0.008),
      hoofToe: createHoofToeGeometry(),
    }),
    []
  );

  // Anatomical leg rig anchor positions synced to breed frame width, length & leg height
  const legSpreadX = 0.205 * Math.min(1.12, Math.max(0.92, bodyWidth));
  const frontLegZ = 0.39 * bodyLength;
  const backLegZ = -0.44 * bodyLength;

  const legConfigs: Array<{
    pos: [number, number, number];
    isFront: boolean;
    phase: number;
  }> = useMemo(
    () => [
      { pos: [legSpreadX, frontHipY, frontLegZ], isFront: true, phase: Math.PI * 0.5 }, // Front-Left
      { pos: [-legSpreadX, frontHipY, frontLegZ], isFront: true, phase: Math.PI * 1.5 }, // Front-Right
      { pos: [legSpreadX + 0.01, backHipY, backLegZ], isFront: false, phase: 0 }, // Back-Left
      { pos: [-(legSpreadX + 0.01), backHipY, backLegZ], isFront: false, phase: Math.PI }, // Back-Right
    ],
    [legSpreadX, frontHipY, backHipY, frontLegZ, backLegZ]
  );

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();

    const targetWalk = animationMode === 'walk' ? 1 : 0;
    const targetGraze = animationMode === 'graze' ? 1 : 0;
    blendRef.current.walk = THREE.MathUtils.lerp(blendRef.current.walk, targetWalk, dt * 4.5);
    blendRef.current.graze = THREE.MathUtils.lerp(blendRef.current.graze, targetGraze, dt * 3.2);

    const wWalk = blendRef.current.walk;
    const wGraze = blendRef.current.graze;
    const wIdle = Math.max(0, 1 - wWalk - wGraze);

    if (attentionTimerRef.current > 0) {
      attentionTimerRef.current = Math.max(0, attentionTimerRef.current - dt);
    }
    const attention = Math.sin(Math.min(1, attentionTimerRef.current) * Math.PI);

    // 1. REALISTIC ASYMMETRIC RESPIRATION (~22 breaths/min)
    const breathWave = Math.pow(0.5 + 0.5 * Math.sin(t * 2.35), 1.6);
    if (ribcageRef.current) {
      const expandX = bodyWidth * (1 + breathWave * 0.024);
      const expandY = bodyHeight * (1 + breathWave * 0.014);
      const expandZ = bodyLength * (1 + breathWave * 0.008);
      ribcageRef.current.scale.set(expandX, expandY, expandZ);
    }

    // 2. BODY MOTION
    const walkCycle = t * 4.6;
    if (bodyRef.current) {
      const idleWeightShiftX = Math.sin(t * 0.42) * 0.012;
      const idleRoll = Math.sin(t * 0.42) * 0.011;

      const walkBobY = Math.abs(Math.sin(walkCycle)) * 0.036;
      const walkRoll = Math.sin(walkCycle) * 0.036;
      const walkPitch = Math.cos(walkCycle * 2) * 0.017;

      const grazePitch = 0.095;

      bodyRef.current.position.y = bodyBaseY + walkBobY * wWalk - 0.025 * wGraze;
      bodyRef.current.position.x = idleWeightShiftX * wIdle;
      bodyRef.current.rotation.z = idleRoll * wIdle + walkRoll * wWalk;
      bodyRef.current.rotation.x = walkPitch * wWalk + grazePitch * wGraze;
    }

    // 3. NECK & HEAD ANIMATION (curious scan, walk nod, grazing dip & look-up cycle)
    const grazeCycleVal = (t * 0.55) % 11;
    const grazeHeadDownFactor =
      grazeCycleVal < 7.8
        ? 1
        : grazeCycleVal < 8.6
        ? 1 - (grazeCycleVal - 7.8) / 0.8
        : grazeCycleVal < 10.2
        ? 0
        : (grazeCycleVal - 10.2) / 0.8;
    const smoothGrazeDip = wGraze * grazeHeadDownFactor;

    if (neckRef.current) {
      const idleNeckPitch = Math.sin(t * 0.65) * 0.04;
      const idleNeckYaw = Math.sin(t * 0.35) * 0.09 + Math.sin(t * 0.82) * 0.04;
      const walkNeckPitch = Math.sin(walkCycle * 2 - 0.4) * 0.06 + 0.07;
      const grazeNeckPitch = 1.04 + Math.sin(t * 2.4) * 0.045;
      const grazeNeckYaw = Math.sin(t * 0.9) * 0.24;

      neckRef.current.rotation.x =
        idleNeckPitch * wIdle +
        walkNeckPitch * wWalk +
        grazeNeckPitch * smoothGrazeDip +
        (wGraze - smoothGrazeDip) * -0.05;
      neckRef.current.rotation.y =
        idleNeckYaw * wIdle +
        Math.sin(walkCycle) * 0.035 * wWalk +
        grazeNeckYaw * smoothGrazeDip +
        attention * 0.24;
    }

    if (headRef.current) {
      const idleHeadYaw = Math.sin(t * 0.52 + 1.1) * 0.14 + Math.cos(t * 0.27) * 0.07;
      const idleHeadPitch = Math.sin(t * 0.78) * 0.045;
      const idleHeadTilt = Math.sin(t * 0.41) * 0.055;
      const walkHeadPitch = -Math.sin(walkCycle * 2 - 0.6) * 0.045;
      const grazeNibblePitch = 0.26 + Math.sin(t * 6.5) * 0.05;

      headRef.current.rotation.y =
        idleHeadYaw * (wIdle + (wGraze - smoothGrazeDip)) + attention * 0.32;
      headRef.current.rotation.x =
        idleHeadPitch * wIdle +
        walkHeadPitch * wWalk +
        grazeNibblePitch * smoothGrazeDip -
        attention * 0.08;
      headRef.current.rotation.z = idleHeadTilt * wIdle + attention * 0.08;
    }

    // 4. REALISTIC RUMINATION / CHEWING JAW
    if (jawRef.current) {
      const chewBurst = Math.sin(t * 0.45) > -0.25 || smoothGrazeDip > 0.5 ? 1 : 0;
      const chewFreq = smoothGrazeDip > 0.5 ? 9.5 : 5.4;
      const chewOpen = chewBurst * (0.5 + 0.5 * Math.sin(t * chewFreq)) * (0.075 + smoothGrazeDip * 0.045);
      const chewSide = chewBurst * Math.sin(t * chewFreq * 0.5) * 0.01;
      jawRef.current.rotation.x = chewOpen;
      jawRef.current.position.x = chewSide;
    }

    // 5. NATURAL EYELID BLINKING + SUBTLE LIVING EYE GLANCE (Saccades)
    const blinkCycle = t % 4.5;
    let blinkAmount = 0;
    if (blinkCycle > 4.24 && blinkCycle < 4.44) {
      blinkAmount = Math.sin(((blinkCycle - 4.24) / 0.2) * Math.PI);
    } else if (t % 13.7 > 13.35 && t % 13.7 < 13.53) {
      blinkAmount = Math.sin((((t % 13.7) - 13.35) / 0.18) * Math.PI);
    }
    if (leftLidRef.current && rightLidRef.current) {
      // Upper eyelid rotates smoothly downward over eyeball to close
      const upperRotX = -0.78 + blinkAmount * 0.98;
      leftLidRef.current.rotation.x = upperRotX;
      rightLidRef.current.rotation.x = upperRotX;
    }
    if (leftLowerLidRef.current && rightLowerLidRef.current) {
      const lowerRotX = 0.62 - blinkAmount * 0.42;
      leftLowerLidRef.current.rotation.x = lowerRotX;
      rightLowerLidRef.current.rotation.x = lowerRotX;
    }
    if (leftEyeBallRef.current && rightEyeBallRef.current) {
      // Subtle organic eye scanning / saccadic micro-glances
      const glanceYaw = Math.sin(t * 0.62) * 0.11 + Math.sin(t * 1.9) * 0.03;
      const glancePitch = Math.sin(t * 0.48 + 0.5) * 0.06;
      leftEyeBallRef.current.rotation.y = glanceYaw;
      leftEyeBallRef.current.rotation.x = glancePitch;
      rightEyeBallRef.current.rotation.y = glanceYaw;
      rightEyeBallRef.current.rotation.x = glancePitch;
    }

    // 6. INDEPENDENT EAR FLICKS & SWIVELS
    const leftFlickCycle = t % 5.9;
    const leftFlick =
      leftFlickCycle > 5.55 && leftFlickCycle < 5.8
        ? Math.sin(((leftFlickCycle - 5.55) / 0.25) * Math.PI * 2) * 0.28
        : 0;
    const rightFlickCycle = (t + 2.6) % 7.3;
    const rightFlick =
      rightFlickCycle > 6.95 && rightFlickCycle < 7.2
        ? Math.sin(((rightFlickCycle - 6.95) / 0.25) * Math.PI * 2) * 0.32
        : 0;

    if (leftEarRef.current && rightEarRef.current) {
      const baseDroop = breed.earDroop;
      leftEarRef.current.rotation.z = -baseDroop + Math.sin(t * 1.1) * 0.045 + leftFlick + attention * 0.22;
      leftEarRef.current.rotation.y = 0.16 + Math.sin(t * 0.7) * 0.07;

      rightEarRef.current.rotation.z = baseDroop - Math.sin(t * 1.0 + 0.8) * 0.045 - rightFlick - attention * 0.22;
      rightEarRef.current.rotation.y = -0.16 - Math.sin(t * 0.65) * 0.07;
    }

    // 7. TAIL SWAY & FLICK
    if (tailRef.current) {
      const tailFlickCycle = t % 6.4;
      const tailFlick =
        tailFlickCycle > 5.9 && tailFlickCycle < 6.3
          ? Math.sin(((tailFlickCycle - 5.9) / 0.4) * Math.PI * 3) * 0.22
          : 0;
      const walkTailSwing = Math.sin(walkCycle) * 0.13 * wWalk;
      tailRef.current.rotation.z = Math.sin(t * 1.4) * 0.05 + tailFlick + walkTailSwing;
      tailRef.current.rotation.x = 0.12 + Math.abs(Math.sin(walkCycle)) * 0.07 * wWalk;
    }

    // 8. ARTICULATED 4-BEAT QUADRUPED LEG GAIT
    for (let i = 0; i < 4; i++) {
      const rig = legsRef.current[i];
      const cfg = legConfigs[i];
      if (!rig.hip || !rig.knee) continue;

      const phase = walkCycle + cfg.phase;
      const stride = Math.sin(phase);
      const lift = Math.max(0, Math.cos(phase));

      const walkHipAngle = stride * 0.38;
      const walkKneeAngle = cfg.isFront ? lift * 0.58 : -lift * 0.48;

      const grazeHipOffset = cfg.isFront ? (i === 0 ? -0.11 : 0.08) : 0.04;
      const idleMicroShift = Math.sin(t * 0.42 + i) * 0.012;

      rig.hip.rotation.x = walkHipAngle * wWalk + grazeHipOffset * wGraze + idleMicroShift * wIdle;
      rig.knee.rotation.x = walkKneeAngle * wWalk + (cfg.isFront ? 0.03 : -0.05) * (1 - wWalk);
    }
  });

  const hoofColor = '#1a1715';

  return (
    <group
      ref={rootRef}
      scale={[scaleFactor, scaleFactor, scaleFactor]}
      position={[0, 0, 0]}
      onClick={(e) => {
        e.stopPropagation();
        attentionTimerRef.current = 1.0;
        onBodyClick?.();
      }}
    >
      {/* MAIN BODY GROUP */}
      <group ref={bodyRef} position={[0, bodyBaseY, 0]}>
        {/* SEAMLESS SCULPTED ANATOMICAL FLEECE TORSO + OUTER FUZZ SHELL */}
        <group ref={ribcageRef}>
          {/* Inner continuous 3D-displaced fleece mesh */}
          <mesh geometry={geometries.bodyCore} castShadow receiveShadow>
            <meshStandardMaterial
              color={coatHex}
              map={woolTex.map}
              bumpMap={woolTex.bumpMap}
              bumpScale={0.045 + woolVol * 0.032}
              roughnessMap={woolTex.roughnessMap}
              roughness={woolVol < 0.8 ? 0.84 : 0.93}
              metalness={0.0}
              wireframe={wireframe}
            />
          </mesh>

          {/* Subtle crisp micro-wool edge rim (scaled by breed wool thickness: lush on Merinos, sleek on Dorper) */}
          {!wireframe && woolVol > 0.76 && (
            <mesh
              geometry={geometries.bodyFuzz}
              scale={[1 + woolVol * 0.015, 1 + woolVol * 0.015, 1 + woolVol * 0.012]}
            >
              <meshStandardMaterial
                color={sheenHex}
                map={woolTex.map}
                alphaMap={woolTex.fuzzAlphaMap}
                transparent
                opacity={Math.min(0.28, (woolVol - 0.65) * 0.42)}
                depthWrite={false}
                roughness={0.95}
                side={THREE.FrontSide}
              />
            </mesh>
          )}

          {/* Visible anatomical pregnant belly expansion for pregnant ewes (scales with gestation progress!) */}
          {pregFactor > 0 && (
            <mesh
              position={[0, -0.145 - pregFactor * 0.025, -0.09]}
              scale={[0.42 + pregFactor * 0.075, 0.25 + pregFactor * 0.055, 0.44 + pregFactor * 0.05]}
              castShadow
              receiveShadow
            >
              <sphereGeometry args={[1, 24, 20]} />
              <meshStandardMaterial
                color={coatHex}
                map={woolTex.map}
                bumpMap={woolTex.bumpMap}
                bumpScale={0.052}
                roughnessMap={woolTex.roughnessMap}
                roughness={0.93}
                wireframe={wireframe}
              />
            </mesh>
          )}

          {/* Subtle anatomical ewe udder (tucked cleanly between rear thighs, fuller when pregnant) */}
          {!isRam && !isLamb && (
            <group
              position={[0, -0.32 - pregFactor * 0.018, -0.36]}
              scale={1 + pregFactor * 0.28}
            >
              <mesh scale={[0.105, 0.075, 0.115]} castShadow>
                <sphereGeometry args={[1, 16, 14]} />
                <meshStandardMaterial color="#e8c8be" roughness={0.72} wireframe={wireframe} />
              </mesh>
              <mesh position={[0.042, -0.068, 0.015]} rotation={[0.15, 0, -0.12]}>
                <capsuleGeometry args={[0.012, 0.024, 6, 10]} />
                <meshStandardMaterial color="#dfb4a8" roughness={0.68} wireframe={wireframe} />
              </mesh>
              <mesh position={[-0.042, -0.068, 0.015]} rotation={[0.15, 0, 0.12]}>
                <capsuleGeometry args={[0.012, 0.024, 6, 10]} />
                <meshStandardMaterial color="#dfb4a8" roughness={0.68} wireframe={wireframe} />
              </mesh>
            </group>
          )}
        </group>

        {/* ANIMATED TAIL (Sculpted Bi-Lobed Anatolian Fat-Tail vs Slender Thin-Tail) */}
        <group ref={tailRef} position={[0, 0.04, -0.71 * bodyLength]}>
          {sheep.tail_type === 'fat' ? (
            <mesh geometry={geometries.fatTail} castShadow receiveShadow>
              <meshStandardMaterial
                color={coatHex}
                map={woolTex.map}
                bumpMap={woolTex.bumpMap}
                bumpScale={0.048}
                roughness={0.94}
                wireframe={wireframe}
              />
            </mesh>
          ) : (
            <mesh position={[0, -0.18, -0.04]} rotation={[0.28, 0, 0]} castShadow receiveShadow>
              <capsuleGeometry args={[0.042, 0.31, 10, 16]} />
              <meshStandardMaterial
                color={coatHex}
                map={woolTex.map}
                bumpMap={woolTex.bumpMap}
                bumpScale={0.038}
                roughness={0.93}
                wireframe={wireframe}
              />
            </mesh>
          )}
        </group>

        {/* ARTICULATED SEAMLESS NECK (Thicker muscular arch on rams, refined on ewes) */}
        <group ref={neckRef} position={[0, 0.08, 0.52 * bodyLength]}>
          <mesh
            geometry={geometries.neck}
            scale={[neckScaleX, neckScaleY, 1]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              color={coatHex}
              map={woolTex.map}
              bumpMap={woolTex.bumpMap}
              bumpScale={0.036 + woolVol * 0.022}
              roughnessMap={woolTex.roughnessMap}
              roughness={woolVol < 0.8 ? 0.84 : 0.94}
              wireframe={wireframe}
            />
          </mesh>

          {/* ARTICULATED SEAMLESS SCULPTED OVINE HEAD */}
          <group
            ref={headRef}
            position={[0, 0.3, 0.36]}
            scale={[headScale, headScale, headScale]}
          >
            {/* Continuous sculpted skull-to-soft-muzzle ovine head mesh */}
            <mesh geometry={geometries.head} castShadow receiveShadow>
              <meshStandardMaterial
                color={faceHex}
                map={faceTex.map}
                bumpMap={faceTex.bumpMap}
                bumpScale={0.022}
                roughness={0.76}
                wireframe={wireframe}
              />
            </mesh>

            {/* Breed-driven forehead/crown wool cap hugging the skull organically (lush on Merinos, absent on Suffolk/Dorper) */}
            {breed.foreheadWool > 0.1 && (
              <mesh
                position={[0, 0.102, -0.025 + breed.foreheadWool * 0.02]}
                scale={[
                  0.118 + breed.foreheadWool * 0.034,
                  0.042 + breed.foreheadWool * 0.024,
                  0.125 + breed.foreheadWool * 0.042,
                ]}
                castShadow
              >
                <sphereGeometry args={[1, 20, 16]} />
                <meshStandardMaterial
                  color={coatHex}
                  map={woolTex.map}
                  bumpMap={woolTex.bumpMap}
                  bumpScale={0.042}
                  roughness={0.94}
                  wireframe={wireframe}
                />
              </mesh>
            )}

            {/* Smooth Merinos brow forelock blending naturally down over the upper forehead */}
            {breed.foreheadWool >= 0.85 && (
              <mesh
                position={[0, 0.092, 0.078]}
                rotation={[0.28, 0, 0]}
                scale={[0.092 * breed.foreheadWool, 0.036 * breed.foreheadWool, 0.072 * breed.foreheadWool]}
                castShadow
              >
                <sphereGeometry args={[1, 16, 14]} />
                <meshStandardMaterial
                  color={coatHex}
                  map={woolTex.map}
                  bumpMap={woolTex.bumpMap}
                  bumpScale={0.04}
                  roughness={0.94}
                  wireframe={wireframe}
                />
              </mesh>
            )}

            {/* Woolly cheek/jaw bridge tufts blending head seamlessly into neck fleece */}
            {breed.foreheadWool > 0.15 && (
              <>
                <mesh
                  position={[0.096, 0.008, -0.072]}
                  scale={[
                    0.072 + breed.foreheadWool * 0.032,
                    0.078 + breed.foreheadWool * 0.028,
                    0.095 + breed.foreheadWool * 0.03,
                  ]}
                  castShadow
                >
                  <sphereGeometry args={[1, 16, 14]} />
                  <meshStandardMaterial
                    color={coatHex}
                    map={woolTex.map}
                    bumpMap={woolTex.bumpMap}
                    bumpScale={0.035}
                    roughness={0.94}
                    wireframe={wireframe}
                  />
                </mesh>
                <mesh
                  position={[-0.096, 0.008, -0.072]}
                  scale={[
                    0.072 + breed.foreheadWool * 0.032,
                    0.078 + breed.foreheadWool * 0.028,
                    0.095 + breed.foreheadWool * 0.03,
                  ]}
                  castShadow
                >
                  <sphereGeometry args={[1, 16, 14]} />
                  <meshStandardMaterial
                    color={coatHex}
                    map={woolTex.map}
                    bumpMap={woolTex.bumpMap}
                    bumpScale={0.035}
                    roughness={0.94}
                    wireframe={wireframe}
                  />
                </mesh>
              </>
            )}

            {/* Authentic Anatolian dark spotted eye-ring & muzzle markings (Kangal, Akkaraman, Sakız, Bafra, Dağlıç) */}
            {showSpottedFace && !wireframe && (
              <>
                <mesh
                  position={[0.114, 0.041, 0.124]}
                  rotation={[0.04, 0.86, 0]}
                  scale={[0.048, 0.038, 0.022]}
                >
                  <sphereGeometry args={[1, 14, 12]} />
                  <meshStandardMaterial
                    color={spotHex}
                    map={faceTex.map}
                    roughness={0.82}
                    transparent
                    opacity={0.86}
                  />
                </mesh>
                <mesh
                  position={[-0.114, 0.041, 0.124]}
                  rotation={[0.04, -0.86, 0]}
                  scale={[0.048, 0.038, 0.022]}
                >
                  <sphereGeometry args={[1, 14, 12]} />
                  <meshStandardMaterial
                    color={spotHex}
                    map={faceTex.map}
                    roughness={0.82}
                    transparent
                    opacity={0.86}
                  />
                </mesh>
                {/* Soft charcoal muzzle/nose-tip marking */}
                <mesh position={[0, -0.09, 0.365]} scale={[0.078, 0.056, 0.052]}>
                  <sphereGeometry args={[1, 16, 14]} />
                  <meshStandardMaterial
                    color={spotHex}
                    map={faceTex.map}
                    roughness={0.82}
                    transparent
                    opacity={0.78}
                  />
                </mesh>
              </>
            )}

            {/* Subtle flush ovine nose pad (soft rosy-gray on light-faced breeds, dark slate on black/spotted faces) & nostrils */}
            <mesh position={[0, -0.094, 0.396]} scale={[0.054, 0.034, 0.024]}>
              <sphereGeometry args={[1, 16, 16]} />
              <meshStandardMaterial
                color={showSpottedFace ? '#2c2524' : faceHex === '#e7dac9' || faceHex === '#ebdfd0' || faceHex === '#ebdfd1' || faceHex === '#eee3d6' ? '#b8948a' : '#3a2f2d'}
                roughness={0.42}
                metalness={0.04}
                wireframe={wireframe}
              />
            </mesh>
            {/* Subtle philtrum lip cleft */}
            <mesh position={[0, -0.114, 0.405]} scale={[0.006, 0.02, 0.012]}>
              <boxGeometry args={[1, 1, 1]} />
              <meshStandardMaterial color="#3b2b29" roughness={0.6} />
            </mesh>
            <mesh
              position={[0.03, -0.091, 0.409]}
              rotation={[0.1, 0.42, -0.22]}
              scale={[0.013, 0.02, 0.008]}
            >
              <sphereGeometry args={[1, 10, 10]} />
              <meshStandardMaterial color="#1f1716" roughness={0.35} />
            </mesh>
            <mesh
              position={[-0.03, -0.091, 0.409]}
              rotation={[0.1, -0.42, 0.22]}
              scale={[0.013, 0.02, 0.008]}
            >
              <sphereGeometry args={[1, 10, 10]} />
              <meshStandardMaterial color="#1f1716" roughness={0.35} />
            </mesh>

            {/* ANIMATED LOWER JAW (Rumination / Chewing!) */}
            <group ref={jawRef} position={[0, -0.092, 0.14]}>
              <mesh
                position={[0, -0.03, 0.12]}
                rotation={[0.32, 0, 0]}
                scale={[0.072, 0.045, 0.16]}
                castShadow
              >
                <capsuleGeometry args={[0.72, 0.85, 10, 14]} />
                <meshStandardMaterial
                  color={faceHex}
                  map={faceTex.map}
                  bumpMap={faceTex.bumpMap}
                  bumpScale={0.012}
                  roughness={0.78}
                  wireframe={wireframe}
                />
              </mesh>
            </group>

            {/* NATURAL DEEP-SET ANATOMICAL 3D SHEEP EYES (Warm Hazel-Amber Iris + Horizontal Pupil + Almond Blinking Eyelids) */}
            {([1, -1] as const).map((side) => (
              <group
                key={side}
                position={[0.118 * side, 0.044, 0.124]}
                rotation={[0.04, side * 0.86, 0]}
              >
                {/* Sculpted dark orbital eye socket / tear-duct rim */}
                <mesh position={[0, 0, -0.005]} scale={[1.22, 0.96, 0.72]}>
                  <torusGeometry args={[0.0275, 0.0072, 12, 24]} />
                  <meshStandardMaterial color="#1c1614" roughness={0.68} />
                </mesh>

                {/* Animated Eyeball Assembly (tracks & glances subtly) */}
                <group ref={side === 1 ? leftEyeBallRef : rightEyeBallRef}>
                  {/* Warm natural sclera eyeball */}
                  <mesh>
                    <sphereGeometry args={[0.027, 22, 20]} />
                    <meshStandardMaterial color="#dcd4c5" roughness={0.2} metalness={0.04} />
                  </mesh>

                  {/* Outward-facing dark hazel-amber striated iris + horizontal rectangular sheep pupil */}
                  <mesh position={[0, 0, 0.0225]} scale={[1.05, 0.96, 0.44]}>
                    <sphereGeometry args={[0.0195, 22, 18, 0, Math.PI * 2, 0, Math.PI * 0.52]} />
                    <meshStandardMaterial
                      map={irisTex}
                      transparent
                      roughness={0.09}
                      metalness={0.08}
                      emissive="#2b1b08"
                      emissiveIntensity={0.06}
                    />
                  </mesh>

                  {/* Crisp flat-aligned iris disc right on cornea front */}
                  <mesh position={[0, 0, 0.0276]}>
                    <circleGeometry args={[0.019, 28]} />
                    <meshStandardMaterial
                      map={irisTex}
                      transparent
                      roughness={0.07}
                      metalness={0.1}
                      emissive="#2e1d0a"
                      emissiveIntensity={0.06}
                    />
                  </mesh>

                  {/* Subtle wet cornea catchlight dot */}
                  <mesh position={[-0.0065 * side, 0.007, 0.0286]}>
                    <circleGeometry args={[0.0036, 12]} />
                    <meshBasicMaterial color="#ffffff" transparent opacity={0.85} />
                  </mesh>
                </group>

                {/* Articulated Upper Eyelid + Eyelash Fringe */}
                <group ref={side === 1 ? leftLidRef : rightLidRef} rotation={[-0.78, 0, 0]}>
                  <mesh scale={[1.06, 1.04, 1.06]}>
                    <sphereGeometry args={[0.0295, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
                    <meshStandardMaterial
                      color={showSpottedFace ? spotHex : faceHex}
                      map={faceTex.map}
                      roughness={0.78}
                      side={THREE.DoubleSide}
                    />
                  </mesh>
                  {/* Delicate upper eyelash rim */}
                  <mesh
                    position={[0, 0.001, 0.0302]}
                    rotation={[0.35, 0, 0]}
                    scale={[1.05, 0.3, 0.4]}
                  >
                    <torusGeometry args={[0.02, 0.0028, 6, 16, Math.PI]} />
                    <meshStandardMaterial color="#141110" roughness={0.85} />
                  </mesh>
                </group>

                {/* Articulated Lower Eyelid */}
                <group ref={side === 1 ? leftLowerLidRef : rightLowerLidRef} rotation={[0.62, 0, 0]}>
                  <mesh rotation={[Math.PI, 0, 0]} scale={[1.04, 1.02, 1.04]}>
                    <sphereGeometry args={[0.029, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42]} />
                    <meshStandardMaterial
                      color={showSpottedFace ? spotHex : faceHex}
                      map={faceTex.map}
                      roughness={0.78}
                      side={THREE.DoubleSide}
                    />
                  </mesh>
                </group>
              </group>
            ))}

            {/* SCULPTED BREED-SIZED LEAF EARS + PRINTED OFFICIAL YELLOW EAR TAG */}
            <group
              ref={leftEarRef}
              position={[0.125, 0.055, -0.02]}
              rotation={[0.08, 0.16, -breed.earDroop]}
              scale={[breed.earLength, 0.92 + breed.earLength * 0.08, breed.earLength]}
            >
              <mesh geometry={geometries.leftEar} castShadow>
                <meshStandardMaterial
                  color={faceHex}
                  map={faceTex.map}
                  bumpMap={faceTex.bumpMap}
                  bumpScale={0.012}
                  roughness={0.78}
                  side={THREE.DoubleSide}
                  wireframe={wireframe}
                />
              </mesh>
              {showSpottedFace && !wireframe && (
                <mesh position={[0.165, -0.024, 0]} scale={[0.048, 0.012, 0.042]}>
                  <sphereGeometry args={[1, 10, 8]} />
                  <meshStandardMaterial color={spotHex} roughness={0.84} transparent opacity={0.82} />
                </mesh>
              )}
              {/* Official Yellow Turkish Ministry Ear Tag with actual tag printed */}
              <mesh
                position={[0.095, -0.048, 0.022]}
                rotation={[0.12, 0.15, breed.earDroop]}
                scale={[1 / breed.earLength, 1 / (0.92 + breed.earLength * 0.08), 1 / breed.earLength]}
                castShadow
              >
                <boxGeometry args={[0.078, 0.088, 0.009]} />
                <meshStandardMaterial map={earTagTex} roughness={0.34} metalness={0.04} />
              </mesh>
            </group>

            <group
              ref={rightEarRef}
              position={[-0.125, 0.055, -0.02]}
              rotation={[0.08, -0.16, breed.earDroop]}
              scale={[breed.earLength, 0.92 + breed.earLength * 0.08, breed.earLength]}
            >
              <mesh geometry={geometries.rightEar} castShadow>
                <meshStandardMaterial
                  color={faceHex}
                  map={faceTex.map}
                  bumpMap={faceTex.bumpMap}
                  bumpScale={0.012}
                  roughness={0.78}
                  side={THREE.DoubleSide}
                  wireframe={wireframe}
                />
              </mesh>
              {showSpottedFace && !wireframe && (
                <mesh position={[-0.165, -0.024, 0]} scale={[0.048, 0.012, 0.042]}>
                  <sphereGeometry args={[1, 10, 8]} />
                  <meshStandardMaterial color={spotHex} roughness={0.84} transparent opacity={0.82} />
                </mesh>
              )}
            </group>

            {/* TAPERED RIBBED SPIRAL RAM HORNS (scaled naturally for rams, ewes & budding lambs) */}
            {sheep.has_horns && (
              <group position={[0, 0.068, -0.02]} scale={[hornScale, hornScale, hornScale]}>
                <mesh geometry={geometries.leftHorn} castShadow receiveShadow>
                  <meshStandardMaterial
                    map={hornTex.map}
                    bumpMap={hornTex.bumpMap}
                    bumpScale={0.028}
                    roughness={0.52}
                    metalness={0.08}
                    side={THREE.DoubleSide}
                    wireframe={wireframe}
                  />
                </mesh>
                <mesh geometry={geometries.rightHorn} castShadow receiveShadow>
                  <meshStandardMaterial
                    map={hornTex.map}
                    bumpMap={hornTex.bumpMap}
                    bumpScale={0.028}
                    roughness={0.52}
                    metalness={0.08}
                    side={THREE.DoubleSide}
                    wireframe={wireframe}
                  />
                </mesh>
              </group>
            )}
          </group>
        </group>
      </group>

      {/* FOUR SCULPTED ARTICULATED LEGS WITH WOOLLY BREECH/SHOULDER SLEEVES, KNEE/HOCK JOINTS & CLOVEN HOOVES */}
      {legConfigs.map((cfg, idx) => (
        <group
          key={idx}
          position={cfg.pos}
          ref={(el) => {
            legsRef.current[idx].hip = el;
          }}
        >
          {/* Tapered woolly shoulder / breech thigh sleeve blending torso fleece organically onto upper leg */}
          <mesh
            geometry={cfg.isFront ? geometries.legSleeveFront : geometries.legSleeveBack}
            scale={[
              0.82 + woolVol * 0.24,
              (0.75 + woolVol * 0.25) * legScale,
              0.82 + woolVol * 0.24,
            ]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              color={coatHex}
              map={woolTex.map}
              bumpMap={woolTex.bumpMap}
              bumpScale={0.042}
              roughness={woolVol < 0.8 ? 0.85 : 0.94}
              wireframe={wireframe}
            />
          </mesh>

          {/* Sculpted upper leg (forearm / gaskin) */}
          <mesh
            geometry={cfg.isFront ? geometries.upperLegFront : geometries.upperLegBack}
            position={[0, -0.02 * legScale, 0]}
            scale={[1, legScale, 1]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              color={faceHex}
              map={faceTex.map}
              bumpMap={faceTex.bumpMap}
              bumpScale={0.012}
              roughness={0.78}
              wireframe={wireframe}
            />
          </mesh>

          {/* KNEE / HOCK JOINT PIVOT */}
          <group
            position={[0, cfg.isFront ? frontKneeY : backKneeY, cfg.isFront ? 0.008 : -0.015]}
            ref={(el) => {
              legsRef.current[idx].knee = el;
            }}
          >
            {/* Bony knee / hock knuckle */}
            <mesh scale={[0.048, 0.052, 0.055]} castShadow>
              <sphereGeometry args={[1, 14, 12]} />
              <meshStandardMaterial color={faceHex} map={faceTex.map} roughness={0.78} wireframe={wireframe} />
            </mesh>

            {/* Sculpted slender cannon bone with tendon contour */}
            <mesh geometry={geometries.lowerLeg} scale={[1, legScale, 1]} castShadow receiveShadow>
              <meshStandardMaterial
                color={faceHex}
                map={faceTex.map}
                bumpMap={faceTex.bumpMap}
                bumpScale={0.012}
                roughness={0.78}
                wireframe={wireframe}
              />
            </mesh>

            {/* Fetlock joint & rear dewclaws */}
            <mesh position={[0, -0.31 * legScale, 0.01]} scale={[0.04, 0.036, 0.044]}>
              <sphereGeometry args={[1, 12, 10]} />
              <meshStandardMaterial color={faceHex} map={faceTex.map} roughness={0.78} />
            </mesh>
            <mesh
              position={[0.018, -0.315 * legScale, -0.026]}
              rotation={[-0.5, 0, 0]}
              scale={[0.012, 0.024, 0.012]}
            >
              <coneGeometry args={[1, 1, 6]} />
              <meshStandardMaterial color={hoofColor} roughness={0.35} />
            </mesh>
            <mesh
              position={[-0.018, -0.315 * legScale, -0.026]}
              rotation={[-0.5, 0, 0]}
              scale={[0.012, 0.024, 0.012]}
            >
              <coneGeometry args={[1, 1, 6]} />
              <meshStandardMaterial color={hoofColor} roughness={0.35} />
            </mesh>

            {/* CURVED TWO-TOED CLOVEN HOOF (always flush on pasture floor y=0!) */}
            <group position={[0, hoofY, 0.028]}>
              <mesh geometry={geometries.hoofToe} position={[0.018, 0, 0]} castShadow receiveShadow>
                <meshStandardMaterial
                  color={hoofColor}
                  roughness={0.3}
                  metalness={0.15}
                  wireframe={wireframe}
                />
              </mesh>
              <mesh
                geometry={geometries.hoofToe}
                position={[-0.018, 0, 0]}
                scale={[-1, 1, 1]}
                castShadow
                receiveShadow
              >
                <meshStandardMaterial
                  color={hoofColor}
                  roughness={0.3}
                  metalness={0.15}
                  wireframe={wireframe}
                />
              </mesh>
            </group>
          </group>
        </group>
      ))}
    </group>
  );
}
