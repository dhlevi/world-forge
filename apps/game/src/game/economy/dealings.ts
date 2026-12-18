/**
 * How the day's dealings at each place went (docs/design/economy.md, E1 and E5): the Trading check
 * that sets a stall's prices for the day, and the Persuasion check at a place, made once a day at
 * each place and holding until the next. Saved with the game (`economy.dealings`), so a reload does
 * not roll them again; only today's are kept.
 */
import type { Grade } from '../../actors/checks';

/** Today's dealings as saved: the day, and the grade of each check by "place|kind". */
export interface DealingsData {
  day: number;
  grades: Record<string, Grade>;
}

const GRADES = new Set<string>(['fine', 'success', 'near', 'fail', 'fumble']);

export class Dealings {
  private day = -1;
  private grades = new Map<string, Grade>();

  /** The day now (game seconds to days), clearing yesterday's dealings when it turns. */
  private today(now: number): number {
    const d = Math.floor(now / 86400);
    if (d !== this.day) {
      this.day = d;
      this.grades.clear();
    }
    return d;
  }

  /** The grade of a check made today at a place (kind: 'trading', 'persuasion'), if made. */
  get(now: number, placeId: string, kind: string): Grade | undefined {
    this.today(now);
    return this.grades.get(`${placeId}|${kind}`);
  }

  /** Records today's check at a place. */
  set(now: number, placeId: string, kind: string, g: Grade): void {
    this.today(now);
    this.grades.set(`${placeId}|${kind}`, g);
  }

  /** The grade of today's check at a place, made now by `roll` if not yet made. */
  once(now: number, placeId: string, kind: string, roll: () => Grade): Grade {
    let g = this.get(now, placeId, kind);
    if (!g) {
      g = roll();
      this.set(now, placeId, kind, g);
    }
    return g;
  }

  export(): DealingsData {
    return { day: this.day, grades: Object.fromEntries(this.grades) };
  }

  import(d: DealingsData | undefined): void {
    this.grades.clear();
    this.day = d?.day ?? -1;
    for (const [k, g] of Object.entries(d?.grades ?? {})) if (GRADES.has(g)) this.grades.set(k, g);
  }
}
