/**
 * Growing things on a homestead (docs/design/homestead.md, H4): how a tile of ground bears, how a
 * crop comes on with the days, and what is taken from it. The crops themselves are in
 * actors/data/crops.ts; the fields on the map in game/field/farming.ts. Proposed numbers, to tune
 * in play.
 */
import { CROP, type CropDef } from '../actors/data/crops';

/** A tile of tilled ground, and what grows on it. */
export interface Plot {
  x: number;
  y: number;
  /** A garden bed, dug deep; or a field, turned over. */
  bed?: boolean;
  /** How well the ground bears (0 to about 1.1), and what it bore last. */
  soil: number;
  last?: string;
  /** The weeds (0 to 1), and the water in the ground (0 to 1). */
  weeds: number;
  wet: number;
  /** What is sown (a crop's id, or "herb:<ingredient id>"), when (the day of the game), and how far it has come (1: ripe). */
  crop?: string;
  sown?: number;
  grow?: number;
  /** How it has fared (0 to 1), the days it has stood ripe, and what killed it. */
  health?: number;
  over?: number;
  dead?: 'frost' | 'drought' | 'rot' | 'eaten';
  /** Sown by a good hand or a poor one. */
  hand?: number;
}

/** The weather of a day, for the fields. */
export interface FieldDay {
  mean: number;
  low: number;
  rainMm: number;
  /** Hours of daylight. */
  light: number;
}

/** How well each kind of ground bears when first broken; none: it cannot be tilled. */
export const SOIL: Readonly<Record<string, number>> = {
  volcanic_soil: 1.1, grass_lush: 1, grass: 0.85, jungle_floor: 0.75, moss: 0.65, forest_floor: 0.75, needle_floor: 0.5, mud: 0.8, dirt: 0.65, lawn: 0.85, yard: 0.7, ash: 0.8,
  grass_dry: 0.6, dry_earth: 0.45, tundra: 0.35, burnt_ground: 0.8, field: 0.8, garden_bed: 0.9, sand: 0.2, spoil: 0.25, path: 0.6, track: 0.6,
};
/** The least and the best soil; what a crop takes out of it, what peas and beans put back, and what lying fallow does in a year. */
export const SOIL_LEAST = 0.25, SOIL_MOST = 1.1;
const TIRES = 0.1, FEEDS = 0.08, FALLOW = 0.25;

/** Seconds of work a tile: by the tool, best first (tilling a field, digging a bed; weeding; reaping grain). */
export const TILL: [string, number][] = [['hoe', 480], ['spade', 540], ['shovel', 720], ['wooden_hoe', 660], ['wooden_spade', 780]];
export const WEED: [string, number][] = [['hoe', 120], ['wooden_hoe', 160], ['sickle', 200]];
export const WEED_BARE = 300;
export const REAP: [string, number][] = [['scythe', 80], ['sickle', 180], ['knife', 420], ['stone_knife', 480]];
export const REAP_BARE = 720, LIFT = 150, SOW = 70, PLANT = 180, WATER = 60, BED_TIMES = 1.5;
/** Setting a tree. Ploughing: tiles about, seconds a tile behind a cow in good heart, and how near the beast must stand. */
export const TREE = 1500, PLOUGH_R = 2, PLOUGH_S = 110, PLOUGH_NEAR = 3;
/** What carries water to a bed. */
export const WATER_IN = ['bucket', 'cooking_pot', 'waterskin', 'jug'];
/** Tiles off that water may be fetched from. */
export const WATER_R = 30;
/** A bed bears so much better than a field; a crop grown through the winter; the same crop again on the same ground. */
const BED = 1.2, WINTERED = 1.15, AGAIN = 0.8;
/** The harvest by how well the reaping went. */
export const REAPED: Record<string, number> = { fine: 1.1, success: 1, near: 0.9, fail: 0.75, fumble: 0.55 };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** An herb of alchemy grown in a bed: hardy, and it grows again when it is cut. */
export const herbCrop = (id: string, name: string): CropDef => ({ id, name, kind: 'herb', world: 'old', seed: 'ingredient', gives: 'ingredient', n: 4, base: 4, best: 17, days: 60, frost: -40, perennial: true });

