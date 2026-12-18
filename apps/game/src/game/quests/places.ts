/**
 * Work in the places below and about (from play, 30 November 2026; game/quests/templates.ts,
 * PLACE_JOBS): what is known of a place (game/below/sites.ts) decides when such work is done.
 *
 * - **Defeat at a place** (clear it): every resident group the wanderer has found there dead, and
 *   at least one found; those not yet found (a level not yet gone down to) are not counted.
 * - **Lift at a place:** its dead laid to rest, or its curse lifted (game/below/residents.ts, the rites).
 * - **Retrieve from a place:** the thing the quest names is put in the place's chest, urn or tomb
 *   (or on its floor) the first time a numbered place of it is stocked beyond its entrance
 *   (game/below/below.ts), marked as the quest's; found and carried back, it is handed to the one who
 *   wants it.
 * - **Dispose of a thing** (the curses' own work: game/quests/templates.ts, CURSE_JOBS): the thing
 *   planted in a place, found and carried, then burnt in a fire (beside a lit fire, a hearth or a
 *   brazier), buried in a graveyard (standing on its ground), or set back by a road (standing on a
 *   road or track); or a fire kindled at the place itself with firewood carried (standing in it).
 *   From the skill menu, where the wanderer stands; done, the curse is lifted (game/below/curses.ts).
 */
import { makeItem, type Item } from '../../actors/items/item';
import type { QuestEngine } from './engine';
import type { QTask, Quest } from './model';
import { cap } from '../../util';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';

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

/** The things quests want put in a place, made now (once each): for its stocking (game/below/below.ts). */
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

/** Fires that burn a thing put in them. */
const FIRES = new Set(['campfire', 'hearth', 'forge', 'brazier', 'oven', 'furnace']);
/** Firewood needed to kindle a fire at a place. */
const KINDLING = 3;
/** Time spent at each way of disposing of a thing (s). */
const DISPOSE_S: Record<NonNullable<QTask['by']>, number> = { burn: 600, bury: 3600, set: 1800, kindle: 1800 };

/** What disposing of each thing is called in the skill menu. */
function disposeLabel(k: QTask): string {
  const what = k.plant?.name ?? 'it';
  switch (k.by) {
    case 'burn': return `Burn the ${what} in the fire`;
    case 'bury': return `Bury the ${what} here, in holy ground (an hour)`;
    case 'set': return `Set the ${what} up again by the road (half an hour)`;
    default: return 'Kindle the summer fire here again (half an hour)';
  }
}

/** Why a thing cannot be disposed of where the wanderer stands, if it cannot (null: it can). */
function whyNotDispose(e: QuestEngine, q: Quest, k: QTask): string | null {
  const g = e.s.game, x = g.px, y = g.py;
  if (k.by === 'kindle') {
    const inPlace = g.z !== null && e.s.below.roomsAbout().some((r) => r.place === k.place);
    if (!inPlace) return null;
    const wood = (e.inv?.d.items ?? []).filter((i) => i.def === 'firewood').reduce((n, i) => n + i.qty, 0);
    return wood < KINDLING ? `You need ${KINDLING} bundles of firewood to kindle it.` : '';
  }
  if (!carriedPlant(e, q, k)) return null;
  if (k.by === 'burn') {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (FIRES.has(OBJECT_TILES[g.map.objectAt(x + dx, y + dy, g.z)]?.name ?? '')) return '';
    return null;
  }
  if (k.by === 'bury') return g.z === null && (GROUND_TILES[g.map.ground(x, y)]?.name === 'grave_ground' || /graveyard|churchyard|cemetery|burial/i.test(g.areaAt(x, y) ?? '')) ? '' : null;
  if (k.by === 'set') return g.z === null && /^(road|track)$/.test(GROUND_TILES[g.map.ground(x, y)]?.name ?? '') ? '' : null;
  return null;
}

/** The things that can be disposed of where the wanderer stands, for the skill menu (`why`: why not yet). */
export function disposals(e: QuestEngine): { q: Quest; k: QTask; label: string; why: string | null }[] {
  const out: { q: Quest; k: QTask; label: string; why: string | null }[] = [];
  for (const q of e.active()) for (const p of q.parts) for (const k of p.tasks) {
    if (k.type !== 'dispose' || k.done) continue;
    const why = whyNotDispose(e, q, k);
    if (why !== null) out.push({ q, k, label: disposeLabel(k), why: why || null });
  }
  return out;
}

/** Disposes of the thing: the time it takes, the thing gone (or the firewood burnt), the task done, and the curse lifted. */
export async function dispose(e: QuestEngine, q: Quest, k: QTask): Promise<void> {
  const g = e.s.game;
  if (!(await e.s.field.work(DISPOSE_S[k.by ?? 'kindle'], k.by === 'bury' ? 'Digging a grave' : 'At the work of the curse')).done) return;
  const inv = e.inv;
  if (k.by === 'kindle') {
    let n = KINDLING;
    for (const it of [...(inv?.d.items ?? [])]) {
      if (n <= 0 || it.def !== 'firewood') continue;
      const take = Math.min(n, it.qty);
      n -= take;
      if (take >= it.qty) inv?.drop(it.uid);
      else it.qty -= take;
    }
  } else {
    const it = carriedPlant(e, q, k);
    if (it) inv?.drop(it.uid);
  }
  e.s.player?.changed();
  k.done = true;
  const said: Record<NonNullable<QTask['by']>, string> = {
    burn: `The ${k.plant?.name} goes into the fire. It burns with a stink and a hiss, and something like a voice dies away in the smoke.`,
    bury: `You bury the ${k.plant?.name} in holy ground and say the words over them. The wind drops, and for a moment the air is very still.`,
    set: `You set the ${k.plant?.name} up again by the road, where the old marks on it say it belongs.`,
    kindle: 'You kindle a fire at the heart of the curse, and feed it until it roars. Warmth spreads from it, more than any fire should give.',
  };
  g.say(said[k.by ?? 'kindle']);
  e.fact(q, { act: 'lifted', what: k.label });
  if (k.lifts) {
    if (k.place) e.s.sites.cleanse(k.place, g.time);
    if (k.heart !== undefined) e.s.curses.lift(k.heart);
  }
  g.say(`${cap(k.label)}: that is done for "${q.title}".`);
  e.s.redraw();
}
