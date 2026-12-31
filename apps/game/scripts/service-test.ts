/**
 * Serving a great foe (docs/design/great-foes.md; rules/service.ts, game/story/service.ts): taken on, let by, his work done as told and
 * otherwise, the ranks and what they bring, what the towns make of it, going behind his back, and saving.
 */
import { Inventory } from '../src/actors/items/inventory';
import { Skills } from '../src/actors/components';
import { Needs } from '../src/actors/needs';
import { checkSave } from '../src/game/migrate';
import type { Menace } from '../src/game/story/menaces';
import type { PlaySession } from '../src/game/session';
import { checkTemplates } from '../src/game/quests/templates';
import { opensFor, ownMen, RANKS, rankOf, TELLS, WORK } from '../src/rules/service';
import type { Resident } from '../src/world/population';
import type { MarketNode } from '../src/worker/protocol';
import { finish, flatSession, FX, FY, logText, ok, person, townAt } from './harness';

const DAY = 86400, NG = 40;
console.log('the numbers');
ok(RANKS.length === 4 && rankOf(0) === 0 && rankOf(64) === 1 && rankOf(100) === 3 && ownMen(100) === 8 && ownMen(10) === 4, 'four ranks, and four to eight men to a captain');
ok(TELLS.pay(3) > TELLS.pay(0) && TELLS.heard(3) > TELLS.heard(0) && opensFor(3, 40) > opensFor(1, 90), 'the nearer to him, the more one is worth to the town, and the likelier to be found out');
ok(!checkTemplates().length, checkTemplates().join('; ') || 'his work is whole');

const start = async (save?: unknown) => {
  const s = await flatSession({ at: [FX, FY], around: 4, sites: [townAt(FX, FY)], people: [person('Ewan', 'merchant', [FX + 2, FY]), person('Oda', 'reeve', [FX - 2, FY])], ...(save ? { save: save as never, settle: null } : {}), world: {
    game: async () => [{ id: 'wolf', density: 1 }],
    requestArea: async (box: { west: number; east: number; south: number; north: number }) => {
      const lon = (box.west + box.east) / 2, lat = (box.south + box.north) / 2;
      return { roads: [], places: [{ id: 'v1', name: 'Nether Wick', tier: 'village', lon: lon + 0.04, lat }, { id: 'v2', name: 'Stubb', tier: 'hamlet', lon, lat: lat + 0.05 }, { id: 'c2', name: 'Ashby', tier: 'town', lon: lon + 0.2, lat, city: true }] };
    },
  } as never });
  const [lon, lat] = s.travel.party();
  s.markets.setMarkets([['c1', 'Onson', lon, 'town', 1], ['c2', 'Ashby', lon + 0.2, 'town', 0], ['c3', 'Farhold', lon + 6, 'town', 1]].map(([id, name, x, tier, nb]) => ({ id, name, tier, pop: 8000, lon: x, lat, realm: 0, cond: 60, f: new Array(NG).fill(1), food: 1, nb: id === 'c3' ? [] : [[nb, 15, 0, 0]] })) as unknown as MarketNode[]);
  s.events.nextAt = 1e15;
  await s.quests.prepareHere();
  await s.quests.prepare('c1', lon, lat);
  s.menaces.d.day = Math.floor(s.game.time / DAY);
  return s;
};
let s: PlaySession = await start();
const fit = () => {
  Object.assign(s.player!.need(Needs).d, { hydrated: 100, hydrationL: 2, stomachL: 0.5, nourish: 100, stomachKcal: 800, reserveKcal: 2000, fatigue: 0, debt: 0 });
  s.health()?.setNow(s.game.time);
};
const res = (id: string) => [...s.people.everyone()].find((r) => r.p.id === id);
const inv = () => s.player!.get(Inventory)!;
const skill = (id: string, v: number) => void (s.player!.get(Skills)!.d.levels[id] = v);
const has = (r: Resident, id: string) => s.service.options(r).find((o) => o.id === id);
const say = (r: Resident, id: string) => s.service.choose(r, id);
/** A foe upon the town, one of its camps set down beside the wanderer by day. */
const foe = async (step: number, camp: 'c0' | 'seat' = 'c0'): Promise<{ m: Menace; r: Resident }> => {
  s = await start();
  const m = s.menaces.begin([0, 90], 'c1')!;
  m.step = step;
  const c = m.camps.find((x) => x.id === camp)!, ll = s.travel.frame.toLL([(FX + 30 + 0.5) * 1.5, -(FY + 0.5) * 1.5]);
  Object.assign(c, { lon: ll[0], lat: ll[1] });
  s.game.time = Math.floor(s.game.time / DAY) * DAY + 34 * 3600;
  fit();
  m.asked = s.game.time;
  s.advance(1);
  s.advance(1);
  return { m, r: res(c.who.id)! };
};
/** The work in hand, brought to its end by the ways named. */
const through = (m: Menace, ways: string[]) => {
  const q = s.service.job(m)!;
  for (let i = 0; i < 8 && q.state === 'active'; i++) {
    const part = s.quests.current(q)!, want = part.tasks.flatMap((k) => (k.options ?? []).map((o) => o.id)).find((x) => ways.includes(x));
    if (part.tasks.some((k) => k.type === 'explore')) s.quests.resolve(q, '');
    else s.quests.resolve(q, ways.find((w) => part.tasks.some((k) => (k.options ?? []).some((o) => w === o.id || w === `${o.id}:fail`))) ?? want ?? '');
  }
  return q;
};
/** A piece of work of a kind, given by a captain. */
const given = (m: Menace, r: Resident, id: string) => {
  const v = m.serve!, from = v.did + 1;
  for (let i = 0; i < 60; i++) {
    v.did = from + i;
    v.free = 0;
    v.last = undefined;
    say(r, 'sv:work');
    const q = (s.service as unknown as { spoken: Map<string, { template: string; text: string; title: string; words: Record<string, string>; roles: Record<string, unknown> }> }).spoken.get(m.id);
    if (q?.template === id) {
      // (The one bound in the town, as if met there.)
      for (const k of ['elder', 'talker', 'hunter', 'warden']) if (k in q.roles) q.roles[k] = { kind: 'person', id: 'x', name: 'miller', given: 'Hob', siteId: 'v1', siteName: 'Nether Wick', lon: 0, lat: 0 };
      if (/[{}]|undefined/.test(q.title + q.text)) ok(false, q.text);
      say(r, 'sv:take');
      return q;
    }
    (s.service as unknown as { spoken: Map<string, unknown> }).spoken.clear();
  }
  return null;
};

