/**
 * The wanderer in a warlord's place, and after it a crown (docs/design/great-foes.md, Taking its place; rules/reign.ts, its numbers).
 *
 * - **Come by** in three ways: he dies in his hold, by the wanderer, with his own men looking on; or he falls to somebody else, and they turn to
 *   the one of them they think most of; or the wanderer puts a company of their own on a town's roads.
 * - **What he did, when the wanderer chooses:** tolls, the villages, the town. It is kept as he was, among the great foes (`Menace.mine`,
 *   game/story/menaces.ts), without his clock: so the prices, the burnt villages, the people on the roads and the talk are the same as his.
 *   The men are the wanderer's company (game/war/warband.ts).
 * - **Wanted dead.** The more is done, the more the leaders of the country want it stopped: hunters for the price, then those who do not mean to
 *   bring anybody back, then soldiers. And those nearest to one may come to think they could do it as well.
 * - **A town taken** may be emptied and left; held; or made a realm, with the wanderer at the head of it (game/story/crown.ts).
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { check } from '../../actors/checks';
import { Identity, moneyText } from '../../actors/components';
import { Inventory } from '../../actors/items/inventory';
import * as R from '../../rules/reign';
import { feeling, valuesOf, type Seen } from '../../rules/values';
import { worth } from '../../rules/warband';
import { cap, DAY, kmBetween, listAnd } from '../../util';
import type { MarketNode, PlacedPerson } from '../../worker/protocol';
import { someone } from '../quests/deeds';
import type { PlaySession } from '../session';
import { comeUpon, couldCome } from '../war/comers';
import type { Act, Section } from '../war/warband';
import type { Menace } from './menaces';

export interface Near {
  id: string;
  name: string;
  /** How true they are; and whether it has been noticed that they are not. */
  v: number;
  seen?: boolean;
}
export interface ReignData {
  /** The one whose place it is: the wanderer's own, among the great foes. */
  m: string | null;
  dread: number;
  chest: number;
  day: number;
  /** When somebody next comes; and when the next village may be seen to. */
  comes: number;
  rest: number;
  near: Near[];
  paying: string[];
  /** The man at the gate, bought. */
  gate?: boolean;
  /** His men, looking at the wanderer: whose they were, how he fell, and till when. */
  offer?: { m: string; how: 'slain' | 'fell'; till: number };
}
const NONE = (): ReignData => ({ m: null, dread: 0, chest: 0, day: -1, comes: 1e15, rest: 0, near: [], paying: [] });
const BEGINS_KM = 40;

export class Reign {
  d: ReignData = NONE();
  private after: PlacedPerson[] = [];

  constructor(private readonly s: PlaySession) {}

