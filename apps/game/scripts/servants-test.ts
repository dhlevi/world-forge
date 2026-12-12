/**
 * Magic, stage M5 (docs/design/magic.md): the compounds of three (Firestorm, Tempest, Permafrost,
 * Plague, Nightmare, Rift); the dead raised and a beast summoned to serve, following, fighting,
 * waiting and released; wards on others; a counterspell against a hostile mage's spell; stone to
 * mud, a pit dug, levitation and falling slowly; names in the caster's tongue; a curse on a beast;
 * and what is saved.
 * npx tsx apps/game/scripts/servants-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Magic, Pools, Skills, Traits, type SpellData } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { complexity, spellFault } from '../src/rules/magic';
import { healthOf } from '../src/world/folk-fight';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { PlacedPerson, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];

const person = (id: string, dx: number, dy: number): PlacedPerson => {
  const at = { x: X + dx, y: Y + dy, z: null };
  return {
    id, name: `${id} Holt`, given: id, female: false, age: 30, culture: 0, people: 'the folk', trade: 'farmer', role: 'head', traits: [], means: 'middling',
    household: `the household of ${id}`, homeId: `h-${id}`, ties: [], template: 'craft', day: 0,
    plan: [{ from: 0, to: 24, act: 'work', place: 'out', at }], home: at, at, facing: 's',
    look: { kind: 'human', skin: '#d8b090', hair: '#5a3a20', hairStyle: 'short', beard: 'none', cloth: ['#7a6a50', '#6a5a46', '#4e5a3e'] },
  };
};

async function play(people: PlacedPerson[] = []): Promise<PlaySession> {
  const restore = readSave(fixture);
  const world: SessionWorld = {
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people, radius: 96 }),
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
  };
  const host = { openCity: async () => {}, toTitle() {}, mercy() {} } satisfies SessionHost;
  const site = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;
  const o: PlayOptions = { site, tile: [restore.player.x, restore.player.y], sites: [], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world, host, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let cy = cy0 - 2; cy <= cy0 + 2; cy++) for (let cx = cx0 - 2; cx <= cx0 + 2; cx++) {
    s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [] } as never);
  }
  s.game.z = null;
  s.state.mode = 'local';
  s.game.ambient = { light: 1, range: 30 };
  s.field.stepMs = 0;
  s.advance(1);
  for (let i = 0; i < 20 && s.people.size < people.length; i++) await new Promise((r) => setTimeout(r, 5));
  s.advance(1);
  s.game.refresh();
  // Long study is not broken off by hunger and weariness here (the needs are tested elsewhere).
  (s.field as unknown as { danger: () => string | null }).danger = () => null;
  return s;
}


/** A keen mind and a strong will (or not), rested, with coin. */
function scholar(s: PlaySession, int = 15, will = 14): void {
  const a = s.player!, t = a.need(Traits).d.traits;
  t.intelligence = int;
  t.willpower = will;
  const P = a.need(Pools).d;
  for (const p of [P.mentBurst, P.mentDay, P.physBurst, P.physDay]) p.value = p.max;
  a.need(Inventory).earn(5000);
  a.need(Skills).language('0', 'Common', 60, 50);
}
const rolls = (s: PlaySession, n: number) => {
  s.player!.need(Skills).d100 = () => n;
};
const lately = (s: PlaySession) => s.hud.log.slice(-8).map((l) => l.text).join(' | ');



/** A mage who knows these parts, with keen mind and will, rested. */
function mage(s: PlaySession, levels: Record<string, number>, parts: { elements?: string[]; effects?: string[]; emits?: string[] }): Magic {
  const a = s.player!;
  scholar(s, 16, 15);
  a.remove(Magic);
  for (const [k, v] of Object.entries(levels)) a.need(Skills).d.levels[`spell.${k}`] = v;
  const m = s.magic.ensure()!;
  for (const e of parts.elements ?? []) m.learn('elements', e);
  for (const e of parts.effects ?? []) m.learn('effects', e);
  for (const e of parts.emits ?? []) m.learn('emits', e);
  return m;
}
const rest = (s: PlaySession) => {
  const P = s.player!.need(Pools).d;
  for (const p of [P.mentBurst, P.mentDay, P.physBurst, P.physDay]) p.value = p.max;
};
const give = (s: PlaySession, id: string, o: Parameters<typeof makeItem>[1] = {}) => {
  const it = makeItem(id, o);
  s.player!.need(Inventory).stow(it);
  return it;
};

