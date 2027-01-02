/**
 * The wanderer's children (docs/design/heirs.md; rules/children.ts, its numbers and words).
 *
 * - **How they come:** to a couple who could have one, by what the two of them have settled on, or by chance; likelier or less so with a draught. Or
 *   anyone grown may take in one of those a temple looks after.
 * - **Who minds them:** under twelve, somebody has to. A husband or wife who does will not go on the road. Their people may, or a nurse, or the
 *   wanderer, who must then be at home. Or they are given up, and what becomes of them is not in the wanderer's hands.
 * - **How they are brought up:** at certain ages something is to be settled, by the wanderer if they are at home, and by whoever minds them if not. They
 *   ask things. All of it goes into what they can do, what they hold to, and what they make of the wanderer.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { personName } from '@worldforge/core/lore/names';
import { CULTURES } from '@worldforge/core/names/cultures';
import { check, DC } from '../../actors/checks';
import { Identity, Mood, moneyText, Skills } from '../../actors/components';
import { SKILL } from '../../actors/data/skills';
import { Inventory } from '../../actors/items/inventory';
import * as C from '../../rules/children';
import { VALUES, valuesOf, type Values } from '../../rules/values';
import { cap, cheb, DAY, listAnd } from '../../util';
import { lookFor } from '../../worker/people';
import type { PlacedPerson } from '../../worker/protocol';
import type { Resident } from '../../world/population';
import { needsMet } from '../meanwhile';
import type { PlaySession } from '../session';
import type { Act, Section } from '../war/warband';

const YEAR = C.YEAR_D * DAY, NEAR = 130, HERE = 60;

export interface Child {
  id: string;
  given: string;
  family: string;
  female: boolean;
  /** When (before the game began, for some who were taken in). */
  born: number;
  culture: number;
  adopted?: true;
  /** The other parent, by name and who they are. */
  other?: { id: string; name: string };
  /** The wanderer has settled on the name. */
  named?: true;
  /** What they make of the wanderer (0 to 100); what they hold to; what they have learned. */
  bond: number;
  v: Values;
  learn: Record<string, number>;
  care: { how: C.How; name?: string; since: number };
  /** What was settled at each age, and by whom; what is to be settled now, and since when. */
  ways: { age: number; way: string; by: 'you' | 'them' }[];
  step?: { age: number; since: number };
  ask?: { id: string; t: number };
  asked: string[];
  seen: number;
  hour?: number;
  taught?: number;
  wrote?: number;
  /** Given up: when, and what became of them; and that they have come to find out. */
  lot?: { t: number; how: 'well' | 'hard' | 'ran'; back?: 'here' | 'over' };
}
export interface ChildrenSave {
  list?: Child[];
  wish?: C.Wish;
  /** One on the way: who bears it. */
  carry?: { by: 'spouse' | 'you'; since: number; told?: boolean; other: { id: string; name: string }; n: number };
  draught?: { k: 'quicken' | 'barren'; str: number; until: number };
  asked?: number;
  last?: number;
  /** Whom the wanderer has said is to follow them (game/home/kin.ts). */
  heir?: string;
}

export class Children {
  d: ChildrenSave = {};
  private made = new Map<string, { key: string; p: PlacedPerson }>();
  private day = -1;
  constructor(private readonly s: PlaySession) {}

