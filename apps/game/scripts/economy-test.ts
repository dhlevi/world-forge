/**
 * The economy (docs/design/economy.md): the world's markets as the seed makes them
 * (worker/markets.ts), their prices by what the land about makes, items priced by their goods, and
 * buying and selling moving a market, which then recovers (game/economy/markets.ts), kept in a save.
 * npx tsx apps/game/scripts/economy-test.ts (exits non-zero on a failure).
 */
import { generateWorld } from '@worldforge/core/gen/world';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { MarketNode, StartSite } from '../src/worker/protocol';
import { landfallOf, marketGraph, plentyFactor, seaCourseOf } from '../src/worker/markets';
import { realmGraph } from '../src/worker/realms';
import { GOOD, GOODS, itemGood } from '../src/actors/data/goods';
import { GOOD_IDS } from '@worldforge/core/lore/economy';
import { ITEM, ITEMS } from '../src/actors/items/defs';
import { Markets, RELAX, priceWord, type MarketsCtx } from '../src/game/economy/markets';
import { askPrice, offerPrice, TRADE_BUY, TRADE_SELL } from '../src/game/economy/stall-prices';
import { harvestsAt, tradeDays } from '../src/worker/trade';
import { TRADE_UNITS, tradeId, wayCost } from '../src/actors/data/goods';
import { mulberry32 } from '@worldforge/core/gen/rng';
import { BEAST_BY_ITEM } from '../src/game/economy/train';
import { makeItem } from '../src/actors/items/item';
import { Inventory } from '../src/actors/items/inventory';
import { moneyText, Skills } from '../src/actors/components';
import { GRADE_PAY, jobFor, jobsAt, whyNot } from '../src/game/economy/earning';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import type { ChunkData } from '../src/worker/protocol';
import { timing } from './timing';
import { CAMPS, failures, ok } from './harness';


// ---- The goods ----
console.log('the goods');
ok(GOODS.length === GOOD_IDS.length && GOOD_IDS.every((id) => GOOD.has(id)), `every good of the realms is a good of the markets (${GOODS.length})`);
ok(GOODS.every((g) => g.base > 0 && g.use > 0 && g.days > 0), 'each has a price, a use and a stock to keep');
{
  const of = (id: string) => itemGood(ITEM.get(id)!);
  ok(of('bread')?.good === 'food' && of('sword')?.good === 'tools' && of('salt')?.good === 'salt' && of('fur_cloak')?.good === 'furs' && of('silk_cloak')?.good === 'silk' && of('boots')?.good === 'cattle', 'bread is of the staple food, a sword of tools and arms, a fur cloak of furs, boots of cattle (hides)');
  ok(of('book') === null && of('letter') === null && of('coins') === null, 'a book is all work; a letter and coin are not goods');
  const linked = ITEMS.filter((d) => d.value > 0 && itemGood(d)).length, priced = ITEMS.filter((d) => d.value > 0).length;
  ok(linked / priced > 0.7, `most things for sale are made of a good (${linked} of ${priced})`);
}
ok(plentyFactor(1) === 1 && plentyFactor(4) < 0.6 && plentyFactor(0.1) > 2.5, 'plenty makes a good cheap, want makes it dear');

// ---- The world's markets ----
console.log('\nthe markets of a world');
const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
const t0 = performance.now();
const markets = marketGraph(w);
const ms = performance.now() - t0;
ok(markets.length > 50 && markets.length === w.settlements.filter((s) => !s.delve && !s.deep).length, `a market in every town and city of the land (${markets.length}, in ${ms.toFixed(0)} ms)`);
ok(marketGraph(w) === markets, 'made once for a world');
const k = (id: string) => GOOD.get(id)!;
const cities = markets.filter((m) => m.tier === 'city');
const dealt = (m: MarketNode) => m.f.filter((x) => x > 0).length;
ok(cities.every((m) => dealt(m) >= Math.max(...markets.filter((t) => t.tier === 'town').map(dealt))), 'a city deals in as much as any town');
ok(markets.every((m) => m.f[k('salt')] > 0 && m.f[k('tools')] > 0 && m.food > 0), 'every market has its salt, its tools and its staple food');
ok(markets.every((m) => m.cond >= 0 && m.cond <= 100), 'each has its condition');
{
  // Grain is cheap where the land grows it, and dear where it does not.
  const grain = markets.filter((m) => m.f[k('grain')] > 0).map((m) => m.f[k('grain')]).sort((a, b) => a - b);
  const lo = grain[Math.floor(grain.length * 0.1)], hi = grain[Math.floor(grain.length * 0.9)];
  ok(hi > lo * 1.6, `grain's price differs from place to place (${lo.toFixed(2)} to ${hi.toFixed(2)} of the usual)`);
  const coast = markets.filter((m) => w.settlements.find((s) => s.id === m.id)?.coastal), inland = markets.filter((m) => !w.settlements.find((s) => s.id === m.id)?.coastal);
  const avg = (l: MarketNode[], g: string) => l.reduce((a, m) => a + (m.f[k(g)] || 0), 0) / Math.max(1, l.filter((m) => m.f[k(g)] > 0).length);
  ok(avg(coast, 'fish') < avg(inland, 'fish'), `salt fish is cheaper on the coast (${avg(coast, 'fish').toFixed(2)} against ${avg(inland, 'fish').toFixed(2)} inland)`);
  ok(cities.length > 0 && cities.every((m) => m.f[k('spices')] > 0), 'spices are had in every city, dear or not');
  const towns = markets.filter((m) => m.tier === 'town'), lux = towns.filter((m) => m.f[k('silk')] > 0).length;
  ok(lux < towns.length * 0.5, `not every town deals in silk (${lux} of ${towns.length})`);
}

{
  // A ship of one's own (docs/design/water.md, W6c): a course to anywhere by water, and the land nearest to a place at sea.
  const ports = markets.filter((m) => m.port).slice(0, 12), out = ports.map((p) => seaCourseOf(w, [p.lon, p.lat], [p.lon + 0.12, p.lat]));
  ok(out.filter((c) => c && c.km > 3 && c.km < 80).length >= 10, `short courses are found from the ports (${out.filter(Boolean).length} of ${ports.length})`);
  const c = out.find((x) => x)!, at = c.pts[Math.floor(c.pts.length / 2)], land = landfallOf(w, at[0], at[1], 40);
  ok(!!land && land.km <= 40 && !!seaCourseOf(w, at, c.pts[0]), `and from the open water, where land lies ${land?.km.toFixed(1)} km off`);
  ok(landfallOf(w, at[0], at[1], 0.1) === null, 'no land where there is none near');
}

