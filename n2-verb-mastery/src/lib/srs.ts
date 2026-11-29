import {
  AVAILABLE_PACK_IDS,
  ENERGY_MODES,
  LEARNING_PACKS,
  VERB_CATEGORIES,
  type AppState,
  type DailyLog,
  type EnergyMode,
  type LearningPack,
  type MasteryTier,
  type SentenceChecklist,
  type ShiftNotice,
  type VerbCategory,
  type VerbItem,
} from '../types';
import { addDaysISO, diffDaysISO, getLastNDaysISO } from './date';

export const MIN_REVIEW_CAP = 40;
export const MAX_REVIEW_CAP = 50;
export const DEFAULT_REVIEW_CAP = 45;
export const LOW_NEW_TARGET = ENERGY_MODES.low.newTarget; // 5
export const LOW_REVIEW_TARGET = ENERGY_MODES.low.reviewTarget as number; // 15
export const TIER_3_MIN_INTERVAL_DAYS = 7;

export function clampReviewCap(cap: number): number {
  return Math.max(MIN_REVIEW_CAP, Math.min(MAX_REVIEW_CAP, Math.round(cap)));
}

export function normalizeActivePacks(packs?: LearningPack[]): LearningPack[] {
  if (!Array.isArray(packs) || packs.length === 0) return [1];
  const valid = Array.from(
    new Set(packs.filter((p): p is LearningPack => AVAILABLE_PACK_IDS.includes(p)))
  ).sort((a, b) => a - b);
  return valid.length > 0 ? valid : [1];
}

export function getDailyTargets(
  mode: EnergyMode,
  reviewCap: number
): { newTarget: number; reviewTarget: number } {
  const safeCap = clampReviewCap(reviewCap);
  const cfg = ENERGY_MODES[mode];
  return {
    newTarget: cfg.newTarget,
    reviewTarget: cfg.reviewTarget === 'cap' ? safeCap : Math.min(cfg.reviewTarget, safeCap),
  };
}

export function isDueForReview(verb: VerbItem, todayISO: string): boolean {
  return verb.tier >= 1 && verb.next_review_at !== null && verb.next_review_at <= todayISO;
}

/**
 * Anti-pileup Review Cap algorithm:
 * Ensures at most `reviewCap` (40–50) cards are due on `todayISO`.
 * If a user skipped 1+ days and accumulated > reviewCap due cards, overflow cards
 * are gradually redistributed to `today + 1`, `today + 2`, ... (max `reviewCap` per day).
 */
export function applyReviewCapAndShift(
  verbs: VerbItem[],
  reviewCap: number,
  todayISO: string
): { verbs: VerbItem[]; shiftNotice: ShiftNotice | null } {
  const safeCap = clampReviewCap(reviewCap);
  const dueIndices: number[] = [];

  verbs.forEach((v, idx) => {
    if (isDueForReview(v, todayISO)) {
      dueIndices.push(idx);
    }
  });

  if (dueIndices.length <= safeCap) {
    return { verbs, shiftNotice: null };
  }

  // Prioritize lower intervals & lower tiers today so recently learned verbs stay fresh
  const sortedDue = [...dueIndices].sort((aIdx, bIdx) => {
    const a = verbs[aIdx];
    const b = verbs[bIdx];
    if (a.interval_days !== b.interval_days) return a.interval_days - b.interval_days;
    if (a.tier !== b.tier) return a.tier - b.tier;
    return (a.next_review_at ?? '').localeCompare(b.next_review_at ?? '');
  });

  const overflow = sortedDue.slice(safeCap);
  const nextVerbs = verbs.map((v) => ({ ...v }));

  // Count existing scheduled reviews on future days so we don't overload tomorrow either
  const futureCounts: Record<string, number> = {};
  nextVerbs.forEach((v) => {
    if (v.tier >= 1 && v.next_review_at && v.next_review_at > todayISO) {
      futureCounts[v.next_review_at] = (futureCounts[v.next_review_at] ?? 0) + 1;
    }
  });

  let dayOffset = 1;
  let maxDayOffset = 1;

  for (const idx of overflow) {
    while (true) {
      const candidateDate = addDaysISO(todayISO, dayOffset);
      const count = futureCounts[candidateDate] ?? 0;
      if (count < safeCap) {
        nextVerbs[idx] = {
          ...nextVerbs[idx],
          next_review_at: candidateDate,
        };
        futureCounts[candidateDate] = count + 1;
        if (dayOffset > maxDayOffset) maxDayOffset = dayOffset;
        break;
      }
      dayOffset += 1;
    }
  }

  return {
    verbs: nextVerbs,
    shiftNotice: {
      date: todayISO,
      shifted_count: overflow.length,
      cap_used: safeCap,
      days_spread: maxDayOffset,
    },
  };
}

