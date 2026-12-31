/**
 * What is to end the world (docs/design/great-foes.md; rules/cataclysm.ts, game/story/cataclysm.ts): its clock over the years, what the
 * endless winter does to the weather, the markets, the people and the beasts, the five keys and the ways to each, the fire at its heart, others
 * who try for it, the land healing after, and saving.
 */
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Needs } from '../src/actors/needs';
import type { PlaySession } from '../src/game/session';
import { checkSave } from '../src/game/migrate';
import { TEMPLATE_BY_ID } from '../src/game/quests/templates';
import { CATACLYSMS, championFor, depthAt, FIRST_IN, forceAt, guardsFor, KEYS, NEXT_IN, reachAt, STAGES, takesFor } from '../src/rules/cataclysm';
import type { MarketNode } from '../src/worker/protocol';
import { finish, flatSession, FX, FY, logText, ok, person, townAt } from './harness';

const DAY = 86400, NG = 40;
console.log('the numbers');
ok(reachAt(0, 100) === 0 && reachAt(1, 120) === 40 && reachAt(3, 300) === 400 && reachAt(4, 180) === 800 && reachAt(4, 545) > 850, `from nowhere to 800 km in ${STAGES.slice(0, 4).reduce((n, s) => n + s.days, 0) + 180} days, and a little more each season`);
ok(depthAt(0, 100, 1) === 1 && depthAt(100, 100, 1) === 0 && depthAt(75, 100, 0.5) === 0.25 && forceAt(4, 60) === 1, 'the worst of it at the heart, and nothing at the edge');
ok(takesFor(3, 4) === 1 && takesFor(2, 2) < 0.7 && takesFor(0, 4) >= 0.05 && guardsFor(4, {}) === 6 && guardsFor(4, { way: 1, fear: 1, ally: 1 }) === 2, 'three keys are enough; with fewer it may not take; and what is known thins those who wait there');
{
  // Left alone at its height: tries, a few a year, each the likelier.
  let left = 1, mean = 0;
  for (let t = 0; t < 30; t += 0.25) {
    const p = championFor(0, t);
    mean += left * p * t;
    left *= 1 - p;
  }
  ok(mean > 1.5 && mean < 5, `left wholly alone, it is ended by another ${mean.toFixed(1)} years into its height, as a rule`);
}
for (const k of KEYS) if (/[{}]/.test(CATACLYSMS.winter.keys[k].hint)) ok(false, k);
ok(!!SPECIES_BY_ID.get(CATACLYSMS.winter.guards) && ['wolf', 'ice_bear', 'risen_dead'].every((x) => SPECIES_BY_ID.has(x)) && TEMPLATE_BY_ID.has('ct_winter'), 'its beasts are known');

