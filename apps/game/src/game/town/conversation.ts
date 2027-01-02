/**
 * Talking with someone (from play, 27 November 2026; docs/design/npcs.md): a conversation of
 * questions, answered by how the person regards the wanderer, with the social skills to draw out
 * more.
 *
 * - **Asked:** who they are (their name, and their trade), about themselves (their household and
 *   kin, their character, and to a friend their past and what they think of their neighbours),
 *   where this is, what is near, the news and rumours (the places of note about, the lairs and
 *   ruins of the country, the law, the talk of their neighbours), and, of those who sell, their
 *   wares.
 * - **What they know of** (game/town/topics.ts): the realm, its past, the law, the plants, the beasts,
 *   the markets and the gods, by their trade and standing; a list of its own (`group: 'about'`).
 * - **The busy:** some at work or on their way have no time (`isBusy`): they answer nothing until held
 *   some other way, or found at a better hour.
 * - **Regard** (their own opinion and half the town's): hostile (−40 and worse), they will not talk
 *   but to insult; cold (to −12), only the plainest answers; neutral, their name, the way and a
 *   rumour; well disposed (12 and up), about themselves; warm (35 and up), their past, their
 *   opinions, and more rumours. What they tell is remembered (world/opinions.ts, `told`).
 * - **The social skills** each try once a conversation, and one that failed is not tried on the
 *   same person again for six hours (`AGAIN_S`): Persuasion coaxes (20 more regard for the talk, 30
 *   on a fine check); Intimidation frightens it out of the timid (30 more, but they think the worse
 *   of the wanderer, and the bold take offence); Deception (a lie about one's business, 25 more) wins
 *   trust until it is found out; and coin buys an answer, gladly from the poor, while the watch may
 *   take a bribe amiss. They are shown as a list of their own (`group: 'ways'`; `shownOptions`).
 *
 * - **Language** (from play, 30 November 2026; world/speech.ts, `grasp`): with no tongue in common
 *   (below 20), the wanderer can only make themself understood by signs: a seller's wares and the
 *   keeper's place can still be pointed at, coin offered, a threat made, things handed over, and
 *   farewell said; nothing asked. With a little of it (20 to 39), the simplest questions: who,
 *   where, what is near, where someone lives. Talk of themselves, news, work and its taking up,
 *   and Persuasion and Deception need 40 and more (`GRASP`). They speak the tongue the wanderer
 *   knows best, unless the wanderer chooses another of theirs ("Speak in…", among the other ways;
 *   kept for each person): to learn it by hearing it, or to please them with their own (5 more
 *   regard for the talk, when another tongue would have done).
 *
 * Proposed numbers, to tune in play.
 */
import { HALL_TAGS } from '../economy/hall-trade';
import { BOAT_FEE } from '../water/boats';
import { drinkMods, inDrink } from './tipplers';
import { poisonous } from '../../rules/oils';
import { jobFor, whyNot as whyNotJob, type Job } from '../economy/earning';
import { careFor } from '../../rules/treatment';
import { fitAll, fitFee, fitterOf, toFit } from '../wanderer/fitting';
import { BENCH_FEE, BENCH_HOURS, benchOf } from '../crafting';
import { BENCHES } from '../../rules/crafting';
import { GIFT_FEE } from '../magic/cursing';
import { itemName } from '../../actors/items/item';
import { FERRY_FARE, HIRE_BASE } from '../deep/deep';
import { check, DC } from '../../actors/checks';
import { Identity, Skills, moneyText } from '../../actors/components/index';
import { Inventory } from '../../actors/items/inventory';
import { Illness } from '../../actors/illness';
import { callName } from '../../world/folk-fight';
import { TILE_M } from '@worldforge/core/local/chunk';
import { isWatch } from '../../world/folk-fight';
import { opinionWords, type Told } from '../../world/opinions';
import { grasp, nativeOf, spokenTongue, tongues } from '../../world/speech';
import { CULTURES } from '@worldforge/core/names/cultures';
import { fluencyWord } from '../../actors/data/skills';
import type { Resident } from '../../world/population';
import { greeting, lineOf, vary } from '../../world/talk';
import { BUSY, FAREWELL, INSULTS, LOOK_ABOUT, NO_GOSSIP, NO_MORE, NO_NEWS, temperOf } from '../../world/talk-lines';
import { TOPICS, type TopicId } from './topics';
import type { SitePlace } from '../../worker/protocol';
import { CARES, caresBy } from '../../rules/party-mind';
import { valuesOf } from '../../rules/values';
import { bearing, cap, compassWord } from '../../util';
import { hashString } from '@worldforge/core/gen/rng';
import { shownName } from './person-card';
import { isGuarded, NAME_REFUSED, TRADE_REFUSED } from '../../world/guarded';
import type { Quest } from '../quests';
import type { PlaySession } from '../session';

export interface TalkOption {
  id: string;
  label: string;
  why?: string | null;
  /** Shown apart from the questions (the social skills and coin; what they may know of: screens/talk.ts). */
  group?: 'ways' | 'about';
}

/** Trades that sell to passers, and the shop each keeps (screens/shop.ts tags). */
const SELLERS: [RegExp, string][] = [
  // Traders from below (game/deep/deep-ties.ts): the goods of the deep, from their packs.
  [/from below/, 'deep:market'],
  // The merchants of the dwarves' halls (game/economy/hall-trade.ts), before the merchants and traders.
  [/ironmonger/, 'ironmonger'], [/gem merchant/, 'gems'], [/hall trader/, 'hallfactor'],
  // A jeweller, goldsmith or silversmith (crafting.md, Jewellery), before the smiths.
  [/jeweller|goldsmith|silversmith|lapidary/, 'jeweller'],
  [/smith|armourer|weaponsmith|founder|cutler/, 'smithy'], [/tailor|seamstress|weaver|draper|clothier|hatter|cobbler|shoemaker/, 'tailor'],
  [/apothecary|herbalist|physician|wise woman|cunning/, 'apothecary'], [/alchemist/, 'alchemist'], [/witch/, 'witch'], [/butcher|fishmonger/, 'butcher'], [/baker/, 'bakery'],
  [/merchant|trader|shopkeeper|chandler|grocer|hawker|pedlar|stallholder|market|general|sutler/, 'market'], [/pawn/, 'pawnshop'],
  [/innkeeper|tapster|tavern|alewife|brewer/, 'market'],
];

/** The keys of the options shown, in order (screens/talk.ts). */
export const TALK_KEYS = [...'1234567890abcdefghijklmnopqrstuvwxyz'];

export type ShownOption = TalkOption & { key: string };

/** The lists of a talk: the questions; what they may know of; the social skills and coin. */
export type TalkPage = 'main' | 'about' | 'ways';

/**
 * The options a talk shows, each with its key: the questions (Farewell last, with the ways to the
 * other two lists before it), or one of the other lists, with a way back.
 */
export function shownOptions(all: TalkOption[], page: TalkPage, over: boolean): ShownOption[] {
  const of = (p: TalkPage) => all.filter((o) => o.group === p);
  let list: TalkOption[];
  if (page !== 'main' && of(page).length && !over) list = [...of(page), { id: '@back', label: 'Back to the questions' }];
  else {
    const main = all.filter((o) => !o.group), bye = main.filter((o) => o.id === 'bye');
    list = [...main.filter((o) => o.id !== 'bye'), ...(of('about').length && !over ? [{ id: '@about', label: 'What do you know of...' }] : []), ...(of('ways').length && !over ? [{ id: '@ways', label: 'Try another way...' }] : []), ...bye];
  }
  return list.map((o, i) => ({ ...o, key: TALK_KEYS[i] ?? '' }));
}

