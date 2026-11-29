import { createInitialVerbs } from '../data/n2Verbs';
import type {
  AppSettings,
  AppState,
  DailyLog,
  EnergyMode,
  LearningPack,
  MasteryTier,
  ShiftNotice,
  UserSentence,
  VerbItem,
} from '../types';
import {
  addDaysISO,
  getTodayISO,
  parseLocalISODate,
  toLocalISODate,
} from './date';
import {
  applyReviewCapAndShift,
  clampReviewCap,
  DEFAULT_REVIEW_CAP,
  normalizeActivePacks,
} from './srs';

export const STORAGE_KEY = 'n2_active_verb_mastery_v1';
export const ROLLBACK_STORAGE_KEY = 'n2_active_verb_mastery_rollback_v1';
export const BACKUP_APP_ID = 'n2-verb-mastery';
export const SCHEMA_VERSION = 3;

export interface CompactVerbProgress {
  tier: MasteryTier;
  interval_days: number;
  next_review_at: string | null;
  last_reviewed_at: string | null;
  active_sentence_verified: boolean;
  user_sentences: UserSentence[];
}

export interface CompactStoredState {
  version: number;
  format: 'compact';
  progress: Record<string, CompactVerbProgress>;
  custom_verbs: VerbItem[];
  daily_logs: Record<string, DailyLog>;
  settings: AppSettings;
  last_shift_notice: ShiftNotice | null;
}

export interface BackupStats {
  total_verbs: number;
  studied_verbs: number;
  tier1: number;
  tier2: number;
  tier3: number;
  user_sentences: number;
  custom_verbs: number;
  logged_days: number;
}

export interface BackupEnvelope {
  app: typeof BACKUP_APP_ID;
  schema_version: number;
  exported_at: string;
  checksum: string;
  stats: BackupStats;
  data: AppState;
}

export interface RollbackMeta {
  saved_at: string;
  reason: 'import' | 'reset';
  stats: BackupStats;
}

interface StoredRollbackPayload {
  meta: RollbackMeta;
  checksum: string;
  compact: CompactStoredState;
}

export type InspectBackupResult =
  | {
      ok: true;
      state: AppState;
      format: 'v3-verified' | 'v3-compact' | 'legacy-full';
      checksumVerified: boolean;
      exportedAt: string | null;
      stats: BackupStats;
      warnings: string[];
    }
  | {
      ok: false;
      error: string;
    };

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_MODES = new Set<EnergyMode>(['low', 'normal', 'peak']);

export function isValidISODate(val: unknown): val is string {
  if (typeof val !== 'string' || !ISO_DATE_RE.test(val)) return false;
  const parsed = parseLocalISODate(val);
  if (Number.isNaN(parsed.getTime())) return false;
  return toLocalISODate(parsed) === val;
}

function sanitizeTier(raw: unknown): MasteryTier | null {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) return null;
  if (raw === 0 || raw === 1 || raw === 2 || raw === 3) return raw;
  return null;
}

function sanitizeInterval(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(365, Math.round(raw)));
}

function sanitizeEnergyMode(raw: unknown): EnergyMode {
  return typeof raw === 'string' && VALID_MODES.has(raw as EnergyMode)
    ? (raw as EnergyMode)
    : 'low';
}

function sanitizeUserSentences(
  raw: unknown,
  fallbackDate: string
): UserSentence[] {
  if (!Array.isArray(raw)) return [];
  const clean: UserSentence[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<UserSentence>;
    if (typeof obj.sentence !== 'string' || !obj.sentence.trim()) continue;
    clean.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id
          : `restored-s-${i}-${Date.now()}`,
      sentence: obj.sentence.trim(),
      created_at: isValidISODate(obj.created_at) ? obj.created_at : fallbackDate,
      checklist: {
        particle_ok: Boolean(obj.checklist?.particle_ok ?? true),
        conjugation_register_ok: Boolean(
          obj.checklist?.conjugation_register_ok ?? true
        ),
        collocation_ok: Boolean(obj.checklist?.collocation_ok ?? true),
      },
      auto_matched: Boolean(obj.auto_matched ?? true),
    });
  }
  return clean;
}

