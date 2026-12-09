import { mulberry32, type Rng, shuffle } from '../gen/rng';
import {
  CHANNEL, CELL_M, type DelveDistrict, type DLevel, delveDistricts, type DoorKind, type DRoom, type Dungeon, type DungeonSite, FLOOR, GROUND, type LinkStyle, type PropKind, type Rect, RUBBLE, VOID, WATER,
  at, carveCircle, carveCorridor, carveRect, centre, connectAll, doorsForRooms, newLevel, open, overlaps, pick, pickW, roomOf, scatterRooms, set,
} from './core';
import { writeKey } from './key';
import { prison } from './prison';
import { labyrinth } from './labyrinth';
import { stronghold } from './hold';
import { DMath } from '../dmath';

/** Number of levels from the tags ("3 levels"), else the kind's default. */
export function dungeonLevels(site: DungeonSite): number {
  for (const t of site.tags) {
    const m = /^(\d+) (levels|floors)$/.exec(t);
    // (A great ruin goes down as far as ten: D2; an endless dungeon as far as the wanderer has gone: D5.)
    if (m) return Math.max(1, Math.min(site.kind === 'endless' ? 100000 : site.tags.includes('great') ? 10 : 6, +m[1]));
  }
  return 1;
}

const cache = new Map<string, Dungeon>();

export function dungeon(site: DungeonSite): Dungeon {
  const key = `${site.id}:${site.seed}:${dungeonLevels(site)}`;
  let d = cache.get(key);
  if (!d) {
    d = build(site);
    cache.set(key, d);
    if (cache.size > 30) cache.delete(cache.keys().next().value!);
  }
  return d;
}

function build(site: DungeonSite): Dungeon {
  const rnd = mulberry32(site.seed ^ 0xd06e0);
  const n = dungeonLevels(site);
  let levels: DLevel[];
  switch (site.kind) {
    case 'tower': levels = tower(site, rnd, n); break;
    case 'mine': levels = stack(n, rnd, (k, anchors) => mineLevel(site, rnd, k, anchors), 'shaft'); break;
    case 'catacomb': levels = stack(n, rnd, (k, anchors) => catacombLevel(site, rnd, k, anchors), 'stairs'); break;
    case 'sewer': levels = stack(n, rnd, (k, anchors) => {
      if (k === 0) return sewerLevel(site, rnd);
      if (k >= 4 && site.tags.includes('deeps')) return caveDeepsLevel(site, rnd, k, 4, anchors, k === n - 1);
      if (k >= 2 && site.tags.includes('warrens')) return warrenLevel(site, rnd, k, anchors);
      const sc = Math.max(1, Math.min(3, site.scale ?? 1));
      const L = vaultLevel(site, rnd, k, anchors, 'Cistern level', Math.round(64 * sc), Math.round(48 * sc));
      // A cult's hidden temple off the cisterns (D1).
      if (k === 1 && site.tags.includes('cult')) cultTemple(L, rnd);
      return L;
    }, 'ladder'); break;
    case 'ruin': levels = stack(n, rnd, (k, anchors) => {
      if (k === 0) return ruinLevel(site, rnd);
      // A great ruin (D2): below its cellars, the caves they were dug into.
      if (k >= 3 && site.tags.includes('deeps')) return caveDeepsLevel(site, rnd, k, 3, anchors, k === n - 1);
      return vaultLevel(site, rnd, k, anchors, k === 1 ? 'Cellars' : `Cellars, level ${k}`, 40, 30);
    }, 'stairs'); break;
    case 'well': levels = stack(n, rnd, (k, anchors) => k === 0 ? wellLevel(site, rnd) : vaultLevel(site, rnd, k, anchors, 'Hidden vaults', 36, 28), 'stairs'); break;
    case 'delve': levels = delve(site, rnd); break;
    case 'prison': levels = prison(site, rnd); break;
    case 'hold': levels = stronghold(site, rnd); break;
    case 'labyrinth': levels = labyrinth(site, rnd, n); break;
    case 'endless': levels = endlessLevels(site, rnd, n); break;
    default: levels = stack(n, rnd, (k, anchors) => cryptLevel(site, rnd, k, anchors), 'stairs'); break;
  }
  // Rooms are numbered through the whole dungeon, level by level.
  let num = 1;
  for (const L of levels) for (const r of L.rooms) if (r.n) r.n = num++;
  const d: Dungeon = { site, title: site.name, hook: '', levels };
  writeKey(d, mulberry32(site.seed ^ 0x6e7));
  // A delve's overview names its districts and says what each holds.
  for (const L of levels) for (const r of L.rooms) {
    const o = OVERVIEW_TEXT.get(r);
    if (!o) continue;
    [r.name, r.text] = o;
    r.notes = [];
  }
  return d;
}

/**
 * Builds levels top down; each level's ways down (in rooms far from the way in) become the
 * anchors the next level must open a room around, so the ways line up.
 */
function stack(n: number, rnd: Rng, level: (k: number, anchors: [number, number][]) => DLevel, style: LinkStyle): DLevel[] {
  const out: DLevel[] = [];
  let anchors: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    const L = level(k, anchors);
    for (const [x, y] of anchors) L.links.push({ x, y, dir: 'up', to: k - 1, style });
    if (k + 1 < n) {
      const from = L.entrances[0] ?? (anchors[0] ? { x: anchors[0][0], y: anchors[0][1] } : { x: L.W / 2, y: L.H / 2 });
      const cands = L.rooms.filter((r) => r.n && r.w >= 3 && r.h >= 3 && r.x >= 3 && r.y >= 3 && r.x + r.w <= L.W - 3 && r.y + r.h <= L.H - 3 && !r.tags.includes('outfall') && !anchors.some(([x, y]) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h))
        .sort((a, b) => DMath.hypot2(b.lx - from.x, b.ly - from.y) - DMath.hypot2(a.lx - from.x, a.ly - from.y));
      const r = cands[0] ?? L.rooms[0];
      // An open, dry cell in the room near a random spot of its middle.
      const want: [number, number] = [r.x + 1 + Math.floor(rnd() * Math.max(1, r.w - 2)), r.y + 1 + Math.floor(rnd() * Math.max(1, r.h - 2))];
      let p: [number, number] = want, bd = Infinity;
      for (let y = r.y; y < r.y + r.h; y++) {
        for (let x = r.x; x < r.x + r.w; x++) {
          if (at(L, x, y) !== FLOOR) continue;
          const d = DMath.hypot2(x - want[0], y - want[1]);
          if (d < bd) {
            bd = d;
            p = [x, y];
          }
        }
      }
      // Keep it clear of props.
      L.props = L.props.filter((q) => DMath.hypot2(q.x - (p[0] + 0.5), q.y - (p[1] + 0.5)) > 1.2);
      L.links.push({ x: p[0], y: p[1], dir: 'down', to: k + 1, style });
      r.tags.push(`down:${style}`);
      anchors = [p];
    }
    out.push(L);
  }
  return out;
}

/**
 * An endless dungeon's levels (D5, 9 December 2026: docs/design/dungeons.md): as many as asked for
 * (the wanderer's depth and a few more), each made as one of the kinds of place below, chosen by its
 * depth: crypts, catacombs and forgotten cellars near the top; mines, then warrens; then natural
 * caverns, more of them the deeper. Each level is made from its own random stream, so that asking
 * for more levels leaves those above as they were (the dungeon is made anew only with a new seed,
 * on a new visit: core local/chunk.ts, `setEndless`).
 */
