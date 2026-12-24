/**
 * Holding, freeing, spoiling, performing and labouring (docs/design/quests.md, the task types; game/quests/deeds.ts, labour.ts): a wagon
 * held through a night against those who come for it, lost when nobody is there; a captive cut loose and brought home; one hurt in a ruin
 * patched up; stores spoilt unseen, or burnt; a ring left at a house; an evening's music and days of work, paid by how they went; and saving.
 */
import { OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Inventory } from '../src/actors/items/inventory';
import { Skills } from '../src/actors/components/index';
import { Needs } from '../src/actors/needs';
import { checkSave } from '../src/game/migrate';
import type { Quest, RoleRef } from '../src/game/quests';
import { TEMPLATE_BY_ID, TEMPLATES } from '../src/game/quests/templates';
import type { PlaySession } from '../src/game/session';
import { noticeAt } from '../src/game/quests/deeds';
import { finish, flatSession, FX, FY, logText, ok, person, townAt } from './harness';

const DAY = 86400, inv = (s: PlaySession) => s.player!.get(Inventory)!;
const start = async (save?: unknown) => {
  const s = await flatSession({ at: [FX, FY], around: 4, sites: [townAt(FX + 900, FY)], people: [person('Ewan', 'merchant', [FX + 2, FY])], ...(save ? { save: save as never, settle: null } : {}), world: {
    game: async () => [{ id: 'wolf', density: 1 }],
    requestArea: async (box: { west: number; east: number; south: number; north: number }) => {
      const lon = (box.west + box.east) / 2, lat = (box.south + box.north) / 2;
      return { roads: [], places: [{ id: 'l1', name: 'the Old Barrow', kind: 'ruin', tier: 'lair', lon, lat: lat + 0.027 }, { id: 'c2', name: 'Ashby', tier: 'town', lon: lon + 0.14, lat }] };
    },
  } as never });
  s.events.nextAt = 1e15;
  await s.quests.prepareHere();
  return s;
};
const s = await start(), g = s.game, Q = s.quests, [lon, lat] = s.travel.party();
const fit = (x = s) => {
  Object.assign(x.player!.need(Needs).d, { hydrated: 100, hydrationL: 2, stomachL: 0.5, nourish: 100, stomachKcal: 800, reserveKcal: 2000, fatigue: 0, debt: 0 });
  x.health()?.setNow(x.game.time);
};
const inn: RoleRef = { kind: 'place', id: 'p0', placeId: 'p0', name: 'the inn', siteId: 'c1', siteName: 'Onson', lon, lat };
let seed = 1;
const country = Q.countryOf(Q.hereKey().key);
/** A quest of a template, taken, its spot moved to so many tiles east of the wanderer. */
const take = (id: string, east = 40, want: (q: Quest) => boolean = () => true): Quest => {
  for (let i = 0; i < 200; i++) {
    const q = Q.make(TEMPLATE_BY_ID.get(id)!, inn, country, seed++, { lon, lat });
    if (!q || q.deep || !want(q)) continue;
    const [x, y] = [g.px + east, g.py], ll = s.travel.frame.toLL([(x + 0.5) * 1.5, -(y + 0.5) * 1.5]);
    for (const r of Object.values(q.roles)) if (r?.id.startsWith('struck:')) Object.assign(r, { lon: ll[0], lat: ll[1] });
    // (Home is some way off, to be walked to.)
    if (q.roles.home) Object.assign(q.roles.home, { lon: lon + 0.1 });
    Q.list.length = 0;
    Q.take(q);
    return q;
  }
  throw new Error(`no ${id}`);
};
const task = (q: Quest) => Q.current(q)!.tasks[0];
const go = (x: number, y: number) => {
  g.px = x;
  g.py = y;
  g.refresh();
};
const hour = (h: number) => {
  g.time = (Math.floor(g.time / DAY) + (g.time % DAY > h * 3600 ? 1 : 0)) * DAY + h * 3600;
  fit();
};
const tick = (secs: number, step = 60) => {
  for (let t = 0; t < secs; t += step) {
    s.advance(step);
    fit();
  }
};
const res = (id: string) => [...s.people.everyone()].find((r) => r.p.id === id);
const home = [FX, FY] as const;

