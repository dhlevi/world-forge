/**
 * A company of soldiers, and an army (docs/design/armies.md, stage A6; rules/warband.ts, game/war/warband.ts, game/war/command.ts): what it costs
 * and is worth, raised in a town, kept on the road, paid and fed or not, hired out, in a battle; a captain's, and the realm's wagons; those
 * who were not paid; the marshal's orders, the court's trust; and saving.
 */
import { Skills } from '../src/actors/components';
import { GOODS } from '../src/actors/data/goods';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { Needs } from '../src/actors/needs';
import { checkSave } from '../src/game/migrate';
import type { Army } from '../src/game/war/campaigns';
import * as R from '../src/rules/soldiering';
import * as C from '../src/rules/warband';
import type { MarketNode, RealmNode } from '../src/worker/protocol';
import { finish, flatSession, FX, FY, logText, ok, townAt } from './harness';

const DAY = 86400;
(globalThis as unknown as { window: unknown }).window = { setTimeout: () => 0 };
console.log('the numbers');
{
  const week = (n: number, q: number) => n * (C.wageOf(q) + C.FOOD_COPPER) * 7 + 7 * 40, pay = (n: number, q: number, f: number) => n * C.PRICE(q, f);
  ok(pay(40, 25, 0) > week(40, 25) && pay(40, 25, 0) < week(40, 25) * 1.35, `forty men cost ${Math.round(week(40, 25))} a week and bring in ${Math.round(pay(40, 25, 0))}; with a name, ${Math.round(pay(40, 25, 60))}`);
  ok(C.mostFor(0) >= C.LEAST && C.mostFor(50) >= 80 && C.mostFor(100) === 150, `Leadership 0 holds ${C.mostFor(0)}, 50 holds ${C.mostFor(50)}, 100 holds ${C.mostFor(100)}`);
  ok(C.granted(45, 30) >= 20 && C.granted(90, 60) === 60, 'a captain is given 20 to 60');
  ok(R.rankFor(500, 60, 80, 0, 0) === 4 && R.rankFor(500, 60, 80, 0, 60) === 5, 'a marshal has to be known');
}

/** Two realms, and the wanderer in the army of the first, which has an army of the second before it. */
const land = async () => {
  const s = await flatSession({ at: [FX + 300, FY], around: 4, sites: [townAt(FX, FY)] } as never);
  const [lon, lat] = s.travel.frame.toLL([FX * 1.5, -FY * 1.5]);
  const node = (id: string, name: string, x: number, realm: number, nb: [number, number][]): MarketNode => ({ id, name, tier: 'town', pop: 3000, lon: lon + x, lat, realm, cond: 60, f: GOODS.map(() => 1), food: 1, nb: nb.map(([i, km]) => [i, km, 0]) } as never);
  s.markets.setMarkets([node('a1', 'Ashford', -0.4, 1, [[1, 30]]), node('c1', 'Onson', 0, 1, [[0, 30], [2, 30]]), node('b1', 'Birkby', 0.4, 2, [[1, 30]])]);
  const realm = (id: number, name: string, nb: number[]): RealmNode => ({ id, name, lon, lat, people: 400000, wealth: id, culture: 0, clim: { warm: 18, cold: 4, precipSummer: 60, precipWinter: 60, windU: 0, windV: 0 }, nb, rel: {}, claims: [] } as never);
  (s.realms as unknown as { harvest: () => number }).harvest = () => 1;
  s.realms.setRealms({ year: 1200, realms: [realm(1, 'Kingdom of Ash', [2]), realm(2, 'Kingdom of Birch', [1])], wars: [] });
  s.events.nextAt = 1e15;
  s.realms.war(2, 1);
  for (const to = Math.floor(s.game.time / DAY) * DAY + DAY + 10 * 3600; s.game.time < to;) {
    s.game.time = Math.min(to, s.game.time + 6 * 3600);
    fed(s);
    s.game.updateHud();
  }
  s.campaigns.run();
  s.loadAround = async () => true;
  s.campaigns.d.news = [];
  fed(s);
  return s;
};
type S = Awaited<ReturnType<typeof flatSession>>;
function fed(s: S): void {
  Object.assign(s.player!.need(Needs).d, { hydrated: 100, hydrationL: 2, stomachL: 0.5, nourish: 100, stomachKcal: 800, reserveKcal: 2000, fatigue: 0, debt: 0 });
}
const army = (s: S, realm: number): Army => s.campaigns.d.armies.find((x) => x.realm === realm)!;
const skill = (s: S, o: Record<string, number>) => void Object.assign(s.player!.get(Skills)!.d.levels, o);
const well = (s: S): void => {
  const h = s.player!.get(Health)!;
  for (const w of [...h.d.wounds]) h.d.wounds.splice(h.d.wounds.indexOf(w), 1);
};
/** In an army of the first realm, at a rank, with its camp where the wanderer is. */
const serve = (s: S, rank: number): Army => {
  const a = army(s, 1), at = s.travel.party();
  delete a.to;
  a.at = 'c1';
  s.campaigns.camp = (x) => ({ lon: at[0], lat: at[1], key: `${x.at}x` });
  s.campaigns.fieldOf = () => ({ lon: at[0], lat: at[1] });
  s.soldiering.d.v = { army: a.id, realm: 1, kind: 'season', since: s.game.time, until: s.game.time + 100 * DAY, rank, merit: 0, regard: 0, paid: s.game.time, did: 0, free: 0, leave: s.game.time + DAY };
  return a;
};
/** The two armies met. */
const meet = (s: S, rank = 0): Army => {
  const a = serve(s, rank), b = army(s, 2);
  delete b.to;
  Object.assign(b, { at: 'c1', men: 3000, spirit: 70, siege: { since: s.game.time, garrison: 200, stores: 60 } });
  Object.assign(a, { men: 3000, spirit: 70 });
  (s.campaigns as unknown as { meet: (d: number) => void }).meet(Math.floor(s.game.time / DAY));
  return a;
};

