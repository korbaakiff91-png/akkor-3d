import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  ExternalLink,
  FileDown,
  GitBranch,
  Save,
} from 'lucide-react';
import { api } from '../../api/client';
import type { PedigreeNode, Sheep } from '../../types/sheep';

interface PedigreeTabProps {
  sheep: Sheep;
  allSheep: Sheep[];
  onSelectSheep: (id: string) => void;
  onUpdated: () => Promise<void>;
  onDownloadPdf: () => void;
}

function AncestorCard({
  node,
  role,
  isSire,
  onSelect,
}: {
  node: PedigreeNode | null;
  role: string;
  isSire: boolean;
  onSelect: (id: string) => void;
}) {
  const accent = isSire
    ? 'border-blue-500/40 bg-blue-500/8'
    : 'border-rose-500/40 bg-rose-500/8';
  const roleColor = isSire ? 'text-blue-300' : 'text-rose-300';

  if (!node) {
    return (
      <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-2 text-[10px] text-slate-500">
        <div className="font-semibold uppercase tracking-wide">{role}</div>
        <div className="mt-0.5 italic">Kayıt girilmemiş</div>
      </div>
    );
  }

  return (
    <div
      onClick={() => node.id && onSelect(node.id)}
      className={`rounded-xl border p-2 transition ${accent} ${
        node.id ? 'cursor-pointer hover:brightness-125' : ''
      }`}
    >
      <div className={`text-[9px] font-bold uppercase tracking-wider ${roleColor}`}>{role}</div>
      <div className="mt-0.5 truncate text-xs font-bold text-white">{node.name}</div>
      <div className="font-mono-tag truncate text-[10px] text-amber-300/90">{node.ear_tag}</div>
      <div className="truncate text-[10px] text-slate-400">
        {node.breed} {node.birth_year ? `(${node.birth_year})` : ''}
      </div>
    </div>
  );
}

