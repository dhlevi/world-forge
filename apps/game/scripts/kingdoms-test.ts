/**
 * How realms are ruled (docs/design/kingdoms.md; rules/realm.ts, game/war/rule.ts, game/story/crown.ts): rulers, and those who follow them; who holds each town; the
 * laws, and where they are felt; a realm of the wanderer's, with its governors; and a crown passing, whole or in two.
 */
import { Identity } from '../src/actors/components';
import { Inventory } from '../src/actors/items/inventory';
import { checkSave } from '../src/game/migrate';
import { readSave } from '../src/game/save';
import { before, succeed } from '../src/game/story/heirs';
import { GOODS } from '../src/actors/data/goods';
import * as K from '../src/rules/realm';
import type { PlaySession } from '../src/game/session';
import type { MarketNode, RealmNode, SiteInfo } from '../src/worker/protocol';
import { finish, flatSession, FX, FY, logText, ok, person, townAt } from './harness';
import { generateWorld } from '@worldforge/core/gen/world';
import { marketGraph } from '../src/worker/markets';
import { realmGraph } from '../src/worker/realms';

const DAY = 86400, YEAR = 365 * DAY, NAMES = ['Ashford', 'Onson', 'Birkby', 'Cole', 'Dunwick', 'Elmet'];
/** Two realms: the first of five towns, in a line, and a ruler; the second of one, and a council. */
async function land(seed = 0): Promise<PlaySession> {
  const s = await flatSession({ at: [FX + 300, FY], around: 4, sites: [townAt(FX, FY)], people: [person('Wat', 'soldier', [FX + 301, FY])] });
  const [lon, lat] = s.travel.frame.toLL([FX * 1.5, -FY * 1.5]);
  const node = (i: number, realm: number): MarketNode => ({ id: `c${i + 1}`, name: NAMES[i], tier: 'town', pop: i === 1 ? 9000 : 3000, lon: lon + (i - 1) * 0.3, lat, realm, cond: 60, f: GOODS.map(() => 1), food: 0, nb: [[i - 1, 25, 0, 0], [i + 1, 25, 0, 0]].filter(([x]) => x >= 0 && x < 6) }) as unknown as MarketNode;
  s.markets.setMarkets([0, 1, 2, 3, 4].map((i) => node(i, 1)).concat(node(5, 2)));
  const realm = (id: number, name: string, nb: number[], ruler?: RealmNode['ruler']): RealmNode => ({ id, name, lon, lat, people: 400000, wealth: id, culture: 0, clim: { warm: 18, cold: 4, precipSummer: 60, precipWinter: 60, windU: 0, windV: 0 }, nb, rel: {}, claims: [], coin: 'crowns', ...(ruler ? { ruler } : {}) });
  (s.realms as unknown as { harvest: () => number }).harvest = () => 1;
  s.realms.setRealms({ year: 1200, realms: [realm(1, 'Kingdom of Ash', [2], { styled: 'King Edric II', titles: ['King', 'Queen'], given: 'Edric', family: 'Holt', female: false, born: 1150 - seed, from: 1180, how: 'son of the last', elected: false }), realm(2, 'League of Birch', [1])], wars: [] });
  s.events.nextAt = 1e15;
  s.campaigns.run();
  return s;
}
const at = (s: PlaySession, id: string) => ((s.justice as unknown as { settlement: () => unknown }).settlement = () => ({ id, name: s.markets.at(id)!.name }));
const text = (s: PlaySession) => s.crown.sections().flatMap((x) => [x.title, ...x.lines, ...x.acts.map((a) => `[${a.label}${a.why ? `: ${a.why}` : ''}${a.says?.length ? ` (${a.says.join(' ')})` : ''}]`)]).join(' ');
const clean = (s: PlaySession, t = text(s)) => ok(!/undefined|NaN|[{}]/.test(t + logText(s)), t.slice(0, 1800));
/** The wanderer at the head of four of the five. */
async function crowned(n = 4): Promise<PlaySession> {
  const s = await land();
  s.player!.need(Inventory).earn(3000);
  ok(s.crown.begins(s.markets.at('c2')!, 4000), 'a realm');
  for (const id of ['c1', 'c3', 'c4'].slice(0, n - 1)) (s.campaigns as unknown as { hold: (m: MarketNode, r: number, d: number) => void }).hold(s.markets.at(id)!, s.crown.d!.realm, Math.floor(s.game.time / DAY));
  at(s, 'c2');
  return s;
}

