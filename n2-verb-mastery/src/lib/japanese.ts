import type { VerbGroup, VerbItem } from '../types';

const GODAN_MAPPINGS: Record<
  string,
  { i: string; a: string; e: string; o: string; te: string; ta: string }
> = {
  う: { i: 'い', a: 'わ', e: 'え', o: 'お', te: 'って', ta: 'った' },
  つ: { i: 'ち', a: 'た', e: 'て', o: 'と', te: 'って', ta: 'った' },
  る: { i: 'り', a: 'ら', e: 'れ', o: 'ろ', te: 'って', ta: 'った' },
  む: { i: 'み', a: 'ま', e: 'め', o: 'も', te: 'んで', ta: 'んだ' },
  ぶ: { i: 'び', a: 'ば', e: 'べ', o: 'ぼ', te: 'んで', ta: 'んだ' },
  ぬ: { i: 'に', a: 'な', e: 'ね', o: 'の', te: 'んで', ta: 'んだ' },
  く: { i: 'き', a: 'か', e: 'け', o: 'こ', te: 'いて', ta: 'いた' },
  ぐ: { i: 'ぎ', a: 'が', e: 'げ', o: 'ご', te: 'いで', ta: 'いだ' },
  す: { i: 'し', a: 'さ', e: 'せ', o: 'そ', te: 'して', ta: 'した' },
};

function normalizeJapanese(text: string): string {
  return text
    .trim()
    .replace(/[\s\u3000、。,.!?！？「」『』()（）]/g, '');
}

function generateFormVariants(base: string, group: VerbGroup): string[] {
  const forms = new Set<string>();
  const clean = base.trim();
  if (!clean) return [];
  forms.add(clean);

  if (group === 'Suru (する)') {
    const nounStem = clean.endsWith('する') ? clean.slice(0, -2) : clean;
    if (nounStem.length >= 1) {
      forms.add(nounStem);
      for (const prefix of [nounStem, `${nounStem}を`]) {
        forms.add(`${prefix}する`);
        forms.add(`${prefix}し`);
        forms.add(`${prefix}します`);
        forms.add(`${prefix}した`);
        forms.add(`${prefix}して`);
        forms.add(`${prefix}しない`);
        forms.add(`${prefix}しなかった`);
        forms.add(`${prefix}しなければ`);
        forms.add(`${prefix}しなくて`);
        forms.add(`${prefix}せず`);
        forms.add(`${prefix}せ`);
        forms.add(`${prefix}され`);
        forms.add(`${prefix}された`);
        forms.add(`${prefix}されない`);
        forms.add(`${prefix}されなかった`);
        forms.add(`${prefix}されなければ`);
        forms.add(`${prefix}されなくて`);
        forms.add(`${prefix}させ`);
        forms.add(`${prefix}させた`);
        forms.add(`${prefix}しよう`);
      }
      forms.add(`${nounStem}でき`);
      forms.add(`${nounStem}できる`);
      forms.add(`${nounStem}できた`);
      forms.add(`${nounStem}できない`);
      forms.add(`${nounStem}できなかった`);
    }
    return Array.from(forms);
  }

  if (group === 'Ichidan (一段)') {
    const stem = clean.endsWith('る') ? clean.slice(0, -1) : clean;
    if (stem.length >= 1) {
      forms.add(stem);
      forms.add(`${stem}る`);
      forms.add(`${stem}ます`);
      forms.add(`${stem}て`);
      forms.add(`${stem}た`);
      forms.add(`${stem}ない`);
      forms.add(`${stem}なかった`);
      forms.add(`${stem}なければ`);
      forms.add(`${stem}なくて`);
      forms.add(`${stem}よう`);
      forms.add(`${stem}られ`);
      forms.add(`${stem}られる`);
      forms.add(`${stem}られた`);
      forms.add(`${stem}られない`);
      forms.add(`${stem}られなかった`);
      forms.add(`${stem}られなければ`);
      forms.add(`${stem}られなくて`);
      forms.add(`${stem}させ`);
      forms.add(`${stem}させる`);
      forms.add(`${stem}させた`);
      forms.add(`${stem}れば`);
      forms.add(`${stem}たい`);
      forms.add(`${stem}たかった`);
      forms.add(`${stem}ず`);
    }
    return Array.from(forms);
  }

  // Godan (五段)
  const lastChar = clean.slice(-1);
  const stem = clean.slice(0, -1);
  const map = GODAN_MAPPINGS[lastChar];
  if (map && stem.length >= 1) {
    forms.add(clean);
    forms.add(`${stem}${map.i}`);
    forms.add(`${stem}${map.i}ます`);
    forms.add(`${stem}${map.i}たい`);
    forms.add(`${stem}${map.i}たかった`);
    forms.add(`${stem}${map.a}ない`);
    forms.add(`${stem}${map.a}なかった`);
    forms.add(`${stem}${map.a}なければ`);
    forms.add(`${stem}${map.a}なくて`);
    forms.add(`${stem}${map.a}ず`);
    forms.add(`${stem}${map.a}れ`);
    forms.add(`${stem}${map.a}れる`);
    forms.add(`${stem}${map.a}れた`);
    forms.add(`${stem}${map.a}れない`);
    forms.add(`${stem}${map.a}れなかった`);
    forms.add(`${stem}${map.a}れなければ`);
    forms.add(`${stem}${map.a}れなくて`);
    forms.add(`${stem}${map.a}せ`);
    forms.add(`${stem}${map.a}せる`);
    forms.add(`${stem}${map.a}せた`);
    forms.add(`${stem}${map.e}`);
    forms.add(`${stem}${map.e}ば`);
    forms.add(`${stem}${map.e}る`);
    forms.add(`${stem}${map.e}た`);
    forms.add(`${stem}${map.e}ない`);
    forms.add(`${stem}${map.e}なかった`);
    forms.add(`${stem}${map.e}なければ`);
    forms.add(`${stem}${map.e}なくて`);
    forms.add(`${stem}${map.o}う`);
    forms.add(`${stem}${map.te}`);
    forms.add(`${stem}${map.ta}`);
  }
  return Array.from(forms);
}

