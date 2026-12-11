/**
 * Work in the field where the wanderer stands (game/session.ts): cutting brush and branches, and a
 * snare set or looked to. Kept apart from the session, which offers them.
 */
import type { PlaySession } from './session';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { BRUSH_TOOLS, clearBrush } from '../rules/tasks';
import { makeItem } from '../actors/items/item';
import { Mood, Skills } from '../actors/components';
import { Inventory } from '../actors/items/inventory';
import { Health } from '../actors/health';

/** Asks which way to cut brush (A), if there is a blade to cut with. */
export function startCut(ps: PlaySession): void {
  const g = ps.game, inv = ps.player?.get(Inventory);
  if (!inv || !BRUSH_TOOLS.some(([id]) => inv.d.items.some((i) => i.def === id))) {
    g.say('You have no blade to cut brush with: a machete, an axe, a hatchet, a sword or a knife.');
    return;
  }
  ps.hud.mode = 'cut';
  g.say('Cut brush in which direction?');
}

/** Sets a snare where the wanderer stands, or lifts one (P). */
export function snareHere(ps: PlaySession): void {
  const g = ps.game, inv = ps.player?.get(Inventory);
  if (!inv) return;
  if (g.z !== null || GROUND_TILES[g.map.ground(g.px, g.py)]?.name.startsWith('floor_')) {
    g.say('Snares are for setting out of doors, on the ground.');
    return;
  }
  const here = ps.snares.at(g.px, g.py);
  if (here) {
    ps.snares.lift(g.px, g.py);
    const wire = makeItem('snares');
    if (inv.stow(wire)) g.ground.put(g.px, g.py, [wire]);
    g.time += 30;
    g.say('You lift the snare and coil the wire.');
    ps.player?.changed();
    return;
  }
  const wire = inv.d.items.find((i) => i.def === 'snares');
  if (!wire) {
    g.say('You have no snare wire.');
    return;
  }
  if (wire.qty > 1) wire.qty -= 1;
  else inv.drop(wire.uid);
  ps.snares.set(g.px, g.py, g.time);
  g.time += 5 * 60;
  ps.player?.get(Skills)?.practise('survival', 0.2, g.time);
  g.say(`You set a snare here${ps.snares.list.length > 1 ? ` (${ps.snares.list.length} set)` : ''}. Come back for it later.`);
  ps.player?.changed();
}

/** Cuts away the bush or scrub beside the wanderer (game/tasks.ts, clearBrush). */
export function cutBrush(ps: PlaySession, dx: number, dy: number): void {
  const g = ps.game, a = ps.player, inv = a?.get(Inventory);
  if (!a || !inv) return;
  const x = g.px + dx, y = g.py + dy;
  const o = OBJECT_TILES[g.map.object(x, y)];
  if (o?.name !== 'bush' && o?.name !== 'scrub') {
    g.say(o && o.name !== 'none' && (o.name.startsWith('tree') || o.name === 'tree_trunk') ? 'A tree wants an axe and an afternoon, not a few strokes.' : 'There is no brush there to cut.');
    return;
  }
  const r = clearBrush(a, inv, o.name, g.time);
  if (!r) {
    g.say('You have no blade to cut brush with.');
    return;
  }
  g.map.setObject(x, y, 0);
  g.time += r.seconds;
  g.activity = 'work';
  g.say(r.text);
  if (r.mood) a.get(Mood)?.add(r.mood);
  // A fumble nicks the hand that holds the brush (actors/health.ts).
  if (r.mood?.id === 'cut-hand') a.get(Health)?.hurt({ kind: 'cut', sev: 1.5 + g.dice.random() * 2.5, region: 'hands', cause: 'a slip of your blade', now: g.time });
  if (r.wood) {
    const wood = makeItem('firewood');
    if (inv.stow(wood)) g.ground.put(g.px, g.py, [wood]);
  }
  ps.practice.flush();
  g.refresh();
}
