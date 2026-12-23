/**
 * Whether there is a way out on foot from where the wanderer stands (from play, 23 December 2026: a homestead lay in a pit of
 * cliffs, and the travel map was the way out of it). The travel map is for one who can walk away: shut in by rock faces or by
 * walls with no door in them, they must first climb.
 *
 * What bars the way is only what nobody walks through: a cliff (two levels or more: game/levels.ts), a wall, a palisade. Doors and
 * gates, water, fences, trees and thickets do not count: there is always a way with those.
 */
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { stepBetween } from './levels';
import type { GameMap } from './map';

/** So far off (tiles), or beyond the land made so far, they are out. */
export const OUT_R = 48;
const WALL = /^(wall_|town_wall|palisade|tower|rock_wall|earth_wall|ice_wall|force_wall|window)/;

export function shutIn(map: Pick<GameMap, 'loaded' | 'level' | 'objectAt' | 'groundAt'>, px: number, py: number): boolean {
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
    }
  }
  return true;
}
