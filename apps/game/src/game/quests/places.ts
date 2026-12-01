/**
 * Work in the places below and about (from play, 30 November 2026; game/quests/templates.ts,
 * PLACE_JOBS): what is known of a place (game/sites.ts) decides when such work is done.
 *
 * - **Defeat at a place** (clear it): every resident group the wanderer has found there dead, and
 *   at least one found; those not yet found (a level not yet gone down to) are not counted.
 * - **Lift at a place:** its dead laid to rest, or its curse lifted (game/residents.ts, the rites).
 * - **Retrieve from a place:** the thing the quest names is put in the place's chest, urn or tomb
 *   (or on its floor) the first time a numbered place of it is stocked beyond its entrance
 *   (game/below.ts), marked as the quest's; found and carried back, it is handed to the one who
 *   wants it.
 */
import { makeItem, type Item } from '../../actors/items/item';
import type { QuestEngine } from './engine';
import type { QTask, Quest } from './model';
import { cap } from '../../util';

/** Whether every resident group known in a place is dead (and some are known). */
export function placeCleared(e: QuestEngine, place: string): boolean {
  const mine = [...e.s.sites.rooms.entries()].filter(([k]) => k.split(':')[1] === place).map(([, d]) => d);
  return mine.length > 0 && mine.every((d) => d.clearedAt !== undefined);
}

/** Defeat at a place: done when the place is cleared. */
export function clears(e: QuestEngine, q: Quest, k: QTask): void {
  if (k.done || !k.place || !placeCleared(e, k.place)) return;
  k.done = true;
  e.fact(q, { act: 'cleared', where: k.label.replace(/^Clear /, '').replace(/ of all that lives there$/, '') });
  e.s.game.say(`${cap(k.label)}: that is done for "${q.title}".`);
}

/** Lift at a place: done when its dead are laid to rest, or its curse lifted. */
export function lifts(e: QuestEngine, q: Quest, k: QTask): void {
  if (k.done || !k.place || !e.s.sites.places.get(k.place)?.cleansed) return;
  k.done = true;
  e.fact(q, { act: 'lifted', what: k.label });
  e.s.game.say(`${cap(k.label)}: that is done for "${q.title}".`);
}

/** The things quests want put in a place, made now (once each): for its stocking (game/below.ts). */
export function plantsFor(e: QuestEngine, place: string): Item[] {
  const out: Item[] = [];
  for (const q of e.active()) for (const p of q.parts) for (const k of p.tasks) {
    if (k.done || k.planted || k.place !== place || !k.plant) continue;
    k.planted = true;
    out.push({ ...makeItem(k.plant.def), name: k.plant.name, quest: q.id });
  }
  return out;
}

/** The thing a retrieve task planted, if carried. */
export function carriedPlant(e: QuestEngine, q: Quest, k: QTask): Item | undefined {
  return e.inv?.d.items.find((i) => i.quest === q.id && i.def === k.plant?.def && i.name === k.plant?.name);
}