// ---- The markets on their own (docs/architecture.md: a part asks only for what it uses) ----
console.log('\nthe markets without a session');
{
  const ctx: MarketsCtx = {
    world: {}, game: { time: 86400 * 3, hud: { town: { id: 'Solo', name: 'Solo', tier: 'town' } } as never }, travel: { party: () => [0, 0] },
    realms: { info: null, harvest: () => 1, murrainIn: () => false, atWar: () => false, enemies: () => [], fineOf: () => 1, worthOf: () => 1, kind: () => 'same' },
    epidemics: { sickTowns: () => new Map() }, o: { settings: { seed: 'solo' } },
  };
  const mk = new Markets(ctx), solo = { id: 'Solo', name: 'Solo', tier: 'town', pop: 2000, lon: 0, lat: 0, realm: 0, cond: 50, f: new Array<number>(GOODS.length).fill(1), food: 1, nb: [] } as MarketNode;
  mk.setMarkets([solo]);
  mk.trade(ITEM.get(tradeId('salt'))!, 10, solo, false);
  ok(mk.here()?.id === 'Solo' && mk.goodFactor(solo, GOOD.get('salt')!) > 1, 'built from a few stubs, without a game: the market about, and salt dearer once bought up');
}

// ---- E3: the ways between markets, and the prices trade settles at ----
console.log('\ntrade between markets');
{
  const edges = markets.reduce((a, m) => a + m.nb.length, 0) / 2, sea = markets.reduce((a, m) => a + m.nb.filter((n) => n[2]).length, 0) / 2;
  ok(markets.filter((m) => m.nb.length).length > markets.length * 0.9 && sea > 50, `nearly every market has its ways (${edges} in all, ${sea} by sea)`);
  ok(markets.every((m) => m.nb.every((n) => markets[n[0]].nb.some((x) => x[0] === markets.indexOf(m) && x[2] === n[2]))), 'every way goes both ways');
  let worst = 0;
  for (const m of markets) for (const n of m.nb) for (let g = 0; g < GOODS.length; g++) {
    const a = m.f[g], b = markets[n[0]].f[g], c = wayCost(g, n);
    if (!a || !b || c === null) continue;
    worst = Math.max(worst, Math.abs(a - b) - c);
  }
  ok(worst < 0.05, `trade has settled: no way pays more than its carrying and tolls (at most ${worst.toFixed(3)} over)`);
  const spread = (id: string) => {
    const l = markets.map((m) => m.f[k(id)]).filter((x) => x > 0).sort((a, b) => a - b);
    return l[Math.floor(l.length * 0.9)] / l[Math.floor(l.length * 0.1)];
  };
  ok(spread('spices') < spread('grain') && spread('silver') < 1.3, `light and dear goods cost much the same everywhere, heavy cheap ones do not (spread: grain ${spread('grain').toFixed(2)}, spices ${spread('spices').toFixed(2)}, silver ${spread('silver').toFixed(2)})`);
  ok(wayCost(k('grain'), [0, 100, 0, 0])! > wayCost(k('grain'), [0, 100, 1, 0])! * 4 && wayCost(k('grain'), [0, 100, 0, -1]) === null, 'carrying by sea is cheaper than by road; a way shut by war carries nothing');
}

// ---- In play ----
console.log('\nin play');
const fixture = CAMPS;
const start = readSave(fixture);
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
function session(): PlaySession {
  const restore = readSave(fixture);
  const o: PlayOptions = { site, tile: [start.player.x, start.player.y], sites: [], gameId: restore.id, settings: restore.settings, restore, character: null };
  return new PlaySession({ ...world, bus: new MessageDispatcher() }, host, o);
}
/** A session on open grass about the wanderer (for the train to follow on). */
function local(): PlaySession {
  const s = session(), N = CHUNK * CHUNK, cx0 = Math.floor(start.player.x / CHUNK), cy0 = Math.floor(start.player.y / CHUNK);
  for (let cy = cy0 - 2; cy <= cy0 + 2; cy++) for (let cx = cx0 - 2; cx <= cx0 + 2; cx++) {
    s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [], ms: 0 } as ChunkData);
  }
  s.map.importChanges([]);
  s.game.z = null;
  s.state.mode = 'local';
  s.advance(1);
  return s;
}
const F = (v: number) => new Array<number>(GOODS.length).fill(v);
const town = (id: string, o: Partial<MarketNode> = {}): MarketNode => ({ id, name: id, tier: 'town', pop: 3000, lon: 0, lat: 0, realm: 1, cond: 50, f: F(1), food: 1, nb: [], ...o });
{
  const s = session(), mk = s.markets;
  const rich = town('Rich', { f: F(1).map((x, i) => (i === k('grain') ? 0.5 : ['rice', 'maize', 'dates'].includes(GOODS[i].id) ? 0 : x)), cond: 90 }), poor = town('Poor', { f: F(1).map((x, i) => (['grain', 'rice', 'maize', 'dates'].includes(GOODS[i].id) ? 2 : i === k('silk') ? 0 : x)), cond: 20 });
  mk.setMarkets([rich, poor]);
  const bread = ITEM.get('bread')!, sword = ITEM.get('sword')!, book = ITEM.get('book')!, silk = ITEM.get('silk_cloak')!;
  ok(mk.itemFactor(bread, rich).factor < mk.itemFactor(bread, poor).factor * 0.6, `bread is cheap where grain is (${mk.itemFactor(bread, rich).factor.toFixed(2)} against ${mk.itemFactor(bread, poor).factor.toFixed(2)})`);
  ok(mk.itemFactor(book, rich).factor > mk.itemFactor(book, poor).factor, 'work costs more in a thriving town');
  ok(Math.abs(mk.itemFactor(sword, poor).factor - (0.5 * mk.labour(poor) + 0.5)) < 1e-6, 'a sword is half its iron and half its work');
  ok(!mk.itemFactor(silk, poor).dealt && mk.itemFactor(silk, poor).factor < 0.7, 'where there is no silk, a silk cloak is not sold, and fetches little');
  // Selling much grain floods the market; buying it up makes it dear.
  const before = mk.goodFactor(poor, k('grain'));
  mk.trade(bread, 1, poor, true);
  ok(mk.moved.has('Poor') && mk.goodFactor(poor, k('grain')) < before, 'a loaf sold adds to the stock (a little)');
  const target = mk.target(poor, k('grain'));
  mk.shift(poor, k('grain'), (target * 0.8) / target);
  const glut = mk.goodFactor(poor, k('grain'));
  ok(glut < before * 0.75, `a glut of grain brings its price down (${before.toFixed(2)} to ${glut.toFixed(2)})`);
  // A village (laid on the local map): a small market of its own, at the nearest town's prices.
  const v = mk.villageOf('vill1', 0.1, 0.1, 'Hob');
  ok(!!v && v.tier === 'village' && v.pop < 1000 && v.f[k('salt')] > 0 && v.f[k('silk')] === 0 && mk.villageOf('vill1', 0.1, 0.1) === v, 'a village keeps a small market of its own: salt, but no silk');
  ok(mk.villageOf('far', 40, 40) === undefined, 'none far from any town');
  ok(priceWord(0.5) === 'very cheap' && priceWord(1) === 'at the usual price' && priceWord(2) === 'very costly', 'prices in words');
  ok(/grain is cheap/i.test(mk.summary(rich)), `told: "${mk.summary(rich)}"`);
  // Days pass: the market goes back to what it was.
  s.game.time = Math.floor(s.game.time / 86400) * 86400 + 3600;
  mk.run();
  for (let d = 1; d <= 120; d++) {
    s.game.time += 86400;
    mk.run();
  }
  ok(!mk.moved.has('Poor') && Math.abs(mk.goodFactor(poor, k('grain')) - before) < 0.01, `in a few months the market is itself again (a ${Math.round(1 / RELAX)}th of the way a day)`);
  // A save keeps what has moved, and only that.
  mk.shift(rich, k('salt'), -0.5);
  const data = mk.export();
  ok(Object.keys(data.moved).join() === 'Rich' && (data.moved.Rich as Record<number, number>)[k('salt')] === 0.5 && Object.keys(data.moved.Rich).length === 1, 'a save keeps the markets that have moved, and only the goods moved');
  const s2 = session();
  s2.markets.setMarkets([rich, poor]);
  s2.markets.import(JSON.parse(JSON.stringify(data)));
  ok(Math.abs(s2.markets.goodFactor(rich, k('salt')) - mk.goodFactor(rich, k('salt'))) < 1e-6, 'and gives it back');
  s.dispose();
  s2.dispose();
}

