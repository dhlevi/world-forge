/**
 * River crossings (docs/design/water.md, W3; core local/crossings.ts, local/chunk.ts, towns/city.ts,
 * local/travel.ts; game/ferries.ts): on a real world, makeshift crossings lie near settlements and
 * away from the roads, and only fallen logs over small rivers in the remote wild; the same world
 * always has the same ones; a bridge, footbridge or log is dry going from bank to bank on the local
 * map; a ferry has a landing and a bell on each bank; the travel map crosses by them (no swim); a
 * town a river runs through is one town on foot, its far side reached over a bridge; and a ferry's
 * fare is paid on the travel map.
 * npx tsx apps/game/scripts/crossings-test.ts (exits non-zero on a failure).
 */
import { CHUNK, LocalWorld, TILE_M, type Chunk } from '@worldforge/core/local/chunk';
import { BRIDGE_HALF_M, FERRY_HALF_M, FOOTBRIDGE_HALF_M, LOG_HALF_M, type Crossing } from '@worldforge/core/local/crossings';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { TravelGrid } from '@worldforge/core/local/travel';
import { generateWorld } from '@worldforge/core/gen/world';
import type { Settlement } from '@worldforge/core/gen/settlements';
import { journeyWords } from '../src/game/travel-ui';
import { FERRY_FARE } from '../src/game/ferries';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
const city = w.settlements.filter((s) => s.tier === 'city').sort((a, b) => b.population - a.population)[0];
const lw = new LocalWorld(w, city);
const M = 111320;
const distM = (a: { lon: number; lat: number }, b: { lon: number; lat: number }) => Math.hypot((a.lon - b.lon) * M * Math.cos((a.lat * Math.PI) / 180), (a.lat - b.lat) * 110540);

// ---- Where they lie.
const live = w.settlements.filter((s) => !s.deep && !s.abandoned);
const found = new Map<number, Crossing>();
for (const s of live.slice(0, 160)) for (const c of lw.crossings.near(s.lon, s.lat, 12000)) found.set(c.id, c);
const all = [...found.values()];
const kinds = (k: string) => all.filter((c) => c.kind === k);
ok(kinds('footbridge').length > 0 && kinds('bridge').length > 0 && kinds('ferry').length > 0, `footbridges, bridges and ferries by the settlements (${kinds('footbridge').length}, ${kinds('bridge').length}, ${kinds('ferry').length})`);
// Every settlement about a place, the villages of each block with them.
const about = (c: { lon: number; lat: number }) => {
  const out: Settlement[] = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) out.push(...lw.blockSites(Math.floor(c.lon) + dx, Math.floor(c.lat) + dy));
  return out.filter((s) => !s.deep && !s.abandoned && s.kind !== 'abandoned');
};
const nearest = (c: Crossing) => Math.min(Infinity, ...about(c).map((s) => distM(s, c)));
ok(all.filter((c) => c.kind !== 'log').every((c) => c.near && nearest(c) <= 9100), 'every makeshift crossing within a walk of a settlement, and kept by it');
ok(all.every((c) => c.kind === 'log' || !lw.roadNear(c.lon, c.lat, 1400)), 'none of them by a road (the road has its bridge)');
ok(all.every((c) => c.kind !== 'footbridge' || c.halfM <= FOOTBRIDGE_HALF_M + 3) && all.every((c) => c.kind !== 'bridge' || c.halfM <= BRIDGE_HALF_M + 3) && all.every((c) => c.halfM <= FERRY_HALF_M + 5), 'each kind over a river of its width');

// The remote wild: river segments far from everyone, fallen logs only.
const rv = lw.towns.sampler.rivers!;
const wild: Crossing[] = [];
for (let s = 0; s < rv.count && wild.length < 12; s += 37) {
  const o = s * 7;
  for (const c of lw.crossings.near(rv.seg[o], rv.seg[o + 1], 3000)) if (!found.has(c.id)) {
    found.set(c.id, c);
    if (nearest(c) > 12000) wild.push(c);
  }
}
ok(wild.length > 0, `crossings found in the remote wild (${wild.length})`);
ok(wild.every((c) => c.kind === 'log' && c.halfM <= LOG_HALF_M + 3 && c.near === null), 'and they are only fallen logs, over small rivers');

// The same world, the same crossings.
const lw2 = new LocalWorld(w, city);
const again = live.slice(0, 40).flatMap((s) => lw2.crossings.near(s.lon, s.lat, 12000)).map((c) => `${c.id}:${c.kind}:${c.lon.toFixed(6)}:${c.lat.toFixed(6)}`).sort();
const first = live.slice(0, 40).flatMap((s) => lw.crossings.near(s.lon, s.lat, 12000)).map((c) => `${c.id}:${c.kind}:${c.lon.toFixed(6)}:${c.lat.toFixed(6)}`).sort();
ok(again.length > 0 && again.join() === first.join(), `the same world has the same crossings (${again.length})`);

