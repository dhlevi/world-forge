/**
 * Peg legs and hooks (backlog C8): what is strapped to the stump of a lost limb, and gives back part
 * of what was lost (actors/health.ts, the capacities):
 *
 * - **A peg leg** on a lost foot: three quarters of the foot's use; on a lost leg, half the leg's.
 * - **A hook** on a lost hand: about half the hand's use (no fingers); on a lost arm, a little.
 *
 * It is bought at a smithy (the hook) or a smithy or market (the peg), or carved oneself from a
 * stick of firewood (Carpentry, with a knife or a tool roll). It goes on only once the stump has
 * healed enough to bear it, and not on a festering one; until the stump is whole it bears less.
 * It can be taken off again and kept in the pack.
 */
import type { Actor } from '../actors/actor';
import { check } from '../actors/checks';
import { PART } from '../actors/components/index';
import { Health } from '../actors/health';
import type { Inventory } from '../actors/items/inventory';
import { itemName, makeItem, type Item } from '../actors/items/item';
import { usePortion } from './tasks';

/** The things strapped to a stump, and the limb they serve. */
export const PROSTHESES: Record<string, 'leg' | 'arm'> = { peg_leg: 'leg', hook_hand: 'arm' };

/** The stumps of a limb a thing could go on (the lower first: a lost foot before a lost leg). */
function stumps(h: Health, limb: 'leg' | 'arm'): string[] {
  const [low, high] = limb === 'leg' ? ['foot', 'leg'] : ['hand', 'arm'];
  const out: string[] = [];
  for (const s of ['l', 'r']) {
    if (h.d.lost.includes(`${high}.${s}`)) out.push(`${high}.${s}`);
    else if (h.d.lost.includes(`${low}.${s}`)) out.push(`${low}.${s}`);
  }
  return out;
}

/** Where a thing would go (a stump free of one), or why not. */
export function stumpFor(a: Actor, it: Item): { part: string } | { why: string } {
  const limb = PROSTHESES[it.def], h = a.get(Health);
  if (!limb || !h) return { why: 'It is not something to strap on.' };
  const free = stumps(h, limb).filter((p) => !h.d.fitted?.[p]);
  if (!free.length) return { why: stumps(h, limb).length ? 'You wear one already.' : limb === 'leg' ? 'You have both your feet.' : 'You have both your hands.' };
  const part = free[0];
  const w = h.d.wounds.find((x) => x.part === part);
  if (w?.infection !== undefined) return { why: 'The stump festers: it would not bear it.' };
  if (w && w.sev > w.start * 0.6) return { why: 'The stump is too raw to bear it yet.' };
  return { part };
}

/** Straps it to the stump; what is told. */
export function strapOn(a: Actor, inv: Inventory, it: Item): string {
  const at = stumpFor(a, it), h = a.get(Health);
  if ('why' in at || !h) return 'why' in at ? at.why : '';
  inv.drop(it.uid);
  it.loc = undefined;
  h.d.fitted = { ...(h.d.fitted ?? {}), [at.part]: it };
  a.changed();
  const name = PART.get(at.part)?.name ?? at.part;
  return it.def === 'peg_leg' ? `You strap the ${itemName(it)} to the stump of your ${name}. It is awkward at first, but you can walk on it.` : `You strap the ${itemName(it)} to the stump of your ${name}.`;
}

/** What is strapped on, by the part. */
export function fittedOn(a: Actor): { part: string; name: string; item: Item }[] {
  const f = a.get(Health)?.d.fitted ?? {};
  return Object.entries(f).map(([part, item]) => ({ part, name: PART.get(part)?.name ?? part, item }));
}

/** Takes it off, into the pack (or onto the ground, if there is no room: the caller's). */
export function unstrap(a: Actor, inv: Inventory, part: string): Item | null {
  const h = a.get(Health), it = h?.d.fitted?.[part];
  if (!h || !it) return null;
  const f = { ...(h.d.fitted ?? {}) };
  delete f[part];
  h.d.fitted = Object.keys(f).length ? f : undefined;
  a.changed();
  // stow says why not, if it cannot.
  return inv.stow(it) ? it : null;
}

/** Whether there is a stump a peg leg could go on, and wood to carve one from. */
export function canCarvePeg(a: Actor, inv: Inventory): string | null {
  const h = a.get(Health);
  if (!h || !stumps(h, 'leg').some((p) => !h.d.fitted?.[p])) return 'You have no need of a peg leg.';
  if (!inv.d.items.some((i) => i.def === 'firewood')) return 'You need a stick of firewood to carve it from.';
  if (!inv.d.items.some((i) => i.def === 'knife' || i.def === 'tool_roll' || i.def === 'dagger')) return 'You need a knife or a tool roll to carve it.';
  return null;
}

/** Carves a peg leg from firewood (Carpentry): an afternoon's work. */
export function carvePeg(a: Actor, inv: Inventory, now: number): { text: string; item: Item | null; seconds: number } {
  const wood = inv.d.items.find((i) => i.def === 'firewood');
  if (!wood) return { text: 'You need a stick of firewood to carve it from.', item: null, seconds: 0 };
  const r = check(a, 'carpentry', { difficulty: 20, now });
  usePortion(inv, wood);
  if (r.grade === 'fail' || r.grade === 'fumble') return { text: 'You whittle at the wood for hours, but it splits along the grain. It will not bear you.', item: null, seconds: 3 * 3600 };
  const item = makeItem('peg_leg', { quality: r.grade === 'fine' ? 'common' : 'poor' });
  return { text: r.grade === 'fine' ? 'You carve a stout peg leg, with a cup for the stump and straps cut from a spare belt.' : 'You carve a rough peg leg. It will do.', item, seconds: 3 * 3600 };
}
