/**
 * A settlement grown up about a homestead (docs/design/settlements.md; rules/village.ts, game/home/village.ts, worker/land.ts): what the land gives
 * and keeps; households coming of themselves, and going; what they build, and who keeps it; the box; a wall voted on; a temple; the realm's claim;
 * leading it, and not; and saving.
 */
import '../src/actors/cast';
import { generateWorld } from '@worldforge/core/gen/world';
import { LocalWorld } from '@worldforge/core/local/chunk';
import { objectId } from '@worldforge/core/local/tiles';
import { Skills } from '../src/actors/components';
import { Inventory } from '../src/actors/items/inventory';
import type { PlaySession } from '../src/game/session';
import { exportParts, importParts } from '../src/game/session-parts';
import * as V from '../src/rules/village';
import { landGives } from '../src/worker/land';
import type { Homeland } from '../src/worker/requests';
import { finish, flatSession, FX, FY, logText, ok } from './harness';

const DAY = 86400, [X, Y] = [FX + 20, FY];
import { GOODS, GOOD as GOOD_AT, NG } from '../src/actors/data/goods';
import type { MarketNode, RealmNode } from '../src/worker/protocol';
import { tradeDays } from '../src/worker/trade';
import { writeFileSync } from 'node:fs';
import { townAt } from '../src/game/camping/camp';
import { WalkGrid } from '../src/game/travel/streets';
import { GROUND_TILES } from '@worldforge/core/local/tiles';
console.log('the land');
ok(Object.values(V.WORKS).every((w) => w.things.every(([x, y, n]) => objectId(n) !== undefined && x > 0 && y > 0 && x < w.size[0] - 1 && y < w.size[1] - 1)), 'everything in every building is something, and within its walls');
ok(Object.values(V.WORKS).every((w) => !w.things.some(([x, y]) => x === w.size[0] >> 1 && y >= 2 && y === w.size[1] - 2)), 'and not in the doorway');
const BARE: V.Gives = { field: 0.02, graze: 0.3, wood: 0, water: 0, stone: 0.5, ore: 'silver' }, GOOD: V.Gives = { field: 0.8, graze: 0.6, wood: 0.5, water: 0.2, stone: 0.05, ore: null };
ok(V.fed(BARE, []) < 7 && V.fed(GOOD, []) > 18 && V.worked(BARE, ['mine']) > V.worked(BARE, []), `bare hills feed ${V.fed(BARE, [])}, and good land ${V.fed(GOOD, [])}`);
{
  const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {}), seen: V.Gives[] = [];
  for (const town of w.settlements.filter((s) => s.tier !== 'village').slice(0, 14)) {
    const l = new LocalWorld(w, town);
    for (const [x, y] of [[0, 0], [6000, 3000]]) seen.push(landGives(l, x, y));
  }
  const keeps = seen.map((g) => Math.min(V.fed(g, []), V.worked(g, [])));
  ok(seen.every((g) => [g.field, g.graze, g.wood, g.water, g.stone].every((v) => v >= 0 && v <= 1)) && Math.max(...keeps) >= 10 && Math.min(...keeps) < Math.max(...keeps) - 3, `of a world's country, ${keeps.sort((a, b) => a - b).join(', ')} households; ${seen.filter((g) => g.ore).length} in ${seen.length} have something in the rock`);
  ok(JSON.stringify(landGives(new LocalWorld(w, w.settlements[0]), 50, 50)) === JSON.stringify(landGives(new LocalWorld(w, w.settlements[0]), 50, 50)), 'the same each time');
}

