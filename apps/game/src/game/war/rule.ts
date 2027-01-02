/**
 * Who rules, and how (docs/design/kingdoms.md; rules/realm.ts, its numbers): every realm, those of the world and the wanderer's own, by the same few things.
 *
 * - **A ruler,** at first the atlas's own. They grow old and die, or their term is out, and somebody follows; and sometimes two do.
 * - **Laws,** which are felt in its towns: by the markets, the courts, mages, those who pray to somebody else, and those with a homestead to be taxed.
 * - **Somebody who holds each town for it.** In the world's realms they are worked out from the town and the year, and not kept. A town taken by the wanderer
 *   has its own still, who has changed sides; and then they are kept, and can be changed (game/story/crown.ts).
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { personName } from '@worldforge/core/lore/names';
import { Identity } from '../../actors/components';
import { dies } from '../../rules/heirs';
import * as K from '../../rules/realm';
import { valuesOf, type Values } from '../../rules/values';
import { cap, DAY, kmBetween, listAnd } from '../../util';
import type { MarketNode, RealmNode, SiteInfo } from '../../worker/protocol';
import type { PlaySession } from '../session';
import type { Child } from '../home/children';

const YEAR = 365 * DAY;

/** One who holds a town. */
export interface Governor {
  id: string;
  name: string;
  given: string;
  female: boolean;
  born: number;
  v: Values;
  skill: number;
  /** How true to the one they hold it for (0 to 100). */
  loyal: number;
  since: number;
  /** What they are to the wanderer, if anything; whether the books have been looked at, and what they had then. */
  kin?: 'spouse' | 'child' | 'sibling' | 'parent' | 'friend';
  seen?: { t: number; share: number };
  /** Told to pay it back: they take less. */
  warned?: true;
}
export interface Ruler { name: string; given: string; family: string; female: boolean; born: number; since: number; how: string }
interface Kept { who?: Ruler; laws?: Partial<K.Laws> }
export interface RuleData {
  month: number;
  by: Record<number, Kept>;
  /** Those kept: of the wanderer's own towns (null: nobody). */
  gov: Record<string, Governor | null>;
  /** A realm whose ruler has died with nobody named: to be settled when it can be (game/story/heritage.ts). */
  open?: number;
}
const NONE = (): RuleData => ({ month: -1, by: {}, gov: {} });

export class Rule {
  d: RuleData = NONE();
  private made = new Map<string, { day: number; g: Governor }>();

  constructor(private readonly s: PlaySession) {}

  private get now(): number {
    return this.s.game.time;
  }
  private hash(key: string): number {
    return hashString(`${this.s.o.settings.seed}#rule#${key}`) >>> 0;
  }
  private rnd(key: string): () => number {
    return mulberry32(this.hash(key));
  }
  private mine(realm: number): boolean {
    return this.s.crown.d?.realm === realm && realm >= 0;
  }

  // ---- Who rules -----------------------------------------------------------------------------------------------------------

  /** Null: a council, or nobody. */
  ruler(realm: number): Ruler | null {
    const r = this.s.realms.realm(realm), k = this.d.by[realm]?.who;
    if (this.mine(realm)) {
      const me = this.s.player?.get(Identity)?.d;
      return me ? { name: me.full, given: me.given, family: me.family ?? '', female: me.female, born: this.now - (this.s.player!.get(Identity)!.ageAt(this.now)) * YEAR, since: this.s.crown.d!.since, how: 'took it' } : null;
    }
    if (k) return k;
    if (!r?.ruler) return null;
    const q = r.ruler, y = this.s.realms.info?.year ?? 0;
    return { name: q.styled, given: q.given, family: q.family, female: q.female, born: (q.born - y) * YEAR, since: (q.from - y) * YEAR, how: q.how };
  }
  private styled(r: RealmNode, given: string, female: boolean): string {
    return r.ruler ? `${r.ruler.titles[female ? 1 : 0]} ${given}` : given;
  }
  /** What one who rules is likely to hold to: as anyone, by who they are. */
  private held(x: { name: string; born: number }): Values {
    return valuesOf({ id: `${x.name}#${Math.floor(x.born / DAY)}`, traits: [], trade: 'lord' });
  }

