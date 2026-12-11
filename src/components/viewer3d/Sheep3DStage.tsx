import { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Grid, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  Activity,
  Box,
  Camera,
  Crosshair,
  Eye,
  EyeOff,
  FileDown,
  Footprints,
  Grid3x3,
  Layers,
  Loader2,
  MapPin,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  RotateCw,
  Sparkles,
  Sprout,
  Sun,
} from 'lucide-react';
import type { GlbEyePlacement, GlbEyesConfig, ModelJob, Sheep } from '../../types/sheep';
import { GlbSheepModel } from './GlbSheepModel';
import { ModelHotspots } from './ModelHotspots';
import { ParametricSheep, type SheepAnimationMode } from './ParametricSheep';
import { getPastureFloorTextures } from './proceduralTextures';

interface ModelErrorBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}
class ModelErrorBoundary extends Component<ModelErrorBoundaryProps, { hasError: boolean }> {
  constructor(props: ModelErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

let cachedShadowDiscTex: THREE.CanvasTexture | null = null;
function getSoftShadowDiscTexture(): THREE.CanvasTexture {
  if (cachedShadowDiscTex) return cachedShadowDiscTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  g.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  cachedShadowDiscTex = new THREE.CanvasTexture(canvas);
  return cachedShadowDiscTex;
}

/**
 * Subtle animated grass tufts & moving treadmill ground cues when walking or grazing.
 */
function AnimatedPastureDecor({
  animMode,
  dayLight,
}: {
  animMode: SheepAnimationMode;
  dayLight: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const gridShiftRef = useRef<THREE.Group>(null);

  const tufts = useMemo(() => {
    const items: Array<{ x: number; z: number; s: number; rot: number }> = [];
    for (let i = 0; i < 18; i++) {
      const angle = (i / 18) * Math.PI * 2 + (i % 3) * 0.25;
      const radius = 0.85 + (i % 4) * 0.2;
      items.push({
        x: Math.cos(angle) * radius,
        z: Math.sin(angle) * radius,
        s: 0.7 + (i % 3) * 0.25,
        rot: angle,
      });
    }
    items.push({ x: 0.0, z: 1.05, s: 1.15, rot: 0.4 });
    items.push({ x: 0.14, z: 1.12, s: 0.95, rot: 1.2 });
    items.push({ x: -0.13, z: 1.09, s: 1.0, rot: 2.1 });
    return items;
  }, []);

  useFrame(({ clock }, dt) => {
    const t = clock.getElapsedTime();
    if (groupRef.current) {
      groupRef.current.children.forEach((child, i) => {
        child.rotation.z = Math.sin(t * 2.1 + i * 0.7) * 0.06;
      });
    }
    if (gridShiftRef.current) {
      if (animMode === 'walk') {
        gridShiftRef.current.position.z = (gridShiftRef.current.position.z - dt * 1.15) % 0.5;
      } else {
        gridShiftRef.current.position.z = THREE.MathUtils.lerp(gridShiftRef.current.position.z, 0, dt * 4);
      }
    }
  });

  const showGrass = dayLight || animMode === 'graze';

  return (
    <group>
      <group ref={gridShiftRef}>
        {animMode === 'walk' &&
          [-1.0, -0.5, 0, 0.5, 1.0].map((zOff, idx) => (
            <mesh key={idx} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, zOff]}>
              <planeGeometry args={[1.6, 0.025]} />
              <meshBasicMaterial
                color={dayLight ? '#10b981' : '#34d399'}
                transparent
                opacity={0.28}
              />
            </mesh>
          ))}
      </group>

      {showGrass && (
        <group ref={groupRef}>
          {tufts.map((t, idx) => (
            <group key={idx} position={[t.x, 0, t.z]} rotation={[0, t.rot, 0]} scale={[t.s, t.s, t.s]}>
              <mesh position={[0, 0.055, 0]} rotation={[0.18, 0, 0.12]} castShadow>
                <coneGeometry args={[0.024, 0.12, 5]} />
                <meshStandardMaterial color={dayLight ? '#3f7d42' : '#155e42'} roughness={0.9} />
              </mesh>
              <mesh position={[0.025, 0.045, 0.01]} rotation={[-0.15, 0.4, -0.2]} castShadow>
                <coneGeometry args={[0.02, 0.1, 5]} />
                <meshStandardMaterial color={dayLight ? '#4f9452' : '#1c7c56'} roughness={0.9} />
              </mesh>
              <mesh position={[-0.022, 0.048, -0.01]} rotation={[0.1, -0.3, 0.22]} castShadow>
                <coneGeometry args={[0.02, 0.11, 5]} />
                <meshStandardMaterial color={dayLight ? '#356d38' : '#0f4c36'} roughness={0.9} />
              </mesh>
            </group>
          ))}
        </group>
      )}
    </group>
  );
}

interface Sheep3DStageProps {
  sheep: Sheep | null;
  activeJob: ModelJob | null;
  onOpenPhoto3D: () => void;
  onExportPedigreePdf: (snapshotDataUrl: string | null) => void;
  onSelectTab: (tab: 'identity' | 'weights' | 'vaccines' | 'pedigree') => void;
  onToggleModelMode: (mode: 'parametric' | 'glb') => void;
  onUpdateGlbEyes?: (config: GlbEyesConfig | null) => Promise<void> | void;
  pdfLoading?: boolean;
}

export function Sheep3DStage({
  sheep,
  activeJob,
  onOpenPhoto3D,
  onExportPedigreePdf,
  onSelectTab,
  onToggleModelMode,
  onUpdateGlbEyes,
  pdfLoading = false,
}: Sheep3DStageProps) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const r3fRef = useRef<{
    gl: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.Camera;
  } | null>(null);

