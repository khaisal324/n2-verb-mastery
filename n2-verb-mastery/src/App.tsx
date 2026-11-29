import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookMarked,
  CheckCircle2,
  Compass,
  PlayCircle,
  Settings,
} from 'lucide-react';
import type { AppState, EnergyMode, LearningPack, VerbItem } from './types';
import { addDaysISO, getTodayISO } from './lib/date';
import {
  applyReviewCapAndShift,
  buildTodayQueue,
  clampReviewCap,
  getOrCreateTodayLog,
  isDueForReview,
  normalizeActivePacks,
  recordCardResultInState,
  syncStateForDay,
  type SessionCard,
  type TransitionResult,
} from './lib/srs';
import {
  clearRollbackSnapshot,
  createDemoProgressState,
  createFreshState,
  exportStateJSON,
  loadState,
  restoreRollbackSnapshot,
  saveRollbackSnapshot,
  saveState,
} from './lib/storage';
import { HomeView } from './components/HomeView';

// Lazy-load secondary views & modals for faster initial load and clean code splitting
const StudySessionView = lazy(() => import('./components/StudySessionView'));
const DashboardView = lazy(() => import('./components/DashboardView'));
const BankView = lazy(() => import('./components/BankView'));
const SettingsBackupModal = lazy(() => import('./components/SettingsBackupModal'));

type TabId = 'home' | 'study' | 'dashboard' | 'bank';

function TabLoadingFallback() {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center text-sm text-stone-500 animate-pulse">
      Memuat tampilan…
    </div>
  );
}

