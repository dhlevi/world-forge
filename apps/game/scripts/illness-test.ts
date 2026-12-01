/**
 * Illness (docs/design/illness.md, stage 1; actors/illness.ts): severity and immunity racing; the
 * stages and their symptoms; the illness turning, and the immunity kept and waning; the worst of it
 * not killing outright; known by its symptoms until a healer names it; caught from bad water.
 * npx tsx apps/game/scripts/illness-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Health } from '../src/actors/health';
import { Needs } from '../src/actors/needs';
import { Illness, ILLNESS_BY_ID, stageOf } from '../src/actors/illness';
import { bodyMods } from '../src/actors/checks';
import { healerFee } from '../src/game/conversation';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { ChunkData, LocalSite, PlacedPerson, StartSite, TownNode } from '../src/worker/protocol';
import { TILE_M } from '@worldforge/core/local/chunk';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Skills } from '../src/actors/components';
import { Conversation } from '../src/game/conversation';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { carcassOf } from '../src/world/hunting';
import type { Animal } from '../src/world/fauna';
import { residentCard } from '../src/game/person-card';
import type { Resident } from '../src/world/population';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];
const world: SessionWorld = {
  bus: new MessageDispatcher(),
  requestChunk: () => {},
  climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
  requestRoute: async () => ({ steps: null, partial: false }),
  requestPeople: async () => ({ people: [], radius: 96 }),
  site: async () => ({ site: null, gates: [] }),
  starts: () => [],
};
const host = { openCity: async () => {}, toTitle() {}, mercy() {} } satisfies SessionHost;
const site = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;
const N = CHUNK * CHUNK, cx0 = Math.floor(X / CHUNK), cy0 = Math.floor(Y / CHUNK);

function play(lay?: (c: ChunkData) => void): PlaySession {
  const restore = readSave(fixture);
  const o: PlayOptions = { site, tile: [X, Y], sites: [], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession({ ...world, bus: new MessageDispatcher() }, host, o);
  for (let cy = cy0 - 2; cy <= cy0 + 2; cy++) for (let cx = cx0 - 2; cx <= cx0 + 2; cx++) {
    const c = { cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [], ms: 0 } as ChunkData;
    if (cx === cx0 && cy === cy0) lay?.(c);
    s.map.add(c);
  }
  s.map.importChanges([]);
  s.game.z = null;
  s.state.mode = 'local';
  s.advance(1);
  return s;
}
/** Days pass for the body, the needs kept met (fed and watered) unless `starve`. */
function days(s: PlaySession, n: number, activity: 'rest' | 'walk' = 'rest', starve = false): void {
  const a = s.player!, ill = a.get(Illness)!, nd = a.get(Needs)!.d;
  for (let h = 0; h < n * 24; h++) {
    s.game.time += 3600;
    if (!starve) {
      nd.hydrated = 90;
      nd.nourish = 90;
      nd.heat = 0;
      nd.fatigue = 20;
    }
    ill.advance(3600, { activity }, s.game.time);
    a.get(Health)?.advance(3600, { activity }, s.game.time);
  }
}

