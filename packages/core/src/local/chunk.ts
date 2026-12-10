/**
 * The local map: the world at the scale of a person, in 1.5 m tiles (the floor-plan cell), made a
 * chunk of 64 × 64 tiles at a time from what the generator already holds: the terrain and rivers
 * at full detail (gen/detail.ts), the biome, the roads and tracks, the town and village plans
 * (towns/), and every building's ground floor (interiors/dwelling.ts).
 *
 * A chunk depends only on the world and its position, never on which chunks were made before it,
 * and uses only deterministic arithmetic (dmath.ts, integer hashes), so the same world gives the
 * same tiles in Node and in any browser: the baseline a game's saved changes are laid over.
 *
 * Tile (tx, ty) covers x in [tx, tx + 1) × 1.5 m east and y in [ty, ty + 1) × 1.5 m south of the
 * local origin: the frame's centre (Phase 2 anchors the frame at the starting settlement).
 */
import { LocalFrame, type PlanFeature } from '../towns/plan';
import { TownManager, type TownWorld } from '../towns/manager';
import { buildingView } from '../interiors/building';
import { pocketHouses } from './pockets';
import { planLarge } from './large-layout';
import type { Settlement, RoadFeature } from '../gen/settlements';
import { Biome } from '../gen/biomes';
import { SP, type CurseHeart } from '../gen/special';
import { distKm } from '../gen/grid';
import { curseOfHeart } from '../nature/curses';
import { hash32, hashString } from '../gen/rng';
import { G, O, OBJECT_TILES, GROUND_TILES, objectId } from './tiles';
import { DMath } from '../dmath';
import { widenTrunks } from './trees';
import { roofKind, type Roof } from './roofs';
import { layInterior, type PlanOpening, type PlanPiece } from './interior';
import { planHome, type HomeInput } from './home-layout';
import { deepCave } from '../towns/deep-towns';
import { planDeep, planDeepEntrance, planDeepStop, planDeepBranch, branchEntry, alongTunnel, tunnelParts, deepTownReach, deepLevel, DEEP_Z } from './deep';
import { branchById, deepBranches } from '../gen/deep-branches';
import { type WildCave, layWild, wildCaves, wildEdge, wildNear, wildReachM } from './deep-wild';
import { type TunnelLine, layTunnels, lineThrough, nearestOn, stopTile, tunnelLines } from './tunnels';
import { endlessTop, planCave, planDungeon, planGrove, planPass, reachOf, type UnderLand, type UnderPlan } from './under';
import { dungeonSiteOf } from '../dungeons/core';

/** How far (km) a great city's sewer deeps reach for a cavern of the upper deep to lead down to (D1). */
const SEWER_DEEP_KM = 300;

/** An endless dungeon before the game has asked for it otherwise (D5): the first visit, its first five levels. */
const ENDLESS_START = { visit: 0, from: 0, to: 4 };

/**
 * The local map's own version: raised whenever the same world would give different tiles (a game
 * saves its changes over the baseline of one version).
 */
export const LOCAL_MAP_VERSION = 34;

/** Metres in a level (a storey): the land's height and the floors of buildings go up in these. */
export const LEVEL_M = 3;

export const TILE_M = 1.5;
export const CHUNK = 64;
/** Coarse terrain samples every this many tiles, interpolated between. */
const STEP = 4;
/** Tiles of terrain worked out beyond the chunk's edge (for shores). */
const PAD = 4;

export interface ChunkSite {
  tx: number;
  ty: number;
  kind: string;
  name: string;
  id: string;
}

export interface Chunk {
  cx: number;
  cy: number;
  /** Ground tile ids (tiles.ts), row-major, CHUNK × CHUNK. */
  ground: Uint8Array;
  /** Object tile ids (0: none). */
  object: Uint8Array;
  /** Index into `areas` (0: none): the building and room, or the place, a tile belongs to. */
  area: Uint16Array;
  areas: string[];
  /** Elevation (m). */
  elev: Int16Array;
  /** Ways down (caves, crypts, mines) and other marked places in this chunk. */
  sites: ChunkSite[];
  /** The roofs of the buildings standing (in part) in this chunk (local/roofs.ts). */
  roofs: Roof[];
  /**
   * The levels above and below the ground that hold something (buildings' upper floors and
   * cellars), by level (LEVEL_M steps, as the ground's height): where a layer's ground is 0 there
   * is nothing at that level (open air above the ground, solid earth below it).
   */
  layers: ChunkLayer[];
  /** Where the chunk lies in a cursed land (backlog R2): its tiles' curse, and the land as it is without it. */
  curse?: ChunkCurse;
  /** Milliseconds it took. */
  ms: number;
}

/**
 * A chunk's part of a cursed land (gen/special.ts, `SP.cursed`; backlog R2). The tiles are laid as
 * the curse has made them (blighted ground, dead and gallows trees, black water); the land as it
 * was is kept beside them, for when the curse is lifted and the land heals (the game heals it from
 * the heart outward over some weeks, a tile at a time, by `km` and each tile's `mask`).
 */
export interface ChunkCurse {
  /** The heart's index in the world's cursed lands (`raster.curses`). */
  heart: number;
  /** The kind of curse (nature/curses.ts, `CURSE_TYPES`). */
  type: string;
  /** The cursed land's name (in English), and the heart's. */
  region: string;
  heartName: string;
  /** How far the chunk's middle lies from the heart (km). */
  km: number;
  /** Each tile: 0 where not cursed; else 1 to 255, a patchy offset in the healing about `km`. */
  mask: Uint8Array;
  /** The ground and objects as they are without the curse. */
  ground: Uint8Array;
  object: Uint8Array;
}

/** How fast a lifted curse's land heals (km a day, from the heart outward): a land of 120 km heals in about six weeks. */
export const CURSE_HEAL_KM_PER_DAY = 3;
/** How far the healing front has come (km from the heart) a time after the curse was lifted (game seconds; negative: not lifted). */
export function curseHealedKm(liftedAt: number | undefined, now: number): number {
  return liftedAt === undefined ? -1 : Math.max(0, ((now - liftedAt) / 86400) * CURSE_HEAL_KM_PER_DAY);
}
/**
 * The cursed land at a place, if the place lies in one (gen/special.ts, `SP.cursed`): its heart's
 * index among the world's cursed lands, its kind of curse, and how far the place is from the heart.
 */
export function curseAtLL(raster: { W: number; H: number; special: Uint8Array; curses?: CurseHeart[] }, lon: number, lat: number): { heart: number; type: string; km: number } | null {
  if (!raster.curses?.length || !raster.special) return null;
  const i = ((Math.floor(((lon + 180) / 360) * raster.W) % raster.W) + raster.W) % raster.W;
  const j = Math.min(raster.H - 1, Math.max(0, Math.floor(((90 - lat) / 180) * raster.H)));
  if (raster.special[j * raster.W + i] !== SP.cursed) return null;
  let heart = 0, km = Infinity;
  raster.curses.forEach((h, hi) => {
    const d = distKm(lon, lat, h.lon, h.lat);
    if (d < km) {
      km = d;
      heart = hi;
    }
  });
  return { heart, type: curseOfHeart(raster.curses[heart]).id, km: Math.round(km * 10) / 10 };
}

/** How far (km) a tile's healing may come before or after the healing front at its chunk's distance. */
export const CURSE_RAGGED_KM = 3;
/** Whether a cursed tile has healed, the healing front having reached `healedKm` from the heart. */
export function curseHealed(c: ChunkCurse, k: number, healedKm: number): boolean {
  const m = c.mask[k];
  return m > 0 && healedKm >= 0 && healedKm >= c.km + ((m - 128) / 127) * CURSE_RAGGED_KM;
}

export interface ChunkLayer {
  /** The level (absolute: as `Math.floor(elev / LEVEL_M)` of the ground). */
  z: number;
  ground: Uint8Array;
  object: Uint8Array;
  /** Index into the chunk's `areas`. */
  area: Uint16Array;
}

/** A tile of a building a person may stand on (LocalWorld.buildingsIn). */
export interface BuildingSpot {
  x: number;
  y: number;
  /** The level of its floor: null for the ground floor, else absolute (as ChunkLayer.z). */
  z: number | null;
  /** What stands on it ('' nothing; 'bed', 'bench'...). */
  obj: string;
  /** Its room, in lower case ('' none): "kitchen", "smithy", "bedroom". */
  room: string;
}

/** A building of a plan, as people are placed in it (LocalWorld.buildingsIn). */
export interface PlanBuilding {
  bid: string;
  site: Settlement;
  f: PlanFeature;
  /** The plan's buildings (the same array for every building of one plan). */
  plan: PlanFeature[];
  spots: BuildingSpot[];
  /** Its doors and doorways on the ground floor. */
  doors: [number, number][];
  /** Its box of tiles. */
  x0: number; y0: number; w: number; h: number;
  /** Its ground floor's level: null on the land; a city of the deep's level (docs/design/underworld.md, U3). */
  ground: number | null;
}

// ---- Deterministic noise ---------------------------------------------------------------------

function rnd01(seed: number, x: number, y: number, salt: number): number {
  return hash32(seed ^ Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(salt + 1, 0x9e3779b1)) / 4294967296;
}

