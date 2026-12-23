/**
 * The wanderer's devotion (docs/design/religion.md, R1 and R2): piety in their faith, the deity they
 * favour, prayer, and calling on the deity for help. The rules are rules/devotion.ts, the person's
 * part actors/components/devotion.ts, the faith's gods and holy places worker/faith-view.ts.
 *
 * - **Piety** (0 to 100), begun at 15 and a third of Theology in the faith; a day's prayer adds to
 *   it (anywhere a quarter of an hour, at a temple of the faith more, at one of its holy places more
 *   again, once a week each); two days without prayer, it wears a point a day.
 * - **The favoured deity:** the faith's first god (its one god) until the wanderer chooses another
 *   of its gods or saints: the first choice anywhere, a change at a temple or holy place.
 * - **Calling:** the calls of the favoured deity's spheres (a creator's all of them, less surely),
 *   of the faith's other gods and saints less surely, and two of any deity (help in need; to be freed
 *   of a curse). The chance by piety, Theology, the place and how lately the gods were asked;
 *   answered, the cost is spent and the help comes, felt rather than seen; unanswered, a little is
 *   lost; asked a fourth time in three days, the deity is angered.
 *
 * Proposed numbers, to tune in play.
 */
import { Devotion, Identity, Magic, Mood, Skills, moneyText } from '../../actors/components/index';
import { Health } from '../../actors/health';
import { check } from '../../actors/checks';
import type { Resident } from '../../world/population';
import { Illness } from '../../actors/illness';
import { Needs } from '../../actors/needs';
import { APOSTASY_STANDING, CONVERT_PIETY, CONVERT_THEOLOGY, FEIGN_PIETY, INSTRUCT_THEOLOGY, PREACH_DC, PREACH_PIETY, WITNESS_TENETS, ZEALOUS, faithRegard, ANGER_AT, ANGER_COST, CALL, CALLS, CAST_PIETY, DAILY_DEEDS, TENET_DEEDS, HOLY_DAY_PIETY, HOLY_DAY_STANDING, LEARNABLE, MIRACLE_DAYS, TEACH_FEE, TEACH_HOURS, TEACH_PIETY, VOW_DAYS, VOW_LAPSE, VOW_PIETY, VOW_STANDING, holyDays, MISS_COST, OFFER_DAY, OFFERINGS, PRAY_MIN, PRAY_PIETY, RECENT_H, SPHERE_WORD, boonOf, callOdds, deedPiety, offeringFor, spheresOf, type CallDef, type Deed, type Sphere } from '../../rules/devotion';
import { stanceFor } from '../../rules/teaching';
import { TENETS } from '@worldforge/core/lore/faiths';
import { OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Alchemy, DRUNK } from '../../actors/components/alchemy';
import { Inventory } from '../../actors/items/inventory';
import { defOf } from '../../actors/items/item';
import type { FaithView } from '../../worker/faith-view';
import { chebXY, kmBetween } from '../../util';
import type { PlaySession } from '../session';

/** A holy place counts within this distance (km); prayer there counts again after so many days. */
const HOLY_KM = 3, HOLY_DAYS = 7;
const DAY = 86400;

export interface DeityInfo {
  name: string;
  domain: string;
  spheres: Sphere[];
  all: boolean;
}

export interface CallOption {
  call: CallDef;
  deity: string;
  chance: number;
  why: string[];
  /** Why it cannot be asked now, or null. */
  whyNot: string | null;
}

export class Devotions {
  /** A temple of the faith whose scene is open (screens/place-scene.ts), counted as being in it. */
  atTemple: string | null = null;
  private views = new Map<string, FaithView | null>();
  private asked = new Set<string>();

  constructor(private readonly s: PlaySession) {}

  install(): void {
    // The weather held off by an answered prayer (game/weather/weather.ts).
    this.s.weather.calmAt = (t) => !!this.comp(false)?.has('sky', t);
  }

  private get g() {
    return this.s.game;
  }

  /** The wanderer's devotion, made when first needed (piety begun from Theology). */
  comp(make = true): Devotion | undefined {
    const a = this.s.player;
    if (!a) return undefined;
    let d = a.get(Devotion);
    if (!d && make) d = a.add(new Devotion(Devotion.empty()));
    if (d) {
      d.setNow(this.g.time);
      const f = this.faithName();
      if (make && f && d.d.piety[f] === undefined) d.d.piety[f] = Math.round(15 + this.theology() / 3);
    }
    return d;
  }

  faithName(): string | null {
    return this.s.player?.get(Identity)?.d.faith ?? null;
  }

  theology(): number {
    const f = this.faithName();
    return f ? (this.s.player?.get(Skills)?.d.knowledge[`theology:${f}`]?.level ?? 0) : 0;
  }

  /** The faith's gods, holy places and tenets, once the worker has answered (null until then, or if none). */
  view(): FaithView | null {
    const f = this.faithName();
    if (!f) return null;
    if (!this.views.has(f) && !this.asked.has(f)) {
      this.asked.add(f);
      void this.load(f);
    }
    return this.views.get(f) ?? null;
  }

  async load(f = this.faithName()): Promise<FaithView | null> {
    if (!f) return null;
    if (this.views.has(f)) return this.views.get(f) ?? null;
    const v = this.s.world.faith ? await this.s.world.faith(f).catch(() => null) : null;
    this.views.set(f, v);
    return v;
  }

  /** For the tests: a faith as the worker would give it. */
  setView(v: FaithView): void {
    this.views.set(v.name, v);
  }

  deities(): DeityInfo[] {
    return (this.view()?.deities ?? []).map((d) => ({ ...d, ...spheresOf(d.domain) }));
  }

  /** The favoured deity: the one chosen, else the faith's first. */
  favoured(): DeityInfo | null {
    const ds = this.deities(), f = this.faithName();
    const chosen = f ? this.comp(false)?.deityOf(f) : undefined;
    return ds.find((d) => d.name === chosen) ?? ds[0] ?? null;
  }

