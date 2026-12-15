/**
 * Stage M10 of magic (docs/design/magic.md): golems animated from stone, earth and wood; conditions
 * on ordinary spells (held ready on a trigger, and endings); and the smaller gaps: a Storm striking
 * the tallest, the haze told apart, the wanderer held and blinded, short spells saved, and the beast
 * forms that fly, swim and smell.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Magic, Pools, Skills, Traits, type SpellData } from '../src/actors/components';
import { spellFault, complexity } from '../src/rules/magic';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { PlacedPerson, StartSite } from '../src/worker/protocol';
import { healthOf } from '../src/world/folk-fight';
import { describeText } from '../src/rules/spell-words';
import { objectId as oid } from '@worldforge/core/local/tiles';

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
  // Open ground about the start (the fixture's town has a wall beside it).
  for (let y = Y - 10; y <= Y + 10; y++) for (let x = X - 10; x <= X + 10; x++) s.map.setObject(x, y, 0);
  s.game.refresh();
  return s.magic.ensure()!;
}
/** Fresh pools, rested, fed and watered. */
function rest(s: PlaySession): void {
  const P = s.player!.need(Pools).d;
  for (const p of [P.mentBurst, P.mentDay, P.physBurst, P.physDay]) p.value = p.max;
}


const S = (o: Partial<SpellData> = {}): SpellData => ({ name: 'Test', effect: 'harm', elements: ['fire'], emit: 'target', duration: 'instant', components: ['verbal', 'signs'], power: 5, ...o } as SpellData);
const objAt = (s: PlaySession, x: number, y: number) => OBJECT_TILES[s.map.objectAt(x, y, null)]?.name ?? 'none';
const tick = (s: PlaySession, n = 1) => {
  for (let i = 0; i < n; i++) {
    s.game.time += 3;
    s.magic.tick(s.game.time, 3);
  }
};
/** Casts at a target through the spell's reach, as the cast window does (without the roll and the cost). */
const castAt = (s: PlaySession, sp: SpellData, t: Parameters<PlaySession['magic']['reach']>[1], at: [number, number]) => {
  s.game.ambient = { light: 1, range: 30 };
  s.game.refresh();
  const r = s.magic.reach(sp, t);
  return s.magic.apply(sp, sp.power, r.struck, r.tiles, at, 'success');
};
/** Brings a person back beside the start, at their ease (a spell may have sent them running). */
const back = (s: PlaySession, r: ReturnType<PlaySession['people']['all']> extends Iterable<infer R> ? R : never, dx: number, dy: number) => {
  r.plight = undefined;
  r.fight = null;
  r.spellbound = undefined;
  s.people.shoved(r, { x: X + dx, y: Y + dy, z: null });
};
const wounds = (h: { d: { wounds: { sev: number }[] } }) => h.d.wounds.reduce((t, w) => t + w.sev, 0);


const rolls = (s: PlaySession, n: number) => {
  s.player!.need(Skills).d100 = () => n;
};
const said = (s: PlaySession) => s.hud.log.slice(-6).map((l) => l.text).join(' | ');

