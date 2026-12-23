/**
 * A ship of one's own (docs/design/water.md, W6c): the three that are built, what they cost, carry and need, how they wear, and
 * what a harbour asks (her crew: rules/crew.ts). Numbers and words only; the rest is game/water/ships.ts. Proposed numbers, to tune in play.
 */
import type { ShipKind } from './ship';

export type Hull = 'boat' | 'cog' | 'carrack';
export interface HullDef {
  name: string;
  /** The plan of her deck (rules/ship.ts), and whether she keeps to the rivers. */
  plan: ShipKind;
  river: boolean;
  price: number;
  /** Lots of cargo in her hold. */
  hold: number;
  /** Her way a day at sea (km), sound and well manned. */
  kmDay: number;
  /** Harbour dues a day (copper). */
  due: number;
  /** The least place that has a yard for her. */
  yard: 'town' | 'city';
  about: string;
}
export const HULLS: Record<Hull, HullDef> = {
  boat: { name: 'riverboat', plan: 'river', river: true, price: 3500, hold: 8, kmDay: 0, due: 2, yard: 'town', about: 'for the rivers, and not a yard beyond them' },
  cog: { name: 'cog', plan: 'ship', river: false, price: 12000, hold: 30, kmDay: 140, due: 6, yard: 'town', about: 'round-bellied, forgiving, and slow to take offence' },
  carrack: { name: 'carrack', plan: 'carrack', river: false, price: 36000, hold: 80, kmDay: 170, due: 14, yard: 'city', about: 'three masts, and room below for a small town' },
};

/** How a hull holds up: a day's wear at sea, a storm's (the least and the most) with the wanderer's hand in it or without, and the state in words. */
export const WEAR_DAY = 0.003, STORM = { helped: [0.01, 0.07], not: [0.04, 0.16] } as const;
export const soundWords = (v: number): string => (v >= 0.95 ? 'sound' : v >= 0.75 ? 'weathered' : v >= 0.5 ? 'strained: she takes water' : v >= 0.25 ? 'leaking badly' : 'hardly afloat');
/** What is left of her way, by her state. */
export const wayOf = (sound: number): number => 0.5 + 0.5 * Math.max(0, Math.min(1, sound));
/** Mending her at a yard: a part of her price for the whole of her, and the days; what a yard gives for her. */
export const MEND = 0.35, MEND_DAYS = 5, RESALE = 0.5;
export const mendCost = (h: Hull, sound: number): number => Math.ceil(HULLS[h].price * MEND * (1 - sound));

/** How far off one can row out to her, or ashore from her (km), and the time it takes (s a km, and to get the boat over the side). */
export const ROW_KM = 12, ROW_S_KM = 900, ROW_S = 600;
/** Ports told of, for a course (km). */
export const COURSE_KM = 1500;
