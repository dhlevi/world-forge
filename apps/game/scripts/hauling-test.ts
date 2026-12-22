/**
 * Hauling (docs/design/crafting.md, Hauling): a log too heavy to lift taken hold of, pulled behind and
 * pushed ahead, slowly; the try of Strength for the heavier, a rope and helpers and a mule helping,
 * and what will not move at all; mud it bogs down in; let go at a building's site, by choice, or
 * when left behind; what is inside a thing going with it; and another's things let be.
 * npx tsx apps/game/scripts/hauling-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { Skills, Traits } from '../src/actors/components';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { haulChance, haulSlow } from '../src/rules/hauling';
import type { PlaySession } from '../src/game/session';
import { checkSave } from '../src/game/migrate';
import { O } from '@worldforge/core/local/tiles';
import { tileKey } from '../src/game/below/sites';
import { FX, FY, finish, flatSession, logText, ok, person, townAt } from './harness';

const [X, Y] = [FX + 20, FY];
const inv = (s: PlaySession) => s.player!.need(Inventory);
const dice = (s: PlaySession, v: number) => ((s.game.dice as unknown as { random: () => number }).random = () => v);
const log = (kg: number) => makeItem('log', { kg });
const at = (s: PlaySession, x: number, y: number, def = 'log') => s.game.ground.at(x, y).some((i) => i.def === def);
const take = (s: PlaySession, x: number, y: number) => s.field.actions(x, y).find((a) => a.id === 'haul:take');
async function play(o: Parameters<typeof flatSession>[0] = {}): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], ...o });
  inv(s).d.items = [];
  s.player!.need(Traits).d.traits.strength = 10;
  dice(s, 0.5);
  return s;
}

console.log('pulled and pushed');
{
  const s = await play(), g = s.game;
  g.ground.put(X - 1, Y, [log(38)]);
  ok(!!take(s, X - 1, Y) && !take(s, X - 1, Y)!.why, `a log beside: "${take(s, X - 1, Y)?.label}"`);
  await s.field.act('haul:take', X - 1, Y);
  ok(s.hauling.held()?.it?.def === 'log', 'taken hold of');
  const t0 = g.time;
  g.move(1, 0);
  const slow = g.time - t0;
  ok(at(s, X, Y) && !at(s, X - 1, Y), 'a step away, and it is pulled behind');
  g.move(1, 0);
  g.move(0, 1);
  ok(at(s, X + 1, Y) && g.px === X + 2 && g.py === Y + 1, 'and on; where it lies beside still, it stays');
  g.move(0, 1);
  ok(at(s, X + 2, Y + 1), 'round a corner');
  // Pushed: walked into.
  g.move(0, -1);
  ok(at(s, X + 2, Y) && g.py === Y + 1, 'walked into, it is pushed ahead');
  await s.field.act('haul:drop', g.px, g.py);
  ok(!s.hauling.held(), 'let go');
  const t1 = g.time;
  g.move(1, 0);
  ok(slow > (g.time - t1) * 1.5, `slower with it than without (${slow.toFixed(1)} s a step, and ${(g.time - t1).toFixed(1)})`);
  // A light thing is simply carried.
  g.ground.put(g.px, g.py, [makeItem('plank')]);
  ok(!take(s, g.px, g.py), 'a plank is not for dragging');
}

console.log('how heavy');
{
  const s = await play({ people: [person('Hal', 'labourer', [X + 1, Y + 1])] }), g = s.game;
  ok(haulChance(0.5) === 100 && haulChance(0.9) > 30 && haulChance(0.9) < 70 && haulChance(1.3) === 0 && haulSlow(1) > haulSlow(0.4), 'the heavier, the harder and the slower');
  const kg = s.hauling.can(X, Y).kg;
  g.ground.put(X - 1, Y, [log(Math.round(kg))]);
  dice(s, 0.9);
  await s.field.act('haul:take', X - 1, Y);
  ok(!s.hauling.held() && /cannot get it moving/.test(logText(s)), `one of ${Math.round(kg)} kg: a try of Strength, and it may not move`);
  dice(s, 0.1);
  await s.field.act('haul:take', X - 1, Y);
  ok(!!s.hauling.held(), 'or it may');
  await s.field.act('haul:drop', X, Y);
  g.ground.put(X + 1, Y, [log(Math.round(kg * 1.5))]);
  ok(/too heavy to shift/.test(take(s, X + 1, Y)?.why ?? ''), 'half as heavy again: not at all');
  inv(s).d.items.push({ ...makeItem('rope'), loc: { at: 'pack' } } as never);
  ok(s.hauling.can(X, Y).kg > kg * 1.2 && !take(s, X + 1, Y)!.why, 'but with a rope it might');
  [...s.people.everyone()][0].kept = 'follow';
  s.people.place([...s.people.everyone()][0], { x: X + 1, y: Y + 1, z: null });
  ok(s.hauling.can(X, Y).kg > kg * 1.8 && /one helping/.test(take(s, X + 1, Y)!.label), 'and one following helps the more');
  (s.train as unknown as { beside: () => unknown[] }).beside = () => [{ kind: 'mule', store: g.ground, tied: false }];
  ok(s.hauling.can(X, Y).kg > kg * 1.8 + 150, 'a mule, with a rope to hitch it by, most of all');
}

console.log('where it goes');
{
  const s = await play({ ground: (x) => (x >= X + 2 && x <= X + 6 ? 'mud' : 'grass') }), g = s.game;
  g.ground.put(X, Y + 1, [log(Math.round(s.hauling.can(X, Y).kg * 1.1))]);
  dice(s, 0.01);
  await s.field.act('haul:take', X, Y + 1);
  for (let i = 0; i < 5; i++) g.move(1, 0);
  ok(!s.hauling.held() && at(s, X + 1, Y) && /bogs down/.test(logText(s)), 'at the edge of the mud it bogs down');
  // To a building's site.
  const s2 = await play(), g2 = s2.game;
  s2.homesteads.stake(X, Y);
  await s2.homesteads.plan('log_cabin', X + 8, Y);
  g2.ground.put(X - 1, Y, [log(38)]);
  await s2.field.act('haul:take', X - 1, Y);
  for (let i = 0; i < 9 && s2.hauling.held(); i++) g2.move(1, 0);
  const p = s2.homesteads.plans[0];
  ok(!s2.hauling.held() && at(s2, p.x0 - 1, Y) && /site of the log cabin/.test(logText(s2)) && /1 at the site/.test(s2.homesteads.look(p)), 'brought to a building\'s site, it is let lie, and counts');
  await s2.field.act('haul:take', p.x0 - 1, Y);
  g2.move(1, 0);
  ok(!!s2.hauling.held(), 'and may be moved about there');
  // Left behind.
  g2.px -= 12;
  ok(!s2.hauling.held(), 'left behind, it is let go');
  // What is inside goes with it; another's is let be.
  const s3 = await play(), g3 = s3.game, chest = { ...makeItem('sack'), kg: 20 }, in1 = { ...makeItem('bark'), loc: { at: 'in', parent: chest.uid } };
  g3.ground.put(X - 1, Y, [chest, in1 as never]);
  await s3.field.act('haul:take', X - 1, Y);
  g3.move(1, 0);
  ok(at(s3, X, Y, 'sack') && g3.ground.inside(X, Y, chest.uid).length === 1, 'what is in it goes with it');
  g3.ground.put(X + 1, Y + 1, [{ ...log(38), owner: 'h1' }]);
  await s3.field.act('haul:drop', g3.px, g3.py);
  ok(/not yours/.test(take(s3, X + 1, Y + 1)?.why ?? ''), 'another\'s is not hauled off');
}

console.log('what stands on the map');
{
  const obj = (s: PlaySession, x: number, y: number) => s.game.map.objectAt(x, y, null);
  const s = await play({ objects: [[X + 1, Y, 'chest'], [X + 6, Y, 'door_open'], [X + 6, Y - 1, 'wall_stone'], [X + 6, Y + 1, 'wall_stone'], [X, Y + 3, 'boulder'], [X + 4, Y + 4, 'altar'], [X - 4, Y, 'table'], [X - 5, Y, 'table']] }), g = s.game;
  s.sites.opened.add(tileKey(X + 1, Y, null));
  g.ground.put(X + 1, Y, [makeItem('bark')]);
  ok(!!take(s, X + 1, Y) && !take(s, X + 1, Y)!.why, `a chest: "${take(s, X + 1, Y)?.label}"`);
  g.move(1, 0);
  ok(g.px === X, 'not held, it bars the way');
  await s.field.act('haul:take', X + 1, Y);
  g.move(1, 0);
  ok(g.px === X + 1 && obj(s, X + 2, Y) === O('chest') && obj(s, X + 1, Y) === 0 && at(s, X + 2, Y, 'bark'), 'held and walked at, it is pushed ahead, with what is in it');
  for (let i = 0; i < 3; i++) g.move(1, 0);
  ok(g.px === X + 4 && obj(s, X + 5, Y) === O('chest'), 'to an open door');
  g.move(1, 0);
  ok(g.px === X + 5 && obj(s, X + 7, Y) === O('chest') && obj(s, X + 6, Y) === O('door_open'), 'and through it, the door as it was');
  ok(!s.locks.shut(X + 7, Y, null), 'and no lock on it, where it now stands');
  // Pulled back through.
  g.px = X + 6;
  await s.field.act('haul:drop', g.px, g.py);
  await s.field.act('haul:take', X + 7, Y);
  g.move(-1, 0);
  ok(obj(s, X + 7, Y) === O('chest') && !!s.hauling.held(), 'pulled: not left standing in the doorway');
  g.move(-1, 0);
  ok(obj(s, X + 5, Y) === O('chest') && obj(s, X + 6, Y) === O('door_open') && at(s, X + 5, Y, 'bark'), 'but drawn through it');
  await s.field.act('haul:drop', g.px, g.py);
  ok(!take(s, X + 4, Y + 4), 'an altar is not for moving');
  g.px = X - 3;
  ok(/all of a piece/.test(take(s, X - 4, Y)?.why ?? ''), 'nor a long table');
  // A boulder rolls; against a wall it will not go.
  g.px = X;
  g.py = Y + 2;
  dice(s, 0.01);
  await s.field.act('haul:take', X, Y + 3);
  g.move(0, 1);
  ok(obj(s, X, Y + 4) === O('boulder') && g.py === Y + 3, 'a boulder rolls ahead');
  g.map.setObject(X, Y + 5, O('wall_stone'));
  g.move(0, 1);
  ok(g.py === Y + 3 && obj(s, X, Y + 4) === O('boulder') && /no farther/.test(logText(s)), 'till it comes up against something');
  const town = await play({ objects: [[X + 1, Y, 'barrel']], sites: [townAt(X, Y)] });
  ok(/not yours/.test(take(town, X + 1, Y)?.why ?? ''), 'a barrel in a town is somebody\'s');
}

console.log('the sledge');
{
  const s = await play(), g = s.game, I = inv(s);
  for (const [d, q] of [['pole', 2], ['plank', 3], ['cord', 2], ['axe', 1]] as [string, number][]) g.ground.put(X, Y, [makeItem(d, { qty: q })]);
  s.player!.need(Skills).random = () => 0.05;
  await s.crafting.make('build_sledge');
  const b = s.train.beasts[0];
  ok(b?.kind === 'sledge' && !I.d.items.some((i) => i.def === 'sledge'), 'built, it stands beside the wanderer');
  for (let i = 0; i < 4; i++) g.ground.put(X - 1, Y, [log(60)]);
  for (let i = 0; i < 4; i++) await s.field.act('haul:load', X - 1, Y);
  ok(s.train.load(b).kg === 240 && !at(s, X - 1, Y), 'four logs of 60 kg rolled onto it, none of them lifted');
  const slow = s.train.slow();
  s.skyNow = { ...s.skyNow, snowCm: 10 };
  ok(slow > 1.3 && s.train.slow() < 1.2, `it drags on bare ground (${slow}), and runs over snow (${s.train.slow()})`);
  const saved = checkSave(JSON.parse(JSON.stringify(s.snapshot())) as Record<string, unknown>);
  ok(!saved.length, `a game saved with a sledge can be read again (${saved.join('; ') || 'sound'})`);
  for (let i = 0; i < 4; i++) g.move(0, 1);
  ok(Math.max(Math.abs(b.x - g.px), Math.abs(b.y - g.py)) === 1, 'it comes along behind');
  await s.field.act('haul:tip', g.px + 1, g.py);
  ok(s.train.load(b).kg === 0 && g.ground.at(g.px + 1, g.py).filter((i) => i.def === 'log').length === 4, 'and is unloaded at a stroke');
}
finish('hauling');
