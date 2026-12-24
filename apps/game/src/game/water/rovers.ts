/**
 * Pirates with a name (docs/design/water.md, W7; backlog N47; rules/rovers.ts): one captain out of each haven and each lawless port,
 * known in the waters about it, talked of in its ports and met there again and again.
 *
 * - **Met:** most pirates met in a captain's waters are that captain, by sight: their ship is known from far off.
 * - **They remember:** one paid off is civil about it the next time; one whose ship was taken from them wants blood, and looks for the
 *   wanderer; one let go with their life owes it, and lets the wanderer by, once.
 * - **An end to them:** dead, or put in irons, what is offered for them is had of any harbourmaster. In time someone else sails out of the
 *   same port.
 * - A ship of the wanderer's that they have taken (game/water/raids.ts) they sail themselves, till she is taken back.
 */
import { hashString } from '@worldforge/core/gen/rng';
import { moneyText } from '../../actors/components/index';
import { captainOf, EMPTY_DAYS, LAWLESS, NAMED, plainName, RANGE_KM, REFIT_DAYS, type Captain } from '../../rules/rovers';
import type { Hull } from '../../rules/own-ship';
import { cap, kmBetween } from '../../util';
import type { MarketNode } from '../../worker/protocol';
import type { PlaySession } from '../session';

const DAY = 86400;
/** Pirates off the colonies, and among a sea power's islands, against the Old World's seas (1); off the wild New World, and far from any port. */
const COLONY = 1.8, NAVAL = 1.5, WILD = 0.15, OPEN = 0.4;
/** How far the trade of a colony or a sea power draws them, and how far from any port is far (km). */
const RICH_KM = 900, FAR_KM = 1500;

/** What has passed between a port's captain and the wanderer. */
export interface Rover {
  gen: number;
  /** Heard of; met with; paid off; and how many ships they have lost to the wanderer. */
  heard?: boolean;
  met?: number;
  paid?: number;
  refits?: number;
  grudge?: boolean;
  /** Owes the wanderer their life. */
  spared?: boolean;
  /** Not at sea till then: without a ship, or dead and not yet followed. */
  until?: number;
  /** A ship of the wanderer's that they have. */
  has?: { name: string; hull: Hull; sound: number; lots: [number, number][] };
}
export interface RoversData {
  by: Record<string, Rover>;
}

export class Rovers {
  d: RoversData = { by: {} };
  private homes: MarketNode[] | null = null;
  private from: unknown = null;

  constructor(private readonly s: PlaySession) {}

  private get now(): number {
    return this.s.game.time;
  }
  private get seed(): string {
    return this.s.o.settings.seed;
  }

