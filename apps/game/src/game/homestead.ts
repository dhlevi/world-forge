/**
 * Homesteads (docs/design/homestead.md, H2; the user's design, 21 December 2026): a home of one's own
 * staked out in the wild, and its buildings planned, hauled for and built, as in UnReal World.
 *
 * - **Staking** a homestead: in the wild, out of any town's bounds, and well apart from another of the
 *   wanderer's. Its ground is the tiles about its heart; it is marked on the travel map. A drying
 *   rack or a tanning frame may be put up there as at a camp.
 * - **Planning** a building on the homestead's ground: its footprint laid out about a tile (its door
 *   on the side toward the wanderer), the ground cleared of stumps and brush (trees must be felled
 *   first) and marked bare.
 * - **Hauling:** the materials are brought and set down on the footprint or beside it (logs are
 *   carried in both arms). The plan says what is there, and what is still wanted.
 * - **Building:** work of some hours at a time (the skill's check each time), with one of the right
 *   tools; better tools, skill and helpers (those following the wanderer) make it go faster. The
 *   materials are used as the work goes, the walls rise as it goes, and at the last the door is
 *   hung, the floor laid and the roof put on. The work stops when what it needs next is not there.
 *
 * - **Stage H3:** stone huts and mud-brick huts as well as log cabins, each in three sizes (chosen in a
 *   window: screens/homestead.ts); furniture and hearths in the houses built (game/home-pieces.ts);
 *   and hands hired in the towns, who help beside the wanderer or work on alone (game/hands.ts).
 *
 * Proposed numbers, to tune in play (rules/homestead.ts).
 */
import { TILE_M } from '@worldforge/core/local/chunk';
import { GROUND_TILES, OBJECT_TILES, objectId, G } from '@worldforge/core/local/tiles';
import type { Roof } from '@worldforge/core/local/roofs';
import { check } from '../actors/checks';
import { Skills } from '../actors/components/index';
import { Health } from '../actors/health';
import { Inventory } from '../actors/items/inventory';
import { ownWeight, type Item } from '../actors/items/item';
import { altsOf, BUILDINGS, CLEAR_MIN, DOORWAY_H, DOORWAY_TOOLS, HAND_HAUL, HAND_HOURS, HELPER, HELPERS_MOST, HOME_APART_M, HOME_R, LAYOUT_MIN, needsOf, reachable, SESSION_H, skillPace, usedBy, type BuildingKind } from '../rules/homestead';
import { bearing, cap, chebXY, compassWord } from '../util';
import type { Resident } from '../world/population';
import { townAt } from './camp';
import type { TileAction } from './field/fieldcraft';
import { HomePieces, type Piece } from './home-pieces';
import { materialName, needWords, skillWord, toolWords } from './homestead-words';
import type { PlaySession } from './session';
import { NOTICE_COST } from '../rules/home-world';

export interface Homestead {
  id: string;
  name: string;
  x: number;
  y: number;
  founded: number;
  visited?: number;
}

export interface BuildPlan {
  id: string;
  home: string;
  kind: string;
  x0: number;
  y0: number;
  door: [number, number];
  /** The share of the work done (0 to 1), the materials used so far, and when it was finished. */
  progress: number;
  used: Record<string, number>;
  done?: number;
}

export interface HomesteadSave {
  homes?: Homestead[];
  plans?: BuildPlan[];
  pieces?: Piece[];
}

/** What may be cleared from a footprint as it is laid out. */
const CLEARABLE = new Set(['none', 'tall_grass', 'flowers', 'stones', 'stump', 'bush', 'scrub', 'ferns', 'fire_out', 'twigs', 'pebbles']);

/** The skill menu tells the way to a homestead within so many km. */
const WHERE_KM = 5;

export class Homesteads {
  static readonly IDS_PREFIX = 'home:';
  list: Homestead[] = [];
  plans: BuildPlan[] = [];

  /** Furniture and hearths (H3). */
  readonly pieces: HomePieces;
  /** The wanderer is at the work now: the hands beside them are counted in it, not apart (game/hands.ts). */
  working = false;

  constructor(private readonly s: PlaySession) {
    this.pieces = new HomePieces(s, this);
  }

  private get g() {
    return this.s.game;
  }

  private obj(x: number, y: number): string {
    return OBJECT_TILES[this.g.map.objectAt(x, y, null)]?.name ?? 'none';
  }

  /** The homestead whose ground a tile is on (on the surface), if any. */
  at(x: number, y: number): Homestead | undefined {
    if (this.g.z !== null) return undefined;
    return this.list.find((h) => chebXY(h.x, h.y, x, y) <= HOME_R);
  }

  /** Where a homestead is in the world. */
  lonLat(h: Pick<Homestead, 'x' | 'y'>): [number, number] {
    const [lon, lat] = this.s.travel.frame.toLL([(h.x + 0.5) * TILE_M, -(h.y + 0.5) * TILE_M]);
    return [lon, lat];
  }

  /** The plan whose footprint (or the ring about it) a tile is on. */
  planAt(x: number, y: number): BuildPlan | undefined {
    return this.plans.find((p) => {
      const k = BUILDINGS[p.kind];
      return k && x >= p.x0 - 1 && x <= p.x0 + k.w && y >= p.y0 - 1 && y <= p.y0 + k.h;
    });
  }

  /** The name of the building being built whose site a tile is at (its footprint, or the ring about it), if any. */
  siteName(x: number, y: number): string | null {
    const p = this.planAt(x, y);
    return p && !p.done ? BUILDINGS[p.kind].name : null;
  }

