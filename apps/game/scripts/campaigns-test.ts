/**
 * The realms' wars on the ground (docs/design/armies.md, stage A1; rules/war.ts, game/war/campaigns.ts): armies raised and marching, a battle, a
 * siege and its end, towns that change hands and what goes with them, a realm's end and its return, the peace, and saving.
 */
import { spoken } from '../src/util';
import * as W from '../src/rules/war';
import type { MarketNode, RealmNode } from '../src/worker/protocol';
import { checkSave } from '../src/game/migrate';
import { GOODS } from '../src/actors/data/goods';
import { finish, flatSession, FX, FY, ok, townAt } from './harness';

const DAY = 86400;
console.log('the numbers');
ok(W.armiesOf(0) === 0 && W.armiesOf(1) === 1 && W.armiesOf(100) === 3 && W.menOf(3e6, 3) > W.menOf(1e5, 1), 'a great realm sends more armies, and greater');
{
  const f = W.fight({ men: 5000, spirit: 70 }, { men: 1000, spirit: 70 }, [0, 1, 0.5]);
  ok(f.won && f.b > f.a, 'five thousand beat one, whatever the luck, and lose less');
  ok(W.stormChance(5000, 70, 300) > W.stormChance(1000, 70, 300) && !W.stormToday(5000, 70, 300, 5, 0), 'the more men, the likelier the walls are carried; and not in the first days');
  ok(W.winter(10, 50) && !W.winter(190, 50) && W.winter(190, -50) && !W.winter(10, 5), 'winter is winter on each side of the world, and none in the south lands between');
  ok(spoken('Kingdom of Ash') === 'the Kingdom of Ash' && spoken('the Free Commons of Holt') === 'the Free Commons of Holt' && spoken('Ruchsolek Raj') === 'Ruchsolek Raj', 'a realm as it is spoken of');
}

/** Two realms on one road: three towns of Ash (the wanderer in the last), two of Birch, and one of Cole off to the side. */
const land = async (save?: unknown) => {
  const s = await flatSession({ at: [FX, FY], around: 2, sites: [townAt(FX, FY)], ...(save ? { save } : {}) } as never);
  const [lon, lat] = s.travel.party();
  const node = (id: string, name: string, x: number, realm: number, pop: number, nb: [number, number][]): MarketNode => ({ id, name, tier: 'town', pop, lon: lon + x, lat, realm, cond: 60, f: GOODS.map(() => 1), food: 1, nb: nb.map(([i, km]) => [i, km, 0, 0]) });
  s.markets.setMarkets([
    node('a1', 'Ashford', -0.8, 1, 5000, [[1, 44]]), node('a2', 'Ashby', -0.4, 1, 3000, [[0, 44], [2, 44]]), node('c1', 'Onson', 0, 1, 2500, [[1, 44], [3, 44]]),
    node('b1', 'Birkby', 0.4, 2, 2500, [[2, 44], [4, 44]]), node('b2', 'Birchwick', 0.8, 2, 4000, [[3, 44], [5, 44]]), node('d1', 'Colne', 1.2, 3, 2000, [[4, 44]]),
  ]);
  const realm = (id: number, name: string, people: number, nb: number[]): RealmNode => ({ id, name, lon, lat, people, wealth: id, clim: { warm: 18, cold: 4, precipSummer: 60, precipWinter: 60, windU: 0, windV: 0 }, nb, rel: {}, claims: [], coin: 'crowns' });
  (s.realms as unknown as { harvest: () => number }).harvest = () => 1;
  s.realms.setRealms({ year: 1200, realms: [realm(1, 'Kingdom of Ash', 300000, [2]), realm(2, 'Kingdom of Birch', 1500000, [1, 3]), realm(3, 'Republic of Cole', 60000, [2])], wars: [] });
  return s;
};
const s = await land(), C = s.campaigns, g = s.game;
const days = (n: number, each?: () => void) => {
  for (let i = 0; i < n; i++) {
    g.time += DAY;
    C.run();
    each?.();
  }
};