  // ---- Laws -----------------------------------------------------------------------------------------------------------------

  laws(realm: number): K.Laws {
    if (realm < 0) return K.PLAIN_LAWS;
    const r = this.s.realms.realm(realm), n = this.s.realms.info?.realms.length ?? 1, h = this.hash(`laws#${realm}`) % 100, poor = r ? r.wealth / n : 0.5;
    return { ...K.PLAIN_LAWS, ...(this.mine(realm) || this.d.by[realm]?.who ? {} : { tax: h < 12 + poor * 30 ? 'hard' : h > 88 - (1 - poor) * 12 ? 'light' : 'fair' }), ...this.d.by[realm]?.laws };
  }
  /** One of them changed: cried in the towns, and felt from then on. */
  enacts(realm: number, id: K.LawId, opt: string): void {
    const k = (this.d.by[realm] ??= {});
    k.laws = { ...k.laws, [id]: opt };
    this.s.forgetSites();
  }
  /** Whose a settlement is. */
  realmOf(id: string): number {
    const M = this.s.markets, m = M.at(id);
    return m ? m.realm : M.nearestTown(...this.s.travel.party())?.realm ?? -1;
  }
  here(): K.Laws {
    const s = this.s, t = s.game.hud.town ?? s.game.hud.settlement;
    return this.laws(t ? this.realmOf(t.id) : s.realms.hereRealm());
  }
  /** A settlement as the law of its realm has it: what is made there of mages, and of other gods. */
  lawful(site: SiteInfo | null): SiteInfo | null {
    if (!site || site.id.startsWith('deeptown') || site.id.endsWith('~halls')) return site;
    const l = this.laws(this.realmOf(site.id));
    if (l.magic === 'custom' && l.faith === 'custom') return site;
    const out = { ...site };
    if (l.magic !== 'custom' && site.magic) out.magic = Object.fromEntries(Object.entries(site.magic).map(([k, v]) => [k, l.magic === 'free' ? (v === 'embraced' ? v : 'tolerated') : v === 'embraced' ? 'feared' : 'forbidden']));
    if (l.faith !== 'custom') out.zealous = l.faith === 'one';
    return out;
  }
  /** What the laws do to how a town does (game/economy/markets.ts). */
  realmHit(realm: number): { cond: number; why: string } | null {
    if (realm < 0) return null;
    const l = this.laws(realm), t = K.DOES.tax[l.tax], a = K.DOES.levy[l.levy];
    return t + a ? { cond: t + a, why: Math.abs(t) >= Math.abs(a) ? `${l.tax} taxes` : l.levy === 'all' ? 'the men taken for the army' : 'nobody being taken for the army' } : null;
  }

  // ---- Who holds a town -------------------------------------------------------------------------------------------------------

