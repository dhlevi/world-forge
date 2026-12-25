/**
 * Others in the trade (docs/design/quests.md, Rivals; rules/rivals.ts, game/story/rivals.ts, game/events/rivals.ts): who they are, the same each
 * time; the notices they take and those open to all; their work done, failed, or the end of them; a race won and lost, with money on it;
 * one met, and gone in with, bought off, sent wrong, warned and hired; one lost found alive, or what is left; grudges; talk; and saving.
 */
import { OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Skills } from '../src/actors/components/index';
import { Inventory } from '../src/actors/items/inventory';
import { Needs } from '../src/actors/needs';
import { checkSave } from '../src/game/migrate';
import type { Quest } from '../src/game/quests';
import type { Job } from '../src/game/story/rivals';
import type { PlaySession } from '../src/game/session';
import { endOf, hardness, rivalOf, WAGER, type Rival } from '../src/rules/rivals';
import type { MarketNode } from '../src/worker/protocol';
import { finish, flatSession, FX, FY, logText, ok, townAt } from './harness';

const DAY = 86400, inv = (s: PlaySession) => s.player!.get(Inventory)!;

console.log('who they are');
{
  const a = rivalOf('x', 'c1', 0, 0, 0), b = rivalOf('x', 'c1', 0, 0, 0), c = rivalOf('x', 'c1', 0, 1, 0);
  ok(JSON.stringify(a) === JSON.stringify(b) && a.id !== c.id, `the same each time: ${a.name}, called ${a.by}, ${a.bent}, ${a.manner}, ${a.skill}`);
  const all = Array.from({ length: 200 }, (_, i) => rivalOf('x', `t${i}`, 0, 0, i % 5));
  ok(new Set(all.map((x) => x.bent)).size === 4 && new Set(all.map((x) => x.manner)).size === 4 && all.every((x) => x.name && x.skill >= 30 && x.skill < 66), 'of all kinds');
  const odds = (x: Partial<Rival>, pay: number) => {
    let r = 1, n = 0, l = 0;
    for (let i = 0; i < 2000; i++) {
      const e = endOf({ ...a, ...x }, 'clear', pay, () => (r = (r * 16807) % 2147483647) / 2147483647);
      if (e === 'done') n++;
      if (e === 'lost') l++;
    }
    return [n / 2000, l / 2000];
  };
  const [good] = odds({ skill: 65, band: 3 }, 40), [poor, gone] = odds({ skill: 30, band: 1 }, 160);
  ok(good > 0.75 && poor < 0.35 && gone > 0.15 && hardness('carry', 500) < hardness('look', 10), `the good and many mostly manage it (${good.toFixed(2)}); the green and alone mostly do not (${poor.toFixed(2)})`);
}

const start = async (save?: unknown) => {
  const s = await flatSession({ at: [FX, FY], around: 3, sites: [townAt(FX, FY)], ...(save ? { save: save as never, settle: null } : {}), world: {
    game: async () => [{ id: 'wolf', density: 1 }, { id: 'red_deer', density: 2 }],
    requestArea: async (box: { west: number; east: number; south: number; north: number }) => {
      const lon = (box.west + box.east) / 2, lat = (box.south + box.north) / 2;
      return { roads: [], places: [{ id: 'l1', name: 'the Old Barrow', kind: 'ruin', tier: 'lair', lon, lat: lat + 0.027 }, { id: 'c2', name: 'Ashby', tier: 'town', lon: lon + 0.14, lat }] };
    },
  } as never });
  const [lon, lat] = s.travel.party();
  s.markets.nodes = [['c1', 'Onson', lon, 'city'], ['c2', 'Ashby', lon + 0.14, 'town']].map(([id, name, x, tier]) => ({ id, name, tier, pop: 8000, lon: x, lat, realm: 0, cond: 60, f: [], food: 1, nb: [] })) as unknown as MarketNode[];
  s.markets.at = ((id: string) => s.markets.nodes!.find((n) => n.id === id)) as never;
  s.events.nextAt = 1e15;
  await s.quests.prepareHere();
  await s.quests.prepare('c1', lon, lat);
  const board = { id: 'c1', name: 'Onson', lon, lat, cultureIndex: 0, places: ['inn', 'barracks', 'temple', 'countinghouse', 'market', 'guildhall', 'tavern'].map((k, i) => ({ id: `p${i}`, kind: k, role: k, name: `the ${k}`, lon, lat })) } as never;
  return { s, g: s.game, rv: s.rivals, lon, lat, board };
};
const fit = (s: PlaySession) => {
  Object.assign(s.player!.need(Needs).d, { hydrated: 100, hydrationL: 2, stomachL: 0.5, nourish: 100, stomachKcal: 800, reserveKcal: 2000, fatigue: 0, debt: 0 });
  const h = s.health();
  if (h) h.setNow(s.game.time);
};

