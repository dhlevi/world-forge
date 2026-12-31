/**
 * Places worth finding (core lairs/wonders.ts; docs/design/weather-and-world.md): druids', dryads' and
 * witches' groves, great oases, stepped pools, geyser basins and coloured lakes: how many there are and
 * where, laid on the local map, walked into, with their keepers; and none in a world made before them.
 * npx tsx apps/game/scripts/places-test.ts (exits non-zero on a failure).
 */
import { Biome } from '@worldforge/core/gen/biomes';
import { generateWorld } from '@worldforge/core/gen/world';
import { type LairSite } from '@worldforge/core/lairs/base';
import { lairMap } from '@worldforge/core/lairs/lair';
import { type Wonder, wonderOf, WONDERS } from '@worldforge/core/lairs/wonders';
import { CHUNK, LocalWorld } from '@worldforge/core/local/chunk';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { TownManager } from '@worldforge/core/towns/manager';
import { groveNote } from '../src/game/travel/travel-ui';
import { stepBetween } from '../src/game/draw/levels';
import { folkOf } from '../src/game/below/dwellers';
import { groveWord, placeLayout } from '../src/worker/place-layout';
import { finish, ok } from './harness';

const make = (gen?: number) => generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512, ...(gen ? { gen } : {}) }, () => {});
const KINDS = Object.keys(WONDERS) as Wonder[];
const w = make(), r = w.raster;

/** The places of the blocks where the ground is of a kind, a number of blocks spread over the world. */
function sought(tm: TownManager, is: (c: number) => boolean, n: number): LairSite[] {
  const cells: number[] = [];
  for (let c = 0; c < r.height.length; c++) if (r.height[c] > 0 && is(c)) cells.push(c);
  const seen = new Set<string>(), out: LairSite[] = [];
  for (let k = 0; k < n && cells.length; k++) {
    const c = cells[Math.floor((k + 0.5) * cells.length / n)];
    const bx = Math.floor(((c % r.W) + 0.5) / r.W * 360 - 180), by = Math.floor(90 - (Math.floor(c / r.W) + 0.5) / r.H * 180);
    if (seen.has(`${bx},${by}`)) continue;
    seen.add(`${bx},${by}`);
    out.push(...tm.blockAt(bx, by).lairs.filter((l) => wonderOf(l.tags)));
  }
  return out;
}

console.log('where they are');
const tm = new TownManager(w);
const woods = sought(tm, (c) => r.biome[c] === Biome.TemperateForest || r.biome[c] === Biome.BorealForest, 60);
const all = [
  ...woods,
  ...sought(tm, (c) => r.biome[c] === Biome.Wetland || r.biome[c] === Biome.Mangrove, 40),
  ...sought(tm, (c) => r.biome[c] === Biome.HotDesert, 40),
  ...sought(tm, (c) => r.special[c] === 8, 40),
];
const count = new Map<Wonder, LairSite[]>();
for (const l of all) count.set(wonderOf(l.tags)!, [...(count.get(wonderOf(l.tags)!) ?? []), l]);
{
  for (const k of KINDS) console.log(`  ${k}: ${count.get(k)?.length ?? 0}; ${(count.get(k) ?? []).slice(0, 4).map((l) => l.en ?? l.name).join(', ')}`);
  ok(KINDS.every((k) => (count.get(k)?.length ?? 0) >= 2), 'every kind of place is found, where its ground is');
  ok(woods.length >= 30 && woods.length < 60 * 6, `one or two to a degree of the woods, on the whole (${woods.length} in 60)`);
  ok(all.every((l) => all.every((q) => q.id !== l.id || q.lon === l.lon)) && !all.some((l) => /Oasi\b/.test(l.en ?? '')), 'each with an id and a name of its own');
}

console.log('on the maps');
for (const k of KINDS) {
  const l = count.get(k)?.[0];
  if (!l) continue;
  const m = lairMap(l), lay = placeLayout(l);
  ok(m.outlines.length > 0 && m.rooms.length > 0 && lay.clearings.length > 0 && groveNote(groveWord(l)) === WONDERS[k].word, `${k}: ${m.rooms.map((q) => q.name).join(', ')}`);
}