console.log('taken on');
{
  const m = s.menaces.begin([0, 90], 'c1')!, ewan = [...s.people.everyone()].find((r) => r.p.given === 'Ewan')!;
  ok(!s.service.options(ewan).length, 'before the notice is read there is nobody to ask after');
  s.menaces.board({ id: 'c1', name: 'Onson', lon: m.town.lon, lat: m.town.lat } as never);
  const o = s.service.options(ewan)[0];
  ok(!!o && !o.why, o?.label ?? 'nothing to ask');
  ok(/Ask for/.test(say(ewan, o.id)) && s.menaces.destinations().length === 1, `told where: ${s.menaces.destinations()[0]?.name}`);
  ok(!s.service.options(ewan).length && s.menaces.known()[0].lines.length > 1, s.menaces.known()[0].lines[0]);
}
{
  const { m, r } = await foe(1);
  s.game.px = r.x - 3;
  s.game.py = r.y;
  s.game.refresh();
  s.advance(5);
  ok(!!r && s.service.lets(r) && ![...s.people.everyone()].some((x) => x.fight), 'one who has asked is let up to the fire');
  ok(!!has(r, 'sv:join') && !has(r, 'sv:work'), say(r, 'sv:join'));
  ok(!!s.service.serving() && s.service.rank(m) === 0 && s.service.road() === 0, s.menaces.known()[0].lines[0]);
  m.asked = undefined;
  s.advance(5);
  ok(![...s.people.everyone()].some((x) => x.fight), 'and his men let you by');
  const men = m.camps[1].c.folk!.map((p) => res(p.id)).find((x) => x && x !== r)!;
  ok(!!has(men, 'sv:like') && !has(men, 'sv:food'), say(men, 'sv:like'));
  ok(!has(r, 'sv:share') && !has(r, 'sv:men') && !has(r, 'sv:turn'), 'a hired sword has pay and nothing else');
}

