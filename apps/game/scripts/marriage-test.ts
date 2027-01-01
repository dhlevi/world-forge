/**
 * Courting and marriage (docs/design/values.md, stage 2; rules/marriage.ts, game/home/marriage.ts): who can be courted, what warms them, asking and
 * being refused; a wedding; asked along, and gone home; living at a homestead; what a marriage has to bear, and what mends it; and its ends.
 */
import { Identity, Skills } from '../src/actors/components';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { checkSave } from '../src/game/migrate';
import type { PlaySession } from '../src/game/session';
import { BUILDINGS } from '../src/rules/homestead';
import * as M from '../src/rules/marriage';
import { valuesOf } from '../src/rules/values';
import { isWed } from '../src/worker/people';
import type { PlacedPerson } from '../src/worker/protocol';
import type { Resident } from '../src/world/population';
import { finish, flatSession, FX as CX, FY, logText, ok, person, townAt } from './harness';

const FX = CX + 40, DAY = 86400;
const at = (id: string, o: Partial<PlacedPerson> = {}, i = 0) => person(id, 'weaver', [FX + 1 + i, FY + 1], { homeId: 'house', ...o });
/** A session with somebody by who could be drawn to the wanderer. */
const base = async (o: Partial<PlacedPerson> = {}, more: PlacedPerson[] = []) => {
  for (let i = 0; i < 40; i++) {
    const s = await flatSession({ at: [FX, FY], sites: [townAt(FX, FY)], people: [at(`p${i}`, { female: i % 2 === 0, ...o }), ...more] });
    const r = s.people.person(`p${i}`)!;
    s.player!.need(Identity).d.age = 30;
    if (r && s.attraction.couldBe(r)) {
      s.game.hud.settlement = { id: 'town', name: 'Onson' } as never;
      s.player!.get(Inventory)!.earn(500);
      return { s, r, m: s.marriage };
    }
    s.dispose();
  }
  throw new Error('nobody');
};
const fond = (s: PlaySession, r: Resident, v = 60) => s.people.opinions.add(r.p.id, r.p.name, 'is fond of you', v, s.game.time, 900);
const clock = (s: PlaySession, h: number) => void (s.game.time = Math.floor(s.game.time / DAY) * DAY + h * 3600);
const ids = (s: PlaySession, r: Resident) => s.marriage.options(r).filter((o) => !o.why).map((o) => o.id);
const say = (s: PlaySession, r: Resident, id: string) => s.marriage.choose(r, id).text;
const open = (s: PlaySession, r: Resident) => void (ids(s, r).includes('mr:open') && say(s, r, 'mr:open'));
/** Days going by, with them near or not. */
const days = (s: PlaySession, n: number, near: boolean) => {
  (s.marriage as unknown as { together: () => boolean }).together = () => near;
  for (let i = 0; i < n; i++) {
    s.game.time += DAY;
    s.marriage.tick();
  }
};
const married = async (o: Partial<PlacedPerson> = {}) => {
  const x = await base(o);
  fond(x.s, x.r);
  x.m.trial('wed');
  return x;
};

console.log('whom');
ok(isWed('wife', []) && isWed('head', [{ role: 'head' }, { role: 'wife' }]) && !isWed('head', [{ role: 'head' }, { role: 'son' }]) && !isWed('daughter', [{ role: 'wife' }]), 'the married are known from their household');
{
  const { s, r, m } = await base();
  fond(s, r);
  ok(m.free(r) && ids(s, r)[0] === 'mr:open', 'one unattached can be courted');
  for (const [what, o] of [['wed already', { wed: true }], ['too young', { age: 17 }], ['a nun', { trade: 'nun' }], ['a sister', { tie: 'sibling' }]] as const) {
    const was = { ...r.p };
    Object.assign(r.p, o);
    ok(!m.free(r) && !m.options(r).length, `${what}: no`);
    Object.assign(r.p, { wed: undefined, tie: undefined }, was);
  }
  const me = s.player!.need(Identity).d;
  me.age = 17;
  ok(!m.free(r), 'nor by one who is not grown');
  me.age = 30;
  s.state.content.attraction = false;
  ok(!m.options(r).length, 'nor where the game leaves attraction out');
  s.state.content.attraction = true;
  s.dispose();
}

