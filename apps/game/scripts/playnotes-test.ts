/**
 * From play, 22 December 2026: a homestead's post and its pegged sites shown, planning always to be reached
 * (the nearest place a building fits), plans and homesteads given up; those talked with standing still, and
 * their passing words in bubbles; the guarded, who will not say who they are; the top thing underfoot taken up
 * with one key; what is put on a fire burning, and wood lying where one is made going to it; the region's name.
 * npx tsx apps/game/scripts/playnotes-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { objectId } from '@worldforge/core/local/tiles';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Skills } from '../src/actors/components';
import { FIRE_MOST_H } from '../src/game/field/burnables';
import { pickUpHere } from '../src/game/field/pickup';
import { Conversation } from '../src/game/town/conversation';
import { exportParts, importParts } from '../src/game/session-parts';
import type { PlaySession } from '../src/game/session';
import { guardedChance, isGuarded } from '../src/world/guarded';
import type { Resident } from '../src/world/population';
import type { PlacedPerson } from '../src/worker/protocol';
import { FX, FY, finish, flatSession, logText, ok, person, stubHost, townAt } from './harness';

const [X, Y] = [FX + 20, FY];
const inv = (s: PlaySession) => s.player!.need(Inventory);
const lay = (s: PlaySession, x: number, y: number, id: string, qty = 1, o = {}) => s.game.ground.put(x, y, [makeItem(id, { qty, ...o })]);
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const why = (s: PlaySession, id: string, x: number, y: number) => s.field.actions(x, y).find((a) => a.id === id);

console.log('a homestead seen, and never stuck');
{
  // Trees on all the ground but a clearing to the east.
  const objects: [number, number, string][] = [];
  for (let y = Y - 26; y <= Y + 26; y++) for (let x = X - 26; x <= X + 26; x++) if ((x !== X || y !== Y) && !(x >= X + 8 && x <= X + 16 && Math.abs(y - Y) <= 4) && !(y === Y && x > X && x < X + 8)) objects.push([x, y, 'tree_birch']);
  const opened: string[] = [];
  const s = await flatSession({ at: [X, Y], objects, around: 3, host: { ...stubHost(), homestead: (_x, _y, what) => void opened.push(what) } });
  s.homesteads.stake(X, Y);
  ok(s.game.homeMarks()!.posts.some(([x, y]) => x === X && y === Y), 'a post marks where it was staked out');
  ok(s.game.describe(X, Y).some((l) => /post that marks your homestead/.test(l)), 'and looking at it says so');
  ok(!!s.homesteads.whyNoPlan('log_cabin', X, Y), 'a cabin does not fit among the trees by the post');
  ok(why(s, 'home:build', X, Y)?.why == null && !!why(s, 'home:build', X, Y), 'planning can be chosen there all the same');
  const o = s.homesteads.offers(X, Y).find((q) => q.id === 'home:plan:log_cabin')!;
  ok(!!o.why && !!o.near && !s.homesteads.whyNoPlan('log_cabin', o.near.x, o.near.y), `the window says why not, and where it would fit (${o.near?.way})`);
  await s.field.act('home:build', X, Y);
  await s.field.act('home:manage', X + 5, Y);
  ok(opened.join() === 'build,manage', 'both windows open without walking anywhere');
  const said = await s.homesteads.plan('log_cabin', o.near!.x, o.near!.y);
  ok(/stake out the log cabin/.test(said) && s.game.homeMarks()!.sites.length === 1, 'planned there, its site is pegged out on the map');
  const p = s.homesteads.plans[0];
  ok(s.game.describe(p.door[0], p.door[1]).some((l) => /door will be here/.test(l)), 'and its door shown');
  ok(s.homesteads.overview(s.homesteads.list[0]).length === 1, 'the homestead lists it, from anywhere on its ground');
  ok(/give up/.test(s.homesteads.giveUpPlan(p)) && !s.homesteads.plans.length && !s.game.homeMarks()!.sites.length, 'a plan is given up');
  await s.homesteads.plan('log_cabin', o.near!.x, o.near!.y);
  s.homesteads.plans[0].done = s.game.time;
  s.homesteads.plans[0].progress = 1;
  ok(/no longer/.test(s.homesteads.giveUp(s.homesteads.list[0])) && !s.homesteads.list.length && s.homesteads.plans.length === 1, 'the homestead given up: what is built stands');
  ok(!s.homesteads.whyNoStake(X, Y) && !!s.homesteads.stake(X + 2, Y) && s.homesteads.plans[0].home === s.homesteads.list[0].id, 'staked again, it is the new one\'s');
  s.dispose();
}

console.log('talking, and passing words');
{
  let held: Conversation | null = null;
  // Rolf walks from the wanderer's side to a place far down the street.
  const far = { x: X + 30, y: Y, z: null };
  const s = await flatSession({ at: [X, Y], people: [person('Rolf', 'cooper', [X + 1, Y])], host: { ...stubHost(), converse: (c) => void (held = c) } });
  const r = byId(s, 'Rolf');
  r.p.plan = [{ from: 0, to: 24, act: 'work', place: 'out', at: far }] as never;
  r.want = undefined;
  s.advance(3);
  s.people.place(r, { x: X + 1, y: Y, z: null });
  r.path = null;
  s.talking.to(1, 0);
  ok(!!held && !!r.talking, 'a talk begins');
  held!.ask('where');
  held!.ask('near');
  s.advance(120);
  ok(r.x === X + 1 && r.y === Y, 'he stands still through minutes of talk');
  const t = s.game.time;
  held!.end();
  ok(!r.talking && r.nextAt >= t, 'done, he goes on from there');
  s.advance(2);
  ok(Math.abs(r.x - X - 1) <= 3, `not leaping away to make up the time (${r.x - X - 1} paces)`);
  // Bubbles.
  s.game.fx.length = 0;
  s.game.refresh();
  s.people.voice(r, 'Mind your step.', r.p.given);
  const b = s.game.fx.find((e) => e.kind === 'bubble');
  ok(b?.kind === 'bubble' && b.who === r && b.text.length > 0, `his passing words are over his head (${b?.kind === 'bubble' ? b.text : ''})`);
  s.people.voice(r, 'Again.', r.p.given);
  ok(s.game.fx.filter((e) => e.kind === 'bubble').length === 1, 'one bubble to a person');
  s.dispose();
}

console.log('the guarded');
{
  const who = (id: string, o: Partial<PlacedPerson> = {}) => person(id, 'cooper', [X + 1, Y], o);
  const many = Array.from({ length: 600 }, (_, i) => who(`g${i}`)), n = many.filter(isGuarded).length;
  ok(n > 30 && n < 100, `some ordinary folk keep to themselves (${n} of 600)`);
  ok(guardedChance(who('a', { note: 'secretly fences stolen goods' } as never)) > 80 && guardedChance(who('a', { traits: ['Paranoid'] })) > 50 && guardedChance(who('a', { traits: ['Gregarious'] })) === 0 && guardedChance(person('w', 'guard', [X, Y])) === 0, 'those with something to hide most of all, the open and the watch never');
  const id = many.find(isGuarded)!.id;
  const s = await flatSession({ at: [X, Y], people: [who(id)] });
  const r = byId(s, id), ops = s.people.opinions;
  ops.add(id, r.p.name, 'a kindness', 60, s.now(), 30);
  const c = new Conversation(s, r);
  c.begin(0);
  c.ask('who');
  c.ask('self');
  ok(!ops.has(id, 'name') && !ops.has(id, 'trade'), `however well they think of the wanderer, they do not say (${c.lines.filter((l) => l.who === 'them').slice(-1)[0].text})`);
  inv(s).earn(50);
  c.ask('bribe:5');
  c.ask('self');
  ok(ops.has(id, 'name') && ops.has(id, 'trade'), 'paid, they do');
  s.dispose();
}

console.log('taking up what lies underfoot');
{
  const s = await flatSession({ at: [X, Y] });
  inv(s).d.items = inv(s).d.items.filter((i) => i.loc?.at !== 'hand');
  ok(!pickUpHere(s) && /nothing here/.test(logText(s)), 'nothing there: said so');
  lay(s, X, Y, 'stone');
  lay(s, X, Y, 'apple');
  ok(pickUpHere(s) && inv(s).d.items.some((i) => i.def === 'apple') && s.game.ground.at(X, Y).map((i) => i.def).join() === 'stone', 'the top thing first, the one below left');
  lay(s, X, Y, 'coins', 7);
  const was = inv(s).money();
  ok(pickUpHere(s) && inv(s).money() === was + 7, 'coins go into the purse');
  lay(s, X, Y, 'log');
  ok(!pickUpHere(s) && s.game.ground.at(X, Y).some((i) => i.def === 'log'), 'what is too much to carry stays');
  s.dispose();
}

console.log('what is put on a fire burns');
{
  const s = await flatSession({ at: [X, Y] }), g = s.game;
  (s.player!.need(Skills) as unknown as { random: () => number }).random = () => 0.05;
  inv(s).d.items = inv(s).d.items.filter((i) => i.def !== 'firewood' && i.def !== 'stick');
  if (!inv(s).d.items.some((i) => i.def === 'flint')) inv(s).d.items.push({ ...makeItem('flint'), loc: { at: 'worn' } } as never);
  g.camps.list = [];
  g.camps.zNow = () => g.z;
  const [fx, fy] = [X + 1, Y];
  lay(s, fx, fy, 'firewood', 2);
  await s.field.act('fire', fx, fy);
  s.advance(1);
  const c = g.camps.list[0];
  ok(!!c?.fire.lit, 'a fire made on a pile of firewood');
  ok(!g.ground.at(fx, fy).length && c.fire.fuelH > 4, `the pile is used, and burns (${c.fire.fuelH.toFixed(1)} hours)`);
  const h = c.fire.fuelH;
  lay(s, fx, fy, 'firewood', 1);
  s.advance(1);
  ok(!g.ground.at(fx, fy).length && c.fire.fuelH > h + 2, 'firewood thrown on adds to its life');
  lay(s, fx, fy, 'knife');
  lay(s, fx, fy, 'cloak');
  lay(s, fx, fy, 'letter', 1);
  g.ground.at(fx, fy).find((i) => i.def === 'letter')!.quest = 'q1' as never;
  s.advance(1);
  ok(g.ground.at(fx, fy).map((i) => i.def).sort().join() === 'knife,letter', 'a cloak burns; a knife does not, nor a letter one was given to carry');
  lay(s, fx, fy, 'firewood', 20);
  s.advance(1);
  ok(g.ground.at(fx, fy).some((i) => i.def === 'firewood') && c.fire.fuelH <= FIRE_MOST_H + 3, 'no higher than it should go: the rest waits at its edge');
  const left = g.ground.at(fx, fy).find((i) => i.def === 'firewood')!.qty;
  c.fire.fuelH = 1;
  s.advance(400);
  ok((g.ground.at(fx, fy).find((i) => i.def === 'firewood')?.qty ?? 0) < left, 'and is taken as the fire burns down');
  const sack = makeItem('sack'), nail = { ...makeItem('stone'), loc: { at: 'in' as const, parent: sack.uid } };
  g.ground.put(fx, fy, [sack, nail]);
  s.advance(1);
  ok(!g.ground.at(fx, fy).some((i) => i.def === 'sack') && g.ground.at(fx, fy).some((i) => i.def === 'stone'), 'a sack burnt spills what it held');
  s.dispose();
}

console.log('the region by name');
{
  const world = { request: (async (k: string) => (k === 'polity' ? { region: { id: 'r7', name: 'Ostmark' } } : null)) as never };
  const s = await flatSession({ at: [X, Y], world }), g = s.game;
  g.updateHud();
  await new Promise((r) => setTimeout(r, 5));
  g.updateHud();
  ok(g.hud.place === 'The wilds' && !g.hud.region, 'not known: only the wilds');
  s.regions.learn();
  g.updateHud();
  ok(g.hud.place === 'The wilds of Ostmark' && g.hud.region === 'Ostmark', 'told where they are, the panel and the map\'s title have it');
  (s.regions.here() as { name: string }).name = 'Grand Duchy of Lelstad';
  g.updateHud();
  ok(g.hud.place === 'The wilds of the Grand Duchy of Lelstad', 'a titled land takes its article');
  const parts = JSON.parse(JSON.stringify(exportParts(s)));
  s.regions.known.clear();
  importParts(s, parts);
  ok(s.regions.known.has('r7'), 'saved and loaded');
  s.regions.known.clear();
  g.sites.push(townAt(X, Y, { x: (X + 0.5) * 1.5, region: { id: 'r7', name: 'Ostmark' }, radiusM: 1 }));
  g.discovery.reveal(Math.floor(g.sites[g.sites.length - 1].x / 1.5), Y, 100);
  g.updateHud();
  ok(s.regions.known.has('r7'), 'or known once one of its settlements has been seen');
  s.dispose();
}

console.log('what lies in a doorway or a crop, in the look');
{
  const s = await flatSession(), g = s.game, look = (o: string) => {
    g.map.setObject(g.px + 1, g.py, objectId(o)!);
    g.refresh();
    return g.describe(g.px + 1, g.py).join(' ');
  };
  lay(s, g.px + 1, g.py, 'bread');
  ok(['door_open', 'crops'].every((o) => /Lying here: .*bread/.test(look(o))), `a loaf in a doorway or a crop lies there ("${look('crops')}")`);
  ok(/In it: .*bread/.test(look('chest')), 'one in a chest is in it');
  s.dispose();
}

finish('play notes');
