/**
 * Serving a great foe (docs/design/great-foes.md, Serving a great foe; rules/service.ts, its ranks and numbers; game/quests/tpl-service.ts,
 * its work). The service is kept with the one served (`Menace.serve`, game/story/menaces.ts).
 *
 * - **Taken on** by a captain or by him, at their fires: having asked in a town where a man would go (the notice nobody has signed), or
 *   yielded to his men on the road; else they go for a stranger as they go for anyone.
 * - **His work** is given at those fires and told of there. What is done is really done: he is the stronger for it. What is not done as told
 *   may be lied about, or found out.
 * - **What it costs:** the towns hear by what is seen, and the law with them; companions of good conscience take it as they take any cruelty.
 * - **Going behind his back:** selling what one knows, letting the town's spears in, a poisoned pot, a captain talked round, a knife at his
 *   table. Known for it, one is his enemy, and his men do not forget.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { check } from '../../actors/checks';
import { Inventory } from '../../actors/items/inventory';
import { makeItem } from '../../actors/items/item';
import { poisonous } from '../../rules/oils';
import { ASKED_D, BOTCHED, CAUGHT, COUNSEL_D, LEAST, LOST, NAMED, opensFor, ownMen, POT, QUIET, RANKS, rankOf, REST_D, SOLD_D, tableDc, TELLS, turnDc, WEEKS_KEPT, WORK } from '../../rules/service';
import { cap, cheb, DAY, kmBetween } from '../../util';
import type { PlacedPerson } from '../../worker/protocol';
import { isWatch } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import { someone } from '../quests/deeds';
import type { Quest, RoleRef } from '../quests/model';
import { TEMPLATE_BY_ID } from '../quests/templates';
import { fill, moneyWords } from '../quests/words';
import type { PlaySession } from '../session';
import type { Menace, MenaceCamp } from './menaces';

export interface Serve {
  trust: number;
  since: number;
  /** The highest rank told of; the pieces of work done; when the next may be had. */
  top: number;
  did: number;
  last?: string;
  free: number;
  /** When the share was last paid, food last given, he last sold, and his ear last had. */
  paid: number;
  fed?: number;
  sold?: number;
  heard?: number;
  /** What has been seen of it, and whether the towns have the name. */
  seen: number;
  named?: boolean;
  /** Given an office in the town he has taken. */
  office?: boolean;
  /** When word of a selling may come to him, and when the hold is opened to the town. */
  leaks?: number;
  opens?: number;
  over?: { t: number; how: 'left' | 'out' | 'betrayed' | 'ended' };
}
export interface Said { id: string; label: string; why: string | null }

const HIS = /^raid:(m\d+)(c0|c1|seat|:raid)/;
/** Those of a town who would hear a thing about him. */
const EARS = /councillor|reeve|mayor|magistrate|sheriff|bailiff|castellan|marshal|captain|knight/;

export class Service {
  /** The work a captain has spoken of, till it is taken up or the talk is over. */
  private spoken = new Map<string, Quest>();
  private asked = new Map<string, number>();

  constructor(private readonly s: PlaySession) {}

