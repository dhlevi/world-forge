/**
 * Who among the wanderer's company can read and write (from play, 24 December 2026): by their trade, or as people of their means are, and in
 * the tongue of their own people. They read a board out to one who cannot, and write a notice for them (screens/notices.ts,
 * game/story/contracts.ts).
 */
import { hashString } from '@worldforge/core/gen/rng';
import { Skills } from '../../actors/components/index';
import type { PlacedPerson } from '../../worker/protocol';
import type { PlaySession } from '../session';
import { READ_SOME } from './writing';

const LETTERED = /clerk|scribe|scriven|scholar|student|teacher|master|priest|monk|\bnun\b|friar|prior|abb|chaplain|merchant|factor|money|banker|notary|lawyer|physician|surgeon|apothecary|herbalist|alchemist|mage|wizard|librar|steward|bailiff|cartograph|printer|goldsmith|courier|captain|navigator|bard|minstrel/i;
/** In a hundred of the rest, by their means. */
const BY_MEANS: Record<string, number> = { rich: 90, comfortable: 60, middling: 25, poor: 6, destitute: 2 };

/** Whether a person can read and write (always the same person the same way). */
export function lettered(p: Pick<PlacedPerson, 'id' | 'trade' | 'means' | 'age'>): boolean {
  return p.age >= 9 && (LETTERED.test(p.trade) || hashString(`${p.id}#letters`) % 100 < (BY_MEANS[p.means] ?? 10));
}

/** One of those with the wanderer who can read and write the tongue of a people, if any can. */
export function readerWith(s: PlaySession, culture: number | null | undefined): PlacedPerson | null {
  return s.company.following().map((c) => c.p).find((p) => lettered(p) && (culture === null || culture === undefined || p.culture === culture)) ?? null;
}

/** Whether the wanderer can write a notice in the tongue of a people: read well enough to be understood. */
export function writes(sk: Skills | undefined, culture: number | null | undefined): boolean {
  return culture === null || culture === undefined ? !!sk?.literate() : (sk?.reads(culture) ?? 0) >= READ_SOME;
}
