import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Sheep } from '../../types/sheep';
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

  const scaleFactor = useMemo(() => {
    const clamped = Math.max(12, Math.min(140, weight));
    return 0.68 + ((clamped - 12) / 128) * 0.48;
  }, [weight]);

  const girthScale = useMemo(() => {
    return 0.88 + ((Math.max(1, Math.min(5, bcs)) - 1) / 4) * 0.26;
  }, [bcs]);

  const coatHex = sheep.coat_color_hex || '#f4f0e6';
  const faceHex = sheep.face_color_hex || '#2d2622';

  const woolTex = useMemo(() => getWoolTextures(), []);
  const faceTex = useMemo(() => getFaceSkinTextures(), []);
  const hornTex = useMemo(() => getHornTextures(), []);
  const irisTex = useMemo(() => getSheepIrisTexture(), []);
  const earTagTex = useMemo(() => getEarTagTexture(sheep.ear_tag), [sheep.ear_tag]);

  const sheenHex = useMemo(() => {
    const c = new THREE.Color(coatHex);
    c.offsetHSL(0, -0.1, 0.12);
    return `#${c.getHexString()}`;
  }, [coatHex]);

  // Continuous sculpted anatomical geometries (memoized once)
  const geometries = useMemo(
    () => ({
      bodyCore: createAnatomicalSheepBodyGeometry(0.03),
      bodyFuzz: createAnatomicalSheepBodyGeometry(0.044),
      neck: createAnatomicalNeckGeometry(),
      head: createAnatomicalSheepHeadGeometry(),
      leftEar: createSculptedEarGeometry(1),
      rightEar: createSculptedEarGeometry(-1),
      leftHorn: createTaperedHornGeometry(1),
      rightHorn: createTaperedHornGeometry(-1),
      fatTail: createFatTailGeometry(),
      upperLegFront: createSculptedLimbGeometry(0.32, 0.088, 0.062, 0.052, 0.012),
      upperLegBack: createSculptedLimbGeometry(0.34, 0.098, 0.066, 0.052, -0.024),
      lowerLeg: createSculptedLimbGeometry(0.32, 0.048, 0.036, 0.039, 0.008),
      hoofToe: createHoofToeGeometry(),
    }),
    []
  );

  // Anatomical leg rig anchor positions
  const legConfigs: Array<{
    pos: [number, number, number];
    isFront: boolean;
    phase: number;
  }> = useMemo(
    () => [
      { pos: [0.21, 0.72, 0.39], isFront: true, phase: Math.PI * 0.5 }, // Front-Left
      { pos: [-0.21, 0.72, 0.39], isFront: true, phase: Math.PI * 1.5 }, // Front-Right
      { pos: [0.22, 0.74, -0.44], isFront: false, phase: 0 }, // Back-Left
      { pos: [-0.22, 0.74, -0.44], isFront: false, phase: Math.PI }, // Back-Right
    ],
    []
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
      const expandX = girthScale * (1 + breathWave * 0.026);
      const expandY = 1 + breathWave * 0.015;
      ribcageRef.current.scale.set(expandX, expandY, 1 + breathWave * 0.008);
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

      bodyRef.current.position.y = 0.98 + walkBobY * wWalk - 0.025 * wGraze;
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
      leftEarRef.current.rotation.z = -0.32 + Math.sin(t * 1.1) * 0.045 + leftFlick + attention * 0.22;
      leftEarRef.current.rotation.y = 0.16 + Math.sin(t * 0.7) * 0.07;

      rightEarRef.current.rotation.z = 0.32 - Math.sin(t * 1.0 + 0.8) * 0.045 - rightFlick - attention * 0.22;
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
      <group ref={bodyRef} position={[0, 0.98, 0]}>
        {/* SEAMLESS SCULPTED ANATOMICAL FLEECE TORSO + OUTER FUZZ SHELL */}
        <group ref={ribcageRef}>
          {/* Inner continuous 3D-displaced fleece mesh */}
          <mesh geometry={geometries.bodyCore} castShadow receiveShadow>
            <meshStandardMaterial
              color={coatHex}
              map={woolTex.map}
              bumpMap={woolTex.bumpMap}
              bumpScale={0.072}
              roughnessMap={woolTex.roughnessMap}
              roughness={0.92}
              metalness={0.0}
              wireframe={wireframe}
            />
          </mesh>

          {/* Subtle crisp micro-wool edge rim (kept tight so silhouette stays razor-sharp) */}
          {!wireframe && (
            <mesh geometry={geometries.bodyFuzz} scale={[1.014, 1.014, 1.012]}>
              <meshStandardMaterial
                color={sheenHex}
                map={woolTex.map}
                alphaMap={woolTex.fuzzAlphaMap}
                transparent
                opacity={0.22}
                depthWrite={false}
                roughness={0.95}
                side={THREE.FrontSide}
              />
            </mesh>
          )}
        </group>

        {/* ANIMATED TAIL (Sculpted Bi-Lobed Anatolian Fat-Tail vs Slender Thin-Tail) */}
        <group ref={tailRef} position={[0, 0.04, -0.71]}>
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
              <capsuleGeometry args={[0.046, 0.30, 10, 16]} />
              <meshStandardMaterial
                color={coatHex}
                map={woolTex.map}
                bumpMap={woolTex.bumpMap}
                bumpScale={0.04}
                roughness={0.93}
                wireframe={wireframe}
              />
            </mesh>
          )}
        </group>

        {/* ARTICULATED SEAMLESS NECK */}
        <group ref={neckRef} position={[0, 0.08, 0.52]}>
          <mesh geometry={geometries.neck} castShadow receiveShadow>
            <meshStandardMaterial
              color={coatHex}
              map={woolTex.map}
              bumpMap={woolTex.bumpMap}
              bumpScale={0.05}
              roughnessMap={woolTex.roughnessMap}
              roughness={0.94}
              wireframe={wireframe}
            />
          </mesh>

          {/* ARTICULATED SEAMLESS SCULPTED OVINE HEAD */}
          <group ref={headRef} position={[0, 0.30, 0.36]}>
            {/* Continuous sculpted skull-to-Roman-nose-muzzle mesh */}
            <mesh geometry={geometries.head} castShadow receiveShadow>
              <meshStandardMaterial
                color={faceHex}
                map={faceTex.map}
                bumpMap={faceTex.bumpMap}
                bumpScale={0.025}
                roughness={0.74}
                wireframe={wireframe}
              />
            </mesh>

            {/* Subtle integrated crown wool forelock hugging the top of the skull */}
            <mesh position={[0, 0.135, -0.03]} scale={[0.125, 0.068, 0.14]} castShadow>
              <sphereGeometry args={[1, 20, 16]} />
              <meshStandardMaterial
                color={coatHex}
                map={woolTex.map}
                bumpMap={woolTex.bumpMap}
                bumpScale={0.036}
                roughness={0.94}
                wireframe={wireframe}
              />
            </mesh>

            {/* Woolly cheek/jaw bridge tufts blending head seamlessly into neck */}
            <mesh position={[0.095, 0.01, -0.075]} scale={[0.09, 0.095, 0.11]} castShadow>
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
            <mesh position={[-0.095, 0.01, -0.075]} scale={[0.09, 0.095, 0.11]} castShadow>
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

            {/* Moist nose pad, sculpted lip cleft (philtrum) & deep nostrils */}
            <mesh position={[0, -0.102, 0.422]} scale={[0.058, 0.04, 0.03]}>
              <sphereGeometry args={[1, 16, 16]} />
              <meshStandardMaterial
                color="#261c1b"
                roughness={0.26}
                metalness={0.14}
                wireframe={wireframe}
              />
            </mesh>
            {/* Subtle philtrum lip cleft */}
            <mesh position={[0, -0.122, 0.428]} scale={[0.008, 0.024, 0.014]}>
              <boxGeometry args={[1, 1, 1]} />
              <meshStandardMaterial color="#120d0d" roughness={0.5} />
            </mesh>
            <mesh position={[0.03, -0.098, 0.437]} rotation={[0.1, 0.42, -0.22]} scale={[0.015, 0.024, 0.009]}>
              <sphereGeometry args={[1, 10, 10]} />
              <meshStandardMaterial color="#070606" roughness={0.2} />
            </mesh>
            <mesh position={[-0.03, -0.098, 0.437]} rotation={[0.1, -0.42, 0.22]} scale={[0.015, 0.024, 0.009]}>
              <sphereGeometry args={[1, 10, 10]} />
              <meshStandardMaterial color="#070606" roughness={0.2} />
            </mesh>

            {/* ANIMATED LOWER JAW (Rumination / Chewing!) */}
            <group ref={jawRef} position={[0, -0.095, 0.14]}>
              <mesh position={[0, -0.032, 0.125]} rotation={[0.34, 0, 0]} scale={[0.068, 0.044, 0.165]} castShadow>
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

            {/* ULTRA-DETAILED ANATOMICAL 3D SHEEP EYES (Sclera + Front-Mapped Amber Iris + Horizontal Pupil + Wet Glint + Blinking Eyelids & Lashes) */}
            {([1, -1] as const).map((side) => (
              <group
                key={side}
                position={[0.128 * side, 0.042, 0.118]}
                rotation={[0.02, side * 0.96, 0]}
              >
                {/* Sculpted dark orbital eye socket / tear-duct rim */}
                <mesh position={[0, 0, -0.006]} scale={[1.18, 1.02, 0.72]}>
                  <torusGeometry args={[0.033, 0.0085, 12, 24]} />
                  <meshStandardMaterial color="#1b1513" roughness={0.62} />
                </mesh>

                {/* Animated Eyeball Assembly (tracks & glances subtly) */}
                <group ref={side === 1 ? leftEyeBallRef : rightEyeBallRef}>
                  {/* Warm ivory sclera eyeball */}
                  <mesh>
                    <sphereGeometry args={[0.033, 22, 20]} />
                    <meshStandardMaterial color="#eae3d5" roughness={0.18} metalness={0.05} />
                  </mesh>

                  {/* Outward-facing golden-amber striated iris + horizontal rectangular sheep pupil (zero UV distortion!) */}
                  <mesh position={[0, 0, 0.0275]} scale={[1.05, 0.98, 0.45]}>
                    <sphereGeometry args={[0.0235, 22, 18, 0, Math.PI * 2, 0, Math.PI * 0.52]} />
                    <meshStandardMaterial
                      map={irisTex}
                      transparent
                      roughness={0.08}
                      metalness={0.12}
                      emissive="#4a3110"
                      emissiveIntensity={0.22}
                    />
                  </mesh>

                  {/* Crisp flat-aligned iris disc right on cornea front for ultra-sharp pupil readability */}
                  <mesh position={[0, 0, 0.0336]}>
                    <circleGeometry args={[0.0225, 28]} />
                    <meshStandardMaterial
                      map={irisTex}
                      transparent
                      roughness={0.06}
                      metalness={0.15}
                      emissive="#5c3d14"
                      emissiveIntensity={0.28}
                    />
                  </mesh>

                  {/* Glossy wet cornea catchlight dot */}
                  <mesh position={[-0.008 * side, 0.009, 0.0348]}>
                    <circleGeometry args={[0.0046, 12]} />
                    <meshBasicMaterial color="#ffffff" transparent opacity={0.92} />
                  </mesh>
                </group>

                {/* Articulated Upper Eyelid + Eyelash Fringe */}
                <group ref={side === 1 ? leftLidRef : rightLidRef} rotation={[-0.78, 0, 0]}>
                  <mesh scale={[1.06, 1.04, 1.06]}>
                    <sphereGeometry args={[0.0355, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
                    <meshStandardMaterial
                      color={faceHex}
                      map={faceTex.map}
                      roughness={0.78}
                      side={THREE.DoubleSide}
                    />
                  </mesh>
                  {/* Delicate upper eyelash rim */}
                  <mesh position={[0, 0.001, 0.0365]} rotation={[0.35, 0, 0]} scale={[1.05, 0.3, 0.4]}>
                    <torusGeometry args={[0.024, 0.0032, 6, 16, Math.PI]} />
                    <meshStandardMaterial color="#141110" roughness={0.85} />
                  </mesh>
                </group>

                {/* Articulated Lower Eyelid */}
                <group ref={side === 1 ? leftLowerLidRef : rightLowerLidRef} rotation={[0.62, 0, 0]}>
                  <mesh rotation={[Math.PI, 0, 0]} scale={[1.04, 1.02, 1.04]}>
                    <sphereGeometry args={[0.035, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42]} />
                    <meshStandardMaterial
                      color={faceHex}
                      map={faceTex.map}
                      roughness={0.78}
                      side={THREE.DoubleSide}
                    />
                  </mesh>
                </group>
              </group>
            ))}

            {/* SCULPTED LEAF-SHAPED EARS + PRINTED OFFICIAL YELLOW EAR TAG */}
            <group ref={leftEarRef} position={[0.125, 0.055, -0.02]} rotation={[0.08, 0.16, -0.32]}>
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
              {/* Official Yellow Turkish Ministry Ear Tag with actual tag printed */}
              <mesh position={[0.095, -0.048, 0.022]} rotation={[0.12, 0.15, 0.32]} castShadow>
                <boxGeometry args={[0.078, 0.088, 0.009]} />
                <meshStandardMaterial map={earTagTex} roughness={0.34} metalness={0.04} />
              </mesh>
            </group>

            <group ref={rightEarRef} position={[-0.125, 0.055, -0.02]} rotation={[0.08, -0.16, 0.32]}>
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
            </group>

            {/* TAPERED RIBBED SPIRAL RAM HORNS */}
            {sheep.has_horns && (
              <group position={[0, 0.068, -0.02]}>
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

      {/* FOUR SCULPTED ARTICULATED LEGS WITH KNEE/HOCK JOINTS, DEWCLAWS & CURVED CLOVEN HOOVES */}
      {legConfigs.map((cfg, idx) => (
        <group
          key={idx}
          position={cfg.pos}
          ref={(el) => {
            legsRef.current[idx].hip = el;
          }}
        >
          {/* Woolly muscular thigh / shoulder tucked cleanly into torso fleece */}
          <mesh position={[0, 0.055, 0]} scale={[0.115, 0.165, 0.13]} castShadow receiveShadow>
            <sphereGeometry args={[1, 18, 16]} />
            <meshStandardMaterial
              color={coatHex}
              map={woolTex.map}
              bumpMap={woolTex.bumpMap}
              bumpScale={0.042}
              roughness={0.94}
              wireframe={wireframe}
            />
          </mesh>

          {/* Sculpted upper leg (forearm / gaskin) */}
          <mesh
            geometry={cfg.isFront ? geometries.upperLegFront : geometries.upperLegBack}
            position={[0, -0.02, 0]}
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
            position={[0, cfg.isFront ? -0.34 : -0.36, cfg.isFront ? 0.008 : -0.015]}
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
            <mesh geometry={geometries.lowerLeg} castShadow receiveShadow>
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
            <mesh position={[0, -0.31, 0.01]} scale={[0.04, 0.036, 0.044]}>
              <sphereGeometry args={[1, 12, 10]} />
              <meshStandardMaterial color={faceHex} map={faceTex.map} roughness={0.78} />
            </mesh>
            <mesh position={[0.018, -0.315, -0.026]} rotation={[-0.5, 0, 0]} scale={[0.012, 0.024, 0.012]}>
              <coneGeometry args={[1, 1, 6]} />
              <meshStandardMaterial color={hoofColor} roughness={0.35} />
            </mesh>
            <mesh position={[-0.018, -0.315, -0.026]} rotation={[-0.5, 0, 0]} scale={[0.012, 0.024, 0.012]}>
              <coneGeometry args={[1, 1, 6]} />
              <meshStandardMaterial color={hoofColor} roughness={0.35} />
            </mesh>

            {/* CURVED TWO-TOED CLOVEN HOOF */}
            <group position={[0, -0.375, 0.028]}>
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
