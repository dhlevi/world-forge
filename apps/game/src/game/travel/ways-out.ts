/**
 * Whether there is a way out on foot from where the wanderer stands (from play, 23 December 2026: a homestead lay in a pit of
 * cliffs, and the travel map was the way out of it). The travel map is for one who can walk away: shut in by rock faces or by
 * walls with no door in them, they must first climb.
 *
 * What bars the way is only what nobody walks through: a cliff (two levels or more: game/draw/levels.ts), a wall, a palisade. Doors and
 * gates, water, fences, trees and thickets do not count: there is always a way with those.
 */
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { stepBetween } from '../draw/levels';
import type { GameMap } from '../map';

/** So far off (tiles), or beyond the land made so far, they are out. */
export const OUT_R = 48;
const WALL = /^(wall_|town_wall|palisade|tower|gate_tower|gate_barred|rock_wall|earth_wall|ice_wall|force_wall|window)/;

type Land = Pick<GameMap, 'loaded' | 'level' | 'objectAt' | 'groundAt'>;

/** Whether nobody could walk away from a tile; `also` is given every tile that shares its plight ("x,y"). */
export function shutIn(map: Land, px: number, py: number, also?: Set<string>): boolean {
  const seen = new Set<number>(), W = 2 * OUT_R + 3, key = (x: number, y: number) => (y - py + OUT_R + 1) * W + (x - px + OUT_R + 1), at: [number, number][] = [[px, py]];
  seen.add(key(px, py));
  while (at.length) {
    const [x, y] = at.pop()!, lv = map.level(x, y);
    if (Math.max(Math.abs(x - px), Math.abs(y - py)) >= OUT_R) return false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy;
      if (!map.loaded(nx, ny)) return false;
      const k = key(nx, ny);
      if (seen.has(k)) continue;
      const o = OBJECT_TILES[map.objectAt(nx, ny, null)], barred = !!o && !o.pass && !o.toggle && WALL.test(o.name);
      // (Into deep water one falls, and out of it one swims.)
      if (barred || (stepBetween(lv, map.level(nx, ny)) === 'cliff' && !GROUND_TILES[map.groundAt(nx, ny, null)]?.water)) continue;
      seen.add(k);
      at.push([nx, ny]);
      also?.add(`${nx},${ny}`);
    }
  }
  also?.add(`${px},${py}`);
  return true;
}

/** How far off (tiles) open ground is looked for, for one set down where there is no way out. */
export const RIM_R = 64;

/**
 * The nearest tile to a place that is `open` to stand on and can be walked away from, or null if none is within RIM_R: where one
 * coming by the road is set down instead of in the bottom of a pit.
 */
export function rimOf(map: Land, px: number, py: number, open: (x: number, y: number) => boolean): [number, number] | null {
  const shut = new Set<string>();
  shutIn(map, px, py, shut);
  for (let r = 1; r <= RIM_R; r++) {
    const ring: [number, number][] = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r) ring.push([px + dx, py + dy]);
    ring.sort((a, b) => (a[0] - px) ** 2 + (a[1] - py) ** 2 - (b[0] - px) ** 2 - (b[1] - py) ** 2);
    for (const [x, y] of ring) if (!shut.has(`${x},${y}`) && map.loaded(x, y) && open(x, y) && !shutIn(map, x, y, shut)) return [x, y];
  }
  return null;
}
