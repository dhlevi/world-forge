/**
 * The deep on foot (docs/design/underworld.md, U10 and U11), on a real world: the tunnels' chambers,
 * pockets and stretches walked from stop to stop; a cavern's wild ground, a kilometre and more of it
 * of its kind, crossed by its trails; and its levels: terraces with stairs up, a lake and a chasm's
 * cracks sunk below their shores and bridged where the ways cross, open air over a city's streets,
 * and drops bridged across the tunnels. (Apart from deep-test.ts, so that each keeps to its memory.)
 * npx tsx apps/game/scripts/deepfoot-test.ts (exits non-zero on a failure).
 */
import { CHUNK, LocalWorld } from '@worldforge/core/local/chunk';
import { townUnderground } from '@worldforge/core/dungeons/core';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { generateWorld } from '@worldforge/core/gen/world';
import { DEEP_Z } from '@worldforge/core/local/deep';
import { linePoint, nearestOn, stopTile } from '@worldforge/core/local/tunnels';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
const u = w.raster.underworld!;

// The wild deep on foot (U10): the tunnels' chambers, pockets and stretches; the caverns' wild
// ground, kilometres of it, crossed by the trails of their ways.
{
  /** A walk over the tiles at a level from one tile toward another, keeping within `band` tiles of a line (8 ways). */
  const walk = (lw: LocalWorld, z: number, from: [number, number], to: [number, number], inBand: (x: number, y: number) => boolean, cap = 400000) => {
    const tileOf = (x: number, y: number) => {
      const c = lw.chunk(Math.floor(x / CHUNK), Math.floor(y / CHUNK)), l = c.layers.find((q) => q.z === z), k = (y - Math.floor(y / CHUNK) * CHUNK) * CHUNK + (x - Math.floor(x / CHUNK) * CHUNK);
      return l ? { g: l.ground[k], o: l.object[k] } : { g: 0, o: 0 };
    };
    const pass = (x: number, y: number) => {
      const q = tileOf(x, y);
      return q.g > 0 && GROUND_TILES[q.g].pass && (!q.o || !!OBJECT_TILES[q.o].pass);
    };
    const key = (x: number, y: number) => (x + 2e6) * 4e6 + (y + 2e6);
    const seen = new Set([key(from[0], from[1])]), q: [number, number, number][] = [[from[0], from[1], 0]];
    const grounds = new Map<string, number>(), objects = new Map<string, number>();
    for (let h = 0; h < q.length && seen.size < cap; h++) {
      const [x, y, d] = q[h];
      const t = tileOf(x, y);
      grounds.set(GROUND_TILES[t.g].name, (grounds.get(GROUND_TILES[t.g].name) ?? 0) + 1);
      if (Math.abs(x - to[0]) <= 1 && Math.abs(y - to[1]) <= 1) return { steps: d, seen: seen.size, grounds, objects };
      for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const nx = x + ax, ny = y + ay, k = key(nx, ny);
        if (seen.has(k) || !inBand(nx, ny)) continue;
        seen.add(k);
        const o = tileOf(nx, ny).o;
        if (o) objects.set(OBJECT_TILES[o].name, (objects.get(OBJECT_TILES[o].name) ?? 0) + 1);
        if (pass(nx, ny)) q.push([nx, ny, d + 1]);
      }
    }
    return { steps: -1, seen: seen.size, grounds, objects };
  };
  // A natural tunnel of the upper deep: from one stop to the next on foot, its passage wider than a corridor.
  const ti = u.tunnels.findIndex((t) => !t.road && t.tier === 0 && t.b >= 0 && t.km > 40);
  const tt = u.tunnels[ti];
  const lt = new LocalWorld(w, { lon: tt.pts[0][0], lat: tt.pts[0][1] } as never);
  const line = lt.tunnelLineMap().get(ti)!;
  const s1 = stopTile(lt.tunnelLineMap(), u, ti, 1)!, s2 = stopTile(lt.tunnelLineMap(), u, ti, 2)!;
  const band = (x: number, y: number) => nearestOn(line, x, y).d <= 34;
  const r1 = walk(lt, DEEP_Z[0], s1, s2, band);
  const len = Math.hypot(s1[0] - s2[0], s1[1] - s2[1]);
  ok(r1.steps > 0 && r1.seen / len > 6, `${line.title}: walked from its first stop to its second (${r1.steps} steps for ${len.toFixed(0)} tiles of line); its passage some ${(r1.seen / len).toFixed(1)} tiles across on the average, with its chambers and pockets (${[...r1.grounds].map(([k, v]) => `${k} ${v}`).join(', ')})`);
  // The tunnels pass through stretches of fungus, crystal and flooded reach, now and then.
  let fungus = 0, crystal = 0, flooded = 0;
  for (let t2 = ti, n = 0; n < 6 && t2 < u.tunnels.length; t2++) {
    const x = u.tunnels[t2];
    if (x.road || x.tier !== 0 || x.b < 0 || x.km < 40) continue;
    n++;
    const l2 = lt.tunnelLineMap().get(t2)!;
    for (let f = 0.1; f < 0.9; f += 0.004) {
      const [px, py] = linePoint(l2, f), c = lt.chunk(Math.floor(px / CHUNK), Math.floor(py / CHUNK)), L = c.layers.find((q) => q.z === DEEP_Z[0]);
      if (!L) continue;
      const k = (py - Math.floor(py / CHUNK) * CHUNK) * CHUNK + (px - Math.floor(px / CHUNK) * CHUNK), gn = GROUND_TILES[L.ground[k]]?.name;
      if (gn === 'mycelium') fungus++;
      else if (gn === 'water_shallow') flooded++;
      for (let dx = -3; dx <= 3; dx++) if (OBJECT_TILES[L.object[Math.max(0, Math.min(CHUNK * CHUNK - 1, k + dx))]]?.name === 'crystal') crystal++;
    }
  }
  ok(fungus > 0 && flooded > 0 && crystal > 0, `along six tunnels, stretches of fungus wood (${fungus}), crystal (${crystal}) and flooded reach (${flooded}) where the line runs`);
  // A cavern's wild ground: of its kind, a kilometre and more about its heart, crossed by its ways.
  for (const kind of ['fungal', 'rift'] as const) {
    const n = u.nodes.find((q) => q.kind === kind && !q.city)!;
    const lw = new LocalWorld(w, { lon: n.lon, lat: n.lat } as never);
    const wc = lw.wildCaves()[n.id];
    const L = lw.deepPlan(`deep${n.id}`)!.landing!;
    const way = wc.lines.find((l) => l.len > wc.R * 3)!;
    const fromA = u.tunnels[way.ti].a === n.id;
    let goal: [number, number] = [0, 0];
    for (let s = 0; s < way.len; s += 2) {
      goal = linePoint(way, fromA ? s / way.len : 1 - s / way.len);
      if (Math.hypot(goal[0] - wc.x, goal[1] - wc.y) > wc.R * 1.25 + 6) break;
    }
    const r = walk(lw, wc.z, [L.x, L.y], goal, (x, y) => nearestOn(way, x, y).d <= 60 || Math.hypot(x - wc.x, y - wc.y) < 60, 600000);
    const kindGround = kind === 'fungal' ? (r.grounds.get('mycelium') ?? 0) : (r.grounds.get('lava_rock') ?? 0);
    ok(wc.R * 1.5 >= 900 && r.steps > wc.R * 0.9 && kindGround > 2000 && lw.wildAt(Math.round(wc.x + wc.R * 0.5), wc.y, wc.z) === wc,
      `${wc.title} (${kind}): its wild ground reaches ${(wc.R * 1.5 / 1000).toFixed(1)} km from its heart; out along ${way.title.replace(/^A /, 'a ')} on foot in ${r.steps} steps (${kindGround} tiles of its floor passed; ${[...r.objects].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k} ${v}`).join(', ')})`);
    ok(lw.deepWhere(Math.round(wc.x + wc.R * 0.6), wc.y, wc.z)?.toString() !== undefined && JSON.stringify(lw.deepWhere(Math.round(wc.x + wc.R * 0.6), wc.y, wc.z)) === JSON.stringify({ v: `n${n.id}` }), 'and one walking there is in the cavern, for the travel map of the deep');
  }
}

// Height and depth (U11): the caverns' terraces and what is sunk in them, on their levels, with
// stairs and bridges; open air over them and over the cities' streets; drops across the tunnels.
{
  const levelsAbout = (lw: LocalWorld, x: number, y: number, r: number) => {
    const out = new Map<number, Map<string, number>>(), pairs: string[] = [];
    const cx0 = Math.floor(x / CHUNK), cy0 = Math.floor(y / CHUNK);
    for (let i = -r; i <= r; i += 2) for (let j = -r; j <= r; j += 2) {
      const ch = lw.chunk(cx0 + i, cy0 + j);
      for (const l of ch.layers) {
        const m = out.get(l.z) ?? out.set(l.z, new Map()).get(l.z)!;
        for (let k = 0; k < CHUNK * CHUNK; k++) {
          if (!l.ground[k]) continue;
          const g = GROUND_TILES[l.ground[k]].name, o = l.object[k] ? OBJECT_TILES[l.object[k]].name : '';
          m.set(g, (m.get(g) ?? 0) + 1);
          if (o) m.set(o, (m.get(o) ?? 0) + 1);
          // A stair's other end on the same tile, at another level.
          if (o === 'stairs_up' || o === 'stairs_down') {
            const back = o === 'stairs_up' ? 'stairs_down' : 'stairs_up';
            if (ch.layers.some((l2) => l2.z !== l.z && (o === 'stairs_up' ? l2.z > l.z : l2.z < l.z) && OBJECT_TILES[l2.object[k]]?.name === back)) pairs.push(`${l.z}`);
          }
        }
      }
    }
    return { out, pairs };
  };
  const count = (m: Map<number, Map<string, number>>, z: number, name: string) => m.get(z)?.get(name) ?? 0;
  // A fungal forest's terraces: floors one to three levels up, open air over the floor below them, stairs up.
  {
    const n = u.nodes.find((q) => q.kind === 'fungal' && !q.city)!, z = DEEP_Z[n.tier];
    const lw = new LocalWorld(w, { lon: n.lon, lat: n.lat } as never), c = lw.wildCaves()[n.id];
    const { out, pairs } = levelsAbout(lw, c.x, c.y, 4);
    const up = [1, 2, 3].map((d) => count(out, z + d, 'mycelium'));
    ok(up.every((v) => v > 100) && count(out, z + 1, 'air') > 1000 && pairs.length >= 4,
      `${c.title}: terraces of its forest at one, two and three levels up (${up.join(', ')} tiles), open air over the floor below them, and stairs between (${pairs.length} ends)`);
  }
  // A lake two levels down below its shores, a bridge where a way crosses it; a chasm's cracks four down.
  for (const [kind, down, under] of [['lake', 2, 'water_deep'], ['chasm', 4, 'cave_floor']] as const) {
    const n = u.nodes.find((q) => q.kind === kind && !q.city)!, z = DEEP_Z[n.tier];
    const lw = new LocalWorld(w, { lon: n.lon, lat: n.lat } as never), c = lw.wildCaves()[n.id];
    const { out, pairs } = levelsAbout(lw, c.x, c.y, 4);
    ok(count(out, z - down, under) > 500 && count(out, z, 'bridge') > 20 && count(out, z - 1, 'air') > 500 && pairs.length > 0,
      `${c.title} (${kind}): its ${kind === 'lake' ? 'water' : 'cracks'} ${down} levels down (${count(out, z - down, under)} tiles), open air above, ${count(out, z, 'bridge')} tiles of bridge where its ways cross, and stairs down (${pairs.length} ends)`);
  }
  // A city's streets under open air, three levels up.
  {
    const t0 = lw0Town();
    function lw0Town() {
      return new LocalWorld(w, { lon: 0, lat: 0 } as never).towns.deepSites().find((s2) => s2.deep && !s2.deep.hamlet && s2.deep.people === 'shadowelf')!;
    }
    const lw = new LocalWorld(w, { lon: t0.lon, lat: t0.lat } as never);
    const [tx, ty] = lw.tileAt(t0.lon, t0.lat), z = t0.deep!.z;
    const { out } = levelsAbout(lw, tx, ty, 2);
    ok([1, 2, 3].every((d) => count(out, z + d, 'air') > 500), `${t0.name}: open air over its streets to three levels up (${[1, 2, 3].map((d) => count(out, z + d, 'air')).join(', ')}), so that its towers look down on them`);
  }
  // A drop across a tunnel: a bridge over it, its floor three levels down.
  {
    let found = '';
    for (let ti2 = 0; ti2 < u.tunnels.length && !found; ti2++) {
      const t2 = u.tunnels[ti2];
      if (t2.road || t2.tier !== 0 || t2.b < 0 || t2.km < 20) continue;
      const lw = new LocalWorld(w, { lon: t2.pts[0][0], lat: t2.pts[0][1] } as never), l2 = lw.tunnelLineMap().get(ti2)!;
      for (let p = 0; p * 500 < Math.min(l2.len, 6000) && !found; p++) {
        const [px, py] = linePoint(l2, (p * 500 + 250) / l2.len);
        const { out } = levelsAbout(lw, px, py, 3);
        if (count(out, DEEP_Z[0], 'bridge') > 2 && count(out, DEEP_Z[0] - 3, 'cave_floor') + count(out, DEEP_Z[0] - 3, 'water_shallow') > 5 && count(out, DEEP_Z[0] - 1, 'air') > 5) found = `${l2.title}, ${Math.round(p * 500 * 1.5)} m along`;
      }
    }
    ok(!!found, `a drop across a tunnel, bridged, its floor three levels down: ${found}`);
  }
}

// D1 (9 December 2026): a great city's sewers go down, by the deeps below their warrens, to a way into
// a cavern of the upper deep.
{
  const t0 = performance.now();
  let found: { city: string; to: string } | null = null;
  // (Only a city one of whose sewers has its deeps: core dungeons/core.ts, `townUnderground`.)
  // (And of those, the nearest to a cavern of the upper deep, for its way to lead down to.)
  const nodeKm = (x: { lon: number; lat: number }) => Math.min(...w.raster.underworld!.nodes.filter((n) => n.tier === 0).map((n) => Math.hypot((n.lon - x.lon) * 111 * Math.cos((x.lat * Math.PI) / 180), (n.lat - x.lat) * 111)));
  const deepCity = w.settlements.filter((x) => x.tier === 'city' && !x.deep && townUnderground(x as never).some((d) => d.tags.includes('deeps'))).sort((a, b) => nodeKm(a) - nodeKm(b))[0];
  for (const s of deepCity ? [deepCity] : []) {
    const lw = new LocalWorld(w, s);
    const [tx, ty] = lw.tileAt(s.lon, s.lat);
    for (let dy = -6; dy <= 6 && !found; dy++) for (let dx = -6; dx <= 6 && !found; dx++) {
      for (const p of lw.placesBelow(tx + dx * CHUNK, ty + dy * CHUNK)) {
        const way = /\/sewer/.test(p.id) ? p.deepWays?.find((x) => x.node !== undefined) : undefined;
        if (way) found = { city: s.name ?? s.id, to: way.name };
      }
    }
    if (found) break;
  }
  ok(!!found, `under a great city, a sewer goes down to the deep (${found ? `${found.city}, to ${found.to}` : `none found under ${deepCity?.name ?? 'any city'}`}; ${Math.round(performance.now() - t0)} ms)`);
}

/** A local world kept for the checks below (one at a time: each is large). */
let lastLW: LocalWorld | null = null;
// D3 (9 December 2026): a few great cities keep a labyrinth, entered by the stair in its gatehouse on
// the city's plan, down to the keeper's hall.
{
  const t0 = performance.now();
  const labs = w.settlements.filter((x) => x.labyrinth);
  ok(labs.length >= 2 && labs.length <= 6 && labs.every((x) => x.tier === 'city'), `a few cities keep a labyrinth (${labs.map((x) => `${x.labyrinth!.en} in ${x.nameEn ?? x.name}`).join('; ')})`);
  const s = labs.sort((a, b) => a.population - b.population)[0];
  let found = '';
  if (s) {
    const lw = new LocalWorld(w, s);
    lastLW = lw;
    const [tx, ty] = lw.tileAt(s.lon, s.lat);
    for (let dy = -6; dy <= 6 && !found; dy++) for (let dx = -6; dx <= 6 && !found; dx++) {
      for (const p of lw.placesBelow(tx + dx * CHUNK, ty + dy * CHUNK)) {
        if (!/\/labyrinth$/.test(p.id)) continue;
        const hall = p.levels[0]?.rooms?.find((r) => r.name === "The keeper's hall");
        const up = p.levels[0] && [...p.levels[0].object].some((o) => OBJECT_TILES[o]?.name === 'stairs_up');
        if (hall && up && p.surface.some((q) => OBJECT_TILES[q.object!]?.name === 'stairs_down')) found = `${p.levels.length} rings, the keeper's hall at level ${p.levels[0].z}`;
      }
    }
  }
  ok(!!found, `under its gatehouse, a stair down to the keeper's hall (${s?.labyrinth?.en ?? 'none'}: ${found || 'not found'}; ${Math.round(performance.now() - t0)} ms)`);
}

// D4 (9 December 2026): most great cities keep an arena: its sand, its stands, and its school on the plan.
{
  const great = w.settlements.filter((x) => x.tier === 'city' && x.population >= 25000 && !x.delve && x.kind !== 'tribal');
  const ar = w.settlements.filter((x) => x.arena);
  const share = great.filter((x) => x.arena).length / Math.max(1, great.length);
  ok(share > 0.65 && share < 0.95, `most great cities keep an arena (${Math.round(share * 100)} in 100 of ${great.length}; ${ar.length} in all)`);
  const s = ar[0];
  const plan = s && lastLW ? (lastLW as unknown as { towns: { planOf(x: unknown): { properties: Record<string, unknown> }[] } }).towns.planOf(s) : [];
  ok(plan.some((f) => f.properties.kind === 'sand') && plan.filter((f) => f.properties.kind === 'stands').length === 2 && plan.some((f) => f.properties.role === 'arena'), `${s?.arena?.en ?? 'none'}: its sand, its stands and its school on the plan`);
}

if (failures) {
  console.log(`${failures} failure(s)`);
  process.exit(1);
}
console.log('All tests of the deep on foot passed.');
