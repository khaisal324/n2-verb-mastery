export type MasteryTier = 0 | 1 | 2 | 3;

export type LearningPack = 1 | 2 | 3 | 4;

export type Register = 'Kasual' | 'Netral' | 'Formal/Tulisan';

export type VerbGroup = 'Godan (五段)' | 'Ichidan (一段)' | 'Suru (する)';

export type Transitivity = 'Transitif (他動詞)' | 'Intransitif (自動詞)' | 'Keduanya';

export type VerbCategory =
  | 'Kata Kerja Majemuk (複合動詞)'
  | 'Kerja, Proyek & Bisnis'
  | 'Komunikasi, Negosiasi & Relasi'
  | 'Proses, Perubahan & Masalah'
  | 'Pasangan Transitif–Intransitif';

export type EnergyMode = 'low' | 'normal' | 'peak';

export interface ContextSentence {
  jp: string;
  id: string;
  cloze_jp: string;
  highlight_particle: string;
}

export interface PairVerb {
  word: string;
  reading: string;
  transitivity: Transitivity;
  meaning: string;
}

export interface SentenceChecklist {
  particle_ok: boolean;
  conjugation_register_ok: boolean;
  collocation_ok: boolean;
}

export interface UserSentence {
  id: string;
  sentence: string;
  created_at: string;
  checklist: SentenceChecklist;
  auto_matched: boolean;
}

export interface VerbItem {
  id: string;
  pack: LearningPack;
  word: string;
  reading: string;
  meaning: string;
  register: Register;
  context_sentence: ContextSentence[];
  next_review_at: string | null;
  interval_days: number;
  tier: MasteryTier;
  category: VerbCategory;
  verb_group: VerbGroup;
  transitivity: Transitivity;
  pair_verb?: PairVerb;
  particle_pattern: string;
  collocations: string[];
  usage_tip: string;
  user_sentences: UserSentence[];
  last_reviewed_at: string | null;
  active_sentence_verified: boolean;
  is_custom?: boolean;
}

export interface DailyLog {
  date: string;
  selected_mode: EnergyMode;
  new_done: number;
  review_done: number;
  due_at_start: number;
  baseline_passed: boolean;
}

export interface AppSettings {
  selected_mode: EnergyMode;
  review_cap: number; // 40..50 (default 45)
  show_furigana_default: boolean;
  active_packs: LearningPack[];
}

export interface ShiftNotice {
  date: string;
  shifted_count: number;
  cap_used: number;
  days_spread: number;
}

export interface AppState {
  version: number;
  verbs: VerbItem[];
  daily_logs: Record<string, DailyLog>;
  settings: AppSettings;
  last_shift_notice: ShiftNotice | null;
}

export interface LearningPackMeta {
  id: LearningPack;
  title: string;
  subtitle: string;
  description: string;
  available: boolean;
  plannedCount: number;
}

export const LEARNING_PACKS: LearningPackMeta[] = [
  {
    id: 1,
    title: 'Pack 1 · Fondasi Inti N2',
    subtitle: '80 kata kerja esensial',
    description:
      '5 konteks utama dunia nyata & kerja Jepang plus 8 pasangan transitif–intransitif fondasi.',
    available: true,
    plannedCount: 80,
  },
  {
    id: 2,
    title: 'Pack 2 · Ekspansi Inti & Jebakan N2',
    subtitle: '+100 kata kerja (Total 180)',
    description:
      'Kata kerja majemuk (〜切る/〜抜く/〜合う/〜逃す), Wago wajib bacaan & percakapan, Suru-verb bisnis inti, plus 12 pasangan transitif–intransitif baru.',
    available: true,
    plannedCount: 100,
  },
  {
    id: 3,
    title: 'Pack 3 · Bisnis, Berita & Emosi Lanjutan',
    subtitle: '+100 kata kerja (Total 280)',
    description:
      'Perluasan Suru-verb manajemen proyek, artikel berita & opini, nuansa relasi/emosi, dan +8 pasangan transitif–intransitif N2.',
    available: true,
    plannedCount: 100,
  },
  {
    id: 4,
    title: 'Pack 4 · Pemantapan Homofon & Choubun',
    subtitle: '+80 kata kerja (Total 360)',
    description:
      'Homofon jebakan ujian (追求/追及, 納める/収める/治める, 測る/図る, 務める/努める), kata kerja formal bacaan panjang, dan +8 pasangan akhir.',
    available: true,
    plannedCount: 80,
  },
];