  /** Null: nobody. In the world's realms, by the town and the year; in the wanderer's, whoever is kept. */
  governor(m: MarketNode): Governor | null {
    if (m.realm < 0 || m.tier === 'village') return null;
    if (this.mine(m.realm)) {
      if (this.d.gov[m.id] === undefined) {
        // (Theirs before it was the wanderer's. They have sworn. It is what they do.)
        const g = m.id === this.s.crown.d!.seat ? null : this.born(m);
        this.d.gov[m.id] = g && { ...g, loyal: Math.round(K.TRUE.taken + g.v.loyalty * 0.1), since: this.now };
      }
      return this.d.gov[m.id] ?? null;
    }
    const day = Math.floor(this.now / DAY), had = this.made.get(m.id);
    if (had?.day === day) return had.g;
    const g = this.born(m);
    this.made.set(m.id, { day, g });
    return g;
  }
  private born(m: MarketNode): Governor {
    const held = this.s.campaigns.d.held[m.id], key = held && !this.mine(held.realm) ? `${m.id}@${held.realm}` : m.id, h = this.hash(`term#${key}`), L = K.TERM[0] + (h % (K.TERM[1] - K.TERM[0])), day = Math.floor(this.now / DAY), k = Math.floor((day + (h >>> 8) % L) / L), from = k * L - ((h >>> 8) % L);
    const r = this.rnd(`gov#${key}#${k}`), realm = this.s.realms.realm(m.realm), female = r() < 0.25, nm = personName(realm?.culture ?? 0, female, r), id = `gov:${m.id}#${k}`, v = valuesOf({ id, traits: [], trade: 'reeve' }), age = 30 + Math.floor(r() * 26);
    return { id, name: nm.full, given: nm.given, female, born: (from - age * 365) * DAY, v, skill: Math.round(25 + r() * 50), loyal: Math.round(Math.max(5, Math.min(95, K.TRUE.rests + v.loyalty * K.TRUE.loyal - (realm?.rebels?.unrest ?? 0) * 25 + (r() - 0.5) * 20))), since: Math.max(from * DAY, held?.since ?? -1e12) };
  }
  /** Set over a town of the wanderer's. */
  sets(town: string, g: Omit<Governor, 'since' | 'loyal'> & { loyal?: number } | null): void {
    this.d.gov[town] = g && { ...g, loyal: g.loyal ?? K.TRUE.own + (g.kin && g.kin !== 'friend' ? K.TRUE.kin / 2 : 0), since: this.now };
  }
  holds(id: string): string | undefined {
    return Object.entries(this.d.gov).find(([, g]) => g?.id === id)?.[0];
  }

  // ---- As the months go --------------------------------------------------------------------------------------------------------

