/**
 * Magic, stage M1 (docs/design/magic.md; rules/magic.ts, game/magic.ts): the parts sound and every
 * school's first spells its own; a mage's knowledge from their spellcraft; casting at a beast, a
 * person and oneself, with its cost, overcasting and miscasts; wards, a light, walls, sleep and
 * undoing, healing, haste, the veil and a step through space; spells running out; spellcraft
 * written into a book; and what is saved.
 * npx tsx apps/game/scripts/magic-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Actor } from '../src/actors/actor';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Magic, Pools, Skills, Traits, type SpellData } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { checkParts, complexity, ELEMENTS, maxComplexity, SCHOOLS, schoolOf } from '../src/rules/magic';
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
  return s;
}

/** Makes the wanderer a mage of these schools (skill levels), with a keen mind. */
function mage(s: PlaySession, schools: Record<string, number>): Magic {
  const a = s.player!;
  a.remove(Magic);
  for (const [k, v] of Object.entries(schools)) a.need(Skills).d.levels[`spell.${k}`] = v;
  a.need(Traits).d.traits.intelligence = 16;
  a.need(Traits).d.traits.willpower = 15;
  rest(s);
  return s.magic.ensure()!;
}
/** Fresh pools, rested, fed and watered. */
function rest(s: PlaySession): void {
  const P = s.player!.need(Pools).d;
  for (const p of [P.mentBurst, P.mentDay, P.physBurst, P.physDay]) p.value = p.max;
}
/** Teaches spells of the schools' lists by name, with their parts. */
function teach(s: PlaySession, names: string[]): void {
  const m = s.player!.need(Magic);
  for (const sc of SCHOOLS) for (const sp of sc.spells) if (names.includes(sp.name)) {
    const { rank: _r, ...spell } = sp;
    void _r;
    for (const e of spell.elements) m.learn('elements', e);
    m.learn('effects', spell.effect);
    m.learn('emits', spell.emit);
    m.memorise(spell);
  }
}
const rolls = (s: PlaySession, n: number) => {
  s.player!.need(Skills).d100 = () => n;
};
const spell = (s: PlaySession, name: string): SpellData => s.magic.known().find((k) => k.sp.name === name)!.sp;
const last = (s: PlaySession) => s.hud.log[s.hud.log.length - 1]?.text ?? '';
/** The last few lines of the log, as one (what a beast did after may follow the casting's line). */
const lately = (s: PlaySession) => s.hud.log.slice(-8).map((l) => l.text).join(' | ');
const inv = (s: PlaySession) => s.player!.need(Inventory);

console.log('the parts');
{
  ok(!checkParts().length, `the parts are sound (${checkParts().join('; ') || 'no faults'})`);
  ok(ELEMENTS.length === 16 && !ELEMENTS.some((e) => e.id === 'ice') && !!ELEMENTS.find((e) => e.id === 'water')?.forms?.some((f) => f.id === 'frozen'), 'sixteen elements, Water with its frozen form (no Ice)');
  ok(SCHOOLS.length === 9 && SCHOOLS.some((x) => x.id === 'restoration'), 'nine schools, Restoration among them');
  ok(SCHOOLS.every((sc) => sc.spells.every((sp) => schoolOf(sp) === sc.id)), 'every school\'s first spells are its own');
  ok(maxComplexity(20) >= 10 && maxComplexity(60) > maxComplexity(20), `a skill of 20 holds complexity ${maxComplexity(20)}, of 60 ${maxComplexity(60)}`);
}

