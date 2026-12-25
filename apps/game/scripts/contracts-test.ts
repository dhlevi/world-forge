/**
 * Work the wanderer posts (docs/design/quests.md, Contracts; rules/contracts.ts, game/story/contracts.ts): what may be asked and what it pays;
 * put up, taken down, taken up by who would and for enough; goods fetched and carried, a place cleared, one lost found, a homestead kept,
 * and work in hand passed on; what goes wrong with each; one who keeps what they were given; asked to their face; and saving.
 */
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Skills } from '../src/actors/components/index';
import { Needs } from '../src/actors/needs';
import { checkSave } from '../src/game/migrate';
import type { Contract, Offer } from '../src/game/story/contracts';
import { lettered } from '../src/game/town/lettered';
import type { Quest, RoleRef } from '../src/game/quests';
import { TEMPLATE_BY_ID } from '../src/game/quests/templates';
import type { PlaySession } from '../src/game/session';
import { asks, fairFor, daysFor, takesIt } from '../src/rules/contracts';
import type { End } from '../src/rules/rivals';
import type { MarketNode } from '../src/worker/protocol';
import { finish, flatSession, FX, FY, logText, ok, person, townAt } from './harness';

const DAY = 86400, inv = (s: PlaySession) => s.player!.get(Inventory)!;

console.log('what it pays');
ok(asks({ manner: 'greedy', skill: 40 }, 100, 0) > 100 && asks({ manner: 'fair', skill: 40 }, 100, 60) < 70 && takesIt(100, 70) > takesIt(100, 100) && takesIt(50, 100) === 0, 'the greedy want more, friends less, and nobody works for half');
ok(daysFor('carry', 40) > daysFor('carry', 5) && daysFor('carry', 5, 320) > daysFor('carry', 5) + 1 && fairFor('clear', 3) > fairFor('look', 3), 'by the road, the load and the danger');

const start = async (save?: unknown) => {
  const s = await flatSession({ at: [FX, FY], around: 3, sites: [townAt(FX, FY)], people: [person('Ewan', 'merchant', [FX + 2, FY])], ...(save ? { save: save as never, settle: null } : {}), world: {
    game: async () => [{ id: 'wolf', density: 1 }],
    requestArea: async (box: { west: number; east: number; south: number; north: number }) => {
      const lon = (box.west + box.east) / 2, lat = (box.south + box.north) / 2;
      return { roads: [], places: [{ id: 'l1', name: 'the Old Barrow', kind: 'ruin', tier: 'lair', lon, lat: lat + 0.027 }, { id: 'c2', name: 'Ashby', tier: 'town', lon: lon + 0.14, lat }] };
    },
  } as never });
  const [lon, lat] = s.travel.party();
  s.markets.nodes = [['c1', 'Onson', lon, 'city'], ['c2', 'Ashby', lon + 0.14, 'town']].map(([id, name, x, tier]) => ({ id, name, tier, pop: 8000, lon: x, lat, realm: 0, cond: 60, f: [], food: 1, nb: [] })) as unknown as MarketNode[];
  s.markets.at = ((id: string) => s.markets.nodes!.find((n) => n.id === id)) as never;
  s.markets.here = () => undefined;
  s.events.nextAt = 1e15;
  s.player!.need(Skills).language('0', 'Theirs', 100, 90); // (Notices are written by those who can.)
  await s.quests.prepareHere();
  await s.quests.prepare('c1', lon, lat);
  const site = { id: 'c1', name: 'Onson', lon, lat, cultureIndex: 0, places: ['inn', 'barracks', 'temple', 'countinghouse', 'market'].map((k, i) => ({ id: `p${i}`, kind: k, role: k, name: `the ${k}`, lon, lat })) } as never;
  return { s, site, lon, lat };
};
const { s, site, lon, lat } = await start(), g = s.game, k = s.contracts, rv = s.rivals;
const fit = () => {
  Object.assign(s.player!.need(Needs).d, { hydrated: 100, hydrationL: 2, stomachL: 0.5, nourish: 100, stomachKcal: 800, reserveKcal: 2000, fatigue: 0, debt: 0 });
  s.health()?.setNow(g.time);
};
inv(s).earn(20000);
s.homesteads.list.push({ id: 'h1', name: 'your homestead', x: FX + 40, y: FY + 10, founded: 0 });
const keys = rv.about(lon, lat).map((x) => x.key);
for (const x of keys) rv.rec(x);
/** Everyone well, and out of work. */
const idle = () => {
  rv.d.jobs = [];
  for (const x of Object.values(rv.d.by)) Object.assign(x, { until: undefined, lost: undefined });
};
/** Posts an offer, hands it to someone who would, and sees it end. */
const run = (o: Offer | null, how: End, x: { uids?: string[]; keeps?: boolean; late?: number } = {}): Contract => {
  idle();
  const said = k.post(site, o, o?.fair ?? 0, x.uids ?? []);
  const c = k.d.list[k.d.list.length - 1];
  if (!c || c.state !== 'up') throw new Error(said);
  const key = keys.find((q) => k.wants(c, q) !== null)!;
  if (!k.take(c, key)) throw new Error(`not taken: ${c.title}`);
  const j = rv.job(c.id)!;
  j.how = how;
  j.keeps = x.keeps;
  g.time = j.end + 60 + (x.late ?? 0);
  fit();
  rv.tick(g.time);
  k.tick(g.time);
  return c;
};
const carried = (d: string) => inv(s).d.items.filter((i) => i.def === d).reduce((n, i) => n + i.qty, 0);