  /** Each hour: rulers who have died, or whose term is out. */
  tick(): void {
    const s = this.s, info = s.realms.info, mo = Math.floor(this.now / (30 * DAY));
    if (!info || !s.markets.nodes || !s.campaigns.ready()) return;
    if (this.d.open !== undefined) {
      const x = this.d.open;
      this.d.open = undefined;
      this.orphaned(x);
    }
    if (this.d.month < 0) this.d.month = mo;
    for (let m = Math.max(this.d.month + 1, mo - 24); m <= mo; m++) for (const r of [...info.realms]) this.month(r, m);
    this.d.month = mo;
  }
  private month(r: RealmNode, mo: number): void {
    if (r.gone || this.mine(r.id) || !r.ruler) return;
    const x = this.ruler(r.id)!, t = mo * 30 * DAY, u = (k: string) => (this.hash(`${k}#${r.id}#${mo}`) % 1e6) / 1e6, age = Math.max(0, Math.floor((t - x.born) / YEAR));
    const out = r.ruler.elected && t - x.since > K.CRISIS.elected * YEAR;
    if (!out && u('dies') >= dies(age) / 12) return;
    if (!this.s.campaigns.townsOf(r.id).length) return;
    this.follows(r, x, out, this.rnd(`follows#${r.id}#${mo}`));
  }
  /** One ruler after another: and sometimes two. */
  private follows(r: RealmNode, x: Ruler, termed: boolean, u: () => number): void {
    const s = this.s, C = s.campaigns, seat = C.seat(r.id)!, elected = !!r.ruler?.elected, towns = C.townsOf(r.id), next = this.another(r, x, elected, u), year = Math.floor((this.now - x.born) / YEAR);
    this.d.by[r.id] = { ...this.d.by[r.id], laws: { tax: this.laws(r.id).tax, ...this.d.by[r.id]?.laws }, who: next };
    const some = towns.slice(0, 12).map((m) => this.governor(m)!.loyal), untrue = 1 - some.reduce((t, v) => t + v, 0) / some.length / 100;
    const risk = elected ? K.CRISIS.base : K.CRISIS.base + (r.rebels?.unrest ?? 0) * K.CRISIS.unrest + Math.max(0, untrue - 0.3) * K.CRISIS.untrue;
    const told = `${x.name} ${termed ? 'has gone out of office' : `is dead, at ${year}`}, and ${next.name} ${elected ? 'has been chosen' : 'follows'} in ${C.name(r.id)}.`;
    if (!termed && towns.length >= K.CRISIS.towns && u() < risk) {
      const two = this.another(r, x, elected, u), go = towns.filter((m) => m !== seat && u() < K.goesOver(this.governor(m)!.loyal)).sort((a, b) => kmBetween(b.lon, b.lat, seat.lon, seat.lat) - kmBetween(a.lon, a.lat, seat.lon, seat.lat)).slice(0, Math.floor(towns.length * 0.6));
      if (go.length && this.splits(r.id, go, `the True ${r.name.replace(/^the True /, '')}`, two)) return C.cries(seat, `${told} ${two.name} says otherwise, and so ${go.length > 1 ? 'do' : 'does'} ${few(go.map((m) => m.name))}. There are two of them, and there is a war.`, true);
    }
    // Some would do things in another way.
    const v = this.held(next), to = u() < K.CRISIS.law ? this.wants(v, this.laws(r.id), u) : null;
    if (to) this.enacts(r.id, ...to);
    C.cries(seat, `${told}${to ? ` ${K.LAWS[to[0]].opts[to[1]].is || `${K.LAWS[to[0]].name}: it is to be as it was before.`}` : ''}`);
  }
  private another(r: RealmNode, x: Ruler, elected: boolean, u: () => number): Ruler {
    const female = u() < 0.25, nm = personName(r.culture ?? 0, female, u), family = elected || !x.family ? nm.full.slice(nm.given.length).trim() : x.family, age = elected ? 38 + Math.floor(u() * 26) : 17 + Math.floor(u() * 28);
    return { name: this.styled(r, nm.given, female), given: nm.given, family, female, born: this.now - age * YEAR, since: this.now, how: elected ? 'was chosen' : 'followed the last' };
  }
  /** What one who holds to these would have otherwise, the most of all. */
  private wants(v: Values, l: K.Laws, u: () => number): [K.LawId, string] | null {
    const all = K.LAW_IDS.flatMap((id) => Object.keys(K.LAWS[id].opts).filter((o) => o !== l[id]).map((o) => ({ id, o, x: K.thinks(v, id, o) - K.thinks(v, id, l[id]) + u() * 0.3 }))).sort((a, b) => b.x - a.x)[0];
    return all.x > 0.25 ? [all.id, all.o] : null;
  }
  /** Some of a realm's towns hold to another: a realm of its own, at war with it. */
  private splits(realm: number, towns: MarketNode[], name: string, who: Ruler): boolean {
    const id = this.s.campaigns.breaks(realm, towns, name);
    if (id === null) return false;
    this.d.by[id] = { laws: { ...this.laws(realm) }, who };
    return true;
  }

  // ---- After the wanderer -------------------------------------------------------------------------------------------------------

