import type { Rng } from '../gen/rng';
import { type DLevel, type DRoom, type DungeonSite, FLOOR, type PropKind, newLevel, roomOf, set } from './core';

/**
 * A labyrinth (D3, 9 December 2026: docs/design/dungeons.md): a great maze under a city's
 * labyrinth gatehouse, kept as a challenge. Three rings (four under the greatest cities), each a
 * maze of passages two paces wide between walls, each reached from the ring above at the same
 * spot; the way down is at the far end of each, and the heart of the labyrinth in the middle of the
 * last.
 *
 * - **The keeper's hall** at the foot of the stair from the gatehouse, below the first ring: the
 *   keeper's table and the book of those who came out. The gate from it into the maze is locked;
 *   the keeper opens it for the fee (the game: game/below/labyrinth.ts).
 * - **The maze:** a maze grown from the way in, every passage reached; some of its dead ends opened
 *   on into loops, most left as they are. Some dead ends hold the bones of the lost, a little
 *   treasure, a trap, or a key; traps lie in the passages on the way through.
 * - **Shortcuts:** locked doors (opened by the keys found in the maze) and a secret door through
 *   the walls between passages that lie far apart by the way round.
 * - **The heart:** a hall in the middle of the last ring, entered by one passage from its far side:
 *   the guardian, and the prize.
 */