  /** The built house whose floor a tile is (its walls and doorway left out), if any. */
  houseAt(x: number, y: number): BuildPlan | undefined {
    if (this.g.z !== null) return undefined;
    return this.plans.find((p) => {
      const k = BUILDINGS[p.kind];
      return !!p.done && !!k && x > p.x0 && x < p.x0 + k.w - 1 && y > p.y0 && y < p.y0 + k.h - 1 && !!GROUND_TILES[this.g.map.ground(x, y)]?.name.startsWith('floor_');
    });
  }

  /** Whether a tile lies within the walls of a building of the wanderer's. */
  within(x: number, y: number): boolean {
    return this.plans.some((p) => p.done && x >= p.x0 && y >= p.y0 && x < p.x0 + BUILDINGS[p.kind].w && y < p.y0 + BUILDINGS[p.kind].h);
  }

  /** The wanderer steps off a tile of a house where something is set up, onto its nearest bare floor. */
  stepInside(p: BuildPlan, x: number, y: number): void {
    const g = this.g, k = BUILDINGS[p.kind];
    const free = this.tiles(k, p.x0, p.y0).filter(([a, b]) => a > p.x0 && a < p.x0 + k.w - 1 && b > p.y0 && b < p.y0 + k.h - 1 && (a !== x || b !== y) && g.map.passable(a, b) && !this.s.people.at(a, b, null));
    const to = free.sort((a, b) => chebXY(a[0], a[1], x, y) - chebXY(b[0], b[1], x, y))[0] ?? p.door;
    [g.px, g.py] = to;
  }

  // ---- A doorway cut through ------------------------------------------------------------------------

  /** Where a doorway could go through a finished house's wall at a tile; and the wall of the house built against it, to be cut too, if there is one. */
  private through(x: number, y: number): { p: BuildPlan; out: [number, number]; also?: [number, number] } | null {
    const within = (p: BuildPlan, a: number, b: number) => a >= p.x0 && b >= p.y0 && a < p.x0 + BUILDINGS[p.kind].w && b < p.y0 + BUILDINGS[p.kind].h;
    const p = this.plans.find((o) => o.done && within(o, x, y));
    if (!p || !this.obj(x, y).startsWith('wall_') || this.pieces.at(x, y)) return null;
    const { w, h } = BUILDINGS[p.kind], ex = x === p.x0 ? -1 : x === p.x0 + w - 1 ? 1 : 0, ey = y === p.y0 ? -1 : y === p.y0 + h - 1 ? 1 : 0;
    // (Not at a corner.)
    if (!!ex === !!ey) return null;
    const out: [number, number] = [x + ex, y + ey], q = this.plans.find((o) => o !== p && o.done && within(o, out[0], out[1]));
    if (!q) return { p, out };
    return this.obj(out[0], out[1]).startsWith('wall_') && this.houseAt(out[0] + ex, out[1] + ey) === q ? { p, out: [out[0] + ex, out[1] + ey], also: out } : null;
  }
  private doorTool(): number | null {
    const have = new Set((this.s.player?.get(Inventory)?.d.items ?? []).map((i) => i.def));
    return DOORWAY_TOOLS.find(([id]) => have.has(id))?.[1] ?? null;
  }
  private whyNoDoorway(x: number, y: number): string | null {
    const t = this.through(x, y), g = this.g;
    if (!t) return 'Not here.';
    if (!this.doorTool()) return `You need ${toolWords(DOORWAY_TOOLS)}.`;
    if ((this.s.player?.get(Inventory)?.d.items ?? []).reduce((n, i) => n + (i.def === 'plank' ? i.qty : 0), 0) < 2) return 'It wants two planks for the door, carried.';
    const step = t.also ? 2 : 1, dx = (t.out[0] - x) / step, dy = (t.out[1] - y) / step;
    return g.map.passableAt(x - dx, y - dy, null) && g.map.passableAt(t.out[0], t.out[1], null) ? null : 'There is something standing against the wall there.';
  }
  private async doorway(x: number, y: number): Promise<string> {
    const why = this.whyNoDoorway(x, y);
    if (why) return why;
    const g = this.g, k = BUILDINGS[this.through(x, y)!.p.kind], pace = skillPace(this.s.player?.get(Skills)?.effective(k.skill) ?? 0);
    const r = await this.s.field.work(Math.round((DOORWAY_H * 3600 * this.doorTool()!) / pace), 'Cutting a doorway', { key: `doorway:${x},${y}` });
    if (!r.done) return '';
    const late = this.whyNoDoorway(x, y), t = this.through(x, y);
    if (late || !t) return late ?? '';
    const inv = this.s.player!.need(Inventory);
    let n = 2;
    for (const it of inv.d.items.filter((i) => i.def === 'plank')) {
      const take = Math.min(n, it.qty);
      if (!take) break;
      n -= take;
      if (take >= it.qty) inv.drop(it.uid);
      else it.qty -= take;
    }
    g.map.setObject(x, y, objectId('door')!);
    g.map.setGroundKept(x, y, G(k.floor));
    if (t.also) {
      g.map.setObject(t.also[0], t.also[1], 0);
      g.map.setGroundKept(t.also[0], t.also[1], G(k.floor));
    }
    this.s.stock.dirty = true;
    this.s.player!.changed();
    g.refresh();
    return `You cut through ${t.also ? 'both walls' : 'the wall'}, square the opening, and hang a door in it${t.also ? ': the two houses are one' : ''}.`;
  }