/** A plot's crop. */
export function cropOf(p: Pick<Plot, 'crop'>, herbName: (id: string) => string = (id) => id): CropDef | undefined {
  if (!p.crop) return undefined;
  return p.crop.startsWith('herb:') ? herbCrop(p.crop, herbName(p.crop.slice(5))) : CROP.get(p.crop);
}

/** How far a crop comes on in a day of so much warmth and light (a share of the whole), with water enough. */
export const dayGrowth = (c: CropDef, mean: number, light: number): number => (clamp((mean - c.base) / (c.best - c.base), 0, 1.05) * clamp(light / 13, 0.4, 1)) / c.days;

/** The cold that kills it now: half grown or more, it is tenderer than a seedling under the snow. */
export const killsAt = (c: CropDef, grow: number): number => (c.perennial ? c.frost : grow > 0.5 && c.frost < -2 ? Math.max(c.frost, -6) : c.frost);

/** Hours of daylight on a day of the year at a latitude. */
export function daylight(lat: number, doy: number): number {
  const dec = 0.409 * Math.sin((2 * Math.PI * (doy - 80)) / 365), k = -Math.tan((clamp(lat, -66, 66) * Math.PI) / 180) * Math.tan(dec);
  return (24 / Math.PI) * Math.acos(clamp(k, -1, 1));
}

/** The usual warmth of a day of the year in a climate (°C): its coldest month in midwinter, its warmest in high summer. */
export function usualC(clim: { warm: number; cold: number; lat: number }, doy: number): number {
  const d = clim.lat < 0 ? doy + 182 : doy;
  return (clim.warm + clim.cold) / 2 - ((clim.warm - clim.cold) / 2) * Math.cos((2 * Math.PI * (d - 20)) / 365);
}

/** How far on a vine is, of its first growth, once its grapes are taken: the rest is a summer's. */
export const VINE_AGAIN = 0.55;
/** (A tree has the less to grow, and the shorter summers will do for it.) */
const TREE_AGAIN = 0.75;
const again = (c: CropDef): number => (c.tree ? TREE_AGAIN : VINE_AGAIN);

/** What will come of sowing a crop on a day of the year, as the seasons usually go: the days till it is ripe, or what stops it. */
export function forecast(c: CropDef, clim: { warm: number; cold: number; lat: number }, doy: number): { days: number } | { why: 'cold' | 'frost' | 'never' } {
  if (usualC(clim, doy) <= c.base + 0.5) return { why: 'cold' };
  let grow = 0;
  // Vines: a share of their growth each year, or a country too cool for them.
  if (c.kind === 'fruit') {
    for (let i = 0; i < 365; i++) grow += dayGrowth(c, usualC(clim, i), daylight(clim.lat, i));
    return grow < (c.tree ? 0.22 : 0.3) ? { why: 'never' } : { days: Math.round(Math.max(1, Math.ceil(1 / grow) - 0.6) * 365) };
  }
  for (let i = 0; i < 400; i++) {
    const t = usualC(clim, (doy + i) % 365);
    // (The nights, and the cold snaps, go some six degrees below a day's usual mean.)
    if (t - 6 < killsAt(c, grow)) return { why: 'frost' };
    grow += dayGrowth(c, t, daylight(clim.lat, (doy + i) % 365)) * 0.95;
    if (grow >= 1) return { days: i + 1 };
  }
  return { why: 'never' };
}

