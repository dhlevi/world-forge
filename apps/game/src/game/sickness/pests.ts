/**
 * Vermin at the stores (from play, 2 December 2026: a job to kill the rats at a windmill, and no rat
 * there in days). Part of the session (game/session.ts).
 *
 * - **Where:** the places where grain and food are kept (mills, granaries, warehouses, bakeries,
 *   breweries, inns and taverns). Now and then rats get into one: a place has about one chance in
 *   twelve of it in each fortnight (one in seven in autumn and winter, when they come in from the
 *   fields); none for three weeks after it has been cleared.
 * - **The rats are there:** some six to twelve of them at first, and more each week that nobody
 *   deals with them (thirty at most). Near the place on the local map, they are about it, a few at a
 *   time; when those are killed, more come out within the hour.
 * - **The job** to kill them (game/quests/templates.ts, job_rats) is offered only where there are
 *   rats, by the place or its keeper, for as many as there are; and only rats killed at that place
 *   count toward it.
 * - **Left alone,** after a fortnight the rats draw a fox by night, which takes some of them, and the
 *   hens with them: then there is a job to kill the fox (job_fox). (The economy, when it comes, will
 *   decide more: the losses of the stores, what the town pays to be rid of them.)
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { TILE_M } from '@worldforge/core/local/chunk';
import { placeBeasts } from '../quests/contract';
import { metres } from '../quests/geo';
import type { SitePlace } from '../../worker/protocol';
import type { PlaySession } from '../session';
import { DAY } from '../../util';

/** The places where rats get in: where grain and food are kept. */
export const STORES = /^(granary|mill|warehouse|bakery|brewery|inn|tavern)$/;
/** Days in each span of the rats' coming, and the chance in each (more in autumn and winter). */
const SPAN_D = 14, CHANCE = 0.08, CHANCE_COLD = 0.14;
/** Days a place stays clear after its rats are dealt with. */
const QUIET_D = 21;
/** Rats at the start, more each week (at most). */
const RATS_FIRST = [6, 12], RATS_WEEKLY = 3, RATS_MOST = 30;
/** Days before the rats draw a fox, and how many it takes. */
const FOX_D = 14, FOX_TAKES = 4;
/** Within this of a place (m), its rats are about it; a kill this near counts against them. */
const NEAR_M = 220, KILL_M = 300;
/** Rats out at once, and hours before more come out. */
const OUT_AT_ONCE = 4, AGAIN_H = 1;

/** Rats at a place: since when, how many, and the fox they have drawn. */
export interface Infestation {
  key: string;
  siteId: string;
  name: string;
  lon: number;
  lat: number;
  began: number;
  rats: number;
  /** When it was last grown (each week). */
  grown: number;
  /** When the place was cleared of them (then none for a while). */
  cleared?: number;
  /** A fox comes by night (since this time), until it is killed. */
  fox?: number;
  /** When rats (and the fox) were last put out about the place. */
  placed?: number;
  foxPlaced?: number;
}

export class Pests {
  private known = new Map<string, Infestation>();

  constructor(private readonly s: PlaySession) {}

  private keyOf(siteId: string, p: { id: string }): string {
    return `${siteId}:${p.id}`;
  }

  /** The rats at a place of a town now (none if it keeps no stores, or they have not got in). */
  at(siteId: string, p: Pick<SitePlace, 'id' | 'name' | 'lon' | 'lat'> & { role?: string; kind?: string }): Infestation | null {
    if (!STORES.test(p.role ?? p.kind ?? '')) return null;
    const now = this.s.game.time, key = this.keyOf(siteId, p);
    const had = this.known.get(key);
    if (had && had.began > now) return null;
    if (had) {
      this.grow(had);
      if (had.rats > 0) return had;
      if (had.cleared !== undefined && now - had.cleared < QUIET_D * DAY) return null;
      this.known.delete(key);
    }
    // Whether they got in this fortnight (the same answer each time it is asked).
    const span = Math.floor(now / (SPAN_D * DAY));
    const r = mulberry32(hashString(`${this.s.o.settings.seed}#pests#${key}#${span}`));
    const cold = /autumn|winter/.test(this.s.look.season);
    if (r() >= (cold ? CHANCE_COLD : CHANCE)) return null;
    const began = span * SPAN_D * DAY + r() * SPAN_D * DAY * 0.5;
    if (began > now) return null;
    const inf: Infestation = { key, siteId, name: p.name, lon: p.lon, lat: p.lat, began, rats: RATS_FIRST[0] + Math.floor(r() * (RATS_FIRST[1] - RATS_FIRST[0] + 1)), grown: began };
    this.grow(inf);
    this.known.set(key, inf);
    return inf;
  }