console.log('put up, and taken');
{
  const o = k.fetch(site, 'plank', 10, 'here')!, m = inv(s).money();
  ok(o.fair > 20 && !o.why && k.fetch(site, 'stone_block', 40, 'here')!.why !== null, `ten planks: about ${o.fair} copper, some ${o.days.toFixed(1)} days`);
  ok(/pins it up/.test(k.post(site, o, o.fair)) && inv(s).money() === m - o.fair - 2, 'put up, its pay laid down');
  const c = k.d.list[0];
  ok(k.at('c1').length === 1 && k.at('c9').length === 0 && /On the board at Onson/.test(k.line(c)), k.line(c));
  k.takeDown(c);
  ok(inv(s).money() === m - 2 && !k.d.list.length, 'taken down again, and all but the ink given back');
  // Left to itself: taken within days at a good price, and never at a bad one.
  k.post(site, o, o.fair * 2);
  k.post(site, k.fetch(site, 'log', 4, 'here'), 5);
  const [good, bad] = k.d.list;
  for (let h = 0; h < 24 * 10 && good.state === 'up'; h++) k.tick((g.time += 3600));
  ok(good.state === 'out' && bad.state === 'up' && !!rv.job(good.id)?.hired, `a good price is taken in ${((g.time - good.posted) / DAY).toFixed(1)} days: ${k.line(good)}`);
  ok(/has taken down your notice/.test(logText(s)), 'and told, if one is there to see');
  g.time = bad.posted + 15 * DAY;
  fit();
  k.tick(g.time);
  ok(bad.state === 'back' && bad.coin === 5 && /Nobody would take it/.test(k.line(bad)), k.line(bad));
  k.collect(bad);
  k.d.list = [];
  ok(k.whyNot(o, 0) !== null && k.whyNot(null, 5) !== null, 'not for nothing, nor for nobody knows what');
}

console.log('who writes it');
{
  const sk = s.player!.need(Skills), was = sk.d.languages, o = k.fetch(site, 'log', 4, 'here')!, there = { ...(site as object), cultureIndex: 0 } as never, m = inv(s).money();
  sk.d.languages = {};
  ok(/cannot write/.test(k.whyNot(o, o.fair, there) ?? '') && /cannot write/.test(k.post(there, o, o.fair)) && !k.d.list.length && inv(s).money() === m, `one without letters pins nothing up: ${k.whyNot(o, o.fair, there)}`);
  sk.language('1', 'Another', 100, 90);
  ok(!!k.whyNotWrite(there), 'nor one who writes another tongue');
  sk.language('0', 'Theirs', 40, 30);
  ok(!k.whyNotWrite(there) && k.writer(there) === 'self', 'one who reads it can');
  sk.d.languages = {};
  const f = s.company.following.bind(s.company), scribe = person('Wat', 'scribe', [FX, FY]), hand = { ...person('Hob', 'labourer', [FX, FY]), means: 'poor' as const };
  ok(lettered(scribe) && !lettered({ ...scribe, age: 6 }), 'a scribe has letters, a small child none');
  const share = (means: 'rich' | 'poor') => Array.from({ length: 300 }, (_, i) => lettered({ ...hand, id: `q${i}`, means })).filter(Boolean).length / 300;
  ok(share('rich') > 0.8 && share('poor') < 0.15, 'of the rest, by their means');
  s.company.following = (() => [{ p: scribe }]) as never;
  const said = k.post(there, o, o.fair);
  ok(/Wat writes it out for you/.test(said) && k.d.list.length === 1, said);
  s.company.following = (() => [{ p: { ...scribe, culture: 5 } }]) as never;
  ok(!!k.whyNotWrite(there), 'but not one of another people, in a tongue not their own');
  s.company.following = f;
  k.takeDown(k.d.list[0]);
  k.d.list = [];
  sk.d.languages = was;
}

