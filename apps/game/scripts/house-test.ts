/**
 * Other people's houses, and getting away (from play, 10 December 2026): no taking to the road
 * with those set on the wanderer close behind; a house's outer door barred by night and knocked
 * at; walking in uninvited (told to go, then the watch or the household's fists); leave by
 * knocking, by work for the household, or by liking; what is kept there stocked and owned, and
 * taking it theft, while what the wanderer puts down stays theirs.
 * npx tsx apps/game/scripts/house-test.ts (exits non-zero on a failure).
 */
import { overChance } from '../src/game/town/sleepers';
import { fightLoud, wakeChance } from '../src/world/senses';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import { G, O, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import type { Roof } from '@worldforge/core/local/roofs';
import { CULTURES } from '@worldforge/core/names/cultures';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { readSave } from '../src/game/save';
import { keptIn } from '../src/game/town/households';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { Resident } from '../src/world/population';
import type { ChunkData, LocalSite, PlacedPerson, StartSite } from '../src/worker/protocol';
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { CAMPS, failures, ok } from './harness';


const fixture = CAMPS;
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];
/** The house: a box east of the wanderer, its door on the west wall, a chest inside. */
const H = { x0: X + 3, y0: Y - 3, w: 7, h: 7 };
const DOOR = { x: H.x0, y: Y }, CHEST = { x: H.x0 + 5, y: Y + 2 };

const person = (id: string, dx: number, dy: number, o: Partial<PlacedPerson> = {}): PlacedPerson => {
  const at = { x: X + dx, y: Y + dy, z: null };
  return {
    id, name: `${id} Holt`, given: id, female: false, age: 34, culture: 0, people: 'the folk', trade: 'weaver', role: 'head', traits: [], means: 'middling',
    household: `the household of ${id}`, homeId: `h-${id}`, ties: [], template: 'craft', day: 0,
    plan: [{ from: 0, to: 24, act: 'work', place: 'out', at }], home: at, at, facing: 's',
    look: { kind: 'human', skin: '#d8b090', hair: '#5a3a20', hairStyle: 'short', beard: 'none', cloth: ['#7a6a50', '#6a5a46', '#4e5a3e'] }, ...o,
  };
};
/** One of the house's household, inside it. */
const dweller = (id: string, dx: number, dy: number, o: Partial<PlacedPerson> = {}) => person(id, dx, dy, { homeId: 'b1', homeKind: 'home', household: 'the household of Hal', ...o });

function world(people: PlacedPerson[]): SessionWorld {
  return {
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people, radius: 96 }),
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
  };
}
const host = { openCity: async () => {}, toTitle() {}, mercy() {} } satisfies SessionHost;
const site = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;
const town: LocalSite = { id: 'c1', name: 'Onson', tier: 'town', x: (X + 0.5) * TILE_M, y: -(Y + 0.5) * TILE_M, radiusM: 400 };

