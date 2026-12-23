/**
 * The deck (docs/design/water.md, W6b): the ship one sails in as a place, gone to at any time from the voyage's window
 * (screens/voyage.ts), as going on foot is from the travel map, and left again the same way (T).
 *
 * - **Laid out** (rules/ship.ts) on the local map where the ship is, in a patch of open water of its own, in place of the
 *   worker's; the patch taken up again when the wanderer leaves the deck.
 * - **The voyage goes on** by the world's clock: each hour the ship makes way, the bell goes for meals, and at a day's end what
 *   happens at sea happens, and is answered in the voyage's window, over the deck.
 * - **Aboard** are the crew at their watches and the passengers, the same all the voyage (kept with it in a save); they talk as
 *   anyone does, and have things of their own to say. The wanderer's company and those escorted come on deck with them.
 * - **Pirates** fought come over the rail (game/water/boarding.ts).
 * - **Overboard,** they throw a line.
 *
 * Things left lying about the ship are there again on coming back, till she lands. A game saved on deck is taken up on it, those
 * aboard where they stood, and any fight where it was (game/scene.ts).
 */
import { CULTURES } from '@worldforge/core/names/cultures';
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G, O } from '@worldforge/core/local/tiles';
import { Skills } from '../../actors/components/index';
import { Inventory } from '../../actors/items/inventory';
import type { Item } from '../../actors/items/item';
import { Needs } from '../../actors/needs';
import { background } from '../../app/errors';
import { POSTS } from '../../rules/crew';
import { BOWL, BOWL_KCAL, CREW, GOSSIP, HAUL_S, LINE_S, OBJ, PASSENGERS, PLANS, shipName, TRAVELLERS, type Role, type ShipKind, type ShipPlan } from '../../rules/ship';
import { lookFor } from '../../worker/people';
import type { ChunkData, PlacedPerson, PlanStop, Spot } from '../../worker/protocol';
import type { Resident } from '../../world/population';
import { cap } from '../../util';
import type { PlaySession } from '../session';
import { Boarding } from './boarding';
import type { OwnShip } from './ships';

/** The deck's height, and the hold's level under it. (The water is laid as high as the deck, or its own side would hide it from those at the rail.) */
const DECK_M = 3, BELOW = 0;

export interface DeckData {
  name: string;
  folk: PlacedPerson[];
  roles: Record<string, Role>;
  /** What each passenger says of why they go. */
  why: Record<string, string>;
  /** Things left lying aboard: where in the ship (x, y, below or not), and what. */
  left?: [number, number, boolean, Item[]][];
  /** On deck now: where the ship's plan is laid (its corner), and the map's changes that were there before. */
  on?: { ox: number; oy: number; had: string[]; hourAt?: number };
  /** The day the wanderer last lent a hand. */
  helped?: number;
}

export class Deck {
  readonly boarding: Boarding;
  /** The clock when the last hour aboard was told. */
  private hourAt = 0;
  /** What has come up has been told, and the window opened on it. */
  private called = false;
  /** Gone over the side, since when. */
  private wetAt = 0;
  private coming = false;

  constructor(readonly s: PlaySession) {
    this.boarding = new Boarding(s, this);
  }

  private get g() {
    return this.s.game;
  }
  get data(): DeckData | undefined {
    return this.s.voyages.v?.deck;
  }
  get on(): boolean {
    return !!this.data?.on;
  }
  get kind(): 'ship' | 'river' | 'ferry' {
    return this.s.voyages.v!.kind as 'ship' | 'river' | 'ferry';
  }
  get plan(): ShipPlan {
    const h: ShipKind = this.s.voyages.v!.hull ?? this.kind;
    return PLANS[h];
  }

  // ---- Who is aboard --------------------------------------------------------------------------------

  /** The people of the ship, for the population (game/session-wiring.ts). */
  people(): PlacedPerson[] {
    return this.on ? [...this.data!.folk.filter((p) => !this.s.company.has(p.id)), ...this.boarding.people()] : [];
  }
  /** Those of the ship, by what they do aboard, still living. */
  aboard(...roles: Role[]): PlacedPerson[] {
    const d = this.data;
    return d ? d.folk.filter((p) => !this.s.people.dead.has(p.id) && !this.s.company.has(p.id) && (!roles.length || roles.includes(d.roles[p.id]))) : [];
  }

