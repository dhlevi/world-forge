/**
 * Mining for alchemy's minerals (docs/design/alchemy.md, Stage A4c; core local/chunk.ts `minerals`,
 * game/mining.ts): the worker's outcrops on bare rock, scree, lava rock and salt, by the ground, the
 * same each time, the tiles left as they were; in play, a vein's mineral by where it lies (a mine, a
 * deep mine, a cave, the deep), told by its look to one who knows; worked with a pick (or a hammer),
 * a fall of rock, spent after its workings; an outcrop noticed, shown and broken out once; and the save.
 * npx tsx apps/game/scripts/mining-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK, LocalWorld, TILE_M, type ChunkMineral } from '@worldforge/core/local/chunk';
import { G, GROUND_TILES, O, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { generateWorld } from '@worldforge/core/gen/world';
import { SP } from '@worldforge/core/gen/special';
import { distKm } from '@worldforge/core/gen/grid';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Skills } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import { DEEP_MINE_LEVELS, VEIN_OF } from '../src/game/mining';
import type { StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

// ---- The worker's outcrops ---------------------------------------------------------------------

{
  const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
  const R = w.raster;
  /** A chunk in the middle of a cell of this special ground, from a world started near it. */
  const chunkOf = (sp: number, n = 4) => {
    const cells: number[] = [];
    for (let c = 0; c < R.special.length; c++) if (R.special[c] === sp) cells.push(c);
    const c = cells[Math.floor((cells.length * n) / 10)];
    const lon = ((c % R.W) + 0.5) / R.W * 360 - 180, lat = 90 - (Math.floor(c / R.W) + 0.5) / R.H * 180;
    const st = w.settlements.filter((s) => !s.delve).sort((a, b) => distKm(a.lon, a.lat, lon, lat) - distKm(b.lon, b.lat, lon, lat))[0];
    const lw = new LocalWorld(w, st);
    const [mx, my] = lw.frame.fromLL(lon, lat);
    const cx = Math.floor(mx / TILE_M / CHUNK), cy = Math.floor(-my / TILE_M / CHUNK);
    return { lw, cx, cy };
  };
  const OK_GROUND = new Set(['rock', 'scree', 'lava_rock', 'salt']);
  let n = 0, bad = 0, wrongSalt = 0, rockTiles = 0;
  const kinds = new Map<string, number>();
  const look = (lw: LocalWorld, cx0: number, cy0: number, r: number) => {
    for (let cy = cy0 - r; cy <= cy0 + r; cy++) for (let cx = cx0 - r; cx <= cx0 + r; cx++) {
      const c = lw.chunk(cx, cy);
      for (let k = 0; k < CHUNK * CHUNK; k++) if (OK_GROUND.has(GROUND_TILES[c.ground[k]].name) && !c.object[k]) rockTiles++;
      for (const m of c.minerals ?? []) {
        n++;
        const gd = GROUND_TILES[c.ground[m.k]].name;
        kinds.set(m.id, (kinds.get(m.id) ?? 0) + 1);
        if (!OK_GROUND.has(gd) || c.object[m.k] || c.area[m.k]) bad++;
        if ((gd === 'salt') !== (m.id === 'min:salt')) wrongSalt++;
      }
    }
  };
  const lava = chunkOf(SP.lava, 3);
  look(lava.lw, lava.cx, lava.cy, 2);
  const lavaSulphur = kinds.get('min:sulphur') ?? 0;
  for (const t of w.settlements.filter((s) => s.tier === 'town').slice(0, 3)) look(new LocalWorld(w, t), 4, 4, 2);
  ok(n > 0 && Math.abs(n - rockTiles / 200) < Math.max(6, rockTiles / 200), `outcrops lie on about one tile in two hundred of bare rock and salt (${n} on ${rockTiles})`);
  ok(bad === 0 && wrongSalt === 0, `only on bare rock, scree, lava rock and salt, under nothing; salt on salt alone (${bad}, ${wrongSalt})`);
  ok(lavaSulphur > 0, `a lava field's outcrops are most of sulphur (${[...kinds].map(([k, v]) => `${k} ${v}`).join(', ')})`);
  const again = chunkOf(SP.lava, 3);
  ok(JSON.stringify(again.lw.chunk(lava.cx, lava.cy).minerals ?? []) === JSON.stringify(lava.lw.chunk(lava.cx, lava.cy).minerals ?? []), 'the same outcrops each time the land is made');
}

