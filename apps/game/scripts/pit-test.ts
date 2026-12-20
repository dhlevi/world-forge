/**
 * The pit and its tunnel (J4), and rescue (J5): docs/design/justice.md. Thrown in the pit when taken
 * again (or for a long term), the cellmate there, the loose stone shown or found, the tunnel dug
 * through together, found at the round; and one of the wanderer's people coming to break them out.
 */
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { History, Mood, Skills } from '../src/actors/components';
import { tieKey } from '../src/actors/creation/hooks';
import { OBJECT_TILES } from '@worldforge/core/local/tiles';
import type { SessionHost } from '../src/game/session';
import type { PlaySession } from '../src/game/session';
import type { Tie } from '../src/actors/components/history';
import { FX, FY, finish, flatSession, logText, ok, person, stubHost, townAt } from './harness';

const [X, Y] = [FX + 30, FY];
const host: SessionHost = { ...stubHost(), court: () => {} };
const place = { id: 'c1', name: 'Onson' };
const realm = { id: 'k7', name: 'Aster' };

/** A prison keep (stood in for): a gallery cell by the street, and a pit cell further off with its locked door, the loose stone, and the tunnel behind it. */
async function play(): Promise<PlaySession> {
  const cell = { x: X + 6, y: Y + 6, door: [X + 6, Y + 4] as [number, number], tiles: [] as [number, number][] };
  for (let dy = 5; dy <= 7; dy++) for (let dx = 5; dx <= 7; dx++) cell.tiles.push([X + dx, Y + dy]);
  const pitCell = { x: X + 21, y: Y + 6, door: [X + 21, Y + 4] as [number, number], tiles: [] as [number, number][] };
  for (let dy = 5; dy <= 7; dy++) for (let dx = 20; dx <= 22; dx++) pitCell.tiles.push([X + dx, Y + dy]);
  const tunnel: [number, number][] = [[X + 21, Y + 9], [X + 21, Y + 10], [X + 21, Y + 11], [X + 21, Y + 12]];
  const pit = { z: null as unknown as number, cell: pitCell, stone: [X + 21, Y + 8] as [number, number], tunnel, end: tunnel[3] };
  const cells = { name: 'the Grey Gaol', z: null as unknown as number, cells: [cell], condemned: null, gate: [X, Y + 12] as [number, number], stores: [X + 9, Y + 3] as [number, number], pit };
  const s = await flatSession({
    at: [X, Y], sites: [townAt(X, Y)], host,
    people: [person('Gar', 'guard', [X + 2, Y + 1])],
    objects: [[X + 6, Y + 4, 'bars'], [X + 21, Y + 4, 'door_locked'], [X + 21, Y + 8, 'door_secret']],
    world: { request: (async (kind: string) => (kind === 'prisonCells' ? cells : null)) as never },
  });
  (s as unknown as { settlementSite: () => unknown }).settlementSite = () => ({ places: [{ id: 'p', kind: 'civic', role: 'prison', name: 'the Grey Gaol', lon: s.travel.party()[0], lat: s.travel.party()[1], quarter: '', about: '' }] });
  (s.desertion as unknown as { here: () => unknown }).here = () => realm;
  return s;
}
const jail = (s: PlaySession, days = 20) => s.prison.commit({ place, days, stocks: false, deserted: false, condemned: false, charge: 'theft' });
const opts = (s: PlaySession) => s.court.view()?.options.map((o) => o.id) ?? [];
const settle = () => new Promise((res) => setTimeout(res, 30));
const mateOf = (s: PlaySession) => [...s.people.everyone()].find((r) => r.p.id === s.prison.d?.mate?.id && r.present);
const objAt = (s: PlaySession, x: number, y: number) => OBJECT_TILES[s.game.map.objectAt(x, y, null)]?.name;
const at = (s: PlaySession, hour: number) => {
  s.game.time = Math.floor(s.game.time / 86400) * 86400 + hour * 3600 + 86400;
  s.prison.d!.hourAt = Math.floor(s.game.time / 3600);
};

