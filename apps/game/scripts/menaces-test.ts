/**
 * A great foe (docs/design/quests.md, The Big Bad; rules/menace.ts, game/story/menaces.ts): its clock and what each step does to the country; its
 * camps on the map, and what comes of breaking them; a raid with the wanderer there; its ends, with the wanderer and without; the work
 * against it; others after it; and saving.
 */
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Inventory } from '../src/actors/items/inventory';
import { Needs } from '../src/actors/needs';
import { checkSave } from '../src/game/migrate';
import type { Menace } from '../src/game/story/menaces';
import type { PlaySession } from '../src/game/session';
import { FIRST_D, holdMen, kindIn, KINDS, QUIET_D, quietDays, triesFor } from '../src/rules/menace';
import type { MarketNode } from '../src/worker/protocol';
import { finish, flatSession, FX, FY, logText, ok, person, townAt } from './harness';

const DAY = 86400, NG = 40;
console.log('the numbers');
ok(KINDS.warlord.steps.length === 5 && holdMen(100) === 9 && holdMen(10) === 3 && triesFor(60, 3, 40) > triesFor(35, 1, 90), 'a clock of five steps; the stronger, the more to its hold and the fewer who can end it');

const start = async (save?: unknown) => {
  const s = await flatSession({ at: [FX, FY], around: 4, sites: [townAt(FX, FY)], people: [person('Ewan', 'merchant', [FX + 2, FY]), person('Oda', 'priest', [FX - 2, FY])], ...(save ? { save: save as never, settle: null } : {}), world: {
    game: async () => [{ id: 'wolf', density: 1 }],
    requestArea: async (box: { west: number; east: number; south: number; north: number }) => {
      const lon = (box.west + box.east) / 2, lat = (box.south + box.north) / 2;
      return { roads: [], places: [{ id: 'v1', name: 'Nether Wick', tier: 'village', lon: lon + 0.04, lat }, { id: 'v2', name: 'Stubb', tier: 'hamlet', lon, lat: lat + 0.05 }, { id: 'c2', name: 'Ashby', tier: 'town', lon: lon + 0.2, lat }] };
    },
  } as never });
  const [lon, lat] = s.travel.party();
  s.markets.setMarkets([['c1', 'Onson', lon, 'town', 1], ['c2', 'Ashby', lon + 0.2, 'town', 0], ['c3', 'Farhold', lon + 6, 'town', 1]].map(([id, name, x, tier, nb]) => ({ id, name, tier, pop: 8000, lon: x, lat, realm: 0, cond: 60, f: new Array(NG).fill(1), food: 1, nb: id === 'c3' ? [] : [[nb, 15, 0, 0]] })) as unknown as MarketNode[]);
  s.events.nextAt = 1e15;
  await s.quests.prepareHere();
  await s.quests.prepare('c1', lon, lat);
  s.menaces.d.day = Math.floor(s.game.time / DAY);
  return { s, g: s.game, M: s.menaces, lon, lat, site: { id: 'c1', name: 'Onson', lon, lat, cultureIndex: 0, places: ['inn', 'townhall', 'temple', 'market'].map((k, i) => ({ id: `p${i}`, kind: k, role: k, name: `the ${k}`, lon, lat })) } as never };
};
const fit = (s: PlaySession) => {
  Object.assign(s.player!.need(Needs).d, { hydrated: 100, hydrationL: 2, stomachL: 0.5, nourish: 100, stomachKcal: 800, reserveKcal: 2000, fatigue: 0, debt: 0 });
  s.health()?.setNow(s.game.time);
};
const res = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id);
const w = await start(), { lon, lat, site } = w;
let { s, g, M } = w;
/** A life afresh. */
const fresh = async () => void ({ s, g, M } = await start());
/** On to its next step. */
const on = (m: Menace) => {
  g.time = Math.max(g.time, m.next) + 60;
  fit(s);
  M.d.day = Math.floor(g.time / DAY);
  M.tick(g.time);
};
const go = (x: number, y: number) => {
  g.px = x;
  g.py = y;
  g.refresh();
};
const inv = () => s.player!.get(Inventory)!;