function sanitizeDailyLogs(
  raw: unknown,
  warnings: string[]
): Record<string, DailyLog> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, DailyLog> = {};
  let skippedInvalid = 0;

  for (const [dateKey, entry] of Object.entries(
    raw as Record<string, unknown>
  )) {
    if (!isValidISODate(dateKey) || !entry || typeof entry !== 'object') {
      skippedInvalid += 1;
      continue;
    }
    const log = entry as Partial<DailyLog>;
    const newDone =
      typeof log.new_done === 'number' && Number.isFinite(log.new_done)
        ? Math.max(0, Math.round(log.new_done))
        : 0;
    const reviewDone =
      typeof log.review_done === 'number' && Number.isFinite(log.review_done)
        ? Math.max(0, Math.round(log.review_done))
        : 0;
    const dueAtStart =
      typeof log.due_at_start === 'number' && Number.isFinite(log.due_at_start)
        ? Math.max(0, Math.round(log.due_at_start))
        : 0;

    result[dateKey] = {
      date: dateKey,
      selected_mode: sanitizeEnergyMode(log.selected_mode),
      new_done: newDone,
      review_done: reviewDone,
      due_at_start: dueAtStart,
      baseline_passed: Boolean(log.baseline_passed),
    };
  }

  if (skippedInvalid > 0) {
    warnings.push(
      `${skippedInvalid} entri log tanggal rusak diabaikan secara otomatis agar progres tidak terkorupsi.`
    );
  }
  return result;
}

/**
 * Deterministic dual-lane FNV-1a 64-bit hex digest (16 hex chars) for backup integrity checking.
 * Detects any file truncation, missing braces, or accidental edits with zero external dependencies.
 */
