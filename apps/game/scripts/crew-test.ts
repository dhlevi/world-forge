/**
 * The crew of a ship of one's own (docs/design/water.md, W6d; game/water/crew.ts, rules/crew.ts): hands hired by name for the
 * posts, what each does for her, pay and stores, their humour, desertion and mutiny (talked down, bought off, fought and lost),
 * one taken ashore in the company and back to their post, a crew left on their own; and all of it kept in a save.
 */
import { Skills } from '../src/actors/components/index';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { GOODS } from '../src/actors/data/goods';
import { checkSave } from '../src/game/migrate';
import type { PlaySession } from '../src/game/session';
import type { Hand } from '../src/game/water/crew';
import type { MarketNode } from '../src/worker/protocol';
import { cookSaves, crewWay, leastFor, moodWord, POST_ORDER, stormHarm, wageFor, WANTS, type Post } from '../src/rules/crew';
import { finish, flatSession, FX as CX, FY, logText, ok } from './harness';

const FX = CX + 40, DAY = 86400, inv = (s: PlaySession) => s.player!.get(Inventory)!;
const tick = () => new Promise((r) => setTimeout(r, 5));
const node = (id: string, name: string, lon: number, lat: number): MarketNode => ({ id, name, tier: 'city', pop: 8000, lon, lat, realm: 1, cond: 60, f: GOODS.map(() => 1), food: 1, nb: [], port: true } as unknown as MarketNode);
let windows = 0;
const start = async (save?: unknown) => {
  const s = await flatSession({ at: [FX, FY], ...(save ? { save: save as never, settle: null } : {}), host: { openCity: async () => {}, toTitle() {}, mercy() {}, voyage: () => void windows++ }, world: {
    riverLanes: async () => [],
    request: (async (kind: string, a: { from: [number, number]; to: [number, number]; lon: number; lat: number }) => (kind === 'seaCourse' ? { pts: [a.from, a.to], km: 700 } : kind === 'landfall' ? { lon: a.lon - 0.02, lat: a.lat, km: 1.5, name: '' } : null)) as never,
  } });
  // (The days are jumped about in: no hunger or thirst of the wanderer's own.)
  s.needs()!.onMessage = () => false;
  const [lon, lat] = s.travel.party();
  s.markets.nodes = [node('A', 'Onson', lon, lat), node('B', 'Farport', lon + 10, lat)] as never;
  s.markets.at = ((id: string) => (s.markets.nodes as MarketNode[]).find((n) => n.id === id)) as never;
  const sk = s.player!.get(Skills)!, was = sk.effective.bind(sk);
  sk.effective = (id: string) => (id === 'leadership' ? 60 : was(id));
  return { s, sh: s.ships, c: s.ships.crew, lon, lat };
};
/** A cog with her crew, lying at Onson. */
const ready = async () => {
  const x = await start(), { s, sh, c } = x;
  inv(s).earn(40000);
  sh.buy('cog', 'A');
  const ship = sh.own[0];
  sh.board(ship, 'A');
  await c.makeUp(ship);
  c.buyStores(ship, 21);
  return { ...x, ship };
};
const sail = async (x: Awaited<ReturnType<typeof ready>>) => {
  const p = await x.sh.plot({ id: 'B', name: 'Farport', lon: x.lon + 10, lat: x.lat });
  if (typeof p === 'string') throw new Error(p);
  return x.sh.sail(p);
};
/** One of a post, for want of one on the quay. */
const give = (list: Hand[], post: Post, n: number): Hand => {
  const h = list.find((x) => x.post === 'hand')!;
  h.post = post;
  h.n = n;
  return h;
};

// The rules.
ok(crewWay(1, 30) === 1 && crewWay(1, 0) < 1 && crewWay(0.5, 30) === 0.75 && crewWay(1, 60) > 1.05, 'a good helmsman, and hands enough: she goes the faster');
ok(stormHarm(1, 60) < 1 && stormHarm(0.4, 0) > 1.3 && cookSaves(60) === 0.7 && cookSaves(0) === 1, 'and takes less harm; and a cook makes the stores go further');
ok(leastFor('cog') === 3 && wageFor('surgeon', 60) > wageFor('surgeon', 30) && moodWord(80) === 'in good heart' && moodWord(10) === 'ugly', 'the least she sails with, what skill costs, and the words for it');

