/**
 * Mining for alchemy's minerals (docs/design/alchemy.md, Stage A4c; core local/chunk.ts `minerals`,
 * game/mining.ts): the worker's outcrops on bare rock, scree, lava rock and salt, by the ground, the
 * same each time, the tiles left as they were; in play, a vein's mineral by where it lies (a mine, a
 * deep mine, a cave, the deep), told by its look to one who knows; worked with a pick (or a hammer),
 * a fall of rock, spent after its workings; an outcrop noticed, shown and broken out once; and the save.
 * Metals and gems (crafting.md, Mining for metals and gems): a mine's veins by its realm's metals and
 * its depth (iron and coal always, platinum and diamonds deepest); lumps of ore, coal, uncut stones; the
 * deep's crystals broken off; ore smelted to bars at a forge, a stone cut to a gemstone of its kind.
 * npx tsx apps/game/scripts/mining-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK, LocalWorld, TILE_M, type ChunkMineral } from '@worldforge/core/local/chunk';
import { G, GROUND_TILES, O, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { generateWorld } from '@worldforge/core/gen/world';
import { SP } from '@worldforge/core/gen/special';
import { distKm } from '@worldforge/core/gen/grid';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Identity, Skills } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import { INGREDIENT } from '../src/rules/alchemy';
import { ITEM } from '../src/actors/items/defs';
import { DEEP_MINE_LEVELS, DEEPEST_LEVELS, VEIN_OF } from '../src/game/mining';
import { knows, make, plan, RECIPE, RECIPES } from '../src/rules/crafting';
import { isTaught } from '../src/rules/teaching';
import { STUFF, CRYSTAL_GEMS } from '../src/actors/items/stuff';
import { itemName, itemValue, ownWeight } from '../src/actors/items/item';
import type { StartSite } from '../src/worker/protocol';
import { marketGraph } from '../src/worker/markets';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

// ---- The worker's outcrops ---------------------------------------------------------------------

{
  const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
  const R = w.raster;
  /** A chunk in the middle of a cell of this special ground, from a world started near it. */
  const chunkOf = (sp: number, n = 4) => {
    const cells: number[] = [];
    for (let c = 0; c < R.special.length; c++) if (R.special[c] === sp) cells.push(c);
    const c = cells[Math.floor((cells.length * n) / 10)];
    const lon = ((c % R.W) + 0.5) / R.W * 360 - 180, lat = 90 - (Math.floor(c / R.W) + 0.5) / R.H * 180;
    const st = w.settlements.filter((s) => !s.delve).sort((a, b) => distKm(a.lon, a.lat, lon, lat) - distKm(b.lon, b.lat, lon, lat))[0];
    const lw = new LocalWorld(w, st);
    const [mx, my] = lw.frame.fromLL(lon, lat);
    const cx = Math.floor(mx / TILE_M / CHUNK), cy = Math.floor(-my / TILE_M / CHUNK);
    return { lw, cx, cy };
  };
  const OK_GROUND = new Set(['rock', 'scree', 'lava_rock', 'salt']);
  let n = 0, bad = 0, wrongSalt = 0, rockTiles = 0;
  const kinds = new Map<string, number>();
  const look = (lw: LocalWorld, cx0: number, cy0: number, r: number) => {
    for (let cy = cy0 - r; cy <= cy0 + r; cy++) for (let cx = cx0 - r; cx <= cx0 + r; cx++) {
      const c = lw.chunk(cx, cy);
      for (let k = 0; k < CHUNK * CHUNK; k++) if (OK_GROUND.has(GROUND_TILES[c.ground[k]].name) && !c.object[k]) rockTiles++;
      for (const m of c.minerals ?? []) {
        n++;
        const gd = GROUND_TILES[c.ground[m.k]].name;
        kinds.set(m.id, (kinds.get(m.id) ?? 0) + 1);
        if (!OK_GROUND.has(gd) || c.object[m.k] || c.area[m.k]) bad++;
        if ((gd === 'salt') !== (m.id === 'min:salt')) wrongSalt++;
      }
    }
  };
  const lava = chunkOf(SP.lava, 3);
  look(lava.lw, lava.cx, lava.cy, 2);
  const lavaSulphur = kinds.get('min:sulphur') ?? 0;
  for (const t of w.settlements.filter((s) => s.tier === 'town').slice(0, 3)) look(new LocalWorld(w, t), 4, 4, 2);
  ok(n > 0 && Math.abs(n - rockTiles / 200) < Math.max(6, rockTiles / 200), `outcrops lie on about one tile in two hundred of bare rock and salt (${n} on ${rockTiles})`);
  ok(bad === 0 && wrongSalt === 0, `only on bare rock, scree, lava rock and salt, under nothing; salt on salt alone (${bad}, ${wrongSalt})`);
  ok(lavaSulphur > 0, `a lava field's outcrops are most of sulphur (${[...kinds].map(([k, v]) => `${k} ${v}`).join(', ')})`);
  // The realm's metals, on its markets (worker/markets.ts), for the mines about.
  const nodes = marketGraph(w);
  const withMetals = nodes.filter((m) => m.metals?.length);
  ok(withMetals.length > 0 && withMetals.length < nodes.length && withMetals.every((m) => m.metals!.every((x) => ['copper', 'silver', 'gold', 'tin', 'gems'].includes(x))), `the markets of realms with metal-bearing mountains carry their metals (${withMetals.length} of ${nodes.length}: ${withMetals[0]?.metals?.join(', ')})`);
  const again = chunkOf(SP.lava, 3);
  ok(JSON.stringify(again.lw.chunk(lava.cx, lava.cy).minerals ?? []) === JSON.stringify(lava.lw.chunk(lava.cx, lava.cy).minerals ?? []), 'the same outcrops each time the land is made');
}

