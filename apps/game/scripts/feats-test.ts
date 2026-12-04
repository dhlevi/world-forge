/**
 * Shoving and leaping (game/feats.ts), in a made-up place: a meadow ending at a cliff nine metres
 * high, a crevasse across it beyond, and below the land a ledge over the open air of the deep. A
 * man is shoved back a step, then over the cliff; a wolf over the drop in the deep; and the
 * wanderer leaps the crevasse, and falls short of it.
 * npx tsx apps/game/scripts/feats-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G, O } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Skills } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { Resident } from '../src/world/population';
import type { ChunkData, PlacedPerson, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];

const person = (id: string, dx: number, dy: number, z: number | null = null): PlacedPerson => {
  const at = { x: X + dx, y: Y + dy, z };
  return {
    id, name: `${id} Holt`, given: id, female: false, age: 30, culture: 0, people: 'the folk', trade: 'cooper', role: 'head', traits: [], means: 'middling',
    household: `the household of ${id}`, homeId: `h-${id}`, ties: [], template: 'craft', day: 0,
    plan: [{ from: 0, to: 24, act: 'work', place: 'out', at }], home: at, at, facing: 's',
    look: { kind: 'human', skin: '#d8b090', hair: '#5a3a20', hairStyle: 'short', beard: 'none', cloth: ['#7a6a50', '#6a5a46', '#4e5a3e'] },
  };
};

const world = (people: PlacedPerson[]): SessionWorld => ({
  bus: new MessageDispatcher(),
  requestChunk: () => {},
  climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
  requestRoute: async () => ({ steps: null, partial: false }),
  requestPeople: async () => ({ people, radius: 96 }),
  site: async () => ({ site: null, gates: [] }),
  starts: () => [],
});
const host = { openCity: async () => {}, toTitle() {}, mercy() {} } satisfies SessionHost;
const site = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;

/**
 * The meadow at 30 m east to X + 3; beyond it the land 9 m lower (a cliff). A crevasse across the
 * meadow at Y - 5 (x from X - 4 to X - 2). Below the land at level -120: a ledge (x up to X + 1)
 * over open air (X + 2 on), the floor two levels down.
 */
async function play(people: PlacedPerson[]): Promise<PlaySession> {
  const o: PlayOptions = { site, tile: [X, Y], sites: [], gameId: start.id, settings: start.settings, restore: start, character: null };
  const s = new PlaySession(world(people), host, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let cy = cy0 - 1; cy <= cy0 + 1; cy++) for (let cx = cx0 - 1; cx <= cx0 + 1; cx++) {
    const ground = new Uint8Array(N).fill(G('grass')), object = new Uint8Array(N), elev = new Int16Array(N);
    const ledge = { z: -120, ground: new Uint8Array(N), object: new Uint8Array(N), area: new Uint16Array(N) };
    const mid = { z: -121, ground: new Uint8Array(N), object: new Uint8Array(N), area: new Uint16Array(N) };
    const floor = { z: -122, ground: new Uint8Array(N), object: new Uint8Array(N), area: new Uint16Array(N) };
    for (let k = 0; k < N; k++) {
      const x = cx * CHUNK + (k % CHUNK), y = cy * CHUNK + Math.floor(k / CHUNK);
      elev[k] = x <= X + 2 ? 30 : 21;
      if (y === Y - 5 && x >= X - 4 && x <= X - 2) object[k] = O('crevasse')!;
      if (Math.abs(y - Y) <= 6 && Math.abs(x - X) <= 12) {
        if (x <= X + 1) ledge.ground[k] = G('cave_floor');
        else {
          ledge.ground[k] = G('air');
          mid.ground[k] = G('air');
        }
        floor.ground[k] = G('cave_floor');
      }
    }
    s.map.add({ cx, cy, ground, object, area: new Uint16Array(N), areas: [''], elev, sites: [], roofs: [], layers: [floor, mid, ledge], ms: 0 } as ChunkData);
  }
  s.game.z = null;
  s.advance(1);
  for (let i = 0; i < 20 && s.people.size < people.length; i++) await new Promise((r) => setTimeout(r, 5));
  s.advance(1);
  return s;
}
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
/** The wanderer's dice fixed: low rolls succeed, high fail. */
const roll = (s: PlaySession, n: number) => {
  s.player!.get(Skills)!.d100 = () => n;
};
/** What was told lately (the last few lines: a skill's progress may come after). */
const last = (s: PlaySession) => s.game.hud.log.slice(-8).map((l) => l.text).join(' / ');

