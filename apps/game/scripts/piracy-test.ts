/**
 * Ships met at sea (docs/design/water.md, W6e; game/water/piracy.ts, rules/piracy.ts): sails sighted, hailed, chased and run from;
 * called on to strike, or boarded and fought from deck to deck; prizes emptied, manned, burnt or let go; the price on a head and
 * what a realm does about it; the bounty on pirates; havens, marked cargo and stolen ships; and all of it kept in a save.
 */
import { OBJECT_TILES, GROUND_TILES } from '@worldforge/core/local/tiles';
import { Skills } from '../src/actors/components/index';
import { Inventory } from '../src/actors/items/inventory';
import { GOODS } from '../src/actors/data/goods';
import { checkSave } from '../src/game/migrate';
import type { PlaySession } from '../src/game/session';
import type { Sail } from '../src/game/water/piracy';
import type { MarketNode, SitePlace } from '../src/worker/protocol';
import { gains, havenHash, HAVEN_IN, navyChance } from '../src/rules/piracy';
import { sentenceFor } from '../src/world/law';
import { findPath } from '../src/world/paths';
import { finish, flatSession, FX as CX, FY, logText, ok } from './harness';

const FX = CX + 40, DAY = 86400, inv = (s: PlaySession) => s.player!.get(Inventory)!;
const tick = () => new Promise((r) => setTimeout(r, 5));
const node = (id: string, name: string, lon: number, lat: number, tier = 'city', realm = 1): MarketNode => ({ id, name, tier, pop: 8000, lon, lat, realm, cond: 60, f: GOODS.map(() => 1), food: 1, nb: [], port: true } as unknown as MarketNode);
let den = 0, plain = 0;
const start = async (save?: unknown) => {
  const s = await flatSession({ at: [FX, FY], ...(save ? { save: save as never, settle: null } : {}), host: { openCity: async () => {}, toTitle() {}, mercy() {}, voyage() {} }, world: {
    riverLanes: async () => [],
    request: (async (kind: string, a: { from: [number, number]; to: [number, number]; lon: number; lat: number }) => (kind === 'seaCourse' ? { pts: [a.from, a.to], km: 700 } : kind === 'landfall' ? { lon: a.lon - 0.02, lat: a.lat, km: 1.5, name: '' } : null)) as never,
  } });
  const seed = s.o.settings.seed;
  for (den = 0; !havenHash(seed, `H${den}`); den++);
  for (plain = 0; havenHash(seed, `P${plain}`); plain++);
  const [lon, lat] = s.travel.party();
  s.markets.nodes = [node('A', 'Onson', lon, lat), node('B', 'Farport', lon + 10, lat, 'city', 2), node(`P${plain}`, 'Honest Bay', lon + 3, lat, 'town', 2), node(`H${den}`, 'Rook\'s Hole', lon + 4, lat + 1, 'town')] as never;
  s.markets.at = ((id: string) => (s.markets.nodes as MarketNode[]).find((n) => n.id === id)) as never;
  s.realms.realm = ((id: number) => ({ id, name: ['', 'Orlan', 'Vess'][id] })) as never;
  s.needs()!.onMessage = () => false;
  // (Pirates of no name: those who have one are in rovers-test.ts.)
  s.rovers.pick = () => null;
  skill(s, 60);
  return { s, sh: s.ships, p: s.piracy, lon, lat };
};
const skill = (s: PlaySession, n: number) => (s.player!.get(Skills)!.effective = () => n);
/** At sea in one's own cog, with a full crew. */
const sea = async (hull: 'cog' | 'carrack' = 'cog') => {
  const x = await start(), { s, sh } = x;
  inv(s).earn(60000);
  sh.buy(hull, 'A');
  const ship = sh.own[0];
  sh.board(ship, 'A');
  await sh.crew.makeUp(ship);
  sh.crew.buyStores(ship, 21);
  const c = await sh.plot({ id: 'B', name: 'Farport', lon: x.lon + 10, lat: x.lat });
  if (typeof c === 'string') throw new Error(c);
  sh.sail(c);
  return { ...x, ship, v: s.voyages.v! };
};
/** A ship met with. */
const meet = (x: Awaited<ReturnType<typeof sea>>, o: Partial<Sail> = {}): Sail => {
  let ev = null;
  for (let i = 0; !ev; i++) ev = x.p.sight(() => [0.99, 0.01, 0.4, 0.6, 0.3, 0.5, 0.2, 0.7][i++ % 8]);
  Object.assign(x.p.d.sail!, { kind: 'trader', hull: 'cog', hands: 6, chest: 400, lots: [[5, 6], [3, 4]], realm: 1, sound: 0.8, state: 'sighted', hunts: false, gap: 2 }, o);
  x.v.event = ev;
  return x.p.d.sail!;
};
const opts = (s: PlaySession) => (s.voyages.v!.event?.options ?? []).map((o) => o.id.replace('sail:', ''));
const say = (s: PlaySession, id: string) => s.voyages.answer(`sail:${id}`);

