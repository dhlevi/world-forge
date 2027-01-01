/**
 * What the quest engine (game/quests.ts) gives its modules (game/quests/checks.ts and world.ts):
 * the session, and the few acts that change a quest's record. A type only, so the modules do not
 * import the engine (docs/architecture.md: no import cycles).
 */
import type { Inventory } from '../../actors/items/inventory';
import type { PlaySession } from '../session';
import type { Fact, Quest } from './model';

/**
 * What the quests use of the game (docs/architecture.md, The session: a part declares what it
 * uses): the parts of the session the engine and its modules reach, by name.
 */
export type QuestsCtx = Pick<PlaySession, 'campaigns' | 'soldiering' | 'warband' | 'fey' | 'service' | 'cataclysm' | 'advance' | 'alchemy' | 'below' | 'curses' | 'deep' | 'epidemics' | 'factions' | 'fauna' | 'field' | 'game' | 'hereSite' | 'justice' | 'law' | 'magic' | 'markets' | 'menaces' | 'o' | 'people' | 'pests' | 'player' | 'politics' | 'redraw' | 'reputation' | 'rivals' | 'rouse' | 'senses' | 'sites' | 'sky' | 'state' | 'strife' | 'ties' | 'townCulture' | 'townPlacesFor' | 'travel' | 'voyages' | 'whereabouts' | 'world'>;

export interface QuestEngine {
  readonly s: QuestsCtx;
  /** Adds a plain fact to a quest's record (told in words by game/quests/telling.ts). */
  fact(q: Quest, f: Omit<Fact, 't'>): void;
  /** Closes a quest the world has ended. */
  close(q: Quest, state: 'expired' | 'overtaken' | 'waived' | 'failed', why: string): void;
  /** Whether a role is filled and still valid. */
  valid(q: Quest, key: string): boolean;
  /** The wanderer's inventory. */
  readonly inv: Inventory | undefined;
  /** The quests in hand. */
  active(): Quest[];
  /** Says something while acting, returned to the talk or the place with what came of it. */
  say(text: string): void;
}