  // ---- Staking ------------------------------------------------------------------------------------

  /** Why a homestead cannot be staked here, or null. */
  whyNoStake(x: number, y: number): string | null {
    const g = this.g;
    if (this.s.state.mode !== 'local' || g.z !== null) return 'A homestead is staked out on open ground, under the sky.';
    if (townAt(g, x, y)) return 'Not within the bounds of a town.';
    const gr = GROUND_TILES[g.map.ground(x, y)];
    if (!gr || gr.water || !g.map.passable(x, y)) return 'Not here.';
    if (this.list.some((h) => Math.hypot(h.x - x, h.y - y) * TILE_M < HOME_APART_M)) return 'You have a homestead near enough already.';
    if (this.s.neighbours.byAnother(x, y)) return 'Another\'s homestead stands close by: this is their ground.';
    return null;
  }

  stake(x: number, y: number): string {
    const why = this.whyNoStake(x, y);
    if (why) return why;
    const g = this.g;
    const h: Homestead = { id: `h${Math.floor(g.time).toString(36)}${this.list.length}`, name: 'your homestead', x, y, founded: g.time, visited: g.time };
    this.list.push(h);
    // What still stands here of a homestead given up is this one's.
    for (const p of [...this.plans, ...this.s.homeWorks.list]) {
      const [px, py] = 'x0' in p ? [p.x0, p.y0] : [p.x, p.y];
      if (!this.list.some((o) => o.id === p.home) && chebXY(px, py, x, y) <= HOME_R) p.home = h.id;
    }
    // And those who came to live by it are its neighbours.
    for (const n of this.s.neighbours.list) if (!this.list.some((o) => o.id === n.home) && chebXY(n.site.x, n.site.y, x, y) <= HOME_R * 5) n.home = h.id;
    g.time += 15 * 60;
    g.refresh();
    return `You pace out the ground and drive in a post with a rag tied to it: here is your homestead, ${HOME_R} paces about. Plan what you will build on it (the skill menu, anywhere on its ground), and bring the materials.`;
  }

  /** Why a homestead cannot be given up, or null. */
  whyNoGiveUp(h: Homestead): string | null {
    return this.s.stock.list.some((b) => b.home === h.id) ? 'You keep beasts here: lead them away or sell them first.' : null;
  }

  /** Gives up a homestead: its mark taken up, its unbuilt plans let go, its hired hands sent home. What is built stands. */
  giveUp(h: Homestead): string {
    const why = this.whyNoGiveUp(h);
    if (why) return why;
    this.list = this.list.filter((o) => o !== h);
    this.plans = this.plans.filter((p) => p.home !== h.id || p.done);
    this.s.hands.released(h.id);
    this.g.refresh();
    return 'You pull up the post: this is your homestead no longer. What you built here stands.';
  }

  /** Gives up a building planned or begun. */
  giveUpPlan(p: BuildPlan): string {
    this.plans = this.plans.filter((o) => o !== p);
    this.g.refresh();
    return `You give up the ${BUILDINGS[p.kind].name}${p.progress > 0 ? '. What you built of it stands' : ', and pull up its pegs'}.`;
  }

  // ---- What is seen of it on the map --------------------------------------------------------------

  /** The posts of the homesteads, and the sites pegged out and not yet built (game/draw/renderer.ts draws them). */
  marks(): { posts: [number, number][]; sites: { x0: number; y0: number; w: number; h: number; door: [number, number] }[] } {
    return {
      posts: this.list.map((h) => [h.x, h.y]),
      sites: this.plans.filter((p) => !p.done).map((p) => ({ x0: p.x0, y0: p.y0, w: BUILDINGS[p.kind].w, h: BUILDINGS[p.kind].h, door: p.door })),
    };
  }

  /** What those marks are, in words, for looking at a tile. */
  markWords(x: number, y: number): string | null {
    if (this.list.some((h) => h.x === x && h.y === y)) return 'The post that marks your homestead.';
    const p = this.plans.find((o) => !o.done && x >= o.x0 && y >= o.y0 && x < o.x0 + BUILDINGS[o.kind].w && y < o.y0 + BUILDINGS[o.kind].h);
    return p ? `Pegged out for your ${BUILDINGS[p.kind].name}${p.door[0] === x && p.door[1] === y ? ': the door will be here' : ''}.` : null;
  }

  /** The way from the wanderer to a tile: "7 paces north-east". */
  private way(x: number, y: number): string {
    const dx = x - this.g.px, dy = y - this.g.py, n = chebXY(x, y, this.g.px, this.g.py);
    return n ? `${n} pace${n === 1 ? '' : 's'} ${compassWord(bearing(dx, -dy), true)}` : 'where you stand';
  }

  /** The nearest tile to one where a building could be laid out as the ground is now, if there is any. */
  nearestFit(kind: string, x: number, y: number): { x: number; y: number; way: string } | null {
    const h = this.at(x, y);
    if (!h) return null;
    const all: [number, number, number][] = [];
    for (let ty = h.y - HOME_R; ty <= h.y + HOME_R; ty++) for (let tx = h.x - HOME_R; tx <= h.x + HOME_R; tx++) all.push([tx, ty, Math.hypot(tx - x, ty - y)]);
    all.sort((a, b) => a[2] - b[2]);
    const hit = all.find(([tx, ty]) => !this.whyNoPlan(kind, tx, ty));
    return hit ? { x: hit[0], y: hit[1], way: this.way(hit[0], hit[1]) } : null;
  }