const start = async (save?: unknown) => {
  const s = await flatSession({ at: [FX, FY], around: 4, sites: [townAt(FX, FY)], people: [person('Ewan', 'hunter', [FX + 2, FY]), person('Oda', 'priest', [FX - 2, FY]), person('Una', 'blacksmith', [FX, FY + 3]), person('Bel', 'reeve', [FX, FY - 3]), person('Old', 'spinner', [FX + 3, FY + 3], { age: 71 })], ...(save ? { save: save as never, settle: null } : {}), world: {
    game: async () => [{ id: 'wolf', density: 1 }],
    requestArea: async (box: { west: number; east: number; south: number; north: number }) => {
      const lon = (box.west + box.east) / 2, lat = (box.south + box.north) / 2;
      return { roads: [], places: [{ id: 'v1', name: 'Nether Wick', tier: 'village', lon: lon + 0.04, lat }, { id: 'l1', name: 'the Tower of Sleep', tier: 'lair', kind: 'tower', lon, lat: lat + 0.06 }] };
    },
  } as never });
  const [lon, lat] = s.travel.party(), node = (id: string, name: string, x: number, y: number, nb: number) => ({ id, name, tier: 'town', pop: 8000, lon: x, lat: y, realm: 0, cond: 60, f: new Array(NG).fill(1), food: 1, nb: [[nb, 40, 0, 0]] });
  s.markets.setMarkets([node('c1', 'Onson', lon, lat, 1), node('n1', 'Farhold', lon, lat + 1, 2), node('n2', 'Hithe', lon + 0.4, lat + 1, 1), node('z', 'Southing', lon, lat - 30, 0)] as unknown as MarketNode[]);
  s.events.nextAt = 1e15;
  await s.quests.prepareHere();
  await s.quests.prepare('c1', lon, lat);
  // (Those of the test stay, whoever else goes.)
  const fled = s.cataclysm.fled.bind(s.cataclysm);
  s.cataclysm.fled = (id) => !['Ewan', 'Oda', 'Una', 'Bel', 'Old'].includes(id) && fled(id);
  return s;
};
let s: PlaySession = await start();
const fit = () => {
  Object.assign(s.player!.need(Needs).d, { hydrated: 100, hydrationL: 2, stomachL: 0.5, nourish: 100, stomachKcal: 800, reserveKcal: 2000, fatigue: 0, debt: 0 });
  s.health()?.setNow(s.game.time);
  s.cast.setClock(s.game.time);
};
/** On to a day, a day at a time as the world's clock has it. */
const until = (day: number, step = 1) => {
  for (let d = Math.floor(s.game.time / DAY) + step; d <= day; d += step) {
    s.game.time = d * DAY + 36000;
    s.cataclysm.tick(s.game.time);
  }
  fit();
};
const res = (n: string) => [...s.people.everyone()].find((r) => r.p.given === n)!;
const inv = () => s.player!.get(Inventory)!;
const has = (n: string, id: string) => s.cataclysm.options(res(n)).find((o) => o.id === `ct:${id}`);
const say = (n: string, id: string) => s.cataclysm.choose(res(n), `ct:${id}`);
const settle = () => new Promise((r) => setTimeout(r, 5));

console.log('its clock');
{
  const C = s.cataclysm;
  C.tick(s.game.time);
  const next = C.d.next!;
  ok(next >= FIRST_IN[0] && next <= FIRST_IN[1] && !C.d.now, `the first comes on day ${next} of the world`);
  until(next);
  const c = C.d.now!;
  ok(!!c && c.stage === 0 && /Farhold|Hithe/.test(c.town.name), `${c.name}, by ${c.town.name}`);
  ok(C.depth(c.heart.lon, c.heart.lat) === 0 && !C.known().length, 'at first there is only a dream');
  const dream = C.news()[0];
  ok(!!dream && !/[{}]/.test(dream) && C.known().length === 1, dream);
  until(next + 121);
  ok(c.stage === 1 && C.reach(c) < 5, 'four months on, the first snow');
  ok(/Journal, Great foes/.test(logText(s)), 'and it is spoken of in the town');
  until(next + 241 + 180);
  const [lon, lat] = s.travel.party();
  ok(c.stage === 3 && C.depth(lon, lat) > 0.05, `a year and more on it has come to Onson: ${C.depth(lon, lat).toFixed(2)}`);
  for (const l of [...C.news(), ...C.known()[0].lines, C.known()[0].word]) if (/[{}]|undefined|NaN/.test(l)) ok(false, l);
  ok(C.known()[0].lines.length >= 6, C.known()[0].word);
}

