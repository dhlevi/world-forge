/**
 * Crafting, stage 1 (docs/design/crafting.md; rules/crafting.ts, game/crafting.ts): the recipes
 * checked; a felled tree's log where it fell; the wood chain from a log to lumber, planks, a pole, a
 * staff and a spear, and blocks carved into a bowl and decorated; makeshift tools holding the work
 * to common; the fibre chain from a shorn fleece to thread and a fishing rod; nettles; a bench hired
 * for the loom; and what is saved.
 * npx tsx apps/game/scripts/crafting-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import { G, O, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { treeKind, treeShape } from '@worldforge/core/local/trees';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { itemName, itemValue, makeItem, type Item } from '../src/actors/items/item';
import { Skills } from '../src/actors/components';
import { Needs } from '../src/actors/needs';
import { checkRecipe, plan, RECIPE, RECIPES } from '../src/rules/crafting';
import { ITEM, ITEMS } from '../src/actors/items/defs';
import { SPECIES } from '@worldforge/core/local/fauna';
import { butcher, carcassOf } from '../src/world/hunting';
import { readSave } from '../src/game/save';
import { benchOf } from '../src/game/crafting';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { LocalSite, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];

function world(): SessionWorld {
  return {
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people: [], radius: 96 }),
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
  };
}
let opened = 0;
const host = { openCity: async () => {}, toTitle() {}, mercy() {}, crafting: () => void opened++ } satisfies SessionHost;
const site = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;

async function play(town = false): Promise<PlaySession> {
  const restore = readSave(fixture);
  const sites: LocalSite[] = town ? [{ id: 'c1', name: 'Onson', tier: 'town', x: (X + 0.5) * TILE_M, y: -(Y + 0.5) * TILE_M, radiusM: 400 }] : [];
  const o: PlayOptions = { site, tile: [restore.player.x, restore.player.y], sites, gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world(), host, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let cy = cy0 - 2; cy <= cy0 + 2; cy++) for (let cx = cx0 - 2; cx <= cx0 + 2; cx++) {
    s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [] } as never);
  }
  s.game.z = null;
  s.state.mode = 'local';
  s.game.ambient = { light: 1, range: 30 };
  s.field.stepMs = 0;
  s.advance(1);
  return s;
}
const inv = (s: PlaySession) => s.player!.need(Inventory);
const give = (s: PlaySession, def: string, qty = 1, o: Partial<Item> = {}) => inv(s).d.items.push({ ...makeItem(def, { qty }), ...o, loc: { at: 'pack' } } as never);
const carried = (s: PlaySession, def: string) => inv(s).d.items.filter((i) => i.def === def);
const has = (s: PlaySession, def: string) => carried(s, def).reduce((n, i) => n + i.qty, 0);
const about = (s: PlaySession, def: string) => {
  const out: Item[] = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) out.push(...s.game.ground.at(s.game.px + dx, s.game.py + dy).filter((i) => i.def === def));
  return out;
};
/** So many of a thing carried and lying beside the wanderer. */
const total = (s: PlaySession, def: string) => has(s, def) + about(s, def).reduce((n, i) => n + i.qty, 0);
const last = (s: PlaySession) => s.hud.log[s.hud.log.length - 1]?.text ?? '';
/** Rolls fixed at this (1 to 100), so the grades come out as wanted. */
const rolls = (s: PlaySession, n: number) => {
  s.player!.need(Skills).d100 = () => n;
};
const skill = (s: PlaySession, id: string, v: number) => {
  s.player!.need(Skills).d.levels[id] = v;
};

console.log('the recipes');
{
  ok(RECIPES.length >= 20 && RECIPES.every((r) => !checkRecipe(r).length), `${RECIPES.length} recipes, all sound`);
  ok(checkRecipe({ id: 'Bad', name: 'x', craft: 'wood', skill: 'nope', dc: 1, minutes: 1, inputs: [{ item: 'no_such' }], outputs: [] }).length >= 3, 'a faulty recipe is caught');
  ok(RECIPES.every((r) => r.outputs.every((o) => ITEM.has(o.item))), 'every output is an item');
}

