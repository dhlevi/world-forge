/**
 * Coin as things (from play, 23 December 2026; docs/design/economy.md, Coin carried): copper, silver, gold and platinum coins, each
 * of the realm that minted it (`Item.mint`; none: coin of no realm told), with a weight, in a pouch or a pack, laid down and
 * taken up like anything else. None turns into another by being carried: only a money changer, a counting house or a payment
 * does that.
 */
import { makeItem, type Item } from './item';
import { itemDef } from './defs';

/** The four metals, the least first, and what a coin of each is worth in copper. */
export const COIN_IDS = ['coin_copper', 'coin_silver', 'coin_gold', 'coin_platinum'] as const;
const FACE: Record<string, number> = { coin_copper: 1, coin_silver: 10, coin_gold: 100, coin_platinum: 1000 };
/** The dearest metal of a realm that mints all four, and of a poor one (indexes of COIN_IDS). */
export const ALL_METALS = 3, POOR_METALS = 1;

/** What one coin of a kind is worth, in copper of its own mint (0: no coin). */
export const faceOf = (it: Pick<Item, 'def'>): number => FACE[it.def] ?? 0;
export const isCoin = (it: Pick<Item, 'def'>): boolean => it.def in FACE;

/**
 * How a sum is made up. `trade`: as folk pay, in silver and copper, with gold for a good sum and platinum for a great one.
 * `purse`: as it lies in a common purse or a chest, the coppers of many small dealings in it. `large`: in the fewest coins.
 * `small`: in silver and copper.
 */
export type Mix = 'trade' | 'purse' | 'large' | 'small';
const GOLD_FROM = 500, PLATINUM_FROM = 20000, PURSE_COPPER = 40, PURSE_GOLD = 800;

/** How many coins of each metal make up `n` copper. */
export function mixOf(n: number, how: Mix = 'trade', most = ALL_METALS): [number, number, number, number] {
  let left = Math.max(0, Math.floor(n));
  const out: [number, number, number, number] = [0, 0, 0, 0];
  // (A purse's small change first: as many coppers as leave a round sum of silver.)
  if (how === 'purse') {
    const c = left <= PURSE_COPPER ? left : PURSE_COPPER + (left % 10);
    out[0] += c;
    left -= c;
  }
  const from = [0, 0, how === 'large' ? 0 : how === 'trade' ? GOLD_FROM : how === 'purse' ? PURSE_GOLD : Infinity, how === 'large' ? 0 : how === 'small' ? Infinity : PLATINUM_FROM];
  for (let k = most; k >= 0; k--) {
    const v = FACE[COIN_IDS[k]];
    if (left < from[k]) continue;
    const c = Math.floor(left / v);
    out[k] += c;
    left -= c * v;
  }
  return out;
}

/** A sum in coins of a mint, as items (a stack of each metal). */
export function coinsOf(n: number, o: { how?: Mix; mint?: string; most?: number } = {}): Item[] {
  return mixOf(n, o.how, o.most).flatMap((c, k) => (c > 0 ? [coin(k, c, o.mint)] : []));
}

/** A stack of coins of one metal. */
export function coin(metal: number, n: number, mint?: string): Item {
  const it = makeItem(COIN_IDS[metal], { qty: n });
  if (mint && mint !== '?') it.mint = mint;
  return it;
}

/** What such a sum weighs (kg). */
export const weightOfMix = (m: readonly number[]): number => m.reduce((t, c, k) => t + c * itemDef(COIN_IDS[k]).weight, 0);

/** A weight of coin in words ("24 g", "6.8 kg"). */
export const coinWeight = (kg: number): string => (kg < 0.1 ? `${Math.max(1, Math.round(kg * 1000))} g` : `${kg.toFixed(1)} kg`);

/** So many coins of each metal in words ("3 gold, 12 silver, 40 copper"), or '' for none. */
export const coinWords = (of: readonly number[]): string => ['platinum', 'gold', 'silver', 'copper'].map((w, i) => (of[3 - i] ? `${of[3 - i]} ${w}` : '')).filter(Boolean).join(', ');
