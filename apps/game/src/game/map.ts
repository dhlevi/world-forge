/**
 * The map as the game sees it: the baseline chunks from the worker, with the player's changes
 * (doors opened, later things moved or built) laid over them, and what the player has seen.
 *
 * Floors above and below the ground (buildings' upper storeys and cellars; later caves, dungeons
 * and delves) are layers of a chunk by level (core local/chunk.ts, `layers`). A tile of a floor
 * is that floor's where the layer has one; elsewhere there is nothing on that floor: open air
 * above the ground there, solid earth below it.
 *
 * The map is read on a floor (`floor`: a level, or null for the ground), which the game keeps to
 * the wanderer's: `ground`, `object`, `passable` and the like answer for that floor. The drawing,
 * which shows more than one floor, names its floor with `groundAt`, `objectAt` and the like.
 */
import { CHUNK } from '@worldforge/core/local/chunk';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import type { ChunkData } from '../worker/protocol';
import { packBits, unpackBits } from './save';
import { levelOf } from './draw/levels';
import type { Roof } from '@worldforge/core/local/roofs';

export interface Tile {
  ground: number;
  object: number;
  area: string;
  elev: number;
}

/** A level: a floor's, or null for the ground. */
export type Floor = number | null;

const key = (cx: number, cy: number) => `${cx},${cy}`;
/** A chunk's key as a number (for the lookups made many times a step: paths, sight). */
const nkey = (cx: number, cy: number) => (cx + 32768) * 65536 + (cy + 32768);
/** A tile's key in the changes: on the ground "x,y", on a floor "x,y,z". */
const tileKey = (x: number, y: number, z: Floor) => (z === null ? `${x},${y}` : `${x},${y},${z}`);
/** A chunk's key in what has been seen: on the ground "cx,cy", on a floor "cx,cy@z". */
const seenKey = (cx: number, cy: number, z: Floor) => (z === null ? key(cx, cy) : `${cx},${cy}@${z}`);

interface Layer {
  ground: Uint8Array;
  object: Uint8Array;
  area: Uint16Array;
}

/** Chunks kept: when there are more than so many, those farther than so many chunks off are let go until so many are left (never the latest few to come). */
const CHUNKS_MOST = 260, CHUNKS_KEPT = 180, CHUNKS_NEAR = 6, CHUNKS_LATEST = 60;

export class GameMap {
  private chunks = new Map<string, ChunkData>();
  /** The same chunks and their floors by numeric key, for fast lookups. */
  private fast = new Map<number, ChunkData>();
  private fastLayers = new Map<number, Map<number, Layer>>();
  /** How many changes each chunk has (by numeric key): a chunk with none needs no lookup in `changes`. */
  private changedIn = new Map<number, number>();
  /** Each chunk's floors, by level. */
  private layers = new Map<string, Map<number, Layer>>();
  private pending = new Set<string>();
  /** Explored tiles, per chunk (and floor). */
  private seen = new Map<string, Uint8Array>();
  /** Object changes over the baseline, by "tx,ty" (on the ground) or "tx,ty,z" (on a floor). */
  readonly changes = new Map<string, number>();
  /** The floor the map is read on: the wanderer's (null: the ground). */
  floor: Floor = null;

  constructor(private request: (cx: number, cy: number) => void) {}

  /** The roofs of the buildings on the map so far, by building (core local/roofs.ts). */
  readonly roofs = new Map<string, Roof>();

  /** Called with each chunk as it comes, before it is kept (a cursed land healed: game/below/curses.ts). */
  onAdd: (c: ChunkData) => void = () => {};

  add(c: ChunkData): void {
    this.onAdd(c);
    // The ground changed and kept (burnt, dug: X5b), and roofs gone, over the worker's baseline.
    for (const [x, y, id] of this.keptIn.get(nkey(c.cx, c.cy)) ?? []) c.ground[(y - c.cy * CHUNK) * CHUNK + (x - c.cx * CHUNK)] = id;
    // The ground dug out below (X5d): a level made where there was none, or its tiles over the worker's.
    for (const [x, y, z, id] of this.keptFloorIn.get(nkey(c.cx, c.cy)) ?? []) this.floorTile(c, z)[(y - c.cy * CHUNK) * CHUNK + (x - c.cx * CHUNK)] = id;
    if (this.roofsGone.size && c.roofs) c.roofs = c.roofs.filter((r) => !this.roofsGone.has(r.id));
    const k = key(c.cx, c.cy);
    this.chunks.set(k, c);
    const ls = new Map((c.layers ?? []).map((l) => [l.z, l] as [number, Layer]));
    this.layers.set(k, ls);
    this.fast.set(nkey(c.cx, c.cy), c);
    this.fastLayers.set(nkey(c.cx, c.cy), ls);
    this.pending.delete(k);
    for (const r of c.roofs ?? []) if (!this.roofs.has(r.id)) this.roofs.set(r.id, r);
  }

