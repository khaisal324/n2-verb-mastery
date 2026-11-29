import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  HelpCircle,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  ENERGY_MODES,
  type DailyLog,
  type EnergyMode,
  type MasteryTier,
  type SentenceChecklist,
  type VerbItem,
} from '../types';
import {
  AudioButton,
  ClozeSentenceDisplay,
  PackBadge,
  RegisterBadge,
  TierBadge,
} from './Badges';
import { VerbFullDetails } from './VerbFullDetails';
import { detectVerbInSentence, matchClozeAnswer } from '../lib/japanese';
import {
  evaluateTier0To1,
  evaluateTier1To2,
  evaluateTier2To3,
  evaluateTier3Review,
  getTier3GateStatus,
  TIER_3_MIN_INTERVAL_DAYS,
  type SessionCard,
  type TransitionResult,
} from '../lib/srs';

interface StudySessionViewProps {
  initialQueue: SessionCard[];
  verbs: VerbItem[];
  todayISO: string;
  todayLog: DailyLog;
  activeMode: EnergyMode;
  defaultFurigana: boolean;
  isSinglePractice?: boolean;
  onRecordResult: (
    card: SessionCard,
    result: TransitionResult,
    isSinglePractice: boolean
  ) => void;
  onExitSession: () => void;
  onOpenDashboard: () => void;
  onUpgradeMode: (nextMode: EnergyMode) => void;
}

interface SessionSummary {
  completedCount: number;
  promotions: Record<MasteryTier, number>;
  sentencesWritten: number;
}