/** How much of their tongue the wanderer needs to ask the simplest questions, and to talk at all freely. */
export const GRASP = { simple: 20, talk: 40 };

/** Bribes offered, in copper. */
export const BRIBES = [2, 5, 10];

/**
 * A social way that failed is not tried on the same person again for a while (from play, 28
 * November 2026): otherwise a talk could be ended and begun again to roll once more for free. The
 * failure is kept as a small cause of their opinion (so it is saved), and looked for here.
 */
export const AGAIN_S = 6 * 3600;
const FAILED: Record<'persuade' | 'intimidate' | 'deceive', string> = { persuade: 'would not be talked round', intimidate: 'would not be cowed', deceive: 'lied to me' };

/** Who dresses wounds, and how well (0 to 1; backlog W12): surgeons best, then physicians, nurses and barbers, the rest who heal. */
export function dresserSkill(trade: string): number | null {
  if (/surgeon/i.test(trade)) return 0.9;
  if (/physician|infirmar/i.test(trade)) return 0.85;
  if (/nurse|nursing|barber|leech/i.test(trade)) return 0.75;
  if (/healer|herbalist|cunning|wise woman|midwife|monk|\bnun\b|friar/i.test(trade)) return 0.65;
  return null;
}

/** What a healer asks to look someone over (copper), by their trade; null: not a healer. Priests ask nothing. */
export function healerFee(trade: string): number | null {
  if (/priest|monk|\bnun\b|friar|abbot|abbess|infirmar|nursing (sister|brother)/i.test(trade)) return 0;
  if (/physician|surgeon|leech|apothecary|healer|herbalist|barber|cunning|wise woman|midwife/i.test(trade)) return 15;
  if (/\bnurse\b/i.test(trade)) return 8;
  return null;
}

export class Conversation {
  /** The lines of the talk so far (the screen shows them). */
  readonly lines: { who: 'them' | 'you' | 'note'; text: string }[] = [];
  /** A lift to their regard for this talk (persuaded, frightened, deceived, paid). */
  private lift = 0;
  /** The social ways tried this talk. */
  readonly tried = new Set<string>();
  /** The talk is over (they turned away, or were found out). */
  over = false;
  /** A guarded one brought round (won over, or paid): they will say who they are. */
  private opened = false;
  /** Too busy to stop, unless they are held some other way. */
  private busy = false;
  /** How many times they have been spoken to today, and the lines of their own they have said this talk. */
  private turn = 0;
  private remarks = 0;
  /** Rumours told this talk (so as not to repeat). */
  private heard = new Set<string>();
  /** Work they have offered this talk (game/quests.ts). */
  private offer: Quest | null = null;
  /** A day's work they have offered (E6: game/economy/earning.ts). */
  private dayJob: Job | null = null;

  constructor(private readonly s: PlaySession, readonly r: Resident) {}

  private get g() {
    return this.s.game;
  }

  /** What they think of the wanderer: their own regard, what the place says of them (game/law/reputation.ts), and the talk's lift. */
  regard(): number {
    const ops = this.s.people.opinions, t = this.g.time;
    return ops.of(this.r.p.id, t) + this.s.reputation.attitude(this.r) + this.lift;
  }

  /** How they regard the wanderer, in words. */
  mood(): string {
    return opinionWords(this.regard());
  }

  name(): string {
    return shownName(this.r, this.s.people);
  }

  private say(text: string): void {
    this.lines.push({ who: 'them', text: this.s.people.voice(this.r, text, this.r.p.name) });
  }

  private note(text: string): void {
    this.lines.push({ who: 'note', text });
  }

  /** A word with one of the fey; and what it says is the last of it, if it goes. */
  private fey(id: string): void {
    const light = this.s.fey.kindOf(this.r.p.id) === 'will_o_wisp', said = this.s.fey.choose(this.r, id);
    if (light) this.note(said);
    else this.say(said);
    this.over = !this.r.present || light;
  }

  private learn(what: Told[]): Told[] {
    return this.s.people.opinions.learn(this.r.p.id, this.r.p.name, what, this.g.time);
  }

  /** How well the wanderer and they understand each other (world/speech.ts). */
  grasp(): { level: number; tongue: string; culture: number } {
    return grasp(this.r, this.s.player?.get(Skills), this.s.townCulture(), this.s.spokenWith.get(this.r.p.id));
  }

  /**
   * The other tongues the wanderer could speak with them ("Speak in…"): those they speak that the
   * wanderer knows at least a few words of; and, once one is chosen, a way back to the one that
   * suits best.
   */
  private tongueOptions(): TalkOption[] {
    const sk = this.s.player?.get(Skills), town = this.s.townCulture(), native = nativeOf(sk);
    const now = this.grasp().culture, out: TalkOption[] = [];
    for (const c of tongues(this.r, town, native)) {
      const level = c === native ? 100 : sk?.speaks(c) ?? 0;
      if (c === now || level <= 0 || !CULTURES[c]?.language) continue;
      out.push({ id: `tongue:${c}`, label: `Speak in ${CULTURES[c].name} (yours: ${fluencyWord(level)})`, group: 'ways' });
    }
    if (this.s.spokenWith.has(this.r.p.id) && spokenTongue(this.r, sk, town) !== now) out.push({ id: 'tongue:auto', label: 'Speak in whatever tongue we both know best', group: 'ways' });
    return out;
  }

  /** Speaks with them in another tongue from now on (kept for them), or back to the one that suits best. */
  private speakIn(id: string): void {
    const pid = this.r.p.id;
    if (id === 'tongue:auto') this.s.spokenWith.delete(pid);
    else this.s.spokenWith.set(pid, Number(id.slice('tongue:'.length)));
    const gr = this.grasp();
    // Their own tongue, spoken well enough to be followed, pleases them (once a talk).
    if (gr.culture === this.r.p.culture && gr.level >= GRASP.simple && !this.tried.has('own-tongue') && spokenTongue(this.r, this.s.player?.get(Skills), this.s.townCulture()) !== gr.culture) {
      this.tried.add('own-tongue');
      this.lift += 5;
      this.say('You speak our tongue! Good, good.');
    } else this.say('As you wish.');
    if (gr.level < GRASP.simple) this.note(`You know too little ${gr.tongue} to follow much of what is said.`);
    else if (gr.level < GRASP.talk) this.note(`In ${gr.tongue}, you can manage only the simplest questions.`);
  }

  /** Why an option cannot be asked for want of their tongue (below `need`), or null. */
  private tongueBars(need: number): string | null {
    const gr = this.grasp();
    if (gr.level >= need) return null;
    return gr.level < GRASP.simple ? `You share no language with them (they speak ${gr.tongue}).` : `You do not know enough ${gr.tongue} for that.`;
  }

