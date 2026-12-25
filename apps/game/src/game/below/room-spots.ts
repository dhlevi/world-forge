import type { PlaceRoom, Spot } from '../../worker/protocol';
import type { GameMap } from '../map';

/** The bare open tiles of a room below, from its middle outward: where those who are in it stand. */
export function roomSpots(map: GameMap, r: PlaceRoom): Spot[] {
  const out: Spot[] = [];
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
    if (map.loaded(x, y) && map.passableAt(x, y, r.z) && map.objectName(x, y, r.z) === 'none') out.push({ x, y, z: r.z });
  }
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  return out.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy) || a.x - b.x || a.y - b.y);
}
