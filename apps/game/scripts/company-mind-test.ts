/**
 * Minds of their own (docs/design/party.md, P4; game/party/party-mind.ts): what each cares about, and is moved by; moods and their
 * reasons; likings, grudges and quarrels; the fire; souring, notice and being talked round; grief; and those who part, found again.
 */
import { Skills } from '../src/actors/components/index';
import { Inventory } from '../src/actors/items/inventory';
import { exportParts, importParts } from '../src/game/session-parts';
import { checkSave } from '../src/game/migrate';
import type { Companion } from '../src/game/party/party';
import type { PlaySession } from '../src/game/session';
import type { PlacedPerson } from '../src/worker/protocol';
import { homeDays, settlesChance } from '../src/rules/party';
import { caresBy, TASTES, alike, bondWords, CARES, clash, firstLiking, LEANS, moodOf, NATURES, SEEN_WORDS, TRADE_LEANS } from '../src/rules/party-mind';
import { BY_NATURE, DEEDS, valuesOf } from '../src/rules/values';
import { finish, flatSession, FX as CX, FY, logText, ok, person, townAt } from './harness';

const FX = CX + 40, DAY = 86400, inv = (s: PlaySession) => s.player!.get(Inventory)!;
const base = async (people: [string, string[]][], o: { town?: boolean; lead?: number } = {}) => {
  const s = await flatSession({ at: [FX, FY], ...(o.town ? { sites: [townAt(FX, FY)] } : {}), people: people.map(([t, traits], i) => person(`p${i}`, t, [FX + 1 + (i % 2), FY + 1 + Math.floor(i / 2)], { traits } as Partial<PlacedPerson>)) });
  const sk = s.player!.get(Skills)!, was = sk.effective.bind(sk);
  let lead = 60;
  sk.effective = (id: string) => (id === 'leadership' ? lead : was(id));
  people.forEach((_, i) => s.company.choose(s.people.person(`p${i}`)!, 'party:ask', 90));
  lead = o.lead ?? 60;
  s.advance(1);
  return { s, m: s.company.mind, cs: people.map((_, i) => s.company.of(`p${i}`)!) };
};
/** Days going by, all fed. */
const days = (s: PlaySession, n: number) => {
  for (let i = 0; i < n * 8; i++) {
    for (const c of s.company.list) c.hunger = 0;
    s.advance(DAY / 8);
  }
};
const like = (s: PlaySession, a: Companion, b: Companion, v: number) => s.company.mind.stir(a, b, v - s.company.mind.bond(a, b));

// The rules.
ok(moodOf(30) === 'content' && moodOf(10) === 'steady' && moodOf(-5) === 'uneasy' && moodOf(-20) === 'sour' && moodOf(-60) === 'leaving', 'five moods');
ok([...Object.values(LEANS), ...TRADE_LEANS.map(([, l]) => l)].flat().every((id) => id in CARES) && Object.values(CARES).every((c) => Object.keys(c.by).every((k) => k in SEEN_WORDS)) && NATURES.every((n) => n in LEANS || n in BY_NATURE) && TASTES.every((x) => x in CARES) && Object.keys(DEEDS).every((k) => k in SEEN_WORDS) && caresBy(valuesOf({ id: 'x', traits: ['Cunning'], trade: 'thief' })).includes('sharp'), 'every leaning is to something cared about, every care moved by something seen');
ok(clash(['Cruel'], ['Generous']) === 1 && alike(['Pious'], ['Pious']) === 1 && firstLiking({ traits: ['Cruel'], culture: 0 }, { traits: ['Generous'], culture: 0 }, 0.5) < firstLiking({ traits: ['Just'], culture: 0 }, { traits: ['Just'], culture: 0 }, 0.5), 'some natures sit ill together');
ok(bondWords(70, 'Ana') !== '' && bondWords(0, 'Ana') === '' && /abide/.test(bondWords(-30, 'Ana')), 'and it is told in words');