console.log('his work');
{
  const seen = new Set<string>();
  for (const [id, x] of Object.entries(WORK)) {
    const { m, r } = await foe(x.steps[0] || 1);
    say(r, 'sv:join');
    m.serve!.trust = m.serve!.top = 0;
    m.serve!.trust = RANKS[x.rank].at;
    const q = given(m, r, id);
    if (!q) {
      ok(false, `${id} is never given`);
      continue;
    }
    seen.add(id);
    const was = m.strength, t = m.serve!.trust, money = inv().money(), done = through(m, ['take', 'frighten', 'mislead', 'all']);
    ok(done.state === 'done' && m.strength > was && m.serve!.trust > t && inv().money() > money, `${q.title}: done, trust ${t} to ${m.serve!.trust}, he is ${m.strength - was} the stronger, ${inv().money() - money} paid`);
    if (id === 'sv_gate') ok(m.gate === true && m.next <= s.game.time + DAY, 'and he marches in the morning');
    if (id === 'sv_hunter') ok(m.tryAt >= s.game.time + 14 * DAY, 'and nobody comes after him for a while');
  }
  ok(seen.size === 7, `all seven kinds of it: ${[...seen].join(', ')}`);
}
{
  const { m, r } = await foe(2);
  say(r, 'sv:join');
  given(m, r, 'sv_tithe');
  const str = m.strength;
  const where = through(m, ['warn', 'lie']).roles.village!.id;
  ok(m.strength === str && m.serve!.trust > 0 && s.law.standing(where, s.game.time) > 0, 'a village warned, and a lie told of it: he is none the stronger, and none the wiser');
  given(m, r, 'sv_tithe');
  const t = m.serve!.trust, money = inv().money();
  through(m, ['warn', 'lie:fail']);
  ok(m.serve?.over?.how === 'out' || (m.serve!.trust < t && inv().money() === money), 'found out in it: no pay, and it is held against you');
}
{
  const { m, r } = await foe(4);
  say(r, 'sv:join');
  m.serve!.trust = 40;
  given(m, r, 'sv_gate');
  through(m, ['warn', 'lie']);
  const str = m.strength;
  s.game.time = m.next + 60;
  fit();
  s.menaces.tick(s.game.time);
  ok(m.trap === undefined && m.strength < str && m.step === 3, 'the town told which night: he walks into every spear it has');
}
{
  const { m, r } = await foe(2);
  say(r, 'sv:join');
  for (let i = 0; i < 3; i++) if (given(m, r, 'sv_tithe')) through(m, ['take']);
  ok(m.serve!.named === true && s.law.charged('c1', 'outlawry'), logText(s).split('\n').reverse().find((l) => /whose man/.test(l)) ?? 'not known');
  ok(s.service.rank(m) === 1 && m.camps[0].known === true, 'three tithes brought in: sworn, and told where he sleeps');
  given(m, r, 'sv_toll');
  s.quests.giveUp(s.service.job(m)!);
  ok(!s.service.job(m) && m.serve!.trust < 30, 'work let go is held against you');
}

console.log('what it brings');
{
  const { m, r } = await foe(2);
  say(r, 'sv:join');
  m.serve!.trust = 70;
  ok(!!has(r, 'sv:share')?.why, 'nothing in the box yet');
  s.game.time += 14 * DAY;
  fit();
  const n = s.service.share(m), money = inv().money();
  say(r, 'sv:share');
  ok(n > 0 && inv().money() === money + n && !s.service.share(m), `two weeks of a captain's share: ${n} copper`);
  ok(!!has(r, 'sv:men')?.why, 'no men without work to take them to');
  given(m, r, 'sv_store');
  const said = say(r, 'sv:men'), mine = s.company.list.length;
  ok(mine >= 4 && mine <= 8 && !!has(r, 'sv:men')?.why, `${said} (${mine})`);
}
{
  const { m, r } = await foe(3, 'seat');
  ok(!!r && !!has(r, 'sv:join'), 'he takes men on himself, too');
  say(r, 'sv:join');
  m.serve!.trust = 95;
  m.raidAt = s.game.time + DAY;
  const next = m.next;
  ok(!!has(r, 'sv:next:v2'), say(r, 'sv:next:v2'));
  ok(m.want === 'v2' && !!has(r, 'sv:wait')?.why, 'and that is enough advice for now');
  s.game.time = m.raidAt + 60;
  fit();
  s.menaces.tick(s.game.time);
  ok(m.burnt[0]?.id === 'v2', `${m.burnt[0]?.name} it is`);
  s.game.time += 3 * DAY;
  if (has(r, 'sv:wait') && !has(r, 'sv:wait')!.why) say(r, 'sv:wait');
  ok(m.next >= next + 7 * DAY, 'told to wait, he waits');
}

