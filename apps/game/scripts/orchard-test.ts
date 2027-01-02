/**
 * The homestead's extras (docs/design/homestead.md, H8): apple trees; the plough behind a beast; geese and horses; a great house parted into
 * rooms; doorways cut through walls, and between houses built wall to wall; and what a hamlet makes in common. All of it saved.
 */
import { G, O, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Skills } from '../src/actors/components';
import { CROP } from '../src/actors/data/crops';
import { itemDef } from '../src/actors/items/defs';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { checkSave } from '../src/game/migrate';
import type { PlaySession } from '../src/game/session';
import { forecast, passDay, type Plot } from '../src/rules/farming';
import { STOCK, STOCK_BY_ITEM } from '../src/rules/husbandry';
import { BUILDINGS } from '../src/rules/homestead';
import { FX, FY, finish, flatSession, logText, ok } from './harness';

const [X, Y] = [FX + 20, FY], DAY = 86400;
const inv = (s: PlaySession) => s.player!.need(Inventory);
const give = (s: PlaySession, def: string, qty = 1) => void inv(s).d.items.push({ ...makeItem(def, { qty }), loc: { at: 'pack' } } as never);
const obj = (s: PlaySession, x: number, y: number) => OBJECT_TILES[s.game.map.objectAt(x, y, null)].name;
async function play(o: Parameters<typeof flatSession>[0] = {}): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], around: 4, ...o });
  s.player!.need(Skills).random = () => 0.3;
  s.field.work = (async (sec: number) => ((s.game.time += sec), { done: true, spent: sec, why: null })) as never;
  return s;
}
const fresh = async () => {
  const s = await play();
  inv(s).d.items = [];
  s.homesteads.stake(X, Y);
  let sky = s.skyNow;
  Object.defineProperty(s, 'skyNow', { set: (v) => (sky = v), get: () => ({ ...sky, frozen: false, snowCm: 0, iceCm: 0 }) });
  return s;
};

console.log('apple trees');
{
  const c = CROP.get('apple')!, clim = { warm: 18, cold: 1, lat: 50 }, f = forecast(c, clim, 120);
  ok('days' in f && f.days > 500 && f.days < 1700, `they bear in ${'days' in f ? (f.days / 365).toFixed(1) : '?'} years in a mild country`);
  ok('why' in forecast(CROP.get('grape')!, { warm: 13, cold: -2, lat: 58 }, 170) && 'days' in forecast(c, { warm: 13, cold: -2, lat: 58 }, 170), 'and where vines never would');
  const p: Plot = { x: 0, y: 0, soil: 0.8, weeds: 0, wet: 0.6, crop: 'apple', sown: 0, grow: 0.5, health: 1 };
  passDay(p, { mean: -12, low: -20, rainMm: 0, light: 8 }, c);
  ok(!p.dead, 'a hard winter does not kill them');
  ok(itemDef('seed_apple').name === 'apple sapling' && itemDef('apple').kind === 'food', 'a sapling to buy, and apples as they were');
  const s = await fresh(), [ax, ay] = [X + 6, Y];
  give(s, 'hoe');
  give(s, 'seed_apple', 3);
  await s.farms.act('farm:till', ax, ay);
  s.farms.actions(ax, ay);
  (s.farms as unknown as { season: () => unknown }).season = () => ({ clim, doy: 120 });
  await s.farms.act('farm:sow:apple', ax, ay);
  ok(s.farms.plots.filter((q) => q.crop === 'apple').length === 1 && /tread the earth down about the apple sapling/.test(logText(s)), 'one planted, by itself');
  const t = s.farms.plotAt(ax, ay)!;
  t.grow = 1;
  s.farms.tick(s.game.time);
  ok(obj(s, ax, ay) === 'apple_tree' && !s.game.map.passableAt(ax, ay, null) && s.farms.words(ax, ay) === 'apple trees, ripe', 'a tree on the ground');
  await s.farms.act('farm:reap', ax, ay);
  const n = [...inv(s).d.items, ...s.game.ground.at(s.game.px, s.game.py)].filter((i) => i.def === 'apple').reduce((k, i) => k + i.qty, 0);
  ok(n >= 12 && n <= 45 && t.crop === 'apple' && t.grow! < 1 && obj(s, ax, ay) === 'apple_tree', `${n} apples, and it stands for next year`);
  s.dispose();
}

