/**
 * Starting scenarios (docs/backlog.md, C1; docs/design/creation.md, How it begins): a choice at
 * the end of creation of how the game begins, besides the starting quest (actors/creation/hooks.ts).
 * Each sets where the wanderer is, what they have, the state they are in, and a first aim; the
 * game applies it when play begins (game/scenario.ts).
 */

export type ScenarioId = 'arrive' | 'robbed' | 'lost' | 'shipwrecked' | 'huntsman' | 'fisher' | 'hunter' | 'explorer';

export interface Scenario {
  id: ScenarioId;
  label: string;
  about: string;
  /** Offered only for a home on the coast. */
  coastal?: boolean;
}

export const SCENARIOS: readonly Scenario[] = [
  { id: 'arrive', label: 'Arriving in town', about: 'You arrive in your home town with what your life left you, as you are.' },
  { id: 'robbed', label: 'Robbed and left for dead', about: 'Robbers took everything but the clothes on your back, and left you hurt by the road, some way out of town.' },
  { id: 'lost', label: 'Lost in the wilds', about: 'You are lost in the country some hours from town, hungry and tired, with little food left.' },
  { id: 'shipwrecked', label: 'Shipwrecked', about: 'Your ship went down off the coast. Fisherfolk pulled you from the sea, soaked and frozen, with nothing but what you wore.', coastal: true },
  { id: 'huntsman', label: 'Out hunting', about: 'You are out on the hunt, a morning\'s walk from town, with a bow, arrows, snares and a knife.' },
  { id: 'fisher', label: 'A fisher\'s life', about: 'You begin in town with a rod, set lines and a fish spear, to fish for the market.' },
  { id: 'hunter', label: 'A hunter of monsters', about: 'You begin in town with a silvered dagger and torches, looking for a contract on the notice boards.' },
  { id: 'explorer', label: 'An explorer', about: 'You are on the road out of town with an old map, a rope and food for the way, and the country ahead better known to you.' },
];

export const SCENARIO_BY_ID = new Map(SCENARIOS.map((s) => [s.id, s]));

/** The scenarios offered for a home (shipwreck only on the coast). */
export function scenariosFor(coastal: boolean): Scenario[] {
  return SCENARIOS.filter((s) => !s.coastal || coastal);
}