console.log('a log where the tree fell, and the wood chain');
{
  const s = await play();
  skill(s, 'carpentry', 30);
  skill(s, 'survival', 30);
  rolls(s, 30);
  // A tile where a conifer would be grown (not young nor old).
  const conifer = treeKind('tree_conifer')!;
  let tx = X + 1;
  while (treeShape(conifer, tx, Y).ageWord !== 'grown') tx++;
  s.map.setObject(tx, Y, O('tree_conifer'));
  give(s, 'axe');
  await s.field.act('fell', tx, Y);
  const log = s.game.ground.at(tx, Y).find((i) => i.def === 'log');
  ok(!!log && !!log.stuff && (log.kg ?? 0) >= 30, `a grown conifer leaves ${log ? itemName(log, true) : 'no log'} of ${log?.kg} kg where it fell ("${last(s)}")`);
  ok(!has(s, 'log'), 'and the log is not carried off');
  // What the felling gave besides is put by, out of the way.
  inv(s).d.items = inv(s).d.items.filter((i) => !['pole', 'stick', 'firewood'].includes(i.def));
  const right = s.field.actions(tx, Y).find((a) => a.id === 'craft');
  ok(!!right, `the skill menu offers to work it (${right?.label})`);
  // Stand beside it.
  s.game.px = tx - 1;
  s.game.py = Y;
  const strip = s.crafting.options().find((o) => o.key === 'log_strip')!;
  ok(!strip.plan.why && !strip.plan.makeshift, `stripping it with an axe can be done (${strip.plan.chance} in 100, ${Math.round(strip.plan.seconds / 60)} min)`);
  const t0 = s.game.time;
  ok((await s.crafting.make('log_strip')) === 1, 'the bark is stripped');
  const lumber = about(s, 'lumber')[0];
  ok(!!lumber && lumber.stuff === log!.stuff && lumber.kg === Math.round(log!.kg! * 0.8), `lumber of the same wood (${lumber ? itemName(lumber) : 'none'}, ${lumber?.kg} kg), left on the ground`);
  ok(has(s, 'bark') === 3 && !s.game.ground.at(tx, Y).some((i) => i.def === 'log'), 'bark carried, the log used');
  ok(s.game.time - t0 >= 50 * 60, `in ${Math.round((s.game.time - t0) / 60)} minutes`);
  // Planks, a pole (makeshift: a knife for a drawknife), a staff, a spear.
  ok((await s.crafting.make('lumber_planks')) === 1, 'the lumber is split into planks');
  const planks = has(s, 'plank') + about(s, 'plank').reduce((n, i) => n + i.qty, 0);
  ok(planks === Math.max(1, Math.round(lumber.kg! / 5.5)), `${planks} planks, by its weight`);
  give(s, 'knife');
  rolls(s, 2);
  const pole = s.crafting.options().find((o) => o.key === 'plank_pole')!;
  ok(pole.plan.makeshift && pole.plan.mods.some((m) => m.value < 0), 'a knife does for a drawknife, but makeshift');
  await s.crafting.make('plank_pole');
  const p1 = carried(s, 'pole')[0];
  ok(!!p1 && p1.quality === 'common', `a fine roll with makeshift tools is only common work (${p1?.quality})`);
  rolls(s, 30);
  await s.crafting.make('pole_staff');
  const staff = carried(s, 'staff')[0];
  ok(!!staff && !!staff.stuff && !!staff.maker, `${staff ? itemName(staff, true) : 'no staff'}, made by ${staff?.maker}`);
  ok(!!s.crafting.options().find((o) => o.key === 'make_spear')?.plan.why, 'a spear needs a spearhead');
  give(s, 'spearhead');
  give(s, 'thread', 2);
  await s.crafting.make('make_spear');
  ok(has(s, 'spear') === 1 && !has(s, 'staff') && !has(s, 'spearhead'), 'the spearhead fitted to the staff: a spear');
  // Blocks, a bowl, and decoration.
  give(s, 'log', 1, { stuff: 'oak', kg: 40 } as Partial<Item>);
  give(s, 'saw');
  await s.crafting.make('log_blocks');
  ok(total(s, 'wood_block') === 8, `a 40 kg log gives ${total(s, 'wood_block')} blocks`);
  skill(s, 'carpentry', 5);
  ok(!s.crafting.options().some((o) => o.key === 'carve_bowl'), 'a bowl is beyond one who has not the skill');
  skill(s, 'carpentry', 40);
  give(s, 'chisel');
  rolls(s, 5);
  await s.crafting.make('carve_bowl');
  const bowl = carried(s, 'bowl')[0];
  ok(!!bowl && bowl.stuff === 'oak' && bowl.quality === 'fine', `a fine roll: ${bowl ? itemName(bowl, true) : 'no bowl'} (${bowl?.quality})`);
  const plain = itemValue(bowl);
  skill(s, 'artistry', 40);
  const deco = s.crafting.options().find((o) => o.key === `decorate:${bowl.uid}`);
  ok(!!deco && !deco.plan.why, `the bowl can be decorated (${deco?.plan.chance} in 100)`);
  // A plain success: above the fine share of the chance, within it.
  rolls(s, Math.round(deco!.plan.chance * 0.2) + 3);
  await s.crafting.make(`decorate:${bowl.uid}`);
  ok(bowl.decorated === 2 && itemValue(bowl) > plain && /^carved oak bowl/.test(itemName(bowl)), `${itemName(bowl)}: worth ${itemValue(bowl)} against ${plain}`);
  ok(!s.crafting.options().some((o) => o.key === `decorate:${bowl.uid}`), 'and is carved only once');
  rolls(s, 100);
  const blocks = total(s, 'wood_block');
  await s.crafting.make('carve_spoon');
  ok(total(s, 'wood_block') === blocks - 1 && !total(s, 'spoon'), 'a fumble spoils the block and makes nothing');
  // Several at once.
  rolls(s, 30);
  const fw = total(s, 'firewood');
  ok((await s.crafting.make('block_firewood', 3)) === 3 && total(s, 'firewood') === fw + 3, 'three blocks split into firewood, one after another');
}