// ---- On the local map.
const chunks = new Map<string, Chunk>();
const tileOf = (x: number, y: number) => {
  const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK), k = `${cx},${cy}`;
  let ch = chunks.get(k);
  if (!ch) chunks.set(k, (ch = lw.chunk(cx, cy)));
  const i = (y - cy * CHUNK) * CHUNK + (x - cx * CHUNK);
  return { g: GROUND_TILES[ch.ground[i]], o: OBJECT_TILES[ch.object[i]] };
};
const tileAtM = (c: Crossing, t: number) => {
  const [tx, ty] = lw.tileAt(c.lon, c.lat);
  return [tx + Math.round((c.nx * t) / TILE_M), ty - Math.round((c.ny * t) / TILE_M)] as const;
};
const dryAcross = (c: Crossing) => {
  let wet = 0;
  for (let t = -c.halfM; t <= c.halfM; t += TILE_M / 2) {
    const [x, y] = tileAtM(c, t), here = tileOf(x, y);
    if (here.g.water || !here.g.pass) wet++;
  }
  return wet;
};
for (const k of ['footbridge', 'bridge', 'log'] as const) {
  const c = (k === 'log' ? wild : kinds(k))[0];
  if (!c) continue;
  const name = k === 'log' ? 'log_bridge' : k;
  let on = 0;
  for (let t = -c.halfM - 6; t <= c.halfM + 6; t += TILE_M / 2) {
    const [x, y] = tileAtM(c, t);
    if (tileOf(x, y).g.name === name) on++;
  }
  ok(on > 0, `a ${k} lies over its river on the local map (${on} steps on it)`);
  ok(dryAcross(c) === 0, `and it is dry going from bank to bank (${dryAcross(c)} wet steps)`);
}
{
  const c = kinds('ferry')[0];
  let bells = 0, planks = 0, boat = 0;
  for (const sg of [-1, 1]) {
    const [x0, y0] = tileAtM(c, sg * (c.halfM + 6.5));
    for (let dy = -12; dy <= 12; dy++) for (let dx = -12; dx <= 12; dx++) {
      const t = tileOf(x0 + dx, y0 + dy);
      if (t.o?.name === 'ferry_bell') bells++;
      if (t.o?.name === 'ferry_boat') boat++;
    }
    const [xa, ya] = tileAtM(c, sg * (c.halfM - 2));
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (tileOf(xa + dx, ya + dy).g.name === 'planks') planks++;
  }
  ok(bells === 2, `a ferry has a bell on each bank (${bells})`);
  ok(planks >= 6, `and a landing of planks on each (${planks} planks)`);
  ok(boat >= 1, 'and its boat moored by one');
}

// ---- On the travel map.
{
  const grid = new TravelGrid(lw);
  const cellOf = (c: Crossing) => {
    const [tx, ty] = lw.tileAt(c.lon, c.lat);
    return [Math.floor(tx / CHUNK), Math.floor(ty / CHUNK)] as const;
  };
  let bridged = 0, ferried = 0, swum = 0, tried = 0;
  for (const c of all.filter((x) => x.kind !== 'log').slice(0, 40)) {
    const [cx, cy] = cellOf(c), cell = grid.cell(cx, cy);
    const ll = lw.tileLL(cx * CHUNK + CHUNK / 2, cy * CHUNK + CHUNK / 2);
    const rb = lw.towns.sampler.riverBank(ll[0], ll[1], 48);
    if (!rb || rb.bankM >= 0 || cell.way === 'road') continue;
    tried++;
    if (cell.crossing === 'bridge') bridged++;
    if (cell.crossing === 'ferry') ferried++;
    if (cell.swim) swum++;
    if (!cell.crossing) console.log('     (not crossed:', c.kind, Math.round(c.halfM), cell, ')');
  }
  ok(tried > 0 && bridged + ferried === tried && swum === 0, `river cells at a crossing are crossed by it, not swum (${bridged} by bridge, ${ferried} by ferry, of ${tried})`);
  // Every step over a river is a ford, a swim, a crossing or a road (from play, 15 December 2026: a
  // step between two cells' middles went over a river unnoticed).
  {
    let overs = 0, missed = 0;
    for (const s of live.slice(0, 30)) {
      const [sx, sy] = lw.tileAt(s.lon, s.lat);
      const c0x = Math.floor(sx / CHUNK) - 150, cy0 = Math.floor(sy / CHUNK);
      for (const [dx, dy, oy] of [[1, 0, -40], [1, 1, -150], [1, -1, 150], [0, 1, 0]] as const) {
        let px = dx === 0 ? Math.floor(sx / CHUNK) + 20 : c0x, py = cy0 + oy;
        if (dx === 0) py = cy0 - 150;
        for (let k = 0; k < 300; k++, px += dx, py += dy) {
          const a = grid.cell(px, py), b = grid.cell(px + dx, py + dy);
          if (a.blocked || b.blocked) continue;
          const la = lw.tileLL(px * CHUNK + CHUNK / 2, py * CHUNK + CHUNK / 2), lb = lw.tileLL((px + dx) * CHUNK + CHUNK / 2, (py + dy) * CHUNK + CHUNK / 2);
          let wet = false;
          for (let t = 0; t <= 1 && !wet; t += 0.04) {
            const rb = lw.towns.sampler.riverBank(la[0] + (lb[0] - la[0]) * t, la[1] + (lb[1] - la[1]) * t, 10);
            if (rb && rb.bankM < 0) wet = true;
          }
          if (!wet) continue;
          overs++;
          const seen = (c: typeof a) => c.ford || c.swim || !!c.crossing || c.way !== '';
          if (!seen(a) && !seen(b)) {
            missed++;
            const sp = lw.towns.sampler;
            let minB = Infinity, at = 0;
            for (let t = 0; t <= 1; t += 0.04) { const rb = sp.riverBank(la[0] + (lb[0] - la[0]) * t, la[1] + (lb[1] - la[1]) * t, 10); if (rb && rb.bankM < minB) { minB = rb.bankM; at = t; } }
            const cn = lw.tileLL(px * CHUNK, py * CHUNK);
            console.log('MISS', dx, dy, 'minBank', minB.toFixed(1), 'at', at.toFixed(2), 'lineA', JSON.stringify(sp.riverLine(la[0], la[1], 500)), 'lineB', JSON.stringify(sp.riverLine(lb[0], lb[1], 500)), 'cornerA', Math.round(Math.hypot((cn[0] - la[0]) * 111320 * Math.cos(la[1] * Math.PI / 180), (cn[1] - la[1]) * 110540)), a.way, b.way, a.ford, b.ford);
          }
        }
      }
    }
    ok(overs > 20 && missed === 0, `every step over a river is waded, swum, ferried, bridged or on a way (${overs} steps over rivers, ${missed} missed)`);
  }
  const o = { km: 10, seconds: 7200, arrives: 7200, duskShortKm: null, dark: false, fords: 0, swims: 1, ferries: 2, wild: 0, high: 0, roadShare: 0.5, partial: false };
  const words = journeyWords(o, 0, true, 35).notes.join('; ');
  ok(/no bridge or ferry/.test(words) && /35% to swim across: you may drown/.test(words), `the route's warning names a deep river with no crossing and the odds of swimming it ("${words}")`);
  ok(words.includes(`2 ferries (${FERRY_FARE} copper each)`), 'and the ferries on the way, with their fare');
}

