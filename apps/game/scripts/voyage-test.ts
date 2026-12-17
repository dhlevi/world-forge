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
import type { ChunkData, LocalSite, MarketNode, SiteInfo, SitePlace, StartSite, TownNode } from '../src/worker/protocol';
import { seaNews } from '../src/game/sea-news';
import { GOODS } from '../src/actors/data/goods';
import { checkTemplates, TEMPLATE_BY_ID } from '../src/game/quests/templates';
import type { RoleRef } from '../src/game/quests/model';
import { kmBetween } from '../src/util';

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
  // A port on the way along the course to Farport (stub below), not on Onson's lanes.
  node('F', 'Midway', 12.5, 51.75, []),
  // A town up Onson's river (worker/river-lanes.ts: stubbed below).
  node('G', 'Riverton', 11, 50.5, [], false),
];
const RIVER: [number, number][] = [[10, 50], [10.4, 50.1], [10.7, 50.35], [11, 50.5]];
/** The course charted from Onson to Farport: north about a headland, by Midway. */
const COURSE: [number, number][] = [[10, 50], [11.2, 51.2], [12.5, 51.7], [13.8, 51.4], [15, 51]];

async function play(hour = 9, charts = false): Promise<PlaySession> {
  const restore = readSave(fixture);
  restore.time = (Math.floor(restore.time / 86400) + 1) * 86400 + hour * 3600;
  const o: PlayOptions = { site, tile: [restore.player.x, restore.player.y], sites: [town], gameId: restore.id, settings: restore.settings, restore, character: null };
  const w = world();
  if (charts) w.seaRoute = async (from, to) => (from === 'A' && to === 'C' ? { pts: COURSE, km: kmOf(COURSE) } : null);
  if (charts) w.riverLanes = async (from) => (from === 'A' ? [{ to: 'G', toName: 'Riverton', pts: RIVER, km: Math.round(kmOf(RIVER)), downKm: 0 }] : []);
  const s = new PlaySession(w, host, o);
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
const kmOf = (pts: [number, number][]) => pts.slice(1).reduce((t, p, i) => t + kmBetween(pts[i][0], pts[i][1], p[0], p[1]), 0);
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
  const here = scene('A');
  ok(!!here && !here.disabled, `at a town's docks: "${here.label}"`);
  ok(s.voyages.allPassages('E').length === 0, 'and from an inland town with no river lanes, no passage');
}

console.log('\na charted course, and a port on the way');
{
  const s = await play(9, true);
  s.player!.need(Inventory).earn(400);
  ok(!s.voyages.charted('A'), 'the lanes not yet charted when the docks are first asked');
  await s.voyages.chart('A');
  const ps = s.voyages.passages('A'), far = ps.find((p) => p.to === 'C')!, near = ps.find((p) => p.to === 'B')!;
  ok(s.voyages.charted('A') && far.km === Math.ceil(kmOf(COURSE)), `the passage by the course's own length (${far.km} km, the lane ${419.6})`);
  ok(/no way there by sea/.test(near.why ?? ''), `a lane with no way found by sea is not sailed ("${near.why}")`);
  ok(s.voyages.book('A', far, 'cabin') === null, 'a cabin for Farport');
  const v = s.voyages.v!;
  ok(v.stops?.length === 1 && v.stops[0].id === 'F', `the ship to put in at Midway on the way (${v.stops?.map((x) => `${x.name} at ${x.at} h`).join(', ')})`);
  // On her way, she is on her course (north about the headland), not on the straight line.
  for (let h = 0; h < 30 && !v.event; h++) s.voyages.sailHour();
  const mid = s.party();
  ok(mid[1] - (50 + (mid[0] - 10) / 5) > 0.4, `on her way she follows her course, not the straight line (at ${mid[0].toFixed(2)}, ${mid[1].toFixed(2)})`);
  while (!v.event && s.voyages.hoursLeftToday() > 0) s.voyages.sailHour();
  if (!v.event) s.voyages.endDay();
  while (!v.event?.kind || v.event.kind !== 'port') {
    if (v.event) s.voyages.answer(v.event.options[0].id);
    else if (s.voyages.hoursLeftToday() > 0) s.voyages.sailHour();
    else s.voyages.endDay();
    if (v.done > v.hours) break;
  }
  ok(v.event?.kind === 'port' && kmBetween(s.party()[0], s.party()[1], 12.5, 51.75) < 30, `she puts in at Midway (${Math.round(kmBetween(s.party()[0], s.party()[1], 12.5, 51.75))} km off it)`);
  const hours = v.hours;
  s.voyages.answer('stay');
  ok(v.hours === hours + 12 && !v.event, 'staying aboard: half a day in harbour, then on');
  const r = sailThrough(s);
  ok(s.voyages.land()?.id === 'C', `and in to Farport (${r.days} more days)`);
  ok(Math.abs(s.party()[0] - 15) < 0.05 && Math.abs(s.party()[1] - 51) < 0.05, 'at the end of her course');
  // Leaving the voyage at the port on the way.
  const t = await play(9, true);
  t.player!.need(Inventory).earn(400);
  await t.voyages.chart('A');
  t.voyages.book('A', t.voyages.passages('A').find((p) => p.to === 'C')!, 'deck');
  const tv = t.voyages.v!;
  for (let i = 0; i < 400 && tv.event?.kind !== 'port'; i++) {
    if (tv.event) t.voyages.answer(tv.event.options[0].id);
    else if (t.voyages.hoursLeftToday() > 0) t.voyages.sailHour();
    else t.voyages.endDay();
  }
  t.voyages.answer('ashore');
  const at = t.voyages.land();
  ok(at?.id === 'F' && !t.voyages.active && /leave the ship at Midway/.test(log(t)), 'or going ashore there, leaving the voyage');
}

