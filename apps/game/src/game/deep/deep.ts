/**
 * The travel map of the deep (docs/design/underworld.md, U2): the caverns of the Underworld as
 * places and the tunnels, deep roads and great shafts between them as routes. Part of the session
 * (game/session.ts).
 *
 * - **In.** A way into the deep (a deep cave's last stair, a delve's deep road, a sinkhole, a lava
 *   tube) opens the travel map of the deep at that way, bound for the cavern it leads to.
 * - **Travel** goes from stopping place to stopping place along the tunnels (core local/deep.ts),
 *   with the clock running: about four kilometres an hour on a deep road, two and a half in a
 *   natural tunnel, a kilometre and a half on the stair of a great shaft; half as fast without a
 *   light or dark sight. A deep cave's last stair is a long way down (some four hours) to the
 *   cavern it names. Things happen on the way; the party stops after twelve hours on its feet, and
 *   when hunger, thirst, weariness or wounds must be seen to.
 * - **Out.** Arriving at a cavern sets the wanderer down in its heart; stopping on the way sets them
 *   down at the stopping place in the tunnel; coming to a way in from the surface brings them out
 *   by it. From anywhere in a cavern or a tunnel, the travel map of the deep is taken up again (T).
 * - **Known:** the caverns come to and those their tunnels lead to (their names are carved at the
 *   tunnels' mouths, or known to the deep folk), and the tunnels from them.
 */
import { background } from '../../app/errors';
import { TILE_M } from '@worldforge/core/local/chunk';
import type { DeepAtlas, DeepPath, DeepPlace, DeepWayHit } from '../../worker/protocol';
import { Inventory } from '../../actors/items/inventory';
import { kmBetween } from '../../util';
import { distWords } from '../travel-ui';
import type { PlaySession } from '../session';
import { atGate, gate, meet } from './deep-meet';
export { FERRY_FARE, HIRE_BASE, SEA_KMH } from './deep-way';
import { CAVE_WAY_KM, ahead, caravanFare, caravanOffer, crossHours, crossingAt, crossOptions, crossWith, joinCaravan, outlook, plan, provision, stretches, stretchHours } from './deep-way';

export type LL = [number, number];

/** A cave whose last stair was taken into the deep: a way of the deep of its own. */
export interface CaveWay {
  key: string;
  name: string;
  lon: number;
  lat: number;
  node: number;
  x: number;
  y: number;
  z: number | null;
}

/** Where the party is in the deep: at a place (a cavern "n12", a way in "e3", a cave "c:<id>"), or at a tunnel's stopping place. */
export type DeepAt = { v: string } | { t: number; k: number };

/** What is kept in the save. */
export interface DeepData {
  at: DeepAt | null;
  known: number[];
  paths: number[];
  caves: CaveWay[];
  visited?: number[];
  /** Saved on the travel map of the deep (not set down). */
  onMap?: boolean;
  /** At a sunless sea: the tunnel by whose shore the party stands (U5). */
  shore?: number;
  /** The branches known (U9). */
  sides?: string[];
}

/** The ways across a sunless sea (docs/design/underworld.md, U5). */
export type CrossBy = 'boat' | 'raft' | 'hire' | 'ferry' | 'walk';

/** A crossing of a sunless sea: from the shore of one tunnel to that of another, how far across and round, and how (once chosen). */
export interface Crossing {
  node: number;
  /** The tunnels whose shores it goes from and to (-1: the landing). */
  from: number;
  to: number;
  /** Kilometres across the water, and round by the shore on foot. */
  chord: number;
  arc: number;
  by?: CrossBy;
  /** Hours waited for the ferry, and copper paid. */
  wait?: number;
  paid?: number;
}

/** A way across, as offered at the landing: what it is, how long, what it costs, and whether it can be taken (and why not). */
export interface CrossOption {
  by: CrossBy;
  label: string;
  hours: number;
  cost: number;
  ok: boolean;
  why?: string;
}

/**
 * A choice put to the wanderer on the travel map of the deep (U6): at a hostile city's gate, or by
 * a patrol, raiders or a war band met in a tunnel. Each way is offered with whether it can be taken
 * (and why not); `act` does what was chosen.
 */
export interface DeepChoice {
  title: string;
  text: string;
  options: { id: string; label: string; note?: string; ok: boolean; why?: string }[];
  act: (id: string) => void;
}

/** One stretch of a journey: along a tunnel from one stopping place to the next (or a cave's way, whole). */
export interface Leg {
  /** The tunnel, and the stop (0 its first end, `parts` its other) it ends at. */
  t?: number;
  k?: number;
  /** A cave's way: the place it ends at. */
  v?: string;
  km: number;
  kind: 'road' | 'tunnel' | 'shaft' | 'sea';
  /** Across a sunless sea (U5): how, once chosen at its landing; and which of its stretches (`part` of `parts`). */
  cross?: Crossing;
  part?: number;
  parts?: number;
}

/** Kilometres an hour on a deep road, in a natural tunnel, down (or up) a great shaft. */
export const DEEP_KMH = { road: 4, tunnel: 2.5, shaft: 1.5 };
/** Hours on foot before the party stops to rest. */
const REST_AFTER_H = 12;
/** Real milliseconds per stretch at each pace. */
export const DEEP_PACE = [{ label: 'Slow', ms: 500 }, { label: 'Steady', ms: 180 }, { label: 'Fast', ms: 50 }];

/** Something that happens on a stretch, and whether it stops the party. */
interface DeepEvent {
  text: string;
  stop?: boolean;
  /** Minutes it costs. */
  min?: number;
}

