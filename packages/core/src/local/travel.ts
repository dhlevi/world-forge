/**
 * The travel map's ground rules: what each travel step (one local-map chunk, 96 m) costs to cross,
 * and the best route between two places. Worked out from the world itself (terrain at full
 * detail, water, rivers, biome, roads and tracks, settlements) without making the chunks, so a
 * journey of a hundred kilometres can be planned at once.
 *
 * Cells are the local map's chunk grid (local/chunk.ts): cell (cx, cy) is chunk (cx, cy).
 */
import { CHUNK, TILE_M, type LocalWorld } from './chunk';
import { FORD_HALF_M, TRACK_DEG } from './chunk-shared';
import { Biome } from '../gen/biomes';
import { SP } from '../gen/special';
import { MinHeap } from '../gen/heap';
import { DMath } from '../dmath';

const sq = (x: number): number => x * x;

export const STEP_M = CHUNK * TILE_M;

/** What a travel step is like, for costs and for the player. */
export interface TravelCell {
  /** Cannot be crossed on foot (sea, lake, a river too deep to ford). */
  blocked: boolean;
  /** The best way through: a road, a track, streets, or none. */
  way: 'road' | 'track' | 'street' | '';
  /** A river to ford (no bridge). */
  ford: boolean;
  /** A river too deep to ford but not too wide to swim or cross on a raft (no bridge; backlog T3). */
  swim: boolean;
  biome: number;
  /** Elevation (m) at the centre. */
  elev: number;
  /** Minutes to walk across it (before slope). */
  baseMin: number;
  /** Its special ground (gen/special.ts, `SP`; 0: none). */
  special?: number;
  /** A river crossed off the roads (local/crossings.ts; water.md, W3): over a footbridge, timber bridge or fallen tree, or by a ferry (a fee). */
  crossing?: 'bridge' | 'ferry';
}

/**
 * How much slower special ground is to cross off the ways (backlog R1): lava fields of sharp
 * clinker, glaciers with their crevasses to go round, canyons and cliffs with their rock faces.
 * (A glacier high up is wild ground already, as all high mountain is: `wildness`.)
 */
const SPECIAL_SLOW: Record<number, number> = { [SP.lava]: 1.6, [SP.glacier]: 1.5, [SP.canyon]: 1.5, [SP.cliff]: 1.3, [SP.ash]: 1.3, [SP.geothermal]: 1.2, [SP.fungal]: 1.2 };

/** Walking speed (km/h) off the road, by biome. */
const SPEED: Record<number, number> = {
  [Biome.IceSheet]: 1.5, [Biome.Tundra]: 3, [Biome.BorealForest]: 2.8, [Biome.ColdDesert]: 3.5,
  [Biome.Grassland]: 4, [Biome.Shrubland]: 3.2, [Biome.TemperateForest]: 3, [Biome.TemperateRainforest]: 2.2,
  [Biome.HotDesert]: 3, [Biome.Savanna]: 3.8, [Biome.TropicalDryForest]: 2.6, [Biome.TropicalRainforest]: 1.6,
  [Biome.Alpine]: 2, [Biome.MontaneForest]: 2.4, [Biome.Wetland]: 1.5, [Biome.Mangrove]: 1.2,
  [Biome.Riparian]: 3.5, [Biome.SaltFlat]: 4,
};
const WAY_SPEED = { road: 5, street: 4.5, track: 4.2, '': 0 };

/** How far the land is seen (m) on level ground, by biome. */
const SIGHT: Record<number, number> = {
  [Biome.IceSheet]: 5000, [Biome.Tundra]: 4500, [Biome.BorealForest]: 1500, [Biome.ColdDesert]: 5000,
  [Biome.Grassland]: 4000, [Biome.Shrubland]: 3000, [Biome.TemperateForest]: 1500, [Biome.TemperateRainforest]: 1000,
  [Biome.HotDesert]: 5000, [Biome.Savanna]: 3500, [Biome.TropicalDryForest]: 1500, [Biome.TropicalRainforest]: 800,
  [Biome.Alpine]: 5000, [Biome.MontaneForest]: 1500, [Biome.Wetland]: 2500, [Biome.Mangrove]: 800,
  [Biome.Riparian]: 2500, [Biome.SaltFlat]: 6000,
};

const DEG = Math.PI / 180;

interface Seg { ax: number; ay: number; bx: number; by: number; cls: 'road' | 'track' }

