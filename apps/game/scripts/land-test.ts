/**
 * Special ground and cursed lands (backlog R1 and R2; core local/chunk.ts, game/wildground.ts,
 * game/curses.ts, worker/fauna.ts): lava fields, hot springs, glaciers, mushroom forests and
 * canyons laid on the local map from the world's special ground; what they do underfoot; a cursed
 * land laid as its curse has made it, what the curse does, and the land healing from the heart
 * once the curse is lifted.
 * npx tsx apps/game/scripts/land-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK, LocalWorld, TILE_M, curseHealed, curseHealedKm, type ChunkCurse } from '@worldforge/core/local/chunk';
import { G, GROUND_TILES, O, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { generateWorld } from '@worldforge/core/gen/world';
import { SP } from '@worldforge/core/gen/special';
import { distKm } from '@worldforge/core/gen/grid';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Health } from '../src/actors/health';
import { Skills, Traits } from '../src/actors/components';
import { readSave } from '../src/game/save';
import { geyserAt } from '../src/game/wildground';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import { animalsIn } from '../src/worker/fauna';
import type { ChunkData, RouteStep, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

// ---- The land itself, from a world -----------------------------------------------------------------

const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
const R = w.raster;
/** A chunk in the middle of a cell of this special ground (the n-th such cell, of ten), from a world started near it. */
function chunkOf(sp: number, n = 4) {
  const cells: number[] = [];
  for (let c = 0; c < R.special.length; c++) if (R.special[c] === sp) cells.push(c);
  const c = cells[Math.floor((cells.length * n) / 10)];
  const lon = ((c % R.W) + 0.5) / R.W * 360 - 180, lat = 90 - (Math.floor(c / R.W) + 0.5) / R.H * 180;
  const st = w.settlements.filter((s) => !s.delve).sort((a, b) => distKm(a.lon, a.lat, lon, lat) - distKm(b.lon, b.lat, lon, lat))[0];
  const lw = new LocalWorld(w, st);
  const [mx, my] = lw.frame.fromLL(lon, lat);
  const cx = Math.floor(mx / TILE_M / CHUNK), cy = Math.floor(-my / TILE_M / CHUNK);
  return { lw, cx, cy, c: lw.chunk(cx, cy) };
}
const tally = (c: { ground: Uint8Array; object: Uint8Array }) => {
  const t = new Map<string, number>();
  for (let k = 0; k < CHUNK * CHUNK; k++) {
    t.set(GROUND_TILES[c.ground[k]].name, (t.get(GROUND_TILES[c.ground[k]].name) ?? 0) + 1);
    if (c.object[k]) t.set(`o:${OBJECT_TILES[c.object[k]].name}`, (t.get(`o:${OBJECT_TILES[c.object[k]].name}`) ?? 0) + 1);
  }
  return t;
};
const n = (t: Map<string, number>, k: string) => t.get(k) ?? 0;

