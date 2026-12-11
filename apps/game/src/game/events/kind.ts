/**
 * A kind of event (game/events.ts; docs/design/quests.md, The storyteller): an entry of its own, as
 * the quests' task types are (game/quests/checks.ts). The storyteller chooses when and where; each
 * kind says how it begins, how it goes on, and what can be said and done in it.
 */
import type { Actor } from '../../actors/actor';
import type { Resident } from '../../world/population';
import type { QuestOption } from '../quests';
import type { EventData, EventPerson, Events } from '../events';

export interface EventKindDef {
  /** Sets its people down near the wanderer and tells the log; false if it could not be. */
  place(ev: Events, e: EventData, say: (t: string) => void): Promise<boolean>;
  /** Each turn while it is on and its time has not run out; `near` is whether one is beside the wanderer. */
  tick?(ev: Events, e: EventData, near: (r: Resident | undefined) => boolean): void;
  /** What can be said to one of its people (in a talk). */
  options?(ev: Events, e: EventData, x: EventPerson): QuestOption[];
  /** What each of those does, by the last part of its id; returns what came of it. */
  acts?: Record<string, (ev: Events, e: EventData, a: Actor) => string>;
}