console.log('golems');
{
  const s = await play();
  mage(s, { conjuration: 60 });
  s.map.setObject(X + 2, Y, oid('boulder')!);
  const weak = castAt(s, S({ effect: 'bind', elements: ['earth'], power: 4, duration: 'minutes' }), { kind: 'tile', x: X + 2, y: Y }, [X + 2, Y]);
  ok(/stirs, and settles again; a stone golem wants a power of 6/.test(weak) && !s.servants.list.length, `too weak a binding: the stone settles (${weak})`);
  const t = castAt(s, S({ effect: 'bind', elements: ['earth'], power: 6, duration: 'minutes' }), { kind: 'tile', x: X + 2, y: Y }, [X + 2, Y]);
  const g1 = s.servants.list[0];
  ok(g1?.kind === 'golem' && g1.species === 'stone_golem' && objAt(s, X + 2, Y) !== 'boulder', `a boulder heaves up into a stone golem: ${t}`);
  ok(!!s.fauna.at(X + 2, Y)?.servant || [...s.fauna.all()].some((a) => a.servant === g1.id), 'and stands on the map as a servant');
  // Earth on bare ground: a clay golem.
  const c = castAt(s, S({ effect: 'bind', elements: ['earth'], power: 4, duration: 'minutes' }), { kind: 'tile', x: X - 2, y: Y }, [X - 2, Y]);
  ok(s.servants.list.filter((r) => r.kind === 'golem').length === 2 && s.servants.list[1].species === 'clay_golem', `the earth rises as a clay golem: ${c}`);
  // Two at most at Conjuration 60.
  s.map.setObject(X, Y - 3, oid('woodpile')!);
  const third = castAt(s, S({ effect: 'bind', elements: ['telekinetic'], power: 5, duration: 'minutes' }), { kind: 'tile', x: X, y: Y - 3 }, [X, Y - 3]);
  ok(/cannot hold another golem/.test(third), `no more than the skill holds: ${third}`);
  // Released, a stone golem falls back to rubble.
  const sa = [...s.fauna.all()].find((a) => a.servant === g1.id)!;
  const [gx, gy] = [sa.x, sa.y];
  await s.servants.act('serve-release', gx, gy);
  ok(objAt(s, gx, gy) === 'rubble' && /falls apart/.test(said(s)), `released, the stone golem falls apart into rubble (${objAt(s, gx, gy)})`);
  // Force on wood: a wood golem; Earth on wood: nothing to animate.
  const w = castAt(s, S({ effect: 'bind', elements: ['telekinetic'], power: 5, duration: 'minutes' }), { kind: 'tile', x: X, y: Y - 3 }, [X, Y - 3]);
  ok(s.servants.list.some((r) => r.species === 'wood_golem'), `force bids a woodpile walk: ${w}`);
  // Lasting wants an anchor.
  s.map.setObject(X + 4, Y + 2, oid('boulder')!);
  for (const r of [...s.servants.list]) await s.servants.act('serve-release', [...s.fauna.all()].find((a) => a.servant === r.id)?.x ?? 0, [...s.fauna.all()].find((a) => a.servant === r.id)?.y ?? 0);
  const lasting = S({ effect: 'bind', elements: ['earth'], power: 6, duration: 'lasting' });
  ok(!spellFault(lasting), `a lasting golem is a sound spell (${spellFault(lasting)})`);
  const la = castAt(s, lasting, { kind: 'tile', x: X + 4, y: Y + 2 }, [X + 4, Y + 2]);
  ok(/nothing to anchor it/.test(la), `lasting, it wants an anchor: ${la}`);
  ok(/animates a golem/.test(describeText(S({ effect: 'bind', elements: ['earth'], power: 6, duration: 'minutes' }))), 'the telling tells of golems');
  // Saved with their kind.
  castAt(s, S({ effect: 'bind', elements: ['earth'], power: 6, duration: 'minutes' }), { kind: 'tile', x: X + 4, y: Y + 2 }, [X + 4, Y + 2]);
  const saved = JSON.parse(JSON.stringify(s.servants.export()));
  ok(saved.some((r: { kind: string; stuff?: string }) => r.kind === 'golem' && r.stuff === 'rubble'), 'kept in the save, with what it falls back into');
}

console.log('\nconditions: the terms');
{
  const placed = S({ effect: 'protect', emit: 'placed', duration: 'hours', when: 'cross', trigger: 'hurt' });
  ok(/cannot be held ready/.test(spellFault(placed) ?? ''), `a placed spell cannot be held ready (${spellFault(placed)})`);
  ok(/an ending needs a spell that lasts/.test(spellFault(S({ ends: 'struck' })) ?? ''), 'an ending wants a spell that lasts');
  const plain = S({ effect: 'alter', elements: ['mind'], duration: 'minutes' });
  ok(complexity({ ...plain, trigger: 'hurt' }) === complexity(plain) + 2 && complexity({ ...plain, trigger: 'foe' }) === complexity(plain) + 3 && complexity({ ...plain, ends: 'struck' }) === complexity(plain) - 1, 'a trigger costs two (a foe three); ending when struck saves one');
  ok(!spellFault({ ...plain, duration: 'lasting', ends: 'dawn' }), 'with an ending, a spell may be lasting');
  const words = describeText({ ...plain, trigger: 'foe', ends: 'struck' });
  ok(/Held ready: .*when a foe comes near/.test(words) && /Ends: Its work ends until the one who bears it is hurt/.test(words), `the telling tells them: ${words}`);
}