export function labyrinth(site: DungeonSite, rnd: Rng, n: number): DLevel[] {
  const pop = Number(site.tags.find((t) => t.startsWith('pop:'))?.slice(4) ?? 0);
  const mw = pop >= GREAT_POP ? 17 : 15, mh = pop >= GREAT_POP ? 13 : 11;
  const ci = Math.floor(mw / 2), cj = Math.floor(mh / 2);
  const inHeart = (i: number, j: number) => Math.abs(i - ci) <= 1 && Math.abs(j - cj) <= 1;
  const out: DLevel[] = [];
  let arrival: [number, number] = [ci, mh - 1];
  for (let k = 0; k < n; k++) {
    const last = k === n - 1;
    const L = newLevel(RINGS[k] ?? `The ring ${k + 1}`, 3 * mw + 1, 3 * mh + (k === 0 ? 7 : 1));
    // The cells, and the passages between them (by the lower cell's index and the direction).
    const N = mw * mh, id = (i: number, j: number) => j * mw + i;
    const blocked = (i: number, j: number) => i < 0 || j < 0 || i >= mw || j >= mh || (last && inHeart(i, j));
    const east = new Uint8Array(N), south = new Uint8Array(N);
    // (Of two cells beside each other, the passage is kept by the one west or north.)
    const lower = (a: [number, number], b: [number, number]): [[number, number], boolean] => (id(...a) < id(...b) ? [a, b[0] > a[0]] : [b, a[0] > b[0]]);
    const linked = (a: [number, number], b: [number, number]) => {
      const [c, e] = lower(a, b);
      return (e ? east : south)[id(...c)] === 1;
    };
    const link = (a: [number, number], b: [number, number]) => {
      const [c, e] = lower(a, b);
      (e ? east : south)[id(...c)] = 1;
    };
    const STEPS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    // The maze, grown from the way in (a backtracker: long winding passages).
    const seen = new Uint8Array(N);
    const stack: [number, number][] = [arrival];
    seen[id(...arrival)] = 1;
    while (stack.length) {
      const [i, j] = stack[stack.length - 1];
      const next = STEPS.map(([dx, dy]) => [i + dx, j + dy] as [number, number]).filter(([x, y]) => !blocked(x, y) && !seen[id(x, y)]);
      if (!next.length) {
        stack.pop();
        continue;
      }
      const c = next[Math.floor(rnd() * next.length)];
      link([i, j], c);
      seen[id(...c)] = 1;
      stack.push(c);
    }
    const nbrs = (i: number, j: number) => STEPS.map(([dx, dy]) => [i + dx, j + dy] as [number, number]).filter(([x, y]) => !blocked(x, y));
    const degree = (i: number, j: number) => nbrs(i, j).filter((c) => linked([i, j], c)).length;
    // Some dead ends opened on into loops.
    for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) {
      if (blocked(i, j) || degree(i, j) !== 1 || (i === arrival[0] && j === arrival[1]) || rnd() >= BRAID) continue;
      const shut = nbrs(i, j).filter((c) => !linked([i, j], c));
      if (shut.length) link([i, j], shut[Math.floor(rnd() * shut.length)]);
    }
    // How far each cell is from the way in, by the passages.
    const dist = new Int32Array(N).fill(-1), from = new Int32Array(N).fill(-1);
    const q = [id(...arrival)];
    dist[q[0]] = 0;
    for (let h = 0; h < q.length; h++) {
      const i = q[h] % mw, j = Math.floor(q[h] / mw);
      for (const c of nbrs(i, j)) if (linked([i, j], c) && dist[id(...c)] < 0) {
        dist[id(...c)] = dist[q[h]] + 1;
        from[id(...c)] = q[h];
        q.push(id(...c));
      }
    }
    // The tiles: each cell two paces square, a pace of wall between.
    const cellRect = (i: number, j: number) => ({ x: 3 * i + 1, y: 3 * j + 1, w: 2, h: 2 });
    for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) {
      if (blocked(i, j)) continue;
      for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) set(L, 3 * i + 1 + x, 3 * j + 1 + y, FLOOR);
      if (east[id(i, j)]) for (let y = 0; y < 2; y++) set(L, 3 * i + 3, 3 * j + 1 + y, FLOOR);
      if (south[id(i, j)]) for (let x = 0; x < 2; x++) set(L, 3 * i + 1 + x, 3 * j + 3, FLOOR);
    }
    const props: [PropKind, number, number][] = [];
    const room = (r: { x: number; y: number; w: number; h: number }, tags: string[]): DRoom => {
      const d = roomOf(r, 1, tags);
      L.rooms.push(d);
      return d;
    };
    // The keeper's hall, below the first ring, and the locked gate from it into the maze.
    if (k === 0) {
      const gx = 3 * arrival[0] + 1, hy = 3 * mh + 1;
      const hall = { x: gx - 3, y: hy, w: 8, h: 5 };
      for (let y = 0; y < hall.h; y++) for (let x = 0; x < hall.w; x++) set(L, hall.x + x, hall.y + y, FLOOR);
      set(L, gx, hy - 1, FLOOR);
      L.doors.push({ x: gx, y: hy, vertical: false, kind: 'locked' });
      L.links.push({ x: gx, y: hy + 3, dir: 'up', to: -1, style: 'stairs' });
      room(hall, ['lab-hall']);
      props.push(['table', gx + 3, hy + 1.5], ['bookcase', hall.x + 1, hy + 0.5], ['chest', hall.x + 0.5, hy + 4.5], ['brazier', hall.x + 0.5, hy + 1.5], ['brazier', hall.x + 7.5, hy + 1.5]);
    } else L.links.push({ x: 3 * arrival[0] + 1, y: 3 * arrival[1] + 1, dir: 'up', to: k - 1, style: 'stairs' });
    // The way down at the far end (outside where the heart will be), or the heart.
    let goal: [number, number] = arrival;
    if (!last) {
      let best = -1;
      for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) if (!inHeart(i, j) && dist[id(i, j)] > best) {
        best = dist[id(i, j)];
        goal = [i, j];
      }
      const r = cellRect(...goal);
      L.links.push({ x: r.x, y: r.y, dir: 'down', to: k + 1, style: 'stairs' });
      room(r, ['lab-down']);
    } else {
      // Its one way in: from the cell beside it farthest from the way down to this ring.
      let best = -1, door: [number, number, number, number] = [ci, cj - 2, ci, cj - 1];
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const [dx, dy] of STEPS) {
        const a = i + dx, b = j + dy;
        if (blocked(a, b) || inHeart(a, b) || dist[id(a, b)] <= best) continue;
        best = dist[id(a, b)];
        door = [a, b, i, j];
        goal = [a, b];
      }
      const hx = 3 * (ci - 1) + 1, hy = 3 * (cj - 1) + 1;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) set(L, hx + x, hy + y, FLOOR);
      const [a, b, i, j] = door;
      if (a !== i) for (let y = 0; y < 2; y++) set(L, 3 * Math.max(a, i), 3 * j + 1 + y, FLOOR);
      else for (let x = 0; x < 2; x++) set(L, 3 * i + 1 + x, 3 * Math.max(b, j), FLOOR);
      room({ x: hx, y: hy, w: 8, h: 8 }, ['lab-heart']);
      props.push(['pillar', hx + 1, hy + 1], ['pillar', hx + 7, hy + 1], ['pillar', hx + 1, hy + 7], ['pillar', hx + 7, hy + 7], ['chest', hx + 4, hy + 4], ['bones', hx + 2.5, hy + 5.5], ['bones', hx + 5.5, hy + 2.5]);
    }
    // The way through (from the way in to the goal), for its traps.
    const path = new Set<number>();
    for (let c = id(...goal); c >= 0; c = from[c]) path.add(c);
    const taken = new Set<number>([id(...arrival), id(...goal)]);
    // Dead ends: the bones of the lost, a little treasure, a trap; the first ring's farthest holds a key.
    const ends: [number, number][] = [];
    for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) if (!blocked(i, j) && degree(i, j) === 1 && !taken.has(id(i, j))) ends.push([i, j]);
    ends.sort((p, r) => dist[id(...r)] - dist[id(...p)]);
    const nEnds = Math.min(ends.length, 5 + k);
    for (let e = 0; e < nEnds; e++) {
      const c = ends[e];
      const what = e === 0 && k <= 1 ? 'key' : pickW(rnd, [['bones', 3], ['treasure', 2], ['trap', 2], ['empty', 1]]);
      room(cellRect(...c), ['lab-dead', what]);
      taken.add(id(...c));
      if (what === 'bones') props.push(['bones', 3 * c[0] + 1.5, 3 * c[1] + 1.5]);
    }
    // Traps in the passages on the way through.
    const onPath = [...path].filter((c) => !taken.has(c) && dist[c] > 3);
    for (let t = 0; t < Math.min(onPath.length, 2 + k); t++) {
      const c = onPath.splice(Math.floor(rnd() * onPath.length), 1)[0];
      room(cellRect(c % mw, Math.floor(c / mw)), ['lab-passage', 'trap']);
    }
    // Shortcuts through the walls between passages far apart by the way round: locked doors, and a secret one.
    const cuts: [number, number, number, number, number][] = [];
    for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) for (const [dx, dy] of [[1, 0], [0, 1]] as [number, number][]) {
      const a = i + dx, b = j + dy;
      if (blocked(i, j) || blocked(a, b) || linked([i, j], [a, b])) continue;
      const gap = Math.abs(dist[id(i, j)] - dist[id(a, b)]);
      if (gap >= SHORTCUT) cuts.push([i, j, a, b, gap]);
    }
    cuts.sort((p, r) => r[4] - p[4]);
    const doorsWanted: ('locked' | 'secret')[] = k === 0 ? ['locked', 'secret'] : ['locked', 'locked', 'secret'];
    const used: [number, number][] = [];
    for (const kind of doorsWanted) {
      const c = cuts.find(([i, j, a, b]) => !used.some(([x, y]) => Math.abs(x - i) + Math.abs(y - j) < 4 || Math.abs(x - a) + Math.abs(y - b) < 4));
      if (!c) break;
      const [i, j, a, b] = c;
      used.push([i, j], [a, b]);
      // A gap of one pace in the wall, the door in it.
      if (a !== i) {
        const x = 3 * a, y = 3 * j + 1 + Math.floor(rnd() * 2);
        set(L, x, y, FLOOR);
        L.doors.push({ x, y, vertical: true, kind });
      } else {
        const x = 3 * i + 1 + Math.floor(rnd() * 2), y = 3 * b;
        set(L, x, y, FLOOR);
        L.doors.push({ x, y, vertical: false, kind });
      }
    }
    for (const [kind, x, y] of props) L.props.push({ kind, x, y });
    out.push(L);
    arrival = goal;
  }
  return out;
}

/** The rings by name, outermost first. */
const RINGS = ['The first ring', 'The second ring', 'The third ring', 'The fourth ring'];
/** People of a city whose labyrinth is larger. */
const GREAT_POP = 40000;
/** The chance a dead end is opened on into a loop. */
const BRAID = 0.12;
/** How much farther round (cells) one side of a wall lies than the other, at the least, for a shortcut through it. */
const SHORTCUT = 14;

function pickW<T>(rnd: Rng, items: [T, number][]): T {
  let r = rnd() * items.reduce((t, [, w]) => t + w, 0);
  for (const [v, w] of items) if ((r -= w) <= 0) return v;
  return items[items.length - 1][0];
}
