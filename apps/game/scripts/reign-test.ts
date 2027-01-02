/**
 * In a warlord's place, and a crown after it (docs/design/great-foes.md; rules/reign.ts, game/story/reign.ts, game/story/crown.ts): the three ways
 * to it, tolls and villages, those who are sent and those who turn, a town taken, emptied or kept, a realm of one's own with its army, taxes,
 * peace and end; and saving.
 */
import { Skills } from '../src/actors/components';
import { GOODS } from '../src/actors/data/goods';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { Needs } from '../src/actors/needs';
import { checkSave } from '../src/game/migrate';
import * as R from '../src/rules/reign';
import { KINDS } from '../src/rules/menace';
import type { MarketNode, RealmNode } from '../src/worker/protocol';
import { finish, flatSession, FX, FY, ok, townAt } from './harness';

const DAY = 86400;
(globalThis as unknown as { window: unknown }).window = { setTimeout: () => 0 };
console.log('the numbers');
ok(R.tollOf(3000, 50, 0) > 190 && R.tollOf(3000, 20, 0) < R.tollOf(3000, 50, 0), `a town's roads bring in ${R.tollOf(3000, 50, 0)} a day, with fifty men on them`);
ok(R.comesIn(90, 0.5) < R.comesIn(10, 0.5) / 2, `wanted a little, they come every ${Math.round(R.comesIn(12, 0.5))} days; a great deal, every ${Math.round(R.comesIn(95, 0.5))}`);
ok(R.watchOf(3000, 'town', 0) < 80 && R.watchOf(3000, 'town', 5) < R.watchOf(3000, 'town', 0) && R.watchOf(60000, 'city', 0) > 600, `${R.watchOf(3000, 'town', 0)} on a town's walls, and ${R.watchOf(60000, 'city', 0)} on a city's`);
ok(KINDS.warlord.steps.length === 5, 'his five steps');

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
const skill = (s: S, o: Record<string, number>) => void Object.assign(s.player!.get(Skills)!.d.levels, o);
const well = (s: S): void => {
  const h = s.player!.get(Health)!;
  for (const w of [...h.d.wounds]) h.d.wounds.splice(h.d.wounds.indexOf(w), 1);
};

const said = (s: S, re: RegExp): string => s.hud.log.map((l) => l.text).filter((l) => re.test(l)).pop() ?? 'nothing said of it';
const at = (s: S, id: string | null) => ((s.justice as unknown as { settlement: () => unknown }).settlement = () => (id ? { id, name: s.markets.at(id)!.name } : null));
const text = (s: S) => [...s.reign.sections(), ...s.crown.sections()].flatMap((x) => [x.title, ...x.lines, ...x.acts.map((a) => `[${a.label}${a.why ? `: ${a.why}` : ''}]`)]).join(' ');
const clean = (s: S) => ok(!/undefined|NaN|[{}]/.test(text(s)), text(s).slice(0, 900));
const days = (s: S, n: number): void => {
  for (let i = 0; i < n * 4; i++) {
    s.game.time += DAY / 4;
    fed(s);
    s.game.updateHud();
  }
  s.reign.tick();
  s.crown.tick();
};
const villages = (s: S) => ((s.quests as unknown as { countryOf: () => unknown }).countryOf = () => ({ towns: ['Wick', 'Stubb', 'Ham', 'Thorpe', 'Combe'].map((name, i) => ({ id: `v${i}`, name, tier: 'village', km: 5, lon: s.markets.at('c1')!.lon + 0.03 + i * 0.01, lat: s.markets.at('c1')!.lat })), beasts: [] }));
/** A band of one's own on the roads. */
const begun = async (men = 50) => {
  const s = await land();
  villages(s);
  at(s, null);
  s.warband.trial(men);
  s.reign.act('reign:begin');
  return s;
};

