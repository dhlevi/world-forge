/**
 * What the realms' wars leave (docs/design/armies.md, stage A2; game/war/aftermath.ts): a besieged town's gates barred, and the ways through
 * them; houses burnt in a town sacked and in the villages about one besieged, and built up again, or not; the people gone from them; those the
 * wanderer knows, settled elsewhere with the same mind; soldiers and refugees about the towns; and saving.
 */
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { TILE_M } from '@worldforge/core/local/chunk';
import { GOODS } from '../src/actors/data/goods';
import { Inventory } from '../src/actors/items/inventory';
import { checkSave } from '../src/game/migrate';
import * as W from '../src/rules/war';
import type { ChunkData, MarketNode, RealmNode, TieFolk } from '../src/worker/protocol';
import { finish, flatSession, FX, FY, logText, ok, person, townAt } from './harness';

const DAY = 86400;
console.log('the numbers');
ok(W.ill(0, 100) === 1 && W.ill(50, 100) === 0.5 && W.ill(200, 100) === 0, 'a place is made good a little at a time');

/** A wall running north and south six tiles east of the wanderer, with a gate in it, and forty small houses in rows to the south-west. */
const WX = FX + 6, homes = Array.from({ length: 40 }, (_, i) => ({ id: `c1/${i}`, x0: FX - 40 + (i % 8) * 5, y0: FY + 8 + Math.floor(i / 8) * 5 }));
const cells: [number, number, string][] = [];
for (let y = FY - 30; y <= FY + 30; y++) cells.push([WX, y, Math.abs(y - FY) <= 1 ? 'gate_open' : 'town_wall']);
for (const h of homes) for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (!x || !y || x === 3 || y === 3) cells.push([h.x0 + x, h.y0 + y, x === 1 && y === 3 ? 'door' : 'wall_stone']);
const floors = new Set(homes.flatMap((h) => [[1, 1], [2, 1], [1, 2], [2, 2]].map(([x, y]) => `${h.x0 + x},${h.y0 + y}`)));
const roofs = (cx: number, cy: number, c: ChunkData): void => void (c.roofs = homes.filter((h) => Math.floor(h.x0 / 64) <= cx && Math.floor((h.x0 + 3) / 64) >= cx && Math.floor(h.y0 / 64) <= cy && Math.floor((h.y0 + 3) / 64) >= cy)
  .map((h) => ({ id: h.id, x0: h.x0, y0: h.y0, w: 4, h: 4, cover: new Uint8Array(16).fill(1), floorM: 30, heightM: 4, storeys: 1, shape: 'gable', material: 'thatch' })) as unknown as ChunkData['roofs']);

let placedWith: TieFolk[] = [];
const land = async (save?: unknown) => {
  const s = await flatSession({
    at: [FX, FY], around: 2, sites: [townAt(FX, FY)], objects: cells, chunk: roofs, ground: (x: number, y: number) => (x === WX && Math.abs(y - FY) <= 1 ? 'flagstones' : floors.has(`${x},${y}`) ? 'floor_boards' : 'grass'),
    people: [person('Oda', 'baker', [FX - 2, FY])], ...(save ? { save } : {}),
    world: {
      wallsAt: async (_: string, lon: number) => ({ walled: true, inside: s ? lon < s.travel.frame.toLL([(WX + 0.5) * TILE_M, 0])[0] : true }),
      resident: async (id: string) => ({ name: 'Joan Reed', given: 'Joan', female: true, age: 44, trade: 'weaver', look: { kind: 'human', skin: '#d0a080', hair: '#222222', hairStyle: 'long', beard: 'none', cloth: ['#aa0000', '#00aa00', '#0000aa'] }, id }),
      ties: async (l: TieFolk[]) => ((placedWith = l), l.map((t) => ({ key: t.key, name: t.name ?? 'someone', given: t.given ?? 'someone', trade: t.trade ?? 'weaver', siteId: t.siteId, siteName: t.siteId === 'a2' ? 'Ashby' : 'Onson', household: 'h', lon: 1, lat: 2 }))),
      requestArea: async (b: { west: number; east: number; south: number; north: number }) => ({ roads: [], places: Array.from({ length: 12 }, (_, i) => ({ id: `v${i}`, name: `Wick ${i}`, tier: 'village', lon: (b.west + b.east) / 2 + 0.03 + i * 0.002, lat: (b.south + b.north) / 2 + 0.03 })) }),
    } as never,
  } as never);
  const [lon, lat] = s.travel.party();
  const node = (id: string, name: string, x: number, realm: number, pop: number, nb: [number, number][]): MarketNode => ({ id, name, tier: 'town', pop, lon: lon + x, lat, realm, cond: 60, f: GOODS.map(() => 1), food: 1, nb: nb.map(([i, km]) => [i, km, 0, 0]) });
  s.markets.setMarkets([node('a2', 'Ashby', -0.4, 1, 3000, [[1, 44]]), node('c1', 'Onson', 0, 1, 2500, [[0, 44], [2, 44]]), node('b1', 'Birkby', 0.4, 2, 2500, [[1, 44]])]);
  const realm = (id: number, name: string, nb: number[]): RealmNode => ({ id, name, lon, lat, people: 400000, wealth: id, clim: { warm: 18, cold: 4, precipSummer: 60, precipWinter: 60, windU: 0, windV: 0 }, nb, rel: {}, claims: [], coin: 'crowns' });
  (s.realms as unknown as { harvest: () => number }).harvest = () => 1;
  s.realms.setRealms({ year: 1200, realms: [realm(1, 'Kingdom of Ash', [2]), realm(2, 'Kingdom of Birch', [1])], wars: [] });
  s.campaigns.run();
  s.events.nextAt = 1e15;
  return s;
};
let s = await land();
const wait = () => new Promise((r) => setTimeout(r, 20));
const at = (x: number, y: number) => OBJECT_TILES[s.map.object(x, y)].name;
const g = () => s.game;