export function getOrCreateTodayLog(
  state: AppState,
  todayISO: string
): DailyLog {
  const existing = state.daily_logs[todayISO];
  if (existing) return existing;

  const dueCount = state.verbs.filter((v) => isDueForReview(v, todayISO)).length;
  return {
    date: todayISO,
    selected_mode: state.settings.selected_mode,
    new_done: 0,
    review_done: 0,
    due_at_start: dueCount,
    baseline_passed: false,
  };
}

/**
 * Evaluates whether today's baseline (Mode Low = 5 new + 15 review) is passed.
 * Protects daily momentum: if fewer than 15 reviews were due or fewer than 5 unseen
 * verbs remain in active packs, completing all available items still counts as passed.
 */
export function evaluateBaselinePassed(
  log: DailyLog,
  unseenRemainingInActivePacks: number
): boolean {
  const effectiveNewRequired =
    unseenRemainingInActivePacks === 0
      ? Math.min(LOW_NEW_TARGET, log.new_done)
      : LOW_NEW_TARGET;
  const effectiveReviewRequired = Math.min(LOW_REVIEW_TARGET, log.due_at_start);

  const hasActivity = log.new_done > 0 || log.review_done > 0;
  if (!hasActivity && (effectiveNewRequired > 0 || effectiveReviewRequired > 0)) {
    return false;
  }

  return (
    log.new_done >= effectiveNewRequired &&
    log.review_done >= effectiveReviewRequired
  );
}

export interface SessionCard {
  verbId: string;
  kind: 'new' | 'review';
}

/**
 * Builds today's study queue based on the active energy mode, active packs, and Review Cap.
 * - Reviews (tier >= 1 due today) ALWAYS stay scheduled regardless of pack toggles.
 * - New cards (tier === 0) are drawn exclusively from `activePacks` (ordered Pack 1 -> Pack 2).
 */
export function buildTodayQueue(
  verbs: VerbItem[],
  mode: EnergyMode,
  reviewCap: number,
  todayISO: string,
  todayLog: DailyLog,
  activePacks: LearningPack[] = [1]
): { queue: SessionCard[]; dueRemaining: number; newRemaining: number } {
  const safePacks = new Set(normalizeActivePacks(activePacks));
  const { newTarget, reviewTarget } = getDailyTargets(mode, reviewCap);

  const reviewsLeftQuota = Math.max(0, reviewTarget - todayLog.review_done);
  const newLeftQuota = Math.max(0, newTarget - todayLog.new_done);

  const dueVerbs = verbs
    .filter((v) => isDueForReview(v, todayISO))
    .sort((a, b) => {
      if (a.tier !== b.tier) return a.tier - b.tier;
      return a.interval_days - b.interval_days;
    })
    .slice(0, reviewsLeftQuota);

  const unseenVerbs = verbs
    .filter((v) => v.tier === 0 && safePacks.has(v.pack))
    .sort((a, b) => a.pack - b.pack)
    .slice(0, newLeftQuota);

  const queue: SessionCard[] = [
    ...dueVerbs.map((v): SessionCard => ({ verbId: v.id, kind: 'review' })),
    ...unseenVerbs.map((v): SessionCard => ({ verbId: v.id, kind: 'new' })),
  ];

  return {
    queue,
    dueRemaining: dueVerbs.length,
    newRemaining: unseenVerbs.length,
  };
}

export interface TransitionResult {
  verb: VerbItem;
  requeueInSession: boolean;
  promotedToTier?: MasteryTier;
  feedbackTitle: string;
  feedbackDetail: string;
}

/**
 * Tier 0 -> Tier 1 (Recognition & Speed < 3 seconds)
 */
export function evaluateTier0To1(
  verb: VerbItem,
  passedUnder3s: boolean,
  todayISO: string
): TransitionResult {
  if (passedUnder3s) {
    return {
      verb: {
        ...verb,
        tier: 1,
        interval_days: 1,
        next_review_at: addDaysISO(todayISO, 1),
        last_reviewed_at: todayISO,
      },
      requeueInSession: false,
      promotedToTier: 1,
      feedbackTitle: 'Naik ke Tier 1 (Kenal Pasif)',
      feedbackDetail:
        'Refleks < 3 detik tercatat! Besok kata ini akan muncul dalam latihan kalimat rumpang (Tier 1 → 2).',
    };
  }

  return {
    verb: {
      ...verb,
      tier: 0,
      interval_days: 0,
      next_review_at: null,
      last_reviewed_at: todayISO,
    },
    requeueInSession: true,
    feedbackTitle: 'Diulang di Sesi Ini',
    feedbackDetail:
      'Santai, kata ini akan muncul kembali beberapa kartu lagi agar ingatan segera menempel.',
  };
}