  /** The rats at the place nearest a point (lon/lat), within `m` metres, in the town about. */
  near(at: { lon: number; lat: number }, m: number): Infestation | null {
    const site = this.s.hereSite();
    if (!site) return null;
    let best: Infestation | null = null, bd = m;
    for (const p of site.places) {
      const d = metres(at, p);
      if (d > bd) continue;
      const inf = this.at(site.id, p);
      if (inf) {
        best = inf;
        bd = d;
      }
    }
    return best;
  }

  /** Each week left alone, more rats; after a fortnight, a fox. */
  private grow(inf: Infestation): void {
    const now = this.s.game.time;
    if (inf.rats <= 0) return;
    const weeks = Math.floor((now - inf.grown) / (7 * DAY));
    if (weeks > 0) {
      inf.rats = Math.min(RATS_MOST, inf.rats + weeks * RATS_WEEKLY);
      inf.grown += weeks * 7 * DAY;
    }
    if (inf.fox === undefined && now - inf.began >= FOX_D * DAY && inf.rats >= 8) {
      inf.fox = inf.began + FOX_D * DAY;
      inf.rats = Math.max(1, inf.rats - FOX_TAKES);
    }
  }

  /** Each turn on the local map in a town: the rats (and the fox by night) about the places near. */
  run(): void {
    const s = this.s, g = s.game;
    if (s.state.mode !== 'local' || g.z !== null) return;
    const site = s.hereSite();
    if (!site) return;
    const [lon, lat] = s.travel.party();
    const here = { lon, lat };
    for (const p of site.places) {
      if (!STORES.test(p.role ?? p.kind) || metres(here, p) > NEAR_M) continue;
      const inf = this.at(site.id, p);
      if (!inf) continue;
      const id = `pests:${inf.key}`;
      const out = [...s.fauna.all()].some((a) => a.g.id === id && !a.health?.dead);
      if (!out && (inf.placed === undefined || g.time - inf.placed >= AGAIN_H * 3600) && placeBeasts(s, id, 'rat', inf, Math.min(OUT_AT_ONCE, inf.rats))) inf.placed = g.time;
      // The fox comes by night.
      if (inf.fox !== undefined && g.time >= inf.fox && s.senses.presence().light < 0.35) {
        const fid = `pests:fox:${inf.key}`;
        const fox = [...s.fauna.all()].some((a) => a.g.id === fid && !a.health?.dead);
        if (!fox && (inf.foxPlaced === undefined || g.time - inf.foxPlaced >= 12 * 3600) && placeBeasts(s, fid, 'fox', inf, 1)) inf.foxPlaced = g.time;
      }
    }
  }

  /** A beast killed at a tile: a rat (or the fox) at a place with rats is one fewer there. */
  onKill(species: string, x: number, y: number): void {
    if (species !== 'rat' && species !== 'fox') return;
    const ll = this.s.travel.frame.toLL([(x + 0.5) * TILE_M, -(y + 0.5) * TILE_M]);
    const inf = this.near({ lon: ll[0], lat: ll[1] }, KILL_M);
    if (!inf) return;
    const g = this.s.game;
    if (species === 'fox') {
      if (inf.fox === undefined) return;
      inf.fox = undefined;
      // Another comes in time, if the rats are still there.
      inf.began = g.time;
      return;
    }
    inf.rats = Math.max(0, inf.rats - 1);
    if (inf.rats === 0) {
      inf.cleared = g.time;
      inf.fox = undefined;
      g.say(`That is the last of the rats at ${inf.name}, for now.`);
    }
  }

  export(): Infestation[] {
    return [...this.known.values()].filter((x) => x.rats > 0 || (x.cleared !== undefined && this.s.game.time - x.cleared < QUIET_D * DAY)).slice(-300);
  }

  import(d: Infestation[] | undefined): void {
    this.known.clear();
    for (const x of d ?? []) this.known.set(x.key, x);
  }
}
