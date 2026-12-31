/**
 * Nomads (docs/design/weather-and-world.md, The peoples of the land): camps in place of villages in
 * their country, few towns, and those taken from others; tents one can walk into; fewer people where
 * the land is thinly peopled; and worlds of the generator before them made as they were.
 * npx tsx apps/game/scripts/nomads-test.ts (exits non-zero on a failure).
 */
import { cellAt } from '@worldforge/core/gen/grid';
import { generateWorld } from '@worldforge/core/gen/world';
import type { Settlement } from '@worldforge/core/gen/settlements';
import { CHUNK, LocalWorld } from '@worldforge/core/local/chunk';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { CULTURES } from '@worldforge/core/names/cultures';
import { readSettingsQuery, settingsQuery, type WorldSettings } from '@worldforge/core/settings';
import { TownManager } from '@worldforge/core/towns/manager';
import { GENERATOR_VERSION, OLDEST_GEN } from '@worldforge/core/version';
import { townAccount } from '../src/worker/sites';
import { finish, ok } from './harness';

const settings: WorldSettings = { seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 };
const make = (more: Partial<WorldSettings> = {}) => generateWorld({ ...settings, ...more }, () => {});
const show = !!process.env.SHOW;

console.log('the settings');
{
  const back = { ...settings };
  readSettingsQuery(back, settingsQuery({ ...settings, density: 0.4, gen: OLDEST_GEN }));
  ok(back.density === 0.4 && back.gen === OLDEST_GEN, 'how thickly peopled, and which generator, are kept with a world');
  ok(!settingsQuery({ ...settings, gen: GENERATOR_VERSION }).includes('gen='), 'the latest generator goes without saying');
}

console.log('a world as it was made before');
{
  const old = make({ gen: OLDEST_GEN });
  ok(!CULTURES.some((c) => c.nomad) && !old.settlements.some((s) => s.rulers !== undefined), 'no nomads in it');
}

console.log('thinly peopled');
const full = make().settlements.length;
{
  const thin = make({ density: 0.4 });
  console.log(`  ${full} cities and towns; ${thin.settlements.length} at a density of 0.4`);
  ok(thin.settlements.length < full * 0.6 && thin.settlements.length > full * 0.2, 'far fewer towns');
}

console.log('the nomads\' country');
const w = make({ seed: 'river' });
const g = { W: w.raster.W, H: w.raster.H }, cultureAt = (s: Settlement) => CULTURES[w.raster.culture[cellAt(g, s.lon, s.lat)]];
{
  ok(CULTURES.some((c) => c.nomad), 'there are nomad peoples');
  let land = 0, theirs = 0;
  for (let c = 0; c < w.raster.culture.length; c++) if (w.raster.height[c] > 0 && !w.raster.newWorld[c]) {
    land++;
    if (CULTURES[w.raster.culture[c]]?.nomad) theirs++;
  }
  const old = w.settlements.filter((s) => !s.newWorld && !s.colony && !s.deep), here = old.filter((s) => cultureAt(s)?.nomad), taken = here.filter((s) => s.rulers !== undefined);
  console.log(`  ${(theirs / land * 100).toFixed(0)}% of the Old World's land, ${(here.length / old.length * 100).toFixed(1)}% of its towns; ${taken.length} of ${here.length} taken from others`);
  ok(here.length / old.length < (theirs / land) * 0.6, 'far fewer towns to the land than elsewhere');
  ok(taken.length > here.length * 0.7, 'and most of them built by others');
  ok(taken.every((s) => !CULTURES[s.culture!].nomad && CULTURES[s.rulers!].nomad), 'taken by nomads, from the settled');
  const line = townAccount(w, taken[0]).find((x) => /taken by/.test(x));
  console.log(`  ${line}`);
  ok(!!line, 'and folk tell of it');
}

