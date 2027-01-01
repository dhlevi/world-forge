/**
 * Events and ad-hoc quests (docs/design/quests.md, The storyteller; stage Q4): things that happen
 * about the wanderer, with their people placed in the world to be walked up to, talked with, helped,
 * fought or left be.
 *
 * - **The storyteller** keeps the pace: after an event, a quiet stretch (a day or two); between
 *   events, most of a day, shorter for one who is poor (more work comes their way), longer for one
 *   who is hurt (no ambushes or chases for them); never more than one pressing event at once. What
 *   happens is chosen by where the wanderer is (a road, the wilds, a settlement), by their life (a
 *   rival, a feud, the people who might write), and not the same kind twice in a few days.
 * - **On the road and in the wilds:** a carter with a wheel off (Carpentry or Strength: help mend it
 *   for a few coins); a wounded traveller (tend them, or rob them where they lie); a shepherd's child
 *   whose flock a beast is at (a bounty, to be done within a day); a pedlar with wares and news; a
 *   merchant's caravan halted by the way (wares, news, and perhaps work: the merchant may want an
 *   escort); a lost pilgrim asking the way (Survival or Cartography to set them right; they may ask
 *   to be taken to the town); the road's wardens, where the realm is at peace, and a company of
 *   pilgrims bound for a shrine (game/events/wayfarers.ts).
 * - **Rivals and feuds:** a rival met away from home, coming up to have it out (the rival's quest
 *   again, if it was not settled in peace); men of a feuding house who set on the wanderer.
 * - **Word from the life:** a messenger who finds the wanderer with a letter (a parent ill, a
 *   creditor's reminder, a love writing again, a contact asking a favour in return), read to the
 *   wanderer by the messenger if they cannot read.
 * - **In town:** a thief running from a stall with a purse (catch them, and the stall-holder pays);
 *   a brawl between two; a house on fire (help with the buckets); a festival. After dark (from play,
 *   30 November 2026; backlog I7): a cry for help, footpads robbing someone in the street (beat
 *   them off, and be thanked and paid); a drunk who picks a fight.
 *
 * Travelling the roads, an event due stops the journey and sets the wanderer down on the local map,
 * as robbers do. Events, their people and the storyteller's clock are kept in a save.
 *
 * Proposed numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { CULTURES } from '@worldforge/core/names/cultures';
import { Inventory } from '../actors/items/inventory';
import { tieKey } from '../actors/creation/hooks';
import type { Resident } from '../world/population';
import type { PlacedPerson, RouteStep, Spot } from '../worker/protocol';
import { lookFor } from '../worker/people';
import { bearing, chebXY, compassWord } from '../util';
import { type Quest, type QuestOption } from './quests';
import type { PlaySession } from './session';
import type { EventKindDef } from './events/kind';
import { CART, CARAVAN, LOST, PEDLAR, WOLFBOY, WOUNDED } from './events/road';
import { BRAWL, COLLECTOR, CRY, DRUNK, FESTIVAL, FIRE, THIEF, collectorsSetOn } from './events/town';
import { FEUD, MESSENGER, RIVAL } from './events/ties';
import { CAMP, PATROL, WAR_W } from './events/army';
import { HUNTERS, PILGRIMS, WARDENS, WAYFARER_W } from './events/wayfarers';
import { BAILIFFS, BEGGAR, GUEST, HAWKER, RAIDERS, SETTLERS, TAXMAN } from './events/homestead';
import { CALLERS } from './events/livings';
import type { Caller } from '../rules/livings';
import { DIES } from '../rules/traces';
import { REFUGEES, REFUGEES_W } from './events/refugees';
import { ADVENTURER, COMRADE } from './events/rivals';
import { preyHere, SLAYERS, SLAYERS_AGAIN_D, SLAYERS_W } from './events/slayers';

/** Bounty hunters on a fugitive's trail (J4): how often (a weight beside the rest), and the days at least between them. */
export const HUNTERS_W = 3, HUNTERS_AGAIN_D = 4;

