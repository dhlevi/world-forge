/**
 * Magic, stage M8 (docs/design/magic.md; rules/shapes.ts, game/shapes.ts): forms known from a kill,
 * a carcass butchered or a beast tamed (a monster only once studied); the spell's rules (Life and
 * Spirit, the power, never the dead); the wanderer in a form (drawn as it, its pace, teeth and
 * claws, no hands or speech, what falls and what melds by the power, its bulk against wounds, a
 * monster's gifts); changing back at will and at the spell's end; the mind slipping; a person
 * changed; and what is saved.
 * npx tsx apps/game/scripts/shapes-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { Magic, Pools, Skills, Traits, type SpellData } from '../src/actors/components';
import { makeItem } from '../src/actors/items/item';
import { armsOf } from '../src/rules/combat';
import { spellFault } from '../src/rules/magic';
import { formPower, meldOf } from '../src/rules/shapes';
import { describeText } from '../src/rules/spell-words';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { PlacedPerson, StartSite } from '../src/worker/protocol';

let failures = 0;
const told: string[] = [];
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
  const host = { openCity: async () => {}, toTitle() {}, mercy() {}, attacked: (why: string) => void told.push(why) } satisfies SessionHost;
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




const lately = (s: PlaySession) => s.hud.log.slice(-6).map((l) => l.text).join(' | ');
const S = (o: Partial<SpellData>): SpellData => ({ name: 'Shape', effect: 'alter', elements: ['life', 'spirit'], emit: 'self', duration: 'hour', power: 4, components: ['verbal', 'signs'], focus: 'form', shape: 'wolf', ...o });
const rolls = (s: PlaySession, n: number) => {
  s.player!.need(Skills).d100 = () => n;
};
const dice = (s: PlaySession, x: number) => {
  (s.game.dice as unknown as { random: () => number }).random = () => x;
};
const rest = (s: PlaySession) => {
  const P = s.player!.need(Pools).d;
  for (const p of [P.mentBurst, P.mentDay, P.physBurst, P.physDay]) p.value = p.max;
};
/** A shapeshifter: keen mind and will, Transmutation, the parts of a spell of form. */
function shifter(s: PlaySession): Magic {
  const a = s.player!, t = a.need(Traits).d.traits;
  t.intelligence = 16;
  t.willpower = 15;
  a.remove(Magic);
  a.need(Skills).d.levels['spell.transmutation'] = 95;
  const m = s.magic.ensure()!;
  for (const e of ['life', 'spirit']) m.learn('elements', e);
  m.learn('effects', 'alter');
  for (const e of ['self', 'touch']) m.learn('emits', e);
  m.learn('focuses', 'form');
  rest(s);
  return m;
}
const wolf = SPECIES_BY_ID.get('wolf')!, troll = SPECIES_BY_ID.get('troll')!, ghoul = SPECIES_BY_ID.get('ghoul')!;

// ---- The rules ---------------------------------------------------------------------------------------

{
  ok(spellFault(S({})) === null, `a wolf's form at power 4 is sound (${spellFault(S({}))})`);
  ok(/Life and Spirit/.test(spellFault(S({ elements: ['life'] })) ?? ''), 'it needs Life and Spirit together');
  ok(/needs power/.test(spellFault(S({ power: 3 })) ?? ''), `the power must be enough for the form (a wolf ${formPower(wolf)}, a troll ${formPower(troll)})`);
  ok(/dead/.test(spellFault(S({ shape: 'ghoul', power: 8 })) ?? ''), `never the form of the dead (${ghoul.name})`);
  ok(!!spellFault(S({ duration: 'held' })) && !!spellFault(S({ duration: 'instant' })), 'a form is taken for a set time');
  ok(meldOf(4) === 'none' && meldOf(6) === 'worn' && meldOf(9) === 'all', 'what melds goes by the power');
  ok(/take the form of a wolf/.test(describeText(S({}))) && /falls where you change/.test(describeText(S({}))), 'the spell says what it does');
  ok(/wounds close/.test(describeText(S({ shape: 'troll', power: 8 }))), 'and a monster\'s gifts');
}

// ---- Forms known ----------------------------------------------------------------------------------------

{
  const s = await play();
  shifter(s);
  ok(!s.shapes.knownForms().includes('wolf'), 'no form is known to begin with');
  rolls(s, 1);
  ok(!s.magic.cast(S({}), { kind: 'self' }) && /know that form/.test(lately(s)), `an unknown form cannot be taken (${lately(s)})`);
  s.fights.defeated({ kind: 'beast', s: wolf });
  ok(s.shapes.knownForms().includes('wolf') && /ways of a wolf/.test(lately(s)), `a wolf killed is a form known, and told (${lately(s)})`);
  s.fights.defeated({ kind: 'beast', s: troll });
  ok(!s.shapes.knownForms().includes('troll'), 'a monster killed is not known until studied');
  s.shapes.learn('troll', 'butchered');
  ok(s.shapes.knownForms().includes('troll'), 'its carcass butchered, it is');
  s.shapes.learn('ghoul', 'butchered');
  ok(!s.shapes.knownForms().includes('ghoul'), 'the dead never');
  const back = s.shapes.export();
  s.shapes.import(undefined);
  s.shapes.import(back);
  ok(s.shapes.knownForms().includes('wolf') && s.shapes.knownForms().includes('troll'), 'the forms known are saved');
}

// ---- The wanderer in a form --------------------------------------------------------------------------------

