/**
 * The works of a household (docs/design/homestead.md, H6): what is set to brew in a vat, how it comes on
 * with the days, and what else ripens or runs by itself. The works are in game/home/home-works.ts; the oven's,
 * the kiln's and the furnace's own work is recipes (data/recipes). Proposed numbers, to tune in play.
 */
import type { Grade } from '../actors/checks';

export interface Brew {
  id: string;
  name: string;
  /** What goes into the vat (water besides, from a bucket), and what comes out: the item and how many. */
  needs: Record<string, number>;
  gives: string;
  n: number;
  /** Days in the warm till it is ready; and how many it keeps in the vat after that (none: it only betters). */
  days: number;
  keeps?: number;
  /** Cooking against this. */
  dc: number;
  hours: number;
}
const B = (b: Brew): Brew => b;
export const BREWS: Record<string, Brew> = {
  ale: B({ id: 'ale', name: 'ale', needs: { malt: 6, firewood: 2 }, gives: 'ale', n: 6, days: 8, keeps: 60, dc: 15, hours: 4 }),
  mead: B({ id: 'mead', name: 'mead', needs: { honey: 5, firewood: 1 }, gives: 'mead', n: 6, days: 25, dc: 15, hours: 2 }),
  cider: B({ id: 'cider', name: 'cider', needs: { apple: 30 }, gives: 'cider', n: 6, days: 14, keeps: 150, dc: 10, hours: 3 }),
  wine: B({ id: 'wine', name: 'wine', needs: { grape: 16 }, gives: 'wine', n: 5, days: 30, dc: 20, hours: 3 }),
};

/** A brew in a vat: how far it has come (1: ready), and how it was set. */
export interface Vat {
  brew: string;
  at: number;
  grade: Grade;
  over?: number;
}

/** A day in a vat, at a warmth: the yeast works in the warm, slowly in the cool, and sleeps in the cold. */
export function vatDay(v: Vat, tempC: number): void {
  const b = BREWS[v.brew];
  if (v.at >= 1) v.over = (v.over ?? 0) + 1;
  else v.at = Math.min(1, v.at + (tempC >= 10 ? 1 : tempC >= 3 ? 0.4 : 0) / b.days);
}
export const soured = (v: Vat): boolean => v.grade === 'fumble' || (BREWS[v.brew].keeps !== undefined && (v.over ?? 0) > BREWS[v.brew].keeps!);

/** What a brew comes to, by how it was set: how much of it there is, and how good. */
export const BREWED: Record<Grade, { share: number; quality: 'poor' | 'common' | 'fine' }> = {
  fine: { share: 1, quality: 'fine' }, success: { share: 1, quality: 'common' }, near: { share: 1, quality: 'poor' }, fail: { share: 0.6, quality: 'poor' }, fumble: { share: 0, quality: 'poor' },
};

/** The sap a tapped tree gives on a day of thaw after a night of frost, late in the winter (jugs); and what its bucket holds. */
export const SAP_DAY = 1.3, SAP_MOST = 12;
export const sapRuns = (lowC: number, meanC: number, doy: number): boolean => lowC < 0.5 && meanC > -2 && meanC < 9 && doy >= 25 && doy <= 120;