  /** The ports they sail from. */
  ports(): MarketNode[] {
    const nodes = this.s.markets.nodes;
    if (!this.homes || this.from !== nodes) {
      this.from = nodes;
      this.homes = (nodes ?? []).filter((m) => m.port && (!m.nw || m.colony || this.s.piracy.d.havens.includes(m.id)) && (this.s.piracy.haven(m.id) || (m.crime ?? 0) >= LAWLESS));
    }
    return this.homes;
  }
  /** What has passed with a port's captain (a dead one's place filled, when its time comes). */
  rec(home: string): Rover {
    return (this.d.by[home] ??= { gen: 0 });
  }
  captain(home: string): Captain {
    const x = this.d.by[home];
    const c = captainOf(this.seed, home, x?.gen ?? 0, x?.refits ?? 0);
    return x?.has ? { ...c, ship: x.has.name, hull: x.has.hull } : c;
  }
  /** Whether they are at sea now. */
  private out(home: string): boolean {
    return (this.d.by[home]?.until ?? 0) <= this.now;
  }
  /** The captains whose waters a place is in, the nearest first. */
  about(lon: number, lat: number, km = RANGE_KM): { c: Captain; km: number; at: MarketNode }[] {
    return this.ports().map((at) => ({ at, km: kmBetween(lon, lat, at.lon, at.lat) })).filter((x) => x.km <= km && this.out(x.at.id)).sort((a, b) => a.km - b.km).map((x) => ({ ...x, c: this.captain(x.at.id) }));
  }
  /** Who a pirate met here is, if they are anyone. */
  pick(lon: number, lat: number, r: () => number): Captain | null {
    const l = this.about(lon, lat).slice(0, 6).map((x) => ({ c: x.c, w: (1.2 - x.km / RANGE_KM) * (this.d.by[x.c.home]?.grudge ? 3 : 1) * (this.d.by[x.c.home]?.has ? 3 : 1) }));
    if (!l.length || r() >= NAMED) return null;
    let k = r() * l.reduce((t, x) => t + x.w, 0);
    return (l.find((x) => (k -= x.w) < 0) ?? l[0]).c;
  }
  /** How much more likely pirates are in these waters than in any (a voyage's day: game/water/voyages.ts). */
  danger(lon: number, lat: number): number {
    const n = this.about(lon, lat, RANGE_KM / 2)[0];
    return this.waters(lon, lat) * (this.ports().length ? (n ? 1 + 0.8 * (1 - n.km / (RANGE_KM / 2)) : 0.7) : 1);
  }
  /**
   * How thick pirates are in the waters of a place, for what goes by there to be robbed (from play, 24 December 2026): most off the colonies
   * and among the islands of a sea power; as ever in the Old World; and hardly any off the wild shores of the New, or far from any port.
   */
  waters(lon: number, lat: number): number {
    const ports = (this.s.markets.nodes ?? []).filter((m) => m.port);
    if (!ports.length) return 1;
    let near = Infinity, wild = false, k = 0;
    for (const m of ports) {
      const km = kmBetween(lon, lat, m.lon, m.lat);
      if (km < near) [near, wild] = [km, !!m.nw && !m.colony];
      const rich = m.colony ? COLONY : m.sea ? NAVAL : 0;
      if (rich && km < RICH_KM) k = Math.max(k, 1 + (rich - 1) * (1 - 0.5 * (km / RICH_KM)));
    }
    return k || (wild ? WILD : near > FAR_KM ? OPEN : 1);
  }

  // ---- What passes between them ---------------------------------------------------------------------

  /** Seen, and known for who they are: in words. */
  meets(c: Captain): string {
    const x = this.rec(c.home), again = x.met ?? 0, home = this.s.markets.at(c.home)?.name ?? 'no port they will name', own = x.has ? ` She is ${c.ship}. She is yours.` : '';
    x.met = again + 1;
    x.heard = true;
    if (own) return `${own.trim()} It is ${c.name}, who stands at the rail of her, where you used to.`;
    if (x.grudge) return `${cap(c.look)}: ${c.ship}. ${cap(plainName(c))} has not forgotten you, and has come a long way to say so.`;
    return again ? `${cap(c.look)}. You know her by now, and she knows you: ${c.ship}, and ${c.name}.` : `${cap(c.look)}. The hands know her, and say it quietly: ${c.ship}, out of ${home}, and ${c.name}.`;
  }
  /** Whether they let the wanderer by, for a life they owe: once. */
  forgives(c: Captain): boolean {
    const x = this.rec(c.home);
    if (!x.spared || x.has) return false;
    x.spared = undefined;
    x.met = (x.met ?? 0) + 1;
    return true;
  }
  paid(home: string): void {
    const x = this.rec(home);
    x.paid = (x.paid ?? 0) + 1;
  }
  /** Their ship taken, or burnt under them, and they alive. */
  lost(home: string, spared: boolean): void {
    const x = this.rec(home);
    x.refits = (x.refits ?? 0) + 1;
    x.until = this.now + REFIT_DAYS * DAY;
    // (Let go in a ship that was the wanderer's, they still have her.)
    if (!spared) x.has = undefined;
    x.spared = spared || undefined;
    x.grudge = spared ? undefined : true;
  }
  /** Dead, or in irons: what is offered for them. Someone else will have their place, in time. */
  ended(home: string): number {
    const x = this.rec(home), c = this.captain(home);
    this.d.by[home] = { gen: x.gen + 1, until: this.now + (EMPTY_DAYS + (hashString(`${this.seed}#${home}#${x.gen}`) % EMPTY_DAYS)) * DAY };
    return c.worth;
  }

