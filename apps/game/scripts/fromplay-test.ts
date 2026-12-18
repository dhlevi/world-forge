/**
 * Fixes from play, 18 December 2026: walking into flames is warned of, and they burn at once and
 * by the second; tracks are spotted in passing only with skill, or looked for (slowly) on purpose;
 * a dirty wanderer is smelt close by even sneaking and unseen; a beast killed is no sin to a faith
 * of nature; and a game begins in the season chosen (and keeps it in its saves).
 * npx tsx apps/game/scripts/fromplay-test.ts (exits non-zero on a failure).
 */
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import '../src/actors/cast';
import { Health } from '../src/actors/health';
import { Needs } from '../src/actors/needs';
import { Skills } from '../src/actors/components';
import { readSave } from '../src/game/save';
import { PlaySession } from '../src/game/session';
import { dayOfYear, seasonOf, seasonStartDoy, setStartDay, startDay } from '../src/game/weather/calendar';
import { PASSIVE_TRACKING, trackingSlow } from '../src/game/field/hunt';
import { deedPiety } from '../src/rules/devotion';
import type { Presence } from '../src/world/fauna';
import type { RouteStep } from '../src/worker/protocol';
import { CAMPS, campsSave, failures, flatSession, ok } from './harness';


const fixture = CAMPS;
const start = readSave(fixture);
const [X, Y] = [start.player.x + 30, start.player.y];

/** A session on open grass, east of the fixture's camp (begun on the day of the year given, if any). */
async function play(startDoy?: number): Promise<PlaySession> {
  const save = campsSave();
  if (startDoy !== undefined) save.startDoy = startDoy;
  return flatSession({ save, at: [X, Y] });
}
const log = (s: PlaySession) => s.hud.log.map((l) => l.text).join(' ');
const burns = (s: PlaySession) => s.player!.need(Health).d.wounds.filter((w) => w.cause === 'the flames').length;

console.log('walking into the flames');
{
  const s = await play();
  const f = s.fires, g = s.game;
  f.dryOverride = 1;
  f.ignite(X + 1, Y);
  ok(!g.move(1, 0) && g.px === X && /step again/.test(log(s)), 'a step into the flames is warned of, and not taken');
  ok(g.move(1, 0) && g.px === X + 1, 'a second step walks in');
  s.advance(0.1);
  ok(burns(s) >= 1 && /burn you/.test(log(s)), `burnt at once (${burns(s)})`);
  const b0 = burns(s);
  for (let i = 0; i < 6; i++) s.advance(5);
  ok(burns(s) - b0 >= 5, `and again every few seconds standing there (${burns(s) - b0} more in 30 s)`);
  s.dispose();
}

console.log('tracks in passing, and looked for');
{
  const s = await play();
  const st = { min: 2 } as RouteStep;
  s.player!.need(Skills).d.levels.tracking = 5;
  let looked = 0;
  const hunt = s.hunt as unknown as { lookForSigns: (...a: unknown[]) => Promise<number> };
  hunt.lookForSigns = async () => (looked++, 0);
  for (let i = 0; i < 200; i++) s.hunt.onTravelStep(st);
  ok(looked === 0, `unskilled (5), no tracks are looked at in passing (${looked})`);
  s.player!.need(Skills).d.levels.tracking = PASSIVE_TRACKING + 10;
  for (let i = 0; i < 200; i++) s.hunt.onTravelStep(st);
  ok(looked > 0, `with skill (${PASSIVE_TRACKING + 10}), now and then (${looked} in 200 steps)`);
  s.player!.need(Skills).d.levels.tracking = 5;
  s.travel.tracking = true;
  looked = 0;
  let extra = 0;
  for (let i = 0; i < 100; i++) extra += s.hunt.onTravelStep(st);
  ok(looked >= 20 && Math.abs(extra / 100 - st.min * 60 * (trackingSlow(5) - 1)) < 1, `looking for tracks, unskilled: often (${looked} in 100), and much slower (${(extra / 100).toFixed(0)} s more a ${st.min}-minute step)`);
  ok(trackingSlow(5) > trackingSlow(40) && trackingSlow(40) > trackingSlow(80) && trackingSlow(80) === 1.5, 'the slowing eases with skill (to half again at 60 and over)');
  s.dispose();
}