function endlessLevels(site: DungeonSite, rnd: Rng, n: number): DLevel[] {
  void rnd;
  const out: DLevel[] = [];
  let anchors: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    const r = mulberry32((site.seed ^ Math.imul(k + 1, 0x9e3779b1)) >>> 0);
    const kind = k === 0 ? 'vault' : pickW(r, ENDLESS_KINDS.map(([kd, w0, slope]) => [kd, Math.max(0, w0 + slope * Math.min(k, 30))] as [string, number]));
    const L = kind === 'crypt' ? cryptLevel(site, r, k, anchors)
      : kind === 'catacomb' ? catacombLevel(site, r, k, anchors)
        : kind === 'mine' ? mineLevel(site, r, k, anchors)
          : kind === 'warren' ? warrenLevel(site, r, k, anchors)
            : kind === 'cave' ? caveDeepsLevel(site, r, k, -1, anchors, false)
              : vaultLevel(site, r, k, anchors, 'Forgotten cellars', 44, 32);
    L.source = kind === 'vault' ? 'ruin' : kind === 'warren' ? 'cave' : kind;
    L.name = `${k + 1}${ordinal(k + 1)} level: ${ENDLESS_NAME[kind] ?? 'halls'}`;
    for (const [x, y] of anchors) L.links.push({ x, y, dir: 'up', to: k - 1, style: 'stairs' });
    // The way down: on open floor within the part every kind of level has (the smallest is 40 by 30),
    // as far from the way in as may be, so that the level below can hold it.
    if (k + 1 < n) {
      const from = anchors[0] ?? [ENDLESS_CORE[0] / 2, ENDLESS_CORE[1] / 2];
      let p: [number, number] | null = null, best = -1;
      for (let y = 4; y < ENDLESS_CORE[1] - 4; y++) for (let x = 4; x < ENDLESS_CORE[0] - 4; x++) {
        if (at(L, x, y) !== FLOOR || L.links.some((l) => Math.abs(l.x - x) + Math.abs(l.y - y) < 3)) continue;
        const d = DMath.hypot2(x - from[0], y - from[1]) + r() * 3;
        if (d > best) {
          best = d;
          p = [x, y];
        }
      }
      // (None open there: a chamber cut for it, joined to the nearest open floor.)
      if (!p) {
        p = [8 + Math.floor(r() * (ENDLESS_CORE[0] - 16)), 6 + Math.floor(r() * (ENDLESS_CORE[1] - 12))];
        carveRect(L, p[0] - 1, p[1] - 1, 3, 3);
        let near: [number, number] | null = null, nd = Infinity;
        for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) if (at(L, x, y) === FLOOR && Math.abs(x - p[0]) + Math.abs(y - p[1]) > 2) {
          const d = DMath.hypot2(x - p[0], y - p[1]);
          if (d < nd) {
            nd = d;
            near = [x, y];
          }
        }
        if (near) carveCorridor(L, p[0], p[1], near[0], near[1], r() < 0.5);
      }
      L.props = L.props.filter((q) => DMath.hypot2(q.x - (p![0] + 0.5), q.y - (p![1] + 0.5)) > 1.2);
      L.links.push({ x: p[0], y: p[1], dir: 'down', to: k + 1, style: 'stairs' });
      const room = L.rooms.find((q) => q.n && p![0] >= q.x && p![0] < q.x + q.w && p![1] >= q.y && p![1] < q.y + q.h);
      if (room) room.tags.push('down:stairs');
      anchors = [p];
    }
    out.push(L);
  }
  return out;
}
/** The part every kind of an endless dungeon's levels has (cells): the ways down are kept within it. */
const ENDLESS_CORE: [number, number] = [40, 30];
/** The kinds of an endless dungeon's levels: the weight of each at the top, and how it changes with each level down. */
const ENDLESS_KINDS: [string, number, number][] = [['crypt', 3, -0.08], ['catacomb', 3, -0.08], ['vault', 2, -0.05], ['mine', 1, 0.05], ['warren', 0, 0.12], ['cave', 0, 0.15]];
const ENDLESS_NAME: Record<string, string> = { crypt: 'tombs', catacomb: 'bone-halls', vault: 'forgotten cellars', mine: 'old workings', warren: 'warrens', cave: 'caverns' };
const ordinal = (n: number) => (n % 100 >= 11 && n % 100 <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th');

/** Rooms scattered, joined by corridors, with anchor rooms opened around the ways from above. */
function roomsAndCorridors(
  L: DLevel, rnd: Rng, o: { n: number; size: [number, number]; anchors: [number, number][]; margin?: number; corridorW?: number; hFirst?: () => boolean },
): Rect[] {
  const rects: Rect[] = o.anchors.map(([x, y]) => {
    const w = 3 + Math.floor(rnd() * 3), h = 3 + Math.floor(rnd() * 3);
    return { x: Math.max(2, Math.min(L.W - w - 2, x - Math.floor(w / 2))), y: Math.max(2, Math.min(L.H - h - 2, y - Math.floor(h / 2))), w, h };
  });
  for (const r of scatterRooms(L.W, L.H, o.n * 3, rnd, o.size, o.margin ?? 2)) {
    if (rects.length >= o.n + o.anchors.length) break;
    if (rects.every((q) => !overlaps(q, r, o.margin ?? 2))) rects.push(r);
  }
  for (const r of rects) carveRect(L, r.x, r.y, r.w, r.h);
  // Anchors clamped away from the edge still open onto their room.
  o.anchors.forEach(([x, y], k) => carveCorridor(L, x, y, ...centre(rects[k]), rnd() < 0.5));
  const pts = rects.map(centre);
  for (const [a, b] of connectAll(pts, rnd, 0.25)) {
    carveCorridor(L, pts[a][0], pts[a][1], pts[b][0], pts[b][1], o.hFirst ? o.hFirst() : rnd() < 0.5, o.corridorW ?? 1);
  }
  return rects;
}

const doorPick = (rnd: Rng, w: [DoorKind, number][]) => () => pickW(rnd, w);

// ---- Crypts -------------------------------------------------------------------------------------

function cryptLevel(site: DungeonSite, rnd: Rng, k: number, anchors: [number, number][]): DLevel {
  const large = site.tags.includes('large');
  const W = large ? 40 : 32, H = large ? 30 : 26;
  const L = newLevel(k === 0 ? 'Upper crypt' : k === 1 ? 'Lower crypt' : `Lower crypt ${k}`, W, H);
  // Symmetric about the north–south axis: build the west half and mirror it.
  const half = Math.floor(W / 2);
  const rects: Rect[] = [];
  const n = (large ? 6 : 4) + Math.floor(rnd() * 2);
  // A central hall on the axis.
  const hall: Rect = { x: half - 2 - Math.floor(rnd() * 2), y: Math.floor(H / 2) - 3, w: 0, h: 5 + Math.floor(rnd() * 3) };
  hall.w = 2 * (half - hall.x);
  rects.push(hall);
  for (const r of scatterRooms(half - 1, H, n * 3, rnd, [3, 6], 2)) {
    if (rects.length > n) break;
    const m: Rect = { x: W - r.x - r.w, y: r.y, w: r.w, h: r.h };
    if (rects.every((q) => !overlaps(q, r, 2) && !overlaps(q, m, 2)) && !overlaps(r, m, 2)) rects.push(r, m);
  }
  // Anchor rooms (ways from above), unmirrored.
  for (const [x, y] of anchors) {
    const r: Rect = { x: Math.max(2, Math.min(W - 6, x - 2)), y: Math.max(2, Math.min(H - 6, y - 2)), w: 4, h: 4 };
    rects.push(r);
  }
  for (const r of rects) carveRect(L, r.x, r.y, r.w, r.h);
  const pts = rects.map(centre);
  for (const [a, b] of connectAll(pts, rnd, 0.15)) {
    const hf = rnd() < 0.5;
    carveCorridor(L, pts[a][0], pts[a][1], pts[b][0], pts[b][1], hf);
    // Mirror the corridor too, so the halves match.
    carveCorridor(L, W - 1 - pts[a][0], pts[a][1], W - 1 - pts[b][0], pts[b][1], hf);
  }
  if (k === 0) {
    // The way in: a straight passage from the south up the axis to the hall.
    carveCorridor(L, half, hall.y + hall.h, half, H - 1, false, 1);
    carveCorridor(L, half - 1, hall.y + hall.h, half - 1, H - 1, false, 1);
    L.entrances.push({ x: half, y: H - 1, dir: -Math.PI / 2 });
  }
  doorsForRooms(L, rects, rnd, doorPick(rnd, [['door', 4], ['arch', 3], ['locked', 1.2], ['secret', 0.5], ['portcullis', 0.5]]));
  // Rooms: the hall with pillars and an altar or statue, burial vaults with sarcophagi, ossuaries, chapels.
  rects.forEach((r, i) => {
    const room = roomOf(r, 1);
    if (i === 0) {
      room.tags.push('hall');
      for (let x = r.x + 1; x < r.x + r.w - 1; x += 2) {
        if (r.h >= 5) {
          L.props.push({ kind: 'pillar', x: x + 0.5, y: r.y + 1.5 }, { kind: 'pillar', x: x + 0.5, y: r.y + r.h - 1.5 });
        }
      }
      L.props.push({ kind: k === 0 ? 'statue' : 'altar', x: r.x + r.w / 2, y: r.y + 1, w: 2, h: 1 });
    } else {
      const kind = pickW(rnd, [['vault', 4], ['ossuary', 2], ['chapel', 1], ['treasury', 0.6], ['guard', 1]] as [string, number][]);
      room.tags.push(kind);
      if (kind === 'vault') {
        const vertical = r.h > r.w;
        const count = Math.max(1, Math.floor((vertical ? r.h : r.w) / 2));
        for (let q = 0; q < count; q++) {
          const t = (q + 0.5) / count;
          L.props.push(vertical
            ? { kind: 'sarcophagus', x: r.x + r.w / 2, y: r.y + t * r.h, a: 0, w: Math.min(1.6, r.w - 1), h: 0.8 }
            : { kind: 'sarcophagus', x: r.x + t * r.w, y: r.y + r.h / 2, a: Math.PI / 2, w: Math.min(1.6, r.h - 1), h: 0.8 });
        }
      } else if (kind === 'ossuary') {
        for (let x = r.x; x < r.x + r.w; x++) L.props.push({ kind: 'skull', x: x + 0.5, y: r.y + 0.35 }, { kind: 'skull', x: x + 0.5, y: r.y + r.h - 0.35 });
        L.props.push({ kind: 'bones', x: r.x + r.w / 2, y: r.y + r.h / 2 });
      } else if (kind === 'chapel') L.props.push({ kind: 'altar', x: r.x + r.w / 2, y: r.y + 0.8, w: 2, h: 1 }, { kind: 'brazier', x: r.x + 0.8, y: r.y + 0.8 }, { kind: 'brazier', x: r.x + r.w - 0.8, y: r.y + 0.8 });
      else if (kind === 'treasury') L.props.push({ kind: 'chest', x: r.x + r.w / 2, y: r.y + r.h / 2 }, { kind: 'urn', x: r.x + 0.6, y: r.y + 0.6 });
      else L.props.push({ kind: 'table', x: r.x + r.w / 2, y: r.y + r.h / 2, w: 1.6, h: 0.9 });
    }
    L.rooms.push(room);
  });
  // Burial niches along the corridors.
  niches(L, rnd, 0.25);
  return L;
}

/** Niches (loculi) cut into corridor walls: a prop on a wall cell beside a corridor cell. */
function niches(L: DLevel, rnd: Rng, chance: number): void {
  for (let y = 1; y < L.H - 1; y++) {
    for (let x = 1; x < L.W - 1; x++) {
      if (at(L, x, y) !== FLOOR || L.rooms.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (at(L, x + dx, y + dy) !== VOID || rnd() > chance) continue;
        // Only where the corridor runs past (both cells along the wall are floor or wall alike).
        L.props.push({ kind: 'niche', x: x + 0.5 + dx * 0.7, y: y + 0.5 + dy * 0.7, a: DMath.atan2(dy, dx) });
      }
    }
  }
}

// ---- Catacombs ----------------------------------------------------------------------------------

function catacombLevel(site: DungeonSite, rnd: Rng, k: number, anchors: [number, number][]): DLevel {
  const W = 42, H = 32;
  const L = newLevel(k === 0 ? 'Upper galleries' : k === 1 ? 'Deep galleries' : `Deep galleries ${k}`, W, H);
  // A maze of narrow galleries on a 4-cell lattice (randomised depth-first, with extra openings).
  const S = 4, nx = Math.floor((W - 2) / S), ny = Math.floor((H - 2) / S);
  const node = (i: number, j: number): [number, number] => [1 + i * S + 1, 1 + j * S + 1];
  const seen = new Uint8Array(nx * ny);
  const stackN = [Math.floor(rnd() * nx * ny)];
  seen[stackN[0]] = 1;
  while (stackN.length) {
    const c = stackN[stackN.length - 1], i = c % nx, j = (c / nx) | 0;
    const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [i + a, j + b]).filter(([a, b]) => a >= 0 && b >= 0 && a < nx && b < ny && !seen[b * nx + a]);
    if (!nb.length) {
      stackN.pop();
      continue;
    }
    const [a, b] = pick(rnd, nb);
    seen[b * nx + a] = 1;
    const p = node(i, j), q = node(a, b);
    carveCorridor(L, p[0], p[1], q[0], q[1], true);
    stackN.push(b * nx + a);
  }
  for (let t = 0; t < nx * ny * 0.25; t++) {
    const i = Math.floor(rnd() * (nx - 1)), j = Math.floor(rnd() * (ny - 1));
    const p = node(i, j), q = rnd() < 0.5 ? node(i + 1, j) : node(i, j + 1);
    carveCorridor(L, p[0], p[1], q[0], q[1], true);
  }
  // Chambers at some nodes: ossuaries, burial chapels, a few dead-end crypts.
  const rects: Rect[] = [];
  const nCh = 5 + Math.floor(rnd() * 4);
  const nodes: [number, number][] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) nodes.push(node(i, j));
  for (const [x, y] of anchors) nodes.unshift([x, y]);
  for (const [x, y] of anchors) {
    // The way down from above always opens into a chamber, joined to the nearest gallery node.
    const r: Rect = { x: Math.max(1, Math.min(W - 4, x - 1)), y: Math.max(1, Math.min(H - 4, y - 1)), w: 3, h: 3 };
    carveRect(L, r.x, r.y, r.w, r.h);
    const nn = nodes.slice(anchors.length).reduce((a, b) => (DMath.hypot2(b[0] - x, b[1] - y) < DMath.hypot2(a[0] - x, a[1] - y) ? b : a));
    carveCorridor(L, x, y, nn[0], nn[1], rnd() < 0.5);
    rects.push(r);
  }
  for (const [x, y] of shuffle(nodes.slice(anchors.length), rnd)) {
    if (rects.length >= nCh + anchors.length) break;
    const big = rnd() < 0.35;
    const r: Rect = { x: x - (big ? 2 : 1), y: y - (big ? 2 : 1), w: big ? 5 : 3, h: big ? 5 : 3 };
    if (r.x < 1 || r.y < 1 || r.x + r.w > W - 1 || r.y + r.h > H - 1 || rects.some((q) => overlaps(q, r, 1))) continue;
    rects.push(r);
    carveRect(L, r.x, r.y, r.w, r.h);
  }
  if (k === 0) {
    const r = rects.reduce((a, b) => (b.y < a.y ? b : a));
    const [cx] = centre(r);
    carveCorridor(L, cx, r.y, cx, 0, false);
    L.entrances.push({ x: cx, y: 0, dir: Math.PI / 2 });
  }
  doorsForRooms(L, rects, rnd, doorPick(rnd, [['arch', 5], ['door', 2], ['bars', 1], ['secret', 0.3]]));
  for (const r of rects) {
    const room = roomOf(r, 1, [pickW(rnd, [['ossuary', 4], ['chapel', 1.5], ['vault', 2], ['shrine', 1]] as [string, number][])]);
    if (room.tags[0] === 'ossuary') {
      for (let x = r.x; x < r.x + r.w; x++) L.props.push({ kind: 'skull', x: x + 0.5, y: r.y + 0.35 }, { kind: 'skull', x: x + 0.5, y: r.y + r.h - 0.35 });
      L.props.push({ kind: 'bones', x: r.x + r.w / 2, y: r.y + r.h / 2 });
    } else if (room.tags[0] === 'vault') L.props.push({ kind: 'sarcophagus', x: r.x + r.w / 2, y: r.y + r.h / 2, a: rnd() < 0.5 ? 0 : Math.PI / 2, w: 1.6, h: 0.8 });
    else if (room.tags[0] === 'chapel') L.props.push({ kind: 'altar', x: r.x + r.w / 2, y: r.y + 0.8, w: 1.6, h: 0.8 }, { kind: 'brazier', x: r.x + 0.7, y: r.y + r.h - 0.7 });
    else L.props.push({ kind: 'statue', x: r.x + r.w / 2, y: r.y + r.h / 2 });
    L.rooms.push(room);
  }
  // Galleries lined with burial niches, many holding bones.
  niches(L, rnd, 0.55);
  for (const p of L.props) if (p.kind === 'niche' && rnd() < 0.15) L.props.push({ kind: 'skull', x: p.x, y: p.y });
  return L;
}

// ---- Mines ---------------------------------------------------------------------------------------