  /** How a homestead stands in the world, and who lives by it (game/home-world.ts, game/neighbours.ts), for its window. */
  standing(h: Homestead): { lines: string[]; neighbours: string[]; hamlet: string | null } {
    return { lines: this.s.homeWorld.lines(h), neighbours: this.s.neighbours.lines(h, (x, y) => this.way(x, y)), hamlet: this.s.neighbours.hamlet(h.id) };
  }

  /** A homestead's buildings, for its window (screens/homestead.ts). */
  overview(h: Homestead): { p: BuildPlan; name: string; about: string; way: string; done: boolean }[] {
    return this.plans.filter((p) => p.home === h.id).map((p) => ({ p, name: cap(BUILDINGS[p.kind].name), about: this.look(p), way: this.way(p.x0 + Math.floor(BUILDINGS[p.kind].w / 2), p.y0 + Math.floor(BUILDINGS[p.kind].h / 2)), done: !!p.done }));
  }

  // ---- Planning -----------------------------------------------------------------------------------

  /** A plan's footprint about a tile, its door toward the wanderer. */
  private layout(k: BuildingKind, x: number, y: number): { x0: number; y0: number; door: [number, number] } {
    const g = this.g, x0 = x - Math.floor(k.w / 2), y0 = y - Math.floor(k.h / 2);
    const dx = g.px - x, dy = g.py - y;
    const door: [number, number] = Math.abs(dx) > Math.abs(dy)
      ? [dx > 0 ? x0 + k.w - 1 : x0, y0 + Math.floor(k.h / 2)]
      : [x0 + Math.floor(k.w / 2), dy >= 0 ? y0 + k.h - 1 : y0];
    return { x0, y0, door };
  }

  /** The tiles of a footprint. */
  private tiles(k: BuildingKind, x0: number, y0: number): [number, number][] {
    const out: [number, number][] = [];
    for (let y = y0; y < y0 + k.h; y++) for (let x = x0; x < x0 + k.w; x++) out.push([x, y]);
    return out;
  }

  /** The wall's tiles, round from the door (the door left out). */
  private walls(k: BuildingKind, p: { x0: number; y0: number; door: [number, number] }): [number, number][] {
    const ring: [number, number][] = [];
    const { x0, y0 } = p, x1 = x0 + k.w - 1, y1 = y0 + k.h - 1;
    for (let x = x0; x <= x1; x++) ring.push([x, y0]);
    for (let y = y0 + 1; y <= y1; y++) ring.push([x1, y]);
    for (let x = x1 - 1; x >= x0; x--) ring.push([x, y1]);
    for (let y = y1 - 1; y > y0; y--) ring.push([x0, y]);
    const i = ring.findIndex(([a, b]) => a === p.door[0] && b === p.door[1]);
    const from = i < 0 ? 0 : i;
    return [...ring.slice(from + 1), ...ring.slice(0, from)];
  }

  /** Why a building of a kind cannot be planned about a tile, or null. */
  whyNoPlan(kind: string, x: number, y: number): string | null {
    const g = this.g, k = BUILDINGS[kind];
    if (!k) return 'No such building.';
    const h = this.at(x, y);
    if (!h) return 'Only on the ground of your homestead.';
    const { x0, y0 } = this.layout(k, x, y);
    for (const [tx, ty] of this.tiles(k, x0, y0)) {
      if (!this.at(tx, ty)) return 'It would run off the homestead\'s ground.';
      if (!g.map.loaded(tx, ty)) return 'Not all of that ground is in view.';
      const gr = GROUND_TILES[g.map.ground(tx, ty)];
      if (!gr || gr.water || gr.name.startsWith('floor_')) return 'The ground there will not do: it must be dry and open.';
      if (this.plans.some((o) => tx >= o.x0 && tx < o.x0 + BUILDINGS[o.kind].w && ty >= o.y0 && ty < o.y0 + BUILDINGS[o.kind].h)) return 'It would stand on another building.';
      const ob = this.obj(tx, ty);
      if (!CLEARABLE.has(ob)) return /tree|trunk/.test(ob) ? 'There are trees standing there: fell them first.' : `There is ${OBJECT_TILES[g.map.objectAt(tx, ty, null)]?.look ?? 'something'} in the way.`;
    }
    return null;
  }

  /** Lays a building out: the ground cleared and marked bare. Returns the words. */
  async plan(kind: string, x: number, y: number): Promise<string> {
    const why = this.whyNoPlan(kind, x, y);
    if (why) return why;
    const g = this.g, k = BUILDINGS[kind], h = this.at(x, y)!;
    const lay = this.layout(k, x, y), tiles = this.tiles(k, lay.x0, lay.y0);
    const clear = tiles.filter(([tx, ty]) => this.obj(tx, ty) !== 'none');
    const r = await this.s.field.work((LAYOUT_MIN + CLEAR_MIN * clear.length) * 60, `Laying out the ${k.name}`);
    if (!r.done) return `You leave off laying out the ${k.name}.`;
    for (const [tx, ty] of clear) g.map.setObject(tx, ty, 0);
    const earth = G('dirt');
    for (const [tx, ty] of tiles) g.map.setGroundKept(tx, ty, earth);
    this.plans.push({ id: `b${Math.floor(g.time).toString(36)}${this.plans.length}`, home: h.id, kind, x0: lay.x0, y0: lay.y0, door: lay.door, progress: 0, used: {} });
    g.refresh();
    return `You stake out the ${k.name}, ${k.w} paces by ${k.h}, its door ${lay.door[1] === lay.y0 ? 'north' : lay.door[1] === lay.y0 + k.h - 1 ? 'south' : lay.door[0] === lay.x0 ? 'west' : 'east'}${clear.length ? `, clearing the ground of ${clear.length === 1 ? 'a stump and brush' : 'stumps and brush'}` : ''}. Bring ${needWords(needsOf(k))} and set them down on it or beside it, then set to work.`;
  }