const coin = (s: S, n: number) => s.player!.get(Inventory)!.earn(n);
const money = (s: S) => s.player!.get(Inventory)!.money();
const at = (s: S, id: string | null) => ((s.justice as unknown as { settlement: () => unknown }).settlement = () => (id ? { id, name: s.markets.at(id)!.name } : null));
const label = (s: S) => s.warband.sections().flatMap((x) => [x.title, ...x.lines, ...x.acts.map((a) => `[${a.label}${a.why ? `: ${a.why}` : ''}]`)]).join(' ');
const pass = (s: S, n: number, keep = true): void => {
  for (let i = 0; i < n * 4; i++) {
    s.game.time += DAY / 4;
    if (keep) fed(s);
    s.game.updateHud();
  }
  s.warband.tick();
  s.command.tick();
};

console.log('raised');
{
  const s = await land(), w = s.warband;
  skill(s, { leadership: 45 });
  at(s, 'c1');
  ok(w.sections().length === 1 && /To be had in Onson/.test(label(s)), label(s));
  ok(!!w.act('men:10') && !w.b, `not without coin: ${w.act('men:10')}`);
  coin(s, 9000);
  const c0 = money(s), t = w.act('men:10');
  ok(w.b?.men === 10 && money(s) < c0 - 250, t);
  w.act('men:5');
  ok(w.b!.men === 15 && !w.forHire(), 'fifteen are a company');
  const post = w.sections().flatMap((x) => x.acts).find((a) => a.id.startsWith('post:') && !a.why);
  ok(!!post && !!w.act(post.id) && w.b!.officers.length === 1, post?.label ?? 'nobody for a post');
  w.act('food:14');
  ok(w.days() > 12 && w.days() < 16, `food for ${w.days().toFixed(1)} days`);
  ok(!/undefined|NaN/.test(label(s)), label(s).slice(0, 700));
  at(s, null);
  // On the road: they fall in, and where the road is left, they camp.
  const [lon, lat] = s.travel.party();
  s.warband.turn();
  ok(/makes its camp/.test(logText(s)) && w.people().length >= 8 && w.has(w.b!.officers[0].p.id), `their camp, with ${w.people().length} about it`);
  s.state.mode = 'travel';
  s.travel.placeAt(lon + 0.01, lat);
  ok(w.step(10) > 0 && w.b!.along === true && Math.abs(w.b!.at.lon - lon - 0.01) < 1e-3 && w.road() === 0 && !w.people().length, 'they fall in behind, and slow the way, and robbers let them go by');
  w.b!.men = 20;
  w.b!.stays = true;
  w.b!.along = false;
  s.travel.placeAt(lon + 0.2, lat);
  ok(w.step(10) === 0 && !w.near() && w.destinations().length === 1, `left behind: ${w.destinations()[0]?.note}`);
  s.travel.placeAt(lon + 0.01, lat);
  delete w.b!.stays;
  s.state.mode = 'local';
  // A week: fed, paid.
  const food = w.b!.food, had = money(s);
  pass(s, 8);
  ok(w.b!.food < food && money(s) < had && w.owed() < w.perDay() * 3, `a week costs ${had - money(s)}`);
  const d = JSON.parse(JSON.stringify(w.export()));
  ok(!checkSave({ warband: d } as never).some((x) => /company of soldiers/.test(x)) && checkSave({ warband: { b: {} } } as never).some((x) => /company of soldiers/.test(x)), 'its part of a save is looked over');
  const u = await land();
  u.warband.import(d);
  ok(u.warband.b!.men === w.b!.men && u.warband.b!.officers[0].p.name === w.b!.officers[0].p.name, 'and it is kept');
}

