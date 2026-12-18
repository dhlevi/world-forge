/**
 * Digging and water (docs/design/weather-and-world.md, X5d; game/digging.ts): a shaft sunk through
 * earth (propped) or rock, a chamber at its foot or a break into what lies below, the ladder up and
 * down; tunnels, and a fall of earth unpropped; pit props; a ditch draining a small pool; a dam
 * raising the water behind it and broken by a flood; the dug ground kept and saved.
 * npx tsx apps/game/scripts/digging-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK, LEVEL_M } from '@worldforge/core/local/chunk';
import { G, GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Skills } from '../src/actors/components';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const X = start.player.x + 30, Y = start.player.y;

/** A session on made ground (by tile), its heights, and levels below (z: tiles of floor). */
async function play(ground: (x: number, y: number) => string = () => 'grass', elev: (x: number, y: number) => number = () => 30, below: { z: number; at: (x: number, y: number) => boolean }[] = []): Promise<PlaySession> {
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
    const gr = new Uint8Array(N), el = new Int16Array(N);
    for (let ly = 0; ly < CHUNK; ly++) for (let lx = 0; lx < CHUNK; lx++) {
      gr[ly * CHUNK + lx] = G(ground(cx * CHUNK + lx, cy * CHUNK + ly));
      el[ly * CHUNK + lx] = elev(cx * CHUNK + lx, cy * CHUNK + ly);
    }
    const layers = below.map((b) => {
      const lg = new Uint8Array(N);
      for (let ly = 0; ly < CHUNK; ly++) for (let lx = 0; lx < CHUNK; lx++) if (b.at(cx * CHUNK + lx, cy * CHUNK + ly)) lg[ly * CHUNK + lx] = G('cave_floor');
      return { z: b.z, ground: lg, object: new Uint8Array(N), area: new Uint16Array(N) };
    });
    s.map.add({ cx, cy, ground: gr, object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: el, sites: [], roofs: [], layers } as never);
  }
  s.game.px = X;
  s.game.py = Y;
  s.game.z = null;
  s.state.mode = 'local';
  s.field.stepMs = 0;
  s.advance(1);
  (s.field as unknown as { danger: () => string | null }).danger = () => null;
  return s;
}
const give = (s: PlaySession, def: string, n = 1) => s.player!.need(Inventory).stow(makeItem(def, { qty: n }));
const obj = (s: PlaySession, x: number, y: number, z: number | null) => OBJECT_TILES[s.map.objectAt(x, y, z)].name;
const gnd = (s: PlaySession, x: number, y: number, z: number | null = null) => GROUND_TILES[s.map.groundAt(x, y, z)].name;
const said = (s: PlaySession) => s.hud.log.slice(-2).map((l) => l.text).join(' | ');

{
  // A shaft through earth: a chamber at its foot.
  const s = await play();
  const d = s.digging, g = s.game;
  const shaft = () => d.actions(X, Y).find((a) => a.id === 'dig:shaft');
  ok(!!shaft() && /spade/.test(shaft()!.why ?? ''), 'a shaft needs a tool');
  give(s, 'spade');
  ok(/poles/.test(shaft()!.why ?? ''), 'and in earth, poles to prop it');
  give(s, 'pole', 4);
  ok(!shaft()!.why, `with a spade and four poles (${shaft()!.label})`);
  const t0 = g.time, lvl = s.map.level(X, Y);
  await d.act('dig:shaft', X, Y);
  ok(obj(s, X, Y, null) === 'ladder_down' && obj(s, X, Y, lvl - 1) === 'ladder_up' && obj(s, X + 1, Y, lvl - 1) === 'rock_wall' && g.time - t0 >= 4 * 3600, `a shaft dug, a ladder down it to a chamber walled in rock (${((g.time - t0) / 3600).toFixed(1)} h: ${said(s)})`);
  ok(g.climbStairs(false) && g.z === lvl - 1, 'and the wanderer goes down it');
  // A tunnel through the earth near the surface: unpropped, it may fall in.
  const tun = () => d.actions(X + 1, Y).find((a) => a.id === 'dig:tunnel');
  ok(!!tun() && !tun()!.why && /earth/.test(tun()!.label), `a way to dig through the earth beside (${tun()?.label})`);
  g.dice.random = () => 0.1;
  await d.act('dig:tunnel', X + 1, Y);
  ok(obj(s, X + 1, Y, g.z) === 'rockfall', `unpropped, the loose earth falls in (${said(s)})`);
  give(s, 'pole', 1);
  await d.act('dig:prop', X, Y + 1);
  ok(obj(s, X, Y + 1, g.z) === 'support', 'a pit prop set');
  await d.act('dig:tunnel', X - 1, Y);
  ok(obj(s, X - 1, Y, g.z) === 'none' && gnd(s, X - 1, Y, g.z) === 'cave_floor' && obj(s, X - 2, Y, g.z) === 'rock_wall', 'propped, the tunnel holds');
  const dug = s.map.exportFloorsKept();
  ok(dug.length > 8 && dug.every(([, , z]) => z === lvl - 1), `what was dug kept with the map, to be saved (${dug.length})`);
  // Loaded again into a fresh map, the level is there.
  const s2 = await play();
  s2.map.importFloorsKept(dug);
  const [cx, cy] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)], N = CHUNK * CHUNK;
  s2.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [] } as never);
  ok(s2.map.hasFloor(X, Y, lvl - 1) && gnd(s2, X - 1, Y, lvl - 1) === 'cave_floor', 'and comes back with the chunk');
}

