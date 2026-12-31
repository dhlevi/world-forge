import { type Wonder, wonderOf, WONDERS } from '../lairs/wonders';
import { SP } from '../gen/special';
import { curseOfHeart } from '../nature/curses';
import type { CurseHeart } from '../gen/special';
import { distKm, pxPerMeterZ20, smoothstep, cellAt } from '../gen/grid';
import { hash32, hashString, mulberry32, pick } from '../gen/rng';
import { SETTLEMENTS as S } from '../gen/config';
import { DetailSampler } from '../gen/detail';
import { Biome } from '../gen/biomes';
import { chaikin } from '../gen/rivers';
import { RiverIndex } from '../gen/river-index';
import {
  type AbandonCause, type RoadClass, type RoadFeature, type Settlement, type VillageKind, habitability, makeSettlement, trimEnds,
} from '../gen/settlements';
import type { GeneratedWorld } from '../gen/world';
import type { Pt } from './geom';
import { LocalFrame, type PlanFeature, PlanOut } from './plan';
import { type TreeMode, treeTown } from './treetown';
import { illustrate } from './illustrate';
import { LAND, LocalTerrain, RIVER, SEA } from './terrain';
import { buildCity } from './city';
import { buildVillage, secretWell } from './village';
import { deepCave, deepSettlements } from './deep-towns';
import { deepKeeps } from '../gen/deep-keeps';
import { Ground } from './ground';
import { NameBank, type Named, dungeonName, lairName } from '../names/names';
import { type DungeonSite } from '../dungeons/core';
import type { LairSite } from '../lairs/lair';
import { loreFor } from '../lore/realm';
import { type Order, worldOrders } from '../lore/orders';
import { type NaturalShrine, type WorldThemes, worldThemes } from '../lore/themes';
import { CULTURES } from '../names/cultures';
import { BUNDLE } from '../names/bundles';
import { DMath } from '../dmath';
import { thousands } from '../format';

/** Zoom from which regional villages are generated, and town / village plans. */
import { FOREST_BIOMES, LAPSE, inBlock, wrapLon, type FrontCamp, type PassSpot } from './country';
import { climb, frontCamps, isHighGround, landNear, mineSite, passesIn, shoreline, shrinesIn, slopeAt, villageName } from './country';
import { chapterHouses, ensureWater, holdEntry, mineEntry, noticeBoards, prisonEntry, underground, wellEntry } from './plan-entries';
import { pointInPoly } from './geom';
export const VILLAGE_ZOOM = 7.5;
export const TOWN_PLAN_ZOOM = 11.5;
export const VILLAGE_PLAN_ZOOM = 12.5;
const MAX_PLANS = 40;

const AGO: Record<AbandonCause, [number, number]> = {
  plague: [40, 300], war: [15, 200], famine: [30, 200], raiders: [10, 120], flood: [20, 150], ash: [5, 120], curse: [60, 400], dragon: [20, 250], drought: [20, 200],
};
/** The tale told of an abandoned village. */
function abandonStory(cause: AbandonCause, n: string, ago: string, r: () => number, region?: string): string {
  const tale: Record<AbandonCause, string[]> = {
    plague: [`The plague came to ${n} ${ago}. The dead were buried in a pit beyond the chapel, and the living fled; no one has wanted the houses since.`, `${ago[0].toUpperCase()}${ago.slice(1)} a sickness came to ${n} with a pedlar's pack. Within a season half the village was dead, and the rest burned their houses and left.`],
    war: [`${n} was burned in a war ${ago}, when two lords' armies crossed here. The survivors never came back to rebuild.`, `Soldiers quartered in ${n} ${ago} took its grain and its young men; by spring the village was empty.`],
    famine: [`Three harvests failed in a row ${ago}. The people of ${n} ate their seed corn, then their animals, then left.`],
    raiders: [`Raiders came to ${n} ${ago}, at night, and carried off everyone they could take. The rest moved to safer country.`],
    flood: [`The river rose over ${n} ${ago} and did not go down for a month. The people moved to higher ground and left their houses to the silt.`],
    ash: [`Ash fell on ${n} ${ago} for nine days without stopping. The fields were buried, the roofs gave way, and the people fled.`],
    drought: [`The wells of ${n} ran dry ${ago} and did not fill again. Its people took what they could carry and went to find water.`],
    dragon: [`A dragon took ${n}'s herds ${ago}, then its granary, then its people. Scorched bones still lie in the lanes.`],
    curse: [`${n} lies within ${region ?? 'a cursed land'}. When the curse fell ${ago}, its people sickened and fled, and the houses have stood empty since.`],
  };
  const tail = pick(r, [
    'Travellers do not stop there.', 'Shepherds say lights are seen in the houses on some nights.', 'Something has been living in the old houses since.',
    'Its people buried their valuables before they left, and never came back for them.', 'The nearest village will not speak of it.', '',
  ]);
  return [pick(r, tale[cause]), tail].filter(Boolean).join(' ');
}

/** Lon/lat point bins for radius queries in km (wraps east-west). */
class PointIndex<T> {
  /** Each bin's points, one after another: longitude, latitude; and what is at each, where anything is (the roads' points, some eight hundred thousand, are only points). */
  private bins = new Map<number, { at: number[]; v: T[] | null }>();
  private nX: number;

  constructor(private cellDeg: number) {
    this.nX = Math.round(360 / cellDeg);
  }

  private key(ix: number, iy: number) {
    return iy * this.nX + ((ix % this.nX) + this.nX) % this.nX;
  }

  add(lon: number, lat: number, v: T): void {
    lon = wrapLon(lon);
    const k = this.key(Math.floor((lon + 180) / this.cellDeg), Math.floor((lat + 90) / this.cellDeg));
    const b = this.bins.get(k);
    if (b) {
      b.at.push(lon, lat);
      b.v?.push(v);
    } else this.bins.set(k, { at: [lon, lat], v: v === null ? null : [v] });
  }

  forEach(lon: number, lat: number, km: number, cb: (v: T, d: number, lon: number, lat: number) => void): void {
    const dLat = km / 111.2;
    const maxLat = Math.min(89, Math.abs(lat) + dLat);
    const dLon = Math.min(180, km / (111.2 * DMath.cos((maxLat * Math.PI) / 180)));
    const iy0 = Math.floor((lat - dLat + 90) / this.cellDeg), iy1 = Math.floor((lat + dLat + 90) / this.cellDeg);
    const lonW = wrapLon(lon);
    const ix0 = Math.floor((lonW - dLon + 180) / this.cellDeg), ix1 = Math.min(ix0 + this.nX - 1, Math.floor((lonW + dLon + 180) / this.cellDeg));
    for (let iy = iy0; iy <= iy1; iy++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        const b = this.bins.get(this.key(ix, iy));
        if (!b) continue;
        for (let i = 0; i < b.at.length; i += 2) {
          const d = distKm(lon, lat, b.at[i], b.at[i + 1]);
          if (d <= km) cb(b.v ? b.v[i / 2] : (null as T), d, b.at[i], b.at[i + 1]);
        }
      }
    }
  }

  nearest(lon: number, lat: number, km: number, filter?: (v: T) => boolean) {
    let best: { v: T; d: number; lon: number; lat: number } | null = null;
    this.forEach(lon, lat, km, (v, d, x, y) => {
      if ((!best || d < best.d) && (!filter || filter(v))) best = { v, d, lon: x, lat: y };
    });
    return best as { v: T; d: number; lon: number; lat: number } | null;
  }
}

export interface Block {
  villages: Settlement[];
  tracks: RoadFeature[];
  /** Caves and glades. */
  lairs: LairSite[];
  /** Towers, crypts, ruins and mines. */
  dungeons: DungeonSite[];
}

/** A searchable village, cave or glade (sent from the towns worker). */
export interface IndexEntry {
  id: string;
  name: string;
  tier: 'village' | 'lair';
  kind: string;
  lon: number;
  lat: number;
  info?: string;
  /** The name in English, where it differs. */
  en?: string;
}

/** Spacing (km) of cave and glade candidates; only suitable ground keeps one (about one per 30–40 km there). */
const LAIR_SPACING_KM = 30;
/** Spacing (km) of the candidates for the places worth finding (lairs/wonders.ts); few are kept but where the ground suits them. */
const WONDER_SPACING_KM = 37;
/** Their icons on the atlas. */
const WONDER_ICON: Partial<Record<Wonder, string>> = { druid: 'dun-circle', dryad: 'lair-glade-dryad', witch: 'lair-glade-witch', pools: 'poi-pool', lake: 'poi-pool', geysers: 'poi-geyser' };

/** What of them a spot may hold, by its ground, if the dice say so. */
function wonderAt(biome: Biome, special: number, h: number, races: boolean, rr: (k: number) => number): Wonder | null {
  const spring = (): Wonder => (rr(4) < 0.42 ? 'pools' : rr(4) < 0.72 ? 'geysers' : 'lake');
  const x = rr(3);
  if (special === SP.geothermal) return x < 0.95 ? spring() : null;
  if (special === SP.volcanic) return x < 0.3 ? spring() : null;
  if (special !== SP.none) return null;
  switch (biome) {
    case Biome.Wetland: case Biome.Mangrove: return x < 0.5 ? 'witch' : null;
    case Biome.HotDesert: case Biome.ColdDesert: return x < (biome === Biome.HotDesert ? 0.16 : 0.08) ? 'oasis' : x > 0.975 ? 'lake' : null;
    case Biome.SaltFlat: return x < 0.3 ? 'lake' : null;
    case Biome.IceSheet: return null;
    default:
  }
  // Hot springs in the hills and mountains, far from any fire on the maps.
  if (h > 500 && x > 0.96) return spring();
  if (FOREST_BIOMES.has(biome)) return x < 0.13 ? 'druid' : x < 0.27 ? (races ? 'dryad' : null) : x < 0.29 && h < 200 ? 'witch' : null;
  return biome === Biome.Riparian && x < 0.12 ? (races && x < 0.07 ? 'dryad' : 'druid') : null;
}

/** Where a prison fort stands, for the location title. */
const FORT_WHERE: Record<string, string> = { island: 'on an island off the coast', crag: 'on a mountain crag', marsh: 'in the marshes', moor: 'on lonely moorland' };
/** Spacing (km) of tower, crypt and ruin candidates (most are kept on land, so roughly one per 45 km). */
const DUNGEON_SPACING_KM = 45;

export interface TownUpdate {
  villagesChanged: boolean;
  plansChanged: boolean;
  pending: boolean;
}

export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

type FC<F> = { type: 'FeatureCollection'; features: F[] };

/** The parts of a generated world the town manager needs (posted to its worker). */
/** What the towns need of the world; with `politics` (and `labels`), army camps stand on the borders of realms at war. */
export type TownWorld = Pick<GeneratedWorld, 'raster' | 'settlements' | 'roads' | 'rivers'> & Partial<Pick<GeneratedWorld, 'politics' | 'labels'>>;

/** Plan road widths (m), as the map draws them. */
const ROAD_W: Record<string, number> = { major: 7, minor: 5, path: 1.6, track: 3.5 };

/**
 * Takes away the plain houses that stand on a road (a suburb's houses laid out along a road
 * can reach into it): any whose footprint reaches more than half a metre into the road. Halls,
 * shops and other buildings with a part to play are kept (the illustrated plan gives them a
 * passage for the road). The other buildings keep their ids.
 */
