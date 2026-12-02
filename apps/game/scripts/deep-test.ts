/**
 * The travel map of the deep (docs/design/underworld.md, U2; core local/deep.ts, worker/deep.ts,
 * game/deep.ts), on a real world: the atlas whole; a delve's deep road, a sinkhole, a cavern and a
 * tunnel's stopping place laid out on the local map where the atlas puts them, each a way of the
 * deep found at its tile, and each landing on open floor; and a journey in: down the delve's deep
 * road to its cavern, on to the next along a known tunnel, and out by the cavern's way up.
 * npx tsx apps/game/scripts/deep-test.ts (exits non-zero on a failure).
 */
import { CHUNK, LocalWorld } from '@worldforge/core/local/chunk';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { generateWorld } from '@worldforge/core/gen/world';
import { DEEP_Z } from '@worldforge/core/local/deep';
import { deepAtlas, deepLanding, deepWayAt } from '../src/worker/deep';
import { Deep } from '../src/game/deep';
import { LocalFrame } from '@worldforge/core/towns/plan';
import type { PlaySession } from '../src/game/session';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
const u = w.raster.underworld!;
const atlas = deepAtlas(w)!;
ok(atlas.places.length === u.nodes.length && atlas.paths.length === u.tunnels.length && atlas.mouths.length === u.entrances.length, `the atlas of the deep: ${atlas.places.length} caverns, ${atlas.paths.length} tunnels, ${atlas.mouths.length} ways in`);
ok(atlas.paths.every((p) => p.a >= 0 && p.a < atlas.places.length && (p.b >= 0 ? p.b < atlas.places.length : (p.entrance ?? -1) >= 0) && p.parts >= 1 && p.title.length > 0), 'every tunnel joins two caverns, or a cavern and a way in, and is named or described');

// The delve with a way into the deep, as the game would start there.
const ei = u.entrances.findIndex((e) => e.kind === 'delve');
const delve = w.settlements.find((s) => s.id === u.entrances[ei].sid)!;
const local = new LocalWorld(w, delve);
const tileAt = (x: number, y: number, z: number | null) => {
  const c = local.chunk(Math.floor(x / CHUNK), Math.floor(y / CHUNK));
  const k = (y - Math.floor(y / CHUNK) * CHUNK) * CHUNK + (x - Math.floor(x / CHUNK) * CHUNK);
  if (z === null) return { g: c.ground[k], o: c.object[k] };
  const L = c.layers.find((l) => l.z === z);
  return { g: L?.ground[k] ?? 0, o: L?.object[k] ?? 0 };
};
const standable = (t: { g: number; o: number }) => t.g > 0 && GROUND_TILES[t.g].pass && (!t.o || !!OBJECT_TILES[t.o].pass);

// The delve's deep road: a stair down at the end of its deeps, a way to the cavern below.
{
  const at = deepLanding(w, local, `deepe${ei}`)!;
  const t = at && tileAt(at.x, at.y, at.z);
  const way = at ? deepWayAt(local, at.x, at.y, at.z) : null;
  ok(!!at && at.z !== null && OBJECT_TILES[t.o]?.name === 'stairs_down', `${delve.name}: its deep road, a stair down in its deeps (level ${at?.z})`);
  ok(way?.toEntrance === ei && way.name === atlas.places[u.entrances[ei].node].name, `the stair is the way into the deep, toward ${way?.name}`);
}
// A cavern: under its own place, its heart open, its shafts ways of the deep.
{
  const n = u.entrances[ei].node;
  const at = deepLanding(w, local, `deep${n}`)!;
  ok(!!at && at.z === DEEP_Z[u.nodes[n].tier] && standable(tileAt(at.x, at.y, at.z)), `${atlas.places[n].name}: laid out under its place, at level ${at?.z}, its heart open floor`);
  const plan = local.deepPlan(`deep${n}`)!;
  const shafts = plan.deepWays ?? [];
  ok(shafts.every((s) => /^ladder_(up|down)$/.test(OBJECT_TILES[tileAt(s.x, s.y, s.z).o]?.name ?? '') && deepWayAt(local, s.x, s.y, s.z)?.node === n), `its shafts (${shafts.length}) are ladders on the map, ways of the deep from it`);
}
// A tunnel's stopping place, and a sinkhole.
{
  const ti = atlas.paths.findIndex((p) => p.parts >= 3 && p.b >= 0);
  const at = deepLanding(w, local, `deept${ti}s1`)!;
  ok(!!at && standable(tileAt(at.x, at.y, at.z)), `${atlas.paths[ti].title}: its first stopping place, open floor at level ${at?.z}`);
  const si = u.entrances.findIndex((e) => e.kind === 'sinkhole');
  const sa = deepLanding(w, local, `deepe${si}`)!;
  ok(!!sa && sa.z === null && OBJECT_TILES[tileAt(sa.x, sa.y, null).o]?.name === 'cave_mouth' && deepWayAt(local, sa.x, sa.y, null)?.toEntrance === si, `${u.entrances[si].en}: a sinkhole's mouth on the land, a way into the deep`);
}