/**
 * What the deep uses of the game (docs/architecture.md, The session: a part declares what it uses).
 * The parts of the session it reaches, by name; a test can build it from those alone.
 */
export type DeepCtx = Pick<PlaySession, 'game' | 'host' | 'law' | 'loadAround' | 'player' | 'politics' | 'reputation' | 'state' | 'toDeep' | 'toLocal' | 'toLocalAt' | 'travel' | 'world'>;

/** What may happen on a stretch of a tunnel (a first, simple set; the deep's peoples on the roads come in U6). */
export function deepEvents(kind: Leg['kind'], roll: () => number): DeepEvent[] {
  const r = roll();
  if (kind === 'road') {
    if (r < 0.012) return [{ text: 'Lamps glimmer far ahead on the road: travellers of the deep are coming this way. You stop, and watch them come.', stop: true }];
    if (r < 0.04) return [{ text: 'The road runs between carved pillars here, the faces of long-dead kings worn smooth by the ages.' }];
    if (r < 0.055) return [{ text: 'A stretch of the road has fallen in; you climb over the rubble.', min: 30 }];
    return [];
  }
  if (kind === 'sea') {
    if (r < 0.04) return [{ text: 'Something vast moves under the water; the swell of its passing lifts you, and sets you down, and it is gone.' }];
    if (r < 0.08) return [{ text: 'A cold mist lies on the sunless sea; for an hour you steer by the sound of water on a far shore.', min: 40 }];
    if (r < 0.1) return [{ text: 'Pale lights drift below the surface, keeping pace with you for a while, then sinking away.' }];
    return [];
  }
  if (kind === 'shaft') {
    if (r < 0.03) return [{ text: 'Warm air breathes up the shaft, then down, slow as something sleeping far below.' }];
    if (r < 0.05) return [{ text: 'Steps of the great stair have crumbled away; you edge round the gap along the wall.', min: 40 }];
    return [];
  }
  if (r < 0.012) return [{ text: 'Something moves in the dark ahead, and stops when you stop. You wait, listening.', stop: true }];
  if (r < 0.045) return [{ text: 'Water drips somewhere in the dark, and blind white things scuttle from your feet.' }];
  if (r < 0.065) return [{ text: 'A fall of rock has half choked the tunnel; you squeeze through on your belly.', min: 25 }];
  if (r < 0.075) return [{ text: 'An underground stream crosses the tunnel, cold as ice; you wade it.', min: 15 }];
  return [];
}

export class Deep {
  atlas: DeepAtlas | null = null;
  /** Where the party is in the deep (null: not in it). */
  at: DeepAt | null = null;
  /** Caverns known (come to, or heard of), and tunnels known. */
  readonly known = new Set<number>();
  readonly paths = new Set<number>();
  /** Caverns come to. */
  readonly visited = new Set<number>();
  /** The branches known (U9: side passages to a hamlet or a place to explore), as places ("b12:3"). */
  readonly sides = new Set<string>();
  /** At a sunless sea: the tunnel by whose shore the party stands (-1: its landing). */
  shore = -1;
  /** A crossing waiting at a landing for the party to choose how (U5). */
  crossing: Crossing | null = null;
  /** Out on a sunless sea in a boat, part of the way across (no setting down until ashore). */
  afloat = false;
  /** A choice waiting for the wanderer (a hostile gate, a band in the tunnels: U6). */
  choice: DeepChoice | null = null;
  readonly caves = new Map<string, CaveWay>();
  /** The journey: where to, the stretches ahead, and whether under way. */
  dest: string | null = null;
  legs: Leg[] = [];
  running = false;
  pace = 1;
  /** Hours on foot since the party last stopped. */
  private walked = 0;
  private timer = 0;
  private asking: Promise<DeepAtlas | null> | null = null;
  /** Called whenever something changed (for the view). */
  onChange: () => void = () => {};

  constructor(readonly s: DeepCtx) {}

  /** The atlas of the deep, asked for once. */
  load(): Promise<DeepAtlas | null> {
    if (this.atlas) return Promise.resolve(this.atlas);
    const ask = this.s.world.deepAtlas;
    if (!ask) return Promise.resolve(null);
    this.asking ??= ask().then((a) => {
      this.atlas = a;
      this.onChange();
      return a;
    });
    return this.asking;
  }

  /** The game's clock (seconds). */
  now(): number {
    return this.s.game.time;
  }

  /** Says something in the log. */
  say(text: string): void {
    this.s.game.say(text);
    this.s.game.updateHud();
  }

  /** Whether the party is in the deep (on its travel map, or set down in a cavern or a tunnel). */
  inDeep(): boolean {
    return this.at !== null;
  }

  // ---- Places and routes ------------------------------------------------------------------------

  /** A place's lon/lat ("n12", "e3", "c:<id>"). */
  placeLL(v: string): LL | null {
    const a = this.atlas;
    if (v.startsWith('c:')) {
      const c = this.caves.get(v);
      return c ? [c.lon, c.lat] : null;
    }
    if (!a) return null;
    const sd = this.side(v);
    if (sd) return [sd.lon, sd.lat];
    const i = Number(v.slice(1));
    if (v[0] === 'n') return a.places[i] ? [a.places[i].lon, a.places[i].lat] : null;
    if (v[0] === 'e') return a.mouths[i] ? [a.mouths[i].lon, a.mouths[i].lat] : null;
    return null;
  }

