/**
 * Homesteads (docs/design/homestead.md, H2): the tools of the work made (a stone hammer and axe, a
 * wooden spade and hoe, an awl of antler, an adze, an auger and a scythe at the forge); a stone hammer
 * doing for a hammer and a stone axe felling; a homestead staked (not in a town, not close to another);
 * a log cabin planned (trees in the way refused, stumps cleared, the ground marked); the materials
 * hauled to the site and the work done (a tool needed, the walls rising, stopping when materials run
 * short, helpers speeding it); finished: the door, the floor, the roof, under cover; the rack at a
 * homestead; on the travel map; and saving.
 * npx tsx apps/game/scripts/homestead-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { OBJECT_TILES, GROUND_TILES } from '@worldforge/core/local/tiles';
import { Skills } from '../src/actors/components';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Needs } from '../src/actors/needs';
import { RECIPE } from '../src/rules/crafting';
import { BUILDINGS, needsOf, reachable, usedBy } from '../src/rules/homestead';
import { FELLING } from '../src/world/woodcraft';
import type { PlaySession } from '../src/game/session';
import { FX, FY, finish, flatSession, ok, person, townAt } from './harness';

const [X, Y] = [FX + 20, FY];
const inv = (s: PlaySession) => s.player!.need(Inventory);
const give = (s: PlaySession, id: string, qty = 1) => inv(s).d.items.push({ ...makeItem(id, { qty }), loc: { at: 'pack' } } as never);
const obj = (s: PlaySession, x: number, y: number) => OBJECT_TILES[s.game.map.objectAt(x, y, null)]?.name;
const ground = (s: PlaySession, x: number, y: number) => GROUND_TILES[s.game.map.ground(x, y)]?.name;
const fed = (s: PlaySession) => Object.assign(s.player!.need(Needs).d, { hydrated: 100, hydrationL: 2, stomachL: 0.2, nourish: 80, stomachKcal: 0, reserveKcal: 1500, fatigue: 0, debt: 0, heat: 0 });
async function play(o: Parameters<typeof flatSession>[0] = {}): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], ...o });
  inv(s).d.items = [];
  s.player!.need(Skills).d.levels.carpentry = 50;
  (s.player!.need(Skills) as unknown as { random: () => number }).random = () => 0.3;
  fed(s);
  return s;
}

console.log('the tools of the work');
{
  ok(['make_stone_hammer', 'make_stone_axe', 'make_wooden_spade', 'make_wooden_hoe', 'make_awl', 'forge_adze', 'forge_auger', 'forge_scythe'].every((k) => RECIPE.has(k)), 'a stone hammer and axe, a wooden spade and hoe, an awl of antler; an adze, an auger and a scythe at the forge');
  ok(RECIPE.get('forge_hammer')!.tools!.some((t) => t.makeshift?.includes('stone_hammer')), 'a stone hammer does for a hammer, makeshift, even at the forge: the first hammer can be made');
  ok(FELLING.some(([id]) => id === 'stone_axe'), 'a stone axe fells a tree, slowly');
}

console.log('staking a homestead');
{
  const s = await play({ sites: [townAt(X, Y)] });
  ok(!!s.homesteads.whyNoStake(X, Y), 'not within the bounds of a town');
  const s2 = await play();
  ok(!s2.homesteads.whyNoStake(X, Y) && /homestead/.test(s2.homesteads.stake(X, Y)), 'staked out in the wild');
  ok(!!s2.homesteads.whyNoStake(X + 30, Y), 'not close to another of one\'s own');
  ok(!!s2.homesteads.at(X + 10, Y) && !s2.homesteads.at(X + 40, Y), 'its ground about its heart');
  ok(s2.campsAway.sites().some((c) => c.home && /homestead/.test(s2.campsAway.words(c))), 'marked on the travel map');
  // A rack may be put up there as at a camp.
  give(s2, 'raw_meat');
  give(s2, 'stick', 2);
  ok(!s2.field.actions(X, Y).find((a) => a.id === 'rack')?.why, 'a drying rack at a homestead');
}

console.log('a log cabin');
{
  const s = await play({ objects: [[X + 6, Y, 'tree_birch'], [X - 6, Y - 2, 'stump']] });
  const g = s.game, k = BUILDINGS.log_cabin;
  s.homesteads.stake(X, Y);
  ok(!!s.homesteads.whyNoPlan('log_cabin', X + 6, Y), 'a tree in the way: fell it first');
  // Planned about a tile north of the wanderer: the door toward them (south).
  const cx = X - 6, cy = Y - 3;
  ok(!s.homesteads.whyNoPlan('log_cabin', cx, cy), 'a stump in the way is no bar: it is cleared');
  const said = await s.homesteads.plan('log_cabin', cx, cy);
  const p = s.homesteads.plans[0];
  ok(!!p && /door east/.test(said) && p.door[0] === p.x0 + k.w - 1 && obj(s, X - 6, Y - 2) !== 'stump', `laid out, its door toward the wanderer ("${said.slice(0, 90)}...")`);
  ok(ground(s, p.x0 + 1, p.y0 + 1) === 'dirt', 'the ground marked bare');
  ok(/You need an axe/.test(s.homesteads.whyNoWork(p) ?? ''), 'a tool is needed');
  give(s, 'axe');
  ok(/bring more logs/.test(s.homesteads.whyNoWork(p) ?? ''), 'and the materials, at the site');
  // Six logs hauled to the site.
  for (let i = 0; i < 6; i++) g.ground.put(p.x0 - 1, p.y0 + i, [makeItem('log')]);
  ok(Math.abs(reachable(k, { log: 6 }) - 0.35) < 0.01 && usedBy(k, 'log', 0.35) === 6, 'six logs of twelve: half the walls');
  const pace0 = s.homesteads.pace(p);
  give(s, 'adze');
  ok(s.homesteads.pace(p) > pace0, 'an adze makes it go faster');
  // Helpers.
  const s2 = await play({ people: [person('Hal', 'labourer', [X - 6, Y + 1])], objects: [[X - 6, Y - 2, 'stump']] });
  s2.homesteads.stake(X, Y);
  await s2.homesteads.plan('log_cabin', cx, cy);
  give(s2, 'axe');
  const q = s2.homesteads.plans[0], alone = s2.homesteads.pace(q);
  const hal = [...s2.people.everyone()].find((r) => r.p.id === 'Hal')!;
  hal.kept = 'follow';
  ok(s2.homesteads.pace(q) > alone * 1.5 && s2.homesteads.helpers(q) === 1, 'one following the wanderer helps: the work goes faster');
  // To work.
  fed(s);
  let n = 0;
  while (p.progress < 0.349 && n++ < 10) {
    fed(s);
    await s.homesteads.work(p);
  }
  const walls = [...Array(k.w * k.h).keys()].filter((i) => obj(s, p.x0 + (i % k.w), p.y0 + Math.floor(i / k.w)) === 'wall_log').length;
  ok(p.progress >= 0.34 && p.used.log === 6 && walls >= 7 && walls <= 8, `the walls half up, six logs used (${Math.round(p.progress * 100)} in 100; ${walls} lengths of wall)`);
  ok(/bring more logs/.test(s.homesteads.whyNoWork(p) ?? ''), 'and there it stops, for logs');
  ok(s.homesteads.look(p).includes('6 used, 0 at the site, of 12'), 'the plan says what is used, at the site and wanted');
  // Saving.
  const saved = s.homesteads.export();
  s.homesteads.import(JSON.parse(JSON.stringify(saved)));
  const p2 = s.homesteads.plans[0];
  ok(p2.progress === p.progress && p2.used.log === 6 && s.homesteads.list.length === 1, 'saved and loaded');
  // The rest brought, and finished.
  for (let i = 0; i < 6; i++) g.ground.put(p2.x0 + k.w, p2.y0 + i % k.h, [makeItem('log')]);
  // (In stacks no bigger than they come.)
  g.ground.put(p2.x0 + k.w, p2.y0, [makeItem('pole', { qty: 4 }), makeItem('pole', { qty: 2 }), makeItem('bark', { qty: 10 }), makeItem('bark', { qty: 2 })]);
  n = 0;
  while (!p2.done && n++ < 40) {
    fed(s);
    const w = await s.homesteads.work(p2);
    void w;
  }
  const all = Object.entries(needsOf(k)).every(([id, want]) => p2.used[id] === want);
  ok(!!p2.done && all, `built, every material used (${JSON.stringify(p2.used)})`);
  ok(obj(s, p2.door[0], p2.door[1]) === 'door' && ground(s, p2.x0 + 2, p2.y0 + 2) === 'floor_earth' && g.map.roofs.has(`hs:${p2.id}`), 'the door hung, the floor laid, the roof on');
  g.px = p2.x0 + 2;
  g.py = p2.y0 + 2;
  ok(s.indoors(), 'inside it, under cover');
  ok(s.campsAway.words(s.campsAway.sites().find((c) => c.home)!).includes('1 built'), 'the travel map tells of it');
  // The roof put back when the map is loaded again.
  g.map.roofs.delete(`hs:${p2.id}`);
  s.homesteads.tick(g.time);
  ok(g.map.roofs.has(`hs:${p2.id}`), 'its roof put back as the map loads');
}
finish('homesteads');