  /**
   * Lets go of the chunks far from a place, once there are many (asked for again when the wanderer comes back; what was changed there and what
   * was seen of it are kept apart). Not the last to come, which may be wanted somewhere the wanderer is about to be; nor those `keep` holds to.
   */
  trim(tx: number, ty: number, keep: (cx: number, cy: number) => boolean = () => false): void {
    if (this.chunks.size <= CHUNKS_MOST) return;
    const cx0 = Math.floor(tx / CHUNK), cy0 = Math.floor(ty / CHUNK), all = [...this.chunks.values()], far = (c: ChunkData) => Math.max(Math.abs(c.cx - cx0), Math.abs(c.cy - cy0));
    const go = all.slice(0, -CHUNKS_LATEST).filter((c) => far(c) > CHUNKS_NEAR && !keep(c.cx, c.cy)).sort((a, b) => far(b) - far(a)).slice(0, all.length - CHUNKS_KEPT);
    if (!go.length) return;
    for (const c of go) {
      const k = key(c.cx, c.cy), n = nkey(c.cx, c.cy);
      this.chunks.delete(k);
      this.layers.delete(k);
      this.fast.delete(n);
      this.fastLayers.delete(n);
    }
    // The roofs of the houses gone with them.
    const still = new Set<string>();
    for (const c of this.chunks.values()) for (const r of c.roofs ?? []) still.add(r.id);
    for (const c of go) for (const r of c.roofs ?? []) if (!still.has(r.id)) this.roofs.delete(r.id);
  }

  /** The chunks here now. */
  get size(): number {
    return this.chunks.size;
  }

  /** The roofs over any part of a box of tiles. */
  roofsIn(x0: number, y0: number, x1: number, y1: number): Roof[] {
    const out: Roof[] = [];
    for (const r of this.roofs.values()) if (r.x0 <= x1 && r.y0 <= y1 && r.x0 + r.w > x0 && r.y0 + r.h > y0) out.push(r);
    return out;
  }

  /** Asks for the chunks covering a box of tiles that are not here yet. */
  want(tx0: number, ty0: number, tx1: number, ty1: number): void {
    for (let cy = Math.floor(ty0 / CHUNK); cy <= Math.floor(ty1 / CHUNK); cy++) {
      for (let cx = Math.floor(tx0 / CHUNK); cx <= Math.floor(tx1 / CHUNK); cx++) {
        const k = key(cx, cy);
        if (this.chunks.has(k) || this.pending.has(k)) continue;
        this.pending.add(k);
        this.request(cx, cy);
      }
    }
  }

  get waiting(): number {
    return this.pending.size;
  }

  /** Whether a chunk has been asked for and has not come yet. */
  awaited(cx: number, cy: number): boolean {
    return this.pending.has(key(cx, cy));
  }

  loaded(tx: number, ty: number): boolean {
    return this.fast.has(nkey(Math.floor(tx / CHUNK), Math.floor(ty / CHUNK)));
  }

  /** The chunks here. */
  allChunks(): IterableIterator<ChunkData> {
    return this.chunks.values();
  }

  /** The chunk a tile is in, and the tile's index in it (null: not here yet). */
  cellOf(tx: number, ty: number): [ChunkData, number] | null {
    return this.at(tx, ty);
  }

  /** The chunks here now, and the one a tile lies in. */
  here(): Iterable<ChunkData> {
    return this.chunks.values();
  }
  chunkAt(tx: number, ty: number): ChunkData | null {
    return this.at(tx, ty)?.[0] ?? null;
  }
  private at(tx: number, ty: number): [ChunkData, number] | null {
    const cx = Math.floor(tx / CHUNK), cy = Math.floor(ty / CHUNK);
    const c = this.fast.get(nkey(cx, cy));
    if (!c) return null;
    return [c, (ty - cy * CHUNK) * CHUNK + (tx - cx * CHUNK)];
  }

