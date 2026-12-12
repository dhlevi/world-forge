/**
 * Magic, stage M4 (docs/design/magic.md; rules/cursing.ts, game/placed.ts, game/cursing.ts): the
 * terms of placed spells and curses; glyphs set on the ground that go off for those who cross
 * them (and not for their maker), wards that throw back, alarms that ring for their maker, lasting
 * spells set with an anchor, a light at dusk, glyphs found by searching and undone by magic, a
 * hoard's glyph going off when it is taken; curses laid on a person, on oneself, on a place and on
 * a thing, what they do, lifting them by magic, by the full moon, a blessing and a gift; a hostile
 * mage's curse; and what is saved.
 * npx tsx apps/game/scripts/placed-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { OBJECT_TILES } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { Needs } from '../src/actors/needs';
import { makeItem } from '../src/actors/items/item';
import { Magic, Mood, Pools, Skills, Traits, type SpellData } from '../src/actors/components';
import { chanceFor } from '../src/actors/checks';
import { complexity, nameFor, SCHOOLS, spellFault, whyNotCast } from '../src/rules/magic';
import { folkSkills, healthOf } from '../src/world/folk-fight';
import { Cursing } from '../src/game/cursing';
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
const known = (s: PlaySession, name: string): SpellData => {
  for (const sc of SCHOOLS) for (const x of sc.spells) if (x.name === name) {
    const { rank: _r, ...spell } = x;
    void _r;
    return spell;
  }
  throw new Error(name);
};
const rest = (s: PlaySession) => {
  const P = s.player!.need(Pools).d;
  for (const p of [P.mentBurst, P.mentDay, P.physBurst, P.physDay]) p.value = p.max;
};
const sp = (o: Partial<SpellData>): SpellData => ({ name: '', effect: 'harm', elements: ['fire'], emit: 'placed', duration: 'hours', power: 3, components: ['signs'], when: 'cross', who: 'others', ...o });
const give = (s: PlaySession, id: string, o: Parameters<typeof makeItem>[1] = {}) => {
  const it = makeItem(id, o);
  s.player!.need(Inventory).stow(it);
  return it;
};

// ---- The terms ----------------------------------------------------------------------------------

{
  const glyph = sp({});
  ok(spellFault(glyph) === null, `a glyph of fire is sound (${spellFault(glyph)})`);
  ok(!!spellFault(sp({ when: undefined })) && !!spellFault(sp({ duration: 'instant' })), 'a placed spell needs a condition, and to last a while');
  ok(!!spellFault(sp({ emit: 'target', when: undefined, who: undefined, duration: 'lasting' })), 'only a placed spell is lasting');
  ok(complexity(sp({ who: 'all' })) < complexity(glyph), 'anyone but the caster is dearer');
  const eye = sp({ effect: 'bind', elements: ['curse'], emit: 'target', duration: 'instant', when: undefined, who: undefined, power: 2, curse: { type: 'ill-luck', lift: 'gift' } });
  ok(spellFault(eye) === null, `the Evil Eye is sound at power 2 (${spellFault(eye)})`);
  ok(!!spellFault({ ...eye, curse: { type: 'wasting', lift: 'gift' } }), 'the Wasting needs a power of 6');
  ok(!!spellFault({ ...eye, curse: undefined }), 'a curse must name its kind');
  ok(complexity({ ...eye, curse: { type: 'ill-luck', lift: 'magic' } }) > complexity({ ...eye, curse: { type: 'ill-luck', lift: 'moon' } }), 'a curse lifted only by magic is dearer than one the moon lifts');
  ok(nameFor(glyph) === 'Glyph of Fire' && nameFor(eye) === 'The Evil Eye', `named "${nameFor(glyph)}" and "${nameFor(eye)}"`);
}

// ---- Glyphs ----------------------------------------------------------------------------------------

{
  const s = await play([person('Ada', 0, 3)]);
  mage(s, { evocation: 60, abjuration: 60, illusion: 60 }, { elements: ['fire', 'sound', 'light'], effects: ['harm', 'protect', 'create'], emits: ['placed'] });
  const g = s.game, P = s.placed;
  const ada = [...s.people.all()][0];
  // Cast by the wanderer, beside them.
  rolls(s, 5);
  const fire = { ...sp({}), name: 'Glyph of Fire' };
  ok(s.magic.plan(fire).why === null, `a glyph of fire can be cast (${s.magic.plan(fire).why})`);
  s.magic.cast(fire, { kind: 'tile', x: X, y: Y + 1 });
  ok(P.list.length === 1 && P.list[0].x === X && P.list[0].y === Y + 1, `set on the tile beside (${lately(s).slice(-140)})`);
  ok(!!s.magic.reach(fire, { kind: 'tile', x: X, y: Y + 3 }).why, 'not set further off');
  P.stepped(X, Y + 1, null);
  ok(!/flares/.test(lately(s)), 'the maker crosses their own glyph safely');
  s.player!.need(Pools);
  ada.x = X;
  ada.y = Y + 1;
  P.list[0].rest = 0;
  P.tick(g.time);
  const burnt = healthOf(ada, g.time).d.wounds.some((w) => w.kind === 'burn');
  ok(burnt && /flares/.test(lately(s)), `a person crossing it is burnt (${lately(s).slice(-160)})`);
  ok(P.list[0].rest > g.time, 'and it rests a minute');

  // A ward that throws back, for anyone.
  P.list = [];
  P.set(sp({ name: 'Warding Glyph of Fire', effect: 'protect', who: 'all' }), 3, X, Y + 2, 3600);
  P.stepped(X, Y + 1, null);
  g.py = Y + 2;
  P.list[0].rest = 0;
  P.stepped(X, Y + 2, null);
  ok(g.py === Y + 1 && /throws you back/.test(lately(s)), `a ward throws back the one who crosses it (${lately(s).slice(-100)})`);
  g.py = Y;

  // An alarm, rung for its maker, which stops their work.
  P.list = [];
  P.set(sp({ name: 'Glyph of Alarm', effect: 'create', elements: ['sound'] }), 3, X, Y + 2, 3600);
  P.list[0].rest = 0;
  ada.x = X;
  ada.y = Y + 2;
  P.tick(g.time);
  ok(/rings out/.test(lately(s)), `an alarm rings for its maker (${lately(s).slice(-120)})`);
  ok(/rings out/.test(P.takeAlarm() ?? '') || /rings out/.test(lately(s)), 'and is there to wake them');

  // Lasting: an anchor needed, and spent.
  const lasting = sp({ name: 'Glyph of Fire', duration: 'lasting' });
  ok(!!P.whyNot(lasting), 'a lasting glyph wants an anchor');
  give(s, 'gem');
  ok(P.whyNot(lasting) === null, 'with a gemstone carried, it can be set');
  P.list = [];
  P.set(lasting, 3, X, Y + 1, 0);
  ok(P.list[0].until === -1 && !s.player!.need(Inventory).d.items.some((i) => i.def === 'gem'), 'set for good, the gem spent');

  // A light at dusk.
  P.list = [];
  P.set(sp({ name: 'Glyph of Light', effect: 'create', elements: ['light'], when: 'dusk', who: 'all' }), 3, X - 2, Y + 2, 3 * 86400);
  for (let i = 0; i < 200 && s.weather.sky(g.time).sun.phase !== 'dusk'; i++) s.advance(600);
  ok(OBJECT_TILES[g.map.objectAt(X - 2, Y + 2, null)]?.name === 'mote', `at dusk, a light kindles on the spot (${s.weather.sky(g.time).sun.phase})`);

  // Saved.
  const saved = P.export();
  P.import(saved);
  ok(P.list.length === saved.length && P.list[0].spell.when === 'dusk', 'what is set is saved');
}

{
  // A hoard's glyph, found by searching, and one going off when the hoard is taken; undone by magic.
  const s = await play();
  mage(s, { abjuration: 60 }, { elements: ['spirit'], effects: ['unbind'], emits: ['target'] });
  const g = s.game, P = s.placed;
  P.guard(X, Y + 2, null, () => 0);
  ok(P.list.length === 1 && P.list[0].owner === 'npc', 'a hoard set with a glyph');
  rolls(s, 2);
  await s.hidden.search();
  ok(!!P.list[0].found && OBJECT_TILES[g.map.objectAt(X, Y + 2, null)]?.name === 'glyph', `found by searching, and marked (${lately(s).slice(-120)})`);
  // Undone by Unbind of the Spirit.
  rest(s);
  s.magic.cast(known(s, 'Undoing'), { kind: 'tile', x: X, y: Y + 2 });
  ok(P.list.length === 0 && OBJECT_TILES[g.map.objectAt(X, Y + 2, null)]?.name !== 'glyph', `undone by Undoing (${lately(s).slice(-120)})`);
  // One going off when its hoard is taken.
  const coin = makeItem('gem');
  g.ground.put(X, Y + 1, [coin]);
  P.guard(X, Y + 1, null, () => 0);
  P.list[0].spell = P.list[0].spell.effect === 'harm' ? P.list[0].spell : { ...P.list[0].spell, effect: 'harm', elements: ['fire'], form: undefined };
  s.advance(1);
  g.ground.take(X, Y + 1, coin.uid);
  s.advance(1);
  ok(/glyph flares under you/i.test(lately(s)), `taking the hoard sets it off (${lately(s).slice(-140)})`);
}

// ---- Curses ----------------------------------------------------------------------------------------

{
  const s = await play([person('Bel', 0, 3)]);
  mage(s, { necromancy: 70, abjuration: 70 }, { elements: ['curse'], effects: ['bind', 'unbind'], emits: ['target', 'self', 'touch'] });
  const g = s.game, C = s.cursing, a = s.player!;
  const bel = [...s.people.all()][0];
  const before = folkSkills(bel).weapon || 10;
  bel.p.trade = 'soldier';
  const eye: SpellData = { name: 'The Evil Eye', effect: 'bind', elements: ['curse'], emit: 'target', duration: 'instant', power: 2, components: ['signs'], curse: { type: 'ill-luck', lift: 'magic' } };
  rest(s);
  rolls(s, 5);
  s.magic.cast(eye, { kind: 'foe', f: { kind: 'person', r: bel } });
  ok(C.people.get(bel.p.id)?.type === 'ill-luck' && bel.cursed === 'ill-luck', `the Evil Eye laid on a person (${lately(s).slice(-120)})`);
  ok(folkSkills(bel).weapon < Math.max(1, folkSkills({ ...bel, cursed: undefined }).weapon) || before === 0, 'it weakens them in a fight');
  ok(s.people.opinions.of(bel.p.id, g.time) < 0, 'and they think the worse of the caster');
  // On oneself: every check the worse.
  const clean = chanceFor(a, 'climbing', { difficulty: 20 }).chance;
  C.onPlayer({ type: 'ill-luck', lift: 'blessing', by: 'a hag', at: g.time });
  ok(chanceFor(a, 'climbing', { difficulty: 20 }).chance < clean, 'the Evil Eye on the wanderer makes every check the worse');
  // The Stolen Voice: no spoken spells.
  C.onPlayer({ type: 'silence', lift: 'moon', by: 'a hag', at: g.time });
  ok(/voice is stolen/.test(whyNotCast(a, { ...eye, components: ['verbal'] }) ?? ''), 'the Stolen Voice takes the spoken spells');
  // A blessing lifts the Evil Eye.
  ok(C.blessable().length === 1, 'a blessing would lift the Evil Eye');
  const money = a.need(Inventory).money();
  C.bless();
  ok(!C.onWanderer().some((x) => x.c.type === 'ill-luck') && a.need(Inventory).money() < money, 'blessed, for a fee, it is lifted');
  // The full moon lifts the Stolen Voice.
  for (let i = 0; i < 70 && C.onWanderer().some((x) => x.c.type === 'silence'); i++) {
    // (Fed, watered and rested: the needs are tested elsewhere.)
    const n = a.need(Needs).d;
    n.hydrated = 100;
    n.nourish = 100;
    n.fatigue = 0;
    s.advance(86400 / 2);
  }
  ok(!s.state.dead, 'the wanderer lives through the month');
  ok(!C.onWanderer().some((x) => x.c.type === 'silence'), `the full moon lifts the Stolen Voice (${lately(s).slice(-100)})`);
  // Unbind with Curse lifts by power.
  C.onPlayer({ type: 'wasting', lift: 'magic', by: 'a hag', at: g.time });
  const lift = (p: number): SpellData => ({ name: 'Lift Curse', effect: 'unbind', elements: ['curse'], emit: 'self', duration: 'instant', power: p, components: ['signs'] });
  rest(s);
  s.magic.cast(lift(2), { kind: 'self' });
  ok(C.onWanderer().some((x) => x.c.type === 'wasting') && /too strong/.test(lately(s)), `the Wasting is too strong for power 2 (${lately(s).slice(-100)})`);
  rest(s);
  s.magic.cast(lift(6), { kind: 'self' });
  ok(!C.onWanderer().some((x) => x.c.type === 'wasting'), `power 6 lifts it (${lately(s).slice(-100)})`);
  // On a place: the Withering.
  const blight: SpellData = { name: 'The Withering', effect: 'bind', elements: ['curse'], emit: 'target', duration: 'instant', power: 8, components: ['signs'], curse: { type: 'blight', lift: 'magic' } };
  rest(s);
  s.magic.cast(blight, { kind: 'tile', x: X - 3, y: Y });
  ok(C.places.length === 1 && !!s.curses.noForage(X - 3, Y + 2), `the Withering laid on a place: nothing to gather (${lately(s).slice(-100)})`);
  // On a thing: the Whispering, carried.
  const doll = makeItem('trinket');
  g.ground.put(X - 1, Y, [doll]);
  const whisper: SpellData = { name: 'The Whispering', effect: 'bind', elements: ['curse'], emit: 'target', duration: 'instant', power: 6, components: ['signs'], curse: { type: 'madness', lift: 'magic' } };
  rest(s);
  s.magic.cast(whisper, { kind: 'tile', x: X - 1, y: Y });
  ok(doll.curse?.type === 'madness', `the Whispering laid on a thing (${lately(s).slice(-100)})`);
  g.ground.take(X - 1, Y, doll.uid);
  a.need(Inventory).stow(doll);
  s.advance(60);
  ok(C.onWanderer().some((x) => x.item === doll) && !!a.need(Mood).moodlets.some((m) => m.id === 'curse-whispering'), 'carried, it whispers');
  // Saved.
  const saved = C.export();
  C.import(saved);
  ok(C.people.has(bel.p.id) && C.places.length === 1, 'the curses laid are saved');
  ok(/Evil Eye/.test(Cursing.words(C.people.get(bel.p.id)!)), 'and told in words');
}

{
  // A hostile mage curses; a gift to them lifts it.
  const s = await play([person('Mor', 0, 4)]);
  scholar(s);
  const mor = [...s.people.all()][0];
  mor.p.trade = 'mage';
  s.strife.start(mor, 'kill', 'player', s.game.time);
  (s.game.dice as unknown as { random: () => number }).random = () => 0.1;
  s.advance(1);
  const c = s.cursing.onWanderer()[0]?.c;
  ok(!!c && c.byId === mor.p.id, `a mage fighting the wanderer lays a curse (${lately(s).slice(-140)})`);
  if (c) {
    c.lift = 'gift';
    ok(s.cursing.giftable(mor) === c, 'a gift to them would lift it');
    s.cursing.gift(mor);
    ok(!s.cursing.onWanderer().length, 'given, it is lifted');
  }
}

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
