/**
 * Illness among people and towns (docs/design/illness.md, stages 3 and 4; actors/illness.ts).
 *
 * **The towns** (stage 4). Each town and city keeps, for each illness, the share of its people sick
 * with it and the share recovered (immune); a day at a time the shares move as an epidemic does:
 * the sick make others sick in proportion to how many can still catch it (more in a city, and with
 * poor sanitation for the illnesses of dirt and water), and the sick get well. Immunity wanes, so
 * an illness can come back. Besides the outbreaks there is the everyday sickness of a place: colds
 * (more in winter) and the flux (more where the streets are filthy). Outbreaks begin now and then
 * of themselves (a flux in a filthy town, rarely the pox), the wanderer can bring
 * one, and they spread along the roads to the towns about, more along a busy road, a day at a time.
 * Only the towns with an outbreak are kept; the rest are as everyday.
 *
 * **The people** (stage 3). The people about the wanderer are sick in the share their town has
 * (drawn for each person and day, so the same person is sick all day), or made sick by the
 * wanderer. A sick person shows it (coughing, flushed, pale), and passes it on: an illness of the
 * breath to one near them (two tiles) for long enough, one of touch to one beside them. The
 * wanderer catches it the same way (actors/illness.ts, `expose`), and passes their own on to the
 * people about, and so to their town. **The sick keep to their beds:** badly sick, at home; at
 * their worst, they go to a healer about (a physician, an apothecary, a priest), or stay abed if
 * there is none (`goalFor`, world/population.ts).
 *
 * **Quarantine.** A town with a bad outbreak (one in twenty sick), or with the plague at all, shuts
 * itself: its gates are shut to those coming in from the road (game/session.ts), the watch turn back
 * those who would leave by them (one can still go over the wall, or out where there is none), its
 * people keep indoors more, and the sickness goes down its roads a fifth as readily. It is lifted
 * when the sick are fewer than one in a hundred.
 */
import { hashString } from '@worldforge/core/gen/rng';
import { Illness, ILLNESSES, ILLNESS_BY_ID, stageOf } from '../../actors/illness';
import { Health } from '../../actors/health';
import { OUTDOOR, type Resident } from '../../world/population';
import { callName } from '../../world/folk-fight';
import { cap, chebXY, kmBetween } from '../../util';
import type { TownNode } from '../../worker/protocol';
import type { Actor } from '../../actors/actor';
import type { Population } from '../../world/population';
import type { SessionWorld } from '../session';
import type { Game } from '../game';
import type { Sky } from '../weather/weather';
import type { Justice } from '../law/justice';
import type { Travel } from '../travel/travel';

/**
 * What the epidemics use of the game (docs/architecture.md, The session: a part declares what it
 * uses, and a test can build it from a few stubs).
 */
export interface EpidemicsCtx {
  world: Pick<SessionWorld, 'towns'>;
  game: Game;
  readonly sky: Pick<Sky, 'season'>;
  o: { settings: { seed: string } };
  justice: Pick<Justice, 'settlement'>;
  travel: Pick<Travel, 'party'>;
  people: Pick<Population, 'everyone' | 'all' | 'opinions'>;
  state: { readonly mode: string };
  readonly player: Actor | null;
  nameIllnesses(towns: TownNode[]): void;
}

/** How an illness goes in a town: its basic reproduction (others each sick person makes sick), and the days one is sick. */
export const TOWN_COURSE: Record<string, { r0: number; days: number; dirt?: boolean; roads: number; dies: number }> = {
  cold: { r0: 1.3, days: 7, roads: 1, dies: 0 },
  flux: { r0: 1.1, days: 10, dirt: true, roads: 0.3, dies: 0.02 },
  pox: { r0: 2.6, days: 18, roads: 1, dies: 0.15 },
  plague: { r0: 3, days: 12, dirt: true, roads: 1.5, dies: 0.35 },
};
/**
 * The plague (stage 5): each day with none in the world, the chance it comes, to a town drawn by
 * how likely it is to come there (a port above all, a great city, a filthy one): about once in two
 * years in a world.
 */