// ---- E2: trade goods, the train, prices elsewhere ----
console.log('\ntrade goods');
{
  const units = TRADE_UNITS.map((u) => ITEM.get(tradeId(u.good)));
  ok(units.length === GOODS.length - 1 && units.every((d) => !!d && d.kind === 'goods' && (d.stack ?? 0) >= 10), `a trade unit for every good but horses (${units.length})`);
  const grain = ITEM.get('trade_grain')!, gold = ITEM.get('trade_gold')!;
  ok(itemGood(grain)?.good === 'grain' && itemGood(grain)?.share === 1 && grain.value === Math.round(GOODS[k('grain')].base * grain.weight), `a ${grain.name} is all grain, worth ${grain.value} copper`);
  ok(gold.value > 1000 && gold.weight < 1 && grain.weight >= 40, 'gold is dear and light, grain cheap and heavy');
  ok(BEAST_BY_ITEM.get('pack_mule') === 'mule' && BEAST_BY_ITEM.get('handcart') === 'cart' && !!ITEM.get('pack_mule')?.sold?.includes('stables'), 'a pack mule is sold at the stables, a handcart at the market');
}

console.log('\nthe train');
{
  const s = local(), g = s.game, train = s.train;
  const mule = train.add('mule');
  ok(Math.max(Math.abs(mule.x - g.px), Math.abs(mule.y - g.py)) === 1 && !mule.tied, 'a mule bought stands beside the wanderer, on its lead');
  const x0 = g.px;
  for (let i = 0; i < 6; i++) g.move(1, 0);
  ok(g.px === x0 + 6 && mule.x === g.px - 1 && mule.y === g.py, `it follows, a step behind (the wanderer at ${g.px}, the mule at ${mule.x})`);
  const cart = train.add('cart');
  for (let i = 0; i < 3; i++) g.move(0, 1);
  ok(mule.x === g.px && mule.y === g.py - 1 && cart.x === g.px && cart.y === g.py - 2, 'a second follows in the steps of the first');
  ok(train.slow() === 1.25 && g.loadSlow() >= 1.25, 'a handcart pushed slows the wanderer');
  // Its load.
  let n = 0;
  while (train.put(mule, makeItem('trade_grain'))) n++;
  ok(n === 2 && /no more/.test(train.whyNot(mule, makeItem('trade_grain')) ?? ''), `a mule carries two sacks of grain, and no more (${n})`);
  ok(train.put(cart, makeItem('trade_iron', { qty: 15 })) && Math.round(train.load(cart).kg) === 150, 'a handcart, fifteen bars of iron');
  ok(train.beside().includes(mule) && s.player!.get(Inventory)!.carried() < 40, 'what they carry weighs nothing on the wanderer');
  // Left tied, out of sight, in time it is stolen; coming back, it is found gone.
  train.tie(mule);
  train.tie(cart);
  ok(train.slow() === 1 && train.following().length === 0, 'tied, they stay, and slow no one');
  const at = { x: mule.x, y: mule.y };
  for (let i = 0; i < 14; i++) g.move(-1, 0);
  ok(mule.x === at.x && mule.y === at.y, 'a beast tied stays where it was left');
  const [mx, my] = [mule.x, mule.y];
  g.isVisible = () => false;
  for (let h = 0; h < 24 * 60 && train.beasts.length; h++) {
    g.time += 3600;
    train.run();
  }
  ok(train.beasts.length === 0 && train.lost.length === 2, 'left untended long enough, both are stolen');
  const said: string[] = [];
  const say0 = g.say.bind(g);
  g.say = (t: string) => {
    said.push(t);
    say0(t);
  };
  g.px = mx;
  g.py = my;
  g.move(1, 0);
  ok(said.some((t) => /pack mule you left here is gone/.test(t)), `coming back, it is found gone ("${said.find((t) => /gone/.test(t)) ?? ''}")`);
  // Following up a stair it cannot, it waits; brought off the road, it comes too.
  const m2 = train.add('mule');
  train.departed();
  train.arrived();
  ok(Math.max(Math.abs(m2.x - g.px), Math.abs(m2.y - g.py)) === 1 && m2.z === g.z, 'off the road, it comes beside the wanderer');
  g.px += 5;
  g.move(1, 0);
  ok(m2.tied, 'where the wanderer goes that it cannot follow (a leap, a climb), it waits');
  // Kept in a save, with its load.
  train.put(m2, makeItem('trade_salt', { qty: 2 }));
  const data = JSON.parse(JSON.stringify(train.export()));
  const s2 = local();
  s2.train.import(data);
  ok(s2.train.beasts.length === 1 && s2.train.beasts[0].tied && s2.train.load(s2.train.beasts[0]).kg === 50 && s2.train.lost.length === 0, 'the train and its loads are kept in a save');
  s.dispose();
  s2.dispose();
}