console.log('the plough');
{
  const s = await fresh(), [ax, ay] = [X + 6, Y];
  ok(!s.farms.actions(ax, ay).some((a) => a.id === 'farm:plough'), 'nothing said of one not carried');
  give(s, 'plough');
  const why = () => s.farms.actions(ax, ay).find((a) => a.id === 'farm:plough')!.why;
  ok(/wants a beast/.test(why() ?? ''), 'it wants a beast');
  const calf = s.stock.add('cow', true, { led: true, born: s.stock['today']() - 10 });
  ok(/wants a beast/.test(why() ?? ''), 'full grown');
  s.stock.remove(calf);
  const h = s.stock.add('horse', true, { led: true });
  ok(why() === null, `a ${s.stock.name(h)} will do`);
  const t0 = s.game.time;
  await s.farms.act('farm:plough', ax, ay);
  const secs = s.game.time - t0;
  ok(s.farms.plots.length === 25 && s.game.map.groundAt(ax + 2, ay + 2, null) === G('field') && /behind the mare/.test(logText(s)), `five paces by five in ${Math.round(secs / 60)} minutes`);
  give(s, 'hoe');
  const t1 = s.game.time;
  await s.farms.act('farm:till', ax, ay + 6);
  ok((s.game.time - t1) / 9 > (secs / 25) * 3, 'and a hoe takes three times as long a pace, or more');
  for (const p of s.farms.plots) p.weeds = 0.5;
  await s.farms.act('farm:plough', ax, ay);
  ok(s.farms.plotAt(ax, ay)!.weeds === 0, 'weeds turned under in a bare field');
  s.dispose();
}

console.log('geese and horses');
{
  ok(STOCK_BY_ITEM.get('stock_goose_f')?.kind === 'goose' && itemDef('stock_goose_f').plural === 'geese' && itemDef('stock_horse_m').name === 'stallion' && itemDef('stock_cow_f').weight === 500 && itemDef('stock_duck_f').plural === 'ducks', 'sold with the rest');
  const s = await fresh();
  s.stock.add('goose', true, { home: s.homesteads.list[0].id, x: X + 3, y: Y });
  s.stock.tick(s.game.time);
  const a = s.fauna.at(s.stock.list[0].x, s.stock.list[0].y);
  ok(a?.s.id === 'goose' && !!STOCK.goose.watches, 'a goose about the yard');
  ok(s.homeWorld.assess(s.homesteads.list[0]) === 12, 'the taxman does not count geese');
  s.dispose();
}

/** A finished building put straight onto the ground. */
const raise = (s: PlaySession, kind: string, x0: number, y0: number, door: [number, number]) => {
  const p = { id: `t${x0}`, home: s.homesteads.list[0].id, kind, x0, y0, door, progress: 0, used: {} };
  s.homesteads.plans.push(p);
  (s.homesteads as unknown as { finish(q: typeof p): void }).finish(p);
  return p;
};

console.log('rooms, and doorways');
{
  const s = await fresh(), k = BUILDINGS.log_cabin_great;
  ok(k.w === 9 && k.h === 7 && k.name === 'great log cabin', 'a great house, nine paces by seven');
  raise(s, 'log_cabin_great', X + 2, Y - 3, [X + 6, Y + 3]);
  Object.assign(s.game, { px: X + 4, py: Y });
  give(s, 'axe');
  for (let i = 0; i < 3; i++) give(s, 'plank', 6);
  give(s, 'pole', 8);
  give(s, 'cord', 4);
  const p = s.homesteads.pieces;
  ok(/two lengths of wall/.test(p.whyNot('inner_door', X + 7, Y) ?? ''), 'a door wants a wall about it');
  const said: string[] = [];
  for (const y of [Y - 2, Y - 1, Y + 1, Y + 2]) said.push(await p.make('partition', X + 7, y));
  said.push(await p.make('inner_door', X + 7, Y));
  if (p.list.length < 5) console.log(said);
  ok(obj(s, X + 7, Y - 1) === 'wall_plank' && obj(s, X + 7, Y) === 'door' && p.list.length === 5, 'a wall across it, with a door');
  s.game.map.setObjectAt(X + 7, Y, null, O('door_open'));
  p.tick();
  ok(p.list.length === 5 && s.homesteads.houseAt(X + 9, Y) === s.homesteads.houseAt(X + 4, Y), 'open or shut it is the same door; and it is one house still');
  // Out at the back.
  Object.assign(s.game, { px: X + 3, py: Y });
  ok(!s.homesteads.actions(X + 2, Y - 3).some((a) => a.id === 'home:doorway'), 'not at a corner');
  ok(s.homesteads.actions(X + 2, Y).find((a) => a.id === 'home:doorway')?.why === null, 'a doorway may be cut in a wall');
  await s.homesteads.act('home:doorway', X + 2, Y);
  ok(obj(s, X + 2, Y) === 'door' && /hang a door in it\./.test(logText(s)), 'out at the back');
  // Two houses, wall to wall.
  raise(s, 'mud_hut', X + 11, Y - 2, [X + 13, Y + 2]);
  Object.assign(s.game, { px: X + 9, py: Y });
  const a = s.homesteads.actions(X + 10, Y).find((q) => q.id === 'home:doorway');
  ok(/built against it/.test(a?.label ?? '') && a?.why === null, 'and through to the house built against it');
  await s.homesteads.act('home:doorway', X + 10, Y);
  ok(obj(s, X + 10, Y) === 'door' && obj(s, X + 11, Y) === 'none' && /the two houses are one/.test(logText(s)), 'both walls cut');
  s.dispose();
}

