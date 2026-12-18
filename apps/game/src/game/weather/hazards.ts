/**
 * Floods and forest fires afar, as play meets them (docs/design/weather-and-world.md, X5c; worked
 * out in worker/hazards.ts): asked of the worker once a game day about where the wanderer is.
 *
 * - **On the travel map:** drawn (a forest fire's smoke by day and glow by night, a flood's water
 *   over the low land, the grey of ash); a journey that walks into a fire stops at its edge, one at
 *   a river in flood cannot ford or swim it, and floodwater over the low land slows the going.
 * - **On the local map:** within a fire's reach, the fire comes on the wind (the land upwind set
 *   alight: game/weather/fires.ts); in ash land, the ground burnt and the trees dead, greening as the years
 *   pass; in a flood, the low wet ground by the river under water.
 * - **The towns:** a fire or flood within a town's reach in the last season costs it (decided with
 *   the user, 17 December 2026): a flood its harvests (food dearer), a fire its timber (and some of
 *   its food), the market's condition worse; told in the rumours.
 *
 * Proposed numbers, to tune in play.
 */
import { G, GROUND_TILES, OBJECT_TILES, O } from '@worldforge/core/local/tiles';
import { hashString } from '@worldforge/core/gen/rng';
import { CHUNK } from '@worldforge/core/local/chunk';
import type { AshLand, FireHazard, FloodHazard, Hazards as HazardData } from '../../worker/hazards';
import type { ChunkData, MarketNode, RouteStep } from '../../worker/protocol';
import { bearing, compassWord, kmBetween } from '../../util';
import { START_DAY_OF_YEAR, startDay } from './calendar';
import type { PlaySession } from '../session';

const DAY = 86400;
/** A town within so many km beyond a hazard's reach is touched by it, for a season after it began. */
export const TOWN_REACH_KM = 20, SEASON_D = 90;
/** Price shares: a flood's on food, a fire's on timber and food; the market's condition. */
export const FLOOD_FOOD = 1.25, FIRE_TIMBER = 1.5, FIRE_FOOD = 1.08, HAZARD_COND = -10;

export class Hazards {
  data: HazardData | null = null;
  private asked: { day: number; lon: number; lat: number } | null = null;
  private told = new Set<string>();
  private kindledHour = -1;

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** The day as the worker reckons it: its clock begins on the 110th of the year, so this game's start (game/weather/calendar.ts) is added in. */
  private day(t = this.g.time): number {
    return Math.floor(t / DAY) + ((startDay() - START_DAY_OF_YEAR + 365) % 365);
  }

  /** Asks the worker for today's, where the wanderer is (again when the day turns or they go far). */
  refresh(): void {
    if (!this.s.world.hazards) return;
    const [lon, lat] = this.s.travel.party(), day = this.day();
    const a = this.asked;
    if (a && a.day === day && kmBetween(a.lon, a.lat, lon, lat) < 150) return;
    this.asked = { day, lon, lat };
    void this.s.world.hazards(this.s.o.settings.seed, lon, lat, day).then((h) => {
      if (h) this.data = h;
    }).catch(() => undefined);
  }

  /** For the tests: today's hazards as the worker would give them. */
  set(h: HazardData): void {
    this.data = h;
    this.asked = { day: h.day, lon: 0, lat: 0 };
  }

  fireAt(lon: number, lat: number): FireHazard | null {
    return this.data?.fires.find((f) => f.active && kmBetween(lon, lat, f.lon, f.lat) <= f.km) ?? null;
  }

  floodAt(lon: number, lat: number): FloodHazard | null {
    const d = this.day();
    return this.data?.floods.find((f) => f.since <= d && d <= f.until && kmBetween(lon, lat, f.lon, f.lat) <= f.km) ?? null;
  }

  /** Ash land here, and how far it has greened (0 fresh to 1 green again). */
  ashAt(lon: number, lat: number): { a: AshLand; green: number } | null {
    const d = this.day();
    for (const a of this.data?.ash ?? []) {
      if (kmBetween(lon, lat, a.lon, a.lat) > a.km) continue;
      const green = (d - a.ended) / (a.years * 365);
      if (green < 1) return { a, green: Math.max(0, green) };
    }
    return null;
  }

  // ---- The travel map ------------------------------------------------------------------------------

  /** A journey's step: stopped by a fire ahead or a river in flood; slowed by floodwater. Returns the extra seconds. */
  travelStep(st: RouteStep): number {
    const [lon, lat] = this.s.travel.chunkLL(st.cx, st.cy);
    const fire = this.fireAt(lon, lat);
    if (fire) {
      this.s.travel.stop();
      if (!this.told.has(`stop:${fire.id}`)) {
        this.told.add(`stop:${fire.id}`);
        this.g.say(`A forest fire burns ahead: a wall of smoke over the trees, the roar of it on the wind. You stop at its edge; the way must go round it.`);
      }
      return 0;
    }
    const flood = this.floodAt(lon, lat);
    if (!flood) return 0;
    if (st.ford || st.swim) {
      this.s.travel.stop();
      if (!this.told.has(`ford:${flood.id}`)) {
        this.told.add(`ford:${flood.id}`);
        this.g.say(`The river is in flood about ${flood.name}: brown water, fast and wide, over the ford. There is no crossing it here until it falls.`);
      }
      return 0;
    }
    if (!this.told.has(`wade:${flood.id}`)) {
      this.told.add(`wade:${flood.id}`);
      this.g.say(`Floodwater lies over the low land about ${flood.name}, and the way goes through it, knee-deep and slow.`);
    }
    return st.min * 60;
  }