console.log('not paid');
{
  const s = await land(), w = s.warband;
  w.trial(30);
  const inv = s.player!.get(Inventory)!;
  inv.loseAll();
  at(s, null);
  w.b!.food = 1e5;
  let n = 0;
  while (w.b && n++ < 120) pass(s, 1);
  ok(!w.b && n > 20 && n < 110 && w.d.grudges.length === 2, `unpaid, they hold together for ${n} days, and two of them do not forget it: ${w.d.grudges.map((g) => `${g.p.name}, ${g.sum}`).join('; ')}`);
  w.d.grudges[0].next = s.game.time;
  const g = w.d.grudges[0];
  w.tick();
  const r = s.people.person(g.p.id);
  ok(!!r && r.fight?.intent === 'rob' && w.people().length >= 3, s.hud.log.map((l) => l.text).filter((l) => /remember us/.test(l)).pop() ?? 'nobody came');
  w.robbed(r!.p.homeId);
  ok(w.d.grudges.length === 1, 'paid in that way, it is over');
  coin(s, 5000);
  at(s, 'c1');
  ok(/wax seal/.test(w.act('amends:0')) && !w.d.grudges.length, 'or by a carter');
}
{
  const s = await land(), w = s.warband;
  w.trial(30);
  coin(s, 20000);
  at(s, null);
  w.b!.paidTo = s.game.time - 20 * DAY;
  ok(w.sections()[0].acts.filter((a) => a.sure).length === 2, 'parting is asked twice');
  w.act('off');
  ok(!w.b && !w.d.grudges.length, 'paid off, nobody minds');
  w.trial(30);
  w.b!.food = 0;
  w.b!.mood = 50;
  w.b!.paidTo = s.game.time;
  for (let i = 0; i < 12 && w.b; i++) pass(s, 1);
  ok(!w.b || w.b.mood < 20, 'hungry, they do not last long');
}

