/**
 * The endless dungeons (D5, docs/design/dungeons.md; core dungeons/kinds.ts, local/chunk.ts;
 * game/endless.ts): one or two in a world, their stair near a city, laid as deep as asked and made
 * anew for each visit; and in play: a visit begun at the stair (the dungeon made anew first), the
 * levels laid following the wanderer down, the deepest reached remembered, the visit ended on the
 * surface, and the record and a visit under way kept in the save.
 * npx tsx apps/game/scripts/endless-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK, LocalWorld, TILE_M } from '@worldforge/core/local/chunk';
import { G, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { generateWorld } from '@worldforge/core/gen/world';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { readSave } from '../src/game/save';
import { Endless } from '../src/game/endless';
import { PlaySession, type PlayOptions, type SessionWorld } from '../src/game/session';
import type { ChunkData, EndlessSite, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];

const calls: ({ site: string; visit: number; from: number; to: number } | null)[] = [];
const SITE: EndlessSite = { id: 'e1', name: 'the Endless Deep', x: X + 3, y: Y, z0: 5, lon: 10, lat: 50 };
function session(): PlaySession {
  const restore = readSave(fixture);
  const world: SessionWorld = {
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people: [], radius: 96 }),
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
    endless: async (set) => {
      calls.push(set ?? null);
      return { sites: [SITE], chunks: [] };
    },
  };
  const o: PlayOptions = { site: { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite, tile: [X, Y], sites: [{ id: 'c1', name: 'Onson', tier: 'city', x: (X + 0.5) * TILE_M, y: -(Y + 0.5) * TILE_M, radiusM: 400 }], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world, { openCity: async () => {}, toTitle() {} }, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let cy = cy0 - 2; cy <= cy0 + 2; cy++) for (let cx = cx0 - 2; cx <= cx0 + 2; cx++) {
    s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('sand')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [], ms: 0 } as ChunkData);
  }
  s.game.z = null;
  s.state.mode = 'local';
  s.game.ambient = { light: 1, range: 30 };
  s.field.stepMs = 0;
  return s;
}

console.log('in play');
{
  const s = session(), g = s.game, en = s.endless;
  en.sites = [SITE];
  const said: string[] = [];
  const say0 = g.say.bind(g);
  g.say = (t, tip, tone) => {
    said.push(t);
    say0(t, tip, tone);
  };
  ok(en.beforeWay(SITE.x, SITE.y, false) && calls.at(-1)?.visit === 1 && calls.at(-1)?.from === 0, 'going down the stair: a first visit begun, the dungeon made anew before the wanderer goes down');
  for (let i = 0; i < 50 && (en as unknown as { busy: boolean }).busy; i++) await new Promise((r) => setTimeout(r, 50));
  ok(en.record('e1').visits === 1 && /has no bottom|no bottom/.test(said.join(' ')), `and told of it: ${said[0]}`);
  // Down to the seventh level: the levels laid follow.
  g.setFloor(SITE.z0 - 6);
  en.run();
  ok(en.depth() === 7 && en.record('e1').deepest === 7 && calls.at(-1)?.from === 4 && calls.at(-1)?.to === 11, `on the seventh level: the deepest, and the levels laid from the fifth to the twelfth (${JSON.stringify(calls.at(-1))})`);
  await new Promise((r) => setTimeout(r, 20));
  // Kept in the save, a visit under way laid again as it was.
  const n = calls.length;
  const t = new Endless(s);
  t.import(JSON.parse(JSON.stringify(en.export())));
  ok(t.record('e1').deepest === 7 && calls.length === n + 1 && calls.at(-1)?.visit === 1 && calls.at(-1)?.from === 4, 'the record kept in the save, and a visit under way laid again on loading');
  // Back on the surface: the visit over; the next is another.
  g.setFloor(null);
  en.run();
  ok(/will not be the same again/.test(said.at(-1) ?? ''), 'up out of it, the visit over');
  ok(en.beforeWay(SITE.x, SITE.y, false) && calls.at(-1)?.visit === 2 && /made anew/.test(said.at(-1) ?? ''), `going down again: a second visit, made anew (${said.at(-1)})`);
}

console.log('\nin the world');
const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
// D5 (9 December 2026): one or two endless dungeons in a world, their stair a few kilometres out from a
// city; laid as deep as asked, and made anew for each visit.
{
  const t0 = performance.now();
  const e0 = w.settlements.filter((x) => x.endless);
  ok(e0.length >= 1 && e0.length <= 2 && new Set(e0.map((x) => x.endless!.en)).size === e0.length, `endless dungeons near ${e0.map((x) => `${x.nameEn ?? x.name} (${x.endless!.en})`).join(' and ')}`);
  const lw = new LocalWorld(w, e0[0]);
  const sites = lw.endlessSites();
  ok(sites.length === e0.length, `their stairs found (${sites.map((x) => `${x.name} at ${x.x},${x.y}, first level ${x.z0}`).join('; ')})`);
  const e = sites[0];
  if (e) {
    const layersAt = () => {
      const c = lw.chunk(Math.floor(e.x / CHUNK), Math.floor(e.y / CHUNK));
      const k = (e.y - Math.floor(e.y / CHUNK) * CHUNK) * CHUNK + (e.x - Math.floor(e.x / CHUNK) * CHUNK);
      return { top: OBJECT_TILES[c.object[k]]?.name, zs: c.layers.map((l) => l.z).sort((a, b) => b - a), sig: c.layers.map((l) => l.ground.reduce((t, v, i) => t + v * (i % 97), 0)).join() };
    };
    const first = layersAt();
    ok(first.top === 'dungeon_entrance' && first.zs[0] === e.z0 && first.zs.length >= 5, `its way in, over its first levels (${first.zs.join(', ')})`);
    const chunks = lw.setEndless(e.id, { visit: 2, from: 0, to: 5 }, e.x, e.y);
    const again = layersAt();
    ok(chunks.length > 0 && again.sig !== first.sig, 'made anew for a new visit');
    lw.setEndless(e.id, { visit: 2, from: 20, to: 25 }, e.x, e.y);
    const deep = layersAt();
    ok(deep.zs[0] === e.z0 - 20 && deep.zs.at(-1) === e.z0 - 25, `laid as deep as asked (levels ${deep.zs[0]} to ${deep.zs.at(-1)}; ${Math.round(performance.now() - t0)} ms)`);
  }
}


console.log(failures ? `\n${failures} failed` : '\nall endless tests passed');
process.exit(failures ? 1 : 0);
