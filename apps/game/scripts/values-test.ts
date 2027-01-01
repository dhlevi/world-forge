/**
 * What people hold to (docs/design/values.md; rules/values.ts): by nature and trade; the same deed seen by different people; lines that are warned
 * of, and crossed; companions changed by the road and by talk; townsfolk who look away; and the wanderer's own conscience.
 */
import { History, Mood, Skills } from '../src/actors/components';
import { exportParts, importParts } from '../src/game/session-parts';
import { checkSave } from '../src/game/migrate';
import type { PlaySession } from '../src/game/session';
import { feeling, looksAway, minds, valuesOf, VALUES, type Seen } from '../src/rules/values';
import type { PlacedPerson } from '../src/worker/protocol';
import { finish, flatSession, FX as CX, FY, logText, ok, person, townAt } from './harness';

const FX = CX + 40, DAY = 86400;
const of = (traits: string[], trade = 'weaver', id = 'someone') => valuesOf({ id, traits, trade });
const say = (what: Seen, ...who: [string, string[], string?][]) => who.map(([n, t, tr]) => `${n} ${feeling(of(t, tr), what).v.toFixed(1)}`).join(', ');

console.log('the same deed, by who sees it');
ok(feeling(of(['Honest']), 'theft').v < -6 && feeling(of(['Cunning'], 'thief'), 'theft').v > 3 && feeling(of([]), 'theft').v < 0, `a theft: ${say('theft', ['honest', ['Honest']], ['anybody', []], ['a thief', ['Cunning'], 'thief'])}`);
ok(feeling(of(['Generous', 'Just']), 'burning').v < -20 && feeling(of(['Cruel']), 'burning').v > 4, `a village burnt: ${say('burning', ['kind', ['Generous', 'Just']], ['anybody', []], ['cruel', ['Cruel']])}`);
ok(feeling(of(['Cruel']), 'mercy').v < 0 && feeling(of(['Generous']), 'mercy').v > 4, `a man let live: ${say('mercy', ['kind', ['Generous']], ['cruel', ['Cruel']])}`);
ok(of(['Just']).law >= 45 && of(['Just']).mercy >= 35, 'the just care for the law, and for mercy too');
ok(minds(of(['Honest', 'Just']), 'theft') > 1.5 && minds(of([], 'thief'), 'theft') <= 0 && looksAway(of([], 'thief')) && !looksAway(of(['Honest'])), 'and a name as a thief is worse to one than to another');
let odd = 0;
for (let i = 0; i < 400; i++) if (VALUES.some((k) => Math.abs(of([], 'weaver', `w${i}`)[k]) >= 45)) odd++;
ok(odd === 0, 'people of no marked nature are nobody\'s zealots');

const base = async (people: [string, string[]][], town = false) => {
  const s = await flatSession({ at: [FX, FY], ...(town ? { sites: [townAt(FX, FY)] } : {}), people: people.map(([t, traits], i) => person(`p${i}`, t, [FX + 1 + (i % 2), FY + 1 + Math.floor(i / 2)], { traits } as Partial<PlacedPerson>)) });
  return s;
};
const join = (s: PlaySession, ids: string[]) => {
  const sk = s.player!.get(Skills)!, was = sk.effective.bind(sk);
  sk.effective = (id: string) => (id === 'leadership' ? 60 : was(id));
  for (const id of ids) s.company.choose(s.people.person(id)!, 'party:ask', 90);
  s.advance(1);
  return ids.map((id) => s.company.of(id)!);
};

