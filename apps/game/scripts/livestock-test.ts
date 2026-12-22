/**
 * Livestock, fences and bees (docs/design/homestead.md, H5): fences run from post to post and gates hung;
 * the pens they make; beasts bought, led, let go and kept in; fed by grass, hay and mangers, and what
 * comes of want; milk, eggs, wool, young and chicks; foxes and straying; crops eaten; dung; hay mown;
 * slaughter and sale; hives; and all of it saved.
 * npx tsx apps/game/scripts/livestock-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { O, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { Skills } from '../src/actors/components';
import { Inventory } from '../src/actors/items/inventory';
import { itemDef } from '../src/actors/items/defs';
import { makeItem } from '../src/actors/items/item';
import { Needs } from '../src/actors/needs';
import { checkSave } from '../src/game/migrate';
import { storageAt } from '../src/game/ground';
import type { PlaySession } from '../src/game/session';
import { RECIPE } from '../src/rules/crafting';
import { beeDay, condition, eats, grassGrowth, STOCK, STOCK_BY_ITEM, STOCK_KINDS } from '../src/rules/husbandry';
import { BUILDINGS, HOME_R } from '../src/rules/homestead';
import { FX, FY, finish, flatSession, logText, ok, townAt } from './harness';

const [X, Y] = [FX + 20, FY];
const DAY = 86400;
const inv = (s: PlaySession) => s.player!.need(Inventory);
const give = (s: PlaySession, def: string, qty = 1) => void inv(s).d.items.push({ ...makeItem(def, { qty }), loc: { at: 'pack' } } as never);
const has = (s: PlaySession, def: string) => [...inv(s).d.items, ...s.game.ground.at(s.game.px, s.game.py)].filter((i) => i.def === def).reduce((n, i) => n + i.qty, 0);
const fed = (s: PlaySession) => Object.assign(s.player!.need(Needs).d, { food: 100, water: 100, rest: 100, bladder: 0, bowel: 0 });
const obj = (s: PlaySession, x: number, y: number) => OBJECT_TILES[s.game.map.objectAt(x, y, null)].name;
const act = (s: PlaySession, id: string, x: number, y: number) => (fed(s), s.stockcraft.act(id, x, y));
const menu = (s: PlaySession, id: string, x: number, y: number) => s.stockcraft.actions(x, y).find((a) => a.id === id);
const later = (s: PlaySession, days: number) => {
  for (let i = 0; i < days; i++) {
    s.game.time += DAY;
    s.farms.tick(s.game.time);
    s.stock.tick(s.game.time);
  }
};
async function play(o: Parameters<typeof flatSession>[0] = {}, home = true): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], ...o });
  inv(s).d.items = [];
  s.player!.need(Skills).random = () => 0.3;
  s.field.work = async (seconds) => {
    s.game.time += seconds;
    return { done: true, spent: seconds, why: null };
  };
  if (home) s.homesteads.stake(X, Y);
  return s;
}
/** A pen of fence, with a gate, about some tiles. */
const pen = (s: PlaySession, x0: number, y0: number, x1: number, y1: number) => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x === x0 || y === y0 || x === x1 || y === y1) s.game.map.setObject(x, y, O(x === x0 && y === y0 + 1 ? 'gate' : 'fence'));
  s.stock.dirty = true;
  s.stock.tick(s.game.time);
};
const H = (s: PlaySession) => s.homesteads.list[0];

console.log('the rules');
{
  ok(STOCK_KINDS.every((k) => SPECIES_BY_ID.has(k.species)) && [...STOCK_BY_ITEM.keys()].every((i) => itemDef(i).value > 0), 'every kind has its beast on the map, and is sold');
  ok(condition(0.5, 1, true, false) > 0.5 && condition(0.5, 0, true, false) < 0.5 && condition(0.5, 1, false, false) < 0.4, 'fed, they thrive; hungry or thirsty, they fail');
  ok(grassGrowth(15) > 1 && grassGrowth(2) === 0 && eats(STOCK.cow, 'hay') && !eats(STOCK.hen, 'hay') && eats(STOCK.pig, 'turnip') && eats(STOCK.hen, 'grain_wheat'), 'grass in summer and none in winter; and each its own feed');
  const b = { strong: 0.6, honey: 0.3 };
  for (let i = 0; i < 90; i++) beeDay(b, 18, 1, 1);
  const summer = b.honey;
  for (let i = 0; i < 180; i++) beeDay(b, 3, 2, 0.8);
  ok(summer > 0.9 && b.honey > 0.4 && b.honey < summer, `bees fill a skep in a summer (${summer.toFixed(2)}), and live on it through the winter (${b.honey.toFixed(2)})`);
  ok(BUILDINGS.byre.w === 5 && RECIPE.has('coil_skep') && RECIPE.has('dip_candles'), 'a byre, skeps and candles');
}