  /** The greeting: a well enough disposed person gives their name at once. */
  begin(said: number): void {
    const me = this.s.player?.get(Identity)?.d.given ?? 'traveller';
    const v = this.regard(), met = this.s.people.opinions.knows(this.r.p.id), t = this.g.time;
    this.turn = said;
    // One of the fey, who have a way of talking of their own (game/fey/fey.ts).
    const fey = this.s.fey.greets(this.r);
    if (fey !== null) {
      if (fey) this.say(fey);
      else this.note('It hangs there, a little out of reach, and does not answer.');
      return;
    }
    // What they may be asked of is looked up while the first words are said (game/town/topics.ts).
    this.s.topics.prepare(this.r);
    this.busy = v > -12 && v < 12 && this.isBusy();
    if (this.busy) {
      const words = vary(`${this.r.p.id}#busy#${Math.floor(t / 3600)}`, BUSY[temperOf(this.r.p.traits)].map((x) => x ?? ''), said);
      if (words) this.say(words);
      this.note(`${cap(this.name())} ${words ? 'goes on with what they were about' : 'does not look up'}. (Try another way to hold ${this.r.p.female ? 'her' : 'him'}, or come back in an hour.)`);
      return;
    }
    this.say(greeting(this.r, v, met, (t % 86400) / 3600, me, Math.floor(t / 86400), said, this.wet()));
    if (v <= -40) {
      this.note(`${cap(this.name())} turns away from you.`);
      this.over = true;
      return;
    }
    const gr = this.grasp();
    if (gr.level < GRASP.simple) {
      const nm = this.name(), who = /^(A|An|The) /.test(nm) ? `${nm.charAt(0).toLowerCase()}${nm.slice(1)}` : nm;
      this.note(`You share no language with ${who}, who speaks ${gr.tongue}: you can make yourself understood only by signs.`);
      return;
    }
    // One who is hurt is asked of it before anything else (game/town/concern.ts), and told where to have it seen to.
    const hurt = this.s.concern.line(this.r);
    if (hurt) {
      const at = v > -12 && this.r.p.age >= 13 && this.fee() === null ? this.s.concern.where() : null;
      this.say(at ? `${hurt} There is ${at}.` : hurt);
    }
    if (gr.level < GRASP.talk) this.note(`You know only a little ${gr.tongue}: enough for the simplest questions.`);
    if (v > -12 && !this.s.people.opinions.has(this.r.p.id, 'name') && said === 0 && !this.guarded()) this.introduce();
  }

  /** Whether rain falls on them. */
  private wet(): boolean {
    return this.s.people.raining && this.r.z === null && !this.s.households.roofAt(this.r.x, this.r.y, null);
  }

  /** A line of their own: their work, where they are bound, the season, someone in their life (world/talk.ts). */
  private remark(): string {
    const day = Math.floor(this.g.time / 86400), below = this.g.z !== null && this.g.z <= -60;
    return lineOf(this.r, day, this.remarks++ + this.turn * 3, !below && this.s.people.raining, below ? undefined : this.s.skyNow.season);
  }

  /**
   * One too busy to stop, this hour: those at work or on their way, some of them, the diligent the more and the gregarious the less.
   * Never one whose trade is to be spoken to, one with whom the wanderer has business, or one of the company.
   */
  private isBusy(): boolean {
    const r = this.r, p = r.p, act = r.where === 'walking' ? 'walking' : r.stop?.act;
    if (this.s.company.has(p.id) || r.plight || r.fight || p.age < 14 || ['beggar', 'inn', 'merchant', 'priest', 'elder', 'idle', 'guest', 'bandit', 'thief'].includes(p.template)) return false;
    if (act !== 'work' && act !== 'errand' && act !== 'walking') return false;
    if (this.shop() || this.keepsHere() || this.fee() !== null) return false;
    if (this.s.quests.active().some((q) => (q.giver.kind === 'person' && q.giver.id === p.id) || JSON.stringify(q.roles ?? {}).includes(`"${p.id}"`)) || this.s.events.optionsFor(p.id).length) return false;
    const odds = (act === 'work' ? 16 : 26) + (p.traits.some((x) => /Diligent|Wrathful|Shy|Paranoid/.test(x)) ? 14 : 0) - (p.traits.some((x) => /Gregarious|Charming|Slothful|Trusting/.test(x)) ? 20 : 0);
    return hashString(`${p.id}#busy#${Math.floor(this.g.time / 3600)}`) % 100 < odds;
  }

  /** The talk is done: they go on from here and now (not making up the minutes they stood talking). */
  end(): void {
    this.r.talking = undefined;
    this.r.nextAt = Math.max(this.r.nextAt, this.g.time);
  }

  /** One who keeps their name and trade to themselves (world/guarded.ts), and has not been won over or paid this talk. */
  private guarded(): boolean {
    return !this.opened && isGuarded(this.r.p);
  }

  /** A line of a few, always the same for a person on a day. */
  private oneOf(lines: string[], n = 0): string {
    return vary(`${this.r.p.id}#${lines[0]}#${Math.floor(this.g.time / 86400)}`, lines, n);
  }

  private introduce(): void {
    const p = this.r.p;
    this.learn(['name']);
    this.say(this.r.p.template === 'guard' || isWatch(this.r) ? `${p.given}, of the watch.` : `I am ${p.given}.`);
  }

  /** The seller's place of trade, if they sell (their stall or shop, or one made for them). */
  shop(): SitePlace | null {
    const t = this.r.p.trade.toLowerCase();
    const role = SELLERS.find(([re]) => re.test(t))?.[1];
    // A caravan's merchant sells the caravan's load (E3), where it halted.
    const cargo = this.s.events.cargoOf(this.r.p.id);
    if (cargo) {
      const [lon, lat] = this.s.travel.frame.toLL([(this.r.x + 0.5) * TILE_M, -(this.r.y + 0.5) * TILE_M]);
      return { id: `stall:${this.r.p.id}`, kind: 'market', name: `${this.r.p.given}'s caravan, bound for ${cargo.to}`, lon, lat, quarter: '', about: '', role: 'market', cargo: cargo.goods };
    }
    if (!role || this.r.stop?.act !== 'work' || this.r.where === 'asleep') return null;
    const near = role.startsWith('deep:') || HALL_TAGS.has(role) ? null : this.s.placeNear(this.r.x, this.r.y);
    if (near && (near.kind === 'market' || near.kind === 'shop' || near.kind === 'inn' || near.kind === 'tavern')) return near;
    const [lon, lat] = this.s.travel.frame.toLL([(this.r.x + 0.5) * TILE_M, -(this.r.y + 0.5) * TILE_M]);
    return { id: `stall:${this.r.p.id}`, kind: role === 'market' ? 'market' : 'shop', name: `${this.r.p.given}'s wares`, lon, lat, quarter: '', about: '', role };
  }

  /** What they ask to tend the wanderer (null: no healer); one of the company, nothing. */
  private fee(): number | null {
    const f = healerFee(this.r.p.trade);
    return f && this.s.company.has(this.r.p.id) ? 0 : f;
  }

  /** Looked over by a healer (actors/illness.ts): the fee paid, the illness named, and care given. */
  private heal(): void {
    const fee = this.fee() ?? 0, a = this.s.player, inv = a?.get(Inventory), ill = a?.get(Illness);
    this.tried.add('heal');
    if (!a || !inv || !inv.pay(fee)) return;
    const who = cap(callName(this.r, this.s.people.opinions));
    const said = ill ? ill.assess(who) : `${who} finds nothing wrong with you.`;
    this.note(said);
    if (ill?.cases.length) {
      // Their care: rest and draughts for some days, and the body fights the harder for it.
      ill.treat(this.s.game.time + 3 * 86400);
      this.say(/priest|monk|nun|friar/i.test(this.r.p.trade) ? 'Rest, drink what you can keep down, and I will pray for you.' : 'Take this draught morning and night, keep warm, and rest. You will fight it the better.');
    } else this.say('Go on your way, then, and thank the gods for it.');
    a.changed();
  }

