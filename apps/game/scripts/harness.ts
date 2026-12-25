/**
 * What the test scripts share (docs/architecture.md, Tests; architecture review of 18 December
 * 2026): the check and its count, the camps fixture, a stub of the world worker, a session on a
 * flat map of chosen ground and objects, and the end of a script.
 *
 *     import { ok, finish, flatSession } from './harness';
 *     const s = await flatSession({ ground: (x) => (x > 5 ? 'rock' : 'grass') });
 *     ok(s.fires.fuelAt(s.game.px, s.game.py) === 'grass', 'grass burns');
 *     finish('fire');
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import { G, O } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { readSave, type SaveFile } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { Actor } from '../src/actors/actor';
import type { ChunkData, LocalSite, PlacedPerson, StartSite } from '../src/worker/protocol';

/** Checks failed so far (read it at the end; `fail` adds one without a message). */
export let failures = 0;

/** A check: one line, "ok" or "FAIL", and the count kept. */
export function ok(cond: boolean, what: string): void {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
}

/** Counts a failure already told. */
export function fail(): void {
  failures++;
}

/** Ends the script: how many failed, or that all passed (`all <what> tests passed`), and its exit code. */
export function finish(what: string): never {
  console.log(failures ? `\n${failures} failed` : `\nall ${what} tests passed`);
  process.exit(failures ? 1 : 0);
}

/** The camps fixture's text (a save beside a camp: `fixtures/save-v1-camps.json`). */
export const CAMPS = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
/** The camps fixture read afresh (each session may change its own). */
export const campsSave = (): SaveFile => readSave(CAMPS);
/** Where the fixture's wanderer stands. */
export const [FX, FY] = [campsSave().player.x, campsSave().player.y];

/** A stub of the world worker: no chunks, a temperate climate, no routes, nobody about. */
export function stubWorld(over: Partial<SessionWorld> = {}): SessionWorld {
  return {
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people: [], radius: 96 }),
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
    ...over,
  };
}

/** A host that does nothing. */
export const stubHost = (): SessionHost => ({ openCity: async () => {}, toTitle() {}, mercy() {} });

/** The city the fixture began in. */
export const ONSON = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;

export interface FlatOptions {
  /** The ground of each tile (a ground tile's name); grass if none. */
  ground?: (x: number, y: number) => string;
  /** Objects laid: [x, y, an object tile's name]. */
  objects?: [number, number, string][];
  /** The height of each tile (m); 30 if none. */
  elev?: (x: number, y: number) => number;
  /** Chunks laid about the wanderer each way (2: a 5 by 5 block). */
  around?: number;
  /** Where the wanderer stands (the fixture's place if none; moved there after the map is laid). */
  at?: [number, number];
  /** The save to carry on from (the camps fixture if none). */
  save?: SaveFile | null;
  /** A new character in place of the fixture's (with `save: null` to begin a new game). */
  character?: Actor | null;
  world?: Partial<SessionWorld>;
  host?: SessionHost;
  site?: StartSite;
  /** Other layers or roofs, per chunk. */
  chunk?: (cx: number, cy: number, c: ChunkData) => void;
  /** Seconds advanced once the map is laid (1 if none), so the turn has run; null: none at all, everything as it was loaded. */
  settle?: number | null;
  /** The settlements about (a town about the wanderer puts them in it: `townAt`). */
  sites?: LocalSite[];
  /** People about (the worker's stand-in places them; waited for). */
  people?: PlacedPerson[];
  /** A new life in an old game's world (game/story/heritage.ts): with `save: null` and a character. */
  heritage?: SaveFile;
}

/** A town of the local frame about a tile (radius in metres), for `sites`. */
export const townAt = (x: number, y: number, o: Partial<LocalSite> = {}): LocalSite => ({ id: 'c1', name: 'Onson', tier: 'town', x: (x + 0.5) * TILE_M, y: -(y + 0.5) * TILE_M, radiusM: 400, ...o });

