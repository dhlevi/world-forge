/**
 * Water (docs/design/water.md): W1, the risk of deep water: keeping afloat by the load, the weight
 * of gear against the body, armour, the cold and wounds; tiring, going under and drowning; the
 * warning before swimming out with poor odds; and a river's swim on the travel map the same.
 * npx tsx apps/game/scripts/water-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import { G, O } from '@worldforge/core/local/tiles';
import type { Roof } from '@worldforge/core/local/roofs';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Body, Skills } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Needs } from '../src/actors/needs';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import { crossRiver, swimChance } from '../src/rules/crossing';
import type { ChunkData, LocalSite, PlacedPerson, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];
/** A lake east of the wanderer: deep water from two tiles off, thirty wide. */
const LAKE = { x0: X + 2, x1: X + 32 };
void O;
void ({} as Roof | undefined);

function world(people: PlacedPerson[]): SessionWorld {
  return {
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people, radius: 96 }),
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
  };
}
const host = { openCity: async () => {}, toTitle() {}, mercy() {} } satisfies SessionHost;
const site = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;
const town: LocalSite = { id: 'c1', name: 'Onson', tier: 'town', x: (X + 0.5) * TILE_M, y: -(Y + 0.5) * TILE_M, radiusM: 400 };

/** A session in a grassy town with the house, at an hour of the day, these people about. */
async function play(people: PlacedPerson[], hour = 12): Promise<PlaySession> {
  const restore = readSave(fixture);
  const day = Math.floor(restore.time / 86400) + 1;
  restore.time = day * 86400 + hour * 3600;
  const o: PlayOptions = { site, tile: [restore.player.x, restore.player.y], sites: [town], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world(people), host, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let cy = cy0 - 1; cy <= cy0 + 1; cy++) for (let cx = cx0 - 1; cx <= cx0 + 2; cx++) {
    const ground = new Uint8Array(N).fill(G('grass')), object = new Uint8Array(N);
    for (let k = 0; k < N; k++) {
      const x = cx * CHUNK + (k % CHUNK);
      if (x >= LAKE.x0 && x <= LAKE.x1) ground[k] = G('water_deep');
    }
    s.map.add({ cx, cy, ground, object, area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [], ms: 0 } as unknown as ChunkData);
  }
  s.game.z = null;
  s.advance(1);
  for (let i = 0; i < 20 && s.people.size < people.length; i++) await new Promise((r) => setTimeout(r, 5));
  s.advance(1);
  (s.game as unknown as { isVisible: () => boolean }).isVisible = () => true;
  return s;
}
const put = (s: PlaySession, x: number, y: number) => {
  s.game.px = x;
  s.game.py = y;
};
const log = (s: PlaySession) => s.hud.log.map((l) => l.text).join(' / ');
/** A swimmer of a level, rested, in mild weather, carrying nothing but what is given. */
function swimmer(s: PlaySession, level: number): void {
  const a = s.player!;
  a.need(Skills).d.levels.swimming = level;
  const inv = a.need(Inventory);
  inv.d.items = inv.d.items.filter((i) => i.loc?.at === 'worn' && !/armour/.test(i.def));
  const n = a.need(Needs);
  n.d.airC = 18;
  const P = n.pools();
  if (P) P.physBurst.value = P.physBurst.max;
}
/** Swims east into the lake as far as it can, a step at a time: how many tiles, and whether drowned. */
function swimOut(s: PlaySession, tiles: number): number {
  let n = 0;
  for (let i = 0; i < tiles + 2 && !s.state.dead; i++) {
    s.game.move(1, 0);
    s.advance(0);
    if (s.game.px >= LAKE.x0) n++;
  }
  return n;
}

