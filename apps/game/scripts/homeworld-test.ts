/**
 * The homestead in the world (docs/design/homestead.md, H7): homesteads found in the wild, built as the
 * wanderer's are, on dry level ground, every part of them reached, with their families and beasts, none by
 * one of the wanderer's own; a homestead becoming known by how open it is; its callers (a guest for the
 * night, a beggar, robbers); thieves while away; the realm's tax paid, put off, argued, bribed, refused, and
 * the bailiffs; settlers, by themselves near settled lands and by a notice elsewhere, their houses built, a
 * hamlet; and saving.
 * npx tsx apps/game/scripts/homeworld-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { generateWorld } from '@worldforge/core/gen/world';
import { CHUNK, LocalWorld } from '@worldforge/core/local/chunk';
import { planStead, STEAD_AVOID, type SteadPlan } from '@worldforge/core/local/steads';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { exportParts, importParts } from '../src/game/session-parts';
import type { EventKind } from '../src/game/events';
import type { PlaySession } from '../src/game/session';
import { callGap, fameMost, openness } from '../src/rules/home-world';
import { animalsIn } from '../src/worker/fauna';
import type { Homeland } from '../src/worker/requests';
import { steadFolkIn, steadPeople } from '../src/worker/stead-folk';
import { FX, FY, finish, flatSession, logText, ok } from './harness';

const DAY = 86400;

console.log('homesteads in the wild');
{
  const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
  let found = 0, stuck = 0, wet = 0, close = 0, empty = 0;
  const kinds = new Set<string>(), walls = new Set<string>();
  for (const town of w.settlements.filter((s) => s.tier === 'town').slice(0, 5)) {
    const l = new LocalWorld(w, town), sites = [];
    for (let y = -7; y < 7; y++) for (let x = -7; x < 7; x++) {
      const s = l.steads.siteIn(x, y);
      if (s) sites.push(s);
    }
    found += sites.length;
    for (const s of sites) {
      kinds.add(s.kind);
      walls.add(s.walls);
    }
    for (const s of sites.slice(0, 5)) {
      const p = l.steads.near(s.x, s.y, s.x, s.y)[0];
      const at = (x: number, y: number) => {
        const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK), c = l.chunk(cx, cy), k = (y - cy * CHUNK) * CHUNK + x - cx * CHUNK;
        return { g: GROUND_TILES[c.ground[k]], o: OBJECT_TILES[c.object[k]] };
      };
      const open = (x: number, y: number) => {
        const t = at(x, y);
        return t.g.pass && (t.o.name === 'none' || t.o.pass || /door|gate/.test(t.o.name));
      };
      const seen = new Set([p.house.door.join()]), todo = [p.house.door];
      for (const [x, y] of todo) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const k = `${x + dx},${y + dy}`;
        if (seen.has(k) || Math.abs(x + dx - s.x) > 24 || Math.abs(y + dy - s.y) > 24 || !open(x + dx, y + dy) || (dx && dy && !open(x + dx, y) && !open(x, y + dy))) continue;
        seen.add(k);
        todo.push([x + dx, y + dy]);
      }
      const folk = steadFolkIn(w, l, s.x, s.y, 40, DAY * 5 + 36000).filter((q) => q.homeId === s.id);
      if (!folk.length) empty++;
      if (folk.some((q) => q.plan.some((st) => !seen.has(`${st.at!.x},${st.at!.y}`))) || (p.pen && !seen.has(p.pen.join())) || seen.size < 700) stuck++;
      if (p.edits.some((e) => at(e.x, e.y).g.water)) wet++;
      const [mx, my] = l.tileCentre(s.x, s.y);
      if (l.sitesNear(mx, my, mx, my, 100).length) close++;
      if (p.pen && !animalsIn(w, l, s.x, s.y, 40, DAY * 5, false).some((g) => g.id.startsWith(`k:${s.id}:`))) empty++;
    }
    if (sites.length) {
      const s = sites[0];
      l.steadsBegin([[s.x + 10, s.y]]);
      const now = l.steads.near(s.x - 5, s.y - 5, s.x + 5, s.y + 5).find((p) => Math.max(Math.abs(p.site.x - s.x - 10), Math.abs(p.site.y - s.y)) < STEAD_AVOID);
      ok(!now, `${town.name}: none stands by one of the wanderer's own`);
    }
  }
  ok(found > 60 && kinds.size === 3 && walls.size >= 2, `${found} found about five towns: ${[...kinds].join(', ')}, of ${[...walls].join(', ')}`);
  ok(!stuck && !wet && !close && !empty, `each on dry ground clear of any town, every part of it reached, lived in and with its beasts (${stuck}, ${wet}, ${close}, ${empty})`);
  const p: SteadPlan = planStead({ id: 'stead:t', x: 0, y: 0, seed: 5, kind: 'farm', walls: 'log' }, 30);
  ok(p.roofs.length === 2 && p.later.size > 100 && JSON.stringify(p.edits) === JSON.stringify(planStead(p.site, 30).edits), 'laid out the same each time: a house, and a byre built later');
  const a = steadPeople('x', p, 0, DAY), night = steadPeople('x', p, 0, DAY + 3600);
  ok(a.length >= 2 && night.every((q) => q.plan[0].act === 'sleep' && q.at === q.plan[0].at), `a family, abed by night (${a.map((q) => `${q.given}, ${q.role}`).join('; ')})`);
}

// ---- In play ----------------------------------------------------------------------------------------

const [X, Y] = [FX + 20, FY];
const NEAR: Homeland = { near: { id: 'v1', name: 'Aldwick', km: 3 }, town: { id: 'c1', name: 'Onson', km: 9 }, roadKm: 0.5, realm: { id: 'k1', name: 'Ostmark' }, region: { id: 'r1', name: 'Eastfold' }, culture: 0 };
const FAR: Homeland = { near: null, town: null, roadKm: null, culture: 0 };
const inv = (s: PlaySession) => s.player!.need(Inventory);

async function play(land: Homeland, o: Parameters<typeof flatSession>[0] = {}): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], around: 4, ...o, world: { request: (async (k: string) => (k === 'homeland' ? land : k === 'steadsAvoid' ? true : null)) as never, ...o.world } });
  s.field.work = (async (sec: number) => ((s.game.time += sec), { done: true })) as never;
  s.game.time = Math.floor(s.game.time / DAY) * DAY + 10 * 3600;
  s.game.camps.list = [];
  s.homesteads.stake(X, Y);
  s.game.isVisible = (x, y) => Math.hypot(x - s.game.px, y - s.game.py) <= 20;
  s.events.nextAt = 1e12;
  s.homeWorld.tick(s.game.time);
  await new Promise((r) => setTimeout(r, 2));
  s.homeWorld.tick(s.game.time);
  return s;
}
const home = (s: PlaySession) => s.homesteads.list[0];
const state = (s: PlaySession) => s.homeWorld.state(home(s));
/** Sends for one kind of caller and brings them to the wanderer's side. */
async function caller(s: PlaySession, kind: EventKind) {
  const sent = await s.events.sendFor(kind, 'wilds');
  const e = s.events.list.find((x) => x.kind === kind && x.state === 'on')!;
  if (!sent || !e) return null;
  const r = s.events.resident(e.people[0].p.id)!;
  s.people.place(r, { x: X + 1, y: Y, z: null });
  r.path = null;
  s.events.run();
  return { e, r };
}
const say = (s: PlaySession, id: string, what: string) => {
  const o = s.events.optionsFor(id).find((x) => x.id.endsWith(`:${what}`));
  return o && !o.why ? s.events.choose(o.id) : `(cannot: ${o?.why ?? 'not offered'})`;
};