console.log('\nthe traders in play');
{
  const s = session(), mk = s.markets;
  const a = town('Ashby', { lon: 10, lat: 50, f: F(1).map((x, i) => (i === k('grain') ? 0.7 : x)), nb: [[1, 50, 0, 0]] }), b = town('Brack', { lon: 10.6, lat: 50, f: F(1).map((x, i) => (i === k('grain') ? 0.7 + wayCost(k('grain'), [0, 50, 0, 0])! : x)), nb: [[0, 50, 0, 0]] });
  mk.setMarkets([a, b]);
  const r = mk.routes(a);
  ok(r.length === 1 && GOODS[r[0].k].id === 'grain' && !r[0].inward && r[0].other === b, 'grain goes from the cheap market to the dear one, where the difference meets the carrying');
  ok(/^Grain goes out to Brack \(by road, 50 km\)\.$/.test(mk.tradeLines(a)[0] ?? '') && /^Grain comes in from Ashby/.test(mk.tradeLines(b)[0] ?? ''), `told: "${mk.tradeLines(a)[0]}"`);
  const c = mk.caravan(10.05, 50, mulberry32(3));
  ok(!!c && c.from === 'Ashby' && c.to === 'Brack' && c.goods[0].good === 'grain' && c.goods[0].units >= 4 && Math.abs(c.goods[0].price - 0.77) < 0.01, `a caravan on the road carries grain from Ashby to Brack (${c?.goods.map((x) => `${x.units} ${x.good} at ${x.price}`).join(', ')})`);
  // A glut in one spreads to its neighbour by the road, and eases sooner.
  mk.shift(b, k('grain'), 2);
  s.game.time = Math.floor(s.game.time / 86400) * 86400 + 3600;
  mk.run();
  s.game.time += 86400;
  mk.run();
  ok(mk.moved.has('Ashby') && mk.stock(a, k('grain')) > 1 && mk.stock(b, k('grain')) < 2.95 && mk.routes(b).some((x) => GOODS[x.k].id === 'grain' && !x.inward), `a glut of grain in Brack goes back down the road to Ashby (stock there ${mk.stock(a, k('grain')).toFixed(3)}, in Brack ${mk.stock(b, k('grain')).toFixed(2)})`);
  const shut = town('Shut', { nb: [[0, 10, 0, -1]] });
  mk.setMarkets([a, shut]);
  ok(mk.routes(shut).length === 0, 'nothing goes along a way shut by war');
  s.dispose();
}

console.log('\nprices elsewhere');
{
  const s = session(), mk = s.markets;
  const here = town('Here', { lon: 10, lat: 50 }), there = town('There', { lon: 10.5, lat: 50, f: F(1).map((x, i) => (i === k('salt') ? 2.4 : x)) }), far = town('Far', { lon: 30, lat: 50 });
  mk.setMarkets([here, there, far]);
  ok(mk.elsewhere(here).length === 0, 'knowing no other market, there is nowhere better to sell');
  const lines = mk.news(here, 10, 50, 3, 'trader1');
  ok(lines.length >= 1 && lines.every((l) => /There/.test(l)) && /salt fetches a good price in There/i.test(lines[0]) && /36 km east/.test(lines[0]), `a trader talks of prices near by, not far: "${lines[0] ?? ''}"`);
  mk.heard(lines[0]);
  const e = mk.elsewhere(here);
  ok(e.length === 1 && /Salt fetches 140% more in There, 36 km east \(heard today\)/.test(e[0].text), `heard of, it is reckoned on: "${e[0]?.text ?? ''}"`);
  mk.see(there);
  ok(!mk.known.get('There')!.heard && mk.elsewhere(here)[0].text.includes('seen today'), 'seen, it is known better');
  const d = mk.export();
  const s2 = session();
  s2.markets.setMarkets([here, there, far]);
  s2.markets.import(JSON.parse(JSON.stringify(d)));
  ok(s2.markets.elsewhere(here).length === 1, 'what is known of prices is kept in a save');
  s.dispose();
  s2.dispose();
}