console.log('behind his back');
{
  const { m, r } = await foe(2);
  say(r, 'sv:join');
  m.serve!.trust = 35;
  const oda = [...s.people.everyone()].find((x) => x.p.given === 'Oda')!, str = m.strength, money = inv().money();
  s.law.crime({ id: 'c1', name: 'Onson' }, 'outlawry', 'the town', 3, s.game.time, 100);
  ok(!!has(oda, 'sv:sell'), say(oda, 'sv:sell'));
  ok(m.strength < str && inv().money() > money && !!has(oda, 'sv:sell')?.why && !s.law.charged('c1', 'outlawry'), 'paid for it, let off, and he is the weaker');
  m.strength = 5;
  say(oda, 'sv:open');
  for (let i = 0; i < 4 && !m.over && !m.serve!.over; i++) {
    s.game.time += DAY;
    fit();
    s.menaces.tick(s.game.time);
  }
  ok(!!m.over || m.serve!.over?.how === 'betrayed', m.over ? `the hold opened: ${s.menaces.known()[0].word}` : 'found out');
}
{
  const { m, r } = await foe(2);
  say(r, 'sv:join');
  const man = m.camps[1].c.folk!.map((p) => res(p.id)).find((x) => x && x !== r)!;
  s.advance(900);
  ok(man.where !== 'asleep', 'and by day they are up');
  s.justice.struckPerson(man);
  ok(m.serve!.over?.how === 'betrayed' && !s.service.lets(r) && s.service.road() === 2 && !has(r, 'sv:join'), s.menaces.known()[0].lines[0]);
}
{
  const { m, r } = await foe(2);
  say(r, 'sv:join');
  say(r, 'sv:leave');
  ok(m.serve!.over?.how === 'left' && !!has(r, 'sv:join') && !has(r, 'sv:join')!.why, 'a hired sword may go, and come back');
  say(r, 'sv:join');
  m.serve!.trust = 70;
  skill('persuasion', 100);
  skill('sleight', 100);
  let turned = false;
  const said = say(r, 'sv:turn');
  turned = m.camps[1].broken !== undefined;
  ok(turned || m.serve!.over?.how === 'betrayed', `${turned ? 'a captain talked round' : 'a captain not talked round'}: ${said}`);
}
{
  const { m, r } = await foe(2, 'seat');
  say(r, 'sv:join');
  m.serve!.trust = 95;
  skill('sleight', 100);
  say(r, 'sv:table');
  s.advance(1);
  s.advance(1);
  ok(m.over?.how === 'you' || m.serve!.over?.how === 'betrayed', m.over ? s.menaces.known()[0].word : 'he catches your wrist');
}

console.log('as it is said and done');
{
  const { m, r } = await foe(2);
  say(r, 'sv:join');
  given(m, r, 'sv_letter');
  const q = s.service.job(m)!, to = q.roles.to!;
  ok(inv().d.items.some((i) => i.quest === q.id && i.contraband), 'a letter the watch should not see');
  const o = s.quests.optionsFor({ personId: 'anyone', siteId: to.id, handover: true });
  s.quests.choose(o[0].id);
  const back = s.quests.optionsFor({ personId: r.p.id });
  ok(q.beat === 'tell' && back.length === 1, back[0]?.label ?? 'nothing to tell');
  s.quests.choose(back[0].id);
  ok(q.state === 'done' && m.serve!.trust === 7, 'and told of at the fire it was given at');
  // One told of with a choice of what to say.
  given(m, r, 'sv_store');
  s.quests.resolve(s.service.job(m)!, '');
  const ways = s.quests.optionsFor({ personId: r.p.id });
  ok(ways.length === 2, ways.map((x) => x.label).join(' / '));
}
{
  const { m, r } = await foe(1);
  m.asked = undefined;
  s.game.px = r.x - 3;
  s.game.py = r.y;
  s.game.refresh();
  s.advance(1);
  ok([...s.people.everyone()].some((x) => x.fight?.foe === 'player'), 'a stranger is robbed');
  s.fights.yieldUp();
  ok(m.asked !== undefined && s.service.lets(r), logText(s).split(/(?<=\.)\s/).find((l) => /sense to stop/.test(l)) ?? 'and nothing said');
}

console.log('saved');
{
  const { m, r } = await foe(2);
  say(r, 'sv:join');
  m.serve!.trust = 44;
  given(m, r, 'sv_tithe');
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  s = await start(save);
  const m2 = s.menaces.by(m.id)!;
  ok(m2.serve?.trust === 44 && s.service.job(m2)?.template === 'sv_tithe' && s.service.serving() === m2, 'the service, and the work in hand, as they were');
}
finish('Serving a great foe');