const S = (o: Partial<SpellData>): SpellData => ({ name: 'Test', effect: 'harm', elements: ['fire'], emit: 'target', duration: 'instant', power: 3, components: ['signs'], ...o });
const ALL = { elements: ['fire', 'wind', 'earth', 'water', 'sound', 'time', 'life', 'death', 'curse', 'mind', 'dark', 'space', 'spirit', 'telekinetic'], effects: ['harm', 'create', 'shape', 'protect', 'alter', 'bind', 'unbind', 'sense'], emits: ['target', 'touch', 'self', 'wall', 'ground', 'burst'] };
const LV = { evocation: 90, conjuration: 90, transmutation: 90, necromancy: 90, enchantment: 90, abjuration: 90, illusion: 90 };

// ---- The terms -----------------------------------------------------------------------------------

{
  ok(!!spellFault(S({ elements: ['fire', 'mind', 'acid'] })), 'three elements must make a named compound');
  const fs = S({ elements: ['fire', 'wind', 'earth'], emit: 'burst' });
  ok(spellFault(fs) === null, `a Firestorm is sound (${spellFault(fs)})`);
  ok(complexity(fs) > complexity(S({ elements: ['fire', 'wind'], emit: 'burst' })), 'three elements are dearer than two');
  ok(spellFault(S({ effect: 'create', elements: ['water', 'earth', 'time'], form: 'frozen', emit: 'wall', duration: 'lasting' })) === null, 'Permafrost may be lasting');
  ok(!!spellFault(S({ duration: 'lasting' })) && spellFault(S({ effect: 'bind', elements: ['death'], emit: 'touch', duration: 'lasting' })) === null, 'a firebolt may not be lasting; the raised dead may');
}

// ---- The compounds -------------------------------------------------------------------------------

{
  const s = await play([person('Ada', 0, 3), person('Bel', 1, 4)]);
  mage(s, LV, ALL);
  const g = s.game;
  (g.dice as unknown as { random: () => number }).random = () => 0;
  rolls(s, 5);
  // Firestorm on the grass.
  rest(s);
  s.magic.cast(S({ name: 'Firestorm', elements: ['fire', 'wind', 'earth'], emit: 'burst', power: 2 }), { kind: 'tile', x: X - 3, y: Y - 3 });
  ok(/fire/.test(lately(s)) && /Cinders/.test(lately(s)), `a Firestorm rains cinders (${lately(s).slice(-160)})`);
  // Tempest: stuns, and leaps on.
  const [ada, bel] = [...s.people.all()];
  rest(s);
  s.magic.cast(S({ name: 'Tempest', elements: ['wind', 'water', 'sound'], power: 3 }), { kind: 'foe', f: { kind: 'person', r: ada } });
  ok(healthOf(ada, g.time).d.wounds.length > 0 && /leaps on/.test(lately(s)) && healthOf(bel, g.time).d.wounds.length > 0, `a Tempest strikes and leaps on (${lately(s).slice(-200)})`);
  // Plague.
  for (const r of [ada, bel]) {
    r.plight = undefined;
    r.fight = null;
  }
  bel.x = X;
  bel.y = Y + 3;
  rest(s);
  s.magic.cast(S({ name: 'Plague', elements: ['life', 'death', 'curse'], power: 3 }), { kind: 'foe', f: { kind: 'person', r: bel } });
  ok(s.epidemics.sick.get(bel.p.id)?.id === 'plague', `a Plague sickens (${lately(s).slice(-120)})`);
  // Nightmare.
  (g.dice as unknown as { random: () => number }).random = () => 0.95;
  ada.plight = undefined;
  ada.x = X + 1;
  ada.y = Y + 3;
  rest(s);
  s.magic.cast(S({ name: 'Nightmare', effect: 'bind', elements: ['mind', 'dark', 'sound'], power: 6 }), { kind: 'foe', f: { kind: 'person', r: ada } });
  ok(s.cursing.people.get(ada.p.id)?.type === 'sleepless' && /terror/.test(lately(s)), `a Nightmare terrifies, and spoils the night (${lately(s).slice(-120)})`);
  // Permafrost, lasting, with an anchor.
  give(s, 'gem');
  rest(s);
  s.magic.cast(S({ name: 'Permafrost', effect: 'create', elements: ['water', 'earth', 'time'], form: 'frozen', emit: 'wall', duration: 'lasting', power: 3 }), { kind: 'tile', x: X - 4, y: Y + 2 });
  ok(/will not melt/.test(lately(s)) && !s.player!.need(Inventory).d.items.some((i) => i.def === 'gem'), `a Permafrost wall, anchored (${lately(s).slice(-140)})`);
  // Rift reaches far.
  const rift = S({ name: 'Rift', effect: 'shape', elements: ['space', 'time', 'spirit'], power: 3 });
  ok(s.magic.reach(rift, { kind: 'tile', x: X, y: Y + 20 }).why === null || /see/.test(s.magic.reach(rift, { kind: 'tile', x: X, y: Y + 20 }).why ?? ''), 'a Rift reaches twenty paces');
  ok(!!s.magic.reach(S({ effect: 'shape', elements: ['space'] }), { kind: 'tile', x: X, y: Y + 20 }).why, 'a plain step does not');
}

