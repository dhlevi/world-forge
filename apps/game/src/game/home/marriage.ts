/**
 * The wanderer's marriage (docs/design/values.md, stage 2; rules/marriage.ts, its numbers), and how one comes to it.
 *
 * - **Courting:** anyone grown, not wed already and not vowed to a faith's house, who could be drawn to the wanderer. An hour's talk, a walk of an
 *   evening, a gift: each warms them, the more if they are drawn to the wanderer and hold to the same things. Asked too soon, they say so.
 * - **Married,** they have a day and a trade of their own, at their own home or at a homestead of the wanderer's with a house on it, which they look
 *   after. They can be asked to come along (game/party/party.ts), and need not say yes.
 * - **Strain:** days apart, an empty jar, holding to different things, and what the wanderer does, by what they make of it (rules/values.ts). Evenings
 *   at home, gifts, and a promise kept ease it. Much of it, and there are quarrels; then they say so; then they go.
 * - **Others.** One left alone too long who is not very true may find somebody. The wanderer may too, and may be found out.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { personName } from '@worldforge/core/lore/names';
import { check, DC } from '../../actors/checks';
import { Identity, Mood, moneyText } from '../../actors/components';
import { Inventory } from '../../actors/items/inventory';
import { BUILDINGS } from '../../rules/homestead';
import { EVENING } from '../../rules/children';
import * as M from '../../rules/marriage';
import { feeling, LINE, valuesOf, type Seen, type Values } from '../../rules/values';
import { cheb, DAY, kmBetween } from '../../util';
import type { PlacedPerson, PlanStop, Spot } from '../../worker/protocol';
import type { Resident } from '../../world/population';
import type { PlaySession } from '../session';
import type { BuildPlan } from './homestead';

export interface Suit {
  name: string;
  warm: number;
  /** When last courted, in each way; and last asked, and refused. */
  last: number;
  talked?: number;
  walked?: number;
  gave?: number;
  asked?: number;
  promised?: boolean;
}
export interface Spouse {
  p: PlacedPerson;
  since: number;
  /** The homestead they live at, and when they get there (none: their own home). */
  stead?: string;
  there?: number;
  strain: number;
  /** What has weighed most, lately. */
  over: Partial<Record<M.Over, number>>;
  seen: number;
  jar: number;
  wrote?: number;
  told?: number;
  warned?: boolean;
  eve?: number;
  gave?: number;
  sorry?: number;
  /** The wanderer's word, to be home by then. */
  promise?: number;
  /** Somebody else of theirs; whether the wanderer has had cause to wonder; and the wanderer's own, and whether it is known. */
  other?: { name: string; clue?: boolean; known?: boolean };
  strayed?: { t: number; known?: boolean };
  /** They live apart, since. */
  apart?: number;
}
export interface MarriageSave {
  suits?: Record<string, Suit>;
  spouse?: Spouse;
  past?: { name: string; how: 'died' | 'parted'; t: number }[];
}
interface Option { id: string; label: string; why: string | null }
const NEAR = 130, TOGETHER = 40;
const VOWED = /monk|nun|friar|abbot|abbess|prior/;

export class Marriage {
  suits: Record<string, Suit> = {};
  spouse: Spouse | null = null;
  past: NonNullable<MarriageSave['past']> = [];
  private day = -1;
  /** Whom it is being talked of with, and whether they are to be asked if it is meant. */
  private open: string | null = null;
  private sure = false;
  private made: { day: number; at: string; p: PlacedPerson } | null = null;

  constructor(private readonly s: PlaySession) {}