console.log('goods');
{
  const a = run(k.fetch(site, 'plank', 10, 'here'), 'done');
  ok(a.state === 'back' && a.goods!.reduce((n, i) => n + i.qty, 0) === 10 && !a.coin, k.line(a));
  const n0 = carried('plank');
  k.collect(a);
  ok(carried('plank') > n0, `as many taken as can be carried (${carried('plank') - n0})${a.goods ? ', and the rest waits' : ''}`);
  const b = run(k.fetch(site, 'log', 4, 'home:h1'), 'done');
  ok(g.ground.at(FX + 40, FY + 11).filter((i) => i.def === 'log').length === 4, k.line(b));
  const c = run(k.fetch(site, 'plank', 5, 'here'), 'failed');
  ok(c.state === 'back' && c.coin === Math.round(c.pay * 0.9), k.line(c));
  k.d.list = [];

  const it = makeItem('book');
  inv(s).stow(it);
  ok(k.loose().some((i) => i.uid === it.uid), 'something to send');
  const d = run(k.carry(site, [it.uid], 'c2'), 'done', { uids: [it.uid] });
  ok(d.site.id === 'c2' && d.goods?.[0].def === 'book' && carried('book') === 0 && k.at('c1').length === 0, k.line(d));
  k.collect(d);
  ok(carried('book') === 1, 'and had again there');
  const it2 = inv(s).d.items.find((i) => i.def === 'book')!;
  const e = run(k.carry(site, [it2.uid], 'c2'), 'done', { uids: [it2.uid], keeps: true });
  const thief = keys.find((q) => rv.rec(q).owes)!;
  ok(!e.goods && !!thief && e.coin !== undefined && /went off with it/.test(e.word!), e.word!);
  ok(rv.known().some((q) => /Went off with what was yours/.test(q.word)), 'and it is in the journal');
  rv.rec(thief).owes = undefined;
  k.d.list = [];
}

console.log('a place, a person, a homestead');
{
  const o = k.offers(site).find((x) => x.kind === 'clear')!;
  run(o, 'done');
  ok(s.sites.places.get('l1')?.swept !== undefined && s.sites.sweptAt('room:l1:1') !== undefined, 'a place cleared, and empty when the wanderer comes');
  k.d.list = [];
  const a = run(k.offers(site).find((x) => x.kind === 'clear')!, 'lost');
  ok(keys.some((q) => rv.rec(q).lost) && a.coin !== undefined, k.line(a));
  k.d.list = [];
  const lost = (dies: number) => {
    idle();
    rv.rec(keys[0]).lost = { lon: lon + 0.05, lat, name: 'the Old Barrow', t: g.time, dies: g.time + dies, title: 'a job', told: true };
    return k.offers(site).find((x) => x.kind === 'find')!;
  };
  const f = lost(30 * DAY), l = rv.rec(keys[0]).lost;
  const v = rv.regard(keys[0]);
  k.post(site, f, f.fair);
  const c = k.d.list[0], who = keys.slice(1).find((q) => k.wants(c, q) !== null)!;
  ok(k.wants(c, keys[0]) === null, 'one lost does not look for themselves');
  k.take(c, who);
  Object.assign(rv.job(c.id)!, { how: 'done' });
  g.time = rv.job(c.id)!.end + 60;
  fit();
  rv.tick(g.time);
  ok(!!l && !rv.rec(keys[0]).lost && rv.regard(keys[0]) > v + 15, c.word!);
  k.d.list = [];
  const f2 = lost(-20 * DAY), name = rv.one(keys[0]).name;
  k.post(site, f2, f2.fair);
  const c2 = k.d.list[0];
  k.take(c2, keys.slice(1).find((q) => k.wants(c2, q) !== null)!);
  Object.assign(rv.job(c2.id)!, { how: 'done' });
  g.time = rv.job(c2.id)!.end + 60;
  fit();
  rv.tick(g.time);
  ok(c2.goods!.some((i) => i.name?.includes(name)), c2.word!);
  k.d.list = [];
  idle();
  const h = k.offers(site).find((x) => x.kind === 'guard' && /14 days/.test(x.title))!;
  k.post(site, h, h.fair);
  const c3 = k.d.list[0], key = keys.find((q) => k.wants(c3, q) !== null)!;
  k.take(c3, key);
  ok(k.guarding('h1') === key && k.people().length === 1 && !rv.meetable().some((q) => q.key === key), `a homestead kept a fortnight for about ${h.fair} copper, and they are there to be seen`);
  s.people.dead.add(rv.one(key).id);
  rv.tick(g.time);
  k.tick(g.time);
  ok(c3.state === 'up' && k.guarding('h1') === null, 'killed at it: the notice goes up again');
  s.people.dead.delete(rv.one(key).id);
  k.d.list = [];
}