  private get now(): number {
    return this.s.game.time;
  }
  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }
  private rnd(key: string): () => number {
    return mulberry32(hashString(`${this.s.o.settings.seed}#reign#${key}`));
  }
  private me(): string {
    return this.s.player?.get(Identity)?.name ?? 'the Wanderer';
  }

  /** The wanderer's own place among the great foes. */
  mine(): Menace | undefined {
    const m = this.d.m ? this.s.menaces.by(this.d.m) : undefined;
    return m && !m.over ? m : undefined;
  }
  private town(m = this.mine()): MarketNode | undefined {
    return m && this.s.markets.at(m.town.id);
  }
  /** Whether the town itself is the wanderer's, as a warlord's. */
  holds(): boolean {
    const m = this.mine();
    return !!m && this.s.menaces.won(m);
  }
  private busy(): string | null {
    return this.s.soldiering.sworn() ? 'You are sworn to an army.' : this.s.warband.b?.kind === 'realm' ? 'You have a realm\'s company.' : null;
  }
  /** More wanted, or less. */
  dreads(by: number): void {
    this.d.dread = Math.max(0, Math.min(100, this.d.dread + by));
  }

  // ---- Come by ----------------------------------------------------------------------------------------------------

  /** He is dead, or on his knees, in his own hold, and some of his are left to see it: whether they wait to hear what the wanderer says (game/story/menaces.ts). */
  slain(m: Menace, left: number): boolean {
    if (left < 2 || this.busy() || this.mine()) return false;
    this.offers(m, 'slain');
    this.s.game.say(`Nobody moves. ${left === 2 ? 'The two who are left' : `The ${left} who are left`} look at ${m.who.by}, and then, one after another, at you. (You have a moment to say something: Shift+J.)`);
    return true;
  }
  /** He has fallen to somebody else, and the wanderer stood high with him. */
  fell(m: Menace, rank: number): void {
    if (rank < 2 || this.busy() || this.mine()) return;
    this.offers(m, 'fell');
    this.s.game.say(`They come to find you: eleven of them, with their hats in their hands. ${cap(m.who.by)} is dead, and somebody has to say what happens now, and they have talked about it, and it is you. (Shift+J.)`);
  }
  private offers(m: Menace, how: 'slain' | 'fell'): void {
    this.d.offer = { m: m.id, how, till: this.now + (how === 'slain' ? 2 * 3600 : 3 * DAY) };
    this.s.host.warband?.();
  }
  /** What may be said to them. */
  private asks(o: NonNullable<ReignData['offer']>): Section {
    const m = this.s.menaces.by(o.m)!;
    return {
      title: 'They are looking at you', lines: [o.how === 'slain' ? `${cap(m.who.by)} is at your feet. It is quite quiet. In a moment somebody will do something, and it would be as well if that were you.` : `${cap(m.who.by)}'s men have nobody, and have come to you.`],
      acts: [{ id: 'reign:claim', label: o.how === 'slain' ? 'Sit down in his chair (Leadership, or Intimidation)' : 'Tell them that you will have them', why: null }, { id: 'reign:scatter', label: 'Tell them to go home', why: null }],
    };
  }
  private claims(): string {
    const o = this.d.offer!, m = this.s.menaces.by(o.m)!, s = this.s, a = s.player!;
    delete this.d.offer;
    if (o.how === 'slain') {
      const dc = m.serve?.top ? R.CLAIM.known : R.CLAIM.stranger, ok = check(a, 'leadership', { difficulty: dc, now: this.now }).ok || check(a, 'intimidation', { difficulty: dc, now: this.now }).ok;
      if (!ok) {
        s.menaces.end(m, 'you');
        return 'You sit down in it. Somebody laughs; not loudly. Then they pick up what is theirs, and some of what is not, and go, and you are sitting in a dead man\'s chair in an empty tent.';
      }
    }
    const step = Math.max(1, Math.min(3, m.step)), his = m.camps.filter((c) => c.id !== 'seat' && (c.broken === undefined)), seat = m.camps.find((c) => c.id === 'seat')!;
    if (!m.over) s.menaces.end(m, 'taken');
    else m.over.how = 'taken';
    s.warband.joins(R.stays(m.strength), his.map((c) => c.who), { lon: seat.lon, lat: seat.lat }, m.who.ci);
    this.rises(m.town.id, step, m.burnt);
    for (const c of his) this.d.near.push({ id: c.who.id, name: c.who.name, v: R.TRUE.his });
    return `You sit down in it. It is not comfortable. Nobody laughs. Then ${his[0]?.who.given ?? 'an old man with one ear'} says: "What do we do tomorrow?", and that is that. They are yours. (${s.warband.b!.men} of them. They will want to be paid.)`;
  }
  private scatters(): string {
    const o = this.d.offer!, m = this.s.menaces.by(o.m);
    delete this.d.offer;
    if (o.how === 'slain' && m && !m.over) this.s.menaces.end(m, 'you');
    return 'They look at each other, and then at the gate, and then there is a good deal of running. One of them comes back for his hat.';
  }
  /** A town whose roads a company of one's own might be put upon. */
  private might(): MarketNode | undefined {
    const [lon, lat] = this.s.travel.party();
    return [...(this.s.markets.nodes ?? [])].filter((m) => !m.mine && (m.tier === 'town' || m.tier === 'city')).map((m) => ({ m, km: kmBetween(lon, lat, m.lon, m.lat) })).filter((x) => x.km < BEGINS_KM && !this.s.menaces.active().some((y) => y.town.id === x.m.id)).sort((a, b) => a.km - b.km)[0]?.m;
  }
  private rises(town: string, step: number, burnt: Menace['burnt'] = []): void {
    const s = this.s, a = s.player?.get(Identity), m = s.menaces.takes(town, { name: this.me(), by: R.NAMES[hashString(`${s.o.settings.seed}#${this.me()}`) % R.NAMES.length], female: !!a?.d.female, ci: a?.d.culture ?? 0 }, step, burnt);
    if (!m) return;
    this.d = { ...NONE(), m: m.id, dread: Math.max(this.d.dread, R.DREAD.toll + 6 * (step - 1)), chest: this.d.chest, day: Math.floor(this.now / DAY), comes: this.now + 6 * DAY };
    for (const o of s.warband.b?.officers ?? []) if (/captain|sergeant/.test(o.post) && !o.p.id.startsWith('bb:')) this.d.near.push({ id: o.p.id, name: o.p.name, v: R.TRUE.own });
    s.law.crime({ id: m.town.id, name: m.town.name }, 'outlawry', `the people about ${m.town.name}`, 3, this.now, 300);
    s.reputation.deed('villainy', 12, 5, s.reputation.scopeOf(m.town.id), undefined, `has men on the roads about ${m.town.name}`);
    this.sits('extortion');
  }
  /** Something ordered: everybody who is by has a view of it (rules/values.ts), and so have those nearest. */
  private sits(what: Seen, k = 1): void {
    this.s.did(what, k);
    for (const n of this.d.near) n.v = Math.max(0, Math.min(100, n.v + Math.max(-12, Math.min(6, this.makes(n, what, k) * 0.6))));
  }
  private makes(n: Near, what: Seen, k = 1): number {
    const p = (this.s.warband.b?.officers ?? []).find((o) => o.p.id === n.id)?.p;
    return p ? feeling(valuesOf(p), what, k).v : 0;
  }
  /** What is said, when one is about to. */
  private warns(what: Seen, k = 1): string[] {
    return [...this.s.company.mind.objects(what, k), ...this.d.near.filter((n) => this.makes(n, what, k) <= -9).map((n) => `${n.name} says: "They have children there." Then, after a while: "As you like."`)];
  }

  // ---- The window (screens/warband.ts) ----------------------------------------------------------------------------------

  sections(): Section[] {
    const s = this.s, d = this.d, m = this.mine(), b = s.warband.own(), act = (id: string, label: string, why: string | null = null, sure = false, deed?: Seen, k = 1): Act => {
      const says = deed ? this.warns(deed, k) : [];
      return { id: `reign:${id}`, label, why, ...(sure || says.length ? { sure: true } : {}), ...(says.length ? { says } : {}) };
    };
    if (d.offer && this.now < d.offer.till) return [this.asks(d.offer)];
    if (!m) {
      const t = b && !this.busy() ? this.might() : undefined;
      return t && b ? [{ title: 'Another way to live', lines: [`There are ${b.men} of them, and the roads about ${t.name} have a great deal of money going along them. Nobody who has begun on this has ever been let stop.`], acts: [act('begin', `Put them on the roads about ${t.name}, and take toll`, b.men < R.LEAST ? `It wants ${R.LEAST} at the least.` : !s.warband.near() ? 'They are not here.' : null, true, 'extortion')] }] : [];
    }
    const t = this.town(m)!, near = s.warband.near() ? null : 'Your men are not here.', rest = this.now < d.rest ? 'They have only just come back. Tomorrow.' : null, left = s.menaces.villages(m).filter((v) => !d.paying.includes(v.id)).slice(0, 4), coin = this.inv?.money() ?? 0, out: Section[] = [], own = this.holds();
    const men = b?.men ?? 0, guard = R.watchOf(t.pop, t.tier, m.burnt.length + d.paying.length);
    out.push({
      title: `${cap(m.who.by)}, as they call you`, lines: [
        own ? `${t.name} is yours, and so are its roads. They bring in some ${moneyText(this.income())} a day.` : `Your men are on the roads about ${t.name}, and bring in some ${moneyText(this.income())} a day.${m.burnt.length ? ` Burnt: ${listAnd(m.burnt.map((x) => x.name))}.` : ''}${d.paying.length ? ` ${d.paying.length === 1 ? 'One village pays' : `${d.paying.length} villages pay`} to be let alone.` : ''}`,
        `In the chest there is ${d.chest >= 1 ? moneyText(Math.floor(d.chest)) : 'nothing'}. Your men are paid and fed out of it, before you are.`, R.dreadWord(d.dread),
      ],
      acts: [act('draw', `Take what is in the chest (${moneyText(Math.floor(d.chest))})`, d.chest < 1 ? 'There is nothing in it.' : near), act('quit', 'Be done with it, and let the roads go', near, true)],
    });
    if (!own) {
      if (left.length) out.push({ title: 'The villages', lines: [`Nobody has been to ${listAnd(left.map((v) => v.name))}, yet.`], acts: left.flatMap((v) => [act(`tithe:${v.id}`, `${v.name}: take what they have`, near ?? rest, false, 'extortion'), act(`shelter:${v.id}`, `${v.name}: let it pay, and be left alone`, near ?? rest, false, 'extortion', 0.4), act(`burn:${v.id}`, `${v.name}: burn it`, near ?? rest, true, 'burning')]) });
      out.push({
        title: t.name, lines: [`There are some ${Math.round(guard / 5) * 5} who would stand on its walls, and ${men} of yours. ${d.gate ? 'There is a man at the north gate who has had your money. ' : ''}To go at it now would be ${this.odds(men, guard, !!d.gate)}.`],
        acts: [act('gate', `Find a man at the gate who can be bought (${moneyText(R.GATE.coin)}; Deception)`, d.gate ? 'You have one.' : coin < R.GATE.coin ? 'You have not the coin.' : near), act('march', `March on ${t.name}`, near ?? (s.battles.b ? 'Not now.' : null), true)],
      });
    } else out.push({
      title: `${t.name} is yours`, lines: [`The council has handed you the keys, on a cushion. They are all still holding the cushion. ${cap(s.campaigns.name(t.realm))} will send for its town, and will not send a letter.`],
      acts: [act('loot', `Empty it, and be gone (some ${moneyText(R.lootOf(t.pop))})`, near, true, 'burning'), act('crown', 'Call it a realm, and yourself the head of it', near ?? (men < R.LEAST ? 'With so few it would be a joke, and a short one.' : null), true)],
    });
    if (d.near.length) out.push({
      title: 'Those nearest to you', lines: d.near.map((n) => `${n.name} ${R.trueWord(n.v)}.`),
      acts: d.near.flatMap((n) => [act(`gift:${n.id}`, `Something for ${n.name.split(' ')[0]} (${moneyText(R.GIFT)})`, near ?? (coin < R.GIFT ? 'You have not the coin.' : null)), act(`rid:${n.id}`, `Be rid of ${n.name.split(' ')[0]}`, near, true, 'betrayal')]),
    });
    return out;
  }
  private income(): number {
    const t = this.town(), b = this.s.warband.own();
    return !t || !b ? 0 : R.tollOf(t.pop, b.men, this.d.paying.length) + (this.holds() ? R.taxOf(t.pop) : 0);
  }
  private strength(men: number): number {
    const b = this.s.warband.own();
    return b ? men * worth(b.n, b.mood, this.s.warband.best('smith')?.n ?? 0) : men;
  }
  private odds(men: number, guard: number, gate: boolean): string {
    const x = this.strength(men) / (guard * (gate ? 1 : R.WALLED));
    return x > 1.4 ? 'easy' : x > 1.05 ? 'likely to come off' : x > 0.8 ? 'an even throw' : x > 0.6 ? 'a poor chance' : 'the end of them';
  }

  act(id: string): string {
    const o = this.sections().flatMap((x) => x.acts).find((x) => x.id === id), [, what, ...rest] = id.split(':'), n = rest.join(':'), s = this.s, d = this.d;
    if (!o) return '';
    if (o.why) return o.why;
    if (what === 'claim') return this.claims();
    if (what === 'scatter') return this.scatters();
    if (what === 'begin') {
      const t = this.might()!;
      this.rises(t.id, 1);
      return `They look at one another. Then they go down to the road, and the first cart along it stops, because there is a tree across the road, and after that it is quite easy. They call you ${this.mine()?.who.by ?? 'something'}. You do not know who began it.`;
    }
    const m = this.mine()!, t = this.town(m)!;
    switch (what) {
      case 'draw': {
        const sum = Math.floor(d.chest);
        d.chest -= sum;
        this.inv?.earn(sum);
        s.player?.changed();
        return `${cap(moneyText(sum))}. Some of it is still warm.`;
      }
      case 'quit':
        this.over('You take down the tree from across the road. By evening there are carts again. Nobody thanks you; they will be looking for you for a good while yet.');
        return 'So that was that.';
      case 'tithe': case 'burn': case 'shelter': return this.visits(m, what, n);
      case 'gate': {
        this.inv?.pay(R.GATE.coin);
        s.player?.changed();
        const ok = !!s.player && check(s.player, 'deception', { difficulty: R.GATE.dc, now: this.now }).ok;
        if (ok) d.gate = true;
        else this.dreads(4);
        return ok ? 'He has a wife, and a debt, and the keys of the north gate. He does not want to talk about it. He only wants to know which night.' : 'He takes the money, and goes straight up the hill with it to the sheriff. You are told that he is to have a medal.';
      }
      case 'march': return this.marches(m, t);
      case 'loot': return this.loots(t);
      case 'crown': return this.crowns(m, t);
      case 'gift': {
        const x = d.near.find((y) => y.id === n)!;
        this.inv?.pay(R.GIFT);
        s.player?.changed();
        x.v = Math.min(100, x.v + R.TRUE.gift);
        delete x.seen;
        return `${x.name.split(' ')[0]} looks at it, and at you, and puts it away, and sits down at your fire for the first time in some days.`;
      }
      case 'rid': return this.rids(d.near.find((y) => y.id === n)!);
    }
    return '';
  }
  private rids(x: Near): string {
    const s = this.s, d = this.d, known = x.v < R.TRUE.thinks;
    d.near = d.near.filter((y) => y !== x);
    s.warband.without(x.id);
    s.people.dead.add(x.id);
    s.warband.moves(known ? 2 : -12);
    for (const y of d.near) y.v -= known ? 2 : 12;
    s.reputation.deed('villainy', 5, 2);
    this.sits('betrayal', known ? 0.6 : 1);
    return `${x.name.split(' ')[0]} goes for a walk with two of the others, and the two come back. ${known ? 'Nobody is surprised.' : 'That night nobody sits with his back to you.'}`;
  }
  private visits(m: Menace, how: 'tithe' | 'burn' | 'shelter', id: string): string {
    const s = this.s, d = this.d, v = s.menaces.villages(m).find((x) => x.id === id), b = s.warband.own()!;
    if (!v) return '';
    const r = this.rnd(`visit#${id}#${Math.floor(this.now / DAY)}`), [lo, more, days] = R.VILLAGE[how], got = Math.round(lo + r() * more);
    d.rest = this.now + R.REST_D * DAY;
    this.dreads(R.DREAD[how]);
    d.chest += got;
    b.food += days * s.warband.heads();
    b.worked = this.now;
    m.step = Math.max(m.step, d.paying.length + m.burnt.length >= 2 ? 3 : how === 'shelter' ? 1 : 2);
    s.law.deed({ id: v.id, name: v.name }, how === 'burn' ? 'had it burnt' : how === 'tithe' ? 'took what they had' : 'takes money not to', { burn: -90, tithe: -30, shelter: -8 }[how], this.now);
    s.markets.stir();
    if (how === 'burn') {
      m.burnt.push({ ...v, t: this.now });
      s.reputation.deed('villainy', 10, 5, s.reputation.scopeOf(v.id), undefined, `burnt ${v.name}`);
      this.sits('burning');
      return `You can see it from the camp. It takes most of the night. They come back with ${moneyText(got)}, and food, and somebody's dog, which will not stop looking back the way it came.`;
    }
    d.paying.push(v.id);
    if (how === 'shelter') this.sits('extortion', 0.4);
    if (how === 'shelter') return `The reeve of ${v.name} walks out to meet them, with a loaf. It is settled in an hour. They will pay, every week, and nobody will come; not even you.`;
    s.reputation.deed('villainy', 4, 3, s.reputation.scopeOf(v.id));
    this.sits('extortion');
    return `They come back with a cart, and ${moneyText(got)} in a stocking. They say that nobody was hurt, or nobody much. ${v.name} will pay again, when it has something.`;
  }

  // ---- The town ----------------------------------------------------------------------------------------------------------------

  private marches(m: Menace, t: MarketNode): string {
    const men = this.s.warband.b!.men;
    m.step = Math.max(m.step, 4);
    this.s.battles.own({ side: 'storm', men: [men, R.watchOf(t.pop, t.tier, m.burnt.length + this.d.paying.length)], names: ['your band', t.name], town: { id: t.id, name: t.name }, cause: 'march', log: `${t.name}, before it is light. There are ${men} of you, and a wall, and on the wall somebody with a lantern, going along it slowly, and then not slowly.${this.d.gate ? ' The north gate moves, a hand\'s breadth, and stops, and waits for you.' : ''}` });
    return 'You tell them. Somebody begins to sharpen something, and then they all do.';
  }
  /** How a fight of the wanderer's own came out (game/war/battles.ts): the town tried, or the soldiers sent for them. Whether it was won. */
  settles(cause: 'march' | 'column', men: [number, number], lean: number): boolean {
    const r = this.rnd(`settles#${Math.floor(this.now)}`), m = this.mine(), d = this.d, t = this.town(m), walls = cause === 'march' ? (d.gate ? 1 : R.WALLED) : this.holds() ? 1 / R.WALLED : 1;
    const won = this.strength(men[0]) * (0.75 + 0.5 * r()) * (1 + lean) >= men[1] * walls * (0.75 + 0.5 * r());
    for (const n of d.near) n.v = Math.max(0, Math.min(100, n.v + (won ? R.TRUE.won : R.TRUE.lost)));
    if (cause === 'march') {
      delete d.gate;
      if (won && m && t) {
        m.step = 5;
        this.dreads(R.DREAD.town);
        // (Its watch is the wanderer's now, and has lost the papers.)
        if (this.s.law.wanted(t.id)) this.s.law.served(t.id);
        d.comes = this.now + (5 + r() * 5) * DAY;
        this.s.markets.stir();
        this.sits('conquest');
        this.s.reputation.deed('villainy', 15, 6, this.s.reputation.scopeOf(t.id), undefined, `took ${t.name}`);
      } else if (m) m.step = Math.min(m.step, 3);
    } else if (won) this.dreads(R.DREAD.beaten);
    else if (this.holds() && m) {
      m.step = 2;
      this.s.markets.stir();
      this.s.law.charge(m.town, 'outlawry', `the people of ${m.town.name}`, this.now, 300);
      this.s.game.say(`${m.town.name} is not yours any longer.`);
    }
    return won;
  }
  private loots(t: MarketNode): string {
    const s = this.s, got = R.lootOf(t.pop);
    this.inv?.earn(got);
    s.warband.moves(14);
    s.campaigns.sacks(t, Math.floor(this.now / DAY));
    s.law.deed({ id: t.id, name: t.name }, 'emptied it, and burnt what would not move', -100, this.now);
    s.reputation.deed('villainy', 20, 6, s.reputation.scopeOf(t.id), undefined, `sacked ${t.name}`);
    this.sits('burning');
    this.dreads(R.DREAD.loot);
    // (They go on looking for one who did that.)
    this.d.comes = this.now + R.comesIn(this.d.dread, 0.5) * DAY;
    this.over(`There is a line of carts out of ${t.name} that it takes an hour to go by. Behind it is the smoke. Nobody is left there who would know you again, except all of them.`);
    s.player?.changed();
    return `${cap(moneyText(got))}, for you, and as much again that you do not ask about. They are yours still, and there are other towns.`;
  }
  private crowns(m: Menace, t: MarketNode): string {
    const s = this.s, near = this.d.near, chest = Math.floor(this.d.chest);
    if (!s.crown.begins(t, chest)) return 'Nobody can say where its borders would be.';
    s.menaces.end(m, 'crowned');
    this.d = { ...NONE(), dread: this.d.dread, day: this.d.day, near, comes: this.now + 8 * DAY };
    this.dreads(R.DREAD.crown);
    return `There is a chair, in the council house, and somebody has found a red cloth for it. A priest says some words that he has had to write down. Then you are the ${s.player?.get(Identity)?.d.female ? 'Queen' : 'King'} of ${t.name}, and there is a silence, while everybody thinks about who it was taken from, and that they are at war with you.`;
  }
  /** It is over: the roads let go. The men are a company again, as they were. */
  private over(said: string): void {
    const m = this.mine(), s = this.s;
    if (m) s.menaces.end(m, 'left');
    this.inv?.earn(Math.floor(this.d.chest));
    this.d = { ...NONE(), dread: this.d.dread, comes: this.d.comes, day: this.d.day };
    s.game.say(said);
  }

  // ---- As the days go -----------------------------------------------------------------------------------------------------------------

  tick(): void {
    const d = this.d, s = this.s, day = Math.floor(this.now / DAY);
    if (d.offer && this.now >= d.offer.till) s.game.say(this.scatters());
    if (d.day < 0) d.day = day;
    for (let k = Math.max(d.day + 1, day - 60); k <= day; k++) this.daily(k);
    this.d.day = Math.max(this.d.day, day);
    if (this.now >= this.d.comes && (this.mine() || this.d.dread > 12)) this.sent();
  }
  private daily(day: number): void {
    const d = this.d, s = this.s, m = this.mine(), b = s.warband.own();
    this.dreads(R.DREAD.day * (m || s.crown.d ? 1 : 2));
    if (!m) return;
    if (!b || b.men < 5) return this.over(`There is nobody left on the roads about ${m.town.name} but you, and you are not enough to stop a cart. It is over.`);
    b.worked = this.now;
    // The toll; and out of it their wages, and then food.
    d.chest += this.income();
    const owed = Math.min(s.warband.owed(), d.chest), want = s.warband.heads() * 14 - b.food;
    if (owed > 1) {
      b.paidTo += (owed / Math.max(1, s.warband.perDay())) * DAY;
      d.chest -= owed;
    }
    if (want > 0 && d.chest > 50) {
      const n = Math.min(want, d.chest * 0.5);
      b.food += n;
      d.chest -= n;
    }
    // Those nearest.
    const r = this.rnd(`near#${day}`), unpaid = s.warband.owed() > s.warband.perDay() * 10;
    d.near = d.near.filter((n) => !s.people.dead.has(n.id));
    for (const n of d.near) {
      n.v = Math.max(0, Math.min(100, n.v + (this.rests(n) - n.v) * 0.02 + (unpaid ? R.TRUE.unpaid : 0) + (d.dread > 60 ? -0.5 : 0) + (r() - 0.55) * 2));
      if (n.v >= R.TRUE.thinks) continue;
      if (!n.seen) {
        n.seen = true;
        if (s.warband.near()) s.game.say(`${n.name} has not sat down at your fire these three nights. The ones who do sit there have stopped saying the name. (Shift+J.)`);
      } else if (r() < R.TRUE.day) return this.betrays(n);
    }
  }
  /** Where one settles, left alone: by how true they are by nature. */
  private rests(n: Near): number {
    const p = (this.s.warband.b?.officers ?? []).find((o) => o.p.id === n.id)?.p;
    return R.TRUE.drift + (p ? (valuesOf(p).loyalty - 20) * 0.3 : 0);
  }
  /** One of those nearest thinks they could do it as well: a knife in the night, if the wanderer is there; else the men, and the chest. */
  private betrays(n: Near): void {
    const d = this.d, s = this.s, b = s.warband.own(), p = s.warband.without(n.id), g = s.game, took = Math.round((b?.men ?? 0) * 0.3);
    d.near = d.near.filter((x) => x !== n);
    if (b) b.men -= took;
    d.chest = Math.round(d.chest * 0.4);
    if (p && s.warband.near() && couldCome(s)) {
      const here = { x: g.px, y: g.py, z: null };
      this.after = comeUpon(s, [p, ...Array.from({ length: 3 }, (_, i) => someone({ s }, `reign:${n.id}`, 'man', i, 'spearman', here))].map((x, i): PlacedPerson => ({ ...x, template: 'bandit', homeId: 'war:betrayed', skill: i ? 34 : 48 })), 'kill');
      return void g.say(`"Nothing in it," says ${n.name}. "Only it was going to be one of us." There are three others behind, and they will not look at you. A good many of the rest have gone to stand somewhere else until it is over.`, undefined, 'hurt');
    }
    g.say(`${n.name} has gone, with ${took} of your men, and what was in the chest. There is a note. It says "Nothing in it." It is nicely written.`, undefined, 'hurt');
  }

  /** Somebody comes for the wanderer, sent by those who lead in the country. */
  private sent(): void {
    const s = this.s, d = this.d, g = s.game, r = this.rnd(`sent#${Math.floor(this.now / DAY)}`), m = this.mine(), b = s.warband.own(), x = r(), own = this.holds();
    if (b && m && (d.dread >= R.COLUMN || own) && x < (own ? 0.8 : 0.45)) return this.column(m, b.men, r);
    if (!couldCome(s)) return void (d.comes = this.now + 0.25 * DAY);
    d.comes = this.now + R.comesIn(d.dread, r()) * DAY;
    const kill = d.dread >= R.HEROES && r() < 0.35 + d.dread / 200, n = (s.warband.near() ? 3 : 2) + Math.floor(r() * 2) + (d.dread > 70 ? 1 : 0), here = { x: g.px, y: g.py, z: null }, key = `reign:sent${Math.floor(this.now)}`;
    this.after = comeUpon(s, Array.from({ length: n }, (_, i): PlacedPerson => ({ ...someone({ s }, key, kill ? 'hero' : 'hunter', i, kill ? 'adventurer' : 'bounty hunter', here), template: kill ? 'craft' : 'guard', homeId: 'war:sent', skill: kill ? 50 + Math.floor(r() * 12) : 40 })), kill ? 'kill' : 'arrest');
    if (!this.after.length) return;
    const who = this.after[0].name;
    g.say(kill ? `"${m ? cap(m.who.by) : this.me()}," says ${who}, and it is not a question. There are ${this.after.length} of them, and they have the look of people who have been told not to bring you back.` : `"There is a price on you," says ${who}, "and I have a daughter." There are ${this.after.length} of them. (Yield, to go quietly.)`, undefined, 'hurt');
  }
  /** The realm's soldiers, for the band, or for the town. */
  private column(m: Menace, mine: number, r: () => number): void {
    const s = this.s, d = this.d, g = s.game, t = this.town(m)!, own = this.holds(), b = s.warband.own()!, men = Math.round(R.columnOf(d.dread, mine, r()) * (own ? 1.25 : 1));
    d.comes = this.now + R.comesIn(d.dread, r()) * DAY;
    if (s.warband.near() && !(s.battles.b || s.state.dead || s.voyages.active || s.justice.held || s.prison.d || s.court.busy)) return s.battles.own({
      side: own ? 'wall' : 'field', men: [mine, men], names: ['your band', s.campaigns.name(t.realm)], town: { id: t.id, name: t.name }, cause: 'column',
      log: own ? `${cap(s.campaigns.name(t.realm))} has sent for its town: ${men} soldiers, with ladders, and a priest. You have ${mine}, and everybody else in ${t.name} has gone indoors to see who wins.` : `There are soldiers on the road: ${men} of them, in step, with a flag. It is not your sort of flag. You have ${mine}, who have got up, and are looking at you.`,
    });
    // (Without the wanderer there, it goes as it goes.)
    const won = this.settles('column', [mine, men], -0.1);
    b.men = Math.round(mine * (won ? 0.88 : 0.55));
    g.say(won ? `Word comes from your men: soldiers were sent for them, and have gone back, fewer. There are ${b.men} of yours left.` : `Word comes from your men. There were soldiers, ${men} of them. There are ${b.men} of yours left, and they have moved the camp.`, undefined, 'hurt');
  }
  people(): PlacedPerson[] {
    return this.s.state.mode === 'local' ? this.after : [];
  }

  /** For the journal. */
  known(): { id: string; name: string; who: string; word: string; lines: string[] }[] {
    const m = this.mine();
    return m && !this.d.offer ? [{ id: 'reign', name: `You, whom they call ${m.who.by}`, who: `about ${m.town.name}`, word: '', lines: this.sections()[0].lines }] : [];
  }

  // ---- For trying it out (game/testing.ts) -------------------------------------------------------------------------------------------------------

  trial(what: string): string {
    const s = this.s, d = this.d, m = this.mine();
    if (what === 'offer') {
      const x = s.menaces.active().find((y) => !y.mine);
      if (!x || m) return 'There is no warlord near.';
      this.offers(x, 'fell');
      return 'They have come to you. (Shift+J.)';
    }
    if (what === 'sent' || what === 'column') {
      d.comes = this.now;
      d.dread = what === 'column' ? 100 : Math.max(d.dread, 20);
      return 'They are on the road. (Out of doors, and out of town. It may be any of them.)';
    }
    if (what === 'betray') {
      if (!d.near[0]) return 'There is nobody near you.';
      this.betrays(d.near[0]);
      return 'There.';
    }
    if (!m) return 'You hold no roads.';
    m.step = 5;
    d.comes = this.now + 10 * DAY;
    return `${m.town.name} is yours. (Shift+J.)`;
  }

  export(): ReignData | undefined {
    const d = this.d;
    return d.m || d.offer || d.dread > 1 ? (JSON.parse(JSON.stringify(d)) as ReignData) : undefined;
  }
  import(d: ReignData | undefined): void {
    this.d = d ? { ...NONE(), ...(JSON.parse(JSON.stringify(d)) as ReignData) } : NONE();
    this.after = [];
  }
}
