/**
 * Magic, stage M6 (docs/design/magic.md; rules/magic.ts focuses, game/body-magic.ts): the focus as
 * a part (its faults, weight and learning); cleansing, hair and beard grown and shed, scars faded
 * and a brand taken off (and found out), a face of magic (a persona, undone by Undoing), lost parts
 * regrown, the body's sex changed and turned back; on others, welcome or not; and what is saved.
 * npx tsx apps/game/scripts/body-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { Body, Identity, Magic, Pools, Skills, Traits, type SpellData } from '../src/actors/components';
import { Needs } from '../src/actors/needs';
import { partsOf, rankFor } from '../src/rules/teaching';
import { complexity, spellFault, whyNotCast } from '../src/rules/magic';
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


const S = (o: Partial<SpellData>): SpellData => ({ name: 'Test', effect: 'alter', elements: ['life'], emit: 'self', duration: 'hour', power: 4, components: ['signs'], ...o });
const ALL = { elements: ['life', 'water', 'light', 'spirit'], effects: ['alter', 'unbind', 'create'], emits: ['self', 'touch', 'target'] };
const LV = { restoration: 90, transmutation: 90, illusion: 90, abjuration: 90 };
const learnFocuses = (s: PlaySession) => {
  for (const f of ['clean', 'hair', 'beard', 'scars', 'face', 'limb', 'sex']) s.player!.need(Magic).learn('focuses', f);
};

// ---- The focus as a part ---------------------------------------------------------------------------

{
  ok(spellFault(S({ focus: 'hair', dir: 'grow' })) === null, `hair growth is sound (${spellFault(S({ focus: 'hair', dir: 'grow' }))})`);
  ok(!!spellFault(S({ focus: 'hair' })), 'hair must be grown or shed');
  ok(!!spellFault(S({ focus: 'clean' })), 'cleansing is not Alter with Life');
  ok(!!spellFault(S({ focus: 'face' })), 'a face is worked with Light');
  ok(complexity(S({ focus: 'sex' })) > complexity(S({ focus: 'hair', dir: 'grow' })), 'the body\'s sex is dearer than its hair');
  ok(partsOf(['restoration']).focuses.includes('scars') && rankFor('focuses', 'sex') === 2, 'Restoration teaches the scars; the sex of the body is a master\'s');
  ok(spellFault(S({ focus: 'sex', duration: 'lasting' })) === null, 'a change of sex may be lasting');
  const s = await play();
  mage(s, LV, ALL);
  ok(/do not know how to work on/.test(whyNotCast(s.player!, S({ focus: 'hair', dir: 'grow' })) ?? ''), 'a focus must be learnt');
}

// ---- On oneself ----------------------------------------------------------------------------------

{
  const s = await play([person('Ada', 0, 1)]);
  mage(s, LV, ALL);
  learnFocuses(s);
  const g = s.game, a = s.player!;
  rolls(s, 5);
  // Cleansing.
  a.need(Needs).d.grime = 70;
  const shirt = a.need(Inventory).worn()[0];
  if (shirt) shirt.dirt = 60;
  rest(s);
  s.magic.cast(S({ name: 'Cleansing', effect: 'unbind', elements: ['water'], focus: 'clean', duration: 'instant' }), { kind: 'self' });
  ok((a.need(Needs).d.grime ?? 0) < 1 && (!shirt || (shirt.dirt ?? 0) < 1), `cleansed, body and clothes (${lately(s).slice(-100)})`);
  // Hair.
  const body = a.need(Body), before = body.hairCm;
  rest(s);
  s.magic.cast(S({ name: 'Hair Growth', focus: 'hair', dir: 'grow' }), { kind: 'self' });
  ok(body.hairCm - before >= 24, `hair grown (at least 24 cm) (${before.toFixed(1)} to ${body.hairCm.toFixed(1)})`);
  rest(s);
  s.magic.cast(S({ name: 'Shearing', focus: 'hair', dir: 'shed', power: 10 }), { kind: 'self' });
  ok(body.hairCm < 0.5 && body.d.hairStyle === 'shaved', `and shed (${body.d.hairStyle})`);
  // Scars, and a brand.
  body.d.wounds.push({ part: 'arm.l', kind: 'cut', severity: 3, scar: 'a scar on the arm' }, { part: 'hand', kind: 'burn', severity: 3, scar: 'a thief\'s brand on the hand, from Onson' });
  rest(s);
  s.magic.cast(S({ name: 'Fading of Scars', effect: 'unbind', focus: 'scars', duration: 'instant', power: 4 }), { kind: 'self' });
  ok(!body.d.wounds.some((w) => /brand/.test(w.scar ?? '')), `scars faded, the brand among them (${lately(s).slice(-120)})`);
  ok(s.bodyMagic.foundUnbranded({ id: 'tw1', name: 'Onson' }) && s.law.unserved('tw1').some((c) => c.kind === 'unbranding'), 'the place that branded them finds it gone: a crime');
  ok(s.law.sentence('tw1', 1).brand, 'and brands them again');
  // A face of magic.
  rest(s);
  s.magic.cast(S({ name: 'Aldo the Pedlar', elements: ['light'], focus: 'face' }), { kind: 'self' });
  ok(s.outfits.persona() === 'm:Aldo the Pedlar' && s.outfits.quality() >= 80, `a face of magic is a persona (${s.outfits.persona()}, ${s.outfits.quality()})`);
  const saved = s.outfits.export();
  ok(!!saved.glamour, 'and is saved');
  rest(s);
  s.magic.cast(S({ name: 'Undoing', effect: 'unbind', elements: ['spirit'], duration: 'instant' }), { kind: 'self' });
  ok(!s.outfits.glamour, 'Undoing ends it');
  // Lost parts.
  const h = s.health()!;
  const finger = h.plan.find((p) => p.sever && /finger/.test(p.name))!;
  h.d.lost.push(finger.id);
  rest(s);
  s.magic.cast(S({ name: 'Regrowing', effect: 'create', focus: 'limb', duration: 'day', power: 5 }), { kind: 'self' });
  ok(!!s.bodyMagic.regrow, `the regrowing begins (${lately(s).slice(-100)})`);
  for (let i = 0; i < 30 && h.d.lost.includes(finger.id); i++) {
    const n = a.need(Needs).d;
    n.hydrated = 100;
    n.nourish = 100;
    n.fatigue = 0;
    s.advance(3600);
  }
  ok(!h.d.lost.includes(finger.id), `the ${finger.name} grows back in a day (${lately(s).slice(-100)})`);
  // The body's sex.
  const id = a.need(Identity), was = id.d.female;
  rest(s);
  s.magic.cast(S({ name: 'The Turning', focus: 'sex', power: 6 }), { kind: 'self' });
  ok(id.d.female === !was && body.d.beardless === !was, `the body's sex changed (${lately(s).slice(-100)})`);
  ok(h.plan.some((p) => p.sex === (was ? 'm' : 'f')), 'its parts with it');
  s.advance(3700);
  ok(id.d.female === was, `and turned back in its time (${lately(s).slice(-80)})`);
  // Saved.
  const bm = s.bodyMagic.export();
  s.bodyMagic.import(bm);
  ok(JSON.stringify(s.bodyMagic.export()) === JSON.stringify(bm), 'the body magic under way is saved');
  void g;
}

// ---- On others -----------------------------------------------------------------------------------

{
  const s = await play([person('Bel', 0, 1)]);
  mage(s, LV, ALL);
  learnFocuses(s);
  const g = s.game, bel = [...s.people.all()][0];
  rolls(s, 5);
  rest(s);
  s.magic.cast(S({ name: 'Hair Growth', focus: 'hair', dir: 'grow', emit: 'touch' }), { kind: 'foe', f: { kind: 'person', r: bel } });
  ok(s.people.opinions.of(bel.p.id, g.time) > 0, `a kindness is welcome (${lately(s).slice(-100)})`);
  (g.dice as unknown as { random: () => number }).random = () => 0.99;
  const was = bel.p.female;
  rest(s);
  s.magic.cast(S({ name: 'The Turning', focus: 'sex', emit: 'touch', power: 8 }), { kind: 'foe', f: { kind: 'person', r: bel } });
  ok(bel.p.female === !was || /shrugs/.test(lately(s)), `cast on another unwilling, the change (or it is shrugged off) (${lately(s).slice(-120)})`);
}

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
