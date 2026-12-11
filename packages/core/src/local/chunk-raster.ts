/**
 * A building of a plan laid on the tile grid (local/chunk.ts): its floors, walls, doors and
 * windows, the rooms and furniture of its ground floor and the floors above and below
 * (interiors/, local/interior.ts), and its roof (local/roofs.ts). Deterministic, as the local map is.
 */
import type { LocalWorld } from './chunk';
import { type PlanFeature } from '../towns/plan';
import { buildingView } from '../interiors/building';
import { planLarge } from './large-layout';





import { hashString } from '../gen/rng';
import { G, O, OBJECT_TILES, objectId } from './tiles';


import { roofKind, type Roof } from './roofs';
import { layInterior, type PlanOpening, type PlanPiece } from './interior';
import { planHome, type HomeInput } from './home-layout';







import { B_FLOOR, B_OUT, B_WALL, cap, CHUNK, ckey, ITEM_TILE, pointInPoly, ROAD_W, segDist2, squared, SURFACE, TILE_M, WAY_HW, type LocalItem, type LocalPlan, type BuildingRaster, type BuildingFloor } from './chunk-shared';

export function rasterise(lw: LocalWorld, f: PlanFeature, order: string, lp: LocalPlan): BuildingRaster | null {
  if (f.geometry.type !== 'Polygon' || f.properties.tree === 'top') return null;
  const bv = buildingView(f, lw.world.raster.seed);
  if (!bv) return null;
  const d = bv.d;
  const fl = d.floors[d.ground];
  if (!fl) return null;
  const self = lp.items.find((it) => it.f === f);
  if (!self) return null;
  const sq = squared(self);
  const xy = sq.xy;
  // Box of the footprint in tiles, with a margin.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < xy.length; i += 2) {
    const tx = xy[i] / TILE_M, ty = -xy[i + 1] / TILE_M;
    x0 = Math.min(x0, tx);
    x1 = Math.max(x1, tx);
    y0 = Math.min(y0, ty);
    y1 = Math.max(y1, ty);
  }
  const bx0 = Math.floor(x0) - 1, by0 = Math.floor(y0) - 1;
  const w = Math.floor(x1) + 2 - bx0, h = Math.floor(y1) + 2 - by0;
  if (w * h > 40000) return null;
  const N = w * h;
  const cx = (k: number) => (bx0 + (k % w) + 0.5) * TILE_M, cy = (k: number) => -(by0 + Math.floor(k / w) + 0.5) * TILE_M;

  // The plan's buildings near this one (older and newer) and its streets.
  const near: LocalItem[] = [], streets: number[][] = [], ways: { xy: number[]; hw: number }[] = [];
  /** What else of the plan stands on the open ground and would block a door: town walls, trees, wells, towers, hedges and fences, the great trunks of tree towns. */
  const blockers: { xy: number[]; r: number; poly?: boolean }[] = [];
  const seenIt = new Set<number>();
  for (let ky = Math.floor((by0 - 8) / CHUNK); ky <= Math.floor((by0 + h + 8) / CHUNK); ky++) {
    for (let kx = Math.floor((bx0 - 8) / CHUNK); kx <= Math.floor((bx0 + w + 8) / CHUNK); kx++) {
      for (const k of lp.byChunk.get(ckey(kx, ky)) ?? []) {
        if (seenIt.has(k)) continue;
        seenIt.add(k);
        const it = lp.items[k];
        if (it === self) continue;
        if (it.kind === 'building' && it.p.tree !== 'top' && it.type === 'Polygon') near.push(it);
        else if (it.type === 'LineString' && WAY_HW[it.kind]) {
          streets.push(it.xy);
          ways.push({ xy: it.xy, hw: it.kind === 'road' ? (ROAD_W[String(it.p.cls ?? '')] ?? 3.5) / 2 : WAY_HW[it.kind] });
        } else if (it.type === 'LineString' && it.kind === 'wall') blockers.push({ xy: it.xy, r: (Number(it.p.w ?? 2) / 2) * 1.07 });
        else if (it.type === 'Polygon' && it.kind === 'trunk') blockers.push({ xy: it.xy, r: 0, poly: true });
        else if (it.type === 'LineString' && (it.kind === 'hedge' || it.kind === 'picket')) blockers.push({ xy: it.xy, r: 0.4 });
        else if (it.type === 'Point' && (it.kind === 'tree' || it.kind === 'well' || it.kind === 'notice_board' || it.kind === 'tower')) blockers.push({ xy: it.xy, r: it.kind === 'tower' ? Math.min(Number(it.p.r ?? 0), 6) : 0 });
      }
    }
  }
  /** Who stands on a tile: 0 open ground, 1 this building, 2 an older one, 3 a newer one. */
  const who = new Uint8Array(N);
  for (let k = 0; k < N; k++) {
    const px = cx(k), py = cy(k);
    let older = false, newer = false;
    for (const o of near) {
      if (!pointInPoly(squared(o).xy, px, py)) continue;
      if (o.i < self.i) older = true;
      else newer = true;
    }
    // Turned square, a corner may poke into the street: the street keeps it.
    const onWay = ways.some((wv) => {
      const r = Math.max(0.6, wv.hw - 0.3);
      for (let i = 0; i + 3 < wv.xy.length; i += 2) if (segDist2(px, py, wv.xy[i], wv.xy[i + 1], wv.xy[i + 2], wv.xy[i + 3]) < r * r) return true;
      return false;
    });
    who[k] = older ? 2 : pointInPoly(xy, px, py) && !onWay ? 1 : newer ? 3 : 0;
  }

  // The building's own tiles: the edge is wall, except along a newer neighbour, which walls
  // the join itself (one wall between two houses, not two).
  const kind = new Uint8Array(N), obj = new Uint8Array(N), room = new Int16Array(N).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x;
    if (who[k] !== 1) continue;
    let edge = false, wallIt = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      const o = xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : who[yy * w + xx];
      if (o === 1) continue;
      edge = true;
      if (o !== 3) wallIt = true;
    }
    kind[k] = edge && wallIt ? B_WALL : B_FLOOR;
  }

  // Floor-plan cell coordinates (u, v) of a point (local metres).
  const uvOf = (px0: number, py0: number): [number, number] => {
    // Back from the squared building to the plan's.
    const [px, py] = sq.unturn(px0, py0);
    const ll = lw.frame.toLL([px, py]);
    const q = bv.frame.fromLL(ll[0], ll[1]);
    const qx = q[0] - d.origin[0], qy = q[1] - d.origin[1];
    return [(qx * d.eu[0] + qy * d.eu[1]) / d.cw, (qx * d.ev[0] + qy * d.ev[1]) / d.ch];
  };
  // Affine: worked out at three points.
  const A = uvOf(cx(0), cy(0)), B = uvOf(cx(0) + TILE_M, cy(0)), C = uvOf(cx(0), cy(0) - TILE_M);
  const ux = B[0] - A[0], vx = B[1] - A[1], uy = C[0] - A[0], vy = C[1] - A[1];
  const det = ux * vy - uy * vx;
  const U = new Float64Array(N), V = new Float64Array(N);
  let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
  for (let k = 0; k < N; k++) {
    const x = k % w, y = Math.floor(k / w);
    U[k] = A[0] + ux * x + uy * y;
    V[k] = A[1] + vx * x + vy * y;
    if (kind[k] !== B_FLOOR) continue;
    uMin = Math.min(uMin, U[k]);
    uMax = Math.max(uMax, U[k]);
    vMin = Math.min(vMin, V[k]);
    vMax = Math.max(vMax, V[k]);
  }
  if (uMin === Infinity) return null;
  // The plan stretched over the floor inside the walls: (P, Q) are plan cells.
  const ku = uMax > uMin ? (d.nx - 1) / (uMax - uMin) : 0, kv = vMax > vMin ? (d.ny - 1) / (vMax - vMin) : 0;
  const P = (k: number) => 0.5 + (U[k] - uMin) * ku, Q = (k: number) => 0.5 + (V[k] - vMin) * kv;
  /** Tile nearest a point given in plan cells. */
  const tileOfPlan = (p: number, q: number): [number, number] => {
    const u = ku ? uMin + (p - 0.5) / ku : uMin, v = kv ? vMin + (q - 0.5) / kv : vMin;
    const du = u - A[0], dv = v - A[1];
    return [(du * vy - dv * uy) / det, (dv * ux - du * vx) / det];
  };
  // The rest is laid out on the tiles (local/interior.ts), floor by floor: rooms, walls between
  // them, doors in proper frames, and the plan's furniture placed to fit with clear ways through.
  const toTile = (p: number, q: number) => tileOfPlan(p, q);
  const cellOf = (k: number): [number, number] => [Math.min(d.nx - 1, Math.max(0, Math.floor(P(k)))), Math.min(d.ny - 1, Math.max(0, Math.floor(Q(k))))];
  const footprint = (k: number) => k >= 0 && k < N && who[k] === 1;

  // ---- The stairwell: two tiles side by side, the same on every floor. A stair up from a floor
  // stands on one and the stair down from the floor above on the same tile; the flights take the
  // two tiles in turn (local-map version 6).
  const levelsOf = d.floors.map((f) => f.level);
  let stairA = -1, stairB = -1;
  if (d.floors.length > 1) {
    const st = fl.stairs[0] ?? d.floors.find((f) => f.stairs.length)?.stairs[0];
    const [sx, sy] = st ? toTile(st.i + st.w / 2, st.j + st.h / 2) : toTile(d.nx / 2, d.ny / 2);
    // Both tiles floor with all their neighbours in the building, so that every floor can wall round them.
    const roomy = (k: number) => {
      if (kind[k] !== B_FLOOR) return false;
      const x = k % w, y = Math.floor(k / w);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h || !footprint(yy * w + xx)) return false;
      }
      return true;
    };
    let bd = Infinity;
    for (let k = 0; k < N; k++) {
      if (!roomy(k)) continue;
      const x = k % w, y = Math.floor(k / w);
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h || !roomy(yy * w + xx)) continue;
        const dd = (x - sx) * (x - sx) + (y - sy) * (y - sy) + 0.5 * ((xx - sx) * (xx - sx) + (yy - sy) * (yy - sy));
        if (dd < bd) {
          bd = dd;
          stairA = k;
          stairB = yy * w + xx;
        }
      }
    }
  }
  const ladder = (fl.stairs[0] ?? d.floors.find((f) => f.stairs.length)?.stairs[0])?.kind === 'ladder';
  const UP = O(ladder ? 'ladder_up' : 'stairs_up'), DOWN = O(ladder ? 'ladder_down' : 'stairs_down');
  /** A floor's stairs: up from the tile its flights take in turn, down from the other. */
  const stairsOf = (l: number): { k: number; id: number }[] => {
    if (stairA < 0) return [];
    const out: { k: number; id: number }[] = [];
    const even = ((l % 2) + 2) % 2 === 0;
    if (levelsOf.includes(l + 1)) out.push({ k: even ? stairA : stairB, id: UP });
    if (levelsOf.includes(l - 1)) out.push({ k: even ? stairB : stairA, id: DOWN });
    return out;
  };

  const streetD2 = (k: number) => {
    let dd = Infinity;
    for (const st of streets) for (let i = 0; i + 3 < st.length; i += 2) dd = Math.min(dd, segDist2(cx(k), cy(k), st[i], st[i + 1], st[i + 2], st[i + 3]));
    return dd;
  };
  const blocked = (k: number) => {
    // A gap closed in by the houses, which no one could reach (local/pockets.ts).
    if (lp.closed?.has(`${bx0 + (k % w)},${by0 + Math.floor(k / w)}`)) return true;
    // Within the thing's reach of the tile, or on the tile itself.
    const px = cx(k), py = cy(k), m = TILE_M * 0.75;
    for (const b of blockers) {
      const r = b.r + m;
      if (b.poly && pointInPoly(b.xy, px, py)) return true;
      if (b.xy.length === 2) {
        const dx = b.xy[0] - px, dy = b.xy[1] - py;
        if (dx * dx + dy * dy < r * r) return true;
      } else for (let i = 0; i + 3 < b.xy.length; i += 2) if (segDist2(px, py, b.xy[i], b.xy[i + 1], b.xy[i + 2], b.xy[i + 3]) < r * r) return true;
    }
    return false;
  };

  /**
   * Lays out one floor of the plan on its shell (local/interior.ts). A home (a cottage, a town
   * house...) is planned on the tiles themselves (local/home-layout.ts): its rooms, doors and
   * furniture; then its names are the floor's own (`names`).
   */
  const groundLevel = d.floors[d.ground].level;
  const upstairs = d.floors.some((x) => x.level > groundLevel && !/attic|garret|loft/i.test(x.name));
  const layFloor = (f: typeof fl, shell: Uint8Array, whoF: Uint8Array, roomF: Int16Array, upper: boolean): ReturnType<typeof layInterior> & { names?: string[] } => {
    const homeIn: HomeInput = {
      w, h, kind: shell, label: d.label, upstairs, seed: hashString(`${d.id}#home#${f.level}`), streetD2,
      floor: !upper ? 'ground' : f.level < groundLevel ? 'cellar' : /attic|garret|loft/i.test(f.name) ? 'attic' : 'upper',
    };
    // Homes, and inns, taverns and mansions (local/large-layout.ts), are planned on the tiles.
    const home = planHome(homeIn) ?? planLarge(homeIn);
    if (home) {
      const out = layInterior({
        w, h, kind: shell, who: whoF, room: home.room, openings: home.openings, pieces: home.pieces, stairs: [], pinned: stairsOf(f.level), upper,
        streetD2, blocked: upper ? undefined : blocked,
        idOf: (name) => objectId(name) ?? 0,
        passable: (id) => OBJECT_TILES[id].pass,
      });
      return { ...out, names: home.names };
    }
    const inside = (i: number, j: number) => i >= 0 && j >= 0 && i < d.nx && j < d.ny && (upper ? f.room[j * d.nx + i] >= 0 : d.mask[j * d.nx + i] === 1);
    const openings: PlanOpening[] = [];
    for (const op of f.openings) {
      const i2 = op.side === 'e' ? op.i + 1 : op.i, j2 = op.side === 'e' ? op.j : op.j + 1;
      const inA = inside(op.i, op.j), inB = inside(i2, j2);
      if (!inA && !inB) continue;
      const door = op.kind === 'door' || op.kind === 'entrance';
      const [x, y] = toTile(op.side === 'e' ? op.i + 1 : op.i + 0.5, op.side === 'e' ? op.j + 0.5 : op.j + 1);
      openings.push({ x, y, door, rooms: inA && inB ? [f.room[op.j * d.nx + op.i], f.room[j2 * d.nx + i2]] : undefined });
    }
    const roomAt = (p: number, q: number) => {
      const i = Math.min(d.nx - 1, Math.max(0, Math.floor(p))), j = Math.min(d.ny - 1, Math.max(0, Math.floor(q)));
      return f.room[j * d.nx + i];
    };
    const pieces: PlanPiece[] = f.items.map((it) => {
      const p = (it.x0 + it.x1) / 2, q = (it.y0 + it.y1) / 2, [x, y] = toTile(p, q);
      return { type: ITEM_TILE[it.type] ?? it.type, room: roomAt(p, q), x, y, len: Math.max(1, Math.round(Math.max(it.x1 - it.x0, it.y1 - it.y0))) };
    });
    // Stairs only in the stairwell: a building with no room for one keeps to its ground floor.
    return layInterior({
      w, h, kind: shell, who: whoF, room: roomF, openings, pieces, stairs: [], pinned: stairsOf(f.level), upper,
      streetD2, blocked: upper ? undefined : blocked,
      idOf: (name) => objectId(name) ?? 0,
      passable: (id) => OBJECT_TILES[id].pass,
    });
  };

  // The ground floor.
  for (let k = 0; k < N; k++) {
    if (kind[k] !== B_FLOOR) continue;
    const [i, j] = cellOf(k);
    room[k] = d.mask[j * d.nx + i] ? fl.room[j * d.nx + i] : -1;
  }
  const laid = layFloor(fl, kind, who, room, false);
  kind.set(laid.kind);
  obj.set(laid.obj);
  room.set(laid.room);

  const title = d.title ? `${d.title} (${d.label.toLowerCase()})` : cap(d.label);
  const areas = laid.names ? laid.names.map((n) => `${title}: ${n}`) : fl.rooms.map((r) => `${title}: ${r.name.toLowerCase()}`);
  areas.push(title);

  // The floors above and below (cellars, upper storeys, the attic), each on its own shell: the
  // building's tiles that the floor's plan covers, with the stairwell, walled round.
  const floors: BuildingFloor[] = [];
  if (stairA >= 0) {
    for (const f of d.floors) {
      if (f.level === d.floors[d.ground].level) continue;
      const region = new Uint8Array(N);
      for (let k = 0; k < N; k++) {
        if (!footprint(k)) continue;
        const [i, j] = cellOf(k);
        if (f.room[j * d.nx + i] >= 0) region[k] = 1;
      }
      for (const st of stairsOf(f.level)) {
        const x = st.k % w, y = Math.floor(st.k / w);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) region[(y + dy) * w + x + dx] = 1;
      }
      const shell = new Uint8Array(N), whoF = new Uint8Array(N), roomF = new Int16Array(N).fill(-1);
      for (let k = 0; k < N; k++) {
        // Beyond the floor but within the building (under the roof's slope), as a neighbour's.
        whoF[k] = region[k] ? 1 : who[k] === 0 ? 0 : 2;
        if (!region[k]) continue;
        const x = k % w, y = Math.floor(k / w);
        let edge = false;
        for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1 && !edge; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h || !region[yy * w + xx]) edge = true;
        }
        shell[k] = edge ? B_WALL : B_FLOOR;
        if (!edge) {
          const [i, j] = cellOf(k);
          roomF[k] = f.room[j * d.nx + i];
        }
      }
      // A floor whose stairs could not be kept is left out (and those above it with it).
      if (stairsOf(f.level).some((st) => shell[st.k] !== B_FLOOR)) continue;
      const out = layFloor(f, shell, whoF, roomF, true);
      const label = `${title}, ${f.name.toLowerCase()}`;
      floors.push({
        l: f.level - d.floors[d.ground].level, kind: out.kind, obj: out.obj, room: out.room,
        floor: G(SURFACE[f.surface] ?? 'floor_boards'), areas: [...(out.names ?? f.rooms.map((r) => r.name.toLowerCase())).map((n) => `${label}: ${n}`), label],
      });
    }
  }
  const mat = d.style?.wall ?? 'timber';
  const mid = lw.tileLL(bx0 + w / 2, by0 + h / 2);
  const floorM = Math.round(lw.towns.sampler.height(mid[0], mid[1], 0.004));
  return {
    order, x0: bx0, y0: by0, w, h, kind, obj, room, floors,
    floor: G(SURFACE[fl.surface] ?? 'floor_boards'), wall: O(`wall_${mat}`), areas,
    floorM, roof: roofOf(lw, f, d.storeys, d.storeyH, floorM, bx0, by0, w, h, kind, mid),
  };
}