console.log('a mage, and casting at a beast');
{
  const s = await play();
  inv(s).d.items.push({ ...makeItem('spell_book'), loc: { at: 'pack' } } as never);
  const m = mage(s, { evocation: 30 });
  const names = s.magic.known().map((k) => k.sp.name);
  ok(names.includes('Firebolt') && names.includes('Frost Dart') && !names.includes('Spray of Acid'), `an evoker knows the first spells of their school (${names.join(', ')})`);
  ok(m.knows('elements', 'fire') && m.knows('effects', 'harm') && m.knows('emits', 'target'), 'and their parts');
  ok((inv(s).d.items.find((i) => i.def === 'spell_book')?.spells?.length ?? 0) >= 3, 'written in their spell book');
  s.fauna.pin({ id: 'test:boar', species: 'boar', members: [{ x: X, y: Y + 3, z: null }], home: { x: X, y: Y + 3, r: 1 }, water: null }, s.game);
  const boar = s.fauna.at(X, Y + 3)!;
  ok(!!boar, 'a boar three paces off');
  const mind0 = s.player!.need(Pools).d.mentBurst.value;
  rolls(s, 10);
  const t0 = s.game.time;
  ok(s.magic.cast(spell(s, 'Firebolt'), { kind: 'foe', f: { kind: 'beast', a: boar } }), 'Firebolt is cast at it');
  const bh = s.fauna.healthOf(boar, s.game.time);
  ok(bh.d.wounds.some((w) => w.kind === 'burn'), `it is burnt (${last(s)})`);
  ok(s.player!.need(Pools).d.mentBurst.value < mind0 && s.game.time > t0, `the casting cost the mind (${mind0} to ${s.player!.need(Pools).d.mentBurst.value}) and took ${Math.round((s.game.time - t0) * 10) / 10} s`);
  // Beyond the skill.
  const big: SpellData = { ...spell(s, 'Firebolt'), name: 'Great Firebolt', power: 10, emit: 'target' };
  ok(complexity(big) > maxComplexity(30) && /beyond/.test(s.magic.plan(big).why ?? ''), `a spell too complex for the skill is refused (${s.magic.plan(big).why})`);
  // Overcasting.
  const P = s.player!.need(Pools).d;
  P.mentBurst.value = 0;
  P.mentDay.value = 0;
  const wounds0 = s.player!.need(Health).d.wounds.length;
  s.magic.cast(spell(s, 'Frost Dart'), { kind: 'foe', f: { kind: 'beast', a: boar } });
  ok(s.player!.need(Health).d.wounds.length > wounds0 && /spent more than you had/.test(lately(s)), `cast with empty pools, the body pays (${lately(s)})`);
  // A miscast.
  rest(s);
  rolls(s, 100);
  s.magic.cast(spell(s, 'Firebolt'), { kind: 'foe', f: { kind: 'beast', a: boar } });
  // (Set upon while casting, the wanderer draws a weapon, and the log runs on: looked back further.)
  const back = s.hud.log.slice(-14).map((l) => l.text).join(' | ');
  ok(/turns back|flies wide|twists/.test(back), `a fumble miscasts (${back})`);
  rest(s);
  rolls(s, Math.min(95, s.magic.plan(spell(s, 'Firebolt')).chance + 11));
  s.magic.cast(spell(s, 'Firebolt'), { kind: 'foe', f: { kind: 'beast', a: boar } });
  ok(/slips from you|half forms/.test(lately(s)), `a failure comes to nothing (${lately(s)})`);
}

console.log('wards, a light, walls and their time running out');
{
  const s = await play();
  mage(s, { abjuration: 30, evocation: 30, conjuration: 30 });
  rolls(s, 10);
  s.magic.cast(spell(s, 'Ward of Fire'), { kind: 'self' });
  const m = s.player!.need(Magic);
  ok(!!m.has('ward', s.game.time) && m.ward('burn', s.game.time) < 1, `a ward against fire lies on the caster (a burn's share: ${m.ward('burn', s.game.time)})`);
  const h = s.player!.need(Health);
  const w = h.hurt({ kind: 'burn', sev: 10, cause: 'a test fire', now: s.game.time })[0];
  ok(!!w && w.start < 10, `a burn is lessened by it (${w?.start} of 10)`);
  rest(s);
  s.magic.cast(spell(s, 'Mote of Light'), { kind: 'self' });
  ok(s.game.carriedLight() > 0, `a mote of light gives light (${s.game.carriedLight()} tiles)`);
  rest(s);
  s.magic.cast(spell(s, 'Wall of Earth'), { kind: 'tile', x: X + 4, y: Y });
  const walls = [-2, -1, 0, 1, 2].filter((d) => OBJECT_TILES[s.map.objectAt(X + 4, Y + d, null)].name === 'earth_wall').length;
  ok(walls >= 3, `a wall of earth rises across the way (${walls} tiles)`);
  ok(!!s.magic.export().made?.length, 'and is kept in the save while it stands');
  s.advance(2 * 3600);
  ok(s.game.carriedLight() === 0 && !m.has('ward', s.game.time), 'two hours on, the light and the ward have run out');
  ok([-2, -1, 0, 1, 2].every((d) => OBJECT_TILES[s.map.objectAt(X + 4, Y + d, null)].name !== 'earth_wall'), 'and the wall has sunk back');
}

