/**
 * Small helpers used across the game, with no dependencies of their own but the core's
 * deterministic maths (so that anything may import them without pulling in more).
 */
import { DMath } from '@worldforge/core/dmath';

// Words in a sentence, as the core has them.
export { an, cap, listAnd, ordinalEnd, spoken } from '@worldforge/core/lang/text';

/** An hour and a day of the game's time (s). */
export const HOUR = 3600, DAY = 86400;

/** A number in words, to ten ("no", "one"... "ten"); more in figures. */
export const numWord = (n: number): string => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] ?? String(n);

/** A number held between two bounds. */
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const SHORT = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/** The point of the compass nearest a bearing (degrees clockwise from north): "north-east", or "NE" short. */
export function compassWord(deg: number, short = false): string {
  const i = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return (short ? SHORT : POINTS)[i];
}

/** The bearing (degrees clockwise from north) of an offset east and north. */
export function bearing(east: number, north: number): number {
  return (((Math.atan2(east, north) * 180) / Math.PI) + 360) % 360;
}

/** One step of a saved stream of random numbers (mulberry32): the next state, and a number in [0, 1). */
export function diceStep(state: number): [number, number] {
  let s = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  s |= 0;
  return [s, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}

/** A small string hash (FNV-1a), for seeding a stream from a name. */
export function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h | 0;
}

/** A hash of a map position (and a salt), for choices that must stay the same at a place: variants, decorations. */
export function hash2(x: number, y: number, salt = 0): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(salt, 0x1b873593);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 12)) >>> 0;
}

/**
 * A stream of random numbers whose state is kept (and saved), so that a game replays the same:
 * the same save, the same rolls.
 */
export class Dice {
  constructor(public state: number) {}
  /** A number in [0, 1). */
  random(): number {
    const [s, r] = diceStep(this.state);
    this.state = s;
    return r;
  }
}

/** The distance between a tile and another in steps, diagonals counting as one (Chebyshev). */
export const cheb = (a: { x: number; y: number }, x: number, y: number): number => Math.max(Math.abs(a.x - x), Math.abs(a.y - y));

/** The same between two points given by their coordinates. */
export const chebXY = (ax: number, ay: number, bx: number, by: number): number => Math.max(Math.abs(ax - bx), Math.abs(ay - by));

/** One of a list, by a random number source. */
export const pickOf = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length) % xs.length];

/** An hour of the day as a clock has it: 13.5 is "13:30". */
export const hhmm = (h: number): string => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;

/**
 * Kilometres in a degree of longitude and of latitude about a latitude: the one local projection
 * that every distance by longitude and latitude in the game uses (`kmBetween`, and the deep's travel
 * map: components/DeepView.vue).
 */
export function kmPerDeg(lat: number): { lon: number; lat: number } {
  return { lon: 111.32 * DMath.cos((lat * Math.PI) / 180), lat: 110.57 };
}

/**
 * Km between two places by longitude and latitude, reckoned flat across them (the longitude's wrap
 * at the date line minded): close enough for the distances of a region, the few hundred km the game
 * looks about; for the world over, the core's great circle (`gen/grid.ts`, `distKm`).
 */
export function kmBetween(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dl = ((((lon2 - lon1) % 360) + 540) % 360) - 180;
  // (The core's deterministic maths: the same on every engine, for the economy's seeded baseline;
  // docs/architecture.md, Determinism.)
  const k = kmPerDeg((lat1 + lat2) / 2);
  return DMath.hypot2(dl * k.lon, (lat2 - lat1) * k.lat);
}

/**
 * Places kept by where they are, in cells of a degree, to find those near a point without looking
 * at every one (the markets of a world: some 8,700).
 */
export class PlaceGrid<T extends { lon: number; lat: number }> {
  private cells = new Map<number, T[]>();

  constructor(items: Iterable<T>) {
    for (const t of items) this.add(t);
  }

  private key(i: number, j: number): number {
    return (((i % 360) + 360) % 360) * 1000 + (j + 200);
  }

  add(t: T): void {
    const k = this.key(Math.floor(t.lon), Math.floor(t.lat));
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = []));
    c.push(t);
  }

  /** Those within `km` of a point, with their distances (in no order). */
  near(lon: number, lat: number, km: number): { t: T; km: number }[] {
    const dj = Math.ceil(km / 110), di = Math.ceil(km / Math.max(1, 111.32 * Math.cos((Math.min(89, Math.abs(lat)) * Math.PI) / 180)));
    const out: { t: T; km: number }[] = [];
    const i0 = Math.floor(lon), j0 = Math.floor(lat);
    for (let j = j0 - dj; j <= j0 + dj; j++) for (let i = i0 - Math.min(180, di); i <= i0 + Math.min(180, di); i++) {
      for (const t of this.cells.get(this.key(i, j)) ?? []) {
        const d = kmBetween(lon, lat, t.lon, t.lat);
        if (d <= km) out.push({ t, km: d });
      }
    }
    return out;
  }

  /** The nearest within `km` that passes a test, if any. */
  nearest(lon: number, lat: number, km: number, test: (t: T) => boolean = () => true): T | undefined {
    let best: T | undefined, bd = Infinity;
    for (const x of this.near(lon, lat, km)) if (x.km < bd && test(x.t)) {
      bd = x.km;
      best = x.t;
    }
    return best;
  }
}
