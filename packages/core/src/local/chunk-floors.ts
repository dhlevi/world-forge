/**
 * The floors above and below the ground of a chunk (local/chunk.ts, `makeChunk`): level by level, as
 * the ground floors were laid (interiors first, an older building keeping its rooms where two meet;
 * then walls, then doors and windows), the cities of the deep on their caverns, the levels of
 * caves, dungeons and delves, the air over a city of the deep, the wild ground about the caverns
 * and the tunnels of the deep. Split from `makeChunk` (architecture review, 18 December 2026); the
 * local hash checks it lays the same.
 */
import { G, O } from './tiles';
import { deepCave } from '../towns/deep-towns';
import { layWild, wildNear } from './deep-wild';
import { layTunnels } from './tunnels';
import type { UnderWorld } from './chunk-under';
import { B_DOOR, B_DOORWAY, B_FLOOR, B_OUT, B_WALL, B_WINDOW, CHUNK, LEVEL_M, TILE_M, type BuildingRaster } from './chunk-shared';
import type { ChunkLayer, LocalWorld } from './chunk';

/** What the floors take from the chunk being made. */
export interface FloorsCtx {
  cx: number;
  cy: number;
  tx0: number;
  ty0: number;
  N: number;
  areaOf: (s: string) => number;
  /** The buildings of the plans in the chunk, as rastered. */
  brs: BuildingRaster[];
  /** The caves, dungeons and delves about it. */
  unders: ReturnType<UnderWorld['undersNear']>;
  /** Each tile of a building in the chunk, with its index in the building's raster. */
  each: (br: BuildingRaster, fn: (k: number, bk: number) => void) => void;
}

export function layFloors(w: LocalWorld, k: FloorsCtx): ChunkLayer[] {
  const { cx, cy, tx0, ty0, N, areaOf, brs, unders, each } = k;
    // ---- The floors above and below the ground, level by level, as the ground floors were laid:
    // interiors first (an older building keeps its rooms where two meet), then walls, then
    // doors and windows.
    const byZ = new Map<number, ChunkLayer>();
    const layerAt = (z: number) => {
      let l = byZ.get(z);
      if (!l) byZ.set(z, (l = { z, ground: new Uint8Array(N), object: new Uint8Array(N), area: new Uint16Array(N) }));
      return l;
    };
    const lowner = new Map<number, Int32Array>();
    const ownerAt = (z: number) => {
      let o = lowner.get(z);
      if (!o) lowner.set(z, (o = new Int32Array(N).fill(-1)));
      return o;
    };
    // The cities of the deep (docs/design/underworld.md, U3): their plans laid on their caverns'
    // floors, at the deep's level; their buildings with the floors below.
    const allBrs = [...brs, ...w.under.layDeepTowns(cx, cy, layerAt, areaOf)];
    for (const pass of [0, 1, 2]) {
      allBrs.forEach((br, bi) => {
        const z0 = Math.floor(br.floorM / LEVEL_M);
        for (const f of br.floors) {
          const z = z0 + f.l;
          each(br, (k, bk) => {
            const t = f.kind[bk];
            if (t === B_OUT) return;
            const L = layerAt(z), own = ownerAt(z);
            if (pass === 0) {
              if (t !== B_FLOOR) return;
              L.ground[k] = f.floor;
              L.object[k] = f.obj[bk];
              L.area[k] = areaOf(f.room[bk] >= 0 ? f.areas[f.room[bk]] : f.areas[f.areas.length - 1]);
              own[k] = bi;
            } else if (pass === 1) {
              if (t === B_FLOOR) return;
              if (f.room[bk] < 0 && own[k] >= 0 && own[k] < bi) return;
              if (own[k] < 0) L.area[k] = areaOf(f.areas[f.areas.length - 1]);
              L.ground[k] = f.floor;
              L.object[k] = br.wall;
            } else {
              if (t === B_FLOOR || t === B_WALL) return;
              if (f.room[bk] < 0 && own[k] >= 0 && own[k] < bi) return;
              if (t === B_DOOR) L.object[k] = O('door');
              else if (t === B_WINDOW) L.object[k] = O('window');
              else if (t === B_DOORWAY) L.object[k] = 0;
              L.ground[k] = f.floor;
            }
          });
        }
      });
    }
    // The levels of caves, dungeons and delves, where no building's floor is: a place's open floor
    // breaks through another's wall (a delve's tunnels into its districts), never the reverse.
    const wallIds = new Set(['wall_stone', 'wall_brick', 'rock_wall', 'ruin_wall', 'wall_torch'].map((n) => O(n)));
    const dug = new Map<number, Uint8Array>();
    for (const u of unders) for (const pl of u.levels) {
      const xA = Math.max(0, pl.x0 - tx0), xB = Math.min(CHUNK, pl.x0 + pl.w - tx0);
      const yA = Math.max(0, pl.y0 - ty0), yB = Math.min(CHUNK, pl.y0 + pl.h - ty0);
      if (xA >= xB || yA >= yB) continue;
      for (let y = yA; y < yB; y++) for (let x = xA; x < xB; x++) {
        const q = (y + ty0 - pl.y0) * pl.w + (x + tx0 - pl.x0);
        if (!pl.ground[q]) continue;
        const k = y * CHUNK + x, L = layerAt(pl.z);
        let d = dug.get(pl.z);
        if (!d) dug.set(pl.z, (d = new Uint8Array(N)));
        if (L.ground[k] && !(d[k] && wallIds.has(L.object[k]) && !wallIds.has(pl.object[q]))) continue;
        L.ground[k] = pl.ground[q];
        L.object[k] = pl.object[q];
        L.area[k] = pl.area[q] >= 0 ? areaOf(pl.areas[pl.area[q]]) : 0;
        d[k] = 1;
      }
    }
    // Over a city of the deep (U11): open air above its streets and squares, three levels up, so
    // that from its upper floors and its towers the streets are seen below.
    const airG = G('air'), rockO = O('rock_wall');
    for (const s of w.under.deepTownsAt(cx, cy)) {
      const z = s.deep!.z, base = layerAt(z), inCave = deepCave(s), [sx, sy] = w.tileAt(s.lon, s.lat);
      for (let k = 0; k < N; k++) {
        if (!base.ground[k] || base.object[k] === rockO) continue;
        const x = tx0 + (k % CHUNK), y = ty0 + Math.floor(k / CHUNK);
        if (!inCave([(x - sx + 0.5) * TILE_M, -(y - sy + 0.5) * TILE_M])) continue;
        for (let lv = z + 1; lv <= z + 3; lv++) {
          const A = layerAt(lv);
          if (A.ground[k]) break;
          A.ground[k] = airG;
          A.area[k] = base.area[k];
        }
      }
    }
    // The wild ground about the caverns of the deep (U10), where nothing is laid yet, on its levels (U11).
    const dugAt = (z: number) => {
      let d = dug.get(z);
      if (!d) dug.set(z, (d = new Uint8Array(N)));
      return d;
    };
    for (const wc of w.under.wildCaves()) {
      if (!wildNear(wc, cx, cy)) continue;
      layWild(wc, cx, cy, layerAt, dugAt, areaOf(wc.title));
    }
    // The tunnels of the deep, end to end at their levels, opening into the caverns and stops they reach.
    const uw = w.world.raster.underworld;
    if (uw) layTunnels(uw, [...w.under.tunnelLineMap().values(), ...w.under.branchLines()], cx, cy, layerAt, (z) => dug.get(z), areaOf, wallIds);
  return [...byZ.values()].sort((a, b) => a.z - b.z);
}
