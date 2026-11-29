import { describe, expect, it } from 'vitest';
import {
  createInitialVerbs,
  PACK_1_COUNT,
  PACK_2_COUNT,
  PACK_3_COUNT,
  PACK_4_COUNT,
  TOTAL_SEED_VERBS,
} from '../../data/n2Verbs';
import { VERB_CATEGORIES } from '../../types';
import { addDaysISO } from '../date';
import { detectVerbInSentence, matchClozeAnswer } from '../japanese';
import {
  applyReviewCapAndShift,
  buildTodayQueue,
  calculateDashboardMetrics,
  DEFAULT_REVIEW_CAP,
  evaluateBaselinePassed,
  evaluateTier0To1,
  evaluateTier1To2,
  evaluateTier2To3,
  evaluateTier3Review,
  getDailyTargets,
  getTier3GateStatus,
  isDueForReview,
  recordCardResultInState,
  syncStateForDay,
} from '../srs';
import {
  BACKUP_APP_ID,
  clearRollbackSnapshot,
  computeIntegrityChecksum,
  createDemoProgressState,
  createFreshState,
  exportStateJSON,
  getRollbackMeta,
  hydrateFromCompactState,
  importStateJSON,
  inspectBackupJSON,
  mergeVerbsWithCatalog,
  restoreRollbackSnapshot,
  ROLLBACK_STORAGE_KEY,
  saveRollbackSnapshot,
  serializeCompactState,
} from '../storage';
import { BANK_PAGE_SIZE } from '../../components/BankView';

const TODAY = '2026-11-29';

describe('1. Audit Struktur Data 360 Kata Kerja JLPT N2 (Pack 1–4)', () => {
  const verbs = createInitialVerbs();

  it('memiliki tepat 360 kata kerja unik (Pack 1 = 80, Pack 2 = 100, Pack 3 = 100, Pack 4 = 80) tanpa duplikasi ID, kata, maupun kalimat', () => {
    expect(PACK_1_COUNT).toBe(80);
    expect(PACK_2_COUNT).toBe(100);
    expect(PACK_3_COUNT).toBe(100);
    expect(PACK_4_COUNT).toBe(80);
    expect(TOTAL_SEED_VERBS).toBe(360);
    expect(verbs).toHaveLength(360);

    const uniqueIds = new Set(verbs.map((v) => v.id));
    const uniqueWords = new Set(verbs.map((v) => v.word));
    const uniqueSentences = new Set(verbs.flatMap((v) => v.context_sentence.map((s) => s.jp)));
    expect(uniqueIds.size).toBe(360);
    expect(uniqueWords.size).toBe(360);
    expect(uniqueSentences.size).toBe(720);

    expect(verbs.filter((v) => v.pack === 1)).toHaveLength(80);
    expect(verbs.filter((v) => v.pack === 2)).toHaveLength(100);
    expect(verbs.filter((v) => v.pack === 3)).toHaveLength(100);
    expect(verbs.filter((v) => v.pack === 4)).toHaveLength(80);

    for (const cat of VERB_CATEGORIES) {
      expect(verbs.filter((v) => v.category === cat).length).toBeGreaterThanOrEqual(68);
    }
  });

  it('seluruh 360 kata kerja memenuhi metadata, okurigana, 360/360 cloze primer bentuk kamus, dan 720/720 detectVerbInSentence', () => {
    for (const v of verbs) {
      expect(v.word.length).toBeGreaterThan(0);
      expect(/^[ぁ-んー]+$/.test(v.reading), `Invalid reading on ${v.id}: ${v.reading}`).toBe(true);
      expect(v.meaning.length).toBeGreaterThan(0);
      expect(['Kasual', 'Netral', 'Formal/Tulisan']).toContain(v.register);
      expect(v.context_sentence).toHaveLength(2);
      expect(v.particle_pattern.length).toBeGreaterThan(0);
      expect(v.collocations.length).toBeGreaterThanOrEqual(2);
      expect(v.tier).toBe(0);
      expect(v.interval_days).toBe(0);
      expect(v.next_review_at).toBeNull();
      expect([1, 2, 3, 4]).toContain(v.pack);

      // Okurigana alignment check
      const trailingKana = v.word.match(/[ぁ-ん]+$/)?.[0] ?? '';
      if (trailingKana) {
        expect(v.reading.endsWith(trailingKana), `Okurigana mismatch ${v.id}: ${v.word}/${v.reading}`).toBe(true);
      }

      expect(matchClozeAnswer(v.word, v), `matchClozeAnswer(word) failed on ${v.id}`).toBe(true);
      expect(matchClozeAnswer(v.reading, v), `matchClozeAnswer(reading) failed on ${v.id}`).toBe(true);

      for (const ctx of v.context_sentence) {
        expect(ctx.jp.length).toBeGreaterThan(4);
        expect(ctx.id.length).toBeGreaterThan(4);
        expect(ctx.cloze_jp).toContain('[ _____ ]');
        expect(ctx.highlight_particle.length).toBeGreaterThan(0);
        expect(
          detectVerbInSentence(ctx.jp, v),
          `detectVerbInSentence failed on ${v.id} (${v.word}): ${ctx.jp}`
        ).toBe(true);
      }

      // Primary cloze (used in Tier 1 -> 2): exact dictionary-form reconstruction + particle inside highlight window
      const c0 = v.context_sentence[0];
      const [beforeRaw, afterRaw = ''] = c0.cloze_jp.split(/\s*\[ _____ \]\s*/);
      expect(
        beforeRaw + v.word + afterRaw,
        `Primary cloze reconstruction mismatch on ${v.id} (${v.word})`
      ).toBe(c0.jp);

      const [before, after = ''] = c0.cloze_jp.split('[ _____ ]');
      const trimmedBefore = before.trimEnd();
      const p = c0.highlight_particle;
      const idx = trimmedBefore.lastIndexOf(p);
      const isHighlighted =
        idx >= 0 && idx >= trimmedBefore.length - Math.max(p.length + 10, 12);
      expect(
        isHighlighted,
        `Particle '${p}' not highlighted in ${v.id} (${v.word}): ${c0.cloze_jp}`
      ).toBe(true);

      const hasBadTail = /^\s*(て|ます|ない|られ|され|って|んで|いて|った)/.test(after);
      expect(
        hasBadTail,
        `Primary cloze has conjugated tail in ${v.id} (${v.word}): ${c0.cloze_jp}`
      ).toBe(false);
    }
  });

  it('seluruh 36 pasangan (72 kata) di kategori Pasangan Transitif–Intransitif saling terhubung dua arah dengan transitivitas berlawanan', () => {
    const pairCategoryVerbs = verbs.filter(
      (v) => v.category === 'Pasangan Transitif–Intransitif'
    );
    expect(pairCategoryVerbs).toHaveLength(72);
    const byWord = new Map(pairCategoryVerbs.map((v) => [v.word, v]));
    for (const v of pairCategoryVerbs) {
      expect(v.pair_verb, `Missing pair_verb on ${v.word}`).toBeDefined();
      const partner = byWord.get(v.pair_verb!.word);
      expect(partner, `Pair target ${v.pair_verb!.word} not in bank for ${v.word}`).toBeDefined();
      expect(partner!.pair_verb?.word).toBe(v.word);
      expect(partner!.transitivity).not.toBe(v.transitivity);
      expect(partner!.reading).toBe(v.pair_verb!.reading);
    }
  });
});