console.log('smelt, sneaking and unseen');
{
  const s = await play();
  const deer = SPECIES_BY_ID.get('red_deer')!;
  const senses = (s.fauna as unknown as { senses: (a: unknown, g: unknown, who: Presence) => boolean }).senses.bind(s.fauna);
  const who = (scent: number): Presence => ({ sneaking: true, sneak: 80, veil: 0, light: 1, wind: { x: 1, y: 0, strength: 0 }, winter: false, scent } as Presence);
  const at = { x: X, y: Y + 4, s: deer };
  ok(!senses(at, s.game, who(0.05)), 'clean, sneaking and unseen, a deer 4 tiles off in still air does not notice');
  ok(senses(at, s.game, who(1)), 'filthy, it smells the wanderer all the same');
  s.player!.need(Needs).d.grime = 100;
  ok((s.senses.presence().scent ?? 0) >= 0.99, 'the presence carries how dirty the wanderer is');
  s.dispose();
}

console.log('a beast killed, as the faiths judge it');
{
  ok(deedPiety(['nature'], 'killBeast').value === 0 && deedPiety(['pacifism'], 'killBeast').value === 0, 'hunting is no sin to a faith of nature, nor to pacifists');
  ok(deedPiety(['nature'], 'fellTree').value < 0 && deedPiety([], 'murder').value < 0, 'felling a tree still is to nature, and murder to every faith');
}

console.log('beasts startled at rest');
{
  // Two hares at rest beside the wanderer, their next moves two minutes off: struck at, both bolt at once.
  const s = await play();
  s.game.ambient = { light: 1, range: 30 };
  s.game.sneaking = true;
  s.fauna.pin({ id: 'h1', species: 'hare', members: [{ x: X + 1, y: Y, z: null }], home: { x: X + 1, y: Y, r: 6 }, water: null }, s.game);
  s.fauna.pin({ id: 'h2', species: 'hare', members: [{ x: X + 3, y: Y + 1, z: null }], home: { x: X + 3, y: Y, r: 6 }, water: null }, s.game);
  s.game.refresh();
  const key = (x: number, y: number) => (x + 1048576) * 2097152 + (y + 1048576);
  const byTile = (s.fauna as unknown as { byTile: Map<number, unknown> }).byTile;
  const spots: Record<string, [number, number]> = { h1: [1, 0], h2: [2, 1] };
  for (const a of [...s.fauna.all()]) {
    byTile.delete(key(a.x, a.y));
    [a.x, a.y] = [X + spots[a.g.id][0], Y + spots[a.g.id][1]];
    byTile.set(key(a.x, a.y), a);
    Object.assign(a, { state: 'idle', to: null, nextAt: s.game.time + 120 });
    a.g.fearUntil = 0;
  }
  const near = s.fights.inReach().filter((f) => f.kind === 'beast');
  ok(near.length >= 1, 'a hare at rest is in reach');
  s.fights.attack(near[0], { blow: 'punch' });
  const away = [...s.fauna.all()].filter((a) => Math.max(Math.abs(a.x - X), Math.abs(a.y - Y)) >= 2 && a.state === 'flee').length;
  ok(away === [...s.fauna.all()].length && away >= 2, `struck at, the hare and the one beside it bolt at once, not after their rest (${away} away)`);
  s.dispose();
}

console.log('the starting season');
{
  ok(seasonStartDoy(undefined, 50) === 110 && seasonStartDoy('winter', 50) === 10 && seasonOf(0, 50) === 'spring', 'spring by default; winter begins on the 10th day in the north');
  ok(seasonStartDoy('summer', -30) === (190 + 182) % 365, 'the south has its seasons half a year on');
  setStartDay(seasonStartDoy('winter', 50));
  ok(seasonOf(0, 50) === 'winter' && dayOfYear(86400) === 11, 'day 0 is then a winter day');
  const s = await play(280);
  ok(startDay() === 280 && seasonOf(s.game.time, 50) === 'autumn' && s.weather.clock.startDoy === 280, 'a saved game keeps its start: the calendar and the weather reckon from it');
  ok(s.snapshot().startDoy === 280, 'and saves it');
  s.dispose();
  const s2 = await play();
  ok(startDay() === 110 && s2.snapshot().startDoy === undefined, 'an older save begins on the 110th as before');
  s2.dispose();
}

console.log(failures ? `\n${failures} failed` : '\nall from-play tests passed');
process.exit(failures ? 1 : 0);