console.log('the company');
{
  const s = await base([['weaver', ['Generous', 'Just']], ['sellsword', ['Cruel', 'Cunning']]]), [kind, cruel] = join(s, ['p0', 'p1']), m = s.company.mind, now = () => s.game.time;
  const warned = m.objects('burning');
  ok(warned.length === 2 && /without me/.test(warned[0]) && /torch/.test(warned[1]), warned.join(' | '));
  const at = s.people.opinions.of('p1', now());
  s.did('theft');
  ok(s.people.opinions.of('p1', now()) > at && m.cares(cruel).some((x) => x === 'sharp' || x === 'hard'), `a thief is pleased at a theft (cares for ${m.cares(cruel).join(', ')})`);
  s.company.danger = () => 'Not here.';
  s.did('burning');
  ok(kind.notice === 'line' && /Not here/.test(logText(s)), 'over a line, in danger: they will go, but not here');
  ok(!s.company.orders(kind).some((o) => o.id === 'stay'), 'and cannot be talked round');
  s.company.danger = () => null;
  s.game.time += DAY;
  s.did('burning');
  ok(!s.company.of('p0') && s.company.mind.former[0]?.p.id === 'p0' && !!s.company.of('p1') && /does not look round/.test(logText(s)), 'and where it is safe, they go at once; the other stays');
  s.dispose();
}
{
  // Warned once, then gone.
  const s = await base([['weaver', ['Generous']]]);
  join(s, ['p0']);
  s.did('cruelty');
  ok(!!s.company.of('p0')?.line && /I have seen it once/.test(logText(s)), 'a prisoner killed: said once');
  s.game.time += DAY;
  s.did('cruelty');
  ok(!s.company.of('p0') || s.company.of('p0')!.notice === 'line', `and the second time they go (${s.company.danger() ?? 'at once'})`);
  s.dispose();
}
{
  // Hardened by the road; and talked round.
  const s = await base([['sellsword', ['Patient']], ['weaver', ['Honest']]]), [a, b] = join(s, ['p0', 'p1']), m = s.company.mind, was = m.values(a).mercy;
  s.people.opinions.add('p0', 'p0', 'is a friend', 60, s.game.time, 900);
  for (let i = 0; i < 12; i++) {
    a.line = undefined;
    s.did('cruelty', 0.5);
    s.game.time += DAY / 2;
  }
  ok(m.values(a).mercy < was - 10 && !!a.drift, `a friend who sees enough of it grows harder (${was} to ${Math.round(m.values(a).mercy)})`);
  const r = s.people.person('p1')!;
  s.people.opinions.add('p1', 'p1', 'is a friend', 40, s.game.time, 900);
  ok(s.company.options(r, 50).some((o) => o.id === 'party:argue' && !o.why), 'one can be talked to about right and wrong');
  s.company.choose(r, 'party:argue', 50);
  const said = s.company.options(r, 50);
  ok(said.length > 5 && said.every((o) => /^party:(sway|enough)/.test(o.id)), `in so many words: ${said.slice(0, 4).map((o) => o.label).join(' ')}`);
  const sk = s.player!.get(Skills)!;
  sk.d100 = () => 2;
  const h = m.values(b).honesty, t = s.company.choose(r, 'party:sway:honesty:down', 50);
  ok(m.values(b).honesty < h && !b.arguing && !!s.company.options(r, 50).find((o) => o.id === 'party:argue')?.why, `and is moved by it, a little: "${t}"`);
  const d = exportParts(s), u = await base([['sellsword', ['Patient']], ['weaver', ['Honest']]]);
  importParts(u, JSON.parse(JSON.stringify(d)));
  ok(Math.round(u.company.mind.values(u.company.of('p0')!).mercy) === Math.round(m.values(a).mercy), 'and it is kept');
  s.dispose();
  u.dispose();
}

console.log('the town');
{
  const s = await base([['thief', ['Cunning']]], true);
  s.game.hud.settlement = { id: 'town', name: 'Town' } as never;
  const n = s.justice.theftFrom('a household', 20, 'a spoon', []);
  ok(n === 0 && /interested in the sky/.test(logText(s)), 'a thief who sees a theft has seen nothing');
  s.dispose();
  const u = await base([['weaver', ['Honest']]], true);
  u.game.hud.settlement = { id: 'town', name: 'Town' } as never;
  ok(u.justice.theftFrom('a household', 20, 'a spoon', []) === 1 && u.people.opinions.of('p0', u.game.time) < -25, 'an honest one has, and minds it more than most');
  u.dispose();
}

console.log('the wanderer\'s own');
{
  const s = await base([]), C = s.conscience, mood = () => s.player!.get(Mood)?.moodlets.find((x) => x.id === 'conscience')?.value ?? 0, was = C.now.v.honesty;
  s.did('theft');
  const first = mood(), one = logText(s);
  ok(first < 0 && C.now.v.honesty < was, `the first theft is felt (${first}): ${one.split('\n').pop()}`);
  const n = s.hud.log.length;
  s.did('theft');
  ok(s.hud.log.length === n, 'a house emptied is one theft');
  let k = 1;
  for (; k < 60 && !/you do not\./.test(logText(s)); k++) {
    s.game.time += DAY;
    s.did('theft');
  }
  ok(k > 4 && k < 40, `after ${k} of them it says nothing any more: ${C.words()[0]}`);
  s.game.time += 3 * DAY;
  const low = C.now.v.mercy;
  for (let i = 0; i < 5; i++) {
    s.did('mercy');
    s.game.time += DAY;
  }
  ok(C.now.v.mercy > low, 'doing better mends it');
  s.did('murder');
  ok(mood() <= -3, `murder is another matter (${mood()})`);
  const d = JSON.parse(JSON.stringify(C.export()));
  ok(!checkSave({ conscience: d } as never).some((x) => /conscience/.test(x)) && checkSave({ conscience: {} } as never).some((x) => /conscience/.test(x)), 'its part of a save is looked over');
  C.hear(false);
  ok(!C.heard && mood() === 0, 'it can be told to be quiet');
  s.game.time += DAY;
  const q = s.hud.log.length;
  s.did('betrayal');
  ok(s.hud.log.length === q, 'and is');
  s.dispose();
}
{
  const s = await base([]), h = s.player!.get(History);
  if (h) h.d.ranks = { thief: 3 };
  s.did('theft');
  ok(!h || s.conscience.now.v.honesty < 0, 'one who was a thief before sets out with less of one');
  s.dispose();
}
finish('what people hold to');
