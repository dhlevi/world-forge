/**
 * The world worker's plain requests (architecture review, 18 December 2026): each a kind, what it is
 * asked with and what it answers, in one table. A new one is a row here and a handler in
 * worker/game.worker.ts (`ANSWERS`); the game asks it by `WorkerClient.request` (a session part by
 * `SessionWorld.request`), with no new message types or client method needed.
 *
 * The worker's other messages (making the world, starting a game, chunks, map tiles, routes, the
 * people and animals about, a town's places and plan) stay in protocol.ts: they carry state,
 * transfer images or need a chunk's care.
 */
import type { TradeSnapshot } from './trade';
import type { FaithView } from './faith-view';
import type { Hazards } from './hazards';
import type { PrisonCells, PrisonPlace } from './prison';
import type { Followed, WaysHere } from '@worldforge/core/local/way-net';
import type { RouteStep } from './protocol';
import type { DeepAtlas, DeepWayHit, LocalPlant, LoreDoc, LoreKind, MarketNode, PlaceRoom, RealmsInfo, TownNode } from './protocol';
import type { Gives } from '../rules/village';

/** The country about a homestead (game/home/home-world.ts): the nearest settlement, and town or city, how near a road is (km; null: none within 4), whose land it is, and its people. */
export interface Homeland {
  near: { id: string; name: string; km: number } | null;
  town: { id: string; name: string; km: number } | null;
  roadKm: number | null;
  realm?: { id: string; name: string };
  region?: { id: string; name: string };
  culture: number;
  /** What the land would give a settlement (worker/land.ts), and the faith of the country. */
  gives?: Gives;
  faith?: string;
}

/** A road or track followed (game/travel/wayfaring.ts): the steps of it, where they end, and what they come to. */
export interface FollowedWay {
  steps: RouteStep[];
  at: [number, number];
  end: Followed['end'];
  last: Followed['last'];
}