// ---- E4: the realms' wars and peace, harvests, sickness and bandits ----
console.log('\nthe realms in play');
{
  const info = realmGraph(w);
  ok(info.realms.length > 20 && info.realms.every((r) => r.nb.every((b) => info.realms.find((x) => x.id === b)?.nb.includes(r.id))), `the realms of the land, each with its neighbours (${info.realms.length})`);
  ok(info.realms.some((r) => Object.values(r.rel).includes('rival')) && info.realms.some((r) => r.claims.length), 'their rivalries and claims');
  const s = session();
  s.markets.setMarkets(markets);
  s.realms.setRealms(info);
  ok(s.realms.wars.length === info.wars.length, `the wars going on at the start (${info.wars.length})`);
  // The harvests: mostly middling, some poor, now and then failed.
  const t1 = performance.now(), hs: number[] = [];
  for (let y = 0; y < 3; y++) {
    s.game.time = (y * 365 + 200) * 86400;
    for (const r of info.realms) hs.push(s.realms.harvest(r.id));
  }
  const share = (f: (h: number) => boolean) => hs.filter(f).length / hs.length;
  const mean = hs.reduce((a, b) => a + b, 0) / hs.length;
  ok(mean > 0.9 && mean < 1.1 && share((h) => h < 0.85) > 0.04 && share((h) => h < 0.85) < 0.35 && share((h) => h < 0.65) < 0.12 && share((h) => h > 1.12) > 0.03, `harvests from the weather: mean ${mean.toFixed(2)}, poor ${(share((h) => h < 0.85) * 100).toFixed(0)}%, failed ${(share((h) => h < 0.65) * 100).toFixed(0)}%, plentiful ${(share((h) => h > 1.12) * 100).toFixed(0)}% (${(performance.now() - t1).toFixed(0)} ms for ${hs.length})`);
  // Twenty years of the realms.
  s.game.time = 86400;
  s.realms.run();
  let begun = 0, ended = 0, peak = 0;
  const startWars = s.realms.wars.length;
  for (let m = 1; m <= 240; m++) {
    const before = new Set(s.realms.wars.map((x) => x.id));
    s.game.time += 30 * 86400;
    s.realms.run();
    const after = new Set(s.realms.wars.map((x) => x.id));
    for (const id of after) if (!before.has(id)) begun++;
    for (const id of before) if (!after.has(id)) ended++;
    peak = Math.max(peak, after.size);
  }
  ok(begun > 3 && ended > 3 && peak < info.realms.length / 3, `in twenty years wars begin (${begun}) and end (${ended}), at most ${peak} at once (${startWars} at the start)`);
  ok(s.realms.news.some((n) => /^War!/.test(n.text)) && s.realms.news.some((n) => /^Peace/.test(n.text)), `and are told: "${s.realms.news.find((n) => /^War!/.test(n.text))?.text}"`);
  const w0 = s.realms.wars[0];
  if (w0) {
    ok(s.realms.kind(w0.a[0], w0.d[0]) === 'war' && s.realms.atWar(w0.a[0]) && s.realms.enemies(w0.d[0]).includes(w0.a[0]), 'two realms at war are enemies');
    const ma = markets.find((m) => m.realm === w0.a[0] && m.nb.some((n) => markets[n[0]].realm === w0.d[0]));
    const nb = ma?.nb.find((n) => markets[n[0]].realm === w0.d[0]);
    if (ma && nb) ok(s.markets.cost(k('grain'), ma, nb) === null, 'the road between them is shut');
    const mw = markets.find((m) => m.realm === w0.a[0])!;
    ok(s.markets.mods(mw).f[k('tools')] > 1.2 && s.markets.condition(mw) < mw.cond && /war/.test(s.markets.summary(mw)), `at war, arms are dear and the condition falls ("${s.markets.summary(mw)}")`);
  }
  const d = JSON.parse(JSON.stringify(s.realms.export()));
  const s2 = session();
  s2.realms.import(d);
  s2.realms.setRealms(info);
  ok(s2.realms.wars.length === s.realms.wars.length && s2.realms.news.length === s.realms.news.length, 'the wars and the news are kept in a save, not taken again from the seed');
  // A failed harvest makes bread dear; the sickness, made things.
  const fed = (r: number) => s.realms.harvest(r) > 0.9 && !s.realms.atWar(r);
  const famine = info.realms.find((r) => s.realms.harvest(r.id) < 0.7 && !s.realms.atWar(r.id) && markets.some((m) => m.realm === r.id && m.nb.some((n) => markets[n[0]].realm !== r.id && fed(markets[n[0]].realm) && s.realms.kind(r.id, markets[n[0]].realm) !== 'war')));
  const mf = famine && markets.find((m) => m.realm === famine.id && !s.realms.atWar(m.realm));
  if (mf) ok(s.markets.mods(mf).f[k('grain')] > 1.3 && /harvest/.test(s.markets.summary(mf)), `where the harvest failed, grain is dear ("${s.markets.summary(mf)}")`);
  const town0 = markets.find((m) => m.realm >= 0 && !s.realms.atWar(m.realm))!;
  s.epidemics.outbreaks.set(`${town0.id}|plague`, { i: 0.04, r: 0, d: 0.02, since: 0 });
  s.game.time += 86400;
  ok(s.markets.mods(town0).f[k('cloth')] / s.markets.mods(town0).price > 1.3 && s.markets.condition(town0) < town0.cond - 20, 'in a town stricken by the plague, hands are short and made things dear');
  // A month of the markets with the world's events at work: the traders carry food to the hungry.
  const t2 = performance.now();
  for (let d = 0; d < 30; d++) {
    s.game.time += 86400;
    s.markets.run();
  }
  const perDay = (performance.now() - t2) / 30;
  const saved = JSON.stringify(s.markets.export()).length;
  ok(saved < 250000, `the world's markets moved are small to save (${s.markets.moved.size} markets moved, ${Math.round(saved / 1000)} kB)`);
  timing(ok, perDay < 120, `a day of the world's markets takes ${perDay.toFixed(0)} ms`);
  // The same day's trade reckoned in the worker, from a snapshot (worker/trade.ts), moves the stocks as the game's own does.
  {
    const mk = s.markets as unknown as { carry(): void; moved: Map<string, Float32Array> };
    const t3 = performance.now();
    const snap = s.markets.tradeSnapshot(1);
    const tSnap = performance.now() - t3;
    const before = new Map([...mk.moved].map(([id, v]) => [id, new Float32Array(v)]));
    const t4 = performance.now();
    const deltas = tradeDays(markets, snap);
    const tWorker = performance.now() - t4;
    mk.carry();
    let worst = 0, n = 0;
    const seen = new Set<number>();
    for (const [i, dv] of deltas) {
      seen.add(i);
      const id = markets[i].id, was = before.get(id), now = mk.moved.get(id)!;
      for (let k = 0; k < GOODS.length; k++) worst = Math.max(worst, Math.abs((now[k] - (was?.[k] ?? 1)) - dv[k]));
      n++;
    }
    for (const [id, v] of mk.moved) {
      const i = markets.findIndex((m) => m.id === id), was = before.get(id);
      if (seen.has(i) || i < 0) continue;
      for (let k = 0; k < GOODS.length; k++) worst = Math.max(worst, Math.abs(v[k] - (was?.[k] ?? 1)));
    }
    ok(n > 100 && worst < 1e-6, `a day's trade reckoned in the worker from a snapshot moves the same stocks as in the game (${n} markets, the most apart ${worst.toExponential(1)})`);
    timing(ok, tSnap < 40, `the snapshot for the worker takes ${tSnap.toFixed(0)} ms on the game's thread, the worker's day ${tWorker.toFixed(0)} ms`);
  }
  if (mf) {
    const border = markets.filter((m) => m.realm === famine!.id && m.nb.some((n) => markets[n[0]].realm !== famine!.id && fed(markets[n[0]].realm)));
    ok(border.length > 0 && border.some((m) => s.markets.stock(m, k('grain')) > 1.02 || s.markets.stock(m, k('rice')) > 1.02 || s.markets.stock(m, k('maize')) > 1.02), `grain is carried into the hungry realm across its borders (${border.length} border markets)`);
  }
  // Bandits on the roads now and then, and talked of.
  let infested = 0, ways = 0;
  markets.forEach((m, i) => m.nb.forEach((n) => {
    if (n[2] || n[0] < i) return;
    ways++;
    if (s.markets.bandits(i, n[0])) infested++;
  }));
  ok(infested > 0 && infested < ways * 0.1, `bandits on a few of the roads this month (${infested} of ${ways})`);
  s.dispose();
  s2.dispose();
}

// The harvests reckoned in the worker (worker/trade.ts): every realm's at once, off the game's thread, the same as the game's own.
{
  const info = realmGraph(w), s = session(), s2 = session();
  s.realms.setRealms(info);
  (s2.world as { harvests?: SessionWorld['harvests'] }).harvests = async (seed, day, doy) => harvestsAt(seed, info.realms, day, doy);
  s2.realms.setRealms(info);
  s2.game.time = s.game.time;
  const r0 = info.realms[0], mine = s.realms.harvest(r0.id), asked = s2.realms.harvest(r0.id);
  await new Promise((r) => setTimeout(r, 0));
  ok(asked === 1 && s2.realms.harvest(r0.id) === mine && info.realms.every((r) => s2.realms.harvest(r.id) === s.realms.harvest(r.id)), `asked of the worker, the realms' harvests come back the same (${r0.name}: ${mine}), the last known holding meanwhile`);
  s.dispose();
  s2.dispose();
}