console.log('the boards');
const { s, g, rv, lon, lat, board } = await start();
{
  const week0 = Math.floor(g.time / (7 * DAY)) * 7 * DAY;
  let open = 0, taken = 0, many = 0, seen = 0;
  for (let w = 0; w < 30; w++) {
    g.time = week0 + (w * 7 + 1) * DAY;
    const l = s.quests.notices(board), again = s.quests.notices(board);
    seen += l.length;
    ok(JSON.stringify(l.map((q) => q.reward)) === JSON.stringify(again.map((q) => q.reward)) || w > 0, 'the same each time it is read');
    for (const q of l) {
      const j = rv.job(q.id);
      if (j?.open) open++;
      else if (j) taken++;
    }
    if (l.filter((q) => rv.job(q.id) && !rv.job(q.id)!.open).length > l.length / 2) many++;
    g.time += 5 * DAY;
    rv.tick(g.time);
  }
  ok(open > 3 && taken > 5 && !many && open + taken < seen * 0.7, `thirty weeks: of ${seen} notices, ${taken} taken by others and ${open} open to all, never more than half of a board gone`);
  ok(rv.d.jobs.length < 30 && rv.d.tales.length > 0, 'and what is long past let go');
}

/** A job set up as wanted: one of them after a notice. */
const race = (o: Partial<Job> = {}, x: PlaySession = s): { q: Quest; j: Job; key: string } => {
  const r = x.rivals;
  for (;;) {
    x.game.time += 7 * DAY;
    fit(x);
    r.d.jobs = [];
    for (const k of Object.values(r.d.by)) Object.assign(k, { until: undefined, lost: undefined, grudge: undefined });
    const q = x.quests.notices(board).find((n) => n.state === 'offered' && /bounty|scout|clear/.test(n.template));
    if (!q) continue;
    r.d.jobs = [];
    const key = r.about(lon, lat)[0].key;
    r.rec(key).heard = true;
    const j: Job = { q: q.id, title: q.title, work: 'look', pay: 40, site: { id: 'c1', name: 'Onson', lon, lat }, at: { name: 'the Old Barrow', lon: lon + 0.05, lat: lat + 0.05 }, who: key, open: true, start: x.game.time + DAY, end: x.game.time + 4 * DAY, how: 'done', state: 'set', ...o };
    r.d.jobs.push(j);
    return { q, j, key };
  }
};

console.log('taken, and to be had again');
{
  const { q, j } = race({ open: undefined });
  ok(rv.board(q) === null, 'nothing under it yet');
  g.time = j.start + 3600;
  rv.tick(g.time);
  ok(/^Taken up today, by .*, called /.test(rv.board(q)!.line) && /Someone else/.test(s.quests.take(q)) && q.state === 'offered', rv.board(q)!.line);
  j.how = 'failed';
  g.time = j.end + 60;
  rv.tick(g.time);
  ok(!rv.board(q)!.gone && /still to be had/.test(rv.board(q)!.line) && !rv.able(j.who), rv.board(q)!.line);
  ok(/You take on/.test(s.quests.take(q)), 'and the wanderer may take it after all');
  s.quests.giveUp(q);
  const b = race({ open: undefined });
  s.quests.take(b.q);
  g.time = b.j.end + DAY;
  rv.tick(g.time);
  ok(!rv.job(b.q.id) && b.q.state === 'active', 'one not open is the wanderer\'s once taken');
  s.quests.giveUp(b.q);
}

console.log('a race');
{
  const { q, j, key } = race();
  ok(/Open to all comers.*means to try for it/.test(rv.board(q)!.line), rv.board(q)!.line);
  s.quests.take(q);
  ok(!!j.mine, 'the wanderer after it too');
  const m = inv(s).money();
  inv(s).earn(100);
  ok(rv.wager(j) && inv(s).money() === m + 100 - WAGER, 'money on it');
  g.time = j.end + 60;
  fit(s);
  rv.tick(g.time);
  ok(q.state === 'overtaken' && rv.rec(key).won === 1 && /brought it in before you/.test(logText(s)), 'lost: told on coming to town');
  const b = race();
  s.quests.take(b.q);
  rv.wager(b.j);
  const m2 = inv(s).money();
  b.q.state = 'done';
  rv.tick(g.time);
  ok(inv(s).money() === m2 + 2 * WAGER && rv.rec(b.key).beaten === 1 && !rv.job(b.q.id), 'won, and the stakes with it');
}

