/** Some people who come upon the wanderer where they stand, out of doors, meaning them harm: set down a little way off, armed, and at it. */
import { Inventory } from '../../actors/items/inventory';
import { makeItem } from '../../actors/items/item';
import type { PlacedPerson } from '../../worker/protocol';
import type { Intent } from '../../world/folk-fight';
import type { PlaySession } from '../session';

/** Whether they could come upon the wanderer now: on the road or the land, in the open, out of any town, with nothing else going on. */
export function couldCome(s: PlaySession): boolean {
  return !(s.state.dead || s.battles.b || s.voyages.active || s.justice.held || s.prison.d || s.court.busy || s.deck.on || s.game.z !== null || s.state.mode === 'deep' || s.justice.settlement() || s.pursuer());
}
/** Those who found a place to stand. (The first has a sword, and the rest have spears.) */
export function comeUpon(s: PlaySession, folk: PlacedPerson[], intent: Intent): PlacedPerson[] {
  if (s.state.mode === 'travel') s.toLocal();
  if (s.state.mode !== 'local') return [];
  const g = s.game, here = { x: g.px, y: g.py, z: null }, out: PlacedPerson[] = [];
  folk.forEach((f, i) => {
    const p: PlacedPerson = { ...f, plan: [{ from: 0, to: 24, act: 'work', place: 'out', at: here }] }, r = s.people.bring(p, g, here, 6, 13, () => g.dice.random());
    if (!r) return;
    // (One who was about already is who they were, but for what they have come for.)
    Object.assign(r.p, { template: p.template, homeId: p.homeId });
    const inv = r.actor.get(Inventory);
    if (inv && !inv.held('right')) inv.put(makeItem(i ? 'spear' : 'sword', { quality: 'common' }), { at: 'hand', hand: 'right' });
    out.push(p);
    s.strife.start(r, intent, 'player', g.time);
  });
  return out;
}