console.log('the course of an illness');
{
  const s = play(), a = s.player!, ill = a.get(Illness)!;
  ok(!!ill && ill.cases.length === 0, 'the wanderer has a body that can fall ill, and is well');
  ok(!ill.expose('flux', 0, 'nothing', s.game.time, 0.5) && ill.expose('flux', 1, 'the black water', s.game.time, 0) && ill.cases.length === 1, 'exposed, it is caught or not by chance; caught once');
  ok(!ill.expose('flux', 1, 'again', s.game.time, 0), 'not caught twice at once');
  days(s, 0.25);
  ok(!ill.showing && ill.words().length === 0, 'at first it does not show (incubating)');
  days(s, 1.5);
  const c = ill.cases[0];
  ok(stageOf(c.severity) >= 1 && ill.showing && /aching|sick|weak/.test(ill.words().join()), `then its symptoms show: ${ill.words().join('; ')}`);
  ok(!/flux/.test(ill.words().join()), 'known only by its symptoms, not by name');
  const sick = bodyMods(a, 'climbing').filter((m) => /fever|dizziness|weakness|delirium/.test(m.why));
  days(s, 1.5);
  ok(bodyMods(a, 'climbing').some((m) => /fever|dizziness|weakness/.test(m.why)) || sick.length > 0, `it makes things harder (${bodyMods(a, 'climbing').map((m) => `${m.why} ${m.value}`).join(', ')})`);
  const said = ill.assess('The physician');
  ok(/the flux/.test(said) && !!ill.cases[0].known && /the flux/.test(ill.words().join()), `a healer names it: "${said}"`);
  days(s, 12);
  ok(ill.cases.length === 0 && ill.immunityTo('flux', s.game.time) > 0.9, 'in time the body wins, the illness passes, and an immunity is kept');
  s.game.time += 240 * 86400;
  const waned = ill.immunityTo('flux', s.game.time);
  ok(waned < 0.5 && waned > 0, `which wanes over the months (${Math.round(waned * 100)} % after eight months)`);
  ok(healerFee('physician') === 15 && healerFee('priest') === 0 && healerFee('baker') === null, 'physicians ask a fee, priests do not, a baker is no healer');
  s.dispose();
}

console.log('\nat its worst');
{
  const s = play(), a = s.player!, ill = a.get(Illness)!, h = a.get(Health)!;
  ill.expose('plague', 1, 'a flea', s.game.time, 0);
  // Weak and untreated, out walking: the illness outruns the body.
  days(s, 4, 'walk');
  const c = ill.cases[0];
  ok(!!c && c.severity >= 0.99 && !h.dead, `the plague at its worst (${Math.round((c?.severity ?? 0) * 100)} %) does not kill outright`);
  const cap = h.capacities().consciousness;
  ok((h.d.cond.illness ?? 0) > 0.7 && cap < 0.6, `but the mind fails (consciousness ${Math.round(cap * 100)} %)`);
  ok(ill.symptoms().has('fever') && ill.symptoms().has('delirium'), `with fever and delirium: ${ill.words().join('; ')}`);
  ok(ILLNESS_BY_ID.get('plague')!.deadliness === 'deadly' && ILLNESS_BY_ID.get('cold')!.deadliness === 'mild', 'illnesses differ, from a cold to the plague');
  s.dispose();
}

console.log('\nbad water');
{
  const s = play((c) => {
    const k = (Y - cy0 * CHUNK) * CHUNK + (X + 1 - cx0 * CHUNK);
    c.ground[k] = G('black_water');
  });
  const ill = s.player!.get(Illness)!;
  ok(s.body.foulWater(X + 1, Y)?.id === 'flux' && s.body.foulWater(X - 1, Y) === null, 'black water is foul; grass is not water at all');
  let caught = false;
  for (let i = 0; i < 40 && !caught; i++) {
    s.player!.get(Needs)!.d.stomachL = 0;
    s.player!.get(Needs)!.d.hydrated = 30;
    s.body.drinkHere();
    caught = ill.cases.some((c) => c.id === 'flux');
  }
  ok(caught, 'drinking black water gives the flux, sooner or later');
  s.dispose();
}

console.log('\nhealing herbs and rest');
{
  const s = play(), a = s.player!, ill = a.get(Illness)!, inv = a.need(Inventory);
  ok(/no healing herbs/.test(s.body.brewDraught()), 'no herbs, no draught');
  ill.expose('flux', 1, 'test', s.game.time, 0);
  inv.d.items.push(makeItem('herbs', { qty: 3 }));
  a.need(Skills).d.levels.herbalism = 60;
  const said = s.body.brewDraught();
  ok((ill.cases[0].treatedUntil ?? 0) > s.game.time && /draught/.test(said), `a draught of herbs helps the body fight it: "${said}"`);
  // The same illness, treated and not: the treated body wins sooner.
  const imm0 = ill.cases[0].immunity;
  days(s, 1);
  const treatedGain = ill.cases[0].immunity - imm0;
  ill.cases[0].treatedUntil = 0;
  const imm1 = ill.cases[0].immunity;
  days(s, 1);
  ok(treatedGain > (ill.cases[0].immunity - imm1) * 1.2, `treated, immunity comes faster (${Math.round(treatedGain * 100)} against ${Math.round((ill.cases[0].immunity - imm1) * 100)} a day)`);
  s.dispose();
}