console.log('walked into');
for (const k of KINDS) {
  let cut = 0, tried = 0, pools = 0, huts = 0, folk = 0, vents = 0;
  const hues = new Set<string>();
  for (const l of (count.get(k) ?? []).slice(0, 4)) {
    const lw = new LocalWorld(w, { lon: l.lon, lat: l.lat } as never), m = lairMap(l), [ex, ey] = lw.tileAt(l.lon, l.lat);
    const tw = Math.ceil(m.W / 1.5), th = Math.ceil(m.H / 1.5), ox = ex - Math.floor(tw / 2), oy = ey - Math.floor(th / 2);
    const at = (x: number, y: number) => {
      const c = lw.chunk(Math.floor(x / CHUNK), Math.floor(y / CHUNK)), i = (y - Math.floor(y / CHUNK) * CHUNK) * CHUNK + x - Math.floor(x / CHUNK) * CHUNK;
      return { g: GROUND_TILES[c.ground[i]], o: OBJECT_TILES[c.object[i]], l: Math.floor(c.elev[i] / 3) };
    };
    const open = (x: number, y: number) => {
      const t = at(x, y);
      return t.g.pass && (t.o.name === 'none' || t.o.pass);
    };
    // From the first place to every other, and out past the edge.
    const P = m.rooms.map((q): [number, number] => [ox + Math.floor(q.p[0] / 1.5), oy + Math.floor(q.p[1] / 1.5)]);
    const near = ([x, y]: [number, number]) => {
      for (let d = 0; d < 5; d++) for (let b = -d; b <= d; b++) for (let a = -d; a <= d; a++) if (open(x + a, y + b)) return [x + a, y + b] as [number, number];
      return [x, y] as [number, number];
    };
    const s = near(P[0]), seen = new Set([s.join()]), todo = [s];
    let out = false;
    for (const [x, y] of todo) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const nx = x + a, ny = y + b, key = `${nx},${ny}`;
      if (nx < ox - 12 || ny < oy - 12 || nx > ox + tw + 12 || ny > oy + th + 12) {
        out = true;
        continue;
      }
      if (seen.has(key) || !open(nx, ny) || stepBetween(at(x, y).l, at(nx, ny).l) === 'cliff' || (a && b && !open(nx, y) && !open(x, ny))) continue;
      seen.add(key);
      todo.push([nx, ny]);
    }
    tried++;
    if (!out || P.some((p) => !seen.has(near(p).join()))) {
      cut++;
      console.log(`  (cut off: ${l.en}, out ${out}, ${P.map((p) => seen.has(near(p).join())).join()})`);
    }
    for (let y = oy; y < oy + th; y++) {
      let row = '';
      for (let x = ox; x < ox + tw; x++) {
        const t = at(x, y);
        if (/^pool_|hot_spring/.test(t.g.name)) {
          pools++;
          hues.add(t.g.name);
        }
        if (t.o.name === 'geyser') vents++;
        if (t.o.name === 'cauldron' || t.o.name === 'rack') huts++;
        row += t.o.name !== 'none' ? t.o.glyph : ({ pool_blue: 'B', hot_spring: 'b', pool_green: 'G', pool_yellow: 'Y', pool_orange: 'O', sinter: ',', water_shallow: '~', black_water: '~', path: ':', planks: ':', floor_earth: '_', moss: ',' } as Record<string, string>)[t.g.name] ?? '.';
      }
      if (process.env.SHOW && tried === 1) console.log(row);
    }
    folk += m.rooms.filter((q) => (q.notes ?? []).some((n) => /druid|witch|travellers|pilgrim/.test(n.text) && folkOf(n.text))).length;
  }
  ok(tried > 0 && cut === 0, `${k}: ${tried} walked through, and out again`);
  if (k === 'pools' || k === 'lake' || k === 'geysers') ok(pools > 100 && hues.size >= (k === 'geysers' ? 2 : 4), `its waters of ${hues.size} colours (${pools} tiles)`);
  if (k === 'geysers') ok(vents > 10, `and ${vents} vents`);
  if (k === 'druid' || k === 'witch') ok(huts > 0 && folk > 0, `a hut lived in (${huts}), and its keeper there`);
}

console.log('a world made before them');
{
  const old = make(18), t = new TownManager(old);
  let n = 0;
  for (const l of woods.slice(0, 20)) n += t.blockAt(Math.floor(l.lon), Math.floor(l.lat)).lairs.filter((q) => wonderOf(q.tags)).length;
  ok(n === 0, 'has none');
}

finish('places');