{
  const s = await play([person('Ada', 2, 0)]);
  const m = shifter(s);
  s.shapes.learn('wolf', 'killed');
  const a = s.player!, inv = a.need(Inventory);
  const knife = makeItem('dagger');
  knife.loc = { at: 'hand', hand: 'right' };
  inv.d.items.push(knife);
  const wornBefore = inv.worn().length;
  const g = s.game, slowBefore = g.loadSlow();
  // (A plain success: a fine casting would add to the power, and so to what melds.)
  rolls(s, 40);
  ok(s.magic.cast(S({}), { kind: 'self' }), `the spell is cast (${lately(s)})`);
  ok(s.shapes.species()?.id === 'wolf' && g.shapeOf() === 'wolf', `the wanderer is a wolf (${lately(s)})`);
  ok(!inv.d.items.includes(knife) && inv.worn().length === 0 && g.ground.at(g.px, g.py).length >= wornBefore, `at power 4, all worn and held falls where they stand (${g.ground.at(g.px, g.py).length} things)`);
  ok(g.loadSlow() < slowBefore, `a wolf is quicker afoot (${g.loadSlow().toFixed(2)} against ${slowBefore.toFixed(2)})`);
  const arms = armsOf(inv);
  ok(arms.blows.length > 0 && arms.blows.every((b) => b.id.startsWith('natural:')) && !arms.parry, `it fights with its teeth (${arms.blows.map((b) => b.name).join(', ')})`);
  ok(!!s.shapes.handsWhy() && !!s.magic.plan(S({})).why, 'no hands, no speech, no spells');
  s.talking.start();
  ok(/no hands/.test(lately(s)), 'and no talk');
  ok(s.shapes.share('cut') > 1 && s.shapes.share('cut') <= 1.4, `a wolf's smaller body takes more of a wound (${s.shapes.share('cut').toFixed(2)} of a cut)`);
  ok([...g.animals()].some((b) => b.species === 'wolf' && b.x === g.px && b.y === g.py), 'it is drawn as a wolf');
  // The spell's end.
  g.time = (m.d.shape?.until ?? g.time) + 1;
  s.advance(1);
  ok(!s.shapes.form() && /gives you back your own/.test(lately(s)), `the spell runs out, and the wanderer is themself (${lately(s)})`);
}

{
  const s = await play();
  shifter(s);
  s.shapes.learn('troll', 'butchered');
  const a = s.player!, inv = a.need(Inventory);
  const worn = inv.worn().length, all = inv.d.items.length;
  rolls(s, 1);
  ok(s.magic.cast(S({ shape: 'troll', power: 10, duration: 'hours' }), { kind: 'self' }), `a troll's form at power 10 (${lately(s)})`);
  ok(inv.worn().length === worn && inv.d.items.length === all, 'at power 9 or 10, everything melds into the form');
  ok(s.shapes.share('cut') < 0.8, `a troll's bulk takes the worst of a cut (${s.shapes.share('cut').toFixed(2)})`);
  ok(s.shapes.share('burn') > s.shapes.share('cut'), 'fire is its bane');
  const h = a.need((await import('../src/actors/health')).Health);
  h.hurt({ kind: 'cut', sev: 6, part: 'torso', cause: 'test', now: s.game.time });
  const before = h.d.wounds.reduce((t, w) => t + w.sev, 0);
  s.game.time += 1200;
  s.advance(1);
  const after = h.d.wounds.reduce((t, w) => t + w.sev, 0);
  ok(after < before - 1, `a troll's wounds close as it waits (${before.toFixed(1)} to ${after.toFixed(1)})`);
  // The mind slipping: a form held past a day.
  const f = s.shapes.form()!;
  f.until = s.game.time + 5 * 86400;
  f.since = s.game.time - 2 * 86400 - 10;
  dice(s, 0);
  s.advance(1);
  ok((f.lockedUntil ?? 0) > s.game.time, `two days in the form, the mind slips (${lately(s)})`);
  s.shapes.changeBack();
  ok(!!s.shapes.form() && /cannot find your way back/.test(lately(s)), 'and the wanderer cannot change back yet');
  f.lockedUntil = 0;
  rolls(s, 1);
  s.shapes.changeBack();
  ok(!s.shapes.form(), `at will, once the mind is their own (${lately(s)})`);
}

// ---- Another changed ----------------------------------------------------------------------------------------

{
  const s = await play([person('Bel', 1, 0)]);
  shifter(s);
  s.shapes.learn('wolf', 'killed');
  const r = [...s.people.all()][0];
  ok(!!r, 'one stands beside the wanderer');
  if (r) {
    rolls(s, 1);
    dice(s, 0.99);
    s.magic.cast(S({ emit: 'touch' }), { kind: 'foe', f: { kind: 'person', r } });
    ok(s.shapes.personForm(r.p.id)?.id === 'wolf', `a person is changed into a wolf (${lately(s)})`);
    ok(![...s.game.people()].includes(r) && [...s.game.animals()].some((b) => b.species === 'wolf'), 'drawn as one');
    s.talking.to(r.x - s.game.px, r.y - s.game.py);
    ok(/cannot answer/.test(lately(s)), 'who cannot answer');
    const saved = s.shapes.export();
    ok(saved.people?.length === 1, 'and it is saved');
    s.game.time += 4000;
    s.advance(1);
    ok(!s.shapes.personForm(r.p.id), 'until the spell ends');
  }
}

console.log(failures ? `\n${failures} failure(s)` : '\nAll passed.');
process.exit(failures ? 1 : 0);