export function App() {
  const [todayISO, setTodayISO] = useState<string>(() => getTodayISO());
  const [state, setState] = useState<AppState>(() => loadState(getTodayISO()));
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [bankInitialSubTab, setBankInitialSubTab] = useState<'all' | 'ready'>('all');
  const [showSettings, setShowSettings] = useState(false);

  // Active study session state
  const [sessionQueue, setSessionQueue] = useState<SessionCard[]>([]);
  const [sessionKey, setSessionKey] = useState(0);
  const [isSinglePractice, setIsSinglePractice] = useState(false);

  // Single pure persistence effect: avoids side-effects inside state updaters & duplicate writes
  const hasMountedRef = useRef(false);
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    saveState(state);
  }, [state]);

  // Midnight date rollover watcher: keeps todayISO & Review Cap shifting accurate if tab stays open overnight
  useEffect(() => {
    const checkDayRollover = () => {
      const currentISO = getTodayISO();
      if (currentISO !== todayISO) {
        setTodayISO(currentISO);
        setState((prev) => syncStateForDay(prev, currentISO));
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkDayRollover();
      }
    };

    window.addEventListener('focus', checkDayRollover);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const intervalId = window.setInterval(checkDayRollover, 60_000);

    return () => {
      window.removeEventListener('focus', checkDayRollover);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [todayISO]);

  const todayLog = useMemo(
    () => getOrCreateTodayLog(state, todayISO),
    [state, todayISO]
  );

  const handleSelectMode = (mode: EnergyMode) => {
    setState((prev) => {
      const log = getOrCreateTodayLog(prev, todayISO);
      return {
        ...prev,
        settings: {
          ...prev.settings,
          selected_mode: mode,
        },
        daily_logs: {
          ...prev.daily_logs,
          [todayISO]: {
            ...log,
            selected_mode: mode,
          },
        },
      };
    });
  };

  const handleTogglePack = (pack: LearningPack) => {
    setState((prev) => {
      const current = normalizeActivePacks(prev.settings.active_packs);
      const exists = current.includes(pack);
      if (exists && current.length <= 1) {
        return prev; // Always keep at least 1 active pack
      }
      const nextPacks = exists
        ? current.filter((p) => p !== pack)
        : normalizeActivePacks([...current, pack]);

      return {
        ...prev,
        settings: {
          ...prev.settings,
          active_packs: nextPacks,
        },
      };
    });
  };

  const launchScheduledSession = (overrideMode?: EnergyMode) => {
    const modeToUse = overrideMode ?? state.settings.selected_mode;
    const currentLog = getOrCreateTodayLog(state, todayISO);
    const activePacks = normalizeActivePacks(state.settings.active_packs);

    // Ensure today's log is initialized with due_at_start before starting
    setState((prev) => {
      const log = getOrCreateTodayLog(prev, todayISO);
      return {
        ...prev,
        settings: {
          ...prev.settings,
          selected_mode: modeToUse,
        },
        daily_logs: {
          ...prev.daily_logs,
          [todayISO]: {
            ...log,
            selected_mode: modeToUse,
          },
        },
      };
    });

    const { queue } = buildTodayQueue(
      state.verbs,
      modeToUse,
      state.settings.review_cap,
      todayISO,
      currentLog,
      activePacks
    );

    setSessionQueue(queue);
    setIsSinglePractice(false);
    setSessionKey((k) => k + 1);
    setActiveTab('study');
  };

  const launchSinglePractice = (verbId: string) => {
    const verb = state.verbs.find((v) => v.id === verbId);
    if (!verb) return;
    setSessionQueue([
      {
        verbId: verb.id,
        kind: verb.tier === 0 ? 'new' : 'review',
      },
    ]);
    setIsSinglePractice(true);
    setSessionKey((k) => k + 1);
    setActiveTab('study');
  };

  const handleRecordResult = (
    card: SessionCard,
    result: TransitionResult,
    singlePractice: boolean
  ) => {
    setState((prev) =>
      recordCardResultInState(prev, card, result, singlePractice, todayISO)
    );
  };

  const handleAddCustomVerb = (verb: VerbItem) => {
    setState((prev) => {
      const activePacks = normalizeActivePacks(prev.settings.active_packs);
      return {
        ...prev,
        verbs: [{ ...verb, pack: activePacks[0] }, ...prev.verbs],
      };
    });
  };

  const handleUpdateReviewCap = (cap: number) => {
    const safeCap = clampReviewCap(cap);
    setState((prev) => {
      const { verbs, shiftNotice } = applyReviewCapAndShift(
        prev.verbs,
        safeCap,
        todayISO
      );
      return {
        ...prev,
        verbs,
        settings: {
          ...prev.settings,
          review_cap: safeCap,
        },
        last_shift_notice: shiftNotice ?? prev.last_shift_notice,
      };
    });
  };

  const handleToggleDefaultFurigana = (show: boolean) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        show_furigana_default: show,
      },
    }));
  };

  const handleExportJSON = () => {
    const json = exportStateJSON(state);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `n2-verb-mastery-backup-${todayISO}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Defer revocation so Safari/Firefox never abort blob download before reading it
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleApplyImportedState = (nextState: AppState) => {
    saveRollbackSnapshot(state, 'import');
    setState(nextState);
    setSessionQueue([]);
  };

  const handleRestoreRollback = (): boolean => {
    const prev = restoreRollbackSnapshot(todayISO);
    if (!prev) return false;
    clearRollbackSnapshot();
    setState(prev);
    setSessionQueue([]);
    return true;
  };

  const handleLoadDemo = () => {
    const demo = createDemoProgressState(todayISO);
    setState(demo);
    setActiveTab('home');
  };

  const handleSimulateBacklog = () => {
    setState((prev) => {
      const overdueDate = addDaysISO(todayISO, -2);
      const overloaded = prev.verbs.map((v, idx) =>
        idx < 58
          ? {
              ...v,
              tier: v.tier === 0 ? ((idx % 2 === 0 ? 1 : 2) as 1 | 2) : v.tier,
              interval_days: Math.max(1, v.interval_days || (idx % 3) + 1),
              next_review_at: overdueDate,
            }
          : v
      );

      const { verbs: cappedVerbs, shiftNotice } = applyReviewCapAndShift(
        overloaded,
        prev.settings.review_cap,
        todayISO
      );

      const dueAfterCap = cappedVerbs.filter((v) => isDueForReview(v, todayISO)).length;
      const existingLog = prev.daily_logs[todayISO];

      return {
        ...prev,
        verbs: cappedVerbs,
        last_shift_notice: shiftNotice,
        daily_logs: {
          ...prev.daily_logs,
          [todayISO]: existingLog
            ? { ...existingLog, due_at_start: dueAfterCap }
            : {
                date: todayISO,
                selected_mode: prev.settings.selected_mode,
                new_done: 0,
                review_done: 0,
                due_at_start: dueAfterCap,
                baseline_passed: false,
              },
        },
      };
    });
    setActiveTab('home');
  };

  const handleResetAll = () => {
    saveRollbackSnapshot(state, 'reset');
    const fresh = createFreshState();
    setState(fresh);
    setSessionQueue([]);
    setActiveTab('home');
  };

  const navItems: Array<{ id: TabId; label: string; icon: typeof Compass }> = [
    { id: 'home', label: 'Hari Ini', icon: Compass },
    { id: 'study', label: 'Sesi Latihan', icon: PlayCircle },
    { id: 'dashboard', label: 'Dasbor Progres', icon: BarChart3 },
    { id: 'bank', label: 'Bank Kata Kerja', icon: BookMarked },
  ];

  const handleNavClick = (id: TabId) => {
    if (id === 'study') {
      launchScheduledSession();
      return;
    }
    if (id === 'bank') {
      setBankInitialSubTab('all');
    }
    setActiveTab(id);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAF7] text-[#1C1B18]">
      {/* Top Minimal Header */}
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-[#FAFAF7]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2B4C7E] font-jp text-sm font-bold text-white shadow-xs">
              動
            </span>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-jp text-sm sm:text-base font-bold text-stone-900 tracking-tight">
                  動詞マスター N2
                </span>
                {todayLog.baseline_passed && (
                  <span
                    title="Target Minimal Hari Ini Lulus"
                    className="inline-flex items-center gap-0.5 rounded-full bg-[#2E7D5B]/12 px-2 py-0.5 text-[10px] font-semibold text-[#236B4E]"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    Lulus
                  </span>
                )}
              </div>
              <p className="text-[11px] text-stone-500 hidden sm:block">
                Active Verb Mastery · Lulus N2 &amp; Siap Pakai
              </p>
            </div>
          </button>

          {/* Desktop 4-Tab Nav */}
          <nav className="hidden md:flex items-center gap-1 rounded-xl border border-stone-200/90 bg-white p-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    isActive
                      ? 'bg-[#2B4C7E] text-white'
                      : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setShowSettings(true)}
            title="Pengaturan & Cadangan Data"
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:border-stone-300 hover:text-stone-900 transition cursor-pointer"
          >
            <Settings className="h-4 w-4" />
            <span className="hidden sm:inline">Pengaturan</span>
          </button>
        </div>

        {/* Mobile Compact 4-Tab Bar */}
        <nav className="flex md:hidden border-t border-stone-200/70 bg-white/95 px-2 py-1.5 justify-around">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`flex flex-col items-center gap-0.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  isActive ? 'text-[#2B4C7E]' : 'text-stone-500'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {activeTab === 'home' && (
          <HomeView
            state={state}
            todayISO={todayISO}
            todayLog={todayLog}
            onSelectMode={handleSelectMode}
            onTogglePack={handleTogglePack}
            onStartSession={() => launchScheduledSession()}
            onOpenDashboard={() => setActiveTab('dashboard')}
            onOpenReadyBank={() => {
              setBankInitialSubTab('ready');
              setActiveTab('bank');
            }}
            onLoadDemo={handleLoadDemo}
          />
        )}

        {activeTab === 'study' && (
          <Suspense fallback={<TabLoadingFallback />}>
            <StudySessionView
              key={sessionKey}
              initialQueue={sessionQueue}
              verbs={state.verbs}
              todayISO={todayISO}
              todayLog={todayLog}
              activeMode={state.settings.selected_mode}
              defaultFurigana={state.settings.show_furigana_default}
              isSinglePractice={isSinglePractice}
              onRecordResult={handleRecordResult}
              onExitSession={() => setActiveTab('home')}
              onOpenDashboard={() => setActiveTab('dashboard')}
              onUpgradeMode={(nextMode) => launchScheduledSession(nextMode)}
            />
          </Suspense>
        )}

        {activeTab === 'dashboard' && (
          <Suspense fallback={<TabLoadingFallback />}>
            <DashboardView
              state={state}
              todayISO={todayISO}
              onOpenReadyBank={() => {
                setBankInitialSubTab('ready');
                setActiveTab('bank');
              }}
              onPracticeVerb={launchSinglePractice}
            />
          </Suspense>
        )}

        {activeTab === 'bank' && (
          <Suspense fallback={<TabLoadingFallback />}>
            <BankView
              key={bankInitialSubTab}
              verbs={state.verbs}
              initialSubTab={bankInitialSubTab}
              onPracticeVerb={launchSinglePractice}
              onAddCustomVerb={handleAddCustomVerb}
            />
          </Suspense>
        )}
      </main>

      {/* Settings & Backup Modal */}
      {showSettings && (
        <Suspense fallback={null}>
          <SettingsBackupModal
            state={state}
            todayISO={todayISO}
            onClose={() => setShowSettings(false)}
            onUpdateReviewCap={handleUpdateReviewCap}
            onToggleDefaultFurigana={handleToggleDefaultFurigana}
            onExportJSON={handleExportJSON}
            onApplyImportedState={handleApplyImportedState}
            onRestoreRollback={handleRestoreRollback}
            onLoadDemo={handleLoadDemo}
            onSimulateBacklog={handleSimulateBacklog}
            onResetAll={handleResetAll}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
