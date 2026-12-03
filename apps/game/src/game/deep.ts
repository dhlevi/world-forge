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
import { background } from '../app/errors';
import { TILE_M } from '@worldforge/core/local/chunk';
import type { DeepAtlas, DeepPath, DeepWayHit } from '../worker/protocol';
import type { PlaySession } from './session';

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
}

/** One stretch of a journey: along a tunnel from one stopping place to the next (or a cave's way, whole). */
interface Leg {
  /** The tunnel, and the stop (0 its first end, `parts` its other) it ends at. */
  t?: number;
  k?: number;
  /** A cave's way: the place it ends at. */
  v?: string;
  km: number;
  kind: 'road' | 'tunnel' | 'shaft';
}

/** Kilometres an hour on a deep road, in a natural tunnel, down (or up) a great shaft. */
export const DEEP_KMH = { road: 4, tunnel: 2.5, shaft: 1.5 };
/** Kilometres of a deep cave's long stair down to the cavern it names (some four hours). */
const CAVE_WAY_KM = 10;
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

/** What may happen on a stretch of a tunnel (a first, simple set; the deep's peoples on the roads come in U6). */
export function deepEvents(kind: Leg['kind'], roll: () => number): DeepEvent[] {
  const r = roll();
  if (kind === 'road') {
    if (r < 0.012) return [{ text: 'Lamps glimmer far ahead on the road: travellers of the deep are coming this way. You stop, and watch them come.', stop: true }];
    if (r < 0.04) return [{ text: 'The road runs between carved pillars here, the faces of long-dead kings worn smooth by the ages.' }];
    if (r < 0.055) return [{ text: 'A stretch of the road has fallen in; you climb over the rubble.', min: 30 }];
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

  constructor(private readonly s: PlaySession) {}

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
    const i = Number(v.slice(1));
    if (v[0] === 'n') return a.places[i] ? [a.places[i].lon, a.places[i].lat] : null;
    if (v[0] === 'e') return a.mouths[i] ? [a.mouths[i].lon, a.mouths[i].lat] : null;
    return null;
  }

  /** A place's name in words. */
  placeName(v: string): string {
    const a = this.atlas;
    if (v.startsWith('c:')) return this.caves.get(v)?.name ?? 'a cave';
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
      return `${this.placeName(at.v)}, a way up to the surface`;
    }
    const p = a.paths[at.t];
    return p ? `${p.title}, ${Math.round((at.k / p.parts) * p.km)} km from ${this.placeName(this.ends(p)[0])}` : '';
  }

  private kindOf(p: DeepPath): Leg['kind'] {
    return p.tier === 2 ? 'shaft' : p.road ? 'road' : 'tunnel';
  }

  /** Tunnels known from a place. */
  private edgesOf(v: string): { t?: number; to: string; km: number; kind: Leg['kind']; fromA?: boolean }[] {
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
  private hoursPerKm(kind: Leg['kind']): number {
    const g = this.s.game;
    const blind = g.carriedLight() <= 0 && g.darkSight() <= 0;
    return (1 / DEEP_KMH[kind]) * (blind ? 2 : 1) * g.loadSlow();
  }

  /**
   * Plans the way to a known place, along known tunnels (the quickest), from where the party is.
   * Returns whether a way was found.
   */
  plan(dest: string): boolean {
    const a = this.atlas, at = this.at;
    this.stop();
    this.legs = [];
    this.dest = null;
    if (!a || !at) return false;
    // Dijkstra over places; a party at a stopping place starts toward either end of its tunnel.
    const dist = new Map<string, number>(), prev = new Map<string, { from: string; t?: number; fromA?: boolean }>();
    const open: [string, number][] = [];
    const push = (v: string, d: number) => {
      if (d < (dist.get(v) ?? Infinity)) {
        dist.set(v, d);
        open.push([v, d]);
      }
    };
    const START = '@';
    if ('v' in at) push(at.v, 0);
    else {
      const p = a.paths[at.t], [ea, eb] = this.ends(p), part = p.km / p.parts, h = this.hoursPerKm(this.kindOf(p));
      dist.set(START, 0);
      for (const [v, n, fromA] of [[ea, at.k, false], [eb, p.parts - at.k, true]] as [string, number, boolean][]) {
        if (n * part * h < (dist.get(v) ?? Infinity)) {
          dist.set(v, n * part * h);
          prev.set(v, { from: START, t: at.t, fromA });
          open.push([v, n * part * h]);
        }
      }
    }
    const done = new Set<string>();
    while (open.length) {
      open.sort((x, y) => x[1] - y[1]);
      const [v, d] = open.shift()!;
      if (done.has(v)) continue;
      done.add(v);
      if (v === dest) break;
      // Only through caverns: a way up leads out of the deep.
      if (v !== ('v' in at ? at.v : '') && v[0] !== 'n') continue;
      for (const e of this.edgesOf(v)) {
        const nd = d + e.km * this.hoursPerKm(e.kind);
        if (nd < (dist.get(e.to) ?? Infinity)) {
          dist.set(e.to, nd);
          prev.set(e.to, { from: v, ...(e.t !== undefined ? { t: e.t, fromA: e.fromA } : {}) });
          open.push([e.to, nd]);
        }
      }
    }
    if (!prev.has(dest) && !('v' in at && at.v === dest)) return false;
    // The places in order, back from the destination; then their stretches.
    const chain: { to: string; t?: number; fromA?: boolean; from: string }[] = [];
    for (let v = dest; prev.has(v); v = prev.get(v)!.from) chain.unshift({ to: v, ...prev.get(v)! });
    const legs: Leg[] = [];
    for (const c of chain) {
      if (c.t === undefined) {
        // A cave's way: the long stair down to the cavern it names.
        legs.push({ v: c.to, km: CAVE_WAY_KM, kind: 'tunnel' });
        continue;
      }
      const p = a.paths[c.t], part = p.km / p.parts, kind = this.kindOf(p);
      // From a stopping place: from its stop; from a place: from the tunnel's end there.
      const k0 = c.from === START && !('v' in at) ? at.k : c.fromA ? 0 : p.parts;
      const k1 = c.fromA ? p.parts : 0, step = c.fromA ? 1 : -1;
      for (let k = k0 + step; step > 0 ? k <= k1 : k >= k1; k += step) legs.push({ t: c.t, k, km: part, kind });
    }
    this.legs = legs;
    this.dest = dest;
    this.onChange();
    return true;
  }

  /** The journey ahead: how far, how many hours, and when it ends (game time). */
  outlook(): { km: number; hours: number; arrives: number } | null {
    if (!this.legs.length) return null;
    let km = 0, h = 0;
    for (const l of this.legs) {
      km += l.km;
      h += l.km * this.hoursPerKm(l.kind);
    }
    return { km, hours: h, arrives: this.s.game.time + h * 3600 };
  }

  /** The route ahead as points (lon/lat), from the party. */
  ahead(): LL[] {
    const a = this.atlas, out: LL[] = [];
    const p0 = this.party();
    if (p0) out.push(p0);
    if (!a) return out;
    for (const l of this.legs) {
      if (l.t !== undefined) {
        const p = a.paths[l.t];
        out.push(this.along(p, l.k! / p.parts));
      } else if (l.v) {
        const ll = this.placeLL(l.v);
        if (ll) out.push(ll);
      }
    }
    return out;
  }

  // ---- Travelling ---------------------------------------------------------------------------------

  start(): void {
    if (this.running || !this.legs.length) return;
    const g = this.s.game;
    if (g.carriedLight() <= 0 && g.darkSight() <= 0) g.say('Without a light you go slowly, a hand on the wall, feeling for every step in the dark.');
    this.running = true;
    this.walked = 0;
    this.onChange();
    this.tick();
  }

  stop(): void {
    this.running = false;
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
    const leg = this.legs.shift();
    if (!leg) {
      this.running = false;
      this.onChange();
      return;
    }
    const g = this.s.game, a = this.atlas!;
    const hours = leg.km * this.hoursPerKm(leg.kind);
    g.time += hours * 3600;
    g.activity = 'travel';
    this.walked += hours;
    // Where the stretch ends: a tunnel's stop, or a place (its end).
    if (leg.t !== undefined) {
      const p = a.paths[leg.t];
      this.paths.add(leg.t);
      if (leg.k! <= 0 || leg.k! >= p.parts) this.at = { v: this.ends(p)[leg.k! <= 0 ? 0 : 1] };
      else this.at = { t: leg.t, k: leg.k! };
    } else if (leg.v) this.at = { v: leg.v };
    this.placeParty();
    for (const ev of deepEvents(leg.kind, () => g.dice.random())) {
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
    if (this.running && this.walked >= REST_AFTER_H && this.legs.length) {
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
  private arrive(): void {
    const at = this.at;
    if (!at || !('v' in at)) return;
    if (at.v[0] === 'n') this.cameTo(Number(at.v.slice(1)));
    this.setDown();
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
    if (first && n) {
      const city = n.city ? ` Here stands ${n.city.name}, a ${n.city.kind} of the ${n.city.people}${n.realm ? `, of ${n.realm}` : ''}.` : '';
      this.s.game.say(`You come into ${n.name}, ${article(n.label.toLowerCase())} of the ${n.tier ? 'lower' : 'upper'} deep.${city}${n.horror ? ' The deep folk will not come here: they say a horror lairs in this place.' : ''}`);
    }
  }

  /**
   * Sets the party down where it is on the local map: in a cavern's heart, at a tunnel's stopping
   * place, or out of the deep by a way up (or the cave it came in by).
   */
  setDown(): void {
    const at = this.at, s = this.s;
    if (!at) return;
    this.stop();
    let place: string;
    if ('v' in at) {
      if (at.v.startsWith('c:')) {
        const c = this.caves.get(at.v);
        if (c) this.out(c.x, c.y, c.z, `You climb the long stair up out of the deep, and come back into ${c.name}.`);
        return;
      }
      place = at.v[0] === 'n' ? `deep${at.v.slice(1)}` : `deepe${at.v.slice(1)}`;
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
      if (!('v' in at)) g.say(`You stop in ${this.here().split(',')[0].replace(/^A /, 'a ').replace(/^The /, 'the ')}.`);
      s.toLocal();
      this.onChange();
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
      if (node >= 0) this.plan(`n${node}`);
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
      this.plan(to);
    }
  }

  /** Onto the travel map of the deep from where the party stands in it (T in a cavern or a tunnel). */
  open(): void {
    background(this.load().then(() => {
      if (this.at && 'v' in this.at && this.at.v[0] === 'n') this.cameTo(Number(this.at.v.slice(1)));
      this.s.toDeep();
    }), 'the deep');
  }

  /** Places of the deep to go to: those known, nearest first. */
  places(): { v: string; name: string; note: string; km: number }[] {
    const a = this.atlas, here = this.party();
    if (!a || !here) return [];
    const k = Math.cos((here[1] * Math.PI) / 180);
    const km = (ll: LL | null) => (ll ? Math.hypot((ll[0] - here[0]) * k, ll[1] - here[1]) * 111.2 : 0);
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
    return out.sort((x, y) => x.km - y.km);
  }

  export(): DeepData {
    return { at: this.at, known: [...this.known], paths: [...this.paths], caves: [...this.caves.values()], visited: [...this.visited] };
  }

  import(d: DeepData | undefined): void {
    this.at = d?.at ?? null;
    this.known.clear();
    this.paths.clear();
    this.visited.clear();
    this.caves.clear();
    for (const n of d?.known ?? []) this.known.add(n);
    for (const n of d?.paths ?? []) this.paths.add(n);
    for (const n of d?.visited ?? []) this.visited.add(n);
    for (const c of d?.caves ?? []) this.caves.set(c.key, c);
  }
}

const article = (w: string) => `${/^[aeiou]/.test(w) ? 'an' : 'a'} ${w}`;