/** Each kind of event (game/events/): how it begins, goes on, and what can be said and done in it. */
const KINDS: Record<EventKind, EventKindDef> = {
  cart: CART, wounded: WOUNDED, wolfboy: WOLFBOY, pedlar: PEDLAR, caravan: CARAVAN, lost: LOST,
  thief: THIEF, brawl: BRAWL, fire: FIRE, festival: FESTIVAL, cry: CRY, drunk: DRUNK, collector: COLLECTOR,
  rival: RIVAL, feud: FEUD, messenger: MESSENGER, patrol: PATROL, camp: CAMP, wardens: WARDENS, pilgrims: PILGRIMS, hunters: HUNTERS, slayers: SLAYERS, adventurer: ADVENTURER, comrade: COMRADE, refugees: REFUGEES,
  // Those who come for the way the wanderer lives (rules/livings.ts).
  ...CALLERS,
  // Those who come to the wanderer's homestead (H7), sent by game/home/home-world.ts, not by the storyteller.
  guest: GUEST, beggar: BEGGAR, hawker: HAWKER, raiders: RAIDERS, taxman: TAXMAN, bailiffs: BAILIFFS, settlers: SETTLERS,
};

/** So near an army of the wars, the patrols met are its own; and how much the oftener. */
const CAMPED_KM = 6, CAMPED_X = 3;
export type EventKind = 'cart' | 'wounded' | 'wolfboy' | 'pedlar' | 'rival' | 'feud' | 'messenger' | 'thief' | 'brawl' | 'fire' | 'festival' | 'caravan' | 'lost' | 'cry' | 'drunk' | 'collector' | 'patrol' | 'camp' | 'wardens' | 'pilgrims' | 'hunters' | 'slayers' | 'guest' | 'beggar' | 'hawker' | 'raiders' | 'taxman' | 'bailiffs' | 'settlers' | 'adventurer' | 'comrade' | 'refugees' | Caller;
type Where = 'road' | 'wilds' | 'town';

/** A person of an event, by their part in it. */
export interface EventPerson {
  part: string;
  p: PlacedPerson;
}

export interface EventData {
  id: string;
  kind: EventKind;
  where: Where;
  began: number;
  /** When its people go their way (s). */
  ends: number;
  state: 'pending' | 'on' | 'done';
  people: EventPerson[];
  /** What has been done in it (helped, delivered, caught), a quest it began, and its seed. */
  done?: string;
  quest?: string;
  seed: number;
  /** What was left on the ground of it (game/events/traces.ts); a cart mended; a fire not put out in time. */
  left?: string;
  mended?: boolean;
  spoilt?: boolean;
  /** The tie it is about (a rival, a feud). */
  tie?: string;
  /** A caravan's load (E3: game/economy/markets.ts `caravan`): where from and bound for, and its goods (units, and their price there). */
  cargo?: { from: string; to: string; goods: { good: string; units: number; price: number }[] };
}

export interface EventsData {
  nextAt: number;
  last: Partial<Record<EventKind, number>>;
  list: EventData[];
}