console.log('\nthe towns');
{
  const s = play(), e = s.epidemics;
  const t = (id: string, san: number, nb: [number, number][]): TownNode => ({ id, name: id, tier: 'town', pop: 4000, lon: 10, lat: 50, san, nb });
  e.setTowns([t('A', 60, [[1, 1]]), t('B', 60, [[0, 1], [2, 0.5]]), t('C', 20, [[1, 0.5]])]);
  e.seed(0, 'pox', 0.01);
  s.state.mode = 'travel';
  let peak = 0, reachedB = -1, shutA = -1;
  for (let d = 1; d <= 240; d++) {
    s.game.time += 86400;
    e.run();
    peak = Math.max(peak, e.outbreaks.get('A|pox')?.i ?? 0);
    if (reachedB < 0 && e.outbreaks.has('B|pox')) reachedB = d;
    if (shutA < 0 && e.isShut('A')) shutA = d;
  }
  ok(shutA > 0 && !e.isShut('A'), `the town shuts itself in quarantine when it is bad (day ${shutA}), and opens again when it has passed`);
  ok(peak > 0.05, `an outbreak of the pox grows in a town (at worst ${Math.round(peak * 100)} in a hundred sick)`);
  ok(reachedB > 0, `and goes down the road to the next town (on day ${reachedB})`);
  const a = e.outbreaks.get('A|pox');
  ok(!a || a.i < 0.01, `and burns out as the town grows immune (${Math.round((a?.i ?? 0) * 1000) / 10} % sick, ${Math.round((a?.r ?? 1) * 100)} % immune)`);
  ok((e.shares(2).get('flux') ?? 0) > (e.shares(0).get('flux') ?? 0), 'a filthy town has more of the flux every day');
  const saved = e.export();
  e.import(undefined);
  ok(e.outbreaks.size === 0, 'forgotten');
  e.import(saved);
  ok(e.outbreaks.size === Object.keys(saved.outbreaks).length, 'and kept in the save');
  // A flux in the filthy town: talked of in the towns about.
  e.import(undefined);
  e.seed(2, 'flux', 0.03);
  ok(e.news(10, 50, 50).some((n) => /They say there is the flux in C/.test(n)), `and is talked of: ${e.news(10, 50, 50)[0] ?? '(none)'}`);
  s.dispose();
}