/** A building's roof over the tiles it stands on (local/roofs.ts). */
export function roofOf(lw: LocalWorld, f: PlanFeature, storeys: number, storeyH: number, floorM: number, bx0: number, by0: number, w: number, h: number, kind: Uint8Array, mid: number[]): Roof | null {
  const p = f.properties;
  // The covered tiles' own box.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let k = 0; k < w * h; k++) {
    if (kind[k] === B_OUT) continue;
    const x = k % w, y = Math.floor(k / w);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  if (x0 > x1) return null;
  const rw = x1 - x0 + 1, rh = y1 - y0 + 1, cover = new Uint8Array(rw * rh);
  for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) cover[y * rw + x] = kind[(y + y0) * w + x + x0] === B_OUT ? 0 : 1;
  const { raster } = lw.world;
  const ci = Math.min(raster.H - 1, Math.max(0, Math.floor(((90 - mid[1]) / 180) * raster.H))) * raster.W + ((Math.floor(((mid[0] + 180) / 360) * raster.W) % raster.W) + raster.W) % raster.W;
  const k = roofKind({
    id: String(p.bid), use: typeof p.use === 'string' ? p.use : undefined, role: typeof p.role === 'string' ? p.role : undefined,
    ctx: String(p.ctx ?? ''), tier: String(p.tier ?? ''), koppen: raster.koppen[ci], storeys, storeyH, burrow: !!p.burrow,
    tree: typeof p.tree === 'string' ? p.tree : undefined,
  });
  return {
    id: String(p.bid), x0: bx0 + x0, y0: by0 + y0, w: rw, h: rh, cover, floorM,
    heightM: Math.max(2.5, storeys * storeyH), storeys, shape: k.shape, material: k.material, ridge: rw >= rh ? 'ew' : 'ns',
  };
}