console.log('hired out');
{
  const s = await land(), w = s.warband;
  w.trial(40);
  const a = meet(s, 0), v0 = s.soldiering;
  s.campaigns.d.pending = undefined;
  s.battles.b = null;
  v0.d.v = null;
  s.soldiering.turn();
  s.people.update(s.game);
  const sgt = [...s.people.everyone()].find((r) => r.p.id.startsWith(`army:${a.id}:sergeant`))!, o = v0.options(sgt).filter((x) => /company/.test(x.id));
  ok(o.length === 3 && o.every((x) => !x.why) && !!v0.options(sgt).find((x) => x.id === 'so:join')?.why, o[0]?.label ?? 'no offer');
  const t = v0.choose(sgt, 'so:company:30');
  ok((v0.d.v as unknown as { band?: boolean } | null)?.band === true && w.army()?.id === a.id, t);
  let opened = 0;
  s.host.warband = () => void opened++;
  ok(v0.options(sgt).some((x) => x.id === 'so:band') && v0.choose(sgt, 'so:band') === 'They are where you left them.' && opened === 1, 'their window can be asked for in the camp');
  s.game.time += 7 * DAY;
  ok(Math.abs(v0.owed() - w.price()) < 3, `a week of it is ${w.price()}`);
  s.game.time -= 7 * DAY;
  // In a battle.
  Object.assign(a, { men: 400, spirit: 70 });
  Object.assign(army(s, 2), { men: 400, spirit: 70, at: 'c1' });
  (s.campaigns as unknown as { meet: (d: number) => void }).meet(Math.floor(s.game.time / DAY));
  s.battles.tick();
  const b = s.battles.b!;
  ok(b.stage === 'place' && s.battles.options().length === 3, `${s.battles.asks()} ${s.battles.options().map((x) => x.label).join(' / ')}`);
  s.battles.answer('front');
  ok(b.stage === 'lead' && s.battles.options().length === 2, s.battles.options().map((x) => x.label).join(' / '));
  s.battles.answer('captain');
  ok((b.stage as string) === 'moment' && (b.lean ?? 0) > 0.05, `forty good men among four hundred are worth ${b.lean?.toFixed(2)}`);
  b.turn = 2;
  s.battles.answer('close');
  await s.battles.begin();
  ok(b.fray!.mates.includes(w.officer('captain')!.p.id) && b.fray!.mates.length >= 7, 'and those beside one are one\'s own');
  for (const id of b.fray!.foes) {
    const r = s.people.person(id);
    if (r) s.people.kill(r);
  }
  s.battles.turn();
  s.game.time += 60;
  s.battles.turn();
  well(s);
  s.battles.answer(s.battles.options()[0].id);
  ok(/Of your company/.test(b.log.join(' ')) && w.b!.men <= 40, b.log.find((l) => /Of your company/.test(l)) ?? '');
  const f0 = w.b!.fame;
  s.battles.b = null;
  s.game.time = v0.d.v!.until;
  v0.tick();
  ok(!v0.d.v && !!w.b && w.b.fame > f0, 'the term out, they are the wanderer\'s again, and better spoken of');
}

console.log('a captain');
{
  const s = await land(), a = serve(s, 3), w = s.warband, v = () => s.soldiering.d.v!;
  skill(s, { leadership: 50 });
  Object.assign(v(), { merit: 155, regard: 32 });
  s.soldiering.credit(10, 1);
  ok(v().rank === R.CAPTAIN && w.b?.kind === 'realm' && w.b.men >= 20 && w.b.men <= 60, `given ${w.b?.men}`);
  ok(w.sections().some((x) => x.title === 'The wagons') && !w.sections().some((x) => x.acts.some((y) => y.id === 'off')), w.sections()[1].lines[0]);
  w.b!.wagons!.due = s.game.time + 2 * DAY;
  w.tick();
  const t = w.act('guard');
  ok(w.b!.wagons!.guard === true, t);
  w.b!.food = 100;
  w.b!.wagons!.due = s.game.time;
  s.o.settings.seed = 'aa';
  w.tick();
  ok(w.b!.food !== 100 || /have been taken/.test(logText(s)), s.hud.log.map((l) => l.text).filter((l) => /wagons/.test(l)).pop()!);
  // Gone to meet them.
  await s.quests.prepareHere();
  w.b!.wagons!.due = s.game.time + DAY;
  const q0 = s.quests.active().length, m = w.act('meet');
  ok(s.quests.active().length === q0 + 1 && !/[{}]|undefined/.test(m), m);
  const q = s.quests.active().at(-1)!, food = w.b!.food;
  while (q.state === 'active') s.quests.resolve(q, '');
  ok(w.b!.food > food && !w.b!.wagons!.quest, 'and brought in');
  s.soldiering.d.v!.until = s.game.time;
  s.soldiering.tick();
  ok(!w.b && a.men > 0, 'the service over, they are the realm\'s again');
}