/**
 * Generates core roots/prefixes for flexible verb detection inside user-written sentences.
 */
function getSentenceDetectionTokens(verb: VerbItem): string[] {
  const tokens = new Set<string>();
  const addTokensFrom = (base: string) => {
    const clean = normalizeJapanese(base);
    if (!clean) return;
    tokens.add(clean);
    if (verb.verb_group === 'Suru (する)' && clean.endsWith('する')) {
      const nounStem = clean.slice(0, -2);
      if (nounStem.length >= 2) {
        tokens.add(nounStem);
      } else if (nounStem.length >= 1) {
        tokens.add(`${nounStem}す`);
        tokens.add(`${nounStem}し`);
        tokens.add(`${nounStem}さ`);
        tokens.add(`${nounStem}せ`);
      }
      return;
    }
    if (verb.verb_group === 'Ichidan (一段)' && clean.endsWith('る')) {
      const stem = clean.slice(0, -1);
      if (stem.length >= 2) {
        tokens.add(stem);
      } else {
        for (const variant of generateFormVariants(clean, verb.verb_group)) {
          tokens.add(variant);
        }
      }
      return;
    }
    // Godan: add conjugated stems (including irregular-safe stem+kana)
    for (const variant of generateFormVariants(clean, verb.verb_group)) {
      tokens.add(variant);
    }
  };

  addTokensFrom(verb.word);
  addTokensFrom(verb.reading);

  return Array.from(tokens).filter((t) => t.length >= 2);
}

/**
 * Checks whether a user's Tier 1 -> 2 cloze input matches the target verb
 * (Kanji, Hiragana, or common conjugated forms).
 */
export function matchClozeAnswer(input: string, verb: VerbItem): boolean {
  const normalized = normalizeJapanese(input);
  if (!normalized) return false;

  const accepted = new Set<string>([
    ...generateFormVariants(verb.word, verb.verb_group),
    ...generateFormVariants(verb.reading, verb.verb_group),
  ]);

  if (accepted.has(normalized)) return true;

  // Also allow conjugated answers with common endings like 〜ている, 〜ています, 〜てしまう, 〜ました, 〜ませんでした, 〜なかった
  const suffixes = [
    'いる',
    'います',
    'いた',
    'いました',
    'いない',
    'いなかった',
    'いません',
    'いませんでした',
    'しまう',
    'しまった',
    'しまいます',
    'しまわない',
    'しまわなかった',
    'おく',
    'おきます',
    'おいた',
    'おきました',
    'みる',
    'みます',
    'みた',
    'みました',
    'ください',
    'ほしい',
    'くれる',
    'くれた',
    'もらう',
    'もらった',
    'ました',
    'ません',
    'ませんでした',
    'なかった',
    'ます',
  ];

  for (const baseForm of accepted) {
    if (baseForm.length < 2) continue;
    if (normalized === baseForm) return true;
    for (const suffix of suffixes) {
      if (normalized === `${baseForm}${suffix}`) return true;
    }
  }

  return false;
}

/**
 * Detects whether the user's Tier 2 -> 3 active sentence contains the target verb
 * (either Kanji or Hiragana, in dictionary or conjugated form).
 */
export function detectVerbInSentence(sentence: string, verb: VerbItem): boolean {
  const normalized = normalizeJapanese(sentence);
  if (normalized.length < 3) return false;

  const tokens = getSentenceDetectionTokens(verb);
  return tokens.some((token) => normalized.includes(token));
}

export interface SpeechResult {
  ok: boolean;
  message?: string;
}

/**
 * Speaks Japanese text using Web Speech API with graceful fallback when unavailable.
 */
export function speakJapanese(text: string): SpeechResult {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return {
      ok: false,
      message: 'Browser ini belum mendukung audio Web Speech API.',
    };
  }

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ja-JP';
    utterance.rate = 0.95;

    const voices = synth.getVoices();
    const jpVoice =
      voices.find((v) => v.lang.toLowerCase() === 'ja-jp') ||
      voices.find((v) => v.lang.toLowerCase().startsWith('ja'));

    if (jpVoice) {
      utterance.voice = jpVoice;
    }

    synth.speak(utterance);

    if (voices.length > 0 && !jpVoice) {
      return {
        ok: true,
        message:
          'Suara diputar dengan suara bawaan perangkat (paket suara ja-JP belum terpasang di browser ini).',
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      message: 'Gagal memutar audio pelafalan di browser ini.',
    };
  }
}
