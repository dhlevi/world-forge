/**
 * The crops a homestead can grow (docs/design/homestead.md, H4): the grains of field and mill, the
 * vegetables of the kitchen garden, and the spices; what each wants of the season, and what it gives.
 * The items they make (seed, sheaves, grain, the vegetables themselves) are made from this list
 * (`cropItems`), as are the recipes that thresh the sheaves (`cropRecipes`).
 *
 * - **World:** a crop is of the Old World or the New. Its seed is sold in the markets of its own, and
 *   in the other's only where there are colonies to trade it (game/economy/markets.ts, `growsHere`).
 * - **Growing** goes by the warmth of each day between `base` (below which it stands still) and
 *   `best`; `days` is how many of the best days it takes. A night colder than `frost` kills it.
 *
 * Proposed numbers, to tune in play.
 */
export type CropKind = 'grain' | 'vegetable' | 'spice' | 'herb' | 'fibre' | 'fruit';

export interface CropDef {
  id: string;
  name: string;
  kind: CropKind;
  world: 'old' | 'new';
  /** The item sown, one for each tile. */
  seed: string;
  /** What it gives, and how many from a tile of good soil well kept. */
  gives: string;
  n: number;
  base: number;
  best: number;
  days: number;
  frost: number;
  /** Feeds the ground instead of tiring it (peas and beans). */
  feeds?: boolean;
  /** Its seed is saved from the crop as it is taken up (one for each tile), where the seed is not the crop itself. */
  saves?: boolean;
  /** A tree: set one at a time, not in rows; what its sapling and its fruit are called, and what is said of it. */
  tree?: { sapling: [string, string]; fruit: string; about: string };
  /** Stands from year to year, and bears again when what it gives is taken (herbs, and vines). */
  perennial?: boolean;
}

/** The grains cut in sheaves and threshed. */
const grain = (id: string, base: number, best: number, days: number, frost: number): CropDef => ({ id, name: id, kind: 'grain', world: 'old', seed: `grain_${id}`, gives: `sheaf_${id}`, n: 3, base, best, days, frost });
const veg = (id: string, name: string, world: 'old' | 'new', n: number, base: number, best: number, days: number, frost: number, o: Partial<CropDef> = {}): CropDef => ({ id, name, kind: 'vegetable', world, seed: `seed_${id}`, gives: id, n, base, best, days, frost, saves: true, ...o });
/** One grown from a part of itself: its seed is the crop. */
const self = (id: string): Partial<CropDef> => ({ seed: id, saves: false });
const spice = (id: string, name: string, world: 'old' | 'new', n: number, base: number, best: number, days: number, frost: number, o: Partial<CropDef> = {}): CropDef => ({ id, name, kind: 'spice', world, seed: `seed_${id}`, gives: `spice_${id}`, n, base, best, days, frost, saves: true, ...o });

