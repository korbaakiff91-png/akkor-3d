import { Html } from '@react-three/drei';
import type { Sheep } from '../../types/sheep';

interface ModelHotspotsProps {
  sheep: Sheep;
  onSelectTab: (tab: 'identity' | 'weights' | 'vaccines' | 'pedigree') => void;
}

export function ModelHotspots({ sheep, onSelectTab }: ModelHotspotsProps) {
  const weight = sheep.weight_stats?.latest_weight_kg ?? sheep.birth_weight_kg;
  const scale = 0.68 + ((Math.max(12, Math.min(140, weight || 65)) - 12) / 128) * 0.5;
  const vAlert = sheep.vaccine_summary?.alert_level || 'none';

  const alertDotColor =
    vAlert === 'overdue'
      ? 'bg-rose-500 ring-rose-400/50'
      : vAlert === 'upcoming'
      ? 'bg-amber-400 ring-amber-300/50'
      : 'bg-emerald-400 ring-emerald-300/50';

  const alertLabel =
    vAlert === 'overdue'
      ? `${sheep.vaccine_summary.overdue_count} Gecikmiş Aşı`
      : vAlert === 'upcoming'
      ? `${sheep.vaccine_summary.days_until_next} gün kaldı`
      : 'Aşılar Güncel';

  return (
    <group scale={[scale, scale, scale]}>
      {/* Ear Tag Hotspot */}
      <Html position={[0.32, 1.46, 0.84]} center distanceFactor={5} zIndexRange={[10, 0]}>
        <button
          type="button"
          onClick={() => onSelectTab('identity')}
          className="group flex items-center gap-1 rounded-full border border-amber-400/50 bg-slate-950/85 px-2 py-0.5 text-[10px] font-semibold text-amber-200 shadow-lg backdrop-blur-md transition hover:scale-105 hover:border-amber-300 hover:bg-slate-900 whitespace-nowrap cursor-pointer"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-amber-400 ring-2 ring-amber-400/40" />
          <span className="font-mono-tag">{sheep.ear_tag}</span>
        </button>
      </Html>

      {/* Weight & BCS Hotspot */}
      <Html position={[0, 1.32, -0.15]} center distanceFactor={5} zIndexRange={[10, 0]}>
        <button
          type="button"
          onClick={() => onSelectTab('weights')}
          className="group flex items-center gap-1 rounded-full border border-emerald-400/50 bg-slate-950/85 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 shadow-lg backdrop-blur-md transition hover:scale-105 hover:border-emerald-300 hover:bg-slate-900 whitespace-nowrap cursor-pointer"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 ring-2 ring-emerald-400/40" />
          <span>{weight ? `${weight.toFixed(1)} kg` : 'Tartım Yok'}</span>
          {sheep.weight_stats?.overall_adg_grams ? (
            <span className="text-[9px] text-slate-400">
              • {sheep.weight_stats.overall_adg_grams}g/gün
            </span>
          ) : null}
        </button>
      </Html>

      {/* Vaccination Health Hotspot */}
      <Html position={[-0.36, 0.96, 0.2]} center distanceFactor={5} zIndexRange={[10, 0]}>
        <button
          type="button"
          onClick={() => onSelectTab('vaccines')}
          className="group flex items-center gap-1 rounded-full border border-slate-600/70 bg-slate-950/85 px-2 py-0.5 text-[10px] font-semibold text-slate-100 shadow-lg backdrop-blur-md transition hover:scale-105 hover:border-slate-400 hover:bg-slate-900 whitespace-nowrap cursor-pointer"
        >
          <span className={`h-1.5 w-1.5 rounded-full ring-2 ${alertDotColor}`} />
          <span>{alertLabel}</span>
        </button>
      </Html>
    </group>
  );
}