// ---- Servants --------------------------------------------------------------------------------------

{
  const s = await play([person('Cob', 3, 3)]);
  mage(s, LV, ALL);
  const g = s.game, V = s.servants;
  rolls(s, 5);
  const raise = S({ name: 'Raise the Dead', effect: 'bind', elements: ['death'], emit: 'touch', duration: 'hour' });
  g.ground.put(X, Y + 1, [makeItem('corpse', { name: 'body of Ada Holt' })]);
  rest(s);
  s.magic.cast(raise, { kind: 'tile', x: X, y: Y + 1 });
  const a = s.fauna.at(X, Y + 1);
  ok(V.list.length === 1 && !!a?.servant && a.s.id === 'risen_dead', `the dead raised (${lately(s).slice(-120)})`);
  ok(!g.ground.at(X, Y + 1).some((i) => i.def === 'corpse'), 'the body is gone from the ground');
  // A lasting one needs an anchor; and only two at Necromancy 90.
  g.ground.put(X - 1, Y + 1, [makeItem('corpse', { name: 'body of Bel Holt' })]);
  rest(s);
  s.magic.cast({ ...raise, duration: 'lasting' }, { kind: 'tile', x: X - 1, y: Y + 1 });
  ok(V.list.length === 1 && /anchor/.test(lately(s)), 'a lasting raising wants an anchor');
  give(s, 'gem');
  rest(s);
  s.magic.cast({ ...raise, duration: 'lasting' }, { kind: 'tile', x: X - 1, y: Y + 1 });
  ok(V.list.length === 2 && V.list[1].until === -1, 'with a gemstone, it serves until destroyed');
  g.ground.put(X - 1, Y, [makeItem('carcass', { name: 'dead boar' })]);
  rest(s);
  s.magic.cast(raise, { kind: 'tile', x: X - 1, y: Y });
  ok(V.list.length === 2 && /cannot hold/.test(lately(s)), 'no more than two');
  // It follows.
  g.py = Y - 6;
  for (let i = 0; i < 8; i++) s.advance(2);
  ok(Math.max(Math.abs(a!.x - g.px), Math.abs(a!.y - g.py)) <= 3, `it follows (${a!.x - X},${a!.y - Y})`);
  // It fights one who fights the wanderer.
  const cob = [...s.people.all()][0];
  cob.x = a!.x + 1;
  cob.y = a!.y;
  s.strife.start(cob, 'brawl', 'player', g.time);
  (g.dice as unknown as { random: () => number }).random = () => 0.1;
  for (let i = 0; i < 6; i++) {
    cob.x = a!.x + 1;
    cob.y = a!.y;
    s.servants.tick(g.time);
  }
  ok(healthOf(cob, g.time).d.wounds.length > 0, `it strikes the wanderer's foe (${lately(s).slice(-140)})`);
  // Commands.
  const acts = V.actions(a!.x, a!.y);
  ok(acts.some((x) => x.id === 'serve-wait') && acts.some((x) => x.id === 'serve-release'), 'it can be told to wait, or released');
  await V.act('serve-wait', a!.x, a!.y);
  ok(!!V.list[0].wait, 'told to wait, it waits');
  // Wards on others: on the servant, and on a person.
  rest(s);
  s.magic.cast(S({ name: 'Ward of Fire', effect: 'protect', elements: ['fire'], emit: 'target', duration: 'hour' }), { kind: 'foe', f: { kind: 'person', r: cob } });
  ok((cob.actor.get(Magic)?.ward('burn', g.time) ?? 1) < 1, `a ward laid on another person (${lately(s).slice(-100)})`);
  // Saved.
  const saved = V.export();
  V.import(saved);
  ok(V.list.length === 2 && !!V.list[0].wait, 'the servants are saved');
  await V.act('serve-release', a!.x, a!.y);
}