function mineLevel(site: DungeonSite, rnd: Rng, k: number, anchors: [number, number][], size: [number, number] = [46, 34]): DLevel {
  const [W, H] = size;
  const L = newLevel(k === 0 ? 'Adit level' : `Level ${k + 1}`, W, H);
  // Galleries: a main drift across the level, cross-cuts off it, and stopes (worked-out chambers).
  const y0 = 8 + Math.floor(rnd() * (H - 16));
  const start: [number, number] = k === 0 ? [0, y0] : anchors[0] ?? [Math.floor(W / 2), y0];
  // The main drift runs to the far side of the level from where it starts.
  const endX = start[0] > W / 2 ? 3 + Math.floor(rnd() * 6) : W - 4 - Math.floor(rnd() * 6);
  const mainEnd: [number, number] = [endX, Math.max(4, Math.min(H - 5, y0 + Math.floor((rnd() - 0.5) * 14)))];
  const drift = wanderPath(start, mainEnd, rnd);
  for (const [x, y] of drift) carveRect(L, x, y, 2, 2);
  L.rails.push(drift.map(([x, y]) => [x + 1, y + 1]));
  if (k === 0) L.entrances.push({ x: 0, y: y0, dir: 0 });
  const rects: Rect[] = [];
  const cuts = Math.round((4 + Math.floor(rnd() * 4)) * Math.sqrt((W * H) / (46 * 34)));
  for (let c = 0; c < cuts; c++) {
    const from = drift[Math.floor((0.15 + 0.8 * rnd()) * drift.length)];
    const to: [number, number] = [Math.max(3, Math.min(W - 4, from[0] + Math.floor((rnd() - 0.5) * 18))), rnd() < 0.5 ? 3 + Math.floor(rnd() * 5) : H - 4 - Math.floor(rnd() * 5)];
    const path = wanderPath(from, to, rnd);
    for (const [x, y] of path) set(L, x, y, at(L, x, y) || FLOOR);
    // A stope at the end of most cross-cuts.
    if (rnd() < 0.8) {
      const r = 2 + rnd() * 2.2;
      carveCircle(L, to[0] + 0.5, to[1] + 0.5, r);
      carveCircle(L, to[0] + 0.5 + (rnd() - 0.5) * 3, to[1] + 0.5 + (rnd() - 0.5) * 3, r * 0.7);
      const box = { x: Math.floor(to[0] - r), y: Math.floor(to[1] - r), w: Math.ceil(2 * r), h: Math.ceil(2 * r) };
      // Stopes that run together are one chamber in the key.
      if (rects.every((q) => !overlaps(q, box, 0))) rects.push(box);
    }
  }
  for (const [x, y] of anchors) {
    carveCircle(L, x + 0.5, y + 0.5, 2.6);
    rects.push({ x: x - 2, y: y - 2, w: 5, h: 5 });
    const near = drift.reduce((a, b) => (DMath.hypot2(b[0] - x, b[1] - y) < DMath.hypot2(a[0] - x, a[1] - y) ? b : a));
    for (const [px, py] of wanderPath([x, y], near, rnd)) set(L, px, py, at(L, px, py) || FLOOR);
  }
  // Timber supports along the drift, ore showing in the stope walls, a cart or two on the rails.
  for (let q = 3; q < drift.length - 1; q += 4) {
    const [x, y] = drift[q], [x2, y2] = drift[q + 1];
    L.props.push({ kind: 'support', x: x + 1, y: y + 1, a: DMath.atan2(y2 - y, x2 - x) + Math.PI / 2, w: 2.2 });
  }
  L.props.push({ kind: 'cart', x: drift[Math.floor(drift.length * (0.3 + 0.4 * rnd()))][0] + 1, y: drift[Math.floor(drift.length * 0.5)][1] + 1, a: 0 });
  for (const r of rects) {
    const room = roomOf(r, 1, [pickW(rnd, [['stope', 4], ['ore', 2], ['flooded', site.tags.includes('wet') ? 2 : 0.4], ['camp', 1], ['collapse', 1]] as [string, number][])]);
    if (room.tags[0] === 'ore' || room.tags[0] === 'stope') {
      for (let q = 0; q < 6; q++) {
        const a = rnd() * Math.PI * 2, d = Math.min(r.w, r.h) * 0.45;
        L.props.push({ kind: 'ore', x: r.x + r.w / 2 + DMath.cos(a) * d, y: r.y + r.h / 2 + DMath.sin(a) * d });
      }
    } else if (room.tags[0] === 'flooded') {
      for (let y = r.y + 1; y < r.y + r.h - 1; y++) for (let x = r.x + 1; x < r.x + r.w - 1; x++) if (at(L, x, y) === FLOOR && rnd() < 0.7) set(L, x, y, WATER);
    } else if (room.tags[0] === 'camp') L.props.push({ kind: 'crate', x: r.x + r.w / 2, y: r.y + r.h / 2 }, { kind: 'barrel', x: r.x + r.w / 2 + 1, y: r.y + r.h / 2 });
    else for (let q = 0; q < 6; q++) L.props.push({ kind: 'rubble', x: r.x + rnd() * r.w, y: r.y + rnd() * r.h });
    room.lx = r.x + r.w / 2;
    room.ly = r.y + r.h / 2;
    L.rooms.push(room);
  }
  // The anchors' rooms keep their ways clear of water.
  for (const [x, y] of anchors) for (let j = y - 1; j <= y + 1; j++) for (let i = x - 1; i <= x + 1; i++) if (at(L, i, j) === WATER) set(L, i, j, FLOOR);
  return L;
}

/**
 * A level of the warrens under a city's sewers (from play, 4 December 2026): natural caverns, blobs
 * of open rock joined by crooked passages, where kobolds and goblins den. Its chambers are a den, a
 * nest, a midden or (on the lowest) the chief's hall; the key's notes name who lives in them (key.ts).
 */
function warrenLevel(site: DungeonSite, rnd: Rng, k: number, anchors: [number, number][]): DLevel {
  // As big as the cisterns above, so that the ways down from them land within it.
  const sc = Math.max(1, Math.min(3, site.scale ?? 1));
  const W = Math.round(64 * sc), H = Math.round(48 * sc);
  const L = newLevel(k === 2 ? 'The warrens' : `The warrens, level ${k - 1}`, W, H);
  L.natural = 'warren';
  const start: [number, number] = anchors[0] ?? [Math.floor(W / 2), Math.floor(H / 2)];
  const n = Math.round((7 + Math.floor(rnd() * 3)) * Math.min(2, sc));
  const centres: [number, number][] = [start];
  for (let t = 0; t < n * 12 && centres.length < n + 1; t++) {
    const c: [number, number] = [4 + Math.floor(rnd() * (W - 8)), 4 + Math.floor(rnd() * (H - 8))];
    if (centres.every(([x, y]) => DMath.hypot2(x - c[0], y - c[1]) > 9)) centres.push(c);
  }
  // Each chamber joins the nearest already joined, and now and then one more, so the warren loops.
  const joined = [centres[0]];
  for (const c of centres.slice(1)) {
    const near = joined.reduce((a, b) => (DMath.hypot2(b[0] - c[0], b[1] - c[1]) < DMath.hypot2(a[0] - c[0], a[1] - c[1]) ? b : a));
    for (const [x, y] of wanderPath(near, c, rnd)) carveCircle(L, x + 0.5, y + 0.5, 0.9);
    if (joined.length > 2 && rnd() < 0.3) for (const [x, y] of wanderPath(joined[Math.floor(rnd() * joined.length)], c, rnd)) set(L, x, y, at(L, x, y) || FLOOR);
    joined.push(c);
  }
  centres.forEach(([x, y], q) => {
    const r = q === 0 ? 2.6 : 2.2 + rnd() * 2;
    carveCircle(L, x + 0.5, y + 0.5, r);
    carveCircle(L, x + 0.5 + (rnd() - 0.5) * 3, y + 0.5 + (rnd() - 0.5) * 3, r * 0.75);
    const box = { x: Math.max(0, Math.floor(x - r)), y: Math.max(0, Math.floor(y - r)), w: Math.ceil(2 * r), h: Math.ceil(2 * r) };
    // The farthest chamber of the lowest level is the chief's.
    // The warrens' lowest level (the fourth of the sewer) keeps the chief's hall.
    const tag = q === 0 ? 'warren-way' : q === centres.length - 1 && k === 3 ? 'warren-chief' : pickW(rnd, [['den', 4], ['warren-nest', 2], ['warren-camp', 1.5], ['warren-midden', 1.5], ['warren-pool', 0.8]] as [string, number][]);
    if (tag === 'warren-pool') carveCircle(L, x + 0.5, y + 0.5, Math.max(1, r - 1.2), WATER);
    else if (tag === 'warren-camp' || tag === 'warren-chief') {
      // A camp (D1): a fire, and hides stretched over poles about it; the chief's hall has a seat of crates.
      L.props.push({ kind: 'fire', x: x + 0.5, y: y + 0.5 });
      for (let p = 0; p < (tag === 'warren-chief' ? 1 : 2 + Math.floor(rnd() * 2)); p++) {
        const a = rnd() * Math.PI * 2, d = Math.max(1.4, r * 0.6);
        L.props.push({ kind: 'tent', x: x + 0.5 + DMath.cos(a) * d, y: y + 0.5 + DMath.sin(a) * d });
      }
      if (tag === 'warren-chief') L.props.push({ kind: 'throne', x: x + 0.5 + r * 0.5, y: y + 0.5 }, { kind: 'chest', x: x + 0.5 + r * 0.5, y: y + 1.5 });
    } else for (let p = 0; p < 3; p++) L.props.push({ kind: 'rubble', x: box.x + rnd() * box.w, y: box.y + rnd() * box.h });
    const room = roomOf(box, 1, [tag]);
    room.lx = x + 0.5;
    room.ly = y + 0.5;
    L.rooms.push(room);
  });
  for (const [x, y] of anchors) for (let j = y - 1; j <= y + 1; j++) for (let i = x - 1; i <= x + 1; i++) if (at(L, i, j) !== FLOOR) set(L, i, j, FLOOR);
  return L;
}

/**
 * The deeps under a great city's warrens (D1, 9 December 2026; docs/design/dungeons.md): natural
 * caverns larger than the warrens', wide and joined by winding passages, lit here and there by
 * glowing fungus and crystal, with pools; what lives here is what lives in the caves, and harder. On
 * the last level, the cavern farthest from the way down opens on a way into the Underworld. The same
 * caves lie under a great ruin's cellars (D2). `first` is the level the deeps begin at.
 */
function caveDeepsLevel(site: DungeonSite, rnd: Rng, k: number, first: number, anchors: [number, number][], last: boolean): DLevel {
  // As big as the warrens above (the ways down from them land within it).
  const sc = Math.max(1, Math.min(3, site.scale ?? 1));
  const W = Math.round(64 * sc), H = Math.round(48 * sc);
  const L = newLevel(k === first ? 'The deeps' : `The deeps, level ${k - first + 1}`, W, H);
  L.natural = 'deeps';
  const start: [number, number] = anchors[0] ?? [Math.floor(W / 2), Math.floor(H / 2)];
  const n = Math.round((5 + Math.floor(rnd() * 3)) * Math.min(2, sc));
  const centres: [number, number][] = [start];
  for (let t = 0; t < n * 20 && centres.length < n + 1; t++) {
    const c: [number, number] = [6 + Math.floor(rnd() * (W - 12)), 6 + Math.floor(rnd() * (H - 12))];
    if (centres.every(([x, y]) => DMath.hypot2(x - c[0], y - c[1]) > 13)) centres.push(c);
  }
  const joined = [centres[0]];
  for (const c of centres.slice(1)) {
    const near = joined.reduce((a, b) => (DMath.hypot2(b[0] - c[0], b[1] - c[1]) < DMath.hypot2(a[0] - c[0], a[1] - c[1]) ? b : a));
    for (const [x, y] of wanderPath(near, c, rnd)) carveCircle(L, x + 0.5, y + 0.5, 1.4);
    if (joined.length > 2 && rnd() < 0.35) for (const [x, y] of wanderPath(joined[Math.floor(rnd() * joined.length)], c, rnd)) carveCircle(L, x + 0.5, y + 0.5, 0.9);
    joined.push(c);
  }
  // The way on down: the cavern farthest from the way in.
  const far = centres.reduce((a, b, i) => (DMath.hypot2(b[0] - start[0], b[1] - start[1]) > DMath.hypot2(centres[a][0] - start[0], centres[a][1] - start[1]) ? i : a), 0);
  centres.forEach(([x, y], q) => {
    const r = q === 0 ? 3 : 3 + rnd() * 3;
    for (let b = 0; b < 3; b++) carveCircle(L, x + 0.5 + (rnd() - 0.5) * r, y + 0.5 + (rnd() - 0.5) * r, r * (0.6 + rnd() * 0.4));
    const box = { x: Math.max(0, Math.floor(x - r)), y: Math.max(0, Math.floor(y - r)), w: Math.ceil(2 * r), h: Math.ceil(2 * r) };
    const tag = q === 0 ? (site.kind === 'ruin' ? 'cellar-deeps-mouth' : site.kind === 'endless' ? 'deeps-cavern' : 'deeps-mouth') : last && q === far ? 'deeps-way' : pickW(rnd, [['deeps-cavern', 4], ['deeps-crystal', 2], ['deeps-fungus', 2], ['deeps-pool', 1.5], ['den', 1]] as [string, number][]);
    const scatter = (kind: PropKind, count: number) => {
      for (let p = 0; p < count; p++) {
        const a = rnd() * Math.PI * 2, d = rnd() * r * 0.85;
        const px = x + 0.5 + DMath.cos(a) * d, py = y + 0.5 + DMath.sin(a) * d;
        if (at(L, Math.floor(px), Math.floor(py)) === FLOOR) L.props.push({ kind, x: px, y: py });
      }
    };
    if (tag === 'deeps-pool') carveCircle(L, x + 0.5, y + 0.5, Math.max(1.2, r - 1.5), WATER);
    else if (tag === 'deeps-crystal') scatter('crystal', 4 + Math.floor(rnd() * 4));
    else if (tag === 'deeps-fungus') scatter('glowcap', 8 + Math.floor(rnd() * 8));
    else if (tag !== 'deeps-way') {
      scatter('rubble', 2);
      // Here and there a little light in the dark.
      if (rnd() < 0.5) scatter(rnd() < 0.5 ? 'glowcap' : 'crystal', 2);
    }
    const room = roomOf(box, 1, [tag]);
    room.lx = x + 0.5;
    room.ly = y + 0.5;
    L.rooms.push(room);
  });
  for (const [x, y] of anchors) for (let j = y - 1; j <= y + 1; j++) for (let i = x - 1; i <= x + 1; i++) if (at(L, i, j) !== FLOOR) set(L, i, j, FLOOR);
  return L;
}

