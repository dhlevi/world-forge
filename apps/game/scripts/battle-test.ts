/**
 * Battles and sieges with the wanderer in them (docs/design/armies.md, stage A5; rules/battle.ts, game/war/battles.ts, game/war/sieges.ts): what
 * one can add, the world waiting, the moments told and chosen, the fight on the ground, what comes of it, the lines about a besieged
 * town, and a day's work on each side of the wall.
 */
import { Skills } from '../src/actors/components';
import { GOODS } from '../src/actors/data/goods';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Needs } from '../src/actors/needs';
import { checkSave } from '../src/game/migrate';
import type { Army } from '../src/game/war/campaigns';
import * as B from '../src/rules/battle';
import * as W from '../src/rules/war';
import type { MarketNode, RealmNode } from '../src/worker/protocol';
import { finish, flatSession, FX, FY, logText, ok, townAt } from './harness';

const DAY = 86400;
// (The journey's next step is called by the test, not by a clock.)
(globalThis as unknown as { window: unknown }).window = { setTimeout: () => 0 };
console.log('the numbers');
ok(B.reach(20, 0) < 0.03 && B.reach(70, 0) < 0.04 && B.reach(95, 0) > 0.12 && B.reach(20, 80) > 0.15 && B.reach(100, 100) <= 0.3, `what one adds: a soldier ${B.reach(30, 0).toFixed(3)}, a legend ${B.reach(95, 0).toFixed(2)}, a great mage ${B.reach(20, 85).toFixed(2)}`);
{
  let close = 0, hopeless = 0, mage = 0;
  for (let i = 0; i < 2000; i++) {
    const l: [number, number, number] = [Math.random(), Math.random(), Math.random()], f = (men: number, lean: number) => W.fight({ men, spirit: 70 }, { men: 4000, spirit: 70 }, l, [lean, 0]).won;
    if (f(4000, 0.02) !== f(4000, 0)) close++;
    if (f(1500, 0.02)) hopeless++;
    if (f(4000, 0.25) !== f(4000, 0)) mage++;
  }
  ok(close > 5 && close < 120 && hopeless === 0 && mage > 400, `of 2000 even battles a soldier turns ${close}, a great mage ${mage}; and nobody the hopeless ones`);
}
ok(['field', 'storm', 'wall'].every((s) => Object.values(B.WAYS).filter((w) => w.sides.includes(s as B.Side) && !w.needs).length >= 4), 'enough to be told in each kind');
ok(B.linesKm(2500) > 0.4 && B.linesKm(2500) < 0.9 && B.linesKm(60000) < 2, `the lines lie ${B.linesKm(2500).toFixed(2)} km out from a small town, and ${B.linesKm(60000).toFixed(2)} from a city`);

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

console.log('told what to do');
{
  const s = await land();
  let shown = 0;
  s.host.battle = () => void shown++;
  const a = meet(s), men = a.men, day = s.campaigns.d.day;
  ok(!!s.campaigns.d.pending && a.men === men, 'two armies meet where the wanderer is, and the world waits');
  s.game.time += DAY;
  s.campaigns.run();
  ok(s.campaigns.d.day === day, 'nothing else of the wars goes on meanwhile');
  s.battles.tick();
  const b = s.battles.b!;
  ok(!!b && shown === 1 && b.side === 'field' && b.stage === 'moment', b.log[0]);
  ok(s.battles.options().length === 2 && /Do as you are told/.test(s.battles.options()[0].label) && s.battles.asks().startsWith('"'), `a soldier is told: ${s.battles.asks()} ${s.battles.options().map((o) => o.label).join(' / ')}`);
  s.battles.answer(s.battles.options()[0].id);
  s.battles.answer('hang');
  ok(b.turn === 2 && b.log.length >= 4 && s.battles.options()[0].id === 'close', b.log.slice(1).join(' '));
  // Kept in the middle of it.
  const d = JSON.parse(JSON.stringify(s.battles.export()));
  ok(!checkSave({ battle: d } as never).some((x) => /battle/.test(x)) && checkSave({ battle: { turn: 1 } } as never).some((x) => /battle/.test(x)), 'its part of a save is looked over');
  well(s);
  s.battles.answer('close');
  await s.battles.begin();
  const f = b.fray!;
  ok(f.mates.length >= 7 && f.foes.length >= 8 && s.battles.people().length === f.mates.length + f.foes.length, `on the ground: ${f.mates.length} beside you, ${f.foes.length} against`);
  ok([...s.people.everyone()].filter((r) => f.foes.includes(r.p.id)).every((r) => r.fight?.intent === 'kill') && [...s.people.everyone()].some((r) => r.fight?.foe === 'player'), 'and they mean it');
  for (const id of f.foes) {
    const r = s.people.person(id);
    if (r) s.people.kill(r);
  }
  s.battles.turn();
  ok(f.over !== undefined && /nobody in front of you/.test(logText(s)), 'the last of them down, a breath');
  s.game.time += 60;
  s.battles.turn();
  ok(shown === 2 && !s.battles.people().length && b.turn === 3, 'and the window again, for the rest');
  well(s);
  s.battles.answer(s.battles.options()[0].id);
  ok(b.stage === 'over' && !s.campaigns.d.pending && a.men < men, b.log[b.log.length - 1]);
  ok(s.soldiering.d.v!.merit > 5, `deeds: ${s.soldiering.d.v!.merit}`);
  s.battles.answer('done');
  ok(!s.battles.b && s.campaigns.d.day > day, 'over, and the world goes on');
}

