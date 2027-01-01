/**
 * Serving in an army (docs/design/armies.md, stage A4; rules/soldiering.ts, game/war/soldiering.ts): the camp, taken on, orders, rank and pay,
 * days in the ranks and a battle in them, leave and desertion, hired and for one job, the end of it, and saving.
 */
import { Identity, Skills } from '../src/actors/components';
import { GOODS } from '../src/actors/data/goods';
import { Inventory } from '../src/actors/items/inventory';
import { Needs } from '../src/actors/needs';
import { checkSave } from '../src/game/migrate';
import { checkTemplates, TEMPLATE_BY_ID } from '../src/game/quests/templates';
import type { Quest } from '../src/game/quests/model';
import type { Army } from '../src/game/war/campaigns';
import * as R from '../src/rules/soldiering';
import type { Resident } from '../src/world/population';
import type { MarketNode, RealmNode } from '../src/worker/protocol';
import { finish, flatSession, FX, FY, logText, ok, townAt } from './harness';

const DAY = 86400;
console.log('the numbers');
ok(R.rankFor(0, 0, 0) === 0 && R.rankFor(60, 20, 0) === 1 && R.rankFor(60, 20, 25) === 2 && R.rankFor(500, 60, 60) === 4, 'deeds, opinion and Leadership each have to be there');
ok(R.startRank('noble', undefined) === 3 && R.startRank('minor', undefined) === 2 && R.startRank('peasant', 2) === 2 && R.startRank('peasant', undefined) === 0, 'birth, or an old trade, begins one higher');
ok(R.seasonDays(100, 50) > R.seasonDays(260, 50) && R.seasonDays(300, 50) === R.SEASON.least, `a season from the spring is ${R.seasonDays(100, 50)} days`);
ok(R.hirePay(40, 1.25) > R.hirePay(10, 1) && R.hirePay(10, 1) > R.RANKS[0].pay, 'the hired are paid better than soldiers, and the good ones better still');
ok(Object.keys(R.ORDERS).every((k) => TEMPLATE_BY_ID.has(k)) && !checkTemplates().length, checkTemplates().join('; ') || 'every order is whole');

const land = async () => {
  const s = await flatSession({
    at: [FX, FY], around: 4, sites: [townAt(FX, FY)], world: {
      game: async () => [{ id: 'wolf', density: 1 }],
      requestArea: async (box: { west: number; east: number; south: number; north: number }) => {
        const lon = (box.west + box.east) / 2, lat = (box.south + box.north) / 2;
        return { roads: [], places: [{ id: 'v1', name: 'Nether Wick', tier: 'village', lon: lon + 0.04, lat }, { id: 'v2', name: 'Stubb', tier: 'hamlet', lon, lat: lat + 0.05 }, { id: 'c9', name: 'Ashby', tier: 'town', lon: lon + 0.3, lat }] };
      },
    },
  } as never);
  const [lon, lat] = s.travel.party();
  const node = (id: string, name: string, x: number, realm: number, nb: [number, number][]): MarketNode => ({ id, name, tier: 'town', pop: 3000, lon: lon + x, lat, realm, cond: 60, f: GOODS.map(() => 1), food: 1, nb: nb.map(([i, km]) => [i, km, 0]) } as never);
  s.markets.setMarkets([node('a1', 'Ashford', -0.4, 1, [[1, 30]]), node('c1', 'Onson', 0, 1, [[0, 30], [2, 30]]), node('b1', 'Birkby', 0.4, 2, [[1, 30], [3, 30]]), node('b2', 'Birchwick', 0.8, 2, [[2, 30]])]);
  const realm = (id: number, name: string, nb: number[]): RealmNode => ({ id, name, lon, lat, people: 400000, wealth: id, culture: 0, clim: { warm: 18, cold: 4, precipSummer: 60, precipWinter: 60, windU: 0, windV: 0 }, nb, rel: {}, claims: [] } as never);
  (s.realms as unknown as { harvest: () => number }).harvest = () => 1;
  s.realms.setRealms({ year: 1200, realms: [realm(1, 'Kingdom of Ash', [2]), realm(2, 'Kingdom of Birch', [1])], wars: [] });
  s.events.nextAt = 1e15;
  await s.quests.prepareHere();
  return s;
};
type S = Awaited<ReturnType<typeof land>>;
/** What was last said that has these words in it. */
const line = (s: S, re: RegExp): string => s.hud.log.map((l) => l.text).filter((l) => re.test(l)).pop() ?? 'nothing said of it';
const people = (s: S) => [...s.people.everyone()];
const part = (s: S, a: Army, p: string): Resident | undefined => people(s).find((r) => r.p.id.startsWith(`army:${a.id}:${p}`));
const inv = (s: S) => s.player!.get(Inventory)!;
const has = (s: S, r: Resident, id: string) => s.soldiering.options(r).find((o) => o.id === id);
const say = (s: S, r: Resident, id: string) => s.soldiering.choose(r, id);
const fed = (s: S) => void Object.assign(s.player!.need(Needs).d, { hydrated: 100, hydrationL: 2, stomachL: 0.5, nourish: 100, stomachKcal: 800, reserveKcal: 2000, fatigue: 0, debt: 0 });
/** Some days gone by, with enough to eat. */
const pass = (s: S, n: number): void => {
  for (let i = 0; i < n * 4; i++) {
    s.game.time += DAY / 4;
    fed(s);
    s.game.updateHud();
  }
};
/** At war, with the army of Ash at the town, and its camp beside the wanderer by day. */
const camp = async () => {
  const s = await land();
  s.realms.war(2, 1);
  s.game.time = Math.floor(s.game.time / DAY) * DAY + DAY + 10 * 3600;
  s.campaigns.run();
  const a = s.campaigns.d.armies.find((x) => x.realm === 1)!, ll = s.travel.frame.toLL([(FX + 30.5) * 1.5, -(FY + 0.5) * 1.5]);
  Object.assign(a, { at: 'c1' });
  delete a.to;
  s.campaigns.camp = (x) => (x.id === a.id ? { lon: ll[0], lat: ll[1], key: `${a.at}here` } : null);
  fed(s);
  s.soldiering.turn();
  s.people.update(s.game);
  return { s, a, sgt: part(s, a, 'sergeant')! };
};

