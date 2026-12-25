/**
 * The rarer sort (docs/design/party.md, P5): the wanderer fallen, and what the company makes of it (rules/fate.ts,
 * game/party/party-fate.ts); healers, scouts and hedge mages; those with a debt or a cause; and what a companion would ask.
 */
import { Skills } from '../src/actors/components/index';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { exportParts, importParts } from '../src/game/session-parts';
import { checkSave } from '../src/game/migrate';
import type { PlaySession } from '../src/game/session';
import type { PlacedPerson, SiteInfo, SitePlace } from '../src/worker/protocol';
import { callsBack, carryDays, playOut, type Mate } from '../src/rules/fate';
import { hiresAt, seeksAt, SORTS, type HireSort } from '../src/rules/party';
import { checkTemplates } from '../src/game/quests/templates';
import { COMPANY_JOBS } from '../src/game/quests/tpl-company';
import { finish, flatSession, FX as CX, FY, logText, ok, person, townAt } from './harness';

const FX = CX + 40, DAY = 86400, inv = (s: PlaySession) => s.player!.get(Inventory)!;
const site = (id: string, lon: number, lat: number, temple = true): SiteInfo => ({ id, name: id === 'c2' ? 'Weir' : id, tier: 'town', lon, lat, population: 3000, cultureIndex: 0, places: [...(temple ? [{ id: `${id}:t`, name: 'the House of Dawn', kind: 'temple', lon, lat }] : []), { id: `${id}:g`, name: 'the Free Blades', kind: 'guild', role: 'guild:adventurers', lon, lat }] } as unknown as SiteInfo);
const base = async (trades: [string, Partial<PlacedPerson>?][], o: { town?: boolean; temple?: number | null; ask?: boolean } = {}) => {
  let raised: string[] | null = null, died = 0;
  const ref: { s?: PlaySession } = {}, km = o.temple === undefined ? 20 : o.temple;
  const near = () => {
    const [lon, lat] = ref.s!.travel.party();
    return site('c2', lon, lat + (km ?? 0) / 111.2);
  };
  let far: SiteInfo | null = null;
  const s = await flatSession({
    at: [FX, FY], ...(o.town ? { sites: [townAt(FX, FY)] } : {}), people: trades.map(([t, p], i) => person(`p${i}`, t, [FX + 1 + (i % 2), FY + 1 + Math.floor(i / 2)], { traits: ['Brave'], skill: 60, ...p })),
    host: { openCity: async () => {}, toTitle() {}, mercy() {}, onDeath: () => void died++, raised: (t) => void (raised = t) },
    world: { site: async (id: string) => ({ site: id === 'c2' ? far : null, gates: [] }), sitesNear: async (x: number, y: number, half: number) => {
      if (km === null || half < 50000) return [];
      far = near();
      return [{ id: 'c2', name: 'Weir', tier: 'town', x, y: y + km * 1000, radiusM: 400 }];
    } } as never,
  });
  ref.s = s;
  const sk = s.player!.get(Skills)!, was = sk.effective.bind(sk);
  sk.effective = (id: string) => (id === 'leadership' ? 60 : was(id));
  if (o.ask !== false) trades.forEach((_, i) => s.company.choose(s.people.person(`p${i}`)!, 'party:ask', 90));
  s.advance(1);
  return { s, co: s.company, raised: () => raised, died: () => died };
};
const kill = (s: PlaySession, cause = 'a robber\'s sword') => {
  s.health()!.d.dead = { cause, at: s.game.time } as never;
  s.body.die();
};
const dice = (s: PlaySession, v: number) => (s.game.dice.random = () => v);

// The rules.
{
  const mate = (id: string, might: number, regard = 50): Mate => ({ id, might, whole: 1, regard }), run = (foes: number[], mates: Mate[], n = 300) => {
    let k = 1;
    const rnd = () => ((k = (k * 48271) % 2147483647) / 2147483647), out = { held: 0, fled: 0, lost: 0 };
    for (let i = 0; i < n; i++) out[playOut(foes, mates, rnd).end]++;
    return out;
  };
  const strong = run([1], [mate('a', 1.6), mate('b', 1.6), mate('c', 1.6)]), weak = run([1.6, 1.6, 1.6, 1.6, 1.6], [mate('a', 0.7)]), cold = run([1.6, 1.6, 1.6, 1.6], [mate('a', 0.8, -30)]);
  ok(strong.held > 280, `three good swords against one hold the field (${JSON.stringify(strong)})`);
  ok(weak.lost > 60 && weak.fled > 60 && weak.held < 30, `one against five: away with the body, or not (${JSON.stringify(weak)})`);
  ok(cold.lost > weak.lost, `one who cares nothing for the wanderer runs the sooner (${JSON.stringify(cold)})`);
  ok(playOut([], [mate('a', 1)], () => 0.5).end === 'held', 'nobody to fight: they have the body');
  ok(callsBack(0) === 1 && callsBack(2) < callsBack(1) && callsBack(9) > 0 && carryDays(20) === 2, 'each time the thread is thinner');
}

