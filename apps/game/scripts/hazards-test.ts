/**
 * Floods and forest fires afar (docs/design/weather-and-world.md, X5c; worker/hazards.ts,
 * game/hazards.ts): worked out from the seed and the weather, the same each time; fires in dry
 * forest seasons, floods at river towns after heavy rain, ash land after; on the travel map, a
 * journey stopped by a fire or a river in flood, slowed by floodwater; on the local map, ash land
 * burnt and greening, floods over the low wet ground; the towns' markets touched; the talk of it.
 * npx tsx apps/game/scripts/hazards-test.ts (exits non-zero on a failure).
 */
import { generateWorld } from '@worldforge/core/gen/world';
import { hazardsNear } from '../src/worker/hazards';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G, GROUND_TILES, O, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import { FLOOD_FOOD } from '../src/game/hazards';
import { GOOD } from '../src/actors/data/goods';
import type { MarketNode, RouteStep, StartSite } from '../src/worker/protocol';


let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

{
  const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
  const towns = w.settlements.filter((s) => s.tier === 'town' && !s.delve);
  let fires = 0, floods = 0, ash = 0, days = 0;
  const t0 = Date.now();
  const firstMs: number[] = [];
  for (const t of towns.slice(0, 6)) {
    for (let d = 0; d < 365; d += 30) {
      const a = Date.now();
      const h = hazardsNear(w, 'forge', t.lon, t.lat, d);
      if (d === 0) firstMs.push(Date.now() - a);
      fires += h.fires.filter((f) => f.active).length;
      floods += h.floods.length;
      ash += h.ash.length;
      days++;
    }
  }
  console.log(`probe: ${days} looks, ${fires} fires, ${floods} floods, ${ash} ash; ${Date.now() - t0} ms; first looks ${firstMs.join(', ')} ms`);
  ok(fires + floods > 0, 'fires and floods happen');
  const again = hazardsNear(w, 'forge', towns[0].lon, towns[0].lat, 200);
  ok(JSON.stringify(again) === JSON.stringify(hazardsNear(w, 'forge', towns[0].lon, towns[0].lat, 200)), 'the same each time');
}

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];

async function play(): Promise<PlaySession> {
  const restore = readSave(fixture);
  const world: SessionWorld = {
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people: [], radius: 96 }),
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
  };
  const host = { openCity: async () => {}, toTitle() {}, mercy() {} } satisfies SessionHost;
  const site = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;
  const o: PlayOptions = { site, tile: [restore.player.x, restore.player.y], sites: [], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world, host, o);
  s.game.z = null;
  s.state.mode = 'local';
  s.field.stepMs = 0;
  s.advance(1);
  return s;
}
const chunkOf = (cx: number, cy: number, ground: string, obj = '') => {
  const N = CHUNK * CHUNK;
  return { cx, cy, ground: new Uint8Array(N).fill(G(ground)), object: new Uint8Array(N).fill(obj ? O(obj) : 0), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [] } as never;
};