console.log('where a camp is');
{
  const s = await land(), c = s.campaigns;
  s.realms.war(2, 1);
  s.game.time += DAY;
  c.run();
  const a = c.d.armies.find((x) => x.realm === 1)!, m = s.markets.at(a.at)!;
  delete a.to;
  const at = c.camp(a)!;
  const km = Math.abs(at.lon - m.lon) * 111 * Math.cos((m.lat * Math.PI) / 180);
  ok(km > 0.9 && km < 2 && Math.abs(at.lat - m.lat) < 0.01, `outside the walls, by a road: ${km.toFixed(1)} km`);
  const d0 = Math.floor(s.game.time / DAY) * DAY;
  a.to = { id: 'b1', left: d0 - DAY, arrives: d0 + 2 * DAY };
  const on = c.camp(a)!;
  s.game.time += 3600;
  ok(on.key !== at.key && c.camp(a)!.lon === on.lon && on.lon > m.lon + 0.05, `on the march it is pitched for the day, along the way (${at.key}, ${on.key}, ${(on.lon - m.lon).toFixed(3)})`);
}

console.log('the camp');
{
  const { s, a, sgt } = await camp();
  const tents = () => [...Array(40)].flatMap((_, i) => [...Array(30)].map((_x, j) => s.game.map.objectName?.(FX + 12 + i, FY - 15 + j, null) ?? '')).filter((n) => /tent/.test(n)).length;
  ok(/Tents in rows/.test(logText(s)), line(s, /Tents in rows/));
  ok(!!sgt && !!part(s, a, 'marshal') && people(s).filter((r) => /^army:/.test(r.p.id)).length >= 9 && part(s, a, 'marshal')!.p.name === a.by, `its marshal ${a.by}, a sergeant, and ${people(s).filter((r) => r.p.id.includes(':soldier:')).length} soldiers`);
  ok(!s.soldiering.options(part(s, a, 'soldier')!).length && s.soldiering.options(sgt).length === 5, s.soldiering.options(sgt).map((o) => o.label).join(' / '));
  const by = a.by, spirit = a.spirit;
  s.people.kill(part(s, a, 'marshal')!);
  s.soldiering.turn();
  ok(a.by !== by && a.spirit < spirit, `the marshal dead, ${a.by} has the army, and it has less heart`);
  const n = tents();
  s.campaigns.camp = () => null;
  s.soldiering.turn();
  s.soldiering.turn();
  ok(n >= 4 && tents() === 0 && !s.soldiering.people().length, `and when it marches, its ${n} tents go with it`);
}

