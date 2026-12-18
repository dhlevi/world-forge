/**
 * What inns and taverns give, apart from the scene that offers it (screens/place-scene.ts), so that
 * it can be tested (from play, 8 December 2026):
 * - **prices by the town's market:** food and drink by the price of the staple food and of work, a
 *   room, a bath or a barber by the price of work (game/economy/markets.ts);
 * - **a tavern's drink:** a tankard is most of a pint; drinking one's fill, all there is room for;
 *   some taverns (six in ten) serve a bowl of pottage, less than an inn's meal;
 * - **what it did:** the needs' words before and after ("Thirst: Parched to Slaked").
 */
import { hashString } from '@worldforge/core/gen/rng';
import { Needs } from '../../actors/needs';
import type { SitePlace } from '../../worker/protocol';
import type { PlaySession } from '../session';

/** A tavern's prices before the town's market (copper): a tankard, drinking one's fill, a bowl of pottage. */
export const DRINK = 2, FILL = 4, BOWL = 2;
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