  /** A floor's tile, where the floor has one: its layer and index (null: nothing on that floor there). */
  private onFloor(tx: number, ty: number, z: number): [Layer, number] | null {
    const cx = Math.floor(tx / CHUNK), cy = Math.floor(ty / CHUNK);
    const l = this.fastLayers.get(nkey(cx, cy))?.get(z);
    if (!l) return null;
    const k = (ty - cy * CHUNK) * CHUNK + (tx - cx * CHUNK);
    return l.ground[k] ? [l, k] : null;
  }

  /** Whether a floor (a level) has a tile here: a building's upper storey or cellar. */
  hasFloor(tx: number, ty: number, z: number): boolean {
    return !!this.onFloor(tx, ty, z);
  }

  // ---- On a named floor (null: the ground) ---------------------------------------------------------

  /** What stands on a tile, by its name (core local/tiles.ts): 'none' for nothing. */
  objectName(tx: number, ty: number, z: Floor): string {
    return OBJECT_TILES[this.objectAt(tx, ty, z)]?.name ?? 'none';
  }
  /** The ground of a tile, by its name. */
  groundName(tx: number, ty: number, z: Floor): string {
    return GROUND_TILES[this.groundAt(tx, ty, z)]?.name ?? '';
  }

  groundAt(tx: number, ty: number, z: Floor): number {
    if (z !== null) {
      const f = this.onFloor(tx, ty, z);
      return f ? f[0].ground[f[1]] : 0;
    }
    const a = this.at(tx, ty);
    return a ? a[0].ground[a[1]] : 0;
  }

  objectAt(tx: number, ty: number, z: Floor): number {
    const ch = this.changedIn.has(nkey(Math.floor(tx / CHUNK), Math.floor(ty / CHUNK))) ? this.changes.get(tileKey(tx, ty, z)) : undefined;
    if (ch !== undefined) return ch;
    if (z !== null) {
      const f = this.onFloor(tx, ty, z);
      return f ? f[0].object[f[1]] : 0;
    }
    const a = this.at(tx, ty);
    return a ? a[0].object[a[1]] : 0;
  }

  // ---- Ground changed and kept (docs/design/weather-and-world.md, X5b) ----------------------------

  /** The ground changed and kept, by chunk (numeric key): [tx, ty, id]. */
  private keptIn = new Map<number, [number, number, number][]>();
  /** Roofs gone (a house burnt out), by id. */
  readonly roofsGone = new Set<string>();

  /** Sets a surface tile's ground, kept with the map's changes and saved (burnt ground, a tile dug). */
  setGroundKept(tx: number, ty: number, id: number): void {
    const ck = nkey(Math.floor(tx / CHUNK), Math.floor(ty / CHUNK));
    const list = this.keptIn.get(ck) ?? [];
    const i = list.findIndex(([x, y]) => x === tx && y === ty);
    if (i >= 0) list[i] = [tx, ty, id];
    else list.push([tx, ty, id]);
    this.keptIn.set(ck, list);
    const a = this.at(tx, ty);
    if (a) a[0].ground[a[1]] = id;
  }

  /** The ground dug out on the levels below, by chunk (numeric key): [tx, ty, z, id] (docs/design/weather-and-world.md, X5d). */
  private keptFloorIn = new Map<number, [number, number, number, number][]>();

  /** A chunk's level z, made (empty) if it has none yet: its ground array. */
  private floorTile(c: ChunkData, z: number): Uint8Array {
    const N = CHUNK * CHUNK;
    let l = (c.layers ?? []).find((x) => x.z === z);
    if (!l) {
      l = { z, ground: new Uint8Array(N), object: new Uint8Array(N), area: new Uint16Array(N) } as (typeof c.layers)[number];
      (c as { layers: (typeof c.layers)[number][] }).layers = [...(c.layers ?? []), l];
      const ls = this.layers.get(key(c.cx, c.cy));
      if (ls) ls.set(z, l as unknown as Layer);
      const fl = this.fastLayers.get(nkey(c.cx, c.cy));
      if (fl) fl.set(z, l as unknown as Layer);
    }
    return l.ground;
  }

