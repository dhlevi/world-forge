/**
 * Courting, marrying, and staying married (docs/design/values.md, stage 2; game/home/marriage.ts): what warms someone, what a marriage can bear, and
 * what is said. Grown people only. Numbers and words; proposed numbers, to tune in play.
 */
import { VALUES, type Values } from './values';

/** How alike two people are in what they hold to (0 to 1). Glory and gain are left out: a house wants only one of each. */
export function alike(a: Values, b: Values): number {
  const on = VALUES.filter((k) => k !== 'glory' && k !== 'gain');
  return Math.max(0, 1 - on.reduce((t, k) => t + Math.abs(a[k] - b[k]), 0) / on.length / 90);
}

// ---- Courting --------------------------------------------------------------------------------------------------
/** What an hour's talk, a walk of an evening and a gift are worth, at the least; what being drawn, and being alike, add. Warmth is 0 to 100. */
export const WARM = { talk: 2, walk: 3, gift: 2, drawn: 5, alike: 4, giftMost: 7, fades: 0.4, after: 10 };
/** How a talk went. */
export const WENT = { fine: 1.5, ok: 1, fail: 0.3, fumble: -0.8 } as const;
/** To be asked; what a rich house wants besides; and what they must think of one. */
export const ASKS = { warm: 65, rich: 15, regard: 30, refused: -8, again: 10 };
/** What a gift is worth to them, by what they have: a silver ring is a good deal to a washerwoman. */
export const GIFT_FOR: Record<string, number> = { destitute: 3, poor: 6, middling: 14, comfortable: 30, rich: 70 };
export const warmWord = (v: number, she: string): string => (v >= 80 ? `${she} has stopped pretending to be passing by.` : v >= 65 ? `${she} looks for you, when you are late.` : v >= 40 ? `${she} is glad when it is you.` : v >= 15 ? `${she} knows your step.` : `${she} is polite.`);
export const WED_FEE = 40;

// ---- A marriage -----------------------------------------------------------------------------------------------------
/** What weighs on it (0 to 100): at what it is quarrelled over, when they say so plainly, and when they go. */
export const STRAIN = { quarrel: 35, warns: 62, parts: 85 };
/** Days apart borne well; each of loyalty adds a little. */
export const PATIENCE = 12, LOYAL_DAYS = 0.15;
/** What each day does: together; apart too long; with nothing in the jar; and by how little alike they are. */
export const DAILY = { together: -1.6, apart: 1, bare: 0.4, unlike: 0.5, left: -0.8 };
/** What is done about it: an evening in, a gift, sorry said well (or not), a word kept or broken. */
export const MENDS = { evening: -6, gift: -5, sorry: -16, sorryBad: 3, kept: -15, broken: 20 };
/** How much a thing the other has done weighs, by what they make of it (rules/values.ts): seen, or only heard of; and when it is over a line. */
export const DEEDS_WEIGH = { seen: 0.7, heard: 0.45, line: 22 };
export const PROMISE_D = 30, LETTER_D = 12, SORRY_D = 3;
/** Someone else: after so many days apart, with so much strain, for one no truer than this; the chance each day; and, once back, of its being seen. */
export const OTHER = { days: 24, strain: 35, loyalty: 30, day: 0.035, seen: 0.2, found: 30 };
/** One's own straying: found out in the same town, or from further off; what it does; and owned to first. */
export const STRAYED = { near: 0.45, far: 0.12, found: 38, owned: 18 };
/** Lived apart so long, it is over. Before that it may be mended, if it is asked for, after so many days. */
export const APART_D = 60, BACK_D = 7;
/** What a house puts by in a day (copper), and the most it keeps. */
export const PUTS_BY = 2, JAR = 600;
export const strainWord = (v: number): string => (v >= STRAIN.warns ? 'You are two people in a house, and it has become a small house.' : v >= STRAIN.quarrel ? 'There is something that neither of you is saying.' : v >= 15 ? 'It is well enough. It could do with an evening.' : 'It is good. You are a little surprised by how good.');

/** What they quarrel over, by what weighs most. */
export type Over = 'away' | 'deeds' | 'bare' | 'unlike' | 'strayed';
export const QUARREL: Record<Over, string[]> = {
  away: ['"I set two places," {n} says. "I have set two places every night. I want you to know how many nights."', '"The neighbours ask after you," says {n}. "I have started making things up. You were killed by a bear, in one."'],
  deeds: ['"They told me at the well what you did," says {n}. "I said that it must have been somebody else. I said it quite loudly."', '"I know what you did," says {n}. "I am not asking. I am only telling you that I know."'],
  bare: ['{n} turns the jar over on the table. A button comes out. "That," says {n}, "is the button."', '"We ate the seed barley," says {n}. "I thought you would like to be told."'],
  unlike: ['You quarrel about the right way to shut a door. It takes two hours. It is not about the door.', '"Do you believe that?" says {n}. "Do you really? I have been married to you all this time, and I thought that you were joking."'],
  strayed: ['"Was it somebody I know?" says {n}, with great interest, and goes on cutting the bread, very thin.'],
};
export const WARNS = '"I am going to say this once, and I have practised it," says {n}. "I do not think that I can do this for much longer. That was it. I had it longer."';
/** Letters, by how it is. */
export const LETTERS: [number, string[]][] = [
  [STRAIN.warns, ['"I am well. The roof is well. I do not know what else you would like to hear about."', '"Do not hurry." It is underlined.']],
  [STRAIN.quarrel, ['"It rained. I mended the gate. Somebody asked if I was a widow, and I had to think."', '"Come home when you have finished whatever it is. You did tell me. I have forgotten what it was."']],
  [0, ['"The hen has got into the house and will not say how. I have given her your chair. Come home and argue with her."', '"Nothing has happened here, and I have written four pages about it. They are enclosed. I miss you."', '"I have moved the table, and moved it back. Come home soon, or I shall start on the walls."']],
];
export const fill = (t: string, n: string): string => t.replaceAll('{n}', n);