console.log('come by');
{
  const s = await begun(), m = s.reign.mine()!;
  ok(!!m && m.mine === true && m.step === 1 && s.reign.d.near.length === 2, `${said(s, /zzz/) && m.who.by}, about ${m?.town.name}, with ${s.reign.d.near.map((n) => n.name).join(' and ')}`);
  ok(s.markets.mods(s.markets.at('c1')!).why.includes(m.who.by) && !s.menaces.known().length && !s.menaces.destinations().length && !s.menaces.notices({ id: 'c1', name: 'Onson', lon: m.town.lon, lat: m.town.lat, places: [{ id: 'x', name: 'the inn', kind: 'inn' }] } as never).length, 'the market feels it, and nobody is set to hunt themselves');
  clean(s);
  const d = JSON.parse(JSON.stringify({ reign: s.reign.export(), menaces: s.menaces.export() }));
  ok(!checkSave(d as never).some((x) => /hold is damaged/.test(x)) && checkSave({ reign: { dread: 'x' } } as never).some((x) => /hold is damaged/.test(x)), 'its part of a save is looked over');
  const u = await land();
  u.menaces.import(d.menaces);
  u.reign.import(d.reign);
  ok(u.reign.mine()?.next === Infinity && u.reign.d.near.length === 2, 'and it is kept');
}
for (const known of [true, false]) {
  // He dies in his hold, with his men about.
  const s = await land();
  villages(s);
  at(s, null);
  const m = s.menaces.begin([0, 200], 'c1')!;
  m.step = 2;
  m.strength = 70;
  if (known) m.serve = { trust: 70, since: 0, top: 2, did: 4, free: 0, paid: 0, seen: 0 };
  skill(s, { leadership: known ? 60 : 0, intimidation: 0 });
  ok(s.reign.slain(m, 5) && !m.over && /looking at you/.test(text(s)), text(s));
  const t = s.reign.act('reign:claim');
  if (known) {
    ok(m.over?.how === 'taken' && s.reign.mine()?.step === 2 && s.warband.b!.men === R.stays(70) && s.reign.d.near.length === 2, t);
    ok(s.warband.officer('captain')?.p.id === m.camps[1].who.id, `${s.warband.officer('captain')?.p.name} is captain still`);
  } else ok((m.over?.how as string) === 'you' && !s.reign.mine(), t);
}
{
  // He falls to another, and they choose.
  const s = await land();
  villages(s);
  const m = s.menaces.begin([0, 200], 'c1')!;
  m.step = 3;
  m.serve = { trust: 90, since: 0, top: 3, did: 9, free: 0, paid: 0, seen: 0 };
  s.menaces.end(m, 'realm');
  ok(s.reign.d.offer?.how === 'fell', said(s, /hats in their hands/));
  s.reign.act('reign:claim');
  ok(!!s.reign.mine() && s.warband.b!.men > 20, 'and are the wanderer\'s');
}
{
  const s = await land(), m = s.menaces.begin([0, 200], 'c1')!;
  ok(!s.reign.slain(m, 1), 'with nobody to see it, he is only dead');
  s.reign.slain(m, 3);
  s.game.time += 3 * 3600;
  s.reign.tick();
  ok(m.over?.how === 'you' && !s.reign.d.offer, 'and those nobody speaks to go home');
}

console.log('what he did');
{
  const s = await begun(), r = s.reign, m = r.mine()!, d0 = r.d.dread;
  days(s, 3);
  ok(r.d.chest > 50 && s.warband.owed() < s.warband.perDay() * 1.5, `after three days there is ${Math.round(r.d.chest)} in the chest, and the men are paid`);
  const t = r.act('reign:tithe:v0');
  ok(r.d.paying.length === 1 && m.step === 2 && !!r.sections()[1].acts[0].why, t);
  r.d.rest = 0;
  ok(/bark|dog/.test(r.act('reign:burn:v1')) && m.burnt.length === 1 && s.menaces.flight() === m, 'burnt, and its people on the roads');
  r.d.rest = 0;
  r.act('reign:shelter:v2');
  ok(r.d.dread > d0 + 8 && m.step === 3, `wanted the more for it: ${Math.round(r.d.dread)}`);
  const inv = s.player!.get(Inventory)!, c0 = inv.money();
  r.act('reign:draw');
  ok(inv.money() > c0, 'what is left is the wanderer\'s');
  clean(s);
}

console.log('those who come');
{
  const s = await begun(), r = s.reign;
  r.d.dread = 14;
  r.d.comes = s.game.time;
  s.warband.b!.stays = true;
  r.tick();
  ok(r.people().length >= 2 && [...s.people.everyone()].some((x) => x.p.homeId === 'war:sent' && x.fight?.intent === 'arrest'), said(s, /a price on you/));
}
{
  const s = await begun(), r = s.reign, n = r.d.near[0];
  n.v = 10;
  days(s, 1);
  ok(!!n.seen, said(s, /three nights/));
  const men = s.warband.b!.men;
  for (let i = 0; i < 200 && r.d.near.includes(n); i++) {
    n.v = 10;
    r.d.comes = s.game.time + 99 * DAY;
    (r as unknown as { daily: (d: number) => void }).daily(1000 + i);
  }
  ok(!r.d.near.includes(n) && s.warband.b!.men < men && !s.warband.officer('captain'), said(s, /Nothing in it/));
}
{
  const s = await begun(), r = s.reign;
  let b = null as typeof s.battles.b;
  for (let i = 0; i < 40 && !b; i++) {
    s.game.time += DAY;
    fed(s);
    r.d.dread = 95;
    r.d.comes = s.game.time;
    for (const x of [...s.people.everyone()]) if (x.fight) s.people.drop(x);
    r.tick();
    b = s.battles.b;
  }
  ok(b?.cause === 'column' && b.side === 'field' && b.stage === 'place', b?.log[0] ?? 'no soldiers');
}

