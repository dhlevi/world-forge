/** Surveying, and maps drawn, opened, sold and given (docs/design/navigation.md, Making maps; actors/items/charts.ts, game/travel/survey.ts). */
import { Skills } from '../src/actors/components/index';
import { answers, chartWorth, countCells, drawTrue, MAP_KINDS, MAPS, packCells, STALE, surveySlow, surveyTrue, unpackCells, type Chart } from '../src/actors/items/charts';
import { Inventory } from '../src/actors/items/inventory';
import { itemValue, makeItem, type Item } from '../src/actors/items/item';
import { checkSave } from '../src/game/migrate';
import { TEMPLATE_BY_ID } from '../src/game/quests/templates';
import type { PlaySession } from '../src/game/session';
import type { SitePlace } from '../src/worker/protocol';
import { coldTown } from './cold-town';
import { finish, FX, FY, logText, ok } from './harness';

let s: PlaySession = await coldTown();
const inv = () => s.player!.need(Inventory);
const give = (it: Item): Item => {
  it.loc = { at: 'bag' } as never;
  inv().d.items.push(it);
  return it;
};
const skill = (n: number) => void (s.player!.need(Skills).d.levels.cartography = n);

console.log('the sorts, and the ground on them');
{
  const on = (x: number, y: number) => (x * 7 + y * 3) % 5 < 2 || x > 6, p = packCells(on, 12), got = new Set(unpackCells(p).map(([x, y]) => `${x},${y}`));
  let same = true;
  for (let y = -12; y <= 12; y++) for (let x = -12; x <= 12; x++) if ((x * x + y * y <= 144.5 && on(x, y)) !== got.has(`${x},${y}`)) same = false;
  ok(same && countCells(p) === got.size, `${got.size} cells in ${p.length} letters, and back again`);
  ok(countCells(packCells(() => true, 78)) > 18000 && packCells(() => true, 78).length < 900, 'a wide one in few');
  ok(surveySlow(0) === 0.5 && surveySlow(90) === 0.15 && surveyTrue(5, -30) < 25 && surveyTrue(80, 30) > 90, 'a better hand is quicker, and truer');
  ok(drawTrue(80, 60, 10) > drawTrue(30, 60, 10) && drawTrue(80, 60, 10) > drawTrue(80, 10, -30), 'a map is as true as what it is drawn from, and who draws it');
  const c = (k: Chart['k'], acc: number): Chart => ({ k, lon: 0, lat: 0, km: MAPS[k].km, acc, of: 'x', t: 0 });
  console.log(`     ${MAP_KINDS.map((k) => `${k}: ${[30, 60, 90].map((a) => chartWorth(c(k, a), MAPS[k].full)).join(', ')}`).join('; ')}`);
  ok(chartWorth(c('detailed', 60), 2200) > chartWorth(c('travellers', 60), 1500) && chartWorth(c('simple', 90), 250) > 1.6 * chartWorth(c('simple', 30), 250), 'worth by sort and by truth');
}

console.log('surveyed on the way');
{
  skill(20);
  ok(!!s.survey.toggle() && !s.survey.on, logText(s).split('. ').slice(-2).join('. '));
  give(makeItem('mapmakers_case'));
  ok(s.survey.toggle() === null && s.survey.on, 'with a case, they can');
  ok(MAP_KINDS.every((k) => s.survey.choices().find((o) => o.k === k)?.why), s.survey.choices()[0].why ?? '');
  const extra = s.survey.step({ min: 10, sight: 4000 });
  ok(extra > 60 && extra < 300, `ten minutes of the way takes ${Math.round(extra / 60)} more`);
  const one = s.survey.about(10).km2, x0 = s.game.px;
  for (let i = 1; i <= 60; i++) {
    s.game.px = x0 + i * 220;
    s.survey.step({ min: 4, sight: 4000 });
  }
  const got = s.survey.about(60);
  ok(one > 5 && got.km2 > one * 3 && got.acc > 10 && got.acc <= 100, `${Math.round(got.km2)} km² set down in twenty kilometres, ${Math.round(got.acc)} true`);
  s.game.px = x0;
}

