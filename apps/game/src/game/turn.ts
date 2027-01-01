/**
 * The order of a turn (docs/architecture.md, Time and order). After every action and travel step
 * the session's `tick` runs, in three phases:
 *
 * 1. **The world** (`WORLD_ORDER`): the simulations that go on whether or not the wanderer is near,
 *    each from what those before it have settled this turn. The order matters:
 *    - the epidemics before the markets (sickness moves prices: `Markets.mods`);
 *    - the realms before the markets (wars, harvests and a thinned coin move prices) and before the
 *      coin (a realm's coin is reckoned from its fineness);
 *    - the campaigns after the realms (who is at war) and before the markets (whose a town is, and a siege);
 *    - the markets before the coin (the coin of the place is the realm of the market about);
 *    - the coin before the train (a beast stolen loses its load, not the purse) and the rest.
 * 2. **The bubble** (`PlaySession.bubbleTurn`): on the local map only, the people and animals about
 *    the wanderer, the law, the quests and the storyteller's events, the places below, traps.
 * 3. **The body** (`PlaySession.bodyTurn`): camps and fires, the air and the weather on the
 *    wanderer, the cast's clock (needs, health), the light carried, skills at work, and death.
 * 4. **After the body** (`TIMED_ORDER`): the spells and workings at work, the faith's hour, the
 *    fires and the floods, each action or once an hour (a part says which here, not by a clock of
 *    its own).
 */

/** A part of the world that runs once a turn. */
export interface Runs {
  run(): void;
}

/** The world's simulations, in the order a turn runs them (see above). */
export const WORLD_ORDER = ['curses', 'epidemics', 'realms', 'campaigns', 'markets', 'coins', 'train', 'pests', 'zoonoses'] as const;

export type WorldPart = (typeof WORLD_ORDER)[number];

/** How often a part after the body runs: after every action (and travel step), or once each game hour. */
export type Cadence = 'action' | 'hour';

/**
 * The parts after the body, in their order (architecture review, 18 December 2026): the spells and
 * the body's magic before the fires (a fire-pot's flames from the oils after the fires spread).
 */
export const TIMED_ORDER = [
  ['magic', 'action'], ['alchemy', 'action'], ['imbuing', 'action'], ['placed', 'action'], ['servants', 'action'],
  ['bodyMagic', 'action'], ['sigils', 'action'], ['shapes', 'action'],
  // Drink and dirt as the faith judges them; sparks from camp fires; floods and fires afar; a dam breaking.
  ['devotion', 'hour'], ['sparks', 'hour'], ['hazards', 'hour'], ['digging', 'hour'],
  // What is thrown or laid on a burning fire is burnt (game/field/burnables.ts).
  ['burnables', 'action'],
  ['fires', 'action'], ['oils', 'action'], ['cursing', 'action'],
  // The prisoner's day in the cells: meals, water, the gaoler, the end of the term (game/law/prison.ts).
  ['prison', 'action'],
  // A homestead's roofs put back on the map, and its last visit (game/home/homestead.ts).
  ['homesteads', 'action'],
  // Its fields, each day's weather passing over them (game/field/farming.ts).
  ['farms', 'hour'],
  // Its beasts: on the map about the wanderer, each day passing over them (game/home/livestock.ts).
  ['stock', 'action'],
  // The world that comes to it: how known it is, callers, thieves, the tax (game/home/home-world.ts); and the neighbours' houses (game/home/neighbours.ts).
  ['homeWorld', 'hour'], ['neighbours', 'action'],
  // Hands hired for the homestead: following, at work there, or their time up (game/home/hands.ts).
  ['hands', 'action'],
  // The party: following, coming to the wanderer's aid, their pay and their leaving (game/party/party.ts).
  ['party', 'action'],
  // Others in the trade, and what they are at (game/story/rivals.ts).
  ['rivals', 'hour'],
  // The great foes at work in the world: their clocks (game/story/menaces.ts).
  ['menaces', 'hour'],
] as const satisfies readonly (readonly [string, Cadence])[];

export type TimedPart = (typeof TIMED_ORDER)[number][0];

/** Runs the parts after the body in their order, each when its cadence comes round; `dt` is the game seconds since the last run. */
export class Timetable {
  private last = 0;

  run(t: number, parts: Record<TimedPart, (t: number, dt: number) => void>): void {
    const dt = Math.max(0, t - this.last), hour = Math.floor(t / 3600) !== Math.floor(this.last / 3600);
    for (const [k, every] of TIMED_ORDER) if (every === 'action' || hour) parts[k](t, dt);
    this.last = t;
  }
}

/** Runs the world's simulations in their order. */
export function runWorld(parts: Record<WorldPart, Runs>): void {
  for (const k of WORLD_ORDER) parts[k].run();
}
