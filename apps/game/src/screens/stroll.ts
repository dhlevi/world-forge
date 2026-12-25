/**
 * A walk across a town in the city view (docs/backlog.md, I4): the party's marker goes from where
 * it stands to a place, a game minute at a time, while the clock runs, along the streets where the
 * plan has them (game/travel/streets.ts), else straight. The pace says how many game minutes pass in a
 * second of play; the walk can be stopped or finished at once.
 */
import { along } from '../game/travel/streets';

export interface LonLat {
  lon: number;
  lat: number;
}

/** How fast the clock runs while walking: game minutes for each second of play. */
export const PACES = [
  { id: 'slow', label: 'Slow', perSecond: 2 },
  { id: 'steady', label: 'Steady', perSecond: 6 },
  { id: 'brisk', label: 'Brisk', perSecond: 20 },
] as const;
export type PaceId = (typeof PACES)[number]['id'];

export function perSecond(pace: PaceId): number {
  return PACES.find((p) => p.id === pace)?.perSecond ?? 6;
}

export class Stroll {
  /** Minutes walked so far. */
  done = 0;

  constructor(
    readonly from: LonLat,
    readonly to: LonLat,
    /** Minutes the whole walk takes. */
    readonly minutes: number,
    /** The way, along the streets (from the start to the end); none: straight. */
    readonly path: readonly LonLat[] = [],
  ) {}

  /** Walks on by up to `min` minutes; gives the minutes walked. */
  step(min: number): number {
    const m = Math.max(0, Math.min(min, this.minutes - this.done));
    this.done += m;
    return m;
  }

  /** Walks the rest of the way; gives the minutes walked. */
  finish(): number {
    return this.step(Infinity);
  }

  get finished(): boolean {
    return this.done >= this.minutes;
  }

  /** How far along the walk is (0 to 1). */
  get share(): number {
    return this.minutes > 0 ? Math.min(1, this.done / this.minutes) : 1;
  }

  /** Where the party is now: so far along the streets, or the straight line. */
  get at(): LonLat {
    const f = this.share;
    if (this.path.length > 1) {
      const [lon, lat] = along(this.path.map((p) => [p.lon, p.lat] as [number, number]), f);
      return { lon, lat };
    }
    return { lon: this.from.lon + (this.to.lon - this.from.lon) * f, lat: this.from.lat + (this.to.lat - this.from.lat) * f };
  }

  /** The way still to walk, from where the party is (for drawing it). */
  ahead(): LonLat[] {
    if (this.path.length < 2) return [this.at, this.to];
    const pts = this.path.map((p) => [p.lon, p.lat] as [number, number]);
    let m = 0, total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], (pts[i][1] - pts[i - 1][1]) * 1.5);
    const want = this.share * total, out: LonLat[] = [this.at];
    for (let i = 1; i < pts.length; i++) {
      m += Math.hypot(pts[i][0] - pts[i - 1][0], (pts[i][1] - pts[i - 1][1]) * 1.5);
      if (m > want) out.push(this.path[i]);
    }
    return out;
  }
}