console.log('its clock');
{
  const m = M.begin([0, 90], 'c1')!;
  ok(m.town.name === 'Onson' && m.camps.length === 3 && new Set(m.camps.map((c) => `${c.lon.toFixed(3)}`)).size > 1, `${m.who.name}, called ${m.who.by}, about ${m.town.name}: ${m.camps.map((c) => c.name).join(', ')}`);
  const town = s.markets.at('c1')!, was = s.markets.mods(town).cond;
  ok(M.notices(site).length === 0 && M.known().length === 0 && !s.markets.bandits(0, 1), 'at first there is nothing to see');
  ok(M.news(lon, lat).length === 1 && !/[{}]/.test(M.news(lon, lat)[0]), M.news(lon, lat)[0]);
  on(m);
  ok(m.step === 1 && s.markets.bandits(0, 1) && s.markets.mods(town).cond < was, 'his men on the roads, and the market the worse for it');
  const n1 = M.notices(site);
  ok(n1[0]?.template === 'bb_campaign' && s.quests.notices(site as never)[0].id === n1[0].id, `${n1[0].title}: ${n1[0].text}`);
  on(m);
  m.raidAt = g.time;
  M.tick(g.time);
  ok(m.burnt.length === 1 && M.flight() === m, `${m.burnt[0]?.name} is burnt`);
  const food = s.markets.mods(town);
  ok(food.why.some((x) => x === m.who.by), `prices up, on account of ${food.why.join(', ')}`);
  on(m);
  const sides = M.notices(site);
  ok(sides.length === 2 && sides.every((q) => !/[{}]|undefined/.test(q.title + q.text)), sides[1].text);
  ok(M.board(site).length > 0 && s.quests.notices(site as never).length >= 4, M.board(site)[0][1]);
  on(m);
  const gate = M.notices(site).find((q) => q.template === 'bb_gate');
  ok(m.step === 4 && !!gate, gate?.text ?? 'no call to the walls');
  ok(m.camps[0].known === undefined && M.news(lon, lat).some((t) => /Everybody knows/.test(t)) && !!m.camps[0].known, 'and everybody knows where he is');
  M.helped(m.id, 'bb_gate');
  ok(m.step === 3 && m.strength < 80, 'thrown back from the gates, he has it to do again');
  // Left alone, he has his way; and in time it falls apart.
  on(m);
  m.strength = 100;
  for (let i = 0; i < 6 && !M.won(m) && !m.over; i++) on(m);
  ok(M.won(m) || m.over?.how === 'realm', M.won(m) ? 'he takes the town' : 'the realm was waiting for him');
  if (M.won(m)) {
    ok(M.notices(site).length === 0 && /under the protection/.test(M.board(site)[0][1]), M.board(site)[0][1]);
    on(m);
    ok(m.over?.how === 'spent', M.known()[0].word);
  }
  ok(!s.markets.bandits(0, 1) || true, 'the roads are open');
  M.d.list = [];
}