console.log('special ground on the local map');
{
  const lava = chunkOf(SP.lava, 3), t = tally(lava.c);
  ok(n(t, 'lava_rock') > 1000 && n(t, 'lava') > 0 && n(t, 'lava_crust') > 0, `a lava field: black rock, ribbons of molten lava with a thin crust beside them (${n(t, 'lava_rock')}, ${n(t, 'lava')}, ${n(t, 'lava_crust')})`);
  ok(n(t, 'lava') < CHUNK * CHUNK * 0.1 && !GROUND_TILES[G('lava')].pass && GROUND_TILES[G('lava_crust')].pass, 'the molten lava is a little of it, and cannot be walked; its crust can');
  const again = new LocalWorld(w, lava.lw.start).chunk(lava.cx, lava.cy);
  ok(JSON.stringify(Array.from(again.ground)) === JSON.stringify(Array.from(lava.c.ground)), 'the same land each time it is made');
  const hot = tally(chunkOf(SP.geothermal, 4).c);
  ok(n(hot, 'sinter') > 1000 && n(hot, 'hot_spring') > 0 && n(hot, 'o:fumarole') + n(hot, 'o:geyser') > 0, `hot springs among pale sinter, with fumaroles and geysers (${n(hot, 'sinter')}, ${n(hot, 'hot_spring')}, ${n(hot, 'o:fumarole')}, ${n(hot, 'o:geyser')})`);
  const ice = tally(chunkOf(SP.glacier, 4).c);
  ok(n(ice, 'ice') + n(ice, 'snow') > 2000 && n(ice, 'o:crevasse') > 0 && n(ice, 'o:snow_bridge') > 0, `a glacier: ice and snow, crevasses open and hidden (${n(ice, 'o:crevasse')}, ${n(ice, 'o:snow_bridge')})`);
  const fun = tally(chunkOf(SP.fungal, 5).c);
  ok(n(fun, 'mycelium') > 2000 && n(fun, 'o:mushroom_giant') > 200 && n(fun, 'o:glowcap') > 0, `a mushroom forest: giant mushrooms on mycelium, and glowing fungus (${n(fun, 'o:mushroom_giant')}, ${n(fun, 'o:glowcap')})`);
  const can = chunkOf(SP.canyon, 5).c, ct = tally(can);
  const span = Math.max(...can.elev) - Math.min(...can.elev);
  ok(n(ct, 'sandstone') > 100 && span >= 18, `a canyon: walls of banded red rock, the land in tall steps (${n(ct, 'sandstone')} tiles of rock face, ${span} m from top to foot)`);
  const ash = tally(chunkOf(SP.ash, 5).c);
  ok(n(ash, 'ash') > 1000, `an ash land, grey (${n(ash, 'ash')})`);
}

console.log('\na cursed land on the local map');
let cursed: ReturnType<typeof chunkOf> | null = null;
{
  // A cursed wood or mire (a desert keeps its sand, and the Long Winter lays snow).
  const greyed = (x: typeof cursed) => !!x?.c.curse && !R.curses![x.c.curse.heart].desert && x.c.curse.type !== 'eternal-winter';
  for (let i = 0; i < 10 && !greyed(cursed); i++) cursed = chunkOf(SP.cursed, i);
  const c = cursed!.c, cu = c.curse;
  ok(!!cu && !!cu.region && !!cu.type && cu.km >= 0, `its curse known: ${cu?.type} on ${cu?.region}, ${cu?.km} km from the heart`);
  const living = new Set(['tree_broadleaf', 'tree_conifer', 'tree_birch', 'tree_jungle', 'tree_palm', 'tree_mangrove']);
  let alive = 0, dead = 0, grey = 0, cursedTiles = 0, differs = 0;
  for (let k = 0; k < CHUNK * CHUNK; k++) {
    if (!cu?.mask[k]) continue;
    cursedTiles++;
    const on = OBJECT_TILES[c.object[k]].name, gn = GROUND_TILES[c.ground[k]].name;
    if (living.has(on)) alive++;
    if (on === 'tree_dead' || on === 'gallows_tree') dead++;
    if (gn === 'blighted' || gn === 'black_water') grey++;
    if (c.ground[k] !== cu.ground[k] || c.object[k] !== cu.object[k]) differs++;
  }
  ok(cursedTiles > 0 && alive === 0 && dead > 0 && grey > cursedTiles / 3, `dead and gallows trees, grey ground, nothing living (${dead} dead trees, ${grey} of ${cursedTiles} tiles grey)`);
  ok(differs > cursedTiles / 3, 'the land as it was kept beside it, for its healing');
  ok(cu !== undefined && Array.from(cu.mask).every((m, k) => !m || !curseHealed(cu, k, -1)), 'not one tile healed while the curse lies on it');
  ok(cu !== undefined && Array.from(cu.mask).every((m, k) => !m || curseHealed(cu, k, cu.km + 3)), 'every tile healed once the healing front is past');
  ok(curseHealedKm(undefined, 1e6) < 0 && curseHealedKm(0, 10 * 86400) === 30, 'the healing comes three kilometres a day from the lifting');
}