export function PedigreeTab({
  sheep,
  allSheep,
  onSelectSheep,
  onUpdated,
  onDownloadPdf,
}: PedigreeTabProps) {
  const [fatherId, setFatherId] = useState(sheep.father_id || '');
  const [motherId, setMotherId] = useState(sheep.mother_id || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFatherId(sheep.father_id || '');
    setMotherId(sheep.mother_id || '');
  }, [sheep.id, sheep.father_id, sheep.mother_id]);

  const rams = allSheep.filter((s) => s.gender === 'male' && s.id !== sheep.id);
  const ewes = allSheep.filter((s) => s.gender === 'female' && s.id !== sheep.id);

  const handleSaveParents = async () => {
    setSaving(true);
    try {
      await api.updateSheep(sheep.id, {
        father_id: fatherId || null,
        mother_id: motherId || null,
      });
      await onUpdated();
    } finally {
      setSaving(false);
    }
  };

  const ped = sheep.pedigree;
  const root = ped?.root;

  return (
    <div className="space-y-4">
      {/* Pedigree PDF Export Hero Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-gradient-to-r from-emerald-950/80 via-slate-900 to-amber-950/40 p-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
            <Award className="h-5 w-5" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-white">Resmi Damızlık Pedigri Sertifikası</h4>
            <p className="text-[11px] text-slate-300">
              3 nesil soyağacı, QR doğrulama, fotoğraf, 3D model, kilo grafiği & aşı özeti (A4 Yatay)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={api.getPedigreePdfUrl(sheep.id, false)}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400/50 hover:text-amber-200"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Önizle
          </a>
          <button
            type="button"
            onClick={onDownloadPdf}
            className="flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-300 cursor-pointer"
          >
            <FileDown className="h-3.5 w-3.5" />
            PDF İndir
          </button>
        </div>
      </div>

      {/* Inbreeding Warning if Common Ancestor Exists */}
      {ped?.inbreeding_warning && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <div>
            <span className="font-bold">Akrabalık (Ortak Ata) Uyarısı:</span>{' '}
            {ped.common_ancestors.map((a) => `${a.name} (${a.ear_tag})`).join(', ')} soyağacında birden fazla kolda yer alıyor.
          </div>
        </div>
      )}

      {/* Parent Assignment Controls */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
            <GitBranch className="h-3.5 w-3.5 text-emerald-400" />
            Ebeveyn Bağlantıları (Baba & Anne Seçimi)
          </h4>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveParents}
            className="flex items-center gap-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/30 cursor-pointer"
          >
            <Save className="h-3 w-3" />
            Bağlantıyı Güncelle
          </button>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="text-[10px] font-semibold text-blue-300">Baba (Koç / Sire)</span>
            <select
              value={fatherId}
              onChange={(e) => setFatherId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
            >
              <option value="">— Sürüden Baba Seçilmedi —</option>
              {rams.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.ear_tag}) — {r.breed}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[10px] font-semibold text-rose-300">Anne (Koyun / Dam)</span>
            <select
              value={motherId}
              onChange={(e) => setMotherId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
            >
              <option value="">— Sürüden Anne Seçilmedi —</option>
              {ewes.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.ear_tag}) — {e.breed}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Interactive 3-Generation Family Tree */}
      <div className="space-y-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          3 Nesil Soyağacı (Detay & 3D İçin Atalara Tıklayın)
        </h4>
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {/* Paternal Line */}
          <div className="space-y-2 rounded-xl border border-blue-500/25 bg-blue-950/15 p-2.5">
            <AncestorCard
              node={root?.father ?? null}
              role="1. Nesil • Baba (Sire)"
              isSire={true}
              onSelect={onSelectSheep}
            />
            <div className="grid grid-cols-2 gap-2">
              <AncestorCard
                node={root?.father?.father ?? null}
                role="2. Nesil • Dede (B)"
                isSire={true}
                onSelect={onSelectSheep}
              />
              <AncestorCard
                node={root?.father?.mother ?? null}
                role="2. Nesil • Babaanne"
                isSire={false}
                onSelect={onSelectSheep}
              />
            </div>
            {(root?.father?.father?.father ||
              root?.father?.father?.mother ||
              root?.father?.mother?.father ||
              root?.father?.mother?.mother) && (
              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-800/70">
                <AncestorCard
                  node={root?.father?.father?.father ?? null}
                  role="3. Nesil • B.Dede"
                  isSire={true}
                  onSelect={onSelectSheep}
                />
                <AncestorCard
                  node={root?.father?.father?.mother ?? null}
                  role="3. Nesil • B.Nine"
                  isSire={false}
                  onSelect={onSelectSheep}
                />
                <AncestorCard
                  node={root?.father?.mother?.father ?? null}
                  role="3. Nesil • B.Dede"
                  isSire={true}
                  onSelect={onSelectSheep}
                />
                <AncestorCard
                  node={root?.father?.mother?.mother ?? null}
                  role="3. Nesil • B.Nine"
                  isSire={false}
                  onSelect={onSelectSheep}
                />
              </div>
            )}
          </div>

          {/* Maternal Line */}
          <div className="space-y-2 rounded-xl border border-rose-500/25 bg-rose-950/15 p-2.5">
            <AncestorCard
              node={root?.mother ?? null}
              role="1. Nesil • Anne (Dam)"
              isSire={false}
              onSelect={onSelectSheep}
            />
            <div className="grid grid-cols-2 gap-2">
              <AncestorCard
                node={root?.mother?.father ?? null}
                role="2. Nesil • Dede (A)"
                isSire={true}
                onSelect={onSelectSheep}
              />
              <AncestorCard
                node={root?.mother?.mother ?? null}
                role="2. Nesil • Anneanne"
                isSire={false}
                onSelect={onSelectSheep}
              />
            </div>
            {(root?.mother?.father?.father ||
              root?.mother?.father?.mother ||
              root?.mother?.mother?.father ||
              root?.mother?.mother?.mother) && (
              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-800/70">
                <AncestorCard
                  node={root?.mother?.father?.father ?? null}
                  role="3. Nesil • B.Dede"
                  isSire={true}
                  onSelect={onSelectSheep}
                />
                <AncestorCard
                  node={root?.mother?.father?.mother ?? null}
                  role="3. Nesil • B.Nine"
                  isSire={false}
                  onSelect={onSelectSheep}
                />
                <AncestorCard
                  node={root?.mother?.mother?.father ?? null}
                  role="3. Nesil • B.Dede"
                  isSire={true}
                  onSelect={onSelectSheep}
                />
                <AncestorCard
                  node={root?.mother?.mother?.mother ?? null}
                  role="3. Nesil • B.Nine"
                  isSire={false}
                  onSelect={onSelectSheep}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
