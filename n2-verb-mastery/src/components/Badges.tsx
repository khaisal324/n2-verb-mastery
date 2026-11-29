import React, { useState } from 'react';
import { Volume2 } from 'lucide-react';
import { TIER_META, type LearningPack, type MasteryTier, type Register } from '../types';
import { speakJapanese } from '../lib/japanese';

export function PackBadge({ pack }: { pack: LearningPack }) {
  const styles: Record<LearningPack, string> = {
    1: 'bg-stone-100 text-stone-700 border-stone-200',
    2: 'bg-sky-50 text-sky-800 border-sky-200',
    3: 'bg-violet-50 text-violet-800 border-violet-200',
    4: 'bg-teal-50 text-teal-800 border-teal-200',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${styles[pack]}`}
    >
      Pack {pack}
    </span>
  );
}

export function TierBadge({
  tier,
  candidate7Day = false,
  compact = false,
}: {
  tier: MasteryTier;
  candidate7Day?: boolean;
  compact?: boolean;
}) {
  const meta = TIER_META[tier];
  return (
    <span className="inline-flex items-center gap-1.5 flex-wrap">
      <span
        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.bg} ${meta.color} ${meta.border}`}
      >
        <span>{meta.short}</span>
        {!compact && <span className="opacity-80">· {meta.label}</span>}
      </span>
      {tier === 2 && candidate7Day && (
        <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
          Jeda 7 Hari
        </span>
      )}
    </span>
  );
}

export function RegisterBadge({ register }: { register: Register }) {
  const styles: Record<Register, string> = {
    Kasual: 'bg-orange-50 text-orange-700 border-orange-200',
    Netral: 'bg-slate-100 text-slate-700 border-slate-200',
    'Formal/Tulisan': 'bg-indigo-50 text-[#2B4C7E] border-indigo-200',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${styles[register]}`}
    >
      {register}
    </span>
  );
}

export function AudioButton({
  text,
  label = 'Dengar',
  size = 'sm',
}: {
  text: string;
  label?: string;
  size?: 'sm' | 'md';
}) {
  const [notice, setNotice] = useState<string | null>(null);

  const handlePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    const res = speakJapanese(text);
    if (res.message) {
      setNotice(res.message);
      window.setTimeout(() => setNotice(null), 3500);
    }
  };

  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={handlePlay}
        title={`Putar pelafalan: ${text}`}
        className={`inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white text-stone-700 transition hover:border-[#2B4C7E]/40 hover:bg-[#2B4C7E]/5 hover:text-[#2B4C7E] active:scale-[0.98] cursor-pointer ${
          size === 'md' ? 'px-3.5 py-1.5 text-sm font-medium' : 'px-2.5 py-1 text-xs font-medium'
        }`}
      >
        <Volume2 className={size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
        <span>{label}</span>
      </button>
      {notice && (
        <span className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-0.5">
          {notice}
        </span>
      )}
    </span>
  );
}

/**
 * Renders a cloze sentence with the `[ _____ ]` slot styled distinctly
 * and highlights the key particle immediately preceding the blank when present.
 */
export function ClozeSentenceDisplay({
  clozeJp,
  highlightParticle,
}: {
  clozeJp: string;
  highlightParticle: string;
}) {
  const parts = clozeJp.split('[ _____ ]');
  if (parts.length !== 2) {
    return <p className="font-jp text-xl sm:text-2xl leading-relaxed text-stone-900">{clozeJp}</p>;
  }

  const [before, after] = parts;
  const trimmedBefore = before.trimEnd();
  const particleIdx =
    highlightParticle && trimmedBefore.lastIndexOf(highlightParticle);

  const hasParticleMatch =
    typeof particleIdx === 'number' &&
    particleIdx >= 0 &&
    particleIdx >= trimmedBefore.length - Math.max(highlightParticle.length + 10, 12);

  return (
    <p className="font-jp text-xl sm:text-2xl leading-relaxed text-stone-900">
      {hasParticleMatch ? (
        <>
          <span>{before.slice(0, particleIdx)}</span>
          <span className="inline-block rounded-md bg-[#2B4C7E]/12 px-1.5 py-0.5 font-bold text-[#2B4C7E] ring-1 ring-[#2B4C7E]/25 mx-0.5">
            {highlightParticle}
          </span>
          <span>{before.slice(particleIdx + highlightParticle.length)}</span>
        </>
      ) : (
        <span>{before}</span>
      )}
      <span className="inline-block mx-1 rounded-lg border-2 border-dashed border-[#2B4C7E]/45 bg-[#2B4C7E]/5 px-4 py-0.5 font-mono text-base sm:text-lg font-semibold text-[#2B4C7E] align-baseline">
        _____
      </span>
      <span>{after}</span>
    </p>
  );
}
