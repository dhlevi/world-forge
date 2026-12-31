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
import { pocketHouses } from './pockets';
import { Crossings, FERRY_HALF_M } from './crossings';
import { WayNet, type SignPost } from './way-net';
import type { Settlement, RoadFeature } from '../gen/settlements';
import { Biome } from '../gen/biomes';
import { SP, type CurseHeart } from '../gen/special';
import { distKm, smoothstep } from '../gen/grid';
import { curseOfHeart } from '../nature/curses';
import { floraOf, type PlantKind, type RegionPlant } from '../nature/flora';
import { regionAt } from '../nature/habitat';
import { hash32, hashString } from '../gen/rng';
import { G, O, OBJECT_TILES, GROUND_TILES } from './tiles';
import { DMath } from '../dmath';
import { widenTrunks } from './trees';
import { type Roof } from './roofs';

import { type WildCave } from './deep-wild';
import { type TunnelLine } from './tunnels';
import { type UnderPlan } from './under';
import { rasterise } from './chunk-raster';
import { UnderWorld } from './chunk-under';
import { APRON, APRON_M, STEAD_R, Steads, type SteadWalls } from './steads';
import { layFloors } from './chunk-floors';
import { gatesIn, layGates, wallRings } from './town-gates';
import { B_DOOR, B_DOORWAY, B_FLOOR, B_OUT, B_WALL, B_WINDOW, CHUNK, ckey, FORD_HALF_M, GAP_EVERY, GAP_M, LEVEL_M, pick, pointInPoly, ROAD_W, segCross, segDist2, squared, TILE_M, TRACK_DEG, TREE_THINNING, WAY_HW, type LocalItem, type LocalPlan, type Seg, type BuildingRaster } from './chunk-shared';
export { CHUNK, LEVEL_M, TILE_M };

/**
 * The local map's own version: raised whenever the same world would give different tiles (a game
 * saves its changes over the baseline of one version).
 */
export const LOCAL_MAP_VERSION = 38;
/** A wayside shrine by a road, about one in so many metres of road (docs/design/religion.md, R3). */
export const SHRINE_EVERY_M = 6000;

/** Whether a road's segment (its length in m) has a wayside shrine by it, and on which side (1 or -1); 0 if none. The same from every chunk. */
export function waysideShrine(seed: number, sg: { ax: number; ay: number; bx: number; by: number }, len: number): number {
  if (len < 1) return 0;
  const h = hash32(hashString(`${seed}#shrine#${Math.round(sg.ax * 1e5)},${Math.round(sg.ay * 1e5)},${Math.round(sg.bx * 1e5)},${Math.round(sg.by * 1e5)}`));
  if ((h % 10000) / 10000 >= Math.min(0.9, len / SHRINE_EVERY_M)) return 0;
  return h & 1 ? 1 : -1;
}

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
  /** The herb patches on its land (apps/game docs/design/fieldcraft.md, Stage 7): left out where there are none. */
  plants?: ChunkPlant[];
  /** The outcrops of minerals on its bare rock and salt (apps/game docs/design/alchemy.md, Stage A4c): left out where there are none. */
  minerals?: ChunkMineral[];
  /** The fingerposts at its forks and the edges of its settlements, and what they say (local/way-net.ts): left out where there are none. */
  posts?: SignPost[];
  /** Milliseconds it took. */
  ms: number;
}

/**
 * A patch of one plant of the region's field guide (nature/flora.ts) growing on a tile: where (its
 * index in the chunk), which plant, of what kind, and how it is found in the region. The tile itself
 * is left as it was: the game shows a patch once it is noticed.
 */
export interface ChunkPlant {
  k: number;
  name: string;
  kind: PlantKind;
  found: RegionPlant['found'];
}

/**
 * An outcrop of a mineral breaking through bare rock, scree, lava rock or salt crust: where (its
 * index in the chunk), and which mineral (an ingredient id of alchemy, "min:sulphur"). The tile is
 * left as it was: the game shows an outcrop once it is noticed.
 */
export interface ChunkMineral {
  k: number;
  id: string;
}

/** The share of bare rock, scree, lava rock and salt crust with an outcrop on it. */
export const OUTCROP_P = 1 / 200;
/** Which mineral an outcrop is, by the ground it breaks through (weights). */
const OUTCROP_OF: Record<string, [string, number][]> = {
  rock: [['min:chalk', 3], ['min:alum', 2], ['min:iron_filings', 1.5], ['min:saltpetre', 1], ['min:sulphur', 1], ['min:verdigris', 0.7], ['min:amber', 0.2]],
  scree: [['min:chalk', 3], ['min:alum', 2], ['min:iron_filings', 1.5], ['min:saltpetre', 1], ['min:sulphur', 1], ['min:verdigris', 0.7], ['min:amber', 0.2]],
  lava_rock: [['min:sulphur', 4], ['min:alum', 1], ['min:cinnabar', 0.3]],
  salt: [['min:salt', 1]],
};

/** The share of open, unmade tiles with a herb patch (fewer near settlements, where the land is worked). */
export const PATCH_P = 0.0025;
/** How often each plant is chosen for a patch, by how it is found in the region. */
const PATCH_FOUND_W: Record<RegionPlant['found'], number> = { everywhere: 6, common: 4, 'in places': 1.5, rare: 0.4 };
/** Grounds of the woods' floor (fungi and shade plants). */
const SHADE_GROUND = new Set(['forest_floor', 'needle_floor', 'moss', 'jungle_floor']);
/** What may already stand on a patch's tile: nothing, or low green growth it is among. */
const PATCH_ON = new Set(['bush', 'scrub', 'ferns', 'flowers', 'tall_grass', 'reeds', 'mushrooms']);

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
  /** The ways through it on every floor: doors, doorways, and the feet of its stairs and ladders. */
  ways: [number, number, number | null][];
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