console.log('in the ranks');
const through = (s: S, q: Quest, ways: string[]) => {
  for (let i = 0; i < 8 && q.state === 'active'; i++) {
    const p = s.quests.current(q)!;
    s.quests.resolve(q, p.tasks.some((k) => k.type === 'explore') ? '' : ways.find((w) => p.tasks.some((k) => (k.options ?? []).some((o) => w === o.id || w === `${o.id}:fail`))) ?? '');
  }
};
const told = (s: S) => (s.soldiering as unknown as { spoken: { q: Quest } | null }).spoken?.q;
const orders = (s: S, sgt: Resident, id: string): Quest | null => {
  const v = s.soldiering.d.v!;
  for (let i = 0; i < 200; i++) {
    v.free = 0;
    v.last = undefined;
    v.did++;
    (s.soldiering as unknown as { spoken: null }).spoken = null;
    say(s, sgt, 'so:order');
    const q = told(s);
    if (q && /[{}]|undefined/.test(q.title + q.text)) ok(false, q.text);
    if (q?.template === id) {
      for (const k of ['elder', 'talker', 'man']) if (k in TEMPLATE_BY_ID.get(id)!.roles) q.roles[k] = { kind: 'person', id: 'x', name: 'miller', given: 'Hob', siteId: 'v1', siteName: 'Nether Wick', lon: 0, lat: 0 };
      say(s, sgt, 'so:take');
      return q;
    }
  }
  return null;
};
{
  const { s, a, sgt } = await camp(), v = () => s.soldiering.d.v;
  const w = say(s, sgt, 'so:join');
  ok(v()?.kind === 'season' && v()!.rank === 0 && !has(s, sgt, 'so:join'), w);
  ok(s.soldiering.known()[0].lines.length === 3 && !/undefined|NaN/.test(JSON.stringify(s.soldiering.known())), s.soldiering.known()[0].lines.join(' '));
  for (const id of ['ar_picket', 'ar_dispatch', 'ar_forage', 'ar_scout']) {
    const q = orders(s, sgt, id);
    ok(!!q && s.soldiering.order() === q, q ? `${q.title}: ${q.text.slice(0, 90)}` : `no ${id}`);
    if (!q) continue;
    const before = v()!.merit;
    through(s, q, ['fair', 'talk']);
    ok(q.state === 'done' && v()!.merit > before, `done, and ${v()!.merit - before} the better for it`);
  }
  ok(v()!.rank === 1 && /corporal/.test(logText(s)), `risen: ${R.RANKS[v()!.rank].name}`);
  ok(/Leadership/.test(say(s, sgt, 'so:rise')), say(s, sgt, 'so:rise'));
  s.player!.get(Skills)!.d.levels.leadership = 30;
  for (const id of ['ar_store', 'ar_runaway', 'ar_picket']) through(s, orders(s, sgt, id)!, ['talk']);
  ok(v()!.rank === 2, `with Leadership, ${R.RANKS[v()!.rank].name}`);
  const q = orders(s, sgt, 'ar_rescue');
  ok(!!q && /two|one/.test(say(s, sgt, 'so:men')) === false, 'a sergeant may take men on an order');
  if (q) through(s, q, []);
  const r0 = v()!.regard, f = orders(s, sgt, 'ar_forage')!;
  through(s, f, ['warn', 'lie:fail']);
  ok(v()!.regard < r0, 'a lie found out is remembered');
  // Pay, food and days in the ranks.
  const c0 = inv(s).money(), t0 = s.game.time;
  v()!.free = 0;
  console.log(`  ${say(s, sgt, 'so:stay:7')}`);
  ok(s.game.time - t0 >= DAY && !s.state.dead && s.soldiering.owed() > 0, `${Math.round((s.game.time - t0) / DAY)} days, and ${s.soldiering.owed()} owed`);
  const owed = s.soldiering.owed(), s2 = part(s, a, 'sergeant') ?? sgt;
  say(s, s2, 'so:pay');
  ok(inv(s).money() === c0 + owed && s.soldiering.owed() === 0, 'paid, and the book is straight');
  // A battle, with the wanderer in it.
  const m = v()!.merit;
  delete v()!.asked;
  s.campaigns.onFought(a, true, 'Onson');
  ok(v()!.merit >= m && /in the line before Onson/.test(logText(s)), line(s, /in the line/));
  // Kept in a save.
  const d = JSON.parse(JSON.stringify(s.soldiering.export())), t = await land();
  t.soldiering.import(d);
  ok(!checkSave({ soldiering: d } as never).some((x) => /army/.test(x)) && checkSave({ soldiering: { v: 3 } } as never).some((x) => /army/.test(x)), 'its part of a save is looked over');
  ok(t.soldiering.d.v?.rank === v()!.rank && t.soldiering.d.v.army === a.id && !!t.soldiering.d.camps[a.id], 'and it is kept in a save, and the camp with it');
  // Out of it at the end.
  v()!.until = s.game.time;
  s.soldiering.tick();
  ok(!v() && s.soldiering.d.past[0].how === 'served' && /discharge/.test(logText(s)), s.soldiering.known().map((x) => x.lines.join(' ')).join(' '));
}

