import { useMemo } from 'react';
import {
  ArrowRight,
  Award,
  CalendarDays,
  CheckCircle2,
  Flame,
  Layers,
  MessageSquareQuote,
  Package,
} from 'lucide-react';
import { TIER_META, type AppState, type MasteryTier } from '../types';
import { formatIndoShort } from '../lib/date';
import { calculateDashboardMetrics } from '../lib/srs';
import { AudioButton, RegisterBadge, TierBadge } from './Badges';

interface DashboardViewProps {
  state: AppState;
  todayISO: string;
  onOpenReadyBank: () => void;
  onPracticeVerb: (verbId: string) => void;
}

export function DashboardView({
  state,
  todayISO,
  onOpenReadyBank,
  onPracticeVerb,
}: DashboardViewProps) {
  const metrics = useMemo(
    () => calculateDashboardMetrics(state, todayISO),
    [state, todayISO]
  );
  const total = Math.max(1, metrics.totalVerbs);

  const pct = (n: number) => Math.round((n / total) * 100);

  return (
    <div className="space-y-6 animate-card-in">
      {/* Header */}
      <div className="space-y-1">
        <h2 className="text-xl font-bold text-stone-900">Dasbor Progres Terukur</h2>
        <p className="text-sm text-stone-600">
          Mengukur pertumbuhan nyata: konversi kata kerja ke tingkat aktif (Tier 2 &amp; Tier 3), konsistensi garis dasar, dan bank kalimat siap pakai Anda.
        </p>
      </div>

      {/* ======================================================
          METRIC 1: KONVERSI PENGUASAAN (MASTERY CONVERSION)
         ====================================================== */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-[#2B4C7E]" />
            <h3 className="text-base font-bold text-stone-900">
              1. Konversi Penguasaan Kata Kerja N2
            </h3>
          </div>
          <span className="text-xs font-medium text-stone-500">
            Total Bank: {metrics.totalVerbs} kata kerja
          </span>
        </div>

        {/* Highlight Conversion Stat Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {([3, 2, 1, 0] as MasteryTier[]).map((t) => {
            const meta = TIER_META[t];
            const count = metrics.tierCounts[t];
            return (
              <div
                key={t}
                className={`rounded-2xl border p-4 ${
                  t === 3
                    ? 'border-[#2E7D5B]/30 bg-[#2E7D5B]/[0.06]'
                    : t === 2
                      ? 'border-amber-200 bg-amber-50/50'
                      : 'border-stone-200/80 bg-[#FAFAF7]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className={`text-xs font-semibold ${meta.color}`}>
                    {meta.short} · {meta.label}
                  </span>
                  <span className="text-[11px] text-stone-400">{pct(count)}%</span>
                </div>
                <div className="mt-2 text-3xl font-bold text-stone-900">{count}</div>
                <p className="mt-1 text-[11px] text-stone-500 leading-snug">
                  {t === 2 && metrics.tier2CandidatesCount > 0
                    ? `${metrics.tier2CandidatesCount} sedang dalam jeda uji 7 hari`
                    : meta.desc}
                </p>
              </div>
            );
          })}
        </div>

        {/* Stacked Mastery Conversion Bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-stone-700">
              Konversi Aktif (Tier 2 + Tier 3):{' '}
              <span className="text-[#236B4E]">
                {metrics.activeMasteryCount} kata kerja ({pct(metrics.activeMasteryCount)}%)
              </span>
            </span>
            <span className="text-stone-500">
              Pasif (Tier 1): {metrics.tierCounts[1]} · Belum: {metrics.tierCounts[0]}
            </span>
          </div>
          <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-stone-100">
            <div
              className="bg-[#2E7D5B] transition-all duration-500"
              style={{ width: `${(metrics.tierCounts[3] / total) * 100}%` }}
              title={`Tier 3: ${metrics.tierCounts[3]}`}
            />
            <div
              className="bg-amber-500 transition-all duration-500"
              style={{ width: `${(metrics.tierCounts[2] / total) * 100}%` }}
              title={`Tier 2: ${metrics.tierCounts[2]}`}
            />
            <div
              className="bg-[#2B4C7E] transition-all duration-500"
              style={{ width: `${(metrics.tierCounts[1] / total) * 100}%` }}
              title={`Tier 1: ${metrics.tierCounts[1]}`}
            />
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-stone-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#2E7D5B]" /> Tier 3 (Siap Pakai)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Tier 2 (Panggil Cepat)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#2B4C7E]" /> Tier 1 (Kenal Pasif)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-stone-200" /> Tier 0 (Baru)
            </span>
          </div>
        </div>

        {/* Learning Pack Progress (Roadmap to 360 Verbs) */}
        <div className="space-y-3 border-t border-stone-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Package className="h-3.5 w-3.5 text-[#2B4C7E]" />
              <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                Progres per Learning Pack (Peta Menuju Mastery N2)
              </h4>
            </div>
            <span className="text-[11px] text-stone-500">
              Lengkap: Pack 1–4 (360 kata kerja inti N2)
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {metrics.packBreakdown.map((p) => {
              const pTotal = Math.max(1, p.total);
              const activeCount = p.tier2 + p.tier3;
              return (
                <div
                  key={p.pack}
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    p.available
                      ? 'border-stone-200/80 bg-[#FAFAF7]'
                      : 'border-dashed border-stone-200 bg-stone-50/60 opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold text-stone-800 truncate">
                        {p.title}
                      </span>
                      {p.available ? (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
                            p.isEnabled
                              ? 'bg-[#2B4C7E]/12 text-[#2B4C7E]'
                              : 'bg-stone-200 text-stone-600'
                          }`}
                        >
                          {p.isEnabled ? 'Aktif' : 'Nonaktif'}
                        </span>
                      ) : (
                        <span className="rounded-full bg-stone-200/80 px-2 py-0.5 text-[10px] font-medium text-stone-500 shrink-0">
                          Roadmap
                        </span>
                      )}
                    </div>
                    <span className="text-stone-500 shrink-0">
                      {p.available ? (
                        <>
                          <strong className="text-[#236B4E]">{activeCount}</strong>/{p.total} aktif
                        </>
                      ) : (
                        `+${p.plannedCount} kata`
                      )}
                    </span>
                  </div>

                  {p.available ? (
                    <>
                      <div className="flex h-2 w-full overflow-hidden rounded-full bg-stone-200/80">
                        <div
                          className="bg-[#2E7D5B]"
                          style={{ width: `${(p.tier3 / pTotal) * 100}%` }}
                        />
                        <div
                          className="bg-amber-500"
                          style={{ width: `${(p.tier2 / pTotal) * 100}%` }}
                        />
                        <div
                          className="bg-[#2B4C7E]"
                          style={{ width: `${(p.tier1 / pTotal) * 100}%` }}
                        />
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-stone-500">
                        <span>T3: {p.tier3}</span>
                        <span>T2: {p.tier2}</span>
                        <span>T1: {p.tier1}</span>
                        <span>Baru: {p.tier0}</span>
                      </div>
                    </>
                  ) : (
                    <p className="text-[11px] text-stone-500">{p.subtitle}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Category Breakdown */}
        <div className="space-y-3 border-t border-stone-100 pt-4">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
            Peta Kesiapan per 5 Kelompok Kata Kerja N2
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {metrics.categoryBreakdown.map((cat) => {
              const catTotal = Math.max(1, cat.total);
              const activeCount = cat.tier2 + cat.tier3;
              return (
                <div
                  key={cat.category}
                  className="rounded-xl border border-stone-200/70 bg-[#FAFAF7] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-stone-800">{cat.category}</span>
                    <span className="text-stone-500 shrink-0">
                      <strong className="text-[#236B4E]">{activeCount}</strong>/{cat.total} aktif
                    </span>
                  </div>
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-stone-200/80">
                    <div
                      className="bg-[#2E7D5B]"
                      style={{ width: `${(cat.tier3 / catTotal) * 100}%` }}
                    />
                    <div
                      className="bg-amber-500"
                      style={{ width: `${(cat.tier2 / catTotal) * 100}%` }}
                    />
                    <div
                      className="bg-[#2B4C7E]"
                      style={{ width: `${(cat.tier1 / catTotal) * 100}%` }}
                    />
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-stone-500">
                    <span>T3: {cat.tier3}</span>
                    <span>T2: {cat.tier2}</span>
                    <span>T1: {cat.tier1}</span>
                    <span>Baru: {cat.tier0}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ======================================================
          METRIC 2: KONSISTENSI GARIS DASAR (BASELINE CONSISTENCY)
         ====================================================== */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-[#2E7D5B]" />
            <h3 className="text-base font-bold text-stone-900">
              2. Konsistensi Garis Dasar (Baseline Consistency)
            </h3>
          </div>
          <span className="text-xs text-stone-500">
            Minimal Mode Low sudah dihitung lulus 100%
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-2xl border border-stone-200/80 bg-[#FAFAF7] p-4">
            <div className="text-xs text-stone-500">Mingguan (7 Hari Terakhir)</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-3xl font-bold text-stone-900">
                {metrics.weeklyConsistencyPct}%
              </span>
              <span className="text-xs font-medium text-[#236B4E]">
                {metrics.weeklyPassedDays} / 7 hari lulus
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200/80 bg-[#FAFAF7] p-4">
            <div className="text-xs text-stone-500">Bulanan (30 Hari Terakhir)</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-3xl font-bold text-stone-900">
                {metrics.monthlyConsistencyPct}%
              </span>
              <span className="text-xs font-medium text-[#2B4C7E]">
                {metrics.monthlyPassedDays} / 30 hari lulus
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-[#2E7D5B]/25 bg-[#2E7D5B]/[0.05] p-4">
            <div className="flex items-center justify-between text-xs text-[#236B4E]">
              <span>Momentum Beruntun</span>
              <Flame className="h-4 w-4" />
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-3xl font-bold text-[#1E563F]">
                {metrics.currentBaselineStreak}
              </span>
              <span className="text-xs text-[#236B4E]">hari lulus berturut-turut</span>
            </div>
          </div>
        </div>

        {/* 30-Day Non-Punitive Calendar Grid */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-stone-700">
              Riwayat 30 Hari Terakhir
            </span>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-500">
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded-sm bg-[#2E7D5B]/40 border border-[#2E7D5B]/50" /> Low (Lulus)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded-sm bg-[#2E7D5B]/75" /> Normal
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded-sm bg-[#1B523B]" /> Peak
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded-sm bg-stone-100 border border-stone-200" /> Istirahat
              </span>
            </div>
          </div>

          <div className="grid grid-cols-6 sm:grid-cols-10 gap-2">
            {metrics.calendar30Days.map((cell) => {
              const isToday = cell.date === todayISO;
              const styleMap = {
                peak: 'bg-[#1B523B] text-white border-[#1B523B]',
                normal: 'bg-[#2E7D5B]/80 text-white border-[#2E7D5B]',
                low: 'bg-[#2E7D5B]/35 text-[#174230] border-[#2E7D5B]/40',
                in_progress: 'bg-amber-50 text-amber-800 border-amber-200',
                rest: 'bg-stone-100/80 text-stone-400 border-stone-200/70',
              };
              return (
                <div
                  key={cell.date}
                  title={`${formatIndoShort(cell.date)}: ${
                    cell.baseline_passed
                      ? `Lulus (${cell.status.toUpperCase()}) · ${cell.new_done} baru, ${cell.review_done} review`
                      : cell.status === 'in_progress'
                        ? `Berjalan · ${cell.new_done} baru, ${cell.review_done} review`
                        : 'Hari istirahat'
                  }`}
                  className={`rounded-xl border p-2 text-center transition ${styleMap[cell.status]} ${
                    isToday ? 'ring-2 ring-[#2B4C7E] ring-offset-1' : ''
                  }`}
                >
                  <div className="text-[10px] font-semibold leading-none">
                    {formatIndoShort(cell.date)}
                  </div>
                  <div className="mt-1.5 flex items-center justify-center">
                    {cell.baseline_passed ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <span className="text-[10px]">
                        {cell.status === 'in_progress'
                          ? `${cell.new_done + cell.review_done}`
                          : '·'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-stone-500">
            Catatan: Hari istirahat ditampilkan netral (tanpa label gagal) agar momentum 6 bulan Anda tetap sehat.
          </p>
        </div>
      </section>

      {/* ======================================================
          METRIC 3: BANK KATA KERJA SIAP PAKAI (TIER 3 PREVIEW)
         ====================================================== */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-[#2E7D5B]" />
            <h3 className="text-base font-bold text-stone-900">
              3. Bank Kata Kerja Siap Pakai (Tier 3)
            </h3>
          </div>
          <button
            type="button"
            onClick={onOpenReadyBank}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#2B4C7E] hover:underline cursor-pointer"
          >
            <span>Buka Bank Lengkap ({metrics.readyBankVerbs.length})</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {metrics.readyBankVerbs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-200 bg-[#FAFAF7] p-6 text-center space-y-2">
            <MessageSquareQuote className="h-7 w-7 text-stone-400 mx-auto" />
            <p className="text-sm font-medium text-stone-700">
              Belum ada kata kerja yang mencapai Tier 3 (Siap Pakai)
            </p>
            <p className="text-xs text-stone-500 max-w-md mx-auto">
              Setiap kata kerja yang lulus latihan kalimat aktif dan bertahan melewati jeda SRS ≥ 7 hari akan otomatis terkumpul di sini beserta kalimat buatan Anda sebagai bukti nyata penguasaan aktif.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {metrics.readyBankVerbs.slice(0, 4).map((v) => (
              <div
                key={v.id}
                className="rounded-2xl border border-[#2E7D5B]/20 bg-[#2E7D5B]/[0.03] p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-baseline gap-2">
                      <span className="font-jp text-lg font-bold text-stone-900">
                        {v.word}
                      </span>
                      <span className="font-jp text-xs text-stone-500">
                        ({v.reading})
                      </span>
                    </div>
                    <p className="text-xs text-stone-600">{v.meaning}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <RegisterBadge register={v.register} />
                    <AudioButton text={v.word} label="Putar" />
                  </div>
                </div>

                {v.user_sentences[0] && (
                  <div className="rounded-xl bg-white border border-stone-200/70 px-3 py-2 text-xs">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-[#236B4E]">
                      Kalimat Anda:
                    </span>
                    <p className="font-jp text-sm text-stone-800 mt-0.5">
                      「{v.user_sentences[0].sentence}」
                    </p>
                  </div>
                )}

                <div className="flex items-center justify-between text-[11px] text-stone-500 pt-1">
                  <TierBadge tier={v.tier} compact />
                  <button
                    type="button"
                    onClick={() => onPracticeVerb(v.id)}
                    className="font-semibold text-[#2B4C7E] hover:underline cursor-pointer"
                  >
                    Latih Ulang →
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default DashboardView;
