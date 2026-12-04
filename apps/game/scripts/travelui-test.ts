/**
 * The travel map from the keyboard (game/travel-ui.ts; Travel.outlook; Quests.destinations): the
 * list of places to go to, what lies under the cursor in words, and the journey ahead in words.
 *
 *   npx tsx scripts/travelui-test.ts
 */
import { carriesWater, clockWords, cursorWords, distWords, goList, journeyWords, moveIn, type GoMark } from '../src/game/travel-ui';
import { DUSK_HOUR, Travel, type Outlook } from '../src/game/travel';
import type { Game } from '../src/game/game';
import type { RouteStep } from '../src/worker/protocol';
import { along, lengthOf, WalkGrid } from '../src/game/streets';
import { LocalFrame } from '@worldforge/core/towns/plan';
import { Stroll } from '../src/screens/stroll';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

console.log('the list of places');
{
  const party: [number, number] = [10, 50];
  const marks: GoMark[] = [
    { id: 'c2', kind: 'settlement', name: 'Ashby', note: 'town', lon: 10.14, lat: 50 },
    { id: 'c3', kind: 'settlement', name: 'Brindle', note: 'village', lon: 10.02, lat: 50.01 },
    { id: 'c9', kind: 'settlement', name: 'Farhold', note: 'city', lon: 11, lat: 50 },
    { id: 'c1', kind: 'settlement', name: 'Onson', note: 'city', lon: 10.0005, lat: 50 },
    { id: 'l1', kind: 'lair', name: 'the Old Barrow', note: 'barrow', lon: 10, lat: 50.03 },
    { id: 'q1:dest', kind: 'quest', name: 'Ashby', note: 'The road to Ashby', lon: 10.14, lat: 50 },
    { id: 'camp1', kind: 'camp', name: 'Your camp by the stream', lon: 10.01, lat: 49.99, sign: 'camp1' },
    { id: 'c2', kind: 'settlement', name: 'Ashby', note: 'town', lon: 10.14, lat: 50 },
  ];
  const known = (lon: number) => lon < 10.5;
  const all = goList(party, marks, known);
  ok(all[0].kind === 'quest' && all[1].kind === 'camp', `the work in hand first, then the camps (${all.map((x) => x.name).join(', ')})`);
  ok(!all.some((x) => x.name === 'Farhold'), 'what has not been discovered is not listed');
  ok(!all.some((x) => x.name === 'Onson'), 'nor the place the party stands in');
  ok(all.filter((x) => x.id === 'c2').length === 1, 'each place once');
  const sett = all.filter((x) => x.kind === 'settlement');
  ok(sett[0].name === 'Brindle' && sett[1].name === 'Ashby', 'settlements nearest first');
  ok(all.find((x) => x.name === 'Ashby' && x.kind === 'settlement')?.dir === 'east' && Math.abs(all.find((x) => x.id === 'c2')!.km - 10) < 0.5, 'with how far and which way (Ashby, 10 km east)');
  const f = goList(party, marks, known, 'BARR');
  ok(f.length === 1 && f[0].name === 'the Old Barrow', 'typed letters filter, in any case');
  ok(goList(party, marks, known, 'village').some((x) => x.name === 'Brindle'), 'and the note is filtered too');
  // The ways down into the deep (from 4 December 2026): listed last, when seen or known without being seen.
  const ways: GoMark[] = [
    ...marks,
    { id: 'deepe0', kind: 'way', name: 'The Black Sink', note: 'sinkhole, down toward the Glimmering Deep', lon: 11.2, lat: 50, known: true },
    { id: 'deepe1', kind: 'way', name: 'The Red Throat', note: 'lava tube, down toward the Ember Halls', lon: 11.3, lat: 50 },
    { id: 'deepe2', kind: 'way', name: 'The Pale Pit', note: 'sinkhole, down toward the Glimmering Deep', lon: 10.05, lat: 50 },
  ];
  const w = goList(party, ways, known).filter((x) => x.kind === 'way');
  ok(w.map((x) => x.id).join() === 'deepe2,deepe0' && goList(party, ways, known).at(-1)?.kind === 'way', `ways down: the seen, and the heard of though unseen; not the unknown (${w.map((x) => x.name).join(', ')})`);
  ok(goList(party, ways, known, 'glimmering').length === 2, 'and found by where they lead');
  ok(moveIn(5, 4, 1) === 4 && moveIn(5, 0, -10) === 0 && moveIn(0, 3, 1) === 0, 'the choice stays within the list');
}

