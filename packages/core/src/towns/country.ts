/**
 * The country about the settlements, as the town manager reads it (towns/manager.ts): the passes
 * over the mountains, the camps of the fronts of the realms' wars, the villages' names, and where
 * the ground is shore, steep, high, or good for a mine or a climb. Deterministic, as the plans are.
 */
import type { TownManager } from './manager';

import { distKm } from '../gen/grid';
import { hash32, hashString } from '../gen/rng';
import { CLIMATE } from '../gen/config';
import { Biome } from '../gen/biomes';

import { type Settlement } from '../gen/settlements';

import { type Named, dungeonName } from '../names/names';
import type { LairSite } from '../lairs/lair';
import { loreFor } from '../lore/realm';
import { type NaturalShrine } from '../lore/themes';

import { DMath } from '../dmath';

export const LAPSE = CLIMATE.lapseRateCPerKm / 1000;
export const FOREST_BIOMES = new Set([
  Biome.BorealForest, Biome.TemperateForest, Biome.TemperateRainforest, Biome.TropicalRainforest, Biome.TropicalDryForest, Biome.MontaneForest,
]);
export const wrapLon = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;
/** Is a point in the 1° block whose south-west corner is (lon0, lat0)? */
export const inBlock = (lon: number, lat: number, lon0: number, lat0: number) => ((((lon - lon0) % 360) + 360) % 360) < 1 && lat >= lat0 && lat < lat0 + 1;
/** A pass where a road crosses a range: its highest point, the road's bearing there, and its height. */
export interface PassSpot {
  lon: number;
  lat: number;
  h: number;
  /** The road's way over the saddle in map terms (radians, x east, y south). */
  dir: number;
}
/** A stretch of a front between realms at war, and the camp of one side's army behind it. */
export interface FrontCamp {
  lon: number;
  lat: number;
  realm: string;
  war: string;
  culture: number;
  /** Strength of the host, by the realm's size. */
  men: number;
  seed: number;
}

/** Zoom from which regional villages are generated, and town / village plans. */

export function passSpots(tm: TownManager): Map<number, PassSpot[]> {
  if (tm.passList) return tm.passList;
  const { raster } = tm.world;
  const { W, H } = raster;
  const height = (lon: number, lat: number) => {
    const fx = ((lon + 180) / 360) * W - 0.5, fy = Math.min(H - 1.001, Math.max(0, ((90 - lat) / 180) * H - 0.5));
    const i0 = Math.floor(fx), j0 = Math.floor(fy), tx = fx - i0, ty = fy - j0;
    const a = ((i0 % W) + W) % W, b = (a + 1) % W, r0 = j0 * W, r1 = Math.min(H - 1, j0 + 1) * W;
    const f = raster.height;
    return (f[r0 + a] * (1 - tx) + f[r0 + b] * tx) * (1 - ty) + (f[r1 + a] * (1 - tx) + f[r1 + b] * tx) * ty;
  };
  const all: PassSpot[] = [];
  for (const f of tm.world.roads.features) {
    const c = f.geometry.coordinates;
    // Points every ~3 km along the road.
    const pts: { lon: number; lat: number; h: number; d: number }[] = [];
    let acc = 0, d = 0;
    for (let k = 0; k < c.length; k++) {
      if (k) {
        const s = distKm(c[k - 1][0], c[k - 1][1], c[k][0], c[k][1]);
        acc += s;
        d += s;
      }
      if (k === 0 || acc >= 3 || k === c.length - 1) {
        pts.push({ lon: c[k][0], lat: c[k][1], h: height(c[k][0], c[k][1]), d });
        acc = 0;
      }
    }
    for (let k = 1; k < pts.length - 1; k++) {
      const p = pts[k];
      if (p.h < 1100) continue;
      // The highest point for 15 km either way, with a climb of 300 m or more on both sides within 50 km.
      let top = true, lo0 = p.h, lo1 = p.h;
      for (let q = k - 1; q >= 0 && p.d - pts[q].d < 50; q--) {
        if (p.d - pts[q].d < 15 && pts[q].h > p.h) top = false;
        lo0 = Math.min(lo0, pts[q].h);
      }
      for (let q = k + 1; q < pts.length && pts[q].d - p.d < 50; q++) {
        if (pts[q].d - p.d < 15 && pts[q].h > p.h) top = false;
        lo1 = Math.min(lo1, pts[q].h);
      }
      if (!top || p.h - lo0 < 300 || p.h - lo1 < 300) continue;
      const a = pts[k - 1], b = pts[k + 1];
      const dir = DMath.atan2(-(b.lat - a.lat), (b.lon - a.lon) * DMath.cos((p.lat * Math.PI) / 180));
      all.push({ lon: p.lon, lat: p.lat, h: p.h, dir });
    }
  }
  all.sort((a, b) => b.h - a.h);
  const kept: PassSpot[] = [];
  for (const p of all) if (!kept.some((q) => distKm(p.lon, p.lat, q.lon, q.lat) < 30)) kept.push(p);
  tm.passList = new Map();
  for (const p of kept) {
    const k = tm.blockKey(Math.floor(p.lon) + 180, Math.floor(p.lat) + 90);
    const list = tm.passList.get(k);
    if (list) list.push(p);
    else tm.passList.set(k, [p]);
  }
  return tm.passList;
}

