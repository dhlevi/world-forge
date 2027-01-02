/**
 * Voyages by sea (docs/design/water.md, W4): passage from a port's docks to the ports on its sea
 * lanes (worker/markets.ts: each port to its four nearest within 700 km), and the days at sea.
 *
 * - **At the docks** (screens/place-scene.ts, the docks of a port): a passage to each port on its
 *   lanes, by a **ferry** to the near ones (within 100 km: four sailings a day, from 06:00) or a
 *   **merchant ship** to the far ones (one sails every few days, at dawn, by the lane and the day).
 *   None to a port of a realm at war with this one's, nor to a port shut by a sickness.
 * - **The fare,** by the distance and the class: on **deck** (bring your own food; water from the
 *   cask, drunk as it is wanted, as from a town's well while waiting), or a **cabin** (a bunk, and the ship's meals); or **working one's passage** as crew
 *   (Sailing, else Athletics, each day: a little pay if the work is done, and fed), for the fit.
 * - **The voyage** (screens/voyage.ts shows it): day after day with the clock running, the party's
 *   marker moving along the lane on the travel map; meals, water and a night's sleep (a bunk better
 *   than the deck; waiting at the docks, a night's sleep there too). Each day at sea something may happen, answered where it matters: a fair wind;
 *   a calm (a day longer); a storm (help work the ship, or stay below and be sick); pirates (fight,
 *   hide, or pay them off); a sickness aboard (help nurse the sick, or keep away); a man overboard
 *   (dive in, throw him a line, or leave him); a fellow passenger's word (what sells well at the
 *   port ahead). Landing at the other port's docks, where its city view opens.
 *
 * - **Caravans by land** (docs/design/economy.md, E6; from play, 21 December 2026): from a town's
 *   market, along its trade roads to the towns within 300 km, one leaving every other day at
 *   seven by the way and the day. Walk with the wagons (bring your own food), ride in a wagon (the
 *   caravan's meals), or be hired as a guard (fed, paid by the day, for one who can fight: a weapon
 *   at 20). Each day on the road may bring good going, word from a merchant, a broken axle, mud, a
 *   lord's toll, a sickness, and where the country is dangerous bandits and highwaymen (the more on
 *   a road the robbers work) and beasts or monsters (its predators): those are fought on the local
 *   map (game/economy/caravan-fight.ts), the drovers and the other guards beside the wanderer.
 *
 * A voyage under way is kept in a save, and goes on when the game is loaded. Proposed numbers, to
 * tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { check, DC } from '../../actors/checks';
import { Devotion, Skills } from '../../actors/components/index';
import { Health } from '../../actors/health';
import { Illness, ILLNESS_BY_ID } from '../../actors/illness';
import { Inventory } from '../../actors/items/inventory';
import { defOf } from '../../actors/items/item';
import { Needs } from '../../actors/needs';
import { GOODS } from '../../actors/data/goods';
import type { MarketNode } from '../../worker/protocol';
import { moneyWords } from '../quests/words';
import { an, kmBetween } from '../../util';
import { SPECIES_BY_ID, type Species } from '@worldforge/core/local/fauna';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import type { ShipKind } from '../../rules/ship';
import type { BoardData } from './boarding';
import type { DeckData } from './deck';
import type { PlaySession } from '../session';

/** A ferry's farthest crossing (km), its pace (km an hour) and its sailings (hours of the day). */
export const FERRY_KM = 100, FERRY_KMH = 12, FERRY_HOURS = [6, 10, 14, 18];
/** A merchant ship's way a day (km), and how often one sails on a lane (one day in so many, at dawn). */
export const SHIP_KM_DAY = 140, SHIP_EVERY = 3, SHIP_HOUR = 6;
/** Crew's pay a day (copper), and the meals the ship serves (kcal each, at these hours). */
export const CREW_PAY = 2, MEAL_KCAL = 800, MEAL_HOURS = [8, 13, 19];
/** How far the sea and its coasts are seen from the deck (m), for the travel map's discovery; and the land from the road. */
export const SEA_SIGHT_M = 8000, ROAD_SIGHT_M = 3000;

export type VoyageClass = 'deck' | 'cabin' | 'crew';
/** A ferry, a merchant ship, a riverboat (from play, 17 December 2026: worker/river-lanes.ts), or a caravan by land (E6). */
export type VesselKind = 'ferry' | 'ship' | 'river' | 'caravan';
/** The vessel in words. */
export const VESSEL: Record<VesselKind, string> = { ferry: 'ferry', ship: 'ship', river: 'riverboat', caravan: 'caravan' };
/** A caravan's way a day (km), how often one leaves on a road (one day in so many), its hour, its farthest way (km), a guard's pay a day (copper) and the skill asked of one. */
export const CARAVAN_KM_DAY = 28, CARAVAN_EVERY = 2, CARAVAN_HOUR = 7, CARAVAN_MAX_KM = 300, GUARD_PAY = 4, GUARD_SKILL = 20;
/** What a guard who stood and fought is given after (copper). */
export const GUARD_BONUS = 12;
/** A riverboat's pace (km an hour): down with the current, and up against it (rowed, poled and towed). */
export const RIVER_DOWN_KMH = 7, RIVER_UP_KMH = 3.5, RIVER_HOUR = 7;
export type SeaEventKind = 'fair' | 'calm' | 'storm' | 'pirates' | 'sickness' | 'overboard' | 'word' | 'port' | 'bandits' | 'beasts' | 'wheel' | 'mud' | 'toll' | 'mutiny' | 'sail';
type LL = [number, number];
/** A ship's course on a lane (worker/markets.ts `seaRouteOf`). */
export interface Course { pts: LL[]; km: number }
/** A port within this of the course (km) is put in at on the way, these hours apart at least (and from the ends), for so long. */
export const STOP_KM = 25, STOP_APART_H = 36, STOP_FROM_END_H = 30, STOP_H = 12;

/** A passage to be had from the docks. */
export interface Passage {
  to: string;
  toName: string;
  km: number;
  kind: VesselKind;
  /** Hours at sea (a ship's in whole days). */
  hours: number;
  /** When it sails (game time). */
  sails: number;
  deck: number;
  cabin: number;
  /** Why it cannot be taken (war, sickness). */
  why?: string;
  /** By river: mostly downstream. */
  down?: boolean;
}

/** Something at sea to be answered. */
export interface SeaEvent {
  kind: SeaEventKind;
  text: string;
  options: { id: string; label: string }[];
  /** Whom it befalls: one of one's own crew (game/water/crew.ts). */
  who?: string;
}

export interface VoyageData {
  from: string;
  fromName: string;
  to: string;
  toName: string;
  kind: VesselKind;
  cls: VoyageClass;
  km: number;
  /** Hours sailed, and hours it takes (a calm or a storm adds to them). */
  done: number;
  hours: number;
  a: [number, number];
  b: [number, number];
  /** Days of pay earned as crew. */
  pay: number;
  /** Hours sailed of the day under way (its happening comes at its end). */
  leg?: number;
  /** The course (worker/markets.ts), its length to each point (km), and the hours of sailing it takes (without delays). */
  path?: LL[];
  cum?: number[];
  base?: number;
  /** Hours the ship has made way, and hours she is to lie still (a calm, a storm's driving, a port). */
  moved?: number;
  hold?: number;
  /** Those going with the wanderer, whose fares were paid with theirs (game/quests/escort.ts). */
  party?: string[];
  /** The ports put in at on the way (by the hours made way to them), and the one left the voyage at. */
  stops?: { at: number; id: string; name: string; made?: boolean }[];
  leaveAt?: string;
  event?: SeaEvent | null;
  seed: number;
  /** The ship as a place, once she has been walked (game/water/deck.ts), and pirates fought on her deck (game/water/boarding.ts). */
  deck?: DeckData;
/** The captain of the pirates closing on her, while it is put to the wanderer what to do (game/water/rovers.ts). */
  comers?: BoardData['captain'];
  board?: BoardData;
  /** A ship of the wanderer's own (its id: game/water/ships.ts), the plan of her deck, and whether she lies at anchor or in port. */
  own?: string;
  hull?: ShipKind;
  lying?: boolean;
  /** A caravan's fight on the local map (game/economy/caravan-fight.ts), under way. */
  battle?: CaravanBattle | null;
}