  // ---- The site ---------------------------------------------------------------------------------

  /** The materials at a plan's site (on its footprint or beside it), by the plan's key for them, not counting the drying or the bound. */
  private atSite(p: BuildPlan): { def: string; x: number; y: number; it: Item }[] {
    const g = this.g, k = BUILDINGS[p.kind], out: { def: string; x: number; y: number; it: Item }[] = [];
    const keys = Object.keys(needsOf(k)), keyOf = (def: string) => keys.find((key) => altsOf(key).includes(def));
    for (let y = p.y0 - 1; y <= p.y0 + k.h; y++) for (let x = p.x0 - 1; x <= p.x0 + k.w; x++) {
      for (const it of g.ground.at(x, y)) {
        const def = !it.loc && it.drying === undefined && !it.quest ? keyOf(it.def) : undefined;
        if (def) out.push({ def, x, y, it });
      }
    }
    return out;
  }

  private siteCounts(p: BuildPlan): Record<string, number> {
    const out: Record<string, number> = {};
    for (const x of this.atSite(p)) out[x.def] = (out[x.def] ?? 0) + x.it.qty;
    return out;
  }

  /** What a plan has and wants, in words. */
  look(p: BuildPlan): string {
    const k = BUILDINGS[p.kind], at = this.siteCounts(p), need = needsOf(k);
    if (p.done) return `Your ${k.name}, built.`;
    const parts = Object.entries(need).map(([id, n]) => {
      const used = p.used[id] ?? 0, here = at[id] ?? 0;
      return `${materialName(id, 2)}: ${used} used, ${here} at the site, of ${n}`;
    });
    const phase = k.phases.find((ph) => p.progress < ph.upTo) ?? k.phases[k.phases.length - 1];
    return `The ${k.name}: ${Math.round(p.progress * 100)} in 100 done; now ${phase.what}. ${parts.join('; ')}. (About ${Math.ceil((1 - p.progress) * k.hours)} hours of work left, alone and with the right tools.)`;
  }

  /** The tool the wanderer works with for a kind, and how slow it is; null if none. */
  private tool(k: BuildingKind): [string, number] | null {
    const have = new Set((this.s.player?.get(Inventory)?.d.items ?? []).map((i) => i.def));
    return k.tools.find(([id]) => have.has(id)) ?? (k.bare ? ['', k.bare] : null);
  }

  /** Those helping (following the wanderer, close by; and the hands hired for the homestead, who add the more at their own craft: game/hands.ts). */
  helpers(p: BuildPlan): number {
    const k = BUILDINGS[p.kind], cx = p.x0 + k.w / 2, cy = p.y0 + k.h / 2;
    return this.helping(p, cx, cy).length;
  }

  private helping(p: BuildPlan, cx: number, cy: number): Resident[] {
    const reach = (r: Resident) => (r.kept === 'follow' ? 8 : r.kept && this.s.hands.has(r.p.id) && this.s.hands.home(r.p.id) === p.home ? HOME_R : 0);
    return [...this.s.people.all()].filter((r) => r.present && !r.fight && !r.plight && Math.hypot(r.x - cx, r.y - cy) <= reach(r)).slice(0, HELPERS_MOST);
  }

  /** How fast the work goes now (shares of the work an hour). */
  pace(p: BuildPlan): number {
    const k = BUILDINGS[p.kind], t = this.tool(k);
    if (!t) return 0;
    const have = new Set((this.s.player?.get(Inventory)?.d.items ?? []).map((i) => i.def));
    const speed = k.speed.reduce((f, [id, m]) => (have.has(id) ? f * m : f), 1);
    const skill = this.s.player?.get(Skills)?.effective(k.skill) ?? 0;
    const help = this.helping(p, p.x0 + k.w / 2, p.y0 + k.h / 2).reduce((t2, r) => t2 + (this.s.hands.share(r.p.id, k.skill) ?? HELPER), 0);
    return (skillPace(skill) * (1 + help)) / (k.hours * t[1] * speed);
  }

  /** Why the work cannot go on now, or null. */
  whyNoWork(p: BuildPlan): string | null {
    const k = BUILDINGS[p.kind];
    if (p.done) return 'It is built.';
    if (!this.tool(k)) return `You need ${toolWords(k.tools)} for the work.`;
    const has = this.has(p);
    if (reachable(k, has) <= p.progress + 1e-6) return this.wanting(p, has);
    return null;
  }

  /** Materials used and at the site. */
  private has(p: BuildPlan): Record<string, number> {
    const at = this.siteCounts(p), out: Record<string, number> = {};
    for (const id of Object.keys(needsOf(BUILDINGS[p.kind]))) out[id] = (p.used[id] ?? 0) + (at[id] ?? 0);
    return out;
  }

