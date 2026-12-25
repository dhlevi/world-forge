/**
 * Houses and what is in them (docs/design/homestead.md, H3): mud dug, reeds and grass cut, bricks
 * moulded and dried; stone huts and mud-brick huts, in four sizes; furniture made in a house (the
 * doorway kept clear, materials from the floor and the pack), a bed slept in, a chest that holds, a
 * workbench of one's own; the hearth lit, warming the house, burning down; hands hired in a town,
 * following, helping, left to work alone, their time up; a roof fallen in; and saving.
 * npx tsx apps/game/scripts/homehouse-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Skills } from '../src/actors/components';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Needs } from '../src/actors/needs';
import { BRICK_H, dryRacks } from '../src/game/field/preserving';
import { storageAt } from '../src/game/ground';
import { BUILDINGS, needsOf, PIECES } from '../src/rules/homestead';
import { itemDef } from '../src/actors/items/defs';
import type { BuildPlan } from '../src/game/home/homestead';
import type { PlaySession } from '../src/game/session';
import type { Resident } from '../src/world/population';
import { FX, FY, finish, flatSession, logText, ok, person } from './harness';

const [X, Y] = [FX + 20, FY];
const inv = (s: PlaySession) => s.player!.need(Inventory);
const give = (s: PlaySession, id: string, qty = 1) => inv(s).d.items.push({ ...makeItem(id, { qty }), loc: { at: 'pack' } } as never);
const obj = (s: PlaySession, x: number, y: number) => OBJECT_TILES[s.game.map.objectAt(x, y, null)]?.name;
const ground = (s: PlaySession, x: number, y: number) => GROUND_TILES[s.game.map.ground(x, y)]?.name;
const all = (s: PlaySession, id: string) => [...inv(s).d.items, ...s.game.ground.at(s.game.px, s.game.py)].filter((i) => i.def === id).reduce((n, i) => n + i.qty, 0);
const fed = (s: PlaySession) => Object.assign(s.player!.need(Needs).d, { hydrated: 100, hydrationL: 2, stomachL: 0.2, nourish: 80, stomachKcal: 0, reserveKcal: 1500, fatigue: 0, debt: 0, heat: 0 });
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const lay = (s: PlaySession, x: number, y: number, id: string, n: number) => {
  for (let left = n, st = itemDef(id).stack ?? 1; left > 0; left -= st) s.game.ground.put(x, y, [makeItem(id, { qty: Math.min(st, left) })]);
};
async function play(o: Parameters<typeof flatSession>[0] = {}): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], ...o });
  inv(s).d.items = [];
  for (const k of ['carpentry', 'masonry', 'survival']) s.player!.need(Skills).d.levels[k] = 50;
  (s.player!.need(Skills) as unknown as { random: () => number }).random = () => 0.3;
  fed(s);
  return s;
}
/** Everything a plan wants, laid beside it. */
const stock = (s: PlaySession, p: BuildPlan) => {
  for (const [key, n] of Object.entries(needsOf(BUILDINGS[p.kind]))) lay(s, p.x0 - 1, p.y0 - 1, key.split('|')[0], n);
};
async function built(s: PlaySession, kind: string): Promise<BuildPlan> {
  s.homesteads.stake(X, Y);
  await s.homesteads.plan(kind, X - 8, Y);
  const p = s.homesteads.plans[0];
  stock(s, p);
  for (let i = 0; i < 80 && !p.done; i++) {
    fed(s);
    await s.homesteads.work(p);
  }
  return p;
}
const into = (s: PlaySession, p: BuildPlan) => {
  [s.game.px, s.game.py] = [p.x0 + 2, p.y0 + 2];
  s.game.refresh();
};

