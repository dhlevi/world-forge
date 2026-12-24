/**
 * The goods of the markets (docs/design/economy.md, E1): the generator's goods of the realms (core
 * lore/economy.ts), each as the markets deal in it, and the items of the game as made of them.
 *
 * - **A good** is reckoned by weight. It has a base price a kilogram (in copper, where it is neither
 *   scarce nor plentiful), how much a head of the people use a day (the world over, on average), and
 *   how many days' use a market likes to keep in stock.
 * - **An item** is made partly of a good and partly of work: a loaf is mostly grain, a sword half iron
 *   and half the smith's work, a book all work. Its price follows its good's price in the market by
 *   the share of it that is the good (`itemGood`); the rest follows the market's condition (what work
 *   costs there). A thing of no good is priced by the work alone.
 */
import type { ItemDef } from '../items/defs';

export type GoodKind = 'staple' | 'material' | 'luxury';

export interface GoodDef {
  id: string;
  /** Its name in the market ("salt fish", "tools and arms"). */
  name: string;
  kind: GoodKind;
  /** Copper a kilogram, at the world's usual price. */
  base: number;
  /** Kilograms a head of the people use a day, the world over. */
  use: number;
  /** Days of use a market likes to hold. */
  days: number;
}

const D = (id: string, name: string, kind: GoodKind, base: number, use: number, days?: number): GoodDef => ({ id, name, kind, base, use, days: days ?? (kind === 'staple' ? 30 : kind === 'material' ? 45 : 60) });

/** The goods, in the generator's order (core lore/economy.ts `GOOD_IDS`). */
export const GOODS: GoodDef[] = [
  D('grain', 'grain', 'staple', 0.3, 0.45),
  D('rice', 'rice', 'staple', 0.4, 0.15),
  D('maize', 'maize', 'staple', 0.25, 0.1),
  D('cattle', 'cattle', 'staple', 1.5, 0.08),
  D('fish', 'salt fish', 'staple', 1, 0.05),
  D('salt', 'salt', 'material', 1.2, 0.012),
  D('timber', 'timber', 'material', 0.05, 2),
  D('wool', 'wool', 'material', 3, 0.012),
  D('horses', 'horses', 'material', 0.6, 0.03),
  D('furs', 'furs', 'luxury', 20, 0.001),
  D('iron', 'iron', 'material', 2, 0.02),
  D('stone', 'building stone', 'material', 0.02, 1),
  D('marble', 'marble', 'luxury', 0.5, 0.01),
  D('wine', 'wine', 'luxury', 2, 0.08),
  D('olives', 'olive oil', 'staple', 2, 0.02),
  D('spices', 'spices', 'luxury', 60, 0.0005),
  D('sugar', 'sugar', 'luxury', 10, 0.004),
  D('cotton', 'cotton', 'material', 3, 0.01),
  D('dates', 'dates', 'staple', 1, 0.03),
  D('incense', 'incense', 'luxury', 40, 0.0002),
  D('ivory', 'ivory', 'luxury', 60, 0.0001),
  D('tea', 'tea', 'luxury', 30, 0.002),
  D('silk', 'silk', 'luxury', 120, 0.0002),
  D('pearls', 'pearls', 'luxury', 3000, 0.000002),
  D('amber', 'amber', 'luxury', 100, 0.00005),
  D('whale', 'whale oil', 'material', 2, 0.005),
  D('honey', 'honey and wax', 'staple', 4, 0.01),
  D('dyes', 'dyes', 'luxury', 30, 0.001),
  D('cacao', 'cacao', 'luxury', 15, 0.001),
  D('silver', 'silver', 'luxury', 1000, 0.00005),
  D('gold', 'gold', 'luxury', 10000, 0.000005),
  D('copper', 'copper', 'material', 8, 0.001),
  D('tin', 'tin', 'material', 15, 0.0005),
  D('gems', 'gemstones', 'luxury', 20000, 0.0000005),
  D('cloth', 'cloth', 'material', 8, 0.01),
  D('tools', 'tools and arms', 'material', 6, 0.005),
];
export const GOOD = new Map(GOODS.map((g, i) => [g.id, i]));
export const NG = GOODS.length;
/** The staples a people may live on (bread in a land of rice is rice cakes): priced as one. */
export const FOOD = ['grain', 'rice', 'maize', 'dates'];
/** What every market deals in, however small. */
export const EVERYWHERE = ['grain', 'rice', 'maize', 'dates', 'salt', 'timber', 'cloth', 'tools', 'cattle', 'fish', 'honey'];

/**
 * The goods as they are bought and sold by the trader (E2): one item of each, its unit, weight
 * (kg) and room (litres). Horses are not carried, and are not among them. A unit's worth is its
 * weight times the good's base price.
 */
