import type { LearningPack, VerbItem } from '../types';
import { VERBS_COMPOUND, type SeedVerb } from './verbsCompound';
import { VERBS_WORK } from './verbsWork';
import { VERBS_COMM } from './verbsComm';
import { VERBS_CHANGE } from './verbsChange';
import { VERBS_PAIRS } from './verbsPairs';
import { VERBS_P2_COMPOUND } from './pack2/verbsP2Compound';
import { VERBS_P2_WORK } from './pack2/verbsP2Work';
import { VERBS_P2_COMM } from './pack2/verbsP2Comm';
import { VERBS_P2_CHANGE } from './pack2/verbsP2Change';
import { VERBS_P2_PAIRS } from './pack2/verbsP2Pairs';
import { VERBS_P3_COMPOUND } from './pack3/verbsP3Compound';
import { VERBS_P3_WORK } from './pack3/verbsP3Work';
import { VERBS_P3_COMM } from './pack3/verbsP3Comm';
import { VERBS_P3_CHANGE } from './pack3/verbsP3Change';
import { VERBS_P3_PAIRS } from './pack3/verbsP3Pairs';
import { VERBS_P4_COMPOUND } from './pack4/verbsP4Compound';
import { VERBS_P4_WORK } from './pack4/verbsP4Work';
import { VERBS_P4_COMM } from './pack4/verbsP4Comm';
import { VERBS_P4_CHANGE } from './pack4/verbsP4Change';
import { VERBS_P4_PAIRS } from './pack4/verbsP4Pairs';

const PACK_1_SEEDS: SeedVerb[] = [
  ...VERBS_COMPOUND,
  ...VERBS_WORK,
  ...VERBS_COMM,
  ...VERBS_CHANGE,
  ...VERBS_PAIRS,
];

const PACK_2_SEEDS: SeedVerb[] = [
  ...VERBS_P2_COMPOUND,
  ...VERBS_P2_WORK,
  ...VERBS_P2_COMM,
  ...VERBS_P2_CHANGE,
  ...VERBS_P2_PAIRS,
];

const PACK_3_SEEDS: SeedVerb[] = [
  ...VERBS_P3_COMPOUND,
  ...VERBS_P3_WORK,
  ...VERBS_P3_COMM,
  ...VERBS_P3_CHANGE,
  ...VERBS_P3_PAIRS,
];

const PACK_4_SEEDS: SeedVerb[] = [
  ...VERBS_P4_COMPOUND,
  ...VERBS_P4_WORK,
  ...VERBS_P4_COMM,
  ...VERBS_P4_CHANGE,
  ...VERBS_P4_PAIRS,
];

function hydrateSeeds(seeds: SeedVerb[], pack: LearningPack): VerbItem[] {
  return seeds.map((seed) => ({
    ...seed,
    pack,
    next_review_at: null,
    interval_days: 0,
    tier: 0,
    user_sentences: [],
    last_reviewed_at: null,
    active_sentence_verified: false,
  }));
}

export function createInitialVerbs(): VerbItem[] {
  return [
    ...hydrateSeeds(PACK_1_SEEDS, 1),
    ...hydrateSeeds(PACK_2_SEEDS, 2),
    ...hydrateSeeds(PACK_3_SEEDS, 3),
    ...hydrateSeeds(PACK_4_SEEDS, 4),
  ];
}

export const PACK_1_COUNT = PACK_1_SEEDS.length; // 80
export const PACK_2_COUNT = PACK_2_SEEDS.length; // 100
export const PACK_3_COUNT = PACK_3_SEEDS.length; // 100
export const PACK_4_COUNT = PACK_4_SEEDS.length; // 80
export const TOTAL_SEED_VERBS =
  PACK_1_COUNT + PACK_2_COUNT + PACK_3_COUNT + PACK_4_COUNT; // 360
