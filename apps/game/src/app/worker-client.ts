/**
 * The game's side of the world worker (worker/game.worker.ts): requests that answer (tiles,
 * routes, areas, the catalogue, names) as promises, and the worker's own news (progress, a world
 * made, a game started, chunks, errors) as messages on the bus.
 */
import { setWorldCultures } from '@worldforge/core/names/world-cultures';
import type { RouteOptions } from '@worldforge/core/local/travel';
import type { PlaceClimate } from '../game/weather/calendar';
import type { MessageDispatcher } from '../engine/messages';
import type { WorldSettings } from '@worldforge/core/settings';
import type { TownNode, MarketNode, RealmsInfo, AnimalGroup, DeepAtlas, DeepWayHit, LocalPlant, LoreDoc, LoreKind, PlaceRoom, EndlessSite, Catalogue, ChunkData, FromWorker, Gate, LocalSite, PersonName, PlacedPerson, PlanImage, RouteStep, SiteInfo, StartSite, TieFolk, TiePlaced, ToWorker, TravelArea, ViewLayer, WorldSummary } from '../worker/protocol';
import type { TradeSnapshot } from '../worker/trade';
import type { Ask } from '../worker/requests';

/** How long a request may take before it is given up (ms): long enough for a city's illustrated plan. */
export const ASK_TIMEOUT_MS = 120_000;
/** The settlements' drawings kept: so many pixels between them (some 60 MB). */
const PLANS_PX = 16_000_000;

declare module '../engine/messages' {
  interface MessageTypes {
    'world.progress': { stage: string; pct: number };
    'world.ready': { starts: StartSite[]; summary: WorldSummary; deepStarts: StartSite[] };
    'world.started': { site: StartSite; tile: [number, number]; sites: LocalSite[]; home?: StartSite };
    'world.chunk': ChunkData;
    'world.error': { message: string };
  }
}

export type Box = { west: number; south: number; east: number; north: number };
export type RouteResult = { steps: RouteStep[] | null; partial: boolean };

export class WorkerClient {
  private worker = new Worker(new URL('../worker/game.worker.ts', import.meta.url), { type: 'module' });
  private nextId = 0;
  private waits = new Map<number, (m: FromWorker) => void>();

  constructor(private bus: MessageDispatcher) {
    this.worker.onmessage = (e: MessageEvent<FromWorker>) => this.receive(e.data);
  }

  private send(m: ToWorker): void {
    this.worker.postMessage(m);
  }

  /**
   * A request and its answer. It fails (rejects) if the worker reports an error for it, or does
   * not answer within ASK_TIMEOUT_MS, so that no caller waits for ever.
   */
  private ask<T>(make: (id: number) => ToWorker, take: (m: FromWorker) => T, timeoutMs = ASK_TIMEOUT_MS): Promise<T> {
    const id = ++this.nextId;
    return new Promise((res, rej) => {
      const timer = setTimeout(() => {
        if (this.waits.delete(id)) rej(new Error('The world did not answer in time.'));
      }, timeoutMs);
      this.waits.set(id, (m) => {
        clearTimeout(timer);
        if (m.type === 'error') rej(new Error(m.message));
        else {
          try {
            res(take(m));
          } catch (err) {
            rej(err);
          }
        }
      });
      this.send(make(id));
    });
  }

  /** A plain request of the world (worker/requests.ts): its kind and what it is asked with. */
  request: Ask = (kind, args) => this.ask((id) => ({ type: 'request', id, kind, args }) as ToWorker, (m) => (m.type === 'answer' ? m.value : null) as never);