  /** One of the ship's people, or of those who come against her: named by the culture of the port she sailed from. */
  folk(id: string, trade: string, r: () => number, o: { culture: number; names: { female: boolean; full: string }; rough?: boolean; template?: string; home?: string; skill?: number }): PlacedPerson {
    const age = trade === 'apprentice' ? 16 + Math.floor(r() * 5) : trade === 'widow' || trade === 'scholar' ? 48 + Math.floor(r() * 20) : 20 + Math.floor(r() * 32), who = { female: o.names.female, age }, at: Spot = { x: 0, y: 0, z: null };
    const seed = this.s.o.settings.seed;
    return {
      id, name: o.names.full, given: o.names.full.split(' ')[0], ...who, culture: o.culture, people: CULTURES[o.culture]?.people ?? 'the folk', trade, role: 'head', traits: [], ...(o.skill !== undefined ? { skill: o.skill } : {}),
      means: 'poor', household: 'the ship', homeId: o.home ?? id, ties: [], template: o.template ?? 'craft', day: 0, plan: [], home: at, at: null, facing: 's', look: lookFor(seed, o.culture, who, o.rough ? 'rough' : 'plain', mulberry32(hashString(`${seed}#looks#${id}`))),
    };
  }
  /** So many names of the port's people. */
  async names(key: string, n: number, r: () => number, female = 0.4, from = this.s.voyages.v?.from ?? ''): Promise<{ culture: number; names: { female: boolean; full: string }[] }> {
    const s = this.s, site = await s.world.site(from).catch(() => null), culture = site?.site?.cultureIndex ?? 0;
    const got = s.world.names ? await s.world.names(culture, `${s.o.settings.seed}#${key}`, n).catch(() => null) : null;
    return { culture, names: Array.from({ length: n }, (_, i) => {
      const f = r() < female;
      return { female: f, full: (f ? got?.female[i]?.full : got?.male[i]?.full) ?? (f ? ['Una', 'Brid', 'Hild', 'Maud', 'Sefa'] : ['Arn', 'Tam', 'Odo', 'Wat', 'Kell'])[i % 5] };
    }) };
  }

  /** The ship's name, crew and passengers, made the first time one goes on deck. */
  private async fitOut(): Promise<DeckData> {
    const v = this.s.voyages.v!, own = this.s.ships.aboard(), k = this.kind, r = mulberry32(v.seed ^ 0x3d3c), crew = CREW[k], [lo, hi] = PASSENGERS[k], n = lo + Math.floor(r() * (hi - lo + 1));
    // (Of one's own: her crew, and nobody else. game/water/crew.ts)
    if (own) {
      const c = this.s.ships.crew, hands = c.aboard(own), drill = Math.round((c.best(own, 'boatswain')?.n ?? 0) / 5);
      return { ...(v.deck?.left ? { left: v.deck.left } : {}), ...(v.deck?.helped !== undefined ? { helped: v.deck.helped } : {}), name: own.name, folk: hands.map((h) => ({ ...h.p, skill: (h.p.skill ?? 15) + drill })), roles: Object.fromEntries(hands.map((h) => [h.p.id, POSTS[h.post].role])), why: {} };
    }
    const { culture, names } = await this.names(`ship#${v.seed}`, crew.length + n, r), d: DeckData = { name: shipName(hashString(`${v.kind}#${v.from}>${v.to}#${v.seed % 5}`)), folk: [], roles: {}, why: {} };
    const who = [...TRAVELLERS].map((t) => ({ t, k: r() })).sort((a, b) => a.k - b.k).map((x) => x.t);
    for (let i = 0; i < crew.length + n; i++) {
      const [role, trade] = crew[i] ?? ['passenger' as Role, who[(i - crew.length) % who.length][0]], id = `ship:${v.seed}:${i}`;
      const p = this.folk(id, trade, r, { culture, names: trade === 'widow' ? { ...names[i], female: true } : names[i], rough: role === 'hand', ...(role === 'passenger' ? {} : { skill: 14 + Math.floor(r() * 18) }) });
      d.folk.push(p);
      d.roles[id] = role;
      if (role === 'passenger') d.why[id] = who[(i - crew.length) % who.length][1].replaceAll('{to}', v.toName).replaceAll('{from}', v.fromName);
    }
    return d;
  }

