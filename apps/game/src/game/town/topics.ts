/**
 * What people know of (backlog N56; docs/design/npcs.md, Talk with more in it): asked in a talk ("What do you know of...") of the realm
 * and its quarrels, its past, the law of the place, its plants, its beasts, its markets and its gods.
 *
 * - **Who knows:** a level from 0 to 100 for each person and thing, by their trade most of all, then their means (the well-to-do hear of
 *   kings, the poor of the price of bread), their age, and themselves (`knowing`). One who knows little says so, and who to ask instead.
 * - **What they know** is the world's own lore (worker/lore.ts, as the character sheet shows it), each part of it with the knowledge it
 *   needs; and how things stand now: the realms' wars and harvests, this place's law as it is kept here, today's prices.
 * - **What the wanderer gets of it:** each thing told is told once by a person in a day, one to three at a time by their regard; and adds
 *   to the wanderer's own knowledge of the realm, the faith or the country, as far as the teller's goes and no farther.
 */
import { SENTENCE } from '../../rules/realm';
import { CULTURES } from '@worldforge/core/names/cultures';
import { background } from '../../app/errors';
import { Identity, Skills, moneyText } from '../../actors/components/index';
import type { KnowledgeKind } from '../../actors/data/skills';
import { hashString } from '@worldforge/core/gen/rng';
import type { LoreDoc, LoreKind } from '../../worker/protocol';
import { forbidsPoison, harshness, sentenceFor, type CrimeKind } from '../../world/law';
import type { Resident } from '../../world/population';
import { vary } from '../../world/talk';
import type { PlaySession } from '../session';
import { cap, DAY, listAnd } from '../../util';

export type TopicId = 'realm' | 'past' | 'law' | 'plants' | 'beasts' | 'prices' | 'faith';

interface Topic {
  id: TopicId;
  /** As the wanderer asks it. */
  ask: string;
  /** Which of the wanderer's knowledge it adds to (none: prices, which the markets keep). */
  kind?: KnowledgeKind;
  /** Trades that know it best, and those that know something of it. */
  best: RegExp;
  some: RegExp;
  /** Whom one who does not know sends the wanderer to. */
  who: string;
  /** What one who does not know says of it. */
  no: string[];
}