  /** A branch's place (U9: "b<tunnel>:<stop>"), with its tunnel and stop. */
  side(v: string): (NonNullable<DeepPath['sides']>[number] & { ti: number }) | null {
    const m = /^b(\d+):(\d+)$/.exec(v);
    if (!m) return null;
    const ti = Number(m[1]), k = Number(m[2]);
    const sd = this.atlas?.paths[ti]?.sides?.find((x) => x.k === k);
    return sd ? { ...sd, ti } : null;
  }

  /**
   * Branches seen or heard of (U9): passing a stop, its side passage is seen; coming into a city,
   * its folk speak of the hamlets on its tunnels. Says so of those new. Returns whether any was new.
   */
  private learnSides(list: { ti: number; k: number }[], how: 'seen' | 'told', where?: string): boolean {
    const fresh = list.filter((x) => !this.sides.has(`b${x.ti}:${x.k}`) && this.side(`b${x.ti}:${x.k}`));
    if (!fresh.length) return false;
    for (const x of fresh) this.sides.add(`b${x.ti}:${x.k}`);
    const g = this.s.game;
    if (how === 'seen') {
      const sd = this.side(`b${fresh[0].ti}:${fresh[0].k}`)!;
      g.say(sd.kind === 'hamlet' ? `Lamps glimmer down a side passage here: ${sd.name}, ${sd.note}, ${distWords(sd.km)} off the way.` : `A side passage leads off here into the dark, toward ${sd.name} (${sd.note}).`);
    } else g.say(`The folk of ${where ?? 'the city'} speak of ${fresh.map((x) => this.side(`b${x.ti}:${x.k}`)!.name).join(', ').replace(/, ([^,]*)$/, ' and $1')} along its tunnels: ${fresh.length > 1 ? 'they are' : 'it is'} on your map.`);
    this.onChange();
    return true;
  }

  /** A place's name in words. */
  placeName(v: string): string {
    const a = this.atlas;
    if (v.startsWith('c:')) return this.caves.get(v)?.name ?? 'a cave';
    const wm = /^w(\d+):(\d+)$/.exec(v);
    if (wm) {
      const p = a?.paths[Number(wm[1])], w = p?.ways?.find((x) => x.k === Number(wm[2]));
      return w ? `${w.name.replace(/^./, (c) => c.toUpperCase())} on ${p!.title.replace(/^A /, 'a ')}` : 'a stopping place';
    }
    const sd = this.side(v);
    if (sd) return sd.name;
    const i = Number(v.slice(1));
    if (v[0] === 'n') return a?.places[i]?.name ?? 'a cavern';
    return a?.mouths[i]?.name ?? 'a way up';
  }

  /** The ends of a tunnel as places: its first (`a`) and its other. */
  ends(p: DeepPath): [string, string] {
    return [`n${p.a}`, p.b >= 0 ? `n${p.b}` : `e${p.entrance ?? -1}`];
  }