console.log('\nheld ready');
{
  const s = await play([person('Gil', 2, 0)]);
  mage(s, { restoration: 60, evocation: 60 });
  rolls(s, 5);
  const heal = S({ name: 'Ready Mending', effect: 'create', elements: ['life'], emit: 'self', duration: 'minutes', power: 5, trigger: 'hurt' });
  ok(s.magic.cast(heal, { kind: 'self' }) && s.magic.cond.held.length === 1 && /hold it ready/.test(said(s)), `a mending held ready: ${said(s)}`);
  const h = s.health()!;
  h.hurt({ kind: 'cut', sev: 6, cause: 'a test', now: s.game.time + 1 });
  const before = wounds(h);
  tick(s, 1);
  ok(!s.magic.cond.held.length && wounds(h) < before && /held ready, goes off/.test(said(s)), `wounded, it goes off and closes the wound (${round(before)} to ${round(wounds(h))}): ${said(s)}`);
  // A firebolt held ready for a foe near.
  rest(s);
  const gil = [...s.people.all()][0];
  back(s, gil, 5, 0);
  const bolt = S({ name: 'Waiting Fire', power: 4, trigger: 'foe' });
  s.magic.cast(bolt, { kind: 'self' });
  tick(s, 1);
  ok(s.magic.cond.held.length === 1, 'it waits while no foe is near');
  gil.fight = { intent: 'brawl', foe: 'player', since: s.game.time, hits: 0, stance: 'balanced' } as never;
  s.people.shoved(gil, { x: X + 2, y: Y, z: null });
  s.game.ambient = { light: 1, range: 30 };
  s.game.refresh();
  const w0 = wounds(healthOf(gil, s.game.time));
  tick(s, 1);
  ok(!s.magic.cond.held.length && wounds(healthOf(gil, s.game.time)) > w0, `a foe comes near, and it goes off at them: ${said(s)}`);
  // Kept in the save.
  rest(s);
  gil.fight = null;
  s.magic.cast({ ...bolt, name: 'Kept Fire' }, { kind: 'self' });
  const saved = JSON.parse(JSON.stringify(s.magic.export()));
  const t2 = new (s.magic.constructor as new (x: PlaySession) => typeof s.magic)(s);
  t2.import(saved);
  ok(t2.cond.held.length === 1 && t2.cond.held[0].sp.name === 'Kept Fire', 'a spell held ready is kept in the save');
}

console.log('\nendings');
{
  const s = await play([person('Hal', 2, 0)]);
  mage(s, { enchantment: 60, illusion: 60 });
  const hal = [...s.people.all()][0];
  s.game.dice.random = () => 0.99;
  const sleep = S({ effect: 'alter', elements: ['mind'], duration: 'lasting', ends: 'struck' });
  const t = castAt(s, sleep, { kind: 'foe', f: { kind: 'person', r: hal } }, [hal.x, hal.y]);
  ok(hal.spellbound?.kind === 'asleep' && hal.spellbound.ends === 'struck' && hal.spellbound.until - s.game.time > 86400, `asleep until struck: ${t}`);
  tick(s, 2);
  ok(hal.spellbound?.kind === 'asleep', 'and sleeps on while no one touches them');
  healthOf(hal, s.game.time).hurt({ kind: 'bruise', sev: 1, cause: 'a nudge', now: s.game.time + 1 });
  tick(s, 1);
  ok(!hal.spellbound, 'struck, they wake');
  // A veil until you leave.
  castAt(s, S({ effect: 'alter', elements: ['light'], emit: 'self', duration: 'lasting', ends: 'leave' }), { kind: 'self' }, [X, Y]);
  ok(!!s.magic.magic()?.has('unseen', s.game.time), 'a veil laid until you leave');
  s.state.mode = 'travel';
  tick(s, 1);
  s.state.mode = 'local';
  ok(!s.magic.magic()?.has('unseen', s.game.time) && /bound to/.test(said(s)), `leaving, it ends: ${said(s)}`);
}

