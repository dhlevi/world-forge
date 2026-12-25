/**
 * The beasts and bees of a homestead (docs/design/homestead.md, H5): what each kind eats and gives, how
 * it breeds, and how a day goes over it. The beasts themselves are in game/home/livestock.ts, the mangers,
 * troughs, henhouses and hives in game/home/home-works.ts. Proposed numbers, to tune in play.
 *
 * A day's **feed** is counted in bundles of hay (0.8 kg here, a token for what it stands for): grazers
 * take it from the grass of their pen as it grows, and from hay when it does not.
 */
import type { StockId, StockKind } from '../actors/data/livestock';

export { STOCK, STOCK_BY_ITEM, STOCK_KINDS, stockItem, type StockId, type StockKind } from '../actors/data/livestock';

/** A beast of the wanderer's. */
export interface Beast {
  id: string;
  kind: StockId;
  female: boolean;
  /** The day of the game it was born (below 0: before it). */
  born: number;
  /** The homestead it is kept at; none while it is led. */
  home?: string;
  led?: boolean;
  x: number;
  y: number;
  /** How it does (0 to 1). */
  cond: number;
  /** Carrying young, until this day; in milk until; the jugs of milk in it; the eggs under it (no henhouse). */
  due?: number;
  lact?: number;
  milk?: number;
  eggs?: number;
  /** The pen it is in (by its place in the homestead's pens). */
  pen?: number;
  /** Strayed, and to come back by itself on this day. */
  astray?: number;
  /** Its wounds, while it is off the map (actors/health.ts). */
  hurt?: { health: unknown; t: number };
}

/** A pen: ground a beast can go about in without a fence, a wall or a shut gate in its way (one that runs off the homestead's ground is open). */
export interface Pen {
  open: boolean;
  /** Its tiles, and how much grass they grow (a tile of good meadow: 1). */
  tiles: number;
  grass: number;
  water: boolean;
  roof: boolean;
  x: number;
  y: number;
  /** The fields' tiles in it, and the mangers and troughs that can be reached from it. */
  plots: string[];
  works: string[];
}

/** How much grass each ground grows. */
export const GRASS: Readonly<Record<string, number>> = { grass_lush: 1.4, grass: 1, lawn: 1, grass_dry: 0.5, forest_floor: 0.25, moss: 0.3, tundra: 0.3, volcanic_soil: 0.4, marsh: 0.4 };
/** Feed a tile of meadow grows on a warm day: some fifty tiles to a cow. */
export const GROWS = 0.02;
/** How the grass grows at a day's warmth (0 to 1.1). */
export const grassGrowth = (meanC: number, snowy = false): number => (snowy ? 0 : Math.min(1.1, Math.max(0, (meanC - 4) / 9)));

/** What a manger's food is worth, in feed (null: no food for them); hay is for the grazers, the rest for pigs and poultry. */
export function feedOf(def: string): number | null {
  if (def === 'hay') return 1;
  if (/^grain_/.test(def)) return 1;
  if (/^(sheaf_|maize$|peas$|beans$)/.test(def)) return 1.5;
  if (/^(cabbage|beet|turnip|carrot|potato|roots|apple|wild_greens|squash|nuts|bread|raw_meat|fish_guts)$/.test(def)) return 0.8;
  return null;
}
/** Whether a kind eats a thing. */
export const eats = (k: StockKind, def: string): boolean => (def === 'hay' ? k.diet === 'grass' : k.diet === 'grass' ? /^(grain_oats|grain_barley|beet|turnip|carrot|cabbage)$/.test(def) : k.diet === 'grain' ? /^(grain_|sheaf_|maize$|peas$)/.test(def) : feedOf(def) !== null);

/** What becomes of a beast's condition in a day: by the share of its feed it had, whether it drank, and whether it stood out in hard frost. */
export function condition(cond: number, fed: number, drank: boolean, frozen: boolean): number {
  return Math.min(1, Math.max(0, cond + (fed >= 0.95 ? 0.03 : -0.06 * (1 - fed)) - (drank ? 0 : 0.15) - (frozen ? 0.03 : 0)));
}

/** The words for a condition. */
export const condWord = (c: number): string => (c > 0.85 ? 'sleek and well' : c > 0.6 ? 'in fair flesh' : c > 0.35 ? 'thin' : c > 0.15 ? 'half starved' : 'at the end of its strength');

/** The chance a day that a female in good heart takes the male in her pen; and the condition she must be in. */
export const MATES = 0.06, MATE_COND = 0.6;
/** The chance a day that a beast strays from an open pen, and that it comes home by itself. */
export const STRAYS = 0.004, RETURNS = 0.6;
/** The chance a night that deer or hares come to a field nothing keeps them from. */
export const BROWSED = 0.025;
/** Beasts a wanderer can lead at once. */
export const LED_MOST = 6;
/** Eggs a henhouse holds, a hen under no roof keeps, a clutch, and the share of a clutch that hatches. */
export const NEST_MOST = 24, LOOSE_EGGS = 2, CLUTCH = 10, HATCH = 0.75;
/** Dung on the heap: a tile of field takes so much, and is so much the better. */
export const DUNG_TILE = 2, DUNG_SOIL = 0.12, DUNG_MOST = 90;

/** What is asked for a beast by the drovers of a market, of its price. */
export const sellShare = (cond: number, grown: number): number => 0.65 * (0.4 + 0.6 * cond) * (0.25 + 0.75 * Math.min(1, grown));

// ---- Bees ------------------------------------------------------------------------------------------

/** A hive's bees: how strong (0 to 1), and the honey in it (1: a full skep). */
export interface Bees {
  strong: number;
  honey: number;
}
export const HONEY_POTS = 10, HONEY_WAX = 3, HONEY_MOST = 1.2;
/** A day of a hive: they gather on warm dry days, by the flowers about, and live on their store. False when they are dead. */
export function beeDay(b: Bees, meanC: number, rainMm: number, flowers: number): boolean {
  const out = Math.min(1, Math.max(0, (meanC - 9) / 8)) * (rainMm > 6 ? 0.2 : rainMm > 2 ? 0.6 : 1) * flowers;
  b.honey = Math.min(HONEY_MOST, b.honey + 0.013 * out * b.strong - 0.0017);
  b.strong = Math.min(1, Math.max(0.1, b.strong + (out > 0.3 ? 0.012 : -0.0015)));
  return b.honey > 0;
}