export function computeIntegrityChecksum(payload: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < payload.length; i += 1) {
    const c = payload.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}`;
}

export function computeBackupStats(state: AppState): BackupStats {
  let tier1 = 0;
  let tier2 = 0;
  let tier3 = 0;
  let userSentences = 0;
  let customVerbs = 0;

  for (const v of state.verbs) {
    if (v.tier === 1) tier1 += 1;
    else if (v.tier === 2) tier2 += 1;
    else if (v.tier === 3) tier3 += 1;
    userSentences += v.user_sentences.length;
    if (v.is_custom) customVerbs += 1;
  }

  return {
    total_verbs: state.verbs.length,
    studied_verbs: tier1 + tier2 + tier3,
    tier1,
    tier2,
    tier3,
    user_sentences: userSentences,
    custom_verbs: customVerbs,
    logged_days: Object.keys(state.daily_logs).length,
  };
}

function getSeedIdSet(): Set<string> {
  return new Set(createInitialVerbs().map((v) => v.id));
}

export function createFreshState(): AppState {
  return {
    version: SCHEMA_VERSION,
    verbs: createInitialVerbs(),
    daily_logs: {},
    settings: {
      selected_mode: 'low',
      review_cap: DEFAULT_REVIEW_CAP,
      show_furigana_default: true,
      active_packs: [1],
    },
    last_shift_notice: null,
  };
}

/**
 * Serializes AppState into a compact progress-only object for localStorage / rollback slot.
 */
function buildCompactStateObject(state: AppState): CompactStoredState {
  const seedIds = getSeedIdSet();
  const progress: Record<string, CompactVerbProgress> = {};
  const customVerbs: VerbItem[] = [];

  for (const v of state.verbs) {
    if (seedIds.has(v.id) && !v.is_custom) {
      const hasProgress =
        v.tier !== 0 ||
        v.interval_days !== 0 ||
        v.next_review_at !== null ||
        v.last_reviewed_at !== null ||
        v.active_sentence_verified ||
        v.user_sentences.length > 0;

      if (hasProgress) {
        progress[v.id] = {
          tier: v.tier,
          interval_days: v.interval_days,
          next_review_at: v.next_review_at,
          last_reviewed_at: v.last_reviewed_at,
          active_sentence_verified: v.active_sentence_verified,
          user_sentences: v.user_sentences,
        };
      }
    } else {
      customVerbs.push(v);
    }
  }

  return {
    version: SCHEMA_VERSION,
    format: 'compact',
    progress,
    custom_verbs: customVerbs,
    daily_logs: state.daily_logs,
    settings: state.settings,
    last_shift_notice: state.last_shift_notice ?? null,
  };
}

/**
 * Serializes AppState into a compact progress-only JSON string for localStorage:
 * - Static seed text (context sentences, collocations, usage tips) is NOT duplicated on every save.
 * - Only non-default user SRS progress & sentences for seed verbs + full custom verbs are stored.
 * Reduces per-save localStorage payload by ~90–99% while preserving 100% of user progress.
 */
export function serializeCompactState(state: AppState): string {
  return JSON.stringify(buildCompactStateObject(state));
}

/**
 * Hydrates a compact v3 stored payload back into a full AppState by merging
 * strictly sanitized user progress onto the latest canonical seed catalog.
 */
export function hydrateFromCompactState(
  parsed: Partial<CompactStoredState>,
  todayISO: string,
  warnings: string[] = []
): { state: AppState; shifted: boolean } {
  const seedList = createInitialVerbs();
  const seedIds = new Set(seedList.map((v) => v.id));
  const progressMap =
    parsed.progress && typeof parsed.progress === 'object'
      ? parsed.progress
      : {};
  const seenCustomIds = new Set<string>();
  const customVerbs: VerbItem[] = [];

  if (Array.isArray(parsed.custom_verbs)) {
    for (const raw of parsed.custom_verbs) {
      if (!raw || typeof raw !== 'object') continue;
      if (
        typeof raw.id !== 'string' ||
        !raw.id.trim() ||
        seedIds.has(raw.id) ||
        seenCustomIds.has(raw.id)
      ) {
        continue;
      }
      if (
        typeof raw.word !== 'string' ||
        typeof raw.reading !== 'string' ||
        typeof raw.meaning !== 'string'
      ) {
        continue;
      }
      const cleanTier = sanitizeTier(raw.tier) ?? 0;
      seenCustomIds.add(raw.id);
      customVerbs.push({
        ...raw,
        tier: cleanTier,
        interval_days: sanitizeInterval(raw.interval_days),
        next_review_at: isValidISODate(raw.next_review_at)
          ? raw.next_review_at
          : null,
        last_reviewed_at: isValidISODate(raw.last_reviewed_at)
          ? raw.last_reviewed_at
          : null,
        active_sentence_verified: Boolean(raw.active_sentence_verified),
        user_sentences: sanitizeUserSentences(raw.user_sentences, todayISO),
        pack: ([1, 2, 3, 4].includes(raw.pack as number)
          ? raw.pack
          : 1) as LearningPack,
        is_custom: true,
      });
    }
  }

  let repairedDateCount = 0;
  const hydratedSeeds: VerbItem[] = seedList.map((seed) => {
    const p = progressMap[seed.id];
    if (!p || typeof p !== 'object') return seed;
    const cleanTier = sanitizeTier(p.tier);
    const tier: MasteryTier = cleanTier ?? seed.tier;

    const nextReview =
      p.next_review_at === null || p.next_review_at === undefined
        ? null
        : isValidISODate(p.next_review_at)
          ? p.next_review_at
          : (repairedDateCount += 1, tier >= 1 ? todayISO : null);

    const lastReview =
      p.last_reviewed_at === null || p.last_reviewed_at === undefined
        ? null
        : isValidISODate(p.last_reviewed_at)
          ? p.last_reviewed_at
          : (repairedDateCount += 1, null);

    return {
      ...seed,
      tier,
      interval_days: sanitizeInterval(p.interval_days),
      next_review_at: nextReview,
      last_reviewed_at: lastReview,
      active_sentence_verified: Boolean(p.active_sentence_verified),
      user_sentences: sanitizeUserSentences(p.user_sentences, todayISO),
    };
  });

  if (repairedDateCount > 0) {
    warnings.push(
      `${repairedDateCount} tanggal jadwal review rusak diperbaiki otomatis.`
    );
  }

  const combinedVerbs = [...customVerbs, ...hydratedSeeds];
  const reviewCap = clampReviewCap(
    parsed.settings?.review_cap ?? DEFAULT_REVIEW_CAP
  );

  const { verbs: cappedVerbs, shiftNotice } = applyReviewCapAndShift(
    combinedVerbs,
    reviewCap,
    todayISO
  );

  const state: AppState = {
    version: SCHEMA_VERSION,
    verbs: cappedVerbs,
    daily_logs: sanitizeDailyLogs(parsed.daily_logs, warnings),
    settings: {
      selected_mode: sanitizeEnergyMode(parsed.settings?.selected_mode),
      review_cap: reviewCap,
      show_furigana_default: parsed.settings?.show_furigana_default ?? true,
      active_packs: normalizeActivePacks(parsed.settings?.active_packs),
    },
    last_shift_notice:
      shiftNotice ??
      (parsed.last_shift_notice?.date === todayISO
        ? parsed.last_shift_notice
        : null),
  };

  return { state, shifted: Boolean(shiftNotice) };
}

/**
 * Merges saved verbs (including v1/v2 data or custom verbs) with the latest seed catalog
 * with zero data loss: deduplicates IDs safely, sanitizes SRS progress/dates/sentences,
 * keeps canonical metadata for seed verbs, and automatically adds newly released packs.
 */
export function mergeVerbsWithCatalog(
  savedVerbs: Partial<VerbItem>[],
  todayISO: string = getTodayISO(),
  warnings: string[] = []
): VerbItem[] {
  const seedList = createInitialVerbs();
  const seedMap = new Map(seedList.map((v) => [v.id, v]));

  // Deduplicate by ID: if duplicates exist in a manually edited file, keep the richer progress record
  const bestById = new Map<string, Partial<VerbItem>>();
  let duplicateCount = 0;

  for (const saved of savedVerbs) {
    if (!saved || typeof saved.id !== 'string' || !saved.id.trim()) continue;
    const prev = bestById.get(saved.id);
    if (!prev) {
      bestById.set(saved.id, saved);
    } else {
      duplicateCount += 1;
      const prevScore =
        (sanitizeTier(prev.tier) ?? 0) * 100 +
        (Array.isArray(prev.user_sentences) ? prev.user_sentences.length * 10 : 0);
      const currScore =
        (sanitizeTier(saved.tier) ?? 0) * 100 +
        (Array.isArray(saved.user_sentences) ? saved.user_sentences.length * 10 : 0);
      if (currScore >= prevScore) {
        bestById.set(saved.id, saved);
      }
    }
  }

  if (duplicateCount > 0) {
    warnings.push(
      `${duplicateCount} ID kata kerja duplikat digabungkan otomatis (mempertahankan progres tertinggi).`
    );
  }

  let repairedDates = 0;
  const customVerbs: VerbItem[] = [];
  const mergedSeedProgress = new Map<string, VerbItem>();

  for (const [id, saved] of bestById.entries()) {
    const seed = seedMap.get(id);
    const tier: MasteryTier = sanitizeTier(saved.tier) ?? 0;
    const intervalDays = sanitizeInterval(saved.interval_days);
    const nextReview =
      saved.next_review_at === null || saved.next_review_at === undefined
        ? null
        : isValidISODate(saved.next_review_at)
          ? saved.next_review_at
          : (repairedDates += 1, tier >= 1 ? todayISO : null);
    const lastReview =
      saved.last_reviewed_at === null || saved.last_reviewed_at === undefined
        ? null
        : isValidISODate(saved.last_reviewed_at)
          ? saved.last_reviewed_at
          : (repairedDates += 1, null);
    const userSentences = sanitizeUserSentences(saved.user_sentences, todayISO);

    if (seed) {
      // Preserve ALL user progress while keeping latest canonical Pack/kanji/cloze definitions!
      mergedSeedProgress.set(id, {
        ...seed,
        tier,
        interval_days: intervalDays,
        next_review_at: nextReview,
        last_reviewed_at: lastReview,
        active_sentence_verified: Boolean(saved.active_sentence_verified),
        user_sentences: userSentences,
      });
    } else if (
      typeof saved.word === 'string' &&
      typeof saved.reading === 'string' &&
      typeof saved.meaning === 'string'
    ) {
      customVerbs.push({
        ...(saved as VerbItem),
        tier,
        interval_days: intervalDays,
        next_review_at: nextReview,
        last_reviewed_at: lastReview,
        active_sentence_verified: Boolean(saved.active_sentence_verified),
        user_sentences: userSentences,
        pack: ([1, 2, 3, 4].includes(saved.pack as number)
          ? saved.pack
          : 1) as LearningPack,
        is_custom: true,
      });
    }
  }

  if (repairedDates > 0) {
    warnings.push(
      `${repairedDates} format tanggal tidak valid diperbaiki otomatis saat pemulihan.`
    );
  }

  const hydratedSeeds = seedList.map(
    (seed) => mergedSeedProgress.get(seed.id) ?? seed
  );

  return [...customVerbs, ...hydratedSeeds];
}

export function loadState(todayISO: string = getTodayISO()): AppState {
  if (typeof window === 'undefined') {
    return createFreshState();
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createFreshState();

    const parsed = JSON.parse(raw) as Partial<AppState> &
      Partial<CompactStoredState>;
    if (!parsed) return createFreshState();

    // Fast path: compact v3 storage format
    if (
      parsed.format === 'compact' &&
      parsed.progress &&
      typeof parsed.progress === 'object'
    ) {
      const { state, shifted } = hydrateFromCompactState(parsed, todayISO);
      if (shifted) {
        saveState(state);
      }
      return state;
    }

    // Legacy v1/v2 full-verbs storage format -> migrate seamlessly to compact v3
    if (!Array.isArray(parsed.verbs)) {
      return createFreshState();
    }

    const mergedVerbs = mergeVerbsWithCatalog(parsed.verbs, todayISO);
    const reviewCap = clampReviewCap(
      parsed.settings?.review_cap ?? DEFAULT_REVIEW_CAP
    );

    const { verbs: cappedVerbs, shiftNotice } = applyReviewCapAndShift(
      mergedVerbs,
      reviewCap,
      todayISO
    );

    const state: AppState = {
      version: SCHEMA_VERSION,
      verbs: cappedVerbs,
      daily_logs: sanitizeDailyLogs(parsed.daily_logs, []),
      settings: {
        selected_mode: sanitizeEnergyMode(parsed.settings?.selected_mode),
        review_cap: reviewCap,
        show_furigana_default: parsed.settings?.show_furigana_default ?? true,
        active_packs: normalizeActivePacks(parsed.settings?.active_packs),
      },
      last_shift_notice:
        shiftNotice ??
        (parsed.last_shift_notice?.date === todayISO
          ? parsed.last_shift_notice
          : null),
    };

    // Upgrade stored payload from legacy v1/v2 to compact v3 once
    saveState(state);
    return state;
  } catch {
    return createFreshState();
  }
}

export function saveState(state: AppState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, serializeCompactState(state));
  } catch {
    // Ignore quota errors gracefully
  }
}

/**
 * Safety Rollback Slot: saves a compact snapshot right before a destructive action
 * (Import restore or Reset All) so the user can undo with 1 click if needed.
 */
export function saveRollbackSnapshot(
  state: AppState,
  reason: 'import' | 'reset'
): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const compact = buildCompactStateObject(state);
    const payload: StoredRollbackPayload = {
      meta: {
        saved_at: new Date().toISOString(),
        reason,
        stats: computeBackupStats(state),
      },
      checksum: computeIntegrityChecksum(JSON.stringify(compact)),
      compact,
    };
    window.localStorage.setItem(ROLLBACK_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function getRollbackMeta(): RollbackMeta | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ROLLBACK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredRollbackPayload>;
    if (!parsed?.meta || !parsed?.compact) return null;
    if (
      typeof parsed.checksum === 'string' &&
      parsed.checksum !== computeIntegrityChecksum(JSON.stringify(parsed.compact))
    ) {
      return null;
    }
    return parsed.meta;
  } catch {
    return null;
  }
}

export function restoreRollbackSnapshot(
  todayISO: string = getTodayISO()
): AppState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ROLLBACK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredRollbackPayload>;
    if (!parsed?.compact) return null;
    if (
      typeof parsed.checksum === 'string' &&
      parsed.checksum !== computeIntegrityChecksum(JSON.stringify(parsed.compact))
    ) {
      return null;
    }
    const { state } = hydrateFromCompactState(parsed.compact, todayISO);
    return state;
  } catch {
    return null;
  }
}

export function clearRollbackSnapshot(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ROLLBACK_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Exports a self-contained, human-readable JSON backup wrapped with an integrity checksum
 * and metadata summary so imports can verify zero corruption before restoring.
 */
export function exportStateJSON(state: AppState): string {
  const canonicalData = JSON.stringify(state);
  const envelope: BackupEnvelope = {
    app: BACKUP_APP_ID,
    schema_version: SCHEMA_VERSION,
    exported_at: new Date().toISOString(),
    checksum: computeIntegrityChecksum(canonicalData),
    stats: computeBackupStats(state),
    data: state,
  };
  return JSON.stringify(envelope, null, 2);
}

/**
 * Inspects, validates, verifies checksum, and previews a backup JSON string WITHOUT
 * modifying current app state. Supports:
 * 1. Verified v3 BackupEnvelope (with integrity checksum)
 * 2. Compact v3 JSON
 * 3. Legacy v1 (80 verbs) & v2 (180 verbs) raw AppState JSON (auto-upgraded zero-data-loss)
 */
export function inspectBackupJSON(
  jsonString: string,
  todayISO: string = getTodayISO()
): InspectBackupResult {
  if (typeof jsonString !== 'string' || !jsonString.trim()) {
    return {
      ok: false,
      error: 'Konten backup kosong. Pilih file JSON hasil ekspor aplikasi ini.',
    };
  }

  let rawParsed: unknown;
  try {
    rawParsed = JSON.parse(jsonString);
  } catch {
    return {
      ok: false,
      error:
        'File bukan JSON yang valid (kemungkinan terpotong atau rusak). Data belajar Anda saat ini aman dan tidak diubah.',
    };
  }

  if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
    return {
      ok: false,
      error: 'Struktur JSON tidak dikenali sebagai backup aplikasi ini.',
    };
  }

  const parsedObj = rawParsed as Record<string, unknown>;
  const warnings: string[] = [];

  // Case 1: Verified BackupEnvelope (v3+)
  if (parsedObj.app === BACKUP_APP_ID && 'data' in parsedObj) {
    if (
      !parsedObj.data ||
      typeof parsedObj.data !== 'object' ||
      Array.isArray(parsedObj.data)
    ) {
      return {
        ok: false,
        error:
          'File backup rusak: bagian data utama tidak ditemukan. Data Anda saat ini tidak diubah.',
      };
    }

    const expectedChecksum =
      typeof parsedObj.checksum === 'string' ? parsedObj.checksum : '';
    const actualChecksum = computeIntegrityChecksum(
      JSON.stringify(parsedObj.data)
    );

    if (!expectedChecksum || expectedChecksum !== actualChecksum) {
      return {
        ok: false,
        error:
          'Integritas file backup gagal (checksum tidak cocok). File kemungkinan terpotong, rusak, atau pernah diubah manual. Data belajar Anda saat ini tetap aman.',
      };
    }

    const inner = parsedObj.data as Partial<AppState>;
    const hydrated = validateAndBuildFromFullState(inner, todayISO, warnings);
    if (!hydrated.ok) return hydrated;

    const exportedAt =
      typeof parsedObj.exported_at === 'string' ? parsedObj.exported_at : null;

    return {
      ok: true,
      state: hydrated.state,
      format: 'v3-verified',
      checksumVerified: true,
      exportedAt,
      stats: computeBackupStats(hydrated.state),
      warnings,
    };
  }

  // Reject clearly foreign JSON apps if they carry another app identifier
  if (typeof parsedObj.app === 'string' && parsedObj.app !== BACKUP_APP_ID) {
    return {
      ok: false,
      error: `File backup berasal dari aplikasi lain ("${parsedObj.app}"), bukan 動詞マスター N2.`,
    };
  }

  // Case 2: Compact v3 format
  if (
    parsedObj.format === 'compact' &&
    parsedObj.progress &&
    typeof parsedObj.progress === 'object' &&
    !Array.isArray(parsedObj.progress)
  ) {
    const { state } = hydrateFromCompactState(
      parsedObj as Partial<CompactStoredState>,
      todayISO,
      warnings
    );
    return {
      ok: true,
      state,
      format: 'v3-compact',
      checksumVerified: false,
      exportedAt: null,
      stats: computeBackupStats(state),
      warnings,
    };
  }

  // Case 3: Legacy full v1 / v2 AppState JSON
  const legacy = validateAndBuildFromFullState(
    parsedObj as Partial<AppState>,
    todayISO,
    warnings
  );
  if (!legacy.ok) return legacy;

  const originalVerbCount = Array.isArray(parsedObj.verbs)
    ? parsedObj.verbs.length
    : 0;
  const catalogCount = createInitialVerbs().length;
  if (originalVerbCount < catalogCount) {
    warnings.push(
      `Backup versi lama (${originalVerbCount} kata) otomatis digabungkan dengan katalog terbaru (${catalogCount} kata) tanpa kehilangan progres.`
    );
  }

  return {
    ok: true,
    state: legacy.state,
    format: 'legacy-full',
    checksumVerified: false,
    exportedAt: null,
    stats: computeBackupStats(legacy.state),
    warnings,
  };
}

function validateAndBuildFromFullState(
  parsed: Partial<AppState>,
  todayISO: string,
  warnings: string[]
): { ok: true; state: AppState } | { ok: false; error: string } {
  if (!Array.isArray(parsed.verbs) || parsed.verbs.length === 0) {
    return {
      ok: false,
      error:
        'Format JSON tidak valid: daftar kosakata (verbs) tidak ditemukan atau kosong.',
    };
  }

  for (let i = 0; i < parsed.verbs.length; i += 1) {
    const v = parsed.verbs[i];
    if (
      !v ||
      typeof v !== 'object' ||
      typeof v.id !== 'string' ||
      !v.id.trim() ||
      typeof v.word !== 'string' ||
      !v.word.trim() ||
      typeof v.reading !== 'string' ||
      typeof v.meaning !== 'string'
    ) {
      return {
        ok: false,
        error: `Sebagian data kata kerja di file backup tidak lengkap atau rusak (entri #${i + 1}).`,
      };
    }

    if (sanitizeTier(v.tier) === null) {
      return {
        ok: false,
        error: `Nilai Tier tidak valid pada kata "${v.word}" (harus 0–3). File kemungkinan rusak.`,
      };
    }
  }

  const mergedVerbs = mergeVerbsWithCatalog(parsed.verbs, todayISO, warnings);
  const reviewCap = clampReviewCap(
    parsed.settings?.review_cap ?? DEFAULT_REVIEW_CAP
  );

  const { verbs, shiftNotice } = applyReviewCapAndShift(
    mergedVerbs,
    reviewCap,
    todayISO
  );

  const nextState: AppState = {
    version: SCHEMA_VERSION,
    verbs,
    daily_logs: sanitizeDailyLogs(parsed.daily_logs, warnings),
    settings: {
      selected_mode: sanitizeEnergyMode(parsed.settings?.selected_mode),
      review_cap: reviewCap,
      show_furigana_default: parsed.settings?.show_furigana_default ?? true,
      active_packs: normalizeActivePacks(parsed.settings?.active_packs),
    },
    last_shift_notice: shiftNotice,
  };

  return { ok: true, state: nextState };
}

