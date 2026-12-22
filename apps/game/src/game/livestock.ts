/**
 * The wanderer's livestock (docs/design/homestead.md, H5; the user's design, 21 December 2026): cattle,
 * sheep, goats, pigs, hens and ducks of their own, bought in a market, led home, and kept.
 *
 * - **On the map** they are beasts like any others (world/fauna.ts), of a herd for each pen: they graze,
 *   sleep and wander within it, a wolf may take them, and they can be hurt. Led, up to six follow the
 *   wanderer, on the road too; poultry are carried.
 * - **Pens** are what the ground makes of them: the tiles a beast can reach before a fence, a wall, a shut
 *   gate or a tree stops it. Ground that runs off the homestead's own is open, and those on it may stray.
 *   What a pen has of grass, water, roof, mangers, troughs and henhouses is what its beasts live on.
 * - **Each day,** near or far, by that day's weather there: they graze as the grass grows, and eat hay
 *   lying on the homestead and feed from their mangers when it does not; they drink; they put on flesh or
 *   lose it, and die of want in the end. The females in milk fill, the hens lay by the length of the day,
 *   and where there is a male of their kind in the pen they breed, each in its season.
 * - **At the crops:** beasts loose where the fields are eat them; and deer and hares do, where a field is
 *   open to the wild.
 *
 * What is done with them is in game/field/stockcraft.ts. Proposed numbers, to tune in play (rules/husbandry.ts).
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Health, type HealthData } from '../actors/health';
import type { FieldDay } from '../rules/farming';
import { HOME_R } from '../rules/homestead';
import { BROWSED, condition, DUNG_MOST, eats, feedOf, GRASS, grassGrowth, GROWS, HATCH, LED_MOST, LOOSE_EGGS, MATE_COND, MATES, RETURNS, STOCK, STRAYS, type Beast, type Pen, type StockId, type StockKind } from '../rules/husbandry';
import { chebXY } from '../util';
import type { Animal } from '../world/fauna';
import { dayOfYear, seasonOf } from './weather/calendar';
import type { Homestead } from './homestead';
import type { PlaySession } from './session';
import type { Work } from './home-works';

const DAY = 86400;
/** Within so many tiles of the homestead its beasts are on the map. */
const NEAR = 70;
const DAYS_MOST = 800;
const R = HOME_R + 1, SIDE = 2 * R + 1;

export interface StockSave {
  stock?: { day: number; n: number; beasts: Beast[]; pens: Record<string, Pen[]>; dung: Record<string, number>; works: Work[]; news: string[]; mown: Record<string, number>; fence?: [number, number] };
}

export class Livestock {
  list: Beast[] = [];
  /** Each homestead's pens, as they were when the wanderer was last there. */
  pens: Record<string, Pen[]> = {};
  dung: Record<string, number> = {};
  /** Told on coming back. */
  private news: string[] = [];
  private day = -1;
  private n = 0;
  /** The pens are to be reckoned again (a fence built, a gate opened). */
  dirty = true;
  private reckoned = -1;
  private labels = new Map<string, Int16Array>();
  private live = new Map<string, Animal>();
  /** The wanderer's last steps, for those led to follow in. */
  private trail: [number, number][] = [];

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  private today(): number {
    return Math.floor(this.g.time / DAY);
  }

  // ---- Words ------------------------------------------------------------------------------------------

  age(b: Beast): number {
    return this.today() - b.born;
  }

  grown(b: Beast): boolean {
    return this.age(b) >= STOCK[b.kind].grown;
  }

  /** "nanny goat", "calf". */
  name(b: Beast): string {
    const k = STOCK[b.kind];
    return this.grown(b) ? (b.female ? k.f : k.m) : k.young;
  }

  // ---- Coming and going -------------------------------------------------------------------------------

  add(kind: StockId, female: boolean, o: Partial<Beast> = {}): Beast {
    const g = this.g, k = STOCK[kind];
    const b: Beast = { id: `b${++this.n}`, kind, female, born: this.today() - k.grown - Math.floor(g.dice.random() * 400), x: g.px, y: g.py, cond: 0.8, ...o };
    this.list.push(b);
    this.dirty = true;
    return b;
  }

  /** One bought in a market: led off on its halter; in milk, like as not. */
  buy(kind: StockId, female: boolean): Beast {
    const milk = STOCK[kind].milk;
    return this.add(kind, female, { led: true, ...(female && milk ? { lact: this.today() + Math.round(milk[1] * (0.3 + this.g.dice.random() * 0.4)), milk: 0.5 } : {}) });
  }

