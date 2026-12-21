/**
 * Witches denounced, and caravans by land (docs/design/justice.md, J10; economy.md, E6): townsfolk
 * naming the wanderer (seen at it, or known) and one of their own to the watch where witchcraft is
 * forbidden, and the court for them; the caravans from a town's market along its trade roads (the
 * fares, leaving at seven, a guard hired only who can fight), the days on the road, and highwaymen
 * and beasts fought on the local map with the caravan's people, the caravan rolling on after (a
 * guard's bonus), or going on without one who leaves it.
 * npx tsx apps/game/scripts/roads-test.ts (exits non-zero on a failure).
 */
import { TILE_M } from '@worldforge/core/local/chunk';
import { OBJECT_TILES } from '@worldforge/core/local/tiles';
import '../src/actors/cast';
import { Skills } from '../src/actors/components';
import { Inventory } from '../src/actors/items/inventory';
import { healthOf } from '../src/world/folk-fight';
import { bubbleTurn } from '../src/game/session-turn';
import type { Resident } from '../src/world/population';
import type { PlaySession } from '../src/game/session';
import type { MarketNode } from '../src/worker/protocol';
import { CARAVAN_HOUR, GUARD_BONUS, GUARD_PAY } from '../src/game/water/voyages';
import { buyProvisions, provisions, provisionsPrice } from '../src/game/town/hospitality';
import { FX, FY, finish, flatSession, logText, ok, person, townAt } from './harness';

const [X, Y] = [FX + 30, FY];
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const dice = (s: PlaySession, ...vs: number[]) => {
  let i = 0;
  (s.game.dice as unknown as { random: () => number }).random = () => vs[Math.min(i++, vs.length - 1)];
};
const forbids = (s: PlaySession, zealous = false) => {
  const site = { id: 'c1', name: 'Onson', tier: 'town', zealous, magic: { necromancy: 'forbidden', enchantment: 'forbidden' } };
  (s as unknown as { settlementSite: () => unknown }).settlementSite = () => site;
};

console.log('denounced');
{
  const s = await flatSession({ at: [X, Y], sites: [townAt(X, Y)], people: [person('Bo', 'farmer', [X + 3, Y]), person('Mab', 'herbalist', [X + 5, Y + 1]), person('Gil', 'guard', [X + 9, Y])] });
  forbids(s);
  const g = s.game, bo = byId(s, 'Bo');
  ok(s.denounce.forbidden().includes('witchcraft'), 'where necromancy and enchantment are forbidden, witchcraft is');
  // Bo saw the wanderer at it.
  s.people.opinions.add(bo.p.id, bo.p.name, 'saw you work witchcraft', -25, g.time, 30, false);
  dice(s, 0.0);
  ok(s.denounce.wanderer(['witchcraft'], g.time) && s.law.charged('c1', 'witchcraft'), 'one who saw it names the wanderer to the watch: a charge of witchcraft');
  ok(/named you to the watch for witchcraft/.test(logText(s)), 'and the wanderer sees the whispering');
  // One of the town named: the herbalist, a wise woman's kind (named; of the suspects; the first of them).
  dice(s, 0.0, 0.5, 0.0);
  const named = s.denounce.folk(['witchcraft'], g.time);
  const gil = byId(s, 'Gil');
  ok(named?.p.id === 'Mab' && s.folkLaw.wanted('Mab') && s.folkLaw.record('Mab')!.crimes[0].kind === 'witchcraft', `one of the town is named: ${named?.p.given} the ${named?.p.trade}`);
  ok(gil.fight?.foe === 'Mab' && gil.fight.intent === 'arrest', 'and the watch come to take them');
  dice(s, 0.99);
  s.folkLaw.taken(gil, byId(s, 'Mab'));
  ok(!s.folkLaw.wanted('Mab') && ((s.folkLaw.record('Mab')?.away ?? 0) > g.time || !!s.folkLaw.record('Mab')?.hanged), 'before the court: the cells (or the fire, where the faith is zealous)');
  s.dispose();
}
{
  const s = await flatSession({ at: [X, Y], sites: [townAt(X, Y)], people: [person('Mab', 'herbalist', [X + 5, Y + 1]), person('Gil', 'guard', [X + 9, Y])] });
  forbids(s, true);
  (s.justice as unknown as { harshness: () => number }).harshness = () => 1.4;
  dice(s, 0.0);
  s.denounce.folk(['witchcraft'], s.game.time);
  dice(s, 0.99);
  s.folkLaw.taken(byId(s, 'Gil'), byId(s, 'Mab'));
  ok(!!s.folkLaw.record('Mab')?.hanged && /to be burned/.test(logText(s)), 'a zealous faith and a harsh law: the fire');
  s.dispose();
}

