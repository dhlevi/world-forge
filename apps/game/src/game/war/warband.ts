/**
 * A company of soldiers under the wanderer (docs/design/armies.md, stage A6; rules/warband.ts, its numbers), kept as a ship and her crew are
 * (game/water/crew.ts): it is somewhere, and the wanderer is with it or is not.
 *
 * - **Whose:** a captain's, out of the army they serve in, paid and fed by the realm as long as its wagons come through; or the wanderer's own,
 *   raised in the towns for a good deal of coin, and hired out to a realm at war, or not.
 * - **Where:** it goes with the wanderer along the roads, and camps where they leave the road. Nobody takes forty soldiers down a well. In an
 *   army it goes where the army goes.
 * - **Posts:** a captain, a quartermaster, a sergeant, a surgeon, a scout and an armourer, each a person with a name; one of the wanderer's
 *   companions may stand in. The rest are counted, by how many, how good, and in what heart.
 * - **In a battle** they stand where they are told, led by the wanderer or the captain, and those beside the wanderer are theirs.
 * - **Unpaid,** they grumble, slip away, and break; turned off unpaid, they come after what they are owed.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { objectId } from '@worldforge/core/local/tiles';
import { personName } from '@worldforge/core/lore/names';
import { check, type Grade } from '../../actors/checks';
import { Identity, moneyText, Skills } from '../../actors/components';
import { skillWord } from '../../actors/data/skills';
import { Inventory } from '../../actors/items/inventory';
import { WENT } from '../../rules/battle';
import * as W from '../../rules/warband';
import { an, cap, cheb, DAY, kmBetween, listAnd } from '../../util';
import type { MarketNode, PlacedPerson } from '../../worker/protocol';
import { lay, someone, stand, type Camped } from '../quests/deeds';
import type { Quest, RoleRef } from '../quests/model';
import { TEMPLATE_BY_ID } from '../quests/templates';
import type { PlaySession } from '../session';
import type { Army } from './campaigns';
import { comeUpon, couldCome } from './comers';

export interface Officer {
  p: PlacedPerson;
  post: W.Post;
  n: number;
  wage: number;
  hurt?: number;
}
export interface Band {
  name: string;
  kind: 'own' | 'realm';
  since: number;
  /** Fit to stand, and laid up: a few at a time, till when. */
  men: number;
  hurt: { n: number; till: number }[];
  /** How good they are, and in what heart. */
  n: number;
  mood: number;
  officers: Officer[];
  paidTo: number;
  /** Days of one man's food. */
  food: number;
  hungry?: number;
  day: number;
  at: { lon: number; lat: number };
  /** Told to stay where it is, and not to fall in behind the wanderer. */
  stays?: boolean;
  /** Falling in behind them now. */
  along?: boolean;
  fame: number;
  /** When it last had work, or a purse, or grumbled aloud. */
  worked: number;
  purse?: number;
  told?: number;
  /** The realm's wagons: when they are due; whether that has been told; and the guard sent to them. */
  wagons?: { due: number; told?: boolean; guard?: boolean; quest?: string };
}
export interface Grudge {
  p: PlacedPerson;
  sum: number;
  n: number;
  next: number;
  band: string;
}
export interface WarbandData {
  b: Band | null;
  grudges: Grudge[];
  /** Taken on already in a town this week: how many, and which officers. */
  taken: Record<string, { men: number; who: string[] }>;
  camp?: { key: string; spot: NonNullable<Camped['spot']> };
}
export interface Act { id: string; label: string; why: string | null; sure?: boolean   /** Words of the wanderer's own go with it: what is asked for. */
  ask?: string;
  /** What those by say to it, before it is done. */
  says?: string[];
}
export interface Section { title: string; lines: string[]; acts: Act[] }

const NEAR_KM = 2.5;
const SETS = ['tent', 'wagon', 'rack', 'crate', 'barrel', 'sack'];

export class Warband {
  d: WarbandData = { b: null, grudges: [], taken: {} };
  private folk: Camped | null = null;
  private after: PlacedPerson[] = [];

  constructor(private readonly s: PlaySession) {}

