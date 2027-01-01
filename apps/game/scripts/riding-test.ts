/**
 * Mounts (docs/design/armies.md, stage A3; rules/mounts.ts, game/travel/riding.ts): up and down, the pace on foot and on the road, doors and
 * water and fences, hunger, wind and grooming, lameness and death; the fight from the saddle; the stables; the homestead's horse; and saving.
 */
import { Skills } from '../src/actors/components';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { ITEM } from '../src/actors/items/defs';
import { BEASTS, BEAST_BY_ITEM, type BeastKind } from '../src/game/economy/train';
import * as M from '../src/rules/mounts';
import type { SitePlace } from '../src/worker/protocol';
import { finish, flatSession, FX as CAMP_X, FY, logText, ok, person, townAt } from './harness';

/** (Well clear of the fixture's own camp.) */
const FX = CAMP_X + 320;
const DAY = 86400, KINDS = Object.keys(M.MOUNTS) as M.MountKind[];
console.log('the numbers');
ok(KINDS.every((k) => BEASTS[k as BeastKind] && ITEM.get(BEASTS[k as BeastKind].item)?.sold?.includes('stables') && BEAST_BY_ITEM.get(BEASTS[k as BeastKind].item) === k), 'each has its beast, and is sold at the stables');
ok(KINDS.every((k) => M.MOUNTS[k].gallop < M.MOUNTS[k].trot && M.MOUNTS[k].trot < 1 && M.MOUNTS[k].road < M.MOUNTS[k].rough + 0.01) && M.MOUNTS.horse.road < M.MOUNTS.pony.road, 'faster at a gallop, slower off the road, and a horse the fastest');
const hot = { warm: 32, cold: 12, rain: 120 }, mild = { warm: 19, cold: 2, rain: 800 }, far = { warm: 11, cold: -22, rain: 400 };
ok(M.bredHere('camel', hot) && !M.bredHere('camel', mild) && M.bredHere('reindeer', far) && !M.bredHere('reindeer', mild) && M.bredHere('horse', mild) && !M.bredHere('horse', far), 'camels in the desert, reindeer in the far north, horses in most places');
const good = M.fresh('Cob'), ill = { ...good, coat: 10, wind: 5, fed: 5 };
ok(M.lameChance(ill, false) > M.lameChance(good, false) * 10 && M.ailSlow('horse', ill, 100, 40) > 1.4 && M.ailSlow('horse', good, 100, 40) === 1 && M.ailSlow('horse', good, 200, 40) > 1.5, 'ill kept or overloaded, it slows, and goes lame');
ok(M.shotFrom(0, false) < M.shotFrom(60, false) && M.shotFrom(60, true) < M.shotFrom(60, false) && M.shotFrom(99, false) < 0, 'shooting from the saddle is harder; less so with Riding, more so at a gallop');

const objects: [number, number, string][] = [[FX, FY - 6, 'fence'], [FX + 1, FY - 6, 'fence'], [FX - 1, FY - 6, 'fence'], [FX + 6, FY, 'door_open']];
const land = (o: Record<string, unknown> = {}) => flatSession({ at: [FX, FY], around: 2, sites: [townAt(FX, FY)], objects, ground: (x: number, y: number) => (x > FX + 6 && x < FX + 10 && Math.abs(y - FY) < 3 ? 'floor_boards' : x < FX - 12 ? 'water_deep' : 'grass'), ...o } as never);
let s = await land();
const ride = () => s.riding, g = () => s.game;
const skill = (id: string, v: number) => void (s.player!.need(Skills).d.levels[id] = v);
const horse = (k: BeastKind = 'horse') => {
  const b = s.train.add(k);
  [b.x, b.y] = [g().px + 1, g().py];
  return b;
};
const step = (dx: number, dy: number) => {
  const t = g().time;
  g().move(dx, dy);
  return g().time - t;
};

console.log('up, and on');
{
  s.events.nextAt = 1e15;
  skill('riding', 40);
  const afoot = step(0, 1);
  step(0, -1);
  const b = horse();
  ride().toggle();
  ok(ride().on === b && s.train.shown().length === 0 && g().mounted() === 'horse', `${ride().state(b).name}: up, and drawn under its rider`);
  const trot = step(0, 1);
  ride().gallop();
  const gallop = step(0, 1);
  ok(trot < afoot * 0.6 && gallop < trot * 0.6 && b.x === g().px && b.y === g().py, `a pace takes ${afoot.toFixed(2)} s afoot, ${trot.toFixed(2)} at a trot, ${gallop.toFixed(2)} at a gallop`);
  const w = ride().state(b).wind;
  for (let i = 0; i < 6; i++) step(i % 2 ? 1 : -1, 0);
  ok(ride().state(b).wind < w, 'and a gallop takes its wind');
  ride().gallop();
  // What the rider bears or suffers is nothing to the pace.
  const inv = s.player!.need(Inventory);
  for (let i = 0; i < 3; i++) inv.d.items.push({ ...makeItem('salt', { qty: 5 }), loc: inv.d.items.find((x) => x.loc)?.loc });
  ok(Math.abs(step(1, 0) - trot) < 0.25, 'its rider\'s pack does not slow it, till it is too much for it');
  ride().toggle();
  ok(!ride().on && !b.tied && s.train.shown().length === 1 && Math.max(Math.abs(b.x - g().px), Math.abs(b.y - g().py)) === 1, 'and down, and it stands beside');
}