console.log('\nwords');
{
  ok(distWords(0.34) === '340 m' && distWords(4.23) === '4.2 km' && distWords(123.4) === '123 km', 'distances in words');
  ok(clockWords(86400 + 15 * 3600 + 50 * 60) === '15:50', 'a time as the clock shows it');
  const p: [number, number] = [10, 50];
  ok(cursorWords(p, [10.14, 50], { name: 'Ashby', tier: 'town' }, null, 2) === 'Ashby, a town, 10.0 km to the east.', `a place under the cursor: ${cursorWords(p, [10.14, 50], { name: 'Ashby', tier: 'town' }, null, 2)}`);
  ok(/^Unknown country, .* to the north\.$/.test(cursorWords(p, [10, 50.2], null, null, 0)), 'undiscovered land');
  ok(cursorWords(p, p, null, 'your camp by the stream', 2) === 'Your camp by the stream, where the party stands.', 'a sign where the party stands');
  ok(carriesWater([{ def: 'waterskin', uses: 3 }]) && !carriesWater([{ def: 'waterskin', uses: 0 }]) && !carriesWater([]), 'water carried: a waterskin not empty');
}

console.log('\nthe journey ahead');
{
  // A stand-in game: the party at the origin, the clock at 14:00 on day 1, no load to slow it.
  const g = { px: 0, py: 0, time: 14 * 3600, loadSlow: () => 1, discovery: { reveal() {} } } as unknown as Game;
  const t = new Travel(g, [10, 50], async () => ({ steps: null, partial: false }));
  ok(t.outlook() === null, 'no route, nothing to tell');
  const step = (o: Partial<RouteStep> = {}): RouteStep => ({ cx: 0, cy: 0, min: 30, way: 'road', ford: false, biome: 4, sight: 4000, ...o });
  t.steps = [step(), step({ ford: true }), step({ way: 'none' }), step()];
  t.dest = [10.01, 50];
  let o = t.outlook() as Outlook;
  ok(Math.round(o.seconds / 60) === 120 && o.arrives === g.time + 7200, `four steps of half an hour: two hours, arriving at 16:00 (${clockWords(o.arrives)})`);
  ok(o.fords === 1 && o.swims === 0 && o.roadShare === 0.75 && o.duskShortKm === null && !o.dark, 'a ford, mostly by road, no dusk on the way');
  let w = journeyWords(o, g.time, true);
  ok(w.when === 'arriving about 16:00' && /2\.0 h by road/.test(w.far) && w.notes.join() === 'a ford', `in words: ${w.far}; ${w.when}; ${w.notes.join('; ')}`);
  // Setting out late: dusk falls on the way.
  g.time = (DUSK_HOUR - 1) * 3600;
  t.steps = Array.from({ length: 8 }, () => step({ swim: false }));
  t.steps[5].swim = true;
  o = t.outlook() as Outlook;
  ok(o.duskShortKm !== null && o.duskShortKm > 0 && o.swims === 1, `setting out an hour before dusk: the stop at dusk, ${distWords(o.duskShortKm ?? 0)} short`);
  w = journeyWords(o, g.time, false);
  ok(w.when.startsWith('arriving tomorrow') || w.when.startsWith('arriving about'), `when: ${w.when}`);
  ok(w.notes.some((n) => /stop at dusk/.test(n)) && w.notes.some((n) => /deep river/.test(n)), `what to know: ${w.notes.join('; ')}`);
  t.stopAtDusk = false;
  o = t.outlook() as Outlook;
  ok(o.duskShortKm === null && o.dark, 'not stopping at dusk: arriving after dark');
  ok(journeyWords({ ...o, seconds: 5 * 3600 }, g.time, false).notes.includes('you carry no water'), 'a long way with no water: said');
  t.steps = [step(), step({ way: '', wild: 1 }), step({ way: '', wild: 2 }), step()];
  t.i = 0;
  o = t.outlook() as Outlook;
  ok(o.wild === 2 && o.high === 1 && journeyWords(o, g.time, true).notes.some((n) => /over high, snowbound mountain with no path/.test(n)), `wild mountain on the way: ${journeyWords(o, g.time, true).notes.join('; ')}`);
  g.time = 14 * 3600;
  t.i = t.steps.length;
  ok(t.outlook() === null, 'at the end of the way, nothing more to tell');
}