/** The block's mountain passes, as lair sites (a pass map with a key). */
export function passesIn(tm: TownManager, lon0: number, lat0: number, key: number, cellOf: (lon: number, lat: number) => number, used: Set<string>): LairSite[] {
  const { raster } = tm.world;
  const out: LairSite[] = [];
  for (const [k, p] of (passSpots(tm, ).get(key) ?? []).entries()) {
    if (!inBlock(p.lon, p.lat, lon0, lat0)) continue;
    const c = cellOf(p.lon, p.lat);
    const id = `p${key}_${k}`;
    const h0 = hash32(hashString(`${raster.seed}#pass#${id}`));
    const tWarm = raster.tempWarm[c] - LAPSE * Math.max(0, p.h - Math.max(0, raster.height[c]));
    const snow = p.h > 2600 || tWarm < 9;
    const wooded = !snow && FOREST_BIOMES.has(raster.biome[c] as Biome);
    const tags = [p.h > 2500 ? 'large' : p.h < 1500 ? 'small' : 'medium', ...(snow ? ['snow'] : wooded ? ['wooded'] : []), `${Math.round(p.h / 10) * 10} m`];
    let nm: Named = { name: '', en: '' };
    for (let t = 0; t < 6 && (!nm.name || used.has(nm.name)); t++) nm = dungeonName(tm.names, 'pass', raster.culture[c] ?? 0, t ? `${id}#${t}` : id);
    used.add(nm.name);
    out.push({ id, kind: 'pass', name: nm.name, en: nm.en, seed: h0, tags, lon: p.lon, lat: p.lat, dir: p.dir });
  }
  return out;
}

/**
 * Army camps behind the fronts of today's wars: wherever two realms at war share a border,
 * each side camps a host every 40 km or so along it, some 8 km back from the line. Needs the
 * world's lore (its wars), which is built here on first use.
 */
export function frontCamps(tm: TownManager): Map<number, FrontCamp[]> {
  if (tm.camps) return tm.camps;
  tm.camps = new Map();
  const { politics, settlements, labels, raster } = tm.world;
  if (!politics) return tm.camps;
  const ctx = loreFor(`towns#${raster.seed}`, raster.seed, politics, settlements, labels?.features ?? []);
  const { L } = ctx;
  const units = politics.units;
  // Today's foes of each realm.
  const foes = new Map<number, Map<number, string>>();
  for (const w of L.wars) {
    if (w.end !== undefined) continue;
    for (const a of w.attackers) for (const d of w.defenders) {
      for (const [x, y] of [[a, d], [d, a]]) (foes.get(x) ?? foes.set(x, new Map()).get(x)!).set(y, w.name);
    }
  }
  if (!foes.size) return tm.camps;
  const { W, H, baronyOf } = politics;
  const top = (c: number) => (baronyOf[c] >= 0 ? L.topOf[baronyOf[c]] : -1);
  const lonOf = (i: number) => ((i + 0.5) / W) * 360 - 180, latOf = (j: number) => 90 - ((j + 0.5) / H) * 180;
  // Border cells of each side, binned along the front in ~40 km stretches.
  const bins = new Map<string, { side: number; foe: number; n: number; lon: number; lat: number; dx: number; dy: number }>();
  const add = (c: number, n: number, side: number, foe: number) => {
    const i = c % W, j = (c / W) | 0, ni = n % W, nj = (n / W) | 0;
    const lon = lonOf(i), lat = latOf(j);
    const cosL = Math.max(0.1, DMath.cos((lat * Math.PI) / 180));
    const key = `${side}:${foe}:${Math.floor(lat / 0.36)}:${Math.floor((lon * cosL) / 0.36)}`;
    const b = bins.get(key) ?? bins.set(key, { side, foe, n: 0, lon: 0, lat: 0, dx: 0, dy: 0 }).get(key)!;
    b.n++;
    b.lon += lon;
    b.lat += lat;
    let dI = i - ni;
    if (dI > W / 2) dI -= W;
    if (dI < -W / 2) dI += W;
    b.dx += dI * cosL;
    b.dy += nj - j;
  };
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const c = j * W + i, ta = top(c);
      const fa = ta >= 0 ? foes.get(ta) : undefined;
      if (!fa) continue;
      for (const n of [j * W + ((i + 1) % W), j + 1 < H ? c + W : -1]) {
        if (n < 0) continue;
        const tb = top(n);
        if (tb < 0 || !fa.has(tb)) continue;
        add(c, n, ta, tb);
        add(n, c, tb, ta);
      }
    }
  }
  for (const [key, b] of bins) {
    const h = hash32(hashString(`${raster.seed}#camp#${key}`));
    if (b.n < 2 || h / 4294967296 > 0.65) continue;
    // Back from the line, into the side's own land.
    const lat0 = b.lat / b.n, lon0 = b.lon / b.n, l = DMath.hypot2(b.dx, b.dy) || 1;
    const kLat = 8 / 111.2, kLon = kLat / Math.max(0.1, DMath.cos((lat0 * Math.PI) / 180));
    const lon = wrapLon(lon0 + (b.dx / l) * kLon), lat = lat0 - (b.dy / l) * kLat;
    const u = units[b.side];
    const realmBaronies = L.baronies(b.side).length;
    const men = Math.round((400 + Math.min(2600, realmBaronies * 60) * (0.5 + (hash32(h ^ 1) / 4294967296))) / 50) * 50;
    const bk = tm.blockKey(Math.floor(lon) + 180, Math.floor(lat) + 90);
    const list = tm.camps.get(bk) ?? tm.camps.set(bk, []).get(bk)!;
    list.push({ lon, lat, realm: u?.name ?? '', war: foes.get(b.side)?.get(b.foe) ?? '', culture: u?.culture ?? 0, men, seed: h });
  }
  return tm.camps;
}