  /** What is wanted next, in words. */
  private wanting(p: BuildPlan, has: Record<string, number>): string {
    const k = BUILDINGS[p.kind], phase = k.phases.find((ph) => p.progress < ph.upTo - 1e-9) ?? k.phases[k.phases.length - 1];
    const short = Object.entries(phase.needs).filter(([id]) => usedBy(k, id, phase.upTo) > (has[id] ?? 0)).map(([id]) => `${materialName(id, 2)} (${has[id] ?? 0} of ${usedBy(k, id, phase.upTo)})`);
    return `There is nothing at the site to go on with: bring more ${short.join(' and ')} for ${phase.what}, and set them down on it or beside it.`;
  }

  /** Works on a building for a spell (up to SESSION_H hours, or what the materials allow). Returns the words. */
  async work(p: BuildPlan): Promise<string> {
    const why = this.whyNoWork(p);
    if (why) return why;
    const g = this.g, a = this.s.player!, k = BUILDINGS[p.kind];
    const pace = this.pace(p), most = reachable(k, this.has(p));
    const target = Math.min(most, p.progress + pace * SESSION_H, 1);
    const hours = (target - p.progress) / pace;
    const t0 = g.time;
    this.working = true;
    const r = await this.s.field.work(Math.max(60, Math.round(hours * 3600)), `Building the ${k.name}`).finally(() => {
      this.working = false;
    });
    const spent = Math.max(0, (r.spent ?? g.time - t0) / 3600);
    const chk = check(a, k.skill, { difficulty: k.dc, now: g.time });
    let gain = Math.min(target - p.progress, spent * pace);
    const said: string[] = [];
    if (chk.grade === 'fine') {
      gain = Math.min(most - p.progress, gain * 1.2);
      said.push('The work goes well.');
    } else if (chk.grade === 'fail') {
      gain *= 0.6;
      said.push('Much of it has to be done again.');
    } else if (chk.grade === 'fumble') {
      gain *= 0.4;
      a.get(Health)?.hurt({ kind: 'bruise', sev: 3, part: 'arms', cause: 'an accident at the building', now: g.time });
      said.push(k.mishap);
    }
    if (this.advance(p, gain)) {
      said.push(`The ${k.name} is built: the door hung, the floor beaten, the roof on. It is yours.`);
    } else {
      const next = this.whyNoWork(p);
      said.push(`${Math.round(p.progress * 100)} in 100 of the ${k.name} is done.${next && !/It is built/.test(next) ? ` ${next}` : ''}`);
    }
    a.changed();
    g.refresh();
    return `${r.done ? '' : 'You leave off. '}${said.join(' ')}`;
  }

  /** The work gone on by so much: the materials used, the walls risen, and the last of it done. Returns whether it is built. */
  private advance(p: BuildPlan, gain: number): boolean {
    const was = p.progress;
    p.progress = Math.min(1, p.progress + gain);
    this.consume(p);
    this.raise(p, was);
    if (p.progress < 1 - 1e-6) return false;
    p.progress = 1;
    this.finish(p);
    return true;
  }

  /**
   * Hands left at a homestead at their work (game/hands.ts), for so many hours gone by: HAND_HOURS of
   * each day, with their own tools, on the first building there not done, as far as the materials
   * at its site allow. `shares`: what each adds, by the skill of the work. Returns what they did, if it is worth telling.
   */
  handsWork(homeId: string, hours: number, shares: (skill: string) => number, hands = 1): string | null {
    const p = this.plans.find((x) => x.home === homeId && !x.done);
    if (!p) return null;
    // First they fetch what lies about the homestead that the building still wants (from play, 22 December 2026).
    const fetched = this.fetch(p, (hours * HAND_HOURS) / 24, hands);
    const k = BUILDINGS[p.kind], most = reachable(k, this.has(p)), gain = Math.min(most - p.progress, ((hours * HAND_HOURS) / 24 - fetched) * (shares(k.skill) / k.hours));
    if (gain <= 1e-9) return null;
    const short = most < 1 && p.progress + gain >= most - 1e-9;
    if (this.advance(p, gain)) return `The ${k.name} is built: your hired hands have hung the door and closed the roof.`;
    this.g.refresh();
    return short ? `Your hired hands have used what there was for the ${k.name}. ${this.wanting(p, this.has(p))}` : null;
  }

  /**
   * Hired hands bring to a building's site what lies loose on the homestead's ground that it still
   * wants (not what is kept in a house, drying, or another's), the nearest first. The hours it took them.
   */
  private fetch(p: BuildPlan, hours: number, hands: number): number {
    const g = this.g, k = BUILDINGS[p.kind], h = this.list.find((x) => x.id === p.home);
    if (!h || hours <= 0) return 0;
    const need = needsOf(k), has = this.has(p), rate = HAND_HAUL * hands;
    const inSite = (x: number, y: number) => x >= p.x0 - 1 && x <= p.x0 + k.w && y >= p.y0 - 1 && y <= p.y0 + k.h;
    const housed = (x: number, y: number) => this.plans.some((o) => o.done && x >= o.x0 && y >= o.y0 && x < o.x0 + BUILDINGS[o.kind].w && y < o.y0 + BUILDINGS[o.kind].h);
    const cx = p.x0 + Math.floor(k.w / 2), cy = p.y0 + Math.floor(k.h / 2), tiles: [number, number][] = [];
    for (let y = h.y - HOME_R; y <= h.y + HOME_R; y++) for (let x = h.x - HOME_R; x <= h.x + HOME_R; x++) if (!inSite(x, y) && !housed(x, y) && g.ground.at(x, y).length) tiles.push([x, y]);
    tiles.sort((a, b) => chebXY(a[0], a[1], cx, cy) - chebXY(b[0], b[1], cx, cy));
    let left = hours;
    for (const [x, y] of tiles) for (const it of [...g.ground.at(x, y)]) {
      if (left <= 0) return hours;
      const key = it.loc || it.owner || it.quest || it.drying !== undefined ? undefined : Object.keys(need).find((q) => altsOf(q).includes(it.def));
      if (!key || (has[key] ?? 0) >= need[key]) continue;
      // (A stack is brought whole: what is over lies at the site for the next.)
      left -= ownWeight(it) / rate;
      has[key] = (has[key] ?? 0) + it.qty;
      g.ground.put(p.door[0], p.door[1], g.ground.take(x, y, it.uid));
    }
    return hours - Math.max(0, left);
  }

