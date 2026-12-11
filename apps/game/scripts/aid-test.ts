/**
 * Fixes from play (8 December 2026): no place's menu below the ground; children spared harm unless
 * the game's content says otherwise; the people about coming to the aid of a wanderer set on
 * unprovoked; a tavern's drink, its food and what a meal or a drink did; prices by the town's
 * market; and a blow that lands without harm told as a hit.
 * npx tsx apps/game/scripts/aid-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Needs } from '../src/actors/needs';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { Resident } from '../src/world/population';
import type { ChunkData, PlacedPerson, SitePlace, StartSite } from '../src/worker/protocol';
import { localPrice, needsChange, needWords, servesFood, tavernDrink, TANKARD_L } from '../src/game/hospitality';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];
const person = (id: string, dx: number, dy: number, o: Partial<PlacedPerson> = {}): PlacedPerson => {
  const at = { x: X + dx, y: Y + dy, z: null };
  return {
    id, name: `${id} Holt`, given: id, female: false, age: 30, culture: 0, people: 'the folk', trade: 'weaver', role: 'head', traits: [], means: 'middling',
    household: `the household of ${id}`, homeId: `h-${id}`, ties: [], template: 'craft', day: 0,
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
const startSite = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;
async function play(people: PlacedPerson[] = []): Promise<PlaySession> {
  const restore = readSave(fixture);
  const o: PlayOptions = { site: startSite, tile: [restore.player.x, restore.player.y], sites: [], gameId: restore.id, settings: restore.settings, restore, character: null };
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
  // In sight of everyone about (the tests have no light or walls to see past).
  (s.game as unknown as { isVisible: () => boolean }).isVisible = () => true;
  return s;
}
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;

console.log('below the ground');
{
  const s = await play();
  const g = s.game;
  ok(!s.belowGround(), 'on the ground, not below it');
  g.z = g.map.level(g.px, g.py) - 1;
  ok(s.belowGround(), 'a level under the land (a sewer, a cellar) is below the ground, even above the sea\'s level');
  g.z = null;
}

console.log('\nchildren spared');
{
  const s = await play([person('Kit', 1, 0, { age: 9 }), person('Bram', -1, 0, { template: 'bandit', trade: 'brigand' })]);
  const kit = byId(s, 'Kit'), bram = byId(s, 'Bram');
  ok(!s.state.content.children && s.spared(kit) && !s.spared(bram), 'by default, a child is spared harm, a grown man is not');
  ok(!s.fights.inReach().some((f) => f.kind === 'person' && f.r === kit) && !s.fights.attack({ kind: 'person', r: kit }), 'the wanderer cannot strike a child');
  ok(/will not raise a hand to a child/.test(s.hud.log.map((l) => l.text).join(' ')), 'and is told so');
  s.strife.start(bram, 'brawl', 'Kit', s.now());
  ok(bram.fight?.foe !== 'Kit', 'nor can anyone else set on a child');
  s.state.content.children = true;
  ok(!s.spared(kit) && s.fights.inReach().some((f) => f.kind === 'person' && f.r === kit), 'where the game lets harm come to children, they are like anyone else');
}

console.log('\nthe people about come to help');
{
  const s = await play([
    person('Rob', 1, 0, { template: 'bandit', trade: 'brigand' }),
    person('Smith', 3, 0, { trade: 'blacksmith', traits: ['Brave'] }),
    person('Wat', 0, 3, { trade: 'guard', template: 'guard' }),
    person('Ada', -3, 0, { female: true, traits: ['Craven'] }),
    person('Kit', 0, -3, { age: 8 }),
  ]);
  const rob = byId(s, 'Rob');
  s.strife.start(rob, 'rob', 'player', s.now());
  s.rescue.run();
  const smith = byId(s, 'Smith'), wat = byId(s, 'Wat'), ada = byId(s, 'Ada'), kit = byId(s, 'Kit');
  const log = s.hud.log.map((l) => l.text).join(' / ');
  ok(wat.fight?.foe === 'Rob', `the watch take on the robber (${log})`);
  ok(smith.fight?.foe === 'Rob', 'a bold smith comes to the wanderer\'s aid');
  ok(ada.plight === 'fleeing' && kit.plight === 'fleeing', 'the timid run, crying for the watch, and a child runs off');
  s.rescue.run();
  ok((s.hud.log.map((l) => l.text).join(' / ').match(/rushes to your aid/g) ?? []).length === 1, 'an attacker is answered once');
  // A known villain (game/reputation.ts): the bold are slower to help; the watch still keep the peace.
  const sv = await play([person('Rob', 1, 0, { template: 'bandit', trade: 'brigand' }), person('Smith', 3, 0, { trade: 'blacksmith', traits: ['Brave'] }), person('Wat', 0, 3, { trade: 'guard', template: 'guard' })]);
  for (let i = 0; i < 12; i++) sv.reputation.store.deed('self', 'villainy', 100, 4, sv.reputation.here(), sv.now());
  sv.strife.start(byId(sv, 'Rob'), 'rob', 'player', sv.now());
  sv.rescue.run();
  ok(!byId(sv, 'Smith').fight && byId(sv, 'Wat').fight?.foe === 'Rob', `a known villain (${Math.round(sv.reputation.known('villainy'))}) gets no help from the bold smith, though the watch come`);
  // One the wanderer set on first gets no help against them.
  const s2 = await play([person('Cob', 1, 0), person('Smith', 3, 0, { trade: 'blacksmith', traits: ['Brave'] })]);
  const cob = byId(s2, 'Cob');
  cob.harmedBy = 'player';
  s2.strife.start(cob, 'defend', 'player', s2.now());
  s2.rescue.run();
  ok(!byId(s2, 'Smith').fight, 'one defending themselves against the wanderer is not set on by those about');
  // A bout in the arena is watched, not broken up.
  const s4 = await play([person('Gax', 1, 0, { trade: 'gladiator (sword)' }), person('Smith', 3, 0, { trade: 'blacksmith', traits: ['Brave'] }), person('Wat', 0, 3, { trade: 'guard', template: 'guard' })]);
  s4.strife.start(byId(s4, 'Gax'), 'bout', 'player', s4.now());
  s4.rescue.run();
  ok(!byId(s4, 'Smith').fight && byId(s4, 'Wat').fight?.foe !== 'Gax', 'a gladiator\'s bout with the wanderer is watched, not broken up');
  // A beast's foe gone: the helper lets it be.
  const s3 = await play([person('Smith', 3, 0, { trade: 'blacksmith', traits: ['Brave'] })]);
  const sm = byId(s3, 'Smith');
  s3.rescue.join(sm, 'b:nothing');
  s3.advance(2);
  ok(!sm.fight, 'one gone against a beast that is no longer there goes back to their day');
}

console.log('\nthe tavern and the inn');
{
  const s = await play();
  const n = s.player!.need(Needs);
  const taverns: SitePlace[] = Array.from({ length: 10 }, (_, i) => ({ id: `c9/p${i}`, kind: 'tavern', name: `Tavern ${i}`, lon: 10, lat: 50, quarter: '', about: '' }));
  const fed = taverns.filter((p) => servesFood(p)).length;
  ok(fed > 0 && fed < 10 && !servesFood({ ...taverns[0], kind: 'inn' }), `some taverns serve food (${fed} of 10)`);
  n.d.stomachL = 0;
  n.d.hydrated = 30;
  const before = needWords(s);
  const room = n.room().litres;
  tavernDrink(s, true);
  ok(n.d.stomachL >= room * 0.95, `drinking one's fill fills the stomach (${n.d.stomachL.toFixed(2)} of ${room.toFixed(2)} litres)`);
  ok(/Thirst: /.test(needsChange(s, before)), `and says what it did:${needsChange(s, before)}`);
  n.d.stomachL = 0;
  tavernDrink(s, false);
  ok(Math.abs(n.d.stomachL - TANKARD_L) < 0.01, 'a tankard is most of a pint');
  ok(localPrice(s, 10, 'service') >= 5 && localPrice(s, 10, 'service') <= 30, `a room by the town's prices (${localPrice(s, 10, 'service')} copper for 10 at the usual)`);
}

console.log('\nfailures: ' + failures);
process.exit(failures ? 1 : 0);
