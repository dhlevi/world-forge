/**
 * Travelling on the travel map: a route of steps (one chunk each, core local/travel.ts) walked one
 * after another with the clock running, until the party arrives, the player stops, or something
 * happens on the way. Long journeys come in legs, each planned when the last is walked.
 */
import type { CrossBy } from '../../rules/crossing';
import type { RouteOptions } from '@worldforge/core/local/travel';
import { background } from '../../app/errors';
import { LocalFrame } from '@worldforge/core/towns/plan';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import { BIOME_NAMES } from '@worldforge/core/gen/biomes';
import type { Game } from '../game';
import type { Gate, RouteStep, SiteInfo } from '../../worker/protocol';
import { TRAVEL_SIGHT_M } from '../discovery';

export type LL = [number, number];

/** A settlement travelled to: the party makes for one of its gates, not its middle. */
export interface DestSite {
  id: string;
  name: string;
  tier: string;
  lon: number;
  lat: number;
  gate?: Gate;
}

/** Real milliseconds per step at each speed. */
export const SPEEDS = [{ label: 'Slow', ms: 260 }, { label: 'Steady', ms: 90 }, { label: 'Fast', ms: 25 }];

/** The journey ahead at a glance (Travel.outlook). */
export interface Outlook {
  /** How far and how long (game seconds) this leg is, and when it ends (game time). */
  km: number;
  seconds: number;
  arrives: number;
  /** Stopping at dusk on the way: how far short of the end (km); null if it does not. */
  duskShortKm: number | null;
  /** Going on through dusk, arriving in the dark. */
  dark: boolean;
  /** Rivers waded, and rivers to swim or raft across. */
  fords: number;
  swims: number;
  /** Rivers crossed by a ferry (a fare each; water.md, W3). */
  ferries: number;
  /** Steps over wild (and high) mountain off the ways. */
  wild: number;
  high: number;
  /** The share of the way on roads, tracks and streets. */
  roadShare: number;
  /** Only the first leg of a longer journey. */
  partial: boolean;
}

/** Something that happened on the way, and whether it stops travel. */
export interface TravelEvent {
  text: string;
  stop: boolean;
  /** Worth a look on the local map. */
  zoom?: boolean;
}

/** Hours at which travel stops for the night, if the player wishes. */
export const DUSK_HOUR = 20;

/**
 * What happens on a step. A first, simple set (the storyteller and real encounters come later):
 * travellers on the roads, signs of animals in the wild, a river to ford, and nightfall.
 */
export function stepEvents(step: RouteStep, before: number, after: number, stopAtDusk: boolean, roll: () => number): TravelEvent[] {
  const out: TravelEvent[] = [];
  if (step.ford) out.push({ text: 'You wade across a river.', stop: false });
  if (step.crossing === 'bridge') out.push({ text: 'You cross a river by a makeshift bridge.', stop: false });
  const dayBefore = Math.floor(before / 86400), hourBefore = (before % 86400) / 3600, hourAfter = (after % 86400) / 3600;
  if (stopAtDusk && (hourBefore < DUSK_HOUR && (hourAfter >= DUSK_HOUR || Math.floor(after / 86400) > dayBefore))) {
    out.push({ text: 'The light is failing; you stop for the night.', stop: true });
  }
  const r = roll();
  if (step.way === 'road' || step.way === 'track') {
    if (r < 0.004) out.push({ text: 'Travellers are coming along the road toward you.', stop: true, zoom: true });
  } else if (step.way !== 'street' && r < 0.003) {
    out.push({ text: 'You come across fresh tracks.', stop: true, zoom: true });
  }
  return out;
}