/** A village name in the local culture, dressed for its kind ("Ashby Keep", "Thorn Abbey"). */
export function villageName(tm: TownManager, v: Settlement, cell: number, used: Set<string>): Named {
  const { raster } = tm.world;
  const ci = raster.culture[cell] ?? 0;
  const bi = raster.biome[cell] as Biome;
  const site = {
    coastal: v.coastal, river: v.river, high: raster.height[cell] > 800, forest: FOREST_BIOMES.has(bi), grass: bi === Biome.Grassland || bi === Biome.Savanna || bi === Biome.ColdDesert,
    marsh: bi === Biome.Wetland || bi === Biome.Mangrove, walls: false, city: false, kind: v.kind,
  };
  let n: Named = { name: '', en: '' };
  for (let t = 0; t < 6 && (!n.name || used.has(n.name)); t++) n = tm.names.placeNamed(ci, t ? `${v.id}#${t}` : v.id, site);
  used.add(n.name);
  tm.baseNames.set(v.id, n);
  const r = tm.names.rng(`vk:${v.id}`)();
  const dress = (tpl: string) => tm.names.named(ci, tpl, [n]);
  switch (v.kind) {
    case 'keep': return dress(r < 0.5 ? '{0} Keep' : r < 0.8 ? 'Castle {0}' : '{0} Tower');
    case 'monastery': return dress(r < 0.5 ? '{0} Abbey' : r < 0.8 ? '{0} Priory' : 'the Monastery of {0}');
    case 'mining': return r < 0.55 ? dress('{0} Mine') : r < 0.75 ? dress('{0} Diggings') : n;
    case 'nomad': return r < 0.4 ? dress('{0} Camp') : r < 0.55 ? dress('the Tents of {0}') : n;
    case 'logging': return r < 0.45 ? dress('{0} Camp') : n;
    default: return n;
  }
}

/** A point ~80 m back from the nearest sea or lake shore within 8 km, or null. */
export function shoreline(tm: TownManager, lon: number, lat: number): [number, number] | null {
  const kmLat = 1 / 111.2, kmLon = kmLat / Math.max(0.05, DMath.cos((lat * Math.PI) / 180));
  const at = (a: number, d: number): [number, number] => [lon + DMath.cos(a) * d * kmLon, lat + DMath.sin(a) * d * kmLat];
  for (let d = 0.5; d <= 8; d += 0.5) {
    for (let q = 0; q < 16; q++) {
      const a = (q / 16) * 2 * Math.PI;
      if (!tm.sampler.isWater(...at(a, d))) continue;
      for (let t = d; t >= 0; t -= 0.05) {
        if (!tm.sampler.isWater(...at(a, t))) return at(a, Math.max(0, t - 0.08));
      }
      return null;
    }
  }
  return null;
}

/** Ground slope (m/m) over ~60 m, at full terrain detail (including carved river valleys). */
export function slopeAt(tm: TownManager, lon: number, lat: number, m = 60): number {
  const d = m / 111200, dx = d / Math.max(0.05, DMath.cos((lat * Math.PI) / 180));
  const h = (x: number, y: number) => tm.sampler.height(x, y, 0.02);
  return DMath.hypot2(h(lon + dx, lat) - h(lon - dx, lat), h(lon, lat + d) - h(lon, lat - d)) / (2 * m);
}

