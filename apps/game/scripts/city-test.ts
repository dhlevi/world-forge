/**
 * The in-town view (docs/backlog.md, I1 to I4): arriving from the travel map anywhere in a town
 * or city opens its city view, with an account of the place; the account tells of the town by its
 * figures; and a walk across the town goes a minute at a time, the marker on the line between.
 * npx tsx apps/game/scripts/city-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TILE_M } from '@worldforge/core/local/chunk';
import { generateWorld } from '@worldforge/core/gen/world';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import { boardsOf, siteInfo, townAccount, walkGridOf, waysDownOf } from '../src/worker/sites';
import { WalkGrid } from '../src/game/streets';
import { monstersBelow } from '../src/worker/fauna';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { TownManager } from '@worldforge/core/towns/manager';
import { LocalWorld, CHUNK } from '@worldforge/core/local/chunk';
import { OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Stroll, perSecond } from '../src/screens/stroll';
import type { LocalSite, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

console.log('the account of a town');
{
  const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
  const towns = w.settlements.filter((s) => (s.tier === 'city' || s.tier === 'town') && !s.delve).slice(0, 12);
  const accounts = towns.map((s) => townAccount(w, s));
  ok(accounts.every((a) => a.length >= 3), `every town has an account of three lines or more (${accounts.map((a) => a.length).join(', ')})`);
  ok(towns.every((s, i) => accounts[i].join(' ').includes(s.population.toLocaleString('en')) || accounts[i].join(' ').includes(s.name ?? '-')), 'naming the place or its people');
  ok(accounts.every((a) => a.every((l) => !/—|\bcan't\b|\bdon't\b|\bisn't\b/.test(l))), 'in plain formal words');
  console.log(`  e.g. ${accounts[0].join(' ')}`);
}

console.log('\na walk across a town');
{
  const st = new Stroll({ lon: 0, lat: 0 }, { lon: 1, lat: 2 }, 10);
  let walked = 0;
  for (let i = 0; i < 1000 && !st.finished; i++) walked += st.step(0.05 * perSecond('steady'));
  ok(Math.abs(walked - 10) < 1e-9 && st.finished, `ten minutes walked, and no more (${walked.toFixed(2)})`);
  const half = new Stroll({ lon: 0, lat: 0 }, { lon: 1, lat: 2 }, 10);
  half.step(5);
  ok(Math.abs(half.at.lon - 0.5) < 1e-9 && Math.abs(half.at.lat - 1) < 1e-9, 'half way, the marker is half way along');
  ok(half.finish() === 5 && half.finished, 'hurrying on walks the rest');
  ok(new Stroll({ lon: 3, lat: 4 }, { lon: 3, lat: 4 }, 0).finished, 'a walk of nothing is done at once');
  ok(perSecond('slow') < perSecond('steady') && perSecond('steady') < perSecond('brisk'), 'the paces run slow to brisk');
}

console.log('\narriving from the travel map');
{
  const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
  const restore = readSave(fixture);
  const [X, Y] = [restore.player.x, restore.player.y];
  const world: SessionWorld = {
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people: [], radius: 96 }),
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
  };
  const opened: { id: string; arrived?: boolean }[] = [];
  const host: SessionHost = { openCity: async (id, _at, arrived) => void opened.push({ id, arrived }), toTitle() {} };
  const site = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;
  const at = (dx: number, tier: LocalSite['tier'], id: string): LocalSite => ({ id, name: id, tier, x: (X + dx + 0.5) * TILE_M, y: -(Y + 0.5) * TILE_M, radiusM: 400 });
  const session = (sites: LocalSite[]) => {
    const o: PlayOptions = { site, tile: [X, Y], sites, gameId: restore.id, settings: restore.settings, restore, character: null };
    const s = new PlaySession(world, host, o);
    s.game.updateHud();
    return s;
  };
  const inTown = session([at(0, 'town', 'c1')]);
  inTown.travel.onArrive(null);
  await new Promise((r) => setTimeout(r, 5));
  ok(opened.length === 1 && opened[0].id === 'c1' && opened[0].arrived === true, 'arriving at a spot within a town opens its city view, with the account');
  opened.length = 0;
  const inVillage = session([at(0, 'village', 'v1')]);
  inVillage.travel.onArrive(null);
  await new Promise((r) => setTimeout(r, 5));
  ok(opened.length === 0, 'but not in a village');
  const wilds = session([at(5000, 'city', 'c2')]);
  wilds.travel.onArrive(null);
  await new Promise((r) => setTimeout(r, 5));
  ok(opened.length === 0 && wilds.state.mode !== undefined, 'nor in the wilds');
  for (const s of [inTown, inVillage, wilds]) s.dispose();
}

console.log('notice boards in the square');
{
  const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
  type S = (typeof w.settlements)[number];
  const tm = new TownManager(w as never);
  const towns = [...w.settlements.filter((s) => s.tier === 'city' && !s.delve && s.kind !== 'abandoned').slice(0, 4), ...w.settlements.filter((s) => s.tier === 'town' && !s.delve && s.kind !== 'abandoned').slice(0, 4)];
  const counts = towns.map((s) => boardsOf(tm.planOf(s) as never).length);
  ok(counts.every((n) => n >= 1 && n <= 3), `every town and city has one to three notice boards (${counts.join(', ')})`);
  const t = w.settlements.find((s) => s.tier === 'town' && !s.delve && s.kind !== 'abandoned')!;
  const box = { west: t.lon - 0.3, east: t.lon + 0.3, south: t.lat - 0.2, north: t.lat + 0.2 };
  tm.update(box, 9, 1e6);
  const villages = tm.regionSites(box, 400).filter((s) => s.tier === 'village' && !s.delve && s.kind !== 'abandoned').slice(0, 6) as S[];
  const vc = villages.map((s) => boardsOf(tm.planOf(s) as never).length);
  ok(villages.length > 0 && vc.every((n) => n === 1), `every village has one, by its well (${vc.join(', ')})`);
  // Where one can walk in a city (for walks by its streets), and the ways below (sewer grates, catacombs).
  {
    const c = towns[0], feats = tm.planOf(c) as never;
    const t0 = performance.now();
    const grid = walkGridOf(c as never, feats), ways = waysDownOf(feats);
    const blocked = grid.data.reduce((a, v) => a + (v === 1 ? 1 : 0), 0) / grid.data.length;
    ok(blocked > 0.03 && blocked < 0.7, `a city's walking grid: ${grid.w} by ${grid.h} cells of ${grid.cell} m, ${Math.round(blocked * 100)} in 100 built over (${(performance.now() - t0).toFixed(0)} ms)`);
    ok(ways.some((x) => x.kind === 'sewer'), `and its ways down to the sewers (${ways.length}: ${[...new Set(ways.map((x) => x.kind))].join(', ')})`);
    const info = siteInfo(c as never, feats);
    const gate = info.places.find((p) => p.kind === 'gate'), mkt = info.places.find((p) => p.kind === 'market') ?? info.places[info.places.length - 1];
    const t1 = performance.now();
    const field = new WalkGrid(grid, c).from([gate!.lon, gate!.lat]);
    const ms = performance.now() - t1;
    const m = field?.metresTo([mkt.lon, mkt.lat]) ?? null, path = field?.pathTo([mkt.lon, mkt.lat]) ?? null;
    const straight = Math.hypot((gate!.lon - mkt.lon) * 111320 * Math.cos((c.lat * Math.PI) / 180), (gate!.lat - mkt.lat) * 110540);
    const reach = info.places.filter((p) => field?.metresTo([p.lon, p.lat]) !== null).length;
    ok(m !== null && m >= straight * 0.98 && !!path && path.length >= 2, `from ${gate!.name} to ${mkt.name} by the streets: ${Math.round(m ?? 0)} m (${Math.round(straight)} m straight), ${path?.length ?? 0} points; the ways to everywhere in ${ms.toFixed(0)} ms`);
    ok(reach >= info.places.length * 0.9, `nearly every place of note can be walked to (${reach} of ${info.places.length})`);
  }
  // On the local map: a board stands on its tile.
  const city = towns[0];
  const lw = new LocalWorld(w, city);
  const standing = boardsOf(tm.planOf(city) as never).map((b) => {
    const [x, y] = lw.tileAt(b.lon, b.lat);
    const c = lw.chunk(Math.floor(x / CHUNK), Math.floor(y / CHUNK));
    return OBJECT_TILES[c.object[(y - Math.floor(y / CHUNK) * CHUNK) * CHUNK + (x - Math.floor(x / CHUNK) * CHUNK)]]?.name;
  });
  ok(standing.every((n) => n === 'notice_board'), `on the local map each stands where the plan puts it (${standing.join(', ')})`);
  // The sewers below it, and what lives in them (docs/design/monsters.md; worker/fauna.ts).
  const grate = waysDownOf(tm.planOf(city) as never).find((x) => x.kind === 'sewer');
  if (grate) {
    const [gx, gy] = lw.tileAt(grate.lon, grate.lat);
    const sewer = lw.placesBelow(gx, gy).find((p) => p.kind === 'sewer');
    const z = sewer?.levels[0]?.z;
    const below = z !== undefined ? monstersBelow(w as never, lw, gx, gy, z, 86400 * 10) : [];
    ok(!!sewer && below.length >= 1 && below.every((g) => (g.id.startsWith('r:') || SPECIES_BY_ID.get(g.species)?.monster?.below?.includes('sewer')) && g.members.every((m) => m.z === z)), `the sewers below ${city.name} have their monsters (${below.map((g) => `${g.members.length} ${SPECIES_BY_ID.get(g.species)?.plural}`).join(', ')})`);
    ok(JSON.stringify(monstersBelow(w as never, lw, gx, gy, z!, 86400 * 10)) === JSON.stringify(below) && JSON.stringify(monstersBelow(w as never, lw, gx, gy, z!, 86400 * 20)) !== JSON.stringify(below), 'the same in a week, and others the week after');
  } else ok(false, `${city.name} has a sewer grate`);
}

console.log(failures ? `\n${failures} failed` : '\nall city tests passed');
process.exit(failures ? 1 : 0);