console.log('fibre: a fleece to thread, nettles, and a fishing rod');
{
  const s = await play();
  skill(s, 'tailoring', 30);
  skill(s, 'animals', 30);
  rolls(s, 30);
  // A sheep shorn: in its season, with shears, once a year.
  s.game.refresh();
  s.fauna.pin({ id: 'test:sheep', species: 'sheep', members: [{ x: X + 1, y: Y, z: null }], home: { x: X + 1, y: Y, r: 1 }, water: null }, s.game);
  const sheep = s.fauna.at(X + 1, Y);
  ok(!!sheep, 'a sheep beside the wanderer');
  s.sky.season = 'summer';
  const why = () => s.field.actions(X + 1, Y).find((a) => a.id === 'shear')?.why ?? (s.field.actions(X + 1, Y).some((a) => a.id === 'shear') ? null : 'not offered');
  ok(why() === 'You need shears.', 'shearing needs shears');
  give(s, 'shears');
  ok(!why(), 'with shears, in summer, it can be shorn');
  await s.field.act('shear', X + 1, Y);
  ok(has(s, 'raw_wool') === 1, `a fleece (${last(s)})`);
  const at = () => s.field.actions(sheep!.x, sheep!.y).find((a) => a.id === 'shear')?.why;
  ok(/this year/.test(at() ?? ''), `and not again this year (${at()})`);
  ok(Object.keys(s.crafting.export().shorn ?? {}).length === 1, 'which is saved');
  s.sky.season = 'winter';
  ok(/spring and summer/.test(at() ?? ''), 'nor in winter');
  s.sky.season = 'summer';
  give(s, 'carding_combs');
  give(s, 'spindle');
  const wash = s.crafting.options().find((o) => o.key === 'wash_card')!;
  ok(/water/.test(wash.plan.why ?? ''), `washing a fleece needs water (${wash.plan.why})`);
  give(s, 'waterskin');
  await s.crafting.make('wash_card');
  ok(has(s, 'wool') === 3, 'washed and carded: three rolls of wool');
  await s.crafting.make('spin_wool_thread');
  ok(has(s, 'thread') === 4, 'spun into four spools of thread');
  give(s, 'pole');
  give(s, 'knife');
  await s.crafting.make('make_rod');
  ok(has(s, 'fishing_rod') === 1 && has(s, 'thread') === 2, 'a pole and thread make a fishing rod');
  skill(s, 'tailoring', 5);
  ok(!s.crafting.options().some((o) => o.key === 'weave_linen'), 'weaving is not known at a low level');
  skill(s, 'tailoring', 40);
  give(s, 'thread', 6);
  ok(/loom/.test(s.crafting.options().find((o) => o.key === 'weave_linen')?.plan.why ?? ''), 'weaving needs a loom');
  // Nettles.
  s.sky.season = 'summer';
  const nt = s.field.actions(s.game.px, s.game.py).find((a) => a.id === 'nettles');
  ok(!!nt && !nt.why, `nettles can be cut on the grass (${nt?.why ?? 'yes'})`);
  await s.field.act('nettles', s.game.px, s.game.py);
  ok(has(s, 'nettle_stalks') >= 1, `nettles cut (${last(s)})`);
}