console.log('their camps');
{
  const tm = new TownManager(w as never);
  const camps: Settlement[] = [];
  let farms = 0;
  for (const s of w.settlements.filter((x) => cultureAt(x)?.nomad && !x.deep).filter((_, i) => i % 12 === 0).slice(0, 40)) {
    const box = { west: s.lon - 0.5, south: s.lat - 0.5, east: s.lon + 0.5, north: s.lat + 0.5 };
    tm.update(box, 9, 1e6);
    for (const v of tm.regionSites(box, 400) as Settlement[]) {
      if (v.tier !== 'village' || camps.includes(v)) continue;
      if (v.kind === 'nomad') camps.push(v);
      else if (v.kind === 'farming' && cultureAt(v)?.nomad && !v.colony) farms++;
    }
  }
  console.log(`  ${camps.length} camps, ${farms} farming villages; ${camps.slice(0, 6).map((v) => v.name).join(', ')}`);
  ok(camps.length > 10 && farms <= camps.length * 0.1, 'camps, and hardly a farming village');
  const uses = new Set<string>(), tents: number[] = [];
  let poor = 0;
  const one = [...new Map(camps.map((c) => [cultureAt(c).id, c])).values()];
  for (const v of [...one, ...camps.slice(0, 26)]) {
    const feats = tm.planOf(v) as unknown as { kind?: string; properties?: Record<string, unknown> }[];
    const b = feats.map((f) => (f.properties ?? f) as Record<string, unknown>).filter((p) => p.kind === 'building' || p.use);
    const n = b.filter((p) => ['yurt', 'tipi', 'blacktent'].includes(String(p.use)));
    n.forEach((p) => uses.add(String(p.use)));
    tents.push(n.length);
    if (n.length < 4) poor++;
  }
  console.log(`  tents: ${tents.join(' ')} (${[...uses].join(', ')})`);
  ok(uses.has('yurt') && uses.has('tipi'), 'yurts on the plains, tall hide tents in the woods');
  ok(poor <= 2, 'each of a handful of tents or more');
  // Walked into: every tent has a way in, and floor within.
  let panes = 0, walls = 0, doors = 0, shut = 0, looked = 0;
  for (const v of [...one, ...camps.slice(0, 2)]) {
    const lw = new LocalWorld(w, v), R = 2, at = (x: number, y: number) => {
      const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK), c = lw.chunk(cx, cy), k = (y - cy * CHUNK) * CHUNK + x - cx * CHUNK;
      return { g: GROUND_TILES[c.ground[k]], o: OBJECT_TILES[c.object[k]] };
    };
    const [sx, sy] = lw.startTile(), L = R * CHUNK - 1;
    const open = (x: number, y: number) => {
      const t = at(x, y);
      return t.g.pass && (t.o.name === 'none' || t.o.pass || /door|flap|gate/.test(t.o.name));
    };
    const seen = new Set([`${sx},${sy}`]), todo: [number, number][] = [[sx, sy]];
    for (const [x, y] of todo) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = `${x + dx},${y + dy}`;
      if (seen.has(k) || Math.abs(x + dx - sx) > L || Math.abs(y + dy - sy) > L || !open(x + dx, y + dy)) continue;
      seen.add(k);
      todo.push([x + dx, y + dy]);
    }
    for (let y = sy - 60; y <= sy + 60; y++) {
      let row = '';
      for (let x = sx - 60; x <= sx + 60; x++) {
        const t = at(x, y);
        if (/wall_(felt|hide)/.test(t.o.name)) walls++;
        if (t.o.name === 'window') panes++;
        if (/door/.test(t.o.name)) {
          doors++;
          if (!seen.has(`${x},${y}`)) shut++;
        }
        if (show && Math.abs(y - sy) < 40) row += t.o.name === 'none' ? (/floor|rug|felt/.test(t.g.name) ? '_' : t.g.name === 'dirt' ? ':' : '.') : /wall/.test(t.o.name) ? '#' : /door/.test(t.o.name) ? '+' : t.o.glyph;
      }
      if (row) console.log(row);
    }
    looked++;
    if (show) console.log(`${v.name}: ${cultureAt(v).id}`);
  }
  console.log(`  ${looked} camps walked: ${walls} tiles of tent wall, ${doors} doors, ${shut} not reached`);
  ok(walls > 200 && doors > 12, 'their walls are of felt and hide');
  ok(!panes, 'with no windows in them');
  ok(shut <= doors * 0.03, 'and every tent can be walked into');
}

finish('nomad');