  /** Takes from the site what the work done so far has used. */
  private consume(p: BuildPlan): void {
    const g = this.g, k = BUILDINGS[p.kind];
    for (const id of Object.keys(needsOf(k))) {
      let want = usedBy(k, id, p.progress) - (p.used[id] ?? 0);
      for (const x of this.atSite(p)) {
        if (want <= 0) break;
        if (x.def !== id) continue;
        const n = Math.min(want, x.it.qty);
        if (n >= x.it.qty) g.ground.take(x.x, x.y, x.it.uid);
        else x.it.qty -= n;
        want -= n;
        p.used[id] = (p.used[id] ?? 0) + n;
      }
    }
    g.ground.version++;
  }

  /** The walls rise as the first stage of the work goes. */
  private raise(p: BuildPlan, was: number): void {
    const g = this.g, k = BUILDINGS[p.kind], wall = objectId(k.wall);
    if (wall === undefined) return;
    const walls = this.walls(k, p), share = (q: number) => Math.min(1, q / k.phases[0].upTo);
    // One standing where a wall goes steps inside (the doorway is left open until the door is hung).
    if (walls.some(([x, y]) => x === g.px && y === g.py)) {
      g.px = p.x0 + Math.floor(k.w / 2);
      g.py = p.y0 + Math.floor(k.h / 2);
    }
    const from = Math.floor(walls.length * share(was)), to = Math.floor(walls.length * share(p.progress));
    for (const [x, y] of walls.slice(from, to)) {
      // Things lying where a wall goes are set inside.
      const lying = g.ground.at(x, y);
      for (const it of [...lying]) {
        g.ground.take(x, y, it.uid);
        g.ground.put(p.x0 + Math.floor(k.w / 2), p.y0 + Math.floor(k.h / 2), [it]);
      }
      const by = this.s.people.at(x, y, null);
      if (by) this.s.people.setNear(by, g, { x: p.x0 + Math.floor(k.w / 2), y: p.y0 + Math.floor(k.h / 2), z: null }, 0, 3, () => g.dice.random());
      g.map.setObject(x, y, wall);
    }
  }

  /** The last of it: the door, the floor and the roof. */
  private finish(p: BuildPlan): void {
    const g = this.g, k = BUILDINGS[p.kind];
    p.done = g.time;
    for (const [x, y] of this.walls(k, p)) if (this.obj(x, y) === 'none') g.map.setObject(x, y, objectId(k.wall)!);
    g.map.setObject(p.door[0], p.door[1], objectId('door')!);
    const floor = G(k.floor);
    for (let y = p.y0 + 1; y < p.y0 + k.h - 1; y++) for (let x = p.x0 + 1; x < p.x0 + k.w - 1; x++) g.map.setGroundKept(x, y, floor);
    g.map.setGroundKept(p.door[0], p.door[1], floor);
    this.roof(p);
  }

  /** A built building's roof on the map (put back as the map is loaded). */
  private roof(p: BuildPlan): void {
    const g = this.g, k = BUILDINGS[p.kind], id = `hs:${p.id}`;
    // (Fallen in, in a fire: it does not come back.)
    if (!p.done || g.map.roofsGone.has(id) || g.map.roofs.has(id) || !g.map.loaded(p.x0, p.y0)) return;
    const floorM = g.map.elev(p.x0 + Math.floor(k.w / 2), p.y0 + Math.floor(k.h / 2));
    const r: Roof = { id, x0: p.x0, y0: p.y0, w: k.w, h: k.h, cover: new Uint8Array(k.w * k.h).fill(1), floorM, heightM: floorM + 4, storeys: 1, shape: 'gable', material: k.roof, ridge: k.w >= k.h ? 'ew' : 'ns' };
    g.map.roofs.set(id, r);
  }

  // ---- The skill menu ---------------------------------------------------------------------------