console.log('stone: a boulder broken, rocks, knapping, carving and dressing');
{
  const s = await play();
  skill(s, 'masonry', 30);
  skill(s, 'survival', 30);
  rolls(s, 30);
  s.map.setObject(X + 1, Y, O('boulder'));
  const q = () => s.field.actions(X + 1, Y).find((a) => a.id === 'quarry');
  ok(!!q()?.why, `a boulder cannot be broken bare-handed (${q()?.why})`);
  give(s, 'pick');
  ok(!!q() && !q()!.why, 'with a pick it can');
  const t0 = s.game.time;
  await s.field.act('quarry', X + 1, Y);
  const blocks = s.game.ground.at(X + 1, Y).filter((i) => i.def === 'stone_block');
  ok(blocks.length === 4 && !!blocks[0].stuff && OBJECT_TILES[s.map.objectAt(X + 1, Y, null)].name === 'stones', `four blocks of ${blocks[0]?.stuff} where the boulder stood, in ${Math.round((s.game.time - t0) / 60)} minutes ("${last(s)}")`);
  s.game.px = X;
  s.game.py = Y;
  const rocks = s.crafting.options().find((o) => o.key === 'block_rocks')!;
  ok(!rocks.plan.why, 'a block can be broken into rocks with the pick');
  await s.crafting.make('block_rocks');
  const st = carried(s, 'stone').concat(about(s, 'stone'));
  ok(st.reduce((n, i) => n + i.qty, 0) === 12 && st.every((i) => i.stuff === blocks[0].stuff), `twelve rocks of ${blocks[0].stuff}`);
  await s.crafting.make('knap_knife');
  ok(total(s, 'stone_knife') === 1, 'two rocks knapped into a stone knife (Survival)');
  await s.crafting.make('knap_spearhead');
  give(s, 'staff');
  give(s, 'cord');
  await s.crafting.make('make_stone_spear');
  ok(total(s, 'stone_spear') === 1, 'and a stone point bound to a staff: a spear of the old kind');
  // A stone knife will do for a knife, makeshift (any iron blade carried put by).
  inv(s).d.items = inv(s).d.items.filter((i) => !['knife', 'dagger', 'chisel'].includes(i.def));
  give(s, 'wood_block', 1, { stuff: 'birch' } as Partial<Item>);
  const sp = s.crafting.options().find((o) => o.key === 'carve_spoon')!;
  ok(!sp.plan.why && sp.plan.makeshift, 'a stone knife whittles spoons, makeshift');
  // Carving and dressing (Masonry).
  give(s, 'chisel');
  const bowlPlan = s.crafting.options().find((o) => o.key === 'carve_stone_bowl')!;
  ok(bowlPlan.plan.makeshift, 'a pick does for a hammer at the chisel, makeshift');
  give(s, 'hammer');
  ok(!s.crafting.options().find((o) => o.key === 'carve_stone_bowl')!.plan.makeshift, 'with a mason\'s hammer, not');
  await s.crafting.make('carve_stone_bowl');
  const bowl = carried(s, 'bowl').concat(about(s, 'bowl'))[0];
  ok(!!bowl && bowl.kg === 2 && bowl.stuff === blocks[0].stuff, `${bowl ? itemName(bowl, true) : 'no bowl'}, of ${bowl?.kg} kg`);
  await s.crafting.make('dress_stone');
  ok(total(s, 'trade_stone') === 1 && total(s, 'stone_block') === 0, 'the last two blocks dressed into a block for the builders');
  ok(benchOf('stonemason') === 'mason' && benchOf('quarryman') === 'mason', 'masons and quarrymen hire out a banker');
}

