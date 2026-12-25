/**
 * A floor to be planned in rooms (local/home-layout.ts, local/large-layout.ts): its bounds, which side of it is the front, boxes laid out from
 * the front whichever way it faces, and where rooms meet.
 */
import { T_FLOOR } from './interior';

/** A room: its name, and its box of tiles (inclusive). */
export interface Box {
  name: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface FloorFrame {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Its tiles of floor. */
  area: number;
  front: 'n' | 's' | 'w' | 'e';
  /** Whether the front runs east and west. */
  across: boolean;
  /** Depth from the front, and width along it. */
  depth: number;
  width: number;
  /** A box from front-relative bounds: `d0..d1` back from the front, `a0..a1` along it. */
  boxOf: (name: string, d0: number, d1: number, a0: number, a1: number) => Box;
}

/** A floor's frame, from its tiles (`kind`) and how far each is from a street (squared). */
export function frameOf(o: { w: number; h: number; kind: ArrayLike<number>; streetD2: (k: number) => number }): FloorFrame {
  const { w, h, kind } = o, N = w * h;
  let x0 = w, y0 = h, x1 = -1, y1 = -1, area = 0;
  for (let k = 0; k < N; k++) {
    if (kind[k] !== T_FLOOR) continue;
    const x = k % w, y = Math.floor(k / w);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
    area++;
  }
  // The front: the side of the floor nearest a street (the ground floor; above, the same rule).
  const sideD = (pick: (x: number, y: number) => boolean) => {
    let t = 0, n = 0;
    for (let k = 0; k < N; k++) if (kind[k] === T_FLOOR && pick(k % w, Math.floor(k / w))) {
      t += Math.min(1e12, o.streetD2(k));
      n++;
    }
    return n ? t / n : Infinity;
  };
  const sides = { n: sideD((_x, y) => y === y0), s: sideD((_x, y) => y === y1), w: sideD((x) => x === x0), e: sideD((x) => x === x1) };
  const front = (Object.entries(sides) as ['n' | 's' | 'w' | 'e', number][]).sort((a, b) => a[1] - b[1])[0][0];
  const across = front === 'n' || front === 's';
  const depth = across ? y1 - y0 + 1 : x1 - x0 + 1, width = across ? x1 - x0 + 1 : y1 - y0 + 1;
  const boxOf = (name: string, d0: number, d1: number, a0: number, a1: number): Box => {
    const D = (d: number) => (front === 'n' ? y0 + d : front === 's' ? y1 - d : front === 'w' ? x0 + d : x1 - d);
    const A = (a: number) => (across ? x0 + a : y0 + a);
    const ys = across ? [D(d0), D(d1)] : [A(a0), A(a1)], xs = across ? [A(a0), A(a1)] : [D(d0), D(d1)];
    return { name, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  return { x0, y0, x1, y1, area, front, across, depth, width, boxOf };
}

/** The middle of a box, and a point a share of the way across and down it (from the middle of its corner tiles). */
export const boxMiddle = (b: Box): [number, number] => [(b.x0 + b.x1 + 1) / 2, (b.y0 + b.y1 + 1) / 2];
export const boxAt = (b: Box, fx: number, fy: number): [number, number] => [b.x0 + 0.5 + fx * (b.x1 - b.x0), b.y0 + 0.5 + fy * (b.y1 - b.y0)];

/** The middle of the wall two boxes share. */
export function wallShared(a: Box, b: Box): [number, number] {
  const ox0 = Math.max(a.x0, b.x0), ox1 = Math.min(a.x1, b.x1), oy0 = Math.max(a.y0, b.y0), oy1 = Math.min(a.y1, b.y1);
  const x = ox0 <= ox1 ? (ox0 + ox1 + 1) / 2 : (Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1) + 1) / 2;
  const y = oy0 <= oy1 ? (oy0 + oy1 + 1) / 2 : (Math.max(a.y0, b.y0) + Math.min(a.y1, b.y1) + 1) / 2;
  return [x, y];
}
