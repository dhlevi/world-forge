/**
 * Reputation in play (docs/design/reputation.md, stage R1): where a deed is done (its city, region
 * and kingdom, from the settlements the worker gave: `LocalSite.realm`, `.region`), who saw it, and
 * what a reputation does: strangers' regard, the watch, prices, the work offered and doors opened.
 * The store itself is world/reputation.ts. Deeds go to the persona the wanderer is known by now
 * (their own name; a disguise's, stage R2).
 */
import { TILE_M } from '@worldforge/core/local/chunk';
import { callName, isWatch } from '../world/folk-fight';
import type { Resident } from '../world/population';
import { REP_TYPES, REP_WORDS, Reputation, SELF, repWord, type RepScope, type RepType, type ReputationData } from '../world/reputation';
import type { PlaySession } from './session';
import { Outfits } from './outfits';
import { cap } from '../util';

/** Out in the country, a deed counts in the region of the nearest settlement within this far (m). */
const COUNTRY_M = 10000;
/** A share of each type known, added to a stranger's regard (and for some trades, more). */
const REGARD: Record<RepType, number> = { warrior: 0.15, hero: 0.5, criminal: -0.3, villainy: -0.6, trader: 0.1, academic: 0.1 };
const MERCHANTS = /merchant|trader|shopkeeper|chandler|pedlar|hawker|money/;
const SCHOLARS = /scholar|scribe|priest|monk|nun|teacher|master|physician|librarian|mage|sage|notary|lawyer/;
const ROGUES = /thief|fence|smuggler|robber|cutpurse|brigand/;
/** Known this well as a criminal or villain, the watch know the wanderer's face; the folk will not ask a villain for help. */
export const NOTORIOUS = 40;

export class Renown {
  readonly store = new Reputation();
  /** Whom the wanderer is taken for now: their own name, or a disguise's (game/outfits.ts). */
  get persona(): string {
    return this.s.outfits.persona();
  }
  /** When the watch last warned a known rogue off, by settlement (game seconds). */
  private warned = new Map<string, number>();

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** A settlement's city, region and kingdom, by its id (as far as the settlements about are known). */
  scopeOf(siteId: string | null | undefined): RepScope {
    const site = siteId ? this.g.sites.find((x) => x.id === siteId) : undefined;
    if (!site) return siteId ? { city: { id: siteId, name: this.g.hud.settlement?.id === siteId ? this.g.hud.settlement.name : siteId } } : {};
    return { city: { id: site.id, name: site.name }, ...(site.region ? { region: site.region } : {}), ...(site.realm ? { realm: site.realm } : {}) };
  }

  /** Where the wanderer is: the settlement they are in; out in the country, the region of the nearest within 10 km. */
  here(): RepScope {
    const g = this.g, town = g.hud.settlement;
    if (town) return this.scopeOf(town.id);
    const x = (g.px + 0.5) * TILE_M, y = -(g.py + 0.5) * TILE_M;
    let best = null as (typeof g.sites)[number] | null, bd = COUNTRY_M;
    for (const st of g.sites) {
      const d = Math.hypot(st.x - x, st.y - y);
      if (d < bd && (st.region || st.realm)) [best, bd] = [st, d];
    }
    return best ? { ...(best.region ? { region: best.region } : {}), ...(best.realm ? { realm: best.realm } : {}) } : {};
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
  deed(type: RepType, size: number, witnesses = this.seen(), scope: RepScope = this.here(), as?: string): void {
    // A crime seen in a disguise may give it away first (game/outfits.ts): then it is the wanderer's own.
    if (!as && (type === 'criminal' || type === 'villainy') && this.persona !== SELF) this.s.outfits.witnessed(witnesses);
    const t = this.g.time, p = as ?? this.persona;
    const before = scope.city ? repWord(this.store.at(p, type, 'city', scope.city.id, t)) : null;
    if (!this.store.deed(p, type, size, witnesses, scope, t)) return;
    if (!scope.city) return;
    const after = repWord(this.store.at(p, type, 'city', scope.city.id, t));
    const who = p === SELF ? 'you' : this.s.outfits.personaName(p) ?? 'you';
    if (after && after !== before) this.g.say(`Word of ${who} goes about ${scope.city.name}: ${who === 'you' ? 'you are' : `${who} is`} ${after} there ${REP_WORDS[type].as}.`);
  }

  /** A crime on the record (world/law.ts, `onCrime`): Criminal or Villainy, by its kind. */
  crime(kind: string, witnesses: number): void {
    const v: Record<string, [RepType, number]> = {
      theft: ['criminal', 3], burglary: ['criminal', 4], trespass: ['criminal', 1], debt: ['criminal', 3], resisting: ['criminal', 3],
      assault: ['villainy', 3], murder: ['villainy', 10], livestock: ['villainy', 2],
    };
    const d = v[kind];
    // (A debt is the wanderer's own name's, whatever they wore.)
    if (d) this.deed(d[0], d[1], witnesses, this.here(), kind === 'debt' ? SELF : undefined);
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
    let v = place ? this.s.law.standing(place.id, t) * 0.5 : 0;
    for (const ty of REP_TYPES) {
      let w = REGARD[ty];
      if (ty === 'trader' && MERCHANTS.test(trade)) w = 0.3;
      if (ty === 'academic' && SCHOLARS.test(trade)) w = 0.3;
      if (ty === 'criminal' && (ROGUES.test(trade) || r.p.template === 'thief')) w = 0.2;
      if (ty === 'warrior' && isWatch(r)) w = 0.25;
      v += w * k[ty];
    }
    return v;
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

  /** A mod to knocking (game/households.ts): a hero is let in more readily, a rogue or a villain less. */
  doorMod(): number {
    const k = this.knownAll();
    return Math.round(k.hero / 4 - k.criminal / 4 - k.villainy / 3);
  }

  /** Whether the wanderer is notorious here (known as a criminal or villain, 40 or more). */
  notorious(): boolean {
    const k = this.knownAll();
    return Math.max(k.criminal, k.villainy) >= NOTORIOUS;
  }

  /**
   * The watch who see a notorious wanderer, not wanted here, warn them off (once a day in each
   * settlement), and know their face the more readily if they are wanted (game/justice.ts).
   */
  watchLooks(): void {
    const g = this.g, place = this.s.justice.settlement();
    if (!place || this.s.law.wanted(place.id) || !this.notorious()) return;
    if (g.time - (this.warned.get(place.id) ?? -1e9) < 86400) return;
    for (const w of this.s.people.all()) {
      if (!isWatch(w) || w.fight || w.plight || w.where === 'asleep' || w.z !== g.z) continue;
      if (Math.max(Math.abs(w.x - g.px), Math.abs(w.y - g.py)) > 6 || !g.isVisible(w.x, w.y)) continue;
      this.warned.set(place.id, g.time);
      const k = this.knownAll();
      g.say(this.s.people.voice(w, k.villainy >= k.criminal ? 'We know what you are. Hurt anyone here, and you hang.' : 'We know you. Keep your hands to yourself while you are here.', cap(callName(w, this.s.people.opinions))));
      this.s.people.opinions.add(w.p.id, w.p.name, 'knows your name', -10, g.time, 30, false);
      return;
    }
  }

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
    return { ...this.store.export(), disguise: this.s.outfits.export() };
  }

  import(d: ReputationData | undefined): void {
    this.store.import(d);
    this.s.outfits.import(d?.disguise);
    this.warned.clear();
  }
}
