/**
 * The gates of the towns' walls (packages/core/src/local/town-gates.ts; backlog N64): a wall with a street along under it is whole, a way that
 * goes through it has a gate with a fire at each hand, folk who live under a long wall have a postern, and nobody's door is walled in.
 */
import { generateWorld } from '@worldforge/core/gen/world';
import { CHUNK, LocalWorld, TILE_M } from '@worldforge/core/local/chunk';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { gatesIn } from '@worldforge/core/local/town-gates';
import type { LocalItem } from '@worldforge/core/local/chunk-shared';

let bad = 0;
const ok = (c: boolean, what: string): void => {
  if (!c) bad++;
  console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`);
};
const line = (kind: string, xy: number[], p: Record<string, unknown> = {}): LocalItem => ({ i: 0, kind, p, type: 'LineString', xy, f: null } as unknown as LocalItem);
const house = (x: number, y: number): LocalItem => ({ i: 0, kind: 'building', p: {}, type: 'Polygon', xy: [x, y, x + 12, y, x + 12, y + 12, x, y + 12], f: null } as unknown as LocalItem);
const dry = (): boolean => false;
const wall = line('wall', [-300, 0, 300, 0], { w: 3 });

ok(gatesIn([wall, line('street', [-300, 2, 300, 2])], false, dry).length === 0, 'a street along under a wall has no gate');
ok(gatesIn([wall, line('street', [-300, 1, -150, -1, 0, 1, 150, -1, 300, 1])], false, dry).length === 0, 'nor has one that wavers over its line');
{
  const g = gatesIn([wall, line('street', [10, -60, 10, 60])], false, dry);
  ok(g.length === 1 && Math.abs(g[0].x - 10) < 0.1 && g[0].half > 3 && g[0].half < 4, 'a street that goes through it has one, as wide as the street');
}
{
  const g = gatesIn([line('wall', [-300, 0, -6, 0], { w: 3 }), line('wall', [6, 0, 300, 0], { w: 3 }), line('road', [0, -60, 0, 60])], false, dry);
  ok(g.length === 1 && g[0].gap >= 6 && Math.abs(g[0].x) < 0.1, 'the gap left for a road is a gate, the wall made good on both sides of it');
  ok(gatesIn([line('wall', [-300, 0, -6, 0], { w: 3 }), line('wall', [6, 0, 300, 0], { w: 3 })], false, dry).length === 0, 'a gap with no way through it is not');
}
{
  const folk = [house(-6, 10), house(-6, -24)];
  ok(gatesIn([wall, ...folk], false, dry).some((g) => g.postern), 'folk on both sides of a long wall have a postern');
  ok(gatesIn([wall, folk[0]], false, dry).length === 0, 'with nobody outside there is none');
  ok(gatesIn([wall, ...folk], false, (_x, y) => y < 0).length === 0, 'nor where it would open on the water');
}

const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
const passes = new Set(OBJECT_TILES.filter((t) => t.pass || /door|gate_open/.test(t.name)).map((t) => t.name));
for (const name of ['Rilmison', 'Tamatpur']) {
  const s = w.settlements.find((x) => x.name === name);
  if (!s) {
    ok(false, `${name} is in the world`);
    continue;
  }
  const l = new LocalWorld(w, s), plan = l.planOf(s)!, xs: number[] = [], ys: number[] = [];
  for (const it of plan.items) if (it.kind === 'wall') for (let i = 0; i < it.xy.length; i += 2) {
    xs.push(it.xy[i] / TILE_M);
    ys.push(-it.xy[i + 1] / TILE_M);
  }
  const cx0 = Math.floor((Math.min(...xs) - 40) / CHUNK), cx1 = Math.floor((Math.max(...xs) + 40) / CHUNK), cy0 = Math.floor((Math.min(...ys) - 40) / CHUNK), cy1 = Math.floor((Math.max(...ys) + 40) / CHUNK);
  const W = (cx1 - cx0 + 1) * CHUNK, H = (cy1 - cy0 + 1) * CHUNK, open = new Uint8Array(W * H), what: string[] = new Array(W * H);
  let walls = 0, gates = 0, doors = 0;
  for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
    const c = l.chunk(cx, cy);
    for (let k = 0; k < CHUNK * CHUNK; k++) {
      const o = OBJECT_TILES[c.object[k]].name, at = ((cy - cy0) * CHUNK + Math.floor(k / CHUNK)) * W + (cx - cx0) * CHUNK + (k % CHUNK);
      what[at] = o;
      open[at] = passes.has(o) && !/deep|river|sea/.test(GROUND_TILES[c.ground[k]].name) ? 1 : 0;
      if (o === 'town_wall') walls++;
      if (o === 'gate_open') gates++;
      if (/^door/.test(o)) doors++;
    }
  }
  ok(walls > 500 && gates > 0 && gates < walls / 40, `${name}: ${walls} tiles of wall and ${gates} of open gate, at ${plan.gates.length} gates`);
  const lit = plan.gates.filter((g) => {
    const x = Math.floor(g.x / TILE_M) - cx0 * CHUNK, y = Math.floor(-g.y / TILE_M) - cy0 * CHUNK;
    let near = 0;
    for (let b = -6; b <= 6; b++) for (let a = -6; a <= 6; a++) if (what[(y + b) * W + x + a] === 'gate_tower') near++;
    return near >= 1;
  }).length;
  ok(lit === plan.gates.length, `${name}: every gate has its fire (${lit} of ${plan.gates.length})`);
  // The greatest piece of ground that can be walked has all but a few of the doors on it.
  const seen = new Uint8Array(W * H);
  let best = 0;
  for (let i = 0; i < W * H; i++) {
    if (!open[i] || seen[i]) continue;
    const q = [i];
    let n = 0;
    seen[i] = 1;
    while (q.length) {
      const k = q.pop()!, x = k % W, y = Math.floor(k / W);
      if (/^door/.test(what[k])) n++;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const X = x + a, Y = y + b, j = Y * W + X;
        if (X < 0 || Y < 0 || X >= W || Y >= H || seen[j] || !open[j]) continue;
        seen[j] = 1;
        q.push(j);
      }
    }
    best = Math.max(best, n);
  }
  ok(doors > 0 && best >= doors * 0.99, `${name}: ${best} of ${doors} doors on ground joined up`);
}
if (bad) process.exit(1);