console.log('courting');
{
  const { s, r, m } = await base(), sk = s.player!.get(Skills)!;
  fond(s, r);
  sk.d100 = () => 30;
  open(s, r);
  ok(!!m.options(r).find((o) => o.id === 'mr:ask')?.why, 'not asked on the first day');
  clock(s, 12);
  const t = say(s, r, 'mr:talk');
  ok(m.suits[r.p.id].warm > 0 && !ids(s, r).includes('mr:talk'), t);
  let n = 0;
  for (; n < 60 && m.suits[r.p.id].warm < M.ASKS.warm; n++) {
    s.game.time += DAY;
    clock(s, 12);
    say(s, r, 'mr:talk');
    clock(s, 18);
    if (ids(s, r).includes('mr:walk')) say(s, r, 'mr:walk');
    if (n === 3) {
      s.player!.get(Inventory)!.stow(makeItem('ring', { quality: 'fine' }));
      const g = ids(s, r).find((x) => x.startsWith('mr:gift')), w = m.suits[r.p.id].warm;
      if (g) ok(/./.test(say(s, r, g)) && m.suits[r.p.id].warm > w && !ids(s, r).some((x) => x.startsWith('mr:gift')), 'a gift is thought well of, and one is enough');
    }
  }
  ok(n > 7 && n < 45, `courted ${n} days`);
  m.suits[r.p.id].warm = 40;
  ok(!m.suits[r.p.id].promised && /again/.test(say(s, r, 'mr:ask')) && !m.suits[r.p.id].promised, 'asked too soon, they say so');
  s.game.time += 11 * DAY;
  m.suits[r.p.id].warm = 90;
  const yes = say(s, r, 'mr:ask');
  ok(!!m.suits[r.p.id].promised, yes);
  clock(s, 11);
  const w = say(s, r, 'mr:wed');
  ok(m.is(r.p.id) && /barley/.test(w) && m.door([r]), w);
  ok(/Married to/.test(m.words() ?? ''), m.words() ?? '');
  const d = JSON.parse(JSON.stringify(m.export()));
  ok(!checkSave({ marriage: d } as never).some((x) => /marriage/.test(x)) && checkSave({ marriage: { spouse: {} } } as never).some((x) => /marriage/.test(x)), 'its part of a save is looked over');
  m.import(d);
  ok(m.is(r.p.id), 'and kept');
  s.dispose();
}
{
  const { s, r, m } = await base({ means: 'rich' });
  fond(s, r);
  open(s, r);
  m.suits[r.p.id].warm = 100;
  s.player!.need(Identity).d.standing = 'peasant';
  ok(/family/.test(say(s, r, 'mr:ask')), 'a rich house wants to know who is asking');
  s.game.time += 11 * DAY;
  s.player!.need(Identity).d.standing = 'noble';
  m.suits[r.p.id].warm = 100;
  say(s, r, 'mr:ask');
  ok(!!m.suits[r.p.id].promised, 'and is satisfied with a noble');
  say(s, r, 'mr:jilt');
  ok(!m.suits[r.p.id] && s.people.opinions.of(r.p.id, s.game.time) < 30, 'who then thought better of it');
  s.dispose();
}

console.log('along, and at home');
{
  const { s, r, m } = await married({ traits: ['Brave'] }), sk = s.player!.get(Skills)!, was = sk.effective.bind(sk);
  sk.effective = (id: string) => (id === 'leadership' ? 60 : was(id));
  open(s, r);
  ok(ids(s, r).includes('mr:come'), 'they can be asked along');
  const t = say(s, r, 'mr:come');
  ok(s.company.of(r.p.id)?.sort === 'spouse' && s.company.owes(s.company.of(r.p.id)!) === 0, t);
  s.company.sendsHome(s.company.of(r.p.id)!, 'went home');
  ok(!s.company.of(r.p.id) && m.is(r.p.id), 'and go home again, married still');
  s.dispose();
}
{
  const { s, r, m } = await married({ traits: ['Content'] });
  s.people.opinions.add(r.p.id, r.p.name, 'is a little put out', -130, s.game.time, 900);
  open(s, r);
  ok(/like it/.test(m.options(r).find((o) => o.id === 'mr:come')?.why ?? ''), 'some would sooner stay');
  // A homestead, with a house and a bed.
  const k = Object.values(BUILDINGS)[0];
  s.homesteads.list.push({ id: 'h1', name: 'Dry Acre', x: FX, y: FY, founded: 0, visited: s.game.time });
  ok(!!m.options(r).find((o) => o.id === 'mr:live:h1')?.why, 'no house, no bed: no');
  s.homesteads.plans.push({ id: 'b1', home: 'h1', kind: k.id, x0: FX + 4, y0: FY + 4, door: [FX + 5, FY + 4], progress: 1, used: {}, done: 1 });
  s.homesteads.pieces.list.push({ kind: 'bed', x: FX + 5, y: FY + 5 });
  const t = say(s, r, 'mr:live:h1');
  ok(m.spouse!.stead === 'h1' && m.away(r.p.id) && !m.people().length, t);
  s.game.time += 3 * DAY;
  clock(s, 23);
  const p = m.people()[0];
  ok(!!p && p.plan.length === 7 && p.at?.x === FX + 5 && p.plan[0].act === 'sleep' && m.keeps('h1'), 'and is there, with a day of their own, and in bed by eleven');
  clock(s, 10);
  ok(m.people()[0].plan.find((q) => q.from <= 10 && q.to > 10)?.act === 'work', 'and at work by ten');
  m.spouse!.jar = 100;
  ok(m.pays('h1', 60) && m.spouse!.jar === 40 && !m.pays('h1', 60), 'the tax is paid out of the jar, while there is anything in it');
  s.dispose();
}