/**
 * Tier 1 -> Tier 2 (Contextual Recall with particle & cloze deletion)
 */
export function evaluateTier1To2(
  verb: VerbItem,
  passed: boolean,
  todayISO: string
): TransitionResult {
  if (passed) {
    return {
      verb: {
        ...verb,
        tier: 2,
        interval_days: 3,
        next_review_at: addDaysISO(todayISO, 3),
        last_reviewed_at: todayISO,
      },
      requeueInSession: false,
      promotedToTier: 2,
      feedbackTitle: 'Naik ke Tier 2 (Panggil Cepat)',
      feedbackDetail:
        'Mantap! Dalam 3 hari ke depan, kata ini akan masuk ke tantangan produksi kalimat aktif (Tier 2 → 3).',
    };
  }

  return {
    verb: {
      ...verb,
      tier: 1,
      interval_days: 1,
      next_review_at: todayISO, // stays due today if user exits before finishing requeued card
      last_reviewed_at: todayISO,
    },
    requeueInSession: true,
    feedbackTitle: 'Perlu Penguatan Konteks',
    feedbackDetail:
      'Tetap di Tier 1 dan akan diulang sebentar lagi di sesi ini. Perhatikan pola partikelnya.',
  };
}

export interface Tier3GateStatus {
  inSevenDayGate: boolean;
  readyForTier3: boolean;
  elapsedDays: number;
  daysRemaining: number;
}

/**
 * Evaluates real calendar progress through the >= 7-day SRS retention gate for Tier 2 -> Tier 3.
 * Prevents early manual practice from BankView from bypassing genuine 7-day memory retention.
 */
export function getTier3GateStatus(
  verb: VerbItem,
  todayISO: string
): Tier3GateStatus {
  const inSevenDayGate =
    verb.tier === 2 &&
    verb.active_sentence_verified &&
    verb.interval_days >= TIER_3_MIN_INTERVAL_DAYS;

  if (!inSevenDayGate) {
    return {
      inSevenDayGate: false,
      readyForTier3: false,
      elapsedDays: 0,
      daysRemaining: TIER_3_MIN_INTERVAL_DAYS,
    };
  }

  let elapsedDays = 0;
  if (verb.last_reviewed_at) {
    elapsedDays = Math.max(0, diffDaysISO(verb.last_reviewed_at, todayISO));
  } else if (verb.next_review_at) {
    elapsedDays =
      todayISO >= verb.next_review_at
        ? verb.interval_days
        : Math.max(0, verb.interval_days - diffDaysISO(todayISO, verb.next_review_at));
  }

  const readyForTier3 = elapsedDays >= TIER_3_MIN_INTERVAL_DAYS;
  const daysRemaining = Math.max(0, TIER_3_MIN_INTERVAL_DAYS - elapsedDays);

  return {
    inSevenDayGate: true,
    readyForTier3,
    elapsedDays,
    daysRemaining,
  };
}

/**
 * Tier 2 -> Tier 3 (Active Sentence Output + >= 7 real days SRS retention gate)
 */