  /** A tailor or an armourer fits the wanderer's clothes or armour (game/wanderer/fitting.ts), for their fee. */
  private fit(): void {
    const who = fitterOf(this.r.p.trade), a = this.s.player, inv = a?.get(Inventory);
    this.tried.add('fit');
    if (!who || !a || !inv) return;
    const items = toFit(a, inv, who), fee = items.reduce((t, i) => t + fitFee(i), 0);
    if (!items.length || !inv.pay(fee)) return;
    this.s.advance(Math.round(fitAll(a, items) * 3600));
    this.note(`${cap(callName(this.r, this.s.people.opinions))} measures you and sets to work. In some hours your ${items.map((i) => itemName(i)).join(', ')} fit${items.length === 1 ? 's' : ''} you close.`);
    this.say('There. Now it is yours, and no one else\'s.');
  }

  /** A healer dresses the wanderer's wounds (rules/treatment.ts, careFor), for their fee. */
  private dress(): void {
    const q = dresserSkill(this.r.p.trade) ?? 0.6, a = this.s.player, inv = a?.get(Inventory);
    this.tried.add('dress');
    if (!a || !inv) return;
    const free = this.fee() === 0;
    const fee = free ? 0 : careFor(a, this.s.game.time, q, true).fee;
    if (!inv.pay(fee)) return;
    const done = careFor(a, this.s.game.time, q).done;
    this.s.advance(Math.max(15, done.length * 15) * 60);
    this.note(`${cap(callName(this.r, this.s.people.opinions))} sees to you: ${done.join('; ')}.`);
    this.say('Keep it clean and dry, and do not tear it open again.');
    a.changed();
  }