/** A caravan attacked, the fight on the local map: by whom, those set on it and those of the caravan (ids), its wagons laid, and where. */
export interface CaravanBattle {
  kind: 'bandits' | 'beasts';
  foes: string[];
  folk: string[];
  wagons: [number, number, number][];
  at: [number, number];
  began: number;
  /** Won (or over): the caravan rolls on at this time. */
  over?: number;
  /** Fought in by the wanderer (a blow struck): a guard's bonus. */
  stood?: boolean;
  /** Laid out on the local map yet. */
  laid?: boolean;
}

/** The fares of a passage (copper): on deck, and a cabin. */
export function fares(km: number, kind: VesselKind, hours: number): { deck: number; cabin: number } {
  if (kind === 'caravan') {
    const walk = Math.round(2 + km * 0.03);
    return { deck: walk, cabin: walk * 2 + Math.ceil(hours / 24) * 4 };
  }
  const deck = kind === 'ferry' ? Math.round(2 + km * 0.08) : kind === 'river' ? Math.round(2 + km * 0.05) : Math.round(4 + km * 0.06);
  return { deck, cabin: deck * 2 + Math.ceil(hours / 24) * 6 };
}

/** The chances of each day's happening at sea (a ship's). */
const DAY_ODDS: [SeaEventKind, number][] = [['fair', 40], ['calm', 8], ['storm', 14], ['pirates', 7], ['sickness', 6], ['overboard', 6], ['word', 19]];

/** The skills a fight is fought with, the best of them used. */
export const ARMS = ['longblades', 'shortblades', 'axes', 'clubs', 'polearms', 'unarmed'];
/** A caravan's day on the road (E6): the chances, before the danger of the country is added. */
const ROAD_ODDS: [SeaEventKind, number][] = [['fair', 34], ['word', 18], ['wheel', 9], ['mud', 6], ['toll', 6], ['sickness', 3]];
/** Bandits and beasts a day: on a road the robbers work and where predators run, and elsewhere. */
const BANDITS_W = { bad: 16, quiet: 3 }, BEASTS_W = { bad: 10, quiet: 2 };

export class Voyages {
  v: VoyageData | null = null;
  /** The courses charted, by the lane (from>to); null where no way by sea is found. */
  private courses = new Map<string, Course | null>();

  constructor(private readonly s: PlaySession) {}

  get active(): boolean {
    return !!this.v;
  }

  private node(id: string): MarketNode | undefined {
    return this.s.markets.at(id);
  }

  /** Whether the markets (and their sea lanes) are known yet (asked of the worker the first time). */
  ready(): boolean {
    this.s.markets.at('');
    return !!this.s.markets.nodes;
  }

  /**
   * What the docks of a settlement offer by sea (screens/place-scene.ts): a passage, or why not. Until
   * the markets are known it is offered, and the window asks after the ships.
   */
  dockOffer(siteId: string): { id: 'passage'; label: string; disabled?: string } {
    // (By sea from a port; by river from a town on a navigable river: the window says which, once it has asked.)
    void siteId;
    return { id: 'passage', label: 'Ask at the docks for a passage by sea or river' };
  }

  /** Whether a settlement is a port (its sea lanes; none known until the markets are). */
  isPort(id: string): boolean {
    if (!this.ready()) return false;
    const m = this.node(id);
    return !!m?.port && m.nb.some((n) => n[2] === 1);
  }

  /** The ways by river from a town (asked of the worker once), by the town. */
  private rivers = new Map<string, { to: string; toName: string; pts: LL[]; km: number; downKm: number }[]>();

  /** Charts the courses of a port's lanes (asked of the worker): the passages' true distances; and the ways by river. */
  async chart(fromId: string): Promise<void> {
    const askRiver = this.s.world.riverLanes;
    if (askRiver && !this.rivers.has(fromId)) this.rivers.set(fromId, await askRiver(fromId).catch(() => []));
    const m = this.node(fromId), nodes = this.s.markets.nodes, ask = this.s.world.seaRoute;
    if (!m || !nodes || !ask) return;
    await Promise.all(m.nb.filter((n) => n[2] === 1 && nodes[n[0]]).map(async (n) => {
      const key = `${m.id}>${nodes[n[0]].id}`;
      if (this.courses.has(key)) return;
      this.courses.set(key, await ask(m.id, nodes[n[0]].id).catch(() => null));
    }));
  }

  /** A town's ways by river, as charted. */
  async riverWay(fromId: string): Promise<{ to: string; toName: string; pts: LL[]; km: number; downKm: number }[]> {
    await this.chart(fromId);
    return this.rivers.get(fromId) ?? [];
  }
  /** Hours gone by at no voyage: waiting on a yard, or at the oars of a ship's boat. */
  bide(hours: number): void {
    if (hours < 1) this.s.advance(hours * 3600);
    else this.pass(Math.round(hours), 'rest', false);
    this.s.ships.crew.tick(this.s.game.time);
  }
  /** Aboard a ship of one's own there is no master but the wanderer: it is the mate who does and says as he would. */
  private mine(text: string): string {
    return this.v?.own ? text.replace(/\bThe (ship's )?master\b/g, 'The mate').replace(/\bthe (ship's )?master\b/g, 'the mate').replace('Let the mate buy them off: pay your share', 'Buy them off') : text;
  }

  /** Whether a port's lanes are charted yet. */
  charted(fromId: string): boolean {
    if (this.s.world.riverLanes && !this.rivers.has(fromId)) return false;
    const m = this.node(fromId), nodes = this.s.markets.nodes;
    if (!m || !nodes || !this.s.world.seaRoute) return true;
    return m.nb.every((n) => n[2] !== 1 || !nodes[n[0]] || this.courses.has(`${m.id}>${nodes[n[0]].id}`));
  }

  /** The passages from a port's docks, the nearest first. */
  passages(fromId: string): Passage[] {
    const m = this.node(fromId), nodes = this.s.markets.nodes;
    if (!m?.port || !nodes) return [];
    const now = this.s.game.time, out: Passage[] = [];
    for (const [j, laneKm, sea, toll] of m.nb) {
      let km = laneKm;
      if (sea !== 1) continue;
      const b = nodes[j];
      if (!b) continue;
      // By the course charted, if it is (its true length), or the lane's.
      const course = this.courses.get(`${m.id}>${b.id}`);
      if (course) km = course.km;
      const kind = km <= FERRY_KM ? 'ferry' : 'ship';
      const hours = kind === 'ferry' ? Math.max(1, Math.round((km / FERRY_KMH) * 2) / 2) : Math.ceil(km / SHIP_KM_DAY) * 24;
      const f = fares(km, kind, hours);
      // (A port shut by a quarantine sends no ships out, and lets none in: water.md, W5.)
      const why = this.beset(m.id, b.id, b.name) ?? (this.s.epidemics.isShut(m.id) ? `The port is shut against the sickness: no ship sails while it lasts.` : course === null ? `No ship sails for ${b.name}: there is no way there by sea.` : toll < 0 ? `No ship sails for ${b.name} while the realms are at war.` : this.s.epidemics.isShut(b.id) ? `${b.name} is shut against a sickness: no ship will put in there.` : undefined);
      out.push({ to: b.id, toName: b.name, km: Math.ceil(km), kind, hours, sails: this.nextSailing(m.id, b.id, kind, now), deck: f.deck, cabin: f.cabin, ...(why ? { why } : {}) });
    }
    return out.sort((x, y) => x.km - y.km);
  }

