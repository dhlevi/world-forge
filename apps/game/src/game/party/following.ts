/**
 * Going along with the wanderer (docs/design/party.md, P1): the walking shared by the party's companions
 * (game/party/party.ts), the hands hired for a homestead (game/home/hands.ts) and, for its steps, one escorted
 * (game/quests/escort.ts). On the travel map they are simply with the wanderer, and are set down beside them again
 * on coming back to the local map.
 */
import { cheb } from '../../util';
import type { PlacedPerson } from '../../worker/protocol';
import type { Resident } from '../../world/population';
import type { PlaySession } from '../session';

/** Fallen this far behind (tiles), they are brought up. */
const CATCH_UP = 30;
/** Seconds a step takes. */
const STEP_S = 1.2;

export interface Follower {
  p: PlacedPerson;
  /** When they last moved, and whether they come onto the map with the wanderer. */
  movedAt?: number;
  travelling?: boolean;
}

/** The steps they have had time for since they last moved, toward the wanderer until within `gap` tiles. */
export function stepsAfter(s: Pick<PlaySession, 'game' | 'people'>, r: Resident, since: number | undefined, gap = 1): void {
  const g = s.game, me = { x: g.px, y: g.py, z: g.z };
  if (r.fight || r.plight) return;
  let steps = Math.min(8, Math.max(1, Math.round((g.time - (since ?? g.time)) / STEP_S)));
  while (steps-- > 0 && cheb(r, me.x, me.y) > gap) if (!s.people.chase(r, g, me)) break;
}

/** Keeps one with the wanderer on the local map: brought beside them if they came from the road, changed floors or fell far behind; else walked after them. */
export function keepUp(s: PlaySession, f: Follower, gap = 1): Resident | undefined {
  const g = s.game, me = { x: g.px, y: g.py, z: g.z };
  let r = s.people.person(f.p.id);
  if (f.travelling || !r?.present || (!r.fight && !r.plight && (r.z !== me.z || cheb(r, me.x, me.y) > CATCH_UP))) {
    r = s.people.bring(f.p, g, me, 1, 3, () => g.dice.random()) ?? undefined;
    if (!r) return undefined;
    f.travelling = false;
    f.movedAt = g.time;
  }
  r.kept = 'follow';
  stepsAfter(s, r, f.movedAt, gap);
  f.movedAt = g.time;
  f.p.at = { x: r.x, y: r.y, z: r.z };
  return r;
}