console.log('\neach land its own curse');
{
  const cs = R.curses ?? [];
  ok(cs.length > 0 && cs.every((h) => !!h.type && h.story.length > 40), `every cursed land has its curse, chosen with it (${cs.map((h) => `${h.regionEn}: ${h.type}`).join('; ')})`);
  ok(new Set(cs.map((h) => h.type)).size >= 3, 'and not all of one kind');
  ok(cs.every((h) => !h.desert || ['wandering-roads', 'restless-dead', 'madness', 'eternal-winter'].includes(h.type!)), `a cursed desert's curse fits it (${cs.filter((h) => h.desert).length} deserts)`);
}

console.log('\nthe creatures of a cursed land');
{
  const { lw, cx, cy, c } = cursed!;
  const x = cx * CHUNK + CHUNK / 2, y = cy * CHUNK + CHUNK / 2, t = 40 * 86400;
  const kinds = (lifted: Record<string, number>) => {
    let cur = 0, all = 0;
    for (let wk = 0; wk < 6; wk++) for (const g of animalsIn(w, lw, x, y, 48, t + wk * 7 * 86400, false, lifted)) {
      all++;
      const k = SPECIES_BY_ID.get(g.species)?.monster?.kind;
      if (k === 'cursed' || k === 'undead') cur++;
    }
    return { cur, all };
  };
  const under = kinds({}), healed = kinds({ [String(c.curse!.heart)]: 0 });
  ok(healed.cur <= under.cur && healed.all > under.all, `once healed, the beasts and birds come back (${under.cur} of ${under.all} groups cursed creatures under the curse, ${healed.cur} of ${healed.all} healed)`);
}

// ---- In play: a session on grass with a cursed chunk and special ground ------------------------------

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];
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
const N = CHUNK * CHUNK;
const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
const kOf = (x: number, y: number) => (y - cy0 * CHUNK) * CHUNK + (x - cx0 * CHUNK);