  private get now(): number {
    return this.s.game.time;
  }
  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }
  private get money(): number {
    return this.inv?.money() ?? 0;
  }
  private called(): string {
    return this.s.player?.get(Identity)?.name.split(' ')[0] ?? 'The Wanderer';
  }
  private lead(): number {
    return this.s.player?.get(Skills)?.d.levels.leadership ?? 0;
  }
  private rnd(key: string): () => number {
    return mulberry32(hashString(`${this.s.o.settings.seed}#warband#${key}`));
  }

  // ---- What there is ------------------------------------------------------------------------------------------

  get b(): Band | null {
    return this.d.b;
  }
  /** The wanderer's own, and not a realm's. */
  own(): Band | null {
    return this.b?.kind === 'own' ? this.b : null;
  }
  heads(b = this.b): number {
    return b ? b.men + b.hurt.reduce((t, h) => t + h.n, 0) + b.officers.length : 0;
  }
  /** The army it is with: the wanderer's, if it serves there. */
  army(): Army | undefined {
    const b = this.b, v = this.s.soldiering.d.v;
    return b && v && (b.kind === 'realm' || v.band) ? this.s.soldiering.army() : undefined;
  }
  /** Where it is. */
  where(): { lon: number; lat: number } {
    const a = this.army(), at = a && (this.s.campaigns.camp(a) ?? this.s.campaigns.where(a));
    // (Beside the army's own camp, and not in it.)
    return at ? { lon: at.lon + 0.0009, lat: at.lat + 0.0007 } : this.b!.at;
  }
  away(): number {
    const [lon, lat] = this.s.travel.party(), at = this.where();
    return kmBetween(lon, lat, at.lon, at.lat);
  }
  near(): boolean {
    return !!this.b && this.away() <= NEAR_KM;
  }
  officer(post: W.Post): Officer | undefined {
    return this.b?.officers.find((o) => o.post === post && (o.hurt ?? 0) <= this.now);
  }
  /** How well a post's work is done: by whoever holds it, or one of the wanderer's companions who is there. */
  best(post: W.Post): { n: number; who: string; stands: boolean } | null {
    const o = this.officer(post);
    let out = o ? { n: o.n, who: o.p.given, stands: false } : null;
    if (this.near()) for (const c of this.s.company.following()) {
      const n = Math.round(this.s.company.keep.skill(c, W.POSTS[post].skill) * W.STANDS_IN);
      if (n >= 15 && n > (out?.n ?? 0)) out = { n, who: c.p.given, stands: true };
    }
    return out;
  }
  private post(post: W.Post): number {
    return this.best(post)?.n ?? 0;
  }
  perDay(b = this.b): number {
    return b ? b.officers.reduce((t, o) => t + o.wage, 0) + (b.men + b.hurt.reduce((t, h) => t + h.n, 0)) * W.wageOf(b.n) : 0;
  }
  owed(b = this.b): number {
    return b ? Math.max(0, Math.floor(((this.now - b.paidTo) / DAY) * this.perDay(b))) : 0;
  }
  private eats(): number {
    return this.heads() * W.saves(this.post('quartermaster'));
  }
  days(): number {
    return this.b ? this.b.food / Math.max(1, this.eats()) : 0;
  }
  /** What a realm pays for it, a week. */
  price(): number {
    const b = this.b;
    return b ? Math.round((b.men + b.officers.length) * W.PRICE(b.n, b.fame)) : 0;
  }
  /** Whether it can be hired out. */
  forHire(): string | null {
    const b = this.own();
    return !b ? 'You have no company.' : b.men < W.LEAST ? `Fewer than ${W.LEAST} is not a company.` : !this.near() ? 'Your company is not here to be looked at.' : null;
  }
  /** Robbers by the road, with that many spears about (game/law/justice.ts). */
  road(): number {
    return this.b?.along && this.b.men >= 8 ? 0 : 1;
  }

  // ---- Raised ------------------------------------------------------------------------------------------------------

  /** The town the wanderer is in, where soldiers are to be had. */
  private town(): MarketNode | undefined {
    const t = this.s.justice.settlement(), m = t && this.s.markets.at(t.id);
    return m && m.id === t.id ? m : undefined;
  }
  private key(m: MarketNode): string {
    return `${m.id}#${Math.floor(this.now / (7 * DAY))}`;
  }
  private left(m: MarketNode): number {
    const k = this.key(m);
    return Math.max(0, W.offered(m.pop, m.tier, this.rnd(`men#${k}`)()) - (this.d.taken[k]?.men ?? 0));
  }
  private took(m: MarketNode): { men: number; who: string[] } {
    const k = this.key(m), week = k.split('#')[1];
    for (const x of Object.keys(this.d.taken)) if (!x.endsWith(`#${week}`)) delete this.d.taken[x];
    return (this.d.taken[k] ??= { men: 0, who: [] });
  }
  private manCost(m: MarketNode): number {
    return Math.round((W.BOUNTY + W.ARMS) * this.s.markets.labour(m));
  }
  /** Those in a town who would take a post, this week. */
  offers(m: MarketNode): Officer[] {
    const k = this.key(m), r = this.rnd(`officers#${k}`), n = m.tier === 'city' ? 5 : m.tier === 'village' ? 0 : 3, out: Officer[] = [], ci = this.s.realms.realm(m.realm)?.culture ?? 0;
    for (let i = 0; i < n; i++) out.push(this.makes(`${k}#${i}`, W.POST_ORDER[Math.floor(r() * W.POST_ORDER.length)], 24 + Math.floor((r() + r()) * 24), ci));
    return out.filter((o) => !this.d.taken[k]?.who.includes(o.p.id) && !this.s.people.dead.has(o.p.id));
  }
  private makes(key: string, post: W.Post, n: number, culture: number): Officer {
    const r = this.rnd(`who#${key}#${post}`), female = r() < 0.25, nm = personName(culture, female, r), d = W.POSTS[post], g = this.s.game;
    const p: PlacedPerson = { ...someone({ s: this.s }, `band:${key}`, post, 0, d.trade, { x: g.px, y: g.py, z: null }), female, name: nm.full, given: nm.given, culture, age: 26 + Math.floor(r() * 26), skill: post === 'sergeant' || post === 'captain' ? 46 : 28, household: 'the company', homeId: 'band:own' };
    return { p, post, n, wage: W.officerWage(post, n) };
  }
  private fresh(kind: Band['kind'], name: string, n: number): Band {
    const [lon, lat] = this.s.travel.party();
    return { name, kind, since: this.now, men: 0, hurt: [], n, mood: W.MOOD_START, officers: [], paidTo: this.now, food: 0, day: this.now, at: { lon, lat }, fame: 0, worked: this.now };
  }
  /** So many taken on, here. */
  private hire(m: MarketNode, n: number): string {
    const cost = this.manCost(m) * n;
    if (!this.inv?.pay(cost)) return 'You have not the coin.';
    const b = (this.d.b ??= this.fresh('own', `${this.called()}'s Company`, W.GREEN));
    this.settlesPay(b);
    b.n = (b.n * b.men + (W.GREEN + (m.tier === 'city' ? 4 : 0)) * n) / (b.men + n);
    b.men += n;
    this.took(m).men += n;
    this.s.player?.changed();
    return `${n} of them make their mark, for ${moneyText(cost)}. Some of them have held a spear before. One has brought his own, and it is a hay fork.`;
  }
  /** A dead warlord's men, come over to the wanderer where his hold was, with those who were his captains (game/story/reign.ts). */
  joins(n: number, who: { id: string; name: string; given: string; female: boolean }[], at: { lon: number; lat: number }, culture: number): void {
    const b = (this.d.b ??= this.fresh('own', `${this.called()}'s men`, 30)), had = b.men > 0;
    this.settlesPay(b, () => {
      b.n = (b.n * b.men + 32 * n) / (b.men + n);
      b.men += n;
      who.slice(0, 2).forEach((w, i) => {
        const post = (['captain', 'sergeant'] as const)[i];
        if (b.officers.some((o) => o.post === post)) return;
        const o = this.makes(w.id, post, 42, culture);
        b.officers.push({ ...o, p: { ...o.p, ...w } });
      });
    });
    b.food += n * 10;
    // (At the hold, where they live; unless there was a company already, to which they come.)
    if (!had) Object.assign(b, { at, mood: 50, stays: true });
    this.camps();
  }
  /** One of its officers no longer: who it was. */
  without(id: string): PlacedPerson | null {
    const b = this.b, o = b?.officers.find((x) => x.p.id === id);
    if (!b || !o) return null;
    this.settlesPay(b, () => void (b.officers = b.officers.filter((x) => x !== o)));
    this.camps();
    return o.p;
  }
  /** What is owed up to now set down at the old rate, before there are more or fewer to pay. */
  private settlesPay(b: Band, change: () => void = () => {}): void {
    const owed = this.owed(b);
    change();
    b.paidTo = this.now - (owed / Math.max(1, this.perDay(b))) * DAY;
  }
  /** A captain's company, out of the army they serve in (game/war/soldiering.ts). */
  grant(a: Army, regard: number): void {
    if (this.b) return;
    const ci = this.s.realms.realm(a.realm)?.culture ?? 0, b = this.fresh('realm', `the company you have of ${this.s.campaigns.name(a.realm)}`, 28);
    b.men = W.granted(this.lead(), regard);
    for (const post of ['sergeant', 'quartermaster'] as const) b.officers.push({ ...this.makes(`${a.id}#${Math.floor(this.now)}`, post, 34 + (hashString(`${a.id}${post}`) % 14), ci) });
    b.food = b.men * 12;
    b.wagons = { due: this.now + W.WAGONS.every * DAY };
    this.d.b = b;
    this.s.game.say(`You are given a company: ${b.men} men, with ${listAnd(b.officers.map((o) => `${o.p.given} for ${W.POSTS[o.post].name}`))}. The realm pays them, and feeds them, when the wagons get through. (Shift+J.)`);
  }
  /** The service over: a realm's company goes back to it. */
  release(): void {
    const b = this.b;
    if (b?.kind === 'realm') this.gone();
    else if (b) b.at = { ...this.where() };
  }
  private gone(): void {
    this.d.b = null;
    this.strike();
  }

  // ---- The window (screens/warband.ts) -----------------------------------------------------------------------------------

  sections(): Section[] {
    const b = this.b, m = this.town(), out: Section[] = [], near = this.near(), act = (id: string, label: string, why: string | null = null, sure = false): Act => ({ id, label, why, ...(sure ? { sure } : {}) });
    if (b) {
      const own = b.kind === 'own', hurt = b.hurt.reduce((t, h) => t + h.n, 0), a = this.army(), owed = this.owed(), coin = this.money, v = this.s.soldiering.d.v;
      out.push({
        title: cap(b.name), lines: [
          `${b.men} who can stand, ${W.qualityWord(b.n)}, and ${W.moodWord(b.mood)}${hurt ? `; ${hurt} laid up` : ''}. ${a ? `With the army: ${this.s.campaigns.doing(a)}.` : b.along ? 'On the road behind you.' : near ? 'Camped close by.' : `Camped ${Math.round(this.away())} km from here.`}`,
          own ? `They cost ${moneyText(Math.round(this.perDay()))} a day, and are owed ${owed ? moneyText(owed) : 'nothing'}. They are paid every seventh day you are with them, out of your purse.` : `The realm pays them. ${owed > this.perDay() * (W.WAGONS.every + 3) ? 'It has not, lately.' : ''}`.trim(),
          `Food for ${Math.floor(this.days())} days.`,
          ...(own ? [`What is said of them: ${b.fame >= 60 ? 'that they are the best that money buys' : b.fame >= 30 ? 'that they are worth it' : b.fame > 8 ? 'that they turn up' : 'nothing, yet'}. A realm would give ${moneyText(this.price())} a week for them.${v?.band && v.kind !== 'crown' ? ` They are hired for ${Math.max(0, Math.ceil((v.until - this.now) / DAY))} days more.` : ''}`] : []),
        ],
        acts: [
          ...(own && owed ? [act('pay', `Pay them what they are owed (${moneyText(owed)})`, !near ? 'They are not here.' : coin < owed ? 'You have not the coin.' : null)] : []),
          ...(own ? [act('purse', `Share out a week's pay over their wages (${moneyText(Math.round(this.perDay() * 7))})`, !near ? 'They are not here.' : (this.now - (b.purse ?? -1e9)) / DAY < 14 ? 'You did it not long since.' : coin < this.perDay() * 7 ? 'You have not the coin.' : null)] : []),
          ...(a ? [] : [b.stays ? act('along', 'Tell them to march with you again') : act('stays', 'Tell them to stay where they are camped')]),
          ...(own || !a ? [act('forage', 'Let them live off the country', !near ? 'They are not here.' : this.s.justice.settlement() && m?.tier !== 'village' ? 'Not in a town.' : null)] : []),
          ...(own ? [act('off', `Pay them off, and part (${moneyText(owed)})`, v?.band ? (v.kind === 'crown' ? 'They are the nearest thing you have to a guard.' : 'They are hired out. See it through.') : !near ? 'They are not here.' : coin < owed ? 'You have not the coin.' : null, true), act('turned', 'Turn them off as they are, unpaid', v?.band ? (v.kind === 'crown' ? 'They are the nearest thing you have to a guard.' : 'They are hired out. See it through.') : !near ? 'They are not here.' : owed < 1 ? 'They are owed nothing.' : null, true)] : []),
        ],
      });
      if (b.wagons) out.push(this.wagonsOf(b, act));
      out.push({
        title: 'Who holds what', lines: W.POST_ORDER.map((p) => {
          const o = b.officers.find((x) => x.post === p), by = this.best(p);
          return `${cap(W.POSTS[p].name)}: ${o ? `${o.p.name} (${skillWord(o.n)}${(o.hurt ?? 0) > this.now ? ', laid up' : ''}), ${moneyText(o.wage)} a day` : by ? `${by.who} stands in (${skillWord(by.n)})` : 'nobody'}. ${cap(W.POSTS[p].about)}.`;
        }),
        acts: own ? b.officers.map((o) => act(`drop:${o.p.id}`, `Let ${o.p.given} go (${moneyText(o.wage * 7)})`, !near ? 'They are not here.' : coin < o.wage * 7 ? 'You have not the coin.' : null, true)) : [],
      });
    }
    if (m && !(b && b.kind === 'realm') && (!this.s.soldiering.sworn() || this.s.crown.d)) {
      const left = this.left(m), each = this.manCost(m), most = W.mostFor(this.lead()) - (b ? this.heads(b) : 0), no = (n: number): string | null => (b && !near ? 'Your company is not here.' : most < n ? `You could not hold so many together. (Leadership: ${W.mostFor(this.lead())} at the most)` : left < n ? 'There are not so many to be had.' : this.money < each * n ? 'You have not the coin.' : null);
      out.push({
        title: `To be had in ${m.name}`, lines: [`${left} this week who would follow somebody for pay. ${moneyText(each)} each in the hand, and for arms and a coat, and some ${moneyText(Math.round(W.wageOf(W.GREEN) * 7))} a week after that, and food.`],
        acts: [...[5, 10, 20].map((n) => act(`men:${n}`, `Take on ${n} (${moneyText(each * n)})`, no(n))), ...this.offers(m).map((o) => act(`post:${o.p.id}`, `${o.p.name}, for ${W.POSTS[o.post].name} (${skillWord(o.n)}; ${moneyText(o.wage)} a day)`, !b ? 'For what company?' : !near ? 'Your company is not here.' : b.officers.some((x) => x.post === o.post) ? `You have ${an(W.POSTS[o.post].name)}.` : this.money < o.wage * 3 ? 'You have not the coin.' : null))],
      });
      if (b) {
        const f = W.FOOD_COPPER * this.s.markets.foodFactor(m) * W.cheaper(this.post('quartermaster'));
        out.push({ title: 'Food', lines: ['Bread, pease and bacon, by the wagon.'], acts: [7, 14, 30].map((d) => {
          const cost = Math.ceil(this.eats() * d * f);
          return act(`food:${d}`, `${d} days more (${moneyText(cost)})`, !near ? 'Your company is not here.' : this.s.campaigns.besieger(m.id) ? 'There is nothing to sell you, here.' : this.money < cost ? 'You have not the coin.' : null);
        }) });
      }
    }
    if (this.d.grudges.length) out.push({
      title: 'Those you did not pay', lines: this.d.grudges.map((g) => `${g.p.name}, for ${g.band}: ${moneyText(g.sum)}, and ${g.p.female ? 'she' : 'he'} has not forgotten it.`),
      acts: this.d.grudges.map((g, i) => act(`amends:${i}`, `Send ${g.p.given} what is owed, and something over (${moneyText(Math.round(g.sum * 1.2))})`, !m ? 'From a town: there is nobody here to carry it.' : this.money < g.sum * 1.2 ? 'You have not the coin.' : null)),
    });
    return out;
  }
  private wagonsOf(b: Band, act: (id: string, label: string, why?: string | null) => Act): Section {
    const w = b.wagons!, d = Math.ceil((w.due - this.now) / DAY), soon = d <= W.WAGONS.told, here = this.near();
    return {
      title: 'The wagons', lines: [`What the realm sends, in food and pay, is due ${d <= 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`}. ${this.risk() > 0.3 ? 'The road it comes by is not a good one.' : 'The road it comes by is quiet enough.'}${w.guard ? ` ${W.GUARD.men} of yours have gone to meet it.` : ''}`],
      acts: w.quest ? [] : [act('meet', 'Go and meet them yourself', !soon ? 'It is too soon to go.' : !here ? 'From the camp.' : null), act('guard', `Send ${W.GUARD.men} men to meet them`, w.guard ? 'They have gone.' : !soon ? 'It is too soon to go.' : b.men < W.GUARD.men + 5 ? 'You have not so many to spare.' : null)],
    };
  }

  act(id: string): string {
    const o = this.sections().flatMap((x) => x.acts).find((x) => x.id === id), b = this.b, m = this.town(), [what, n] = [id.split(':')[0], id.slice(id.indexOf(':') + 1)];
    if (!o) return '';
    if (o.why) return o.why;
    if (what === 'men') return this.hire(m!, Number(n));
    if (what === 'amends') {
      const g = this.d.grudges[Number(n)];
      this.inv?.pay(Math.round(g.sum * 1.2));
      this.d.grudges.splice(Number(n), 1);
      this.s.player?.changed();
      return `It goes by a carter, who has a wax seal to show for it. A week later he brings back a word from ${g.p.given}. It is one word.`;
    }
    if (!b) return '';
    switch (what) {
      case 'pay': return this.pay(b);
      case 'purse':
        this.inv?.pay(Math.round(this.perDay() * 7));
        b.purse = this.now;
        this.moves(W.HAPPENS.purse);
        this.s.player?.changed();
        return 'It is counted out on a drum, where they can all see it. Somebody at the back counts it again, aloud, and it is right.';
      case 'stays':
        b.stays = true;
        b.along = false;
        return 'They look at the ground, to see what they have been given, and begin to dig in it.';
      case 'along':
        delete b.stays;
        return 'They are glad to hear it. It was not good ground.';
      case 'forage': return this.forages(b);
      case 'off': {
        const sum = this.owed();
        this.inv?.pay(sum);
        for (const x of b.officers) this.s.people.opinions.add(x.p.id, x.p.name, 'paid me off fairly', 20, this.now, 300);
        this.gone();
        this.s.player?.changed();
        return `${sum ? `${cap(moneyText(sum))}, and that` : 'That'} is that. They go off down the road in ones and twos, the way they came, and some of them look back.`;
      }
      case 'turned': {
        this.wronged(b);
        this.gone();
        return 'You tell them. Nobody says anything. That is the worst of it, and you think about it for some time afterwards, on the road.';
      }
      case 'post': {
        const x = this.offers(m!).find((q) => q.p.id === n)!;
        this.settlesPay(b, () => void b.officers.push(x));
        this.took(m!).who.push(n);
        this.s.people.opinions.learn(n, x.p.name, ['name', 'trade'], this.now);
        return `${x.p.given} looks them over, walking slowly, and then says: "I have seen worse. Not many." (${cap(W.POSTS[x.post].name)}.)`;
      }
      case 'drop': {
        const x = b.officers.find((q) => q.p.id === n)!;
        this.inv?.pay(x.wage * 7);
        this.settlesPay(b, () => void (b.officers = b.officers.filter((q) => q !== x)));
        this.camps();
        this.s.player?.changed();
        return `${x.p.given} takes it, and shakes your hand, and the hands of some of the others, which takes rather longer.`;
      }
      case 'food': {
        const d = Number(n), cost = Math.ceil(this.eats() * d * W.FOOD_COPPER * this.s.markets.foodFactor(m!) * W.cheaper(this.post('quartermaster')));
        if (!this.inv?.pay(cost)) return 'You have not the coin.';
        b.food += this.eats() * d;
        this.s.player?.changed();
        return `A wagon of it, for ${moneyText(cost)}. They have food for ${Math.floor(this.days())} days.`;
      }
      case 'guard':
        b.wagons!.guard = true;
        return 'They go off in two files, and are out of sight before they have stopped complaining.';
      case 'meet': return this.meets(b);
    }
    return '';
  }

  private pay(b: Band): string {
    const owed = this.owed(), sum = Math.min(owed, this.money);
    if (!sum) return '';
    this.inv?.pay(sum);
    b.paidTo += (sum / this.perDay()) * DAY;
    if (sum >= owed && owed > this.perDay() * 2) this.moves(W.HAPPENS.paid);
    this.s.player?.changed();
    return sum < owed ? `You pay your company what you can. They are still owed ${moneyText(owed - sum)}.` : `You pay your company: ${moneyText(sum)}.`;
  }
  private forages(b: Band): string {
    const s = this.s, place = s.justice.settlement() ?? s.markets.nearestTown(...s.travel.party());
    b.food += this.heads() * W.FORAGE.days;
    this.moves(W.FORAGE.mood);
    if (place) s.law.deed({ id: place.id, name: place.name }, 'let soldiers loose on the country', W.FORAGE.regard, this.now);
    s.did('crime');
    s.game.time += 8 * 3600;
    return 'They come back with geese, and a pig, and some turnips, and a clock. Nobody asks about the clock. Somebody will be going hungry, in the farms about, but it is not them.';
  }

  // ---- As the days go ------------------------------------------------------------------------------------------------------

  moves(by: number): void {
    if (this.b) this.b.mood = Math.max(0, Math.min(100, this.b.mood + by));
  }
  /** Each step of the road: whether they fall in, and what it adds to the way (s). */
  step(minutes: number): number {
    const b = this.b;
    if (!b || b.stays || this.army()) return 0;
    if (!b.along) {
      if (this.away() > NEAR_KM) return 0;
      b.along = true;
      this.strike();
      this.s.game.say(`${cap(b.name)} breaks camp, and falls in behind you.`);
    }
    const [lon, lat] = this.s.travel.party();
    b.at = { lon, lat };
    return minutes * 60 * Math.max(0.05, 0.12 + this.heads() / 500 - Math.min(0.1, this.post('scout') / 600));
  }
  /** Each hour. */
  tick(): void {
    const b = this.b;
    if (b) {
      if (this.now - b.day > 200 * DAY) b.day = this.now - 200 * DAY;
      while (this.b === b && this.now - b.day >= DAY) {
        b.day += DAY;
        this.daily(b, b.day);
      }
      if (this.b === b && b.wagons) this.wagons(b, b.wagons);
    }
    this.comes();
  }
  private daily(b: Band, t: number): void {
    const s = this.s, near = this.near(), day = Math.floor(t / DAY), r = this.rnd(`day#${day}`), say = (x: string, bad = true) => s.game.say(x, undefined, bad ? 'hurt' : undefined);
    b.officers = b.officers.filter((o) => !s.people.dead.has(o.p.id));
    const up = b.hurt.filter((h) => h.till <= t);
    b.men += up.reduce((n, h) => n + h.n, 0);
    b.hurt = b.hurt.filter((h) => h.till > t);
    // Fed.
    const eat = this.eats(), half = b.food < eat * W.HALF_D, had = Math.min(b.food, half ? eat / 2 : eat);
    b.food -= had;
    if (had < eat * 0.4) b.hungry = (b.hungry ?? 0) + 1;
    else delete b.hungry;
    if (b.hungry === 1) say(`${cap(b.name)} has nothing left to eat.`);
    // Paid, every seventh day, if the wanderer is there to do it.
    const since = (t - b.paidTo) / DAY;
    if (b.kind === 'own' && near && !s.crown.d && since >= W.PAY_D && this.money > 0) s.game.say(this.pay(b));
    const unpaid = (this.now - b.paidTo) / DAY > (b.kind === 'own' ? W.PAY_D + 3 : W.WAGONS.every + 4);
    // Drilled.
    const drill = this.post('sergeant');
    if (drill > b.n) b.n = Math.min(drill, b.n + 0.05 + drill / 450);
    // In heart.
    let by: number = b.hungry ? W.DAY_MOOD.hungry - b.hungry : half ? W.DAY_MOOD.half : 0;
    if (unpaid) by += W.DAY_MOOD.unpaid * Math.min(3, since / 14);
    by += near ? W.DAY_MOOD.near + Math.max(-0.5, Math.min(1, (this.lead() - 25) / 40)) : this.post('captain') / 90 - 0.3;
    if (b.kind === 'own' && !this.army() && (t - b.worked) / DAY > W.IDLE_D) by += W.DAY_MOOD.idle;
    b.mood = Math.max(0, Math.min(100, b.mood + by + (52 - b.mood) * 0.03));
    if (b.mood < W.BREAKS) return this.breaks(b);
    if (b.mood < W.DESERTS) {
      const n = Math.max(1, Math.round(b.men * W.DESERT_SHARE * (0.5 + r())));
      this.settlesPay(b, () => void (b.men = Math.max(0, b.men - n)));
      if (near) say(`${n === 1 ? 'One of your company has' : `${n} of your company have`} gone in the night. They have left their coats, folded.`);
      if (b.men < 3) return this.breaks(b);
    } else if (near && b.mood < W.GRUMBLES && t - (b.told ?? -1e9) > 4 * DAY) {
      b.told = t;
      const who = b.officers[Math.floor(r() * b.officers.length)]?.p.given ?? 'One of them';
      say(b.hungry || half ? `${who}: "They are boiling their belts. I thought you would like to know that, as you have a belt."` : unpaid ? `${who}: "They have asked me when they are to be paid. I said soon. That was the last time, as well."` : `${who}: "They are only soldiers. They want to fight somebody, and if there is nobody else there is always each other."`);
    }
  }
  /** They have had enough of it. */
  private breaks(b: Band): void {
    const near = this.near();
    this.s.game.say(b.kind === 'realm' ? 'Your company is no more. Those who have not gone home have gone to other captains, and it is known why.' : `${cap(b.name)} is no more. They have shared out what there was among themselves${near ? ', in front of you' : ''}, and gone.`, undefined, 'hurt');
    if (b.kind === 'own') this.wronged(b);
    else this.s.soldiering.credit(0, -15);
    this.gone();
  }
  /** Soldiers who were not paid: those who were somebody among them do not let it go. */
  private wronged(b: Band): void {
    const s = this.s, owed = this.owed(b), r = this.rnd(`wronged#${Math.floor(this.now)}`);
    s.factions.book.deed({ id: 'trade:soldiers', kind: 'trade', name: 'soldiers' }, 'did not pay their own', owed > W.GRUDGE.least ? -25 : -8, this.now);
    if (owed < W.GRUDGE.least) return;
    const who = b.officers.length ? b.officers.slice(0, 2) : [this.makes(`wronged#${Math.floor(this.now)}`, 'sergeant', 40, 0)];
    for (const o of who) {
      s.people.opinions.add(o.p.id, o.p.name, 'never paid me, or any of us', -70, this.now, 1000);
      const [lo, hi] = W.GRUDGE.first;
      this.d.grudges.push({ p: o.p, sum: Math.round(owed / who.length), n: W.GRUDGE.men[0] + Math.floor(r() * (W.GRUDGE.men[1] - W.GRUDGE.men[0] + 1)), next: this.now + (lo + r() * (hi - lo)) * DAY, band: b.name });
    }
  }

  // ---- The realm's wagons -----------------------------------------------------------------------------------------------------

  private risk(): number {
    const b = this.b, a = this.army(), m = a && this.s.markets.at(a.at);
    if (!b || !a) return 0;
    const at = a.siege ? W.WAGONS.risk.siege : m && m.realm !== a.realm ? W.WAGONS.risk.abroad : W.WAGONS.risk.home;
    return Math.max(0.03, at - (b.wagons?.guard ? W.GUARD.less : 0) - W.scouted(this.post('scout')));
  }
  private wagons(b: Band, w: NonNullable<Band['wagons']>): void {
    const s = this.s, d = (w.due - this.now) / DAY;
    if (d <= W.WAGONS.told && !w.told) {
      w.told = true;
      s.game.say(`The wagons for your company are on the road, ${Math.ceil(d)} days off. ${this.risk() > 0.3 ? 'There have been riders seen along it, and they are not the realm\'s.' : 'Nobody expects any trouble with them.'} (Shift+J.)`);
    }
    if (d > 0 || (w.quest && s.quests.active().some((q) => q.id === w.quest))) return;
    this.arrive(b, this.rnd(`wagons#${Math.floor(w.due / DAY)}`)() >= this.risk());
  }
  private arrive(b: Band, ok: boolean): void {
    const a = this.army();
    b.wagons = { due: this.now + W.WAGONS.every * DAY };
    if (a) a.food = Math.max(1, Math.min(60, a.food + (ok ? W.WAGONS.army : W.WAGONS.armyLost) * (this.s.command.leads() ? 1.5 : 0.4)));
    if (!ok) {
      this.moves(-4);
      return void this.s.game.say('The wagons have been taken. Somebody found the oxen. There was nothing else to find, and no pay will come until the next.', undefined, 'hurt');
    }
    b.food += this.heads() * W.WAGONS.days;
    b.paidTo = this.now;
    this.moves(W.HAPPENS.paid);
    this.s.game.say('The wagons are in. There is bread, and there is pay, and for the rest of the day nobody complains of anything, which is uncanny.');
  }
  private meets(b: Band): string {
    const s = this.s, at = this.where(), a = this.army(), o = b.officers[0];
    const giver: RoleRef = { kind: 'person', id: o?.p.id ?? 'band:none', name: o?.p.trade ?? 'quartermaster', given: o?.p.given ?? 'the quartermaster', means: 'middling', siteId: null, siteName: 'your company', lon: at.lon, lat: at.lat };
    const q = s.quests.make(TEMPLATE_BY_ID.get('ar_convoy')!, giver, s.quests.countryOf(s.quests.hereKey().key), hashString(`convoy#${Math.floor(b.wagons!.due)}`), at, { words: { army: a?.id ?? '', foe: s.campaigns.name(s.realms.enemies(a?.realm ?? -1)[0] ?? -1) } });
    if (!q) return 'Nobody can say by which road they are coming.';
    s.game.say(s.quests.take(q));
    b.wagons!.quest = q.id;
    return q.text;
  }
  /** The wagons met, and brought in; or not (game/quests.ts). */
  done(q: Quest): void {
    if (this.b?.wagons?.quest !== q.id) return;
    this.arrive(this.b, true);
    this.s.soldiering.credit(10, 3);
  }
  failed(q: Quest): void {
    if (this.b?.wagons?.quest === q.id) this.arrive(this.b, false);
  }

  // ---- In a battle (game/war/battles.ts) -----------------------------------------------------------------------------------------

  /** Whether they are there to be in it. */
  there(army: string | undefined): boolean {
    const b = this.b;
    return !!b && b.men >= 3 && (this.army() ? this.army()!.id === army : this.near());
  }
  /** Those of them who stand beside the wanderer. */
  beside(): PlacedPerson[] {
    return (['captain', 'sergeant'] as const).flatMap((p) => this.officer(p)?.p ?? []);
  }
  /** What they add to a side so many strong, standing in a place, led so well. */
  lean(place: W.Place, grade: Grade, men: number): number {
    const b = this.b!;
    return Math.min(0.5, (b.men * W.worth(b.n, b.mood, this.post('smith')) * place.weight * (1 + 0.5 * WENT[grade])) / Math.max(60, men));
  }
  /** After it: the dead, the hurt, and what they make of it. In words. */
  aftermath(place: W.Place, grade: Grade, won: boolean): string {
    const b = this.b!, r = this.rnd(`after#${Math.floor(this.now)}`), fell = Math.min(b.men, Math.round(b.men * place.loss * (1 - 0.35 * WENT[grade]) * (won ? 1 : 1.5) * (0.75 + r() * 0.5) * (1 - 0.15 * Math.min(1, this.post('smith') / 60)))), hurt = Math.round(fell * W.onlyHurt(this.post('surgeon')));
    const lost = b.officers.filter((o) => this.s.people.dead.has(o.p.id) || r() < place.loss * W.OFFICER_LOSS * 0.4), laid = b.officers.find((o) => !lost.includes(o) && r() < place.loss * W.OFFICER_LOSS);
    this.settlesPay(b, () => {
      b.men -= fell;
      b.officers = b.officers.filter((o) => !lost.includes(o));
    });
    if (hurt) b.hurt.push({ n: hurt, till: this.now + W.HURT_D * (1.4 - Math.min(1, this.post('surgeon') / 60) * 0.6) * DAY });
    if (laid) laid.hurt = this.now + W.HURT_D * DAY;
    for (const o of lost) this.s.people.dead.add(o.p.id);
    b.n = Math.min(65, b.n + 1.5);
    b.worked = this.now;
    b.fame = Math.max(0, Math.min(100, b.fame + (won ? W.FAME.won : W.FAME.lost)));
    this.moves((won ? W.HAPPENS.won : W.HAPPENS.lost) - Math.round((fell / Math.max(1, b.men + fell)) * 20));
    let coin = '';
    if (won && b.kind === 'own') {
      const n = b.men * W.PLUNDER;
      this.inv?.earn(n);
      coin = ` Your part of what lay on the field comes to ${moneyText(n)}.`;
    }
    return `Of your company ${fell ? `${fell - hurt ? `${fell - hurt} are dead` : 'nobody is dead'}, and ${hurt} hurt` : 'nobody is so much as scratched'}.${lost.length ? ` ${listAnd(lost.map((o) => o.p.name))} ${lost.length > 1 ? 'are' : 'is'} among the dead.` : ''}${laid ? ` ${laid.p.given} is carried back on a door.` : ''}${coin}`;
  }
  /** How well those who lead them do it: the wanderer, or the captain. */
  led(place: W.Place, by: 'you' | 'captain'): Grade {
    const o = this.officer('captain'), r = this.rnd(`led#${Math.floor(this.now)}`)() * 100;
    if (by === 'you' || !o) return this.s.player ? check(this.s.player, 'leadership', { difficulty: place.dc, now: this.now }).grade : 'fail';
    const c = Math.max(5, Math.min(95, 50 + 1.5 * (o.n + 8 - place.dc)));
    return r < c * 0.2 ? 'fine' : r < c ? 'success' : r < c + 10 ? 'near' : r > 97 ? 'fumble' : 'fail';
  }
  /** Hired out, and the term of it over, or broken off (game/war/soldiering.ts). */
  served(well: boolean): void {
    const b = this.b;
    if (!b) return;
    b.at = { ...this.where() };
    b.worked = this.now;
    b.fame = Math.max(0, Math.min(100, b.fame + (well ? W.FAME.served : W.FAME.walked)));
  }

  // ---- On the map ------------------------------------------------------------------------------------------------------------------

  /** Each turn on the land: their camp, if it is near. */
  turn(): void {
    const s = this.s, b = this.b, g = s.game;
    if (s.state.mode !== 'local' || s.state.dead) return;
    if (b) b.along = false;
    if (!b || g.z !== null || s.battles.fighting) return;
    const at = this.where(), key = `${at.lon.toFixed(4)},${at.lat.toFixed(4)}`;
    if (this.d.camp && this.d.camp.key !== key) this.strike();
    if (this.away() > 0.25) return;
    const c = (this.d.camp ??= { key, spot: { ...at, name: 'the camp of your company', set: 'company' } }), k = (this.folk ??= { spot: c.spot }), first = !c.spot.laid, tile = lay({ s }, k);
    if (!tile) return;
    if (first) g.say(`Your company makes its camp ${cheb(tile, g.px, g.py) < 12 ? 'about you' : 'a little way off'}.`);
    k.folk ??= [
      ...b.officers.map((o, i): PlacedPerson => ({ ...o.p, plan: [{ from: 0, to: 24, act: 'work', place: 'out', at: { x: tile.x + 2 + i, y: tile.y + 1 + (i % 2), z: null } }], home: { x: tile.x + 2 + i, y: tile.y + 1, z: null }, at: { x: tile.x + 2 + i, y: tile.y + 1 + (i % 2), z: null } })),
      ...Array.from({ length: Math.min(8, b.men) }, (_, i) => ({ ...someone({ s }, `band:${Math.floor(b.since)}`, 'man', i, 'spearman', { x: tile.x - 5 + (i % 4) * 3, y: tile.y + (i < 4 ? 4 : -3), z: null }), homeId: 'band:own', household: 'the company', skill: Math.round(b.n + 10) })),
    ];
    stand({ s }, k, tile);
  }
  /** Those in the camp changed: set out again. */
  private camps(): void {
    this.folk = this.d.camp ? { spot: this.d.camp.spot } : null;
  }
  /** Their camp taken up. */
  private strike(): void {
    const at = this.d.camp?.spot.laid, g = this.s.game;
    for (const p of this.folk?.folk ?? []) {
      const r = this.s.people.person(p.id);
      if (r) r.gone = true;
    }
    this.folk = null;
    delete this.d.camp;
    if (!at || !g.map.loaded(at.x, at.y)) return;
    const ids = SETS.map((x) => objectId(x));
    for (let y = at.y - 7; y <= at.y + 7; y++) for (let x = at.x - 8; x <= at.x + 8; x++) if (ids.includes(g.map.objectAt(x, y, null))) g.map.setObjectAt(x, y, null, 0);
  }
  people(): PlacedPerson[] {
    return this.s.state.mode === 'local' ? [...(this.d.camp?.spot.laid ? this.folk?.folk ?? [] : []), ...this.after] : [];
  }
  /** Whether someone is of it, to be talked to about it (game/town/conversation.ts). */
  has(id: string): boolean {
    return !!this.folk?.folk?.some((p) => p.id === id);
  }
  destinations(): { id: string; name: string; note: string; lon: number; lat: number }[] {
    const b = this.b;
    return b && !b.along && !this.army() ? [{ id: 'warband', name: cap(b.name), note: `${b.men} men, camped, with food for ${Math.floor(this.days())} days`, ...b.at }] : [];
  }

  // ---- Those who were not paid --------------------------------------------------------------------------------------------------------

  /** One of them, and some others, come for it: out of doors, and not in a town. */
  private comes(): void {
    const s = this.s, g = s.game, due = this.d.grudges.find((x) => this.now >= x.next);
    if (!due || !couldCome(s) || this.near()) return;
    due.next = this.now + W.GRUDGE.again * DAY;
    if (s.people.dead.has(due.p.id)) return void (this.d.grudges = this.d.grudges.filter((x) => x !== due));
    const home = `grudge:${due.p.id}`, here = { x: g.px, y: g.py, z: null };
    this.after = comeUpon(s, Array.from({ length: due.n + 1 }, (_, i): PlacedPerson => ({ ...(i ? someone({ s }, `${home}:${Math.floor(this.now)}`, 'man', i, 'spearman', here) : due.p), template: 'bandit', homeId: home, skill: i ? 32 : 44 })), 'rob');
    if (this.after.length) g.say(`"${this.called()}!" It is ${due.p.name}, that was of ${due.band}, and ${due.n === 1 ? 'another' : `${due.n} others`}. "You will remember us. It was ${moneyText(due.sum)}." (Yield, and they will take what they can find.)`, undefined, 'hurt');
  }
  /** One of them has had the wanderer's purse: it is enough (game/law/justice.ts, `robbed`). */
  robbed(home: string): void {
    const g = this.d.grudges.find((x) => home === `grudge:${x.p.id}`);
    if (!g) return;
    this.d.grudges = this.d.grudges.filter((x) => x !== g);
    this.s.game.say(`${g.p.given} counts it, and looks at you, and says that it will do. It is the last you hear of it.`);
  }

  // ---- For trying it out --------------------------------------------------------------------------------------------------------------------

  trial(n: number): string {
    const b = (this.d.b ??= this.fresh('own', `${this.called()}'s Company`, 30));
    b.men = n;
    b.food = n * 20;
    b.paidTo = this.now;
    for (const post of W.POST_ORDER) if (!b.officers.some((o) => o.post === post)) b.officers.push(this.makes(`trial#${Math.floor(this.now)}`, post, 45, 0));
    return `${b.men} men, and somebody for every post. (Shift+J.)`;
  }

  export(): WarbandData | undefined {
    return this.d.b || this.d.grudges.length || Object.keys(this.d.taken).length ? (JSON.parse(JSON.stringify(this.d)) as WarbandData) : undefined;
  }
  import(d: WarbandData | undefined): void {
    this.d = d ? { b: d.b ?? null, grudges: d.grudges ?? [], taken: d.taken ?? {}, ...(d.camp ? { camp: d.camp } : {}) } : { b: null, grudges: [], taken: {} };
    this.folk = null;
    this.after = [];
  }
}