export const TRADE_UNITS: { good: string; name: string; plural: string; kg: number; litres: number; size: 'tiny' | 'small' | 'medium' | 'large'; about: string }[] = [
  { good: 'grain', name: 'sack of grain', plural: 'sacks of grain', kg: 40, litres: 55, size: 'large', about: 'Wheat, rye or barley, as the country grows it.' },
  { good: 'rice', name: 'sack of rice', plural: 'sacks of rice', kg: 40, litres: 50, size: 'large', about: 'Husked rice from the paddies.' },
  { good: 'maize', name: 'sack of maize', plural: 'sacks of maize', kg: 40, litres: 55, size: 'large', about: 'Dried maize, on the cob or shelled.' },
  { good: 'cattle', name: 'barrel of salt beef', plural: 'barrels of salt beef', kg: 40, litres: 45, size: 'large', about: 'Beef in brine, the trade of the cattle country, with its hides and tallow.' },
  { good: 'fish', name: 'barrel of salt fish', plural: 'barrels of salt fish', kg: 40, litres: 45, size: 'large', about: 'Cod, herring or the like, salted down in layers.' },
  { good: 'salt', name: 'sack of salt', plural: 'sacks of salt', kg: 25, litres: 20, size: 'medium', about: 'Coarse grey salt from the pans or the mines.' },
  { good: 'timber', name: 'bundle of planks', plural: 'bundles of planks', kg: 40, litres: 60, size: 'large', about: 'Sawn boards, seasoned.' },
  { good: 'wool', name: 'bale of wool', plural: 'bales of wool', kg: 30, litres: 100, size: 'large', about: 'Raw fleece, washed and pressed.' },
  { good: 'furs', name: 'bundle of furs', plural: 'bundles of furs', kg: 8, litres: 30, size: 'medium', about: 'Dressed pelts of marten, fox and beaver.' },
  { good: 'iron', name: 'bar of iron', plural: 'bars of iron', kg: 10, litres: 2, size: 'medium', about: 'A bar of wrought iron for the smiths.' },
  { good: 'stone', name: 'block of dressed stone', plural: 'blocks of dressed stone', kg: 50, litres: 20, size: 'large', about: 'Cut and squared for building.' },
  { good: 'marble', name: 'slab of marble', plural: 'slabs of marble', kg: 40, litres: 15, size: 'large', about: 'Polished marble for a rich man\'s hall or a church.' },
  { good: 'wine', name: 'cask of wine', plural: 'casks of wine', kg: 45, litres: 45, size: 'large', about: 'A small cask of the country\'s wine.' },
  { good: 'olives', name: 'jar of olive oil', plural: 'jars of olive oil', kg: 20, litres: 20, size: 'medium', about: 'Oil for the lamp and the table, in a stoppered jar.' },
  { good: 'spices', name: 'bag of spices', plural: 'bags of spices', kg: 1, litres: 1.5, size: 'small', about: 'Pepper, cloves, cinnamon: worth their weight in silver, nearly.' },
  { good: 'sugar', name: 'loaf of sugar', plural: 'loaves of sugar', kg: 5, litres: 4, size: 'small', about: 'A hard cone of sugar, wrapped in blue paper.' },
  { good: 'cotton', name: 'bale of cotton', plural: 'bales of cotton', kg: 30, litres: 100, size: 'large', about: 'Raw cotton, ginned and pressed.' },
  { good: 'dates', name: 'basket of dates', plural: 'baskets of dates', kg: 15, litres: 15, size: 'medium', about: 'Dried dates, pressed in a palm-leaf basket.' },
  { good: 'incense', name: 'bag of incense', plural: 'bags of incense', kg: 1, litres: 2, size: 'small', about: 'Frankincense and myrrh, the tears of desert trees.' },
  { good: 'ivory', name: 'tusk of ivory', plural: 'tusks of ivory', kg: 8, litres: 6, size: 'medium', about: 'An elephant\'s tusk, for the carvers.' },
  { good: 'tea', name: 'chest of tea', plural: 'chests of tea', kg: 10, litres: 20, size: 'medium', about: 'Dried leaves, packed tight in a lined chest.' },
  { good: 'silk', name: 'bolt of silk', plural: 'bolts of silk', kg: 2, litres: 4, size: 'small', about: 'Fine silk cloth, rolled.' },
  { good: 'pearls', name: 'pouch of pearls', plural: 'pouches of pearls', kg: 0.05, litres: 0.1, size: 'tiny', about: 'A dozen pearls, matched.' },
  { good: 'amber', name: 'bag of amber', plural: 'bags of amber', kg: 0.5, litres: 0.5, size: 'tiny', about: 'Lumps of amber from the northern shores.' },
  { good: 'whale', name: 'cask of whale oil', plural: 'casks of whale oil', kg: 40, litres: 45, size: 'large', about: 'Oil rendered from blubber, for lamps.' },
  { good: 'honey', name: 'crock of honey', plural: 'crocks of honey', kg: 10, litres: 8, size: 'medium', about: 'Honey, and wax for candles, from the hives.' },
  { good: 'dyes', name: 'bag of dyestuff', plural: 'bags of dyestuff', kg: 2, litres: 3, size: 'small', about: 'Madder, woad or indigo, for the dyers.' },
  { good: 'cacao', name: 'sack of cacao', plural: 'sacks of cacao', kg: 20, litres: 30, size: 'medium', about: 'Dried cacao beans.' },
  { good: 'silver', name: 'bar of silver', plural: 'bars of silver', kg: 1, litres: 0.1, size: 'tiny', about: 'Silver for the mint or the silversmith.' },
  { good: 'gold', name: 'small bar of gold', plural: 'small bars of gold', kg: 0.2, litres: 0.02, size: 'tiny', about: 'A little bar of gold, stamped.' },
  { good: 'copper', name: 'bar of copper', plural: 'bars of copper', kg: 5, litres: 0.6, size: 'small', about: 'For the coppersmiths and the bell-founders.' },
  { good: 'tin', name: 'bar of tin', plural: 'bars of tin', kg: 5, litres: 0.7, size: 'small', about: 'Tin, to make bronze and pewter.' },
  { good: 'gems', name: 'pouch of gemstones', plural: 'pouches of gemstones', kg: 0.01, litres: 0.05, size: 'tiny', about: 'A few uncut stones, wrapped in cloth.' },
  { good: 'cloth', name: 'bolt of cloth', plural: 'bolts of cloth', kg: 6, litres: 12, size: 'medium', about: 'Woollen or linen cloth, as the looms make it.' },
  { good: 'tools', name: 'crate of tools and arms', plural: 'crates of tools and arms', kg: 25, litres: 40, size: 'large', about: 'Blades, axe-heads, nails and hinges, packed in straw.' },
];
/** The item id of a good's trade unit. */
export const tradeId = (good: string) => `trade_${good}`;