console.log('drawn');
{
  s = await coldTown();
  skill(45);
  const kit = give(makeItem('mapmakers_case'));
  s.survey.trial(8);
  s.field.workMs = 0;
  s.field.stepMs = 0;
  const o = s.survey.choices();
  ok(!o[0].why && !!o[1].why === (s.survey.about(60).km2 < 250) && !!o[2].why, o.map((x) => x.label).join(' / '));
  const t = s.game.time, it = (await s.survey.draw('simple'))!;
  ok(!!it && it.def === 'map' && it.maker !== undefined && s.game.time - t >= 7200 && kit.uses === 7, `${it?.name}: ${it?.chart?.acc} true, worth ${it && itemValue(it)}`);
  ok(/Onson/.test(it.name!) && countCells(it.chart!.cover) > 100 && inv().d.items.includes(it), 'of the country about Onson, and in the bag');
  const said = await s.survey.open(it);
  ok(!/undefined|NaN/.test(said), said);
  const again = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(again);
  const s2 = await coldTown(again);
  ok(s2.survey.about(8).km2 === s.survey.about(8).km2 && !!s2.player!.need(Inventory).d.items.find((i) => i.chart?.cover === it.chart!.cover), 'saved, the ground and the map');

  // Given, sold, and wanted.
  const hall = { id: 'h', name: 'The hall', kind: 'civic', role: 'guild:cartographers' } as unknown as SitePlace, town = s.justice.settlement()!.id;
  ok(s.survey.gifts(hall).length === 1 && !s.survey.gifts({ ...hall, role: 'library' } as SitePlace).length, s.survey.gifts(hall)[0]?.label ?? 'nothing');
  const [lon, lat] = s.travel.party(), at = { k: 'simple' as const, lon, lat };
  ok(answers(it.chart, at) && !answers(it.chart, { ...at, lon: lon + 0.2 }) && !answers(it.chart, { ...at, k: 'detailed' }), 'it answers for here, and not for there, nor for more than it is');
  const q = s.quests.make(TEMPLATE_BY_ID.get('guild_map')!, { kind: 'place', id: 'h', placeId: 'h', name: 'The hall', siteId: town, siteName: 'Onson', lon, lat }, s.quests.countryOf('c1')!, 5, { lon, lat });
  ok(!!q && !/[{}]|undefined/.test(q.text + q.title), q?.text ?? '');
  s.quests.take(q!);
  const k = s.quests.current(q!)!.tasks[0], opt = () => s.quests.optionsFor({ placeId: 'h', siteId: town, handover: true })[0];
  ok(!!k.chart && !!opt()?.why, opt()?.why ?? '');
  Object.assign(k.chart!, { lon, lat });
  it.quality = 'common';
  ok(!opt()?.why, opt()?.label ?? '');
  s.quests.choose(opt().id);
  ok(q!.state === 'done' && !inv().d.items.includes(it), 'handed over, and paid for');
  const other = (await s.survey.draw('simple'))!, told = s.survey.give(hall, other.uid);
  ok(!/ground already/.test(told) && !inv().d.items.includes(other), told);
  const third = (await s.survey.draw('simple'))!;
  ok(s.survey.fresh(third.chart!, town) === STALE && !s.survey.gifts(hall).length && s.survey.fresh(third.chart!, 'elsewhere') === 1, 'the same ground is worth little there a second time, and as much as ever elsewhere');
}

console.log('bought, and found');
{
  s = await coldTown();
  const r = () => 0.4, guild = s.survey.wares('guild', r), before = s.game.discovery.size;
  ok(guild.length === 3 && guild.every((i) => i.chart && !i.chart.cover && itemValue(i) > 20), guild.map((i) => `${i.name} (${itemValue(i)})`).join(', '));
  const said = await s.survey.open(guild[2]);
  ok(s.game.discovery.size > before + 1000 && /did not know/.test(said), said);
  ok(/nothing on it that you did not know/.test(await s.survey.open(guild[2])), 'opened again, it has nothing new');
  s.world.requestArea = (async () => ({ roads: [{ cls: 'road', pts: [[s.travel.party()[0], s.travel.party()[1]], [s.travel.party()[0] + 0.4, s.travel.party()[1]]] }], places: [] })) as never;
  const way = await s.survey.compile(guild[1].chart!);
  ok(countCells(way) > 60 && countCells(way) < 400, `a traveller's map has the roads and what is by them (${countCells(way)} cells)`);
  const old = makeItem('old_map'), n = s.game.discovery.size;
  const what = await s.survey.open(old);
  ok(!!old.chart && s.game.discovery.size > n && !/undefined/.test(what), what);
  const rough = { ...guild[0].chart!, acc: 30, cover: undefined }, good = { ...guild[0].chart!, acc: 95, cover: undefined };
  ok(countCells(await s.survey.compile(rough)) < countCells(await s.survey.compile(good)) * 0.85, 'a rough one has gaps in it');
}
void [FX, FY];
finish('Maps');