/** A river wider than this (half its width, m) cannot be forded (the local map's deep channel: local/chunk-shared.ts); wider than the second, not swum or rafted either. */
export { FORD_HALF_M };
export const SWIM_HALF_M = 60;
/** Minutes to swim a river or raft it across, beyond the step's walk (the search adds more, to seek a bridge). */
const SWIM_MIN = 30, FORD_MIN = 15;
/** Minutes waiting for a ferry and crossing on it, beyond the step's walk. */
export const FERRY_MIN = 25;

/**
 * Mountains off the ways (from play, 30 November 2026): above this height (m), or in alpine
 * country, ground with no road or track over it is wild (scree, rock and cliff), and above the
 * second, high (snow, ice and thin air). Wild ground is slow and dangerous to cross, so a route
 * looks for the road over a pass instead (docs/design/navigation.md, Mountain passes).
 */
export const MOUNTAIN_M = 1800, HIGH_M = 2600;
/** How much slower wild and high ground is than its biome's pace, and what crossing a step of it costs a route's search beyond its minutes (minutes). */
const WILD_SLOW = [1, 1.8, 3], WILD_RISK = [0, 30, 120];
/** Steeper than this (rise over run) off the ways is a scramble: slower still, and a risk. */
export const SCRAMBLE = 0.3;

/** What a cell to be gone round costs the search, each (minutes). */
const SHUN = 200;

/** How far (cells) either side of the straight way a route looks when mountains lie across it (some 25 km). */
const WILD_PAD = 260;
/** A way that stops short of where it was to go is worth setting out on only if it ends nearer by so many cells (2 km). */
const NEARER = 20;

/** How wild a cell is: 0 (a way over it, or lowland), 1 (mountain), 2 (high mountain). */
export function wildness(c: TravelCell): 0 | 1 | 2 {
  if (c.way || c.blocked) return 0;
  if (c.elev >= HIGH_M || (c.biome === Biome.IceSheet && c.elev >= MOUNTAIN_M)) return 2;
  return c.elev >= MOUNTAIN_M || c.biome === Biome.Alpine ? 1 : 0;
}

/** How a route is chosen (the travel map's choices): the quickest (default), the most direct, or keeping to the roads; and whether to go round rivers to be forded (and never to swim one). */
export interface RouteOptions {
  mode?: 'fastest' | 'direct' | 'roads';
  avoidFords?: boolean;
  /** Places to be gone round, if there is any other way: their middle, and how far about them (km). */
  avoid?: { lon: number; lat: number; km: number }[];
}

export class TravelGrid {
  private cells = new Map<number, TravelCell>();
  private roadIdx: Map<number, number[]> | null = null;
  /** The villages' tracks in lon/lat, by 0.05° bucket. */
  private tracks = new Map<number, Seg[]>();

  constructor(readonly lw: LocalWorld) {}

  private key(cx: number, cy: number): number {
    return (cx + 1048576) * 2097152 + (cy + 1048576);
  }

  /** The world's roads by 0.05° bucket: which stretch of which, two numbers to each (there are some eight hundred thousand). */
  private roads(): Map<number, number[]> {
    if (this.roadIdx) return this.roadIdx;
    const idx = new Map<number, number[]>();
    this.lw.world.roads.features.forEach((f, r) => {
      const c = f.geometry.coordinates;
      for (let i = 0; i + 1 < c.length; i++) {
        if (Math.abs(c[i][0] - c[i + 1][0]) > 2) continue;
        for (let ky = Math.floor(Math.min(c[i][1], c[i + 1][1]) * 20); ky <= Math.floor(Math.max(c[i][1], c[i + 1][1]) * 20); ky++) {
          for (let kx = Math.floor(Math.min(c[i][0], c[i + 1][0]) * 20); kx <= Math.floor(Math.max(c[i][0], c[i + 1][0]) * 20); kx++) {
            const k = (kx + 4000) * 8000 + (ky + 2000), l = idx.get(k);
            if (l) l.push(r, i);
            else idx.set(k, [r, i]);
          }
        }
      }
    });
    this.roadIdx = idx;
    return idx;
  }

  /** Tracks of the villages' blocks are added as the blocks are reached. */
  private blocksDone = new Set<number>();
  private ensureBlock(lon: number, lat: number): void {
    const near = Math.floor(lon * 20) * 100000 + Math.floor(lat * 20);
    if (this.nearDone.has(near)) return;
    this.nearDone.add(near);
    for (const [bx, by] of this.lw.trackBlocks(lon, lat, TRACK_DEG + 0.05)) this.addBlock(bx, by);
  }
  /** The 0.05° squares whose tracks (of every block that may reach them) are in. */
  private nearDone = new Set<number>();