  /**
   * The passages by river from a town's docks (from play, 17 December 2026): a riverboat to each town
   * on its river within reach, once a day; the hours by the way down and up the river.
   */
  riverPassages(fromId: string): Passage[] {
    const now = this.s.game.time, out: Passage[] = [];
    for (const l of this.rivers.get(fromId) ?? []) {
      const hours = Math.max(2, Math.ceil(l.downKm / RIVER_DOWN_KMH + (l.km - l.downKm) / RIVER_UP_KMH));
      const f = fares(l.km, 'river', hours);
      const why = this.beset(fromId, l.to, l.toName) ?? (this.s.epidemics.isShut(fromId) ? 'The town is shut against the sickness: no boat leaves while it lasts.' : this.s.epidemics.isShut(l.to) ? `${l.toName} is shut against a sickness: no boat will put in there.` : undefined);
      out.push({ to: l.to, toName: l.toName, km: Math.ceil(l.km), kind: 'river', hours, sails: this.nextSailing(fromId, l.to, 'river', now), deck: f.deck, cabin: f.cabin, ...(l.downKm >= l.km / 2 ? { down: true } : {}), ...(why ? { why } : {}) });
    }
    return out;
  }

  /** An army about one end of it or the other (game/war/sieges.ts): nothing goes in or out. */
  private beset(from: string, to: string, name: string): string | null {
    return this.s.campaigns.besieger(from) ? 'There is an army about the town, and a chain across the harbour: nothing sails while it is there.' : this.s.campaigns.besieger(to) ? `There is an army about ${name}: nobody will put in there.` : null;
  }

  /** Every passage from a town's docks: by sea, then by river. */
  allPassages(fromId: string): Passage[] {
    return [...this.passages(fromId), ...this.riverPassages(fromId)];
  }

  /**
   * The caravans from a town's market (E6): one to each town on its trade roads within reach, by
   * road (not a village's: they have none of their own), the nearest first.
   */
  caravans(fromId: string): Passage[] {
    const m = this.node(fromId), nodes = this.s.markets.nodes;
    if (!m || !nodes || m.tier === 'village') return [];
    const now = this.s.game.time, out: Passage[] = [];
    for (const [j, laneKm, sea, toll] of m.nb) {
      const b = nodes[j];
      if (sea === 1 || !b || b.mine) continue;
      const km = this.courses.get(`land:${m.id}>${b.id}`)?.km ?? laneKm;
      if (km > CARAVAN_MAX_KM) continue;
      const hours = Math.max(1, Math.ceil(km / CARAVAN_KM_DAY)) * 24, f = fares(km, 'caravan', hours);
      const why = this.s.campaigns.besieger(m.id) ? 'There is an army before the gates: no caravan leaves while it lies there.' : this.s.epidemics.isShut(m.id) ? 'The town is shut against the sickness: no caravan leaves while it lasts.' : toll < 0 ? `No caravan goes to ${b.name} while the realms are at war.` : this.s.epidemics.isShut(b.id) ? `${b.name} is shut against a sickness: no caravan will go there.` : this.s.campaigns.besieger(b.id) ? `There is an army about ${b.name}: no caravan will go there.` : undefined;
      out.push({ to: b.id, toName: b.name, km: Math.ceil(km), kind: 'caravan', hours, sails: this.nextSailing(m.id, b.id, 'caravan', now), deck: f.deck, cabin: f.cabin, ...(why ? { why } : {}) });
    }
    return out.sort((x, y) => x.km - y.km);
  }

