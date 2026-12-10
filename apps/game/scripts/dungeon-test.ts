/**
 * The places below as the wanderer meets them (docs/design/monsters.md, Locks, traps and hidden
 * things; Lairs that change): locked doors and chests picked, forced and opened with their key;
 * hidden doors, traps and caches noticed and searched for; traps stepped on, disarmed and set off
 * from a step away, and a deadly one; burglary in a town; residents killed for good, their rooms
 * filled again in time, and the dead of a crypt laid to rest; and the record saved and loaded.
 * npx tsx apps/game/scripts/dungeon-test.ts (exits non-zero on a failure).
 */
import { Conversation } from '../src/game/conversation';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Skills } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { readSave } from '../src/game/save';
import { folkOf } from '../src/game/dwellers';
import { PlaySession, type PlayOptions, type SessionWorld } from '../src/game/session';
import type { AnimalGroup, ChunkData, PlaceRoom, PlacedPerson, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const [X, Y] = (() => {
  const r = readSave(fixture);
  return [r.player.x, r.player.y];
})();
/** The crypt's level, below the ground (elevation 30 m: level 10). */
const Z = 8;
/** A hall of the crypt, 12 by 8 inside its walls, with a locked door east, a hidden door west, a second locked door south. */
const R = { x0: X - 6, y0: Y - 4, x1: X + 6, y1: Y + 4 };
const DOOR = { x: R.x1, y: Y }, DOOR2 = { x: X, y: R.y1 }, SECRET = { x: R.x0, y: Y }, CHEST_ROW = Y - 3;
const ROOM: PlaceRoom = {
  place: 'crypt1', kind: 'crypt', title: 'the crypt of the Test', z: Z, n: 1, x: R.x0 + 1, y: R.y0 + 1, w: R.x1 - R.x0 - 1, h: R.y1 - R.y0 - 1, name: 'A hall of tombs',
  notes: [
    { label: 'Creature', text: 'Three skeletons stand in their niches.' },
    { label: 'Trap', text: 'A false flagstone drops into a pit lined with rusted iron burial stakes.' },
  ],
};

function session(rooms: PlaceRoom[] = [ROOM]): PlaySession {
  const restore = readSave(fixture);
  const world: SessionWorld = {
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people: [], radius: 96 }),
    requestRooms: async () => rooms,
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
  };
  const o: PlayOptions = { site: { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite, tile: [X, Y], sites: [], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world, { openCity: async () => {}, toTitle() {} }, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  const wall = objectId('wall_stone')!;
  for (let cy = cy0 - 1; cy <= cy0 + 1; cy++) for (let cx = cx0 - 1; cx <= cx0 + 1; cx++) {
    const ground = new Uint8Array(N), object = new Uint8Array(N);
    const L = { z: Z, ground: new Uint8Array(N), object: new Uint8Array(N), area: new Uint16Array(N) };
    for (let k = 0; k < N; k++) {
      const x = cx * CHUNK + (k % CHUNK), y = cy * CHUNK + Math.floor(k / CHUNK);
      ground[k] = G('grass');
      // The crypt: its hall, and a passage round it outside its walls.
      if (x >= R.x0 - 2 && x <= R.x1 + 2 && y >= R.y0 - 2 && y <= R.y1 + 2) {
        L.ground[k] = G('floor_flags');
        const edge = (x === R.x0 || x === R.x1 || y === R.y0 || y === R.y1) && x >= R.x0 && x <= R.x1 && y >= R.y0 && y <= R.y1;
        if (edge) L.object[k] = wall;
        if (x === DOOR.x && y === DOOR.y) L.object[k] = objectId('door_locked')!;
        if (x === DOOR2.x && y === DOOR2.y) L.object[k] = objectId('door_locked')!;
        if (x === SECRET.x && y === SECRET.y) L.object[k] = objectId('door_secret')!;
        if (y === CHEST_ROW && x > R.x0 && x < R.x1 && (x - R.x0) % 2 === 0) L.object[k] = objectId('chest')!;
        if (y === Y + 3 && x === X - 3) L.object[k] = objectId('altar')!;
      }
      // A house above, east of the start, out of the crypt's way: its floor and a chest.
      if (x >= X + 20 && x <= X + 26 && y >= Y - 2 && y <= Y + 2) {
        ground[k] = G('floor_boards');
        if (y === Y - 2 && x > X + 20 && x < X + 26) object[k] = objectId('chest')!;
      }
    }
    s.map.add({ cx, cy, ground, object, area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [L], ms: 0 } as ChunkData);
  }
  s.field.stepMs = 0;
  s.field.workMs = 0;
  s.game.setFloor(Z);
  s.game.px = X;
  s.game.py = Y;
  return s;
}

/** Lets the session ask for the rooms about and take them. */
async function settle(s: PlaySession): Promise<void> {
  s.below.run();
  await new Promise((r) => setTimeout(r, 0));
  s.below.run();
}
const ids = (s: PlaySession, x: number, y: number) => s.field.actions(x, y).map((a) => a.id);
const obj = (s: PlaySession, x: number, y: number) => OBJECT_TILES[s.map.objectAt(x, y, Z)]?.name;
const listen = (s: PlaySession) => {
  const said: string[] = [];
  const say0 = s.game.say.bind(s.game);
  s.game.say = (t, tip, tone) => {
    said.push(t);
    say0(t, tip, tone);
  };
  return said;
};
const give = (s: PlaySession, id: string, o: Partial<ReturnType<typeof makeItem>> = {}) => s.player!.need(Inventory).d.items.push({ ...makeItem(id), ...o });
const skill = (s: PlaySession, id: string, v: number) => {
  s.player!.need(Skills).d.levels[id] = v;
};

console.log('locks');
{
  const s = session();
  await settle(s);
  const said = listen(s);
  s.game.px = DOOR.x - 1;
  ok(!s.game.move(1, 0) && said.some((t) => /The door is locked \((poor|common|fine|masterwork) lock\)/.test(t)), `a locked door will not open (${said.at(-1)})`);
  const acts = s.field.actions(DOOR.x, DOOR.y);
  ok(acts.some((a) => a.id === 'pick' && a.why === 'You have no lockpicks.') && acts.some((a) => a.id === 'force'), 'it can be picked (with lockpicks) or forced');
  skill(s, 'lockpicking', 100);
  give(s, 'lockpicks');
  for (let i = 0; i < 6 && obj(s, DOOR.x, DOOR.y) === 'door_locked'; i++) await s.field.act('pick', DOOR.x, DOOR.y);
  ok(obj(s, DOOR.x, DOOR.y) === 'door_open', 'picked, the door stands open');
  // A key from the place opens its other door, walked into.
  give(s, 'key', { opens: 'crypt1', name: 'key from the crypt' });
  s.game.px = DOOR2.x;
  s.game.py = DOOR2.y - 1;
  ok(ids(s, DOOR2.x, DOOR2.y).includes('unlock'), 'with its key, a door can be unlocked');
  s.game.move(0, 1);
  ok(obj(s, DOOR2.x, DOOR2.y) === 'door_open' || obj(s, DOOR2.x, DOOR2.y) === 'door', `walked into with the key, it unlocks (${obj(s, DOOR2.x, DOOR2.y)})`);
  // Chests: some locked below the land; a locked one keeps its things from the inventory screen.
  let locked: number | null = null;
  for (let x = R.x0 + 2; x < R.x1; x += 2) if (s.locks.lockAt(x, CHEST_ROW)) locked = x;
  ok(locked !== null, 'some chests below are locked');
  if (locked !== null) {
    ok(s.locks.shut(locked, CHEST_ROW, Z), 'a locked chest is shut');
    s.game.px = locked;
    s.game.py = CHEST_ROW + 1;
    skill(s, 'athletics', 100);
    give(s, 'crowbar');
    for (let i = 0; i < 6 && s.locks.shut(locked, CHEST_ROW, Z); i++) await s.field.act('force', locked, CHEST_ROW);
    ok(!s.locks.shut(locked, CHEST_ROW, Z) && s.sites.opened.has(`${locked},${CHEST_ROW},${Z}`), 'forced with a crowbar, the chest opens for good');
  }
}

console.log('\nhidden doors, traps and caches');
{
  const s = session();
  await settle(s);
  const said = listen(s);
  s.game.px = SECRET.x + 1;
  ok(!s.game.move(-1, 0) && said.at(-1) === 'A stone wall blocks the way.', 'a hidden door is taken for wall');
  skill(s, 'trapping', 100);
  ok(ids(s, s.game.px, s.game.py).includes('search'), 'the skill menu offers a search');
  for (let i = 0; i < 4 && obj(s, SECRET.x, SECRET.y) === 'door_secret'; i++) await s.field.act('search', s.game.px, s.game.py);
  ok(obj(s, SECRET.x, SECRET.y) === 'door', `searching finds the hidden door (${said.filter((t) => /hidden door/.test(t)).length} told)`);
  // The trap the key tells of: a false flagstone over a pit, in the hall.
  const traps = [...(s.hidden as unknown as { traps: Map<string, { x: number; y: number; kind: string; deadly: boolean }> }).traps.values()];
  ok(traps.length === 1 && traps[0].kind === 'pit', `the key's trap is laid in its room (${traps[0]?.kind}${traps[0]?.deadly ? ', deadly' : ''})`);
  const t = traps[0];
  s.game.px = t.x;
  s.game.py = t.y - 1;
  for (let i = 0; i < 4 && obj(s, t.x, t.y) !== 'trap_found'; i++) await s.field.act('search', s.game.px, s.game.py);
  ok(obj(s, t.x, t.y) === 'trap_found', 'searching finds the trap, and it is marked');
  ok(ids(s, t.x, t.y).includes('disarm') && ids(s, t.x, t.y).includes('prod'), 'a trap found can be disarmed, or set off from a step away');
  await s.field.act('disarm', t.x, t.y);
  ok(s.sites.traps.get(`${t.x},${t.y},${Z}`) === 'disarmed' && obj(s, t.x, t.y) === 'none', 'disarmed, it is harmless and gone from the map');
  // A cache: treasure hidden in a wall, found by searching.
  const things = [makeItem('ring')];
  const room = { ...ROOM, notes: [] };
  let hid = false;
  for (let i = 0; i < 40 && !hid; i++) hid = s.hidden.hideCache(room, things, () => (i === 0 ? 0.1 : 0.5));
  ok(hid && [...s.sites.caches.values()].some((c) => !c.found && c.items.length), 'treasure can be hidden in a cache');
  const [ck] = [...s.sites.caches.keys()];
  const [cx, cy] = ck.split(',').map(Number);
  s.game.px = cx;
  s.game.py = cy;
  for (let i = 0; i < 10 && !s.sites.caches.get(ck)?.found; i++) await s.field.act('search', cx, cy);
  ok(!!s.sites.caches.get(ck)?.found && obj(s, cx, cy) === 'cache' && s.game.ground.at(cx, cy).some((it) => it.def === 'ring'), 'searching finds the cache, and what is in it');
}
{
  // Stepping on a hidden trap: it goes off. A deadly one kills a slow wanderer.
  const s = session();
  await settle(s);
  s.hidden.actions(X, Y);
  const t = [...(s.hidden as unknown as { traps: Map<string, { x: number; y: number }> }).traps.values()][0];
  const h = s.player!.need(Health);
  const before = h.d.wounds.length;
  s.game.px = t.x;
  s.game.py = t.y - 1;
  skill(s, 'dodge', 0);
  s.game.move(0, 1);
  ok(s.sites.traps.get(`${t.x},${t.y},${Z}`) === 'sprung' && obj(s, t.x, t.y) === 'trap_sprung', 'stepped on unseen, the trap goes off, and is spent');
  ok(h.d.wounds.length > before || !!h.d.dead, `and it hurts (${h.d.dead ? 'dead' : `${h.d.wounds.length - before} wounds`})`);
  const s2 = session();
  const h2 = s2.player!.need(Health);
  skill(s2, 'dodge', 0);
  let dead = false;
  for (let i = 0; i < 20 && !dead; i++) {
    s2.hidden.spring({ k: `k${i}`, x: X, y: Y, z: Z, kind: 'blade', deadly: true, complex: false, inLock: false, text: 'A scything blade.' }, true);
    dead = !!h2.d.dead;
  }
  ok(dead, 'a deadly trap can kill outright');
}

console.log('\nburglary');
{
  const s = session([]);
  s.game.setFloor(null);
  s.game.sites.push({ id: 't1', name: 'Testham', tier: 'town', x: 0, y: 0, radiusM: 1e9 } as never);
  s.game.updateHud();
  let told = '';
  s.justice.burglary = (what: string) => {
    told = what;
    return 0;
  };
  let chest: number | null = null;
  for (let x = X + 21; x < X + 26; x++) if (s.locks.lockAt(x, Y - 2)) chest = x;
  if (chest === null) ok(true, 'no locked chest in the house this time (by its tiles)');
  else {
    s.game.px = chest;
    s.game.py = Y - 1;
    skill(s, 'athletics', 100);
    give(s, 'crowbar');
    for (let i = 0; i < 6 && s.locks.shut(chest, Y - 2, null); i++) await s.field.act('force', chest, Y - 2);
    ok(told === 'break into a chest', `forcing a chest in a house in a town is burglary (${told})`);
  }
}

console.log('\nresidents');
{
  const s = session();
  await settle(s);
  const gr: AnimalGroup = { id: 'r:crypt1:8:1:0:2900', species: 'skeleton', members: [{ x: X, y: Y, z: Z }, { x: X + 2, y: Y, z: Z }, { x: X + 4, y: Y, z: Z }], home: { x: X, y: Y, r: 6 }, water: null };
  let [g1] = s.residents.shape([gr]);
  ok(g1.id === 'r:crypt1:8:1:0:w0' && g1.members.length === 3, `the key's skeletons, under an id that keeps from week to week (${g1.id})`);
  for (let i = 0; i < 3; i++) s.residents.killed(g1.id);
  const d = s.sites.rooms.get('r:crypt1:8:1:0')!;
  ok(d.clearedAt === s.game.time, 'killed, the room is cleared');
  ok(s.residents.shape([{ ...gr, id: 'r:crypt1:8:1:0:2901' }]).length === 0, 'and the next week they do not come back');
  ok(/They lie dead now/.test(s.residents.told('r:crypt1:8:1:0', ROOM.notes[0].text)), `told: ${s.residents.told('r:crypt1:8:1:0', ROOM.notes[0].text)}`);
  // A crypt not laid to rest fills again with the dead within two weeks (the clock turned back on the record, rather than on the wanderer).
  const ago = (days: number) => {
    const r = s.sites.rooms.get('r:crypt1:8:1:0')!;
    if (r.clearedAt !== undefined) r.clearedAt -= days * 86400;
  };
  ago(15);
  [g1] = s.residents.shape([{ ...gr, id: 'r:crypt1:8:1:0:2903' }]);
  ok(!!g1 && g1.id === 'r:crypt1:8:1:0:w1' && ['skeleton', 'ghoul', 'wraith', 'barrow_wight'].includes(g1.species), `two weeks on, the restless dead are back (${g1?.members.length} ${g1?.species})`);
  ok(/made this place (its|their) lair/.test(s.residents.told('r:crypt1:8:1:0', ROOM.notes[0].text)), `told: ${s.residents.told('r:crypt1:8:1:0', ROOM.notes[0].text)}`);
  // Cleared again, and the dead laid to rest at the altar: only vermin come after.
  for (let i = 0; i < g1.members.length + 5; i++) s.residents.killed(g1.id);
  s.game.px = X - 3;
  s.game.py = Y + 2;
  ok(ids(s, X - 3, Y + 3).includes('rites'), 'with its dead cleared, they can be laid to rest at the altar');
  s.player!.need(Skills).d.knowledge['theology:test'] = { kind: 'theology', of: 'test', level: 60 };
  for (let i = 0; i < 10 && !s.sites.places.get('crypt1')?.cleansed; i++) await s.field.act('rites', X - 3, Y + 3);
  ok(!!s.sites.places.get('crypt1')?.cleansed, 'the rites done, the crypt is cleansed');
  ago(70);
  const [g2] = s.residents.shape([{ ...gr, id: 'r:crypt1:8:1:0:2915' }]);
  ok(!g2 || ['giant_rat', 'giant_centipede'].includes(g2.species), `cleansed, only vermin move in (${g2?.species ?? 'none'})`);
  // Saved and loaded.
  const snap = s.snapshot();
  ok(!!snap.places?.sites?.rooms['r:crypt1:8:1:0'] && !!snap.places.sites.places.crypt1?.cleansed, 'the record is saved with the game');
}

console.log('\npeople in the places');
{
  const words = (t: string) => {
    const f = folkOf(t);
    return f ? `${f.n} ${f.folk.id}` : 'none';
  };
  ok(words('Three bandits have made a camp here, playing dice by a stolen lantern.') === '3 bandits', `three bandits (${words('Three bandits have made a camp here, playing dice by a stolen lantern.')})`);
  ok(words('A hermit lives here and claims to be the last lord of the house.') === '1 hermit', 'a hermit');
  ok(words('A band of stragglers from a routed mercenary company argues over who eats next.') === '4 deserters', `a band of stragglers (${words('A band of stragglers from a routed mercenary company argues over who eats next.')})`);
  ok(words('Soldiers dicing for next month\'s pay, which has not arrived.') === '3 soldiers', `soldiers dicing (${words('Soldiers dicing for next month\'s pay, which has not arrived.')})`);
  ok(words('A pack of wolves dens among the fallen stones.') === 'none', 'wolves are the beasts\' (worker/denizens.ts)');
  const tower: PlaceRoom = { ...ROOM, place: 'tower1', kind: 'tower', title: 'the tower of the Test', notes: [{ label: 'Creature', text: 'Three bandits have made a camp here, playing dice by a stolen lantern.' }, { label: 'Creature', text: 'A hermit lives here and claims to be the last lord of the house.' }] };
  const s = session([tower]);
  await settle(s);
  const folk = s.dwellers.people();
  const bandits = folk.filter((p) => p.template === 'bandit'), hermit = folk.filter((p) => p.trade === 'hermit');
  ok(bandits.length === 3 && hermit.length === 1, `the tower's people: ${folk.map((p) => `${p.name} (${p.trade})`).join(', ')}`);
  ok(bandits.every((p) => p.homeId === bandits[0].homeId && p.at && p.at.z === Z && p.at.x > R.x0 && p.at.x < R.x1), 'the bandits a band, standing in their room');
  for (const p of bandits) s.people.dead.add(p.id);
  s.dwellers.people();
  const d = s.sites.rooms.get('r:tower1:8:1:0')!;
  ok(d.clearedAt === s.game.time && s.dwellers.people().every((p) => p.template !== 'bandit'), 'killed, they stay dead, and the room is cleared');
  // Filled again in time: in a tower, by people or beasts.
  d.clearedAt! -= 70 * 86400;
  const again = s.dwellers.people().filter((p) => p.trade !== 'hermit');
  const r2 = s.sites.rooms.get('r:tower1:8:1:0')!;
  const news = s.talking.placeNews();
  ok(news.some((t) => /have moved into the tower of the Test, close by/.test(t)), `and it is talked of: ${news.join(' / ')}`);
  ok(r2.wave === 1 && r2.species.startsWith('folk:') && again.length === r2.n, `a room people lived in is taken by people again: ${r2.n} ${r2.species.slice(5)} (${s.residents.told('r:tower1:8:1:0', tower.notes[0].text)})`);
}

console.log('\nthe heart of a curse');
{
  const heart: PlaceRoom = { ...ROOM, place: 'heart1', kind: 'ruin', title: 'the Burnt Hall', cursed: true, notes: [{ label: 'Creature', text: 'Three skeletons stand in their niches.' }] };
  const s = session([heart]);
  await settle(s);
  s.sites.rooms.set('r:heart1:8:1:0', { species: 'skeleton', n: 3, dead: 3, since: 0, clearedAt: s.game.time });
  const lift = s.field.actions(s.game.px, s.game.py).find((a) => a.id === 'rites');
  ok(!!lift && /^Lift the curse on this place/.test(lift.label), `cleared, the curse can be lifted where the wanderer stands: "${lift?.label}"`);
  s.player!.need(Skills).d.knowledge['theology:test'] = { kind: 'theology', of: 'test', level: 60 };
  for (let i = 0; i < 10 && !s.sites.places.get('heart1')?.cleansed; i++) await s.field.act('rites', s.game.px, s.game.py);
  ok(!!s.sites.places.get('heart1')?.cleansed && s.talking.placeNews().some((t) => /curse on the Burnt Hall is lifted/.test(t)), `lifted, and talked of: ${s.talking.placeNews().join(' / ')}`);
}

console.log('\na labyrinth (D3)');
{
  // The keeper's hall (the crypt's hall), its gate in the wall north of it, and the heart beyond.
  const GATE = { x: X, y: R.y0 };
  const hall: PlaceRoom = { ...ROOM, place: 'c1/labyrinth', kind: 'labyrinth', title: 'the Labyrinth of Test', name: "The keeper's hall", notes: [{ label: 'Keeper', text: 'The keeper of the labyrinth.' }] };
  const heart: PlaceRoom = { ...ROOM, place: 'c1/labyrinth', kind: 'labyrinth', title: 'the Labyrinth of Test', n: 2, x: X - 1, y: R.y0 - 2, w: 3, h: 1, name: 'The heart of the labyrinth', notes: [] };
  const s = session([hall, heart]);
  s.map.setObjectAt(GATE.x, GATE.y, Z, objectId('door_locked')!);
  await settle(s);
  const said = listen(s);
  // The keeper on watch, at the table in the hall; and a cooper of the town, there too.
  const folk = (id: string, name: string, trade: string, at: { x: number; y: number }, keeper?: number): PlacedPerson => {
    const spot = { x: at.x, y: at.y, z: Z };
    return {
      id, name, given: name.split(' ')[0], female: false, age: 40, culture: 0, people: 'the folk', trade, role: 'head', traits: [], means: 'middling',
      household: `the household of ${name}`, homeId: id.split('#')[0], ties: [], template: keeper !== undefined ? 'guard' : 'craft', day: 0,
      plan: [{ from: 0, to: 24, act: 'work', place: 'work', at: spot }], home: spot, at: spot, facing: 's', ...(keeper !== undefined ? { keeperOf: { site: 'c1', slot: keeper } } : {}),
      look: { kind: 'human', skin: '#d8b090', hair: '#5a3a20', hairStyle: 'short', beard: 'none', cloth: ['#7a6a50', '#6a5a46', '#4e5a3e'] },
    } as PlacedPerson;
  };
  const kp = folk('c1/000001#0#0', 'Oswin Hale', 'keeper of the labyrinth', { x: X + 3, y: Y + 1 }, 0);
  const cooper = folk('c1/000002#0#0', 'Bran Tull', 'cooper', { x: X - 3, y: Y + 1 });
  s.labyrinths.observe([kp, cooper]);
  // (Kept as the worker would keep placing them.)
  const extra0 = s.people.extra;
  s.people.extra = (pg) => [...extra0(pg), kp, cooper];
  const keeper = s.people.bring(kp, s.game, kp.at!, 0, 1, () => 0.5)!;
  s.people.bring(cooper, s.game, cooper.at!, 0, 1, () => 0.5);
  ok(!!keeper && s.labyrinths.onWatch('c1/labyrinth') === keeper, `a keeper of the town on watch at the table (${keeper?.p.name})`);
  const money = () => s.player!.need(Inventory).money();
  const step = (x: number, y: number) => {
    s.game.px = x;
    s.game.py = y;
    s.labyrinths.run();
  };
  step(X, Y);
  ok(said.some((t) => /of the Labyrinth of Test, on watch, looks up from his book\. "The fee is .*the city pays you its purse/.test(t)), `the keeper on watch tells the fee, the purse and the book: ${said.at(-1)}`);
  step(X, GATE.y + 1);
  ok(/The gate is locked\. "The fee is/.test(s.labyrinths.bump(GATE.x, GATE.y) ?? ''), 'the gate is locked, and the keeper asks the fee');
  give(s, 'key', { opens: 'c1/labyrinth', name: 'key from the Labyrinth of Test' });
  const acts = ids(s, GATE.x, GATE.y);
  ok(acts.includes('lab-pay') && !acts.includes('unlock'), `a key found in the maze does not open the gate; the fee does (${acts.join(', ')})`);
  give(s, 'coins', { qty: 100 });
  const before = money();
  await s.field.act('lab-pay', GATE.x, GATE.y);
  ok(obj(s, GATE.x, GATE.y) === 'door_open' && before - money() === 30, `paid (${before - money()} copper), the keeper opens the gate`);
  step(X, GATE.y - 1);
  step(X, GATE.y - 2);
  ok(said.some((t) => /You stand at the heart of the Labyrinth of Test/.test(t)), 'the heart reached');
  s.game.time += 2 * 3600;
  const mid = money();
  step(X, Y);
  ok(money() - mid === 500 && s.labyrinths.record.length === 1 && s.labyrinths.record[0].paid && s.labyrinths.record[0].hours === 2, `come back out from the heart: written in the book and paid the purse (${money() - mid}): ${said.at(-1)}`);
  ok(obj(s, GATE.x, GATE.y) === 'door_locked', 'and the keeper locks the gate behind');
  // The fee paid by talking to the keeper (from play, 9 December 2026), not only at the gate.
  {
    const talk = new Conversation(s, keeper);
    const o = talk.options().find((x) => x.id === 'lab-pay');
    ok(!!o && !o.why, `the keeper asked in talk to let the wanderer in (${o?.label})`);
    const m0 = money();
    talk.ask('lab-pay');
    ok(obj(s, GATE.x, GATE.y) === 'door_open' && m0 - money() === 30 && /the gate is open/.test(talk.lines.at(-1)?.text ?? ''), `paid in talk, the gate opened: "${talk.lines.at(-1)?.text}"`);
    ok(talk.options().find((x) => x.id === 'lab-pay')?.why === 'You have paid; the gate is open to you.', 'not asked to pay twice');
    talk.ask('lab-book');
    ok(/names since the book was begun/.test(talk.lines.at(-1)?.text ?? '') && /Yours is here too, once: 2 hours/.test(talk.lines.at(-1)?.text ?? ''), `the book told of: "${talk.lines.at(-1)?.text}"`);
    (s.labyrinths as unknown as { paid: string | null }).paid = null;
    s.map.setObjectAt(GATE.x, GATE.y, Z, objectId('door_locked')!);
    // A keeper on watch a few paces from the table still keeps the gate; one off watch does not.
    const at = { x: keeper.x, y: keeper.y };
    keeper.x += 4;
    ok(s.labyrinths.onWatch('c1/labyrinth') === keeper, 'a keeper a few paces from the table is still on watch');
    keeper.x = at.x;
    const stop = keeper.stop;
    keeper.stop = { ...stop!, act: 'meal' };
    ok(s.labyrinths.onWatch('c1/labyrinth') === null, 'a keeper at their meal is not on watch');
    keeper.stop = stop;
  }
  // Kept in the save.
  const t = new (s.labyrinths.constructor as new (x: PlaySession) => typeof s.labyrinths)(s);
  t.import(JSON.parse(JSON.stringify(s.labyrinths.export())));
  ok(t.record.length === 1 && t.record[0].place === 'c1/labyrinth', 'the record is kept in the save');
  // With no keeper on watch: the gate cannot be paid for.
  keeper.where = 'asleep';
  const none = s.field.actions(GATE.x, GATE.y).find((a) => a.id === 'lab-pay');
  ok(!!none?.why && /No keeper is on watch/.test(none.why) && /no keeper is at the table/.test(s.labyrinths.bump(GATE.x, GATE.y) ?? ''), `no keeper on watch: the gate stays locked (${none?.why})`);
  keeper.where = 'work';
  // In again without the keeper's leave (the gate picked): no name in the book, no purse.
  s.map.setObjectAt(GATE.x, GATE.y, Z, objectId('door_open')!);
  step(X, GATE.y - 1);
  ok(said.some((t2) => /without the keeper's leave/.test(t2)), 'in without paying: told the book is not for them');
  step(X, GATE.y - 2);
  const mid2 = money();
  step(X, Y);
  ok(money() === mid2 && s.labyrinths.record.length === 2 && !s.labyrinths.record[1].paid && /does not pick up his pen/.test(said.at(-1) ?? ''), `out from the heart unpaid: no purse, not in the book (${said.at(-1)})`);
  // The keeper dies: another of the town is made keeper at the watch, and placed so.
  s.people.kill(keeper);
  s.labyrinths.run();
  const ap = s.labyrinths.appointed();
  ok(ap['c1/000002#0#0']?.slot === 0 && /Bran Tull, a cooper, is to keep the labyrinth's gate in the place of Oswin Hale/.test(said.join(' ')), `the keeper dead, a townsman made keeper in his place: ${said.filter((t) => /Word goes round/.test(t)).join('')}`);
  const t2 = new (s.labyrinths.constructor as new (x: PlaySession) => typeof s.labyrinths)(s);
  t2.import(JSON.parse(JSON.stringify(s.labyrinths.export())));
  ok(t2.appointed()['c1/000002#0#0']?.site === 'c1', 'and kept in the save, for the worker to place him at the gate');
}

console.log(failures ? `\n${failures} failed` : '\nall dungeon tests passed');
process.exit(failures ? 1 : 0);