console.log('a marshal');
{
  const s = await land(), a = serve(s, 4), c = s.command, by = a.by;
  skill(s, { leadership: 70 });
  Object.assign(s.soldiering.d.v!, { merit: 300, regard: 45 });
  s.soldiering.credit(1, 0);
  ok(!c.leads() && /a name that is known/.test(R.wanting(4, 300, 45, 70, 0) ?? ''), 'not without a name');
  s.reputation.knownAll = () => ({ warrior: 70, hero: 0 }) as never;
  s.soldiering.credit(1, 0);
  ok(c.leads() && a.led === true && a.second === by && a.by !== by, `${a.by} has the army, and ${a.second} is second`);
  const sec = c.sections()[0];
  ok(sec.acts.some((x) => x.id === 'army:to:b1' && !x.why) && !/undefined|NaN/.test(JSON.stringify(sec)), `${sec.lines.join(' ')} ${sec.acts.map((x) => x.label).join(' / ')}`);
  a.food = 40;
  const days = (n: number) => {
    for (let i = 0; i < n; i++) {
      s.game.time += DAY;
      fed(s);
      s.campaigns.run();
      if (s.campaigns.d.pending) break;
    }
  };
  // The enemy's army out of the way.
  const foe = army(s, 2);
  Object.assign(foe, { at: 'b1', men: 130, full: 130, rest: 1e12 });
  delete foe.to;
  s.soldiering.there = () => false;
  days(3);
  ok(a.at === 'c1' && !a.to, 'it stays where it is till it is told');
  s.soldiering.there = (id) => id === a.id;
  s.campaigns.waits = () => false;
  const t = c.act('army:to:b1');
  ok(a.bound === 'b1', t);
  s.campaigns.d.armies = s.campaigns.d.armies.filter((x) => x !== foe);
  s.campaigns.d.toll[2] = { sent: 1, lost: 1e9 };
  Object.assign(a, { men: 4000, spirit: 70, food: 40 });
  for (let i = 0; i < 8 && !a.siege; i++) days(1);
  ok(!!a.siege && a.at === 'b1', `and then it marches, and sits down before ${s.markets.at(a.at)!.name}`);
  const since = a.siege!.since;
  days(30);
  ok(!!a.siege && a.siege.since === since && !s.campaigns.d.news.some((n) => /thrown back/.test(n.text)), 'and does not storm it till it is told');
  const sg = c.sections()[0];
  ok(sg.acts.some((x) => x.id === 'army:storm') && /To storm it now/.test(sg.lines[1]), sg.lines[1]);
  // The plan of it, asked of the marshal.
  const wait = s.battles as unknown as { sideIn: (p: unknown) => string | null };
  s.campaigns.waits = (p) => !s.battles.b && wait.sideIn(p) !== null;
  a.spirit = 70;
  c.act('army:storm');
  const b = s.battles.b!;
  ok(b?.stage === 'plan' && s.battles.options().length === 3, b ? `${s.battles.asks()} ${s.battles.options().map((x) => x.label).join(' / ')}` : 'no storm');
  const trust = c.d!.trust;
  s.battles.answer('all');
  ok((b.stage as string) !== 'plan' && b.lean !== undefined, b.log.at(-1)!);
  b.stage = 'moment';
  b.turn = 3;
  well(s);
  s.battles.answer(s.battles.options()[0].id);
  ok(c.d!.trust !== trust, `the court hears of it: ${trust} to ${c.d!.trust}`);
  const d = JSON.parse(JSON.stringify(c.export()));
  ok(!checkSave({ command: d } as never).some((x) => /command of the army/.test(x)), 'kept in a save');
  s.battles.b = null;
  c.d!.trust = 10;
  s.game.time += DAY;
  c.tick();
  ok(!s.soldiering.d.v && !c.d && !a.led && a.by === by && s.soldiering.d.past.at(-1)!.how === 'relieved', 'and has somebody else do it, at last');
}
{
  // By the testing window.
  const s = await land();
  ok(/a captain/i.test(s.soldiering.trial('captain')) && !!s.warband.b && /marshal/.test(s.soldiering.trial('marshal')) && s.command.leads(), 'and all of it may be tried');
}
finish('a company and an army');
