/**
 * Minds of their own (docs/design/party.md, P4): what each of the company feels, and why; what they care about; how they get
 * on with one another; talk at the fire; those who sour and go; and those who have gone, who are still in the world.
 *
 * - **Mood** is what they think of the wanderer (world/opinions.ts), and what weighs on them today: hunger, wounds, late pay,
 *   grief, too many to be led, those they like and cannot abide. The window tells its reasons.
 * - **Each cares** for two or three things, by their nature and trade; what the wanderer does that touches one is remembered.
 *   Learnt by asking, by sitting at the fire with them, and by how they take things.
 * - **Among themselves** each pair has a liking or a grudge, that grows with the road. Bad blood breaks out in quarrels, which the
 *   wanderer can settle.
 * - **Sour,** they say what is wrong; unmended, they give notice, and go where it is safe (game/party/party.ts, `dues`).
 * - **Those who part** go back to where they were hired, and can be found and hired again, as they are, with what they remember.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { Actor, type ActorData } from '../../actors/actor';
import { check, DC } from '../../actors/checks';
import { Skills } from '../../actors/components/index';
import { Health } from '../../actors/health';
import { friendDays, hiresAt, seeksAt, type Hires, homeDays, SETTLE_KM, settlesChance, SORTS, type HireSort, type Sort, type Terms } from '../../rules/party';
import { FAMISHED, HUNGRY } from '../../rules/party-keep';
import {
  bondWords, careFor, CARES, caresBy, COLD, CROWD, firstLiking, FRIENDS, GRIEF_HALF, GRUDGE, HALE, HATRED, LEANS, moodOf, QUARRELS, SEEN_WORDS, SOUR_LEAVES, SOUR_SAYS, TALES, TASTES, THINKS, TRADE_LEANS, WARM,
  type Mood,
} from '../../rules/party-mind';
import * as V from '../../rules/values';
import type { PlacedPerson, SiteInfo, SitePlace } from '../../worker/protocol';
import { background } from '../../app/errors';
import { TILE_M } from '@worldforge/core/local/chunk';
import { cheb, kmBetween, listAnd, DAY } from '../../util';
import type { Companion, Party } from './party';
import type { PlaySession } from '../session';

/** Of those who have parted, so many are kept. */
const KEPT = 30;

/** Where one for hire is to be found: a town, and the hall, inn or market in it. */
export interface Base {
  id: string;
  name: string;
  lon?: number;
  lat?: number;
  place?: string;
  placeName?: string;
}

/** One who travelled with the wanderer, and has gone. */
export interface Former {
  p: PlacedPerson;
  sort: Sort;
  terms: Terms;
  /** When they parted, after how many days, and why. */
  t: number;
  days: number;
  why: string;
  /** Where they are to be found: the hall of one hired, the home of a friend or kin. */
  site?: Base;
  /** When they are there: a day after parting, and the road (rules/party.ts, `homeDays`). */
  back?: number;
  /** As they were: their wounds, and what they carry. */
  actor?: ActorData;
  cares?: string[];
  /** How the road changed them. */
  drift?: Partial<V.Values>;
  told?: number;
}
export interface MindSave {
  bonds?: Record<string, number>;
  former?: Former[];
  fallen?: { name: string; t: number; where: string }[];
}

/** Where in a town one of a sort would look for work: a hall first, then an inn or a market. */
const placeFor = (town: SiteInfo, sort: HireSort): SitePlace | undefined => town.places.filter((p) => seeksAt(hiresAt(p), sort)).sort((a, b) => Number(!!b.role?.startsWith('guild:')) - Number(!!a.role?.startsWith('guild:')))[0];

