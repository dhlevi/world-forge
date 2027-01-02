/**
 * The plan of a settlement that has grown up about a homestead (docs/design/settlements.md, The plan of it), for the view that other towns have
 * (screens/city.ts). No seed made it, so the worker knows nothing of it: it is taken from what stands there, each time it is asked for. The land about
 * is as it was last seen: open, wooded, wet or bare.
 */
import { LocalFrame } from '@worldforge/core/towns/plan';
import { CULTURES } from '@worldforge/core/names/cultures';
import { TILE_M } from '@worldforge/core/local/chunk';
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import { BUILDINGS, HOME_R } from '../../rules/homestead';
import * as V from '../../rules/village';
import type { PlaceKind, SiteInfo, SitePlace } from '../../worker/protocol';
import { steadPeople } from '../../worker/stead-folk';
import { chebXY } from '../../util';
import type { PlaySession } from '../session';
import type { Homestead } from './homestead';

export type Shape = { kind: 'street' | 'cobbles' | 'house' | 'byre' | 'work' | 'burnt' | 'own' | 'camp' | 'garden' | 'field' | 'pen' | 'wall'; x0: number; y0: number; w: number; h: number; id?: string };
/** The land about: cells of so many tiles, by rows from the north-west. `.` open, `t` trees, `w` water, `r` bare rock or sand, `?` not seen. */
export const CELL = 4;
export interface Lie { n: number; cells: string }
export interface VillagePlan { r: number; shapes: Shape[]; lie: Lie | null }

/** What each work is, as a place of a town: and so what is to be had there (screens/place-scene.ts). */
const AS: Record<V.WorkId, [PlaceKind, string?]> = {
  market: ['market'], inn: ['inn', 'inn'], alehouse: ['tavern', 'tavern'], temple: ['temple', 'temple'], smithy: ['shop', 'smithy'], bakehouse: ['shop', 'bakery'], weaver: ['shop', 'tailor'], healer: ['shop', 'apothecary'], hall: ['civic', 'townhall'],
  store: ['civic'], sawpit: ['civic'], landing: ['civic'], quarry: ['civic'], mine: ['civic'], joiner: ['civic'],
};
/** The box of a list of tiles. */
function boxOf(at: [number, number][]): { x0: number; y0: number; w: number; h: number } | null {
  if (!at.length) return null;
  const xs = at.map((p) => p[0]), ys = at.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
  return { x0, y0, w: Math.max(...xs) - x0 + 1, h: Math.max(...ys) - y0 + 1 };
}

export class VillagePlans {
  constructor(private readonly s: PlaySession) {}

  private home(id: string): Homestead | undefined {
    return this.s.homesteads.list.find((h) => this.s.village.marketId(h) === id);
  }
  has(id: string): boolean {
    return !!this.home(id);
  }