/** A session in a grassy town with the house, at an hour of the day, these people about. */
async function play(people: PlacedPerson[], hour = 12): Promise<PlaySession> {
  const restore = readSave(fixture);
  const day = Math.floor(restore.time / 86400) + 1;
  restore.time = day * 86400 + hour * 3600;
  const o: PlayOptions = { site, tile: [restore.player.x, restore.player.y], sites: [town], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world(people), host, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  const cover = new Uint8Array(H.w * H.h).fill(1);
  const roof = { id: 'b1', x0: H.x0, y0: H.y0, w: H.w, h: H.h, cover, floorM: 30, heightM: 6, storeys: 1, shape: 'gable', material: 'thatch', ridge: 'ew' } as unknown as Roof;
  for (let cy = cy0 - 1; cy <= cy0 + 1; cy++) for (let cx = cx0 - 1; cx <= cx0 + 1; cx++) {
    const ground = new Uint8Array(N).fill(G('grass')), object = new Uint8Array(N);
    for (let y = H.y0; y < H.y0 + H.h; y++) for (let x = H.x0; x < H.x0 + H.w; x++) {
      const lx = x - cx * CHUNK, ly = y - cy * CHUNK;
      if (lx < 0 || ly < 0 || lx >= CHUNK || ly >= CHUNK) continue;
      const k = ly * CHUNK + lx, edge = x === H.x0 || y === H.y0 || x === H.x0 + H.w - 1 || y === H.y0 + H.h - 1;
      ground[k] = G('floor_boards');
      if (x === DOOR.x && y === DOOR.y) object[k] = O('door');
      else if (edge) object[k] = O('wall_plank');
      else if (x === CHEST.x && y === CHEST.y) object[k] = O('chest');
    }
    s.map.add({ cx, cy, ground, object, area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: cx === cx0 && cy === cy0 ? [roof] : [], layers: [], ms: 0 } as unknown as ChunkData);
  }
  s.game.z = null;
  s.advance(1);
  for (let i = 0; i < 20 && s.people.size < people.length; i++) await new Promise((r) => setTimeout(r, 5));
  s.advance(1);
  (s.game as unknown as { isVisible: () => boolean }).isVisible = () => true;
  return s;
}
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const log = (s: PlaySession) => s.hud.log.map((l) => l.text).join(' / ');
/** Sets the wanderer down on a tile. */
const put = (s: PlaySession, x: number, y: number) => {
  s.game.px = x;
  s.game.py = y;
};

console.log('no road with those set on you close behind');
{
  const s = await play([person('Rob', 4, 0, { trade: 'robber', template: 'bandit' })]);
  const rob = byId(s, 'Rob');
  ok(!!rob?.present, 'the robber is about');
  s.strife.start(rob, 'rob', 'player', s.game.time);
  s.toTravel();
  ok(s.state.mode === 'local' && /cannot take to the road/.test(log(s)), 'a robber fighting the wanderer four tiles off keeps them off the road');
  rob.plight = 'yielded';
  s.toTravel();
  ok(s.state.mode === 'travel', 'once the robber has yielded, the road is open');
}
{
  const s = await play([person('Rob', 4, 0, { trade: 'robber', template: 'bandit' })]);
  const rob = byId(s, 'Rob');
  s.strife.start(rob, 'rob', 'player', s.game.time);
  rob.x = s.game.px + 40;
  s.toTravel();
  ok(s.state.mode === 'travel', 'with the robber forty tiles behind, the wanderer takes to the road');
}
{
  const s = await play([person('Tam', 2, 0)]);
  s.strife.start(byId(s, 'Tam'), 'defend', 'player', s.game.time);
  s.toTravel();
  ok(s.state.mode === 'travel', 'one only fending the wanderer off does not keep them from the road');
}

console.log('whose house, and its door');
{
  const s = await play([dweller('Hal', 5, -1)]);
  const hh = s.households;
  ok(hh.roofAt(H.x0 + 2, Y, null)?.id === 'b1' && hh.roofAt(X, Y, null) === null, 'a floor of the house is in it; the street is not');
  ok(hh.outerDoor(DOOR.x, DOOR.y) === 'b1', 'the west door is the house\'s outer door');
  ok(hh.isPrivate('b1'), 'a home is private');
  // Barred by night nearly always, seldom by day with someone in: over many houses.
  let night = 0, day = 0;
  for (let i = 0; i < 60; i++) {
    if (hashString(`bar#h${i}#0#night`) % 100 < 90) night++;
    if (hashString(`bar#h${i}#0#home`) % 100 < 10) day++;
  }
  ok(night > 45 && day < 15, `doors barred: ${night} of 60 by night, ${day} of 60 by day with someone in`);
  ok(Math.floor((s.game.time % 86400) / 3600) === 12, 'noon');
  put(s, DOOR.x - 1, DOOR.y);
  const acts = hh.actions(DOOR.x, DOOR.y);
  ok(acts.some((a) => a.id === 'knock' && !a.why), 'the door can be knocked at from outside');
}
{
  // By night, the door of a house is barred (unless its bar was drawn: then it is not).
  let barred = false, tries = 0;
  for (let i = 0; i < 6 && !barred; i++) {
    const s = await play([dweller('Hal', 5, -1)], 23);
    s.game.time += i * 86400;
    put(s, DOOR.x - 1, DOOR.y);
    tries++;
    barred = s.households.lockedDoor(DOOR.x, DOOR.y, null);
    if (barred) {
      ok(!!s.locks.lockAt(DOOR.x, DOOR.y), 'a barred house door is a lock to pick or force');
      ok(/locked/.test(s.households.bump(DOOR.x, DOOR.y) ?? ''), 'walking into it: the door is locked');
      put(s, DOOR.x + 1, DOOR.y);
      ok(!s.households.lockedDoor(DOOR.x, DOOR.y, null), 'from inside, the bar is simply drawn back');
      put(s, DOOR.x - 1, DOOR.y);
      s.households.undone(DOOR.x, DOOR.y, true);
      ok(!s.households.lockedDoor(DOOR.x, DOOR.y, null), 'a forced door stays unbarred');
    }
  }
  ok(barred, `barred by night (found on night ${tries})`);
}

console.log('knocking');
{
  const s = await play([dweller('Hal', 5, -1)]);
  const hal = byId(s, 'Hal');
  s.people.opinions.add(hal.p.id, hal.p.name, 'an old friend', 90, s.game.time, 60, false);
  put(s, DOOR.x - 1, DOOR.y);
  s.households.knock(DOOR.x, DOOR.y);
  ok(s.households.permitted('b1') && /opens the door/.test(log(s)), 'a friend at home lets the wanderer in');
}
{
  const s = await play([]);
  put(s, DOOR.x - 1, DOOR.y);
  s.households.knock(DOOR.x, DOOR.y);
  ok(!s.households.permitted('b1'), 'no one is known there: no leave');
}

console.log('walking in uninvited');
{
  const s = await play([dweller('Hal', 5, -1)]);
  const hal = byId(s, 'Hal');
  put(s, DOOR.x + 1, DOOR.y);
  s.advance(1);
  ok(/What are you doing in my house/.test(log(s)), 'told to get out');
  ok(s.people.opinions.of(hal.p.id, s.game.time) < 0, 'and thought the worse of');
  s.advance(40);
  ok(hal.fight?.foe === 'player' && hal.fight.intent === 'brawl', 'still inside after the grace, where trespass is no crime: the head of the house puts them out with fists');
}
{
  CULTURES[0].traditions.push('legalists');
  const s = await play([dweller('Hal', 5, -1), person('Gar', -12, 0, { trade: 'guard', template: 'guard' })]);
  put(s, DOOR.x + 1, DOOR.y);
  s.advance(1);
  s.advance(40);
  ok(/Watch! Watch!/.test(log(s)), 'among a people whose law forbids it: they cry for the watch');
  ok(s.law.unserved('c1').some((c) => c.kind === 'trespass'), 'and trespass is on the record');
  ok(byId(s, 'Gar').fight?.intent === 'arrest', 'the watch come to arrest the wanderer');
  CULTURES[0].traditions.pop();
}
{
  const s = await play([dweller('Hal', 5, -1)], 23);
  const hal = byId(s, 'Hal');
  hal.where = 'home';
  put(s, DOOR.x + 1, DOOR.y);
  s.advance(1);
  ok(hal.fight?.foe === 'player', 'by night they cry out at once');
}
{
  const s = await play([dweller('Hal', 5, -1)]);
  const q = s.quests as unknown as { active: () => unknown[]; run: () => void };
  q.active = () => [{ giver: { kind: 'person', id: 'Hal' }, roles: {} }];
  q.run = () => {};
  put(s, DOOR.x + 1, DOOR.y);
  s.advance(1);
  s.advance(40);
  ok(!/What are you doing/.test(log(s)) && !byId(s, 'Hal').fight, 'work for one of the household is leave to come in');
}
{
  const s = await play([dweller('Hal', 5, -1, { tie: 'parent' })]);
  put(s, DOOR.x + 1, DOOR.y);
  s.advance(41);
  ok(!/What are you doing/.test(log(s)), 'the wanderer\'s own people let them be');
}

console.log('doors shut behind, and a door forced (from play, 15 December 2026)');
{
  const s = await play([dweller('Hal', 5, -1)]);
  s.map.setObjectAt(DOOR.x, DOOR.y, null, objectId('door_open')!);
  s.households.touched(DOOR.x, DOOR.y);
  put(s, DOOR.x - 6, DOOR.y);
  s.advance(70);
  ok(OBJECT_TILES[s.map.objectAt(DOOR.x, DOOR.y, null)].name === 'door' && /shuts the door/.test(log(s)), `a door left open is shut by the household once the wanderer is away (${log(s).slice(-80)})`);
}
{
  const s = await play([dweller('Hal', 5, -1)], 23);
  const hal = byId(s, 'Hal');
  hal.where = 'asleep';
  put(s, DOOR.x - 1, DOOR.y);
  const heard = s.households.undone(DOOR.x, DOOR.y, true);
  ok(heard && hal.fight?.foe === 'player' && s.people.opinions.of(hal.p.id, s.game.time) < -30, `a door forced: the household roused at once, asleep or not, and comes at the wanderer (${log(s).slice(-90)})`);
  ok(s.law.unserved('c1').filter((c) => c.kind === 'burglary').length === 1, 'and it is burglary, charged once');
}
{
  CULTURES[0].traditions.push('legalists');
  const s = await play([dweller('Hal', 5, -1), person('Gar', -12, 0, { trade: 'guard', template: 'guard' })], 23);
  put(s, DOOR.x - 1, DOOR.y);
  s.households.undone(DOOR.x, DOOR.y, true);
  ok(/breaking in/.test(log(s)) && byId(s, 'Gar').fight?.intent === 'arrest', 'where the law forbids it, they cry for the watch, who come');
  CULTURES[0].traditions.pop();
}
{
  const s = await play([]);
  put(s, DOOR.x - 1, DOOR.y);
  ok(!s.households.undone(DOOR.x, DOOR.y, true), 'no one at home: no one roused');
}

console.log('people asleep: woken by noise or by hand, and stepped over (from play, 24 December 2026)');
{
  /** One of the house abed on its floor, all night. */
  const abed = (id: string, dx: number, dy: number, o: Partial<PlacedPerson> = {}) => dweller(id, dx, dy, { plan: [{ from: 0, to: 24, act: 'sleep', place: 'bed', at: { x: X + dx, y: Y + dy, z: null } }], ...o });
  const S = (s: PlaySession, id: string) => byId(s, id);
  ok(wakeChance(30) < 0.08 && wakeChance(18) === 0 && wakeChance(45) > 0.4 && wakeChance(60) > 0.9, 'a step seldom wakes one, a soft one never; a door beside them about half the time; a fight nearly always');
  // Doors opened again and again, plainly and sneaking: how many nights one three tiles off is woken.
  const nights = async (sneaking: boolean) => {
    const s = await play([abed('Hal', 6, 0)], 2);
    let n = 0;
    put(s, DOOR.x - 1, DOOR.y);
    s.game.sneaking = sneaking;
    for (let i = 0; i < 200; i++) {
      const hal = S(s, 'Hal');
      hal.where = 'asleep';
      hal.wokenUntil = undefined;
      s.game.time += 7.3;
      s.game.onNoise('door', DOOR.x, DOOR.y, null, 'e');
      if (S(s, 'Hal').where !== 'asleep') n++;
    }
    return n;
  };
  const loud = await nights(false), soft = await nights(true);
  ok(loud >= 15 && soft <= loud / 4, `a door opened three tiles off wakes them ${loud} times in 200; eased open, sneaking, ${soft}`);
  ok(fightLoud(5) > fightLoud(2), 'more in a fight, more din');

  // A fight in the house.
  const s = await play([abed('Hal', 6, -1), abed('Wyn', 7, 1, { age: 9, role: 'child' }), person('Rob', 4, 0, { trade: 'robber', template: 'bandit' })], 2);
  ok(S(s, 'Hal').where === 'asleep' && S(s, 'Wyn').where === 'asleep', 'the house abed');
  put(s, X + 5, Y);
  s.strife.start(S(s, 'Rob'), 'rob', 'player', s.game.time);
  s.rescue.run();
  for (let i = 0; i < 6; i++) {
    s.game.time += 1;
    s.people.hearFight(s.game, s.game.px, s.game.py, null);
  }
  ok(S(s, 'Hal').where !== 'asleep' && S(s, 'Wyn').plight === 'fleeing', `a fight wakes them; the child runs (${log(s).slice(-160)})`);

  // Woken by hand, a stranger in the house by night: no assault, but an intruder.
  const w = await play([abed('Hal', 6, -1)], 2);
  put(w, X + 5, Y);
  w.households.run();
  ok(S(w, 'Hal').where === 'asleep' && !/Get out|Watch!|Thief/.test(log(w)), 'asleep, he sees no one');
  const acts = w.field.actions(X + 6, Y - 1);
  ok(acts.some((a) => a.id === 'p:wake' && !a.why), 'the menu has waking him');
  w.sleepers.wake(S(w, 'Hal'));
  ok(S(w, 'Hal').where !== 'asleep' && !w.law.unserved('c1').some((c) => c.kind === 'assault'), 'woken by hand: no assault');
  w.advance(1);
  ok(/Get out|Watch!|Thief/.test(log(w)) && w.people.opinions.of('Hal', w.game.time) < -15, `and he answers as to any intruder (${log(w).slice(-150)})`);

  // Awake a while, then asleep again.
  const b = await play([abed('Hal', 6, -1)], 2);
  b.people.rouse(S(b, 'Hal'), b.game, 300);
  put(b, X - 6, Y);
  b.advance(100);
  const up = S(b, 'Hal').where;
  b.advance(400);
  ok(up !== 'asleep' && S(b, 'Hal').where === 'asleep', 'he lies awake a while, and sleeps again');

  // In the way: stepped over, the second time.
  const o = await play([abed('Hal', 5, 0)], 2);
  put(o, X + 4, Y);
  o.game.sneaking = true;
  o.game.move(1, 0);
  ok(o.game.px === X + 4 && /Step again to step over/.test(log(o)), 'walked into, a sleeper is told of');
  o.game.move(1, 0);
  ok(o.game.px === X + 6 && S(o, 'Hal').x === X + 5 && /You step over/.test(log(o)), 'a second step goes over them');
  ok(overChance(true, 0) < overChance(false, 0) && overChance(true, 60) < overChance(true, 0), 'and wakes them the less, sneaking, and with skill in it');
  // Against a wall beyond: no room.
  const c = await play([abed('Hal', 4, 0)], 2);
  put(c, X + 5, Y);
  c.map.setObjectAt(DOOR.x, DOOR.y, null, O('wall_plank'));
  c.game.move(-1, 0);
  ok(c.game.px === X + 5 && /no room to step over/.test(log(c)), 'with a wall beyond, there is no room');
}

console.log('charges told once each (from play, 15 December 2026)');
{
  const s = await play([]);
  const place = { id: 'c1', name: 'Onson' };
  for (let i = 0; i < 3; i++) s.law.crime(place, 'witchcraft', 'the town', 2, s.game.time + i);
  s.law.crime(place, 'assault', 'a man', 2, s.game.time);
  const w = s.law.wantedIn().find((x) => x.id === 'c1')?.for ?? '';
  ok(w === 'witchcraft (3 counts), assault', `wanted for ${w}`);
}

console.log('a blade drawn in the streets (from play, 15 December 2026)');
{
  const s = await play([person('Gar', -3, 0, { trade: 'guard', template: 'guard' }), person('Ned', -2, 2)]);
  const inv = s.player!.need(Inventory);
  const sword = makeItem('sword');
  inv.stow(sword);
  ok(s.armsDrawn.drawn().length === 0, 'carried, not drawn');
  s.armsDrawn.toggle();
  ok(s.armsDrawn.drawn().some((i) => i.uid === sword.uid) && /draw your sword/.test(log(s)), 'Shift+D draws it');
  s.advance(2);
  ok(/Put that sword away/.test(log(s)) && s.people.opinions.of('Ned', s.game.time) < 0, `the watch tell the wanderer to put it away, and folk think the worse (${log(s).slice(-100)})`);
  s.advance(70);
  ok(/I told you once/.test(log(s)) && s.law.standing('c1', s.game.time) < 0, 'ignored, the watch speak again, and the town thinks the worse');
  s.armsDrawn.toggle();
  ok(!s.armsDrawn.drawn().length && /put away your sword/.test(log(s)), 'and Shift+D puts it away');
  s.armsDrawn.onAttacked();
  ok(s.armsDrawn.drawn().length === 1, 'set upon, it is drawn at once');
}

console.log('what is kept, and taken');
{
  const rich = keptIn('chest', 'rich', mulberry32(7), 120), poor = keptIn('chest', 'destitute', mulberry32(7), 120);
  ok(rich.length > poor.length, `the rich keep more (${rich.length} things) than the destitute (${poor.length})`);
  const s = await play([dweller('Hal', 5, -1, { means: 'rich' }), person('Nell', 1, 2)]);
  put(s, DOOR.x + 2, DOOR.y);
  s.households.import({ leave: [['b1', s.game.time + 3600]], unbarred: [], stocked: [] });
  s.advance(1);
  const kept = s.game.ground.at(CHEST.x, CHEST.y);
  ok(kept.length > 0 && kept.every((i) => i.owner === 'b1'), `the chest is stocked, and all of it is the household's (${kept.length} things)`);
  s.advance(5);
  ok(s.game.ground.at(CHEST.x, CHEST.y).length === kept.length, 'stocked once only');
  // Taken, in sight of the household: theft.
  const inv = s.player!.need(Inventory);
  const thing = kept.find((i) => i.def !== 'coins')!;
  s.game.ground.take(CHEST.x, CHEST.y, thing.uid);
  inv.stow(thing);
  s.advance(3);
  ok(!thing.owner && thing.stolen === 'the household of Hal', 'taken up, it is stolen goods');
  ok(s.law.unserved('c1').some((c) => c.kind === 'theft'), 'seen by the household, it is theft on the record');
  ok(/Thief!/.test(log(s)), 'they cry thief');
}
{
  const s = await play([dweller('Hal', 5, -1)]);
  put(s, DOOR.x + 2, DOOR.y);
  s.households.import({ leave: [['b1', s.game.time + 3600]], unbarred: [], stocked: [] });
  s.advance(1);
  const inv = s.player!.need(Inventory);
  const mine = makeItem('rope');
  s.game.ground.put(CHEST.x, CHEST.y, [mine]);
  s.game.ground.take(CHEST.x, CHEST.y, mine.uid);
  inv.stow(mine);
  s.advance(3);
  ok(!s.law.unserved('c1').length && !mine.stolen, 'what the wanderer put down there, taken up again, is no theft');
}

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log('\nall passed');
