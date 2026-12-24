/**
 * The homestead in the world (docs/design/homestead.md, H7): how it becomes known, who calls and how
 * often, what the realm takes, and when others come to live by it. Proposed numbers, to tune in play.
 */
import type { Homeland } from '../worker/requests';

/** How open a place is to the world (0.02 the deep wild to 1 by a road at a town's edge): by the nearest settlement and road. */
export function openness(l: Homeland): number {
  const town = l.near ? Math.max(0, 1 - l.near.km / 15) * 0.6 : 0;
  const road = l.roadKm === null ? 0 : l.roadKm <= 0.2 ? 0.4 : l.roadKm <= 0.5 ? 0.3 : l.roadKm <= 1 ? 0.2 : l.roadKm <= 2 ? 0.1 : 0.05;
  return Math.max(0.02, Math.min(1, town + road));
}

/** The most a place so open can come to be known for (0 to 100): one far from everyone stays a secret. */
export const fameMost = (open: number): number => Math.min(100, Math.round(8 + open * 150));
/** What it gains in a day: by how open it is, how much stands there, and who lives by it. */
export const fameDay = (open: number, built: number, neighbours: number): number => open * 1.6 * Math.min(1.75, 0.4 + 0.25 * built) + neighbours * 0.3;
/** How known it is, in words. */
export function fameWord(f: number): string {
  return f < 8 ? 'nobody knows of it' : f < 25 ? 'a few know of it' : f < 50 ? 'known to the folk about' : f < 75 ? 'well known in the country' : 'known to all who pass this way';
}

/** Known less than this, nobody calls. Days between callers, by how known and how open it is. */
export const CALL_FAME = 8;
export const callGap = (fame: number, open: number): number => 2.5 / (0.12 + (fame / 100) * (0.4 + open));
/** Robbers come where it is worth it: this well known, and not again for so many days. */
export const RAID_FAME = 25, RAID_AGAIN_D = 12;

/** The realm's tax: asked once a homestead is this well known and a town of the realm this near (km); twice a year. */
export const TAX_FAME = 35, TAX_KM = 30, TAX_EVERY_D = 182;
/** Days from being due till the collector gives up waiting for one who is away; what a missed call adds; the calls missed that make it a refusal. */
export const TAX_WAIT_D = 10, TAX_LATE = 1.25, TAX_MISSES = 3;
/** The tax (copper): for the hearth, each building, beast, tilled tile and work of the household. */
export const taxOf = (n: { buildings: number; beasts: number; plots: number; works: number }): number => Math.round(12 + 10 * n.buildings + 3 * n.beasts + 0.5 * n.plots + 4 * n.works);
/** Days till the realm's men come for one who refused, and till they come again if beaten off. */
export const MEN_D = [8, 15], MEN_AGAIN_D = 25;

/** Thieves while the wanderer is away: the chance in a day at a place known to all and open to all; how much each neighbour, and a hired hand left there, lowers it. */
export const THIEF_DAY = 0.09, THIEF_GUARD = 0.5, THIEF_GEESE = 0.6, THIEF_BELL = 0.3;

/** Settlers: near settled lands (km), once this well known, one household in so many days; by a notice, wherever it is, sooner. The most households, and how many make a hamlet. */
export const SETTLE_KM = 12, SETTLE_FAME = 40, SETTLE_DAYS = 45, NOTICE_DAYS = 9, NOTICE_FOR = 40, NOTICE_COST = 5, NEIGHBOURS_MOST = 4, HAMLET = 3;

/**
 * What a hamlet makes in common, at the wanderer's cost (copper) and by its own hands (days): a well (and with it room for more
 * households), a mill, and a bell to call them together. And what each household puts in the box for the place, each month (the more
 * with a mill), and the most it holds.
 */
export type CommonId = 'well' | 'mill' | 'bell';
export const COMMONS: Record<CommonId, { id: CommonId; name: string; object: string; cost: number; days: number; about: string }> = {
  well: { id: 'well', name: 'well', object: 'well', cost: 90, days: 9, about: 'Sweet water for every house, and for the gardens and beasts near it. With a well, the place has room for more households.' },
  mill: { id: 'mill', name: 'hand mill', object: 'millstone', cost: 120, days: 7, about: 'A pair of dressed stones for all to grind at, you among them. Each house puts more in the box for it.' },
  bell: { id: 'bell', name: 'watch bell', object: 'ferry_bell', cost: 70, days: 4, about: 'A bell on a post, for whoever sees trouble first. Thieves and robbers think twice about a place that wakes all at once.' },
};
export const NEIGHBOURS_WELL = 7, DUES = 6, DUES_MILL = 1.5, DUES_EVERY_D = 30, BOX_MOST = 400;
/** Days a new household camps on its ground before its house stands, and before its byre and field do. */
export const HOUSE_D = 12, LAND_D = 45;