// ---- In play -----------------------------------------------------------------------------------

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];
const local = (x: number, y: number) => (y - Math.floor(y / CHUNK) * CHUNK) * CHUNK + (x - Math.floor(x / CHUNK) * CHUNK);

/** A session on flat ground of rock, with these objects laid and these outcrops. */
async function play(objects: [number, number, string][] = [], outcrops: [number, number, string][] = []): Promise<PlaySession> {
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
    const object = new Uint8Array(N);
    for (const [x, y, nm] of objects) if (Math.floor(x / CHUNK) === cx && Math.floor(y / CHUNK) === cy) object[local(x, y)] = O(nm);
    const minerals: ChunkMineral[] = outcrops.filter(([x, y]) => Math.floor(x / CHUNK) === cx && Math.floor(y / CHUNK) === cy).map(([x, y, id]) => ({ k: local(x, y), id }));
    s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('rock')), object, area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [], ...(minerals.length ? { minerals } : {}) } as never);
  }
  s.game.z = null;
  s.state.mode = 'local';
  s.field.stepMs = 0;
  s.advance(1);
  s.game.ambient = { light: 1, range: 30 };
  s.game.refresh();
  (s.field as unknown as { danger: () => string | null }).danger = () => null;
  return s;
}
const skill = (s: PlaySession, id: string, n: number) => {
  s.player!.need(Skills).d.levels[id] = n;
};
const rolls = (s: PlaySession, n: number) => {
  s.player!.need(Skills).d100 = () => n;
};
const lately = (s: PlaySession) => s.hud.log.slice(-3).map((l) => l.text).join(' | ');
const objAt = (s: PlaySession, x: number, y: number) => OBJECT_TILES[s.map.objectAt(x, y, null)].name;
const held = (s: PlaySession, id: string) => s.player!.need(Inventory).d.items.filter((i) => (i.ing ?? (i.def === 'salt' ? 'min:salt' : '')) === id).reduce((t, i) => t + i.qty, 0);

