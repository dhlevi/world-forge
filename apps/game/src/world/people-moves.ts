/**
 * The people about as world/strife.ts and the events move them (world/population.ts): one admitted
 * or summoned near the wanderer, brought or set near a place, chasing, stepping toward or aside,
 * released from a fight, killed, or afraid. Apart from the people's own days.
 */
import type { Population, PopulationView, Resident } from './population';
import { DIRS8, tileKey } from './people-shared';
import { OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { figureOf } from '../actors/figure';
import type { PlacedPerson } from '../worker/protocol';
import { findPath, OPENABLE, walkable, type PathMap } from './paths';
import { FEAR } from './opinions';
import { chebXY } from '../util';

/** A new person among them, not yet placed. */
export function admit(pop: Population, p: PlacedPerson, g: PopulationView): Resident {
  const actor = pop.actorOf(p);
  const nr: Resident = {
    p, actor, present: false, x: 0, y: 0, z: null, facing: p.facing, where: 'home', figure: figureOf(actor),
    want: undefined, goal: null, stop: null, path: null, nextAt: g.time, eta: g.time, door: null, waits: 0, stuck: 0, noPath: false, exit: null, gone: false,
  };
  pop.byId.set(p.id, nr);
  pop.byName.set(p.name, nr);
  return nr;
}

/**
 * Someone come from beyond the bubble (the watch called from their post: game/law/justice.ts), set
 * down out of sight between `min` and `max` tiles from a spot. Returns them, or null if there was
 * nowhere to set them.
 */
export function summon(pop: Population, p: PlacedPerson, g: PopulationView, at: { x: number; y: number; z: number | null }, min: number, max: number, roll: () => number): Resident | null {
  if (pop.byId.has(p.id) || pop.dead.has(p.id) || pop.isAway(p.id, g.time)) return null;
  const r = admit(pop, p, g);
  // Somewhere with a way to the spot (not shut in among the stalls, or in a yard).
  for (let i = 0; i < 8; i++) {
    if (!setNear(pop, r, g, at, min, max, roll, true)) break;
    const way = findPath(g.map, r, at, 5000);
    if (way) {
      r.path = way;
      return r;
    }
  }
  pop.drop(r);
  return null;
}

/**
 * Someone kept by a quest set down near a spot, in sight or not (one following the wanderer, come
 * onto the local map with them): taken in if not yet known. Returns them, or null if there was
 * nowhere to set them (or they are dead).
 */
export function bring(pop: Population, p: PlacedPerson, g: PopulationView, at: { x: number; y: number; z: number | null }, min: number, max: number, roll: () => number): Resident | null {
  if (pop.dead.has(p.id) || (!pop.byId.has(p.id) && pop.isAway(p.id, g.time))) return null;
  const r = pop.byId.get(p.id) ?? admit(pop, p, g);
  if (setNear(pop, r, g, at, min, max, roll)) return r;
  if (!r.present) pop.drop(r);
  return null;
}

/** Sets a person down on a free open tile `near` to `min`..`max` tiles from a spot (robbers rising from cover). Returns whether a place was found. */
export function setNear(pop: Population, r: Resident, g: PopulationView, at: { x: number; y: number; z: number | null }, min: number, max: number, roll: () => number, unseen = false): boolean {
  for (let i = 0; i < 80; i++) {
    const a = roll() * Math.PI * 2, d = min + roll() * (max - min);
    const t = { x: Math.round(at.x + Math.cos(a) * d), y: Math.round(at.y + Math.sin(a) * d), z: at.z };
    if (!g.map.loaded(t.x, t.y) || !pop.free(g, t, r) || !walkable(g.map, t.x, t.y, t.z).ok) continue;
    if (unseen && pop.inSight(g, t)) continue;
    pop.place(r, t);
    r.path = null;
    return true;
  }
  return false;
}

/**
 * A step on the way to a spot, round walls and through doors (a path, found again when the spot
 * has moved on); close by, or with no way found, straight at it. Returns whether they moved.
 */
export function chase(pop: Population, r: Resident, g: PopulationView, to: { x: number; y: number; z: number | null }): boolean {
  const d = chebXY(r.x, r.y, to.x, to.y);
  if (r.z !== to.z) return stepToward(pop, r, g, to);
  // Close by, straight at them if the way is clear; else round, or through the crowd.
  if (d <= 2 && stepToward(pop, r, g, to)) return true;
  let p = r.path;
  const end = p?.[p.length - 1];
  if (!p?.length || !end || end.z !== to.z || chebXY(end.x, end.y, to.x, to.y) > 2 || Math.max(Math.abs(p[0].x - r.x), Math.abs(p[0].y - r.y)) > 1) {
    // Round those who will not stand aside (others in the fight, the fallen).
    const held = (x: number, y: number, z: number | null) => {
      const o = pop.byTile.get(tileKey(x, y, z));
      return !!o && o !== r && !!(o.fight || o.plight) && !(x === to.x && y === to.y);
    };
    const m = pop.mapOf(g, r);
    const round: PathMap = {
      loaded: (x, y) => m.loaded(x, y), hasFloor: (x, y, z) => m.hasFloor(x, y, z), level: (x, y) => m.level(x, y),
      passableAt: (x, y, z) => !held(x, y, z) && m.passableAt(x, y, z), objectAt: (x, y, z) => (held(x, y, z) ? 0 : m.objectAt(x, y, z)),
    };
    // With no way round them, as near as the way goes (a spear may reach past them).
    p = findPath(round, r, to, 6000) ?? findPath(m, r, to, 6000);
    r.path = p;
  }
  const next = p?.[0];
  if (!p || !next || next.z !== r.z) return stepToward(pop, r, g, to);
  if (!pop.free(g, next, r)) {
    // Someone in the way, out of the fight: they are shouldered aside (or stood aside for).
    const o = pop.byTile.get(tileKey(next.x, next.y, next.z));
    if (!o || o.fight || o.plight || !pop.stepAside(o, g, { x: r.x, y: r.y, path: [{ x: r.x, y: r.y, z: r.z }, ...p] })) {
      if (!o || !(o.fight || o.plight)) r.path = null;
      return stepToward(pop, r, g, to);
    }
  }
  p.shift();
  stepOnto(pop, r, g, next.x, next.y);
  return true;
}

/** Whether a blow can reach from one to a tile two away: the tile between is walkable (people may stand in it). */
export function reachable(pop: Population, g: PopulationView, from: { x: number; y: number; z: number | null }, to: { x: number; y: number }): boolean {
  const mx = Math.round((from.x + to.x) / 2), my = Math.round((from.y + to.y) / 2);
  return walkable(g.map, mx, my, from.z).ok;
}

/** Onto a neighbouring tile, opening a door there as walking does. */
export function stepOnto(pop: Population, r: Resident, g: PopulationView, x: number, y: number): void {
  const o = OBJECT_TILES[g.map.objectAt(x, y, r.z)];
  if (o && OPENABLE.has(o.name) && o.toggle) {
    const open = objectId(o.toggle);
    if (open) g.map.setObjectAt(x, y, r.z, open);
  }
  r.facing = Math.abs(x - r.x) >= Math.abs(y - r.y) ? (x > r.x ? 'e' : 'w') : y > r.y ? 's' : 'n';
  pop.place(r, { x, y, z: r.z });
  r.where = 'walking';
}

/** A step toward a tile (or, `away`, from it): the free walkable neighbour that best closes (or opens) the distance. Returns whether they moved. */
export function stepToward(pop: Population, r: Resident, g: PopulationView, to: { x: number; y: number }, away = false): boolean {
  let best: [number, number] | null = null, bd = away ? -Infinity : Infinity;
  const m = pop.mapOf(g, r);
  for (const [dx, dy] of DIRS8) {
    const x = r.x + dx, y = r.y + dy, t = { x, y, z: r.z };
    if (!g.map.loaded(x, y) || !pop.free(g, t, r) || !walkable(m, x, y, r.z).ok) continue;
    if (dx && dy && !walkable(m, r.x + dx, r.y, r.z).ok && !walkable(m, r.x, r.y + dy, r.z).ok) continue;
    const d = Math.hypot(to.x - x, to.y - y) + (dx && dy ? 0.05 : 0);
    if (away ? d > bd : d < bd) {
      bd = d;
      best = [x, y];
    }
  }
  if (!best || (!away && bd >= Math.hypot(to.x - r.x, to.y - r.y))) return false;
  stepOnto(pop, r, g, best[0], best[1]);
  return true;
}

/** Back to the ordinary run of their day (a fight over, let go, come round). */
export function release(pop: Population, r: Resident): void {
  r.fight = null;
  r.plight = undefined;
  r.plightAt = undefined;
  r.want = undefined;
  r.path = null;
  r.where = 'home';
}

/** Someone has died: taken from the map, and never placed again. */
export function kill(pop: Population, r: Resident): void {
  pop.dead.add(r.p.id);
  r.fight = null;
  pop.drop(r);
}

/**
 * Frightened of the wanderer lately (world/opinions.ts, FEAR): they keep away, home or out of the
 * bubble, while it lasts. Robbers and the watch are not frightened off.
 */
export function afraid(pop: Population, r: Resident, t: number): boolean {
  if (r.p.template === 'bandit' || r.p.template === 'guard') return false;
  return FEAR.some(([why, s]) => pop.opinions.recent(r.p.id, why, t, s) > 0);
}