  /** Sets a tile's ground on a level below (dug out: a shaft's foot, a tunnel), kept and saved; the level made if there was none. */
  setFloorGroundKept(tx: number, ty: number, z: number, id: number): void {
    const ck = nkey(Math.floor(tx / CHUNK), Math.floor(ty / CHUNK));
    const list = this.keptFloorIn.get(ck) ?? [];
    const i = list.findIndex(([x, y, zz]) => x === tx && y === ty && zz === z);
    if (i >= 0) list[i] = [tx, ty, z, id];
    else list.push([tx, ty, z, id]);
    this.keptFloorIn.set(ck, list);
    const c = this.fast.get(ck);
    if (c) this.floorTile(c, z)[(ty - Math.floor(ty / CHUNK) * CHUNK) * CHUNK + (tx - Math.floor(tx / CHUNK) * CHUNK)] = id;
  }

  exportFloorsKept(): [number, number, number, number][] {
    return [...this.keptFloorIn.values()].flat();
  }

  importFloorsKept(kept: [number, number, number, number][]): void {
    this.keptFloorIn.clear();
    for (const [x, y, z, id] of kept) {
      const ck = nkey(Math.floor(x / CHUNK), Math.floor(y / CHUNK));
      const list = this.keptFloorIn.get(ck) ?? [];
      list.push([x, y, z, id]);
      this.keptFloorIn.set(ck, list);
    }
  }

  /** A roof gone (burnt), and its house open to the sky. */
  removeRoof(id: string): void {
    this.roofsGone.add(id);
    this.roofs.delete(id);
    for (const c of this.chunks.values()) if (c.roofs?.some((r) => r.id === id)) c.roofs = c.roofs.filter((r) => r.id !== id);
  }

  exportKept(): { kept: [number, number, number][]; roofsGone: string[] } {
    return { kept: [...this.keptIn.values()].flat(), roofsGone: [...this.roofsGone] };
  }

  importKept(kept: [number, number, number][], roofsGone: string[] = []): void {
    this.keptIn.clear();
    this.roofsGone.clear();
    for (const r of roofsGone) this.roofsGone.add(r);
    for (const [x, y, id] of kept) {
      const ck = nkey(Math.floor(x / CHUNK), Math.floor(y / CHUNK));
      const list = this.keptIn.get(ck) ?? [];
      list.push([x, y, id]);
      this.keptIn.set(ck, list);
    }
  }

  /** Sets a surface tile's ground for a time (game/magic/magic.ts: Stone to Mud), not kept with the map's changes; returns what it was (-1: not loaded). */
  setGroundAt(tx: number, ty: number, id: number): number {
    const a = this.at(tx, ty);
    if (!a) return -1;
    const was = a[0].ground[a[1]];
    a[0].ground[a[1]] = id;
    return was;
  }

  setObjectAt(tx: number, ty: number, z: Floor, id: number): void {
    let base = -1;
    if (z !== null) {
      const f = this.onFloor(tx, ty, z);
      if (f) base = f[0].object[f[1]];
    } else {
      const a = this.at(tx, ty);
      if (a) base = a[0].object[a[1]];
    }
    const k = tileKey(tx, ty, z), had = this.changes.has(k);
    if (base === id) this.changes.delete(k);
    else this.changes.set(k, id);
    if (had !== this.changes.has(k)) this.count(tx, ty, had ? -1 : 1);
  }

  tileAt(tx: number, ty: number, z: Floor): Tile | null {
    const a = this.at(tx, ty);
    if (!a) return null;
    const [c, k] = a;
    if (z !== null) {
      const f = this.onFloor(tx, ty, z);
      if (!f) return null;
      return { ground: f[0].ground[f[1]], object: this.objectAt(tx, ty, z), area: c.areas[f[0].area[f[1]]] ?? '', elev: c.elev[k] };
    }
    return { ground: c.ground[k], object: this.objectAt(tx, ty, null), area: c.areas[c.area[k]] ?? '', elev: c.elev[k] };
  }