export const CROPS: CropDef[] = [
  grain('wheat', 3, 18, 95, -18), grain('rye', 1, 16, 90, -28), grain('barley', 3, 17, 80, -12), grain('oats', 3, 16, 88, -8), grain('millet', 9, 24, 65, -1),
  veg('maize', 'maize', 'new', 4, 9, 24, 85, -1, self('maize')),
  veg('cabbage', 'cabbages', 'old', 2, 3, 16, 80, -8), veg('beet', 'beets', 'old', 5, 4, 17, 70, -4), veg('turnip', 'turnips', 'old', 5, 3, 16, 55, -6),
  veg('carrot', 'carrots', 'old', 6, 4, 17, 75, -7), veg('onion', 'onions', 'old', 5, 4, 18, 90, -7), veg('leek', 'leeks', 'old', 4, 3, 16, 110, -12),
  veg('garlic', 'garlic', 'old', 5, 2, 17, 110, -18, self('garlic')),
  veg('peas', 'peas', 'old', 4, 3, 16, 65, -4, { ...self('peas'), feeds: true }), veg('beans', 'broad beans', 'old', 4, 4, 18, 75, -5, { ...self('beans'), feeds: true }),
  veg('potato', 'potatoes', 'new', 6, 5, 17, 85, -1, self('potato')), veg('squash', 'squashes', 'new', 2, 10, 24, 85, 0),
  veg('kidney_beans', 'kidney beans', 'new', 4, 10, 22, 70, 0, { ...self('kidney_beans'), feeds: true }), veg('tomato', 'tomatoes', 'new', 6, 11, 24, 90, 0),
  spice('mustard', 'mustard', 'old', 3, 4, 17, 75, -5), spice('coriander', 'coriander', 'old', 3, 6, 19, 80, -3), spice('cumin', 'cumin', 'old', 2, 10, 24, 95, -1),
  spice('caraway', 'caraway', 'old', 3, 4, 17, 100, -15), spice('saffron', 'saffron', 'old', 1, 5, 17, 110, -12), spice('pepper', 'pepper', 'old', 2, 16, 27, 200, 4),
  // For the wheel and the loom, and the vat (H6).
  { id: 'flax', name: 'flax', kind: 'fibre', world: 'old', seed: 'seed_flax', gives: 'flax', n: 2, base: 3, best: 17, days: 80, frost: -4, saves: true },
  { id: 'cotton', name: 'cotton', kind: 'fibre', world: 'old', seed: 'seed_cotton', gives: 'raw_cotton', n: 2, base: 14, best: 27, days: 120, frost: 1, saves: true },
  { id: 'grape', name: 'vines', kind: 'fruit', world: 'old', seed: 'seed_grape', gives: 'grape', n: 5, base: 8, best: 22, days: 230, frost: -20, perennial: true },
  {
    id: 'apple', name: 'apple trees', kind: 'fruit', world: 'old', seed: 'seed_apple', gives: 'apple', n: 30, base: 3, best: 16, days: 330, frost: -34, perennial: true,
    tree: { sapling: ['apple sapling', 'apple saplings'], fruit: 'apples', about: 'A young apple tree, grafted, its roots balled in wet sacking: planted out on its own pace of ground, it bears in its third or fourth autumn, and every autumn after, in countries too cold for vines.' },
  },
  spice('chilli', 'chillies', 'new', 4, 12, 26, 100, 0),
];
export const CROP = new Map(CROPS.map((c) => [c.id, c]));

/** The world each crop's items are of. */
export const CROP_WORLD = new Map(CROPS.flatMap((c) => [[c.seed, c.world], [c.gives, c.world]] as [string, 'old' | 'new'][]));

/** What each vegetable is as an item: its name, its plural, its weight (kg), what a piece gives to eat (kcal), and the days it keeps. */
const FOODS: Record<string, [string, string, number, number, number]> = {
  maize: ['cob of maize', 'cobs of maize', 0.25, 180, 60], cabbage: ['cabbage', 'cabbages', 1, 250, 50], beet: ['beet', 'beets', 0.2, 85, 90], turnip: ['turnip', 'turnips', 0.2, 55, 90],
  carrot: ['carrot', 'carrots', 0.1, 40, 90], onion: ['onion', 'onions', 0.12, 48, 120], leek: ['leek', 'leeks', 0.15, 80, 25], garlic: ['head of garlic', 'heads of garlic', 0.05, 60, 180],
  peas: ['pouch of dried peas', 'pouches of dried peas', 0.15, 500, 360], beans: ['pouch of dried beans', 'pouches of dried beans', 0.15, 490, 360], kidney_beans: ['pouch of kidney beans', 'pouches of kidney beans', 0.15, 490, 360],
  potato: ['potato', 'potatoes', 0.2, 155, 120], squash: ['squash', 'squashes', 1.5, 500, 120], tomato: ['tomato', 'tomatoes', 0.12, 22, 7], grape: ['bunch of grapes', 'bunches of grapes', 0.35, 240, 12],
};
/** A pinch of each spice's worth (copper). */
const SPICE_VALUE: Record<string, number> = { mustard: 2, coriander: 2, cumin: 3, caraway: 2, saffron: 14, pepper: 6, chilli: 3 };

/** Days each keeps (actors/items/spoil.ts). */
export const CROP_KEEPS: Record<string, number> = { ...Object.fromEntries(Object.entries(FOODS).map(([id, f]) => [id, f[4]])), pottage: 2, porridge: 1.5 };

/** The vegetables a pottage can be made of. */
export const POT_VEG = Object.keys(FOODS).filter((id) => id !== 'grape');
export const GRAINS = CROPS.filter((c) => c.kind === 'grain').map((c) => c.id);