console.log('a siege');
s.campaigns.trial('war');
s.aftermath.turn();
ok(at(WX, FY) === 'gate_open', 'open while there is no army before it');
s.campaigns.trial('siege');
s.aftermath.turn();
await wait();
ok(at(WX, FY) === 'gate_barred' && at(WX, FY + 1) === 'gate_barred' && at(WX, FY + 5) === 'town_wall', 'an army before it, and its gates are barred');
ok(/barred, with an army/.test(s.aftermath.shutIn() ?? ''), s.aftermath.shutIn() ?? 'free to go');
s.toTravel();
ok(s.state.mode === 'local' && /nobody goes out/.test(logText(s)), 'nor is the road to be taken from within');
g().px = WX - 1;
ok(!g().toggle(WX, FY, true) && at(WX, FY) === 'gate_barred' && /over the wall/.test(logText(s)), 'it is not to be opened by hand');
{
  const acts = s.aftermath.actions(WX, FY), inv = s.player!.need(Inventory);
  ok(acts.some((a) => a.id === 'siege:call' && !a.why) && acts.every((a) => a.id !== 'siege:food'), acts.map((a) => a.label).join('; '));
  inv.earn(500);
  const had = inv.money();
  s.aftermath.act('siege:coin', WX, FY);
  ok(g().px > WX && inv.money() < had && !s.aftermath.within('c1') && /The lines of .* are all about Onson/.test(s.aftermath.shutIn() ?? ''), 'let out for a consideration, on the far side of it; and the lines are still about it');
  const back = s.aftermath.actions(WX, FY);
  ok(back.some((a) => a.id === 'siege:food'), `and in again: ${back.map((a) => a.label).join('; ')}`);
  let tries = 0;
  while (g().px > WX && tries++ < 60) {
    s.aftermath.d.refused = undefined;
    s.aftermath.act('siege:call', WX, FY);
  }
  ok(g().px < WX, `talked in, at the ${tries}. asking`);
}

console.log('a sack');
{
  // Two they know: one of the town, liked; and one with whom the wanderer has only passed the time of day.
  const o = s.people.opinions;
  o.add('c1/7#0#0', 'Joan Reed', 'mended the roof', 40, g().time, 365);
  o.add('c1/8#0#0', 'Hob', 'said good day', 2, g().time, 365);
  ok(s.aftermath.known('c1').some((k) => k.id === 'c1/7#0#0') && !s.aftermath.known('c1').some((k) => k.id === 'c1/8#0#0'), 'who is known in it, and who is not');
  const before = s.map.roofs.size;
  for (let i = 0; i < 12 && !s.aftermath.d.uprooted.length; i++) {
    if (i) g().time += DAY;
    s.aftermath.uproot('c1', 'Onson', ...s.travel.party());
  }
  s.campaigns.trial('sack');
  s.aftermath.turn();
  await wait();
  const burnt = homes.filter((h) => !s.map.roofs.has(h.id));
  ok(at(WX, FY) === 'gate_open', 'its gates open again');
  ok(before === 40 && burnt.length > 3 && burnt.length < 25, `${burnt.length} of forty houses burnt`);
  const h = burnt[0], in1 = [[1, 1], [2, 1], [1, 2], [2, 2]].map(([x, y]) => GROUND_TILES[s.map.ground(h.x0 + x, h.y0 + y)].name);
  ok(in1.includes('burnt_ground') && !homes.filter((q) => s.map.roofs.has(q.id)).some((q) => GROUND_TILES[s.map.ground(q.x0 + 1, q.y0 + 1)].name === 'burnt_ground'), 'their floors black, and nobody else\'s');
  ok(Array.from({ length: 12 }, (_, i) => at(h.x0 + (i % 4), h.y0 + Math.floor(i / 4))).some((n) => n === 'ruin_wall' || n === 'rubble') && ![0, 1, 2, 3].some((x) => at(h.x0 + x, h.y0) === 'wall_stone'), 'their walls broken');
  ok(burnt.every((q) => s.aftermath.fled(`${q.id}#0#0`)) && homes.some((q) => !s.aftermath.fled(`${q.id}#0#0`)), 'nobody lives in them; and somebody still lives in the rest');
  ok(/was sacked/.test(logText(s)), 'and it is told');
  // A year on, fewer; three years on, none.
  const x0 = s.aftermath.struck('c1')!.share;
  g().time += 400 * DAY;
  const x1 = s.aftermath.struck('c1')!.share;
  g().time += 400 * DAY;
  ok(x1 < x0 && s.aftermath.struck('c1') === null, 'built up again, a little at a time');
  g().time -= 800 * DAY;
}