/**
 * A cult's hidden temple off a sewer's cisterns (D1): an antechamber reached by a passage from one
 * of the cistern rooms, ending at a secret door; beyond it the temple, its altar between pillars and
 * braziers, and two cells for the cultists, one of them kept locked. Placed where there is solid
 * ground enough beside a room; none if there is not.
 */
function cultTemple(L: DLevel, rnd: Rng): void {
  type Part = { w: number; h: number; key: string };
  const parts: Part[] = [{ w: 5, h: 5, key: 'cult-ante' }, { w: 9, h: 7, key: 'cult-temple' }, { w: 4, h: 5, key: 'cult-cell' }, { w: 4, h: 5, key: 'cult-cell' }];
  const H = 7, span = parts.reduce((a, r) => a + r.w, 0) + parts.length - 1;
  const rooms = L.rooms.filter((r) => r.n);
  for (let t = 0; t < 400 && rooms.length; t++) {
    const from = pick(rnd, rooms);
    const east = rnd() < 0.5;
    const x0 = east ? from.x + from.w + 4 : from.x - 4 - span, y0 = from.y + Math.floor(from.h / 2) - Math.floor(H / 2);
    if (x0 < 2 || y0 < 2 || x0 + span > L.W - 2 || y0 + H > L.H - 2) continue;
    let clear = true;
    for (let j = y0 - 1; j <= y0 + H && clear; j++) for (let i = x0 - 1; i <= x0 + span && clear; i++) if (at(L, i, j) !== VOID) clear = false;
    if (!clear) continue;
    const order = east ? parts : [...parts].reverse();
    const rects: Rect[] = [];
    let x = x0;
    for (const p of order) {
      rects.push({ x, y: y0 + Math.floor((H - p.h) / 2), w: p.w, h: p.h });
      x += p.w + 1;
    }
    const rectOf = (k: number) => (east ? rects[k] : rects[rects.length - 1 - k]);
    for (const r of rects) carveRect(L, r.x, r.y, r.w, r.h);
    const midY = y0 + Math.floor(H / 2);
    for (let k = 0; k + 1 < parts.length; k++) {
      const a = rectOf(k), b = rectOf(k + 1);
      const wx = east ? a.x + a.w : b.x + b.w;
      set(L, wx, midY, FLOOR);
      L.doors.push({ x: wx + (east ? 1 : 0), y: midY, vertical: true, kind: k === parts.length - 2 ? 'locked' : 'door' });
    }
    // The passage from the cistern room to the antechamber, ending at a secret door.
    const ante = rectOf(0);
    const doorX = east ? ante.x : ante.x + ante.w;
    const fx = east ? from.x + from.w : from.x - 1;
    carveCorridor(L, fx, midY, east ? doorX - 1 : doorX, midY, true);
    L.doors.push({ x: doorX, y: midY, vertical: true, kind: 'secret' });
    parts.forEach((p, k) => {
      const r = rectOf(k);
      if (p.key === 'cult-temple') {
        const cx = r.x + r.w / 2, cy = r.y + r.h / 2, far = east ? r.x + r.w - 1.5 : r.x + 1.5;
        L.props.push({ kind: 'altar', x: far, y: cy });
        for (const dy of [-2, 2]) for (const dx of [-2, 1]) L.props.push({ kind: 'pillar', x: cx + dx, y: cy + dy });
        L.props.push({ kind: 'brazier', x: far, y: cy - 2 }, { kind: 'brazier', x: far, y: cy + 2 }, { kind: 'skull', x: far + (east ? -1 : 1), y: cy });
      } else if (p.key === 'cult-cell') furnish(L, r, 'bedchamber', rnd, () => true);
      else L.props.push({ kind: 'urn', x: r.x + 1, y: r.y + 1 }, { kind: 'urn', x: r.x + r.w - 1, y: r.y + 1 });
      L.rooms.push(roomOf(r, 1, [p.key]));
    });
    return;
  }
}

/** A wandering 4-connected path of cells from a to b (one axis step at a time, with the odd sideways jog). */
function wanderPath(a: [number, number], b: [number, number], rnd: Rng): [number, number][] {
  const out: [number, number][] = [];
  let [x, y] = a;
  out.push([x, y]);
  for (let guard = 0; guard < 600 && (x !== b[0] || y !== b[1]); guard++) {
    const dx = Math.sign(b[0] - x), dy = Math.sign(b[1] - y);
    const r = rnd();
    if (r > 0.92) {
      // A jog across the line of travel.
      if (dx && !dy) y += rnd() < 0.5 ? 1 : -1;
      else if (dy && !dx) x += rnd() < 0.5 ? 1 : -1;
      else if (dx) x += dx;
    } else if (dx && (!dy || r < 0.55)) x += dx;
    else if (dy) y += dy;
    out.push([x, y]);
  }
  return out;
}

// ---- Towers ---------------------------------------------------------------------------------------

function tower(site: DungeonSite, rnd: Rng, n: number): DLevel[] {
  const r = site.tags.includes('large') ? 7 : site.tags.includes('small') ? 4.5 : 5.5;
  const S = Math.ceil(2 * r) + 6;
  const c = S / 2;
  const floors = Math.max(2, n);
  const cellar = rnd() < 0.5;
  const names: string[] = [...(cellar ? ['Cellar'] : []), 'Ground floor', ...Array.from({ length: floors - 1 }, (_, k) => (k === floors - 2 ? 'Top floor' : `Floor ${k + 2}`)), 'Roof'];
  // The spiral stair keeps its place through every floor.
  const sa = rnd() * Math.PI * 2;
  const sx = Math.floor(c + DMath.cos(sa) * (r - 1.6)), sy = Math.floor(c + DMath.sin(sa) * (r - 1.6));
  const uses = ['guard', 'store', 'hall', 'library', 'study', 'bedchamber', 'laboratory', 'armoury', 'chapel'];
  const out: DLevel[] = [];
  names.forEach((name, k) => {
    const roof = name === 'Roof';
    const L = newLevel(name, S, S, roof);
    L.round = { cx: c, cy: c, r };
    carveCircle(L, c, c, r);
    if (!roof) {
      // One or two partitions along grid lines, avoiding the stair; a door in each.
      const parts = r >= 5.5 && rnd() < 0.75 ? (rnd() < 0.5 ? 2 : 1) : rnd() < 0.5 ? 1 : 0;
      const vertical = rnd() < 0.5;
      const lines: number[] = [];
      for (let p = 0; p < parts; p++) {
        let g = Math.round(c + (p === 0 ? (parts === 2 ? -1 : 1) : 1) * (parts === 2 ? r * 0.35 : rnd() < 0.5 ? r * 0.25 : -r * 0.25));
        // Clear of the stair (centred on its cell) by a cell and a half.
        const sc = (vertical ? sx : sy) + 0.5;
        if (Math.abs(g - sc) < 1.6) g = Math.round(sc + Math.sign(g - sc || 1) * 2.5);
        if (!lines.includes(g)) lines.push(g);
      }
      for (const g of lines) {
        // The chord across the circle at this grid line.
        const d = Math.abs(g - c), half = Math.sqrt(Math.max(0, r * r - d * d));
        if (vertical) L.walls.push([g, c - half, g, c + half]);
        else L.walls.push([c - half, g, c + half, g]);
        let along = Math.floor(c - half + 1 + rnd() * Math.max(1, 2 * half - 3));
        for (let t = 0; t < 8 && DMath.hypot2((vertical ? g : along + 0.5) - sx - 0.5, (vertical ? along + 0.5 : g) - sy - 0.5) < 2.2; t++) {
          along = Math.floor(c - half + 1 + rnd() * Math.max(1, 2 * half - 3));
        }
        L.doors.push(vertical ? { x: g, y: along, vertical: true, kind: rnd() < 0.2 ? 'locked' : 'door' } : { x: along, y: g, vertical: false, kind: rnd() < 0.2 ? 'locked' : 'door' });
      }
      // Rooms: the spaces between partitions.
      const cuts = [Math.floor(c - r), ...lines.sort((a, b) => a - b), Math.ceil(c + r)];
      for (let q = 0; q + 1 < cuts.length; q++) {
        const a = cuts[q], b = cuts[q + 1];
        const rect: Rect = vertical ? { x: a, y: Math.floor(c - r), w: b - a, h: Math.ceil(2 * r) } : { x: Math.floor(c - r), y: a, w: Math.ceil(2 * r), h: b - a };
        const use = name === 'Cellar' ? pick(rnd, ['store', 'cistern', 'dungeon']) : name === 'Ground floor' ? pick(rnd, ['guard', 'store', 'hall']) : pick(rnd, uses);
        const room = roomOf(rect, 1, [use]);
        room.lx = vertical ? (a + b) / 2 : c;
        room.ly = vertical ? c : (a + b) / 2;
        L.rooms.push(room);
        furnish(L, rect, use, rnd, (x, y) => DMath.hypot2(x - c, y - c) < r - 0.9 && DMath.hypot2(x - sx - 0.5, y - sy - 0.5) > 1.3);
      }
      if (name === 'Ground floor') {
        // The door: through the wall on the side away from the stair.
        const a = sa + Math.PI;
        L.entrances.push({ x: c + DMath.cos(a) * r, y: c + DMath.sin(a) * r, dir: a + Math.PI });
      }
    } else {
      const room = roomOf({ x: Math.floor(c - r), y: Math.floor(c - r), w: Math.ceil(2 * r), h: Math.ceil(2 * r) }, 1, ['roof']);
      room.lx = c;
      room.ly = c;
      L.rooms.push(room);
      L.props.push({ kind: 'brazier', x: c, y: c });
    }
    if (k > 0) L.links.push({ x: sx, y: sy, dir: 'up', to: k - 1, style: 'spiral' });
    if (k + 1 < names.length) L.links.push({ x: sx, y: sy, dir: 'down', to: k + 1, style: 'spiral' });
    out.push(L);
  });
  // The ground floor comes first in the tabs (the cellar after it) for reading order: keep build order but
  // point "up"/"down" right: levels are listed top-down by index, so flip indices for the tower.
  for (const L of out) for (const l of L.links) l.dir = l.to < out.indexOf(L) ? 'down' : 'up';
  return out;
}

function furnish(L: DLevel, r: Rect, use: string, rnd: Rng, ok: (x: number, y: number) => boolean): void {
  const put = (kind: Parameters<typeof L.props.push>[0]['kind'], x: number, y: number, extra: object = {}) => {
    if (ok(x, y)) L.props.push({ kind, x, y, ...extra });
  };
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  switch (use) {
    case 'library': for (let x = r.x + 1; x < r.x + r.w - 1; x += 1) put('bookcase', x + 0.5, r.y + 1, { w: 1, h: 0.5 }); put('table', cx, cy, { w: 1.5, h: 0.9 }); break;
    case 'bedchamber': put('bed', cx - 1, cy, { w: 1, h: 2 }); put('chest', cx + 1, cy + 1); break;
    case 'laboratory': put('table', cx, cy, { w: 2, h: 0.9 }); put('brazier', cx + 1.5, cy - 1); put('barrel', cx - 1.5, cy + 1); break;
    case 'armoury': put('crate', cx - 1, cy); put('crate', cx + 1, cy); put('barrel', cx, cy + 1.2); break;
    case 'chapel': put('altar', cx, cy - 1, { w: 1.6, h: 0.8 }); put('brazier', cx - 1.2, cy - 1); put('brazier', cx + 1.2, cy - 1); break;
    case 'guard': put('table', cx, cy, { w: 1.5, h: 0.9 }); put('barrel', cx + 1.5, cy + 1); break;
    case 'store': case 'cistern': for (let q = 0; q < 5; q++) put(rnd() < 0.5 ? 'barrel' : 'crate', r.x + 1 + rnd() * (r.w - 2), r.y + 1 + rnd() * (r.h - 2)); break;
    case 'dungeon': put('bones', cx, cy); put('skull', cx + 0.6, cy - 0.4); break;
    case 'hall': put('table', cx, cy, { w: 2.5, h: 1 }); put('throne', cx, cy - 1.5); break;
    default: put('table', cx, cy, { w: 1.5, h: 0.9 }); put('chest', cx + 1, cy + 1);
  }
}

// ---- Delves ----------------------------------------------------------------------------------