function clearRoads(out: PlanOut, frame: LocalFrame): void {
  const segs: { a: Pt; b: Pt; r: number }[] = [];
  for (const f of out.features) {
    if (f.properties.kind !== 'road' || f.geometry.type !== 'LineString') continue;
    const r = (ROAD_W[String(f.properties.cls ?? '')] ?? 3.5) / 2 - 0.5;
    if (r <= 0.3) continue;
    const pts = f.geometry.coordinates.map((c) => frame.fromLL(c[0], c[1]));
    for (let i = 0; i + 1 < pts.length; i++) segs.push({ a: pts[i], b: pts[i + 1], r });
  }
  if (!segs.length) return;
  const segDist = (p: Pt, a: Pt, b: Pt) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
    return DMath.hypot2(a[0] + dx * t - p[0], a[1] + dy * t - p[1]);
  };
  const keep = out.features.filter((f) => {
    const p = f.properties;
    if (p.kind !== 'building' || p.role || p.use || p.label || p.burrow || f.geometry.type !== 'Polygon') return true;
    const q = f.geometry.coordinates[0].slice(0, -1).map((c) => frame.fromLL(c[0], c[1]));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const v of q) {
      x0 = Math.min(x0, v[0]); y0 = Math.min(y0, v[1]); x1 = Math.max(x1, v[0]); y1 = Math.max(y1, v[1]);
    }
    for (const s of segs) {
      if (Math.min(s.a[0], s.b[0]) - s.r > x1 || Math.max(s.a[0], s.b[0]) + s.r < x0 || Math.min(s.a[1], s.b[1]) - s.r > y1 || Math.max(s.a[1], s.b[1]) + s.r < y0) continue;
      // Corners or edges in the road, or the road's line through the footprint.
      if (q.some((v) => segDist(v, s.a, s.b) < s.r)) return false;
      for (let i = 0; i < q.length; i++) {
        const m: Pt = [(q[i][0] + q[(i + 1) % q.length][0]) / 2, (q[i][1] + q[(i + 1) % q.length][1]) / 2];
        if (segDist(m, s.a, s.b) < s.r) return false;
      }
      if (pointInPoly(q, (s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2)) return false;
    }
    return true;
  });
  if (keep.length === out.features.length) return;
  out.features.length = 0;
  for (const f of keep) out.features.push(f);
}

/** City and town markers. */
export function siteFeatures(settlements: Settlement[]): FC<PlanFeature> {
  return {
    type: 'FeatureCollection',
    features: settlements.map((s) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
      properties: { id: s.id, tier: s.tier, population: s.population, name: s.name ?? '', ...(s.nameEn && s.nameEn !== s.name ? { en: s.nameEn } : {}) },
    })),
  };
}

/**
 * Everything below world scale, run in the towns worker: villages and their tracks
 * (generated per 1° block on demand, deterministically) and town / village plans for
 * settlements in view at high zoom.
 */
/** A large cave's chance of being a great one (D2), five to ten levels deep. */
const GREAT_CAVE = 0.2;
/** A large ruin's chance of being a great one (D2): its cellars giving way to caves, six to eight levels deep. */
const GREAT_RUIN = 0.15;

/** A nomad camp's people and its ground: fewer than a village, and wider apart. */
function pitch(v: Settlement): void {
  v.population = Math.max(24, Math.round(v.population * 0.5));
  v.coreM = Math.max(34, Math.sqrt(((v.population / 26) * 10000) / Math.PI));
  v.radiusM = v.coreM * 2 + 120;
}

export class TownManager {
  readonly sampler: DetailSampler;
  readonly names: NameBank;
  private sites = new PointIndex<Settlement>(1);
  private roadPts = new PointIndex<null>(0.25);
  private exits = new Map<string, { ll: number[]; cls: RoadClass }[]>();
  blocks = new Map<number, Block>();
  private plans = new Map<string, PlanFeature[]>();
  /** The illustrated style's faces for each plan (made when first wanted), and the plans' sites. */
  private illus = new Map<string, PlanFeature[]>();
  private planSite = new Map<string, Settlement>();
  /** Whether plans are sent with their illustrated faces. */
  illustrated = false;
  /** Villages' names before they were dressed ("Ashby" of "Ashby Mine"). */
  baseNames = new Map<string, Named>();
  /** Army camps behind the fronts of today's wars, by 1° block key (made on first use). */
  camps: Map<number, FrontCamp[]> | null = null;

  constructor(readonly world: TownWorld) {
    this.sampler = new DetailSampler(world.raster, new RiverIndex(world.rivers, world.raster.seed));
    this.names = new NameBank(world.raster.seed, false);
    for (const s of world.settlements) this.sites.add(s.lon, s.lat, s);
    for (const f of world.roads.features) {
      const c = f.geometry.coordinates;
      for (const p of c) this.roadPts.add(p[0], p[1], null);
      this.addExit(f.properties.a, c[0], f.properties.cls);
      this.addExit(f.properties.b, c[c.length - 1], f.properties.cls);
    }
  }

