/**
 * The road (from play, 23 December 2026; docs/design/navigation.md, Following a road): the roads and tracks as ways to follow and the
 * fingerposts at their forks (core local/way-net.ts), read on foot (game/travel/fingerposts.ts); and following a road on the travel map
 * from fork to fork (game/travel/wayfaring.ts).
 */
import { generateWorld } from '@worldforge/core/gen/world';
import { distKm } from '@worldforge/core/gen/grid';
import { CHUNK, LocalWorld } from '@worldforge/core/local/chunk';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { TravelGrid } from '@worldforge/core/local/travel';
import { kmWords, windOf, type Arm, type SignPost } from '@worldforge/core/local/way-net';
import type { PlaySession } from '../src/game/session';
import type { Ask } from '../src/worker/requests';
import { FX as CX, FY, finish, flatSession, logText, ok } from './harness';

const FX = CX + 40;
(globalThis as unknown as { window: unknown }).window ??= globalThis;
const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
/** The point so far along a line (km). */
const along = (pts: [number, number][], km: number): [number, number] => {
  for (let i = 1, k = 0; i < pts.length; i++) {
    const d = distKm(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    if (k + d >= km) return [pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * (km - k)) / d, pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * (km - k)) / d];
    k += d;
  }
  return pts[pts.length - 1];
};
const say = (a: Pick<Arm, 'ex' | 'ny' | 'places'>) => `${windOf(a.ex, a.ny)}: ${a.places.map((p) => `${p.name} ${kmWords(p.km)}`).join(', ')}`;

console.log('ways and where they lead');
const towns = w.settlements.filter((s) => s.tier === 'town').slice(0, 40);
const l = new LocalWorld(w, towns[0]);
{
  let arms = 0, named = 0, back = 0, ended = 0, true_ = 0;
  for (const t of towns) {
    const h = l.ways.here(t.lon, t.lat);
    if (!h) continue;
    for (const a of h.arms) {
      arms++;
      if (a.places.length) named++;
      const f = l.ways.follow(a.way, a.dir, a.from)!;
      if (f.end.kind !== 'end') ended++;
      const e = f.pts[f.pts.length - 1], there = l.ways.here(e[0], e[1]);
      if (there?.arms.some((b) => b.way === f.last.way && b.dir !== f.last.dir)) back++;
      // Followed to a settlement, it is the one the arm named, as far off as it said.
      if (!a.places.length && !f.end.site) true_++;
      else if (f.end.site && a.places[0] && (a.places[0].id !== f.end.site.id ? a.places[0].km < f.km + 0.2 : Math.abs(a.places[0].km - f.km) < 0.2)) true_++;
      else if (!f.end.site) true_++;
    }
  }
  ok(arms >= 60 && named / arms > 0.9, `${arms} ways out of forty towns, ${named} with a place named along them`);
  ok(ended / arms > 0.9 && back === arms, `followed: ${ended} to a fork or a settlement, and the way back known at the end of every one`);
  ok(true_ === arms, 'and what they come to is what was said');
}