console.log('mud, reeds and bricks');
{
  const s = await play({ objects: [[X + 1, Y, 'reeds'], [X - 1, Y, 'tall_grass']], ground: (x, y) => (x === X && y === Y + 1 ? 'mud' : 'grass') });
  await s.field.act('mud:dig', X, Y + 1);
  ok(all(s, 'mud') === 5, 'mud dug with the hands: five lumps');
  give(s, 'wooden_spade');
  await s.field.act('mud:dig', X, Y + 1);
  ok(all(s, 'mud') === 15, 'and ten with a spade');
  await s.field.act('mud:cut', X + 1, Y);
  await s.field.act('mud:cut', X - 1, Y);
  ok(all(s, 'reeds') === 3 && all(s, 'straw') === 2 && obj(s, X + 1, Y) === 'none', 'reeds and long grass cut, and gone from there');
  await s.crafting.make('mould_bricks');
  ok(all(s, 'wet_brick') >= 6, `bricks moulded of mud and reeds (${all(s, 'wet_brick')})`);
  // (Those that fell at the feet are taken up.)
  for (const it of [...s.game.ground.at(s.game.px, s.game.py)]) if (it.def === 'wet_brick') inv(s).d.items.push({ ...s.game.ground.take(s.game.px, s.game.py, it.uid)[0], loc: { at: 'pack' } } as never);
  await s.field.act('mud:dry', s.game.px, s.game.py);
  const n = all(s, 'wet_brick');
  dryRacks(s.game.ground.everything(), BRICK_H + 5, true);
  ok(all(s, 'wet_brick') === n, 'rain does not dry them');
  dryRacks(s.game.ground.everything(), BRICK_H + 1, false);
  ok(all(s, 'mud_brick') === n && n >= 6, 'two dry days do');
}

console.log('the buildings');
{
  ok(Object.keys(BUILDINGS).length === 16 && BUILDINGS.log_cabin.w === 5 && needsOf(BUILDINGS.log_cabin).log === 12, 'log, stone, mud brick and byre, in four sizes; the log cabin as it was');
  ok(needsOf(BUILDINGS.stone_hut_small).stone_block < 20 && needsOf(BUILDINGS.stone_hut_large).stone_block > 20, 'a smaller takes less, a larger more');
  const s = await play();
  const none = await built(s, 'stone_hut');
  ok(none.progress === 0 && /hammer/.test(s.homesteads.whyNoWork(none) ?? ''), 'a stone hut wants a hammer');
  give(s, 'hammer');
  for (let i = 0; i < 80 && !none.done; i++) {
    fed(s);
    await s.homesteads.work(none);
  }
  ok(!!none.done && obj(s, none.x0, none.y0) === 'wall_stone' && s.game.map.roofs.get(`hs:${none.id}`)?.material === 'thatch', 'and is built of stone, under thatch');
  const s2 = await play();
  const p = await built(s2, 'mud_hut_large');
  ok(!!p.done && obj(s2, p.x0 + 6, p.y0) === 'wall_adobe' && s2.game.map.roofs.get(`hs:${p.id}`)!.w === 7, 'a large mud-brick hut, with bare hands');
  ok(s2.homesteads.offers(X + 10, Y).filter((o) => o.id.startsWith('home:plan:')).length === 16 && s2.homesteads.offers(X + 10, Y).every((o) => !o.why || o.id.startsWith('works:')), 'every kind and size offered in the window');
  const s3 = await play();
  const q = await built(s3, 'mud_hut_small');
  ok(!!q.done && ground(s3, q.x0 + 1, q.y0 + 1) === 'floor_earth' && ground(s3, q.x0, q.y0 + 3) !== 'floor_earth', 'a small one, two paces by two within');
  // Fallen in, in a fire: the roof does not come back.
  s3.game.map.removeRoof(`hs:${q.id}`);
  s3.homesteads.tick(s3.game.time);
  ok(!s3.game.map.roofs.has(`hs:${q.id}`), 'a roof fallen in stays down');
}