const PLAGUE_DAY = 1 / 700;
/** The share of a town it begins with, and the share sick or dead past which a town is stricken (its sights). */
const PLAGUE_SEED = 0.003, STRICKEN = 0.005;
/** The dead of an outbreak past remembered (a share of the town), and for how many years. */
const LOSS_LEAST = 0.002, LOSS_YEARS = 3;
/** Of the great sicknesses that come now and then, the share that are one of the world's own deadly or grave illnesses, where it has one (H1). */
const WORLD_GREAT = 1 / 3;
/** The ids of the world's own illnesses begin so (game/sickness/world-illnesses.ts, `WORLD_PREFIX`). */
const WORLD_ILL = 'world_';
/** The share below which an outbreak is over. */
const OVER = 0.0005;
/** The share of a town an outbreak begins with. */
const SEED = 0.002;
/** Each day, the chance per town of an outbreak beginning of itself. */
export const SPONTANEOUS: Record<string, (t: TownNode, winter: boolean) => number> = {
  // (Colds are the everyday sickness of every place, more in winter: no outbreaks of their own.)
  flux: (t) => 0.0002 * Math.max(0, 1 - t.san / 80),
  pox: () => 0.000002,
};
/** How readily an outbreak goes down a road a day (times the share sick and the road's traffic). */
const ROAD_SPREAD = 0.5;
/**
 * Over the sea (water.md, W5): the chance a day that a ship carries a sickness from a port to one on
 * its lanes, more readily than by a road (a ship packs her crew and passengers close for days), by
 * the illness's own spreading and how many are sick, the nearer the likelier (a voyage of so many
 * days); a port shut by a quarantine sends no ships and lets none in.
 */
const SEA_SPREAD = 2;
/** How far (tiles) an illness of the breath reaches, and the chance a minute in reach of one sick (by stage). */
const BREATH_TILES = 2, BREATH_MIN = 0.0025;
/** The chance a minute beside one sick with an illness of touch (by stage). */
const TOUCH_MIN = 0.0015;
/** A quarantine: the share sick that shuts a town (any illness; the plague at this share), and that lifts it. */
const SHUT = 0.05, SHUT_PLAGUE = 0.01, OPEN = 0.01;
/** How readily an outbreak goes down the roads from a town shut. */
const SHUT_ROADS = 0.2;
/** Trades that treat the sick (game/town/conversation.ts, `healerFee`). */
const HEALERS = /physician|surgeon|leech|apothecary|healer|herbalist|barber|cunning|wise woman|midwife|priest|monk|\bnun\b|friar|nurse|nursing|infirmar/i;

export interface Outbreak {
  /** Shares of the town: sick, recovered (immune), and dead of it. */
  i: number;
  r: number;
  d?: number;
  since: number;
}

export interface EpidemicsData {
  /** By "<town id>|<illness>". */
  outbreaks: Record<string, Outbreak>;
  /** People made sick, by person id: the illness, its stage when last seen, and since when. */
  sick: Record<string, { id: string; since: number }>;
  day: number;
  /** Towns shut by a quarantine, by id: since when. */
  shut?: Record<string, number>;
  /** The dead of outbreaks past, by town (H1). */
  losses?: Record<string, { d: number; at: number }>;
}

export class Epidemics {
  towns: TownNode[] | null = null;
  private byId = new Map<string, number>();
  readonly outbreaks = new Map<string, Outbreak>();
  /** People the wanderer (or another) made sick, beyond their town's share. */
  readonly sick = new Map<string, { id: string; since: number }>();
  /** Towns shut by a quarantine (by id): since when. */
  readonly shut = new Map<string, number>();
  /** The dead of outbreaks past, by town (H1): the share of its people, and when the outbreak ended. */
  readonly losses = new Map<string, { d: number; at: number }>();
  private day = -1;
  private asked = false;
  /** When the sickness in the town the wanderer is in was last told (by town). */
  private told = new Map<string, number>();
  private lastT = -1;

  constructor(private readonly s: EpidemicsCtx) {}

  private get g() {
    return this.s.game;
  }

  /** The towns, asked of the worker once. */
  private load(): void {
    if (this.asked || !this.s.world.towns) return;
    this.asked = true;
    void this.s.world.towns().then((t) => this.setTowns(t)).catch(() => {});
  }

