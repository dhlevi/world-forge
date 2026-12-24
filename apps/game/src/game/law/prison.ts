/**
 * Days in the cells, spent in a cell (docs/design/justice.md, J2): in a city with a prison keep, one
 * of the plain cells of its galleries (worker/prison.ts), or the condemned cell to wait for the
 * rope; elsewhere the lockup, the court's own building with its doors kept locked. Searched on the
 * way in (all but the clothes they stand in, to the stores), fed twice a day, given water at need,
 * their wounds seen to; a day or an hour waited at a time; let out at the prison's gate (the
 * lockup's door) with what was taken given back, and the record clear. One found out of the cell
 * before their time has escaped (J4 will make it a crime, and a hunt).
 *
 * Part of the session (game/session.ts), saved (`SaveParts.prison`), ticked after the body each
 * action (game/turn.ts).
 */
import { GROUND_TILES, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { hashString } from '@worldforge/core/gen/rng';
import { TILE_M } from '@worldforge/core/local/chunk';
import { Inventory } from '../../actors/items/inventory';
import { defOf, makeItem, type Item } from '../../actors/items/item';
import { careFor } from '../../rules/treatment';
import type { PrisonPit as PitPlan, PrisonPlace } from '../../worker/prison';
import { Mood, Skills } from '../../actors/components/index';
import { check } from '../../actors/checks';
import { background } from '../../app/errors';
import type { CourtView } from './court';
import { PIT_DAYS, PrisonPit, type Cellmate } from './pit';
import { Breakout, type RescueData } from './breakout';
import type { PlaySession } from '../session';

/** The gaoler's care of the wounds a prisoner comes in with, and each morning after (0 to 1: rules/treatment.ts). */
export const CELL_CARE = 0.5;
/** Bread twice a day (kcal each, with its water, litres), at these hours; water between when thirst runs low. */
export const BREAD_KCAL = 850, BREAD_WATER = 0.8, MEAL_HOURS = [8, 18], THIRSTY = 0.6, SIP = 0.5;
/** The hour the gaoler looks the prisoner over. */
export const CARE_HOUR = 9;
/** The longest term served in the lockup where there is no prison; longer, the cart to the nearest (J3). */
export const LOCKUP_DAYS = 5;
/** The cart: km an hour, on the road from CART_FROM to CART_TO (hours of the day: CART_HOURS a day). */
export const CART_KMH = 4, CART_FROM = 6, CART_TO = 19, CART_HOURS = CART_TO - CART_FROM;
/** Slipping the bonds at the night's halt: against this. */
export const SLIP_DC = 50;
/** The search: Sleight of Hand against this keeps the small things (`HIDEABLE`) and a little coin (at most HIDE_COPPER) hidden. */
export const HIDE_DC = 35, HIDE_COPPER = 40;
const HIDEABLE = new Set(['lockpicks', 'knife', 'key']);
/** Searching the cell (once a day): Survival against this finds something to pick a lock with. */
export const FIND_DC = 55;
/** The turnkey at a meal: a bribe (copper, by the law's harshness), and talk (Persuasion or Deception, the better) against TALK_DC; a bribe makes it easier. */
export const BRIBE = 30, TALK_DC = 60, BRIBE_EASES = 25, FUMBLE_DAYS = 2;
/** Scraping at the wall by night: a night's work with a knife, with a pick or a spade (shares of the way through); the chance a night of being caught at it. */
export const DIG_KNIFE = 1 / 14, DIG_TOOL = 1 / 4, DIG_CAUGHT = 0.08, CAUGHT_DAYS = 3;
/** Loose in the prison: out once this far from its gate on the street, or on the road. */
export const LOOSE_FAR = 20;
/** Turnkeys out looking for one missed. */
export const TURNKEYS = 3;
/** Recaptured: days added to the term. */
export const RECAPTURE_DAYS = 5;
/** The lockup: the most floor tiles a building may have to be one (a hall, not a whole street). */
const LOCKUP_MOST = 400;

/** What the prison keeps of a prisoner (saved). */
export interface PrisonData {
  place: { id: string; name: string };
  /** The prison's name ("the Black Keep"), or the lockup's building. */
  prison: string;
  kind: 'cell' | 'lockup' | 'guarded' | 'cart';
  z: number | null;
  /** The floor they are held on, and the doors kept locked. */
  tiles: [number, number][];
  doors: [number, number][];
  /** When they are let out (or, condemned, hanged). */
  until: number;
  condemned: boolean;
  /** For the rope. */
  charge: string;
  /** Where they are let out (the gate on the street). */
  gate: [number, number];
  /** What was taken at the search, and the purse. */
  gear: Item[];
  copper: number;
  purse?: Record<string, number>;
  /** A day in the stocks to come at the end; a deserter's sentence. */
  stocks: boolean;
  deserted: boolean;
  /** The last hour looked to (game hours). */
  hourAt: number;
  /** On the road to a prison (J3): where, from where, the km left, and whether they tried their bonds tonight. */
  cart?: { to: PrisonPlace; from: [number, number]; left: number; tried: boolean };
  /** Out of the cell, not yet out of the prison (J4); and missed, the turnkeys out looking. */
  loose?: boolean;
  missed?: boolean;
  /** Where what was taken lies (the guard post: the galleries' level), and what it was (uids). */
  stores?: [number, number];
  stored?: string[];
  /** The day the cell was last searched; the meal (game hour) the turnkey was last spoken to; the wall scraped so far (0 to 1). */
  searchedDay?: number;
  metAt?: number;
  dug?: number;
  /** The prison's pit (J4: game/law/pit.ts), kept to throw them in; whether they are in it; the loose stone found, the tunnel dug (0 to 1), walled up; the cellmate. */
  pit?: PitPlan;
  inPit?: boolean;
  stone?: boolean;
  tunnel?: number;
  walled?: boolean;
  mate?: Cellmate;
  /** Someone from the wanderer's life coming to break them out (J5: game/law/breakout.ts), once asked of the term. */
  rescue?: RescueData;
  rescueAsked?: boolean;
}

/** One broken out of gaol (J4): wanted across the realm, and hunted on its roads. */
export interface Fugitive {
  /** The realm whose law wants them (its id and name: game/law/reputation.ts, `here`). */
  realm: { id: string; name: string } | null;
  /** The court that sentenced them, the prison they broke out of, and the days of the term left. */
  place: { id: string; name: string };
  prison: string;
  days: number;
  since: number;
  charge: string;
}

/** What the prison part saves: who is held, and one broken out. (A save of J2 or J3 saved the held alone.) */
export type PrisonSave = PrisonData | { held: PrisonData | null; fugitive: Fugitive | null } | null;

/** What a committal begins with, whatever the place. */
type Base = Pick<PrisonData, 'place' | 'until' | 'condemned' | 'charge' | 'stocks' | 'deserted' | 'hourAt' | 'gear' | 'copper' | 'purse'>;

/** What is asked of the prison (game/law/court.ts, `carryOut`). */
export interface Committal {
  place: { id: string; name: string };
  days: number;
  stocks: boolean;
  deserted: boolean;
  condemned: boolean;
  charge: string;
}

export class Prison {
  d: PrisonData | null = null;
  /** Broken out of gaol (J4): wanted across the realm, hunted on the roads. */
  fugitive: Fugitive | null = null;
  /** The cell's lines for the dialog (not saved). */
  private lines: string[] = [];
  /** The pit and its tunnel (J4), and rescue (J5). */
  readonly pit: PrisonPit;
  readonly breakout: Breakout;

  constructor(private readonly s: PlaySession) {
    this.pit = new PrisonPit(this, s);
    this.breakout = new Breakout(this, s);
  }

  private get g() {
    return this.s.game;
  }

  /** The cart's coming to the prison, once it has (the tests wait on it). */
  delivered: Promise<void> = Promise.resolve();
  /** Coming off the cart at the prison (the town's map entered: game/session.ts, `toLocal`). */
  landing = false;

  /** Held in a cell or the lockup now (or bound in the cart). */
  get active(): boolean {
    return !!this.d;
  }

  /** A door kept locked on the prisoner (game/session-wiring.ts, `barred`). */
  lockedAt(x: number, y: number): boolean {
    const d = this.d;
    return !!d && !d.loose && this.g.z === d.z && d.doors.some(([a, b]) => a === x && b === y);
  }

  /**
   * Taken to the cells: to the city's prison keep where there is one (the walk there passes); else,
   * for a long term, carted to the nearest prison (J3: `cartTo`); else the lockup. Searched; set down
   * in the cell, its gate shut and locked. Resolves once there (or in the cart).
   */
  async commit(c: Committal): Promise<void> {
    const g = this.g, s = this.s, p = s.player, inv = p?.get(Inventory);
    if (!p || !inv) return;
    const until = c.condemned ? Math.ceil(g.time / 86400) * 86400 + 6 * 3600 : g.time + (c.days + (c.stocks ? 1 : 0)) * 86400;
    const base: Base = { place: c.place, until, condemned: c.condemned, charge: c.charge, stocks: c.stocks, deserted: c.deserted, hourAt: Math.floor(g.time / 3600), gear: [], copper: 0 };
    const keep = this.keepPlace();
    if (keep && (await this.toCell(base, keep.lon, keep.lat, true))) return this.arrived();
    // A long term, and no prison here: the cart to the nearest (J3).
    if (!c.condemned && c.days > LOCKUP_DAYS && (await this.cartTo(base))) return;
    // The lockup: the building the court sits in, its doors locked; or, with none, held under guard where they stand.
    const room = this.lockup();
    this.d = { ...base, prison: room ? 'the lockup' : 'the watch', kind: room ? 'lockup' : 'guarded', z: g.z, tiles: room?.tiles ?? this.about(2), doors: room?.doors ?? [], gate: room?.doors[0] ?? [g.px, g.py] };
    this.search();
    this.tell([c.condemned
      ? 'You are held in the lockup under guard, to wait for the dawn.'
      : room ? `You are searched and locked in the lockup: ${this.daysWords()}.` : `You are searched and held under guard, chained where you are: ${this.daysWords()}.`]);
    this.arrived();
  }

  /** In the cells at last: the wounds seen to, the map drawn, the cell's dialog. */
  private arrived(): void {
    const p = this.s.player, g = this.g;
    if (p && careFor(p, g.time, CELL_CARE).done.length) this.tell(['The gaoler sees to your wounds.'], false);
    this.breakout.plan();
    g.refresh();
    void this.s.loadAround(8);
    this.s.host.court?.();
  }

  /**
   * Into a cell of the prison keep about a place (its prison block's lon/lat): its cells asked of the
   * worker, one chosen (the condemned cell for the rope), searched (if not already, in the cart),
   * set down there, its gate shut and locked. `walk`: the march there from where they stand passes.
   * False if there are no cells to be had there.
   */
  private async toCell(base: Base, lon: number, lat: number, walk: boolean): Promise<boolean> {
    const s = this.s, g = this.g;
    if (!s.world.request) return false;
    const [kx, ky] = this.tileOf(lon, lat);
    const cells = await s.world.request('prisonCells', { x: kx, y: ky }).catch(() => null);
    if (!cells || !(base.condemned ? cells.condemned : cells.cells.length)) return false;
    const cell = base.condemned ? cells.condemned! : cells.cells[hashString(`${s.o.gameId}#cell#${Math.floor(g.time / 86400)}`) % cells.cells.length];
    if (walk) {
      // The walk to the prison keep, under guard.
      const [px, py] = this.tileOf(...s.travel.party());
      this.held(() => s.advance(Math.hypot(cells.gate[0] - px, cells.gate[1] - py) * 1.5 + 10 * 60));
    }
    const searched = !!this.d;
    this.d = { ...base, prison: cells.name, kind: 'cell', z: cells.z, tiles: cell.tiles, doors: [cell.door], gate: cells.gate };
    if (!searched) this.search();
    g.setFloor(cells.z);
    g.px = cell.x;
    g.py = cell.y;
    // What was taken goes to the guard post, to lie there until the term is served (or the prisoner fetches it: J4).
    if (cells.stores && this.d.gear.length) {
      g.ground.put(cells.stores[0], cells.stores[1], this.d.gear.map((it) => ({ ...it })));
      this.d.stores = cells.stores;
      this.d.stored = this.d.gear.map((it) => it.uid);
      this.d.gear = [];
    }
    const bars = objectId('bars');
    if (bars !== undefined && OBJECT_TILES[g.map.objectAt(cell.door[0], cell.door[1], cells.z)]?.name === 'bars_open') g.map.setObjectAt(cell.door[0], cell.door[1], cells.z, bars);
    if (cells.pit) this.d.pit = cells.pit;
    // The longest terms are served in the pit (J4).
    const long = !base.condemned && base.until - g.time >= PIT_DAYS * 86400;
    if (long && this.pit.throwIn(`You are ${walk ? 'marched to' : 'handed over at the gate of'} ${cells.name}${searched ? '' : ' and searched'}. A term so long is not served in the galleries: ${this.daysWords()}.`)) return true;
    this.tell([base.condemned
      ? `You are taken down to the condemned cell of ${cells.name}, to wait for the dawn.`
      : `You are ${walk ? 'marched to' : 'handed over at the gate of'} ${cells.name}, ${searched ? '' : 'searched, '}and locked in a cell of its galleries: ${this.daysWords()}.`]);
    return true;
  }

  // ---- The cart (J3) ------------------------------------------------------------------------------

  /**
   * A long term in a town with no prison: the nearest prison keep or fort (worker/prison.ts), and
   * the cart there over the days of the road, on the travel map, bound. Only where the road leaves
   * a day at least of the term to serve in the cell. False if there is no such prison, or the road
   * cannot be taken (the travel map refuses).
   */
  private async cartTo(base: Base): Promise<boolean> {
    const s = this.s, g = this.g;
    if (!s.world.request) return false;
    const [lon, lat] = s.travel.party();
    const to = await s.world.request('nearestPrison', { lon, lat }).catch(() => null);
    if (!to || to.km < 1) return false;
    const roadDays = Math.ceil(to.km / (CART_KMH * CART_HOURS));
    if (roadDays * 86400 >= base.until - g.time - 86400) return false;
    s.toTravel({ quiet: true });
    if (s.state.mode !== 'travel') return false;
    this.d = { ...base, prison: to.name, kind: 'cart', z: null, tiles: [], doors: [], gate: [g.px, g.py], cart: { to, from: [lon, lat], left: to.km, tried: false } };
    this.search();
    this.tell([`There is no prison in ${base.place.name}. You are searched, bound, and thrown into the prison cart for ${to.name}${to.town ? ` in ${to.town}` : ''}, ${Math.round(to.km)} km away: about ${roadDays} day${roadDays === 1 ? '' : 's'} on the road. The days on the road count toward your term.`]);
    s.redraw();
    s.host.court?.();
    return true;
  }

  /** Whether the cart has stopped for the night (the guards' fire, the prisoner chained to a wheel). */
  private halted(): boolean {
    const hour = Math.floor(this.g.time / 3600) % 24;
    return hour < CART_FROM || hour >= CART_TO;
  }

  /** The cart's hours: each hour of the day on the road brings it nearer; arrived, the prison. */
  private ride(hours: number): void {
    const d = this.d, g = this.g;
    if (!d?.cart) return;
    for (let h = 0; h < hours && this.d === d && !this.s.state.dead; h++) {
      const moving = !this.halted();
      g.activity = moving ? 'travel' : 'sleep';
      g.time += 3600;
      if (moving) {
        d.cart.left = Math.max(0, d.cart.left - CART_KMH);
        const f = 1 - d.cart.left / Math.max(1, d.cart.to.km);
        this.s.travel.placeAt(d.cart.from[0] + (d.cart.to.lon - d.cart.from[0]) * f, d.cart.from[1] + (d.cart.to.lat - d.cart.from[1]) * f);
      }
      g.updateHud();
      if (!d.cart.left) {
        this.delivered = this.deliver();
        background(this.delivered, 'the prison cart');
        return;
      }
    }
    g.activity = 'rest';
    this.s.redraw();
  }

  /** At the prison: off the cart, through the gate, into a cell (a keep's among its city's places; a fort's at its middle). */
  private async deliver(): Promise<void> {
    const d = this.d, s = this.s;
    if (!d?.cart) return;
    const to = d.cart.to;
    let at: [number, number] = [to.lon, to.lat];
    if (to.kind === 'keep' && to.siteId) {
      const r = await s.world.site(to.siteId, { lon: to.lon, lat: to.lat }).catch(() => null);
      const pl = r?.site?.places.find((p) => p.role === 'prison' && p.z === undefined);
      if (pl) at = [pl.lon, pl.lat];
    }
    // (The cart left behind.)
    const base: Base = { place: d.place, until: d.until, condemned: d.condemned, charge: d.charge, stocks: d.stocks, deserted: d.deserted, hourAt: d.hourAt, gear: d.gear, copper: d.copper, ...(d.purse ? { purse: d.purse } : {}) };
    this.landing = true;
    try {
      s.toLocalAt(at[0], at[1]);
    } finally {
      this.landing = false;
    }
    await s.loadAround(8);
    if (await this.toCell(base, at[0], at[1], false)) return this.arrived();
    // No cells to be had (the keep not found where it should be): held under guard at the gate.
    this.d = { ...base, prison: to.name, kind: 'guarded', z: this.g.z, tiles: this.about(2), doors: [], gate: [this.g.px, this.g.py] };
    this.tell([`You are handed over at ${to.name}, and chained under guard in its yard: ${this.daysWords()}.`]);
    this.arrived();
  }

  /** Slipping the bonds at the night's halt: Sleight of Hand or Athletics, the better; once a night. */
  private slip(): void {
    const d = this.d, g = this.g, a = this.s.player;
    if (!d?.cart || !a) return;
    d.cart.tried = true;
    const sk = a.get(Skills);
    const skill = (sk?.effective('sleight') ?? 0) >= (sk?.effective('athletics') ?? 0) ? 'sleight' : 'athletics';
    const r = check(a, skill, { difficulty: SLIP_DC, now: g.time });
    if (r.ok) {
      this.tell([`In the dark you work your hands free of the cord and slip away from the guards' fire into the night (${skill === 'sleight' ? 'Sleight of Hand' : 'Athletics'}: ${r.grade}). What they took from you stays in the cart.`]);
      this.escaped('slip');
      return;
    }
    this.s.health()?.hurt({ kind: 'bruise', sev: 2 + g.dice.random() * 3, cause: 'a beating by the guards', now: g.time });
    this.tell([`You strain at the cord, and a guard sees it: you are beaten and bound tighter (${skill === 'sleight' ? 'Sleight of Hand' : 'Athletics'}: ${r.grade}). There is no more trying tonight.`]);
  }

  /** The cart's dialog. */
  private cartView(): CourtView {
    const d = this.d!, c = d.cart!, halted = this.halted();
    const days = Math.ceil(c.left / (CART_KMH * CART_HOURS));
    const lines = [...this.lines, halted
      ? `The cart has stopped for the night. ${Math.round(c.left)} km to ${d.prison}.`
      : `The cart jolts on toward ${d.prison}: ${Math.round(c.left)} km to go, about ${days} day${days === 1 ? '' : 's'}.`];
    const options: CourtView['options'] = halted
      ? [{ id: 'sleep', label: 'Sleep until the morning', why: null }, { id: 'slip', label: 'Try to slip your bonds (Sleight of Hand or Athletics)', why: c.tried ? 'You have tried once tonight.' : null }]
      : [{ id: 'ride', label: 'Ride on to the night\'s halt', why: null }];
    options.push({ id: 'arrive', label: 'Ride on to the prison', why: null });
    return { stage: 'cart', title: 'In the prison cart', lines, charges: d.charge, fine: 0, purse: 0, options };
  }

  /** The time left, in words. */
  daysWords(): string {
    const d = this.d;
    if (!d) return '';
    const h = Math.max(0, Math.ceil((d.until - this.g.time) / 3600));
    return h >= 36 ? `${Math.round(h / 24)} days to serve` : `${h} hour${h === 1 ? '' : 's'} to serve`;
  }

  /** Runs with the wanderer held (the bubble about them waits: game/law/justice.ts). */
  private held(f: () => void): void {
    this.s.justice.held = true;
    try {
      f();
    } finally {
      this.s.justice.held = false;
    }
  }

  /** A place's tile on the local map. */
  private tileOf(lon: number, lat: number): [number, number] {
    const [mx, my] = this.s.travel.frame.fromLL(lon, lat);
    return [Math.floor(mx / TILE_M), Math.floor(-my / TILE_M)];
  }

  /** The prison keep of the settlement, if it has one (its places of note). */
  private keepPlace() {
    const site = this.s.settlementSite() ?? this.s.hereSite();
    return site?.places.find((p) => p.role === 'prison' && p.z === undefined) ?? null;
  }

  /** The building the wanderer stands in (roofed floor, bounded by its doors), for the lockup. */
  private lockup(): { tiles: [number, number][]; doors: [number, number][] } | null {
    const g = this.g, map = g.map;
    if (g.z !== null) return null;
    const roofed = (x: number, y: number) => map.roofsIn(x, y, x, y).length > 0;
    const door = (x: number, y: number) => /door|gate|portcullis|bars/.test(OBJECT_TILES[map.objectAt(x, y, null)]?.name ?? '');
    if (!roofed(g.px, g.py)) return null;
    const seen = new Set<string>([`${g.px},${g.py}`]), stack: [number, number][] = [[g.px, g.py]];
    const tiles: [number, number][] = [], doors: [number, number][] = [];
    while (stack.length) {
      const [x, y] = stack.pop()!;
      tiles.push([x, y]);
      if (tiles.length > LOCKUP_MOST) return null;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, k = `${nx},${ny}`;
        if (seen.has(k)) continue;
        seen.add(k);
        if (door(nx, ny)) doors.push([nx, ny]);
        else if (roofed(nx, ny) && map.passable(nx, ny)) stack.push([nx, ny]);
        else if (!roofed(nx, ny) && map.passable(nx, ny)) return null; // open to the street: not a building
      }
    }
    return doors.length ? { tiles, doors } : null;
  }

  /** The tiles about the wanderer (held under guard where they stand). */
  private about(r: number): [number, number][] {
    const out: [number, number][] = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) out.push([this.g.px + dx, this.g.py + dy]);
    return out;
  }

  /** The search: all but the clothes they stand in (not armour, not jewels) taken to the stores, and the purse. */
  private search(): void {
    const d = this.d!, inv = this.s.player?.get(Inventory);
    if (!inv) return;
    const keep = (it: Item) => it.loc?.at === 'worn' && !!defOf(it).wear && !defOf(it).wear!.armour && !defOf(it).wear!.jewel;
    const kept = new Set(inv.d.items.filter(keep).map((it) => it.uid));
    // Small things hidden from the search (Sleight of Hand): a pick, a knife, a key, a little coin (J4).
    const a = this.s.player;
    let hid = 0;
    const small = inv.d.items.filter((it) => !kept.has(it.uid) && HIDEABLE.has(it.def));
    if (a && (small.length || inv.money() > 0)) {
      const r = check(a, 'sleight', { difficulty: HIDE_DC, now: this.g.time });
      if (r.ok) {
        // (Palmed from the pack, they are kept about the person: at the belt.)
        for (const it of small) {
          kept.add(it.uid);
          if (it.loc?.at === 'in' || it.loc?.at === 'strap') it.loc = { at: 'belt' };
        }
        hid = inv.lose(Math.min(inv.money(), HIDE_COPPER));
        const what = [...new Set(small.map((it) => defOf(it).name))];
        if (what.length || hid) this.tell([`You keep ${[...what, ...(hid ? [`${hid} copper`] : [])].join(' and ')} hidden from the search (Sleight of Hand: ${r.grade}).`], false);
      }
    }
    d.gear = inv.d.items.filter((it) => !kept.has(it.uid));
    inv.d.items = inv.d.items.filter((it) => kept.has(it.uid));
    d.copper = inv.d.copper;
    inv.d.copper = 0;
    if (inv.d.purse) {
      d.purse = { ...inv.d.purse };
      inv.d.purse = {};
    }
    inv.earn(hid, undefined, 'small');
    this.s.player?.changed();
  }

  /** The prison's day about the prisoner: meals, water, the gaoler's care, the end of the term; and one found out of the cell. */
  tick(t: number): void {
    const d = this.d, g = this.g;
    if (!d || this.s.state.dead) return;
    // Loose in the prison (J4): out once far enough from its gate, or on the road; missed at the turnkey's round.
    if (d.loose) {
      const now = Math.floor(t / 3600);
      if (this.s.state.mode === 'travel' || (g.z === null && Math.max(Math.abs(g.px - d.gate[0]), Math.abs(g.py - d.gate[1])) > LOOSE_FAR)) return this.escaped('out');
      if (!d.missed) for (let h = d.hourAt + 1; h <= now; h++) if (MEAL_HOURS.includes(h % 24)) return this.missed();
      d.hourAt = now;
      return;
    }
    // In the pit: the stone found in passing, the cellmate in the cell.
    if (d.inPit) {
      this.pit.watch();
      this.pit.ensureMate();
    }
    // Out of the cell before their time (a lock picked, a turnkey talked round, magic): loose (J4).
    if (d.kind !== 'cart' && (g.z !== d.z || !this.within(g.px, g.py))) {
      if (d.kind === 'guarded') return this.escaped('out');
      d.loose = true;
      this.tell([`You are out of ${d.kind === 'cell' ? 'your cell' : d.prison}! Find your way out before you are missed at the turnkey's round.${d.stores ? ' What they took from you is at the guard post.' : ''}`]);
      return;
    }
    const n = this.s.needs(), p = this.s.player;
    const now = Math.floor(t / 3600);
    for (let h = d.hourAt + 1; h <= now; h++) {
      const hour = h % 24;
      if (MEAL_HOURS.includes(hour)) {
        // Found in the pit's tunnel at the round (J4): it is walled up.
        if (this.pit.atRound()) {
          d.hourAt = h;
          return;
        }
        n?.eat(BREAD_KCAL, BREAD_WATER);
        if (h === now) g.say(`The turnkey pushes bread and a jug of water through the ${d.inPit ? 'slot in the door' : 'bars'}.`);
        // Someone from the wanderer's life come to see them (J5).
        if (this.breakout.hour(h)) {
          d.hourAt = h;
          return;
        }
      }
      if (n && n.bars().thirst < THIRSTY) n.drink(SIP);
      if (hour === CARE_HOUR && p) careFor(p, h * 3600, CELL_CARE);
    }
    d.hourAt = now;
    if (t >= d.until) {
      if (d.condemned) this.hang();
      else this.release();
    }
  }

  private within(x: number, y: number): boolean {
    return this.d!.tiles.some(([a, b]) => a === x && b === y) || this.pit.inTunnel(x, y);
  }

  /** The term served: the gear given back, out at the gate, the record clear. */
  private release(): void {
    const d = this.d!, g = this.g, p = this.s.player, n = this.s.needs();
    this.giveBack();
    this.pit.dropMate();
    this.d = null;
    if (d.stocks && p) {
      p.get(Mood)?.add({ id: 'stocks', text: 'Shamed in the stocks', value: -10, until: g.time + 5 * 86400 });
      n?.stain(40);
      this.s.law.deed(d.place, 'put in the stocks', -5, g.time);
    }
    this.s.law.served(d.place.id);
    // A deserter's sentence served: the realm has had its due (game/law/desertion.ts).
    if (d.deserted) this.s.desertion.clear('sentence');
    if (d.kind === 'cell') {
      g.setFloor(null);
      const [x, y] = this.freeNear(d.gate[0], d.gate[1]);
      g.px = x;
      g.py = y;
    }
    this.tell([d.kind === 'cell'
      ? `Your time is served. The turnkeys give back what they took and put you out at the gate of ${d.prison}, and tell you to mind yourself.`
      : 'Your time is served. You are given back what was taken and let go, and told to mind yourself.']);
    g.refresh();
    this.s.host.court?.();
  }

  /** What the search took, given back (the coin too). */
  private giveBack(): void {
    const d = this.d!, inv = this.s.player?.get(Inventory), g = this.g;
    if (!inv) return;
    // What lies at the guard post (what is still there of it).
    if (d.stores && d.stored?.length) {
      const z0 = g.z;
      if (g.z !== d.z) g.setFloor(d.z);
      for (const uid of d.stored) d.gear.push(...g.ground.take(d.stores[0], d.stores[1], uid));
      if (g.z !== z0) g.setFloor(z0);
      d.stored = [];
    }
    inv.d.items.push(...d.gear);
    inv.d.copper += d.copper;
    if (d.purse) for (const [k, v] of Object.entries(d.purse)) inv.d.purse = { ...inv.d.purse, [k]: (inv.d.purse?.[k] ?? 0) + v };
    d.gear = [];
    this.s.player?.changed();
  }

  /** A walkable tile by the gate (on the street). */
  freeNear(x: number, y: number): [number, number] {
    const map = this.g.map;
    for (let r = 1; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (map.passableAt(x + dx, y + dy, null) && !GROUND_TILES[map.groundAt(x + dx, y + dy, null)]?.water) return [x + dx, y + dy];
    }
    return [x, y];
  }

  /** The dawn: the rope. */
  private hang(): void {
    const d = this.d!;
    this.d = null;
    this.tell(['The dawn comes grey. You are led out to the gallows before a murmuring crowd.']);
    this.s.health()?.die(`hanged for ${d.charge} in ${d.place.name}`);
    this.g.updateHud();
  }

  /**
   * Broken out (J4): out of the prison (`out`: far from its gate, or on the road), or missed at the
   * turnkey's round while still within (`missed`: the bell rung). Escaping is a crime of its own, the
   * term left with it; the realm's watch know their face; what was taken stays where it lies.
   */
  private escaped(how: 'out' | 'missed' | 'slip' | 'dug' | 'tunnel'): void {
    const d = this.d!, g = this.g;
    // Who goes with them: the cellmate out of the pit, the one who came for them (J5).
    const mate = how === 'tunnel' ? this.pit.parting() : '';
    const helped = how === 'out' ? this.breakout.parting() : '';
    if (how !== 'tunnel') this.pit.dropMate();
    this.d = null;
    const days = Math.max(1, Math.ceil((d.until - g.time) / 86400));
    this.s.law.crime(d.place, 'escape', d.prison, 1, g.time, days);
    this.fugitive = { realm: this.s.desertion.here() ?? null, place: d.place, prison: d.prison, days, since: g.time, charge: d.charge };
    if (d.cart) this.fugitive.realm = this.s.desertion.here() ?? this.fugitive.realm;
    const where = d.stores ? ' What they took from you lies at its guard post still.' : d.gear.length ? ' What they took from you is lost to you.' : '';
    this.tell([
      how === 'missed' ? `The turnkey finds your cell empty, and the bell of ${d.prison} rings out: you are missed!${where}`
        : how === 'dug' ? `You break through into an old drain, and crawl along it until it lets you out beyond the walls of ${d.prison}.${where}`
          : how === 'tunnel' ? `The last of the earth gives way into the old drain, and you crawl along it until it lets you out beyond the walls of ${d.prison}.${mate}${where}`
          : how === 'slip' ? 'You are away.'
            : `You are out of ${d.prison} and away.${helped}${where}`,
      `Escaping from gaol is a crime of its own: the watch of every town of ${this.fugitive.realm?.name ?? 'the realm'} will know your face, and there will be a price on your head.`,
    ], how === 'slip' ? false : true);
    this.s.redraw();
    this.s.host.court?.();
  }

  /**
   * Missed at the turnkey's round, still within (from play, 19 December 2026): the bell rung, and the
   * turnkeys out looking from the empty cell. They know where the prisoner is only as they see them,
   * or are told (world/strife.ts, `seen`).
   */
  private missed(): void {
    const d = this.d!, g = this.g;
    d.missed = true;
    d.hourAt = Math.floor(g.time / 3600);
    const [cx, cy] = d.tiles[0] ?? d.gate;
    this.tell([`The turnkey finds your cell empty, and the bell of ${d.prison} rings out: you are missed! The turnkeys are out looking for you.`]);
    background(this.s.justice.turnkeysOut({ x: cx, y: cy, z: d.z }, TURNKEYS, d.prison), 'the gaol');
    this.s.host.court?.();
  }

  /** Taken again, loose in the prison (game/law/justice.ts, `arrest`): back in the cell, the gate locked again, days added. */
  recapture(by: string): void {
    const d = this.d, g = this.g;
    if (!d) return;
    d.loose = false;
    d.missed = false;
    d.until += RECAPTURE_DAYS * 86400;
    d.hourAt = Math.floor(g.time / 3600);
    this.breakout.spoilt();
    // Thrown in the pit, where there is one (J4).
    if (!this.pit.throwIn(`${by} drags you back. ${RECAPTURE_DAYS} days are added to your term.`)) {
      g.setFloor(d.z);
      [g.px, g.py] = d.tiles[0];
      this.tell([`${by} drags you back to your cell and locks the ${d.inPit ? 'door' : 'gate'} on you. ${RECAPTURE_DAYS} days are added to your term.`]);
    }
    g.refresh();
    this.s.host.court?.();
  }

  /** A cell's lock picked or forced (game/below/locks.ts): open, or (forced, and heard) caught at it. */
  unlock(x: number, y: number, forced: boolean): boolean {
    const d = this.d, g = this.g;
    if (!d) return false;
    if (forced && g.dice.random() < 0.5) {
      d.until += CAUGHT_DAYS * 86400;
      this.s.health()?.hurt({ kind: 'bruise', sev: 3 + g.dice.random() * 3, cause: 'a beating by the turnkeys', now: g.time });
      if (!this.pit.throwIn(`The turnkeys come running at the noise, and beat you for it. ${CAUGHT_DAYS} days are added to your term.`)) this.tell([`The turnkeys come running at the noise, and beat you for it. ${CAUGHT_DAYS} days are added to your term.`]);
      this.s.host.court?.();
      return false;
    }
    d.doors = d.doors.filter(([a, b]) => a !== x || b !== y);
    const o = OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name, open = objectId(o === 'bars' ? 'bars_open' : 'door_open');
    if (open !== undefined) g.map.setObjectAt(x, y, g.z, open);
    return true;
  }

  /** The cell searched for something to pick a lock with (once a day: Survival). */
  private searchCell(): void {
    const d = this.d!, g = this.g, a = this.s.player;
    if (!a || this.pit.search()) return;
    d.searchedDay = Math.floor(g.time / 86400);
    const r = check(a, 'survival', { difficulty: FIND_DC, now: g.time });
    this.wait(1);
    if (r.ok) {
      a.get(Inventory)?.stow(makeItem('lockpicks'));
      a.changed();
      this.tell([`Under the straw you find a bent nail and a strip of tin, worked thin by some prisoner before you: they will do for picks (Survival: ${r.grade}).`]);
    } else this.tell([`You go over the cell inch by inch, and find nothing of use (Survival: ${r.grade}).`]);
  }

  /** The turnkey at a meal: a bribe, or talk. Success: the gate is left unlocked tonight; a fumble, days added. */
  private turnkey(how: 'bribe' | 'talk'): void {
    const d = this.d!, g = this.g, a = this.s.player, inv = a?.get(Inventory);
    if (!a || !inv) return;
    d.metAt = Math.floor(g.time / 3600);
    const sk = a.get(Skills);
    const skill = (sk?.effective('persuasion') ?? 0) >= (sk?.effective('deception') ?? 0) ? 'persuasion' : 'deception';
    const bribe = Math.round(BRIBE * this.s.justice.harshness());
    if (how === 'bribe') {
      if (inv.money() < bribe) return this.tell([`You have not the coin: the turnkey would want ${bribe} copper.`]);
      inv.pay(bribe);
      a.changed();
    }
    const r = check(a, skill, { difficulty: TALK_DC - (how === 'bribe' ? BRIBE_EASES : 0), now: g.time });
    const name = skill === 'persuasion' ? 'Persuasion' : 'Deception';
    if (r.ok) {
      const [x, y] = d.doors[0] ?? [0, 0];
      if (d.doors.length) this.unlock(x, y, false);
      this.tell([how === 'bribe' ? `The turnkey weighs the coin, looks up and down the gallery, and leaves the gate unlocked behind him (${name}: ${r.grade}).` : `You talk to the turnkey as he sets down the bread, and he listens; when he goes, the gate is not locked behind him (${name}: ${r.grade}).`]);
      return;
    }
    if (r.grade === 'fumble') {
      d.until += FUMBLE_DAYS * 86400;
      this.tell([`The turnkey ${how === 'bribe' ? 'pockets the coin and reports you' : 'reports what you said to him'}: ${FUMBLE_DAYS} days are added to your term (${name}: fumble).`]);
      return;
    }
    this.tell([how === 'bribe' ? `The turnkey pockets the coin and goes, the gate locked as ever (${name}: ${r.grade}).` : `The turnkey hears you out, and locks the gate as ever (${name}: ${r.grade}).`]);
  }

  /** A night scraping at the wall (a knife, or a pick or spade if one was had): nearer the old drain behind it; caught now and then. */
  private dig(): void {
    const d = this.d!, g = this.g, inv = this.s.player?.get(Inventory);
    if (!inv) return;
    const tool = inv.d.items.some((it) => it.def === 'pick' || it.def === 'spade' || it.def === 'shovel' || it.def === 'wooden_spade');
    // To the night, then the night's work.
    const hour = Math.floor(g.time / 3600) % 24;
    this.wait(hour >= 22 ? 0 : hour < 2 ? 0 : 22 - hour);
    this.wait(6);
    if (!this.d) return;
    if (g.dice.random() < DIG_CAUGHT) {
      d.dug = 0;
      d.until += CAUGHT_DAYS * 86400;
      if (!this.pit.throwIn(`A turnkey's lamp finds you at the wall. The hole is filled and you are beaten for it: ${CAUGHT_DAYS} days are added to your term.`)) this.tell([`A turnkey's lamp finds you at the wall. The hole is filled and you are beaten for it: ${CAUGHT_DAYS} days are added to your term.`]);
      return;
    }
    d.dug = Math.min(1, (d.dug ?? 0) + (tool ? DIG_TOOL : DIG_KNIFE));
    if (d.dug < 1) {
      this.tell([`You scrape at the mortar through the night, and hide the hole under the straw by morning. (About ${Math.round(d.dug * 100)} in a hundred of the way through.)`]);
      return;
    }
    this.breakOut('dug');
  }

  /** Through the wall or the pit's tunnel (J4): out by the old drain, beyond the walls. */
  breakOut(how: 'dug' | 'tunnel'): void {
    const d = this.d!, g = this.g;
    const [x, y] = this.freeNear(d.gate[0] + 6, d.gate[1] + 6);
    g.setFloor(null);
    g.px = x;
    g.py = y;
    this.escaped(how);
    g.refresh();
  }

  /** Whether the turnkey is at the cell now (a meal's hour), and not yet spoken to at this one. */
  private atMeal(): boolean {
    const d = this.d!, h = Math.floor(this.g.time / 3600);
    return MEAL_HOURS.includes(h % 24) && d.metAt !== h;
  }

  /** Waits to the turnkey's next round (the next meal's hour). */
  private toMeal(): void {
    const g = this.g, hour = Math.floor(g.time / 3600) % 24;
    const next = MEAL_HOURS.map((m) => (m - hour + 24) % 24 || 24).sort((a, b) => a - b)[0];
    this.wait(next);
  }

  // ---- The dialog (screens/court.ts shows it when no arrest is under way) ---------------------------

  tell(lines: string[], fresh = true): void {
    if (fresh) this.lines = [];
    for (const l of lines) {
      this.lines.push(l);
      this.g.say(l);
    }
  }

  view(): CourtView | null {
    const d = this.d;
    if (d?.cart) return this.cartView();
    if (!d) {
      if (!this.lines.length) return null;
      return { stage: 'done', title: 'Let out', lines: [...this.lines], charges: '', fine: 0, purse: 0, options: [{ id: 'close', label: 'Go', why: null }] };
    }
    const lines = [...this.lines];
    const left = Math.ceil((d.until - this.g.time) / 3600);
    if (!d.condemned && !d.loose) lines.push(`${this.daysWords()[0].toUpperCase()}${this.daysWords().slice(1)}.`);
    const waits: CourtView['options'] = d.condemned
      ? [{ id: 'dawn', label: 'Wait for the dawn', why: null }, { id: 'close', label: 'Look about the cell', why: null }]
      : [
        { id: 'hour', label: 'Wait an hour', why: null },
        { id: 'day', label: 'Wait a day', why: null },
        // (Longer stretches for a longer term: from play, 19 December 2026.)
        ...(left > 3 * 24 ? [{ id: 'week' as const, label: 'Wait a week', why: null }] : []),
        ...(left > 24 ? [{ id: 'all' as const, label: `Serve out the rest of your time (${this.daysWords().replace(/ to serve$/, '')})`, why: null }] : []),
        { id: 'close', label: 'Look about the cell', why: null },
      ];
    return {
      stage: 'cell',
      title: d.condemned ? 'The condemned cell' : `In ${d.kind === 'cell' ? `${d.inPit ? 'the pit' : 'a cell'} of ${d.prison}` : d.prison}`,
      lines,
      charges: d.charge,
      fine: 0,
      purse: 0,
      // Someone from the wanderer's life at the door (J5): nothing else until that is settled.
      options: d.loose ? [{ id: 'close', label: 'Find your way out', why: null }] : this.breakout.ways().length ? this.breakout.ways() : [...this.ways(), ...waits],
    };
  }

  /** The ways out offered in the cell's dialog (J4): the turnkey at a meal, the cell searched, the wall scraped. */
  private ways(): CourtView['options'] {
    const d = this.d!, g = this.g, inv = this.s.player?.get(Inventory);
    if (d.kind === 'guarded') return [];
    const out: CourtView['options'] = [];
    const bribe = Math.round(BRIBE * this.s.justice.harshness());
    if (this.atMeal()) {
      out.push({ id: 'bribe', label: `Bribe the turnkey (${bribe} copper)`, why: (inv?.money() ?? 0) < bribe ? 'You have not the coin about you.' : null });
      out.push({ id: 'talk', label: 'Talk the turnkey round (Persuasion or Deception)', why: null });
    } else out.push({ id: 'turnkey', label: "Wait for the turnkey's round", why: null });
    out.push(...this.pit.ways());
    const stoneToFind = d.inPit && !d.stone && !d.walled;
    out.push({ id: 'search', label: stoneToFind ? 'Search the cell (Survival)' : 'Search the cell for something to pick a lock with (Survival)', why: d.searchedDay === Math.floor(g.time / 86400) ? 'You have searched it today.' : null });
    const tool = inv?.d.items.some((it) => ['knife', 'pick', 'spade', 'shovel', 'wooden_spade'].includes(it.def));
    if (d.kind === 'cell' && !d.inPit) out.push({ id: 'dig', label: `Scrape at the wall through the night${d.dug ? ` (${Math.round(d.dug * 100)} in a hundred through)` : ''}`, why: tool ? null : 'You have nothing to dig with.' });
    return out;
  }

  /** A choice in the cell's dialog. */
  choose(id: string): void {
    const g = this.g;
    this.lines = [];
    if (!this.d) return;
    const left = Math.max(1, Math.ceil((this.d.until - g.time) / 3600));
    if (this.d.cart) {
      if (id === 'ride') this.ride(Math.max(1, CART_TO - (Math.floor(g.time / 3600) % 24)));
      else if (id === 'sleep') {
        const hour = Math.floor(g.time / 3600) % 24;
        this.ride(hour >= CART_TO ? 24 - hour + CART_FROM : Math.max(1, CART_FROM - hour));
        if (this.d?.cart) this.d.cart.tried = false;
      } else if (id === 'slip') this.slip();
      else if (id === 'arrive') this.ride(24 * 60);
      return;
    }
    if (id === 'search') return this.searchCell();
    if (id === 'bribe' || id === 'talk') return this.turnkey(id);
    if (id === 'turnkey') return this.toMeal();
    if (id === 'dig') return this.dig();
    if (id === 'mate') return this.pit.talk();
    if (id === 'tunnel') return this.pit.dig();
    if (id === 'go') return this.breakout.go();
    if (id === 'stay') return this.breakout.stay();
    if (id === 'hour') this.wait(1);
    else if (id === 'day') this.wait(Math.min(24, left));
    else if (id === 'week') this.wait(Math.min(7 * 24, left));
    else if (id === 'all') this.wait(left);
    else if (id === 'dawn') this.wait(left);
  }

  /**
   * Hours waited in the cell, asleep by night and resting by day: the prison's day goes on each
   * hour (meals, water, the gaoler), until the hours are up, the term is done, or death. (Not the
   * body's sleep, which wakes at a wound's alarm: in the cells there is nothing to wake for.)
   */
  wait(hours: number): void {
    const g = this.g;
    this.s.travel.stop();
    for (let h = 0; h < hours && this.d && !this.s.state.dead; h++) {
      // A visitor due (J5): the wait ends at their coming, for the prison's day to bring them in.
      const r = this.d.rescue;
      if (r && (r.state === 'here' || (r.state === 'coming' && g.time >= r.at))) break;
      const hour = Math.floor(g.time / 3600) % 24;
      g.activity = hour >= 21 || hour < 6 ? 'sleep' : 'rest';
      g.sleepQuality = 0.6;
      g.time += 3600;
      g.updateHud();
    }
    g.activity = 'rest';
    g.refresh();
  }

  /** Closes the after-word (let out). */
  dismiss(): void {
    this.lines = [];
  }

  export(): PrisonSave {
    const held = this.d ? { ...this.d, tiles: this.d.tiles.map(([a, b]) => [a, b] as [number, number]), doors: this.d.doors.map(([a, b]) => [a, b] as [number, number]), gear: this.d.gear.map((it) => ({ ...it })) } : null;
    return { held, fugitive: this.fugitive ? { ...this.fugitive } : null };
  }

  import(d: PrisonSave | undefined): void {
    if (d && 'held' in d) {
      this.d = d.held ?? null;
      this.fugitive = d.fugitive ?? null;
    } else this.d = d ?? null;
  }

  /** Answered for at last (sentenced again in the realm: game/law/justice.ts). */
  caught(): void {
    this.fugitive = null;
  }
}

