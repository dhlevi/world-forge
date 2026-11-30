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
import { metres } from './geo';
import type { QTask, Quest } from './model';

/** Within this (m) of the place, the beast is put there; it keeps this near it (tiles). */
const NEAR_M = 260, HOME_R = 14;

/** The id of the beasts a contract's task placed (to know whether they are still about). */
export const lurkId = (q: Quest, k: QTask) => `quest:${q.id}:${k.id}`;

/** Defeat at a place: the beast waits there, placed as the wanderer comes near. */
export function lurk(e: QuestEngine, q: Quest, k: QTask, here: { lon: number; lat: number }): void {
  const s = e.s, g = s.game;
  if (k.done || !k.lair || !k.species?.length || s.state.mode !== 'local' || g.z !== null) return;
  if (metres(here, k.lair) > NEAR_M) return;
  const id = lurkId(q, k);
  for (const a of s.fauna.all()) if (a.g.id === id && !a.health?.dead) return;
  // Placed once; again only after the wanderer has been away a while (the beast has come back).
  if (k.placedAt !== undefined && g.time - k.placedAt < 6 * 3600) return;
  const sp = SPECIES_BY_ID.get(k.species[0]);
  if (!sp) return;
  // One that comes by night comes only then (to a town, it does not lie up there by day).
  if (k.byNight && s.senses.presence().light >= 0.35) return;
  const [mx, my] = s.travel.frame.fromLL(k.lair.lon, k.lair.lat);
  const cx = Math.floor(mx / TILE_M), cy = Math.floor(-my / TILE_M);
  if (!g.map.loaded(cx, cy)) return;
  const open = (x: number, y: number) => g.map.loaded(x, y) && g.map.passableAt(x, y, null) && !GROUND_TILES[g.map.groundAt(x, y, null)]?.water && !s.fauna.at(x, y) && !(x === g.px && y === g.py);
  const r = () => g.dice.random();
  let at: Spot | null = null;
  for (let i = 0; i < 80 && !at; i++) {
    const x = cx + Math.round((r() - 0.5) * 16), y = cy + Math.round((r() - 0.5) * 16);
    if (open(x, y) && Math.max(Math.abs(x - g.px), Math.abs(y - g.py)) > 6) at = { x, y, z: null };
  }
  if (!at) return;
  const want = Math.max(1, Math.min(k.count ?? 1, sp.group[1]));
  const members: Spot[] = [at];
  for (let i = 0; i < 40 && members.length < want; i++) {
    const x = at.x + Math.round((r() - 0.5) * 4), y = at.y + Math.round((r() - 0.5) * 4);
    if (open(x, y) && !members.some((m) => m.x === x && m.y === y)) members.push({ x, y, z: null });
  }
  const gr: AnimalGroup = { id, species: sp.id, members, home: { x: at.x, y: at.y, r: HOME_R }, water: null };
  s.fauna.pin(gr, g);
  k.placedAt = g.time;
}