  /** The towns and their roads (from the worker). */
  setTowns(t: TownNode[]): void {
    this.towns = t;
    this.byId = new Map(t.map((x, i) => [x.id, i]));
    this.asked = true;
    this.s.nameIllnesses(t);
  }

  /** A town's index: by its id, or the nearest town to a place (a village takes its nearest town's sickness). */
  townIndex(id: string | null | undefined, lon?: number, lat?: number): number {
    const i = id ? this.byId.get(id) : undefined;
    if (i !== undefined || !this.towns || lon === undefined || lat === undefined) return i ?? -1;
    let best = -1, bd = Infinity;
    this.towns.forEach((t, k) => {
      const d = (t.lon - lon) ** 2 + (t.lat - lat) ** 2;
      if (d < bd) {
        bd = d;
        best = k;
      }
    });
    return bd < 0.25 ? best : -1;
  }

  private winter(): boolean {
    return this.s.sky.season === 'winter';
  }

  /** The everyday share sick with an illness in a town: colds, more in winter; the flux, more where it is filthy. */
  everyday(t: TownNode, id: string): number {
    if (id === 'cold') return this.winter() ? 0.03 : 0.01;
    if (id === 'flux') return 0.004 + 0.02 * Math.max(0, 1 - t.san / 100);
    return 0;
  }

  /** The share of a town sick with each illness now (the everyday, and any outbreak). */
  shares(ti: number): Map<string, number> {
    const out = new Map<string, number>();
    const t = this.towns?.[ti];
    if (!t) return out;
    for (const id of Object.keys(TOWN_COURSE)) {
      const v = this.everyday(t, id) + (this.outbreaks.get(`${t.id}|${id}`)?.i ?? 0);
      if (v > 0) out.set(id, Math.min(0.9, v));
    }
    return out;
  }

  /** An outbreak begun, or made worse, in a town (a share more sick). */
  seed(ti: number, id: string, amount = SEED): void {
    const t = this.towns?.[ti];
    if (!t || !TOWN_COURSE[id]) return;
    const k = `${t.id}|${id}`;
    const o = this.outbreaks.get(k);
    if (o) o.i = Math.min(0.9, o.i + amount);
    else this.outbreaks.set(k, { i: amount, r: 0, since: this.g.time });
  }

