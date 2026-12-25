/** A creature that a spell, an oil or a flame reaches: the wanderer, a beast or a person; where it stands, its body, and whether two are one. */
import type { Health } from '../../actors/health';
import type { Animal } from '../../world/fauna';
import { healthOf } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import type { PlaySession } from '../session';

export type Struck = { kind: 'self' } | { kind: 'beast'; a: Animal } | { kind: 'person'; r: Resident };

/** Where one stands (the wanderer at `px`, `py`). */
export function posOf(s: Struck, px: number, py: number): [number, number] {
  return s.kind === 'self' ? [px, py] : s.kind === 'beast' ? [s.a.x, s.a.y] : [s.r.x, s.r.y];
}

/** Whether two are the same creature. */
export function sameStruck(a: Struck, b: Struck): boolean {
  if (a.kind === 'self' || b.kind === 'self') return a.kind === b.kind;
  if (a.kind === 'beast' && b.kind === 'beast') return a.a === b.a;
  if (a.kind === 'person' && b.kind === 'person') return a.r === b.r;
  return false;
}

/** The health of one, as the body is now. */
export function struckHealth(s: PlaySession, t: Struck): Health | null {
  if (t.kind === 'self') return s.health() ?? null;
  return t.kind === 'beast' ? s.fauna.healthOf(t.a, s.game.time) : healthOf(t.r, s.game.time);
}