console.log('taken again: the pit, and a cellmate');
{
  const s = await play();
  await jail(s);
  ok(s.prison.d?.kind === 'cell' && !s.prison.d.inPit && !!s.prison.d.pit, 'a short term: a cell of the galleries (the pit known)');
  s.prison.recapture('Gar');
  await settle();
  const d = s.prison.d!;
  ok(!!d.inPit && s.game.px === X + 20 && s.game.py === Y + 5 && /pit of the Grey Gaol/.test(logText(s)) && !!s.court.view()?.title.includes('the pit'), 'taken again: thrown in the pit');
  ok(s.prison.lockedAt(X + 21, Y + 4) && s.locks.lockAt(X + 21, Y + 4)?.what === "your cell's iron-bound door", 'its door locked on them, a lock to pick');
  const m = mateOf(s);
  ok(!!m && !!d.mate && !d.mate.trusts && m.kept === 'wait' && d.tiles.some(([a, b]) => a === m.x && b === m.y), `a cellmate in the cell with them (${d.mate?.name})`);
  ok(opts(s).includes('mate') && opts(s).includes('search') && !opts(s).includes('tunnel') && !opts(s).includes('dig'), 'the cellmate to talk to, the cell to search; no tunnel yet, and no wall to scrape');
  // Talked round (a sure thing): the stone shown.
  s.player!.need(Skills).d100 = () => 1;
  s.court.choose('mate');
  ok(!!d.mate?.trusts && !!d.stone && objAt(s, X + 21, Y + 8) === 'door' && /pulls a stone out of the wall/.test(logText(s)), 'talked round, the cellmate shows the loose stone and the tunnel');
  ok(opts(s).includes('tunnel'), 'the tunnel to dig at');
  // Into the tunnel: still held, not loose.
  s.game.px = X + 21;
  s.game.py = Y + 10;
  s.advance(1);
  ok(!s.prison.d?.loose, 'in the tunnel, still in the cell');
  // At the round, in the tunnel: found, walled up.
  at(s, 17);
  s.game.time += 3500;
  const until = d.until;
  s.advance(200);
  ok(!!d.walled && !d.stone && objAt(s, X + 21, Y + 8) === 'wall_stone' && d.until > until && s.game.px === X + 20 && !opts(s).includes('tunnel'), 'found in the tunnel at the turnkey\'s round: walled up, days added');
  // Saved and loaded: in the pit, the cellmate brought back.
  const s2 = await flatSession({ at: [X, Y], save: s.snapshot(), host, objects: [[X + 21, Y + 4, 'door_locked']] });
  s2.advance(1);
  await settle();
  ok(!!s2.prison.d?.inPit && s2.prison.d.mate?.name === d.mate?.name && !!mateOf(s2), 'saved: in the pit still, the same cellmate');
  s.dispose();
  s2.dispose();
}

console.log('a long term: the pit; the stone found; dug through together');
{
  const s = await play();
  await jail(s, 200);
  await settle();
  const d = s.prison.d!;
  ok(!!d.inPit && /not served in the galleries/.test(logText(s)) && !!mateOf(s), 'two hundred days: straight to the pit');
  s.player!.need(Skills).d100 = () => 1;
  s.court.choose('search');
  ok(!!d.stone && !!d.mate?.trusts && /stone moves under your hand/.test(logText(s)), 'the cell searched: the loose stone found, and the cellmate in on it');
  // Dig on (never found).
  (s.game.dice as unknown as { random: () => number }).random = () => 0.5;
  d.tunnel = 0.6;
  s.player!.need(Inventory).d.items = s.player!.need(Inventory).d.items.filter((it) => it.def !== 'knife');
  s.court.choose('tunnel');
  ok(Math.abs((d.tunnel ?? 0) - (0.6 + 2 / 12)) < 1e-9 && /take turns at the face/.test(logText(s)), `a night's digging, two at it (${Math.round((d.tunnel ?? 0) * 100)} in 100)`);
  const mate = d.mate!;
  for (let i = 0; i < 4 && s.prison.active; i++) s.court.choose('tunnel');
  ok(!s.prison.active && !!s.prison.fugitive && s.game.z === null && /old drain/.test(logText(s)) && /clasps your hand/.test(logText(s)), 'through: out by the drain beyond the walls, the cellmate with them');
  ok(!mateOf(s) && s.people.opinions.of(mate.id, s.game.time) >= 40, 'the cellmate gone their own way, and grateful');
  s.dispose();
}