const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export class PartyMind {
  private bonds = new Map<string, number>();
  former: Former[] = [];
  fallen: { name: string; t: number; where: string }[] = [];
  private day = -1;
  /** Whether a fight was on when last looked at. */
  private fought = false;
  /** What each has been moved by lately, that one deed told twice is felt once. */
  private felt = new Map<string, number>();

  constructor(private readonly s: PlaySession, private readonly party: Party) {}

  private get g() {
    return this.s.game;
  }

  // ---- What they care about -------------------------------------------------------------------------

  /** What one holds to (rules/values.ts), as the road has left them. */
  values(c: Companion): V.Values {
    return V.valuesOf(c.p, c.drift);
  }
  /** The two to four things one cares for: what they hold to, and their tastes, by their nature and trade. */
  cares(c: Companion): string[] {
    const r = mulberry32(hashString(`${c.p.id}#cares`)), out = caresBy(this.values(c)).slice(0, 3);
    const add = (id: string, most: number) => {
      if (!out.includes(id) && out.length < most) out.push(id);
    };
    for (const t of c.p.traits) for (const id of (LEANS[t] ?? []).slice(0, 1)) add(id, 4);
    for (const [re, ids] of TRADE_LEANS) if (re.test(c.p.trade.toLowerCase())) add(ids[Math.floor(r() * ids.length)], 4);
    while (out.length < 2) add(TASTES[Math.floor(r() * TASTES.length)], 2);
    return out;
  }
  /** What one makes of a deed, and what they care for that it touches most. */
  feels(c: Companion, what: V.Seen, k = 1): { v: number; by: string | null } {
    const own = this.values(c), m = V.feeling(own, what, k);
    let taste = 0, by = '';
    for (const id of this.cares(c)) {
      const x = (CARES[id].by[what] ?? 0) * k;
      if (Math.abs(x) > Math.abs(taste)) [taste, by] = [x, id];
    }
    return { v: m.v + taste, by: Math.abs(taste) > Math.abs(m.v) ? by : m.by && careFor(own, m.by) };
  }
  private by(): Companion[] {
    const s = this.s;
    return this.party.following().filter((c) => {
      const r = s.people.person(c.p.id);
      return s.state.mode !== 'local' || (!!r?.present && r.z === this.g.z && cheb(r, this.g.px, this.g.py) <= 25);
    });
  }
  known(c: Companion): string[] {
    return this.cares(c).filter((id) => c.cares?.includes(id));
  }
  /** One thing more learnt of what they care for; null for nothing left to learn. */
  private learn(c: Companion, id?: string): string | null {
    const x = id ?? this.cares(c).find((y) => !c.cares?.includes(y));
    if (!x || c.cares?.includes(x)) return null;
    c.cares = [...(c.cares ?? []), x];
    return x;
  }

  /** Something the wanderer has done, or that has befallen them all: each who cares is moved by it. */
  saw(what: V.Seen, k = 1): void {
    const now = this.g.time, s = this.s;
    for (const c of this.by()) {
      const key = `${c.p.id}#${what}`;
      if (now - (this.felt.get(key) ?? -1e9) < 6 * 3600) continue;
      const { v, by } = this.feels(c, what, k);
      if (Math.abs(v) < 1) continue;
      this.felt.set(key, now);
      const regard = s.people.opinions.of(c.p.id, now);
      s.people.opinions.add(c.p.id, c.p.name, SEEN_WORDS[what], Math.max(-30, Math.min(20, v)), now, v < 0 ? 25 : 18);
      // How they take it shows what they care for.
      const fresh = by && Math.abs(v) >= 3 ? this.learn(c, by) : null;
      if (v <= this.line(c)) this.crossed(c, what, v);
      else if (Math.abs(v) >= 4 || fresh) {
        const line = v >= 8 ? 'grips your shoulder, and says nothing' : v > 0 ? 'nods to you, well pleased' : v > -8 ? 'looks away from you' : 'stares at you as at a stranger';
        this.g.say(`${c.p.given} ${line}.`);
      }
      if (fresh) this.g.say(`(${c.p.given} cares for ${CARES[fresh].name}.)`);
      for (const [id, n] of V.movedBy(what, k)) this.moves(c, id, n * V.swayed(regard));
    }
  }
  private warned(c: Companion): boolean {
    return c.line !== undefined && this.g.time - c.line < V.LINE_DAYS * DAY;
  }
  /** How ill thought of a deed must be to be over their line: less, for one who has said so already, and meant it. */
  private line(c: Companion): number {
    return this.warned(c) ? V.LINE * 0.75 : V.LINE;
  }
  /** Something done that one will not be by for: said once; and the next time, or if it is bad enough, they go. */
  private crossed(c: Companion, what: V.Seen, v: number): void {
    const now = this.g.time, again = this.warned(c);
    c.line = now;
    if (v > V.PAST && !again) return this.g.say(`${c.p.given} stands in front of you until you look up. "Once," ${c.p.female ? 'she' : 'he'} says. "I have seen it once. If I see it again, I go."`);
    if (this.party.walksOut(c, `you ${SEEN_WORDS[what]}`)) this.g.say(`${c.p.given} puts down what ${c.p.female ? 'she' : 'he'} was carrying for you, quite carefully, and walks away. ${c.p.female ? 'She' : 'He'} does not look round.`);
    else this.g.say(`${c.p.given}: "Not here. I will not leave you here. But at the next place with a door in it, I go, and do not ask me to stay."`);
  }
  /** What those by would say to a thing not yet done (game/story/reign.ts, screens/mercy.ts). */
  objects(what: V.Seen, k = 1): string[] {
    return this.by().flatMap((c) => {
      const v = this.feels(c, what, k).v;
      return v <= V.PAST || (v <= this.line(c) && this.warned(c)) ? [`${c.p.given}: "No. If you do that, you do it without me, and everything after it."`]
        : v <= V.LINE ? [`${c.p.given}: "Do not. I am asking you."`] : v <= -7 ? [`${c.p.given} does not like it.`]
          : v >= V.KEEN && what !== 'mercy' ? [`${c.p.given} ${what === 'burning' ? 'has found a torch already' : 'has no objection at all'}.`] : [];
    });
  }

  // ---- What the road does to them -------------------------------------------------------------------

  /** One moved a little, for a value or against it; and when it makes a difference to what they care for, it shows. */
  private moves(c: Companion, id: V.Value, n: number): void {
    const was = caresBy(this.values(c)), d = (c.drift ??= {});
    d[id] = Math.max(-V.MOVED_MOST, Math.min(V.MOVED_MOST, (d[id] ?? 0) + n));
    const now = caresBy(this.values(c)), lost = was.find((x) => !now.includes(x)), got = now.find((x) => !was.includes(x));
    if (lost) this.g.say(`${c.p.given} did not say anything this time. ${c.p.female ? 'She' : 'He'} used to. (${c.p.female ? 'She' : 'He'} no longer cares so much for ${CARES[lost].name}.)`);
    else if (got) {
      this.learn(c, got);
      this.g.say(`There is something different about ${c.p.given}. (${c.p.female ? 'She' : 'He'} has come to care for ${CARES[got].name}.)`);
    }
  }
  /** Talked to about right and wrong: what may be said to them. */
  argues(c: Companion): { id: string; label: string; why: string | null }[] {
    const v = this.values(c);
    return V.ARGUE.flatMap((a) => [...(v[a.value] < 80 ? [{ id: `party:sway:${a.value}:up`, label: `"${a.up}"`, why: null }] : []), ...(v[a.value] > -60 ? [{ id: `party:sway:${a.value}:down`, label: `"${a.down}"`, why: null }] : [])]);
  }
  whyNotArgue(c: Companion): string | null {
    return this.g.time - (c.argued ?? -1e9) < V.ARGUES.days * DAY ? 'You have said enough about it for now.' : this.s.people.opinions.of(c.p.id, this.g.time) < 0 ? 'They would not hear it from you.' : null;
  }
  /** One thing said, for a value or against it (Persuasion): the further it is from what they hold to, the harder. */
  sway(c: Companion, id: V.Value, up: boolean): string {
    const a = this.s.player, now = this.g.time, v = this.values(c)[id];
    if (!a) return '';
    c.argued = now;
    const r = check(a, 'persuasion', { difficulty: DC.easy + Math.round(Math.max(0, up ? -v : v) / 3), now });
    if (r.grade === 'fumble') {
      this.s.people.opinions.add(c.p.id, c.p.name, 'preached at me', -4, now, 10);
      return 'Is that what you think of me?';
    }
    if (!r.ok) return 'If you say so.';
    this.moves(c, id, (up ? 1 : -1) * (r.grade === 'fine' ? V.ARGUES.fine : V.ARGUES.good));
    return r.grade === 'fine' ? 'I had not looked at it that way. I am going to have to think, now, and I was tired already.' : 'Maybe. I will turn it over.';
  }

  // ---- Between themselves ---------------------------------------------------------------------------

  bond(a: Companion, b: Companion): number {
    const k = pair(a.p.id, b.p.id);
    let v = this.bonds.get(k);
    if (v === undefined) this.bonds.set(k, v = firstLiking(a.p, b.p, mulberry32(hashString(`${k}#bond`))()));
    return v;
  }
  stir(a: Companion, b: Companion, n: number): void {
    if (a !== b) this.bonds.set(pair(a.p.id, b.p.id), Math.max(-100, Math.min(100, this.bond(a, b) + n)));
  }
  private pairs(l = this.party.following()): [Companion, Companion][] {
    return l.flatMap((a, i) => l.slice(i + 1).map((b): [Companion, Companion] => [a, b]));
  }
  /** Whom one is close with, and whom they cannot abide, in words. */
  bondsOf(c: Companion): string[] {
    return this.party.list.filter((o) => o !== c).map((o) => ({ v: this.bond(c, o), w: bondWords(this.bond(c, o), o.p.given) })).filter((x) => x.w).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).map((x) => x.w);
  }

  // ---- Moods ----------------------------------------------------------------------------------------

  /** What weighs on one, the heaviest first: in words, and by how much. */
  reasons(c: Companion): { why: string; value: number }[] {
    const now = this.g.time, out: { why: string; value: number }[] = [], h = this.party.actor(c.p.id)?.get(Health);
    for (const x of this.s.people.opinions.causes(c.p.id, now)) {
      const same = out.find((y) => y.why === `you ${mine(x.why)}`);
      if (same) same.value += x.value * THINKS;
      else out.push({ why: `you ${mine(x.why)}`, value: x.value * THINKS });
    }
    const hunger = c.hunger ?? 0, sick = this.party.keep.sick(c);
    if (hunger >= HUNGRY) out.push({ why: hunger >= FAMISHED ? 'famished' : 'hungry', value: hunger >= FAMISHED ? -30 : -12 });
    if (sick >= 2) out.push({ why: 'sick', value: -6 });
    if (h && h.summary().bar < 0.7) out.push({ why: 'hurt', value: -6 });
    if ((c.wage && now - c.paidTo > 8 * DAY) || (c.due && now - (c.dueAt ?? now) > DAY)) out.push({ why: 'the pay is late', value: -12 });
    const over = this.party.list.length - this.party.most().well;
    if (over > 0) out.push({ why: 'there are more of us than you can lead', value: CROWD * over });
    if (c.grief) {
      const v = c.grief.v * Math.pow(0.5, (now - c.grief.t) / (GRIEF_HALF * DAY));
      if (v <= -1) out.push({ why: `grieving for ${c.grief.who}`, value: v });
    }
    if (c.sworn) out.push({ why: 'sworn to you', value: 15 });
    if (c.wish?.state === 'failed') out.push({ why: 'what they asked of you was never done', value: -8 });
    if (c.quarrel) out.push({ why: `a quarrel with ${c.quarrel.name}`, value: -10 });
    let warm = 0;
    for (const o of this.party.list) {
      if (o === c || o.mode !== c.mode) continue;
      const v = this.bond(c, o);
      if (v >= FRIENDS && warm < 12) {
        out.push({ why: `glad of ${o.p.given}`, value: 6 });
        warm += 6;
      } else if (v <= HATRED) out.push({ why: `hates ${o.p.given}`, value: -18 });
      else if (v <= GRUDGE) out.push({ why: `cannot abide ${o.p.given}`, value: -8 });
    }
    return out.filter((x) => Math.abs(x.value) >= 1).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  }
  value(c: Companion): number {
    return HALE + this.reasons(c).reduce((t, x) => t + x.value, 0) + (c.p.traits.includes('Content') ? 4 : 0) - (c.p.traits.includes('Cynical') ? 4 : 0);
  }
  mood(c: Companion): Mood {
    return c.notice ? 'leaving' : moodOf(this.value(c));
  }

  // ---- As time passes -------------------------------------------------------------------------------

  /** Each turn: a fight come through together. */
  turn(): void {
    const on = this.s.state.mode === 'local' && this.party.fight.enemies().length > 0;
    if (this.fought && !on && !this.s.state.dead && !this.s.state.yielded && !this.s.health()?.senseless() && this.s.state.mode === 'local') {
      const l = this.party.following().filter((c) => (this.s.people.person(c.p.id)?.present));
      for (const [a, b] of this.pairs(l)) this.stir(a, b, 3);
      this.saw('victory');
    }
    this.fought = on;
  }

  hour(now: number): void {
    for (const c of this.party.list) this.sourness(c, now);
    this.wordOf(now);
    const day = Math.floor(now / DAY);
    if (day === this.day) return;
    const first = this.day < 0;
    this.day = day;
    if (first) return;
    for (const [k, t] of this.felt) if (now - t > DAY) this.felt.delete(k);
    for (const c of this.party.list) if (c.quarrel && now - c.quarrel.t > 3 * DAY) c.quarrel = undefined;
    const danger = this.s.pursuer() !== null;
    for (const [a, b] of this.pairs()) {
      // The road wears people together, or wears on them.
      const v = this.bond(a, b);
      this.stir(a, b, v <= GRUDGE ? -0.5 : 0.7);
      if (v > GRUDGE || danger || a.quarrel || b.quarrel || this.g.dice.random() >= 0.18) continue;
      a.quarrel = { id: b.p.id, name: b.p.given, t: now };
      b.quarrel = { id: a.p.id, name: a.p.given, t: now };
      this.stir(a, b, -4);
      this.g.say(`${a.p.given} and ${b.p.given} fall out over ${QUARRELS[Math.floor(this.g.dice.random() * QUARRELS.length)]}, and it is not about that at all. (Shift+O, or talk to one of them, to settle it.)`);
    }
  }

  /** One gone sour says what is wrong; and, that not mended, gives notice. Mended, they stay. */
  private sourness(c: Companion, now: number): void {
    const v = this.value(c), m = moodOf(v);
    if (m !== 'sour' && m !== 'leaving') {
      if (v > -8) {
        c.sour = undefined;
        if (c.notice === 'sour') {
          c.notice = undefined;
          this.g.say(`${c.p.given} has thought better of leaving you.`);
        }
      }
      return;
    }
    c.sour ??= { t: now };
    const days = (now - c.sour.t) / DAY, worst = this.reasons(c).filter((x) => x.value < 0);
    if (!c.sour.told && (days >= SOUR_SAYS || m === 'leaving') && c.mode === 'follow') {
      c.sour.told = true;
      this.g.say(`${c.p.given} takes you aside. "${this.complaint(worst)}"`);
    } else if (c.sour.told && days >= (m === 'leaving' ? SOUR_LEAVES / 2 : SOUR_LEAVES) && !c.notice) {
      c.notice = 'sour';
      this.g.say(`${c.p.given}: "I have had enough of this. The next town we come to, I go my own way."`);
    }
  }
  /** What is wrong, as they would say it, and what would mend it. */
  private complaint(worst: { why: string }[]): string {
    const w = worst[0]?.why ?? '';
    if (/hungry|famished|let me go hungry/.test(w)) return 'I cannot march on an empty belly. Feed us, or I am gone.';
    if (/pay is late|slow to pay|never paid/.test(w)) return 'I am owed, and I am tired of asking. Pay me what I am due.';
    if (/more of us/.test(w)) return 'There are too many of us, and nobody at the head. Let somebody go, or learn to lead.';
    if (/cannot abide|hates|quarrel/.test(w)) return `I will not share a fire with ${w.replace(/^.*(abide|hates|with) /, '')} much longer. Settle it, or choose between us.`;
    if (/grieving/.test(w)) return `I keep looking round for ${w.replace('grieving for ', '')}. I do not know that I have the heart for this any more.`;
    if (/sick|hurt/.test(w)) return 'I am in no state for this. Let us lie up somewhere until I am on my feet.';
    return w ? `It sits ill with me that ${w}. Do better by us, or I cannot stay.` : 'I am not happy, and I think you know it.';
  }

  /** Asked to stay by one who gave notice, or is sour: a promise, if they will hear it (Persuasion, or a leader's word). */
  plead(c: Companion): string {
    const a = this.s.player, now = this.g.time;
    if (!a) return '';
    c.pleaded = now;
    const sk = a.get(Skills), skill = (sk?.effective('leadership') ?? 0) > (sk?.effective('persuasion') ?? 0) ? 'leadership' : 'persuasion';
    const r = check(a, skill, { difficulty: DC.easy + Math.round(Math.max(0, -this.value(c)) / 2), now });
    if (!r.ok) return r.grade === 'fumble' ? 'Do you hear yourself? No.' : 'Words. I have had words from you before.';
    this.s.people.opinions.add(c.p.id, c.p.name, 'gave me your word to do better', r.grade === 'fine' ? 30 : 20, now, 6);
    if (c.notice === 'sour') c.notice = undefined;
    c.sour = undefined;
    return 'Well. I will hold you to that. A while longer, then.';
  }

  /** A quarrel settled between two, or made worse (Leadership). */
  settle(c: Companion): string {
    const a = this.s.player, o = c.quarrel ? this.party.of(c.quarrel.id) : undefined;
    if (!a || !c.quarrel || !o) {
      c.quarrel = undefined;
      return 'That is done with.';
    }
    const r = check(a, 'leadership', { difficulty: DC.easy, now: this.g.time, learn: 2 });
    this.g.time += 600;
    this.s.practice.flush();
    if (!r.ok) {
      this.stir(c, o, r.grade === 'fumble' ? -12 : -3);
      c.asked = this.g.time;
      return r.grade === 'fumble' ? 'So you are on their side. I might have known.' : 'It is not so easily mended as that.';
    }
    this.stir(c, o, r.grade === 'fine' ? 28 : 18);
    c.quarrel = o.quarrel = undefined;
    this.g.say(`You sit ${c.p.given} and ${o.p.given} down together, and hear them both out. They shake hands on it.`);
    return 'It was a small thing. Let it lie.';
  }

  // ---- Asked, and at the fire -----------------------------------------------------------------------

  /** "How is it with you?": their mood, and the weightiest of its reasons, in their words. */
  tells(c: Companion): string {
    const m = this.mood(c), all = this.reasons(c), up = all.find((x) => x.value > 0), down = all.find((x) => x.value < 0);
    const head = { content: 'Well enough that I would not be elsewhere.', steady: 'I have no complaint.', uneasy: 'I have been easier in my mind.', sour: 'Badly, since you ask.', leaving: 'I am going, and you know why.' }[m];
    return `${head}${down ? ` ${say1(down.why)}` : ''}${up ? ` ${down ? 'Still, ' : ''}${down ? low(say1(up.why)) : say1(up.why)}` : ''}`;
  }
  /** "What matters to you?": a thing they care for, learnt; one a day. */
  confides(c: Companion): string {
    const now = this.g.time, day = Math.floor(now / DAY), v = this.s.people.opinions.of(c.p.id, now);
    if (v < -12) return 'Nothing I would tell you.';
    const old = this.known(c);
    if (c.confided === day && old.length) return CARES[old[old.length - 1]].says;
    const x = this.learn(c);
    c.confided = day;
    return x ? CARES[x].says : `You know me well enough by now: ${listAnd(old.map((y) => CARES[y].name))}.`;
  }

  /** So many things said or seen about the fire. */
  fireside(n: number): string[] {
    const l = this.party.keep.by(), out: string[] = [], d = () => this.g.dice.random(), pick = <T>(x: readonly T[]) => x[Math.floor(d() * x.length) % x.length];
    if (!l.length) return out;
    const two = this.pairs(l), told = new Set<string>();
    for (let i = 0; i < 12 && out.length < n; i++) {
      const c = pick(l), x = d();
      let line = '';
      const grief = told.has('grief') ? undefined : l.find((y) => y.grief && (this.g.time - y.grief.t) / DAY < 6);
      if (grief && x < 0.3) {
        told.add('grief');
        line = `${grief.p.given} sets a cup by for ${grief.grief!.who}, and nobody says anything.`;
      }
      else if (two.length && x < 0.55) {
        const [a, b] = d() < 0.5 ? pick(two) : ([...pick(two)].reverse() as [Companion, Companion]), v = this.bond(a, b);
        const t = v >= 18 ? pick(WARM) : v <= -15 ? pick(COLD) : '';
        // (Not the same gesture twice of an evening.)
        if (t && !told.has(t)) {
          told.add(t);
          line = t.replaceAll('{a}', a.p.given).replaceAll('{b}', b.p.given);
        }
      } else if (x < 0.7 && this.cares(c).some((id) => !c.cares?.includes(id)) && this.s.people.opinions.of(c.p.id, this.g.time) > -12) {
        const id = this.learn(c)!;
        line = `${c.p.given}, looking into the fire: "${CARES[id].says}"`;
      } else {
        const own = TALES.filter(([re]) => re.test(`${c.p.trade} ${c.sort in SORTS ? SORTS[c.sort as HireSort].name : ''}`.toLowerCase())).flatMap(([, t]) => t), t = pick(own);
        if (!c.tales?.includes(t.slice(0, 24))) {
          c.tales = [...(c.tales ?? []), t.slice(0, 24)].slice(-8);
          line = `${c.p.given}: ${t}`;
        }
      }
      if (line && !told.has(line)) {
        told.add(line);
        out.push(line);
      }
    }
    return out;
  }

  /** An hour given to the company at the fire: they are the better for it, once a day. Returns what was said. */
  sit(): string[] {
    const now = this.g.time, day = Math.floor(now / DAY), l = this.party.keep.by();
    const out = this.fireside(3);
    for (const [a, b] of this.pairs(l)) this.stir(a, b, 2);
    for (const c of l) {
      if (c.sat === day) continue;
      c.sat = day;
      this.s.people.opinions.add(c.p.id, c.p.name, 'sat with us by the fire', 3, now, 12);
    }
    this.saw('fireside');
    this.s.player?.get(Skills)?.practise('leadership', 0.4, now);
    return out;
  }

  // ---- Parting, and coming back ---------------------------------------------------------------------

  /** One has gone their own way: kept in mind, and to be found where they were hired. */
  parted(c: Companion, why: string, actor?: ActorData, at?: { x: number; y: number }): void {
    const now = this.g.time, hired = c.sort in SORTS;
    const f: Former = { p: c.p, sort: c.sort, terms: c.terms, t: now, days: Math.max(1, Math.round((now - c.since) / DAY)), why, ...(hired ? (c.from ? { site: c.from } : {}) : { site: this.homeOf(c.p) }), ...(actor ? { actor } : {}), ...(c.cares ? { cares: c.cares } : {}), ...(c.drift ? { drift: c.drift } : {}) };
    this.former = [f, ...this.former.filter((x) => x.p.id !== c.p.id)].slice(0, KEPT);
    this.asWere.delete(c.p.id);
    if (hired && f.site) this.goesHome(f, at);
    else if (!hired) this.walksHome(f, at);
    for (const o of this.party.list) if (o !== c && this.bond(o, c) >= FRIENDS) this.s.people.opinions.add(o.p.id, o.p.name, `let ${c.p.given} go`, -5, now, 14);
    this.clean(c.p.id);
  }

  /** Where a friend or kin lives: their home on the map, by its settlement's name if it is known. */
  private homeOf(p: PlacedPerson): Base {
    const [lon, lat] = this.s.travel.frame.toLL([(p.home.x + 0.5) * TILE_M, -(p.home.y + 0.5) * TILE_M]), x = (p.home.x + 0.5) * TILE_M, y = -(p.home.y + 0.5) * TILE_M;
    const town = this.g.sites.filter((t) => t.z === undefined && Math.hypot(t.x - x, t.y - y) <= t.radiusM * 1.2).sort((a, b) => a.radiusM - b.radiusM)[0];
    return { id: town?.id ?? `home:${p.homeId}`, name: town?.name ?? p.homeName ?? 'home', lon, lat };
  }

  /** A friend or kin sets out for home on foot, and is not to be found there until they arrive (from play, 22 December 2026). */
  private walksHome(f: Former, at?: { x: number; y: number }): void {
    const s = this.s, [lon, lat] = at ? s.travel.frame.toLL([(at.x + 0.5) * TILE_M, -(at.y + 0.5) * TILE_M]) : s.travel.party(), days = friendDays(kmBetween(lon, lat, f.site!.lon!, f.site!.lat!));
    f.back = f.t + days * DAY;
    if (days) this.g.say(`${f.p.given} sets out for home${f.site!.name === 'home' ? '' : `, in ${f.site!.name}`}: some ${Math.max(1, Math.round(days))} days on the road.`);
  }

  /** Whether a friend or kin is still on the road home: their town is without them (world/population.ts, `hiredAway`). */
  away(id: string): boolean {
    const f = this.former.find((x) => x.p.id === id);
    return !!f && !(f.sort in SORTS) && !this.home(f);
  }
  /** One home again after travelling with the wanderer, as they were when they parted, their wounds mended by the days since (world/population.ts, `keptActor`). */
  actor(id: string): Actor | undefined {
    const had = this.asWere.get(id);
    if (had) return had;
    const f = this.former.find((x) => x.p.id === id && !(x.sort in SORTS));
    if (!f?.actor) return undefined;
    const a = Actor.fromJSON(f.actor), h = a.get(Health), now = this.g.time;
    if (h && now > h.time) h.advance(Math.min(60 * DAY, now - h.time), {}, now);
    this.asWere.set(id, a);
    return a;
  }
  private asWere = new Map<string, Actor>();

  /**
   * One hired sets out for the hall they were hired at, as long on the road as it is far; or, a long way from it, may look for
   * work nearer by: here, if there is a hall, an inn or a market for them, else at the nearest town that has one.
   */
  private goesHome(f: Former, at?: { x: number; y: number }): void {
    const s = this.s, [lon, lat] = at ? s.travel.frame.toLL([(at.x + 0.5) * TILE_M, -(at.y + 0.5) * TILE_M]) : s.travel.party(), here = at ? null : s.hereSite();
    const go = (home: Base, km: number, told: boolean): void => {
      f.site = home;
      f.back = f.t + homeDays(km) * DAY;
      const days = Math.round(homeDays(km));
      if (told && days > 2) this.g.say(`${f.p.given} sets out for ${home.name}: some ${days} days on the road.`);
    };
    const weigh = (home: Base & { lon: number; lat: number }): void => {
      const km = kmBetween(lon, lat, home.lon, home.lat), fond = s.people.opinions.of(f.p.id, this.g.time) >= 20;
      const stays = (hashString(`${f.p.id}#settles#${f.t}`) % 1000) / 1000 < settlesChance(km, fond);
      const settle = (town: SiteInfo, off: number): boolean => {
        const pl = town.id === home.id ? undefined : placeFor(town, f.sort as HireSort);
        if (!pl) return false;
        go({ id: town.id, name: town.name, lon: town.lon, lat: town.lat, place: pl.id, placeName: pl.name }, off, false);
        this.g.say(`${home.name} is a long way off: ${f.p.given} means to look for work ${town.id === here?.id ? 'here' : `at ${town.name}`} instead, at ${pl.name}.`);
        return true;
      };
      if (stays && here && settle(here, 0)) return;
      go(home, km, !stays);
      if (stays) background(this.nearby(lon, lat).then((towns) => {
        // (Hired again, or gone from mind, since it was asked.)
        if (!this.former.includes(f)) return;
        for (const t of towns) if (settle(t, kmBetween(lon, lat, t.lon, t.lat))) return;
        go(home, km, true);
      }), 'the company');
    };
    const home = f.site!;
    f.back = f.t + DAY;
    if (home.lon !== undefined && home.lat !== undefined) weigh({ ...home, lon: home.lon, lat: home.lat });
    else if (home.id !== here?.id) background(s.world.site(home.id).then((r) => {
      if (r.site && this.former.includes(f)) weigh({ ...home, lon: r.site.lon, lat: r.site.lat });
    }), 'the company');
  }

  /** The towns within reach of a place, the nearest first (asked of the worker). */
  async nearby(lon: number, lat: number, within = SETTLE_KM, most = 4): Promise<SiteInfo[]> {
    const s = this.s, [x, y] = s.travel.frame.fromLL(lon, lat), near = (await s.world.sitesNear?.(x, y, within * 1000)) ?? [], out: SiteInfo[] = [];
    const towns = near.filter((t) => t.tier === 'town' || t.tier === 'city').sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y)).slice(0, most);
    for (const t of towns) {
      const site = (await s.world.site(t.id)).site;
      if (site) out.push(site);
    }
    return out;
  }

  /** Whether one is at their hall by now, or still on the road to it. */
  home(f: Former): boolean {
    return this.g.time >= (f.back ?? f.t + DAY);
  }

  /** One has died: those who were close to them grieve, and nobody forgets who led them there. */
  lost(c: Companion): void {
    const now = this.g.time, site = this.s.hereSite();
    for (const o of this.party.list) {
      const v = this.bond(o, c);
      if (v <= GRUDGE) continue;
      o.grief = { who: c.p.given, t: now, v: v >= FRIENDS ? -28 : -10 };
      this.s.people.opinions.add(o.p.id, o.p.name, `led ${c.p.given} to their death`, v >= FRIENDS ? -12 : -5, now, 30);
      if (v >= FRIENDS) this.g.say(`${o.p.given} kneels by ${c.p.given}, and will not be spoken to.`);
    }
    this.fallen.push({ name: c.p.name, t: now, where: site?.name ? `at ${site.name}` : this.s.belowLand() ? 'below ground' : 'in the wild' });
    this.former = this.former.filter((f) => f.p.id !== c.p.id);
    this.clean(c.p.id);
  }
  private clean(id: string): void {
    for (const o of this.party.list) if (o.quarrel?.id === id) o.quarrel = undefined;
  }

  /** Those who once travelled with the wanderer, now looking for work at a place. */
  back(siteId: string, placeId: string, at: Hires): Former[] {
    return this.former.filter((f) => f.site?.id === siteId && f.sort in SORTS && !!f.actor && (f.site.place ? f.site.place === placeId : seeksAt(at, f.sort)) && this.home(f) && this.free(f) && !this.s.people.dead.has(f.p.id));
  }
  /** Whether one who has parted is free this week, or away at other work: three weeks in five, and more for one who hopes to see the wanderer again. */
  free(f: Former): boolean {
    const fond = this.s.people.opinions.of(f.p.id, this.g.time) >= 20, week = Math.floor(this.g.time / (7 * DAY));
    return hashString(`${f.p.id}#free#${week}`) % 100 < (fond ? 80 : 60);
  }
  forget(id: string): Former | undefined {
    const f = this.former.find((x) => x.p.id === id);
    this.former = this.former.filter((x) => x !== f);
    return f;
  }

  /** In a town where one who thinks well of the wanderer is looking for work: word of it, now and then. */
  private wordOf(now: number): void {
    const here = this.s.hereSite();
    if (!here) return;
    const f = this.former.find((x) => x.site?.id === here.id && x.sort in SORTS && x.actor && this.home(x) && this.free(x) && now - x.t > 3 * DAY && now - (x.told ?? -1e9) > 10 * DAY && this.s.people.opinions.of(x.p.id, now) >= 8 && !this.s.people.dead.has(x.p.id));
    if (!f) return;
    f.told = now;
    this.g.say(`Word reaches you that ${f.p.name}, who travelled with you, is in ${here.name} and looking for work${f.site?.placeName ? `, at ${f.site.placeName}` : ''}.`);
  }

  export(): MindSave {
    return { ...(this.bonds.size ? { bonds: Object.fromEntries([...this.bonds].map(([k, v]) => [k, Math.round(v * 10) / 10])) } : {}), ...(this.former.length ? { former: this.former.map((f) => (this.asWere.has(f.p.id) ? { ...f, actor: this.asWere.get(f.p.id)!.toJSON() } : f)) } : {}), ...(this.fallen.length ? { fallen: this.fallen } : {}) };
  }
  import(d: MindSave | undefined): void {
    this.bonds = new Map(Object.entries(d?.bonds ?? {}).filter(([, v]) => typeof v === 'number'));
    this.former = [...(d?.former ?? [])];
    this.asWere.clear();
    this.fallen = [...(d?.fallen ?? [])];
    this.day = -1;
    this.fought = false;
    this.felt.clear();
  }
}

/** A cause as they hold it, said of the wanderer in the window: "paid me what I was owed" to "paid them what they were owed". */
const mine = (why: string): string => why.replace(/\bmy life\b/, 'their life').replace(/\bI was\b/g, 'they were').replace(/\bme\b/g, 'them').replace(/\bmy\b/g, 'their').replace(/\bus\b/g, 'them all').replace(/^was\b/, 'were').replace(/^sent\b/, 'sent');
/** And in their own mouth. */
const say1 = (why: string): string => {
  const w = why.replace(/^you (.*)$/, (_m, x: string) => `you ${x.replace(/\bthem all\b/g, 'us').replace(/\bthey were\b/g, 'I was').replace(/\btheir\b/g, 'my').replace(/\bthem\b/g, 'me')}`);
  const t = /^(hungry|famished|sick|hurt)$/.test(w) ? `I am ${w}` : /^grieving|^glad/.test(w) ? `I am ${w}` : /^cannot/.test(w) ? `I ${w}` : /^hates/.test(w) ? `I hate${w.slice(5)}` : /^a quarrel/.test(w) ? `There is ${w}` : w;
  return `${t.charAt(0).toUpperCase()}${t.slice(1)}.`;
};
const low = (t: string): string => (/^I\b/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