  led(): Beast[] {
    return this.list.filter((b) => b.led);
  }

  get full(): boolean {
    return this.led().length >= LED_MOST;
  }

  /** The beast of the wanderer's on a tile, if any. */
  at(x: number, y: number): Beast | undefined {
    const a = this.s.state.mode === 'local' && this.g.z === null && this.s.fauna.lv === null ? this.s.fauna.at(x, y) : null;
    return a?.own ? this.list.find((b) => b.id === a.own) : undefined;
  }

  animal(b: Beast): Animal | undefined {
    const a = this.live.get(b.id);
    return a && a.g.members.includes(a) && this.s.fauna.at(a.x, a.y) === a ? a : undefined;
  }

  /** One taken off the map, or altogether. */
  remove(b: Beast): void {
    const a = this.animal(b);
    if (a) this.s.fauna.remove(a, false);
    this.live.delete(b.id);
    this.list = this.list.filter((q) => q !== b);
  }

  private lift(b: Beast): void {
    const a = this.animal(b);
    if (a) this.s.fauna.remove(a, false);
    this.live.delete(b.id);
  }

  lead(b: Beast): void {
    this.lift(b);
    b.led = true;
    b.home = undefined;
    b.pen = undefined;
  }

  loose(b: Beast, h: Homestead): void {
    this.lift(b);
    b.led = undefined;
    b.home = h.id;
    this.dirty = true;
  }

  // ---- Pens ---------------------------------------------------------------------------------------------