// A journey: in by the deep road, to its cavern, on to the next, and out.
{
  (globalThis as unknown as { window: unknown }).window = { setTimeout: () => 0 };
  const log: string[] = [];
  const frame = new LocalFrame(delve.lon, delve.lat);
  const game = {
    time: 86400, px: 0, py: 0, z: null as number | null, activity: 'rest',
    carriedLight: () => 4, darkSight: () => 0, loadSlow: () => 1,
    say: (t: string) => void log.push(t), updateHud: () => {}, dice: { random: () => 0.5 },
    setFloor(z: number | null) {
      this.z = z;
    },
  };
  let mode = 'local';
  const s = {
    game, travel: { frame }, state: { needs: [], dead: null },
    world: { deepAtlas: async () => atlas, deepLanding: async (p: string) => deepLanding(w, local, p) },
    toDeep: () => void (mode = 'deep'), toLocal: () => void (mode = 'local'),
  } as unknown as PlaySession;
  const deep = new Deep(s);
  const road = deepLanding(w, local, `deepe${ei}`)!;
  await deep.take(deepWayAt(local, road.x, road.y, road.z)!);
  const n0 = u.entrances[ei].node;
  ok(mode === 'deep' && deep.dest === `n${n0}` && deep.legs.length > 0, `down the deep road: on the travel map of the deep, bound for ${atlas.places[n0].name} (${deep.legs.length} stretches, ${deep.outlook()?.hours.toFixed(1)} h)`);
  const t0 = game.time;
  const walk = async () => {
    deep.running = true;
    for (let i = 0; i < 500 && deep.legs.length; i++) {
      deep.running = true;
      deep.step();
    }
    await new Promise((r) => setTimeout(r, 0));
  };
  await walk();
  ok(mode === 'local' && game.z === DEEP_Z[u.nodes[n0].tier] && game.time > t0 && deep.inDeep() && deep.visited.has(n0), `arrived: set down in the cavern's heart, hours later (${((game.time - t0) / 3600).toFixed(1)} h); ${log.find((l) => l.startsWith('You come into'))?.slice(0, 80)}`);
  // On along a tunnel known from it, to the next cavern.
  const next = atlas.paths.find((p) => p.b >= 0 && (p.a === n0 || p.b === n0) && p.tier !== 2)!;
  const n1 = next.a === n0 ? next.b : next.a;
  ok(deep.known.has(n1) && deep.plan(`n${n1}`), `the caverns its tunnels lead to are known, and a way planned to ${atlas.places[n1].name} (${deep.outlook()?.km.toFixed(0)} km)`);
  // Stopping on the way: set down at the stop.
  deep.running = true;
  deep.step();
  deep.stop();
  const stopAt = deep.at;
  if (stopAt && 't' in stopAt) {
    deep.setDown();
    await new Promise((r) => setTimeout(r, 0));
    ok(mode === 'local' && game.z !== null && standable(tileAt(game.px, game.py, game.z)), `stopping on the way: set down in the tunnel, on its floor (level ${game.z})`);
    mode = 'deep';
  }
  deep.plan(`n${n1}`);
  await walk();
  ok(mode === 'local' && deep.visited.has(n1) && game.z === DEEP_Z[u.nodes[n1].tier], `and on to ${atlas.places[n1].name}`);
  // Out again by the way in.
  deep.plan(`e${ei}`);
  await walk();
  ok(mode === 'local' && !deep.inDeep() && game.z === road.z && game.px === road.x && game.py === road.y, `back up the deep road into the deeps of ${delve.name}, out of the deep`);
  const saved = JSON.stringify(deep.export());
  const again = new Deep(s);
  again.import(JSON.parse(saved));
  ok(JSON.stringify(again.export()) === saved, 'what is known of the deep is kept in the save');
}

if (failures) {
  console.log(`${failures} failure(s)`);
  process.exit(1);
}
console.log('All deep tests passed.');