console.log('becoming known');
{
  ok(openness(NEAR) > 0.6 && openness(FAR) < 0.05 && fameMost(openness(FAR)) < 15 && callGap(80, 0.8) < 3 && callGap(5, 0.02) > 12, 'open by a road and a village, and hidden in the deep wild');
  const s = await play(NEAR), far = await play(FAR);
  const t0 = s.game.time;
  for (const q of [s, far]) for (let d = 1; d <= 60; d++) q.homeWorld.tick((q.game.time = t0 + d * DAY));
  ok(state(s).fame > 25 && state(far).fame < 15, `two months on, the one is talked of (${state(s).fame.toFixed(0)}) and the other is not (${state(far).fame.toFixed(0)})`);
  ok(s.homesteads.standing(home(s)).lines.some((l) => /Aldwick lies 3 km off, in the lands of Ostmark/.test(l)), `the window tells how it stands: ${s.homesteads.standing(home(s)).lines[0]}`);
  s.dispose();
  far.dispose();
}

console.log('callers');
{
  const s = await play(NEAR);
  const g = await caller(s, 'guest');
  ok(!!g && /corner for a traveller/.test(logText(s)), 'a traveller asks a bed');
  const was = inv(s).money(), f = state(s).fame;
  ok(/Bless you/.test(say(s, g!.r.p.id, 'stay')), 'and is taken in');
  s.game.time = g!.e.ends - 60;
  s.events.run();
  ok(inv(s).money() > was && state(s).fame > f && s.people.opinions.of(g!.r.p.id, s.game.time) > 15, 'in the morning leaves something for it, thinks well of the house, and says so on the road');
  s.game.time += 3 * 3600;
  s.events.run();
  inv(s).d.items.push({ ...makeItem('bread'), loc: { at: 'worn' } } as never);
  const b = await caller(s, 'beggar'), loaves = inv(s).d.items.filter((i) => i.def === 'bread').reduce((n, i) => n + i.qty * (i.uses ?? 1), 0);
  ok(/every crumb/.test(say(s, b!.r.p.id, 'feed')) && inv(s).d.items.filter((i) => i.def === 'bread').reduce((n, i) => n + i.qty * (i.uses ?? 1), 0) <= loaves, 'a beggar is fed');
  s.game.time += 4 * 3600;
  s.events.run();
  const r = await caller(s, 'raiders');
  ok(!!r && r.e.done === 'set on' && r.r.fight?.intent === 'rob', 'robbers come to rob the place');
  s.dispose();
}