// ---- E5: the realms' coin ----
console.log('\nthe purse');
{
  const fine: Record<string, number> = { r1: 1, r2: 1 };
  let here = 'r1';
  const inv = new Inventory({ copper: 30, items: [], animals: [] });
  inv.coinage = { here: () => here, rate: (m) => (m === '?' || m === here ? 1 : (0.9 * (fine[m] ?? 1)) / (fine[here] ?? 1)) };
  ok(new Inventory({ copper: 5, purse: { r1: 5 }, items: [], animals: [] }).money() === 10, 'an inventory given no coinage takes every coin at its face');
  inv.mintLoose();
  ok(inv.d.copper === 0 && inv.d.purse?.r1 === 30, 'coin of no realm is minted as the coin of the realm one is in');
  inv.earn(70);
  inv.earn(50, 'r2');
  ok(inv.money() === 145 && inv.coins().length === 2, `foreign coin is taken at a tenth off (${inv.money()} for 100 and 50 foreign)`);
  ok(inv.pay(120) && inv.d.purse?.r1 === undefined && inv.d.purse?.r2 === 27 && inv.money() === 24, `paying, the coin of the place goes first, then foreign (${JSON.stringify(inv.d.purse)})`);
  here = 'r2';
  ok(inv.money() === 27, 'over the border, that foreign coin is the coin of the place');
  fine.r2 = 0.8;
  here = 'r1';
  ok(inv.money() === Math.floor(27 * 0.72), `a coin thinned in war is taken for less abroad (${inv.money()})`);
  const before = inv.money();
  ok(inv.lose(10) === 10 && inv.money() <= before - 9 && inv.loseAll() > 0 && inv.money() === 0, 'robbed of some, and of all');
  ok(moneyText(3471, 2) === '347 silver and 1 copper' && moneyText(3471) === '3 platinum, 4 gold, 7 silver and 1 copper', 'a poor realm\'s coin is told in silver and copper alone');
  const back = Inventory.fromJSON(JSON.parse(JSON.stringify(new Inventory({ copper: 5, purse: { r1: 7 }, items: [], animals: [] }).toJSON())));
  ok(back.d.purse?.r1 === 7 && back.d.copper === 5, 'the purse is kept in a save');
}

console.log('\ncoin in play');
{
  const info = realmGraph(w);
  const s = session();
  s.markets.setMarkets(markets);
  s.realms.setRealms(info);
  const m = markets.find((x) => x.tier === 'city' && x.realm >= 0)!;
  s.game.hud.town = { id: m.id, name: m.name, tier: m.tier } as never;
  const mint = `r${m.realm}`;
  s.coins.run();
  ok(s.coins.here() === mint && s.player!.need(Inventory).coinage === s.coins, `in ${m.name}, the coin of the place is ${s.coins.name(mint)}`);
  const other = info.realms.find((r) => r.id !== m.realm)!, om = `r${other.id}`;
  const vs = s.realms.worthOf(other.id) / s.realms.worthOf(m.realm);
  ok(s.coins.rate(mint) === 1 && s.coins.rate(om) < vs * 0.96 && Math.abs(s.coins.changeRate(om) - 0.97 * vs) < 1e-9, `a hundred ${s.coins.name(om)} are worth ${Math.round(vs * 100)} here: ${Math.round(s.coins.rate(om) * 100)} to a seller, ${Math.round(s.coins.changeRate(om) * 100)} from a city's money changer`);
  const inv = s.player!.need(Inventory);
  inv.loseAll();
  inv.d.purse = { [om]: 1000 };
  s.coins.run();
  const got = s.coins.change(inv, om);
  ok(got === Math.floor(970 * vs) && inv.coins().find((c) => c.mint === mint)?.n === got && !inv.coins().some((c) => c.mint === om), `changed at the money changer: 1000 foreign for ${got}`);
  ok(info.realms.every((r) => !!r.coin) && info.realms.some((r) => s.coins.poor(`r${r.id}`)) && info.realms.some((r) => !s.coins.poor(`r${r.id}`)), 'each realm names its coin; the poor ones mint only copper and silver');
  // A realm at war thins its coin, month by month: abroad it is taken for less, and at home prices rise.
  const war = { id: 'wt', name: 'a test war', a: [other.id], d: [m.realm], since: s.game.time };
  for (let k = 0; k < 24; k++) {
    // (Kept going for the test, though it might have ended.)
    if (!s.realms.wars.includes(war)) s.realms.wars.push(war);
    s.game.time += 30 * 86400;
    s.realms.run();
  }
  const f = s.realms.fineOf(m.realm);
  ok(f < 0.9 && f >= 0.6 && s.realms.news.some((n) => /thinned its coin/.test(n.text)), `two years at war, its coin holds ${Math.round(f * 100)} parts of its silver, and it is told`);
  ok(s.markets.mods(m).price > 1.05 && /thinned coin/.test(s.markets.summary(m)), `prices rise at home ("${s.markets.summary(m)}")`);
  // Prices kept in mind and talked of are reckoned in silver: a thinned coin does not make its market look dear.
  s.markets.see(m);
  const kn = s.markets.known.get(m.id)!, gk = k('salt');
  ok(Math.abs(kn.f[gk] - Math.round((s.markets.goodFactor(m, gk) / s.markets.mods(m).price) * 100) / 100) < 1e-9 && kn.f[gk] < s.markets.goodFactor(m, gk), `prices seen are kept in silver (salt ${kn.f[gk]}, ${s.markets.goodFactor(m, gk).toFixed(2)} in its thinned coin)`);
  s.realms.wars = s.realms.wars.filter((x) => x.id !== 'wt');
  for (let k = 0; k < 60; k++) {
    s.game.time += 30 * 86400;
    s.realms.run();
  }
  ok(s.realms.fineOf(m.realm) > f, 'at peace it is made good again, slowly');
  const d = JSON.parse(JSON.stringify(s.realms.export()));
  const s2 = session();
  s2.realms.import(d);
  ok(s2.realms.fineOf(m.realm) === s.realms.fineOf(m.realm), 'a realm\'s coin is kept in a save as it stands');
  s.dispose();
  s2.dispose();
}
{
  // Barter where coin is scarce: a village.
  const s = session(), [lon, lat] = s.travel.party();
  s.markets.setMarkets([town('Near', { lon, lat })]);
  s.realms.setRealms({ year: 1000, realms: [], wars: [] });
  s.game.hud.town = null as never;
  s.game.hud.settlement = { id: 'vill', name: 'Hob', tier: 'village' };
  ok(s.coins.scarce() && s.markets.barterCoin(s.markets.here()) < 100, 'in a village coin is scarce: a seller has little to pay out in a day');
  const b = s.markets.barterAt('stall1');
  b.credit = 20;
  ok(s.markets.barterAt('stall1').credit === 20, 'what they owe in trade is kept through the day');
  s.game.time += 86400;
  ok(s.markets.barterAt('stall1').credit === 0, 'and not past it');
  // Saved: today's barter, the day's checks at each place, and the day's work, so a reload does not undo them.
  s.markets.barterAt('stall2').paid = 25;
  s.dealings.set(s.game.time, 'stall2', 'trading', 'fumble');
  s.earning.work(jobFor('farmer', false)!, 4, 'person:keep', 'Keep');
  const snap = JSON.parse(JSON.stringify(s.snapshot()));
  const back = session();
  back.game.time = s.game.time;
  back.markets.import(snap.economy.markets);
  back.dealings.import(snap.economy.dealings);
  back.earning.import(snap.economy.earning);
  ok(back.markets.barterAt('stall2').paid === 25 && back.dealings.get(s.game.time, 'stall2', 'trading') === 'fumble' && back.earning.hasWorked('person:keep'), 'today\'s barter, haggling and work are kept in a save: a reload rolls none of them again');
  back.game.time += 86400;
  ok(back.dealings.get(back.game.time, 'stall2', 'trading') === undefined && !back.earning.hasWorked('person:keep') && back.markets.barterAt('stall2').paid === 0, 'and the next day they are fresh');
  back.dispose();
  // Out in the country: the nearest town's market (its realm and coin), not a market of its own.
  s.game.hud.settlement = null as never;
  const n0 = (s.markets as unknown as { byId: Map<string, unknown> }).byId.size;
  for (let i = 0; i < 20; i++) {
    s.travel.party = () => [lon + i * 0.06, lat] as [number, number];
    s.markets.here();
  }
  ok(s.markets.here()?.id === undefined || (s.markets as unknown as { byId: Map<string, unknown> }).byId.size === n0, 'walking about the open country makes no markets of its own');
  s.travel.party = () => [lon + 0.01, lat] as [number, number];
  ok(s.markets.here()?.id === 'Near' && !s.coins.scarce(), 'near a town, out in the country, its market is the one about: no barter');
  s.dispose();
}
{
  // Where no realm's coin is the coin of the place, every coin goes at its face.
  const s = session(), [lon, lat] = s.travel.party();
  s.markets.setMarkets([town('Far', { lon: lon + 30, lat })]);
  s.realms.setRealms({ year: 1000, realms: [], wars: [] });
  s.game.hud.town = null as never;
  s.game.hud.settlement = null as never;
  s.coins.run();
  const inv = s.player!.need(Inventory);
  inv.loseAll();
  inv.d.purse = { r5: 100 };
  ok(s.coins.here() === '?' && s.coins.rate('r5') === 1 && inv.money() === 100, 'in the wilds, far from any realm\'s market, a realm\'s coin goes at its face');
  s.dispose();
}