console.log('work in hand, passed on');
{
  const take = (re: RegExp): Quest => {
    for (let i = 0; i < 400; i++) {
      idle();
      g.time += 7 * DAY;
      fit();
      const q = s.quests.notices(site).find((x) => x.state === 'offered' && re.test(x.template));
      idle();
      if (!q) continue;
      s.quests.take(q);
      return q;
    }
    throw new Error(`none ${re}`);
  };
  const pass = (q: Quest) => k.offers(site).find((o) => o.kind === 'pass' && o.id.startsWith(`pass:${q.id}:`))!;
  const settle = () => s.quests.run();
  const a = take(/letter|supplies|physic/), o = pass(a), item = s.quests.current(a)!.tasks[0].item;
  ok(!!o && /take what is to be carried/.test(o.about), o?.title ?? 'none');
  a.flags = [];
  run(o, 'done');
  settle();
  ok(!inv(s).d.items.some((i) => i.uid === item) && a.state === 'done', `a letter carried for the wanderer: ${s.quests.tell(a).find((t) => /for money/.test(t))}`);
  k.d.list = [];
  const b = take(/letter|supplies|physic/);
  const back = run(pass(b), 'failed');
  k.collect(back);
  ok(b.state === 'active' && inv(s).d.items.some((i) => i.uid === s.quests.current(b)!.tasks[0].item), 'or brought back');
  run(pass(b), 'lost');
  ok(b.state === 'failed', 'or lost, and the work with it');
  k.d.list = [];
  const c = take(/bounty|clear|scout/), oc = pass(c);
  c.flags = [];
  ok(!!oc, oc?.title ?? 'none');
  run(oc, 'done');
  settle();
  ok(!s.quests.current(c)?.tasks.some((t) => /defeat|explore/.test(t.type)), 'a hunt, or a place, seen to: the pay is still to be asked for');
  k.d.list = [];
  if (c.state === 'active') s.quests.giveUp(c);
  // A person to be seen somewhere.
  const escort = (seed: number): Quest => {
    const giver: RoleRef = { kind: 'person', id: 'Ewan', name: 'merchant', given: 'Ewan', means: 'middling', siteId: 'c1', siteName: 'Onson', lon, lat };
    const q = s.quests.make(TEMPLATE_BY_ID.get('job_escort')!, giver, s.quests.countryOf('c1'), seed, { lon, lat })!;
    q.flags = [];
    s.quests.take(q);
    s.quests.run();
    return q;
  };
  const e = escort(5), oe = pass(e);
  ok(e.escort?.mode === 'follow' && /Ewan goes with them/.test(oe?.about ?? ''), oe?.about ?? 'none');
  run(oe, 'failed');
  ok(e.state === 'active' && e.escort!.mode === 'follow' && !!e.escort!.travelling, 'brought back, and with the wanderer again');
  k.d.list = [];
  run(pass(e), 'done');
  settle();
  ok(e.state === 'done' && e.escort!.mode === 'arrived', 'or seen there, and the wanderer paid for it');
  k.d.list = [];
}

console.log('to their face');
{
  idle();
  const o = k.fetch(site, 'plank', 10, 'here')!;
  k.post(site, o, Math.round(o.fair * 0.7));
  const c = k.d.list[0], key = keys.find((q) => k.wants(c, q) !== null)!, id = rv.one(key).id;
  for (const q of keys) rv.rec(q).grudge = undefined;
  rv.meetable = () => [{ key, w: 1 }];
  s.events.list = [];
  ok(await s.events.sendFor('adventurer', 'town'), 'met');
  const e = s.events.list[0], opt = (w: string) => s.events.optionsFor(id).find((y) => y.id.endsWith(`:${w}`));
  ok(/notice of mine/.test(opt('mine')!.label), opt('mine')!.label);
  const said = s.events.choose(`ev:${e.id}:mine`);
  ok(c.state === 'up' && !!opt('mine')!.why, said);
  c.pay = o.fair * 2;
  e.done = 'met';
  ok(/That will do/.test(s.events.choose(`ev:${e.id}:mine`)) && c.state === 'out' && c.who === key, 'for enough, they go and do it');
  // One who went off with something.
  idle();
  k.d.list = [];
  Object.assign(e, { state: 'on', done: 'met' });
  rv.rec(key).owes = 55;
  const sk = s.player!.get(Skills)!, was = sk.effective.bind(sk);
  sk.effective = (x: string) => (x === 'intimidation' ? 160 : was(x));
  const m = inv(s).money(), t = s.events.choose(`ev:${e.id}:owes`);
  ok(inv(s).money() === m + 55 && !rv.rec(key).owes, t);
}

console.log('saved');
{
  const o = k.fetch(site, 'plank', 10, 'here')!;
  k.d.list = [];
  k.post(site, o, o.fair);
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  const b = (await start(save)).s;
  ok(JSON.stringify(b.contracts.d) === JSON.stringify(k.d), 'kept in a save');
  b.dispose();
}
s.dispose();
finish('contracts');
