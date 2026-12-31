/**
 * What is to end the world (docs/design/great-foes.md; rules/cataclysm.ts, its stages and numbers): one at a time, on a clock of years,
 * spreading from a heart. The world goes on under it, and gets worse until someone ends it: the wanderer, or another.
 *
 * - **What it does:** the endless winter chills the weather by how deep one is in it (`climate`), and with the weather go the snow, the ice,
 *   the fields and the herbs; food and wood grow dear (`marketHit`); people leave (`fled`); its own beasts walk (`harsh`, worker/fauna.ts).
 * - **What is found out against it:** five keys, any three of them enough, each to be had in more than one way, from people of the towns.
 * - **Its end:** a fire lit at its heart. Others try for it too, seldom with any luck, the better for being told what the wanderer knows.
 * - **After:** the land heals from the edge inward, over a year; and many years on, there may be another.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { personName } from '@worldforge/core/lore/names';
import { check } from '../../actors/checks';
import { Inventory } from '../../actors/items/inventory';
import type { Item } from '../../actors/items/item';
import {
  CATACLYSMS, championFor, CHILL, CHILL_COLD, DEAR, depthAt, ENOUGH, FIRST_IN, forceAt, GONE_MOST, guardsFor, HEALS_D, HEART_FROM, KEYS, LATE_IN, NEXT_IN, reachAt, RITE_H, STAGES, takesFor,
  TALKED_KM, TRIED_FROM, TRY_EVERY_D, WIDER_FROM, WOOD, type CataclysmKind, type Key,
} from '../../rules/cataclysm';
import { bearing, cap, cheb, compassWord, DAY, kmBetween } from '../../util';
import type { MarketNode, SiteInfo } from '../../worker/protocol';
import type { Resident } from '../../world/population';
import { placeBeasts } from '../quests/contract';
import { lay, type Camped } from '../quests/deeds';
import type { Quest } from '../quests/model';
import { TEMPLATE_BY_ID } from '../quests/templates';
import { fill, moneyWords, placeName } from '../quests/words';
import type { PlaySession } from '../session';
import type { PlaceClimate } from '../weather/calendar';

type At = { lon: number; lat: number };
export interface Cataclysm {
  id: string;
  kind: CataclysmKind;
  name: string;
  heart: At;
  town: At & { id: string; name: string };
  began: number;
  /** Its stage (from 0), and when it came to it. */
  stage: number;
  at: number;
  /** What the wanderer has found out against it; and what they have passed on to others. */
  keys: Partial<Record<Key, number>>;
  told: Key[];
  known?: boolean;
  heard?: number;
  /** Whether the wanderer has seen its heart; its stones on the map; the week its beasts were last set about them; when a fire was last tried there. */
  seen?: boolean;
  c: Camped;
  week?: number;
  lit?: number;
  /** When another next tries for it, and those who have. */
  tryAt: number;
  tried: string[];
  over?: { t: number; how: 'you' | 'other'; by: string; reach: number; force: number };
}
export interface CataclysmData {
  /** The day the next begins. */
  next?: number;
  n: number;
  day: number;
  now?: Cataclysm;
  past: Cataclysm[];
  /** Whom of the towns the wanderer has asked, for what, and when. */
  asked: Record<string, number>;
}

const SAGE = /priest|monk|nun|abbot|abbess|friar|druid|scholar|scribe|sage|librarian|teacher|physician|astrologer|wizard|mage|alchemist/, HOLY = /priest|monk|nun|abbot|abbess|friar|druid|wizard|mage/;
const WILD = /hunter|trapper|shepherd|forester|woodcutter|charcoal|drover|pedlar|peddler|carter|fisher|herder/, HIGH = /reeve|mayor|councillor|alderman|captain|steward|magistrate|castellan|knight/;
const COST = { books: 90, map: 40, basket: 180 };
/** Days before one who had nothing to say may be asked again; how near (km) the snow the folk of the wilds must live to know it. */
const AGAIN_D = 14, NEAR_IT_KM = 120;
const POSTERS = ['temple', 'townhall', 'guildhall', 'keep', 'inn', 'market', 'tavern'];

export class Cataclysms {
  static readonly IDS: ReadonlySet<string> = new Set(['ct:light']);
  d: CataclysmData = { n: 0, day: -1, past: [], asked: {} };

  constructor(private readonly s: PlaySession) {}

