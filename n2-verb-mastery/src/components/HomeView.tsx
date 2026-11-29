import { useMemo } from 'react';
import {
  ArrowRight,
  Award,
  BatteryLow,
  BatteryMedium,
  Zap,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  Flame,
  BookOpen,
  Package,
} from 'lucide-react';
import {
  ENERGY_MODES,
  LEARNING_PACKS,
  type AppState,
  type DailyLog,
  type EnergyMode,
  type LearningPack,
} from '../types';
import { formatIndoFull } from '../lib/date';
import {
  buildTodayQueue,
  calculateDashboardMetrics,
  getDailyTargets,
  isDueForReview,
  LOW_NEW_TARGET,
  LOW_REVIEW_TARGET,
  normalizeActivePacks,
} from '../lib/srs';

interface HomeViewProps {
  state: AppState;
  todayISO: string;
  todayLog: DailyLog;
  onSelectMode: (mode: EnergyMode) => void;
  onTogglePack: (pack: LearningPack) => void;
  onStartSession: () => void;
  onOpenDashboard: () => void;
  onOpenReadyBank: () => void;
  onLoadDemo: () => void;
}

export function HomeView({
  state,
  todayISO,
  todayLog,
  onSelectMode,
  onTogglePack,
  onStartSession,
  onOpenDashboard,
  onOpenReadyBank,
  onLoadDemo,
}: HomeViewProps) {
  const mode = state.settings.selected_mode;
  const reviewCap = state.settings.review_cap;
  const activePacks = useMemo(
    () => normalizeActivePacks(state.settings.active_packs),
    [state.settings.active_packs]
  );
  const activePackSet = useMemo(() => new Set(activePacks), [activePacks]);
  const targets = useMemo(
    () => getDailyTargets(mode, reviewCap),
    [mode, reviewCap]
  );

  const { queue, dueRemaining, newRemaining } = useMemo(
    () =>
      buildTodayQueue(
        state.verbs,
        mode,
        reviewCap,
        todayISO,
        todayLog,
        activePacks
      ),
    [state.verbs, mode, reviewCap, todayISO, todayLog, activePacks]
  );

  const metrics = useMemo(
    () => calculateDashboardMetrics(state, todayISO),
    [state, todayISO]
  );

  const { totalDueNow, unseenInActivePacks, qTier0, qTier1, qTier2, qTier3 } =
    useMemo(() => {
      const verbById = new Map(state.verbs.map((v) => [v.id, v]));
      let due = 0;
      let unseen = 0;
      for (const v of state.verbs) {
        if (isDueForReview(v, todayISO)) due += 1;
        if (v.tier === 0 && activePackSet.has(v.pack)) unseen += 1;
      }

      let t0 = 0;
      let t1 = 0;
      let t2 = 0;
      let t3 = 0;
      for (const c of queue) {
        const v = verbById.get(c.verbId);
        if (!v) continue;
        if (v.tier === 0) t0 += 1;
        else if (v.tier === 1) t1 += 1;
        else if (v.tier === 2) t2 += 1;
        else t3 += 1;
      }

      return {
        totalDueNow: due,
        unseenInActivePacks: unseen,
        qTier0: t0,
        qTier1: t1,
        qTier2: t2,
        qTier3: t3,
      };
    }, [state.verbs, todayISO, activePackSet, queue]);

  const availablePacks = LEARNING_PACKS.filter((p) => p.available);

  const nextUnenabledPack =
    unseenInActivePacks <= 5
      ? availablePacks.find((p) => !activePackSet.has(p.id)) ?? null
      : null;

  const isBrandNewUser =
    metrics.tierCounts[1] === 0 &&
    metrics.tierCounts[2] === 0 &&
    metrics.tierCounts[3] === 0 &&
    todayLog.new_done === 0;

  const modeIcons: Record<EnergyMode, typeof BatteryLow> = {
    low: BatteryLow,
    normal: BatteryMedium,
    peak: Zap,
  };

  const newPct = Math.min(
    100,
    Math.round((todayLog.new_done / Math.max(1, targets.newTarget)) * 100)
  );
  const effectiveReviewGoal = Math.min(
    targets.reviewTarget,
    Math.max(todayLog.due_at_start, todayLog.review_done + totalDueNow)
  );
  const reviewPct =
    effectiveReviewGoal === 0
      ? 100
      : Math.min(100, Math.round((todayLog.review_done / effectiveReviewGoal) * 100));

  return (
    <div className="space-y-6 animate-card-in">
      {/* Top Greeting & Baseline Status Banner */}
      <section
        className={`rounded-2xl border p-5 sm:p-6 transition-colors ${
          todayLog.baseline_passed
            ? 'border-[#2E7D5B]/30 bg-[#2E7D5B]/[0.06]'
            : 'border-stone-200/90 bg-white'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
              {formatIndoFull(todayISO)} · Fokus Kata Kerja JLPT N2 ({metrics.totalVerbs} Kata)
            </p>
            {todayLog.baseline_passed ? (
              <>
                <div className="flex items-center gap-2 text-[#236B4E]">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <h2 className="text-lg sm:text-xl font-bold">
                    Hari Ini Lulus! Garis Dasar Tercapai
                  </h2>
                </div>
                <p className="text-sm text-stone-600 max-w-2xl">
                  Target minimal harian (Mode Low) sudah tuntas. Anda bebas berhenti hari ini dengan tenang tanpa rasa bersalah, atau lanjut santai jika energi masih tersisa.
                </p>
              </>
            ) : (
              <>
                <h2 className="text-lg sm:text-xl font-bold text-stone-900">
                  Pilih Energi Hari Ini &amp; Mulai dalam 1 Klik
                </h2>
                <p className="text-sm text-stone-600 max-w-2xl">
                  Cukup selesaikan <strong className="text-stone-800">Mode Low ({LOW_NEW_TARGET} kata kerja baru + hingga {LOW_REVIEW_TARGET} review)</strong> agar hari ini langsung dihitung <strong className="text-[#236B4E]">Lulus</strong> — nol penalti saat hari sedang lelah.
                </p>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white/90 px-3 py-1.5 text-xs font-medium text-stone-700">
              <ShieldCheck className="h-3.5 w-3.5 text-[#2B4C7E]" />
              <span>Review Cap: maks. {reviewCap}/hari</span>
            </div>
          </div>
        </div>

        {/* Anti-Pileup Shift Reassurance Notice */}
        {state.last_shift_notice && state.last_shift_notice.date === todayISO && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#2B4C7E]/20 bg-[#2B4C7E]/[0.05] px-4 py-3 text-xs sm:text-sm text-[#1E3A5F]">
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-[#2B4C7E]" />
            <p>
              <strong>Anti-Penumpukan aktif:</strong> {state.last_shift_notice.shifted_count} kartu review yang tertunda telah digeser bertahap ke {state.last_shift_notice.days_spread} hari ke depan agar antrean hari ini tetap ringan (maks. {state.last_shift_notice.cap_used} kartu). Tidak ada hukuman untuk hari yang terlewat!
            </p>
          </div>
        )}
      </section>

      {/* 1-Click Adaptive Energy Mode Selector */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-stone-800">
            1. Kondisi Energi Anda Hari Ini
          </h3>
          <span className="text-xs text-stone-500">
            Bisa diubah kapan saja tanpa penalti
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(['low', 'normal', 'peak'] as EnergyMode[]).map((mId) => {
            const cfg = ENERGY_MODES[mId];
            const Icon = modeIcons[mId];
            const isSelected = mode === mId;
            return (
              <button
                key={mId}
                type="button"
                onClick={() => onSelectMode(mId)}
                className={`text-left rounded-2xl border p-4 transition-all cursor-pointer ${
                  isSelected
                    ? mId === 'low'
                      ? 'border-[#2E7D5B] bg-white ring-2 ring-[#2E7D5B]/15 shadow-sm'
                      : 'border-[#2B4C7E] bg-white ring-2 ring-[#2B4C7E]/15 shadow-sm'
                    : 'border-stone-200/90 bg-white/80 hover:border-stone-300 hover:bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${
                        isSelected
                          ? mId === 'low'
                            ? 'bg-[#2E7D5B]/12 text-[#236B4E]'
                            : 'bg-[#2B4C7E]/12 text-[#2B4C7E]'
                          : 'bg-stone-100 text-stone-500'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-sm font-bold text-stone-900">{cfg.label}</div>
                      <div className="text-[11px] text-stone-500">{cfg.subtitle}</div>
                    </div>
                  </div>
                  {mId === 'low' && (
                    <span className="rounded-full bg-[#2E7D5B]/12 px-2 py-0.5 text-[10px] font-semibold text-[#236B4E]">
                      Standar Lulus
                    </span>
                  )}
                </div>

                <div className="mt-3 text-xs font-semibold text-stone-800">
                  {mId === 'peak'
                    ? `25 baru + maks. ${reviewCap} review`
                    : cfg.rangeLabel}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-stone-500">
                  {cfg.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Compact Learning Packs Switcher (Anti-Overwhelm) */}
      <section className="rounded-2xl border border-stone-200/90 bg-white p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-[#2B4C7E]" />
            <h3 className="text-sm font-semibold text-stone-800">
              2. Paket Kata Kerja Aktif (Anti-Overwhelm)
            </h3>
          </div>
          <span className="text-xs text-stone-500">
            Kata baru hanya diambil dari paket yang dinyalakan · Review tetap berjalan
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {availablePacks.map((packMeta) => {
            const stats = metrics.packBreakdown.find((p) => p.pack === packMeta.id);
            const isEnabled = activePackSet.has(packMeta.id);
            const isOnlyActive = isEnabled && activePacks.length === 1;
            const startedCount = stats ? stats.total - stats.tier0 : 0;
            return (
              <button
                key={packMeta.id}
                type="button"
                disabled={isOnlyActive}
                onClick={() => onTogglePack(packMeta.id)}
                title={
                  isOnlyActive
                    ? 'Minimal 1 paket harus tetap aktif'
                    : isEnabled
                      ? 'Klik untuk jeda kata baru dari paket ini'
                      : 'Klik untuk aktifkan kata baru dari paket ini'
                }
                className={`text-left rounded-xl border p-3.5 transition flex items-start justify-between gap-3 ${
                  isEnabled
                    ? 'border-[#2B4C7E]/45 bg-[#2B4C7E]/[0.04]'
                    : 'border-stone-200 bg-[#FAFAF7] hover:border-stone-300'
                } ${isOnlyActive ? 'cursor-default' : 'cursor-pointer'}`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs sm:text-sm font-bold text-stone-900">
                      {packMeta.title}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        isEnabled
                          ? 'bg-[#2B4C7E] text-white'
                          : 'bg-stone-200 text-stone-600'
                      }`}
                    >
                      {isEnabled ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-600 leading-snug">
                    {packMeta.description}
                  </p>
                  <p className="text-[11px] font-medium text-stone-500 pt-0.5">
                    {startedCount}/{stats?.total ?? packMeta.plannedCount} mulai dipelajari ·{' '}
                    <span className="text-[#236B4E]">
                      {(stats?.tier2 ?? 0) + (stats?.tier3 ?? 0)} aktif (T2+T3)
                    </span>{' '}
                    · sisa {stats?.tier0 ?? 0} baru
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {nextUnenabledPack && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-950">
            <span>
              <strong>Paket aktif hampir tuntas!</strong> Tersisa {unseenInActivePacks} kata baru. Siap lanjut ke{' '}
              <strong>
                {nextUnenabledPack.title} ({nextUnenabledPack.subtitle})
              </strong>
              ?
            </span>
            <button
              type="button"
              onClick={() => onTogglePack(nextUnenabledPack.id)}
              className="rounded-lg bg-[#2E7D5B] px-3 py-1.5 font-semibold text-white hover:bg-[#24664A] transition cursor-pointer"
            >
              Aktifkan Pack {nextUnenabledPack.id}
            </button>
          </div>
        )}
      </section>

      {/* Main Session Launcher Card */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-3 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#2B4C7E]">
                Sesi Terjadwal · {ENERGY_MODES[mode].label} · Pack {activePacks.join(' + ')}
              </span>
              {totalDueNow === 0 && todayLog.review_done === 0 && (
                <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] text-stone-600">
                  Belum ada review jatuh tempo hari ini — fokus kata kerja baru
                </span>
              )}
            </div>

            {/* Progress Bars for Today */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-stone-700">Kata Kerja Baru</span>
                  <span className="font-semibold text-stone-900">
                    {todayLog.new_done} / {targets.newTarget}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100">
                  <div
                    className="h-full rounded-full bg-[#2B4C7E] transition-all duration-300"
                    style={{ width: `${newPct}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-stone-700">Review Cepat</span>
                  <span className="font-semibold text-stone-900">
                    {todayLog.review_done} / {effectiveReviewGoal}{' '}
                    <span className="font-normal text-stone-400">
                      (kuota {targets.reviewTarget})
                    </span>
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100">
                  <div
                    className="h-full rounded-full bg-[#2E7D5B] transition-all duration-300"
                    style={{ width: `${reviewPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Queue Breakdown Pills */}
            {queue.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-stone-600">
                <span className="font-medium text-stone-700">Antrean tersisa:</span>
                {qTier1 > 0 && (
                  <span className="rounded-full bg-[#2B4C7E]/10 px-2.5 py-0.5 font-medium text-[#2B4C7E]">
                    {qTier1} Cloze (Tier 1→2)
                  </span>
                )}
                {qTier2 > 0 && (
                  <span className="rounded-full bg-amber-100/80 px-2.5 py-0.5 font-medium text-amber-800">
                    {qTier2} Produksi Kalimat (Tier 2→3)
                  </span>
                )}
                {qTier3 > 0 && (
                  <span className="rounded-full bg-[#2E7D5B]/12 px-2.5 py-0.5 font-medium text-[#236B4E]">
                    {qTier3} Jaga Retensi (Tier 3)
                  </span>
                )}
                {qTier0 > 0 && (
                  <span className="rounded-full bg-stone-100 px-2.5 py-0.5 font-medium text-stone-700">
                    {qTier0} Baru &lt; 3 dtk (Tier 0→1)
                  </span>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#236B4E] font-medium pt-1">
                Semua kuota untuk {ENERGY_MODES[mode].label} hari ini sudah tuntas!
                {mode !== 'peak' &&
                  ' Anda boleh berhenti dengan tenang atau ganti ke mode lebih tinggi jika ingin tambahan.'}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2 shrink-0">
            <button
              type="button"
              disabled={queue.length === 0}
              onClick={onStartSession}
              className={`inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-sm font-semibold transition cursor-pointer ${
                queue.length > 0
                  ? 'bg-[#2B4C7E] text-white shadow-sm hover:bg-[#223D66] active:scale-[0.99]'
                  : 'bg-stone-100 text-stone-400 cursor-not-allowed'
              }`}
            >
              <span>
                {queue.length === 0
                  ? 'Kuota Mode Ini Selesai'
                  : todayLog.new_done > 0 || todayLog.review_done > 0
                    ? `Lanjutkan Sesi (${queue.length} kartu)`
                    : `Mulai Sesi Hari Ini (${dueRemaining + newRemaining} kartu)`}
              </span>
              {queue.length > 0 && <ArrowRight className="h-4 w-4" />}
            </button>
            {queue.length > 0 && (
              <span className="text-[11px] text-center text-stone-500">
                Estimasi ±{Math.max(2, Math.round(queue.length * 0.6))} menit · Bebas distraksi
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Quick Mastery Pulse Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={onOpenReadyBank}
          className="group rounded-2xl border border-stone-200/90 bg-white p-4 text-left transition hover:border-[#2E7D5B]/40 cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-stone-500 mb-1">
            <span>Kata Kerja Siap Pakai (Tier 3)</span>
            <Award className="h-4 w-4 text-[#2E7D5B]" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-stone-900">
              {metrics.tierCounts[3]}
            </span>
            <span className="text-xs text-stone-500">
              dari {metrics.totalVerbs} kata · {metrics.totalUserSentences} kalimat Anda
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenDashboard}
          className="group rounded-2xl border border-stone-200/90 bg-white p-4 text-left transition hover:border-amber-400/50 cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-stone-500 mb-1">
            <span>Konversi Aktif (Tier 2 + 3)</span>
            <BookOpen className="h-4 w-4 text-amber-600" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-stone-900">
              {metrics.activeMasteryCount}
            </span>
            <span className="text-xs text-stone-500">
              ({metrics.tierCounts[2]} di Tier 2 · {metrics.tier2CandidatesCount} uji jeda 7 hari)
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenDashboard}
          className="group rounded-2xl border border-stone-200/90 bg-white p-4 text-left transition hover:border-[#2B4C7E]/40 cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-stone-500 mb-1">
            <span>Konsistensi Garis Dasar (7 Hari)</span>
            <Flame className="h-4 w-4 text-[#2B4C7E]" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-stone-900">
              {metrics.weeklyConsistencyPct}%
            </span>
            <span className="text-xs text-stone-500">
              {metrics.weeklyPassedDays}/7 hari lulus · beruntun {metrics.currentBaselineStreak} hr
            </span>
          </div>
        </button>
      </section>

      {/* Helpful First-Time Preview Strip */}
      {isBrandNewUser && (
        <section className="rounded-2xl border border-dashed border-stone-300 bg-stone-50/70 px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-stone-600">
            <Sparkles className="h-4 w-4 text-[#2B4C7E] shrink-0 mt-0.5" />
            <p>
              Baru pertama mencoba? Anda bisa langsung klik <strong>Mulai Sesi Hari Ini</strong> (Hari 1 bersih), atau muat <strong>Simulasi Progres 14 Hari</strong> untuk langsung mencoba latihan <span className="font-medium text-stone-800">Tier 1→2</span>, <span className="font-medium text-stone-800">Tier 2→3 (Jeda 7 Hari)</span>, progres <span className="font-medium text-stone-800">Pack 1 + Pack 2</span>, dan <span className="font-medium text-stone-800">Bank Kata Siap Pakai</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={onLoadDemo}
            className="shrink-0 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:border-[#2B4C7E] hover:text-[#2B4C7E] transition cursor-pointer"
          >
            Muat Simulasi 14 Hari
          </button>
        </section>
      )}
    </div>
  );
}