console.log('what it does');
{
  const C = s.cataclysm, c = C.d.now!, [lon, lat] = s.travel.party();
  until(c.at / DAY + 299);
  const x = C.depth(lon, lat), p = { warm: 18, cold: 2, precipSummer: 100, precipWinter: 700 }, q = C.climate(lon, lat, p);
  ok(q.warm < 8 && q.cold < p.cold && q.precipSummer >= 350 && C.climate(lon, lat - 30, p) === p, `the warmest month at Onson is ${q.warm}°C, not ${p.warm}; and in the south it is as it was`);
  s.advance(1);
  await settle();
  s.advance(1);
  ok(s.weather.climate.warm === q.warm && s.weather.point.warm === 18, 'the weather is made of it, and what the land was is not forgotten');
  s.markets.stir();
  const here = s.markets.mods(s.markets.at('c1')!), far = s.markets.mods(s.markets.at('z')!);
  ok(here.why.includes('the snow') && Math.max(...here.f) > 1.3 && !far.why.includes('the snow'), `food at Onson ${Math.max(...here.f).toFixed(1)} times its price; none of it in the south`);
  let gone = 0;
  for (let i = 0; i < 1000; i++) if (C.fled(`s${i}`)) gone++;
  ok(gone > 20 && gone <= 500, `${gone / 10} in a hundred have gone from Onson (it lies ${x.toFixed(2)} on it), and the rest stay`);
  ok(C.harsh()! > 0 && !!C.flight(), 'its beasts walk, and people are on the road');
  ok(C.board({ id: 'c1', name: 'Onson', lon, lat } as never).length === 1, C.board({ id: 'c1', name: 'Onson', lon, lat } as never)[0][1]);
}

console.log('what may be known against it');
{
  const C = s.cataclysm, c = C.d.now!, site = { id: 'c1', name: 'Onson', lon: s.travel.party()[0], lat: s.travel.party()[1], cultureIndex: 0, places: [{ id: 'p0', kind: 'temple', name: 'temple', lon: s.travel.party()[0], lat: s.travel.party()[1] }] };
  const q = s.quests.notices(site as never).find((x) => x.template === 'ct_winter')!;
  ok(!!q && !/[{}]|undefined/.test(q.title + q.text), q?.text ?? 'nothing posted');
  s.quests.take(q);
  ok(/somewhere by/.test(s.quests.todo(q).join(' ')) && !C.destinations().length, s.quests.todo(q).join(' '));
  inv().earn(1000);
  ok(!!has('Oda', 'what') && !!has('Oda', 'book') && !!has('Oda', 'books') && !!has('Oda', 'stand')?.why && !!has('Old', 'old') && !!has('Ewan', 'saw') && !!has('Ewan', 'map') && !!has('Una', 'basket')?.why && !!has('Bel', 'spears')?.why, say('Oda', 'what'));
  const text = say('Oda', 'book'), book = s.quests.active().find((x) => x.template === 'ct_book');
  ok(!!book && !/[{}]|undefined/.test(text), text);
  ok(!has('Oda', 'book'), 'and it is not asked twice');
  if (book) s.quests.resolve(book, '');
  ok(c.keys.name !== undefined, 'the book brought back has the name in it');
  ok(!has('Old', 'old'), 'and nobody need be asked for it now');
  ok(/first/.test(say('Oda', 'books')) && c.keys.fear !== undefined, 'what it fears, off a shelf');
  ok(!has('Una', 'basket')!.why && /forge/.test(say('Una', 'basket')) && C.keys(c) === 3, 'and a smith can make the thing to carry it in');
  ok(!has('Bel', 'spears')!.why && !has('Oda', 'stand')!.why, 'they will hear one who knows what they are doing');
  ok(/pen stops/.test(say('Ewan', 'map')) && C.destinations().length === 1 && /You know enough/.test(s.quests.todo(q).join(' ')), s.quests.todo(q).join(' '));
  const was = championFor(c.told.length, 0);
  say('Bel', 'tell');
  ok(c.told.length === 4 && championFor(c.told.length, 0) > was && !has('Bel', 'tell'), 'and what is known may be sent to others');
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  const s2 = await start(save), c2 = s2.cataclysm.d.now!;
  ok(c2.id === c.id && s2.cataclysm.keys(c2) === 4 && s2.cataclysm.d.next === C.d.next && c2.stage === c.stage, 'saved, and as it was');
}

