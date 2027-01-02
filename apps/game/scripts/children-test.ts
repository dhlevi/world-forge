/**
 * Children (docs/design/heirs.md; rules/children.ts, game/home/children.ts): how they come, and draughts for and against; a birth; who minds them, and the
 * road; what is settled at each age, by the wanderer or without them; what they ask; taken in from a temple; given up, and what comes of it; staying at home; saved.
 */
import { Identity, Skills } from '../src/actors/components';
import { Inventory } from '../src/actors/items/inventory';
import { SKILL } from '../src/actors/data/skills';
import { checkSave } from '../src/game/migrate';
import { KNOWLEDGE } from '../src/actors/data/skills';
import type { PlaySession } from '../src/game/session';
import * as C from '../src/rules/children';
import { INGREDIENTS } from '../src/rules/alchemy';
import type { PlacedPerson } from '../src/worker/protocol';
import { finish, flatSession, FX as CX, FY, logText, ok, person, townAt } from './harness';

const FX = CX + 40, DAY = 86400;
const clock = (s: PlaySession, h: number) => void (s.game.time = Math.floor(s.game.time / DAY) * DAY + h * 3600);
const text = (s: PlaySession) => s.children.sections().flatMap((x) => [x.title, ...x.lines, ...x.acts.map((a) => `[${a.label}${a.why ? `: ${a.why}` : ''}]`)]).join(' ');
const clean = (s: PlaySession) => ok(!/undefined|NaN|[{}]/.test(text(s) + logText(s)), text(s).slice(0, 900));
const id = (s: PlaySession, end: string) => s.children.sections().flatMap((x) => x.acts).find((a) => a.id.endsWith(end));
const act = (s: PlaySession, end: string) => s.children.act(id(s, end)?.id ?? 'none');
/** Married to somebody by, the wanderer a man or a woman; they live at a homestead with a house on it, if `home`. */
async function wed(o: { me?: boolean; they?: boolean; home?: boolean } = {}): Promise<PlaySession> {
  const at = (i: number): PlacedPerson => person(`p${i}`, 'weaver', [FX + 1, FY + 1], { homeId: 'house', age: 26, female: o.they ?? true });
  for (let i = 0; i < 40; i++) {
    const s = await flatSession({ at: [FX, FY], sites: [townAt(FX, FY)], people: [at(i)] }), r = s.people.person(`p${i}`), me = s.player!.need(Identity).d;
    Object.assign(me, { age: 30, female: o.me ?? false });
    s.events.nextAt = 1e12;
    if (r && s.attraction.couldBe(r)) {
      s.player!.need(Inventory).earn(3000);
      s.people.opinions.add(r.p.id, r.p.name, 'is fond of you', 60, s.game.time, 900);
      s.marriage.trial('wed');
      if (o.home) {
        s.homesteads.list.push({ id: 'h1', x: FX, y: FY, name: 'Mudholm', since: 0 } as never);
        const h = 'h1', plan = { id: 'b1', home: h, kind: 'cottage', x0: FX - 6, y0: FY - 6, door: [FX - 4, FY - 2], done: true };
        (s.marriage as unknown as { house: (q: string) => unknown }).house = (q) => (q === h ? { plan: { ...plan, kind: Object.keys(B)[0] }, bed: [FX - 5, FY - 5] } : null);
        s.marriage.spouse!.stead = h;
        s.marriage.spouse!.there = 0;
      }
      (s.marriage as unknown as { together: () => boolean }).together = () => near;
      near = true;
      return s;
    }
    s.dispose();
  }
  throw new Error('nobody');
}
import { BUILDINGS as B } from '../src/rules/homestead';
let near = true;
const days = (s: PlaySession, n: number, by = true) => {
  near = by;
  for (let i = 0; i < n; i++) {
    s.game.time += DAY;
    s.marriage.tick();
    s.children.tick();
  }
};