export function StudySessionView({
  initialQueue,
  verbs,
  todayISO,
  todayLog,
  activeMode,
  defaultFurigana,
  isSinglePractice = false,
  onRecordResult,
  onExitSession,
  onOpenDashboard,
  onUpgradeMode,
}: StudySessionViewProps) {
  const [queue, setQueue] = useState<SessionCard[]>(initialQueue);
  const [cardTurn, setCardTurn] = useState(0);
  const [showFurigana, setShowFurigana] = useState(defaultFurigana);
  const [summary, setSummary] = useState<SessionSummary>({
    completedCount: 0,
    promotions: { 0: 0, 1: 0, 2: 0, 3: 0 },
    sentencesWritten: 0,
  });
  const [lastFeedback, setLastFeedback] = useState<TransitionResult | null>(null);
  const [baselineJustPassed, setBaselineJustPassed] = useState(false);
  const prevBaselineRef = useRef(todayLog.baseline_passed);

  // Per-card interactive state
  const [revealed, setRevealed] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [timerRunning, setTimerRunning] = useState(true);
  const cardStartRef = useRef<number>(Date.now());

  // Tier 1 -> 2 cloze state
  const [clozeInput, setClozeInput] = useState('');
  const [clozeHintShown, setClozeHintShown] = useState(false);
  const [clozeChecked, setClozeChecked] = useState<'idle' | 'correct' | 'revealed'>('idle');

  // Tier 2 -> 3 & Tier 3 sentence output state
  const [sentenceText, setSentenceText] = useState('');
  const [checklist, setChecklist] = useState<SentenceChecklist>({
    particle_ok: false,
    conjugation_register_ok: false,
    collocation_ok: false,
  });

  const currentCard = queue[0] ?? null;
  const currentVerb = currentCard
    ? verbs.find((v) => v.id === currentCard.verbId) ?? null
    : null;

  // Detect mid-session baseline passing celebration
  useEffect(() => {
    if (!prevBaselineRef.current && todayLog.baseline_passed) {
      setBaselineJustPassed(true);
    }
    prevBaselineRef.current = todayLog.baseline_passed;
  }, [todayLog.baseline_passed]);

  // Reset per-card state when card or turn changes (including single-card requeue)
  useEffect(() => {
    setRevealed(false);
    setElapsedMs(0);
    setTimerRunning(true);
    cardStartRef.current = Date.now();
    setClozeInput('');
    setClozeHintShown(false);
    setClozeChecked('idle');
    setSentenceText('');
    setChecklist({
      particle_ok: false,
      conjugation_register_ok: false,
      collocation_ok: false,
    });
  }, [currentCard?.verbId, cardTurn]);

  // Subtle live timer for Tier 0 -> 1 (< 3 seconds check)
  useEffect(() => {
    if (!currentVerb || currentVerb.tier !== 0 || !timerRunning || revealed || lastFeedback) {
      return;
    }
    const id = window.setInterval(() => {
      setElapsedMs(Date.now() - cardStartRef.current);
    }, 100);
    return () => window.clearInterval(id);
  }, [currentVerb?.id, currentVerb?.tier, timerRunning, revealed, lastFeedback]);

  // Keyboard shortcut (Space to reveal Tier 0 card)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.code === 'Space' && currentVerb?.tier === 0 && !revealed && !lastFeedback) {
        e.preventDefault();
        setTimerRunning(false);
        setElapsedMs(Date.now() - cardStartRef.current);
        setRevealed(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentVerb?.tier, revealed, lastFeedback]);

  const applyOutcome = (
    card: SessionCard,
    result: TransitionResult,
    wroteSentence = false
  ) => {
    onRecordResult(card, result, isSinglePractice);
    setLastFeedback(result);

    if (!result.requeueInSession) {
      setSummary((prev) => ({
        completedCount: prev.completedCount + 1,
        promotions: result.promotedToTier
          ? {
              ...prev.promotions,
              [result.promotedToTier]: prev.promotions[result.promotedToTier] + 1,
            }
          : prev.promotions,
        sentencesWritten: prev.sentencesWritten + (wroteSentence ? 1 : 0),
      }));
    }
  };

  const advanceQueue = () => {
    if (!currentCard || !lastFeedback) return;
    const requeue = lastFeedback.requeueInSession;
    setLastFeedback(null);
    setCardTurn((t) => t + 1);

    setQueue((prev) => {
      const [head, ...rest] = prev;
      if (!head) return [];
      if (!requeue) return rest;
      // Re-insert gently 2 cards later (or at end) so user reinforces immediately
      const insertAt = Math.min(2, rest.length);
      return [...rest.slice(0, insertAt), head, ...rest.slice(insertAt)];
    });
  };

  // --- Handlers per Tier ---
  const handleRevealTier0 = () => {
    setTimerRunning(false);
    setElapsedMs(Date.now() - cardStartRef.current);
    setRevealed(true);
  };

  const handleGradeTier0 = (passedUnder3s: boolean) => {
    if (!currentCard || !currentVerb) return;
    const result = evaluateTier0To1(currentVerb, passedUnder3s, todayISO);
    applyOutcome(currentCard, result);
  };

  const handleCheckCloze = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentVerb || !clozeInput.trim()) return;
    const isMatch = matchClozeAnswer(clozeInput, currentVerb);
    setClozeChecked(isMatch ? 'correct' : 'revealed');
  };

  const handleGradeTier1 = (passed: boolean) => {
    if (!currentCard || !currentVerb) return;
    const result = evaluateTier1To2(currentVerb, passed, todayISO);
    applyOutcome(currentCard, result);
  };

  const handleSubmitTier2 = () => {
    if (!currentCard || !currentVerb) return;
    const matched = detectVerbInSentence(sentenceText, currentVerb);
    const result = evaluateTier2To3(
      currentVerb,
      sentenceText,
      checklist,
      matched,
      todayISO
    );
    applyOutcome(currentCard, result, sentenceText.trim().length > 0);
  };

  const handleSkipTier2 = () => {
    if (!currentCard || !currentVerb) return;
    const result = evaluateTier2To3(
      currentVerb,
      '',
      { particle_ok: false, conjugation_register_ok: false, collocation_ok: false },
      false,
      todayISO
    );
    applyOutcome(currentCard, result);
  };

  const handleGradeTier3 = (retained: boolean) => {
    if (!currentCard || !currentVerb) return;
    const extra =
      sentenceText.trim().length > 0
        ? {
            sentence: sentenceText,
            checklist: {
              particle_ok: true,
              conjugation_register_ok: true,
              collocation_ok: true,
            },
            autoMatched: detectVerbInSentence(sentenceText, currentVerb),
          }
        : undefined;
    const result = evaluateTier3Review(currentVerb, retained, todayISO, extra);
    applyOutcome(currentCard, result, Boolean(extra));
  };

  // --- Session Complete Screen ---
  if (!currentCard || !currentVerb) {
    const nextMode: EnergyMode | null =
      activeMode === 'low' ? 'normal' : activeMode === 'normal' ? 'peak' : null;

    return (
      <div className="max-w-2xl mx-auto py-4 animate-card-in">
        <div className="rounded-3xl border border-stone-200 bg-white p-6 sm:p-8 shadow-xs text-center space-y-6">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#2E7D5B]/12 text-[#236B4E]">
            <CheckCircle2 className="h-8 w-8" />
          </div>

          <div className="space-y-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#2E7D5B]/10 px-3 py-1 text-xs font-semibold text-[#236B4E]">
              {isSinglePractice
                ? 'Latihan Kartu Selesai'
                : todayLog.baseline_passed
                  ? 'Hari Ini Lulus · Momentum Terjaga'
                  : 'Sesi Selesai'}
            </span>
            <h2 className="text-2xl font-bold text-stone-900">
              {isSinglePractice
                ? 'Latihan Selesai!'
                : initialQueue.length === 0
                  ? `Kuota ${ENERGY_MODES[activeMode].label} Hari Ini Sudah Tuntas`
                  : `Keren! Sesi ${ENERGY_MODES[activeMode].label} Tuntas`}
            </h2>
            <p className="text-sm text-stone-600 max-w-md mx-auto">
              {todayLog.baseline_passed
                ? 'Garis dasar harian Anda sudah aman. Konsistensi kecil setiap hari jauh lebih kuat daripada belajar berat tapi cepat lelah.'
                : 'Setiap kartu yang diselesaikan membawa Anda lebih dekat ke kelulusan JLPT N2 yang santai dan terukur.'}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-2xl bg-stone-50 border border-stone-200/80 p-3.5">
              <div className="text-2xl font-bold text-stone-900">
                {summary.completedCount}
              </div>
              <div className="text-[11px] text-stone-500 mt-0.5">Kartu Tuntas</div>
            </div>
            <div className="rounded-2xl bg-amber-50/70 border border-amber-200/70 p-3.5">
              <div className="text-2xl font-bold text-amber-800">
                +{summary.promotions[1] + summary.promotions[2] + summary.promotions[3]}
              </div>
              <div className="text-[11px] text-amber-800/80 mt-0.5">Naik Tingkat</div>
            </div>
            <div className="rounded-2xl bg-[#2E7D5B]/[0.07] border border-[#2E7D5B]/20 p-3.5">
              <div className="text-2xl font-bold text-[#236B4E]">
                {summary.sentencesWritten}
              </div>
              <div className="text-[11px] text-[#236B4E]/80 mt-0.5">Kalimat Aktif</div>
            </div>
          </div>

          {(summary.promotions[1] > 0 ||
            summary.promotions[2] > 0 ||
            summary.promotions[3] > 0) && (
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
              {summary.promotions[1] > 0 && (
                <span className="rounded-full bg-[#2B4C7E]/10 px-3 py-1 font-medium text-[#2B4C7E]">
                  +{summary.promotions[1]} naik ke Tier 1
                </span>
              )}
              {summary.promotions[2] > 0 && (
                <span className="rounded-full bg-amber-100 px-3 py-1 font-medium text-amber-800">
                  +{summary.promotions[2]} naik ke Tier 2
                </span>
              )}
              {summary.promotions[3] > 0 && (
                <span className="rounded-full bg-[#2E7D5B]/15 px-3 py-1 font-medium text-[#236B4E]">
                  +{summary.promotions[3]} resmi Tier 3 (Siap Pakai!)
                </span>
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onExitSession}
              className="w-full sm:w-auto rounded-xl bg-[#2B4C7E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#223D66] transition cursor-pointer"
            >
              Kembali ke Hari Ini
            </button>
            <button
              type="button"
              onClick={onOpenDashboard}
              className="w-full sm:w-auto rounded-xl border border-stone-300 bg-white px-5 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-50 transition cursor-pointer"
            >
              Lihat Dasbor Progres
            </button>
            {!isSinglePractice && nextMode && (
              <button
                type="button"
                onClick={() => onUpgradeMode(nextMode)}
                className="w-full sm:w-auto rounded-xl border border-[#2E7D5B]/35 bg-[#2E7D5B]/8 px-5 py-2.5 text-sm font-semibold text-[#236B4E] hover:bg-[#2E7D5B]/15 transition cursor-pointer"
              >
                Lanjut ke {ENERGY_MODES[nextMode].label}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Compute progress metrics
  const totalInRun = summary.completedCount + queue.length;
  const runPct = Math.round((summary.completedCount / Math.max(1, totalInRun)) * 100);
  const elapsedSec = (elapsedMs / 1000).toFixed(1);
  const isUnder3Sec = elapsedMs < 3000;
  const sentenceDetected =
    currentVerb.tier >= 2 ? detectVerbInSentence(sentenceText, currentVerb) : false;
  const allChecked =
    checklist.particle_ok &&
    checklist.conjugation_register_ok &&
    checklist.collocation_ok;
  const tier3Gate = getTier3GateStatus(currentVerb, todayISO);
  const primaryCtx = currentVerb.context_sentence[0];

  return (
    <div className="max-w-3xl mx-auto space-y-4 animate-card-in">
      {/* Top Distraction-Free Session Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onExitSession}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-200/60 hover:text-stone-900 transition cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Keluar Sesi</span>
        </button>

        <div className="flex items-center gap-2">
          {todayLog.baseline_passed && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#2E7D5B]/12 px-2.5 py-1 text-[11px] font-semibold text-[#236B4E]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Garis Dasar Lulus</span>
            </span>
          )}

          <button
            type="button"
            onClick={() => setShowFurigana((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
              showFurigana
                ? 'border-[#2B4C7E]/30 bg-[#2B4C7E]/8 text-[#2B4C7E]'
                : 'border-stone-200 bg-white text-stone-600'
            }`}
          >
            {showFurigana ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span>ふりがな {showFurigana ? 'ON' : 'OFF'}</span>
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs text-stone-500">
          <span>
            {isSinglePractice
              ? 'Mode Latih Cepat (1 Kartu)'
              : `${ENERGY_MODES[activeMode].label} · ${currentCard.kind === 'new' ? 'Kata Kerja Baru' : 'Review Terjadwal'}`}
          </span>
          <span className="font-medium text-stone-700">
            Selesai {summary.completedCount} · Tersisa {queue.length}
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-stone-200/80">
          <div
            className="h-full rounded-full bg-[#2B4C7E] transition-all duration-300"
            style={{ width: `${runPct}%` }}
          />
        </div>
      </div>

      {/* Mid-Session Baseline Celebration Pill */}
      {baselineJustPassed && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#2E7D5B]/30 bg-[#2E7D5B]/10 px-4 py-2.5 text-xs sm:text-sm text-[#1E563F]">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>
              <strong>Target Minimal (Mode Low) tercapai!</strong> Hari ini sudah resmi <strong>Lulus</strong>. Anda boleh lanjutkan sisa kartu atau berhenti kapan saja.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setBaselineJustPassed(false)}
            className="text-xs font-semibold underline shrink-0 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Main Study Card */}
      <div className="rounded-3xl border border-stone-200 bg-white p-5 sm:p-8 shadow-xs space-y-6">
        {/* Card Metadata Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <TierBadge
              tier={currentVerb.tier}
              candidate7Day={currentVerb.active_sentence_verified}
            />
            <PackBadge pack={currentVerb.pack} />
            <RegisterBadge register={currentVerb.register} />
            <span className="text-xs text-stone-500">{currentVerb.category}</span>
          </div>
          <span className="text-xs font-medium text-stone-500">
            {currentVerb.tier === 0 && 'Uji Tier 0 → 1 · Refleks < 3 Detik'}
            {currentVerb.tier === 1 && 'Uji Tier 1 → 2 · Panggil Kontekstual'}
            {currentVerb.tier === 2 &&
              (tier3Gate.readyForTier3
                ? 'Uji Akhir Tier 2 → 3 · Lolos Jeda ≥ 7 Hari'
                : tier3Gate.inSevenDayGate
                  ? 'Latihan Tambahan Tier 2 · Jeda Uji 7 Hari'
                  : 'Uji Tier 2 → 3 · Produksi Kalimat Aktif')}
            {currentVerb.tier === 3 && 'Jaga Retensi Tier 3 · Siap Pakai'}
          </span>
        </div>

        {/* ======================================================
            FEEDBACK INTERSTITIAL (after grading current card)
           ====================================================== */}
        {lastFeedback ? (
          <div className="space-y-5 py-2 animate-card-in">
            <div
              className={`rounded-2xl border p-5 ${
                lastFeedback.requeueInSession
                  ? 'border-stone-200 bg-stone-50'
                  : 'border-[#2E7D5B]/30 bg-[#2E7D5B]/[0.06]'
              }`}
            >
              <div className="flex items-start gap-3">
                <span
                  className={`mt-0.5 inline-flex h-7 w-7 items-center justify-center rounded-full shrink-0 ${
                    lastFeedback.requeueInSession
                      ? 'bg-stone-200 text-stone-700'
                      : 'bg-[#2E7D5B] text-white'
                  }`}
                >
                  {lastFeedback.requeueInSession ? (
                    <RotateCcw className="h-4 w-4" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                </span>
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-stone-900">
                    {lastFeedback.feedbackTitle}
                  </h3>
                  <p className="text-sm text-stone-600">{lastFeedback.feedbackDetail}</p>
                </div>
              </div>
            </div>

            <VerbFullDetails verb={lastFeedback.verb} compact />

            <div className="flex justify-end">
              <button
                type="button"
                onClick={advanceQueue}
                className="inline-flex items-center gap-2 rounded-xl bg-[#2B4C7E] px-6 py-3 text-sm font-semibold text-white hover:bg-[#223D66] transition cursor-pointer"
              >
                <span>{queue.length > 1 ? 'Kartu Berikutnya' : 'Lihat Ringkasan Sesi'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* ======================================================
                MODE 1: TIER 0 -> 1 (RECOGNITION & SPEED < 3 SECONDS)
               ====================================================== */}
            {currentVerb.tier === 0 && (
              <div className="space-y-6">
                <div className="text-center py-4 space-y-3">
                  {showFurigana && (
                    <p className="font-jp text-base text-stone-500 tracking-wide">
                      {currentVerb.reading}
                    </p>
                  )}
                  <h2 className="font-jp text-4xl sm:text-5xl font-bold text-stone-900 tracking-tight">
                    {currentVerb.word}
                  </h2>

                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <AudioButton text={currentVerb.word} label="Dengar Pelafalan" size="md" />
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold tabular-nums ${
                        isUnder3Sec
                          ? 'border-[#2E7D5B]/30 bg-[#2E7D5B]/8 text-[#236B4E]'
                          : 'border-amber-200 bg-amber-50 text-amber-800'
                      }`}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      <span>
                        {elapsedSec} dtk {isUnder3Sec ? '(< 3 dtk)' : '(> 3 dtk)'}
                      </span>
                    </span>
                  </div>
                </div>

                {!revealed ? (
                  <div className="text-center space-y-3">
                    <p className="text-xs text-stone-500">
                      Bayangkan arti dan situasi pemakaiannya dalam hati, lalu buka jawaban.
                    </p>
                    <button
                      type="button"
                      onClick={handleRevealTier0}
                      className="w-full sm:w-auto rounded-xl bg-[#2B4C7E] px-8 py-3.5 text-sm font-semibold text-white hover:bg-[#223D66] transition cursor-pointer"
                    >
                      Tampilkan Arti & Pola (Spasi)
                    </button>
                  </div>
                ) : (
                  <div className="space-y-6 animate-card-in">
                    <VerbFullDetails verb={currentVerb} />

                    <div className="space-y-2 border-t border-stone-100 pt-5">
                      <p className="text-xs text-center text-stone-500">
                        Apakah Anda langsung menangkap artinya dalam <strong>&lt; 3 detik</strong>?
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => handleGradeTier0(false)}
                          className="rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700 hover:bg-stone-50 transition cursor-pointer"
                        >
                          Ragu / Lupa → Ulangi di Sesi Ini
                        </button>
                        <button
                          type="button"
                          onClick={() => handleGradeTier0(true)}
                          className="rounded-xl bg-[#2E7D5B] px-4 py-3 text-sm font-semibold text-white hover:bg-[#24664A] transition cursor-pointer"
                        >
                          Paham Cepat ({elapsedSec} dtk) → Naik Tier 1
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ======================================================
                MODE 2: TIER 1 -> 2 (CONTEXTUAL RECALL + PARTICLE)
               ====================================================== */}
            {currentVerb.tier === 1 && primaryCtx && (
              <div className="space-y-6">
                <div className="rounded-2xl border border-stone-200/80 bg-[#FAFAF7] p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#2B4C7E]">
                      Lengkapi Kata Kerja yang Tepat (Perhatikan Partikel!)
                    </span>
                    <span className="text-stone-500">
                      {currentVerb.transitivity} · {currentVerb.verb_group}
                    </span>
                  </div>

                  <ClozeSentenceDisplay
                    clozeJp={primaryCtx.cloze_jp}
                    highlightParticle={primaryCtx.highlight_particle}
                  />

                  <p className="text-sm text-stone-600 border-t border-stone-200/70 pt-3">
                    <strong className="text-stone-800">Arti kalimat:</strong> {primaryCtx.id}
                  </p>
                  <p className="text-xs text-stone-600">
                    <strong className="text-stone-800">Makna kata target:</strong>{' '}
                    {currentVerb.meaning}
                  </p>
                </div>

                {clozeChecked === 'idle' ? (
                  <form onSubmit={handleCheckCloze} className="space-y-4">
                    <div className="space-y-2">
                      <label
                        htmlFor="cloze-input"
                        className="block text-xs font-medium text-stone-600"
                      >
                        Ketik kata kerja Jepang (Kanji, Hiragana, atau bentuk konjugasi diterima):
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <input
                          id="cloze-input"
                          type="text"
                          value={clozeInput}
                          onChange={(e) => setClozeInput(e.target.value)}
                          placeholder={`Contoh: ${currentVerb.word.slice(0, 1)}… atau Hiragana`}
                          autoComplete="off"
                          className="flex-1 rounded-xl border border-stone-300 bg-white px-4 py-3 font-jp text-lg text-stone-900 placeholder:text-stone-400 focus:border-[#2B4C7E] focus:outline-none focus:ring-2 focus:ring-[#2B4C7E]/15"
                        />
                        <button
                          type="submit"
                          disabled={!clozeInput.trim()}
                          className="rounded-xl bg-[#2B4C7E] px-6 py-3 text-sm font-semibold text-white hover:bg-[#223D66] disabled:bg-stone-200 disabled:text-stone-400 transition cursor-pointer"
                        >
                          Periksa Jawaban
                        </button>
                      </div>
                    </div>

                    {clozeHintShown && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span>
                          <strong>Pola:</strong>{' '}
                          <span className="font-jp">{currentVerb.particle_pattern.replace(currentVerb.word, '＿＿')}</span>
                        </span>
                        <span>
                          <strong>Huruf awal:</strong>{' '}
                          <span className="font-jp font-bold">{currentVerb.reading.slice(0, 2)}…</span>
                        </span>
                        <span>
                          <strong>Panjang bacaan:</strong> {currentVerb.reading.length} kana
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setClozeHintShown(true)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 hover:text-[#2B4C7E] cursor-pointer"
                      >
                        <HelpCircle className="h-3.5 w-3.5" />
                        <span>Beri Petunjuk</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setClozeChecked('revealed')}
                        className="text-xs font-medium text-stone-600 underline hover:text-stone-900 cursor-pointer"
                      >
                        Jawab Lisan / Lihat Jawaban Langsung
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-5 animate-card-in">
                    {clozeChecked === 'correct' ? (
                      <div className="rounded-2xl border border-[#2E7D5B]/30 bg-[#2E7D5B]/10 p-4 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 text-[#1E563F]">
                          <CheckCircle2 className="h-5 w-5 shrink-0" />
                          <div>
                            <p className="text-sm font-bold">
                              Tepat! Jawaban Anda: <span className="font-jp">{clozeInput}</span>
                            </p>
                            <p className="text-xs opacity-90">
                              Target: <span className="font-jp font-semibold">{currentVerb.word}</span> ({currentVerb.reading})
                            </p>
                          </div>
                        </div>
                        <AudioButton text={primaryCtx.jp} label="Dengar Kalimat" />
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs text-stone-500">Kata kerja yang tepat:</p>
                            <p className="font-jp text-2xl font-bold text-stone-900">
                              {currentVerb.word}{' '}
                              <span className="text-base font-normal text-stone-500">
                                ({currentVerb.reading})
                              </span>
                            </p>
                          </div>
                          <AudioButton text={primaryCtx.jp} label="Dengar Kalimat" />
                        </div>
                        {clozeInput.trim() && (
                          <p className="text-xs text-stone-600">
                            Ketikan Anda sebelumnya: <span className="font-jp font-medium">{clozeInput}</span>
                          </p>
                        )}
                      </div>
                    )}

                    <VerbFullDetails verb={currentVerb} compact />

                    {clozeChecked === 'correct' ? (
                      <button
                        type="button"
                        onClick={() => handleGradeTier1(true)}
                        className="w-full rounded-xl bg-[#2E7D5B] py-3.5 text-sm font-semibold text-white hover:bg-[#24664A] transition cursor-pointer"
                      >
                        Lanjut → Naik ke Tier 2 (Panggil Cepat)
                      </button>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => handleGradeTier1(false)}
                          className="rounded-xl border border-stone-300 bg-white py-3 text-sm font-semibold text-stone-700 hover:bg-stone-50 transition cursor-pointer"
                        >
                          Belum Tepat → Ulangi di Sesi Ini
                        </button>
                        <button
                          type="button"
                          onClick={() => handleGradeTier1(true)}
                          className="rounded-xl bg-[#2E7D5B] py-3 text-sm font-semibold text-white hover:bg-[#24664A] transition cursor-pointer"
                        >
                          Saya Berhasil Memanggilnya → Naik Tier 2
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ======================================================
                MODE 3: TIER 2 -> 3 (ACTIVE SENTENCE OUTPUT + 7-DAY GATE)
               ====================================================== */}
            {currentVerb.tier === 2 && (
              <div className="space-y-6">
                <div className="rounded-2xl border border-stone-200/90 bg-[#FAFAF7] p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-baseline gap-2.5 flex-wrap">
                        <h2 className="font-jp text-3xl font-bold text-stone-900">
                          {currentVerb.word}
                        </h2>
                        {showFurigana && (
                          <span className="font-jp text-base text-stone-500">
                            ({currentVerb.reading})
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-medium text-stone-700 mt-1">
                        {currentVerb.meaning}
                      </p>
                    </div>
                    <AudioButton text={currentVerb.word} label="Dengar" />
                  </div>

                  <div className="flex flex-wrap gap-2 text-xs pt-1">
                    <span className="rounded-lg bg-[#2B4C7E]/10 px-2.5 py-1 font-jp font-semibold text-[#2B4C7E]">
                      Pola: {currentVerb.particle_pattern}
                    </span>
                    <span className="rounded-lg bg-white border border-stone-200 px-2.5 py-1 text-stone-700">
                      {currentVerb.verb_group} · {currentVerb.transitivity}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-stone-500 mr-1">Collocation alami:</span>
                    {currentVerb.collocations.map((col) => (
                      <span
                        key={col}
                        className="rounded-md bg-white border border-stone-200 px-2 py-0.5 font-jp text-stone-700"
                      >
                        {col}
                      </span>
                    ))}
                  </div>

                  {tier3Gate.readyForTier3 ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-900">
                      <strong>Tantangan Akhir Tier 3!</strong> Kata kerja ini sudah melewati jeda SRS nyata ≥ {TIER_3_MIN_INTERVAL_DAYS} hari ({tier3Gate.elapsedDays} hari). Tulis 1 kalimat natural baru sekarang untuk resmi naik ke <strong>Tier 3 (Siap Pakai)</strong>!
                    </div>
                  ) : tier3Gate.inSevenDayGate ? (
                    <div className="rounded-xl border border-[#2B4C7E]/25 bg-[#2B4C7E]/[0.05] px-3.5 py-2.5 text-xs text-[#1E3A5F]">
                      <strong>Latihan Tambahan (Dalam Jeda Uji 7 Hari):</strong> Kalimat variasi Anda akan tersimpan, dan promosi resmi ke <strong>Tier 3</strong> tetap terbuka setelah jeda nyata ≥ {TIER_3_MIN_INTERVAL_DAYS} hari terlewati (kurang <strong>{tier3Gate.daysRemaining} hari lagi</strong>{currentVerb.next_review_at ? `, jadwal ${currentVerb.next_review_at}` : ''}).
                    </div>
                  ) : (
                    <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
                      <strong>Langkah Produksi Aktif:</strong> Buat 1 kalimat pendek buatan Anda sendiri memakai kata kerja ini. Setelah tersimpan, kata ini akan diuji ulang dalam <strong>7 hari</strong> untuk memastikan retensi jangka menengah menuju <strong>Tier 3</strong>.
                    </div>
                  )}
                </div>

                {/* User Sentence Input */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="active-sentence"
                      className="text-xs font-semibold text-stone-700"
                    >
                      Tulis 1 kalimat pendek buatan Anda sendiri (bentuk kamus, 〜ます, 〜て, 〜た semua diterima):
                    </label>
                    {sentenceText.trim().length > 0 && (
                      <span
                        className={`text-xs font-semibold ${
                          sentenceDetected ? 'text-[#236B4E]' : 'text-amber-700'
                        }`}
                      >
                        {sentenceDetected
                          ? '✓ Kata kerja target terdeteksi'
                          : 'Belum mendeteksi kata target'}
                      </span>
                    )}
                  </div>

                  <textarea
                    id="active-sentence"
                    rows={3}
                    value={sentenceText}
                    onChange={(e) => setSentenceText(e.target.value)}
                    placeholder={`Contoh: 今日は新しい課題に真剣に取り組んでいます。`}
                    className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 font-jp text-base text-stone-900 placeholder:text-stone-400 focus:border-[#2B4C7E] focus:outline-none focus:ring-2 focus:ring-[#2B4C7E]/15"
                  />

                  {/* Previous User Sentences if any */}
                  {currentVerb.user_sentences.length > 0 && (
                    <div className="rounded-xl bg-stone-50 border border-stone-200/80 px-3.5 py-2.5 text-xs text-stone-600">
                      <span className="font-semibold text-stone-700">
                        Kalimat Anda sebelumnya ({currentVerb.user_sentences[0].created_at}):
                      </span>{' '}
                      <span className="font-jp">{currentVerb.user_sentences[0].sentence}</span>
                    </div>
                  )}
                </div>

                {/* 3-Point Verb Self-Verification Checklist */}
                <div className="rounded-2xl border border-stone-200 bg-white p-4 space-y-2.5">
                  <p className="text-xs font-semibold text-stone-800">
                    Checklist Verifikasi Mandiri (centang semua sebelum simpan):
                  </p>
                  <label className="flex items-start gap-2.5 text-xs sm:text-sm text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checklist.particle_ok}
                      onChange={(e) =>
                        setChecklist((c) => ({ ...c, particle_ok: e.target.checked }))
                      }
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 accent-[#2E7D5B]"
                    />
                    <span>
                      <strong>Partikel tepat</strong> sesuai pola{' '}
                      <span className="font-jp font-semibold text-[#2B4C7E]">
                        {currentVerb.particle_pattern}
                      </span>
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 text-xs sm:text-sm text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checklist.conjugation_register_ok}
                      onChange={(e) =>
                        setChecklist((c) => ({
                          ...c,
                          conjugation_register_ok: e.target.checked,
                        }))
                      }
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 accent-[#2E7D5B]"
                    />
                    <span>
                      <strong>Konjugasi &amp; nuansa ({currentVerb.register})</strong> sudah wajar untuk situasi yang dimaksud
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 text-xs sm:text-sm text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checklist.collocation_ok}
                      onChange={(e) =>
                        setChecklist((c) => ({ ...c, collocation_ok: e.target.checked }))
                      }
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 accent-[#2E7D5B]"
                    />
                    <span>
                      <strong>Pasangan kata (collocation) &amp; tata bahasa</strong> terasa natural di dunia nyata
                    </span>
                  </label>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    type="button"
                    onClick={handleSkipTier2}
                    className="sm:w-auto rounded-xl border border-stone-300 bg-white px-4 py-3 text-xs sm:text-sm font-semibold text-stone-600 hover:bg-stone-50 transition cursor-pointer"
                  >
                    Belum Siap (Uji 2 Hari Lagi)
                  </button>
                  <button
                    type="button"
                    disabled={sentenceText.trim().length < 4 || !allChecked}
                    onClick={handleSubmitTier2}
                    className="flex-1 rounded-xl bg-[#2E7D5B] px-6 py-3 text-sm font-semibold text-white hover:bg-[#24664A] disabled:bg-stone-200 disabled:text-stone-400 transition cursor-pointer"
                  >
                    {tier3Gate.readyForTier3
                      ? 'Simpan Kalimat & Naik ke Tier 3 (Siap Pakai!)'
                      : tier3Gate.inSevenDayGate
                        ? 'Simpan Kalimat Variasi (Tetap Jeda 7 Hari)'
                        : 'Simpan Kalimat & Masuk Uji Jeda 7 Hari'}
                  </button>
                </div>
              </div>
            )}

            {/* ======================================================
                MODE 4: TIER 3 MAINTENANCE REVIEW
               ====================================================== */}
            {currentVerb.tier === 3 && (
              <div className="space-y-6">
                <div className="text-center space-y-2 py-2">
                  {showFurigana && (
                    <p className="font-jp text-sm text-stone-500">{currentVerb.reading}</p>
                  )}
                  <h2 className="font-jp text-4xl font-bold text-stone-900">
                    {currentVerb.word}
                  </h2>
                  <p className="text-sm font-medium text-stone-700">{currentVerb.meaning}</p>
                  <div className="pt-1">
                    <AudioButton text={currentVerb.word} label="Dengar Pelafalan" />
                  </div>
                </div>

                {currentVerb.user_sentences.length > 0 && (
                  <div className="rounded-2xl border border-[#2E7D5B]/25 bg-[#2E7D5B]/[0.05] p-4 space-y-2">
                    <p className="text-xs font-semibold text-[#236B4E]">
                      Kalimat Aktif Anda di Bank Kata Siap Pakai:
                    </p>
                    <ul className="space-y-1.5">
                      {currentVerb.user_sentences.slice(0, 3).map((s) => (
                        <li
                          key={s.id}
                          className="font-jp text-sm text-stone-800 flex items-center justify-between gap-2"
                        >
                          <span>「{s.sentence}」</span>
                          <span className="text-[11px] text-stone-400 shrink-0 font-sans">
                            {s.created_at}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-stone-600">
                    Opsional: tambahkan 1 kalimat variasi baru untuk memperkaya Bank Kata Siap Pakai Anda:
                  </label>
                  <input
                    type="text"
                    value={sentenceText}
                    onChange={(e) => setSentenceText(e.target.value)}
                    placeholder="Kosongkan jika ingin lanjut langsung…"
                    className="w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 font-jp text-sm text-stone-900 focus:border-[#2E7D5B] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleGradeTier3(false)}
                    className="rounded-xl border border-stone-300 bg-white py-3 text-sm font-semibold text-stone-700 hover:bg-stone-50 transition cursor-pointer"
                  >
                    Agak Ragu → Segarkan di Tier 2
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGradeTier3(true)}
                    className="rounded-xl bg-[#2E7D5B] py-3 text-sm font-semibold text-white hover:bg-[#24664A] transition cursor-pointer"
                  >
                    Masih Siap Pakai! (Perpanjang Jeda SRS)
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default StudySessionView;
