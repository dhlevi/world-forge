/**
 * The wanderer's own people, other than their children (docs/design/heirs.md, run 2; rules/heirs.ts): the parent whose life they have taken up, if living;
 * the other one; brothers and sisters, and what those who were passed over make of it. And, for the wanderer themself, handing it on: who would
 * follow, whether it can be done here and now, and the years between (game/story/heirs.ts makes the new life out of it).
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { check, DC } from '../../actors/checks';
import { Identity, Mood, moneyText, Skills } from '../../actors/components';
import { SKILL } from '../../actors/data/skills';
import { Inventory } from '../../actors/items/inventory';
import { fill } from '../../rules/children';
import * as H from '../../rules/heirs';
import * as K from '../../rules/realm';
import { alike } from '../../rules/marriage';
import { valuesOf } from '../../rules/values';
import { cap, cheb, DAY, listAnd } from '../../util';
import type { PlacedPerson } from '../../worker/protocol';
import type { Resident } from '../../world/population';
import type { PlaySession } from '../session';
import type { Act, Section } from '../war/warband';
import type { Child } from './children';

const YEAR = 365 * DAY, NEAR = 130;

export interface Elder {
  p: PlacedPerson;
  born: number;
  /** What they are to the wanderer. */
  tie: 'father' | 'mother';
  /** They were the wanderer, before; and what they were good at. They do not age (a vampire). */
  was?: true;
  skills?: Record<string, number>;
  ageless?: true;
  taught?: number;
  died?: number;
  /** The year their dying was last thought of. */
  year: number;
}
export interface Sibling {
  c: Child;
  /** Passed over, and minding it: when they come to say so. */
  at?: number;
  how?: 'here' | 'paid' | 'mended' | 'against' | 'told';
  t?: number;
}
export interface KinData {
  /** How many lives the line has had, and whose. */
  line: { name: string; from: number; to: number; how: 'died' | 'retired' }[];
  elders: Elder[];
  siblings: Sibling[];
  /** What the years between were. */
  years?: string[];
  /** Not yet met with, in this life. */
  fresh?: true;
}

export class Kin {
  d: KinData | null = null;
  private made = new Map<string, { day: number; p: PlacedPerson }>();
  private day = -1;
  constructor(private readonly s: PlaySession) {}

  private get now(): number {
    return this.s.game.time;
  }
  private get today(): number {
    return Math.floor(this.now / DAY);
  }
  private rnd(key: string): () => number {
    return mulberry32(hashString(`${this.s.o.settings.seed}#kin#${key}`));
  }
  age(e: Elder): number {
    return e.ageless ? e.p.age : Math.floor(((e.died ?? this.now) - e.born) / YEAR);
  }
  private get living(): Elder[] {
    return (this.d?.elders ?? []).filter((e) => e.died === undefined);
  }
  private home() {
    return this.s.homesteads.list.find((h) => this.s.marriage.house(h.id));
  }

  // ---- Handing it on ------------------------------------------------------------------------------------------------------

  /** Who would follow the wanderer, and why them. */
  heir(): { c: Child; why: H.Why } | null {
    const x = this.s.marriage.spouse;
    return H.follows(this.s.children.list, this.s.children.d.heir, x && !x.apart ? valuesOf(x.p) : null, alike);
  }
  /** The years before the heir is of age. */
  short(c: Child): number {
    return Math.max(0, H.OF_AGE - this.s.children.age(c));
  }
  whyNotRetire(): string | null {
    const s = this.s, h = this.home(), g = s.game;
    if (!this.heir()) return 'There is nobody to hand it on to.';
    if (s.state.mode !== 'local' || !((h && cheb(h, g.px, g.py) <= 60) || s.justice.settlement())) return 'At home, or in a town. One does not retire in a wood.';
    return s.prison.active || s.justice.held ? 'You are not at liberty to.' : s.events.pressing() || s.battles.b || [...s.people.all()].some((r) => r.fight) ? 'Not just now.' : null;
  }
  /** For the family's window (game/home/children.ts). */
  handing(): Section | null {
    const q = this.heir(), x = this.s.marriage.spouse;
    if (!q) return null;
    const n = q.c.given, y = this.short(q.c), crown = this.s.crown.d, left = this.s.children.list.filter((c) => c !== q.c && H.mayFollow(c)).length;
    return {
      title: 'Handing it on', lines: [
        `${n} would follow you, ${fill(H.WHY[q.why].replace('{s}', x?.p.given ?? ''), n)}. ${q.c.female ? 'She' : 'He'} would have ${listAnd([...(crown ? [`the crown of ${crown.name.replace(/^Kingdom of /, '')}`] : []), ...this.s.homesteads.list.map((h) => h.name), 'your things', left ? `a share of the coin (there ${left > 1 ? `are ${left} others` : 'is one other'})` : 'the coin', 'some of your name', 'your enemies'])}.`,
        ...(crown ? [((k) => `${K.riskWord(k.x, k.rival)}${k.why.length ? ` (${cap(k.why.join('; '))}.)` : ''}`)(this.s.rule.risk(q.c, q.why === 'named', !!this.s.state.dead))] : []),
        y ? `${n} is ${this.s.children.age(q.c)}. If it were now, ${y} year${y > 1 ? 's' : ''} would go by first.` : `${n} is of an age for it.`,
      ],
      acts: [{ id: 'ch:retire|go', label: 'Retire, and let it be somebody else\'s turn...', why: this.whyNotRetire() }],
    };
  }