console.log('met, and dealt with');
const person = (id: string) => [...s.people.everyone()].find((r) => r.p.id === id)!;
/** The street empty again: whoever was met has gone their way. */
const gone = () => {
  for (const r of [...s.people.everyone()]) s.people.drop(r);
};
const meet = async (o: Partial<Job> = {}) => {
  const x = race(o);
  s.quests.take(x.q);
  rv.meetable = () => [{ key: x.key, w: 1 }];
  s.events.list = [];
  gone();
  ok(await s.events.sendFor('adventurer', 'town'), `met: ${rv.called(x.key)}`);
  const e = s.events.list[s.events.list.length - 1];
  return { ...x, e, id: rv.one(x.key).id, opt: (w: string) => s.events.optionsFor(rv.one(x.key).id).find((y) => y.id.endsWith(`:${w}`)), act: (w: string) => s.events.choose(`ev:${e.id}:${w}`) };
};
{
  inv(s).earn(5000);
  const a = await meet();
  ok(person(a.id).actor.get(Inventory)!.held('right') !== undefined && /same work/.test(logText(s)), 'armed, and after the same work');
  ok(a.opt('about')!.label.length > 0 && a.act('about').includes(a.q.title), a.act('about'));
  s.people.opinions.add(a.id, 'x', 'a test', 40, g.time, 1000);
  ok(a.opt('join')?.why === null, 'would go in with one they like');
  a.act('join');
  ok(s.company.has(a.id) && a.q.payFactor === 0.5 && !rv.job(a.q.id) && !rv.able(a.key), 'in together, for half');
  ok(rv.known().some((x) => x.key === a.key && x.doing === 'With you.'), 'and the journal says so');
  s.company.release(a.id);

  const b = await meet();
  const m = inv(s).money();
  if (!b.opt('aside')!.why) {
    b.act('aside');
    ok(inv(s).money() === m - 20 && !rv.job(b.q.id), 'paid to stand aside');
  } else ok(true, 'too proud to be paid');

  const sk = s.player!.get(Skills)!, was = sk.effective.bind(sk);
  sk.effective = (id: string) => (/deception|intimidation/.test(id) ? 150 : was(id));
  const c = await meet(), end = c.j.end;
  c.act('mislead');
  ok(c.j.end > end && !!c.j.misled && c.opt('mislead') === undefined && !!c.opt('warn')?.why, 'sent off the wrong way');
  c.j.how = 'failed';
  const v = rv.regard(c.key);
  g.time = c.j.end + 60;
  fit(s);
  rv.tick(g.time);
  ok(rv.regard(c.key) < v, 'and they find it out');
  const d = await meet();
  d.act('warn');
  ok(!rv.job(d.q.id), 'warned off');
  sk.effective = was;

  const f = await meet();
  rv.drop(f.j);
  s.people.opinions.add(f.id, 'x', 'a test', 40, g.time, 1000);
  ok(f.opt('hire')?.why === null, f.opt('hire')?.label ?? 'not to be hired');
  const said = f.act('hire');
  ok(s.company.has(f.id), said);
  s.company.release(f.id);

  // A score to settle.
  const h = race();
  rv.rec(h.key).grudge = true;
  s.people.opinions.add(rv.one(h.key).id, 'x', 'a test', -120, g.time, 1000);
  rv.meetable = () => [{ key: h.key, w: 1 }];
  s.events.list = [];
  gone();
  await s.events.sendFor('adventurer', 'town');
  ok(person(rv.one(h.key).id).fight?.foe === 'player' && /something to settle/.test(logText(s)), 'one with a grudge comes to settle it');
  s.people.dead.add(rv.one(h.key).id);
  const gen = rv.rec(h.key).gen;
  rv.tick(g.time);
  ok(rv.rec(h.key).gen === gen + 1 && !rv.able(h.key), 'killed, their place is empty a while');
  for (const r of s.people.all()) r.fight = undefined;
}

console.log('not come back');
{
  const { j, key } = race({ open: undefined, how: 'lost' });
  g.time = j.end + 60;
  rv.tick(g.time);
  const l = rv.rec(key).lost!;
  ok(!!l && rv.news(lon, lat).some((t) => /should have been back/.test(t)), rv.news(lon, lat)[0]);
  ok(rv.destinations().length === 1, 'a place to go and look, on the travel map');
  // Come to where they lie.
  Object.assign(l, { lon, lat });
  fit(s);
  s.events.list = [];
  gone();
  rv.turn();
  await new Promise((r) => setTimeout(r, 20));
  const id = rv.one(key).id;
  ok(person(id)?.plight === 'down' && /has not been seen since/.test(logText(s)), 'found, alive');
  s.people.opinions.add(id, 'x', 'tended my wounds', 40, g.time, 1000);
  s.events.run();
  ok(!rv.rec(key).lost && rv.regard(key) > 60 && /not forget it/.test(logText(s)), 'and seen to, and will not forget it');
  const b = race({ open: undefined, how: 'lost' });
  g.time = b.j.end + 9 * DAY;
  rv.tick(g.time);
  Object.assign(rv.rec(b.key).lost!, { lon, lat });
  const name = rv.one(b.key).name;
  g.time += 120;
  rv.turn();
  const bones: [number, number][] = [];
  for (let dy = -16; dy <= 16; dy++) for (let dx = -16; dx <= 16; dx++) if (OBJECT_TILES[g.map.objectAt(g.px + dx, g.py + dy, null)].name === 'bones') bones.push([g.px + dx, g.py + dy]);
  ok(bones.length === 1 && g.ground.at(...bones[0]).some((i) => i.name?.includes(name)) && /what is left of/.test(logText(s)), 'come to too late: their bones, their gear, and a last page');
}

console.log('saved');
{
  const x = race();
  s.quests.take(x.q);
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  const b = (await start(save)).s;
  ok(b.rivals.job(x.q.id)?.mine === true && JSON.stringify(b.rivals.d.by) === JSON.stringify(rv.d.by), 'kept in a save');
  b.dispose();
}
s.dispose();
finish('rivals');
