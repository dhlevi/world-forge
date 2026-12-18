/**
 * Fire on the local map (docs/design/weather-and-world.md, X5b; game/fires.ts): what burns, dryness,
 * the fire spreading by the wind and burning out to burnt ground and burnt trees (kept, and saved),
 * a house's roof falling in, rain putting it out, the wanderer burnt in it, flames beaten out and
 * doused, a fire set (and arson in a town), lightning setting a tree alight in dry weather.
 * npx tsx apps/game/scripts/fires-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G, GROUND_TILES, O, OBJECT_TILES } from '@worldforge/core/local/tiles';
import type { Weather } from '@worldforge/core/weather/weather';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Skills } from '../src/actors/components';
import { readSave as rs2 } from '../src/game/save';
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
const [X, Y] = [start.player.x, start.player.y];

async function play(ground: (x: number, y: number) => string = () => 'grass', objects: [number, number, string][] = []): Promise<PlaySession> {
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
    const gr = new Uint8Array(N), object = new Uint8Array(N);
    for (let ly = 0; ly < CHUNK; ly++) for (let lx = 0; lx < CHUNK; lx++) gr[ly * CHUNK + lx] = G(ground(cx * CHUNK + lx, cy * CHUNK + ly));
    for (const [x, y, nm] of objects) if (Math.floor(x / CHUNK) === cx && Math.floor(y / CHUNK) === cy) object[(y - cy * CHUNK) * CHUNK + (x - cx * CHUNK)] = O(nm);
    s.map.add({ cx, cy, ground: gr, object, area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [] } as never);
  }
  s.game.z = null;
  s.state.mode = 'local';
  s.field.stepMs = 0;
  s.advance(1);
  s.game.refresh();
  return s;
}

const W = (o: Partial<Weather>): Weather => ({ tempC: 12, cloud: 1, rainMm: 0, kind: 'none', windMs: 3, windFrom: 0, fog: 0, thunder: false, front: 0.5, ...o });

const quiet = (s: PlaySession, o: Partial<Weather> = {}) => {
  (s.weather as unknown as { weather: () => Weather }).weather = () => W(o);
};
const ground = (s: PlaySession, x: number, y: number) => GROUND_TILES[s.map.groundAt(x, y, null)].name;
const obj = (s: PlaySession, x: number, y: number) => OBJECT_TILES[s.map.objectAt(x, y, null)].name;
void rs2;

const X2 = X + 30;
/** A session with the wanderer moved east, clear of the fixture's camp. */
async function moved(...args: Parameters<typeof play>): Promise<PlaySession> {
  const s = await play(...args);
  s.game.px = X2;
  return s;
}

{
  const s = await moved((x, y) => (x === X2 + 12 ? 'water_shallow' : x === X2 + 13 && y === Y ? 'floor_boards' : x > X2 + 13 ? 'rock' : 'grass'), [[X2 + 3, Y + 3, 'tree_conifer'], [X2 - 2, Y, 'bush'], [X2 + 2, Y - 2, 'table']]);
  const f = s.fires;
  quiet(s);
  ok(f.fuelAt(X2 + 1, Y) === 'grass' && f.fuelAt(X2 + 3, Y + 3) === 'tree' && f.fuelAt(X2 - 2, Y) === 'brush' && f.fuelAt(X2 + 2, Y - 2) === 'wood' && f.fuelAt(X2 + 12, Y) === null && f.fuelAt(X2 + 14, Y) === null && f.fuelAt(X2 + 13, Y) === 'boards', 'grass, a tree, brush, a table and floorboards burn; water and rock do not');
  f.dryOverride = 0.05;
  ok(!f.ignite(X2 + 1, Y), 'wet ground will not catch');
  f.dryOverride = 1;
  ok(f.ignite(X2 + 1, Y) && f.isBurning(X2 + 1, Y), 'dry, it catches');
  const t0 = s.game.time;
  s.game.time += 20 * 60;
  f.tick(s.game.time);
  ok(f.count() > 5, `it spreads through the dry grass (${f.count()} tiles alight)`);
  for (let i = 0; i < 12; i++) {
    s.game.time += 30 * 60;
    f.tick(s.game.time);
  }
  ok(ground(s, X2 + 1, Y) === 'burnt_ground' && obj(s, X2 - 2, Y) === 'none' && obj(s, X2 + 3, Y + 3) === 'tree_burnt', `burnt out: burnt ground, the bush gone, the tree left burnt (${ground(s, X2 + 1, Y)}, ${obj(s, X2 - 2, Y)}, ${obj(s, X2 + 3, Y + 3)})`);
  ok(ground(s, X2 + 14, Y) === 'rock' && ground(s, X2 + 12, Y) === 'water_shallow', 'stopped by water and bare rock');
  const kept = s.map.exportKept().kept;
  ok(kept.length > 10 && kept.some(([x, y, id]) => x === X2 + 1 && y === Y && GROUND_TILES[id].name === 'burnt_ground'), `the burnt ground kept with the map's changes, to be saved (${kept.length})`);
  void t0;
}