const LAND: Homeland = { near: { id: 'v1', name: 'Aldwick', km: 2 }, town: { id: 'c1', name: 'Onson', km: 9 }, roadKm: 0.3, realm: { id: 'k1', name: 'Ostmark' }, region: { id: 'r1', name: 'Eastfold' }, culture: 0, gives: GOOD, faith: 'the Old Way' };
async function play(land = LAND): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], around: 7, world: { request: (async (k: string) => (k === 'homeland' ? land : k === 'steadsAvoid' ? true : null)) as never } });
  s.game.time = Math.floor(s.game.time / DAY) * DAY + 10 * 3600;
  s.game.camps.list = [];
  s.homesteads.stake(X, Y);
  s.game.isVisible = (x, y) => Math.hypot(x - s.game.px, y - s.game.py) <= 20;
  s.events.nextAt = 1e12;
  s.homeWorld.tick(s.game.time);
  await new Promise((r) => setTimeout(r, 2));
  s.homeWorld.tick(s.game.time);
  s.player!.need(Inventory).earn(5000);
  return s;
}
const home = (s: PlaySession) => s.homesteads.list[0];
const say = (s: PlaySession, id: string) => s.village.act(home(s), id);
const acts = (s: PlaySession) => s.village.sections(home(s)).flatMap((x) => x.acts);
const text = (s: PlaySession) => s.village.sections(home(s)).flatMap((x) => [x.title, ...x.lines, ...x.acts.map((a) => `[${a.label}${a.why ? `: ${a.why}` : ''}]`)]).join(' ');
const clean = (s: PlaySession) => ok(!/undefined|NaN|[{}]/.test(text(s)), text(s).slice(0, 1100));
const settle = (s: PlaySession, n: number) => {
  for (let i = 0; i < n; i++) s.village.of(home(s)).waiting.push(5000 + i * 7919 + s.neighbours.list.length * 31);
  s.village.tick();
  for (const x of s.neighbours.list) x.came = Math.min(x.came, s.game.time - 50 * DAY);
  s.neighbours.tick(s.game.time);
};
const days = (s: PlaySession, n: number, here = true) => {
  const px = s.game.px;
  if (!here) s.game.px = X + 1200;
  for (let i = 0; i < n; i++) {
    s.game.time += DAY;
    s.homeWorld.tick(s.game.time);
    if (here) s.hamlet.tick(s.game.time);
    s.village.tick();
    s.neighbours.tick(s.game.time);
  }
  s.game.px = px;
};

console.log('growing');
{
  const s = await play();
  settle(s, 4);
  const v = s.village.of(home(s));
  ok(s.neighbours.of(home(s).id).length === 4 && s.village.room(home(s)) === V.DRY, 'four households, and room for three more without a well');
  clean(s);
  v.doors = 'open';
  v.box = 300;
  days(s, 420);
  const n = s.neighbours.of(home(s).id).length;
  ok(n > 7 && s.hamlet.has(home(s).id, 'well'), `left to themselves for fourteen months, with the door open: ${n} households, and a well dug`);
  ok(s.village.up(home(s)).length > 0, `and ${s.village.up(home(s)).join(', ')} built, out of the box`);
  const names = s.hud.log.map((l) => l.text).filter((t) => /They are building|new people|is done/.test(t));
  ok(names.length > 2, names.slice(0, 4).join(' | '));
  days(s, 1100);
  const most = s.neighbours.of(home(s).id).length;
  ok(most <= s.village.keeps(home(s)) && most <= V.MOST, `and no more than the land will keep (${most} of ${s.village.keeps(home(s))})`);
  const k = s.neighbours.people().filter((p) => /smith|alewife|fisher|sawyer|trader|herbalist/.test(p.trade));
  ok(k.length > 0 && new Set(k.map((p) => p.id)).size === k.length, `and somebody keeps each: ${k.map((p) => `${p.given}, ${p.trade}`).join('; ')}`);
  const w = Object.values(v.works).find((q) => q.who && q.set)!, p = k.find((q) => q.id === w.who);
  ok(!p || p.plan.some((q) => q.act === 'work' && Math.abs(q.at!.x - w.x) < 9 && Math.abs(q.at!.y - w.y) < 7), 'and is at it by day');
  ok(s.game.sites.some((x) => x.id === `own:${home(s).id}` && /village|town/.test(x.tier)) && v.village === true, 'a village, with a name on the map');
  clean(s);
  const d = JSON.parse(JSON.stringify(exportParts(s))), box = v.box;
  importParts(s, d);
  ok(s.village.of(home(s)).box === box && s.neighbours.of(home(s).id).length === most, 'saved and loaded');
  s.dispose();
}
{
  const s = await play({ ...LAND, gives: BARE });
  settle(s, 4);
  const v = s.village.of(home(s));
  v.doors = 'open';
  days(s, 300);
  const n = s.neighbours.of(home(s).id).length;
  ok(n <= s.village.room(home(s)) + 1 && n < 9, `in bare hills it stays small (${n})`);
  settle(s, 6);
  const was = s.neighbours.of(home(s).id).length;
  days(s, 200);
  ok(s.neighbours.of(home(s).id).length < was && /have gone/.test(logText(s)), `and too many, some go (${was} to ${s.neighbours.of(home(s).id).length})`);
  s.dispose();
}