console.log('thieves, while away');
{
  const s = await play(NEAR), g = s.game;
  state(s).fame = 100;
  g.ground.put(X + 3, Y, [makeItem('hammer')]);
  s.stock.add('goat', true, { home: home(s).id, x: X + 5, y: Y });
  g.px = X + 400;
  const t0 = g.time;
  let days = 0;
  while (days < 200 && !state(s).news?.some((n) => /while you were away/.test(n))) s.homeWorld.tick((g.time = t0 + ++days * DAY));
  ok(days < 200 && days > 1 && (!g.ground.at(X + 3, Y).length || !s.stock.list.length), `something is gone, after ${days} days`);
  g.px = X;
  state(s).tax = undefined;
  s.homeWorld.tick(g.time);
  ok(/while you were away/.test(logText(s)), 'and it is found out on coming back');
  s.dispose();
}

console.log('the tax');
{
  const s = await play(NEAR), g = s.game;
  state(s).fame = 60;
  state(s).tax = { dueAt: g.time, missed: 0 };
  s.homesteads.plans.push({ id: 'b1', home: home(s).id, kind: 'log_cabin', x0: X + 8, y0: Y + 8, door: [X + 10, Y + 12], progress: 1, used: {}, done: g.time });
  const owed = s.homeWorld.owed(home(s));
  ok(owed === 22, `a cabin and its ground: ${owed} copper the half-year`);
  let c = await caller(s, 'taxman');
  ok(/owes .* for the half-year/.test(logText(s)), 'the collector says what is owed');
  inv(s).loseAll();
  inv(s).earn(10);
  ok(/still owing/.test(say(s, c!.r.p.id, 'part')) && state(s).tax!.owed === 12 && state(s).tax!.dueAt > g.time + 29 * DAY && inv(s).money() === 0, 'what there is is paid, and the rest put off a month');
  g.time += 5 * 3600;
  s.events.run();
  inv(s).earn(40);
  c = await caller(s, 'taxman');
  ok(/Paid in full/.test(say(s, c!.r.p.id, 'pay')) && inv(s).money() === 28 && state(s).tax!.owed === undefined && state(s).tax!.dueAt > g.time + 170 * DAY, 'then paid, and nothing owing for half a year');
  // Refused.
  g.time += 5 * 3600;
  s.events.run();
  state(s).tax = { dueAt: g.time, missed: 0 };
  c = await caller(s, 'taxman');
  ok(/does not come alone/.test(say(s, c!.r.p.id, 'refuse')) && s.law.wanted('c1') && (state(s).tax!.menAt ?? 0) > g.time + 7 * DAY, 'refused, it is a crime in the town, and the realm\'s men will come');
  g.time += 5 * 3600;
  s.events.run();
  inv(s).loseAll();
  inv(s).earn(15);
  s.stock.add('goat', true, { home: home(s).id });
  s.stock.add('goat', true, { home: home(s).id });
  c = await caller(s, 'bailiffs');
  ok(!!c && c.e.done === 'demanded', 'the bailiffs come, and ask it twice over');
  say(s, c!.r.p.id, 'refuse');
  ok(c!.r.fight?.intent === 'arrest', 'refused again, they draw');
  s.justice.arrest(c!.r);
  ok(inv(s).money() === 0 && s.stock.list.length === 0 && !s.law.wanted('c1') && state(s).tax!.refused === undefined, `taken, they have it out of the purse and the pen: ${s.hud.log.at(-1)!.text}`);
  s.dispose();
  // Away each time he calls.
  const q = await play(NEAR);
  state(q).fame = 60;
  state(q).tax = { dueAt: q.game.time, missed: 0 };
  q.game.px = X + 400;
  const t0 = q.game.time;
  for (let d = 1; d <= 100; d++) q.homeWorld.tick((q.game.time = t0 + d * DAY));
  ok(state(q).tax!.refused !== undefined && (state(q).news ?? []).some((n) => /taken for a refusal/.test(n)), 'called for three times in vain, it is taken for a refusal');
  q.dispose();
  const far = await play(FAR);
  state(far).fame = 100;
  far.homeWorld.tick((far.game.time += 30 * DAY));
  ok(!state(far).tax, 'no realm reaches the deep wild');
  far.dispose();
}