console.log('where it will not go');
{
  s = await land();
  skill('riding', 90);
  s.events.nextAt = 1e15;
  const b = horse();
  ride().toggle();
  for (let i = 0; i < 9 && ride().on; i++) step(1, 0);
  ok(!ride().on && b.tied && b.x === FX + 5 && g().px >= FX + 6 && /standing outside/.test(logText(s)), 'at a door its rider gets down, goes in, and it waits outside');
  [g().px, g().py] = [b.x, b.y + 1];
  ride().toggle();
  ok(ride().on === b, 'and up again, coming out');
  [g().px, g().py, b.x, b.y] = [FX - 12, FY, FX - 12, FY];
  step(-1, 0);
  ok(g().px === FX - 12 && /deep water/.test(logText(s)), 'not into deep water');
  let over = 0;
  for (let i = 0; i < 40 && !over && ride().on; i++) {
    [g().px, g().py, b.x, b.y] = [FX, FY - 5, FX, FY - 5];
    step(0, -1);
    if (g().py === FY - 7) over = i + 1;
  }
  ok(over > 0 && b.y === g().py, `and over a fence, at the ${over}. time of asking`);
}

console.log('kept');
{
  s = await land();
  s.events.nextAt = 1e15;
  const b = horse(), m = ride().state(b);
  Object.assign(m, { fed: 50, wind: 20 });
  for (let i = 0; i < 8; i++) {
    g().time += 3600;
    ride().turn();
  }
  ok(m.fed > 65 && m.wind > 90, `eight hours on grass: fed ${Math.round(m.fed)}, its wind ${Math.round(m.wind)}`);
  // On the road.
  s.toTravel({ quiet: true });
  ok(ride().up(b) && s.state.mode === 'travel', 'onto the road in the saddle');
  const road = g().loadSlow({ way: 'road', biome: 1 }), rough = g().loadSlow({ way: 'forest', biome: 1 });
  ok(road < 0.75 && rough > road, `the road takes ${road.toFixed(2)} of the time it takes to walk, and open country ${rough.toFixed(2)}`);
  Object.assign(m, { fed: 100, wind: 100, coat: 100 });
  for (let i = 0; i < 60; i++) ride().travelStep({ min: 60, way: 'road', biome: 1 });
  ok(m.coat < M.POOR.coat + 20 && m.fed < 60 && m.wind < 100, `sixty hours of walking ridden: fed ${Math.round(m.fed)}, its coat ${Math.round(m.coat)}, its wind ${Math.round(m.wind)}`);
  s.toLocal();
  if (ride().on) ride().toggle();
  delete m.lame;
  [b.x, b.y, b.z, b.tied] = [g().px + 1, g().py, g().z, false];
  const inv = s.player!.need(Inventory);
  inv.d.items.push({ ...makeItem('hay', { qty: 3 }), loc: inv.d.items.find((x) => x.loc)?.loc });
  const fed = m.fed, coat = m.coat;
  await ride().act('ride:feed', b.x, b.y);
  await ride().act('ride:groom', b.x, b.y);
  ok(m.fed > fed && m.coat > coat, `fed and rubbed down: ${ride().words(b).join(' ')}`);
  // Lame, it is led; starved, it dies, and its bags are left.
  m.lame = g().time + 3 * DAY;
  ok(/lame/.test(ride().whyNot(b) ?? ''), ride().whyNot(b) ?? '');
  delete m.lame;
  b.store.put(0, 0, [makeItem('salt')]);
  Object.assign(m, { fed: 0, hurt: 99.5 });
  s.skyNow.snowCm = 40;
  const held = s.riding.grazing.bind(s.riding);
  s.riding.grazing = () => 0;
  g().time += 2 * 3600;
  ride().turn();
  s.riding.grazing = held;
  ok(!s.train.beasts.includes(b) && /has starved/.test(logText(s)) && g().ground.at(b.x, b.y).length > 0, 'starved, it dies, and what it carried lies there');
}

