/**
 * Reputation (docs/design/reputation.md, stage R1): the store (seen or nothing, shares by level,
 * gains that shrink, fading, the best level known, a disguise's merged), and in play: crimes and
 * deeds where they are done, what strangers make of the wanderer, prices, sentences, the folk who
 * will not ask a villain, and the character sheet's words.
 * npx tsx apps/game/scripts/reputation-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { readSave } from '../src/game/save';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import { questFame } from '../src/game/quests';
import { Reputation, SELF, grow, repWord } from '../src/world/reputation';
import type { Quest } from '../src/game/quests/model';
import type { Resident } from '../src/world/population';
import type { ChunkData, LocalSite, PlacedPerson, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};
const DAY = 86400;

console.log('the store');
{
  const r = new Reputation();
  const where = { city: { id: 'c1', name: 'Onson' }, region: { id: 'r1', name: 'Duchy of Tirirost' }, realm: { id: 'k1', name: 'Realm of Saeril' } };
  ok(!r.deed(SELF, 'warrior', 10, 0, where, 0) && r.at(SELF, 'warrior', 'city', 'c1', 0) === 0, 'a deed no one saw counts for nothing');
  r.deed(SELF, 'warrior', 10, 2, where, 0);
  const c = r.at(SELF, 'warrior', 'city', 'c1', 0), g0 = r.at(SELF, 'warrior', 'region', 'r1', 0);
  const g = r.at(SELF, 'warrior', 'region', 'r1', 2 * DAY), k = r.at(SELF, 'warrior', 'realm', 'k1', 7 * DAY), w = r.at(SELF, 'warrior', 'global', 'world', 21 * DAY);
  ok(c === 10 && g0 === 0, `seen by two: in full in the city at once (${c}); the region has not heard yet`);
  ok(Math.abs(g - 5) < 1e-9 && Math.abs(k - 2.5) < 1e-9 && Math.abs(w - 1) < 1e-9, `the word arrives: half in the region in two days (${g}), a quarter in the kingdom in a week (${k}), a tenth in the world in three weeks (${w.toFixed(1)})`);
  ok(grow(90, 10) < 91.5 && grow(0, 10) === 10, 'gains shrink as a reputation grows');
  const other = { city: { id: 'c2', name: 'Vedpura' }, region: { id: 'r1', name: 'Duchy of Tirirost' }, realm: { id: 'k1', name: 'Realm of Saeril' } };
  const kn = r.known(SELF, 'warrior', other, 21 * DAY), want = 5 * Math.pow(0.5, 19 / 240) * 0.9;
  ok(Math.abs(kn - want) < 1e-6, `in another city of the region, known by the region's (${kn.toFixed(2)})`);
  ok(Math.abs(r.at(SELF, 'warrior', 'city', 'c1', 120 * DAY) - 5) < 0.01, 'a city\'s reputation fades by half in 120 days');
  ok(Math.abs(r.at(SELF, 'warrior', 'global', 'world', 751 * DAY) - 0.5) < 0.01, 'the world\'s in two years');
  r.deed('grey-friar', 'criminal', 20, 3, where, 751 * DAY);
  ok(r.at(SELF, 'criminal', 'city', 'c1', 751 * DAY) === 0, 'a disguise\'s deeds are its own');
  r.merge('grey-friar', SELF, where, 751 * DAY);
  ok(r.at(SELF, 'criminal', 'city', 'c1', 751 * DAY) > 15, 'seen through, they join the wanderer\'s');
  ok(r.at(SELF, 'criminal', 'region', 'r1', 760 * DAY) > 0 && r.at('grey-friar', 'criminal', 'region', 'r1', 760 * DAY) === 0, 'and the word of them still on its way arrives as the wanderer\'s');
  const back = new Reputation();
  back.import(JSON.parse(JSON.stringify(r.export())));
  ok(Math.abs(back.at(SELF, 'warrior', 'city', 'c1', 800 * DAY) - r.at(SELF, 'warrior', 'city', 'c1', 800 * DAY)) < 1e-9, 'saved and read back');
  ok(repWord(3) === null && repWord(25) === 'known' && repWord(97) === 'legendary', 'words for its size');
}

console.log('what quests make the wanderer known for');
{
  const q = (template: string, types: string[], level = 'job') => ({ template, level, parts: [{ tasks: types.map((type) => ({ type })) }] }) as unknown as Quest;
  ok(questFame(q('job_bounty', ['defeat', 'talk']))[0][0] === 'warrior', 'a bounty: as a warrior');
  ok(questFame(q('job_supplies', ['deliver']))[0][0] === 'trader', 'goods carried: as a trader');
  ok(questFame(q('job_scout', ['explore', 'talk']))[0][0] === 'academic', 'a ruin looked into: as a scholar');
  ok(questFame(q('job_herbs', ['collect']))[0][0] === 'hero', 'herbs fetched: as a friend to the folk');
}

// ---- In play ------------------------------------------------------------------------------------
const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];
const person = (id: string, trade: string, dx: number, dy: number, o: Partial<PlacedPerson> = {}): PlacedPerson => {
  const at = { x: X + dx, y: Y + dy, z: null };
  return {
    id, name: `${id} Holt`, given: id, female: false, age: 30, culture: 0, people: 'the folk', trade, role: 'head', traits: [], means: 'middling',
    household: `the household of ${id}`, homeId: `h-${id}`, ties: [], template: /guard/.test(trade) ? 'guard' : 'craft', day: 0,
    plan: [{ from: 0, to: 24, act: 'work', place: 'out', at }], home: at, at, facing: 's',
    look: { kind: 'human', skin: '#d8b090', hair: '#5a3a20', hairStyle: 'short', beard: 'none', cloth: ['#7a6a50', '#6a5a46', '#4e5a3e'] }, ...o,
  };
};
function world(people: PlacedPerson[]): SessionWorld {
  return {
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people, radius: 96 }),
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
  };
}
const host = { openCity: async () => {}, toTitle() {}, mercy() {} } satisfies SessionHost;
const site = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;
const town: LocalSite = { id: 'c1', name: 'Onson', tier: 'town', x: (X + 0.5) * TILE_M, y: -(Y + 0.5) * TILE_M, radiusM: 400, region: { id: 'r1', name: 'Duchy of Tirirost' }, realm: { id: 'k1', name: 'Realm of Saeril' } };
async function play(people: PlacedPerson[]): Promise<PlaySession> {
  const restore = readSave(fixture);
  const o: PlayOptions = { site, tile: [restore.player.x, restore.player.y], sites: [town], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world(people), host, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let cy = cy0 - 1; cy <= cy0 + 1; cy++) for (let cx = cx0 - 1; cx <= cx0 + 1; cx++) {
    s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [], ms: 0 } as ChunkData);
  }
  s.game.z = null;
  s.advance(1);
  for (let i = 0; i < 20 && s.people.size < people.length; i++) await new Promise((r) => setTimeout(r, 5));
  s.advance(1);
  (s.game as unknown as { isVisible: () => boolean }).isVisible = () => true;
  return s;
}
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const log = (s: PlaySession) => s.hud.log.map((l) => l.text).join(' / ');

console.log('\nin play');
{
  const s = await play([person('Cob', 'cooper', 1, 0), person('Ann', 'merchant', 3, 1), person('Gar', 'guard', 12, 0)]);
  const rep = s.reputation;
  ok(rep.here().city?.id === 'c1' && rep.here().region?.id === 'r1' && rep.here().realm?.id === 'k1', 'where the wanderer is: the city, its region and its kingdom');
  const cob = byId(s, 'Cob'), ann = byId(s, 'Ann');
  const before = rep.attitude(cob);
  rep.deed('hero', 30, 3);
  ok(rep.known('hero') > 20 && rep.attitude(cob) > before + 10, `a known hero is better thought of (${before.toFixed(1)} to ${rep.attitude(cob).toFixed(1)})`);
  ok(/Word of you goes about Onson/.test(log(s)), 'and the word going about is told');
  ok(rep.doorMod() > 0 && rep.sentenceFactor() < 1, 'a hero is let in more readily, and judged more lightly');
  rep.deed('trader', 40, 1);
  ok(rep.buyFactor() < 1 && rep.sellFactor() > 1, 'a known trader buys for less and sells for more');
  ok(rep.attitude(ann) - rep.attitude(cob) > 5, 'a merchant thinks the more of a known trader');
  // A crime in the street: Villainy, in the city and (half) the region.
  s.fights.attack({ kind: 'person', r: cob });
  s.fights.attack({ kind: 'person', r: cob });
  ok(rep.store.at('self', 'villainy', 'city', 'c1', s.game.time) > 0 && rep.store.at('self', 'villainy', 'region', 'r1', s.game.time + 3 * DAY) > 0, 'an assault seen: a name as a villain in the city, and in a few days its region');
}
{
  const s = await play([person('Cob', 'cooper', 2, 0), person('Gar', 'guard', 4, 0), person('Nim', 'thief', 3, 2, { template: 'thief' })]);
  const rep = s.reputation;
  rep.deed('villainy', 80, 4);
  ok(rep.notorious(), 'known as a villain: notorious');
  ok(rep.sentenceFactor() > 1 && rep.attitude(byId(s, 'Cob')) < -20, 'judged more harshly, and thought ill of');
  ok(s.quests.askOf(byId(s, 'Cob')) === null, 'the folk do not ask a villain for help');
  s.advance(5);
  ok(/We know what you are/.test(log(s)), 'the watch warn a notorious villain off');
  const lines = rep.lines();
  ok(lines.some((l) => l.name === 'Onson' && l.types.some((t) => t.type === 'villainy' && t.word === 'legendary')), `the character sheet: ${lines.map((l) => `${l.name}: ${l.types.map((t) => `${t.word} ${t.as}`).join(', ')}`).join(' | ')}`);
  const saved = JSON.parse(JSON.stringify(rep.export()));
  rep.import(saved);
  ok(rep.notorious(), 'saved and read back with the game');
}

console.log('\noutfits and disguises');
{
  const s = await play([person('Cob', 'cooper', 1, 0), person('Ann', 'merchant', 3, 1, { tie: 'friend' }), person('Gar', 'guard', 30, 0)]);
  const of = s.outfits, inv = s.player!.need(Inventory);
  const dice = s.game.dice as unknown as { random: () => number };
  const roll = dice.random.bind(dice);
  ok(inv.worn().length > 0, `the wanderer wears ${inv.worn().length} things`);
  const plain = of.save('Everyday');
  ok(typeof plain !== 'string' && plain.items.length === inv.worn().length && !plain.disguise, 'what is worn is kept as an outfit');
  const off = inv.worn().find((i) => !inv.whyRemove(i) && inv.bestPlace(i))!;
  inv.put(off, inv.bestPlace(off)!);
  ok(off.loc?.at !== 'worn', `the ${off.def} taken off`);
  of.wear((plain as { id: string }).id);
  ok(inv.get(off.uid)?.loc?.at === 'worn', 'changing into the outfit puts it back on');
  // A disguise kept from what is worn: worn now, with a persona of its own.
  const d = of.save('Friar', { persona: 'the grey friar', claims: 'a mendicant brother' });
  ok(typeof d !== 'string' && !!of.wearing && of.quality() > 0 && s.reputation.persona === `d:${(d as { id: string }).id}`, `a disguise kept is worn (${of.quality()}): the wanderer is taken for the grey friar`);
  const p = s.reputation.persona;
  of.wearing!.quality = 100;
  s.reputation.deed('hero', 20, 2);
  ok(s.reputation.store.at(p, 'hero', 'city', 'c1', s.game.time) > 0 && s.reputation.store.at('self', 'hero', 'city', 'c1', s.game.time) === 0, 'a deed in it is the persona\'s, not the wanderer\'s');
  // A crime in it, not seen through: on the persona's record, not the wanderer's.
  dice.random = () => 0.99;
  s.justice.crime('assault', byId(s, 'Cob'));
  ok(s.law.wanted('c1') && s.reputation.persona === p, 'an assault in the disguise: the persona is wanted');
  const cloak = inv.worn().find((i) => !inv.whyRemove(i) && inv.bestPlace(i))!;
  inv.put(cloak, inv.bestPlace(cloak)!);
  s.advance(1);
  ok(!of.wearing && s.reputation.persona === 'self' && !s.law.wanted('c1'), 'out of the disguise, the wanderer is not wanted');
  dice.random = roll;
  of.wear((d as { id: string }).id);
  ok(!!of.wearing, 'put on again');
  // Seen through: the persona's name and record join the wanderer's here, and it is burnt here.
  of.wearing!.quality = 20;
  dice.random = () => 0;
  s.justice.crime('assault', byId(s, 'Cob'));
  dice.random = roll;
  ok(/sees through your disguise/.test(log(s)), 'a poor disguise is seen through by a witness');
  ok(s.reputation.persona === 'self' && s.law.wantedIn().some((w) => w.id === 'c1'), 'it is burnt here, and the wanderer is wanted for its crimes');
  ok(s.reputation.store.at('self', 'hero', 'city', 'c1', s.game.time) > 0 && s.reputation.store.at('self', 'villainy', 'city', 'c1', s.game.time) > 0, 'and its name here joins the wanderer\'s');
  const saved = JSON.parse(JSON.stringify(s.reputation.export()));
  s.reputation.import(saved);
  ok(!!of.wearing && s.reputation.persona === 'self', 'the disguise worn, and where it is burnt, are saved');
  ok(s.reputation.personas().some((x) => x.name === 'the grey friar' && x.worn), 'the character sheet lists the persona');
}
{
  const s = await play([person('Ann', 'merchant', 1, 0, { tie: 'friend' })]);
  const of = s.outfits;
  const d = of.save('Pedlar', { persona: 'a pedlar from the coast' }) as { id: string };
  ok(typeof d !== 'string', 'a second disguise');
  of.wearing!.quality = 50;
  const dice = s.game.dice as unknown as { random: () => number };
  dice.random = () => 0.3;
  s.talking.to(1, 0);
  ok(/sees through your disguise/.test(log(s)), 'one of the wanderer\'s own people knows them at close quarters');
}
{
  const s = await play([person('Gar', 'guard', 1, 0)]);
  const of = s.outfits;
  of.save('Hood', { persona: 'a stranger' });
  of.wearing!.quality = 95;
  s.justice.arrest(byId(s, 'Gar'));
  ok(/sees through your disguise/.test(log(s)) && s.reputation.persona === 'self', 'arrested, the disguise is given away');
}

console.log('\nfrom review: opinions, debts, the city view, prices, close looks');
{
  const s = await play([person('Cob', 'cooper', 1, 0), person('Ann', 'merchant', 3, 1)]);
  const of = s.outfits, ops = s.people.opinions, rep = s.reputation;
  ok(!!rep.knownWords() === false, 'known for nothing yet: the city view says nothing of it');
  rep.deed('warrior', 30, 3);
  ok(/You are .* as a fighter here\./.test(rep.knownWords() ?? ''), `the city view: "${rep.knownWords()}"`);
  const { localPrice } = await import('../src/game/hospitality');
  const before = localPrice(s, 100, 'service');
  rep.deed('criminal', 60, 4);
  ok(localPrice(s, 100, 'service') > before, `an inn charges a known rogue more (${before} to ${localPrice(s, 100, 'service')})`);
  ops.add('Cob', 'Cob Holt', 'shared a drink', 20, s.game.time, 30);
  const d = of.save('Friar', { persona: 'the grey friar' }) as { id: string };
  of.wearing!.quality = 100;
  ok(ops.of('Cob', s.game.time) === 0 && !ops.knows('Cob') && ops.knows('Cob', 'self'), 'in disguise, Cob has not met the friar, though he knows the wanderer');
  ops.add('Cob', 'Cob Holt', 'the friar was rude', -30, s.game.time, 30);
  ok(ops.of('Cob', s.game.time) < 0, 'what he thinks of the friar is the friar\'s');
  // A debt run up in the disguise is the wanderer's own.
  s.law.crime({ id: 'c1', name: 'Onson' }, 'debt', 'the dice house', 1, s.game.time, 40);
  ok(!s.law.wanted('c1'), 'a debt run up in a disguise is not the disguise\'s');
  const inv = s.player!.need(Inventory);
  const piece = inv.worn().find((i) => !inv.whyRemove(i) && inv.bestPlace(i))!;
  inv.put(piece, inv.bestPlace(piece)!);
  s.advance(1);
  ok(s.law.wanted('c1') && ops.of('Cob', s.game.time) > 0, 'out of it, the wanderer owes it; and Cob still thinks well of the wanderer');
  of.wear(d.id);
  of.wearing!.quality = 10;
  const dice = s.game.dice as unknown as { random: () => number };
  const roll = dice.random.bind(dice);
  dice.random = () => 0;
  ok(of.closeLookAt('p7', 'The innkeeper') && /The innkeeper sees through your disguise/.test(log(s)), 'an innkeeper, face to face, may see through a disguise');
  dice.random = roll;
  ok(ops.of('Cob', s.game.time) < 20 && ops.knows('Cob', 'self'), `seen through, what Cob thought of the friar is what he thinks of the wanderer (${ops.of('Cob', s.game.time).toFixed(1)})`);
}

console.log('\nthe medium batch: the watch, the underworld, rumour, inns, the arena');
{
  const s = await play([person('Cob', 'cooper', 2, 0), person('Gar', 'guard', 4, 0), person('Fen', 'pedlar', 1, 1, { note: 'secretly fences stolen goods' })]);
  const rep = s.reputation, inv = s.player!.need(Inventory);
  // Rumour: a deed told of is talked of in the town.
  rep.deed('warrior', 6, 3, rep.here(), undefined, 'killed a robber');
  ok(rep.rumours().some((l) => /They say it was you who killed a robber/.test(l)), `talked of: "${rep.rumours()[0]}"`);
  ok(rep.toldOf()[0]?.what === 'killed a robber', 'and the journal lists it');
  // Mentioned on meeting: once a day.
  rep.deed('hero', 80, 4);
  ok(!!rep.mention(byId(s, 'Cob')) && rep.mention(byId(s, 'Cob')) === null, 'a stranger speaks of the wanderer\'s name on meeting them, once a day');
  // The underworld's work: asked by rogues, of a known criminal.
  const { isRogue } = await import('../src/game/quests');
  const { TEMPLATES } = await import('../src/game/quests/templates');
  ok(isRogue(byId(s, 'Fen')) && !isRogue(byId(s, 'Cob')), 'one who fences stolen goods is a rogue; a cooper is not');
  const rogueWork = TEMPLATES.filter((t) => t.rogue).map((t) => t.id);
  ok(rogueWork.includes('job_smuggle') && rogueWork.includes('job_fence'), `the underworld's work: ${rogueWork.join(', ')}`);
  ok(questFame({ template: 'job_smuggle', level: 'job', parts: [{ tasks: [{ type: 'deliver' }] }] } as unknown as Quest)[0][0] === 'criminal', 'done, it is a name as a criminal');
  // A known villain: shunned by inns and those who post work; the watch stop and search.
  rep.deed('villainy', 90, 4);
  ok(rep.shunned() === null, 'one known better still as a hero is not shunned');
  const loot = makeItem('ring');
  loot.stolen = 'the household of Hal';
  inv.stow(loot);
  s.advance(5);
  const l = log(s);
  ok(/Hold there\. We know what you are/.test(l), 'the watch stop a notorious villain, and search them');
  ok(/finds a ring|finds nothing; you keep your hands steady/.test(l), 'the stolen ring is found, or kept hidden by Sleight of hand');
  if (/finds a ring/.test(l)) ok(!inv.get(loot.uid) && s.law.unserved('c1').some((c) => c.kind === 'theft'), 'found: taken, and theft on the record');
  const before = log(s).length;
  s.advance(5);
  ok(!log(s).slice(before).includes('Hold there'), 'stopped once a day in a town');
}
{
  const s = await play([]);
  s.reputation.deed('villainy', 90, 4);
  ok(s.reputation.shunned() === 'one of your name', 'a known villain is shunned (inns, taverns, notice boards)');
}
{
  const s = await play([]);
  const arena = { id: 'c1', name: 'Onson' } as never;
  const base = s.arenas.purse(arena, 100);
  s.reputation.deed('warrior', 80, 6);
  ok(base === 100 && s.arenas.purse(arena, 100) > 120, `the arena pays a renowned fighter more (${base} to ${s.arenas.purse(arena, 100)})`);
}

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log('\nall passed');