  /**
   * Can be walked into on a floor (unloaded tiles cannot): on a floor above or below the ground,
   * only its own tiles (there is no walking on open air, or into the earth).
   */
  passableAt(tx: number, ty: number, z: Floor): boolean {
    const a = this.at(tx, ty);
    if (!a) return false;
    if (z !== null) {
      const f = this.onFloor(tx, ty, z);
      return !!f && GROUND_TILES[f[0].ground[f[1]]].pass && OBJECT_TILES[this.objectAt(tx, ty, z)].pass;
    }
    return GROUND_TILES[a[0].ground[a[1]]].pass && OBJECT_TILES[this.objectAt(tx, ty, null)].pass;
  }

  /**
   * Lets light through on a floor (unloaded tiles do not). Where a floor has no tile, the open
   * air above lower ground lets it through, and earth at or above the floor's level does not.
   */
  transparentAt(tx: number, ty: number, z: Floor): boolean {
    const a = this.at(tx, ty);
    if (!a) return false;
    if (z !== null) {
      const f = this.onFloor(tx, ty, z);
      if (!f) return levelOf(a[0].elev[a[1]]) < z;
      return !GROUND_TILES[f[0].ground[f[1]]].opaque && !OBJECT_TILES[this.objectAt(tx, ty, z)].opaque;
    }
    return !GROUND_TILES[a[0].ground[a[1]]].opaque && !OBJECT_TILES[this.objectAt(tx, ty, null)].opaque;
  }

  markSeenAt(tx: number, ty: number, z: Floor): void {
    const cx = Math.floor(tx / CHUNK), cy = Math.floor(ty / CHUNK);
    const k = seenKey(cx, cy, z);
    let s = this.seen.get(k);
    if (!s) this.seen.set(k, (s = new Uint8Array(CHUNK * CHUNK)));
    s[(ty - cy * CHUNK) * CHUNK + (tx - cx * CHUNK)] = 1;
  }

  wasSeenAt(tx: number, ty: number, z: Floor): boolean {
    const cx = Math.floor(tx / CHUNK), cy = Math.floor(ty / CHUNK);
    const s = this.seen.get(seenKey(cx, cy, z));
    return !!s && s[(ty - cy * CHUNK) * CHUNK + (tx - cx * CHUNK)] === 1;
  }

  // ---- On the floor the map is read on (the wanderer's) ------------------------------------------

  ground(tx: number, ty: number): number {
    return this.groundAt(tx, ty, this.floor);
  }

  object(tx: number, ty: number): number {
    return this.objectAt(tx, ty, this.floor);
  }

  setObject(tx: number, ty: number, id: number): void {
    this.setObjectAt(tx, ty, this.floor, id);
  }

  tile(tx: number, ty: number): Tile | null {
    return this.tileAt(tx, ty, this.floor);
  }

  /** Can be walked into (unloaded tiles cannot). */
  passable(tx: number, ty: number): boolean {
    return this.passableAt(tx, ty, this.floor);
  }

  /** Lets light through (unloaded tiles do not). */
  transparent(tx: number, ty: number): boolean {
    return this.transparentAt(tx, ty, this.floor);
  }

  wasSeen(tx: number, ty: number): boolean {
    return this.wasSeenAt(tx, ty, this.floor);
  }

  // ---- The ground's shape (the same on every floor) ----------------------------------------------

  /** The ground's height (m; 0 where the map is not made yet). */
  elev(tx: number, ty: number): number {
    const a = this.at(tx, ty);
    return a ? a[0].elev[a[1]] : 0;
  }

  /**
   * Fresh water to drink on a ground tile (docs/backlog.md, W4): rivers, and lakes standing above
   * the sea, are fresh; the sea (open water at or below the sea's level) is salt. Null if no water.
   */
  waterAt(tx: number, ty: number): 'fresh' | 'salt' | null {
    const g = GROUND_TILES[this.ground(tx, ty)];
    if (!g?.water) return null;
    if (g.name.startsWith('river')) return 'fresh';
    // The worker says which water is the sea; an older chunk, by its height alone.
    const at = this.at(tx, ty);
    const salt = at?.[0].salt;
    if (salt) return salt[at[1]] ? 'salt' : 'fresh';
    return this.elev(tx, ty) <= 0 ? 'salt' : 'fresh';
  }

  /** The ground's level (game/draw/levels.ts). */
  level(tx: number, ty: number): number {
    return levelOf(this.elev(tx, ty));
  }

