import { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info, Plus, Scale, Trash2, TrendingUp } from 'lucide-react';
import { api } from '../../api/client';
import type { Sheep } from '../../types/sheep';
import { getBreedProfile, WEIGHT_STAGE_LABELS } from '../../utils/breeds';
import { formatDailyWeightGain } from '../../utils/formatters';

interface WeightTabProps {
  sheep: Sheep;
  onUpdated: () => Promise<void>;
}

export function WeightTab({ sheep, onUpdated }: WeightTabProps) {
  const [measuredAt, setMeasuredAt] = useState(new Date().toISOString().slice(0, 10));
  const [weightKg, setWeightKg] = useState('');
  const [stage, setStage] = useState('routine');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const breedProfile = getBreedProfile(sheep.breed);
  const targetAdult =
    sheep.gender === 'male'
      ? breedProfile.targetAdultWeightMale
      : breedProfile.targetAdultWeightFemale;

  const stats = sheep.weight_stats;
  const dailyGain = formatDailyWeightGain(stats.overall_adg_grams);

  const chartData = sheep.weights.map((w) => ({
    date: w.measured_at.slice(2),
    kg: w.weight_kg,
    stage: WEIGHT_STAGE_LABELS[w.stage] || w.stage,
  }));

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(weightKg);
    if (!Number.isFinite(num) || num <= 0) return;
    setSubmitting(true);
    try {
      await api.addWeight(sheep.id, {
        measured_at: measuredAt,
        weight_kg: num,
        stage,
        notes,
      });
      setWeightKg('');
      setNotes('');
      await onUpdated();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    await api.deleteWeight(id);
    await onUpdated();
  };

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
          <div className="text-[10px] text-slate-400">Son Ağırlık</div>
          <div className="mt-0.5 text-base font-bold text-emerald-300">
            {stats.latest_weight_kg ? `${stats.latest_weight_kg.toFixed(1)} kg` : '-'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
          <div className="text-[10px] text-slate-400">Son Değişim</div>
          <div
            className={`mt-0.5 text-base font-bold ${
              (stats.weight_delta_kg ?? 0) >= 0 ? 'text-cyan-300' : 'text-rose-400'
            }`}
          >
            {stats.weight_delta_kg !== null
              ? `${stats.weight_delta_kg > 0 ? '+' : ''}${stats.weight_delta_kg} kg`
              : '-'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
          <div className="text-[10px] text-slate-400">90. Gün Kesim</div>
          <div className="mt-0.5 text-base font-bold text-amber-300">
            {stats.weaning_90d_kg ? `${stats.weaning_90d_kg.toFixed(1)} kg` : '-'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5" title={dailyGain.explanation}>
          <div className="text-[10px] text-slate-400">Günlük Kilo Artışı</div>
          <div className="mt-0.5 flex items-baseline gap-1 text-base font-bold text-white">
            <TrendingUp className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>{dailyGain.kpiValue}</span>
            {dailyGain.kpiValue !== '-' && (
              <span className="text-[10px] font-medium text-slate-400">{dailyGain.kpiUnit}</span>
            )}
          </div>
        </div>
      </div>

      {dailyGain.isUnusual && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-950/20 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>{dailyGain.explanation}</span>
        </div>
      )}

      {/* Recharts Growth Chart */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-xs font-bold text-slate-200">Canlı Ağırlık Gelişim Eğrisi</h4>
          <span className="text-[10px] text-slate-400">
            Irk Hedefi ({sheep.breed}): <strong className="text-amber-300">{targetAdult} kg</strong>
          </span>
        </div>

        <div className="h-44 w-full">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="weightFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#020617',
                    borderColor: '#334155',
                    borderRadius: '10px',
                    fontSize: '11px',
                  }}
                  formatter={(val: number) => [`${val.toFixed(1)} kg`, 'Ağırlık']}
                />
                <ReferenceLine
                  y={targetAdult}
                  stroke="#f59e0b"
                  strokeDasharray="4 4"
                  label={{ value: 'Irk Hedefi', fill: '#f59e0b', fontSize: 9, position: 'insideTopRight' }}
                />
                <Area
                  type="monotone"
                  dataKey="kg"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fill="url(#weightFill)"
                  dot={{ r: 3.5, fill: '#34d399', stroke: '#020617', strokeWidth: 1.5 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-slate-500">
              Henüz tartım kaydı yok.
            </div>
          )}
        </div>
      </div>

      {/* Add New Weight Measurement */}
      <form
        onSubmit={handleAdd}
        className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5"
      >
        <h4 className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
          <Scale className="h-3.5 w-3.5" />
          Yeni Tartım Kaydet (3D Model Hacmi Otomatik Güncellenir)
        </h4>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <input
            type="number"
            step="0.1"
            min="0.5"
            max="250"
            required
            value={weightKg}
            onChange={(e) => setWeightKg(e.target.value)}
            placeholder="Ağırlık (kg)"
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
          />
          <input
            type="date"
            required
            value={measuredAt}
            onChange={(e) => setMeasuredAt(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          />
          <select
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            className="col-span-2 sm:col-span-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          >
            {Object.entries(WEIGHT_STAGE_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Tartım notu (örn. mera dönüşü, besi sonu)"
            className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          />
          <button
            type="submit"
            disabled={submitting}
            className="flex items-center gap-1 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Kaydet
          </button>
        </div>
      </form>

      {/* Weight History Table */}
      <div className="space-y-1.5">
        {[...sheep.weights].reverse().map((w) => (
          <div
            key={w.id}
            className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-xs"
          >
            <div className="flex items-center gap-3">
              <span className="font-bold text-emerald-300 w-16">{w.weight_kg.toFixed(1)} kg</span>
              <div>
                <div className="font-medium text-slate-200">
                  {WEIGHT_STAGE_LABELS[w.stage] || w.stage}
                </div>
                <div className="text-[10px] text-slate-500">
                  {w.measured_at} {w.notes ? `• ${w.notes}` : ''}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleDelete(w.id)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
