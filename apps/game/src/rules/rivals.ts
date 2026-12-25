/**
 * Others in the trade (docs/design/quests.md, Rivals): the adventurers who want the same work as the wanderer, one or two to a town and
 * more to a city. Who they are is worked out from the world's seed, the same each time; what they are at, and what has passed between
 * them and the wanderer, is kept by game/story/rivals.ts. Proposed numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { personName } from '@worldforge/core/lore/names';

/** What they are good for: fighting, the hunt, old places, the road. */
export type Bent = 'blade' | 'hunter' | 'delver' | 'runner';
/** How they take to another in the trade. */
export type Manner = 'fair' | 'proud' | 'greedy' | 'grim';
/** What a job of work asks. */
export type Work = 'hunt' | 'clear' | 'look' | 'carry';

export interface Rival {
  id: string;
  name: string;
  given: string;
  /** What they are called, besides ("the Kestrel"). */
  by: string;
  female: boolean;
  age: number;
  bent: Bent;
  manner: Manner;
  skill: number;
  /** How many go with them. */
  band: number;
}

/** Those to a town and to a city; how near they work (km), and how far one is looked for when there are few; the most about a place. */
export const SEATS: Record<string, number> = { city: 3, town: 2 }, ABOUT_KM = 80, FAR_KM = 220, ABOUT_MOST = 6, ABOUT_LEAST = 3;

export const BENTS: Record<Bent, { trade: string; word: string; does: Work[]; gear: string[] }> = {
  blade: { trade: 'sellsword', word: 'a sword for whoever pays', does: ['hunt', 'clear'], gear: ['sword', 'round_shield', 'padded_coat'] },
  hunter: { trade: 'hunter', word: 'a hunter of beasts, and of what is not quite a beast', does: ['hunt', 'look'], gear: ['spear', 'knife', 'leather_jerkin'] },
  delver: { trade: 'delver', word: 'one who goes into old places, and mostly comes out', does: ['look', 'clear'], gear: ['axe', 'lantern', 'rope'] },
  runner: { trade: 'courier', word: 'quick on the road, and closed about what is carried', does: ['carry', 'look'], gear: ['staff', 'dagger', 'waterskin'] },
};
export const MANNERS: Record<Manner, string> = { fair: 'fair in their dealings', proud: 'proud, and a bad loser', greedy: 'in it for the money', grim: 'not one to cross' };
const BY: Record<Bent, string[]> = {
  blade: ['Longshanks', 'the Anvil', 'Quick-to-Dinner', 'Halfhelm', 'the Tall', 'Threepenny', 'Doorpost', 'the Loud', 'Sunday', 'Both-Hands', 'the Miller'],
  hunter: ['the Kestrel', 'Burrs', 'Soft-Foot', 'the Heron', 'Thornhand', 'Early', 'Downwind', 'the Stoat', 'Nine-Fingers', 'Bracken', 'the Quiet'],
  delver: ['Lampblack', 'the Mole', 'Dusty', 'Twice-Buried', 'Cobweb', 'Candle-End', 'Mind-the-Step', 'the Wick', 'Rubble', 'Third-Door', 'the Sexton'],
  runner: ['Weather-or-No', 'Mudlark', 'the Swift', 'Holes-in-Shoes', 'Yesterday', 'the Hare', 'No-Answer', 'Milestones', 'the Draught', 'Over-the-Hill', 'Sealing-Wax'],
};

export function rivalOf(seed: string, home: string, k: number, gen: number, culture: number): Rival {
  const id = `adv:${home}:${k}:${gen}`, r = mulberry32(hashString(`${seed}#${id}`)), pick = <T>(l: readonly T[]): T => l[Math.floor(r() * l.length) % l.length];
  const bent = pick(['blade', 'hunter', 'delver', 'runner', 'blade', 'delver'] as const), manner = pick(['fair', 'fair', 'proud', 'greedy', 'grim'] as const), female = r() < 0.4, n = personName(culture, female, r);
  return { id, name: n.full, given: n.given, by: pick(BY[bent]), female, age: 20 + Math.floor(r() * 25), bent, manner, skill: 30 + Math.floor(r() * 36), band: r() < 0.55 ? 1 : r() < 0.7 ? 2 : 3 };
}

// ---- What becomes of a job --------------------------------------------------------------------------

/** Of the notices fit for them, the part that is open to all comers, and the part someone takes; and how much more an open one pays. */
export const OPEN = 0.4, TAKEN = 0.5, OPEN_PAYS = 1.25;
/** Days each kind of work takes them (the least, and as many again). */
export const TAKES_D: Record<Work, [number, number]> = { hunt: [2, 4], clear: [3, 4], look: [2, 3], carry: [1, 3] };
/** How hard a job is for them: by its kind, and by what is offered for it (nobody pays well for easy work). */
export const hardness = (work: Work, pay: number): number => (work === 'carry' ? 8 : ({ hunt: 26, clear: 38, look: 24 })[work] + Math.min(40, pay / 4));
export type End = 'done' | 'failed' | 'lost';
/** How it goes: done; come back without; or not come back. */
export function endOf(x: Rival, work: Work, pay: number, r: () => number): End {
  const p = Math.min(0.92, Math.max(0.12, 0.55 + (x.skill + 8 * (x.band - 1) - hardness(work, pay)) / 70));
  if (r() < p) return 'done';
  return work !== 'carry' && r() < 0.45 ? 'lost' : 'failed';
}
/** Days one who failed licks their wounds; days one who is lost lies hurt before they die; and before a dead one's place is taken (the least, and as many again). */
export const MENDS_D = 8, LIES_D = 5, EMPTY_D = 40;
/** How near the place a lost one is found, or one at work met (m). */
export const FOUND_M = 350;

// ---- Between them and the wanderer ------------------------------------------------------------------

/** A wager on who brings it in first (copper); what the one who stands aside wants of the pay; and the days a false trail costs. */
export const WAGER = 20, ASIDE = 0.5, MISLED_D = 4;
/** What they must think of the wanderer to go in with them, by their manner; and to be hired. */
export const JOINS: Record<Manner, number> = { fair: -5, greedy: 0, proud: 12, grim: 8 }, HIRES = 0;
/** What is offered for a day of them. */
export const dayWage = (x: Pick<Rival, 'skill'>): number => 24 + Math.round((x.skill - 30) * 0.6);