export const TOPICS: Topic[] = [
  { id: 'realm', ask: '...the realm, and how it stands?', kind: 'history', best: /alderman|notary|lawyer|reeve|bailiff|scholar|archmage|herald|courier|captain|steward/, some: /merchant|factor|banker|money-?lender|clerk|scrivener|scribe|priest|prior|librarian|soldier|sergeant|man-at-arms|woman-at-arms|innkeeper|barber|shipowner|minstrel|pedlar/,
    who: 'a clerk, or anyone at the town hall', no: ['Kings come and kings go. The tax stays.', 'They do not ask me, and I do not ask them.', 'There is a lord, and above him another. I take off my hat to all of them.', 'If there is a war, somebody will come and tell us to pay for it.'] },
  { id: 'past', ask: '...the past of this country?', kind: 'history', best: /scholar|librarian|copyist|archmage|teacher|tutor|herald/, some: /priest|monk|\bnun\b|prior|scribe|scrivener|clerk|minstrel|bard|notary|lawyer|retired|mage|student/,
    who: 'a scholar, or somebody very old', no: ['It was here when I was born. That is all I know of it.', 'There was a battle. There is always a battle.', 'My grandmother would have told you. At length.', 'The past? I have trouble enough with last week.'] },
  { id: 'law', ask: '...the law here?', kind: 'law', best: /lawyer|notary|bailiff|beadle|alderman|reeve|sergeant|captain|turnkey|warden|magistrate|judge/, some: /guard|soldier|man-at-arms|woman-at-arms|watch|clerk|scrivener|scribe|merchant|banker|money-?lender|innkeeper|factor|smuggler|thief|fence|beggar/,
    who: 'the watch, if you have nothing on your conscience', no: ['Do not get caught. That is the whole of it, as I understand it.', 'I keep my head down, and it has kept me out of it.', 'It is written down somewhere. I cannot read it, and that is no excuse, they say.'] },
  { id: 'plants', ask: '...what grows hereabouts?', kind: 'nature', best: /herbalist|apothecary|cunning|wise woman|witch|gardener|alchemist|druid|gatherer/, some: /farmer|cottar|plough|woodcutter|forester|hunter|trapper|shepherd|cowherd|goatherd|swineherd|beekeeper|vine|physician|midwife|healer|monk|charcoal|hedger|dyer|dairy|thatcher/,
    who: 'a herbalist', no: ['Grass. Some of it taller.', 'If it is not in a pot, I do not know its name.', 'Green things. I leave them alone, and they leave me alone.', 'There is a tree by the well. I could show you the tree.'] },
  { id: 'beasts', ask: '...the beasts of this country?', kind: 'nature', best: /hunter|trapper|fowler|gamekeeper|forester|ranger|warden of the/, some: /shepherd|cowherd|goatherd|swineherd|drover|farmer|cottar|fisher|woodcutter|carter|charcoal|tanner|furrier|butcher|courier|gatherer|miner|horse|saddler/,
    who: 'a hunter', no: ['Rats, mostly.', 'I stay inside the walls, and so should you.', 'My cousin saw something once. He has stopped talking about it, thank heaven.', 'There are dogs. There is one dog in particular.'] },
  { id: 'prices', ask: '...the markets, and what sells?', best: /merchant|factor|trader|shipowner|banker|broker/, some: /pedlar|hawker|carter|drover|innkeeper|chandler|grocer|shopkeeper|clerk|goldsmith|money-?lender|miller|baker|butcher|draper|weaver|farmer|sailor|dockhand|stevedore|steward|cook/,
    who: 'a merchant', no: ['Everything is too dear, and my pay is too small. There, that is the market.', 'I buy bread. It goes up.', 'Ask me what I can afford. It is a shorter list.'] },
  { id: 'faith', ask: '...the gods you keep here?', kind: 'theology', best: /priest|prior|monk|\bnun\b|abb|friar|bishop|theolog/, some: /acolyte|sexton|shrine|hermit|scholar|librarian|gravedigger|teacher|midwife/,
    who: 'the priest', no: ['I go, I kneel, I go home.', 'I say the words. I have never been told what they mean.', 'They look after us, or they do not. I would not like to say which.'] },
];
const TOPIC = new Map(TOPICS.map((t) => [t.id, t]));

/** How much a person knows of a thing (0 to 100). */
export function knowing(p: Pick<Resident['p'], 'id' | 'trade' | 'means' | 'age' | 'traits' | 'note'>, id: TopicId): number {
  const t = TOPIC.get(id)!, trade = p.trade.toLowerCase();
  if (p.age < 13) return 2;
  const means: Record<string, number> = { destitute: 0, poor: 3, middling: 7, comfortable: 12, rich: 18 };
  // The country's plants and beasts are no matter of money.
  let k = id === 'plants' || id === 'beasts' ? 6 : 4 + (means[p.means] ?? 7);
  if (t.best.test(trade)) k += 45;
  else if (t.some.test(trade)) k += 22;
  if (p.age >= 60) k += id === 'past' ? 18 : 6;
  if (p.traits.includes('Scholarly')) k += 12;
  if (p.traits.includes('Unlettered')) k -= 6;
  if (id === 'faith' && p.traits.some((x) => /Pious|Zealous/.test(x))) k += 14;
  if (id === 'law' && /fences|smugglers|picks pockets|informs/.test(p.note ?? '')) k += 20;
  return Math.max(1, Math.min(90, k + (hashString(`${p.id}#knows#${id}`) % 15) - 5));
}

/** Below this they know next to nothing. */
export const KNOWS_LITTLE = 14;

/** A thing that can be told: the knowledge it needs, and the words. */
interface Fact { key: string; need: number; text: string }

const YOU_ASK = ['{x}? ', 'There is the {x}. ', '{x}, now. ', 'You will hear of the {x}. ', 'And the {x}. '];

export class Topics {
  private docs = new Map<string, LoreDoc | null>();
  /** What each person has told today, by the key of the thing. */
  private told = new Map<string, { day: number; keys: Set<string> }>();
  /** The things told the wanderer already, by anyone (hashed; saved): these teach no more. */
  private taught = new Set<number>();

  constructor(private readonly s: PlaySession) {}

  export(): number[] {
    return [...this.taught];
  }

  import(d: number[] | undefined): void {
    this.taught = new Set(Array.isArray(d) ? d.filter((x) => typeof x === 'number') : []);
  }