console.log('the templates');
{
  const ids = ['hold_wagon', 'hold_fold', 'hold_tithe', 'free_taken', 'free_hurt', 'spoil_stores', 'perform_evening', 'perform_burial', 'perform_wedding', 'work_shop', 'work_wall'];
  for (const id of ids) {
    const q = take(id);
    const all = [q.title, q.text, ...Q.todo(q)].join(' ');
    ok(q.state === 'active' && !/[{}]|undefined|NaN/.test(all), `${q.title}: ${q.text} [${Q.todo(q).join(' ')}]`);
    ok(!/[{}]/.test(Q.tell(q).join(' ')), 'told');
  }
  ok(['perform', 'work', 'protect', 'sabotage', 'rescue'].every((k) => TEMPLATES.some((t) => t.beats.some((b) => b.tasks.some((x) => x.type === k)))), 'every type has work of it');
}

console.log('a ring left');
{
  go(...home);
  const q = take('plant_blame'), k = task(q), ring = inv(s).d.items.find((i) => i.uid === k.item);
  ok(ring?.name === 'stolen ring' && !!s.whereabouts.of(q.roles.mark!.id), `a stolen ring in hand, and ${q.roles.mark!.given}'s house known`);
  const mark = q.roles.mark!, [mx, my] = s.travel.frame.fromLL(mark.lon!, mark.lat!);
  go(Math.floor(mx / 1.5) + 3, Math.floor(-my / 1.5));
  const a = Q.fieldActions().find((x) => /Leave the stolen ring/.test(x.label));
  ok(!!a, a?.label ?? 'nowhere to leave it');
  const seers = s.justice.seers.bind(s.justice);
  s.justice.seers = () => [];
  await Q.fieldAct(a!.id);
  s.justice.seers = seers;
  s.advance(1);
  ok(k.done === true && !inv(s).d.items.includes(ring!) && !q.spoilt.includes('secret'), 'left, and nobody saw');
}

console.log('a wagon held');
{
  hour(12);
  const q = take('hold_wagon', 12), k = task(q);
  s.advance(1);
  ok(!!k.spot!.laid && k.since === undefined && /be here after dark/.test(logText(s)), 'come to by day: nothing yet');
  const at = k.spot!.laid!;
  ok(OBJECT_TILES[g.map.objectAt(at.x, at.y, null)].name === 'wagon' && !!k.keeper && !!res(k.keeper.id), `the wagon is there, and ${k.keeper?.given}, its carter`);
  hour(20);
  go(at.x + 1, at.y + 3);
  s.advance(1);
  ok(k.since !== undefined && k.waves!.length === 2, 'after dark, the watch begins');
  s.body.alarm = false;
  while (!k.waves![0].came && g.time < k.since! + 7 * 3600) tick(60);
  ok(!!k.waves![0].came && s.body.alarm && k.folk!.length >= 2, `they come: ${k.folk!.length} of them, and it wakes one asleep`);
  tick(20, 1);
  const near = k.folk!.map((p) => res(p.id)!).filter((r) => r.present);
  ok(near.length > 0, 'they are on the map');
  let fought = false;
  for (let i = 0; i < 90 && !fought; i++) {
    tick(1, 1);
    fought = near.some((r) => !!r.fight);
  }
  ok(fought, 'and set on the wanderer who stands in their way');
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  ok(true, 'a save made in the midst of it is sound');
  const s2 = await start(save), k2 = s2.quests.active()[0].parts[0].tasks[0];
  ok(k2.folk!.length === k.folk!.length && k2.waves![0].came === true && k2.spot!.laid!.x === at.x, 'and as it was, loaded');
  for (const p of [...k.folk!]) s.people.kill(res(p.id)!);
  tick(1, 1);
  ok(k.waves![0].end === 'held', 'beaten, they are gone');
  // The second time nobody stops them.
  while (!k.waves![1].came) tick(60);
  for (const p of k.folk!) {
    const r = res(p.id)!;
    s.people.bring(p, g, { ...at, z: null }, 1, 3, () => g.dice.random());
    r.fight = null;
  }
  const hold = k.folk!.map((p) => res(p.id)!);
  // (They have had the wanderer's purse, and let them be.)
  s.strife.robberies([[hold[0].p.homeId, g.time]]);
  for (const r of hold) s.people.release(r);
  for (let i = 0; i < 400 && !k.waves![1].end; i++) {
    s.advance(2);
    fit();
  }
  ok(k.waves![1].end === 'lost' && q.payFactor === 0.5 && q.state === 'active', 'left at it, they take what they want: half the pay');
  while (q.state === 'active' && !k.done) tick(300, 300);
  ok(k.done === true && /it stands/.test(logText(s)), 'the night over, the watch is kept');
}
{
  go(...home);
  hour(12);
  const q = take('hold_tithe', 10), k = task(q);
  s.advance(1);
  ok(k.since !== undefined, 'the tithe is stood by from when one comes, by day');
  go(home[0] - 90, home[1]);
  while (q.state === 'active' && g.time < k.since! + 6 * 3600) tick(60);
  ok(q.state === 'failed', 'gone when they come, it is lost');
}
{
  go(...home);
  hour(20);
  const q = take('hold_fold', 10), k = task(q);
  s.advance(1);
  ok(k.foes!.species === 'wolf' && k.since !== undefined, 'a fold against wolves');
  while (!k.waves![0].came && g.time < k.since! + 7 * 3600) tick(60);
  const w = [...s.fauna.all()].filter((a) => a.g.id.startsWith(`quest:${q.id}`));
  ok(w.length > 0 && w.every((a) => a.s.id === 'wolf'), `${w.length} of them in the dark`);
  for (let i = 0; i < 30 && !k.waves![0].warned && !w.some((a) => a.fight); i++) tick(60);
  ok(!!k.waves![0].warned || w.some((a) => !!a.fight), 'in among the sheep, or at the wanderer');
  for (const a of w) s.fauna.remove(a);
  tick(2, 1);
  ok(k.waves![0].end === 'held', 'killed, that is the end of it');
}