{
  // A shaft through rock, breaking into a cave below.
  const lvl0 = Math.floor(30 / LEVEL_M);
  const s = await play(() => 'rock', () => 30, [{ z: lvl0 - 1, at: (x, y) => Math.abs(x - X) <= 3 && Math.abs(y - Y) <= 3 }]);
  const d = s.digging, lvl = s.map.level(X, Y);
  give(s, 'pick');
  const shaft = d.actions(X, Y).find((a) => a.id === 'dig:shaft');
  ok(!!shaft && !shaft.why && /hours/.test(shaft.label) && !/poles/.test(shaft.label), `through rock, a pick and no props (${shaft?.label})`);
  if (lvl === lvl0) {
    await d.act('dig:shaft', X, Y);
    ok(obj(s, X, Y, lvl - 1) === 'ladder_up' && obj(s, X + 1, Y, lvl - 1) === 'none' && /broken through/.test(said(s)), `it breaks into the cave below (${said(s)})`);
  } else ok(true, `(the fixture's land stands at level ${lvl}; the cave test is laid at ${lvl0 - 1})`);
}

{
  // A ditch draining a small pool to lower ground.
  const pool = (x: number, y: number) => x >= X + 3 && x <= X + 6 && Math.abs(y - Y) <= 2;
  const s = await play((x, y) => (pool(x, y) ? 'water_shallow' : 'grass'), (x) => (x < X ? 20 : 30));
  const d = s.digging, g = s.game;
  give(s, 'spade');
  let drained = 0;
  for (let x = X + 2; x >= X - 3; x--) {
    g.px = x - 1;
    await d.act('dig:ditch', x, Y);
    drained = drained || [...Array(4)].filter((_, i) => gnd(s, X + 3 + i, Y, null) === 'mud').length;
  }
  ok(gnd(s, X + 4, Y, null) === 'mud' && gnd(s, X + 2, Y, null) === 'ditch', `a ditch run to lower ground drains the pool (${said(s)})`);
}

{
  // A dam: the stream runs north to south, falling; banks of grass.
  const stream = (x: number) => x === X + 2;
  const s = await play((x, y) => (stream(x) ? (y > Y + 3 ? 'river_deep' : 'river') : 'grass'), (x, y) => (y < Y ? 31 : y === Y ? 30 : 28));
  const d = s.digging, g = s.game;
  g.px = X + 1;
  const dam = () => d.actions(X + 2, Y).find((a) => a.id === 'dig:dam');
  ok(!!dam() && /stones/.test(dam()!.why ?? ''), 'a dam needs stones and timber');
  give(s, 'stone', 8);
  give(s, 'pole', 2);
  s.player!.need(Skills).d100 = () => 10;
  await d.act('dig:dam', X + 2, Y);
  ok(obj(s, X + 2, Y, null) === 'dam' && gnd(s, X + 3, Y - 3, null) === 'water_shallow' && gnd(s, X + 2, Y + 5, null) === 'river', `the dam built: water over the banks above it, the stream shallow below (${said(s)})`);
  ok(JSON.stringify(d.export()).length > 20, 'the dam kept in the save');
  // A flood breaks it.
  const [lon, lat] = s.travel.chunkLL(Math.floor((X + 2) / CHUNK), Math.floor(Y / CHUNK));
  const day = Math.floor(g.time / 86400);
  s.hazards.set({ day, fires: [], floods: [{ id: 'f', name: 'Here', lon, lat, km: 10, since: day, until: day + 2 }], ash: [] });
  d.tick();
  ok(obj(s, X + 2, Y, null) === 'none' && gnd(s, X + 3, Y - 3, null) === 'grass' && gnd(s, X + 2, Y + 5, null) === 'river_deep' && d.damsBuilt() === 0, `a flood breaks it, and the water goes back (${said(s)})`);
}

console.log(failures ? `\n${failures} failure(s)` : '\nall passed');
process.exit(failures ? 1 : 0);