  private atMercy(): boolean {
    return this.r.plight === 'yielded' || this.r.plight === 'down' || this.r.plight === 'bound';
  }
  options(): TalkOption[] {
    if (this.over) return [{ id: 'bye', label: 'Leave them be' }];
    // A mind broken by magic (Stage M16: Empty the Mind): there is no talking with them.
    if (this.s.magic.top.feebleminded(this.r)) return [{ id: 'bye', label: 'Leave them be (they stare, and mumble nonsense)' }];
    const fey = this.s.fey.options(this.r);
    if (fey) return [...fey, { id: 'bye', label: 'Farewell.' }];
    const v = this.regard(), cold = v <= -12;
    const out: TalkOption[] = [];
    // One yielded, fallen or bound: what becomes of them, first (from play, 23 December 2026; screens/mercy.ts).
    if (this.atMercy()) out.push({ id: 'mercy', label: `Deal with ${this.r.p.female ? 'her' : 'him'}: ${this.r.p.female ? 'she' : 'he'} is at your mercy` });
    // What their tongue allows: the simplest questions, and talk (`GRASP`).
    const held = this.busy && !this.opened ? 'They are too busy to stop.' : null;
    const simple = this.tongueBars(GRASP.simple) ?? held, talk = this.tongueBars(GRASP.talk) ?? held;
    if (!this.s.people.opinions.has(this.r.p.id, 'name')) out.push({ id: 'who', label: 'Who are you?', why: simple });
    out.push({ id: 'chat', label: this.r.stop?.act === 'work' ? 'How goes the work?' : 'How goes it?', why: talk });
    out.push({ id: 'self', label: 'Tell me about yourself.', why: talk });
    out.push({ id: 'where', label: 'Where is this?', why: simple });
    out.push({ id: 'near', label: 'What is there near here?', why: simple });
    out.push({ id: 'news', label: 'What news? Any rumours?', why: talk });
    // What they may know of (game/town/topics.ts): the better by their trade and standing.
    for (const x of TOPICS) if (this.s.topics.canAsk(x.id, this.r)) out.push({ id: `about:${x.id}`, label: x.ask, why: talk, group: 'about' });
    // Speaking of one's faith (docs/design/religion.md, R5): it is known here after.
    if (this.s.devotion.faithName() && !this.s.devotion.knownHere() && this.s.justice.settlement()) out.push({ id: 'faith', label: `Speak of your faith (${this.s.devotion.faithName()})`, why: talk });
    // Work: asked after, taken up, handed in; and a letter carried to their town. Things are handed
    // over by signs; what must be said needs their tongue.
    const quests = this.s.quests;
    const town = this.s.justice.settlement();
    for (const o of quests.optionsFor({ personId: this.r.p.id, siteId: town?.id ?? null, handover: !cold })) out.push(/^(Hand over|Leave) /.test(o.label) ? o : { ...o, why: o.why ?? talk });
    for (const o of this.s.events.optionsFor(this.r.p.id)) out.push({ ...o, why: o.why ?? simple });
    // Finding people: those sought who live in this town.
    if (town) for (const x of this.s.whereabouts.soughtIn(town.id).filter((y) => y.id !== this.r.p.id && !this.tried.has(`where:${y.id}`)).slice(0, 3)) out.push({ id: `where:${x.id}`, label: `Do you know where I might find ${x.given}?`, why: cold ? 'They will not help you.' : simple });
    if (this.offer?.state === 'offered') out.push({ id: 'accept', label: 'I will do it.', why: talk });
    else if (this.dayJob && !this.s.earning.hasWorked(`person:${this.r.p.id}`) && this.s.player) {
      const why = whyNotJob(this.s.player, this.dayJob) ?? talk;
      for (const h of [4, 8]) out.push({ id: `dayjob:${h}`, label: `I will. (${this.s.earning.offerLabel(this.dayJob, h)})`, why });
    }
    else if (!this.tried.has('work') && !quests.active().some((q) => q.giver.kind === 'person' && q.giver.id === this.r.p.id)) out.push({ id: 'work', label: 'Is there any work going?', why: cold ? 'They will not deal with you.' : talk });
    if (this.shop()) out.push({ id: 'trade', label: 'Let me see your wares.', why: cold ? 'They will not deal with you.' : null });
    // A fence, or a fellow of the thieves (game/law/factions.ts): stolen goods sold quietly.
    // A curse this person laid on the wanderer that a gift lifts (game/magic/cursing.ts).
    if (this.s.cursing.giftable(this.r)) out.push({ id: 'giftcurse', label: `Take this gift, freely given, and lift your curse from me. (${moneyText(GIFT_FEE)})`, why: (this.s.player?.get(Inventory)?.money() ?? 0) < GIFT_FEE ? 'You have not the coin.' : null });
    // True names, among a people who hide them (game/magic/sigils.ts, Stage M7).
    if (this.s.sigils.mayTellTrue(this.r)) out.push({ id: 'truename', label: 'Will you tell me your true name?', why: null });
    if (this.s.sigils.householdTrue(this.r).length) out.push({ id: 'truenames', label: 'Will you tell me the true names of your household?', why: null });
    if (this.s.factions.fences(this.r) && this.s.player?.get(Inventory)?.d.items.some((i) => i.stolen || poisonous(i))) out.push({ id: 'fence', label: 'I have some things to sell. Quietly.', why: cold ? 'They will not deal with you.' : null });
    // Poison, from a fence (docs/design/alchemy.md, Stage A4b).
    if (this.s.factions.fences(this.r)) {
      const o = this.s.factions.poisonFor(this.r);
      out.push({ id: 'poison', label: `I need something that does not come back up.${o ? ` (${moneyText(o.price)})` : ''}`, why: cold ? 'They will not deal with you.' : !o ? 'They have nothing of that kind today.' : (this.s.player?.get(Inventory)?.money() ?? 0) < o.price ? 'You have not the coin.' : null });
    }
    // A healer, a physician or a priest looks the wanderer over (actors/illness.ts): the illness named.
    const fee = this.fee();
    // At a sunless sea's landing, its ferry and boatmen (docs/design/underworld.md, U5): across, on the map of the deep.
    if (/^(ferry(man|woman| hand)|boat(man|woman))$/.test(this.r.p.trade) && this.s.game.z !== null) out.push({ id: 'cross', label: 'Will you take me across the water?', why: cold ? 'They will not deal with you.' : simple });
    // On the land's waterside, a rowing boat hired for the day (game/water/boats.ts; docs/design/water.md, W2).
    if (/fisher|boat(man|woman)|ferry(man|woman| hand)|dockhand|waterman|stevedore/.test(this.r.p.trade.toLowerCase()) && this.s.game.z === null && this.s.justice.settlement()) {
      out.push({ id: 'hireboat', label: `Will you hire me a rowing boat for the day? (${moneyText(BOAT_FEE)})`, why: cold ? 'They will not deal with you.' : (this.s.player?.get(Inventory)?.money() ?? 0) < BOAT_FEE ? 'You have not the coin.' : null });
    }
    // A passage by sea, asked of the seafolk of a port (game/water/voyages.ts; water.md, W4: from play, 17 December 2026).
    const port = this.s.justice.settlement();
    if (/sailor|mariner|boatswain|ship'?s? ?master|sea captain|\bmate\b|harbour|dockhand|stevedore/i.test(this.r.p.trade) && this.s.game.z === null && port && this.s.voyages.isPort(port.id)) {
      out.push({ id: 'passage', label: 'What ships are sailing, and where? I want a passage.', why: cold ? 'They will not deal with you.' : null });
    }
    const fw = fitterOf(this.r.p.trade), pl = this.s.player, pinv = pl?.get(Inventory);
    if (fw && pl && pinv && !this.tried.has('fit')) {
      const items = toFit(pl, pinv, fw), ffee = items.reduce((t, i) => t + fitFee(i), 0);
      if (items.length) out.push({ id: 'fit', label: `Will you fit my ${fw === 'tailor' ? 'clothes' : 'armour'} to me? (${moneyText(ffee)})`, why: cold ? 'They will not deal with you.' : talk ?? (pinv.money() < ffee ? 'You have not the coin.' : null) });
    }
    // A craftsman's bench, hired by the hour (docs/design/crafting.md; game/crafting.ts).
    const bk = benchOf(this.r.p.trade), bfee = bk ? this.s.crafting.benchFee(bk) : BENCH_FEE * BENCH_HOURS;
    if (bk && this.s.justice.settlement()) {
      const have = this.s.crafting.benches().includes(bk);
      const cost = bfee ? moneyText(bfee) : 'free to the guild';
      out.push({ id: 'bench', label: have ? `I will work at your ${BENCHES[bk].name.replace(/^an? /, '')} a while longer. (${cost} for ${BENCH_HOURS} more hours)` : `May I work at your ${BENCHES[bk].name.replace(/^an? /, '')}? (${cost} for ${BENCH_HOURS} hours)`, why: cold ? 'They will not deal with you.' : (this.s.player?.get(Inventory)?.money() ?? 0) < bfee ? 'You have not the coin.' : null });
    }
    const dq = dresserSkill(this.r.p.trade), a = this.s.player;
    if (dq !== null && a && !this.tried.has('dress')) {
      const care = careFor(a, this.s.game.time, dq, true), dfee = this.fee() === 0 ? 0 : care.fee;
      if (care.done.length) out.push({ id: 'dress', label: `Will you dress my wounds?${dfee ? ` (${moneyText(dfee)})` : ''}`, why: cold ? 'They will not deal with you.' : talk ?? ((a.get(Inventory)?.money() ?? 0) < dfee ? 'You have not the coin.' : null) });
    }
    // A priest who will bring the dead back, for a fee (Stage M16: Resurrection at a temple).
    const raise = this.s.magic.top.templeOffer(this.r);
    if (raise) out.push({ id: 'raise', label: raise.label, why: cold ? 'They will not deal with you.' : raise.why });
    // A great temple's rite against the curse of the beast (Stage L1).
    const rite = this.s.magic.lycan.riteOffer(this.r);
    if (rite) out.push({ id: 'rite', label: rite.label, why: cold ? 'They will not deal with you.' : rite.why });
    if (fee !== null && !this.tried.has('heal')) out.push({ id: 'heal', label: `I am not well. Will you look me over?${fee ? ` (${moneyText(fee)})` : ''}`, why: cold ? 'They will not deal with you.' : talk ?? ((this.s.player?.get(Inventory)?.money() ?? 0) < fee ? 'You have not the coin.' : null) });
    // Work on the wanderer's homestead: hired for some days, or a hand already hired told what to do (game/home/hands.ts).
    for (const o of this.s.hands.options(this.r)) out.push({ ...o, why: cold ? 'They will not work for you.' : o.why ?? simple });
    // A great foe's service: asked after, taken up, worked at, sold (game/story/service.ts).
    for (const o of this.s.service.options(this.r)) out.push({ ...o, why: o.why ?? talk });
    // An army's service: taken up, worked at, left (game/war/soldiering.ts).
    if (this.s.warband.has(this.r.p.id)) out.push({ id: 'warband', label: 'How are they? (Your company)', why: null });
    for (const o of this.s.soldiering.options(this.r)) out.push({ ...o, why: o.why ?? talk });
    // What is to end the world, and what may be known against it (game/story/cataclysm.ts).
    for (const o of this.s.cataclysm.options(this.r)) out.push({ ...o, why: cold ? 'They will have nothing to do with you.' : o.why ?? talk });
    // Asked to come along; or a companion, told to wait, paid, or parted with (game/party/party.ts).
    for (const o of this.s.company.options(this.r, this.regard())) out.push({ ...o, why: cold ? 'They will have nothing to do with you.' : o.why ?? simple });
    // Those of the ship one sails in (game/water/deck.ts).
    for (const o of this.s.deck.options(this.r)) out.push({ ...o, why: cold ? 'They will have nothing to do with you.' : o.why ?? simple });
    // A neighbour of the wanderer's homestead (game/home/neighbours.ts).
    for (const o of this.s.marriage.options(this.r)) out.push({ ...o, why: cold && !this.s.marriage.is(this.r.p.id) ? 'They do not want to hear it.' : o.why ?? talk });
    for (const o of this.s.children.options(this.r)) out.push(o);
    for (const o of this.s.kin.options(this.r)) out.push(o);
    for (const o of this.s.neighbours.options(this.r)) out.push({ ...o, why: cold ? 'They will not deal with you.' : o.why ?? simple });
    // A keeper of a labyrinth's gate (game/below/labyrinth.ts): the fee paid to them, and their book.
    for (const o of this.s.labyrinths.talkOptions(this.r)) out.push({ ...o, why: o.why ?? simple });
    // The keeper of the place the wanderer stands in: what it offers, as its scene (screens/scene.ts).
    if (this.keepsHere()) out.push({ id: 'place', label: 'What is to be had here?', why: cold ? 'They will not deal with you.' : null });
    const inv = this.s.player?.get(Inventory);
    out.push({ id: 'persuade', label: 'Win them over (Persuasion)', why: this.tongueBars(GRASP.talk) ?? this.notAgain('persuade'), group: 'ways' });
    out.push({ id: 'intimidate', label: 'Lean on them (Intimidation)', why: this.notAgain('intimidate'), group: 'ways' });
    out.push({ id: 'deceive', label: 'Claim to be on the town\'s business (Deception)', why: this.tongueBars(GRASP.talk) ?? this.notAgain('deceive'), group: 'ways' });
    out.push(...this.tongueOptions());
    for (const c of BRIBES) out.push({ id: `bribe:${c}`, label: `Offer ${moneyText(c)} for their trouble`, why: this.tried.has('bribe') ? 'You have paid them already.' : (inv?.money() ?? 0) < c ? 'You have not the coin.' : null, group: 'ways' });
    out.push({ id: 'bye', label: 'Farewell.' });
    return out;
  }