  /** How likely it is to come to two sides, with this one to follow; and why. */
  risk(c: Child, named: boolean, died: boolean): { x: number; why: string[]; rival: boolean } {
    const s = this.s, k = s.crown.d;
    if (!k) return { x: 0, why: [], rival: false };
    const A = K.AFTER, years = (this.now - k.since) / YEAR, towns = s.campaigns.townsOf(k.realm), g = towns.map((m) => this.governor(m)).filter((q): q is Governor => !!q), untrue = g.length ? g.reduce((t, q) => t + K.goesOver(q.loyal), 0) / g.length : 0;
    // (Won by the sword once; a line that has held it since holds it by something else.)
    const sword = s.kin.d && k.line ? 0 : A.sword * Math.max(0, 1 - years / A.forgets), sore = s.children.list.filter((q) => q !== c && q.care.how !== 'given' && q.bond < 40 && s.children.age(q) >= 14);
    const parts: [number, string][] = [[sword, 'it was won by the sword, not long since'], [Math.min(0.45, sore.length * A.sore), sore.length ? `${listAnd(sore.map((q) => q.given))} ${sore.length > 1 ? 'mind' : 'minds'} it` : ''], [named ? 0 : A.unnamed, 'you have not said who it is to be'], [s.children.age(c) < 18 ? A.young : 0, `${c.given} is a child`], [untrue * A.untrue, 'not all who hold the towns are true'], [died ? A.died : 0, 'it was sudden']];
    return { x: Math.min(A.most, A.base + parts.reduce((t, [n]) => t + n, 0)), why: parts.filter(([n, w]) => n > 0.06 && w).sort((a, b) => b[0] - a[0]).map(([, w]) => w), rival: sore.length > 0 };
  }
  /** The crown passes (game/story/heirs.ts): who holds to the heir, and who does not. What is to be told of it. */
  passes(c: Child, named: boolean, died: boolean): string | null {
    const s = this.s, k = s.crown.d;
    if (!k) return null;
    const r = this.rnd(`passes#${c.id}#${Math.floor(this.now / DAY)}`), { x } = this.risk(c, named, died), towns = s.campaigns.townsOf(k.realm), seat = s.markets.at(k.seat ?? '') ?? s.campaigns.seat(k.realm), it = cap(s.campaigns.name(k.realm));
    const rival = s.children.list.filter((q) => q !== c && q.care.how !== 'given' && q.bond < 40 && s.children.age(q) >= 14).sort((a, b) => a.bond - b.bond)[0];
    for (const g of Object.values(this.d.gov)) if (g) {
      if (g.id === rival?.id) g.loyal = Math.min(g.loyal, 10);
      g.kin = g.kin === 'child' ? 'sibling' : g.kin === 'spouse' ? 'parent' : g.kin === 'friend' ? undefined : g.kin;
      g.loyal = Math.max(5, g.loyal - (g.kin ? 2 : 8));
    }
    // (The heir has it all to do, and somebody else has the town they held.)
    const own = this.holds(c.id);
    if (own) this.d.gov[own] = null;
    k.line = true;
    if (r() >= x) return `${it} went to ${c.given}. ${x >= 0.35 ? 'It had been a near thing.' : 'People took their hats off, and put them on again.'}`;
    const go = towns.filter((m) => m !== seat && (this.d.gov[m.id]?.id === rival?.id || r() < K.goesOver(this.governor(m)?.loyal ?? 30) + 0.15));
    if (!go.length) return `There were some who would have had it otherwise. They had nowhere to have it in. ${it} went to ${c.given}.`;
    const names = few(go.map((m) => m.name));
    if (!rival) {
      for (const m of go) {
        delete this.d.gov[m.id];
        s.campaigns.rises(m);
      }
      return `${it} went to ${c.given}, and ${names} did not. ${go.length > 1 ? 'They have' : 'It has'} gone back to where ${go.length > 1 ? 'they were' : 'it was'} before.`;
    }
    const me: Ruler = { name: `${rival.female ? 'Queen' : 'King'} ${rival.given}`, given: rival.given, family: rival.family, female: rival.female, born: rival.born, since: this.now, how: 'says so' };
    if (!this.splits(k.realm, go, `the True ${k.name}`, me)) return null;
    for (const m of go) delete this.d.gov[m.id];
    return `${it} went to ${c.given}; and ${rival.given} said that it had not. ${names} ${go.length > 1 ? 'hold' : 'holds'} to ${rival.given}. There are two of them, and there is a war.`;
  }
  /** A realm of the wanderer's, when they have died and nobody was to follow: the strongest of those who held its towns has it, of whom some will not have him. */
  private orphaned(realm: number): void {
    const s = this.s, r = s.realms.realm(realm), towns = s.campaigns.townsOf(realm);
    if (!r || r.gone || !towns.length) return;
    const g = towns.map((m) => ({ m, g: this.d.gov[m.id] ?? this.born(m) })).sort((a, b) => b.g.skill - a.g.skill), one = g[0].g, seat = g[0].m, go = g.slice(1).filter((x) => this.hash(`orphan#${x.m.id}`) % 100 < 55).map((x) => x.m);
    this.d.by[realm] = { ...this.d.by[realm], who: { name: one.name, given: one.given, family: '', female: one.female, born: one.born, since: this.now, how: 'was nearest' } };
    this.d.gov = {};
    for (const m of go) s.campaigns.rises(m);
    s.campaigns.cries(seat, `There was nobody to follow in ${s.campaigns.name(realm)}. ${one.name}, who held ${seat.name}, has sat down in the chair. ${go.length ? `${few(go.map((m) => m.name))} ${go.length > 1 ? 'have' : 'has'} gone back to where ${go.length > 1 ? 'they' : 'it'} came from.` : 'Nobody has said anything. They are all counting.'}`, true);
  }