  /** Whether a patron has been chosen (the faith's first stands until one is). */
  chose(): boolean {
    const f = this.faithName();
    return !!(f && this.comp(false)?.deityOf(f));
  }

  piety(): number {
    const f = this.faithName();
    return f ? (this.comp()?.pietyIn(f) ?? 0) : 0;
  }

  /** Where the wanderer is, for prayer: a temple of their faith, one of its holy places, or neither. */
  place(): { at: 'none' | 'temple' | 'holy'; name?: string } {
    if (this.atTemple) return { at: 'temple', name: this.atTemple };
    const v = this.view();
    if (v) {
      const [lon, lat] = this.s.travel.party();
      const h = v.holySites.find((x) => kmBetween(lon, lat, x.lon, x.lat) <= HOLY_KM);
      if (h) return { at: 'holy', name: h.name };
    }
    const here = this.g.hud.here;
    if (this.s.state.mode === 'local' && here && /temple|shrine/.test(here.kind) && this.s.factions.townFaith() === this.faithName()) return { at: 'temple', name: here.name };
    // A wayside shrine or an altar beside the wanderer, of their own faith (R3): as a temple.
    const sh = this.shrineBeside();
    if (sh && sh.faith === this.faithName()) return { at: 'temple', name: sh.name };
    return { at: 'none' };
  }

  /** Whether the patron may be chosen (or changed) here: the first choice anywhere, a change at a temple or holy place. */
  whyNoChoice(): string | null {
    if (this.deities().length < 2) return 'Your faith has but the one to pray to.';
    if (!this.chose()) return null;
    return this.place().at === 'none' ? 'A patron is changed only at a temple of the faith, or one of its holy places.' : null;
  }

  choose(name: string): string {
    const f = this.faithName(), d = this.comp();
    const why = this.whyNoChoice();
    if (why) return why;
    const g = this.deities().find((x) => x.name === name);
    if (!f || !d || !g) return '';
    d.d.deity[f] = g.name;
    this.s.player?.changed();
    return `You give yourself to ${g.name}, ${g.domain}.`;
  }

  /** Prays a while: piety by the place, once a day (a holy place once a week each). */
  pray(): string {
    const f = this.faithName(), d = this.comp(), a = this.s.player;
    if (!f || !d || !a) return 'You have no faith to pray in.';
    const pl = this.place();
    this.s.advance((pl.at === 'none' ? PRAY_MIN.anywhere : PRAY_MIN.temple) * 60);
    const now = this.g.time, day = Math.floor(now / DAY);
    d.d.prayedAt = now;
    let gain = 0;
    // The first prayer ever at a holy place is a pilgrimage made (R3: the faiths that hold one a duty).
    if (pl.at === 'holy' && pl.name && !(d.d.pilgrim ?? []).includes(pl.name)) {
      (d.d.pilgrim ??= []).push(pl.name);
      this.deed('pilgrimage');
    }
    if (pl.at === 'holy' && pl.name && (d.d.holy?.[pl.name] ?? 0) <= now) {
      gain = PRAY_PIETY.holy;
      (d.d.holy ??= {})[pl.name] = now + HOLY_DAYS * DAY;
    } else if (d.d.prayedDay !== day) gain = pl.at === 'none' ? PRAY_PIETY.anywhere : PRAY_PIETY.temple;
    if (gain) d.d.prayedDay = day;
    const got = gain ? d.addPiety(f, gain) : 0;
    const kept = this.keep(pl);
    this.s.company.mind.saw('prayer');
    this.reveal('at prayer', pl.at === 'temple' && !!this.atTemple);
    a.get(Mood)?.add({ id: 'prayed', text: 'Prayed', value: pl.at === 'none' ? 1 : 2, until: now + DAY });
    a.changed();
    const god = this.favoured()?.name;
    const where = pl.at === 'holy' ? `at ${pl.name}, where so many have prayed before you,` : pl.at === 'temple' ? 'in the quiet of the temple' : 'a while';
    return `You pray ${where}${god ? ` to ${god}` : ''}.${kept}${got > 0 || kept ? ` (Piety ${Math.round(d.pietyIn(f))}.)` : ' You have prayed today already: it is a comfort, but no more.'}`;
  }

  /** The calls that can be made, with their odds. */
  calls(): CallOption[] {
    const fav = this.favoured(), d = this.comp(), f = this.faithName();
    if (!fav || !d || !f) return [];
    const piety = d.pietyIn(f), recent = d.recent(RECENT_H), place = this.place().at, th = this.theology();
    const out: CallOption[] = [];
    const add = (c: CallDef, deity: string, fit: 'own' | 'all' | 'other' | 'learnt') => {
      const o = callOdds({ piety, theology: th, place, fit, recent });
      const cost = fit === 'other' ? c.cost * 2 : c.cost;
      const whyNot = piety < (c.needs ?? 0) ? `Only the devout may ask this (piety ${c.needs}).` : piety < cost / 2 ? `Your piety is too thin to ask this (it needs ${Math.ceil(cost / 2)}).` : c.id === 'lift' && !this.curses().length ? 'No curse lies on you.' : null;
      out.push({ call: c, deity, chance: o.chance, why: o.why, whyNot });
    };
    const mine = new Set<string>(fav.spheres);
    for (const c of CALLS) if (c.sphere !== 'any' && c.sphere !== 'learnt' && mine.has(c.sphere)) add(c, fav.name, fav.all ? 'all' : 'own');
    for (const c of CALLS) if (c.sphere === 'any' && c.id !== 'miracle') add(c, fav.name, 'own');
    // Prayers learnt (R4): asked of the patron, a little less surely when not of their own spheres.
    for (const id of d.d.prayers ?? []) {
      const c = CALL.get(id);
      if (!c || out.some((o) => o.call.id === id)) continue;
      add(c, fav.name, c.sphere === 'learnt' ? 'own' : 'learnt');
    }
    // A great miracle (R4): at a holy place, or with a relic; once a year.
    if (place === 'holy' || this.relic()) {
      add(CALL.get('miracle')!, fav.name, 'own');
      const m = out[out.length - 1];
      if (!m.whyNot && (d.d.miracleAt ?? -Infinity) > this.g.time - MIRACLE_DAYS * DAY) m.whyNot = 'The gods have worked one wonder for you this year: they will not be asked for another.';
    }
    // The faith's other gods and saints, for what the patron does not answer.
    for (const g of this.deities()) {
      if (g.name === fav.name || g.all) continue;
      for (const c of CALLS) if (c.sphere !== 'any' && c.sphere !== 'learnt' && g.spheres.includes(c.sphere) && !mine.has(c.sphere) && !out.some((o) => o.call.id === c.id)) add(c, g.name, 'other');
    }
    return out;
  }

