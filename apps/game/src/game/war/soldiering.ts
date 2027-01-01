/**
 * Serving in a realm's army (docs/design/armies.md, stage A4; rules/soldiering.ts, its ranks and numbers; game/quests/tpl-army.ts, its
 * orders; the armies themselves, game/war/campaigns.ts).
 *
 * - **The camp:** wherever an army halts there is a camp to walk into (`Campaigns.camp`): tents, fires and wagons, its marshal, a sergeant,
 *   soldiers and a sutler. It is struck when the army moves on.
 * - **Taken on** there, or at a barracks of a realm at war: as a soldier, till the winter; as a hired one, for so many days; or for one
 *   piece of work, with nothing owed after.
 * - **In the ranks:** orders, done as told or not; days in camp and on the march, the battles that come in them; pay, by the week; leave.
 * - **Rank** by what one has done, what the officers think, and Leadership; and by birth, or an old soldier's trade, a start above the rest.
 * - **The end of it:** the term out, the war over, a discharge bought; or gone without leave, which for a sworn soldier is desertion
 *   (game/law/desertion.ts), and for a hired one the loss of what they were owed, and of their name for it.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { objectId } from '@worldforge/core/local/tiles';
import { personName } from '@worldforge/core/lore/names';
import { History, Identity, Skills } from '../../actors/components';
import { Inventory } from '../../actors/items/inventory';
import { makeItem } from '../../actors/items/item';
import { BOTCHED, CAUGHT, QUIET } from '../../rules/service';
import * as R from '../../rules/soldiering';
import { cap, cheb, DAY, kmBetween } from '../../util';
import type { PlacedPerson, SitePlace } from '../../worker/protocol';
import type { Resident } from '../../world/population';
import { TERMS } from '../../rules/warband';
import { RATIONS } from '../law/desertion';
import { lay, someone, stand, tileOf, type Camped } from '../quests/deeds';
import type { Quest, RoleRef } from '../quests/model';
import { TEMPLATE_BY_ID } from '../quests/templates';
import { moneyWords } from '../quests/words';
import type { PlaySession } from '../session';
import { startDay } from '../weather/calendar';
import type { Army } from './campaigns';

export interface Enlisted {
  army: string;
  realm: number;
  /** `crown`: the army of the wanderer's own realm (game/story/crown.ts): no term, no pay, and nobody to ask. */
  kind: 'season' | 'hired' | 'job' | 'crown';
  since: number;
  until: number;
  rank: number;
  merit: number;
  regard: number;
  /** Copper a week, for a hired one (a soldier's is their rank's); paid up to. */
  pay?: number;
  paid: number;
  did: number;
  last?: string;
  /** When the next order may be had; away with leave till then; when leave was last asked for. */
  free: number;
  leave: number;
  asked?: number;
  /** Away without it since; and whether word of it has come. */
  absent?: number;
  warned?: true;
  /** Food last given; and whether the wanderer's own company was hired with them (game/war/warband.ts). */
  fed?: number;
  band?: true;
}
export interface SoldieringData {
  v: Enlisted | null;
  past: { realm: string; id: number; rank: number; days: number; how: Ending; t: number; hired?: true }[];
  /** The camps that stand on the map as the wanderer has seen them, by army; and those left, to be struck when next near. */
  camps: Record<string, { key: string; spot: NonNullable<Camped['spot']> }>;
  struck: NonNullable<Camped['spot']>[];
}
export type Ending = 'relieved' | 'served' | 'peace' | 'bought' | 'broken' | 'walked' | 'deserted' | 'out' | 'job';
export interface Said { id: string; label: string; why: string | null }

const ARMS = ['longblades', 'shortblades', 'axes', 'clubs', 'polearms', 'archery', 'crossbow', 'unarmed'];
/** Where the coin of a realm is taken in a town. */
const MUSTER = /^(barracks|command|keep|castle|citadel)$/;
/** An army's people: whose, and what they are in it. */
const OF = /^army:(a\d+):(marshal|sergeant|soldier|sutler)/;
const SEEN_TILES = 90;

export class Soldiering {
  d: SoldieringData = { v: null, past: [], camps: {}, struck: [] };
  /** An order spoken of, till it is taken up. */
  private spoken: { army: string; q: Quest; job: boolean } | null = null;
  private folk = new Map<string, Camped>();

  constructor(private readonly s: PlaySession) {}

