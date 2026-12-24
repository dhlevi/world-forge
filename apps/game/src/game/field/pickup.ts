/**
 * Taking up what lies underfoot with one key (`,`; from play, 22 December 2026): the top thing on the
 * wanderer's own tile, stowed where it best goes, as the inventory would (screens/inventory.ts).
 */
import { itemName } from '../../actors/items/item';
import { Inventory } from '../../actors/items/inventory';
import { storageAt } from '../ground';
import type { PlaySession } from '../session';

/** Takes up the top thing underfoot; says what came of it. Returns whether something was taken. */
export function pickUpHere(s: PlaySession): boolean {
  const g = s.game, inv = s.player?.get(Inventory);
  if (!inv || s.state.mode !== 'local') return false;
  if (storageAt(g.map, g.px, g.py) && s.locks.shut(g.px, g.py, g.z)) {
    g.say('It is locked.');
    return false;
  }
  // (The last laid down lies on top.)
  const here = g.ground.at(g.px, g.py), it = here[here.length - 1];
  if (!it) {
    g.say('There is nothing here to pick up.');
    return false;
  }
  const name = itemName(it), tree = g.ground.take(g.px, g.py, it.uid);
  let said = `You pick up the ${name}.`;
  if (it.def === 'coins') {
    inv.earn(it.qty, undefined, 'purse');
    said = `You pick up ${it.qty} copper.`;
  } else {
    const why = inv.stow(tree[0], tree.slice(1));
    if (why) {
      g.ground.put(g.px, g.py, tree);
      g.say(why);
      return false;
    }
  }
  const left = here.length - 1;
  g.say(`${said}${left ? ` (${left} more thing${left === 1 ? '' : 's'} here.)` : ''}`);
  s.player?.changed();
  s.advance(3);
  g.refresh();
  return true;
}