  const [autoRotate, setAutoRotate] = useState(true);
  const [showHotspots, setShowHotspots] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [dayLight, setDayLight] = useState(false);
  const [animMode, setAnimMode] = useState<SheepAnimationMode>('idle');
  const [canvasKey, setCanvasKey] = useState(0);
  const [contextLost, setContextLost] = useState(false);
  const [eyePickStep, setEyePickStep] = useState<'left' | 'right' | null>(null);
  const [draftLeftEye, setDraftLeftEye] = useState<GlbEyePlacement | null>(null);
  const [localEyesOverride, setLocalEyesOverride] = useState<GlbEyesConfig | null | undefined>(undefined);
  const [isPageVisible, setIsPageVisible] = useState(
    typeof document === 'undefined' ? true : document.visibilityState === 'visible'
  );

  const pastureTex = useMemo(() => getPastureFloorTextures(), []);
  const shadowDiscTex = useMemo(() => getSoftShadowDiscTexture(), []);

  const resetCamera = useCallback(() => {
    if (!controlsRef.current) return;
    controlsRef.current.reset();
  }, []);

  useEffect(() => {
    resetCamera();
    setEyePickStep(null);
    setDraftLeftEye(null);
    setLocalEyesOverride(undefined);
  }, [sheep?.id, sheep?.model_glb_path, resetCamera]);

  const effectiveEyesConfig: GlbEyesConfig | null =
    localEyesOverride !== undefined ? localEyesOverride : (sheep?.glb_eyes_config ?? null);

  const commitEyesConfig = useCallback(
    async (next: GlbEyesConfig | null) => {
      setLocalEyesOverride(next);
      await onUpdateGlbEyes?.(next);
    },
    [onUpdateGlbEyes]
  );

  const handleToggleGlbEyes = () => {
    const currentlyEnabled = effectiveEyesConfig ? effectiveEyesConfig.enabled : true;
    const next: GlbEyesConfig = {
      enabled: !currentlyEnabled,
      scale: effectiveEyesConfig?.scale ?? 1.0,
      left: effectiveEyesConfig?.left ?? null,
      right: effectiveEyesConfig?.right ?? null,
    };
    commitEyesConfig(next);
  };

  const handleAdjustEyeScale = (delta: number) => {
    const curScale = effectiveEyesConfig?.scale ?? 1.0;
    const nextScale = Number(THREE.MathUtils.clamp(curScale + delta, 0.65, 1.65).toFixed(2));
    commitEyesConfig({
      enabled: true,
      scale: nextScale,
      left: effectiveEyesConfig?.left ?? null,
      right: effectiveEyesConfig?.right ?? null,
    });
  };

  const handleStartEyePick = () => {
    if (eyePickStep) {
      setEyePickStep(null);
      setDraftLeftEye(null);
      return;
    }
    setAutoRotate(false);
    setDraftLeftEye(null);
    setEyePickStep('left');
  };

