/**
 * Inns, taverns and mansions laid out for the tile grid (from play, 8 December 2026), as homes are
 * (local/home-layout.ts): plain rectangles of rooms, walls straight from wall to wall, and the
 * furniture each room wants; local/interior.ts builds the walls and places the pieces.
 *
 * - **An inn or a tavern:** the ground floor is a taproom across the front, by the street: an open
 *   hall with the bar along its back wall, the hearth, and tables with benches and stools about the
 *   floor. Behind it, the kitchen, a back room (a table and benches: where the dice are played) and
 *   a store, or a bedroom where there is no floor above. Upstairs, a landing across the front and
 *   rooms behind it: guest rooms at an inn, the keeper's household's bedrooms at a tavern.
 * - **A mansion:** an entrance hall from the front door through the house, the rooms either side of
 *   it (the parlour and the dining room at the front, the study, the kitchen and the pantry
 *   behind); upstairs a landing through the middle and bedrooms either side, the best at the front.
 *   Attics sleep the servants; cellars keep the stores.
 *
 * Every room opens off the hall, the landing or the taproom, so every room is reached. Pure and
 * deterministic: the same building gives the same plan.
 */
import { mulberry32 } from '../gen/rng';
import { T_FLOOR, type PlanOpening, type PlanPiece } from './interior';
import type { HomeInput, HomePlan } from './home-layout';

/** The kinds of building planned here (by their label: interiors/dwelling.ts). */
export const LARGE_LABELS = new Set(['Inn', 'Tavern', 'Mansion']);
/** The most floor planned here (tiles, a floor); larger keep the atlas's plan. */
const MAX_LARGE = 900;