// ---- A town a river runs through: one town on foot.
{
  const riverTowns = w.settlements.filter((s) => (s.tier === 'town' || s.tier === 'city') && s.river && !s.deep).slice(0, 12);
  let tested = 0, whole = 0, worst = 1;
  for (const s of riverTowns) {
    const [sx, sy] = lw.tileAt(s.lon, s.lat);
    const R = Math.round(Math.min(s.coreM, 500) / TILE_M);
    // Is there river in the core at all?
    let river = 0;
    for (let y = sy - R; y <= sy + R; y += 4) for (let x = sx - R; x <= sx + R; x += 4) if (tileOf(x, y).g.name.startsWith('river')) river++;
    if (river < 6) continue;
    const walk = (x: number, y: number) => {
      const t = tileOf(x, y);
      return t.g.pass && !t.g.water && (!t.o || t.o.name === 'void' || t.o.pass);
    };
    // Paved, dry ground in the core, and how much of it can be walked to from the largest piece.
    const paved = new Set(['cobbles', 'flagstones', 'road', 'bridge', 'planks', 'yard', 'track']);
    const seen = new Set<number>(), key = (x: number, y: number) => (y - sy + R) * (2 * R + 1) + (x - sx + R);
    let best = 0, total = 0;
    for (let y = sy - R; y <= sy + R; y++) for (let x = sx - R; x <= sx + R; x++) {
      if (!paved.has(tileOf(x, y).g.name) || !walk(x, y)) continue;
      total++;
      if (seen.has(key(x, y))) continue;
      let n = 0;
      const stack = [[x, y]];
      seen.add(key(x, y));
      while (stack.length) {
        const [px, py] = stack.pop()!;
        if (paved.has(tileOf(px, py).g.name)) n++;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const qx = px + dx, qy = py + dy;
          if (Math.abs(qx - sx) > R || Math.abs(qy - sy) > R || seen.has(key(qx, qy)) || !walk(qx, qy)) continue;
          seen.add(key(qx, qy));
          stack.push([qx, qy]);
        }
      }
      best = Math.max(best, n);
    }
    if (!total) continue;
    tested++;
    const f = best / total;
    worst = Math.min(worst, f);
    if (f >= 0.85) whole++;
    if (tested >= 3) break;
  }
  ok(tested > 0 && whole === tested, `towns a river runs through are whole on foot (${whole} of ${tested}; the least ${Math.round(worst * 100)}% of the streets reached from the largest piece)`);
}

console.log(failures ? `\n${failures} crossing test(s) FAILED` : '\nall crossing tests passed');
process.exit(failures ? 1 : 0);
void ({} as Settlement);