{
  // What a vein is of, by where it lies.
  const s = await play([[X - 2, Y, 'ore']]);
  const tally = (place: 'mine' | 'cave' | 'deep', depth: number, metals: string[] = []) => {
    s.mining.placeOf = () => place;
    s.mining.depth = () => depth;
    s.mining.realmMetals = () => metals;
    const t = new Map<string, number>();
    for (let i = 0; i < 600; i++) {
      const id = s.mining.veinOf(X + i, Y + 7 * i);
      t.set(id, (t.get(id) ?? 0) + 1);
    }
    return t;
  };
  const words = (t: Map<string, number>) => [...t].map(([k, v]) => `${k.replace('min:', '')} ${v}`).join(', ');
  const mine = tally('mine', 1), silver = tally('mine', 1, ['silver', 'gems']), deepMine = tally('mine', DEEP_MINE_LEVELS, ['copper']), deepest = tally('mine', DEEPEST_LEVELS), cave = tally('cave', 1), deep = tally('deep', 8);
  ok((mine.get('iron_ore') ?? 0) > (mine.get('coal') ?? 0) && (mine.get('coal') ?? 0) > (mine.get('min:alum') ?? 0) && !mine.has('copper_ore') && !mine.has('silver_ore') && !mine.has('min:quicksilver'), `a mine in a realm of no metals: iron ore most, then coal, then alchemy's minerals (${words(mine)})`);
  ok((mine.get('gem') ?? 0) < 20, 'and uncut gems seldom');
  ok((silver.get('silver_ore') ?? 0) > 0 && (silver.get('gem') ?? 0) > (mine.get('gem') ?? 0) && !silver.has('gold_ore') && !silver.has('tin_ore'), `a realm of silver and gems: silver ore, and more gems; no gold or tin (${words(silver)})`);
  ok((deepMine.get('copper_ore') ?? 0) > 0 && (deepMine.get('min:quicksilver') ?? 0) > 0 && (deepMine.get('min:cinnabar') ?? 0) > 0 && !deepMine.has('platinum_ore'), `${DEEP_MINE_LEVELS} levels down, quicksilver and cinnabar now and then; no platinum yet`);
  ok((deepest.get('platinum_ore') ?? 0) > 0, `${DEEPEST_LEVELS} levels down, platinum (${deepest.get('platinum_ore')})`);
  ok(!cave.has('iron_ore') && (cave.get('min:sulphur') ?? 0) > 0 && (cave.get('coal') ?? 0) > 0 && (cave.get('gem') ?? 0) > 0, `a cave's: alchemy's minerals, some coal and crystals, no iron (${words(cave)})`);
  ok((deep.get('min:sulphur') ?? 0) > (deep.get('min:chalk') ?? 0) && (deep.get('silver_ore') ?? 0) > 0 && (deep.get('gem') ?? 0) > 0 && (deep.get('platinum_ore') ?? 0) > 0, `the deep's: sulphur, crystals, silver and platinum now and then (${words(deep)})`);
  s.mining.placeOf = () => 'mine';
  s.mining.depth = () => 1;
  const gems = new Set<string>();
  for (let i = 0; i < 200; i++) gems.add(s.mining.gemOf(X + i, Y - i));
  ok([...gems].every((g) => STUFF[g]?.kind === 'gem') && !gems.has('diamond') && gems.has('ruby') && gems.has('quartz'), `a mine's gems, of their kinds; no diamonds near the top (${[...gems].join(', ')})`);
  s.mining.depth = () => DEEPEST_LEVELS;
  const deepGems = new Set<string>();
  for (let i = 0; i < 400; i++) deepGems.add(s.mining.gemOf(X + i, Y - i));
  ok(deepGems.has('diamond'), 'diamonds deepest');
  ok(s.mining.veinOf(X - 2, Y) === s.mining.veinOf(X - 2, Y), 'the same vein, the same mineral');
  ok(Object.values(VEIN_OF).every((t) => t.every(([id]) => (id.startsWith('min:') && INGREDIENT.has(id)) || id === 'gem' || ITEM.has(id))), 'every vein is of a mineral of alchemy, an ore, coal, or gems');
}

