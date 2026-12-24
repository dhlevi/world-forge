/**
 * The kinds of livestock (docs/design/homestead.md, H5): what each eats, gives and costs, how it breeds, and the
 * items each is sold as. How a day goes over them is in rules/husbandry.ts. Proposed numbers, to tune in play.
 */
export type StockId = 'cow' | 'sheep' | 'goat' | 'pig' | 'hen' | 'duck' | 'goose' | 'horse';

export interface StockKind {
  id: StockId;
  /** The beast on the map (core local/fauna.ts). */
  species: string;
  /** The words for a female, a male and a young one, and for more than one of them. */
  f: string;
  m: string;
  young: string;
  many: string;
  /** What a grown female and male cost (copper). */
  price: [number, number];
  /** Grass and hay; grass, roots and grain; or what it can scratch up, and grain. */
  diet: 'grass' | 'mixed' | 'grain';
  /** Feed and water a day (a cow: 1). */
  eats: number;
  drinks: number;
  /** Days it carries its young (birds: they lay), how many at a birth, and days till it is grown. */
  carries: number;
  litter: [number, number];
  grown: number;
  /** The season it is bred in (none: any). */
  season?: string;
  /** Milk: jugs a day, and the days it is in milk after a birth. */
  milk?: [number, number];
  /** Eggs a day in the long days of the year, and the days they are sat on. */
  eggs?: number;
  sits?: number;
  /** Years it lives, and whether it wants a roof in hard frost. */
  years: number;
  tender?: boolean;
  /** Taken by foxes, or by wolves: the chance a night with nothing to keep them off. */
  taken: number;
  /** Carried in the arms (poultry), not led. */
  carried?: boolean;
  /** Draws a plough: how well, against a cow. */
  draws?: number;
  /** Cries out at strangers: thieves like it less (rules/home-world.ts). */
  watches?: boolean;
  /** Its weight, led (kg). */
  kg?: number;
}

const K = (k: StockKind): StockKind => k;
export const STOCK: Record<StockId, StockKind> = {
  cow: K({ id: 'cow', species: 'cattle', f: 'cow', m: 'bull', young: 'calf', many: 'cattle', price: [240, 200], diet: 'grass', eats: 1, drinks: 1, carries: 280, litter: [1, 1], grown: 540, milk: [4, 300], years: 16, taken: 0.0005, draws: 1, kg: 500 }),
  sheep: K({ id: 'sheep', species: 'sheep', f: 'ewe', m: 'ram', young: 'lamb', many: 'sheep', price: [40, 35], diet: 'grass', eats: 0.25, drinks: 0.12, carries: 150, litter: [1, 2], grown: 240, season: 'autumn', milk: [0.6, 100], years: 10, taken: 0.003 }),
  goat: K({ id: 'goat', species: 'goat', f: 'nanny goat', m: 'billy goat', young: 'kid', many: 'goats', price: [30, 25], diet: 'grass', eats: 0.2, drinks: 0.12, carries: 150, litter: [1, 2], grown: 240, season: 'autumn', milk: [1.5, 240], years: 12, tender: true, taken: 0.003 }),
  pig: K({ id: 'pig', species: 'pig', f: 'sow', m: 'boar', young: 'piglet', many: 'pigs', price: [60, 50], diet: 'mixed', eats: 0.4, drinks: 0.25, carries: 115, litter: [5, 9], grown: 210, years: 12, taken: 0.001 }),
  hen: K({ id: 'hen', species: 'hen', f: 'hen', m: 'cockerel', young: 'chick', many: 'hens', price: [4, 3], diet: 'grain', eats: 0.05, drinks: 0.01, carries: 0, litter: [0, 0], grown: 140, eggs: 0.75, sits: 21, years: 7, tender: true, taken: 0.007, carried: true }),
  duck: K({ id: 'duck', species: 'farm_duck', f: 'duck', m: 'drake', young: 'duckling', many: 'ducks', price: [5, 4], diet: 'grain', eats: 0.06, drinks: 0.03, carries: 0, litter: [0, 0], grown: 150, eggs: 0.5, sits: 28, years: 9, taken: 0.007, carried: true }),
  goose: K({ id: 'goose', species: 'goose', f: 'goose', m: 'gander', young: 'gosling', many: 'geese', price: [9, 8], diet: 'grass', eats: 0.08, drinks: 0.03, carries: 0, litter: [0, 0], grown: 170, eggs: 0.3, sits: 30, years: 20, taken: 0.002, carried: true, watches: true }),
  horse: K({ id: 'horse', species: 'horse', f: 'mare', m: 'stallion', young: 'foal', many: 'horses', price: [380, 340], diet: 'grass', eats: 0.9, drinks: 1, carries: 340, litter: [1, 1], grown: 900, years: 25, taken: 0.0005, draws: 1.5, kg: 450 }),
};
export const STOCK_KINDS = Object.values(STOCK);

/** The items of the beasts: each as bought in a market (screens/shop.ts), the poultry as carried. */
export const stockItem = (k: StockId, female: boolean): string => `stock_${k}_${female ? 'f' : 'm'}`;
export const STOCK_BY_ITEM = new Map(STOCK_KINDS.flatMap((k) => [true, false].map((f) => [stockItem(k.id, f), { kind: k.id, female: f }] as const)));
export function stockItems(): unknown[] {
  return STOCK_KINDS.flatMap((k) => [true, false].map((f) => {
    const name = f ? k.f : k.m;
    return {
      id: stockItem(k.id, f), name, plural: k.id === 'goose' && f ? 'geese' : `${name}s`, kind: 'goods', value: k.price[f ? 0 : 1], durable: false, sold: ['market'],
      ...(k.carried ? { weight: 2, bulk: 8, size: 'small' } : { weight: k.kg ?? 60, bulk: 900, size: 'huge' }),
      about: k.carried ? `A live ${name}, its legs tied: set it down on the ground of your homestead.` : `A grown ${name}. Bought, it follows you on a halter to your homestead (docs/design/homestead.md, H5).`,
    };
  }));
}