  private get now(): number {
    return this.s.game.time;
  }
  private get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }
  private rnd(k: string): () => number {
    return mulberry32(hashString(`${this.s.o.settings.seed}#cataclysm#${k}`));
  }

  // ---- Where it is, and how it lies -------------------------------------------------------------------

  /** The one at work, or the one lately ended while the land heals of it. */
  private get lies(): Cataclysm | undefined {
    const last = this.d.past[this.d.past.length - 1];
    return this.d.now ?? (last?.over && this.now - last.over.t < HEALS_D * DAY ? last : undefined);
  }
  reach(c: Cataclysm): number {
    return c.over ? c.over.reach * Math.max(0, 1 - (this.now - c.over.t) / (HEALS_D * DAY)) : reachAt(c.stage, (this.now - c.at) / DAY);
  }
  private force(c: Cataclysm): number {
    return c.over ? c.over.force : forceAt(c.stage, (this.now - c.at) / DAY);
  }
  /** How hard it lies on a place, 0 to 1. */
  depth(lon: number, lat: number): number {
    const c = this.lies;
    return c ? depthAt(kmBetween(lon, lat, c.heart.lon, c.heart.lat), this.reach(c), this.force(c)) : 0;
  }
  private here(): number {
    return this.depth(...this.s.travel.party());
  }
  /** A place's climate under it: colder, by how deep in it the place lies; and snow enough to fall. (By half degrees, so that the weather is not reckoned afresh for nothing.) */
  climate<T extends Pick<PlaceClimate, 'warm' | 'cold' | 'precipSummer' | 'precipWinter'>>(lon: number, lat: number, p: T): T {
    const off = Math.round(this.depth(lon, lat) * CHILL * 2) / 2;
    if (!off) return p;
    return { ...p, warm: p.warm - off, cold: p.cold - off * CHILL_COLD, precipSummer: Math.max(p.precipSummer, 350), precipWinter: Math.max(p.precipWinter, 350) };
  }
  /** How thick its own beasts are about a place, for the worker (worker/fauna.ts): nothing, where it does not lie. */
  harsh(): number | undefined {
    return Math.round(this.here() * 20) / 20 || undefined;
  }
  marketHit(m: Pick<MarketNode, 'lon' | 'lat'>): { food: number; wood: number; cond: number; why: string } | null {
    const c = this.lies;
    if (!c) return null;
    const x = this.depth(m.lon, m.lat), reach = this.reach(c), why = CATACLYSMS[c.kind].why;
    if (x > 0.02) return { food: 1 + (DEAR.food - 1) * x, wood: 1 + (DEAR.wood - 1) * x, cond: DEAR.cond * x, why };
    // (Beyond it too, bread is dearer: what grew there does not come to market.)
    const f = this.force(c), km = f >= 0.5 ? kmBetween(m.lon, m.lat, c.heart.lon, c.heart.lat) : Infinity;
    return km < reach * 2 ? { food: 1 + DEAR.beyond * f * (1 - Math.max(0, km - reach) / reach), wood: 1, cond: -6 * f, why } : null;
  }
  /** Whether someone of the place about the wanderer has gone from it. */
  fled(id: string): boolean {
    if (!this.lies || id.includes(':')) return false;
    const x = this.here();
    // (Nobody goes who has the wanderer's word for something.)
    return x > 0.1 && !this.s.quests.active().some((q) => q.giver.id === id) && (hashString(`${id}#cold`) % 1000) / 1000 < GONE_MOST * x;
  }
  /** Whether people are on the road away from it, about the wanderer. */
  flight(): Cataclysm | null {
    const c = this.d.now;
    return c && c.stage >= 1 && kmBetween(...this.s.travel.party(), c.heart.lon, c.heart.lat) < this.reach(c) + 60 ? c : null;
  }

  // ---- As the years go --------------------------------------------------------------------------------

  /** One begins: its heart by the coldest of the towns some way off from the wanderer, beside a road out of it. */
  begin(range: [number, number] = HEART_FROM, kind: CataclysmKind = 'winter'): Cataclysm | null {
    if (this.d.now) return null;
    const nodes = this.s.markets.nodes ?? [], [lon, lat] = this.s.travel.party(), r = this.rnd(`begins#${this.d.n + 1}`);
    const fit = nodes.filter((m) => {
      const km = kmBetween(lon, lat, m.lon, m.lat);
      return km >= range[0] && km <= range[1] && m.nb.some((x) => !x[2] && nodes[x[0]]);
    }).sort((a, b) => Math.abs(b.lat) - Math.abs(a.lat));
    const town = fit[Math.floor(r() * Math.min(4, fit.length))];
    if (!town) return null;
    const ways = town.nb.filter((x) => !x[2] && nodes[x[0]]).map((x) => nodes[x[0]]), to = ways[Math.floor(r() * ways.length)], f = Math.min(0.45, (10 + r() * 12) / Math.max(1, kmBetween(town.lon, town.lat, to.lon, to.lat)));
    const n = ++this.d.n, t = CATACLYSMS[kind].title;
    this.d.now = {
      id: `w${n}`, kind, name: t[Math.floor(r() * t.length)], heart: { lon: town.lon + (to.lon - town.lon) * f + (r() - 0.5) * 0.03, lat: town.lat + (to.lat - town.lat) * f + (r() - 0.5) * 0.03 },
      town: { id: town.id, name: town.name, lon: town.lon, lat: town.lat }, began: this.now, stage: 0, at: this.now, keys: {}, told: [], c: {}, tryAt: Infinity, tried: [],
    };
    return this.d.now;
  }
  /** Brought on to a stage at once (for trying it out: `__session.cataclysm.to(3)` in the console of a development build). */
  to(stage: number): string {
    const c = this.d.now ?? this.begin() ?? this.begin(WIDER_FROM);
    if (!c) return 'The towns of the world are not known yet.';
    c.stage = Math.max(0, Math.min(STAGES.length - 1, stage - 1));
    c.at = this.now - 60 * DAY;
    this.stirs();
    this.hears(c);
    return `${c.name}, by ${c.town.name}: stage ${c.stage + 1}, ${Math.round(this.reach(c))} km; ${Math.round(kmBetween(...this.s.travel.party(), c.heart.lon, c.heart.lat))} km from you.`;
  }
  private stirs(): void {
    this.s.markets.stir();
    this.s.refreshClimate();
  }

  tick(now: number): void {
    const day = Math.floor(now / DAY), d = this.d;
    if (day === d.day || !this.s.markets.nodes) return;
    d.day = day;
    if (d.next === undefined) {
      // (In a life already longer than that: before long.)
      const u = this.rnd('first')(), first = Math.round(FIRST_IN[0] + u * (FIRST_IN[1] - FIRST_IN[0]));
      d.next = day <= first ? first : day + Math.round(LATE_IN[0] + u * (LATE_IN[1] - LATE_IN[0]));
    }
    if (!d.now && day >= d.next && !this.begin() && !this.begin(WIDER_FROM)) d.next = day + 20;
    if (this.lies) this.stirs();
    const c = d.now;
    if (!c) return;
    while (now - c.at >= STAGES[c.stage].days * DAY) {
      c.at += STAGES[c.stage].days * DAY;
      c.stage++;
      if (c.stage === TRIED_FROM) c.tryAt = c.at + TRY_EVERY_D * DAY;
    }
    while (d.now && now >= c.tryAt) this.tries(c);
    if (d.now) this.hears(c);
  }
  /** Come to a place where it is spoken of, or come under it: told, once for each stage. */
  private hears(c: Cataclysm): void {
    const w = this.words(c), def = CATACLYSMS[c.kind].stages[c.stage], near = kmBetween(...this.s.travel.party(), c.heart.lon, c.heart.lat) < this.reach(c) + TALKED_KM;
    if (c.stage < 1 || (c.heard ?? 0) >= c.stage || !near || !this.s.justice.settlement()) return;
    c.heard = c.stage;
    const news = !c.known || c.stage === 1;
    c.known = true;
    this.s.game.stopRun = true;
    this.s.game.say(`${cap(fill(def.told, w))}${news ? ' (Journal, Great foes.)' : ''}`);
  }
  private words(c: Cataclysm): Record<string, string> {
    const [lon, lat] = this.s.travel.party(), km = Math.round(kmBetween(lon, lat, c.town.lon, c.town.lat));
    return { name: c.name, town: c.town.name, km: String(km), dir: `to the ${this.toward(c.town)}` };
  }
  private toward(p: At): string {
    const [lon, lat] = this.s.travel.party();
    return compassWord(bearing((p.lon - lon) * Math.cos((lat * Math.PI) / 180), p.lat - lat));
  }

  /** Another goes to end it: most do not come back. */
  private tries(c: Cataclysm): void {
    const r = this.rnd(`${c.id}#tries#${Math.floor(c.tryAt / DAY)}`), at = c.tryAt, height = c.stage === STAGES.length - 1 ? (at - c.at) / (365 * DAY) : 0;
    c.tryAt = at + (TRY_EVERY_D + r() * TRY_EVERY_D) * DAY;
    const rv = this.s.rivals, near = rv.about(c.town.lon, c.town.lat).find((x) => rv.able(x.key) && !rv.jobOf(x.key)), female = r() < 0.4;
    const who = near && r() < 0.5 ? rv.called(near.key) : `${personName(this.s.townCulture() ?? 0, female, r).full}${r() < 0.5 ? ', a priest' : ', of nowhere in particular'}`;
    if (r() < championFor(c.told.length, height)) return this.end(c, 'other', who, at);
    c.tried.push(who);
    if (c.tried.length > 6) c.tried.shift();
    if (near && who === rv.called(near.key)) rv.rec(near.key).until = at + 90 * DAY;
  }

  // ---- What is found out ------------------------------------------------------------------------------

  keys(c: Cataclysm): number {
    return KEYS.filter((k) => c.keys[k] !== undefined).length;
  }
  private found(c: Cataclysm, k: Key): void {
    if (c.keys[k] !== undefined || c.over) return;
    c.keys[k] = this.now;
    c.known = true;
    const n = this.keys(c);
    this.s.game.say(`${CATACLYSMS[c.kind].keys[k].has} (${n >= ENOUGH ? 'You know enough against it, now.' : `${n} of the ${ENOUGH} things you need.`} Journal, Great foes.)`);
  }
  /** What can be asked of someone in a town about it (game/town/conversation.ts). */
  options(r: Resident): { id: string; label: string; why: string | null }[] {
    const c = this.d.now, out: { id: string; label: string; why: string | null }[] = [];
    if (!c?.known || r.p.age < 16 || r.p.template === 'bandit' || !this.s.justice.settlement()) return out;
    const trade = r.p.trade.toLowerCase(), sage = SAGE.test(trade), holy = HOLY.test(trade), high = HIGH.test(trade), old = r.p.age >= 62, n = this.keys(c), wild = WILD.test(trade) && kmBetween(...this.s.travel.party(), c.heart.lon, c.heart.lat) < this.reach(c) + NEAR_IT_KM;
    const money = this.inv?.money() ?? 0, add = (id: string, label: string, why: string | null = null) => {
      const t = this.d.asked[`${r.p.id}:${id}`];
      out.push({ id: `ct:${id}`, label, why: why ?? (t !== undefined && this.now - t < AGAIN_D * DAY ? 'You have asked them, and not long ago.' : null) });
    }, pays = (x: number) => (money < x ? 'You have not the coin.' : null), need = (k: number) => (n < k ? 'They would want to know that you have some idea what you are doing. (Two things known against it)' : null);
    if (sage) add('what', `What is ${c.stage ? 'this snow' : 'it that people dream of'}?`);
    if (!c.keys.name) {
      if (sage && !this.book()) add('book', 'Is it written of anywhere, by its own name?');
      if (old) add('old', 'Did your grandmother have a name for it?');
    }
    if (!c.keys.fear) {
      if (sage) add('books', `Look through what you have here, for what it fears. (${moneyWords(COST.books)})`, pays(COST.books));
      if (wild && c.stage) add('saw', 'What does it go round? What will it not come near?');
    }
    if (!c.keys.way && wild && c.stage) add('map', `Draw me the way in to the middle of it. (${moneyWords(COST.map)})`, pays(COST.map));
    if (!c.keys.fire) {
      if (/smith/.test(trade) && !/gold|silver|lock/.test(trade)) add('basket', `Make me an iron basket, to carry a fire that must not go out. (${moneyWords(COST.basket)})`, c.keys.fear ? pays(COST.basket) : 'You could not tell them what it is for. (You do not know yet what it fears.)');
      if (holy) add('coal', 'Let me have a coal of your altar\'s fire, for where I am going.');
    }
    if (!c.keys.ally) {
      if (holy) add('stand', 'Will you stand at the stones with me when I light it?', need(2));
      if (high) add('spears', 'Lend me spears, to hold the stones while I light it.', need(2));
    }
    if ((high || holy) && KEYS.some((k) => c.keys[k] !== undefined && k !== 'ally' && !c.told.includes(k))) add('tell', 'Write down what I know of it, and send it to whoever may use it.');
    return out;
  }
  private book(): Quest | undefined {
    return this.s.quests.active().find((q) => q.template === 'ct_book');
  }
  choose(r: Resident, id: string): string {
    const o = this.options(r).find((x) => x.id === id), c = this.d.now, s = this.s;
    if (!o || o.why || !c || !s.player) return 'Not now.';
    const what = id.slice(3), tries = (skill: string, dc: number) => check(s.player!, skill, { difficulty: dc, now: this.now }).ok, pay = (n: number) => {
      this.inv?.pay(n);
      s.player?.changed();
    };
    // (Asked once: whatever they said, they will say the same tomorrow.)
    if (what !== 'tell') this.d.asked[`${r.p.id}:${what}`] = this.now;
    switch (what) {
      case 'what': {
        const need = KEYS.filter((k) => c.keys[k] === undefined).slice(0, 3).map((k) => CATACLYSMS[c.kind].keys[k].hint.split(':')[0].toLowerCase());
        return `${c.stage ? `It is old, and it is not weather. ${cap(c.name)}, some of the books say, and then they stop, usually in the middle of a line.` : 'A dream is a dream. But I have asked, and it is always the same one, and I do not like that.'} It has a middle, by ${c.town.name}, and a fire lit there would end it, if it were the right fire, and the one who lit it knew enough. ${need.length ? `Find out ${need.length > 1 ? `${need.slice(0, -1).join(', ')}, ${need[need.length - 1]}` : need[0]}. Any three such things should do.` : 'You know more of it than I do.'}`;
      }
      case 'book': return this.sendsForBook(r);
      case 'old':
        if (!tries('persuasion', 35)) return 'She had a name for everything. Mostly for my grandfather. I do not remember one for snow.';
        this.found(c, 'name');
        return 'She did. She only said it once, and she put her hand over my mouth, not over hers. Come here. I will not say it loudly.';
      case 'books':
        pay(COST.books);
        this.s.advance(4 * 3600);
        this.found(c, 'fear');
        return 'Here. It is in the margin, in another hand. "It came to every hearth but one, and that was the first." It has been underlined, and then somebody has tried to scratch it out.';
      case 'saw':
        if (!tries('persuasion', 30)) return 'Nothing. It does not go round anything. You did not lose a dog to it, so I will say no more.';
        this.found(c, 'fear');
        return 'There is an old burnt place on the hill where nothing grows. The snow stops a yard off, all the way round. My dog sleeps there now. I cannot get him to come home.';
      case 'map':
        pay(COST.map);
        this.found(c, 'way');
        return 'Three stones, here, and you do not come at them from the front. Go round by the stream, while it is still a stream. I went as far as this mark. You can see where the pen stops.';
      case 'basket':
        pay(COST.basket);
        this.s.advance(6 * 3600);
        this.found(c, 'fire');
        return 'There. I put a coal in it from my own forge, that my father lit, and his. You say it is all the one fire, if you go back far enough. I should like that to be true.';
      case 'coal':
        if (s.reputation.knownAll().hero < 25 && !tries('persuasion', 45)) return 'It has been alight since before there were walls round it. I do not give it to people because they ask nicely.';
        this.found(c, 'fire');
        return 'Take it, then. It was lit from the one before it, and that from the one before. Do not breathe on it. It has been breathed on by better people.';
      case 'stand':
        if (!tries('persuasion', 40)) return 'I would be no use to you. I know what I am like in the cold.';
        this.found(c, 'ally');
        return 'I have told other people to be brave for thirty years. I suppose I had better come and see what it is like. I will be there before you.';
      case 'spears':
        if (s.reputation.knownAll().hero < 30 && !tries('persuasion', 50)) return 'I have walls to keep, and not enough people to stand on them. Ask me when it is over.';
        this.found(c, 'ally');
        return 'Twelve. I would send more if there were more. They will wait for you by the stones, and they will not wait long, so do not stop to look at the view.';
      case 'tell':
        c.told = KEYS.filter((k) => c.keys[k] !== undefined && k !== 'ally');
        s.reputation.deed('hero', 4, 4, undefined, undefined, `told what is known of ${c.name} to anyone who would listen`);
        return 'I will have it copied, and every rider who goes out of here will carry one. Somebody will know what to do with it. You need not have told us. I will write that down too.';
    }
    return 'Not now.';
  }
  /** A scholar knows of a book, in an old place not far off (game/quests/tpl-menace.ts, `ct_book`). */
  private sendsForBook(r: Resident): string {
    const s = this.s, [lon, lat] = s.travel.party(), town = s.justice.settlement(), c = town && s.quests.countryOf(town.id), none = 'It was, in a book this house had. There was a fire. It is odd how often there was a fire.';
    if (!town || !c) return none;
    const q = s.quests.make(TEMPLATE_BY_ID.get('ct_book')!, s.quests.personRef(r, town.id, town.name), c, hashString(`${this.d.now!.id}#book#${r.p.id}`), { lon, lat }, { words: { cold: this.d.now!.name } });
    if (!q) return none;
    s.game.say(s.quests.take(q));
    return q.text;
  }
  /** Work done that bears on it (game/quests.ts, `end`). */
  done(q: Quest): void {
    if (q.template === 'ct_book' && this.d.now) this.found(this.d.now, 'name');
  }

  // ---- At its heart -----------------------------------------------------------------------------------

  /** Each turn on the land: the stones stand at its heart, and what keeps them. */
  turn(): void {
    const c = this.d.now, s = this.s, g = s.game;
    if (!c || c.stage < 1 || s.state.mode !== 'local' || g.z !== null || s.state.dead) return;
    const km = kmBetween(...s.travel.party(), c.heart.lon, c.heart.lat);
    if (km < 4 && !c.keys.way) this.found(c, 'way');
    if (km > 0.4) return;
    c.c.spot ??= { ...c.heart, name: 'the stones', set: 'heart' };
    const at = lay({ s }, c.c);
    if (!at) return;
    const week = Math.floor(this.now / (7 * DAY));
    if (c.week !== week && placeBeasts(s, `ct:${c.id}:${week}`, CATACLYSMS[c.kind].guards, c.heart, guardsFor(c.stage, c.keys))) c.week = week;
    if (!c.seen && cheb(at, g.px, g.py) <= 24) {
      c.seen = c.known = true;
      g.say(`Three stones, with the snow lying smooth between them, as if it were waiting to be written on. There is no wind here. ${c.keys.ally ? 'Those who said they would come are here, and have not lit a fire of their own. They were waiting for yours. ' : ''}Something is breathing, and it is not you. (The fire must be lit among the stones: Shift+E, or the skill menu.)`);
    }
  }
  /** The firewood to hand: carried, or laid down among the stones (it is more than most can carry at once). */
  private woodpile(): { it: Item; x?: number; y?: number }[] {
    const g = this.s.game, at = this.d.now?.c.spot?.laid, out: { it: Item; x?: number; y?: number }[] = (this.inv?.d.items ?? []).map((it) => ({ it }));
    if (at) for (let y = at.y - 4; y <= at.y + 4; y++) for (let x = at.x - 4; x <= at.x + 4; x++) for (const it of g.ground.at(x, y)) out.push({ it, x, y });
    return out.filter((p) => p.it.def === 'firewood');
  }
  private wood(): number {
    return this.woodpile().reduce((n, p) => n + p.it.qty, 0);
  }
  private get hours(): number {
    return this.d.now?.keys.name !== undefined ? RITE_H.named : RITE_H.plain;
  }
  /** Among the stones (game/field/fieldcraft.ts). */
  actions(x: number, y: number): { id: string; label: string; why: string | null }[] {
    const c = this.d.now, at = c?.c.spot?.laid, g = this.s.game;
    if (!c || !at || g.z !== null || cheb(at, x, y) > 2 || cheb(at, g.px, g.py) > 3) return [];
    const n = this.keys(c);
    return [{
      id: 'ct:light', label: `Light the fire that ends ${c.name} (${this.hours === 1 ? 'an hour' : `${this.hours} hours`}; ${n >= ENOUGH ? 'you know enough' : n ? 'you do not know enough, and it may not take' : 'you know nothing of it, and it will hardly take'})`,
      why: this.wood() < WOOD ? `You need ${WOOD} bundles of firewood, carried or laid down among the stones.` : c.lit !== undefined && this.now - c.lit < DAY ? 'The ground is still smoking. It will not take again today.' : null,
    }];
  }
  async act(id: string): Promise<void> {
    const c = this.d.now, s = this.s;
    if (id !== 'ct:light' || !c || this.wood() < WOOD || !(await s.field.work(this.hours * 3600, 'Feeding the fire')).done) return;
    let n = WOOD;
    for (const { it, x, y } of this.woodpile()) {
      const take = Math.min(n, it.qty);
      n -= take;
      if (take < it.qty) it.qty -= take;
      else if (x !== undefined) s.game.ground.take(x, y!, it.uid);
      else this.inv?.drop(it.uid);
    }
    s.player?.changed();
    this.burns(c);
  }
  /** The fire is lit: it takes, or it does not. */
  burns(c: Cataclysm): boolean {
    const g = this.s.game, k = c.keys;
    c.lit = this.now;
    if (g.dice.random() >= takesFor(this.keys(c), c.stage)) {
      g.say('It catches, and stands up, and for a moment there are three shadows behind the three stones, all of them yours. Then it lies down again like a dog that has been told to. The snow closes over the place.');
      c.week = undefined;
      return false;
    }
    g.say(`The fire takes. ${k.fire !== undefined ? 'It goes from your basket as if it knew the way. ' : ''}${k.name !== undefined ? 'You say the name, and something that has not been spoken to for a very long time stops what it is doing. ' : ''}The first drop falls from the nearest stone, and then all of them are running with it, and you can hear water, under the snow, going somewhere.`);
    this.end(c, 'you', 'you');
    return true;
  }
  private end(c: Cataclysm, how: 'you' | 'other', by: string, t = this.now): void {
    const s = this.s, reach = this.reach(c), force = this.force(c);
    c.over = { t, how, by, reach, force };
    this.d.now = undefined;
    this.d.past.push(c);
    this.d.next = Math.floor(t / DAY) + Math.round(NEXT_IN[0] + this.rnd(`after#${c.id}`)() * (NEXT_IN[1] - NEXT_IN[0]));
    this.d.asked = {};
    this.stirs();
    if (how === 'you') {
      s.law.deed({ id: c.town.id, name: c.town.name }, `ended ${c.name}`, 100, t);
      s.reputation.deed('hero', 40, 12, s.reputation.scopeOf(c.town.id), undefined, `ended ${c.name}`);
      s.reputation.deed('hero', 30, 12);
      s.company.mind.saw('victory', 2);
    }
    for (const q of s.quests.active()) if (q.words.menace === c.id && how !== 'you') s.quests.close(q, 'overtaken', `${c.name} is over`);
    if (c.known && how === 'other') s.game.say(this.ending(c));
  }
  private ending(c: Cataclysm): string {
    return c.over?.how === 'you' ? `${cap(c.name)} is over. You ended it.` : `${cap(c.name)} is over. ${cap(c.over!.by)}${c.over!.by.includes(',') ? ',' : ''} went in among the stones by ${c.town.name} with a fire in a basket, and did not come out, but the fire did not go out either.`;
  }

  // ---- For the quests that name it (words.menace), as the great foes answer for theirs (game/story/menaces.ts) ----

  is(id: string): boolean {
    return this.d.now?.id === id || this.d.past.some((x) => x.id === id);
  }
  down(id: string): boolean {
    return this.d.now?.id !== id;
  }
  nameOf(id: string): string {
    return (this.d.now?.id === id ? this.d.now : this.d.past.find((x) => x.id === id))?.name ?? 'it';
  }
  where(): string {
    const c = this.d.now;
    if (!c) return 'nowhere now';
    const n = this.keys(c), left = KEYS.filter((k) => c.keys[k] === undefined);
    return `${c.keys.way !== undefined ? `three stones, ${this.wayTo(c.heart)}` : `somewhere by ${c.town.name}, ${this.wayTo(c.town)}`}. ${n >= ENOUGH ? `You know enough. Bring ${WOOD} bundles of firewood` : `You know ${n} of the ${ENOUGH} things you need. ${left.slice(0, 2).map((k) => CATACLYSMS[c.kind].keys[k].hint.replace(/\.$/, '')).join('. ')}`}`;
  }
  private wayTo(p: At): string {
    const [lon, lat] = this.s.travel.party(), km = Math.round(kmBetween(lon, lat, p.lon, p.lat));
    return km < 1 ? 'close by' : `${km} km ${this.toward(p)}`;
  }

  // ---- Told of ----------------------------------------------------------------------------------------

  /** What is said of it (game/town/talking.ts). */
  news(): string[] {
    const c = this.d.now, [lon, lat] = this.s.travel.party(), last = this.d.past[this.d.past.length - 1], day = Math.floor(this.now / DAY);
    if (!c) return last?.over && this.now - last.over.t < 2 * HEALS_D * DAY ? [this.ending(last).replace(/ You ended it\./, ' Somebody walked in there with a fire. They say it was nobody you would look at twice.')] : [];
    if (kmBetween(lon, lat, c.heart.lon, c.heart.lat) > this.reach(c) + TALKED_KM) return [];
    const talk = CATACLYSMS[c.kind].stages[c.stage].talk;
    c.known = true;
    return [cap(fill(talk[day % talk.length], this.words(c))), ...(c.tried.length && day % 2 ? [`${cap(c.tried[c.tried.length - 1])}, went in to end it. That was a while ago now.`] : [])];
  }
  /** What is put up of it on a town's board. */
  board(site: SiteInfo): [string, string, string][] {
    const c = this.d.now, x = this.depth(site.lon, site.lat);
    if (!c?.stage || kmBetween(site.lon, site.lat, c.heart.lon, c.heart.lat) > this.reach(c) + 120) return [];
    if (x > 0.35) return [['The stove', 'The stove in the hall is for everyone. Bring wood if you have it. If you are the last awake, wake somebody else.', 'the council']];
    if (x > 0) return [['Firewood', 'Nobody is to be charged for wood who has a child or a cough. We will know.', 'the council']];
    return [['Room', `Those coming from ${c.town.name} way will want a floor. Say how many you can take, and do not say none.`, 'the temple']];
  }
  /** The work put up against it: once it can be seen to be there (game/quests.ts). */
  notices(site: SiteInfo): Quest[] {
    const c = this.d.now, s = this.s, country = s.quests.countryOf(site.id);
    if (!c?.stage || !country || kmBetween(site.lon, site.lat, c.heart.lon, c.heart.lat) > this.reach(c) + 120) return [];
    const had = s.quests.list.find((q) => q.id === `ct-${c.id}`), at = site.places.map((p) => ({ p, k: POSTERS.indexOf(p.role ?? p.kind) })).filter((x) => x.k >= 0).sort((a, b) => a.k - b.k)[0]?.p;
    c.known = true;
    if (had || !at) return had ? [had] : [];
    const q = s.quests.make(TEMPLATE_BY_ID.get('ct_winter')!, { kind: 'place', id: at.id, placeId: at.id, name: placeName(at.name), siteId: site.id, siteName: site.name, lon: at.lon, lat: at.lat }, country, hashString(`${c.id}#end`), { lon: site.lon, lat: site.lat }, { words: { menace: c.id, cold: c.name, coldTown: c.town.name } });
    if (!q) return [];
    q.id = `ct-${c.id}`;
    q.reward.copper = 400 + 200 * c.stage;
    return [q];
  }
  /** Its heart, once the way in is known (the travel map's list). */
  destinations(): { id: string; name: string; note: string; lon: number; lat: number }[] {
    const c = this.d.now;
    return c?.keys.way !== undefined ? [{ id: `ct:${c.id}`, name: 'The three stones', note: `the heart of ${c.name}`, ...c.heart }] : [];
  }
  /** For the journal, as the great foes are. */
  known(): { id: string; name: string; who: string; word: string; lines: string[] }[] {
    return [...(this.d.now ? [this.d.now] : []), ...[...this.d.past].reverse()].filter((c) => c.known).map((c) => {
      const def = CATACLYSMS[c.kind], n = this.keys(c);
      return {
        id: c.id, name: cap(c.name), who: `${def.word}, from about ${c.town.name}`, word: c.over ? this.ending(c) : `${def.stages[c.stage].word}.${c.stage ? ` It reaches ${Math.round(this.reach(c) / 10) * 10} km from its heart${this.here() > 0 ? ', and lies on the country where you are' : ''}.` : ''}`,
        lines: c.over ? (this.now - c.over.t < HEALS_D * DAY ? ['The land is mending, from the edge inward. It will take about a year.'] : []) : [
          `A fire lit at its heart would end it. ${n >= ENOUGH ? `You know enough to light it. Bring ${WOOD} bundles of firewood.` : `Of five things to be known against it, any three should be enough. You have ${n || 'none'}.`}`,
          ...KEYS.map((k) => (c.keys[k] !== undefined ? def.keys[k].has : def.keys[k].hint)),
          ...(c.told.length ? ['What you know has been sent to others, who may do better for it.'] : []),
          ...(c.tried.length ? [`Others have gone in to end it: ${c.tried.join('; ')}.`] : []),
        ],
      };
    });
  }

  // ---- Saving -----------------------------------------------------------------------------------------

  export(): CataclysmData | undefined {
    return this.d.next === undefined && !this.d.now ? undefined : (JSON.parse(JSON.stringify(this.d, (_k, v: unknown) => (v === Infinity ? -1 : v))) as CataclysmData);
  }
  import(d: CataclysmData | undefined): void {
    this.d = d?.past ? (JSON.parse(JSON.stringify(d)) as CataclysmData) : { n: 0, day: -1, past: [], asked: {} };
    if (this.d.now && this.d.now.tryAt < 0) this.d.now.tryAt = Infinity;
  }
}
