/**
 * A ship of one's own (docs/design/water.md, W6c; game/water/ships.ts, rules/own-ship.ts): bought, crewed, sent where one likes,
 * lying at anchor and rowed ashore from, moored with its dues, worn, mended, sold and lost; her hold and her deck; and kept in a save.
 */
import { Skills } from '../src/actors/components/index';
import { Inventory } from '../src/actors/items/inventory';
import { GOODS } from '../src/actors/data/goods';
import { checkSave } from '../src/game/migrate';
import type { PlaySession } from '../src/game/session';
import type { MarketNode } from '../src/worker/protocol';
import { HULLS, mendCost, soundWords, wayOf } from '../src/rules/own-ship';
import { PLANS } from '../src/rules/ship';
import { finish, flatSession, FX as CX, FY, logText, ok, person } from './harness';

const FX = CX + 40, DAY = 86400, inv = (s: PlaySession) => s.player!.get(Inventory)!;
const tick = () => new Promise((r) => setTimeout(r, 5));
const node = (id: string, name: string, lon: number, lat: number, tier = 'city', port = true): MarketNode => ({ id, name, tier, pop: 8000, lon, lat, realm: 1, cond: 60, f: GOODS.map(() => 1), food: 1, nb: [], ...(port ? { port: true } : {}) } as unknown as MarketNode);
const start = async (people: Parameters<typeof person>[] = [], save?: unknown) => {
  let windows = 0;
  const s = await flatSession({ at: [FX, FY], people: people.map((p) => person(...p)), ...(save ? { save: save as never, settle: null } : {}), host: { openCity: async () => {}, toTitle() {}, mercy() {}, voyage: () => void windows++ }, world: {
    riverLanes: async (from: string) => (from === 'R' ? [{ to: 'A', toName: 'Onson', pts: [[10.5, 50.5], [10, 50]], km: 60, downKm: 60 }] : []),
    request: (async (kind: string, a: { from: [number, number]; to: [number, number]; lon: number; lat: number; km: number }) => {
      if (kind === 'seaCourse') return a.to[0] > 100 ? null : { pts: [a.from, a.to], km: Math.hypot(a.to[0] - a.from[0], a.to[1] - a.from[1]) * 71 };
      if (kind === 'landfall') return a.lon > 60 ? null : { lon: a.lon - 0.02, lat: a.lat, km: 1.5, name: '' };
      return null;
    }) as never,
  } });
  const [lon, lat] = s.travel.party();
  s.markets.nodes = [node('A', 'Onson', lon, lat), node('B', 'Farport', lon + 5, lat), node('R', 'Riverton', lon + 0.5, lat + 0.5, 'town', false)] as never;
  s.markets.at = ((id: string) => (s.markets.nodes as MarketNode[]).find((n) => n.id === id)) as never;
  const sk = s.player!.get(Skills)!, was = sk.effective.bind(sk);
  sk.effective = (id: string) => (id === 'leadership' ? 60 : was(id));
  return { s, sh: s.ships, windows: () => windows, lon, lat };
};

// The rules.
ok(wayOf(1) === 1 && wayOf(0) === 0.5 && mendCost('cog', 1) === 0 && mendCost('cog', 0.5) > 1000 && soundWords(1) === 'sound', 'strained, she is slower, and dear to mend');
{
  const p = PLANS.carrack, at = (rows: string[], x: number, y: number) => rows[y]?.[x] ?? ' ';
  let leaks = 0;
  for (const rows of [p.deck, p.below!]) rows.forEach((r, y) => [...r].forEach((c, x) => {
    if (!' =#'.includes(c)) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (at(rows, x + dx, y + dy) === ' ') leaks++;
  }));
  const h = p.deck.findIndex((r) => r.includes('H')), u = p.below!.findIndex((r) => r.includes('U'));
  ok(!leaks && h === u && p.deck[h].indexOf('H') === p.below![u].indexOf('U') && at(p.deck, ...p.start) === '.', 'the carrack: railed about, and her ladder meets her hatch');
}