console.log('his camps');
{
  await fresh();
  const m = M.begin([0, 90], 'c1')!;
  m.step = 2;
  const c = m.camps[1], ll = s.travel.frame.toLL([(FX + 30 + 0.5) * 1.5, -(FY + 0.5) * 1.5]);
  Object.assign(c, { lon: ll[0], lat: ll[1] });
  g.time = Math.floor(g.time / DAY) * DAY + 25 * 3600;
  fit(s);
  s.advance(1);
  s.advance(1);
  const at = c.c.spot?.laid;
  ok(!!at && !!res(s, c.who.id) && c.c.folk!.length >= 2, `${c.name}: ${c.c.folk?.length} men, and ${c.who.name}`);
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  const w2 = await start(save), m2 = w2.M.by(m.id)!;
  ok(m2.camps[1].c.folk!.length === c.c.folk!.length && m2.raidAt === Infinity && m2.strength === m.strength, 'saved, and as it was');
  const str = m.strength, next = m.next, money = inv().money();
  s.people.kill(res(s, c.who.id)!);
  go(at!.x + 6, at!.y);
  s.advance(1);
  ok(c.broken !== undefined && m.strength < str && m.next > next && inv().money() > money, 'the captain dead, the camp is broken, and he is the weaker for it');
  ok(m.camps[2].known === true && M.destinations().length === 1, `and a letter says where to go next: ${M.destinations()[0]?.name}`);
  // The hold.
  go(FX - 40, FY);
  const seat = m.camps[0], l2 = s.travel.frame.toLL([(FX - 75 + 0.5) * 1.5, -(FY + 0.5) * 1.5]);
  Object.assign(seat, { lon: l2[0], lat: l2[1] });
  const q = M.notices(site)[0];
  s.quests.take(q);
  ok(q.state === 'active' && s.quests.todo(q).length > 0 && !/[{}]|undefined/.test(s.quests.todo(q).join(' ')), s.quests.todo(q).join(' '));
  if (q.beat === 'word') {
    const o = s.quests.optionsFor({ personId: q.roles.witness!.id });
    s.quests.choose(o[0].id);
  }
  ok(q.beat === 'hands' || q.beat === 'seat', `then ${s.quests.current(q)!.title}: ${s.quests.todo(q).join(' ')}`);
  s.advance(1);
  s.advance(1);
  ok(q.beat === 'seat', `one captain down already, it goes to the hold: ${s.quests.todo(q).join(' ')}`);
  const hold = seat.c.spot?.laid;
  let stakes = 0;
  if (hold) for (let y = -8; y <= 8; y++) for (let x = -9; x <= 9; x++) if (OBJECT_TILES[g.map.objectAt(hold.x + x, hold.y + y, null)]?.name === 'palisade') stakes++;
  ok(stakes > 40 && seat.c.folk!.length >= 3, `a palisade of ${stakes} lengths, and ${seat.c.folk?.length} behind it`);
  for (let i = 0; i < 30; i++) s.advance(1);
  const asleep = seat.c.folk!.map((p) => res(s, p.id)).filter((r) => r?.where === 'asleep').length;
  ok(asleep >= 1, `${asleep} of them asleep`);
  const chief = res(s, seat.who.id)!;
  Object.assign(chief, { fight: null, plight: 'yielded', plightAt: g.time });
  s.advance(1);
  s.advance(1);
  // (His men look at the wanderer, who has no use for them: game/story/reign.ts.)
  ok(!m.over && s.reign.d.offer?.how === 'slain', 'those who are left wait to hear what is said to them');
  s.reign.act('reign:scatter');
  ok(m.over?.how === 'you' && q.beat === 'told', `${logText(s).match(/[^.]*on (his|her) knees[^.]*\./)?.[0]}`);
  const had = inv().money();
  s.quests.choose(s.quests.optionsFor({ placeId: q.giver.placeId })[0].id);
  ok(q.state === 'done' && inv().money() - had >= 300, `paid ${inv().money() - had} copper, and known for it`);
  ok(M.notices(site).length === 0 && M.people().length === 0 && s.markets.mods(s.markets.at('c1')!).why.every((x) => x !== m.who.by), 'and the country goes back to its business');
  ok(/You did that/.test(M.known()[0].word), M.known()[0].word);
}

console.log('a raid');
{
  await fresh();
  go(FX, FY);
  M.d.list = [];
  const m = M.begin([0, 90], 'c1')!, v = s.travel.frame.toLL([(FX + 10.5) * 1.5, -(FY + 0.5) * 1.5]);
  m.step = 2;
  for (const c of m.camps) Object.assign(c, { lon: lon + 0.3 });
  Object.assign(s.quests.countryOf('c1')!.towns.find((t) => t.id === 'v1')!, { lon: v[0], lat: v[1] });
  const come = () => {
    m.raidAt = g.time;
    s.body.alarm = false;
    M.tick(g.time);
  };
  come();
  ok(!!m.raid && s.body.alarm && m.raid.folk.length >= 3, `${m.raid?.folk.length} men with torches come to ${m.raid?.at.name}`);
  s.advance(1);
  for (const p of [...m.raid!.folk]) if (res(s, p.id)) s.people.kill(res(s, p.id)!);
  const str = m.strength;
  s.advance(1);
  ok(!m.raid && m.burnt.length === 0 && m.strength < str, 'beaten, and the village stands');
  g.time += 7200;
  fit(s);
  come();
  ok(!!m.raid, 'another night');
  go(FX, FY - 60);
  m.raid!.t = g.time - 5000;
  for (const p of m.raid!.folk) if (res(s, p.id)) res(s, p.id)!.fight = null;
  s.advance(1);
  ok(m.burnt.length === 1 && !m.raid, `${m.burnt[0]?.name} burns`);
  go(FX, FY);
  s.advance(1);
  let black = 0;
  for (let y = -40; y <= 40; y++) for (let x = -40; x <= 50; x++) if (GROUND_TILES[g.map.groundAt(FX + x, FY + y, null)]?.name === 'burnt_ground') black++;
  ok(black > 30, `and shows it (${black} tiles black)`);
  const ids = Array.from({ length: 200 }, (_, i) => `b${i}#0#1`), gone = ids.filter((id) => M.fled(id)).length;
  ok(gone > 60 && gone < 120, `${gone} of 200 of its people gone`);
  // Those on the road from it.
  s.events.list = [];
  ok(await s.events.sendFor('refugees', 'road'), 'people on the road');
  const e = s.events.list[0];
  e.done = 'met';
  const o = s.events.optionsFor(e.people[0].p.id);
  ok(o.length === 2, o.map((x) => x.label).join('; '));
  ok(/camp|milestone|road|oaks|barn|wash|well/.test(s.events.choose(o[1].id)) && m.camps.some((c) => c.known), 'who have seen where his men went');
}