  /** A day in the towns: the outbreaks go their way, new ones begin, and they spread along the roads. */
  private dayPasses(): void {
    const towns = this.towns;
    if (!towns) return;
    const winter = this.winter(), rnd = (k: string) => (hashString(`${this.s.o.settings.seed}#ill#${this.day}#${k}`) % 1e6) / 1e6;
    const spreads: [number, string, number][] = [];
    for (const [k, o] of [...this.outbreaks]) {
      const [tid, id] = k.split('|');
      const ti = this.byId.get(tid), c = TOWN_COURSE[id];
      if (ti === undefined || !c) {
        this.outbreaks.delete(k);
        continue;
      }
      const t = towns[ti];
      const crowd = t.tier === 'city' ? 1.25 : 1;
      const dirt = c.dirt ? 0.6 + 0.8 * Math.max(0, 1 - t.san / 100) : 1;
      const gamma = 1 / c.days, beta = c.r0 * gamma * crowd * dirt;
      const S = Math.max(0, 1 - o.i - o.r);
      const newSick = beta * S * o.i, well = gamma * o.i;
      o.i = Math.max(0, o.i + newSick - well);
      // Of those whose sickness ends, some die of it (the plague a third of them).
      o.r = Math.min(1, o.r + well * (1 - c.dies));
      if (c.dies) o.d = Math.min(0.9, (o.d ?? 0) + well * c.dies);
      // Over: forgotten (the town's immunity with it, as if waned by the time the next comes; the
      // everyday sickness of a place goes on as before), which keeps the save small. Its dead are
      // kept a while (for the empty houses), then forgotten too.
      if (o.i < OVER && (!o.d || this.g.time - o.since > 120 * 86400)) {
        // The dead are remembered longer in what the town lacks (H1: game/economy/markets.ts): hands short, wages up.
        if ((o.d ?? 0) >= LOSS_LEAST) this.losses.set(tid, { d: Math.min(0.9, this.lossIn(tid) + o.d!), at: this.g.time });
        this.outbreaks.delete(k);
        continue;
      }
      if (o.i < OVER) {
        o.i = 0;
        continue;
      }
      // Down the roads.
      const roads = this.shut.has(t.id) ? SHUT_ROADS : 1;
      if (o.i >= 0.01) for (const [ni, w] of t.nb) if (rnd(`${k}>${ni}`) < Math.min(0.5, ROAD_SPREAD * c.roads * roads * o.i * w)) spreads.push([ni, id, SEED / 2]);
      if (o.i >= 0.005 && !this.shut.has(t.id)) {
        for (const [ni, days] of t.sea ?? []) {
          if (this.shut.has(towns[ni].id)) continue;
          if (rnd(`${k}~${ni}`) < Math.min(0.5, (SEA_SPREAD * c.roads * o.i) / days)) spreads.push([ni, id, SEED / 2]);
        }
      }
    }
    for (const [ni, id, a] of spreads) if (!this.outbreaks.has(`${towns[ni].id}|${id}`)) this.seed(ni, id, a);
    // Quarantines: shut where an outbreak is bad, lifted when it has passed.
    const worst = new Map<string, number>();
    for (const [k, o] of this.outbreaks) {
      const [tid, id] = k.split('|');
      worst.set(tid, Math.max(worst.get(tid) ?? 0, id === 'plague' || this.great(k) ? o.i * (SHUT / SHUT_PLAGUE) : o.i));
    }
    for (const [tid, v] of worst) if (v >= SHUT && !this.shut.has(tid)) this.shut.set(tid, this.g.time);
    for (const tid of [...this.shut.keys()]) if ((worst.get(tid) ?? 0) < OPEN) this.shut.delete(tid);
    // The plague comes, now and then, where none is.
    if (![...this.outbreaks.keys()].some((k) => this.great(k) && (this.outbreaks.get(k)?.i ?? 0) > 0) && rnd('plague') < PLAGUE_DAY) {
      // Now and then the great sickness is one of the world's own (H1): its deadliest.
      const own = ILLNESSES.filter((x) => x.id.startsWith(WORLD_ILL) && TOWN_COURSE[x.id] && (x.deadliness === 'deadly' || x.deadliness === 'grave'));
      const ti = this.plagueTown(rnd('plague-where'));
      if (own.length && rnd('plague-which') < WORLD_GREAT) this.seed(ti, own[Math.floor(rnd('plague-own') * own.length)].id, PLAGUE_SEED);
      else this.startPlague(ti);
    }
    // New outbreaks, of themselves.
    towns.forEach((t, ti) => {
      for (const [id, p] of Object.entries(SPONTANEOUS)) {
        if (this.outbreaks.has(`${t.id}|${id}`)) continue;
        if (rnd(`${t.id}|${id}`) < p(t, winter)) this.seed(ti, id);
      }
    });
  }

  // ---- The people about -----------------------------------------------------------------------------

  /** What a person is sick with today, if anything: made sick, or drawn by their town's share. */
  sickOf(r: Resident): { id: string; stage: 1 | 2 | 3 } | null {
    const day = Math.floor(this.g.time / 86400);
    if (this.sick.has(r.p.id)) return this.course(r.p.id);
    const here = this.hereIndex();
    // The sick in a hospital's wards (backlog W12): sick with what goes about the town, or the flux.
    if (r.p.trade === 'patient') {
      const h = hashString(`${r.p.id}#ward#${Math.floor(day / 10)}`);
      const top = here >= 0 ? [...this.shares(here)].filter(([id]) => id !== 'cold').sort((a, b) => b[1] - a[1])[0]?.[0] : undefined;
      return { id: top ?? 'flux', stage: h % 3 === 0 ? 3 : 2 };
    }
    if (here < 0) return null;
    for (const [id, share] of this.shares(here)) {
      const h = hashString(`${r.p.id}#${id}#${day}`);
      if ((h % 100000) / 100000 < share) return { id, stage: (h >>> 17) % 10 < 5 ? 1 : (h >>> 17) % 10 < 9 ? 2 : 3 };
    }
    return null;
  }