{
  // Working a vein.
  const [vx, vy] = [X - 2, Y];
  const s = await play([[vx, vy, 'ore']]);
  s.mining.placeOf = () => 'cave';
  s.mining.depth = () => 1;
  s.mining.veinOf = () => 'min:saltpetre';
  const id = s.mining.veinOf(vx, vy);
  skill(s, 'mining', 0);
  skill(s, 'alchemy', 0);
  ok(/^A vein of ore\.$/.test(s.game.describe(vx, vy).find((l) => /vein|seam|bed|crust|bloom|lump|beads/.test(l)) ?? ''), `to an unknowing eye, a vein of ore (${s.game.describe(vx, vy)[0]})`);
  skill(s, 'mining', 25);
  ok(!/vein of ore/.test(s.game.describe(vx, vy)[0]), `to a miner, what it is (${s.game.describe(vx, vy)[0]})`);
  const act = () => s.mining.actions(vx, vy).find((a) => a.id === 'mine:vein');
  ok(!!act() && /You need a pick/.test(act()!.why ?? ''), 'without a pick it cannot be worked');
  s.player!.need(Inventory).stow(makeItem('hammer'));
  ok(!act()!.why && /with your .*hammer/.test(act()!.label), `a hammer will serve at a pinch (${act()!.label})`);
  s.player!.need(Inventory).stow(makeItem('pick'));
  ok(!act()!.why && /^Work the vein of saltpetre \(Mining\)$/.test(act()!.label), `a pick is the tool for it; a miner knows what it will give (${act()!.label})`);

  const life = s.mining.workingsOf(vx, vy);
  ok(life >= 3 && life <= 6, `a vein gives three to six workings (${life})`);
  rolls(s, 90);
  const t0 = s.game.time;
  await s.mining.act('mine:vein', vx, vy);
  ok(s.game.time - t0 >= 3600 && held(s, id) === 0 && /nothing worth the keeping/.test(lately(s)), 'an hour, and a poor roll gets nothing');
  rolls(s, 100);
  const h = s.player!.need(Health);
  const wounds = h.d.wounds?.length ?? 0;
  await s.mining.act('mine:vein', vx, vy);
  ok((h.d.wounds?.length ?? 0) > wounds && /falls on you/.test(lately(s)), `a fumble brings rock down on the miner (${lately(s)})`);
  rolls(s, 2);
  for (let i = 0; i < life; i++) await s.mining.act('mine:vein', vx, vy);
  ok(held(s, id) >= life, `each good working gives a pouch or more (${held(s, id)} in ${life})`);
  ok(objAt(s, vx, vy) === 'rubble' && /last of it/.test(lately(s)) && !s.mining.isVein(vx, vy), 'then it is spent: rubble');

  // Saved.
  const d = JSON.parse(JSON.stringify(s.mining.export()));
  const s2 = await play([[X + 4, Y + 4, 'ore']]);
  s2.mining.import(d);
  ok(s2.mining.export().v.length === d.v.length, 'the veins worked are saved');
}

{
  // Ore, coal and gems from veins; the deep's crystals.
  const s = await play([[X - 2, Y, 'ore'], [X - 2, Y + 2, 'ore'], [X - 3, Y - 2, 'ore'], [X + 2, Y - 3, 'crystal']]);
  skill(s, 'mining', 30);
  s.player!.need(Inventory).stow(makeItem('pick'));
  s.mining.placeOf = () => 'mine';
  s.mining.depth = () => 1;
  const yields: Record<string, string> = { [`${X - 2},${Y}`]: 'iron_ore', [`${X - 2},${Y + 2}`]: 'gold_ore', [`${X - 3},${Y - 2}`]: 'gem' };
  s.mining.veinOf = (x, y) => yields[`${x},${y}`] ?? 'coal';
  const inv = s.player!.need(Inventory), count = (def: string) => inv.d.items.filter((i) => i.def === def).reduce((t, i) => t + i.qty, 0);
  rolls(s, 30);
  await s.mining.act('mine:vein', X - 2, Y);
  ok(count('iron_ore') >= 1 && /iron ore/.test(lately(s)), `a vein of iron gives lumps of iron ore (${lately(s)})`);
  await s.mining.act('mine:vein', X - 2, Y + 2);
  ok(count('gold_ore') === 1, 'a vein of gold one lump at a working');
  await s.mining.act('mine:vein', X - 3, Y - 2);
  const stone = inv.d.items.find((i) => i.def === 'rough_gem');
  ok(!!stone && STUFF[stone.stuff ?? '']?.kind === 'gem' && /^an? uncut /.test(itemName(stone, true)), `a pocket of gems gives an uncut stone of its kind (${stone && itemName(stone, true)})`);
  const cr = s.mining.actions(X + 2, Y - 3).find((a) => a.id === 'mine:crystal');
  ok(!!cr && !cr.why, `the deep's crystals can be broken off (${cr?.label})`);
  await s.mining.act('mine:crystal', X + 2, Y - 3);
  await s.mining.act('mine:crystal', X + 2, Y - 3);
  const uncut = inv.d.items.filter((i) => i.def === 'rough_gem');
  ok(count('rough_gem') >= 3 && uncut.every((i) => i === stone || CRYSTAL_GEMS.some(([g]) => g === i.stuff)) && OBJECT_TILES[s.map.objectAt(X + 2, Y - 3, null)].name === 'rubble' && /crumbles/.test(lately(s)), `crystals: rock crystal, amethyst and the like, twice, then rubble (${uncut.map((i) => itemName(i)).join(', ')})`);

  // Smelting at a forge, cutting at a jeweller's bench (rules/crafting.ts).
  const a = s.player!;
  skill(s, 'smithing', 40);
  skill(s, 'jewelsmith', 40);
  inv.stow(makeItem('iron_ore', { qty: 6 }));
  inv.stow(makeItem('coal', { qty: 3 }));
  const stock = (benches: string[]) => ({ items: () => inv.d.items, benches, water: true, fire: true });
  const smelt = RECIPE.get('smelt_iron')!;
  ok(!!plan(a, smelt, stock([])).why && !plan(a, smelt, stock(['forge'])).why, `iron ore is smelted only at a forge (${plan(a, smelt, stock([])).why})`);
  const m = make(a, plan(a, smelt, stock(['forge'])), s.game.time);
  ok(m.items.some((i) => i.def === 'trade_iron') && m.used.reduce((t, u) => t + (u.it.def === 'iron_ore' ? u.n : 0), 0) === 5, `five lumps and fuel make a bar of iron (${m.text})`);
  ok(['smelt_copper', 'smelt_tin', 'smelt_silver', 'smelt_gold', 'smelt_platinum'].every((id) => RECIPE.get(id)?.bench === 'forge'), 'copper, tin, silver, gold and platinum smelt at the forge too');
  const ruby = makeItem('rough_gem', { stuff: 'ruby' }), quartz = makeItem('rough_gem', { stuff: 'quartz' });
  const cut = RECIPE.get('cut_gem')!;
  ok(!!plan(a, cut, { items: () => [ruby], benches: [], water: false, fire: false }).why, 'a stone is cut only at a jeweller\'s bench');
  rolls(s, 30);
  const gr = make(a, plan(a, cut, { items: () => [ruby], benches: ['jeweller'], water: false, fire: false }), s.game.time);
  const gq = make(a, plan(a, cut, { items: () => [quartz], benches: ['jeweller'], water: false, fire: false }), s.game.time);
  const g1 = gr.items[0], g2 = gq.items[0];
  ok(!!g1 && g1.def === 'gem' && g1.stuff === 'ruby' && g1.quality === 'fine' && !!g2 && g2.quality === 'poor', `a ruby cut well is a fine gemstone, rock crystal a poor one (${g1 && itemName(g1, true)}, ${g2 && itemName(g2, true)} ${g2?.quality})`);
  ok(itemValue(g1) > itemValue(g2) * 5 && itemValue(makeItem('trade_iron')) > 5 * itemValue(makeItem('iron_ore')), 'a ruby worth far more than rock crystal, a bar more than its ore');
}

