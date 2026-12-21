/**
 * Learning that is not practice (docs/design/magic.md, Stage M2; crafting.md, Learning): the parts
 * of magic and the taught recipes, who may begin magic, what a college's ranks open, how long each
 * thing takes to learn, and how a place regards each school of magic.
 *
 * - **Parts of magic** are learnt from a master in hours by their weight (an element six for each
 *   point, an effect four, an emit three), from a treatise in the same time, or from a spell found
 *   in a book in twice the time.
 * - **Taught recipes** (level 20 and above) are learnt from a master in half their level in hours,
 *   or worked out alone once the skill is 10 above their level.
 * - **Who may begin magic:** Intelligence and Willpower 13.
 * - **A college's ranks** open the parts: apprentice, journeyman, master, warden.
 * - **The world's view:** a place's stance on each school, from its faith (its family, tenets and
 *   zeal), named as people name the practices.
 *
 * Proposed numbers, to tune in play.
 */
import type { Actor } from '../actors/actor';
import { Learnt, Skills, Traits } from '../actors/components';
import { hashString } from '@worldforge/core/gen/rng';
import type { Recipe } from './crafting';
import { effect, element, emit, focus, SCHOOLS } from './magic';

export type PartKind = 'elements' | 'effects' | 'emits' | 'focuses';

/** Hours to learn a part of magic from a master or a treatise (twice that from a found spell). */
export function partHours(kind: PartKind, id: string): number {
  const w = kind === 'elements' ? element(id)?.w ?? 2 : kind === 'effects' ? effect(id)?.w ?? 2 : kind === 'focuses' ? focus(id)?.w ?? 2 : emit(id)?.w ?? 1;
  return Math.max(2, w * (kind === 'elements' ? 6 : kind === 'effects' || kind === 'focuses' ? 4 : 3));
}

/** A part named for the telling ("the element of Fire", "the effect Harm", "casting a ray"). */
export function partName(kind: PartKind, id: string): string {
  if (kind === 'elements') return `the element of ${element(id)?.name ?? id}`;
  if (kind === 'effects') return `the effect ${effect(id)?.name ?? id}`;
  if (kind === 'focuses') return `working on ${focus(id)?.name ?? id}`;
  return `casting ${emit(id)?.name ?? id}`;
}

/** The trait it takes to begin magic at all. */
export const MAGIC_THRESHOLD = 13;

/** Why a person cannot take up magic (null: they can). */
export function whyNotBegin(a: Actor): string | null {
  const t = a.get(Traits);
  if ((t?.get('intelligence') ?? 0) < MAGIC_THRESHOLD || (t?.get('willpower') ?? 0) < MAGIC_THRESHOLD) return `Magic asks a keen mind and a strong will (Intelligence and Willpower ${MAGIC_THRESHOLD}).`;
  return null;
}

// ---- A college's ranks ----------------------------------------------------------------------------

export const COLLEGE_RANKS = ['apprentice', 'journeyman', 'master', 'warden'] as const;

/** What each rank opens, besides what the ranks below it open. */
const RANK_OPENS: Record<PartKind, string[]>[] = [
  { elements: ['fire', 'water', 'wind', 'earth', 'light', 'dark', 'life', 'sound'], effects: ['harm', 'create', 'protect', 'sense'], emits: ['self', 'touch', 'target', 'ray', 'wall'], focuses: ['clean', 'hair', 'beard', 'words', 'wear', 'deed', 'voice', 'lore', 'food', 'flame'] },
  { elements: ['telekinetic', 'acid', 'mind', 'spirit'], effects: ['shape', 'alter'], emits: ['cone', 'burst', 'ball', 'ground', 'placed'], focuses: ['scars', 'face', 'regard', 'tongues', 'familiar', 'bond', 'metal', 'trait', 'size', 'message', 'unseen', 'way'] },
  { elements: ['curse'], effects: ['bind', 'unbind'], emits: ['chain', 'aura', 'aerial', 'named'], focuses: ['limb', 'sex', 'form', 'calling'] },
  { elements: ['time', 'death', 'space'], effects: [], emits: [], focuses: ['sky', 'stone', 'circle', 'clone', 'iron'] },
];

/** The lowest rank (0 apprentice to 3 warden) at which a college teaches a part. */
export function rankFor(kind: PartKind, id: string): number {
  const i = RANK_OPENS.findIndex((r) => r[kind].includes(id));
  return i < 0 ? COLLEGE_RANKS.length - 1 : i;
}

// ---- Teachers of magic ----------------------------------------------------------------------------

export type MagicTeacher = 'college' | 'tower' | 'witch';

/** The schools taught at a place, by the kind of teacher (the same each time for the place). */
export function schoolsTaught(kind: MagicTeacher, placeId: string): string[] {
  if (kind === 'witch') return ['necromancy', 'enchantment', 'transmutation', 'restoration'];
  const all = SCHOOLS.map((s) => s.id);
  const h = hashString(`${placeId}|schools`);
  const n = kind === 'college' ? Math.min(all.length, 6 + (h % 3)) : 2 + (h % 3);
  const order = [...all].sort((a, b) => hashString(`${placeId}|${a}`) - hashString(`${placeId}|${b}`));
  return order.slice(0, n);
}

/** The parts the schools teach, together. */
export function partsOf(schools: string[]): Record<PartKind, string[]> {
  const out: Record<PartKind, Set<string>> = { elements: new Set(), effects: new Set(), emits: new Set(), focuses: new Set() };
  for (const id of schools) {
    const t = SCHOOLS.find((s) => s.id === id)?.teaches;
    for (const k of ['elements', 'effects', 'emits', 'focuses'] as const) for (const x of t?.[k] ?? []) out[k].add(x);
  }
  return { elements: [...out.elements], effects: [...out.effects], emits: [...out.emits], focuses: [...out.focuses] };
}

