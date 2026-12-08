/**
 * What a game includes, chosen when it begins and changeable in play (docs/design/characters.md,
 * Attraction; backlog C6 and N5): attraction between people (on unless turned off), and the seedier
 * side of the towns (off unless turned on). Saved with the game.
 */
export interface ContentOptions {
  /** Who is drawn to whom, and what it changes (game/attraction.ts). */
  attraction: boolean;
  /** Gaming dens, bawdy houses, and dice and company in the taverns (backlog N5: game/vice.ts). */
  seedy: boolean;
}

/** A new game's content, and an older save's. */
export const DEFAULT_CONTENT: ContentOptions = { attraction: true, seedy: false };

/** Content as saved (or not), made whole. */
export function contentOf(d: Partial<ContentOptions> | undefined): ContentOptions {
  return { attraction: d?.attraction ?? DEFAULT_CONTENT.attraction, seedy: d?.seedy ?? DEFAULT_CONTENT.seedy };
}