/** A person of the street standing at a tile all day (the worker's stand-in places them). */
export function person(id: string, trade: string, at: [number, number], o: Partial<PlacedPerson> = {}): PlacedPerson {
  const spot = { x: at[0], y: at[1], z: null };
  return {
    id, name: `${id} Holt`, given: id, female: false, age: 30, culture: 0, people: 'the folk', trade, role: 'head', traits: [], means: 'middling',
    household: `the household of ${id}`, homeId: `h-${id}`, ties: [], template: /guard/.test(trade) ? 'guard' : 'craft', day: 0,
    plan: [{ from: 0, to: 24, act: 'work', place: 'out', at: spot }], home: spot, at: spot, facing: 's',
    look: { kind: 'human', skin: '#d8b090', hair: '#5a3a20', hairStyle: 'short', beard: 'none', cloth: ['#7a6a50', '#6a5a46', '#4e5a3e'] }, ...o,
  } as PlacedPerson;
}

/**
 * A session on a flat map of the ground and objects given, on the local map at ground level, with
 * steps taking no time on screen; the turn run once.
 */
export async function flatSession(o: FlatOptions = {}): Promise<PlaySession> {
  const restore = o.save === undefined ? campsSave() : o.save;
  const [X, Y] = o.at ?? [FX, FY];
  const opts: PlayOptions = { site: o.site ?? ONSON, tile: [restore?.player.x ?? X, restore?.player.y ?? Y], sites: o.sites ?? [], gameId: restore?.id ?? 'test', settings: restore?.settings ?? campsSave().settings, restore, character: o.character ?? null, ...(o.heritage ? { heritage: o.heritage } : {}) };
  const people = o.people;
  const s = new PlaySession(stubWorld({ ...(people ? { requestPeople: async () => ({ people, radius: 96 }) } : {}), ...o.world }), o.host ?? stubHost(), opts);
  const N = CHUNK * CHUNK, R = o.around ?? 2;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let cy = cy0 - R; cy <= cy0 + R; cy++) for (let cx = cx0 - R; cx <= cx0 + R; cx++) {
    const ground = new Uint8Array(N), object = new Uint8Array(N), elev = new Int16Array(N);
    for (let ly = 0; ly < CHUNK; ly++) for (let lx = 0; lx < CHUNK; lx++) {
      const x = cx * CHUNK + lx, y = cy * CHUNK + ly, k = ly * CHUNK + lx;
      ground[k] = G(o.ground?.(x, y) ?? 'grass');
      elev[k] = o.elev?.(x, y) ?? 30;
    }
    for (const [x, y, nm] of o.objects ?? []) if (Math.floor(x / CHUNK) === cx && Math.floor(y / CHUNK) === cy) object[(y - cy * CHUNK) * CHUNK + (x - cx * CHUNK)] = O(nm);
    const c = { cx, cy, ground, object, area: new Uint16Array(N), areas: [''], elev, sites: [], roofs: [], layers: [], ms: 0 } as unknown as ChunkData;
    o.chunk?.(cx, cy, c);
    // (A game saved on a ship's deck has its own patch of water: game/water/deck.ts.)
    if (!s.deck.holds(cx, cy)) s.map.add(c);
  }
  s.game.z = null;
  s.state.mode = 'local';
  s.field.stepMs = 0;
  s.game.px = X;
  s.game.py = Y;
  if (o.settle === null) return s;
  s.advance(o.settle ?? 1);
  // The people come from the worker's stand-in: wait for them, then let them be placed.
  if (people?.length) {
    for (let i = 0; i < 40 && s.people.size < people.length; i++) await new Promise((r) => setTimeout(r, 5));
    s.advance(1);
  }
  s.game.refresh();
  return s;
}

/** The log's text, joined. */
export const logText = (s: PlaySession): string => s.hud.log.map((l) => l.text).join(' ');
