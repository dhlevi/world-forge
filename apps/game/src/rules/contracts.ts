/**
 * Work the wanderer posts for others (docs/design/quests.md, Contracts): what may be asked, what it is worth, who would take it, and what
 * they want for it. Numbers and words; the notices themselves are game/story/contracts.ts. Proposed, to tune in play.
 */
import type { Bent, Manner, Rival, Work } from './rivals';

/** Fetch goods; carry some; clear a place out; look for one who has not come back; keep a homestead; or see to work the wanderer has in hand. */
export type Kind = 'fetch' | 'carry' | 'clear' | 'find' | 'guard' | 'pass';

/** What the clerk takes for putting it up (copper); how long a notice stays up (days); and what is kept back of money returned. */
export const CLERK = 2, UP_D = 14, KEPT = 0.1;
/** The most notices of one's own up at once, and the most weight asked for or sent (kg). */
export const MOST = 3, HEAVY = 400;

/** What can be asked for by the load, and how many at the most. */
export const WANTED: { def: string; most: number; step: number }[] = [
  { def: 'log', most: 10, step: 2 }, { def: 'plank', most: 30, step: 5 }, { def: 'pole', most: 20, step: 5 }, { def: 'stone_block', most: 16, step: 4 }, { def: 'firewood', most: 30, step: 5 }, { def: 'clay', most: 40, step: 10 },
  { def: 'fired_brick', most: 48, step: 12 }, { def: 'charcoal', most: 20, step: 5 }, { def: 'hay', most: 60, step: 20 }, { def: 'straw', most: 40, step: 10 }, { def: 'cord', most: 20, step: 5 }, { def: 'herbs', most: 12, step: 3 },
];

/** Who would do each kind of thing, by their bent. */
export const SUITS: Record<Exclude<Kind, 'pass'>, Bent[]> = { fetch: ['runner', 'hunter', 'blade', 'delver'], carry: ['runner', 'blade', 'hunter'], clear: ['blade', 'delver'], find: ['hunter', 'delver', 'blade'], guard: ['blade', 'hunter']};
/** And of work in hand passed on, by what it is. */
export const SUITS_WORK: Record<Work, Bent[]> = { carry: SUITS.carry, clear: SUITS.clear, look: ['hunter', 'delver', 'runner'], hunt: ['blade', 'hunter'] };

/** A day of someone's time (copper); a kilometre there and back takes so much of it; and what danger is worth on top. */
export const DAY_PAY = 14, KM_DAY = 26, DANGER: Record<Work, number> = { carry: 0, look: 12, hunt: 22, clear: 45 };
/** Days a job takes, by how far off it is and what it is. */
export const daysFor = (work: Work, km: number, kg = 0): number => Math.max(0.5, (km * 2) / KM_DAY) + ({ carry: 0, look: 1, hunt: 2, clear: 2 })[work] + kg / 160;
/** What such work commonly pays. */
export const fairFor = (work: Work, days: number, goods = 0): number => Math.max(4, Math.round(days * DAY_PAY + DANGER[work] + goods));
/** What one of them would want for it: by their manner, and what they think of the wanderer (−100 to 100). */
export const asks = (x: Pick<Rival, 'manner' | 'skill'>, fair: number, regard: number): number => Math.round(fair * ({ fair: 0.95, proud: 1.1, greedy: 1.25, grim: 1 } as Record<Manner, number>)[x.manner] * (1 - Math.max(-60, Math.min(60, regard)) / 200));
/** The chance in a day that one who has seen the notice takes it, by the pay against what they would want. */
export const takesIt = (pay: number, want: number): number => (pay >= want * 1.3 ? 0.35 : pay >= want ? 0.22 : pay >= want * 0.8 ? 0.05 : 0);
/** How likely one of a greedy bent, who does not think well of the wanderer, goes off with what they were given to carry. */
export const KEEPS = 0.3;
/** Thieves come to a guarded homestead this much less; robbers likewise. */
export const GUARDED = 0.1;
export const GUARD_DAYS = [7, 14, 28];
/** How the pay looks, in words. */
export const payWord = (pay: number, fair: number): string => (pay < fair * 0.75 ? 'Nobody will look at it.' : pay < fair * 0.95 ? 'It is thin: it may hang there a while.' : pay < fair * 1.3 ? 'It is about what such work pays.' : 'It is more than such work pays: it will not hang long.');