{
  // The forge and the metals (crafting.md, The forge, The metals): bars cut into billets of their
  // metal, and billets of any metal made into tools, blades, armour and shields.
  const s = await play();
  const a = s.player!, inv = a.need(Inventory);
  skill(s, 'smithing', 40);
  skill(s, 'weaponsmith', 40);
  skill(s, 'armorsmith', 40);
  skill(s, 'carpentry', 40);
  rolls(s, 30);
  const stock = (items: ReturnType<typeof makeItem>[], benches = ['forge']) => ({ items: () => items, benches, water: true, fire: true });
  const run = (id: string, items: ReturnType<typeof makeItem>[], benches = ['forge']) => {
    const p = plan(a, RECIPE.get(id)!, stock(items, benches));
    return p.why ? p.why : make(a, p, s.game.time);
  };
  const forged = RECIPES.filter((r) => r.craft === 'forge');
  ok(forged.length >= 40 && forged.every((r) => r.bench === 'forge'), `${forged.length} recipes of the forge, all at a forge`);
  ok(typeof run('cut_billets', [makeItem('trade_iron')], []) === 'string', 'metal is worked only at a forge');
  // Each bar into billets of its metal.
  const bars: [string, string, string, number][] = [['cut_tin', 'trade_tin', 'tin', 5], ['cut_copper', 'trade_copper', 'copper', 5], ['cut_bronze', 'bronze_bar', 'bronze', 5], ['cut_billets', 'trade_iron', 'iron', 10], ['cut_steel', 'steel_bar', 'steel', 5]];
  for (const [id, bar, metal, n] of bars) {
    const m = run(id, [makeItem(bar)]);
    ok(typeof m !== 'string' && m.items.reduce((t, i) => t + i.qty, 0) === n && m.items.every((i) => i.def === 'billet' && i.stuff === metal), `${bar}: ${n} billets of ${metal} (${typeof m === 'string' ? m : m.text})`);
  }
  const billet = (metal: string, qty = 1) => makeItem('billet', { stuff: metal, qty });
  ok(itemValue(billet('iron')) * 10 >= itemValue(makeItem('trade_iron')) && itemValue(billet('mithril')) > itemValue(billet('steel')) * 50, `a billet worth its metal (iron ${itemValue(billet('iron'))}, steel ${itemValue(billet('steel'))}, mithril ${itemValue(billet('mithril'))})`);
  // Steel from iron and charcoal; mithril smelted by a master.
  const steel = run('make_steel', [makeItem('trade_iron'), makeItem('charcoal', { qty: 4 })]);
  ok(typeof steel !== 'string' && steel.items.reduce((t, i) => t + i.qty, 0) === 2 && steel.items[0].def === 'steel_bar', `a bar of iron and charcoal make two bars of steel (${typeof steel === 'string' ? steel : steel.text})`);
  skill(s, 'smithing', 30);
  ok(!knows(a, RECIPE.get('smelt_mithril')!), 'mithril is not smelted below Smithing 40 (its level)');
  skill(s, 'smithing', 40);
  // A knife of each metal, named for it.
  const knife = run('forge_knife', [billet('iron'), makeItem('coal')]);
  ok(typeof knife !== 'string' && itemName(knife.items[0], true) === 'an iron knife' && knife.items[0].maker === a.get(Identity)?.name, `an iron knife, of the wanderer's making (${typeof knife === 'string' ? knife : knife.text})`);
  ok(/Only a master works mithril/.test(String(run('forge_knife', [billet('mithril'), makeItem('coal')]))), 'mithril only for a master (Smithing 50)');
  const p1 = plan(a, RECIPE.get('forge_knife')!, stock([billet('tin'), makeItem('coal')])), p2 = plan(a, RECIPE.get('forge_knife')!, stock([billet('steel'), makeItem('coal')]));
  ok(p1.chance > p2.chance && p1.mods.some((m) => /working tin/.test(m.why)), `tin easy to work, steel hard (${p1.chance} to ${p2.chance})`);
  skill(s, 'weaponsmith', 60);
  skill(s, 'smithing', 60);
  const mk = run('forge_sword', [billet('mithril', 3), makeItem('coal', { qty: 3 })]);
  const msword = typeof mk === 'string' ? null : mk.items[0];
  ok(!!msword && msword.stuff === 'mithril' && ownWeight(msword) < ownWeight(makeItem('sword')), `a master makes a mithril sword, light (${msword && itemName(msword, true)}, ${msword && ownWeight(msword)} kg; taught recipes known: the sword is taught: ${typeof mk === 'string' ? mk : 'made'})`);
  // The order of the metals: blows, wear and worth.
  const METALS = ['tin', 'copper', 'bronze', 'iron', 'steel', 'mithril'];
  const { armsOf, armourOn, wearDown } = await import('../src/rules/combat');
  const cut = (metal: string) => {
    const sw = makeItem('sword', { stuff: metal });
    for (const i of inv.d.items) if (i.loc?.at === 'hand') i.loc = undefined;
    inv.stow(sw);
    sw.loc = { at: 'hand' } as never;
    const sev = armsOf(inv).blows.find((b) => b.id === 'cut')!.sev;
    inv.drop(sw.uid);
    return sev;
  };
  const cuts = METALS.map(cut);
  ok(cuts.every((c, i) => i === 0 || c > cuts[i - 1]) && cuts[3] === 8, `a sword cuts by its metal, tin to mithril (${cuts.map((c) => c.toFixed(1)).join(', ')})`);
  const worn = METALS.map((m) => {
    const it = makeItem('sword', { stuff: m });
    for (let i = 0; i < 40; i++) wearDown(it, 0.25);
    return it.condition;
  });
  ok(worn.every((c, i) => i === 0 || c > worn[i - 1]) && worn[3] === 90, `and wears by it: forty blows leave ${worn.map((c) => Math.round(c)).join(', ')}`);
  const worth = METALS.map((m) => itemValue(makeItem('sword', { stuff: m })));
  ok(worth[3] > worth[2] && worth[4] > worth[3] && worth[5] > worth[4] * 3 && worth[1] > worth[0] * 0.5, `and is worth by it (${worth.join(', ')})`);
  const dull = makeItem('sword');
  dull.condition = 0;
  for (const i of inv.d.items) if (i.loc?.at === 'hand') i.loc = undefined;
  inv.stow(dull);
  dull.loc = { at: 'hand' } as never;
  ok(Math.abs(armsOf(inv).blows.find((b) => b.id === 'cut')!.sev - 8 * 0.6) < 0.01, 'a ruined blade cuts six tenths as deep');
  inv.drop(dull.uid);
  // Armour: new kinds, each turning by its metal.
  const on = (h: ReturnType<typeof makeItem>, region: string) => armourOn({ d: { items: [h] }, worn: () => [h] } as never, region).points;
  ok(METALS.map((m) => on(makeItem('breastplate', { stuff: m }), 'torso')).every((p, i, all) => i === 0 || p > all[i - 1]), 'a breastplate turns by its metal');
  ok(on(makeItem('plate_armour'), 'legs') > 0 && on(makeItem('great_helm'), 'face') > 0 && on(makeItem('plate_boots'), 'feet') > 0 && on(makeItem('vambraces'), 'arms') > 0, 'plate, a great helm, sabatons and vambraces guard their parts');
  const plate = run('forge_breastplate', [billet('steel', 8), makeItem('coal', { qty: 4 }), makeItem('leather')]);
  ok(typeof plate === 'string' && /not learnt|taught|work it out/i.test(plate) || typeof plate !== 'string', `a breastplate (taught): ${typeof plate === 'string' ? plate : plate.text}`);
  const chain = RECIPE.get('forge_chain_shirt')!, scale = RECIPE.get('forge_scale')!, full = RECIPE.get('forge_plate')!;
  ok(chain.outputs[0].item === 'chain_shirt' && scale.outputs[0].item === 'scale_armour' && full.outputs[0].item === 'plate_armour' && isTaught(full), 'a chain shirt, a scale shirt and a plate harness (taught)');
  // Shields: metal, wood and wicker, blocking by their stuff.
  const block = (sh: ReturnType<typeof makeItem>) => {
    for (const i of inv.d.items) if (i.loc?.at === 'hand') i.loc = undefined;
    inv.stow(sh);
    sh.loc = { at: 'hand' } as never;
    const b = armsOf(inv).block;
    inv.drop(sh.uid);
    return b;
  };
  ok(block(makeItem('heater_shield', { stuff: 'steel' })) > block(makeItem('heater_shield', { stuff: 'oak' })) && block(makeItem('heater_shield', { stuff: 'oak' })) > block(makeItem('wicker_shield')) && block(makeItem('tower_shield')) > block(makeItem('buckler')), 'a steel shield blocks more than an oak one, an oak one more than wicker; a tower shield more than a buckler');
  const wood = run('make_wood_round_shield', [makeItem('plank', { stuff: 'oak', qty: 3 }), makeItem('leather'), makeItem('nails'), makeItem('saw')], []);
  ok(typeof wood !== 'string' && itemName(wood.items[0], true) === 'an oak round shield', `a wooden shield, anywhere (${typeof wood === 'string' ? wood : wood.text})`);
  const wick = run('make_wicker_shield', [makeItem('stick', { qty: 5 }), makeItem('stick'), makeItem('cord', { qty: 2 }), makeItem('knife')], []);
  ok(typeof wick !== 'string' && wick.items[0].def === 'wicker_shield', `and a wicker one, of sticks and cord (${typeof wick === 'string' ? wick : wick.text})`);
  const ms = run('forge_heater_shield', [billet('bronze', 2), makeItem('coal', { qty: 2 }), makeItem('plank', { stuff: 'oak', qty: 2 }), makeItem('leather')]);
  ok(typeof ms !== 'string' && ms.items[0].stuff === 'bronze', `a metal-faced shield is of its metal (${typeof ms === 'string' ? ms : ms.text})`);
  ok(!!STUFF.mithril.treasured?.includes('elf') && STUFF.mithril.treasured.includes('dwarf'), 'mithril treasured by elves and dwarves');
  // Arrowheads and bolts (crafting.md, The metals, as completed).
  const heads = run('forge_arrowheads', [billet('steel'), makeItem('coal')]);
  ok(typeof heads !== 'string' && heads.items.reduce((t, i) => t + i.qty, 0) >= 40 && heads.items[0].stuff === 'steel', `forty steel arrowheads from a billet (${typeof heads === 'string' ? heads : heads.text})`);
  const hd = makeItem('arrowheads', { stuff: 'steel', qty: 20 });
  const arrows = run('fletch_headed_arrows', [hd, makeItem('feathers'), makeItem('stick'), makeItem('knife')], []);
  ok(typeof arrows !== 'string' && arrows.items[0].def === 'arrows' && arrows.items[0].stuff === 'steel' && /steel arrows/.test(arrows.text), `steel-headed arrows fletched (${typeof arrows === 'string' ? arrows : arrows.text})`);
  const bolts = run('make_bolts', [hd, makeItem('stick'), makeItem('knife')], []);
  ok(typeof bolts !== 'string' && bolts.items[0].def === 'bolts' && bolts.items[0].qty >= 10 && bolts.items[0].stuff === 'steel', `and steel crossbow bolts (${typeof bolts === 'string' ? bolts : bolts.text})`);
  // A spear of its staff's wood and its head's metal; a halberd likewise.
  const spear = run('make_spear', [makeItem('staff', { stuff: 'ash' }), makeItem('spearhead', { stuff: 'steel' }), makeItem('cord'), makeItem('knife')], []);
  const sp = typeof spear === 'string' ? null : spear.items[0];
  ok(!!sp && itemName(sp, true) === 'a steel-headed ash spear' && sp.stuff === 'steel' && sp.haft === 'ash', `a spear named by its wood and its head (${sp ? itemName(sp, true) : spear})`);
  const plain = run('make_spear', [makeItem('staff', { stuff: 'oak' }), makeItem('spearhead'), makeItem('cord'), makeItem('knife')], []);
  ok(typeof plain !== 'string' && itemName(plain.items[0], true) === 'an oak spear' && !plain.items[0].stuff, 'a bought head, of no metal told, unsaid (an oak spear, iron)');
  const hal = run('forge_halberd', [billet('mithril', 3), makeItem('coal', { qty: 2 }), makeItem('pole', { stuff: 'ash' })]);
  ok(typeof hal !== 'string' && itemName(hal.items[0], true) === 'a mithril-headed ash halberd', `a halberd too (${typeof hal === 'string' ? hal : itemName(hal.items[0], true)})`);
  const { headFactor } = await import('../src/rules/ranged');
  const hf = (st?: string) => headFactor(makeItem('arrows', st ? { stuff: st } : {}));
  ok(hf() === 1 && hf('tin') === 1 && hf('iron') > 1 && hf('mithril') > hf('steel') && hf('steel') > hf('iron'), `a metal head strikes harder by its metal (none ${hf()}, tin ${hf('tin')}, iron ${hf('iron').toFixed(2)}, steel ${hf('steel').toFixed(3)}, mithril ${hf('mithril').toFixed(3)})`);
  const { GUILD_JOBS } = await import('../src/game/quests/tpl-guilds');
  ok(['guild_nails', 'guild_farm_tools'].every((id) => GUILD_JOBS.some((t) => t.id === id && t.posts === '^guild:smiths$')), 'the smiths ask for nails and farm tools of the wanderer\'s forging');
}