/** The requests: what each is asked (`ask`) and answers (`answer`). */
export interface Requests {
  /** A lore document (worker/lore.ts). */
  lore: { ask: { kind: LoreKind; of: string; near?: { lon: number; lat: number } }; answer: LoreDoc | null };
  /** The plants of the region about a place (docs/design/alchemy.md, Stage A1): for gathering. */
  flora: { ask: { lon: number; lat: number }; answer: LocalPlant[] };
  /** The rooms of the buildings about a tile at a level. */
  rooms: { ask: { x: number; y: number; z: number | null }; answer: PlaceRoom[] };
  /** The Underworld as the travel map of the deep shows it (worker/deep.ts). */
  deepAtlas: { ask: Record<string, never>; answer: DeepAtlas | null };
  /** Where in the deep a tile at a level is (a cavern, or a tunnel's stop), for its travel map (core LocalWorld.deepWhere). */
  deepWhere: { ask: { x: number; y: number; z: number | null }; answer: { v: string } | { t: number; k: number } | null };
  /** The way into the deep at a tile, if any (a stair, a shaft, a mouth that leads to the travel map of the deep). */
  deepWay: { ask: { x: number; y: number; z: number | null }; answer: DeepWayHit | null };
  /** Where one coming by the travel map of the deep to a place of it is set down ("deep12", "deept3s2", "deepe5"). */
  deepLanding: { ask: { place: string }; answer: { x: number; y: number; z: number | null } | null };
  /** The wild game a place holds (worker/fauna.ts, gameAt). */
  game: { ask: { lon: number; lat: number; winter: boolean }; answer: { id: string; density: number }[] };
  /** The towns and cities of the world and the roads between them, for illness spreading (game/sickness/epidemics.ts). */
  towns: { ask: Record<string, never>; answer: TownNode[] };
  /** The markets of the world as the seed makes them (game/economy/markets.ts). */
  markets: { ask: Record<string, never>; answer: MarketNode[] };
  /** A ship's course between two ports on a sea lane, at the coast's detail (core gen/sea-route.ts; game/water/voyages.ts). */
  seaRoute: { ask: { from: string; to: string }; answer: { pts: [number, number][]; km: number } | null };
  /** A ship's course from anywhere to anywhere by water (a ship of one's own: game/water/ships.ts), or null. */
  seaCourse: { ask: { from: [number, number]; to: [number, number] }; answer: { pts: [number, number][]; km: number } | null };
  /** The nearest dry land to a place at sea, within so many km. */
  landfall: { ask: { lon: number; lat: number; km: number }; answer: { lon: number; lat: number; km: number; name: string } | null };
  /** The ways by river from a town on a navigable river to the others on it (worker/river-lanes.ts; game/water/voyages.ts). */
  riverLanes: { ask: { from: string }; answer: { to: string; toName: string; pts: [number, number][]; km: number; downKm: number }[] };
  /** A faith as the game shows it (worker/faith-view.ts). */
  faith: { ask: { name: string }; answer: FaithView | null };
  /** The faith of the land about a place (worker/faith-view.ts). */
  faithOfLand: { ask: { lon: number; lat: number }; answer: string | null };
  /** The wanderer's homesteads, told as a game is loaded: no homestead of the wild is laid on them (core local/steads.ts). */
  steadsAvoid: { ask: { at: [number, number][] }; answer: boolean };
  /** The roads and tracks one can follow from a place (core local/way-net.ts), or null. */
  ways: { ask: { lon: number; lat: number }; answer: WaysHere | null };
  /** One of them followed from a travel cell to the next fork or settlement, or its end. */
  followWay: { ask: { cell: [number, number]; way: string; dir: 1 | -1; from: number }; answer: FollowedWay | null };
  /** The country about a homestead of the wanderer's. */
  homeland: { ask: { x: number; y: number }; answer: Homeland };
  /** The kingdom and the region (duchy or county) a place lies in (game/travel/regions.ts). */
  polity: { ask: { lon: number; lat: number }; answer: { realm?: { id: string; name: string }; region?: { id: string; name: string } } };
  /** Floods, forest fires and ash about a place on a day (worker/hazards.ts). */
  hazards: { ask: { seed: string; lon: number; lat: number; day: number }; answer: Hazards };
  /** The realms of the land as the seed makes them (game/economy/realms.ts). */
  realms: { ask: Record<string, never>; answer: RealmsInfo };
  /** Days of trade between the markets, from a snapshot of the game's (worker/trade.ts; game/economy/markets.ts). */
  trade: { ask: { snap: TradeSnapshot }; answer: [number, Float32Array][] };
  /** Every realm's harvest as of a day (worker/trade.ts; game/economy/realms.ts). */
  harvests: { ask: { seed: string; day: number; startDoy: number }; answer: [number, number, number][] };
  /** A prison keep's cells about a tile (its prison block): the plain cells, the condemned cell, the gate (worker/prison.ts; justice.md, J2). */
  /** Whether a settlement has walls, and whether a place is within them (game/war/aftermath.ts). */
  wallsAt: { ask: { site: string; lon: number; lat: number }; answer: { walled: boolean; inside: boolean } };
  /** A resident by their id ("<building>#<household>#<member>"), as they live there. */
  resident: { ask: { id: string }; answer: import('./protocol').KnownResident | null };
  /** The cells of a prison about a place. */
  prisonCells: { ask: { x: number; y: number }; answer: PrisonCells | null };
  /** The prison a court at a place sends its long terms to (worker/prison.ts; justice.md, J3). */
  nearestPrison: { ask: { lon: number; lat: number }; answer: PrisonPlace | null };
}

export type RequestKind = keyof Requests;
export type AskOf<K extends RequestKind> = Requests[K]['ask'];
export type AnswerOf<K extends RequestKind> = Requests[K]['answer'];

/** A request as sent to the worker. */
export type RequestMessage = { [K in RequestKind]: { type: 'request'; id: number; kind: K; args: AskOf<K> } }[RequestKind];
/** Its answer. */
export interface AnswerMessage {
  type: 'answer';
  id: number;
  value: unknown;
}

/** The worker's handlers, one per request. */
export type Answers = { [K in RequestKind]: (args: AskOf<K>) => AnswerOf<K> };

/** Asks a request of the world (`WorkerClient.request`; a stub in the tests). */
export type Ask = <K extends RequestKind>(kind: K, args: AskOf<K>) => Promise<AnswerOf<K>>;