console.log('the town');
const through = (s: S, win: boolean) => {
  const b = s.battles.b!;
  s.battles.answer(s.battles.options()[0].id);
  if (b.stage === 'lead') s.battles.answer('captain');
  if (win) b.lean = 0.6;
  else b.lean = -0.6;
  b.turn = 3;
  well(s);
  s.battles.answer(s.battles.options()[0].id);
  return b;
};
const taken = async () => {
  const s = await begun(90);
  s.reign.d.gate = true;
  ok(/easy|come off/.test(text(s)), text(s).match(/To go at it now would be [^.]*/)?.[0] ?? '');
  s.reign.act('reign:march');
  const b = through(s, true);
  ok(s.reign.holds() && !s.law.wanted('c1'), b.log.slice(-3).join(' '));
  s.battles.b = null;
  return s;
};
{
  const s = await taken(), c0 = s.player!.get(Inventory)!.money();
  clean(s);
  const t = s.reign.act('reign:loot');
  ok(!s.reign.mine() && s.player!.get(Inventory)!.money() > c0 + 900 && s.campaigns.d.sacked.c1 !== undefined && !!s.warband.b && s.reign.d.dread > 40, t);
}
{
  const s = await taken(), K = s.crown, was = s.markets.at('c1')!.realm, t = s.reign.act('reign:crown');
  ok(!!K.d && s.markets.at('c1')!.realm === K.d.realm && s.realms.kind(was, K.d.realm) === 'war', t);
  clean(s);
  s.realms.wars = s.realms.wars.filter((w) => w.a.includes(K.d!.realm) || w.d.includes(K.d!.realm));
  s.campaigns.waits = () => false;
  for (const a of s.campaigns.d.armies) {
    Object.assign(a, { at: 'a1', rest: 1e15 });
    delete a.to;
  }
  s.game.time += DAY;
  fed(s);
  s.campaigns.run();
  const a = s.command.army();
  ok(!!a && a.realm === K.d!.realm && a.men > 400 && s.soldiering.army() === a && s.command.sections().length === 1, said(s, /kinds of hat/));
  ok(s.warband.army() === a, 'and one\'s own men are with it');
  const e = s.soldiering.known();
  ok(!e.some((x) => x.id === 'service') && K.known().length === 1, 'in the journal it is a realm, and no service');
  // Taxes, and a feast.
  at(s, 'c1');
  K.act('crown:law:tax:hard');
  const c0 = K.d!.coin, v0 = K.d!.temper.c1;
  K.d!.week = s.game.time - 7 * DAY;
  K.tick();
  ok(K.d!.coin !== c0 && K.d!.temper.c1 > v0, `a week of hard taxes: ${Math.round(K.d!.coin - c0)}, and the town the worse for it (${Math.round(v0)} to ${Math.round(K.d!.temper.c1)})`);
  K.d!.coin = 5000;
  const men = a!.men;
  K.act('crown:levy');
  ok(a!.men === men + R.LEVY.men, 'more called up');
  ok(/an ox/.test(K.act('crown:feast:c1')), 'and a feast');
  const d = JSON.parse(JSON.stringify(K.export()));
  ok(!checkSave({ crown: d } as never).some((x) => /your realm/.test(x)), 'its part of a save is looked over');
  // A peace.
  a!.men = 20000;
  let n = 0;
  while (s.realms.enemies(K.d!.realm).length && n++ < 30) {
    K.d!.asked = undefined;
    K.d!.coin = 5000;
    s.game.time += 3600;
    K.act(`crown:peace:${s.realms.enemies(K.d!.realm)[0]}`);
  }
  ok(!s.realms.atWar(K.d!.realm) && s.markets.at('c1')!.realm === K.d!.realm, `peace, at the ${n}. asking, and the town kept`);
  s.game.time += DAY;
  fed(s);
  s.campaigns.run();
  ok(!s.command.army() && !!K.d && s.soldiering.sworn() && s.warband.near(), 'the army goes home, and one\'s own do not');
  clean(s);
  ok(K.sections().at(-1)!.acts.some((x) => x.id.startsWith('crown:war:')) , 'and there may be another war');
  // The town rises, and it is over.
  K.act('crown:law:tax:hard');
  K.d!.temper.c1 = 100;
  for (let i = 0; i < 60 && K.d; i++) {
    s.game.time += 7 * DAY;
    K.d.temper.c1 = 100;
    K.tick();
  }
  ok(!K.d && s.markets.at('c1')!.realm === was && !s.soldiering.sworn() && !!s.warband.b, said(s, /no towns left/));
}
finish('a warlord, and a crown');
