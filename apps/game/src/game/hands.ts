/**
 * Hands hired for the homestead (docs/design/homestead.md, H3): labourers, carpenters and masons of
 * the towns, paid for some days to come and build.
 *
 * - **Hiring** (in talk, in a settlement, by one with a homestead within a few days' walk): for three,
 *   seven or fourteen days, the wages paid at once. Three at the most.
 * - **On the way** they follow the wanderer, on the local map and the travel map alike.
 * - **At the homestead** they help at the wanderer's side (a craftsman the more at their own craft), or,
 *   told to stay, work on alone while the wanderer is about or away: eight hours a day, on the first
 *   building not done, with the materials at its site and what else it wants that lies about the
 *   homestead, which they haul there. With nothing to build, they weed the fields and bring in the
 *   harvest (game/field/farming.ts).
 * - **Their time up,** they go home; they can be paid to stay on, or let go sooner.
 *
 * Proposed numbers, to tune in play (rules/homestead.ts).
 */
import { TILE_M } from '@worldforge/core/local/chunk';
import { Inventory } from '../actors/items/inventory';
import { moneyText } from '../actors/components/index';
import { HAND_CRAFT, HAND_HOURS, HAND_KM, HAND_TRADES, HANDS_MOST, HELPER, HIRE_DAYS } from '../rules/homestead';
import { cap, cheb } from '../util';
import { callName, healthOf } from '../world/folk-fight';
import type { Resident } from '../world/population';
import type { PlacedPerson } from '../worker/protocol';
import type { PlaySession } from './session';

const DAY = 86400;
/** Within so many tiles of the homestead, those left at it are set down there. */
const NEAR = 120;

export interface Hand {
  p: PlacedPerson;
  /** Paid until then, at so much a day. */
  until: number;
  wage: number;
  mode: 'follow' | 'stay';
  /** Left at the homestead: which, and when their work was last reckoned. */
  home?: string;
  at?: number;
  /** A neighbour's day lent, not hired: the homestead they live by. */
  lent?: string;
  /** Following: when they last moved, and whether they come onto the map with the wanderer. */
  movedAt?: number;
  travelling?: boolean;
}

export interface HandsSave {
  hands?: Hand[];
  handNews?: string[];
}

export class Hands {
  list: Hand[] = [];
  /** What they did while the wanderer was away, told on coming back. */
  private news: string[] = [];

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  private of(id: string): Hand | undefined {
    return this.list.find((h) => h.p.id === id);
  }

  has(id: string): boolean {
    return this.list.some((h) => h.p.id === id);
  }

  /** The homestead a hand was left at. */
  home(id: string): string | undefined {
    return this.of(id)?.home;
  }

  private static trade(p: PlacedPerson): { wage: number; skill: string | null } | null {
    return HAND_TRADES.find(([re]) => re.test(p.trade))?.[1] ?? null;
  }

  /** What a hand adds to work of a skill (null: not a hired hand). */
  share(id: string, skill: string): number | null {
    const h = this.of(id);
    return h ? (Hands.trade(h.p)?.skill === skill ? HAND_CRAFT : HELPER) : null;
  }

  /** Those to keep in the world: following, and those at a homestead the wanderer is near. */
  people(): PlacedPerson[] {
    const g = this.g;
    return this.list.filter((h) => {
      if (h.mode === 'follow') return true;
      const home = this.s.homesteads.list.find((x) => x.id === h.home);
      return !!home && cheb(home, g.px, g.py) <= NEAR;
    }).map((h) => h.p);
  }

  private resident(id: string): Resident | undefined {
    for (const r of this.s.people.everyone()) if (r.p.id === id) return r;
    return undefined;
  }

  private name(h: Hand): string {
    const r = this.resident(h.p.id);
    return r ? callName(r, this.s.people.opinions) : h.p.given;
  }

  // ---- In talk ------------------------------------------------------------------------------------

  /** The nearest homestead of the wanderer's (km), if any. */
  private nearestKm(): number {
    const g = this.g;
    return Math.min(Infinity, ...this.s.homesteads.list.map((h) => (Math.hypot(h.x - g.px, h.y - g.py) * TILE_M) / 1000));
  }

  private money(): number {
    return this.s.player?.get(Inventory)?.money() ?? 0;
  }

