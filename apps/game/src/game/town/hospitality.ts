/**
 * What inns and taverns give, apart from the scene that offers it (screens/place-scene.ts), so that
 * it can be tested (from play, 8 December 2026):
 * - **prices by the town's market:** food and drink by the price of the staple food and of work, a
 *   room, a bath or a barber by the price of work (game/economy/markets.ts);
 * - **a tavern's drink:** a tankard is most of a pint; drinking one's fill, all there is room for;
 *   some taverns (six in ten) serve a bowl of pottage, less than an inn's meal;
 * - **what it did:** the needs' words before and after ("Thirst: Parched to Slaked");
 * - **provisions for the road** (from play, 21 December 2026): an inn, or a tavern that serves food,
 *   packs a day's food for the road (a loaf, dried meat, cheese every other day), for a day, three
 *   or five, at a fifth over what it would cost at market: useful in a village with little to buy.
 */
import { hashString } from '@worldforge/core/gen/rng';
import { Needs } from '../../actors/needs';
import { Inventory } from '../../actors/items/inventory';
import { itemValue, makeItem, type Item } from '../../actors/items/item';
import type { SitePlace } from '../../worker/protocol';
import type { PlaySession } from '../session';

/** A tavern's prices before the town's market (copper): a tankard, drinking one's fill, a bowl of pottage. */
export const DRINK = 2, FILL = 4, BOWL = 2;
/** The days of provisions an inn or a tavern packs at once, and its markup over the market. */
export const PROVISION_DAYS = [1, 3, 5], PROVISION_MARKUP = 1.2;

/** A day's food for the road (about 2,500 kcal), for so many days: a loaf a day, a strip of dried meat a day, a cheese every other day. */
export function provisions(days: number): Item[] {
  const out: Item[] = [];
  const add = (id: string, n: number) => {
    if (n > 0) out.push(makeItem(id, { qty: n }));
  };
  add('bread', days);
  add('dried_meat', days);
  add('cheese', Math.floor(days / 2));
  return out;
}

/** What so many days of provisions cost here (copper). */
export function provisionsPrice(s: PlaySession, days: number): number {
  const worth = provisions(days).reduce((t, i) => t + itemValue(i), 0);
  return localPrice(s, Math.ceil(worth * PROVISION_MARKUP), 'food');
}

/**
 * Buys so many days of provisions: paid for, packed away (what there is no room for is not bought).
 * Returns what came of it.
 */
export function buyProvisions(s: PlaySession, days: number): string {
  const inv = s.player?.get(Inventory);
  if (!inv) return '';
  const price = provisionsPrice(s, days);
  if (inv.money() < price) return `It comes to ${price} copper, and you have not got it.`;
  const packed: Item[] = [];
  for (const it of provisions(days)) {
    if (inv.stow(it)) break;
    packed.push(it);
  }
  if (!packed.length) return 'You have no room to carry it.';
  const all = provisions(days).length, paid = packed.length === all ? price : Math.max(1, Math.round((price * packed.length) / all));
  inv.pay(paid);
  s.player?.changed();
  const words = packed.map((i) => `${i.qty} ${i.qty > 1 ? (i.def === 'bread' ? 'loaves of bread' : i.def === 'cheese' ? 'cheeses' : 'strips of dried meat') : i.def === 'bread' ? 'loaf of bread' : i.def === 'cheese' ? 'cheese' : 'strip of dried meat'}`);
  const list = words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0];
  return `Provisions for the road, wrapped in a cloth: ${list}, for ${paid} copper.${packed.length < all ? ' (There was no room for the rest.)' : ''}`;
}

/** A tankard (litres), and the least drunk at one's fill. */
export const TANKARD_L = 0.6;

/** What a thing costs here, by the town's market: food and drink by the staple food and work, a service by work. */
export function localPrice(s: PlaySession, base: number, what: 'food' | 'service'): number {
  const mk = s.markets, m = mk.here();
  const f = !m ? 1 : what === 'food' ? 0.5 * mk.foodFactor(m) + 0.5 * mk.labour(m) : mk.labour(m);
  // (And the wanderer's name here: a known trader pays less, a known rogue more: game/law/reputation.ts.)
  return Math.max(1, Math.round(base * Math.max(0.5, Math.min(3, f || 1)) * s.reputation.buyFactor()));
}

/** Whether a tavern serves food. */
export function servesFood(p: SitePlace): boolean {
  return p.kind === 'tavern' && hashString(`${p.id}#food`) % 100 < 60;
}

/** The wanderer's needs in words, to tell later what a meal or a drink did. */
export function needWords(s: PlaySession): Record<string, string> {
  return { ...(s.player?.get(Needs)?.words() ?? {}) } as Record<string, string>;
}

/** What changed in the wanderer's needs since `before`, in words (" (Thirst: Parched to Slaked.)"), or nothing. */
export function needsChange(s: PlaySession, before: Record<string, string>): string {
  const after = needWords(s), names: Record<string, string> = { hunger: 'Hunger', thirst: 'Thirst', sleep: 'Sleep', clean: 'Cleanliness', stamina: 'Stamina' };
  const out = Object.keys(names).filter((k) => before[k] !== after[k]).map((k) => `${names[k]}: ${before[k] || 'fine'} to ${after[k] || 'fine'}`);
  return out.length ? ` (${out.join('; ')}.)` : '';
}

/** A drink at a tavern: a tankard, or one's fill. Returns the litres drunk. */
export function tavernDrink(s: PlaySession, fill: boolean): number {
  const n = s.player?.get(Needs);
  if (!n) return 0;
  return n.drink(fill ? Math.max(TANKARD_L, n.room().litres) : TANKARD_L);
}