console.log('having things built');
{
  const s = await play(), v = s.village.of(home(s)), inv = s.player!.need(Inventory);
  settle(s, 6);
  const c0 = inv.money(), t = s.village.act(home(s), 'vl:build:smithy', X + 40, Y);
  ok(inv.money() === c0 - V.WORKS.smithy.cost && !!v.works.smithy, t);
  ok(!!acts(s).find((a) => a.id === 'vl:build:mine')?.why, 'no mine where there is nothing to dig');
  const was = v.works.smithy!.done;
  ok(/four hours/.test(say(s, 'vl:help:smithy')) && v.works.smithy!.done < was, 'worked on with them, it is the sooner done');
  days(s, 15);
  const w = v.works.smithy!;
  ok(!!w.set && s.game.map.objectName(w.x + 1, w.y + 1, null) === 'forge' && s.game.map.objectName(w.x + 3, w.y + 4, null) === 'door' && s.game.map.roofs.has(`village:${home(s).id}:smithy`), 'it stands, with its forge, its door and its roof');
  ok(Math.hypot(w.x - X - 40, w.y - Y) < 45, 'near where it was asked for');
  ok(s.game.map.passableAt(w.x + 3, w.y + 3, null), 'and can be walked into');
  v.wall = { done: 1e15 };
  say(s, 'vl:dues:hard');
  const likes = v.likes;
  v.raids = 0;
  days(s, 90);
  ok(v.likes < likes && v.box > 100, `hard dues fill the box (${Math.round(v.box)}), and are disliked (${Math.round(likes)} to ${Math.round(v.likes)})`);
  const c1 = inv.money();
  say(s, 'vl:take');
  ok(inv.money() === c1 + 100, 'the box can be taken from');
  s.dispose();
}

console.log('what is decided');
{
  const s = await play(), v = s.village.of(home(s));
  settle(s, 7);
  v.raids = 5;
  s.village.trial('wall');
  s.player!.get(Skills)!.d100 = () => 2;
  ok(/barrel/.test(say(s, 'vl:wall:for')), 'the wanderer speaks for a wall');
  clean(s);
  days(s, 6);
  ok(!!v.wall && /voted for the wall/.test(logText(s)), s.hud.log.map((l) => l.text).filter((l) => /voted/.test(l)).pop() ?? '');
  v.wall!.done = s.game.time;
  s.village.tick();
  let stakes = 0;
  const R = v.wall!.up!;
  for (let k = -R; k <= R; k++) for (const [x, y] of [[X + k, Y - R], [X + k, Y + R], [X - R, Y + k], [X + R, Y + k]]) if (s.game.map.objectName(x, y, null) === 'palisade') stakes++;
  ok(stakes > R * 4 && s.game.map.passableAt(X, Y - R, null) && s.village.walled(home(s)), `a wall of ${stakes} stakes, and a way in at each side`);
  s.village.trial('temple');
  ok(/forgiveness/.test(say(s, 'vl:temple:no')) && !v.works.temple, 'a priest sent on');
  s.village.trial('temple');
  say(s, 'vl:temple:yes');
  v.works.temple!.done = s.game.time;
  s.village.tick();
  ok(!!v.works.temple!.set && s.village.people()[0]?.trade === 'priest' && s.village.people()[0].faith === 'the Old Way', 'and one let stay, by a temple of their own');
  s.dispose();
}

console.log('whose it is');
for (const how of ['swear', 'pay', 'no'] as const) {
  const s = await play(), v = s.village.of(home(s));
  settle(s, 8);
  days(s, 1);
  v.box = 800;
  ok(v.matters.some((m) => m.kind === 'claim') || how !== 'swear', 'at eight households the realm asks');
  const t = say(s, `vl:claim:${how}`);
  ok(v.realm?.how === { swear: 'sworn', pay: 'free', no: 'refused' }[how], t);
  if (how === 'swear') ok(/Reeve of/.test(s.village.title() ?? ''), s.village.title() ?? '');
  if (how === 'no') {
    v.realm!.men = 0;
    s.game.time = Math.floor(s.game.time / DAY) * DAY + 10 * 3600;
    s.village.tick();
    const men = [...s.people.everyone()].filter((r) => r.p.homeId === 'war:claim');
    ok(men.length >= 3 && men.every((r) => r.fight?.intent === 'arrest'), s.hud.log.map((l) => l.text).filter((l) => /In the name/.test(l)).pop() ?? 'nobody came');
    for (let i = 0; i < V.CLAIM.beaten; i++) {
      for (const r of [...s.people.everyone()]) if (r.p.homeId === 'war:claim') s.people.drop(r);
      v.realm!.here = true;
      s.village.tick();
    }
    ok(v.realm!.how as string === 'own', 'beaten off twice, it is nobody\'s but theirs');
    v.realm = { how: 'refused', men: 0, here: true };
    s.village.taken();
    ok(v.realm.how as string === 'sworn', 'and, had the wanderer been taken, it would have been the realm\'s');
  }
  s.dispose();
}

