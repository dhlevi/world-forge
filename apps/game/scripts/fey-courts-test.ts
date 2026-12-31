/** The faeries' villages and their courts' work (docs/design/fey.md, N60b; game/fey/courts.ts, quests/tpl-fey.ts). */
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Needs } from '../src/actors/needs';
import { checkSave } from '../src/game/migrate';
import type { PlaySession } from '../src/game/session';
import { Courts } from '../src/game/fey/courts';
import { checkTemplates, TEMPLATE_BY_ID } from '../src/game/quests/templates';
import { Conversation } from '../src/game/town/conversation';
import { residentCard } from '../src/game/town/person-card';
import type { Court } from '../src/rules/fey';
import { COURT_WORK } from '../src/rules/fey-courts';
import { coldTown } from './cold-town';
import { finish, FX, FY, logText, ok } from './harness';

const DAY = 86400, COURTS: Court[] = ['seelie', 'unseelie'];
let s: PlaySession = await coldTown();
const C = () => s.fey.courts;
const last = (n = 1) => logText(s).split('. ').slice(-n * 4).join('. ');
const lord = () => [...s.people.everyone()].find((r) => Courts.isLord(r.p.id))!;
const has = (id: string) => s.fey.options(lord())!.find((o) => o.id === id);
const at = (hour: number) => {
  s.game.time = Math.floor(s.game.time / DAY) * DAY + hour * 3600;
  s.cast.setClock(s.game.time);
};
/** A ring beside the wanderer, of a court. */
const ring = (court: Court) => {
  const ll = s.travel.frame.toLL([(FX + 14.5) * 1.5, -(FY + 0.5) * 1.5]);
  C().d.rings = { t: { id: 't', by: 'Onson', court, lon: ll[0], lat: ll[1] } };
  s.fey.turn();
  const r = C().d.rings.t;
  s.game.px = r.laid!.x;
  s.game.py = r.laid!.y;
  return r;
};

console.log('the rings');
ok(!checkTemplates().length, checkTemplates().join('; ') || 'their work is whole');
{
  s.fey.turn();
  const n = Object.keys(C().d.rings).length;
  ok(n >= 0 && n <= 5, `${n} by the settlements here`);
  const r = ring('seelie');
  ok(!!r.laid && s.game.map.objectName(r.laid.x + 3, r.laid.y, null) === 'mushrooms' && s.game.map.passableAt(r.laid.x, r.laid.y, null), 'a ring, on the ground');
  s.game.refresh();
  s.fey.turn();
  ok(!!r.known && C().destinations().length === 1 && /ring of mushrooms/.test(last()), last());
  at(12);
  ok(!!C().actions(s.game.px, s.game.py)[0]?.why, C().actions(s.game.px, s.game.py)[0]?.why ?? '');
  s.fey.d.seelie = 30;
  ok(!C().actions(s.game.px, s.game.py)[0]?.why, 'a friend may come at noon');
  s.fey.d.seelie = 0;
  at(23);
  const sword = makeItem('sword');
  sword.loc = { at: 'hand', hand: 'right' } as never;
  s.player!.need(Inventory).d.items.push(sword);
  ok(/iron/.test(C().actions(s.game.px, s.game.py)[0]?.why ?? ''), 'and nobody with iron');
}

