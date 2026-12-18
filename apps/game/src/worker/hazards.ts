/**
 * Floods and forest fires afar (docs/design/weather-and-world.md, X5c): worked out from the seed and
 * the weather (core weather/weather.ts, the same function play's own weather is), so that they cost
 * nothing far from the wanderer and are the same each time.
 *
 * - **Forest fires:** the forested land is cut into cells of a quarter degree. A cell may catch on a
 *   day by how much of it is forest, how dry its last fortnight was (little rain, warm) and how much
 *   wind there is: a chance a day of about one in two thousand in a dry forest, nothing in a wet
 *   one. A fire burns three to ten days, growing 2 km a day to 4 to 20 km, and a day of heavy rain
 *   (15 mm) puts it out. The ground it burnt is ash for two to five years, greening as they pass.
 *   (Fires older than the four months the weather is read for are drawn by the climate alone.)
 * - **Floods:** a settlement on a river floods when the last five days' rain there passes 60 mm and
 *   three times what the season brings in five days; the lower and wetter the land about, the sooner.
 *   It lasts while the rain does and two days after, over the land within 4 to 12 km of the town.
 *
 * Proposed numbers, to tune in play.
 */
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import { Biome } from '@worldforge/core/gen/biomes';
import { hashString } from '@worldforge/core/gen/rng';
import { seasonalPrecip, weatherAt, type ClimatePoint } from '@worldforge/core/weather/weather';

export interface FireHazard {
  id: string;
  lon: number;
  lat: number;
  /** Its reach now (km), the day it started and the day it ended (or will), in game days. */
  km: number;
  started: number;
  ends: number;
  active: boolean;
}

export interface FloodHazard {
  id: string;
  name: string;
  lon: number;
  lat: number;
  km: number;
  since: number;
  until: number;
}

export interface AshLand {
  lon: number;
  lat: number;
  km: number;
  /** The game day it stopped burning, and the years it takes to green. */
  ended: number;
  years: number;
}

export interface Hazards {
  day: number;
  fires: FireHazard[];
  floods: FloodHazard[];
  ash: AshLand[];
}

const CELL = 0.25, REACH_DEG = 4, WINDOW_D = 120, ASH_D = 5 * 365;
const FORESTS = new Set<number>([Biome.BorealForest, Biome.TemperateForest, Biome.TemperateRainforest, Biome.TropicalDryForest, Biome.TropicalRainforest, Biome.MontaneForest, Biome.Shrubland, Biome.Savanna]);
const RAINFORESTS = new Set<number>([Biome.TemperateRainforest, Biome.TropicalRainforest]);

/** The game's day 0 is the 110th of the year (game/weather/calendar.ts); the weather's clock. */
const CLOCK = { startDoy: 110 };

interface Cell {
  key: string;
  lon: number;
  lat: number;
  forest: number;
  wet: boolean;
  c: ClimatePoint;
  /** Whether a fire started on each game day looked at. */
  starts?: Map<number, boolean>;
}

/** The weather's days kept for a place (a forest cell, a river town). */
const places = new WeakMap<GeneratedWorld, Map<string, Map<number, { rain: number; warm: number; wind: number }>>>();

const caches = new WeakMap<GeneratedWorld, { cells: Map<string, Cell | null>; out: Map<string, Hazards> }>();

function cacheOf(w: GeneratedWorld) {
  let c = caches.get(w);
  if (!c) {
    c = { cells: new Map(), out: new Map() };
    caches.set(w, c);
  }
  return c;
}

function climateAt(w: GeneratedWorld, lon: number, lat: number): { c: ClimatePoint; biome: number; land: boolean; height: number } {
  const r = w.raster;
  const i = ((Math.floor(((lon + 180) / 360) * r.W) % r.W) + r.W) % r.W, j = Math.min(r.H - 1, Math.max(0, Math.floor(((90 - lat) / 180) * r.H)));
  const k = j * r.W + i;
  return { c: { lon, lat, warm: r.tempWarm[k], cold: r.tempCold[k], precipSummer: r.precipSummer[k], precipWinter: r.precipWinter[k], windU: r.windU[k], windV: r.windV[k] }, biome: r.biome[k], land: r.height[k] > 0, height: r.height[k] };
}