// ---- The stall's prices (screens/shop.ts, game/economy/stall-prices.ts) ----
console.log('\nthe stall');
{
  const grades = ['fine', 'success', 'near', 'fail', 'fumble'] as const;
  // Bought and sold again at once at one stall, a trade good always loses, at any haggling and any price there.
  let worst = -Infinity, at = '';
  for (const u of TRADE_UNITS) {
    const id = tradeId(u.good), v = ITEM.get(id)!.value;
    for (const f of [0.45, 0.8, 1, 1.3, 2.8]) for (const gb of grades) for (const gs of grades) {
      const gain = offerPrice(v, id, gs, f) - askPrice(v, id, gb, f);
      if (gain > worst) {
        worst = gain;
        at = `${u.name}, bought at ${gb}, sold at ${gs}, price ${f}`;
      }
    }
  }
  ok(worst < 0, `a trade good bought and sold again at once always loses (the nearest: ${worst} copper, ${at})`);
  ok(grades.every((g) => TRADE_SELL[g] < TRADE_BUY[g]) && grades.every((g, i) => !i || (TRADE_BUY[g] >= TRADE_BUY[grades[i - 1]] && TRADE_SELL[g] <= TRADE_SELL[grades[i - 1]])), 'better haggling asks less and gives more, and what a stall gives is always below what it asks');
  // The same, through the market: thirty sacks bought, then sold back, at a small town's stall.
  const s = session(), mk = s.markets, t = town('Stall', { pop: 1500 });
  mk.setMarkets([t]);
  const grain = ITEM.get(tradeId('grain'))!;
  let paid = 0, got = 0;
  for (let i = 0; i < 30; i++) {
    paid += askPrice(grain.value, grain.id, 'fine', mk.itemFactor(grain, t).factor);
    mk.trade(grain, 1, t, false);
  }
  const drained = mk.goodFactor(t, k('grain'));
  for (let i = 0; i < 30; i++) {
    mk.trade(grain, 1, t, true);
    got += offerPrice(grain.value, grain.id, 'fine', mk.itemFactor(grain, t).factor);
  }
  ok(got < paid && drained > 1.02, `thirty sacks of grain bought (the price rising to ${drained.toFixed(2)}) and sold back at the same stall: ${paid} paid, ${got} got back`);
  // Things used fetch a third to a half of their worth.
  ok(offerPrice(100, 'sword', 'fine', 1) === 55 && askPrice(100, 'sword', 'near', 1) === 100, 'a sword worth 100 is asked at 100, and fetches 55 at the best');
  // A thing's own weight moves the stock, not its kind's: a big carcass more than a small one.
  const fish = ITEM.get('fish_trout')!;
  const a = session().markets, b2 = session().markets, ta = town('A'), tb = town('B');
  a.setMarkets([ta]);
  b2.setMarkets([tb]);
  a.trade(fish, 1, ta, true, 0.3);
  b2.trade(fish, 1, tb, true, 3);
  ok(b2.stock(tb, k('fish')) - 1 > (a.stock(ta, k('fish')) - 1) * 5, 'a fish of three kilograms sold adds ten times what one of 300 grams does');
  ok(itemGood(ITEM.get('fishing_rod')!)?.good === 'timber' && itemGood(ITEM.get('prayer_beads')!)?.good === 'timber' && itemGood(ITEM.get('roast_trout')!)?.good === 'fish' && itemGood(ITEM.get('pelt_cattle')!)?.good === 'cattle', 'a fishing rod and prayer beads are wood; a roast trout is fish; a cow\'s pelt is a hide');
  s.dispose();
}

