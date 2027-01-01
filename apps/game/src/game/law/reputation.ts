/**
 * Reputation in play (docs/design/reputation.md, stage R1): where a deed is done (its city, region
 * and kingdom, from the settlements the worker gave: `LocalSite.realm`, `.region`), who saw it, and
 * what a reputation does: strangers' regard, the watch, prices, the work offered and doors opened.
 * The store itself is world/reputation.ts. Deeds go to the persona the wanderer is known by now
 * (their own name; a disguise's, stage R2).
 */
import { poisonous } from '../../rules/oils';
import { forbidsPoison } from '../../world/law';
import { TILE_M } from '@worldforge/core/local/chunk';
import { callName, isWatch } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import { REP_TYPES, REP_WORDS, Reputation, SELF, TRAVEL_D, repWord, type RepScope, type RepType, type ReputationData, type Told } from '../../world/reputation';
import { hashString } from '@worldforge/core/gen/rng';
import { check, DC } from '../../actors/checks';
import { Identity } from '../../actors/components/index';
import { Inventory } from '../../actors/items/inventory';
import { itemName, itemValue, type Item } from '../../actors/items/item';
import type { PlaySession } from '../session';
import type { LocalSite } from '../../worker/protocol';
import { Outfits } from './outfits';
import { minds, valuesOf } from '../../rules/values';
import { cap, chebXY } from '../../util';

/** Out in the country, a deed counts in the region of the nearest settlement within this far (m). */
const COUNTRY_M = 10000;
/** A share of each type known, added to a stranger's regard (and for some trades, more). */
const REGARD: Record<RepType, number> = { warrior: 0.15, hero: 0.5, criminal: -0.3, villainy: -0.6, trader: 0.1, academic: 0.1, mage: 0 };
const MERCHANTS = /merchant|trader|shopkeeper|chandler|pedlar|hawker|money/;
const SCHOLARS = /scholar|scribe|priest|monk|nun|teacher|master|physician|librarian|mage|sage|notary|lawyer/;
const ROGUES = /thief|fence|smuggler|robber|cutpurse|brigand/;
/** How much of what a person's factions think of the wanderer goes into what they think. */
const FACTION_SHARE = 0.6;
/** Deeds told of kept (the newest). */
const TOLD_KEPT = 60;
/** In a hundred: the days the watch stop one with a thin disguise or goods they should not have. */
const STOP_PCT = 20;
/** Known this well for something, a stranger speaks of it on meeting the wanderer. */
const MENTION = 40;
/** What a stranger says on meeting one known for each thing. */
const MENTIONS: Record<RepType, string> = {
  hero: 'You are the one folk speak well of, are you not? You are welcome here.',
  warrior: 'I have heard you are handy in a fight. I would not want to cross you.',
  villainy: 'I know who you are. Say what you want, and go.',
  criminal: 'I know your name. I will keep my hand on my purse, if it is all the same to you.',
  trader: 'You are the trader I have heard of. Come to buy, or to sell?',
  academic: 'You are the scholar folk talk of. It is an honour.',
  mage: 'You are the one who works magic. I have heard the tales.',
};
/** The words for a crime told of. */
const CRIME_TOLD: Record<string, string> = {
  theft: 'stole from honest folk', burglary: 'broke into a house', resisting: 'fought the watch', assault: 'set on someone in the street',
  murder: 'did murder', livestock: 'killed another\'s beast', smuggling: 'was caught smuggling',
  witchcraft: 'worked witchcraft', sorcery: 'worked sorcery',
};

/** Known this well as a criminal or villain, the watch know the wanderer's face; the folk will not ask a villain for help. */
export const NOTORIOUS = 40;