console.log('caravans');
const node = (id: string, name: string, nb: MarketNode['nb'], tier = 'town'): MarketNode => ({ id, name, tier, pop: 8000, lon: 10, lat: 50, realm: 1, cond: 60, f: [1, 1, 1, 1, 1], food: 1, nb });
const NODES: MarketNode[] = [
  node('A', 'Onson', [[1, 60, 0, 5], [2, 500, 0, 5], [3, 80, 0, -1], [4, 40, 1, 5]]),
  node('B', 'Lowton', [[0, 60, 0, 5]]),
  node('C', 'Faraway', [[0, 500, 0, 5]]),
  node('D', 'Foeholm', [[0, 80, 0, -1]]),
  node('E', 'Seaport', [[0, 40, 1, 5]]),
];
async function road(): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y] });
  s.markets.setMarkets(NODES.map((n) => ({ ...n, nb: n.nb.map((x) => [...x] as [number, number, number, number]) })));
  // (The caravan's place: where the flat map is laid.)
  const here = s.travel.frame.toLL([(X + 0.5) * TILE_M, -(Y + 0.5) * TILE_M]) as [number, number];
  (s.voyages as unknown as { at: () => [number, number] }).at = () => here;
  return s;
}
{
  const s = await road();
  const list = s.voyages.caravans('A');
  ok(list.map((p) => p.toName).join(',') === 'Lowton,Foeholm', `caravans by road to the towns within reach (${list.map((p) => p.toName).join(', ')}), not by sea nor too far`);
  const low = list[0], foe = list.find((p) => p.toName === 'Foeholm')!;
  ok(!!foe.why && /war/.test(foe.why), 'none to a realm at war');
  ok(low.hours === 72 && low.kind === 'caravan' && low.cabin > low.deck, `Lowton: 60 km, three days, walk ${low.deck} or a wagon ${low.cabin} copper`);
  ok(Math.floor((low.sails % 86400) / 3600) === CARAVAN_HOUR && low.sails >= s.game.time, 'it leaves at seven');
  const sk = s.player!.get(Skills)!;
  for (const k of ['longblades', 'shortblades', 'axes', 'clubs', 'polearms']) sk.d.levels[k] = 0;
  ok(!!s.voyages.crewWhy(true), 'one who cannot fight is not hired as a guard');
  sk.d.levels.longblades = 35;
  ok(!s.voyages.crewWhy(true), 'one who can is');
  ok(s.voyages.book('A', low, 'crew') === null && s.voyages.v?.kind === 'caravan' && /hired as a guard/.test(logText(s)), 'hired as a guard to Lowton');
  // Highwaymen: stood and fought on the local map.
  const v = s.voyages.v!;
  v.event = (s.voyages as unknown as { happen: (k: string, r: () => number) => typeof v.event }).happen('bandits', () => 0.3);
  ok(!!v.event && v.event.options.some((o) => o.id === 'stand') && !v.event.options.some((o) => o.id === 'hide'), 'highwaymen: a guard stands, or runs (no hiding)');
  s.voyages.answer('stand');
  ok(!!v.battle && !v.battle.laid, 'stood: the fight to be laid out on the map');
  ok(await s.caravanFight.begin(), 'laid out');
  const b = v.battle!;
  ok(s.state.mode === 'local' && b.wagons.length >= 2 && b.wagons.every(([x, y]) => OBJECT_TILES[s.map.objectAt(x, y, null)]?.name === 'wagon'), `the wagons drawn up (${b.wagons.length})`);
  ok(b.folk.length >= 3 && b.foes.length >= 4, `the caravan's people (${b.folk.length}) and the highwaymen (${b.foes.length})`);
  ok(b.foes.every((id) => !!byId(s, id)?.fight), 'the highwaymen come on, out to rob or kill');
  ok(b.folk.some((id) => byId(s, id)?.fight?.intent === 'defend'), 'the caravan\'s people stand to it');
  // A minute of the fight as the game runs it: blows struck on both sides.
  for (let i = 0; i < 60; i++) {
    s.game.time += 1;
    bubbleTurn(s, s.game.time);
  }
  const hurt = [...b.folk, ...b.foes].filter((id) => (healthOf(byId(s, id), s.game.time).d.wounds.length ?? 0) > 0 || s.people.dead.has(id)).length + (s.health()!.d.wounds.length ? 1 : 0);
  ok(hurt > 0, `the fight goes on as the game runs it (${hurt} hurt)`);
  // (Five highwaymen are a hard fight: the wanderer made whole again, for the rest of the test.)
  const hp = s.health()!;
  hp.d.wounds = [];
  (hp.d as { dead?: unknown }).dead = undefined;
  (s.state as { dead?: unknown }).dead = undefined;
  // A blow struck, and the highwaymen beaten.
  s.caravanFight.struck(b.foes[0]);
  const money0 = s.player!.get(Inventory)!.money();
  for (const id of b.foes) {
    const r = byId(s, id);
    if (!r || s.people.dead.has(id)) continue;
    healthOf(r, s.game.time).die('a test');
    s.people.kill(r);
  }
  s.caravanFight.tick(s.game.time);
  ok(!!b.over && s.player!.get(Inventory)!.money() === money0 + GUARD_BONUS, `over: a guard who fought is given ${GUARD_BONUS} copper`);
  s.game.time += 61;
  s.caravanFight.tick(s.game.time);
  ok(!v.battle && s.state.mode === 'travel' && s.voyages.active, 'the caravan rolls on (the travel map)');
  ok(b.wagons.every(([x, y]) => OBJECT_TILES[s.map.objectAt(x, y, null)]?.name !== 'wagon'), 'the wagons gone with it');
  // Beasts: a pack fought, or left to the guards.
  v.event = (s.voyages as unknown as { happen: (k: string, r: () => number) => typeof v.event }).happen('beasts', () => 0.3);
  s.voyages.answer('stand');
  ok(await s.caravanFight.begin(), 'beasts at the caravan: laid out');
  const bb = v.battle!;
  ok(bb.foes.length >= 1 && bb.foes.every((id) => id.startsWith('b:')), `the beasts come on (${bb.foes.length})`);
  // Gone far from the wagons: the caravan goes on without them.
  s.game.px += 60;
  s.caravanFight.tick(s.game.time);
  ok(!s.voyages.active && /without you/.test(logText(s)), 'one who goes far from the wagons is left behind');
  s.dispose();
}
{
  const s = await road();
  const low = s.voyages.caravans('A')[0];
  s.player!.get(Skills)!.d.levels.longblades = 35;
  s.voyages.book('A', low, 'crew');
  const v = s.voyages.v!;
  let days = 0;
  while (s.voyages.active && days++ < 10) {
    const r = s.voyages.nextDay();
    if (r.event) s.voyages.answer(r.event.options.find((o) => o.id !== 'stand' && o.id !== 'desert')?.id ?? 'wait');
    if (v.battle) {
      v.battle = null;
    }
    if (r.landed || v.done >= v.hours) break;
  }
  const pay = v.pay, money0 = s.player!.get(Inventory)!.money();
  const port = s.voyages.land();
  ok(port?.name === 'Lowton' && pay > 0 && s.player!.get(Inventory)!.money() === money0 + pay * GUARD_PAY, `days on the road to Lowton, and paid off (${pay} days, ${pay * GUARD_PAY} copper): ${logText(s).slice(-120)}`);
  s.dispose();
}