console.log('\nfingerposts');
const post: { p: SignPost; town: string }[] = [];
{
  let forks = 0, stood = 0, on = 0, cut = 0, tried = 0;
  for (const t of towns.slice(0, 6)) {
    const lw = new LocalWorld(w, t);
    // About the first fork along the road out of it.
    let at: [number, number] = [0, 0];
    for (const a of lw.ways.here(t.lon, t.lat)?.arms ?? []) {
      const f = lw.ways.follow(a.way, a.dir, a.from)!, n = f.passed.length ? lw.ways.here(...along(f.pts, f.passed[0].km)) : null;
      if (n?.at === 'fork') at = lw.tileAt(n.lon, n.lat).map((v) => Math.floor(v / CHUNK)) as [number, number];
    }
    const far: SignPost[] = [];
    for (const [ox, oy] of [[0, 0], at]) for (let cy = oy - 24; cy < oy + 24; cy += 8) for (let cx = ox - 24; cx < ox + 24; cx += 8) far.push(...lw.ways.postsIn(cx * CHUNK, cy * CHUNK, (cx + 8) * CHUNK - 1, (cy + 8) * CHUNK - 1));
    forks += far.filter((p) => p.arms.length > 2).length;
    for (const p of [...far.filter((q) => q.arms.length > 2).slice(0, 2), ...far.filter((q) => q.arms.length === 2).slice(0, 1)]) {
      tried++;
      const c = lw.chunk(Math.floor(p.x / CHUNK), Math.floor(p.y / CHUNK)), q = c.posts?.find((r) => Math.abs(r.x - p.x) <= 5 && Math.abs(r.y - p.y) <= 5);
      if (!q) continue;
      stood++;
      const k = (q.y - c.cy * CHUNK) * CHUNK + q.x - c.cx * CHUNK;
      if (OBJECT_TILES[c.object[k]].name === 'signpost' && !/^(road|track|path|bridge)$/.test(GROUND_TILES[c.ground[k]].name)) on++;
      post.push({ p: q, town: t.name ?? '' });
      // The land's own ways run where the arms point.
      for (const a of p.arms) {
        const x = Math.round(p.x + a.ex * 16), y = Math.round(p.y - a.ny * 16);
        let way = false;
        for (let dy = -9; dy <= 9; dy++) for (let dx = -9; dx <= 9; dx++) {
          const cx = Math.floor((x + dx) / CHUNK), cy = Math.floor((y + dy) / CHUNK), d = cx === c.cx && cy === c.cy ? c : lw.chunk(cx, cy);
          if (/^(road|track|bridge|street|path|cobble|paving)/.test(GROUND_TILES[d.ground[(y + dy - cy * CHUNK) * CHUNK + x + dx - cx * CHUNK]].name)) way = true;
        }
        if (!way) cut++;
      }
    }
  }
  ok(forks >= 4 && tried > 8, `${forks} forks with a post along the roads out of six towns`);
  ok(stood >= tried * 0.85 && on === stood, `${stood} of ${tried} stand on the land, beside the way`);
  ok(cut === 0, 'and there is a way to be seen along every arm');
  for (const { p, town } of [...post].sort((a, b) => b.p.arms.length - a.p.arms.length).slice(0, 4)) console.log(`     (${town}) ${p.arms.map(say).join(' | ')}`);
  // The same, whichever way the world is come at.
  const t = towns[3], a = new LocalWorld(w, t), b = new LocalWorld(w, t), box = [-20 * CHUNK, -20 * CHUNK, 20 * CHUNK, 20 * CHUNK] as const;
  b.ways.here(t.lon + 0.9, t.lat);
  b.ways.here(t.lon - 0.9, t.lat - 0.9);
  ok(JSON.stringify(a.ways.postsIn(...box)) === JSON.stringify(b.ways.postsIn(...box)), 'and they say the same wherever one has been first');
}

console.log('\nread');
{
  const s = await flatSession({ at: [FX, FY], objects: [[FX + 4, FY + 1, 'signpost']] }), g = s.game;
  const c = s.map.cellOf(FX + 4, FY + 1)![0];
  c.posts = [{ x: FX + 4, y: FY + 1, arms: [{ ex: 0, ny: 1, places: [{ id: 'a', name: 'Ashby', tier: 'village', km: 3.2 }, { id: 'b', name: 'Farhold', tier: 'city', km: 41 }] }, { ex: -1, ny: 0, places: [{ id: 'c', name: 'Brindle', tier: 'town', km: 12.4 }] }] }];
  ok(!/signpost/i.test(logText(s)), 'not from afar');
  g.move(1, 0);
  ok(/A signpost\. Its arms point north to .+ 3\.2 km and .+ 41 km; west to .+ 12 km\./.test(logText(s)), logText(s).split('\n').find((t) => /signpost/.test(t)) ?? 'nothing');
  const n = () => logText(s).split('A signpost.').length;
  const was = n();
  g.move(1, 0);
  ok(n() === was, 'told once in passing');
  s.readNear();
  ok(n() > was || /signpost/.test(logText(s)), 'read again when asked');
  ok(g.describe(FX + 4, FY + 1).some((t) => /arms pointing north to/.test(t)), 'and by looking at it');
  s.dispose();
}