console.log('leave, and none');
{
  const { s, a, sgt } = await camp(), v = () => s.soldiering.d.v;
  s.player!.get(Identity)!.d.standing = 'noble';
  say(s, sgt, 'so:join');
  ok(v()!.rank === 3, `one of good birth is ${R.RANKS[3].name} from the first`);
  say(s, sgt, 'so:leave');
  (s.soldiering as unknown as { away: () => number }).away = () => 80;
  pass(s, 5);
  s.soldiering.tick();
  ok(v()!.absent === undefined && !!has(s, sgt, 'so:leave')?.why, 'away with leave is no matter; and it is not had twice');
  pass(s, 4);
  s.soldiering.tick();
  pass(s, 3);
  s.soldiering.tick();
  ok(!!v()?.warned && /overdue/.test(logText(s)), 'gone past it, one is called for');
  pass(s, 5);
  s.soldiering.tick();
  ok(!v() && s.desertion.wanted && s.desertion.d!.realm.id === 'k1' && s.quests.active().some((q) => q.template === 'tpl_deserter'), 'and then is a deserter, with a name to clear');
  ok(s.desertion.wants(sgt) && s.soldiering.options(sgt).length === 1, s.soldiering.options(sgt)[0].label);
  say(s, sgt, 'so:term');
  ok(!s.desertion.wanted && a.men > 0, 'who may come back, and serve out the term');
}

console.log('for pay');
{
  const { s, sgt } = await camp(), v = () => s.soldiering.d.v;
  ok(/30 days/.test(has(s, sgt, 'so:hire:1')!.label), has(s, sgt, 'so:hire:1')!.label);
  say(s, sgt, 'so:hire:1');
  ok(v()!.kind === 'hired' && Math.round((v()!.until - v()!.since) / DAY) === 30, 'hired by the month');
  s.game.time += 7 * DAY;
  ok(s.soldiering.owed() === v()!.pay, `a week is ${v()!.pay}`);
  say(s, sgt, 'so:quit');
  ok(!v() && !s.desertion.wanted && !!has(s, sgt, 'so:join')?.why, `walking out is not desertion, but: ${has(s, sgt, 'so:join')?.why}`);
}
{
  const { s, sgt } = await camp(), c0 = inv(s).money();
  const t = say(s, sgt, 'so:job'), q = told(s)!;
  ok(!!q && /nothing else is asked/.test(t), t);
  for (const k of ['elder', 'talker', 'man']) if (k in TEMPLATE_BY_ID.get(q.template)!.roles) q.roles[k] = { kind: 'person', id: 'x', name: 'miller', given: 'Hob', siteId: 'v1', siteName: 'Nether Wick', lon: 0, lat: 0 };
  say(s, sgt, 'so:take');
  s.game.time += 2 * DAY;
  s.soldiering.tick();
  ok(s.soldiering.d.v?.kind === 'job', 'in hand');
  through(s, q, ['fair', 'talk']);
  ok(!s.soldiering.d.v && inv(s).money() > c0 && !s.soldiering.d.past.length, `and done, for ${inv(s).money() - c0}, and nothing owed on either side`);
}
{
  const { s } = await camp(), barracks = { id: 'p', name: 'barracks', kind: 'barracks', role: 'barracks' } as never;
  (s.realms as unknown as { hereRealm: () => number }).hereRealm = () => 1;
  ok(s.soldiering.optionsAt(barracks).length === 4, 'at a barracks too');
  const t = s.soldiering.act('muster:join');
  ok(!!s.soldiering.d.v && /12 days to come up/.test(t), t);
  s.realms.wars.length = 0;
  s.campaigns.d.armies = [];
  s.soldiering.tick();
  ok(!s.soldiering.d.v && s.soldiering.d.past[0].how === 'peace', 'and the peace sends everyone home');
}
finish('soldiering');
