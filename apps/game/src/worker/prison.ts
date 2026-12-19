/**
 * A prison's cells as the game wants them (docs/design/justice.md, J2): the prison keep about a
 * tile (core dungeons/prison.ts, laid below its prison block by local/under.ts), its galleries'
 * level, the plain cells there (a barred gate, three squares by three, no notable inmate), the
 * condemned cell, and the way out at its gate.
 */
import { CHUNK, type LocalWorld } from '@worldforge/core/local/chunk';
import { OBJECT_TILES } from '@worldforge/core/local/tiles';
import type { PlacedLevel } from '@worldforge/core/local/under';
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import { distKm } from '@worldforge/core/gen/grid';

/** A cell: a tile inside it, its barred gate, and the tiles of its floor. */
export interface PrisonCell {
  x: number;
  y: number;
  door: [number, number];
  tiles: [number, number][];
}

export interface PrisonCells {
  /** The prison's name ("the Black Keep"). */
  name: string;
  /** The galleries' level. */
  z: number;
  cells: PrisonCell[];
  condemned: PrisonCell | null;
  /** The way in from the street (the prison block's way down), on the ground. */
  gate: [number, number];
  /** Where what the search takes is kept (the galleries' guard post: J4), on the galleries' level. */
  stores: [number, number] | null;
}

/** How far about the tile (the prison block, as the town's places give it) its way in is looked for (chunks). */
const LOOK_CHUNKS = 2;

const blocks = (o: number) => {
  if (!o) return false;
  const t = OBJECT_TILES[o];
  return !t || t.group === 'wall' || /wall|rock|bars|door|portcullis|stairs|ladder/.test(t.name);
};

/** The prison keep about a tile, its cells and its gate (null: none near). */
export function prisonCells(local: LocalWorld, x: number, y: number): PrisonCells | null {
  const cx0 = Math.floor(x / CHUNK), cy0 = Math.floor(y / CHUNK);
  let entry: { tx: number; ty: number; name: string } | null = null, best = Infinity;
  for (let cy = cy0 - LOOK_CHUNKS; cy <= cy0 + LOOK_CHUNKS; cy++) for (let cx = cx0 - LOOK_CHUNKS; cx <= cx0 + LOOK_CHUNKS; cx++) {
    for (const st of local.chunk(cx, cy).sites) {
      if (st.kind !== 'prison') continue;
      const d = Math.abs(st.tx - x) + Math.abs(st.ty - y);
      if (d < best) [best, entry] = [d, st];
    }
  }
  if (!entry) return null;
  const plan = local.placesBelow(entry.tx, entry.ty).find((p) => p.kind === 'prison');
  const L = plan?.levels.find((l) => l.areas.some((a) => /condemned cell/.test(a)));
  if (!plan || !L) return null;
  const condemnedArea = L.areas.findIndex((a) => /condemned cell/.test(a));
  const name = (L.areas[0] ?? '').split(',')[0] || entry.name;
  const cells: PrisonCell[] = [];
  let condemned: PrisonCell | null = null;
  const seen = new Set<number>();
  for (let j = 0; j < L.h; j++) for (let i = 0; i < L.w; i++) {
    const o = L.object[j * L.w + i];
    if (OBJECT_TILES[o]?.name !== 'bars') continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const room = flood(L, i + dx, j + dy, seen);
      if (!room) continue;
      const k0 = room[0][1] * L.w + room[0][0];
      const cell: PrisonCell = { x: L.x0 + room[0][0], y: L.y0 + room[0][1], door: [L.x0 + i, L.y0 + j], tiles: room.map(([a, b]) => [L.x0 + a, L.y0 + b]) };
      if (L.area[k0] === condemnedArea) condemned = cell;
      // A plain cell: of the level's own area (no notable inmate's, no common cell).
      else if (L.area[k0] <= 0) cells.push(cell);
    }
  }
  // The guard post: the turnkeys keep what they take from the prisoners there.
  let stores: [number, number] | null = null;
  const post = (L.rooms ?? []).find((r) => /guard post/i.test(r.name));
  if (post) for (let y = post.y; y < post.y + post.h && !stores; y++) for (let x = post.x; x < post.x + post.w && !stores; x++) {
    const k = (y - L.y0) * L.w + (x - L.x0);
    if (L.ground[k] && !blocks(L.object[k])) stores = [x, y];
  }
  return { name, z: L.z, cells, condemned, gate: [entry.tx, entry.ty], stores };
}

/** The small room behind a barred gate from a tile (null: open to more than a cell's floor, or nothing). */
function flood(L: PlacedLevel, i0: number, j0: number, seen: Set<number>): [number, number][] | null {
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= L.w || j >= L.h ? -1 : j * L.w + i);
  const k0 = at(i0, j0);
  if (k0 < 0 || seen.has(k0) || !L.ground[k0] || blocks(L.object[k0])) return null;
  const out: [number, number][] = [], stack: [number, number][] = [[i0, j0]], mine = new Set<number>([k0]);
  while (stack.length) {
    const [i, j] = stack.pop()!;
    out.push([i, j]);
    if (out.length > 12) return null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = at(i + dx, j + dy);
      if (k < 0 || mine.has(k) || !L.ground[k] || blocks(L.object[k])) continue;
      mine.add(k);
      stack.push([i + dx, j + dy]);
    }
  }
  for (const k of mine) seen.add(k);
  // Somewhere to stand: a floor tile with nothing on it, first.
  out.sort(([a, b], [c, d]) => (L.object[b * L.w + a] ? 1 : 0) - (L.object[d * L.w + c] ? 1 : 0));
  return out.length >= 3 ? out : null;
}

/** A prison the law sends its long terms to: a city's prison keep, or a prison fort far from any town. */
export interface PrisonPlace {
  name: string;
  /** Where: a keep's city (its centre; the keep is found among its places), or the fort itself. */
  lon: number;
  lat: number;
  kind: 'keep' | 'fort';
  /** The city's id and name (a keep's). */
  siteId?: string;
  town?: string;
  km: number;
}

/**
 * The prison nearest a place that a court there would send a long term to (docs/design/justice.md,
 * J3): of its own realm's keeps and forts the nearest, else the nearest of all. `realmOf` gives the
 * realm (independent unit) a place lies in.
 */
export function nearestPrison(w: GeneratedWorld, lon: number, lat: number, realmOf: (lon: number, lat: number) => number | undefined): PrisonPlace | null {
  const all: PrisonPlace[] = [];
  for (const s of w.settlements) if (s.prison) all.push({ name: s.prison.en || s.prison.name, lon: s.lon, lat: s.lat, kind: 'keep', siteId: s.id, town: s.name ?? s.id, km: distKm(lon, lat, s.lon, s.lat) });
  for (const f of w.raster.prisons ?? []) all.push({ name: f.en || f.name, lon: f.lon, lat: f.lat, kind: 'fort', km: distKm(lon, lat, f.lon, f.lat) });
  if (!all.length) return null;
  const mine = realmOf(lon, lat);
  const ours = mine === undefined ? [] : all.filter((p) => realmOf(p.lon, p.lat) === mine);
  const pool = ours.length ? ours : all;
  return pool.reduce((b, p) => (p.km < b.km ? p : b));
}