// ---- In play -----------------------------------------------------------------------------------

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];
const local = (x: number, y: number) => (y - Math.floor(y / CHUNK) * CHUNK) * CHUNK + (x - Math.floor(x / CHUNK) * CHUNK);

/** A session on flat ground of rock, with these objects laid and these outcrops. */
async function play(objects: [number, number, string][] = [], outcrops: [number, number, string][] = []): Promise<PlaySession> {
  const restore = readSave(fixture);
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
  const o: PlayOptions = { site, tile: [restore.player.x, restore.player.y], sites: [], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world, host, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let cy = cy0 - 2; cy <= cy0 + 2; cy++) for (let cx = cx0 - 2; cx <= cx0 + 2; cx++) {
    const object = new Uint8Array(N);
    for (const [x, y, nm] of objects) if (Math.floor(x / CHUNK) === cx && Math.floor(y / CHUNK) === cy) object[local(x, y)] = O(nm);
    const minerals: ChunkMineral[] = outcrops.filter(([x, y]) => Math.floor(x / CHUNK) === cx && Math.floor(y / CHUNK) === cy).map(([x, y, id]) => ({ k: local(x, y), id }));
    s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('rock')), object, area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [], ...(minerals.length ? { minerals } : {}) } as never);
  }
  s.game.z = null;
  s.state.mode = 'local';
  s.field.stepMs = 0;
  s.advance(1);
  s.game.ambient = { light: 1, range: 30 };
  s.game.refresh();
  (s.field as unknown as { danger: () => string | null }).danger = () => null;
  return s;
}
const skill = (s: PlaySession, id: string, n: number) => {
  s.player!.need(Skills).d.levels[id] = n;
};
const rolls = (s: PlaySession, n: number) => {
  s.player!.need(Skills).d100 = () => n;
};
const lately = (s: PlaySession) => s.hud.log.slice(-3).map((l) => l.text).join(' | ');
const objAt = (s: PlaySession, x: number, y: number) => OBJECT_TILES[s.map.objectAt(x, y, null)].name;
const held = (s: PlaySession, id: string) => s.player!.need(Inventory).d.items.filter((i) => (i.ing ?? (i.def === 'salt' ? 'min:salt' : '')) === id).reduce((t, i) => t + i.qty, 0);

{
  // What a vein is of, by where it lies.
  const s = await play([[X - 2, Y, 'ore']]);
  const tally = (place: 'mine' | 'cave' | 'deep', depth: number) => {
    s.mining.placeOf = () => place;
    s.mining.depth = () => depth;
    const t = new Map<string, number>();
    for (let i = 0; i < 400; i++) {
      const id = s.mining.veinOf(X + i, Y + 7 * i);
      t.set(id, (t.get(id) ?? 0) + 1);
    }
    return t;
  };
  const mine = tally('mine', 1), deepMine = tally('mine', DEEP_MINE_LEVELS), cave = tally('cave', 1), deep = tally('deep', 8);
  ok((mine.get('min:iron_filings') ?? 0) > (mine.get('min:alum') ?? 0) && !mine.has('min:quicksilver') && !mine.has('min:chalk'), `a mine's veins: iron most, no quicksilver near the top, no chalk (${[...mine].map(([k, v]) => `${k.slice(4)} ${v}`).join(', ')})`);
  ok((deepMine.get('min:quicksilver') ?? 0) > 0 && (deepMine.get('min:cinnabar') ?? 0) > 0, `${DEEP_MINE_LEVELS} levels down, quicksilver and cinnabar now and then`);
  ok(!cave.has('min:iron_filings') && (cave.get('min:sulphur') ?? 0) > 0 && (cave.get('min:chalk') ?? 0) > 0, 'a cave\'s: sulphur, saltpetre, alum, chalk and lime, no iron');
  ok((deep.get('min:sulphur') ?? 0) > (deep.get('min:chalk') ?? 0) && (deep.get('min:cinnabar') ?? 0) > 0, 'the deep\'s: more sulphur, and cinnabar');
  ok(s.mining.veinOf(X - 2, Y) === s.mining.veinOf(X - 2, Y), 'the same vein, the same mineral');
  ok(Object.values(VEIN_OF).every((t) => t.every(([id]) => id.startsWith('min:'))), 'every vein is of a mineral of alchemy');
}