console.log('\nthe people about');
{
  const person = (id: string, trade: string, dx: number): PlacedPerson => {
    const at = { x: X + dx, y: Y, z: null };
    return {
      id, name: `${id} Holt`, given: id, female: false, age: 30, culture: 0, people: 'the folk', trade, role: 'head', traits: [], means: 'middling',
      household: `the household of ${id}`, homeId: `h-${id}`, ties: [], template: 'craft', day: 0,
      plan: [{ from: 0, to: 24, act: 'work', place: 'out', at }], home: at, at, facing: 's',
      look: { kind: 'human', skin: '#d8b090', hair: '#5a3a20', hairStyle: 'short', beard: 'none', cloth: ['#7a6a50', '#6a5a46', '#4e5a3e'] },
    } as PlacedPerson;
  };
  const people = [person('Cob', 'cooper', 1), person('Ada', 'physician', -1), { ...person('Ida', 'baker', 2), home: { x: X + 12, y: Y + 3, z: null } }];
  const restore = readSave(fixture);
  const town: LocalSite = { id: 'c1', name: 'Onson', tier: 'town', x: (X + 0.5) * TILE_M, y: -(Y + 0.5) * TILE_M, radiusM: 400 };
  const o: PlayOptions = { site, tile: [X, Y], sites: [town], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession({ ...world, bus: new MessageDispatcher(), requestPeople: async () => ({ people, radius: 96 }) }, host, o);
  for (let cy = cy0 - 1; cy <= cy0 + 1; cy++) for (let cx = cx0 - 1; cx <= cx0 + 1; cx++) s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [], ms: 0 } as ChunkData);
  s.map.importChanges([]);
  s.game.z = null;
  s.state.mode = 'local';
  s.advance(1);
  for (let i = 0; i < 20 && s.people.size < 3; i++) await new Promise((r) => setTimeout(r, 5));
  s.advance(1);
  const byId = (id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
  const ill = s.player!.get(Illness)!;
  s.epidemics.sick.set('Cob', { id: 'cold', since: s.game.time - 2 * 86400 });
  let caught = false;
  for (let i = 0; i < 48 && !caught; i++) {
    s.game.time += 600;
    s.advance(1);
    caught = ill.cases.some((c) => c.id === 'cold');
  }
  const cob = byId('Cob');
  ok(!!cob?.sick && /cough|nose|flushed/.test(residentCard(cob, s.people, s.now()).sections[0].lines.join(' ')), `a sick man shows it: ${residentCard(cob, s.people, s.now()).sections[0].lines.slice(-1)[0]}`);
  ok(caught, 'standing beside him a while, the wanderer catches his cold');
  // Passed on: the wanderer's own illness, to the physician beside them.
  ill.expose('pox', 1, 'test', s.game.time, 0);
  ill.cases.find((c) => c.id === 'pox')!.severity = 0.5;
  let passed = false;
  for (let i = 0; i < 48 && !passed; i++) {
    s.game.time += 600;
    s.advance(1);
    passed = s.epidemics.sick.get('Ada')?.id === 'pox';
  }
  ok(passed, 'and passes the pox to the physician beside them');
  // The sick keep to their beds, or go to a healer at their worst.
  const ida = byId('Ida'), stop = { place: 'out' };
  ok(s.epidemics.goalFor(ida, s.game.time, stop, ida.p.plan[0].at) === undefined, 'well, a baker keeps to her day');
  s.epidemics.sick.set('Ida', { id: 'flux', since: s.game.time - 1.5 * 86400 });
  const home = s.epidemics.goalFor(ida, s.game.time, stop, ida.p.plan[0].at);
  ok(!!home && home.x === X + 12 && home.y === Y + 3, 'badly sick, she keeps to her bed at home');
  s.epidemics.sick.delete('Ada');
  s.epidemics.sick.set('Ida', { id: 'pox', since: s.game.time - 8 * 86400 });
  const to = s.epidemics.goalFor(ida, s.game.time, stop, ida.p.plan[0].at);
  ok(!!to && to.x === byId('Ada').p.home.x && to.y === byId('Ada').p.home.y, `at her worst, she goes to the physician (${s.epidemics.sickOf(ida)?.stage})`);
  // A town shut: no leaving by its gates.
  const st = s.justice.settlement();
  if (st) s.epidemics.shut.set(st.id, s.game.time);
  s.toTravel();
  ok(!!st && s.state.mode === 'local' && /turn you back/.test(s.hud.log.map((l) => l.text).join(' ')), `in a town shut by quarantine, the watch turn the wanderer back from the road (${st?.name})`);
  s.epidemics.shut.clear();
  const c = new Conversation(s, byId('Ada'));
  c.begin(0);
  const heal = c.options().find((x) => x.id === 'heal');
  ok(!!heal && /look me over/.test(heal.label), `a physician offers to look the wanderer over: "${heal?.label}"`);
  s.player!.need(Inventory).d.copper = 100;
  c.ask('heal');
  ok(!!ill.cases.find((x) => x.id === 'pox')?.known && /pox/.test(c.lines.map((l) => l.text).join(' ')), `and names what ails them: ${c.lines.map((l) => l.text).slice(-2).join(' / ')}`);
  s.dispose();
}