  /** The pens of a homestead as the map now lies: the ground parted by whatever stops a beast. */
  reckon(h: Homestead): void {
    const g = this.g, x0 = h.x - R, y0 = h.y - R;
    if (![[x0, y0], [x0 + SIDE - 1, y0], [x0, y0 + SIDE - 1], [x0 + SIDE - 1, y0 + SIDE - 1]].every(([x, y]) => g.map.loaded(x, y))) return;
    const lab = new Int16Array(SIDE * SIDE).fill(-1), pens: Pen[] = [], works = this.s.homeWorks.of(h.id);
    const pass = (x: number, y: number) => g.map.passableAt(x, y, null) && GROUND_TILES[g.map.groundAt(x, y, null)]?.water !== 'deep';
    for (let k = 0; k < lab.length; k++) {
      if (lab[k] >= 0 || !pass(x0 + (k % SIDE), y0 + Math.floor(k / SIDE))) continue;
      const id = pens.length, pen: Pen = { open: false, tiles: 0, grass: 0, water: false, roof: false, x: 0, y: 0, plots: [], works: [] }, todo = [k];
      lab[k] = id;
      while (todo.length) {
        const c = todo.pop()!, cx = c % SIDE, cy = Math.floor(c / SIDE), x = x0 + cx, y = y0 + cy;
        pen.tiles++;
        pen.x += x;
        pen.y += y;
        if (!cx || !cy || cx === SIDE - 1 || cy === SIDE - 1) pen.open = true;
        const gr = GROUND_TILES[g.map.groundAt(x, y, null)];
        pen.grass += GRASS[gr?.name ?? ''] ?? 0;
        if (gr?.water) pen.water = true;
        if (gr?.name.startsWith('floor_') || OBJECT_TILES[g.map.objectAt(x, y, null)]?.name === 'lean_to') pen.roof = true;
        if (this.s.farms.plotAt(x, y)) pen.plots.push(`${x},${y}`);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= SIDE || ny >= SIDE) continue;
          const n = ny * SIDE + nx;
          if (lab[n] >= 0) continue;
          if (pass(x0 + nx, y0 + ny)) {
            lab[n] = id;
            todo.push(n);
          } else {
            const w = works.find((q) => q.x === x0 + nx && q.y === y0 + ny), on = OBJECT_TILES[g.map.objectAt(x0 + nx, y0 + ny, null)]?.name;
            if (w && !pen.works.includes(w.id)) pen.works.push(w.id);
            if (on === 'well' || GROUND_TILES[g.map.groundAt(x0 + nx, y0 + ny, null)]?.water) pen.water = true;
          }
        }
      }
      pen.x = Math.round(pen.x / pen.tiles);
      pen.y = Math.round(pen.y / pen.tiles);
      pens.push(pen);
    }
    this.labels.set(h.id, lab);
    this.pens[h.id] = pens;
    for (const b of this.list) if (b.home === h.id) b.pen = this.penAt(h, b.x, b.y) ?? b.pen;
  }

  /** The pen a tile is in. */
  penAt(h: Homestead, x: number, y: number): number | undefined {
    const lab = this.labels.get(h.id), cx = x - h.x + R, cy = y - h.y + R;
    const n = lab && cx >= 0 && cy >= 0 && cx < SIDE && cy < SIDE ? lab[cy * SIDE + cx] : -1;
    return n >= 0 ? n : undefined;
  }

  /** The herd a beast goes with: those of its kind in its pen. */
  private herd(b: Beast, h: Homestead): { id: string; x: number; y: number; r: number } {
    const pen = this.pens[h.id]?.[b.pen ?? -1];
    const far = !pen || pen.open;
    return { id: `own:${h.id}:${b.pen ?? 'x'}:${b.kind}`, x: far ? h.x : pen.x, y: far ? h.y : pen.y, r: far ? HOME_R - 6 : Math.max(2, Math.round(Math.sqrt(pen.tiles) / 2)) };
  }

  // ---- On the map -------------------------------------------------------------------------------------------

  /** A free tile at or near a place where a beast can stand; near its own pen, one of that pen. */
  private spot(x: number, y: number, most: number, ok: (x: number, y: number) => boolean = () => true): [number, number] | null {
    const g = this.g;
    for (let r = 0; r <= most; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const tx = x + dx, ty = y + dy;
      if ((tx === g.px && ty === g.py) || !g.map.loaded(tx, ty) || !g.map.passableAt(tx, ty, null) || GROUND_TILES[g.map.groundAt(tx, ty, null)]?.water === 'deep') continue;
      if (!this.s.fauna.at(tx, ty) && !g.personAt(tx, ty, null) && ok(tx, ty)) return [tx, ty];
    }
    return null;
  }

  private place(b: Beast, h?: Homestead): void {
    const g = this.g, s = SPECIES_BY_ID.get(STOCK[b.kind].species);
    if (!s) return;
    const at = b.led ? this.spot(g.px, g.py, 4) : this.spot(b.x, b.y, 6, (x, y) => !h || b.pen === undefined || this.penAt(h, x, y) === b.pen) ?? this.spot(b.x, b.y, 8);
    if (!at) return;
    [b.x, b.y] = at;
    this.s.fauna.gone.delete(`own:${b.id}`);
    const a = this.s.fauna.keep(b.id, s, { x: at[0], y: at[1] }, b.led || !h ? { id: `own:led:${b.kind}`, x: at[0], y: at[1], r: 1 } : this.herd(b, h), g.time);
    a.led = b.led;
    if (b.hurt) {
      a.health = Health.fromJSON(b.hurt.health as HealthData);
      a.health.setNow(b.hurt.t);
      b.hurt = undefined;
    }
    this.live.set(b.id, a);
  }

  /** The wanderer has stepped: those led come on, each into a step of theirs. */
  stepped(x: number, y: number, z: number | null): void {
    if (z !== null) return;
    this.trail.unshift([x, y]);
    this.trail.length = Math.min(this.trail.length, 24);
    let k = this.s.train.following().length + 1;
    for (const b of this.led()) {
      const a = this.animal(b), to = this.trail[k++];
      if (!a || !to) continue;
      if (chebXY(a.x, a.y, x, y) > 9) {
        this.lift(b);
        this.place(b);
        continue;
      }
      if (this.s.fauna.at(to[0], to[1]) || (to[0] === x && to[1] === y) || !this.g.map.passableAt(to[0], to[1], null)) continue;
      const dx = to[0] - a.x, dy = to[1] - a.y;
      if (dx || dy) a.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : dy < 0 ? 'n' : 's';
      this.s.fauna.shoved(a, to[0], to[1]);
      [b.x, b.y] = to;
    }
  }

  /** Off the road: those led are beside the wanderer. */
  arrived(): void {
    this.trail = [];
  }

  /** After each action: the beasts about put on the map, their places and wounds kept, and those killed struck off. */
  tick(now: number): void {
    const g = this.g, s = this.s, out = s.state.mode === 'local' && g.z === null && s.fauna.lv === null;
    s.homeWorks.tick();
    for (const b of [...this.list]) if (s.fauna.gone.has(`own:${b.id}`) && !this.animal(b)) {
      this.list = this.list.filter((q) => q !== b);
      this.live.delete(b.id);
      s.fauna.gone.delete(`own:${b.id}`);
      this.tell(`You have lost a ${this.name(b)}: killed.`, b.led || this.near() !== undefined);
    }
    const h = out ? this.near() : undefined;
    // The pens, when something has been built, and each hour.
    if (h && s.homesteads.at(g.px, g.py) === h && (this.dirty || Math.floor(now / 3600) !== this.reckoned)) {
      this.reckon(h);
      this.reckoned = Math.floor(now / 3600);
      this.dirty = false;
    }
    for (const b of this.list) {
      const a = this.animal(b);
      if (a) {
        [b.x, b.y] = [a.x, a.y];
        // Its wounds kept, for when the wanderer has gone from it.
        b.hurt = a.health && a.health.d.wounds.length ? { health: a.health.toJSON(), t: a.health.time } : undefined;
        if (h && b.home === h.id && !b.led) {
          const pen = this.penAt(h, a.x, a.y);
          // Through a gate into another pen, or the pens made over: with the herd there.
          if (pen !== undefined) b.pen = pen;
          if (a.g.id !== this.herd(b, h).id) {
            this.lift(b);
            this.place(b, h);
          }
        }
      } else if (out && !b.astray && (b.led || (h && b.home === h.id))) this.place(b, h && b.home === h.id ? h : undefined);
    }
    this.days(h);
    if (this.news.length && h && s.homesteads.at(g.px, g.py)) {
      for (const n of [...new Set(this.news)].slice(-8)) g.say(n);
      this.news = [];
    }
  }

  /** The homestead the wanderer is near, on the local map. */
  private near(): Homestead | undefined {
    const g = this.g;
    return this.s.state.mode === 'local' ? this.s.homesteads.list.find((h) => chebXY(h.x, h.y, g.px, g.py) <= NEAR) : undefined;
  }

  private tell(text: string, now: boolean): void {
    if (now) this.g.say(text);
    else if (this.news.length < 60) this.news.push(text);
  }

  // ---- As the days go by ---------------------------------------------------------------------------------------

  private days(near: Homestead | undefined): void {
    const today = this.today();
    if (this.day < 0) this.day = today;
    if (this.day >= today) return;
    for (let d = Math.max(this.day, today - DAYS_MOST); d < today; d++) for (const h of this.s.homesteads.list) {
      const dice = mulberry32(hashString(`stock#${h.id}#${d}`)), w = this.s.farms.dayAt(h.id, d);
      for (const n of [...this.s.homeWorks.passDay(h, w, this.northDoy(d), dice), ...this.passDay(h, d, w, dice)]) this.tell(n, h === near);
    }
    this.day = today;
  }

  /** The day of the year as the north has it (the bees' early summer). */
  private northDoy(day: number): number {
    const doy = dayOfYear(day * DAY);
    return this.s.weather.lat < 0 ? (doy + 182) % 365 : doy;
  }

  /** Takes so much feed that a kind eats from some tiles' things: what was got. */
  private eatFrom(tiles: [number, number][], k: StockKind, want: number, only?: string): number {
    const g = this.g;
    let got = 0;
    for (const [x, y] of tiles) for (const it of [...g.ground.at(x, y)]) {
      if (got >= want - 1e-9) return got;
      if (it.owner || it.quest || it.loc || (only && it.def !== only) || !eats(k, it.def)) continue;
      const each = feedOf(it.def) ?? 1, part = it.eaten ?? 0;
      // (A part of a bundle eaten is kept on it.)
      const use = Math.min(want - got, it.qty * each - part * each);
      got += use;
      const left = it.qty - part - use / each, whole = Math.ceil(left - 1e-6);
      if (whole <= 0) g.ground.take(x, y, it.uid);
      else {
        it.qty = whole;
        it.eaten = Math.max(0, whole - left);
      }
      g.ground.version++;
    }
    return got;
  }

  /** The tiles about a homestead where hay lies out of doors. */
  private hay(h: Homestead): [number, number][] {
    const out: [number, number][] = [];
    for (let y = h.y - HOME_R; y <= h.y + HOME_R; y++) for (let x = h.x - HOME_R; x <= h.x + HOME_R; x++) if (this.g.ground.at(x, y).some((i) => i.def === 'hay' && !i.loc)) out.push([x, y]);
    return out;
  }

  /** A day goes over the beasts of a homestead. What is worth telling. */
  private passDay(h: Homestead, day: number, w: FieldDay, dice: () => number): string[] {
    const news: string[] = [], mine = this.list.filter((b) => b.home === h.id && !b.led), pens = this.pens[h.id] ?? [], works = this.s.homeWorks.of(h.id);
    this.browsed(h, pens, mine, dice, news);
    if (!mine.length) return news;
    const season = seasonOf(day * DAY, this.s.weather.lat), hay = this.hay(h), grow = grassGrowth(w.mean);
    const byPen = new Map<number, Beast[]>();
    for (const b of mine) {
      if (b.astray) {
        if (day >= b.astray) {
          b.astray = undefined;
          news.push(`The ${this.name(b)} that strayed has come home by itself.`);
        }
        continue;
      }
      byPen.set(b.pen ?? -1, [...(byPen.get(b.pen ?? -1) ?? []), b]);
    }
    for (const [i, beasts] of byPen) {
      const pen: Pen = pens[i] ?? { open: true, tiles: 1500, grass: 1000, water: false, roof: false, x: h.x, y: h.y, plots: [], works: [] };
      const at = works.filter((q) => pen.works.includes(q.id)), coop = at.find((q) => q.kind === 'henhouse');
      const mangers = at.filter((q) => q.kind === 'manger').map((q) => [q.x, q.y] as [number, number]), troughs = at.filter((q) => q.kind === 'trough');
      let grass = pen.grass * GROWS * grow;
      for (const b of beasts) {
        const k = STOCK[b.kind], size = this.age(b) >= k.grown ? 1 : 0.5, want = k.eats * size;
        // Grass first (pigs and poultry find half their feed or more where it grows), then hay, then the manger.
        const pick = Math.min(grass, want * (k.diet === 'grass' ? 1 : k.diet === 'mixed' ? 0.5 : 0.8));
        grass -= pick;
        let had = pick;
        if (had < want && k.diet === 'grass') had += this.eatFrom(hay, k, want - had, 'hay');
        if (had < want) had += this.eatFrom(mangers, k, want - had);
        let drank = pen.water || w.rainMm > 3;
        for (const t of troughs) if (!drank && (t.water ?? 0) >= k.drinks * size) {
          t.water! -= k.drinks * size;
          drank = true;
        }
        b.cond = condition(b.cond, had / want, drank, !!k.tender && w.low < -6 && !pen.roof && !(k.carried && coop));
        if (b.cond <= 0) {
          this.remove(b);
          news.push(`Your ${this.name(b)} has died ${drank ? 'of hunger' : 'of thirst'}.`);
          continue;
        }
        if (b.cond < 0.3 && dice() < 0.2) news.push(`Your ${k.many} are ${drank ? 'starving: they want feed' : 'parched: they want water'}.`);
        if (!pen.open && !k.carried) this.dung[h.id] = Math.min(DUNG_MOST, (this.dung[h.id] ?? 0) + k.eats * size);
        this.yields(b, k, beasts, coop, w, day, dice);
        this.breeds(b, k, beasts, season, day, h, dice, news);
        if (this.lost(b, k, pen, coop, day, dice, news)) continue;
      }
      if (coop?.brood && day >= coop.brood.due) {
        const br = coop.brood, n = br.fert ? Array.from({ length: br.n }, () => dice()).filter((q) => q < HATCH).length : 0;
        coop.brood = undefined;
        for (let j = 0; j < n; j++) this.add(br.kind, dice() < 0.55, { home: h.id, pen: i, born: day, x: coop.x, y: coop.y, cond: 0.8 });
        news.push(n ? `The eggs have hatched: ${n} ${STOCK[br.kind].young}${n > 1 ? 's' : ''}.` : 'Nothing has come of the clutch: the eggs were addled.');
      }
    }
    return news;
  }

  private yields(b: Beast, k: StockKind, with_: Beast[], coop: Work | undefined, w: FieldDay, day: number, dice: () => number): void {
    if (!b.female || !this.grown(b)) return;
    if (k.milk) b.milk = (b.lact ?? 0) > day ? Math.min(k.milk[0] * 2, (b.milk ?? 0) + k.milk[0] * b.cond) : undefined;
    if (k.eggs && dice() < k.eggs * b.cond * Math.min(1, Math.max(0.05, (w.light - 8) / 6))) {
      if (coop) this.s.homeWorks.lay(coop, b.kind, with_.some((q) => q.kind === b.kind && !q.female && this.grown(q)));
      else b.eggs = Math.min(LOOSE_EGGS, (b.eggs ?? 0) + 1);
    }
  }

  private breeds(b: Beast, k: StockKind, with_: Beast[], season: string, day: number, h: Homestead, dice: () => number, news: string[]): void {
    if (!b.female || !k.carries) return;
    if (b.due !== undefined) {
      if (day < b.due) return;
      b.due = undefined;
      if (k.milk) b.lact = day + k.milk[1];
      const n = Math.max(1, Math.round((k.litter[0] + dice() * (k.litter[1] - k.litter[0])) * (b.cond > 0.5 ? 1 : 0.5)));
      for (let j = 0; j < n; j++) this.add(b.kind, dice() < 0.5, { home: h.id, pen: b.pen, born: day, x: b.x, y: b.y, cond: 0.75 });
      news.push(`Your ${this.name(b)} has ${n > 1 ? `${n} ${k.young}s` : `a ${k.young}`}.`);
      return;
    }
    if (!this.grown(b) || b.cond < MATE_COND || (k.season && k.season !== season) || dice() >= MATES) return;
    if (with_.some((q) => q.kind === b.kind && !q.female && this.grown(q))) b.due = day + k.carries;
  }

  /** Taken in the night, strayed, or dead of age. */
  private lost(b: Beast, k: StockKind, pen: Pen, coop: Work | undefined, day: number, dice: () => number, news: string[]): boolean {
    if (dice() < k.taken * (k.carried ? (coop ? 0 : 1) : (pen.open ? 1 : 0.15) * (pen.roof ? 0.4 : 1))) {
      this.remove(b);
      news.push(k.carried ? `A fox has had one of your ${k.many} in the night: a henhouse would keep it out.` : `Wolves have taken your ${this.name(b)} in the night.`);
      return true;
    }
    if (pen.open && dice() < STRAYS) {
      if (dice() < RETURNS) {
        b.astray = day + 1 + Math.floor(dice() * 5);
        this.lift(b);
        news.push(`Your ${this.name(b)} has strayed: there is no fence to keep ${b.female ? 'her' : 'him'}.`);
      } else {
        this.remove(b);
        news.push(`Your ${this.name(b)} has strayed, and is gone for good.`);
      }
      return true;
    }
    if (this.age(b) > k.years * 365 && dice() < 0.01) {
      this.remove(b);
      news.push(`Your old ${this.name(b)} has died.`);
      return true;
    }
    return false;
  }

  /** The crops eaten: by the wanderer's own beasts in with them, and by the wild where nothing keeps it out. */
  private browsed(h: Homestead, pens: Pen[], mine: Beast[], dice: () => number, news: string[]): void {
    pens.forEach((pen, i) => {
      if (!pen.plots.length) return;
      const own = mine.filter((b) => (b.pen ?? -1) === i && !b.astray), wild = pen.open && dice() < BROWSED;
      const n = own.reduce((t, b) => t + (dice() < Math.min(0.9, STOCK[b.kind].eats + 0.1) ? 1 : 0), 0) + (wild ? 1 + Math.floor(dice() * (1.5 + pen.plots.length / 40)) : 0);
      const hit = n ? this.s.farms.eaten(pen.plots, n, own.length ? 0.45 : 0.25, dice) : null;
      if (!hit) return;
      news.push(own.length ? `Your ${STOCK[own[0].kind].many} have been in the ${hit}: they want a fence between them.` : `Something has been at the ${hit} in the night, deer by the tracks: a fence would keep them out.`);
    });
  }

  // ---- Saving ----------------------------------------------------------------------------------------------------

  export(): StockSave {
    const works = this.s.homeWorks.export(), craft = this.s.stockcraft;
    if (!this.list.length && !works.length && !craft.mown.size && !Object.keys(this.dung).length) return {};
    return { stock: { day: this.day, n: this.n, beasts: this.list.map((b) => ({ ...b })), pens: JSON.parse(JSON.stringify(this.pens)) as Record<string, Pen[]>, dung: { ...this.dung }, works, news: [...this.news], mown: Object.fromEntries(craft.mown), ...(craft.post ? { fence: [...craft.post] as [number, number] } : {}) } };
  }

  import(d: StockSave | undefined): void {
    const x = d?.stock;
    this.list = (x?.beasts ?? []).filter((b) => b.kind in STOCK).map((b) => ({ ...b }));
    this.pens = x?.pens ?? {};
    this.dung = { ...(x?.dung ?? {}) };
    this.news = [...(x?.news ?? [])];
    this.day = x?.day ?? -1;
    this.n = x?.n ?? this.list.length;
    this.live.clear();
    this.labels.clear();
    this.dirty = true;
    this.s.homeWorks.import(x?.works);
    this.s.stockcraft.mown = new Map(Object.entries(x?.mown ?? {}));
    this.s.stockcraft.post = x?.fence ? [...x.fence] : null;
  }
}