console.log('asked');
{
  const s = await land();
  meet(s, 2);
  s.battles.tick();
  ok(s.battles.options().length === 4 && !s.battles.options().some((o) => /told/.test(o.label)), `a sergeant chooses: ${s.battles.options().map((o) => o.label).join(' / ')}`);
  skill(s, { longblades: 90 });
  ok(s.battles.options().some((o) => o.id === 'alone'), 'and a legend may go in alone');
  s.soldiering.d.v!.rank = 0;
  ok(s.battles.asked(), 'whatever their rank');
}
{
  // Yielded: a prisoner.
  const s = await land();
  meet(s);
  s.battles.tick();
  const b = s.battles.b!;
  b.turn = 2;
  s.battles.answer('close');
  await s.battles.begin();
  s.state.yielded = true;
  s.battles.turn();
  s.game.time += 5;
  s.battles.turn();
  ok(b.stage === 'taken' && !s.state.yielded, s.battles.options().map((o) => o.label).join(' / '));
  s.player!.get(Inventory)!.earn(500);
  const had = s.player!.get(Inventory)!.money();
  s.battles.answer('ransom');
  ok(b.stage === 'over' && s.player!.get(Inventory)!.money() === had - B.ransom(0), b.log[b.log.length - 1]);
  s.battles.answer('done');
}
{
  // Not there: it is fought without them; and a save with nobody in the fight goes on from after it.
  const s = await land(), a = serve(s, 0);
  (s.soldiering as unknown as { away: () => number }).away = () => 90;
  const b = army(s, 2);
  delete b.to;
  Object.assign(b, { at: 'c1', men: 3000, spirit: 70 });
  (s.campaigns as unknown as { meet: (d: number) => void }).meet(Math.floor(s.game.time / DAY));
  ok(!s.campaigns.d.pending && a.men < a.full, 'a battle one is not at does not wait');
}

{
  // By the testing window.
  const s = await land(), t = s.soldiering;
  ok(/soldier in the army/.test(t.trial('join')) && t.trial('battle') === 'They are here.' && s.battles.b?.stage === 'moment', 'and may be had for the asking, to try it');
}

console.log('the lines');
const besiege = (s: S): Army => {
  const b = army(s, 2), m = s.markets.at('c1')!, own = army(s, 1);
  delete b.to;
  // (The other army a long way off, and staying there.)
  delete own.to;
  Object.assign(own, { at: 'a1', rest: 1e12 });
  Object.assign(b, { at: 'c1', men: 3000, spirit: 70, food: 30, siege: { since: s.game.time, garrison: W.garrisonOf(m.pop, m.tier), stores: 60 } });
  (s.campaigns as unknown as { sieges: () => void }).sieges();
  return b;
};
{
  const s = await land(), m = s.markets.at('c1')!, r = B.linesKm(m.pop), cos = Math.cos((m.lat * Math.PI) / 180), off = (km: number) => m.lon + km / (111.3 * cos);
  besiege(s);
  ok(!!s.sieges.lines(off(r - 0.05), m.lat) && !s.sieges.lines(off(r + 0.05), m.lat), 'there is a line, and a side of it');
  ok(/on foot first/.test(s.aftermath.shutIn() ?? ''), s.aftermath.shutIn() ?? 'free to go');
  s.toTravel();
  ok(s.state.mode === 'local', 'the road is not to be taken from inside it');
  s.travel.placeAt(off(r + 1), m.lat);
  s.toTravel();
  ok((s.state.mode as string) === 'travel', 'and is, from outside');
  ok(/nobody goes through by the road/.test(s.sieges.bars(off(r - 0.05), m.lat) ?? '') && s.sieges.bars(off(r + 0.3), m.lat) === null && s.sieges.areas().length === 1, s.sieges.bars(off(0), m.lat) ?? '');
  // A journey to the town: stopped at the line, and set down there.
  const T = s.travel, cell = (km: number) => {
    const p = T.frame.fromLL(off(km), m.lat);
    return { cx: Math.floor(p[0] / 96), cy: Math.floor(-p[1] / 96) };
  };
  T.steps = [1, 0.8, 0.6, 0.4, 0.2, 0].map((f) => ({ ...cell(r * 1.4 * f), min: 1, way: 'road', km: 0.1 })) as never;
  T.i = 0;
  T.running = true;
  for (let i = 0; i < 6 && T.running; i++) await (T as unknown as { step: () => Promise<void> }).step();
  const at = s.travel.party();
  ok((s.state.mode as string) === 'local' && !s.sieges.lines(...at), 'a journey to it ends at the line, on foot');
  // Across it on foot, as a stranger.
  const inv = s.player!.get(Inventory)!;
  inv.earn(40);
  for (let i = 0; i < 4; i++) inv.stow(makeItem('bread'));
  skill(s, { sneak: 0 });
  let seen = false;
  for (let i = 0; i < 8 && !seen; i++) {
    s.travel.placeAt(off(r + 0.1), m.lat);
    s.sieges.turn();
    s.travel.placeAt(off(r - 0.1), m.lat);
    s.sieges.turn();
    seen = /has you by the arm/.test(logText(s));
  }
  ok(seen, s.hud.log.map((l) => l.text).filter((l) => /by the arm|two fires/.test(l)).pop() ?? 'not seen');
  ok(!!s.voyages.caravans('a1').find((p) => p.to === 'c1')?.why, 'nor does a caravan go there');
}