  // ---- What is said of it ----------------------------------------------------------------------------------------------------------

  /** Of a town, on coming to it (screens/city.ts), and asked of somebody (game/town/topics.ts). */
  account(id: string): string[] {
    const m = this.s.markets.at(id);
    if (!m || m.realm < 0 || m.tier === 'village') return [];
    const x = this.ruler(m.realm), g = this.governor(m), l = this.laws(m.realm), mine = this.mine(m.realm), out: string[] = [];
    if (mine) out.push(g ? `It is yours. ${g.name} holds it for you.` : m.id === this.s.crown.d!.seat ? 'It is yours, and you hold it yourself.' : 'It is yours, and nobody holds it for you.');
    else if (x && m === this.s.campaigns.seat(m.realm)) out.push(`${x.name} rules from here.`);
    else if (g) out.push(`${g.name} holds it${x ? ` for ${x.name}` : ''}${K.skims(g.v) > 0.16 ? ', and has a new house' : g.v.honesty > 40 ? ', and is thought honest' : ''}.`);
    const is = K.LAW_IDS.map((k) => K.LAWS[k].opts[l[k]].is).filter(Boolean);
    return is.length ? [...out, is.join(' ')] : out;
  }
  /** Who rules now, where it is not the atlas's any more. */
  changed(realm: number): string | null {
    const x = this.d.by[realm]?.who;
    return x && !this.mine(realm) ? `${x.name} has it now, and has had it ${Math.floor((this.now - x.since) / YEAR) >= 1 ? `for ${Math.floor((this.now - x.since) / YEAR)} years` : 'for less than a year'}. ${cap(x.female ? 'she' : 'he')} ${x.how}.` : this.mine(realm) ? 'You do. Is this a test?' : null;
  }

  trial(what: string): string {
    const s = this.s, m = s.markets.nearestTown(...s.travel.party()), r = m && s.realms.realm(m.realm);
    if (!m || !r || !s.campaigns.ready()) return 'No realm has this country, or it is still being reckoned.';
    if (what === 'who') return [`${cap(s.campaigns.name(r.id))}.`, this.ruler(r.id)?.name ?? 'A council.', ...this.account(m.id)].join(' ');
    if (this.mine(r.id)) return 'It is yours. (Retire, or die, to see what comes of it.)';
    const x = this.ruler(r.id);
    if (!x) return 'It has no ruler, but a council.';
    if (what === 'dies') this.follows(r, x, false, s.game.dice.random.bind(s.game.dice));
    if (what === 'two') {
      const go = s.campaigns.townsOf(r.id).filter((q, i) => i % 2 && q !== s.campaigns.seat(r.id)), u = this.rnd(`trial#${this.now}`);
      if (!go.length || !this.splits(r.id, go, `the True ${r.name}`, this.another(r, x, false, u))) return 'It has not towns enough for two.';
      return `There are two of them now. ${few(go.map((q) => q.name))} ${go.length > 1 ? 'hold' : 'holds'} to the other.`;
    }
    return `${this.ruler(r.id)!.name} has it now.`;
  }

  export(): RuleData | undefined {
    return Object.keys(this.d.by).length || Object.keys(this.d.gov).length || this.d.open !== undefined ? (JSON.parse(JSON.stringify(this.d)) as RuleData) : undefined;
  }
  import(d: RuleData | undefined): void {
    this.d = d ? { ...NONE(), ...(JSON.parse(JSON.stringify(d)) as RuleData) } : NONE();
    this.made.clear();
  }
}
const few = (l: string[]): string => (l.length > 4 ? `${l.slice(0, 3).join(', ')} and ${l.length - 3} more` : listAnd(l));