// What they care for.
{
  const { s, m, cs: [a, b] } = await base([['baker', ['Generous']], ['sellsword', ['Greedy']]]), ops = s.people.opinions, now = () => s.game.time;
  ok(m.cares(a).includes('mercy') && m.cares(b).includes('coin') && m.cares(a).length >= 2 && JSON.stringify(m.cares(a)) === JSON.stringify(m.cares(a)), `each cares for two or three things (${m.cares(a).join(', ')}; ${m.cares(b).join(', ')})`);
  const [ia, ib] = [ops.of('p0', now()), ops.of('p1', now())];
  m.saw('alms');
  ok(ops.of('p0', now()) > ia && ops.of('p1', now()) < ib, 'alms given: the generous are pleased, the greedy not');
  const once = ops.of('p0', now());
  m.saw('alms');
  ok(ops.of('p0', now()) === once, 'one deed is felt once');
  m.saw('cruelty');
  ok(ops.of('p0', now()) < once - 8 && m.known(a).includes('mercy') && /cares for mercy/i.test(logText(s)), 'cruelty is not forgiven, and shows what they care for');
  ok(m.reasons(a).some((x) => x.why === 'you were cruel to the helpless' && x.value < 0), `and their mood says why (${m.reasons(a).map((x) => x.why).join('; ')})`);
  ok(m.confides(b).length > 10 && m.known(b).length >= 1, `asked, they say what matters: "${m.confides(b)}"`);
  ok(/you were cruel|cruel to the helpless/i.test(m.tells(a)), `and how it is with them: "${m.tells(a)}"`);
  const talk = s.company.options(s.people.person('p0')!, 50).map((o) => o.id);
  ok(talk.includes('party:mind') && talk.includes('party:cares'), 'both can be asked in talk');
  s.dispose();
}

{
  // The game's own deeds and crimes reach them.
  const { s } = await base([['hunter', []], ['weaver', ['Pious']]]), why = (id: string) => s.people.opinions.causes(id, s.game.time).map((x) => x.why).join('; ');
  s.devotion.deed('fellTree');
  s.law.onCrime('heresy', 0);
  ok(/felled living trees/.test(why('p0')) && /spoke against the gods/.test(why('p1')), `a tree felled, a false faith preached: each minds their own (${why('p0')} | ${why('p1')})`);
  s.dispose();
}

// Among themselves; quarrels, settled.
{
  const { s, m, cs: [a, b, c] } = await base([['baker', []], ['smith', []], ['weaver', []]]);
  like(s, a, b, 40);
  like(s, a, c, -40);
  ok(m.bondsOf(a).join('; ') === 'close with p1; cannot abide p2' || m.bondsOf(a).length === 2, `likings and grudges (${m.bondsOf(a).join('; ')})`);
  ok(m.reasons(a).some((x) => /glad of p1/.test(x.why)) && m.reasons(a).some((x) => /cannot abide p2/.test(x.why)), 'which tell on their mood');
  s.game.dice.random = () => 0.01;
  days(s, 1.2);
  ok(!!a.quarrel && !!c.quarrel && /fall out over/.test(logText(s)), 'bad blood breaks out in a quarrel');
  ok(s.company.orders(a).some((o) => o.id === 'settle'), 'which the wanderer can settle');
  const sk = s.player!.get(Skills)!, d = sk.d100.bind(sk), was = m.bond(a, c);
  sk.d100 = () => 2;
  s.company.order(a, 'settle');
  ok(!a.quarrel && !c.quarrel && m.bond(a, c) > was + 10, 'and, settled, it is the better between them');
  sk.d100 = d;
  s.dispose();
}

// The fire.
{
  const { s, m, cs: [a, b] } = await base([['hunter', ['Gregarious']], ['sellsword', ['Content']]]);
  like(s, a, b, 40);
  const was = s.people.opinions.of('p0', s.game.time), l = m.bond(a, b), said = m.sit();
  ok(said.length >= 2 && said.length <= 3, `talk at the fire:\n       ${said.join('\n       ')}`);
  ok(s.people.opinions.of('p0', s.game.time) > was && m.bond(a, b) > l, 'and they are the better for it');
  const again = s.people.opinions.of('p0', s.game.time);
  m.sit();
  ok(s.people.opinions.of('p0', s.game.time) === again, 'once a day');
  s.dispose();
}

// Soured: they say so, give notice, and may be talked round; a crowd ill led.
{
  const { s, m, cs: [a] } = await base([['baker', []]]);
  s.people.opinions.add('p0', 'p0 Holt', 'left me waiting', -60, s.game.time, 60);
  ok(m.mood(a) === 'sour', `one ill used is sour (${Math.round(m.value(a))})`);
  days(s, 1.3);
  ok(!!a.sour?.told && /takes you aside/.test(logText(s)) && !a.notice, 'and says so first');
  days(s, 3.5);
  ok(a.notice === 'sour' && s.company.has('p0'), 'then gives notice, but stays while in the wild');
  const stay = s.company.orders(a).find((o) => o.id === 'stay'), sk = s.player!.get(Skills)!;
  sk.d100 = () => 1;
  s.company.order(a, 'stay');
  ok(!!stay && !a.notice, 'talked round, they stay a while');
  ok(s.company.orders(a).every((o) => o.id !== 'stay' || !!o.why), 'which will not do twice');
  s.dispose();
}
{
  const { s, m, cs: [a] } = await base([['baker', []], ['smith', []], ['weaver', []]], { lead: 15 });
  ok(m.reasons(a).some((x) => /more of us/.test(x.why)), 'more than the wanderer can lead sit ill with all of them');
  s.dispose();
}