  private get now(): number {
    return this.s.game.time;
  }
  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }
  private get today(): number {
    return Math.floor(this.now / DAY);
  }
  get list(): Child[] {
    return this.d.list ?? [];
  }
  private rnd(key: string): () => number {
    return mulberry32(hashString(`${this.s.o.settings.seed}#child#${key}`));
  }
  age(c: Child): number {
    return Math.max(0, Math.floor((this.now - c.born) / YEAR));
  }
  private ageWord(c: Child): string {
    const m = Math.floor((this.now - c.born) / (30 * DAY));
    return m < 1 ? 'newly born' : m < 24 ? `${m} month${m === 1 ? '' : 's'} old` : `${this.age(c)} years old`;
  }
  /** Those who are the wanderer's to bring up. */
  private own(): Child[] {
    return this.list.filter((c) => !/^(given|away|grown)$/.test(c.care.how));
  }
  private small(how: C.How): Child[] {
    return this.list.filter((c) => c.care.how === how && this.age(c) < C.MINDED);
  }

  // ---- How they come ---------------------------------------------------------------------------------------------------

  /** Whether the two of them could, and which of them would bear it. */
  private could(): 'spouse' | 'you' | null {
    const x = this.s.marriage.spouse, me = this.s.player?.get(Identity);
    if (!x || x.apart || !me || me.d.agelessFrom !== undefined || !this.s.attraction.on || x.p.female === me.d.female) return null;
    const mine = me.ageAt(this.now), theirs = this.s.marriage.ageOf(x), [m, f] = me.d.female ? [mine, theirs] : [theirs, mine];
    return m >= C.MOTHER[0] && m <= C.MOTHER[1] && f >= C.FATHER[0] && f <= C.FATHER[1] ? (me.d.female ? 'you' : 'spouse') : null;
  }
  /** How likely it is, in a night together. */
  chance(): number {
    const by = this.could(), me = this.s.player?.get(Identity), x = this.s.marriage.spouse, q = this.d.draught;
    if (!by || this.d.carry || this.list.length >= C.MOST || this.now - (this.d.last ?? -1e12) < C.AGAIN_D * DAY) return 0;
    const drunk = q && this.now < q.until ? (q.k === 'quicken' ? 1 + C.DRAUGHT.quicken * Math.min(C.DRAUGHT.most, q.str) : Math.max(C.DRAUGHT.barren, 1 - 0.45 * q.str)) : 1;
    return C.NIGHT[this.d.wish ?? 'open'] * C.byAge(by === 'you' ? me!.ageAt(this.now) : this.s.marriage.ageOf(x!)) * drunk;
  }
  /** A night together, or an evening in (game/home/marriage.ts). */
  night(k: number, r: () => number): void {
    if (r() < this.chance() * k) this.begins(r);
  }
  private begins(r: () => number): void {
    const x = this.s.marriage.spouse!, by = this.could();
    if (by) this.d.carry = { by, since: this.now, other: { id: x.p.id, name: x.p.name }, n: r() < C.TWINS ? 2 : 1 };
  }
  /** A draught drunk, for or against (game/alchemy/alchemy.ts). */
  drinks(k: 'quicken' | 'barren', str: number): string {
    this.d.draught = { k, str, until: this.now + Math.max(1, str * C.DRAUGHT.days) * DAY };
    return k === 'quicken' ? 'you feel, for no reason, like looking at very small socks.' : 'it tastes of pencils. You feel sensible.';
  }
  /** Whether a husband or wife is too far on for the road (game/home/marriage.ts). */
  staysHome(id: string): string | null {
    const c = this.d.carry;
    if (c?.by === 'spouse' && c.other.id === id && this.now - c.since >= C.SHOWS_D * DAY) return 'With a child coming? They ask if you have seen the inside of a cart lately.';
    const own = this.s.marriage.is(id) ? this.small('spouse') : [];
    return own.length ? `Who would mind ${listAnd(own.map((x) => x.given))}? (See to that first: the family's window.)` : null;
  }
  private comes(): void {
    const q = this.d.carry!, s = this.s, x = s.marriage.spouse, near = q.by === 'you' || (!!x && s.marriage.near()), r = this.rnd(`born#${Math.floor(q.since)}`), me = s.player!.need(Identity).d, out: Child[] = [];
    this.d.carry = undefined;
    this.d.last = this.now;
    if (q.by === 'spouse' && (!x || x.p.id !== q.other.id)) {
      // (They had parted. It is with its mother, who has written to say so.)
      const c = this.adds(r, { culture: me.culture, family: q.other.name.split(' ').slice(1).join(' '), bond: 0, other: q.other, vs: null });
      c.care = { how: 'away', name: q.other.name, since: this.now };
      s.game.say(`A letter finds you. ${q.other.name} has had a child. ${c.female ? 'She' : 'He'} is called ${c.given}. Nothing is asked for. You read it again, to be sure of that.`);
      return;
    }
    for (let i = 0; i < q.n; i++) out.push(this.adds(r, { culture: x && r() < 0.5 ? x.p.culture : me.culture, family: me.family ?? me.full.split(' ').slice(1).join(' '), bond: near ? C.BOND.born : C.BOND.unseen, other: q.other, vs: x ? valuesOf(x.p) : null }));
    const names = listAnd(out.map((c) => c.given)), one = out[0], she = one.female ? 'She' : 'He';
    const spare = x && !x.apart && !s.company.has(x.p.id);
    for (const c of out) c.care = { how: spare ? 'spouse' : 'self', since: this.now };
    if (q.by === 'you' && !s.passing) s.advance(9 * 3600);
    s.game.say(q.by === 'you' ? `It is a long night, and then it is over, and there ${out.length > 1 ? 'are two more people' : 'is another person'} in the room. ${out.length > 1 ? `They are ${names}.` : `${she} is ${names}, and is furious.`}`
      : near ? `You are told to boil water. You boil a great deal of it. Nobody uses it. ${out.length > 1 ? `There are two of them: ${names}.` : `${she} is ${names}, and has somebody's nose.`}` : `A letter finds you. It has been folded very small. You have ${out.length > 1 ? 'two children' : `a ${one.female ? 'daughter' : 'son'}`}. ${out.length > 1 ? 'They are' : `${she} is`} ${names}, unless you would like something else.`);
    s.player!.get(Mood)?.add({ id: 'born', text: `${names}, born`, value: 10, until: this.now + 14 * DAY });
    if (x) s.marriage.child(near);
  }
  /** One more of them. */
  private adds(r: () => number, o: { culture: number; family: string; bond: number; female?: boolean; years?: number; other?: Child['other']; vs: Values | null; adopted?: true }): Child {
    const female = o.female ?? r() < 0.5, mine = this.s.conscience.now.v;
    const v = Object.fromEntries(VALUES.map((k) => [k, Math.round(((mine[k] + (o.vs ?? mine)[k]) / 2) * (o.adopted ? 0.1 : 0.35) + (r() - 0.5) * 40)])) as Values;
    const c: Child = {
      id: `child:${this.list.length}:${Math.floor(this.now)}`, given: personName(o.culture, female, r).given, family: o.family, female, born: this.now - (o.years ?? 0) * YEAR, culture: o.culture, ...(o.adopted ? { adopted: true as const } : {}), ...(o.other ? { other: o.other } : {}),
      bond: o.bond, v, learn: {}, care: { how: 'self', since: this.now }, ways: [], asked: [], seen: this.now,
    };
    // (What was settled for them before they came was settled by somebody else.)
    for (const st of C.STEPS) if (st.age < (o.years ?? 0)) c.ways.push({ age: st.age, way: '', by: 'them' });
    (this.d.list ??= []).push(c);
    return c;
  }

  // ---- Taken in --------------------------------------------------------------------------------------------------------

  /** Those a temple looks after, this month (screens/place-scene.ts). */
  waiting(site: string, culture: number): { given: string; female: boolean; years: number; about: string; key: string }[] {
    const month = Math.floor(this.today / 30), r = this.rnd(`${site}#${month}`), [a, b] = C.ADOPT.ages, n = Math.floor(r() * (C.ADOPT.most + 1));
    const about = ['does not say much, and hides bread', 'asks everybody who comes in whether they have a horse', 'has been here longest, and shows the others where things are', 'holds on to the priest\'s sleeve', 'has a stone, and will tell you about the stone', 'looks at your boots, and then at the door'];
    return Array.from({ length: n }, (_, i) => {
      const female = r() < 0.5;
      return { given: personName(culture, female, r).given, female, years: a + Math.floor(r() * (b - a + 1)), about: about[Math.floor(r() * about.length)], key: `${site}#${month}#${i}` };
    }).filter((x) => !this.list.some((c) => c.id === `child:${x.key}`));
  }
  whyNotAdopt(): string | null {
    const age = this.s.player?.get(Identity)?.ageAt(this.now) ?? 0, x = this.s.marriage.spouse;
    if (age < C.ADOPT.from) return 'You are hardly grown yourself, they say.';
    if (this.list.length >= C.MOST) return 'You have a houseful.';
    if (!this.house() && !(x && !x.apart)) return 'They ask where the child would sleep, and it is a good question. (You want a house with a bed in it, or a husband or wife with a home.)';
    return (this.inv?.money() ?? 0) < C.ADOPT.gift ? 'The temple asks something toward the others.' : null;
  }
  adopt(site: string, culture: number, key: string): string {
    const w = this.waiting(site, culture).find((x) => x.key === key), me = this.s.player?.get(Identity)?.d, x = this.s.marriage.spouse, why = this.whyNotAdopt();
    if (!w || !me || why) return why ?? 'They have gone to somebody else.';
    this.inv?.pay(C.ADOPT.gift);
    const c = this.adds(this.rnd(key), { culture, family: me.family ?? me.full.split(' ').slice(1).join(' '), bond: C.BOND.adopted, female: w.female, years: w.years, vs: null, adopted: true });
    Object.assign(c, { id: `child:${key}`, given: w.given, care: { how: x && !x.apart && !this.s.company.has(x.p.id) ? 'spouse' : 'self', since: this.now } });
    this.s.did('mercy', 1);
    this.s.player?.changed();
    return `There is a paper, and you put your name to it. ${w.given} has a bag, which is not full. "Is it far?" says ${w.given}. ${c.care.how === 'self' ? '(Somebody must mind them, if you are to go anywhere: see the family\'s window.)' : `(${x!.p.given} will mind them, and says so, after a time.)`}`;
  }

  // ---- Who minds them ------------------------------------------------------------------------------------------------------

  /** A homestead of the wanderer's with a house that somebody could be brought up in. */
  private house(): { home: string; name: string } | null {
    const x = this.s.marriage.spouse, l = this.s.homesteads.list, h = l.find((q) => q.id === x?.stead) ?? l.find((q) => this.s.marriage.house(q.id));
    return h && this.s.marriage.house(h.id) ? { home: h.id, name: h.name } : null;
  }
  /** The in-laws, if they are living, and on speaking terms. */
  private kin(c: Child): { name: string; why: string | null } | null {
    const o = c.other ?? (this.s.marriage.spouse ? { id: this.s.marriage.spouse.p.id, name: this.s.marriage.spouse.p.name } : null), x = this.s.marriage.spouse;
    if (!o) return null;
    const r = this.rnd(`kin#${o.id}`);
    if (r() > C.KIN_LIVING) return null;
    const was = this.s.marriage.past.some((p) => p.name === o.name && p.how === 'parted');
    return { name: `${o.name.split(' ')[0]}'s ${r() < 0.6 ? 'mother' : 'father'}`, why: was ? 'They do not want to hear from you.' : x?.p.id === o.id && x.strain >= C.KIN_STRAIN ? 'They have heard how things are, and have taken a side.' : null };
  }
  private cares(c: Child): Act[] {
    const x = this.s.marriage.spouse, h = this.house(), k = this.kin(c), how = c.care.how, act = (id: string, label: string, why: string | null = null, sure = false): Act => ({ id: `ch:${c.id}|care:${id}`, label, why, ...(sure ? { sure } : {}) });
    const out: Act[] = [];
    if (x && how !== 'spouse') out.push(act('spouse', `${x.p.given} is to mind ${c.given}`, x.apart ? 'You are living apart.' : this.s.company.has(x.p.id) ? 'They are on the road with you.' : null));
    if (how !== 'self') out.push(act('self', `You will mind ${c.given} yourself`, h ? null : 'You have no house to do it in.'));
    if (k && how !== 'kin') out.push(act('kin', `Ask ${k.name} to have ${c.given}`, k.why));
    if (how !== 'nurse') out.push(act('nurse', `Have a nurse for ${c.given} (${moneyText(C.NURSE)} a month)`, !h ? 'You have no house for her to do it in.' : this.purse() < C.NURSE ? 'There is not so much, in your purse or the jar.' : null));
    out.push(act('given', `Give ${c.given} up, to the temple`, null, true));
    return out;
  }
  private purse(): number {
    return (this.inv?.money() ?? 0) + (this.s.marriage.spouse?.jar ?? 0);
  }
  private pays(sum: number): boolean {
    const x = this.s.marriage.spouse;
    if (x && x.jar >= sum) {
      x.jar -= sum;
      return true;
    }
    return !!this.inv?.pay(sum);
  }
  private minds(c: Child, how: C.How, name?: string): void {
    c.care = { how, since: this.now, ...(name ? { name } : {}) };
    if (!/^(spouse|self|nurse)$/.test(how)) c.ask = undefined;
    this.made.delete(c.id);
  }
  private careWord(c: Child): string {
    const k = c.care, x = this.s.marriage.spouse, h = this.house();
    return { spouse: `${x?.p.given ?? 'Nobody'} minds ${c.female ? 'her' : 'him'}${this.age(c) < C.MINDED ? ', and will not go on the road while it is so' : ''}.`, self: this.age(c) < C.MINDED ? `You mind ${c.female ? 'her' : 'him'}${h ? `, at ${h.name}` : ''}. Be gone two days, and somebody else will have to.` : `${c.female ? 'She' : 'He'} is at ${h?.name ?? 'home'}, and old enough to be left.`, kin: `${c.female ? 'She' : 'He'} is with ${k.name ?? 'others'}.`, nurse: `A nurse minds ${c.female ? 'her' : 'him'}, for ${moneyText(C.NURSE)} a month.`, given: `You gave ${c.female ? 'her' : 'him'} up.`, away: `${c.female ? 'She' : 'He'} is with ${k.name ?? 'the other parent'}, and not with you.`, trade: `${c.female ? 'She' : 'He'} is with ${k.name}, learning it.`, grown: `${c.female ? 'She' : 'He'} is grown.` }[k.how];
  }
  /** The marriage has ended, or come apart: they go with whoever had the minding of them (game/home/marriage.ts). */
  parted(name: string, how: 'died' | 'left'): void {
    const gone = this.list.filter((c) => c.care.how === 'spouse' || (how === 'left' && c.care.how === 'kin' && c.other?.name === name)), young = gone.filter((c) => this.age(c) < 14);
    for (const c of gone) {
      const k = this.kin(c);
      if (this.age(c) >= 14) this.minds(c, 'self');
      else if (how === 'left') {
        this.minds(c, 'away', name);
        c.bond = Math.max(0, c.bond - 10);
      } else this.minds(c, 'kin', k && !k.why ? k.name : 'the neighbours');
    }
    if (young.length) this.s.game.say(how === 'left' ? `${listAnd(young.map((c) => c.given))} ${young.length > 1 ? 'have' : 'has'} gone with ${name}. There is a drawing left on the table, face down.` : `${young[0].care.name === 'the neighbours' ? 'The neighbours have' : `${cap(young[0].care.name!)} has`} taken ${listAnd(young.map((c) => c.given))} in, until you can see to it.`);
  }
  /** The wanderer is dead: somebody has them (game/story/heirs.ts). */
  orphaned(): void {
    const x = this.s.marriage.spouse;
    this.d.carry = undefined;
    for (const c of this.list) if (/^(self|nurse)$/.test(c.care.how) && this.age(c) < C.GROWN) {
      const k = this.kin(c);
      this.minds(c, x && !x.apart ? 'spouse' : 'kin', x && !x.apart ? undefined : k && !k.why ? k.name : 'the neighbours');
    }
  }
  /** And are back, with the one who took them. */
  returned(name: string): void {
    for (const c of this.list) if (c.care.how === 'away' && c.care.name === name) this.minds(c, 'spouse');
  }

  // ---- As the days go --------------------------------------------------------------------------------------------------------

  /** Whether the wanderer is where they are. */
  private with(c: Child): boolean {
    const s = this.s, g = s.game, h = this.house(), at = h && s.homesteads.list.find((q) => q.id === h.home);
    // (Retired, and at home with them: game/story/heirs.ts.)
    if (s.passing) return !s.state.dead && /^(spouse|self|nurse)$/.test(c.care.how);
    if (s.state.mode !== 'local' || /^(kin|given|away|trade|grown)$/.test(c.care.how)) return false;
    return (!!at && (c.care.how !== 'spouse' || !!s.marriage.spouse?.stead) && cheb(at, g.px, g.py) <= HERE) || (c.care.how === 'spouse' && s.marriage.near());
  }
  /** Each hour. */
  tick(): void {
    const day = this.today, q = this.d.carry;
    if (!q && !this.list.length) return void (this.day = day);
    if (q) this.carries(q);
    if (this.day >= 0) for (let k = Math.max(this.day + 1, day - 400); k <= day; k++) for (const c of this.list) this.dayOf(c, k, k === day);
    this.day = day;
  }
  private carries(q: NonNullable<ChildrenSave['carry']>): void {
    const s = this.s, d = (this.now - q.since) / DAY, n = q.other.name.split(' ')[0], x = s.marriage.spouse;
    if (!q.told && d >= C.TOLD_D) {
      q.told = true;
      if (q.by === 'you') {
        s.game.say('You have been sick three mornings running, and it was not the fish. You count on your fingers, and then count again, going the other way. You are going to have a child.');
        s.player?.get(Mood)?.add({ id: 'expecting', text: 'A child on the way', value: 3, until: q.since + C.DUE_D * DAY });
      } else if (x?.p.id === q.other.id) s.game.say(s.marriage.near() ? `"I have something to tell you," says ${n}. "You might put that down first. No, put it down. It is heavy, and you are going to drop it." There is a child on the way.` : `A letter finds you from ${n}. It begins with the weather, and goes on about the weather for some time. There is a child on the way.`);
    }
    if (q.by === 'spouse' && d >= C.SHOWS_D && s.company.has(q.other.id)) {
      const c = s.company.of(q.other.id)!;
      s.game.say(`${n} stops in the road with a hand on the small of ${c.p.female ? 'her' : 'his'} back. "That is as far as I go," says ${n}, "until there are two of me." ${c.p.female ? 'She' : 'He'} is going home.`);
      s.company.sendsHome(c, 'went home to have a child');
    }
    if (d >= C.DUE_D) this.comes();
  }
  private dayOf(c: Child, day: number, last: boolean): void {
    const s = this.s, age = this.age(c), near = this.with(c), r = this.rnd(`${c.id}#${day}`), gone = day - Math.floor(c.seen / DAY), n = c.given;
    if (c.care.how === 'given') return this.fares(c, age, r);
    if (c.care.how === 'grown') return;
    if (near) {
      if (gone > 6 && age >= 2) s.game.say(c.bond >= 28 ? `${n} comes out to meet you, and stops a little way off, and is suddenly very interested in a stick.` : `${n} looks at you, and then asks ${s.marriage.spouse?.p.given ?? 'the nurse'} who you are.`);
      c.seen = this.now;
      c.bond = Math.min(100, c.bond + C.BOND.home);
    } else if (gone > C.MISSES.after && age >= 1) c.bond = Math.max(Math.min(c.bond, C.MISSES.floor[c.care.how]), c.bond - C.MISSES.day);
    // Left with nobody: somebody takes them in, and says what they think of it.
    if (c.care.how === 'self' && age < C.MINDED && !near && gone > C.LEFT_D) {
      this.minds(c, 'kin', 'the neighbours');
      c.bond = Math.max(0, c.bond - 12);
      s.did('betrayal', 0.4);
      s.game.say(`Word comes that ${n} was found at home with nobody there, and the neighbours have taken ${c.female ? 'her' : 'him'} in. They would like to talk to you about it. (The family's window.)`, undefined, 'hurt');
    }
    if (c.care.how === 'nurse' && day - Math.floor(c.care.since / DAY) > 0 && (day - Math.floor(c.care.since / DAY)) % 30 === 0 && !this.pays(C.NURSE)) {
      this.minds(c, near ? 'self' : 'kin', near ? undefined : 'the neighbours');
      s.game.say(`The nurse has not been paid, and has gone. ${near ? `${n} is yours to mind.` : `The neighbours have ${n}.`}`);
    }
    if (age >= C.GROWN) return this.grows(c);
    if (c.care.how !== 'away') this.steps(c, age, day, r);
    if (near && last && !s.passing && !c.ask && age >= 3 && r() < C.ASKS_DAY) this.asks(c, age, r);
    this.writes(c, age, day, gone, r);
  }
  /** What is to be settled at this age; and, left long enough, what whoever minds them settles. */
  private steps(c: Child, age: number, day: number, r: () => number): void {
    const st = C.STEPS.find((x) => age >= x.age && !c.ways.some((w) => w.age === x.age));
    if (!st) return;
    if (!c.step || c.step.age !== st.age) {
      c.step = { age: st.age, since: day * DAY };
      this.s.game.say(`${C.fill(st.ask(c.given), c.given)} (The family's window.)`);
    } else if (day - c.step.since / DAY > C.DECIDES_D) {
      const x = this.s.marriage.spouse, v = c.care.how === 'spouse' && x ? valuesOf(x.p) : c.v, fit = st.ways.filter((w) => !w.cost || this.purse() >= w.cost);
      const w = fit.map((q) => ({ q, k: Object.entries(q.v ?? {}).reduce((t, [k, n]) => t + n * v[k as keyof Values], 0) / 100 + r() * 6 })).sort((a, b) => b.k - a.k)[0].q;
      this.goes(c, st, w, 'them');
      this.s.game.say(`It has been settled, without you, what is to be done about ${c.given}: "${w.label}". ${C.fill(w.said, c.given)}`);
    }
  }
  private goes(c: Child, st: C.Step, w: C.Way, by: 'you' | 'them'): void {
    if (w.cost) this.pays(w.cost);
    c.ways.push({ age: st.age, way: w.id, by });
    c.step = undefined;
    this.takes(c, w.v, w.learn, by === 'you' ? w.bond : 0);
    if (w.trade) this.minds(c, 'trade', w.trade);
    else if (st.age >= 13 && c.care.how === 'nurse') this.minds(c, 'self');
  }
  private takes(c: Child, v: C.Way['v'], learn: C.Way['learn'], bond = 0): void {
    for (const [k, n] of Object.entries(v ?? {})) c.v[k as keyof Values] = Math.max(-100, Math.min(100, c.v[k as keyof Values] + n));
    for (const [k, n] of Object.entries(learn ?? {})) c.learn[k] = Math.min(C.LEARN_MOST, Math.round(((c.learn[k] ?? 0) + n) * 10) / 10);
    c.bond = Math.max(0, Math.min(100, c.bond + bond));
  }
  private asks(c: Child, age: number, r: () => number): void {
    const fit = C.ASKS.filter((a) => age >= a.ages[0] && age <= a.ages[1] && !c.asked.includes(a.id)), a = fit[Math.floor(r() * fit.length)];
    if (!a) return;
    c.ask = { id: a.id, t: this.now };
    this.s.game.say(`${C.fill(a.text, c.given)} (The family's window.)`);
  }
  private writes(c: Child, age: number, day: number, gone: number, r: () => number): void {
    const from = { spouse: 'spouse', kin: 'kin', nurse: 'nurse', trade: 'trade' }[c.care.how as string] as keyof typeof C.LETTERS | undefined;
    if (!from || gone < 25 || day - (c.wrote ?? -99) < 45 || !this.s.hereSite() || (from === 'spouse' && (age < 1 || age > 12)) || c.care.name === 'the neighbours') return;
    c.wrote = day;
    const l = C.LETTERS[from];
    this.s.game.say(`A letter finds you${from === 'trade' ? ` from ${c.given}` : ''}. ${C.fill(l[Math.floor(r() * l.length)], c.given)}`);
  }
  private grows(c: Child): void {
    c.step = c.ask = undefined;
    const away = c.care.how === 'away';
    this.minds(c, 'grown');
    if (away) this.s.game.say(`${c.given} is eighteen now, and can go where ${c.female ? 'she' : 'he'} likes. You are told this by somebody who thought that you knew.`);
    else this.s.game.say(`${c.given} is eighteen, and has told everybody so. ${C.bondWord(c.bond, c.given)}`);
  }
  /** Given up: how it goes with them, which the wanderer does not hear; and then, one day, does. */
  private fares(c: Child, age: number, r: () => number): void {
    const l = c.lot!;
    if (l.back) return;
    if (l.how === 'well' && age < 16 && r() < 1 / C.YEAR_D) {
      const x = r();
      if (x < C.LOT.ran) l.how = 'ran';
      else if (x < C.LOT.ran + C.LOT.hard) l.how = 'hard';
    }
    if (age < C.LOT.back || !this.s.hereSite() || r() >= C.LOT.comes) return;
    l.back = 'here';
    this.s.game.say(`Somebody has been asking for you in this town, by name. ${c.female ? 'She' : 'He'} is about ${age}. ${{ well: 'Good boots, a good coat.', hard: 'Somebody has broken that nose, and nobody has set it.', ran: 'No boots to speak of, and a knife.' }[l.how]} You know who it is before anybody tells you. It is ${c.given}. (The family's window.)`, undefined, 'hurt');
  }

  // ---- Where they are, on the map ----------------------------------------------------------------------------------------------

  looks(c: Child): PlacedPerson['look'] {
    return lookFor(this.s.o.settings.seed, c.culture, { female: c.female, age: this.age(c) }, 'plain', this.rnd(`look#${c.id}`));
  }
  /** One of them, as a person of the map. */
  private person(c: Child): PlacedPerson {
    const age = this.age(c), h = this.house(), name = `${c.given} ${c.family}`.trim(), x = this.s.marriage.spouse, kind = c.female ? 'daughter' : 'son';
    return {
      id: c.id, name, given: c.given, female: c.female, age, culture: c.culture, people: CULTURES[c.culture]?.people ?? 'the folk', trade: age < 13 ? 'child' : 'helps at home', role: kind, traits: [], means: x?.p.means ?? 'middling', household: 'your household', homeId: h?.home ?? 'home', homeKind: 'home', homeName: h?.name, ties: [], template: age < 13 ? 'child' : 'craft',
      day: this.today, plan: [], home: { x: 0, y: 0, z: null }, at: null, facing: 's', look: this.looks(c),
    } as PlacedPerson;
  }
  people(): PlacedPerson[] {
    const s = this.s, g = s.game, m = s.marriage, h = this.house(), at = h && s.homesteads.list.find((q) => q.id === h.home), out: PlacedPerson[] = [], hour = (this.now % DAY) / 3600;
    for (const c of this.list) {
      if (!/^(spouse|self|nurse)$/.test(c.care.how) || s.people.dead.has(c.id)) continue;
      const key = `${this.today}#${c.care.how}#${h?.home}`, had = this.made.get(c.id);
      let p = had?.key === key ? had.p : null;
      if (at && (c.care.how !== 'spouse' || m.spouse?.stead)) {
        if (cheb(at, g.px, g.py) > NEAR) continue;
        const day = p ? null : m.dayAt(at.id, this.rnd(`day#${c.id}#${this.today}`), this.age(c));
        if (!p && !day) continue;
        p ??= Object.assign(this.person(c), { plan: day!.plan, home: day!.home });
      } else {
        // (At their other parent's own home, in the town they come from.)
        const r = m.spouse && s.people.person(m.spouse.p.id);
        if (!r?.present || !r.p.home || c.care.how !== 'spouse') continue;
        p ??= Object.assign(this.person(c), { plan: [{ from: 0, to: 24, act: 'home' as const, place: 'home' as const, at: r.p.home }], home: r.p.home, homeId: r.p.homeId, homeName: r.p.homeName });
      }
      this.made.set(c.id, { key, p });
      p.at = (p.plan.find((q) => hour >= q.from && hour < q.to) ?? p.plan[0]).at;
      out.push(p);
    }
    return out;
  }

  // ---- In talk, and the family's window (screens/family.ts) ------------------------------------------------------------------------

  has(id: string): boolean {
    return this.list.some((c) => c.id === id);
  }
  options(r: Resident): { id: string; label: string; why: string | null }[] {
    if (this.has(r.p.id)) return [{ id: 'ch:open', label: 'Come here. Let me look at you. (The family)', why: null }];
    return this.s.marriage.is(r.p.id) ? [{ id: 'ch:open', label: this.list.length || this.d.carry?.told ? 'About the children.' : 'About having children.', why: null }] : [];
  }
  /** What the two of them might settle between them. */
  private ofWish(): Section | null {
    const x = this.s.marriage.spouse, w = this.d.wish ?? 'open', by = this.could(), q = this.d.carry, near = !!x && this.s.marriage.near();
    if (!x || x.apart) return null;
    const lines = [q?.told ? `There is a child on the way, in about ${Math.max(1, Math.round((q.since + C.DUE_D * DAY - this.now) / (30 * DAY)))} months.` : !by ? 'It is not to be looked for between the two of you. There are others who have nobody. (Ask at a temple.)' : { hoped: 'You are hoping for one. Nobody mentions it, and everybody knows.', open: 'Nothing has been settled. If there is one, there is one.', careful: 'You are being careful.' }[w]];
    const dr = this.d.draught;
    if (by && dr && this.now < dr.until) lines.push(`You have drunk ${dr.k === 'quicken' ? 'something to help it along' : 'something against it'}: it lasts ${Math.ceil((dr.until - this.now) / DAY)} days.`);
    const act = (id: C.Wish, label: string, why: string | null = null): Act => ({ id: `ch:wish|${id}`, label, why: why ?? (near ? null : `${x.p.given} is not by.`) });
    return { title: `You and ${x.p.given}`, lines, acts: by && !q?.told ? [...(w !== 'hoped' ? [act('hoped', `Ask ${x.p.given} about having a child`, this.now - (this.d.asked ?? -1e12) < C.ASK_AGAIN_D * DAY ? 'You have talked of it lately.' : null)] : []), ...(w !== 'open' ? [act('open', 'Let it be as it will')] : []), ...(w !== 'careful' ? [act('careful', 'Be careful')] : [])] : [] };
  }
  sections(): Section[] {
    const out: Section[] = [], w = this.ofWish(), h = this.house(), s = this.s;
    if (w) out.push(w);
    for (const c of this.list) {
      const age = this.age(c), act = (id: string, label: string, why: string | null = null, sure = false): Act => ({ id: `ch:${c.id}|${id}`, label, why, ...(sure ? { sure } : {}) }), near = this.with(c), how = c.care.how, far = near ? null : `${c.given} is not by.`, acts: Act[] = [], lines = [this.careWord(c)];
      if (how === 'given') {
        const l = c.lot!, she = c.female ? 'She' : 'He';
        if (l.back === 'here') {
          lines.push(`${she} is here, and wants to know why.`);
          acts.push(act('back:own', 'Tell the truth about it, and ask them to come home (Persuasion)', s.hereSite() ? null : 'You are not in the town.'), act('back:pay', `Give ${c.female ? 'her' : 'him'} ${moneyText(C.PAID_OFF)}, and your good wishes`, (this.inv?.money() ?? 0) < C.PAID_OFF ? 'You have not so much.' : null), act('back:deny', 'Say that you have never heard of them', null, true));
        } else if (l.back) lines.push('You have seen each other since. It was not long.');
        else {
          lines.push('You have not heard how it goes.');
          if (age < C.LOT.back) acts.push(act('fetch', 'Send to have them back', !s.hereSite() ? 'From a town.' : this.house() || (s.marriage.spouse && !s.marriage.spouse.apart) ? null : 'Back to what? You have nowhere for them.'));
        }
        out.push({ title: `${c.given}, ${this.ageWord(c)}`, lines, acts });
        continue;
      }
      lines.push(age < 1 ? `${c.given} has strong views about milk, and none yet about you.` : C.bondWord(c.bond, c.given));
      const good = Object.entries(c.learn).filter(([, v]) => v >= 5).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => (SKILL.get(k)?.name ?? k).toLowerCase());
      if (good.length) lines.push(`Has made a beginning at ${listAnd(good)}.`);
      const held = VALUES.filter((k) => Math.abs(c.v[k]) >= 30).map((k) => ({ honesty: ['tells the truth, at supper', 'lies, and is good at it'], mercy: ['cannot see a thing hurt', 'pulls the legs off things'], law: ['knows the rules, and who has broken them', 'does not see what the rule is for'], loyalty: ['sticks by people', 'looks out for one person, and is that person'], faith: ['says grace, with feeling', 'has asked the priest some questions'], glory: ['means to be somebody', 'would as soon not be looked at'], gain: ['has a box, with money in it', 'gives things away']
      })[k][c.v[k] > 0 ? 0 : 1]);
      if (held.length && age >= 4) lines.push(`${c.female ? 'She' : 'He'} ${listAnd(held)}.`);
      const st = c.step && C.STEPS.find((q) => q.age === c.step!.age), a = c.ask && C.ASKS.find((q) => q.id === c.ask!.id);
      if (a) {
        lines.push(C.fill(a.text, c.given));
        for (const q of a.says) acts.push(act(`say:${q.id}`, q.label, far));
      }
      if (st && how !== 'away') {
        lines.push(`${st.ask(c.given)} ${near ? '' : `(${Math.max(1, Math.ceil(C.DECIDES_D - (this.now - c.step!.since) / DAY))} days, and it will be settled without you.)`}`);
        for (const q of st.ways) acts.push(act(`way:${q.id}`, `${q.label}${q.cost ? ` (${moneyText(q.cost)})` : ''}`, far ?? (q.cost && this.purse() < q.cost ? 'There is not so much, in your purse or the jar.' : null)));
      }
      if (near) {
        acts.push(act('hour', `An afternoon with ${c.given} (three hours)`, c.hour === this.today ? 'You have had one today.' : this.hour() > 19 || this.hour() < 7 ? 'They are in bed.' : null));
        if (age >= C.TEACH.from) for (const k of this.can()) acts.push(act(`teach:${k}`, `Teach ${c.given} something of ${SKILL.get(k)!.name.toLowerCase()} (${C.TEACH.hours} hours)`, c.taught === this.today ? 'That is enough for one day.' : this.hour() > 18 || this.hour() < 7 ? 'They are in bed, or ought to be.' : (c.learn[k] ?? 0) >= C.LEARN_MOST ? 'They have all that you can show them at home.' : null));
      }
      if (this.list.length > 1 && this.d.heir !== c.id) acts.push(act('heir', `Say that ${c.given} is to follow you`));
      if (!c.named && age < 2) acts.push({ ...act('name', 'Call them that'), ask: `Something other than ${c.given}` });
      if (age < C.MINDED && how !== 'away') acts.push(...this.cares(c));
      out.push({ title: `${c.given}, ${this.ageWord(c)}${c.adopted ? '' : c.other && !s.marriage.is(c.other.id) ? ` (${c.other.name}'s)` : ''}`, lines, acts });
    }
    const on = s.kin.handing();
    if (on) out.push(on);
    out.push(...s.kin.sections());
    if (h) out.push({ title: 'Staying at home', lines: [`You could stay at ${h.name} for a while, and do what there is to do. The world will go on without you. It will say so if anything wants settling.`], acts: ([['month', 'Stay a month', 30], ['season', 'Stay until the season turns', 91]] as const).map(([id, label]) => ({ id: `ch:stay|${id}`, label, why: this.whyNotStay() })) });
    if (!out.length) out.push({ title: 'The family', lines: ['There is nobody yet but you. (Marry; or ask at a temple after those who have nobody.)'], acts: [] });
    return out;
  }
  private hour(): number {
    return (this.now % DAY) / 3600;
  }
  /** What the wanderer is good enough at to show a child. */
  private can(): string[] {
    const sk = this.s.player?.get(Skills);
    return sk ? [...SKILL.keys()].map((k) => ({ k, v: sk.level(k) })).filter((x) => x.v >= C.TEACH.skill).sort((a, b) => b.v - a.v).slice(0, 4).map((x) => x.k) : [];
  }
  act(id: string): string {
    const o = this.sections().flatMap((q) => q.acts).find((q) => q.id === id || (q.ask && id.startsWith(`${q.id}:`)));
    if (!o) return '';
    if (o.why) return o.why;
    const [who, rest] = id.slice(3).split('|'), [what, a] = rest.split(':'), c = this.list.find((q) => q.id === who), s = this.s;
    if (who === 'wish') return this.wishes(what as C.Wish);
    if (who === 'kin') return s.kin.act(rest);
    if (who === 'retire') return (s.host.heir?.(), '');
    if (who === 'stay') return this.stays(what === 'month' ? 30 : 91);
    if (!c) return '';
    switch (what) {
      case 'name': {
        const name = rest.slice(5).replace(/[^\p{L} '-]/gu, '').trim().slice(0, 20);
        if (!name) return 'They wait for the rest of it.';
        c.named = true;
        c.given = cap(name);
        this.made.delete(c.id);
        return `${c.given}. You say it to them, to see. They go on looking at the lamp.`;
      }
      case 'say': {
        const q = C.ASKS.find((x) => x.id === c.ask?.id)?.says.find((x) => x.id === a);
        if (!q) return '';
        c.asked.push(c.ask!.id);
        c.ask = undefined;
        this.takes(c, q.v, q.learn, q.bond);
        return C.fill(q.said, c.given);
      }
      case 'way': {
        const st = C.STEPS.find((x) => x.age === c.step?.age), w = st?.ways.find((x) => x.id === a);
        if (!st || !w) return '';
        this.goes(c, st, w, 'you');
        s.player?.changed();
        return C.fill(w.said, c.given);
      }
      case 'heir':
        this.d.heir = c.id;
        return `You say it at supper. ${c.given} ${this.age(c) < 6 ? 'asks if it means more cake.' : 'looks at the plate. The others look at ' + c.given + '.'}`;
      case 'hour': {
        c.hour = this.today;
        c.bond = Math.min(100, c.bond + C.BOND.hour * (1 - c.bond / 140));
        s.advance(3 * 3600);
        const age = this.age(c), n = c.given;
        return age < 2 ? `You hold ${n}. ${n} looks at your ear for an hour and a half, as though it had been badly explained.` : age < 7 ? `You are a horse. Later, you are a different horse.` : age < 13 ? `You make a dam in the ditch. It is a good dam. You both go back after supper to see if it has held.` : `You mend a wall together, and say about nine words. It is a good afternoon.`;
      }
      case 'teach': {
        c.taught = this.today;
        this.takes(c, undefined, { [a]: C.TEACH.gives(s.player!.get(Skills)!.level(a)) }, C.BOND.teach);
        s.advance(C.TEACH.hours * 3600);
        return `You show ${c.given} how it is done. Then you show ${c.female ? 'her' : 'him'} how it is done slowly, which turns out to be how you find out that you do it wrong.`;
      }
      case 'care': return this.sees(c, a as C.How);
      case 'fetch': return this.fetches(c);
      case 'back': return this.faces(c, a);
    }
    return '';
  }
  private sees(c: Child, how: C.How): string {
    const s = this.s, n = c.given, x = s.marriage.spouse;
    if (how === 'given') {
      c.lot = { t: this.now, how: 'well' };
      this.minds(c, 'given');
      c.bond = Math.max(0, c.bond + C.BOND.given);
      c.step = c.ask = undefined;
      s.did('betrayal', 1);
      if (x && !x.apart) s.marriage.child(false, 30);
      s.player?.get(Mood)?.add({ id: 'gave-up', text: `Gave ${n} up`, value: -9, until: this.now + 30 * DAY });
      return `You say that it is for the best. The priest writes down what you say. ${this.age(c) >= 3 ? `"How long for?" says ${n}.` : `${n} is asleep, and does not hear any of it.`}`;
    }
    const k = how === 'kin' ? this.kin(c)?.name : undefined;
    if (how === 'nurse') this.pays(C.NURSE);
    this.minds(c, how, k);
    s.player?.changed();
    return { spouse: `"Of course I will," says ${x?.p.given}. "I was wondering when you would notice that I was."`, self: `So it is you. ${n} looks you over.`, kin: `${cap(k ?? 'they')} says yes before you have finished asking, and then tells you what you have been doing wrong.`, nurse: `She is called Mistress Grey, or says so. She looks at ${n}, and ${n} looks at her, and something is settled between them.` }[how as 'spouse' | 'self' | 'kin' | 'nurse'] ?? '';
  }
  private fetches(c: Child): string {
    const l = c.lot!, x = this.s.marriage.spouse;
    if (l.how === 'ran') return `They write back that ${c.given} is not there, and has not been since the spring. They had thought that ${c.female ? 'she' : 'he'} had gone to you.`;
    c.lot = undefined;
    this.minds(c, x && !x.apart && !this.s.company.has(x.p.id) ? 'spouse' : 'self');
    c.bond = Math.min(c.bond, C.BOND.fetched);
    c.seen = this.now;
    if (l.how === 'hard') this.takes(c, { mercy: -15, loyalty: -10 }, { survival: 4 });
    this.s.did('mercy', 0.5);
    return l.how === 'hard' ? `${c.given} comes back thinner, and counts the doors in every room.` : `${c.given} comes back with a different way of holding a spoon.`;
  }
  /** They have come to find out. */
  private faces(c: Child, a: string): string {
    const s = this.s, l = c.lot!, she = c.female ? 'She' : 'He';
    l.back = 'over';
    if (a === 'deny') {
      s.did('betrayal', 1);
      c.bond = 0;
      return `"No," ${c.given} says. "I see. I had the wrong person." ${she} looks at you for long enough to be sure of knowing you again.`;
    }
    if (a === 'pay') {
      this.inv?.pay(C.PAID_OFF);
      s.player?.changed();
      c.bond = Math.min(100, c.bond + 5);
      return `${she} takes it, and counts it, and says that it is about what ${c.female ? 'she' : 'he'} had thought.`;
    }
    const q = check(s.player!, 'persuasion', { difficulty: DC.easy + { well: 5, hard: 25, ran: 15 }[l.how], now: this.now });
    s.did('kept', 0.4);
    if (!q.ok) return `${she} hears all of it. "Thank you," ${c.given} says. "I wanted to know if it would be a good reason." ${she} goes, and shuts the door with great care.`;
    c.lot = undefined;
    c.bond = 20;
    this.minds(c, this.age(c) >= C.GROWN ? 'grown' : 'self');
    return `${she} hears all of it. Nothing is said for some time. "Is there anything to eat?" says ${c.given}.`;
  }
  private wishes(w: C.Wish): string {
    const x = this.s.marriage.spouse!, n = x.p.given;
    if (w !== 'hoped') {
      this.d.wish = w;
      return w === 'open' ? `"If it happens, it happens," says ${n}. "Most things do."` : `"All right," says ${n}. Nothing else is said, and it is quite a comfortable nothing.`;
    }
    this.d.asked = this.now;
    const want = this.rnd(`want#${x.p.id}`)() * 0.6 + valuesOf(x.p).loyalty / 250 + 0.25 - x.strain / 120;
    if (want < C.WANTS) return x.strain > 30 ? `"With things as they are?" says ${n}. You both listen to how things are.` : `"Not yet," says ${n}. "I like it when it is quiet. I know it will not always be quiet. I should like to have had some."`;
    this.d.wish = 'hoped';
    return `"I had been thinking," says ${n}. "I had not liked to say. I have been thinking so loudly that I was sure you could hear."`;
  }

  // ---- Staying at home -------------------------------------------------------------------------------------------------------------

  private whyNotStay(): string | null {
    const s = this.s, h = this.house(), at = h && s.homesteads.list.find((q) => q.id === h.home);
    return !at || s.state.mode !== 'local' || cheb(at, s.game.px, s.game.py) > HERE ? 'You are not at home.' : s.events.pressing() || [...s.people.all()].some((r) => r.fight) || s.battles.b ? 'Not just now.' : this.list.some((c) => c.ask || (c.step && c.care.how !== 'away')) ? 'There is something to be settled first.' : null;
  }
  /** Days at home, until something wants the wanderer. */
  private stays(days: number): string {
    const s = this.s, had = this.list.length;
    let n = 0;
    for (; n < days && !s.state.dead; n++) {
      s.game.time += DAY;
      needsMet(s);
      s.tick(s.game.time);
      if (this.list.length > had || this.list.some((c) => c.ask || (c.step && c.care.how !== 'away')) || s.events.pressing() || [...s.people.all()].some((r) => r.fight)) {
        n++;
        break;
      }
    }
    s.game.updateHud();
    return n < days ? `${n} day${n === 1 ? '' : 's'} go by, and then there is something that wants you.` : `${n} days go by. You mend things. You are asked where the other bucket is, as if you had always known.`;
  }

  /** For the character sheet. */
  words(): string | null {
    const l = this.list.filter((c) => c.care.how !== 'given');
    return l.length ? `${l.length === 1 ? 'One child' : `${l.length} children`}: ${listAnd(l.map((c) => `${c.given}, ${this.ageWord(c)}`))}.` : null;
  }

  // ---- For trying it out (game/testing.ts) -------------------------------------------------------------------------------------------

  trial(what: string): string {
    const s = this.s, r = this.rnd(`trial#${this.now}`), me = s.player?.get(Identity)?.d, x = s.marriage.spouse, c = this.own()[0];
    if (!me) return '';
    if (what === 'carry') {
      if (!this.could()) return 'It is not to be looked for between the two of you.';
      this.begins(r);
      this.d.carry!.since = this.now - C.TOLD_D * DAY;
      this.carries(this.d.carry!);
      return 'There is a child on the way.';
    }
    if (what === 'born') {
      if (!this.d.carry) return 'There is none on the way.';
      this.d.carry.since = this.now - C.DUE_D * DAY;
      this.carries(this.d.carry);
      return 'It has come.';
    }
    if (what === 'child') {
      const q = this.adds(r, { culture: me.culture, family: me.family ?? '', bond: 30, years: 5, vs: null, adopted: true });
      q.care.how = x && !x.apart && !s.company.has(x.p.id) ? 'spouse' : 'self';
      return `${q.given}, five years old, is yours.`;
    }
    if (what === 'back') {
      const q = this.list.find((y) => y.care.how === 'given');
      if (!q) return 'You have given nobody up.';
      q.born = Math.min(q.born, this.now - 16 * YEAR);
      q.lot!.back = 'here';
      return `${q.given} has come to find you. (The family's window.)`;
    }
    if (what === 'sore') {
      const q = s.kin.d?.siblings.find((y) => !y.how);
      if (q) q.at = this.now;
      return q ? 'They come, the next day that you are in a town.' : 'You have none who have not.';
    }
    if (!c) return 'You have no child at home.';
    if (what === 'older') {
      for (const q of this.own()) q.born -= 3 * YEAR;
      this.made.clear();
      for (const q of this.own()) this.dayOf(q, this.today, false);
      return `Three years older. ${c.given} is ${this.ageWord(c)}.`;
    }
    c.ask = undefined;
    this.asks(c, Math.max(4, Math.min(15, this.age(c))), r);
    return c.ask ? `${c.given} has something to ask. (The family's window.)` : `${c.given} has asked everything.`;
  }

  export(): ChildrenSave | undefined {
    return Object.values(this.d).some((v) => v !== undefined) ? (JSON.parse(JSON.stringify(this.d)) as ChildrenSave) : undefined;
  }
  import(d: ChildrenSave | undefined): void {
    this.d = d ? (JSON.parse(JSON.stringify(d)) as ChildrenSave) : {};
    this.day = -1;
    this.made.clear();
  }
}
