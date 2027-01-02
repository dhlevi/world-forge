/**
 * Route choices (docs/backlog.md, T2; core local/travel.ts): on a real world, from a city to a place
 * some way off, the most direct route is shorter in steps than the quickest (and slower);
 * keeping to the roads walks more of its way on roads; going round rivers fords fewer of them; and
 * every route ends where it was asked to, with the minutes it takes to walk. Across the mountains,
 * the quickest route takes the road over a pass, and crosses less wild ground than the most direct.
 * npx tsx apps/game/scripts/route-test.ts (exits non-zero on a failure).
 */
import { passSpots } from '@worldforge/core/towns/country';
import { CHUNK, LocalWorld } from '@worldforge/core/local/chunk';
import { TravelGrid, wildness, type RouteOptions } from '@worldforge/core/local/travel';
import { generateWorld } from '@worldforge/core/gen/world';
import { failures, ok } from './harness';


const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
const city = w.settlements.filter((s) => s.tier === 'city').sort((a, b) => b.population - a.population)[0];
const local = new LocalWorld(w, city);
const grid = new TravelGrid(local);
const [sx, sy] = local.startTile();
const from: [number, number] = [Math.floor(sx / CHUNK), Math.floor(sy / CHUNK)];
// Points 8 to 20 km off in every direction, not on water, that can be reached.
const route = (to: [number, number], o: RouteOptions) => grid.route(from[0], from[1], to[0], to[1], 400000, o);
const targets: [number, number][] = [];
for (let k = 0; k < 24; k++) {
  const a = (k / 24) * Math.PI * 2, d = 85 + (k % 4) * 40;
  const to: [number, number] = [from[0] + Math.round(Math.cos(a) * d), from[1] + Math.round(Math.sin(a) * d)];
  if (!grid.cell(to[0], to[1]).blocked && route(to, {})) targets.push(to);
}
ok(targets.length >= 6, `places 8 to 20 km off to go to (${targets.length})`);
const onRoad = (r: { cells: [number, number][] }) => r.cells.filter(([x, y]) => ['road', 'track', 'street'].includes(grid.cell(x, y).way)).length;
const fords = (r: { cells: [number, number][] }) => r.cells.filter(([x, y]) => grid.cell(x, y).ford).length;
let all = true;
const steps = [0, 0], mins = [0, 0], road = [0, 0], ford = [0, 0];
for (const to of targets) {
  const fast = route(to, {})!, direct = route(to, { mode: 'direct' })!, roads = route(to, { mode: 'roads' })!, dry = route(to, { avoidFords: true })!;
  for (const r of [fast, direct, roads, dry]) if (!r || r.cells[r.cells.length - 1].join() !== to.join() || !(r.minutes > 0)) all = false;
  steps[0] += fast.cells.length;
  steps[1] += direct.cells.length;
  mins[0] += fast.minutes;
  mins[1] += direct.minutes;
  road[0] += onRoad(fast) / fast.cells.length;
  road[1] += onRoad(roads) / roads.cells.length;
  ford[0] += fords(fast);
  ford[1] += fords(dry);
}
ok(all, 'every choice gets there, with its minutes');
ok(steps[1] < steps[0] && mins[1] > mins[0], `the most direct takes fewer steps, and longer (${steps[1]} steps, ${Math.round(mins[1])} min; the quickest ${steps[0]}, ${Math.round(mins[0])} min)`);
ok(road[1] > road[0], `keeping to the roads walks more on them (${Math.round((road[1] / targets.length) * 100)}% against ${Math.round((road[0] / targets.length) * 100)}%)`);
ok(ford[1] <= ford[0], `going round rivers fords no more of them (${ford[1]} against ${ford[0]})`);