export class Travel {
  /** Called on each step walked: extra seconds it took (skill checks, game/wanderer/practice.ts). */
  onStep: (st: RouteStep) => number = () => 0;
  /** Why the party cannot set out on foot now (at sea on a voyage: game/water/voyages.ts), or null. */
  heldBy: () => string | null = () => null;
  /** Whether they are master of a ship (game/water/ships.ts): a place chosen is then one to sail to, and no way on foot is looked for. */
  sails: () => boolean = () => false;
  /** How the wanderer passes a deep river without stopping at its bank, if they do: flying (a bird's form, levitating) or swimming at ease (a swimming beast's form: game/magic/shapes.ts). */
  overRivers: () => 'fly' | 'swim' | null = () => null;
  /** How much of the usual sight the light and weather allow (game/weather/weather.ts; 1 a clear day). */
  sightFactor: () => number = () => 1;
  steps: RouteStep[] = [];
  i = 0;
  dest: LL | null = null;
  destName = '';
  partial = false;
  running = false;
  planning = false;
  speed = 1;
  stopAtDusk = true;
  /** Looking for tracks as the party goes (from play, 18 December 2026; game/field/hunt.ts): slower, and signs of game found by any tracker. */
  tracking = false;
  /** How the route is chosen (backlog T2): the quickest, the most direct, or keeping to the roads; and whether to go round fords. */
  routeMode: 'fastest' | 'direct' | 'roads' = 'fastest';
  avoidFords = false;
  /** What lies across the road at a place, and stops it (the lines about a besieged town: game/war/sieges.ts), in words; and what is to be gone round. */
  stopped: (lon: number, lat: number) => string | null = () => null;
  avoid: () => NonNullable<RouteOptions['avoid']> = () => [];
  onStopped: () => void = () => {};
  /** How far the party sees where it stands now (m). */
  sightM = TRAVEL_SIGHT_M;
  /** The settlement being travelled to, if the destination is one. */
  destSite: DestSite | null = null;
  /** Where the route actually leads (a gate), if not the destination itself. */
  private goal: LL | null = null;
  /** Asks the worker for a settlement's gates (set by the play view). */
  requestSite: ((id: string, at: { lon: number; lat: number }) => Promise<{ site: SiteInfo | null; gates: Gate[] }>) | null = null;
  /**
   * At the bank of a river too deep to ford (backlog T3): the party waits there until the player
   * chooses to swim it or build a raft (`cross`), which the session resolves (rules/crossing.ts).
   */
  atRiver = false;
  /** Across the river being crossed (it may span more than one step). */
  private across = false;
  onCross: (by: CrossBy, st: RouteStep) => { ok: boolean; seconds: number; text: string } = () => ({ ok: false, seconds: 0, text: '' });
  /** Called on arriving: at a settlement (its gate), or at a point. */
  onArrive: (site: DestSite | null) => void = () => {};
  private timer = 0;
  /** Called whenever something changed (for the view). */
  onChange: () => void = () => {};
  readonly frame: LocalFrame;

  constructor(
    readonly game: Game,
    origin: LL,
    private requestRoute: (from: [number, number], to: LL, options: RouteOptions) => Promise<{ steps: RouteStep[] | null; partial: boolean }>,
  ) {
    this.frame = new LocalFrame(origin[0], origin[1]);
  }

  /** The party's place in lon/lat. */
  party(): LL {
    return this.frame.toLL([(this.game.px + 0.5) * TILE_M, -(this.game.py + 0.5) * TILE_M]) as LL;
  }

  chunkLL(cx: number, cy: number): LL {
    return this.frame.toLL([(cx * CHUNK + CHUNK / 2) * TILE_M, -(cy * CHUNK + CHUNK / 2) * TILE_M]) as LL;
  }

  /** The route still ahead, in lon/lat (from the party). */
  ahead(): LL[] {
    if (!this.steps.length) return [];
    return [this.party(), ...this.steps.slice(this.i).map((s) => this.chunkLL(s.cx, s.cy))];
  }

  /**
   * The journey ahead at a glance (from play, 28 November 2026): how far and how long (by the load
   * carried, as walking it will take), when the party arrives, whether it stops at dusk on the way
   * (and how far short), and the rivers to ford or cross. Null with no route.
   */
  outlook(): Outlook | null {
    if (!this.steps.length || this.i >= this.steps.length) return null;
    const g = this.game;
    let t = g.time, duskAt: number | null = null, fords = 0, swims = 0, ferries = 0, road = 0, wild = 0, high = 0;
    const n = this.steps.length - this.i;
    for (let k = this.i; k < this.steps.length; k++) {
      const st = this.steps[k], before = t, prevSwim = k > this.i && !!this.steps[k - 1].swim;
      t += st.min * 60 * g.loadSlow(st);
      if (st.ford) fords++;
      if (st.swim && !prevSwim) swims++;
      if (st.crossing === 'ferry') ferries++;
      if (st.wild) wild++;
      if ((st.wild ?? 0) > 1) high++;
      if (st.way === 'road' || st.way === 'track' || st.way === 'street') road++;
      const hb = (before % 86400) / 3600;
      if (duskAt === null && hb < DUSK_HOUR && ((t % 86400) / 3600 >= DUSK_HOUR || Math.floor(t / 86400) > Math.floor(before / 86400))) duskAt = k;
    }
    const hour = (t % 86400) / 3600;
    return {
      km: (n * CHUNK * TILE_M) / 1000, seconds: t - g.time, arrives: t,
      duskShortKm: this.stopAtDusk && duskAt !== null ? ((this.steps.length - duskAt - 1) * CHUNK * TILE_M) / 1000 : null,
      dark: !this.stopAtDusk && (hour >= DUSK_HOUR || hour < 5), fords, swims, ferries, wild, high, roadShare: road / n, partial: this.partial,
    };
  }