/** The trade goods as item definitions (registered with the rest: actors/items/defs.ts). */
export function tradeItems(): unknown[] {
  return TRADE_UNITS.map((u) => {
    const g = GOODS[GOOD.get(u.good)!];
    return {
      id: tradeId(u.good), name: u.name, plural: u.plural, kind: 'goods', weight: u.kg, bulk: u.litres, size: u.size,
      value: Math.max(1, Math.round(g.base * u.kg)), stack: 20, durable: false, ...(u.kg >= 20 ? { hands: 2 } : {}),
      about: `${u.about} A trader's ${g.name}: bought and sold at the markets, where its price follows the market.`,
    };
  });
}

/** What an item is made of: a good (or `food`, the place's staple food) and the share of its worth that is the good. */
export interface ItemGood {
  good: string;
  share: number;
}

/**
 * Items by what they are made of, first match wins: by id, then by kind. A thing of no good (a
 * book, a remedy of herbs, a key) is priced by the work in it alone.
 */
const BY_ID: [RegExp, string, number][] = [
  // (Before the broad matches below: a rod is wood, not fish; a cattle's skin is a hide, not a fur; prayer beads are wood.)
  [/^(fishing_rod|fish_spear)$/, 'timber', 0.35],
  [/^pelt_cattle$/, 'cattle', 0.6],
  [/^prayer_beads$/, 'timber', 0.3],
  [/^(bread|mushroom_bread)$/, 'food', 0.7],
  [/^(cheese|raw_meat|roast_meat|smoked_meat|salt_meat|dried_meat)$/, 'cattle', 0.75],
  [/fish/, 'fish', 0.75],
  [/^(rabbit|roast_rabbit)$/, 'cattle', 0.5],
  // (A fish gutted or roasted is still fish: meat and rabbit are matched above.)
  [/^(gutted|roast)_/, 'fish', 0.75],
  [/^(apple|nuts)$/, 'food', 0.5],
  // A homestead's crops (actors/data/crops.ts).
  [/^(grain|sheaf)_/, 'grain', 0.9],
  [/^maize$/, 'maize', 0.9],
  // Its beasts, and what they and the bees give (rules/husbandry.ts).
  [/^(butter|fresh_cheese)$/, 'cattle', 0.7],
  [/^(malt|cider)$/, 'grain', 0.5],
  [/^(mead|syrup)$/, 'honey', 0.5],
  [/^raw_cotton$/, 'cotton', 0.8],
  [/^fired_brick$/, 'stone', 0.4],
  [/^(stock_|milk$|egg$)/, 'cattle', 0.6],
  [/^(honey|beeswax|bee_skep)$/, 'honey', 0.8],
  [/^spice_/, 'spices', 0.7],
  [/^salt$/, 'salt', 0.9],
  [/^(firewood|pole|stake)$/, 'timber', 0.9],
  // The crafts (docs/design/crafting.md): wood, its made things, and the fibres.
  [/^(log|lumber|wood_block|plank|bark)$/, 'timber', 0.9],
  [/^(cup|bowl|jug|spoon|box|figurine)$/, 'timber', 0.3],
  [/^(stone_block|mortar)$/, 'stone', 0.5],
  [/^(leather|sinew)$/, 'cattle', 0.6],
  [/^fur$/, 'furs', 0.6],
  [/^(bow_stave|charcoal)$/, 'timber', 0.6],
  [/^(raw_wool|wool|yarn)$/, 'wool', 0.8],
  [/^(cloth|thread|plant_fibre|flax|cord)$/, 'cloth', 0.6],
  [/^(hide$|hide_)/, 'cattle', 0.6],
  [/^pelt_/, 'furs', 0.6],
  [/^tusk$/, 'ivory', 0.5],
  [/^gem$/, 'gems', 0.9],
  [/^(billet|nails|steel_bar)$/, 'iron', 0.7],
  [/^bronze_bar$/, 'copper', 0.8],
  [/^(candle|soap)$/, 'honey', 0.5],
  [/^(torch)$/, 'timber', 0.5],
  [/silver/, 'silver', 0.5],
  [/^(circlet|signet_ring)$/, 'gold', 0.6],
  [/^(earrings|necklace|bracelet|ring|anklet|brooch|amulet)$/, 'silver', 0.5],
  [/fur/, 'furs', 0.6],
  [/silk/, 'silk', 0.6],
  [/^(leather_jerkin|boots|shoes|sandals|belt|sword_belt|gloves|pouch|satchel|herb_satchel|quiver|pack_small|pack|pack_large|bracers|sling)$/, 'cattle', 0.45],
  [/^(padded_coat|blanket|tent|sack|bag|bandages)$/, 'cloth', 0.5],
  [/^(rope|net|snares|set_line)$/, 'cotton', 0.4],
  [/^(staff|spade|shovel|peg_leg|basket|round_shield|short_bow|hunting_bow|long_bow|arrows|bolts|sea_chest|lute|pipe)$/, 'timber', 0.35],
  [/^(lantern|scales|key|lockpicks)$/, 'copper', 0.3],
  [/^(statue)$/, 'marble', 0.4],
];
const BY_KIND: Record<string, [string, number]> = {
  clothing: ['cloth', 0.5],
  armour: ['tools', 0.55],
  weapon: ['tools', 0.5],
  tool: ['tools', 0.45],
  container: ['cloth', 0.4],
  jewellery: ['silver', 0.5],
  food: ['food', 0.6],
};