// ---- E6: earning ----
console.log('\nearning');
{
  ok(jobsAt('dock').some((j) => j.skill === 'athletics') && jobsAt('shop', 'smithy').map((j) => j.id).join() === 'bellows,smith' && jobsAt('civic', 'hospital')[0]?.skill === 'medicine', 'work at the docks, a smithy, the hospital');
  ok(jobFor('farmer', true)!.wage > jobFor('farmer', false)!.wage && jobFor('fisherman', false)?.skill === 'fishing' && jobFor('baker', false) === null, 'a farmer pays more at the harvest; a baker\'s work is at the bakery');
  const s = session(), a = s.player!, inv = a.need(Inventory), sk = a.need(Skills);
  const scribe = jobsAt('market').find((j) => j.id === 'scribe')!, smith = jobsAt('shop', 'smithy').find((j) => j.id === 'smith')!, dock = jobsAt('dock')[0];
  ok((sk.literate() ? whyNot(a, scribe) === null : /read/.test(whyNot(a, scribe) ?? '')) && (sk.level('smithing') >= 10 || /knows the work/.test(whyNot(a, smith) ?? '')), 'writing work needs letters; a smith wants one who knows the anvil');
  const t0 = s.game.time, m0 = inv.money(), lvl0 = sk.level('athletics');
  const r = s.earning.work(dock, 8, 'docks|dock', undefined);
  ok(!!r && s.game.time - t0 === 8 * 3600 && inv.money() - m0 === r.pay && r.pay >= Math.round(dock.wage * GRADE_PAY.fumble) - 1 && r.pay <= Math.round(dock.wage * 1.4), `a day at the docks: ${r?.text}`);
  ok(sk.level('athletics') > lvl0, `and the work teaches (athletics ${lvl0.toFixed(2)} to ${sk.level('athletics').toFixed(2)})`);
  ok(s.earning.work(dock, 4, 'docks|dock') === null && s.earning.hasWorked('docks|dock'), 'once a day at each place');
  ok(s.earning.wage(dock, 4) * 2 === s.earning.wage(dock, 8) || Math.abs(s.earning.wage(dock, 4) * 2 - s.earning.wage(dock, 8)) <= 1, 'half a day, half the pay');
  // Where coin is scarce, half in food.
  const [lon, lat] = s.travel.party();
  s.markets.setMarkets([town('Near', { lon, lat, cond: 50 })]);
  s.realms.setRealms({ year: 1000, realms: [], wars: [] });
  s.game.hud.town = null as never;
  s.game.hud.settlement = { id: 'vill2', name: 'Hob', tier: 'village' };
  const farm = jobFor('farmer', true)!, breads0 = inv.d.items.filter((i) => i.def === 'bread').reduce((t, i) => t + i.qty, 0);
  const rf = s.earning.work(farm, 8, 'person:f1', 'Old Tam');
  const breads = inv.d.items.filter((i) => i.def === 'bread').reduce((t, i) => t + i.qty, 0) + s.game.ground.at(s.game.px, s.game.py).filter((i) => i.def === 'bread').length;
  ok(!!rf && breads > breads0 && /loaves of bread/.test(rf.text), `in a village, the harvest pays half in bread: ${rf?.text}`);
  s.dispose();
}

// ---- L2 and H1: who moves into the empty places, the dead's toll, the murrain ----
console.log('\nthe times, the dead and the herds');
{
  const info = realmGraph(w);
  const s = session();
  s.markets.setMarkets(markets);
  s.realms.setRealms(info);
  s.realms.wars = [];
  // A town at peace, with a realm about it that is not a rival.
  const m = markets.find((x) => x.tier === 'town' && x.realm >= 0 && x.nb.length && x.cond >= 40 && s.realms.harvest(x.realm) >= 0.8 && !x.nb.some((n) => markets[n[0]].realm !== x.realm))!;
  s.game.hud.town = { id: m.id, name: m.name, tier: m.tier } as never;
  const calm = s.residents.times();
  ok(calm.more === 0 && !calm.weight.deserters && !calm.weight.smugglers, `in quiet times, no more folk on the move than usual (${m.name})`);
  const foe = info.realms.find((r) => r.id !== m.realm)!;
  s.realms.wars.push({ id: 'wl', name: 'a war', a: [foe.id], d: [m.realm], since: s.game.time });
  const war = s.residents.times();
  ok(war.weight.deserters >= 4 && war.more >= 15, 'in a war, deserters take the empty places, and more folk take them');
  s.realms.wars = [];
  s.realms.rel.set(m.realm < foe.id ? `${m.realm}|${foe.id}` : `${foe.id}|${m.realm}`, { kind: 'truce', since: s.game.time });
  ok(s.residents.times().weight.deserters === 2.5, 'after one, deserters still');
  // The dead of a great sickness: hands short, wages up, for three years.
  s.epidemics.setTowns([{ id: m.id, name: m.name, tier: m.tier, pop: m.pop, lon: m.lon, lat: m.lat, san: 50, nb: [] }]);
  const lab0 = s.markets.labour(m), wage0 = s.earning.wage(jobsAt('dock')[0], 8);
  s.epidemics.outbreaks.set(`${m.id}|plague`, { i: 0, r: 0.3, d: 0.1, since: s.game.time - 200 * 86400 });
  s.game.time = (Math.floor(s.game.time / 86400) + 1) * 86400 + 3600;
  s.epidemics.run();
  ok(!s.epidemics.outbreaks.has(`${m.id}|plague`) && Math.abs(s.epidemics.lossIn(m.id) - 0.1) < 0.002, 'the plague passes; its dead are remembered');
  ok(s.markets.labour(m) > lab0 * 1.25 && s.earning.wage(jobsAt('dock')[0], 8) > wage0 && /dead of the sickness/.test(s.markets.summary(m)), `hands are short: work pays more (${wage0} to ${s.earning.wage(jobsAt('dock')[0], 8)} a day at the docks)`);
  s.game.time += 2 * 365 * 86400;
  ok(s.epidemics.lossIn(m.id) < 0.04 && s.epidemics.lossIn(m.id) > 0, 'less as the years go by');
  const d = s.epidemics.export();
  ok(!!d.losses?.[m.id], 'kept in a save');
  // The murrain: the herds thinned, meat and hides dear.
  s.realms.murrain.set(m.realm, { since: s.game.time, until: s.game.time + 200 * 86400 });
  const herd = { id: 'kept1', species: 'cattle', members: Array.from({ length: 10 }, (_, i) => ({ x: i, y: 0, z: null })), home: { x: 0, y: 0, r: 8 }, water: null };
  const thin = s.realms.thinHerds([herd as never]);
  ok(thin.length === 1 && thin[0].members.length < 9 && thin[0].members.length > 1, `a murrain thins the herds (${thin[0]?.members.length} of 10 cattle left)`);
  s.game.time += 86400;
  ok(s.markets.mods(m).f[k('cattle')] / s.markets.mods(m).price >= 1.69 && s.realms.talk(m.lon, m.lat).some((t) => /murrain/.test(t)), 'meat and hides are dear, and it is talked of');
  // Murrains come and go over the years.
  s.realms.murrain.clear();
  let began = 0;
  for (let mo = 0; mo < 120; mo++) {
    const had = s.realms.murrain.size;
    s.game.time += 30 * 86400;
    s.realms.run();
    if (s.realms.murrain.size > had) began++;
  }
  ok(began > 0 && s.realms.news.some((n) => /murrain is on the cattle/.test(n.text)) && s.realms.murrain.size < info.realms.length * 0.15, `in ten years, murrains break out (in ${began} months) and are told; at the end ${s.realms.murrain.size} of ${info.realms.length} realms have one`);
  s.dispose();
}

console.log(failures ? `\n${failures} failed` : '\nall economy tests passed');
process.exit(failures ? 1 : 0);
