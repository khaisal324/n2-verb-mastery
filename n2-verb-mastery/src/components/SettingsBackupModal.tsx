import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Download,
  History,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type { AppState } from '../types';
import { MAX_REVIEW_CAP, MIN_REVIEW_CAP } from '../lib/srs';
import {
  exportStateJSON,
  getRollbackMeta,
  inspectBackupJSON,
  type InspectBackupResult,
  type RollbackMeta,
} from '../lib/storage';

const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB safety limit

interface SettingsBackupModalProps {
  state: AppState;
  todayISO: string;
  onClose: () => void;
  onUpdateReviewCap: (cap: number) => void;
  onToggleDefaultFurigana: (show: boolean) => void;
  onExportJSON: () => void;
  onApplyImportedState: (nextState: AppState) => void;
  onRestoreRollback: () => boolean;
  onLoadDemo: () => void;
  onSimulateBacklog: () => void;
  onResetAll: () => void;
}

export function SettingsBackupModal({
  state,
  todayISO,
  onClose,
  onUpdateReviewCap,
  onToggleDefaultFurigana,
  onExportJSON,
  onApplyImportedState,
  onRestoreRollback,
  onLoadDemo,
  onSimulateBacklog,
  onResetAll,
}: SettingsBackupModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [pendingPreview, setPendingPreview] = useState<
    Extract<InspectBackupResult, { ok: true }> | null
  >(null);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [rollbackMeta, setRollbackMeta] = useState<RollbackMeta | null>(() =>
    getRollbackMeta()
  );

  const inspectRawBackup = (raw: string) => {
    const inspected = inspectBackupJSON(raw, todayISO);
    if (!inspected.ok) {
      setPendingPreview(null);
      setStatusMsg({
        type: 'err',
        text: inspected.error,
      });
      return;
    }
    setStatusMsg(null);
    setPendingPreview(inspected);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > MAX_IMPORT_BYTES) {
      setPendingPreview(null);
      setStatusMsg({
        type: 'err',
        text: 'Ukuran file melebihi batas 5 MB. Pastikan Anda memilih file backup JSON dari aplikasi ini.',
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      inspectRawBackup(String(reader.result ?? ''));
    };
    reader.onerror = () => {
      setPendingPreview(null);
      setStatusMsg({
        type: 'err',
        text: 'Gagal membaca file dari perangkat. Coba ulangi atau gunakan opsi Tempel JSON.',
      });
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleCopyJSON = async () => {
    try {
      const json = exportStateJSON(state);
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(json);
        setStatusMsg({
          type: 'ok',
          text: 'Backup JSON terverifikasi (dengan checksum) disalin ke clipboard.',
        });
      } else {
        setStatusMsg({
          type: 'err',
          text: 'Clipboard tidak tersedia di browser ini. Gunakan tombol Ekspor File JSON.',
        });
      }
    } catch {
      setStatusMsg({
        type: 'err',
        text: 'Gagal menyalin ke clipboard. Gunakan tombol Ekspor File JSON.',
      });
    }
  };

  const handleConfirmImport = () => {
    if (!pendingPreview) return;
    onApplyImportedState(pendingPreview.state);
    setPendingPreview(null);
    setPasteText('');
    setShowPasteBox(false);
    setRollbackMeta(getRollbackMeta());
    setStatusMsg({
      type: 'ok',
      text: `Backup berhasil dipulihkan (${pendingPreview.stats.studied_verbs} kata dipelajari, ${pendingPreview.stats.tier3} Tier 3, ${pendingPreview.stats.user_sentences} kalimat). Snapshot otomatis sebelum impor tersimpan bila ingin urungkan.`,
    });
  };

  const handleUndoRollback = () => {
    const ok = onRestoreRollback();
    setRollbackMeta(getRollbackMeta());
    if (ok) {
      setStatusMsg({
        type: 'ok',
        text: 'Progres berhasil dikembalikan ke kondisi tepat sebelum impor/reset terakhir.',
      });
    } else {
      setStatusMsg({
        type: 'err',
        text: 'Snapshot cadangan sebelumnya tidak ditemukan.',
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-stone-200 bg-white p-5 sm:p-6 shadow-xl space-y-5 animate-card-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-stone-900">
              Pengaturan &amp; Cadangan Data
            </h3>
            <p className="text-xs text-stone-500">
              Progres tersimpan kompak di browser + proteksi checksum anti-korupsi.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {statusMsg && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs ${
              statusMsg.type === 'ok'
                ? 'border-[#2E7D5B]/30 bg-[#2E7D5B]/10 text-[#1E563F]'
                : 'border-amber-300 bg-amber-50 text-amber-900'
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {/* Review Cap Setting (40-50) */}
        <div className="rounded-2xl border border-stone-200 bg-[#FAFAF7] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#2B4C7E]" />
              <span className="text-sm font-semibold text-stone-900">
                Batas Anti-Penumpukan (Review Cap)
              </span>
            </div>
            <span className="rounded-full bg-[#2B4C7E]/10 px-2.5 py-0.5 text-xs font-bold text-[#2B4C7E]">
              {state.settings.review_cap} kartu/hari
            </span>
          </div>
          <input
            type="range"
            min={MIN_REVIEW_CAP}
            max={MAX_REVIEW_CAP}
            step={1}
            value={state.settings.review_cap}
            onChange={(e) => onUpdateReviewCap(Number(e.target.value))}
            className="w-full accent-[#2B4C7E] cursor-pointer"
          />
          <div className="flex justify-between text-[11px] text-stone-500">
            <span>40 (paling ringan)</span>
            <span>45 (rekomendasi)</span>
            <span>50 (maksimal)</span>
          </div>
          <p className="text-xs text-stone-600">
            Jika Anda melewatkan beberapa hari dan review menumpuk melebihi batas ini, kelebihannya otomatis digeser bertahap ke hari berikutnya.
          </p>
        </div>

        {/* Furigana Default */}
        <label className="flex items-center justify-between rounded-2xl border border-stone-200 bg-white px-4 py-3 cursor-pointer">
          <div>
            <div className="text-sm font-semibold text-stone-900">
              Tampilkan Furigana Secara Default
            </div>
            <div className="text-xs text-stone-500">
              Matikan bila ingin langsung melatih baca Kanji N2 murni.
            </div>
          </div>
          <input
            type="checkbox"
            checked={state.settings.show_furigana_default}
            onChange={(e) => onToggleDefaultFurigana(e.target.checked)}
            className="h-4 w-4 accent-[#2B4C7E]"
          />
        </label>

        {/* Export / Import JSON (Anti-Corruption Verified) */}
        <div className="space-y-3 border-t border-stone-100 pt-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Ekspor &amp; Impor Cadangan Anti-Korupsi (JSON)
            </h4>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#2E7D5B]/10 px-2 py-0.5 text-[10px] font-semibold text-[#236B4E]">
              <ShieldCheck className="h-3 w-3" />
              Checksum Aktif
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onExportJSON();
                setStatusMsg({
                  type: 'ok',
                  text: 'File backup JSON (terverifikasi checksum) berhasil diunduh.',
                });
              }}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-stone-700 hover:border-[#2B4C7E] hover:text-[#2B4C7E] transition cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>Ekspor File JSON</span>
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-stone-700 hover:border-[#2B4C7E] hover:text-[#2B4C7E] transition cursor-pointer"
            >
              <Upload className="h-4 w-4" />
              <span>Impor File JSON</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleCopyJSON}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-[#FAFAF7] px-3 py-2 text-xs font-medium text-stone-700 hover:border-stone-300 transition cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Salin Teks JSON</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPasteBox((v) => !v)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-[#FAFAF7] px-3 py-2 text-xs font-medium text-stone-700 hover:border-stone-300 transition cursor-pointer"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              <span>{showPasteBox ? 'Tutup Kotak Tempel' : 'Tempel Teks JSON'}</span>
            </button>
          </div>

          {showPasteBox && (
            <div className="space-y-2 rounded-2xl border border-stone-200 bg-[#FAFAF7] p-3">
              <textarea
                rows={4}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="Tempel isi teks backup JSON di sini lalu klik Periksa Backup…"
                className="w-full rounded-xl border border-stone-300 bg-white p-2.5 font-mono text-[11px] text-stone-800 focus:border-[#2B4C7E] focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!pasteText.trim()}
                  onClick={() => inspectRawBackup(pasteText)}
                  className="rounded-lg bg-[#2B4C7E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#223D66] disabled:bg-stone-200 disabled:text-stone-400 cursor-pointer"
                >
                  Periksa Integritas Backup
                </button>
              </div>
            </div>
          )}

          {/* 2-Step Safe Import Preview Card */}
          {pendingPreview && (
            <div className="rounded-2xl border border-[#2B4C7E]/35 bg-[#2B4C7E]/[0.04] p-4 space-y-3 animate-card-in">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#236B4E] shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-stone-900">
                      Pratinjau Backup Siap Dipulihkan
                    </div>
                    <div className="text-[11px] text-stone-600">
                      {pendingPreview.checksumVerified
                        ? 'Integritas Checksum Terverifikasi (0 kerusakan)'
                        : 'Format backup kompatibel — lolos validasi field'}
                      {pendingPreview.exportedAt &&
                        ` · Ekspor: ${pendingPreview.exportedAt.slice(0, 10)}`}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="rounded-xl bg-white border border-stone-200/80 p-2">
                  <div className="text-sm font-bold text-stone-900">
                    {pendingPreview.stats.studied_verbs}
                  </div>
                  <div className="text-[10px] text-stone-500">Kata Dipelajari</div>
                </div>
                <div className="rounded-xl bg-white border border-stone-200/80 p-2">
                  <div className="text-sm font-bold text-[#236B4E]">
                    {pendingPreview.stats.tier3}
                  </div>
                  <div className="text-[10px] text-stone-500">Siap Pakai (T3)</div>
                </div>
                <div className="rounded-xl bg-white border border-stone-200/80 p-2">
                  <div className="text-sm font-bold text-stone-900">
                    {pendingPreview.stats.user_sentences}
                  </div>
                  <div className="text-[10px] text-stone-500">Kalimat Anda</div>
                </div>
                <div className="rounded-xl bg-white border border-stone-200/80 p-2">
                  <div className="text-sm font-bold text-stone-900">
                    {pendingPreview.stats.logged_days}
                  </div>
                  <div className="text-[10px] text-stone-500">Hari Riwayat</div>
                </div>
              </div>

              <p className="text-[11px] text-stone-600">
                Rincian: Tier 1 ({pendingPreview.stats.tier1}) · Tier 2 ({pendingPreview.stats.tier2}) · Tier 3 ({pendingPreview.stats.tier3}) · Kata kustom ({pendingPreview.stats.custom_verbs}) · Total katalog setelah gabung: <strong>{pendingPreview.stats.total_verbs}</strong> kata.
              </p>

              {pendingPreview.warnings.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900 space-y-1">
                  {pendingPreview.warnings.map((w, idx) => (
                    <div key={idx} className="flex items-start gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingPreview(null)}
                  className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  className="rounded-xl bg-[#2E7D5B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24664A] cursor-pointer"
                >
                  Pulihkan Backup Ini
                </button>
              </div>
            </div>
          )}

          {/* Auto-Rollback Safety Net */}
          {rollbackMeta && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs">
              <div className="flex items-start gap-2 text-stone-600">
                <History className="h-4 w-4 text-[#2B4C7E] shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold text-stone-800">
                    Snapshot darurat sebelum {rollbackMeta.reason === 'import' ? 'impor' : 'reset'} tersimpan
                  </span>
                  <div className="text-[11px] text-stone-500">
                    {rollbackMeta.stats.studied_verbs} kata dipelajari · {rollbackMeta.stats.user_sentences} kalimat
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleUndoRollback}
                className="shrink-0 rounded-lg border border-[#2B4C7E]/40 bg-white px-3 py-1.5 text-xs font-semibold text-[#2B4C7E] hover:bg-[#2B4C7E]/5 cursor-pointer"
              >
                Urungkan Perubahan
              </button>
            </div>
          )}
        </div>

        {/* Sandbox / Simulation Tools */}
        <div className="space-y-2.5 border-t border-stone-100 pt-4">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
            Alat Uji Coba &amp; Reset
          </h4>
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                onLoadDemo();
                setStatusMsg({
                  type: 'ok',
                  text: 'Data simulasi 14 hari dimuat! Anda bisa langsung mencoba Tier 1→2, Tier 2→3 (termasuk kandidat 7 hari), dan Bank Tier 3.',
                });
              }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#2B4C7E]/30 bg-[#2B4C7E]/5 px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#2B4C7E] hover:bg-[#2B4C7E]/10 transition cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              <span>Muat Data Simulasi Progres 14 Hari</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onSimulateBacklog();
                setStatusMsg({
                  type: 'ok',
                  text: `Simulasi 58 kartu tertunda dijalankan — Review Cap otomatis membatasi hari ini ke ${state.settings.review_cap} kartu dan menggeser sisanya ke besok!`,
                });
              }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-xs sm:text-sm font-medium text-stone-700 hover:bg-stone-50 transition cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4 text-[#2E7D5B]" />
              <span>Uji Anti-Penumpukan (Simulasi 58 Review Tertunda)</span>
            </button>

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-stone-200 px-4 py-2 text-xs font-medium text-stone-500 hover:bg-stone-100 hover:text-stone-800 transition cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Semua Progres ke Hari 1</span>
              </button>
            ) : (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                <span>Yakin reset seluruh progres? (Snapshot darurat otomatis disimpan)</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-medium text-stone-700 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetAll();
                      setConfirmReset(false);
                      setRollbackMeta(getRollbackMeta());
                      setStatusMsg({
                        type: 'ok',
                        text: 'Seluruh progres direset ke Hari 1 bersih. Anda masih bisa menekan Urungkan Perubahan bila perlu.',
                      });
                    }}
                    className="rounded-lg bg-stone-900 px-2.5 py-1 font-semibold text-white cursor-pointer"
                  >
                    Ya, Reset
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default SettingsBackupModal;