console.log('the hamlet');
{
  const s = await fresh(), h = s.homesteads.list[0], g = s.game;
  s.homeWorld.state(h).land = { near: null, town: null, roadKm: null, culture: 0 } as never;
  ok(s.hamlet.view(h) === null && /households enough/.test(s.hamlet.whyNot(h, 'well')!), 'none till there are three households');
  const n = (i: number) => ({ site: { id: `stead:t${i}`, x: X + 60 + i * 40, y: Y, seed: i, kind: 'croft', walls: 'log' }, home: h.id, culture: 0, floorM: 0, came: g.time, built: 0 });
  s.neighbours.list.push(...[1, 2, 3].map(n) as never[]);
  inv(s).loseAll();
  ok(/wants/.test(s.hamlet.whyNot(h, 'well') ?? ''), 'it wants coin');
  inv(s).earn(1000);
  const m = inv(s).money();
  ok(s.hamlet.room(h.id) === 7 && /disagree about it/.test(s.hamlet.order(h, 'well', X + 5, Y)) && inv(s).money() === m - 90 && /days yet/.test(s.hamlet.whyNot(h, 'well')!), 'a well ordered');
  s.hamlet.order(h, 'mill', X - 5, Y);
  s.hamlet.order(h, 'bell', X, Y + 5);
  s.hamlet.tick(g.time);
  ok(!s.hamlet.has(h.id, 'well'), 'not there the same day');
  g.time += 10 * DAY;
  s.hamlet.tick(g.time);
  const w = s.homeWorld.state(h).hamlet!.works!;
  ok(obj(s, w.well!.x, w.well!.y) === 'well' && obj(s, w.mill!.x, w.mill!.y) === 'millstone' && obj(s, w.bell!.x, w.bell!.y) === 'ferry_bell' && s.hamlet.room(h.id) > 7, 'all three on the ground, and room for more households');
  ok(g.objectWords!(w.bell!.x, w.bell!.y) === 'the hamlet\'s watch bell', 'called what it is');
  Object.assign(g, { px: w.bell!.x + 1, py: w.bell!.y });
  ok(!s.ferries.actions(w.bell!.x, w.bell!.y).length, 'no ferry comes to it');
  Object.assign(g, { px: w.mill!.x + 1, py: w.mill!.y });
  ok(s.hamlet.benchesBeside().includes('mill'), 'corn may be ground at the mill');
  // The dues (game/home/village.ts), and the box of an older game.
  const st = s.homeWorld.state(h), day = Math.floor(g.time / DAY), V = s.village.of(h);
  st.hamlet!.box = 20;
  V.wall = { done: 1e15 };
  for (let d = 0; d <= 60; d++) {
    s.hamlet.passDay(h, st);
    s.village.passDay(h, st, day + d);
  }
  ok(V.box > 60 && V.box < 110 && !st.hamlet!.box, `two months' dues in the box, and what was in the old one: ${V.box} copper`);
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  const b = await play({ save: save as never, settle: null });
  ok(b.hamlet.has(b.homesteads.list[0].id, 'bell') && b.village.of(b.homesteads.list[0]).box === V.box, 'kept in a save');
  const m1 = inv(s).money(), had = Math.min(100, Math.floor(V.box));
  ok(/a button/.test(s.village.act(h, 'vl:take')) && inv(s).money() === m1 + had, 'and taken from');
  b.dispose();
  s.dispose();
}
finish('homestead extras');
