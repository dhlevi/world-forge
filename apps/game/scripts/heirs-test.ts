/**
 * Heirs (docs/design/heirs.md, run 2; rules/heirs.ts, game/home/kin.ts, game/story/heirs.ts): who follows; retiring, with the years between; what passes to
 * them, and what does not; the save begun from; a parent at home; a brother or sister who minds; and dying with a child to follow.
 */
import { Actor } from '../src/actors/actor';
import { Body, Identity, Skills, Traits } from '../src/actors/components';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { checkSave } from '../src/game/migrate';
import { readSave, type SaveFile } from '../src/game/save';
import { before, succeed, years } from '../src/game/story/heirs';
import type { PlaySession } from '../src/game/session';
import { BUILDINGS } from '../src/rules/homestead';
import * as H from '../src/rules/heirs';
import { alike } from '../src/rules/marriage';
import { generateWorld } from '@worldforge/core/gen/world';
import { marketGraph } from '../src/worker/markets';
import { realmGraph } from '../src/worker/realms';
import { harvestsAt } from '../src/worker/trade';
import { finish, flatSession, FX as CX, FY, logText, ok, person } from './harness';

const FX = CX + 40, DAY = 86400, YEAR = 365 * DAY, kind = Object.values(BUILDINGS)[0];
/** A session at a homestead with a house, and a husband or wife in it. */
async function home(save?: SaveFile, world?: object): Promise<PlaySession> {
  const s = await flatSession({ at: [FX, FY], around: 4, objects: [[FX + 5, FY + 5, 'bed']], people: [person('kit', 'weaver', [FX + 1, FY + 1], { female: true, age: 30 })], ...(save ? { save } : {}), ...(world ? { world } : {}) });
  s.events.nextAt = 1e15;
  if (save) {
    [s.game.px, s.game.py] = [save.player.x, save.player.y];
    return s;
  }
  s.homesteads.list.push({ id: 'h1', name: 'Dry Acre', x: FX, y: FY, founded: 0, visited: s.game.time });
  s.homesteads.plans.push({ id: 'b1', home: 'h1', kind: kind.id, x0: FX + 4, y0: FY + 4, door: [FX + 5, FY + 4], progress: 1, used: {}, done: 1 });
  s.homesteads.pieces.list.push({ kind: 'bed', x: FX + 5, y: FY + 5 } as never);
  Object.assign(s.player!.need(Identity).d, { age: 32, female: false });
  s.marriage.import({ spouse: { p: JSON.parse(JSON.stringify(s.people.person('kit')!.p)), since: s.game.time, stead: 'h1', there: 0, strain: 0, over: {}, seen: s.game.time, jar: 100 } });
  s.player!.need(Inventory).earn(900);
  return s;
}
const kids = (s: PlaySession, ...ages: number[]) => {
  for (const a of ages) {
    s.children.trial('child');
    const c = s.children.list.at(-1)!;
    Object.assign(c, { born: s.game.time - a * YEAR - 30 * DAY, given: ['Ada', 'Bo', 'Cy'][s.children.list.length - 1], id: `child:${s.children.list.length}` });
    for (const st of [3, 6, 9, 13]) if (st <= a && !c.ways.some((w) => w.age === st)) c.ways.push({ age: st, way: st === 13 ? 'arms' : st === 6 ? 'temple' : '', by: 'you' });
    if (a >= 13) Object.assign(c.learn, { longblades: 18, shield: 12, athletics: 10, theology: 10 });
  }
  return s.children.list;
};
const text = (s: PlaySession) => s.children.sections().flatMap((x) => [x.title, ...x.lines, ...x.acts.map((a) => `[${a.label}${a.why ? `: ${a.why}` : ''}]`)]).join(' ');
const clean = (s: PlaySession) => ok(!/undefined|NaN|[{}]/.test(text(s) + logText(s)), text(s).slice(0, 1000));
/** The save, as it would be written and read. */
const read = (f: SaveFile): SaveFile => readSave(JSON.stringify(f));