  /** The days of those aboard, by where the ship is laid: their posts, their bunks, the galley. */
  private days(ox: number, oy: number): void {
    const d = this.data!, pl = this.plan, spots = (rows: string[] | undefined, z: number | null, re: RegExp, x0 = 0, x1 = 99): Spot[] =>
      (rows ?? []).flatMap((row, y) => [...row].flatMap((ch, x) => (re.test(ch) && x >= x0 && x <= x1 ? [{ x: ox + x, y: oy + y, z }] : [])));
    const free = spots(pl.deck, null, /\./).filter((t) => t.x > ox + 2), sit = spots(pl.deck, null, /n/), below = !!pl.below;
    const room = (re: RegExp, what: RegExp): Spot[] => {
      const q = pl.rooms.find((x) => what.test(x[5]));
      return q ? spots(q[0] ? pl.below : pl.deck, q[0] ? BELOW : null, re, q[1], q[3]) : [];
    };
    const bunks = spots(pl.deck, null, /B/), guest = below ? room(/B/, /berths/) : [...bunks, ...sit, ...free], fore = below ? room(/B/, /forecastle/) : [...bunks, ...free];
    const berths = below ? room(/,/, /berths/) : free, hold = below ? room(/,/, /hold/) : free, fire = spots(pl.below, BELOW, /G/)[0], galley = fire ? hold.filter((t) => Math.max(Math.abs(t.x - fire.x), Math.abs(t.y - fire.y)) === 1) : free, till = spots(pl.deck, null, /T/)[0], helm: Spot = { x: till.x, y: till.y + (pl.deck[till.y - oy - 1]?.[till.x - ox] === '.' ? -1 : 1), z: null };
    let hand = 0, guests = 0;
    for (const p of d.folk) {
      const r = mulberry32(hashString(`${p.id}#day`)), pick = (l: Spot[]): Spot => l[Math.floor(r() * l.length) % l.length], role = d.roles[p.id], stops: PlanStop[] = [];
      const add = (from: number, to: number, act: PlanStop['act'], place: PlanStop['place'], at: Spot) => stops.push({ from, to, act, place, at });
      if (role === 'passenger') {
        const bed = guest[guests++ % guest.length];
        p.home = bed;
        add(0, 7, 'sleep', 'bed', bed);
        add(7, 12.5, 'leisure', 'work', pick(sit.length && r() < 0.5 ? sit : free));
        add(12.5, 13.5, 'meal', 'table', pick(below ? hold : free));
        add(13.5, 18, 'leisure', 'work', pick(free));
        add(18, 22, 'home', 'home', pick(berths));
        add(22, 24, 'sleep', 'bed', bed);
      } else if (role === 'master') {
        const bed = spots(pl.deck, null, /B/)[0] ?? pick(free);
        p.home = bed;
        add(0, 6, 'sleep', 'bed', bed);
        add(6, 12, 'work', 'work', { x: ox + pl.start[0] - (below ? 0 : 3), y: oy + (below ? 5 : 3), z: null });
        add(12, 14, 'home', 'home', below ? { x: ox + 5, y: oy + 4, z: null } : pick(free));
        add(14, 22, 'work', 'work', { x: ox + 2, y: oy + (below ? 5 : 3), z: null });
        add(22, 24, 'sleep', 'bed', bed);
      } else if (role === 'cook') {
        const bed = fore[hand++ % fore.length];
        p.home = bed;
        add(0, 5, 'sleep', 'bed', bed);
        add(5, 20, 'work', 'work', galley[0] ?? pick(free));
        add(20, 24, 'sleep', 'bed', bed);
      } else {
        // Two watches, turn about: one sleeps the night, the other the morning.
        const night = role === 'mate' || hand % 2 === 1, bed = fore[hand++ % fore.length], post = () => (role === 'helm' ? helm : pick(free));
        p.home = bed;
        if (night) {
          add(0, 7, 'work', 'work', role === 'helm' ? helm : hand === 1 ? helm : post());
          add(7, 14, 'sleep', 'bed', bed);
          add(14, 19, 'work', 'work', post());
          add(19, 20, 'meal', 'table', pick(below ? hold : free));
          add(20, 24, 'work', 'work', post());
        } else {
          add(0, 6, 'sleep', 'bed', bed);
          add(6, 13, 'work', 'work', post());
          add(13, 14, 'meal', 'table', pick(below ? hold : free));
          add(14, 21, 'work', 'work', post());
          add(21, 24, 'sleep', 'bed', bed);
        }
      }
      p.plan = stops;
      // (A plan is for its day: reckoned again each day aboard.)
      p.day = Math.floor(this.g.time / 86400);
      const h = (this.g.time % 86400) / 3600;
      p.at = stops.find((x) => h >= x.from && h < x.to)?.at ?? p.home;
    }
  }

