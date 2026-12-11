import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileText,
  GitBranch,
  Loader2,
  RefreshCw,
  Scale,
  Syringe,
  Tag,
} from 'lucide-react';
import { api } from './api/client';
import { AuthScreen } from './components/auth/AuthScreen';
import { IdentityTab } from './components/details/IdentityTab';
import { PedigreeTab } from './components/details/PedigreeTab';
import { VaccinationTab } from './components/details/VaccinationTab';
import { WeightTab } from './components/details/WeightTab';
import { SheepSidebar } from './components/layout/SheepSidebar';
import { TopBar } from './components/layout/TopBar';
import { AddSheepModal } from './components/modals/AddSheepModal';
import { BulkVaccineModal } from './components/modals/BulkVaccineModal';
import { SettingsModal } from './components/modals/SettingsModal';
import { PhotoTo3DModal } from './components/viewer3d/PhotoTo3DModal';
import { Sheep3DStage } from './components/viewer3d/Sheep3DStage';
import type { AuthUser, FarmSettings, FlockStats, ModelJob, Sheep } from './types/sheep';

type DetailTab = 'identity' | 'vaccines' | 'weights' | 'pedigree';

export function App() {
  const [authState, setAuthState] = useState<'checking' | 'locked' | 'ready'>('checking');
  const [setupRequired, setSetupRequired] = useState(false);
  const [pinRequired, setPinRequired] = useState(false);
  const [rememberedUsername, setRememberedUsername] = useState('');
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [sheepList, setSheepList] = useState<Sheep[]>([]);
  const [stats, setStats] = useState<FlockStats>({
    total_animals: 0,
    overdue_alerts: 0,
    upcoming_alerts: 0,
    glb_model_count: 0,
    avg_weight_kg: 0,
  });
  const [settings, setSettings] = useState<FarmSettings | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedSheep, setSelectedSheep] = useState<Sheep | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('pedigree');

  // Filters
  const [search, setSearch] = useState('');
  const [genderFilter, setGenderFilter] = useState('all');
  const [alertOnly, setAlertOnly] = useState(false);

  // Modals & Jobs
  const [showAddModal, setShowAddModal] = useState(false);
  const [showPhoto3DModal, setShowPhoto3DModal] = useState(false);
  const [showBulkVaccineModal, setShowBulkVaccineModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [activeJob, setActiveJob] = useState<ModelJob | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [syncConnected, setSyncConnected] = useState(false);
  const [connectedDevices, setConnectedDevices] = useState(1);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const refreshAllRef = useRef<() => Promise<void>>(async () => {});

  const fetchList = useCallback(async () => {
    const res = await api.listSheep({
      search: search || undefined,
      gender: genderFilter !== 'all' ? genderFilter : undefined,
      alert: alertOnly ? 'due' : undefined,
    });
    setSheepList(res.items);
    setStats(res.stats);
    setLoadingList(false);
    setSelectedId((prev) => {
      if (prev && res.items.some((i) => i.id === prev)) return prev;
      // Default to flagship Akkor Alparslan if present, else first item
      const hero = res.items.find((i) => i.id === 'shp-g1-hero');
      return hero?.id ?? res.items[0]?.id ?? null;
    });
  }, [search, genderFilter, alertOnly]);

  const fetchSelectedDetails = useCallback(async (id: string | null) => {
    if (!id) {
      setSelectedSheep(null);
      return;
    }
    try {
      const detail = await api.getSheep(id);
      setSelectedSheep(detail);
      if (
        detail.latest_model_job &&
        (detail.latest_model_job.status === 'queued' || detail.latest_model_job.status === 'processing')
      ) {
        setActiveJob(detail.latest_model_job);
      } else {
        setActiveJob(null);
      }
    } catch {
      setSelectedSheep(null);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    await fetchList();
    if (selectedId) {
      await fetchSelectedDetails(selectedId);
    }
  }, [fetchList, fetchSelectedDetails, selectedId]);

  useEffect(() => {
    refreshAllRef.current = refreshAll;
  }, [refreshAll]);

  useEffect(() => {
    api
      .getAuthStatus()
      .then(async (res) => {
        setSetupRequired(Boolean(res.setup_required));
        setPinRequired(Boolean(res.pin_required));
        const savedUser =
          localStorage.getItem('akkor_remembered_username') || res.last_username || '';
        setRememberedUsername(savedUser);

        if (!res.auth_required) {
          setCurrentUser(res.user ?? null);
          setAuthState('ready');
          return;
        }

        // Require password on every fresh app window launch (sessionStorage resets when window closes,
        // while staying unlocked on F5 refresh within the same open window)
        const windowUnlocked = sessionStorage.getItem('akkor_window_unlocked') === '1';
        if (res.authenticated && windowUnlocked) {
          setCurrentUser(res.user ?? null);
          setAuthState('ready');
        } else {
          if (res.authenticated && !windowUnlocked) {
            await api.logout().catch(() => {});
          }
          setCurrentUser(null);
          setAuthState('locked');
        }
      })
      .catch(() => {
        setAuthState('ready');
      });
  }, []);

  const handleLogout = async () => {
    sessionStorage.removeItem('akkor_window_unlocked');
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setCurrentUser(null);
    setSetupRequired(false);
    setShowSettingsModal(false);
    setAuthState('locked');
  };

  // Triple-Layer Real-Time Multi-Device Sync (Phone <-> Tablet <-> PC):
  // 1) Instant SSE push with automatic reconnect
  // 2) Immediate resync on screen unlock / tab focus / network reconnect
  // 3) Lightweight 4s version watchdog so iOS/Android sleep never leaves stale data
  useEffect(() => {
    if (authState !== 'ready') return;
    let debounceTimer: number | null = null;
    let reconnectTimer: number | null = null;
    let es: EventSource | null = null;
    let disposed = false;
    let lastSeenVersion = 0;

    const triggerSyncRefresh = (entity?: string, showToast = true) => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        refreshAllRef.current();
        if (!entity || entity === 'settings') {
          api.getSettings().then(setSettings).catch(() => {});
        }
        if (showToast) {
          setSyncToast('Tüm cihazlarla anlık eşitlendi');
          window.setTimeout(() => setSyncToast(null), 2200);
        }
      }, 160);
    };

    const checkVersionNow = async (showToastIfChanged: boolean) => {
      try {
        const state = await api.getSyncVersion();
        setConnectedDevices(Math.max(1, state.connected_devices));
        setSyncConnected(true);
        if (lastSeenVersion === 0) {
          lastSeenVersion = state.version;
        } else if (state.version > lastSeenVersion) {
          lastSeenVersion = state.version;
          triggerSyncRefresh(state.last_entity, showToastIfChanged);
        }
      } catch {
        setSyncConnected(false);
      }
    };

    const connectSse = () => {
      if (disposed) return;
      try {
        es?.close();
        es = new EventSource('/api/events');
        es.onopen = () => setSyncConnected(true);
        es.onerror = () => {
          setSyncConnected(false);
          es?.close();
          if (!disposed) {
            if (reconnectTimer) window.clearTimeout(reconnectTimer);
            reconnectTimer = window.setTimeout(connectSse, 3000);
          }
        };
        es.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data) as {
              type: 'connected' | 'clients' | 'sync';
              version?: number;
              clients?: number;
              entity?: string;
            };
            setSyncConnected(true);
            if (typeof msg.clients === 'number') {
              setConnectedDevices(Math.max(1, msg.clients));
            }
            if (typeof msg.version === 'number') {
              if (lastSeenVersion > 0 && msg.version > lastSeenVersion && msg.type !== 'sync') {
                triggerSyncRefresh(msg.entity, true);
              }
              lastSeenVersion = Math.max(lastSeenVersion, msg.version);
            }
            if (msg.type === 'sync') {
              triggerSyncRefresh(msg.entity, true);
            }
          } catch {
            // ignore keepalive
          }
        };
      } catch {
        setSyncConnected(false);
      }
    };

    connectSse();
    checkVersionNow(false);

    const onWake = () => {
      if (document.visibilityState === 'visible') {
        checkVersionNow(true);
        if (!es || es.readyState === EventSource.CLOSED) {
          connectSse();
        }
      }
    };

    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('online', onWake);

    const watchdog = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        checkVersionNow(true);
      }
    }, 4000);

    return () => {
      disposed = true;
      if (debounceTimer) window.clearTimeout(debounceTimer);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      window.clearInterval(watchdog);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('online', onWake);
      es?.close();
    };
  }, [authState]);

  useEffect(() => {
    if (authState !== 'ready') return;
    api.getSettings().then(setSettings).catch(() => {});
  }, [authState]);

  useEffect(() => {
    if (authState !== 'ready') return;
    fetchList();
  }, [authState, fetchList]);

  useEffect(() => {
    if (authState !== 'ready') return;
    fetchSelectedDetails(selectedId);
  }, [authState, selectedId, fetchSelectedDetails]);

  // Poll active external AI 3D model job every 3 seconds until complete
  useEffect(() => {
    if (!activeJob || (activeJob.status !== 'queued' && activeJob.status !== 'processing')) {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const updated = await api.pollModelJob(activeJob.id);
        setActiveJob(updated);
        if (updated.status === 'succeeded' || updated.status === 'failed') {
          await refreshAll();
        }
      } catch {
        clearInterval(timer);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [activeJob, refreshAll]);

  const handleToggleModelMode = async (mode: 'parametric' | 'glb') => {
    if (!selectedSheep) return;
    await api.updateSheep(selectedSheep.id, { active_model_type: mode });
    await refreshAll();
  };

  const handleExportPedigreePdf = async (snapshotDataUrl: string | null) => {
    if (!selectedSheep) return;
    setPdfLoading(true);
    try {
      if (snapshotDataUrl) {
        await api.saveModelSnapshot(selectedSheep.id, snapshotDataUrl);
      }
      const url = api.getPedigreePdfUrl(selectedSheep.id, true);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Pedigri_${selectedSheep.ear_tag}_${selectedSheep.name}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setPdfLoading(false);
    }
  };

  const tabs: Array<{ id: DetailTab; label: string; icon: typeof Tag; badge?: number }> = [
    { id: 'pedigree', label: 'Pedigri & PDF', icon: GitBranch },
    { id: 'weights', label: 'Kilo Takibi', icon: Scale },
    {
      id: 'vaccines',
      label: 'Aşı Takibi',
      icon: Syringe,
      badge:
        (selectedSheep?.vaccine_summary?.overdue_count || 0) +
        (selectedSheep?.vaccine_summary?.upcoming_count || 0),
    },
    { id: 'identity', label: 'Künye', icon: Tag },
  ];

  if (authState === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
      </div>
    );
  }

  if (authState === 'locked') {
    return (
      <AuthScreen
        setupRequired={setupRequired}
        pinRequired={pinRequired}
        rememberedUsername={rememberedUsername}
        onAuthenticated={(user) => {
          sessionStorage.setItem('akkor_window_unlocked', '1');
          if (user?.username) {
            localStorage.setItem('akkor_remembered_username', user.username);
            setRememberedUsername(user.username);
          }
          setCurrentUser(user);
          setSetupRequired(false);
          setAuthState('ready');
        }}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100 lg:h-screen lg:overflow-hidden">
      <TopBar
        settings={settings}
        stats={stats}
        currentUser={currentUser}
        syncConnected={syncConnected}
        connectedDevices={connectedDevices}
        alertFilterActive={alertOnly}
        onToggleAlertFilter={() => setAlertOnly((v) => !v)}
        onOpenAddSheep={() => setShowAddModal(true)}
        onOpenBulkVaccine={() => setShowBulkVaccineModal(true)}
        onOpenSettings={() => setShowSettingsModal(true)}
        onLogout={handleLogout}
      />

      {syncToast && (
        <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-xl border border-emerald-400/50 bg-slate-950/92 px-3.5 py-2 text-xs font-semibold text-emerald-200 shadow-xl backdrop-blur-md">
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-400" />
          <span>{syncToast}</span>
        </div>
      )}

      {/* Main 3-Panel Studio Workspace (Center Stage = 3D Sheep Model) */}
      <main className="mx-auto grid w-full max-w-[1920px] flex-1 min-h-0 grid-cols-1 gap-3 p-3 lg:grid-cols-12 lg:overflow-hidden">
        {/* LEFT PANEL: Flock Directory */}
        <section className="lg:col-span-3 xl:col-span-2 lg:h-full lg:min-h-0 lg:overflow-hidden">
          {loadingList ? (
            <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/60">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
            </div>
          ) : (
            <SheepSidebar
              items={sheepList}
              selectedId={selectedId}
              search={search}
              genderFilter={genderFilter}
              alertOnly={alertOnly}
              onSearchChange={setSearch}
              onGenderFilterChange={setGenderFilter}
              onToggleAlertOnly={() => setAlertOnly((v) => !v)}
              onSelect={(id) => setSelectedId(id)}
            />
          )}
        </section>

        {/* CENTER STAGE: Interactive 3D Sheep Viewer */}
        <section className="min-h-[430px] lg:col-span-5 xl:col-span-6 lg:h-full">
          <Sheep3DStage
            sheep={selectedSheep}
            activeJob={activeJob}
            onOpenPhoto3D={() => setShowPhoto3DModal(true)}
            onExportPedigreePdf={handleExportPedigreePdf}
            onSelectTab={(tab) => setActiveTab(tab)}
            onToggleModelMode={handleToggleModelMode}
            pdfLoading={pdfLoading}
          />
        </section>

        {/* RIGHT PANEL: Animal Detail Inspector (Pedigree PDF, Weights, Vaccines, Identity) */}
        <section className="flex flex-col overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-900/70 backdrop-blur-md lg:col-span-4 xl:col-span-4 lg:h-full">
          {selectedSheep ? (
            <>
              {/* Tabs Header */}
              <div className="grid grid-cols-4 border-b border-slate-800 bg-slate-950/60 p-1.5 gap-1">
                {tabs.map((t) => {
                  const Icon = t.icon;
                  const active = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`relative flex flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-2 text-[11px] font-semibold transition cursor-pointer ${
                        active
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span className="truncate">{t.label}</span>
                      {t.badge && t.badge > 0 ? (
                        <span className="absolute right-1.5 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                          {t.badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {/* Active Tab Content */}
              <div className="flex-1 overflow-y-auto p-3.5">
                {activeTab === 'identity' && (
                  <IdentityTab
                    sheep={selectedSheep}
                    onUpdated={refreshAll}
                    onDeleted={async () => {
                      setSelectedId(null);
                      await fetchList();
                    }}
                  />
                )}
                {activeTab === 'vaccines' && (
                  <VaccinationTab
                    sheep={selectedSheep}
                    allSheep={sheepList}
                    defaultVet={settings?.veterinarian_name}
                    onUpdated={refreshAll}
                  />
                )}
                {activeTab === 'weights' && (
                  <WeightTab sheep={selectedSheep} onUpdated={refreshAll} />
                )}
                {activeTab === 'pedigree' && (
                  <PedigreeTab
                    sheep={selectedSheep}
                    allSheep={sheepList}
                    onSelectSheep={(id) => setSelectedId(id)}
                    onUpdated={refreshAll}
                    onDownloadPdf={() => handleExportPedigreePdf(null)}
                  />
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-500">
              <FileText className="mb-2 h-10 w-10 text-slate-700" />
              <p className="text-xs">Detayları görmek için soldan bir koyun seçin veya yeni kayıt oluşturun.</p>
            </div>
          )}
        </section>
      </main>

      {/* Modals */}
      {showAddModal && (
        <AddSheepModal
          allSheep={sheepList}
          onClose={() => setShowAddModal(false)}
          onCreated={async (created, job) => {
            await fetchList();
            setSelectedId(created.id);
            if (job) setActiveJob(job);
          }}
        />
      )}

      {showPhoto3DModal && selectedSheep && (
        <PhotoTo3DModal
          sheep={selectedSheep}
          settings={settings}
          onClose={() => setShowPhoto3DModal(false)}
          onJobStarted={(job) => setActiveJob(job)}
          onRefresh={refreshAll}
        />
      )}

      {showBulkVaccineModal && (
        <BulkVaccineModal
          allSheep={sheepList}
          defaultVet={settings?.veterinarian_name}
          onClose={() => setShowBulkVaccineModal(false)}
          onCompleted={refreshAll}
        />
      )}

      {showSettingsModal && settings && (
        <SettingsModal
          settings={settings}
          currentUser={currentUser}
          onClose={() => setShowSettingsModal(false)}
          onSaved={(updated) => setSettings(updated)}
          onDataReset={async () => {
            setSelectedId(null);
            await fetchList();
          }}
        />
      )}
    </div>
  );
}

export default App;