// Hired.
{
  const x = await ready(), { s, sh, c, ship } = x;
  const quay = await c.ask('A'), again = await c.ask('A');
  ok(ship.crew!.list.length === WANTS.cog && new Set(ship.crew!.list.map((h) => h.p.id)).size === WANTS.cog && c.manned(ship) === 1, `${ship.crew!.list.length} hands made up: ${ship.crew!.list.map((h) => h.p.given).join(', ')}`);
  ok(quay.map((h) => h.p.id).join() === again.map((h) => h.p.id).join() && !quay.some((h) => ship.crew!.list.some((y) => y.p.id === h.p.id)), 'and not to be found on the quay again');
  let posts = 0;
  for (let w = 0; w < 6; w++) {
    s.game.time += 7 * DAY;
    posts += (await c.ask('B')).filter((h) => h.post !== 'hand').length;
  }
  ship.crew!.day = s.game.time;
  for (const h of ship.crew!.list) h.paidTo = s.game.time;
  const some = c.forHire('B').find((h) => h.post !== 'hand');
  ok(posts > 6 && (!some || c.whyNotHire(ship, some) !== null), `${posts} for the posts in six weeks at a city; and none hired from another port`);
  // What they do.
  const l = ship.crew!.list, helm0 = c.way(ship), harm0 = c.storm(ship, true, () => 0.9).harm;
  give(l, 'helm', 60);
  ok(c.way(ship) > helm0 && c.storm(ship, true, () => 0.9).harm < harm0, 'a helmsman');
  const d0 = c.days(ship);
  give(l, 'cook', 60);
  ok(c.days(ship) > d0 * 1.3, `a cook: stores for ${Math.floor(d0)} days are for ${Math.floor(c.days(ship))}`);
  ok(!c.storm(ship, false, () => 0.5).helped, 'nobody to bring her through a storm');
  give(l, 'mate', 60);
  const st = c.storm(ship, false, () => 0.5);
  ok(st.helped && /hoarse/.test(st.text), 'a mate, who does');
  ship.sound = 0.6;
  give(l, 'carpenter', 50);
  s.game.time += DAY;
  c.tick(s.game.time);
  ok(ship.sound > 0.6 && ship.sound < 0.62, 'a carpenter, who mends her');
  l[5].hurt = s.game.time + 10 * DAY;
  ok(c.fit(ship).length === 6 && c.manned(ship) < 1, 'one laid up is one hand fewer');
  give(l.filter((h) => h.post === 'hand' && !h.hurt), 'surgeon', 60);
  s.game.time += DAY;
  c.tick(s.game.time);
  ok(l[5].hurt < s.game.time + 8.1 * DAY, 'and is sooner up with a surgeon');
  // On her deck: they, and nobody else.
  for (const h of l) h.mood = 80;
  ok(await s.deck.enter(), 'on deck');
  s.advance(1);
  const r = s.people.person(l[0].p.id)!;
  ok(s.voyages.v!.deck!.folk.length === 7 && r.p.name === l[0].p.name, 'the same faces on deck');
  ok(s.deck.options(r).some((o) => o.id === 'deck:ashore' && !o.why) && /berth|good ship|rains/.test(s.deck.choose(r, 'deck:fare')), 'who say how it is with them');
  // Ashore with the wanderer, and back.
  s.deck.choose(r, 'deck:ashore');
  ok(s.company.has(l[0].p.id) && s.company.of(l[0].p.id)!.sort === 'crew' && l[0].ashore === true && c.aboard(ship).length === 6 && c.list(ship).length === 7, 'one comes along, of the company, and still of the crew');
  s.advance(1);
  ok(s.deck.people().every((p) => p.id !== l[0].p.id), 'and is not there twice');
  s.deck.leave(true);
  const m = sh.moor();
  ok(!!m && ship.at.port === 'A' && ship.crew!.list.length === 7, 'ashore, the rest left aboard');
  s.toLocalAt(m!.lon, m!.lat);
  await tick();
  s.advance(1);
  ok(s.people.person(l[0].p.id)?.present === true, 'one\'s sailor beside one on land');
  ok(s.company.orders(s.company.of(l[0].p.id)!).some((o) => o.id === 'aboard'), 'who can be sent back');
  s.people.person(l[0].p.id)!.actor.get(Health)!.hurt({ kind: 'cut', sev: 5, cause: 'a bramble', now: s.game.time } as never);
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  const t = (await start(save)).s, tl = t.ships.own[0].crew!.list;
  ok(tl.length === 7 && tl[0].ashore === true && t.company.has(tl[0].p.id) && tl[1].post === l[1].post && Math.abs((t.ships.own[0].food ?? 0) - ship.food!) < 0.01, 'all kept in a save');
  t.dispose();
  ok(sh.board(ship, 'A') === null, 'aboard again');
  ok(!s.company.list.length && !l[0].ashore && c.aboard(ship).length === 7 && (c.actor(l[0].p.id)?.get(Health)?.d.wounds.length ?? 0) > 0, 'back to their post as one goes aboard, wound and all');
  s.dispose();
}
// Fed at sea; then not.
{
  const x = await ready(), { s, c, ship } = x;
  const f0 = ship.food!;
  ok(f0 > 100 && c.lots(ship) === Math.ceil(f0 / 30) && x.sh.held(ship) === c.lots(ship), `${f0} days of food and water, in ${c.lots(ship)} lots of the hold`);
  s.game.time += 3 * DAY;
  c.tick(s.game.time);
  ok(ship.food === f0, 'none eaten in harbour');
  ok((await sail(x)) === null, 'to sea');
  s.voyages.v!.hours = 2000;
  s.game.time += DAY;
  c.tick(s.game.time);
  ok(Math.abs(f0 - ship.food! - 8) < 0.01, 'eight mouths at sea, a day');
  const m0 = c.mood(ship);
  ship.food = 2;
  for (let i = 0; i < 4; i++) {
    s.game.time += DAY;
    c.tick(s.game.time);
  }
  ok(ship.food === 0 && (ship.crew!.hungry ?? 0) >= 2 && c.mood(ship) < m0 - 20 && /last of the stores/.test(logText(s)), `nothing left, and they are ${moodWord(c.mood(ship))}`);
  ok(c.causes(ship)[0] === 'hungry', 'and say why');
  let n = 0;
  for (; n < 40 && c.list(ship).length === 7; n++) {
    s.game.time += DAY;
    s.voyages.v!.event = null;
    c.tick(s.game.time);
  }
  ok(n >= 3 && n < 40, 'and at last one dies of it');
  s.dispose();
}
// Overboard, sickness, pay and drink.
{
  const x = await ready(), { s, c, ship } = x, l = ship.crew!.list;
  for (const h of l) h.p.female = false;
  await sail(x);
  const v = s.voyages.v!, who = c.overboard(ship, () => 0.2)!;
  v.event = { kind: 'overboard', text: '', options: [], who: who.p.id };
  s.player!.get(Skills)!.effective = () => 95;
  s.voyages.answer('line');
  const saved = c.list(ship).length === 7;
  ok(saved ? who.mood > 75 : !c.list(ship).includes(who), saved ? 'hauled out, and will not forget it' : 'lost, and struck off');
  v.event = { kind: 'sickness', text: '', options: [] };
  const out = s.voyages.answer('away');
  ok(c.fit(ship).length < c.list(ship).length && /laid up/.test(out), `a sickness: "${out.slice(-60)}"`);
  x.sh.heave();
  ok(c.whyNotDrink(ship) !== null && c.whyNotDismiss(ship, l[0]) !== null, 'no tavern at sea, and nowhere to be sent');
  const m0 = c.mood(ship), coin = inv(s).money();
  c.purse(ship);
  ok(c.mood(ship) > m0 + 8 && coin - inv(s).money() === l.reduce((t, h) => t + (c.list(ship).includes(h) ? h.wage * 7 : 0), 0) && c.whyNotPurse(ship) !== null, 'a purse shared out');
  s.dispose();
}
// Desertion.
{
  const x = await ready(), { s, sh, c, ship } = x;
  for (const h of ship.crew!.list) h.mood = 20;
  for (let i = 0; i < 6 && ship.crew; i++) {
    for (const h of ship.crew.list) h.mood = 20;
    s.game.time += DAY;
    c.tick(s.game.time);
  }
  ok((ship.crew?.list.length ?? 0) < 7 && /will not be back/.test(logText(s)), `in port they leave: ${ship.crew?.list.length ?? 0} of seven left after six days`);
  s.dispose();
  void sh;
}
// Mutiny.
const mutiny = async (loyal: number) => {
  const x = await ready(), { s, c, ship } = x, l = ship.crew!.list;
  await sail(x);
  s.voyages.v!.hours = 2000;
  s.voyages.v!.leg = 0;
  l.forEach((h, i) => (h.mood = i < loyal ? 70 : 2));
  for (let i = 0; i < 30 && !s.voyages.v!.event; i++) {
    l.forEach((h, k) => (h.mood = k < loyal ? 70 : 2));
    s.game.time += 3600 * 24;
    ship.food = 300;
    c.tick(s.game.time);
  }
  return x;
};
{
  const x = await mutiny(0), { s, c, ship } = x, v = s.voyages.v!;
  ok(v.event?.kind === 'mutiny' && v.event.options.length === 5, `they rise: "${v.event?.text.slice(0, 90)}..."`);
  const save = JSON.parse(JSON.stringify(s.snapshot())), t = (await start(save)).s;
  ok(t.voyages.v!.event?.kind === 'mutiny', 'and a save does not make them sit down again');
  t.dispose();
  const real = s.player!.get(Skills)!.effective;
  s.player!.get(Skills)!.effective = () => 0;
  let failed = false;
  for (let i = 0; i < 12 && !failed; i++) {
    v.event = c.mutiny(ship);
    s.voyages.answer('talk');
    failed = !!v.event;
    for (const h of ship.crew!.list) h.mood = 5;
  }
  ok(failed && (v.event as { options: unknown[] } | null)?.options.length === 3, 'badly put, it is worse');
  s.player!.get(Skills)!.effective = real;
  const coin = inv(s).money();
  s.voyages.answer('buy');
  ok(!v.event && inv(s).money() < coin && c.mood(ship) >= 50 && (ship.crew!.truce ?? 0) > s.game.time, 'bought off');
  for (const h of ship.crew!.list) h.mood = 5;
  v.event = c.mutiny(ship);
  s.voyages.answer('word');
  ok(ship.crew!.list.every((h) => h.quits), 'or given one\'s word');
  v.done = v.hours;
  x.sh.heave();
  ok(!ship.crew, 'and at the next port they are gone');
  s.dispose();
}
{
  const x = await mutiny(3), { s, sh, c, ship } = x, v = s.voyages.v!;
  if (!v.event) v.event = c.mutiny(ship);
  const { angry, loyal } = c.sides(ship);
  ok(angry.length === 4 && loyal.length === 3, 'four against, three for');
  s.voyages.answer('fight');
  ok(v.board?.mutiny === true, 'to blows');
  await s.deck.board();
  const b = v.board!;
  ok(b.laid === true && b.foes.length === 4 && s.deck.boarding.fighting && s.deck.boarding.ours(loyal[0].p.id) && s.deck.boarding.against(angry[0].p.id) && !s.deck.boarding.ours(angry[0].p.id), 'on deck');
  s.advance(1);
  const mid = JSON.parse(JSON.stringify(s.snapshot())), t = (await start(mid)).s;
  ok(t.deck.boarding.fighting && t.voyages.v!.board!.mutiny === true && [...t.people.all()].filter((r) => r.fight && b.foes.includes(r.p.id)).length >= 3, 'saved in the middle of it, and taken up there');
  t.dispose();
  let n = 0;
  for (; n < 400 && v.board && !s.state.dead && !sh.crew.adrift; n++) s.advance(2);
  await tick();
  const won = sh.own.length === 1;
  ok(!v.board, `over in ${n * 2} seconds: ${won ? 'put down' : 'lost'}`);
  if (won) ok(s.deck.on && c.mood(ship) >= 34 && [...s.people.all()].every((r) => !r.fight) && /very quiet/.test(logText(s)), 'and the rest go back to the ropes');
  s.dispose();
}
{
  const x = await mutiny(0), { s, sh, c, ship } = x, v = s.voyages.v!;
  s.cargo.lots.push({ k: 0, n: 3, paid: 30, at: 'aboard' });
  v.event = c.mutiny(ship);
  s.voyages.answer('fight');
  await s.deck.board();
  s.advance(1);
  s.state.yielded = true;
  s.advance(1);
  await tick();
  await tick();
  ok(!sh.own.length && !s.voyages.v && !s.deck.on && s.state.mode === 'local' && !s.state.yielded && !s.cargo.lots.length && /makes sail/.test(logText(s)), 'yielded to: the ship is theirs, and the wanderer in the boat');
  s.dispose();
}
{
  const x = await mutiny(0), { s, sh, c, ship } = x;
  s.voyages.v!.event = c.mutiny(ship);
  s.voyages.answer('yield');
  ok(sh.sinking, 'or given her outright');
  await sh.founder();
  ok(!sh.own.length && s.state.mode === 'local', 'and rowed away from');
  s.dispose();
}
// Left at anchor with nothing.
{
  const x = await ready(), { s, sh, c, ship } = x;
  await sail(x);
  sh.heave();
  await sh.ashore();
  ship.food = 5;
  s.game.time += 60 * DAY;
  c.tick(s.game.time);
  ok(!ship.crew && !!ship.at.port && (ship.debt ?? 0) > 0 && /grew tired of waiting/.test(logText(s)), 'left at anchor too long, they take her in to port');
  s.dispose();
}
// An older save, when a crew was a number.
{
  const x = await ready(), { s } = x, save = JSON.parse(JSON.stringify(s.snapshot()));
  save.ships.own[0].crew = { n: 6, paidTo: s.game.time - DAY };
  delete save.ships.own[0].food;
  const t = (await start(save)).s, l = t.ships.own[0].crew!.list;
  ok(l.length === 6 && l.filter((h) => h.post !== 'hand').length === 3 && t.ships.own[0].food! > 0 && POST_ORDER.includes(l[0].post), 'an older save\'s crew are given faces');
  t.dispose();
  s.dispose();
}
finish('crew');