/** A day passes over a plot. */
export function passDay(p: Plot, d: FieldDay, c: CropDef | undefined): void {
  // Rain wets the ground; warmth dries it.
  p.wet = clamp(p.wet + d.rainMm / 14 - clamp(0.01 + d.mean * 0.0028, 0.008, 0.1), 0, 1);
  const warm = clamp((d.mean - 4) / 14, 0, 1);
  p.weeds = clamp(p.weeds + 0.011 * warm * (c && (p.grow ?? 0) > 0.6 ? 0.5 : 1), 0, 1);
  if (!c || p.dead) {
    if (!p.crop) p.soil = Math.min(SOIL_MOST, p.soil + FALLOW / 365);
    return;
  }
  const grow = p.grow ?? 0;
  if (grow >= 1) {
    p.over = (p.over ?? 0) + 1;
    // Left standing: grain sheds, and the rest runs to seed or rots; an herb only waits.
    // (A vine's grapes left into the frost are lost, and the vine sleeps till spring.)
    if (c.kind === 'fruit' && (d.low < -2 || p.over > 45)) {
      p.grow = again(c);
      p.over = 0;
    }
    if (!c.perennial && p.over > 28) p.health = Math.max(0, (p.health ?? 1) - 0.025);
    if (c.kind !== 'grain' && d.low < killsAt(c, 1)) p.dead = 'frost';
    else if (p.health !== undefined && p.health <= 0) p.dead = 'rot';
    return;
  }
  if (d.low < killsAt(c, grow)) {
    p.dead = 'frost';
    return;
  }
  // Dry ground: it stands still, and suffers.
  const thirst = p.wet < 0.15 && d.mean > c.base ? 1 : p.wet < 0.3 ? 0.4 : 0;
  p.grow = Math.min(1, grow + dayGrowth(c, d.mean, d.light) * (1 - 0.7 * thirst));
  if (thirst) p.health = Math.max(0, (p.health ?? 1) - 0.02 * thirst);
  else p.health = Math.min(1, (p.health ?? 1) + 0.005);
  if (p.health <= 0) p.dead = 'drought';
}

/** How a plot will bear, against good soil well kept (1). */
export function bearing(p: Plot, c: CropDef, today: number): number {
  return p.soil * (p.bed ? BED : 1) * (1 - 0.55 * p.weeds) * (p.health ?? 1) * (p.last === p.crop && !c.perennial ? AGAIN : 1) * (c.kind === 'grain' && today - (p.sown ?? today) > 200 ? WINTERED : 1) * (p.hand ?? 1);
}

/** A plot after its crop is taken: bare again, the ground the poorer (or the richer); an herb grows again from the root. */
export function cleared(p: Plot, c: CropDef): void {
  if (c.perennial && !p.dead) {
    p.grow = c.kind === 'fruit' ? again(c) : 0.35;
    p.over = 0;
    p.soil = Math.max(SOIL_LEAST, p.soil - TIRES / 4);
    return;
  }
  if (!p.dead) {
    p.soil = clamp(p.soil + (c.feeds ? FEEDS : -TIRES), SOIL_LEAST, SOIL_MOST);
    p.last = p.crop;
  } else p.soil = Math.min(SOIL_MOST, p.soil + 0.03);
  for (const k of ['crop', 'sown', 'grow', 'health', 'over', 'dead', 'hand'] as const) delete p[k];
}

/** A crop's stage, in words. */
export function stageWord(p: Plot, c: CropDef): string {
  const g = p.grow ?? 0;
  if (p.dead) return { frost: 'killed by the frost', drought: 'withered for want of water', rot: 'gone over and spoilt', eaten: 'eaten down to the ground' }[p.dead];
  if (g >= 1) return (p.over ?? 0) > 28 ? 'ripe, and going over' : c.kind === 'herb' ? 'full grown, ready to cut' : 'ripe';
  return g < 0.06 ? 'sown, not yet showing' : g < 0.25 ? 'in seedling' : g < 0.55 ? 'coming on' : g < 0.85 ? 'well grown' : 'nearly ripe';
}