console.log('\nby river');
{
  const s = await play(9, true);
  s.player!.need(Inventory).earn(200);
  await s.voyages.chart('A');
  const p = s.voyages.allPassages('A').find((x) => x.kind === 'river');
  ok(!!p && p.to === 'G' && !p.down && p.hours === Math.ceil(kmOf(RIVER) / 3.5), `a riverboat up the river to Riverton (${p?.km} km, ${p?.hours} h against the current)`);
  ok(!s.voyages.passages('A').some((x) => x.kind === 'river'), 'kept apart from the sea lanes (the sea\'s work and news)');
  ok(s.voyages.book('A', p!, 'deck') === null && /aboard the riverboat for Riverton/.test(log(s)), 'aboard the riverboat');
  sailThrough(s);
  ok(s.voyages.land()?.id === 'G' && Math.abs(s.party()[0] - 11) < 0.02, 'and ashore at Riverton, the boat having followed the river');
}

console.log('\na cargo of one\'s own');
{
  const s = await play();
  const inv = s.player!.need(Inventory);
  inv.earn(2000);
  const offers = s.cargo.offers('A');
  ok(offers.length > 0 && offers.every((o) => o.price > 0), `goods to be had by the lot at the docks (${offers.slice(0, 3).map((o) => `${o.name} ${o.price}`).join(', ')})`);
  const k = offers[0].k, before = inv.money(), stock = s.markets.stock(s.markets.at('A')!, k);
  ok(s.cargo.buy('A', k) === null && s.cargo.buy('A', k) === null && before - inv.money() === 2 * offers[0].price, 'two lots bought, at the docks\' price');
  ok(s.markets.stock(s.markets.at('A')!, k) < stock, 'the market\'s stock the less for it');
  const p = s.voyages.passages('A').find((x) => x.to === 'C')!, freight = s.cargo.freight('A', p.km), had = inv.money();
  ok(freight > 0 && s.voyages.book('A', p, 'deck') === null && had - inv.money() === p.deck + freight, `shipped with the passage: the fare and ${freight} copper freight`);
  ok(s.cargo.at('aboard').length === 1 && /into the hold/.test(log(s)), 'in the hold');
  sailThrough(s, (o) => (o.some((x) => x.id === 'pay') ? 'pay' : o[o.length - 1].id));
  s.voyages.land();
  const landed = s.cargo.at('C');
  ok(landed.length === 1 && landed[0].n >= 1, `landed at Farport, into its warehouse (${s.cargo.words(landed)})`);
  const sold = s.cargo.sell('C', k);
  ok('got' in sold && sold.got > 0 && sold.got < s.cargo.price('C', k, true)!, `a lot sold there, a little under the market's price (${'got' in sold ? sold.got : sold.why})`);
  // Pirates who have their way take half of what is aboard.
  s.cargo.lots = [{ k, n: 4, paid: 400, at: 'aboard' }];
  const lost = s.cargo.lose(0.5, () => 0);
  ok(lost === `2 lots of ${GOODS[k].name}` && s.cargo.lots[0].n === 2 && s.cargo.lots[0].paid === 200, `plundered: ${lost}`);
  const saved = JSON.parse(JSON.stringify(s.cargo.export()));
  s.cargo.import(undefined);
  s.cargo.import(saved);
  ok(s.cargo.lots.length === 1 && s.cargo.lots[0].n === 2, 'kept in the save');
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
  // An hour at a time, the ship seen to move along the lane, the coasts about it mapped; not walked off.
  {
    const before = cabin.party()[0], seen = cabin.game.discovery.version;
    for (let h = 0; h < 6; h++) cabin.voyages.sailHour();
    ok(cabin.party()[0] > before && cabin.voyages.hoursLeftToday() === 18, `sailed an hour at a time, the party moving along the lane (${before.toFixed(3)} to ${cabin.party()[0].toFixed(3)})`);
    ok(cabin.game.discovery.version > seen, 'the sea and coasts seen from the deck mapped');
    cabin.travel.steps = [{ cx: 0, cy: 0, min: 10, way: '', ford: false, biome: 4, sight: 1000 }];
    cabin.travel.start();
    ok(!cabin.travel.running && /at sea/.test(log(cabin)), 'and the way ashore can be planned, but not walked, at sea');
    cabin.travel.steps = [];
  }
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

console.log('\nthe sea lanes\' life (W5)');
{
  // Work of the sea lanes, posted at a port's docks.
  const s = await play();
  const c = await s.quests.prepare('A', 10, 50);
  ok((c?.ports ?? []).map((p) => p.id).sort().join() === 'B,C', `a port's country holds the ports its ships sail to (${(c?.ports ?? []).map((p) => p.name).join(', ')})`);
  const dock = { id: 'A:dock', kind: 'dock', name: 'The docks', lon: 10, lat: 50, quarter: '', about: '' } as SitePlace;
  const siteA = { id: 'A', name: 'Onson', tier: 'town', population: 8000, lon: 10, lat: 50, coreM: 300, radiusM: 600, walls: false, quarters: [], places: [dock] } as unknown as SiteInfo;
  const seaWork: string[] = [];
  for (let w = 0; w < 12 && seaWork.length < 3; w++) {
    s.game.time += 7 * 86400;
    for (const q of s.quests.notices(siteA)) if (/^sea_/.test(q.template) && !seaWork.includes(q.title)) seaWork.push(q.title);
  }
  ok(seaWork.length >= 2 && seaWork.every((t) => /Nearhaven|Farport/.test(t)), `the docks post work over the sea, to the ports on its lanes (${seaWork.join('; ')})`);
  ok(checkTemplates().length === 0, `the sea's templates hold together (${checkTemplates().slice(0, 2).join('; ') || 'no faults'})`);
  const inland = await s.quests.prepare('E', 10.3, 50.2);
  ok(!inland?.ports, 'an inland town has none');
}
{
  // Sickness goes over the sea, and a quarantined port is shut to the ships.
  const s = await play(), e = s.epidemics;
  const t = (id: string, sea: [number, number][]): TownNode => ({ id, name: id, tier: 'town', pop: 6000, lon: 10, lat: 50, san: 50, nb: [], port: true, sea });
  e.setTowns([t('A', [[1, 1], [2, 3]]), t('B', [[0, 1]]), t('C', [[0, 3]]), t('D', [])]);
  e.seed(0, 'pox', 0.02);
  s.state.mode = 'travel';
  let reached = -1;
  for (let d = 1; d <= 120 && reached < 0; d++) {
    s.game.time += 86400;
    e.run();
    if (e.outbreaks.has('B|pox') || e.outbreaks.has('C|pox')) reached = d;
  }
  ok(reached > 0 && !e.outbreaks.has('D|pox'), `a sickness in a port goes over the sea to the ports on its lanes (day ${reached}), and not to one off them`);
  const news = seaNews(s, 'A');
  e.import(undefined);
  e.seed(2, 'pox', 0.05);
  const told = seaNews(s, 'A');
  ok(told.some((x) => /going about Farport/.test(x)), `the ships bring word of it (${told.find((x) => /Farport/.test(x)) ?? news[0] ?? 'none'})`);
  // The stranger wanted at Farport: talked of at Onson once a ship has had time to bring the word.
  s.law.crime({ id: 'C', name: 'Farport' }, 'theft', 'a merchant', 3, s.game.time);
  const soon = seaNews(s, 'A').some((x) => /wanted there/.test(x));
  s.game.time += 5 * 86400;
  const later = seaNews(s, 'A').some((x) => /wanted there for theft/.test(x));
  ok(!soon && later, 'the stranger wanted at Farport is talked of at Onson, the voyage\'s days after');
  // Shut by a quarantine: no ship sails.
  (e as unknown as { shut: Map<string, number> }).shut.set('A', s.game.time);
  ok(s.voyages.passages('A').every((p) => /shut/.test(p.why ?? '')), 'a port shut by a quarantine sends no ship out');
  // A ship out of a port with a sickness: likelier to carry it, and it is that sickness aboard.
  (e as unknown as { shut: Map<string, number> }).shut.clear();
  e.import(undefined);
  e.seed(0, 'pox', 0.05);
  s.player!.need(Inventory).earn(300);
  s.voyages.book('A', s.voyages.passages('A').find((p) => p.to === 'C')!, 'cabin');
  s.voyages.v!.event = null;
  const ev = (s.voyages as unknown as { happen(k: string, r: () => number): { text: string } }).happen('sickness', () => 0.5);
  ok(/the pox/.test(ev.text), `the sickness aboard is the one about the port she sailed from ("${ev.text.slice(0, 50)}...")`);
}

console.log('\na passenger escorted over the sea');
{
  const s = await play();
  const c = await s.quests.prepare('A', 10, 50);
  const t = TEMPLATE_BY_ID.get('sea_escort')!;
  const giver = { kind: 'person', id: 'p1', name: 'Ada Fenn', given: 'Ada', siteId: 'A', siteName: 'Onson', lon: 10, lat: 50, trade: 'pilgrim' } as unknown as RoleRef;
  const q = s.quests.make(t, giver, c, 7, { lon: 10, lat: 50 });
  ok(!!q && q.template === 'sea_escort' && /Nearhaven|Farport/.test(q.title) && /over the sea/.test(q.text), `a passenger asks to be seen over the sea (${q?.title}: "${q?.text.slice(0, 70)}...")`);
  // Going with the wanderer, their fare paid with the wanderer's: the fare times the party.
  (s.quests as unknown as { companions: () => { given: string; name: string }[] }).companions = () => [{ given: 'Ada', name: 'Ada Fenn' }];
  const inv = s.player!.need(Inventory);
  inv.earn(400);
  const p = s.voyages.passages('A').find((x) => x.to === 'C')!;
  ok(s.voyages.fareFor(p, 'deck') === 2 * p.deck && s.voyages.fareFor(p, 'cabin') === 2 * p.cabin && s.voyages.fareFor(p, 'crew') === p.deck, `the fares of the party: two on deck ${s.voyages.fareFor(p, 'deck')}, two cabins ${s.voyages.fareFor(p, 'cabin')}, a hand and one on deck ${s.voyages.fareFor(p, 'crew')}`);
  const before = inv.money();
  ok(s.voyages.book('A', p, 'cabin') === null && before - inv.money() === 2 * p.cabin, `booked for both: ${before - inv.money()} paid`);
  ok(s.voyages.v!.party?.join() === 'Ada' && /for Farport with Ada/.test(log(s)), 'and they go aboard together');
  const poor = await play();
  (poor.quests as unknown as { companions: () => { given: string; name: string }[] }).companions = () => [{ given: 'Ada', name: 'Ada Fenn' }, { given: 'Tam', name: 'Tam Fenn' }];
  const pinv = poor.player!.need(Inventory);
  pinv.pay(pinv.money());
  pinv.earn(p.deck * 2);
  ok(/fares of your party/.test(poor.voyages.book('A', poor.voyages.passages('A').find((x) => x.to === 'C')!, 'deck') ?? ''), 'not enough for the fares of all three: refused');
}

console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