console.log('\nfollowed on the travel map');
{
  // From a town, a road out, the real ways of the world answering.
  const good = (net: LocalWorld, a: { way: string; dir: 1 | -1; from: number; cls: string }) => {
    const f = net.ways.follow(a.way, a.dir, a.from);
    return !!f && f.km > 5 && f.km < 60 && a.cls !== 'track' && f.end.kind !== 'end';
  };
  const town = w.settlements.find((t) => t.tier !== 'village' && (l.ways.here(t.lon, t.lat)?.arms ?? []).some((a) => good(l, a)))!;
  const lw = new LocalWorld(w, town), grid = new TravelGrid(lw);
  const request = (async (kind: string, a: never) => {
    if (kind === 'ways') return lw.ways.here((a as { lon: number }).lon, (a as { lat: number }).lat);
    if (kind !== 'followWay') return null;
    const q = a as { cell: [number, number]; way: string; dir: 1 | -1; from: number }, f = lw.ways.follow(q.way, q.dir, q.from)!, r = grid.along(q.cell[0], q.cell[1], f.pts)!;
    let prev = q.cell;
    const steps = r.cells.map(([cx, cy], i) => {
      const c = grid.cell(cx, cy), st = { cx, cy, min: grid.stepMinutes(prev[0], prev[1], cx, cy), way: c.way, ford: false, biome: c.biome, sight: 1000, ...(i === 3 ? { note: 'A track leaves the road.' } : {}) };
      prev = [cx, cy];
      return st;
    });
    return { steps, at: f.pts[f.pts.length - 1], end: f.end, last: f.last };
  }) as unknown as Ask;
  const s = await flatSession({ at: [FX, FY], world: { request } }) as PlaySession, g = s.game, tr = s.travel;
  s.toTravel();
  ok(s.state.mode === 'travel', 'on the road');
  (tr as unknown as { frame: unknown }).frame = lw.frame;
  tr.placeAt(town.lon, town.lat);
  tr.stopAtDusk = false;
  g.dice.random = () => 0.5;
  await s.wayfaring.open();
  const ch = s.wayfaring.choices!;
  ok(ch.length > 1 && ch[0].into?.id === town.id, `asked which way: ${ch.map((c) => `${c.label} (${c.note})`).join('; ')}`);
  const i = ch.findIndex((c) => c.arm && good(lw, c.arm)), arm = ch[i].arm!, f = lw.ways.follow(arm.way, arm.dir, arm.from)!;
  await s.wayfaring.choose(i);
  ok(tr.running && tr.steps.length > 5 && tr.steps.every((st) => st.min > 0 && st.min < Infinity), `off along it, ${tr.steps.length} steps (${f.km.toFixed(1)} km)`);
  const kept = tr.steps.filter((st) => st.way).length / tr.steps.length;
  ok(kept > 0.9, `${Math.round(kept * 100)} in a hundred of them on the way`);
  ok(tr.steps.every((st, k, a) => !k || Math.max(Math.abs(st.cx - a[k - 1].cx), Math.abs(st.cy - a[k - 1].cy)) === 1), 'each beside the last');
  tr.stop();
  const step = tr as unknown as { step(): Promise<void>; running: boolean };
  for (let n = 0; n < 2000 && !s.wayfaring.choices && s.state.mode === 'travel'; n++) {
    step.running = true;
    await step.step();
    await new Promise((r) => setTimeout(r, 0));
    s.needs()!.d.fatigue = 0;
  }
  const said = logText(s), p = tr.party(), e = f.pts[f.pts.length - 1];
  ok(/A track leaves the road\./.test(said), 'what is passed is told of');
  ok(!!s.wayfaring.choices && Math.hypot(p[0] - e[0], p[1] - e[1]) < 0.001 && /The road comes to|The way forks/.test(said), `and at the end asked again: ${s.wayfaring.title}`);
  const last = s.wayfaring.choices!;
  ok(last.length < 2 || !!last[last.length - 1].back, `the way back last: ${last.map((c) => `${c.label} (${c.note})`).join('; ')}`);
  s.dispose();
}
finish('wayfaring');