  private receive(m: FromWorker): void {
    if ('id' in m && typeof m.id === 'number' && this.waits.has(m.id)) {
      const w = this.waits.get(m.id)!;
      this.waits.delete(m.id);
      w(m);
      return;
    }
    // An error for a request no longer waited for (timed out) is not news for the game.
    if (m.type === 'error' && m.id !== undefined) {
      console.warn(`[worker] late error: ${m.message}`);
      return;
    }
    if (m.type === 'progress') this.bus.send('world.progress', { stage: m.stage, pct: m.pct });
    else if (m.type === 'world') {
      // The page builds the same peoples and languages as the worker (their names, speech and writing).
      setWorldCultures(m.cultures);
      this.bus.send('world.ready', { starts: m.starts, summary: m.summary, deepStarts: m.deepStarts });
    }
    else if (m.type === 'started') this.bus.send('world.started', { site: m.site, tile: m.tile, sites: m.sites, ...(m.home ? { home: m.home } : {}) });
    else if (m.type === 'chunk') this.bus.send('world.chunk', m.chunk);
    else if (m.type === 'error') this.bus.send('world.error', { message: m.message });
  }

  makeWorld(settings: WorldSettings): void {
    this.clearPlans();
    this.send({ type: 'world', settings: { ...settings } });
  }

  /** Lays out the local world about a start; `home`: set down at another settlement in that frame (a new life in an old world). */
  start(siteId: string, home?: string): void {
    this.send({ type: 'start', id: siteId, ...(home ? { home } : {}) });
  }

  requestChunk = (cx: number, cy: number): void => {
    this.send({ type: 'chunk', cx, cy });
  };

  requestTile = (z: number, x: number, y: number, layer: ViewLayer): Promise<ImageBitmap | null> =>
    this.ask((id) => ({ type: 'tile', id, z, x, y, layer }), (m) => (m.type === 'tile' ? m.bitmap : null));

  requestRoute = (from: [number, number], to: [number, number], options?: RouteOptions): Promise<RouteResult> =>
    // Plain copies: a point from the page's reactive state cannot be sent to the worker as it is.
    this.ask((id) => ({ type: 'route', id, from: [from[0], from[1]], to: [to[0], to[1]], ...(options ? { options: { ...options } } : {}) }), (m) => (m.type === 'route' ? { steps: m.steps, partial: m.partial } : { steps: null, partial: false }));

  /** The residents about a tile at a time, placed by their day plan (worker/people.ts). */
  requestPeople = (x: number, y: number, time: number, rise: number, set: number, ambush?: [number, number], z?: number | null, appointed?: Record<string, { site: string; slot: number }>): Promise<{ people: PlacedPerson[]; radius: number }> =>
    this.ask((id) => ({ type: 'people', id, x, y, time, rise, set, ...(ambush ? { ambush } : {}), ...(z !== undefined ? { z } : {}), ...(appointed && Object.keys(appointed).length ? { appointed } : {}) }), (m) => (m.type === 'people' ? { people: m.people, radius: m.radius } : { people: [], radius: 0 }));

  /** The animals about a tile in the week of a time (worker/fauna.ts). */
  requestAnimals = (x: number, y: number, time: number, winter: boolean, z: number | null = null, lifted?: Record<string, number>, harsh?: { of: string; deep: number }): Promise<{ groups: AnimalGroup[]; radius: number }> =>
    this.ask((id) => ({ type: 'animals', id, x, y, time, winter, ...(z !== null ? { z } : {}), ...(lifted ? { lifted } : {}), ...(harsh ? { harsh } : {}) }), (m) => (m.type === 'animals' ? { groups: m.groups, radius: m.radius } : { groups: [], radius: 0 }));

  /** What the lore says of a realm, a faith or a land (worker/lore.ts), for the lore window. */
  requestLore = (kind: LoreKind, of: string, near?: { lon: number; lat: number }): Promise<LoreDoc | null> =>
    this.request('lore', { kind, of, ...(near ? { near } : {}) });

  /** The plants of the region about a place (worker/lore.ts, Stage A1 of alchemy), for gathering. */
  flora = (lon: number, lat: number): Promise<LocalPlant[]> => this.request('flora', { lon, lat });

  /** The numbered places of the caves, dungeons, groves and caverns about a tile, on a level (worker/fauna.ts). */
  requestRooms = (x: number, y: number, z: number | null): Promise<PlaceRoom[]> =>
    this.request('rooms', { x, y, z });