/** What can happen where, and how often (weights), before the storyteller's adjustments. */
const WEIGHTS: Record<Where, Partial<Record<EventKind, number>>> = {
  road: { cart: 3, wounded: 2, wolfboy: 2, pedlar: 2, rival: 2, feud: 1, messenger: 2, caravan: 2, lost: 1, adventurer: 2 },
  wilds: { wounded: 2, wolfboy: 2, rival: 1, feud: 1, messenger: 1, lost: 2, adventurer: 1 },
  town: { thief: 3, brawl: 2, fire: 1, festival: 1, messenger: 2, rival: 2, cry: 3, drunk: 3, collector: 8, adventurer: 3 },
};
/** Hours between events (most of a day), and the quiet after one (a day or two); the first not before half a day. */
const GAP_H = 20, QUIET_H = [24, 48], FIRST_H = 12;
/** Days before the same kind happens again. */
const AGAIN_D = 3;
/** How long an event's people stay about (hours). */
const STAYS_H: Record<EventKind, number> = { cart: 4, wounded: 6, wolfboy: 24, pedlar: 3, rival: 2, feud: 1, messenger: 3, thief: 1, brawl: 1, fire: 2, festival: 24, caravan: 3, lost: 4, cry: 1, drunk: 1, collector: 2, patrol: 2, camp: 12, wardens: 2, pilgrims: 4, hunters: 3, slayers: 3, guest: 4, beggar: 3, hawker: 4, raiders: 2, taxman: 4, bailiffs: 3, settlers: 5, adventurer: 3, comrade: 12, refugees: 5, factor: 2, customer: 2, farmhand: 2, furrier: 2, challenger: 2, tip: 1, patient: 2, pupil: 2 };
/** What happens in a town only after dark (20:00 to 05:00), and only by day. */
const NIGHT = new Set<EventKind>(['cry', 'drunk']), DAY = new Set<EventKind>(['thief', 'fire', 'festival']);
/** Events that press on the wanderer (only one at a time). */
const PRESSING = new Set<EventKind>(['cart', 'wounded', 'wolfboy', 'rival', 'feud', 'messenger', 'thief', 'brawl', 'fire', 'lost', 'cry', 'drunk', 'collector', 'patrol', 'wardens', 'hunters', 'guest', 'beggar', 'raiders', 'taxman', 'bailiffs', 'settlers', 'factor', 'customer', 'farmhand', 'furrier', 'challenger', 'tip', 'patient', 'pupil']);
/** Kinds that bring danger or a chase (not for one who is hurt). */
const ROUGH = new Set<EventKind>(['feud', 'thief', 'cry', 'drunk', 'collector', 'challenger']);

export class Events {
  list: EventData[] = [];
  nextAt = -1;
  private last: Partial<Record<EventKind, number>> = {};
  /** A road event to begin once the wanderer is set down on the local map. */
  private wanted: EventKind | null = null;
  /** What follows from each letter on its way (made when the messenger hands it over). */
  readonly letters = new Map<string, () => Quest | null>();

  constructor(readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** The people of events under way (kept in the world by the population each time it is asked). */
  people(): PlacedPerson[] {
    return this.list.filter((e) => e.state === 'on').flatMap((e) => e.people.map((x) => x.p));
  }

  /** An event under way that presses on the wanderer. */
  pressing(): EventData | undefined {
    return this.list.find((e) => e.state !== 'done' && PRESSING.has(e.kind));
  }

  resident(id: string): Resident | undefined {
    return [...this.s.people.everyone()].find((r) => r.p.id === id);
  }

  /** Where the wanderer is, for what can happen: a settlement, a road or track close by, or the wilds. */
  where(): Where {
    const g = this.g;
    if (this.s.justice.settlement()) return 'town';
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const n = g.map.groundName(g.px + dx, g.py + dy, null);
      if (/^(road|track|cobbles|path|bridge)$/.test(n)) return 'road';
    }
    return 'wilds';
  }

  /** How the wanderer fares: hurt (bleeding, in pain), poor, settled in one place a while. */
  private faring(): { hurt: boolean; poor: boolean } {
    const h = this.s.health();
    const copper = this.s.player?.get(Inventory)?.money() ?? 0;
    return { hurt: !!h && (h.bleeding() > 40 || h.pain() > 0.3), poor: copper < 20 };
  }