console.log('leading it, or not');
{
  const s = await play(), v = s.village.of(home(s));
  settle(s, 6);
  const t = say(s, 'vl:down');
  ok(!!v.led && !acts(s).some((a) => /dues|take/.test(a.id)) && s.homesteads.list.length === 1, t);
  clean(s);
  days(s, 31);
  s.player!.get(Skills)!.d100 = () => 2;
  const b = say(s, 'vl:back');
  ok(!v.led, b);
  days(s, V.FORGOTTEN + 5, false);
  ok(!!v.led, `and away for ${V.FORGOTTEN} days, they choose somebody else: ${v.led?.name}`);
  days(s, 1);
  ok(/matter of a pig/.test(logText(s)), 'which is told on coming home');
  const n = s.neighbours.of(home(s).id).length;
  days(s, 300, false);
  ok(v.waiting.length + s.neighbours.of(home(s).id).length > n || n >= s.village.room(home(s)), 'and it goes on growing without them');
  s.dispose();
}
console.log('a name, and streets');
{
  const s = await play(), v = s.village.of(home(s));
  settle(s, 4);
  const names = acts(s).filter((a) => a.id.startsWith('vl:name:'));
  ok(names.length === 5 && acts(s).some((a) => a.id === 'vl:name' && !!a.ask), `they would call it ${names.map((a) => a.label).join(', ')}; or something else`);
  const t = say(s, 'vl:name:Dry  Bottom<b>');
  ok(v.name === 'Dry Bottomb' && s.village.name(home(s)) === 'Dry Bottomb', t);
  say(s, names[0].id);
  ok(v.name === names[0].label, `or theirs: ${v.name}`);
  ok(!!acts(s).find((a) => a.id === 'vl:street:ew')?.why, 'no street across one\'s own homestead');
  const px = s.game.px, py = s.game.py;
  Object.assign(s.game, { px: X + 10, py: Y + 42 });
  ok(/main street/.test(s.village.act(home(s), 'vl:street:ew')), 'the main street, where the wanderer stands');
  const on = (x: number, y: number) => GROUND_TILES[s.game.map.groundAt(x, y, null)].name;
  ok(on(X + 10, Y + 42) === 'road' && on(X - 25, Y + 43) === 'road' && on(X + 10, Y + 46) !== 'road', 'trodden from end to end');
  Object.assign(s.game, { px: X + 58, py: Y + 10 });
  s.village.act(home(s), 'vl:street:ns');
  Object.assign(s.game, { px, py });
  for (let i = 0; i < 9; i++) settle(s, 1);
  const cot = s.neighbours.of(home(s).id).filter((n) => n.site.kind === 'cottage');
  ok(cot.length >= 2 && cot.every((n) => Math.abs(n.site.y - Y - 42) === 9 || Math.abs(Math.abs(n.site.x - X - 58) - 6) === 0), `${cot.length} houses on them, in line`);
  const c = cot.find((n) => n.built), p = c && s.neighbours.plan(c);
  ok(!p || (Math.abs(p.house.door[1] - c.site.y) === 3 && p.beds.length > 0 && p.yard.length > 0), 'each with its door, its beds and its yard');
  const q = cot.find((n) => Math.abs(n.site.y - Y - 42) === 9), pq = q && s.neighbours.plan(q);
  ok(!pq || Math.sign(pq.house.door[1] - q.site.y) === Math.sign(Y + 42 - q.site.y), 'and the door to the street');
  s.village.act(home(s), 'vl:build:smithy', X + 10, Y + 42);
  v.works.smithy!.done = s.game.time;
  s.village.tick();
  const w = v.works.smithy!;
  ok(!!w.set && w.y + V.WORKS.smithy.size[1] === Y + 41, 'trade fronts on the main street');
  clean(s);
  s.dispose();
}