for (const court of COURTS) {
  console.log(`a village: ${court}`);
  s = await coldTown();
  const r = ring(court), g = s.game;
  at(23);
  const before = new Map<string, number>(), look = () => { for (let y = -14; y <= 14; y++) for (let x = -14; x <= 14; x++) before.set(`${x},${y}`, g.map.objectAt(r.laid!.x + x, r.laid!.y + y, null)); return before; };
  look();
  C().act('fey:step');
  const folk = [...s.people.everyone()].filter((x) => Courts.ofVillage(x.p.id) && x.present);
  ok(!!C().d.in && folk.length === 6 && folk.every((x) => s.fey.courtOf(x.p.id) === court) && !!lord(), `${last()} (${folk.map((x) => s.fey.kindOf(x.p.id)).join(', ')})`);
  ok(C().d.in!.tiles.length > 30, `${C().d.in!.tiles.length} things stand there`);
  s.advance(60);
  s.advance(60);
  ok([...s.people.everyone()].filter((x) => Courts.ofVillage(x.p.id)).length === 6 && !!C().d.in, 'and stay while one is there');
  const L = lord(), c = new Conversation(s, L), face = residentCard(L, s.people, g.time).portrait!;
  ok(!!face.lord && face.dark === (court === 'unseelie') && folk.filter((x) => residentCard(x, s.people, g.time).portrait!.lord).length === 1, 'a crown on the one of them');
  c.begin(0);
  const ids = c.options().map((o) => o.id);
  ok(['fe:work', 'fe:eat', 'fe:dance', 'fe:bargain'].every((x) => ids.includes(x)), c.lines[0].text);
  c.ask('fe:work');
  const offered = c.lines[c.lines.length - 1].text;
  ok(!/[{}]|undefined|NaN/.test(offered) && !!has('fe:do'), offered);
  c.ask('fe:do');
  ok(!!C().job() && !!has('fe:work')?.why, C().job()?.title ?? 'none');
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  ok(!!(await coldTown(save)).fey.courts.d.in, 'saved, in the middle of it');
  const t = g.time;
  c.ask('fe:eat');
  c.ask('fe:dance');
  ok(!has('fe:eat') && !has('fe:dance') && s.fey.d[court] >= 8, c.lines.slice(-1)[0].text);
  const d = C().d.in!.days;
  C().act('fey:out');
  const same = [...before].every(([k, v]) => { const [x, y] = k.split(',').map(Number); return g.map.objectAt(r.laid!.x + x, r.laid!.y + y, null) === v; });
  ok(d >= 4 && g.time - t >= d * DAY && g.time - t < (d + 1) * DAY && !C().d.in && ![...s.people.everyone()].some((x) => Courts.ofVillage(x.p.id)), last());
  ok(same && !s.state.dead && s.player!.need(Needs).d.hydrated > 60, 'the ground as it was, and the wanderer none the worse');
}

console.log('walked away from, and shut out');
{
  s = await coldTown();
  const r = ring('seelie');
  at(23);
  C().act('fey:step');
  s.game.px = r.laid!.x - 25;
  s.fey.turn();
  await new Promise((f) => setTimeout(f, 20));
  ok(!C().d.in && /hardly moved/.test(last(3)), last());
  s.game.px = r.laid!.x;
  s.fey.d.seelie = -40;
  const t = s.game.time;
  C().act('fey:step');
  ok(!C().d.in && s.game.time - t === DAY, last());
  s.fey.d.seelie = 70;
  C().act('fey:step');
  const o = s.fey.options(lord())!.filter((x) => x.id.startsWith('fe:boon'));
  ok(o.length > 2, o.map((x) => x.label).join(' / '));
  const said = s.fey.choose(lord(), o[0].id);
  ok(!/undefined|NaN/.test(said) && s.fey.d.deals.length === 1 && !s.fey.options(lord())!.some((x) => x.id.startsWith('fe:boon')), said);
  s.fey.d.seelie = 60;
  C().act('fey:out');
}

console.log('told the way');
{
  s = await coldTown();
  C().d.rings = { a: { id: 'a', by: 'Ashby', court: 'seelie', lon: s.travel.party()[0] + 0.05, lat: s.travel.party()[1] } };
  const p = s.fey.bring('fey:pixie:z', { x: FX, y: FY, z: null }, 1, 4)!;
  ok(!!s.fey.options(p)!.find((o) => o.id === 'fe:ring')?.why, 'not a stranger');
  s.fey.d.seelie = 20;
  const said = s.fey.choose(p, 'fe:ring');
  ok(!!C().d.rings.a.known || Object.values(C().d.rings).some((x) => x.known), said);
}