  /** The kinds that can happen here and now, with their weights. */
  candidates(where: Where): [EventKind, number][] {
    const { hurt, poor } = this.faring(), now = this.g.time;
    const out: [EventKind, number][] = [];
    for (const [k, w0] of Object.entries(WEIGHTS[where]) as [EventKind, number][]) {
      let w = w0;
      if ((this.last[k] ?? -1e12) > now - AGAIN_D * 86400) continue;
      if (hurt && ROUGH.has(k)) continue;
      // The town by night: a cry for help, a drunk spoiling for a fight; by day, its markets and fires.
      const hour = (now % 86400) / 3600, dark = hour >= 20 || hour < 5;
      if ((NIGHT.has(k) && !dark) || (DAY.has(k) && dark)) continue;
      if (poor && (k === 'cart' || k === 'wolfboy' || k === 'fire')) w *= 2;
      if (k === 'rival' && !this.rivalAway()) continue;
      if (k === 'feud' && !this.feudAway()) continue;
      // Others in the trade, where there are any about (game/story/rivals.ts).
      if (k === 'adventurer' && !this.s.rivals.meetable().length) continue;
      if (k === 'messenger' && !this.s.life.ties().length) continue;
      // Men of a house come to collect a debt overdue to it, in its town (game/town/vice.ts; N5).
      if (k === 'collector' && !this.collectorDebt()) continue;
      if (k === 'wolfboy' && !(this.s.quests.countryOf(this.s.quests.hereKey().key)?.beasts ?? []).some((b) => /wolf|bear|lynx|fox|lion|hyena|wolverine/.test(b.id))) continue;
      // (By how they have been living: rules/livings.ts.)
      out.push([k, w * this.s.living.heed(k)]);
    }
    for (const [k, w] of this.s.living.calls(where)) if ((this.last[k] ?? -1e12) <= now - 2 * AGAIN_D * 86400 && !(hurt && ROUGH.has(k)) && (now % 86400) / 3600 > 6 && (now % 86400) / 3600 < 20) out.push([k, w]);
    // A realm at war: its patrols on the roads, and its camps by them (from 10 December 2026).
    const war = this.warHere();
    if (war && where !== 'town') {
      for (const k of ['patrol', 'camp'] as const) {
        // (By a real army there is its own camp: game/war/soldiering.ts; and the more of its patrols.)
        const camped = !!this.s.campaigns.near(CAMPED_KM);
        if (k === 'camp' && camped) continue;
        if ((this.last[k] ?? -1e12) > now - (camped ? 0.5 : k === 'camp' ? AGAIN_D : 1) * 86400) continue;
        if (k === 'patrol' && where !== 'road') continue;
        out.push([k, WAR_W[k] * (camped ? CAMPED_X : 1)]);
      }
    }
    // The road's other wayfarers (backlog T1, 17 December 2026): its wardens where the realm is at
    // peace (at war, its patrols instead), and pilgrims bound for a shrine.
    if (where === 'road') for (const k of ['wardens', 'pilgrims'] as const) {
      if ((this.last[k] ?? -1e12) > now - AGAIN_D * 86400) continue;
      if (k === 'wardens' && (war || !this.s.desertion.here())) continue;
      out.push([k, WAYFARER_W[k]]);
    }
    // Those a great foe has burnt out of their homes (game/story/menaces.ts).
    if (where === 'road' && (this.s.menaces.flight() || this.s.cataclysm.flight() || this.s.aftermath.flight()) && (this.last.refugees ?? -1e12) <= now - AGAIN_D * 86400) out.push(['refugees', REFUGEES_W]);
    // Bounty hunters, on the roads and in the wilds of the realm whose gaol the wanderer broke out of (J4).
    const f = this.s.prison.fugitive;
    if (f && where !== 'town' && (!f.realm || f.realm.id === this.s.desertion.here()?.id) && (this.last.hunters ?? -1e12) <= now - HUNTERS_AGAIN_D * 86400) out.push(['hunters', HUNTERS_W]);
    // Hunters of what the people fear (J9: game/events/slayers.ts): where their prey is forbidden or haunts.
    if ((this.last.slayers ?? -1e12) <= now - SLAYERS_AGAIN_D * 86400 && preyHere(this, where).length) out.push(['slayers', SLAYERS_W[where]]);
    return out;
  }

  /** The realm whose army lies within a few kilometres, else the realm the wanderer is in, if it is at war (game/economy/realms.ts). */
  warHere(): { id: string; name: string } | null {
    const a = this.s.campaigns.near(CAMPED_KM), of = a && this.s.realms.realm(a.realm);
    if (of) return { id: `k${of.id}`, name: of.name };
    const r = this.s.desertion.here();
    return r && this.s.realms.atWar(this.s.desertion.realmNo(r.id)) ? r : null;
  }

