import { Lightbulb } from 'lucide-react';
import type { VerbItem } from '../types';
import { AudioButton } from './Badges';

/**
 * Reusable rich detail block for any N2 verb inside study cards, feedback views, & Bank detail modal.
 */
export function VerbFullDetails({
  verb,
  compact = false,
}: {
  verb: VerbItem;
  compact?: boolean;
}) {
  return (
    <div className="space-y-4 rounded-2xl border border-stone-200/80 bg-[#FAFAF7] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-base sm:text-lg font-bold text-stone-900">{verb.meaning}</p>
          <p className="text-xs text-stone-500 mt-0.5">
            <span className="font-jp font-medium text-stone-700">{verb.word}</span> ({verb.reading}) · {verb.verb_group} · {verb.transitivity}
          </p>
        </div>
        <span className="rounded-lg bg-[#2B4C7E]/10 px-2.5 py-1 font-jp text-xs font-semibold text-[#2B4C7E]">
          {verb.particle_pattern}
        </span>
      </div>

      {/* Transitive/Intransitive Pair Comparison */}
      {verb.pair_verb && (
        <div className="rounded-xl border border-indigo-200/70 bg-indigo-50/50 px-3.5 py-2.5 text-xs text-stone-700 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-[#2B4C7E]">Pasangan:</span>
          <span className="font-jp font-bold text-stone-900">
            {verb.pair_verb.word} ({verb.pair_verb.reading})
          </span>
          <span className="text-stone-500">· {verb.pair_verb.transitivity}</span>
          <span>— {verb.pair_verb.meaning}</span>
        </div>
      )}

      {/* Collocations */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-medium text-stone-500 mr-1">Collocation:</span>
        {verb.collocations.map((col) => (
          <span
            key={col}
            className="rounded-md border border-stone-200 bg-white px-2.5 py-0.5 font-jp text-xs text-stone-800"
          >
            {col}
          </span>
        ))}
      </div>

      {/* Natural Context Sentences */}
      <div className="space-y-2.5">
        {(compact ? verb.context_sentence.slice(0, 1) : verb.context_sentence).map(
          (ctx, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-stone-200/70 bg-white p-3 space-y-1"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-jp text-sm sm:text-base text-stone-900 leading-relaxed">
                  {ctx.jp}
                </p>
                <AudioButton text={ctx.jp} label="Putar" />
              </div>
              <p className="text-xs text-stone-600">{ctx.id}</p>
            </div>
          )
        )}
      </div>

      {/* N2 Usage Tip */}
      <div className="flex items-start gap-2 rounded-xl bg-amber-50/70 border border-amber-200/60 px-3.5 py-2.5 text-xs text-amber-950">
        <Lightbulb className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
        <p>
          <strong>Tips N2 &amp; Dunia Nyata:</strong> {verb.usage_tip}
        </p>
      </div>
    </div>
  );
}