export class Renown {
  readonly store = new Reputation();
  /** Whom the wanderer is taken for now: their own name, or a disguise's (game/law/outfits.ts). */
  get persona(): string {
    return this.s.outfits.persona();
  }
  /** The day the watch last stopped the wanderer, by settlement. */
  private warned = new Map<string, number>();

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** Whose a settlement is now (a war may have moved it: game/war/campaigns.ts). */
  private realmNow(x: LocalSite): Pick<RepScope, 'realm'> {
    const r = this.s.campaigns.realmNow(x.id, x.realm);
    return r ? { realm: r } : {};
  }

  /** A settlement's city, region and kingdom, by its id (as far as the settlements about are known). */
  scopeOf(siteId: string | null | undefined): RepScope {
    const realm = (x: LocalSite) => this.realmNow(x);
    const site = siteId ? this.g.sites.find((x) => x.id === siteId) : undefined;
    if (!site) return siteId ? { city: { id: siteId, name: this.g.hud.settlement?.id === siteId ? this.g.hud.settlement.name : siteId } } : {};
    return { city: { id: site.id, name: site.name }, ...(site.region ? { region: site.region } : {}), ...realm(site) };
  }

  /** Where the wanderer is: the settlement they are in; out in the country, the region of the nearest within 10 km. */
  here(): RepScope {
    const realm = (x: LocalSite) => this.realmNow(x), g = this.g, town = g.hud.settlement;
    if (town) return this.scopeOf(town.id);
    const x = (g.px + 0.5) * TILE_M, y = -(g.py + 0.5) * TILE_M;
    let best = null as (typeof g.sites)[number] | null, bd = COUNTRY_M;
    for (const st of g.sites) {
      const d = Math.hypot(st.x - x, st.y - y);
      if (d < bd && (st.region || st.realm)) [best, bd] = [st, d];
    }
    return best ? { ...(best.region ? { region: best.region } : {}), ...realm(best) } : {};
  }

  /** Those who see the wanderer now (for a deed with no witnesses of its own). */
  seen(): number {
    const g = this.g;
    return this.s.state.mode === 'local' ? this.s.justice.seers(g.px, g.py, g.z).length : 0;
  }

  /**
   * A deed of a type and size, seen by so many (by default, whoever sees the wanderer now), where
   * the wanderer is (or at a settlement named). A new word for the reputation in its city is told.
   */
  deed(type: RepType, size: number, witnesses = this.seen(), scope: RepScope = this.here(), as?: string, what?: string): void {
    if (type === 'mage') this.s.did('sorcery');
    // A crime seen in a disguise may give it away first (game/law/outfits.ts): then it is the wanderer's own.
    if (!as && (type === 'criminal' || type === 'villainy') && this.persona !== SELF) this.s.outfits.witnessed(witnesses);
    const t = this.g.time, p = as ?? this.persona;
    const before = scope.city ? repWord(this.store.at(p, type, 'city', scope.city.id, t)) : null;
    if (!this.store.deed(p, type, size, witnesses, scope, t)) return;
    // Told of, as people talk (`rumours`).
    if (what) {
      this.told.push({ persona: p, what, type, size, t, ...(scope.city ? { city: scope.city.id, cityName: scope.city.name } : {}), ...(scope.region ? { region: scope.region.id } : {}) });
      if (this.told.length > TOLD_KEPT) this.told.shift();
    }
    if (!scope.city) return;
    const after = repWord(this.store.at(p, type, 'city', scope.city.id, t));
    const who = p === SELF ? 'you' : this.s.outfits.personaName(p) ?? 'you';
    if (after && after !== before) this.g.say(`Word of ${who} goes about ${scope.city.name}: ${who === 'you' ? 'you are' : `${who} is`} ${after} there ${REP_WORDS[type].as}.`);
  }