// The rules.
ok(gains(170, 135, 1, 0.5) > 1 && gains(115, 150, -1, 0.5) < -1 && navyChance(0) === 0 && navyChance(400) < navyChance(4000), 'the faster ship, well worked, gains; and the dearer the head, the more they look for it');
{
  const n = Array.from({ length: 900 }, (_, i) => havenHash('x', `s${i}`)).filter(Boolean).length;
  ok(n > 900 / HAVEN_IN / 2 && n < (900 / HAVEN_IN) * 2, `${n} of 900 ports would be havens`);
  const sen = (value: number, h = 1) => sentenceFor([{ kind: 'piracy', at: 0, victim: 'x', witnesses: 1, value }], {}, h);
  ok(sen(2000).hang && !sen(2000, 0.7).hang && !sen(300).hang && sen(300).days > 20 && sen(300).fine === 300, 'the rope for a dear head, but not where the law is mild; the cells for a cheap one');
}
// Sighted, hailed, chased, run from.
{
  const x = await sea(), { s, p, v } = x;
  let seen = 0;
  for (let i = 0; i < 400; i++) if (p.sight(Math.random)) seen++;
  ok(seen > 30 && seen < 110, `a sail in ${seen} days of 400`);
  meet(x);
  ok(v.event?.kind === 'sail' && opts(s).join() === 'leave,hail,chase', 'a sail: let by, spoken with, or chased');
  ok(/shout across the water/.test(say(s, 'hail')) && !v.event && !p.d.sail, 'hailed');
  meet(x);
  say(s, 'chase');
  ok(p.d.sail?.state === 'chase' && opts(s).join() === 'press,false,leave', 'given chase');
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  const t = (await start(save)).s;
  ok(t.piracy.d.sail?.name === p.d.sail!.name && t.voyages.v!.event?.kind === 'sail', 'kept in a save');
  t.dispose();
  let n = 0;
  for (; n < 30 && p.d.sail?.state === 'chase'; n++) say(s, 'press');
  ok(p.d.sail?.state === 'alongside' && opts(s).join() === 'call,board,leave', `come up with, after ${n}`);
  say(s, 'leave');
  ok(!p.d.sail && !v.event && !p.wanted().length, 'and let go: no harm done');
  // Hunted.
  v.event = p.hunted('pirate', Math.random);
  s.cargo.take(3, 9, false);
  v.event = p.hunted('pirate', Math.random);
  ok(opts(s).join() === 'run,lighten,stand,pay', 'pirates after one: run, lighten her, meet them, or pay');
  const coin = inv(s).money();
  say(s, 'pay');
  ok(!v.event && inv(s).money() === coin - Math.round(coin * 0.2) && s.cargo.at('aboard')[0].n < 9, 'bought off');
  let away = 0, caught = 0;
  for (let i = 0; i < 40; i++) {
    v.event = p.hunted('pirate', Math.random);
    p.d.sail!.seed += i * 7919;
    for (let k = 0; k < 40 && p.d.sail?.state === 'chase'; k++) say(s, 'run');
    if (p.d.sail) caught++;
    else away++;
    v.board = undefined;
    v.event = null;
    p.d.sail = undefined;
  }
  ok(away > 4 && caught > 4, `run from pirates forty times in a cog, well handled: ${away} away, ${caught} caught`);
  s.dispose();
}
// Struck without a blow; the prize.
{
  const x = await sea('carrack'), { s, p, sh, ship, v } = x;
  for (const h of ship.crew!.list) h.p.traits = ['Honest'];
  ship.crew!.list[0].p.traits = ['Greedy'];
  ship.crew!.list[1].rogue = true;
  const q = meet(x);
  say(s, 'chase');
  q.gap = 0.01;
  for (let i = 0; i < 9 && q.state === 'chase'; i++) say(s, 'press');
  const [greedy, rogue, honest] = ship.crew!.list, m0 = [greedy.mood, rogue.mood, honest.mood];
  skill(s, 300);
  say(s, 'call');
  ok(q.state === 'taken' && q.struck === true && p.price(1) > 600 && !p.price(2), `she strikes; a price on one's head in Orlan: ${p.price(1)}`);
  ok(greedy.mood > m0[0] && rogue.mood === m0[1] && honest.mood < m0[2] - 5, 'the honest among the hands did not sign for this');
  ok(['share', 'keep', 'hold', 'sign', 'look', 'go', 'burn'].every((o) => opts(s).includes(o)) && !opts(s).includes('prize') && !opts(s).includes('ask'), `what is to be done with her: ${opts(s).join(', ')} (and nowhere yet to take her)`);
  // Looked over.
  say(s, 'look');
  v.board = p.alongside();
  await s.deck.board();
  s.advance(1);
  const on = v.deck!.on!, g = s.game;
  ok(v.board?.laid === true && !s.deck.boarding.fighting && [...s.people.all()].filter((r) => r.p.id.startsWith('sail:')).length === 6, 'laid alongside, her people standing by');
  const top = on.oy - 9, name = (y: number, z: number | null = null) => OBJECT_TILES[g.map.objectAt(on.ox + 13, y, z)]?.name;
  ok(name(top + 3) === 'ladder_down' && name(top + 3, 0) === 'ladder_up', 'her own hatch, and her own hold under it');
  const way = findPath(g.map as never, { x: g.px, y: g.py, z: null }, { x: on.ox + 13, y: top + 4, z: null }, 6000);
  ok(!!way, 'and one can walk across to it');
  ok([...g.ground.tiles(0)].some(([, y]) => y < on.oy), 'things lying about below');
  for (let i = 0; i < 40; i++) s.advance(5);
  ok(![...s.people.all()].some((r) => r.fight), 'nobody starts anything');
  const mid = (await start(JSON.parse(JSON.stringify(s.snapshot())))).s;
  ok(mid.deck.on && !mid.deck.boarding.fighting && OBJECT_TILES[mid.map.objectAt(on.ox + 13, top + 3, null)]?.name === 'ladder_down', 'and a save keeps her there');
  mid.dispose();
  s.deck.leave(true);
  ok(!v.board && v.event?.kind === 'sail' && !opts(s).includes('look') && GROUND_TILES[s.map.groundAt(on.ox + 13, top + 4, null)]?.name !== 'planks', 'back to it, and what to do still to be said');
  const coin = inv(s).money(), had = honest.mood;
  say(s, 'share');
  ok(inv(s).money() === coin + 200 && honest.mood > had + 9 && !opts(s).includes('keep'), 'her chest shared');
  say(s, 'hold');
  ok(s.cargo.at('aboard').every((l) => l.hot) && s.cargo.at('aboard').reduce((t, l) => t + l.n, 0) === 10 && !opts(s).includes('hold'), 'her cargo across, marked');
  // A haven known of, and a prize crew sent there.
  p.d.havens.push(`H${den}`);
  v.event = null;
  p.d.sail = undefined;
  const y = meet(x, { state: 'alongside', lots: [[2, 5]] });
  y.defied = false;
  v.event = { kind: 'sail', text: '', options: [] };
  say(s, 'call');
  ok(opts(s).includes('prize'), 'a haven to take her to');
  const n = ship.crew!.list.length;
  say(s, 'prize');
  const won = sh.own[1];
  ok(!v.event && sh.own.length === 2 && won.stolen === true && won.at.port === `H${den}` && won.crew!.list.length === 3 && ship.crew!.list.length === n - 3 && sh.whyNotBoard(won, `H${den}`) !== null, `sent in: "${sh.whyNotBoard(won, `H${den}`)}"`);
  s.game.time = won.due! + 60;
  p.run();
  ok(won.due === undefined && /come in safe/.test(logText(s)), 'and come in');
  ok(s.cargo.at(`ship:${won.id}`)[0].n === 5, 'with what was in her');
  s.cargo.stow(`H${den}`, won, false);
  const k = s.cargo.at(`H${den}`)[0].k, honestly = s.cargo.fetches('A', { k }), hot = s.cargo.fetches(`H${den}`, { k, hot: true });
  ok(!!hot && hot < honestly! && s.cargo.fetches('A', { k, hot: true }) === null && 'got' in s.cargo.sell(`H${den}`, k, true), 'marked goods sold in a haven, for less, and nowhere else');
  for (const h of [...won.crew!.list]) sh.crew.dismiss(won, h.p.id);
  won.at.port = `P${plain}`;
  ok(/somewhere to be/.test(sh.sell(won)), 'nor will an honest yard have her');
  won.at.port = `H${den}`;
  ok(/You sell/.test(sh.sell(won)) && sh.own.length === 1, 'but the haven will');
  // Rough hands there.
  const rough = await sh.crew.ask(`H${den}`);
  ok(rough.length >= 9 && rough.every((h) => h.rogue), `${rough.length} rough hands for hire`);
  s.dispose();
}
// Boarded, and fought from deck to deck.
for (const kind of ['trader', 'pirate'] as const) {
  const x = await sea('carrack'), { s, p, v } = x;
  meet(x, { kind, state: 'alongside', hands: 5, ...(kind === 'pirate' ? { realm: undefined } : {}) });
  say(s, 'board');
  ok(!!v.board && !v.board.laid && !v.event, `${kind}: to be boarded`);
  await s.deck.board();
  const b = v.board!, on = v.deck!.on!;
  s.advance(1);
  ok(b.laid === true && s.deck.boarding.fighting && b.foes.length === 5 && [...s.people.all()].filter((r) => b.foes.includes(r.p.id) && r.y < on.oy).length >= 3, 'fought on her deck');
  const mid = (await start(JSON.parse(JSON.stringify(s.snapshot())))).s;
  ok(mid.deck.boarding.fighting && mid.voyages.v!.board!.sail!.kind === kind && mid.piracy.d.sail?.state === 'alongside', 'and taken up there from a save');
  mid.dispose();
  let n = 0;
  for (; n < 500 && s.deck.boarding.fighting && !s.state.dead; n++) s.advance(2);
  const won = p.d.sail?.state === 'taken';
  ok(!s.state.dead && !s.deck.boarding.fighting, `over in ${n * 2} seconds: ${won ? 'taken' : 'beaten off'} (${x.ship.crew?.list.length} of ${b.crew} left, ${b.foes.filter((id) => s.people.dead.has(id)).length} of hers dead)`);
  if (won) {
    ok(v.event?.kind === 'sail' && opts(s).includes('go'), 'and there is the prize to see to');
    if (kind === 'pirate') {
      ok(!p.wanted().length && p.d.bounty === 5 * 45 && opts(s).includes('ask'), 'no price for a pirate, but a bounty');
      say(s, 'ask');
      ok(p.d.havens.join() === `H${den}`, 'and they know a place');
      say(s, 'burn');
      ok(!v.board && !v.event && !p.d.sail && s.deck.on, 'burnt, and done with');
      const dock = { kind: 'dock' } as SitePlace, coin = inv(s).money();
      ok(p.optionsAt(dock, 'A').some((o) => o.id === 'pirate:bounty' && !o.why) && !p.optionsAt(dock, `H${den}`).length, 'claimed of a harbourmaster');
      p.act('pirate:bounty', 'A');
      ok(inv(s).money() === coin + 225 && !p.d.bounty, 'and paid');
    } else {
      say(s, 'go');
      ok(p.price(1) > 500 && !v.board, 'let go; and she will tell');
    }
  }
  s.dispose();
}
// Set upon: they come over the rail; and beaten.
{
  const x = await sea(), { s, p, v } = x;
  v.event = p.hunted('pirate', () => 0.5);
  say(s, 'stand');
  await s.deck.board();
  s.advance(1);
  const on = v.deck!.on!;
  ok(v.board!.sail!.hunts && s.deck.boarding.fighting, `${v.board!.foes.length} pirates over the rail`);
  s.cargo.take(3, 9, false);
  s.state.yielded = true;
  s.advance(1);
  await tick();
  ok(!v.board && !p.d.sail && s.cargo.at('aboard')[0].n < 9 && x.sh.own.length === 1 && s.deck.on && OBJECT_TILES[s.map.objectAt(on.ox + 12, on.oy, null)]?.name === 'ship_rail', 'yielded to: plundered, and left the ship');
  s.dispose();
}
// Wanted.
{
  const x = await sea(), { s, p, sh, lon, lat } = x;
  p.d.heads[1] = { name: 'Orlan', price: 1200, t: s.game.time };
  ok(p.shut('A') !== null && p.shut('B') === null && p.shut(`H${den}`) === null, 'the realm\'s ports are shut, but for a haven');
  ok(typeof (await sh.plot({ id: 'A', name: 'Onson', lon, lat })) === 'string', 'no course is laid for one');
  let navy = 0;
  for (let i = 0; i < 300; i++) if (p.sight(Math.random)?.text.includes('ship of war')) navy++;
  ok(navy > 25, `the realm's ships look for one: ${navy} days in 300`);
  // (A place beside the wanderer to be a town of theirs.)
  s.justice.settlement = () => ({ id: 'A', name: 'Onson' }) as never;
  s.game.time += 6 * DAY;
  p.run();
  ok(s.law.charged('A', 'piracy') && s.law.wanted('A') && /not a good likeness/.test(logText(s)), 'the charge posted in its towns');
  const hall = { kind: 'townhall' } as unknown as SitePlace, price = p.price(1);
  ok(price < 1200 && p.optionsAt(hall, 'A')[0]?.id === 'pirate:pardon', 'and a pardon to be had');
  p.act('pirate:pardon', 'A');
  ok(!p.wanted().length && !s.law.wanted('A') && p.shut('A') === null, 'bought: no longer wanted');
  // Served instead.
  p.d.heads[1] = { name: 'Orlan', price: 300, t: s.game.time - 9 * DAY };
  p.run();
  ok(s.law.charged('A', 'piracy'), 'charged again');
  s.law.served('A');
  p.run();
  ok(!p.wanted().length, 'served, the realm has had its due');
  // One's own seized in its harbour.
  sh.own.push({ id: 'own9', name: 'the Old Sister', hull: 'cog', sound: 1, at: { lon, lat, port: 'A', name: 'Onson' }, since: s.game.time });
  p.d.heads[1] = { name: 'Orlan', price: 900, t: s.game.time };
  s.game.time += 7 * DAY;
  p.run();
  ok(sh.own.length === 1 && /seized at Onson/.test(logText(s)), 'a ship of one\'s own seized there');
  s.game.time += 900 * DAY;
  p.run();
  ok(!p.wanted().length && /long time since/.test(logText(s)), 'and in time it is forgotten');
  s.dispose();
}
// Taken by a ship of war.
{
  const x = await sea(), { s, p, sh, v } = x;
  p.d.heads[2] = { name: 'Vess', price: 2000, t: s.game.time };
  v.event = p.hunted('navy', () => 0.4, 2);
  ok(opts(s).includes('strike') && !opts(s).includes('pay'), 'a ship of war: no buying her off');
  say(s, 'strike');
  ok(p.arrested === 2, 'given up to');
  await p.carried();
  ok(!s.voyages.v && !sh.own.length && s.prison.active && s.prison.d!.condemned && s.law.charged('B', 'piracy') === s.law.charged('B', 'piracy'), 'in irons, the ship gone, condemned, and in the lockup to wait for the dawn');
  s.dispose();
}
{
  const x = await sea(), { s, p, sh, v } = x;
  p.d.heads[2] = { name: 'Vess', price: 2000, t: s.game.time };
  v.event = p.hunted('navy', () => 0.4, 2);
  say(s, 'stand');
  await s.deck.board();
  s.advance(1);
  let n = 0;
  for (; n < 400 && v.board && !s.state.dead; n++) s.advance(2);
  await tick();
  ok(!s.state.dead && (p.d.sail?.state === 'taken' || (!sh.own.length && !s.voyages.v && s.health()!.bloodShare() > 0.7)), `fought: ${!sh.own.length ? 'beaten down, and carried in' : 'and taken, which nobody will believe'} (${n * 2} s)`);
  s.dispose();
}
finish('piracy');