console.log('armies');
days(3);
ok(C.d.armies.length === 0, 'none in a land at peace');
s.realms.war(2, 1);
days(1);
ok(C.d.armies.length === 2 && C.d.armies.some((a) => a.realm === 1) && C.d.armies.every((a) => a.men >= 250 && a.by.length > 2), C.d.armies.map((a) => `${a.by}: ${a.men} men of ${a.realm} at ${a.at}`).join('; '));
ok(C.d.armies.find((a) => a.realm === 1)!.at === 'c1' && C.d.armies.find((a) => a.realm === 2)!.at === 'b1', 'gathered in the towns that face each other');
{
  const [w] = C.known();
  ok(w.name === 'The war of the Kingdom of Birch against the Kingdom of Ash' && w.lines.length > 1, `${w.name}: ${w.lines.join(' ')}`);
  ok(C.destinations().length === 2 && !/undefined|NaN/.test(JSON.stringify(C.destinations())), C.destinations().map((d) => `${d.name}: ${d.note}`).join('; '));
  ok(s.events.warHere()?.id === 'k1', 'and the camp by the road is that of the army that lies there');
}
let marched = false, besieged = false;
days(700, () => {
  marched ||= C.d.armies.some((a) => a.to);
  besieged ||= C.d.armies.some((a) => a.siege);
});
ok(marched && besieged, 'they march, and sit down before towns');
ok(C.d.armies.every((a) => a.men >= W.LEAST_MEN && a.food >= 0 && a.food <= W.FOOD_FULL && a.spirit >= 0 && a.spirit <= 100 && Number.isFinite(a.men)), 'their men, food and spirit within bounds');
ok(C.d.news.length > 0 && C.news(...s.travel.party()).length > 0, C.news(...s.travel.party())[0] ?? 'no news');

console.log('a town taken');
{
  const t = await land(), c = t.campaigns, m = () => t.markets.at('c1')!, seed = { id: 'k1', name: 'Kingdom of Ash' };
  c.trial('war');
  const open = t.markets.mods(m()).cond;
  ok(/before Onson/.test(c.trial('siege')) && c.besets(m()) && t.markets.mods(m()).cond < open && t.markets.mods(m()).why.includes('the siege'), 'besieged: bread dear, and the roads shut to carters');
  ok(/before the walls/.test(c.account('c1')[0]), c.account('c1')[0]);
  c.trial('sack');
  ok(m().realm === 2 && t.realms.hereRealm() === 2 && t.markets.mods(m()).why.includes('the sack of the town'), 'fallen: its market is the other realm\'s, and the worse for the sack');
  ok(c.realmNow('c1', seed)?.id === 'k2' && c.realmNow('v9', seed)?.id === 'k2' && c.realmNow('a1', seed)?.id === 'k1', 'and so are its law and that of the villages about it, and no other\'s');
  ok(c.account('c1').length === 2 && c.account('c1').every((x) => !/undefined/.test(x)), c.account('c1').join(' '));
  ok(t.markets.tradeSnapshot(1).taken?.some(([i, r]) => i === 2 && r === 2) === true, 'the worker is told whose it is');
  // Saved, and put back upon the seed's land.
  const d = JSON.parse(JSON.stringify(c.export())), u = await land();
  u.campaigns.import(d);
  u.realms.import(JSON.parse(JSON.stringify(t.realms.export())));
  u.campaigns.run();
  ok(u.markets.at('c1')!.realm === 2 && u.campaigns.d.armies.length === c.d.armies.length, 'saved, and as it was when taken up again');
  ok(checkSave({ campaigns: { day: 1, armies: [{ id: 3 }], held: {}, born: [], news: [] } } as never).some((x) => /armies/.test(x)) && !checkSave({ campaigns: d } as never).some((x) => /armies/.test(x)), 'and a damaged save is known for one');
  // The peace.
  const w = t.realms.wars[0], terms = t.realms.onPeace(w);
  ok(/Onson/.test(terms) && (m().realm === 1 ? /given back/.test(terms) : /for good/.test(terms)), `the peace:${terms}`);
}

console.log('a realm\'s end');
{
  const t = await land(), c = t.campaigns, day = () => Math.floor(t.game.time / DAY);
  t.realms.war(2, 3);
  t.game.time += DAY;
  c.run();
  const a = c.d.armies.find((x) => x.realm === 2)!, colne = t.markets.at('d1')!;
  c.falls(a, colne, day(), false, 'stormed');
  ok(!!t.realms.realm(3)?.gone && !t.realms.atWar(2) && !c.d.armies.some((x) => x.realm === 3), 'its last town lost, it is no more, and its war with it');
  ok(/friends of the Republic of Cole/.test(t.realms.realm(2)?.rebels?.name ?? ''), `and ${t.realms.realm(2)?.rebels?.name} are rebels in the realm that has it`);
  let back = false;
  for (let i = 0; i < 365 * 40 && !back; i++) {
    t.game.time += DAY;
    c.run();
    back = !t.realms.realm(3)?.gone;
  }
  ok(back && colne.realm === 3 && t.realms.atWar(3), `it rises again: ${c.d.news.find((n) => /has risen/.test(n.text))?.text}`);
}
finish('The wars on the ground');
