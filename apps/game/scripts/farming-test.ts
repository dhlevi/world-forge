/**
 * Fields and gardens (docs/design/homestead.md, H4): the crops and their items; the seasons by the
 * country's climate; ground broken, sown, weeded, watered and reaped; frost, drought and winter
 * grain; the ground tired and rested; herbs of alchemy in beds; sheaves threshed, ground and baked;
 * hired hands in the fields; and which markets have the crops of the New World and the Old.
 * npx tsx apps/game/scripts/farming-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Skills } from '../src/actors/components';
import { CROP, CROP_WORLD, CROPS } from '../src/actors/data/crops';
import { GOODS, itemGood } from '../src/actors/data/goods';
import { Inventory } from '../src/actors/items/inventory';
import { ITEM, itemDef } from '../src/actors/items/defs';
import { makeItem } from '../src/actors/items/item';
import { keepsDays } from '../src/actors/items/spoil';
import { checkSave } from '../src/game/migrate';
import { Needs } from '../src/actors/needs';
import { Markets, type MarketsCtx } from '../src/game/economy/markets';
import type { PlaySession } from '../src/game/session';
import { INGREDIENTS } from '../src/rules/alchemy';
import { RECIPE } from '../src/rules/crafting';
import { cleared, daylight, forecast, passDay, type FieldDay, type Plot } from '../src/rules/farming';
import { PIECES } from '../src/rules/homestead';
import type { MarketNode } from '../src/worker/protocol';
import { FX, FY, finish, flatSession, logText, ok } from './harness';

const [X, Y] = [FX + 20, FY];
const DAY = 86400;
const inv = (s: PlaySession) => s.player!.need(Inventory);
const give = (s: PlaySession, def: string, qty = 1) => void inv(s).d.items.push({ ...makeItem(def, { qty }), loc: { at: 'pack' } } as never);
const has = (s: PlaySession, def: string) => [...inv(s).d.items, ...s.game.ground.at(s.game.px, s.game.py)].filter((i) => i.def === def).reduce((n, i) => n + i.qty, 0);
const fed = (s: PlaySession) => Object.assign(s.player!.need(Needs).d, { food: 100, water: 100, rest: 100, bladder: 0, bowel: 0 });
const act = (s: PlaySession, id: string, x = X + 4, y = Y) => (fed(s), s.farms.act(id, x, y));
const menu = (s: PlaySession, id: string, x = X + 4, y = Y) => s.farms.actions(x, y).find((a) => a.id === id);
const obj = (s: PlaySession, x: number, y: number) => OBJECT_TILES[s.game.map.objectAt(x, y, null)].name;
const later = (s: PlaySession, days: number) => {
  s.game.time += days * DAY;
  s.farms.tick(s.game.time);
  // (The body has not lived through those days: work from here on is only so much time.)
  s.field.work = async (seconds) => {
    s.game.time += seconds;
    return { done: true, spent: seconds, why: null };
  };
};
async function play(o: Parameters<typeof flatSession>[0] = {}): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], ...o });
  inv(s).d.items = [];
  s.player!.need(Skills).random = () => 0.4;
  s.homesteads.stake(X, Y);
  give(s, 'hoe');
  return s;
}
const set = (s: PlaySession, crop: string, o: Partial<Plot> = {}) => {
  for (const p of s.farms.plots) Object.assign(p, { crop, sown: Math.floor(s.game.time / DAY), grow: 0, health: 1, wet: 0.7, ...o });
};

console.log('the crops');
{
  const items = CROPS.flatMap((c) => [c.seed, c.gives]);
  ok(items.every((i) => ITEM.has(i) && !!itemGood(itemDef(i)) === (itemDef(i).value > 0 && !i.startsWith('seed_'))), `${CROPS.length} crops, each with its seed and what it gives, and priced by their goods`);
  ok(['grain', 'maize', 'spices'].every((g) => GOODS.some((x) => x.id === g)) && itemGood(itemDef('spice_saffron'))?.good === 'spices' && keepsDays('cabbage') === 50, 'spices with the spices; and a cabbage keeps');
  ok(CROPS.filter((c) => c.kind === 'grain').every((c) => RECIPE.has(`thresh_${c.id}`)), 'every grain is threshed');
}

console.log('the seasons');
{
  const north = { warm: 17, cold: 4, lat: 52 }, south = { warm: 17, cold: 4, lat: -40 }, hot = { warm: 27, cold: 24, lat: 10 };
  const wheat = CROP.get('wheat')!, cab = CROP.get('cabbage')!, squash = CROP.get('squash')!;
  const spring = forecast(wheat, north, 100), autumn = forecast(wheat, north, 280);
  ok('days' in spring && spring.days > 90 && spring.days < 150 && 'days' in autumn && (280 + autumn.days) % 365 < 200, `wheat sown in April is ripe in August (${JSON.stringify(spring)}); sown in October, early the next summer (${JSON.stringify(autumn)})`);
  ok('why' in forecast(CROP.get('millet')!, north, 200) && 'why' in forecast(squash, north, 100), 'tender things are not sown too early or too late');
  const s = forecast(wheat, south, 282);
  ok('days' in s && s.days < 150, 'south of the line, spring is in October');
  ok([10, 100, 200, 300].every((d) => 'days' in forecast(cab, hot, d)), 'where there is no winter, at any time of the year');
  ok(daylight(52, 172) > 15 && daylight(52, 355) < 9 && Math.abs(daylight(0, 10) - 12) < 0.3, 'long days in summer, short in winter');
}

console.log('day by day');
{
  const day: FieldDay = { mean: 16, low: 10, rainMm: 2, light: 14 }, c = CROP.get('wheat')!, bean = CROP.get('beans')!;
  const P = (o: Partial<Plot> = {}): Plot => ({ x: 0, y: 0, soil: 0.8, weeds: 0, wet: 0.5, crop: 'wheat', sown: 0, grow: 0.3, health: 1, ...o });
  const a = P(), b = P({ wet: 0.05 });
  for (let i = 0; i < 20; i++) {
    passDay(a, day, c);
    passDay(b, { ...day, rainMm: 0 }, c);
  }
  ok(a.grow! > b.grow! * 1.2 && b.health! < 0.7 && a.weeds > 0.1, `rain brings it on, and the weeds; dry ground does not (${a.grow!.toFixed(2)}, ${b.grow!.toFixed(2)})`);
  const w = P({ grow: 0.2 });
  passDay(w, { ...day, mean: -6, low: -12 }, c);
  ok(!w.dead && w.grow === 0.2, 'young wheat stands through a winter\'s frost');
  const t = P({ crop: 'squash' });
  passDay(t, { ...day, mean: 5, low: -1 }, CROP.get('squash'));
  ok(t.dead === 'frost', 'a squash does not');
  const over = P({ grow: 1 });
  for (let i = 0; i < 90; i++) passDay(over, day, c);
  ok(over.dead === 'rot', 'left standing, the grain is lost');
  const f = P(), g = P({ crop: 'beans' });
  cleared(f, c);
  cleared(g, bean);
  ok(f.soil < 0.8 && g.soil > 0.8 && f.last === 'wheat' && !f.crop, 'grain tires the ground, and beans feed it');
}

console.log('a field');
{
  const s = await play({ ground: (x) => (x > X + 12 ? 'sand' : 'grass'), objects: [[X + 4, Y + 1, 'flowers'], [X - 5, Y, 'tree_broadleaf']] }), g = s.game;
  ok(!s.farms.actions(X + 60, Y).length, 'only on one\'s own ground');
  ok(/trees/.test(menu(s, 'farm:till', X - 5, Y)?.why ?? ''), 'not where trees stand');
  await act(s, 'farm:till');
  ok(s.farms.plots.length === 9 && GROUND_TILES[g.map.ground(X + 5, Y + 1)].name === 'field' && obj(s, X + 4, Y + 1) === 'none' && /good soil/.test(logText(s)), 'nine paces broken');
  ok(/no seed/.test(menu(s, 'farm:sow')?.why ?? ''), 'nothing is sown without seed');
  give(s, 'grain_wheat', 7);
  give(s, 'seed_saffron', 5);
  const m = menu(s, 'farm:sow:wheat');
  ok(!!m && !m.why && /ripe about (July|August|September)/.test(m.label), `"${m?.label}"`);
  ok(!menu(s, 'farm:sow:saffron'), 'spices want a garden bed');
  await act(s, 'farm:sow:wheat');
  ok(s.farms.plots.filter((p) => p.crop === 'wheat').length === 7 && has(s, 'grain_wheat') === 0, 'a measure to a pace: seven, for seven');
  later(s, 45);
  const p = s.farms.plotAt(X + 4, Y)!;
  ok(p.grow! > 0.2 && p.grow! < 0.9 && p.weeds > 0.1, `six weeks on: ${s.farms.look(p)}`);
  await act(s, 'farm:weed');
  ok(p.weeds === 0, 'weeded');
  p.wet = 0.1;
  ok(/nothing to carry water/.test(menu(s, 'farm:water')?.why ?? ''), 'a bucket is wanted to water it');
  give(s, 'bucket');
  ok(/no water near/.test(menu(s, 'farm:water')?.why ?? ''), 'and water');
  g.map.setObject(X + 8, Y + 6, OBJECT_TILES.findIndex((t) => t.name === 'well'));
  await act(s, 'farm:water');
  ok(p.wet > 0.8, 'watered from a well');
  for (const q of s.farms.plots) if (q.crop) Object.assign(q, { grow: 0.99, health: 1, wet: 0.8, weeds: 0 });
  later(s, 4);
  ok(obj(s, X + 4, Y) === 'crops' && /ripe: the wheat/.test(logText(s)) && /wheat, ripe/.test(s.farms.words(X + 4, Y) ?? ''), 'ripe, standing on the map, and told of');
  const saved = JSON.parse(JSON.stringify(s.farms.export()));
  s.farms.import(saved);
  ok(s.farms.plots.length === 9 && s.farms.plotAt(X + 4, Y)?.crop === 'wheat', 'saved and loaded');
  ok(!checkSave(JSON.parse(JSON.stringify(s.snapshot())) as Record<string, unknown>).length, 'and a game saved with fields can be read again');
  give(s, 'sickle');
  await act(s, 'farm:reap');
  const n = has(s, 'sheaf_wheat');
  ok(n >= 8 && n <= 20 && !s.farms.plotAt(X + 4, Y)!.crop && obj(s, X + 4, Y) === 'none', `reaped: ${n} sheaves from seven paces, and the ground bare`);
  ok(/last bore wheat/.test(s.farms.look(s.farms.plotAt(X + 4, Y)!)), 'the ground remembers');

  // From sheaf to loaf.
  give(s, 'flail');
  give(s, 'quern');
  fed(s);
  await s.crafting.make('thresh_wheat', 2);
  ok(has(s, 'grain_wheat') === 16 && has(s, 'straw') === 4, 'threshed: grain, and straw for the roof');
  fed(s);
  await s.crafting.make('grind_flour', 2);
  ok(has(s, 'flour') === 2, 'ground at a quern');
  g.map.setObject(g.px + 1, g.py, OBJECT_TILES.findIndex((t) => t.name === 'campfire'));
  fed(s);
  await s.crafting.make('bake_bread');
  ok(has(s, 'bread') === 2, 'and baked');
  ok(PIECES.mill.object === 'millstone' && PIECES.mill.bench === 'mill' && RECIPE.has('make_millstone'), 'a mill can be built in a house');
}

console.log('a garden');
{
  const s = await play();
  give(s, 'spade');
  await act(s, 'farm:bed');
  ok(s.farms.plots.every((p) => p.bed) && GROUND_TILES[s.game.map.ground(X + 4, Y)].name === 'garden_bed', 'garden beds dug');
  give(s, 'seed_carrot', 9);
  give(s, 'seed_squash', 9);
  await act(s, 'farm:sow:carrot');
  set(s, 'carrot', { grow: 1, wet: 0.7 });
  await act(s, 'farm:reap');
  ok(has(s, 'carrot') >= 35 && has(s, 'seed_carrot') >= 9, `carrots (${has(s, 'carrot')}), and seed saved for the next year (${has(s, 'seed_carrot')})`);
  // Herbs of alchemy.
  const ing = INGREDIENTS.find((i) => i.plant === 'yarrow')!, handful = s.alchemy.make(ing.id, 9)!;
  inv(s).d.items.push({ ...handful, loc: { at: 'pack' } } as never);
  const id = `farm:sow:herb:${ing.id}`;
  ok(!!menu(s, id) && /Plant yarrow/.test(menu(s, id)!.label), `a fresh herb can be planted: "${menu(s, id)?.label}"`);
  await act(s, id);
  ok(s.farms.plots.every((p) => p.crop === `herb:${ing.id}`) && has(s, 'ingredient') === 0, 'planted out');
  later(s, 100);
  const p = s.farms.plotAt(X + 4, Y)!;
  ok(p.grow === 1 && obj(s, X + 4, Y) === 'herb_patch', `grown in a summer (${s.farms.look(p)})`);
  await act(s, 'farm:reap');
  const cut = [...inv(s).d.items, ...s.game.ground.at(s.game.px, s.game.py)].filter((i) => i.ing === ing.id).reduce((n, i) => n + i.qty, 0);
  ok(cut >= 10 && !!p.crop && p.grow! < 0.5, `cut (${cut} handfuls), it grows again from the root`);
  const oak = INGREDIENTS.find((i) => i.plant === 'oak');
  if (oak) {
    s.farms.plots.forEach((q) => delete q.crop);
    inv(s).d.items.push({ ...s.alchemy.make(oak.id, 2)!, loc: { at: 'pack' } } as never);
    ok(!menu(s, `farm:sow:herb:${oak.id}`), 'an oak will not grow in a bed');
  }
  // Plant Growth.
  set(s, 'carrot', { grow: 0.3 });
  ok(s.farms.bless([[X + 4, Y], [X + 5, Y]]) === 2 && s.farms.plotAt(X + 4, Y)!.grow! > 0.6, 'Plant Growth brings one\'s own crops on');
}

console.log('winter');
{
  const s = await play();
  await act(s, 'farm:till');
  set(s, 'tomato', { grow: 0.4 });
  later(s, 240);
  const p = s.farms.plotAt(X + 4, Y)!;
  ok(!!p.dead && obj(s, X + 4, Y) === 'patch_bare', `what is tender does not see the winter out (${p.dead})`);
  await act(s, 'farm:clear');
  ok(!p.crop && !p.dead, 'and is cleared away');
  give(s, 'seed_tomato', 3);
  ok(!!menu(s, 'farm:sow:tomato')?.why, `in winter nothing tender is sown: "${menu(s, 'farm:sow:tomato')?.why}"`);
  const soil = p.soil;
  later(s, 200);
  ok(p.soil > soil, 'the ground rests, and mends');
}

console.log('hands in the fields');
{
  const s = await play();
  await act(s, 'farm:till');
  set(s, 'wheat', { grow: 1, weeds: 0 });
  s.farms.plots[0].crop = undefined;
  s.farms.plots[0].weeds = 0.7;
  const said = s.farms.handsTend(s.homesteads.list[0].id, 6);
  ok(/brought in the wheat/.test(said ?? '') && s.farms.plots.every((p) => !p.crop) && s.farms.plots[0].weeds === 0, `"${said}"`);
  ok(s.game.ground.at(X + 5, Y).some((i) => i.def === 'sheaf_wheat'), 'the sheaves left where they grew');
}

console.log('the Old World and the New');
{
  const M = (id: string, o: Partial<MarketNode> = {}): MarketNode => ({ id, name: id, tier: 'town', pop: 3000, lon: 0, lat: 0, realm: 1, cond: 50, f: GOODS.map(() => 1), food: 1, nb: [], ...o });
  const mk = new Markets({ world: {}, game: { time: 0, hud: {} } } as unknown as MarketsCtx);
  const inland = M('a'), port = M('b', { port: true }), native = M('c', { nw: true }), col = M('d', { nw: true, colony: true }), near = M('e', { nw: true, nb: [[3, 40, 0, 0]] });
  mk.setMarkets([inland, port, native]);
  ok(mk.growsHere('old', inland) && !mk.growsHere('new', port) && mk.growsHere('new', native) && !mk.growsHere('old', native), 'with no colonies, each world has its own crops alone');
  mk.setMarkets([inland, port, native, col, near]);
  ok(mk.growsHere('new', port) && !mk.growsHere('new', inland), 'with them, the ports of the Old World have potatoes and maize');
  ok(mk.growsHere('old', col) && mk.growsHere('old', near) && !mk.growsHere('old', native), 'and the colonies, and who trades with them, wheat and cabbages');
  ok(CROP_WORLD.get('potato') === 'new' && CROP_WORLD.get('seed_cabbage') === 'old', 'their seed the same');
}
finish('farming');