  /** What the travel map draws: fires (active), floods, ash land. */
  marks(): { fires: { lon: number; lat: number; km: number }[]; floods: { lon: number; lat: number; km: number }[]; ash: { lon: number; lat: number; km: number; green: number }[] } {
    const d = this.day(), h = this.data;
    if (!h) return { fires: [], floods: [], ash: [] };
    return {
      fires: h.fires.filter((f) => f.active).map((f) => ({ lon: f.lon, lat: f.lat, km: f.km })),
      floods: h.floods.filter((f) => f.since <= d && d <= f.until).map((f) => ({ lon: f.lon, lat: f.lat, km: f.km })),
      ash: h.ash.map((a) => ({ lon: a.lon, lat: a.lat, km: a.km, green: Math.max(0, (d - a.ended) / (a.years * 365)) })).filter((a) => a.green < 1),
    };
  }

  // ---- The local map -------------------------------------------------------------------------------

  /** A chunk as it comes: ash land burnt (by how far it has greened), the low wet ground under a flood. */
  onChunk(c: ChunkData): void {
    if (!this.data) return;
    const [lon, lat] = this.s.travel.chunkLL(c.cx, c.cy);
    const ash = this.ashAt(lon, lat), flood = this.floodAt(lon, lat);
    if (!ash && !flood) return;
    const N = CHUNK * CHUNK, seed = this.s.o.settings.seed;
    const burnt = G('burnt_ground'), dead = O('tree_burnt'), water = G('water_shallow');
    const grassy = /^(grass|grass_lush|grass_dry|forest_floor|needle_floor|moss|jungle_floor|tundra|field)$/;
    const trees = /^tree_(broadleaf|conifer|palm|jungle|birch|mangrove)$/;
    const low = /^(mud|marsh|grass_lush|sand|gravel)$/;
    for (let k = 0; k < N; k++) {
      const gd = GROUND_TILES[c.ground[k]]?.name ?? '', ob = OBJECT_TILES[c.object[k]]?.name ?? '';
      const r = (hashString(`${seed}#hz#${c.cx},${c.cy},${k}`) % 1000) / 1000;
      if (ash) {
        // Fresh ash: nearly all burnt; greening, less and less, the trees regrowing last.
        const left = 1 - ash.green;
        if (trees.test(ob) && r < left * 0.9) c.object[k] = dead;
        if (grassy.test(gd) && r < left * left) c.ground[k] = burnt;
      }
      // The flood: the low wet ground (mud, marsh, lush grass, the banks) under shallow water.
      if (flood && low.test(gd) && !c.object[k]) c.ground[k] = water;
    }
  }

  /** Once an hour on the local map, within a forest fire's reach: the fire comes on the wind (the land upwind set alight). */
  tick(): void {
    this.refresh();
    const g = this.g, hour = Math.floor(g.time / 3600);
    if (this.s.state.mode !== 'local' || g.z !== null || hour === this.kindledHour) return;
    const [lon, lat] = this.s.travel.party();
    const fire = this.fireAt(lon, lat);
    if (!fire) return;
    this.kindledHour = hour;
    const w = this.s.weather.weather(g.time / 3600), a = (w.windFrom * Math.PI) / 180;
    // Upwind of the wanderer, some tens of paces off: a front of flame.
    const ux = Math.sin(a), uy = -Math.cos(a), px = -uy, py = ux;
    let lit = 0;
    for (let k = -8; k <= 8; k++) {
      const x = Math.round(g.px + ux * 30 + px * k * 2), y = Math.round(g.py + uy * 30 + py * k * 2);
      if (this.s.fires.ignite(x, y, true)) lit++;
    }
    if (lit && !this.told.has(`near:${fire.id}`)) {
      this.told.add(`near:${fire.id}`);
      g.say(`Smoke thickens on the wind, and through it the glow of the forest fire, coming from the ${compassWord(w.windFrom)}.`);
    }
    if (lit) g.refresh();
  }

  // ---- The towns -----------------------------------------------------------------------------------

  /** What fire and flood about a town in the last season do to its market (game/economy/markets.ts `mods`). */
  marketHit(m: MarketNode): { flood: boolean; fire: boolean } {
    const h = this.data, d = this.day();
    if (!h) return { flood: false, fire: false };
    const near = (x: { lon: number; lat: number; km: number }) => kmBetween(m.lon, m.lat, x.lon, x.lat) <= x.km + TOWN_REACH_KM;
    const flood = h.floods.some((f) => d - f.since <= SEASON_D && near(f));
    const fire = h.fires.some((f) => near(f)) || h.ash.some((a) => d - a.ended <= SEASON_D && near(a));
    return { flood, fire };
  }

  /** The talk of fires and floods about (within some days' walk). */
  rumours(): string[] {
    const h = this.data, d = this.day();
    if (!h) return [];
    const [lon, lat] = this.s.travel.party(), out: string[] = [];
    for (const f of h.fires.filter((x) => x.active).slice(0, 3)) {
      const km = kmBetween(lon, lat, f.lon, f.lat);
      if (km > 150) continue;
      out.push(`There is a great fire in the forests ${Math.round(km)} km to the ${compassWord(bearing((f.lon - lon) * Math.cos((lat * Math.PI) / 180), f.lat - lat))}: you can smell it when the wind is that way.`);
    }
    for (const f of h.floods.filter((x) => x.since <= d && d <= x.until).slice(0, 3)) {
      if (kmBetween(lon, lat, f.lon, f.lat) > 150) continue;
      out.push(`The river is over its banks at ${f.name}; the fords are drowned and the low fields under water.`);
    }
    return out;
  }
}