  /** Why a social way cannot be tried now: tried this talk, or failed with them a little while ago. */
  private notAgain(kind: 'persuade' | 'intimidate' | 'deceive'): string | null {
    if (this.tried.has(kind)) return 'You have tried that.';
    return this.s.people.opinions.recent(this.r.p.id, FAILED[kind], this.g.time, AGAIN_S) ? 'It failed with them not long ago; let it rest a while.' : null;
  }

  /** Whether they keep (work at) the place of note the wanderer stands in: an innkeeper at the inn, a priest at the temple. */
  keepsHere(): boolean {
    const h = this.g.hud.here;
    if (!h || this.r.stop?.act !== 'work' || this.r.where === 'asleep') return false;
    const at = this.s.placeNear(this.r.x, this.r.y, 30, true);
    return at?.id === h.id;
  }

  /** Asks or does a thing; returns what to open (a shop, or the place's scene), if anything. */
  ask(id: string): { open?: 'shop' | 'scene' | 'deep' | 'crafting' | 'brewing' | 'voyage' | 'mercy'; place?: SitePlace; keeper?: Resident; port?: string } | void {
    const o = this.options().find((x) => x.id === id);
    if (!o || o.why) return;
    this.lines.push({ who: 'you', text: o.label });
    this.g.time += 60;
    const v = this.regard();
    if (id !== 'bye' && v <= -40) {
      this.say(this.insult());
      this.over = true;
      return;
    }
    switch (id) {
      case 'who':
        if (v <= -12) this.say('That is my business, not yours.');
        else if (this.guarded()) this.refuseName();
        else this.introduce();
        break;
      case 'chat':
        if (v <= -12) this.say(this.oneOf(NO_GOSSIP));
        else this.say(this.remark());
        break;
      case 'self':
        this.aboutSelf(v);
        break;
      case 'where':
        this.where(v);
        break;
      case 'near':
        if (v <= -12) this.say(this.oneOf(LOOK_ABOUT));
        else this.near();
        break;
      case 'news':
        this.news(v);
        break;
      case 'trade': {
        const place = this.shop();
        if (!place) return;
        this.say('Have a look, then. Mind, I have a living to make.');
        return { open: 'shop', place, keeper: this.r };
      }
      case 'work':
        this.work();
        break;
      case 'heal':
        this.heal();
        break;
      case 'raise':
        this.say(this.s.magic.top.templeRaise());
        break;
      case 'rite':
        this.say(this.s.magic.lycan.rite());
        break;
      case 'dress':
        this.dress();
        break;
      case 'fit':
        this.fit();
        break;
      case 'bench': {
        const bk = benchOf(this.r.p.trade);
        if (!bk || !this.s.crafting.hire(bk)) {
          this.say('Not today.');
          break;
        }
        this.say(`Use it as you will, and mind my tools. It is yours for ${BENCH_HOURS} hours.`);
        return { open: bk === 'alchemist' ? 'brewing' : 'crafting' };
      }
      case 'fence':
        this.say(this.s.factions.fence(this.r));
        break;
      case 'poison':
        this.say(this.s.factions.buyPoison(this.r));
        break;
      case 'giftcurse':
        this.say(this.s.cursing.gift(this.r));
        break;
      case 'truename':
        this.say(this.s.sigils.tellTrue(this.r));
        break;
      case 'truenames':
        this.say(this.s.sigils.tellHousehold(this.r));
        break;
      case 'faith': {
        const dv = this.s.devotion, mine = dv.faithName()!, theirs = this.r.p.faith;
        dv.reveal('speak of it', true);
        const v = dv.regardOf(this.r);
        this.s.people.opinions.add(this.r.p.id, this.r.p.name, theirs === mine ? 'keeps my faith' : 'keeps another faith', v > 0 ? 6 : v < -8 ? -6 : 0, this.g.time, 30);
        this.say(theirs === mine ? 'One of the faithful! Well met.' : v < -8 ? 'Is that so. Then you will find little welcome here, unbeliever.' : 'Each to their own gods, I suppose.');
        return;
      }
      case 'passage': {
        const port = this.s.justice.settlement();
        if (!port) return;
        this.say(/master|captain|mate/i.test(this.r.p.trade) ? 'I sail when the tide serves. Here is who is bound where, and for what: take your pick.' : 'Ask along the quays: here is what is bound where, from what I hear.');
        return { open: 'voyage', port: port.id };
      }
      case 'hireboat': {
        const why = this.s.boats.hireBoat();
        this.say(why ? (why.startsWith('There is no open water') ? 'Gladly, but not here: come down to the water\'s edge, and I will bring one round.' : why) : 'There she is, beside you. Bring her back by this time tomorrow, mind, or I come looking for her.');
        break;
      }
      case 'cross': {
        const ferry = /^ferry/.test(this.r.p.trade);
        this.say(ferry
          ? `The ferry sails every six hours from midnight, ${moneyText(FERRY_FARE)} a head. Say where across, and be here when it sails.`
          : `${moneyText(HIRE_BASE)}, and half a copper a kilometre. Say where across, and I will row you there.`);
        return { open: 'deep' };
      }
      case 'mercy':
        return { open: 'mercy' };
      case 'place':
        this.say('Here is what we have.');
        return { open: 'scene' };
      case 'lab-pay':
      case 'lab-book': {
        const said = this.s.labyrinths.talk(id, this.r);
        if (said) this.say(said);
        break;
      }
      case 'dayjob:4':
      case 'dayjob:8': {
        const job = this.dayJob;
        if (!job) break;
        const r = this.s.earning.work(job, id === 'dayjob:4' ? 4 : 8, `person:${this.r.p.id}`, this.r.p.given);
        if (r) {
          this.note(r.text);
          this.say(r.grade === 'fine' || r.grade === 'success' ? 'Good work. Come back any time.' : r.grade === 'fumble' ? 'I will not need you again.' : 'That will do.');
          this.s.people.opinions.add(this.r.p.id, this.r.p.name, 'worked for me', r.grade === 'fumble' ? -5 : 4, this.g.time, 10);
        }
        this.dayJob = null;
        break;
      }
      case 'accept':
        if (this.offer) {
          this.note(this.s.quests.take(this.offer));
          this.say('Good. I will be waiting.');
        }
        break;
      case 'persuade':
      case 'intimidate':
      case 'deceive':
        this.social(id);
        break;
      case 'bye':
        if (this.s.fey.isFey(this.r.p.id)) this.note('You look back once, and there is nobody there to look back at.');
        else this.say(this.oneOf(v >= 12 ? FAREWELL.warm : v <= -12 ? FAREWELL.cold : FAREWELL.plain, this.turn));
        this.over = true;
        break;
      default:
        if (id.startsWith('bribe:')) this.bribe(Number(id.slice(6)));
        else if (id.startsWith('tongue:')) this.speakIn(id);
        else if (id.startsWith('about:')) this.about(id.slice(6) as TopicId, v);
        else if (id.startsWith('where:')) {
          const town = this.s.justice.settlement();
          const x = town && this.s.whereabouts.soughtIn(town.id).find((y) => y.id === id.slice(6));
          this.tried.add(id);
          if (x) {
            const r = this.s.whereabouts.ask(this.r, x, v);
            this.say(r.said);
            if (r.knew) this.note('Marked on the plan of the town (V), and on the map when near.');
          }
        } else if (id.startsWith('mr:')) {
          const x = this.s.marriage.choose(this.r, id);
          if (x.note) this.note(x.text);
          else this.say(x.text);
          this.over ||= !this.r.present || !!this.r.gone;
        } else if (id.startsWith('nb:')) this.say(this.s.neighbours.choose(this.r, id));
        else if (id.startsWith('party:')) this.say(this.s.company.choose(this.r, id, this.regard()));
        else if (/^(ct|dk):/.test(id)) this.say(this.s.cataclysm.choose(this.r, id));
        else if (id.startsWith('fe:')) this.fey(id);
        else if (id.startsWith('kin:')) this.say(this.s.kin.choose(this.r, id));
        else if (id === 'ch:open') this.s.host.family?.();
        else if (id === 'warband') this.s.host.warband?.();
        else if (/^so:(stay|siege)/.test(id)) {
          // (Days go by, and as often as not the army has moved: there is nobody left standing there to talk to.)
          this.note(this.s.soldiering.choose(this.r, id));
          this.over = true;
        } else if (id.startsWith('so:')) this.say(this.s.soldiering.choose(this.r, id));
        else if (id.startsWith('sv:')) this.say(this.s.service.choose(this.r, id));
        else if (id.startsWith('deck:')) this.say(this.s.deck.choose(this.r, id));
        else if (id.startsWith('hand:')) this.say(this.s.hands.choose(this.r, id));
        else if (id.startsWith('ev:')) {
          const said = this.s.events.choose(id);
          if (said) this.note(said);
        } else if (id.startsWith('q:')) {
          const said = this.s.quests.choose(id);
          if (said) this.note(said);
        }
    }
  }

