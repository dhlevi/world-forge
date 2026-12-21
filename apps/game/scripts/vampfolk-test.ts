/**
 * The vampires of the world (docs/design/vampirism.md, Stage V2): higher vampires hidden in a town
 * (fangs, never yielding, mending, silver, a bite that passes the Red Thirst, the sire slain), their
 * feeding on sleepers (pale, the talk of the town, the wanderer fed on), the drained rising (a
 * katakan, a higher vampire), the stake, kinship, a tower's master and thralls (asleep by day, at a
 * stranger by night), the wanderer's own bite passing the curse, the vampire hunters, the portrait's pallor, and saving.
 * npx tsx apps/game/scripts/vampfolk-test.ts (exits non-zero on a failure).
 */
import '../src/actors/cast';
import { hashString } from '@worldforge/core/gen/rng';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { Magic } from '../src/actors/components';
import { cursePallor } from '../src/actors/daylight';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { HIDDEN_ONE, TOWER_ONE } from '../src/rules/vampirism';
import { MASTER_TRADE, THRALL_TRADE } from '../src/game/magic/vampfolk';
import { FANGS, folkFight, healthOf } from '../src/world/folk-fight';
import { armsOf } from '../src/rules/combat';
import type { Animal } from '../src/world/fauna';
import type { PlaySession } from '../src/game/session';
import type { Resident } from '../src/world/population';
import type { PlaceRoom } from '../src/worker/protocol';
import { FX, FY, finish, flatSession, ok, person } from './harness';

const [X, Y] = [FX + 20, FY];
let vid = 0;
while (hashString(`vampire|Vlad${vid}`) % HIDDEN_ONE !== 0) vid++;
const V = `Vlad${vid}`;
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const dice = (s: PlaySession, v: number) => ((s.game.dice as unknown as { random: () => number }).random = () => v);
const here = (s: PlaySession, id: string, x: number, y: number) => {
  const r = byId(s, id);
  s.people.place(r, { x, y, z: null });
  r.path = null;
};
async function play(): Promise<PlaySession> {
  const s = await flatSession({ at: [X, Y], people: [person(V, 'chandler', [X + 5, Y]), person('Bram', 'farmer', [X + 6, Y + 2]), person('Ida', 'weaver', [X - 6, Y])] });
  s.magic.ensure();
  s.game.ambient = { light: 1, range: 30 };
  (s.justice as unknown as { settlement: () => unknown }).settlement = () => ({ id: 'c1', name: 'Onson' });
  s.game.refresh();
  return s;
}
const toNight = (s: PlaySession) => {
  while (s.weather.sky(s.game.time).sun.phase !== 'night') s.game.time += 1800;
};
const toDay = (s: PlaySession) => {
  while (s.weather.sky(s.game.time).sun.phase === 'night') s.game.time += 1800;
  s.game.time += 3 * 3600;
};
const turned = (s: PlaySession) => {
  dice(s, 0.01);
  s.magic.vamp.onWounded({ beast: { id: 'k1', s: SPECIES_BY_ID.get('katakan')! } as unknown as Animal }, null);
  s.game.time = s.magic.vamp.me!.holdAt + 1;
  s.magic.vamp.tick(s.game.time);
};

console.log('hidden in the town');
{
  const s = await play();
  const v = byId(s, V), bo = byId(s, 'Bram');
  ok(s.magic.vamp.folk.isVampire(v) && !s.magic.vamp.folk.isVampire(bo), `one in ${HIDDEN_ONE} townsfolk is a vampire (${v.p.given}), not the farmer`);
  ok(folkFight(v, 'kill').blows.some((b) => b.name === FANGS.name) && folkFight(v, 'kill').attack > folkFight(bo, 'kill').attack, 'it fights with fangs, and quicker than it looks');
  ok(s.strife.fightsToDeath(v), 'it never yields');
  s.magic.vamp.tick(s.game.time);
  ok(cursePallor(v.actor) > 0, 'its face is pale');
  // Silver, and mending.
  const h = healthOf(v, s.game.time);
  ok(!!s.magic.vamp.folk.silver(v, makeItem('dagger', { stuff: 'silver' })) && h.d.wounds.some((w) => w.kind === 'burn'), 'silver burns it');
  h.hurt({ kind: 'cut', sev: 6, part: 'torso', cause: 'a test', now: s.game.time });
  for (let i = 0; i < 2; i++) {
    s.game.time += 3600;
    s.magic.vamp.tick(s.game.time);
  }
  ok(!h.d.wounds.some((w) => w.kind === 'cut') && h.d.wounds.some((w) => w.kind === 'burn'), 'a deep cut closes within two hours; the burn stays');
  // Its bite, and the sire slain.
  dice(s, 0.01);
  s.magic.vamp.onWounded({ person: v }, null);
  ok(s.magic.vamp.cursed() && s.magic.vamp.me!.by === `p:${V}`, 'its wounding bite passes the Red Thirst');
  here(s, V, X + 1, Y);
  healthOf(v, s.game.time).die('a test');
  s.justice.personDied(v, null);
  ok(!s.magic.vamp.cursed(), 'slaying the vampire that bit lifts it');
}