console.log('at its heart');
{
  fit();
  const C = s.cataclysm, c = C.d.now!, ll = s.travel.frame.toLL([(FX + 20 + 0.5) * 1.5, -(FY + 0.5) * 1.5]);
  c.heart = { lon: ll[0], lat: ll[1] };
  s.advance(1);
  s.advance(1);
  const at = c.c.spot?.laid, beasts = [...s.fauna.all()].filter((a) => a.g.id.startsWith('ct:'));
  ok(!!at && c.seen === true && beasts.length === guardsFor(c.stage, c.keys), `three stones, and ${beasts.length} of what keeps them`);
  s.game.px = at!.x + 1;
  s.game.py = at!.y;
  const o = C.actions(at!.x, at!.y)[0];
  ok(!!o?.why && !C.actions(at!.x + 9, at!.y).length, `${o?.label}: ${o?.why}`);
  s.game.ground.put(at!.x + 2, at!.y, [makeItem('firewood', { qty: 4 })]);
  ok(!C.actions(at!.x, at!.y)[0].why, 'with wood enough, it may be lit');
  const [lon, lat] = s.travel.party(), hero = s.reputation.knownAll().hero, reach = C.reach(c);
  await C.act('ct:light');
  ok(C.d.now === c && s.game.ground.at(at!.x + 2, at!.y).length === 1, 'but not with those still about it');
  for (const a of beasts) s.fauna.kill(a);
  fit();
  await C.act('ct:light');
  ok(!C.d.now && !s.game.ground.at(at!.x + 2, at!.y).length && C.d.past.length === 1, C.known()[0].word);
  const q = s.quests.list.find((x) => x.template === 'ct_winter')!;
  s.advance(1);
  s.advance(1);
  ok(q.beat === 'told' && s.reputation.knownAll().hero > hero, 'and there is somebody to tell');
  ok(C.d.next! - Math.floor(s.game.time / DAY) >= NEXT_IN[0], `the next is ${Math.round((C.d.next! - s.game.time / DAY) / 365)} years off`);
  const d0 = C.depth(lon, lat);
  until(Math.floor(s.game.time / DAY) + 180, 30);
  ok(d0 > 0 && C.reach(C.d.past[0]) < reach * 0.6 && C.depth(lon + 4, lat) <= d0, 'half a year on, the snow has drawn back by half');
  until(Math.floor(s.game.time / DAY) + 240, 30);
  ok(C.depth(lon, lat) === 0 && C.climate(lon, lat, { warm: 18, cold: 2, precipSummer: 1, precipWinter: 1 }).warm === 18 && /walked in there/.test(C.news()[0]), C.news()[0]);
}

console.log('without enough, and without the wanderer');
{
  s = await start();
  const C = s.cataclysm;
  ok(/km from you/.test(C.to(5)), C.to(5));
  const c = C.d.now!;
  s.game.dice.random = () => 0.99;
  ok(!C.burns(c) && C.d.now === c && c.lit !== undefined, 'the fire does not take, for one who knows nothing');
  const from = Math.floor(s.game.time / DAY);
  c.tryAt = s.game.time;
  until(from + 365 * 12, 10);
  const o = C.d.past[0]?.over;
  ok(o?.how === 'other', o ? `${o.by} had ended it, ${((o.t / DAY - from) / 365).toFixed(1)} years on, and ${C.d.past[0].tried.length} or more did not` : 'nobody ever ended it');
}
{
  // A life already long: not all at once.
  s = await start();
  s.game.time = 2000 * DAY;
  s.cataclysm.tick(s.game.time);
  ok(!s.cataclysm.d.now && s.cataclysm.d.next! >= 2030 && s.cataclysm.d.next! <= 2090, `in a game two thousand days old, it comes ${s.cataclysm.d.next! - 2000} days from now`);
}
finish('The end of the world');