{
  const s = await play();
  const hz = s.hazards, day = Math.floor(s.game.time / 86400);
  const [cx, cy] = [Math.floor(X / CHUNK) + 3, Math.floor(Y / CHUNK)];
  const [lon, lat] = s.travel.chunkLL(cx, cy);
  const step = { cx, cy, min: 20, way: 'track', ford: false, swim: false, biome: 0, sight: 1000 } as unknown as RouteStep;
  // A forest fire there.
  hz.set({ day, fires: [{ id: 'f1', lon, lat, km: 5, started: day - 1, ends: day + 4, active: true }], floods: [], ash: [] });
  let stopped = false;
  (s.travel as unknown as { stop: () => void }).stop = () => (stopped = true);
  hz.travelStep(step);
  ok(stopped && /forest fire burns ahead/.test(s.hud.log.map((l) => l.text).join(' ')), 'a journey stops at the edge of a forest fire');
  ok(hz.marks().fires.length === 1, 'drawn on the travel map');
  // The fire comes on the wind on the local map.
  const [plon, plat] = s.travel.party();
  hz.set({ day, fires: [{ id: 'f2', lon: plon, lat: plat, km: 5, started: day - 1, ends: day + 4, active: true }], floods: [], ash: [] });
  const N = CHUNK * CHUNK;
  const [pcx, pcy] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let y = pcy - 2; y <= pcy + 2; y++) for (let x = pcx - 2; x <= pcx + 2; x++) s.map.add(chunkOf(x, y, 'grass'));
  (s.weather as unknown as { weather: () => unknown }).weather = () => ({ tempC: 20, cloud: 0.2, rainMm: 0, kind: 'none', windMs: 5, windFrom: 270, fog: 0, thunder: false, front: 0 });
  s.fires.dryOverride = 0.8;
  hz.tick();
  ok(s.fires.count() > 5 && /glow of the forest fire/.test(s.hud.log.map((l) => l.text).join(' ')), `within its reach, the fire comes on the wind (${s.fires.count()} tiles alight)`);
  // A flood: no fording, and slow going.
  stopped = false;
  hz.set({ day, fires: [], floods: [{ id: 'fl1', name: 'Wetby', lon, lat, km: 8, since: day - 1, until: day + 2 }], ash: [] });
  hz.travelStep({ ...step, ford: true } as RouteStep);
  ok(stopped && /river is in flood/.test(s.hud.log.map((l) => l.text).join(' ')), 'a river in flood cannot be forded');
  stopped = false;
  const extra = hz.travelStep(step);
  ok(!stopped && extra === 20 * 60, `floodwater slows the going (${extra / 60} min more)`);
  // The flood on the local map: the low wet ground under water.
  const c1 = chunkOf(cx, cy, 'mud');
  hz.onChunk(c1);
  ok(GROUND_TILES[(c1 as { ground: Uint8Array }).ground[5]].name === 'water_shallow', 'the low wet ground under water');
  // The town's market.
  const m = { id: 'tw', name: 'Wetby', tier: 'town', pop: 2000, lon, lat, realm: -1, cond: 50, f: [], food: 1, nb: [] } as unknown as MarketNode;
  const mods = s.markets.mods(m);
  ok(mods.why.includes('the floods') && Math.abs(mods.f[GOOD.get('grain')!] - FLOOD_FOOD) < 0.01, `a flooded town's food dearer (${mods.why.join(', ')})`);
  ok(/over its banks at Wetby/.test(hz.rumours().join(' ')), 'and talked of');
  // Ash land: burnt, greening.
  hz.set({ day, fires: [], floods: [], ash: [{ lon, lat, km: 6, ended: day - 30, years: 3 }] });
  const fresh = chunkOf(cx, cy, 'grass', 'tree_conifer');
  hz.onChunk(fresh);
  const burnt = (c: unknown) => [...(c as { ground: Uint8Array }).ground].filter((g) => GROUND_TILES[g].name === 'burnt_ground').length / N;
  const dead = (c: unknown) => [...(c as { object: Uint8Array }).object].filter((g) => OBJECT_TILES[g].name === 'tree_burnt').length / N;
  hz.set({ day, fires: [], floods: [], ash: [{ lon, lat, km: 6, ended: day - 900, years: 3 }] });
  const old = chunkOf(cx, cy, 'grass', 'tree_conifer');
  hz.onChunk(old);
  ok(burnt(fresh) > 0.8 && dead(fresh) > 0.75 && burnt(old) < 0.2 && dead(old) < 0.3, `fresh ash land burnt (${burnt(fresh).toFixed(2)} ground, ${dead(fresh).toFixed(2)} trees), greening as the years pass (${burnt(old).toFixed(2)}, ${dead(old).toFixed(2)})`);
}

console.log(failures ? `\n${failures} failure(s)` : '\nall passed');
process.exit(failures ? 1 : 0);