/**
 * The rooms of each level of a delve (a dwarven city under the mountain), by what the level is:
 * the gate halls behind the great gate, the halls where the people live and trade, the forges,
 * or all three in one for a small delve's middle level. [tag, count, size range, furnishing].
 */
type DelveRoom = [tag: string, count: number, size: [number, number], use: string];
const DELVE_LEVELS: Record<string, { name: string; rooms: DelveRoom[] }> = {
  gate: {
    name: 'Gate halls',
    rooms: [['delve-throne', 1, [8, 10], 'throne'], ['guard', 2, [4, 5], 'guard'], ['delve-barracks', 2, [5, 7], 'barracks'], ['store', 2, [4, 6], 'store'],
      ['delve-brewery', 1, [5, 6], 'brewery'], ['delve-stable', 1, [5, 7], 'stable']],
  },
  halls: {
    name: 'The halls',
    rooms: [['delve-market', 1, [9, 11], 'market'], ['delve-temple', 1, [6, 8], 'temple'], ['delve-tavern', 1, [5, 7], 'tavern'], ['delve-hospital', 1, [6, 8], 'hospital'], ['delve-home', 9, [3, 5], 'home'],
      ['delve-moot', 1, [6, 8], 'hall'], ['delve-home', 5, [3, 5], 'home'], ['store', 1, [4, 5], 'store']],
  },
  forges: {
    name: 'The forges',
    rooms: [['delve-forge', 4, [5, 7], 'forge'], ['delve-smelter', 2, [5, 7], 'smelter'], ['armoury', 1, [4, 6], 'armoury'], ['delve-vault', 1, [4, 5], 'vault'],
      ['store', 2, [4, 6], 'store'], ['delve-home', 6, [3, 4], 'home'], ['delve-forge', 2, [4, 6], 'forge']],
  },
  clan: {
    name: 'Clan halls',
    rooms: [['delve-clanhall', 1, [7, 9], 'hall'], ['delve-home', 16, [3, 5], 'home'], ['delve-tavern', 1, [5, 6], 'tavern'], ['delve-shrine', 1, [4, 5], 'temple'],
      ['store', 2, [4, 5], 'store'], ['delve-brewery', 1, [4, 6], 'brewery'], ['delve-home', 4, [3, 4], 'home']],
  },
  market: {
    name: 'Market vaults',
    rooms: [['delve-market', 2, [8, 10], 'market'], ['delve-tavern', 2, [5, 6], 'tavern'], ['store', 4, [4, 6], 'store'], ['delve-vault', 1, [4, 5], 'vault'],
      ['delve-home', 8, [3, 4], 'home']],
  },
  temple: {
    name: 'Halls of the ancestors',
    rooms: [['delve-temple', 1, [9, 11], 'temple'], ['delve-tomb', 6, [4, 6], 'tomb'], ['delve-shrine', 2, [4, 5], 'temple'], ['delve-home', 6, [3, 4], 'home']],
  },
  mixed: {
    name: 'The halls and forges',
    rooms: [['delve-market', 1, [8, 10], 'market'], ['delve-temple', 1, [5, 7], 'temple'], ['delve-forge', 2, [5, 6], 'forge'], ['delve-smelter', 1, [5, 6], 'smelter'],
      ['delve-vault', 1, [4, 5], 'vault'], ['delve-hospital', 1, [5, 7], 'hospital'], ['delve-farm', 2, [6, 8], 'farm'], ['delve-cistern', 1, [5, 7], 'cistern'],
      ['delve-home', 6, [3, 5], 'home'], ['delve-tavern', 1, [5, 6], 'tavern']],
  },
  farms: {
    name: 'The mushroom farms',
    rooms: [['delve-farm', 7, [7, 10], 'farm'], ['store', 2, [4, 6], 'store'], ['delve-brewery', 1, [5, 6], 'brewery'], ['delve-home', 6, [3, 4], 'home']],
  },
  waters: {
    name: 'The cisterns',
    rooms: [['delve-cistern', 3, [7, 10], 'cistern'], ['delve-pump', 2, [5, 6], 'pump'], ['delve-farm', 2, [6, 8], 'farm'], ['delve-home', 5, [3, 4], 'home']],
  },
  works: {
    name: 'The workshops',
    rooms: [['delve-workshop', 9, [4, 6], 'workshop'], ['store', 2, [4, 6], 'store'], ['delve-tavern', 1, [5, 6], 'tavern'], ['delve-hospital', 1, [5, 7], 'hospital'], ['delve-home', 8, [3, 4], 'home']],
  },
  magma: {
    name: 'The magma forge',
    rooms: [['delve-magma', 1, [13, 16], 'magma'], ['delve-forge', 3, [5, 7], 'forge'], ['delve-smelter', 2, [5, 7], 'smelter'], ['armoury', 1, [4, 6], 'armoury'],
      ['store', 2, [4, 6], 'store'], ['delve-home', 4, [3, 4], 'home']],
  },
};

/**
 * A delve under the mountain: an overview of the whole delve (not to scale), then the gate halls
 * behind the great gate, then one map for each of its districts (delveDistricts in core.ts: one
 * for every 2,800 people or so), and the deeps (the mines) below the first forge district. The
 * overview's blocks, and a passage at the west end of each map, lead between them.
 */
function delve(site: DungeonSite, rnd: Rng): DLevel[] {
  const pop = Number(site.tags.find((t) => t.startsWith('pop:'))?.slice(4) ?? 3000);
  const districts = delveDistricts(site.seed, pop);
  const overview = delveOverview(site, rnd, districts);
  const levels: DLevel[] = [overview.L];
  const gate = delveLevel(site, rnd, 'gate', 'Gate halls', true);
  levels.push(gate);
  const SPEC: Record<string, string> = { halls: districts.length === 1 ? 'mixed' : 'halls', clan: 'clan', market: 'market', forge: 'forges', temple: 'temple', farms: 'farms', waters: 'waters', works: 'works', magma: 'magma' };
  for (const dd of districts) levels.push(delveLevel(site, rnd, SPEC[dd.kind], cap(dd.name), false));
  // Passages between the overview and each map: the overview's blocks, and each map's west end.
  overview.blocks.forEach((b, k) => {
    overview.L.links.push({ x: b[0], y: b[1], dir: 'down', to: k + 1, style: 'passage' });
    const L = levels[k + 1];
    const cy = Math.floor(L.H / 2);
    L.links.push({ x: k === 0 ? L.W - 4 : 1, y: cy, dir: 'up', to: 0, style: 'passage' });
  });
  // The deeps under the first forge district (or the only district).
  const fk = districts.findIndex((dd) => dd.kind === 'forge');
  const above = levels[2 + (fk >= 0 ? fk : 0)];
  const r = above.rooms.filter((q) => q.n && q.w >= 3 && q.h >= 3 && q.x >= 3 && q.y >= 3).sort((a, b) => b.lx - a.lx)[0];
  if (r) {
    const p: [number, number] = [Math.floor(r.lx), Math.floor(r.ly)];
    above.props = above.props.filter((q) => DMath.hypot2(q.x - (p[0] + 0.5), q.y - (p[1] + 0.5)) > 1.2);
    const deeps = deepsLevel(site, rnd, levels.length, [p]);
    deeps.links.push({ x: p[0], y: p[1], dir: 'up', to: levels.indexOf(above), style: 'stairs' });
    above.links.push({ x: p[0], y: p[1], dir: 'down', to: levels.length, style: 'stairs' });
    r.tags.push('down:stairs');
    levels.push(deeps);
  }
  return levels;
}
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * The overview of a delve, not to scale: the great gate and its hall at the west, the great
 * avenue east past the king's hall, and the districts in two rows either side of the avenue, each
 * a block that leads to its own map. Returns the level and the link spot of each block (the gate
 * halls first, then the districts in order).
 */
function delveOverview(site: DungeonSite, rnd: Rng, districts: DelveDistrict[]): { L: DLevel; blocks: [number, number][] } {
  const cols = Math.ceil(districts.length / 2);
  const W = Math.max(46, 30 + cols * 13), H = 44;
  const L = newLevel('The delve (overview, not to scale)', W, H);
  const cy = Math.floor(H / 2);
  carveCorridor(L, 0, cy, W - 3, cy, true, 3);
  L.entrances.push({ x: 0, y: cy, dir: 0 });
  const blocks: [number, number][] = [];
  const rooms: { r: Rect; tag: string; name: string; text: string }[] = [];
  // The gate hall, then the king's hall on the avenue.
  const gate: Rect = { x: 4, y: cy - 4, w: 9, h: 9 };
  carveRect(L, gate.x, gate.y, gate.w, gate.h);
  rooms.push({ r: gate, tag: 'delve-district', name: 'Gate halls', text: 'Behind the great gate: the gate hall, the king\'s hall, the wardens\' barracks, guard rooms, storerooms, a brewery and the pony stables.' });
  blocks.push([gate.x + 4, gate.y + 2]);
  for (let x = gate.x + 1; x < gate.x + gate.w - 1; x += 3) L.props.push({ kind: 'pillar', x: x + 0.5, y: gate.y + gate.h - 1.5 });
  // The districts: alternately above and below the avenue, joined to it by a short way.
  const WHAT: Record<string, string> = {
    halls: 'The heart of the delve: the market hall, the hall of the ancestors, the moot hall, an alehouse, the house of healing and many homes.',
    clan: 'The homes of one of the great clans round their clan hall, with an alehouse, a shrine of the clan\'s ancestors, a brewery and storerooms.',
    market: 'Market halls under the mountain, alehouses, storerooms and a strongroom, and the homes of the merchant families.',
    forge: 'Forges and smelters that never go cold, an armoury, the clan vault, storerooms and the smiths\' homes; the way down to the deeps.',
    temple: 'The great hall of the ancestors and the tombs of the kings, shrines and the homes of the priests.',
    farms: 'Caverns of mushroom beds in long rows on the dark soil, tended by the farmers; storerooms, a brewery and the farmers\' homes.',
    waters: 'Great cisterns cut in the rock, filled from the seeps above, and the pump stations that lift their water to the halls.',
    works: 'The workshops of the crafts: masons, carpenters, weavers, potters, jewellers and glassmakers, with their storerooms, an alehouse and a house of healing.',
    magma: 'A forge built over a river of magma brought up from the deep, its heat worked by the greatest smiths of the delve, with smelters, an armoury and storerooms.',
  };
  districts.forEach((dd, k) => {
    const col = Math.floor(k / 2), up = k % 2 === 0;
    const w = 10, h = 8;
    const x = 18 + col * 13, y = up ? cy - 6 - h - Math.floor(rnd() * 4) : cy + 7 + Math.floor(rnd() * 4);
    const r: Rect = { x, y, w, h };
    carveRect(L, r.x, r.y, r.w, r.h);
    carveCorridor(L, x + 5, up ? y + h : y - 1, x + 5, cy, false, 2);
    // Only the first forge district has the way down to the deeps.
    const deeps = k === Math.max(0, districts.findIndex((q) => q.kind === 'forge'));
    const text = WHAT[dd.kind].replace('; the way down to the deeps.', '.') + (deeps ? ' The way down to the deeps opens here.' : '');
    rooms.push({ r, tag: 'delve-district', name: cap(dd.name), text });
    blocks.push([x + 5, y + 3]);
    L.props.push({ kind: 'statue', x: x + 1, y: y + 1 }, { kind: 'statue', x: x + w - 1, y: y + 1 });
  });
  for (let x = 16; x < W - 4; x += 5) for (const y of [cy - 1.3, cy + 2.3]) L.props.push({ kind: 'statue', x: x + 0.5, y });
  doorsForRooms(L, rooms.map((q) => q.r), rnd, () => 'arch');
  for (const q of rooms) {
    const room = roomOf(q.r, 1, [q.tag]);
    OVERVIEW_TEXT.set(room, [q.name, q.text]);
    L.rooms.push(room);
  }
  return { L, blocks };
}
/** The names and summaries of the overview's blocks, set over the written key (see build). */
const OVERVIEW_TEXT = new WeakMap<DRoom, [string, string]>();

/**
 * A level of a delve: a pillared great hall at its heart, a broad avenue across the level lined
 * with statues of the ancestors, cross avenues, and the level's rooms opening off them. The gate
 * halls are entered from the great gate at the west edge; the others by a passage from the overview.
 */