// Fallen in the wild with a friend by: carried to a temple.
{
  const { s, co, raised, died } = await base([['hunter'], ['smith']]), i = inv(s), t0 = s.game.time;
  i.earn(3500);
  const coin = i.money();
  dice(s, 0.5);
  kill(s);
  ok(!!s.state.dead?.carried && !died(), 'fallen: not told dead while they have the body');
  await co.fate.carrying;
  s.advance(1);
  const h = s.health()!;
  ok(!s.state.dead && !h.dead && !h.senseless() && died() === 0, `they carry you to the temple, and you wake (${h.summary().word})`);
  ok(s.game.time - t0 > DAY && s.game.time - t0 < 4 * DAY && s.state.mode === 'local', 'some days later, there');
  ok(coin - i.money() === 3000, 'the poorer by the fee');
  ok(/carried you 2 days to the House of Dawn in Weir/.test((raised() ?? []).join(' ')), `and told of it: "${(raised() ?? []).join(' ')}"`);
  ok(co.following().length === 2 && co.fate.raised === 1 && h.capacities().consciousness > 0.6, 'the company with you still');
  for (let n = 0; n < 24; n++) s.advance(3600);
  ok(!s.state.dead && !h.dead, 'and a day later you live yet');
  const save = JSON.parse(JSON.stringify(s.snapshot())), parts = JSON.parse(JSON.stringify(exportParts(s)));
  checkSave(save);
  importParts(s, parts);
  ok(co.fate.raised === 1, 'how often is kept in the save');
  s.dispose();
}
// Robbers about: played through.
{
  const { s, co } = await base([['sellsword'], ['sellsword'], ['bandit', { template: 'bandit', skill: 20 } as Partial<PlacedPerson>]], { ask: false });
  s.company.choose(s.people.person('p0')!, 'party:ask', 90);
  s.company.choose(s.people.person('p1')!, 'party:ask', 90);
  const b = s.people.person('p2')!;
  b.fight = { foe: 'player', intent: 'kill', since: s.game.time, press: true } as never;
  dice(s, 0.5);
  kill(s);
  await co.fate.carrying;
  ok(!s.state.dead && s.people.dead.has('p2') && /held/.test(logText(s)), 'against one robber they hold, and the robber does not');
  s.dispose();
}
// No one by; no temple; the law; the thread worn.
{
  const alone = await base([['hunter']], { ask: false });
  kill(alone.s);
  ok(!!alone.s.state.dead && !alone.s.state.dead.carried && alone.died() === 1, 'alone, dead is dead');
  alone.s.dispose();
  const none = await base([['hunter']], { temple: null });
  kill(none.s);
  await none.co.fate.carrying;
  ok(!!none.s.state.dead && !none.s.state.dead.carried && none.died() === 1 && /no temple near enough/.test(none.co.fate.after.join(' ')), `no temple near: buried by the road ("${none.co.fate.after.join(' ')}")`);
  none.s.dispose();
  const rope = await base([['hunter']]);
  kill(rope.s, 'hanging');
  ok(rope.died() === 1, 'the hanged are not carried off');
  rope.s.dispose();
  const worn = await base([['hunter']]);
  worn.co.fate.raised = 6;
  dice(worn.s, 0.5);
  kill(worn.s);
  await worn.co.fate.carrying;
  ok(worn.died() === 1 && /did not hear/.test(worn.co.fate.after.join(' ')), 'called back too often, one day you do not hear');
  worn.s.dispose();
}