  /** Asked what they know of a thing (game/town/topics.ts): the coldly disposed say nothing, the well disposed the more. */
  private about(topic: TopicId, v: number): void {
    if (v <= -12) {
      this.say(this.oneOf(NO_GOSSIP));
      return;
    }
    const a = this.s.topics.ask(topic, this.r, v >= 35 ? 3 : v >= 12 ? 2 : 1);
    for (const x of a.said) this.say(x);
    if (a.note) this.note(a.note);
  }

  /** What they want done, if anything (by their trade and the country; the same through a week). */
  private work(): void {
    this.tried.add('work');
    const q = this.s.quests.askOf(this.r);
    // A day's work at their trade, if they have no greater work to give (E6: game/economy/earning.ts).
    const job = q?.state === 'offered' ? null : jobFor(this.r.p.trade, this.s.earning.harvest());
    if (job && !this.s.earning.hasWorked(`person:${this.r.p.id}`)) {
      this.dayJob = job;
      this.say(`I could use a hand. ${cap(job.label.toLowerCase())}: ${moneyText(this.s.earning.wage(job, 8))} for a day's work, if you are any good${job.meal ? ', and you will be fed' : ''}.`);
      return;
    }
    if (!q) {
      this.say(this.s.quests.countryOf(this.s.quests.hereKey().key) ? 'Not from me. Try the notice boards in the towns.' : 'Let me think on it. Ask me again in a while.');
      return;
    }
    if (q.state !== 'offered') {
      this.say(q.state === 'active' ? 'You are already at what I asked of you.' : 'You have done enough for me already. My thanks.');
      return;
    }
    if (!this.s.people.opinions.has(this.r.p.id, 'name')) this.introduce();
    this.offer = q;
    this.say(q.text);
  }

  private refuseName(): void {
    this.say(this.oneOf(NAME_REFUSED));
    this.noteGuarded();
  }

  /** Told once a talk: what might bring them round. */
  private noteGuarded(): void {
    if (this.tried.has('guarded')) return;
    this.tried.add('guarded');
    this.note(`${this.r.p.female ? 'She' : 'He'} is not one to talk of ${this.r.p.female ? 'herself' : 'himself'}. You might win ${this.r.p.female ? 'her' : 'him'} over, or pay.`);
  }

  private insult(): string {
    return INSULTS[Math.floor(this.g.dice.random() * INSULTS.length)];
  }

  private aboutSelf(v: number): void {
    const p = this.r.p;
    if (v <= -12) {
      this.say('Nothing you need to know.');
      return;
    }
    if (this.guarded() && !this.s.people.opinions.has(p.id, 'trade')) {
      this.say(this.oneOf(TRADE_REFUSED));
      this.noteGuarded();
      return;
    }
    if (!this.s.people.opinions.has(p.id, 'name')) this.introduce();
    const trade = p.trade === 'child' ? '' : p.trade === 'retired' ? 'I am past working now.' : p.trade === 'helps at home' ? 'I keep the house.' : `I am ${/^[aeiou]/.test(p.trade) ? 'an' : 'a'} ${p.trade}${p.homeName ? `, at ${p.homeName}` : ''}.`;
    if (v < 12) {
      if (trade) this.say(`${trade} ${this.oneOf(NO_MORE)}`);
      else this.say('There is not much to tell.');
      this.learn(['trade']);
      return;
    }
    const kin = p.ties.filter((x) => /parent|child|sibling|spouse|wife|husband|son|daughter|brother|sister|kin/.test(`${x.kind} ${x.text}`)).slice(0, 2).map((x) => x.text);
    const traits = p.traits.length ? ` They say I am ${p.traits.slice(0, 2).join(' and ').toLowerCase()}.` : '';
    const cares = caresBy(valuesOf(p))[0];
    this.say(`${trade} I am the ${p.role} of ${p.household}.${kin.length ? ` ${kin.join(' ')}` : ''}${traits}${cares && p.age >= 16 ? ` What matters? ${CARES[cares].says}` : ''}`.trim());
    const fresh = this.learn(['trade', 'family', 'traits']);
    if (v >= 35) {
      const others = p.ties.filter((x) => /friend|feud|rival|enemy|debt|owe/.test(`${x.kind} ${x.text}`)).slice(0, 2).map((x) => x.text);
      if (p.note || others.length) this.say(`${p.note ? cap(p.note.replace(/\.$/, '')) + '.' : ''}${others.length ? ` ${others.join(' ')}` : ''}`.trim());
      fresh.push(...this.learn(['history', 'opinions']));
    }
    if (fresh.length) this.note(`You learn more of ${this.name()} (look them over: Shift+I).`);
  }