  private get now(): number {
    return this.s.game.time;
  }
  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }
  private get hour(): number {
    return (this.now % DAY) / 3600;
  }
  private rnd(key: string): () => number {
    return mulberry32(hashString(`${this.s.o.settings.seed}#wed#${key}`));
  }
  private values(p: PlacedPerson): Values {
    return valuesOf(p, this.s.company.of(p.id)?.drift);
  }
  private alike(p: PlacedPerson): number {
    return M.alike(this.values(p), this.s.conscience.now.v);
  }
  private regard(id: string): number {
    return this.s.people.opinions.of(id, this.now);
  }
  private spend(h: number): void {
    this.s.advance(h * 3600);
  }
  is(id: string): boolean {
    return this.spouse?.p.id === id;
  }
  near(): boolean {
    return !!this.spouse && !this.spouse.apart && this.together(this.spouse);
  }
  ageOf(x: Spouse): number {
    return x.p.age + Math.floor((this.now - x.since) / (365 * DAY));
  }
  /** A child born to them, or given up (game/home/children.ts). */
  child(near: boolean, weigh = 0): void {
    const x = this.spouse;
    if (!x) return;
    if (weigh) this.weighs(x, 'deeds', weigh);
    else if (near) this.eases(x, -12);
    else this.weighs(x, 'away', 8);
  }
  /** They are with the wanderer: of the company, or near by. */
  private together(x: Spouse): boolean {
    if (this.s.passing) return !this.s.state.dead;
    const r = this.s.people.person(x.p.id), g = this.s.game;
    return this.s.company.following().some((c) => c.p.id === x.p.id) || (this.s.state.mode === 'local' && !!r?.present && r.z === g.z && cheb(r, g.px, g.py) <= TOGETHER);
  }

  // ---- Whom ---------------------------------------------------------------------------------------------------

  /** Whether one could be courted at all. */
  free(r: Resident): boolean {
    const p = r.p, me = this.s.player?.get(Identity)?.ageAt(this.now) ?? 0;
    if (!this.s.attraction.on || me < 18 || p.age < 18 || p.wed || this.is(p.id) || this.s.children.has(p.id) || p.template === 'bandit' || p.homeId.startsWith('war:') || VOWED.test(p.trade) || /^(parent|sibling|feud)$/.test(p.tie ?? '') || this.s.fey.isFey(p.id)) return false;
    return this.s.attraction.couldBe(r);
  }
  private suit(r: Resident): Suit {
    return (this.suits[r.p.id] ??= { name: r.p.name, warm: r.p.tie === 'love' ? 60 : 0, last: this.now });
  }
  private warms(r: Resident, by: number): void {
    const x = this.suit(r), v = this.s.attraction.toWanderer(r).v;
    x.last = this.now;
    x.warm = Math.max(0, Math.min(100, x.warm + by + (by > 0 ? M.WARM.drawn * v * 0.6 + M.WARM.alike * (this.alike(r.p) - 0.5) : 0)));
    if (this.spouse && !this.spouse.apart) this.strays();
  }
  /** What a rich house asks of one who would marry into it: a name, a standing, or a great deal of coin. */
  private fit(p: PlacedPerson): boolean {
    if (p.means !== 'rich') return true;
    const known = this.s.reputation.knownAll(), st = this.s.player?.get(Identity)?.d.standing;
    return !!this.s.crown.d || st === 'noble' || st === 'minor' || Math.max(known.hero, known.warrior, known.trader, known.academic) >= 40 || (this.inv?.money() ?? 0) >= 2000;
  }

  // ---- In talk ------------------------------------------------------------------------------------------------

  options(r: Resident): Option[] {
    const id = r.p.id;
    if (this.open !== id) {
      if (this.is(id)) return [{ id: 'mr:open', label: 'About the two of us.', why: null }];
      return this.free(r) && (this.suits[id] || this.regard(id) >= 5) ? [{ id: 'mr:open', label: this.suits[id] ? 'Stay with them a while. (Courting)' : 'Say something that is not about the weather. (Courting)', why: null }] : [];
    }
    return [...(this.is(id) ? this.wedded(r) : this.courting(r)), { id: 'mr:close', label: 'About something else.', why: null }];
  }
  private gifts(last: number | undefined): Option[] {
    return this.s.company.goods().slice(0, 4).map((x) => ({ id: `mr:gift:${x.item.uid}`, label: `Give them: ${x.name}`, why: this.now - (last ?? -1e9) < 2 * DAY ? 'They have had something from you already. Leave it a day or two.' : null }));
  }
  private courting(r: Resident): Option[] {
    const x = this.suit(r), day = Math.floor(this.now / DAY), h = this.hour;
    if (x.promised) return [{ id: 'mr:wed', label: `Let us be married. (${moneyText(M.WED_FEE)})`, why: this.spouse ? 'You are married already.' : !this.s.justice.settlement() ? 'A wedding wants a town, and somebody to throw things.' : h < 8 || h > 18 ? 'Not at this hour.' : (this.inv?.money() ?? 0) < M.WED_FEE ? 'You have not the coin for the cakes.' : null }, { id: 'mr:jilt', label: 'I cannot marry you.', why: null }];
    return [
      { id: 'mr:talk', label: 'Talk with them, of nothing much (an hour; Persuasion)', why: x.talked === day ? 'You have talked today.' : null },
      { id: 'mr:walk', label: 'Ask them to walk with you (two hours)', why: h < 16 || h > 21 ? 'Of an evening, when the work is done.' : x.walked !== undefined && day - x.walked < 2 ? 'You walked only lately.' : x.warm < 10 ? 'They hardly know you.' : null },
      ...this.gifts(x.gave),
      { id: 'mr:ask', label: 'Ask them to marry you', why: this.spouse ? 'You are married already.' : x.warm < 25 ? 'They would think you were ill.' : this.now - (x.asked ?? -1e9) < M.ASKS.again * DAY ? 'You have asked. Give it time.' : null },
    ];
  }
  private wedded(r: Resident): Option[] {
    const x = this.spouse!, money = this.inv?.money() ?? 0, day = Math.floor(this.now / DAY), out: Option[] = [], with_ = this.s.company.of(r.p.id);
    if (this.sure) return [{ id: 'mr:partsure', label: 'Yes. It is over.', why: null }];
    if (x.apart) return [
      { id: 'mr:back', label: 'Come back. (Persuasion)', why: this.now - x.apart < M.BACK_D * DAY ? 'They will not talk about it yet.' : this.now - (x.sorry ?? -1e9) < M.SORRY_D * DAY ? 'You have asked. They are thinking.' : null }, { id: 'mr:partsure', label: 'Then let it be over.', why: null },
    ];
    out.push({ id: 'mr:how', label: 'How are we?', why: null });
    out.push({ id: 'mr:eve', label: 'Stay in with them for the evening (three hours)', why: this.hour < 15 || this.hour > 21 ? 'Of an evening.' : x.eve === day ? 'You are doing that.' : null });
    out.push(...this.gifts(x.gave).slice(0, 3));
    if (x.strain >= 25) out.push({ id: 'mr:sorry', label: 'I am sorry. (Persuasion)', why: this.now - (x.sorry ?? -1e9) < M.SORRY_D * DAY ? 'You said so. It wants more than saying.' : null });
    if (x.strayed && !x.strayed.known) out.push({ id: 'mr:own', label: 'There is something I have to tell you.', why: null });
    if (x.other?.clue && !x.other.known) out.push({ id: 'mr:who', label: 'Whose cup is that?', why: null });
    if (x.other?.known) out.push({ id: 'mr:forgive', label: 'Let us say no more about it.', why: null });
    if (!with_) {
      out.push({ id: 'mr:come', label: 'Come with me on the road.', why: this.whyNotCome(r) });
      if (x.promise === undefined) out.push({ id: 'mr:promise', label: `I have to go. I will be home within ${M.PROMISE_D} days.`, why: null });
      for (const h of this.s.homesteads.list) if (h.id !== x.stead) out.push({ id: `mr:live:${h.id}`, label: `Come and live at ${h.name}.`, why: this.house(h.id) ? null : 'There is no house there, or no bed in it.' });
      if (x.stead) out.push({ id: 'mr:live:', label: 'Go and live at your old home again.', why: null });
      out.push({ id: 'mr:take', label: `Take what there is out of the jar (${moneyText(Math.floor(x.jar))})`, why: x.jar < 1 ? 'There is nothing in it.' : null }, { id: 'mr:give', label: `Put ${moneyText(50)} in the jar`, why: money < 50 ? 'You have not so much.' : null });
    }
    out.push({ id: 'mr:part', label: 'I do not think we should be married.', why: null });
    return out;
  }
  /** Why they will not come along now: for some it is the work, and for some it is the road. */
  private whyNotCome(r: Resident): string | null {
    const p = r.p, v = this.values(p), stays = p.shop || p.template === 'guard' || p.traits.some((t) => /Craven|Content|Slothful/.test(t));
    if (this.s.company.list.length >= this.s.company.most().most) return 'You have as many with you as you can lead.';
    const kept = this.s.children.staysHome(p.id);
    if (kept) return kept;
    if (p.age > 65) return 'They are too old for the road, and say so.';
    return this.spouse!.strain >= 50 ? 'They would sooner not, just now.' : stays && v.glory < 20 && this.regard(p.id) < 70 ? 'They have a life here, and like it. (They may, if they come to think more of you.)' : null;
  }

  choose(r: Resident, id: string): { text: string; note?: boolean } {
    const o = this.options(r).find((x) => x.id === id), p = r.p;
    if (!o || o.why) return { text: o?.why ?? 'Not now.', note: true };
    const [, what, n] = id.split(':'), s = this.s, she = p.female ? 'She' : 'He', note = (text: string) => ({ text, note: true });
    if (what === 'open' || what === 'close') {
      this.open = what === 'open' ? p.id : null;
      this.sure = false;
      if (what === 'close') return { text: 'What about it?' };
      return this.is(p.id) ? { text: 'What about us?' } : note(M.warmWord(this.suit(r).warm, she));
    }
    if (this.is(p.id)) return this.between(r, this.spouse!, what, n);
    const x = this.suit(r), day = Math.floor(this.now / DAY);
    switch (what) {
      case 'talk': {
        const c = check(s.player!, 'persuasion', { difficulty: DC.easy, now: this.now, mods: s.attraction.mods(r, 'persuasion') }), k = c.grade === 'fumble' ? 'fumble' : !c.ok ? 'fail' : c.grade === 'fine' ? 'fine' : 'ok';
        x.talked = day;
        this.warms(r, M.WARM.talk * M.WENT[k]);
        this.spend(1);
        return note({ fine: `You talk about whether fish know that it is raining. ${p.given} thinks that they do. It is dark before either of you notices.`, ok: `${p.given} tells you about a goat. It is quite a long story, and you find that you want to know what happened to the goat.`, fail: 'There are some silences. You fill one of them with the price of nails.', fumble: `You say something about ${p.female ? 'her' : 'his'} mother. You did not know about ${p.female ? 'her' : 'his'} mother.` }[k]);
      }
      case 'walk':
        x.walked = day;
        this.warms(r, M.WARM.walk);
        this.spend(2);
        return note(x.warm >= 50 ? 'You walk as far as the last house, and then, as neither of you says anything about it, a good deal farther.' : 'You walk round the walls. You are both careful about the puddles.');
      case 'gift': return note(this.gives(r, n, (k) => this.warms(r, M.WARM.gift + k * M.WARM.giftMost), () => void (x.gave = this.now)));
      case 'ask': {
        const need = M.ASKS.warm + (p.means === 'rich' ? M.ASKS.rich : 0);
        x.asked = this.now;
        if (!this.fit(p)) return { text: 'I would. They would not. My family would want to know who you are, and when I told them, they would ask again.' };
        if (x.warm < need || this.regard(p.id) < M.ASKS.regard) {
          x.warm = Math.max(0, x.warm + M.ASKS.refused);
          return { text: this.regard(p.id) < M.ASKS.regard ? 'I like you. I am not sure that I approve of you.' : 'Ask me again. Not tomorrow. But ask me again.' };
        }
        x.promised = true;
        return { text: 'Yes. I had thought that you would never get to the end of that sentence.' };
      }
      case 'jilt':
        delete this.suits[p.id];
        s.people.opinions.add(p.id, p.name, 'said you would marry me', -50, this.now, 200);
        s.did('betrayal', 0.6);
        this.open = null;
        return { text: 'No. Well. I have told my aunt. Somebody will have to tell my aunt.' };
      case 'wed': return note(this.weds(r));
    }
    return { text: '' };
  }
  private gives(r: Resident, uid: string, well: (k: number) => void, mark: () => void): string {
    const x = this.s.company.goods().find((y) => y.item.uid === uid), p = r.p;
    if (!x) return 'You have not got it.';
    this.inv?.drop(uid);
    this.s.player?.changed();
    const k = Math.min(1, x.worth / M.GIFT_FOR[p.means]);
    mark();
    well(k);
    return k > 0.7 ? `${p.given} says that you should not have, and puts it where it can be seen from the door.` : k > 0.25 ? `${p.given} turns it over, and smiles, and says that it is just what was wanted.` : `${p.given} thanks you for it. ${p.female ? 'She' : 'He'} is very kind about it.`;
  }
  private weds(r: Resident): string {
    const p = JSON.parse(JSON.stringify(r.p)) as PlacedPerson, s = this.s, c = s.company.of(p.id);
    this.inv?.pay(M.WED_FEE);
    delete this.suits[p.id];
    this.open = null;
    this.spouse = { p, since: this.now, strain: Math.round((1 - this.alike(p)) * 20), over: {}, seen: this.now, jar: 0 };
    if (c) Object.assign(c, { sort: 'spouse', terms: 'own', wage: 0, until: undefined });
    s.people.opinions.add(p.id, p.name, 'married me', 45, this.now, 900);
    s.player?.get(Mood)?.add({ id: 'wed', text: `Married to ${p.given}`, value: 9, until: this.now + 7 * DAY });
    this.spend(5);
    s.player?.changed();
    return `It is done by the temple steps, because it has stopped raining there. Somebody throws barley. A man whom neither of you knows cries all the way through, and comes to eat afterwards. You are married to ${p.given}. (Talk about the two of you to ask ${p.female ? 'her' : 'him'} to come along, or where to live.)`;
  }

  // ---- Between the two of them ------------------------------------------------------------------------------------

  private eases(x: Spouse, by: number): void {
    x.strain = Math.max(0, Math.min(100, x.strain + by));
    if (x.strain < M.STRAIN.quarrel) delete x.warned;
    if (by < 0) for (const k of Object.keys(x.over) as M.Over[]) x.over[k] = Math.max(0, x.over[k]! + by);
  }
  private weighs(x: Spouse, over: M.Over, by: number): void {
    x.over[over] = (x.over[over] ?? 0) + by;
    x.strain = Math.max(0, Math.min(100, x.strain + by));
  }
  private between(r: Resident, x: Spouse, what: string, n: string): { text: string; note?: boolean } {
    const s = this.s, p = r.p, note = (text: string) => ({ text, note: true }), day = Math.floor(this.now / DAY), her = p.female ? 'her' : 'him';
    switch (what) {
      case 'how': return note(`${M.strainWord(x.strain)}${x.strain >= 15 && this.worst(x) ? ` (Mostly ${{ away: 'how long you are away', deeds: 'what you have done', bare: 'the empty jar', unlike: 'that you do not think the same things are right', strayed: 'somebody else' }[this.worst(x)!]}.)` : ''} There is ${x.jar >= 1 ? moneyText(Math.floor(x.jar)) : 'nothing'} in the jar.`);
      case 'eve':
        x.eve = day;
        this.eases(x, M.MENDS.evening);
        s.children.night(EVENING, () => s.game.dice.random());
        this.spend(3);
        return note('You sit in. There is a fire, and something to mend. One of you tells the other about the day, and the other one listens, and then you change over.');
      case 'gift': return note(this.gives(r, n, (k) => this.eases(x, M.MENDS.gift * (0.5 + k)), () => void (x.gave = this.now)));
      case 'sorry': {
        x.sorry = this.now;
        const c = check(s.player!, 'persuasion', { difficulty: DC.easy + Math.round(x.strain / 3), now: this.now });
        this.eases(x, c.ok ? M.MENDS.sorry : M.MENDS.sorryBad);
        return { text: c.ok ? 'I know. Come here. You are an idiot.' : 'What for? No, go on. I should like to hear the list.' };
      }
      case 'own':
        x.strayed!.known = true;
        this.weighs(x, 'strayed', M.STRAYED.owned);
        return { text: 'I see. Thank you for telling me. I am going to go and stand in the yard now.' };
      case 'who':
        x.other!.known = true;
        this.eases(x, 8);
        s.player?.get(Mood)?.add({ id: 'betrayed', text: `${p.given}, and ${x.other!.name}`, value: -8, until: this.now + 10 * DAY });
        return { text: `${x.other!.name}'s. I was going to tell you. No. I was not. You were not here, and then you went on not being here.` };
      case 'forgive':
        x.other = undefined;
        this.eases(x, -25);
        s.did('mercy', 0.5);
        return { text: 'You are better than I thought. I had got used to what I thought.' };
      case 'come':
        x.promise = undefined;
        this.open = null;
        return { text: s.company.brings(r) };
      case 'promise':
        x.promise = this.now + M.PROMISE_D * DAY;
        return { text: `${M.PROMISE_D} days. I shall put a mark on the door for each of them. I have a good knife, and it is a good door.` };
      case 'live': return { text: this.lives(x, r, n || undefined) };
      case 'take': {
        const got = Math.floor(x.jar);
        x.jar -= got;
        this.inv?.earn(got);
        s.player?.changed();
        return { text: 'Take it. That is what it is for. Put some back.' };
      }
      case 'give':
        this.inv?.pay(50);
        x.jar += 50;
        this.eases(x, -2);
        s.player?.changed();
        return { text: 'I shall buy a door that shuts.' };
      case 'back': {
        x.sorry = this.now;
        const c = check(s.player!, 'persuasion', { difficulty: DC.easy + Math.round(x.strain / 2), now: this.now });
        if (!c.ok) return { text: 'No. Ask me another day. I do not promise anything about the other day.' };
        x.apart = undefined;
        s.children.returned(p.name);
        x.strain = Math.min(x.strain, 40);
        x.seen = this.now;
        s.player?.get(Mood)?.add({ id: 'wed', text: `${p.given} came back`, value: 7, until: this.now + 5 * DAY });
        return { text: `You have a button off. You came all the way here with a button off. Yes. All right. Give it to me.` };
      }
      case 'part':
        this.sure = true;
        return { text: 'Do you mean that?' };
      case 'partsure':
        this.ends('parted');
        return note(`You have said it, and it is said. ${p.given} asks only whether you want the blue bowl. Neither of you had known that there was a blue bowl until you looked at ${her}, and then at it.`);
    }
    return { text: '' };
  }
  private worst(x: Spouse): M.Over | undefined {
    return (Object.entries(x.over) as [M.Over, number][]).filter(([, v]) => v > 1).sort((a, b) => b[1] - a[1])[0]?.[0];
  }

  // ---- Where they live ----------------------------------------------------------------------------------------------

  /** The house at a homestead that two could live in: built, with a bed in it. */
  house(home: string): { plan: BuildPlan; bed: [number, number] } | null {
    for (const plan of this.s.homesteads.plans) {
      const k = BUILDINGS[plan.kind];
      if (plan.home !== home || !plan.done || !k) continue;
      const bed = this.s.homesteads.pieces.list.find((q) => /bed/.test(q.kind) && q.x > plan.x0 && q.x < plan.x0 + k.w - 1 && q.y > plan.y0 && q.y < plan.y0 + k.h - 1);
      if (bed) return { plan, bed: [bed.x, bed.y] };
    }
    return null;
  }
  private lives(x: Spouse, r: Resident, home: string | undefined): string {
    const s = this.s, h = s.homesteads.list.find((y) => y.id === home), [lon, lat] = s.travel.party(), to = h ? s.homesteads.lonLat(h) : null;
    x.stead = home;
    this.made = null;
    this.open = null;
    x.there = this.now + (to ? Math.max(0.1, kmBetween(lon, lat, to[0], to[1]) / 25) : 0.5) * DAY;
    r.gone = true;
    r.kept = undefined;
    return h ? `I will need a day to say goodbye to everybody, and another to find out that I have forgotten the pan. I will see you there.` : 'I have missed the noise. I did not think that I would.';
  }
  /** Gone from where they come from: living with the wanderer, or on the way (world/population.ts, `hiredAway`). */
  away(id: string): boolean {
    const x = this.spouse;
    return !!x && x.p.id === id && !x.apart && (!!x.stead || this.now < (x.there ?? 0));
  }
  /** Those to keep in the world: at the homestead, about their day. */
  people(): PlacedPerson[] {
    const x = this.spouse, s = this.s, g = s.game;
    if (!x?.stead || x.apart || this.now < (x.there ?? 0) || s.company.has(x.p.id) || s.company.mind.away(x.p.id) || s.people.dead.has(x.p.id)) return [];
    const h = s.homesteads.list.find((y) => y.id === x.stead), at = h && this.house(h.id), day = Math.floor(this.now / DAY);
    if (!h || !at || cheb(h, g.px, g.py) > NEAR) return [];
    if (!this.made || this.made.day !== day || this.made.at !== at.plan.id) this.made = { day, at: at.plan.id, p: this.daily(x, at.plan, at.bed, day) };
    const p = this.made.p, hour = this.hour;
    p.at = (p.plan.find((q) => hour >= q.from && hour < q.to) ?? p.plan[0]).at;
    return [p];
  }
  /** A day about a house at a homestead: up with the light, at work about the place (or under it, if they are small), in of an evening. */
  private about(plan: BuildPlan, bed: [number, number], r: () => number, age: number): { plan: PlanStop[]; home: Spot } {
    const k = BUILDINGS[plan.kind], g = this.s.game, spot = (a: number, b: number): Spot => ({ x: a, y: b, z: null }), inside: [number, number][] = [], yard: [number, number][] = [];
    for (let y = plan.y0 - 5; y < plan.y0 + k.h + 5; y++) for (let a = plan.x0 - 5; a < plan.x0 + k.w + 5; a++) {
      if (!g.map.passableAt(a, y, null)) continue;
      if (a > plan.x0 && a < plan.x0 + k.w - 1 && y > plan.y0 && y < plan.y0 + k.h - 1) inside.push([a, y]);
      else if (a < plan.x0 || a >= plan.x0 + k.w || y < plan.y0 || y >= plan.y0 + k.h) yard.push([a, y]);
    }
    const pick = (l: [number, number][]): Spot => spot(...(l[Math.floor(r() * l.length)] ?? plan.door)), b = spot(...bed), seat = pick(inside), rise = 5.5 + r(), late = (age < 13 ? 19.5 : 21.3) + r(), by = age < 13 ? 'leisure' as const : 'work' as const;
    // (The smallest are where they are put.)
    if (age < 3) return { home: seat, plan: [{ from: 0, to: 24, act: 'home', place: 'home', at: seat }] };
    return { home: seat, plan: [
      { from: 0, to: rise, act: 'sleep', place: 'bed', at: b }, { from: rise, to: rise + 0.8, act: 'meal', place: 'table', at: seat }, { from: rise + 0.8, to: 12, act: by, place: 'out', at: pick(yard) }, { from: 12, to: 12.8, act: 'meal', place: 'table', at: seat },
      { from: 12.8, to: 17.5, act: by, place: 'out', at: pick(yard) }, { from: 17.5, to: late, act: 'home', place: 'home', at: seat }, { from: late, to: 24, act: 'sleep', place: 'bed', at: b },
    ] };
  }
  /** The same, for a child of the house: they sleep on the floor by the bed (game/home/children.ts). */
  dayAt(home: string, r: () => number, age: number): { plan: PlanStop[]; home: Spot } | null {
    const at = this.house(home);
    if (!at) return null;
    const day = this.about(at.plan, at.bed, r, age);
    for (const q of day.plan) if (q.act === 'sleep') q.at = day.home;
    return day;
  }
  private daily(x: Spouse, plan: BuildPlan, bed: [number, number], day: number): PlacedPerson {
    const q = this.about(plan, bed, this.rnd(`day#${day}`), 30), name = this.s.homesteads.list.find((h) => h.id === plan.home)?.name;
    return { ...x.p, day, ...q, homeId: plan.home, homeKind: 'home', homeName: name, household: 'your household', role: x.p.female ? 'wife' : 'husband', shop: undefined, template: 'craft' };
  }
  /** A door that is open to the wanderer: their spouse's (game/town/households.ts). */
  door(folk: Resident[]): boolean {
    return !!this.spouse && !this.spouse.apart && folk.some((r) => this.is(r.p.id));
  }
  /** Somebody is at home there. */
  keeps(home: string): boolean {
    const x = this.spouse;
    return !!x && x.stead === home && !x.apart && this.now >= (x.there ?? 0) && !this.s.company.has(x.p.id);
  }
  /** The tax paid out of the jar, with the wanderer away (game/home/home-world.ts). */
  pays(home: string, sum: number): boolean {
    const x = this.spouse;
    if (!x || !this.keeps(home) || x.jar < sum) return false;
    x.jar -= sum;
    return true;
  }

  // ---- What it has to bear ---------------------------------------------------------------------------------------------

  /** The wanderer has done something: seen, or heard of. */
  hears(what: Seen, k: number): void {
    const x = this.spouse;
    if (!x || x.apart) return;
    const near = this.together(x), f = feeling(this.values(x.p), what, k).v;
    // (A prayer or a good supper is not news.)
    if (Math.abs(f) < 3) return;
    if (f > 0) return this.eases(x, -f * 0.5);
    this.weighs(x, 'deeds', f <= LINE && near ? M.DEEDS_WEIGH.line : -f * (near ? M.DEEDS_WEIGH.seen : M.DEEDS_WEIGH.heard));
  }
  /** The wanderer has been with somebody else, or has been seen wanting to (game/town/vice.ts). */
  strays(): void {
    const x = this.spouse;
    if (!x || x.apart) return;
    const first = !x.strayed;
    x.strayed ??= { t: this.now };
    if (first) this.s.conscience.did('betrayal', 0.5);
    if (x.strayed.known || this.s.game.dice.random() >= (this.together(x) || this.s.hereSite()?.id === x.p.homeId.split('#')[0] ? M.STRAYED.near : M.STRAYED.far)) return;
    x.strayed.known = true;
    this.weighs(x, 'strayed', M.STRAYED.found);
  }

  /** Each hour. */
  tick(): void {
    const s = this.s, day = Math.floor(this.now / DAY), x = this.spouse;
    for (const [id, u] of Object.entries(this.suits)) if (s.people.dead.has(id)) delete this.suits[id];
      else if (this.now - u.last > M.WARM.after * DAY && day !== this.day && !u.promised) u.warm = Math.max(0, u.warm - M.WARM.fades * Math.max(1, Math.min(60, day - this.day)));
    if (x && s.people.dead.has(x.p.id)) this.ends('died');
    else if (x) {
      const near = this.together(x);
      if (near) this.meets(x);
      if (this.day >= 0) for (let k = Math.max(this.day + 1, day - 90); k <= day && this.spouse === x; k++) this.dayGoes(x, k, near);
    }
    this.day = day;
  }
  /** Together again, or still. */
  private meets(x: Spouse): void {
    const s = this.s, gone = (this.now - x.seen) / DAY, n = x.p.given;
    x.seen = this.now;
    if (x.apart) return;
    if (x.promise !== undefined) {
      const kept = this.now <= x.promise;
      // (Never gone, it was never needed; and a day or two does not count as having been away.)
      if (gone <= 2 && !kept) x.promise = undefined;
      else if (gone > 2) {
        x.promise = undefined;
        if (kept) this.eases(x, M.MENDS.kept);
        else this.weighs(x, 'away', M.MENDS.broken);
        s.did(kept ? 'kept' : 'betrayal', 0.4);
        s.game.say(kept ? `There are marks on the door, and ${n} is standing by them with a knife. "You had days left," says ${n}.` : `There are marks on the door. They go on past the end of the door, and along the wall.`);
      }
    } else if (gone > 5) s.game.say(x.strain < M.STRAIN.quarrel ? `${n} has seen you from a long way off, and is pretending not to have.` : `${n} looks up. "Oh," says ${n}. "It is you."`);
    if (x.other && !x.other.clue && gone > 2 && s.game.dice.random() < 0.6) {
      x.other.clue = true;
      s.game.say('There are two cups on the table. They are both still warm.');
    }
  }
  private dayGoes(x: Spouse, day: number, near: boolean): void {
    const s = this.s, r = this.rnd(`strain#${day}`), v = this.values(x.p), gone = day - Math.floor(x.seen / DAY), n = x.p.given, bears = M.PATIENCE + Math.max(0, v.loyalty) * M.LOYAL_DAYS;
    if (x.apart) {
      x.strain = Math.max(0, x.strain + M.DAILY.left);
      if (day - Math.floor(x.apart / DAY) > M.APART_D) {
        s.game.say(`A letter finds you, with ${n}'s name on it, and your own, and a line drawn under the two of them. It has been too long. You are not married any more.`);
        this.ends('parted');
      }
      return;
    }
    // The house, and the jar.
    const p = x.p, idle = s.company.has(p.id);
    if (!idle) {
      x.jar = Math.min(M.JAR, x.jar + M.PUTS_BY * (p.traits.includes('Diligent') ? 1.6 : p.traits.includes('Slothful') ? 0.4 : 1) * (p.means === 'comfortable' ? 2 : p.means === 'rich' ? 4 : p.means === 'destitute' ? 0.4 : 1) - 0.5);
      if (x.stead && this.keeps(x.stead)) {
        s.stockcraft.handsTend(x.stead);
        s.farms.handsTend(x.stead, 3);
      }
    }
    if (near) {
      this.eases(x, M.DAILY.together);
      s.children.night(1, r);
    } else if (gone > bears) this.weighs(x, 'away', M.DAILY.apart * (1 + Math.min(1, (gone - bears) / 60)));
    if (!idle && x.jar < 5 && this.now - x.since > 20 * DAY) this.weighs(x, 'bare', M.DAILY.bare);
    const unlike = 0.55 - this.alike(p);
    if (unlike > 0) this.weighs(x, 'unlike', M.DAILY.unlike * (unlike / 0.55));
    // Somebody else.
    if (!x.other && gone > M.OTHER.days && x.strain >= M.OTHER.strain && v.loyalty < M.OTHER.loyalty && r() < M.OTHER.day * (1 + (M.OTHER.loyalty - v.loyalty) / 60)) x.other = { name: personName(p.culture, !p.female, r).given };
    if (x.other && !x.other.clue && near && r() < M.OTHER.seen) {
      x.other.clue = true;
      s.game.say(`Somebody has mended the gate. ${n} says that it mended itself. (You might ask about it.)`);
    }
    if (near) return this.says(x, day, r);
    // Word from home, where there is somebody to bring it.
    if (gone >= M.LETTER_D && day - (x.wrote ?? -99) >= M.LETTER_D && s.hereSite()) {
      x.wrote = day;
      const l = M.LETTERS.find(([at]) => x.strain >= at)![1];
      s.game.say(`A letter from ${n} finds you. ${l[Math.floor(r() * l.length)]}`);
    }
    if (x.strain >= M.STRAIN.parts && gone > 3) {
      s.game.say(`A letter finds you, from ${n}. It is quite short. ${p.female ? 'She' : 'He'} has gone ${x.stead ? 'back to where you found each other' : 'to live by ' + (p.female ? 'herself' : 'himself')}, and has left the key under the stone, and hopes that you are well.`, undefined, 'hurt');
      this.leaves(x);
    }
  }
  /** Together, and something has to be said: quarrels, and worse. */
  private says(x: Spouse, day: number, r: () => number): void {
    const n = x.p.given, s = this.s, w = this.worst(x);
    if (x.strain >= M.STRAIN.parts && x.warned) {
      s.game.say(`${n} has put some things in a bag. It is not a large bag. "I did tell you," says ${n}. "I do not think you heard. That was rather it."`, undefined, 'hurt');
      return this.leaves(x);
    }
    if (x.strain >= M.STRAIN.warns && !x.warned) {
      x.warned = true;
      return s.game.say(M.fill(M.WARNS, n), undefined, 'hurt');
    }
    if (x.strain < M.STRAIN.quarrel || !w || day - (x.told ?? -99) < 5) return;
    x.told = day;
    const l = M.QUARREL[w];
    s.game.say(`${M.fill(l[Math.floor(r() * l.length)], n)} (Talk about the two of you, to mend it.)`);
    s.player?.get(Mood)?.add({ id: 'quarrel-home', text: `A quarrel with ${n}`, value: -3, until: this.now + 2 * DAY });
  }
  private leaves(x: Spouse): void {
    const s = this.s, c = s.company.of(x.p.id), r = s.people.person(x.p.id);
    s.children.parted(x.p.name, 'left');
    x.apart = this.now;
    x.promise = undefined;
    this.open = null;
    if (c) s.company.sendsHome(c, 'left you');
    else if (r && x.stead) r.gone = true;
    x.stead = undefined;
    x.there = undefined;
    s.people.opinions.add(x.p.id, x.p.name, 'was married to me', -35, this.now, 60);
    s.player?.get(Mood)?.add({ id: 'wed', text: `${x.p.given} has left you`, value: -10, until: this.now + 14 * DAY });
    s.player?.changed();
  }
  private ends(how: 'died' | 'parted'): void {
    const x = this.spouse!, s = this.s, c = s.company.of(x.p.id);
    if (how === 'parted') {
      if (!x.apart) this.leaves(x);
      if (c) s.company.sendsHome(c, 'parted from you');
    } else {
      s.children.parted(x.p.name, 'died');
      s.game.say(`${x.p.name} is dead. You were married for ${this.long(x)}. You go on setting out two cups for some time.`, undefined, 'hurt');
      s.player?.get(Mood)?.add({ id: 'wed', text: `Mourning ${x.p.given}`, value: -12, until: this.now + 40 * DAY });
    }
    this.past.push({ name: x.p.name, how, t: this.now });
    this.spouse = null;
    this.open = null;
    this.sure = false;
    s.player?.changed();
  }

  private long(x: Spouse): string {
    const d = Math.max(1, Math.round((this.now - x.since) / DAY));
    return d === 1 ? 'a day' : d < 60 ? `${d} days` : `${Math.round(d / 30)} months`;
  }
  /** For the character sheet. */
  words(): string | null {
    const x = this.spouse, out: string[] = [];
    if (x) out.push(x.apart ? `Married to ${x.p.name}, and living apart.` : `Married to ${x.p.name}, ${x.p.trade}, for ${this.long(x)}. ${M.strainWord(x.strain)}${x.promise !== undefined ? ` You have said that you will be home within ${Math.max(0, Math.ceil((x.promise - this.now) / DAY))} days.` : ''}`);
    for (const u of Object.values(this.suits)) if (u.promised) out.push(`Promised to ${u.name}.`);
    for (const y of this.past) out.push(y.how === 'died' ? `Widowed of ${y.name}.` : `Once married to ${y.name}.`);
    return out.length ? out.join(' ') : null;
  }

  // ---- For trying it out (game/testing.ts) ---------------------------------------------------------------------------------

  /** The nearest who could be courted. */
  private someone(): Resident | undefined {
    const g = this.s.game;
    return [...this.s.people.everyone()].filter((r) => r.present && r.z === g.z && this.free(r)).sort((a, b) => cheb(a, g.px, g.py) - cheb(b, g.px, g.py))[0];
  }
  trial(what: string): string {
    const x = this.spouse;
    if (what === 'love' || what === 'wed') {
      const r = this.someone();
      if (!r) return 'There is nobody near who could be. (Try a town, by day.)';
      this.s.people.opinions.add(r.p.id, r.p.name, 'thinks the world of you', 60, this.now, 300);
      if (what === 'wed' && !x) return this.weds(r);
      this.suit(r).warm = 80;
      return `${r.p.name}, close by, is taken with you. (Talk to them.)`;
    }
    if (!x) return 'You are not married.';
    if (what === 'away') {
      x.seen = this.now - 40 * DAY;
      for (let k = 1; k <= 28; k++) this.weighs(x, 'away', M.DAILY.apart);
      return `As if you had been away for forty days. Strain ${Math.round(x.strain)}.`;
    }
    if (what === 'other') {
      x.other = { name: personName(x.p.culture, !x.p.female, this.rnd('trial')).given, clue: true };
      return 'There is somebody else, and you have seen two cups. (Talk about the two of you.)';
    }
    x.strain = 90;
    x.warned = true;
    x.over = { away: 60 };
    return 'They have had enough. (Tomorrow, if you are together, they go.)';
  }

  export(): MarriageSave | undefined {
    return this.spouse || this.past.length || Object.keys(this.suits).length ? (JSON.parse(JSON.stringify({ ...(Object.keys(this.suits).length ? { suits: this.suits } : {}), ...(this.spouse ? { spouse: this.spouse } : {}), ...(this.past.length ? { past: this.past } : {}) })) as MarriageSave) : undefined;
  }
  import(d: MarriageSave | undefined): void {
    const c = d ? (JSON.parse(JSON.stringify(d)) as MarriageSave) : {};
    this.suits = c.suits ?? {};
    this.spouse = c.spouse ?? null;
    this.past = c.past ?? [];
    this.day = -1;
    this.open = this.made = null;
    this.sure = false;
  }
}
