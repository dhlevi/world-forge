/** The walls of a settlement, for the game (game/war/aftermath.ts): whether it has any, and whether a place is within them. */
import type { LocalWorld } from '@worldforge/core/local/chunk';
import { segCross } from '@worldforge/core/local/chunk-shared';
import { findSite } from './sites';

/** A place is within them if the way from it to the middle of the town crosses them an even number of times (their gates counted as wall). */
export function wallsAt(local: LocalWorld, id: string, lon: number, lat: number): { walled: boolean; inside: boolean } {
  const s = findSite(local.towns, id), plan = s && local.planOf(s);
  if (!s || !plan) return { walled: false, inside: false };
  const [x, y] = local.frame.fromLL(lon, lat), [cx, cy] = local.frame.fromLL(s.lon, s.lat);
  let walled = false, crossed = 0;
  const wall = (ax: number, ay: number, bx: number, by: number): void => {
    if (segCross(ax, ay, bx, by, x, y, cx, cy)) crossed++;
  };
  for (const it of plan.items) if (it.kind === 'wall') {
    walled = true;
    for (let i = 0; i + 3 < it.xy.length; i += 2) wall(it.xy[i], it.xy[i + 1], it.xy[i + 2], it.xy[i + 3]);
  }
  for (const g of plan.gates) if (g.gap) wall(g.x - g.ux * g.gap, g.y - g.uy * g.gap, g.x + g.ux * g.gap, g.y + g.uy * g.gap);
  return { walled, inside: walled && crossed % 2 === 0 };
}
