import { useEffect, useState } from 'react';
import {
  Bell,
  Box,
  Download,
  LogOut,
  Plus,
  Scale,
  Settings,
  ShieldAlert,
  Smartphone,
  Syringe,
  User,
  Users,
} from 'lucide-react';
import type { AuthUser, FarmSettings, FlockStats } from '../../types/sheep';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface TopBarProps {
  settings: FarmSettings | null;
  stats: FlockStats;
  currentUser?: AuthUser | null;
  syncConnected?: boolean;
  connectedDevices?: number;
  alertFilterActive: boolean;
  onToggleAlertFilter: () => void;
  onOpenAddSheep: () => void;
  onOpenBulkVaccine: () => void;
  onOpenSettings: () => void;
  onLogout?: () => void;
}

export function TopBar({
  settings,
  stats,
  currentUser = null,
  syncConnected = false,
  connectedDevices = 1,
  alertFilterActive,
  onToggleAlertFilter,
  onOpenAddSheep,
  onOpenBulkVaccine,
  onOpenSettings,
  onLogout,
}: TopBarProps) {
  const totalAlerts = stats.overdue_alerts + stats.upcoming_alerts;
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 px-4 py-2.5 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1920px] flex-wrap items-center justify-between gap-3">
        {/* Brand Identity */}
        <div className="flex items-center gap-3">
          {settings?.farm_logo_path ? (
            <img
              src={settings.farm_logo_path}
              alt="Çiftlik Logosu"
              className="h-9 w-9 rounded-xl border border-emerald-500/40 object-cover"
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 font-extrabold text-slate-950 shadow-lg shadow-emerald-500/20">
              <Box className="h-5 w-5" />
            </div>
          )}
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-extrabold tracking-tight text-white">AKKOR 3D</h1>
              <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                PEDİGRİ & SÜRÜ
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {settings?.farm_name || 'Damızlık Koyun Takip Sistemi'}
            </p>
          </div>
        </div>

        {/* Live Flock KPI Pills */}
        <div className="hidden items-center gap-2 xl:flex">
          <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-xs">
            <Users className="h-3.5 w-3.5 text-emerald-400" />
            <span className="text-slate-400">Sürü:</span>
            <span className="font-bold text-white">{stats.total_animals} Baş</span>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-xs">
            <Scale className="h-3.5 w-3.5 text-cyan-400" />
            <span className="text-slate-400">Ort. Ağırlık:</span>
            <span className="font-bold text-white">{stats.avg_weight_kg} kg</span>
          </div>

          <button
            type="button"
            onClick={onToggleAlertFilter}
            className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
              alertFilterActive
                ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                : totalAlerts > 0
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
                : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700'
            }`}
          >
            {stats.overdue_alerts > 0 ? (
              <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
            ) : (
              <Bell className="h-3.5 w-3.5 text-amber-400" />
            )}
            <span>
              {stats.overdue_alerts > 0
                ? `${stats.overdue_alerts} Gecikmiş, ${stats.upcoming_alerts} Yaklaşan Aşı`
                : stats.upcoming_alerts > 0
                ? `${stats.upcoming_alerts} Yaklaşan Aşı`
                : 'Aşı Takvimi Güncel'}
            </span>
          </button>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSettings}
            title="Telefon, Tablet & Bilgisayar Canlı Eşitleme (QR Kod için tıklayın)"
            className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition cursor-pointer ${
              syncConnected
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                syncConnected ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'
              }`}
            />
            <Smartphone className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {syncConnected
                ? connectedDevices > 1
                  ? `Canlı Eşli (${connectedDevices} Cihaz)`
                  : 'Cihaz Eşle'
                : 'Bağlanıyor...'}
            </span>
            <span className="sm:hidden">
              {syncConnected ? `${connectedDevices}` : '...'}
            </span>
          </button>

          {installPrompt && (
            <button
              type="button"
              onClick={handleInstallPwa}
              title="AKKOR 3D'yi cihazınıza uygulama olarak yükleyin"
              className="flex items-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-cyan-300" />
              <span className="hidden md:inline">Uygulamayı Yükle</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenBulkVaccine}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-emerald-300 cursor-pointer"
          >
            <Syringe className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Toplu Aşı</span>
          </button>

          <button
            type="button"
            onClick={onOpenAddSheep}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 active:scale-[0.98] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Yeni Koyun</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            title="Çiftlik ve 3D AI Ayarları"
            className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-400 transition hover:border-slate-700 hover:text-white cursor-pointer"
          >
            <Settings className="h-4 w-4" />
          </button>

          {currentUser && onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title={`Oturumu Kapat (${currentUser.username})`}
              className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-2 text-[11px] font-semibold text-slate-300 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-200 cursor-pointer"
            >
              <User className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden md:inline max-w-[90px] truncate">{currentUser.username}</span>
              <LogOut className="h-3.5 w-3.5 text-slate-400" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
