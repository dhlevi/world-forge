/**
 * Light on the local map (game/game.ts, computeSight; from play, 11 December 2026): a fire lights
 * what it can reach whether or not the wanderer can see the fire itself, and walls stop its light.
 * npx tsx apps/game/scripts/light-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G, O } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const restore = readSave(fixture);
const [X, Y] = [restore.player.x, restore.player.y];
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
const o: PlayOptions = { site, tile: [X, Y], sites: [], gameId: restore.id, settings: restore.settings, restore, character: null };
const s = new PlaySession(world, host, o);
const N = CHUNK * CHUNK;
const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
for (let cy = cy0 - 2; cy <= cy0 + 2; cy++) for (let cx = cx0 - 2; cx <= cx0 + 2; cx++) {
  s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [] } as never);
}
s.game.z = null;
s.state.mode = 'local';
s.game.carriedLight = () => 0;

console.log('a fire round a corner');
{
  // Night: the wanderer sees two tiles by the sky. A wall hides a campfire from them.
  s.game.ambient = { light: 0.02, range: 2 };
  for (let y = Y - 6; y <= Y - 1; y++) s.map.setObject(X + 3, y, O('rock_wall'));
  s.map.setObject(X + 5, Y - 3, O('campfire'));
  s.game.px = X;
  s.game.py = Y;
  s.game.refresh();
  ok(!s.game.isVisible(X + 5, Y - 3), 'the fire itself is out of sight behind the wall');
  ok(s.game.isVisible(X + 4, Y + 3) && s.game.lightAt(X + 4, Y + 3).fire, 'but the ground it lights, in sight, is seen by its light');
  ok(!s.game.isVisible(X + 2, Y - 3), 'and the wall keeps its light from the far side');
  s.map.setObject(X + 5, Y - 3, 0);
  s.game.ambient = { light: 0.02, range: 2 };
  s.game.refresh();
  ok(!s.game.isVisible(X + 4, Y + 3), 'put out, that ground is dark again');
}

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nall passed');