/**
 * A mining camp site within ~1.5 km: workable ground (slope under ~25%) right below the
 * steepest rise, so the adits can climb the hillside. Null if there is no real relief.
 */
export function mineSite(tm: TownManager, lon: number, lat: number): [number, number] | null {
  const kLat = 1 / 111200, kLon = kLat / Math.max(0.05, DMath.cos((lat * Math.PI) / 180));
  const rise = (x: number, y: number, hh: number) => {
    let r = 0;
    for (let q = 0; q < 8; q++) {
      const a = (q / 8) * 2 * Math.PI;
      r = Math.max(r, tm.sampler.height(x + DMath.cos(a) * 400 * kLon, y + DMath.sin(a) * 400 * kLat, 0.02) - hh);
    }
    return r;
  };
  let best: [number, number] | null = null;
  let bestS = 30;
  for (const f of [0, 0.5, 1]) {
    const n = f === 0 ? 1 : 8;
    for (let q = 0; q < n; q++) {
      const a = (q / 8) * 2 * Math.PI + f;
      const x = lon + DMath.cos(a) * f * 1500 * kLon, y = lat + DMath.sin(a) * f * 1500 * kLat;
      const hh = tm.sampler.height(x, y, 0.02);
      if (hh <= 0 || tm.sampler.isWater(x, y, hh)) continue;
      const sc = rise(x, y, hh) - 400 * Math.max(0, slopeAt(tm, x, y) - 0.25);
      if (sc > bestS) {
        bestS = sc;
        best = [x, y];
      }
    }
  }
  return best;
}

/** Noticeably higher than the ground 3 km around (a hill or spur worth fortifying). */
export function isHighGround(tm: TownManager, lon: number, lat: number): boolean {
  const kmLat = 3 / 111.2, kmLon = kmLat / Math.max(0.05, DMath.cos((lat * Math.PI) / 180));
  const hc = tm.sampler.height(lon, lat, 0.05);
  let sum = 0;
  for (let q = 0; q < 8; q++) {
    const a = (q / 8) * 2 * Math.PI;
    sum += tm.sampler.height(lon + DMath.cos(a) * kmLon, lat + DMath.sin(a) * kmLat, 0.05);
  }
  return hc - sum / 8 > 12;
}

/** Hill-climbs to the local summit in 250 m steps. */
export function climb(tm: TownManager, lon: number, lat: number): [number, number] {
  const kmLat = 0.25 / 111.2, kmLon = kmLat / Math.max(0.05, DMath.cos((lat * Math.PI) / 180));
  let best = tm.sampler.height(lon, lat, 0.05);
  for (let it = 0; it < 12; it++) {
    let moved = false;
    for (let q = 0; q < 8; q++) {
      const a = (q / 8) * 2 * Math.PI;
      const x = lon + DMath.cos(a) * kmLon, y = lat + DMath.sin(a) * kmLat;
      const hh = tm.sampler.height(x, y, 0.05);
      if (hh > best) {
        best = hh;
        [lon, lat] = [x, y];
        moved = true;
      }
    }
    if (!moved) break;
  }
  return [lon, lat];
}

/** The nearest dry land to a point, searched outward in rings up to `km`. */
export function landNear(tm: TownManager, lon: number, lat: number, km: number): [number, number] | null {
  const kLat = 1 / 111.2, kLon = kLat / Math.max(0.05, DMath.cos((lat * Math.PI) / 180));
  const ok = (x: number, y: number) => tm.sampler.height(x, y, 0.02) > 0 && !tm.sampler.isWater(x, y);
  if (ok(lon, lat)) return [lon, lat];
  for (let d = 0.5; d <= km; d += d < 4 ? 0.5 : 1.5) {
    for (let q = 0; q < 24; q++) {
      const x = lon + DMath.cos((q / 24) * 2 * Math.PI) * d * kLon, y = lat + DMath.sin((q / 24) * 2 * Math.PI) * d * kLat;
      if (ok(x, y)) return [x, y];
    }
  }
  return null;
}

export function shrinesIn(tm: TownManager, key: number): NaturalShrine[] {
  if (!tm.shrineBins) {
    tm.shrineBins = new Map();
    for (const sh of tm.themes()?.shrines ?? []) {
      const bk = tm.blockKey(Math.floor(sh.lon) + 180, Math.floor(sh.lat) + 90);
      (tm.shrineBins.get(bk) ?? tm.shrineBins.set(bk, []).get(bk)!).push(sh);
    }
  }
  return tm.shrineBins.get(key) ?? [];
}