export function evaluateTier2To3(
  verb: VerbItem,
  sentence: string,
  checklist: SentenceChecklist,
  autoMatched: boolean,
  todayISO: string
): TransitionResult {
  const trimmed = sentence.trim();
  const checklistPassed =
    checklist.particle_ok &&
    checklist.conjugation_register_ok &&
    checklist.collocation_ok;

  if (!trimmed || !checklistPassed) {
    return {
      verb: {
        ...verb,
        tier: 2,
        interval_days: Math.max(1, Math.min(2, verb.interval_days || 2)),
        next_review_at: addDaysISO(todayISO, 2),
        last_reviewed_at: todayISO,
        active_sentence_verified: false,
      },
      requeueInSession: false,
      feedbackTitle: 'Masih di Tier 2 — Latih Lagi 2 Hari Lagi',
      feedbackDetail:
        'Tidak masalah! Kalimat aktif butuh pembiasaan. Kita jadwalkan ulang 2 hari lagi.',
    };
  }

  const newEntry = {
    id: `sent-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sentence: trimmed,
    created_at: todayISO,
    checklist,
    auto_matched: autoMatched,
  };

  const updatedSentences = [newEntry, ...verb.user_sentences];
  const gate = getTier3GateStatus(verb, todayISO);

  if (gate.readyForTier3) {
    const nextInterval = Math.max(14, Math.round(verb.interval_days * 2));
    return {
      verb: {
        ...verb,
        tier: 3,
        interval_days: nextInterval,
        next_review_at: addDaysISO(todayISO, nextInterval),
        last_reviewed_at: todayISO,
        active_sentence_verified: true,
        user_sentences: updatedSentences,
      },
      requeueInSession: false,
      promotedToTier: 3,
      feedbackTitle: 'Naik ke Tier 3 — Siap Pakai!',
      feedbackDetail:
        'Luar biasa! Kata kerja ini lolos produksi kalimat aktif dan bertahan melewati jeda nyata ≥ 7 hari. Resmi masuk Bank Kata Siap Pakai.',
    };
  }

  // Early bonus practice while already inside the 7-day gate: save sentence without skipping or resetting the countdown
  if (gate.inSevenDayGate) {
    return {
      verb: {
        ...verb,
        tier: 2,
        user_sentences: updatedSentences,
      },
      requeueInSession: false,
      feedbackTitle: 'Latihan Tambahan Tersimpan · Masih Jeda Uji 7 Hari',
      feedbackDetail: `Kalimat variasi Anda tersimpan! Agar retensi benar-benar teruji, promosi ke Tier 3 terbuka setelah jeda nyata ≥ 7 hari (kurang ${gate.daysRemaining} hari lagi, jadwal: ${verb.next_review_at ?? addDaysISO(todayISO, gate.daysRemaining)}).`,
    };
  }

  return {
    verb: {
      ...verb,
      tier: 2,
      interval_days: TIER_3_MIN_INTERVAL_DAYS,
      next_review_at: addDaysISO(todayISO, TIER_3_MIN_INTERVAL_DAYS),
      last_reviewed_at: todayISO,
      active_sentence_verified: true,
      user_sentences: updatedSentences,
    },
    requeueInSession: false,
    feedbackTitle: 'Kalimat Tersimpan · Masuk Jeda Uji 7 Hari',
    feedbackDetail:
      'Kalimat aktif Anda sudah tercatat. Jika 7 hari lagi Anda tetap lancar memakainya dalam kalimat, statusnya otomatis naik ke Tier 3 (Siap Pakai).',
  };
}

/**
 * Tier 3 maintenance review (Active Production long-term retention)
 */
export function evaluateTier3Review(
  verb: VerbItem,
  retained: boolean,
  todayISO: string,
  extraSentence?: { sentence: string; checklist: SentenceChecklist; autoMatched: boolean }
): TransitionResult {
  const updatedSentences =
    extraSentence && extraSentence.sentence.trim()
      ? [
          {
            id: `sent-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            sentence: extraSentence.sentence.trim(),
            created_at: todayISO,
            checklist: extraSentence.checklist,
            auto_matched: extraSentence.autoMatched,
          },
          ...verb.user_sentences,
        ]
      : verb.user_sentences;

  if (retained) {
    const isActuallyDue =
      verb.next_review_at === null || isDueForReview(verb, todayISO);

    // Early extra practice before next_review_at: keep existing SRS schedule so intervals cannot be artificially inflated in 1 day
    if (!isActuallyDue) {
      return {
        verb: {
          ...verb,
          tier: 3,
          user_sentences: updatedSentences,
        },
        requeueInSession: false,
        feedbackTitle: 'Latihan Penguatan Tier 3 Tercatat',
        feedbackDetail: `Mantap! Karena belum jatuh tempo, jadwal review tetap di ${verb.next_review_at} (interval ${verb.interval_days} hari) agar retensi jangka panjang tetap akurat.`,
      };
    }

    const nextInterval = Math.min(90, Math.max(14, Math.round(verb.interval_days * 2)));
    return {
      verb: {
        ...verb,
        tier: 3,
        interval_days: nextInterval,
        next_review_at: addDaysISO(todayISO, nextInterval),
        last_reviewed_at: todayISO,
        user_sentences: updatedSentences,
      },
      requeueInSession: false,
      feedbackTitle: 'Tetap Mantap di Tier 3',
      feedbackDetail: `Retensi aktif kuat! Review berikutnya dijadwalkan ${nextInterval} hari lagi.`,
    };
  }

  return {
    verb: {
      ...verb,
      tier: 2,
      interval_days: 3,
      next_review_at: addDaysISO(todayISO, 3),
      last_reviewed_at: todayISO,
      active_sentence_verified: false,
      user_sentences: updatedSentences,
    },
    requeueInSession: false,
    feedbackTitle: 'Segarkan Kembali di Tier 2',
    feedbackDetail:
      'Sedikit lupa itu wajar. Dijadwalkan ulang 3 hari lagi agar cepat kembali ke Tier 3.',
  };
}

