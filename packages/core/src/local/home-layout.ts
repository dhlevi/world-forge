/**
 * Homes laid out for the tile grid (from play, 1 December 2026; backlog B1). A cottage, farmhouse,
 * town house, cabin or hut is not squeezed from the atlas's floor plan (interiors/dwelling.ts, drawn
 * with thin walls) but planned here on the tiles themselves, as such homes are built: a main room at
 * the front, by the street, with the hearth, the table and its chairs; and behind it, where the
 * house is deep enough, a bedroom, a kitchen or a store, each a plain rectangle, so the walls
 * between them run straight from wall to wall. Upper floors are bedrooms, attics sleep the
 * household on straw among the crates, cellars keep the stores.
 *
 * The plan gives the rooms (each tile's room), their names, the doors and windows, and the
 * furniture with where it should stand; local/interior.ts builds the walls and places the pieces as
 * it does for any building. Larger homes (more than `MAX_HOME` tiles of floor) keep the atlas's plan.
 *
 * Pure and deterministic: the same building gives the same plan.
 */
import { mulberry32 } from '../gen/rng';
import { T_FLOOR, type PlanOpening, type PlanPiece } from './interior';

/** The kinds of building planned here (by their label: interiors/dwelling.ts, LABELS). */
export const HOME_LABELS = new Set(['Cottage', 'Farmhouse', 'Town house', 'Cabin', "Miner's hut", "Witch's hut"]);
/** Homes with more floor than this (tiles, a floor) keep the atlas's plan. */
export const MAX_HOME = 110;

export type HomeFloor = 'ground' | 'upper' | 'attic' | 'cellar';

export interface HomeInput {
  w: number;
  h: number;
  /** The floor's shell (local/interior.ts: T_FLOOR inside, its walls about). */
  kind: Uint8Array;
  label: string;
  floor: HomeFloor;
  /** Whether the building has floors above (its bedrooms are there). */
  upstairs: boolean;
  seed: number;
  /** How far a tile is from the nearest street (squared metres): the front faces the nearest. */
  streetD2: (k: number) => number;
}

export interface HomePlan {
  /** Each tile's room (-1: none), and the rooms' names. */
  room: Int16Array;
  names: string[];
  openings: PlanOpening[];
  pieces: PlanPiece[];
}