  // ---- As the days go --------------------------------------------------------------------------------------------------------

  /** Each hour. */
  tick(): void {
    const k = this.d, day = this.today;
    if (!k || day === this.day) return;
    this.day = day;
    if (k.fresh) this.meets(k);
    for (const e of this.living) this.ages(e);
    for (const x of k.siblings) this.minds(x);
  }
  /** The first day: whose child one is, and what one's people think of one. */
  private meets(k: KinData): void {
    k.fresh = undefined;
    for (const e of k.elders) if (e.died === undefined) this.s.people.opinions.add(e.p.id, e.p.name, 'am your parent', 45, this.now, 4000);
  }
  private ages(e: Elder): void {
    const year = Math.floor((this.now - e.born) / YEAR);
    if (this.s.people.dead.has(e.p.id)) {
      e.died = this.now;
      return;
    }
    if (e.ageless || year <= e.year) return;
    for (let y = e.year + 1; y <= year; y++) {
      e.year = y;
      if (this.rnd(`${e.p.id}#${y}`)() >= H.dies(y)) continue;
      e.died = this.now;
      this.s.people.dead.add(e.p.id);
      const l = H.SAID.died, n = e.tie === 'father' ? 'Your father' : 'Your mother';
      this.s.game.say(l[y % l.length].replace('{n}', n).replace('{a}', String(y)), undefined, 'hurt');
      this.s.player?.get(Mood)?.add({ id: 'mourning', text: `Mourning ${e.p.given}`, value: -8, until: this.now + 30 * DAY });
      return;
    }
  }
  private minds(x: Sibling): void {
    const s = this.s, n = x.c.given;
    if (x.at !== undefined && !x.how && this.now >= x.at && s.justice.settlement()) {
      x.how = 'here';
      x.t = this.now;
      s.game.say(`Somebody has taken the other chair at your table. It is ${n}, your ${x.c.female ? 'sister' : 'brother'}. "I see that it fits you," says ${n}, of the coat. (The family's window.)`);
    } else if (x.how === 'here' && this.now - x.t! > 20 * DAY) this.against(x);
    else if (x.how === 'against' && this.now - x.t! > H.SORE.tells * DAY) {
      const town = s.justice.settlement();
      if (!town) return;
      x.how = 'told';
      s.law.charge(town, 'theft', x.c.given, this.now, 40);
      s.game.say(`The watch of ${town.name} would like a word. ${n} has told them that what you have was stolen, and has told them very well.`, undefined, 'hurt');
    }
  }
  private against(x: Sibling): void {
    x.how = 'against';
    x.t = this.now;
    this.s.game.say(`${x.c.given} has gone, and has said a number of things on the way out, to a number of people.`);
  }

  // ---- On the map, and in talk ---------------------------------------------------------------------------------------------------

  has(id: string): boolean {
    return this.living.some((e) => e.p.id === id);
  }
  people(): PlacedPerson[] {
    const s = this.s, g = s.game, h = this.home(), hour = (this.now % DAY) / 3600;
    if (!h || cheb(h, g.px, g.py) > NEAR) return [];
    return this.living.flatMap((e) => {
      let q = this.made.get(e.p.id);
      if (q?.day !== this.today) {
        const d = s.marriage.dayAt(h.id, this.rnd(`day#${e.p.id}#${this.today}`), 70);
        if (!d) return [];
        q = { day: this.today, p: { ...e.p, age: this.age(e), trade: 'retired', wed: this.living.length > 1, household: 'your household', homeId: h.id, homeKind: 'home', homeName: h.name, shop: undefined, template: 'elder', day: this.today, ...d } };
        this.made.set(e.p.id, q);
      }
      q.p.at = (q.p.plan.find((z) => hour >= z.from && hour < z.to) ?? q.p.plan[0]).at;
      return [q.p];
    });
  }
  /** What they were good at, and are still better at than the wanderer. */
  private best(e: Elder): [string, number] | undefined {
    const sk = this.s.player?.get(Skills);
    return Object.entries(e.skills ?? {}).filter(([k, v]) => SKILL.has(k) && sk && sk.level(k) < v - H.ADVICE.short).sort((a, b) => b[1] - a[1])[0];
  }
  options(r: Resident): { id: string; label: string; why: string | null }[] {
    const e = this.living.find((x) => x.p.id === r.p.id);
    if (!e) return [];
    const b = this.best(e), once = e.taught === this.today ? 'They have had enough of it for one day.' : null;
    return [...(b ? [{ id: 'kin:advice', label: `How did you do it? (An hour: ${SKILL.get(b[0])!.name})`, why: once }] : []), { id: 'kin:tell', label: 'Tell them what you have been doing. (An hour)', why: once }];
  }
  choose(r: Resident, id: string): string {
    const e = this.living.find((x) => x.p.id === r.p.id), o = this.options(r).find((x) => x.id === id), s = this.s;
    if (!e || !o || o.why) return o?.why ?? '';
    const b = this.best(e), pick = (l: string[]) => fill(l[this.today % l.length], e.p.given);
    e.taught = this.today;
    s.advance(3600);
    if (id === 'kin:advice' && b) {
      s.player!.get(Skills)!.gain(b[0], H.ADVICE.gives, b[1] - H.ADVICE.short);
      s.player!.changed();
      return pick(H.SAID.advice);
    }
    s.player?.get(Mood)?.add({ id: 'told-them', text: `Told ${e.p.given} about it`, value: 3, until: this.now + 2 * DAY });
    return pick(H.SAID.tell);
  }

