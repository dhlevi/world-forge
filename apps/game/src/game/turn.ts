/**
 * The order of a turn (docs/architecture.md, Time and order). After every action and travel step
 * the session's `tick` runs, in three phases:
 *
 * 1. **The world** (`WORLD_ORDER`): the simulations that go on whether or not the wanderer is near,
 *    each from what those before it have settled this turn. The order matters:
 *    - the epidemics before the markets (sickness moves prices: `Markets.mods`);
 *    - the realms before the markets (wars, harvests and a thinned coin move prices) and before the
 *      coin (a realm's coin is reckoned from its fineness);
 *    - the markets before the coin (the coin of the place is the realm of the market about);
 *    - the coin before the train (a beast stolen loses its load, not the purse) and the rest.
 * 2. **The bubble** (`PlaySession.bubbleTurn`): on the local map only, the people and animals about
 *    the wanderer, the law, the quests and the storyteller's events, the places below, traps.
 * 3. **The body** (`PlaySession.bodyTurn`): camps and fires, the air and the weather on the
 *    wanderer, the cast's clock (needs, health), the light carried, skills at work, and death.
 */

/** A part of the world that runs once a turn. */
export interface Runs {
  run(): void;
}

/** The world's simulations, in the order a turn runs them (see above). */
export const WORLD_ORDER = ['curses', 'epidemics', 'realms', 'markets', 'coins', 'train', 'pests', 'zoonoses'] as const;

export type WorldPart = (typeof WORLD_ORDER)[number];

/** Runs the world's simulations in their order. */
export function runWorld(parts: Record<WorldPart, Runs>): void {
  for (const k of WORLD_ORDER) parts[k].run();
}