console.log('one taken by outlaws');
{
  go(...home);
  hour(23.5);
  const q = take('free_taken', 25), k = task(q);
  s.advance(1);
  s.advance(1);
  const p = k.held!.p!, r = res(p.id)!;
  ok(!!r?.present && r.plight === 'bound' && k.folk!.length >= 2, `${p.given}, bound, and ${k.folk!.length} who hold them`);
  tick(300, 5);
  const by = k.folk!.map((x) => res(x.id)!);
  ok(by.filter((x) => x.where === 'asleep').length === k.folk!.length - 1, `by night all but one sleep (${by.map((x) => x.where).join(', ')})`);
  ok(s.justice.mercyOptions(r).length === 1, 'nothing to be done with a captive but to cut them loose');
  for (const x of by) s.people.kill(x);
  go(r.x + 1, r.y);
  s.advance(1);
  const a = Q.fieldActions().find((x) => /Cut .* loose/.test(x.label));
  ok(!!a, a?.label ?? 'no way to free them');
  await Q.fieldAct(a!.id);
  s.advance(1);
  ok(k.done === true && q.escort?.mode === 'follow' && Q.current(q)?.tasks[0].type === 'escort' && !r.plight, 'cut loose, they come along');
  go(g.px + 6, g.py);
  tick(10, 1);
  ok(Math.max(Math.abs(r.x - g.px), Math.abs(r.y - g.py)) <= 3, 'at the wanderer\'s heels');
  ok(!/ransom/.test(logText(s)), 'with no talk of a ransom');
  s.people.kill(r);
  s.advance(1);
  ok(q.state === 'failed', 'dead on the way, it has failed');
}
{
  go(...home);
  const q = take('free_hurt'), k = task(q);
  ok(k.place === 'l1' && Q.destinations().some((d) => /Old Barrow/.test(d.name)), 'one lying hurt in the Old Barrow');
  const rooms = s.below.roomsAbout;
  s.below.roomsAbout = () => [{ place: 'l1', title: 'the Old Barrow', kind: 'ruin', n: 2, x: g.px + 3, y: g.py + 3, w: 4, h: 4, z: null, notes: [] }] as never;
  s.advance(1);
  s.advance(1);
  const r = res(k.held!.p!.id)!;
  ok(!!r?.present && r.kept === 'wait' && !r.plight, 'there, and going nowhere');
  go(r.x + 1, r.y);
  s.player!.get(Skills)!.d.levels.medicine = 90 as never;
  for (let i = 0; i < 8 && !k.done; i++) {
    const a = Q.fieldActions().find((x) => /wounds/.test(x.label));
    if (a) await Q.fieldAct(a.id);
    fit();
  }
  s.advance(1);
  s.below.roomsAbout = rooms;
  ok(k.done === true && r.kept === 'follow', 'patched up and on their feet');
}