console.log('a realm of the world');
{
  const s = await land(), R = s.rule, m = s.markets.at('c1')!;
  ok(R.ruler(1)?.name === 'King Edric II' && Math.round((s.game.time - R.ruler(1)!.born) / YEAR) >= 50 && R.ruler(2) === null, 'has the ruler that the atlas has; or a council');
  const g = R.governor(m)!, again = (R.import(R.export()), R.governor(m)!);
  ok(g.name === again.name && g.loyal === again.loyal && R.export() === undefined, `${m.name} is held by ${g.name}, the same each time, and it is not kept`);
  const t0 = s.game.time, who = new Set<string>();
  for (let y = 0; y < 40; y++) {
    s.game.time = t0 + y * YEAR;
    who.add(R.governor(m)!.name);
  }
  s.game.time = t0;
  ok(who.size >= 2 && who.size <= 8, `in forty years ${who.size} of them have held it`);
  clean(s, R.account('c1').join(' '));
  ok(R.changed(1) === null, 'and nothing has changed');
  // Laws, and where they are felt.
  const site = { id: 'c1', magic: { fire: 'feared', death: 'forbidden', life: 'embraced' } } as unknown as SiteInfo;
  ok(R.lawful(site) === site, 'where the law leaves it to the town, the town is as it was');
  R.enacts(1, 'magic', 'free');
  ok(Object.values(R.lawful(site)!.magic!).every((v) => v === 'embraced' || v === 'tolerated'), 'magic let be');
  R.enacts(1, 'magic', 'banned');
  R.enacts(1, 'faith', 'one');
  ok(R.lawful(site)!.magic!.fire === 'forbidden' && R.lawful(site)!.magic!.life === 'feared' && R.lawful(site)!.zealous === true, 'or forbidden; and one faith');
  s.game.hud.town = { id: 'c1', name: 'Ashford', tier: 'town' };
  const h0 = s.justice.harshness(), c0 = s.markets.condition(m);
  R.enacts(1, 'justice', 'harsh');
  ok(Math.abs(s.justice.harshness() / h0 - K.SENTENCE.harsh) < 1e-6, 'harsh courts');
  R.enacts(1, 'tax', 'light');
  s.game.time += DAY;
  const c1 = s.markets.condition(m);
  R.enacts(1, 'tax', 'hard');
  s.game.time += DAY;
  ok(s.markets.condition(m) < c1, `hard taxes, and the towns are the poorer (${c0}; light ${c1}, hard ${s.markets.condition(m)})`);
  clean(s, R.account('c1').join(' '));
  s.dispose();
}
{
  // Old, he dies; and another follows.
  const s = await land(60), R = s.rule, t0 = s.game.time;
  R.tick();
  for (let i = 0; i < 200 && R.ruler(1)!.given === 'Edric'; i++) {
    s.game.time += 30 * DAY;
    R.tick();
  }
  ok(R.ruler(1)!.given !== 'Edric' && s.game.time - t0 < 200 * 30 * DAY && /^(King|Queen) /.test(R.ruler(1)!.name), s.campaigns.d.news.map((n) => n.text).find((x) => /is dead/.test(x)) ?? 'no news');
  ok(!!R.changed(1), R.changed(1)!);
  clean(s, `${R.changed(1)} ${s.campaigns.d.news.map((n) => n.text).join(' ')}`);
  let two = 0, laws = 0;
  for (let i = 0; i < 60; i++) {
    const q = await land(), was = JSON.stringify(q.rule.laws(1));
    q.game.dice.state = i * 7919 + 1;
    q.rule.trial('dies');
    if (q.realms.info!.realms.length > 2) two++;
    else if (JSON.stringify(q.rule.laws(1)) !== was) laws++;
    q.dispose();
  }
  ok(two > 0 && two < 20 && laws > 3, `of sixty, ${two} came to two sides, and ${laws} changed a law`);
  const t = R.trial('two'), b = s.realms.info!.realms.at(-1)!;
  ok(/^the True/.test(b.name) && s.realms.atWar(1) && s.campaigns.townsOf(b.id).length > 0 && s.campaigns.townsOf(1).length > 0 && !!R.ruler(b.id), `${t} ${s.campaigns.name(b.id)}, under ${R.ruler(b.id)!.name}`);
  s.dispose();
}