/** The items of the crops: seed, sheaves, grain, vegetables and spices. */
export function cropItems(): unknown[] {
  const out: unknown[] = [];
  const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
  for (const c of CROPS) {
    if (c.kind === 'grain') {
      out.push({ id: c.seed, name: `measure of ${c.name}`, plural: `measures of ${c.name}`, kind: 'goods', weight: 0.25, bulk: 0.35, size: 'tiny', value: 1, stack: 40, durable: false, sold: ['market'], about: `${cap(c.name)}, threshed and clean: to sow, a measure to each pace of ground, or to grind for flour.` });
      out.push({ id: c.gives, name: `sheaf of ${c.name}`, plural: `sheaves of ${c.name}`, kind: 'goods', weight: 1, bulk: 5, size: 'large', value: 1, stack: 12, durable: false, about: `${cap(c.name)} cut and bound, the ears still on the straw: to be threshed.` });
      continue;
    }
    if (c.tree) {
      // (Its fruit is an item of its own already: data/items/provisions.json.)
      out.push({ id: c.seed, name: c.tree.sapling[0], plural: c.tree.sapling[1], kind: 'goods', weight: 2, bulk: 6, size: 'large', value: 12, stack: 6, durable: false, sold: ['market'], about: c.tree.about });
      continue;
    }
    if (c.kind === 'fruit') out.push({ id: c.seed, name: 'vine cutting', plural: 'vine cuttings', kind: 'goods', weight: 0.1, bulk: 0.2, size: 'small', value: 3, stack: 20, durable: false, sold: ['market'], about: 'A cutting of a vine, its foot in wet moss: planted out, it bears in its second or third summer, and every summer after, where the summers are warm.' });
    if (c.saves) out.push({ id: c.seed, name: `twist of ${c.name === c.id ? c.name : c.id} seed`, plural: `twists of ${c.name === c.id ? c.name : c.id} seed`, kind: 'goods', weight: 0.01, bulk: 0.02, size: 'tiny', value: c.kind === 'spice' ? Math.max(2, Math.ceil(SPICE_VALUE[c.id] / 2)) : 1, stack: 40, durable: false, sold: ['market'], about: `Seed of ${c.name}, enough for a pace of ground.` });
    if (c.kind === 'spice') out.push({ id: c.gives, name: `pinch of ${c.name}`, plural: `pinches of ${c.name}`, kind: 'goods', weight: 0.02, bulk: 0.04, size: 'tiny', value: SPICE_VALUE[c.id], stack: 40, durable: false, about: `${cap(c.name)}, dried: for the pot, or for the merchants.` });
    else if (c.kind !== 'fibre') {
      const [name, plural, kg, kcal] = FOODS[c.id];
      out.push({ id: c.id, name, plural, kind: 'food', weight: kg, bulk: Math.max(0.1, Math.round(kg * 16) / 10), size: kg >= 1 ? 'small' : 'tiny', value: 1, stack: kg >= 1 ? 4 : 20, food: { kcal, ...(kcal < 260 ? { water: Math.min(0.3, Math.round(kg * 7) / 10) } : {}), verb: /dried|beans/.test(name) ? `chew a mouthful of the hard ${c.name}` : `eat a ${name.replace(/^(cob|head) of /, '')}${c.kind === 'fruit' ? '' : ' raw'}` }, durable: false, sold: ['market'], ...(c.saves || c.kind === 'fruit' ? {} : { about: `To eat, or to sow: one ${/^pouch/.test(name) ? 'pouch' : name.split(' ')[0]} to each pace of ground.` }) });
    }
  }
  return out;
}

/** The recipes that thresh each grain's sheaves (the rest of milling and cooking is in data/recipes/cooking.json). */
export function cropRecipes(): unknown[] {
  return CROPS.filter((c) => c.kind === 'grain').map((c) => ({
    id: `thresh_${c.id}`, name: `Thresh and winnow ${c.name}`, craft: 'cooking', skill: 'agriculture', dc: 5, minutes: 25, inputs: [{ item: c.gives, qty: 4 }],
    tools: [{ any: ['flail'], makeshift: ['stick', 'pole', 'staff'] }], simple: true, about: 'The ears beaten from the straw, and the chaff thrown to the wind.', outputs: [{ item: c.seed, qty: 8, fine: 9 }, { item: 'straw', qty: 2 }],
  }));
}
