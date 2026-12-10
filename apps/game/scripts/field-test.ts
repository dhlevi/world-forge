import { OBJECT_TILES as OBJ_T, joinsWith } from '@worldforge/core/local/tiles';
/**
 * Fieldcraft, stage 1 (docs/design/fieldcraft.md; game/fieldcraft.ts): the skill menu lists what can
 * be done at a tile, with why not; a thing out of reach is walked to first, round what is in the
 * way; a fire is made anywhere on open ground with flint and wood carried or gathered about, as a
 * small camp; and raw meat and game are roasted at a fire, to carry.
 * npx tsx apps/game/scripts/field-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G, objectId } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Skills } from '../src/actors/components';
import { Needs } from '../src/actors/needs';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { fightOf } from '../src/rules/beasts';
import { readSave } from '../src/game/save';
import { applyScenario } from '../src/game/scenario';
import { SCENARIOS } from '../src/actors/creation/scenarios';
import { History } from '../src/actors/components/history';
import { PlaySession, type PlayOptions, type SessionWorld } from '../src/game/session';
import type { ChunkData, StartSite } from '../src/worker/protocol';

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

/** A house east of the start (a first floor above it, a window in its west wall up there). */
/** The level of the cavern below, in the deep (game/camp.ts, DEEP_BELOW). */
const DZ = -70;
const HOUSE = { x0: X + 10, x1: X + 14, y0: Y - 2, y1: Y + 2 };
const inHouse = (x: number, y: number) => x >= HOUSE.x0 && x <= HOUSE.x1 && y >= HOUSE.y0 && y <= HOUSE.y1;
const houseEdge = (x: number, y: number) => inHouse(x, y) && (x === HOUSE.x0 || x === HOUSE.x1 || y === HOUSE.y0 || y === HOUSE.y1);