console.log('fences');
{
  const s = await play({ objects: [[X + 6, Y - 4, 'tree_broadleaf']] }), g = s.game;
  await act(s, 'fence:start', X + 3, Y - 4);
  ok(/6 poles/.test(menu(s, 'fence:run', X + 10, Y + 1)?.why ?? ''), `poles are wanted: "${menu(s, 'fence:run', X + 10, Y + 1)?.why}"`);
  g.ground.put(X, Y, [makeItem('pole', { qty: 4 }), makeItem('pole', { qty: 4 })]);
  await act(s, 'fence:run', X + 10, Y + 1);
  ok([3, 5, 7, 10].every((d) => obj(s, X + d, Y - 4) === 'fence') && obj(s, X + 10, Y + 1) === 'fence' && obj(s, X + 6, Y - 4) === 'tree_broadleaf', 'a fence run round a corner, a tree made part of it');
  ok(g.ground.at(X, Y).filter((i) => i.def === 'pole').reduce((n, i) => n + i.qty, 0) === 2 && s.stockcraft.post?.join() === `${X + 10},${Y + 1}`, 'six poles gone, and the last post marked');
  give(s, 'axe');
  g.ground.put(X, Y, [makeItem('log')]);
  g.ground.put(X, Y, [makeItem('log')]);
  await act(s, 'fence:run', X + 3, Y + 1);
  await act(s, 'fence:run', X + 3, Y - 3);
  s.stock.tick(g.time);
  const p = s.stock.penAt(H(s), X + 5, Y - 1)!, q = s.stock.penAt(H(s), X, Y)!;
  ok(p !== q && !s.stock.pens[H(s).id][p].open && s.stock.pens[H(s).id][q].open && s.stock.pens[H(s).id][p].tiles === 24, `logs split for the rest; closed, it is a pen of ${s.stock.pens[H(s).id][p].tiles} paces`);
  await act(s, 'fence:gate', X + 3, Y - 1);
  ok(obj(s, X + 3, Y - 1) === 'gate' && s.stock.penAt(H(s), X + 5, Y - 1) !== s.stock.penAt(H(s), X, Y), 'a gate hung, and shut it keeps them');
  g.map.setObject(X + 3, Y - 1, O('gate_open'));
  s.stock.dirty = true;
  s.stock.tick(g.time);
  ok(s.stock.penAt(H(s), X + 5, Y - 1) === s.stock.penAt(H(s), X, Y), 'open, it does not');
}

console.log('led home');
{
  const s = await play({ sites: [townAt(X, Y)] }, false), g = s.game;
  const cow = s.stock.buy('cow', true), ram = s.stock.buy('sheep', false);
  s.stock.tick(g.time);
  ok(!!s.stock.animal(cow) && !!s.stock.animal(ram), 'bought, they stand beside the wanderer');
  for (let i = 0; i < 12; i++) {
    g.move(1, 0);
    s.stock.tick(g.time);
  }
  ok(Math.max(Math.abs(cow.x - g.px), Math.abs(cow.y - g.py)) <= 3 && Math.max(Math.abs(ram.x - g.px), Math.abs(ram.y - g.py)) <= 4, 'and follow');
  const px = g.px;
  g.move(-1, 0);
  ok(g.px === px - 1, 'and are walked past, not into');
  s.stock.tick(g.time);
  ok(!!menu(s, 'stock:loose', cow.x, cow.y)?.why, 'let go only on one\'s own ground');
  s.toTravel({ quiet: true });
  g.px = X + 60;
  s.toLocal();
  s.stock.tick(g.time);
  ok(Math.max(Math.abs(cow.x - g.px), Math.abs(cow.y - g.py)) <= 4, 'and come by the road');
}