  /** The roads of a town's caravans charted (the worker's routes, by the chunks walked): their true ways and lengths. */
  async chartRoads(fromId: string): Promise<void> {
    const m = this.node(fromId), nodes = this.s.markets.nodes, ask = this.s.world.requestRoute;
    if (!m || !nodes || !ask) return;
    const fr = this.s.travel.frame;
    await Promise.all(m.nb.filter((n) => n[2] !== 1 && nodes[n[0]] && !nodes[n[0]].mine && n[1] <= CARAVAN_MAX_KM).map(async (n) => {
      const b = nodes[n[0]], key = `land:${m.id}>${b.id}`;
      if (this.courses.has(key)) return;
      const r = await ask([m.lon, m.lat], [b.lon, b.lat]).catch(() => null);
      const mid = (c: number) => (c * CHUNK + CHUNK / 2) * TILE_M;
      const pts: LL[] = [[m.lon, m.lat], ...(r?.steps ?? []).map((st) => fr.toLL([mid(st.cx), -mid(st.cy)]) as LL), [b.lon, b.lat]];
      let km = 0;
      for (let k = 1; k < pts.length; k++) km += kmBetween(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1]);
      this.courses.set(key, r?.steps?.length ? { pts, km } : { pts: [[m.lon, m.lat], [b.lon, b.lat]], km: n[1] });
    }));
  }

  /** Whether a town's caravan roads are charted yet. */
  roadsCharted(fromId: string): boolean {
    const m = this.node(fromId), nodes = this.s.markets.nodes;
    if (!m || !nodes || !this.s.world.requestRoute) return true;
    return m.nb.every((n) => n[2] === 1 || !nodes[n[0]] || nodes[n[0]].mine || n[1] > CARAVAN_MAX_KM || this.courses.has(`land:${m.id}>${nodes[n[0]].id}`));
  }

  /** When the next ferry or ship sails on a lane, from a time. */
  nextSailing(from: string, to: string, kind: VesselKind, now: number): number {
    const day = Math.floor(now / 86400);
    // A riverboat goes down and up the river each day, at seven in the morning.
    if (kind === 'river') return now <= day * 86400 + RIVER_HOUR * 3600 ? day * 86400 + RIVER_HOUR * 3600 : (day + 1) * 86400 + RIVER_HOUR * 3600;
    // A caravan leaves at seven, one day in CARAVAN_EVERY on its road (by the road and the day).
    if (kind === 'caravan') {
      for (let d = day; d < day + 30; d++) {
        const tt = d * 86400 + CARAVAN_HOUR * 3600;
        if (tt >= now && hashString(`caravan|${from}>${to}#${d}`) % CARAVAN_EVERY === 0) return tt;
      }
      return (day + 1) * 86400 + CARAVAN_HOUR * 3600;
    }
    if (kind === 'ferry') {
      for (let d = day; d < day + 2; d++) for (const h of FERRY_HOURS) if (d * 86400 + h * 3600 >= now) return d * 86400 + h * 3600;
    }
    for (let d = day; d < day + 30; d++) {
      const t = d * 86400 + SHIP_HOUR * 3600;
      if (t >= now && hashString(`${from}>${to}#${d}`) % SHIP_EVERY === 0) return t;
    }
    return (day + 1) * 86400 + SHIP_HOUR * 3600;
  }

  /** Those going with the wanderer (the people escorted, following), by name. */
  company(): string[] {
    return [...this.s.quests.companions(), ...this.s.company.following().map((c) => c.p)].map((p) => p.given || p.name);
  }

  /** The fares of the party for a passage and class (copper): one a head (the wanderer none as a hand, their companions then on deck). */
  fareFor(p: Passage, cls: VoyageClass): number {
    const others = this.company().length;
    return cls === 'crew' ? others * p.deck : (1 + others) * (cls === 'cabin' ? p.cabin : p.deck);
  }

  /** Why one cannot work a passage as crew (or be hired as a caravan's guard: `guard`), or null. */
  crewWhy(guard = false): string | null {
    const h = this.s.player?.get(Health);
    const caps = h?.capacities();
    if (caps && Math.min(caps.moving, caps.manipulation) < 0.7) return guard ? 'The caravan master will not hire a guard in your state.' : 'The mate will not take on a hand in your state.';
    if (guard) {
      const sk = this.s.player?.get(Skills);
      if (Math.max(0, ...ARMS.filter((k) => k !== 'unarmed').map((k) => sk?.effective(k) ?? 0)) < GUARD_SKILL) return 'The caravan master hires only those who can use a weapon.';
    }
    return null;
  }

  /**
   * Takes a passage: the fare paid (or signed on as crew), the wait till it sails, and out to sea.
   * Returns why not, or null.
   */
  book(fromId: string, p: Passage, cls: VoyageClass): string | null {
    const s = this.s, a = s.player, inv = a?.get(Inventory), from = this.node(fromId);
    if (this.v) return 'You are at sea already.';
    if (!a || !inv || !from) return 'There is no one here to take you.';
    if (p.why) return p.why;
    // The fares of the party: the wanderer's (none for a hand), and each of those going with them
    // (from play, 17 December 2026: a passenger escorted over the sea), in the same class (a hand's
    // companions on deck).
    const fare = this.fareFor(p, cls);
    const land = p.kind === 'caravan';
    if (cls === 'crew') {
      const why = this.crewWhy(land);
      if (why) return why;
    }
    // The freight of one's own cargo lying here (game/economy/cargo.ts), paid with the fare.
    const freight = s.cargo.freight(fromId, p.km);
    if (fare + freight > 0) {
      if (inv.money() < fare + freight) return `${freight ? `The fare${this.company().length ? 's' : ''} and the freight of your cargo come` : `The fare${this.company().length ? 's of your party come' : ' is'}`} to ${moneyWords(fare + freight)}, and you have not got it.`;
      inv.pay(fare + freight);
      a.changed();
    }
    const lots = s.cargo.load(fromId);
    const to = this.node(p.to)!;
    // The wait at the docks till it sails.
    const wait = Math.max(0, p.sails - s.game.time);
    if (wait > 0) {
      s.say(`You wait ${land ? 'at the market for the caravan to leave' : `at the docks for the ${VESSEL[p.kind]} to sail`}${wait >= 3600 ? ` (${wait < 86400 ? `${Math.round(wait / 3600)} hours` : `${Math.round(wait / 86400)} days`})` : ''}.`);
      this.pass(Math.ceil(wait / 3600), 'rest', false);
    }
    const river = p.kind === 'river' ? this.rivers.get(from.id)?.find((l) => l.to === to.id) : undefined;
    const course = river ? { pts: river.pts, km: river.km } : this.courses.get(`${land ? 'land:' : ''}${from.id}>${to.id}`) ?? { pts: [[from.lon, from.lat], [to.lon, to.lat]] as LL[], km: p.km };
    const cum = [0];
    for (let k = 1; k < course.pts.length; k++) cum.push(cum[k - 1] + kmBetween(course.pts[k - 1][0], course.pts[k - 1][1], course.pts[k][0], course.pts[k][1]));
    this.v = {
      from: from.id, fromName: from.name, to: to.id, toName: to.name, kind: p.kind, cls, km: p.km, done: 0, hours: p.hours,
      a: [from.lon, from.lat], b: [to.lon, to.lat], pay: 0, event: null, seed: hashString(`${s.o.settings.seed}#voyage#${from.id}>${to.id}#${Math.floor(s.game.time / 86400)}`),
      path: course.pts, cum, base: p.hours, moved: 0, hold: 0, stops: p.kind === 'ship' ? this.stopsOn(course.pts, cum, p.hours, from.id, to.id) : [],
    };
    const how = land ? (cls === 'crew' ? 'hired as a guard' : cls === 'cabin' ? 'riding in a wagon' : 'walking with the wagons') : cls === 'crew' ? 'signed on as a hand' : cls === 'cabin' ? 'in a cabin' : 'on deck';
    const party = this.company();
    if (party.length) this.v.party = party;
    const with_ = party.length ? ` with ${listOf(party)}` : '';
    if (lots) s.say(land ? `Your cargo is loaded onto a wagon (${lots === 1 ? 'a lot' : `${lots} lots`}, ${moneyWords(freight)} in freight).` : `Your cargo goes into the hold (${lots === 1 ? 'a lot' : `${lots} lots`}, ${moneyWords(freight)} in freight).`);
    const paidWords = fare > 0 ? `, for ${moneyWords(fare)}${party.length ? ' in fares' : ''}` : '';
    s.say(land ? `You join the caravan for ${to.name}${with_}, ${how}${paidWords}. The wagons creak out of the town.` : `You go aboard the ${VESSEL[p.kind]} for ${to.name}${with_}, ${how}${paidWords}. She casts off.`);
    s.travel.stop();
    // (Out to sea on the travel map, without taking to any road.)
    s.toTravelAt(this.v.a[0], this.v.a[1], { quiet: true });
    return null;
  }

  /**
   * The ports a course passes close by (within STOP_KM), where the ship puts in for water and stores
   * (from play, 16 December 2026): by the hours of sailing to them, none too near the ends or another.
   */
  private stopsOn(pts: LL[], cum: number[], hours: number, from: string, to: string): NonNullable<VoyageData['stops']> {
    const nodes = this.s.markets.nodes ?? [], total = cum[cum.length - 1] || 1, found: { at: number; id: string; name: string }[] = [];
    for (const n of nodes) {
      if (!n.port || n.id === from || n.id === to) continue;
      let best = Infinity, along = 0;
      for (let k = 0; k + 1 < pts.length; k++) {
        const [ax, ay] = pts[k], [bx, by] = pts[k + 1], cl = Math.cos((n.lat * Math.PI) / 180);
        const vx = (bx - ax) * cl, vy = by - ay, px = (n.lon - ax) * cl, py = n.lat - ay, l2 = vx * vx + vy * vy;
        const t = l2 > 0 ? Math.max(0, Math.min(1, (px * vx + py * vy) / l2)) : 0;
        const d = Math.hypot(px - vx * t, py - vy * t) * 111.2;
        if (d < best) {
          best = d;
          along = cum[k] + (cum[k + 1] - cum[k]) * t;
        }
      }
      if (best <= STOP_KM) found.push({ at: Math.round((along / total) * hours), id: n.id, name: n.name });
    }
    const out: NonNullable<VoyageData['stops']> = [];
    for (const st of found.sort((x, y) => x.at - y.at)) {
      if (st.at < STOP_FROM_END_H || st.at > hours - STOP_FROM_END_H) continue;
      if (out.length && st.at - out[out.length - 1].at < STOP_APART_H) continue;
      out.push(st);
    }
    return out;
  }

  /** Where the ship is now on her course (lon/lat): along it by the hours she has made way. */
  at(): [number, number] {
    const v = this.v!;
    const f = Math.min(1, (v.moved ?? v.done) / Math.max(1, v.base ?? v.hours));
    const pts = v.path ?? [v.a, v.b], cum = v.cum ?? [0, 1], d = f * cum[cum.length - 1];
    let k = 0;
    while (k + 2 < cum.length && cum[k + 1] < d) k++;
    const seg = cum[k + 1] - cum[k], t = seg > 0 ? Math.max(0, Math.min(1, (d - cum[k]) / seg)) : 0;
    return [pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t];
  }

  /** A port on the way (a stop) reached by the hours made way, not yet put in at. */
  private stopDue(): NonNullable<VoyageData['stops']>[number] | undefined {
    const v = this.v!;
    return v.stops?.find((st) => !st.made && (v.moved ?? 0) >= st.at);
  }

  /** A random number of the voyage's own, by the day (the same voyage the same each time). */
  private rnd(salt: number): () => number {
    const v = this.v!;
    return mulberry32(v.seed ^ Math.imul(Math.floor(v.done / 24) + 1, 0x9e3779b1) ^ salt);
  }

  /**
   * Hours aboard, one at a time with the world going on: the ship's meals and water (for a cabin and
   * the crew; on deck, one's own food), the night's sleep (a bunk better than the deck), and the
   * crew's watches.
   */
  private pass(hours: number, by: 'rest' | 'work', aboard = true): void {
    const g = this.s.game, cls = this.v?.cls;
    const fed = (aboard || !!this.v?.lying) && (cls === 'cabin' || cls === 'crew');
    for (let h = 0; h < hours; h++) {
      g.time += 3600;
      const hour = Math.floor((g.time % 86400) / 3600);
      const asleep = hour >= 22 || hour < 6;
      const caravan = this.v?.kind === 'caravan';
      g.sleepQuality = caravan ? (cls === 'cabin' ? 0.7 : cls === 'crew' ? 0.5 : 0.45) : cls === 'cabin' ? 0.85 : cls === 'crew' ? 0.6 : 0.45;
      g.activity = asleep ? 'sleep' : by === 'work' && hour >= 8 && hour < 16 ? 'work' : 'rest';
      // Water as it is wanted, awake (the ship's cask; a town's well while waiting at the docks):
      // from play, 16 December 2026, a hand at the ropes died of thirst on a few cups a day.
      this.table(hour, asleep, fed);
      if (aboard && this.v) {
        const v = this.v;
        this.makeWay(v);
        // The ship along her lane on the travel map, and the sea and coasts seen from her deck mapped.
        this.s.travel.placeAt(...this.at());
        g.discovery.reveal(g.px, g.py, v.kind === 'caravan' ? ROAD_SIGHT_M : SEA_SIGHT_M);
        this.s.survey.from(g.px, g.py, v.kind === 'caravan' ? ROAD_SIGHT_M : SEA_SIGHT_M, 60);
        if (this.putsIn(v)) return;
      }
      g.updateHud();
      if (this.s.state.dead) return;
    }
  }

  /** The water cask, and a meal at its hour: the ship's, for those she feeds (the wanderer's company with them, in a cabin), or one's own. */
  private table(hour: number, asleep: boolean, fed: boolean): boolean {
    const n = this.s.needs();
    if (n && !asleep) n.drink(Math.min(0.4, n.room().litres));
    if (!n || !MEAL_HOURS.includes(hour)) return false;
    // (Of one's own, from her stores: game/water/crew.ts.)
    const own = this.s.ships.aboard(), pot = !own || (own.food ?? 0) > 0 || !!this.s.ships.port();
    if (fed && pot) {
      n.eat(MEAL_KCAL, 0.2);
      if (this.v?.cls === 'cabin') for (const c of this.s.company.following()) c.hunger = 0;
      return true;
    }
    if (n.bars().hunger < 0.6 && this.hasFood()) this.s.body.eatSomething();
    return false;
  }

  /** An hour of the voyage: lying still (becalmed, driven off course, in port), or making way along her course. */
  private makeWay(v: VoyageData): void {
    v.done++;
    v.leg = (v.leg ?? 0) + 1;
    if ((v.hold ?? 0) > 0) v.hold = (v.hold ?? 0) - 1;
    else v.moved = (v.moved ?? v.done - 1) + 1;
  }

  /** A port on the way: she puts in. */
  private putsIn(v: VoyageData): boolean {
    const st = this.stopDue();
    if (!st || v.event) return false;
    v.event = {
      kind: 'port', text: `The ship puts in at ${st.name} for water and stores, to sail again on the next morning's tide.`,
      options: [{ id: 'stay', label: 'Stay aboard: she sails on in the morning' }, { id: 'ashore', label: `Go ashore at ${st.name}, and leave the voyage here` }],
    };
    return true;
  }

  /** An hour gone by with the wanderer on deck (game/water/deck.ts): the ship makes way, meals come round, and the day's end brings what it brings. Returns what is to be said. */
  hourAboard(t: number): string {
    const v = this.v, hour = Math.floor((t % 86400) / 3600), said: string[] = [];
    if (!v || v.event || (!v.lying && v.done >= v.hours)) return '';
    if (this.table(hour, this.s.game.activity === 'sleep', v.cls !== 'deck')) said.push(hour < 11 ? 'The bell goes for breakfast: biscuit, and something hot.' : hour < 16 ? 'The bell goes for dinner.' : 'The bell goes for supper.');
    if (v.lying) return said.join(' ');
    this.makeWay(v);
    const p = this.s.travel.frame.fromLL(...this.at());
    this.s.game.discovery.reveal(Math.floor(p[0] / TILE_M), Math.floor(-p[1] / TILE_M), SEA_SIGHT_M);
    this.s.survey.from(Math.floor(p[0] / TILE_M), Math.floor(-p[1] / TILE_M), SEA_SIGHT_M, 60);
    if (!this.putsIn(v) && this.hoursLeftToday() <= 0) said.push(this.endDay().text ?? '');
    return said.filter(Boolean).join(' ');
  }

  /** What is said among those aboard (the deck's talk). */
  gossip(r: () => number): string {
    return this.word(r);
  }

  private hasFood(): boolean {
    return (this.s.player?.get(Inventory)?.d.items ?? []).some((i) => (defOf(i).food?.kcal ?? 0) > 0 && !defOf(i).food?.raw);
  }

  /**
   * The next day at sea (a ferry's whole crossing): its hours gone by, and what happens in it. Returns
   * an event to be answered, words of the day, or 'landed' when the ship comes in.
   */
  nextDay(): { event?: SeaEvent; text?: string; landed?: boolean } {
    const v = this.v;
    if (!v) return { landed: true };
    if (v.event) return { event: v.event };
    if (v.hours - v.done <= 0) return { landed: true };
    while (this.hoursLeftToday() > 0 && !this.s.state.dead) this.sailHour();
    return this.endDay();
  }

  /** Hours still to sail of the day under way (0: none; its happening is due). */
  hoursLeftToday(): number {
    const v = this.v;
    if (!v || v.event || v.lying) return 0;
    const day = Math.min(24, v.hours - v.done + (v.leg ?? 0));
    return Math.max(0, day - (v.leg ?? 0));
  }

  /** An hour at sea (screens/voyage.ts sails a day an hour at a time, the ship seen to move). */
  sailHour(): void {
    const v = this.v;
    if (!v || this.hoursLeftToday() <= 0) return;
    this.pass(1, v.cls === 'crew' ? 'work' : 'rest');
  }

  /** The end of a day at sea (all its hours sailed): what happened in it. */
  endDay(): { event?: SeaEvent; text?: string; landed?: boolean } {
    const v = this.v;
    if (!v) return { landed: true };
    if (v.event) return { event: v.event };
    if (this.hoursLeftToday() > 0) return {};
    if (!v.leg) return v.hours - v.done <= 0 ? { landed: true } : {};
    v.leg = 0;
    this.s.ships.day();
    if (this.s.state.dead) return { text: '' };
    // (One's own crew have had enough: game/water/crew.ts.)
    const risen = (v as VoyageData).event;
    if (risen) return { event: risen, text: '' };
    const parts: string[] = [];
    if (v.kind === 'caravan') {
      if (v.cls === 'crew') parts.push(this.guardDay());
      const r0 = this.rnd(1);
      const ev0 = this.happen(this.roadPick(r0), r0);
      if (typeof ev0 === 'string') parts.push(ev0);
      else {
        v.event = ev0;
        return { event: ev0, text: parts.filter(Boolean).join(' ') };
      }
      return { text: parts.filter(Boolean).join(' ') };
    }
    if (v.cls === 'crew') parts.push(this.crewDay());
    // A ferry's crossing is quiet; a ship's day may bring anything.
    const r = this.rnd(1);
    // A ferry's crossing is quiet; on a river now and then a sandbar, and the talk aboard.
    const roll = r();
    if (v.kind === 'river' && roll < 0.12) {
      v.hours += 6;
      v.hold = (v.hold ?? 0) + 6;
      parts.push('The boat runs onto a sandbar, and the crew are half a day poling and hauling her off.');
      return { text: parts.join(' ') };
    }
    // (Aboard one's own, other ships are met with: game/water/piracy.ts.)
    const sail = this.s.piracy.sight(this.rnd(5));
    if (sail) {
      v.event = sail;
      return { event: sail, text: parts.filter(Boolean).join(' ') };
    }
    const kind = v.kind !== 'ship' ? (roll < 0.3 ? 'word' : 'fair') : this.pick(r, this.sickAboard().length > 0);
    const ev = this.happen(kind, r);
    if (typeof ev === 'string') parts.push(ev);
    else {
      v.event = ev;
      return { event: ev, text: parts.filter(Boolean).join(' ') };
    }
    return { text: parts.filter(Boolean).join(' ') };
  }

  /** A day's happening; a ship out of a port with a sickness about it is likelier to carry it (water.md, W5). */
  private pick(r: () => number, sick = false): SeaEventKind {
    // Fair winds prayed for and granted (docs/design/religion.md, R2: game/faith/devotion.ts): a kindly day.
    if (this.s.player?.get(Devotion)?.has('winds', this.s.game.time)) return r() < 0.7 ? 'fair' : 'word';
    // (The likelier in the waters of a captain with a name: game/water/rovers.ts.)
    const near = this.s.rovers.danger(...this.at());
    const odds = DAY_ODDS.map(([k, w]) => [k, k === 'sickness' && sick ? w + 24 : k === 'pirates' ? w * near : w] as const);
    const total = odds.reduce((t, [, w]) => t + w, 0);
    let x = r() * total;
    for (const [k, w] of odds) if ((x -= w) < 0) return k;
    return 'fair';
  }

  /** The sicknesses going about the port the ship sailed from (game/sickness/epidemics.ts), which may have come aboard. */
  private sickAboard(): string[] {
    const v = this.v;
    return v ? this.s.epidemics.outbreaksIn(v.from).filter((id) => ILLNESS_BY_ID.has(id)) : [];
  }

  /** A caravan's day on the road: by the odds, and the danger of the country about (bandits on the roads, predators). */
  private roadPick(r: () => number): SeaEventKind {
    const [lon, lat] = this.at(), mk = this.s.markets;
    const bad = mk.banditsNear(lon, lat);
    const beasts = this.predators().length > 0;
    const odds: [SeaEventKind, number][] = [...ROAD_ODDS, ['bandits', bad ? BANDITS_W.bad : BANDITS_W.quiet], ['beasts', beasts ? BEASTS_W.bad : BEASTS_W.quiet]];
    const total = odds.reduce((tt, [, w]) => tt + w, 0);
    let x = r() * total;
    for (const [k, w] of odds) if ((x -= w) < 0) return k;
    return 'fair';
  }

  /** The predators and monsters of the country about (its beasts), that may come at a caravan. */
  predators(): Species[] {
    return (this.s.quests.countryOf(this.s.quests.hereKey().key)?.beasts ?? []).map((b) => SPECIES_BY_ID.get(b.id)).filter((sp): sp is Species => !!sp && (!!sp.monster || (sp.diet === 'predator' && (sp.size === 'medium' || sp.size === 'large' || sp.size === 'huge'))));
  }

  /** The beast a caravan meets: a predator of the country about (a pack, or one great one), or a monster; else wolves. */
  beastFor(r: () => number): Species | undefined {
    const list = this.predators();
    return list.length ? list[Math.floor(r() * list.length) % list.length] : SPECIES_BY_ID.get('wolf');
  }

  /** A guard's day: the watches kept (Perception, else Survival), and the pay for it. */
  private guardDay(): string {
    const a = this.s.player!, v = this.v!;
    // A day's pay for a day's guarding; only a watch slept through (a fumble) is docked.
    const c = check(a, a.get(Skills)?.level('perception') ? 'perception' : 'survival', { difficulty: DC.easy, now: this.s.game.time });
    if (c.grade !== 'fumble') {
      v.pay++;
      return c.ok ? 'You keep your watches along the wagons, and by night at the fire.' : 'A long day walking beside the wagons, eyes on the treeline.';
    }
    return 'You nod off on watch; the caravan master docks the day\'s pay.';
  }

  /** A crew's day: the work done (Sailing, else Athletics), and the pay for it. */
  private crewDay(): string {
    const a = this.s.player!, v = this.v!;
    const skill = a.get(Skills)?.level('sailing') ? 'sailing' : 'athletics';
    const c = check(a, skill, { difficulty: DC.easy, now: this.s.game.time });
    if (c.ok) {
      v.pay++;
      return c.grade === 'fine' ? 'You work your watches well; the mate nods at you.' : 'You haul and scrub through your watches.';
    }
    return c.grade === 'fumble' ? 'You make a mess of a rope, and the mate docks the day\'s pay.' : 'You are slow at the ropes; the mate docks the day\'s pay.';
  }

  /** What happens: words, or an event to be answered. */
  private happen(kind: SeaEventKind, r: () => number): string | SeaEvent {
    const x = this.happening(kind, r);
    return typeof x === 'string' ? this.mine(x) : { ...x, text: this.mine(x.text), options: x.options.map((o) => ({ ...o, label: this.mine(o.label) })) };
  }
  private happening(kind: SeaEventKind, r: () => number): string | SeaEvent {
    const v = this.v!;
    switch (kind) {
      case 'fair':
        if (v.kind === 'caravan') return ['Good going: the road is dry and the oxen strong.', 'Fields and woods roll by; a shepherd waves from a hillside.', "A long dusty day on the road, and a fire and stew at the day's end."][Math.floor(r() * 3)];
        if (v.kind === 'river') return ['The banks go slowly by: fields, a mill, a ferry crossing.', 'Herons stand in the shallows; the boatmen sing at the oars.', 'A long quiet day on the river.'][Math.floor(r() * 3)];
        return v.kind === 'ferry' ? '' : ['A fair wind: the ship makes good way.', 'A long day of grey sea and gulls.', 'Land is sighted off the beam, and lost again by evening.'][Math.floor(r() * 3)];
      case 'calm':
        v.hours += 24;
        v.hold = (v.hold ?? 0) + 24;
        return 'The wind drops away; the ship lies becalmed all day, her sails hanging. A day lost.';
      case 'word':
        return this.word(r);
      case 'port':
      case 'mutiny':
      case 'sail':
        return '';
      case 'storm':
        return v.cls === 'crew'
          ? { kind, text: 'A storm comes up out of the west. All hands are called to shorten sail.', options: [{ id: 'help', label: 'Go up to the yards with the crew' }] }
          : { kind, text: 'A storm comes up out of the west; the ship heels and pitches, and the crew run to shorten sail.', options: [{ id: 'help', label: 'Help work the ship (Sailing)' }, { id: 'below', label: 'Stay below and ride it out' }] };
      case 'pirates': {
        if (v.own) return this.s.piracy.hunted('pirate', r);
        const by = this.s.piracy.comers(r);
        v.comers = by.captain;
        return { kind, text: `A low ship with a dark sail has been closing on you since dawn: pirates.${by.text} The master hands out what arms there are.`, options: [{ id: 'fight', label: 'Stand and fight them off' }, { id: 'hide', label: 'Hide yourself and your purse below (Sneak)' }, { id: 'pay', label: 'Let the master buy them off: pay your share' }] };
      }
      case 'sickness':
        return { kind, text: `A sickness is going through the ship: ${this.sicknessName()}. Two lie groaning below already.`, options: [{ id: 'nurse', label: 'Help nurse the sick (Medicine)' }, { id: 'away', label: 'Keep away from them, up on deck' }] };
      case 'bandits':
        return v.cls === 'crew'
          ? { kind, text: 'Riders come out of the trees on both sides of the road, masks over their faces: highwaymen. The caravan master shouts for the guards.', options: [{ id: 'stand', label: 'Stand and fight with the guards' }, { id: 'desert', label: 'Run, and leave the caravan to them' }] }
          : { kind, text: 'Riders come out of the trees on both sides of the road, masks over their faces: highwaymen. The drovers draw the wagons together.', options: [{ id: 'stand', label: 'Stand and fight beside the guards' }, { id: 'hide', label: 'Hide yourself and your purse in a wagon (Sneak)' }, { id: 'pay', label: 'Let the caravan master buy them off: pay your share' }] };
      case 'beasts': {
        const sp = this.beastFor(r);
        const what = sp ? (sp.group[1] > 1 ? `a pack of ${sp.plural}` : `${an(sp.name)}`) : 'beasts';
        return v.cls === 'crew'
          ? { kind, text: `The oxen bellow and pull at their traces: ${what} comes at the caravan out of the dusk.`, options: [{ id: 'stand', label: 'Stand and fight with the guards' }, { id: 'desert', label: 'Run, and leave the caravan to it' }] }
          : { kind, text: `The oxen bellow and pull at their traces: ${what} comes at the caravan out of the dusk.`, options: [{ id: 'stand', label: 'Stand and fight beside the guards' }, { id: 'wagon', label: 'Climb into a wagon and keep out of it' }] };
      }
      case 'wheel':
        return { kind, text: 'A wagon lurches and drops: its axle has cracked. The drovers swear and unload it.', options: [{ id: 'mend', label: 'Help mend it (Carpentry)' }, { id: 'wait', label: 'Wait while the drovers see to it' }] };
      case 'mud':
        v.hours += 12;
        v.hold = (v.hold ?? 0) + 12;
        return 'Rain in the night has turned the road to mud; the wagons sink to the axles, and half the day is spent dragging them out.';
      case 'toll': {
        if (v.cls === 'crew') return "A lord's men keep a toll gate on the road; the caravan master pays for the caravan, and its guards.";
        const c = 2 + Math.floor(r() * 5), inv = this.s.player?.get(Inventory);
        const paid = Math.min(c, inv?.money() ?? 0);
        if (paid) inv?.pay(paid);
        return `A lord's men keep a toll gate on the road; each who goes through pays${paid ? `: ${moneyWords(paid)} from your purse` : ', and you have nothing to pay; they wave you through with a curse'}.`;
      }
      case 'overboard': {
        // (Of one's own crew, it is one of them.)
        const own = this.s.ships.aboard(), who = own ? this.s.ships.crew.overboard(own, r) : undefined;
        if (own && !who) return 'A long day of grey sea and gulls.';
        return { kind, ...(who ? { who: who.p.id } : {}), text: `A cry of "Man overboard!": ${who?.p.given ?? 'a young sailor'} has gone over the side, and is struggling in the swell.`, options: [{ id: 'dive', label: 'Dive in after him (Swimming)' }, { id: 'line', label: 'Throw him a line (Athletics)' }, { id: 'leave', label: 'Leave it to the crew' }] };
      }
    }
  }

  /** A fellow passenger's word: what sells well at the port ahead, or the talk of the ports. */
  private word(r: () => number): string {
    const v = this.v!, mk = this.s.markets, from = mk.at(v.from), to = mk.at(v.to);
    if (from && to && r() < 0.7) {
      let best = -1, ratio = 1.25;
      for (let k = 0; k < GOODS.length; k++) {
        const a = mk.silverFactor(from, k), b = mk.silverFactor(to, k);
        if (a > 0 && b > 0 && b / a > ratio) {
          ratio = b / a;
          best = k;
        }
      }
      if (best >= 0) return `A merchant ${v.kind === 'caravan' ? 'of the caravan' : 'aboard'} tells you, over a cup, that ${GOODS[best].name} fetches a good price in ${v.toName}: better than in ${v.fromName} by half again or more.`;
    }
    if (v.kind === 'caravan') {
      const road = [
        `A drover says the road beyond ${v.toName} is bad with robbers this year, and the guards are well paid for it.`,
        'The caravan master grumbles that the tolls go up every year, and the roads are no better for it.',
        `A pedlar riding with the wagons swears the inns of ${v.toName} water their ale.`,
        'Around the fire at night the guards tell of a caravan that went into the hills and never came out.',
      ];
      return road[Math.floor(r() * road.length)];
    }
    const talk = v.own ? [`A sailor tells of a sea-serpent seen off the coast beyond ${v.toName}, longer than the ship.`, `The harbour master of ${v.toName} can be bought, they say, if one knows how.`, 'Somebody has seen a light under the water, two nights running. Nobody else has, and nobody has told him so.'] : [
      `A sailor tells of a sea-serpent seen off the coast beyond ${v.toName}, longer than the ship.`,
      `An old passenger says the harbour master of ${v.toName} can be bought, if one knows how.`,
      'The cook says the master is behind with the crew\'s pay, and there is grumbling below.',
      `A pilgrim aboard is bound for the temples of ${v.toName}, and talks of nothing else.`,
    ];
    return talk[Math.floor(r() * talk.length)];
  }

  /** A lot of one's cargo spoilt by sea-water in the hold, half the time (game/economy/cargo.ts): the telling. */
  private spoiled(r: () => number): string {
    if (r() >= 0.5) return '';
    const lost = this.s.cargo.lose(0.25, r);
    return lost ? ` The sea has got into the hold: ${lost} of your cargo spoilt.` : '';
  }

  /** Half of one's cargo carried off by the pirates (game/economy/cargo.ts): the telling. */
  private plundered(r: () => number): string {
    const lost = this.s.cargo.lose(0.5, r);
    return lost ? ` They break open the hold, and carry off ${lost} of your cargo.` : '';
  }

  /** The sickness aboard, by name: what is going about the port she sailed from, else the flux. */
  private sicknessName(): string {
    const id = this.sickAboard()[0];
    return (id && ILLNESS_BY_ID.get(id)?.name) || 'the flux';
  }

  /** Answers the event at sea: what came of it. */
  answer(id: string): string {
    const v = this.v, a = this.s.player;
    if (!v?.event || !a) return '';
    const ev = v.event, now = this.s.game.time, inv = a.get(Inventory), h = a.get(Health), n = a.get(Needs);
    const r = this.rnd(2);
    v.event = null;
    const own = this.s.ships.aboard(), crew = this.s.ships.crew;
    if (ev.kind === 'mutiny') {
      const said = crew.answer(id);
      a.changed();
      return said;
    }
    if (ev.kind === 'sail') {
      const said = this.s.piracy.answer(id);
      a.changed();
      return said;
    }
    let out = '';
    const rob = (share: number) => {
      const c = Math.round((inv?.money() ?? 0) * share);
      if (c > 0) inv?.pay(c);
      return c;
    };
    switch (ev.kind) {
      case 'storm': {
        if (r() < 0.5) {
          v.hours += 24;
          v.hold = (v.hold ?? 0) + 24;
        }
        if (id === 'below') {
          if (n) {
            n.d.stomachKcal = 0;
            n.d.stomachL = 0;
          }
          out = 'You wedge yourself in below among the cargo, and are sick, and sick again, until it blows itself out.';
          out += this.spoiled(r) + this.s.ships.storm(false, r);
          break;
        }
        const skill = a.get(Skills)?.level('sailing') ? 'sailing' : 'athletics';
        const c = check(a, skill, { difficulty: DC.routine, now });
        if (c.ok) {
          if (v.cls === 'crew') v.pay += 2;
          out = 'You haul with the crew through the worst of it. When it has blown over, the master thanks you himself.';
        } else {
          h?.hurt({ kind: 'bruise', sev: c.grade === 'fumble' ? 4 + r() * 2 : 2 + r() * 2, cause: 'being thrown against the rail in a storm', now });
          out = c.grade === 'fumble' ? 'A sea comes over the side and flings you against the rail. You are hurt.' : 'You lose your footing on the heaving deck and are thrown against the rail.';
        }
        out += v.hours > v.done + 24 ? ' The storm has driven the ship off her course: a day lost.' : '';
        if (!c.ok) out += this.spoiled(r);
        out += this.s.ships.storm(c.ok, r);
        break;
      }
      case 'pirates': {
        if (id === 'pay') {
          const money = inv?.money() ?? 0, c = Math.min(money, Math.max(5, Math.round(money * 0.2)));
          if (c > 0) inv?.pay(c);
          out = c > 0 ? `The master parleys, and the pirates take a share of every purse: you give up ${moneyWords(c)}. They sheer off.` : 'You have nothing to give; the pirates take what the ship carries, and sheer off.';
          break;
        }
        if (id === 'hide') {
          const c = check(a, 'sneak', { difficulty: DC.routine, now });
          if (c.ok) out = 'You lie hidden among the bales while they rummage through the ship. They miss you, and your purse.';
          else out = `They find you behind the bales, and take your purse: ${moneyWords(rob(0.5))}.${this.plundered(r)}`;
          break;
        }
        // Fought on deck, where they come over the rail (game/water/boarding.ts).
        v.board = { foes: [], began: now, crew: 0, ...(v.comers ? { captain: v.comers } : {}) };
        v.comers = undefined;
        out = 'You take up your arms, and go up on deck with the crew.';
        break;
      }
      case 'sickness': {
        const ill = a.get(Illness), what = this.sickAboard()[0] ?? 'flux';
        if (id === 'nurse') {
          const c = check(a, 'medicine', { difficulty: DC.routine, now });
          const caught = ill?.expose(what, c.ok ? 0.1 : 0.4, 'the ship', now, r());
          out = (c.ok ? 'You keep the sick clean and give them water; none of them dies.' : 'You do what you can for the sick, which is little.') + (caught ? ` By evening you feel ${this.sicknessName()} coming on you too.` : '');
        } else {
          const caught = ill?.expose(what, 0.15, 'the ship', now, r());
          out = 'You keep to the deck, away from the sick.' + (caught ? ` It does not help: by evening you feel ${this.sicknessName()} coming on you too.` : '');
        }
        if (own) out += crew.sick(own, id === 'nurse', r);
        break;
      }
      case 'overboard': {
        const fate = (saved: boolean) => {
          if (own && ev.who) crew.fished(own, ev.who, saved);
        };
        if (id === 'leave') {
          const saved = r() < 0.5;
          fate(saved);
          out = saved ? 'The crew get a boat down and pull him out, half drowned.' : 'The crew are too slow. He goes under, and does not come up.';
          break;
        }
        if (id === 'line') {
          const c = check(a, 'athletics', { difficulty: DC.easy, now });
          fate(c.ok);
          out = c.ok ? 'Your line falls across him; he clings to it, and you haul him in. The crew slap your back.' : 'Your line falls short, and short again; by the time the boat is down he is gone.';
          break;
        }
        const c = check(a, 'swimming', { difficulty: DC.hard, now });
        fate(c.ok);
        if (c.ok) {
          const reward = 10;
          if (!v.own) inv?.earn(reward);
          out = `You go over the side and bring him back to the ship's boat. ${v.own ? 'It is not what masters do,' : `The master gives you ${moneyWords(reward)},`} and the crew will not let you buy a drink for the rest of the voyage.`;
        } else {
          h?.choke(c.grade === 'fumble' ? 0.45 : 0.25);
          out = c.grade === 'fumble' ? 'The swell takes you both; they haul you out with a boathook, half drowned. He is lost.' : 'You reach him, but cannot hold him; you are hauled out, coughing up the sea.';
        }
        break;
      }
      case 'bandits':
      case 'beasts': {
        if (id === 'stand') {
          // Fought on the local map (game/economy/caravan-fight.ts): the window put away till it is over.
          v.battle = { kind: ev.kind, foes: [], folk: [], wagons: [], at: [0, 0], began: now };
          out = ev.kind === 'bandits' ? 'You take up your arms and go to stand with the guards by the wagons.' : 'You take up your arms and go out to meet it with the guards.';
          break;
        }
        if (id === 'desert') {
          // A guard who runs: the caravan goes on without them, and their pay with it.
          const at = this.at();
          this.v = null;
          this.s.toTravelAt(at[0], at[1], { quiet: true });
          out = 'You run, and do not stop till the shouting is far behind. The caravan, and your pay, are gone.';
          break;
        }
        if (id === 'pay') {
          const money = inv?.money() ?? 0, c = Math.min(money, Math.max(5, Math.round(money * 0.2)));
          if (c > 0) inv?.pay(c);
          out = c > 0 ? `The caravan master parleys, and the highwaymen take a share of every purse: you give up ${moneyWords(c)}. They ride off with a wagon's goods besides.` : "You have nothing to give; they take a wagon's goods, and ride off.";
          out += this.plundered(r);
          break;
        }
        if (id === 'hide') {
          const c = check(a, 'sneak', { difficulty: DC.routine, now });
          out = c.ok ? 'You lie hidden under the sacking in a wagon while they go through the caravan. They miss you, and your purse.' : `They drag the sacking off you, and take your purse: ${moneyWords(rob(0.5))}.${this.plundered(r)}`;
          break;
        }
        // In a wagon, out of the beasts' way: the guards drive them off, a drover or an ox lost.
        out = r() < 0.5 ? 'You keep in the wagon while the guards drive them off with fire and spears; an ox is lost.' : 'You keep in the wagon, listening to the screams, until the guards drive them off. A drover is badly mauled.';
        break;
      }
      case 'wheel': {
        if (id === 'mend') {
          const c = check(a, 'carpentry', { difficulty: DC.routine, now });
          if (c.ok) {
            if (v.cls === 'crew') v.pay++;
            out = 'You and a drover splint the axle with a sapling and rope; the wagon rolls again by noon. The caravan master nods to you.';
            break;
          }
        }
        v.hours += 12;
        v.hold = (v.hold ?? 0) + 12;
        out = 'The drovers cut and fit a new axle-tree; half the day is lost.';
        break;
      }
      case 'port': {
        const st = v.stops?.find((x) => !x.made && (v.moved ?? 0) >= x.at);
        if (st) st.made = true;
        if (id === 'ashore' && st) {
          v.leaveAt = st.id;
          out = `You take your things and go ashore at ${st.name}.`;
        } else {
          v.hours += STOP_H;
          v.hold = (v.hold ?? 0) + STOP_H;
          out = 'The water casks are filled and fresh stores come aboard; you sleep aboard in harbour.';
        }
        break;
      }
      default:
        break;
    }
    a.changed();
    return this.mine(out);
  }

  /** The ship comes in: the voyage over (crew paid off). Returns the port, or null. */
  land(): { id: string; name: string; lon: number; lat: number } | null {
    const v = this.v;
    if (!v || v.event) return null;
    // Left at a port on the way (the fare not given back).
    if (v.leaveAt) {
      const n = this.node(v.leaveAt);
      this.v = null;
      // (Her cargo of one's own goes ashore with one: game/economy/cargo.ts.)
      if (this.s.cargo.land(v.leaveAt)) this.s.say(v.kind === 'caravan' ? 'Your cargo is unloaded at the market, and into a warehouse.' : 'Your cargo is swung up out of the hold onto the quay, and into the warehouse.');
      if (v.cls === 'crew' && v.pay > 0) this.s.player?.get(Inventory)?.earn(v.pay * CREW_PAY);
      this.s.player?.changed();
      this.s.say(`You leave the ship at ${n?.name ?? 'the port'}${v.cls === 'crew' && v.pay ? `, paid off for your days: ${moneyWords(v.pay * CREW_PAY)}` : ''}.`);
      return n ? { id: n.id, name: n.name, lon: n.lon, lat: n.lat } : null;
    }
    if (v.done < v.hours) return null;
    this.v = null;
    const caravan = v.kind === 'caravan', pay = v.pay * (caravan ? GUARD_PAY : CREW_PAY);
    if (this.s.cargo.land(v.to)) this.s.say(caravan ? 'Your cargo is unloaded at the market, and into a warehouse.' : 'Your cargo is swung up out of the hold onto the quay, and into the warehouse.');
    const inv = this.s.player?.get(Inventory);
    if (v.cls === 'crew' && v.pay > 0) {
      inv?.earn(pay);
      this.s.player?.changed();
    }
    this.s.say(caravan ? `The caravan rolls into ${v.toName}, and you leave it at the market.${v.cls === 'crew' && v.pay ? ` The caravan master pays you off: ${moneyWords(pay)}.` : ''}` : `The ${VESSEL[v.kind]} comes in to ${v.toName}, and you go ashore at the docks.${v.cls === 'crew' && v.pay ? ` The master pays you off: ${moneyWords(pay)}.` : ''}`);
    return { id: v.to, name: v.toName, lon: v.b[0], lat: v.b[1] };
  }

  export(): VoyageData | null {
    return this.v;
  }

  import(d: VoyageData | null | undefined): void {
    this.v = d ?? null;
  }
}

/** A list in words: "Ada", "Ada and Tam", "Ada, Tam and Wyn". */
function listOf(xs: string[]): string {
  return xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}