{
  // Working a vein.
  const [vx, vy] = [X - 2, Y];
  const s = await play([[vx, vy, 'ore']]);
  s.mining.placeOf = () => 'cave';
  s.mining.depth = () => 1;
  const id = s.mining.veinOf(vx, vy);
  skill(s, 'mining', 0);
  skill(s, 'alchemy', 0);
  ok(/^A vein of ore\.$/.test(s.game.describe(vx, vy).find((l) => /vein|seam|bed|crust|bloom|lump|beads/.test(l)) ?? ''), `to an unknowing eye, a vein of ore (${s.game.describe(vx, vy)[0]})`);
  skill(s, 'mining', 25);
  ok(!/vein of ore/.test(s.game.describe(vx, vy)[0]), `to a miner, what it is (${s.game.describe(vx, vy)[0]})`);
  const act = () => s.mining.actions(vx, vy).find((a) => a.id === 'mine:vein');
  ok(!!act() && /You need a pick/.test(act()!.why ?? ''), 'without a pick it cannot be worked');
  s.player!.need(Inventory).stow(makeItem('hammer'));
  ok(!act()!.why && /with your .*hammer/.test(act()!.label), `a hammer will serve at a pinch (${act()!.label})`);
  s.player!.need(Inventory).stow(makeItem('pick'));
  ok(!act()!.why && /^Work the vein \(Mining\)$/.test(act()!.label), 'a pick is the tool for it');

  const life = s.mining.workingsOf(vx, vy);
  ok(life >= 3 && life <= 6, `a vein gives three to six workings (${life})`);
  rolls(s, 90);
  const t0 = s.game.time;
  await s.mining.act('mine:vein', vx, vy);
  ok(s.game.time - t0 >= 3600 && held(s, id) === 0 && /nothing worth the keeping/.test(lately(s)), 'an hour, and a poor roll gets nothing');
  rolls(s, 100);
  const h = s.player!.need(Health);
  const wounds = h.d.wounds?.length ?? 0;
  await s.mining.act('mine:vein', vx, vy);
  ok((h.d.wounds?.length ?? 0) > wounds && /falls on you/.test(lately(s)), `a fumble brings rock down on the miner (${lately(s)})`);
  rolls(s, 2);
  for (let i = 0; i < life; i++) await s.mining.act('mine:vein', vx, vy);
  ok(held(s, id) >= life, `each good working gives a pouch or more (${held(s, id)} in ${life})`);
  ok(objAt(s, vx, vy) === 'rubble' && /last of it/.test(lately(s)) && !s.mining.isVein(vx, vy), 'then it is spent: rubble');

  // Saved.
  const d = JSON.parse(JSON.stringify(s.mining.export()));
  const s2 = await play([[X + 4, Y + 4, 'ore']]);
  s2.mining.import(d);
  ok(s2.mining.export().v.length === d.v.length, 'the veins worked are saved');
}

{
  // An outcrop.
  const [ox, oy] = [X - 2, Y - 1];
  const s = await play([], [[ox, oy, 'min:sulphur']]);
  skill(s, 'mining', 30);
  ok(!!s.mining.outcropAt(ox, oy) && objAt(s, ox, oy) === 'none', 'an outcrop lies unnoticed, the tile as it was');
  s.game.dice.random = () => 0;
  s.game.time += 3601;
  s.mining.run();
  ok(s.mining.noticedOutcrop(ox, oy) && objAt(s, ox, oy) === 'outcrop' && /yellow sulphur/.test(lately(s)), `noticed by a miner, and shown (${lately(s)})`);
  ok(/yellow sulphur/.test(s.game.describe(ox, oy)[0]), 'the look tells it');
  s.player!.need(Inventory).stow(makeItem('pick'));
  const act = s.mining.actions(ox, oy).find((a) => a.id === 'mine:outcrop');
  ok(!!act && !act.why && /Break out the sulphur/.test(act.label), `broken out from the skill menu (${act?.label})`);
  rolls(s, 2);
  await s.mining.act('mine:outcrop', ox, oy);
  ok(held(s, 'min:sulphur') >= 1 && objAt(s, ox, oy) === 'none' && !s.mining.outcropAt(ox, oy), `a pouch or two of sulphur, and it is gone (${lately(s)})`);
  const d = s.mining.export();
  ok(d.o.some(([k, v]) => k === `${ox},${oy}` && v === 1), 'and kept so');
}

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nall mining tests passed');
