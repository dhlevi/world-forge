/** The fires found on the map (core local/tiles.ts, by name), by what each will do. */

/** Fires to cook at, and to work by. */
export const COOK_FIRES: ReadonlySet<string> = new Set(['campfire', 'hearth', 'oven', 'brazier', 'forge']);
/** Those with the smoke to cure meat and fish. */
export const SMOKE_FIRES: ReadonlySet<string> = new Set(['campfire', 'hearth', 'oven']);
/** Those a thing can be thrown on to feed. */
export const FED_FIRES: ReadonlySet<string> = new Set(['campfire', 'hearth']);
/** Those that will burn a thing to nothing. */
export const BURNING: ReadonlySet<string> = new Set(['campfire', 'hearth', 'forge', 'brazier', 'oven', 'furnace']);