// Grief.
{
  const { s, m, cs: [a, b, c] } = await base([['baker', []], ['smith', []], ['weaver', []]]);
  like(s, a, b, 50);
  like(s, c, b, -50);
  s.people.kill(s.people.person('p1')!);
  s.advance(1);
  ok(a.grief?.who === 'p1' && !c.grief && m.reasons(a)[0].why === 'grieving for p1', 'a friend dead is grieved for; not by one who could not abide them');
  ok(m.fallen[0]?.name === 'p1 Holt', 'and remembered');
  s.dispose();
}

// Parted, and found again.
{
  const s = await flatSession({ at: [FX, FY], sites: [townAt(FX, FY)] });
  s.player!.get(Skills)!.effective = () => 60;
  inv(s).earn(5000);
  const site = { id: 'c1', name: 'Onson', cultureIndex: 0 } as never, hall = { id: 'g', name: 'The Hall', kind: 'guild', role: 'guild:adventurers' } as never;
  const [x] = await s.company.recruits(site, hall);
  ok(x.p.traits.some((t) => NATURES.includes(t)), `those for hire have natures (${x.p.traits.join(', ')})`);
  s.company.hire(x, 'wage', 7, site);
  days(s, 2);
  const c = s.company.of(x.p.id)!, kit = s.company.actor(x.p.id)!.get(Inventory)!.d.items.length;
  s.company.mind.confides(c);
  s.people.opinions.add(x.p.id, x.p.name, 'stood me a meal', 40, s.game.time, 60);
  s.company.order(c, 'part');
  ok(!s.company.list.length && s.company.mind.former[0]?.site?.name === 'Onson', 'parted, they go back to where they were hired');
  const parts = JSON.parse(JSON.stringify(exportParts(s))), bad = checkSave(JSON.parse(JSON.stringify(s.snapshot())) as Record<string, unknown>);
  importParts(s, parts);
  ok(!bad.length && s.company.mind.former.length === 1, 'saved and loaded');
  days(s, 5);
  // (Away at other work some weeks: wait for one when they are not.)
  let away = 0;
  while (!s.company.mind.free(s.company.mind.former[0]) && away < 12) {
    ok(!(await s.company.recruits(site, hall)).some((y) => y.p.id === x.p.id), 'away at other work this week, and not to be found');
    days(s, 7);
    away++;
  }
  const back = (await s.company.recruits(site, hall)).find((y) => y.p.id === x.p.id);
  ok(!!back?.known && back.wage <= x.wage, `and can be found there again, for no more (${x.wage}, now ${back?.wage})`);
  if (back) {
    s.company.hire(back, 'wage', 7, site);
    const c2 = s.company.of(x.p.id);
    ok(!!c2 && !!c2.cares?.length && s.company.actor(x.p.id)!.get(Inventory)!.d.items.length === kit && !s.company.mind.former.length, 'as they were, and remembering');
    s.people.opinions.add(x.p.id, x.p.name, 'never paid me', -120, s.game.time, 90);
    s.company.order(c2!, 'part');
    days(s, 2);
    s.company.mind.free = () => true;
    const sore = (await s.company.recruits(site, hall)).find((y) => y.p.id === x.p.id);
    ok(!!sore && /will not/.test(s.company.whyNotHire(sore, 'wage') ?? ''), 'one ill used will not come again');
  }
  s.dispose();
}

// Friends and family walk home too.
{
  const { s, m } = await base([['weaver', []], ['smith', []]], { town: true });
  const [a, b] = [s.company.of('p0')!, s.company.of('p1')!];
  a.p.home = { x: FX + 40000, y: FY, z: null };
  s.company.actor('p0')!.get(Inventory)!.earn(77);
  s.company.order(a, 'part');
  s.company.order(b, 'part');
  const f = m.former.find((x) => x.p.id === 'p0')!, days = ((f.back ?? 0) - f.t) / DAY;
  ok(days > 1.5 && days < 4 && m.away('p0') && s.people.hiredAway('p0') && /p0 sets out for home/.test(logText(s)), `a friend from 40 km off is ${days.toFixed(1)} days on the road, and their town without them`);
  ok(!m.away('p1') && !s.people.hiredAway('p1'), 'one who lives hard by is home already');
  const parts = JSON.parse(JSON.stringify(exportParts(s)));
  importParts(s, parts);
  ok(m.away('p0'), 'kept in the save');
  s.game.time += days * DAY + 60;
  ok(!m.away('p0') && s.people.keptActor('p0')?.get(Inventory)!.money() === s.company.mind.actor('p0')!.get(Inventory)!.money() && s.people.keptActor('p0')!.get(Inventory)!.money() >= 77, 'then home again, with what they carried');
  s.dispose();
}

