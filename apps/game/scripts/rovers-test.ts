/**
 * The sea again (docs/design/water.md, W7; backlog N47): pirates with a name, met and met again (game/water/rovers.ts); letters of
 * marque (game/water/marque.ts); and one's own ship come after at anchor while one is ashore (game/water/raids.ts).
 * npx tsx apps/game/scripts/rovers-test.ts (exits non-zero on a failure).
 */
import { Inventory } from '../src/actors/items/inventory';
import { Skills } from '../src/actors/components/index';
import { GOODS } from '../src/actors/data/goods';
import { checkSave } from '../src/game/migrate';
import type { PlaySession } from '../src/game/session';
import type { Sail } from '../src/game/water/piracy';
import type { MarketNode, SitePlace } from '../src/worker/protocol';
import { HANGS, havenHash } from '../src/rules/piracy';
import { BOND, captainOf, CROWN_WAITS, holds, plainName } from '../src/rules/rovers';
import { finish, flatSession, FX as CX, FY, logText, ok } from './harness';

const FX = CX + 40, DAY = 86400, inv = (s: PlaySession) => s.player!.get(Inventory)!;
const node = (id: string, name: string, lon: number, lat: number, tier = 'city', realm = 1, crime = 30): MarketNode => ({ id, name, tier, pop: 8000, lon, lat, realm, cond: 60, f: GOODS.map(() => 1), food: 1, nb: [], port: true, crime } as unknown as MarketNode);
const skill = (s: PlaySession, n: number) => (s.player!.get(Skills)!.effective = () => n);
let H = '';
const start = async (save?: unknown) => {
  const s = await flatSession({ at: [FX, FY], ...(save ? { save: save as never, settle: null } : {}), host: { openCity: async () => {}, toTitle() {}, mercy() {}, voyage() {} }, world: {
    riverLanes: async () => [],
    request: (async (kind: string, a: { from: [number, number]; to: [number, number]; lon: number; lat: number }) => (kind === 'seaCourse' ? { pts: [a.from, a.to], km: 700 } : kind === 'landfall' ? { lon: a.lon - 0.02, lat: a.lat, km: 1.5, name: '' } : null)) as never,
  } });
  const [lon, lat] = s.travel.party(), seed = s.o.settings.seed;
  let k = 0, q = 0;
  for (; !havenHash(seed, `H${k}`); k++);
  for (; havenHash(seed, `P${q}`); q++);
  H = `H${k}`;
  s.markets.nodes = [node('A', 'Onson', lon, lat), node('B', 'Farport', lon + 10, lat, 'city', 2), node(`P${q}`, 'Honest Bay', lon + 3, lat, 'town', 1), node(H, 'Rook\'s Hole', lon + 4, lat + 1, 'town', 3)] as never;
  s.markets.at = ((id: string) => (s.markets.nodes as MarketNode[]).find((n) => n.id === id)) as never;
  s.realms.realm = ((id: number) => ({ id, name: ['', 'Orlan', 'Vess', 'Tarn'][id] })) as never;
  let war = true;
  s.realms.atWar = ((r: number) => war && (r === 1 || r === 2)) as never;
  s.realms.enemies = ((r: number) => (!war ? [] : r === 1 ? [2] : r === 2 ? [1] : [])) as never;
  s.needs()!.onMessage = () => false;
  skill(s, 60);
  return { s, sh: s.ships, p: s.piracy, lon, lat, peace: () => (war = false) };
};
const sea = async () => {
  const x = await start(), { s, sh } = x;
  inv(s).earn(60000);
  sh.buy('carrack', 'A');
  const ship = sh.own[0];
  sh.board(ship, 'A');
  await sh.crew.makeUp(ship);
  sh.crew.buyStores(ship, 21);
  const c = await sh.plot({ id: 'B', name: 'Farport', lon: x.lon + 10, lat: x.lat });
  if (typeof c === 'string') throw new Error(c);
  sh.sail(c);
  return { ...x, ship, v: s.voyages.v! };
};
const opts = (s: PlaySession) => (s.voyages.v!.event?.options ?? []).map((o) => o.id.replace('sail:', ''));
const say = (s: PlaySession, id: string) => s.voyages.answer(`sail:${id}`);
/** The captain of the haven, come up with and called on to strike. */
const strikes = (x: Awaited<ReturnType<typeof sea>>): Sail => {
  const { s, p, v } = x, ev = p.hunted('pirate', () => 0.01);
  v.event = ev;
  Object.assign(p.d.sail!, { state: 'alongside', hunts: false });
  skill(s, 400);
  say(s, 'call');
  return p.d.sail!;
};

