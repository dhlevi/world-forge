/**
 * Voyages by sea (docs/design/water.md, W4; game/voyages.ts): the passages from a port's docks (a
 * ferry to the near ports, a ship to the far ones, none to a realm at war, nor along a road), their
 * fares and sailings; booking on deck, in a cabin or as crew; the wait, the days at sea with the
 * party moving along the lane, the ship's meals and the deck passenger's own; each happening at
 * sea answered; landing (crew paid off); a voyage kept in a save; and the same voyage the same.
 * npx tsx apps/game/scripts/voyage-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Skills } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { Needs } from '../src/actors/needs';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import { CREW_PAY, fares, FERRY_HOURS, FERRY_KM, SHIP_HOUR, type Passage, type SeaEventKind } from '../src/game/voyages';
import type { ChunkData, LocalSite, MarketNode, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];

function world(): SessionWorld {
  return {
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people: [], radius: 96 }),
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
  };
}
const host = { openCity: async () => {}, toTitle() {}, mercy() {} } satisfies SessionHost;
const site = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;
const town: LocalSite = { id: 'c1', name: 'Onson', tier: 'town', x: (X + 0.5) * TILE_M, y: -(Y + 0.5) * TILE_M, radiusM: 400 };

/** Four ports and an inland town: Onson's lanes to a near port, a far one, one at war; a road to the town. */
const node = (id: string, name: string, lon: number, lat: number, nb: MarketNode['nb'], port = true): MarketNode => ({ id, name, tier: 'town', pop: 8000, lon, lat, realm: 1, cond: 60, f: [1, 1, 1, 1, 1], food: 1, nb, ...(port ? { port: true } : {}) });
const NODES: MarketNode[] = [
  node('A', 'Onson', 10, 50, [[1, 60, 1, 5], [2, 419.6, 1, 5], [3, 300, 1, -1], [4, 40, 0, 5]]),
  node('B', 'Nearhaven', 10.8, 50, [[0, 60, 1, 5]]),
  node('C', 'Farport', 15, 51, [[0, 420, 1, 5]]),
  node('D', 'Foeholm', 13, 48, [[0, 300, 1, -1]]),
  node('E', 'Inland', 10.3, 50.2, [[0, 40, 0, 5]], false),
];

async function play(hour = 9): Promise<PlaySession> {
  const restore = readSave(fixture);
  restore.time = (Math.floor(restore.time / 86400) + 1) * 86400 + hour * 3600;
  const o: PlayOptions = { site, tile: [restore.player.x, restore.player.y], sites: [town], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world(), host, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let cy = cy0 - 1; cy <= cy0 + 1; cy++) for (let cx = cx0 - 1; cx <= cx0 + 1; cx++) {
    s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [], ms: 0 } as unknown as ChunkData);
  }
  s.game.z = null;
  s.markets.setMarkets(NODES.map((n) => ({ ...n, nb: n.nb.map((x) => [...x] as [number, number, number, number]) })));
  s.advance(1);
  return s;
}
const log = (s: PlaySession) => s.hud.log.map((l) => l.text).join(' / ');
/** Sails a voyage through, answering each happening with its first choice: the days sailed. */
function sailThrough(s: PlaySession, answer = (o: { id: string }[]) => o[0].id): { days: number; texts: string[] } {
  const texts: string[] = [];
  let days = 0;
  for (let i = 0; i < 40; i++) {
    const r = s.voyages.nextDay();
    if (r.landed) break;
    days++;
    if (r.text) texts.push(r.text);
    if (r.event) {
      texts.push(r.event.text);
      texts.push(s.voyages.answer(answer(r.event.options)));
    }
    if (s.state.dead) break;
  }
  return { days, texts };
}