console.log('sleep, undoing, a person held, healing, haste, the veil, a step through space');
{
  const s = await play([person('Ana', 4, 2)]);
  mage(s, { enchantment: 40, abjuration: 40, restoration: 40, transmutation: 40, illusion: 40, conjuration: 40 });
  // The spells of higher ranks, taught.
  teach(s, ['Hold', 'Haste', 'Step Through Space']);
  s.fauna.pin({ id: 'test:wolf', species: 'wolf', members: [{ x: X + 3, y: Y - 2, z: null }], home: { x: X + 3, y: Y - 2, r: 1 }, water: null }, s.game);
  const wolf = s.fauna.at(X + 3, Y - 2)!;
  rolls(s, 10);
  s.magic.cast(spell(s, 'Sleep'), { kind: 'foe', f: { kind: 'beast', a: wolf } });
  ok(wolf.spell?.kind === 'asleep' || /shakes it off/.test(last(s)), `Sleep on a wolf (${last(s)})`);
  if (wolf.spell?.kind === 'asleep') {
    const at = [wolf.x, wolf.y];
    s.advance(30);
    ok(wolf.x === at[0] && wolf.y === at[1], 'asleep, it does not stir');
    rest(s);
    s.magic.cast(spell(s, 'Undoing'), { kind: 'foe', f: { kind: 'beast', a: wolf } });
    ok(!wolf.spell, `Undoing wakes it (${last(s)})`);
  }
  const ana = [...s.people.all()][0];
  ok(!!ana, 'a woman stands near');
  if (ana) {
    rest(s);
    rolls(s, 10);
    const at = ana.actor.get(Traits);
    if (at) at.d.traits.willpower = 3;
    s.magic.cast(spell(s, 'Hold'), { kind: 'foe', f: { kind: 'person', r: ana } });
    ok(ana.spellbound?.kind === 'held', `Hold on a person holds her fast (${last(s)})`);
  }
  // Healing.
  rest(s);
  const h = s.player!.need(Health);
  h.hurt({ kind: 'cut', sev: 8, part: 'arm.l', cause: 'a test blade', now: s.game.time });
  const before = h.d.wounds.reduce((t, w) => t + w.sev, 0);
  s.magic.cast(spell(s, 'Close Wounds'), { kind: 'self' });
  ok(h.d.wounds.reduce((t, w) => t + w.sev, 0) < before, `Close Wounds heals (${last(s)})`);
  // Haste and the veil.
  rest(s);
  const slow0 = s.game.loadSlow();
  s.magic.cast(spell(s, 'Haste'), { kind: 'self' });
  ok(s.game.loadSlow() < slow0, `hasted, each step takes less time (${slow0.toFixed(2)} to ${s.game.loadSlow().toFixed(2)})`);
  rest(s);
  s.magic.cast(spell(s, 'Veil'), { kind: 'self' });
  ok(s.magic.veil() < 1, `veiled, the wanderer is hard to see (${s.magic.veil()})`);
  // A step through space.
  rest(s);
  const to = { kind: 'tile' as const, x: s.game.px - 4, y: s.game.py + 1 };
  s.magic.cast(spell(s, 'Step Through Space'), to);
  ok(s.game.px === to.x && s.game.py === to.y, `a step through space (${last(s)})`);
}

console.log('spellcraft, and saving');
{
  const s = await play();
  inv(s).d.items.push({ ...makeItem('spell_book'), loc: { at: 'pack' } } as never);
  mage(s, { evocation: 40 });
  s.player!.need(Magic).learn('emits', 'ray');
  rolls(s, 10);
  const sp: SpellData = { name: '', effect: 'harm', elements: ['fire'], emit: 'ray', duration: 'instant', power: 3, components: ['verbal', 'signs'] };
  sp.name = s.magic.nameFor(sp);
  ok(sp.name === 'Burning Ray', `a name from its parts: ${sp.name}`);
  ok(!s.magic.whyNotWrite(sp), 'it can be worked out');
  const t0 = s.game.time;
  ok(await s.magic.write(sp), `it is written (${last(s)})`);
  ok((s.game.time - t0) / 3600 >= 2 && !!inv(s).d.items.find((i) => i.def === 'spell_book')?.spells?.some((x) => x.name === 'Burning Ray') && !!s.player!.need(Magic).d.spells.some((x) => x.name === 'Burning Ray'), `in ${Math.round((s.game.time - t0) / 360) / 10} hours, into the book and by heart`);
  ok(/know a spell of that name/.test(s.magic.whyNotWrite(sp) ?? ''), 'not twice');
  const unknown: SpellData = { ...sp, name: 'Death Bolt', elements: ['death'] };
  ok(/do not know/.test(s.magic.whyNotWrite(unknown) ?? ''), 'an element not known cannot be used');
  // Saving: the knowledge and the spells at work go with the wanderer.
  s.magic.cast(spell(s, 'Mote of Light'), { kind: 'self' });
  const again = Actor.fromJSON(JSON.parse(JSON.stringify(s.player!.toJSON())));
  const m2 = again.get(Magic);
  ok(!!m2 && m2.d.spells.length === s.player!.need(Magic).d.spells.length && !!m2.has('light', s.game.time), 'the spells known and at work are saved with the wanderer');
}

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nall passed');