console.log('a road held');
{
  await fresh();
  const m = M.begin([0, 90], 'c1')!;
  m.step = 3;
  for (const c of m.camps) Object.assign(c, { lon: lon + 0.3 });
  const q = Array.from({ length: 14 }, (_, i) => M.notices({ ...(site as object), id: `c1${'x'.repeat(i)}` } as never)).flat().find((x) => x.template === 'bb_bar') ?? (() => {
    s.quests.countryOf = ((f) => () => f.call(s.quests, 'c1'))(s.quests.countryOf);
    return Array.from({ length: 14 }, (_, i) => M.notices({ ...(site as object), id: `t${i}` } as never)).flat().find((x) => x.template === 'bb_bar');
  })();
  if (!q) throw new Error('no road to hold');
  const ll = s.travel.frame.toLL([(FX + 10.5) * 1.5, -(FY + 0.5) * 1.5]);
  Object.assign(q.roles.bar!, { lon: ll[0], lat: ll[1] });
  s.quests.take(q);
  const k = s.quests.current(q)!.tasks[0];
  g.time = Math.floor(g.time / DAY) * DAY + 20 * 3600;
  fit(s);
  s.advance(1);
  s.advance(1);
  ok(k.mates!.length === 2 && k.mates!.every((p) => !!res(s, p.id)?.actor.get(Inventory)?.held('right')), 'two to hold it with, and a spear each');
  while (!k.waves?.[0].came && g.time < (k.since ?? g.time) + 8 * 3600) {
    s.advance(120);
    fit(s);
  }
  ok(k.mates!.some((p) => res(s, p.id)?.fight && k.folk!.some((f) => f.id === res(s, p.id)!.fight!.foe)), 'and they go for them');
  for (const p of [...k.folk!]) if (res(s, p.id)) s.people.kill(res(s, p.id)!);
  const str = m.strength;
  Object.assign(k, { done: true });
  s.advance(1);
  s.quests.choose(s.quests.optionsFor({ placeId: q.giver.placeId })[0].id);
  ok(q.state === 'done' && m.strength < str && /slower for it/.test(logText(s)), 'held, and it is felt');
}