console.log('keeping afloat (W1)');
{
  const s = await play([]);
  swimmer(s, 30);
  const a = s.player!, inv = a.need(Inventory);
  const light = swimChance(a, { load: 1, airC: 18 });
  a.need(Skills).d.levels.swimming = 0;
  const none = swimChance(a, { load: 1, airC: 18 });
  a.need(Skills).d.levels.swimming = 30;
  ok(none < 45 && none > 15, `no swimmer, unladen, keeps afloat only with difficulty (${none})`);
  ok(light >= 70, `a fair swimmer, unladen, in mild water keeps afloat easily (${light} in a hundred)`);
  const body = a.need(Body).d.weightKg;
  for (let i = 0; i < Math.round(body / 10); i++) inv.d.items.push(makeItem('stone_block', { kg: 10 } as never) );
  const heavy = swimChance(a, { load: s.invSlow(), airC: 18 });
  ok(heavy < 30, `with their own weight in gear, very hard (${heavy}; load ${s.invSlow().toFixed(2)})`);
  inv.d.items = inv.d.items.filter((i) => i.def !== 'stone_block');
  const cold = swimChance(a, { load: 1, airC: 0 });
  const mail = makeItem('mail_shirt');
  inv.d.items.push(mail);
  mail.loc = { at: 'worn' } as never;
  const armoured = swimChance(a, { load: s.invSlow(), airC: 18 });
  ok(armoured < light - 15, `in a mail shirt, harder (${armoured})`);
  ok(cold < light, `and the cold counts (${cold})`);
  ok(swimChance(a, { load: 1, airC: 18, river: true }) < swimChance(a, { load: 1, airC: 18 }), 'a river\'s current is harder than still water');
}
{
  // Warned before swimming out with poor odds; a second step swims.
  const s = await play([]);
  swimmer(s, 0);
  const inv = s.player!.need(Inventory);
  const body = s.player!.need(Body).d.weightKg;
  for (let i = 0; i < Math.round(body / 10); i++) inv.d.items.push(makeItem('stone_block', { kg: 10 } as never));
  put(s, LAKE.x0 - 1, Y);
  s.game.move(1, 0);
  ok(s.game.px === LAKE.x0 - 1 && /could well drown/.test(log(s)), `warned at the water's edge (${s.hud.log.at(-1)?.text})`);
  s.game.move(1, 0);
  ok(s.game.px === LAKE.x0, 'walking on again swims out');
}
{
  const s = await play([]);
  swimmer(s, 30);
  put(s, LAKE.x0 - 1, Y);
  s.game.move(1, 0);
  ok(s.game.px === LAKE.x0, 'a fair swimmer, unladen, is not warned');
}
{
  // No swimmer, weighed down with their own weight in gear, out across the lake: drowns.
  let drowned = 0, made = 0;
  for (let t = 0; t < 3; t++) {
    const s = await play([]);
    swimmer(s, 0);
    const inv = s.player!.need(Inventory), body = s.player!.need(Body).d.weightKg;
    for (let i = 0; i < Math.round(body / 10); i++) inv.d.items.push(makeItem('stone_block', { kg: 10 } as never));
    put(s, LAKE.x0, Y);
    swimOut(s, 28);
    if (s.state.dead) drowned++;
    else if (s.game.px > LAKE.x1) made++;
  }
  ok(drowned >= 2, `weighed down and no swimmer, across thirty tiles of lake: drowned ${drowned} times in 3 (across ${made})`);
}
{
  // A fair swimmer, unladen, crosses.
  let crossed = 0;
  for (let t = 0; t < 3; t++) {
    const s = await play([]);
    swimmer(s, 35);
    put(s, LAKE.x0 - 1, Y);
    swimOut(s, 32);
    if (!s.state.dead && (s.player!.need(Health).d.cond.drowning ?? 0) < 0.5) crossed++;
  }
  ok(crossed === 3, `a fair swimmer, unladen, crosses the lake (${crossed} of 3)`);
}
{
  // On the travel map, a river swum with the gear's weight against the body: a fumble may drown.
  const s = await play([]);
  swimmer(s, 0);
  const a = s.player!, inv = a.need(Inventory), body = a.need(Body).d.weightKg;
  for (let i = 0; i < Math.round(body / 10); i++) inv.d.items.push(makeItem('stone_block', { kg: 10 } as never));
  a.need(Skills).d100 = () => 100;
  crossRiver(a, 'swim', { now: s.game.time, load: s.invSlow(), biome: 0, airC: 18, random: () => 0.5 });
  ok((a.need(Health).d.cond.drowning ?? 0) >= 1, `swept away under that load, the river drowns them (${(a.need(Health).d.cond.drowning ?? 0).toFixed(2)})`);

}

console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
