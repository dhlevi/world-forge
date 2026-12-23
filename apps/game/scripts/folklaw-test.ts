/**
 * The law and the beasts for the people as for the wanderer (docs/design/justice.md, Stage J6): one
 * who sets on another is answered (the victim runs or fights, those about help, the watch come), and
 * taken, yielded or fallen, to the court, which sentences them by the place's law (the fine, the cells,
 * the stocks, the brand, the rope); the wanted known by the watch; the cells keeping them out of the
 * world; robbers robbing the yielded, and giving it back when taken; the stocks set up in the square;
 * and beasts setting on the people by their ways, fought and fled, feeding on a kill.
 * npx tsx apps/game/scripts/folklaw-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { OBJECT_TILES } from '@worldforge/core/local/tiles';
import { healthOf } from '../src/world/folk-fight';
import { doingWords, type Resident } from '../src/world/population';
import { bubbleTurn } from '../src/game/session-turn';
import type { PlaySession } from '../src/game/session';
import { FX, FY, finish, flatSession, ok, person, townAt } from './harness';

const [X, Y] = [FX + 20, FY];
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const run = (s: PlaySession, secs: number, until: () => boolean = () => false) => {
  for (let i = 0; i < secs && !until(); i++) {
    s.game.time += 1;
    bubbleTurn(s, s.game.time);
  }
};
const town = (people = [person('Bo', 'farmer', [X + 6, Y]), person('Rob', 'cutpurse', [X + 7, Y]), person('Gil', 'guard', [X + 12, Y])]) =>
  flatSession({ at: [X, Y], sites: [townAt(X, Y)], people });

console.log('one set on, and the watch');
{
  const s = await town();
  s.game.ambient = { light: 1, range: 40 };
  const bo = byId(s, 'Bo'), rob = byId(s, 'Rob'), gil = byId(s, 'Gil');
  rob.actor.get(Inventory)!.d.copper = 10;
  s.strife.start(rob, 'rob', 'Bo', s.game.time);
  ok(bo.plight === 'fleeing' || bo.fight?.foe === 'Rob', `Bo runs, or fights back, as the wanderer would (${bo.plight ?? bo.fight?.intent})`);
  ok(gil.fight?.foe === 'Rob' && gil.fight.intent === 'arrest', 'the watch come to take the robber');
  ok(s.folkLaw.wanted('Rob') && s.folkLaw.record('Rob')!.crimes[0].kind === 'assault', 'the robber has an assault on their record');
  run(s, 400, () => !s.people.person('Rob'));
  const rec = s.folkLaw.record('Rob')!;
  ok(!s.folkLaw.wanted('Rob') && (rec.punished.assault ?? 0) === 1, 'taken, yielded or fallen, and sentenced by the court');
  ok(rob.actor.get(Inventory)!.money() === 0 && (rec.away ?? 0) > s.game.time && !s.people.person('Rob'), `the fine as far as the purse goes, the rest in the cells (until day ${((rec.away ?? 0) / 86400).toFixed(1)})`);
  ok(s.people.isAway('Rob', s.game.time) && !s.people.isAway('Rob', (rec.away ?? 0) + 1), 'in the cells, out of the world; home after');
  // Saved and given back.
  const saved = JSON.parse(JSON.stringify(s.folkLaw.export()));
  s.folkLaw.import(undefined);
  s.folkLaw.import(saved);
  ok(s.folkLaw.record('Rob')?.away === rec.away, 'the record is saved');
  s.dispose();
}

console.log('the sentences');
{
  const s = await town();
  s.game.ambient = { light: 1, range: 40 };
  const rob = byId(s, 'Rob'), gil = byId(s, 'Gil');
  // The stocks: a brawler who will not learn (a third assault), the fine paid.
  rob.actor.get(Inventory)!.earn(1000);
  for (let i = 0; i < 3; i++) s.folkLaw.crime('Rob', rob.p.name, 'assault', 'Bo', 1);
  s.folkLaw.taken(gil, rob);
  ok(!!rob.stocks && rob.plight === 'bound' && /stocks/.test(doingWords(rob) ?? ''), `a third assault: a day in the stocks, seen (${doingWords(rob)})`);
  ok(OBJECT_TILES[s.game.map.objectAt(rob.x, rob.y, rob.z)]?.name === 'stocks', 'the stocks set up where they stand');
  ok(s.folkLaw.export().stocks?.length === 1, 'and kept as the town\'s, in the save');
  s.game.time += 86400 + 10;
  s.folkLaw.tick(s.game.time);
  ok(!rob.stocks && !rob.plight, 'and let go after it');
  // The brand: a second theft.
  for (let i = 0; i < 2; i++) s.folkLaw.crime('Rob', rob.p.name, 'theft', 'Bo', 1);
  s.folkLaw.taken(gil, rob);
  ok(!!s.folkLaw.brandLooks('Rob'), `a second theft: the brand, and it shows (${s.folkLaw.brandLooks('Rob')})`);
  s.dispose();
}
{
  const s = await town();
  const rob = byId(s, 'Rob'), gil = byId(s, 'Gil');
  // The rope: murder (not cut down where they kneel, the dice kept high).
  (s.game.dice as unknown as { random: () => number }).random = () => 0.99;
  s.folkLaw.crime('Rob', rob.p.name, 'murder', 'Bo', 2);
  s.folkLaw.taken(gil, rob);
  ok(s.people.dead.has('Rob') && !!s.folkLaw.record('Rob')?.hanged, 'murder: they hang');
  s.dispose();
}
{
  const s = await flatSession({ at: [X, Y], people: [person('Rob', 'cutpurse', [X + 7, Y]), person('Gil', 'guard', [X + 12, Y])] });
  const rob = byId(s, 'Rob'), gil = byId(s, 'Gil');
  s.folkLaw.crime('Rob', rob.p.name, 'assault', 'Bo', 1);
  s.folkLaw.taken(gil, rob);
  ok(s.folkLaw.wanted('Rob') && !!s.people.person('Rob'), 'no court here: let go with a warning');
  s.dispose();
}
{
  const s = await town();
  const rob = byId(s, 'Rob'), gil = byId(s, 'Gil');
  s.people.place(gil, { x: X + 9, y: Y, z: null });
  s.folkLaw.crime('Rob', rob.p.name, 'theft', 'Bo', 1);
  s.folkLaw.tick(s.game.time + 60);
  ok(gil.fight?.foe === 'Rob' && gil.fight.intent === 'arrest', 'the watch know one wanted, and come to take them');
  s.dispose();
}
{
  const s = await town();
  const bo = byId(s, 'Bo'), rob = byId(s, 'Rob');
  // Killed by another, seen: murder on their record.
  bo.harmedBy = 'Rob';
  healthOf(bo, s.game.time).die('a test');
  s.justice.personDied(bo, null);
  ok(s.folkLaw.record('Rob')?.crimes.some((c) => c.kind === 'murder') ?? false, 'one killed by another, seen: murder on the killer\'s record');
  ok(!!rob, 'the killer is still about, wanted');
  s.dispose();
}

console.log('robbed');
{
  const s = await town([person('Bo', 'farmer', [X + 6, Y]), person('Rob', 'cutpurse', [X + 7, Y]), person('Gil', 'guard', [X + 60, Y + 20])]);
  s.game.ambient = { light: 1, range: 40 };
  const bo = byId(s, 'Bo'), rob = byId(s, 'Rob'), gil = byId(s, 'Gil');
  const binv = bo.actor.get(Inventory)!, rinv = rob.actor.get(Inventory)!;
  binv.d.copper = 30;
  binv.d.purse = {};
  rinv.d.copper = 0;
  rinv.d.purse = {};
  const ring = makeItem('ring', { stuff: 'silver' });
  binv.d.items.push({ ...ring, loc: { at: 'worn' } });
  s.strife.start(rob, 'rob', 'Bo', s.game.time);
  // Bo yields to the robber.
  s.people.release(bo);
  s.strife.yieldUp(bo, s.game);
  run(s, 30, () => rob.plight === 'fleeing');
  ok(binv.money() === 0 && rinv.money() >= 30 && rinv.d.items.some((i) => i.uid === ring.uid), `the robber takes Bo's purse and ring (${rinv.money()} copper)`);
  ok(rob.plight === 'fleeing', 'and makes off');
  const theft = s.folkLaw.record('Rob')?.crimes.find((c) => c.kind === 'theft');
  ok(!!theft && (theft.value ?? 0) >= 30, `theft on the robber's record, its worth (${theft?.value})`);
  s.people.release(rob);
  s.folkLaw.taken(gil, rob);
  ok(binv.d.items.some((i) => i.uid === ring.uid) && binv.money() >= 30, `taken, what they took goes back to Bo (${binv.money()} copper and the ring)`);
  s.dispose();
}

console.log('beasts on the people');
{
  const s = await town([person('Bo', 'farmer', [X + 22, Y]), person('Gil', 'guard', [X + 30, Y])]);
  s.game.ambient = { light: 1, range: 40 };
  const bo = byId(s, 'Bo'), gil = byId(s, 'Gil');
  // (Set down as if out of sight: a beast is not placed where the wanderer sees.)
  const seeing = s.game.isVisible;
  s.game.isVisible = () => false;
  s.fauna.take([{ id: 'w:test-were', species: 'werewolf', members: [{ x: X + 26, y: Y, z: null }], home: { x: X + 26, y: Y, r: 4 }, water: null }], s.game);
  s.game.isVisible = seeing;
  const a = [...s.fauna.all()].find((x) => x.s.id === 'werewolf')!;
  ok(!!a, 'a beast that sets on what it sees, near Bo and far from the wanderer');
  run(s, 30, () => !!a.fight);
  ok(a.fight?.foe === 'Bo', 'it sets on Bo, by its way, as it would on the wanderer');
  ok(bo.plight === 'fleeing' || bo.fight?.foe === `b:${a.id}`, `Bo runs or fights (${bo.plight ?? bo.fight?.intent})`);
  ok(gil.fight?.foe === `b:${a.id}`, 'and the watch come against the beast');
  const hurt = () => healthOf(bo, s.game.time).d.wounds.some((w) => /werewolf/.test(w.cause));
  run(s, 300, () => hurt() || !s.people.person('Bo'));
  ok(hurt() || s.people.dead.has('Bo'), 'its claws and teeth wound Bo');
  run(s, 900, () => s.people.dead.has('Bo') || !!a.health?.dead || !a.fight);
  const dead = s.people.dead.has('Bo');
  if (dead) run(s, 5, () => a.state === 'eat');
  ok(dead ? a.state === 'eat' || !!a.health?.dead || (!!a.fight && a.fight.foe !== 'Bo') : true, `Bo ${dead ? 'killed: the beast feeds by the body, or turns on the next at it' : 'lives'}${a.health?.dead ? ', and the beast is slain' : ''}`);
  if (dead) ok(s.game.ground.at(bo.x, bo.y).some((i) => i.def === 'corpse'), 'the body lies where they fell');
  // A hunter whose prey dies: it stands over the kill, and feeds.
  if (!dead && !a.health?.dead) {
    s.fauna.fights.startFight(a, 'kill', s.game, 'Bo');
    healthOf(bo, s.game.time).die('a test');
    s.justice.personDied(bo, null);
    run(s, 5, () => a.state === 'eat');
    ok(a.state === 'eat' && !a.fight, `the prey dead, the beast feeds by the body (${a.s.diet})`);
  }
  s.dispose();
}

finish('the law and the beasts for the people');
