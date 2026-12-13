/**
 * Magic, stage M7 (docs/design/magic.md; rules/sigils.ts, game/sigils.ts): figures from names and
 * from spells; the peoples who hide their true names, and learning them; drawing a sigil (a writing
 * kit, the script read); scrying, cursing at a distance and calling through a sigil, and a false
 * sigil finding no one; found spell books in a people's script; and what is saved.
 * npx tsx apps/game/scripts/sigils-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { Magic, Pools, Skills, Traits, type SpellData } from '../src/actors/components';
import { makeItem } from '../src/actors/items/item';
import { hidesNames, namedUse, sigilPoints, spellFigure, trueNameOf } from '../src/rules/sigils';
import { spellFault } from '../src/rules/magic';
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



const S = (o: Partial<SpellData>): SpellData => ({ name: 'Test', effect: 'sense', elements: ['mind'], emit: 'named', duration: 'instant', power: 4, components: ['signs'], ...o });
const ALL = { elements: ['mind', 'spirit', 'curse'], effects: ['sense', 'bind'], emits: ['named', 'self'] };
const LV = { divination: 90, necromancy: 90, enchantment: 90, conjuration: 90 };
const hiding = (() => {
  for (let i = 0; i < 200; i++) if (hidesNames(i)) return i;
  return 0;
})();
const open = (() => {
  for (let i = 0; i < 200; i++) if (!hidesNames(i)) return i;
  return 1;
})();

// ---- The rules ---------------------------------------------------------------------------------------

{
  const a = sigilPoints('Nordic', 'Asta'), b = sigilPoints('Nordic', 'Asta');
  ok(JSON.stringify(a) === JSON.stringify(b) && a.length >= 2, 'a name\'s figure is the same each time');
  ok(JSON.stringify(sigilPoints('Nordic', 'Asta')) !== JSON.stringify(sigilPoints('Celtic', 'Asta')), 'and differs between scripts');
  ok(hidesNames(hiding) && !hidesNames(open), `some peoples hide their true names (${hiding}), others do not (${open})`);
  ok(trueNameOf('p1', hiding) === trueNameOf('p1', hiding) && trueNameOf('p1', hiding) !== trueNameOf('p2', hiding), 'a true name is the person\'s own');
  ok(namedUse(S({})) === 'scry' && namedUse(S({ effect: 'bind', elements: ['spirit'] })) === 'call' && namedUse(S({ effect: 'bind', elements: ['curse'], curse: { type: 'ill-luck', lift: 'moon' } })) === 'curse', 'scrying, calling and cursing go through a sigil');
  ok(!!spellFault(S({ effect: 'harm', elements: ['fire'] })) && spellFault(S({})) === null, 'a firebolt does not');
  ok(spellFigure(S({}), 'Nordic').length >= 2, 'a spell has its figure');
}

// ---- Names, sigils, and spells through them -------------------------------------------------------------

{
  const s = await play([person('Ada', 0, 3), person('Bel', 0, 9)]);
  mage(s, LV, ALL);
  const g = s.game, a = s.player!, SG = s.sigils;
  const [ada, bel] = [...s.people.all()];
  ada.p.culture = open;
  bel.p.culture = hiding;
  bel.p.household = ada.p.household;
  for (const r of [ada, bel]) s.people.opinions.learn(r.p.id, r.p.name, ['name'], g.time);
  s.advance(1);
  ok(SG.names.has(ada.p.id) && SG.names.has(bel.p.id), 'the names told are remembered');
  ok(/writing kit/.test(SG.whyNotDraw(SG.names.get(ada.p.id)!) ?? ''), 'a sigil needs a writing kit');
  a.need(Inventory).stow(makeItem('writing_kit'));
  ok(/Reading 45/.test(SG.whyNotDraw(SG.names.get(bel.p.id)!) ?? ''), 'and the script read');
  a.need(Skills).language(String(open), 'Open', 60, 60);
  a.need(Skills).language(String(hiding), 'Hidden', 60, 60);
  await SG.draw(ada.p.id);
  const sigA = SG.carried()[0];
  ok(!!sigA?.named?.truthful, `a sigil of Ada drawn (${lately(s).slice(-90)})`);
  // A hidden true name.
  ok(!SG.drawnName(SG.names.get(bel.p.id)!).truthful, 'Bel\'s people hide their true names: the name she goes by is not it');
  ok(!SG.mayTellTrue(bel), 'she will not tell it to a stranger');
  s.people.opinions.add(ada.p.id, ada.p.name, 'a friend', 50, g.time, 60);
  ok(SG.householdTrue(ada).some((n) => n.id === bel.p.id), 'one of her household who thinks well of the wanderer may tell it');
  s.say(SG.tellHousehold(ada));
  ok(SG.drawnName(SG.names.get(bel.p.id)!).truthful && /true name is/.test(lately(s)), `told her true name (${lately(s).slice(-80)})`);
  // Scrying.
  rolls(s, 5);
  rest(s);
  s.magic.cast(S({ name: 'Far Sight' }), { kind: 'named', uid: sigA.uid });
  ok(/see Ada/.test(lately(s)), `scrying through the sigil (${lately(s).slice(-120)})`);
  // A curse at a distance, on one not about.
  const far = makeItem('sigil', { name: 'sigil of Cor' });
  far.named = { pid: 'far-1', name: 'Cor Fenn', truthful: true };
  a.need(Inventory).stow(far);
  rest(s);
  s.magic.cast(S({ name: 'The Evil Eye', effect: 'bind', elements: ['curse'], power: 3, curse: { type: 'ill-luck', lift: 'moon' } }), { kind: 'named', uid: far.uid });
  ok(s.cursing.people.get('far-1')?.type === 'ill-luck' && /shudders/.test(lately(s)), `a curse laid at a distance (${lately(s).slice(-100)})`);
  // A false sigil.
  const lie = makeItem('sigil', { name: 'sigil of Dun' });
  lie.named = { pid: 'far-2', name: 'Dun', truthful: false };
  a.need(Inventory).stow(lie);
  rest(s);
  s.magic.cast(S({ name: 'Far Sight' }), { kind: 'named', uid: lie.uid });
  ok(/finds no one/.test(lately(s)), 'a sigil of a false name finds no one');
  // Calling.
  await SG.draw(bel.p.id);
  const sigB = SG.carried().find((i) => i.named?.pid === bel.p.id)!;
  (g.dice as unknown as { random: () => number }).random = () => 0.99;
  bel.x = X;
  bel.y = Y + 8;
  rest(s);
  s.magic.cast(S({ name: 'The Calling', effect: 'bind', elements: ['spirit'], power: 6 }), { kind: 'named', uid: sigB.uid });
  ok(bel.kept === 'follow' && /starts toward you/.test(lately(s)), `a calling (${lately(s).slice(-100)})`);
  for (let i = 0; i < 12 && bel.kept; i++) s.sigils.tick(g.time);
  ok(!bel.kept && Math.max(Math.abs(bel.x - g.px), Math.abs(bel.y - g.py)) <= 1, `she comes (${lately(s).slice(-100)})`);
  // Saved.
  const saved = SG.export();
  SG.import(saved);
  ok(SG.names.get(bel.p.id)?.trueName !== undefined, 'the names and true names known are saved');
}

{
  // A found spell book in a people's script.
  const s = await play();
  mage(s, LV, ALL);
  const a = s.player!;
  const book = makeItem('spell_book');
  a.need(Inventory).stow(book);
  s.magic.fill(book);
  ok(book.script !== undefined, `a found book is written in a people's script (${book.script})`);
  a.need(Skills).d.languages[String(book.script)] = { name: 'Its tongue', speak: 0, read: 0 };
  const sp = book.spells!.find((x) => s.teaching.unknownParts(x).length) ?? book.spells![0];
  a.remove(Magic);
  s.magic.ensure();
  ok(/script/.test(s.teaching.whyNotDecode(sp) ?? '') || !s.teaching.unknownParts(sp).length, `its script must be read to decode it (${s.teaching.whyNotDecode(sp)})`);
  a.need(Skills).language(String(book.script), 'Its tongue', 40, 40);
  ok(!/script/.test(s.teaching.whyNotDecode(sp) ?? ''), 'read at 30, it can be');
}

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
