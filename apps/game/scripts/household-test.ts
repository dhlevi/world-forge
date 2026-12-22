/**
 * The household's works (docs/design/homestead.md, H6): an oven, a kiln, a furnace and a forge of one's
 * own; bricks hardened, pots fired, ore smelted; bread, pies and cakes; butter and cheese; ale, mead,
 * cider and wine in a vat; trees tapped for syrup; flax, cotton and vines; the loom and the wheel.
 * npx tsx apps/game/scripts/household-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { G, O, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Skills } from '../src/actors/components';
import { CROP } from '../src/actors/data/crops';
import { Inventory } from '../src/actors/items/inventory';
import { itemDef } from '../src/actors/items/defs';
import { makeItem } from '../src/actors/items/item';
import { Needs } from '../src/actors/needs';
import { dryRacks, RIPE_H } from '../src/game/field/preserving';
import { checkSave } from '../src/game/migrate';
import type { PlaySession } from '../src/game/session';
import { RECIPE } from '../src/rules/crafting';
import { cleared, forecast, passDay, type Plot } from '../src/rules/farming';
import { BUILDINGS, PIECES } from '../src/rules/homestead';
import { BREWS, sapRuns, soured, vatDay, type Vat } from '../src/rules/household';
import { eatPortion } from '../src/rules/tasks';
import { FX, FY, finish, flatSession, logText, ok } from './harness';

const [X, Y] = [FX + 20, FY];
const DAY = 86400;
const inv = (s: PlaySession) => s.player!.need(Inventory);
const give = (s: PlaySession, def: string, qty = 1) => {
  const most = itemDef(def).stack ?? 1;
  for (; qty > 0; qty -= most) s.game.ground.put(s.game.px, s.game.py, [makeItem(def, { qty: Math.min(most, qty), ...(def === 'stone_block' ? { stuff: 'limestone' } : {}) })]);
};
const all = (s: PlaySession) => [-1, 0, 1].flatMap((dy) => [-1, 0, 1].flatMap((dx) => s.game.ground.at(s.game.px + dx, s.game.py + dy))).concat(inv(s).d.items);
const has = (s: PlaySession, def: string) => all(s).filter((i) => i.def === def).reduce((n, i) => n + i.qty, 0);
const fed = (s: PlaySession) => Object.assign(s.player!.need(Needs).d, { food: 100, water: 100, rest: 100, bladder: 0, bowel: 0 });
const obj = (s: PlaySession, x: number, y: number) => OBJECT_TILES[s.game.map.objectAt(x, y, null)].name;
const menu = (s: PlaySession, id: string, x: number, y: number) => s.homeWorks.actions(x, y).find((a) => a.id === id);
const craft = async (s: PlaySession, id: string, n = 1) => (fed(s), s.crafting.make(id, n));
const why = (s: PlaySession, id: string) => s.crafting.options().find((o) => o.key === id)?.plan.why;
const later = (s: PlaySession, days: number) => {
  for (let i = 0; i < days; i++) {
    s.game.time += DAY;
    s.farms.tick(s.game.time);
    s.stock.tick(s.game.time);
  }
};
async function play(o: Parameters<typeof flatSession>[0] = {}): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], ...o });
  inv(s).d.items = [];
  s.player!.need(Skills).random = () => 0.3;
  s.player!.need(Skills).d.levels.smithing = 40;
  s.field.work = async (seconds) => {
    s.game.time += seconds;
    return { done: true, spent: seconds, why: null };
  };
  s.homesteads.stake(X, Y);
  return s;
}

console.log('from mud to metal');
{
  const s = await play(), g = s.game;
  ok(/build one at a homestead of your own/.test(why(s, 'oven_bricks') ?? ''), `bricks want an oven: "${why(s, 'oven_bricks')}"`);
  ok(/clay/.test(s.homeWorks.whyNot('oven', X + 1, Y) ?? ''), 'an oven wants clay and stones');
  give(s, 'clay', 8);
  give(s, 'stone', 10);
  await s.homeWorks.act('works:make:oven', X + 1, Y);
  ok(obj(s, X + 1, Y) === 'oven' && !has(s, 'clay') && s.homeWorks.benchesBeside().join() === 'oven', 'a clay oven built');
  ok(!s.crafting.stock().fire && !g.besideObject(['hearth', 'oven']), 'cold between its firings: no fire to roast at');
  give(s, 'mud_brick', 40);
  give(s, 'firewood', 20);
  await craft(s, 'oven_bricks', 4);
  ok(has(s, 'fired_brick') === 24, 'a few bricks at a time burnt hard in it');
  give(s, 'clay', 6);
  await s.homeWorks.act('works:make:furnace', X - 1, Y);
  ok(obj(s, X - 1, Y) === 'furnace' && !has(s, 'fired_brick'), 'enough of them build a furnace');
  give(s, 'iron_ore', 10);
  give(s, 'charcoal', 4);
  await craft(s, 'smelt_iron');
  ok(has(s, 'trade_iron') === 1, 'and ore is smelted at one\'s own hearth');
  ok(/a smith's forge/.test(why(s, 'cut_billets') ?? ''), 'but not forged');
  give(s, 'fired_brick', 16);
  give(s, 'clay', 4);
  give(s, 'stone_block', 2);
  await s.homeWorks.act('works:make:forge', X, Y + 1);
  give(s, 'hammer');
  await craft(s, 'cut_billets');
  ok(obj(s, X, Y + 1) === 'forge' && has(s, 'billet') === 10, 'till there is a forge, and a hammer');
  // The kiln.
  give(s, 'mud_brick', 44);
  give(s, 'clay', 20);
  await s.homeWorks.act('works:make:kiln', X, Y - 1);
  give(s, 'firewood', 30);
  await craft(s, 'kiln_bricks');
  await craft(s, 'fire_cooking_pot');
  await craft(s, 'kiln_charcoal');
  ok(has(s, 'fired_brick') >= 22 && has(s, 'cooking_pot') === 1 && has(s, 'charcoal') >= 6, 'a kiln fires bricks by the stack, pots and charcoal');
  await s.homeWorks.act('works:break', X, Y - 1);
  ok(obj(s, X, Y - 1) === 'none' && s.homeWorks.list.length === 3, 'and can be taken down');
}

console.log('the kitchen');
{
  const s = await play(), g = s.game;
  s.homeWorks.list.push({ id: 'o', home: s.homesteads.list[0].id, kind: 'oven', x: X + 1, y: Y });
  g.map.setObject(X + 1, Y, O('oven'));
  for (const [d, n] of [['flour', 10], ['firewood', 4], ['raw_meat', 3], ['onion', 2], ['egg', 3], ['honey', 1], ['milk', 8], ['churn', 1], ['cooking_pot', 1], ['spice_pepper', 1], ['carrot', 2]] as [string, number][]) give(s, d, n);
  await craft(s, 'oven_bread');
  await craft(s, 'oven_pie');
  await craft(s, 'oven_cake');
  ok(has(s, 'bread') === 8 && has(s, 'meat_pie') === 4 && has(s, 'honey_cake') === 4, 'bread by the batch, pies and cakes');
  await craft(s, 'churn_butter');
  ok(has(s, 'butter') === 1, 'butter churned');
  g.map.setObject(X, Y + 1, O('campfire'));
  await craft(s, 'press_cheese');
  await craft(s, 'boil_stew');
  ok(has(s, 'fresh_cheese') === 1 && has(s, 'stew') === 3, 'a cheese pressed, and a stew with pepper in it');
  const a = s.player!, cake = makeItem('honey_cake');
  Object.assign(a.need(Needs).d, { food: 30 });
  inv(s).d.items.push({ ...cake, loc: { at: 'pack' } } as never);
  const o = eatPortion(a, inv(s), inv(s).d.items.find((i) => i.def === 'honey_cake')!);
  ok(o.mood?.value === 3, `eaten, it lifts the heart (${o.mood?.text})`);
  // Ripened on a shelf.
  s.homesteads.pieces.list.push({ kind: 'shelf', x: X - 1, y: Y });
  g.map.setObject(X - 1, Y, O('shelf'));
  const ch = all(s).find((i) => i.def === 'fresh_cheese')!;
  if (!inv(s).d.items.includes(ch)) inv(s).d.items.push({ ...ch, loc: { at: 'pack' } } as never);
  await s.homeWorks.act('works:ripen', X - 1, Y);
  dryRacks(g.ground.at(X - 1, Y), RIPE_H - 1, true);
  ok(g.ground.at(X - 1, Y)[0]?.def === 'fresh_cheese', 'laid on a shelf');
  dryRacks(g.ground.at(X - 1, Y), 2, true);
  ok(g.ground.at(X - 1, Y)[0]?.def === 'cheese', 'and in three weeks ripe, rain or no');
}

console.log('the vat');
{
  const v: Vat = { brew: 'ale', at: 0, grade: 'success' }, c: Vat = { brew: 'ale', at: 0, grade: 'success' };
  for (let i = 0; i < 8; i++) for (const [q, t] of [[v, 15], [c, 1]] as [Vat, number][]) vatDay(q, t);
  ok(v.at >= 0.999 && c.at === 0, 'ale works in the warm, and not in the cold');
  for (let i = 0; i < 70; i++) vatDay(v, 15);
  ok(soured(v) && !soured({ brew: 'mead', at: 1, over: 900, grade: 'success' }), 'left too long it sours; mead does not');
  const s = await play({ ground: (x) => (x === X + 9 ? 'river' : 'grass') });
  for (const [d, n] of [['plank', 5], ['cord', 2], ['axe', 1]] as [string, number][]) give(s, d, n);
  inv(s).d.items.push({ ...makeItem('axe'), loc: { at: 'pack' } } as never);
  await s.homeWorks.act('works:make:vat', X + 1, Y);
  ok(s.homeWorks.words(X + 1, Y) === 'a vat, empty' && !!menu(s, 'works:brew:', X + 1, Y)?.why, 'a vat made');
  give(s, 'grain_barley', 6);
  give(s, 'waterskin');
  await craft(s, 'make_malt');
  give(s, 'firewood', 2);
  ok(/bucket/.test(menu(s, 'works:brew:ale', X + 1, Y)?.why ?? '') && has(s, 'malt') === 6, 'barley malted; water wanted');
  inv(s).d.items.push({ ...makeItem('bucket'), loc: { at: 'pack' } } as never);
  await s.homeWorks.act('works:brew:ale', X + 1, Y);
  ok(!!s.homeWorks.list[0].vat && !has(s, 'malt'), 'set to work');
  s.farms.dayAt = () => ({ mean: 14, low: 8, rainMm: 1, light: 13 });
  later(s, 9);
  ok(/ale in your vat is ready/.test(logText(s)), s.homeWorks.look(s.homeWorks.list[0]));
  await s.homeWorks.act('works:draw', X + 1, Y);
  ok(has(s, 'ale') === 6 && !s.homeWorks.list[0].vat, 'and six jugs drawn');
  ok(Object.values(BREWS).every((b) => itemDef(b.gives).kind === 'drink' && Object.keys(b.needs).every((k) => itemDef(k))), 'mead, cider and wine the same');
  ok(!checkSave(JSON.parse(JSON.stringify(s.snapshot())) as Record<string, unknown>).length, 'saved');
}

console.log('the sap');
{
  ok(sapRuns(-3, 3, 70) && !sapRuns(5, 12, 70) && !sapRuns(-3, 3, 300), 'it runs at the end of winter, thawing by day and freezing by night');
  const s = await play({ objects: [[X + 1, Y, 'tree_broadleaf'], [X - 1, Y, 'tree_conifer']] });
  give(s, 'stick');
  give(s, 'bucket');
  ok(!!menu(s, 'works:make:tap', X + 1, Y) && !menu(s, 'works:make:tap', X - 1, Y), 'a broadleaf tree is tapped, not a pine');
  await s.homeWorks.act('works:make:tap', X + 1, Y);
  s.farms.dayAt = () => ({ mean: 3, low: -4, rainMm: 0, light: 11 });
  s.game.time += 300 * DAY;
  (s.stock as unknown as { day: number }).day = Math.floor(s.game.time / DAY);
  later(s, 12);
  ok(obj(s, X + 1, Y) === 'tree_broadleaf' && s.homeWorks.list[0].sap! > 9, s.homeWorks.look(s.homeWorks.list[0]));
  await s.homeWorks.act('works:sap', X + 1, Y);
  give(s, 'sap', 3);
  give(s, 'firewood', 2);
  give(s, 'cooking_pot');
  s.game.map.setObject(X, Y + 1, O('campfire'));
  await craft(s, 'boil_syrup');
  ok(has(s, 'syrup') === 1, 'and boiled down, a pot of syrup');
}

console.log('flax, cotton and vines');
{
  const warm = { warm: 25, cold: 7, lat: 42 }, cool = { warm: 14, cold: -8, lat: 60 }, vine = CROP.get('grape')!;
  const f = forecast(vine, warm, 100), n = forecast(vine, cool, 150);
  ok('days' in f && f.days > 200 && f.days < 1100 && 'why' in n && n.why === 'never', `vines bear in a warm country in ${'days' in f ? (f.days / 365).toFixed(1) : '?'} years, and never in a cold one`);
  const p: Plot = { x: 0, y: 0, soil: 0.9, weeds: 0, wet: 0.6, crop: 'grape', sown: 0, grow: 1, health: 1 };
  passDay(p, { mean: 0, low: -5, rainMm: 0, light: 9 }, vine);
  ok(!p.dead && p.grow! < 0.6, 'grapes left into the frost are lost, but not the vine');
  p.grow = 1;
  cleared(p, vine);
  ok(p.crop === 'grape' && p.grow === 0.55, 'and picked, it bears again');
  const s = await play();
  inv(s).d.items.push({ ...makeItem('hoe'), loc: { at: 'pack' } } as never);
  fed(s);
  await s.farms.act('farm:till', X + 5, Y);
  for (const q of s.farms.plots) Object.assign(q, { crop: 'flax', sown: 0, grow: 1, health: 1 });
  await s.farms.act('farm:reap', X + 5, Y);
  ok(has(s, 'flax') >= 8 && has(s, 'seed_flax') >= 9, `flax pulled (${has(s, 'flax')} bundles)`);
  for (const q of s.farms.plots) Object.assign(q, { crop: 'grape', sown: 0, grow: 0.99, health: 1, wet: 0.7 });
  s.farms.dayAt = () => ({ mean: 20, low: 12, rainMm: 3, light: 14 });
  later(s, 9);
  ok(obj(s, X + 5, Y) === 'vines', 'vines on their stakes');
}

console.log('the loom and the wheel');
{
  const s = await play(), g = s.game;
  s.homesteads.plans.push({ id: 'p', home: s.homesteads.list[0].id, kind: 'log_cabin', x0: X - 2, y0: Y - 2, door: [X, Y + 2], progress: 1, used: {}, done: 1 });
  for (let y = Y - 2; y <= Y + 2; y++) for (let x = X - 2; x <= X + 2; x++) {
    if (Math.abs(x - X) === 2 || Math.abs(y - Y) === 2) g.map.setObject(x, y, O(x === X && y === Y + 2 ? 'door' : 'wall_log'));
    g.map.setGroundKept(x, y, G('floor_earth'));
  }
  for (const [d, n] of [['pole', 4], ['plank', 5], ['cord', 6], ['wood_block', 2], ['axe', 1]] as [string, number][]) give(s, d, n);
  inv(s).d.items.push({ ...makeItem('axe'), loc: { at: 'pack' } } as never);
  g.px = X;
  // (A piece is made on a bare floor: the things lie under the wanderer, not where it goes.)
  await s.homesteads.pieces.make('loom', X - 1, Y);
  await s.homesteads.pieces.make('wheel', X + 1, Y);
  ok(s.homesteads.pieces.benchesBeside().sort().join() === 'loom,wheel' && s.homesteads.pieces.words(X - 1, Y) === 'your loom' && PIECES.loom.bench === 'loom', 'a loom and a spinning wheel in the house');
  s.player!.need(Skills).random = () => 0.02;
  give(s, 'raw_cotton', 2);
  await craft(s, 'spin_cotton', 2);
  await craft(s, 'weave_linen');
  ok(has(s, 'cloth') === 1, 'cotton spun with no spindle, and woven');
  ok(s.homeWorks.fits(X - 1, Y - 1) && s.homesteads.offers(X - 1, Y - 1).map((o) => o.id).join() === 'works:make:oven,works:make:forge,works:make:vat', 'an oven, a forge or a vat may stand in a house');
  give(s, 'plank', 5);
  give(s, 'cord', 2);
  await s.homeWorks.act('works:make:vat', X - 1, Y - 1);
  s.homeWorks.list[0].vat = { brew: 'mead', at: 0, grade: 'success' };
  s.farms.dayAt = () => ({ mean: -8, low: -14, rainMm: 0, light: 9 });
  later(s, 5);
  ok(s.homeWorks.list[0].vat.at > 0.19 && BUILDINGS.log_cabin.w === 5, 'and there the vat works through the frost');
  ok([...RECIPE.values()].filter((r) => r.or).length >= 8, 'the smith\'s smelting is done at a furnace as well');
}
finish('household');