/** Value noise in [0, 1] with a lattice every `scale` tiles. */
function vnoise(seed: number, x: number, y: number, scale: number, salt: number): number {
  const fx = x / scale, fy = y / scale;
  const ix = Math.floor(fx), iy = Math.floor(fy);
  let tx = fx - ix, ty = fy - iy;
  tx = tx * tx * (3 - 2 * tx);
  ty = ty * ty * (3 - 2 * ty);
  const a = rnd01(seed, ix, iy, salt), b = rnd01(seed, ix + 1, iy, salt);
  const c = rnd01(seed, ix, iy + 1, salt), d = rnd01(seed, ix + 1, iy + 1, salt);
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

// ---- Biome cover -----------------------------------------------------------------------------

interface Cover {
  ground: string;
  /** Ground under the trees. */
  under?: string;
  trees: [string, number][];
  /** Tree chance in the thick of a wood, and in the open. */
  dense: number;
  open: number;
  /** Share of the land that is wooded. */
  wooded: number;
  /** Small things: [object, chance]. */
  small: [string, number][];
}

const COVER: Record<number, Cover> = {
  [Biome.IceSheet]: { ground: 'snow', trees: [], dense: 0, open: 0, wooded: 0, small: [['stones', 0.004]] },
  [Biome.Tundra]: { ground: 'tundra', trees: [['tree_birch', 1]], dense: 0.04, open: 0.001, wooded: 0.1, small: [['stones', 0.02], ['flowers', 0.01], ['boulder', 0.003]] },
  [Biome.BorealForest]: { ground: 'grass', under: 'needle_floor', trees: [['tree_conifer', 0.85], ['tree_birch', 0.15]], dense: 0.35, open: 0.01, wooded: 0.65, small: [['bush', 0.02], ['ferns', 0.03], ['mushrooms', 0.002], ['boulder', 0.002]] },
  [Biome.ColdDesert]: { ground: 'dry_earth', trees: [], dense: 0, open: 0, wooded: 0, small: [['scrub', 0.05], ['stones', 0.03], ['boulder', 0.004]] },
  [Biome.Grassland]: { ground: 'grass', under: 'forest_floor', trees: [['tree_broadleaf', 1]], dense: 0.3, open: 0.003, wooded: 0.1, small: [['tall_grass', 0.08], ['flowers', 0.04], ['bush', 0.01]] },
  [Biome.Shrubland]: { ground: 'grass_dry', trees: [['tree_broadleaf', 1]], dense: 0.08, open: 0.004, wooded: 0.1, small: [['scrub', 0.12], ['bush', 0.04], ['stones', 0.01]] },
  [Biome.TemperateForest]: { ground: 'grass', under: 'forest_floor', trees: [['tree_broadleaf', 0.8], ['tree_conifer', 0.1], ['tree_birch', 0.1]], dense: 0.3, open: 0.01, wooded: 0.65, small: [['bush', 0.04], ['ferns', 0.04], ['flowers', 0.01], ['mushrooms', 0.002]] },
  [Biome.TemperateRainforest]: { ground: 'grass_lush', under: 'moss', trees: [['tree_conifer', 0.7], ['tree_broadleaf', 0.3]], dense: 0.38, open: 0.02, wooded: 0.75, small: [['ferns', 0.15], ['bush', 0.04], ['mushrooms', 0.004]] },
  [Biome.HotDesert]: { ground: 'desert_sand', trees: [['tree_palm', 1]], dense: 0, open: 0, wooded: 0, small: [['cactus', 0.004], ['boulder', 0.003], ['stones', 0.01], ['scrub', 0.01]] },
  [Biome.Savanna]: { ground: 'grass_dry', trees: [['tree_broadleaf', 1]], dense: 0.08, open: 0.006, wooded: 0.08, small: [['tall_grass', 0.1], ['scrub', 0.03]] },
  [Biome.TropicalDryForest]: { ground: 'grass_dry', under: 'forest_floor', trees: [['tree_broadleaf', 0.7], ['tree_palm', 0.3]], dense: 0.2, open: 0.01, wooded: 0.5, small: [['scrub', 0.05], ['bush', 0.03]] },
  [Biome.TropicalRainforest]: { ground: 'jungle_floor', trees: [['tree_jungle', 0.8], ['tree_palm', 0.2]], dense: 0.4, open: 0.05, wooded: 0.85, small: [['ferns', 0.2], ['bush', 0.08], ['flowers', 0.01]] },
  [Biome.Alpine]: { ground: 'rock', trees: [['tree_conifer', 1]], dense: 0.02, open: 0.002, wooded: 0.1, small: [['boulder', 0.03], ['stones', 0.05]] },
  [Biome.MontaneForest]: { ground: 'grass', under: 'needle_floor', trees: [['tree_conifer', 0.9], ['tree_broadleaf', 0.1]], dense: 0.3, open: 0.01, wooded: 0.6, small: [['boulder', 0.01], ['ferns', 0.03]] },
  [Biome.Wetland]: { ground: 'marsh', trees: [['tree_broadleaf', 0.6], ['tree_dead', 0.4]], dense: 0.05, open: 0.005, wooded: 0.15, small: [['reeds', 0.25]] },
  [Biome.Mangrove]: { ground: 'mud', trees: [['tree_mangrove', 1]], dense: 0.3, open: 0.05, wooded: 0.7, small: [['reeds', 0.05]] },
  [Biome.Riparian]: { ground: 'grass_lush', under: 'forest_floor', trees: [['tree_broadleaf', 0.7], ['tree_birch', 0.3]], dense: 0.15, open: 0.01, wooded: 0.4, small: [['reeds', 0.03], ['tall_grass', 0.06], ['flowers', 0.03]] },
  [Biome.SaltFlat]: { ground: 'salt', trees: [], dense: 0, open: 0, wooded: 0, small: [['stones', 0.003]] },
};

/** Grounds that turn to dark volcanic earth on volcanic ground. */
const SOFT_GROUND = new Set(['grass', 'grass_lush', 'grass_dry', 'dirt', 'dry_earth', 'tundra']);

/**
 * The cover of special ground (gen/special.ts; backlog R1, local-map version 15), over the biome's:
 * ash lands grey and dead, lava fields bare black rock, volcanic ground dark and fertile, hot
 * springs among pale sinter with geysers and fumaroles, glaciers bare ice and snow, mushroom
 * forests of giant mushrooms on pale mycelium. Canyons and cliffs keep the biome's cover (their
 * rock faces come with the relief); a cursed land is laid as the land was, then blighted.
 */
function specialCover(sp: number, base: Cover): Cover {
  switch (sp) {
    case SP.ash:
      return { ground: 'ash', trees: [['tree_dead', 1]], dense: 0.06, open: 0.004, wooded: Math.min(0.3, base.wooded), small: [['scrub', 0.02], ['stones', 0.03], ['boulder', 0.003]] };
    case SP.lava:
      return { ground: 'lava_rock', trees: [], dense: 0, open: 0, wooded: 0, small: [['stones', 0.04], ['boulder', 0.012], ['fumarole', 0.002]] };
    case SP.volcanic:
      return { ...base, ground: SOFT_GROUND.has(base.ground) ? 'volcanic_soil' : base.ground, small: [...base.small, ['boulder', 0.006]] };
    case SP.geothermal:
      return { ground: 'sinter', trees: base.trees.length ? [['tree_dead', 1]] : [], dense: 0.02, open: 0.002, wooded: 0.05, small: [['fumarole', 0.006], ['geyser', 0.0012], ['stones', 0.02]] };
    case SP.glacier:
      return { ground: 'ice', trees: [], dense: 0, open: 0, wooded: 0, small: [] };
    case SP.fungal:
      return { ground: 'mycelium', under: 'mycelium', trees: [['mushroom_giant', 0.75], ['tree_broadleaf', 0.25]], dense: 0.3, open: 0.02, wooded: 0.7, small: [['glowcap', 0.03], ['mushrooms', 0.1], ['ferns', 0.03]] };
    default:
      return base;
  }
}

/** Living trees, which a curse kills (the dead stand, some as gallows trees). */
const LIVING_TREES = new Set(['tree_broadleaf', 'tree_conifer', 'tree_palm', 'tree_jungle', 'tree_mangrove', 'tree_birch', 'great_trunk']);
/** Green growth, which a curse turns to dead thorns or nothing. */
const GREEN = new Set(['bush', 'ferns', 'flowers', 'tall_grass', 'vines', 'hedge']);
/** Green ground, which a curse greys. */
const GREEN_GROUND = new Set(['grass', 'grass_lush', 'grass_dry', 'forest_floor', 'needle_floor', 'moss', 'jungle_floor', 'tundra', 'lawn', 'dirt']);

/**
 * How rugged each biome's land is (0 to 1): how much local relief (scarps, outcrops, banks) it
 * may have where its country is rough. Above about a half, its steps are cliffs.
 */
const RUGGED: Record<number, number> = {
  [Biome.IceSheet]: 0.2, [Biome.Tundra]: 0.35, [Biome.BorealForest]: 0.35, [Biome.ColdDesert]: 0.55,
  [Biome.Grassland]: 0.2, [Biome.Shrubland]: 0.4, [Biome.TemperateForest]: 0.35, [Biome.TemperateRainforest]: 0.45,
  [Biome.HotDesert]: 0.5, [Biome.Savanna]: 0.3, [Biome.TropicalDryForest]: 0.35, [Biome.TropicalRainforest]: 0.35,
  [Biome.Alpine]: 1, [Biome.MontaneForest]: 0.8, [Biome.Wetland]: 0, [Biome.Mangrove]: 0, [Biome.Riparian]: 0.1, [Biome.SaltFlat]: 0,
};

/** Biomes cold enough for gravel rather than reeds along rivers. */
const COLD = new Set<number>([Biome.IceSheet, Biome.Tundra, Biome.Alpine, Biome.ColdDesert]);

// ---- Plans in local metres -------------------------------------------------------------------

interface LocalItem {
  i: number;
  kind: string;
  p: Record<string, string | number>;
  type: 'Polygon' | 'LineString' | 'Point';
  /** x, y pairs in local metres (y north). */
  xy: number[];
  f: PlanFeature;
}

interface LocalPlan {
  site: Settlement;
  items: LocalItem[];
  /** Items by chunk key. */
  byChunk: Map<number, number[]>;
  /** Tiles ("x,y") of the small gaps left closed in by the houses (local/pockets.ts): no door opens onto them. */
  closed?: Set<string>;
}

interface Seg {
  ax: number; ay: number; bx: number; by: number;
  /** Half-width, m. */
  hw: number;
  ground: string;
}

/** Road widths (m) by class, as the illustrated plans draw them. */
const ROAD_W: Record<string, number> = { major: 7, minor: 5, track: 3.5 };

const ckey = (cx: number, cy: number) => (cx + 32768) * 65536 + (cy + 32768);

// ---- Buildings on the tile grid ----------------------------------------------------------------

/** What a building puts on each tile of its box. */
const B_OUT = 0, B_FLOOR = 1, B_WALL = 2, B_DOOR = 3, B_WINDOW = 4, B_DOORWAY = 5;

interface BuildingRaster {
  /** Order among the buildings (lower: older, keeps its interior where two meet). */
  order: string;
  x0: number; y0: number; w: number; h: number;
  kind: Uint8Array;
  /** Object on interior tiles (furniture, stairs). */
  obj: Uint8Array;
  /** Room per tile, -1 none. */
  room: Int16Array;
  floor: number;
  wall: number;
  /** Area label per room (and the last: the building itself). */
  areas: string[];
  /** The height of its one level floor (m): the ground's at its middle. */
  floorM: number;
  /** Its roof (none for a house in a tree's crown). */
  roof: Roof | null;
  /** Its floors above and below the ground floor. */
  floors: BuildingFloor[];
}

/** A floor of a building above or below its ground floor, on the building's box. */
interface BuildingFloor {
  /** Levels above the ground floor (a cellar -1). */
  l: number;
  kind: Uint8Array;
  obj: Uint8Array;
  room: Int16Array;
  /** Its floor's ground tile, and the area label per room (the last: the floor itself). */
  floor: number;
  areas: string[];
}

/** How much thinner dense woods grow than the biome table's density. */
const TREE_THINNING = 0.85;

/** Lines that are ways through (half-widths, m; roads by class). */
const WAY_HW: Record<string, number> = { street: 3, road: 2.5, trodden: 0.8 };
/** Hedges and fences have a gap of GAP_M metres every GAP_EVERY metres. */
const GAP_EVERY = 24, GAP_M = 3;


const SURFACE: Record<string, string> = { flags: 'floor_flags', boards: 'floor_boards', earth: 'floor_earth' };

const ITEM_TILE: Record<string, string> = { well: 'well', logs: 'logs' };

function cap(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

export class LocalWorld {
  readonly frame: LocalFrame;
  readonly towns: TownManager;
  private seed: number;
  private plans = new Map<string, LocalPlan | null>();
  private buildings = new Map<string, BuildingRaster | null>();
  private roadIndex: Map<number, Seg[]> | null = null;

  constructor(readonly world: TownWorld, readonly start: Settlement, towns?: TownManager) {
    this.frame = new LocalFrame(start.lon, start.lat);
    this.towns = towns ?? new TownManager(world);
    this.seed = hashString(world.raster.seed + '#local');
  }

  /** Local metres (x east, y north) at a tile's centre. */
  tileCentre(tx: number, ty: number): [number, number] {
    return [(tx + 0.5) * TILE_M, -(ty + 0.5) * TILE_M];
  }

  /** Lon/lat of a tile's centre. */
  tileLL(tx: number, ty: number): number[] {
    return this.frame.toLL(this.tileCentre(tx, ty));
  }

  /** The tile at a lon/lat. */
  tileAt(lon: number, lat: number): [number, number] {
    const p = this.frame.fromLL(lon, lat);
    return [Math.floor(p[0] / TILE_M), Math.floor(-p[1] / TILE_M)];
  }

  private sitesByBlock: Map<number, Settlement[]> | null = null;

  /** The settlements (towns and cities, and the villages of its block) in a 1° block. */
  private blockSites(bx: number, by: number): Settlement[] {
    if (!this.sitesByBlock) {
      this.sitesByBlock = new Map();
      for (const s of this.world.settlements) {
        const k = (Math.floor(s.lon) + 400) * 1000 + Math.floor(s.lat) + 200;
        let l = this.sitesByBlock.get(k);
        if (!l) this.sitesByBlock.set(k, (l = []));
        l.push(s);
      }
    }
    return [...(this.sitesByBlock.get((bx + 400) * 1000 + by + 200) ?? []), ...this.towns.blockAt(bx, by).villages];
  }

  /** Whether a point (lon/lat) is within a settlement's built-up core. */
  inSettlement(lon: number, lat: number): boolean {
    const mLon = 111320 * DMath.cos((lat * Math.PI) / 180);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      for (const s of this.blockSites(Math.floor(lon) + dx, Math.floor(lat) + dy)) {
        const ex = (s.lon - lon) * mLon, ey = (s.lat - lat) * 110540, r = Math.max(60, s.coreM);
        if (ex * ex + ey * ey < r * r) return true;
      }
    }
    return false;
  }

  /** The settlements whose plans reach within `marginM` of a box of local metres. */
  sitesNear(x0: number, y0: number, x1: number, y1: number, marginM: number): Settlement[] {
    const a = this.frame.toLL([x0 - marginM - 5000, y0 - marginM - 5000]), b = this.frame.toLL([x1 + marginM + 5000, y1 + marginM + 5000]);
    const near = this.towns.regionSites({ west: a[0], south: a[1], east: b[0], north: b[1] }, 64);
    return near.filter((s) => {
      const c = this.frame.fromLL(s.lon, s.lat);
      const dx = Math.max(x0 - c[0], 0, c[0] - x1), dy = Math.max(y0 - c[1], 0, c[1] - y1);
      const r = s.radiusM + marginM + 30;
      return dx * dx + dy * dy < r * r;
    });
  }

  /** A settlement's plan in local metres, bucketed by chunk. */
  private planOf(s: Settlement): LocalPlan | null {
    if (this.plans.has(s.id)) return this.plans.get(s.id)!;
    const feats = this.towns.planOf(s);
    let items: LocalItem[] = [];
    const byChunk = new Map<number, number[]>();
    const span = CHUNK * TILE_M;
    const boxes: number[][] = [];
    feats.forEach((f, i) => {
      const kind = String(f.properties.kind);
      let ring: number[][];
      if (f.geometry.type === 'Polygon') ring = f.geometry.coordinates[0];
      else if (f.geometry.type === 'LineString') ring = f.geometry.coordinates;
      else ring = [f.geometry.coordinates];
      const xy: number[] = [];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const c of ring) {
        const q = this.frame.fromLL(c[0], c[1]);
        xy.push(q[0], q[1]);
        if (q[0] < x0) x0 = q[0];
        if (q[0] > x1) x1 = q[0];
        if (q[1] < y0) y0 = q[1];
        if (q[1] > y1) y1 = q[1];
      }
      items.push({ i, kind, p: f.properties, type: f.geometry.type, xy, f });
      boxes.push([x0, y0, x1, y1]);
    });
    // No yard or gap closed in by the houses (from play, 8 December 2026): the houses that close
    // one in are not built (local/pockets.ts).
    const houses = items.map((it, k) => ({ it, k })).filter(({ it }) => it.kind === 'building' && it.type === 'Polygon' && it.p.tree !== 'top');
    const { drop, closed } = pocketHouses(houses.map(({ it }) => {
      const sq = squared(it).xy, q: [number, number][] = [];
      for (let j = 0; j + 1 < sq.length; j += 2) q.push([sq[j] / TILE_M, -sq[j + 1] / TILE_M]);
      const p = it.p;
      return { q, free: !p.role && !p.use && !p.label && !p.great && !p.burrow };
    }));
    const gone = new Set([...drop].map((j) => houses[j].k));
    const kept = items.map((it, k) => ({ it, box: boxes[k], k })).filter((x) => !gone.has(x.k));
    items = [];
    for (const { it, box } of kept) {
      const [x0, y0, x1, y1] = box;
      // Buildings are turned square to the grid (squared()), which can reach a little past their box.
      const pad = 12 + Number(it.p.r ?? 0) + Number(it.p.w ?? 0) + (it.kind === 'building' ? 0.25 * Math.max(x1 - x0, y1 - y0) : 0);
      const k = items.length;
      items.push(it);
      // Chunks run south as y grows; local metres run north.
      for (let cy = Math.floor((-y1 - pad) / span); cy <= Math.floor((-y0 + pad) / span); cy++) {
        for (let cx = Math.floor((x0 - pad) / span); cx <= Math.floor((x1 + pad) / span); cx++) {
          const key = ckey(cx, cy);
          let l = byChunk.get(key);
          if (!l) byChunk.set(key, (l = []));
          l.push(k);
        }
      }
    }
    const lp: LocalPlan = { site: s, items, byChunk, closed };
    this.plans.set(s.id, lp);
    return lp;
  }

  /** A settlement's plan as the local map lays it: without the houses left out to open its yards (local/pockets.ts). */
  planFeatures(s: Settlement): PlanFeature[] {
    return this.planOf(s)?.items.map((it) => it.f) ?? this.towns.planOf(s);
  }

  /** World roads (major and minor) by 0.25° bucket, in lon/lat (converted per chunk). */
  private roads(): Map<number, Seg[]> {
    if (this.roadIndex) return this.roadIndex;
    const idx = new Map<number, Seg[]>();
    for (const f of this.world.roads.features) this.indexRoad(idx, f);
    this.roadIndex = idx;
    return idx;
  }

  private indexRoad(idx: Map<number, Seg[]>, f: RoadFeature): void {
    const c = f.geometry.coordinates;
    const hw = (ROAD_W[f.properties.cls] ?? 3.5) / 2;
    const ground = f.properties.cls === 'track' ? 'track' : 'road';
    for (let i = 0; i + 1 < c.length; i++) {
      const s: Seg = { ax: c[i][0], ay: c[i][1], bx: c[i + 1][0], by: c[i + 1][1], hw, ground };
      const k0x = Math.floor(Math.min(s.ax, s.bx) * 4), k1x = Math.floor(Math.max(s.ax, s.bx) * 4);
      const k0y = Math.floor(Math.min(s.ay, s.by) * 4), k1y = Math.floor(Math.max(s.ay, s.by) * 4);
      if (k1x - k0x > 8) continue; // wraps the date line
      for (let ky = k0y; ky <= k1y; ky++) for (let kx = k0x; kx <= k1x; kx++) {
        const key = (kx + 1000) * 2000 + (ky + 1000);
        let l = idx.get(key);
        if (!l) idx.set(key, (l = []));
        l.push(s);
      }
    }
  }

  /** A building's ground floor on the tile grid (cached). */
  private buildingRaster(f: PlanFeature, order: string, lp: LocalPlan): BuildingRaster | null {
    const bid = String(f.properties.bid);
    if (this.buildings.has(bid)) return this.buildings.get(bid)!;
    const r = this.rasterise(f, order, lp);
    this.buildings.set(bid, r);
    return r;
  }

  private rasterise(f: PlanFeature, order: string, lp: LocalPlan): BuildingRaster | null {
    if (f.geometry.type !== 'Polygon' || f.properties.tree === 'top') return null;
    const bv = buildingView(f, this.world.raster.seed);
    if (!bv) return null;
    const d = bv.d;
    const fl = d.floors[d.ground];
    if (!fl) return null;
    const self = lp.items.find((it) => it.f === f);
    if (!self) return null;
    const sq = squared(self);
    const xy = sq.xy;
    // Box of the footprint in tiles, with a margin.
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < xy.length; i += 2) {
      const tx = xy[i] / TILE_M, ty = -xy[i + 1] / TILE_M;
      x0 = Math.min(x0, tx);
      x1 = Math.max(x1, tx);
      y0 = Math.min(y0, ty);
      y1 = Math.max(y1, ty);
    }
    const bx0 = Math.floor(x0) - 1, by0 = Math.floor(y0) - 1;
    const w = Math.floor(x1) + 2 - bx0, h = Math.floor(y1) + 2 - by0;
    if (w * h > 40000) return null;
    const N = w * h;
    const cx = (k: number) => (bx0 + (k % w) + 0.5) * TILE_M, cy = (k: number) => -(by0 + Math.floor(k / w) + 0.5) * TILE_M;

    // The plan's buildings near this one (older and newer) and its streets.
    const near: LocalItem[] = [], streets: number[][] = [], ways: { xy: number[]; hw: number }[] = [];
    /** What else of the plan stands on the open ground and would block a door: town walls, trees, wells, towers, hedges and fences, the great trunks of tree towns. */
    const blockers: { xy: number[]; r: number; poly?: boolean }[] = [];
    const seenIt = new Set<number>();
    for (let ky = Math.floor((by0 - 8) / CHUNK); ky <= Math.floor((by0 + h + 8) / CHUNK); ky++) {
      for (let kx = Math.floor((bx0 - 8) / CHUNK); kx <= Math.floor((bx0 + w + 8) / CHUNK); kx++) {
        for (const k of lp.byChunk.get(ckey(kx, ky)) ?? []) {
          if (seenIt.has(k)) continue;
          seenIt.add(k);
          const it = lp.items[k];
          if (it === self) continue;
          if (it.kind === 'building' && it.p.tree !== 'top' && it.type === 'Polygon') near.push(it);
          else if (it.type === 'LineString' && WAY_HW[it.kind]) {
            streets.push(it.xy);
            ways.push({ xy: it.xy, hw: it.kind === 'road' ? (ROAD_W[String(it.p.cls ?? '')] ?? 3.5) / 2 : WAY_HW[it.kind] });
          } else if (it.type === 'LineString' && it.kind === 'wall') blockers.push({ xy: it.xy, r: (Number(it.p.w ?? 2) / 2) * 1.07 });
          else if (it.type === 'Polygon' && it.kind === 'trunk') blockers.push({ xy: it.xy, r: 0, poly: true });
          else if (it.type === 'LineString' && (it.kind === 'hedge' || it.kind === 'picket')) blockers.push({ xy: it.xy, r: 0.4 });
          else if (it.type === 'Point' && (it.kind === 'tree' || it.kind === 'well' || it.kind === 'notice_board' || it.kind === 'tower')) blockers.push({ xy: it.xy, r: it.kind === 'tower' ? Math.min(Number(it.p.r ?? 0), 6) : 0 });
        }
      }
    }
    /** Who stands on a tile: 0 open ground, 1 this building, 2 an older one, 3 a newer one. */
    const who = new Uint8Array(N);
    for (let k = 0; k < N; k++) {
      const px = cx(k), py = cy(k);
      let older = false, newer = false;
      for (const o of near) {
        if (!pointInPoly(squared(o).xy, px, py)) continue;
        if (o.i < self.i) older = true;
        else newer = true;
      }
      // Turned square, a corner may poke into the street: the street keeps it.
      const onWay = ways.some((wv) => {
        const r = Math.max(0.6, wv.hw - 0.3);
        for (let i = 0; i + 3 < wv.xy.length; i += 2) if (segDist2(px, py, wv.xy[i], wv.xy[i + 1], wv.xy[i + 2], wv.xy[i + 3]) < r * r) return true;
        return false;
      });
      who[k] = older ? 2 : pointInPoly(xy, px, py) && !onWay ? 1 : newer ? 3 : 0;
    }

    // The building's own tiles: the edge is wall, except along a newer neighbour, which walls
    // the join itself (one wall between two houses, not two).
    const kind = new Uint8Array(N), obj = new Uint8Array(N), room = new Int16Array(N).fill(-1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x;
      if (who[k] !== 1) continue;
      let edge = false, wallIt = false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        const o = xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : who[yy * w + xx];
        if (o === 1) continue;
        edge = true;
        if (o !== 3) wallIt = true;
      }
      kind[k] = edge && wallIt ? B_WALL : B_FLOOR;
    }

    // Floor-plan cell coordinates (u, v) of a point (local metres).
    const uvOf = (px0: number, py0: number): [number, number] => {
      // Back from the squared building to the plan's.
      const [px, py] = sq.unturn(px0, py0);
      const ll = this.frame.toLL([px, py]);
      const q = bv.frame.fromLL(ll[0], ll[1]);
      const qx = q[0] - d.origin[0], qy = q[1] - d.origin[1];
      return [(qx * d.eu[0] + qy * d.eu[1]) / d.cw, (qx * d.ev[0] + qy * d.ev[1]) / d.ch];
    };
    // Affine: worked out at three points.
    const A = uvOf(cx(0), cy(0)), B = uvOf(cx(0) + TILE_M, cy(0)), C = uvOf(cx(0), cy(0) - TILE_M);
    const ux = B[0] - A[0], vx = B[1] - A[1], uy = C[0] - A[0], vy = C[1] - A[1];
    const det = ux * vy - uy * vx;
    const U = new Float64Array(N), V = new Float64Array(N);
    let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
    for (let k = 0; k < N; k++) {
      const x = k % w, y = Math.floor(k / w);
      U[k] = A[0] + ux * x + uy * y;
      V[k] = A[1] + vx * x + vy * y;
      if (kind[k] !== B_FLOOR) continue;
      uMin = Math.min(uMin, U[k]);
      uMax = Math.max(uMax, U[k]);
      vMin = Math.min(vMin, V[k]);
      vMax = Math.max(vMax, V[k]);
    }
    if (uMin === Infinity) return null;
    // The plan stretched over the floor inside the walls: (P, Q) are plan cells.
    const ku = uMax > uMin ? (d.nx - 1) / (uMax - uMin) : 0, kv = vMax > vMin ? (d.ny - 1) / (vMax - vMin) : 0;
    const P = (k: number) => 0.5 + (U[k] - uMin) * ku, Q = (k: number) => 0.5 + (V[k] - vMin) * kv;
    /** Tile nearest a point given in plan cells. */
    const tileOfPlan = (p: number, q: number): [number, number] => {
      const u = ku ? uMin + (p - 0.5) / ku : uMin, v = kv ? vMin + (q - 0.5) / kv : vMin;
      const du = u - A[0], dv = v - A[1];
      return [(du * vy - dv * uy) / det, (dv * ux - du * vx) / det];
    };
    // The rest is laid out on the tiles (local/interior.ts), floor by floor: rooms, walls between
    // them, doors in proper frames, and the plan's furniture placed to fit with clear ways through.
    const toTile = (p: number, q: number) => tileOfPlan(p, q);
    const cellOf = (k: number): [number, number] => [Math.min(d.nx - 1, Math.max(0, Math.floor(P(k)))), Math.min(d.ny - 1, Math.max(0, Math.floor(Q(k))))];
    const footprint = (k: number) => k >= 0 && k < N && who[k] === 1;

    // ---- The stairwell: two tiles side by side, the same on every floor. A stair up from a floor
    // stands on one and the stair down from the floor above on the same tile; the flights take the
    // two tiles in turn (local-map version 6).
    const levelsOf = d.floors.map((f) => f.level);
    let stairA = -1, stairB = -1;
    if (d.floors.length > 1) {
      const st = fl.stairs[0] ?? d.floors.find((f) => f.stairs.length)?.stairs[0];
      const [sx, sy] = st ? toTile(st.i + st.w / 2, st.j + st.h / 2) : toTile(d.nx / 2, d.ny / 2);
      // Both tiles floor with all their neighbours in the building, so that every floor can wall round them.
      const roomy = (k: number) => {
        if (kind[k] !== B_FLOOR) return false;
        const x = k % w, y = Math.floor(k / w);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h || !footprint(yy * w + xx)) return false;
        }
        return true;
      };
      let bd = Infinity;
      for (let k = 0; k < N; k++) {
        if (!roomy(k)) continue;
        const x = k % w, y = Math.floor(k / w);
        for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h || !roomy(yy * w + xx)) continue;
          const dd = (x - sx) * (x - sx) + (y - sy) * (y - sy) + 0.5 * ((xx - sx) * (xx - sx) + (yy - sy) * (yy - sy));
          if (dd < bd) {
            bd = dd;
            stairA = k;
            stairB = yy * w + xx;
          }
        }
      }
    }
    const ladder = (fl.stairs[0] ?? d.floors.find((f) => f.stairs.length)?.stairs[0])?.kind === 'ladder';
    const UP = O(ladder ? 'ladder_up' : 'stairs_up'), DOWN = O(ladder ? 'ladder_down' : 'stairs_down');
    /** A floor's stairs: up from the tile its flights take in turn, down from the other. */
    const stairsOf = (l: number): { k: number; id: number }[] => {
      if (stairA < 0) return [];
      const out: { k: number; id: number }[] = [];
      const even = ((l % 2) + 2) % 2 === 0;
      if (levelsOf.includes(l + 1)) out.push({ k: even ? stairA : stairB, id: UP });
      if (levelsOf.includes(l - 1)) out.push({ k: even ? stairB : stairA, id: DOWN });
      return out;
    };

    const streetD2 = (k: number) => {
      let dd = Infinity;
      for (const st of streets) for (let i = 0; i + 3 < st.length; i += 2) dd = Math.min(dd, segDist2(cx(k), cy(k), st[i], st[i + 1], st[i + 2], st[i + 3]));
      return dd;
    };
    const blocked = (k: number) => {
      // A gap closed in by the houses, which no one could reach (local/pockets.ts).
      if (lp.closed?.has(`${bx0 + (k % w)},${by0 + Math.floor(k / w)}`)) return true;
      // Within the thing's reach of the tile, or on the tile itself.
      const px = cx(k), py = cy(k), m = TILE_M * 0.75;
      for (const b of blockers) {
        const r = b.r + m;
        if (b.poly && pointInPoly(b.xy, px, py)) return true;
        if (b.xy.length === 2) {
          const dx = b.xy[0] - px, dy = b.xy[1] - py;
          if (dx * dx + dy * dy < r * r) return true;
        } else for (let i = 0; i + 3 < b.xy.length; i += 2) if (segDist2(px, py, b.xy[i], b.xy[i + 1], b.xy[i + 2], b.xy[i + 3]) < r * r) return true;
      }
      return false;
    };

    /**
     * Lays out one floor of the plan on its shell (local/interior.ts). A home (a cottage, a town
     * house...) is planned on the tiles themselves (local/home-layout.ts): its rooms, doors and
     * furniture; then its names are the floor's own (`names`).
     */
    const groundLevel = d.floors[d.ground].level;
    const upstairs = d.floors.some((x) => x.level > groundLevel && !/attic|garret|loft/i.test(x.name));
    const layFloor = (f: typeof fl, shell: Uint8Array, whoF: Uint8Array, roomF: Int16Array, upper: boolean): ReturnType<typeof layInterior> & { names?: string[] } => {
      const homeIn: HomeInput = {
        w, h, kind: shell, label: d.label, upstairs, seed: hashString(`${d.id}#home#${f.level}`), streetD2,
        floor: !upper ? 'ground' : f.level < groundLevel ? 'cellar' : /attic|garret|loft/i.test(f.name) ? 'attic' : 'upper',
      };
      // Homes, and inns, taverns and mansions (local/large-layout.ts), are planned on the tiles.
      const home = planHome(homeIn) ?? planLarge(homeIn);
      if (home) {
        const out = layInterior({
          w, h, kind: shell, who: whoF, room: home.room, openings: home.openings, pieces: home.pieces, stairs: [], pinned: stairsOf(f.level), upper,
          streetD2, blocked: upper ? undefined : blocked,
          idOf: (name) => objectId(name) ?? 0,
          passable: (id) => OBJECT_TILES[id].pass,
        });
        return { ...out, names: home.names };
      }
      const inside = (i: number, j: number) => i >= 0 && j >= 0 && i < d.nx && j < d.ny && (upper ? f.room[j * d.nx + i] >= 0 : d.mask[j * d.nx + i] === 1);
      const openings: PlanOpening[] = [];
      for (const op of f.openings) {
        const i2 = op.side === 'e' ? op.i + 1 : op.i, j2 = op.side === 'e' ? op.j : op.j + 1;
        const inA = inside(op.i, op.j), inB = inside(i2, j2);
        if (!inA && !inB) continue;
        const door = op.kind === 'door' || op.kind === 'entrance';
        const [x, y] = toTile(op.side === 'e' ? op.i + 1 : op.i + 0.5, op.side === 'e' ? op.j + 0.5 : op.j + 1);
        openings.push({ x, y, door, rooms: inA && inB ? [f.room[op.j * d.nx + op.i], f.room[j2 * d.nx + i2]] : undefined });
      }
      const roomAt = (p: number, q: number) => {
        const i = Math.min(d.nx - 1, Math.max(0, Math.floor(p))), j = Math.min(d.ny - 1, Math.max(0, Math.floor(q)));
        return f.room[j * d.nx + i];
      };
      const pieces: PlanPiece[] = f.items.map((it) => {
        const p = (it.x0 + it.x1) / 2, q = (it.y0 + it.y1) / 2, [x, y] = toTile(p, q);
        return { type: ITEM_TILE[it.type] ?? it.type, room: roomAt(p, q), x, y, len: Math.max(1, Math.round(Math.max(it.x1 - it.x0, it.y1 - it.y0))) };
      });
      // Stairs only in the stairwell: a building with no room for one keeps to its ground floor.
      return layInterior({
        w, h, kind: shell, who: whoF, room: roomF, openings, pieces, stairs: [], pinned: stairsOf(f.level), upper,
        streetD2, blocked: upper ? undefined : blocked,
        idOf: (name) => objectId(name) ?? 0,
        passable: (id) => OBJECT_TILES[id].pass,
      });
    };

    // The ground floor.
    for (let k = 0; k < N; k++) {
      if (kind[k] !== B_FLOOR) continue;
      const [i, j] = cellOf(k);
      room[k] = d.mask[j * d.nx + i] ? fl.room[j * d.nx + i] : -1;
    }
    const laid = layFloor(fl, kind, who, room, false);
    kind.set(laid.kind);
    obj.set(laid.obj);
    room.set(laid.room);

    const title = d.title ? `${d.title} (${d.label.toLowerCase()})` : cap(d.label);
    const areas = laid.names ? laid.names.map((n) => `${title}: ${n}`) : fl.rooms.map((r) => `${title}: ${r.name.toLowerCase()}`);
    areas.push(title);

    // The floors above and below (cellars, upper storeys, the attic), each on its own shell: the
    // building's tiles that the floor's plan covers, with the stairwell, walled round.
    const floors: BuildingFloor[] = [];
    if (stairA >= 0) {
      for (const f of d.floors) {
        if (f.level === d.floors[d.ground].level) continue;
        const region = new Uint8Array(N);
        for (let k = 0; k < N; k++) {
          if (!footprint(k)) continue;
          const [i, j] = cellOf(k);
          if (f.room[j * d.nx + i] >= 0) region[k] = 1;
        }
        for (const st of stairsOf(f.level)) {
          const x = st.k % w, y = Math.floor(st.k / w);
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) region[(y + dy) * w + x + dx] = 1;
        }
        const shell = new Uint8Array(N), whoF = new Uint8Array(N), roomF = new Int16Array(N).fill(-1);
        for (let k = 0; k < N; k++) {
          // Beyond the floor but within the building (under the roof's slope), as a neighbour's.
          whoF[k] = region[k] ? 1 : who[k] === 0 ? 0 : 2;
          if (!region[k]) continue;
          const x = k % w, y = Math.floor(k / w);
          let edge = false;
          for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1 && !edge; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= w || yy >= h || !region[yy * w + xx]) edge = true;
          }
          shell[k] = edge ? B_WALL : B_FLOOR;
          if (!edge) {
            const [i, j] = cellOf(k);
            roomF[k] = f.room[j * d.nx + i];
          }
        }
        // A floor whose stairs could not be kept is left out (and those above it with it).
        if (stairsOf(f.level).some((st) => shell[st.k] !== B_FLOOR)) continue;
        const out = layFloor(f, shell, whoF, roomF, true);
        const label = `${title}, ${f.name.toLowerCase()}`;
        floors.push({
          l: f.level - d.floors[d.ground].level, kind: out.kind, obj: out.obj, room: out.room,
          floor: G(SURFACE[f.surface] ?? 'floor_boards'), areas: [...(out.names ?? f.rooms.map((r) => r.name.toLowerCase())).map((n) => `${label}: ${n}`), label],
        });
      }
    }
    const mat = d.style?.wall ?? 'timber';
    const mid = this.tileLL(bx0 + w / 2, by0 + h / 2);
    const floorM = Math.round(this.towns.sampler.height(mid[0], mid[1], 0.004));
    return {
      order, x0: bx0, y0: by0, w, h, kind, obj, room, floors,
      floor: G(SURFACE[fl.surface] ?? 'floor_boards'), wall: O(`wall_${mat}`), areas,
      floorM, roof: this.roofOf(f, d.storeys, d.storeyH, floorM, bx0, by0, w, h, kind, mid),
    };
  }

  /** A building's roof over the tiles it stands on (local/roofs.ts). */
  private roofOf(f: PlanFeature, storeys: number, storeyH: number, floorM: number, bx0: number, by0: number, w: number, h: number, kind: Uint8Array, mid: number[]): Roof | null {
    const p = f.properties;
    // The covered tiles' own box.
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < w * h; k++) {
      if (kind[k] === B_OUT) continue;
      const x = k % w, y = Math.floor(k / w);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    if (x0 > x1) return null;
    const rw = x1 - x0 + 1, rh = y1 - y0 + 1, cover = new Uint8Array(rw * rh);
    for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) cover[y * rw + x] = kind[(y + y0) * w + x + x0] === B_OUT ? 0 : 1;
    const { raster } = this.world;
    const ci = Math.min(raster.H - 1, Math.max(0, Math.floor(((90 - mid[1]) / 180) * raster.H))) * raster.W + ((Math.floor(((mid[0] + 180) / 360) * raster.W) % raster.W) + raster.W) % raster.W;
    const k = roofKind({
      id: String(p.bid), use: typeof p.use === 'string' ? p.use : undefined, role: typeof p.role === 'string' ? p.role : undefined,
      ctx: String(p.ctx ?? ''), tier: String(p.tier ?? ''), koppen: raster.koppen[ci], storeys, storeyH, burrow: !!p.burrow,
      tree: typeof p.tree === 'string' ? p.tree : undefined,
    });
    return {
      id: String(p.bid), x0: bx0 + x0, y0: by0 + y0, w: rw, h: rh, cover, floorM,
      heightM: Math.max(2.5, storeys * storeyH), storeys, shape: k.shape, material: k.material, ridge: rw >= rh ? 'ew' : 'ns',
    };
  }

  // ---- Caves, dungeons and delves --------------------------------------------------------------

  /** Places below (and a tower above) the land, laid out once each (local/under.ts). */
  private unders = new Map<string, UnderPlan | null>();

  private underLand: UnderLand = {
    lowest: (x0, y0, x1, y1) => {
      let m = Infinity;
      for (let y = y0; y <= y1 + 5; y += 6) for (let x = x0; x <= x1 + 5; x += 6) {
        const ll = this.tileLL(Math.min(x, x1) + 0.5, Math.min(y, y1) + 0.5);
        m = Math.min(m, this.towns.sampler.height(ll[0], ll[1], 0.004));
      }
      return Math.floor(m / LEVEL_M);
    },
    heightAt: (x, y) => {
      const ll = this.tileLL(x + 0.5, y + 0.5);
      return this.towns.sampler.height(ll[0], ll[1], 0.004);
    },
  };

  /**
   * A great city's sewer deeps (D1) or a great ruin's (D2): their way down (`entrance` -2) leads to
   * the nearest cavern of the upper deep within SEWER_DEEP_KM, or is left out if there is none.
   */
  private deepOf(p: UnderPlan, lon: number, lat: number): void {
    if (!p.deepWays?.some((w) => w.entrance === -2)) return;
    let to: { id: number; name: string } | undefined, bd = SEWER_DEEP_KM;
    for (const n of this.world.raster.underworld?.nodes ?? []) {
      if (n.tier !== 0) continue;
      const d = DMath.hypot2((n.lon - lon) * 111 * DMath.cos((lat * Math.PI) / 180), (n.lat - lat) * 111);
      if (d < bd) {
        bd = d;
        to = { id: n.id, name: n.city?.en ?? n.en };
      }
    }
    p.deepWays = p.deepWays.flatMap((w) => (w.entrance === -2 ? (to ? [{ x: w.x, y: w.y, z: w.z, node: to.id, name: to.name }] : []) : [w]));
  }

  /** The endless dungeons as the game has them now (D5): each one's visit, and the levels laid (from, to; from 0). */
  private endless = new Map<string, { visit: number; from: number; to: number }>();

  /**
   * The endless dungeons of the world (D5): each one's id, name, the tile of its way in, and the
   * level of its first level.
   */
  endlessSites(): { id: string; name: string; x: number; y: number; z0: number; lon: number; lat: number }[] {
    const out: { id: string; name: string; x: number; y: number; z0: number; lon: number; lat: number }[] = [];
    for (const s of this.world.settlements) {
      const e = s.endless;
      if (!e) continue;
      const dg = this.towns.blockAt(Math.floor(e.lon), Math.floor(e.lat)).dungeons.find((d) => d.kind === 'endless');
      if (!dg) continue;
      const ent = this.tileAt(dg.lon, dg.lat);
      out.push({ id: dg.id, name: dg.en ?? dg.name, x: ent[0], y: ent[1], z0: endlessTop(this.underLand, ent), lon: dg.lon, lat: dg.lat });
    }
    return out;
  }

  /**
   * An endless dungeon made anew (a new visit) or laid deeper (D5): the chunks about its way in are
   * made again. Returns those chunks (the game drops its own copies of them).
   */
  setEndless(id: string, st: { visit: number; from: number; to: number }, x: number, y: number): [number, number][] {
    this.endless.set(id, st);
    for (const k of [...this.unders.keys()]) if (k.startsWith(`${id}~`) && !k.startsWith(`${id}~v${st.visit}~${st.from}~${st.to}`)) this.unders.delete(k);
    const out: [number, number][] = [];
    const r = reachOf('endless');
    for (let cy = Math.floor((y - r) / CHUNK); cy <= Math.floor((y + r) / CHUNK); cy++) for (let cx = Math.floor((x - r) / CHUNK); cx <= Math.floor((x + r) / CHUNK); cx++) {
      this.cache.delete(ckey(cx, cy));
      out.push([cx, cy]);
    }
    return out;
  }

  private underPlan(id: string, make: () => UnderPlan | null): UnderPlan | null {
    if (!this.unders.has(id)) this.unders.set(id, make());
    return this.unders.get(id)!;
  }

  /**
   * The places below the chunk a tile lies in (caves, dungeons, sewers), as its layers are laid:
   * for what lives in them (the game's monsters below), by kind.
   */
  public placesBelow(tx: number, ty: number): UnderPlan[] {
    const tx0 = Math.floor(tx / CHUNK) * CHUNK, ty0 = Math.floor(ty / CHUNK) * CHUNK;
    const mx0 = tx0 * TILE_M, mx1 = (tx0 + CHUNK) * TILE_M, my1 = -ty0 * TILE_M, my0 = -(ty0 + CHUNK) * TILE_M;
    const llA = this.frame.toLL([mx0 - 20, my0 - 20]), llB = this.frame.toLL([mx1 + 20, my1 + 20]);
    const blocks: [number, number][] = [];
    for (let by = Math.floor(llA[1] - 0.02); by <= Math.floor(llB[1] + 0.02); by++) for (let bx = Math.floor(llA[0] - 0.02); bx <= Math.floor(llB[0] + 0.02); bx++) blocks.push([bx, by]);
    return this.undersNear(tx0, ty0, blocks, mx0, my0, mx1, my1);
  }

  /**
   * The caves, dungeons and delves that may reach into the chunk at tile (tx0, ty0): those of the
   * wild (in the 1° blocks given) and those under the towns near it, entered from their plans.
   */
  private undersNear(tx0: number, ty0: number, blocks: [number, number][], mx0: number, my0: number, mx1: number, my1: number): UnderPlan[] {
    const out: UnderPlan[] = [];
    const near = (x: number, y: number, r: number) => x + r >= tx0 && x - r < tx0 + CHUNK && y + r >= ty0 && y - r < ty0 + CHUNK;
    for (const [bx, by] of blocks) {
      const blk = this.towns.blockAt(bx, by);
      for (const l of blk.lairs) {
        if (l.kind !== 'cave' && l.kind !== 'glade' && l.kind !== 'pass') continue;
        const kind = l.kind === 'cave' ? 'cave' : l.kind === 'pass' ? 'pass' : 'grove';
        const ent = this.tileAt(l.lon, l.lat);
        if (!near(ent[0], ent[1], reachOf(kind))) continue;
        // A deep cave's last stair is a way into the deep, to the cavern it names (local/deep.ts).
        const uw = this.world.raster.underworld;
        const dn = kind === 'cave' && l.deepNode !== undefined ? uw?.nodes[l.deepNode] : undefined;
        const deep = dn ? { node: dn.id, name: dn.city?.en ?? dn.en } : undefined;
        const pl = this.underPlan(l.id, () => (kind === 'cave' ? planCave(l, ent, this.underLand, deep) : kind === 'pass' ? planPass(l, ent, this.underLand) : planGrove(l, ent, this.underLand)));
        if (pl) out.push(pl);
      }
      for (const dg of blk.dungeons) {
        // Prisons, strongholds and the places under towns are entered from their plans.
        if (dg.town || dg.kind === 'prison' || dg.kind === 'hold' || dg.kind === 'delve') continue;
        const ent = this.tileAt(dg.lon, dg.lat);
        if (!near(ent[0], ent[1], reachOf(dg.kind))) continue;
        // An endless dungeon (D5): as it is made on this visit, as deep as the wanderer has gone.
        if (dg.kind === 'endless') {
          const st = this.endless.get(dg.id) ?? ENDLESS_START;
          const site = { ...dg, id: `${dg.id}~v${st.visit}`, seed: (hash32(dg.seed ^ Math.imul(st.visit + 1, 0x85ebca6b)) >>> 0), tags: [...dg.tags, `${st.to + 1} levels`, `from:${st.from}`] };
          const pl = this.underPlan(`${site.id}~${st.from}~${st.to}`, () => planDungeon(site, ent, false, this.underLand));
          if (pl) out.push(pl);
          continue;
        }
        // A great ruin's deeps (D2), like a great city's: to the nearest cavern of the upper deep.
        const pl = this.underPlan(dg.id, () => {
          const p = planDungeon(dg, ent, false, this.underLand);
          if (p) this.deepOf(p, dg.lon, dg.lat);
          return p;
        });
        if (pl) out.push(pl);
      }
    }
    // Under the towns: the plans' ways in ('dentry'), one place for all its ways in (a sewer's grates).
    const towns = new Map<string, Settlement>();
    for (const s of this.sitesNear(mx0, my0, mx1, my1, 200)) towns.set(s.id, s);
    for (const s of this.sitesNear(mx0, my0, mx1, my1, 1400)) if (s.tier !== 'village') towns.set(s.id, s);
    for (const s of [...towns.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
      const lp = this.planOf(s);
      if (!lp) continue;
      const seen = new Set<string>();
      for (const it of lp.items) {
        if (it.kind !== 'dentry' || it.type !== 'Point') continue;
        const did = String(it.p.did ?? '');
        if (!did || seen.has(did)) continue;
        seen.add(did);
        const ll = this.frame.toLL([it.xy[0], it.xy[1]]);
        const site = dungeonSiteOf(it.p as Record<string, unknown>, ll[0], ll[1]);
        if (!site) continue;
        const raw: [number, number] = [Math.floor(it.xy[0] / TILE_M), Math.floor(-it.xy[1] / TILE_M)];
        if (!near(raw[0], raw[1], reachOf(site.kind))) continue;
        const pl = this.underPlan(did, () => {
          const p = planDungeon(site, this.wayInAt(lp, s, it.xy[0], it.xy[1]) ?? raw, true, this.underLand);
          // A delve's deep road: the way into the deep from this delve, if it has one.
          // A great city's sewer deeps (D1): to the nearest cavern of the upper deep, if one is near enough.
          if (p) this.deepOf(p, s.lon, s.lat);
          if (p?.deepWays) {
            const e = this.world.raster.underworld?.entrances.findIndex((x) => x.kind === 'delve' && x.sid === s.id) ?? -1;
            const to = e >= 0 ? this.world.raster.underworld!.nodes[this.world.raster.underworld!.entrances[e].node] : undefined;
            p.deepWays = p.deepWays.flatMap((w) => (w.entrance === -1 ? (to ? [{ ...w, entrance: e, name: to.city?.en ?? to.en }] : []) : [w]));
          }
          return p;
        });
        if (pl) out.push(pl);
      }
    }
    // The Underworld (local/deep.ts): its caverns, its tunnels' stopping places, and the sinkholes
    // and lava tubes that lead down to it.
    for (const d of this.deepNear(tx0, ty0)) {
      const pl = this.underPlan(d.id, d.make);
      if (pl) out.push(pl);
    }
    return out;
  }

  /** The tunnels of the deep as lines of tiles (local/tunnels.ts), made once. */
  private tLines: Map<number, TunnelLine> | null = null;

  tunnelLineMap(): Map<number, TunnelLine> {
    const u = this.world.raster.underworld;
    this.tLines ??= new Map(u ? tunnelLines(u, (lon, lat) => this.tileAt(lon, lat)).map((l) => [l.ti, l]) : []);
    return this.tLines;
  }

  /** The caverns' wild ground (U10: local/deep-wild.ts), made once. */
  private wilds: WildCave[] | null = null;

  wildCaves(): WildCave[] {
    const u = this.world.raster.underworld;
    this.wilds ??= u ? wildCaves(u, (lon, lat) => this.tileAt(lon, lat), this.tunnelLineMap()) : [];
    return this.wilds;
  }

  /** The cavern whose wild ground a tile at a level lies in (U10), if any. */
  wildAt(x: number, y: number, z: number | null): WildCave | null {
    if (z === null) return null;
    for (const c of this.wildCaves()) if (c.z === z && Math.abs(x - c.x) <= c.R * 1.2 && Math.abs(y - c.y) <= c.R * 1.2 && wildEdge(c, x, y) < 1) return c;
    return null;
  }

  /** The side passages of the tunnels' branches as lines of tiles (U9), made once. */
  private bLines: TunnelLine[] | null = null;

  branchLines(): TunnelLine[] {
    const u = this.world.raster.underworld;
    if (this.bLines) return this.bLines;
    this.bLines = [];
    if (!u) return this.bLines;
    for (const b of deepBranches(u)) {
      const stop = stopTile(this.tunnelLineMap(), u, b.ti, b.k);
      if (!stop) continue;
      const at = this.tileAt(b.lon, b.lat), hamlet = this.branchHamlet(b.id);
      const end = branchEntry(b, at, hamlet);
      // A gentle bend in the middle, the same every time.
      const h = hashString(b.id), sw = ((h % 1000) / 1000 - 0.5) * 0.3;
      const mx = (stop[0] + end[0]) / 2 - (end[1] - stop[1]) * sw, my = (stop[1] + end[1]) / 2 + (end[0] - stop[0]) * sw;
      const t = u.tunnels[b.ti];
      this.bLines.push(lineThrough(b.ti, [stop, [Math.round(mx), Math.round(my)], end], false, false, b.kind === 'dead' ? 'A side passage' : `A side passage to ${b.name}`, DEEP_Z[t.tier === 1 ? 1 : 0]));
    }
    return this.bLines;
  }

  /** A branch's hamlet (U9), by the branch's place id ("deepb12s3"). */
  private branchHamlet(id: string): Settlement | undefined {
    const hid = id.replace(/^deepb/, 'deeph');
    return this.towns.deepSites().find((s) => s.id === hid);
  }

  /**
   * Where in the deep a tile at a level is, for its travel map (one who walked there): in a cavern
   * (`v`: "n12"), or at the stopping place of a tunnel nearest along it (`t`, `k`). Null: not in the deep.
   */
  deepWhere(x: number, y: number, z: number | null): { v: string } | { t: number; k: number } | null {
    const u = this.world.raster.underworld;
    if (!u || z === null || z > -25) return null;
    // A cavern (or a city's) about the tile, at its level.
    const towns = new Map(this.towns.deepSites().map((t) => [t.deep!.node, t]));
    let best: { v: string } | null = null, bd = Infinity;
    for (const n of u.nodes) {
      if (DEEP_Z[n.tier] !== z) continue;
      const [nx, ny] = this.tileAt(n.lon, n.lat), town = towns.get(n.id);
      // (A cavern reaches as far as its wild ground: U10.)
      const r = Math.max(town ? (town.deep!.people === 'greydwarf' ? 400 : deepTownReach(town)) : 90, Math.round(wildReachM(n.kind, n.r) / TILE_M)), d = Math.max(Math.abs(nx - x), Math.abs(ny - y));
      if (d <= r && d < bd) {
        bd = d;
        best = { v: `n${n.id}` };
      }
    }
    if (best) return best;
    // Else the nearest tunnel's line at its level, and the stop nearest along it.
    let hit: { t: number; f: number; d: number } | null = null;
    for (const l of this.tunnelLineMap().values()) {
      if (x < l.x0 - 30 || x > l.x1 + 30 || y < l.y0 - 30 || y > l.y1 + 30) continue;
      const n = nearestOn(l, x, y);
      if (n.d < 30 && (!hit || n.d < hit.d) && Math.abs(deepLevel(u, u.tunnels[l.ti], n.f) - z) <= 1) hit = { t: l.ti, f: n.f, d: n.d };
    }
    if (!hit) return null;
    const t = u.tunnels[hit.t], parts = tunnelParts(t), k = Math.round(hit.f * parts);
    if (k <= 0) return { v: `n${t.a}` };
    if (k >= parts) return { v: `n${t.b}` };
    return { t: hit.t, k };
  }

  /** The places of the Underworld by the chunks they reach into (made once). */
  private deepIndex: Map<string, { id: string; make: () => UnderPlan | null }[]> | null = null;

  /** The caverns, tunnel stops and ways in of the Underworld that may reach into the chunk at tile (tx0, ty0). */
  private deepNear(tx0: number, ty0: number): { id: string; make: () => UnderPlan | null }[] {
    const u = this.world.raster.underworld;
    if (!u) return [];
    if (!this.deepIndex) {
      const idx = new Map<string, { id: string; make: () => UnderPlan | null }[]>();
      const add = (at: [number, number], r: number, id: string, make: () => UnderPlan | null) => {
        for (let cy = Math.floor((at[1] - r) / CHUNK); cy <= Math.floor((at[1] + r) / CHUNK); cy++) for (let cx = Math.floor((at[0] - r) / CHUNK); cx <= Math.floor((at[0] + r) / CHUNK); cx++) {
          const k = `${cx},${cy}`;
          const list = idx.get(k);
          if (list) list.push({ id, make });
          else idx.set(k, [{ id, make }]);
        }
      };
      const towns = new Map(this.towns.deepSites().map((t) => [t.deep!.node, t]));
      for (const n of u.nodes) {
        const at = this.tileAt(n.lon, n.lat), town = towns.get(n.id);
        // A city's cavern reaches as far as the city; a grey dwarf hold's halls run on to the east.
        const r = !town ? 90 : town.deep!.people === 'greydwarf' ? 700 : deepTownReach(town);
        add(at, r, `deep${n.id}`, () => planDeep(u, n.id, at, town));
      }
      u.tunnels.forEach((t, ti) => {
        const parts = tunnelParts(t);
        for (let k = 1; k < parts; k++) {
          // On the tunnel's line as it is laid (local/tunnels.ts), so the passage runs through it.
          const p = alongTunnel(t, k / parts), at = stopTile(this.tunnelLineMap(), u, ti, k) ?? this.tileAt(p.lon, p.lat);
          add(at, 46, `deept${ti}s${k}`, () => planDeepStop(u, ti, k, at));
        }
      });
      u.entrances.forEach((e, ei) => {
        if (e.kind === 'delve') return;
        const at = this.tileAt(e.lon, e.lat);
        add(at, 1, `deepe${ei}`, () => planDeepEntrance(u, ei, at));
      });
      // The places at the ends of the tunnels' branches (U9).
      for (const b of deepBranches(u)) {
        const at = this.tileAt(b.lon, b.lat), hamlet = this.branchHamlet(b.id);
        add(at, hamlet ? deepTownReach(hamlet) : b.kind === 'maze' ? 32 : b.kind === 'dead' ? 8 : 90, b.id, () => planDeepBranch(u, b, at, hamlet));
      }
      this.deepIndex = idx;
    }
    return this.deepIndex.get(`${Math.floor(tx0 / CHUNK)},${Math.floor(ty0 / CHUNK)}`) ?? [];
  }

  /** The cities of the deep (laid as plans: not the grey dwarves' holds) whose caverns reach into a chunk. */
  deepTownsAt(cx: number, cy: number): Settlement[] {
    return this.towns.deepSites().filter((s) => {
      if (!s.deep || (s.deep.people === 'greydwarf' && !s.deep.hamlet)) return false;
      const [x, y] = this.tileAt(s.lon, s.lat), r = deepTownReach(s);
      return x + r >= cx * CHUNK && x - r < (cx + 1) * CHUNK && y + r >= cy * CHUNK && y - r < (cy + 1) * CHUNK;
    });
  }

  /**
   * Lays the plans of the cities of the deep that reach into a chunk on their level (the layer of
   * their cavern): streets and squares paved, mushroom farms where the land's towns have fields,
   * giant mushrooms for their trees, wells and fountains, stalls, walls with gates where the ways run
   * through; lamps along the ways (glowing fungus, or braziers), by the people. Returns their
   * buildings as rasters with every floor (the ground floor too) at the deep's level, for the
   * floors to be laid with the rest.
   */
  private layDeepTowns(cx: number, cy: number, layerAt: (z: number) => ChunkLayer, areaOf: (s: string) => number): BuildingRaster[] {
    const out: BuildingRaster[] = [];
    const tx0 = cx * CHUNK, ty0 = cy * CHUNK, N = CHUNK * CHUNK;
    for (const s of this.deepTownsAt(cx, cy)) {
      const lp = this.planOf(s);
      const list = lp?.byChunk.get(ckey(cx, cy));
      if (!lp || !list) continue;
      const z = s.deep!.z, L = layerAt(z), tpl = s.deep!.people;
      const c0 = this.frame.fromLL(s.lon, s.lat), inCave = deepCave(s);
      const inside = (k: number) => inCave([(tx0 + (k % CHUNK) + 0.5) * TILE_M - c0[0], -(ty0 + Math.floor(k / CHUNK) + 0.5) * TILE_M - c0[1]]);
      const townArea = areaOf(s.nameEn ?? s.name ?? '');
      const way = new Uint8Array(N);
      const setG = (name: string, isWay = false) => {
        const id = G(name);
        return (k: number) => {
          if (!inside(k)) return;
          L.ground[k] = id;
          L.object[k] = 0;
          if (!L.area[k]) L.area[k] = townArea;
          if (isWay) way[k] = 1;
        };
      };
      const setO = (name: string, onlyOn?: number) => {
        const id = O(name);
        return (k: number) => {
          if (!inside(k) || (onlyOn !== undefined && L.ground[k] !== onlyOn)) return;
          if (!L.ground[k]) L.ground[k] = G('cave_floor');
          L.object[k] = id;
          if (!L.area[k]) L.area[k] = townArea;
        };
      };
      const fillPoly = (xy: number[], fn: (k: number) => void) => {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < xy.length; i += 2) {
          x0 = Math.min(x0, xy[i]);
          x1 = Math.max(x1, xy[i]);
          y0 = Math.min(y0, xy[i + 1]);
          y1 = Math.max(y1, xy[i + 1]);
        }
        const tA = Math.max(0, Math.floor(x0 / TILE_M) - tx0), tB = Math.min(CHUNK - 1, Math.floor(x1 / TILE_M) - tx0);
        const sA = Math.max(0, Math.floor(-y1 / TILE_M) - ty0), sB = Math.min(CHUNK - 1, Math.floor(-y0 / TILE_M) - ty0);
        for (let y = sA; y <= sB; y++) for (let x = tA; x <= tB; x++) if (pointInPoly(xy, (tx0 + x + 0.5) * TILE_M, -(ty0 + y + 0.5) * TILE_M)) fn(y * CHUNK + x);
      };
      const seg = (ax: number, ay: number, bx: number, by: number, hw: number, fn: (k: number) => void) => {
        const r = Math.max(hw, 0.8);
        const tA = Math.max(0, Math.floor((Math.min(ax, bx) - r) / TILE_M) - tx0), tB = Math.min(CHUNK - 1, Math.floor((Math.max(ax, bx) + r) / TILE_M) - tx0);
        const sA = Math.max(0, Math.floor(-(Math.max(ay, by) + r) / TILE_M) - ty0), sB = Math.min(CHUNK - 1, Math.floor(-(Math.min(ay, by) - r) / TILE_M) - ty0);
        for (let y = sA; y <= sB; y++) for (let x = tA; x <= tB; x++) if (segDist2((tx0 + x + 0.5) * TILE_M, -(ty0 + y + 0.5) * TILE_M, ax, ay, bx, by) <= r * r) fn(y * CHUNK + x);
      };
      const line = (xy: number[], hw: number, fn: (k: number) => void) => {
        for (let i = 0; i + 3 < xy.length; i += 2) seg(xy[i], xy[i + 1], xy[i + 2], xy[i + 3], hw, fn);
      };
      const point = (x: number, y: number, fn: (k: number) => void) => {
        const bx = Math.floor(x / TILE_M) - tx0, by = Math.floor(-y / TILE_M) - ty0;
        if (bx >= 0 && by >= 0 && bx < CHUNK && by < CHUNK) fn(by * CHUNK + bx);
      };
      const farm = G('mycelium');
      // Ground first (squares, yards, farms), then the ways over them, then walls, then things.
      for (const pass of [0, 1, 2, 3]) for (const idx of list) {
        const it = lp.items[idx], { kind, p, xy } = it;
        if (pass === 0 && it.type === 'Polygon') {
          switch (kind) {
            case 'plaza': case 'square': fillPoly(xy, setG('flagstones', true)); break;
            case 'paving': fillPoly(xy, setG('cobbles', true)); break;
            case 'yard': fillPoly(xy, setG('dirt')); break;
            case 'green': case 'field': case 'garden': case 'vineyard': fillPoly(xy, setG('mycelium')); break;
            case 'graveyard': fillPoly(xy, setG('grave_ground')); break;
            default: break;
          }
        } else if (pass === 1 && it.type === 'LineString') {
          switch (kind) {
            case 'street': line(xy, 3, setG('cobbles', true)); break;
            case 'road': line(xy, (ROAD_W[String(p.cls ?? '')] ?? 3.5) / 2, setG('cobbles', true)); break;
            case 'trodden': line(xy, 0.8, setG('path', true)); break;
            default: break;
          }
        } else if (pass === 2) {
          if (it.type === 'LineString' && kind === 'wall') {
            const wallId = O('town_wall'), gate = O('gate_open');
            line(xy, Number(p.w ?? 2) / 2, (k) => {
              if (!inside(k)) return;
              L.object[k] = way[k] ? gate : wallId;
              if (!L.ground[k]) L.ground[k] = G('cave_floor');
            });
          } else if (it.type === 'LineString' && kind === 'furrow') line(xy, 0.3, setO('mushrooms', farm));
        } else if (pass === 3) {
          if (it.type === 'Polygon') {
            switch (kind) {
              case 'building': {
                const br = this.buildingRaster(it.f, `${s.id}/${String(it.i).padStart(6, '0')}`, lp);
                if (br) out.push({ ...br, wall: O(tpl === 'deepgnome' ? 'rock_wall' : 'wall_stone'), floorM: z * LEVEL_M, roof: null, floors: [{ l: 0, kind: br.kind, obj: br.obj, room: br.room, floor: br.floor, areas: br.areas }, ...br.floors] });
                break;
              }
              case 'stall': fillPoly(xy, setO('stall')); break;
              case 'tent': fillPoly(xy, setO('tent')); break;
              case 'grave': fillPoly(xy, setO('grave')); break;
              default: break;
            }
          } else if (it.type === 'Point') {
            const x = xy[0], y = xy[1];
            switch (kind) {
              case 'tree': point(x, y, setO(tpl === 'fungusfolk' || tpl === 'deepgnome' ? 'mushroom_giant' : 'glowcap')); break;
              case 'well': point(x, y, setO('well')); break;
              case 'fountain': point(x, y, setO('fountain')); break;
              case 'notice_board': point(x, y, setO('notice_board')); break;
              case 'menhir': point(x, y, setO('menhir')); break;
              case 'totem': point(x, y, setO('totem')); break;
              case 'fire': point(x, y, setO('campfire')); break;
              case 'tower': point(x, y, setO('tower')); break;
              default: break;
            }
          }
        }
      }
      // Lamps along the ways: the shadow elves' violet fungus, the gnomes' and the fungus folk's
      // glowing caps, braziers in the squares.
      for (let k = 0; k < N; k++) {
        if (!way[k] || L.object[k]) continue;
        const tx = tx0 + (k % CHUNK), ty = ty0 + Math.floor(k / CHUNK);
        const h = hash32(((tx * 73856093) ^ (ty * 19349663)) >>> 0) % 100;
        if (L.ground[k] === G('flagstones') && h < 2) L.object[k] = O('brazier');
        else if (h < (tpl === 'fungusfolk' ? 12 : tpl === 'shadowelf' ? 5 : 3)) L.object[k] = O('glowcap');
      }
    }
    return out;
  }

  /** A place of the Underworld by its id ("deep12", "deept3s2", "deepe5"), laid out (local/deep.ts). */
  deepPlan(id: string): UnderPlan | null {
    const u = this.world.raster.underworld;
    if (!u) return null;
    let m = /^deep(\d+)$/.exec(id);
    if (m) {
      const n = u.nodes[+m[1]];
      return n ? this.underPlan(id, () => planDeep(u, n.id, this.tileAt(n.lon, n.lat), this.towns.deepSites().find((t) => t.deep!.node === n.id))) : null;
    }
    m = /^deept(\d+)s(\d+)$/.exec(id);
    if (m) {
      const t = u.tunnels[+m[1]], k = +m[2];
      if (!t || k < 1 || k >= tunnelParts(t)) return null;
      const p = alongTunnel(t, k / tunnelParts(t)), ti = +m[1];
      return this.underPlan(id, () => planDeepStop(u, ti, k, stopTile(this.tunnelLineMap(), u, ti, k) ?? this.tileAt(p.lon, p.lat)));
    }
    m = /^deepe(\d+)$/.exec(id);
    if (m) {
      const e = u.entrances[+m[1]];
      return e ? this.underPlan(id, () => planDeepEntrance(u, +m![1], this.tileAt(e.lon, e.lat))) : null;
    }
    // A branch's place (U9).
    if (/^deepb\d+s\d+$/.test(id)) {
      const b = branchById(u, id);
      return b ? this.underPlan(id, () => planDeepBranch(u, b, this.tileAt(b.lon, b.lat), this.branchHamlet(b.id))) : null;
    }
    return null;
  }

  /**
   * A way in that lies within a building of a plan (a prison's block, a delve's gate): the floor
   * tile of the building's ground floor nearest it, clear of furniture and doors. Null if it lies
   * in no building.
   */
  private wayInAt(lp: LocalPlan, s: Settlement, px: number, py: number): [number, number] | null {
    for (const it of lp.items) {
      if (it.kind !== 'building' || it.type !== 'Polygon' || it.p.tree === 'top' || !pointInPoly(squared(it).xy, px, py)) continue;
      const br = this.buildingRaster(it.f, `${s.id}/${String(it.i).padStart(6, '0')}`, lp);
      if (!br) return null;
      const wx = px / TILE_M - br.x0, wy = -py / TILE_M - br.y0;
      let best = -1, bd = Infinity;
      for (let k = 0; k < br.w * br.h; k++) {
        if (br.kind[k] !== B_FLOOR || br.obj[k]) continue;
        const x = k % br.w, y = Math.floor(k / br.w);
        if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
          const xx = x + dx, yy = y + dy;
          return xx >= 0 && yy >= 0 && xx < br.w && yy < br.h && (br.kind[yy * br.w + xx] === B_DOOR || br.kind[yy * br.w + xx] === B_DOORWAY);
        })) continue;
        const dd = (x + 0.5 - wx) * (x + 0.5 - wx) + (y + 0.5 - wy) * (y + 0.5 - wy);
        if (dd < bd) {
          bd = dd;
          best = k;
        }
      }
      return best >= 0 ? [br.x0 + (best % br.w), br.y0 + Math.floor(best / br.w)] : null;
    }
    return null;
  }

  // ---- The chunk ------------------------------------------------------------------------------

  private cache = new Map<number, Chunk>();

  /** The chunk at (cx, cy), from a small cache of the latest made. */
  chunk(cx: number, cy: number): Chunk {
    const key = ckey(cx, cy);
    const hit = this.cache.get(key);
    if (hit) return hit;
    const c = this.makeChunk(cx, cy);
    this.cache.set(key, c);
    if (this.cache.size > 48) this.cache.delete(this.cache.keys().next().value!);
    return c;
  }

  private makeChunk(cx: number, cy: number): Chunk {
    const t0 = performance.now();
    const N = CHUNK * CHUNK;
    const tx0 = cx * CHUNK, ty0 = cy * CHUNK;
    const ground = new Uint8Array(N), object = new Uint8Array(N), area = new Uint16Array(N), elev = new Int16Array(N);
    const areas = [''];
    const areaIds = new Map<string, number>();
    const areaOf = (s: string) => {
      let i = areaIds.get(s);
      if (i === undefined) {
        i = areas.length;
        areas.push(s);
        areaIds.set(s, i);
      }
      return i;
    };
    /** Made ground (roads, plans, buildings): no wild plants. */
    const built = new Uint8Array(N);
    const sites: ChunkSite[] = [];
    const sampler = this.towns.sampler;
    const { raster } = this.world;
    const seed = this.seed;

    // ---- Terrain: coarse samples, interpolated, over the chunk and a margin.
    const P = CHUNK + 2 * PAD, n = P / STEP + 1;
    const hS = new Float64Array(n * n), bS = new Float64Array(n * n), wS = new Float64Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const ll = this.tileLL(tx0 - PAD + i * STEP, ty0 - PAD + j * STEP);
      const hh = sampler.height(ll[0], ll[1], 0.004);
      const rb = sampler.riverBank(ll[0], ll[1], 120);
      hS[j * n + i] = hh;
      bS[j * n + i] = rb ? rb.bankM : 120;
      wS[j * n + i] = rb ? rb.halfM : 0;
    }
    const lerp = (S: Float64Array, px: number, py: number) => {
      const fi = px / STEP, fj = py / STEP;
      const i = Math.min(n - 2, Math.floor(fi)), j = Math.min(n - 2, Math.floor(fj));
      const a = fi - i, b = fj - j;
      return (S[j * n + i] * (1 - a) + S[j * n + i + 1] * a) * (1 - b) + (S[(j + 1) * n + i] * (1 - a) + S[(j + 1) * n + i + 1] * a) * b;
    };
    // Water over the padded area: 0 land, 1 sea or lake, 2 river.
    const water = new Uint8Array(P * P), hP = new Float64Array(P * P), bank = new Float64Array(P * P), half = new Float64Array(P * P);
    for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
      const k = y * P + x;
      const hh = lerp(hS, x, y), bm = lerp(bS, x, y);
      hP[k] = hh;
      bank[k] = bm;
      half[k] = lerp(wS, x, y);
      if (hh <= 0) water[k] = 1;
      else if (bm < 0) water[k] = 2;
      else if (raster.lakeDepth) {
        const ll = this.tileLL(tx0 - PAD + x, ty0 - PAD + y);
        if (sampler.isWater(ll[0], ll[1], hh)) water[k] = 1;
      }
    }
    // Distance to land (in tiles, up to PAD) for shallows along shores.
    const shoreDist = (x: number, y: number) => {
      for (let r = 1; r <= PAD; r++) {
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= P || yy >= P) continue;
          if (!water[yy * P + xx]) return r;
        }
      }
      return PAD + 1;
    };

    // Biome: the world's cells blend into one another over a whole cell, as the map draws them
    // (render/tiles.ts blends the four nearest cells' colours); here each tile takes one of the
    // four, in proportion to its share, in patches (value noise), along a wandering line.
    const { W, H } = raster;
    const cellAt = (tx: number, ty: number, lon: number, lat: number) => {
      const jx = (vnoise(seed, tx, ty, 2048, 1) - 0.5) * 0.5, jy = (vnoise(seed, tx, ty, 2048, 3) - 0.5) * 0.5;
      const fx = ((lon + 180) / 360) * W - 0.5 + jx, fy = Math.min(H - 1.001, Math.max(0, ((90 - lat) / 180) * H - 0.5 + jy));
      const i0 = Math.floor(fx), j0 = Math.floor(fy), ax = fx - i0, ay = fy - j0;
      const ia = ((i0 % W) + W) % W, ib = (ia + 1) % W, ja = j0 * W, jb = Math.min(H - 1, j0 + 1) * W;
      // A patchy, roughly even draw in [0, 1).
      const v = Math.min(0.9999, Math.max(0, (0.7 * vnoise(seed, tx, ty, 56, 2) + 0.3 * vnoise(seed, tx, ty, 13, 4) - 0.5) * 1.7 + 0.5));
      let acc = (1 - ax) * (1 - ay);
      if (v < acc) return ja + ia;
      acc += ax * (1 - ay);
      if (v < acc) return ja + ib;
      acc += (1 - ax) * ay;
      if (v < acc) return jb + ia;
      return jb + ib;
    };
    /** How much of a kind of special ground there is about a point (0 to 1), blended over the cells as the relief is. */
    const specialW = (lon: number, lat: number, sp: number) => {
      if (!raster.special) return 0;
      const fx = ((lon + 180) / 360) * W - 0.5, fy = Math.min(H - 1.001, Math.max(0, ((90 - lat) / 180) * H - 0.5));
      const i0 = Math.floor(fx), j0 = Math.floor(fy), ax = fx - i0, ay = fy - j0;
      const ia = ((i0 % W) + W) % W, ib = (ia + 1) % W, ja = j0 * W, jb = Math.min(H - 1, j0 + 1) * W;
      const r = (c: number) => (raster.special[c] === sp ? 1 : 0);
      return (r(ja + ia) * (1 - ax) + r(ja + ib) * ax) * (1 - ay) + (r(jb + ia) * (1 - ax) + r(jb + ib) * ax) * ay;
    };

    // How rugged the land is, blended smoothly over the world's cells (unlike the biome, which
    // each tile takes from one cell), so that relief does not jump where biomes meet.
    const ruggedAt = (lon: number, lat: number) => {
      const fx = ((lon + 180) / 360) * W - 0.5, fy = Math.min(H - 1.001, Math.max(0, ((90 - lat) / 180) * H - 0.5));
      const i0 = Math.floor(fx), j0 = Math.floor(fy), ax = fx - i0, ay = fy - j0;
      const ia = ((i0 % W) + W) % W, ib = (ia + 1) % W, ja = j0 * W, jb = Math.min(H - 1, j0 + 1) * W;
      const r = (c: number) => RUGGED[raster.biome[c]] ?? 0;
      return (r(ja + ia) * (1 - ax) + r(ja + ib) * ax) * (1 - ay) + (r(jb + ia) * (1 - ax) + r(jb + ib) * ax) * ay;
    };

    const covers: Cover[] = new Array(N);
    const biomes = new Uint8Array(N);
    /** Each tile's special ground (gen/special.ts, `SP`), from the same cell as its biome. */
    const spc = new Uint8Array(N);
    const forest = new Float64Array(N);
    for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
      const k = y * CHUNK + x, kp = (y + PAD) * P + x + PAD;
      const tx = tx0 + x, ty = ty0 + y;
      const hh = hP[kp];
      elev[k] = Math.round(hh);
      const wt = water[kp];
      if (wt === 1) {
        ground[k] = G(hh < -2.5 && shoreDist(x + PAD, y + PAD) > 2 ? 'water_deep' : 'water_shallow');
        continue;
      }
      if (wt === 2) {
        ground[k] = G(bank[kp] < -2 && half[kp] > 6 ? 'river_deep' : 'river');
        continue;
      }
      const ll = this.tileLL(tx, ty);
      const cell = cellAt(tx, ty, ll[0], ll[1]);
      const b = raster.biome[cell];
      biomes[k] = b;
      const sp = raster.special?.[cell] ?? 0;
      spc[k] = sp;
      const cv = specialCover(sp, COVER[b] ?? COVER[Biome.Grassland]);
      covers[k] = cv;
      // Slope from the neighbouring heights (m per m).
      const gx = (hP[kp + 1] - hP[kp - 1]) / (2 * TILE_M), gy = (hP[kp + P] - hP[kp - P]) / (2 * TILE_M);
      const slope = gx * gx + gy * gy;
      let gname = cv.ground;
      const wood = smooth(1 - cv.wooded - 0.08, 1 - cv.wooded + 0.08, 0.65 * vnoise(seed, tx, ty, 40, 5) + 0.35 * vnoise(seed, tx, ty, 11, 6));
      forest[k] = cv.wooded > 0 ? wood : 0;
      if (cv.under && wood > 0.5) gname = cv.under;
      if (b === Biome.Alpine) gname = hh > 3800 || vnoise(seed, tx, ty, 30, 7) > 0.72 ? 'snow' : slope > 0.3 ? 'scree' : 'rock';
      if (b === Biome.Tundra && vnoise(seed, tx, ty, 20, 8) > 0.8) gname = 'snow';
      if (b === Biome.Wetland && vnoise(seed, tx, ty, 9, 9) > 0.7) gname = 'water_shallow';
      if (b === Biome.Mangrove && vnoise(seed, tx, ty, 8, 9) > 0.62) gname = 'water_shallow';
      if (slope > 0.8 && b !== Biome.IceSheet) gname = 'rock';
      else if (slope > 0.45 && (b === Biome.Alpine || b === Biome.MontaneForest)) gname = 'scree';
      // Beaches and river banks.
      if (hh < 1.6 && gname !== 'water_shallow' && b !== Biome.Wetland && b !== Biome.Mangrove && shoreDist(x + PAD, y + PAD) <= 3) gname = b === Biome.IceSheet ? 'snow' : 'sand';
      else if (bank[kp] < 1.5 && half[kp] > 0) gname = COLD.has(b) ? 'gravel' : 'mud';
      else if (bank[kp] < 5 && half[kp] > 0 && !COLD.has(b) && gname === 'grass') gname = 'grass_lush';
      // Special ground (backlog R1): ribbons of molten lava through a fresh lava field, a thin crust
      // beside them; hot springs among the sinter; snow lying in patches on a glacier's ice.
      if (sp === SP.lava && gname === 'lava_rock') {
        const rid = Math.abs(vnoise(seed, tx, ty, 40, 64) - 0.5);
        // Bridges of cooled crust across the molten ribbons, so that no field is walled in by them.
        gname = rid < 0.012 && vnoise(seed, tx, ty, 25, 66) > 0.3 ? 'lava' : rid < 0.03 ? 'lava_crust' : 'lava_rock';
      } else if (sp === SP.geothermal && gname === 'sinter' && vnoise(seed, tx, ty, 14, 65) > 0.78) gname = 'hot_spring';
      else if (sp === SP.glacier && (gname === 'ice' || gname === 'rock' || gname === 'snow')) gname = slope > 0.8 ? 'rock' : vnoise(seed, tx, ty, 30, 63) > 0.55 ? 'snow' : 'ice';
      ground[k] = G(gname);
    }

    // ---- Roads and tracks.
    const mx0 = tx0 * TILE_M, mx1 = (tx0 + CHUNK) * TILE_M, my1 = -ty0 * TILE_M, my0 = -(ty0 + CHUNK) * TILE_M;
    const segs: Seg[] = [];
    const llA = this.frame.toLL([mx0 - 20, my0 - 20]), llB = this.frame.toLL([mx1 + 20, my1 + 20]);
    const roadIdx = this.roads();
    const seen = new Set<Seg>();
    for (let ky = Math.floor(llA[1] * 4); ky <= Math.floor(llB[1] * 4); ky++) for (let kx = Math.floor(llA[0] * 4); kx <= Math.floor(llB[0] * 4); kx++) {
      for (const s of roadIdx.get((kx + 1000) * 2000 + (ky + 1000)) ?? []) if (!seen.has(s)) {
        seen.add(s);
        segs.push(s);
      }
    }
    const blocks: [number, number][] = [];
    for (let by = Math.floor(llA[1] - 0.02); by <= Math.floor(llB[1] + 0.02); by++) for (let bx = Math.floor(llA[0] - 0.02); bx <= Math.floor(llB[0] + 0.02); bx++) blocks.push([bx, by]);
    for (const [bx, by] of blocks) {
      for (const f of this.towns.blockAt(bx, by).tracks) {
        const c = f.geometry.coordinates;
        for (let i = 0; i + 1 < c.length; i++) segs.push({ ax: c[i][0], ay: c[i][1], bx: c[i + 1][0], by: c[i + 1][1], hw: (ROAD_W[f.properties.cls] ?? 3.5) / 2, ground: f.properties.cls === 'track' ? 'track' : 'road' });
      }
    }
    const isWaterTile = (k: number) => GROUND_TILES[ground[k]].water !== undefined;
    /** Paints the tiles within `hw` of a segment; `fn` also gets the distance along it (m). */
    const paintSeg = (ax: number, ay: number, bx: number, by: number, hw: number, fn: (k: number, along: number) => void, minHw = 0.8) => {
      const r = Math.max(hw, minHw);
      const tA = Math.floor((Math.min(ax, bx) - r) / TILE_M) - tx0, tB = Math.floor((Math.max(ax, bx) + r) / TILE_M) - tx0;
      const sA = Math.floor(-(Math.max(ay, by) + r) / TILE_M) - ty0, sB = Math.floor(-(Math.min(ay, by) - r) / TILE_M) - ty0;
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      for (let y = Math.max(0, sA); y <= Math.min(CHUNK - 1, sB); y++) for (let x = Math.max(0, tA); x <= Math.min(CHUNK - 1, tB); x++) {
        const px = (tx0 + x + 0.5) * TILE_M, py = -(ty0 + y + 0.5) * TILE_M;
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
        const ex = ax + dx * t - px, ey = ay + dy * t - py;
        if (ex * ex + ey * ey <= r * r) fn(y * CHUNK + x, t * Math.sqrt(l2));
      }
    };
    for (const s of segs) {
      const a = this.frame.fromLL(s.ax, s.ay), b = this.frame.fromLL(s.bx, s.by);
      if (Math.max(a[0], b[0]) < mx0 - 10 || Math.min(a[0], b[0]) > mx1 + 10 || Math.max(a[1], b[1]) < my0 - 10 || Math.min(a[1], b[1]) > my1 + 10) continue;
      const gid = G(s.ground), bridge = G('bridge');
      paintSeg(a[0], a[1], b[0], b[1], s.hw, (k) => {
        if (isWaterTile(k)) {
          // Roads bridge water; tracks ford shallows and stop at deep water.
          if (s.ground === 'road' || GROUND_TILES[ground[k]].water === 'shallow') ground[k] = s.ground === 'road' ? bridge : ground[k];
          built[k] = 1;
          return;
        }
        ground[k] = gid;
        object[k] = 0;
        built[k] = 1;
      });
    }

    // ---- Town and village plans.
    const sitesHere = this.sitesNear(mx0, my0, mx1, my1, 40);
    sitesHere.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const brs: BuildingRaster[] = [];
    const nearSite: { x: number; y: number; r: number }[] = [];
    const inPoly = pointInPoly;
    const fillPoly = (xy: number[], fn: (k: number) => void) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < xy.length; i += 2) {
        x0 = Math.min(x0, xy[i]);
        x1 = Math.max(x1, xy[i]);
        y0 = Math.min(y0, xy[i + 1]);
        y1 = Math.max(y1, xy[i + 1]);
      }
      const tA = Math.max(0, Math.floor(x0 / TILE_M) - tx0), tB = Math.min(CHUNK - 1, Math.floor(x1 / TILE_M) - tx0);
      const sA = Math.max(0, Math.floor(-y1 / TILE_M) - ty0), sB = Math.min(CHUNK - 1, Math.floor(-y0 / TILE_M) - ty0);
      for (let y = sA; y <= sB; y++) for (let x = tA; x <= tB; x++) {
        if (inPoly(xy, (tx0 + x + 0.5) * TILE_M, -(ty0 + y + 0.5) * TILE_M)) fn(y * CHUNK + x);
      }
    };
    const line = (xy: number[], hw: number, fn: (k: number, along: number) => void, minHw?: number) => {
      let s0 = 0;
      for (let i = 0; i + 3 < xy.length; i += 2) {
        const base = s0;
        paintSeg(xy[i], xy[i + 1], xy[i + 2], xy[i + 3], hw, (k, a) => fn(k, base + a), minHw);
        const dx = xy[i + 2] - xy[i], dy = xy[i + 3] - xy[i + 1];
        s0 += Math.sqrt(dx * dx + dy * dy);
      }
    };
    // Every way through the plans and the country in this chunk (streets, roads, tracks, paths),
    // in local metres: walls get gates where they cross one, hedges and fences a gap.
    const ways: { ax: number; ay: number; bx: number; by: number; hw: number }[] = [];
    for (const s of segs) {
      const a = this.frame.fromLL(s.ax, s.ay), b = this.frame.fromLL(s.bx, s.by);
      ways.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1], hw: s.hw });
    }
    for (const st of sitesHere) {
      const lp = this.planOf(st);
      for (const idx of lp?.byChunk.get(ckey(cx, cy)) ?? []) {
        const it = lp!.items[idx];
        if (it.type !== 'LineString' || !WAY_HW[it.kind]) continue;
        const hw = it.kind === 'road' ? (ROAD_W[String(it.p.cls ?? '')] ?? 3.5) / 2 : WAY_HW[it.kind];
        for (let i = 0; i + 3 < it.xy.length; i += 2) ways.push({ ax: it.xy[i], ay: it.xy[i + 1], bx: it.xy[i + 2], by: it.xy[i + 3], hw });
      }
    }
    /** Where a line (a wall, a hedge) crosses a way: the points, with the width of the opening. */
    const crossings = (xy: number[]) => {
      const out: { x: number; y: number; r: number }[] = [];
      for (let i = 0; i + 3 < xy.length; i += 2) {
        for (const wv of ways) {
          const q = segCross(xy[i], xy[i + 1], xy[i + 2], xy[i + 3], wv.ax, wv.ay, wv.bx, wv.by);
          if (q) out.push({ x: q[0], y: q[1], r: wv.hw + 1.2 });
        }
      }
      return out;
    };
    const atCrossing = (cr: { x: number; y: number; r: number }[], k: number) => {
      const px = (tx0 + (k % CHUNK) + 0.5) * TILE_M, py = -(ty0 + Math.floor(k / CHUNK) + 0.5) * TILE_M;
      return cr.some((c) => (c.x - px) * (c.x - px) + (c.y - py) * (c.y - py) <= c.r * c.r);
    };
    /** Whether a tile lies on a way (within its half-width less `inset` metres). */
    const nearWay = (k: number, inset: number) => {
      const px = (tx0 + (k % CHUNK) + 0.5) * TILE_M, py = -(ty0 + Math.floor(k / CHUNK) + 0.5) * TILE_M;
      return ways.some((wv) => {
        const r = Math.max(0.6, wv.hw - inset);
        return segDist2(px, py, wv.ax, wv.ay, wv.bx, wv.by) < r * r;
      });
    };
    /** A hedge or fence with a gap every so often (a field gate), and where a way crosses it. */
    const gapped = (xy: number[], name: string, phase: number) => {
      const id = O(name), cr = crossings(xy);
      // A short run (one side of a field) gets its gap in the middle.
      let len = 0;
      for (let i = 0; i + 3 < xy.length; i += 2) len += Math.sqrt((xy[i + 2] - xy[i]) * (xy[i + 2] - xy[i]) + (xy[i + 3] - xy[i + 1]) * (xy[i + 3] - xy[i + 1]));
      const mid = len >= 8 && len < 2 * GAP_EVERY ? len / 2 : -1e9;
      line(xy, 0.4, (k, along) => {
        if (isWaterTile(k)) return;
        built[k] = 1;
        if (atCrossing(cr, k) || Math.abs(along - mid) < GAP_M / 2 || (len >= 2 * GAP_EVERY && (along + phase) % GAP_EVERY < GAP_M)) return;
        object[k] = id;
      }, 1.07);
    };
    const disc = (x: number, y: number, r: number, fn: (k: number) => void) => paintSeg(x, y, x, y, r, fn, 0.75);
    const setG = (name: string) => {
      const id = G(name);
      return (k: number) => {
        ground[k] = id;
        object[k] = 0;
        built[k] = 1;
      };
    };
    const setO = (name: string, clearGround = false) => {
      const id = O(name);
      return (k: number) => {
        if (clearGround && isWaterTile(k)) return;
        object[k] = id;
        built[k] = 1;
      };
    };
    const treeName = (k: number, tx: number, ty: number) => {
      const cv = covers[k];
      if (!cv || !cv.trees.length) return 'tree_broadleaf';
      return pick(cv.trees, rnd01(seed, tx, ty, 21));
    };

    for (const s of sitesHere) {
      const lp = this.planOf(s);
      const c = this.frame.fromLL(s.lon, s.lat);
      nearSite.push({ x: c[0], y: c[1], r: s.radiusM });
      if (!lp) continue;
      const list = lp.byChunk.get(ckey(cx, cy));
      if (!list) continue;
      const village = s.tier === 'village';
      const townName = s.name ?? '';
      const townArea = townName ? areaOf(townName) : 0;
      const mark = (fn: (k: number) => void) => (k: number) => {
        fn(k);
        if (townArea && !area[k]) area[k] = townArea;
      };
      for (const idx of list) {
        const it = lp.items[idx];
        const { kind, p, xy } = it;
        if (it.type === 'Polygon') {
          const surface = String(p.surface ?? '');
          switch (kind) {
            case 'building': {
              const br = this.buildingRaster(it.f, `${s.id}/${String(it.i).padStart(6, '0')}`, lp);
              if (br) brs.push(br);
              break;
            }
            case 'field': fillPoly(xy, mark(setG('field'))); break;
            case 'vineyard': fillPoly(xy, mark(setG('vineyard'))); break;
            case 'garden': fillPoly(xy, mark(setG('garden_bed'))); break;
            case 'yard': fillPoly(xy, mark(setG(surface === 'cobbles' ? 'cobbles' : surface === 'garden' ? 'garden_bed' : 'yard'))); break;
            case 'paving': fillPoly(xy, mark(setG(surface === 'dirt' ? 'yard' : 'cobbles'))); break;
            case 'plaza': case 'square': fillPoly(xy, mark(setG(village && kind === 'square' ? 'lawn' : 'flagstones'))); break;
            case 'green': fillPoly(xy, mark(setG('lawn'))); break;
            // An arena's floor (D4).
            case 'sand': fillPoly(xy, mark(setG('sand'))); break;
            case 'graveyard': fillPoly(xy, mark(setG('grave_ground'))); break;
            case 'pier': fillPoly(xy, mark(setG('planks'))); break;
            case 'bridge': fillPoly(xy, mark(setG('bridge'))); break;
            case 'mound': fillPoly(xy, mark(setG('mound'))); break;
            case 'spoil': fillPoly(xy, mark(setG('spoil'))); break;
            case 'ditch': fillPoly(xy, mark(setG('ditch'))); break;
            case 'canal': fillPoly(xy, mark(setG('water_shallow'))); break;
            case 'ruin': fillPoly(xy, mark((k) => {
              ground[k] = G('dirt');
              object[k] = rnd01(seed, tx0 + (k % CHUNK), ty0 + Math.floor(k / CHUNK), 31) < 0.35 ? O('rubble') : 0;
              built[k] = 1;
            }));
              line(xy, 0.4, setO('ruin_wall'), 1.07);
              break;
            case 'pyramid': fillPoly(xy, mark(setO('pyramid'))); break;
            case 'trunk': fillPoly(xy, mark(setO('great_trunk'))); break;
            case 'boat': fillPoly(xy, setO('boat')); break;
            case 'stall': fillPoly(xy, setO('stall')); break;
            case 'tent': fillPoly(xy, setO('tent')); break;
            case 'wagon': fillPoly(xy, setO('wagon')); break;
            case 'horse': fillPoly(xy, setO('horse')); break;
            case 'grave': fillPoly(xy, setO('grave')); break;
            default: break; // canopy, platform, walkway, underhall: above or below the ground
          }
        } else if (it.type === 'LineString') {
          switch (kind) {
            case 'street': line(xy, 3, mark(setG('cobbles'))); break;
            case 'road': line(xy, (ROAD_W[String(p.cls ?? '')] ?? 3.5) / 2, mark(setG(village ? 'road' : p.cls === 'track' ? 'track' : 'road'))); break;
            case 'trodden': line(xy, 0.8, mark(setG('path'))); break;
            case 'wall': {
              const w = Number(p.w ?? 2);
              const wallId = O(village && w < 2 ? 'palisade' : 'town_wall'), gate = O('gate_open');
              const onWay = new Set([G('road'), G('cobbles'), G('track'), G('path'), G('bridge')]);
              // Where a street, road or path runs through the wall, a gate (open by day).
              const cr = crossings(xy);
              line(xy, w / 2, (k) => {
                if (isWaterTile(k)) return;
                object[k] = onWay.has(ground[k]) || atCrossing(cr, k) || nearWay(k, 0.5) ? gate : wallId;
                built[k] = 1;
              }, 1.07);
              break;
            }
            // An arena's stands (D4): a ring of stone.
            case 'stands': line(xy, Number(p.w ?? 4) / 2, mark(setO('wall_stone')), 1.07); break;
            case 'hedge': gapped(xy, 'hedge', (it.i * 7.3) % GAP_EVERY); break;
            case 'picket': gapped(xy, 'fence', (it.i * 5.1) % GAP_EVERY); break;
            case 'furrow': line(xy, 0.3, setO('crops', true), 0.5); break;
            case 'vinerow': line(xy, 0.3, setO('vines', true), 0.5); break;
            case 'ditch': line(xy, 1, setG('ditch')); break;
            case 'canal': line(xy, 2, setG('water_shallow')); break;
            default: break; // contours and sails
          }
        } else {
          const x = xy[0], y = xy[1], r = Number(p.r ?? 0);
          switch (kind) {
            case 'tree': disc(x, y, 0, (k) => {
              object[k] = O(treeName(k, tx0 + (k % CHUNK), ty0 + Math.floor(k / CHUNK)));
              built[k] = 1;
            }); break;
            case 'well': disc(x, y, 0, setO('well')); break;
            case 'notice_board': {
              // On the one tile the point falls in (a disc of nought can fall between tile centres).
              const bx = Math.floor(x / TILE_M) - tx0, by = Math.floor(-y / TILE_M) - ty0;
              if (bx >= 0 && by >= 0 && bx < CHUNK && by < CHUNK) setO('notice_board')(by * CHUNK + bx);
              break;
            }
            case 'fountain': disc(x, y, Math.min(r, 4), setO('fountain')); break;
            case 'tower': {
              // Towers stand either side of a gate: they do not close the way through it.
              const id = O('tower'), onWay = new Set([G('road'), G('cobbles'), G('track'), G('path')]);
              disc(x, y, Math.min(r, 6), (k) => {
                if (isWaterTile(k) || onWay.has(ground[k]) || nearWay(k, 0.3)) return;
                object[k] = id;
                built[k] = 1;
              });
              break;
            }
            case 'menhir': disc(x, y, 0, setO('menhir')); break;
            case 'totem': disc(x, y, 0, setO('totem')); break;
            case 'fire': disc(x, y, 0, setO('campfire')); break;
            case 'logs': disc(x, y, 0, setO('woodpile')); break;
            case 'millwheel': disc(x, y, 0, setO('millwheel')); break;
            case 'crate': disc(x, y, 0, setO('crate')); break;
            case 'mine': disc(x, y, 0, setO('mine_entrance')); break;
            case 'dentry': {
              const tx = Math.floor(x / TILE_M), ty = Math.floor(-y / TILE_M);
              if (tx >= tx0 && ty >= ty0 && tx < tx0 + CHUNK && ty < ty0 + CHUNK) {
                // The way down itself is laid with the place below (local/under.ts).
                sites.push({ tx, ty, kind: String(p.dkind ?? 'dungeon'), name: String(p.name ?? ''), id: String(p.did ?? '') });
              }
              break;
            }
            default: break; // labels
          }
        }
      }
    }

    // ---- Buildings: interiors first, then walls (an older building keeps its rooms where two
    // meet), then doors and windows.
    brs.sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0));
    const owner = new Int32Array(N).fill(-1);
    const each = (br: BuildingRaster, fn: (k: number, bk: number) => void) => {
      const xA = Math.max(0, br.x0 - tx0), xB = Math.min(CHUNK, br.x0 + br.w - tx0);
      const yA = Math.max(0, br.y0 - ty0), yB = Math.min(CHUNK, br.y0 + br.h - ty0);
      for (let y = yA; y < yB; y++) for (let x = xA; x < xB; x++) fn(y * CHUNK + x, (y + ty0 - br.y0) * br.w + (x + tx0 - br.x0));
    };
    brs.forEach((br, bi) => each(br, (k, bk) => {
      if (br.kind[bk] !== B_FLOOR) return;
      ground[k] = br.floor;
      object[k] = br.obj[bk];
      area[k] = areaOf(br.room[bk] >= 0 ? br.areas[br.room[bk]] : br.areas[br.areas.length - 1]);
      built[k] = 1;
      owner[k] = bi;
    }));
    brs.forEach((br, bi) => each(br, (k, bk) => {
      const t = br.kind[bk];
      if (t === B_OUT || t === B_FLOOR) return;
      // An outer wall does not cut into an older neighbour's rooms; walls between rooms always stand.
      const inner = br.room[bk] >= 0 || owner[k] === bi;
      if (!inner && owner[k] >= 0 && owner[k] < bi) return;
      if (owner[k] < 0) area[k] = areaOf(br.areas[br.areas.length - 1]);
      ground[k] = br.floor;
      object[k] = br.wall;
      built[k] = 1;
    }));
    brs.forEach((br, bi) => each(br, (k, bk) => {
      const t = br.kind[bk];
      if (t === B_OUT || t === B_FLOOR || t === B_WALL) return;
      if (br.room[bk] < 0 && owner[k] >= 0 && owner[k] < bi) return;
      if (t === B_DOOR) object[k] = O('door');
      else if (t === B_WINDOW) object[k] = O('window');
      else if (t === B_DOORWAY) object[k] = 0;
      else return;
      ground[k] = br.floor;
    }));

    // ---- Caves, crypts and ruins in the wild.
    for (const [bx, by] of blocks) {
      const blk = this.towns.blockAt(bx, by);
      const marks: { lon: number; lat: number; kind: string; name: string; id: string; obj: string }[] = [];
      for (const l of blk.lairs) if (l.kind === 'cave' || l.kind === 'deep') marks.push({ lon: l.lon, lat: l.lat, kind: l.kind, name: l.en ?? l.name, id: l.id, obj: 'cave_mouth' });
      for (const dg of blk.dungeons) if (!dg.town && dg.kind !== 'prison' && dg.kind !== 'hold' && dg.kind !== 'delve') marks.push({ lon: dg.lon, lat: dg.lat, kind: dg.kind, name: dg.en ?? dg.name, id: dg.id, obj: dg.kind === 'mine' ? 'mine_entrance' : 'dungeon_entrance' });
      for (const m of marks) {
        const [tx, ty] = this.tileAt(m.lon, m.lat);
        // A ring of rock round a cave, broken walls round a ruin's way down.
        const ring = m.obj === 'cave_mouth' ? O('boulder') : m.obj === 'dungeon_entrance' ? O('ruin_wall') : O('woodpile');
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const x = tx + dx - tx0, y = ty + dy - ty0;
          if (x < 0 || y < 0 || x >= CHUNK || y >= CHUNK) continue;
          const k = y * CHUNK + x;
          if (isWaterTile(k)) continue;
          const r = Math.max(Math.abs(dx), Math.abs(dy));
          object[k] = r === 0 ? O(m.obj) : r === 2 && rnd01(seed, tx + dx, ty + dy, 41) < 0.45 ? ring : 0;
          built[k] = 1;
          if (r === 0) area[k] = areaOf(m.name);
        }
        if (tx >= tx0 && ty >= ty0 && tx < tx0 + CHUNK && ty < ty0 + CHUNK) sites.push({ tx, ty, kind: m.kind, name: m.name, id: m.id });
      }
    }

    // ---- Local relief: scarps, outcrops and banks over the smooth terrain (local-map version 3).
    // The land rises in terraces with steep risers: in gentle country low banks that can be
    // walked, in rugged country (mountains, mesas) rock faces a level or more high. It comes in
    // patches, more where the land is steep, fades out round settlements and near water, and roads
    // keep an even grade through it (cutting into the risers). Everything here is worked out from
    // the tile's position, so neighbouring chunks meet.
    const waterNear = (x: number, y: number) => {
      for (let r = 1; r <= PAD; r++) {
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (water[(y + dy) * P + x + dx]) return r;
        }
      }
      return PAD + 1;
    };
    for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
      const k = y * CHUNK + x;
      if (isWaterTile(k)) continue;
      const tx = tx0 + x, ty = ty0 + y, kp = (y + PAD) * P + x + PAD;
      const ll = this.tileLL(tx, ty);
      // Canyons and cliffs (backlog R1): rock faces all along them, the relief three times as tall.
      const cw = specialW(ll[0], ll[1], SP.canyon), kw = specialW(ll[0], ll[1], SP.cliff), sw = Math.max(cw, kw);
      const rug = Math.max(ruggedAt(ll[0], ll[1]), sw);
      if (!rug) continue;
      const patch = Math.max(smooth(0.42, 0.62, vnoise(seed, tx, ty, 180, 51)), sw);
      if (!patch) continue;
      const px = (tx + 0.5) * TILE_M, py = -(ty + 0.5) * TILE_M;
      let town = 1;
      for (const st of nearSite) {
        const d = Math.sqrt((px - st.x) * (px - st.x) + (py - st.y) * (py - st.y));
        town = Math.min(town, smooth(st.r * 1.1, st.r * 1.1 + 60, d));
      }
      if (!town) continue;
      const gx = (hP[kp + 1] - hP[kp - 1]) / (2 * TILE_M), gy = (hP[kp + P] - hP[kp - P]) / (2 * TILE_M);
      const steep = 0.55 + 0.45 * smooth(0.0004, 0.012, gx * gx + gy * gy);
      const wet = Math.min(0.35 + 0.65 * smooth(1, PAD + 1, waterNear(x + PAD, y + PAD)), half[kp] > 0 ? 0.35 + 0.65 * smooth(2, 20, bank[kp]) : 1);
      const amp = rug * patch * steep * town * wet;
      if (amp < 0.01) continue;
      // The terraced field: flat treads 6 m apart and risers between them, broad and gentle where
      // the country is mild, narrowing to rock faces where it is rugged. Everything changes
      // smoothly with the ruggedness, so there is no step where it changes.
      const sharp = smooth(0.25, 0.55, amp);
      const stepH = 6, w = 0.5 - 0.46 * sharp;
      const cliffs = sharp > 0.85;
      const height = 26 * amp * (1 + 2 * sw) * (0.6 * vnoise(seed, tx, ty, 48, 52) + 0.4 * vnoise(seed, tx, ty, 17, 53));
      const t = height / stepH, f = t - Math.floor(t);
      const road = built[k] && /^(road|track|path)$/.test(GROUND_TILES[ground[k]].name);
      const relief = road ? height : (Math.floor(t) + smooth(0.5 - w, 0.5 + w, f)) * stepH;
      elev[k] = Math.round(hP[kp] + relief);
      // A rock face, bare (no trees or plants grow on it).
      if (cliffs && !built[k] && Math.abs(f - 0.5) < w) ground[k] = G(cw > 0.3 ? 'sandstone' : biomes[k] === Biome.Alpine || biomes[k] === Biome.MontaneForest || kw > 0.3 ? 'rock' : 'scree');
    }
    // Every building stands on one level floor: the ground's height at its middle.
    for (const br of brs) {
      each(br, (k, bk) => {
        if (br.kind[bk] !== B_OUT) elev[k] = br.floorM;
      });
    }

    // ---- Caves, dungeons and delves (local/under.ts): their ways in and a tower's ground floor on
    // the surface; their levels below (and a tower's above) are laid with the floors further on.
    const unders = this.undersNear(tx0, ty0, blocks, mx0, my0, mx1, my1);
    for (const u of unders) for (const e of u.surface) {
      const x = e.x - tx0, y = e.y - ty0;
      if (x < 0 || y < 0 || x >= CHUNK || y >= CHUNK) continue;
      const k = y * CHUNK + x;
      if (e.ground !== undefined) ground[k] = e.ground;
      if (e.object !== undefined) object[k] = e.object;
      if (e.elevM !== undefined) elev[k] = e.elevM;
      if (e.area) area[k] = areaOf(e.area);
      built[k] = 1;
    }

    // ---- Wild plants on unmade ground.
    for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
      const k = y * CHUNK + x;
      if (built[k] || object[k]) continue;
      const cv = covers[k];
      const gd = GROUND_TILES[ground[k]];
      if (!cv || gd.water) continue;
      const tx = tx0 + x, ty = ty0 + y;
      // A glacier's crevasses, in lines across it: open on bare ice, hidden under lying snow.
      if (spc[k] === SP.glacier) {
        if ((gd.name === 'ice' || gd.name === 'snow') && Math.abs(vnoise(seed, tx, ty, 24, 61) - 0.5) < 0.02 && vnoise(seed, tx, ty, 90, 62) > 0.4) object[k] = O(gd.name === 'snow' ? 'snow_bridge' : 'crevasse');
        continue;
      }
      const px = (tx + 0.5) * TILE_M, py = -(ty + 0.5) * TILE_M;
      // Cleared land round settlements.
      let near = 1;
      for (const s of nearSite) {
        const dx = px - s.x, dy = py - s.y, r = s.r * 1.15;
        if (dx * dx + dy * dy < r * r) near = 0.12;
      }
      const r1 = rnd01(seed, tx, ty, 11);
      // Dense woods a little thinner than the biome's table (local-map version 9): with bushes to push
      // through and room to slip between trees, there is always a way through.
      const pTree = (cv.open + (cv.dense * TREE_THINNING - cv.open) * forest[k]) * near;
      if (cv.trees.length && r1 < pTree && gd.name !== 'rock' && gd.name !== 'scree' && gd.name !== 'snow') {
        object[k] = O(pick(cv.trees, rnd01(seed, tx, ty, 12)));
        continue;
      }
      const r2 = rnd01(seed, tx, ty, 13);
      let acc = 0;
      const bankK = (y + PAD) * P + x + PAD;
      const small: [string, number][] = bank[bankK] < 4 && half[bankK] > 0 && !COLD.has(biomes[k]) ? [['reeds', 0.15], ...cv.small] : cv.small;
      for (const [nm, pr] of small) {
        acc += pr * (near < 1 ? 0.5 : 1);
        if (r2 < acc) {
          object[k] = O(nm);
          break;
        }
      }
    }

    // Doorsteps kept clear: nothing that blocks the way on the open ground just outside a door
    // (from every building near, so that a door at a chunk's edge is kept clear on both sides).
    const step = new Uint8Array(N);
    for (const br of brs) {
      for (let bk = 0; bk < br.kind.length; bk++) {
        if (br.kind[bk] !== B_DOOR && br.kind[bk] !== B_DOORWAY) continue;
        const bx = br.x0 + (bk % br.w) - tx0, by = br.y0 + Math.floor(bk / br.w) - ty0;
        for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
          const x = bx + dx, y = by + dy;
          if (x < 0 || y < 0 || x >= CHUNK || y >= CHUNK) continue;
          const k = y * CHUNK + x;
          if (built[k]) continue;
          step[k] = 1;
          if (object[k] && !OBJECT_TILES[object[k]].pass) object[k] = 0;
        }
      }
    }

    // Old trees of the broad kinds with room about them get trunks two tiles across (version 4).
    widenTrunks(object, CHUNK, tx0, ty0, O, (id) => OBJECT_TILES[id].name, (k) => !built[k] && !step[k] && !GROUND_TILES[ground[k]].water && GROUND_TILES[ground[k]].pass && (object[k] === 0 || OBJECT_TILES[object[k]].pass));

    // ---- A cursed land (backlog R2): the land laid as it was, kept, then blighted by its curse.
    let curse: ChunkCurse | undefined;
    if (raster.curses?.length && spc.some((v, k) => v === SP.cursed && !built[k])) {
      const [lonC, latC] = this.tileLL(tx0 + CHUNK / 2, ty0 + CHUNK / 2);
      let hi = 0, km = Infinity;
      raster.curses.forEach((h, i) => {
        const d = distKm(lonC, latC, h.lon, h.lat);
        if (d < km) {
          km = d;
          hi = i;
        }
      });
      const heart = raster.curses[hi], type = curseOfHeart(heart).id;
      const mask = new Uint8Array(N), natG = ground.slice(), natO = object.slice();
      const g = (n: string) => G(n), o = (n: string) => O(n);
      for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
        const k = y * CHUNK + x;
        if (spc[k] !== SP.cursed || built[k]) continue;
        const tx = tx0 + x, ty = ty0 + y;
        mask[k] = 1 + Math.floor(vnoise(seed, tx, ty, 64, 70) * 254.99);
        const gn = GROUND_TILES[ground[k]].name, on = OBJECT_TILES[object[k]].name;
        const r = rnd01(seed, tx, ty, 71);
        if (type === 'eternal-winter') {
          // The Long Winter: snow over all, the shallows frozen, the broadleaf trees dead, the pines
          // standing under their snow.
          if (gn === 'water_shallow' || gn === 'marsh' || gn === 'river' || gn === 'mud') ground[k] = g('ice');
          else if (!GROUND_TILES[ground[k]].water && gn !== 'rock' && gn !== 'scree') ground[k] = g('snow');
          if (LIVING_TREES.has(on) && on !== 'tree_conifer') object[k] = o(r < 0.15 ? 'gallows_tree' : 'tree_dead');
          else if (GREEN.has(on) || on === 'reeds') object[k] = 0;
          continue;
        }
        if (heart.desert) {
          // A cursed desert keeps its sand; old bones and fallen boundary stones lie about it.
          if (on === 'none' && GROUND_TILES[ground[k]].pass) object[k] = r < 0.002 ? o('bones') : type === 'wandering-roads' && r < 0.0035 ? o('menhir') : 0;
          continue;
        }
        if (gn === 'water_shallow' || gn === 'marsh') ground[k] = g(heart.mire || gn === 'water_shallow' ? (gn === 'marsh' && r < 0.5 ? 'mud' : 'black_water') : 'blighted');
        else if (GREEN_GROUND.has(gn)) ground[k] = g(vnoise(seed, tx, ty, 12, 72) > 0.3 ? 'blighted' : 'dirt');
        if (LIVING_TREES.has(on)) object[k] = o(r < 0.25 ? 'gallows_tree' : 'tree_dead');
        else if (GREEN.has(on)) object[k] = r < 0.5 ? o('dead_bush') : 0;
        else if (on === 'none' && GROUND_TILES[ground[k]].pass && !GROUND_TILES[ground[k]].water) {
          // The curse's own marks on the land: open graves and bones where the dead walk, standing
          // stones carved with what no one remembers carving where the whispering is.
          if (type === 'restless-dead') object[k] = r < 0.003 ? o('grave') : r < 0.006 ? o('bones') : 0;
          else if ((type === 'madness' && r < 0.0012) || (type === 'wandering-roads' && r < 0.002)) object[k] = o('menhir');
        }
      }
      curse = { heart: hi, type, region: heart.regionEn, heartName: heart.en, km: Math.round(km * 10) / 10, mask, ground: natG, object: natO };
    }

    // ---- The floors above and below the ground, level by level, as the ground floors were laid:
    // interiors first (an older building keeps its rooms where two meet), then walls, then
    // doors and windows.
    const byZ = new Map<number, ChunkLayer>();
    const layerAt = (z: number) => {
      let l = byZ.get(z);
      if (!l) byZ.set(z, (l = { z, ground: new Uint8Array(N), object: new Uint8Array(N), area: new Uint16Array(N) }));
      return l;
    };
    const lowner = new Map<number, Int32Array>();
    const ownerAt = (z: number) => {
      let o = lowner.get(z);
      if (!o) lowner.set(z, (o = new Int32Array(N).fill(-1)));
      return o;
    };
    // The cities of the deep (docs/design/underworld.md, U3): their plans laid on their caverns'
    // floors, at the deep's level; their buildings with the floors below.
    const allBrs = [...brs, ...this.layDeepTowns(cx, cy, layerAt, areaOf)];
    for (const pass of [0, 1, 2]) {
      allBrs.forEach((br, bi) => {
        const z0 = Math.floor(br.floorM / LEVEL_M);
        for (const f of br.floors) {
          const z = z0 + f.l;
          each(br, (k, bk) => {
            const t = f.kind[bk];
            if (t === B_OUT) return;
            const L = layerAt(z), own = ownerAt(z);
            if (pass === 0) {
              if (t !== B_FLOOR) return;
              L.ground[k] = f.floor;
              L.object[k] = f.obj[bk];
              L.area[k] = areaOf(f.room[bk] >= 0 ? f.areas[f.room[bk]] : f.areas[f.areas.length - 1]);
              own[k] = bi;
            } else if (pass === 1) {
              if (t === B_FLOOR) return;
              if (f.room[bk] < 0 && own[k] >= 0 && own[k] < bi) return;
              if (own[k] < 0) L.area[k] = areaOf(f.areas[f.areas.length - 1]);
              L.ground[k] = f.floor;
              L.object[k] = br.wall;
            } else {
              if (t === B_FLOOR || t === B_WALL) return;
              if (f.room[bk] < 0 && own[k] >= 0 && own[k] < bi) return;
              if (t === B_DOOR) L.object[k] = O('door');
              else if (t === B_WINDOW) L.object[k] = O('window');
              else if (t === B_DOORWAY) L.object[k] = 0;
              L.ground[k] = f.floor;
            }
          });
        }
      });
    }
    // The levels of caves, dungeons and delves, where no building's floor is: a place's open floor
    // breaks through another's wall (a delve's tunnels into its districts), never the reverse.
    const wallIds = new Set(['wall_stone', 'wall_brick', 'rock_wall', 'ruin_wall', 'wall_torch'].map((n) => O(n)));
    const dug = new Map<number, Uint8Array>();
    for (const u of unders) for (const pl of u.levels) {
      const xA = Math.max(0, pl.x0 - tx0), xB = Math.min(CHUNK, pl.x0 + pl.w - tx0);
      const yA = Math.max(0, pl.y0 - ty0), yB = Math.min(CHUNK, pl.y0 + pl.h - ty0);
      if (xA >= xB || yA >= yB) continue;
      for (let y = yA; y < yB; y++) for (let x = xA; x < xB; x++) {
        const q = (y + ty0 - pl.y0) * pl.w + (x + tx0 - pl.x0);
        if (!pl.ground[q]) continue;
        const k = y * CHUNK + x, L = layerAt(pl.z);
        let d = dug.get(pl.z);
        if (!d) dug.set(pl.z, (d = new Uint8Array(N)));
        if (L.ground[k] && !(d[k] && wallIds.has(L.object[k]) && !wallIds.has(pl.object[q]))) continue;
        L.ground[k] = pl.ground[q];
        L.object[k] = pl.object[q];
        L.area[k] = pl.area[q] >= 0 ? areaOf(pl.areas[pl.area[q]]) : 0;
        d[k] = 1;
      }
    }
    // Over a city of the deep (U11): open air above its streets and squares, three levels up, so
    // that from its upper floors and its towers the streets are seen below.
    const airG = G('air'), rockO = O('rock_wall');
    for (const s of this.deepTownsAt(cx, cy)) {
      const z = s.deep!.z, base = layerAt(z), inCave = deepCave(s), [sx, sy] = this.tileAt(s.lon, s.lat);
      for (let k = 0; k < N; k++) {
        if (!base.ground[k] || base.object[k] === rockO) continue;
        const x = tx0 + (k % CHUNK), y = ty0 + Math.floor(k / CHUNK);
        if (!inCave([(x - sx + 0.5) * TILE_M, -(y - sy + 0.5) * TILE_M])) continue;
        for (let lv = z + 1; lv <= z + 3; lv++) {
          const A = layerAt(lv);
          if (A.ground[k]) break;
          A.ground[k] = airG;
          A.area[k] = base.area[k];
        }
      }
    }
    // The wild ground about the caverns of the deep (U10), where nothing is laid yet, on its levels (U11).
    const dugAt = (z: number) => {
      let d = dug.get(z);
      if (!d) dug.set(z, (d = new Uint8Array(N)));
      return d;
    };
    for (const wc of this.wildCaves()) {
      if (!wildNear(wc, cx, cy)) continue;
      layWild(wc, cx, cy, layerAt, dugAt, areaOf(wc.title));
    }
    // The tunnels of the deep, end to end at their levels, opening into the caverns and stops they reach.
    const uw = this.world.raster.underworld;
    if (uw) layTunnels(uw, [...this.tunnelLineMap().values(), ...this.branchLines()], cx, cy, layerAt, (z) => dug.get(z), areaOf, wallIds);
    const layers = [...byZ.values()].sort((a, b) => a.z - b.z);

    const roofs = [...brs.map((br) => br.roof), ...unders.map((u) => u.roof)].filter((r): r is Roof => !!r && r.x0 < tx0 + CHUNK && r.y0 < ty0 + CHUNK && r.x0 + r.w > tx0 && r.y0 + r.h > ty0);
    return { cx, cy, ground, object, area, areas, elev, sites, roofs, layers, ...(curse ? { curse } : {}), ms: performance.now() - t0 };
  }

  /**
   * The buildings of the plans standing (in part) in a box of tiles, with the tiles of each floor a
   * person may stand on (docs/design/npcs.md, Placed residents): the floor tiles that are clear or
   * hold something one can stand on (a bed, a bench), never a stair. The ground floor's level is
   * null; the others' are absolute levels, as the chunks' layers. Each building comes with its
   * plan's other buildings (for its residents' neighbours, people/plan-residents.ts).
   */
  buildingsIn(tx0: number, ty0: number, tx1: number, ty1: number, deep = false): PlanBuilding[] {
    const mx0 = tx0 * TILE_M, mx1 = (tx1 + 1) * TILE_M, my0 = -(ty1 + 1) * TILE_M, my1 = -ty0 * TILE_M;
    const out: PlanBuilding[] = [];
    const seen = new Set<string>();
    // The land's buildings, or (`deep`) those of the cities of the deep (docs/design/underworld.md, U3).
    const deepTowns = new Map<string, Settlement>();
    if (deep) for (let cy = Math.floor(ty0 / CHUNK); cy <= Math.floor(ty1 / CHUNK); cy++) for (let cx = Math.floor(tx0 / CHUNK); cx <= Math.floor(tx1 / CHUNK); cx++) for (const d of this.deepTownsAt(cx, cy)) deepTowns.set(d.id, d);
    const sites = (deep ? [...deepTowns.values()] : this.sitesNear(mx0, my0, mx1, my1, 40)).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const s of sites) {
      const lp = this.planOf(s);
      if (!lp) continue;
      // The ground floor's level: the land's (null), or a city of the deep's.
      const g0 = s.deep ? s.deep.z : null;
      let plan: PlanFeature[] | null = null;
      for (let cy = Math.floor(ty0 / CHUNK); cy <= Math.floor(ty1 / CHUNK); cy++) for (let cx = Math.floor(tx0 / CHUNK); cx <= Math.floor(tx1 / CHUNK); cx++) {
        for (const idx of lp.byChunk.get(ckey(cx, cy)) ?? []) {
          const it = lp.items[idx];
          if (it.kind !== 'building' || it.type !== 'Polygon' || it.p.tree === 'top') continue;
          const bid = String(it.p.bid);
          if (seen.has(bid)) continue;
          const br = this.buildingRaster(it.f, `${s.id}/${String(it.i).padStart(6, '0')}`, lp);
          if (!br || br.x0 > tx1 || br.y0 > ty1 || br.x0 + br.w <= tx0 || br.y0 + br.h <= ty0) continue;
          seen.add(bid);
          plan ??= lp.items.filter((x) => x.kind === 'building' && x.type === 'Polygon').map((x) => x.f);
          const spots: BuildingSpot[] = [];
          const doors: [number, number][] = [];
          const add = (kind: Uint8Array, obj: Uint8Array, room: Int16Array, areas: string[], z: number | null) => {
            for (let k = 0; k < br.w * br.h; k++) {
              const x = br.x0 + (k % br.w), y = br.y0 + Math.floor(k / br.w);
              if (z === g0 && (kind[k] === B_DOOR || kind[k] === B_DOORWAY)) doors.push([x, y]);
              if (kind[k] !== B_FLOOR) continue;
              const o = OBJECT_TILES[obj[k]];
              if (obj[k] && (!o.pass || o.name.startsWith('stairs') || o.name.startsWith('ladder'))) continue;
              const a = room[k] >= 0 ? areas[room[k]] : '';
              spots.push({ x, y, z, obj: obj[k] ? o.name : '', room: a.includes(': ') ? a.slice(a.indexOf(': ') + 2) : '' });
            }
          };
          add(br.kind, br.obj, br.room, br.areas, g0);
          const z0 = g0 ?? Math.floor(br.floorM / LEVEL_M);
          for (const f of br.floors) add(f.kind, f.obj, f.room, f.areas, z0 + f.l);
          out.push({ bid, site: s, f: it.f, plan, spots, doors, x0: br.x0, y0: br.y0, w: br.w, h: br.h, ground: g0 });
        }
      }
    }
    return out;
  }

  /**
   * Where a game starts: the open tile on a street or square nearest the settlement's centre
   * (the frame's origin), searched chunk by chunk outwards.
   */
  startTile(): [number, number] {
    const good = new Set(['cobbles', 'flagstones', 'road', 'track', 'path', 'lawn', 'yard', 'grass', 'dirt']);
    let best: [number, number] | null = null, bestD = Infinity;
    for (let r = 0; r <= 3 && !best; r++) {
      for (let cy = -1 - r; cy <= r; cy++) for (let cx = -1 - r; cx <= r; cx++) {
        if (Math.max(Math.abs(cx + 0.5), Math.abs(cy + 0.5)) !== r + 0.5) continue;
        const c = this.chunk(cx, cy);
        for (let k = 0; k < CHUNK * CHUNK; k++) {
          if (c.object[k] || !good.has(GROUND_TILES[c.ground[k]].name)) continue;
          const tx = cx * CHUNK + (k % CHUNK), ty = cy * CHUNK + Math.floor(k / CHUNK);
          const d = tx * tx + ty * ty + (GROUND_TILES[c.ground[k]].name === 'grass' ? 4e4 : 0);
          if (d < bestD) {
            bestD = d;
            best = [tx, ty];
          }
        }
      }
    }
    return best ?? [0, 0];
  }
}