  /** For the family's window. */
  sections(): Section[] {
    const k = this.d, out: Section[] = [], inv = this.s.player?.get(Inventory);
    if (!k) return out;
    const act = (id: string, label: string, why: string | null = null, sure = false): Act => ({ id: `ch:kin|${id}`, label, why, ...(sure ? { sure } : {}) }), last = k.line.at(-1)!;
    out.push({
      title: 'Your people', acts: [], lines: [
        `You are the child of ${last.name}, who ${last.how === 'died' ? 'died' : 'gave it up'}${k.line.length > 1 ? `; and there ${k.line.length > 2 ? `were ${k.line.length - 1} before that` : 'was one before that'}` : ''}.`,
        ...k.elders.map((e) => `${e.p.name}, your ${e.tie}${e.died === undefined ? `, is ${this.age(e)}${this.home() ? ', and lives with you' : ''}.` : `, died at ${this.age(e)}.`}`),
      ],
    });
    const share = Math.max(H.SORE.least, Math.round((inv?.money() ?? 0) * H.SORE.share));
    for (const x of k.siblings) {
      const n = x.c.given, she = x.c.female ? 'She' : 'He';
      out.push({
        title: `${n}, your ${x.c.female ? 'sister' : 'brother'}`, lines: [x.how === 'here' ? `${she} thinks that it should have been ${x.c.female ? 'her' : 'him'}, and has come to say so. ${she} will not wait long.` : x.how === 'paid' ? `You have settled it between you, with money.` : x.how === 'mended' ? 'You have settled it between you.' : x.how ? `${she} speaks ill of you, wherever there is somebody to hear it.` : x.at !== undefined ? `${she} said that it was quite all right. ${she} said it twice.` : `${she} was glad for you.`],
        acts: x.how === 'here' ? [act(`pay:${x.c.id}`, `Give ${n} a share of it (${moneyText(share)})`, (inv?.money() ?? 0) < share ? 'You have not so much by you.' : null), act(`talk:${x.c.id}`, `Say that there is a place here for ${n} (Persuasion)`), act(`no:${x.c.id}`, 'It was left to you', null, true)] : [],
      });
    }
    if (k.years?.length) out.push({ title: 'The years before you', lines: k.years, acts: [] });
    return out;
  }
  act(what: string): string {
    const i = what.indexOf(':'), how = what.slice(0, i), x = this.d?.siblings.find((q) => q.c.id === what.slice(i + 1)), s = this.s, inv = s.player?.get(Inventory);
    if (!x || x.how !== 'here') return '';
    const n = x.c.given;
    if (how === 'pay') {
      const share = Math.max(H.SORE.least, Math.round((inv?.money() ?? 0) * H.SORE.share));
      inv?.pay(share);
      s.player?.changed();
      x.how = 'paid';
      return `${n} counts it, and then counts out a little of it, and gives you that back. "You had that off me when we were seven," says ${n}.`;
    }
    if (how === 'talk') {
      const c = check(s.player!, 'persuasion', { difficulty: DC.easy + 25 - Math.round(x.c.v.loyalty / 8), now: this.now });
      if (c.ok) {
        x.how = 'mended';
        s.did('kept', 0.4);
        return `${n} looks round the room for some time. "You have moved the table," says ${n}; and then helps you to move it back.`;
      }
      this.against(x);
      return `"A place," says ${n}. "Yes. I had one of those."`;
    }
    this.against(x);
    return `"So it was," says ${n}.`;
  }

  words(): string | null {
    const l = this.d?.line.at(-1), me = this.s.player?.get(Identity)?.d;
    return l && me ? `${me.female ? 'Daughter' : 'Son'} of ${l.name}.` : null;
  }

  export(): KinData | undefined {
    return this.d ? (JSON.parse(JSON.stringify(this.d)) as KinData) : undefined;
  }
  import(d: KinData | undefined): void {
    this.d = d ? (JSON.parse(JSON.stringify(d)) as KinData) : null;
    this.day = -1;
    this.made.clear();
  }
}