console.log('their work');
{
  for (const court of COURTS) for (const id of COURT_WORK[court]) {
    s = await coldTown();
    ring(court);
    at(23);
    C().act('fey:step');
    const L = lord(), [lon, lat] = s.travel.party(), here = s.quests.countryOf(s.quests.hereKey().key)!, to = here.towns[0];
    const q = s.quests.make(TEMPLATE_BY_ID.get(id)!, { ...s.quests.personRef(L, null), lon, lat }, here, 7, { lon, lat }, { roles: { to: { kind: 'site', id: to.id, name: to.name, siteId: to.id, siteName: to.name, lon: to.lon, lat: to.lat } } });
    if (!q) {
      ok(false, `${id}: not made`);
      continue;
    }
    if (/[{}]|undefined|NaN/.test(q.title + q.text)) ok(false, q.text);
    s.quests.take(q);
    const was = s.fey.d[court];
    q.state = 'active';
    C().done({ ...q, parts: [{ ...q.parts[0], outcome: 'warn' }, { ...q.parts[0], outcome: 'lie' }] });
    const lied = s.fey.d[court] - was;
    C().done({ ...q, parts: [{ ...q.parts[0], outcome: 'warn' }, { ...q.parts[0], outcome: 'lie:fail' }] });
    const caught = s.fey.d[court] - was - lied;
    s.fey.d[court] = 0;
    C().done(q);
    ok(lied === 6 && caught === -20 && s.fey.d[court] === 14 && !!has('fe:work')?.why, `${q.title}: ${q.text}`);
  }
}
console.log('taken, done, and told of');
for (const [id, court, ways] of [['fs_axe', 'seelie', ['talk']], ['fs_axe', 'seelie', ['warn', 'lie']], ['fu_name', 'unseelie', ['mislead']], ['fu_prank', 'unseelie', []], ['fs_cup', 'seelie', []]] as [string, Court, string[]][]) {
  s = await coldTown();
  const r = ring(court);
  at(23);
  C().act('fey:step');
  const L = lord(), [lon, lat] = s.travel.party(), here = s.quests.countryOf(s.quests.hereKey().key)!, to = here.towns[0];
  const q = s.quests.make(TEMPLATE_BY_ID.get(id)!, { ...s.quests.personRef(L, null), lon, lat }, here, 7, { lon, lat }, { roles: { to: { kind: 'site', id: to.id, name: to.name, siteId: to.id, siteName: to.name, lon: to.lon, lat: to.lat } } })!;
  for (const k of ['cutter', 'shouter', 'mark']) if (k in q.roles) q.roles[k] = { kind: 'person', id: 'x', name: 'miller', given: 'Hob', siteId: 'v1', siteName: 'Nether Wick', lon: 0, lat: 0 };
  s.quests.take(q);
  C().act('fey:out');
  for (let i = 0; i < 6 && q.beat && !['tell', 'lie', 'fetch'].includes(q.beat); i++) {
    const part = s.quests.current(q)!;
    s.quests.resolve(q, ways.find((w) => part.tasks.some((k) => (k.options ?? []).some((o) => o.id === w))) ?? '');
  }
  if (id === 'fs_cup') {
    const k = s.quests.current(q)!.tasks[0], it = makeItem('trinket', { name: k.plant!.name });
    it.quest = q.id;
    it.loc = { at: 'bag' } as never;
    s.player!.need(Inventory).d.items.push(it);
    k.item = it.uid;
    k.planted = true;
  }
  ok(['tell', 'lie', 'fetch'].includes(q.beat ?? ''), `${id}: ${q.beat}`);
  s.game.px = r.laid!.x;
  s.game.py = r.laid!.y;
  at(23.5);
  C().act('fey:step');
  const was = s.fey.d[court], c = new Conversation(s, lord());
  c.begin(0);
  const o = c.options().filter((x) => x.id.startsWith('q:') && !x.why), pick = o.find((x) => /chalk|Say/.test(x.label)) ?? o[0];
  if (pick) c.ask(pick.id);
  ok(!!pick && q.state === 'done' && s.fey.d[court] !== was, `${o.map((x) => x.label).join(' / ')} -> ${q.state}, ${was} to ${s.fey.d[court]}`);
}
{
  s = await coldTown();
  const T = s.testing;
  ok(/about you/.test(T.run('fey:hall:unseelie')) && !!C().d.in, last());
}
finish('The faeries\' villages');