  /** What has been seen, bit-packed per chunk and floor (for saving). */
  /**
   * Asks for chunks again (an endless dungeon made anew or laid deeper: game/below/endless.ts): those here
   * are kept until the new ones come (`add` puts them in their place), so that the ground does not
   * go from under the wanderer meanwhile. With `below`, the changes, and what was explored, at or
   * under that level are forgotten too.
   */
  forget(chunks: [number, number][], below?: number): void {
    for (const [cx, cy] of chunks) {
      const k = key(cx, cy);
      this.pending.add(k);
      this.request(cx, cy);
      if (below === undefined) continue;
      for (const s of [...this.seen.keys()]) {
        const m = /^(-?\d+),(-?\d+)@(-?\d+)$/.exec(s);
        if (m && +m[1] === cx && +m[2] === cy && +m[3] <= below) this.seen.delete(s);
      }
    }
    if (below === undefined) return;
    const inside = new Set(chunks.map(([cx, cy]) => key(cx, cy)));
    for (const [k] of [...this.changes]) {
      const p = k.split(',').map(Number);
      if (p.length !== 3 || p[2] > below || !inside.has(key(Math.floor(p[0] / CHUNK), Math.floor(p[1] / CHUNK)))) continue;
      this.changes.delete(k);
      this.count(p[0], p[1], -1);
    }
  }

  /** The keys of the changes within some chunks. */
  changesIn(chunks: [number, number][]): string[] {
    const inside = new Set(chunks.map(([cx, cy]) => key(cx, cy)));
    return [...this.changes.keys()].filter((k) => {
      const p = k.split(',').map(Number);
      return inside.has(key(Math.floor(p[0] / CHUNK), Math.floor(p[1] / CHUNK)));
    });
  }

  /** Lets go of chunks laid by the game itself (a ship's deck: game/water/deck.ts): what was changed and seen on them with them, but for the changes to `keep`. */
  drop(chunks: [number, number][], keep: Set<string>): void {
    for (const k of this.changesIn(chunks)) {
      if (keep.has(k)) continue;
      this.changes.delete(k);
      const p = k.split(',').map(Number);
      this.count(p[0], p[1], -1);
    }
    for (const [cx, cy] of chunks) {
      const k = key(cx, cy), n = nkey(cx, cy);
      this.chunks.delete(k);
      this.layers.delete(k);
      this.fast.delete(n);
      this.fastLayers.delete(n);
      for (const s of [...this.seen.keys()]) if (s === k || s.startsWith(`${k}@`)) this.seen.delete(s);
    }
  }

  exportSeen(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of this.seen) out[k] = packBits(v);
    return out;
  }

  importSeen(data: Record<string, string>): void {
    this.seen.clear();
    for (const [k, v] of Object.entries(data)) if (/^-?\d+,-?\d+(@-?\d+)?$/.test(k)) this.seen.set(k, unpackBits(v, CHUNK * CHUNK));
  }

  /** Object changes on the ground ([x, y, id]) and on the floors ([x, y, z, id]), for saving. */
  exportChanges(): { ground: [number, number, number][]; floors: [number, number, number, number][] } {
    const ground: [number, number, number][] = [], floors: [number, number, number, number][] = [];
    for (const [k, v] of this.changes) {
      const p = k.split(',').map(Number);
      if (p.length === 2) ground.push([p[0], p[1], v]);
      else floors.push([p[0], p[1], p[2], v]);
    }
    return { ground, floors };
  }

  importChanges(ground: [number, number, number][], floors: [number, number, number, number][] = []): void {
    this.changes.clear();
    this.changedIn.clear();
    for (const [x, y, v] of ground) {
      this.changes.set(tileKey(x, y, null), v);
      this.count(x, y, 1);
    }
    for (const [x, y, z, v] of floors) {
      this.changes.set(tileKey(x, y, z), v);
      this.count(x, y, 1);
    }
  }

  /** Counts a change in or out of its chunk's tally. */
  private count(tx: number, ty: number, d: number): void {
    const k = nkey(Math.floor(tx / CHUNK), Math.floor(ty / CHUNK));
    const n = (this.changedIn.get(k) ?? 0) + d;
    if (n > 0) this.changedIn.set(k, n);
    else this.changedIn.delete(k);
  }
}
