import React, { useDeferredValue, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Play,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  LEARNING_PACKS,
  VERB_CATEGORIES,
  type LearningPack,
  type MasteryTier,
  type Register,
  type Transitivity,
  type VerbCategory,
  type VerbGroup,
  type VerbItem,
} from '../types';
import { AudioButton, PackBadge, RegisterBadge, TierBadge } from './Badges';
import { VerbFullDetails } from './VerbFullDetails';

export const BANK_PAGE_SIZE = 10;

function getPaginationRange(
  current: number,
  total: number
): Array<number | 'ellipsis-left' | 'ellipsis-right'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis-left' | 'ellipsis-right'> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);

  if (left > 2) pages.push('ellipsis-left');
  for (let p = left; p <= right; p += 1) {
    pages.push(p);
  }
  if (right < total - 1) pages.push('ellipsis-right');
  pages.push(total);
  return pages;
}

interface BankViewProps {
  verbs: VerbItem[];
  initialSubTab?: 'all' | 'ready';
  onPracticeVerb: (verbId: string) => void;
  onAddCustomVerb: (verb: VerbItem) => void;
}

export function BankView({
  verbs,
  initialSubTab = 'all',
  onPracticeVerb,
  onAddCustomVerb,
}: BankViewProps) {
  const [subTab, setSubTab] = useState<'all' | 'ready'>(initialSubTab);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [packFilter, setPackFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [tierFilter, setTierFilter] = useState<string>('ALL');
  const [registerFilter, setRegisterFilter] = useState<string>('ALL');
  const [pairsOnly, setPairsOnly] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedVerbId, setSelectedVerbId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  const { readyCount, pairedCount, packCounts } = useMemo(() => {
    let ready = 0;
    let paired = 0;
    const byPack: Record<number, number> = {};
    for (const v of verbs) {
      if (v.tier === 3) ready += 1;
      if (v.pair_verb) paired += 1;
      byPack[v.pack] = (byPack[v.pack] ?? 0) + 1;
    }
    return { readyCount: ready, pairedCount: paired, packCounts: byPack };
  }, [verbs]);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return verbs.filter((v) => {
      if (subTab === 'ready' && v.tier !== 3) return false;
      if (packFilter !== 'ALL' && v.pack !== Number(packFilter)) return false;
      if (pairsOnly && !v.pair_verb) return false;
      if (categoryFilter !== 'ALL' && v.category !== categoryFilter) return false;
      if (subTab === 'all' && tierFilter !== 'ALL' && v.tier !== Number(tierFilter)) {
        return false;
      }
      if (registerFilter !== 'ALL' && v.register !== registerFilter) return false;
      if (q) {
        const hay = `${v.word} ${v.reading} ${v.meaning} ${v.particle_pattern} ${v.collocations.join(' ')} ${v.pair_verb?.word ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    verbs,
    subTab,
    deferredSearch,
    packFilter,
    pairsOnly,
    categoryFilter,
    tierFilter,
    registerFilter,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / BANK_PAGE_SIZE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safePage - 1) * BANK_PAGE_SIZE;
  const pageItems = useMemo(
    () => filtered.slice(startIndex, startIndex + BANK_PAGE_SIZE),
    [filtered, startIndex]
  );
  const rangeStart = filtered.length === 0 ? 0 : startIndex + 1;
  const rangeEnd = Math.min(startIndex + BANK_PAGE_SIZE, filtered.length);
  const paginationRange = useMemo(
    () => getPaginationRange(safePage, totalPages),
    [safePage, totalPages]
  );

  const handleGoToPage = (page: number) => {
    const clamped = Math.min(Math.max(1, page), totalPages);
    setCurrentPage(clamped);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const selectedVerb = selectedVerbId
    ? verbs.find((v) => v.id === selectedVerbId) ?? null
    : null;

  const jumpToPair = (pairWord: string) => {
    const found = verbs.find((v) => v.word === pairWord);
    if (found) setSelectedVerbId(found.id);
  };

  return (
    <div className="space-y-5 animate-card-in">
      {/* Header & Sub-tab Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="inline-flex rounded-xl border border-stone-200 bg-white p-1 self-start">
          <button
            type="button"
            onClick={() => {
              setSubTab('all');
              setCurrentPage(1);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
              subTab === 'all'
                ? 'bg-[#2B4C7E] text-white'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            <span>Semua Kata Kerja ({verbs.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('ready');
              setCurrentPage(1);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
              subTab === 'ready'
                ? 'bg-[#2E7D5B] text-white'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Award className="h-4 w-4" />
            <span>Siap Pakai · Tier 3 ({readyCount})</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-stone-900 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-stone-800 transition cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Tambah Kata Kerja N2</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="relative md:col-span-4">
            <Search className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Cari Kanji, furigana, arti, partikel…"
              className="w-full rounded-xl border border-stone-200 bg-[#FAFAF7] pl-10 pr-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#2B4C7E] focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={packFilter}
            onChange={(e) => {
              setPackFilter(e.target.value);
              setCurrentPage(1);
            }}
            aria-label="Filter learning pack"
            className="md:col-span-2 rounded-xl border border-stone-200 bg-[#FAFAF7] px-3 py-2 text-xs sm:text-sm text-stone-700 focus:border-[#2B4C7E] focus:bg-white focus:outline-none"
          >
            <option value="ALL">Semua Pack</option>
            {LEARNING_PACKS.filter((p) => p.available).map((p) => (
              <option key={p.id} value={String(p.id)}>
                Pack {p.id} ({packCounts[p.id] ?? 0})
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setCurrentPage(1);
            }}
            aria-label="Filter kategori"
            className="md:col-span-2 rounded-xl border border-stone-200 bg-[#FAFAF7] px-3 py-2 text-xs sm:text-sm text-stone-700 focus:border-[#2B4C7E] focus:bg-white focus:outline-none"
          >
            <option value="ALL">Semua Kategori</option>
            {VERB_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          {subTab === 'all' && (
            <select
              value={tierFilter}
              onChange={(e) => {
                setTierFilter(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="Filter tingkat penguasaan"
              className="md:col-span-2 rounded-xl border border-stone-200 bg-[#FAFAF7] px-3 py-2 text-xs sm:text-sm text-stone-700 focus:border-[#2B4C7E] focus:bg-white focus:outline-none"
            >
              <option value="ALL">Semua Tier</option>
              <option value="0">Tier 0 (Baru)</option>
              <option value="1">Tier 1 (Pasif)</option>
              <option value="2">Tier 2 (Recall)</option>
              <option value="3">Tier 3 (Siap Pakai)</option>
            </select>
          )}

          <select
            value={registerFilter}
            onChange={(e) => {
              setRegisterFilter(e.target.value);
              setCurrentPage(1);
            }}
            aria-label="Filter register"
            className={`${
              subTab === 'all' ? 'md:col-span-2' : 'md:col-span-4'
            } rounded-xl border border-stone-200 bg-[#FAFAF7] px-3 py-2 text-xs sm:text-sm text-stone-700 focus:border-[#2B4C7E] focus:bg-white focus:outline-none`}
          >
            <option value="ALL">Semua Nuansa</option>
            <option value="Kasual">Kasual</option>
            <option value="Netral">Netral</option>
            <option value="Formal/Tulisan">Formal/Tulisan</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="text-xs text-stone-500">
            {filtered.length === 0 ? (
              <>Menampilkan <strong>0</strong> kata kerja</>
            ) : (
              <>
                Menampilkan <strong>{rangeStart}–{rangeEnd}</strong> dari{' '}
                <strong>{filtered.length}</strong> kata kerja
                {totalPages > 1 && (
                  <span className="text-stone-400">
                    {' '}· Halaman {safePage}/{totalPages}
                  </span>
                )}
                {subTab === 'ready' &&
                  ' berstatus Siap Pakai (Tier 3) beserta kalimat buatan Anda'}
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setPairsOnly((v) => !v);
              setCurrentPage(1);
            }}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
              pairsOnly
                ? 'border-[#2B4C7E] bg-[#2B4C7E] text-white'
                : 'border-stone-200 bg-[#FAFAF7] text-stone-700 hover:border-[#2B4C7E]/40 hover:text-[#2B4C7E]'
            }`}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span>Hanya Pasangan Transitif–Intransitif ({pairedCount})</span>
          </button>
        </div>
      </div>

      {/* Empty State for Ready Bank */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-stone-700">
            {subTab === 'ready'
              ? 'Bank Kata Siap Pakai (Tier 3) masih kosong'
              : 'Tidak ada kata kerja yang cocok dengan filter pencarian'}
          </p>
          <p className="text-xs text-stone-500 max-w-md mx-auto">
            {subTab === 'ready'
              ? 'Selesaikan latihan bertingkat Tier 0 → 1 → 2 → 3 (lolos kalimat aktif & jeda SRS ≥ 7 hari) untuk mengisi bank kata kerja aktif Anda.'
              : 'Coba ubah kata kunci pencarian atau reset filter kategori/tier.'}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pageItems.map((v) => (
              <div
                key={v.id}
                onClick={() => setSelectedVerbId(v.id)}
                className="group rounded-2xl border border-stone-200/90 bg-white p-4 hover:border-[#2B4C7E]/45 hover:shadow-xs transition cursor-pointer flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="font-jp text-xl font-bold text-stone-900 group-hover:text-[#2B4C7E] transition">
                          {v.word}
                        </span>
                        <span className="font-jp text-xs text-stone-500">
                          {v.reading}
                        </span>
                      </div>
                      <p className="text-sm text-stone-700 mt-0.5">{v.meaning}</p>
                    </div>
                    <AudioButton text={v.word} label="Putar" />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <TierBadge
                      tier={v.tier}
                      candidate7Day={v.active_sentence_verified}
                      compact
                    />
                    <PackBadge pack={v.pack} />
                    <RegisterBadge register={v.register} />
                    <span className="rounded-md bg-[#2B4C7E]/8 px-2 py-0.5 font-jp text-[11px] font-medium text-[#2B4C7E]">
                      {v.particle_pattern}
                    </span>
                  </div>

                  {v.pair_verb && (
                    <p className="text-[11px] text-stone-500">
                      Pasangan:{' '}
                      <span className="font-jp font-semibold text-stone-700">
                        {v.pair_verb.word}
                      </span>{' '}
                      ({v.pair_verb.transitivity})
                    </p>
                  )}

                  {/* Highlight User Sentences especially on Tier 3 Ready Bank */}
                  {v.user_sentences.length > 0 && (
                    <div className="rounded-xl border border-[#2E7D5B]/20 bg-[#2E7D5B]/[0.04] px-3 py-2 text-xs">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[#236B4E]">
                        Kalimat Buatan Anda ({v.user_sentences.length}):
                      </span>
                      <p className="font-jp text-stone-800 mt-0.5 line-clamp-2">
                        「{v.user_sentences[0].sentence}」
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-stone-100 pt-2.5 text-[11px] text-stone-500">
                  <span>
                    {v.transitivity} · {v.verb_group}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    {v.next_review_at ? `Review: ${v.next_review_at}` : 'Belum mulai'}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Pagination Controls (10 verbs per page) */}
          {totalPages > 1 && (
            <nav
              aria-label="Navigasi halaman bank kosakata"
              className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-3"
            >
              <span className="text-xs text-stone-500">
                Halaman <strong className="text-stone-800">{safePage}</strong> dari{' '}
                <strong className="text-stone-800">{totalPages}</strong> · Maks.{' '}
                {BANK_PAGE_SIZE} kosakata/halaman
              </span>

              <div className="flex items-center gap-1 flex-wrap justify-center">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => handleGoToPage(safePage - 1)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                    safePage <= 1
                      ? 'border-stone-200 bg-stone-50 text-stone-300 cursor-not-allowed'
                      : 'border-stone-200 bg-white text-stone-700 hover:border-[#2B4C7E] hover:text-[#2B4C7E] cursor-pointer'
                  }`}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Sebelumnya</span>
                </button>

                {paginationRange.map((entry) =>
                  typeof entry === 'string' ? (
                    <span
                      key={entry}
                      className="px-1.5 text-xs text-stone-400 select-none"
                    >
                      …
                    </span>
                  ) : (
                    <button
                      key={entry}
                      type="button"
                      onClick={() => handleGoToPage(entry)}
                      aria-current={entry === safePage ? 'page' : undefined}
                      className={`min-w-[32px] rounded-lg border px-2 py-1.5 text-xs font-semibold transition cursor-pointer ${
                        entry === safePage
                          ? 'border-[#2B4C7E] bg-[#2B4C7E] text-white'
                          : 'border-stone-200 bg-white text-stone-700 hover:border-[#2B4C7E]/50 hover:text-[#2B4C7E]'
                      }`}
                    >
                      {entry}
                    </button>
                  )
                )}

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => handleGoToPage(safePage + 1)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                    safePage >= totalPages
                      ? 'border-stone-200 bg-stone-50 text-stone-300 cursor-not-allowed'
                      : 'border-stone-200 bg-white text-stone-700 hover:border-[#2B4C7E] hover:text-[#2B4C7E] cursor-pointer'
                  }`}
                >
                  <span>Berikutnya</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </nav>
          )}
        </>
      )}

      {/* ======================================================
          DETAIL MODAL FOR SELECTED VERB
         ====================================================== */}
      {selectedVerb && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 backdrop-blur-[1px] p-4"
          onClick={() => setSelectedVerbId(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-stone-200 bg-white p-5 sm:p-6 shadow-xl space-y-5 animate-card-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <TierBadge
                    tier={selectedVerb.tier}
                    candidate7Day={selectedVerb.active_sentence_verified}
                  />
                  <PackBadge pack={selectedVerb.pack} />
                  <RegisterBadge register={selectedVerb.register} />
                  <span className="text-xs text-stone-500">{selectedVerb.category}</span>
                </div>
                <div className="flex items-baseline gap-3">
                  <h3 className="font-jp text-3xl font-bold text-stone-900">
                    {selectedVerb.word}
                  </h3>
                  <span className="font-jp text-base text-stone-500">
                    {selectedVerb.reading}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedVerbId(null)}
                aria-label="Tutup detail"
                className="rounded-full p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <VerbFullDetails verb={selectedVerb} />

            {/* Jump link if pair verb is in our bank */}
            {selectedVerb.pair_verb &&
              verbs.some((x) => x.word === selectedVerb.pair_verb?.word) && (
                <div className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-2.5 text-xs">
                  <span>
                    Bandingkan langsung dengan pasangannya:{' '}
                    <strong className="font-jp">{selectedVerb.pair_verb.word}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => jumpToPair(selectedVerb.pair_verb!.word)}
                    className="font-semibold text-[#2B4C7E] underline cursor-pointer"
                  >
                    Buka Pasangan →
                  </button>
                </div>
              )}

            {/* User Sentences History */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                Arsip Kalimat Buatan Anda ({selectedVerb.user_sentences.length})
              </h4>
              {selectedVerb.user_sentences.length === 0 ? (
                <p className="text-xs text-stone-500 italic">
                  Belum ada kalimat buatan Anda. Akan terisi otomatis saat latihan Tier 2 → 3.
                </p>
              ) : (
                <div className="space-y-2">
                  {selectedVerb.user_sentences.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-xl border border-[#2E7D5B]/20 bg-[#2E7D5B]/[0.04] px-3.5 py-2.5 flex items-center justify-between gap-2"
                    >
                      <p className="font-jp text-sm text-stone-900">「{s.sentence}」</p>
                      <span className="text-[11px] text-stone-400 shrink-0">
                        {s.created_at}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
              <div className="text-xs text-stone-500">
                Interval SRS: <strong>{selectedVerb.interval_days} hari</strong> · Review berikutnya:{' '}
                <strong>{selectedVerb.next_review_at ?? 'Belum dijadwalkan'}</strong>
              </div>
              <button
                type="button"
                onClick={() => {
                  const id = selectedVerb.id;
                  setSelectedVerbId(null);
                  onPracticeVerb(id);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-[#2B4C7E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#223D66] transition cursor-pointer"
              >
                <Play className="h-4 w-4" />
                <span>Latih Kartu Ini Sekarang</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================
          ADD CUSTOM VERB MODAL
         ====================================================== */}
      {showAddModal && (
        <AddVerbModal
          onClose={() => setShowAddModal(false)}
          onSave={(newVerb) => {
            onAddCustomVerb(newVerb);
            setShowAddModal(false);
          }}
        />
      )}
    </div>
  );
}

function AddVerbModal({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (verb: VerbItem) => void;
}) {
  const [word, setWord] = useState('');
  const [reading, setReading] = useState('');
  const [meaning, setMeaning] = useState('');
  const [category, setCategory] = useState<VerbCategory>(VERB_CATEGORIES[0]);
  const [register, setRegister] = useState<Register>('Netral');
  const [verbGroup, setVerbGroup] = useState<VerbGroup>('Godan (五段)');
  const [transitivity, setTransitivity] = useState<Transitivity>('Transitif (他動詞)');
  const [particlePattern, setParticlePattern] = useState('〜を');
  const [collocationsText, setCollocationsText] = useState('');
  const [sentenceJp, setSentenceJp] = useState('');
  const [sentenceId, setSentenceId] = useState('');
  const [usageTip, setUsageTip] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!word.trim() || !reading.trim() || !meaning.trim()) {
      setError('Kata kerja (Kanji/Kana), cara baca, dan arti wajib diisi.');
      return;
    }

    const cleanWord = word.trim();
    const cleanPattern =
      particlePattern.trim().includes(cleanWord) || particlePattern.trim().length > 3
        ? particlePattern.trim()
        : `${particlePattern.trim()}${cleanWord}`;

    const jp =
      sentenceJp.trim() || `${cleanPattern.replace(/^〜/, '新しいことを')}。`;
    const cloze = jp.includes(cleanWord)
      ? jp.replace(cleanWord, '[ _____ ]')
      : `${jp} [ _____ ]`;

    const highlightParticle =
      cleanPattern.match(/[にをがへとで]/)?.[0] ?? 'を';

    const collocations = collocationsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const newVerb: VerbItem = {
      id: `custom-${Date.now()}`,
      pack: 1 as LearningPack,
      word: cleanWord,
      reading: reading.trim(),
      meaning: meaning.trim(),
      register,
      category,
      verb_group: verbGroup,
      transitivity,
      particle_pattern: cleanPattern,
      collocations: collocations.length > 0 ? collocations : [cleanPattern],
      usage_tip:
        usageTip.trim() ||
        'Kata kerja kustom buatan Anda — fokuskan pemakaian partikel alami di kalimat nyata.',
      context_sentence: [
        {
          jp,
          id: sentenceId.trim() || `Contoh pemakaian kata kerja ${cleanWord} (${meaning.trim()}).`,
          cloze_jp: cloze,
          highlight_particle: highlightParticle,
        },
      ],
      next_review_at: null,
      interval_days: 0,
      tier: 0 as MasteryTier,
      user_sentences: [],
      last_reviewed_at: null,
      active_sentence_verified: false,
      is_custom: true,
    };

    onSave(newVerb);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-stone-200 bg-white p-5 sm:p-6 shadow-xl space-y-4 animate-card-in"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-stone-900">
            Tambah Kata Kerja N2 Kustom
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Kata Kerja (Kanji/Kana) *
            </label>
            <input
              type="text"
              value={word}
              onChange={(e) => setWord(e.target.value)}
              placeholder="mis. 心がける"
              className="w-full rounded-xl border border-stone-300 px-3 py-2 font-jp text-sm focus:border-[#2B4C7E] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Cara Baca (Furigana) *
            </label>
            <input
              type="text"
              value={reading}
              onChange={(e) => setReading(e.target.value)}
              placeholder="mis. こころがける"
              className="w-full rounded-xl border border-stone-300 px-3 py-2 font-jp text-sm focus:border-[#2B4C7E] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-700 mb-1">
            Arti Ringkas (Indonesia) *
          </label>
          <input
            type="text"
            value={meaning}
            onChange={(e) => setMeaning(e.target.value)}
            placeholder="mis. selalu berusaha membiasakan / menjaga dalam hati"
            className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-[#2B4C7E] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Kategori Konteks
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as VerbCategory)}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs sm:text-sm focus:border-[#2B4C7E] focus:outline-none"
            >
              {VERB_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Nuansa (Register)
            </label>
            <select
              value={register}
              onChange={(e) => setRegister(e.target.value as Register)}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs sm:text-sm focus:border-[#2B4C7E] focus:outline-none"
            >
              <option value="Kasual">Kasual</option>
              <option value="Netral">Netral</option>
              <option value="Formal/Tulisan">Formal/Tulisan</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Golongan
            </label>
            <select
              value={verbGroup}
              onChange={(e) => setVerbGroup(e.target.value as VerbGroup)}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs focus:border-[#2B4C7E] focus:outline-none"
            >
              <option value="Godan (五段)">Godan (五段)</option>
              <option value="Ichidan (一段)">Ichidan (一段)</option>
              <option value="Suru (する)">Suru (する)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Transitif/Intransitif
            </label>
            <select
              value={transitivity}
              onChange={(e) => setTransitivity(e.target.value as Transitivity)}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs focus:border-[#2B4C7E] focus:outline-none"
            >
              <option value="Transitif (他動詞)">Transitif (他動詞)</option>
              <option value="Intransitif (自動詞)">Intransitif (自動詞)</option>
              <option value="Keduanya">Keduanya</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Pola Partikel
            </label>
            <input
              type="text"
              value={particlePattern}
              onChange={(e) => setParticlePattern(e.target.value)}
              placeholder="mis. 〜を心がける"
              className="w-full rounded-xl border border-stone-300 px-3 py-2 font-jp text-xs focus:border-[#2B4C7E] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-700 mb-1">
            Collocation (pisahkan dengan koma)
          </label>
          <input
            type="text"
            value={collocationsText}
            onChange={(e) => setCollocationsText(e.target.value)}
            placeholder="mis. 健康を心がける, 丁寧な対応を心がける"
            className="w-full rounded-xl border border-stone-300 px-3 py-2 font-jp text-sm focus:border-[#2B4C7E] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Contoh Kalimat Jepang
            </label>
            <input
              type="text"
              value={sentenceJp}
              onChange={(e) => setSentenceJp(e.target.value)}
              placeholder="mis. 毎日早寝早起きを心がける。"
              className="w-full rounded-xl border border-stone-300 px-3 py-2 font-jp text-sm focus:border-[#2B4C7E] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Terjemahan Kalimat
            </label>
            <input
              type="text"
              value={sentenceId}
              onChange={(e) => setSentenceId(e.target.value)}
              placeholder="mis. Saya membiasakan tidur dan bangun cepat."
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-[#2B4C7E] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-700 mb-1">
            Catatan Nuansa / Tips N2 (opsional)
          </label>
          <input
            type="text"
            value={usageTip}
            onChange={(e) => setUsageTip(e.target.value)}
            placeholder="mis. Sering dipakai saat wawancara kerja Jepang."
            className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-[#2B4C7E] focus:outline-none"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            className="rounded-xl bg-[#2B4C7E] px-5 py-2 text-sm font-semibold text-white hover:bg-[#223D66] cursor-pointer"
          >
            Simpan ke Bank Kata Kerja
          </button>
        </div>
      </form>
    </div>
  );
}

export default BankView;