  // ---- The ship on the map --------------------------------------------------------------------------

  private patch(on: { ox: number; oy: number }): [number, number][] {
    const cx = Math.floor((on.ox + 12) / CHUNK), cy = Math.floor((on.oy + 4) / CHUNK), out: [number, number][] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) out.push([cx + dx, cy + dy]);
    return out;
  }
  /** Whether a chunk is of the ship's patch of water: the worker's is not wanted there meanwhile. */
  holds(cx: number, cy: number): boolean {
    const on = this.data?.on;
    return !!on && this.patch(on).some(([x, y]) => x === cx && y === cy);
  }
  /** Whether a tile is of the ship herself (or a boat made fast to her). */
  private hull(x: number, y: number, z: number | null): boolean {
    const n = this.g.map.groundAt(x, y, z);
    return z !== null || n === G('planks') || n === G('floor_boards');
  }

  private lay(ox: number, oy: number): void {
    const N = CHUNK * CHUNK, pl = this.plan, river = this.kind === 'river', d = this.data!, at = (rows: string[] | undefined, x: number, y: number) => rows?.[y]?.[x] ?? ' ';
    const areas = ['', `The deck of ${d.name}`, ...pl.rooms.map((r) => `${cap(r[5])}, ${d.name}`), river ? 'The river' : 'The open sea'];
    const area = (low: boolean, x: number, y: number) => {
      const i = pl.rooms.findIndex((r) => r[0] === low && x >= r[1] && x <= r[3] && y >= r[2] && y <= r[4]);
      return i >= 0 ? i + 2 : 1;
    };
    for (const [cx, cy] of this.patch({ ox, oy })) {
      const ground = new Uint8Array(N), object = new Uint8Array(N), elev = new Int16Array(N).fill(DECK_M), ar = new Uint16Array(N), salt = new Uint8Array(N), low = { z: BELOW, ground: new Uint8Array(N), object: new Uint8Array(N), area: new Uint16Array(N) };
      for (let ly = 0; ly < CHUNK; ly++) for (let lx = 0; lx < CHUNK; lx++) {
        const k = ly * CHUNK + lx, x = cx * CHUNK + lx - ox, y = cy * CHUNK + ly - oy, off = Math.abs(y - 2.5) + ((hashString(`${cx * CHUNK + lx >> 3}`) % 3) - 1), ch = at(pl.deck, x, y);
        ar[k] = areas.length - 1;
        ground[k] = river ? (off > 14 ? G('grass_lush') : off > 13 ? G('mud') : G('river_deep')) : G('water_deep');
        if (river && off > 13 && off < 16 && (lx * 7 + ly * 3) % 5 === 0) object[k] = O('reeds');
        salt[k] = river ? 0 : 1;
        if (ch !== ' ') {
          ground[k] = /[,Bt+#Cl]/.test(ch) ? G('floor_boards') : G('planks');
          object[k] = OBJ[ch] ? O(OBJ[ch]) : 0;
          ar[k] = area(false, x, y);
        }
        const b = at(pl.below, x, y);
        if (b !== ' ') {
          low.ground[k] = G('floor_boards');
          low.object[k] = OBJ[b] ? O(OBJ[b]) : 0;
          low.area[k] = area(true, x, y);
        }
      }
      this.g.map.add({ cx, cy, ground, object, area: ar, areas, elev, salt, sites: [], roofs: [], layers: pl.below ? [low] : [], ms: 0 } as unknown as ChunkData);
    }
  }

  /** Why the deck cannot be gone to now, or null. */
  whyNot(): string | null {
    const v = this.s.voyages.v;
    if (!v || v.kind === 'caravan') return 'You are not aboard a ship.';
    if (!v.own && (v.done >= v.hours || v.leaveAt)) return 'She is in harbour.';
    return this.s.state.dead ? 'You are past that.' : null;
  }

  /** Up on deck: the ship laid out where she is, and those aboard about their day. */
  async enter(): Promise<boolean> {
    const s = this.s, g = this.g, v = s.voyages.v;
    if (this.on || this.coming || !v || this.whyNot()) return false;
    this.coming = true;
    try {
      if (!v.deck || v.own) v.deck = await this.fitOut();
    } finally {
      this.coming = false;
    }
    if (s.voyages.v !== v || this.whyNot()) return false;
    s.travel.stop();
    s.travel.placeAt(...s.voyages.at());
    const [sx, sy] = this.plan.start, ox = g.px - sx, oy = g.py - sy, d = v.deck;
    d.on = { ox, oy, had: g.map.changesIn(this.patch({ ox, oy })) };
    this.lay(ox, oy);
    this.days(ox, oy);
    this.hourAt = g.time;
    this.called = !!v.event;
    this.wetAt = 0;
    g.setFloor(null);
    for (const [x, y, low, items] of d.left ?? []) this.onFloor(low ? BELOW : null, () => {
      for (const top of items.filter((i) => !i.loc || i.loc.at !== 'in')) g.ground.put(ox + x, oy + y, [top, ...items.filter((i) => i !== top && this.within(items, i, top.uid))]);
    });
    d.left = undefined;
    s.people.clear();
    s.toLocal();
    this.seat();
    g.say(`You go up on deck. ${cap(d.name)}, for ${v.toName}. (T: leave the deck, and let the voyage go on.)`);
    g.refresh();
    s.redraw();
    return true;
  }
  /** Those aboard set down where their day has them, seen or not (one comes up among them). */
  seat(): void {
    const g = this.g, seeing = g.isVisible;
    g.isVisible = () => false;
    this.s.people.take([], g);
    g.isVisible = seeing;
    // (Two for one place: the second beside it.)
    for (const p of this.aboard()) if (!this.s.people.person(p.id)?.present) this.s.people.bring(p, g, p.at ?? p.home, 0, 3, () => g.dice.random());
  }
  private within(all: Item[], i: Item, uid: string): boolean {
    for (let x: Item | undefined = i, n = 0; x && n < 12; n++) {
      const l: Item['loc'] = x.loc, up: string | undefined = l && (l.at === 'in' || l.at === 'strap') ? l.parent : undefined;
      if (!up) return false;
      if (up === uid) return true;
      x = all.find((y) => y.uid === up);
    }
    return false;
  }
  private onFloor(z: number | null, f: () => void): void {
    const gr = this.g.ground, was = gr.floor;
    gr.floor = z;
    f();
    gr.floor = was;
  }

  /** The ship taken up off the map: what lies about her kept with her, her dead given to the water. */
  private takeUp(): void {
    const g = this.g, d = this.data, on = d?.on;
    if (!d || !on) return;
    const left: NonNullable<DeckData['left']> = [], tall = this.plan.deck.length, wide = Math.max(...this.plan.deck.map((r) => r.length));
    for (const z of [null, BELOW]) this.onFloor(z, () => {
      for (const [x, y] of [...g.ground.tiles(z)]) {
        if (!this.patch(on).some(([cx, cy]) => Math.floor(x / CHUNK) === cx && Math.floor(y / CHUNK) === cy)) continue;
        const keep: Item[] = [], here = x >= on.ox && y >= on.oy && x < on.ox + wide && y < on.oy + tall && (z !== null || this.hull(x, y, null));
        for (const it of g.ground.at(x, y)) {
          const tree = g.ground.take(x, y, it.uid);
          if (it.def !== 'corpse' && here) keep.push(...tree);
        }
        if (keep.length) left.push([x - on.ox, y - on.oy, z !== null, keep]);
      }
    });
    d.left = left.length ? left : undefined;
    d.on = undefined;
    g.map.drop(this.patch(on), new Set(on.had));
  }

  /** Off the deck: back to the voyage (its window opened again, unless `quiet`). Returns why not, or null. */
  leave(quiet = false): string | null {
    const s = this.s, g = this.g, v = s.voyages.v;
    if (!this.on || !v) return null;
    if (this.boarding.fighting) {
      g.say('There is no leaving the deck with pirates on it.');
      g.updateHud();
      return 'There is no leaving the deck with pirates on it.';
    }
    this.boarding.end();
    this.off();
    s.travel.placeAt(...s.voyages.at());
    s.applySky(s.sky);
    s.redraw();
    if (!quiet) s.host.voyage?.();
    return null;
  }
  /** The ship off the map and nobody on her deck, whatever comes next. */
  private off(): void {
    const s = this.s, g = this.g, own = s.ships.aboard();
    if (own) s.ships.crew.look(own);
    if (s.state.mode === 'local') s.train.departed();
    for (const c of s.company.list) if (c.mode === 'wait' && c.wait && this.holds(Math.floor(c.wait.x / CHUNK), Math.floor(c.wait.y / CHUNK))) {
      c.mode = 'follow';
      c.wait = undefined;
    }
    this.takeUp();
    g.setFloor(null);
    g.cursor = null;
    s.hud.mode = 'play';
    s.people.clear();
    s.fauna.clear(g.time);
    s.state.mode = 'travel';
  }

  /** Carried off the deck by other means (a spell, a second body): the ship sails on without the wanderer. */
  gone(quiet = false, at?: OwnShip['at']): void {
    if (!this.on) return;
    this.boarding.forget();
    this.off();
    // (One's own lies where she is.)
    this.s.ships.release(at);
    this.s.voyages.v = null;
    if (!quiet) this.g.say('The ship sails on without you.');
  }

  /** A game loaded on deck: the ship laid out again where she was, before any of the map comes (game/session-parts.ts). */
  resume(): void {
    const on = this.data?.on;
    if (!on) return;
    this.lay(on.ox, on.oy);
    this.hourAt = on.hourAt ?? this.g.time;
    this.called = false;
  }
  /** And as play begins: anyone aboard not set out yet (an older save), and what was waiting on an answer. */
  resumed(): void {
    if (!this.on || this.s.state.mode !== 'local') return;
    this.seat();
    if (!this.s.voyages.v!.event) return;
    this.called = true;
    setTimeout(() => {
      if (this.on) this.s.host.voyage?.();
    }, 0);
  }

  // ---- As time passes -------------------------------------------------------------------------------

  /** Each turn on the local map: the voyage going on under the wanderer's feet. */
  tick(now: number): void {
    const s = this.s, g = this.g, v = s.voyages.v;
    if (!this.on || !v || s.state.mode !== 'local' || s.state.dead) return;
    if (this.data!.folk[0]?.day !== Math.floor(now / 86400) && !this.boarding.fighting) this.backToWork();
    this.overboard(now);
    if (this.boarding.tick(now)) {
      this.hourAt = now;
      return;
    }
    this.data!.on!.hourAt = this.hourAt;
    while (now - this.hourAt >= 3600 && !v.event && (v.lying || v.done < v.hours)) {
      this.hourAt += 3600;
      const said = s.voyages.hourAboard(this.hourAt);
      if (said) g.say(said);
    }
    // One's own come to where she was going: she lies there, and wants telling where next.
    if (v.own && !v.lying && !v.event && v.done >= v.hours) {
      s.ships.heave();
      setTimeout(() => {
        if (this.on && !s.state.dead) s.host.voyage?.();
      }, 0);
      return;
    }
    if (v.event || (!v.lying && v.done >= v.hours)) {
      this.hourAt = now;
      if (this.called || g.activity === 'sleep') return;
      this.called = true;
      if (v.event) g.say(v.event.text, undefined, v.event.kind === 'pirates' || v.event.kind === 'mutiny' ? 'hurt' : undefined);
      else g.say(`${v.toName} at last: the ship comes in.`);
      setTimeout(() => {
        if (this.on && !s.state.dead) s.host.voyage?.();
      }, 0);
    } else this.called = false;
  }

  /** Over the side: a line thrown, and hauled in; or, with nobody left to throw one, up the ropes as one can. */
  private overboard(now: number): void {
    const g = this.g, s = this.s, on = this.data!.on!;
    if (g.z !== null || this.hull(g.px, g.py, null)) {
      this.wetAt = 0;
      return;
    }
    const crew = this.aboard('master', 'mate', 'helm', 'cook', 'hand').length;
    if (!this.wetAt) {
      this.wetAt = now;
      g.say(crew ? 'You are over the side! A shout goes up on deck.' : 'You are over the side, and there is nobody on deck to see it.', undefined, 'hurt');
      return;
    }
    if (now - this.wetAt < (crew ? LINE_S : LINE_S * 4)) return;
    this.wetAt = 0;
    g.px = on.ox + this.plan.start[0];
    g.py = on.oy + this.plan.start[1];
    s.advance(HAUL_S);
    g.say(crew ? 'A line falls across your shoulders. They haul you up the side, and set you down streaming on the planks.' : 'You find a trailing rope, and get yourself up the side by it, an arm\'s length at a time.');
    g.refresh();
  }

  // ---- In talk --------------------------------------------------------------------------------------

  private roleOf(r: Resident): Role | undefined {
    return this.on ? this.data!.roles[r.p.id] : undefined;
  }

  /** What can be asked of those aboard (game/town/conversation.ts). */
  options(r: Resident): { id: string; label: string; why: string | null }[] {
    const role = this.roleOf(r), s = this.s, v = s.voyages.v, day = Math.floor(this.g.time / 86400);
    if (!role || !v || this.boarding.fighting) return [];
    if (v.own) return this.crewOptions(r);
    if (role === 'passenger') return [{ id: 'deck:why', label: `What takes you to ${v.toName}?`, why: null }];
    const out: { id: string; label: string; why: string | null }[] = [{ id: 'deck:way', label: 'How do we go?', why: null }, { id: 'deck:talk', label: 'What is the talk aboard?', why: null }];
    if (role === 'cook') out.push({ id: 'deck:bowl', label: v.cls === 'deck' ? `Is there a bowl of something? (${BOWL} copper)` : 'Is there a bowl of something?', why: v.cls === 'deck' && (s.player?.get(Inventory)?.money() ?? 0) < BOWL ? 'You have not the coin.' : (s.needs()?.room().kcal ?? 1000) < 200 ? 'You could not eat another mouthful.' : null });
    else if (v.cls !== 'crew') out.push({ id: 'deck:hand', label: 'Can I lend a hand with the ropes? (an hour; Sailing)', why: this.data!.helped === day ? 'You have done your share today.' : null });
    return out;
  }

  /** What is asked of one's own crew (game/water/crew.ts). */
  private crewOptions(r: Resident): { id: string; label: string; why: string | null }[] {
    const c = this.s.ships.crew, f = c.find(r.p.id), day = Math.floor(this.g.time / 86400);
    if (!f) return [];
    return [
      { id: 'deck:way', label: 'How do we go?', why: null }, { id: 'deck:fare', label: 'How is it with you?', why: null }, { id: 'deck:talk', label: 'What is the talk aboard?', why: null },
      ...(f.h.post === 'cook' ? [{ id: 'deck:bowl', label: 'Is there a bowl of something?', why: (f.ship.food ?? 0) < 1 && !this.s.ships.port() ? 'The pot is empty.' : (this.s.needs()?.room().kcal ?? 1000) < 200 ? 'You could not eat another mouthful.' : null }] : [{ id: 'deck:hand', label: 'Give me that rope. (an hour; Sailing)', why: this.data!.helped === day ? 'You have done your share today.' : null }]),
      { id: 'deck:ashore', label: 'Come ashore with me.', why: c.whyNotTake(f.ship, f.h) },
    ];
  }

  choose(r: Resident, id: string): string {
    const o = this.options(r).find((x) => x.id === id), s = this.s, g = this.g, v = s.voyages.v, d = this.data;
    if (!o || o.why || !v || !d) return o?.why ?? 'Not now.';
    const roll = mulberry32(hashString(`${r.p.id}#says#${Math.floor(g.time / 7200)}`));
    if (id === 'deck:why') return d.why[r.p.id];
    if (id === 'deck:fare') return s.ships.crew.tells(r.p.id);
    if (id === 'deck:ashore') return s.ships.crew.take(s.ships.aboard()!, r.p.id);
    if (id === 'deck:way') {
      if (v.lying) return `We do not. We are at anchor, by ${v.toName}. It is for you to say.`;
      const left = v.hours - v.done, next = v.stops?.find((x) => !x.made && x.at > (v.moved ?? 0));
      const when = left <= 1 ? 'You could spit on it.' : left < 24 ? `${left} hours, if the wind holds.` : `${Math.round(left / 24)} days, if the wind holds.`;
      return `${(v.hold ?? 0) > 0 ? 'We do not, just now: look at the sails. ' : ''}${v.toName}? ${when}${next ? ` We put in at ${next.name} on the way, for water.` : ''}`;
    }
    if (id === 'deck:talk') return roll() < 0.4 ? s.voyages.gossip(roll) : pickOf(v.own ? GOSSIP.filter((x) => !/master|passenger/i.test(x)) : GOSSIP, roll).replaceAll('{from}', v.fromName);
    if (id === 'deck:bowl') {
      if (v.cls === 'deck') s.player?.get(Inventory)?.pay(BOWL);
      s.player?.get(Needs)?.eat(BOWL_KCAL, 0.3);
      s.advance(600);
      s.player?.changed();
      return 'Pease, and something that was a fish. Do not look at it, and it will do you good.';
    }
    d.helped = Math.floor(g.time / 86400);
    g.activity = 'work';
    s.advance(3600);
    s.player?.get(Skills)?.practise('sailing', 1, g.time);
    for (const p of this.aboard('master', 'mate', 'helm', 'hand')) s.people.opinions.add(p.id, p.name, 'pulled a rope with us', p.id === r.p.id ? 5 : 2, g.time, 30);
    if (v.own) s.ships.crew.all(s.ships.aboard()!, 1);
    return roll() < 0.5 ? 'That is the way. You will have hands like ours by {to}, and I am sorry for it.'.replace('{to}', v.toName) : 'Not bad. The knot is wrong, but it is wrong in a way I have not seen before.';
  }

  /** A new day, or a fight over: everyone to what they should be about. */
  backToWork(): void {
    const on = this.data?.on;
    if (!on) return;
    this.days(on.ox, on.oy);
    for (const p of this.data!.folk) {
      const r = this.s.people.person(p.id);
      if (r) r.want = undefined;
    }
  }

  /** Pirates stood up to: on deck, if not there already, and the fight laid out. */
  async board(): Promise<void> {
    if (!this.on && !(await this.enter())) return;
    await this.boarding.begin();
  }
  /** The window's choice, or the deck's: up on deck. */
  go(): void {
    background(this.enter(), 'the ship');
  }
}
const pickOf = <T>(l: T[], r: () => number): T => l[Math.floor(r() * l.length) % l.length];