/** A value of the world's cells (how rugged, how much of a special ground) at a point, blended over the four nearest, so that relief does not jump where they meet. */
function blended(raster: { W: number; H: number }, lon: number, lat: number, r: (c: number) => number): number {
  const { W, H } = raster;
  const fx = ((lon + 180) / 360) * W - 0.5, fy = Math.min(H - 1.001, Math.max(0, ((90 - lat) / 180) * H - 0.5));
  const i0 = Math.floor(fx), j0 = Math.floor(fy), ax = fx - i0, ay = fy - j0;
  const ia = ((i0 % W) + W) % W, ib = (ia + 1) % W, ja = j0 * W, jb = Math.min(H - 1, j0 + 1) * W;
  return (r(ja + ia) * (1 - ax) + r(ja + ib) * ax) * (1 - ay) + (r(jb + ia) * (1 - ax) + r(jb + ib) * ax) * ay;
}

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
const LIVING_TREES = new Set(['tree_broadleaf', 'tree_conifer', 'tree_palm', 'tree_jungle', 'tree_mangrove', 'tree_birch']);
/** Green growth, which a curse turns to dead thorns or nothing. */
const GREEN = new Set(['bush', 'ferns', 'flowers', 'tall_grass', 'vines', 'hedge']);
/** Green ground, which a curse greys. */
const GREEN_GROUND = new Set(['grass', 'grass_lush', 'grass_dry', 'forest_floor', 'needle_floor', 'moss', 'jungle_floor', 'tundra', 'lawn', 'dirt']);

/**
 * How rugged each biome's land is (0 to 1): how much local relief (scarps, outcrops, banks) it
 * may have where its country is rough. Above about a half, its steps are cliffs.
 */
/** Relief stronger than this may stand in rock faces (its risers too narrow to walk). */
const CRAGGY = 0.4;
const RUGGED: Record<number, number> = {
  [Biome.IceSheet]: 0.2, [Biome.Tundra]: 0.35, [Biome.BorealForest]: 0.35, [Biome.ColdDesert]: 0.55,
  [Biome.Grassland]: 0.2, [Biome.Shrubland]: 0.4, [Biome.TemperateForest]: 0.35, [Biome.TemperateRainforest]: 0.45,
  [Biome.HotDesert]: 0.5, [Biome.Savanna]: 0.3, [Biome.TropicalDryForest]: 0.35, [Biome.TropicalRainforest]: 0.35,
  [Biome.Alpine]: 1, [Biome.MontaneForest]: 0.8, [Biome.Wetland]: 0, [Biome.Mangrove]: 0, [Biome.Riparian]: 0.1, [Biome.SaltFlat]: 0,
};

/** Biomes cold enough for gravel rather than reeds along rivers. */
const COLD = new Set<number>([Biome.IceSheet, Biome.Tundra, Biome.Alpine, Biome.ColdDesert]);

/** The plans kept laid out: while they hold no more than so many items between them (a great city's is some thirty thousand), and always the last few; and the buildings' floors kept. */
const PLAN_ITEMS = 45_000, PLANS_LEAST = 2, BUILDINGS_KEPT = 5000;

/**
 * The world's roads by quarter-degree bin: which stretch of which road, two numbers to each (there are some eight hundred thousand),
 * and the stretches themselves made for a bin when it is asked for.
 */
class RoadBins {
  private readonly bins = new Map<number, number[]>();
  private readonly made = new Map<number, Seg[]>();

  constructor(private readonly roads: readonly RoadFeature[]) {
    roads.forEach((f, r) => {
      const c = f.geometry.coordinates;
      for (let i = 0; i + 1 < c.length; i++) {
        const k0x = Math.floor(Math.min(c[i][0], c[i + 1][0]) * 4), k1x = Math.floor(Math.max(c[i][0], c[i + 1][0]) * 4);
        const k0y = Math.floor(Math.min(c[i][1], c[i + 1][1]) * 4), k1y = Math.floor(Math.max(c[i][1], c[i + 1][1]) * 4);
        if (k1x - k0x > 8) continue; // wraps the date line
        for (let ky = k0y; ky <= k1y; ky++) for (let kx = k0x; kx <= k1x; kx++) {
          const key = (kx + 1000) * 2000 + (ky + 1000), l = this.bins.get(key);
          if (l) l.push(r, i);
          else this.bins.set(key, [r, i]);
        }
      }
    });
  }

  get(key: number): readonly Seg[] | undefined {
    const had = this.made.get(key);
    if (had) return had;
    const b = this.bins.get(key);
    if (!b) return undefined;
    const out: Seg[] = [];
    for (let k = 0; k < b.length; k += 2) {
      const f = this.roads[b[k]], c = f.geometry.coordinates, i = b[k + 1];
      out.push({ ax: c[i][0], ay: c[i][1], bx: c[i + 1][0], by: c[i + 1][1], hw: (ROAD_W[f.properties.cls] ?? 3.5) / 2, ground: f.properties.cls === 'track' ? 'track' : 'road', k: b[k] * 65536 + i });
    }
    if (this.made.size >= 200) this.made.clear();
    this.made.set(key, out);
    return out;
  }
}

export class LocalWorld {
  readonly frame: LocalFrame;
  readonly towns: TownManager;
  private seed: number;
  private plans = new Map<string, LocalPlan>();
  /** The items in the plans kept. */
  private held = 0;
  private buildings = new Map<string, BuildingRaster | null>();
  private roadIndex: RoadBins | null = null;
  /** The field guide of each region (half a degree; nature/flora.ts), for the herb patches. */
  private floras = new Map<string, RegionPlant[]>();