function delveLevel(site: DungeonSite, rnd: Rng, which: string, name: string, gateLevel: boolean): DLevel {
  const large = site.tags.includes('large');
  const W = large ? 76 : 64, H = large ? 56 : 48;
  const k = gateLevel ? 0 : 1;
  const anchors: [number, number][] = [];
  const spec = DELVE_LEVELS[which];
  const L = newLevel(name, W, H);
  const cy = Math.floor(H / 2), cx = Math.floor(W / 2);
  // The great hall.
  const hw = large ? 16 : 12, hh = large ? 10 : 8;
  const hall: Rect = { x: cx - hw / 2, y: cy - hh / 2, w: hw, h: hh };
  carveRect(L, hall.x, hall.y, hall.w, hall.h);
  for (let x = hall.x + 2; x < hall.x + hall.w - 1; x += 3) for (const y of [hall.y + 1.5, hall.y + hall.h - 1.5]) L.props.push({ kind: 'pillar', x: x + 0.5, y });
  // The avenues: the main one across the level (the gate's on the first), and two cross avenues.
  const ax0 = k === 0 ? 0 : 1;
  carveCorridor(L, ax0, cy, W - 4, cy, true, 3);
  const crossX = [Math.floor(W * 0.24), Math.floor(W * 0.76)];
  for (const x of crossX) carveCorridor(L, x, 3, x, H - 4, false, 2);
  // Ancestors' statues along the main avenue.
  for (let x = 6; x < W - 6; x += 6) {
    if (x > hall.x - 2 && x < hall.x + hall.w + 2) continue;
    for (const y of [cy - 1.2, cy + 2.2]) L.props.push({ kind: 'statue', x: x + 0.5, y });
  }
  if (k === 0) L.entrances.push({ x: 0, y: cy, dir: 0 });
  // The ways down from above open on the avenues.
  for (const [x, y] of anchors) {
    carveRect(L, Math.max(1, x - 1), Math.max(1, y - 1), 3, 3);
    const nx = crossX.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));
    carveCorridor(L, x, y, Math.abs(nx - x) < Math.abs(cy - y) ? nx : x, Math.abs(nx - x) < Math.abs(cy - y) ? y : cy, Math.abs(nx - x) < Math.abs(cy - y), 2);
  }
  // Rooms off the avenues: each kept one cell clear of the open floor, with a doorway through.
  const rooms: { r: Rect; tag: string; use: string }[] = [{ r: hall, tag: k === 0 ? 'delve-gatehall' : 'delve-hall', use: 'pillars' }];
  const clear = (r: Rect) => {
    for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) if (at(L, x, y) !== VOID) return false;
    return r.x >= 2 && r.y >= 2 && r.x + r.w <= W - 2 && r.y + r.h <= H - 2;
  };
  /** A doorway cell between the room and open floor two cells out, if there is one. */
  const doorway = (r: Rect): [number, number] | null => {
    const c: [number, number][] = [];
    for (let x = r.x + 1; x < r.x + r.w - 1; x++) {
      if (open(at(L, x, r.y - 2))) c.push([x, r.y - 1]);
      if (open(at(L, x, r.y + r.h + 1))) c.push([x, r.y + r.h]);
    }
    for (let y = r.y + 1; y < r.y + r.h - 1; y++) {
      if (open(at(L, r.x - 2, y))) c.push([r.x - 1, y]);
      if (open(at(L, r.x + r.w + 1, y))) c.push([r.x + r.w, y]);
    }
    return c.length ? c[Math.floor(rnd() * c.length)] : null;
  };
  for (const [tag, count, size, use] of spec.rooms) {
    for (let q = 0; q < count; q++) {
      for (let t = 0; t < 400; t++) {
        const w = size[0] + Math.floor(rnd() * (size[1] - size[0] + 1)), h = size[0] + Math.floor(rnd() * (size[1] - size[0] + 1));
        const r: Rect = { x: 2 + Math.floor(rnd() * (W - w - 4)), y: 2 + Math.floor(rnd() * (H - h - 4)), w, h };
        if (!clear(r)) continue;
        const d = doorway(r);
        if (!d) continue;
        carveRect(L, r.x, r.y, r.w, r.h);
        set(L, d[0], d[1], FLOOR);
        rooms.push({ r, tag, use });
        break;
      }
    }
  }
  doorsForRooms(L, rooms.map((x) => x.r), rnd, doorPick(rnd, [['door', 5], ['arch', 3]]));
  // The vault is locked; its door is iron.
  for (const x of rooms) {
    if (x.use !== 'vault') continue;
    for (const d of L.doors) if (d.x >= x.r.x - 1 && d.x <= x.r.x + x.r.w + 1 && d.y >= x.r.y - 1 && d.y <= x.r.y + x.r.h + 1) d.kind = 'locked';
  }
  for (const { r, tag, use } of rooms) {
    const c = centre(r);
    const put = (kind: Parameters<typeof L.props.push>[0]['kind'], x: number, y: number, extra: object = {}) => L.props.push({ kind, x, y, ...extra });
    switch (use) {
      case 'throne': put('throne', r.x + r.w / 2, r.y + 1.2); put('table', r.x + r.w / 2, r.y + r.h / 2 + 0.5, { w: Math.max(2, r.w - 4), h: 1 }); for (let y = r.y + 1.5; y < r.y + r.h - 1; y += 3) {
          put('pillar', r.x + 1, y);
          put('pillar', r.x + r.w - 1, y);
        }
        break;
      case 'barracks': for (let x = r.x + 0.7; x < r.x + r.w - 0.5; x += 1.2) put('bed', x, r.y + 1.1, { w: 0.9, h: 1.8 }); put('chest', c[0], r.y + r.h - 0.8); break;
      case 'brewery': for (let q = 0; q < 6; q++) put('barrel', r.x + 0.8 + (q % 3) * 1.3, r.y + 0.8 + Math.floor(q / 3) * 1.3); put('brazier', r.x + r.w - 1, r.y + r.h - 1); break;
      case 'stable': for (let x = r.x + 0.5; x < r.x + r.w - 0.5; x += 1.5) put('crate', x + 0.5, r.y + 0.6); put('cart', c[0], r.y + r.h - 1.2, { a: 0 }); break;
      case 'market': for (let y = r.y + 1.5; y < r.y + r.h - 1; y += 2.5) for (let x = r.x + 1.5; x < r.x + r.w - 1; x += 2.5) put(rnd() < 0.5 ? 'table' : rnd() < 0.5 ? 'crate' : 'barrel', x, y, { w: 1.4, h: 0.8 }); break;
      case 'temple': put('altar', c[0], r.y + 1, { w: 1.8, h: 0.8 }); put('brazier', c[0] - 1.6, r.y + 1); put('brazier', c[0] + 1.6, r.y + 1); for (let y = r.y + 2.5; y < r.y + r.h - 0.5; y += 2) {
          put('statue', r.x + 0.7, y);
          put('statue', r.x + r.w - 0.7, y);
        }
        break;
      case 'tavern': put('table', c[0] - 1, c[1], { w: 1.6, h: 0.9 }); put('table', c[0] + 1.4, c[1] + 1, { w: 1.6, h: 0.9 }); put('barrel', r.x + 0.7, r.y + 0.7); put('barrel', r.x + 1.6, r.y + 0.7); break;
      case 'home': put('bed', r.x + 0.8, r.y + 1.2, { w: 1, h: 1.9 }); put('table', c[0] + 0.5, c[1] + 0.3, { w: 1.2, h: 0.8 }); put('chest', r.x + r.w - 0.7, r.y + r.h - 0.7); break;
      case 'forge': put('brazier', r.x + 1, r.y + 1); put('brazier', r.x + r.w - 1, r.y + 1); put('table', c[0], c[1], { w: 1.4, h: 0.8 }); put('barrel', r.x + 0.8, r.y + r.h - 0.8); put('crate', r.x + r.w - 0.8, r.y + r.h - 0.8); break;
      case 'smelter': put('brazier', c[0], c[1]); put('ore', r.x + 1, r.y + r.h - 1); put('ore', r.x + 2, r.y + r.h - 1); put('cart', r.x + r.w - 1.5, r.y + 1.2, { a: 0 }); break;
      case 'tomb': put('sarcophagus', c[0], c[1], { a: r.w > r.h ? 0 : Math.PI / 2, w: 1.8, h: 0.9 }); put('urn', r.x + 0.7, r.y + 0.7); put('urn', r.x + r.w - 0.7, r.y + 0.7); break;
      case 'vault': for (let q = 0; q < 5; q++) put('chest', r.x + 0.8 + rnd() * (r.w - 1.6), r.y + 0.8 + rnd() * (r.h - 1.6)); break;
      case 'pillars': if (k === 0) put('statue', c[0], c[1]); else put('well', c[0], c[1]); break;
      // A fortress at work (U4): the house of healing's cots, the workshops' benches, the pump's
      // wheel; the farms' beds, the cisterns' water and the magma are laid with the tiles (local/under.ts).
      case 'hospital': for (let x = r.x + 0.7; x < r.x + r.w - 0.5; x += 1.5) put('bed', x, r.y + 1.1, { w: 0.9, h: 1.8 }); put('table', c[0], r.y + r.h - 1.2, { w: 1.4, h: 0.8 }); put('chest', r.x + r.w - 0.7, r.y + r.h - 0.7); break;
      case 'workshop': put('table', c[0], c[1], { w: 1.6, h: 0.9 }); put('crate', r.x + 0.8, r.y + r.h - 0.8); put('barrel', r.x + r.w - 0.8, r.y + 0.8); put('brazier', r.x + 0.8, r.y + 0.8); break;
      case 'pump': put('cart', c[0], c[1], { a: 0 }); put('barrel', r.x + 0.8, r.y + 0.8); put('barrel', r.x + r.w - 0.8, r.y + 0.8); break;
      case 'farm': case 'cistern': case 'magma': break;
      default: furnish(L, r, use, rnd, () => true);
    }
    L.rooms.push(roomOf(r, 1, [tag]));
  }
  return L;
}

/** The deepest level of a delve: the mines, worked stopes and, somewhere, a door the dwarves sealed. */
function deepsLevel(site: DungeonSite, rnd: Rng, k: number, anchors: [number, number][]): DLevel {
  const large = site.tags.includes('large');
  const L = mineLevel(site, rnd, k, anchors, large ? [84, 62] : [68, 50]);
  L.name = 'The deeps';
  // One worked chamber was walled up: something was found down here.
  const r = shuffle(L.rooms.filter((x) => x.n && x.w >= 3 && x.h >= 3), rnd)[0];
  if (r) {
    r.tags.unshift('delve-sealed');
    for (const d of L.doors) if (d.x >= r.x - 1 && d.x <= r.x + r.w + 1 && d.y >= r.y - 1 && d.y <= r.y + r.h + 1) d.kind = 'locked';
  }
  return L;
}

// ---- Ruins ---------------------------------------------------------------------------------------

function ruinLevel(site: DungeonSite, rnd: Rng): DLevel {
  const W = 40, H = 30;
  const L = newLevel('The ruins', W, H, true);
  L.t.fill(GROUND);
  // A building of a main hall and one or two wings, cut into rooms.
  const fw = 14 + Math.floor(rnd() * 8), fh = 10 + Math.floor(rnd() * 5);
  const fx = Math.floor((W - fw) / 2), fy = Math.floor((H - fh) / 2);
  const parts: Rect[] = [{ x: fx, y: fy, w: fw, h: fh }];
  if (rnd() < 0.7) parts.push({ x: fx + fw - 1, y: fy + 2 + Math.floor(rnd() * 3), w: 5 + Math.floor(rnd() * 4), h: 5 + Math.floor(rnd() * 3) });
  if (rnd() < 0.5) parts.push({ x: fx - 5, y: fy + fh - 7, w: 6, h: 6 });
  const rooms: Rect[] = [];
  const split = (r: Rect) => {
    if ((r.w < 8 && r.h < 8) || rooms.length > 8) {
      rooms.push(r);
      return;
    }
    if (r.w >= r.h) {
      const s = 3 + Math.floor(rnd() * (r.w - 6));
      split({ x: r.x, y: r.y, w: s, h: r.h });
      split({ x: r.x + s, y: r.y, w: r.w - s, h: r.h });
    } else {
      const s = 3 + Math.floor(rnd() * (r.h - 6));
      split({ x: r.x, y: r.y, w: r.w, h: s });
      split({ x: r.x, y: r.y + s, w: r.w, h: r.h - s });
    }
  };
  for (const p of parts) {
    split(p);
    carveRect(L, p.x, p.y, p.w, p.h, FLOOR);
  }
  // Walls along every room edge, then broken: gaps for doorways and collapse, rubble where they fell.
  const segs = new Map<string, [number, number, number, number]>();
  for (const r of rooms) {
    for (const s of [[r.x, r.y, r.x + r.w, r.y], [r.x, r.y + r.h, r.x + r.w, r.y + r.h], [r.x, r.y, r.x, r.y + r.h], [r.x + r.w, r.y, r.x + r.w, r.y + r.h]] as [number, number, number, number][]) {
      // Unit pieces, so shared walls are drawn once and can break piece by piece.
      const horiz = s[1] === s[3];
      const len = horiz ? s[2] - s[0] : s[3] - s[1];
      for (let q = 0; q < len; q++) {
        const piece: [number, number, number, number] = horiz ? [s[0] + q, s[1], s[0] + q + 1, s[1]] : [s[0], s[1] + q, s[0], s[1] + q + 1];
        segs.set(piece.join(','), piece);
      }
    }
  }
  const decay = 0.25 + 0.3 * rnd();
  let run = 0;
  for (const [, s] of [...segs.entries()].sort()) {
    const broken = rnd() < (run > 0 ? 0.65 : decay * 0.35);
    run = broken ? run + 1 : 0;
    if (broken) {
      if (rnd() < 0.5) L.props.push({ kind: 'rubble', x: (s[0] + s[2]) / 2 + (rnd() - 0.5), y: (s[1] + s[3]) / 2 + (rnd() - 0.5) });
      continue;
    }
    L.walls.push(s);
  }
  // Collapsed floor and rubble inside; trees and bushes outside (and a few within).
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const inside = at(L, x, y) === FLOOR;
      if (inside && rnd() < 0.06) set(L, x, y, RUBBLE);
      if (!inside && rnd() < 0.035) L.props.push({ kind: rnd() < 0.5 ? 'tree' : 'bush', x: x + 0.5, y: y + 0.5 });
      if (inside && rnd() < 0.008) L.props.push({ kind: 'bush', x: x + 0.5, y: y + 0.5 });
    }
  }
  rooms.forEach((r) => {
    const room = roomOf(r, 1, [pickW(rnd, [['hall', 1], ['chamber', 3], ['kitchen', 1], ['chapel', 0.8], ['store', 1], ['court', 0.6]] as [string, number][])]);
    if (room.tags[0] === 'chapel') L.props.push({ kind: 'altar', x: r.x + r.w / 2, y: r.y + 0.8, w: 1.4, h: 0.7 });
    if (room.tags[0] === 'kitchen') L.props.push({ kind: 'well', x: r.x + r.w / 2, y: r.y + r.h / 2 });
    if (room.tags[0] === 'hall' && r.w >= 5) for (let x = r.x + 1; x < r.x + r.w - 1; x += 2) L.props.push({ kind: 'pillar', x: x + 0.5, y: r.y + 1.5 });
    L.rooms.push(room);
  });
  L.props = L.props.filter((p) => p.kind !== 'tree' || !L.rooms.some((r) => p.x > r.x - 0.5 && p.x < r.x + r.w + 0.5 && p.y > r.y - 0.5 && p.y < r.y + r.h + 0.5));
  L.entrances.push({ x: fx + Math.floor(fw / 2), y: fy + fh, dir: -Math.PI / 2 });
  void site;
  return L;
}