console.log('kept');
{
  const s = await play(), g = s.game;
  pen(s, X + 2, Y - 8, X + 14, Y + 4);
  const goat = s.stock.add('goat', true, { home: H(s).id, x: X + 6, y: Y - 2, lact: 9999, milk: 1.5 }), billy = s.stock.add('goat', false, { home: H(s).id, x: X + 7, y: Y - 2 });
  s.stock.tick(g.time);
  for (let i = 0; i < 40; i++) s.advance(120);
  fed(s);
  ok(goat.x > X + 2 && goat.x < X + 14 && goat.y > Y - 8 && goat.y < Y + 4 && !s.stock.pens[H(s).id][goat.pen!].open, 'they stay within their fence');
  ok(!!s.fauna.at(goat.x, goat.y)?.own && /Your nanny goat/.test(s.stockcraft.look(goat)[0]), s.stockcraft.look(goat).join(' '));
  ok(/bucket/.test(menu(s, 'stock:milk', goat.x, goat.y)?.why ?? ''), 'a vessel is wanted for the milk');
  give(s, 'bucket');
  await act(s, 'stock:milk', goat.x, goat.y);
  ok(has(s, 'milk') >= 1 && /leave her till tomorrow/.test(menu(s, 'stock:milk', goat.x, goat.y)?.why ?? ''), 'milked, once a day');
  // No water: they fail; a trough saves them.
  goat.cond = billy.cond = 0.9;
  s.farms.dayAt = () => ({ mean: 16, low: 10, rainMm: 0, light: 14 });
  later(s, 3);
  const dry = goat.cond;
  s.homeWorks.list.push({ id: 'w1', home: H(s).id, kind: 'trough', x: X + 4, y: Y - 6, water: 8 });
  g.map.setObject(X + 4, Y - 6, O('bath'));
  s.stock.dirty = true;
  later(s, 6);
  ok(dry < 0.7 && goat.cond > dry && s.homeWorks.list[0].water! < 8, `without water they fail (${dry.toFixed(2)}), and with a trough mend (${goat.cond.toFixed(2)})`);
  // Winter: no grass; hay, or hunger.
  s.farms.dayAt = () => ({ mean: -1, low: -4, rainMm: 5, light: 9 });
  goat.cond = billy.cond = 0.9;
  later(s, 5);
  const lean = goat.cond;
  g.ground.put(X - 3, Y + 3, [makeItem('hay', { qty: 20 })]);
  later(s, 5);
  const left = g.ground.at(X - 3, Y + 3).reduce((n, i) => n + i.qty, 0);
  ok(lean < 0.7 && goat.cond > lean && left >= 17 && left < 20, `in winter they want hay: two goats in five days eat ${20 - left} bundles`);
  // Breeding.
  goat.due = Math.floor(g.time / DAY) + 1;
  s.farms.dayAt = () => ({ mean: 14, low: 8, rainMm: 5, light: 14 });
  later(s, 2);
  const kids = s.stock.list.filter((b) => b.kind === 'goat' && !s.stock.grown(b));
  ok(kids.length >= 1 && /has (a kid|2 kids)/.test(logText(s)) && goat.lact! > 200, `and in their time have young (${kids.length})`);
  ok((s.stock.dung[H(s).id] ?? 0) > 1, 'dung gathers in the pen');
  // Led off again, and slaughter.
  await act(s, 'stock:lead', billy.x, billy.y);
  ok(!!billy.led && !billy.home, 'put on the halter again');
  give(s, 'knife');
  const at = [goat.x, goat.y] as const;
  await act(s, 'stock:kill', at[0], at[1]);
  const near = [-3, -2, -1, 0, 1, 2, 3].flatMap((dy) => [-3, -2, -1, 0, 1, 2, 3].flatMap((dx) => g.ground.at(at[0] + dx, at[1] + dy)));
  ok(!s.stock.list.includes(goat) && near.some((i) => i.def === 'carcass'), 'and slaughtered, it leaves its carcass');
}