  // ---- What the talk is of, here --------------------------------------------------------------

  private deep(): boolean {
    const z = this.s.game.z;
    return z !== null && z <= -60;
  }

  /** What a kind of lore is of, for this person here: the realm's name, their faith's, the country's. */
  private of(kind: LoreKind, r: Resident): string | null {
    if (kind === 'theology') return r.p.faith ?? null;
    if (this.deep()) return null;
    if (kind === 'nature') return this.s.regions.here()?.name ?? null;
    return this.s.realms.realm(this.s.realms.hereRealm())?.name ?? null;
  }

  private doc(kind: LoreKind, r: Resident): LoreDoc | null {
    const of = this.of(kind, r), ask = this.s.world.requestLore;
    if (!of) return null;
    const [lon, lat] = this.s.travel.party(), key = kind === 'nature' ? `nature:${of}:${Math.round(lon)},${Math.round(lat)}` : `${kind}:${of}`;
    const had = this.docs.get(key);
    if (had !== undefined || !ask) return had ?? null;
    if (this.docs.size > 16) this.docs.clear();
    this.docs.set(key, null);
    background(ask(kind, of, { lon, lat }).then((d) => {
      this.docs.set(key, d);
    }), 'the game');
    return null;
  }

  /** Looks up what they might be asked of, as the talk begins. */
  prepare(r: Resident): void {
    if (r.p.age < 13) return;
    for (const k of ['history', 'law', 'nature', 'theology'] as const) this.doc(k, r);
  }

  /** Whether a person can be asked of a thing here at all. */
  canAsk(id: TopicId, r: Resident): boolean {
    if (id === 'faith') return !!r.p.faith;
    if (id === 'law') return !!this.s.justice.settlement();
    if (id === 'prices') return !!this.s.markets.here();
    return !this.deep();
  }

  // ---- The asking ------------------------------------------------------------------------------