  private get now(): number {
    return this.s.game.time;
  }
  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }
  private roll(k: string): number {
    return mulberry32(hashString(`${this.s.o.settings.seed}#service#${k}`))();
  }

  // ---- Whose they are ---------------------------------------------------------------------------------

  /** The one served now, or null. */
  serving(m: Menace | null | undefined = this.s.menaces.active().find((x) => x.serve && !x.serve.over)): Menace | null {
    return m?.serve && !m.serve.over && !m.over ? m : null;
  }
  rank(m: Menace): number {
    return m.serve ? rankOf(m.serve.trust) : 0;
  }
  /** Whose man someone is, if he is a great foe's. */
  private hisOf(r: Resident): Menace | null {
    const m = this.s.menaces.by(HIS.exec(r.p.homeId)?.[1] ?? '');
    return m && !m.over ? m : null;
  }
  private campOf(m: Menace, r: Resident): MenaceCamp | undefined {
    return m.camps.find((c) => c.who.id === r.p.id && c.broken === undefined);
  }
  /** Whether his men let the wanderer by: one of their own, or one come to ask for work. */
  lets(r: Resident): boolean {
    const m = this.hisOf(r);
    return !!m && (!!this.serving(m) || this.expected(m));
  }
  /** Whether the robbers of the roads about the wanderer are his, and let one of theirs go by; or look out for one who sold him. */
  road(): number {
    const [lon, lat] = this.s.travel.party();
    for (const m of this.s.menaces.d.list) {
      if (m.over || m.step < 1 || kmBetween(lon, lat, m.town.lon, m.town.lat) > 35) continue;
      if (this.serving(m)) return 0;
      if (m.serve?.over?.how === 'betrayed') return 2;
    }
    return 1;
  }

  // ---- In talk ----------------------------------------------------------------------------------------

  /** What can be said to someone about it (game/town/conversation.ts). */
  options(r: Resident): Said[] {
    const m = this.hisOf(r);
    if (m) return this.withHis(m, r);
    if (r.p.age < 16 || r.p.template === 'bandit' || !this.s.justice.settlement()) return [];
    const out: Said[] = [], [lon, lat] = this.s.travel.party(), mine = this.serving();
    if (mine) {
      if (kmBetween(lon, lat, mine.town.lon, mine.town.lat) > 70 || !(isWatch(r) || EARS.test(r.p.trade.toLowerCase()))) return [];
      const v = mine.serve!, k = this.rank(mine), w = this.s.menaces.words(mine);
      out.push({ id: 'sv:sell', label: `I can tell you what ${w.by} means to do next. (${moneyWords(TELLS.pay(k))})`, why: v.sold !== undefined && this.now - v.sold < SOLD_D * DAY ? 'You have told them all you know, for now.' : null });
      if (k >= 1) out.push({ id: 'sv:open', label: `Bring your spears to ${w.his} hold, two nights from now. The gate will be open.`, why: v.opens !== undefined ? 'It is arranged.' : null });
      return out;
    }
    // (Before he shows himself, by the notice nobody has signed; after, he is known of.)
    for (const x of this.s.menaces.active()) {
      if (x.mine || x.serve || x.asked !== undefined || this.s.menaces.won(x) || kmBetween(lon, lat, x.town.lon, x.town.lat) > 70 || !(x.known || (x.step === 0 && x.read))) continue;
      out.push({ id: `sv:ask:${x.id}`, label: `Where would one go, who wanted work of ${x.who.by}?`, why: isWatch(r) ? 'It is not a thing to ask the watch.' : null });
    }
    return out;
  }
  private withHis(m: Menace, r: Resident): Said[] {
    const v = this.serving(m)?.serve, c = this.campOf(m, r), seat = c?.id === 'seat', out: Said[] = [], w = this.s.menaces.words(m), k = this.rank(m);
    const add = (id: string, label: string, why: string | null = null) => void out.push({ id: `sv:${id}`, label, why });
    if (r.fight?.foe === 'player' || r.plight) return out;
    if (!v) {
      if (c && m.serve?.over?.how !== 'betrayed') add('join', seat ? 'I hear you want men who can hold a spear.' : `I want work, with ${m.who.by}.`, this.serving() ? `You serve ${this.serving()!.who.by} already.` : m.serve?.over?.how === 'out' ? 'You were turned out. They have not forgotten.' : null);
      return out;
    }
    if (!c) {
      add('like', `What is it like, with ${m.who.by}?`);
      if (k >= 1) add('food', 'What is there to eat?', v.fed !== undefined && this.now - v.fed < DAY ? 'You have had yours today.' : null);
      if (k >= 1 && /seatw/.test(r.p.homeId)) {
        const pot = this.inv?.d.items.find(poisonous);
        if (pot) add('pot', 'Let me see to the pot tonight. (With what you carry in a bottle)');
      }
      return out;
    }
    const job = this.job(m), told = this.spoken.get(m.id);
    if (told?.state === 'offered') {
      add('take', 'I will see to it.');
      if (k >= 1 && !this.asked.has(m.id)) add('other', 'Give me something else.');
    } else add('work', seat ? 'What do you want done?' : `What does ${m.who.by} want done?`, job ? 'You have work of his in hand.' : this.now < v.free ? 'There is nothing until tomorrow.' : null);
    if (k >= 1) add('share', `I have come for my share.`, this.share(m) ? null : 'There is nothing in the box for you yet.');
    if (k >= 2) add('men', 'I want men for this.', !job ? 'You have no work in hand to take them to.' : this.s.company.list.some((x) => x.cause === job.id) ? 'You have your men.' : null);
    if (seat && k >= 3) {
      const why = v.heard !== undefined && this.now - v.heard < COUNSEL_D * DAY ? `${w.He} has heard enough advice for now.` : null, won = this.s.menaces.won(m);
      if (!won) {
        add('spare', 'Leave the villages be a while. Burnt barns pay no tithe.', why ?? (m.raidAt === Infinity ? `${w.He} has not begun on them.` : null));
        for (const x of this.s.menaces.villages(m).slice(0, 3)) if (m.raidAt !== Infinity && m.want !== x.id) add(`next:${x.id}`, `If it must be one, let it be ${x.name}.`, why);
        add('wait', 'Wait. You are not ready.', why);
        add('march', m.step === 4 ? `Take ${m.town.name} now, before they are ready.` : 'Why wait? Go on now.', why);
      }
    }
    if (k >= 2 && !seat) add('turn', `You could do better than ${m.who.by}. We both could.`);
    if (k >= 1 && seat) add('table', `Sit down at ${w.his} table, with a knife in your sleeve`);
    add('leave', k ? `I am done with this. (They do not let the sworn go)` : 'I am done with this.');
    return out;
  }

  /** What was chosen, and what they say to it. */
  choose(r: Resident, id: string): string {
    const o = this.options(r).find((x) => x.id === id);
    if (!o || o.why) return 'Not now.';
    const what = id.slice(3), here = this.hisOf(r), s = this.s;
    if (what.startsWith('ask:')) return this.asks(s.menaces.by(what.slice(4))!, r);
    const m = (here ?? this.serving())!, v = m.serve!, w = s.menaces.words(m), c = this.campOf(m, r), say = (t: string) => cap(fill(t, w));
    switch (what) {
      case 'sell': return this.sells(m);
      case 'open':
        v.opens = this.now + 2 * DAY;
        return `The gate. Two nights. If this is a trick, you will hang next to ${w.him}, and there will be room.`;
      case 'join': return this.join(m, c!);
      case 'like': return say(['He pays on the day he says. That is more than the last three.', 'You eat, and you do not ask. After a month you do not want to ask.', '{by} knows every man\'s name here. I am still deciding if I like that.', 'It is a farm, with worse neighbours.'].map((t) => (m.who.female ? t.replace(/^He /, 'She ') : t))[Math.floor(this.now / DAY + hashString(r.p.id)) % 4]);
      case 'food':
        v.fed = this.now;
        for (const d of ['bread', 'smoked_meat']) this.gives(d);
        return 'What there is. Do not ask which village.';
      case 'pot': return this.pot(m);
      case 'other':
        this.asked.set(m.id, this.now);
        this.spoken.delete(m.id);
        return this.speaks(m, c!, 1);
      case 'work': return this.speaks(m, c!, 0);
      case 'take': {
        const q = this.spoken.get(m.id)!;
        this.spoken.delete(m.id);
        this.asked.delete(m.id);
        s.game.say(s.quests.take(q));
        return 'Good. Come back here when it is done.';
      }
      case 'share': {
        const n = this.share(m);
        v.paid = this.now;
        this.inv?.earn(n);
        s.player?.changed();
        return `${cap(moneyWords(n))}. Count it here, not outside.`;
      }
      case 'men': return this.men(m, r);
      case 'spare':
        v.heard = this.now;
        m.raidAt = Math.max(m.raidAt, this.now) + 10 * DAY;
        return 'Ten days. Then I want to see what is in the barns.';
      case 'wait':
        v.heard = this.now;
        m.next += 7 * DAY;
        m.strength = Math.min(100, m.strength + 3);
        return 'I do not like waiting. But I have buried several who did not.';
      case 'march':
        v.heard = this.now;
        m.next = Math.min(m.next, this.now + DAY);
        return 'Tomorrow, then. I was only waiting for somebody else to say it.';
      case 'turn': return this.turns(m, c!, r);
      case 'table': return this.table(m, r);
      case 'leave':
        if (this.rank(m)) {
          this.over(m, 'betrayed', `They look at each other. Nobody sworn to ${m.who.by} has left before, and it seems nobody is going to.`);
          return 'No. You are not.';
        }
        this.over(m, 'left', `You are no longer ${m.who.by}'s man.`);
        return 'Go, then. You were never here. Nor were we.';
    }
    if (what.startsWith('next:')) {
      v.heard = this.now;
      m.want = what.slice(5);
      return 'As good as any. They will wonder who told me.';
    }
    return 'Not now.';
  }
  private gives(def: string): void {
    this.inv?.stow(makeItem(def));
    this.s.player?.changed();
  }

  // ---- Taken on ---------------------------------------------------------------------------------------

  /** Asked of someone in a town: they know, and would sooner not. */
  private asks(m: Menace, r: Resident): string {
    const c = m.camps.find((x) => x.id === 'c0' && x.broken === undefined) ?? m.camps.find((x) => x.id === 'c1' && x.broken === undefined) ?? m.camps[0];
    m.asked = this.now;
    m.known = c.known = true;
    this.s.people.opinions.add(r.p.id, r.p.name, `asked after ${m.who.by}`, -4, this.now, 30);
    this.s.game.say(`His men will let you come up to their fire, for some days, if you do not come with a weapon out. (${cap(c.name)} is on the travel map's list.)`.replace(/^His/, m.who.female ? 'Her' : 'His'));
    return `You did not hear it from me. ${cap(this.s.menaces.where(m.id, c.id).split('. (')[0])}. Ask for ${c.who.given}. Say it was the notice.`;
  }
  /** The wanderer has thrown up their hands to his men: they will hear one who asks for work (game/combat/fights.ts, `yieldUp`). */
  yielded(): void {
    for (const r of this.s.people.everyone()) {
      const m = r.fight?.foe === 'player' ? this.hisOf(r) : null;
      if (!m || m.serve || this.lets(r)) continue;
      m.asked = this.now;
      m.known = true;
      this.s.game.say(`"${cap(m.who.by)} is always short of people with the sense to stop," says one of them. They will let you speak to their captain, when they have been through your pockets.`);
      return;
    }
  }
  private join(m: Menace, c: MenaceCamp): string {
    const back = m.serve?.over ? m.serve : undefined;
    m.serve = { trust: back ? Math.min(10, back.trust) : 0, since: this.now, top: 0, did: back?.did ?? 0, free: this.now, paid: this.now, seen: back?.seen ?? 0, ...(back?.named ? { named: true } : {}) };
    m.known = true;
    this.s.game.say(`You serve ${m.who.name}, called ${m.who.by}, as a hired sword. (Journal, Great foes.)`);
    this.s.company.mind.saw('crime');
    return c.id === 'seat' ? 'Everyone who comes here can hold a spear. I want to see if you can hold your tongue. We will start with something small.' : `Can you count? Good. The last one could not. You are paid when a thing is done, and not before. ${cap(m.who.by)} does not need to know your name yet.`;
  }

  // ---- His work ---------------------------------------------------------------------------------------

  /** The work of his the wanderer has in hand. */
  job(m: Menace): Quest | undefined {
    return this.s.quests.active().find((q) => q.words.menace === m.id && q.template in WORK);
  }
  private speaks(m: Menace, c: MenaceCamp, n: number): string {
    const q = this.make(m, c, n);
    if (!q) return 'Nothing, today. Sit down. Somebody will want something by tomorrow.';
    this.spoken.set(m.id, q);
    return `${q.text} There is ${moneyWords(q.reward.copper)} in it.`;
  }
  /** A piece of work from one of them: by the rank, the step he is at, and the count of those done. */
  private make(m: Menace, c: MenaceCamp, n: number): Quest | null {
    const s = this.s, v = m.serve!, k = this.rank(m), country = s.quests.countryOf(m.town.id);
    if (!country) return null;
    const r = mulberry32(hashString(`${s.o.settings.seed}#${m.id}#work#${v.did}#${n}#${Math.floor(this.now / (3 * DAY))}`));
    const list = Object.entries(WORK).filter(([, x]) => k >= x.rank && m.step >= x.steps[0] && m.step <= x.steps[1]).map(([id]) => ({ id, u: r() * (id === v.last ? 0.3 : 1) + (id === 'sv_gate' ? 1 : 0) })).sort((a, b) => b.u - a.u);
    // (The next best, for one who asked for something else.)
    const from = n ? [...list.slice(n), ...list.slice(0, n)] : list;
    const site = (t: { id: string; name: string; lon: number; lat: number }): RoleRef => ({ kind: 'site', id: t.id, name: t.name, siteId: t.id, siteName: t.name, lon: t.lon, lat: t.lat });
    const pick = <T>(xs: T[]): T | undefined => xs[Math.floor(r() * xs.length)];
    const village = pick(s.menaces.villages(m).slice(0, 5)), far = pick(country.towns.filter((t) => t.id !== m.town.id && /town|city/.test(t.tier) && t.km <= 70)) ?? pick(country.towns.filter((t) => t.id !== village?.id)) ?? village;
    const giver: RoleRef = { kind: 'person', id: c.who.id, name: c.id === 'seat' ? 'outlaw chief' : 'outlaw captain', given: c.who.given, means: 'middling', siteId: null, siteName: c.name, lon: c.lon, lat: c.lat };
    const w = s.menaces.words(m);
    for (const { id } of from) {
      const to = id === 'sv_gate' || (id === 'sv_hunter' && !s.menaces.won(m)) ? m.town : far;
      const roles = { ...(village ? { village: site(village) } : {}), ...(to ? { to: site(to) } : {}) };
      const q = s.quests.make(TEMPLATE_BY_ID.get(id)!, giver, country, hashString(`${m.id}#${id}#${v.did}#${n}`), { lon: c.lon, lat: c.lat }, { roles, words: { menace: m.id, foe: m.who.name, foeTown: m.town.name, by: m.who.by, he: w.he, his: w.his, him: w.him, He: w.He } });
      if (!q) continue;
      q.reward.copper = Math.round(q.reward.copper * (1 + 0.25 * k));
      return q;
    }
    return null;
  }
  /** A piece of his work is over, and told of (game/quests.ts, `end`). */
  done(q: Quest): void {
    const m = this.s.menaces.by(q.words.menace), x = WORK[q.template], v = this.serving(m)?.serve;
    if (!m || !x || !v) return;
    const s = this.s, ways = q.parts.map((p) => p.outcome ?? ''), any = (re: RegExp) => ways.some((o) => re.test(o)), w = s.menaces.words(m), town = { id: m.town.id, name: m.town.name };
    v.did++;
    v.last = q.template;
    v.free = this.now + REST_D * DAY;
    const quiet = any(QUIET) || any(CAUGHT), warned = ways.includes('warn'), place = q.roles.village ?? q.roles.to;
    // What was really done, whatever was said of it.
    if (warned && place) {
      if (q.template === 'sv_hunter') {
        m.tryAt = Math.min(m.tryAt, this.now + DAY);
        m.told = true;
      } else if (q.template === 'sv_gate') m.trap = true;
      s.law.deed({ id: place.id, name: place.name }, 'came as an enemy, and was not one', 25, this.now);
      s.company.mind.saw('mercy');
    }
    if (any(CAUGHT)) {
      s.game.say(`${cap(w.by)} hears what you did, and what you did not. It costs you.`);
      return this.trusts(m, -LOST.caught);
    }
    if (any(BOTCHED)) {
      s.game.say('It is not held against you. It is remembered.');
      return this.trusts(m, -LOST.botched);
    }
    if (!quiet || ways.includes('skim') || ways.includes('short')) {
      m.strength = Math.min(100, m.strength + x.strength * (ways.includes('short') ? 0.5 : 1));
      if (q.template === 'sv_tithe' || q.template === 'sv_talker') {
        if (place) s.law.deed({ id: place.id, name: place.name }, `came for ${w.by}`, ways.includes('short') ? -8 : -25, this.now);
        s.company.mind.saw(ways.includes('short') ? 'crime' : 'cruelty');
      } else s.company.mind.saw('crime');
      if (q.template === 'sv_hunter') {
        m.tryAt = Math.max(m.tryAt === Infinity ? 0 : m.tryAt, this.now) + 14 * DAY;
        for (const j of [...s.rivals.d.jobs]) if (j.menace === m.id && !j.mine && j.state !== 'over') s.rivals.drop(j);
      } else if (q.template === 'sv_gate') {
        m.gate = true;
        m.next = Math.min(m.next, this.now + DAY);
      }
      this.sees(m, x.seen, place ? { id: place.id, name: place.name } : town);
    }
    this.trusts(m, quiet ? Math.round(x.trust * 0.7) : x.trust);
  }
  /** Work of his let go, or lost, or run out of time (game/quests.ts). */
  failed(q: Quest): void {
    const m = this.serving(this.s.menaces.by(q.words.menace ?? ''));
    if (!m || !(q.template in WORK)) return;
    m.serve!.free = this.now + REST_D * DAY;
    m.serve!.did++;
    this.trusts(m, -LOST.failed);
  }
  /** Something done against him, by one in his pay (game/story/menaces.ts, `helped`). */
  against(m: Menace): void {
    if (!this.serving(m) || this.roll(`${m.id}#against#${Math.floor(this.now)}`) > 0.5) return;
    this.s.game.say(`${cap(m.who.by)} has heard whose work you have been doing in ${m.town.name}.`);
    this.trusts(m, -LOST.against);
  }
  private trusts(m: Menace, by: number): void {
    const v = m.serve!, w = this.s.menaces.words(m);
    v.trust = Math.min(100, v.trust + by);
    if (v.trust < LEAST) return this.over(m, v.top ? 'betrayed' : 'out', v.top ? `${cap(w.by)} is not a patient ${m.who.female ? 'woman' : 'man'}. You are to be killed, if anyone sees you.` : `You are turned out. ${cap(w.by)} has no more use for you.`);
    const k = rankOf(v.trust);
    if (k > v.top) {
      v.top = k;
      this.s.game.say(`${cap(fill(RANKS[k].told, w))} (You are ${m.who.by}'s ${RANKS[k].name}.)`);
      // One of them is told where he sleeps.
      this.s.menaces.reveal(m.id, 'seat');
    }
  }
  /** What the towns have seen of it: a name for it there, and in time the law with it. */
  private sees(m: Menace, n: number, place: { id: string; name: string }): void {
    const v = m.serve!, s = this.s, town = { id: m.town.id, name: m.town.name };
    if (!n) return;
    v.seen += n;
    s.reputation.deed('villainy', 2 * n, n, s.reputation.scopeOf(place.id), undefined, `came to ${place.name} for ${m.who.by}`);
    if (v.named || v.seen < NAMED) return;
    v.named = true;
    s.law.crime(town, 'outlawry', `the people about ${town.name}`, 3, this.now, 100);
    s.game.say(`It is known now, in ${town.name}, whose man you are. The law there wants a word with you.`);
  }

  // ---- What it brings ---------------------------------------------------------------------------------

  /** A share of the tolls, by the rank, the weeks since the last, and what there is to share. */
  share(m: Menace): number {
    const v = m.serve!, weeks = Math.min(WEEKS_KEPT, Math.floor((this.now - v.paid) / (7 * DAY)));
    return m.step < 1 ? 0 : Math.round(RANKS[this.rank(m)].share * weeks * (0.5 + m.strength / 120) * (this.s.menaces.won(m) ? 2 : 1));
  }
  /** A captain's own men, for the work in hand: they go home when it is over. */
  private men(m: Menace, r: Resident): string {
    const s = this.s, q = this.job(m)!, n = ownMen(m.strength), key = `${m.id}own${q.id}`;
    let got = 0;
    for (let i = 0; i < n; i++) {
      // (On the wanderer's side, and not robbers of whoever they meet.)
      const p: PlacedPerson = { ...someone({ s }, key, 'man', i, 'spearman', { x: r.x, y: r.y, z: r.z }), skill: 40, culture: m.who.ci };
      const x = s.people.bring(p, s.game, { x: r.x, y: r.y, z: r.z }, 1, 5, () => s.game.dice.random());
      if (!x) continue;
      const inv = x.actor.get(Inventory);
      if (inv && !inv.held('right')) inv.put(makeItem('spear', { quality: 'common' }), { at: 'hand', hand: 'right' });
      s.company.ally(x, q.id);
      got++;
    }
    return got ? `Take these. There are ${got} of them. I will want most of them back.` : 'There is nobody to spare. Ask again.';
  }

  // ---- Behind his back --------------------------------------------------------------------------------

  private sells(m: Menace): string {
    const v = m.serve!, k = this.rank(m), s = this.s, pay = TELLS.pay(k), job = this.job(m), letter = job?.template === 'sv_letter' ? this.inv?.d.items.find((i) => i.quest === job.id) : undefined;
    v.sold = this.now;
    v.leaks = this.now + (1 + this.roll(`${m.id}#leak#${v.did}`)) * DAY;
    this.inv?.earn(pay + (letter ? 40 : 0));
    s.player?.changed();
    s.law.deed({ id: m.town.id, name: m.town.name }, `told them of ${m.who.by}`, 15, this.now);
    // (One who tells the town what it needs to know is let off what it knows of them.)
    s.law.pardon('outlawry');
    m.strength = Math.max(1, m.strength - TELLS.blow(k) - (letter ? 6 : 0));
    m.next += (2 + k) * DAY;
    if (letter) {
      this.inv!.drop(letter.uid);
      s.quests.close(job!, 'failed', `the letter is on a table in ${s.justice.settlement()?.name ?? m.town.name}`);
    }
    return `${letter ? 'His own hand. Well, well. ' : ''}This is worth something. Here. And you were never in this room, for both our sakes.`.replace(/^His/, m.who.female ? 'Her' : 'His');
  }
  /** Each day: word of what was sold comes to him or does not; the hold is opened; the pay of one who has a town. */
  tick(now: number): void {
    for (const m of this.s.menaces.active()) {
      const v = m.serve;
      if (!v || v.over) continue;
      if (v.leaks !== undefined && now >= v.leaks) {
        v.leaks = undefined;
        if (this.roll(`${m.id}#heard#${Math.floor(v.sold ?? 0)}`) < TELLS.heard(this.rank(m))) {
          this.over(m, 'betrayed', `Somebody in ${m.town.name} talks for money, as you do. ${cap(m.who.by)} knows what you sold, and to whom.`);
          continue;
        }
      }
      if (v.opens !== undefined && now >= v.opens) this.opened(m);
      // The town is his, and those nearest to him have their part of it: its law asks nothing more of them.
      if (!m.over && !v.over && !v.office && this.s.menaces.won(m) && this.rank(m) >= 2) {
        v.office = true;
        this.s.law.pardon('outlawry');
        this.s.game.say(`${cap(m.who.by)} has made you ${this.rank(m) > 2 ? 'reeve' : 'captain of the gate'} of ${m.town.name}. There is a chain that goes with it, and the last man's name is still on it. (Your share is twice what it was.)`);
      }
    }
  }
  private opened(m: Menace): void {
    const s = this.s, v = m.serve!, k = this.rank(m);
    v.opens = undefined;
    if (this.roll(`${m.id}#open#${v.did}`) < opensFor(k, m.strength)) {
      s.game.say(`The gate of the hold was open, as you said, and ${m.town.name}'s spears were through it before the dogs woke.`);
      s.law.pardon('outlawry');
      return s.menaces.end(m, 'you');
    }
    m.strength = Math.max(1, m.strength - 22);
    m.next += 6 * DAY;
    this.over(m, 'betrayed', `${m.town.name}'s spears came to the open gate of the hold, and it was not enough. ${cap(m.who.by)} has fewer men this morning, and knows who opened it.`);
  }
  private pot(m: Menace): string {
    const s = this.s, pot = this.inv?.d.items.find(poisonous);
    if (!pot || !s.player) return 'What would you put in it?';
    if (pot.qty > 1) pot.qty--;
    else this.inv!.drop(pot.uid);
    s.player.changed();
    const ok = check(s.player, 'sleight', { difficulty: 45, now: this.now }).ok;
    s.reputation.deed('villainy', 6, ok ? 0 : 2);
    s.company.mind.saw('murder', 0.5);
    if (!ok) {
      this.over(m, 'betrayed', 'He watches your hands, and then he looks at the bottle in one of them.');
      return 'What is that? WHAT IS THAT?';
    }
    m.strength = Math.max(1, m.strength - POT[0]);
    m.next += POT[1] * DAY;
    s.game.say('By midnight there is nobody at the hold who can stand. By morning there are several who never will again. They blame the pork.');
    return 'That is good of you. Nobody else ever offers.';
  }
  private turns(m: Menace, c: MenaceCamp, r: Resident): string {
    const s = this.s;
    if (!s.player || !check(s.player, 'persuasion', { difficulty: turnDc(this.rank(m)), now: this.now }).ok) {
      this.over(m, 'betrayed', `${c.who.given} thinks about it for as long as it takes to draw a knife.`);
      return `I will tell ${m.who.female ? 'her' : 'him'} you said so.`;
    }
    c.broken = this.now;
    r.gone = true;
    s.menaces.hurt(m, 'lieutenant');
    s.game.say(`${c.who.name} is gone before dark, and most of the camp too. Nobody can say why, and nobody asks you.`);
    return 'I have been thinking the same since the spring. Say nothing. I will be over the hills by morning.';
  }
  private table(m: Menace, r: Resident): string {
    const s = this.s, k = this.rank(m);
    if (s.player && check(s.player, 'sleight', { difficulty: tableDc(k), now: this.now }).ok) {
      s.game.say(`${cap(m.who.by)} is telling a story about a horse. You never hear the end of it, and neither does ${m.who.female ? 'she' : 'he'}.`);
      r.harmedBy = 'player';
      s.people.kill(r);
      return '...';
    }
    this.over(m, 'betrayed', `${cap(m.who.by)} catches your wrist without looking down, and finishes the sentence.`);
    return 'They always choose the soup. Take this one outside.';
  }

  /** One of his struck or killed by the wanderer, with others of them there to see it, or alive to tell. */
  struck(r: Resident, dead = false): void {
    const m = this.hisOf(r);
    if (!m || (!this.serving(m) && m.asked === undefined)) return;
    const g = this.s.game;
    const saw = [...this.s.people.everyone()].some((o) => (o === r ? !dead : o.present && !o.plight && o.where !== 'asleep' && o.z === g.z && this.hisOf(o) === m && cheb(o, g.px, g.py) <= 25));
    if (!saw) return;
    m.asked = undefined;
    if (this.serving(m)) this.over(m, 'betrayed', `You have drawn on ${m.who.by}'s own. There is no talking your way back from that.`);
  }

  /** The service is over, one way or another. */
  over(m: Menace, how: NonNullable<Serve['over']>['how'], said: string): void {
    const v = m.serve;
    if (!v || v.over) return;
    const q = this.job(m);
    v.over = { t: this.now, how };
    v.opens = v.leaks = undefined;
    m.asked = undefined;
    this.spoken.delete(m.id);
    if (q) this.s.quests.close(q, 'failed', `you are no longer ${m.who.by}'s`);
    this.s.game.say(said);
  }

  /** The journal's words for it. */
  lines(m: Menace): string[] {
    const v = m.serve, w = this.s.menaces.words(m);
    if (!v) return this.expected(m) ? [`${w.He} is said to pay well. ${w.His} men will let you come and ask.`] : [];
    if (v.over) return [v.over.how === 'betrayed' ? `You served ${w.him}, and are known to have betrayed ${w.him}. ${w.His} men have orders about you.` : `You served ${w.him} for a time.`];
    const k = this.rank(m), next = RANKS[k + 1];
    return [`You serve ${w.him}, as ${w.his} ${RANKS[k].name}. ${v.trust < 0 ? 'You are not trusted.' : !next ? 'There is nobody trusted more.' : v.trust - RANKS[k].at >= (next.at - RANKS[k].at) / 2 ? 'You are well thought of.' : 'You have still to show what you are worth.'}${v.office ? ` You have an office in ${m.town.name}.` : v.named ? ' The towns know it.' : ''}`];
  }
  private expected(m: Menace): boolean {
    return m.asked !== undefined && this.now - m.asked < ASKED_D * DAY;
  }
}