  /** A debt overdue to a house of this town (game/town/vice.ts), for its men to collect. */
  collectorDebt() {
    const town = this.s.justice.settlement();
    return town ? this.s.vice.overdueIn(town.id) : undefined;
  }

  /** A rival not at peace, who lives elsewhere than here. */
  rivalAway() {
    return this.enemy('rival');
  }

  feudAway() {
    return this.enemy('feud');
  }

  enemy(kind: 'rival' | 'feud') {
    const town = this.s.justice.settlement();
    const t = this.s.life.ties().find((x) => x.kind === kind && x.alive !== false);
    const at = t ? this.s.life.people.get(tieKey(t)) : undefined;
    if (!t || !at || at.siteId === town?.id) return null;
    const tpl = kind === 'feud' ? 'tpl_feud' : 'tpl_rival';
    const peace = this.s.quests.list.some((q) => q.template === tpl && q.giver.id === at.key && q.state === 'done' && /^(peace|wergild|warn)$/.test(q.facts[q.facts.length - 1]?.why ?? ''));
    return peace ? null : { t, at };
  }

  /** Each turn: events under way go on; one due begins. */
  run(): void {
    const g = this.g, now = g.time;
    if (this.nextAt < 0) this.nextAt = now + FIRST_H * 3600;
    for (const e of this.list) if (e.state !== 'done') this.tick(e);
    this.list = this.list.filter((e) => e.state !== 'done' || now - e.ends < 86400);
    if (this.s.state.mode !== 'local' || this.s.state.dead || g.z !== null) return;
    if (this.wanted) {
      const k = this.wanted;
      this.wanted = null;
      void this.begin(k, this.where());
      return;
    }
    if (now < this.nextAt || this.pressing() || [...this.s.people.all()].some((r) => r.fight?.foe === 'player')) return;
    const where = this.where();
    const rnd = mulberry32(hashString(`${this.s.o.settings.seed}#event#${Math.floor(now / 3600)}`));
    const c = this.candidates(where);
    this.nextAt = now + GAP_H * 3600 * (0.6 + rnd() * 0.8) * (this.faring().hurt ? 1.5 : this.faring().poor ? 0.75 : 1);
    if (!c.length) return;
    let roll = rnd() * c.reduce((a, [, w]) => a + w, 0);
    const kind = c.find(([, w]) => (roll -= w) < 0)?.[0] ?? c[0][0];
    void this.begin(kind, where);
  }

  /**
   * On the road: an event due stops the journey, and the wanderer is set down on the local map for it
   * (as for robbers: game/law/justice.ts).
   */
  roadside(st: RouteStep): void {
    const now = this.g.time;
    if (this.nextAt < 0 || now < this.nextAt || this.pressing() || this.s.state.dead) return;
    if (st.way !== 'road' && st.way !== 'track') return;
    if (this.g.dice.random() > 0.15) return;
    const c = this.candidates('road').filter(([k]) => k !== 'messenger');
    if (!c.length) return;
    let roll = this.g.dice.random() * c.reduce((n, [, w]) => n + w, 0);
    this.wanted = c.find(([, w]) => (roll -= w) < 0)?.[0] ?? c[0][0];
    this.s.travel.stop();
    setTimeout(() => {
      if (this.s.state.mode === 'travel' && !this.s.state.dead) this.s.toLocal();
    }, 0);
  }

  // ---- Beginning an event ------------------------------------------------------------------------------

