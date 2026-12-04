/**
 * Escort (docs/design/quests.md, Escort; game/quests/escort.ts), played headless in Node: one
 * template told by the asker's trade; the person following the wanderer, waiting when asked, going
 * along on the travel map, robbed with the wanderer (the pay halved), arriving (paid); lost, dead
 * (failed); sent on alone, or tired of waiting (nothing owed).
 *
 *   npx tsx scripts/escort-test.ts
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { Needs } from '../src/actors/needs';
import { Health } from '../src/actors/health';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import { Conversation } from '../src/game/conversation';
import type { Quest, RoleRef } from '../src/game/quests';
import { TEMPLATE_BY_ID } from '../src/game/quests/templates';
import type { Resident } from '../src/world/population';
import type { ChunkData, LocalSite, PlacedPerson, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];

const person = (id: string, trade: string, dx: number, dy: number): PlacedPerson => {
  const at = { x: X + dx, y: Y + dy, z: null };
  return {
    id, name: `${id} Holt`, given: id, female: false, age: 30, culture: 0, people: 'the folk', trade, role: 'head', traits: [], means: 'middling',
    household: `the household of ${id}`, homeId: `h-${id}`, ties: [], template: 'craft', day: 0,
    plan: [{ from: 0, to: 24, act: 'work', place: 'out', at }], home: at, at, facing: 's',
    look: { kind: 'human', skin: '#d8b090', hair: '#5a3a20', hairStyle: 'short', beard: 'none', cloth: ['#7a6a50', '#6a5a46', '#4e5a3e'] },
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
    game: async () => [{ id: 'red_deer', density: 2 }],
    // A town 10 km to the east.
    requestArea: async (box) => {
      const lon = (box.west + box.east) / 2, lat = (box.south + box.north) / 2;
      return { roads: [], places: [{ id: 'c2', name: 'Ashby', tier: 'town', lon: lon + 0.14, lat }] };
    },
  };
}
const host = { openCity: async () => {}, toTitle() {}, mercy() {} } satisfies SessionHost;
const site = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;
const town: LocalSite = { id: 'c1', name: 'Onson', tier: 'town', x: (X + 0.5) * TILE_M, y: -(Y + 0.5) * TILE_M, radiusM: 400 };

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
  return s;
}
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const cheb = (r: { x: number; y: number }, s: PlaySession) => Math.max(Math.abs(r.x - s.game.px), Math.abs(r.y - s.game.py));

async function main(): Promise<void> {
  const s = await play([person('Oda', 'priest', 2, 0), person('Pell', 'merchant', -2, 0), person('Ned', 'weaver', 0, 2), person('Tova', 'nun', 0, -2), person('Wyn', 'scholar', 3, 3)]);
  const Q = s.quests, inv = s.player!.get(Inventory)!;
  const [lon, lat] = s.travel.party();
  await Q.prepareHere();
  const c = Q.countryOf(Q.hereKey().key);
  let seedN = 1;
  const ref = (r: Resident): RoleRef => ({ kind: 'person', id: r.p.id, name: r.p.trade, given: r.p.given, means: 'middling', siteId: 'c1', siteName: 'Onson', lon, lat });
  const make = (r: Resident): Quest => {
    const q = Q.make(TEMPLATE_BY_ID.get('job_escort')!, ref(r), c, seedN++, { lon, lat });
    if (!q) throw new Error('no escort made');
    Q.list.push(q);
    return q;
  };
  const refresh = () => {
    Object.assign(s.player!.need(Needs).d, { hydrated: 100, hydrationL: 2, stomachL: 0.5, nourish: 100, stomachKcal: 800, reserveKcal: 2000, fatigue: 0, debt: 0, heat: 0 });
    const h = s.health();
    if (h) {
      Object.assign(h.d, { wounds: [], cond: {}, blood: Math.max(h.d.blood, Health.fresh(75).blood) });
      delete h.d.dead;
      h.setNow(s.game.time);
    }
  };
  const tick = (secs = 12) => {
    s.game.time += secs;
    refresh();
    Q.run();
  };
  /** The wanderer moved so many tiles east (in place of walking). */
  const walk = (dx: number) => {
    s.game.px += dx;
    for (let i = 0; i < 6; i++) tick(12);
  };
  const talk = (r: Resident) => {
    const t = new Conversation(s, r);
    t.begin(1);
    return t;
  };

  console.log('the template, told by the asker');
  const oda = byId(s, 'Oda'), pell = byId(s, 'Pell');
  const q1 = make(oda);
  ok(/Ashby/.test(q1.title) && /devotions at the temple/.test(q1.text), `a priest asks to be seen to the temple: "${q1.text}"`);
  const qm = make(pell);
  ok(/market/.test(qm.text), `a merchant, with goods for the market: "${qm.text}"`);
  Q.list.splice(Q.list.indexOf(qm), 1);
  ok(q1.reward.copper > 6, `paid by the distance (${q1.reward.copper} copper for ${q1.words.km} km)`);

  console.log('\nfollowing');
  Q.take(q1);
  tick();
  ok(!!q1.escort && q1.escort.mode === 'follow' && oda.kept === 'follow', 'taken up, the priest falls in beside the wanderer');
  walk(12);
  ok(cheb(oda, s) <= 2, `the wanderer goes on, and the priest keeps up (${cheb(oda, s)} tiles off)`);
  ok(s.quests.wards().some((p) => p.id === 'Oda'), 'kept in the world by the population while they follow');
  const dests = Q.destinations();
  ok(dests.some((d) => d.name === 'Ashby' && d.note === q1.title), `the town is among the places of the work in hand, for the travel map's list (${dests.map((d) => d.name).join(', ')})`);
  ok(Q.todo(q1).some((l) => /they go with you/.test(l)), `the journal: ${Q.todo(q1).join(' ')}`);

  console.log('\nwaiting, and coming again');
  let t = talk(oda);
  const waitO = t.options().find((o) => o.id.endsWith(':wait'));
  ok(!!waitO && t.options().some((o) => o.id.endsWith(':alone')), 'in a talk: wait here, or go on alone');
  t.ask(waitO!.id);
  const waitAt = { x: oda.x, y: oda.y };
  ok(q1.escort!.mode === 'wait' && oda.kept === 'wait', 'asked, the priest waits');
  walk(10);
  ok(oda.x === waitAt.x && oda.y === waitAt.y, 'and stays where they were left while the wanderer goes on');
  ok(Q.todo(q1).some((l) => /wait where you left them/.test(l)), 'the journal says they wait');
  s.game.px -= 9;
  t = talk(oda);
  t.ask(t.options().find((o) => o.id.endsWith(':come'))!.id);
  walk(8);
  ok(q1.escort!.mode === 'follow' && cheb(oda, s) <= 2, 'asked again, they come along');

  console.log('\nthe travel map, and robbers');
  s.state.mode = 'travel';
  tick();
  ok(!!q1.escort!.travelling && q1.escort!.ward.at === null, 'on the travel map, they go along with the party');
  s.state.mode = 'local';
  s.game.px += 20;
  tick();
  ok(!q1.escort!.travelling && cheb(oda, s) <= 3, `back on foot, they are beside the wanderer (${cheb(oda, s)} tiles off)`);
  Q.onRobbed();
  ok(q1.payFactor === 0.5 && q1.spoilt.includes('clean') && q1.facts.some((f) => f.act === 'ward-robbed'), 'robbed with the wanderer: the pay halved, and it is not clean');
  Q.onRobbed();
  ok(q1.payFactor === 0.5, 'robbed again on the same road, no worse');

  console.log('\narriving');
  q1.roles.dest!.lon = s.travel.party()[0];
  q1.roles.dest!.lat = s.travel.party()[1];
  const c0 = inv.d.copper;
  tick();
  const paid = inv.d.copper - c0;
  ok(q1.state === 'done' && q1.escort!.mode === 'arrived', 'come to the town together, the escort is done');
  ok(paid > 0 && paid <= Math.ceil(q1.reward.copper * 0.5 * 2), `paid half for being robbed (${paid} of ${q1.reward.copper} copper)`);
  ok(!oda.kept && !s.quests.wards().some((p) => p.id === 'Oda'), 'and they go their own way');
  ok(Q.tell(q1).some((l) => /brought Oda safely to Ashby/.test(l)), `told: ${Q.tell(q1).slice(-2).join(' ')}`);

  console.log('\nlost');
  const ned = byId(s, 'Ned');
  const q2 = make(ned);
  Q.take(q2);
  tick();
  ned.plight = 'down';
  ned.plightAt = s.game.time;
  s.game.px += 40;
  tick();
  ok(q2.escort!.apart !== undefined, 'left far behind, the weaver is apart, and the wanderer told');
  tick(1800);
  ok(q2.state === 'active', 'within the hour, not yet lost');
  tick(2000);
  ok(q2.state === 'failed' && Q.tell(q2).some((l) => /was lost on the way, and the work has failed/.test(l)), `not found again within the hour: lost, and failed (${Q.tell(q2).slice(-1)})`);
  ned.plight = undefined;
  s.game.px -= 40;

  console.log('\ndead');
  const tova = byId(s, 'Tova');
  const q3 = make(tova);
  Q.take(q3);
  tick();
  s.people.kill(tova);
  tick();
  ok(q3.state === 'failed' && Q.tell(q3).some((l) => /Tova is dead, and the work has failed/.test(l)), 'the nun killed on the way: failed');

  console.log('\nsent on alone');
  const pell2 = byId(s, 'Pell');
  const q4 = make(pell2);
  Q.take(q4);
  tick();
  t = talk(pell2);
  const c1 = inv.d.copper;
  t.ask(t.options().find((o) => o.id.endsWith(':alone'))!.id);
  ok(q4.escort!.mode === 'alone' && (q4.escort!.arrives ?? 0) > s.game.time && !pell2.kept, 'sent on alone, the merchant sets off by the road');
  ok(!s.quests.wards().some((p) => p.id === 'Pell'), 'no longer kept about the wanderer');
  tick(3 * 86400);
  ok(q4.state === 'done' && inv.d.copper === c1, `arrived alone, the work is over and nothing is owed (${Q.tell(q4).slice(-2).join(' ')})`);

  console.log('\ntired of waiting');
  const wyn = byId(s, 'Wyn');
  const q5 = make(wyn);
  Q.take(q5);
  tick();
  t = talk(wyn);
  t.ask(t.options().find((o) => o.id.endsWith(':wait'))!.id);
  tick(2 * 86400 + 3600);
  ok(q5.escort!.mode === 'alone', 'left waiting two days, the scholar goes on alone');
  const saved = JSON.stringify(Q.export());
  ok(/"escort":\{"ward":\{"id":"Wyn"/.test(saved) && /"mode":"alone"/.test(saved), 'the escort is kept in a save');

  console.log('\na captive ransomed (a war job of the deep)');
  const dc = { beasts: [], lairs: [], towns: [], deep: { ally: [], foe: [{ id: 'deeptown1', name: 'Ul-Quel', tier: 'city', lon: lon + 0.1, lat, km: 7 }], foeRealm: { id: 1, name: 'the Quel Matronage', people: 'Quel' } } };
  const qr = Q.make(TEMPLATE_BY_ID.get('war_ransom')!, { kind: 'person', id: 'Ned', name: 'weaver', given: 'Ned', means: 'middling', siteId: 'c1', siteName: 'Onson', lon, lat }, dc as never, 77, { lon, lat });
  ok(!!qr && !!qr.roles.captive?.given && qr.text.includes(qr.roles.captive.given!) && qr.roles.home?.name === 'Onson', `the ransom names the captive, to be brought home: "${qr?.text}"`);
  if (qr) {
    Q.list.push(qr);
    Q.take(qr);
    // (Home put farther off for a while, so the freed captive is seen to follow before arriving.)
    qr.roles.home!.lon = lon + 0.2;
    Q.current(qr)!.tasks[0].done = true;
    tick();
    tick();
    tick();
    const cap = byId(s, qr.roles.captive!.id);
    ok(!!qr.escort && !!cap && cap.kept === 'follow' && cheb(cap, s) <= 3 && cap.p.trade === 'freed captive', `the ransom paid, ${qr.roles.captive!.given} is let go, and follows the wanderer home (${cap ? cheb(cap, s) : '-'} tiles off)`);
    qr.roles.home!.lon = lon;
    tick();
    ok(qr.escort?.mode === 'arrived' && /Tell .* is home/.test(Q.current(qr)?.tasks[0]?.label ?? ''), `brought home: ${Q.current(qr)?.tasks[0]?.label}`);
  }

  console.log('\na wary city of the deep: a warden at the wanderer\'s heels');
  {
    const pol = s.politics as unknown as { nodeOf: () => number | null; welcomeAt: () => unknown; watch(): void; watcherId(): string | null };
    const realm = { id: 3, name: 'the Quel Matronage', template: 'shadowelf', culture: 0, people: 'Quel' };
    pol.nodeOf = ((id?: string) => (id ? 5 : null)) as never;
    pol.welcomeAt = () => ({ welcome: 'wary', why: 'they mistrust strangers', realm });
    s.game.hud.town = { id: 'deeptown5', name: 'Ul-Quel', tier: 'city' };
    s.state.mode = 'local';
    pol.watch();
    const id = pol.watcherId(), wd = id ? byId(s, id) : undefined;
    ok(!!wd && wd.p.trade === 'warden' && wd.kept === 'follow' && cheb(wd, s) <= 6, `a warden falls in behind the wanderer (${wd ? cheb(wd, s) : '-'} tiles off)`);
    s.game.px += 12;
    for (let i = 0; i < 6; i++) {
      s.game.time += 12;
      pol.watch();
    }
    ok(!!wd && cheb(wd, s) >= 3 && cheb(wd, s) <= 6, `and keeps a few steps behind as the wanderer goes (${wd ? cheb(wd, s) : '-'} tiles off)`);
    s.game.hud.town = null;
    pol.watch();
    ok(pol.watcherId() === null && !!wd?.gone, 'out of the city, the warden turns back');
  }
}

await main();
console.log(failures ? `\n${failures} failed` : '\nall escort tests passed');
process.exit(failures ? 1 : 0);