interface Box {
  name: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Plans an inn's, a tavern's or a mansion's floor on the tiles, or null (not one, or too small or too large). */
export function planLarge(o: HomeInput): HomePlan | null {
  if (!LARGE_LABELS.has(o.label)) return null;
  const { w, h, kind } = o;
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
  if (area < 24 || area > MAX_LARGE) return null;
  const rnd = mulberry32(o.seed);
  // The front: the side nearest a street.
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
  /** Splits a span (0..len-1) into parts of about `size`, at least `least` each. */
  const parts = (len: number, size: number, least: number): [number, number][] => {
    const n = Math.max(1, Math.min(Math.floor(len / least), Math.round(len / size)));
    const out: [number, number][] = [];
    for (let i = 0; i < n; i++) out.push([Math.round((i * len) / n), Math.round(((i + 1) * len) / n) - 1]);
    return out;
  };

  const rooms: Box[] = [];
  /** Which room each other room opens into (index; the first room opens on the street). */
  const via: number[] = [];
  const add = (b: Box, into: number) => {
    rooms.push(b);
    via.push(into);
    return rooms.length - 1;
  };
  const tavern = o.label === 'Inn' || o.label === 'Tavern';
  const all = boxOf('', 0, depth - 1, 0, width - 1);
  if (o.floor === 'cellar') add({ ...all, name: 'cellar' }, -1);
  else if (o.floor === 'attic') add({ ...all, name: tavern ? 'attic' : 'servants\' garret' }, -1);
  else if (tavern && o.floor === 'ground') {
    // The taproom across the front; the rooms behind it in a row, each opening into it.
    const back = depth >= 9 ? Math.max(3, Math.min(6, Math.round(depth * 0.38))) : 0;
    const tap = add(boxOf('taproom', 0, depth - 1 - back, 0, width - 1), -1);
    if (back) {
      const behind = o.upstairs ? ['kitchen', 'back room', 'store', 'back room'] : ['kitchen', 'back room', 'bedroom', 'bedroom'];
      parts(width, 5, 3).forEach(([a0, a1], i) => add(boxOf(behind[i % behind.length], depth - back, depth - 1, a0, a1), tap));
    } else if (width >= 10) {
      // Shallow: the kitchen at one end of the taproom.
      rooms[tap] = boxOf('taproom', 0, depth - 1, 0, width - 5);
      add(boxOf('kitchen', 0, depth - 1, width - 4, width - 1), tap);
    }
  } else {
    // A hall (or a landing) through the middle, rooms either side opening onto it (a mansion's
    // floors, and the upper floors of inns and taverns). Shallow: a landing across the front.
    const upper = o.floor === 'upper';
    const hallName = upper ? 'landing' : 'entrance hall';
    // Each side's rooms, front to back.
    const lists = upper
      ? (tavern ? [[o.label === 'Inn' ? 'guest room' : 'bedroom'], [o.label === 'Inn' ? 'guest room' : 'bedroom']] : [['master bedroom', 'bedroom', 'bedroom'], ['bedroom', 'nursery', 'bedroom']])
      : [['parlour', 'study', 'library'], ['dining room', 'kitchen', 'pantry']];
    if (width >= 6 && depth >= 6) {
      // Wide enough: the hall through the middle, rooms both sides; narrower, the hall down one
      // side and the rooms along the other.
      // (Four tiles wide between rooms, three along one side: a room's walls take a row of the hall where it is the larger.)
      const both = width >= 10, hw = both ? 4 : 3;
      const a0 = both ? Math.floor((width - hw) / 2) : rnd() < 0.5 ? 0 : width - hw;
      const hall = add(boxOf(hallName, 0, depth - 1, a0, a0 + hw - 1), -1);
      const sidesOf: [number, number][] = both ? [[0, a0 - 1], [a0 + hw, width - 1]] : [a0 === 0 ? [hw, width - 1] : [0, width - hw - 1]];
      sidesOf.forEach((side, si) => {
        if (side[1] - side[0] + 1 < 3) return;
        const names = lists[si];
        parts(depth, 4.5, 3).forEach(([d0, d1], n) => add(boxOf(names[Math.min(n, names.length - 1)], d0, d1, side[0], side[1]), hall));
      });
      if (!both) {
        // One side only: the dining room, the kitchen and the pantry go on with the parlour's side.
        let n = 0;
        for (let i = 1; i < rooms.length; i++) rooms[i].name = upper ? rooms[i].name : ['parlour', 'dining room', 'kitchen', 'pantry', 'study'][Math.min(n++, 4)];
      }
    } else {
      add({ ...all, name: upper ? (tavern && o.label === 'Inn' ? 'guest room' : 'bedroom') : 'parlour' }, -1);
    }
  }

  const room = new Int16Array(N).fill(-1);
  for (let k = 0; k < N; k++) {
    if (kind[k] !== T_FLOOR) continue;
    const x = k % w, y = Math.floor(k / w);
    const i = rooms.findIndex((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
    room[k] = i >= 0 ? i : 0;
  }
  const openings: PlanOpening[] = [];
  const mid = (b: Box): [number, number] => [(b.x0 + b.x1 + 1) / 2, (b.y0 + b.y1 + 1) / 2];
  if (o.floor === 'ground') {
    // The way in: the middle of the front of the first room (the taproom, the entrance hall).
    const [mx, my] = mid(rooms[0]);
    const at: [number, number] = front === 'n' ? [mx, y0] : front === 's' ? [mx, y1 + 1] : front === 'w' ? [x0, my] : [x1 + 1, my];
    openings.push({ x: at[0], y: at[1], door: true });
    // Windows along the front, and on the side walls.
    const n = Math.max(2, Math.floor(width / 4));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const p: [number, number] = across ? [x0 + t * (x1 - x0 + 1), at[1]] : [at[0], y0 + t * (y1 - y0 + 1)];
      if (Math.abs(p[0] - at[0]) + Math.abs(p[1] - at[1]) >= 2) openings.push({ x: p[0], y: p[1], door: false });
    }
  }
  if (o.floor !== 'cellar') {
    for (const [x, y] of across ? [[x0, (y0 + y1 + 1) / 2], [x1 + 1, (y0 + y1 + 1) / 2]] : [[(x0 + x1 + 1) / 2, y0], [(x0 + x1 + 1) / 2, y1 + 1]]) openings.push({ x, y, door: false });
  }
  for (let i = 1; i < rooms.length; i++) {
    const into = via[i] >= 0 ? via[i] : 0;
    const a = rooms[i], b = rooms[into];
    const ox0 = Math.max(a.x0, b.x0), ox1 = Math.min(a.x1, b.x1), oy0 = Math.max(a.y0, b.y0), oy1 = Math.min(a.y1, b.y1);
    const x = ox0 <= ox1 ? (ox0 + ox1 + 1) / 2 : (Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1) + 1) / 2;
    const y = oy0 <= oy1 ? (oy0 + oy1 + 1) / 2 : (Math.max(a.y0, b.y0) + Math.min(a.y1, b.y1) + 1) / 2;
    openings.push({ x, y, door: true, rooms: [i, into] });
  }

  // Furniture.
  const pieces: PlanPiece[] = [];
  const put = (type: string, r: number, x: number, y: number, len = 1) => pieces.push({ type, room: r, x, y, len });
  /** A point `d` tiles back from the room's front and `a` along it (fractions of the room). */
  rooms.forEach((b, r) => {
    const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1, n = bw * bh;
    const [cx, cy] = mid(b);
    const far = (fx: number, fy: number): [number, number] => [b.x0 + 0.5 + fx * (bw - 1), b.y0 + 0.5 + fy * (bh - 1)];
    const corner = (i: number) => far(i & 1 ? 1 : 0, i & 2 ? 1 : 0);
    /** Toward the back of the house (the side away from the front), at a share along. */
    const backAt = (t: number): [number, number] => (front === 'n' ? far(t, 1) : front === 's' ? far(t, 0) : front === 'w' ? far(1, t) : far(0, t));
    const tables = (count: number, seats: 'bench' | 'chair' | 'stool') => {
      // Tables about the floor, on a grid two tiles apart (a way kept between them).
      const cols = Math.max(1, Math.floor((bw - 1) / 4)), rows = Math.max(1, Math.floor((bh - 1) / 4));
      let placed = 0;
      for (let j = 0; j < rows && placed < count; j++) for (let i = 0; i < cols && placed < count; i++) {
        const x = b.x0 + 0.5 + ((i + 0.5) * bw) / cols, y = b.y0 + 0.5 + ((j + 0.5) * bh) / rows;
        put('table', r, x, y, 1);
        put(seats, r, x - 1, y);
        put(seats === 'bench' ? 'stool' : seats, r, x + 1, y);
        placed++;
      }
    };
    const beds = (count: number) => {
      for (let i = 0; i < count; i++) {
        const [x, y] = corner(i === 0 ? 3 : i === 1 ? 2 : 1);
        put('bed', r, x, y, 2);
        put('chest', r, x, y - 1);
      }
    };
    switch (b.name) {
      case 'taproom': {
        // The bar along the back wall, barrels by it; the hearth on a side wall; tables about.
        const [bx, by] = backAt(0.3 + rnd() * 0.4);
        put('counter', r, bx, by, Math.max(2, Math.min(5, Math.round((across ? bw : bh) / 3))));
        put('barrel', r, ...backAt(0.05));
        put('barrel', r, ...backAt(0.95));
        put('hearth', r, ...(across ? far(rnd() < 0.5 ? 0 : 1, 0.5) : far(0.5, rnd() < 0.5 ? 0 : 1)));
        tables(Math.max(2, Math.min(8, Math.floor(n / 14))), rnd() < 0.5 ? 'bench' : 'stool');
        put('bench', r, ...corner(0), 2);
        break;
      }
      case 'back room':
        put('table', r, cx, cy, n >= 16 ? 2 : 1);
        put('bench', r, cx - 1, cy);
        put('stool', r, cx + 1, cy);
        put('chest', r, ...corner(0));
        if (n >= 14) put('barrel', r, ...corner(3));
        break;
      case 'kitchen':
        put('oven', r, ...corner(0));
        put('hearth', r, ...corner(1));
        put('table', r, cx, cy, 1);
        put('shelf', r, ...corner(3), 2);
        put('barrel', r, ...corner(2));
        break;
      case 'store':
      case 'pantry':
        put('barrel', r, ...corner(0));
        put('crate', r, ...corner(1));
        put(b.name === 'pantry' ? 'shelf' : 'sack', r, ...corner(2), b.name === 'pantry' ? 2 : 1);
        put('barrel', r, ...corner(3));
        break;
      case 'parlour':
        put('hearth', r, ...corner(0));
        put('rug', r, cx, cy);
        put('chair', r, cx - 1, cy);
        put('chair', r, cx + 1, cy);
        put('sideboard', r, ...corner(3), 2);
        if (n >= 20) put('bookcase', r, ...corner(1), 2);
        break;
      case 'dining room':
        put('hearth', r, ...corner(0));
        put('table', r, cx, cy, Math.max(1, Math.min(3, Math.floor(Math.max(bw, bh) / 3))));
        put('chair', r, cx, cy - 1);
        put('chair', r, cx, cy + 1);
        put('chair', r, cx - 1, cy);
        put('chair', r, cx + 1, cy);
        put('sideboard', r, ...corner(3), 2);
        break;
      case 'study':
      case 'library':
        put('desk', r, cx, cy);
        put('chair', r, cx, cy + 1);
        put('bookcase', r, ...corner(0), 2);
        put('bookcase', r, ...corner(1), 2);
        if (n >= 16) put('rug', r, ...corner(3));
        break;
      case 'entrance hall':
        put('rug', r, cx, cy);
        put('hatstand', r, ...corner(0));
        put('bench', r, ...corner(3), 2);
        break;
      case 'landing':
        if (n >= 12) put('chest', r, ...corner(0));
        break;
      case 'guest room':
        beds(n >= 22 ? 2 : 1);
        if (n >= 12) put('chair', r, ...corner(0));
        break;
      case 'master bedroom':
        beds(1);
        put('wardrobe', r, ...corner(0));
        put('hearth', r, ...corner(1));
        if (n >= 20) put('rug', r, cx, cy);
        break;
      case 'bedroom':
      case 'nursery':
        beds(b.name === 'nursery' ? (n >= 14 ? 2 : 1) : n >= 24 ? 2 : 1);
        if (n >= 16) put('wardrobe', r, ...corner(0));
        break;
      case 'attic':
      case 'servants\' garret':
        put('straw', r, ...corner(3), 2);
        if (n >= 16) put('straw', r, ...corner(2), 2);
        put('crate', r, ...corner(0));
        break;
      case 'cellar':
        put('barrel', r, ...corner(0));
        put('barrel', r, ...corner(1));
        put('barrel', r, ...corner(2));
        put('rack', r, ...corner(3), 2);
        if (n >= 16) put('crate', r, cx, cy);
        break;
    }
  });
  return { room, names: rooms.map((b) => b.name), openings, pieces };
}
