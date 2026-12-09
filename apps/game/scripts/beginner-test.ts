/**
 * A beginner's fights (from play, 9 December 2026; docs/design/combat.md, The beginner's fights): a
 * wanderer of a beginner's skill (Polearms 28, Dodge 21, no armour) with a spear, in a real session
 * on the local map, against the monsters below: the lesser ones, alone and in twos and threes,
 * mostly beaten; a ghoul, a real fight; a pack of ghouls, a death. Each fight is fought to its end:
 * the wanderer strikes the nearest in reach, and the monsters fight back in time (world/fauna.ts).
 * npx tsx apps/game/scripts/beginner-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { readSave } from '../src/game/save';
import { Skills } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { Needs } from '../src/actors/needs';
import { readyWeapon } from '../src/rules/combat';
import { PlaySession, type PlayOptions, type SessionWorld } from '../src/game/session';
import type { AnimalGroup, ChunkData, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];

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

/** A fight to its end against `n` of a kind: 'won', or how the wanderer was lost. */
async function fight(seed: number, species: string, n: number, weapon: string): Promise<string> {
  const s = session();
  const p = s.player!, inv = p.need(Inventory);
  Object.assign(p.need(Skills).d.levels, { polearms: 27.8, longblades: 12.8, dodge: 21.5, shield: 17.7, athletics: 17.9 });
  inv.d.items.push({ ...makeItem(weapon), loc: { at: 'pack' } } as never);
  readyWeapon(inv);
  // Fresh in body (the fixture's wanderer has been on the road).
  const h0 = s.health()!;
  Object.assign(h0.d, Health.fresh(75));
  h0.setNow(s.game.time);
  Object.assign(p.need(Needs).d, Needs.fresh());
  const g = s.game;
  g.time += seed * 7;
  const members = Array.from({ length: n }, (_, k) => ({ x: g.px + 1, y: g.py - 1 + k, z: null }));
  const gr: AnimalGroup = { id: `m:${seed}`, species, members, home: { x: g.px, y: g.py, r: 10 }, water: null };
  s.fauna.take([gr], g, true);
  g.refresh();
  for (let t = 0; t < 400; t++) {
    const h = s.health()!;
    if (h.dead || s.state.dead) return 'dead';
    if (h.senseless()) return 'senseless';
    const foes = s.fights.inReach().filter((f) => f.kind === 'beast');
    if (!foes.length) {
      if (![...s.fauna.all()].some((a) => a.fight)) return 'won';
      g.time += 1;
      s.tick(g.time);
      continue;
    }
    const before = g.time;
    s.fights.attack(foes[0]);
    if (g.time === before) g.time += 1;
    s.tick(g.time);
  }
  return 'long';
}
const SEEDS = 12;
async function tally(species: string, n: number, weapon = 'spear'): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (let k = 1; k <= SEEDS; k++) {
    const r = await fight(k, species, n, weapon);
    out[r] = (out[r] ?? 0) + 1;
  }
  console.log(`  ${weapon} against ${n} ${species}: ${JSON.stringify(out)}`);
  return out;
}
const won = (t: Record<string, number>) => (t.won ?? 0) / SEEDS;

console.log('a beginner with a spear');
ok(won(await tally('giant_rat', 3)) >= 0.9, 'three giant rats: beaten');
ok(won(await tally('kobold', 2)) >= 0.9, 'two kobolds: beaten');
ok(won(await tally('goblin', 2)) >= 0.75, 'two goblins: mostly beaten');
ok(won(await tally('skeleton', 1)) >= 0.9, 'one of the restless dead: beaten');
ok(won(await tally('ghoul', 1)) >= 0.6, 'a ghoul: a real fight, mostly won');
ok(won(await tally('ghoul', 3)) <= 0.5, 'a pack of three ghouls: too many for a beginner');

console.log(failures ? `\n${failures} failed` : '\nall beginner tests passed');
process.exit(failures ? 1 : 0);