/** One of the wanderer's people, placed in the world and thinking well of them. */
function kin(s: PlaySession, regard: number): Tie {
  const t: Tie = { kind: 'sibling', name: 'Wenna Holt', text: 'Your sister, Wenna Holt.', alive: true, who: { female: true, age: 30, skin: '#e0b090', hair: '#503020', hairStyle: 'long', beard: 'none', type: 'mesomorph', cloth: '#607050' } };
  s.player!.need(History).d.ties.push(t);
  const [lon, lat] = s.travel.party();
  s.life.people.set(tieKey(t), { key: tieKey(t), name: 'Wenna Holt', given: 'Wenna', trade: 'weaver', siteId: 'c2', siteName: 'Brack', household: 'the Holts', lon: lon + 0.5, lat });
  s.people.opinions.add(tieKey(t), 'Wenna Holt', 'my brother', regard, s.game.time, 365);
  return t;
}

/** Jailed until a rescue is planned (it is a chance, seeded by the term). */
async function rescued(s: PlaySession): Promise<boolean> {
  await jail(s, 30);
  for (let i = 0; i < 12 && !s.prison.d?.rescue; i++) {
    s.prison.d!.rescueAsked = false;
    s.prison.d!.until += 3600;
    s.prison.breakout.plan();
  }
  return !!s.prison.d?.rescue;
}

console.log('rescue: one of their people comes');
{
  const s0 = await play();
  kin(s0, 10);
  await jail(s0, 30);
  ok(!s0.prison.d?.rescue, 'no one who thinks well enough of them: no one comes');
  s0.dispose();
  const s = await play();
  kin(s, 80);
  ok(await rescued(s), 'a sister who thinks well of them: she sets out');
  const r = s.prison.d!.rescue!;
  ok(r.given === 'Wenna' && r.who === 'your sister' && r.from === 'Brack' && r.at > s.game.time + 86400 && Math.floor(r.at / 3600) % 24 === 18, `word reaches her, and she comes at an evening round (in ${((r.at - s.game.time) / 86400).toFixed(1)} days)`);
  s.court.choose('week');
  s.advance(1);
  ok(r.state === 'here' && s.game.time >= r.at && s.game.time < r.at + 2 * 3600 && /Wenna, your sister, come all the way from Brack/.test(logText(s)), 'the wait ends at her coming: she is let in at the round');
  ok(JSON.stringify(opts(s)) === JSON.stringify(['go', 'stay']), 'go with her plan, or send her home (nothing else until it is settled)');
  s.court.choose('go');
  ok(Math.floor(s.game.time / 3600) % 24 === 2 && !s.prison.lockedAt(X + 6, Y + 4) && /the cell is unlocked/.test(logText(s)) && s.player!.need(Inventory).d.items.some((i) => i.def === 'knife'), 'in the small hours the cell is unlocked (and a knife slipped in)');
  s.game.px = X + 6;
  s.game.py = Y + 4;
  s.advance(1);
  s.game.px = X + 40;
  s.advance(1);
  ok(!s.prison.active && !!s.prison.fugitive && /Wenna is waiting in the dark beyond the walls/.test(logText(s)) && s.player!.need(Mood).moodlets.some((m) => m.id === 'rescued'), 'out and away: she waits beyond the walls; an escape all the same');
  s.dispose();
}

console.log('rescue: sent home');
{
  const s = await play();
  kin(s, 80);
  ok(await rescued(s), 'she sets out');
  s.player!.need(Inventory).d.copper = 0;
  s.court.choose('all');
  s.advance(1);
  ok(s.prison.d?.rescue?.state === 'here' && s.prison.active, 'serving out the time stops at her coming');
  s.court.choose('stay');
  ok(s.prison.d?.rescue?.state === 'done' && s.player!.need(Inventory).d.copper === 10 && opts(s).includes('all'), 'sent home: a few coins left, and the cell as before');
  s.dispose();
}

finish('pit');