console.log('poultry');
{
  const s = await play(), g = s.game;
  pen(s, X + 2, Y - 5, X + 9, Y + 2);
  give(s, 'stock_hen_f', 1);
  give(s, 'stock_hen_f', 1);
  give(s, 'stock_hen_m', 1);
  g.px = X + 5;
  g.py = Y - 1;
  await act(s, 'stock:down', X + 5, Y - 2);
  ok(s.stock.list.length === 3 && !has(s, 'stock_hen_f'), 'untied and let go');
  for (const [d, q] of [['plank', 4], ['straw', 2], ['axe', 1]] as [string, number][]) give(s, d, q);
  fed(s);
  await s.homeWorks.act('works:make:henhouse', X + 6, Y);
  const coop = s.homeWorks.list[0];
  ok(coop?.kind === 'henhouse' && obj(s, X + 6, Y) === 'crate' && s.homeWorks.words(X + 6, Y) === 'a henhouse', 'a henhouse built');
  s.farms.dayAt = () => ({ mean: 16, low: 10, rainMm: 5, light: 15 });
  later(s, 8);
  const eggs = coop.eggs?.hen ?? 0;
  ok(eggs >= 6 && eggs <= 16 && s.stock.list.length === 3, `two hens in eight days: ${eggs} eggs, and no fox`);
  await s.homeWorks.act('works:sit:hen', X + 6, Y);
  ok(!!coop.brood && coop.brood.fert, 'a clutch left to be sat on');
  later(s, 22);
  const chicks = s.stock.list.filter((b) => !s.stock.grown(b)).length;
  ok(chicks >= 2 && /The eggs have hatched/.test(logText(s)), `hatched: ${chicks} chicks`);
  await s.homeWorks.act('works:eggs', X + 6, Y);
  ok(has(s, 'egg') > 10, 'eggs gathered');
  const hen = s.stock.list.find((b) => s.stock.grown(b) && b.female)!;
  s.player!.need(Skills).random = () => 0.01;
  await act(s, 'stock:catch', hen.x, hen.y);
  ok(has(s, 'stock_hen_f') === 1, 'and a hen caught, to be carried');
  // With no henhouse, the fox.
  const f = await play();
  for (let i = 0; i < 20; i++) f.stock.add('hen', true, { home: H(f).id, x: X + 3 + (i % 5), y: Y + 3 + Math.floor(i / 5) });
  f.farms.dayAt = () => ({ mean: 16, low: 10, rainMm: 5, light: 15 });
  later(f, 60);
  ok(f.stock.list.length < 20 && /A fox has had/.test(logText(f)), `without one, the fox (${20 - f.stock.list.length} of 20 in two months)`);
}

console.log('the crops, and dung');
{
  const s = await play(), g = s.game;
  give(s, 'hoe');
  fed(s);
  await s.farms.act('farm:till', X + 6, Y);
  for (const p of s.farms.plots) Object.assign(p, { crop: 'cabbage', sown: 0, grow: 0.6, health: 1, wet: 0.7 });
  s.stock.add('cow', true, { home: H(s).id, x: X + 3, y: Y });
  s.stock.dirty = true;
  s.stock.tick(g.time);
  s.farms.dayAt = () => ({ mean: 16, low: 10, rainMm: 5, light: 14 });
  later(s, 6);
  ok(s.farms.plots.some((p) => (p.health ?? 1) < 0.8 || p.dead === 'eaten') && /want a fence between them/.test(logText(s)), 'a cow loose among the cabbages eats them');
  const w = await play();
  give(w, 'hoe');
  fed(w);
  await w.farms.act('farm:till', X + 6, Y);
  for (const p of w.farms.plots) Object.assign(p, { crop: 'cabbage', sown: 0, grow: 0.6, health: 1, wet: 0.7 });
  w.farms.dayAt = () => ({ mean: 8, low: 4, rainMm: 5, light: 12 });
  pen(w, X + 3, Y - 3, X + 9, Y + 3);
  later(w, 60);
  ok(!/Something has been at/.test(logText(w)), 'fenced, the field is let be by the wild');
  w.game.map.setObject(X + 3, Y, 0);
  w.stock.dirty = true;
  later(w, 150);
  ok(/Something has been at the cabbages/.test(logText(w)), 'and not when the fence is down');
  w.stock.dung[H(w).id] = 20;
  const soil = w.farms.plots[4].soil;
  fed(w);
  await w.farms.act('farm:dung', X + 6, Y);
  ok(w.farms.plots[4].soil > soil + 0.1 && w.stock.dung[H(w).id] < 20, 'dung dug in betters the ground');
}