  options(r: Resident): { id: string; label: string; why: string | null }[] {
    const h = this.of(r.p.id), out: { id: string; label: string; why: string | null }[] = [];
    if (h) {
      const left = Math.max(1, Math.ceil((h.until - this.g.time) / DAY)), here = this.s.homesteads.at(r.x, r.y);
      if (h.mode === 'follow') out.push({ id: 'hand:stay', label: 'Stay here at the homestead, and get on with the building.', why: here ? null : 'Not till you are at your homestead.' });
      else out.push({ id: 'hand:follow', label: 'Leave that, and come with me.', why: null });
      if (!h.lent) for (const d of HIRE_DAYS.slice(0, 2)) out.push({ id: `hand:more:${d}`, label: `Stay on ${d} days more. (${moneyText(d * h.wage)}; ${left} day${left > 1 ? 's' : ''} left)`, why: this.money() < d * h.wage ? 'You have not the coin.' : null });
      out.push({ id: 'hand:go', label: 'That is all I need of you. Go home.', why: null });
      return out;
    }
    const t = Hands.trade(r.p);
    if (!t || !this.s.homesteads.list.length || !this.s.justice.settlement() || r.p.age < 16 || r.p.template === 'guard') return out;
    const km = this.nearestKm(), wage = this.wageOf(t.wage);
    for (const d of HIRE_DAYS) {
      const why = this.list.length >= HANDS_MOST ? 'You have as many hands as you can manage.' : km > HAND_KM ? 'Your homestead is too far for them to go.' : this.money() < d * wage ? 'You have not the coin.' : null;
      out.push({ id: `hand:hire:${d}`, label: `Come and build at my homestead for ${d} days. (${moneyText(d * wage)}, paid now)`, why });
    }
    return out;
  }

  /** A day's wage here: by the town's (game/economy/markets.ts). */
  private wageOf(base: number): number {
    const m = this.s.markets.here();
    return Math.max(1, Math.round(base * (m ? this.s.markets.labour(m) : 1)));
  }

  /** What was asked of them in talk. Returns their answer. */
  choose(r: Resident, id: string): string {
    const o = this.options(r).find((x) => x.id === id), inv = this.s.player?.get(Inventory), g = this.g;
    if (!o || o.why || !inv) return 'Not now.';
    const [, what, n] = id.split(':'), days = Number(n);
    if (what === 'hire') {
      const wage = this.wageOf(Hands.trade(r.p)!.wage);
      if (!inv.pay(days * wage)) return 'Show me the coin first.';
      this.list.push({ p: JSON.parse(JSON.stringify(r.p)) as PlacedPerson, until: g.time + days * DAY, wage, mode: 'follow', movedAt: g.time });
      r.kept = 'follow';
      r.path = null;
      this.s.player?.changed();
      return 'Done. I will fetch my tools, and come along with you.';
    }
    const h = this.of(r.p.id);
    if (!h) return 'Not now.';
    if (what === 'more') {
      if (!inv.pay(days * h.wage)) return 'Show me the coin first.';
      h.until += days * DAY;
      this.s.player?.changed();
      return `${days} days more, then. Good.`;
    }
    if (what === 'stay') {
      h.mode = 'stay';
      h.home = this.s.homesteads.at(r.x, r.y)?.id;
      h.at = g.time;
      h.p.at = { x: r.x, y: r.y, z: r.z };
      r.kept = 'wait';
      r.path = null;
      return 'I will get on with it. Leave the timber and the stone where I can find them.';
    }
    if (what === 'follow') {
      h.mode = 'follow';
      h.home = undefined;
      h.movedAt = g.time;
      r.kept = 'follow';
      return 'As you like.';
    }
    this.leave(h);
    return 'Good luck with it, then.';
  }

  /** A neighbour lends a day's work (game/neighbours.ts): at the homestead's work till this time tomorrow, for nothing. */
  lend(r: Resident, home: string): void {
    const g = this.g;
    this.list.push({ p: JSON.parse(JSON.stringify(r.p)) as PlacedPerson, until: g.time + DAY, wage: 0, mode: 'follow', movedAt: g.time, lent: home });
    r.kept = 'follow';
    r.path = null;
  }

  /** Their homestead given up: those left at it go home. */
  released(home: string): void {
    for (const h of this.list.filter((o) => o.home === home)) this.leave(h);
  }

  /** A hand goes home. */
  private leave(h: Hand): void {
    this.list = this.list.filter((x) => x !== h);
    const r = this.resident(h.p.id);
    if (r) {
      r.kept = undefined;
      r.gone = true;
    }
  }

  // ---- As time passes -----------------------------------------------------------------------------