/** What an item is made of (null: work alone, or not dealt in by the markets). */
export function itemGood(d: ItemDef): ItemGood | null {
  if (d.value <= 0 || d.id === 'coins' || d.id.startsWith('coin_')) return null;
  if (d.id.startsWith('trade_')) return { good: d.id.slice(6), share: 1 };
  for (const [re, good, share] of BY_ID) if (re.test(d.id)) return { good, share };
  const k = BY_KIND[d.kind];
  return k ? { good: k[0], share: k[1] } : null;
}

/** Carrying a kilogram a km (copper): overland, and at sea (E3). */
export const LAND_KM = 0.001, SEA_KM_COST = 0.0002;
/**
 * What carrying a good along a way between markets adds to its price, as a share of the usual: the
 * carrying by its weight and the km, and the toll (null: the way is shut). A way is [the other
 * market, km, 1 for a sea lane, the toll in hundredths (-1: shut)] (worker/protocol.ts `MarketNode`).
 */
export function wayCost(k: number, nb: readonly [number, number, number, number]): number | null {
  if (nb[3] < 0) return null;
  return ((nb[2] ? SEA_KM_COST : LAND_KM) * nb[1]) / GOODS[k].base + nb[3] / 100;
}

/** Tolls (a share of the price) on a way between realms, by their relation; at war the way is shut (-1). */
export const TOLL: Record<string, number> = { same: 0, league: 0.02, alliance: 0.03, friendly: 0.05, neutral: 0.07, truce: 0.1, rival: 0.15, war: -1 };
