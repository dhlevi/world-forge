/**
 * Contracts on monsters (docs/design/monsters.md; quests.md, Monster contracts, as built): the
 * beast a contract names waits at the place it names (a lair, a ruin). It is not left to the run of
 * the wild, where monsters are rare: when the wanderer comes within reach of the place on the local
 * map, it is placed there, once (again if it has been left behind and the wanderer comes back), to
 * be found by its signs, asleep by day if it goes by night.
 */
import { TILE_M } from '@worldforge/core/local/chunk';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import type { AnimalGroup, Spot } from '../../worker/protocol';
import type { QuestEngine } from './engine';
import type { QuestsCtx } from './engine';
import { metres } from './geo';
import type { QTask, Quest } from './model';
import { chebXY } from '../../util';

/** Within this (m) of the place, the beast is put there; it keeps this near it (tiles). */
const NEAR_M = 260, HOME_R = 14;

/** The id of the beasts a contract's task placed (to know whether they are still about). */
export const lurkId = (q: Quest, k: QTask) => `quest:${q.id}:${k.id}`;

/**
 * Defeat at a place: the beast waits there, placed as the wanderer comes near; or (a monster
 * contract's second way, `ambush`) it comes by night to where it struck, and is waited for there.
 */
export function lurk(e: QuestEngine, q: Quest, k: QTask, here: { lon: number; lat: number }): void {
  const s = e.s, g = s.game;
  if (k.done || !k.species?.length || s.state.mode !== 'local') return;
  const night = s.senses.presence().light < 0.35;
  // Where it struck, after dark: on the land's level only.
  const at = k.lair && g.z === (k.lair.z ?? null) && metres(here, k.lair) <= NEAR_M ? k.lair
    : k.ambush && night && g.z === null && metres(here, k.ambush) <= NEAR_M ? k.ambush : null;
  if (!at) return;
  const id = lurkId(q, k);
  for (const a of s.fauna.all()) if (a.g.id === id && !a.health?.dead) return;
  // Placed once; again only after the wanderer has been away a while (the beast has come back).
  if (k.placedAt !== undefined && g.time - k.placedAt < 6 * 3600) return;
  const sp = SPECIES_BY_ID.get(k.species[0]);
  if (!sp) return;
  // One that comes by night comes only then (to a town, it does not lie up there by day).
  if (k.byNight && s.senses.presence().light >= 0.35) return;
  if (!placeBeasts(s, id, sp.id, at, Math.max(1, Math.min(k.count ?? 1, sp.group[1])), at === k.lair ? (k.lair.z ?? null) : null)) return;
  k.placedAt = g.time;
}

/**
 * Puts a group of beasts of a kind on open ground within some eight tiles of a place (lon/lat; at a
 * level of the deep for a bounty there), out
 * of the wanderer's reach, `want` of them close together, as one group pinned on the map (it stays
 * near the place). False if the place is not on the map yet, or there is no room.
 */
export function placeBeasts(s: QuestsCtx, id: string, species: string, at: { lon: number; lat: number }, want: number, z: number | null = null): boolean {
  const g = s.game, sp = SPECIES_BY_ID.get(species);
  if (!sp) return false;
  const [mx, my] = s.travel.frame.fromLL(at.lon, at.lat);
  const cx = Math.floor(mx / TILE_M), cy = Math.floor(-my / TILE_M);
  if (!g.map.loaded(cx, cy)) return false;
  const open = (x: number, y: number) => g.map.loaded(x, y) && g.map.passableAt(x, y, z) && !!g.map.groundAt(x, y, z) && !GROUND_TILES[g.map.groundAt(x, y, z)]?.water && !s.fauna.at(x, y) && !(x === g.px && y === g.py);
  const r = () => g.dice.random();
  let spot: Spot | null = null;
  for (let i = 0; i < 80 && !spot; i++) {
    const x = cx + Math.round((r() - 0.5) * 16), y = cy + Math.round((r() - 0.5) * 16);
    if (open(x, y) && chebXY(x, y, g.px, g.py) > 6) spot = { x, y, z };
  }
  if (!spot) return false;
  const members: Spot[] = [spot];
  for (let i = 0; i < 40 && members.length < want; i++) {
    const x = spot.x + Math.round((r() - 0.5) * 4), y = spot.y + Math.round((r() - 0.5) * 4);
    if (open(x, y) && !members.some((m) => m.x === x && m.y === y)) members.push({ x, y, z });
  }
  const gr: AnimalGroup = { id, species: sp.id, members, home: { x: spot.x, y: spot.y, r: HOME_R }, water: null };
  s.fauna.pin(gr, g);
  return true;
}