  private get now(): number {
    return this.s.game.time;
  }
  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }
  private skill(id: string): number {
    return this.s.player?.get(Skills)?.d.levels[id] ?? 0;
  }
  private armsSkill(): string {
    return ARMS.reduce((b, k) => (this.skill(k) > this.skill(b) ? k : b), ARMS[0]);
  }
  private realmRef(realm: number): { id: string; name: string } {
    return { id: `k${realm}`, name: this.s.realms.realm(realm)?.name ?? 'the realm' };
  }
  private deed(realm: number, why: string, value: number): void {
    const r = this.realmRef(realm);
    this.s.factions.book.deed({ id: `realm:${r.id}`, kind: 'realm', name: r.name }, why, value, this.now);
  }

  // ---- The camps ----------------------------------------------------------------------------------------

  private marshalId(a: Army): string {
    return `army:${a.id}:marshal:${hashString(a.second ?? a.by) % 1e6}`;
  }
  /** Each turn on the land: the camps of the armies stand about the wanderer, and those left are struck. */
  turn(): void {
    const s = this.s, g = s.game;
    if (s.state.mode !== 'local' || g.z !== null || s.state.dead) return;
    this.strike();
    const e = { s }, [lon, lat] = s.travel.party();
    for (const a of s.campaigns.d.armies) {
      const at = s.campaigns.camp(a), old = this.d.camps[a.id];
      if (old && old.key !== at?.key) this.leaves(a.id);
      if (!at || kmBetween(lon, lat, at.lon, at.lat) > 0.4) continue;
      const c = (this.d.camps[a.id] ??= { key: at.key, spot: { lon: at.lon, lat: at.lat, name: `the camp of ${s.campaigns.name(a.realm)}`, set: 'army' } });
      const first = !c.spot.laid, k: Camped = this.folk.get(a.id) ?? { spot: c.spot };
      this.folk.set(a.id, k);
      const tile = lay(e, k);
      if (!tile) continue;
      k.folk ??= this.garrisoned(a, tile);
      if (first) g.say(`Tents in rows, and smoke, and a great many men with nothing to do: the camp of ${s.campaigns.name(a.realm)}, ${Math.round(a.men / 100) * 100 || 100} men under ${a.by}.`);
      // The marshal dead: another has his place, and a worse army.
      if (s.people.dead.has(this.marshalId(a))) {
        const ci = s.realms.realm(a.realm)?.culture ?? 0;
        a.spirit = Math.max(5, a.spirit - 20);
        a[a.led ? 'second' : 'by'] = personName(ci, false, mulberry32(hashString(`${s.o.settings.seed}#marshal#${a.id}#${Math.floor(this.now)}`))).full;
        k.folk.unshift(this.marshal(a, tile));
      }
      stand(e, k, tile);
    }
    for (const id of Object.keys(this.d.camps)) if (!s.campaigns.by(id)) this.leaves(id);
  }
  private marshal(a: Army, at: { x: number; y: number }): PlacedPerson {
    // (Led by the wanderer, it is their second who stands there: game/war/command.ts.)
    const who = a.second ?? a.by;
    return this.man(a, 'marshal', 0, a.led ? 'second in command' : 'marshal', { x: at.x, y: at.y - 3 }, { id: this.marshalId(a), name: who, given: who.split(' ')[0], female: false, age: 38 + (hashString(who) % 22), skill: 62, means: 'rich' });
  }
  private man(a: Army, part: string, i: number, trade: string, at: { x: number; y: number }, o: Partial<PlacedPerson> = {}, sleeps = false): PlacedPerson {
    const p = someone({ s: this.s }, `${a.id}:${this.d.camps[a.id].key}`, part, i, trade, { ...at, z: null }, { sleeps }), id = `army:${a.id}:${part}:${i}:${hashString(this.d.camps[a.id].key) % 1e6}`;
    return { ...p, id, culture: this.s.realms.realm(a.realm)?.culture ?? p.culture, homeId: `army:${a.id}`, household: `the army of ${this.s.campaigns.name(a.realm)}`, template: 'guard', skill: 40, ...o };
  }
  private garrisoned(a: Army, at: { x: number; y: number }): PlacedPerson[] {
    const on = (dx: number, dy: number) => ({ x: at.x + dx, y: at.y + dy });
    const posts: [number, number][] = [[3, 1], [-3, 1], [7, -2], [-7, -2], [5, 5], [-5, 5], [8, 2], [-8, 2], [4, -7], [-4, -7], [11, 8], [-11, 8]];
    return [
      this.marshal(a, at), this.man(a, 'sergeant', 0, 'sergeant', on(1, 2), { skill: 52, female: false }),
      ...posts.map((p, i) => this.man(a, 'soldier', i, 'soldier', on(...p), {}, i % 3 !== 0)), this.man(a, 'sutler', 0, 'sutler', on(-1, 7), { template: 'merchant', skill: 15 }, true),
    ];
  }
  /** The army has gone from where its camp was. */
  private leaves(id: string): void {
    const c = this.d.camps[id];
    for (const p of this.folk.get(id)?.folk ?? []) {
      const r = [...this.s.people.everyone()].find((x) => x.p.id === p.id);
      if (r) r.gone = true;
    }
    this.folk.delete(id);
    delete this.d.camps[id];
    if (c?.spot.laid) this.d.struck.push(c.spot);
    if (this.d.struck.length > 12) this.d.struck.shift();
  }
  /** A camp left: its tents and wagons taken up, and the ash of its fires where they were. */
  private strike(): void {
    const g = this.s.game, tent = [objectId('tent'), objectId('wagon'), objectId('rack'), objectId('crate'), objectId('barrel'), objectId('sack')];
    const near = this.d.struck.filter((sp) => {
      const at = sp.laid ?? tileOf({ s: this.s }, sp);
      return cheb(at, g.px, g.py) <= SEEN_TILES && g.map.loaded(at.x, at.y);
    });
    if (!near.length) return;
    // (Out of the list first: to draw the map again is another turn.)
    this.d.struck = this.d.struck.filter((sp) => !near.includes(sp));
    for (const sp of near) {
      const at = sp.laid ?? tileOf({ s: this.s }, sp);
      for (let y = at.y - 9; y <= at.y + 9; y++) for (let x = at.x - 12; x <= at.x + 12; x++) if (tent.includes(g.map.objectAt(x, y, null))) g.map.setObjectAt(x, y, null, 0);
    }
    g.refresh();
  }
  /** Those of the camps about, for the population (game/session-wiring.ts). */
  people(): PlacedPerson[] {
    const g = this.s.game;
    if (this.s.state.mode !== 'local') return [];
    return [...this.folk.values()].flatMap((k) => (k.spot?.laid && cheb(k.spot.laid, g.px, g.py) <= SEEN_TILES ? k.folk ?? [] : []));
  }
  /** Whether someone is of an army; whose, and what they are in it. */
  private armyOf(r: Resident): { a: Army; part: string } | null {
    const m = OF.exec(r.p.id), a = m && this.s.campaigns.by(m[1]);
    return a ? { a, part: m[2] } : null;
  }

  // ---- Whose the wanderer is ----------------------------------------------------------------------------

  /** The army served in now, if there is one. */
  army(): Army | undefined {
    return this.d.v ? this.s.campaigns.by(this.d.v.army) : undefined;
  }
  /** Whether the wanderer is bound to one, for more than a single job. */
  sworn(): boolean {
    return !!this.d.v && this.d.v.kind !== 'job';
  }
  /** How far the wanderer is from it (km). */
  private away(a: Army): number {
    const [lon, lat] = this.s.travel.party(), at = this.s.campaigns.camp(a) ?? this.s.campaigns.where(a);
    return kmBetween(lon, lat, at.lon, at.lat);
  }
  /** The order in hand. */
  order(): Quest | undefined {
    return this.s.quests.active().find((q) => q.template in R.ORDERS);
  }
  private title(v: Enlisted): string {
    return v.kind === 'season' ? R.RANKS[v.rank].name : 'hired soldier';
  }
  private weekly(v: Enlisted): number {
    return v.band ? this.s.warband.price() : v.pay ?? R.RANKS[v.rank].pay;
  }
  /** What is owed: by the day, for weeks at most. */
  owed(v = this.d.v): number {
    return v && v.kind !== 'job' && v.kind !== 'crown' ? Math.floor((Math.min(R.OWED_WEEKS * 7, Math.max(0, Math.min(this.now, v.until) - v.paid) / DAY) * this.weekly(v)) / 7) : 0;
  }

  // ---- In talk --------------------------------------------------------------------------------------------

  /** What can be said to one of an army (game/town/conversation.ts). */
  options(r: Resident): Said[] {
    const x = this.armyOf(r), out: Said[] = [];
    if (!x || r.fight?.foe === 'player' || r.plight || x.part === 'soldier' || x.part === 'sutler') return out;
    const { a } = x, v = this.d.v, s = this.s, add = (id: string, label: string, why: string | null = null) => void out.push({ id: `so:${id}`, label, why });
    const ds = s.desertion, ran = ds.wanted && ds.d?.realm.id === `k${a.realm}`;
    if (ran) return [{ id: 'so:term', label: 'I ran. I have come back to finish my term.', why: null }];
    if (v?.kind === 'crown' && v.army === a.id) {
      add('band', 'Bring me the maps. (The army, and your company)');
      add('stay:1', 'March with them for a day');
      add('stay:7', 'March with them, until something happens (a week at most)');
      return [...out, ...s.sieges.outside(a)];
    }
    const told = this.spoken?.army === a.id ? this.spoken : null;
    if (told) add('take', told.job ? 'I will do it, for that.' : 'I will see to it.');
    if (v && v.kind !== 'job' && v.army === a.id) {
      const q = this.order();
      if (!told) add('order', 'What is wanted of me?', q ? 'You have your orders.' : this.now < v.free ? 'There is nothing until tomorrow.' : null);
      else add('order', 'Is there anything else?');
      add('stay:1', 'Keep to the ranks for a day');
      if (s.warband.b || s.command.leads()) add('band', s.command.leads() ? 'Bring me the maps. (The army, and your company)' : 'I want to see to my company.');
      add('stay:7', 'Keep to the ranks, until something happens (a week at most)');
      add('pay', `I have come for my pay.`, this.owed(v) >= 1 ? null : 'There is nothing owed to you yet.');
      add('food', 'What is there to eat?', v.fed !== undefined && this.now - v.fed < DAY ? 'You have had yours today.' : null);
      if (v.kind === 'season' && R.RANKS[v.rank].men) add('men', 'I want men for this.', !q ? 'You have no order to take them on.' : s.company.list.some((y) => y.cause === q.id) ? 'You have your men.' : null);
      add('leave', `I want leave. (${R.LEAVE.long} days)`, a.siege ? 'Not with a siege on.' : v.regard < 0 ? 'You are not well enough thought of for that.' : v.asked !== undefined && this.now - v.asked < R.LEAVE.every * DAY ? 'You have had leave, and not long ago.' : null);
      out.push(...s.sieges.outside(a));
      if (v.kind === 'season' && v.rank < R.RANKS.length - 1) add('rise', 'What would it take to rise?');
      if (v.kind === 'season') add('buy', `I want my discharge. (${moneyWords(R.BUYOUT)})`, (this.inv?.money() ?? 0) < R.BUYOUT ? 'You have not the coin.' : null);
      else add('quit', 'I am done with this. (You lose what you are owed)');
      return out;
    }
    const no = this.refused(a);
    if (v) return [...out, ...(v.kind === 'job' ? [] : [{ id: 'so:join', label: 'Is there a place for me here?', why: 'You are sworn elsewhere.' }])];
    add('join', `I will take ${s.campaigns.name(a.realm)}'s coin. (Till winter; ${moneyWords(R.RANKS[this.begins()].pay)} a week, as a ${R.RANKS[this.begins()].name})`, no ?? (s.warband.own() ? 'You have a company of your own. Hire it out, or part with it.' : null));
    for (const [i, h] of R.HIRE.entries()) add(`hire:${i}`, `I can be hired, for ${h.days} days. (${moneyWords(R.hirePay(this.skill(this.armsSkill()), h.more))} a week)`, no);
    if (s.warband.own()) for (const d of TERMS) add(`company:${d}`, `My company is for hire, for ${d} days. (${moneyWords(s.warband.price())} a week, for ${s.warband.own()!.men} men)`, no ?? s.warband.forHire());
    if (!told) add('job', 'Is there one thing you want done, and paid for?', no ?? (this.order() ? 'You have work of an army in hand.' : null));
    return out;
  }
  private refused(a: Army): string | null {
    const st = this.s.factions.book.standing(`realm:k${a.realm}`, this.now), last = this.d.past.filter((p) => p.id === a.realm).pop();
    return st <= -35 ? `${cap(this.s.campaigns.name(a.realm))} knows you, and would sooner not.` : last && (last.how === 'walked' || last.how === 'out') && this.now - last.t < 90 * DAY ? 'They remember how you left.' : null;
  }
  private begins(): number {
    const p = this.s.player;
    return R.startRank(p?.get(Identity)?.d.standing, p?.get(History)?.d.ranks.military);
  }

  /** What was chosen, and what they say to it. */
  choose(r: Resident, id: string): string {
    const o = this.options(r).find((x) => x.id === id), x = this.armyOf(r);
    if (!o || o.why || !x) return 'Not now.';
    const { a } = x, [, what, n] = id.split(':'), v = this.d.v;
    switch (what) {
      case 'term':
        return this.s.desertion.serve('You give your name, and your old company. Somebody finds it in a book.');
      case 'join': return this.signs(a, 'season');
      case 'hire': return this.signs(a, 'hired', R.HIRE[Number(n)]);
      case 'company': return this.hires(a, Number(n));
      case 'job': return this.speaks(a, r, true);
      case 'order': return this.speaks(a, r, false);
      case 'take': return this.takes(a);
    }
    if (!v) return 'Not now.';
    switch (what) {
      case 'band':
        s.host.warband?.();
        return 'They are where you left them.';
      case 'stay': return this.stay(Number(n));
      case 'siege': return this.s.sieges.work(n, a, { id: a.at, name: this.s.markets.at(a.at)?.name ?? 'the town' });
      case 'pay': {
        const c = this.owed(v);
        v.paid = this.now;
        this.inv?.earn(c);
        this.s.player?.changed();
        return `${cap(moneyWords(c))}. Make your mark there. Do not spend it all on the sutler: he has enough of it.`;
      }
      case 'food':
        v.fed = this.now;
        for (const d of ['bread', 'smoked_meat']) this.inv?.stow(makeItem(d));
        this.s.player?.changed();
        return a.food < 6 ? 'That is yours, and it is more than the next man will get. Do not show it about.' : 'Bread, and something that was salted. It is the same tomorrow.';
      case 'men': return this.men(r);
      case 'leave':
        v.asked = this.now;
        v.leave = this.now + R.LEAVE.long * DAY;
        return `${R.LEAVE.long} days, then. If you are not back I shall have to write it down, and I hate writing.`;
      case 'rise': return R.wanting(v.rank, v.merit, v.regard, this.skill('leadership'), this.fame()) ?? 'Nothing that you have not done. It will be read out.';
      case 'buy':
        if (!this.inv?.pay(R.BUYOUT)) return 'You have not the coin.';
        this.ends('bought');
        return 'Paid, and struck off. I have known men do it for less, and be back by spring.';
      case 'quit':
        this.ends('walked');
        return 'Hired men. Go on, then. The next one will ask us about you, and we will say.';
    }
    return 'Not now.';
  }

  // ---- Taken on ---------------------------------------------------------------------------------------------

  private signs(a: Army, kind: 'season' | 'hired', h?: (typeof R.HIRE)[number], reports = false): string {
    const s = this.s, t = this.now, [, lat] = s.travel.party(), day = Math.floor(t / DAY), rank = kind === 'season' ? this.begins() : 0;
    const days = h?.days ?? R.seasonDays(day + startDay(), lat);
    this.d.v = { army: a.id, realm: a.realm, kind, since: t, until: t + days * DAY, rank, merit: R.RANKS[rank].merit, regard: R.RANKS[rank].regard > 0 ? R.RANKS[rank].regard : 0, paid: t, did: 0, free: t, leave: t + (reports ? R.REPORT_D : 1) * DAY, ...(h ? { pay: R.hirePay(this.skill(this.armsSkill()), h.more) } : {}) };
    this.spoken = null;
    const name = s.campaigns.name(a.realm);
    this.deed(a.realm, kind === 'season' ? 'took its coin' : 'fought for it, for pay', kind === 'season' ? 8 : 3);
    for (const e of s.realms.enemies(a.realm)) this.deed(e, `joined ${name} against it`, -12);
    s.game.say(kind === 'season' ? `You are ${/^[aeiou]/.test(R.RANKS[rank].name) ? 'an' : 'a'} ${R.RANKS[rank].name} in the army of ${name}, for ${days} days: till the winter, or the peace. (Journal, The war.)` : `You are hired by ${name}, for ${days} days. (Journal, The war.)`);
    if (reports) return `That is your mark? It will do. ${a.by} has them, ${s.campaigns.doing(a)}. You have ${R.REPORT_D} days to come up with them, and it is no use saying you could not find them. There are ${Math.round(a.men / 100) * 100 || 100} of them.`;
    return rank >= 3 ? 'Your family is known here. You will eat with the officers, and I am sorry for that.' : rank ? 'You have done this before. Good. Then I need not tell you about the feet.' : kind === 'season' ? 'One to hold, one to spare, and keep your feet dry. Everything else you will be told. Loudly.' : 'You are paid to stand where you are put. If you run, you are not paid. It is simpler than being a soldier.';
  }

  /** The wanderer's own company, hired out for so long. */
  private hires(a: Army, days: number): string {
    this.signs(a, 'hired', { days, more: 1 });
    Object.assign(this.d.v!, { band: true as const });
    this.s.warband.b!.worked = this.now;
    return `Let me see them. ... That one is holding it by the wrong end. Well, we have worse. Camp over there, by the ditch, and keep them away from my horses. ${days} days.`;
  }

  /** At a barracks or keep of a realm at war (screens/place-scene.ts). */
  optionsAt(p: SitePlace): { id: string; label: string; why?: string }[] {
    if (!MUSTER.test(p.role ?? p.kind) || this.d.v) return [];
    const a = this.mustered();
    if (!a || this.s.desertion.wanted) return [];
    const why = this.refused(a) ?? (this.s.warband.own() ? 'You have a company of your own. Take it to the army\'s camp, and hire it out there.' : undefined), k = this.begins();
    return [
      { id: 'muster:join', label: `Take the coin of ${this.s.campaigns.name(a.realm)}, till winter (${moneyWords(R.RANKS[k].pay)} a week, as a ${R.RANKS[k].name})`, why },
      ...R.HIRE.map((h, i) => ({ id: `muster:hire:${i}`, label: `Hire yourself to the army for ${h.days} days (${moneyWords(R.hirePay(this.skill(this.armsSkill()), h.more))} a week)`, why })),
    ];
  }
  /** The army of the realm here that is nearest, if it is at war. */
  private mustered(): Army | undefined {
    const here = this.s.realms.hereRealm();
    return this.s.campaigns.d.armies.filter((a) => a.realm === here).sort((a, b) => this.away(a) - this.away(b))[0];
  }
  act(id: string): string {
    const a = this.mustered(), [, what, n] = id.split(':');
    if (!a || this.d.v) return '';
    return `"${what === 'join' ? this.signs(a, 'season', undefined, true) : this.signs(a, 'hired', R.HIRE[Number(n)], true)}"`;
  }

  // ---- Orders ---------------------------------------------------------------------------------------------

  private speaks(a: Army, r: Resident, job: boolean): string {
    const q = this.make(a, r, job, this.spoken?.army === a.id ? 1 : 0);
    if (!q) return 'Nothing today. Sit down, before somebody finds you a shovel.';
    this.spoken = { army: a.id, q, job };
    return `${q.text} There is ${moneyWords(q.reward.copper)} in it${job ? ', and nothing else is asked of you' : ''}.`;
  }
  private make(a: Army, by: Resident, job: boolean, n: number): Quest | null {
    const s = this.s, c = s.campaigns, v = this.d.v, rank = v?.kind === 'season' ? v.rank : 1, h = s.quests.hereKey(), country = s.quests.countryOf(h.key), at = c.camp(a) ?? h, was = n ? this.spoken?.q.template : v?.last;
    const r = mulberry32(hashString(`${s.o.settings.seed}#${a.id}#order#${v?.did ?? 0}#${n}#${Math.floor(this.now / DAY)}#${was ?? ''}`)), foes = s.realms.enemies(a.realm);
    const site = (t: { id: string; name: string; lon: number; lat: number }): RoleRef => ({ kind: 'site', id: t.id, name: t.name, siteId: t.id, siteName: t.name, lon: t.lon, lat: t.lat });
    const near = (own: boolean) => (s.markets.nodes ?? []).filter((m) => (own ? m.realm === a.realm : foes.includes(m.realm)) && kmBetween(at.lon, at.lat, m.lon, m.lat) < 120).sort((x, y) => kmBetween(at.lon, at.lat, x.lon, x.lat) - kmBetween(at.lon, at.lat, y.lon, y.lat));
    const pick = <T>(xs: T[]): T | undefined => xs[Math.floor(r() * xs.length)];
    const village = pick((country?.towns ?? []).filter((t) => !/town|city/.test(t.tier) && t.km < 40)), home = near(true).filter((m) => m.id !== a.at)[0] ?? near(true)[0], there = near(false).filter((m) => m.id !== a.at || !a.siege)[0];
    const giver: RoleRef = { kind: 'person', id: by.p.id, name: by.p.trade, given: by.p.given, means: 'middling', siteId: null, siteName: `the camp of ${c.name(a.realm)}`, lon: at.lon, lat: at.lat };
    const list = Object.entries(R.ORDERS).filter(([id, o]) => rank >= o.rank && (id !== 'ar_scout' || there) && (id !== 'ar_dispatch' || home) && (!/forage|runaway/.test(id) || village)).map(([id]) => ({ id, u: r() * (id === was ? 0.2 : 1) })).sort((x, y) => y.u - x.u);
    for (const { id } of list) {
      const to = id === 'ar_scout' ? there : home, roles = { ...(village ? { village: site(village) } : {}), ...(to ? { to: site(to) } : {}) };
      const q = s.quests.make(TEMPLATE_BY_ID.get(id)!, giver, country, hashString(`${a.id}#${id}#${v?.did ?? 0}#${n}#${Math.floor(this.now / DAY)}`), { lon: at.lon, lat: at.lat }, { roles, words: { army: a.id, realm: c.name(a.realm), foe: foes.length ? c.name(foes[0]) : 'the enemy' } });
      if (!q) continue;
      q.reward.copper = Math.round(q.reward.copper * (job ? R.ORDER_PAY.job : v?.kind === 'hired' ? R.ORDER_PAY.hired : R.ORDER_PAY.soldier + R.ORDER_PAY.rank * rank));
      return q;
    }
    return null;
  }
  private takes(a: Army): string {
    const told = this.spoken!;
    this.spoken = null;
    this.s.game.say(this.s.quests.take(told.q));
    if (told.job) this.d.v = { army: a.id, realm: a.realm, kind: 'job', since: this.now, until: Infinity, rank: 0, merit: 0, regard: 0, paid: this.now, did: 0, free: this.now, leave: Infinity };
    return told.job ? 'Then you are ours until it is done, and after that we never met.' : 'Good. Come back and tell me. If we have moved, follow the mud.';
  }
  /** An order is over, and told of (game/quests.ts, `end`). */
  done(q: Quest): void {
    const o = R.ORDERS[q.template], v = this.d.v;
    if (!o || !v || q.words.army !== v.army) return;
    const a = this.army(), ways = q.parts.map((p) => p.outcome ?? ''), any = (re: RegExp) => ways.some((w) => re.test(w)), place = q.roles.village ?? q.roles.to, s = this.s;
    v.did++;
    v.last = q.template;
    v.free = this.now + DAY / 2;
    v.leave = Math.max(v.leave, this.now + R.LEAVE.after * DAY);
    if (ways.includes('warn') && place) {
      s.law.deed({ id: place.id, name: place.name }, 'came from the army, and let them be', 20, this.now);
      s.company.mind.saw('mercy');
    }
    if (v.kind === 'job') return this.ends('job');
    if (any(CAUGHT)) {
      s.game.say('It is known what you did, and it is known what you said. Your sergeant says nothing at all, for some time.');
      return this.earns(...R.ILL.caught);
    }
    if (any(BOTCHED)) return this.earns(...R.ILL.botched);
    const quiet = any(QUIET);
    if (!quiet && a) this.helps(a, q.template);
    if (q.template === 'ar_forage' && ways.includes('take')) s.company.mind.saw('cruelty');
    this.earns(Math.round(o.merit * (quiet ? 0.5 : 1)), o.regard);
    s.reputation.deed('warrior', 2, 2, { realm: this.realmRef(v.realm) });
    this.deed(v.realm, 'did what its army asked', 3);
  }
  /** What an order done does for the army. */
  private helps(a: Army, id: string): void {
    const foe = this.s.campaigns.d.armies.find((x) => this.s.realms.enemies(a.realm).includes(x.realm) && this.away(x) < 150);
    if (id === 'ar_forage') a.food += 6;
    else if (id === 'ar_store' && foe) foe.food = Math.max(1, foe.food - 8);
    else if (id === 'ar_scout' && a.siege) a.siege.stores = Math.max(0, a.siege.stores - 5);
    else a.spirit = Math.min(95, a.spirit + 2);
  }
  /** An order let go, or lost, or run out of time (game/quests.ts). */
  failed(q: Quest): void {
    const v = this.d.v;
    if (!v || !(q.template in R.ORDERS) || q.words.army !== v.army) return;
    if (v.kind === 'job') return this.ends('job', true);
    v.did++;
    v.free = this.now + DAY / 2;
    v.leave = Math.max(v.leave, this.now + 2 * DAY);
    this.earns(...R.ILL.failed);
  }
  /** Deeds and opinion, and the rank that comes of them. */
  private earns(merit: number, regard: number): void {
    const v = this.d.v!;
    v.merit = Math.max(0, v.merit + merit);
    v.regard = Math.max(-50, Math.min(60, v.regard + regard));
    if (v.regard <= -25) return this.ends('out');
    if (v.kind !== 'season') return;
    const k = R.rankFor(v.merit, v.regard, this.skill('leadership'), v.rank, this.fame());
    if (k <= v.rank) return;
    // (What was owed at the old rate is not paid at the new.)
    const owed = this.owed(v);
    v.rank = k;
    v.paid = this.now - (owed * 7 * DAY) / this.weekly(v);
    this.s.game.say(R.RANKS[k].told);
    this.raised(k);
    this.s.reputation.deed('warrior', 3 + 2 * k, 3, { realm: this.realmRef(v.realm) });
  }
  /** How well the wanderer is known, as a warrior or a hero. */
  private fame(): number {
    const k = this.s.reputation.knownAll({ realm: this.realmRef(this.d.v!.realm) });
    return Math.max(k.warrior, k.hero);
  }
  /** What goes with a rank: a company, and at the last the army. */
  private raised(k: number): void {
    const a = this.army(), v = this.d.v!;
    if (!a) return;
    if (k >= R.CAPTAIN && !this.s.warband.b) this.s.warband.grant(a, v.regard);
    if (k >= R.MARSHAL && !this.s.command.leads()) this.s.command.takes(a);
  }
  /** At the head of a realm of one's own, and of its army when it has one (game/story/crown.ts). */
  crowned(realm: number): void {
    this.d.v = { army: '', realm, kind: 'crown', since: this.now, until: 1e15, rank: R.MARSHAL, merit: 0, regard: 0, paid: this.now, did: 0, free: this.now, leave: 1e15, band: true };
  }
  leads(army: string): void {
    if (this.d.v?.kind === 'crown') this.d.v.army = army;
  }
  uncrowned(): void {
    if (this.d.v?.kind !== 'crown') return;
    const a = this.army();
    this.s.warband.release();
    this.s.command.ends(a);
    this.d.v = null;
  }
  /** Relieved of the command of it (game/war/command.ts). */
  relieved(): void {
    this.ends('relieved');
  }
  /** Men given for an order: they go back when it is over. */
  private men(r: Resident): string {
    const s = this.s, v = this.d.v!, q = this.order()!, a = this.army()!, n = R.RANKS[v.rank].men;
    let got = 0;
    for (let i = 0; i < n; i++) {
      const p: PlacedPerson = { ...someone({ s }, `${a.id}own${q.id}`, 'man', i, 'spearman', { x: r.x, y: r.y, z: r.z }), skill: 42, culture: s.realms.realm(a.realm)?.culture ?? 0 };
      const x = s.people.bring(p, s.game, { x: r.x, y: r.y, z: r.z }, 1, 5, () => s.game.dice.random());
      if (!x) continue;
      const inv = x.actor.get(Inventory);
      if (inv && !inv.held('right')) inv.put(makeItem('spear', { quality: 'common' }), { at: 'hand', hand: 'right' });
      s.company.ally(x, q.id);
      got++;
    }
    return got ? `${got === 1 ? 'You may have this one' : `You may have these ${got}`}. Bring them back with the same number of legs.` : 'There is nobody to spare. Ask again.';
  }

  // ---- Days in the ranks ------------------------------------------------------------------------------------

  /** So many days in camp or on the march, with the army's food, till something happens. */
  stay(days: number): string {
    const s = this.s, v = this.d.v, a0 = this.army();
    if (!v || !a0) return '';
    const from = s.campaigns.camp(a0)?.key;
    let n = 0, why = '';
    this.staying = true;
    while (n < days && !why) {
      const siege = !!this.army()?.siege;
      if (!s.justice.jail(1, RATIONS)) {
        this.staying = false;
        return '';
      }
      n++;
      // (The world goes on about them while they are in the ranks.)
      s.realms.run();
      s.campaigns.run();
      this.drill();
      this.tick();
      if (s.campaigns.d.pending) why = 'the drums, and everybody running for their place';
      else if (!this.d.v || !this.army()) why = 'it is over';
      else if (!!this.army()?.siege !== siege) why = siege ? 'the siege is over' : 'they have sat down before the town';
      else if (this.now >= v.leave && this.order()) why = 'there are orders';
    }
    if (this.d.v) {
      v.leave = Math.max(v.leave, this.now + 2 * DAY);
      delete v.absent;
      delete v.warned;
    }
    if (s.campaigns.d.pending) s.battles.tick();
    const a = this.army(), at = a && s.campaigns.camp(a), went = !!at && at.key !== from;
    if (went) s.toLocalAt(at.lon, at.lat);
    else s.game.refresh();
    this.staying = false;
    const span = n === 1 ? 'A day' : `${n} days`;
    return `${span} ${went ? 'on the march, with somebody else\'s pack in front of you' : a?.siege ? 'in the lines: digging, mostly, and waiting for what comes over the wall' : 'in camp: drill, and wood, and water, and drill'}${why ? `; then ${why}` : ''}.${went && a ? ` The army is ${s.campaigns.doing(a)}.` : ''}`;
  }
  private staying = false;
  /** Away by leave asked for, and given. */
  private onLeave(v: Enlisted): boolean {
    return v.asked !== undefined && this.now < v.asked + R.LEAVE.long * DAY;
  }
  private drill(): void {
    const v = this.d.v, sk = this.s.player?.get(Skills);
    if (v) v.merit += 0.5;
    sk?.gain('polearms', 0.1);
    sk?.gain('athletics', 0.05);
    if (v && v.rank >= 2) sk?.gain('leadership', 0.1);
    this.s.player?.changed();
  }
  /** Whether the wanderer is with an army now, to be in what it fights (game/war/battles.ts): not away on its orders, nor on leave. */
  there(army: string): boolean {
    const v = this.d.v, a = this.army();
    return !!v && !!a && v.kind !== 'job' && v.army === army && this.away(a) <= R.NEAR_KM && (this.staying || (!this.order() && !this.onLeave(v)));
  }
  /** Whether the wanderer serves in a realm's army. */
  serves(realm: number): boolean {
    return !!this.d.v && this.d.v.kind !== 'job' && this.d.v.realm === realm;
  }
  /** Deeds done in it, and what the officers think of them. */
  credit(merit: number, regard: number): void {
    if (this.d.v && this.d.v.kind !== 'job' && this.d.v.kind !== 'crown') this.earns(merit, regard);
  }
  /** Some days to come back in, for one who could not help it. */
  excused(days: number): void {
    if (this.d.v) this.d.v.leave = Math.max(this.d.v.leave, this.now + days * DAY);
  }

  // ---- As time goes -------------------------------------------------------------------------------------------

  /** The term, the peace, an army broken; and those away without leave. */
  tick(): void {
    const v = this.d.v, s = this.s;
    if (!v || s.justice.held) return;
    if (v.kind === 'job') {
      if (!this.order()) this.d.v = null;
      return;
    }
    if (v.kind === 'crown') return;
    if (!this.army()) {
      // Broken up: those left of it go to another of the realm's, if it has one and is still at war.
      const a = s.realms.atWar(v.realm) ? s.campaigns.d.armies.find((x) => x.realm === v.realm) : undefined;
      if (!a) return this.ends(s.realms.atWar(v.realm) ? 'broken' : 'peace');
      s.command.ends(undefined);
      if (v.rank >= R.MARSHAL) v.rank = R.CAPTAIN;
      v.army = a.id;
      v.leave = Math.max(v.leave, this.now + R.REPORT_D * DAY);
      const q = this.order();
      if (q) q.words.army = a.id;
      return void s.game.say(`The army you served in is no more. What is left of it is to go to ${a.by}, ${s.campaigns.doing(a)}. You have ${R.REPORT_D} days to come up with them.`);
    }
    if (this.now >= v.until) return this.ends('served');
    const a = this.army()!;
    if (this.order() || this.now < v.leave || this.away(a) <= R.NEAR_KM || s.prison.d) {
      delete v.absent;
      delete v.warned;
      return;
    }
    v.absent ??= this.now;
    const gone = (this.now - v.absent) / DAY;
    if (gone >= R.DESERTS_D) return this.ends(v.kind === 'season' ? 'deserted' : 'walked');
    if (gone >= R.OVERDUE_D && !v.warned) {
      v.warned = true;
      v.regard -= 6;
      s.game.say(v.kind === 'season' ? `You are overdue. Your name has been called in the army of ${s.campaigns.name(v.realm)}, and somebody has written it down. In ${R.DESERTS_D - R.OVERDUE_D} days it will be desertion.` : `You are hired, and you are not there. In ${R.DESERTS_D - R.OVERDUE_D} days they will stop looking, and stop paying.`);
    }
  }

  /** One of an army struck by the wanderer (game/law/justice.ts). */
  struck(r: Resident): void {
    const x = this.armyOf(r);
    if (x && this.d.v && this.d.v.kind !== 'crown' && x.a.id === this.d.v.army) this.ends('out');
  }

  private ends(how: Ending, badly = false): void {
    const v = this.d.v, s = this.s;
    if (!v) return;
    const name = s.campaigns.name(v.realm), owed = this.owed(v), days = Math.round((this.now - v.since) / DAY), q = this.order();
    const led = this.army();
    // (Where they are is asked while they still serve.)
    if (v.band) s.warband.served(how === 'served' || how === 'peace' || how === 'broken');
    s.warband.release();
    s.command.ends(led);
    this.d.v = null;
    this.spoken = null;
    if (v.kind === 'job') {
      if (!badly) this.deed(v.realm, 'did a thing for its army', 4);
      return;
    }
    this.d.past.push({ realm: name, id: v.realm, rank: v.rank, days, how, t: this.now, ...(v.kind === 'hired' ? { hired: true as const } : {}) });
    if (this.d.past.length > 12) this.d.past.shift();
    if (q && how !== 'served') s.quests.close(q, 'overtaken', `you are no longer in the army of ${name}`);
    const paid = how === 'walked' || how === 'deserted' || how === 'out' ? 0 : owed;
    if (paid) {
      this.inv?.earn(paid);
      s.player?.changed();
    }
    const coin = paid ? ` There is ${moneyWords(paid)} owed to you, and, which surprises everyone, it is paid.` : '';
    switch (how) {
      case 'served':
      case 'peace':
      case 'broken':
        s.game.say(`${how === 'served' ? 'Your term is out.' : how === 'peace' ? 'The war is over, and so is the army.' : `There is no army of ${name} left to be in.`} You have your discharge, with a seal on it.${coin}`);
        this.deed(v.realm, how === 'served' ? 'served out a term in its army' : 'served in its army', 12 + 4 * v.rank);
        s.reputation.deed('warrior', 4 + 2 * v.rank, 3, { realm: this.realmRef(v.realm) });
        break;
      case 'relieved':
        this.deed(v.realm, 'had an army, and lost it again', -6);
        break;
      case 'bought':
        s.game.say(`You have bought your discharge.${coin}`);
        break;
      case 'walked':
        s.game.say(`You have walked out on ${name}, who were paying you. What you were owed stays where it is, and soldiers talk.`);
        this.deed(v.realm, 'walked out on a contract', -20);
        s.factions.book.deed({ id: 'trade:soldiers', kind: 'trade', name: 'soldiers' }, 'walked out on a contract', -15, this.now);
        break;
      case 'out':
        s.game.say(`You are turned out of the army of ${name}, without your pay. Someone takes the coat as well.`);
        this.deed(v.realm, 'was turned out of its army', -20);
        break;
      case 'deserted':
        s.desertion.runs(this.realmRef(v.realm), R.RANKS[v.rank].name);
        s.game.say(`You have deserted from the army of ${name}. Your name is posted in its towns, and its patrols have it. There are ways to clear it, and there is a rope. (Journal, Quests.)`);
        break;
    }
  }

  // ---- What is known of it ---------------------------------------------------------------------------------------

  /** For the journal's page of the war. */
  known(): { id: string; name: string; who: string; word: string; lines: string[] }[] {
    const v = this.d.v, s = this.s, out: ReturnType<Soldiering['known']> = [];
    if (v && v.kind !== 'job' && v.kind !== 'crown') {
      const a = this.army(), km = a ? Math.round(this.away(a)) : 0, left = Math.max(0, Math.ceil((v.until - this.now) / DAY));
      out.push({
        id: 'service', name: `Your service with ${s.campaigns.name(v.realm)}`, who: this.title(v), word: a ? `Under ${a.by}, ${s.campaigns.doing(a)}${km > 1 ? `, ${km} km from here` : ''}.` : '',
        lines: [
          `${left} ${left === 1 ? 'day' : 'days'} of it left. ${cap(moneyWords(this.weekly(v)))} a week; ${this.owed(v) ? `${moneyWords(this.owed(v))} owed to you` : 'nothing owed yet'}.`,
          this.order() ? 'You have orders, and need not be there till they are done.' : v.absent !== undefined ? 'You are away without leave.' : this.now < v.leave ? `You may be away for ${Math.max(1, Math.ceil((v.leave - this.now) / DAY))} more ${v.leave - this.now > DAY ? 'days' : 'day'}.` : 'You are expected to be with them.',
          ...(v.kind === 'season' ? [`${v.regard < 0 ? 'Your officers do not think much of you.' : v.regard < 12 ? 'Your officers know your name.' : v.regard < 30 ? 'Your officers think well of you.' : 'There are few your officers would sooner have.'} ${R.wanting(v.rank, v.merit, v.regard, this.skill('leadership'), this.fame()) ?? ''}`.trim()] : []),
        ],
      });
    }
    if (this.d.past.length) {
      const how: Record<Ending, string> = { relieved: 'were relieved of it', served: 'served your term', peace: 'served till the peace', bought: 'bought your discharge', broken: 'served till there was no army', walked: 'walked out on it', deserted: 'deserted', out: 'were turned out', job: '' };
      out.push({ id: 'served', name: 'Where you have served', who: `${this.d.past.length}`, word: '', lines: this.d.past.map((p) => `${cap(p.realm)}: ${p.hired ? 'hired' : R.RANKS[p.rank].name}, ${p.days} days; you ${how[p.how]}.`) });
    }
    return out;
  }

  /** For trying it out (game/testing.ts). */
  trial(what: string): string {
    const v = this.d.v, [a] = [...this.s.campaigns.d.armies].sort((x, y) => this.away(x) - this.away(y));
    if (what === 'camp') {
      const at = a && this.s.campaigns.camp(a);
      if (!at) return 'There is no camp near.';
      this.s.toLocalAt(at.lon, at.lat);
      return `The camp of ${this.s.campaigns.name(a.realm)}.`;
    }
    const w = this.s.warband;
    if (what === 'company') return w.trial(40);
    if (what === 'wagons') return ((w.b!.wagons!.due = this.now + DAY), (w.b!.wagons!.told = false), 'Tomorrow. (Shift+J.)');
    if (what === 'unpaid') return ((w.b!.paidTo = this.now - 70 * DAY), 'They are owed for ten weeks.');
    if (what === 'grudge') return ((w.d.grudges[0].next = this.now), 'They are on the road. (Out of doors, and out of town.)');
    if (/^(joins?|captain|marshal)$/.test(what)) {
      if (!a) return 'There is no army.';
      if (this.d.v) this.ends('bought');
      if (w.own() && what !== 'join' && what !== 'joins') return 'You have a company of your own.';
      this.signs(a, 'season');
      const k = (this.d.v!.rank = { join: 0, joins: 2, captain: R.CAPTAIN, marshal: R.MARSHAL }[what] ?? 0);
      Object.assign(this.d.v!, { merit: R.RANKS[k].merit, regard: R.RANKS[k].regard });
      this.trial('camp');
      this.raised(k);
      return `You are a ${R.RANKS[this.d.v!.rank].name} in the army of ${this.s.campaigns.name(a.realm)}, and in its camp.`;
    }
    if (what === 'storm') {
      const t = this.s.markets.nearestTown(...this.s.travel.party()), b = this.army()?.siege ? this.army() : t && this.s.campaigns.besieger(t.id);
      if (!b) return 'No town is besieged here.';
      this.s.campaigns.assault(b, 0);
      const on = !!this.s.campaigns.d.pending;
      this.s.battles.tick();
      return on ? 'To the walls.' : 'It was stormed, and you were not one of those in it: serve with those outside, or be within.';
    }
    if (!v) return 'You are in no army.';
    if (what === 'battle') {
      const mine = this.army();
      if (!mine || !this.there(mine.id)) return 'You are not with your army: go to its camp, with no order in hand.';
      if (!this.s.campaigns.clash(mine)) return 'It has nobody to fight.';
      this.s.battles.tick();
      return 'They are here.';
    }
    if (what === 'merit') {
      this.earns(40, 10);
      return `Deeds ${Math.round(v.merit)}, opinion ${v.regard}: ${this.title(v)}.`;
    }
    v.leave = 0;
    v.absent = this.now - (R.DESERTS_D - 1) * DAY;
    return 'You have been gone six days without leave.';
  }

  export(): SoldieringData | undefined {
    const d = this.d;
    if (!d.v && !d.past.length && !Object.keys(d.camps).length && !d.struck.length) return undefined;
    // (A job has no end to its leave, and a save has no word for that.)
    return JSON.parse(JSON.stringify({ ...d, v: d.v && { ...d.v, until: Math.min(d.v.until, 1e15), leave: Math.min(d.v.leave, 1e15) } })) as SoldieringData;
  }
  import(d: SoldieringData | undefined): void {
    this.folk.clear();
    this.spoken = null;
    this.d = d ? { v: d.v ?? null, past: d.past ?? [], camps: d.camps ?? {}, struck: d.struck ?? [] } : { v: null, past: [], camps: {}, struck: [] };
  }
}