  /** What the ground is like where the party is. */
  here(): string {
    const s = this.steps[this.i - 1];
    if (!s) return '';
    const way = s.way === 'road' ? 'on the road' : s.way === 'track' ? 'on a track' : s.way === 'street' ? 'in the streets' : '';
    const land = (BIOME_NAMES as Record<number, string>)[s.biome]?.toLowerCase() ?? '';
    return [way, land].filter(Boolean).join(', ');
  }

  /** What to do at the end of a road followed (game/travel/wayfaring.ts), instead of arriving at a place. */
  private atEnd: (() => void) | null = null;

  /** Sets out along a road followed: its steps, where they end, and what to do there. */
  follow(steps: RouteStep[], to: LL, name: string, atEnd: () => void): void {
    this.clear();
    this.steps = steps;
    this.dest = to;
    this.destName = name;
    this.partial = false;
    this.atEnd = atEnd;
    this.onChange();
    this.start();
  }

  async setDest(ll: LL, name = '', site?: DestSite): Promise<void> {
    this.stop();
    this.atEnd = null;
    this.dest = ll;
    this.destName = name;
    this.destSite = site ? { ...site } : null;
    this.goal = null;
    if (this.sails()) return this.onChange();
    if (site && this.requestSite) {
      // Make for the way in nearest the party.
      const r = await this.requestSite(site.id, site);
      const [plon, plat] = this.party();
      const k = Math.cos((plat * Math.PI) / 180);
      let best: Gate | undefined, bd = Infinity;
      for (const g of r.gates) {
        const d = Math.hypot((g.lon - plon) * k, g.lat - plat);
        if (d < bd) {
          bd = d;
          best = g;
        }
      }
      if (best && this.destSite) {
        this.destSite.gate = best;
        this.goal = [best.lon, best.lat];
      }
    }
    await this.plan();
  }

  /** The route found again (the route's choices changed): from where the party stands now. */
  async replan(): Promise<void> {
    // (A road followed is followed, however routes are chosen.)
    if (!this.dest || this.atEnd || this.sails()) return;
    const was = this.running;
    this.stop();
    await this.plan();
    if (was && this.steps.length) this.start();
  }

  private async plan(): Promise<void> {
    if (!this.dest) return;
    this.atRiver = false;
    this.planning = true;
    this.onChange();
    const from: [number, number] = [Math.floor(this.game.px / CHUNK), Math.floor(this.game.py / CHUNK)];
    let r: Awaited<ReturnType<typeof this.requestRoute>>;
    try {
      r = await this.requestRoute(from, this.goal ?? this.dest, { mode: this.routeMode, avoidFords: this.avoidFords, avoid: this.avoid() });
    } catch (err) {
      // No route came back: say so, and leave the journey where it was.
      this.planning = false;
      this.running = false;
      this.steps = [];
      this.i = 0;
      this.game.say('The way there could not be worked out.');
      this.onChange();
      throw err;
    }
    this.planning = false;
    if (!r.steps) {
      this.steps = [];
      this.i = 0;
      this.game.say(this.destName ? `You can find no way on foot to ${this.destName}.` : 'You can find no way on foot to there.');
    } else {
      this.steps = r.steps;
      this.i = 0;
      this.partial = r.partial;
    }
    this.onChange();
  }

  start(): void {
    if (this.running || !this.steps.length) return;
    const held = this.heldBy();
    if (held) {
      this.game.say(held);
      return;
    }
    this.running = true;
    this.tick();
  }

  stop(): void {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = 0;
    this.onChange();
  }

  /** Crosses the river at the bank, by swimming or by raft; on across, the journey goes on. */
  cross(by: CrossBy): void {
    const st = this.steps[this.i];
    if (!this.atRiver || !st) return;
    const r = this.onCross(by, st);
    this.game.time += r.seconds;
    if (r.text) this.game.say(r.text);
    if (r.ok) {
      this.atRiver = false;
      this.across = true;
    }
    this.game.updateHud();
    this.onChange();
    if (r.ok) this.start();
  }

  clear(): void {
    this.stop();
    this.atEnd = null;
    this.atRiver = false;
    this.across = false;
    this.steps = [];
    this.i = 0;
    this.dest = null;
    this.destName = '';
    this.destSite = null;
    this.goal = null;
    this.onChange();
  }