console.log('the words');
const learns = [...C.STEPS.flatMap((x) => x.ways), ...C.ASKS.flatMap((x) => x.says)].flatMap((w) => Object.keys(w.learn ?? {}));
ok(learns.every((k) => SKILL.has(k) || k in KNOWLEDGE), `everything that can be learned is something (${new Set(learns).size} of them)`);
ok(C.STEPS.every((x) => x.ways.some((w) => !w.cost)) && new Set(C.ASKS.map((a) => a.id)).size === C.ASKS.length, 'at every age there is something that costs nothing');
ok(['quicken', 'barren'].every((k) => INGREDIENTS.filter((i) => i.effects.some((e) => e.id === k)).length >= 3), `what helps it along, and what does not: ${['quicken', 'barren'].map((k) => INGREDIENTS.filter((i) => i.effects.some((e) => e.id === k)).map((i) => i.name).join(', ')).join('; ')}`);

console.log('how they come');
{
  const s = await wed(), c = s.children, base = c.chance();
  ok(base > 0 && base < 0.01, `by chance, seldom (${(100 * base).toFixed(1)} in a hundred, a night)`);
  c.drinks('quicken', 2);
  ok(c.chance() > base * 2, `a draught helps (${(100 * c.chance()).toFixed(1)})`);
  c.drinks('barren', 2);
  ok(c.chance() < base * 0.3, `or hinders (${(100 * c.chance()).toFixed(2)})`);
  s.game.time += 40 * DAY;
  ok(Math.abs(c.chance() - base) < 1e-9, 'for some weeks');
  let t = '';
  for (let i = 0; i < 12 && c.d.wish !== 'hoped'; i++) {
    c.d.asked = undefined;
    t = act(s, 'wish|hoped');
    s.marriage.spouse!.p.traits = ['Gregarious'];
    s.marriage.spouse!.p = { ...s.marriage.spouse!.p, id: i < 2 ? s.marriage.spouse!.p.id : `q${i}` };
  }
  ok(c.d.wish === 'hoped' && c.chance() > base * 3, t);
  s.marriage.spouse!.p.age = 50;
  ok(c.chance() === 0, 'not past the age for it');
  s.marriage.spouse!.p.age = 26;
  for (let i = 0; i < 400 && !c.d.carry; i++) c.night(1, () => s.game.dice.random());
  ok(c.d.carry?.by === 'spouse', 'and there is one on the way');
  days(s, 50);
  ok(!!c.d.carry?.told && /child on the way/.test(logText(s)), logText(s).match(/"I have something to tell you.{0,160}/)?.[0] ?? 'not told');
  clean(s);
  const r = s.people.person(s.marriage.spouse!.p.id);
  days(s, 110);
  ok(/child coming/.test(c.staysHome(s.marriage.spouse!.p.id) ?? ''), c.staysHome(s.marriage.spouse!.p.id) ?? 'would come');
  days(s, 120);
  const k = c.list[0];
  ok(!!k && !c.d.carry && k.care.how === 'spouse' && k.bond >= C.BOND.born, `${k?.given} is born`);
  ok(/Who would mind/.test(c.staysHome(s.marriage.spouse!.p.id) ?? ''), c.staysHome(s.marriage.spouse!.p.id) ?? 'would come');
  ok(c.chance() === 0, 'and not another just yet');
  ok(!r || s.marriage.spouse!.strain < 40, 'the two of them are the better for it');
  const call = s.children.sections().flatMap((x) => x.acts).find((a) => a.ask)!;
  ok(/^Wilf/.test(s.children.act(`${call.id}:wilf`)) && k.given === 'Wilf', 'and called what one likes');
  clean(s);
  // Saved, and put back.
  const sv = JSON.parse(JSON.stringify({ c: c.export() })).c;
  c.import(undefined);
  ok(!c.list.length && c.export() === undefined, 'none');
  c.import(sv);
  ok(c.list[0].given === 'Wilf' && !!checkSave, 'saved, and put back');
  s.dispose();
}
{
  const s = await wed({ me: true, they: false });
  s.children.trial('carry');
  const t0 = s.game.time;
  s.children.trial('born');
  ok(s.children.list.length >= 1 && s.game.time > t0 + 8 * 3600, logText(s).match(/It is a long night.{0,120}/)?.[0] ?? 'no');
  s.dispose();
  const u = await wed({ me: true, they: true }).catch(() => null);
  if (u) {
    ok(u.children.chance() === 0 && /others who have nobody/.test(text(u)), 'two women are told to ask at a temple');
    clean(u);
    u.dispose();
  }
}

console.log('taken in');
{
  const s = await wed({ home: true }), c = s.children;
  let site = '';
  for (let i = 0; i < 20 && !c.waiting(site, 0).length; i++) site = `t${i}`;
  const w = c.waiting(site, 0)[0], m0 = s.player!.need(Inventory).money();
  ok(w.years >= 1 && w.years <= 11, `${w.given}, ${w.years}, who ${w.about}`);
  const t = c.adopt(site, 0, w.key);
  ok(c.list.length === 1 && c.list[0].adopted === true && s.player!.need(Inventory).money() === m0 - C.ADOPT.gift && !c.waiting(site, 0).some((x) => x.key === w.key), t);
  s.player!.need(Identity).d.age = 19;
  ok(!!c.whyNotAdopt(), 'not by one hardly grown');
  s.dispose();
}

console.log('who minds them');
{
  const s = await wed({ home: true }), c = s.children, x = s.marriage.spouse!;
  c.trial('child');
  const k = c.list[0];
  ok(k.care.how === 'spouse' && c.people().length === 1 && c.people()[0].template === 'child' && c.people()[0].plan.length > 3, 'a child about the house, with a day of their own');
  ok(!!c.options({ p: c.people()[0] } as never).length, 'who can be talked to');
  ok(!!c.staysHome(x.p.id), 'their other parent will not leave them');
  clean(s);
  const kin = id(s, 'care:kin');
  if (kin && !kin.why) ok(!!act(s, 'care:kin') && k.care.how === 'kin' && !c.staysHome(x.p.id) && !c.people().length, `with ${k.care.name}, they will`);
  const m0 = s.player!.need(Inventory).money();
  x.jar = 0;
  act(s, 'care:nurse');
  ok(k.care.how === 'nurse' && !c.staysHome(x.p.id) && s.player!.need(Inventory).money() === m0 - C.NURSE, 'or a nurse, for a wage');
  days(s, 31, false);
  ok(k.care.how === 'nurse' && s.player!.need(Inventory).money() + x.jar < m0 - C.NURSE + 20, 'each month, out of the jar if there is enough in it');
  s.player!.need(Inventory).pay(s.player!.need(Inventory).money());
  x.jar = 0;
  s.game.px += 300;
  days(s, 32, false);
  ok(k.care.name === 'the neighbours', 'and unpaid, she goes');
  s.game.px -= 300;
  act(s, 'care:self');
  const b = k.bond;
  s.game.px += 300;
  days(s, 5, false);
  ok(k.care.name === 'the neighbours' && k.bond < b, logText(s).match(/Word comes that.{0,120}/)?.[0] ?? 'nothing said');
  s.game.px -= 300;
  act(s, 'care:spouse');
  s.marriage.trial('over');
  days(s, 3);
  ok(k.care.how === 'away' && /gone with/.test(logText(s)), 'and, parted, they go with whoever minded them');
  clean(s);
  c.returned(x.p.name);
  ok(k.care.how === 'spouse', 'and come back with them');
  s.dispose();
}

console.log('brought up');
{
  const s = await wed({ home: true }), c = s.children;
  c.trial('child');
  const k = c.list[0];
  k.born = s.game.time - 7 * 365 * DAY;
  k.ways = [{ age: 3, way: '', by: 'them' }];
  days(s, 1);
  ok(k.step?.age === 6 && !!id(s, 'way:temple'), text(s).match(/is old enough.{0,80}/)?.[0] ?? 'nothing to settle');
  clean(s);
  const law = k.v.law, t = act(s, 'way:temple');
  ok(k.v.law > law && k.learn.theology === 10 && !k.step, t);
  clock(s, 10);
  const b = k.bond, u = act(s, '|hour');
  ok(k.bond > b && !!id(s, '|hour')?.why, u);
  const sk = s.player!.need(Skills);
  sk.level = (q) => (q === 'archery' ? 60 : 5);
  clock(s, 9);
  ok(!!act(s, 'teach:archery') && k.learn.archery! > 0.5 && !!id(s, 'teach:archery')?.why, `taught something (${k.learn.archery})`);
  c.trial('ask');
  const say = s.children.sections().flatMap((x) => x.acts).find((a) => /say:/.test(a.id))!;
  ok(!!say && !say.why, text(s).match(/Gerald|.{0,90}\[/)?.[0] ?? '');
  const said = s.children.act(say.id);
  ok(!k.ask && k.asked.length === 1 && !!said, said);
  for (const a of C.ASKS) for (const q of a.says) ok(!/undefined|[{}]/.test(C.fill(q.said + a.text, k.given)), `${a.id}, ${q.id}`);
  // Left to others.
  k.born = s.game.time - 13.5 * 365 * DAY;
  days(s, 1);
  act(s, 'way:sorry');
  days(s, 1);
  ok(k.step?.age === 13, 'at thirteen, what they are to do');
  clean(s);
  s.game.px += 300;
  days(s, 62, false);
  ok(!k.step && k.ways.at(-1)?.by === 'them' && /without you/.test(logText(s)), logText(s).match(/It has been settled, without you.{0,120}/)?.[0] ?? 'not settled');
  days(s, 30, false);
  s.game.px -= 300;
  k.born = s.game.time - 18.1 * 365 * DAY;
  days(s, 1);
  ok(k.care.how === 'grown' && /is eighteen/.test(logText(s)), 'and grown');
  clean(s);
  s.dispose();
}

console.log('given up');
for (const how of ['own', 'pay', 'deny']) {
  const s = await wed({ home: true }), c = s.children;
  c.trial('child');
  const k = c.list[0], t = act(s, 'care:given');
  ok(k.care.how === 'given' && !!k.lot && k.bond === 0, t);
  clean(s);
  if (how === 'own') {
    s.hereSite = () => ({ id: 'c1', places: [] }) as never;
    const q = act(s, '|fetch');
    ok((k.care.how as string) === 'spouse' && !k.lot, q);
    act(s, 'care:given');
  }
  s.hereSite = () => ({ id: 'c1', places: [] }) as never;
  c.trial('back');
  ok(!!id(s, 'back:own'), text(s).match(/wants to know why/)?.[0] ?? 'nobody');
  clean(s);
  s.player!.need(Skills).d100 = () => 2;
  const u = act(s, `back:${how}`);
  ok(!!u && (how === 'own' ? k.care.how !== 'given' : k.lot?.back === 'over'), u);
  clean(s);
  s.dispose();
}

console.log('staying at home');
{
  const s = await wed({ home: true });
  ok(!id(s, 'stay|month')?.why, 'one can');
  const t0 = s.game.time, c0 = Date.now(), t = act(s, 'stay|month');
  ok(s.game.time - t0 >= 29 * DAY || /something that wants you/.test(t), `${t} (${Date.now() - c0} ms)`);
  s.children.trial('child');
  s.children.list[0].ways = [];
  act(s, 'stay|season');
  ok(s.game.time - t0 < 60 * DAY && !!id(s, 'stay|month')?.why, 'until something is to be settled');
  clean(s);
  s.dispose();
}
finish('children');