// The rarer sort at the halls.
{
  const { s, co } = await base([], { town: true });
  const hall = { id: 'g1', name: 'the hall', kind: 'guild', role: 'guild:adventurers', lon: 0, lat: 0 } as unknown as SitePlace, si = site('c1', 0, 0), seen = new Set<HireSort>();
  let weeks = 0, rare = 0;
  for (let w = 0; w < 60; w++) {
    s.game.time += 7 * DAY;
    const l = await co.recruits(si, hall), odd = l.filter((x) => ['healer', 'scout', 'mage'].includes(x.sort));
    weeks++;
    rare += odd.length ? 1 : 0;
    odd.forEach((x) => seen.add(x.sort));
  }
  ok(seen.size === 3 && rare > 15 && rare < 45, `healers, scouts and hedge mages, some weeks (${rare} of ${weeks})`);
  ok(seeksAt(hiresAt({ kind: 'temple' }), 'healer') && !seeksAt(hiresAt({ kind: 'market' }), 'mage') && SORTS.healer.wage >= 35, 'healers at temples too; none of them cheap');
  s.dispose();
}
/** One of a sort hired, standing by. */
const hired = async (sort: HireSort, foe?: Partial<PlacedPerson>) => {
  const b = await base(foe ? [['bandit', { template: 'bandit', ...foe } as Partial<PlacedPerson>]] : [], { ask: false }), { s, co } = b;
  inv(s).earn(3000);
  co.hire({ p: person(`h-${sort}`, SORTS[sort].trade, [FX + 1, FY], { skill: 60 }), sort, skill: 60, wage: 10 }, 'wage', 28);
  s.advance(1);
  s.advance(1);
  return { ...b, c: co.of(`h-${sort}`)!, r: s.people.person(`h-${sort}`)! };
};
{
  const { s, r, c, co } = await hired('mage', { skill: 5, at: { x: FX + 6, y: FY, z: null } } as never);
  ok(!!r?.present && !!r.actor.get(Inventory)!.held('right'), 'a hedge mage, staff in hand');
  const b = s.people.person('p0')!;
  let n = 0;
  dice(s, 0.3);
  for (let i = 0; i < 40 && !b.actor.get(Health)?.dead && !b.plight; i++) {
    b.fight = { foe: 'player', intent: 'kill', since: s.game.time, press: true } as never;
    b.x = FX + 5;
    s.advance(2);
    if (/dart of fire/.test(logText(s))) n++;
  }
  ok(n > 0 && b.actor.get(Health)!.d.wounds.some((w) => w.kind === 'burn'), 'casts fire at a robber');
  ok(!r.fight && c.mode === 'follow' && co.following().length === 1, 'and does not go to meet the blade');
  s.dispose();
}
{
  const { s, r } = await hired('healer', { skill: 5 });
  const b = s.people.person('p0')!;
  s.health()!.hurt({ kind: 'cut', sev: 6, region: 'arms', cause: 'a test', now: s.game.time });
  b.fight = { foe: 'player', intent: 'kill', since: s.game.time, press: true } as never;
  for (let i = 0; i < 6; i++) {
    s.health()!.d.wounds.forEach((w) => (w.sev = Math.max(w.sev, 1)));
    s.advance(2);
  }
  ok(s.health()!.d.wounds.some((w) => (w.bandaged ?? 0) > 0.8) && !!r, 'a healer binds you while the fight is on');
  s.dispose();
}
{
  const { s, co, c } = await hired('scout');
  ok(co.keep.help('lockpicking')!.value > 10 && co.keep.skill(c, 'trapping') > 35, 'a scout helps with a lock, and with traps');
  c.order = 'quiet';
  ok(co.keep.sneak(50)! > 45, `and goes softly (${co.keep.sneak(50)})`);
  s.dispose();
}