/** A session on grass; the wanderer's own chunk under a curse of this kind (km from its heart), if any; `lay` edits that chunk. */
function play(curse?: { type: string; km: number }, lay?: (c: ChunkData) => void): PlaySession {
  const restore = readSave(fixture);
  const o: PlayOptions = { site, tile: [X, Y], sites: [], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession({ ...world, bus: new MessageDispatcher() }, host, o);
  for (let cy = cy0 - 2; cy <= cy0 + 2; cy++) for (let cx = cx0 - 2; cx <= cx0 + 2; cx++) {
    const c = { cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [], ms: 0 } as ChunkData;
    if (cx === cx0 && cy === cy0) {
      if (curse) {
        const cu: ChunkCurse = { heart: 2, type: curse.type, region: 'the Grey Wood', heartName: 'Ashby', km: curse.km, mask: new Uint8Array(N).fill(128), ground: c.ground.slice(), object: c.object.slice() };
        for (let k = 0; k < N; k++) {
          cu.object[k] = k % 7 === 0 ? O('tree_broadleaf') : 0;
          c.ground[k] = G('blighted');
          c.object[k] = k % 7 === 0 ? O('tree_dead') : 0;
        }
        c.curse = cu;
      }
      lay?.(c);
    }
    s.map.add(c);
  }
  // Clear of the fixture's own camp and its changes to the map.
  s.map.importChanges([]);
  s.game.z = null;
  s.state.mode = 'local';
  s.game.ambient = { light: 1, range: 30 };
  s.field.stepMs = 0;
  s.advance(1);
  return s;
}
const log = (s: PlaySession) => s.hud.log.map((l) => l.text).join(' | ');
const burns = (s: PlaySession) => (s.player?.get(Health)?.d.wounds ?? []).filter((x) => x.kind === 'burn').length;

console.log('\nunderfoot');
{
  const s = play(undefined, (c) => {
    c.ground[kOf(X + 1, Y)] = G('lava_crust');
    c.ground[kOf(X + 3, Y)] = G('lava');
  });
  let burnt = 0;
  for (let i = 0; i < 60 && !burnt; i++) {
    s.game.move(1, 0);
    s.game.move(-1, 0);
    burnt = burns(s);
  }
  ok(burnt > 0 && /crust breaks/.test(log(s)), 'a thin lava crust breaks underfoot in the end, and burns');
  s.game.px = X + 2;
  s.game.py = Y;
  ok(!s.game.move(1, 0) && s.game.px === X + 2 && /molten lava/i.test(log(s)), 'molten lava blocks the way');
  s.dispose();
}
{
  const s = play(undefined, (c) => {
    c.ground[kOf(X + 1, Y)] = G('snow');
    c.object[kOf(X + 1, Y)] = O('snow_bridge');
  });
  let broke = false;
  for (let i = 0; i < 40 && !broke; i++) {
    s.game.move(1, 0);
    broke = OBJECT_TILES[s.map.objectAt(X + 1, Y, null)].name === 'crevasse';
    if (!broke) s.game.move(-1, 0);
  }
  ok(broke && s.game.px === X && /crevasse/.test(log(s)), `snow over a hidden crevasse gives way; the wanderer ends back where they stepped from, the crevasse open (${log(s).split(' | ').filter((l) => /crevasse|ice/.test(l)).slice(-2).join(' / ')})`);
  ok(!s.game.move(1, 0) && s.game.px === X, 'and an open crevasse blocks the way');
  s.dispose();
}
{
  const s = play(undefined, (c) => {
    c.object[kOf(X + 1, Y)] = O('geyser');
  });
  let t = s.game.time;
  while (!geyserAt(X + 1, Y, t).erupting) t += 30;
  ok(!geyserAt(X + 1, Y, t + 200).erupting || !geyserAt(X + 1, Y, t - 200).erupting, 'a geyser erupts now and then, for a little while');
  s.game.time = t;
  s.advance(1);
  ok(burns(s) > 0 && /scalding/.test(log(s)), 'standing beside a geyser when it goes up scalds');
  s.dispose();
}

console.log('\nunder a curse');
{
  const s = play({ type: 'blight', km: 2 });
  s.advance(1);
  ok(!!s.curses.at(X, Y) && /You come into the Grey Wood/.test(log(s)), `coming into a cursed land is told (${log(s).split(' | ').find((l) => /Grey Wood/.test(l))})`);
  ok(/Nothing grows in the Grey Wood/.test(s.curses.noForage(X, Y) ?? ''), 'nothing to forage under the Withering');
  s.game.time += 3 * 3600;
  s.advance(1);
  ok(s.curses.liftAt(X, Y) && s.curses.lifted.has(2), 'the rites at the heart lift the curse from the whole land');
  ok(!!s.curses.at(X, Y) && GROUND_TILES[s.map.ground(X, Y)].name === 'blighted', 'but the land, two kilometres out, is not healed at once');
  s.game.time += 86400;
  s.advance(1);
  ok(!s.curses.at(X, Y) && GROUND_TILES[s.map.ground(X, Y)].name === 'grass' && s.curses.noForage(X, Y) === null, 'a day later the healing has come this far: the grass is back, and things to forage');
  ok(OBJECT_TILES[s.map.object(cx0 * CHUNK, cy0 * CHUNK)].name === 'tree_broadleaf', 'and the dead trees are living trees again');
  const saved = s.curses.export();
  s.curses.import([]);
  ok(s.curses.lifted.size === 0, 'forgotten');
  s.curses.import(saved);
  ok(s.curses.lifted.get(2) !== undefined, 'and kept in the save');
  s.dispose();
}
{
  const s = play({ type: 'blight', km: 40 });
  ok(!s.curses.liftAt(X, Y) && s.curses.lifted.size === 0, 'a cursed place far from the heart lifts no land\'s curse');
  s.dispose();
}
{
  const s = play({ type: 'drowning', km: 20 }, (c) => {
    for (let x = X + 3; x <= X + 5; x++) c.ground[kOf(x, Y + 2)] = G('black_water');
  });
  const tr = s.player?.get(Traits);
  if (tr) (tr.d.traits as Record<string, number>).willpower = 2;
  s.game.time = Math.ceil(s.game.time / 86400) * 86400 + 22 * 3600;
  s.advance(1);
  let drawn = false;
  for (let h = 0; h < 30 && !drawn; h++) {
    s.game.time += 3600;
    s.advance(1);
    drawn = GROUND_TILES[s.map.ground(s.game.px, s.game.py)].name === 'black_water';
    if (!drawn) {
      s.game.px = X;
      s.game.py = Y;
      s.game.time = Math.floor(s.game.time / 86400) * 86400 + 22 * 3600 + (h % 6) * 3600;
    }
  }
  ok(drawn && /no memory of walking there/.test(log(s)), 'the Drowned Call: by night a weak will walks the wanderer into the water');
  s.dispose();
}

console.log('\nthe Long Winter and the Endless Maze');
{
  const s = play({ type: 'eternal-winter', km: 10 });
  const c0 = { warm: 22, cold: 4, precipSummer: 600, precipWinter: 600, windU: 0, windV: 0 };
  const cold = s.curses.climate({ ...c0, curse: { heart: 2, type: 'eternal-winter', km: 10 } });
  ok(cold.warm <= -4 && cold.cold <= -20, `the Long Winter: deep winter all the year (warmest month ${cold.warm} °C)`);
  ok(s.curses.climate({ ...c0, curse: { heart: 2, type: 'blight', km: 10 } }).warm === 22 && s.curses.climate(c0).warm === 22, 'no other curse, nor the land outside, changes the weather');
  s.curses.lift(2);
  s.game.time += 5 * 86400;
  ok(s.curses.climate({ ...c0, curse: { heart: 2, type: 'eternal-winter', km: 10 } }).warm === 22, 'lifted, and the healing come so far, summer comes back');
  s.dispose();
}
{
  const s = play({ type: 'wandering-roads', km: 20 });
  const sk = s.player?.get(Skills);
  if (sk) sk.d.levels.survival = 0;
  let lost = false;
  for (let i = 0; i < 600 && !lost; i++) {
    const dx = i % 40 < 20 ? 1 : -1;
    s.game.move(dx, 0);
    lost = Math.abs(s.game.px - X) > 30 || Math.abs(s.game.py - Y) > 30;
  }
  ok(lost && /lost your way|led you astray/.test(log(s)), `the Endless Maze: off the roads, the wanderer loses the way, and is somewhere else (${s.game.px - X}, ${s.game.py - Y} tiles off)`);
  s.dispose();
}
{
  const s = play();
  const sk = s.player?.get(Skills);
  if (sk) sk.d.levels.survival = 0;
  let strayed = 0;
  const st = { cx: 0, cy: 0, min: 10, way: '', ford: false, swim: false, biome: 6, sight: 3000, slope: 0, curse: { heart: 1, type: 'wandering-roads', km: 30 } } as unknown as RouteStep;
  const astray = s.travel.astray.bind(s.travel);
  s.travel.astray = (dx, dy) => {
    strayed++;
    astray(dx, dy);
  };
  for (let i = 0; i < 40; i++) s.curses.travelStep(st);
  ok(strayed > 0 && /not where you thought/.test(log(s)), `on the travel map, a journey through it goes astray (${strayed} of 40 steps)`);
  ok(s.curses.travelStep({ ...st, way: 'road' } as RouteStep) === 0, 'but not on a road');
  s.dispose();
}

if (failures) {
  console.log(`${failures} failed`);
  process.exit(1);
}
console.log('all land tests passed');
