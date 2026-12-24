/**
 * What a stall asks and gives (docs/design/economy.md, E1 and E2), apart from the shop's screen
 * (screens/shop.ts) so that it can be tested on its own.
 *
 * - **Things used** are bought at their worth (times the market and the day's haggling: `BUY_FACTOR`)
 *   and sold for a third to a half of it (`SELL_FACTOR`).
 * - **Trade goods** are bought and sold near the market's price (`TRADE_BUY`, `TRADE_SELL`): a stall
 *   lives on the difference, so what it gives back is always less than what it asks, at every grade
 *   of haggling. Haggling moves a trader's price less than a shopkeeper's (a margin of a few in a
 *   hundred on goods sold by the sack), and a good bought and sold again at once at one stall always
 *   loses. What pays is carrying it to where it is dear.
 * - **Cut gemstones**, at a jeweller's or a gem merchant's, are dealt in as trade goods are (`near`): wealth light to carry.
 * - **A caravan's load** (E3) is bought at a tenth over its price where it came from, by the ordinary
 *   haggling.
 */
import type { Grade } from '../../actors/checks';

/** What the day's haggling does to the price of things bought, and the share of the worth paid for things used. */
export const BUY_FACTOR: Record<Grade, number> = { fine: 0.82, success: 0.9, near: 1, fail: 1.06, fumble: 1.15 };
export const SELL_FACTOR: Record<Grade, number> = { fine: 0.55, success: 0.5, near: 0.45, fail: 0.4, fumble: 0.35 };
/** Trade goods: what a stall asks, and what it gives, of the market's price, by the day's haggling. Each `TRADE_SELL` is below its `TRADE_BUY`. */
export const TRADE_BUY: Record<Grade, number> = { fine: 0.93, success: 0.96, near: 1, fail: 1.05, fumble: 1.12 };
export const TRADE_SELL: Record<Grade, number> = { fine: 0.88, success: 0.86, near: 0.84, fail: 0.79, fumble: 0.73 };

/** Whether an item id is a trade good (E2). */
export const isTradeGood = (def: string): boolean => def.startsWith('trade_');

/**
 * What a stall asks for a thing: its worth (an item's, with its quality and condition) times the
 * market's factor for it, the day's haggling and a stranger's or a war's dearness. At least a copper.
 */
export function askPrice(worth: number, def: string, grade: Grade, marketFactor: number, dear = 1, near = isTradeGood(def)): number {
  // (A trade good's price is rounded up, so that what a stall gives, rounded down, is always less.)
  if (near) return Math.max(1, Math.ceil(worth * TRADE_BUY[grade] * dear * marketFactor - 1e-9));
  return Math.max(1, Math.round(worth * BUY_FACTOR[grade] * dear * marketFactor));
}

/** What a stall gives for a thing: its worth times the market's factor and the share for its kind (0: nothing). */
export function offerPrice(worth: number, def: string, grade: Grade, marketFactor: number, near = isTradeGood(def)): number {
  const g = near ? TRADE_SELL[grade] : SELL_FACTOR[grade];
  return Math.max(0, Math.floor(worth * g * marketFactor));
}
