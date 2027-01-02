/**
 * A new life in an old world (docs/design/combat.md, permadeath; from play, 21 December 2026; decided
 * with the user: the world's history stays). When a wanderer dies, a new character may be made in
 * the same world: the world is laid out in the old game's frame (its start), the new character set
 * down at their own home, and what happened in the world stays:
 *
 * - **The land:** objects changed, ground burnt or dug, roofs fallen in; things left lying about;
 *   fires still burning; beasts gone from the land or lying wounded; herbs gathered, veins worked.
 * - **The people:** the dead stay dead; the people's own records before the law (the cells, the
 *   stocks, the brand); the towns' outbreaks and vermin; the markets and the realms as they stood.
 * - **Places:** the places below cleared and searched, cursed lands lifted, labyrinths, households.
 * - **The dead wanderer:** their body where they fell, with all they carried on it.
 *
 * Nothing of the old character carries over: not their fame, crimes, debts, ties, quests, magic,
 * beasts, camps or snares; what the people thought of them; nor what they knew of the map. The new
 * life begins the morning after the last game's time, in the same calendar.
 */
import { Actor } from '../../actors/actor';
import { Inventory } from '../../actors/items/inventory';
import { coinsOf } from '../../actors/items/coin';
import { makeItem, type Item } from '../../actors/items/item';
import { Body, Identity } from '../../actors/components/index';
import type { SaveFile } from '../save';
import type { PlaySession } from '../session';

/** When the new life begins: the morning after the old game's time (eight o'clock). */
export function heritageStart(h: SaveFile): number {
  return (Math.floor(h.time / 86400) + 1) * 86400 + 8 * 3600;
}

/** What of an old game's world a new life there keeps (into a new session, before play). */
export function inherit(s: PlaySession, h: SaveFile): void {
  const g = s.game, map = g.map;
  map.importChanges(h.changes, h.floors?.changes);
  map.importKept(h.kept ?? [], h.roofsGone ?? []);
  map.importFloorsKept(h.dug ?? []);
  // Things left about, and the dead wanderer's body where they fell, with all they carried.
  const body = deadBody(h), onFloor = typeof h.player.z === 'number';
  g.ground.import(h.ground, [...(h.floors?.ground ?? []), ...(body.length && onFloor ? [[h.player.x, h.player.y, h.player.z!, body] as [number, number, number, Item[]]] : [])]);
  if (body.length && !onFloor) g.ground.put(h.player.x, h.player.y, body);
  // The people: the dead, and their own records before the law.
  for (const id of h.people?.dead ?? []) s.people.dead.add(id);
  s.folkLaw.import(h.folkLaw);
  // The land, the places and the towns, as they stood.
  const w = h.wild;
  if (w) {
    s.herbs.import(w.herbs);
    s.mining.import(w.mining);
    s.diving.import(w.diving);
    s.fires.import(w.fires);
    s.digging.import(w.digging);
    for (const id of w.gone ?? []) s.fauna.gone.add(id);
    s.fauna.importWounded(w.wounded);
  }
  const p = h.places;
  if (p) {
    s.below.import(p.below);
    s.sites.import(p.sites);
    s.curses.import(p.curses);
    s.labyrinths.import(p.labyrinths);
    s.households.import(p.households);
  }
  // Whose each town is, and who rules; and a crown of the dead one's, with nobody to follow them (game/war/rule.ts).
  if (h.campaigns) s.campaigns.import({ ...h.campaigns, crown: undefined, pending: undefined, armies: h.campaigns.armies.map(({ led: _l, second, bound: _b, ...a }) => ({ ...a, by: second ?? a.by })) });
  if (h.rule || h.crown) s.rule.import({ month: -1, by: {}, gov: {}, ...h.rule, ...(h.crown ? { open: h.crown.realm } : {}) });
  if (h.sickness) {
    s.epidemics.import(h.sickness.epidemics);
    s.pests.import(h.sickness.pests);
  }
  if (h.economy) {
    s.realms.import(h.economy.realms);
    s.markets.import(h.economy.markets);
  }
  // What lies on the world, and what was ended (game/story/cataclysm.ts): the new life has heard of it, and knows nothing against it.
  s.cataclysm.import(h.cataclysm);
  if (s.cataclysm.d.now) Object.assign(s.cataclysm.d.now, { keys: {}, seen: undefined, heard: undefined, serve: undefined });
  // (The fey do not know the new life. They know the old one's name, and nobody else's.)
  g.say(`A new life begins in the world where ${deadName(h)} lived and died.`);
}

/** The old wanderer's name, as the log tells it. */
function deadName(h: SaveFile): string {
  const id = h.character?.components.identity as { full?: string } | undefined;
  return id?.full ?? h.dead?.name ?? 'another';
}

/** The old wanderer's body, and all they carried on it (the body first, the rest inside it). */
export function deadBody(h: SaveFile): Item[] {
  if (!h.character) return [];
  const a = Actor.fromJSON(h.character);
  const inv = a.get(Inventory);
  const body = makeItem('corpse', { name: `body of ${a.get(Identity)?.d.full ?? deadName(h)}` });
  body.kg = a.get(Body)?.d.weightKg ?? 70;
  const things: Item[] = [];
  for (const it of inv?.d.items ?? []) things.push({ ...it, loc: it.loc && it.loc.at === 'in' ? it.loc : { at: 'in', parent: body.uid } });
  for (const c of coinsOf(inv?.d.copper ?? 0)) things.push({ ...c, loc: { at: 'in', parent: body.uid } });
  return [body, ...things];
}