console.log('the passages from the docks');
{
  const s = await play();
  ok(s.voyages.isPort('A') && !s.voyages.isPort('E'), 'a port has its sea lanes; an inland town none');
  const ps = s.voyages.passages('A');
  const by = (id: string) => ps.find((p) => p.to === id);
  ok(ps.length === 3 && !by('E'), `a passage to each port on its lanes, none along a road (${ps.map((p) => p.toName).join(', ')})`);
  ok(by('B')!.kind === 'ferry' && by('C')!.kind === 'ship' && by('B')!.km <= FERRY_KM, 'a ferry to the near port, a merchant ship to the far one');
  ok(!!by('D')!.why && /war/.test(by('D')!.why!), `none to a port of a realm at war ("${by('D')!.why}")`);
  ok(ps.every((p) => Number.isInteger(p.km)), 'distances in whole kilometres');
  ok(by('C')!.hours === 72 && by('B')!.hours < 24, `a ship's voyage in whole days, a ferry's crossing in hours (${by('C')!.hours} h, ${by('B')!.hours} h)`);
  const near = fares(60, 'ferry', 5), far = fares(420, 'ship', 72);
  ok(far.deck > near.deck && far.cabin > far.deck * 2 && by('C')!.deck === far.deck, `fares by the distance and the class (ferry ${near.deck}; ship deck ${far.deck}, cabin ${far.cabin})`);
  const now = s.game.time, ferry = by('B')!.sails, ship = by('C')!.sails;
  ok(ferry >= now && ferry - now < 6 * 3600 && FERRY_HOURS.includes(Math.floor((ferry % 86400) / 3600)), 'the ferry sails within hours, at one of its hours');
  ok(ship >= now && ship - now < 30 * 86400 && Math.floor((ship % 86400) / 3600) === SHIP_HOUR, 'a ship sails at dawn, within the month');
  ok(s.voyages.nextSailing('A', 'C', 'ship', now) === ship, 'the same lane and day, the same sailing');
  // Shut by a sickness.
  (s.epidemics as unknown as { isShut: (id: string) => boolean }).isShut = (id) => id === 'C';
  ok(/sickness/.test(s.voyages.passages('A').find((p) => p.to === 'C')!.why ?? ''), 'none to a port shut by a sickness');
}

console.log('\nthe docks');
{
  // The docks' menu (screens/place-scene.ts) offers the passage in a port, and not in an inland town (from play, 16 December 2026).
  const s = await play();
  const scene = (siteId: string) => s.voyages.dockOffer(siteId);
  const here = scene('A'), inland = scene('E');
  ok(!!here && !here.disabled, 'at a port\'s docks: "Ask at the docks for a passage by sea"');
  ok(!!inland?.disabled, `at a river town's: none ("${inland?.disabled}")`);
}

console.log('\non deck, by the ferry');
{
  const s = await play();
  const inv = s.player!.need(Inventory);
  inv.earn(200);
  const p = s.voyages.passages('A').find((x) => x.to === 'B')!, before = inv.money(), t0 = s.game.time;
  ok(s.voyages.book('A', p, 'deck') === null && inv.money() === before - p.deck, `booked on deck: the fare paid (${p.deck})`);
  ok(s.voyages.active && s.state.mode === 'travel' && s.game.time >= p.sails && s.game.time - t0 < 7 * 3600, 'the wait till it sails gone by, and out on the travel map');
  ok(s.voyages.book('A', p, 'deck') !== null, 'one voyage at a time');
  const r = sailThrough(s);
  ok(r.days === 1, `a ferry's crossing in one go (${r.days})`);
  const port = s.voyages.land();
  ok(port?.id === 'B' && !s.voyages.active && /comes in to Nearhaven/.test(log(s)), 'landed at the other port\'s docks');
  ok(Math.abs(s.party()[0] - 10.8) < 0.01, `the party's marker carried along the lane to it (${s.party()[0].toFixed(2)})`);
}

console.log('\na cabin and the deck, on a ship');
{
  const cabin = await play(), deck = await play();
  for (const s of [cabin, deck]) {
    s.player!.need(Inventory).earn(400);
    // Nothing to eat carried.
    const inv = s.player!.need(Inventory);
    inv.d.items = inv.d.items.filter((i) => i.loc?.at === 'worn');
    inv.earn(400);
  }
  const pc = cabin.voyages.passages('A').find((x) => x.to === 'C')!;
  ok(cabin.voyages.book('A', pc, 'cabin') === null, 'a cabin taken on the ship for Farport');
  ok(deck.voyages.book('A', pc, 'deck') === null, 'and a place on deck');
  const t0 = cabin.game.time;
  const rc = sailThrough(cabin);
  sailThrough(deck, (o) => o[o.length - 1].id);
  ok(rc.days >= 3 && cabin.game.time - t0 >= 72 * 3600, `days at sea, the clock running (${rc.days} days, ${Math.round((cabin.game.time - t0) / 3600)} h)`);
  const hc = cabin.player!.need(Needs).bars().hunger, hd = deck.player!.need(Needs).bars().hunger;
  ok(hc > hd + 0.1, `the cabin is fed by the ship; on deck with no food of one's own, hungry (${hc.toFixed(2)} against ${hd.toFixed(2)})`);
  ok(rc.texts.length > 0 && rc.texts.every((t) => typeof t === 'string'), `each day told (${rc.texts.length} lines)`);
  ok(cabin.voyages.land()?.id === 'C', 'landed at Farport');
}