console.log('provisions for the road');
{
  const s = await flatSession({ at: [X, Y] });
  const inv = s.player!.get(Inventory)!;
  const kcal = (days: number) => provisions(days).reduce((t, i) => t + (i.def === 'bread' ? 1200 : i.def === 'cheese' ? 2000 : 1050) * i.qty, 0);
  ok(kcal(1) >= 2000 && kcal(3) / 3 >= 2000, `a day's provisions feed a day (${kcal(1)} kcal; ${Math.round(kcal(3) / 3)} a day for three)`);
  const p1 = provisionsPrice(s, 1), p5 = provisionsPrice(s, 5);
  ok(p1 > 0 && p5 > p1 * 3, `priced by the day (${p1} for one, ${p5} for five)`);
  inv.d.copper = 0;
  inv.d.purse = {};
  ok(/have not got it/.test(buyProvisions(s, 3)), 'not without the coin');
  inv.d.copper = 500;
  const bread0 = inv.d.items.filter((i) => i.def === 'bread').reduce((t, i) => t + i.qty, 0);
  const said = buyProvisions(s, 3);
  const bread = inv.d.items.filter((i) => i.def === 'bread').reduce((t, i) => t + i.qty, 0);
  ok(bread === bread0 + 3 && inv.money() === 500 - provisionsPrice(s, 3) && /Provisions for the road/.test(said), `three days bought and packed: ${said}`);
  s.dispose();
}

finish('witches denounced and the caravans');
