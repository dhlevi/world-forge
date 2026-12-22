/**
 * Trees across levels, as the game draws and tells them (core local/trees.ts gives the shapes).
 * For an area of the map: on the ground, which tiles are trunks (and which quarter of a wide
 * trunk), where roots show and which ground lies in the shade of leaves; on a level above the
 * ground, which tiles hold a tree's trunk, branches or leaves.
 *
 * A tree's parts are worked out once and kept (they depend only on the tree and its place).
 */
import { OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { GREAT_TRUNK, greatPartAt, greatShape, TREE_KINDS, TRUNK_PART, treeKind, treePartAt, treeShape, type GreatShape, type TreePart, type TreeShape } from '@worldforge/core/local/trees';
import type { GameMap } from '../map';

/** A tree on the map: where its trunk is, its shape, and whether the map gives it a wide trunk. */
export interface Tree {
  x: number;
  y: number;
  kind: number;
  shape: TreeShape;
  wide: boolean;
}

/** One part of a tree above the ground: the tile from the trunk, the level above the ground, and what it is. */
interface Part {
  dx: number;
  dy: number;
  level: number;
  part: TreePart;
}

const TRUNK_ID = objectId(TRUNK_PART)!;
const KIND_OF = Int8Array.from(OBJECT_TILES, (d) => {
  const k = treeKind(d.name);
  return k ? TREE_KINDS.indexOf(k) : -1;
});
const PART_CODE: Record<TreePart, number> = { leaves: 1, branch: 2, trunk: 3 };
export const PART_NAMES = ['', 'leaves', 'branch', 'trunk'] as const;

/** Whether an object tile is a tree, and of which kind (its index in TREE_KINDS), else -1. */
export function treeKindOf(objectId: number): number {
  return KIND_OF[objectId] ?? -1;
}

/** The tree standing on a tile (its trunk's tile, or a part of a wide trunk), if any. */
export function treeAt(map: GameMap, x: number, y: number): Tree | null {
  let id = map.object(x, y);
  if (id === TRUNK_ID) {
    // The rest of a wide trunk: its tree is to the west, the north or the north-west.
    for (const [dx, dy] of [[-1, 0], [0, -1], [-1, -1]]) {
      if (treeKindOf(map.object(x + dx, y + dy)) >= 0) {
        x += dx;
        y += dy;
        id = map.object(x, y);
        break;
      }
    }
  }
  const kind = treeKindOf(id);
  if (kind < 0) return null;
  const wide = map.object(x + 1, y) === TRUNK_ID && map.object(x, y + 1) === TRUNK_ID && map.object(x + 1, y + 1) === TRUNK_ID;
  return { x, y, kind, shape: treeShape(TREE_KINDS[kind], x, y), wide };
}

const partsCache = new Map<string, Part[]>();

/** A tree's parts above the ground (worked out once). */
function partsOf(t: Tree): Part[] {
  const key = `${t.x},${t.y},${t.kind},${t.wide ? 1 : 0}`;
  let out = partsCache.get(key);
  if (out) return out;
  out = [];
  const R = Math.ceil(Math.max(...t.shape.reach)) + 1;
  for (let level = 1; level <= t.shape.levels; level++) {
    for (let dy = -R; dy <= R + 1; dy++) for (let dx = -R; dx <= R + 1; dx++) {
      const part = treePartAt(t.shape, t.x, t.y, t.wide, level, dx, dy);
      if (part) out.push({ dx, dy, level, part });
    }
  }
  if (partsCache.size > 6000) partsCache.clear();
  partsCache.set(key, out);
  return out;
}

// ---- Great trees (groves, tree towns) ---------------------------------------------------------------

const GREAT_ID = objectId(GREAT_TRUNK)!, DEAD_ID = objectId('tree_dead')!, GALLOWS_ID = objectId('gallows_tree')!, MUSHROOM_ID = objectId('mushroom_giant')!;
/** The most tiles taken for one trunk, and how far its crown may reach. */
const GREAT_MOST = 120, GREAT_REACH = 13;
const KIND_LEAVES = TREE_KINDS.findIndex((k) => k.name === 'broadleaf'), KIND_BARE = TREE_KINDS.findIndex((k) => k.name === 'dead');

/** A great tree: the tiles of its trunk on the ground, its middle (halves allowed), and its shape. */
export interface GreatTree {
  tiles: [number, number][];
  cx: number;
  cy: number;
  kind: number;
  shape: GreatShape;
}

/** The great tree a trunk tile is part of, if it is one. */
export function greatTreeAt(map: GameMap, x: number, y: number): GreatTree | null {
  if (!map.loaded(x, y) || map.object(x, y) !== GREAT_ID) return null;
  const tiles: [number, number][] = [[x, y]], had = new Set([`${x},${y}`]);
  for (let i = 0; i < tiles.length && tiles.length < GREAT_MOST; i++) {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const a = tiles[i][0] + dx, b = tiles[i][1] + dy, k = `${a},${b}`;
      if (had.has(k) || !map.loaded(a, b) || map.object(a, b) !== GREAT_ID) continue;
      had.add(k);
      tiles.push([a, b]);
    }
  }
  const xs = tiles.map((t) => t[0]), ys = tiles.map((t) => t[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  // What it bears goes by the wood about it: bare among the dead, a stalk among giant mushrooms.
  let dead = 0, fungal = 0, living = 0;
  for (let dy = -10; dy <= 10; dy++) for (let dx = -10; dx <= 10; dx++) {
    const a = Math.round(cx) + dx, b = Math.round(cy) + dy;
    if (!map.loaded(a, b)) continue;
    const o = map.object(a, b);
    if (o === DEAD_ID || o === GALLOWS_ID) dead++;
    else if (o === MUSHROOM_ID) fungal++;
    else if (treeKindOf(o) >= 0) living++;
  }
  const crown = fungal > living + dead ? 'none' : dead > living ? 'bare' : 'leaves';
  return { tiles, cx, cy, kind: crown === 'leaves' ? KIND_LEAVES : KIND_BARE, shape: greatShape(cx, cy, Math.max(x1 - x0, y1 - y0) / 2, crown) };
}

const greatCache = new Map<string, Part[]>();

/** A great tree's parts above the ground, by tile from the north-west corner of its middle. */
function greatParts(t: GreatTree): Part[] {
  const key = `${t.cx},${t.cy},${t.shape.half},${t.shape.crown}`, had = greatCache.get(key);
  if (had) return had;
  const out: Part[] = [], ax = Math.floor(t.cx), ay = Math.floor(t.cy);
  for (let level = 1; level <= t.shape.levels; level++) for (let dy = -GREAT_REACH; dy <= GREAT_REACH; dy++) for (let dx = -GREAT_REACH; dx <= GREAT_REACH; dx++) {
    const part = greatPartAt(t.shape, t.cx, t.cy, level, ax + dx - t.cx, ay + dy - t.cy);
    if (part) out.push({ dx, dy, level, part });
  }
  if (greatCache.size > 200) greatCache.clear();
  greatCache.set(key, out);
  return out;
}

/** A great tree in words: "a great tree, about 42 m tall, its trunk 3 paces across". */
export function greatWords(t: GreatTree): string {
  const s = t.shape;
  return `${s.crown === 'none' ? 'a great stalk' : s.crown === 'bare' ? 'a great dead tree' : 'a great tree'}, about ${s.heightM} m tall, its trunk ${s.half * 2 + 1} paces across`;
}

/** The highest level any tree within `r` tiles reaches (for how far up there is anything to see); null with none about. */
export function treetops(map: GameMap, x: number, y: number, r = 12): number | null {
  let top: number | null = null;
  const seen = new Set<string>();
  for (let b = y - r; b <= y + r; b++) for (let a = x - r; a <= x + r; a++) {
    if (!map.loaded(a, b) || seen.has(`${a},${b}`)) continue;
    const great = greatTreeAt(map, a, b);
    if (great) for (const [p, q] of great.tiles) seen.add(`${p},${q}`);
    const t = great ?? (treeKindOf(map.object(a, b)) >= 0 ? treeAt(map, a, b) : null);
    if (t) top = Math.max(top ?? -Infinity, map.level(a, b) + t.shape.levels);
  }
  return top;
}

/** The trees of a screen of the map, laid out for drawing. */
export class TreeView {
  /** Per screen tile: under leaves (1) or not. */
  readonly shade: Uint8Array;
  /** Per screen tile: the sides roots reach in from (north 1, east 2, south 4, west 8), and the kind. */
  readonly roots: Uint8Array;
  readonly rootKind: Int8Array;
  /** Per screen tile, on the level drawn: the part there (1 leaves, 2 branch, 3 trunk; 0 none) and its kind. */
  readonly part: Uint8Array;
  readonly partKind: Int8Array;
  /** Per screen tile, on the level drawn: 1 where the trunk there is a great tree's. */
  readonly great: Uint8Array;
  /** Per screen tile: the trunk's quarter for a wide trunk (north-west 1, north-east 2, south-east 4, south-west 8), 0 if not. */
  readonly quarter: Uint8Array;

  /**
   * The screen is `cols` × `rows` tiles from map tile (x0, y0). `level`, if given, is the level
   * whose tree parts are wanted (a slice); none for the surface.
   */
  constructor(map: GameMap, x0: number, y0: number, readonly cols: number, readonly rows: number, level: number | null) {
    const n = cols * rows;
    this.shade = new Uint8Array(n);
    this.roots = new Uint8Array(n);
    this.rootKind = new Int8Array(n).fill(-1);
    this.part = new Uint8Array(n);
    this.partKind = new Int8Array(n).fill(-1);
    this.great = new Uint8Array(n);
    this.quarter = new Uint8Array(n);
    const at = (x: number, y: number) => (x >= x0 && y >= y0 && x < x0 + cols && y < y0 + rows ? (y - y0) * cols + (x - x0) : -1);
    const M = 7;
    for (let y = y0 - M; y < y0 + rows + M; y++) for (let x = x0 - M; x < x0 + cols + M; x++) {
      if (!map.loaded(x, y) || treeKindOf(map.object(x, y)) < 0) continue;
      const t = treeAt(map, x, y);
      if (!t) continue;
      const w = t.wide ? 2 : 1;
      if (t.wide) [[0, 0, 1], [1, 0, 2], [1, 1, 4], [0, 1, 8]].forEach(([dx, dy, q]) => {
        const i = at(x + dx, y + dy);
        if (i >= 0) this.quarter[i] = q;
      });
      // Roots on the tiles beside the trunk, reaching in from its side.
      if (t.shape.roots) {
        for (let k = 0; k < w; k++) {
          for (const [rx, ry, side] of [[x + k, y - 1, 4], [x + w, y + k, 8], [x + k, y + w, 1], [x - 1, y + k, 2]]) {
            const i = at(rx, ry);
            if (i < 0 || map.object(rx, ry)) continue;
            this.roots[i] |= side;
            this.rootKind[i] = t.kind;
          }
        }
      }
      const base = map.level(x, y);
      for (const p of partsOf(t)) {
        const i = at(x + p.dx, y + p.dy);
        if (i < 0) continue;
        if (p.part !== 'trunk') this.shade[i] = 1;
        if (level !== null && base + p.level === level) {
          const c = PART_CODE[p.part];
          if (c > this.part[i]) {
            this.part[i] = c;
            this.partKind[i] = t.kind;
          }
        }
      }
    }
    // Great trees: found once each, by any tile of their trunks.
    const had = new Set<string>();
    for (let y = y0 - GREAT_REACH; y < y0 + rows + GREAT_REACH; y++) for (let x = x0 - GREAT_REACH; x < x0 + cols + GREAT_REACH; x++) {
      if (!map.loaded(x, y) || map.object(x, y) !== GREAT_ID || had.has(`${x},${y}`)) continue;
      const t = greatTreeAt(map, x, y)!;
      for (const [a, b] of t.tiles) had.add(`${a},${b}`);
      const ax = Math.floor(t.cx), ay = Math.floor(t.cy), base = map.level(x, y);
      for (const p of greatParts(t)) {
        const i = at(ax + p.dx, ay + p.dy);
        if (i < 0) continue;
        if (p.part === 'leaves') this.shade[i] = 1;
        const c = PART_CODE[p.part];
        if (level === null || base + p.level !== level || c <= this.part[i]) continue;
        this.part[i] = c;
        this.partKind[i] = t.kind;
        this.great[i] = p.part === 'trunk' ? 1 : 0;
      }
    }
  }

  /** Joins for a branch or leaves tile on the level drawn: the sides with the same (a branch also joins a trunk). */
  mask(i: number): number {
    const c = this.part[i], cols = this.cols;
    const same = (j: number, ok: boolean) => ok && (this.part[j] === c || (c === 2 && this.part[j] === 3)) ? 1 : 0;
    const x = i % cols, y = Math.floor(i / cols);
    return same(i - cols, y > 0) * 1 + same(i + 1, x + 1 < cols) * 2 + same(i + cols, y + 1 < this.rows) * 4 + same(i - 1, x > 0) * 8;
  }
}

/** A tree in words, for looking at it: "an old broadleaf tree, about 24 m tall". */
export function treeWords(t: Tree): string {
  const k = TREE_KINDS[t.kind];
  const what = k.name === 'dead' ? 'dead tree' : k.name === 'jungle' ? 'jungle tree' : k.name === 'broadleaf' ? 'broadleaf tree' : k.name;
  return `${t.shape.ageWord === 'old' ? 'an old' : t.shape.ageWord === 'young' ? 'a young' : 'a'} ${what}, about ${t.shape.heightM} m tall${t.wide ? ', its trunk two paces across' : ''}`;
}