  private tick(): void {
    if (!this.running) return;
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      background(this.step(), 'travel');
    }, SPEEDS[this.speed].ms);
  }

  private async step(): Promise<void> {
    if (!this.running) return;
    if (this.i >= this.steps.length) {
      if (this.partial && this.dest) {
        await this.plan();
        if (this.steps.length) this.tick();
        else this.stop();
        return;
      }
      this.arrive();
      return;
    }
    const g = this.game;
    // A deep river ahead: wait at the bank for the player's choice.
    const over = this.steps[this.i].swim && !this.across ? this.overRivers() : null;
    if (over) {
      g.say(over === 'fly' ? 'A wide river lies across the way: you pass over it on the air.' : 'A wide river lies across the way: you slip into it and swim across with ease.');
      this.across = true;
    }
    if (this.steps[this.i].swim && !this.across) {
      this.running = false;
      if (!this.atRiver) g.say('A wide river bars the way, too deep to ford, and no bridge is near. Swim it, or build a raft to cross.');
      this.atRiver = true;
      this.onChange();
      return;
    }
    const bar = this.stopped(...this.chunkLL(this.steps[this.i].cx, this.steps[this.i].cy));
    if (bar) {
      this.clear();
      g.say(bar);
      g.updateHud();
      this.onStopped();
      return;
    }
    const st = this.steps[this.i++];
    if (!st.swim) this.across = false;
    const before = g.time;
    g.px = st.cx * CHUNK + CHUNK / 2;
    g.py = st.cy * CHUNK + CHUNK / 2;
    g.time += st.min * 60 * g.loadSlow(st);
    g.activity = 'travel';
    // Fords, steep ground and the like (game/wanderer/practice.ts) may take longer.
    g.time += this.onStep(st);
    if (st.note) g.say(st.note);
    this.sightM = (st.sight ?? TRAVEL_SIGHT_M) * this.sightFactor();
    g.discovery.reveal(g.px, g.py, this.sightM);
    for (const ev of stepEvents(st, before, g.time, this.stopAtDusk, () => g.dice.random())) {
      g.say(ev.text);
      if (ev.stop) {
        this.running = false;
        if (ev.zoom) g.say('Press T (Back on foot) to see it close at hand.');
      }
    }
    g.updateHud();
    this.onChange();
    if (this.running) this.tick();
  }

  private arrive(): void {
    this.running = false;
    if (this.atEnd && this.dest) {
      const at = this.dest, then = this.atEnd;
      this.clear();
      this.placeAt(at[0], at[1]);
      then();
      return;
    }
    const site = this.destSite;
    if (site?.gate) {
      // Stand at the gate itself, not the middle of its chunk.
      const p = this.frame.fromLL(site.gate.lon, site.gate.lat);
      this.game.px = Math.floor(p[0] / TILE_M);
      this.game.py = Math.floor(-p[1] / TILE_M);
      const g = site.gate;
      this.game.say(g.walled ? `You arrive at ${site.name}, at ${g.name}.` : g.road ? `You come into ${site.name} by the ${g.road}.` : `You come to ${site.name}.`);
    } else {
      // A place on the map (a cave, a crypt, a ruin): at the place itself, its way in underfoot or
      // in sight (the local map then sets the party on open ground beside it if need be).
      if (this.dest) {
        const p = this.frame.fromLL(this.dest[0], this.dest[1]);
        this.game.px = Math.floor(p[0] / TILE_M);
        this.game.py = Math.floor(-p[1] / TILE_M);
      }
      this.game.say(this.destName ? `You arrive at ${this.destName}.` : 'You reach the place you were making for.');
    }
    this.steps = [];
    this.i = 0;
    this.dest = null;
    this.destSite = null;
    this.goal = null;
    this.game.updateHud();
    this.onChange();
    this.onArrive(site);
  }

  /**
   * The party has lost its way (the Endless Maze: game/below/curses.ts): it is somewhere else, `dx`, `dy`
   * chunks off, and the journey stops; going on plans the way again from where it now is.
   */
  astray(dx: number, dy: number): void {
    this.game.px += dx * CHUNK;
    this.game.py += dy * CHUNK;
    this.steps = this.steps.slice(0, this.i);
    this.partial = true;
    this.running = false;
    this.game.updateHud();
    this.onChange();
  }

  /** Puts the party at a place (lon/lat), as when leaving a town by one of its gates. */
  placeAt(lon: number, lat: number): void {
    const p = this.frame.fromLL(lon, lat);
    this.game.px = Math.floor(p[0] / TILE_M);
    this.game.py = Math.floor(-p[1] / TILE_M);
    this.game.updateHud();
    this.onChange();
  }
}