console.log('a market among the others');
const node = (id: string, lon: number, lat: number, f: Partial<Record<string, number>>, realm = 1): MarketNode => ({ id, name: { c1: 'Onson', c2: 'Farley', c3: 'Nowhere' }[id]!, tier: 'town', pop: 3000, lon, lat, realm, cond: 55, f: Array.from({ length: NG }, (_, k) => f[GOODS[k].id] ?? 1), food: 1, nb: [] });
async function trading() {
  const s = await play(), h = home(s), [lon, lat] = s.homesteads.lonLat(h), v = s.village.of(h);
  const towns = [node('c1', lon + 0.08, lat, { grain: 0.8, timber: 0.8, wool: 0.9 }), node('c2', lon - 0.15, lat, { iron: 0.7 }), node('c3', lon + 9, lat, {})];
  towns[0].nb = [[1, 20, 0, 0], [2, 800, 0, 0]];
  towns[1].nb = [[0, 20, 0, 0]];
  towns[2].nb = [[0, 800, 0, 0]];
  s.markets.setMarkets(towns);
  settle(s, 12);
  for (const id of ['market', 'sawpit', 'smithy'] as const) v.works[id] = { x: X, y: Y, done: s.game.time };
  s.village.tick();
  return { s, h, v, M: s.markets };
}
{
  const { s, h, v, M } = await trading(), day = () => {
    s.game.time += DAY;
    s.homeWorld.tick(s.game.time);
    M.run();
  };
  const k = GOOD_AT.get('timber')!, was = M.goodFactor(M.at('c1')!, k), c0 = M.condition(M.at('c1')!);
  v.dues = 'light';
  day();
  const m = M.at(`own:${h.id}`)!;
  ok(M.indexOf(m.id) === 3 && m.mine === true && m.nb.length === 2 && M.at('c1')!.nb.some(([i]) => i === 3) && !M.at('c3')!.nb.some(([i]) => i === 3), `its market is one of the world's, with ways to ${m.nb.map(([i]) => M.nodes![i].name).join(' and ')}`);
  ok(M.goodFactor(m, k) < was, 'what it makes is cheap in it');
  for (let i = 0; i < 40; i++) day();
  console.log(`       ${['grain', 'cattle', 'wool', 'timber', 'tools'].map((g) => `${g} ${M.goodFactor(m, GOOD_AT.get(g)!).toFixed(2)} here, ${M.goodFactor(M.at('c1')!, GOOD_AT.get(g)!).toFixed(2)} in Onson`).join('; ')}`);
  ok(M.goodFactor(M.at('c1')!, k) < was * 0.93, `and grows cheaper in the towns about (${was.toFixed(2)} to ${M.goodFactor(M.at('c1')!, k).toFixed(2)})`);
  ok(Math.abs(M.goodFactor(M.at('c3')!, k) - 1) < 0.02, 'but not far away');
  const o = s.village.outdoes(h, M.at('c1')!);
  ok(o > 2 && M.condition(M.at('c1')!) < c0 && /sells for less/.test(M.summary(M.at('c1')!)), `a town that lived by the same is the poorer (${c0} to ${M.condition(M.at('c1')!)})`);
  ok(M.nearestTown(m.lon, m.lat)?.id === 'c1', 'a village\'s market is not yet the town of the country');
  ok(/brings in some/.test(text(s)), text(s).match(/The market .{0,260}/)?.[0] ?? '');
  clean(s);
  // The worker reckons it as the game does.
  const snap = M.tradeSnapshot(1), before = M.stock(M.at('c1')!, k), d = tradeDays(M.nodes!.slice(0, 3).map((x) => ({ ...x, nb: x.nb.filter(([i]) => i < 3) })), snap);
  ok(snap.added?.length === 1 && d.some(([i]) => i === 0 || i === 3) && Number.isFinite(before), 'and the worker knows of it');
  // Talk of prices.
  s.village.trial('rival');
  const made = s.village.outdoes(h, M.at('c1')!), t = say(s, 'vl:rival:pact');
  ok(v.trade?.how === 'pact' && s.village.outdoes(h, M.at('c1')!) < made, t);
  // Saved, and put back.
  const save = JSON.parse(JSON.stringify(M.export()));
  const u = await play();
  u.markets.import(save);
  const [a, b, c] = M.nodes!;
  u.markets.setMarkets([a, b, c].map((x) => ({ ...x, nb: x.nb.filter(([i]) => i < 3) })));
  ok(u.markets.indexOf(m.id) === 3 && u.markets.at(m.id)!.nb.length === 2, 'saved, and put back among them');
  u.dispose();
  s.dispose();
}
{
  // A town: armies know of it; taken, and sacked.
  const { s, h, v, M } = await trading(), day = () => {
    s.game.time += DAY;
    s.homeWorld.tick(s.game.time);
  };
  const realm = (id: number): RealmNode => ({ id, name: `Kingdom of ${id}`, lon: 0, lat: 0, people: 1e5, wealth: 1, koppen: 0, nb: [], rel: {}, claims: [] }) as never;
  s.realms.setRealms?.({ realms: [realm(1), realm(2)], wars: [] } as never);
  v.town = true;
  day();
  const m = M.at(`own:${h.id}`)!;
  ok(m.tier === 'town' && m.realm === 1 && M.nearestTown(m.lon, m.lat)?.id === m.id, 'as a town it is one of the realm\'s');
  M.hold(m.id, 2);
  day();
  ok(v.market!.realm === 2 && v.realm?.how === 'sworn' && M.at(m.id)!.realm === 2, 'taken by another realm, it is theirs');
  const n = s.neighbours.of(h.id).length, up = s.village.up(h).length;
  s.campaigns.d.sacked[m.id] = s.game.time;
  v.box = 500;
  day();
  s.village.tick();
  ok(s.neighbours.of(h.id).length < n && v.box < 200 && s.village.up(h).length <= up && /has been sacked/.test(logText(s)), s.hud.log.map((l) => l.text).filter((l) => /sacked/.test(l)).pop() ?? 'nothing said');
  v.realm = { how: 'own' };
  day();
  ok(M.at(m.id)!.realm === -1, 'and belonging to nobody, it is no realm\'s');
  s.dispose();
}
{
  const s = await play();
  settle(s, 3);
  const t = s.village.trial('town');
  for (const [i, n] of s.neighbours.list.entries()) n.built = i % 9 === 8 ? 0 : 2;
  s.village.of(home(s)).walled = 1;
  s.village.of(home(s)).wall = { done: 0, up: 100 };
  s.village.tick();
  // The view that other towns have.
  const id = s.village.marketId(home(s)), site = (await s.askSite(id)).site!, plan = s.village.plans.plan(id)!, kinds = (k: string) => site.places.filter((p) => p.kind === k).length;
  ok(site.tier === 'town' && kinds('market') === 1 && kinds('inn') === 1 && kinds('tavern') === 1 && kinds('gate') === 4 && kinds('home') === s.neighbours.of(home(s).id).length + 1 && new Set(site.places.map((p) => p.id)).size === site.places.length, `its plan: ${site.places.slice(0, 16).map((p) => p.name).join(', ')}...`);
  ok(!/undefined|NaN/.test(JSON.stringify(site.places)) && site.places.every((p) => p.about && Math.abs(p.lon - site.lon) < 0.01), 'each somewhere, and something');
  const grid = new WalkGrid(site.walk!, site), inn = site.places.find((p) => p.kind === 'inn')!, far = site.places.find((p) => p.kind === 'gate')!, m = grid.from([far.lon, far.lat])!.metresTo([inn.lon, inn.lat]);
  ok(m !== null && m > 50 && m < 500, `and one can walk from ${far.name.toLowerCase()} to the inn (${m?.toFixed(0)} m)`);
  ok(plan.shapes.some((q) => q.kind === 'work') && plan.lie!.cells.includes('.'), 'the land about it, and what stands on it');
  s.game.updateHud();
  ok(s.game.hud.town?.id === id && s.hereSite()?.places.every((p) => p.kind !== 'home') === true, 'one is in it, as in any town');
  ok(s.homesteads.at(X, Y) !== undefined && !townAt(s.game, X + 30, Y), 'and may still build there');
  if (process.env.PLAN) writeFileSync(process.env.PLAN, JSON.stringify({ ...plan, lie: { n: plan.lie!.n, cells: [...plan.lie!.cells].map((c, i) => (i % plan.lie!.n < 9 + Math.sin(i / 900) * 5 ? 'w' : (Math.sin(i * 0.013) + Math.cos((i % plan.lie!.n) * 0.2)) > 0.9 ? 't' : c)).join('') } }));
  ok(s.neighbours.of(home(s).id).length > 14 && s.village.of(home(s)).streets!.length === 1, t);
  clean(s);
  s.dispose();
}
finish('a settlement');