  /** A person for an event: of the people about (or the town's), named, dressed for their part. */
  async folk(part: string, trade: string, o: { female?: boolean; age?: number; rough?: boolean; id?: string; name?: string; template?: string } = {}): Promise<PlacedPerson> {
    const g = this.g, seedS = this.s.o.settings.seed;
    const like = [...this.s.people.all()][0];
    const ci = like?.p.culture ?? this.s.townCulture() ?? 0;
    const female = o.female ?? g.dice.random() < 0.4;
    let name = o.name;
    if (!name) {
      const names = this.s.world.names ? await this.s.world.names(ci, `${seedS}#event#${part}#${Math.floor(g.time)}`, 1).catch(() => null) : null;
      name = (female ? names?.female[0]?.full : names?.male[0]?.full) ?? (female ? 'Una' : 'Arn');
    }
    const age = o.age ?? 20 + Math.floor(g.dice.random() * 35);
    const id = o.id ?? `ev:${part}:${Math.floor(g.time)}:${Math.floor(g.dice.random() * 1e6)}`;
    const here: Spot = { x: g.px, y: g.py, z: null };
    return {
      id, name, given: name.split(' ')[0], female, age, culture: ci, people: CULTURES[ci]?.people ?? 'the folk', trade, role: 'head', traits: [],
      means: 'poor', household: `the household of ${name}`, homeId: id, ties: [], template: o.template ?? 'craft', day: 0,
      plan: [{ from: 0, to: 24, act: 'work', place: 'out', at: null }], home: here, at: null, facing: 's',
      look: lookFor(seedS, ci, { female, age }, o.rough ? 'rough' : 'plain', mulberry32(hashString(`${seedS}#looks#${id}`))),
    };
  }

  /** Sets an event's person down near the wanderer, out of sight: standing at their place, or coming to the wanderer. */
  setDown(e: EventData, x: EventPerson, min: number, max: number, comes = false): Resident | null {
    const g = this.g;
    const r = this.s.people.summon(x.p, g, { x: g.px, y: g.py, z: null }, min, max, () => g.dice.random());
    if (!r) return null;
    const at: Spot = { x: r.x, y: r.y, z: null };
    x.p.home = at;
    x.p.at = at;
    x.p.plan = [{ from: 0, to: 24, act: 'work', place: 'out', at: comes ? { x: g.px, y: g.py, z: null } : at }];
    r.p = x.p;
    if (!comes) r.path = null;
    void e;
    return r;
  }

  /** Where someone is from the wanderer, in words ("to the north-east"). */
  dir(r: { x: number; y: number }): string {
    return `to the ${compassWord(bearing(r.x - this.g.px, this.g.py - r.y))}`;
  }

  /** Begins an event of a kind here: its people placed and the log told; false if it could not be. */
  /** An event sent for (not the storyteller's choice: a company of witch-finders called for): begun now, if one of its kind is not on already. */
  async sendFor(kind: EventKind, where: Where): Promise<boolean> {
    if (this.list.some((e) => e.kind === kind && e.state === 'on')) return false;
    return this.begin(kind, where);
  }