console.log('stage 3: hides and leather, bows and arrows, cord and camp gear, charcoal and lime');
{
  const s = await play();
  for (const k of ['hideworking', 'carpentry', 'tailoring', 'survival', 'masonry', 'fishing', 'medicine']) skill(s, k, 30);
  rolls(s, 30);
  // A long day's work: the wanderer kept fresh, fed and watered between pieces (not what is tested here).
  const work = s.crafting.make.bind(s.crafting);
  s.crafting.make = (key: string, times?: number) => {
    const n = s.player!.need(Needs).d;
    n.fatigue = 0;
    n.hydrated = 100;
    n.stomachL = 0.5;
    return work(key, times);
  };
  // Sinew from butchery.
  const deer = SPECIES.find((x) => x.id === 'red_deer' || x.id === 'deer' || x.id === 'roe_deer')!;
  const cut = butcher(s.player!, inv(s), carcassOf(deer), s.game.time);
  const sin = cut?.items.find((i) => i.def === 'sinew');
  ok(!!sin, `a ${deer.name} butchered gives sinew (${cut?.items.map((i) => itemName(i)).join(', ')})`);
  // Tanning.
  const hideId = ITEMS.find((d) => /^hide_/.test(d.id) && d.weight >= 2)!.id;
  give(s, hideId);
  give(s, 'bark', 3);
  give(s, 'knife');
  const tan = s.crafting.options().find((o) => o.key === 'tan_hide')!;
  ok(/water/.test(tan.plan.why ?? ''), `tanning needs water (${tan.plan.why})`);
  give(s, 'waterskin');
  await s.crafting.make('tan_hide');
  const want = Math.max(1, Math.round(ITEM.get(hideId)!.weight / 1.5));
  ok(total(s, 'leather') === want && !has(s, hideId), `${ITEM.get(hideId)!.name} tanned into ${total(s, 'leather')} pieces of leather`);
  const pelt = ITEMS.find((d) => /^pelt_/.test(d.id))!.id;
  give(s, pelt);
  give(s, 'salt');
  await s.crafting.make('dress_pelt');
  ok(total(s, 'fur') === 1, `${ITEM.get(pelt)!.name} dressed into fur`);
  // Leather goods.
  give(s, 'leather', 3);
  give(s, 'thread', 4);
  give(s, 'cord', 12);
  const pouch = s.crafting.options().find((o) => o.key === 'make_pouch')!;
  ok(pouch.plan.makeshift, 'a knife does for an awl, makeshift');
  give(s, 'awl');
  for (const k of ['make_belt', 'make_pouch', 'make_sling']) await s.crafting.make(k);
  ok(total(s, 'belt') >= 1 && total(s, 'pouch') >= 1 && total(s, 'sling') >= 1, 'a belt, a pouch and a sling cut and sewn');
  // Bows and arrows.
  give(s, 'sinew', 2);
  await s.crafting.make('sinew_bowstring');
  ok(total(s, 'bowstring') === 1, 'sinew twisted into a bowstring');
  give(s, 'pole', 1, { stuff: 'ash' } as Partial<Item>);
  give(s, 'drawknife');
  await s.crafting.make('bow_stave');
  await s.crafting.make('make_short_bow');
  ok(total(s, 'short_bow') === 1, 'a pole shaped into a stave and strung: a short bow');
  give(s, 'feathers');
  give(s, 'stick');
  await s.crafting.make('fletch_arrows');
  ok(total(s, 'arrows') === 6, `feathers and a stick fletched into ${total(s, 'arrows')} arrows`);
  // Cord and camp gear.
  await s.crafting.make('make_rope');
  ok(total(s, 'rope') === 1, 'six lengths of cord laid into a rope');
  give(s, 'cloth', 5);
  give(s, 'cloth', 1);
  give(s, 'stick', 4);
  give(s, 'sewing_kit');
  const blankets = total(s, 'blanket');
  for (const k of ['make_bandages', 'make_blanket', 'make_torch', 'make_splint', 'make_set_lines']) await s.crafting.make(k);
  ok(total(s, 'bandages') >= 6 && total(s, 'blanket') === blankets + 1 && total(s, 'torch') >= 1 && total(s, 'splint') >= 2 && total(s, 'set_line') >= 2, 'bandages, a blanket, a torch, splints and set lines');
  // Charcoal and lime, at a fire.
  give(s, 'firewood', 5);
  give(s, 'firewood', 1);
  give(s, 'spade');
  ok(/fire/.test(s.crafting.options().find((o) => o.key === 'burn_charcoal')!.plan.why ?? ''), 'charcoal is burnt at a fire');
  s.map.setObject(X + 1, Y, O('campfire'));
  await s.crafting.make('burn_charcoal');
  ok(total(s, 'charcoal') >= 2, `wood burnt to ${total(s, 'charcoal')} baskets of charcoal`);
  give(s, 'firewood', 4);
  give(s, 'stone_block', 1, { stuff: 'granite' } as Partial<Item>);
  ok(/limestone/.test(s.crafting.options().find((o) => o.key === 'burn_lime')!.plan.why ?? ''), `granite will not burn to lime (${s.crafting.options().find((o) => o.key === 'burn_lime')!.plan.why})`);
  give(s, 'stone_block', 1, { stuff: 'limestone' } as Partial<Item>);
  rolls(s, 5);
  await s.crafting.make('burn_lime');
  ok(total(s, 'lime') === 4 && total(s, 'stone_block') === 1, 'limestone burnt to quicklime, the granite left');
}