console.log('\nworking a passage');
{
  const s = await play();
  const a = s.player!, inv = a.need(Inventory);
  a.need(Skills).d.levels.sailing = 60;
  const p = s.voyages.passages('A').find((x) => x.to === 'C')!, before = inv.money();
  ok(s.voyages.book('A', p, 'crew') === null && inv.money() === before, 'signed on as a hand: no fare');
  sailThrough(s);
  const th = a.need(Needs).bars();
  ok(!s.state.dead && th.thirst > 0.5 && th.hunger > 0.5, `a hand at the ropes kept in water and food, waiting at the docks and at sea (thirst ${th.thirst.toFixed(2)}, hunger ${th.hunger.toFixed(2)})`);
  const pay = s.voyages.v!.pay, had = inv.money();
  s.voyages.land();
  ok(pay > 0 && inv.money() === had + pay * CREW_PAY && /pays you off/.test(log(s)), `paid off on landing for the days' work (${pay} days' pay)`);
  const hurt = await play();
  const h = hurt.player!.need(Health);
  for (let k = 0; k < 6; k++) h.hurt({ kind: 'cut', sev: 8, cause: 'test', region: 'legs' });
  ok(!!hurt.voyages.crewWhy(), `the badly hurt are not taken on ("${hurt.voyages.crewWhy()}")`);
}

console.log('\nwhat happens at sea');
{
  const ev = async (kind: SeaEventKind, id: string, setup: (s: PlaySession) => void = () => {}) => {
    const s = await play();
    s.player!.need(Inventory).earn(100);
    setup(s);
    const p = s.voyages.passages('A').find((x) => x.to === 'C') as Passage;
    s.voyages.book('A', p, 'cabin');
    s.voyages.v!.event = { kind, text: '', options: [{ id, label: id }] };
    const before = { money: s.player!.need(Inventory).money(), hours: s.voyages.v!.hours, kcal: s.player!.need(Needs).d.stomachKcal };
    const out = s.voyages.answer(id);
    return { s, out, before };
  };
  {
    const { s, out } = await ev('storm', 'below', (x) => x.player!.need(Needs).eat(500));
    ok(/sick/.test(out) && s.player!.need(Needs).d.stomachKcal === 0, 'a storm ridden out below: seasick, the stomach emptied');
  }
  {
    const { s, out, before } = await ev('pirates', 'pay');
    const paid = before.money - s.player!.need(Inventory).money();
    ok(paid >= 5 && /pirates take/.test(out), `pirates bought off: a share of the purse (${paid})`);
  }
  {
    const { s, out, before } = await ev('pirates', 'fight', (x) => void (x.player!.need(Skills).d.levels.longblades = 100));
    ok(/thrown back/.test(out) ? s.player!.need(Inventory).money() > before.money : /cut/.test(out), `pirates fought: beaten off and rewarded, or a cut and the purse taken ("${out.slice(0, 60)}...")`);
  }
  {
    const { out } = await ev('overboard', 'line', (x) => void (x.player!.need(Skills).d.levels.athletics = 100));
    ok(/haul him in/.test(out), 'a man overboard: a line thrown, and he is hauled in');
  }
  {
    const { out } = await ev('sickness', 'away');
    ok(/keep to the deck/.test(out), 'a sickness aboard: kept away from');
  }
  {
    const { s } = await ev('fair', 'x');
    ok(s.voyages.v!.event === null, 'an answer clears the happening');
  }
}

console.log('\nkept in a save, and the same voyage the same');
{
  const runOf = async () => {
    const s = await play();
    s.player!.need(Inventory).earn(300);
    s.voyages.book('A', s.voyages.passages('A').find((x) => x.to === 'C')!, 'cabin');
    return s;
  };
  const a = await runOf(), b = await runOf();
  a.voyages.nextDay();
  const saved = JSON.parse(JSON.stringify(a.voyages.export()));
  ok(!!saved && saved.to === 'C' && saved.done === 24, 'a voyage under way in the save, with the days sailed');
  const c = await play();
  c.voyages.import(saved);
  ok(c.voyages.active && c.voyages.v!.done === 24, 'and taken up again on loading');
  b.voyages.nextDay();
  const ka = a.voyages.v!.event?.kind ?? 'none', kb = b.voyages.v!.event?.kind ?? 'none';
  ok(ka === kb, `the same voyage, the same day's happening (${ka})`);
}

console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
