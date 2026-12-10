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
  const c = r.at(SELF, 'warrior', 'city', 'c1', 0), g = r.at(SELF, 'warrior', 'region', 'r1', 0), k = r.at(SELF, 'warrior', 'realm', 'k1', 0), w = r.at(SELF, 'warrior', 'global', 'world', 0);
  ok(c === 10 && g === 5 && k === 2.5 && Math.abs(w - 1) < 1e-9, `seen by two, in full in the city (${c}), half in the region (${g}), a quarter in the kingdom (${k}), a tenth in the world (${w.toFixed(1)})`);
  ok(grow(90, 10) < 91.5 && grow(0, 10) === 10, 'gains shrink as a reputation grows');
  ok(Math.abs(r.at(SELF, 'warrior', 'city', 'c1', 120 * DAY) - 5) < 0.01, 'a city\'s reputation fades by half in 120 days');
  ok(Math.abs(r.at(SELF, 'warrior', 'global', 'world', 730 * DAY) - 0.5) < 0.01, 'the world\'s in two years');
  const other = { city: { id: 'c2', name: 'Vedpura' }, region: { id: 'r1', name: 'Duchy of Tirirost' }, realm: { id: 'k1', name: 'Realm of Saeril' } };
  const kn = r.known(SELF, 'warrior', other, 0);
  ok(Math.abs(kn - 4.5) < 1e-9, `in another city of the region, known by the region's (${kn})`);
  r.deed('grey-friar', 'criminal', 20, 3, where, 0);
  ok(r.at(SELF, 'criminal', 'city', 'c1', 0) === 0, 'a disguise\'s deeds are its own');
  r.merge('grey-friar', SELF, where, 0);
  ok(r.at(SELF, 'criminal', 'city', 'c1', 0) > 15, 'seen through, they join the wanderer\'s');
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
  ok(rep.store.at('self', 'villainy', 'city', 'c1', s.game.time) > 0 && rep.store.at('self', 'villainy', 'region', 'r1', s.game.time) > 0, 'an assault seen: a name as a villain in the city and its region');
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

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log('\nall passed');