console.log('neighbours');
{
  const far = await play(FAR);
  state(far).fame = 100;
  const t0 = far.game.time;
  for (let d = 1; d <= 200; d++) far.homeWorld.tick((far.game.time = t0 + d * DAY));
  ok(!state(far).coming, 'none come to the deep wild of themselves');
  inv(far).earn(20);
  ok(/your notice goes up/.test(far.homeWorld.postNotice()) && !!far.homeWorld.whyNoNotice(), 'a notice is put up for them');
  const t1 = far.game.time;
  for (let d = 1; d <= 39 && !state(far).coming; d++) far.homeWorld.tick((far.game.time = t1 + d * DAY));
  ok(!!state(far).coming, 'and is answered');
  far.dispose();

  const s = await play(NEAR), g = s.game;
  state(s).fame = 60;
  const c = await caller(s, 'settlers');
  ok(!!c && /Have we your leave/.test(logText(s)), 'settlers ask leave');
  const head = c!.r.p.name;
  ok(/clasp your hand/.test(say(s, c!.r.p.id, 'welcome')) && s.neighbours.list.length === 1, 'and are welcomed');
  const n = s.neighbours.list[0], d0 = Math.max(Math.abs(n.site.x - X), Math.abs(n.site.y - Y));
  ok(d0 >= 44 && d0 <= 81 && OBJECT_TILES[g.map.objectAt(n.site.x + 1, n.site.y, null)].name === 'tent', `they camp ${d0} paces off`);
  ok(s.neighbours.people()[0]?.name === head, `the same folk: ${head}`);
  g.time += 13 * DAY;
  s.neighbours.tick(g.time);
  const p = s.neighbours.plan(n);
  ok(n.built === 1 && /^door/.test(OBJECT_TILES[g.map.objectAt(p.house.door[0], p.house.door[1], null)].name) && g.map.roofs.has(n.site.id), 'in two weeks their house stands, under its roof');
  g.time += 40 * DAY;
  s.neighbours.tick(g.time);
  ok(n.built === 2 && (!p.field.length || GROUND_TILES[g.map.ground(p.field[0][0], p.field[0][1])].name === 'field'), 'and later their land is worked');
  ok(s.neighbours.groups().length > 0, 'with beasts of their own');
  ok(!!s.homesteads.whyNoStake(n.site.x + 20, n.site.y) , 'no homestead is staked on their ground');
  // A good neighbour.
  const r = [...s.people.everyone()].find((q) => q.p.homeId === n.site.id && q.p.age >= 16);
  if (r) {
    inv(s).loseAll();
    inv(s).earn(20);
    ok(/Two loaves/.test(s.neighbours.choose(r, 'nb:basket')) && inv(s).money() === 16, 'they sell what they can spare');
    s.people.opinions.add(r.p.id, r.p.name, 'kind', 30, g.time, 30);
    ok(/For a neighbour/.test(s.neighbours.choose(r, 'nb:hand')) && s.hands.list.some((h) => h.p.id === r.p.id && h.wage === 0), 'and lend a day\'s work');
  } else ok(false, 'a neighbour to talk to');
  for (let k = 0; k < 2; k++) {
    const site = s.neighbours.propose(1000 + k * 77, 'log').site;
    s.neighbours.settle(home(s), site, 0);
  }
  ok(s.neighbours.list.length === 3 && !!s.neighbours.hamlet(home(s).id) && s.homesteads.standing(home(s)).neighbours.length === 3, `three households make a hamlet: ${s.neighbours.hamlet(home(s).id)}`);
  const parts = JSON.parse(JSON.stringify(exportParts(s)));
  const fame = state(s).fame;
  importParts(s, parts);
  ok(s.neighbours.list.length === 3 && s.neighbours.list[0].built === 2 && state(s).fame === fame, 'saved and loaded');
  s.dispose();
}

finish('homestead in the world');