function pointInPoly(xy: number[], px: number, py: number): boolean {
  let c = false;
  const m = xy.length / 2;
  for (let i = 0, j = m - 1; i < m; j = i++) {
    const xi = xy[2 * i], yi = xy[2 * i + 1], xj = xy[2 * j], yj = xy[2 * j + 1];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

const squaredCache = new WeakMap<LocalItem, { xy: number[]; unturn: (x: number, y: number) => [number, number] }>();

/**
 * A building's footprint turned about its centre so that its longest wall runs along the tile
 * grid: on 1.5 m tiles a slanting wall is a staircase that is hard to walk along and to find the
 * doors in. The floor plan turns with it (`unturn` maps a point back to the plan).
 */
function squared(it: LocalItem): { xy: number[]; unturn: (x: number, y: number) => [number, number] } {
  const hit = squaredCache.get(it);
  if (hit) return hit;
  const xy = it.xy;
  // The ring repeats its first point at the end.
  const m = xy.length / 2 - (xy[0] === xy[xy.length - 2] && xy[1] === xy[xy.length - 1] ? 1 : 0);
  let cx = 0, cy = 0;
  for (let i = 0; i < m; i++) {
    cx += xy[2 * i] / m;
    cy += xy[2 * i + 1] / m;
  }
  let ux = 1, uy = 0, best = 0;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    const dx = xy[2 * j] - xy[2 * i], dy = xy[2 * j + 1] - xy[2 * i + 1], l2 = dx * dx + dy * dy;
    if (l2 > best) {
      best = l2;
      const l = Math.sqrt(l2);
      ux = dx / l;
      uy = dy / l;
    }
  }
  // The turn (c, s) that takes the wall's direction to the nearest axis.
  let c = 1, s = 0, bd = -2;
  for (const [ax, ay] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const dot = ux * ax + uy * ay;
    if (dot > bd) {
      bd = dot;
      c = dot;
      s = ux * ay - uy * ax;
    }
  }
  const out: number[] = [];
  for (let i = 0; i < xy.length; i += 2) {
    const dx = xy[i] - cx, dy = xy[i + 1] - cy;
    out.push(cx + c * dx - s * dy, cy + s * dx + c * dy);
  }
  const r = { xy: out, unturn: (x: number, y: number): [number, number] => [cx + c * (x - cx) + s * (y - cy), cy - s * (x - cx) + c * (y - cy)] };
  squaredCache.set(it, r);
  return r;
}

/** Where segments ab and cd cross, if they do. */
function segCross(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): [number, number] | null {
  const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy;
  const den = rx * sy - ry * sx;
  if (den === 0) return null;
  const t = ((cx - ax) * sy - (cy - ay) * sx) / den, u = ((cx - ax) * ry - (cy - ay) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [ax + rx * t, ay + ry * t] : null;
}

function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  const ex = ax + dx * t - px, ey = ay + dy * t - py;
  return ex * ex + ey * ey;
}

function pick(list: [string, number][], r: number): string {
  let tot = 0;
  for (const [, w] of list) tot += w;
  let acc = 0;
  for (const [nm, w] of list) {
    acc += w / tot;
    if (r < acc) return nm;
  }
  return list[list.length - 1][0];
}

/** A short hash of a chunk's tiles (for the determinism check across engines). */
export function chunkHash(c: Chunk): string {
  let h = 0x811c9dc5;
  const mix = (b: number) => {
    h ^= b & 0xff;
    h = Math.imul(h, 16777619);
  };
  for (const a of [c.ground, c.object]) for (let i = 0; i < a.length; i++) mix(a[i]);
  for (let i = 0; i < c.area.length; i++) {
    mix(c.area[i]);
    mix(c.area[i] >> 8);
  }
  for (let i = 0; i < c.elev.length; i++) {
    mix(c.elev[i]);
    mix(c.elev[i] >> 8);
  }
  for (const l of c.layers) {
    mix(l.z);
    for (const a of [l.ground, l.object]) for (let i = 0; i < a.length; i++) mix(a[i]);
    for (let i = 0; i < l.area.length; i++) mix(l.area[i]);
  }
  const s = c.areas.join('|') + JSON.stringify(c.sites);
  for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i));
  return (h >>> 0).toString(16).padStart(8, '0');
}