/** A forest cell: how much of it is forest (nine points sampled), its climate. Null if little. */
function cellAt(w: GeneratedWorld, ci: number, cj: number): Cell | null {
  const cache = cacheOf(w).cells, key = `${ci},${cj}`;
  if (cache.has(key)) return cache.get(key)!;
  let forest = 0, wet = 0;
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
    const x = climateAt(w, (ci + (a + 0.5) / 3) * CELL, (cj + (b + 0.5) / 3) * CELL);
    if (x.land && FORESTS.has(x.biome)) forest++;
    if (RAINFORESTS.has(x.biome)) wet++;
  }
  const lon = (ci + 0.5) * CELL, lat = (cj + 0.5) * CELL;
  const cell = forest >= 4 ? { key, lon, lat, forest: forest / 9, wet: wet >= 5, c: climateAt(w, lon, lat).c } : null;
  cache.set(key, cell);
  return cell;
}

/** The rain (mm), warmth and wind on a game day at a place, from four looks at the weather (kept). */
function dayRain(w: GeneratedWorld, seed: number, key: string, c: ClimatePoint, day: number): { rain: number; warm: number; wind: number } {
  let all = places.get(w);
  if (!all) places.set(w, (all = new Map()));
  let days = all.get(key);
  if (!days) all.set(key, (days = new Map()));
  const had = days.get(day);
  if (had) return had;
  let rain = 0, warm = 0, wind = 0;
  for (let h = 3; h < 24; h += 6) {
    const x = weatherAt(seed, c, CLOCK, day * 24 + h);
    rain += x.rainMm * 6;
    warm += x.tempC / 4;
    wind += x.windMs / 4;
  }
  const out = { rain, warm, wind };
  if (days.size > 2000) days.clear();
  days.set(day, out);
  return out;
}

const unit = (s: string) => (hashString(s) % 100000) / 100000;

