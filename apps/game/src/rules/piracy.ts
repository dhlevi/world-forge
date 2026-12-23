/**
 * Ships met at sea, chased, boarded and taken (docs/design/water.md, W6e): what sorts there are, what they carry and how they
 * fight, how a chase goes, and what a realm puts on a pirate's head. Numbers and words only; the rest is game/water/piracy.ts.
 * Proposed numbers, to tune in play.
 */
import { hashString } from '@worldforge/core/gen/rng';
import type { Hull } from './own-ship';

export type SailKind = 'coaster' | 'trader' | 'pirate' | 'navy';
export interface SailDef {
  /** What she is, seen from far off, and close to. */
  far: string;
  near: string;
  trade: string;
  /** Hands aboard, and their skill at arms: the least and the most. */
  hands: [number, number];
  skill: [number, number];
  /** Her way a day (km). */
  kmDay: number;
  /** One in so many of them a carrack. */
  great: number;
  /** Lots in the hold of a cog (twice that in a carrack), and coin in the chest. */
  lots: [number, number];
  chest: [number, number];
  /** Goes on fighting till no more than this part of her people are left standing. */
  holds: number;
  arms: string[];
}
export const SAILS: Record<SailKind, SailDef> = {
  coaster: { far: 'a small sail, low in the water', near: 'a coaster', trade: 'sailor', hands: [4, 5], skill: [10, 24], kmDay: 115, great: 0, lots: [3, 8], chest: [60, 240], holds: 0.6, arms: ['knife', 'staff', 'hatchet'] },
  trader: { far: 'a broad sail, going steadily', near: 'a merchantman', trade: 'sailor', hands: [6, 9], skill: [14, 32], kmDay: 135, great: 0.35, lots: [8, 18], chest: [250, 1100], holds: 0.35, arms: ['knife', 'spear', 'hatchet', 'staff'] },
  pirate: { far: 'a dark sail, and no flag', near: 'a pirate', trade: 'pirate', hands: [6, 10], skill: [32, 54], kmDay: 150, great: 0, lots: [1, 7], chest: [150, 800], holds: 0.2, arms: ['sword', 'hatchet', 'spear'] },
  navy: { far: 'a tall sail, with a pennant', near: 'a ship of war', trade: 'marine', hands: [9, 13], skill: [38, 56], kmDay: 165, great: 0.4, lots: [0, 0], chest: [80, 300], holds: 0, arms: ['spear', 'sword', 'spear'] },
};

/** The chance of a sail worth telling of in a day at sea; of a small one, a merchantman or a pirate; and of the navy, by the price on one's head, where its realm's ports are nearest. */
export const SIGHT = 0.17, SIGHT_ODDS: [SailKind, number][] = [['coaster', 30], ['trader', 55], ['pirate', 15]];
export const navyChance = (price: number): number => (price <= 0 ? 0 : Math.min(0.25, 0.07 + price / 8000));

// ---- A chase --------------------------------------------------------------------------------------

/** How far off she is as it begins (in hours, or near enough); past so far she is lost. */
export const GAP = 2, LOST = 4;
/** What an hour or two of it does to the gap: by the two ships' way, how well the sails were worked (-1 to 1), and the wind. */
export const gains = (mine: number, hers: number, worked: number, roll: number): number => (mine / hers - 1) * 4 + worked * 0.95 + (roll - 0.5);
/** Cargo over the side, and what it is worth to her. */
export const LIGHTEN = 0.34, LIGHTENS = 1;
/** The part of the purse, and of the cargo, pirates sheer off for. */
export const TRIBUTE = 0.2, TRIBUTE_CARGO = 0.25;
export const gapWords = (gap: number): string => (gap <= 0.8 ? 'near enough to see faces' : gap <= 1.8 ? 'a long bowshot off' : gap <= 3 ? 'a mile off' : 'hull down');

// ---- A prize --------------------------------------------------------------------------------------

/** The hands' part of the coin; what keeping all of it does to them; and what setting on an honest ship does, by nature. */
export const HANDS_SHARE = 0.5, MEAN = -15;
export const MINDS_IT = /Pious|Just|Honest|Generous|Patient|Calm/, LIKES_IT = /Greedy|Cruel|Wrathful|Ambitious/;
export const MINDS = -12, LIKES = 5;
/** What a haven gives for a stolen lot, against the market's price; and for a stolen ship, against a yard's. */
export const FENCE = 0.75, FENCE_SHIP = 0.7;

// ---- The price on a head --------------------------------------------------------------------------

export const PRICE = { coaster: 250, trader: 500, navy: 1500, pirate: 0 } as const, PRICE_DEAD = 150, PRICE_BURNT = 400, PRICE_TRIED = 200;
/** What of the value of what was taken is added. */
export const PRICE_TAKEN = 0.15;
/** A realm forgets so much of it in a day; and a pardon costs so much over it. */
export const FADES = 1.5, PARDON_OVER = 1.5;
/** From this the rope, unless the law is mild; and days in the cells below it. */
export const HANGS = 900, CELL_DAYS = 45;
/** Copper from any harbourmaster for a pirate accounted for. */
export const BOUNTY = 45;
/** Days the word takes to reach a harbour, and to have a ship of one's own seized there. */
export const WORD_DAYS = 5;

// ---- Havens ---------------------------------------------------------------------------------------

/** One in so many of the smaller ports asks no questions. */
export const HAVEN_IN = 9;
export const havenHash = (seed: string, id: string): boolean => hashString(`${seed}#haven#${id}`) % HAVEN_IN === 0;

export const hullOf = (kind: SailKind, r: number): Hull => (r < SAILS[kind].great ? 'carrack' : 'cog');