console.log('the pale sleepers');
{
  const s = await play();
  toNight(s);
  const bo = byId(s, 'Bram');
  bo.where = 'asleep';
  const b0 = healthOf(bo, s.game.time).d.blood;
  s.magic.vamp.tick(s.game.time);
  ok(healthOf(bo, s.game.time).d.blood < b0 && s.magic.vamp.folk.pale.some((p) => p.id === 'Bram'), 'a sleeper of the town is fed on in the night');
  const said = s.talking.rumours(bo);
  ok(said.some((x) => /pale and weak/.test(x)) && s.magic.vamp.folk.haunted(), 'the town talks of the pale sleepers');
  // The wanderer asleep in the town.
  dice(s, 0.01);
  const ph = s.player!.need(Health), pb = ph.d.blood;
  ok(s.magic.vamp.folk.sleeper() && ph.d.blood < pb && s.magic.vamp.cursed(), 'the wanderer asleep is fed on, wakes, and is bitten');
  ok(!s.magic.vamp.folk.sleeper(), 'once a night at most');
  // Saving.
  const saved = s.magic.export();
  s.magic.vamp.folk.pale = [];
  s.magic.import(saved);
  ok(s.magic.vamp.folk.pale.length === 1, 'saved and loaded');
}

console.log('the drained rise');
{
  const s = await play();
  turned(s);
  const bo = byId(s, 'Bram');
  here(s, 'Bram', X + 1, Y);
  bo.plight = 'bound';
  dice(s, 0.95);
  s.justice.mercy(bo, 'drain');
  ok(!s.magic.vamp.folk.risings.length, 'most of the drained stay dead');
  const ida = byId(s, 'Ida');
  here(s, 'Ida', X - 1, Y);
  ida.plight = 'bound';
  s.justice.mercy(ida, 'drain');
  const seq = [0.05, 0.5];
  (s.game.dice as unknown as { random: () => number }).random = () => seq.shift() ?? 0.5;
  s.magic.vamp.folk.drained(ida);
  const ri = s.magic.vamp.folk.risings[0];
  ok(!!ri && ri.as === 'katakan', 'one in ten rises; of those, most a katakan');
  ok(s.game.ground.at(ri.x, ri.y).concat(...[-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => s.game.ground.at(ri.x + dx, ri.y + dy)))).some((i) => i.def === 'corpse'), 'the body lies there');
  s.game.time = ri.at + 1;
  s.magic.vamp.tick(s.game.time);
  ok([...s.fauna.all()].some((a) => a.s.id === 'katakan') && !s.magic.vamp.folk.risings.length, 'at nightfall: a katakan rises from the body');
  // A higher vampire.
  const s2 = await play();
  turned(s2);
  const bo2 = byId(s2, 'Bram');
  here(s2, 'Bram', X + 1, Y);
  bo2.plight = 'bound';
  dice(s2, 0.01);
  s2.justice.mercy(bo2, 'drain');
  const r2 = s2.magic.vamp.folk.risings[0];
  ok(r2?.as === 'higher', 'one in a hundred of the drained a higher vampire');
  s2.game.time = r2.at + 1;
  s2.magic.vamp.tick(s2.game.time);
  const back = byId(s2, 'Bram');
  ok(!!back && !s2.people.dead.has('Bram') && s2.magic.vamp.folk.isVampire(back) && s2.people.opinions.of('Bram', s2.game.time) < -40, 'they rise, a vampire, remembering who drained them');
  ok(s2.magic.vamp.folk.known(back), 'the wanderer knows them for one');
  // The stake, as they sleep.
  back.where = 'asleep';
  ok(!!s2.magic.vamp.folk.whyNoStake(back), 'a stake is needed');
  s2.player!.need(Inventory).d.items.push(makeItem('stake', { qty: 2 }));
  ok(/drive it home/.test(s2.magic.vamp.folk.stake(back)) && healthOf(back, s2.game.time).dead !== undefined, 'a stake through the heart ends it');
}