console.log('furniture, and the hearth');
{
  const s = await play();
  const p = await built(s, 'mud_hut'), H = s.homesteads.pieces, g = s.game;
  into(s, p);
  const [a, b] = [p.x0 + 1, p.y0 + 1];
  ok(/house you have built/.test(H.whyNot('bed', X + 10, Y) ?? ''), 'only on the floor of one\'s own house');
  ok(/You need a saw/.test(H.whyNot('bed', a, b) ?? ''), 'a bed wants a tool');
  give(s, 'saw');
  ok(/short of/.test(H.whyNot('bed', a, b) ?? ''), 'and its materials');
  lay(s, p.x0 + 3, p.y0 + 3, 'plank', 6);
  give(s, 'plank', 6);
  give(s, 'straw', 3);
  fed(s);
  await s.field.act('home:make:bed', a, b);
  ok(obj(s, a, b) === 'bed', `a bed made, of what is carried and what lies in the house (${logText(s).slice(-80)})`);
  const inner: [number, number] = p.door[0] === p.x0 + 4 ? [p.x0 + 3, p.door[1]] : [p.door[0], p.y0 + 3];
  for (const it of [...g.ground.at(...inner)]) g.ground.take(...inner, it.uid);
  ok(/doorway/.test(H.whyNot('chest', ...inner) ?? ''), 'the doorway kept clear');
  give(s, 'plank', 6);
  give(s, 'plank', 6);
  give(s, 'wood_block', 6);
  fed(s);
  await s.field.act('home:make:chest', p.x0 + 2, b);
  ok(storageAt(g.map, p.x0 + 2, b)?.litres === 120, 'a chest, that holds');
  fed(s);
  await s.field.act('home:make:workbench', a, p.y0 + 2);
  ok(H.benchesBeside().join() === 'carpenter' && s.crafting.stock().benches.length === 0 && s.crafting.stock().own!.includes('carpenter'), 'a workbench of one\'s own, beside: a bench, with no tools of its own');
  give(s, 'log');
  ok(s.crafting.options().find((o) => o.key === 'log_blocks')?.plan.bench === 'carpenter', 'and carpentry is helped at it');
  // The hearth.
  give(s, 'stone', 20);
  give(s, 'stone', 4);
  const cold = H.airC(-10)!;
  fed(s);
  await s.field.act('home:make:hearth', a, p.y0 + 3);
  ok(obj(s, a, p.y0 + 3) === 'fire_out' && cold > -10 && cold < 5, `a hearth, cold; the house at ${cold.toFixed(0)}° when it is -10° out`);
  give(s, 'firewood', 2);
  ok(/light a fire/.test(H.actions(a, p.y0 + 3).find((o) => o.id === 'home:feed')?.why ?? ''), 'a flint is needed');
  give(s, 'flint');
  await s.field.act('home:feed', a, p.y0 + 3);
  ok(obj(s, a, p.y0 + 3) === 'hearth' && H.airC(-10)! > 14, `lit, the house warms (${H.airC(-10)!.toFixed(0)}°)`);
  ok(H.airC(-10) !== null && (() => { g.px = X + 10; const o = H.airC(-10); into(s, p); return o === null; })(), 'only within');
  const saved = JSON.parse(JSON.stringify(s.homesteads.export()));
  s.homesteads.import(saved);
  ok(H.list.length === 4 && !!H.list.find((x) => x.kind === 'hearth')?.fire, 'saved and loaded, the fire burning');
  g.time += 7 * 3600;
  s.homesteads.tick(g.time);
  ok(obj(s, a, p.y0 + 3) === 'fire_out', 'two armfuls burn down in six hours');
  await s.field.act('home:break', a, b);
  ok(obj(s, a, b) === 'none' && g.ground.at(a, b).some((i) => i.def === 'plank' && i.qty === 2), 'a piece broken up, half of it saved');
  ok(Object.values(PIECES).every((k) => OBJECT_TILES.some((t) => t.name === k.object)), 'every piece has its look');
}