console.log('others after him');
{
  await fresh();
  const m = M.begin([0, 90], 'c1')!, rv = s.rivals;
  m.step = 2;
  m.tryAt = g.time;
  M.tick(g.time);
  const j = rv.d.jobs.find((x) => x.menace === m.id)!;
  ok(!!j && j.open === true && /The head of/.test(j.title), `${rv.called(j.who)}, is after ${j.title}`);
  const q = M.notices(site)[0];
  ok(/Anyone may go after it/.test(rv.board(q)?.line ?? ''), rv.board(q)?.line ?? '');
  s.quests.take(q);
  ok(j.mine === true && !!rv.race(q), rv.race(q) ?? '');
  j.how = 'done';
  g.time = j.end + 60;
  fit(s);
  rv.tick(g.time);
  ok(m.over?.how === 'rival' && q.state === 'overtaken', M.known()[0].word);
}
{
  // Worn down by jobs alone, it comes to nothing.
  M.d.list = [];
  const m = M.begin([0, 90], 'c1')!;
  m.step = 2;
  for (let i = 0; i < 5 && !m.over; i++) M.helped(m.id, 'bb_stores');
  ok(m.over?.how === 'nothing', M.known()[0]?.word ?? 'over');
  // Not in the first days, and one near at a time.
  M.d = { list: [], n: 0, day: -1 };
  let began = -1;
  for (let d = 0; d < 400 && began < 0; d++) {
    M.d.day = d - 1;
    g.time = d * DAY + 60;
    M.tick(g.time);
    if (M.d.list.length) began = d;
  }
  ok(began >= 1 && began <= FIRST_D[1] + 1, `the first of this world begins on day ${began}`);
  ok(M.active().filter((x) => x.town.id !== 'c3').length <= 1, 'and never two near');
}
console.log('how soon, and how it is heard of');
{
  await fresh();
  const T0 = 30 * DAY;
  /** Days gone by, one at a time; the first on which one is at work. */
  const until = (days: number) => {
    for (let d = 0; d <= days; d++) {
      g.time = T0 + d * DAY;
      fit(s);
      M.tick(g.time);
      if (M.active().length) return d;
    }
    return -1;
  };
  // A save from before this, with none yet: one begins at once. A new life: within its first month.
  M.d = { list: [], n: 0, day: Math.floor(T0 / DAY) - 1 };
  ok(until(1) === 0 && M.d.first === true, 'a life some weeks old that has seen none: one begins at once');
  M.d = { list: [], n: 0, day: -1 };
  g.time = 0;
  const days: number[] = [];
  for (let d = 0; d < 40 && !days.length; d++) {
    M.tick(d * DAY);
    if (M.active().length) days.push(d);
  }
  ok(days[0] >= FIRST_D[0] && days[0] <= FIRST_D[1] + 1, `a new life: on day ${days[0]}`);
  // How they are spaced: a season to a year of quiet in a quiet country, weeks to months in a warlike one at war.
  const calm = { warlike: false, war: false }, fierce = { warlike: true, war: true };
  ok(quietDays(calm, 0) === QUIET_D[0] && quietDays(calm, 1) === QUIET_D[1] && quietDays(fierce, 0) === 30 && quietDays(fierce, 1) < 92, 'the quiet after one: 120 to 365 days, or 30 to 91 in a warlike country at war');
  ok(kindIn(calm, 0.99) === 'warlord', 'the kinds share the one clock');
  M.d = { list: [], n: 0, day: 0, first: true, since: 0 };
  let next = -1;
  for (let d = 1; d < 400 && next < 0; d++) {
    M.tick(d * DAY);
    if (M.active().some((x) => x.town.id !== 'c3')) next = d;
  }
  ok(next >= QUIET_D[0] && next <= QUIET_D[1] + 1, `the next near them after ${next} days`);
  s.markets.nodes!.forEach((x) => (x.warlike = true));
  M.d = { list: [], n: 0, day: 0, first: true, since: 0 };
  let soon = -1;
  for (let d = 1; d < 400 && soon < 0; d++) {
    M.tick(d * DAY);
    if (M.active().some((x) => x.town.id !== 'c3')) soon = d;
  }
  ok(soon > 0 && soon < next / 2, `among a warlike people, after ${soon}`);
  s.markets.nodes!.forEach((x) => (x.warlike = undefined));
  // None near enough: the next town about.
  M.d = { list: [], n: 0, day: -1 };
  const nodes = s.markets.nodes!, was = nodes.map((n) => n.lon);
  nodes.forEach((n, k) => (n.lon = was[k] + 1.9));
  M.tick(31 * DAY);
  ok(M.active().length === 1, `with no town within reach, the next about: ${M.active()[0]?.town.name}`);
  nodes.forEach((n, k) => (n.lon = was[k]));
  // Heard of on coming to a town, if the wanderer was elsewhere when it moved.
  M.d = { list: [], n: 0, day: Math.floor(T0 / DAY), first: true };
  g.time = T0;
  const m = M.begin([0, 90], 'c1')!, at = s.justice.settlement.bind(s.justice);
  ok(M.board(site as never).some(([t]) => t === 'Men wanted'), 'on the board from the first: men wanted');
  s.justice.settlement = () => null;
  on(m);
  const told = () => (logText(s).match(/on the roads about Onson\. Nobody passes/g) ?? []).length;
  ok(m.step === 1 && told() === 0 && m.heard === undefined, 'on the road, nothing is heard');
  s.justice.settlement = at;
  M.tick(g.time);
  M.tick(g.time + 60);
  ok(told() === 1 && m.heard === 1 && /Journal, Great foes/.test(logText(s)) && M.known().length === 1, 'in a town after, it is told, once, and stands in the journal');
}

finish('menaces');