  /** The endless dungeons (D5), and one made anew or laid deeper (the chunks made again with it). */
  endless = (set?: { site: string; visit: number; from: number; to: number; x: number; y: number }): Promise<{ sites: EndlessSite[]; chunks: [number, number][] }> =>
    this.ask((id) => ({ type: 'endless', id, ...(set ? { set } : {}) }), (m) => (m.type === 'endless' ? { sites: m.sites, chunks: m.chunks } : { sites: [], chunks: [] }));

  /** The Underworld as the travel map of the deep shows it (worker/deep.ts). */
  deepAtlas = (): Promise<DeepAtlas | null> => this.request('deepAtlas', {});

  /** The way into the deep at a tile, if any. */
  deepWhere = (x: number, y: number, z: number | null): Promise<{ v: string } | { t: number; k: number } | null> =>
    this.request('deepWhere', { x, y, z });
  deepWay = (x: number, y: number, z: number | null): Promise<DeepWayHit | null> => this.request('deepWay', { x, y, z });

  /** Where one coming to a place of the deep is set down. */
  deepLanding = (place: string): Promise<{ x: number; y: number; z: number | null } | null> => this.request('deepLanding', { place });

  requestArea = (box: Box, fine: boolean): Promise<TravelArea> =>
    this.ask((id) => ({ type: 'area', id, ...box, fine }), (m) => (m.type === 'area' ? m.area : { roads: [], places: [] }));

  catalogue(): Promise<Catalogue> {
    return this.ask((id) => ({ type: 'catalogue', id }), (m) => {
      if (m.type !== 'catalogue') throw new Error('The world could not describe its peoples.');
      return m.catalogue;
    });
  }

  /** A settlement's places of note and gates (lon/lat help find a village). */
  site = (siteId: string, at?: { lon: number; lat: number }): Promise<{ site: SiteInfo | null; gates: Gate[] }> =>
    this.ask((id) => ({ type: 'site', id, siteId, lon: at?.lon, lat: at?.lat }), (m) => (m.type === 'site' ? { site: m.site, gates: m.gates } : { site: null, gates: [] }));

  private plans = new Map<string, Promise<PlanImage | null>>();

  /** What the plans kept take, in pixels, each (four bytes to one); the latest used last. */
  private planPx = new Map<string, number>();

  /** A settlement's plan as an image (kept once drawn, while there is room: a city's is some six million pixels). */
  plan = (siteId: string, o: { mpp: number; radius: number; illustrated: boolean; lon?: number; lat?: number }): Promise<PlanImage | null> => {
    const key = `${siteId}|${o.mpp}|${Math.round(o.radius)}|${o.illustrated}`;
    let p = this.plans.get(key);
    if (!p) {
      p = this.ask((id) => ({ type: 'plan', id, siteId, lon: o.lon, lat: o.lat, mpp: o.mpp, radius: o.radius, illustrated: o.illustrated }), (m) => (m.type === 'plan' ? m.image : null));
      this.plans.set(key, p);
      void p.then((im) => {
        if (!this.plans.has(key)) return;
        this.planPx.set(key, im ? im.bitmap.width * im.bitmap.height : 0);
        let px = 0;
        for (const n of this.planPx.values()) px += n;
        // (Let go, not closed: one may be on the screen still.)
        for (const [k, n] of this.planPx) {
          if (px <= PLANS_PX || this.planPx.size <= 1) break;
          this.planPx.delete(k);
          this.plans.delete(k);
          px -= n;
        }
      }, () => {});
      // A failure is not kept: the next asking tries again.
      p.catch(() => this.plans.delete(key));
    } else if (this.planPx.has(key)) {
      const n = this.planPx.get(key)!;
      this.planPx.delete(key);
      this.planPx.set(key, n);
    }
    return p;
  };

  /** The settlements within `half` metres of a point of the local frame (for the location panel and the city view). */
  sitesNear = (x: number, y: number, half: number): Promise<LocalSite[]> =>
    this.ask((id) => ({ type: 'sites', id, x, y, half }), (m) => (m.type === 'sites' ? m.sites : []));