console.log('one of the wanderer\'s own');
{
  const s = await crowned(), c = s.crown.d!, R = s.rule;
  ok(R.governor(s.markets.at('c2')!) === null && !!R.governor(s.markets.at('c1')!) && R.governor(s.markets.at('c1')!)!.loyal < 50, 'the town it is ruled from is one\'s own to hold; the others come with whoever held them');
  s.crown.act('crown:look:c1');
  clean(s);
  ok(R.ruler(c.realm)?.given === s.player!.need(Identity).d.given, 'and the wanderer is its ruler, as any realm has one');
  const g = R.governor(s.markets.at('c1')!)!;
  // The books.
  Object.assign(g, { v: { ...g.v, honesty: -60, gain: 60 }, loyal: 60 });
  const b = s.crown.act('crown:books:c1');
  ok(g.seen!.share > 0.2 && g.loyal < 60, b);
  ok(/mice/.test(text(s)), text(s).match(/When the books.{0,150}/)?.[0] ?? '');
  const p = s.crown.act('crown:back:c1');
  ok(g.warned === true, p);
  const l0 = g.loyal;
  ok(!!s.crown.act('crown:gift:c1') && g.loyal > l0, 'a gift');
  // Somebody else.
  const set = s.crown.sections().flatMap((x) => x.acts).find((x) => x.id.startsWith('crown:set:c1|local'))!, t = s.crown.act(set.id);
  ok(R.governor(s.markets.at('c1')!)!.id === set.id.split('|')[1], `${set.label}: ${t}`);
  // One's own: a companion, and a child.
  s.people.opinions.add('Wat', 'Wat Holt', 'likes you', 60, s.game.time, 900);
  s.company.brings(s.people.person('Wat')!);
  Object.assign(s.company.list[0], { sort: 'friend' });
  s.children.trial('child');
  const kid = s.children.list[0];
  Object.assign(kid, { born: s.game.time - 20 * YEAR, bond: 80, care: { how: 'grown', since: 0 }, learn: { stewardship: 30 } });
  s.crown.act('crown:look:c3');
  const of = (id: string) => s.crown.sections().flatMap((x) => x.acts).find((x) => x.id.endsWith(`|${id}`));
  ok(!!of('Wat') && !!of(kid.id), `it can be given to ${of('Wat')?.label}; or ${of(kid.id)?.label}`);
  const w = s.crown.act(of('Wat')!.id);
  ok(R.holds('Wat') === 'c3' && !s.company.has('Wat'), w);
  s.crown.act('crown:look:c4');
  ok(!of('Wat') && !!s.crown.act(of(kid.id)!.id) && R.governor(s.markets.at('c4')!)!.kin === 'child', 'and the one who has a town is not to be given another');
  clean(s);
  // Laws.
  const law = s.crown.sections().flatMap((x) => x.acts).find((x) => x.id === 'crown:law:justice:mild')!;
  ok(!!law.says?.length && law.sure === true, `${law.label}: ${law.says!.join(' ')}`);
  const m0 = { ...R.governor(s.markets.at('c4')!)! };
  m0.v = { ...m0.v, mercy: 90 };
  Object.assign(R.governor(s.markets.at('c4')!)!, { v: m0.v });
  ok(/hangman/.test(s.crown.act(law.id)) && R.governor(s.markets.at('c4')!)!.loyal > m0.loyal && s.crown.laws().justice === 'mild', 'cried, and liked by those who like it');
  s.crown.act('crown:law:tax:hard');
  ok(s.crown.laws().tax === 'hard', 'taxes too');
  // Weeks going by: one who is not true goes over.
  for (const a of ['c1', 'c3', 'c4']) c.temper[a] = 10;
  Object.assign(R.governor(s.markets.at('c1')!)!, { loyal: 3, v: { honesty: 0, mercy: 0, law: 0, loyalty: -90, faith: 0, glory: 0, gain: 0 } });
  for (let i = 0; i < 60 && s.markets.at('c1')!.realm === c.realm; i++) {
    R.governor(s.markets.at('c1')!)!.loyal = 3;
    s.game.time += 7 * DAY;
    for (const a of ['c1', 'c2', 'c3', 'c4']) if (c.temper[a] !== undefined) c.temper[a] = 10;
    s.crown.tick();
  }
  ok(s.markets.at('c1')!.realm === 1 && !!s.crown.d && /opened the gates/.test(logText(s)), logText(s).match(/\S+ \S+ has opened the gates.{0,120}/)?.[0] ?? 'stayed');
  // Saved.
  const sv = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(sv);
  ok(!!sv.rule.gov.c3 && sv.rule.by[c.realm].laws.tax === 'hard', 'and it is saved');
  // An older one.
  s.rule.import(undefined);
  s.crown.import({ ...sv.crown, seat: undefined, tax: 'light' });
  ok(s.crown.laws().tax === 'light' && s.crown.d!.seat === 'c2' && s.crown.d!.tax === undefined, 'one from before is read');
  s.dispose();
}