{
  // An outcrop.
  const [ox, oy] = [X - 2, Y - 1];
  const s = await play([], [[ox, oy, 'min:sulphur']]);
  skill(s, 'mining', 30);
  ok(!!s.mining.outcropAt(ox, oy) && objAt(s, ox, oy) === 'none', 'an outcrop lies unnoticed, the tile as it was');
  s.game.dice.random = () => 0;
  s.game.time += 3601;
  s.mining.run();
  ok(s.mining.noticedOutcrop(ox, oy) && objAt(s, ox, oy) === 'outcrop' && /yellow sulphur/.test(lately(s)), `noticed by a miner, and shown (${lately(s)})`);
  ok(/yellow sulphur/.test(s.game.describe(ox, oy)[0]), 'the look tells it');
  s.player!.need(Inventory).stow(makeItem('pick'));
  const act = s.mining.actions(ox, oy).find((a) => a.id === 'mine:outcrop');
  ok(!!act && !act.why && /Break out the sulphur/.test(act.label), `broken out from the skill menu (${act?.label})`);
  rolls(s, 2);
  await s.mining.act('mine:outcrop', ox, oy);
  ok(held(s, 'min:sulphur') >= 1 && objAt(s, ox, oy) === 'none' && !s.mining.outcropAt(ox, oy), `a pouch or two of sulphur, and it is gone (${lately(s)})`);
  const d = s.mining.export();
  ok(d.o.some(([k, v]) => k === `${ox},${oy}` && v === 1), 'and kept so');
}

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nall mining tests passed');