{
  // The wind: downwind it runs, upwind hardly.
  const s = await moved();
  const f = s.fires;
  quiet(s, { windMs: 12, windFrom: 270 });
  f.dryOverride = 0.8;
  f.ignite(X2, Y);
  for (let i = 0; i < 4; i++) {
    s.game.time += 3 * 60;
    f.tick(s.game.time);
  }
  const m = f.marks();
  const east = m.burn.filter(([x]) => x > X2).length, west = m.burn.filter(([x]) => x < X2).length;
  ok(east > west * 2, `a west wind drives it east (${east} east, ${west} west)`);
  ok(m.smoke.some(([x]) => x > X2 + 1), 'its smoke goes downwind');
  // Rain puts it out.
  quiet(s, { rainMm: 4, kind: 'heavy rain', windMs: 2 });
  for (let i = 0; i < 6; i++) {
    s.game.time += 10 * 60;
    f.tick(s.game.time);
  }
  ok(f.count() === 0, 'heavy rain puts it out');
}

{
  const s = await moved();
  const f = s.fires, g = s.game, a = s.player!;
  quiet(s);
  f.dryOverride = 1;
  // Standing in it.
  f.ignite(g.px, g.py);
  s.game.time += 60;
  f.tick(s.game.time);
  ok(a.need(Health).d.wounds.some((w) => w.cause === 'the flames') && /burn you/.test(s.hud.log.map((l) => l.text).join(' ')), 'standing in the flames, the wanderer burns');
  // Beaten out, doused (out of the flames, and whole again).
  (f as unknown as { burning: Map<string, unknown> }).burning.clear();
  a.need(Health).d.wounds = [];
  f.dryOverride = 0.2;
  f.ignite(g.px + 1, g.py);
  ok(f.actions(g.px + 1, g.py).some((x) => x.id === 'fire:beat'), 'grass alight may be beaten out');
  a.need(Skills).d100 = () => 5;
  f.act('fire:beat', g.px + 1, g.py);
  ok(!f.isBurning(g.px + 1, g.py), 'beaten out');
  f.ignite(g.px - 1, g.py);
  ok(!!f.actions(g.px - 1, g.py).find((x) => x.id === 'fire:douse')?.why, 'no water, no dousing');
  a.need(Inventory).stow(makeItem('waterskin'));
  f.act('fire:douse', g.px - 1, g.py);
  ok(!f.isBurning(g.px - 1, g.py), 'doused with water');
  // Set alight: a flame in hand.
  g.px += 6;
  ok(/flame in hand/.test(f.actions(g.px, g.py + 1).find((x) => x.id === 'fire:set')?.why ?? ''), 'setting a fire needs a flame in hand');
  (s as unknown as { heldLight: () => unknown }).heldLight = () => ({ def: 'torch' });
  f.act('fire:set', g.px, g.py + 1);
  ok(f.isBurning(g.px, g.py + 1), 'with a torch, it is set alight');
  // The save.
  const saved = f.export();
  const s2 = await play();
  s2.fires.import(saved);
  ok(s2.fires.isBurning(g.px, g.py + 1), 'fires burning are saved');
}

{
  // A house's floor and roof; arson in a town.
  const s = await moved((x, y) => (Math.abs(x - X2 - 4) <= 2 && Math.abs(y - Y) <= 2 ? 'floor_boards' : 'grass'));
  const f = s.fires;
  quiet(s);
  f.dryOverride = 1;
  s.map.roofs.set('house1', { id: 'house1', x0: X2 + 2, y0: Y - 2, w: 5, h: 5 } as never);
  f.ignite(X2 + 4, Y);
  for (let i = 0; i < 6; i++) {
    s.game.time += 30 * 60;
    f.tick(s.game.time);
  }
  ok(!s.map.roofs.has('house1') && s.map.roofsGone.has('house1') && ground(s, X2 + 4, Y) === 'burnt_ground', 'a house\'s floor burnt, its roof falls in, and that is kept');
}

{
  // Arson.
  const s = await moved();
  const f = s.fires, g = s.game;
  quiet(s);
  f.dryOverride = 1;
  (s.justice as unknown as { settlement: () => unknown }).settlement = () => ({ id: 'c5', name: 'Holm' });
  g.hud.settlement = { id: 'c5', name: 'Holm' } as never;
  (s.justice as unknown as { seers: () => unknown[] }).seers = () => [{ p: { id: 'w1', name: 'A Witness' }, x: g.px + 3, y: g.py }];
  (s.justice as unknown as { callWatch: () => void }).callWatch = () => {};
  (s as unknown as { heldLight: () => unknown }).heldLight = () => ({ def: 'torch' });
  f.act('fire:set', g.px - 1, g.py - 1);
  ok(s.law.charged('c5', 'arson') && /Fire-raiser/.test(s.hud.log.map((l) => l.text).join(' ')), 'a fire set in a town, seen: arson');
}

{
  // Lightning on a tree in dry weather.
  const s = await moved(() => 'grass', [[X2 + 6, Y, 'tree_broadleaf']]);
  quiet(s);
  s.fires.dryOverride = 0.8;
  s.game.dice.random = () => 0.5;
  s.storms.strike(X2 + 5, Y);
  ok(s.fires.isBurning(X2 + 6, Y), 'lightning sets a tree alight in dry weather');
}

console.log(failures ? `\n${failures} failure(s)` : '\nall passed');
process.exit(failures ? 1 : 0);
