/**
 * What a game includes, chosen when it begins and changeable in play (docs/design/characters.md,
 * Attraction; backlog C6 and N5): attraction between people (on unless turned off), the seedier
 * side of the towns (off unless turned on), and whether harm can come to children (off unless turned
 * on). Saved with the game. (The fantasy peoples are a setting of the world, chosen beside these.)
 */
export interface ContentOptions {
  /** Who is drawn to whom, and what it changes (game/town/attraction.ts). */
  attraction: boolean;
  /** Gaming dens, bawdy houses, and dice and company in the taverns (backlog N5: game/town/vice.ts). */
  seedy: boolean;
  /** Harm can come to children (from play, 8 December 2026): off, no one can strike, shoot or fight a child, the wanderer or anyone else. */
  children: boolean;
  /** The most who may travel with the wanderer (docs/design/party.md): none to eight; how many one can lead is less, by Leadership. */
  companions: number;
}

export const COMPANIONS_MOST = 8;

/** Under this age, a child (spared harm unless the game's content says otherwise). */
export const CHILD_AGE = 16;

/** A new game's content, and an older save's. */
export const DEFAULT_CONTENT: ContentOptions = { attraction: true, seedy: false, children: false, companions: 5 };

/** Content as saved (or not), made whole. */
export function contentOf(d: Partial<ContentOptions> | undefined): ContentOptions {
  return { attraction: d?.attraction ?? DEFAULT_CONTENT.attraction, seedy: d?.seedy ?? DEFAULT_CONTENT.seedy, children: d?.children ?? DEFAULT_CONTENT.children, companions: Math.max(0, Math.min(COMPANIONS_MOST, Math.round(Number(d?.companions ?? DEFAULT_CONTENT.companions)) || 0)) };
}