  actions(x: number, y: number): TileAction[] {
    const g = this.g, out: TileAction[] = [];
    if (this.s.state.mode !== 'local' || g.z !== null) return out;
    // A town's board: a notice for settlers to come and live by the homestead (game/home-world.ts).
    if (this.list.length && this.obj(x, y) === 'notice_board') out.push({ id: 'home:notice', label: `Put up a notice: land for settlers by your homestead (${NOTICE_COST} copper)`, why: this.s.homeWorld.whyNoNotice() });
    const h = this.at(x, y), p = this.planAt(x, y);
    if (!h && x === g.px && y === g.py) out.push({ id: 'home:stake', label: 'Stake out a homestead here', why: this.whyNoStake(x, y) });
    if (!h && x === g.px && y === g.py) {
      const near = this.nearest();
      if (near) out.push({ id: 'home:where', label: 'Which way is your homestead?' });
    }
    if (h) out.push({ id: 'home:manage', label: 'Your homestead: its buildings and plans' });
    if (p) {
      const k = BUILDINGS[p.kind];
      out.push(...this.pieces.actions(x, y));
      out.push({ id: 'home:look', label: p.done ? `Look over your ${k.name}` : `Look over the plan for the ${k.name}` });
      const cut = this.through(x, y);
      if (cut) out.push({ id: 'home:doorway', label: `Cut a doorway here, ${cut.also ? 'into the house built against it' : 'out through the wall'} (two planks, about ${DOORWAY_H} hours)`, why: this.whyNoDoorway(x, y) });
      if (!p.done) {
        out.push({ id: 'home:work', label: `Work on the ${k.name} (${skillWord(k.skill)}, up to ${SESSION_H} hours)`, why: this.whyNoWork(p) });
        out.push({ id: 'home:abandon', label: `Give up the ${k.name} (what is built stands)` });
      }
    }
    // (Always to be chosen on the homestead's ground: the window says what bars each, and the nearest place it would fit.)
    const on = p && x >= p.x0 && y >= p.y0 && x < p.x0 + BUILDINGS[p.kind].w && y < p.y0 + BUILDINGS[p.kind].h;
    if (h && !on) out.push({ id: 'home:build', label: 'Plan or build something here (a cabin, a hut, a byre; an oven, a kiln, a vat; a manger, a hive)' });
    return out;
  }

  /** The nearest homestead of the wanderer's within WHERE_KM, if any. */
  private nearest(): Homestead | undefined {
    const g = this.g, d = (h: Homestead) => (Math.hypot(h.x - g.px, h.y - g.py) * TILE_M) / 1000;
    return this.list.filter((h) => d(h) <= WHERE_KM).sort((a, b) => d(a) - d(b))[0];
  }

  async act(id: string, x: number, y: number): Promise<void> {
    const g = this.g, p = this.planAt(x, y);
    if (id === 'home:stake') return g.say(this.stake(x, y));
    if (id.startsWith('home:plan:')) return g.say(await this.plan(id.slice(10), x, y));
    if (id === 'home:manage') return this.s.host.homestead?.(x, y, 'manage');
    if (id === 'home:notice') return g.say(this.s.homeWorld.postNotice());
    if (id === 'home:where') {
      const h = this.nearest();
      return g.say(h ? `Your homestead's post stands ${this.way(h.x, h.y)}.` : 'You have no homestead near.');
    }
    if (id === 'home:build') return this.s.host.homestead?.(x, y, 'build');
    if (/^home:(furnish|make:|feed|douse|break)/.test(id)) {
      const said = await this.pieces.act(id, x, y);
      return said ? g.say(said) : undefined;
    }
    if (!p) return;
    if (id === 'home:doorway') {
      const said = await this.doorway(x, y);
      return said ? g.say(said) : undefined;
    }
    if (id === 'home:look') return g.say(this.look(p));
    if (id === 'home:work') return g.say(await this.work(p));
    if (id === 'home:abandon') return g.say(this.giveUpPlan(p));
  }

  /** Every building that could be planned at a tile, for the window (screens/homestead.ts). */
  offers(x: number, y: number): { id: string; name: string; needs: string; work: string; about: string; why: string | null; near?: { x: number; y: number; way: string } | null }[] {
    // Within a house: what may stand in one (game/home-works.ts).
    if (this.houseAt(x, y)) return this.s.homeWorks.offers(x, y);
    return Object.values(BUILDINGS).map((k) => ({ id: `home:plan:${k.id}`, name: cap(k.name), needs: needWords(needsOf(k)), work: `${k.w} paces by ${k.h}; ${skillWord(k.skill)}, about ${k.hours} hours alone; ${k.bare ? `${toolWords(k.tools)}, or bare hands` : toolWords(k.tools)}`, about: k.about, why: this.whyNoPlan(k.id, x, y) }))
      .map((o) => (o.why ? { ...o, near: this.nearestFit(o.id.slice(10), x, y) } : o)).concat(this.s.homeWorks.offers(x, y));
  }

  // ---- As time passes ---------------------------------------------------------------------------

  tick(_now: number): void {
    const g = this.g;
    if (this.s.state.mode !== 'local' || g.z !== null) return;
    this.pieces.tick();
    for (const p of this.plans) if (p.done) this.roof(p);
    const h = this.at(g.px, g.py);
    if (h) h.visited = g.time;
  }

  // ---- Saving -----------------------------------------------------------------------------------

  export(): HomesteadSave {
    return { ...(this.list.length ? { homes: this.list.map((h) => ({ ...h })) } : {}), ...(this.plans.length ? { plans: this.plans.map((p) => ({ ...p, used: { ...p.used }, door: [...p.door] as [number, number] })) } : {}), ...(this.pieces.list.length ? { pieces: this.pieces.list.map((p) => ({ ...p, ...(p.fire ? { fire: { ...p.fire } } : {}) })) } : {}) };
  }

  import(d: HomesteadSave | undefined): void {
    this.list = (d?.homes ?? []).map((h) => ({ ...h }));
    this.plans = (d?.plans ?? []).map((p) => ({ ...p, used: { ...p.used }, door: [...p.door] as [number, number] }));
    this.pieces.list = (d?.pieces ?? []).map((p) => ({ ...p, ...(p.fire ? { fire: { ...p.fire } } : {}) }));
  }
}