  /** Village markers and tracks generated so far. */
  villageFeatures(): FC<PlanFeature | RoadFeature> {
    const features: (PlanFeature | RoadFeature)[] = [];
    for (const b of this.blocks.values()) {
      features.push(...b.tracks);
      for (const l of b.lairs) {
        const won = wonderOf(l.tags);
        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [l.lon, l.lat] },
          properties: {
            id: l.id, tier: 'lair', kind: l.kind, name: l.name, ...(l.en && l.en !== l.name ? { en: l.en } : {}), seed: l.seed, tags: l.tags.join(','),
            ...(l.dir !== undefined ? { dir: l.dir } : {}), ...(l.deepTo ? { deepTo: l.deepTo, ...(l.deepNode !== undefined ? { deepNode: l.deepNode } : {}) } : {}),
            // Groves in a mushroom forest or a cursed wood have icons of their own.
            ...(won && WONDER_ICON[won] ? { icon: WONDER_ICON[won] } : l.kind === 'glade' && l.tags.includes('oasis') ? { icon: 'lair-glade-oasis' } : l.kind === 'glade' && l.tags.includes('mushrooms') ? { icon: 'lair-glade-fungal' } : l.kind === 'glade' && l.tags.includes('cursed') ? { icon: 'lair-glade-cursed' } : {}),
            // A druid circle's grove: its stones, and the circle's key.
            ...(l.order ? { order: l.order, icon: 'dun-circle' } : {}),
          },
        });
      }
      for (const d of b.dungeons) {
        // Mines are drawn on their camp's plan, not as a site of their own.
        if (d.town) continue;
        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [d.lon, d.lat] },
          properties: {
            id: d.id, tier: 'lair', kind: d.kind, name: d.name, ...(d.en && d.en !== d.name ? { en: d.en } : {}), seed: d.seed, tags: d.tags.join(','), culture: d.culture,
            ...(d.story ? { story: d.story } : {}), ...(d.icon ? { icon: d.icon } : {}), ...(d.order ? { order: d.order } : {}),
          },
        });
      }
      for (const v of b.villages) {
        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [v.lon, v.lat] },
          properties: {
            id: v.id, tier: 'village', kind: v.kind ?? 'farming', population: v.population, name: v.name ?? '', ...(v.nameEn && v.nameEn !== v.name ? { en: v.nameEn } : {}),
            ...(v.army ? { realm: v.army.realm, war: v.army.war } : {}),
            ...(v.shrine ? { faith: v.shrine.faith, what: v.shrine.what } : {}),
            ...(v.fort ? { realm: this.world.politics?.units[v.fort.realm]?.name ?? '', what: FORT_WHERE[v.fort.setting] } : {}),
            ...(v.order ? { order: v.order.key, what: v.order.hold } : {}),
            ...(v.wine ? { what: v.wine.en, wine: v.wine.name } : {}),
            ...(v.abandoned ? { cause: v.abandoned.cause, ago: v.abandoned.ago, ...(v.abandoned.curse ? { curse: v.abandoned.curse } : {}) } : {}),
          },
        });
      }
    }
    return { type: 'FeatureCollection', features };
  }

  planFeatures(): FC<PlanFeature> {
    const features: PlanFeature[] = [];
    for (const [id, f] of this.plans) {
      for (const x of f) features.push(x);
      if (this.illustrated) for (const x of this.illustration(id, f)) features.push(x);
    }
    for (const id of this.illus.keys()) if (!this.plans.has(id)) this.illus.delete(id);
    return { type: 'FeatureCollection', features };
  }

  /** A settlement's illustrated faces (towns/illustrate.ts), for drawing its plan in that style. */
  illustratedPlan(s: Settlement, plan?: PlanFeature[]): PlanFeature[] {
    this.planSite.set(s.id, s);
    return this.illustration(s.id, plan ?? this.planOf(s));
  }

  /** Lets go of a settlement's illustrated faces (made again when wanted). */
  forgetIllustration(id: string): void {
    this.illus.delete(id);
  }

  /** A plan's illustrated faces (see towns/illustrate.ts), drawn from the finished plan. */
  private illustration(id: string, f: PlanFeature[]): PlanFeature[] {
    let ill = this.illus.get(id);
    const s = this.planSite.get(id);
    if (!ill && s) {
      ill = illustrate(f, new LocalFrame(s.lon, s.lat), pxPerMeterZ20(s.lat), { sid: s.id, tier: s.tier, koppen: this.world.raster.koppen[this.cell(s.lon, s.lat)], ...(s.deep ? { deep: true } : {}) });
      this.illus.set(id, ill);
    }
    return ill ?? [];
  }

  /** Generates what the view needs, for up to `budgetMs`; `pending` means call again. */
  update(b: Bounds, zoom: number, budgetMs = 30): TownUpdate {
    const t0 = performance.now();
    const res: TownUpdate = { villagesChanged: false, plansChanged: false, pending: false };
    const overBudget = () => performance.now() - t0 > budgetMs;
    if (zoom < VILLAGE_ZOOM || b.east - b.west > 60) return res;

    for (let by = Math.floor(b.south); by <= Math.floor(b.north); by++) {
      for (let bx = Math.floor(b.west); bx <= Math.floor(b.east); bx++) {
        if (this.hasBlock(bx, by)) continue;
        if (overBudget()) return { ...res, pending: true };
        this.block(bx, by);
        res.villagesChanged = true;
      }
    }
    if (zoom < TOWN_PLAN_ZOOM) return res;

    const cLon = (b.west + b.east) / 2, cLat = (b.south + b.north) / 2;
    const want: Settlement[] = [];
    const inView = (s: Settlement) => {
      const padLat = s.radiusM / 111200, padLon = padLat / Math.max(0.05, DMath.cos((s.lat * Math.PI) / 180));
      const lon = wrapLon(s.lon - cLon) + cLon;
      return lon + padLon > b.west && lon - padLon < b.east && s.lat + padLat > b.south && s.lat - padLat < b.north;
    };
    const radiusKm = distKm(b.west, b.south, b.east, b.north) / 2 + 5;
    this.sites.forEach(cLon, cLat, radiusKm, (s) => inView(s) && want.push(s));
    if (zoom >= VILLAGE_PLAN_ZOOM) {
      for (let by = Math.floor(b.south); by <= Math.floor(b.north); by++) {
        for (let bx = Math.floor(b.west); bx <= Math.floor(b.east); bx++) {
          for (const v of this.block(bx, by).villages) if (inView(v)) want.push(v);
        }
      }
    }
    for (const s of want) {
      if (this.plans.has(s.id)) continue;
      if (overBudget()) return { ...res, pending: true };
      // Tracks from neighbouring blocks may end at this settlement; generate them first.
      const bx = Math.floor(s.lon), by = Math.floor(s.lat);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) this.block(bx + dx, by + dy);
      this.plans.set(s.id, this.plan(s));
      this.planSite.set(s.id, s);
      this.illus.delete(s.id);
      res.plansChanged = true;
      res.villagesChanged = true;
    }
    if (this.plans.size > MAX_PLANS) {
      const keep = new Set(want.map((s) => s.id));
      for (const id of this.plans.keys()) {
        if (this.plans.size <= MAX_PLANS) break;
        if (!keep.has(id)) this.plans.delete(id);
      }
    }
    return res;
  }

  /**
   * The settlements whose plans stand in an area (cities, towns and villages), the largest first,
   * at most `max` of them: for the game-data export (export/gamedata.ts).
   */
  regionSites(b: Bounds, max: number): Settlement[] {
    const cLon = (b.west + b.east) / 2, cLat = (b.south + b.north) / 2;
    const inView = (s: Settlement) => {
      const lon = wrapLon(s.lon - cLon) + cLon;
      return lon > b.west && lon < b.east && s.lat > b.south && s.lat < b.north;
    };
    const want: Settlement[] = [];
    const radiusKm = distKm(b.west, b.south, b.east, b.north) / 2 + 5;
    this.sites.forEach(cLon, cLat, radiusKm, (s) => inView(s) && want.push(s));
    for (let by = Math.floor(b.south); by <= Math.floor(b.north); by++) {
      for (let bx = Math.floor(b.west); bx <= Math.floor(b.east); bx++) {
        for (const v of this.block(bx, by).villages) if (inView(v)) want.push(v);
      }
    }
    const rank = (s: Settlement) => (s.tier === 'city' ? 3e9 : s.tier === 'town' ? 2e9 : 0) + s.population;
    const seen = new Set<string>();
    return want.filter((s) => !seen.has(s.id) && seen.add(s.id)).sort((x, y) => rank(y) - rank(x)).slice(0, max);
  }

  /** A settlement's finished plan (made now if need be, with the tracks that reach it first). */
  planOf(s: Settlement): PlanFeature[] {
    const bx = Math.floor(s.lon), by = Math.floor(s.lat);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) this.block(bx + dx, by + dy);
    return this.plans.get(s.id) ?? this.plan(s);
  }

  /**
   * The villages, tracks, caves and dungeons of the 1° block at (bx, by) (its south-west corner,
   * degrees), made now if need be: for the local map (local/chunk.ts). Blocks do not depend on
   * one another, so what this returns does not depend on what was asked for before.
   */
  blockAt(bx: number, by: number): Readonly<Block> {
    return this.block(bx, by);
  }

  // ---- Search index -------------------------------------------------------------------------

  private indexQueue: number[] | null = null;
  private indexTotal = 0;
  private indexCenter: [number, number] = [0, 0];

  /**
   * Indexes villages, caves and glades across the world for search, a slice at a time, the
   * blocks nearest `center` first. Blocks are generated without their tracks and not kept
   * (they come out the same when the map later needs them).
   */
  indexStep(budgetMs: number, center: [number, number]): { entries: IndexEntry[]; done: number; total: number } {
    const t0 = performance.now();
    if (!this.indexQueue) {
      this.indexQueue = this.landBlocks();
      this.indexTotal = this.indexQueue.length;
      this.indexCenter = [Infinity, 0];
    }
    const q = this.indexQueue;
    // Re-sort what is left when the view has moved well away.
    if (Math.abs(center[0] - this.indexCenter[0]) + Math.abs(center[1] - this.indexCenter[1]) > 4) {
      this.indexCenter = center;
      const d = (k: number) => {
        const bx = (k % 360) - 180 + 0.5, by = Math.floor(k / 360) - 90 + 0.5;
        return distKm(center[0], center[1], bx, by);
      };
      q.sort((a, b) => d(b) - d(a));
    }
    const entries: IndexEntry[] = [];
    while (q.length && performance.now() - t0 < budgetMs) {
      const k = q.pop()!;
      const bx = (k % 360) - 180, by = Math.floor(k / 360) - 90;
      const key = this.blockKey(bx + 180, by + 90);
      const blk = this.blocks.get(key) ?? this.generateBlock(wrapLon(bx + 0.5) - 0.5, by, key, false);
      for (const v of blk.villages) {
        const info = v.army ? `${thousands(v.population)} soldiers of ${v.army.realm}` : v.shrine ? `holy to ${v.shrine.faith}`
          : v.abandoned ? `${v.abandoned.cause} · ${v.abandoned.ago}` : `${thousands(v.population)} people`;
        entries.push({ id: v.id, name: v.name ?? '', tier: 'village', kind: v.kind ?? 'farming', lon: v.lon, lat: v.lat, info, ...(v.nameEn && v.nameEn !== v.name ? { en: v.nameEn } : {}) });
      }
      for (const l of blk.lairs) entries.push({ id: l.id, name: l.name, tier: 'lair', kind: l.kind, lon: l.lon, lat: l.lat, info: l.tags.join(' · '), ...(l.en && l.en !== l.name ? { en: l.en } : {}) });
      for (const d of blk.dungeons) entries.push({ id: d.id, name: d.name, tier: 'lair', kind: d.kind, lon: d.lon, lat: d.lat, info: d.tags.join(' · '), ...(d.en && d.en !== d.name ? { en: d.en } : {}) });
    }
    return { entries, done: this.indexTotal - q.length, total: this.indexTotal };
  }

  /** 1° blocks with any land, as by*360 + bx (both offset to start at 0). */
  private landBlocks(): number[] {
    const { W, H, height } = this.world.raster;
    const out: number[] = [];
    for (let by = 0; by < 180; by++) {
      for (let bx = 0; bx < 360; bx++) {
        let land = false;
        for (let a = 0; a < 4 && !land; a++) {
          for (let b = 0; b < 4 && !land; b++) {
            const lon = bx - 180 + (a + 0.5) / 4, lat = by - 90 + (b + 0.5) / 4;
            const i = Math.min(W - 1, Math.floor(((lon + 180) / 360) * W)), j = Math.min(H - 1, Math.floor(((90 - lat) / 180) * H));
            if (height[j * W + i] > 0) land = true;
          }
        }
        if (land) out.push(by * 360 + bx);
      }
    }
    return out;
  }

  private addExit(id: string, ll: number[], cls: RoadClass): void {
    if (!id) return;
    const list = this.exits.get(id);
    if (list) list.push({ ll, cls });
    else this.exits.set(id, [{ ll, cls }]);
    // A plan drawn before this road existed is stale.
    this.plans.delete(id);
  }

  blockKey(bx: number, by: number) {
    return by * 360 + (((bx % 360) + 360) % 360);
  }

  private hasBlock(bx: number, by: number): boolean {
    return by < -90 || by >= 90 || this.blocks.has(this.blockKey(bx + 180, by + 90));
  }

  /** Villages of the 1° block whose south-west corner is (bx, by) degrees. */
  private block(bx: number, by: number): Block {
    if (by < -90 || by >= 90) return { villages: [], tracks: [], lairs: [], dungeons: [] };
    const key = this.blockKey(bx + 180, by + 90);
    let blk = this.blocks.get(key);
    if (!blk) {
      blk = this.generateBlock(wrapLon(bx + 0.5) - 0.5, by, key);
      this.blocks.set(key, blk);
    }
    return blk;
  }

  private generateBlock(lon0: number, lat0: number, key: number, withTracks = true): Block {
    const { raster } = this.world;
    const { W, H } = raster;
    const seed = hash32(hashString(raster.seed) ^ Math.imul(key + 1, 0x9e3779b1));
    const nLat = Math.max(1, Math.round(111.2 / S.villageSpacingKm));
    const nLon = Math.max(1, Math.round((111.2 * DMath.cos(((lat0 + 0.5) * Math.PI) / 180)) / S.villageSpacingKm));
    const villages: Settlement[] = [];
    const tracks: RoadFeature[] = [];
    // Names given out in this block: neighbours never share one (later ones draw again).
    const used = new Set<string>();
    const sample = (f: Float32Array, lon: number, lat: number) => {
      const fx = ((lon + 180) / 360) * W - 0.5, fy = Math.min(H - 1.001, Math.max(0, ((90 - lat) / 180) * H - 0.5));
      const i0 = Math.floor(fx), j0 = Math.floor(fy), tx = fx - i0, ty = fy - j0;
      const a = ((i0 % W) + W) % W, b2 = (a + 1) % W, r0 = j0 * W, r1 = Math.min(H - 1, j0 + 1) * W;
      return (f[r0 + a] * (1 - tx) + f[r0 + b2] * tx) * (1 - ty) + (f[r1 + a] * (1 - tx) + f[r1 + b2] * tx) * ty;
    };
    const cellOf = (lon: number, lat: number) => cellAt({ W, H }, lon, lat);

    for (let a = 0; a < nLon; a++) {
      for (let b = 0; b < nLat; b++) {
        const h0 = hash32(seed ^ ((a * 31 + b) * 0x9e3779b1));
        const rr = (k: number) => hash32(h0 ^ k) / 4294967296;
        // The thinner the land is peopled, the fewer villages.
        if (rr(21) >= (raster.density ?? 1)) continue;
        const lon = lon0 + (a + 0.15 + 0.7 * rr(1)) / nLon;
        const lat = lat0 + (b + 0.15 + 0.7 * rr(2)) / nLat;
        const hGrid = sample(raster.height, lon, lat);
        if (hGrid < -50) continue;
        const h = this.sampler.height(lon, lat, 2);
        if (h <= 0) continue;
        const c = cellOf(lon, lat);
        if (raster.lakeDepth[c] > 0) continue;
        const dKm = 111.2 * (180 / H);
        const dLon = 180 / H / Math.max(0.05, DMath.cos((lat * Math.PI) / 180));
        const gx = (sample(raster.height, lon + dLon, lat) - sample(raster.height, lon - dLon, lat)) / (2 * dKm);
        const gy = (sample(raster.height, lon, lat + 180 / H) - sample(raster.height, lon, lat - 180 / H)) / (2 * dKm);
        const tMean = sample(raster.tempSea, lon, lat) - LAPSE * Math.max(0, h);
        const tWarm = sample(raster.tempWarm, lon, lat) - LAPSE * (h - Math.max(0, hGrid));
        const biome = raster.biome[c] as Biome;
        // Few live in ash lands or on lava, none on the glaciers (gen/special.ts); miners go to the volcanoes and canyons.
        const spv = raster.special?.[c] ?? 0;
        if (spv === 3 || spv === 9 || ((spv === 1 || spv === 2) && rr(13) < 0.8)) continue;
        const base = habitability(tMean, tWarm, sample(raster.precip, lon, lat), h, DMath.hypot2(gx, gy), biome);
        const road = this.roadPts.nearest(lon, lat, S.villageLinkKm);
        const riverHit = this.sampler.riverBank(lon, lat, 12000);
        const river = riverHit ? { d: Math.max(0, riverHit.bankM) / 1000 } : null;
        // Camps go where ordinary villages can't: mines in the mountains, loggers in the forest.
        const mountain = biome === Biome.IceSheet ? 0 : smoothstep(800, 2000, h) * smoothstep(-2, 6, tWarm);
        // Sea or lake within ~8 km (coarse grid test; the fine shoreline is found later).
        const coastal = [3, 6, 8].some((km) => [0, 1, 2, 3, 4, 5, 6, 7].some((q) => {
          const kLat = km / 111.2, kLon = kLat / Math.max(0.05, DMath.cos((lat * Math.PI) / 180));
          const x = lon + DMath.cos(q * 0.785) * kLon, y = lat + DMath.sin(q * 0.785) * kLat;
          return sample(raster.height, x, y) < 20 || raster.lakeDepth[cellOf(x, y)] > 0;
        }));
        let kind: VillageKind;
        let score = base;
        let minePos: [number, number] | null = null;
        // The New World: fewer villages, and tribal ones, except round the Old World's colonies.
        const nwCell = raster.newWorld?.[c] === 1;
        let colonial = false;
        if (nwCell) {
          if (rr(9) > S.newWorldVillageShare) continue;
          this.sites.forEach(lon, lat, 60, (s) => {
            if (s.colony) colonial = true;
          });
        }
        if (nwCell && !colonial) {
          if (base <= 0) continue;
          score = base * (1 + 0.4 * DMath.exp(-(river?.d ?? 99) / 4)) * (coastal ? 1.3 : 1);
          if (rr(3) > smoothstep(S.villageMinScore, S.villageMinScore + 0.5, score)) continue;
          kind = 'tribal';
        } else if (((mountain > 0 && rr(5) < 0.35 * mountain) || ((spv === 7 || spv === 5) && rr(14) < 0.3)) && (minePos = mineSite(this, lon, lat))) kind = 'mining';
        else if (FOREST_BIOMES.has(biome) && base > 0.05 && rr(5) < 0.3) kind = 'logging';
        else {
          if (base <= 0) continue;
          score = base * (1 + 0.5 * DMath.exp(-(road?.d ?? 99) / 6)) * (1 + 0.35 * DMath.exp(-(river?.d ?? 99) / 4));
          if (coastal) score *= 1.6;
          if (rr(3) > smoothstep(S.villageMinScore, S.villageMinScore + 0.5, score)) continue;
          kind = 'farming';
        }
        // Nomads (gen/nomads.ts): camps, in place of the villages and the loggers' huts, and fewer.
        if (!colonial && CULTURES[raster.culture[c]]?.nomad && (kind === 'farming' || kind === 'logging' || kind === 'tribal')) {
          if (rr(22) < (nwCell ? 0.15 : 0.35)) continue;
          kind = 'nomad';
        }
        let blocked = false;
        this.sites.forEach(lon, lat, 15, (s, d) => {
          if (d < s.radiusM / 1000 + 2.5) blocked = true;
        });
        if (blocked || villages.some((v) => distKm(lon, lat, v.lon, v.lat) < 4)) continue;
        if (this.sampler.isWater(lon, lat)) continue;
        let pos: [number, number] = minePos ?? [lon, lat];
        if (kind === 'farming') {
          const r6 = rr(6);
          const shore = r6 < 0.9 && coastal ? shoreline(this, lon, lat) : null;
          if (shore) {
            kind = 'fishing';
            pos = shore;
          } else if (r6 < 0.5 && isHighGround(this, lon, lat)) {
            kind = 'keep';
            pos = climb(this, lon, lat);
          } else if (r6 >= 0.72 && r6 < 0.75 && (road?.d ?? 99) < 3) {
            // A lowland keep guarding the road.
            kind = 'keep';
          } else if (r6 >= 0.75 && r6 < 0.77 + 0.04 * smoothstep(300, 1200, h)) {
            kind = 'monastery';
            // A quiet terrace or knoll: higher ground that is still level enough to build on.
            pos = this.bestNear(lon, lat, 1200, (x, y, hh, sl) => hh * 0.004 - 6 * Math.max(0, sl - 0.08));
          }
        }
        if (kind === 'farming' || kind === 'tribal' || kind === 'nomad' || (kind === 'keep' && pos[0] === lon && pos[1] === lat)) {
          // Farmers settle the flattest ground nearby; too steep everywhere and there is no village.
          pos = this.bestNear(lon, lat, 900, (x, y, hh, sl) => -sl - 0.00002 * distKm(lon, lat, x, y) * 1000);
          if (slopeAt(this, pos[0], pos[1]) > 0.16) continue;
        } else if (kind === 'logging') {
          pos = this.bestNear(lon, lat, 600, (x, y, hh, sl) => -Math.max(0, sl - 0.12));
          if (slopeAt(this, pos[0], pos[1]) > 0.35) continue;
        }
        if (this.sampler.isWater(pos[0], pos[1])) continue;
        const v = makeSettlement(
          'village', `v${key}_${villages.length}`, pos[0], pos[1], score, hash32(h0 ^ 7), kind === 'fishing', (river?.d ?? 99) < 1.5, kind,
        );
        if (kind === 'nomad') pitch(v);
        const vn = villageName(this, v, cellOf(lon, lat), used);
        v.name = vn.name;
        v.nameEn = vn.en;
        // Vineyards: some farming villages of the warm, dry hills grow vines (decided after the
        // village is named, from its own seed, so nothing else moves).
        if (kind === 'farming' && !nwCell) {
          const kp = raster.koppen[c];
          const med = kp === 7 || kp === 8;
          const warm = (kp === 13 || kp === 14 || kp === 16 || kp === 17 || kp === 24) && tWarm >= 19;
          const hill = DMath.hypot2(gx, gy) > 0.015 ? 1.4 : 0.8;
          if ((med || warm) && hash32(v.seed ^ 0x717e) / 4294967296 < (med ? 0.15 : 0.04) * hill) {
            v.kind = 'vineyard';
            const col = ['{0} Red', '{0} White', '{0} Gold', 'the Black of {0}'][hash32(v.seed ^ 0x717f) % 4];
            v.wine = this.names.named(raster.culture[c] ?? 0, col, [{ name: v.name ?? '', en: v.name ?? '' }]);
          }
        }
        villages.push(v);
        const track = withTracks ? this.track(v, road, villages, rr(4)) : null;
        if (track) tracks.push(track);
      }
    }
    for (const fc of frontCamps(this, ).get(key) ?? []) {
      // Camps keep clear of towns and villages, on level, dry ground.
      let blocked = false;
      this.sites.forEach(fc.lon, fc.lat, 15, (s, d) => {
        if (d < s.radiusM / 1000 + 2) blocked = true;
      });
      if (blocked || villages.some((v) => distKm(fc.lon, fc.lat, v.lon, v.lat) < 3)) continue;
      const pos = this.bestNear(fc.lon, fc.lat, 1500, (_x, _y, _h, sl) => -sl);
      if (this.sampler.isWater(pos[0], pos[1]) || slopeAt(this, pos[0], pos[1]) > 0.14) continue;
      const v = makeSettlement('village', `c${key}_${villages.length}`, pos[0], pos[1], 0, fc.seed, false, false, 'camp');
      v.population = fc.men;
      v.coreM = Math.sqrt(fc.men * 7.5) / 2;
      v.radiusM = v.coreM * 2.4 + 120;
      v.army = { realm: fc.realm, war: fc.war };
      const adj = CULTURES[fc.culture]?.name ?? '';
      v.name = v.nameEn = `the ${adj ? `${adj} ` : ''}War Camp`;
      villages.push(v);
      const track = withTracks ? this.track(v, this.roadPts.nearest(pos[0], pos[1], S.villageLinkKm), villages, hash32(fc.seed ^ 0x7ac) / 4294967296) : null;
      if (track) tracks.push(track);
    }
    // Shrines at the faiths' natural holy places: on a holy peak's summit, on the shore of a
    // sacred lake, in a clearing of a holy forest, on a holy isle.
    for (const sh of shrinesIn(this, key)) {
      const kLat = 1 / 111.2;
      let pos: [number, number];
      if (sh.feature === 'peak' || sh.feature === 'mountains') pos = this.bestNear(sh.lon, sh.lat, 3000, (_x, _y, hh, sl) => hh * 0.01 - 30 * Math.max(0, sl - 0.25));
      else if (sh.feature === 'lake') {
        // The label lies out on the water: the nearest shore, then level ground just above it.
        const kmLon = kLat / Math.max(0.05, DMath.cos((sh.lat * Math.PI) / 180));
        let found: [number, number] | null = null;
        for (let d = 0.2; d <= 15 && !found; d += 0.2) {
          for (let q = 0; q < 24; q++) {
            const x = sh.lon + DMath.cos((q / 24) * 2 * Math.PI) * d * kmLon, y = sh.lat + DMath.sin((q / 24) * 2 * Math.PI) * d * kLat;
            if (!this.sampler.isWater(x, y)) {
              found = [x, y];
              break;
            }
          }
        }
        if (!found) continue;
        const f0 = found;
        pos = this.bestNear(f0[0], f0[1], 300, (x, y, _hh, sl) => -sl - distKm(f0[0], f0[1], x, y) * 2);
      } else pos = this.bestNear(sh.lon, sh.lat, 2500, (_x, _y, _hh, sl) => -sl);
      if (this.sampler.isWater(pos[0], pos[1]) || slopeAt(this, pos[0], pos[1]) > 0.4) continue;
      let blocked = false;
      this.sites.forEach(pos[0], pos[1], 10, (s, d) => {
        if (d < s.radiusM / 1000 + 1) blocked = true;
      });
      if (blocked) continue;
      // A village standing where the shrine goes makes way for it.
      for (let q = villages.length - 1; q >= 0; q--) {
        if (distKm(pos[0], pos[1], villages[q].lon, villages[q].lat) >= 1.2) continue;
        const gone = villages[q].id;
        villages.splice(q, 1);
        for (let t = tracks.length - 1; t >= 0; t--) if (tracks[t].properties.a === gone) tracks.splice(t, 1);
      }
      const v = makeSettlement('village', `h${key}_${villages.length}`, pos[0], pos[1], 0, sh.seed, false, false, 'shrine');
      v.population = sh.style === 'pyramid' ? 60 : sh.style === 'hermitage' ? 4 : 12;
      v.coreM = sh.style === 'pyramid' ? 70 : 40;
      v.radiusM = v.coreM * 2.5 + 80;
      v.culture = sh.culture;
      v.shrine = { style: sh.style, faith: sh.faith, what: sh.what, feature: sh.feature };
      const NAME: Record<string, string> = { chapel: '{N} Chapel', stones: 'the Stones of {N}', hermitage: '{N} Hermitage', totems: 'the Totems of {N}', pyramid: 'the Pyramid of {N}' };
      v.name = v.nameEn = NAME[sh.style].replace('{N}', sh.name);
      villages.push(v);
      const track = withTracks ? this.track(v, this.roadPts.nearest(pos[0], pos[1], S.villageLinkKm), villages, hash32(sh.seed ^ 0x5a1) / 4294967296) : null;
      if (track) tracks.push(track);
    }
    const lairs = this.lairs(lon0, lat0, key, seed, villages, sample, cellOf, used);
    // Abandoned villages, and the village at the heart of a cursed land (after the caves and
    // glades, so those keep their places and names; the ruins keep clear of them).
    for (const v of this.abandonedIn(lon0, lat0, key, seed, villages, lairs, sample, cellOf, used)) {
      villages.push(v);
      const track = withTracks ? this.track(v, this.roadPts.nearest(v.lon, v.lat, S.villageLinkKm), villages, hash32(v.seed ^ 0xab4) / 4294967296) : null;
      if (track) tracks.push(track);
    }
    const dungeons = this.dungeons(lon0, lat0, key, seed, villages, lairs, cellOf, used);
    lairs.push(...passesIn(this, lon0, lat0, key, cellOf, used));
    // The places worth finding, after all of them, so that they keep their places and names.
    lairs.push(...this.wonders(lon0, lat0, key, seed, villages, [...lairs, ...dungeons], cellOf, used));
    // Prison forts (gen/prisons.ts), last of all so everything else keeps its place: the fort is
    // a village of its own, and its prison a dungeon marked at the fort.
    for (const pf of this.world.raster.prisons ?? []) {
      if (!inBlock(pf.lon, pf.lat, lon0, lat0)) continue;
      const land = landNear(this, pf.lon, pf.lat, 30);
      if (!land) continue;
      const crag = pf.setting === 'crag';
      const pos = this.bestNear(land[0], land[1], crag ? 2500 : 1200, (_x, _y, hh, sl) => (crag ? hh * 0.003 : 0) - 8 * Math.max(0, sl - (crag ? 0.25 : 0.08)));
      if (this.sampler.isWater(pos[0], pos[1]) || slopeAt(this, pos[0], pos[1]) > 0.45) continue;
      const vseed = hash32(hashString(`${raster.seed}#fort#${pf.lon.toFixed(3)},${pf.lat.toFixed(3)}`));
      const v = makeSettlement('village', `pf${key}_${villages.length}`, pos[0], pos[1], 0, vseed, pf.setting === 'island', false, 'prison');
      v.population = 40 + (vseed % 90);
      v.coreM = 60;
      v.radiusM = pf.setting === 'island' ? 120 : 260;
      v.culture = pf.culture;
      v.fort = { setting: pf.setting, realm: pf.realm };
      v.name = pf.name;
      v.nameEn = pf.en;
      villages.push(v);
      const track = withTracks && pf.setting !== 'island' ? this.track(v, this.roadPts.nearest(pos[0], pos[1], S.villageLinkKm), villages, hash32(vseed ^ 0xf07) / 4294967296) : null;
      if (track) tracks.push(track);
      const level = this.world.politics?.units[pf.realm]?.level ?? 2;
      dungeons.push({
        id: `d${key}_${dungeons.length}`, kind: 'prison', name: pf.name, en: pf.en, seed: hash32(vseed ^ 0x9152),
        tags: [level >= 3 ? 'large' : 'medium', '3 levels', pf.setting === 'island' ? 'island fort' : pf.setting === 'crag' ? 'mountain fort' : pf.setting === 'marsh' ? 'marsh fort' : 'moorland fort'],
        lon: pos[0], lat: pos[1], culture: pf.culture, village: v.id,
      });
    }
    // The strongholds of the organisations (lore/orders.ts), after everything else: a school,
    // commandery, retreat or winter camp is a village of its own with a keyed map; a druid circle
    // is a sacred grove.
    for (const o of this.orders()) {
      const sd = o.seat;
      if (sd.kind !== 'hold' || !inBlock(sd.lon, sd.lat, lon0, lat0)) continue;
      const land = landNear(this, sd.lon, sd.lat, 30);
      if (!land) continue;
      const high = sd.hold === 'school' || sd.hold === 'retreat';
      const pos = this.bestNear(land[0], land[1], high ? 2500 : 1200, (_x, _y, hh, sl) => (high ? hh * 0.002 : 0) - 8 * Math.max(0, sl - (high ? 0.2 : 0.06)));
      if (this.sampler.isWater(pos[0], pos[1]) || slopeAt(this, pos[0], pos[1]) > 0.4) continue;
      const hseed = hash32(hashString(`${raster.seed}#hold#${o.key}`));
      if (sd.hold === 'circle') {
        lairs.push({ id: `oc${key}_${lairs.length}`, kind: 'glade', name: sd.name, en: sd.name, seed: hseed, tags: ['large', 'stones', 'sacred', 'druid circle'], lon: pos[0], lat: pos[1], order: o.key });
        continue;
      }
      const v = makeSettlement('village', `ov${key}_${villages.length}`, pos[0], pos[1], 0, hseed, false, false, 'order');
      v.population = 30 + (hseed % 120);
      v.coreM = 60;
      v.radiusM = 240;
      v.culture = o.culture;
      v.order = { key: o.key, hold: sd.hold ?? 'commandery' };
      v.name = sd.name;
      v.nameEn = sd.name;
      villages.push(v);
      const track = withTracks ? this.track(v, this.roadPts.nearest(pos[0], pos[1], S.villageLinkKm), villages, hash32(hseed ^ 0x0d) / 4294967296) : null;
      if (track) tracks.push(track);
      dungeons.push({
        id: `d${key}_${dungeons.length}`, kind: 'hold', name: sd.name, en: sd.name, seed: hash32(hseed ^ 0x401d),
        tags: [o.kind === 'knights' ? 'large' : 'medium', '2 levels', sd.hold ?? 'commandery'], lon: pos[0], lat: pos[1], culture: o.culture, village: v.id, order: o.key,
        icon: `dun-${sd.hold}`,
      });
    }
    // The keepers of the ways in from the land (gen/deep-keeps.ts, U8): a watch, a trade post or a
    // war camp of the realm below, a village of its own about the hole (a camp a little off it).
    const u = raster.underworld;
    if (u) {
      for (const kp of deepKeeps(u, this.world.settlements)) {
        if (!inBlock(kp.lon, kp.lat, lon0, lat0)) continue;
        // A farming or fishing village standing where the keeper goes makes way for it.
        for (let q = villages.length - 1; q >= 0; q--) {
          const vk = villages[q].kind;
          if ((vk && !['farming', 'fishing', 'vineyard', 'logging', 'mining', 'tribal'].includes(vk)) || distKm(kp.lon, kp.lat, villages[q].lon, villages[q].lat) >= 1.2) continue;
          const gone = villages[q].id;
          villages.splice(q, 1);
          for (let t = tracks.length - 1; t >= 0; t--) if (tracks[t].properties.a === gone) tracks.splice(t, 1);
        }
        const kseed = hash32(hashString(`${raster.seed}#keep#${kp.e}`));
        const v = makeSettlement('village', `deepk${kp.e}`, kp.lon, kp.lat, 0, kseed, false, false, kp.kind === 'camp' ? 'camp' : kp.kind === 'gate' ? 'deepgate' : 'deeppost');
        v.population = kp.population;
        v.coreM = kp.kind === 'camp' ? Math.sqrt(kp.population * 7.5) / 2 : kp.kind === 'gate' ? 40 : 60;
        v.radiusM = kp.kind === 'camp' ? v.coreM * 2.4 + 120 : kp.kind === 'gate' ? 150 : 220;
        v.culture = kp.culture;
        v.keep = { e: kp.e, kind: kp.kind, realm: kp.realm, people: kp.people, culture: kp.culture };
        if (kp.kind === 'camp') v.army = { realm: u.realms?.[kp.realm]?.en ?? '', war: kp.foe ? `the war with ${kp.foe}` : 'the war below' };
        v.name = v.nameEn = kp.name;
        villages.push(v);
        const track = withTracks ? this.track(v, this.roadPts.nearest(kp.lon, kp.lat, S.villageLinkKm), villages, hash32(kseed ^ 0x6e7) / 4294967296) : null;
        if (track) tracks.push(track);
      }
    }
    return { villages, tracks, lairs, dungeons };
  }

  /** The world's organisations (lore/orders.ts), from the lore this worker builds. */
  private ordersCache: Order[] | null = null;
  orders(): Order[] {
    if (this.ordersCache) return this.ordersCache;
    const { politics, settlements, labels, raster } = this.world;
    if (!politics) return (this.ordersCache = []);
    const ctx = loreFor(`towns#${raster.seed}`, raster.seed, politics, settlements, labels?.features ?? []);
    this.ordersCache = worldOrders(ctx, { seed: raster.seed, features: labels?.features ?? [], curses: raster.curses, underworld: raster.underworld });
    return this.ordersCache;
  }

  /**
   * Towers, crypts and ruins on a jittered ~45 km grid (towers on high ground, crypts and ruins
   * anywhere habitable), and a mine beside every mining camp, 1 to 4 levels deep.
   */
  private dungeons(
    lon0: number, lat0: number, key: number, seed: number, villages: Settlement[], lairs: LairSite[],
    cellOf: (lon: number, lat: number) => number, used: Set<string>,
  ): DungeonSite[] {
    const { raster } = this.world;
    const out: DungeonSite[] = [];
    const add = (kind: DungeonSite['kind'], lon: number, lat: number, h0: number, tags: string[], near?: Named, named?: Named) => {
      const c = cellOf(lon, lat);
      const culture = raster.culture[c] ?? 0;
      const id = `d${key}_${out.length}`;
      let nm: Named = named ?? { name: '', en: '' };
      for (let t = 0; t < 6 && (!nm.name || (!named && used.has(nm.name))); t++) nm = dungeonName(this.names, kind, culture, t ? `${id}#${t}` : id, t ? undefined : near);
      used.add(nm.name);
      out.push({ id, kind, name: nm.name, en: nm.en, seed: hash32(h0 ^ 0xd0d0), tags, lon, lat, culture });
    };
    // A well that leads down to something hidden: drawn on the village's plan, entered from its well.
    for (const v of villages) {
      if (!secretWell(v)) continue;
      const h0 = hash32(v.seed ^ 0x3e12);
      const rr = (k: number) => hash32(h0 ^ k) / 4294967296;
      const levels = rr(3) < 0.55 ? 1 : 2;
      add('well', v.lon, v.lat, h0, [rr(4) < 0.5 ? 'small' : 'medium', ...(rr(5) < 0.5 ? ['wet'] : []), ...(levels > 1 ? ['2 levels'] : [])], this.baseNames.get(v.id));
      out[out.length - 1].town = v.id;
    }
    for (const v of villages) {
      if (v.kind !== 'mining') continue;
      const h0 = hash32(v.seed ^ 0x313e);
      const rr = (k: number) => hash32(h0 ^ k) / 4294967296;
      // The mine opens at the camp itself: its plan draws the adit, and the entrance is marked there.
      const r = rr(3);
      const levels = r < 0.25 ? 1 : r < 0.6 ? 2 : r < 0.88 ? 3 : 4;
      const base = this.baseNames.get(v.id);
      add('mine', v.lon, v.lat, h0, [rr(4) < 0.3 ? 'abandoned' : 'worked', ...(rr(5) < 0.3 ? ['wet'] : []), ...(levels > 1 ? [`${levels} levels`] : [])], base);
      out[out.length - 1].town = v.id;
    }
    const nLat = Math.max(1, Math.round(111.2 / DUNGEON_SPACING_KM));
    const nLon = Math.max(1, Math.round((111.2 * DMath.cos(((lat0 + 0.5) * Math.PI) / 180)) / DUNGEON_SPACING_KM));
    for (let a = 0; a < nLon; a++) {
      for (let b = 0; b < nLat; b++) {
        const h0 = hash32(seed ^ ((a * 71 + b + 9011) * 0x27d4eb2d));
        const rr = (k: number) => hash32(h0 ^ k) / 4294967296;
        if (rr(0) < 0.3) continue;
        const lon = lon0 + (a + 0.15 + 0.7 * rr(1)) / nLon;
        const lat = lat0 + (b + 0.15 + 0.7 * rr(2)) / nLat;
        const c = cellOf(lon, lat);
        if (raster.height[c] <= 0 || raster.lakeDepth[c] > 0 || (raster.biome[c] as Biome) === Biome.IceSheet) continue;
        const h = this.sampler.height(lon, lat, 2);
        if (h <= 0) continue;
        const hilly = smoothstep(200, 1200, h);
        const r = rr(3);
        // The New World has no towers or crypts, only the odd ruin of an older people.
        const nw = raster.newWorld?.[c] === 1;
        if (nw && rr(11) < 0.6) continue;
        const kind: DungeonSite['kind'] = nw ? 'ruin' : r < 0.2 + 0.25 * hilly ? 'tower' : r < 0.68 ? 'ruin' : 'crypt';
        let blocked = false;
        this.sites.forEach(lon, lat, 15, (s, d) => {
          if (d < s.radiusM / 1000 + 1.5) blocked = true;
        });
        if (blocked || villages.some((v) => v.kind !== 'abandoned' && distKm(lon, lat, v.lon, v.lat) < 2) || lairs.some((l) => distKm(lon, lat, l.lon, l.lat) < 3)) continue;
        // Towers on a rise; crypts and ruins on gentle ground.
        const [x, y] = kind === 'tower'
          ? this.bestNear(lon, lat, 1200, (_x, _y, hh, sl) => hh * 0.002 - 2 * Math.max(0, sl - 0.3))
          : this.bestNear(lon, lat, 900, (_x, _y, _h, sl) => -sl);
        if (this.sampler.isWater(x, y)) continue;
        const size = rr(6) < 0.35 ? 'small' : rr(6) < 0.8 ? 'medium' : 'large';
        const tags = [size];
        const lv = rr(7);
        if (kind === 'tower') {
          const floors = size === 'small' ? 2 + Math.floor(lv * 2) : size === 'medium' ? 3 + Math.floor(lv * 2) : 4 + Math.floor(lv * 2);
          tags.push(`${floors} floors`);
          if (rr(8) < 0.3) tags.push('ruined');
        } else if (kind === 'crypt') {
          const levels = size === 'large' ? (lv < 0.5 ? 2 : 3) : lv < 0.65 ? 1 : 2;
          if (levels > 1) tags.push(`${levels} levels`);
        } else if (size === 'large' && rr(9) < GREAT_RUIN) {
          // A great ruin (D2): two levels of cellars, then the caves they were dug into, going down
          // to the Underworld if a cavern of it is near enough.
          tags.push(`${6 + Math.floor(rr(10) * 3)} levels`, 'cellars', 'great', 'deeps');
        } else {
          const levels = lv < 0.45 ? 1 : lv < 0.85 ? 2 : 3;
          if (levels > 1) tags.push(`${levels} levels`, 'cellars');
        }
        add(kind, x, y, h0, tags);
      }
    }
    // (After the rest, so the other sites keep their ids and names.)
    // An abandoned village: the ruin of its manor or chapel, with cellars or a crypt below, told
    // with the village's story (so the map icon opens the place and its key).
    for (const v of villages) {
      if (v.kind !== 'abandoned' || !v.abandoned) continue;
      const h0 = hash32(v.seed ^ 0xaba7);
      const rr = (k: number) => hash32(h0 ^ k) / 4294967296;
      const crypt = v.abandoned.cause === 'curse' || (v.abandoned.cause === 'plague' && rr(1) < 0.5);
      const levels = rr(2) < 0.5 ? 1 : 2;
      const ab = v.abandoned;
      // A cursed village's curse (its land's), and whether it is the land's heart (`heart:` its index).
      const curseTags = ab.cause === 'curse' ? ['cursed', ...(ab.curseType ? [`curse:${ab.curseType}`] : []), ...(ab.heart !== undefined ? [`heart:${ab.heart}`] : [])] : [];
      const tags = [rr(3) < 0.5 ? 'small' : 'medium', 'abandoned village', ...curseTags, ...(levels > 1 ? [`${levels} levels`, ...(crypt ? [] : ['cellars'])] : [])];
      add(crypt ? 'crypt' : 'ruin', v.lon, v.lat, h0, tags, undefined, { name: v.name ?? '', en: v.nameEn ?? v.name ?? '' });
      const d = out[out.length - 1];
      d.story = v.abandoned.story;
      d.icon = 'dun-abandoned';
      d.village = v.id;
    }
    // A ruin or crypt at the heart of a cursed land.
    (raster.curses ?? []).forEach((hc, hi) => {
      if (hc.kind === 'village' || !inBlock(hc.lon, hc.lat, lon0, lat0)) return;
      const [x, y] = this.bestNear(hc.lon, hc.lat, 4000, (_x, _y, _h, sl) => -sl);
      if (this.sampler.isWater(x, y)) return;
      const h0 = hash32(hashString(`${hc.lon},${hc.lat}`));
      add(hc.kind, x, y, h0, ['large', 'cursed', `curse:${curseOfHeart(hc).id}`, `heart:${hi}`, '2 levels', ...(hc.kind === 'ruin' ? ['cellars'] : [])], undefined, { name: hc.name, en: hc.en });
      out[out.length - 1].story = hc.story;
    });
    // An endless dungeon (gen/endless.ts, D5): its stair on gentle ground near where it was set.
    for (const s of this.world.settlements) {
      const e = s.endless;
      if (!e || !inBlock(e.lon, e.lat, lon0, lat0)) continue;
      let [x, y] = this.bestNear(e.lon, e.lat, 1500, (_x, _y, _h, sl) => -sl);
      if (this.sampler.isWater(x, y)) [x, y] = [s.lon, s.lat];
      add('endless', x, y, hash32(hashString(`endless#${s.id}`)), ['large', 'endless'], undefined, { name: e.name, en: e.en });
    }
    return out;
  }

  /**
   * Caves and glades of a block on a jittered ~30 km grid: caves in hill and mountain country
   * (in the face of a slope), glades in the forests (on level ground). Each gets size and
   * character tags from its surroundings and a name in the local culture.
   */
  private lairs(
    lon0: number, lat0: number, key: number, seed: number, villages: Settlement[],
    sample: (f: Float32Array, lon: number, lat: number) => number, cellOf: (lon: number, lat: number) => number, used: Set<string>,
  ): LairSite[] {
    const { raster } = this.world;
    const out: LairSite[] = [];
    const nLat = Math.max(1, Math.round(111.2 / LAIR_SPACING_KM));
    const nLon = Math.max(1, Math.round((111.2 * DMath.cos(((lat0 + 0.5) * Math.PI) / 180)) / LAIR_SPACING_KM));
    for (let a = 0; a < nLon; a++) {
      for (let b = 0; b < nLat; b++) {
        const h0 = hash32(seed ^ ((a * 53 + b + 7001) * 0x85ebca6b));
        const rr = (k: number) => hash32(h0 ^ k) / 4294967296;
        let lon = lon0 + (a + 0.1 + 0.8 * rr(1)) / nLon;
        let lat = lat0 + (b + 0.1 + 0.8 * rr(2)) / nLat;
        const c = cellOf(lon, lat);
        if (raster.height[c] <= 0 || raster.lakeDepth[c] > 0) continue;
        const h = this.sampler.height(lon, lat, 2);
        if (h <= 0) continue;
        const biome = raster.biome[c] as Biome;
        const spv = raster.special?.[c] ?? 0;
        const precip = sample(raster.precip, lon, lat);
        const tWarm = sample(raster.tempWarm, lon, lat) - LAPSE * Math.max(0, h - Math.max(0, raster.height[c]));
        const forest = FOREST_BIOMES.has(biome);
        const hilly = smoothstep(250, 1400, h);
        // Woods along rivers and in scrub and savanna hold the odd glade too.
        const woods = forest ? 0.75 : biome === Biome.Riparian || biome === Biome.Shrubland || biome === Biome.Savanna ? 0.2 : 0;
        let kind: 'cave' | 'glade';
        // In the deserts, now and then an oasis: a spring-fed pool with its palms (a glade of the sands).
        const oasis = (biome === Biome.HotDesert || biome === Biome.ColdDesert) && spv !== 3 && rr(31) < (biome === Biome.HotDesert ? 0.12 : 0.06);
        // Mushroom forests are full of glades; volcanic country of caves (lava tubes).
        if (oasis || rr(3) < (spv === 4 ? 0.85 : woods)) kind = 'glade';
        else if (biome !== Biome.IceSheet && spv !== 3 && rr(4) < 0.15 + 0.7 * hilly + (spv === 1 || spv === 2 || spv === 7 || spv === 5 ? 0.35 : 0)) kind = 'cave';
        else continue;
        let blocked = false;
        this.sites.forEach(lon, lat, 15, (s, d) => {
          if (d < s.radiusM / 1000 + 1.5) blocked = true;
        });
        if (blocked || villages.some((v) => distKm(lon, lat, v.lon, v.lat) < 2.5)) continue;
        // A cave opens in a hillside; a glade lies on level ground.
        [lon, lat] = kind === 'cave'
          ? this.bestNear(lon, lat, 1500, (x, y, hh, sl) => Math.min(sl, 0.6) - 2 * Math.max(0, sl - 0.9))
          : this.bestNear(lon, lat, 900, (x, y, hh, sl) => -sl);
        if (this.sampler.isWater(lon, lat)) continue;
        const size = rr(6) < 0.42 ? 'small' : rr(6) < 0.86 ? 'medium' : 'large';
        const tags = [size];
        let deepTo: string | undefined, deepNode: number | undefined;
        const dry = precip < (kind === 'cave' ? 350 : 450) || tWarm > 30;
        if (spv === 9) tags.push('cursed');
        if (kind === 'cave') {
          if (spv === 1 || spv === 2 || spv === 7) tags.push('volcanic');
          else if (spv === 5) tags.push('canyon');
          if (spv === 4) tags.push('fungal');
          if (rr(7) < 0.15) tags.push('sealed');
          if (!dry && precip > 600 && rr(8) < 0.6) tags.push(rr(9) < 0.15 ? 'flooded' : 'wet');
          if (dry) tags.push('dry');
          // Levels: small caves one or two, medium up to three, large two to four.
          const r = rr(12);
          // A great cave (D2, 9 December 2026: docs/design/dungeons.md): one large cave in five goes
          // down five to ten levels, and most of them on down to the Underworld.
          const great = size === 'large' && !tags.includes('sealed') && rr(17) < GREAT_CAVE;
          const levels = great ? 5 + Math.floor(rr(18) * 6) : size === 'small' ? (r < 0.7 ? 1 : 2) : size === 'medium' ? (r < 0.4 ? 1 : r < 0.8 ? 2 : 3) : r < 0.35 ? 2 : r < 0.75 ? 3 : 4;
          if (great) tags.push('great');
          if (levels > 1) tags.push(`${levels} levels`);
          // A deep cave near a cavern of the Underworld goes down to it.
          if (levels >= 3 && raster.underworld && rr(16) < (great ? 0.75 : 0.5)) {
            const near = raster.underworld.nodes.find((n) => n.tier === 0 && distKm(lon, lat, n.lon, n.lat) < (great ? 300 : 150));
            if (near) {
              tags.push('deep way');
              deepTo = near.name;
              deepNode = near.id;
            }
          }
        } else if (oasis) {
          tags.push('oasis', 'pond', ...(rr(10) < 0.4 ? ['camp'] : rr(10) < 0.6 ? ['ruins'] : []));
        } else {
          const river = this.sampler.riverBank(lon, lat, 3000);
          const options: [string, number][] = [
            ['tree', 3], ['stones', 1.5], ['camp', 1], ['ruins', 1], ['rocks', 1],
            ...(dry ? [] : [['pond', 2], ['stream', river ? 3 : 1], ['flowers', 1.5]] as [string, number][]),
          ];
          const nFeat = rr(10) < 0.6 ? 1 : 2;
          for (let q = 0; q < nFeat; q++) {
            const total = options.reduce((t, [, w]) => t + w, 0);
            let t = rr(20 + q) * total;
            const k = options.findIndex(([, w]) => (t -= w) < 0);
            if (k >= 0) tags.push(options.splice(k, 1)[0][0]);
          }
          if (dry) tags.push('dry');
          if (spv === 4) tags.push('mushrooms', ...(tags.includes('flowers') ? [] : ['flowers']));
        }
        const id = `l${key}_${out.length}`;
        let nm: Named = { name: '', en: '' };
        for (let t = 0; t < 6 && (!nm.name || used.has(nm.name)); t++) nm = lairName(this.names, kind, raster.culture[c] ?? 0, t ? `${id}#${t}` : id, tags);
        used.add(nm.name);
        out.push({ id, kind, name: nm.name, en: nm.en, seed: hash32(h0 ^ 0x1a17), tags, lon, lat, ...(deepTo ? { deepTo, deepNode } : {}) });
      }
    }
    return out;
  }

  /**
   * The places worth finding of a block (lairs/wonders.ts; from generator version 19): on a jittered grid of
   * their own, by the ground: springs where it is hot (and now and then in the hills), a witch's grove in the
   * swamps, great oases in the deserts, druids' and dryads' groves in the woods (dryads only in a fantasy world).
   */
  private wonders(
    lon0: number, lat0: number, key: number, seed: number, villages: Settlement[], others: { lon: number; lat: number }[],
    cellOf: (lon: number, lat: number) => number, used: Set<string>,
  ): LairSite[] {
    const { raster } = this.world, out: LairSite[] = [];
    if (raster.gen < 19) return out;
    const nLat = Math.round(111.2 / WONDER_SPACING_KM), nLon = Math.max(1, Math.round((111.2 * DMath.cos(((lat0 + 0.5) * Math.PI) / 180)) / WONDER_SPACING_KM));
    for (let a = 0; a < nLon; a++) for (let b = 0; b < nLat; b++) {
      const h0 = hash32(seed ^ ((a * 59 + b + 9103) * 0x9e3779b1));
      const rr = (k: number) => hash32(h0 ^ k) / 4294967296;
      let lon = lon0 + (a + 0.1 + 0.8 * rr(1)) / nLon, lat = lat0 + (b + 0.1 + 0.8 * rr(2)) / nLat;
      const c = cellOf(lon, lat);
      if (raster.height[c] <= 0 || raster.lakeDepth[c] > 0) continue;
      const h = this.sampler.height(lon, lat, 2);
      if (h <= 0) continue;
      const kind = wonderAt(raster.biome[c] as Biome, raster.special?.[c] ?? 0, h, raster.cultures.races !== false, rr);
      if (!kind) continue;
      const near = (d: number, list: { lon: number; lat: number }[]) => list.some((v) => distKm(lon, lat, v.lon, v.lat) < d);
      let blocked = false;
      this.sites.forEach(lon, lat, 15, (s, d) => {
        if (d < s.radiusM / 1000 + 1.5) blocked = true;
      });
      if (blocked) continue;
      [lon, lat] = this.bestNear(lon, lat, 900, (_x, _y, _h, sl) => -sl);
      if (this.sampler.isWater(lon, lat) || slopeAt(this, lon, lat) > 0.3 || near(2.5, villages) || near(1.5, others)) continue;
      const tags = [rr(6) < 0.6 ? 'medium' : 'large', WONDERS[kind].tag, ...(kind === 'oasis' ? ['oasis'] : kind === 'dryad' ? ['flowers'] : [])];
      const id = `w${key}_${out.length}`;
      let nm: Named = { name: '', en: '' };
      for (let t = 0; t < 6 && (!nm.name || used.has(nm.name)); t++) nm = lairName(this.names, 'glade', raster.culture[c] ?? 0, t ? `${id}#${t}` : id, tags);
      used.add(nm.name);
      out.push({ id, kind: 'glade', name: nm.name, en: nm.en, seed: hash32(h0 ^ 0x2b19), tags, lon, lat });
    }
    return out;
  }

  /**
   * Abandoned villages of a block: about one block in four has one, on habitable land away from
   * other places, emptied by plague, war, famine, raiders, flood, ash, drought, a dragon or a curse
   * (by its surroundings); and the village at the heart of a cursed land, if one lies here.
   */
  private abandonedIn(
    lon0: number, lat0: number, key: number, seed: number, villages: Settlement[], lairs: LairSite[],
    sample: (f: Float32Array, lon: number, lat: number) => number, cellOf: (lon: number, lat: number) => number, used: Set<string>,
  ): Settlement[] {
    const { raster } = this.world;
    const out: Settlement[] = [];
    const fantasy = (raster.curses?.length ?? 0) > 0;
    const clear = (lon: number, lat: number) => {
      let blocked = false;
      this.sites.forEach(lon, lat, 15, (s, d) => {
        if (d < s.radiusM / 1000 + 3) blocked = true;
      });
      return !blocked && !villages.some((v) => distKm(lon, lat, v.lon, v.lat) < 4) && !lairs.some((l) => distKm(lon, lat, l.lon, l.lat) < 2.5);
    };
    const make = (id: string, lon: number, lat: number, h0: number, cause: AbandonCause, was: VillageKind, named?: Named, curse?: { story: string; region: string; type?: string; heart?: number }) => {
      const rr = (k: number) => hash32(h0 ^ k) / 4294967296;
      const pos = this.bestNear(lon, lat, 1500, (_x, _y, _hh, sl) => -sl);
      if (this.sampler.isWater(pos[0], pos[1]) || slopeAt(this, pos[0], pos[1]) > 0.2) return;
      const river = this.sampler.riverBank(pos[0], pos[1], 3000);
      const v = makeSettlement('village', id, pos[0], pos[1], 0.3 + 0.6 * rr(1), hash32(h0 ^ 7), false, !!river && river.bankM < 1500, 'abandoned');
      const nm = named ?? villageName(this, { ...v, kind: was }, cellOf(lon, lat), used);
      if (named) used.add(named.name);
      v.name = nm.name;
      v.nameEn = nm.en;
      const [y0, y1] = AGO[cause];
      const years = Math.round((y0 + (y1 - y0) * rr(2)) / 5) * 5;
      const ago = years >= 100 ? `${years >= 200 ? `${Math.round(years / 100)} hundred years` : 'a hundred years'} ago` : `${years} years ago`;
      const story = curse?.story || abandonStory(cause, nm.name, ago, mulberry32(h0 ^ 0x57), curse?.region);
      v.abandoned = { cause, was, ago, story, ...(curse ? { curse: curse.region, ...(curse.type ? { curseType: curse.type } : {}), ...(curse.heart !== undefined ? { heart: curse.heart } : {}) } : {}) };
      out.push(v);
    };
    (raster.curses ?? []).forEach((hc, hi) => {
      if (hc.kind !== 'village' || !inBlock(hc.lon, hc.lat, lon0, lat0)) return;
      make(`a${key}_h`, hc.lon, hc.lat, hash32(hashString(`${hc.lon},${hc.lat}`)), 'curse', 'farming', { name: hc.name, en: hc.en }, { story: hc.story, region: hc.region, type: curseOfHeart(hc).id, heart: hi });
    });
    const h0 = hash32(seed ^ 0xa5a0d0e1);
    const rr = (k: number) => hash32(h0 ^ k) / 4294967296;
    if (rr(0) > 0.28) return out;
    const lon = lon0 + 0.15 + 0.7 * rr(1), lat = lat0 + 0.15 + 0.7 * rr(2);
    const c = cellOf(lon, lat);
    if (raster.height[c] <= 0 || raster.lakeDepth[c] > 0 || raster.newWorld?.[c] === 1 || !clear(lon, lat)) return out;
    const h = this.sampler.height(lon, lat, 2);
    if (h <= 0 || this.sampler.isWater(lon, lat)) return out;
    const biome = raster.biome[c] as Biome;
    const precip = sample(raster.precip, lon, lat);
    const tMean = sample(raster.tempSea, lon, lat) - LAPSE * Math.max(0, h);
    const tWarm = sample(raster.tempWarm, lon, lat) - LAPSE * (h - Math.max(0, raster.height[c]));
    if (habitability(tMean, tWarm, precip, h, 0, biome) <= 0.05 && raster.special?.[c] !== 1 && raster.special?.[c] !== 9) return out;
    const spv = raster.special?.[c] ?? 0;
    if (spv === 3) return out;
    const river = this.sampler.riverBank(lon, lat, 2000);
    let cause: AbandonCause;
    let curse: { story: string; region: string; type?: string } | undefined;
    if (spv === 1 || spv === 2 || spv === 7) cause = 'ash';
    else if (spv === 9) {
      cause = 'curse';
      const near = (raster.curses ?? []).reduce<{ d: number; q: CurseHeart } | null>((b, q) => {
        const d = distKm(lon, lat, q.lon, q.lat);
        return !b || d < b.d ? { d, q } : b;
      }, null);
      curse = near ? { story: '', region: near.q.region, type: curseOfHeart(near.q).id } : undefined;
    } else if (river && river.bankM < 1500 && rr(3) < 0.4) cause = 'flood';
    else if (precip > 250 && precip < 450 && rr(4) < 0.35) cause = 'drought';
    else {
      const opts: [AbandonCause, number][] = [['plague', 3], ['war', 2], ['famine', 1.5], ['raiders', 1.5], ...(fantasy ? [['dragon', 0.8]] as [AbandonCause, number][] : [])];
      let t = rr(5) * opts.reduce((a, [, w]) => a + w, 0);
      cause = opts.find(([, w]) => (t -= w) < 0)?.[0] ?? 'plague';
    }
    const was: VillageKind = smoothstep(800, 2000, h) > 0.4 && rr(6) < 0.6 ? 'mining' : FOREST_BIOMES.has(biome) && rr(6) < 0.3 ? 'logging' : 'farming';
    make(`a${key}_0`, lon, lat, h0, cause, was, undefined, curse);
    return out;
  }

  /** Mountain passes where the roads cross the ranges, by block (found once, from the road lines). */
  passList: Map<number, PassSpot[]> | null = null;

  /**
   * Whether a place stands in forest (a grove), or in the oldest and densest forest (a canopy:
   * rainforest, or forest all about it out to some 70 km): the biomes at the place and on rings
   * about it.
   */
  treeMode(s: { lon: number; lat: number }): TreeMode | null {
    const biome = this.world.raster.biome;
    const FOREST = new Set<number>([Biome.BorealForest, Biome.TemperateForest, Biome.TemperateRainforest, Biome.TropicalDryForest, Biome.TropicalRainforest, Biome.MontaneForest]);
    const RAIN = new Set<number>([Biome.TemperateRainforest, Biome.TropicalRainforest]);
    let n = 0, forest = 0, rain = 0;
    const cosL = Math.max(0.2, DMath.cos((s.lat * Math.PI) / 180));
    for (const rr of [0, 0.15, 0.3]) {
      const k = rr === 0 ? 1 : 12;
      for (let i = 0; i < k; i++) {
        const t = (i / k) * Math.PI * 2;
        const b = biome[this.cell(s.lon + (DMath.cos(t) * rr) / cosL, s.lat + DMath.sin(t) * rr)];
        n++;
        if (FOREST.has(b)) forest++;
        if (RAIN.has(b)) rain++;
      }
    }
    const share = forest / n;
    if (!FOREST.has(biome[this.cell(s.lon, s.lat)]) && share < 0.5) return null;
    if (share < 0.4) return null;
    if (rain / n >= 0.3) return 'canopy';
    if (share < 1) return 'grove';
    // Deep in the forest: all of it forest out to a wider ring as well.
    for (let i = 0; i < 16; i++) {
      const t = (i / 16) * Math.PI * 2;
      if (!FOREST.has(biome[this.cell(s.lon + (DMath.cos(t) * 0.65) / cosL, s.lat + DMath.sin(t) * 0.65)])) return 'grove';
    }
    return 'canopy';
  }

  cell(lon: number, lat: number): number {
    const { W, H } = this.world.raster;
    const i = ((Math.floor(((lon + 180) / 360) * W) % W) + W) % W;
    return Math.min(H - 1, Math.max(0, Math.floor(((90 - lat) / 180) * H))) * W + i;
  }

  /** The best-scoring dry point on rings out to radiusM (the centre included). */
  private bestNear(
    lon: number, lat: number, radiusM: number, score: (lon: number, lat: number, h: number, slope: number) => number,
  ): [number, number] {
    const kLat = 1 / 111200, kLon = kLat / Math.max(0.05, DMath.cos((lat * Math.PI) / 180));
    let best: [number, number] = [lon, lat];
    let bestS = -Infinity;
    for (const f of [0, 0.5, 1]) {
      const n = f === 0 ? 1 : 8;
      for (let q = 0; q < n; q++) {
        const a = (q / 8) * 2 * Math.PI + f * 0.6;
        const x = lon + DMath.cos(a) * f * radiusM * kLon, y = lat + DMath.sin(a) * f * radiusM * kLat;
        const hh = this.sampler.height(x, y, 0.02);
        if (hh <= 0 || this.sampler.isWater(x, y, hh)) continue;
        const sc = score(x, y, hh, slopeAt(this, x, y));
        if (sc > bestS) {
          bestS = sc;
          best = [x, y];
        }
      }
    }
    return best;
  }

  /** A winding track from a village to the nearest road, town or earlier village in its block. */
  private track(
    v: Settlement, road: { d: number; lon: number; lat: number } | null, blockVillages: Settlement[], r: number,
  ): RoadFeature | null {
    let target: { lon: number; lat: number; cost: number; s: Settlement | null } | null = road
      ? { lon: road.lon, lat: road.lat, cost: road.d, s: null }
      : null;
    const site = this.sites.nearest(v.lon, v.lat, S.villageLinkKm);
    if (site) {
      const cost = Math.max(0, site.d - site.v.radiusM / 1000) * 0.9;
      if (!target || cost < target.cost) target = { lon: site.v.lon, lat: site.v.lat, cost, s: site.v };
    }
    for (const o of blockVillages) {
      if (o === v) continue;
      const cost = distKm(v.lon, v.lat, o.lon, o.lat) * 1.1;
      if (cost <= S.villageLinkKm && (!target || cost < target.cost)) target = { lon: o.lon, lat: o.lat, cost, s: o };
    }
    if (!target) return null;

    const tLon = wrapLon(target.lon - v.lon) + v.lon;
    const dKm = distKm(v.lon, v.lat, target.lon, target.lat);
    const n = Math.max(2, Math.ceil(dKm / 0.4));
    const a1 = (r - 0.5) * 0.25, a2 = (hash32(Math.floor(r * 4294967296)) / 4294967296 - 0.5) * 0.12;
    const cosL = Math.max(0.05, DMath.cos((v.lat * Math.PI) / 180));
    const ex = (tLon - v.lon) * cosL, ny = target.lat - v.lat;
    const len = DMath.hypot2(ex, ny) || 1;
    const pts: number[][] = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const off = len * (a1 * DMath.sin(Math.PI * t) + a2 * DMath.sin(2 * Math.PI * t));
      const lon = v.lon + (tLon - v.lon) * t + ((-ny / len) * off) / cosL;
      const lat = v.lat + ny * t + (ex / len) * off;
      const fromEnd = Math.min(t, 1 - t) * dKm;
      if (fromEnd > 0.3 && this.sampler.isWater(lon, lat)) return null;
      pts.push([lon, lat]);
    }
    const line = trimEnds(pts, v.radiusM / 1000, target.s ? target.s.radiusM / 1000 : 0);
    if (!line) return null;
    this.addExit(v.id, line[0], 'track');
    if (target.s) this.addExit(target.s.id, line[line.length - 1], 'track');
    return {
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: line },
      properties: { cls: 'track', a: v.id, b: target.s?.id ?? '', ppm20: pxPerMeterZ20(v.lat) },
    };
  }

  /** Natural holy places binned by 1° block key. */
  shrineBins: Map<number, NaturalShrine[]> | null = null;

  /** City themes and holy places, from the world's lore (built here on first use). */
  private themesCache: WorldThemes | null | undefined;
  themes(): WorldThemes | null {
    if (this.themesCache !== undefined) return this.themesCache;
    const { politics, settlements, labels, raster } = this.world;
    this.themesCache = politics ? worldThemes(loreFor(`towns#${raster.seed}`, raster.seed, politics, settlements, labels?.features ?? []), raster.seed) : null;
    return this.themesCache;
  }

  /** The cities of the deep, as settlements laid out in their caverns, and its hamlets off the tunnels (towns/deep-towns.ts). */
  private deepCache: Settlement[] | null = null;
  deepSites(): Settlement[] {
    this.deepCache ??= this.world.raster.underworld ? deepSettlements(this.world.raster.underworld) : [];
    return this.deepCache;
  }

  /**
   * A city of the deep's plan (docs/design/underworld.md, U3): built on the level floor of its
   * cavern, as a town or village of its kind is built on the land, with nothing beyond the cavern's
   * wall (it is "water" to the plan), its streets running out to the tunnels' mouths.
   */
  private deepPlan(s: Settlement): PlanFeature[] {
    const frame = new LocalFrame(s.lon, s.lat);
    const tpl = s.deep!.people;
    const out = new PlanOut(frame, pxPerMeterZ20(s.lat), { sid: s.id, tier: s.tier, ctx: s.tier === 'village' ? s.kind ?? 'farming' : 'ward', cul: tpl, burrows: !!BUNDLE.get(tpl)?.burrows });
    const inCave = deepCave(s);
    const water = (p: Pt) => !inCave(p);
    const cs = s.tier === 'city' ? 20 : s.tier === 'town' ? 15 : 10;
    const terrain = new LocalTerrain(s.radiusM * 1.15, cs, () => 0, (p) => (inCave(p) ? LAND : SEA));
    const ground = new Ground(terrain, water);
    // The ways out: toward each tunnel from the cavern.
    const u = this.world.raster.underworld;
    const exits: { p: Pt; cls: RoadClass }[] = [];
    for (const t of u?.tunnels ?? []) {
      if (t.a !== s.deep!.node && t.b !== s.deep!.node) continue;
      const far = t.a === s.deep!.node ? t.pts[Math.min(t.pts.length - 1, 2)] : t.pts[Math.max(0, t.pts.length - 3)];
      const d = frame.fromLL(far[0], far[1]), n = DMath.hypot2(d[0], d[1]) || 1;
      exits.push({ p: [(d[0] / n) * s.radiusM * 1.1, (d[1] / n) * s.radiusM * 1.1], cls: t.road ? 'major' : 'minor' });
    }
    const inp = { s, exits, water, terrain, ground, out, names: this.names, culture: s.culture ?? 0, theme: undefined, holy: undefined };
    if (s.tier === 'village') buildVillage(inp);
    else buildCity(inp);
    clearRoads(out, frame);
    ensureWater(this, out, frame, water);
    out.flushLater();
    noticeBoards(this, s, out, frame, water);
    return out.features;
  }

  private plan(s: Settlement): PlanFeature[] {
    if (s.deep) return this.deepPlan(s);
    const frame = new LocalFrame(s.lon, s.lat);
    const cul0 = this.world.raster.culture[this.cell(s.lon, s.lat)] ?? 0;
    const tpl = CULTURES[s.culture ?? cul0]?.id ?? '';
    const out = new PlanOut(frame, pxPerMeterZ20(s.lat), { sid: s.id, tier: s.tier, ctx: s.tier === 'village' ? s.kind ?? 'farming' : 'ward', cul: tpl, burrows: !!BUNDLE.get(tpl)?.burrows });
    const exits = (this.exits.get(s.id) ?? []).map((e) => ({ p: frame.fromLL(e.ll[0], e.ll[1]), cls: e.cls }));
    // Plans keep 8 m clear of the true river bank (the same tapered width the tiles draw).
    const inRiver = (p: Pt) => {
      const ll = frame.toLL(p);
      const hit = this.sampler.riverBank(ll[0], ll[1], 8);
      return !!hit && hit.bankM < 8;
    };
    const water = (p: Pt) => {
      if (inRiver(p)) return true;
      const ll = frame.toLL(p);
      return this.sampler.isWater(ll[0], ll[1]);
    };
    const cs = s.tier === 'city' ? 20 : s.tier === 'town' ? 15 : 10;
    const terrain = new LocalTerrain(
      s.radiusM * 1.15, cs,
      (p) => {
        const ll = frame.toLL(p);
        return this.sampler.height(ll[0], ll[1]);
      },
      (p, h) => {
        if (inRiver(p)) return RIVER;
        const ll = frame.toLL(p);
        return this.sampler.isWater(ll[0], ll[1], h) ? SEA : LAND;
      },
    );
    const ground = new Ground(terrain, water);
    const culture = (s.rulers !== undefined ? s.culture : undefined) ?? this.world.raster.culture[this.cell(s.lon, s.lat)] ?? 0;
    const th = this.themes();
    const inp = { s, exits, water, terrain, ground, out, names: this.names, culture, theme: th?.themes.get(s.id)?.theme, holy: th?.holy.get(s.id) };
    if (s.tier === 'village' || s.kind === 'tribal' || s.delve) {
      // Villages, the New World's tribal towns and the gates of delves are built as villages.
      buildVillage(inp);
      clearRoads(out, frame);
      if (s.delve) underground(this, s, out, frame, water, culture);
      if (s.kind === 'mining') mineEntry(this, s, out, frame, culture);
      if (secretWell(s)) wellEntry(this, s, out, frame, culture);
      if (s.kind === 'prison') prisonEntry(this, s, out, frame, culture);
      if (s.kind === 'order') holdEntry(this, s, out, frame, culture);
    } else {
      buildCity(inp);
      clearRoads(out, frame);
      underground(this, s, out, frame, water, culture);
      chapterHouses(this, s, out, frame);
    }

    // Every lived-in place has water to draw: a well where the plan made none.
    if (s.kind !== 'abandoned' && !s.delve) ensureWater(this, out, frame, water);

    // Buildings held back (round large squares) take the last ids.
    out.flushLater();
    // The notice boards, beside the town's wells and fountains (after every id is given).
    if (s.kind !== 'abandoned' && !s.delve) noticeBoards(this, s, out, frame, water);
    // An elvish town in the forest builds among the great trees (after every id is given).
    const treeMode = tpl === 'elvish' && s.kind !== 'abandoned' && !s.delve ? this.treeMode(s) : null;
    if (treeMode) treeTown(out.features, frame, treeMode, s.tier, pxPerMeterZ20(s.lat));
    // Contours show the lie of the land; the interval adapts to the relief.
    let lo = Infinity, hi = -Infinity;
    terrain.h.forEach((h, k) => {
      if (terrain.w[k] === LAND) {
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
    });
    const relief = hi - lo;
    if (relief > 3) {
      const interval = relief < 30 ? 2.5 : relief < 120 ? 5 : relief < 300 ? 10 : 20;
      for (const line of terrain.contours(interval, s.radiusM)) {
        if (line.length >= 3) out.line('contour', chaikin(line, 2) as Pt[]);
      }
    }
    return out.features;
  }
}
