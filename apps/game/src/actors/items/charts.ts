/**
 * Maps drawn, bought and sold (docs/design/navigation.md, Making maps; backlog N63): their three sorts, what each takes and is worth, and the
 * ground one shows, kept as runs of the travel map's cells (game/discovery.ts). game/travel/survey.ts has the surveying and the drawing.
 * Proposed numbers, to tune in play.
 */
import { kmBetween } from '../../util';

export type MapKind = 'simple' | 'travellers' | 'detailed';

/** What a map shows: how far about where, how true it is (0 to 100), when it was drawn, and the ground on it (none told till it is opened: one bought or found). */
export interface Chart {
  k: MapKind;
  lon: number;
  lat: number;
  km: number;
  acc: number;
  /** Where, in words ("Onson"). */
  of: string;
  t: number;
  cover?: string;
  opened?: boolean;
}
export interface MapDef {
  name: string;
  /** What it is called, of a place. */
  title: (of: string) => string;
  km: number;
  /** So much ground surveyed (km²) before there is enough to draw; and what a full one has. */
  need: number;
  full: number;
  sheets: number;
  hours: number;
  dc: number;
  worth: number;
  /** What the guild thinks of being given one. */
  regard: number;
}
export const MAPS: Record<MapKind, MapDef> = {
  simple: { name: 'a simple map', title: (of) => `map of the country about ${of}`, km: 10, need: 80, full: 250, sheets: 1, hours: 2, dc: 25, worth: 40, regard: 4 },
  travellers: { name: 'a traveller\'s map', title: (of) => `traveller's map of the roads about ${of}`, km: 60, need: 250, full: 1500, sheets: 2, hours: 6, dc: 40, worth: 140, regard: 10 },
  detailed: { name: 'a detailed map', title: (of) => `detailed map of the land about ${of}`, km: 30, need: 700, full: 2200, sheets: 3, hours: 14, dc: 55, worth: 450, regard: 22 },
};
export const MAP_KINDS = Object.keys(MAPS) as MapKind[];

/** How much longer the way takes, surveying it: at no Cartography, and the least it comes to. */
export const surveySlow = (skill: number): number => Math.max(0.15, 0.5 - skill * 0.005);
/** How much of what is seen can be set down (a share of the sight). */
export const surveyReach = (skill: number): number => Math.min(1, 0.55 + skill * 0.006);
/** How true an hour's surveying is, by the skill and how it went. */
export const surveyTrue = (skill: number, margin: number): number => Math.max(5, Math.min(100, Math.round(28 + skill * 0.7 + Math.max(-15, Math.min(20, margin * 0.5)))));
/** How true a map is: by what was set down on the way, and by the hand that draws it. */
export const drawTrue = (surveyed: number, skill: number, margin: number): number => Math.max(5, Math.min(100, Math.round(surveyed * 0.65 + (30 + skill * 0.7 + Math.max(-20, Math.min(20, margin * 0.5))) * 0.35)));
/** The country it lies in, unseen: a found map is of somewhere so far off (km), and so true. */
export const OLD = { km: [15, 60] as [number, number], acc: 42 };
/** A copy bought: how true, by who sells it. */
export const BOUGHT = { guild: [70, 95] as [number, number], library: [55, 85] as [number, number], market: [35, 65] as [number, number] };
/** The same ground sold twice in a town, or given twice to a guild, is worth this much of it. */
export const STALE = 0.15;
/** A map wanted of a place must have its middle within so far of it (km). */
export const WANTED_KM = 8;

export const trueWords = (acc: number): string => (acc >= 85 ? 'as true as a map can be' : acc >= 65 ? 'a good, true map' : acc >= 45 ? 'true enough to go by' : acc >= 28 ? 'rough, with gaps in it' : 'more hope than map');
export const qualityOf = (acc: number): 'poor' | 'common' | 'fine' | 'masterwork' => (acc < 35 ? 'poor' : acc < 65 ? 'common' : acc < 88 ? 'fine' : 'masterwork');
/** What it is worth (copper): by its sort, how true it is, and how much is on it. */
export const chartWorth = (c: Chart, km2: number): number => Math.max(2, Math.round(MAPS[c.k].worth * (0.3 + c.acc / 100) * Math.max(0.35, Math.min(1.25, km2 / (MAPS[c.k].full * 0.8)))));
/** Whether two maps are of the same ground, near enough. */
export const sameGround = (a: Pick<Chart, 'k' | 'lon' | 'lat'>, b: Pick<Chart, 'k' | 'lon' | 'lat'>, km: number): boolean => a.k === b.k && km < MAPS[a.k].km * 0.6;

/** Whether a map is of the sort wanted, or a greater, and of the place. */
export const answers = (c: Chart | undefined, want: { k: MapKind; lon: number; lat: number }): boolean => !!c && MAPS[c.k].worth >= MAPS[want.k].worth && kmBetween(c.lon, c.lat, want.lon, want.lat) <= WANTED_KM;

// ---- The ground on it ----------------------------------------------------------------------------------------

/** The cells of a round piece of ground, row by row, as the lengths of its runs off and on it by turns. */
export function packCells(on: (dx: number, dy: number) => boolean, r: number): string {
  const runs: number[] = [];
  let state = false, n = 0;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const v = dx * dx + dy * dy <= r * r + 0.5 && on(dx, dy);
    if (v === state) n++;
    else {
      runs.push(n);
      state = v;
      n = 1;
    }
  }
  if (state) runs.push(n);
  return `${r}:${runs.map((x) => x.toString(36)).join('.')}`;
}
export function unpackCells(s: string): [number, number][] {
  const [head, body] = s.split(':'), r = Number(head), w = 2 * r + 1, out: [number, number][] = [];
  let i = 0, state = false;
  for (const x of body ? body.split('.') : []) {
    const n = parseInt(x, 36);
    if (state) for (let k = i; k < i + n; k++) out.push([(k % w) - r, Math.floor(k / w) - r]);
    i += n;
    state = !state;
  }
  return out;
}
/** How many cells are on it. */
export const countCells = (s: string | undefined): number => (s?.split(':')[1] ?? '').split('.').reduce((n, x, i) => n + (i % 2 && x ? parseInt(x, 36) : 0), 0);