  // ---- Talked of ------------------------------------------------------------------------------------

  /** What is said of them in a port this week. */
  news(siteId: string | null | undefined): string[] {
    const m = siteId ? this.s.markets.at(siteId) : undefined, week = Math.floor(this.now / (7 * DAY));
    if (!m?.port) return [];
    const said = this.told(m, week), w = this.waters(m.lon, m.lat);
    // (What the waters are like, where nobody is spoken of by name.)
    if (!said.length && w >= 1.25) return [m.colony ? 'Half of what leaves here for home goes in company, for the pirates. The other half ought to.' : 'With this many islands, there is always one with a pirate behind it. Ask who else is sailing your way.'];
    if (!said.length && w <= WILD) return ['Pirates? Here? Who would they rob?'];
    return said;
  }
  private told(m: MarketNode, week: number): string[] {
    return this.about(m.lon, m.lat).filter((x) => x.at.id !== m.id || !this.s.piracy.haven(m.id)).slice(0, 2).map(({ c, at }) => {
      const x = this.rec(c.home), k = hashString(`${this.seed}#rovernews#${m.id}#${c.home}#${week}`) % 5;
      x.heard = true;
      const who = `${c.name}, in ${c.ship}`;
      if (x.has) return `${cap(who)}, has been seen off ${at.name}. She was an honest ship once, they say, and somebody's.`;
      if (x.grudge) return `${cap(who)}, has been asking in every port from here to ${at.name} after whoever it was that took the last one.`;
      return [
        `${cap(who)}, took two ships off ${m.name} this month. Look for ${c.look}, and be somewhere else.`,
        `They have raised what they will give for ${c.name}: ${moneyText(c.worth)}, of any harbourmaster. Nobody has come to collect it.`,
        `${cap(who)}, waters at ${at.name}, and everybody knows it, and nobody at ${at.name} has ever heard of ${c.female ? 'her' : 'him'}.`,
        { courtly: `${cap(plainName(c))} took a merchantman last week, and sent the passengers ashore with their rings on. ${c.female ? 'She' : 'He'} kept the ship.`, greedy: `${cap(plainName(c))} will let you go for a third of what you have, and will know if you lie about it.`, cruel: `Do not try to buy off ${c.name}. A man at ${at.name} tried. They found the boat.` }[c.temper],
        `A master in from ${at.name} saw ${c.look} at dawn, and did not wait to see more.`,
      ][k];
    });
  }
  /** Those heard of or met, for the wanderer's own ships' window. */
  known(): { name: string; ship: string; home: string; worth: number; word: string }[] {
    return this.ports().filter((m) => (this.d.by[m.id]?.heard || this.d.by[m.id]?.met || this.d.by[m.id]?.has) && this.out(m.id)).map((m) => {
      const x = this.d.by[m.id], c = this.captain(m.id);
      return { name: c.name, ship: c.ship, home: m.name, worth: c.worth, word: x.has ? 'has a ship of yours' : x.grudge ? 'wants your blood' : x.spared ? 'owes you a life' : x.paid ? 'has had your money' : x.met ? 'met with' : 'heard of' };
    });
  }

  // ---- Saving ---------------------------------------------------------------------------------------

  export(): RoversData | undefined {
    return Object.keys(this.d.by).length ? (JSON.parse(JSON.stringify(this.d)) as RoversData) : undefined;
  }
  import(d: RoversData | undefined): void {
    this.d = { by: d?.by ? (JSON.parse(JSON.stringify(d.by)) as RoversData['by']) : {} };
    this.homes = null;
  }
}
