/**
 * The endless dungeons (D5, 9 December 2026: docs/design/dungeons.md; core dungeons/kinds.ts,
 * `endlessLevels`; local/chunk.ts, `setEndless`), in play. Part of the session (game/session.ts).
 *
 * - **A visit:** from going down the stair on the surface to coming back up it. Each visit the
 *   dungeon is made anew (a new seed), and what was left in it, and what was changed in it, is lost
 *   to it: the levels and what lies on them are cleared before the wanderer goes down.
 * - **No bottom:** the levels are laid from two above the wanderer's to five below; as they go down
 *   (or up) the levels laid follow them, and those they stand on stay as they were.
 * - **Deeper is harder and richer:** the levels' kinds by depth (crypts and cellars near the top,
 *   caverns deep), what lives in them (worker/fauna.ts), and the treasure (dungeons/key.ts).
 * - **The deepest reached** at each is remembered, and said when it is passed; the city near it
 *   keeps a tally of the deepest any have gone and come back (game/town/gossip.ts).
 */
import { hashString } from '@worldforge/core/gen/rng';
import type { EndlessSite } from '../../worker/protocol';
import { background } from '../../app/errors';
import type { PlaySession } from '../session';

/** Levels laid above the wanderer's, and below it (from 0: the first level). */
const ABOVE = 2, BELOW = 5;
/** How far round the way in (tiles) the dungeon's levels may reach, for what is cleared. */
const REACH = 90;

interface Visit {
  site: string;
  /** The tile of its way in. */
  ex: number;
  ey: number;
  visit: number;
  from: number;
  to: number;
  since: number;
  /** Been below on this visit (the visit is over only once they come up again). */
  below?: boolean;
}
export interface EndlessRecord {
  visits: number;
  deepest: number;
}
export interface EndlessData {
  sites?: Record<string, EndlessRecord>;
  current?: Visit | null;
}

/** The deepest any have gone in an endless dungeon and come back, as its city tells it (fixed for the place). */
export function cityRecord(name: string): number {
  return 9 + (hashString(`endless#${name}`) % 14);
}

export class Endless {
  /** The endless dungeons of the world (asked of the worker once). */
  sites: EndlessSite[] = [];
  private records = new Map<string, EndlessRecord>();
  private current: Visit | null = null;
  /** A making in hand (the wanderer waits on it). */
  private busy = false;

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** Asks the worker where the endless dungeons are. */
  load(): void {
    const w = this.s.world.endless;
    if (!w) return;
    background(w().then((r) => void (this.sites = r.sites)), 'the endless dungeons');
  }

  /** The endless dungeon whose way in is at a tile, if any. */
  siteAt(x: number, y: number): EndlessSite | undefined {
    return this.sites.find((e) => e.x === x && e.y === y);
  }

  /** The record of an endless dungeon (visits, deepest level reached). */
  record(id: string): EndlessRecord {
    let r = this.records.get(id);
    if (!r) this.records.set(id, (r = { visits: 0, deepest: 0 }));
    return r;
  }

  /** The level (from 1) the wanderer is on in an endless dungeon, if they are in one. */
  depth(): number | null {
    const v = this.current, e = v && this.sites.find((x) => x.id === v.site);
    if (!e || this.g.z === null) return null;
    return e.z0 - this.g.z + 1;
  }

  /**
   * Before a way is taken (game/game.ts, `beforeWay`): going down an endless dungeon's stair from the
   * surface begins a visit, the dungeon made anew first; the wanderer goes down when it is ready.
   * Returns whether the way is held for it.
   */
  beforeWay(x: number, y: number, up: boolean): boolean {
    const g = this.g;
    if (up || g.z !== null || this.busy) return this.busy;
    const e = this.siteAt(x, y);
    if (!e) return false;
    const rec = this.record(e.id);
    rec.visits++;
    this.current = { site: e.id, ex: e.x, ey: e.y, visit: rec.visits, from: 0, to: BELOW, since: g.time };
    g.say(rec.visits === 1
      ? `The stair of ${e.name} goes down into the dark. It is said to have no bottom, and to be other each time it is taken.`
      : `You go down ${e.name} again. The stair is not the one you remember: the dungeon below is made anew.${rec.deepest ? ` The deepest you have been is the ${rec.deepest}${ord(rec.deepest)} level.` : ''}`);
    this.remake(e, true, () => {
      g.climbStairs(false);
      g.refresh();
    });
    return true;
  }

  /** The dungeon made anew (a new visit: what was left in it cleared) or laid deeper; then `then`. */
  private remake(e: EndlessSite, anew: boolean, then?: () => void): void {
    const w = this.s.world.endless, v = this.current;
    if (!w || !v) return;
    this.busy = true;
    background(
      w({ site: e.id, visit: v.visit, from: v.from, to: v.to, x: e.x, y: e.y }).then(async (r) => {
        const s = this.s, g = this.g;
        s.map.forget(r.chunks, anew ? e.z0 : undefined);
        s.below.forgetChunks(r.chunks);
        if (anew) s.game.ground.clearBelow(e.x - REACH, e.y - REACH, e.x + REACH, e.y + REACH, e.z0);
        // (Until the chunks made again have come, at most half a minute.)
        for (let i = 0; i < 300 && r.chunks.some(([cx, cy]) => s.map.awaited(cx, cy)); i++) await new Promise((res) => setTimeout(res, 100));
        this.busy = false;
        then?.();
        g.refresh();
        s.redraw();
      }).finally(() => {
        this.busy = false;
      }),
      'the endless dungeon',
    );
  }

  /** Each turn on the local map: a visit ended on the surface, a new depth, the levels laid following the wanderer. */
  run(): void {
    const v = this.current, g = this.g;
    if (!v || this.busy || this.s.state.mode !== 'local') return;
    const e = this.sites.find((x) => x.id === v.site);
    if (!e) return;
    if (g.z === null) {
      if (!v.below) return;
      this.current = null;
      g.say(`You come up out of ${e.name}. Behind you the stair seems to shift in the gloom: it will not be the same again.`);
      return;
    }
    const d = e.z0 - g.z + 1;
    if (d < 1) return;
    v.below = true;
    const rec = this.record(e.id);
    if (d > rec.deepest) {
      const was = rec.deepest;
      rec.deepest = d;
      if (d > 1 && (d % 5 === 0 || d === cityRecord(e.name) + 1 || was === 0)) g.say(d > cityRecord(e.name) ? `The ${d}${ord(d)} level of ${e.name}: deeper than any the city knows of has gone and come back.` : `The ${d}${ord(d)} level of ${e.name}: the deepest you have been.`);
    }
    // The levels laid follow the wanderer.
    const li = d - 1;
    if (li + 3 > v.to || li - ABOVE > v.from + 1 || li - 1 < v.from) {
      v.from = Math.max(0, li - ABOVE);
      v.to = li + BELOW;
      this.remake(e, false);
    }
  }

  export(): EndlessData {
    return { sites: Object.fromEntries(this.records), current: this.current };
  }

  /** From the save; a visit under way is laid again as it was (before the map is asked for). */
  import(d: EndlessData | undefined): void {
    this.records = new Map(Object.entries(d?.sites ?? {}));
    this.current = d?.current ?? null;
    const v = this.current, w = this.s.world.endless;
    // (Asked before the chunks are: the worker lays the visit's levels for them.)
    if (v && w) background(w({ site: v.site, visit: v.visit, from: v.from, to: v.to, x: v.ex, y: v.ey }).then((r) => void (this.sites = r.sites)), 'the endless dungeon');
  }
}

const ord = (n: number) => (n % 100 >= 11 && n % 100 <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th');