  /** The course of a sickness one has caught: sick for some days, worst in the middle, then well (and kept from it after). */
  course(id: string): { id: string; stage: 1 | 2 | 3 } | null {
    const own = this.sick.get(id);
    if (!own) return null;
    const d = (this.g.time - own.since) / 86400, len = (TOWN_COURSE[own.id]?.days ?? 7) * 1.2;
    if (d > len) return null;
    const grave = /grave|deadly/.test(ILLNESS_BY_ID.get(own.id)?.deadliness ?? '');
    return { id: own.id, stage: d < 1 ? 1 : d < len * 0.3 ? 2 : d < len * 0.6 ? (grave ? 3 : 2) : 1 };
  }

  /** The town the wanderer is in, or the nearest (its index; -1: none known). */
  hereIndex(): number {
    const st = this.s.justice.settlement();
    const [lon, lat] = this.s.travel.party();
    // Kept while the wanderer stays about the same place (the nearest town is a search of them all).
    const key = `${st?.id ?? ''}|${Math.round(lon * 50)}|${Math.round(lat * 50)}|${this.towns?.length ?? 0}`;
    if (key !== this.hereKey) {
      this.hereKey = key;
      this.here = this.townIndex(st?.id, lon, lat);
    }
    return this.here;
  }
  private hereKey = '';
  private here = -1;

