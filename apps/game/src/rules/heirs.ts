/**
 * Heirs (docs/design/heirs.md, run 2; game/home/kin.ts, game/story/heirs.ts): who follows, what passes to them, how long people live, and what is said of it.
 * Numbers and words; proposed numbers, to tune in play.
 */
import type { Values } from './values';

/** An heir is of age at this; the years one who retires may wait besides. */
export const OF_AGE = 18, WAITS = [0, 5, 10] as const;
/** The world's days gone by so many at a time, in the years between. */
export const STEP_D = 5;

// ---- Who follows ----------------------------------------------------------------------------------------------------
/** Those who can: not given up, or come back since. */
/** What is asked of a child for it (game/home/children.ts). */
interface Of { id: string; born: number; v: Values; care: { how: string } }
export const mayFollow = (c: Pick<Of, 'care'>): boolean => c.care.how !== 'given';
export type Why = 'named' | 'spouse' | 'eldest';
/** Whoever was named; or whom the husband or wife would have, living (the one most like themselves, and a little the elder); or the eldest. */
export function follows<T extends Of>(all: readonly T[], named: string | undefined, spouse: Values | null, alike: (a: Values, b: Values) => number): { c: T; why: Why } | null {
  const l = all.filter(mayFollow).sort((a, b) => a.born - b.born), c = l.find((x) => x.id === named);
  if (!l.length) return null;
  if (c) return { c, why: 'named' };
  if (!spouse || l.length === 1) return { c: l[0], why: 'eldest' };
  return { c: l.map((x, i) => ({ x, k: alike(x.v, spouse) - i * 0.08 })).sort((a, b) => b.k - a.k)[0].x, why: 'spouse' };
}
export const WHY: Record<Why, string> = { named: 'as you have said', spouse: 'as {s} would have it, for you have not said', eldest: 'as the eldest, for you have not said' };

// ---- What passes ------------------------------------------------------------------------------------------------------
/** The share of a name that comes with it: of the good, and of the ill (which people are quicker to remember). And of what people think, the least that is remembered. */
export const NAME = { good: 0.35, ill: 0.45, least: 20, regard: 0.45, half: 1500 };
/** What is made of what they learned: how much of it is theirs by the time they are of age, a trade besides, and the most of it. */
export const LEARNED = { of: 1.3, trade: 10, least: 4, most: 60 };
/** A parent's traits and the chance of it. */
export const BLOOD = { parent: 0.5, from: 8, spread: 6 };
/** What each calling leaves in the body: and what they set out with. */
export const CALLING: Record<string, { traits: Record<string, number>; gear: string[] }> = {
  land: { traits: { constitution: 1, strength: 1 }, gear: [] }, craft: { traits: { strength: 2 }, gear: ['apron'] }, trade: { traits: { charm: 1, intelligence: 1 }, gear: ['good clothes'] },
  arms: { traits: { strength: 1, agility: 1 }, gear: ['sword', 'round shield', 'padded coat'] }, school: { traits: { intelligence: 2 }, gear: ['books', 'writing kit'] }, faith: { traits: { wisdom: 1, willpower: 1 }, gear: ['holy book', 'robe'] }, hunt: { traits: { agility: 1, eyesight: 1 }, gear: ['hunting bow', 'arrows'] },
};

// ---- How long people live ----------------------------------------------------------------------------------------------
/** The chance of dying in a year of no more than being so old. */
export const dies = (age: number): number => (age < 45 ? 0.003 : age < 60 ? 0.012 : age < 70 ? 0.04 : age < 80 ? 0.1 : 0.22);

// ---- The others ---------------------------------------------------------------------------------------------------------
/** Passed over, one who thought no better of the wanderer than this minds it; and comes to say so within so many days. */
export const SORE = { under: 40, comes: [40, 160] as [number, number], share: 0.34, least: 60, tells: 45 };
/** An hour with a parent who has retired: how much of what they knew it teaches, and how near to it one may come that way. */
export const ADVICE = { gives: 0.5, short: 8 };

export const SAID = {
  advice: ['"You are holding it wrong," says {n}. "No. Now you are holding it wrong in a different way. That is better than before."', '"I did that once," says {n}. "I was lucky, and I told everybody that I was good. Do not be lucky. It does not last."', '"Ask me something else," says {n}. "I like being asked."'],
  tell: ['{n} listens to all of it with both eyes shut. "And the horse?" says {n}. You say that the horse was all right.', '"We did not do it like that," says {n}, when you have finished; and then, a good while after: "We should have."'],
  died: ['{n} died in the night, at {a}, without making anything of it. The chair is left where it is.', '{n} is dead, at {a}. People come from a long way off. Most of them owed money, and have brought it.'],
};