  tick(now: number): void {
    const s = this.s, g = this.g, local = s.state.mode === 'local';
    this.work(now);
    for (const h of [...this.list]) {
      if (s.people.dead.has(h.p.id)) {
        this.list = this.list.filter((x) => x !== h);
        continue;
      }
      if (now >= h.until) {
        const seen = this.resident(h.p.id)?.present || h.mode === 'follow';
        if (seen) g.say(`${cap(this.name(h))}'s time is up, and ${h.p.female ? 'she' : 'he'} takes the road home.`);
        else this.news.push(`${h.p.given}'s time was up, and ${h.p.female ? 'she' : 'he'} has gone home.`);
        this.leave(h);
        continue;
      }
      if (h.mode === 'stay') this.stay(h, local);
      else if (!local) h.travelling = true;
      else this.follow(h, now);
    }
    if (this.news.length && local && g.z === null && s.homesteads.at(g.px, g.py)) {
      for (const n of [...new Set(this.news)]) g.say(n);
      this.news = [];
    }
  }

  /** Those left at a homestead get on with its building. */
  private work(now: number): void {
    const homes = new Set(this.list.filter((h) => h.mode === 'stay' && h.home).map((h) => h.home!));
    for (const id of homes) {
      const hs = this.list.filter((h) => h.home === id && h.mode === 'stay').filter((h) => {
        const r = this.resident(h.p.id);
        return !r?.fight && !r?.plight && !(r && healthOf(r, now).dead);
      });
      if (!hs.length) continue;
      const from = Math.max(...hs.map((h) => h.at ?? now)), until = Math.min(now, ...hs.map((h) => h.until));
      // (At the wanderer's side they are counted in their work: game/homestead.ts.)
      if (this.s.homesteads.working) {
        for (const h of hs) h.at = now;
        continue;
      }
      if (until - from < 1800) continue;
      for (const h of hs) h.at = now;
      const said = this.s.homesteads.handsWork(id, (until - from) / 3600, (skill) => hs.reduce((t, h) => t + (this.share(h.p.id, skill) ?? 0), 0), hs.length);
      if (said) this.news.push(said);
      // Nothing left to build: they see to the fields (game/field/farming.ts).
      if (!this.s.homesteads.plans.some((p) => p.home === id && !p.done)) {
        this.s.stockcraft.handsTend(id);
        const tended = this.s.farms.handsTend(id, ((until - from) / 3600) * (HAND_HOURS / 24) * hs.length);
        if (tended) this.news.push(tended);
      }
    }
  }

  private stay(h: Hand, local: boolean): void {
    const g = this.g, at = h.p.at;
    const home = this.s.homesteads.list.find((x) => x.id === h.home);
    if (!local || g.z !== null || !home || !at || cheb(home, g.px, g.py) > NEAR) return;
    let r = this.resident(h.p.id);
    if (!r?.present) r = this.s.people.bring(h.p, g, at, 0, 4, () => g.dice.random()) ?? undefined;
    if (r && !r.fight && !r.plight) r.kept = 'wait';
  }

  private follow(h: Hand, now: number): void {
    const g = this.g, me = { x: g.px, y: g.py, z: g.z };
    let r = this.resident(h.p.id);
    // Come onto the map with the wanderer, or fallen far behind: beside them again.
    if (h.travelling || !r?.present || (!r.fight && !r.plight && (r.z !== me.z || cheb(r, me.x, me.y) > 30))) {
      r = this.s.people.bring(h.p, g, me, 1, 3, () => g.dice.random()) ?? undefined;
      if (!r) return;
      h.travelling = false;
      h.movedAt = now;
    }
    r.kept = 'follow';
    if (!r.fight && !r.plight) {
      let steps = Math.min(8, Math.max(1, Math.round((now - (h.movedAt ?? now)) / 1.2)));
      while (steps-- > 0 && cheb(r, me.x, me.y) > 1) if (!this.s.people.chase(r, g, me)) break;
    }
    h.movedAt = now;
    h.p.at = { x: r.x, y: r.y, z: r.z };
  }

  // ---- Saving ---------------------------------------------------------------------------------------

  export(): HandsSave {
    return { ...(this.list.length ? { hands: this.list.map((h) => ({ ...h, p: { ...h.p } })) } : {}), ...(this.news.length ? { handNews: [...this.news] } : {}) };
  }

  import(d: HandsSave | undefined): void {
    this.list = (d?.hands ?? []).map((h) => ({ ...h, p: { ...h.p }, ...(h.mode === 'follow' ? { travelling: true } : {}) }));
    this.news = [...(d?.handNews ?? [])];
  }
}