console.log('a crown passing');
for (const way of ['whole', 'two', 'apart']) {
  const s = await crowned(), c = s.crown.d!;
  s.children.trial('child');
  s.children.trial('child');
  const [a, b] = s.children.list;
  Object.assign(a, { born: s.game.time - 22 * YEAR, given: 'Ada', id: 'child:a', bond: 80, care: { how: 'grown', since: 0 } });
  Object.assign(b, { born: s.game.time - 20 * YEAR, given: 'Bo', id: 'child:b', bond: way === 'two' ? 5 : 80, care: { how: 'grown', since: 0 } });
  s.children.d.heir = 'child:a';
  for (const id of ['c1', 'c3', 'c4']) s.rule.governor(s.markets.at(id)!)!.loyal = way === 'whole' ? 95 : 20;
  if (way === 'whole') c.since = s.game.time - 30 * YEAR;
  const k = s.rule.risk(a, true, false), line = s.kin.handing()!.lines.join(' ');
  ok(way === 'whole' ? k.x < 0.15 : k.x > 0.4, `${way}: ${(k.x * 100).toFixed(0)} in the hundred. ${line}`);
  ok(!/undefined|NaN|[{}]/.test(line), 'in words');
  // (As it falls out: the days tried until it goes as it is meant to.)
  const R = s.rule as unknown as { rnd: (key: string) => () => number }, rnd = R.rnd.bind(s.rule);
  R.rnd = (key) => (key.startsWith('passes') ? () => 0.15 : rnd(key));
  const f = readSave(JSON.stringify(succeed(s, a, { how: 'retired', was: before(s), years: [] }))), told = f.kin!.years!.at(-1)!;
  ok(way === 'whole' ? /took their hats off/.test(told) : way === 'two' ? /two of them/.test(told) : /did not/.test(told), told);
  ok(!!f.crown && f.crown.realm === c.realm && f.crown.line === true && s.markets.at('c2')!.realm === c.realm, 'the heir has the crown, and the town it is ruled from');
  if (way === 'two') {
    const r = s.realms.info!.realms.at(-1)!;
    ok(/^the True Kingdom of Onson/.test(r.name) && s.rule.ruler(r.id)?.given === 'Bo' && s.realms.kind(c.realm, r.id) === 'war', `${r.name}, under ${s.rule.ruler(r.id)?.name}`);
  }
  const t = await flatSession({ at: [FX + 300, FY], around: 4, save: f });
  t.markets.setMarkets(s.markets.nodes!.map((m, i) => ({ ...m, realm: i < 5 ? 1 : 2 })));
  t.realms.setRealms({ year: 1200, realms: s.realms.info!.realms.filter((x) => x.id < 10), wars: [] });
  t.game.updateHud();
  t.campaigns.run();
  ok(t.rule.ruler(c.realm)?.given === 'Ada' && t.campaigns.townsOf(c.realm).length === s.campaigns.townsOf(c.realm).length, `taken up again, it is ${t.rule.ruler(c.realm)?.name}'s, with ${t.campaigns.townsOf(c.realm).length} of its four towns`);
  clean(t);
  t.dispose();
  s.dispose();
}
{
  // With nobody to follow, and another life begun.
  const s = await crowned();
  s.state.dead = { name: 'Old', cause: 'a test', at: s.game.time };
  for (const id of ['c1', 'c3', 'c4']) s.rule.governor(s.markets.at(id)!);
  const h = readSave(JSON.stringify(s.snapshot())), realm = s.crown.d!.realm;
  const { Actor } = await import('../src/actors/actor');
  const t = await flatSession({ at: [FX + 300, FY], around: 4, save: null, character: Actor.fromJSON(h.character!), heritage: h });
  t.markets.setMarkets(s.markets.nodes!.map((m, i) => ({ ...m, realm: i < 5 ? 1 : 2 })));
  t.realms.setRealms({ year: 1200, realms: s.realms.info!.realms.filter((x) => x.id < 10), wars: [] });
  t.campaigns.run();
  t.rule.tick();
  ok(!t.crown.d && !!t.rule.ruler(realm) && t.campaigns.townsOf(realm).length >= 1, t.campaigns.d.news.map((n) => n.text).pop() ?? 'nothing said');
  t.dispose();
  s.dispose();
}

