/**
 * Neighbours (docs/design/homestead.md, H7; the user's design): households who come to live by the
 * wanderer's homestead, near settled lands of their own accord, far from them only when the wanderer
 * has put up a notice for settlers in a town.
 *
 * - **Coming:** a family arrives and asks leave (game/events/homestead.ts, `settlers`). Welcomed, they
 *   choose level ground a little way off, and camp there.
 * - **Building:** in a couple of weeks their house stands; in a month and a half, on a farm, their byre,
 *   pen and field. They build as the wanderer does, and as those of the wild do: core local/steads.ts
 *   lays them out, and the map's changes keep them.
 * - **Living by:** they keep thieves off, sell what they can spare, lend a day's hand to one they think
 *   well of. Three households make a hamlet, with a name.
 */
import { TILE_M } from '@worldforge/core/local/chunk';
import { planStead, type SteadKind, type SteadPlan, type SteadSite, type SteadWalls } from '@worldforge/core/local/steads';
import { GROUND_TILES, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import type { AnimalGroup, PlacedPerson } from '../../worker/protocol';
import { steadPeople } from '../../worker/stead-folk';
import { Inventory } from '../../actors/items/inventory';
import { makeItem } from '../../actors/items/item';
import { Identity, moneyText } from '../../actors/components/index';
import { HAMLET, HOUSE_D, LAND_D } from '../../rules/home-world';
import { HOME_R } from '../../rules/homestead';
import { chebXY, DAY } from '../../util';
import type { Resident } from '../../world/population';
import { townAt } from '../camping/camp';
import type { Homestead } from './homestead';
import type { PlaySession } from '../session';

/** How far from the homestead's middle a neighbour settles (tiles), and how near the wanderer they are kept in the world. */
const FROM = 44, TO = 80, NEAR = 170;
/** Copper for a basket of what they can spare; days between the days they lend a hand, and how well they must think of the wanderer. */
const BASKET = 4, HAND_AGAIN_D = 10, HAND_REGARD = 12;

export interface Neighbour {
  site: SteadSite;
  /** The homestead they came to. */
  home: string;
  culture: number;
  floorM: number;
  came: number;
  /** How far they have built: 0 camped, 1 the house, 2 the byre and the land. */
  built: 0 | 1 | 2;
  /** When they last sold a basket, and lent a hand. */
  sold?: number;
  lent?: number;
  /** They have gone, and the house stands empty. */
  gone?: boolean;
}

export interface NeighboursSave {
  neighbours?: Neighbour[];
}

/** What may be cleared for a house. */
const CLEAR = /^(none|tree_|tall_grass|flowers|stones|stump|bush|scrub|ferns|fire_out|twigs|pebbles|mushrooms|boulder|dead_bush)/;

export class Neighbours {
  list: Neighbour[] = [];
  private plans = new Map<string, SteadPlan>();
  private folk = new Map<string, { day: number; built: number; people: PlacedPerson[] }>();

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  of(home: string): Neighbour[] {
    return this.list.filter((n) => n.home === home && !n.gone);
  }

  plan(n: Neighbour): SteadPlan {
    let p = this.plans.get(n.site.id);
    if (!p) this.plans.set(n.site.id, (p = planStead(n.site, n.floorM)));
    return p;
  }

  // ---- Settling -----------------------------------------------------------------------------------

  /** A household that might come: what they are, before they have chosen their ground. */
  propose(seed: number, walls: SteadWalls): { site: SteadSite; people: (culture: number) => PlacedPerson[] } {
    const kind: SteadKind = seed % 100 < 45 ? 'farm' : 'croft', site: SteadSite = { id: `stead:n${(seed >>> 0).toString(36)}`, x: this.g.px, y: this.g.py, seed, kind, walls };
    return { site, people: (culture) => steadPeople(this.s.o.settings.seed, planStead(site, 0), culture, this.g.time) };
  }

  /** Level, open ground for them near a homestead, as the map lies; null if there is none in sight of it. */
  private ground(h: Homestead, site: SteadSite, far = TO): [number, number] | null {
    const g = this.g, W = site.kind === 'farm' ? 15 : 11, H = site.kind === 'farm' ? 12 : 10;
    for (let k = 0; k < 160 + (far - TO) * 4; k++) {
      const a = g.dice.random() * Math.PI * 2, d = FROM + g.dice.random() * (far - FROM), x = Math.round(h.x + Math.cos(a) * d), y = Math.round(h.y + Math.sin(a) * d);
      if (chebXY(x, y, h.x, h.y) < FROM || this.list.some((n) => chebXY(n.site.x, n.site.y, x, y) < (n.site.kind === 'cottage' ? 24 : 34)) || this.s.village.byStreet(h, x, y)) continue;
      if (this.clear(x - W, y - H, x + W, y + H, x, y)) return [x, y];
    }
    return null;
  }

  private clear(x0: number, y0: number, x1: number, y1: number, x: number, y: number): boolean {
    const g = this.g;
    if (!g.map.loaded(x0, y0) || !g.map.loaded(x1, y1) || !g.map.loaded(x0, y1) || !g.map.loaded(x1, y0) || g.map.roofsIn(x0, y0, x1, y1).length) return false;
    if (g.camps.list.some((c) => c.x >= x0 && c.x <= x1 && c.y >= y0 && c.y <= y1)) return false;
    const lv = g.map.level(x, y);
    for (let b = y0; b <= y1; b++) for (let a = x0; a <= x1; a++) {
      const gr = GROUND_TILES[g.map.groundAt(a, b, null)];
      if (!g.map.loaded(a, b) || g.map.level(a, b) !== lv || !gr || gr.water || !gr.pass || /^(floor_|road|track|cobbles|bridge|planks|flagstones)/.test(gr.name)) return false;
      if (!CLEAR.test(g.map.objectName(a, b, null)) || this.s.homesteads.at(a, b) || townAt(g, a, b)) return false;
    }
    return true;
  }

  /** Level open ground, with nothing of anybody's on it, for a thing of the place's own (game/home/village.ts). */
  open(x0: number, y0: number, x1: number, y1: number): boolean {
    return this.clear(x0, y0, x1, y1, x0, y0);
  }
  /** The heads of its households. */
  heads(home: string): PlacedPerson[] {
    return this.of(home).map((n) => steadPeople(this.s.o.settings.seed, this.plan(n), n.culture, this.g.time)[0]).filter((p) => !this.s.people.dead.has(p.id));
  }
  /** The last to come, gone again: whose household it was. */
  leaves(home: string): string | null {
    const n = this.of(home).sort((a, b) => b.came - a.came)[0], who = n && steadPeople(this.s.o.settings.seed, this.plan(n), n.culture, this.g.time)[0].name;
    if (!n) return null;
    n.gone = true;
    this.folk.delete(n.site.id);
    return who;
  }
  /** Their days are to be thought of again. */
  changed(): void {
    this.folk.clear();
  }

  /** They are welcomed: they choose their ground and camp on it. Returns whether there was any. */
  settle(h: Homestead, site: SteadSite, culture: number, far = TO): Neighbour | null {
    // (On a street, if there is one with room on it; else a farm or a croft, on ground of its own.)
    const lot = this.s.village.lot(h, site.seed);
    if (lot) site = { ...site, kind: 'cottage', face: lot.face };
    const at = lot ? ([lot.x, lot.y] as [number, number]) : this.ground(h, site, far);
    if (!at) return null;
    const n: Neighbour = { site: { ...site, x: at[0], y: at[1] }, home: h.id, culture, floorM: Math.round(this.g.map.elev(at[0], at[1])), came: this.g.time, built: 0 };
    this.list.push(n);
    this.plans.delete(site.id);
    this.camp(n);
    return n;
  }

  /** Their camp: a tent, a fire and a woodpile on the ground they have chosen. */
  private camp(n: Neighbour): void {
    const { x, y } = n.site;
    for (const [dx, dy, name] of [[0, 0, 'none'], [1, 0, 'tent'], [0, 1, 'fire_out'], [-1, 0, 'woodpile'], [1, 1, 'none'], [-1, 1, 'none'], [0, 2, 'none']] as const) this.g.map.setObjectAt(x + dx, y + dy, null, objectId(name)!);
  }

  /** Lays what they have built by now, where the map is loaded: the house and its yard, then the byre and the land. */
  private build(n: Neighbour, to: 1 | 2): boolean {
    const g = this.g, p = this.plan(n);
    if (p.edits.some((e) => !g.map.loaded(e.x, e.y))) return false;
    if (n.built === 0) for (let dy = -1; dy <= 2; dy++) for (let dx = -1; dx <= 1; dx++) g.map.setObjectAt(n.site.x + dx, n.site.y + dy, null, 0);
    for (const e of p.edits) {
      const land = p.later.has(`${e.x},${e.y}`);
      if (land ? to < 2 : n.built >= 1) continue;
      // (Where the wanderer or their things are, nothing is built over them.)
      const on = OBJECT_TILES[e.object ?? 0];
      if (on && !on.pass && on.name !== 'none' && (e.x === g.px && e.y === g.py)) continue;
      if (e.object !== undefined) g.map.setObjectAt(e.x, e.y, null, e.object);
      if (e.ground !== undefined) g.map.setGroundKept(e.x, e.y, e.ground);
    }
    n.built = to;
    this.folk.delete(n.site.id);
    this.roofs();
    return true;
  }

  /** Their roofs on the map, put back as it is loaded. */
  private roofs(): void {
    const m = this.g.map;
    for (const n of this.list) if (n.built) for (const r of this.plan(n).roofs) {
      if (r.id.endsWith(':byre') && n.built < 2) continue;
      if (!m.roofs.has(r.id) && !m.roofsGone.has(r.id) && m.loaded(r.x0, r.y0)) m.roofs.set(r.id, r);
    }
  }

  tick(now: number): void {
    if (!this.list.length || this.s.state.mode !== 'local') return;
    const g = this.g;
    this.roofs();
    for (const n of this.list) {
      const days = (now - n.came) / DAY, to = days >= LAND_D ? 2 : days >= HOUSE_D ? 1 : 0;
      // (Not before the wanderer's eyes: a house does not spring up.)
      if (to <= n.built || g.isVisible(n.site.x, n.site.y) || chebXY(n.site.x, n.site.y, g.px, g.py) > NEAR + 60) continue;
      this.build(n, to as 1 | 2);
    }
  }

  // ---- Who they are --------------------------------------------------------------------------------

  /** Those to keep in the world: of the households about the wanderer. */
  people(): PlacedPerson[] {
    const g = this.g, day = Math.floor(g.time / DAY);
    return this.list.filter((n) => !n.gone && chebXY(n.site.x, n.site.y, g.px, g.py) <= NEAR).flatMap((n) => {
      let f = this.folk.get(n.site.id);
      if (!f || f.day !== day || f.built !== n.built) {
        const p = this.plan(n), people = steadPeople(this.s.o.settings.seed, p, n.culture, g.time);
        // Camped, or with no field yet: about the tent, or about the yard.
        const spots: [number, number][] = n.built ? p.yard : [[n.site.x, n.site.y], [n.site.x + 1, n.site.y + 1], [n.site.x - 1, n.site.y + 1], [n.site.x, n.site.y + 2]];
        if (n.built < 2) people.forEach((q, i) => q.plan.forEach((st, k) => {
          if (n.built && st.place !== 'out') return;
          const at = spots[(i + (st.place === 'out' ? k : 0)) % spots.length];
          st.at = { x: at[0], y: at[1], z: null };
        }));
        const hour = (g.time % DAY) / 3600;
        for (const q of people) {
          q.at = q.plan.find((st) => hour >= st.from && hour < st.to)?.at ?? q.plan[0].at;
          if (!n.built) q.home = q.plan[0].at!;
        }
        this.s.village.keepers(n.home, people, n.site.id);
        for (const q of people) q.at = q.plan.find((st) => hour >= st.from && hour < st.to)?.at ?? q.plan[0].at;
        this.folk.set(n.site.id, (f = { day, built: n.built, people }));
      }
      return f.people.filter((q) => !this.s.people.dead.has(q.id) && !this.s.hands.has(q.id));
    });
  }

  /** Their beasts, once they have somewhere to keep them. */
  groups(): AnimalGroup[] {
    const g = this.g;
    if (g.z !== null) return [];
    return this.list.filter((n) => n.built && !n.gone && chebXY(n.site.x, n.site.y, g.px, g.py) <= NEAR).flatMap((n) => {
      const p = this.plan(n);
      return p.beasts.flatMap((sid): AnimalGroup[] => {
        const herd = /cattle|sheep|goat/.test(sid);
        if (herd && (n.built < 2 || !p.pen)) return [];
        const at = herd ? p.pen! : p.yard[p.yard.length >> 1], count = herd ? 3 : sid === 'dog' ? 1 : 4;
        const members = Array.from({ length: count }, (_, i) => (herd ? { x: at[0] + (i % 3) - 1, y: at[1] + (i >> 1), z: null } : { x: p.yard[(i * 5 + 2) % p.yard.length][0], y: p.yard[(i * 5 + 2) % p.yard.length][1], z: null }));
        return [{ id: `k:${n.site.id}:${sid}`, species: sid, members, home: { x: at[0], y: at[1], r: herd ? 3 : 7 }, water: null }];
      });
    });
  }

  /** The household a person is of, if they are a neighbour. */
  private household(r: Resident): Neighbour | undefined {
    return this.list.find((n) => r.p.homeId === n.site.id);
  }

  // ---- In talk ------------------------------------------------------------------------------------

  options(r: Resident): { id: string; label: string; why: string | null }[] {
    const n = this.household(r), now = this.g.time;
    if (!n || r.p.age < 16) return [];
    const money = this.s.player?.get(Inventory)?.money() ?? 0, regard = this.s.people.opinions.of(r.p.id, now);
    return [
      { id: 'nb:basket', label: `Have you anything to spare for the table? (${moneyText(BASKET)})`, why: n.built < 1 ? 'They have hardly enough for themselves yet.' : n.sold !== undefined && now - n.sold < 3 * DAY ? 'They have sold you what they could spare. Ask again in a few days.' : money < BASKET ? 'You have not the coin.' : null },
      { id: 'nb:hand', label: 'Could you lend me a hand with the work today?', why: regard < HAND_REGARD ? 'You are not so well acquainted yet.' : n.lent !== undefined && now - n.lent < HAND_AGAIN_D * DAY ? 'They have given you a day already. They have their own work to do.' : null },
    ];
  }

  choose(r: Resident, id: string): string {
    const n = this.household(r), o = this.options(r).find((x) => x.id === id), inv = this.s.player?.get(Inventory), now = this.g.time;
    if (!n || !o || o.why || !inv) return 'Not today.';
    if (id === 'nb:basket') {
      if (!inv.pay(BASKET)) return 'You have not the coin.';
      n.sold = now;
      for (const [def, qty] of [['bread', 2], ['egg', 4], [n.site.kind === 'farm' ? 'cheese' : 'roots', 1]] as const) {
        const it = makeItem(def, { qty });
        if (inv.stow(it)) this.g.ground.put(this.g.px, this.g.py, [it]);
      }
      this.s.player?.changed();
      this.s.people.opinions.add(r.p.id, r.p.name, 'a good neighbour', 3, now, 20);
      return 'Two loaves, some eggs, and a bit put by. You are welcome to it.';
    }
    n.lent = now;
    this.s.hands.lend(r, n.home);
    return 'For a neighbour, gladly. Show me what wants doing.';
  }

  // ---- The hamlet ---------------------------------------------------------------------------------

  /** The name folk have given the place, once there are households enough to be a hamlet. */
  hamlet(home: string): string | null {
    if (this.of(home).length < HAMLET) return null;
    return this.s.village.called(home) ?? `${this.s.player?.get(Identity)?.d.given ?? 'Wanderer'}'s Stead`;
  }

  /** The way to each from a homestead, for its window. */
  lines(h: Homestead, way: (x: number, y: number) => string): string[] {
    return this.of(h.id).map((n) => {
      const head = steadPeople(this.s.o.settings.seed, this.plan(n), n.culture, this.g.time)[0];
      return `${head.name}, ${head.trade}, and household: ${n.built === 0 ? 'camped, and building' : n.built === 1 ? 'a house and a garden' : n.site.kind === 'farm' ? 'a farm, with its byre and field' : n.site.kind === 'cottage' ? 'a house on the street' : 'a croft, with its field'}, ${way(n.site.x, n.site.y)}`;
    });
  }

  /** Whether a homestead would stand on another's ground: theirs, or one of the wild's (tiles). */
  byAnother(x: number, y: number): boolean {
    const R = HOME_R + 16;
    return this.g.map.roofsIn(x - R, y - R, x + R, y + R).some((r) => r.id.startsWith('stead:'));
  }

  metres(n: Neighbour): number {
    return Math.hypot(n.site.x - this.g.px, n.site.y - this.g.py) * TILE_M;
  }

  // ---- Saving ---------------------------------------------------------------------------------------

  export(): NeighboursSave {
    return this.list.length ? { neighbours: this.list.map((n) => ({ ...n, site: { ...n.site } })) } : {};
  }

  import(d: NeighboursSave | undefined): void {
    this.list = (d?.neighbours ?? []).map((n) => ({ ...n, site: { ...n.site } }));
    this.plans.clear();
    this.folk.clear();
  }
}