/** A meadow with a wood to the north, a wall across the way east, a house beyond it, and a road to the south. */
function session(): PlaySession {
  const o: PlayOptions = { site: { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite, tile: [X, Y], sites: [], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world, { openCity: async () => {}, toTitle() {} }, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  const tree = objectId('tree_broadleaf')!, wall = objectId('wall_stone')!;
  for (let cy = cy0 - 1; cy <= cy0 + 1; cy++) for (let cx = cx0 - 1; cx <= cx0 + 1; cx++) {
    const ground = new Uint8Array(N), object = new Uint8Array(N);
    const up = { z: 11, ground: new Uint8Array(N), object: new Uint8Array(N), area: new Uint16Array(N) };
    // The same house far below, cut in the rock of a cavern of the deep: its floor, and the floor above.
    const deep = { z: DZ, ground: new Uint8Array(N), object: new Uint8Array(N), area: new Uint16Array(N) };
    const deepUp = { z: DZ + 1, ground: new Uint8Array(N), object: new Uint8Array(N), area: new Uint16Array(N) };
    let upper = false;
    for (let k = 0; k < N; k++) {
      const x = cx * CHUNK + (k % CHUNK), y = cy * CHUNK + Math.floor(k / CHUNK);
      ground[k] = G(y === Y + 6 ? 'road' : 'grass');
      if (y < Y - 3 && y > Y - 12 && (x + y) % 3 === 0) object[k] = tree;
      if (x === X + 4 && y >= Y - 2 && y <= Y + 2) object[k] = wall;
      deep.ground[k] = G('cave_floor');
      if (inHouse(x, y)) {
        deep.ground[k] = deepUp.ground[k] = G('floor_boards');
        if (houseEdge(x, y)) deep.object[k] = x === HOUSE.x0 && y === Y + 1 ? objectId('window')! : objectId('rock_wall')!;
        if (houseEdge(x, y)) deepUp.object[k] = x === HOUSE.x0 && y === Y ? objectId('window')! : objectId('rock_wall')!;
      }
      if (inHouse(x, y)) {
        upper = true;
        ground[k] = up.ground[k] = G('floor_boards');
        if (houseEdge(x, y)) object[k] = wall;
        if (houseEdge(x, y)) up.object[k] = x === HOUSE.x0 && y === Y ? objectId('window')! : wall;
      }
    }
    s.map.add({ cx, cy, ground, object, area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: upper ? [up, deep, deepUp] : [deep], ms: 0 } as ChunkData);
  }
  s.game.z = null;
  s.field.stepMs = 0;
  s.game.px = X;
  s.game.py = Y;
  s.game.camps.import([]);
  const inv = s.player!.need(Inventory);
  for (const i of [...inv.d.items]) if (i.def === 'flint' || i.def === 'firewood' || i.def === 'stick') inv.drop(i.uid);
  return s;
}
const ids = (s: PlaySession, x: number, y: number) => s.field.actions(x, y).map((a) => a.id);

console.log('the skill menu');
{
  const s = session();
  const acts = s.field.actions(X + 2, Y - 2);
  ok(acts.some((a) => a.id === 'walk') && acts.some((a) => a.id === 'gather') && acts.some((a) => a.id === 'snare'), `a meadow tile offers walking, gathering and a snare (${acts.map((a) => a.id).join(', ')})`);
  ok(acts.find((a) => a.id === 'fire')?.why === 'You have nothing to light a fire with.', 'and a fire, but not without flint and steel');
  s.player!.need(Inventory).stow(makeItem('flint'));
  ok(!s.field.actions(X + 2, Y - 2).find((a) => a.id === 'fire')?.why, 'with it, a fire there');
  ok(/open, dry ground/.test(s.field.actions(X, Y + 6).find((a) => a.id === 'fire')?.why ?? ''), 'but none on the road');
  ok(!ids(s, X + 4, Y).includes('walk'), 'and a wall cannot be walked onto');
  await s.field.act('walk', X + 6, Y);
  ok(s.game.px === X + 6 && s.game.py === Y, `walking there goes round the wall (now at ${s.game.px - X}, ${s.game.py - Y})`);
  // Walking is a step at a time, each shown, and stopped by the player.
  s.field.stepMs = 20;
  const walk = s.field.act('walk', X - 10, Y);
  await new Promise((r) => setTimeout(r, 70));
  const mid = s.game.px;
  ok(s.field.busy && mid < X + 6 && mid > X - 10, `the walk goes a step at a time (part way, at ${mid - X})`);
  s.field.cancelWalk();
  await walk;
  ok(!s.field.busy && s.game.px > X - 10, `and stops when the player stops it (at ${s.game.px - X})`);
  s.field.stepMs = 0;
  s.dispose();
}

console.log('\na fire anywhere');
{
  let lit = 0, tries = 0, fromSticks = false;
  for (let k = 0; k < 6; k++) {
    const s = session();
    const inv = s.player!.need(Inventory);
    inv.stow(makeItem('flint'));
    await s.field.act('fire', X + 1, Y - 5);
    for (let i = 0; i < 4 && !s.game.camps.at(X + 1, Y - 5)?.fire.lit; i++) await s.field.act('relight', X + 1, Y - 5);
    tries++;
    const camp = s.game.camps.at(X + 1, Y - 5);
    if (camp?.fire.lit && camp.x === X + 1) lit++;
    if (k === 0) ok(!!camp && Math.max(Math.abs(s.game.px - camp.x), Math.abs(s.game.py - camp.y)) <= 1, 'the wanderer walks to the place and lays a fire there, a small camp');
    s.dispose();
  }
  ok(lit >= tries - 1, `by the wood, with wood gathered about, it lights (${lit} of ${tries})`);
  // In the open meadow, far from the wood: only with sticks carried.
  const s = session();
  s.game.py = Y + 3;
  const inv = s.player!.need(Inventory);
  inv.stow(makeItem('flint'));
  inv.stow(makeItem('stick', { qty: 4 }));
  const why = s.field.whyNoNewFire(X - 6, Y + 3);
  await s.field.act('fire', X - 6, Y + 3);
  for (let i = 0; i < 4 && !s.game.camps.at(X - 6, Y + 3)?.fire.lit; i++) await s.field.act('relight', X - 6, Y + 3);
  fromSticks = !inv.d.items.some((i) => i.def === 'stick') && !!s.game.camps.at(X - 6, Y + 3);
  ok(!why && fromSticks, 'the sticks carried feed it');
  ok(/close by already/.test(s.field.whyNoNewFire(X - 5, Y + 3) ?? ''), 'and a second fire is not laid beside the first');
  s.dispose();
}

console.log('\nroasting');
{
  let roasted = 0, burnt = 0;
  for (let k = 0; k < 8; k++) {
    const s = session();
    const inv = s.player!.need(Inventory);
    inv.stow(makeItem('flint'));
    await s.field.act('fire', X + 1, Y - 5);
    for (let i = 0; i < 4 && !s.game.camps.at(X + 1, Y - 5)?.fire.lit; i++) await s.field.act('relight', X + 1, Y - 5);
    inv.stow(makeItem('raw_meat', { qty: 2 }));
    inv.stow(makeItem('rabbit'));
    if (k === 0) ok(ids(s, X + 1, Y - 5).includes('roast'), 'the fire offers roasting what is carried raw');
    const t0 = s.game.time;
    await s.field.act('roast', X + 1, Y - 5);
    if (k === 0) ok(s.game.time - t0 >= 30 * 60, `which takes a while (${Math.round((s.game.time - t0) / 60)} min)`);
    const left = inv.d.items.filter((i) => i.def === 'raw_meat' || i.def === 'rabbit').length;
    if (left) failures++;
    const got = inv.d.items.filter((i) => i.def.startsWith('roast_'));
    if (got.length) roasted++;
    if (got.length < 2) burnt++;
    s.dispose();
  }
  ok(roasted >= 6, `raw meat and game come out roasted, to carry (${roasted} of 8 times)`);
  console.log(`  (some burnt or lost in ${burnt} of 8)`);
}

// ---- Climbing trees and walls (game/climbing.ts) ----
console.log('\nclimbing');
{
  const s = session();
  s.player!.need(Skills).d.levels.climbing = 95;
  // The nearest tree to the north, and the tile below it to stand on.
  let tx = X, ty = Y;
  for (let y = Y - 4; y > Y - 12 && ty === Y; y--) for (let x = X - 3; x <= X + 3; x++) if ((x + y) % 3 === 0) {
    tx = x;
    ty = y;
    break;
  }
  ok(ids(s, tx, ty).includes('climb') && /Climb the tree/.test(s.field.actions(tx, ty).find((a) => a.id === 'climb')?.label ?? ''), `a tree can be climbed (${s.field.actions(tx, ty).find((a) => a.id === 'climb')?.label})`);
  await s.field.act('climb', tx, ty);
  ok(!!s.game.aloft && s.game.px === tx && s.game.py === ty && s.game.aloft.kind === 'tree', `up the tree: ${s.game.aloft?.m} m up`);
  ok(ids(s, tx, ty).includes('lookout') && !ids(s, tx + 1, ty).includes('climb'), 'up there one can look out, and not climb another');
  const far = s.game.discovery.known(tx + 1200, ty);
  await s.field.act('lookout', tx, ty);
  ok(!far && s.game.discovery.known(tx + 1200, ty), 'looking out shows the country far about on the travel map');
  // A wolf below cannot reach one up a tree.
  const said: string[] = [];
  const say0 = s.game.say.bind(s.game);
  s.game.say = (t, tip, tone) => {
    said.push(t);
    say0(t, tip, tone);
  };
  const before = JSON.stringify(s.health()!.d.wounds);
  const wolf = SPECIES_BY_ID.get('wolf')!;
  s.fights.beastBlow({ id: 'w1', s: wolf } as never, fightOf(wolf).blows[0]);
  ok(JSON.stringify(s.health()!.d.wounds) === before && said.some((t) => /wolf leaps at the tree, but cannot reach you/.test(t)), 'a wolf below cannot reach one up a tree');
  s.game.say = say0;
  ok(s.game.move(0, 1) && !s.game.aloft && s.game.py === ty + 1, 'a step off is a climb down');
  // A town wall: climbed, walked along, and crossed.
  const wx = X - 6, tw = objectId('town_wall')!;
  for (let y = Y - 2; y <= Y + 2; y++) s.map.setObject(wx, y, tw);
  s.game.px = wx + 1;
  s.game.py = Y;
  await s.field.act('climb', wx, Y);
  ok(s.game.aloft?.kind === 'wall' && s.game.aloft.m === 7 && s.game.px === wx, 'up onto the town wall, 7 m');
  ok(s.game.move(0, 1) && !!s.game.aloft && s.game.px === wx && s.game.py === Y + 1, 'and along its top');
  ok(s.game.move(-1, 0) && !s.game.aloft && s.game.px === wx - 1, 'and down the far side: over the wall');
  // Saved and loaded up a tree.
  s.game.px = tx;
  s.game.py = ty + 1;
  await s.field.act('climb', tx, ty);
  const snap = s.snapshot();
  ok(snap.player.aloft?.kind === 'tree', 'up a tree, the save keeps it');
  s.toTravel();
  ok(s.state.mode === 'local', 'and the road is not taken from up a tree');
}
{
  // A house's wall: up to the window above and in, and out of it and down again.
  const s = session();
  s.player!.need(Skills).d.levels.climbing = 95;
  s.game.px = HOUSE.x0 - 1;
  s.game.py = Y;
  const label = s.field.actions(HOUSE.x0, Y).find((a) => a.id === 'climb_in')?.label ?? '';
  ok(/window above, 3 m/.test(label), `a house's wall can be climbed to the window above (${label})`);
  ok(!ids(s, HOUSE.x0, Y - 1).includes('climb_in'), 'not where there is no window above');
  await s.field.act('climb_in', HOUSE.x0, Y);
  ok(s.game.z === 11 && s.game.px === HOUSE.x0 + 1 && s.game.py === Y && !s.game.aloft, `in at the window, onto the floor above (z ${s.game.z} at ${s.game.px - HOUSE.x0})`);
  const out = s.field.actions(HOUSE.x0, Y).find((a) => a.id === 'climb_out')?.label ?? '';
  ok(/out of the window and down the wall, 3 m/.test(out), `and out of it again (${out})`);
  await s.field.act('climb_out', HOUSE.x0, Y);
  ok(s.game.z === null && s.game.px === HOUSE.x0 - 1 && s.game.py === Y, 'down the wall to the ground outside');
  // From inside on the ground floor, the wall is not climbed.
  s.game.px = HOUSE.x0 + 1;
  ok(!ids(s, HOUSE.x0, Y).includes('climb_in'), 'nor from inside the house');
  // A window on the ground floor (from play, 9 December 2026): climbed through, in and out.
  s.map.setObject(HOUSE.x0, Y + 1, objectId('window')!);
  s.game.px = HOUSE.x0 - 1;
  s.game.py = Y + 1;
  const thru = s.field.actions(HOUSE.x0, Y + 1).find((a) => a.id === 'climb_thru');
  ok(thru?.label === 'Climb in through the window' && !thru.why, `a ground-floor window can be climbed through from the street (${thru?.label})`);
  await s.field.act('climb_thru', HOUSE.x0, Y + 1);
  ok(s.game.z === null && s.game.px === HOUSE.x0 + 1 && s.game.py === Y + 1, 'in over the sill, onto the floor inside');
  ok(s.field.actions(HOUSE.x0, Y + 1).find((a) => a.id === 'climb_thru')?.label === 'Climb out through the window', 'and out of it again from inside');
  await s.field.act('climb_thru', HOUSE.x0, Y + 1);
  ok(s.game.px === HOUSE.x0 - 1, 'out over the sill to the street');
  ok(!ids(s, HOUSE.x0, Y + 2).includes('climb_thru'), 'a wall is not climbed through');
  // The same in a house cut in the rock of a cavern in the deep (from play, 9 December 2026).
  s.game.setFloor(DZ);
  s.game.px = HOUSE.x0 - 1;
  s.game.py = Y + 1;
  ok(s.field.actions(HOUSE.x0, Y + 1).find((a) => a.id === 'climb_thru')?.label === 'Climb in through the window', 'in the deep, a ground-floor window is climbed through');
  s.game.py = Y;
  const din = s.field.actions(HOUSE.x0, Y).find((a) => a.id === 'climb_in')?.label ?? '';
  ok(/window above, 3 m/.test(din), `in the deep, the rock wall is climbed to the window above (${din})`);
  await s.field.act('climb_in', HOUSE.x0, Y);
  ok(s.game.z === DZ + 1 && s.game.px === HOUSE.x0 + 1, `in at it, onto the floor above (z ${s.game.z})`);
  const dout = s.field.actions(HOUSE.x0, Y).find((a) => a.id === 'climb_out')?.label ?? '';
  ok(/out of the window and down the wall, 3 m/.test(dout), `and out of it (${dout})`);
  await s.field.act('climb_out', HOUSE.x0, Y);
  ok(s.game.z === DZ && s.game.px === HOUSE.x0 - 1, `down to the cavern's floor (z ${s.game.z})`);
  // Its windows and doors lie the way the rock wall runs (drawn by the walls they join).
  const tile = (n: string) => OBJ_T[objectId(n)!];
  ok(joinsWith(tile('window'), tile('rock_wall')) && joinsWith(tile('door'), tile('rock_wall')), 'a window or a door in a wall cut in the rock joins it');
}
{
  // Climbing tools: spikes and a grappling hook with a rope make a hard climb easier.
  const s = session();
  s.player!.need(Skills).d.levels.climbing = 20;
  const inv = s.player!.need(Inventory);
  for (const it of [...inv.d.items]) if (it.def === 'rope' || it.def === 'grappling_hook' || it.def === 'climbing_spikes') inv.drop(it.uid);
  const bare = s.practice.climbChance(7, true, 1, 'wall');
  for (const id of ['rope', 'grappling_hook', 'climbing_spikes']) inv.d.items.push(makeItem(id));
  const kitted = s.practice.climbChance(7, true, 1, 'wall'), tree = s.practice.climbChance(8, true, 1, 'tree');
  ok(kitted >= bare + 20 && tree > bare, `climbing tools help: the town wall ${bare} in 100 bare-handed, ${kitted} with spikes, hook and rope (a tree ${tree})`);
}

{
  // Wild mountain off the ways on the travel map: slow, tiring, and a fall likely for the unskilled.
  const s = session();
  s.player!.need(Skills).d.levels.climbing = 5;
  const n = s.player!.need(Needs);
  const f0 = n.d.fatigue;
  let extra = 0;
  for (let k = 0; k < 30; k++) extra += s.practice.travelStep({ cx: 0, cy: 0, min: 5, way: '', ford: false, biome: 0, sight: 5000, slope: 0.1, wild: 2 }, 1);
  ok(extra > 0 && n.d.fatigue > f0, `thirty steps over high mountain: ${Math.round(extra / 60)} min lost, tiring (${Math.round(f0)} to ${Math.round(n.d.fatigue)})`);
  const road = s.practice.travelStep({ cx: 0, cy: 0, min: 5, way: 'road', ford: false, biome: 0, sight: 5000, slope: 0.05 }, 1);
  ok(road === 0, 'the road over the pass costs nothing more');
}

console.log('\nstarting scenarios');
{
  const scen = async (id: string) => {
    const s = session();
    s.player!.need(History).d.scenario = id;
    const at = [s.game.px, s.game.py];
    const moved = await applyScenario(s);
    return { s, moved, at };
  };
  const arrive = await scen('arrive');
  ok(!arrive.moved, 'arriving in town: nothing changes');
  const rob = await scen('robbed');
  const inv = rob.s.player!.need(Inventory);
  ok(rob.moved && (rob.s.game.px !== rob.at[0] || rob.s.game.py !== rob.at[1]), 'robbed: set down away from town');
  ok(inv.d.copper === 0 && inv.d.items.every((i) => i.loc?.at === 'worn') && (rob.s.health()?.d.wounds.length ?? 0) >= 2, `robbed: nothing left but the clothes worn, and hurt (${rob.s.game.hud.log.slice(-2).map((l) => l.text).join(' / ')})`);
  const hunt = await scen('huntsman');
  ok(hunt.moved && ['hunting_bow', 'arrows', 'snares', 'knife'].every((d) => hunt.s.player!.need(Inventory).d.items.some((i) => i.def === d)), 'out hunting: a bow, arrows, snares and a knife, out in the country');
  const wreck = await scen('shipwrecked');
  ok(!wreck.moved && wreck.s.player!.need(Needs).d.heat <= -35, 'shipwrecked: in town, soaked and chilled');
  ok(SCENARIOS.every((x) => /^[A-Z]/.test(x.label) && !/\b(\w+n't)\b|\u2014/.test(x.about)), 'every scenario told in plain words');
}

console.log(failures ? `\n${failures} failed` : '\nall fieldcraft tests passed');
process.exit(failures ? 1 : 0);