console.log('what it has to bear');
{
  const { s, m } = await married(), x = m.spouse!;
  x.strain = 10;
  days(s, 10, false);
  const a = x.strain;
  days(s, 40, false);
  ok(a < 15 && x.strain > 35, `ten days away is nothing (${Math.round(a)}); fifty is something (${Math.round(x.strain)})`);
  const b = x.strain;
  days(s, 12, true);
  ok(x.strain < b - 10 && /It is you/.test(logText(s)), `and being home mends it (${Math.round(x.strain)})`);
  ok(x.jar > 20, `${Math.round(x.jar)} in the jar`);
  s.dispose();
}
{
  // A word kept, and a word broken.
  for (const late of [false, true]) {
    const { s, r, m } = await married(), x = m.spouse!;
    x.strain = 30;
    open(s, r);
    say(s, r, 'mr:promise');
    days(s, late ? 40 : 20, false);
    const was = x.strain;
    days(s, 1, true);
    ok(late ? x.strain > was + 10 && /past the end of the door/.test(logText(s)) : x.strain < was - 10 && /days left/.test(logText(s)), late ? 'a word broken' : 'a word kept');
    s.dispose();
  }
}
{
  // What one does, by what they make of it.
  const kind = await married({ traits: ['Generous', 'Just'] }), cruel = await married({ traits: ['Cruel'] });
  for (const q of [kind, cruel]) {
    q.m.spouse!.strain = 20;
    q.s.did('burning');
  }
  ok(kind.m.spouse!.strain > 35 && cruel.m.spouse!.strain < 20, `a village burnt: to one who is kind ${Math.round(kind.m.spouse!.strain)}, and to one who is cruel ${Math.round(cruel.m.spouse!.strain)}`);
  ok(/done/.test(kind.m.choose(kind.r, 'mr:open').text + say(kind.s, kind.r, 'mr:how')), 'and it is said what it is about');
  const was = kind.m.spouse!.strain;
  open(kind.s, kind.r);
  kind.s.player!.get(Skills)!.d100 = () => 2;
  const t = say(kind.s, kind.r, 'mr:sorry');
  ok(kind.m.spouse!.strain < was - 10, t);
  clock(kind.s, 18);
  ok(/fire/.test(say(kind.s, kind.r, 'mr:eve')), 'an evening in');
  kind.s.dispose();
  cruel.s.dispose();
}
{
  // Said, and then gone; and asked back.
  const { s, r, m } = await married(), x = m.spouse!;
  x.strain = 95;
  x.over = { away: 90 };
  days(s, 1, true);
  ok(!!x.warned && !x.apart && /practised it/.test(logText(s)), 'they say so first');
  x.strain = 95;
  days(s, 1, true);
  ok(!!x.apart && /in a bag/.test(logText(s)) && !m.door([r]), 'and then they go');
  days(s, 30, false);
  s.people.opinions.add(r.p.id, r.p.name, 'is fond of you', 60, s.game.time, 900);
  s.player!.get(Skills)!.d100 = () => 2;
  open(s, r);
  const t = say(s, r, 'mr:back');
  ok(!x.apart, t);
  x.strain = 95;
  x.warned = true;
  days(s, 1, true);
  days(s, 62, false);
  ok(!m.spouse && m.past.length === 1 && /too long/.test(logText(s)), 'long enough apart, it is over');
  s.dispose();
}
{
  // Somebody else.
  let none = 0, some = 0;
  for (const [traits, loyal] of [[['Craven', 'Cynical'], false], [['Brave', 'Gregarious'], true]] as const) {
    const { s, r, m } = await married({ traits: [...traits] }), x = m.spouse!, v = valuesOf(r.p).loyalty;
    for (let i = 0; i < 8 && !x.other; i++) {
      x.strain = 45;
      days(s, 30, false);
      if (x.apart) x.apart = undefined;
    }
    if (loyal) none += x.other ? 1 : 0;
    else some += x.other ? 1 : 0;
    if (!loyal && x.other) {
      x.strain = 20;
      days(s, 30, true);
      ok(!!x.other?.clue, `left alone, one of no great loyalty (${v}) finds ${x.other?.name}; and it shows`);
      open(s, r);
      const t = say(s, r, 'mr:who');
      ok(!!x.other!.known, t);
      say(s, r, 'mr:forgive');
      ok(!x.other, 'and it can be let go');
    }
    s.dispose();
  }
  ok(some === 1 && none === 0, 'and one who is true does not');
}
{
  // And the wanderer's own.
  const { s, r, m } = await married(), x = m.spouse!;
  s.game.dice.random = () => 0.99;
  m.strays();
  ok(!!x.strayed && !x.strayed.known, 'not found out');
  const was = x.strain;
  open(s, r);
  const t = say(s, r, 'mr:own');
  ok(x.strayed!.known === true && x.strain > was + 10 && x.strain < was + M.STRAYED.found, `owned to, it is the less: "${t}"`);
  s.people.dead.add(r.p.id);
  m.tick();
  ok(!m.spouse && m.past[0].how === 'died' && /two cups/.test(logText(s)), 'and death parts them');
  s.dispose();
}
finish('courting and marriage');
