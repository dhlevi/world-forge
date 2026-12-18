/**
 * Alchemy's trade (docs/design/alchemy.md, Stage A4b): who buys alchemy's goods and for what, apart
 * from the shop's screen (screens/shop.ts) so that it can be tested on its own.
 *
 * - **Who deals in them:** the apothecary, the witch and the guild of alchemists (an alchemist sells
 *   as an apothecary does). They buy ingredients and potions near their worth (as a trade good is
 *   bought: `TRADE_SELL`), and sell their own potions of the day at twice their worth.
 * - **A market or a store** buys them as it buys anything used (`SELL_FACTOR`); fresh plants, which
 *   spoil in days, at half that.
 * - **Poison** (a potion or oil whose harm is poison) is bought only by an apothecary or the guild
 *   where the law of the place allows it, at half; else by a fence, at its full worth
 *   (game/law/factions.ts). A witch who thinks well enough of the wanderer sells it.
 */
import type { Grade } from '../../actors/checks';
import { itemValue, type Item } from '../../actors/items/item';
import { INGREDIENT_OF_DEF } from '../../rules/alchemy';
import { poisonous } from '../../rules/oils';
import { forbidsPoison } from '../../world/law';
import { isTradeGood, offerPrice, TRADE_SELL } from '../economy/stall-prices';

/** Those whose own trade alchemy's goods are. */
export const ALCHEMY_TRADES = ['apothecary', 'witch', 'guild:alchemists'];
/** What those who make potions ask for them, over their worth. */
export const POTION_MARKUP = 2;
/** How well a witch must think of the wanderer to sell them poison. */
export const WITCH_TRUST = 30;
/** What a market gives for fresh plants, of what it gives for other things used. */
export const FRESH_AT_MARKET = 0.5;

/** Whether a thing is one of alchemy's goods: an ingredient, or a potion or oil. */
export const alchemyGood = (it: Item): boolean => !!(it.ing || it.potion || INGREDIENT_OF_DEF.has(it.def));

/** Whether a place's tags (its kind, role and what it sells as) make it one that deals in alchemy's goods. */
export const dealsInAlchemy = (tags: ReadonlySet<string>): boolean => ALCHEMY_TRADES.some((t) => tags.has(t));

/** Whether poison is bought at a place: an apothecary or the guild, where the law of the settlement does not forbid it. */
export function buysPoison(tags: ReadonlySet<string>, settlementId: string | undefined): boolean {
  return (tags.has('apothecary') || tags.has('guild:alchemists')) && !!settlementId && !forbidsPoison(settlementId);
}

/**
 * Whether a place buys one of alchemy's goods: true or false, or undefined where it is not one (or
 * the place's ordinary trade decides: a market buying a herb).
 */
export function buysAlchemy(it: Item, tags: ReadonlySet<string>, settlementId: string | undefined): boolean | undefined {
  if (!alchemyGood(it)) return undefined;
  if (poisonous(it)) return buysPoison(tags, settlementId);
  return dealsInAlchemy(tags) ? true : undefined;
}

/**
 * What a place gives for one of alchemy's goods (copper), or undefined where its ordinary price
 * stands: near its worth to those who deal in them (poison at half), a fresh plant at half the usual
 * share to anyone else.
 */
export function alchemyOffer(it: Item, tags: ReadonlySet<string>, grade: Grade, sellFactor = 1): number | undefined {
  if (!alchemyGood(it) || isTradeGood(it.def)) return undefined;
  if (dealsInAlchemy(tags)) return Math.max(0, Math.floor(itemValue(it) * TRADE_SELL[grade] * (poisonous(it) ? 0.5 : 1)));
  if (it.def === 'ingredient') return Math.floor(offerPrice(itemValue(it), it.def, grade, sellFactor) * FRESH_AT_MARKET);
  return undefined;
}