/**
 * Pure state reducer when recording a study card result.
 * Fixes single-practice edge case: if a user practices a card directly from BankView
 * that is actually due today (or graduates a Tier 0 card to Tier 1), today's daily log
 * and baseline status stay synchronized; extra practice on non-due future cards does
 * not artificially inflate today's review count.
 */
export function recordCardResultInState(
  prev: AppState,
  card: SessionCard,
  result: TransitionResult,
  singlePractice: boolean,
  todayISO: string
): AppState {
  const prevVerb = prev.verbs.find((v) => v.id === card.verbId);
  const updatedVerbs = prev.verbs.map((v) =>
    v.id === card.verbId ? result.verb : v
  );

  if (result.requeueInSession) {
    return {
      ...prev,
      verbs: updatedVerbs,
    };
  }

  let addNew = 0;
  let addReview = 0;

  if (!singlePractice) {
    addNew = card.kind === 'new' ? 1 : 0;
    addReview = card.kind === 'review' ? 1 : 0;
  } else if (prevVerb) {
    const clearedDueReview =
      isDueForReview(prevVerb, todayISO) && !isDueForReview(result.verb, todayISO);
    const learnedNewVerb = prevVerb.tier === 0 && result.verb.tier >= 1;

    if (!clearedDueReview && !learnedNewVerb) {
      return {
        ...prev,
        verbs: updatedVerbs,
      };
    }

    addNew = learnedNewVerb ? 1 : 0;
    addReview = clearedDueReview ? 1 : 0;
  } else {
    return {
      ...prev,
      verbs: updatedVerbs,
    };
  }

  const log = getOrCreateTodayLog(prev, todayISO);
  const nextLog: DailyLog = {
    ...log,
    new_done: log.new_done + addNew,
    review_done: log.review_done + addReview,
  };

  const activeSet = new Set(normalizeActivePacks(prev.settings.active_packs));
  const unseenRemainingInActive = updatedVerbs.filter(
    (v) => v.tier === 0 && activeSet.has(v.pack)
  ).length;
  nextLog.baseline_passed = evaluateBaselinePassed(
    nextLog,
    unseenRemainingInActive
  );

  return {
    ...prev,
    verbs: updatedVerbs,
    daily_logs: {
      ...prev.daily_logs,
      [todayISO]: nextLog,
    },
  };
}

/**
 * Synchronizes state when crossing midnight (or resuming a long-open tab on a new day):
 * applies the anti-pileup Review Cap shifting for the new date and clears stale shift notices.
 */
export function syncStateForDay(prev: AppState, currentISO: string): AppState {
  const { verbs, shiftNotice } = applyReviewCapAndShift(
    prev.verbs,
    prev.settings.review_cap,
    currentISO
  );
  const nextNotice =
    shiftNotice ??
    (prev.last_shift_notice?.date === currentISO ? prev.last_shift_notice : null);

  if (verbs === prev.verbs && nextNotice === prev.last_shift_notice) {
    return prev;
  }

  return {
    ...prev,
    verbs,
    last_shift_notice: nextNotice,
  };
}

export interface CategoryProgress {
  category: VerbCategory;
  total: number;
  tier0: number;
  tier1: number;
  tier2: number;
  tier3: number;
}

export interface PackProgress {
  pack: LearningPack;
  title: string;
  subtitle: string;
  available: boolean;
  isEnabled: boolean;
  plannedCount: number;
  total: number;
  tier0: number;
  tier1: number;
  tier2: number;
  tier3: number;
}

export interface CalendarDayCell {
  date: string;
  status: 'peak' | 'normal' | 'low' | 'in_progress' | 'rest';
  new_done: number;
  review_done: number;
  baseline_passed: boolean;
}