console.log('a whole world');
{
  const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {}), c0 = Date.now(), info = realmGraph(w), nodes = marketGraph(w), rs = info.realms.filter((r) => r.ruler);
  ok(rs.length > info.realms.length * 0.5 && rs.every((r) => r.ruler!.born < info.year && r.ruler!.from <= info.year && r.ruler!.given && r.ruler!.titles.every(Boolean)), `${rs.length} of ${info.realms.length} realms have a ruler: ${rs.slice(0, 4).map((r) => `${r.ruler!.styled}, ${info.year - r.ruler!.born}`).join('; ')} (${Date.now() - c0} ms)`);
  const s = await flatSession({ at: [FX, FY] });
  s.markets.setMarkets(nodes);
  s.realms.setRealms(info);
  s.campaigns.ready();
  const n0 = info.realms.length, t0 = Date.now(), R = s.rule;
  R.tick();
  for (let i = 0; i < 120; i++) {
    s.game.time += 30 * DAY;
    R.tick();
  }
  const two = info.realms.length - n0, ch = Object.values(R.d.by).filter((k) => k.who).length;
  ok(ch > 40 && two > 0 && two < 60, `in ten years ${ch} have been followed by another, and ${two} times there were two (${Date.now() - t0} ms; ${Math.round(JSON.stringify(R.export()).length / 1024)} KB)`);
  console.log(`       ${s.campaigns.d.news.slice(-4).map((n) => n.text).join('\n       ')}`);
  const hard = nodes.slice(0, 3000).map((m) => R.laws(m.realm).tax);
  ok(['light', 'fair', 'hard'].every((k) => hard.includes(k as never)), 'some tax lightly, and some do not');
  ok(s.campaigns.d.news.every((x) => !/undefined|NaN/.test(x.text)), 'and the news of it reads as news');
  s.dispose();
}
finish('kingdoms');