console.log('a siege, from without');
{
  const s = await land();
  serve(s, 0);
  const b = besiege(s);
  Object.assign(s.soldiering.d.v!, { army: b.id, realm: 2 });
  skill(s, { athletics: 95, mining: 95, sneak: 99 });
  const of = s.sieges.outside(b);
  ok(of.length === 4, of.map((o) => `${o.label}${o.why ? ` [${o.why}]` : ''}`).join('; '));
  for (let i = 0; i < 12 && !(b.siege!.breach ?? 0); i++) {
    s.sieges.d.worked = 0;
    fed(s);
    well(s);
    s.sieges.work('sap', b, { id: 'c1', name: 'Onson' });
    if (!b.siege) break;
  }
  ok((b.siege?.breach ?? 0) > 0, `a mine makes a storming likelier (+${b.siege?.breach})`);
  ok(!!s.sieges.outside(b)[0].why, 'one day\'s work a day');
  for (let i = 0; i < 20 && !s.battles.b; i++) {
    s.sieges.d.worked = 0;
    fed(s);
    well(s);
    s.sieges.work('postern', b, { id: 'c1', name: 'Onson' });
  }
  const x = s.battles.b!;
  ok(x?.side === 'storm', x ? x.log[0] : 'no storm');
  x.turn = 3;
  well(s);
  s.battles.answer(s.battles.options()[0].id);
  ok(['over', 'sack'].includes(x.stage), x.log[x.log.length - 1]);
}

console.log('a siege, from within');
{
  const s = await land(), b = besiege(s), site = { id: 'c1', name: 'Onson' }, gate = { id: 'g', name: 'the gate', kind: 'gate' } as never, inv = s.player!.get(Inventory)!;
  s.aftermath.within = (id) => id === 'c1' && !!s.campaigns.besieger(id);
  ok(s.sieges.optionsAt(gate, 'c1').length === 5, s.sieges.optionsAt(gate, 'c1').map((o) => o.label).join('; '));
  for (let i = 0; i < 5; i++) inv.stow(makeItem('bread'));
  const st = b.siege!.stores;
  ok(s.sieges.act('wall:give', site).length > 5 && b.siege!.stores > st, 'bread given feeds them a while longer');
  skill(s, { masonry: 95, longblades: 80 });
  const food = b.food;
  for (let i = 0; i < 20 && b.food === food && b.siege; i++) {
    s.sieges.d.worked = 0;
    fed(s);
    well(s);
    s.sieges.act('wall:sortie', site);
  }
  ok(b.food < food, 'a sortie burns what they eat');
  const d = JSON.parse(JSON.stringify(s.sieges.export()));
  ok(d.stood.c1.merit > 4 && !checkSave({ sieges: d } as never).some((x) => /sieges/.test(x)), `remembered: ${d.stood.c1.merit}`);
  // Stormed, with the wanderer in it.
  if (b.siege) s.campaigns.assault(b, 0);
  s.battles.tick();
  const x = s.battles.b!;
  ok(x?.side === 'wall', x ? x.log[0] : 'no storm');
  s.campaigns.settle = (lean) => {
    delete s.campaigns.d.pending;
    s.campaigns.falls(b, s.markets.at('c1')!, Math.floor(s.game.time / DAY), true, 'stormed');
    return lean >= -1;
  };
  x.turn = 3;
  well(s);
  s.battles.answer('hang');
  ok(x.stage === 'fallen' && s.battles.options().length === 3, x.log[x.log.length - 2]);
  s.battles.answer('hide');
  ok(x.stage === 'over', x.log[x.log.length - 1]);
}
{
  const s = await land(), b = besiege(s), inv = s.player!.get(Inventory)!, c0 = inv.money();
  s.sieges.stood('c1', 20);
  s.sieges.tick();
  ok(inv.money() === c0, 'nothing while the army is there');
  delete b.siege;
  (s.campaigns as unknown as { sieges: () => void }).sieges();
  s.sieges.tick();
  ok(inv.money() === c0 + 20 * B.THANKS && /a speech/.test(logText(s)), 'and when it has gone, a town that remembers');
}
finish('battles and sieges');