/** A plain vaulted level (cellars under ruins, cisterns under sewers). */
function vaultLevel(site: DungeonSite, rnd: Rng, k: number, anchors: [number, number][], name: string, W: number, H: number): DLevel {
  const L = newLevel(k > 1 ? `${name} ${k}` : name, W, H);
  const rects = roomsAndCorridors(L, rnd, { n: Math.round((4 + Math.floor(rnd() * 3)) * Math.sqrt((W * H) / 900)), size: [3, 7], anchors });
  doorsForRooms(L, rects, rnd, doorPick(rnd, [['door', 3], ['arch', 2], ['locked', 1], ['secret', 0.4]]));
  const cistern = site.kind === 'sewer';
  for (const r of rects) {
    const tag = cistern && rnd() < 0.5 ? 'cistern' : pick(rnd, ['store', 'cell', 'vault', 'den']);
    if (tag === 'cistern') {
      for (let y = r.y + 1; y < r.y + r.h - 1; y++) for (let x = r.x + 1; x < r.x + r.w - 1; x++) set(L, x, y, WATER);
      for (const [x, y] of anchors) for (let j = y - 1; j <= y + 1; j++) for (let i = x - 1; i <= x + 1; i++) if (at(L, i, j) === WATER) set(L, i, j, FLOOR);
    } else furnish(L, r, tag === 'cell' ? 'dungeon' : tag === 'den' ? 'guard' : 'store', rnd, () => true);
    L.rooms.push(roomOf(r, 1, [tag]));
  }
  return L;
}

/** Douglas–Peucker on a cell polyline (tolerance in cells), rounding to whole cells. */
function simplifyCells(pts: [number, number][], tol: number): [number, number][] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let best = -1, bd = tol;
    for (let k = a + 1; k < b; k++) {
      const [x, y] = pts[k], [x0, y0] = pts[a], [x1, y1] = pts[b];
      const dx = x1 - x0, dy = y1 - y0, l = DMath.hypot2(dx, dy) || 1;
      const d = Math.abs((x - x0) * dy - (y - y0) * dx) / l;
      if (d > bd) {
        bd = d;
        best = k;
      }
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  return pts.filter((_, k) => keep[k]);
}

// ---- Below a village well -------------------------------------------------------------------------

/**
 * Under a village well: the shaft drops into a pool in a natural grotto, and passages of the
 * living rock wind away to further caves; behind a hidden door, a worked chamber that someone
 * keeps secret (a smugglers' cache, a forbidden shrine, or a hoard nobody remembers).
 */
function wellLevel(site: DungeonSite, rnd: Rng): DLevel {
  const big = site.tags.includes('medium');
  const W = big ? 40 : 34, H = big ? 30 : 26;
  const L = newLevel('The well grotto', W, H);
  const wet = site.tags.includes('wet');
  // The shaft and its pool, toward one side.
  const sx = 6 + Math.floor(rnd() * 4), sy = Math.floor(H / 2) + Math.floor((rnd() - 0.5) * 6);
  carveCircle(L, sx + 0.5, sy + 0.5, 3.6);
  carveCircle(L, sx + 0.5, sy + 0.5, 2.4, WATER);
  L.props.push({ kind: 'well', x: sx + 0.5, y: sy + 0.5 });
  L.entrances.push({ x: sx, y: sy, dir: 0 });
  L.links.push({ x: sx, y: sy, dir: 'up', to: -1, style: 'shaft' });
  const rects: Rect[] = [{ x: sx - 3, y: sy - 3, w: 7, h: 7 }];
  const tags: string[] = ['wellpool'];
  // Passages: wandering chains of rounded cave, each ending in a grotto.
  const ends: [number, number][] = [];
  const nBranch = big ? 4 : 3;
  for (let b = 0; b < nBranch; b++) {
    let x = sx + 0.5, y = sy + 0.5;
    let a = (rnd() - 0.5) * 2.2 + (b % 2 ? 0.6 : -0.6) * (b > 1 ? 1.6 : 1);
    const steps = 9 + Math.floor(rnd() * 8);
    for (let q = 0; q < steps; q++) {
      a += (rnd() - 0.5) * 0.9;
      x = Math.max(3, Math.min(W - 4, x + DMath.cos(a) * 1.6));
      y = Math.max(3, Math.min(H - 4, y + DMath.sin(a) * 1.6));
      carveCircle(L, x, y, 1 + rnd() * 0.9);
    }
    const r = 2.4 + rnd() * 1.6;
    carveCircle(L, x, y, r);
    carveCircle(L, x + (rnd() - 0.5) * 2.5, y + (rnd() - 0.5) * 2.5, r * 0.7);
    const box: Rect = { x: Math.floor(x - r), y: Math.floor(y - r), w: Math.ceil(2 * r), h: Math.ceil(2 * r) };
    if (rects.every((q) => !overlaps(q, box, 0))) {
      rects.push(box);
      tags.push(wet && rnd() < 0.4 ? 'pooled' : 'grotto');
      ends.push([Math.floor(x), Math.floor(y)]);
    }
  }
  // Puddles and seeps on a wet site.
  if (wet) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (at(L, x, y) === FLOOR && rnd() < 0.06 && DMath.hypot2(x - sx, y - sy) > 4) set(L, x, y, WATER);
  // The hidden chamber: worked stone off the furthest grotto, behind a secret door.
  const far = ends.sort((p, q) => DMath.hypot2(q[0] - sx, q[1] - sy) - DMath.hypot2(p[0] - sx, p[1] - sy))[0];
  if (far) {
    const rw = 5 + Math.floor(rnd() * 2), rh = 4 + Math.floor(rnd() * 2);
    // Solid rock all round it (so the secret door is the only way in), as near the grotto as that allows.
    const solid = (r: Rect) => {
      for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) if (at(L, x, y) !== VOID) return false;
      return true;
    };
    let room: Rect | null = null, bd = Infinity;
    for (let y = 2; y + rh <= H - 2; y++) {
      for (let x = 2; x + rw <= W - 2; x++) {
        const r: Rect = { x, y, w: rw, h: rh };
        const d = DMath.hypot2(x + rw / 2 - far[0], y + rh / 2 - far[1]);
        if (d < bd && d > 4 && solid(r)) {
          bd = d;
          room = r;
        }
      }
    }
    if (room) {
    carveRect(L, room.x, room.y, room.w, room.h);
    carveCorridor(L, far[0], far[1], room.x + Math.floor(room.w / 2), room.y + Math.floor(room.h / 2), rnd() < 0.5);
    doorsForRooms(L, [room], rnd, () => 'secret');
    const secret = pickW(rnd, [['smugglers', 3], ['hidden-shrine', 2], ['hoard', 1.5]] as [string, number][]);
    const cx = room.x + room.w / 2, cy = room.y + room.h / 2;
    if (secret === 'smugglers') {
      for (let q = 0; q < 5; q++) L.props.push({ kind: rnd() < 0.5 ? 'crate' : 'barrel', x: room.x + 0.8 + rnd() * (room.w - 1.6), y: room.y + 0.8 + rnd() * (room.h - 1.6) });
      L.props.push({ kind: 'table', x: cx, y: cy, w: 1.6, h: 0.9 });
    } else if (secret === 'hidden-shrine') {
      L.props.push({ kind: 'altar', x: cx, y: room.y + 0.9, w: 2, h: 1 }, { kind: 'brazier', x: room.x + 0.8, y: room.y + 0.8 }, { kind: 'brazier', x: room.x + room.w - 0.8, y: room.y + 0.8 });
      L.props.push({ kind: 'skull', x: cx, y: cy + 1 });
    } else {
      L.props.push({ kind: 'chest', x: cx, y: cy }, { kind: 'urn', x: room.x + 0.8, y: room.y + 0.8 }, { kind: 'bones', x: cx + 1.2, y: cy + 0.8 });
    }
    rects.push(room);
    tags.push(secret);
    }
  }
  // Loose rock and old bones in the caves.
  for (let q = 0; q < 10; q++) {
    const x = 2 + Math.floor(rnd() * (W - 4)), y = 2 + Math.floor(rnd() * (H - 4));
    if (at(L, x, y) === FLOOR && DMath.hypot2(x - sx, y - sy) > 3.5) L.props.push({ kind: rnd() < 0.75 ? 'rubble' : 'bones', x: x + 0.5, y: y + 0.5 });
  }
  rects.forEach((r, i) => L.rooms.push(roomOf(r, 1, [tags[i]])));
  return L;
}

// ---- Sewers --------------------------------------------------------------------------------------