console.log('\nthe smaller gaps');
{
  const s = await play([person('Ivo', 2, 0), person('Jon', 3, 1)]);
  mage(s, { evocation: 90 });
  const [ivo, jon] = [...s.people.all()];
  jon.p.trade = 'guard';
  const w0 = wounds(healthOf(jon, s.game.time)), i0 = wounds(healthOf(ivo, s.game.time));
  const st = castAt(s, S({ elements: ['wind', 'water'], form: 'flowing' }), { kind: 'foe', f: { kind: 'person', r: ivo } }, [ivo.x, ivo.y]);
  ok(wounds(healthOf(jon, s.game.time)) > w0 && wounds(healthOf(ivo, s.game.time)) === i0, `a Storm sent at a farmer strikes the guard in mail beside him: ${st}`);
  ok(/stuns/.test(describeText(S({ elements: ['sound'], emit: 'ball', duration: 'minutes' }))), `the haze is told by what it does: ${describeText(S({ elements: ['sound'], emit: 'ball', duration: 'minutes' })).match(/Lingers: [^.]*/)?.[0]}`);
  // The wanderer held and blinded.
  s.magic.fx.ride({ do: 'hold', s: 10 }, { kind: 'self' }, 5, ['forceful']);
  const px = s.game.px;
  ok(!s.game.move(1, 0) && s.game.px === px && /holds you fast/.test(said(s)), 'held fast, the wanderer cannot step');
  s.magic.magic()?.end();
  s.magic.fx.ride({ do: 'blind', s: 10 }, { kind: 'self' }, 5, ['dark']);
  s.game.refresh();
  ok(!s.game.isVisible(X + 3, Y + 1) && s.game.isVisible(X + 1, Y), 'blinded, only what is beside is seen');
  s.magic.magic()?.end();
  s.game.refresh();
  // Short spells saved: a person asleep, a burning on the wanderer.
  ivo.spellbound = { kind: 'asleep', until: s.game.time + 600 };
  s.magic.fx.ride({ do: 'dot', wound: 'burn', cause: 'burning', ticks: 3, share: 0.2 }, { kind: 'self' }, 5, ['hot']);
  const saved = JSON.parse(JSON.stringify(s.magic.export()));
  ivo.spellbound = undefined;
  s.magic.import(saved);
  const h0 = s.health()!.d.wounds.length;
  tick(s, 1);
  ok((ivo.spellbound as { kind: string } | undefined)?.kind === 'asleep' && s.health()!.d.wounds.length > h0, 'a person asleep and a burning on the wanderer come back from the save');
}

console.log('\nbeast forms');
{
  const s = await play();
  mage(s, { transmutation: 60 });
  const m = s.magic.magic()!;
  const form = (species: string) => {
    m.d.shape = { species, since: s.game.time, until: s.game.time + 3600, power: 9, meld: 'all', spell: 'Test' };
  };
  form('crow');
  s.map.setObject(X + 1, Y, oid('hedge')!);
  ok(s.magic.levitating() && s.game.move(1, 0) && s.game.px === X + 1, 'a crow flies over a hedge');
  s.game.px = X;
  for (const x of [X - 1, X - 2]) s.map.setGroundAt(x, Y, G('water_deep'));
  form('beaver');
  const t0 = s.game.time;
  s.game.move(-1, 0);
  const beaver = s.game.time - t0, act = s.game.activity;
  s.game.px = X;
  m.d.shape = undefined;
  // (No warning at the water's edge here: water-test.ts has it.)
  s.game.swimWarn = () => null;
  const t1 = s.game.time;
  s.game.move(-1, 0);
  const man = s.game.time - t1;
  ok(beaver < man && act !== 'swim', `a beaver's form swims deep water at a walk (${round(beaver)} s against ${round(man)} s)`);
  s.game.px = X;
  form('wolf');
  for (let y = Y - 1; y <= Y + 1; y++) s.map.setObject(X + 3, y, oid('wall_stone')!);
  s.fauna.pin({ id: 'test:boar', species: 'boar', members: [{ x: X + 6, y: Y, z: null }], home: { x: X + 6, y: Y, r: 1 }, water: null }, s.game);
  s.game.refresh();
  s.shapes.tick(s.game.time, 1);
  ok(/You smell .*boar/.test(said(s)), `a wolf's nose smells a boar behind a wall: ${said(s)}`);
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}

console.log(failures ? `\n${failures} failed` : '\nall golem and condition tests passed');
process.exit(failures ? 1 : 0);
