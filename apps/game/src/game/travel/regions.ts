/**
 * The region the wanderer is in, by name, where they know it (from play, 22 December 2026): for the
 * travel map's title and the panel ("The wilds of Ostmark" in place of "The wilds"). The region is
 * the duchy or county of a place (worker/game.worker.ts, `polityAt`), as for reputation.
 *
 * It is known once the wanderer has seen one of its settlements (home's from the start), been told
 * where they are, or read a signpost there. Until then the country has no name.
 */
import { TILE_M } from '@worldforge/core/local/chunk';
import { background } from '../../app/errors';
import type { PlaySession } from '../session';

export interface Region {
  id: string;
  name: string;
}

/** The region is asked of the worker for each stretch of country so many degrees across. */
const CELL = 0.02;

/** A region's name in a sentence: "the Grand Duchy of Lelstad", but "Ostmark". */
const inWords = (name: string): string => (/^the /i.test(name) || !name.includes(' ') ? name : `the ${name}`);

export class Regions {
  /** Region ids whose names the wanderer knows. */
  readonly known = new Set<string>();
  private cells = new Map<string, Region | null>();

  constructor(private readonly s: PlaySession) {}

  /** The region about the wanderer, known to them or not (null: none, or not yet answered). */
  here(): Region | null {
    const g = this.s.game;
    // (The deep has peoples of its own, and no dukes.)
    if (g.z !== null && g.z <= -60) return null;
    if (g.hud.settlement) {
      const st = g.sites.find((x) => x.id === g.hud.settlement!.id);
      if (st?.region) return st.region;
    }
    const [lon, lat] = this.s.travel.party(), key = `${Math.floor(lon / CELL)},${Math.floor(lat / CELL)}`;
    const had = this.cells.get(key);
    if (had !== undefined) return had;
    const ask = this.s.world.request;
    if (!ask) return null;
    if (this.cells.size > 2000) this.cells.clear();
    this.cells.set(key, null);
    background(ask('polity', { lon, lat }).then((p) => {
      this.cells.set(key, p?.region ?? null);
      g.updateHud();
    }), 'the travel map');
    return null;
  }

  /** The name of the region about the wanderer, if they know it. */
  name(): string | null {
    const r = this.here();
    if (!r) return null;
    if (!this.known.has(r.id)) this.recall(r);
    return this.known.has(r.id) ? inWords(r.name) : null;
  }

  /** The wanderer is told, or reads, where they are. Returns the name. */
  learn(): string | null {
    const r = this.here();
    if (r) this.known.add(r.id);
    return r ? inWords(r.name) : null;
  }

  /** A region one of whose settlements has been seen is known by name. */
  private recall(r: Region): void {
    const g = this.s.game;
    if (g.sites.some((x) => x.region?.id === r.id && g.discovery.known(Math.floor(x.x / TILE_M), Math.floor(-x.y / TILE_M)))) this.known.add(r.id);
  }

  export(): string[] {
    return [...this.known];
  }

  import(d: string[] | undefined): void {
    this.known.clear();
    for (const id of d ?? []) this.known.add(id);
  }
}
