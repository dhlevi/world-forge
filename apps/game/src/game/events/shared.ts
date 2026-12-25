/** What several kinds of event do alike (game/events/kind.ts). */
import type { Actor } from '../../actors/actor';
import { Inventory } from '../../actors/items/inventory';
import { defOf, itemName, type Item } from '../../actors/items/item';
import { spoilStage } from '../../actors/items/spoil';
import { chebXY } from '../../util';
import type { Resident } from '../../world/population';
import type { EventData, Events } from '../events';
import type { QuestOption } from '../quests';
import type { EventKindDef } from './kind';

/** The first of an event's people, if they are within so many tiles of the wanderer. */
export function leaderNear(ev: Events, e: EventData, d = 2): Resident | null {
  const g = ev.s.game, r = ev.resident(e.people[0].p.id);
  return r && r.z === g.z && chebXY(r.x, r.y, g.px, g.py) <= d ? r : null;
}

/** The first of an event's people makes for the wanderer until they have met. */
export function makesFor(ev: Events, e: EventData): Resident | undefined {
  const g = ev.s.game, x = e.people[0], r = ev.resident(x.p.id);
  if (r && !e.done) x.p.plan[0].at = { x: g.px, y: g.py, z: null };
  return r;
}

/** An event that is over when nobody in it is fighting any more. */
export const overWhenFought: NonNullable<EventKindDef['tick']> = (ev, e) => {
  if (e.people.every((x) => !ev.resident(x.p.id)?.fight)) ev.end(e);
};

/** Food carried that could be shared: ready to eat, and not turned. */
export const sharable = (inv: Inventory | undefined): Item | undefined => inv?.d.items.find((i) => (defOf(i).food?.kcal ?? 0) > 0 && !defOf(i).food?.raw && spoilStage(i.def, i.aged) !== 'rotten');

/** The offer of it, in a talk. */
export function shareOption(ev: Events, e: EventData): QuestOption {
  const f = sharable(ev.s.player?.get(Inventory));
  return { id: `ev:${e.id}:feed`, label: f ? `Share your food (${itemName({ ...f, qty: 1 } as Item)})` : 'Share your food', why: f ? null : 'You carry nothing ready to eat.' };
}

/** A share of it given away; whether there was any. */
export function shareFood(a: Actor): boolean {
  const inv = a.need(Inventory), f = sharable(inv);
  if (!f) return false;
  if (f.uses && f.uses > 1) f.uses--;
  else inv.takeOne(f);
  a.changed();
  return true;
}