/** The part a treatise found teaches (the same each time for the seed): any but the rarest. */
export function treatisePart(seed: string): { kind: PartKind; id: string } {
  const all = (['elements', 'effects', 'emits', 'focuses'] as const).flatMap((kind) => RANK_OPENS.slice(0, 3).flatMap((r) => r[kind].map((id) => ({ kind, id }))));
  return all[hashString(`${seed}|treatise`) % all.length];
}

/** Whether one in five witches' huts has a true witch (the same each time). */
export const trueWitch = (placeId: string): boolean => hashString(`${placeId}|witch`) % 5 === 0;

// ---- Taught recipes -------------------------------------------------------------------------------

/** The level from which a recipe must be learnt. */
export const TAUGHT_LEVEL = 20;
/** How far above a recipe's level one must be to work it out alone. */
export const WORK_OUT_ABOVE = 10;

export const isTaught = (r: Recipe): boolean => (r.level ?? 0) >= TAUGHT_LEVEL;

/** Hours to learn a recipe from a master (twice that to work it out alone). */
export const recipeHours = (r: Recipe): number => Math.max(2, Math.round((r.level ?? 0) / 2));

/** Whether a person knows a recipe: their skill high enough, and a taught one learnt. */
export function knowsRecipe(a: Actor, r: Recipe): boolean {
  const lv = a.get(Skills)?.effective(r.skill) ?? 0;
  if (lv < (r.level ?? 0)) return false;
  return !isTaught(r) || !!a.get(Learnt)?.knowsRecipe(r.id);
}

/** Whether a person could work a taught recipe out alone. */
export function canWorkOut(a: Actor, r: Recipe): boolean {
  return isTaught(r) && !a.get(Learnt)?.knowsRecipe(r.id) && (a.get(Skills)?.effective(r.skill) ?? 0) >= (r.level ?? 0) + WORK_OUT_ABOVE;
}

// ---- The world's view -----------------------------------------------------------------------------

export type Stance = 'embraced' | 'tolerated' | 'licensed' | 'feared' | 'forbidden';
export const STANCES: Stance[] = ['embraced', 'tolerated', 'licensed', 'feared', 'forbidden'];

/** The practices as people name them, by school. */
export const PRACTICE: Record<string, string> = {
  necromancy: 'witchcraft', enchantment: 'witchcraft', evocation: 'sorcery', conjuration: 'sorcery', divination: 'augury',
  restoration: 'the healing arts', abjuration: 'the arts', illusion: 'the arts', transmutation: 'the arts',
};

/** What a place's faith says, for its stance on magic. */
export interface FaithView {
  /** The faith's id (to vary one faith from another), its family, tenets and zeal (0 to 2). */
  id: number;
  family: string;
  tenets: string[];
  zeal: number;
}

const STEP = (s: Stance, by: number): Stance => STANCES[Math.max(0, Math.min(STANCES.length - 1, STANCES.indexOf(s) + by))];

/**
 * A faith's stance on a school of magic (docs/design/magic.md, How the world regards mages): the
 * faiths of one god fear magic and forbid witchcraft; the spirit faiths and those whose tenets
 * hold witchcraft embrace it; augury is blessed where the faithful read omens; learning licenses
 * what a college teaches; zeal hardens every stance; and each faith leans a little its own way.
 */
export function stanceFor(f: FaithView | null, school: string): Stance {
  if (!f) return 'tolerated';
  const t = new Set(f.tenets);
  const practice = PRACTICE[school] ?? 'the arts';
  let s: Stance = 'tolerated';
  const oneGod = ['church', 'crescent', 'sun', 'heaven', 'stars'].includes(f.family);
  const spirits = ['spirits', 'kami', 'ancestors', 'druid', 'oldgods', 'mycelium', 'serpent', 'veiled'].includes(f.family);
  if (oneGod) s = practice === 'witchcraft' ? 'forbidden' : practice === 'the healing arts' ? 'tolerated' : 'feared';
  if (spirits) s = practice === 'sorcery' ? 'feared' : 'tolerated';
  if (t.has('witchcraft') && practice === 'witchcraft') s = 'embraced';
  if (t.has('ancestors') && school === 'necromancy' && s === 'forbidden') s = 'feared';
  if ((t.has('divination') || t.has('astrology')) && practice === 'augury') s = 'embraced';
  if (t.has('sacredLearning') && s !== 'forbidden') s = s === 'embraced' ? s : 'licensed';
  if ((t.has('ecclesiarchy') || t.has('sacredLaw')) && s !== 'embraced') s = practice === 'witchcraft' ? 'forbidden' : 'licensed';
  if ((t.has('purity') || t.has('dualism')) && school === 'necromancy') s = 'forbidden';
  if (practice === 'the healing arts' && s !== 'forbidden') s = STEP(s, -1);
  // Zeal hardens; each faith leans a little its own way.
  if (f.zeal >= 1.3) s = STEP(s, 1);
  else if (f.zeal <= 0.4 && s !== 'forbidden') s = STEP(s, -1);
  const lean = hashString(`${f.id}|${school}`) % 7;
  if (lean === 0) s = STEP(s, -1);
  else if (lean === 6 && s !== 'embraced') s = STEP(s, 1);
  return s;
}

/** The stances of a place on every school. */
export function stancesFor(f: FaithView | null): Record<string, Stance> {
  return Object.fromEntries(SCHOOLS.map((s) => [s.id, stanceFor(f, s.id)]));
}
