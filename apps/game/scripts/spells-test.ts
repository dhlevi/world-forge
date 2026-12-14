/**
 * Stage M9 of magic (docs/design/magic.md): every combination does something. Every effect with
 * every element and pair, on the caster and on others, comes to something other than the old lines
 * of nothing; harming spells carry their properties' riders; spells over an area for a time leave
 * lingering areas that strike those in them and are undone by Unbind; the compounds of two do their
 * own work; an aura strikes those about the caster, not the caster; cones and bursts make things on
 * their tiles; wards of a property ward; the cells' deeds work; the telling says so; and it is saved.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Magic, Pools, Skills, Traits, type SpellData } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { ELEMENTS } from '../src/rules/magic';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { PlacedPerson, StartSite } from '../src/worker/protocol';
import { FELL_THROUGH } from '../src/game/magic';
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

console.log('every combination comes to something');
{
  const s = await play([person('Pip', 2, 0)]);
  mage(s, { evocation: 90 });
  const pip = [...s.people.all()][0];
  const els = ELEMENTS.map((e) => e.id);
  const fx = ['harm', 'create', 'shape', 'protect', 'sense', 'alter', 'bind', 'unbind'];
  const sets: { elements: string[]; form?: string }[] = [];
  for (const e of els) if (e === 'water') for (const f of ['flowing', 'frozen', 'mist']) sets.push({ elements: [e], form: f }); else sets.push({ elements: [e] });
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
    if (els[i] === 'water' || els[j] === 'water') for (const f of ['flowing', 'frozen', 'mist']) sets.push({ elements: [els[i], els[j]], form: f });
    else sets.push({ elements: [els[i], els[j]] });
  }
  const fell: string[] = [], errors: string[] = [];
  let n = 0;
  const log0 = console.log;
  for (const st of sets) for (const effect of fx) for (const tgt of ['self', 'other'] as const) {
    rest(s);
    s.game.px = X;
    s.game.py = Y;
    for (const m of [...s.magic.made]) s.magic.unmake(m);
    const h = healthOf(pip, s.game.time);
    h.d = Health.fresh();
    s.people.dead.delete(pip.p.id);
    pip.plight = undefined;
    pip.fight = null;
    pip.spellbound = undefined;
    s.people.shoved(pip, { x: X + 2, y: Y, z: null });
    s.fauna.pin({ id: 'test:boar', species: 'boar', members: [{ x: X, y: Y + 3, z: null }], home: { x: X, y: Y + 3, r: 1 }, water: null }, s.game);
    const boar = s.fauna.at(X, Y + 3);
    const sp = S({ effect, elements: st.elements, form: st.form, emit: tgt === 'self' ? 'self' : 'target', duration: 'minutes' });
    const struck = tgt === 'self' ? [{ kind: 'self' } as const] : [{ kind: 'person', r: pip } as never, ...(boar && !boar.health?.dead ? [{ kind: 'beast', a: boar } as never] : [])];
    const at: [number, number] = tgt === 'self' ? [X, Y] : [X + 2, Y];
    let text = '';
    try {
      console.log = () => {};
      text = s.magic.apply(sp, 5, struck, [at], at, 'success');
    } catch (e) {
      errors.push(`${effect} ${st.elements.join('+')} ${tgt}: ${(e as Error).message}`);
    } finally {
      console.log = log0;
    }
    s.magic.magic()?.end();
    n++;
    if (FELL_THROUGH.test(text)) fell.push(`${effect} ${st.elements.join('+')}${st.form ? `:${st.form}` : ''} on ${tgt}: ${text}`);
  }
  ok(n === 2688 && !errors.length, `${n} castings, none failing (${errors.slice(0, 2).join(' | ')})`);
  ok(!fell.length, `none falls through to nothing (${fell.length}: ${fell.slice(0, 3).join(' | ')})`);
}

console.log('\nan aura, a cone and a burst');
{
  const s = await play([person('Ash', 1, 0)]);
  mage(s, { evocation: 90 });
  const ash = [...s.people.all()][0];
  const mine0 = wounds(s.health()!);
  const t = castAt(s, S({ emit: 'aura' }), { kind: 'self' }, [X, Y]);
  ok(wounds(s.health()!) === mine0 && wounds(healthOf(ash, s.game.time)) > 0, `a harming aura strikes those about the caster, not the caster: ${t}`);
  const cone = castAt(s, S({ effect: 'create', elements: ['earth'], emit: 'cone' }), { kind: 'tile', x: X, y: Y + 4 }, [X, Y + 4]);
  const walls = s.magic.made.filter((m) => OBJECT_TILES[m.obj]?.name === 'earth_wall').length;
  ok(walls >= 3, `a cone of earth raises walls on its tiles (${walls}): ${cone}`);
  for (const m of [...s.magic.made]) s.magic.unmake(m);
  const bl = castAt(s, S({ effect: 'create', elements: ['light'], emit: 'burst' }), { kind: 'self' }, [X, Y]);
  ok(s.magic.made.some((m) => OBJECT_TILES[m.obj]?.name === 'mote'), `a burst of light makes motes about the caster: ${bl}`);
  for (const m of [...s.magic.made]) s.magic.unmake(m);
}

console.log('\nriders');
{
  const s = await play([person('Bo', 2, 0)]);
  mage(s, { evocation: 90 });
  const bo = [...s.people.all()][0];
  s.game.dice.random = () => 0.99;
  const t = castAt(s, S(), { kind: 'foe', f: { kind: 'person', r: bo } }, [X + 2, Y]);
  const w0 = healthOf(bo, s.game.time).d.wounds.length;
  tick(s, 3);
  ok(/is burning/.test(t) && healthOf(bo, s.game.time).d.wounds.length > w0, `fire sets them burning, and it eats on (${w0} wounds, then ${healthOf(bo, s.game.time).d.wounds.length}): ${t}`);
  s.fauna.pin({ id: 'test:wolf', species: 'wolf', members: [{ x: X, y: Y + 3, z: null }], home: { x: X, y: Y + 3, r: 1 }, water: null }, s.game);
  const wolf = s.fauna.at(X, Y + 3)!;
  const frost = castAt(s, S({ elements: ['water'], form: 'frozen' }), { kind: 'foe', f: { kind: 'beast', a: wolf } }, [wolf.x, wolf.y]);
  ok(/is slowed/.test(frost) && !!wolf.spell, `frost slows a beast (and, being solid, may knock it down): ${frost}`);
  back(s, bo, 2, 0);
  const acid = castAt(s, S({ elements: ['acid'] }), { kind: 'foe', f: { kind: 'person', r: bo } }, [bo.x, bo.y]);
  ok(!!healthOf(bo, s.game.time).exposed?.length && /armour is eaten/.test(acid), `acid eats their armour: ${acid}`);
  back(s, bo, 2, 0);
  const at0 = [bo.x, bo.y].join();
  castAt(s, S({ elements: ['space'] }), { kind: 'foe', f: { kind: 'person', r: bo } }, [bo.x, bo.y]);
  ok([bo.x, bo.y].join() !== at0, 'space sets them down elsewhere');
  const words = describeText(S());
  ok(/Also: Sets them burning/.test(words), `the telling names the riders: ${words}`);
}

console.log('\nlingering areas');
{
  const s = await play([person('Cy', 6, 0)]);
  mage(s, { evocation: 90 });
  const cy = [...s.people.all()][0];
  const sp = S({ emit: 'ball', duration: 'minutes' });
  const t = castAt(s, sp, { kind: 'tile', x: X + 6, y: Y }, [X + 6, Y]);
  const flames = s.magic.made.filter((m) => m.zone?.id === 'flames').length;
  ok(flames >= 6 && objAt(s, X + 6, Y) === 'spell_flames', `a ball of fire for minutes leaves flames on its tiles (${flames}): ${t}`);
  const w0 = wounds(healthOf(cy, s.game.time));
  tick(s, 2);
  ok(wounds(healthOf(cy, s.game.time)) > w0, 'one standing in them burns');
  s.game.px = X + 6;
  s.game.py = Y + 1;
  const mine = wounds(s.health()!);
  tick(s, 1);
  ok(wounds(s.health()!) > mine, 'and so does the caster, walking into them');
  s.game.px = X;
  s.game.py = Y;
  ok(/Lingers: Leaves flames burning on the ground/.test(describeText(sp)), 'the telling says it lingers');
  // Kept in the save.
  const saved = JSON.parse(JSON.stringify(s.magic.export()));
  ok(saved.made?.some((m: { zone?: { id: string } }) => m.zone?.id === 'flames'), 'the flames are kept in the save, with their work');
  // Unbind of fire puts them out.
  const u = castAt(s, S({ effect: 'unbind', emit: 'ball' }), { kind: 'tile', x: X + 6, y: Y }, [X + 6, Y]);
  ok(!s.magic.made.some((m) => m.zone?.id === 'flames' && Math.abs(m.x - (X + 6)) <= 1) && /undone/.test(u), `an Unbind of fire puts them out: ${u}`);
  // A harming aura for a time: those beside the caster each turn.
  cy.x = X + 1;
  s.people.shoved(cy, { x: X + 1, y: Y, z: null });
  const a = castAt(s, S({ emit: 'aura', duration: 'minutes' }), { kind: 'self' }, [X, Y]);
  const w1 = wounds(healthOf(cy, s.game.time)), m1 = wounds(s.health()!);
  tick(s, 2);
  ok(/clings about you/.test(a) && wounds(healthOf(cy, s.game.time)) > w1 && wounds(s.health()!) === m1, `an aura of fire for minutes burns those beside the caster, not the caster: ${a}`);
}

console.log('\nthe compounds of two');
{
  const s = await play([person('Dag', 2, 0, ), person('Eli', 3, 0)]);
  mage(s, { evocation: 90 });
  const [dag] = [...s.people.all()];
  dag.p.trade = 'guard';
  const plain = S({ elements: ['wind', 'water'], form: 'flowing' });
  const t = castAt(s, plain, { kind: 'foe', f: { kind: 'person', r: dag } }, [dag.x, dag.y]);
  ok(/finds the guard's armour|armour/.test(t), `a Storm finds a guard's mail: ${t}`);
  const m = castAt(s, S({ elements: ['fire', 'earth'] }), { kind: 'foe', f: { kind: 'person', r: dag } }, [dag.x, dag.y]);
  ok(s.magic.made.some((x) => x.zone?.id === 'flames') && /molten rock/.test(m), `Magma leaves flames where it strikes: ${m}`);
  const st = castAt(s, S({ elements: ['fire', 'water'], form: 'flowing' }), { kind: 'foe', f: { kind: 'person', r: dag } }, [dag.x, dag.y]);
  ok(s.magic.made.some((x) => x.zone?.id === 'steam') && /scalding fog/.test(st), `Steam leaves scalding fog: ${st}`);
  ok(/Compound: Leaves scalding fog/.test(describeText(S({ elements: ['fire', 'water'], form: 'flowing' }))), 'the telling names a compound\'s own work');
  s.game.dice.random = () => 0.99;
  const sh = castAt(s, S({ effect: 'shape', elements: ['dark', 'space'] }), { kind: 'tile', x: X - 2, y: Y }, [X - 2, Y]);
  ok(s.game.px === X - 2 && !!s.magic.magic()?.has('unseen', s.game.time), `a Shadowstep steps, and leaves the caster unseen: ${sh}`);
}

console.log('\nwards, and the cells');
{
  const s = await play([person('Fen', 2, 0)]);
  mage(s, { evocation: 90 });
  const fen = [...s.people.all()][0];
  s.game.dice.random = () => 0.5;
  const plain0 = wounds(s.health()!);
  s.magic.apply(S({ power: 6 }), 6, [{ kind: 'self' }], [[X, Y]], [X, Y], 'success');
  const bare = wounds(s.health()!) - plain0;
  s.health()!.d.wounds = [];
  const ward = castAt(s, S({ effect: 'protect', elements: ['water'], form: 'flowing', emit: 'self', duration: 'minutes', power: 8 }), { kind: 'self' }, [X, Y]);
  s.magic.apply(S({ power: 6 }), 6, [{ kind: 'self' }], [[X, Y]], [X, Y], 'success');
  const warded = wounds(s.health()!);
  ok(/ward against fire/.test(ward) && warded < bare, `a ward of water against fire (${round(bare)} bare, ${round(warded)} warded): ${ward}`);
  // Frozen water freezes a pool to walk on.
  for (const [x, y] of [[X + 4, Y], [X + 5, Y]]) s.map.setGroundAt(x, y, G('water_shallow'));
  const ice = castAt(s, S({ effect: 'shape', elements: ['water'], form: 'frozen' }), { kind: 'tile', x: X + 4, y: Y }, [X + 4, Y]);
  ok(/freezes hard/.test(ice), `frozen water freezes water to ice: ${ice}`);
  // Acid eats a lock.
  s.map.setObject(X - 1, Y, oid('door_locked')!);
  const lock = castAt(s, S({ effect: 'shape', elements: ['acid'], emit: 'self' }), { kind: 'self' }, [X, Y]);
  ok(objAt(s, X - 1, Y) === 'door' && /lock away/.test(lock), `acid eats a lock: ${lock}`);
  // Force lightens the burden.
  const light = castAt(s, S({ effect: 'alter', elements: ['telekinetic'], emit: 'self', duration: 'minutes' }), { kind: 'self' }, [X, Y]);
  ok(!!s.magic.magic()?.has('lighten', s.game.time) && /burden grows light/.test(light), `force lightens the burden: ${light}`);
  // A curse turned onto another.
  s.cursing.onPlayer({ type: 'ill-luck', lift: 'moon', by: 'a witch', at: s.game.time, byId: 'player' });
  s.game.dice.random = () => 0.99;
  const turn = castAt(s, S({ effect: 'shape', elements: ['curse'] }), { kind: 'foe', f: { kind: 'person', r: fen } }, [fen.x, fen.y]);
  ok(!s.magic.magic()?.d.curses?.length && s.cursing.people.has(fen.p.id), `a curse turned onto another: ${turn}`);
  // The mind makes a witness forget.
  s.people.opinions.add(fen.p.id, fen.p.name, 'saw you commit assault', -25, s.game.time, 60);
  s.game.dice.random = () => 0.99;
  const fg = castAt(s, S({ effect: 'shape', elements: ['mind'] }), { kind: 'foe', f: { kind: 'person', r: fen } }, [fen.x, fen.y]);
  ok(!s.people.opinions.causes(fen.p.id, s.game.time).some((c) => /assault/.test(c.why)), `the mind makes a witness forget: ${fg}`);
  // The telling of a cell that used to say nothing.
  ok(/ring of fire/.test(describeText(S({ effect: 'bind' }))), `the telling tells a cell: ${describeText(S({ effect: 'bind' }))}`);
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}

console.log(failures ? `\n${failures} failed` : '\nall spell effect tests passed');
process.exit(failures ? 1 : 0);