describe('2. Audit Sistem Learning Packs & Migrasi Zero Data Loss (v1/v2 -> 360 kata)', () => {
  it('buildTodayQueue hanya mengambil kata baru (Tier 0) dari Pack aktif (Pack 1–4), namun tetap menjaga review dari semua Pack', () => {
    const verbs = createInitialVerbs().map((v) =>
      v.id === 'v-81'
        ? { ...v, tier: 1 as const, interval_days: 1, next_review_at: TODAY }
        : v
    );

    const log = {
      date: TODAY,
      selected_mode: 'low' as const,
      new_done: 0,
      review_done: 0,
      due_at_start: 1,
      baseline_passed: false,
    };

    // Only Pack 1 active: new words must be strictly from Pack 1, while Pack 2 due review (v-81) still stays in queue!
    const qPack1Only = buildTodayQueue(verbs, 'low', 45, TODAY, log, [1]);
    expect(qPack1Only.dueRemaining).toBe(1);
    expect(qPack1Only.newRemaining).toBe(5);
    const newCardsP1 = qPack1Only.queue
      .filter((c) => c.kind === 'new')
      .map((c) => verbs.find((v) => v.id === c.verbId)!);
    expect(newCardsP1.every((v) => v.pack === 1)).toBe(true);
    expect(qPack1Only.queue[0].verbId).toBe('v-81');

    // Only Pack 4 active: new words must come strictly from Pack 4!
    const qPack4Only = buildTodayQueue(verbs, 'low', 45, TODAY, log, [4]);
    const newCardsP4 = qPack4Only.queue
      .filter((c) => c.kind === 'new')
      .map((c) => verbs.find((v) => v.id === c.verbId)!);
    expect(newCardsP4).toHaveLength(5);
    expect(newCardsP4.every((v) => v.pack === 4)).toBe(true);
  });

  it('migrasi & impor backup v1 (80 kata) dan v2 (180 kata) melestarikan progres & otomatis menggabungkan katalog 360 kata', () => {
    // Simulate a legacy v1 backup with only Pack 1 (80 verbs) + real progress on v-01
    const v1Verbs = createInitialVerbs()
      .filter((v) => v.pack === 1)
      .map((v) => {
        const { pack: _omit, ...legacy } = v;
        if (v.id === 'v-01') {
          return {
            ...legacy,
            tier: 3 as const,
            interval_days: 14,
            next_review_at: addDaysISO(TODAY, 7),
            active_sentence_verified: true,
            user_sentences: [
              {
                id: 'legacy-s1',
                sentence: '毎日N2の勉強に取り組んでいます。',
                created_at: TODAY,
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
        return legacy;
      });

    const legacyV1Backup = JSON.stringify({
      version: 1,
      verbs: v1Verbs,
      daily_logs: {
        [TODAY]: {
          date: TODAY,
          selected_mode: 'low',
          new_done: 5,
          review_done: 0,
          due_at_start: 0,
          baseline_passed: true,
        },
      },
      settings: {
        selected_mode: 'low',
        review_cap: 45,
        show_furigana_default: true,
      },
    });

    const importedV1 = importStateJSON(legacyV1Backup, TODAY);
    expect(importedV1.ok).toBe(true);
    if (importedV1.ok) {
      // Upgraded to 360 verbs seamlessly
      expect(importedV1.state.verbs).toHaveLength(360);
      expect(importedV1.state.settings.active_packs).toEqual([1]);

      const v01 = importedV1.state.verbs.find((v) => v.id === 'v-01')!;
      expect(v01.tier).toBe(3);
      expect(v01.pack).toBe(1);
      expect(v01.user_sentences).toHaveLength(1);

      const v181 = importedV1.state.verbs.find((v) => v.id === 'v-181')!;
      const v360 = importedV1.state.verbs.find((v) => v.id === 'v-360')!;
      expect(v181.pack).toBe(3);
      expect(v181.tier).toBe(0);
      expect(v360.pack).toBe(4);
      expect(v360.tier).toBe(0);
    }

    // Legacy v2 (180 verbs) + 1 custom verb -> upgrades to 361 verbs zero-loss
    const v2Verbs = createInitialVerbs()
      .filter((v) => v.pack <= 2)
      .map((v) => (v.id === 'v-81' ? { ...v, tier: 2 as const, interval_days: 3 } : v));
    const customV2 = {
      ...v2Verbs[0],
      id: 'custom-v2',
      word: '心がける',
      reading: 'こころがける',
      is_custom: true,
    };
    const legacyV2Backup = JSON.stringify({
      version: 2,
      verbs: [customV2, ...v2Verbs],
      daily_logs: {},
      settings: {
        selected_mode: 'normal',
        review_cap: 45,
        show_furigana_default: true,
        active_packs: [1, 2],
      },
    });
    const importedV2 = importStateJSON(legacyV2Backup, TODAY);
    expect(importedV2.ok).toBe(true);
    if (importedV2.ok) {
      expect(importedV2.state.verbs).toHaveLength(361);
      expect(importedV2.state.verbs.find((v) => v.id === 'custom-v2')?.is_custom).toBe(true);
      expect(importedV2.state.verbs.find((v) => v.id === 'v-81')?.tier).toBe(2);
      expect(importedV2.state.settings.active_packs).toEqual([1, 2]);
    }

    const merged = mergeVerbsWithCatalog(v1Verbs);
    expect(merged).toHaveLength(360);
  });
});

describe('3. Audit Pencocokan Kata Kerja Jepang (Pack 1 & Pack 2)', () => {
  const verbs = createInitialVerbs();
  const torikumu = verbs.find((v) => v.word === '取り組む')!;
  const yarikiru = verbs.find((v) => v.word === 'やり切る')!; // Pack 2 Godan
  const dounyuu = verbs.find((v) => v.word === '導入する')!; // Pack 2 Suru
  const nobasu = verbs.find((v) => v.word === '伸ばす')!; // Pack 2 Godan -su
  const nobiru = verbs.find((v) => v.word === '延びる')!; // Pack 2 Ichidan

  it('matchClozeAnswer menerima Kanji, Hiragana, dan bentuk konjugasi untuk Pack 1 & Pack 2', () => {
    expect(matchClozeAnswer('取り組んで', torikumu)).toBe(true);
    expect(matchClozeAnswer('やり切る', yarikiru)).toBe(true);
    expect(matchClozeAnswer('やりきりました', yarikiru)).toBe(true);
    expect(matchClozeAnswer('やり切った', yarikiru)).toBe(true);
    expect(matchClozeAnswer('導入して', dounyuu)).toBe(true);
    expect(matchClozeAnswer('どうにゅうします', dounyuu)).toBe(true);
    expect(matchClozeAnswer('伸ばします', nobasu)).toBe(true);
    expect(matchClozeAnswer('延びた', nobiru)).toBe(true);
    expect(matchClozeAnswer('食べる', yarikiru)).toBe(false);
  });

  it('detectVerbInSentence mendeteksi kata Pack 2 terkonjugasi di kalimat buatan user', () => {
    expect(
      detectVerbInSentence('今月の目標を最後までやり切りました。', yarikiru)
    ).toBe(true);
    expect(
      detectVerbInSentence('新しいAIツールをチームに導入している。', dounyuu)
    ).toBe(true);
    expect(
      detectVerbInSentence('会議が予定より15分延びてしまった。', nobiru)
    ).toBe(true);
  });
});

describe('4. Audit Transisi 4 Tier, Mode Energi Adaptif & Review Cap', () => {
  const baseVerb = createInitialVerbs()[80]; // Pack 2 first verb (言い切る)

  it('Tier 0 -> 1 -> 2 -> jeda >= 7 hari -> Tier 3 berjalan ketat dan akurat', () => {
    const t1 = evaluateTier0To1(baseVerb, true, TODAY).verb;
    expect(t1.tier).toBe(1);

    const t2 = evaluateTier1To2(t1, true, addDaysISO(TODAY, 1)).verb;
    expect(t2.tier).toBe(2);

    const fullCheck = {
      particle_ok: true,
      conjugation_register_ok: true,
      collocation_ok: true,
    };
    const day4 = addDaysISO(TODAY, 4);
    const gate7 = evaluateTier2To3(
      t2,
      '根拠なしに絶対大丈夫と言い切るのは危険だ。',
      fullCheck,
      true,
      day4
    );
    expect(gate7.verb.tier).toBe(2);
    expect(gate7.verb.interval_days).toBe(7);

    const day11 = addDaysISO(day4, 7);
    const tier3 = evaluateTier2To3(
      gate7.verb,
      '彼女は自信を持って必ず間に合うと言い切った。',
      fullCheck,
      true,
      day11
    );
    expect(tier3.verb.tier).toBe(3);
    expect(tier3.promotedToTier).toBe(3);

    const maint = evaluateTier3Review(tier3.verb, true, addDaysISO(day11, 14));
    expect(maint.verb.tier).toBe(3);
    expect(maint.verb.interval_days).toBeGreaterThan(14);
  });

  it('Mode Low/Normal/Peak & Review Cap (40–50) membatasi tumpukan review secara bertahap', () => {
    expect(getDailyTargets('low', 45)).toEqual({ newTarget: 5, reviewTarget: 15 });
    expect(getDailyTargets('normal', 45)).toEqual({ newTarget: 12, reviewTarget: 35 });
    expect(getDailyTargets('peak', 45)).toEqual({ newTarget: 25, reviewTarget: 45 });

    expect(
      evaluateBaselinePassed(
        {
          date: TODAY,
          selected_mode: 'low',
          new_done: 5,
          review_done: 15,
          due_at_start: 30,
          baseline_passed: false,
        },
        75
      )
    ).toBe(true);

    const overdue = createInitialVerbs().map((v, idx) =>
      idx < 70
        ? {
            ...v,
            tier: 1 as const,
            interval_days: 1,
            next_review_at: addDaysISO(TODAY, -3),
          }
        : v
    );

    const { verbs: capped, shiftNotice } = applyReviewCapAndShift(
      overdue,
      DEFAULT_REVIEW_CAP,
      TODAY
    );
    expect(capped.filter((v) => isDueForReview(v, TODAY))).toHaveLength(45);
    expect(shiftNotice!.shifted_count).toBe(25);
  });

  it('Dashboard metrics menghitung packBreakdown (Pack 1–4) dan 3 metrik inti dengan akurat', () => {
    const demo = createDemoProgressState(TODAY);
    const metrics = calculateDashboardMetrics(demo, TODAY);

    expect(metrics.totalVerbs).toBe(360);
    expect(metrics.packBreakdown).toHaveLength(4);
    expect(metrics.packBreakdown[0].total).toBe(80);
    expect(metrics.packBreakdown[1].total).toBe(100);
    expect(metrics.packBreakdown[2].total).toBe(100);
    expect(metrics.packBreakdown[3].total).toBe(80);
    expect(metrics.packBreakdown.every((p) => p.available)).toBe(true);
    expect(metrics.readyBankVerbs).toHaveLength(10); // 8 Pack 1 + 2 Pack 2

    const exported = exportStateJSON(demo);
    const roundtrip = importStateJSON(exported, TODAY);
    expect(roundtrip.ok).toBe(true);

    const fresh = createFreshState();
    expect(fresh.verbs).toHaveLength(360);
    expect(fresh.settings.active_packs).toEqual([1]);
  });
});

describe('5. Audit Perbaikan Bug & Optimasi Performa', () => {
  const verbs = createInitialVerbs();
  const torikumu = verbs.find((v) => v.word === '取り組む')!;
  const kirikaeru = verbs.find((v) => v.word === '切り替える')!;
  const yarikiru = verbs.find((v) => v.word === 'やり切る')!;
  const dounyuu = verbs.find((v) => v.word === '導入する')!;
  const nobasu = verbs.find((v) => v.word === '伸ばす')!;

  it('Bug #4: matchClozeAnswer mendukung negatif lampau (〜なかった), progresif negatif, dan bentuk Suru + を', () => {
    expect(matchClozeAnswer('取り組まなかった', torikumu)).toBe(true);
    expect(matchClozeAnswer('とりくまなかった', torikumu)).toBe(true);
    expect(matchClozeAnswer('取り組んでいない', torikumu)).toBe(true);
    expect(matchClozeAnswer('取り組んでいなかった', torikumu)).toBe(true);
    expect(matchClozeAnswer('切り替えなかった', kirikaeru)).toBe(true);
    expect(matchClozeAnswer('やり切らなかった', yarikiru)).toBe(true);
    expect(matchClozeAnswer('伸ばさなかった', nobasu)).toBe(true);
    expect(matchClozeAnswer('導入しなかった', dounyuu)).toBe(true);
    expect(matchClozeAnswer('導入をする', dounyuu)).toBe(true);
    expect(matchClozeAnswer('導入をしました', dounyuu)).toBe(true);
    expect(matchClozeAnswer('導入をしなかった', dounyuu)).toBe(true);
  });

  it('Bug #2: single-practice dari Bank pada kartu jatuh tempo tetap menyinkronkan review_done & status Lulus Harian', () => {
    const base = createFreshState();
    // Set 1 due review card + 5 new already done today
    const dueVerb = {
      ...base.verbs[0],
      tier: 1 as const,
      interval_days: 1,
      next_review_at: TODAY,
    };
    const futureVerb = {
      ...base.verbs[1],
      tier: 1 as const,
      interval_days: 3,
      next_review_at: addDaysISO(TODAY, 3),
    };
    const stateBefore = {
      ...base,
      verbs: base.verbs.map((v) =>
        v.id === dueVerb.id ? dueVerb : v.id === futureVerb.id ? futureVerb : v
      ),
      daily_logs: {
        [TODAY]: {
          date: TODAY,
          selected_mode: 'low' as const,
          new_done: 5,
          review_done: 0,
          due_at_start: 1,
          baseline_passed: false,
        },
      },
    };

    // Extra practice on a non-due future card must NOT inflate review_done
    const futureRes = evaluateTier1To2(futureVerb, true, TODAY);
    const afterFuture = recordCardResultInState(
      stateBefore,
      { verbId: futureVerb.id, kind: 'review' },
      futureRes,
      true,
      TODAY
    );
    expect(afterFuture.daily_logs[TODAY].review_done).toBe(0);
    expect(afterFuture.daily_logs[TODAY].baseline_passed).toBe(false);

    // Practicing the actually DUE card from Bank MUST increment review_done and pass daily baseline
    const dueRes = evaluateTier1To2(dueVerb, true, TODAY);
    const afterDue = recordCardResultInState(
      afterFuture,
      { verbId: dueVerb.id, kind: 'review' },
      dueRes,
      true,
      TODAY
    );
    expect(afterDue.daily_logs[TODAY].review_done).toBe(1);
    expect(afterDue.daily_logs[TODAY].baseline_passed).toBe(true);
  });

  it('Bug #1: syncStateForDay (Midnight Rollover) menerapkan Review Cap di hari baru & membersihkan notice kemarin', () => {
    const tomorrow = addDaysISO(TODAY, 1);
    const base = createFreshState();
    const stateWithTomorrowBacklog = {
      ...base,
      verbs: base.verbs.map((v, idx) =>
        idx < 60
          ? { ...v, tier: 1 as const, interval_days: 1, next_review_at: tomorrow }
          : v
      ),
      last_shift_notice: {
        date: TODAY,
        shifted_count: 5,
        cap_used: 45,
        days_spread: 1,
      },
    };

    const synced = syncStateForDay(stateWithTomorrowBacklog, tomorrow);
    expect(synced.verbs.filter((v) => isDueForReview(v, tomorrow))).toHaveLength(45);
    expect(synced.last_shift_notice?.date).toBe(tomorrow);
    expect(synced.last_shift_notice?.shifted_count).toBe(15);

    // When next day has no overflow, yesterday's stale notice is cleared
    const cleanState = {
      ...base,
      last_shift_notice: {
        date: TODAY,
        shifted_count: 5,
        cap_used: 45,
        days_spread: 1,
      },
    };
    const syncedClean = syncStateForDay(cleanState, tomorrow);
    expect(syncedClean.last_shift_notice).toBeNull();
  });

  it('Performa #2: penyimpanan localStorage kompak (v3) memangkas payload >90% dengan roundtrip 100% utuh', () => {
    const byteLen = (str: string) => new TextEncoder().encode(str).length;
    const fresh = createFreshState();
    const compactFresh = serializeCompactState(fresh);
    expect(byteLen(compactFresh)).toBeLessThan(1000);

    const demo = createDemoProgressState(TODAY);
    // Add a custom verb to verify custom verb persistence too
    const customVerb = {
      ...fresh.verbs[0],
      id: 'custom-999',
      word: '心がける',
      reading: 'こころがける',
      meaning: 'selalu membiasakan',
      is_custom: true,
    };
    const demoWithCustom = {
      ...demo,
      verbs: [customVerb, ...demo.verbs],
    };

    const compactDemo = serializeCompactState(demoWithCustom);
    const fullDemo = JSON.stringify(demoWithCustom);
    const compactBytes = byteLen(compactDemo);
    const fullBytes = byteLen(fullDemo);
    expect(compactBytes).toBeLessThan(15_000);
    expect(compactBytes / fullBytes).toBeLessThan(0.1);

    // Roundtrip hydration preserves all 361 verbs (1 custom + 360 seed), Tier 3 sentences, and daily logs
    const { state: hydrated } = hydrateFromCompactState(
      JSON.parse(compactDemo),
      TODAY
    );
    expect(hydrated.verbs).toHaveLength(361);
    expect(hydrated.verbs[0].id).toBe('custom-999');
    expect(hydrated.verbs.filter((v) => v.tier === 3)).toHaveLength(10);
    expect(Object.keys(hydrated.daily_logs)).toHaveLength(
      Object.keys(demo.daily_logs).length
    );

    // importStateJSON accepts BOTH compact v3 and full backup JSON
    const impCompact = importStateJSON(compactDemo, TODAY);
    expect(impCompact.ok).toBe(true);
    if (impCompact.ok) {
      expect(impCompact.state.verbs).toHaveLength(361);
      expect(impCompact.state.verbs.filter((v) => v.tier === 3)).toHaveLength(10);
    }
  });

  it('Performa #1: Bank Kata Kerja dibatasi tepat 10 kosakata per halaman (36 halaman untuk 360 kata)', () => {
    expect(BANK_PAGE_SIZE).toBe(10);
    expect(Math.ceil(createInitialVerbs().length / BANK_PAGE_SIZE)).toBe(36);
  });
});

describe('6. Audit Ketahanan SRS & 3 Perbaikan Edge-Case', () => {
  const fullCheck = {
    particle_ok: true,
    conjugation_register_ok: true,
    collocation_ok: true,
  };

  it('SRS Fix #1: latihan dini Tier 2 dari Bank sebelum 7 hari nyata tidak meloncati gerbang Tier 3 & tidak mereset hitungan mundur', () => {
    const base = createInitialVerbs()[0];
    const t1 = evaluateTier0To1(base, true, TODAY).verb;
    const d1 = addDaysISO(TODAY, 1);
    const t2 = evaluateTier1To2(t1, true, d1).verb;

    // Day 4: first active sentence -> enters 7-day gate (due Day 11)
    const d4 = addDaysISO(d1, 3);
    const gateEntry = evaluateTier2To3(t2, '毎日課題に取り組んでいます。', fullCheck, true, d4).verb;
    expect(gateEntry.tier).toBe(2);
    expect(gateEntry.interval_days).toBe(7);
    expect(gateEntry.next_review_at).toBe(addDaysISO(d4, 7));

    // Early practice same day (0 days elapsed) & Day 6 (2 days elapsed) -> MUST stay Tier 2 & keep schedule!
    const earlySameDay = evaluateTier2To3(gateEntry, '同日に追加練習しました。', fullCheck, true, d4);
    expect(earlySameDay.verb.tier).toBe(2);
    expect(earlySameDay.promotedToTier).toBeUndefined();
    expect(earlySameDay.verb.user_sentences).toHaveLength(2);
    expect(earlySameDay.verb.next_review_at).toBe(addDaysISO(d4, 7));
    expect(earlySameDay.verb.last_reviewed_at).toBe(d4);

    const d6 = addDaysISO(d4, 2);
    const gateAtD6 = getTier3GateStatus(earlySameDay.verb, d6);
    expect(gateAtD6.inSevenDayGate).toBe(true);
    expect(gateAtD6.readyForTier3).toBe(false);
    expect(gateAtD6.daysRemaining).toBe(5);

    const earlyD6 = evaluateTier2To3(earlySameDay.verb, '二日後にも練習した。', fullCheck, true, d6);
    expect(earlyD6.verb.tier).toBe(2);
    expect(earlyD6.verb.user_sentences).toHaveLength(3);
    expect(earlyD6.verb.next_review_at).toBe(addDaysISO(d4, 7)); // countdown untouched!

    // Day 11 (exact 7 real days elapsed) -> officially promotes to Tier 3!
    const d11 = addDaysISO(d4, 7);
    const gateAtD11 = getTier3GateStatus(earlyD6.verb, d11);
    expect(gateAtD11.readyForTier3).toBe(true);
    expect(gateAtD11.elapsedDays).toBe(7);

    const promoted = evaluateTier2To3(earlyD6.verb, '一週間後も自然に取り組める。', fullCheck, true, d11);
    expect(promoted.verb.tier).toBe(3);
    expect(promoted.promotedToTier).toBe(3);
    expect(promoted.verb.interval_days).toBe(14);
    expect(promoted.verb.next_review_at).toBe(addDaysISO(d11, 14));
  });

  it('SRS Fix #2: latihan ulang dini Tier 3 sebelum jatuh tempo tidak menggandakan interval secara artifisial', () => {
    const t3Verb = {
      ...createInitialVerbs()[0],
      tier: 3 as const,
      interval_days: 14,
      last_reviewed_at: TODAY,
      next_review_at: addDaysISO(TODAY, 14),
      active_sentence_verified: true,
    };

    // Early practice on same day & +5 days -> keeps interval_days=14 and next_review_at untouched
    const early1 = evaluateTier3Review(t3Verb, true, TODAY, {
      sentence: '自主練習で取り組んでいます。',
      checklist: fullCheck,
      autoMatched: true,
    });
    expect(early1.verb.tier).toBe(3);
    expect(early1.verb.interval_days).toBe(14);
    expect(early1.verb.next_review_at).toBe(addDaysISO(TODAY, 14));
    expect(early1.verb.user_sentences).toHaveLength(1);

    const early2 = evaluateTier3Review(early1.verb, true, addDaysISO(TODAY, 5));
    expect(early2.verb.interval_days).toBe(14);
    expect(early2.verb.next_review_at).toBe(addDaysISO(TODAY, 14));

    // Once actually due (+14d) -> doubles cleanly 14 -> 28 -> 56 -> 90 (capped)
    let v = early2.verb;
    const expectedIntervals = [28, 56, 90, 90];
    for (const expectedIv of expectedIntervals) {
      const dueDate = v.next_review_at!;
      v = evaluateTier3Review(v, true, dueDate).verb;
      expect(v.interval_days).toBe(expectedIv);
      expect(v.next_review_at).toBe(addDaysISO(dueDate, expectedIv));
    }

    // Demotion on forgotten -> drops to Tier 2 (+3d) & clears active_sentence_verified
    const demoted = evaluateTier3Review(v, false, v.next_review_at!).verb;
    expect(demoted.tier).toBe(2);
    expect(demoted.interval_days).toBe(3);
    expect(demoted.active_sentence_verified).toBe(false);
  });

  it('SRS Fix #3: gagal Tier 1 -> 2 mempertahankan next_review_at hari ini agar tidak hilang bila keluar sesi', () => {
    const t1Verb = {
      ...createInitialVerbs()[0],
      tier: 1 as const,
      interval_days: 1,
      next_review_at: TODAY,
      last_reviewed_at: addDaysISO(TODAY, -1),
    };

    const failed = evaluateTier1To2(t1Verb, false, TODAY);
    expect(failed.requeueInSession).toBe(true);
    expect(failed.verb.tier).toBe(1);
    expect(failed.verb.next_review_at).toBe(TODAY);
    expect(isDueForReview(failed.verb, TODAY)).toBe(true);
    // Also remains due tomorrow if the user skips the rest of today
    expect(isDueForReview(failed.verb, addDaysISO(TODAY, 1))).toBe(true);
  });

  it('Simulasi SRS 30 hari + libur 7 hari menjaga Review Cap (<= 45/hari) & meluluskan seluruh 23 hari aktif', () => {
    let state = createFreshState();
    state.settings.active_packs = [1, 2];
    state.settings.selected_mode = 'normal';

    let maxDueAfterCap = 0;
    let passedDays = 0;

    for (let day = 0; day < 30; day++) {
      const iso = addDaysISO(TODAY, day);
      if (day >= 14 && day <= 20) continue; // 7-day vacation

      state = syncStateForDay(state, iso);
      const dueCount = state.verbs.filter((v) => isDueForReview(v, iso)).length;
      if (dueCount > maxDueAfterCap) maxDueAfterCap = dueCount;

      const log = {
        date: iso,
        selected_mode: state.settings.selected_mode,
        new_done: state.daily_logs[iso]?.new_done ?? 0,
        review_done: state.daily_logs[iso]?.review_done ?? 0,
        due_at_start: state.daily_logs[iso]?.due_at_start ?? dueCount,
        baseline_passed: state.daily_logs[iso]?.baseline_passed ?? false,
      };
      const { queue } = buildTodayQueue(
        state.verbs,
        state.settings.selected_mode,
        state.settings.review_cap,
        iso,
        log,
        state.settings.active_packs
      );

      for (const card of queue) {
        const verb = state.verbs.find((v) => v.id === card.verbId)!;
        const res =
          verb.tier === 0
            ? evaluateTier0To1(verb, true, iso)
            : verb.tier === 1
              ? evaluateTier1To2(verb, true, iso)
              : verb.tier === 2
                ? evaluateTier2To3(verb, `${verb.word}を使います。`, fullCheck, true, iso)
                : evaluateTier3Review(verb, true, iso);
        state = recordCardResultInState(state, card, res, false, iso);
      }

      if (state.daily_logs[iso]?.baseline_passed) passedDays += 1;
    }

    expect(maxDueAfterCap).toBeLessThanOrEqual(state.settings.review_cap);
    expect(passedDays).toBe(23);
    expect(state.verbs.filter((v) => v.tier === 3).length).toBeGreaterThanOrEqual(150);
  });
});

describe('7. Audit Anti-Korupsian Backup, Checksum, Sanitasi & Rollback', () => {
  it('exportStateJSON menghasilkan amplop BackupEnvelope v3-verified dengan checksum deterministik & roundtrip utuh', () => {
    const demo = createDemoProgressState(TODAY);
    const raw = exportStateJSON(demo);
    const parsed = JSON.parse(raw);

    expect(parsed.app).toBe(BACKUP_APP_ID);
    expect(parsed.schema_version).toBe(3);
    expect(typeof parsed.exported_at).toBe('string');
    expect(parsed.checksum).toMatch(/^[0-9a-f]{16}$/);
    expect(parsed.checksum).toBe(computeIntegrityChecksum(JSON.stringify(parsed.data)));
    expect(parsed.stats.tier3).toBe(10);

    const inspected = inspectBackupJSON(raw, TODAY);
    expect(inspected.ok).toBe(true);
    if (inspected.ok) {
      expect(inspected.format).toBe('v3-verified');
      expect(inspected.checksumVerified).toBe(true);
      expect(inspected.stats.tier3).toBe(10);
      expect(inspected.state.verbs).toHaveLength(360);
    }
  });

  it('menolak file backup yang terpotong, rusak, dimodifikasi (checksum mismatch), atau berasal dari aplikasi lain', () => {
    const demo = createDemoProgressState(TODAY);
    const raw = exportStateJSON(demo);

    // 1. Tamper 1 byte inside data payload -> checksum mismatch MUST reject
    const tamperedObj = JSON.parse(raw);
    tamperedObj.data.settings.review_cap = 49;
    const tamperedRes = inspectBackupJSON(JSON.stringify(tamperedObj), TODAY);
    expect(tamperedRes.ok).toBe(false);
    if (!tamperedRes.ok) {
      expect(tamperedRes.error.toLowerCase()).toContain('checksum');
    }

    // 2. Truncated / corrupted JSON
    const truncated = inspectBackupJSON(raw.slice(0, Math.floor(raw.length / 2)), TODAY);
    expect(truncated.ok).toBe(false);

    // 3. Empty string & invalid JSON
    expect(inspectBackupJSON('', TODAY).ok).toBe(false);
    expect(inspectBackupJSON('{bad json', TODAY).ok).toBe(false);

    // 4. Foreign app envelope
    const foreign = inspectBackupJSON(
      JSON.stringify({
        app: 'random-other-app',
        schema_version: 3,
        checksum: '0000000000000000',
        data: {},
      }),
      TODAY
    );
    expect(foreign.ok).toBe(false);

    // 5. Missing verbs / non-object JSON
    expect(inspectBackupJSON('[]', TODAY).ok).toBe(false);
    expect(inspectBackupJSON(JSON.stringify({ version: 2, verbs: [] }), TODAY).ok).toBe(false);
  });

  it('sanitasi ketat menolak tier ilegal (0–3) dan memulihkan tanggal rusak (YYYY-MM-DD), interval negatif, serta ID duplikat tanpa crash', () => {
    const verbs = createInitialVerbs().slice(0, 80);

    // 1. Out-of-range tier (99) MUST be hard-rejected as corrupted data
    const illegalTierRes = inspectBackupJSON(
      JSON.stringify({
        version: 2,
        verbs: [{ ...verbs[0], tier: 99 }, ...verbs.slice(1)],
      }),
      TODAY
    );
    expect(illegalTierRes.ok).toBe(false);
    if (!illegalTierRes.ok) {
      expect(illegalTierRes.error.toLowerCase()).toContain('tier');
    }

    // 2. Recoverable legacy glitches (bad dates, negative interval, duplicate IDs, bad daily_logs/settings) are sanitized cleanly
    const recoverableLegacy = {
      version: 2,
      verbs: [
        {
          ...verbs[0],
          tier: 1,
          interval_days: -50,
          next_review_at: '2026-99-99',
          last_reviewed_at: 'not-a-date',
          user_sentences: [
            { id: 's1', sentence: '   ', created_at: 'bad' }, // empty -> dropped
            {
              id: 's2',
              sentence: '新しい課題に取り組む。',
              created_at: '2026-02-31', // invalid calendar date -> sanitized to TODAY
              checklist: { particle_ok: true },
            },
          ],
        },
        {
          ...verbs[0], // duplicate ID v-01 with higher progress -> deduplicated cleanly
          tier: 2,
          interval_days: 3,
          next_review_at: '2026-99-99',
          last_reviewed_at: 'not-a-date',
          user_sentences: [
            { id: 's1', sentence: '   ', created_at: 'bad' },
            {
              id: 's2',
              sentence: '新しい課題に取り組む。',
              created_at: '2026-02-31',
              checklist: { particle_ok: true },
            },
          ],
        },
        ...verbs.slice(1),
      ],
      daily_logs: {
        'bad-date': { date: 'bad-date', new_done: 5 }, // invalid date key -> dropped
        [TODAY]: {
          date: TODAY,
          selected_mode: 'super-invalid-mode',
          new_done: -4,
          review_done: 12,
          due_at_start: 10,
          baseline_passed: true,
        },
      },
      settings: {
        selected_mode: 'invalid-mode',
        review_cap: 500, // clamped to 50
        active_packs: [99], // normalized back to [1]
      },
    };

    const res = inspectBackupJSON(JSON.stringify(recoverableLegacy), TODAY);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.state.verbs).toHaveLength(360);
      const v01 = res.state.verbs.find((v) => v.id === 'v-01')!;
      expect(v01.tier).toBe(2);
      expect(v01.next_review_at).toBe(TODAY);
      expect(v01.last_reviewed_at).toBeNull();
      expect(v01.user_sentences).toHaveLength(1);
      expect(v01.user_sentences[0].created_at).toBe(TODAY);

      expect(res.state.daily_logs['bad-date']).toBeUndefined();
      expect(res.state.daily_logs[TODAY].selected_mode).toBe('low');
      expect(res.state.daily_logs[TODAY].new_done).toBe(0);

      expect(res.state.settings.selected_mode).toBe('low');
      expect(res.state.settings.review_cap).toBe(50);
      expect(res.state.settings.active_packs).toEqual([1]);
      expect(res.warnings.length).toBeGreaterThan(0);
    }
  });

  it('slot Rollback otomatis (pre-import & pre-reset) memulihkan state sebelumnya secara utuh 100% dan menolak slot rusak', () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as Record<string, unknown>).window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => store.set(k, String(v)),
          removeItem: (k: string) => store.delete(k),
          clear: () => store.clear(),
        },
      },
    });

    try {
      clearRollbackSnapshot();
      expect(getRollbackMeta()).toBeNull();

      const original = createDemoProgressState(TODAY);
      const saved = saveRollbackSnapshot(original, 'import');
      expect(saved).toBe(true);
      expect(store.has(ROLLBACK_STORAGE_KEY)).toBe(true);

      const meta = getRollbackMeta();
      expect(meta).not.toBeNull();
      expect(meta!.reason).toBe('import');
      expect(meta!.stats.tier3).toBe(10);

      const restored = restoreRollbackSnapshot(TODAY);
      expect(restored).not.toBeNull();
      if (restored) {
        expect(restored.verbs).toHaveLength(360);
        expect(restored.verbs.filter((v) => v.tier === 3)).toHaveLength(10);
      }

      // Corrupting the rollback slot checksum must fail safely
      const rawSlot = JSON.parse(store.get(ROLLBACK_STORAGE_KEY)!);
      rawSlot.checksum = 'deadbeef00000000';
      store.set(ROLLBACK_STORAGE_KEY, JSON.stringify(rawSlot));
      expect(getRollbackMeta()).toBeNull();
      expect(restoreRollbackSnapshot(TODAY)).toBeNull();
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        Object.defineProperty(globalThis, 'window', {
          configurable: true,
          value: prevWindow,
        });
      }
    }
  });

  it('deteksi konjugasi mendukung negatif kondisional (〜なければ / 〜なくて) dan kata kerja homofon Pack 4', () => {
    const verbs = createInitialVerbs();
    const okotaru = verbs.find((v) => v.word === '怠る')!;
    const tsuikyuu1 = verbs.find((v) => v.word === '追求する')!;
    const tsuikyuu2 = verbs.find((v) => v.word === '追及する')!;
    const osameru1 = verbs.find((v) => v.word === '納める')!;
    const sassuru = verbs.find((v) => v.word === '察する')!;

    expect(detectVerbInSentence('日々の小さな復習を怠らなければ、知識は着実に定着する。', okotaru)).toBe(true);
    expect(matchClozeAnswer('怠らなければ', okotaru)).toBe(true);
    expect(matchClozeAnswer('追求しなければ', tsuikyuu1)).toBe(true);
    expect(matchClozeAnswer('追及した', tsuikyuu2)).toBe(true);
    expect(matchClozeAnswer('納めなければ', osameru1)).toBe(true);
    expect(detectVerbInSentence('部長の表情から事情を察した。', sassuru)).toBe(true);
  });
});