  /** Asks: up to `n` things they know and have not told today, or how it is that they know nothing. `note`: what the wanderer learns. */
  ask(id: TopicId, r: Resident, n: number): { said: string[]; note?: string } {
    const t = TOPIC.get(id)!, day = Math.floor(this.s.game.time / DAY), level = knowing(r.p, id), key = `${r.p.id}#${id}#${day}`;
    if (r.p.age < 13) return { said: [vary(key, ['I do not know. You are the grown-up.', 'Ask my mother.', 'Is this a lesson? I have finished my lessons.'])] };
    if (level < KNOWS_LITTLE) return { said: [`${vary(key, t.no)} ${vary(`${key}#who`, [`Ask ${t.who}.`, `You want ${t.who}.`, `If I wanted to know, I would go to ${t.who}.`])}`] };
    let mine = this.told.get(r.p.id);
    if (!mine || mine.day !== day) {
      if (this.told.size > 400) this.told.clear();
      this.told.set(r.p.id, (mine = { day, keys: new Set() }));
    }
    const all = this.facts(id, r, level).filter((f) => f.need <= level && !mine.keys.has(f.key));
    if (!all.length) return { said: [vary(key, mine.keys.size ? ['That is all I know of it.', 'You have emptied me. Ask someone else.', 'No, that is the end of it.'] : ['Let me think... no. It has gone. Ask me again in a while.', 'I would have to think about that. Ask me later.'])] };
    // What the wanderer has not heard first; the common things before the rare, more or less, in an order of the teller's own.
    const fresh = (f: Fact) => !this.taught.has(hashString(f.key));
    const order = all.map((f) => ({ f, k: (fresh(f) ? 0 : 1e6) + f.need + hashString(`${r.p.id}#${f.key}`) % 30 })).sort((a, b) => a.k - b.k).slice(0, n).map((x) => x.f);
    let news = 0;
    for (const f of order) {
      mine.keys.add(f.key);
      if (fresh(f)) news++;
      this.taught.add(hashString(f.key));
      if (id === 'prices') this.s.markets.heard(f.text);
    }
    return { said: order.map((f) => f.text), note: news && t.kind ? this.learn(t.kind, r, level, news) : undefined };
  }

  /** What was told adds to the wanderer's own knowledge, as far as the teller's goes. */
  private learn(kind: KnowledgeKind, r: Resident, level: number, n: number): string | undefined {
    const sk = this.s.player?.get(Skills), of = this.of(kind, r);
    if (!sk || !of) return undefined;
    const had = sk.d.knowledge[`${kind}:${of}`]?.level ?? 0;
    if (had >= level) return undefined;
    sk.know(kind, of, n * Math.min(1.5, 0.4 + (level - had) / 30));
    const now = sk.d.knowledge[`${kind}:${of}`]?.level ?? 0;
    if (now <= had) return undefined;
    // The country is known by its name, once it has been talked of.
    if (kind === 'nature') this.s.regions.learn();
    this.s.player?.changed();
    const what = { history: `the history of ${of}`, law: `the law of ${of}`, theology: `the faith of ${of}`, nature: `the nature of ${of}` }[kind];
    return Math.floor(now / 5) > Math.floor(had / 5) || !had ? `You know more of ${what} now (${Math.round(now)}; the character sheet, @, has what you know).` : undefined;
  }

  // ---- What there is to tell --------------------------------------------------------------------

  private facts(id: TopicId, r: Resident, level: number): Fact[] {
    switch (id) {
      case 'realm': return this.realm(r);
      case 'past': return this.past(r);
      case 'law': return this.law(r);
      case 'plants': return this.nature(r, /plants/i);
      case 'beasts': return this.nature(r, /beasts|seen|tales/i);
      case 'prices': return this.prices(r, level);
      case 'faith': return this.faith(r);
    }
  }

  private sections(kind: LoreKind, r: Resident) {
    return this.doc(kind, r)?.sections ?? [];
  }

  private realm(r: Resident): Fact[] {
    const out: Fact[] = [], [lon, lat] = this.s.travel.party(), realms = this.s.realms;
    for (const line of realms.talk(lon, lat).filter((x) => !/^The changers/.test(x))) out.push({ key: `now:${line}`, need: 14, text: line });
    const here = realms.realm(realms.hereRealm());
    if (here) {
      const foes = realms.enemies(here.id).map((x) => realms.realm(x)?.name).filter((x): x is string => !!x);
      if (foes.length) out.push({ key: `war:${here.id}:${foes.join()}`, need: 14, text: `We are at war with ${listAnd(foes)}. ${vary(r.p.id, ['It was over something. It is always over something.', 'The young men went off singing. It was a short song.', 'You will see it in the price of iron, before you see it anywhere else.'])}` });
      if (here.rebels) out.push({ key: `rebels:${here.id}`, need: 30, text: `There are some who would have it otherwise: ${here.rebels.name}. You did not hear the name from me.` });
    }
    // (Who rules, and who holds the town for them, as it is now: game/war/rule.ts.)
    const town = this.s.justice.settlement(), now = here && this.s.rule.changed(here.id);
    if (now) out.push({ key: `rules:${here!.id}:${now}`, need: 12, text: now });
    if (town) this.s.rule.account(town.id).forEach((text, i) => out.push({ key: `holds:${town.id}:${text}`, need: 16 + i * 2, text }));
    for (const s of this.sections('history', r)) {
      if (now && s.title === 'Who rules') continue;
      if (!/^(Who rules|Friends and foes|Claims|Its people|Its wealth and arms)$/.test(s.title)) continue;
      (s.paras ?? []).forEach((p, i) => out.push({ key: `realm:${here?.id}:${s.title}:${i}`, need: s.need, text: this.said(p) }));
    }
    return out;
  }

  private past(r: Resident): Fact[] {
    const out: Fact[] = [], realm = this.s.realms.hereRealm();
    for (const s of this.sections('history', r)) {
      if (s.title === 'The realm') (s.paras ?? []).slice(1).forEach((p) => out.push({ key: `past:${realm}:founded`, need: 10, text: this.said(p) }));
      // The chronicle: the latest is common knowledge; the farther back, the more it takes.
      if (s.chronicle) (s.rows ?? []).forEach(([y, text], i) => out.push({ key: `past:${realm}:${y}:${i}`, need: 16 + i * 2, text: `In ${y}: ${text.charAt(0).toLowerCase() === text.charAt(0) ? text : text.replace(/^(The|A|An) /, (x) => x.toLowerCase())}.` }));
      if (s.title === 'Wars') (s.rows ?? []).forEach(([name, text], i) => out.push({ key: `past:${realm}:war:${name}`, need: 22 + i * 4, text: `They still talk of ${name}. ${cap(text.replace(/^[\d–, a-z]*: /, 'It was over '))}.` }));
      if (s.title === 'The line of rulers') (s.rows ?? []).slice(1).forEach(([name, text], i) => out.push({ key: `past:${realm}:ruler:${name}`, need: 26 + i * 4, text: `Before that there was ${name}: ${text}.` }));
    }
    return out;
  }

  /** The law as it is kept here: what is forbidden, and what is done about it (world/law.ts), with the realm's own. */
  private law(r: Resident): Fact[] {
    const place = this.s.justice.settlement();
    if (!place) return [];
    const ci = this.s.settlementSite()?.cultureIndex ?? this.s.townCulture() ?? r.p.culture, h = harshness(ci) * SENTENCE[this.s.rule.here().justice], t = CULTURES[ci]?.traditions ?? [];
    const pays = (kind: CrimeKind, value?: number) => {
      const x = sentenceFor([{ kind, at: 0, victim: '', witnesses: 1, ...(value ? { value } : {}) }], {}, h);
      return x.hang ? 'the rope' : listAnd([x.fine ? `a fine of ${moneyText(x.fine)}` : '', x.days ? `${x.days} days in the cells` : ''].filter(Boolean));
    };
    const out: Fact[] = [], add = (key: string, need: number, text: string) => out.push({ key: `law:${place.id}:${key}`, need, text });
    add('how', 14, h >= 1.25 ? `The law is hard in ${place.name}, and proud of it.` : h <= 0.9 ? `They go easy here, as these things go. ${place.name} has always been soft.` : `It is the usual law, in ${place.name}. Keep your hands to yourself.`);
    add('theft', 14, `Take what is not yours, and it is ${pays('theft', 10)} at the least. They brand you the second time.`);
    add('blows', 14, `Raise your hand to anyone where it is seen, and it is ${pays('assault')}. Three times, and you stand in the stocks as well.`);
    add('murder', 14, sentenceFor([{ kind: 'murder', at: 0, victim: '', witnesses: 1 }], {}, h).hang ? 'For murder they hang you. I do not think that will surprise you.' : 'They do not hang even for murder here: sixty days, and the brand. There are those who say it is too little.');
    add('blades', 16, 'Carry a blade if you like, but keep it sheathed in the streets. The watch will ask you once.');
    add('houses', 18, this.s.households.trespassLaw() ? `Do not walk into a house unasked. It is a matter for the watch here: ${pays('trespass')}.` : 'Walk into a house unasked, and the law will not trouble you. The people who live there will.');
    add('burglary', 24, `Break a lock to do it, and that is ${pays('burglary')}; and the cells, for a second.`);
    add('poison', 26, forbidsPoison(place.id) ? `Poison is forbidden here, even to carry: ${pays('poison_carried')}, and they do search people.` : 'You can carry poison about in this town, if you must. It is using it that they mind.');
    const banned = this.s.denounce.forbidden();
    add('magic', 20, banned.length ? `${cap(listAnd(banned))} ${banned.length > 1 ? 'are' : 'is'} forbidden here. It is ${pays(banned[0])}, and that is if the neighbours do not get to you first.` : 'There is no law against magic in this town. It is not the same as people liking it.');
    const strict = this.s.modesty.strictness();
    if (strict >= 0.5) add('dress', 18, strict >= 1.5 ? `Cover yourself. They will fine you for bare skin in the street: ${pays('indecency')}.` : 'Keep your clothes on in the street. They will not take you up for it, but they will talk for years.');
    if (this.s.settlementSite()?.zealous) add('heresy', 22, `Do not preach a foreign god in ${place.name}: ${pays('heresy')}.`);
    if (t.includes('merchantPrinces')) add('debt', 24, 'Pay what you owe. You may do most things here, but not that.');
    add('escape', 34, `If they lock you up, stay there. They add ten days and more for breaking out, and they do find you.`);
    if (this.s.law.wanted(place.id)) add('you', 14, 'Since you ask me about the law: they are looking for somebody. I would not stand about, if I looked like you.');
    for (const s of this.sections('law', r)) if (s.need && s.title !== 'Claims at law') (s.paras ?? []).forEach((p, i) => add(`realm:${s.title}:${i}`, s.need, this.said(p)));
    return out;
  }

  private nature(r: Resident, titles: RegExp): Fact[] {
    const out: Fact[] = [], of = this.of('nature', r);
    for (const s of this.sections('nature', r)) {
      if (!titles.test(s.title) || (/plants/i.test(s.title) !== titles.test('plants'))) continue;
      for (const [name, text] of s.rows ?? []) {
        const m = /^(.*?)\s*\b(Harmless|Wary|Dangerous|Deadly|Lethal); seen /.exec(text);
        const about = m ? m[1] : text, key = `nature:${of}:${name}`;
        const heed = m?.[2] === 'Dangerous' ? ' Give it room.' : m?.[2] === 'Deadly' ? ' Do not go looking for it.' : m?.[2] === 'Lethal' ? ' If you see it, you will not need my advice.' : '';
        const open = vary(key, YOU_ASK, hashString(r.p.id) % 7).replace('{x}', name.toLowerCase());
        out.push({ key, need: s.need, text: `${cap(open)}${about}${heed}` });
      }
    }
    return out;
  }

  /** Prices: the people's own purse first (food), then the market's, then the markets of the country about, to those who trade. */
  private prices(r: Resident, level: number): Fact[] {
    const m = this.s.markets.here();
    if (!m) return [];
    const day = Math.floor(this.s.game.time / DAY), out: Fact[] = [], [lon, lat] = this.s.travel.party();
    const all = this.s.markets.report(m), cheap = all.filter((x) => x.factor < 0.9).slice(0, 3), dear = all.filter((x) => x.factor > 1.12).slice(-3).reverse();
    const sum = this.s.markets.summary(m, 3);
    out.push({ key: `price:${m.id}:${day}:sum`, need: 14, text: sum || 'Nothing is out of the way just now: a fair price for most things.' });
    if (cheap.length) out.push({ key: `price:${m.id}:${day}:cheap`, need: 24, text: `If you are buying to sell elsewhere, buy ${listAnd(cheap.map((x) => x.name))}. You will not get ${cheap.length > 1 ? 'them' : 'it'} cheaper on the road.` });
    if (dear.length) out.push({ key: `price:${m.id}:${day}:dear`, need: 28, text: `Bring ${listAnd(dear.map((x) => x.name))}, if you can get ${dear.length > 1 ? 'them' : 'it'}. They will take all you have.` });
    this.s.markets.news(m, lon, lat, level >= 45 ? 4 : level >= 25 ? 2 : 0, `${r.p.id}#asked`).forEach((line) => out.push({ key: `price:${day}:${line}`, need: 25, text: line }));
    for (const line of this.s.markets.banditNews(lon, lat)) out.push({ key: `price:${day}:${line}`, need: 20, text: line });
    for (const line of this.s.realms.talk(lon, lat).filter((x) => /^The changers/.test(x))) out.push({ key: `price:${day}:${line}`, need: 35, text: line });
    return out;
  }

  private faith(r: Resident): Fact[] {
    const out: Fact[] = [], of = r.p.faith, me = this.s.player?.get(Identity)?.d.given ?? 'friend';
    for (const s of this.sections('theology', r)) {
      if (/^(Doctrine|Sects)$|^The line of/.test(s.title)) continue;
      for (const [name, text] of s.rows ?? []) {
        if (/suicide/i.test(`${name} ${text}`)) continue;
        out.push({ key: `faith:${of}:${name}`, need: s.need, text: s.title === 'The gods' ? `We keep ${name}: ${text}.` : /^From /.test(s.title) ? `It is written, ${me}, in ${name}: ${text.replace(/ \([^)]*\)$/, '')}` : text });
      }
      if (s.paras?.length && s.need) out.push({ key: `faith:${of}:${s.title}`, need: s.need, text: s.paras.slice(0, 2).join(' ') });
      if (s.list?.length) out.push({ key: `faith:${of}:places`, need: s.need, text: `Our holy places are ${listAnd(s.list.slice(0, 4))}. I have not seen one of them.` });
    }
    return out;
  }

  /** The lore's own sentence, as it is said aloud. */
  private said(text: string): string {
    return cap(text.replace(/ \([^)]*\)/g, '').replace(/, aged 0\b/, ', newborn').replace(/\s+/g, ' ').trim().replace(/([^.!?])$/, '$1.'));
  }
}