function sewerLevel(site: DungeonSite, rnd: Rng): DLevel {
  // Larger under larger towns: a great city's sewers run on for hundreds of metres.
  const k = Math.max(1, Math.min(3, site.scale ?? 1));
  const W = Math.round(64 * k), H = Math.round(48 * k);
  const L = newLevel('Main sewer', W, H);
  const toCell = (p: number[]): [number, number] => [Math.round(W / 2 + p[0] / CELL_M), Math.round(H / 2 - p[1] / CELL_M)];
  // Tunnels under the streets: a water channel with a walkway either side. Each street is
  // simplified and followed in straight runs along the grid, as sewers are built.
  const seen = new Set<string>();
  const lines = (site.streets ?? []).filter((l) => {
    const k = l.map((p) => p.join(',')).join(' ');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).map((l) => simplifyCells(l.map(toCell), 2.5));
  const channel: [number, number][] = [];
  const isCh = new Set<string>();
  const inside = (x: number, y: number) => x >= 1 && y >= 1 && x < W - 1 && y < H - 1;
  const lay = (pts: [number, number][]) => {
    const rail: number[][] = [];
    for (const [x, y] of pts) {
      if (!inside(x, y)) {
        if (rail.length > 1) L.rails.push(rail.splice(0));
        else rail.length = 0;
        continue;
      }
      rail.push([x + 0.5, y + 0.5]);
      if (isCh.has(`${x},${y}`)) continue;
      isCh.add(`${x},${y}`);
      channel.push([x, y]);
    }
    if (rail.length > 1) L.rails.push(rail);
  };
  /** Cells of a straight-run path through the vertices (the longer leg first at each bend). */
  const runs = (line: [number, number][]) => {
    const out: [number, number][] = [];
    for (let q = 1; q < line.length; q++) {
      let [x, y] = line[q - 1];
      const [x1, y1] = line[q];
      const hFirst = Math.abs(x1 - x) >= Math.abs(y1 - y);
      const stepX = () => { while (x !== x1) { out.push([x, y]); x += Math.sign(x1 - x); } };
      const stepY = () => { while (y !== y1) { out.push([x, y]); y += Math.sign(y1 - y); } };
      if (hFirst) { stepX(); stepY(); } else { stepY(); stepX(); }
      out.push([x, y]);
    }
    return out;
  };
  for (const line of lines) if (line.length > 1) lay(runs(line));
  if (!channel.length) {
    // No street plan to follow: a cross of tunnels.
    lay(runs([[2, Math.floor(H / 2)], [W - 3, Math.floor(H / 2)]]));
    lay(runs([[Math.floor(W / 2), 2], [Math.floor(W / 2), H - 3]]));
  }
  // Branches under the lanes: straight drains off the main tunnels, to the edge or the next tunnel.
  const nb = Math.round((3 + Math.floor(rnd() * 4)) * k * k);
  for (let t = 0; t < 60 * k * k && L.rails.length < lines.length + nb + 2; t++) {
    const [x, y] = pick(rnd, channel);
    const horiz = isCh.has(`${x - 1},${y}`) || isCh.has(`${x + 1},${y}`);
    const [dx, dy] = horiz ? [0, rnd() < 0.5 ? 1 : -1] : [rnd() < 0.5 ? 1 : -1, 0];
    if (isCh.has(`${x + dx * 2},${y + dy * 2}`) || channel.some(([a, b]) => Math.abs(a - x) + Math.abs(b - y) < 6 && (horiz ? a === x : b === y) && (a !== x || b !== y) && !isCh.has(`${a + dx},${b + dy}`) && false)) continue;
    const len = Math.round((8 + Math.floor(rnd() * 16)) * Math.sqrt(k));
    const pts: [number, number][] = [];
    let cx = x, cy = y, joined = false;
    for (let k = 0; k < len; k++) {
      cx += dx;
      cy += dy;
      if (!inside(cx, cy)) break;
      // Keep two cells of rock from parallel tunnels.
      if (k > 1 && (isCh.has(`${cx},${cy}`))) {
        joined = true;
        break;
      }
      if (k > 1 && (isCh.has(`${cx + dy},${cy + dx}`) || isCh.has(`${cx - dy},${cy - dx}`) || isCh.has(`${cx + 2 * dy},${cy + 2 * dx}`) || isCh.has(`${cx - 2 * dy},${cy - 2 * dx}`))) break;
      pts.push([cx, cy]);
    }
    if (pts.length < 5 && !joined) continue;
    lay([[x, y], ...pts]);
  }
  // The outfall: the main tunnel runs on toward the river or the sea and leaves the map there.
  let outEnd: [number, number] | null = null;
  if (site.outfall) {
    const o = toCell(site.outfall);
    const from = channel.reduce((a, b) => (DMath.hypot2(b[0] - o[0], b[1] - o[1]) < DMath.hypot2(a[0] - o[0], a[1] - o[1]) ? b : a));
    const ax = Math.abs(o[0] - from[0]) >= Math.abs(o[1] - from[1]);
    const d: [number, number] = ax ? [Math.sign(o[0] - from[0]) || 1, 0] : [0, Math.sign(o[1] - from[1]) || 1];
    const pts: [number, number][] = [from];
    let [cx, cy] = from;
    while (inside(cx + d[0], cy + d[1])) {
      cx += d[0];
      cy += d[1];
      pts.push([cx, cy]);
    }
    if (pts.length > 2) {
      lay(pts);
      outEnd = [cx, cy];
    }
  }
  for (const [x, y] of channel) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (at(L, x + i, y + j) === VOID) set(L, x + i, y + j, FLOOR);
  for (const [x, y] of channel) set(L, x, y, CHANNEL);
  // The grate (and the ladder up to the street) at the centre.
  const g = toCell([0, 0]);
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (at(L, g[0] + i, g[1] + j) === VOID) set(L, g[0] + i, g[1] + j, FLOOR);
  if (at(L, g[0], g[1]) === CHANNEL) {
    // Step the ladder off the channel onto the walkway.
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (at(L, g[0] + i, g[1] + j) === FLOOR) {
      g[0] += i;
      g[1] += j;
      break;
    }
  }
  L.props.push({ kind: 'grate', x: g[0] + 0.5, y: g[1] + 0.5 });
  L.entrances.push({ x: g[0], y: g[1], dir: 0 });
  L.links.push({ x: g[0], y: g[1], dir: 'up', to: -1, style: 'ladder' });
  // The other grates from the streets, each with its ladder.
  for (const p of site.grates ?? []) {
    const q = toCell(p);
    if (q[0] < 2 || q[1] < 2 || q[0] > W - 3 || q[1] > H - 3) continue;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (at(L, q[0] + i, q[1] + j) === VOID) set(L, q[0] + i, q[1] + j, FLOOR);
    if (at(L, q[0], q[1]) === CHANNEL) {
      for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (at(L, q[0] + i, q[1] + j) === FLOOR) {
        q[0] += i;
        q[1] += j;
        break;
      }
    }
    L.props.push({ kind: 'grate', x: q[0] + 0.5, y: q[1] + 0.5 });
    L.links.push({ x: q[0], y: q[1], dir: 'up', to: -1, style: 'ladder' });
  }
  // Junction chambers where tunnels cross; side rooms off the walkways.
  const rects: Rect[] = [];
  const counts = new Map<string, number>();
  for (const [x, y] of channel) counts.set(`${x},${y}`, (counts.get(`${x},${y}`) ?? 0) + 1);
  for (const [x, y] of channel) {
    let n = 0;
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (at(L, x + i, y + j) === CHANNEL) n++;
    if (n >= 3 && rects.every((r) => DMath.hypot2(r.x + 2 - x, r.y + 2 - y) > 8)) {
      const r = { x: x - 2, y: y - 2, w: 5, h: 5 };
      rects.push(r);
      for (let j = r.y; j < r.y + r.h; j++) for (let i = r.x; i < r.x + r.w; i++) if (at(L, i, j) === VOID) set(L, i, j, FLOOR);
      L.rooms.push(roomOf(r, 1, ['junction']));
    }
  }
  const side = Math.round((3 + Math.floor(rnd() * 4)) * k * k);
  const nJunction = rects.length;
  for (let t = 0; t < 200 * k * k && rects.length < side + nJunction; t++) {
    const [x, y] = pick(rnd, channel);
    const dir = pick(rnd, [[1, 0], [-1, 0], [0, 1], [0, -1]]);
    const w = 3 + Math.floor(rnd() * 4), h = 3 + Math.floor(rnd() * 3);
    const r: Rect = { x: x + dir[0] * 4 - (dir[0] < 0 ? w : dir[0] > 0 ? 0 : Math.floor(w / 2)), y: y + dir[1] * 4 - (dir[1] < 0 ? h : dir[1] > 0 ? 0 : Math.floor(h / 2)), w, h };
    if (r.x < 1 || r.y < 1 || r.x + r.w > W - 1 || r.y + r.h > H - 1) continue;
    let clear = true;
    for (let j = r.y - 1; j <= r.y + r.h && clear; j++) for (let i = r.x - 1; i <= r.x + r.w && clear; i++) if (at(L, i, j) !== VOID) clear = false;
    if (!clear) continue;
    carveRect(L, r.x, r.y, r.w, r.h);
    const c = centre(r);
    carveCorridor(L, c[0], c[1], x + dir[0] * 2, y + dir[1] * 2, dir[0] !== 0);
    rects.push(r);
    const tag = pickW(rnd, [['cistern', 2], ['store', 1], ['den', 1.5], ['collapsed', 1], ['shrine', 0.5]] as [string, number][]);
    if (tag === 'cistern') carveRect(L, r.x + 1, r.y + 1, Math.max(1, r.w - 2), Math.max(1, r.h - 2), WATER);
    else if (tag === 'collapsed') for (let q = 0; q < 6; q++) L.props.push({ kind: 'rubble', x: r.x + rnd() * r.w, y: r.y + rnd() * r.h });
    else furnish(L, r, tag === 'den' ? 'guard' : tag === 'shrine' ? 'chapel' : 'store', rnd, () => true);
    L.rooms.push(roomOf(r, 1, [tag]));
  }
  doorsForRooms(L, rects.slice(L.rooms.filter((r) => r.tags[0] === 'junction').length), rnd, doorPick(rnd, [['door', 2], ['bars', 1.5], ['locked', 1], ['arch', 1]]));
  // The thieves' guild: hidden rooms off a quiet tunnel, behind a secret door (in one sewer under most cities).
  if (site.thieves) thievesDen(L, channel, g, rnd, !!site.grandDen);
  // The outfall: bars where the main channel leaves the map toward the river or sea.
  if (outEnd) {
    L.rooms.push(roomOf({ x: outEnd[0] - 1, y: outEnd[1] - 1, w: 3, h: 3 }, 1, ['outfall']));
    // Bars across the tunnel just inside the edge.
    const [x, y] = outEnd;
    const horiz = isCh.has(`${x - 1},${y}`) || isCh.has(`${x + 1},${y}`);
    for (let k = -1; k <= 1; k++) L.doors.push(horiz ? { x: x === W - 2 ? x : x + 1, y: y + k, vertical: true, kind: 'bars' } : { x: x + k, y: y === H - 2 ? y : y + 1, vertical: false, kind: 'bars' });
  }
  // Number the junctions too (they are landmarks), but after the rooms.
  L.rooms.sort((a, b) => (a.tags[0] === 'junction' ? 1 : 0) - (b.tags[0] === 'junction' ? 1 : 0));
  return L;
}

/**
 * The thieves' guild's hideout: a hall, a vault and a dormitory in a row, set back from a tunnel
 * far from the main grate and reached by a short passage that ends at a secret door.
 */
function thievesDen(L: DLevel, channel: [number, number][], grate: [number, number], rnd: Rng, grand = false): void {
  const far = channel.filter(([x, y]) => DMath.hypot2(x - grate[0], y - grate[1]) > 12);
  // Under a thieves' city the den is larger, with a fences' market and the guildmaster's rooms.
  type Part = { w: number; h: number; key: string; furn: Parameters<typeof furnish>[2]; lock?: boolean };
  const H = grand ? 6 : 5;
  const parts: Part[] = grand
    ? [{ w: 9, h: H, key: 'thieves-hall', furn: 'hall' }, { w: 5, h: H, key: 'thieves-vault', furn: 'store', lock: true }, { w: 7, h: H, key: 'thieves-fence', furn: 'store' },
      { w: 5, h: H, key: 'thieves-master', furn: 'bedchamber', lock: true }, { w: 6, h: H, key: 'thieves-dorm', furn: 'bedchamber' }]
    : [{ w: 7, h: H, key: 'thieves-hall', furn: 'hall' }, { w: 4, h: H, key: 'thieves-vault', furn: 'store', lock: true }, { w: 5, h: H, key: 'thieves-dorm', furn: 'bedchamber' }];
  const span = parts.reduce((a, r) => a + r.w, 0) + parts.length - 1;
  for (let t = 0; t < 300 && far.length; t++) {
    const [cx, cy] = pick(rnd, far);
    const east = rnd() < 0.5;
    // The hall nearest the tunnel; the passage runs 3 cells from the walkway.
    const x0 = east ? cx + 5 : cx - 4 - span;
    const y0 = cy - Math.floor(H / 2);
    if (x0 < 2 || y0 < 2 || x0 + span > L.W - 2 || y0 + H > L.H - 2) continue;
    let clear = true;
    for (let j = y0 - 1; j <= y0 + H && clear; j++) for (let i = x0 - 1; i <= x0 + span && clear; i++) if (at(L, i, j) !== VOID) clear = false;
    if (!clear) continue;
    // Laid out from the tunnel outward: the hall first.
    const order = east ? parts : [...parts].reverse();
    const rects: Rect[] = [];
    let x = x0;
    for (const r of order) {
      rects.push({ x, y: y0, w: r.w, h: r.h });
      x += r.w + 1;
    }
    const rectOf = (k: number) => (east ? rects[k] : rects[rects.length - 1 - k]);
    for (const r of rects) carveRect(L, r.x, r.y, r.w, r.h);
    // Doors between neighbouring rooms (locks on the vault and the master's rooms).
    for (let k = 0; k + 1 < parts.length; k++) {
      const a = rectOf(k), b = rectOf(k + 1);
      const wx = east ? a.x + a.w : b.x + b.w;
      const y = y0 + 2;
      set(L, wx, y, FLOOR);
      L.doors.push({ x: wx + 1, y, vertical: true, kind: parts[k + 1].lock ? 'locked' : 'door' });
    }
    // The passage from the walkway to the hall, ending at a secret door in the hall's wall.
    const rh = rectOf(0);
    const doorX = east ? rh.x : rh.x + rh.w;
    const from = east ? cx + 2 : cx - 2;
    carveCorridor(L, from, cy, east ? doorX - 1 : doorX, cy, true);
    L.doors.push({ x: doorX, y: cy, vertical: true, kind: 'secret' });
    parts.forEach((pt, k) => {
      const r = rectOf(k);
      furnish(L, r, pt.furn, rnd, () => true);
      if (pt.key === 'thieves-vault') for (let q = 0; q < (grand ? 6 : 3); q++) L.props.push({ kind: 'chest', x: r.x + 0.6 + rnd() * (r.w - 1.2), y: r.y + 0.6 + rnd() * (r.h - 1.2) });
      L.rooms.push(roomOf(r, 1, [pt.key]));
    });
    return;
  }
}

export type { DRoom };
void open;
void WATER;
