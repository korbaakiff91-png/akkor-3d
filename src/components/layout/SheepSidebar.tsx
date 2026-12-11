import { Baby, Search, ShieldAlert, Sparkles, CheckCircle2, Clock } from 'lucide-react';
import type { Sheep } from '../../types/sheep';
import { getPregnancyInfo } from '../../utils/formatters';

interface SheepSidebarProps {
  items: Sheep[];
  selectedId: string | null;
  search: string;
  genderFilter: string;
  alertOnly: boolean;
  onSearchChange: (val: string) => void;
  onGenderFilterChange: (val: string) => void;
  onToggleAlertOnly: () => void;
  onSelect: (id: string) => void;
}

export function SheepSidebar({
  items,
  selectedId,
  search,
  genderFilter,
  alertOnly,
  onSearchChange,
  onGenderFilterChange,
  onToggleAlertOnly,
  onSelect,
}: SheepSidebarProps) {
  return (
    <aside className="flex h-full flex-col rounded-2xl border border-slate-800/90 bg-slate-900/70 backdrop-blur-md overflow-hidden">
      {/* Search & Filters Header */}
      <div className="border-b border-slate-800/80 p-3 space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Küpe no, ad veya ırk ara..."
            className="w-full rounded-xl border border-slate-700/80 bg-slate-950/90 py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: 'Tümü' },
            { id: 'male', label: 'Koç' },
            { id: 'female', label: 'Koyun' },
          ].map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => onGenderFilterChange(chip.id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                genderFilter === chip.id
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'border border-slate-800 bg-slate-950/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              {chip.label}
            </button>
          ))}

          <button
            type="button"
            onClick={onToggleAlertOnly}
            className={`ml-auto rounded-lg px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
              alertOnly
                ? 'border border-amber-400/60 bg-amber-500/20 text-amber-200'
                : 'border border-slate-800 bg-slate-950/60 text-slate-400 hover:text-amber-300'
            }`}
          >
            Aşı Uyarısı
          </button>
        </div>
      </div>

      {/* Flock List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {items.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            Kriterlere uygun koyun bulunamadı.
          </div>
        ) : (
          items.map((item) => {
            const selected = item.id === selectedId;
            const alertLevel = item.vaccine_summary?.alert_level;
            const weight = item.weight_stats?.latest_weight_kg ?? item.birth_weight_kg;
            const preg = getPregnancyInfo(item);

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                className={`group flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition cursor-pointer ${
                  selected
                    ? 'border-emerald-500/60 bg-emerald-500/12 shadow-md shadow-emerald-950/40'
                    : 'border-slate-800/70 bg-slate-950/50 hover:border-slate-700 hover:bg-slate-900/90'
                }`}
              >
                {/* Avatar / Color Indicator */}
                <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-slate-700/80 bg-slate-900">
                  {item.primary_photo ? (
                    <img
                      src={item.primary_photo}
                      alt={item.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div
                      className="flex h-full w-full flex-col items-center justify-center"
                      style={{
                        background: `linear-gradient(135deg, ${item.coat_color_hex} 55%, ${item.face_color_hex} 55%)`,
                      }}
                    >
                      <span className="rounded bg-slate-950/75 px-1 text-[9px] font-bold text-white">
                        {item.gender === 'male' ? 'KOÇ' : 'KYN'}
                      </span>
                    </div>
                  )}
                  {item.model_glb_path && (
                    <span
                      title="AI 3D .GLB Model Mevcut"
                      className="absolute bottom-0.5 right-0.5 rounded bg-cyan-500 p-0.5 text-slate-950"
                    >
                      <Sparkles className="h-2.5 w-2.5" />
                    </span>
                  )}
                </div>

                {/* Metadata */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-xs font-bold text-slate-100 group-hover:text-white">
                      {item.name}
                    </span>
                    <span className="shrink-0 text-xs font-bold text-emerald-300">
                      {weight ? `${weight.toFixed(1)} kg` : '-'}
                    </span>
                  </div>

                  <div className="mt-0.5 flex items-center justify-between gap-1">
                    <span className="font-mono-tag truncate text-[10px] text-amber-300/90">
                      {item.ear_tag}
                    </span>
                    <span className="truncate text-[10px] text-slate-400">{item.breed}</span>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center justify-between gap-1">
                    <div className="flex items-center gap-1 min-w-0">
                      {preg.isPregnant && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-fuchsia-400/50 bg-fuchsia-500/20 px-1.5 py-0.5 text-[9px] font-bold text-fuchsia-200">
                          <Baby className="h-2.5 w-2.5" />
                          {preg.daysLeft !== null ? `Gebe (${preg.daysLeft}g)` : 'Gebe'}
                        </span>
                      )}
                      <span className="truncate text-[10px] text-slate-500">{item.flock_group}</span>
                    </div>
                    {alertLevel === 'overdue' && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-rose-300">
                        <ShieldAlert className="h-2.5 w-2.5" />
                        Gecikmiş
                      </span>
                    )}
                    {alertLevel === 'upcoming' && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300">
                        <Clock className="h-2.5 w-2.5" />
                        Yaklaşan
                      </span>
                    )}
                    {alertLevel === 'ok' && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
                        <CheckCircle2 className="h-2.5 w-2.5" />
                        Güncel
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Footer count */}
      <div className="border-t border-slate-800/80 px-3 py-2 text-[11px] text-slate-400 flex items-center justify-between">
        <span>Toplam {items.length} kayıt listeleniyor</span>
        <span className="text-emerald-400/90">3D için seçin</span>
      </div>
    </aside>
  );
}