  async begin(kind: EventKind, where: Where): Promise<boolean> {
    const g = this.g, now = g.time;
    const e: EventData = { id: `ev${hashString(`${kind}#${now}`).toString(36)}`, kind, where, began: now, ends: now + STAYS_H[kind] * 3600, state: 'pending', people: [], seed: hashString(`${this.s.o.settings.seed}#${kind}#${now}`) };
    const say = (t: string) => g.say(t);
    const ok = await this.place(e, say);
    if (!ok) return false;
    e.state = 'on';
    this.list.push(e);
    this.last[kind] = now;
    this.nextAt = Math.max(this.nextAt, now + (QUIET_H[0] + (e.seed % 1000) / 1000 * (QUIET_H[1] - QUIET_H[0])) * 3600);
    this.s.redraw();
    return true;
  }

  private async place(e: EventData, say: (t: string) => void): Promise<boolean> {
    return KINDS[e.kind].place(this, e, say);
  }

  // ---- Going on ------------------------------------------------------------------------------------------

  private tick(e: EventData): void {
    const g = this.g, now = g.time;
    // Men come to collect a debt, not paid or put off in time: they take it out of the wanderer.
    if (e.kind === 'collector' && e.done === 'demanded' && now > e.ends) {
      collectorsSetOn(this, e);
      return;
    }
    if (now > e.ends) {
      this.end(e);
      return;
    }
    const near = (r: Resident | undefined) => !!r && r.present && chebXY(r.x, r.y, g.px, g.py) <= 1 && r.z === g.z;
    KINDS[e.kind].tick?.(this, e, near);
  }

  /** An event's people go their way. */
  leave(e: EventData): void {
    e.done = 'helped';
    for (const x of e.people) x.p.plan[0].at = x.p.home;
    e.ends = Math.min(e.ends, this.g.time + 900);
  }

  end(e: EventData): void {
    if (e.state === 'on') this.leaves(e);
    e.state = 'done';
    e.ends = Math.min(e.ends, this.g.time);
    // Those who were down get up and go.
    for (const x of e.people) {
      const r = this.resident(x.p.id);
      if (r && r.plight === 'down' && x.part === 'wounded') r.plight = undefined;
    }
  }

  /** What is left of it when its people have gone (game/events/traces.ts). */
  private leaves(e: EventData): void {
    const x = e.people[0], r = x && this.resident(x.p.id), at = r ? { x: r.x, y: r.y } : x?.p.home, tr = this.s.traces, who = x && `${/^[aeiou]/.test(x.p.trade) ? 'an' : 'a'} ${x.p.trade} called ${x.p.given}`;
    if (!at || !x) return;
    switch (e.kind) {
      case 'cart': return e.mended ? tr.clear(e.left ?? '') : tr.release(e.left ?? '');
      case 'fire': if (e.done !== 'helped' || e.spoilt) tr.leave('burnt', at, { who: x.p.given, why: `${x.p.given}'s, that was`, known: true });
        return;
      case 'wounded':
        // (Tended, taken up by somebody else, or not.)
        if (!e.done && !this.s.people.dead.has(x.p.id) && (e.seed % 1000) / 1000 < DIES) {
          this.s.people.dead.add(x.p.id);
          tr.leave('grave', at, { who: x.p.given, why: 'one you heard calling, and left' });
        }
        return;
      case 'wolfboy': if (!e.done || e.done === 'asked') tr.leave('fold', at, { who: 'wolves or something like them' });
        return;
      case 'camp': tr.leave('camp', at, { who, known: true });
    }
  }

  // ---- What can be said ----------------------------------------------------------------------------------

  /** What can be said to a person of an event (in a talk). */
  optionsFor(personId: string): QuestOption[] {
    const out: QuestOption[] = [];
    for (const e of this.list) {
      if (e.state !== 'on' || e.done === 'helped') continue;
      const x = e.people.find((y) => y.p.id === personId);
      if (!x) continue;
      out.push(...(KINDS[e.kind].options?.(this, e, x) ?? []));
    }
    return out;
  }

  /** Says one of `optionsFor`; returns what came of it. */
  /** The load of the caravan a person (its merchant) travels with, if any. */
  cargoOf(personId: string): EventData['cargo'] {
    return this.list.find((e) => e.state !== 'done' && e.cargo && e.people.some((x) => x.p.id === personId && x.part === 'merchant'))?.cargo;
  }

  choose(id: string): string {
    const [, eid, what] = id.split(':');
    const e = this.list.find((x) => x.id === eid);
    const a = this.s.player;
    if (!e || !a) return '';
    const act = KINDS[e.kind].acts?.[what];
    return act ? act(this, e, a) : '';
  }

  // ---- Saving ---------------------------------------------------------------------------------------------

  export(): EventsData {
    return { nextAt: this.nextAt, last: { ...this.last }, list: this.list.filter((e) => e.state !== 'done').map((e) => JSON.parse(JSON.stringify(e))) };
  }

  import(d: EventsData | undefined): void {
    this.nextAt = d?.nextAt ?? -1;
    this.last = { ...(d?.last ?? {}) };
    // Letters not yet delivered are not kept (what follows from them is made when they come).
    this.list = (d?.list ?? []).filter((e) => e && e.kind !== 'messenger').map((e) => JSON.parse(JSON.stringify(e)));
  }
}