console.log('hired hands');
{
  const s = await play({ people: [person('Hal', 'day labourer', [X + 1, Y]), person('Mab', 'stonemason', [X + 2, Y + 2]), person('Tom', 'baker', [X + 1, Y + 2])] });
  const g = s.game, st = s.justice as unknown as { settlement: () => unknown };
  const real = st.settlement.bind(s.justice);
  st.settlement = () => ({ id: 'c1', name: 'Onson' });
  ok(!s.hands.options(byId(s, 'Hal')).length, 'no one to hire with no homestead to build on');
  s.homesteads.stake(X, Y);
  ok(!s.hands.options(byId(s, 'Tom')).length && s.hands.options(byId(s, 'Hal')).length === 3, 'a labourer will come; a baker will not');
  inv(s).earn(10000);
  const m0 = inv(s).money();
  s.hands.choose(byId(s, 'Hal'), 'hand:hire:7');
  s.hands.choose(byId(s, 'Mab'), 'hand:hire:7');
  ok(s.hands.list.length === 2 && inv(s).money() < m0 && byId(s, 'Hal').kept === 'follow', `paid, and they come along (${m0 - inv(s).money()} copper)`);
  ok(s.people.hiredAway('Hal') && s.hands.people().length === 2, 'gone from the town, and kept with the wanderer');
  st.settlement = real;
  ok(s.hands.share('Mab', 'masonry')! > s.hands.share('Hal', 'masonry')!, 'a mason helps the more with stone');
  await s.homesteads.plan('mud_hut', X - 8, Y);
  const p = s.homesteads.plans[0];
  const near = (id: string, x: number, y: number) => s.people.place(byId(s, id), { x, y, z: null });
  near('Hal', X - 4, Y);
  near('Mab', X - 4, Y + 1);
  ok(s.homesteads.helpers(p) === 2, 'they help at the wanderer\'s side');
  stock(s, p);
  s.hands.choose(byId(s, 'Hal'), 'hand:stay');
  s.hands.choose(byId(s, 'Mab'), 'hand:stay');
  ok(byId(s, 'Hal').kept === 'wait' && s.hands.list.every((h) => h.mode === 'stay'), 'told to stay');
  // Left to it: eight hours a day, of 45.
  // The straw and half the bricks left lying across the homestead: they haul them over first.
  const away: [number, number] = [X + 10, Y + 6], k = BUILDINGS[p.kind];
  for (let y = p.y0 - 1; y <= p.y0 + k.h; y++) for (let x = p.x0 - 1; x <= p.x0 + k.w; x++) for (const it of [...g.ground.at(x, y)]) g.ground.put(away[0], away[1], g.ground.take(x, y, it.uid));
  g.ground.put(away[0], away[1], [{ ...makeItem('mud_brick', { qty: 5 }), owner: 'h9' }, makeItem('bark')]);
  g.time += 86400;
  s.hands.tick(g.time);
  const day = p.progress;
  const left = g.ground.at(away[0], away[1]).map((i) => i.def);
  ok(day > 0 && left.includes('bark') && left.filter((d) => d === 'mud_brick').length >= 1, `what lies about the homestead they fetch to the site, and leave what is not wanted, or not the wanderer's (${left.length} left)`);
  ok(day > 0.25 && day < 0.45, `a day's work of two hands, by themselves (${Math.round(day * 100)} in 100)`);
  const saved = JSON.parse(JSON.stringify(s.hands.export()));
  s.hands.import(saved);
  ok(s.hands.list.length === 2 && s.hands.list[0].mode === 'stay', 'saved and loaded');
  for (let i = 0; i < 4; i++) {
    g.time += 86400;
    s.hands.tick(g.time);
  }
  ok(!!p.done && /hired hands have hung the door/.test(logText(s)), 'and in some days it is built, and told');
  g.time += 4 * 86400;
  s.hands.tick(g.time);
  ok(!s.hands.list.length && /time is up/.test(logText(s)), 'their time up, they go home');
}
finish('houses');