  /** Where the plague comes: a town drawn by weight (a port, a city, a filthy place most). */
  private plagueTown(roll: number): number {
    const towns = this.towns ?? [];
    const w = towns.map((t) => (t.port ? 4 : 1) * (t.tier === 'city' ? 3 : 1) * (1 + 2 * Math.max(0, 1 - t.san / 100)) * Math.sqrt(t.pop / 1000));
    let x = roll * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < w.length; i++) if ((x -= w[i]) < 0) return i;
    return w.length - 1;
  }

  /** Whether an outbreak (by "<town>|<illness>") is of a great sickness: the plague, or one of the world's own deadly or grave illnesses. */
  private great(k: string): boolean {
    const id = k.slice(k.indexOf('|') + 1);
    return id === 'plague' || (id.startsWith(WORLD_ILL) && ['deadly', 'grave'].includes(ILLNESS_BY_ID.get(id)?.deadliness ?? ''));
  }

  /** The plague comes to a town (a ship's rats, a caravan): an outbreak begun there. */
  startPlague(ti: number): void {
    if (ti < 0 || !this.towns?.[ti]) return;
    this.seed(ti, 'plague', PLAGUE_SEED);
  }

  /** The plague in a town (by index): its outbreak, if it is stricken (many sick, or many dead). */
  plagueIn(ti: number): Outbreak | null {
    const t = this.towns?.[ti];
    const o = t ? this.outbreaks.get(`${t.id}|plague`) : undefined;
    return o && (o.i >= STRICKEN || (o.d ?? 0) >= STRICKEN) ? o : null;
  }

  /** The share of a town's people dead of its outbreaks lately. */
  deadIn(ti: number): number {
    const t = this.towns?.[ti];
    if (!t) return 0;
    let d = 0;
    for (const [k, o] of this.outbreaks) if (k.startsWith(`${t.id}|`)) d += o.d ?? 0;
    return Math.min(0.9, d);
  }

  /** Whether a town (by id) is shut by a quarantine. */
  isShut(id: string | null | undefined): boolean {
    return !!id && this.shut.has(id);
  }

  /**
   * Where a person goes instead of their plan's place (world/population.ts, `goalFor`): badly sick,
   * home to bed; at their worst, to a healer about (none, or a healer themselves: home); in a town
   * shut by quarantine, half the people indoors rather than out in the streets and squares.
   */
  goalFor(r: Resident, T: number, stop: { place: string }, goal: { x: number; y: number; z: number | null } | null): { x: number; y: number; z: number | null } | null | undefined {
    if (r.p.template === 'bandit') return undefined;
    // Dead of the town's outbreaks lately (the empty houses): not to be met.
    const here = this.hereIndex();
    if (here >= 0 && !r.p.homeId.startsWith('street')) {
      const dead = this.deadIn(here);
      if (dead > 0 && (hashString(`${r.p.id}#dead`) % 10000) / 10000 < dead) return null;
    }
    const sk = this.sickOf(r);
    const home = r.p.homeId.startsWith('street') || !r.p.home ? null : r.p.home;
    if (sk && sk.stage >= 3 && !HEALERS.test(r.p.trade)) {
      // The healer nearest their home, and well enough to see them.
      let best: Resident | null = null, bd = Infinity;
      for (const h of this.s.people.everyone()) {
        if (h === r || !HEALERS.test(h.p.trade) || !h.p.home || h.p.homeId.startsWith('street') || this.sickOf(h)) continue;
        const d = Math.abs(h.p.home.x - (home?.x ?? r.x)) + Math.abs(h.p.home.y - (home?.y ?? r.y));
        if (d < bd) {
          bd = d;
          best = h;
        }
      }
      if (best) return best.p.home;
      return home;
    }
    if (sk && sk.stage >= 2) return home;
    const st = this.s.justice.settlement();
    if (goal && st && this.shut.has(st.id) && OUTDOOR.has(stop.place) && hashString(`${r.p.id}#shut#${Math.floor(T / 86400)}`) % 2 === 0) return home;
    return undefined;
  }

  /** A sick person's look, in words. */
  static looks(id: string, stage: number): string {
    const sym = ILLNESS_BY_ID.get(id)?.stages[Math.max(0, stage - 1)] ?? [];
    if (stage >= 3) return 'They are gravely ill: grey and sweating, barely able to stand.';
    if (sym.includes('rash')) return 'Their skin is covered in sores.';
    if (sym.includes('cough')) return stage >= 2 ? 'They cough, deep and wet, and look flushed.' : 'They have a cough and a running nose.';
    if (sym.includes('fever')) return stage >= 2 ? 'They are flushed and sweating, and unsteady on their feet.' : 'They look flushed.';
    if (sym.includes('vomiting')) return 'They are grey-faced, and hold their stomach.';
    return 'They look pale and unwell.';
  }

  /** After each action: the days in the towns; the people about sick or well, passing it on, and catching it from the wanderer. */
  run(): void {
    this.load();
    const g = this.g, t = g.time;
    const day = Math.floor(t / 86400);
    if (this.towns && day !== this.day) {
      // At most two months caught up at once.
      const from = this.day < 0 ? day - 1 : Math.max(this.day, day - 60);
      for (let d = from + 1; d <= day; d++) {
        this.day = d;
        this.dayPasses();
      }
      this.day = day;
    }
    const dtMin = this.lastT < 0 ? 0 : Math.min(60, Math.max(0, (t - this.lastT) / 60));
    this.lastT = t;
    if (this.s.state.mode !== 'local') return;
    const a = this.s.player, ill = a?.get(Illness);
    if (!a || !ill) return;
    const mine = ill.cases.filter((c) => stageOf(c.severity) > 0 && TOWN_COURSE[c.id]);
    const here = this.hereIndex();
    for (const r of this.s.people.all()) {
      if (!r.present || r.z !== g.z || r.actor.get(Health)?.dead) {
        r.sick = undefined;
        continue;
      }
      const sk = this.sickOf(r);
      r.sick = sk ?? undefined;
      // A bad cough is heard now and then.
      if (sk && sk.stage >= 2 && dtMin && ILLNESS_BY_ID.get(sk.id)?.stages[sk.stage - 1].includes('cough') && g.isVisible(r.x, r.y) && g.dice.random() < dtMin * 0.01) g.say(`${cap(callName(r, this.s.people.opinions))} coughs, a deep, wet cough.`);
      const d = chebXY(r.x, r.y, g.px, g.py);
      if (!dtMin || d > BREATH_TILES) continue;
      // Catching it from them.
      if (sk) {
        const def = ILLNESS_BY_ID.get(sk.id);
        const breath = def?.spreads.includes('breath'), touch = def?.spreads.includes('touch');
        const pm = (breath ? BREATH_MIN : 0) + (touch && d <= 1 ? TOUCH_MIN : 0);
        if (pm) ill.expose(sk.id, 1 - Math.pow(1 - pm * sk.stage, dtMin), `${r.p.given}`, t, g.dice.random());
      }
      // Passing the wanderer's on to them, and so to their town.
      if (!sk && !this.sick.has(r.p.id)) for (const c of mine) {
        const def = ILLNESS_BY_ID.get(c.id)!;
        const pm = (def.spreads.includes('breath') ? BREATH_MIN : 0) + (def.spreads.includes('touch') && d <= 1 ? TOUCH_MIN : 0);
        if (pm && g.dice.random() < 1 - Math.pow(1 - pm * stageOf(c.severity), dtMin)) {
          this.sick.set(r.p.id, { id: c.id, since: t });
          if (here >= 0) this.seed(here, c.id, 0.0004);
          break;
        }
      }
    }
    this.tell(here);
    this.sights(here);
  }

  /** When a sight of a stricken town was last told. */
  private sightAt = -1e9;

  /**
   * A town stricken by the plague, as the wanderer sees it about them now and then: the carts of the
   * dead, the red crosses on the doors, the physicians in their beaked masks, the bonfires.
   */
  private sights(ti: number): void {
    const g = this.g;
    if (g.z !== null || !this.s.justice.settlement() || !this.plagueIn(ti) || g.time - this.sightAt < 40 * 60) return;
    if (g.dice.random() > 0.5) return;
    this.sightAt = g.time;
    const lines = [
      'A cart piled with the dead creaks along the street. Its driver, a cloth over his face, calls: "Bring out your dead!"',
      'A red cross is daubed on a door, and under it the words "Lord have mercy on us".',
      'A physician hurries by in a long waxed coat, his face hidden behind a beaked mask stuffed with herbs.',
      'Smoke drifts from a bonfire of bedding and clothes, burnt to drive off the bad air.',
      'Someone weeps behind a shuttered window. The street is empty but for a dog nosing at a bundle in a doorway.',
      'A man rings a handbell at the corner and calls the names of the dead of the day.',
    ];
    g.say(lines[Math.floor(g.dice.random() * lines.length)]);
  }

  /** Coming into a town where an illness goes about: told once a visit. */
  private tell(ti: number): void {
    const t = this.towns?.[ti], g = this.g;
    if (!t || !this.s.justice.settlement()) return;
    if (this.plagueIn(ti) && g.time - (this.told.get(`plague:${t.id}`) ?? -1e9) > 3 * 86400) {
      this.told.set(`plague:${t.id}`, g.time);
      this.told.set(t.id, g.time);
      g.say(`The plague is in ${t.name}. The streets are half empty, doors are marked with red crosses, and the air stinks of smoke and death.`);
    }
    if (this.shut.has(t.id) && g.time - (this.told.get(`shut:${t.id}`) ?? -1e9) > 3 * 86400) {
      this.told.set(`shut:${t.id}`, g.time);
      g.say(`${t.name} is shut against the sickness: the gates are barred, and the watch let no one in or out by them until it has passed.`);
    }
    const bad = [...this.outbreaks].filter(([k, o]) => k.startsWith(`${t.id}|`) && o.i >= 0.02).map(([k]) => k.split('|')[1]);
    if (!bad.length || g.time - (this.told.get(t.id) ?? -1e9) < 3 * 86400) return;
    this.told.set(t.id, g.time);
    const name = ILLNESS_BY_ID.get(bad[0])?.name ?? 'a sickness';
    g.say(`There is sickness in ${t.name}: ${name}, folk say. Doors are shut, and those in the streets keep their distance from one another.`);
  }

  /** Word of sickness in the towns about a place (for talk: game/town/talking.ts), the worst first. */
  news(lon: number, lat: number, km = 120): string[] {
    const towns = this.towns;
    if (!towns) return [];
    const out: { text: string; i: number }[] = [];
    for (const [k, o] of this.outbreaks) {
      const [tid, id] = k.split('|');
      if (o.i < (id === 'plague' ? 0.002 : 0.01)) continue;
      const t = towns[this.byId.get(tid) ?? -1];
      if (!t) continue;
      const d = kmBetween(lon, lat, t.lon, t.lat);
      // Word of the plague goes further.
      if (d > (id === 'plague' ? km * 2.5 : km)) continue;
      out.push({ text: id === 'plague' ? `They say the plague has come to ${t.name}${(o.d ?? 0) > 0.03 ? `, and the dead lie in the streets there` : ''}. God keep it from us.` : `They say there is ${ILLNESS_BY_ID.get(id)?.name ?? 'sickness'} in ${t.name}${o.i > 0.08 ? ', and many are dying of it' : ''}.`, i: id === 'plague' ? o.i + 1 : o.i });
    }
    return out.sort((a, b) => b.i - a.i).slice(0, 2).map((x) => x.text);
  }

  /** The shares of a town sick (of all its outbreaks) and dead of them (for the markets: game/economy/markets.ts). */
  sickIn(townId: string): { i: number; d: number } {
    let i = 0, d = 0;
    for (const [k, o] of this.outbreaks) if (k.startsWith(`${townId}|`)) {
      i += o.i;
      d += o.d ?? 0;
    }
    return { i, d: Math.min(0.9, d + this.lossIn(townId)) };
  }

  /**
   * Every town with sickness in it or dead of it lately, as `sickIn` gives each (for the markets'
   * prices of a day: reckoned at once rather than town by town).
   */
  /** The illnesses going about a town (by their id), the worst first. */
  outbreaksIn(id: string): string[] {
    return [...this.outbreaks].filter(([k, o]) => k.slice(0, k.lastIndexOf('|')) === id && o.i > 0).sort((a, b) => b[1].i - a[1].i).map(([k]) => k.slice(k.lastIndexOf('|') + 1));
  }

  sickTowns(): Map<string, { i: number; d: number }> {
    const out = new Map<string, { i: number; d: number }>();
    for (const [k, o] of this.outbreaks) {
      const tid = k.slice(0, k.lastIndexOf('|'));
      const had = out.get(tid) ?? { i: 0, d: 0 };
      had.i += o.i;
      had.d += o.d ?? 0;
      out.set(tid, had);
    }
    for (const tid of [...this.losses.keys()]) if (!out.has(tid)) out.set(tid, { i: 0, d: 0 });
    for (const [tid, v] of out) {
      v.d = Math.min(0.9, v.d + this.lossIn(tid));
      if (v.i <= 0 && v.d <= 0) out.delete(tid);
    }
    return out;
  }

  /**
   * The share of a town's people lost to its outbreaks past (H1): remembered after the outbreak is
   * forgotten, less and less over three years as the town fills again.
   */
  lossIn(townId: string): number {
    const l = this.losses.get(townId);
    if (!l) return 0;
    const left = 1 - (this.g.time - l.at) / (LOSS_YEARS * 365 * 86400);
    if (left <= 0) {
      this.losses.delete(townId);
      return 0;
    }
    return l.d * left;
  }

  export(): EpidemicsData {
    const r3 = (v: number) => Math.round(v * 10000) / 10000;
    return { shut: Object.fromEntries(this.shut), outbreaks: Object.fromEntries([...this.outbreaks].map(([k, o]) => [k, { i: r3(o.i), r: r3(o.r), ...(o.d ? { d: r3(o.d) } : {}), since: o.since }])), sick: Object.fromEntries([...this.sick].slice(-500)), day: this.day, ...(this.losses.size ? { losses: Object.fromEntries([...this.losses].map(([k, l]) => [k, { d: r3(l.d), at: l.at }])) } : {}) };
  }

  import(d: EpidemicsData | undefined): void {
    this.outbreaks.clear();
    this.sick.clear();
    this.shut.clear();
    this.losses.clear();
    if (!d) return;
    for (const [k, v] of Object.entries(d.shut ?? {})) this.shut.set(k, v);
    for (const [k, v] of Object.entries(d.losses ?? {})) this.losses.set(k, v);
    for (const [k, v] of Object.entries(d.outbreaks ?? {})) this.outbreaks.set(k, v);
    for (const [k, v] of Object.entries(d.sick ?? {})) this.sick.set(k, v);
    this.day = d.day ?? -1;
  }
}