export const AVAILABLE_PACK_IDS: LearningPack[] = LEARNING_PACKS.filter(
  (p) => p.available
).map((p) => p.id);

export interface EnergyModeConfig {
  id: EnergyMode;
  label: string;
  subtitle: string;
  badge: string;
  newTarget: number;
  reviewTarget: number | 'cap';
  rangeLabel: string;
  description: string;
}

export const ENERGY_MODES: Record<EnergyMode, EnergyModeConfig> = {
  low: {
    id: 'low',
    label: 'Mode Low',
    subtitle: 'Versi Paling Malas · Standar Lulus',
    badge: 'Standar Lulus Harian',
    newTarget: 5,
    reviewTarget: 15,
    rangeLabel: '5 baru + 15 review',
    description:
      'Target ringan untuk hari lelah atau sibuk. Selesai ini saja, hari Anda sudah sah dihitung LULUS tanpa penalti.',
  },
  normal: {
    id: 'normal',
    label: 'Mode Normal',
    subtitle: 'Ritme Harian Seimbang',
    badge: 'Ritme Stabil',
    newTarget: 12,
    reviewTarget: 35,
    rangeLabel: '10–15 baru + 30–40 review',
    description:
      'Target menengah (12 kata kerja baru + 35 review) saat tenaga cukup untuk akselerasi menuju JLPT N2.',
  },
  peak: {
    id: 'peak',
    label: 'Mode Peak',
    subtitle: 'Fokus Penuh & Waktu Luang',
    badge: 'Opsional',
    newTarget: 25,
    reviewTarget: 'cap',
    rangeLabel: '20–30 baru + maks. Review Cap',
    description:
      'Untuk hari saat fokus penuh (25 kata kerja baru + hingga batas Review Cap harian). Tetap aman dari tumpukan.',
  },
};

export const VERB_CATEGORIES: VerbCategory[] = [
  'Kata Kerja Majemuk (複合動詞)',
  'Kerja, Proyek & Bisnis',
  'Komunikasi, Negosiasi & Relasi',
  'Proses, Perubahan & Masalah',
  'Pasangan Transitif–Intransitif',
];

export const TIER_META: Record<
  MasteryTier,
  {
    short: string;
    label: string;
    en: string;
    desc: string;
    color: string;
    bg: string;
    border: string;
  }
> = {
  0: {
    short: 'Tier 0',
    label: 'Baru',
    en: 'Unseen',
    desc: 'Belum pernah diuji dalam sesi latihan.',
    color: 'text-stone-600',
    bg: 'bg-stone-100',
    border: 'border-stone-200',
  },
  1: {
    short: 'Tier 1',
    label: 'Kenal Pasif',
    en: 'Passive Recognition',
    desc: 'Tangkap arti Jepang → Indonesia dalam < 3 detik.',
    color: 'text-[#2B4C7E]',
    bg: 'bg-[#2B4C7E]/10',
    border: 'border-[#2B4C7E]/25',
  },
  2: {
    short: 'Tier 2',
    label: 'Panggil Cepat',
    en: 'Active Recall',
    desc: 'Panggil kata kerja Jepang dari konteks & partikel.',
    color: 'text-[#B45309]',
    bg: 'bg-[#F59E0B]/12',
    border: 'border-[#D97706]/30',
  },
  3: {
    short: 'Tier 3',
    label: 'Siap Pakai',
    en: 'Active Production',
    desc: 'Mampu buat kalimat natural & lulus jeda SRS ≥ 7 hari.',
    color: 'text-[#236B4E]',
    bg: 'bg-[#2E7D5B]/12',
    border: 'border-[#2E7D5B]/30',
  },
};