  /** A crime on the record (world/law.ts, `onCrime`): Criminal or Villainy, by its kind. */
  crime(kind: string, witnesses: number): void {
    const v: Record<string, [RepType, number]> = {
      theft: ['criminal', 3], burglary: ['criminal', 4], trespass: ['criminal', 1], debt: ['criminal', 3], resisting: ['criminal', 3],
      assault: ['villainy', 3], murder: ['villainy', 10], livestock: ['villainy', 2], smuggling: ['criminal', 3], witchcraft: ['criminal', 3], sorcery: ['criminal', 3], heresy: ['criminal', 2], arson: ['villainy', 8], unbranding: ['criminal', 3], escape: ['criminal', 4],
    };
    const d = v[kind];
    // (A debt is the wanderer's own name's, whatever they wore.)
    if (d) this.deed(d[0], d[1], witnesses, this.here(), kind === 'debt' ? SELF : undefined, CRIME_TOLD[kind]);
  }

  /** How well known the wanderer (as they are taken now) is for a type here. */
  known(type: RepType, scope: RepScope = this.here()): number {
    return this.store.known(this.persona, type, scope, this.g.time);
  }

  /** Every type as known here. */
  knownAll(scope: RepScope = this.here()): Record<RepType, number> {
    return this.store.knownAll(this.persona, scope, this.g.time);
  }

  /**
   * What a stranger here makes of the wanderer, before their own dealings: half the settlement's
   * regard (world/law.ts) and a share of each type known, by who they are (a merchant thinks more of
   * a trader, a scholar of a scholar, a rogue of a rogue).
   */
  attitude(r: Resident): number {
    if (r.p.template === 'bandit') return 0;
    const place = this.s.justice.settlement(), t = this.g.time;
    const k = this.knownAll(), trade = r.p.trade.toLowerCase();
    // (By what each holds to, a bad name or a good one is more to them, or less: rules/values.ts.)
    const own = valuesOf(r.p);
    let v = place ? this.s.law.standing(place.id, t) * 0.5 : 0;
    for (const ty of REP_TYPES) {
      let w = REGARD[ty];
      if (ty === 'trader' && MERCHANTS.test(trade)) w = 0.3;
      if (ty === 'academic' && SCHOLARS.test(trade)) w = 0.3;
      if (ty === 'criminal' && (ROGUES.test(trade) || r.p.template === 'thief')) w = 0.2;
      if (ty === 'warrior' && isWatch(r)) w = 0.25;
      else if (ty === 'criminal') w *= minds(own, 'theft');
      if (ty === 'villainy') w *= minds(own, 'cruelty');
      if (ty === 'hero') w *= Math.max(0.4, Math.min(1.5, 1 + (own.mercy - 20) / 100));
      if (ty === 'mage') w = this.mageRegard();
      v += w * k[ty];
    }
    // And their factions' regard (game/law/factions.ts): a good name in a town does not make a faction that hates the wanderer trust them.
    // And their faith's regard of the wanderer's, where it is known (docs/design/religion.md, R5: game/faith/devotion.ts).
    return v + FACTION_SHARE * this.s.factions.view(r).value + this.s.devotion.regardOf(r);
  }

  /** What a name as a mage is worth here (docs/design/magic.md, Stage M2): by how the place regards magic, on the whole. */
  private mageRegard(): number {
    const view = this.s.settlementSite()?.magic;
    if (!view) return 0;
    const W: Record<string, number> = { embraced: 0.2, tolerated: 0, licensed: 0.05, feared: -0.2, forbidden: -0.4 };
    const vs = Object.values(view);
    return vs.length ? vs.reduce((t, s) => t + (W[s] ?? 0), 0) / vs.length : 0;
  }

  /** What prices asked here are multiplied by: a known trader pays up to a twentieth less, a known rogue a tenth more, a feared villain a twentieth less. */
  buyFactor(): number {
    const k = this.knownAll();
    return (1 - 0.05 * k.trader / 100) * (1 + 0.1 * k.criminal / 100) * (1 - 0.05 * k.villainy / 100);
  }

  /** What is given for used things here is multiplied by: a known trader gets up to a tenth more (not for trade goods, which sell near the market's price). */
  sellFactor(): number {
    return 1 + 0.1 * this.known('trader') / 100;
  }

