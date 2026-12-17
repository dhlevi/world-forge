/**
 * Harder weather (docs/design/weather-and-world.md, X5a; game/storms.ts): blizzards and hail read
 * from the weather; lightning taking the tallest thing near (a tree blasted, or the wanderer, the more
 * surely in armour, with a long weapon or on the heights); hail on one out without a helm; sight in
 * a blizzard, and in fog over water; the way lost on a journey.
 * npx tsx apps/game/scripts/storms-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G, O, OBJECT_TILES } from '@worldforge/core/local/tiles';
import type { Weather } from '@worldforge/core/weather/weather';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Skills } from '../src/actors/components';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import { BLIZZARD_SIGHT, isBlizzard, isHail } from '../src/game/storms';
import type { RouteStep, StartSite } from '../src/worker/protocol';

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
const said = (s: PlaySession) => s.hud.log.slice(-3).map((l) => l.text).join(' | ');

{
  ok(isBlizzard(W({ kind: 'snow', rainMm: 1, windMs: 14 })) && !isBlizzard(W({ kind: 'snow', rainMm: 1, windMs: 6 })) && !isBlizzard(W({ kind: 'rain', rainMm: 4, windMs: 20 })), 'a blizzard is snow on a gale');
  const storm = W({ thunder: true, rainMm: 4, kind: 'heavy rain', tempC: 20 });
  let n = 0;
  for (let h = 0; h < 600; h++) if (isHail(storm, 'seed', h)) n++;
  ok(n > 150 && n < 250 && !isHail(W({ thunder: true, rainMm: 4, tempC: 1 }), 'seed', 1) && !isHail(W({ rainMm: 4, tempC: 20 }), 'seed', 1) && isHail(storm, 'seed', 7) === isHail(storm, 'seed', 7), `hail in a third of the warm storms' hours, the same each time (${n} of 600)`);
}

{
  // A tree near; the wanderer in the open.
  const s = await play(() => 'grass', [[X + 6, Y, 'tree_broadleaf']]);
  const g = s.game, a = s.player!;
  // (Wet weather: a struck tree is blasted, not set alight: fires-test.ts.)
  s.fires.dryOverride = 0;
  ok(s.storms.lightningRod() === 1, 'one in plain clothes, on low ground, stands out little');
  g.dice.random = () => 0.5;
  const r1 = s.storms.strike(X + 5, Y);
  ok(r1 === 'tree' && OBJECT_TILES[s.map.objectAt(X + 6, Y, null)].name === 'tree_dead', `lightning takes the tree, and leaves it blasted (${said(s)})`);
  const r2 = s.storms.strike(X - 15, Y + 15);
  ok(r2 === 'ground', 'out in the open, far from the wanderer, it strikes the ground');
  a.need(Inventory).stow(makeItem('spear'));
  const sp = a.need(Inventory).d.items.find((i) => i.def === 'spear')!;
  a.need(Inventory).put(sp, { at: 'hand', hand: 'right' });
  ok(s.storms.lightningRod() === 2, 'holding a spear, they stand out the more');
  g.dice.random = () => 0.1;
  const h = a.need(Health);
  const r3 = s.storms.strike(X + 1, Y - 2);
  ok(r3 === 'you' && h.d.wounds.some((w) => w.kind === 'burn') && /struck you/.test(said(s)), `no tree near: the wanderer struck (${said(s)})`);
  // The turn: the warning, with a long weapon and no tree near.
  h.d.wounds = [];
  g.dice.random = () => 0.99;
  s.storms.tick(g.time + 600, 600, W({ thunder: true, rainMm: 4, kind: 'heavy rain', tempC: 1 }));
  ok(/hair stands on end/.test(said(s)), 'their hair on end first, a warning');
}

{
  const s = await play();
  const g = s.game, a = s.player!, h = a.need(Health);
  // Hail, bare-headed and helmed.
  let hailHour = 0;
  const storm = W({ thunder: true, rainMm: 4, kind: 'heavy rain', tempC: 20 });
  while (!isHail(storm, s.o.settings.seed, hailHour)) hailHour++;
  const t = hailHour * 3600 + 60;
  g.dice.random = () => 0.05;
  s.storms.tick(t, 1800, storm);
  const bruises = h.d.wounds.filter((w) => w.cause === 'hailstones').length;
  ok(bruises > 0 && /Hail comes down/.test(s.hud.log.map((l) => l.text).join(' ')), `hail bruises one bare-headed out in it (${bruises})`);
  h.d.wounds = [];
  const helm = makeItem('helm');
  a.need(Inventory).stow(helm);
  a.need(Inventory).put(helm, { at: 'worn' });
  s.storms.tick(t + 1800, 1800, storm);
  ok(!h.d.wounds.some((w) => w.cause === 'hailstones'), 'a helm keeps it off');
  // Sight.
  ok(s.storms.sight(W({ kind: 'snow', rainMm: 1, windMs: 15 }), 30) === BLIZZARD_SIGHT, 'a blizzard cuts sight to a few paces');
  ok(s.storms.sight(W({ fog: 0.5 }), 20) === 20, 'fog on dry land, as before');
  // The way lost in a blizzard.
  (s.weather as unknown as { weather: () => Weather }).weather = () => W({ kind: 'snow', rainMm: 1, windMs: 15, tempC: -5 });
  a.need(Skills).d.levels.survival = 0;
  a.need(Skills).d100 = () => 99;
  g.dice.random = () => 0.1;
  const step = { cx: 0, cy: 0, min: 10, way: 'wild', ford: false, swim: false, biome: 0, sight: 1000 } as unknown as RouteStep;
  const lost = s.storms.lostWay(step);
  ok(lost >= 3600 && /lose the way/.test(said(s)), `a journey in a blizzard loses its way (${lost / 3600} h)`);
  ok(s.storms.lostWay({ ...step, way: 'road' } as RouteStep) === 0, 'not on a road');
}

{
  const s = await play((x) => (x < X - 1 ? 'water_shallow' : 'grass'));
  ok(s.storms.sight(W({ fog: 0.5 }), 20) < 20, `fog lies thicker over water (${s.storms.sight(W({ fog: 0.5 }), 20)} of 20)`);
}

console.log(failures ? `\n${failures} failure(s)` : '\nall passed');
process.exit(failures ? 1 : 0);