// A debt.
{
  const { s, co } = await base([['weaver']], { ask: false, town: true }), r = s.people.person('p0')!, now = s.game.time;
  ok(co.options(r, 5).length === 0, 'a stranger owes nothing');
  s.people.opinions.add('p0', 'P', 'tended my wounds', 20, now, 30);
  ok(co.options(r, 20)[0]?.id === 'party:debt', 'one whose wounds you bound does');
  const said = co.choose(r, 'party:debt', 20), c = co.of('p0')!;
  ok(c.sort === 'debt' && c.wage === 0 && c.until! > now, `and comes to pay it: "${said}"`);
  for (let i = 0; i < 15 * 4 && co.list.length; i++) {
    c.hunger = 0;
    s.advance(DAY / 4);
  }
  ok(!co.list.length && co.paidUp.has('p0') && !co.cause.owes(r), 'two weeks, and then they are even');
  s.dispose();
}
// A cause.
{
  const { s, co } = await base([['weaver', { traits: ['Just'] }]], { ask: false, town: true }), r = s.people.person('p0')!;
  s.quests.list.push({ id: 'q1', template: 'x', title: 'The wolves', state: 'active', giver: { kind: 'person', id: 'p0', name: 'weaver', given: 'p0' }, roles: {}, parts: [], beat: null, flags: [], words: {}, reward: { copper: 0, regard: 0 }, log: [] } as never);
  ok(co.options(r, 10)[0]?.id === 'party:cause', 'one whose quest you have in hand would see it done');
  co.choose(r, 'party:cause', 10);
  const q = s.quests.list.find((x) => x.id === 'q1')!, c = co.of('p0')!;
  ok(c.cause === 'q1' && co.list.length === 1, 'and comes along');
  q.state = 'done';
  s.advance(3700);
  s.advance(3700);
  ok(!co.list.length && /seen it done/.test(logText(s)), 'until it is');
  s.dispose();
}
// What they would ask.
{
  ok(checkTemplates().length === 0 && COMPANY_JOBS.length >= 5, 'their quests are sound');
  const { s, co } = await base([['hunter']]), c = co.of('p0')!, r = s.people.person('p0')!;
  s.people.opinions.add('p0', 'P', 'a test', 60, s.game.time, 900);
  ok(!co.cause.trusts(c), 'nothing is asked at first');
  c.since -= 6 * DAY;
  s.advance(3600);
  ok(co.cause.trusts(c) && /something .* would ask/.test(logText(s)), 'after some days together they let it show');
  const h = s.quests.hereKey();
  await s.quests.prepareHere();
  (s.quests as unknown as { country: Map<string, unknown> }).country.set(h.key, { beasts: [{ id: 'wolf', density: 1 }], lairs: [], towns: [{ id: 'c2', name: 'Weir', tier: 'town', lon: h.lon, lat: h.lat + 0.1, km: 11 }] });
  const opt = co.options(r, 60).find((x) => x.id === 'party:wish');
  const said = co.choose(r, 'party:wish', 60);
  ok(!!opt && said.length > 60 && !/\{/.test(said), `asked, they tell it: "${said}"`);
  co.choose(r, 'party:vow', 60);
  const q = s.quests.active().find((x) => x.id === c.wish!.id)!;
  ok(!!q && c.wish?.state === 'asked' && q.parts.length > 0, `and it is a quest in the journal: ${q?.title}`);
  c.wage = 20;
  q.state = 'done';
  s.advance(3700);
  ok(c.sworn === true && /takes your hand/.test(logText(s)) && co.mind.reasons(c).some((x) => x.why === 'sworn to you'), 'done, they are sworn to you');
  const parts = JSON.parse(JSON.stringify(exportParts(s)));
  importParts(s, parts);
  ok(co.of('p0')?.sworn === true && co.of('p0')?.wish?.state === 'done', 'and it is kept');
  s.dispose();
}
// Every one of their quests can be made and carried through to its end by its own steps.
for (const t of COMPANY_JOBS) {
  const { s, co } = await base([['hunter']]), h = s.quests.hereKey();
  await s.quests.prepareHere();
  const country = { beasts: [{ id: 'wolf', density: 1 }, { id: 'ghoul', density: 1 }, { id: 'troll', density: 1 }], lairs: [{ id: 'l1', name: 'Hob Cave', kind: 'cave', lon: h.lon, lat: h.lat + 0.02 }], towns: [{ id: 'c2', name: 'Weir', tier: 'town', lon: h.lon, lat: h.lat + 0.1, km: 11 }] };
  const q = s.quests.make(t, { kind: 'person', id: 'p0', name: 'hunter', given: 'p0', siteId: null, siteName: 'your company', lon: h.lon, lat: h.lat }, country as never, 7, h);
  if (!q) {
    ok(false, `${t.id} can be made`);
    continue;
  }
  s.quests.take(q);
  const first = s.quests.current(q)!.tasks.map((k) => k.label).join('; ');
  for (let i = 0; i < 6 && q.state === 'active'; i++) {
    const talk = s.quests.optionsFor({ id: 'p0', siteId: null } as never)[0];
    if (talk && !talk.why) s.quests.choose(talk.id);
    else s.quests.current(q)!.tasks.forEach((k) => (k.done = true));
    s.quests.run();
    s.advance(60);
  }
  ok(q.state === 'done' && !/\{/.test(q.text + q.title + first), `${q.title}: "${first}" (${q.state})`);
  void co;
  void makeItem;
  s.dispose();
}
finish('company fate');