console.log('\nwalks by the streets of a town');
{
  // A town 120 m across in 4 m cells, with a great hall in the middle (36 m square) and a street
  // along its north side; the party walks from its west side to its east side.
  const cell = 4, w = 30, h = 30, data = new Uint8Array(w * h);
  for (let r = 10; r < 19; r++) for (let c = 10; c < 19; c++) data[r * w + c] = 1;
  for (let c = 0; c < w; c++) data[21 * w + c] = 2;
  const o = { lon: 10, lat: 50 }, fr = new LocalFrame(o.lon, o.lat);
  const grid = new WalkGrid({ cell, w, h, x0: -60, y0: -60, data }, o);
  const ll = (x: number, y: number): [number, number] => fr.toLL([x, y]) as [number, number];
  const from = ll(-30, -2), to = ll(30, -2);
  const f = grid.from(from)!;
  const m = f.metresTo(to)!, path = f.pathTo(to)!;
  ok(!!f && m > 64 && m < 140, `the hall in the way, the walk goes round it (${Math.round(m)} m, against 60 m straight)`);
  const inHall = (p: [number, number]) => {
    const [x, y] = fr.fromLL(p[0], p[1]);
    return x > -20 && x < 16 && y > -20 && y < 16;
  };
  let crosses = false;
  for (let k = 1; k < path.length; k++) for (let t = 0; t <= 20; t++) {
    const p: [number, number] = [path[k - 1][0] + (path[k][0] - path[k - 1][0]) * (t / 20), path[k - 1][1] + (path[k][1] - path[k - 1][1]) * (t / 20)];
    if (inHall(p) && t > 0 && t < 20) crosses = true;
  }
  ok(path.length >= 3 && !crosses, `the way, straightened, does not cross the hall (${path.length} points)`);
  ok(f.metresTo(ll(-2, -2)) !== null, 'a place inside the hall is reached at its edge (its door)');
  ok(Math.abs((f.metresTo(ll(-26, -2)) ?? 0) - 4) < 5, 'close by, about as far as it is');
  const mid = along([[10, 50], [10.002, 50]], 0.5);
  ok(Math.abs(mid[0] - 10.001) < 1e-9, 'half way along a way is at its middle');
  // A walk that follows the way.
  const st = new Stroll({ lon: from[0], lat: from[1] }, { lon: to[0], lat: to[1] }, 10, path.map(([lon, lat]) => ({ lon, lat })));
  st.step(5);
  ok(!inHall([st.at.lon, st.at.lat]), `half way through the walk the marker is round the hall, not across its roof (${fr.fromLL(st.at.lon, st.at.lat).map((v) => Math.round(v)).join(', ')} m)`);
  ok(st.ahead().length >= 2 && st.ahead()[st.ahead().length - 1].lat === to[1], 'the way ahead runs from the marker to the place');
  ok(lengthOf(path) > 60, 'and is longer than the straight line');
}

console.log(failures ? `\n${failures} failed` : '\nall travel-map tests passed');
process.exit(failures ? 1 : 0);