console.log('from the saddle');
{
  s = await land({ people: [person('Oda', 'baker', [FX, FY - 3])] });
  s.events.nextAt = 1e15;
  skill('riding', 60);
  const b = horse(), foe = [...s.people.all()][0], f = { kind: 'person' as const, r: foe };
  const plain = s.fights.blowChances(f, null, 'balanced' as never)[0];
  ride().toggle();
  const up = s.fights.blowChances(f, null, 'balanced' as never)[0];
  ok(up.mods.some((x) => x.why === 'from the saddle' && x.value > 0) && !plain.mods.some((x) => /saddle/.test(x.why)), 'striking down is the easier');
  skill('riding', 5);
  ok(s.fights.blowChances(f, null, 'balanced' as never)[0].mods.some((x) => /unsteady/.test(x.why) && x.value < 0), 'for one who can sit a horse');
  skill('riding', 60);
  ok(ride().shotMods()[0].value < 0 && ride().shotMods()[0].value === M.shotFrom(s.player!.need(Skills).effective('riding'), false), `and shooting the harder (${ride().shotMods()[0].value})`);
  [foe.x, foe.y] = [FX, FY - 3];
  [g().px, g().py, b.x, b.y] = [FX, FY + 3, FX, FY + 3];
  ride().gallop();
  for (let i = 0; i < 5; i++) step(0, -1);
  ok(ride().charging(FX, FY - 3) && !ride().charging(FX + 1, FY - 2), 'five paces at a gallop, and the next blow is a charge');
  ok(s.fights.blowChances(f, null, 'balanced' as never)[0].mods.some((x) => x.why === 'a charge'), 'and says so');
  s.fights.attack(f, { blow: 'kick' });
  ok(!ride().charging(FX, FY - 3) && /down\./.test(logText(s)), 'once');
  // Struck, till the rider is off, or the horse is dead under them.
  skill('riding', 10);
  for (let i = 0; i < 80 && ride().on; i++) ride().struck(6);
  ok(!ride().on && /out of the saddle|goes down under you/.test(logText(s)), 'struck hard enough, one comes off');
}

console.log('the stables');
{
  s = await land();
  s.events.nextAt = 1e15;
  const site = { id: 'c1', name: 'Onson' }, p = { id: 'st', kind: 'shop', role: 'stables', name: 'the stables' } as unknown as SitePlace, inv = s.player!.need(Inventory), ids = () => ride().optionsAt(p, site).map((o) => o.id);
  ok(ride().optionsAt({ ...p, role: 'bakery' } as SitePlace, site).length === 0 && ids().includes('stables:hire:horse') && !ids().includes('stables:hire:camel'), ids().join(', '));
  ok(ride().optionsAt(p, site).every((o) => !/undefined|NaN/.test(o.label)), ride().optionsAt(p, site)[0].label);
  inv.earn(3000);
  let had = inv.money();
  ok(/leads out a horse/.test(ride().actAt('stables:hire:horse', site)) && inv.money() < had && ride().mounts().length === 1, 'a horse hired, against a pledge');
  const b = ride().mounts()[0], m = ride().state(b);
  ok(!ids().some((x) => x.startsWith('stables:hire')) && !ids().some((x) => x.startsWith('stables:sell')), 'one at a time, and not to be sold');
  g().time += 3 * DAY;
  had = inv.money();
  ride().actAt(`stables:back:${b.id}`, site);
  ok(inv.money() - had === m.hire!.deposit - 3 * M.MOUNTS.horse.hire && !ride().mounts().length, `given back after three days: ${inv.money() - had} of ${m.hire!.deposit} copper`);
  const own = horse(), q = ride().state(own);
  Object.assign(q, { fed: 20, wind: 20, coat: 20, hurt: 30, lame: g().time + 6 * DAY });
  ride().actAt(`stables:tend:${own.id}`, site);
  ride().actAt(`stables:leech:${own.id}`, site);
  ok(q.fed === 100 && q.coat === 100 && q.hurt === 0 && q.lame! < g().time + 2.5 * DAY, 'fed, rubbed down, and seen to by the horse-leech');
  ride().actAt(`stables:in:${own.id}`, site);
  ok(!s.train.shown().length && !s.train.following().length && !s.train.beside().length, 'left there, it is off the street');
  g().time += 20 * DAY;
  s.train.run();
  ok(s.train.beasts.includes(own), 'and nobody steals it');
  const d = JSON.parse(JSON.stringify(s.train.export()));
  s.train.import(d);
  const back = s.train.beasts[0];
  ok(back.m?.name === q.name && back.m?.stall?.site === 'c1' && !ids().some((x) => x.includes(':sell:')), 'saved, and still there');
  ride().actAt(`stables:out:${back.id}`, site);
  ok(s.train.shown().length === 1 && back.m?.fed === 100, 'fetched out');
  had = inv.money();
  ride().actAt(`stables:sell:${back.id}`, site);
  ok(inv.money() > had && !ride().mounts().length, `and sold, for ${inv.money() - had} copper`);
}
finish('Riding');