/** A room: its name, and its box of tiles (inclusive). */
interface Box {
  name: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Plans a home's floor on the tiles, or null where the atlas's plan is kept (not a home, or too large). */
export function planHome(o: HomeInput): HomePlan | null {
  const { w, h, kind } = o;
  if (!HOME_LABELS.has(o.label)) return null;
  const N = w * h;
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
  if (!area || area > MAX_HOME) return null;
  const rnd = mulberry32(o.seed);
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
  /** Depth from the front, and width along it. */
  const depth = across ? y1 - y0 + 1 : x1 - x0 + 1, width = across ? x1 - x0 + 1 : y1 - y0 + 1;
  /** A box from front-relative bounds: `d0..d1` back from the front, `a0..a1` along it. */
  const boxOf = (name: string, d0: number, d1: number, a0: number, a1: number): Box => {
    const D = (d: number) => (front === 'n' ? y0 + d : front === 's' ? y1 - d : front === 'w' ? x0 + d : x1 - d);
    const A = (a: number) => (across ? x0 + a : y0 + a);
    const ys = across ? [D(d0), D(d1)] : [A(a0), A(a1)], xs = across ? [A(a0), A(a1)] : [D(d0), D(d1)];
    return { name, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  const all = boxOf('', 0, depth - 1, 0, width - 1);
  const rooms: Box[] = [];
  const hut = o.label === 'Cabin' || o.label === "Miner's hut" || o.label === "Witch's hut";
  if (o.floor === 'cellar') rooms.push({ ...all, name: 'cellar' });
  else if (o.floor === 'attic') rooms.push({ ...all, name: 'attic' });
  else if (o.floor === 'upper') {
    // One bedroom, or two side by side (across the longer way).
    if (area >= 26 && width >= 8) {
      const cut = Math.round(width / 2) + (rnd() < 0.5 ? 0 : -1);
      rooms.push(boxOf('bedroom', 0, depth - 1, 0, cut - 1), boxOf(area >= 40 ? 'bedroom' : 'store', 0, depth - 1, cut, width - 1));
    } else if (area >= 26 && depth >= 8) {
      const cut = Math.round(depth / 2);
      rooms.push(boxOf('bedroom', 0, cut - 1, 0, width - 1), boxOf('bedroom', cut, depth - 1, 0, width - 1));
    } else rooms.push({ ...all, name: 'bedroom' });
  } else {
    const main = hut || o.label === 'Cottage' ? 'main room' : o.label === 'Farmhouse' ? 'hall' : 'parlour';
    const back = o.upstairs ? 'kitchen' : 'bedroom';
    // A front room, and behind it one or two more, where the house is deep enough (three and a wall and three).
    if (hut || area < 20 || (depth < 7 && width < 9)) rooms.push({ ...all, name: main });
    else if (depth >= 7) {
      const cut = Math.max(3, Math.min(depth - 4, Math.round(depth * (0.5 + rnd() * 0.1))));
      rooms.push(boxOf(main, 0, cut - 1, 0, width - 1));
      if (area >= 48 && width >= 8) {
        const side = Math.round(width / 2) + (rnd() < 0.5 ? 0 : -1);
        const second = o.label === 'Farmhouse' ? 'store' : o.upstairs ? 'pantry' : 'kitchen';
        rooms.push(boxOf(back, cut, depth - 1, 0, side - 1), boxOf(back === 'kitchen' ? second : 'kitchen', cut, depth - 1, side, width - 1));
      } else rooms.push(boxOf(back, cut, depth - 1, 0, width - 1));
    } else {
      // Shallow and wide: the rooms side by side along the front.
      const cut = Math.max(4, Math.round(width * 0.58));
      rooms.push(boxOf(main, 0, depth - 1, 0, cut - 1), boxOf(back, 0, depth - 1, cut, width - 1));
    }
  }
  const room = new Int16Array(N).fill(-1);
  for (let k = 0; k < N; k++) {
    if (kind[k] !== T_FLOOR) continue;
    const x = k % w, y = Math.floor(k / w);
    const i = rooms.findIndex((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
    room[k] = i >= 0 ? i : 0;
  }
  // Doors: the way in at the middle of the front (the ground floor); each back room into the front room.
  const openings: PlanOpening[] = [];
  const mid = (b: Box): [number, number] => [(b.x0 + b.x1 + 1) / 2, (b.y0 + b.y1 + 1) / 2];
  if (o.floor === 'ground') {
    const [mx, my] = mid(rooms[0]);
    const off = (rnd() - 0.5) * 2;
    const at: [number, number] = front === 'n' ? [mx + off, y0] : front === 's' ? [mx + off, y1 + 1] : front === 'w' ? [x0, my + off] : [x1 + 1, my + off];
    openings.push({ x: at[0], y: at[1], door: true });
    // Windows on the front, either side of the door, and one on each side wall.
    const spots: [number, number][] = across
      ? [[x0 + 1.5, at[1]], [x1 - 0.5, at[1]], [x0, (y0 + y1 + 1) / 2], [x1 + 1, (y0 + y1 + 1) / 2]]
      : [[at[0], y0 + 1.5], [at[0], y1 - 0.5], [(x0 + x1 + 1) / 2, y0], [(x0 + x1 + 1) / 2, y1 + 1]];
    for (const [x, y] of spots) openings.push({ x, y, door: false });
  } else if (o.floor !== 'cellar') {
    for (const [x, y] of across ? [[(x0 + x1 + 1) / 2, y0], [(x0 + x1 + 1) / 2, y1 + 1]] : [[x0, (y0 + y1 + 1) / 2], [x1 + 1, (y0 + y1 + 1) / 2]]) openings.push({ x, y, door: false });
  }
  for (let i = 1; i < rooms.length; i++) {
    // Into the room in front (or beside) it, at the middle of the wall they share.
    const a = rooms[i], b = rooms[0];
    const ox0 = Math.max(a.x0, b.x0), ox1 = Math.min(a.x1, b.x1), oy0 = Math.max(a.y0, b.y0), oy1 = Math.min(a.y1, b.y1);
    const x = ox0 <= ox1 ? (ox0 + ox1 + 1) / 2 : (Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1) + 1) / 2;
    const y = oy0 <= oy1 ? (oy0 + oy1 + 1) / 2 : (Math.max(a.y0, b.y0) + Math.min(a.y1, b.y1) + 1) / 2;
    openings.push({ x, y, door: true, rooms: [i, 0] });
  }
  // Furniture, room by room: what such a room holds, and roughly where.
  const pieces: PlanPiece[] = [];
  const put = (type: string, r: number, x: number, y: number, len = 1) => pieces.push({ type, room: r, x, y, len });
  rooms.forEach((b, r) => {
    const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1, n = bw * bh;
    const [cx, cy] = mid(b);
    const far = (fx: number, fy: number): [number, number] => [b.x0 + 0.5 + fx * (bw - 1), b.y0 + 0.5 + fy * (bh - 1)];
    const corner = (i: number) => far(i & 1 ? 1 : 0, i & 2 ? 1 : 0);
    const beds = (count: number, type = 'bed') => {
      for (let i = 0; i < count; i++) {
        const [x, y] = corner(i === 0 ? 3 : i === 1 ? 2 : 1);
        put(type, r, x, y, 2);
        put('chest', r, x, y - 1);
      }
    };
    const table = (seats: number) => {
      put('table', r, cx, cy, n >= 16 ? 2 : 1);
      for (let i = 0; i < seats; i++) put(i === 2 && n >= 20 && rnd() < 0.5 ? 'bench' : 'chair', r, cx + (i % 2 ? 0.5 : -0.5), cy + (i < 2 ? -1 : 1));
    };
    switch (b.name) {
      case 'main room':
        put('hearth', r, ...corner(0));
        table(n >= 14 ? 3 : 2);
        if (!rooms.some((x) => x.name === 'bedroom') && !o.upstairs) beds(n >= 24 ? 2 : 1, hut && rnd() < 0.5 ? 'straw' : 'bed');
        put('shelf', r, ...corner(1), 2);
        if (n >= 18) put('barrel', r, ...corner(2));
        break;
      case 'hall':
      case 'parlour':
        put('hearth', r, ...corner(rnd() < 0.5 ? 0 : 1));
        table(n >= 20 ? 4 : 2);
        put(b.name === 'parlour' ? 'sideboard' : 'shelf', r, ...corner(2), 2);
        if (n >= 24) put('rug', r, cx, cy + 1);
        if (!rooms.some((x) => x.name === 'bedroom') && !o.upstairs) beds(n >= 28 ? 2 : 1);
        break;
      case 'kitchen':
        // The front room has the hearth: the kitchen bakes and cooks at an oven.
        put('oven', r, ...corner(0));
        put('table', r, cx, cy, 1);
        put('stool', r, cx + 1, cy);
        put('barrel', r, ...corner(1));
        put('shelf', r, ...corner(3), 2);
        if (n >= 12) put('bucket', r, ...corner(2));
        break;
      case 'bedroom':
        beds(n >= 24 ? 3 : n >= 14 ? 2 : 1);
        if (n >= 16) put('wardrobe', r, ...corner(0));
        break;
      case 'store':
      case 'pantry':
        put('barrel', r, ...corner(0));
        put('crate', r, ...corner(1));
        put(b.name === 'pantry' ? 'shelf' : 'sack', r, ...corner(2), b.name === 'pantry' ? 2 : 1);
        if (n >= 10) put('bin', r, ...corner(3));
        break;
      case 'attic':
        beds(n >= 20 ? 2 : 1, 'straw');
        put('crate', r, ...corner(0));
        put('crate', r, ...corner(1));
        break;
      case 'cellar':
        put('barrel', r, ...corner(0));
        put('barrel', r, ...corner(1));
        put('crate', r, ...corner(2));
        if (n >= 12) put('rack', r, ...corner(3), 2);
        if (n >= 16) put('sack', r, cx, cy);
        break;
    }
  });
  return { room, names: rooms.map((b) => b.name), openings, pieces };
}