  private curses() {
    return this.s.player?.get(Magic)?.d.curses ?? [];
  }

  /** Calls on a deity; returns what came of it. */
  call(id: string, deity?: string): string {
    const f = this.faithName(), d = this.comp(), a = this.s.player, g = this.g;
    const opt = this.calls().find((o) => o.call.id === id && (!deity || o.deity === deity));
    if (!f || !d || !a || !opt || !CALL.has(id)) return '';
    if (opt.whyNot) return opt.whyNot;
    this.s.advance(10 * 60);
    this.reveal('calling on your gods', !!this.atTemple);
    const now = g.time;
    const recent = d.recent(RECENT_H);
    d.d.calls.push(now);
    // Asked too often: the deity is angered.
    if (recent >= ANGER_AT) {
      d.addPiety(f, -ANGER_COST);
      a.changed();
      return `You call on ${opt.deity} again, and the silence that answers is like a door shut in your face. You have asked too much, too often. (Piety ${Math.round(d.pietyIn(f))}.)`;
    }
    const fav = this.favoured();
    const other = !!fav && opt.deity !== fav.name;
    const cost = other ? opt.call.cost * 2 : opt.call.cost;
    if (g.dice.random() * 100 >= opt.chance) {
      d.addPiety(f, -MISS_COST);
      a.changed();
      return `You pray to ${opt.deity} with all your heart. Nothing comes of it that you can see. (Piety ${Math.round(d.pietyIn(f))}.)`;
    }
    d.addPiety(f, -cost);
    const text = this.answer(id, now);
    a.changed();
    return `You pray to ${opt.deity}. ${text} (Piety ${Math.round(d.pietyIn(f))}.)`;
  }

  /** What an answered call does, felt rather than seen. */
  private answer(id: string, now: number): string {
    const a = this.s.player!, d = this.comp()!;
    const b = boonOf(id, now);
    if (b) {
      d.d.boons = d.d.boons.filter((x) => x.id !== b.id);
      d.d.boons.push(b);
    }
    switch (id) {
      case 'heal': {
        const h = a.get(Health);
        if (h) h.d.graceUntil = now + DAY;
        a.get(Illness)?.treat(now + DAY);
        return 'A warmth settles in you, and the ache of your hurts dulls. Perhaps it is only rest.';
      }
      case 'courage': return 'Your heart steadies, and your grip with it.';
      case 'winds': return 'The air seems to freshen and come round behind you.';
      case 'hunt': return 'The wild seems to open to you: the wind in your face, the ground soft for tracks.';
      case 'fields': return 'The earth seems kinder under your hands.';
      case 'road': return 'The road ahead seems quieter, the shadows by it only shadows.';
      case 'hearth': {
        const n = a.get(Needs);
        if (n) {
          n.d.fatigue = Math.max(0, n.d.fatigue - 30);
          if (n.d.heat < 0) n.d.heat = Math.min(0, n.d.heat + 40);
        }
        a.get(Mood)?.add({ id: 'blessed', text: 'At peace', value: 4, until: now + DAY });
        return 'A warmth like a hearth-fire spreads through you, and the weariness goes out of your bones.';
      }
      case 'wisdom': return 'Your thoughts come clear and quiet, like water settling.';
      case 'fate': return 'You feel, for no reason you could name, that things will go your way.';
      case 'dead': return 'The fear of death loosens its hold on you.';
      case 'craft': return 'Your hands feel sure, as though guided.';
      case 'sky': return 'The clouds seem to thin, and the wind to drop.';
      case 'help': return 'You rise from your prayer a little lighter.';
      case 'vigil': {
        const n = a.get(Needs);
        if (n) n.d.fatigue = Math.max(0, n.d.fatigue - 40);
        return 'The night\'s weariness lifts from you, as if you had slept.';
      }
      case 'truth': return 'Your words come easily, and you feel they will be believed.';
      case 'miracle': {
        const h = a.get(Health);
        if (h) {
          h.d.wounds = [];
          h.drawPoison(9999);
        }
        const il = a.get(Illness);
        if (il) il.d.cases = [];
        for (const c of [...this.curses()]) this.s.cursing.liftPlayer(c, null);
        const n = a.get(Needs);
        if (n) n.d.fatigue = 0;
        d.d.miracleAt = now;
        const f = this.faithName()!;
        this.s.factions.book.deed({ id: `faith:${f}`, kind: 'faith', name: f }, 'was healed by a miracle', 15, now);
        this.s.reputation.deed('hero', 5);
        return 'Light seems to gather about you, though the sky has not changed. Your hurts close, the sickness and the poison go out of you, and whatever was laid on you falls away. Those who see it fall to their knees.';
      }
      case 'lift': {
        const c = this.curses()[0];
        if (c) this.s.cursing.liftPlayer(c, null);
        return 'Something that has clung to you lets go: you feel it leave you, like a fever breaking.';
      }
      default: return '';
    }
  }