  /** The climate at a place: its warmest and coldest months (°C), its rain by half-year (mm a year) and its prevailing wind. */
  climate = (lon: number, lat: number): Promise<PlaceClimate> =>
    this.ask((id) => ({ type: 'climate', id, lon, lat }), (m) =>
      m.type === 'climate' ? { warm: m.warm, cold: m.cold, precipSummer: m.precipSummer, precipWinter: m.precipWinter, windU: m.windU, windV: m.windV, ...(m.curse ? { curse: m.curse } : {}) } : { warm: 20, cold: 0, precipSummer: 600, precipWinter: 600, windU: 0.5, windV: 0 });

  /** The wild game a place holds: species, and groups to a chunk (fieldcraft.md, stage 2). */
  /** Places the people of the wanderer's life in their towns (worker/ties.ts), and says where. */
  ties = (ties: TieFolk[]): Promise<TiePlaced[]> =>
    this.ask((id) => ({ type: 'ties', id, ties }), (m) => (m.type === 'ties' ? m.placed : []));

  /** Whether a settlement has walls, and whether a place is within them; and a resident by their id (game/war/aftermath.ts). */
  wallsAt = (site: string, lon: number, lat: number): Promise<{ walled: boolean; inside: boolean }> => this.request('wallsAt', { site, lon, lat });
  resident = (id: string): Promise<import('../worker/protocol').KnownResident | null> => this.request('resident', { id });

  /** The towns and the roads between them (game/sickness/epidemics.ts). */
  towns = (): Promise<TownNode[]> => this.request('towns', {});

  /** The markets of the world as the seed makes them (game/economy/markets.ts). */
  markets = (): Promise<MarketNode[]> => this.request('markets', {});
  /** A faith as play needs it (worker/faith-view.ts; docs/design/religion.md). */
  faith = (name: string): Promise<import('../worker/faith-view').FaithView | null> => this.request('faith', { name });
  /** The faith of the land about a place (worker/faith-view.ts): a wayside shrine's. */
  faithOfLand = (lon: number, lat: number): Promise<string | null> => this.request('faithOfLand', { lon, lat });
  /** Floods and forest fires about a place on a game day (worker/hazards.ts; docs/design/weather-and-world.md, X5c). */
  hazards = (seed: string, lon: number, lat: number, day: number): Promise<import('../worker/hazards').Hazards | null> => this.request('hazards', { seed, lon, lat, day });
  riverLanes = (from: string): Promise<{ to: string; toName: string; pts: [number, number][]; km: number; downKm: number }[]> => this.request('riverLanes', { from });
  seaRoute = (from: string, to: string): Promise<{ pts: [number, number][]; km: number } | null> => this.request('seaRoute', { from, to });

  /** The realms of the land as the seed makes them (game/economy/realms.ts). */
  realms = (): Promise<RealmsInfo> => this.request('realms', {});

  /** Days of trade between the markets, reckoned in the worker from a snapshot (game/economy/markets.ts): how much each stock moved. */
  trade = (snap: TradeSnapshot): Promise<[number, Float32Array][]> => this.request('trade', { snap });

  /** Every realm's harvest as of a day, reckoned in the worker (game/economy/realms.ts): [realm, harvest day, how it went]. */
  harvests = (seed: string, day: number, startDoy: number): Promise<[number, number, number][]> => this.request('harvests', { seed, day, startDoy });

  game = (lon: number, lat: number, winter: boolean): Promise<{ id: string; density: number }[]> =>
    this.request('game', { lon, lat, winter });

  /** Forgets kept plan images (a new world). */
  clearPlans(): void {
    this.plans.clear();
    this.planPx.clear();
  }

  names(culture: number, seed: string, count = 24): Promise<{ male: PersonName[]; female: PersonName[] }> {
    return this.ask((id) => ({ type: 'names', id, culture, seed, count }), (m) => (m.type === 'names' ? { male: m.male, female: m.female } : { male: [], female: [] }));
  }
}