// From a town by a strait, toward another over the water a long way off: as near as the land goes, or not at all, and soon said
// (it was looked for once for every cell about the far side, for minutes, and the world answered nothing else).
{
  const by = w.settlements.find((s) => s.id === 't552')!, lw = new LocalWorld(w, by), g2 = new TravelGrid(lw), [tx, ty] = lw.tileAt(-92.974187, -45.440137), t = performance.now();
  const r = g2.routeToward(0, 0, Math.floor(tx / CHUNK), Math.floor(ty / CHUNK), 600), s = (performance.now() - t) / 1000;
  const d = (c: [number, number]) => Math.max(Math.abs(c[0] - Math.floor(tx / CHUNK)), Math.abs(c[1] - Math.floor(ty / CHUNK)));
  ok(s < 40, `a way over the water is not looked for long (${s.toFixed(1)} s)`);
  ok(!r || (r.partial && d(r.cells[r.cells.length - 1]) < d([0, 0])), 'and ends nearer, if there is one');
}

// Lines drawn about a place on the way (a siege): gone round, and not through; and a way that ends in them still found.
{
  let round = 0, tried = 0, into = 0;
  for (const to of targets) {
    const was = route(to, {}), mid = was?.cells[Math.floor(was.cells.length / 2)];
    if (!was || !mid || was.cells.length < 40) continue;
    tried++;
    const ll = local.frame.toLL([(mid[0] + 0.5) * CHUNK * 1.5, -(mid[1] + 0.5) * CHUNK * 1.5]), about = [{ lon: ll[0], lat: ll[1], km: 0.8 }], r2 = (800 / 96) ** 2;
    const way = route(to, { avoid: about }), end = route(mid, { avoid: about });
    if (way && way.cells.every(([x, y]) => (x - mid[0]) ** 2 + (y - mid[1]) ** 2 >= r2 - 12)) round++;
    if (end) into++;
  }
  ok(tried > 1 && round === tried, `what is to be gone round is gone round (${round} of ${tried})`);
  ok(into === tried, 'and a way into the midst of it is still found');
}

// Across the mountains: from one side of a pass to the other, some 8 km off its road either way.
{
  const spots = [...passSpots(local.towns).values()].flat();
  let tried = 0, viaPass = 0, lessWild = 0;
  for (const p of spots) {
    if (tried >= 4) break;
    const near = w.settlements.filter((t) => t.tier === 'city' || t.tier === 'town').sort((a, b) => Math.hypot(a.lon - p.lon, a.lat - p.lat) - Math.hypot(b.lon - p.lon, b.lat - p.lat))[0];
    const lw = new LocalWorld(w, near), g2 = new TravelGrid(lw);
    const [tx, ty] = lw.tileAt(p.lon, p.lat);
    const pc = [Math.floor(tx / CHUNK), Math.floor(ty / CHUNK)];
    const ux = Math.cos(p.dir + Math.PI / 2), uy = -Math.sin(p.dir + Math.PI / 2), d = 80;
    const a: [number, number] = [Math.round(pc[0] + ux * d), Math.round(pc[1] + uy * d)], b: [number, number] = [Math.round(pc[0] - ux * d), Math.round(pc[1] - uy * d)];
    if (!wildness(g2.cell(Math.round((a[0] + b[0]) / 2 + ux * 20), Math.round((a[1] + b[1]) / 2 + uy * 20))) && !wildness(g2.cell(Math.round((a[0] + b[0]) / 2 - ux * 20), Math.round((a[1] + b[1]) / 2 - uy * 20)))) continue;
    const fast = g2.route(a[0], a[1], b[0], b[1], 400000, {}), direct = g2.route(a[0], a[1], b[0], b[1], 400000, { mode: 'direct' });
    if (!fast || !direct) continue;
    tried++;
    const wf = fast.cells.filter(([x, y]) => wildness(g2.cell(x, y))).length, wd = direct.cells.filter(([x, y]) => wildness(g2.cell(x, y))).length;
    if (fast.cells.some(([x, y]) => Math.max(Math.abs(x - pc[0]), Math.abs(y - pc[1])) < 15)) viaPass++;
    if (wf < wd) lessWild++;
  }
  ok(tried >= 2 && viaPass === tried, `across the mountains, the quickest route goes by the pass (${viaPass} of ${tried})`);
  ok(lessWild === tried, `and over less wild ground than the most direct (${lessWild} of ${tried})`);
}

console.log(failures ? `\n${failures} failed` : '\nall route tests passed');
process.exit(failures ? 1 : 0);