/** The floods and fires about a place on a game day, and the ash of older fires. */
export function hazardsNear(w: GeneratedWorld, seedStr: string, lon: number, lat: number, day: number): Hazards {
  const cache = cacheOf(w).out, key = `${Math.round(lon / 2)},${Math.round(lat / 2)}|${day}`;
  const had = cache.get(key);
  if (had) return had;
  const seed = hashString(`weather|${seedStr}`);
  const fires: FireHazard[] = [], ash: AshLand[] = [], floods: FloodHazard[] = [];
  // ---- Forest fires.
  const ci0 = Math.floor((lon - REACH_DEG) / CELL), ci1 = Math.floor((lon + REACH_DEG) / CELL);
  const cj0 = Math.floor((Math.max(-85, lat - REACH_DEG)) / CELL), cj1 = Math.floor((Math.min(85, lat + REACH_DEG)) / CELL);
  for (let cj = cj0; cj <= cj1; cj++) for (let ci = ci0; ci <= ci1; ci++) {
    const cell = cellAt(w, ci, cj);
    if (!cell || cell.wet) continue;
    // Recent fires, by the weather: a start on any day of the window.
    const starts = (cell.starts ??= new Map());
    for (let d = day - WINDOW_D; d <= day; d++) {
      let st = starts.get(d);
      if (st === undefined) {
        const p = fireChance(w, seed, cell, d);
        st = p > 0 && unit(`${seedStr}#fire#${cell.key}#${d}`) < p;
        starts.set(d, st);
      }
      if (!st) continue;
      const dur = 3 + Math.floor(unit(`${seedStr}#firedur#${cell.key}#${d}`) * 8);
      let ends = d + dur;
      for (let e = d + 1; e < d + dur; e++) if (dayRain(w, seed, cell.key, cell.c, e).rain >= 15) {
        ends = e;
        break;
      }
      const most = 4 + unit(`${seedStr}#firekm#${cell.key}#${d}`) * 16;
      const km = Math.min(most, 2 + 2 * (Math.min(day, ends) - d));
      const jit = (s: string) => (unit(`${seedStr}#${s}#${cell.key}#${d}`) - 0.5) * CELL;
      const at = { lon: cell.lon + jit('fx'), lat: cell.lat + jit('fy') };
      if (day < ends) fires.push({ id: `fire:${cell.key}:${d}`, ...at, km, started: d, ends, active: day >= d });
      else ash.push({ ...at, km, ended: ends, years: 2 + Math.floor(unit(`${seedStr}#ashy#${cell.key}#${d}`) * 4) });
      d += dur;
    }
    // Older fires, by the climate alone (a dry forest burns once in some decades), their ash still lying.
    const dryness = Math.max(0, 1 - (cell.c.precipSummer + cell.c.precipWinter) / 2 / 900) * Math.min(1, Math.max(0, cell.c.warm - 10) / 15);
    for (let y = 0; y < 5; y++) {
      const yr = Math.floor((day - WINDOW_D) / 365) - y;
      if (unit(`${seedStr}#oldfire#${cell.key}#${yr}`) >= 0.05 * dryness * cell.forest) continue;
      const ended = yr * 365 + Math.floor(unit(`${seedStr}#oldday#${cell.key}#${yr}`) * 365);
      if (ended > day - WINDOW_D || ended < day - ASH_D) continue;
      ash.push({ lon: cell.lon, lat: cell.lat, km: 4 + unit(`${seedStr}#oldkm#${cell.key}#${yr}`) * 12, ended, years: 2 + Math.floor(unit(`${seedStr}#oldyrs#${cell.key}#${yr}`) * 4) });
    }
  }
  // ---- Floods at the river towns.
  for (const st of w.settlements) {
    if (!st.river || st.delve || Math.abs(st.lon - lon) > REACH_DEG || Math.abs(st.lat - lat) > REACH_DEG) continue;
    const x = climateAt(w, st.lon, st.lat);
    const mean5 = (seasonalPrecip(x.c, ((day + 110) % 365)) / 182) * 5;
    const low = x.height < 150 ? 0.8 : x.height < 400 ? 1 : 1.25;
    const flooded = (d: number) => {
      let sum = 0;
      for (let k = 0; k < 5; k++) sum += dayRain(w, seed, `town:${st.id}`, x.c, d - k).rain;
      return sum >= Math.max(45, 2.5 * mean5) * low;
    };
    // Flooded within the last two days (it lasts two days after the rain).
    let since = -1;
    for (let d = day; d >= day - 2; d--) if (flooded(d)) {
      since = d;
      break;
    }
    if (since < 0) continue;
    let first = since;
    while (first > day - 20 && flooded(first - 1)) first--;
    floods.push({ id: `flood:${st.id}:${first}`, name: st.name ?? 'the river town', lon: st.lon, lat: st.lat, km: 4 + 8 * unit(`${seedStr}#floodkm#${st.id}`) * (low < 1 ? 1.5 : 1), since: first, until: since + 2 });
  }
  const out = { day, fires, floods, ash };
  if (cache.size > 200) cache.clear();
  cache.set(key, out);
  return out;
}

/** The chance a forest cell catches on a day: its forest, the last fortnight's dryness, the warmth and wind. */
function fireChance(w: GeneratedWorld, seed: number, cell: Cell, d: number): number {
  // A forest whose warmest month is cool never burns so.
  if (cell.c.warm < 12) return 0;
  let rain = 0, warm = 0, wind = 0;
  for (let k = 0; k < 14; k++) {
    const x = dayRain(w, seed, cell.key, cell.c, d - k);
    rain += x.rain;
    if (k < 3) {
      warm += x.warm / 3;
      wind += x.wind / 3;
    }
  }
  if (rain > 25 || warm < 12) return 0;
  const dry = 1 - rain / 25, heat = Math.min(1, (warm - 12) / 15), blow = Math.min(1.5, 0.5 + wind / 10);
  return 0.0005 * cell.forest * dry * heat * blow;
}