console.log('the wanderer\'s bite');
{
  const s = await play();
  const inv = s.player!.need(Inventory);
  ok(!armsOf(inv).blows.some((b) => b.id === 'natural:fangs'), 'no fangs before the curse');
  turned(s);
  ok(armsOf(inv).blows.some((b) => b.id === 'natural:fangs'), 'a vampire wanderer bites with their fangs');
  const bram = byId(s, 'Bram');
  dice(s, 0.99);
  s.magic.vamp.onBite(bram);
  ok(!s.magic.vamp.folk.bittenBy(bram), 'Constitution may throw it off');
  dice(s, 0.01);
  s.magic.vamp.onBite(bram);
  ok(s.magic.vamp.folk.bittenBy(bram) && !s.magic.vamp.folk.isVampire(bram), 'the wanderer\'s wounding bite passes the curse, as any vampire\'s does');
  const saved = s.magic.export();
  s.magic.import(saved);
  ok(s.magic.vamp.folk.bittenBy(bram), 'saved and loaded');
  toNight(s);
  toDay(s);
  s.magic.vamp.tick(s.game.time);
  ok(s.magic.vamp.folk.isVampire(bram) && !s.magic.vamp.folk.bittenBy(bram), 'at dawn it takes them: a vampire');
  // Drinking of one who lives bites too.
  const ida = byId(s, 'Ida');
  here(s, 'Ida', X + 1, Y);
  ida.plight = 'bound';
  dice(s, 0.01);
  const said = s.justice.mercy(ida, 'sip');
  ok(s.magic.vamp.folk.bittenBy(ida) && /cold of the curse/.test(said), 'a sip may pass it too');
}

console.log('a tower\'s master');
{
  const s = await play();
  let pid = 0;
  while (!s.magic.vamp.folk.towerOf(`tw${pid}`, 'tower')) pid++;
  ok(!s.magic.vamp.folk.towerOf(`tw${pid}`, 'crypt'), `one tower in ${TOWER_ONE} (tw${pid}); only towers`);
  const room = (n: number, z: number | null): PlaceRoom => ({ place: `tw${pid}`, kind: 'tower', title: 'the Black Tower', z, n, x: X + 8, y: Y - 4, w: 5, h: 5, name: `Room ${n}`, notes: [] });
  (s.below as unknown as { roomsAbout: () => PlaceRoom[] }).roomsAbout = () => [room(1, null), room(2, null)];
  const folk = s.magic.vamp.folk.towerPeople();
  ok(folk.length === 3 && folk[0].trade === MASTER_TRADE && folk.filter((p) => p.trade === THRALL_TRADE).length === 2 && folk[0].id.includes(':2:'), 'the topmost room: a master and two thralls');
  ok(folk[0].plan.some((b) => b.act === 'sleep' && b.from <= 12 && b.to > 12), 'the master sleeps the day through');
  for (const p of folk) s.people.bring(p, s.game, p.at!, 0, 0, () => 0.5);
  const m = byId(s, folk[0].id);
  ok(!!m && s.magic.vamp.folk.known(m), 'a tower\'s master is known for what it is');
  here(s, folk[0].id, X + 4, Y);
  toNight(s);
  m.where = 'work';
  s.magic.vamp.tick(s.game.time);
  ok(m.fight?.foe === 'player' && m.fight.intent === 'kill', 'by night it comes at a stranger in the tower');
  ok(folk.slice(1).every((p) => byId(s, p.id)?.fight?.foe === 'player'), 'and its thralls with it');
  // One of the blood is let be.
  const s2 = await play();
  turned(s2);
  (s2.below as unknown as { roomsAbout: () => PlaceRoom[] }).roomsAbout = () => [room(1, null), room(2, null)];
  const f2 = s2.magic.vamp.folk.towerPeople();
  for (const p of f2) s2.people.bring(p, s2.game, p.at!, 0, 0, () => 0.5);
  here(s2, f2[0].id, X + 3, Y);
  toNight(s2);
  const m2 = byId(s2, f2[0].id);
  m2.where = 'work';
  s2.magic.vamp.tick(s2.game.time);
  ok(m2.fight?.foe !== 'player' && s2.people.opinions.of(m2.p.id, s2.game.time) > 0, 'a vampire wanderer is one of the blood: let be, and welcomed');
  toDay(s2);
  ok(cursePallor(s2.player!) > 0, 'the wanderer\'s own face pales with the curse');
}

console.log('the hunters');
{
  const s = await play();
  turned(s);
  ok(s.player!.need(Magic).d.curses?.some((c) => c.type === 'vampirism') === true, 'the wanderer bears the Red Thirst');
  const { preyHere } = await import('../src/game/events/slayers');
  ok(preyHere(s.events, 'road').includes('vampire'), 'the Order of the Stake comes for one of the dead that walk');
}
finish('the vampires of the world');