  /** What a sentence here is multiplied by: harsher by up to a third for a known rogue or villain, lighter by up to a sixth for a known hero. */
  sentenceFactor(): number {
    const k = this.knownAll();
    return (1 + Math.max(k.criminal, k.villainy) / 300) * (1 - k.hero / 600);
  }

  /** A mod to knocking (game/town/households.ts): a hero is let in more readily, a rogue or a villain less. */
  doorMod(): number {
    const k = this.knownAll();
    return Math.round(k.hero / 4 - k.criminal / 4 - k.villainy / 3);
  }

  /**
   * Whether honest folk who deal with the public shun the wanderer here (known as a villain, 40 or
   * more, and more than as a hero): the words for whom they shun ("one of your name"), or null.
   */
  shunned(scope: RepScope = this.here()): string | null {
    const k = this.knownAll(scope);
    if (k.villainy < NOTORIOUS || k.villainy <= k.hero) return null;
    return this.persona === SELF ? 'one of your name' : `${this.s.outfits.personaName(this.persona) ?? 'one of that name'}`;
  }

  /** Whether the wanderer is notorious here (known as a criminal or villain, 40 or more). */
  notorious(scope: RepScope = this.here()): boolean {
    const k = this.knownAll(scope);
    return Math.max(k.criminal, k.villainy) >= NOTORIOUS;
  }

  /**
   * The watch stop and question the wanderer (from review, 10 December 2026), once a day in each
   * settlement, when one of them sees them close (within six tiles): always when they are notorious
   * here (and not wanted: then it is an arrest), now and then (a fifth of the days) when they wear a
   * thin disguise (under 60) or carry contraband or stolen goods. The watchman looks them over (a
   * disguise is tested more keenly than in talk), and searches them: stolen goods and contraband are
   * found against Sleight of hand (hard) and taken, and it is theft (or smuggling) on the record,
   * and an arrest. Found with nothing, the wanderer is let go with a warning (and thought the worse of).
   */
  watchLooks(): void {
    const g = this.g, place = this.s.justice.settlement(), a = this.s.player, inv = a?.get(Inventory);
    if (!place || !a || !inv || this.s.law.wanted(place.id) || this.s.state.mode !== 'local') return;
    const day = Math.floor(g.time / 86400);
    if (this.warned.get(place.id) === day) return;
    const hidden = this.hidden(place.id);
    const q = this.s.outfits.quality();
    const now = hashString(`stop#${place.id}#${day}`) % 100 < STOP_PCT;
    if (!this.notorious() && !((q && q < 60) || hidden.length) ) return;
    if (!this.notorious() && !now) return;
    for (const w of this.s.people.all()) {
      if (!isWatch(w) || w.fight || w.plight || w.where === 'asleep' || w.z !== g.z) continue;
      if (chebXY(w.x, w.y, g.px, g.py) > 6 || !g.isVisible(w.x, w.y)) continue;
      this.warned.set(place.id, day);
      this.question(w, place);
      return;
    }
  }

  /** What the watch's search would find and take here: stolen goods, contraband, and poison where the place forbids it (Stage A3). */
  private hidden(placeId: string): Item[] {
    const inv = this.s.player?.get(Inventory);
    const banned = forbidsPoison(placeId);
    return (inv?.d.items ?? []).filter((i) => i.stolen || i.contraband || (banned && poisonous(i)));
  }