// Bought, crewed and sailed.
{
  const { s, sh, windows, lon, lat } = await start([['p0', 'sailor', [FX + 1, FY + 1]]]);
  s.company.choose(s.people.person('p0')!, 'party:ask', 90);
  await s.voyages.chart('A');
  ok(sh.yard('A').join() === 'cog,carrack' && sh.whyNotBuy('cog') !== null, `the yard at a city's port builds ${sh.yard('A').join(' and ')}; not for nothing`);
  await s.voyages.chart('R');
  ok(sh.yard('R').join() === 'boat', 'a river town\'s, riverboats');
  inv(s).earn(20000);
  const m0 = inv(s).money(), said = sh.buy('cog', 'A'), ship = sh.own[0];
  ok(!!ship && m0 - inv(s).money() === HULLS.cog.price, `"${said}"`);
  sh.rename(ship, 'the <b>Second Wind</b>');
  ok(!/[<>]/.test(ship.name) && /Second Wind/.test(ship.name), `named: ${ship.name}`);
  sh.rename(ship, 'the Second Wind');
  // Her hold.
  s.cargo.lots.push({ k: 0, n: 40, paid: 400, at: 'A' });
  s.cargo.stow('A', ship, true);
  ok(sh.held(ship) === 30 && s.cargo.at('A')[0].n === 10 && s.cargo.at('A')[0].paid === 100, 'thirty lots in her hold, and the rest on the quay');
  s.cargo.at(`ship:${ship.id}`)[0].n = 15;
  ok(sh.sell(ship).includes('cargo'), 'she is not sold with a hold full');
  // Dues.
  ship.since -= 5 * DAY;
  ok(sh.dues(ship) === 5 * HULLS.cog.due, 'dues for five days');
  const m1 = inv(s).money();
  ok(sh.board(ship, 'B') !== null && sh.board(ship, 'A') === null && m1 - inv(s).money() === 30 && s.state.mode === 'travel' && s.voyages.v!.lying === true && sh.aboard() === ship, 'aboard, the harbour paid');
  ok(s.cargo.at('aboard').length === 1, 'her cargo with her');
  ok(sh.whyNotSail(ship) !== null, 'she wants a crew');
  await sh.crew.makeUp(ship);
  sh.crew.buyStores(ship, 21);
  ok(ship.crew?.list.length === 6, `${ship.crew?.list.length} hands, and one of one's own`);
  // On deck in port.
  ok(await s.deck.enter(), 'up on her deck');
  s.advance(1);
  const d = s.voyages.v!.deck!;
  ok(d.name === 'the Second Wind' && d.folk.length === 6 && !Object.values(d.roles).includes('master') && !Object.values(d.roles).includes('passenger'), 'her crew aboard, and no master but you');
  s.advance(7300);
  ok(s.deck.on && !s.voyages.v!.event, 'nothing asks to be answered while she lies');
  // Saved on her deck, and taken up there.
  const aboard = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(aboard);
  const a = (await start([], aboard)).s;
  ok(a.deck.on && a.ships.aboard()?.name === 'the Second Wind' && a.voyages.v!.lying === true && a.voyages.v!.deck!.folk.length === 6 && a.ships.held(a.ships.own[0]) === sh.held(ship), 'saved on her deck, and taken up on it');
  a.dispose();
  s.deck.leave(true);
  // A course.
  const l = await sh.places();
  ok(l.length === 1 && l[0].name === 'Farport', 'the ports about');
  ok(typeof (await sh.plot({ name: 'nowhere', lon: 150, lat: 0 })) === 'string', 'no way by water to some places');
  s.travel.dest = [lon + 2, lat];
  s.travel.destName = '';
  s.travel.destSite = null;
  const to = sh.chosen()!, c = await sh.plot(to);
  if (typeof c === 'string') throw new Error(c);
  ok(Math.abs(c.km - 142) < 1 && c.hours >= 24 && c.hours <= 28, `a course to a place marked on the map: ${Math.round(c.km)} km, ${c.hours} hours`);
  ok(sh.sail(c) === null && !s.voyages.v!.lying && s.voyages.hoursLeftToday() === 24, 'anchor up');
  s.voyages.sailHour();
  s.voyages.sailHour();
  ok(s.travel.party()[0] > lon + 0.1, 'she makes way');
  sh.heave();
  const hove = s.voyages.at();
  ok(s.voyages.v!.lying === true && hove[0] > lon + 0.1 && hove[0] < lon + 0.3 && s.voyages.hoursLeftToday() === 0, 'hove to where she is');
  const c2 = await sh.plot(to);
  if (typeof c2 !== 'string') sh.sail(c2);
  await s.deck.enter();
  for (let i = 0; i < 60 && !s.voyages.v!.lying; i++) {
    s.voyages.v!.event = null;
    s.advance(3600);
  }
  await tick();
  ok(s.voyages.v!.lying === true && s.deck.on && windows() > 0 && Math.abs(s.voyages.at()[0] - (lon + 2)) < 0.01, 'come to where she was going, with you on deck');
  s.deck.leave(true);
  ok(ship.sound < 1, `and a little worn (${ship.sound.toFixed(3)})`);
  // Ashore in the boat, and back.
  ok((await sh.ashore()) === null && !s.voyages.v && s.state.mode === 'local' && !ship.at.port && ship.crew !== undefined, 'rowed ashore, her crew aboard her');
  await tick();
  s.advance(1);
  ok(s.travel.dest === null && s.people.person('p0')?.present === true, 'one\'s company ashore too');
  ok(sh.off(ship) < 3 && s.cargo.at(`ship:${ship.id}`).length === 1, 'she rides at anchor off the shore, her hold as it was');
  const owed = sh.crew.wages(ship);
  for (const h of ship.crew!.list) h.paidTo -= 2 * DAY;
  ok(Math.abs(sh.crew.wages(ship) - owed - 2 * sh.crew.perDay(ship)) <= 6, 'her crew\'s wages run on');
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  const t = (await start([], save)).s;
  ok(t.ships.own.length === 1 && t.ships.own[0].name === 'the Second Wind' && t.ships.held(t.ships.own[0]) === sh.held(ship) && t.ships.own[0].crew?.list.length === 6, 'kept in the save');
  t.dispose();
  const [px, py] = [s.game.px, s.game.py];
  s.game.px += 20000;
  ok(sh.whyNotBoard(ship) !== null, 'too far off to row out to');
  [s.game.px, s.game.py] = [px, py];
  ok(sh.board(ship) === null && sh.aboard() === ship, 'and rowed out to again');
  // To port, and moored.
  const c3 = await sh.plot(l[0]);
  if (typeof c3 === 'string') throw new Error(c3);
  sh.sail(c3);
  while (!s.voyages.v!.lying) {
    s.voyages.v!.event = null;
    if (s.voyages.hoursLeftToday() > 0) s.voyages.sailHour();
    else if (s.voyages.v!.done >= s.voyages.v!.hours) sh.heave();
    else s.voyages.endDay();
  }
  ok(sh.port()?.id === 'B', 'come in to Farport');
  const mm = sh.moor();
  ok(mm?.id === 'B' && ship.at.port === 'B' && ship.crew?.list.length === 6 && !s.voyages.v && sh.crew.wages(ship) === 0, 'moored, her crew paid and aboard');
  s.cargo.stow('B', ship, false);
  ok(sh.cargoIn(ship) === 0 && s.cargo.at('B')[0].n > 0, 'her cargo landed there, to be sold');
  // Mended, and sold.
  ship.sound = 0.6;
  inv(s).earn(5000);
  const day = Math.floor(s.game.time / DAY);
  ok(/careened/.test(sh.mend(ship)) && ship.sound === 1 && Math.floor(s.game.time / DAY) >= day + 1, 'mended, in some days');
  const m2 = inv(s).money();
  ok(/crew/.test(sh.sell(ship)), 'not sold with her crew aboard');
  for (const h of [...ship.crew!.list]) sh.crew.dismiss(ship, h.p.id);
  sh.sell(ship);
  ok(!ship.crew && !sh.own.length && inv(s).money() > m2 + 4000, 'and sold, for half');
  s.dispose();
}
// The harbour keeps her for what is owed.
{
  const { s, sh } = await start();
  inv(s).earn(12100);
  sh.buy('cog', 'A');
  const ship = sh.own[0];
  sh.board(ship, 'A');
  await sh.crew.makeUp(ship);
  sh.crew.buyStores(ship, 21);
  inv(s).pay(inv(s).money());
  for (const h of ship.crew!.list) h.paidTo -= 4 * DAY;
  sh.moor();
  ok(ship.crew!.short === true && !ship.debt, 'nothing to pay them with');
  s.game.time += 80 * DAY;
  sh.crew.tick(s.game.time);
  ok(!ship.crew && (ship.debt ?? 0) > 200 && sh.whyNotBoard(ship, 'A') !== null, `left unpaid in harbour, they drift away: "${sh.whyNotBoard(ship, 'A')}"`);
  s.dispose();
}
// Storms, and the end of her.
{
  const { s, sh, lon, lat } = await start();
  inv(s).earn(13000);
  sh.buy('cog', 'A');
  const ship = sh.own[0];
  sh.board(ship, 'A');
  await sh.crew.makeUp(ship);
  sh.crew.buyStores(ship, 21);
  s.cargo.lots.push({ k: 0, n: 5, paid: 50, at: 'aboard' });
  const c = await sh.plot({ name: 'the deep', lon: lon + 9, lat });
  if (typeof c !== 'string') sh.sail(c);
  s.voyages.v!.event = { kind: 'storm', text: '', options: [] };
  const out = s.voyages.answer('below');
  ok(ship.sound < 0.97 && !/master/.test(out), `a storm strains her (${ship.sound.toFixed(2)}): "...${out.slice(-70)}"`);
  s.voyages.v!.event = { kind: 'pirates', text: '', options: [] };
  ok(!/The master/.test(s.voyages.answer('pay')), 'and it is the mate who parleys');
  ship.sound = 0.01;
  s.voyages.v!.event = { kind: 'storm', text: '', options: [] };
  s.voyages.answer('below');
  ok(sh.sinking, 'past saving');
  await sh.founder();
  ok(!sh.own.length && !s.voyages.v && s.state.mode === 'local' && !s.cargo.at('aboard').length && /goes down/.test(logText(s)), 'she goes down, and you come ashore');
  s.dispose();
}
// Killed aboard one's own, the company by; and carried off her by magic.
{
  const { s, sh, lon } = await start([['p0', 'hunter', [FX + 1, FY + 1]]]);
  s.company.choose(s.people.person('p0')!, 'party:ask', 90);
  inv(s).earn(16000);
  sh.buy('cog', 'A');
  const ship = sh.own[0];
  sh.board(ship, 'A');
  await sh.crew.makeUp(ship);
  sh.crew.buyStores(ship, 21);
  const c = await sh.plot({ id: 'B', name: 'Farport', lon: lon + 5, lat: s.travel.party()[1] });
  if (typeof c !== 'string') sh.sail(c);
  await s.deck.enter();
  s.advance(1);
  s.toLocalAt(lon, 50);
  ok(!s.voyages.v && !s.deck.on && ship.at.lon >= lon && sh.own.length === 1, 'spirited away, she is where she was, and yours');
  s.dispose();
}
finish('ships');