console.log('a bench hired, and saving');
{
  const s = await play(true);
  inv(s).earn(50);
  ok(s.justice.settlement()?.id === 'c1', 'in a town');
  ok(s.crafting.hire('loom') && s.crafting.benches().includes('loom'), `a loom hired (${s.crafting.benchWords()})`);
  skill(s, 'tailoring', 40);
  rolls(s, 30);
  give(s, 'thread', 6);
  const w = s.crafting.options().find((o) => o.key === 'weave_linen')!;
  ok(!w.plan.why && w.plan.bench === 'loom', 'at the loom, linen can be woven');
  await s.crafting.make('weave_linen');
  ok(has(s, 'cloth') === 1, 'a length of cloth');
  const d = s.crafting.export();
  ok(d.bench?.kind === 'loom', 'the bench hired is saved');
  s.crafting.import(undefined);
  ok(!s.crafting.benches().length, 'a new game has none');
  s.crafting.import(d);
  ok(s.crafting.benches().includes('loom'), 'and it is there again on loading');
  s.advance(5 * 3600);
  ok(!s.crafting.benches().length, 'until its hours run out');
  ok(RECIPE.get('decorate')?.decorate === true && plan(s.player!, RECIPE.get('decorate')!, s.crafting.stock()).why !== null, 'decoration wants a thing chosen');
}

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nall passed');