console.log('those one knows');
{
  const u = s.aftermath.d.uprooted.find((x) => x.was === 'c1/7#0#0')!;
  ok(!!u && u.to.id === 'a2' && u.arrives > g().time, `${u?.name} sets out for ${u?.to.name}, ${Math.round((u.arrives - g().time) / DAY)} days off`);
  ok(s.aftermath.fled('c1/7#0#0'), 'and is not at home');
  g().time = u.arrives + 60;
  s.aftermath.tick();
  await wait();
  const p = placedWith.find((t) => t.key === u.id);
  ok(p?.siteId === 'a2' && p.trade === 'weaver' && p.look?.cloth === '#aa0000', 'settled there, in the same trade and with the same face');
  ok(s.people.opinions.of(u.id, g().time) > 20 && !s.people.opinions.ids().includes('c1/7#0#0'), 'and thinks of the wanderer as before');
  g().time += 4 * DAY;
  s.aftermath.tick();
  ok(/letter for you/.test(logText(s)) && !!s.whereabouts.of(u.id), 'she writes, and may be found');
  ok(s.aftermath.lines().some((l) => /Joan Reed, of Onson: at Ashby now/.test(l)), s.aftermath.lines().join(' '));
  const d = JSON.parse(JSON.stringify(s.aftermath.export()));
  ok(!checkSave({ aftermath: d } as never).some((x) => /driven out/.test(x)) && checkSave({ aftermath: { uprooted: [{}] } } as never).some((x) => /driven out/.test(x)), 'saved, and a damaged save known for one');
  s.aftermath.import(d);
  ok(s.life.folk().some((t) => t.key === u.id && t.siteId === 'a2'), 'and still there when the game is taken up again');
}

console.log('the villages, and the road');
{
  s = await land();
  const [lon, lat] = s.travel.party();
  await s.quests.prepare('c1', lon, lat);
  s.campaigns.d.raids.c1 = [{ t: g().time, by: 2 }];
  const vs = s.quests.countryOf('c1')!.towns, hit = vs.filter((v) => s.aftermath.struck(v.id, v));
  ok(hit.length > 0 && hit.length < vs.length, `${hit.length} of ${vs.length} villages burnt`);
  ok(s.aftermath.marks().length === hit.length && s.aftermath.marks().every((m) => /burnt by the Kingdom of Birch/.test(m.note)), s.aftermath.marks()[0].note);
  let left = 0, whole = 0;
  for (let i = 0; i < 400; i++) {
    const x = s.aftermath.struck(`w${i}`, { lon, lat });
    if (!x) whole++;
    else if (x.left) left++;
  }
  g().time += 1000 * DAY;
  const after = Array.from({ length: 400 }, (_, i) => s.aftermath.struck(`w${i}`, { lon, lat })).filter((x) => x);
  ok(whole > 200 && left > 15 && after.length === left && after.every((x) => x!.left), `of four hundred, ${400 - whole} burnt; three years on, all lived in again but ${left}`);
  g().time -= 1000 * DAY;
  ok(s.aftermath.flight()?.name === 'Onson' && s.events.candidates('road').some(([k]) => k === 'refugees'), 'and there are people on the roads');
}

console.log('folk about');
{
  s = await land();
  s.campaigns.trial('war');
  s.campaigns.trial('siege');
  s.campaigns.trial('fall');
  s.aftermath.turn();
  const men = s.aftermath.people();
  ok(men.length === 5 && men.every((p) => p.trade === 'soldier') && [...s.people.everyone()].some((r) => r.p.trade === 'soldier'), 'a new lord\'s soldiers in the market place');
  g().time += 200 * DAY;
  ok(s.aftermath.people().length === 0, 'and gone, half a year on');
  // A village's people, or a town's, where the war is not: nobody.
  s = await land();
  s.aftermath.turn();
  ok(s.aftermath.people().length === 0 && s.aftermath.flight() === null && s.aftermath.marks().length === 0 && !s.aftermath.fled('c1/3#0#0'), 'and nothing of it in a land at peace');
}
finish('What the wars leave');