console.log('an evening, and days of work');
{
  hour(10);
  const q = take('perform_evening'), k = task(q);
  const os = Q.optionsFor({ placeId: 'p0' });
  ok(os.length === 3 && os.every((o) => /between|Come/.test(o.why ?? '')), `${os.map((o) => o.label).join('; ')} (${os[0].why})`);
  hour(19);
  const t = g.time, m = inv(s).money(), said = Q.choose(os[0].id);
  ok(k.done === true && q.state === 'done' && g.time >= t + 7200 && inv(s).money() > m, said);
}
{
  hour(7);
  const q = take('work_shop'), k = task(q), id = () => Q.optionsFor({ placeId: 'p0' })[0];
  const m = inv(s).money();
  ok(k.count! >= 2 && /day 1 of/.test(id().label), id().label);
  const said = Q.choose(id().id);
  ok(k.got === 1 && /come back tomorrow/.test(said) && /tomorrow/.test(id().why ?? ''), said);
  while (q.state === 'active') {
    hour(7);
    Q.choose(id().id);
  }
  ok(q.state === 'done' && inv(s).money() > m && Q.tell(q).some((x) => /days of it/.test(x)), `${Q.tell(q).slice(-2).join(' ')} (${inv(s).money() - m} copper)`);
}
console.log('stores');
{
  go(...home);
  hour(1);
  const q = take('spoil_stores', 20), k = task(q);
  s.advance(1);
  s.advance(1);
  ok(k.spot!.stores!.length >= 3 && k.folk!.length >= 3, `${k.spot!.stores!.length} stores, ${k.folk!.length} outlaws`);
  tick(20, 1);
  // The one awake by the fire: walked up to, they see; crept up to, by night, they do not.
  ok(noticeAt({ sneaking: false, sneak: 0, light: 0 }, true) === 9 && noticeAt({ sneaking: true, sneak: 0, light: 0 }, true) === 5 && noticeAt({ sneaking: true, sneak: 60, light: 1 }, false) === 4, 'noticed less by night, and creeping');
  const act = async (re: RegExp) => {
    // (From outside the camp.)
    const [x, y] = k.spot!.stores![0], c = k.spot!.laid!;
    go(x + Math.sign(x - c.x), y + Math.sign(y - c.y));
    await Q.fieldAct(Q.fieldActions().find((a) => re.test(a.label))!.id);
    fit();
  };
  g.sneaking = true;
  await act(/quietly/);
  ok(k.got === 1 && !q.spoilt.includes('secret') && k.spot!.stores!.length === k.count! - 1, 'one spoilt, and nobody the wiser');
  while (!k.done) await act(/quietly/);
  g.sneaking = false;
  s.advance(1);
  ok(Q.current(q)!.beat === 'claim', 'all of them, and it is done');
  Q.choose(Q.optionsFor({ placeId: 'p0' })[0].id);
  ok(q.state === 'done' && q.marks!.includes('secret'), `paid the better for it (${q.marks!.join(', ')})`);
}
{
  go(...home);
  hour(12);
  const q = take('spoil_stores', -25), k = task(q);
  s.advance(1);
  s.advance(1);
  const [x, y] = k.spot!.stores![0];
  go(x - 1, y);
  await Q.fieldAct(Q.fieldActions().find((a) => /alight/.test(a.label))!.id);
  if (!k.got) {
    // Set on before the brand was lit: tried again, their blows held off.
    for (const p of k.folk!) if (res(p.id)) res(p.id)!.fight = null;
    ok(q.spoilt.includes('secret'), 'seen by day, before anything is lit');
  } else ok(k.folk!.some((p) => res(p.id)?.fight?.foe === 'player') && q.spoilt.includes('secret'), 'burnt, and the camp is roused');
  for (const p of [...k.folk!]) if (res(p.id)) s.people.kill(res(p.id)!);
}
finish('deeds');