  constructor(readonly world: TownWorld, readonly start: Settlement, towns?: TownManager) {
    this.frame = new LocalFrame(start.lon, start.lat);
    this.towns = towns ?? new TownManager(world);
    this.seed = hashString(world.raster.seed + '#local');
  }

  private crossingsIdx: Crossings | null = null;

  /** River crossings off the roads (local/crossings.ts, water.md W3). */
  get crossings(): Crossings {
    if (this.crossingsIdx) return this.crossingsIdx;
    const sp = this.towns.sampler;
    this.crossingsIdx = new Crossings({
      rivers: sp.rivers,
      seed: hashString(this.world.raster.seed + '#crossings'),
      sitesInBlock: (bx, by) => this.blockSites(bx, by).filter((st) => !st.deep && !st.abandoned && st.kind !== 'abandoned'),
      roadNear: (lon, lat, m) => this.roadNear(lon, lat, m),
      isWater: (lon, lat) => sp.isWater(lon, lat),
    });
    return this.crossingsIdx;
  }

  /** The 1° blocks whose villages' tracks may reach a place: its own, and those near beside it (from play, 23 December 2026: a track stopped dead at the edge of its village's block). */
  trackBlocks(lon: number, lat: number, deg = TRACK_DEG): [number, number][] {
    const wide = Math.min(1, deg / Math.max(0.1, DMath.cos((lat * Math.PI) / 180))), out: [number, number][] = [];
    for (let by = Math.max(-90, Math.floor(lat - deg)); by <= Math.min(89, Math.floor(lat + deg)); by++) for (let bx = Math.floor(lon - wide); bx <= Math.floor(lon + wide); bx++) out.push([bx, by]);
    return out;
  }

  private net: WayNet | null = null;

  /** The roads and tracks as ways to follow, and what their fingerposts say (local/way-net.ts). */
  get ways(): WayNet {
    return (this.net ??= new WayNet(this));
  }