// The road home: as long as it is far; or a hall nearer by.
{
  ok(homeDays(0) === 1 && homeDays(280) > homeDays(100) && homeDays(280) > 10 && settlesChance(30, true) === 0 && settlesChance(1500, false) === 0.75 && settlesChance(300, true) > settlesChance(300, false), 'the farther, the longer the road, and the likelier to settle nearer by');
  const halls = (id: string, name: string, lon: number, lat: number, places: unknown[]) => ({ id, name, tier: 'town', lon, lat, places }) as never;
  const guild = { id: 'g2', name: 'the Free Hall', kind: 'guild', role: 'guild:adventurers' };
  /** One hired so far off (degrees east), and let go here; `near`: whether a town near has a hall. */
  const part = async (deg: number, id: string, near: boolean) => {
    const s = await flatSession({ at: [FX, FY], sites: [townAt(FX, FY)], world: {
      // (The game asks for the towns about it as well, within 40 km.)
      sitesNear: async (_x: number, _y: number, half: number) => (half < 50000 ? [] : [{ id: 't9', name: 'Harrow', tier: 'town', x: 0, y: 0, radiusM: 400 }]) as never,
      site: async (q: string) => ({ site: q === 't9' ? halls('t9', 'Harrow', 10, 50, near ? [guild] : []) : null, gates: [] }),
    } });
    s.player!.get(Skills)!.effective = () => 60;
    inv(s).earn(5000);
    const [lon, lat] = s.travel.party(), site = { id: 'far', name: 'Farholt', cultureIndex: 0, lon: lon + deg, lat }, hall = { id: `g-${id}`, name: 'the Old Hall', kind: 'guild', role: 'guild:adventurers' } as never;
    const [x] = await s.company.recruits(site as never, hall);
    s.company.hire(x, 'wage', 7, { ...site, place: `g-${id}`, placeName: 'the Old Hall' });
    s.advance(1);
    s.company.order(s.company.of(x.p.id)!, 'part');
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 1));
    return { s, f: s.company.mind.former[0], site, hall, x };
  };
  const a = await part(1.2, 'a', false), m = a.s.company.mind;
  const road = (a.f.back! - a.f.t) / DAY;
  ok(a.f.site?.name === 'Farholt' && road > 3.5 && road < 6 && /sets out for Farholt/.test(logText(a.s)), `let go some 86 km off, ${road.toFixed(1)} days on the road home`);
  m.free = () => true;
  days(a.s, 2);
  ok(!m.home(a.f) && !(await a.s.company.recruits(a.site as never, a.hall)).some((y) => y.p.id === a.x.p.id), 'not to be found there while on the way');
  days(a.s, 4);
  ok((await a.s.company.recruits(a.site as never, a.hall)).some((y) => y.p.id === a.x.p.id), 'and there when it is done');
  a.s.dispose();
  // A long way off, three in four settle nearer by, if there is anywhere to.
  let moved = 0, went = 0, stuck = 0;
  for (let i = 0; i < 16; i++) {
    const b = await part(20, `b${i}`, i < 12);
    if (b.f.site?.name === 'Harrow') moved++;
    else went++;
    if (i >= 12 && b.f.site?.name !== 'Farholt') stuck++;
    if (b.f.site?.name === 'Harrow' && moved === 1) ok(b.f.site.place === 'g2' && (b.f.back! - b.f.t) / DAY >= 1 && /means to look for work at Harrow/.test(logText(b.s)), 'one settles at a hall nearer by, and says so');
    b.s.dispose();
  }
  ok(moved >= 5 && went >= 4 && !stuck, `far from home many settle at a nearer hall, others take the road; with no hall near, all do (${moved} settled, ${went} went home)`);
}

// From P3, by the real menu: one of the company guarded.
{
  const { s, cs: [, b] } = await base([['baker', []], ['smith', []]]), r = s.people.person('p0')!;
  ok(s.field.actions(r.x, r.y).some((x) => x.id === 'p:guard'), 'a right-click on one of the company has the others guard them');
  await s.field.act('p:guard', r.x, r.y);
  s.advance(1);
  ok(b.order === 'defend' && b.target === 'p0', 'and they do');
  s.dispose();
}
finish('minds of the company');