export function importStateJSON(
  jsonString: string,
  todayISO: string = getTodayISO()
): { ok: true; state: AppState; warnings?: string[] } | { ok: false; error: string } {
  const res = inspectBackupJSON(jsonString, todayISO);
  if (!res.ok) return res;
  return { ok: true, state: res.state, warnings: res.warnings };
}

/**
 * Optional 14-day realistic simulation state covering both Pack 1 & Pack 2 so users
 * can immediately test every Tier, Learning Pack progress, and Bank Kata Siap Pakai.
 */
export function createDemoProgressState(todayISO: string = getTodayISO()): AppState {
  const verbs = createInitialVerbs();

  const tier3Seeds: Record<string, string[]> = {
    'v-01': [
      '毎朝15分ずつ、N2の動詞の勉強に取り組んでいます。',
      'チーム全員で新しい改善課題に取り組む予定です。',
    ],
    'v-02': ['ミスをしても落ち込みすぎず、すぐ気持ちを切り替えるようにしている。'],
    'v-18': ['今日の夕方までに、週次レポートをきれいに仕上げます。'],
    'v-22': ['先に全体の状況を把握してから、優先順位を決めましょう。'],
    'v-33': ['予定が重なっていたので、先方の誘いを丁寧に断りました。'],
    'v-49': ['毎日の積み重ねで、N2の壁を乗り越えたいです。'],
    'v-65': ['日本で働くために、今から専門用語の視野を広げている。'],
    'v-73': ['会議の要点を三行にまとめてチームに共有しました。'],
    // Pack 2 examples in Tier 3
    'v-82': ['小さくても毎日決めた目標をやり切るようにしています。'],
    'v-105': ['来月から新しい管理ツールをチームに導入する予定です。'],
  };

  // Tier 2 candidates that ALREADY survived 7-day gap & are DUE TODAY
  const tier2ReadyForTier3Today: Record<string, string> = {
    'v-03': '週に一度、自分の学習計画を見直す時間を作っている。',
    'v-25': 'どんなに忙しい日でも、最低10分は復習の時間を確保しています。',
    'v-67': '寝る前に机の上を整えておくと、翌朝すぐ勉強を始められる。',
    'v-173': '例文作りを続けて、日本語の表現力を伸ばしたいです。',
  };

  // Tier 2 due today (first sentence creation)
  const tier2DueTodayIds = new Set([
    'v-04',
    'v-20',
    'v-37',
    'v-54',
    'v-66',
    'v-91',
    'v-114',
    'v-175',
  ]);

  // Tier 1 due today (for immediate Cloze Tier 1 -> 2 testing)
  const tier1DueTodayIds = new Set([
    'v-05',
    'v-07',
    'v-17',
    'v-30',
    'v-46',
    'v-50',
    'v-68',
    'v-75',
    'v-85',
    'v-115',
    'v-125',
    'v-158',
  ]);

  // Tier 1 scheduled for tomorrow
  const tier1TomorrowIds = new Set([
    'v-06',
    'v-19',
    'v-34',
    'v-51',
    'v-69',
    'v-97',
    'v-141',
    'v-177',
  ]);

  const updatedVerbs: VerbItem[] = verbs.map((v) => {
    if (tier3Seeds[v.id]) {
      const isDueToday = v.id === 'v-01';
      return {
        ...v,
        tier: 3,
        interval_days: 14,
        next_review_at: isDueToday ? todayISO : addDaysISO(todayISO, 9),
        last_reviewed_at: addDaysISO(todayISO, -14),
        active_sentence_verified: true,
        user_sentences: tier3Seeds[v.id].map((sentence, idx) => ({
          id: `demo-s-${v.id}-${idx}`,
          sentence,
          created_at: addDaysISO(todayISO, -(10 - idx * 3)),
          checklist: {
            particle_ok: true,
            conjugation_register_ok: true,
            collocation_ok: true,
          },
          auto_matched: true,
        })),
      };
    }

    if (tier2ReadyForTier3Today[v.id]) {
      return {
        ...v,
        tier: 2,
        interval_days: 7,
        next_review_at: todayISO,
        last_reviewed_at: addDaysISO(todayISO, -7),
        active_sentence_verified: true,
        user_sentences: [
          {
            id: `demo-cand-${v.id}`,
            sentence: tier2ReadyForTier3Today[v.id],
            created_at: addDaysISO(todayISO, -7),
            checklist: {
              particle_ok: true,
              conjugation_register_ok: true,
              collocation_ok: true,
            },
            auto_matched: true,
          },
        ],
      };
    }

    if (tier2DueTodayIds.has(v.id)) {
      return {
        ...v,
        tier: 2,
        interval_days: 3,
        next_review_at: todayISO,
        last_reviewed_at: addDaysISO(todayISO, -3),
        active_sentence_verified: false,
      };
    }

    if (tier1DueTodayIds.has(v.id)) {
      return {
        ...v,
        tier: 1,
        interval_days: 1,
        next_review_at: todayISO,
        last_reviewed_at: addDaysISO(todayISO, -1),
      };
    }

    if (tier1TomorrowIds.has(v.id)) {
      return {
        ...v,
        tier: 1,
        interval_days: 1,
        next_review_at: addDaysISO(todayISO, 1),
        last_reviewed_at: todayISO,
      };
    }

    return v;
  });

  const historyPattern: Array<{
    offset: number;
    mode: 'low' | 'normal' | 'peak';
    new_done: number;
    review_done: number;
    passed: boolean;
  }> = [
    { offset: -14, mode: 'low', new_done: 5, review_done: 10, passed: true },
    { offset: -13, mode: 'normal', new_done: 12, review_done: 22, passed: true },
    { offset: -12, mode: 'low', new_done: 5, review_done: 15, passed: true },
    { offset: -11, mode: 'low', new_done: 5, review_done: 16, passed: true },
    { offset: -10, mode: 'low', new_done: 0, review_done: 0, passed: false },
    { offset: -9, mode: 'normal', new_done: 10, review_done: 30, passed: true },
    { offset: -8, mode: 'peak', new_done: 20, review_done: 38, passed: true },
    { offset: -7, mode: 'low', new_done: 5, review_done: 15, passed: true },
    { offset: -6, mode: 'low', new_done: 5, review_done: 18, passed: true },
    { offset: -5, mode: 'normal', new_done: 12, review_done: 32, passed: true },
    { offset: -4, mode: 'low', new_done: 0, review_done: 0, passed: false },
    { offset: -3, mode: 'low', new_done: 5, review_done: 17, passed: true },
    { offset: -2, mode: 'normal', new_done: 11, review_done: 31, passed: true },
    { offset: -1, mode: 'low', new_done: 5, review_done: 15, passed: true },
  ];

  const daily_logs: Record<string, DailyLog> = {};
  for (const h of historyPattern) {
    if (h.new_done === 0 && h.review_done === 0) continue;
    const date = addDaysISO(todayISO, h.offset);
    daily_logs[date] = {
      date,
      selected_mode: h.mode,
      new_done: h.new_done,
      review_done: h.review_done,
      due_at_start: h.review_done,
      baseline_passed: h.passed,
    };
  }

  return {
    version: SCHEMA_VERSION,
    verbs: updatedVerbs,
    daily_logs,
    settings: {
      selected_mode: 'low',
      review_cap: DEFAULT_REVIEW_CAP,
      show_furigana_default: true,
      active_packs: [1, 2],
    },
    last_shift_notice: null,
  };
}