console.log('shoving');
{
  const s = await play([person('Cob', 1, 0), person('Ada', 2, 3)]);
  const cob = byId(s, 'Cob');
  ok(!!cob && s.field.actions(cob.x, cob.y).some((a) => a.id === 'p:shove'), `the skill menu offers a shove (${s.field.actions(cob.x, cob.y).find((a) => a.id === 'p:shove')?.label})`);
  roll(s, 1);
  const [cx, cy] = [cob.x, cob.y];
  s.game.px = cx - 1;
  s.game.py = cy;
  // (He would run off at once, crying for the watch: held here to see where the shove left him.)
  const flee = s.strife.provoke.bind(s.strife);
  s.strife.provoke = () => {};
  const did = s.feats.shove({ kind: 'person', r: cob });
  s.strife.provoke = flee;
  ok(did && cob.x === cx + 1 && cob.y === cy && cob.z === null, `a shove on open ground: he staggers back a step ("${last(s)}")`);
  // At the cliff's edge: over it.
  s.people.shoved(cob, { x: X + 2, y: Y, z: null });
  s.game.px = X + 1;
  s.game.py = Y;
  roll(s, 1);
  const h = cob.actor.get(Health)!, before = h.d.wounds.length;
  ok(s.feats.shove({ kind: 'person', r: cob }) && cob.x === X + 3 && h.d.wounds.length > before && /over the edge of the cliff/.test(last(s)), `and again, at the cliff's edge: over it, 9 m, hurt ("${last(s)}")`);
  // A failed shove: nothing moves.
  const ada = byId(s, 'Ada');
  s.people.shoved(ada, { x: X - 6, y: Y + 3, z: null });
  s.game.px = ada.x - 1;
  s.game.py = ada.y;
  roll(s, 90);
  const ax = ada.x;
  const did2 = s.feats.shove({ kind: 'person', r: ada });
  ok(did2 && ada.x !== ax + 1 && /cannot move|keep/.test(last(s)), `a shove that fails: she keeps her feet ("${last(s)}")`);
  s.dispose();
}

console.log('\nin the deep');
{
  const s = await play([]);
  s.game.setFloor(-120);
  s.game.px = X;
  s.game.py = Y;
  s.fauna.take([{ id: 'w:0,0:0:wolf:0', species: 'wolf', members: [{ x: X + 1, y: Y, z: null }], home: { x: X + 1, y: Y, r: 10 }, water: null }], s.game);
  const wolf = s.fauna.at(X + 1, Y)!;
  ok(!!wolf && s.feats.beyond(X + 2, Y, -120, -120).kind === 'drop', 'a wolf at the edge of a ledge, the open air beyond it');
  roll(s, 1);
  ok(s.feats.shove({ kind: 'beast', a: wolf }) && !s.fauna.at(X + 1, Y) && /falls 6 m into the dark/.test(last(s)), `shoved over: gone into the dark below ("${last(s)}")`);
  s.dispose();
}

console.log('\nleaping');
{
  const s = await play([]);
  s.game.px = X - 3;
  s.game.py = Y - 4;
  const l = s.feats.leapTo(X - 3, Y - 6);
  ok(!!l && l.gap === 1 && /crevasse/.test(l.over) && s.field.actions(X - 3, Y - 6).some((a) => a.id === 'leap'), `across the crevasse: a leap of one tile (${s.field.actions(X - 3, Y - 6).find((a) => a.id === 'leap')?.label})`);
  ok(!s.feats.leapTo(X - 3, Y - 2) && !s.feats.leapTo(X, Y - 4), 'no leap where there is no gap, nor one off the line');
  const hard = s.feats.leapChance(3), easy = s.feats.leapChance(1);
  ok(easy > hard, `a wider gap is harder (${easy} in 100 over one tile, ${hard} over three)`);
  roll(s, 1);
  ok(s.feats.leap(X - 3, Y - 6) && s.game.px === X - 3 && s.game.py === Y - 6, `leapt: on the far side ("${last(s)}")`);
  roll(s, 100);
  const h = s.health()!, before = h.d.wounds.length;
  ok(s.feats.leap(X - 3, Y - 4) && s.game.py === Y - 6 && h.d.wounds.length > before && /crevasse/.test(last(s)), `and back, fallen short: into it, and out again on the near side, hurt ("${last(s)}")`);
  s.dispose();
}

if (failures) {
  console.log(`${failures} failure(s)`);
  process.exit(1);
}
console.log('All feats tests passed.');