console.log('who follows');
{
  const v = (x: number) => ({ honesty: x, mercy: x, law: x, loyalty: x, faith: x, glory: 0, gain: 0 }), c = (id: string, born: number, x: number, how = 'spouse') => ({ id, born, v: v(x), care: { how } }), l = [c('b', 5, 60), c('a', 1, -60), c('z', 0, 0, 'given')];
  ok(H.follows(l, 'b', null, alike)?.why === 'named' && H.follows(l, 'b', null, alike)?.c.id === 'b', 'whoever was named');
  ok(H.follows(l, undefined, v(60), alike)?.c.id === 'b' && H.follows(l, undefined, v(60), alike)?.why === 'spouse', 'or whom a husband or wife would have');
  ok(H.follows(l, undefined, null, alike)?.c.id === 'a', 'or the eldest; and not one given up');
  ok(H.follows([l[2]], undefined, null, alike) === null, 'or nobody');
}

console.log('retiring, to one of age');
{
  const s = await home();
  ok(!s.kin.handing() && !!s.kin.whyNotRetire(), 'with no child, there is nobody to hand it to');
  const [ada, bo] = kids(s, 19, 16), inv = s.player!.need(Inventory);
  bo.bond = 20;
  ada.v.faith = 60;
  ok(s.kin.short(ada) === 0 && s.kin.short(bo) === 2, 'one is of age, and one is not');
  const call = s.children.sections().flatMap((x) => x.acts).find((a) => a.id === `ch:${ada.id}|heir`);
  ok(!!call && !!s.children.act(call!.id) && s.kin.heir()?.c === ada && s.kin.heir()?.why === 'named', s.kin.handing()!.lines.join(' '));
  clean(s);
  ok(!s.kin.whyNotRetire(), 'at home, it can be done');
  s.game.px += 200;
  ok(/wood/.test(s.kin.whyNotRetire() ?? ''), s.kin.whyNotRetire() ?? 'done in a wood');
  s.game.px -= 200;
  const sword = makeItem('sword');
  inv.stow(sword);
  s.people.opinions.add('foe', 'Old Foe', 'hates you', -80, s.game.time, 900);
  s.people.opinions.add('pal', 'A Pal', 'is fond of you', 60, s.game.time, 900);
  s.people.opinions.add('meh', 'Nobody Much', 'met you', 5, s.game.time, 900);
  s.reputation.deed('warrior', 60, 6, { city: { id: 'c1', name: 'Onson' } });
  s.law.charge({ id: 'c1', name: 'Onson' }, 'theft', 'Bo', s.game.time, 40);
  s.bank.held.set('r1', 400);
  const money = inv.money(), was = before(s), f = read(succeed(s, ada, { how: 'retired', was, years: [] }));
  checkSave(f as never);
  ok(!f.law && !f.marriage && !f.children && !f.party && !f.story, 'what was theirs alone goes with them');
  const t = await home(f), me = t.player!.need(Identity), i2 = t.player!.need(Inventory);
  ok(me.d.given === 'Ada' && me.ageAt(t.game.time) === 19 && f.title.startsWith(me.d.full), `${f.title}, aged ${me.ageAt(t.game.time)}`);
  ok(Math.abs(i2.money() - (money + 100) / 2) < 40 && t.bank.held.get('r1') === 200, `half the coin, for there are two of them (${i2.money()} of ${money}, and 100 in the jar)`);
  const sk = t.player!.need(Skills), tr = t.player!.need(Traits);
  ok(sk.level('longblades') >= 20 && sk.reads(me.d.culture) > 0 && tr.get('strength') >= 3, `a sword hand of ${sk.level('longblades')}, and can read`);
  ok(Object.values(tr.d.traits).every((v) => v >= 3 && v <= 20) && t.player!.need(Body).d.heightCm > 130, `as they were made: ${Object.entries(tr.d.traits).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  ok(t.homesteads.list[0]?.id === 'h1' && t.game.px === FX + 5, 'the land is theirs, and they are on the doorstep of it');
  ok(t.game.ground.at(t.game.px, t.game.py).some((i) => i.def === 'sword'), 'the things are laid by for them');
  ok(t.people.opinions.of('foe', t.game.time) < -25 && t.people.opinions.of('pal', t.game.time) > 20 && t.people.opinions.of('meh', t.game.time) === 0, `enemies and friends with them (${Math.round(t.people.opinions.of('foe', t.game.time))}, ${Math.round(t.people.opinions.of('pal', t.game.time))})`);
  const rep = (q: PlaySession) => q.reputation.export().who.self?.['city:c1']?.v.warrior ?? 0;
  ok(rep(t) > 5 && rep(t) < rep(s) * 0.5, `and some of the name (${rep(t).toFixed(0)} of ${rep(s).toFixed(0)})`);
  ok(!t.law.wanted('c1'), 'not the crimes');
  ok(t.conscience.now.v.faith === 60, 'they hold to what they were brought up to');
  // Those at home.
  t.game.time = Math.floor(t.game.time / DAY) * DAY + 34 * 3600;
  t.kin.tick();
  const folk = t.kin.people();
  ok(folk.length === 2 && folk.every((p) => p.at && p.template === 'elder'), `at home: ${folk.map((p) => `${p.name}, ${p.age}, ${p.role}`).join('; ')}`);
  ok(t.people.opinions.of(folk[0].id, t.game.time) > 30, 'who think well of them');
  clean(t);
  const r = { p: folk[0] } as never, e = t.kin.d!.elders[0];
  e.skills = { archery: 60 };
  const a0 = sk.level('archery'), o = t.kin.options(r);
  ok(o[0].id === 'kin:advice' && !!t.kin.choose(r, 'kin:advice') && sk.level('archery') > a0 && !!t.kin.options(r)[0].why, `an hour of advice, once a day: ${o[0].label}`);
  // A brother passed over.
  const x = t.kin.d!.siblings[0];
  ok(x.at !== undefined, 'the one who was passed over minds it');
  t.justice.settlement = () => ({ id: 'c1', name: 'Onson' }) as never;
  t.game.time = x.at! + DAY;
  t.kin.tick();
  ok(x.how === 'here' && /other chair/.test(logText(t)), logText(t).match(/Somebody has taken.{0,140}/)?.[0] ?? 'nobody came');
  clean(t);
  const keep = JSON.stringify(t.kin.export());
  for (const how of ['pay', 'talk', 'no']) {
    t.kin.import(JSON.parse(keep));
    sk.d100 = () => 2;
    const q = t.children.sections().flatMap((z) => z.acts).find((z) => z.id.includes(`kin|${how}`))!, said = t.children.act(q.id);
    ok(!!said && t.kin.d!.siblings[0].how !== 'here', `${q.label}: ${said}`);
    clean(t);
  }
  t.game.time += 50 * DAY;
  t.kin.tick();
  ok(!!t.law.wanted('c1') && t.kin.d!.siblings[0].how === 'told', 'sent away, they have a word with the watch');
  // And in time they die.
  let n = 0;
  for (; n < 80 && t.kin.people().length; n++) {
    t.game.time += YEAR;
    t.kin.tick();
  }
  ok(n > 5 && n < 80 && /Your (father|mother)/.test(logText(t)), `and, after ${n} years, both are dead: ${logText(t).match(/Your (father|mother).{0,60}/)?.[0]}`);
  clean(t);
  // And it can be handed on again.
  t.children.trial('child');
  t.children.list[0].born = t.game.time - 20 * YEAR;
  const g = read(succeed(t, t.children.list[0], { how: 'retired', was: before(t), years: [] }));
  ok(g.kin!.line.length === 2 && g.kin!.line[1].name === me.d.full && g.kin!.line[1].from === g.kin!.line[0].to, `and on: ${g.kin!.line.map((l) => `${l.name} (${l.from} to ${l.to})`).join(', ')}`);
  ok(Actor.fromJSON(g.character!).need(Identity).ageAt(g.time) === 20, 'and that one is as old as they should be');
  t.dispose();
  s.dispose();
}

console.log('the years between');
{
  const s = await home(), [ada] = kids(s, 5), t0 = s.game.time, c0 = Date.now(), seen: number[] = [];
  const was = before(s), n = s.kin.short(ada), r = await years(s, n, (d) => void seen.push(d));
  ok(n === 13 && seen.length === 13 && Math.abs(s.game.time - t0 - 13 * YEAR) < 2, `${n} years, in ${((Date.now() - c0) / 1000).toFixed(1)} s`);
  ok(ada.care.how === 'grown' || s.children.age(ada) === 18, `${ada.given} is ${s.children.age(ada)}`);
  ok(r.lines.some((l) => /learn with|came of age/.test(l)) && r.lines.every((l) => !/undefined|NaN/.test(l)), r.lines.join(' | '));
  ok(ada.ways.filter((w) => w.by === 'them').length >= 3, 'and was brought up, by whoever was there');
  ok(!s.passing && !s.state.saving && !s.state.dead, 'and then the hours go as they did');
  const f = read(succeed(s, ada, { how: 'retired', was, years: r.lines, died: r.died }));
  ok(f.kin!.years?.length === r.lines.length && f.homestead!.homes!.length === 1, 'it is kept, to be read');
  const t = await home(f);
  ok(t.player!.need(Identity).ageAt(t.game.time) === 18, 'and they are eighteen');
  t.kin.tick();
  clean(t);
  t.dispose();
  s.dispose();
}

console.log('dying, with a child to follow');
{
  const s = await home(), [ada] = kids(s, 15);
  s.player!.need(Inventory).stow(makeItem('sword'));
  s.bank.held.set('r1', 300);
  s.game.px = FX + 30;
  s.state.dead = { name: 'Old Wanderer', cause: 'a test', at: s.game.time };
  const was = before(s);
  s.children.orphaned();
  const r = await years(s, s.kin.short(ada), () => {}), f = read(succeed(s, ada, { how: 'died', was, years: r.lines }));
  ok(!f.dead && f.kin!.elders[0].died !== undefined && f.kin!.line[0].how === 'died', 'the game is not over');
  const t = await home(f), body = t.game.ground.at(FX + 30, FY).find((i) => i.def === 'corpse');
  ok(!!body && t.game.ground.inside(FX + 30, FY, body.uid).some((i) => i.def === 'sword'), `they lie where they fell, with what they had (${body?.name})`);
  ok(t.bank.held.get('r1') === 300 && t.game.px === FX + 5, 'what was in the bank is the child\'s, who is at home');
  t.kin.tick();
  ok(t.kin.people().length <= 1, 'with whoever is left');
  clean(t);
  t.dispose();
  s.dispose();
}
console.log('in a whole world');
{
  const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {}), nodes = marketGraph(w), info = realmGraph(w);
  const s = await home(undefined, { markets: async () => nodes, realms: async () => info, harvests: async (seed: string, day: number, doy: number) => harvestsAt(seed, info.realms, day, doy) }), [ada] = kids(s, 2);
  await s.markets.loaded();
  s.realms.run();
  await new Promise((r) => setTimeout(r, 20));
  const on = nodes.find((m) => m.tier === 'city')!;
  s.travel.party = () => [on.lon, on.lat];
  const c0 = Date.now(), r = await years(s, 16, () => {});
  for (const l of r.lines) console.log(`       ${l}`);
  ok(r.lines.length > 4 && r.lines.every((l) => !/undefined|NaN|[{}]/.test(l)), `sixteen years among ${nodes.length} towns and ${info.realms.length} realms, in ${((Date.now() - c0) / 1000).toFixed(1)} s: ${r.lines.length} of them with something in them`);
  const f = succeed(s, ada, { how: 'retired', was: before(s), years: r.lines, died: r.died });
  ok(read(f).campaigns !== undefined && JSON.stringify(f).length < 3e6, `and all of it kept (${Math.round(JSON.stringify(f).length / 1024)} KB)`);
  s.dispose();
}
finish('heirs');