console.log('\nfrom animals');
{
  const s = play(), z = s.zoonoses, ill = s.player!.get(Illness)!;
  const fox = SPECIES_BY_ID.get('fox')!, rat = SPECIES_BY_ID.get('rat')!, cow = SPECIES_BY_ID.get('cattle')!, deer = SPECIES_BY_ID.get('red_deer')!;
  ok(z.of(fox)?.z.illness === 'biting_madness' && z.of(rat)?.z.illness === 'rat_fever' && !z.of(deer), 'foxes may carry the biting madness, rats rat fever; deer nothing');
  const count = (sp: typeof fox, n: number) => Array.from({ length: n }, (_, i) => z.carriesKey(sp, `k${i}`)).filter(Boolean).length;
  const foxes = count(fox, 4000), rats = count(rat, 4000);
  ok(foxes > 0 && rats > foxes * 2, `few foxes are mad (${foxes} in 4,000), more rats sick (${rats} in 4,000): the deadlier, the fewer`);
  let key = '';
  for (let i = 0; i < 20000 && !key; i++) if (z.carriesKey(fox, `f${i}`)) key = `f${i}`;
  const mad = { id: key, s: fox } as unknown as Animal;
  ok(z.rabid(mad) && /foams at the mouth/.test(z.sign(mad) ?? ''), `a mad fox shows it, and sets on anyone near: "${z.sign(mad)}"`);
  ok(!z.rabid({ id: 'never-mad-xyz', s: deer } as unknown as Animal), 'a deer is never mad');
  // Its bite.
  let bit = false;
  for (let i = 0; i < 40 && !bit; i++) {
    z.bitten(mad);
    bit = ill.cases.some((c) => c.id === 'biting_madness');
  }
  ok(bit, 'its wounding bite gives the biting madness, sooner or later');
  // A sick cow's carcass, butchered, and its meat eaten raw.
  let ck = '';
  for (let i = 0; i < 20000 && !ck; i++) if (z.carriesKey(cow, `c${i}`)) ck = `c${i}`;
  const carcass = z.markCarcass(carcassOf(cow), cow, ck);
  ok(carcass.foul?.id === 'cattle_fever', 'a sick beast\'s carcass carries what it had');
  const meat = [makeItem('raw_meat', { qty: 4 }), makeItem('hide', {})];
  z.butchered(carcass, meat);
  ok(meat[0].foul?.id === 'cattle_fever' && !meat[1].foul, 'and the meat cut from it carries it (not the hide)');
  const ill2 = new Illness(Illness.fresh());
  s.player!.add(ill2);
  let ate = false;
  for (let i = 0; i < 60 && !ate; i++) {
    z.eaten(meat[0]);
    ate = ill2.cases.some((c) => c.id === 'cattle_fever');
  }
  ok(ate, 'eaten raw, it gives herd fever, sooner or later');
  s.dispose();
}
{
  // Out at night in the marsh: the insects.
  const s = play((c) => c.ground.fill(G('marsh')));
  const ill = s.player!.get(Illness)!;
  s.game.time = Math.ceil(s.game.time / 86400) * 86400 + 20 * 3600 + 60;
  s.advance(1);
  let caught = false;
  for (let n = 0; n < 40 && !caught; n++) {
    for (let h = 0; h < 8 && !caught; h++) {
      s.game.time += 3600;
      s.zoonoses.run();
      caught = ill.cases.some((c) => c.id === 'marsh_fever');
    }
    s.game.time += 16 * 3600;
    s.zoonoses.run();
  }
  ok(caught, 'nights out in the marsh give marsh fever, sooner or later');
  s.dispose();
}

if (failures) {
  console.log(`${failures} failed`);
  process.exit(1);
}
console.log('all illness tests passed');