export interface DashboardMetrics {
  totalVerbs: number;
  tierCounts: Record<MasteryTier, number>;
  activeMasteryCount: number; // Tier 2 + Tier 3
  tier2CandidatesCount: number; // Tier 2 waiting for 7-day verification
  readyBankVerbs: VerbItem[]; // Tier 3
  totalUserSentences: number;
  weeklyPassedDays: number;
  weeklyConsistencyPct: number;
  monthlyPassedDays: number;
  monthlyConsistencyPct: number;
  currentBaselineStreak: number;
  calendar30Days: CalendarDayCell[];
  categoryBreakdown: CategoryProgress[];
  packBreakdown: PackProgress[];
}

export function calculateDashboardMetrics(
  state: AppState,
  todayISO: string
): DashboardMetrics {
  const tierCounts: Record<MasteryTier, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };
  let totalUserSentences = 0;
  let tier2CandidatesCount = 0;
  const readyBankVerbs: VerbItem[] = [];

  for (const v of state.verbs) {
    tierCounts[v.tier] += 1;
    totalUserSentences += v.user_sentences.length;
    if (v.tier === 2 && v.active_sentence_verified) {
      tier2CandidatesCount += 1;
    }
    if (v.tier === 3) {
      readyBankVerbs.push(v);
    }
  }

  const last7 = getLastNDaysISO(todayISO, 7);
  const last30 = getLastNDaysISO(todayISO, 30);

  const weeklyPassedDays = last7.filter((d) => state.daily_logs[d]?.baseline_passed).length;
  const monthlyPassedDays = last30.filter((d) => state.daily_logs[d]?.baseline_passed).length;

  let streak = 0;
  let cursor = state.daily_logs[todayISO]?.baseline_passed
    ? todayISO
    : addDaysISO(todayISO, -1);

  while (state.daily_logs[cursor]?.baseline_passed) {
    streak += 1;
    cursor = addDaysISO(cursor, -1);
  }

  const calendar30Days: CalendarDayCell[] = last30.map((date) => {
    const log = state.daily_logs[date];
    if (!log || (log.new_done === 0 && log.review_done === 0)) {
      return {
        date,
        status: 'rest',
        new_done: 0,
        review_done: 0,
        baseline_passed: false,
      };
    }

    if (!log.baseline_passed) {
      return {
        date,
        status: 'in_progress',
        new_done: log.new_done,
        review_done: log.review_done,
        baseline_passed: false,
      };
    }

    const achieved: CalendarDayCell['status'] =
      log.new_done >= 20 || log.selected_mode === 'peak'
        ? 'peak'
        : log.new_done >= 10 || log.review_done >= 30 || log.selected_mode === 'normal'
          ? 'normal'
          : 'low';

    return {
      date,
      status: achieved,
      new_done: log.new_done,
      review_done: log.review_done,
      baseline_passed: true,
    };
  });

  const categoryBreakdown: CategoryProgress[] = VERB_CATEGORIES.map((category) => {
    const items = state.verbs.filter((v) => v.category === category);
    return {
      category,
      total: items.length,
      tier0: items.filter((v) => v.tier === 0).length,
      tier1: items.filter((v) => v.tier === 1).length,
      tier2: items.filter((v) => v.tier === 2).length,
      tier3: items.filter((v) => v.tier === 3).length,
    };
  });

  const activeSet = new Set(normalizeActivePacks(state.settings.active_packs));
  const packBreakdown: PackProgress[] = LEARNING_PACKS.map((meta) => {
    const items = state.verbs.filter((v) => v.pack === meta.id);
    return {
      pack: meta.id,
      title: meta.title,
      subtitle: meta.subtitle,
      available: meta.available,
      isEnabled: activeSet.has(meta.id),
      plannedCount: meta.plannedCount,
      total: items.length,
      tier0: items.filter((v) => v.tier === 0).length,
      tier1: items.filter((v) => v.tier === 1).length,
      tier2: items.filter((v) => v.tier === 2).length,
      tier3: items.filter((v) => v.tier === 3).length,
    };
  });

  return {
    totalVerbs: state.verbs.length,
    tierCounts,
    activeMasteryCount: tierCounts[2] + tierCounts[3],
    tier2CandidatesCount,
    readyBankVerbs,
    totalUserSentences,
    weeklyPassedDays,
    weeklyConsistencyPct: Math.round((weeklyPassedDays / 7) * 100),
    monthlyPassedDays,
    monthlyConsistencyPct: Math.round((monthlyPassedDays / 30) * 100),
    currentBaselineStreak: streak,
    calendar30Days,
    categoryBreakdown,
    packBreakdown,
  };
}