console.log('hay, and the manger');
{
  const s = await play(), g = s.game;
  ok(!menu(s, 'hay:mow', X + 3, Y), 'no hay without a scythe or a sickle');
  give(s, 'scythe');
  s.skyNow = { ...s.skyNow, w: { ...s.skyNow.w, rainMm: 0 }, snowCm: 0 };
  await act(s, 'hay:mow', X + 3, Y);
  const n = g.ground.at(g.px, g.py).filter((i) => i.def === 'hay').reduce((a, i) => a + i.qty, 0);
  ok(n >= 5 && n <= 8 && !menu(s, 'hay:mow', X + 3, Y), `nine paces of grass: ${n} bundles, and not again for some weeks`);
  g.map.setObject(X + 8, Y, O('bin'));
  s.homeWorks.list.push({ id: 'm', home: H(s).id, kind: 'manger', x: X + 8, y: Y });
  ok(storageAt(g.map, X + 8, Y)?.litres === 100, 'a manger holds feed as a chest does');
  g.ground.put(X + 8, Y, [makeItem('turnip', { qty: 20 })]);
  const sow = s.stock.add('pig', true, { home: H(s).id, x: X + 6, y: Y, cond: 0.6 });
  s.stock.dirty = true;
  s.stock.tick(g.time);
  s.farms.dayAt = () => ({ mean: 1, low: -3, rainMm: 5, light: 9 });
  later(s, 8);
  ok(sow.cond > 0.7 && g.ground.at(X + 8, Y).reduce((a, i) => a + i.qty, 0) < 18, 'a sow winters on turnips');
}

console.log('bees');
{
  const s = await play();
  give(s, 'bee_skep');
  fed(s);
  await s.homeWorks.act('works:make:hive', X + 3, Y);
  const h = s.homeWorks.list[0];
  ok(!!h?.bees && !has(s, 'bee_skep') && s.homeWorks.words(X + 3, Y) === 'a hive of bees', 'a hive set out, with its bees');
  ok(!!s.homeWorks.actions(X + 3, Y).find((a) => a.id === 'works:honey')!.why, 'its honey let be in the spring');
  s.farms.dayAt = () => ({ mean: 19, low: 12, rainMm: 1, light: 15 });
  later(s, 80);
  ok(h.bees!.honey > 0.6 && s.homeWorks.flown(H(s).id), s.homeWorks.look(h));
  give(s, 'torch');
  await s.homeWorks.act('works:honey', X + 3, Y);
  ok(has(s, 'honey') >= 2 && !!h.bees && h.bees.honey > 0.3, `${has(s, 'honey')} pots of honey, ${has(s, 'beeswax')} of wax, and the bees left their winter's store`);
  give(s, 'skep');
  await s.homeWorks.act('works:make:hive', X + 5, Y);
  ok(s.homeWorks.words(X + 5, Y) === 'an empty skep', 'and an empty skep set beside it, for a swarm');
}

console.log('sold, and saved');
{
  const s = await play({ sites: [townAt(X, Y)] }, false);
  const ewe = s.stock.buy('sheep', true), coin = inv(s).money();
  s.stock.tick(s.game.time);
  s.markets.setMarkets([{ id: 'c1', name: 'Onson', tier: 'town', pop: 3000, lon: 0, lat: 0, realm: 1, cond: 50, f: Array.from({ length: 60 }, () => 1), food: 1, nb: [] }]);
  const m = menu(s, 'stock:sell', ewe.x, ewe.y);
  if (m) await act(s, 'stock:sell', ewe.x, ewe.y);
  ok(!!m && !s.stock.list.length && inv(s).money() > coin && inv(s).money() - coin < 40, `"${m?.label}"`);
  const t = await play();
  pen(t, X + 2, Y - 5, X + 9, Y + 2);
  t.stock.add('cow', true, { home: H(t).id, x: X + 5, y: Y - 1, due: 400 });
  t.stock.tick(t.game.time);
  t.homeWorks.list.push({ id: 'q', home: H(t).id, kind: 'hive', x: X - 3, y: Y, bees: { strong: 0.5, honey: 0.5 } });
  t.game.map.setObject(X - 3, Y, O('urn'));
  const snap = JSON.parse(JSON.stringify(t.snapshot())) as Record<string, unknown>;
  ok(!checkSave(snap).length, 'the game saved with them can be read');
  const saved = JSON.parse(JSON.stringify(t.stock.export())) as ReturnType<typeof t.stock.export>;
  t.stock.import(saved);
  t.stock.tick(t.game.time);
  ok(t.stock.list[0]?.due === 400 && t.homeWorks.list[0]?.bees?.honey === 0.5 && t.stock.pens[H(t).id].length >= 2 && HOME_R === 24, 'and is as it was');
}
finish('livestock');