  /** The point a share `f` of the way along a tunnel. */
  along(p: DeepPath, f: number): LL {
    const pts = p.pts, k = Math.cos((pts[0][1] * Math.PI) / 180);
    const seg: number[] = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      const d = Math.hypot((pts[i][0] - pts[i - 1][0]) * k, pts[i][1] - pts[i - 1][1]);
      seg.push(d);
      total += d;
    }
    let want = Math.max(0, Math.min(1, f)) * total;
    for (let i = 1; i < pts.length; i++) {
      const d = seg[i - 1];
      if (want <= d || i === pts.length - 1) {
        const q = d > 0 ? Math.min(1, want / d) : 0;
        return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * q, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * q];
      }
      want -= d;
    }
    return [pts[0][0], pts[0][1]];
  }

  /** The party's place in lon/lat. */
  party(): LL | null {
    const at = this.at;
    if (!at || !this.atlas) return null;
    if ('v' in at) return this.placeLL(at.v);
    const p = this.atlas.paths[at.t];
    return p ? this.along(p, at.k / p.parts) : null;
  }

  /** Where the party is, in words. */
  here(): string {
    const at = this.at, a = this.atlas;
    if (!at || !a) return '';
    if ('v' in at) {
      if (at.v[0] === 'n') {
        const n = a.places[Number(at.v.slice(1))];
        return n ? `${n.name}, ${n.city ? `${article(n.city.kind)} of the ${n.city.people}, in ` : ''}${article(n.label.toLowerCase())} of the ${n.tier ? 'lower' : 'upper'} deep` : '';
      }
      const sd = this.side(at.v);
      if (sd) return `${sd.name}, ${sd.note}, off ${a.paths[sd.ti].title.replace(/^A /, 'a ')}`;
      return `${this.placeName(at.v)}, a way up to the surface`;
    }
    const p = a.paths[at.t];
    return p ? `${p.title}, ${Math.round((at.k / p.parts) * p.km)} km from ${this.placeName(this.ends(p)[0])}` : '';
  }

  kindOf(p: DeepPath): Leg['kind'] {
    return p.tier === 2 ? 'shaft' : p.road ? 'road' : 'tunnel';
  }

  /** Tunnels known from a place. */
  edgesOf(v: string): { t?: number; to: string; km: number; kind: Leg['kind']; fromA?: boolean }[] {
    const a = this.atlas, out: { t?: number; to: string; km: number; kind: Leg['kind']; fromA?: boolean }[] = [];
    if (!a) return out;
    for (const ti of this.paths) {
      const p = a.paths[ti];
      if (!p) continue;
      const [ea, eb] = this.ends(p);
      if (ea === v) out.push({ t: ti, to: eb, km: p.km, kind: this.kindOf(p), fromA: true });
      else if (eb === v) out.push({ t: ti, to: ea, km: p.km, kind: this.kindOf(p), fromA: false });
    }
    for (const c of this.caves.values()) {
      if (c.key === v) out.push({ to: `n${c.node}`, km: CAVE_WAY_KM, kind: 'tunnel' });
      else if (v === `n${c.node}`) out.push({ to: c.key, km: CAVE_WAY_KM, kind: 'tunnel' });
    }
    return out;
  }

  /** Hours a kilometre of a kind of way takes the party now (slower in the dark). */
  hoursPerKm(kind: Leg['kind']): number {
    const g = this.s.game;
    const blind = g.carriedLight() <= 0 && g.darkSight() <= 0;
    return (1 / DEEP_KMH[kind === 'sea' ? 'tunnel' : kind]) * (blind ? 2 : 1) * g.loadSlow();
  }

  // ---- The sunless seas (U5) ----------------------------------------------------------------------

  /** Whether a place is a sunless sea. */
  isSea(v: string): boolean {
    return v[0] === 'n' && this.atlas?.places[Number(v.slice(1))]?.kind === 'sea';
  }

  /** The heading (radians, east 0, north up) a tunnel leaves a cavern by. */
  heading(ti: number, node: number): number {
    const p = this.atlas?.paths[ti];
    if (!p) return 0;
    const pts = p.pts, atA = p.a === node, n = pts.length;
    const q0 = atA ? pts[0] : pts[n - 1], q1 = atA ? pts[Math.min(2, n - 1)] : pts[Math.max(0, n - 3)];
    return Math.atan2(q1[1] - q0[1], (q1[0] - q0[0]) * Math.cos((q0[1] * Math.PI) / 180));
  }

  /** The copper the party carries. */
  copper(): number {
    return this.s.player?.get(Inventory)?.money() ?? 0;
  }

  // ---- Caravans between the cities of the deep -----------------------------------------------------

  /** The caravan the party travels with, bound for a city (null: on its own). */
  caravan: { to: string } | null = null;

  // ---- The way: crossings, caravans and the journey planned (game/deep/deep-way.ts) ------------------
  /** A crossing of a sea from one tunnel's shore to another's: across the water as the chord, round the shore as the arc (winding). */
  crossingAt(node: number, from: number, to: number): Crossing {
    return crossingAt(this, node, from, to);
  }

  /** Hours a crossing takes by a way (the ferry's wait, and building a raft, counted). */
  crossHours(c: Crossing, by: CrossBy): number {
    return crossHours(this, c, by);
  }

  /** The ways across a sea, as offered at its landing. */
  crossOptions(c: Crossing): CrossOption[] {
    return crossOptions(this, c);
  }

  /**
   * A caravan from the city the party is in to the city it is bound for (both of realms that do not
   * turn the wanderer away): when it leaves (every two days, at the sixth hour) and its fare. Null:
   * none goes that way.
   */
  caravanOffer(): { to: string; fare: number; waitH: number } | null {
    return caravanOffer(this);
  }

  /** Joins the caravan to the city the party is bound for: pays, waits for it to leave, and goes. */
  joinCaravan(): boolean {
    return joinCaravan(this);
  }

  /** Crosses by a way chosen at the landing (paying what it costs), and goes on. Returns whether it could. */
  crossWith(by: CrossBy): boolean {
    return crossWith(this, by);
  }

  /**
   * Plans the way to a known place, along known tunnels (the quickest), from where the party is.
   * Returns whether a way was found.
   */
  plan(dest: string): boolean {
    return plan(this, dest);
  }

  /** The journey ahead: how far, how many hours, and when it ends (game time). */
  outlook(): { km: number; hours: number; arrives: number } | null {
    return outlook(this);
  }

  /** The route ahead as points (lon/lat), from the party. */
  ahead(): LL[] {
    return ahead(this);
  }

  // ---- The politics of the deep (U6) -----------------------------------------------------------

  /** Takes a way offered by the choice waiting (if it can be taken). Returns whether it was. */
  choose(id: string): boolean {
    const c = this.choice, o = c?.options.find((q) => q.id === id);
    if (!c || !o?.ok) return false;
    this.choice = null;
    c.act(id);
    this.onChange();
    return true;
  }

  /** The ways down whose keepers have let the wanderer by (this session: U8). */
  readonly passed = new Set<number>();

  // ---- Travelling ---------------------------------------------------------------------------------

  start(): void {
    if (this.running || !this.legs.length) return;
    // Bands met before are left behind.
    this.s.politics?.leave();
    const g = this.s.game;
    if (g.carriedLight() <= 0 && g.darkSight() <= 0) g.say('Without a light you go slowly, a hand on the wall, feeling for every step in the dark.');
    this.running = true;
    this.walked = 0;
    this.onChange();
    this.tick();
  }

  stop(): void {
    // Stopping on the way: the caravan goes on without the party.
    if (this.caravan && this.legs.length) {
      this.s.game.say('You leave the caravan, and it goes on without you.');
      this.caravan = null;
    }
    this.running = false;
    this.crossing = null;
    this.choice = null;
    if (this.timer) clearTimeout(this.timer);
    this.timer = 0;
    this.onChange();
  }

  clear(): void {
    this.stop();
    this.legs = [];
    this.dest = null;
    this.onChange();
  }

  private tick(): void {
    if (!this.running) return;
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      this.step();
    }, DEEP_PACE[this.pace].ms);
  }

  /** Walks the next stretch. */
  step(): void {
    if (!this.running) return;
    // At a sea's landing, the way across is chosen first (U5).
    const next = this.legs[0];
    // With a caravan, it takes the ferry over (its fare paid in the caravan's).
    if (next?.cross && !next.cross.by && this.caravan) {
      next.cross.wait = 0;
      next.cross.paid = 0;
      stretches(this, next.cross, 'hire');
    }
    if (next?.cross && !next.cross.by) {
      this.running = false;
      this.crossing = next.cross;
      const n = this.atlas?.places[next.cross.node];
      this.say(`You come down to the shore of ${n?.name ?? 'the sunless sea'}. The water lies between you and the way on: choose how to cross.`);
      this.onChange();
      return;
    }
    const leg = this.legs.shift();
    if (!leg) {
      this.running = false;
      this.onChange();
      return;
    }
    const g = this.s.game, a = this.atlas!;
    const hours = leg.cross ? stretchHours(this, leg) : leg.km * this.hoursPerKm(leg.kind);
    g.time += hours * 3600;
    g.activity = 'travel';
    // Rowed or ferried, the party rests its legs.
    if (!leg.cross || leg.cross.by === 'walk') this.walked += hours;
    // Where the stretch ends: a tunnel's stop, or a place (its end); across a sea, its far shore.
    if (leg.cross) {
      this.at = { v: `n${leg.cross.node}` };
      const last = (leg.part ?? 1) >= (leg.parts ?? 1);
      this.afloat = !last && leg.cross.by !== 'walk';
      if (last) {
        this.shore = leg.cross.to;
        g.say(leg.cross.by === 'walk' ? 'At last you come round the shore to where the way on leaves the sea.' : 'You come ashore on the far side, where the way on leaves the sea.');
      }
    } else if (leg.t !== undefined) {
      const p = a.paths[leg.t];
      this.paths.add(leg.t);
      if (leg.k! <= 0 || leg.k! >= p.parts) {
        this.at = { v: this.ends(p)[leg.k! <= 0 ? 0 : 1] };
        // At a sea, the party stands on the shore of the tunnel it came by.
        this.shore = leg.t;
      } else {
        this.at = { t: leg.t, k: leg.k! };
        // A side passage off this stop (U9), seen in passing.
        if (p.sides?.some((x) => x.k === leg.k)) this.learnSides([{ ti: leg.t, k: leg.k! }], 'seen');
      }
    } else if (leg.v) {
      this.at = { v: leg.v };
      this.shore = -1;
    }
    this.placeParty();
    // Along a tunnel: its patrols, raiders and war bands, and the dead of its skirmishes (U6).
    // (A caravan's guards see off what would trouble one alone.)
    if (this.caravan) caravanFare(this, hours);
    else if (leg.t !== undefined && meet(this, leg.t)) {
      g.updateHud();
      this.onChange();
      return;
    }
    // At a waypoint, a cavern with water, or a city: water, and sometimes food.
    if (!leg.cross) provision(this, );
    for (const ev of deepEvents(leg.cross?.by === 'walk' ? 'tunnel' : leg.kind, () => g.dice.random())) {
      g.say(ev.text);
      if (ev.min) g.time += ev.min * 60;
      if (ev.stop) this.running = false;
    }
    g.updateHud();
    // Hunger, thirst, weariness or wounds stop the party (they must be seen to).
    const dire = this.s.state.needs.find((n) => (n.id === 'health' || n.id === 'hunger' || n.id === 'thirst' || n.id === 'sleep') && n.bar < 0.2);
    if (this.s.state.dead) this.running = false;
    else if (this.running && dire && this.legs.length) {
      g.say(`You can go no further like this (${dire.label.toLowerCase()}: ${dire.word.toLowerCase()}); you stop.`);
      this.running = false;
    }
    // A caravan camps for the night, and goes on in the morning.
    if (this.caravan && this.walked >= REST_AFTER_H && this.legs.length) {
      for (let h = 0; h < 8; h++) {
        g.activity = 'sleep';
        g.time += 3600;
        g.updateHud();
      }
      g.activity = 'travel';
      this.walked = 0;
      g.say('The caravan camps for the night by the way; you sleep among its wagons, and go on with it in the morning.');
    }
    if (this.running && this.walked >= REST_AFTER_H && this.legs.length && !this.caravan) {
      g.say(`You have been on your feet for ${Math.round(this.walked)} hours in the dark; you stop to rest.`);
      this.running = false;
    }
    if (!this.running && this.legs.length) g.say('Press T (Set down) to see where you stand, or Space to go on.');
    g.updateHud();
    if (!this.legs.length) {
      this.running = false;
      this.dest = null;
      this.onChange();
      this.arrive();
      return;
    }
    this.onChange();
    this.tick();
  }

  /** The party's tile follows it (the weather, and what is near, go by it). */
  private placeParty(): void {
    const ll = this.party();
    if (!ll) return;
    const p = this.s.travel.frame.fromLL(ll[0], ll[1]);
    this.s.game.px = Math.floor(p[0] / TILE_M);
    this.s.game.py = Math.floor(-p[1] / TILE_M);
  }

  /** At the journey's end: a cavern, a way up, a cave; set down there. */
  arrive(): void {
    const at = this.at;
    if (!at) return;
    // At a waypoint chosen as the journey's end: set down there.
    if ('t' in at) {
      const w = this.atlas?.paths[at.t]?.ways?.find((x) => x.k === at.k);
      if (w) {
        this.s.game.say(`You come to ${w.name}.`);
        this.setDown();
      }
      return;
    }
    if (this.caravan) {
      this.s.game.say(`The caravan comes into ${this.caravan.to}, and you take your leave of it.`);
      this.caravan = null;
    }
    if (at.v[0] === 'n') this.cameTo(Number(at.v.slice(1)));
    const sd = this.side(at.v);
    if (sd) this.s.game.say(`You come down the side passage to ${sd.name}, ${sd.note}.`);
    this.setDown();
  }

  /** Whether a way down (`deepe<n>`) is known: its tunnel down known (heard of, come by, or known from the life led). */
  mouthKnown(id: string): boolean {
    const m = /^deepe(\d+)$/.exec(id);
    if (!m) return false;
    if (!this.atlas) {
      if (this.s.world.deepAtlas) background(this.load(), 'the deep');
      return false;
    }
    const i = Number(m[1]);
    return this.atlas.paths.some((p, ti) => p.b < 0 && p.entrance === i && this.paths.has(ti));
  }

  /** A way down heard of: its tunnel down, and the cavern it leads to, known. True if it was not known before. */
  knowMouth(i: number): boolean {
    const a = this.atlas, m = a?.mouths[i];
    if (!a || !m || this.mouthKnown(`deepe${i}`)) return false;
    a.paths.forEach((q, ti) => {
      if (q.b < 0 && q.entrance === i) this.paths.add(ti);
    });
    this.known.add(m.node);
    this.onChange();
    return true;
  }

  /** A cavern come to: it and those its tunnels lead to are known, and the tunnels from it. */
  cameTo(node: number): void {
    const a = this.atlas;
    if (!a) return;
    const first = !this.visited.has(node);
    this.visited.add(node);
    this.known.add(node);
    a.paths.forEach((p, ti) => {
      if (p.a !== node && p.b !== node) return;
      this.paths.add(ti);
      if (p.a >= 0) this.known.add(p.a);
      if (p.b >= 0) this.known.add(p.b);
    });
    const n = a.places[node];
    // A city's folk speak of the hamlets along its tunnels (U9).
    if (n?.city) {
      const near: { ti: number; k: number }[] = [];
      a.paths.forEach((p, ti) => {
        if (p.a === node || p.b === node) for (const sd of p.sides ?? []) if (sd.kind === 'hamlet') near.push({ ti, k: sd.k });
      });
      if (near.length) queueMicrotask(() => this.learnSides(near, 'told', n.city!.name));
    }
    if (first && n) {
      const city = n.city ? ` Here stands ${n.city.name}, a ${n.city.kind} of the ${n.city.people}${n.realm ? `, of ${n.realm}` : ''}.` : '';
      this.s.game.say(`You come into ${n.name}, ${article(n.label.toLowerCase())} of the ${n.tier ? 'lower' : 'upper'} deep.${city}${n.horror ? ' The deep folk will not come here: they say a horror lairs in this place.' : ''}${seaWords(n.sea)}${ruinWords(n.ruin)}`);
    }
  }

  /**
   * Sets the party down where it is on the local map: in a cavern's heart, at a tunnel's stopping
   * place, or out of the deep by a way up (or the cave it came in by).
   */
  setDown(then?: () => void): void {
    const at = this.at, s = this.s;
    if (!at) return;
    // A city of a realm hostile to the wanderer's kind: its gates first (U6).
    if ('v' in at && at.v[0] === 'n' && !then && gate(this, Number(at.v.slice(1)))) return;
    if (this.afloat) {
      this.say('You are out on the sunless sea; there is nowhere to set down until you come ashore.');
      return;
    }
    this.stop();
    let place: string;
    if ('v' in at) {
      if (at.v.startsWith('c:')) {
        const c = this.caves.get(at.v);
        if (c) this.out(c.x, c.y, c.z, `You climb the long stair up out of the deep, and come back into ${c.name}.`);
        return;
      }
      const sd = this.side(at.v);
      place = sd ? `deepb${sd.ti}s${sd.k}` : at.v[0] === 'n' ? `deep${at.v.slice(1)}` : `deepe${at.v.slice(1)}`;
    } else place = `deept${at.t}s${at.k}`;
    const ask = s.world.deepLanding;
    if (!ask) return;
    background(ask(place).then((p) => {
      if (!p) return;
      if (place.startsWith('deepe')) {
        const m = this.atlas?.mouths[Number(place.slice(5))];
        this.out(p.x, p.y, p.z, m?.kind === 'delve' ? `You climb the deep road up into the deeps of ${m.name}.` : `You climb up out of the deep, and come out into the open air by ${m?.name ?? 'a way up'}.`);
        return;
      }
      const g = s.game;
      g.setFloor(p.z);
      g.px = p.x;
      g.py = p.y;
      // A wary city: its wardens let the wanderer in, and watch them (U6).
      const node = 'v' in at && at.v[0] === 'n' ? Number(at.v.slice(1)) : -1, w = node >= 0 ? s.politics?.welcomeAt(node) : null;
      if (w?.welcome === 'wary' && !s.politics.admitted.has(node)) {
        s.politics.admitted.set(node, 'bribe');
        g.say(`The wardens of ${w.realm.name} let you in, but ${w.why}: one of them follows you about, and strangers pay more here.`);
      }
      if (!('v' in at)) g.say(`You stop in ${this.here().split(',')[0].replace(/^A /, 'a ').replace(/^The /, 'the ')}.`);
      s.toLocal();
      this.onChange();
      if (then) {
        background(s.loadAround(12).then(() => then()), 'the deep');
        return;
      }
      // Come to a city of the deep (U3): its view opens, as a town's does on the land.
      const n = 'v' in at && at.v[0] === 'n' ? this.atlas?.places[Number(at.v.slice(1))] : undefined;
      // (A grey dwarf hold's is its hall view, U4.)
      if (n?.city && s.host?.openCity) {
        const ll = s.travel.frame.toLL([(p.x + 0.5) * TILE_M, -(p.y + 0.5) * TILE_M]);
        background(s.host.openCity(`deeptown${n.id}${n.city.template === 'greydwarf' ? '~halls' : ''}`, { lon: ll[0], lat: ll[1] }, true), 'the deep');
      }
    }), 'the deep');
  }

  /** Out of the deep by a way up: on the local map at its tile, not in the deep. */
  private out(x: number, y: number, z: number | null, text: string): void {
    const g = this.s.game;
    this.at = null;
    this.legs = [];
    this.dest = null;
    g.setFloor(z);
    g.px = x;
    g.py = y;
    g.say(text);
    this.s.toLocal();
    this.onChange();
  }

  /**
   * A way into the deep taken on the local map (game/game.ts asks of a way that leads nowhere on
   * it): from the land, into the deep at that way, bound for the cavern it leads to; from a cavern
   * or a tunnel, back onto the travel map of the deep, bound for where it leads.
   */
  async take(w: DeepWayHit): Promise<void> {
    const a = await this.load();
    if (!a) return;
    const g = this.s.game;
    if (w.node === undefined) {
      // A way down kept by a watch or a war camp of the realm below (U8): its guards first.
      const keep = w.toEntrance !== undefined ? a.mouths[w.toEntrance]?.keep : undefined;
      if (keep && keep.kind !== 'post' && w.toEntrance !== undefined && !this.passed.has(w.toEntrance) && atGate(this, w, keep)) return;
      // From the land: the way in is a place of the deep.
      let v: string;
      let node: number;
      if (w.toEntrance !== undefined) {
        v = `e${w.toEntrance}`;
        node = a.mouths[w.toEntrance]?.node ?? -1;
        a.paths.forEach((p, ti) => {
          if (p.b < 0 && p.entrance === w.toEntrance) this.paths.add(ti);
        });
      } else {
        node = w.toNode ?? -1;
        v = `c:${w.place}`;
        const ll = this.s.travel.frame.toLL([(w.x + 0.5) * TILE_M, -(w.y + 0.5) * TILE_M]);
        this.caves.set(v, { key: v, name: w.title ?? 'the cave', lon: ll[0], lat: ll[1], node, x: w.x, y: w.y, z: w.z });
      }
      if (node >= 0) this.known.add(node);
      this.at = { v };
      g.say(`You go down into the dark: ${w.toEntrance !== undefined && a.mouths[w.toEntrance]?.kind === 'delve' ? 'the deep road' : 'the way'} goes down and down, past where any miner ever cut, toward ${w.name}.`);
      this.s.toDeep();
      if (node >= 0) plan(this, `n${node}`);
      return;
    }
    // In the deep already: back onto its travel map, bound for where the way leads.
    if (w.node !== undefined) this.at = { v: `n${w.node}` };
    this.s.toDeep();
    const to = w.toNode !== undefined ? `n${w.toNode}` : w.toEntrance !== undefined ? `e${w.toEntrance}` : null;
    if (to) {
      if (to[0] === 'e' && w.toEntrance !== undefined) a.paths.forEach((p, ti) => {
        if (p.b < 0 && p.entrance === w.toEntrance) this.paths.add(ti);
      });
      plan(this, to);
    }
  }

  /**
   * A character of a people of the deep begins at home (U7): in their city's cavern, set down there
   * as one arriving (its view opens), its tunnels known.
   */
  async beginIn(node: number): Promise<void> {
    const a = await this.load();
    if (!a) return;
    this.at = { v: `n${node}` };
    this.cameTo(node);
    this.s.politics?.admitted.set(node, 'bribe');
    this.setDown();
  }

  /**
   * An exile of the deep (U7): out under the open sky by the way up nearest their city (a sinkhole
   * or a lava tube; else a delve's gate), the way back down known to them.
   */
  async exileFrom(node: number): Promise<string | null> {
    const a = await this.load(), ask = this.s.world.deepLanding;
    const home = a?.places[node];
    if (!a || !home || !ask) return null;
    const k = Math.cos((home.lat * Math.PI) / 180);
    const far = (m: { lon: number; lat: number }) => Math.hypot((m.lon - home.lon) * k, m.lat - home.lat);
    const mouths = a.mouths.map((m, i) => ({ m, i })).sort((x, y) => (x.m.kind === 'delve' ? 1 : 0) - (y.m.kind === 'delve' ? 1 : 0) || far(x.m) - far(y.m));
    for (const { m, i } of mouths.slice(0, 6)) {
      const p = await ask(`deepe${i}`);
      if (!p) continue;
      // A delve's deep road lands in its deeps: an exile stands at its gate on the land instead.
      const onLand = m.kind === 'delve' ? null : p;
      const g = this.s.game;
      this.at = null;
      this.legs = [];
      this.dest = null;
      this.known.add(node);
      this.known.add(m.node);
      a.paths.forEach((q, ti) => {
        if (q.b < 0 && q.entrance === i) this.paths.add(ti);
      });
      if (onLand) {
        g.setFloor(onLand.z);
        g.px = onLand.x;
        g.py = onLand.y;
        this.s.toLocal();
      } else this.s.toLocalAt(m.lon, m.lat);
      this.onChange();
      return `${m.name}, ${m.kind === 'delve' ? 'a delve whose deep road' : m.kind === 'vent' ? 'a lava tube that' : 'a sinkhole that'} leads down toward ${a.places[m.node]?.name ?? 'the deep'}`;
    }
    return null;
  }

  /** Onto the travel map of the deep from where the party stands in it (T in a cavern or a tunnel). */
  open(): void {
    background(this.load().then(async () => {
      // Walked the hard way through the tunnels (on the local map): from where the party now stands.
      const g = this.s.game, ask = this.s.world.deepWhere;
      const here = ask && g.z !== null ? await ask(g.px, g.py, g.z) : null;
      if (here) {
        this.at = here;
        this.shore = -1;
        this.legs = [];
        this.dest = null;
      }
      if (this.at && 'v' in this.at && this.at.v[0] === 'n') this.cameTo(Number(this.at.v.slice(1)));
      this.s.toDeep();
    }), 'the deep');
  }

  /** Places of the deep to go to: those known, nearest first. */
  places(): { v: string; name: string; note: string; km: number }[] {
    const a = this.atlas, here = this.party();
    if (!a || !here) return [];
    const km = (ll: LL | null) => (ll ? kmBetween(here[0], here[1], ll[0], ll[1]) : 0);
    const out: { v: string; name: string; note: string; km: number }[] = [];
    for (const i of this.known) {
      const n = a.places[i];
      if (n) out.push({ v: `n${i}`, name: n.name, note: `${n.city ? `${n.city.kind} of the ${n.city.people}; ` : ''}${n.label.toLowerCase()}, ${n.tier ? 'lower' : 'upper'} deep${this.visited.has(i) ? '' : ' (heard of)'}`, km: km([n.lon, n.lat]) });
    }
    for (const ti of this.paths) {
      const p = a.paths[ti];
      if (p?.b < 0 && p.entrance !== undefined) {
        const m = a.mouths[p.entrance];
        if (m && !out.some((o) => o.v === `e${p.entrance}`)) out.push({ v: `e${p.entrance}`, name: m.name, note: m.kind === 'delve' ? 'a delve\'s deep road, up to the surface' : m.kind === 'vent' ? 'a lava tube, up to the surface' : 'a sinkhole, up to the surface', km: km([m.lon, m.lat]) });
      }
    }
    for (const c of this.caves.values()) out.push({ v: c.key, name: c.name, note: 'a cave, up to the surface', km: km([c.lon, c.lat]) });
    // The branches known (U9): hamlets and places to explore off the tunnels.
    for (const v of this.sides) {
      const sd = this.side(v);
      if (sd) out.push({ v, name: sd.name, note: `${sd.note}; ${distWords(sd.km)} down a side passage off ${a.paths[sd.ti].title.replace(/^A /, 'a ')}`, km: km([sd.lon, sd.lat]) });
    }
    // The waypoints of the tunnels known (water, and sometimes food).
    for (const ti of this.paths) {
      const p = a.paths[ti];
      for (const w of p?.ways ?? []) {
        out.push({ v: `w${ti}:${w.k}`, name: w.name.replace(/^./, (c) => c.toUpperCase()), note: `on ${p.title.replace(/^A /, 'a ')}; ${w.food ? 'water and food' : 'water'}${w.kind === 'camp' ? '; beware' : ''}`, km: km(this.along(p, w.k / p.parts)) });
      }
    }
    return out.sort((x, y) => x.km - y.km);
  }

  export(): DeepData {
    return { at: this.at, known: [...this.known], paths: [...this.paths], caves: [...this.caves.values()], visited: [...this.visited], ...(this.shore >= 0 ? { shore: this.shore } : {}), ...(this.sides.size ? { sides: [...this.sides] } : {}) };
  }

  import(d: DeepData | undefined): void {
    this.at = d?.at ?? null;
    this.shore = d?.shore ?? -1;
    this.crossing = null;
    this.known.clear();
    this.paths.clear();
    this.visited.clear();
    this.caves.clear();
    this.sides.clear();
    for (const v of d?.sides ?? []) this.sides.add(v);
    for (const n of d?.known ?? []) this.known.add(n);
    for (const n of d?.paths ?? []) this.paths.add(n);
    for (const n of d?.visited ?? []) this.visited.add(n);
    for (const c of d?.caves ?? []) this.caves.set(c.key, c);
  }
}