  private where(v: number): void {
    const g = this.g, place = this.s.justice.settlement(), here = g.hud.place;
    const near = this.s.placeNear(g.px, g.py);
    if (!place) {
      const n = this.nearestSites(1)[0];
      // Told, the wanderer knows the country by name (game/travel/regions.ts).
      const land = this.s.regions.learn();
      g.updateHud();
      this.say(n ? `${land ? `This is ${land}: open country` : 'The open country'}. ${n.name} lies ${n.dist} to the ${n.dir}.` : `Out in the wilds${land ? ` of ${land}` : ''}, a long way from anywhere.`);
      return;
    }
    const bits = [`This is ${place.name}`];
    if (v > -12 && near?.quarter) bits.push(`, ${near.quarter}`);
    if (v > -12 && here && here !== place.name && !here.startsWith('The wilds')) bits.push(`; you stand in ${here.charAt(0).toLowerCase()}${here.slice(1)}`);
    this.say(`${bits.join('')}.`);
  }

  /** The settlements nearest (not the one the wanderer is in): name, distance in words, and direction. */
  private nearestSites(n: number): { name: string; dist: string; dir: string; tier: string }[] {
    const g = this.g, mx = (g.px + 0.5) * TILE_M, my = -(g.py + 0.5) * TILE_M, inside = this.s.justice.settlement();
    return [...g.sites].filter((x) => x.id !== inside?.id).map((x) => ({ x, d: Math.hypot(x.x - mx, x.y - my) })).sort((a, b) => a.d - b.d).slice(0, n).map(({ x, d }) => ({
      name: x.name, tier: x.tier, dist: d < 1500 ? 'a short walk' : `${Math.round(d / 1000)} km`, dir: compassWord(bearing(x.x - mx, x.y - my)),
    }));
  }

  private near(): void {
    const places = this.s.placesNear(this.g.px, this.g.py, 300).filter((p) => p.kind !== 'district').slice(0, 3).map((p) => p.name);
    const sites = this.nearestSites(2).map((x) => `${x.name}, ${x.dist} ${x.dist === 'a short walk' ? 'away' : 'off'} to the ${x.dir}`);
    const bits: string[] = [];
    if (places.length) bits.push(`Close by there is ${places.length > 1 ? `${places.slice(0, -1).join(', ')} and ${places[places.length - 1]}` : places[0]}.`);
    if (sites.length) bits.push(`Beyond, ${sites.join('; and ')}.`);
    this.say(bits.join(' ') || 'Nothing much, I am afraid.');
  }

  private news(v: number): void {
    const n = v <= -12 ? 0 : v < 12 ? 1 : v < 35 ? 2 : 3;
    if (!n) {
      this.say(this.oneOf(NO_GOSSIP));
      return;
    }
    const pool = this.s.talking.rumours(this.r).filter((x) => !this.heard.has(x));
    const told = pool.slice(0, n);
    for (const t of told) {
      this.heard.add(t);
      // Talk of prices elsewhere is kept in mind (game/economy/markets.ts).
      this.s.markets.heard(t);
    }
    if (!told.length) this.say(this.oneOf(NO_NEWS));
    else for (const t of told) this.say(t);
  }

  private social(kind: 'persuade' | 'intimidate' | 'deceive'): void {
    const a = this.s.player;
    if (!a) return;
    this.tried.add(kind);
    const p = this.r.p, ops = this.s.people.opinions, t = this.g.time;
    const v = this.regard();
    const base = DC.easy + Math.round(Math.max(0, -v) / 3);
    if (kind === 'persuade') {
      const r = check(a, 'persuasion', { difficulty: base, now: t, mods: [...this.s.attraction.mods(this.r, 'persuasion'), ...drinkMods(inDrink(this.r, t), 'persuasion')] });
      if (r.ok) {
        this.opened = true;
        this.lift += 20 + (r.grade === 'fine' ? 10 : 0);
        ops.add(p.id, p.name, 'talked me round', 2, t, 5);
        this.say(r.grade === 'fine' ? 'Well, put like that... ask what you like.' : 'All right. What is it you want to know?');
      } else {
        if (r.grade === 'fumble') ops.add(p.id, p.name, 'tried to sweet-talk me', -5, t, 5);
        ops.add(p.id, p.name, FAILED.persuade, -1, t, 1);
        this.say(r.grade === 'fumble' ? 'Do not waste your honeyed words on me.' : 'I do not think so.');
      }
      return;
    }
    if (kind === 'intimidate') {
      const bold = isWatch(this.r) || p.template === 'bandit' || p.traits.some((x) => /brave|wrathful|stubborn|proud/i.test(x));
      const timid = p.traits.some((x) => /craven|timid|meek|nervous/i.test(x)) || p.age >= 65 || p.age < 14;
      const r = check(a, 'intimidation', { difficulty: base + (bold ? 15 : timid ? -10 : 0), now: t });
      ops.add(p.id, p.name, 'threatened me', bold ? -15 : -8, t, 10);
      if (r.ok && !(bold && r.grade !== 'fine')) {
        this.opened = true;
        this.lift += 30;
        this.say(timid ? 'All right, all right! What do you want?' : 'Fine. Ask, and then get out of my sight.');
      } else {
        ops.add(p.id, p.name, FAILED.intimidate, -1, t, 1);
        this.say(bold ? 'You think you frighten me? Try it, and see where it gets you.' : 'I will not be pushed about.');
        if (bold) this.over = true;
      }
      return;
    }
    const r = check(a, 'deception', { difficulty: base + (isWatch(this.r) ? 10 : 0), now: t, mods: [...this.s.attraction.mods(this.r, 'deception'), ...drinkMods(inDrink(this.r, t), 'deception')] });
    if (r.ok) {
      this.opened = true;
      this.lift += 25;
      this.say('Oh, I see. In that case, ask away.');
    } else {
      ops.add(p.id, p.name, FAILED.deceive, r.grade === 'fumble' ? -25 : -12, t, 14);
      this.say(r.grade === 'fumble' ? 'Liar! I know who works for the town, and you are not one of them.' : 'Is that so? I do not believe a word of it.');
      this.over = r.grade === 'fumble';
    }
  }

  private bribe(copper: number): void {
    const inv = this.s.player?.get(Inventory), p = this.r.p, ops = this.s.people.opinions, t = this.g.time;
    if (!inv || inv.money() < copper) return;
    this.tried.add('bribe');
    // The watch take a small bribe amiss, unless greedy (or it is large enough).
    const own = valuesOf(p), greedy = own.gain >= 45 || own.honesty <= -25 || p.traits.some((x) => /corrupt/i.test(x));
    if (isWatch(this.r) && !greedy && copper < 10) {
      ops.add(p.id, p.name, 'tried to bribe me', -15, t, 14);
      this.say('Are you trying to buy me? Put that away before I take you in.');
      return;
    }
    inv.pay(copper);
    this.opened = true;
    const poor = p.means === 'destitute' || p.means === 'poor' ? 2 : p.means === 'rich' ? 0.4 : 1;
    this.lift += Math.round(copper * 3 * poor);
    ops.add(p.id, p.name, 'paid me', Math.min(6, copper * poor * 0.5), t, 7);
    this.s.player?.changed();
    this.say(poor >= 2 ? 'Bless you! What do you want to know?' : poor < 1 ? 'That is hardly worth my time, but go on.' : 'That is very kind. What can I tell you?');
  }
}