  private addBlock(bx: number, by: number): void {
    const k = (bx + 400) * 1000 + by + 200;
    if (this.blocksDone.has(k)) return;
    this.blocksDone.add(k);
    const idx = this.tracks;
    for (const f of this.lw.towns.blockAt(bx, by).tracks) {
      const c = f.geometry.coordinates;
      for (let i = 0; i + 1 < c.length; i++) {
        const s: Seg = { ax: c[i][0], ay: c[i][1], bx: c[i + 1][0], by: c[i + 1][1], cls: 'track' };
        const kk = (Math.floor(s.ax * 20) + 4000) * 8000 + (Math.floor(s.ay * 20) + 2000);
        let l = idx.get(kk);
        if (!l) idx.set(kk, (l = []));
        l.push(s);
      }
    }
  }

  /** The best way within reach of a point (lon/lat), if any. */
  private wayAt(lon: number, lat: number): 'road' | 'track' | '' {
    this.ensureBlock(lon, lat);
    const roads = this.roads(), feats = this.lw.world.roads.features;
    const mLon = 111320 * DMath.cos(lat * DEG), mLat = 110540;
    const reach = STEP_M * 0.6;
    /** Whether a stretch passes within reach of the point. */
    const reaches = (lon0: number, lat0: number, lon1: number, lat1: number): boolean => {
      const ax = (lon0 - lon) * mLon, ay = (lat0 - lat) * mLat, vx = (lon1 - lon) * mLon - ax, vy = (lat1 - lat) * mLat - ay, l2 = vx * vx + vy * vy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, -(ax * vx + ay * vy) / l2)) : 0, ex = ax + vx * t, ey = ay + vy * t;
      return ex * ex + ey * ey <= reach * reach;
    };
    let best: 'road' | 'track' | '' = '';
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const k = (Math.floor(lon * 20) + dx + 4000) * 8000 + (Math.floor(lat * 20) + dy + 2000), r = roads.get(k);
      for (let j = 0; r && j < r.length; j += 2) {
        const f = feats[r[j]], a = f.geometry.coordinates[r[j + 1]], b = f.geometry.coordinates[r[j + 1] + 1];
        if (!reaches(a[0], a[1], b[0], b[1])) continue;
        if (f.properties.cls !== 'track') return 'road';
        best = 'track';
      }
      for (const s of this.tracks.get(k) ?? []) if (reaches(s.ax, s.ay, s.bx, s.by)) best = 'track';
    }
    return best;
  }

  /** A travel cell (cached). */
  cell(cx: number, cy: number): TravelCell {
    const k = this.key(cx, cy);
    const hit = this.cells.get(k);
    if (hit) return hit;
    const lw = this.lw;
    const ll = lw.tileLL(cx * CHUNK + CHUNK / 2, cy * CHUNK + CHUNK / 2);
    const s = lw.towns.sampler;
    const h = s.height(ll[0], ll[1], 0.2);
    const { raster } = lw.world;
    const i = ((Math.floor(((ll[0] + 180) / 360) * raster.W) % raster.W) + raster.W) % raster.W;
    const j = Math.min(raster.H - 1, Math.max(0, Math.floor(((90 - ll[1]) / 180) * raster.H)));
    const biome = raster.biome[j * raster.W + i], special = raster.special?.[j * raster.W + i] ?? 0;
    let way: TravelCell['way'] = this.wayAt(ll[0], ll[1]);
    if (!way && lw.inSettlement(ll[0], ll[1])) way = 'street';
    const water = s.isWater(ll[0], ll[1], h);
    // A river crosses the step if its course passes anywhere in it, not only under its middle (from
    // play, 15 December 2026: a route stepped over a river between two cells' middles): within the
    // reach of the cell's corners of the river's line. (Its middle in the river, for a wide one that blocks.)
    // (Out of the local frame's middle a cell's metres are not the world's: measured to its corner.)
    const cn = lw.tileLL(cx * CHUNK, cy * CHUNK);
    const cornerM = DMath.hypot2((cn[0] - ll[0]) * 111320 * DMath.cos(ll[1] * DEG), (cn[1] - ll[1]) * 110540);
    // (With a margin: the meanders bend a river's line a little differently seen from each point.)
    const rb = s.riverLine(ll[0], ll[1], cornerM * 1.1 + 40);
    const midRiver = !!rb && rb.bankM < 0;
    const river = !!rb;
    // A crossing off the roads (water.md, W3): a bridge of some kind, else a ferry.
    let crossing: TravelCell['crossing'];
    if (river && way !== 'road' && !water) {
      const near = lw.crossings.near(ll[0], ll[1], cornerM * 1.05);
      crossing = near.some((c) => c.kind !== 'ferry') ? 'bridge' : near.length ? 'ferry' : undefined;
    }
    // Roads bridge rivers; elsewhere a narrow river is forded, a deeper one swum or rafted, and a very wide one blocks.
    const blocked = (water && way !== 'road') || (midRiver && !way && !crossing && rb!.halfM > SWIM_HALF_M);
    const swim = river && !blocked && !way && !crossing && rb!.halfM > FORD_HALF_M;
    const ford = river && !blocked && !swim && !crossing && way !== 'road';
    const speed = way ? WAY_SPEED[way] : (SPEED[biome] ?? 3) / (SPECIAL_SLOW[special] ?? 1);
    const c: TravelCell = { blocked, way, ford, swim, biome, elev: Math.round(h), baseMin: (STEP_M / 1000 / speed) * 60 + (ford ? FORD_MIN : 0) + (swim ? SWIM_MIN : 0) + (crossing === 'ferry' ? FERRY_MIN : 0), ...(special ? { special } : {}), ...(crossing ? { crossing } : {}) };
    this.cells.set(k, c);
    if (this.cells.size > 400000) this.cells.clear();
    return c;
  }

  /**
   * How far the land can be seen from a cell (m), for discovering it: by what grows there (far
   * over steppe and snow, little in forest and jungle) and by how far the cell stands above the
   * country about it (a hill or a ridge sees much further).
   */
  sightM(cx: number, cy: number): number {
    const c = this.cell(cx, cy);
    const base = SIGHT[c.biome] ?? 3000;
    // Height above the land about a kilometre round.
    const R = 10;
    const around = (this.cell(cx + R, cy).elev + this.cell(cx - R, cy).elev + this.cell(cx, cy + R).elev + this.cell(cx, cy - R).elev) / 4;
    const rise = Math.max(0, c.elev - around);
    return Math.round(Math.min(12000, base * (1 + Math.min(2, rise / 80))));
  }

  /**
   * Minutes to step from one cell into a neighbour (diagonal steps are longer), with Tobler's
   * hiking rule for the slope; Infinity if the step cannot be made.
   */
  stepMinutes(ax: number, ay: number, bx: number, by: number): number {
    const a = this.cell(ax, ay), b = this.cell(bx, by);
    if (b.blocked) return Infinity;
    const diag = ax !== bx && ay !== by ? Math.SQRT2 : 1;
    const run = STEP_M * diag;
    const slope = (b.elev - a.elev) / run;
    // Tobler: speed falls off either side of a gentle downhill.
    const tobler = DMath.exp(-3.5 * Math.abs(slope + 0.05)) / DMath.exp(-3.5 * 0.05);
    const factor = b.way === 'road' || b.way === 'street' ? Math.max(0.5, tobler) : Math.max(0.15, tobler);
    // The same river across two steps is crossed once: its wading, swimming or ferry counted in the first.
    const again = (a.ford && b.ford ? FORD_MIN : 0) + (a.swim && b.swim ? SWIM_MIN : 0) + (a.crossing === 'ferry' && b.crossing === 'ferry' ? FERRY_MIN : 0);
    // Off the ways, a scramble up or down a steep slope, and wild mountain ground, are slower still.
    const scramble = !b.way && Math.abs(slope) > SCRAMBLE ? 1 + (Math.abs(slope) - SCRAMBLE) * 8 : 1;
    return (((b.baseMin - again) * diag) / Math.min(1.1, factor)) * scramble * WILD_SLOW[wildness(b)];
  }

  /**
   * A route toward cell b: all the way if it is near enough, otherwise one leg of about `legCells`
   * steps toward it (ending on open ground near the straight line), to be followed by the next
   * when it is walked. `partial` says whether b is still ahead.
   */
  routeToward(ax: number, ay: number, bx: number, by: number, legCells = 600, o: RouteOptions = {}): { cells: [number, number][]; minutes: number; partial: boolean } | null {
    const d = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
    if (d <= legCells) {
      const r = this.route(ax, ay, bx, by, 250000, o);
      return r ? { ...r, partial: false } : null;
    }
    const f = legCells / d;
    const mx = Math.round(ax + (bx - ax) * f), my = Math.round(ay + (by - ay) * f);
    // To the nearest open cell to the leg's end; or, where that cannot be come to (it is over the
    // water), as near to it as the land goes. One search, not one for every cell about it: each may
    // look over all the country (from a start by a strait, 1 January 2027: minutes of looking).
    for (let r = 0; r <= 40; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || this.cell(mx + dx, my + dy).blocked || (o.avoid ?? []).some((a) => this.within(a, mx + dx, my + dy))) continue;
      const leg = this.route(ax, ay, mx + dx, my + dy, 250000, o, true);
      return leg ? { ...leg, partial: true } : null;
    }
    return null;
  }

  private within(a: { lon: number; lat: number; km: number }, x: number, y: number): boolean {
    const p = this.lw.frame.fromLL(a.lon, a.lat);
    return DMath.hypot2((x + 0.5) * STEP_M - p[0], -(y + 0.5) * STEP_M - p[1]) < a.km * 1000;
  }

  /**
   * The cells along a line of road or track (lon/lat: local/way-net.ts, `follow`) from cell a, in order (without a), and how far along
   * the line each lies (km); the ground between a and the line's start walked by a route. Where the line cannot be kept to (a ford
   * too deep, a shore), the way round. Null if there is none.
   */
  along(ax: number, ay: number, pts: [number, number][]): { cells: [number, number][]; km: number[] } | null {
    const cells: [number, number][] = [], km: number[] = [];
    let at: [number, number] = [ax, ay], far = 0;
    const raw: { c: [number, number]; km: number }[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = this.lw.frame.fromLL(pts[i][0], pts[i][1]), q = i ? this.lw.frame.fromLL(pts[i - 1][0], pts[i - 1][1]) : p;
      const d = DMath.hypot2(p[0] - q[0], p[1] - q[1]), n = Math.max(1, Math.ceil(d / (STEP_M / 3)));
      for (let k = 1; k <= n; k++) {
        const x = q[0] + ((p[0] - q[0]) * k) / n, y = q[1] + ((p[1] - q[1]) * k) / n, c: [number, number] = [Math.floor(x / STEP_M), Math.floor(-y / STEP_M)];
        if (!raw.length || raw[raw.length - 1].c[0] !== c[0] || raw[raw.length - 1].c[1] !== c[1]) raw.push({ c, km: (far + (d * k) / n) / 1000 });
      }
      far += d;
    }
    // Corners cut: a cell whose neighbours before and after touch is left out.
    const line: typeof raw = [];
    raw.forEach((r, i) => {
      const a = line[line.length - 1], b = raw[i + 1];
      if (!(a && b && Math.max(Math.abs(a.c[0] - b.c[0]), Math.abs(a.c[1] - b.c[1])) <= 1)) line.push(r);
    });
    for (const r of line) {
      const d = Math.max(Math.abs(r.c[0] - at[0]), Math.abs(r.c[1] - at[1]));
      if (!d || this.cell(r.c[0], r.c[1]).blocked) continue;
      const by = d === 1 && this.stepMinutes(at[0], at[1], r.c[0], r.c[1]) < Infinity ? [r.c] : this.route(at[0], at[1], r.c[0], r.c[1], 60000, { mode: 'roads' })?.cells;
      if (!by) return cells.length ? { cells, km } : null;
      for (const c of by) {
        cells.push(c);
        km.push(r.km);
      }
      at = r.c;
    }
    return { cells, km };
  }

  /**
   * The route from cell a to cell b by the options' choice (the quickest, by default): the cells in
   * order (without a), and the minutes it takes to walk. Searches at most `maxNodes` cells; null if
   * there is no way within that (with `near`: the way to the cell nearest b that was come to, if it is
   * nearer b than a is).
   */
  route(ax: number, ay: number, bx: number, by: number, maxNodes = 250000, o: RouteOptions = {}, near = false): { cells: [number, number][]; minutes: number } | null {
    if (this.cell(bx, by).blocked) return null;
    const span = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
    let pad = Math.max(24, Math.ceil(span * 0.35));
    // Mountains on the straight way: room to look for the road over a pass, some way off.
    if (o.mode !== 'direct' && pad < WILD_PAD) {
      for (let k = 0; k <= span; k += 3) {
        const f = span ? k / span : 0;
        if (wildness(this.cell(Math.round(ax + (bx - ax) * f), Math.round(ay + (by - ay) * f)))) {
          pad = WILD_PAD;
          break;
        }
      }
    }
    const x0 = Math.min(ax, bx) - pad, y0 = Math.min(ay, by) - pad;
    const w = Math.abs(bx - ax) + 2 * pad + 1, h = Math.abs(by - ay) + 2 * pad + 1;
    if (w * h > 9e6) return null;
    const g = new Float64Array(w * h).fill(Infinity), time = new Float64Array(w * h);
    const from = new Int32Array(w * h).fill(-1);
    const closed = new Uint8Array(w * h);
    const idx = (x: number, y: number) => (y - y0) * w + (x - x0);
    // Fastest possible pace (a road on the flat), so the estimate never overshoots.
    const best = (STEP_M / 1000 / WAY_SPEED.road) * 60 / 1.1;
    const hEst = (x: number, y: number) => {
      const dx = Math.abs(x - bx), dy = Math.abs(y - by);
      return best * (Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy));
    };
    const shun = (o.avoid ?? []).map((a) => {
      const p = this.lw.frame.fromLL(a.lon, a.lat);
      return { x: p[0] / STEP_M, y: -p[1] / STEP_M, r2: sq((a.km * 1000) / STEP_M) };
      // (Not one that the way begins or ends in: there is no going round that.)
    }).filter((a) => sq(ax + 0.5 - a.x) + sq(ay + 0.5 - a.y) >= a.r2 && sq(bx + 0.5 - a.x) + sq(by + 0.5 - a.y) >= a.r2 && a.x > x0 - 99 && a.y > y0 - 99 && a.x < x0 + w + 99 && a.y < y0 + h + 99);
    const heap = new MinHeap(4096);
    const s = idx(ax, ay);
    let t = idx(bx, by), nearest = s, left = hEst(ax, ay) - best * NEARER;
    g[s] = 0;
    heap.push(s, hEst(ax, ay));
    let n = 0;
    while (heap.size) {
      const k = heap.pop();
      if (closed[k]) continue;
      closed[k] = 1;
      if (k === t) break;
      if (++n > maxNodes) break;
      const x = x0 + (k % w), y = y0 + Math.floor(k / w);
      if (near && hEst(x, y) < left) {
        nearest = k;
        left = hEst(x, y);
      }
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < x0 || ny < y0 || nx >= x0 + w || ny >= y0 + h) continue;
        const k2 = idx(nx, ny);
        if (closed[k2]) continue;
        const m = this.stepMinutes(x, y, nx, ny);
        if (m === Infinity || (o.avoidFords && this.cell(nx, ny).swim)) continue;
        const ng = g[k] + this.stepCost(nx, ny, m, dx && dy ? Math.SQRT2 : 1, best, o) + (shun.some((a) => sq(nx + 0.5 - a.x) + sq(ny + 0.5 - a.y) < a.r2) ? SHUN : 0);
        if (ng >= g[k2]) continue;
        g[k2] = ng;
        time[k2] = time[k] + m;
        from[k2] = k;
        heap.push(k2, ng + hEst(nx, ny));
      }
    }
    if (!closed[t]) {
      if (nearest === s) return null;
      t = nearest;
    }
    const cells: [number, number][] = [];
    for (let k = t; k !== s; k = from[k]) cells.push([x0 + (k % w), y0 + Math.floor(k / w)]);
    cells.reverse();
    return { cells, minutes: time[t] };
  }

  /**
   * What a step costs the search, by the route's choice: its minutes (the quickest); nearly its
   * length alone (the most direct, over rough ground and all); its minutes off the roads and tracks
   * three times over (keeping to the roads); a ford four hours' worth (going round rivers); and a
   * river to swim or raft eight hours' worth always, so a bridge within a day's detour is taken;
   * wild and high mountain ground off the ways, and steep scrambles, its danger besides (but for
   * the most direct route, chosen knowingly), so the road over a pass is taken.
   * Never less than the quickest pace's minutes for its length, so the search's estimate holds.
   */
  private stepCost(x: number, y: number, minutes: number, run: number, best: number, o: RouteOptions): number {
    const c = this.cell(x, y);
    let cost = minutes;
    if (o.mode === 'direct') cost = best * run * 1.5 + minutes * 0.1;
    else if (o.mode === 'roads' && c.way !== 'road' && c.way !== 'track' && c.way !== 'street') cost = minutes * 3;
    if (o.avoidFords && c.ford) cost += 240;
    if (c.swim) cost += 480;
    if (o.mode !== 'direct') cost += WILD_RISK[wildness(c)] * run;
    return cost;
  }
}