/** What a traveller learns of a sunless sea's ways across on coming to it. */
function seaWords(sea: DeepPlace['sea']): string {
  if (!sea) return '';
  const ways = [sea.ferry ? `a ferry of the ${sea.people} sails from its landing` : '', sea.hire ? `boatmen of the ${sea.people} hire out their boats` : '', sea.boat ? 'a boat lies drawn up at its landing' : ''].filter(Boolean);
  return ways.length ? ` ${ways.join('; ').replace(/^./, (c) => c.toUpperCase())}.` : ' No boat is to be had here: a raft, or the long way round the shore.';
}

/** What a traveller sees of who holds a fallen city on coming to it. */
function ruinWords(ruin: DeepPlace['ruin']): string {
  if (!ruin) return '';
  if (ruin.held === 'empty') return ' Nothing stirs in its streets.';
  if (ruin.held === 'beasts') return ' Beasts have made their dens in its houses.';
  if (ruin.held === 'monsters') return ' Things that are not beasts walk its streets.';
  return ruin.band === 'survivors' ? ` Smoke rises from one hall: a band of ${ruin.people} still lives among the ruins.` : ` Fires burn in its ruins: ${ruin.people} scavengers pick it clean.`;
}

const article = (w: string) => `${/^[aeiou]/.test(w) ? 'an' : 'a'} ${w}`;