  /** The land as it lies, kept where it can be seen. */
  looks(h: Homestead): void {
    const v = this.s.village.of(h), m = this.s.game.map, R = V.reach(V.MOST), n = Math.ceil((2 * R) / CELL);
    if (this.s.game.z !== null) return;
    const out = (v.lie?.n === n ? v.lie.cells : '?'.repeat(n * n)).split('');
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = h.x - R + i * CELL + 2, y = h.y - R + j * CELL + 2;
      if (!m.loaded(x, y)) continue;
      const g = GROUND_TILES[m.groundAt(x, y, null)];
      const tree = [[0, 0], [1, 1], [-1, 1]].some(([a, b]) => m.objectName(x + a, y + b, null).startsWith('tree_'));
      out[j * n + i] = g?.water ? 'w' : tree ? 't' : /rock|scree|gravel|sand|stone/.test(g?.name ?? '') ? 'r' : '.';
    }
    v.lie = { n, cells: out.join('') };
  }

  /** What stands there, in tiles of the map. */
  private stands(h: Homestead): Shape[] {
    const s = this.s, v = s.village.of(h), out: Shape[] = [], half = V.STREETS.half;
    for (const q of v.streets ?? []) if (q.laid) out.push({ kind: q.paved ? 'cobbles' : 'street', ...(q.dir === 'ew' ? { x0: q.x - half, y0: q.y - 1, w: 2 * half + 1, h: 3 } : { x0: q.x - 1, y0: q.y - half, w: 3, h: 2 * half + 1 }) });
    for (const n of s.neighbours.of(h.id)) {
      const p = s.neighbours.plan(n);
      if (!n.built) {
        out.push({ kind: 'camp', x0: n.site.x - 1, y0: n.site.y - 1, w: 3, h: 3, id: n.site.id });
        continue;
      }
      const has = (o: [number, number]) => n.built > 1 || !p.later.has(o.join()), land = p.field.filter(has), beds = land.filter((q) => !p.later.has(q.join())), f = boxOf(land.filter((q) => p.later.has(q.join()))), g = boxOf(beds);
      if (f) out.push({ kind: 'field', ...f });
      if (g) out.push({ kind: 'garden', ...g });
      if (p.pen && n.built > 1) out.push({ kind: 'pen', x0: p.pen[0] - 5, y0: p.pen[1] - 3, w: 11, h: 7 });
      for (const r of p.roofs) {
        const byre = r.id.endsWith(':byre');
        if (!byre || n.built > 1) out.push({ kind: byre ? 'byre' : 'house', x0: r.x0, y0: r.y0, w: r.w, h: r.h, id: n.site.id });
      }
    }
    for (const id of Object.keys(v.works) as V.WorkId[]) {
      const w = v.works[id]!, [W, H] = V.WORKS[id].size;
      if (w.up && w.set) out.push({ kind: w.burnt ? 'burnt' : 'work', x0: w.x, y0: w.y, w: W, h: H, id });
    }
    const tilled = boxOf(s.farms.plots.filter((f) => chebXY(f.x, f.y, h.x, h.y) <= HOME_R).map((f) => [f.x, f.y]));
    if (tilled) out.push({ kind: 'field', ...tilled });
    for (const q of s.homesteads.plans) if (q.home === h.id && q.done && BUILDINGS[q.kind]) out.push({ kind: 'own', x0: q.x0, y0: q.y0, w: BUILDINGS[q.kind].w, h: BUILDINGS[q.kind].h });
    const R = v.walled ? v.wall?.up : undefined;
    if (R) out.push({ kind: 'wall', x0: h.x - R, y0: h.y - R, w: 2 * R + 1, h: 2 * R + 1 });
    return out;
  }
  /** The plan, in metres east and south of its middle. */
  plan(id: string): VillagePlan | null {
    const h = this.home(id);
    if (!h) return null;
    const shapes = this.stands(h).map((q) => ({ ...q, x0: (q.x0 - h.x) * TILE_M, y0: (q.y0 - h.y) * TILE_M, w: q.w * TILE_M, h: q.h * TILE_M }));
    return { r: V.reach(V.MOST) * TILE_M, shapes, lie: this.s.village.of(h).lie ?? null };
  }

  // ---- As a town's view has it ----------------------------------------------------------------------------------------

  site(id: string): SiteInfo | null {
    const h = this.home(id), s = this.s;
    if (!h) return null;
    const v = s.village.of(h), st = s.homeWorld.state(h), land = st.land, [lon, lat] = s.homesteads.lonLat(h), fr = new LocalFrame(lon, lat), ci = land?.culture ?? 0, homes = s.neighbours.of(h.id), name = s.village.name(h), R = V.reach(V.MOST) * TILE_M;
    const at = (x: number, y: number) => {
      const p = fr.toLL([(x - h.x) * TILE_M, -(y - h.y) * TILE_M]);
      return { lon: p[0], lat: p[1] };
    };
    const places: SitePlace[] = [], add = (key: string, kind: PlaceKind, nm: string, x: number, y: number, about: string, role?: string) => places.push({ id: `${id}/${key}`, kind, name: nm[0].toUpperCase() + nm.slice(1), ...at(x, y), quarter: '', about, ...(role ? { role } : {}) });
    // The ways in: the ends of the main street, or by the gates, or the one that people use.
    const main = v.streets?.find((q) => q.main && q.laid), half = V.STREETS.half, wall = v.walled ? v.wall?.up : undefined;
    const ways: [string, number, number][] = wall ? [['north gate', h.x, h.y - wall], ['south gate', h.x, h.y + wall], ['west gate', h.x - wall, h.y], ['east gate', h.x + wall, h.y]]
      : main ? (main.dir === 'ew' ? [['west end', main.x - half, main.y], ['east end', main.x + half, main.y]] : [['north end', main.x, main.y - half], ['south end', main.x, main.y + half]]) : [['way in', h.x, h.y + HOME_R + 4]];
    for (const [w, x, y] of ways) add(w, 'gate', `the ${w}`, x, y, wall ? 'Six paces of no wall. A gate has been agreed to, and not what kind.' : 'Where the place stops, and the country begins.');
    for (const w of s.village.up(h)) {
      const q = v.works[w]!, def = V.WORKS[w], [kind, role] = AS[w];
      if (q.set) add(w, kind, `the ${def.name}`, q.x + (def.size[0] >> 1), q.y + def.size[1], def.about, role);
    }
    add('own', 'home', h.name, h.x, h.y + 2, 'Yours. It was here first, as you have mentioned.');
    for (const n of homes) {
      const p = s.neighbours.plan(n), head = steadPeople(s.o.settings.seed, p, n.culture, s.game.time)[0];
      add(n.site.id, 'home', `${head.name}'s ${n.built ? 'house' : 'tent'}`, ...(n.built ? p.house.door : ([n.site.x, n.site.y] as [number, number])), `${head.name}, ${head.trade}${n.site.kind === 'farm' ? ', who farms here' : ''}, and household.`);
    }
    const board = (['hall', 'market', 'alehouse'] as const).map((w) => places.find((p) => p.id === `${id}/${w}`)).find(Boolean), people = homes.length * 4 + 1;
    return {
      id, name, tier: v.town ? 'town' : 'village', ...(v.village ? {} : { kindName: 'Hamlet' }), population: people, lon, lat, coreM: R * 0.5, radiusM: R, walls: !!v.walled, culture: CULTURES[ci]?.name, cultureIndex: ci,
      boards: board ? [{ lon: board.lon, lat: board.lat }] : [], quarters: [], places, walk: this.walk(id),
    };
  }
  /** Where one can walk: about what is built, and sooner by the streets. */
  private walk(id: string): SiteInfo['walk'] {
    const p = this.plan(id)!, cell = 2, n = Math.ceil((2 * p.r) / cell), data = new Uint8Array(n * n), put = (q: { x0: number; y0: number; w: number; h: number }, k: number) => {
      for (let y = Math.max(0, Math.floor((p.r - q.y0 - q.h) / cell)); y <= Math.min(n - 1, Math.floor((p.r - q.y0) / cell)); y++) for (let x = Math.max(0, Math.floor((q.x0 + p.r) / cell)); x <= Math.min(n - 1, Math.floor((q.x0 + q.w + p.r) / cell)); x++) {
        const cx = (x + 0.5) * cell - p.r, cy = p.r - (y + 0.5) * cell;
        if (cx >= q.x0 && cx < q.x0 + q.w && cy >= q.y0 && cy < q.y0 + q.h) data[y * n + x] = k;
      }
    };
    const c = CELL * TILE_M;
    if (p.lie) for (let j = 0; j < p.lie.n; j++) for (let i = 0; i < p.lie.n; i++) if (p.lie.cells[j * p.lie.n + i] === 'w') put({ x0: i * c - p.r, y0: j * c - p.r, w: c, h: c }, 1);
    for (const q of p.shapes) if (/street|cobbles/.test(q.kind)) put(q, 2);
    for (const q of p.shapes) if (/house|byre|work|own/.test(q.kind)) put(q, 1);
    return { cell, w: n, h: n, x0: -p.r, y0: -p.r, data };
  }
}