{
  // Summoning a beast; a curse on a beast.
  const s = await play();
  mage(s, LV, ALL);
  const g = s.game;
  s.fauna.pin({ id: 'test:boar', species: 'boar', members: [{ x: X, y: Y + 3, z: null }], home: { x: X, y: Y + 3, r: 1 }, water: null }, g);
  s.fauna.pin({ id: 'test:wolf', species: 'wolf', members: [{ x: X - 2, y: Y + 3, z: null }], home: { x: X - 2, y: Y + 3, r: 1 }, water: null }, g);
  const boar = s.fauna.at(X, Y + 3)!, wolf = s.fauna.at(X - 2, Y + 3)!;
  rolls(s, 5);
  rest(s);
  s.magic.cast(S({ name: 'Call Beast', effect: 'bind', elements: ['life', 'spirit'], power: 8, duration: 'hour' }), { kind: 'foe', f: { kind: 'beast', a: boar } });
  ok(!!boar.servant && s.servants.list.some((r) => r.kind === 'summoned'), `a boar summoned to serve (${lately(s).slice(-120)})`);
  rest(s);
  s.magic.cast(S({ name: 'The Evil Eye', effect: 'bind', elements: ['curse'], power: 2, curse: { type: 'ill-luck', lift: 'magic' } }), { kind: 'foe', f: { kind: 'beast', a: wolf } });
  ok(wolf.cursed === 'ill-luck' && wolf.spell?.kind === 'slowed', `a curse on a wolf slows it (${lately(s).slice(-100)})`);
}

// ---- Counterspells, the ground, the air, names --------------------------------------------------------

{
  const s = await play();
  mage(s, LV, ALL);
  const g = s.game, a = s.player!;
  rolls(s, 5);
  rest(s);
  s.magic.cast(S({ name: 'Counterspell', effect: 'unbind', elements: ['spirit'], emit: 'self', duration: 'minutes' }), { kind: 'self' });
  ok(!!a.get(Magic)?.has('counter', g.time), `a counterspell held ready (${lately(s).slice(-100)})`);
  const bolt = S({ name: 'Firebolt' });
  const wounds = a.get(Health)?.d.wounds.length ?? 0;
  s.say(s.magic.castAt(bolt, 3, 'the mage'));
  ok(/comes apart/.test(lately(s)) && (a.get(Health)?.d.wounds.length ?? 0) === wounds && !a.get(Magic)?.has('counter', g.time), 'it answers a hostile spell, and is spent');
  s.say(s.magic.castAt(bolt, 3, 'the mage'));
  ok((a.get(Health)?.d.wounds.length ?? 0) > wounds, `without one, the spell strikes (${lately(s).slice(-100)})`);
  // Stone to mud.
  const gravel = GROUND_TILES.findIndex((t) => t.name === 'gravel');
  g.map.setGroundAt(X, Y + 2, gravel);
  rest(s);
  s.magic.cast(S({ name: 'Stone to Mud', effect: 'alter', elements: ['earth'], emit: 'target', duration: 'minutes' }), { kind: 'tile', x: X, y: Y + 2 });
  ok(GROUND_TILES[g.map.ground(X, Y + 2)]?.name === 'mud', `stone softened to mud (${lately(s).slice(-100)})`);
  s.advance(700);
  ok(GROUND_TILES[g.map.ground(X, Y + 2)]?.name === 'gravel', 'and hard again in its time');
  // A pit.
  rest(s);
  s.magic.cast(S({ name: 'Earth Shaped', effect: 'shape', elements: ['earth'] }), { kind: 'tile', x: X - 1, y: Y + 2 });
  ok(OBJECT_TILES[g.map.objectAt(X - 1, Y + 2, null)]?.name === 'pit_dug', `a pit dug (${lately(s).slice(-100)})`);
  // Levitation: no glyph goes off underfoot.
  rest(s);
  s.magic.cast(S({ name: 'Rise', effect: 'shape', elements: ['telekinetic'], emit: 'self', duration: 'minute' }), { kind: 'self' });
  ok(s.magic.levitating(), `floating (${lately(s).slice(-100)})`);
  s.placed.set(S({ name: 'Glyph of Fire', emit: 'placed', duration: 'hours', when: 'cross', who: 'all' }), 3, X, Y + 1, 3600);
  s.placed.list[0].rest = 0;
  const w0 = a.get(Health)?.d.wounds.length ?? 0;
  g.onStep(X, Y + 1, null);
  ok((a.get(Health)?.d.wounds.length ?? 0) === w0, 'floating over a glyph does not set it off');
  // Falling slowly.
  rest(s);
  s.magic.cast(S({ name: 'Feather', effect: 'alter', elements: ['wind'], emit: 'self', duration: 'minutes' }), { kind: 'self' });
  ok((a.get(Health)?.fall(12, 'a test', g.time) ?? [1]).length === 0, 'falling slowly, a fall does no harm');
  // Names in the caster's tongue.
  const n = s.magic.nameFor(S({ name: '' }));
  ok(/Bolt/.test(n), `a name for a spell (${n})`);
}

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