  /** Whether a road (not a track) passes within `m` metres of a point. */
  roadNear(lon: number, lat: number, m: number): boolean {
    const idx = this.roads(), mLon = 111320 * DMath.cos((lat * Math.PI) / 180), mLat = 110540;
    const r = Math.ceil((m / mLat) * 4) + 1;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      for (const sg of idx.get((Math.floor(lon * 4) + dx + 1000) * 2000 + (Math.floor(lat * 4) + dy + 1000)) ?? []) {
        if (sg.ground !== 'road') continue;
        if (segDist2(0, 0, (sg.ax - lon) * mLon, (sg.ay - lat) * mLat, (sg.bx - lon) * mLon, (sg.by - lat) * mLat) <= m * m) return true;
      }
    }
    return false;
  }

  /** The homesteads out in the wild (local/steads.ts). */
  readonly steads = new Steads(this);

  /** The wanderer's own homesteads, as a game is loaded: none of the wild's stand by them (chunks made before are made again). */
  steadsBegin(at: [number, number][]): void {
    this.steads.setAvoid(at);
    this.cache.clear();
  }

  /** A stream of chance of the local world's own, by name. */
  seedOf(name: string): number {
    return hashString(`${this.world.raster.seed}#local#${name}`);
  }

  /**
   * Whether the land at a tile may break into rock faces (the relief of `chunk`, at its most: as steep, and as far from water and
   * towns, as could be): for finding a way that surely has none, without making the chunks.
   */
  craggy(tx: number, ty: number, ll = this.tileLL(tx, ty)): boolean {
    const r = this.world.raster, sw = r.special ? blended(r, ll[0], ll[1], (c) => (r.special[c] === SP.canyon || r.special[c] === SP.cliff ? 1 : 0)) : 0;
    if (sw > 0.2) return true;
    const rug = Math.max(blended(r, ll[0], ll[1], (c) => RUGGED[r.biome[c]] ?? 0), sw);
    return rug * Math.max(smoothstep(0.42, 0.62, vnoise(this.seed, tx, ty, 180, 51)), sw) > CRAGGY;
  }

  /** What folk build of in a place, by its land and height (m), and a roll; null where nobody would settle (ice, sand, bog, cursed land). */
  steadWalls(lon: number, lat: number, h: number, roll: number): SteadWalls | null {
    const r = this.world.raster;
    if (curseAtLL(r, lon, lat)) return null;
    const i = ((Math.floor(((lon + 180) / 360) * r.W) % r.W) + r.W) % r.W, j = Math.min(r.H - 1, Math.max(0, Math.floor(((90 - lat) / 180) * r.H)));
    if (r.special[j * r.W + i]) return null;
    switch (r.biome[j * r.W + i]) {
      case Biome.BorealForest: case Biome.TemperateForest: case Biome.TemperateRainforest: case Biome.MontaneForest: case Biome.TropicalRainforest: return 'log';
      case Biome.Riparian: case Biome.TropicalDryForest: return roll < 0.5 ? 'log' : 'adobe';
      case Biome.Grassland: return h > 700 || roll < 0.45 ? 'stone' : 'log';
      case Biome.Shrubland: return roll < 0.5 ? 'stone' : 'adobe';
      case Biome.Savanna: case Biome.ColdDesert: return 'adobe';
      case Biome.Alpine: case Biome.Tundra: return 'stone';
      default: return null;
    }
  }

  /** Local metres (x east, y north) at a tile's centre. */
  tileCentre(tx: number, ty: number): [number, number] {
    return [(tx + 0.5) * TILE_M, -(ty + 0.5) * TILE_M];
  }

  /** Lon/lat of a tile's centre. */
  tileLL(tx: number, ty: number): number[] {
    return this.frame.toLL(this.tileCentre(tx, ty));
  }

  /** The field guide of the region about a place (its plants, kept by the half degree as a region is). */
  floraAt(lon: number, lat: number): RegionPlant[] {
    const key = `${Math.floor(lon * 2)},${Math.floor(lat * 2)}`;
    let f = this.floras.get(key);
    if (!f) {
      f = floraOf(this.world.raster.seed, regionAt(this.world.raster, lon, lat));
      this.floras.set(key, f);
    }
    return f;
  }

  /** The tile at a lon/lat. */
  tileAt(lon: number, lat: number): [number, number] {
    const p = this.frame.fromLL(lon, lat);
    return [Math.floor(p[0] / TILE_M), Math.floor(-p[1] / TILE_M)];
  }

  private sitesByBlock: Map<number, Settlement[]> | null = null;

  /** The settlements (towns and cities, and the villages of its block) in a 1° block. */
  blockSites(bx: number, by: number): Settlement[] {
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
  planOf(s: Settlement): LocalPlan | null {
    const had = this.plans.get(s.id);
    if (had) {
      // (The latest used last, so that the first is the one to let go.)
      this.plans.delete(s.id);
      this.plans.set(s.id, had);
      return had;
    }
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
    // The gates of its walls, and the walls themselves to close ground in, or let one through (local/town-gates.ts).
    const sp = this.towns.sampler, gates = gatesIn(items, s.tier === 'village', (x, y) => {
      const ll = this.frame.toLL([x, y]);
      return !s.deep && sp.isWater(ll[0], ll[1]);
    }), walls = wallRings(items, gates);
    const { drop, closed } = pocketHouses([...houses.map(({ it }) => {
      const sq = squared(it).xy, q: [number, number][] = [];
      for (let j = 0; j + 1 < sq.length; j += 2) q.push([sq[j] / TILE_M, -sq[j + 1] / TILE_M]);
      const p = it.p;
      return { q, free: !p.role && !p.use && !p.label && !p.great && !p.burrow };
    }), ...walls.rings.map((q) => ({ q, free: false }))], walls.open);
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
    const lp: LocalPlan = { site: s, items, byChunk, closed, gates };
    this.plans.set(s.id, lp);
    this.held += items.length;
    // Plans long unused are let go (they are laid the same again when wanted): a city's is tens of megabytes.
    for (const [id, p] of this.plans) {
      if (this.held <= PLAN_ITEMS || this.plans.size <= PLANS_LEAST) break;
      this.plans.delete(id);
      this.held -= p.items.length;
    }
    return lp;
  }

  /** A settlement's plan as the local map lays it: without the houses left out to open its yards (local/pockets.ts). */
  planFeatures(s: Settlement): PlanFeature[] {
    return this.planOf(s)?.items.map((it) => it.f) ?? this.towns.planOf(s);
  }

  /** World roads (major and minor) by 0.25° bucket, in lon/lat (converted per chunk). */
  private roads(): RoadBins {
    return (this.roadIndex ??= new RoadBins(this.world.roads.features));
  }

  /** A building's ground floor on the tile grid (cached). */
  buildingRaster(f: PlanFeature, order: string, lp: LocalPlan): BuildingRaster | null {
    const bid = String(f.properties.bid);
    const had = this.buildings.get(bid);
    if (had !== undefined) return had;
    const r = rasterise(this, f, order, lp);
    this.buildings.set(bid, r);
    if (this.buildings.size > BUILDINGS_KEPT) this.buildings.delete(this.buildings.keys().next().value!);
    return r;
  }

  // ---- Caves, dungeons and delves (local/chunk-under.ts) ----------------------------------------

  /** The places below the land, and the deep, as the local map lays them. */
  readonly under = new UnderWorld(this);

  /** The local world's placesBelow (local/chunk-under.ts). */
  placesBelow(tx: number, ty: number): UnderPlan[] {
    return this.under.placesBelow(tx, ty);
  }

  /** The local world's endlessSites (local/chunk-under.ts). */
  endlessSites(): { id: string; name: string; x: number; y: number; z0: number; lon: number; lat: number }[] {
    return this.under.endlessSites();
  }

  /** The local world's setEndless (local/chunk-under.ts). */
  setEndless(id: string, st: { visit: number; from: number; to: number }, x: number, y: number): [number, number][] {
    return this.under.setEndless(id, st, x, y);
  }

  /** The local world's tunnelLineMap (local/chunk-under.ts). */
  tunnelLineMap(): Map<number, TunnelLine> {
    return this.under.tunnelLineMap();
  }

  /** The local world's wildCaves (local/chunk-under.ts). */
  wildCaves(): WildCave[] {
    return this.under.wildCaves();
  }

  /** The local world's wildAt (local/chunk-under.ts). */
  wildAt(x: number, y: number, z: number | null): WildCave | null {
    return this.under.wildAt(x, y, z);
  }

  /** The local world's branchLines (local/chunk-under.ts). */
  branchLines(): TunnelLine[] {
    return this.under.branchLines();
  }

  /** The local world's deepWhere (local/chunk-under.ts). */
  deepWhere(x: number, y: number, z: number | null): { v: string } | { t: number; k: number } | null {
    return this.under.deepWhere(x, y, z);
  }

  /** The local world's deepTownsAt (local/chunk-under.ts). */
  deepTownsAt(cx: number, cy: number): Settlement[] {
    return this.under.deepTownsAt(cx, cy);
  }

  /** The local world's deepPlan (local/chunk-under.ts). */
  deepPlan(id: string): UnderPlan | null {
    return this.under.deepPlan(id);
  }

  /**
   * A way in that lies within a building of a plan (a prison's block, a delve's gate): the floor
   * tile of the building's ground floor nearest it, clear of furniture and doors. Null if it lies
   * in no building.
   */
  wayInAt(lp: LocalPlan, s: Settlement, px: number, py: number): [number, number] | null {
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

  cache = new Map<number, Chunk>();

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
    const specialW = (lon: number, lat: number, sp: number) => (raster.special ? blended(raster, lon, lat, (c) => (raster.special[c] === sp ? 1 : 0)) : 0);
    const ruggedAt = (lon: number, lat: number) => blended(raster, lon, lat, (c) => RUGGED[raster.biome[c]] ?? 0);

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
        // A deep channel only where the river is too deep to ford on the travel map (water.md, W3).
        ground[k] = G(bank[kp] < -2 && half[kp] > FORD_HALF_M ? 'river_deep' : 'river');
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
      const wood = smoothstep(1 - cv.wooded - 0.08, 1 - cv.wooded + 0.08, 0.65 * vnoise(seed, tx, ty, 40, 5) + 0.35 * vnoise(seed, tx, ty, 11, 6));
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
    const seen = new Set<number>();
    for (let ky = Math.floor(llA[1] * 4); ky <= Math.floor(llB[1] * 4); ky++) for (let kx = Math.floor(llA[0] * 4); kx <= Math.floor(llB[0] * 4); kx++) {
      for (const s of roadIdx.get((kx + 1000) * 2000 + (ky + 1000)) ?? []) if (!seen.has(s.k!)) {
        seen.add(s.k!);
        segs.push(s);
      }
    }
    const blocks: [number, number][] = [];
    for (let by = Math.floor(llA[1] - 0.02); by <= Math.floor(llB[1] + 0.02); by++) for (let bx = Math.floor(llA[0] - 0.02); bx <= Math.floor(llB[0] + 0.02); bx++) blocks.push([bx, by]);
    const lon0 = Math.min(llA[0], llB[0]), lon1 = Math.max(llA[0], llB[0]), lat0 = Math.min(llA[1], llB[1]), lat1 = Math.max(llA[1], llB[1]);
    for (const [bx, by] of this.trackBlocks((lon0 + lon1) / 2, (lat0 + lat1) / 2)) {
      for (const f of this.towns.blockAt(bx, by).tracks) {
        const c = f.geometry.coordinates;
        for (let i = 0; i + 1 < c.length; i++) if (Math.max(c[i][0], c[i + 1][0]) >= lon0 && Math.min(c[i][0], c[i + 1][0]) <= lon1 && Math.max(c[i][1], c[i + 1][1]) >= lat0 && Math.min(c[i][1], c[i + 1][1]) <= lat1) segs.push({ ax: c[i][0], ay: c[i][1], bx: c[i + 1][0], by: c[i + 1][1], hw: (ROAD_W[f.properties.cls] ?? 3.5) / 2, ground: f.properties.cls === 'track' ? 'track' : 'road' });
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

    // ---- Wayside shrines (docs/design/religion.md, R3): by a road now and then (a segment one in
    // so many by its length, about one every few km), on one side of it, the same from every chunk.
    for (const sg of segs) {
      if (sg.ground !== 'road') continue;
      const a = this.frame.fromLL(sg.ax, sg.ay), b = this.frame.fromLL(sg.bx, sg.by);
      const dx = b[0] - a[0], dy = b[1] - a[1], len = DMath.hypot2(dx, dy);
      const side = waysideShrine(this.seed, sg, len);
      if (!side) continue;
      const off = sg.hw + 2 * TILE_M;
      const mx = (a[0] + b[0]) / 2 + (side * -dy / len) * off, my = (a[1] + b[1]) / 2 + (side * dx / len) * off;
      const x = Math.floor(mx / TILE_M) - tx0, y = Math.floor(-my / TILE_M) - ty0;
      if (x < 0 || y < 0 || x >= CHUNK || y >= CHUNK) continue;
      const k = y * CHUNK + x;
      if (built[k] || GROUND_TILES[ground[k]].water !== undefined) continue;
      object[k] = O('wayside_shrine');
      built[k] = 1;
    }

    // ---- River crossings off the roads (local/crossings.ts; water.md, W3): footbridges, timber
    // bridges and ferries near settlements, and now and then a fallen tree in the remote wild.
    {
      const mid = this.frame.toLL([(mx0 + mx1) / 2, (my0 + my1) / 2]), cn = this.frame.toLL([mx0, my0]);
      // (Out of the local frame's middle its metres are not the world's: the chunk measured to its corner.)
      const reach = DMath.hypot2((cn[0] - mid[0]) * 111320 * DMath.cos((mid[1] * Math.PI) / 180), (cn[1] - mid[1]) * 110540);
      const at = (x: number, y: number) => {
        const tx = Math.floor(x / TILE_M) - tx0, ty = Math.floor(-y / TILE_M) - ty0;
        return tx >= 0 && ty >= 0 && tx < CHUNK && ty < CHUNK ? ty * CHUNK + tx : -1;
      };
      for (const c of this.crossings.near(mid[0], mid[1], 1.5 * reach + FERRY_HALF_M + 40)) {
        const p = this.frame.fromLL(c.lon, c.lat), L = c.halfM * 1.5 + 12;
        const ax = p[0] - c.nx * L, ay = p[1] - c.ny * L, bx = p[0] + c.nx * L, by = p[1] + c.ny * L;
        if (Math.max(ax, bx) < mx0 - 8 || Math.min(ax, bx) > mx1 + 8 || Math.max(ay, by) < my0 - 8 || Math.min(ay, by) > my1 + 8) continue;
        if (c.kind !== 'ferry') {
          const gid = G(c.kind === 'log' ? 'log_bridge' : c.kind), hw = c.kind === 'bridge' ? 2.2 : c.kind === 'log' ? 1 : 1.1;
          paintSeg(ax, ay, bx, by, hw, (k) => {
            if (!isWaterTile(k)) return;
            ground[k] = gid;
            object[k] = 0;
            built[k] = 1;
          }, hw);
          continue;
        }
        // A ferry: a landing of planks out from each bank, the bell on its post on the shore beyond
        // it (in line, so that the way across runs from the bell over the landing), the boat moored
        // by the first landing. The banks by the river's own measure, the same from every chunk.
        const planks = G('planks');
        for (const sgn of [-1, 1]) {
          let bm = c.halfM;
          for (let t = c.halfM * 0.5; t < c.halfM + 40; t += 1) {
            const ll = this.frame.toLL([p[0] + sgn * c.nx * t, p[1] + sgn * c.ny * t]);
            const hit = this.towns.sampler.riverBank(ll[0], ll[1], 60);
            if (!hit || hit.bankM >= 0) {
              bm = t;
              break;
            }
          }
          const ex = p[0] + sgn * c.nx * bm, ey = p[1] + sgn * c.ny * bm;
          paintSeg(ex - sgn * c.nx * 6, ey - sgn * c.ny * 6, ex + sgn * c.nx * 5, ey + sgn * c.ny * 5, 1.6, (k) => {
            if (!isWaterTile(k)) return;
            ground[k] = planks;
            object[k] = 0;
            built[k] = 1;
          });
          const kb = at(ex + sgn * c.nx * 6.5, ey + sgn * c.ny * 6.5);
          if (kb >= 0 && !isWaterTile(kb)) {
            ground[kb] = G('path');
            object[kb] = O('ferry_bell');
            built[kb] = 1;
          }
          if (sgn < 0) {
            // Beside the landing, where the river's own measure says the water is (the same from every chunk).
            for (const d of [3, 4.5, 6, 8]) {
              const fx = ex + c.nx * d - c.ny * 3, fy = ey + c.ny * d + c.nx * 3, fl = this.frame.toLL([fx, fy]);
              const hit = this.towns.sampler.riverBank(fl[0], fl[1], 60);
              if (!hit || hit.bankM > -1.5) continue;
              const kf = at(fx, fy);
              if (kf >= 0 && isWaterTile(kf) && ground[kf] !== planks) object[kf] = O('ferry_boat');
              break;
            }
          }
        }
      }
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
    // (A bridge laid by one street stays a bridge under the next street over it.)
    const overWater = (fn: (k: number) => void) => {
      const bridge = setG('bridge'), bid = G('bridge');
      return (k: number) => (isWaterTile(k) || ground[k] === bid ? bridge(k) : fn(k));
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
            // Over a river, a street or a road goes on a bridge (water.md, W3).
            case 'street': line(xy, 3, mark(overWater(setG('cobbles')))); break;
            case 'road': line(xy, (ROAD_W[String(p.cls ?? '')] ?? 3.5) / 2, mark(overWater(setG(village ? 'road' : p.cls === 'track' ? 'track' : 'road')))); break;
            case 'trodden': line(xy, 0.8, mark(setG('path'))); break;
            case 'wall': {
              const w = Number(p.w ?? 2);
              const wallId = O(village && w < 2 ? 'palisade' : 'town_wall'), bridge = G('bridge');
              // (Its gates after, over everything: local/town-gates.ts. A way over water goes under it on its bridge.)
              line(xy, w / 2, (k) => {
                if (isWaterTile(k) || ground[k] === bridge) return;
                object[k] = wallId;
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

    // ---- The gates of the towns' walls (local/town-gates.ts): the leaves across the way, the wall on either side of them, and a tower at each hand.
    for (const s of sitesHere) {
      const area1 = s.name ? areaOf(s.name) : 0;
      layGates(this.planOf(s)?.gates ?? [], tx0, ty0, ground, object, (k) => {
        built[k] = 1;
        if (area1 && !area[k]) area[k] = area1;
      });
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
      const patch = Math.max(smoothstep(0.42, 0.62, vnoise(seed, tx, ty, 180, 51)), sw);
      if (!patch) continue;
      const px = (tx + 0.5) * TILE_M, py = -(ty + 0.5) * TILE_M;
      let town = 1;
      for (const st of nearSite) {
        const d = Math.sqrt((px - st.x) * (px - st.x) + (py - st.y) * (py - st.y));
        town = Math.min(town, smoothstep(st.r * 1.1, st.r * 1.1 + 60, d));
      }
      if (!town) continue;
      const gx = (hP[kp + 1] - hP[kp - 1]) / (2 * TILE_M), gy = (hP[kp + P] - hP[kp - P]) / (2 * TILE_M);
      const steep = 0.55 + 0.45 * smoothstep(0.0004, 0.012, gx * gx + gy * gy);
      const wet = Math.min(0.35 + 0.65 * smoothstep(1, PAD + 1, waterNear(x + PAD, y + PAD)), half[kp] > 0 ? 0.35 + 0.65 * smoothstep(2, 20, bank[kp]) : 1);
      const amp = rug * patch * steep * town * wet;
      if (amp < 0.01) continue;
      // The terraced field: flat treads 6 m apart and risers between them, broad and gentle where
      // the country is mild, narrowing to rock faces where it is rugged. Everything changes
      // smoothly with the ruggedness, so there is no step where it changes.
      const sharp = smoothstep(0.25, 0.55, amp);
      const stepH = 6, w = 0.5 - 0.46 * sharp;
      const cliffs = sharp > 0.85;
      const height = 26 * amp * (1 + 2 * sw) * (0.6 * vnoise(seed, tx, ty, 48, 52) + 0.4 * vnoise(seed, tx, ty, 17, 53));
      const t = height / stepH, f = t - Math.floor(t);
      const road = built[k] && /^(road|track|path)$/.test(GROUND_TILES[ground[k]].name);
      const relief = road ? height : (Math.floor(t) + smoothstep(0.5 - w, 0.5 + w, f)) * stepH;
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
    const unders = this.under.undersNear(tx0, ty0, blocks, mx0, my0, mx1, my1);
    for (const u of unders) for (const e of u.surface) {
      const x = e.x - tx0, y = e.y - ty0;
      if (x < 0 || y < 0 || x >= CHUNK || y >= CHUNK) continue;
      const k = y * CHUNK + x;
      // (A grove's stream, beyond the grove, runs under the roads and round what is built.)
      if (e.wild && (built[k] || isWaterTile(k))) continue;
      if (e.ground !== undefined) ground[k] = e.ground;
      if (e.object !== undefined) object[k] = e.object;
      if (e.elevM !== undefined) elev[k] = e.elevM;
      if (e.area) area[k] = areaOf(e.area);
      built[k] = 1;
    }

    // ---- Homesteads out in the country (local/steads.ts): the land about each graded to it first, so that it can be walked up to.
    for (const st of this.steads.near(tx0, ty0, tx0 + CHUNK - 1, ty0 + CHUNK - 1, APRON)) for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
      const k = y * CHUNK + x, ax = tx0 + x - st.site.x, ay = ty0 + y - st.site.y, d = Math.sqrt(ax * ax + ay * ay) - STEAD_R;
      if (d > APRON || built[k] || isWaterTile(k)) continue;
      const most = Math.round(Math.max(0, d) * APRON_M);
      elev[k] = Math.max(st.floorM - most, Math.min(st.floorM + most, elev[k]));
    }
    const steads = this.steads.near(tx0, ty0, tx0 + CHUNK - 1, ty0 + CHUNK - 1);
    for (const st of steads) for (const e of st.edits) {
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

    // ---- Herb patches (apps/game docs/design/fieldcraft.md, Stage 7): plants of the region's field
    // guide, each where its kind grows (water plants at the water's edge and in marsh, fungi and
    // shade plants under the trees, shrubs and vines at the bushes and the woods' edge, herbs and
    // grasses in the open), the common more often than the rare. Not on made ground, by doors, or in
    // a cursed land. The tiles are left as they are.
    const plants: ChunkPlant[] = [];
    const flora = this.floraAt(...(this.tileLL(tx0 + CHUNK / 2, ty0 + CHUNK / 2) as [number, number])).filter((p) => p.kind !== 'tree');
    if (flora.length) for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
      const k = y * CHUNK + x, tx = tx0 + x, ty = ty0 + y;
      if (rnd01(seed, tx, ty, 81) >= PATCH_P || built[k] || step[k] || spc[k] === SP.cursed) continue;
      const gd = GROUND_TILES[ground[k]], on = OBJECT_TILES[object[k]].name;
      if (gd.water || !gd.pass || (object[k] && !PATCH_ON.has(on)) || gd.name === 'snow') continue;
      const px = (tx + 0.5) * TILE_M, py = -(ty + 0.5) * TILE_M;
      if (nearSite.some((st) => (px - st.x) * (px - st.x) + (py - st.y) * (py - st.y) < st.r * st.r * 1.3225) && rnd01(seed, tx, ty, 83) > 0.15) continue;
      const bankK = (y + PAD) * P + x + PAD;
      const wet = (bank[bankK] < 4 && half[bankK] > 0) || gd.name === 'marsh' || gd.name === 'mud' || on === 'reeds';
      const shade = forest[k] > 0.45 || SHADE_GROUND.has(gd.name) || on === 'mushrooms' || on === 'ferns';
      const edge = on === 'bush' || on === 'scrub' || (forest[k] > 0.15 && forest[k] <= 0.45);
      const kinds: PlantKind[] = wet ? ['water plant'] : shade ? ['fungus', 'herb', 'vine'] : edge ? ['shrub', 'vine', 'herb'] : ['herb', 'grass'];
      const fit = flora.filter((p) => kinds.includes(p.kind));
      if (!fit.length) continue;
      const total = fit.reduce((t, p) => t + PATCH_FOUND_W[p.found], 0);
      let r = rnd01(seed, tx, ty, 82) * total;
      const p = fit.find((q) => (r -= PATCH_FOUND_W[q.found]) < 0) ?? fit[0];
      plants.push({ k, name: p.name, kind: p.kind, found: p.found });
    }

    // ---- Outcrops (apps/game docs/design/alchemy.md, Stage A4c): a mineral breaking through bare
    // rock, scree, lava rock or salt crust, one tile in two hundred, by the ground (chalk and alum
    // most on rock, sulphur on lava, salt on salt). Not on made ground or under anything. The tiles
    // are left as they are.
    const minerals: ChunkMineral[] = [];
    for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
      const k = y * CHUNK + x, tx = tx0 + x, ty = ty0 + y;
      if (rnd01(seed, tx, ty, 91) >= OUTCROP_P || built[k] || object[k] || spc[k] === SP.cursed) continue;
      const table = OUTCROP_OF[GROUND_TILES[ground[k]].name];
      if (!table) continue;
      const total = table.reduce((t, [, w]) => t + w, 0);
      let r = rnd01(seed, tx, ty, 92) * total;
      minerals.push({ k, id: (table.find(([, w]) => (r -= w) < 0) ?? table[0])[0] });
    }

    // ---- Fingerposts (from play, 23 December 2026; local/way-net.ts): beside the ways at forks and where they leave a settlement,
    // on the nearest open ground to the spot, off the ways and clear of buildings and water.
    const posts: SignPost[] = [];
    for (const p of this.ways.postsIn(tx0, ty0, tx0 + CHUNK - 1, ty0 + CHUNK - 1)) {
      let at = -1, bd = 26;
      for (let y = Math.max(0, p.y - ty0 - 5); y <= Math.min(CHUNK - 1, p.y - ty0 + 5); y++) for (let x = Math.max(0, p.x - tx0 - 5); x <= Math.min(CHUNK - 1, p.x - tx0 + 5); x++) {
        const k = y * CHUNK + x, d = (x + tx0 - p.x) * (x + tx0 - p.x) + (y + ty0 - p.y) * (y + ty0 - p.y), gd = GROUND_TILES[ground[k]];
        if (d >= bd || built[k] || step[k] || gd.water || !gd.pass || nearWay(k, 0) || (object[k] && !OBJECT_TILES[object[k]].pass && !/^tree_/.test(OBJECT_TILES[object[k]].name))) continue;
        [at, bd] = [k, d];
      }
      if (at < 0) continue;
      object[at] = O('signpost');
      posts.push({ ...p, x: tx0 + (at % CHUNK), y: ty0 + Math.floor(at / CHUNK) });
    }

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

    // ---- The floors above and below the ground (local/chunk-floors.ts).
    const layers = layFloors(this, { cx, cy, tx0, ty0, N, areaOf, brs, unders, each });

    const roofs = [...brs.map((br) => br.roof), ...unders.map((u) => u.roof), ...steads.flatMap((s) => s.roofs)].filter((r): r is Roof => !!r && r.x0 < tx0 + CHUNK && r.y0 < ty0 + CHUNK && r.x0 + r.w > tx0 && r.y0 + r.h > ty0);
    return { cx, cy, ground, object, area, areas, elev, sites, roofs, layers, ...(curse ? { curse } : {}), ...(plants.length ? { plants } : {}), ...(minerals.length ? { minerals } : {}), ...(posts.length ? { posts } : {}), ms: performance.now() - t0 };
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
    if (deep) for (let cy = Math.floor(ty0 / CHUNK); cy <= Math.floor(ty1 / CHUNK); cy++) for (let cx = Math.floor(tx0 / CHUNK); cx <= Math.floor(tx1 / CHUNK); cx++) for (const d of this.under.deepTownsAt(cx, cy)) deepTowns.set(d.id, d);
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
          const doors: [number, number][] = [], ways: [number, number, number | null][] = [];
          const add = (kind: Uint8Array, obj: Uint8Array, room: Int16Array, areas: string[], z: number | null) => {
            for (let k = 0; k < br.w * br.h; k++) {
              const x = br.x0 + (k % br.w), y = br.y0 + Math.floor(k / br.w);
              if (z === g0 && (kind[k] === B_DOOR || kind[k] === B_DOORWAY)) doors.push([x, y]);
              if (kind[k] === B_DOOR || kind[k] === B_DOORWAY) ways.push([x, y, z]);
              if (kind[k] !== B_FLOOR) continue;
              const o = OBJECT_TILES[obj[k]];
              if (obj[k] && (!o.pass || o.name.startsWith('stairs') || o.name.startsWith('ladder'))) {
                if (o.pass) ways.push([x, y, z]);
                continue;
              }
              const a = room[k] >= 0 ? areas[room[k]] : '';
              spots.push({ x, y, z, obj: obj[k] ? o.name : '', room: a.includes(': ') ? a.slice(a.indexOf(': ') + 2) : '' });
            }
          };
          add(br.kind, br.obj, br.room, br.areas, g0);
          const z0 = g0 ?? Math.floor(br.floorM / LEVEL_M);
          for (const f of br.floors) add(f.kind, f.obj, f.room, f.areas, z0 + f.l);
          out.push({ bid, site: s, f: it.f, plan, spots, doors, ways, x0: br.x0, y0: br.y0, w: br.w, h: br.h, ground: g0 });
        }
      }
    }
    return out;
  }

  /**
   * Where a game starts: the open tile on a street or square nearest the settlement's centre
   * (the frame's origin), searched chunk by chunk outwards.
   */
  startTile(near: [number, number] = [0, 0]): [number, number] {
    const good = new Set(['cobbles', 'flagstones', 'road', 'track', 'path', 'lawn', 'yard', 'grass', 'dirt']);
    let best: [number, number] | null = null, bestD = Infinity;
    // About a tile (the start's middle, or another settlement's in the same frame: a new life in the
    // same world, apps/game docs/design/combat.md, permadeath).
    const ox = Math.floor(near[0] / CHUNK), oy = Math.floor(near[1] / CHUNK);
    for (let r = 0; r <= 3 && !best; r++) {
      for (let cy = -1 - r; cy <= r; cy++) for (let cx = -1 - r; cx <= r; cx++) {
        if (Math.max(Math.abs(cx + 0.5), Math.abs(cy + 0.5)) !== r + 0.5) continue;
        const c = this.chunk(cx + ox, cy + oy);
        for (let k = 0; k < CHUNK * CHUNK; k++) {
          if (c.object[k] || !good.has(GROUND_TILES[c.ground[k]].name)) continue;
          const tx = (cx + ox) * CHUNK + (k % CHUNK), ty = (cy + oy) * CHUNK + Math.floor(k / CHUNK);
          const dx = tx - near[0], dy = ty - near[1];
          const d = dx * dx + dy * dy + (GROUND_TILES[c.ground[k]].name === 'grass' ? 4e4 : 0);
          if (d < bestD) {
            bestD = d;
            best = [tx, ty];
          }
        }
      }
    }
    return best ?? [near[0], near[1]];
  }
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