  // ---- R3: the tenets, offerings and shrines ----------------------------------------------------

  private landFaith = new Map<string, string | null>();

  /**
   * A wayside shrine or an altar beside the wanderer on the land (not indoors in a temple, which is
   * the temple's): its faith, that of the land about it (asked of the worker once for each place;
   * in a town, the town's).
   */
  shrineBeside(): { name: string; faith: string | null; x: number; y: number } | null {
    const g = this.g;
    if (this.s.state.mode !== 'local' || g.z !== null) return null;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = g.px + dx, y = g.py + dy, o = OBJECT_TILES[g.map.objectAt(x, y, null)]?.name;
      if (o !== 'wayside_shrine' && o !== 'altar') continue;
      const name = o === 'altar' ? 'the altar' : 'the wayside shrine';
      if (g.hud.town || g.hud.settlement) return { name, faith: this.s.factions.townFaith(), x, y };
      const [lon, lat] = this.s.travel.party(), key = `${Math.round(lon * 20)},${Math.round(lat * 20)}`;
      if (!this.landFaith.has(key)) {
        this.landFaith.set(key, null);
        if (this.s.world.faithOfLand) void this.s.world.faithOfLand(lon, lat).then((f) => this.landFaith.set(key, f)).catch(() => undefined);
      }
      return { name, faith: this.landFaith.get(key) ?? null, x, y };
    }
    return null;
  }

  /** For the tests: the faith of the land about the wanderer. */
  setLandFaith(f: string): void {
    const [lon, lat] = this.s.travel.party();
    this.landFaith.set(`${Math.round(lon * 20)},${Math.round(lat * 20)}`, f);
  }

  private tenetNames(by: string[]): string {
    return by.map((t) => TENETS[t]?.name ?? t).join(' and ');
  }

  /**
   * A deed the faith's tenets judge (rules/devotion.ts `TENET_DEEDS`; murder is a sin in every
   * faith): piety up or down, some once a day only; the wanderer told, the first time a day.
   */
  deed(dd: Deed): number {
    // The company see it too, whatever the wanderer's faith makes of it (game/party-mind.ts).
    const seen = ({ alms: 'alms', fellTree: 'felling', read: 'learning', fineWork: 'finework', masterwork: 'finework', drunk: 'drunk', tipsy: 'drunk', pilgrimage: 'prayer' } as const)[dd as 'alms'];
    if (seen) this.s.company.mind.saw(seen);
    const f = this.faithName(), d = this.comp(), v = this.view();
    if (!f || !d) return 0;
    const { value, by } = deedPiety(v?.tenets ?? [], dd);
    if (!value) return 0;
    const day = Math.floor(this.g.time / DAY), days = (d.d.deedDay ??= {});
    if (DAILY_DEEDS.has(dd) && days[dd] === day) return 0;
    const told = days[dd] === day;
    days[dd] = day;
    d.addPiety(f, value);
    this.s.player?.changed();
    if (!told) {
      const why = by.length ? ` (${this.tenetNames(by)})` : '';
      this.s.say(value < 0 ? `That sits ill with your faith${why}.` : `Your faith would think well of that${why}.`);
    }
    return value;
  }

  /** A spell cast: piety lost where the faith fears or forbids its school (rules/teaching.ts `stanceFor`; a witchcraft faith does not mind). */
  cast(school: string): number {
    const f = this.faithName(), d = this.comp(), v = this.view();
    if (!f || !d || !v) return 0;
    const stance = stanceFor({ id: v.id, family: v.family, tenets: v.tenets, zeal: v.zeal }, school);
    const value = CAST_PIETY[stance] ?? 0;
    if (!value) return 0;
    d.addPiety(f, value);
    const day = Math.floor(this.g.time / DAY), days = (d.d.deedDay ??= {});
    if (days.cast !== day) this.s.say(`Your faith ${stance === 'forbidden' ? 'forbids' : 'fears'} such workings: it sits ill with you.`);
    days.cast = day;
    this.s.player?.changed();
    return value;
  }

  /** Once an hour: drink and dirt, as the tenets judge them. */
  tick(): void {
    this.lapse();
    const a = this.s.player;
    if (!a || !this.faithName() || !this.view()?.tenets.length) return;
    const drunk = a.get(Alchemy)?.drunk() ?? 0;
    if (drunk >= DRUNK.drunk) this.deed('drunk');
    else if (drunk >= DRUNK.tipsy) this.deed('tipsy');
    if (a.get(Needs)?.words().clean === 'Filthy') this.deed('filthy');
  }

  /** Where an offering can be made: a temple, wayside shrine or altar of the faith, or one of its holy places. */
  whyNoOffering(): string | null {
    if (!this.faithName()) return 'You keep no faith.';
    return this.place().at === 'none' ? 'Offerings are made at a temple, shrine or altar of your faith, or one of its holy places.' : null;
  }

  /** The offerings the faith takes, with what each makes and why one cannot be made. */
  offerings(): { id: string; label: string; piety: number; why: string | null }[] {
    const v = this.view(), inv = this.s.player?.get(Inventory);
    if (!v || !inv) return [];
    const where = this.whyNoOffering();
    return OFFERINGS.map((o) => {
      const fo = offeringFor(v, o);
      const have = o.copper ? inv.money() >= o.copper : !!this.offerItem(o.item!);
      return { id: o.id, label: o.label, piety: fo.piety, why: where ?? fo.why ?? (have ? null : o.copper ? `You have ${moneyText(inv.money())}.` : 'You have none to give.') };
    });
  }

  private offerItem(it: { defs?: string[]; kind?: string; n: number }) {
    const inv = this.s.player?.get(Inventory);
    return inv?.d.items.find((i) => (it.defs ? it.defs.includes(i.def) : defOf(i)?.kind === it.kind) && !i.loc?.at?.startsWith('worn') && (i.qty ?? 1) >= it.n);
  }

  /** Makes an offering: piety by the custom, at most so much in a day. */
  offer(id: string): string {
    const f = this.faithName(), d = this.comp(), a = this.s.player, inv = a?.get(Inventory), o = OFFERINGS.find((x) => x.id === id);
    const opt = this.offerings().find((x) => x.id === id);
    if (!f || !d || !a || !inv || !o || !opt) return '';
    if (opt.why) return opt.why;
    this.s.advance(5 * 60);
    if (o.copper) inv.pay(o.copper);
    else {
      const it = this.offerItem(o.item!)!;
      if (it.qty > o.item!.n) it.qty -= o.item!.n;
      else inv.drop(it.uid);
    }
    this.reveal('making an offering', !!this.atTemple);
    const day = Math.floor(this.g.time / DAY);
    if (d.d.offered?.day !== day) d.d.offered = { day, piety: 0 };
    const gain = Math.max(0, Math.min(opt.piety, OFFER_DAY - d.d.offered.piety));
    d.d.offered.piety += gain;
    if (gain) d.addPiety(f, gain);
    a.changed();
    const where = this.place().name ?? 'the altar';
    return `You make your offering at ${where}${o.id === 'blood' ? ', the blood poured out on the stone' : o.id === 'incense' ? ', the sweet smoke going up' : o.id === 'candle' ? ', the little flame steady' : ''}.${gain ? ` (Piety ${Math.round(d.pietyIn(f))}.)` : ' You have given enough today: the gods do not want more of you.'}`;
  }

  /**
   * Whether the clergy about will not bless, heal or pray for the wanderer (decided 17 December 2026):
   * a known mage (Mage known 15 or more here) where the people fear magic (most of its schools feared
   * or forbidden: the site's `magic`).
   */
  clergyRefuse(): string | null {
    const site = this.s.settlementSite();
    const st = Object.values(site?.magic ?? {});
    const fear = st.filter((x) => x === 'feared' || x === 'forbidden').length;
    if (!st.length || fear * 2 < st.length || this.s.reputation.known('mage') < 15) return null;
    return 'The priests know you for a worker of magic, and will not bless, heal or pray for you.';
  }

  // ---- R4: prayers taught, holy days, pilgrimage, miracles ------------------------------------------

  /** A relic carried (a miracle may be asked with one). */
  relic(): boolean {
    return !!this.s.player?.get(Inventory)?.d.items.some((i) => i.def === 'relic');
  }

  /** Whether a priest of the faith is at hand: in a temple of the faith (not at a wayside shrine). */
  priestHere(): boolean {
    if (this.atTemple) return true;
    const here = this.g.hud.here;
    return this.s.state.mode === 'local' && !!here && /temple|shrine/.test(here.kind) && this.s.factions.townFaith() === this.faithName();
  }

  /** The prayers the clergy here would teach, with why one cannot be learnt now. */
  teachable(): { id: string; label: string; why: string | null }[] {
    const d = this.comp(), f = this.faithName();
    if (!d || !f || !this.priestHere()) return [];
    const known = new Set(d.d.prayers ?? []), fav = this.favoured();
    const refuse = this.clergyRefuse(), money = this.s.player?.get(Inventory)?.money() ?? 0, day = Math.floor(this.g.time / DAY);
    const why = refuse ?? (d.pietyIn(f) < TEACH_PIETY ? `The priest teaches only the devout (piety ${TEACH_PIETY}).` : d.d.taughtDay === day ? 'The priest has taught you one prayer today: come back tomorrow.' : money < TEACH_FEE ? `The priest asks a gift of ${moneyText(TEACH_FEE)} for the temple.` : null);
    return LEARNABLE.filter((id) => !known.has(id)).map((id) => CALL.get(id)!).filter((c) => c.sphere === 'learnt' || !fav?.spheres.includes(c.sphere as Sphere)).map((c) => ({ id: c.id, label: c.label, why }));
  }

  /** A prayer taught by the clergy: an hour, a gift to the temple. */
  teach(id: string): string {
    const d = this.comp(), f = this.faithName(), a = this.s.player, inv = a?.get(Inventory);
    const t = this.teachable().find((x) => x.id === id);
    if (!d || !f || !a || !inv || !t) return '';
    if (t.why) return t.why;
    inv.pay(TEACH_FEE);
    this.s.advance(TEACH_HOURS * 3600);
    (d.d.prayers ??= []).push(id);
    d.d.taughtDay = Math.floor(this.g.time / DAY);
    a.get(Skills)?.know('theology', f, 1);
    a.changed();
    return `The priest takes your gift for the temple and sits with you an hour, until you have ${t.label.replace(/^Pray /, 'the prayer ').replace(/^The /, 'the ')} by heart.`;
  }

  /** A holy book of the faith read and prayed over (an hour, once each book): a prayer learnt from it, and a little Theology. */
  readHolyBook(uid: string): string {
    const a = this.s.player, inv = a?.get(Inventory), d = this.comp(), f = this.faithName();
    const it = inv?.d.items.find((i) => i.uid === uid);
    if (!a || !it || !d || !f) return '';
    if (!a.get(Skills)?.literate()) return 'You cannot read.';
    if (it.lore) return 'You have read it through and prayed over it before: it is a comfort, but holds nothing new.';
    this.s.advance(3600);
    it.lore = true;
    a.get(Skills)?.know('theology', f, 2);
    const known = new Set(d.d.prayers ?? []);
    const left = LEARNABLE.filter((id) => !known.has(id));
    if (!left.length) {
      a.changed();
      return 'You read in the holy book a while, and pray over it. You know every prayer it holds.';
    }
    let h = 0;
    for (const ch of it.uid) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const id = left[h % left.length];
    (d.d.prayers ??= []).push(id);
    a.changed();
    return `You read in the holy book a while, and pray over it. Among its pages is ${CALL.get(id)!.label.replace(/^Pray /, 'the prayer ').replace(/^The /, 'the ')}, and you learn it by heart.`;
  }

  /** Today's holy day of the faith, if it is one; and the next. */
  holyDay(): { today: string | null; next: { name: string; days: number } | null } {
    const v = this.view();
    if (!v) return { today: null, next: null };
    const days = holyDays(v), doy = Math.floor(this.s.weather.sky(this.g.time).doy);
    const today = days.find((h) => h.doy === doy)?.name ?? null;
    const after = days.map((h) => ({ name: h.name, days: (h.doy - doy + 365) % 365 })).filter((h) => h.days > 0).sort((a, b) => a.days - b.days)[0] ?? null;
    return { today, next: after };
  }

  /** The holy places the clergy might send the wanderer to (not yet reached), nearest first. */
  vowable(): { name: string; km: number; why: string | null }[] {
    const v = this.view(), d = this.comp();
    if (!v || !d || !this.priestHere()) return [];
    const [lon, lat] = this.s.travel.party(), went = new Set(d.d.pilgrim ?? []);
    return v.holySites.filter((h) => !went.has(h.name)).map((h) => ({ name: h.name, km: Math.round(kmBetween(lon, lat, h.lon, h.lat)), why: d.d.vow ? `You are vowed to ${d.d.vow.site} already.` : null })).sort((a, b) => a.km - b.km).slice(0, 3);
  }

  /** A pilgrimage vowed before the priest. */
  vow(site: string): string {
    const v = this.view(), d = this.comp();
    const h = v?.holySites.find((x) => x.name === site), opt = this.vowable().find((x) => x.name === site);
    if (!h || !d || !opt) return '';
    if (opt.why) return opt.why;
    d.d.vow = { site: h.name, lon: h.lon, lat: h.lat, at: this.g.time };
    this.s.player?.changed();
    return `Before the priest you vow to go on pilgrimage to ${h.name}, ${opt.km} km away, and pray there within ${VOW_DAYS} days.`;
  }

  /** On prayer: a holy day kept, and a vow fulfilled (R4). */
  private keep(pl: { at: 'none' | 'temple' | 'holy'; name?: string }): string {
    const d = this.comp()!, f = this.faithName()!, now = this.g.time, day = Math.floor(now / DAY), out: string[] = [];
    const hd = this.holyDay().today;
    if (hd && pl.at !== 'none' && d.d.feastDay !== day) {
      d.d.feastDay = day;
      d.addPiety(f, HOLY_DAY_PIETY);
      this.s.factions.book.deed({ id: `faith:${f}`, kind: 'faith', name: f }, `kept ${hd}`, HOLY_DAY_STANDING, now);
      this.s.player?.get(Mood)?.add({ id: 'feast', text: 'Kept a holy day', value: 3, until: now + DAY });
      out.push(` It is ${hd}, and you keep it as the faithful do.`);
    }
    if (pl.at === 'holy' && d.d.vow && d.d.vow.site === pl.name) {
      d.d.vow = undefined;
      d.addPiety(f, VOW_PIETY);
      this.s.factions.book.deed({ id: `faith:${f}`, kind: 'faith', name: f }, 'made a pilgrimage vowed', VOW_STANDING, now);
      this.s.player?.get(Mood)?.add({ id: 'pilgrim', text: 'A pilgrimage made', value: 6, until: now + 3 * DAY });
      out.push(' Your vow is kept: you have made your pilgrimage.');
    }
    return out.join('');
  }

  /** A vow left too long lapses (once an hour, with the tenets' look). */
  private lapse(): void {
    const d = this.comp(false), f = this.faithName();
    if (!d?.d.vow || !f || this.g.time < d.d.vow.at + VOW_DAYS * DAY) return;
    this.s.say(`Your vow of pilgrimage to ${d.d.vow.site} has lapsed, unkept.`);
    d.d.vow = undefined;
    d.addPiety(f, -VOW_LAPSE);
  }

  // ---- R5: other faiths, and conversion -------------------------------------------------------------

  /** Another faith's view, asked of the worker once (null until it answers). */
  viewOf(name: string): FaithView | null {
    if (!this.views.has(name) && !this.asked.has(name)) {
      this.asked.add(name);
      void this.load(name);
    }
    return this.views.get(name) ?? null;
  }

  /** The settlement the wanderer is in, if any. */
  private settlement(): { id: string; name: string } | null {
    return this.s.justice.settlement();
  }

  /** Whether the wanderer's faith is known where they are. */
  knownHere(): boolean {
    const f = this.faithName(), st = this.settlement();
    return !!f && !!st && this.comp(false)?.d.known?.[st.id] === f;
  }

  /**
   * The wanderer's faith made known where they are, by what they did (at prayer, making an
   * offering, preaching, speaking of it), if anyone saw it (or `seen`: a priest at a temple, a
   * crowd preached to). Out of a settlement, no one keeps the knowledge.
   */
  reveal(how: string, seen = false): boolean {
    const f = this.faithName(), st = this.settlement(), d = this.comp();
    if (!f || !st || !d || this.knownHere()) return false;
    const g = this.g;
    if (!seen && (this.s.state.mode !== 'local' || !this.s.justice.seers(g.px, g.py, g.z).length)) return false;
    (d.d.known ??= {})[st.id] = f;
    const v = this.view();
    this.s.say(`Those about you see you ${how}: in ${st.name} you are known now for one of ${v?.adherents ?? f}.`);
    this.s.player?.changed();
    return true;
  }

  /** What one of the people about thinks of the wanderer's faith, where it is known (reputation's attitude). */
  regardOf(r: Resident): number {
    const st = this.settlement(), d = this.comp(false), f = this.faithName(), theirs = r.p.faith;
    if (!st || !d || !f || !theirs || r.p.template === 'bandit') return 0;
    const apostate = d.d.apostateIn?.[st.id] === theirs;
    if (!apostate && d.d.known?.[st.id] !== f) return 0;
    const v = this.viewOf(theirs);
    return faithRegard({ theirs, mine: f, zeal: v?.zeal ?? 1, hospitality: !!v?.tenets.includes('hospitality'), clergy: /priest|monk|nun|friar|acolyte|cleric|abbot|prior|chaplain|deacon|imam|shaman|druid/i.test(r.p.trade), apostate });
  }

  /** Whether the temple here (of another faith) will not have the wanderer at its rites: a zealous faith, and their own known. */
  unwelcome(): string | null {
    const tf = this.s.factions.townFaith(), f = this.faithName();
    if (!tf || !f || tf === f) return null;
    const st = this.settlement(), d = this.comp(false);
    if (st && d?.d.apostateIn?.[st.id] === tf) return `The priests of ${tf} will not suffer one who left their faith at its rites.`;
    if (!this.knownHere() || (this.viewOf(tf)?.zeal ?? 0) < ZEALOUS) return null;
    return `The priests of ${tf} know you for an unbeliever, and will not have you at their rites.`;
  }

  /** Whether the faith calls for open witness (hiding it among others' rites costs twice). */
  private witness(): boolean {
    const v = this.view();
    return !!v && (v.zeal >= ZEALOUS || v.tenets.some((t) => WITNESS_TENETS.includes(t)));
  }

  /**
   * Kneeling at another faith's rites, the wanderer's own kept hidden: passing as one of them, which
   * sits ill with the faith (once a day; twice where it calls for open witness). Known here, it is
   * only a stranger kneeling.
   */
  feign(): string {
    const f = this.faithName(), d = this.comp(), tf = this.s.factions.townFaith();
    if (!f || !d || !tf || tf === f) return 'You kneel a while in the quiet.';
    this.s.advance(20 * 60);
    if (this.knownHere()) return `You kneel a while among the faithful of ${tf}; they know you for a stranger to their gods, and let you be.`;
    const day = Math.floor(this.g.time / DAY);
    if (d.d.feignedDay === day) return `You kneel among the faithful of ${tf}, and keep your own faith to yourself.`;
    d.d.feignedDay = day;
    d.addPiety(f, -FEIGN_PIETY * (this.witness() ? 2 : 1));
    this.s.player?.changed();
    return `You bow before the gods of ${tf} with the rest, and keep your own faith hidden. It sits ill with you. (Piety ${Math.round(d.pietyIn(f))}.)`;
  }

  /** Why the wanderer cannot preach here now, or null. */
  whyNoPreach(): string | null {
    if (!this.faithName()) return 'You keep no faith.';
    if (!this.settlement()) return 'There is no one here to preach to.';
    if (this.comp(false)?.d.preachedDay === Math.floor(this.g.time / DAY)) return 'You have preached today already.';
    return null;
  }

  /**
   * Preaching the faith in the street (an hour, Persuasion): it is known after. Among the faithful,
   * piety for it; to a town of another faith, against its zeal, piety the more, and where that faith
   * is zealous a crime (heresy), and the watch called.
   */
  preach(): string {
    const why = this.whyNoPreach();
    if (why) return why;
    const f = this.faithName()!, d = this.comp()!, a = this.s.player!, st = this.settlement()!, g = this.g, tf = this.s.factions.townFaith();
    d.d.preachedDay = Math.floor(g.time / DAY);
    this.s.advance(3600);
    this.reveal('preach', true);
    const v = this.view(), mend = !!v?.tenets.includes('mendicants');
    const theirs = tf && tf !== f ? this.viewOf(tf) : null;
    const r = check(a, 'persuasion', { difficulty: PREACH_DC + Math.round((theirs?.zeal ?? 0) * 10), now: g.time });
    const seers = this.s.state.mode === 'local' ? this.s.justice.seers(g.px, g.py, g.z) : [];
    if (theirs && (theirs.zeal >= ZEALOUS || this.s.settlementSite()?.zealous) && seers.length) {
      const pay = d.addPiety(f, PREACH_PIETY * (mend ? 2 : 1));
      for (const x of seers) this.s.people.opinions.add(x.p.id, x.p.name, 'heard you preach a false faith', -10, g.time, 30, false);
      this.s.say(`"Heretic!" someone shouts. "Fetch the watch!"`);
      if (this.s.law.crime(st, 'heresy', 'the faith', seers.length, g.time)) this.s.justice.callWatch(seers[0], 2);
      return `You preach ${f} in the streets of ${st.name}, among the faithful of ${tf}.${pay ? ` (Piety ${Math.round(d.pietyIn(f))}.)` : ''}`;
    }
    if (!r.ok) {
      for (const x of seers) if (x.p.faith !== f) this.s.people.opinions.add(x.p.id, x.p.name, 'heard you preach', -3, g.time, 14, false);
      return `You preach ${f} in the streets of ${st.name}, and are laughed at or let pass by.`;
    }
    d.addPiety(f, PREACH_PIETY * (mend ? 2 : 1) * (theirs ? 1.5 : 1));
    for (const x of seers) this.s.people.opinions.add(x.p.id, x.p.name, 'heard you preach', x.p.faith === f ? 5 : 2, g.time, 14, false);
    a.changed();
    return `You preach ${f} in the streets of ${st.name}, and some stop to listen${theirs ? ', though it is not their faith' : ' and nod'}. (Piety ${Math.round(d.pietyIn(f))}.)`;
  }

  /** Instruction in the faith of the temple here (another's): what may be asked, and why not. */
  instruction(): { faith: string; theology: number; why: string | null; ready: boolean } | null {
    const tf = this.s.factions.townFaith(), f = this.faithName(), d = this.comp(), a = this.s.player;
    if (!tf || tf === f || !d || !a) return null;
    const th = a.get(Skills)?.d.knowledge[`theology:${tf}`]?.level ?? 0;
    const why = this.clergyRefuse() ?? (d.d.instructedDay?.[tf] === Math.floor(this.g.time / DAY) ? 'The priest has instructed you today: come back tomorrow.' : null);
    return { faith: tf, theology: th, why, ready: th >= CONVERT_THEOLOGY };
  }

  /** A day's instruction in another faith (an hour): Theology in it. */
  instruct(): string {
    const ins = this.instruction(), d = this.comp(), a = this.s.player;
    if (!ins || !d || !a) return '';
    if (ins.why) return ins.why;
    this.s.advance(3600);
    (d.d.instructedDay ??= {})[ins.faith] = Math.floor(this.g.time / DAY);
    a.get(Skills)?.know('theology', ins.faith, INSTRUCT_THEOLOGY);
    a.changed();
    const th = a.get(Skills)?.d.knowledge[`theology:${ins.faith}`]?.level ?? 0;
    return `The priest sits with you an hour and teaches you the ways of ${ins.faith}: its gods, its law and its prayers.${th >= CONVERT_THEOLOGY ? ' You know enough now to be received into it, if you would.' : ''}`;
  }

  /**
   * Received into another faith (decided 17 December 2026: possible, at a cost): it is the
   * wanderer's now, its piety begun low (or half what it was, returning to a faith once left), its
   * patron to be chosen and its prayers to be learnt; the old faith thinks much the worse of them,
   * and where they were known for it they are known now as one who left it.
   */
  convert(): string {
    const ins = this.instruction(), d = this.comp(), a = this.s.player, old = this.faithName();
    if (!ins || !d || !a || !old) return '';
    if (!ins.ready) return `You do not yet know enough of ${ins.faith} to be received into it.`;
    const now = this.g.time, st = this.settlement();
    this.s.advance(3600);
    for (const [site, k] of Object.entries(d.d.known ?? {})) if (k === old) (d.d.apostateIn ??= {})[site] = old;
    d.d.known = {};
    if (st) d.d.known[st.id] = ins.faith;
    (d.d.former ??= []).includes(old) || d.d.former.push(old);
    d.d.piety[ins.faith] = Math.max(CONVERT_PIETY, Math.round((d.d.piety[ins.faith] ?? 0) / 2));
    d.d.prayers = [];
    d.d.vow = undefined;
    d.d.boons = [];
    a.need(Identity).d.faith = ins.faith;
    const book = this.s.factions.book;
    book.leave(`faith:${old}`, now);
    book.deed({ id: `faith:${old}`, kind: 'faith', name: old }, 'abandoned the faith', APOSTASY_STANDING, now);
    book.join({ id: `faith:${ins.faith}`, kind: 'faith', name: ins.faith }, 'asked', now);
    a.changed();
    return `Before the priest and the faithful you are received into ${ins.faith}, and turn from ${old}. ${old} will not forget it.`;
  }

  static readonly IDS = new Set(['shrine:pray', 'shrine:open']);

  /** At a wayside shrine or an altar beside the wanderer: prayer, and the prayer window (offerings, calls). */
  actions(x: number, y: number): { id: string; label: string; why: string | null }[] {
    const g = this.g, o = OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name;
    if (this.s.state.mode !== 'local' || (o !== 'wayside_shrine' && o !== 'altar') || chebXY(x, y, g.px, g.py) > 1) return [];
    const why = this.faithName() ? null : 'You keep no faith to pray in.';
    return [
      { id: 'shrine:pray', label: `Pray at the ${o === 'altar' ? 'altar' : 'shrine'}`, why },
      { id: 'shrine:open', label: 'Make an offering, or call on the gods', why },
    ];
  }

  act(id: string): void {
    if (id === 'shrine:pray') this.s.say(this.pray());
    else if (id === 'shrine:open') this.s.host.prayer?.();
  }

  /** The faith's teaching as it judges the wanderer (for the prayer window): its tenets that weigh deeds, and its view of magic. */
  teaching(): { name: string; text: string; weighs: string }[] {
    const v = this.view();
    if (!v) return [];
    const WORD: Record<string, string> = { murder: 'murder', killFoe: 'killing foes', woundPerson: 'shedding blood', killBeast: 'killing beasts', fellTree: 'felling trees', alms: 'alms', drunk: 'drunkenness', tipsy: 'drink', filthy: 'filth', fineWork: 'fine work', masterwork: 'masterwork', read: 'study', pilgrimage: 'pilgrimage' };
    const out = v.tenets.filter((t) => TENET_DEEDS[t]).map((t) => ({ name: TENETS[t]?.name ?? t, text: TENETS[t]?.text ?? '', weighs: Object.entries(TENET_DEEDS[t]).map(([d, n]) => `${WORD[d] ?? d} ${n! > 0 ? '+' : ''}${n}`).join(', ') }));
    const st = ['necromancy', 'evocation', 'restoration'].map((sc) => stanceFor({ id: v.id, family: v.family, tenets: v.tenets, zeal: v.zeal }, sc));
    if (st.some((x) => x === 'feared' || x === 'forbidden')) out.push({ name: 'Magic', text: 'The faith looks askance at the workings of mages.', weighs: 'casting a spell it fears -2, one it forbids -5' });
    out.push({ name: 'Murder', text: 'Every faith holds a life taken unjustly a sin.', weighs: 'murder -5' });
    return out;
  }

  /** The sphere words for the window. */
  sphereWords(d: DeityInfo): string {
    return d.all ? 'all things' : d.spheres.map((s) => SPHERE_WORD[s]).join(' and ');
  }
}