  /** A watchman's questions: a disguise looked over, and a search. */
  private question(w: Resident, place: { id: string; name: string }): void {
    const g = this.g, a = this.s.player!, inv = a.get(Inventory)!, name = cap(callName(w, this.s.people.opinions));
    const k = this.knownAll();
    g.say(this.s.people.voice(w, this.notorious() ? (k.villainy >= k.criminal ? 'Hold there. We know what you are. Let us see what you carry.' : 'Hold there. We know you. Turn out your bags.') : 'Hold there, you. A word, and a look in your bags.', name));
    g.time += 120;
    // A close look at a disguise, from one paid to look (keener than in talk).
    this.s.outfits.closeLook(w, 0.15);
    if (this.s.law.wanted(place.id)) {
      g.say(this.s.people.voice(w, 'I know that face. You are wanted here. Come quietly.', name));
      this.s.strife.start(w, 'arrest', 'player', g.time);
      w.fight!.warned = true;
      return;
    }
    const hidden = this.hidden(place.id);
    if (hidden.length) {
      const r = check(a, 'sleight', { difficulty: DC.hard, now: g.time });
      if (!r.ok) {
        const value = hidden.reduce((n, i) => n + itemValue(i), 0);
        for (const it of hidden) inv.drop(it.uid);
        a.changed();
        const smug = hidden.some((i) => i.contraband);
        const poison = hidden.filter((i) => !i.stolen && !i.contraband);
        // A thief found out: the thieves of the town are known to have them; one carrying the rebels' word, the rebels (game/law/factions.ts).
        this.s.factions.expose('thieves');
        if (hidden.some((i) => i.quest && this.s.quests.list.find((q) => q.id === i.quest)?.template === 'job_rebel_word')) this.s.factions.expose('rebels');
        g.say(`${name} finds ${hidden.length === 1 ? itemName(hidden[0], true) : `${hidden.length} things you should not have`}, and takes ${hidden.length === 1 ? 'it' : 'them'}.`);
        if (poison.length < hidden.length) this.s.law.crime(place, smug ? 'smuggling' : 'theft', 'the town', 2, g.time, value);
        // Poison where the place forbids it (docs/design/alchemy.md, Stage A3).
        if (poison.length) this.s.law.crime(place, 'poison_carried', 'the town', 2, g.time);
        this.s.strife.start(w, 'arrest', 'player', g.time);
        w.fight!.warned = true;
        g.say(`${this.s.people.voice(w, 'You will come with me.', name)} (Yield to go quietly.)`);
        return;
      }
      g.say(`${name} goes through your bags, and finds nothing; you keep your hands steady.`);
    } else g.say(`${name} goes through your bags, and finds nothing.`);
    this.s.people.opinions.add(w.p.id, w.p.name, 'questioned you', -5, g.time, 30, false);
    g.say(this.s.people.voice(w, 'Go on, then. We have our eye on you.', name));
  }

  /**
   * What people say of the deeds told of lately (talk: game/town/talking.ts): those done in this town in
   * the last month, and the bigger ones of the region once the word has reached it. Up to two.
   */
  rumours(): string[] {
    const g = this.g, scope = this.here(), out: string[] = [];
    const me = this.s.player?.get(Identity)?.d.full ?? 'a stranger';
    const recent = this.told.filter((d) => g.time - d.t <= 30 * 86400 && (d.city && d.city === scope.city?.id
      || (d.size >= 4 && d.region && d.region === scope.region?.id && g.time - d.t >= TRAVEL_D.region * 86400)));
    for (const d of recent.sort((x, y) => y.size - x.size || y.t - x.t).slice(0, 2)) {
      const where = d.city && d.city !== scope.city?.id ? ` in ${d.cityName}` : '';
      const you = d.persona === this.persona;
      const who = d.persona === SELF ? me : this.s.outfits.personaName(d.persona) ?? 'a stranger';
      out.push(you ? `They say it was you who ${d.what}${where}. Is it so?` : `They say ${who} ${d.what}${where}.`);
    }
    return out;
  }