  const handlePickEyePoint = (side: 'left' | 'right', placement: GlbEyePlacement) => {
    if (side === 'left') {
      setDraftLeftEye(placement);
      setLocalEyesOverride({
        enabled: true,
        scale: effectiveEyesConfig?.scale ?? 1.0,
        left: placement,
        right: effectiveEyesConfig?.right ?? null,
      });
      setEyePickStep('right');
    } else {
      const next: GlbEyesConfig = {
        enabled: true,
        scale: effectiveEyesConfig?.scale ?? 1.0,
        left: draftLeftEye ?? effectiveEyesConfig?.left ?? null,
        right: placement,
      };
      setEyePickStep(null);
      setDraftLeftEye(null);
      commitEyesConfig(next);
    }
  };

  const recoverWebGLIfLost = useCallback(() => {
    const gl = r3fRef.current?.gl;
    if (gl && gl.getContext().isContextLost()) {
      setContextLost(false);
      setCanvasKey((k) => k + 1);
    }
  }, []);

  // Pause GPU rendering when tab is hidden & auto-heal WebGL immediately upon returning to the tab
  useEffect(() => {
    const onVisibility = () => {
      const visible = document.visibilityState === 'visible';
      setIsPageVisible(visible);
      if (visible) {
        setTimeout(() => recoverWebGLIfLost(), 150);
      }
    };
    const onFocus = () => {
      setIsPageVisible(true);
      setTimeout(() => recoverWebGLIfLost(), 150);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);

    const watchdog = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        recoverWebGLIfLost();
      }
    }, 2000);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.clearInterval(watchdog);
    };
  }, [recoverWebGLIfLost]);

  const handleExportPdfWithSnapshot = () => {
    let dataUrl: string | null = null;
    try {
      if (r3fRef.current) {
        const { gl, scene, camera } = r3fRef.current;
        if (!gl.getContext().isContextLost()) {
          // Synchronous render right before snapshot avoids expensive preserveDrawingBuffer:true
          gl.render(scene, camera);
          dataUrl = gl.domElement.toDataURL('image/png');
        }
      }
    } catch {
      dataUrl = null;
    }
    onExportPedigreePdf(dataUrl);
  };

  if (!sheep) {
    return (
      <div className="relative flex h-full min-h-[380px] flex-col items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center">
        <Box className="mb-3 h-12 w-12 text-emerald-500/60" />
        <h3 className="text-lg font-semibold text-slate-200">3D Koyun Sahnesi Hazır</h3>
        <p className="mt-1 max-w-md text-sm text-slate-400">
          Sol listeden bir koyun seçin veya yeni kayıt ekleyip fotoğraflarını yükleyerek otomatik 3 boyutlu modelini inceleyin.
        </p>
      </div>
    );
  }

  const useGlb = sheep.active_model_type === 'glb' && Boolean(sheep.model_glb_path);
  const isJobRunning = activeJob && (activeJob.status === 'queued' || activeJob.status === 'processing');

  return (
    <div
      className={`relative flex h-full min-h-[410px] w-full flex-col overflow-hidden rounded-2xl border border-slate-800/90 shadow-2xl transition-colors ${
        dayLight
          ? 'bg-gradient-to-b from-sky-200 via-emerald-50/85 to-emerald-100/90'
          : 'bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.16),_rgba(15,23,42,0.95)_55%,_rgba(2,6,23,1)_100%)]'
      }`}
    >
      {/* Top Floating Animal Identity HUD */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-slate-700/70 bg-slate-950/80 px-3.5 py-2 backdrop-blur-md">
          {sheep.primary_photo ? (
            <img
              src={sheep.primary_photo}
              alt={sheep.name}
              className="h-10 w-10 rounded-lg border border-emerald-500/40 object-cover"
            />
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/15 text-xs font-bold text-emerald-300">
              3D
            </div>
          )}
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold tracking-tight text-white">{sheep.name}</h2>
              <span className="font-mono-tag rounded-md border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-300">
                {sheep.ear_tag}
              </span>
            </div>
            <p className="text-xs text-slate-300">
              {sheep.breed} • {sheep.gender === 'male' ? 'Koç (Erkek)' : 'Koyun (Dişi)'} •{' '}
              <span className="font-medium text-emerald-300">
                {sheep.weight_stats?.latest_weight_kg
                  ? `${sheep.weight_stats.latest_weight_kg.toFixed(1)} kg`
                  : `${sheep.birth_weight_kg} kg`}
              </span>
            </p>
          </div>
        </div>

        {/* Right Top Controls: Animation Mode + GLB 3D Eyes + Model Mode */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          {useGlb && (
            <div className="flex items-center gap-1 rounded-xl border border-slate-700/70 bg-slate-950/85 p-1 backdrop-blur-md">
              <button
                type="button"
                onClick={handleToggleGlbEyes}
                title="3D Gözleri Aç / Kapat"
                className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                  (effectiveEyesConfig ? effectiveEyesConfig.enabled : true)
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {(effectiveEyesConfig ? effectiveEyesConfig.enabled : true) ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" />
                )}
                <span>3D Göz</span>
              </button>
              <button
                type="button"
                onClick={handleStartEyePick}
                title="Koyunun yüzüne tıklayarak sol ve sağ göz yerini tam ayarla"
                className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                  eyePickStep
                    ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" />
                <span>{eyePickStep ? 'İptal' : 'Konumlandır'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleAdjustEyeScale(-0.12)}
                title="Gözleri Küçült"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <Minus className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => handleAdjustEyeScale(0.12)}
                title="Gözleri Büyüt"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <Plus className="h-3 w-3" />
              </button>
              {effectiveEyesConfig && (
                <button
                  type="button"
                  onClick={() => commitEyesConfig(null)}
                  title="Otomatik Göz Algılamaya Sıfırla"
                  className="rounded-lg px-1.5 py-1 text-[10px] font-semibold text-slate-400 hover:bg-slate-800 hover:text-emerald-300 cursor-pointer"
                >
                  Oto
                </button>
              )}
            </div>
          )}

          {!useGlb && (
            <div className="flex items-center gap-1 rounded-xl border border-slate-700/70 bg-slate-950/80 p-1 backdrop-blur-md">
              {[
                { id: 'idle' as const, label: 'Doğal', icon: Activity, title: 'Nefes alma, geviş getirme & göz kırpma' },
                { id: 'walk' as const, label: 'Yürüyüş', icon: Footprints, title: '4 zamanlı gerçekçi yürüyüş' },
                { id: 'graze' as const, label: 'Otlama', icon: Sprout, title: 'Mera otlama animasyonu' },
              ].map((m) => {
                const Icon = m.icon;
                const active = animMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    title={m.title}
                    onClick={() => setAnimMode(m.id)}
                    className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                      active
                        ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex items-center gap-1 rounded-xl border border-slate-700/70 bg-slate-950/80 p-1 backdrop-blur-md">
            <button
              type="button"
              onClick={() => onToggleModelMode('parametric')}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition cursor-pointer ${
                !useGlb
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Parametrik 3D
            </button>
            <button
              type="button"
              disabled={!sheep.model_glb_path}
              onClick={() => onToggleModelMode('glb')}
              title={
                sheep.model_glb_path
                  ? 'Fotoğraftan üretilen gerçek .glb 3D model'
                  : 'Henüz AI/GLB model üretilmedi — Fotoğraf yükleyerek oluşturabilirsiniz'
              }
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
                useGlb
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 cursor-pointer'
                  : sheep.model_glb_path
                  ? 'text-slate-300 hover:text-white cursor-pointer'
                  : 'text-slate-600 cursor-not-allowed'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI / GLB
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Click-on-Face Eye Placement Banner */}
      {useGlb && eyePickStep && (
        <div className="pointer-events-none absolute inset-x-4 top-20 z-20 mx-auto max-w-md rounded-xl border border-amber-400/60 bg-slate-950/92 px-4 py-2 text-center text-xs font-semibold text-amber-200 shadow-xl backdrop-blur-md">
          {eyePickStep === 'left'
            ? '1/2 — Koyunun 3D yüzünde SOL GÖZ noktasına tıklayın'
            : '2/2 — Şimdi SAĞ GÖZ noktasına tıklayın (tüm cihazlara kaydedilir)'}
        </div>
      )}

      {/* Live AI 3D Processing or Error Banner */}
      {isJobRunning && (
        <div className="absolute inset-x-4 top-20 z-20 mx-auto max-w-md rounded-xl border border-cyan-500/40 bg-slate-950/90 px-4 py-2.5 shadow-xl backdrop-blur-md">
          <div className="flex items-center justify-between text-xs font-medium text-cyan-200">
            <span className="flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
              Fotoğraflardan Gerçek 3D (.GLB) Üretiliyor ({activeJob.provider})
            </span>
            <span className="font-mono-tag">{activeJob.progress}%</span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-500"
              style={{ width: `${Math.max(8, activeJob.progress)}%` }}
            />
          </div>
        </div>
      )}
      {activeJob && activeJob.status === 'failed' && activeJob.error_message && (
        <div className="absolute inset-x-4 top-20 z-20 mx-auto max-w-md rounded-xl border border-rose-500/40 bg-slate-950/92 px-4 py-2.5 text-xs text-rose-200 shadow-xl backdrop-blur-md">
          <div className="font-bold text-rose-300">3D AI Üretim Hatası ({activeJob.provider})</div>
          <p className="mt-0.5 text-[11px] leading-relaxed text-rose-100/90">
            {activeJob.error_message}
          </p>
        </div>
      )}

      {/* CENTER 3D WEBGL CANVAS (FBO-free ultra-stable pipeline + auto context-loss self-healing) */}
      <div className="relative flex-1 min-h-0 w-full cursor-grab active:cursor-grabbing">
        {contextLost ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center">
            <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
            <p className="text-xs text-slate-300">3D grafik sahnesi yenileniyor...</p>
            <button
              type="button"
              onClick={() => {
                setContextLost(false);
                setCanvasKey((k) => k + 1);
              }}
              className="rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 cursor-pointer"
            >
              3D Sahneyi Yenile
            </button>
          </div>
        ) : (
          <Canvas
            key={canvasKey}
            shadows
            frameloop={isPageVisible ? 'always' : 'never'}
            dpr={[1, 1.5]}
            camera={{ position: [3.75, 1.95, 3.85], fov: 35 }}
            gl={{
              preserveDrawingBuffer: false,
              antialias: true,
              powerPreference: 'default',
              toneMapping: THREE.ACESFilmicToneMapping,
              toneMappingExposure: dayLight ? 1.08 : 1.06,
            }}
            onCreated={({ gl, scene, camera }) => {
              r3fRef.current = { gl, scene, camera };
              const handleContextLost = (e: Event) => {
                e.preventDefault();
                setContextLost(true);
                if (document.visibilityState === 'visible') {
                  setTimeout(() => {
                    setContextLost(false);
                    setCanvasKey((k) => k + 1);
                  }, 350);
                }
              };
              gl.domElement.addEventListener('webglcontextlost', handleContextLost, false);
            }}
          >
            {/* Rich 3-Point Studio + Hemisphere Lighting (zero heavy PMREM FBOs!) */}
            <ambientLight intensity={dayLight ? 0.65 : 0.45} />
            <hemisphereLight
              args={[
                dayLight ? '#e0f2fe' : '#cbd5e1',
                dayLight ? '#5c7c48' : '#1e293b',
                dayLight ? 0.95 : 0.65,
              ]}
            />
            <directionalLight
              position={[4.5, 7.0, 4.5]}
              intensity={dayLight ? 2.2 : 1.85}
              color="#fff7ed"
              castShadow
              shadow-mapSize={[1024, 1024]}
              shadow-bias={-0.0004}
              shadow-camera-near={0.5}
              shadow-camera-far={20}
            />
            <directionalLight position={[-4.5, 3.5, -3.5]} intensity={0.75} color="#dbeafe" />
            <directionalLight position={[0, 2.2, -5.0]} intensity={0.45} color="#fef3c7" />
            {/* Dedicated soft front eye-level key fill so dark faces, eyes, and nose details pop clearly */}
            <directionalLight position={[1.4, 2.0, 5.2]} intensity={0.68} color="#fffaf0" />

            {/* Studio / Pasture Pedestal Disc */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]} receiveShadow>
              <circleGeometry args={[1.76, 64]} />
              {dayLight || animMode === 'graze' ? (
                <meshStandardMaterial
                  map={pastureTex.map}
                  bumpMap={pastureTex.bumpMap}
                  bumpScale={0.03}
                  color={dayLight ? '#ffffff' : '#5f7d64'}
                  roughness={0.95}
                  metalness={0.0}
                />
              ) : (
                <meshStandardMaterial
                  color="#0f172a"
                  roughness={0.88}
                  metalness={0.14}
                  transparent
                  opacity={0.82}
                />
              )}
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]}>
              <ringGeometry args={[1.69, 1.73, 64]} />
              <meshBasicMaterial color="#10b981" transparent opacity={dayLight ? 0.65 : 0.45} />
            </mesh>

            {/* Lightweight procedural soft ground shadow (replaces expensive ContactShadows FBO) */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
              <planeGeometry args={[2.1, 2.4]} />
              <meshBasicMaterial
                map={shadowDiscTex}
                transparent
                depthWrite={false}
                opacity={0.68}
              />
            </mesh>

            <AnimatedPastureDecor animMode={animMode} dayLight={dayLight} />

            {showGrid && (
              <Grid
                position={[0, -0.01, 0]}
                args={[12, 12]}
                cellSize={0.5}
                cellThickness={0.5}
                cellColor={dayLight ? '#86a979' : '#1e293b'}
                sectionSize={2}
                sectionThickness={1}
                sectionColor={dayLight ? '#16a34a' : '#065f46'}
                fadeDistance={10}
                infiniteGrid
              />
            )}

            <Suspense fallback={null}>
              {useGlb && sheep.model_glb_path ? (
                <ModelErrorBoundary
                  fallback={
                    <ParametricSheep
                      sheep={sheep}
                      animationMode={animMode}
                      wireframe={wireframe}
                    />
                  }
                >
                  <GlbSheepModel
                    url={sheep.model_glb_path}
                    coatColorHex={sheep.coat_color_hex}
                    faceColorHex={sheep.face_color_hex}
                    wireframe={wireframe}
                    eyesConfig={effectiveEyesConfig}
                    eyePickStep={eyePickStep}
                    onPickEyePoint={handlePickEyePoint}
                    onBodyClick={() => onSelectTab('identity')}
                  />
                </ModelErrorBoundary>
              ) : (
                <ParametricSheep
                  sheep={sheep}
                  animationMode={animMode}
                  wireframe={wireframe}
                  onBodyClick={() => onSelectTab('identity')}
                />
              )}
            </Suspense>

            {showHotspots && <ModelHotspots sheep={sheep} onSelectTab={onSelectTab} />}

            <OrbitControls
              ref={controlsRef}
              target={[0, 1.05, 0]}
              enablePan={false}
              minDistance={1.6}
              maxDistance={6.5}
              maxPolarAngle={Math.PI / 2 - 0.04}
              autoRotate={autoRotate}
              autoRotateSpeed={0.9}
            />
          </Canvas>
        )}
      </div>

      {/* Bottom Floating Action & Studio Controls Bar */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex flex-wrap items-center justify-between gap-2">
        {/* Studio Viewer Controls */}
        <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-slate-700/70 bg-slate-950/85 p-1 backdrop-blur-md">
          <button
            type="button"
            onClick={() => setAutoRotate((v) => !v)}
            title="360° Otomatik Döndür"
            className={`rounded-lg p-2 transition cursor-pointer ${
              autoRotate ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-white'
            }`}
          >
            <RotateCw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowHotspots((v) => !v)}
            title="3D Bilgi Noktaları"
            className={`rounded-lg p-2 transition cursor-pointer ${
              showHotspots ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-white'
            }`}
          >
            <MapPin className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setWireframe((v) => !v)}
            title="Tel Kafes (Wireframe)"
            className={`rounded-lg p-2 transition cursor-pointer ${
              wireframe ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Layers className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            title="Ölçüm Izgarası"
            className={`rounded-lg p-2 transition cursor-pointer ${
              showGrid ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Grid3x3 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setDayLight((v) => !v)}
            title="Stüdyo / Mera Gün Işığı Modu"
            className="rounded-lg p-2 text-slate-400 transition hover:text-amber-300 cursor-pointer"
          >
            {dayLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              resetCamera();
              recoverWebGLIfLost();
            }}
            title="Kamerayı ve 3D Sahneyi Sıfırla"
            className="rounded-lg p-2 text-slate-400 transition hover:text-white cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>

        {/* Primary Action CTAs: Photo-to-3D & Pedigree PDF */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenPhoto3D}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-3.5 py-2 text-xs font-semibold text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-110 active:scale-[0.98] cursor-pointer"
          >
            <Camera className="h-4 w-4" />
            <span>Fotoğraf Çek / 3D Oluştur</span>
          </button>

          <button
            type="button"
            disabled={pdfLoading}
            onClick={handleExportPdfWithSnapshot}
            className="flex items-center gap-2 rounded-xl border border-amber-400/60 bg-slate-950/85 px-3.5 py-2 text-xs font-semibold text-amber-300 shadow-lg backdrop-blur-md transition hover:bg-slate-900 active:scale-[0.98] disabled:opacity-60 cursor-pointer"
          >
            {pdfLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileDown className="h-4 w-4" />
            )}
            <span>Pedigri PDF İndir</span>
          </button>
        </div>
      </div>
    </div>
  );
}