// Who they are.
{
  const l = Array.from({ length: 200 }, (_, i) => captainOf('x', `h${i}`, 0));
  ok(new Set(l.map((c) => c.name)).size > 150 && l.every((c) => c.worth >= 300 && c.worth <= 1300) && new Set(l.map((c) => c.temper)).size === 3, `captains, each their own: ${l[0].name}, in ${l[0].ship}; ${l[1].name}, in ${l[1].ship}`);
  ok(JSON.stringify(captainOf('x', 'h1', 0)) === JSON.stringify(l[1]) && captainOf('x', 'h1', 1).name !== l[1].name, 'the same each time, and another after them');
  ok(holds(0, 300) === 0 && holds(300, 300) > 0.5 && holds(80, 400) < 0.25, 'a full crew may hold a ship; a few hands seldom');
}
// How thick they are, by the waters.
{
  const { s, lon, lat } = await start(), all = s.markets.nodes!, put = (o: Partial<MarketNode>) => (s.markets.nodes = [{ ...all[0], ...o }] as never);
  put({});
  ok(s.rovers.waters(lon, lat) === 1 && s.rovers.waters(lon + 40, lat) < 0.5, 'as ever off the Old World, and few far out');
  put({ nw: true });
  ok(s.rovers.waters(lon, lat) < 0.2 && /Who would they rob/.test(s.rovers.news('A')[0]), 'hardly any off the wild New World');
  put({ nw: true, colony: true });
  const colony = s.rovers.waters(lon, lat);
  ok(colony > 1.6 && s.rovers.waters(lon + 5, lat) < colony && /in company/.test(s.rovers.news('A')[0]), `most off a colony (${colony}), the less the further off`);
  put({ sea: true });
  ok(s.rovers.waters(lon, lat) === 1.5, 'and among the islands of a sea power');
  s.markets.nodes = all.map((m) => ({ ...m, nw: true })) as never;
  ok(!s.rovers.ports().length, 'no captain sails out of the wild New World');
}
// Met, and met again.
{
  const x = await sea(), { s, p, v } = x, c = s.rovers.captain(H);
  ok(s.rovers.ports().map((m) => m.id).join() === H && s.rovers.about(...s.voyages.at()).length === 1, 'one captain, out of the haven');
  ok(s.rovers.news('A').length === 1 && s.rovers.known()[0].word === 'heard of', `talked of: "${s.rovers.news('A')[0]}"`);
  let named = 0;
  for (let i = 0; i < 200; i++) {
    p.hunted('pirate', Math.random);
    if (p.d.sail!.rover) named++;
  }
  ok(named > 80 && named < 160, `most pirates in those waters are theirs (${named} of 200)`);
  s.rovers.d.by = {};
  v.event = p.hunted('pirate', () => 0.01);
  ok(p.d.sail!.rover === H && p.d.sail!.name === c.ship && v.event.text.includes(c.name), 'known on sight');
  ok(/You know her by now/.test(p.hunted('pirate', () => 0.01).text), 'and the next time, known already');
  // (Dealt with, by their temper.)
  ok(opts(s).includes('pay') === (c.temper !== 'cruel'), `${c.temper}: ${c.temper === 'cruel' ? 'no dealing with them' : 'to be bought off'}`);
  // Struck, and let go; they owe it.
  let q = strikes(x);
  ok(q.state === 'taken' && opts(s).includes('irons'), 'taken, their captain on their feet');
  say(s, 'go');
  ok(s.rovers.rec(H).spared === true && s.rovers.about(...s.voyages.at()).length === 0, 'let go: no ship, for a while');
  s.game.time += 60 * DAY;
  ok(s.rovers.captain(H).ship !== c.ship && s.rovers.captain(H).name === c.name, 'and then another ship, and the same captain');
  const ev = p.hunted('pirate', () => 0.01);
  ok(!p.d.sail!.hunts && /paid/.test(ev.text) && !s.rovers.rec(H).spared, 'who lets one by, once');
  // Burnt under them: a grudge.
  strikes(x);
  say(s, 'burn');
  s.game.time += 60 * DAY;
  v.event = p.hunted('pirate', () => 0.01);
  ok(s.rovers.rec(H).grudge === true && !opts(s).includes('pay') && /has not forgotten/.test(v.event.text), 'burnt out: there is a score to settle, and no paying it');
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  const t = (await start(save)).s;
  ok(t.rovers.rec(H).grudge === true && t.piracy.d.sail?.rover === H, 'kept in a save');
  t.dispose();
  // In irons.
  q = strikes(x);
  const b = p.d.bounty ?? 0, w = s.rovers.captain(H).worth;
  say(s, 'irons');
  ok(p.d.bounty === b + w && q.ended === true && !opts(s).includes('irons') && s.rovers.rec(H).gen === 1, `in irons: ${w} copper more, of any harbourmaster`);
  say(s, 'go');
  ok(!s.rovers.about(...s.voyages.at()).length, 'and nobody out of that port for a time');
  s.game.time += 150 * DAY;
  ok(s.rovers.about(...s.voyages.at()).length === 1 && s.rovers.captain(H).name !== c.name, 'till somebody else has their place');
  s.dispose();
}
// Fought: the captain among them, and dead of it.
{
  const x = await sea(), { s, p, v } = x, c = s.rovers.captain(H);
  v.event = p.hunted('pirate', () => 0.01);
  say(s, 'stand');
  await s.deck.board();
  s.advance(1);
  const id = `rover:${H}:0`, r = s.people.person(id);
  ok(!!r && r.p.name === plainName(c) && v.board!.foes[0] === id, `${r?.p.name}, over the rail with the rest`);
  s.people.dead.add(id);
  p.won(1);
  ok(p.d.sail!.ended === true && (p.d.bounty ?? 0) === c.worth + c.hands * 45 && /is done with the sea/.test(logText(s)), 'killed: the head is paid for with the rest');
  s.dispose();
}
// A letter of marque.
{
  const x = await start(), { s, p, sh } = x, hall = { kind: 'townhall' } as unknown as SitePlace, dock = { kind: 'dock' } as SitePlace;
  inv(s).earn(60000);
  ok(/no ship/.test(s.marque.optionsAt(hall, 'A')[0]?.why ?? '') && !s.marque.optionsAt(hall, H).length && !s.marque.optionsAt(dock, 'A').length, 'a letter is asked for at a hall of a realm at war, by whoever has a ship');
  sh.buy('carrack', 'A');
  ok(s.marque.optionsAt(hall, 'A')[0].id === 'marque:ask' && !s.marque.optionsAt(hall, 'A')[0].why, s.marque.optionsAt(hall, 'A')[0].label);
  const m0 = inv(s).money();
  s.marque.act('marque:ask', 'A');
  ok(inv(s).money() === m0 - BOND && s.marque.lawful(2) && !s.marque.lawful(1) && !s.marque.lawful(3), 'had, for a bond: against the enemy, and nobody else');
  const ship = sh.own[0];
  sh.board(ship, 'A');
  await sh.crew.makeUp(ship);
  sh.crew.buyStores(ship, 21);
  const c = await sh.plot({ id: 'B', name: 'Farport', lon: x.lon + 10, lat: x.lat });
  sh.sail(c as never);
  const v = s.voyages.v!, take = (realm: number, o: Partial<Sail> = {}) => {
    p.sight(() => 0.1);
    p.d.sail = { kind: 'trader', name: 'the Old Bell', hull: 'cog', hands: 5, chest: 400, lots: [[5, 6]], sound: 0.8, seed: 77 + realm, state: 'alongside', hunts: false, gap: 0, realm, ...o };
    v.event = { kind: 'sail', text: '', options: [] };
    skill(s, 400);
    say(s, 'call');
  };
  ship.crew!.list[0].p.traits = ['Honest'];
  const mood = ship.crew!.list[0].mood;
  take(2);
  ok(p.d.sail!.lawful === true && s.marque.d!.owed > 80 && s.marque.d!.taken === 1, `a lawful prize; the crown's fifth ${s.marque.d!.owed}`);
  ok(p.price(2) > 200 && p.price(2) < HANGS && !p.price(1) && ship.crew!.list[0].mood > mood, 'the enemy puts a price on one, but not the rope\'s; and the honest hands are content');
  for (let i = 0; i < 6; i++) take(2, { seed: 200 + i });
  ok(p.price(2) === HANGS - 1, 'however many are taken');
  say(s, 'hold');
  ok(s.cargo.at('aboard').length > 0 && s.cargo.at('aboard').every((l) => !l.hot), 'her cargo is not marked');
  const owed = s.marque.d!.owed;
  say(s, 'prize');
  ok(sh.own.length === 2 && !sh.own[1].stolen && s.marque.d!.owed > owed + 500, 'she is sent in to an honest port, and the crown has its part of her');
  ok(s.marque.optionsAt(dock, 'A').some((o) => o.id === 'marque:pay'), 'paid at a harbour');
  s.marque.act('marque:pay', 'A');
  ok(s.marque.d!.owed === 0 && s.marque.d!.waits === undefined, 'and paid');
  // Kept back too long.
  const keep = JSON.parse(JSON.stringify(s.marque.d));
  take(2, { seed: 300 });
  s.game.time += (CROWN_WAITS + 1) * DAY;
  s.marque.run();
  ok(!s.marque.d && p.price(1) > 0, 'the fifth kept back: no letter, and wanted at home');
  p.clear(1);
  // The peace, and the bond had back.
  s.marque.d = { ...keep };
  x.peace();
  s.game.time += DAY;
  s.marque.run();
  ok(s.marque.d!.over === true && !s.marque.lawful(2) && /made its peace/.test(logText(s)), 'the peace ends it');
  const m1 = inv(s).money();
  s.marque.act('marque:back', 'A');
  ok(!s.marque.d && inv(s).money() === m1 + BOND, 'and the bond is had back');
  s.dispose();
  // Nobody's enemy taken.
  const y = await sea();
  y.s.marque.d = { ...keep };
  y.v.event = null;
  y.p.sight(() => 0.1);
  y.p.d.sail = { kind: 'trader', name: 'the Old Bell', hull: 'cog', hands: 5, chest: 400, lots: [], sound: 0.8, seed: 9, state: 'alongside', hunts: false, gap: 0, realm: 3 };
  y.v.event = { kind: 'sail', text: '', options: [] };
  skill(y.s, 400);
  say(y.s, 'call');
  ok(!y.s.marque.d && y.p.price(3) > 500, 'another\'s ship is piracy still, and the end of the letter');
  y.s.dispose();
}
// At anchor.
{
  const x = await sea(), { s, sh, p, ship } = x;
  s.cargo.take(3, 12, false);
  sh.heave();
  await sh.ashore();
  ok(!s.voyages.v && !ship.at.port && s.raids.chance(ship).p > 0.01 && s.raids.chance(ship).home === H && /she would lie easier/.test(logText(s)), `at anchor in a captain's waters: ${(s.raids.chance(ship).p * 100).toFixed(1)} days in a hundred`);
  ok(s.raids.chance({ ...ship, at: { ...ship.at, port: 'A' } }).p === 0, 'and in a harbour, never');
  s.raids.chance = (q) => ({ p: q.at.port ? 0 : 1, home: H });
  s.game.time += DAY;
  s.raids.run();
  ok(s.raids.alarm()?.ship === ship && /A horn, over the water/.test(logText(s)), 'heard from the shore');
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  const t = await start(save);
  ok(t.s.raids.alarm()?.ship.id === ship.id, 'and still going on in a save');
  // Left to them.
  const n = t.sh.own[0].crew!.list.length;
  t.s.raids.chance = () => ({ p: 0 });
  t.s.game.time += 4 * 3600;
  t.s.raids.run();
  const lost = !t.sh.own.length, has = t.s.rovers.rec(H).has;
  ok(!t.s.raids.d.on && lost === !!has, `left to her crew of ${n}: ${lost ? 'taken' : /beat them off/.test(logText(t.s)) ? 'held' : 'plundered'}`);
  t.s.dispose();
  // Rowed out to in time.
  const why = sh.board(ship);
  ok(why === null && s.voyages.v!.event?.kind === 'sail' && opts(s).includes('stand') && p.d.sail!.rover === H && !s.raids.d.on, 'rowed out to in time: met at the rail');
  say(s, 'stand');
  ok(!!s.voyages.v!.board, 'and stood to');
  await s.deck.board();
  s.advance(1);
  ok(s.deck.boarding.fighting && s.voyages.v!.lying === true, 'fought on her deck, her anchor down');
  s.dispose();
}
// Taken while one is far off; and had back.
{
  const x = await sea(), { s, sh, p, ship } = x;
  s.cargo.take(3, 12, false);
  sh.heave();
  await sh.ashore();
  let held = 0, plundered = 0, taken = 0;
  const [lon, lat] = [ship.at.lon, ship.at.lat], crew = JSON.stringify(ship.crew);
  s.raids.chance = () => ({ p: 1, home: H });
  s.ships.off = () => 300;
  for (let i = 0; i < 60; i++) {
    if (!sh.own.length) sh.own.push(ship);
    ship.crew = JSON.parse(crew);
    ship.news = undefined;
    s.people.dead.clear();
    s.game.time += DAY;
    ship.since = s.game.time - 3 * DAY;
    s.raids.run();
    if (!sh.own.length) taken++;
    else if (/beat them off/.test((ship.news as string[] | undefined)?.at(-1) ?? '')) held++;
    else plundered++;
  }
  ok(held > 5 && plundered > 5 && taken > 5, `sixty raids on a full crew: ${held} held, ${plundered} plundered, ${taken} taken`);
  ok(/Word finds you/.test(logText(s)) || !!s.raids.d.word?.length, 'word of it comes later');
  s.rovers.d.by[H] = { gen: 0, has: { name: ship.name, hull: 'cog', sound: 0.7, lots: [[3, 7]] } };
  const c = s.rovers.captain(H);
  ok(c.ship === ship.name && c.hull === 'cog' && /a ship of yours/.test(s.rovers.known()[0].word), 'they sail her themselves');
  // Another of one's own, and she is met with.
  sh.own.length = 0;
  inv(s).earn(60000);
  sh.buy('carrack', 'A');
  const two = sh.own[0];
  two.crew = JSON.parse(crew);
  two.crew!.day = s.game.time;
  for (const h of two.crew!.list) Object.assign(h, { paidTo: s.game.time, mood: 80 });
  s.people.dead.clear();
  s.raids.chance = () => ({ p: 0 });
  sh.board(two, 'A');
  const v = s.voyages.v!;
  v.event = p.hunted('pirate', () => 0.01);
  ok(/She is yours/.test(v.event.text) && p.d.sail!.lots[0][1] === 7 && !opts(s).includes('pay'), 'and there she is');
  Object.assign(p.d.sail!, { state: 'alongside', hunts: false });
  skill(s, 400);
  say(s, 'call');
  say(s, 'prize');
  ok(sh.own.length === 2 && sh.own[1].name === ship.name && sh.own[1].hull === 'cog' && !sh.own[1].stolen && !s.rovers.rec(H).has, 'taken back');
  void [lon, lat];
  s.dispose();
}
finish('rovers');