  /** What a stranger who knows the wanderer's name here says of it on meeting them (once a day each): by what they are best known for (40 or more), or null. */
  mention(r: Resident): string | null {
    const k = this.knownAll(), day = Math.floor(this.g.time / 86400);
    const top = REP_TYPES.filter((ty) => k[ty] >= MENTION).sort((a, b) => k[b] - k[a])[0];
    const key = `${r.p.id}#${day}`;
    if (!top || this.mentioned.has(key) || r.p.template === 'bandit' || r.p.age < 12) return null;
    if (this.mentioned.size > 300) this.mentioned.clear();
    this.mentioned.add(key);
    const rogue = top === 'criminal' && (r.p.template === 'thief' || /thief|cutpurse|fence|smuggler/.test(r.p.trade.toLowerCase()));
    const said = rogue ? 'I know of you. One of us, more or less.' : MENTIONS[top];
    return this.s.people.voice(r, said, cap(callName(r, this.s.people.opinions)));
  }

  /** The deeds told of lately, for the journal: newest first. */
  toldOf(): { who: string; what: string; where: string; day: number }[] {
    return [...this.told].reverse().slice(0, 20).map((d) => ({ who: d.persona === SELF ? 'You' : cap(this.s.outfits.personaName(d.persona) ?? 'a stranger'), what: d.what, where: d.cityName ?? 'the country', day: Math.floor(d.t / 86400) + 1 }));
  }

  /** Deeds told of lately (`rumours`), and those a stranger has spoken of today. */
  private told: Told[] = [];
  private mentioned = new Set<string>();

  /** The reputation in words for the character sheet: by level and place, each type known. */
  lines(persona = SELF): { level: string; name: string; types: { type: RepType; name: string; as: string; word: string; value: number }[] }[] {
    const LEVEL: Record<string, string> = { global: 'The world', realm: 'Kingdom', region: 'Region', city: 'City' };
    return this.store.list(persona, this.g.time).map((e) => ({
      level: LEVEL[e.level], name: e.level === 'global' ? 'Everywhere' : e.name,
      types: REP_TYPES.filter((ty) => repWord(e.v[ty] ?? 0)).map((ty) => ({ type: ty, name: REP_WORDS[ty].name, as: REP_WORDS[ty].as, word: repWord(e.v[ty] ?? 0)!, value: Math.round(e.v[ty] ?? 0) })),
    })).filter((e) => e.types.length);
  }

  /** What the wanderer (as they are taken for now) is known for in a place, in a sentence, or null if nothing (the city view's account). */
  knownWords(scope: RepScope = this.here()): string | null {
    const k = this.knownAll(scope);
    const parts = REP_TYPES.filter((ty) => repWord(k[ty])).sort((a, b) => k[b] - k[a]).map((ty) => `${repWord(k[ty])} ${REP_WORDS[ty].as}`);
    if (!parts.length) return null;
    const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
    const who = this.persona === SELF ? 'You are' : `${cap(this.s.outfits.personaName(this.persona) ?? 'You')} is`;
    return `${who} ${list} here.`;
  }

  /** The disguises' reputations, for the character sheet: each persona known anywhere, with its lines. */
  personas(): { name: string; worn: boolean; lines: ReturnType<Renown['lines']> }[] {
    const out: { name: string; worn: boolean; lines: ReturnType<Renown['lines']> }[] = [];
    for (const o of this.s.outfits.list()) {
      if (!o.disguise) continue;
      const lines = this.lines(Outfits.persona(o));
      if (lines.length || this.s.outfits.wearing?.outfit === o.id) out.push({ name: o.disguise.persona, worn: this.s.outfits.wearing?.outfit === o.id, lines });
    }
    return out;
  }

  export(): ReputationData {
    return { ...this.store.export(), disguise: this.s.outfits.export(), ...(this.told.length ? { told: this.told.map((x) => ({ ...x })) } : {}) };
  }

  import(d: ReputationData | undefined): void {
    this.store.import(d);
    this.s.outfits.import(d?.disguise);
    this.told = (d?.told ?? []).filter((x) => x && typeof x.what === 'string' && typeof x.t === 'number').map((x) => ({ ...x }));
    this.warned.clear();
    this.mentioned.clear();
  }
}
