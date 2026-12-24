/**
 * A grove's stream beyond the grove (from play, 23 December 2026: it began and ended at the grove's edge, going nowhere): from the
 * higher end it runs up to a spring among rocks, and from the lower end down the land to a river, a lake or the sea if one is near,
 * else to a pond among reeds, or a cleft in the rock where it goes under the ground. Laid on wild ground only (`wild`: a road goes
 * over it, a house stands clear of it).
 *
 * Pure and deterministic: from the grove's id and the land's height alone.
 */
import { DMath } from '../dmath';
import { hashString, mulberry32 } from '../gen/rng';
import { G, O } from './tiles';
import type { SurfaceEdit, UnderLand } from './under';

/** How far (tiles) the stream may run on from the grove's edge. */
export const STREAM_REACH = 110;
/** How far a river or a shore draws it, how far it runs otherwise, and how far up it rises. */
const RIVER_R = 90, RUN: [number, number] = [38, 70], RISE: [number, number] = [18, 34];

/** The headings tried at each step, turned from the last (radians). */
const TURNS = [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8];

export function streamBeyond(id: string, pts: number[][], wide: number, inGrove: (x: number, y: number) => boolean, land: UnderLand): SurfaceEdit[] {
  const rnd = mulberry32(hashString(`stream#${id}`)), out = new Map<string, SurfaceEdit>();
  const water = G('water_shallow');
  const lay = (x: number, y: number, e: Omit<SurfaceEdit, 'x' | 'y'>, over = false) => {
    const k = `${x},${y}`;
    if (!inGrove(x, y) && (over || !out.has(k))) out.set(k, { x, y, ...e, wild: true });
  };
  const wetTile = (x: number, y: number) => {
    lay(x, y, { ground: water, object: 0, area: 'a stream' });
    if (wide > 1) lay(x + 1, y, { ground: water, object: 0, area: 'a stream' });
  };
  const n = pts.length, a = pts[0], b = pts[n - 1];
  const downB = land.heightAt(Math.floor(a[0]), Math.floor(a[1])) >= land.heightAt(Math.floor(b[0]), Math.floor(b[1]));
  const ends = downB ? { up: a, upFrom: pts[1], down: b, downFrom: pts[n - 2] } : { up: b, upFrom: pts[n - 2], down: a, downFrom: pts[1] };

  /** Runs on from an end: up the land or down it, and to water if it is near; returns the last tile, and whether it came to water. */
  const run = (from: number[], before: number[], len: number, up: boolean): { x: number; y: number; met: boolean } => {
    let [x, y] = from, h = DMath.atan2(from[1] - before[1], from[0] - before[0]), left = len;
    let tx = Math.floor(x), ty = Math.floor(y);
    for (let k = 0; k < STREAM_REACH && left > 0; k++, left--) {
      const near = up ? null : land.toRiver?.(tx, ty, RIVER_R) ?? null;
      if (up && land.toRiver?.(tx, ty, 2) === 0) return { x: tx, y: ty, met: true };
      if (near !== null && near <= 0) return { x: tx, y: ty, met: true };
      // Water near is run to, however far the stream has come.
      if (near !== null) left = Math.max(left, 3);
      let best = -Infinity, bh = h;
      for (const t of TURNS) {
        const nh = h + t + (rnd() - 0.5) * 0.2, fx = Math.floor(x + DMath.cos(nh) * 5), fy = Math.floor(y + DMath.sin(nh) * 5);
        if (inGrove(fx, fy)) continue;
        const to = near !== null ? land.toRiver?.(fx, fy, RIVER_R + 8) ?? null : null;
        const v = near !== null && to !== null ? near - to : (up ? 1 : -1) * land.heightAt(fx, fy) * 0.6 - Math.abs(t) * 0.5;
        if (v > best) {
          best = v;
          bh = nh;
        }
      }
      h = bh;
      x += DMath.cos(h);
      y += DMath.sin(h);
      const nx = Math.floor(x), ny = Math.floor(y);
      // (Never cornerwise only: the water joins side to side.)
      if (nx !== tx && ny !== ty) wetTile(nx, ty);
      wetTile(nx, ny);
      [tx, ty] = [nx, ny];
    }
    return { x: tx, y: ty, met: !up && land.toRiver?.(tx, ty, 2) === 0 };
  };

  // Where it rises: a pool among rocks.
  const top = run(ends.up, ends.upFrom, Math.round(RISE[0] + rnd() * (RISE[1] - RISE[0])), true);
  if (!top.met) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const d = DMath.hypot2(dx, dy);
    if (d <= 1.1) lay(top.x + dx, top.y + dy, { ground: water, object: 0, area: 'a spring' }, true);
    else if (d < 2.6 && rnd() < 0.55) lay(top.x + dx, top.y + dy, { object: O(rnd() < 0.6 ? 'boulder' : 'ferns'), area: 'a spring' });
  }
  // Where it goes: to the river it met, or a pond among reeds, or down a cleft under the ground.
  const end = run(ends.down, ends.downFrom, Math.round(RUN[0] + rnd() * (RUN[1] - RUN[0])), false);
  if (!end.met) {
    if (rnd() < 0.55) {
      const r = 2.6 + rnd() * 1.8;
      for (let dy = -7; dy <= 7; dy++) for (let dx = -7; dx <= 7; dx++) {
        const d = DMath.hypot2(dx, dy * 1.25) + rnd() * 0.7;
        if (d <= r - 1.4) lay(end.x + dx, end.y + dy, { ground: G('water_deep'), object: 0, area: 'a pond' }, true);
        else if (d <= r) lay(end.x + dx, end.y + dy, { ground: water, object: rnd() < 0.15 ? O('reeds') : 0, area: 'a pond' }, true);
        else if (d <= r + 1.3) lay(end.x + dx, end.y + dy, { ground: G('mud'), object: rnd() < 0.5 ? O('reeds') : 0, area: 'a pond' });
      }
    } else {
      lay(end.x, end.y, { ground: G('water_deep'), object: 0, area: 'a cleft where the stream goes under the ground' }, true);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) lay(end.x + dx, end.y + dy, { ground: G('rock'), object: O('boulder'), area: 'a cleft where the stream goes under the ground' });
    }
  }
  return [...out.values()];
}
