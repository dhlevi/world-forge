/**
 * The arrest and the court (docs/design/justice.md, J1; game/law/court.ts): taken by the watch, the
 * dialog's choices (go quietly, break free, fight on); led to the court with the minutes passing;
 * the charges, the sentence and a fine paid; a harsh law cutting down one it would hang; the
 * condemned held until dawn; and (J2) a cell of the prison keep: searched, locked in, fed,
 * watered and tended, a day at a time, let out at the gate with their gear; held under guard
 * where there is no lockup; out of their place before their time; saved.
 * npx tsx apps/game/scripts/court-test.ts (exits non-zero on a failure).
 */
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { Skills } from '../src/actors/components';
import type { SessionHost } from '../src/game/session';
import type { PlaySession } from '../src/game/session';
import type { Resident } from '../src/world/population';
import { FX, FY, finish, flatSession, logText, ok, person, stubHost, townAt } from './harness';

const [X, Y] = [FX + 30, FY];
let dialogs = 0;
const host: SessionHost = { ...stubHost(), court: () => void dialogs++ };

/** A town square with a cooper beside the wanderer and a guard near; the dialog is the host's when `withHost`. */
const play = (withHost = true): Promise<PlaySession> =>
  flatSession({ at: [X, Y], sites: [townAt(X, Y)], people: [person('Cob', 'cooper', [X + 1, Y]), person('Gar', 'guard', [X + 2, Y + 1])], ...(withHost ? { host } : {}) });
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const place = { id: 'c1', name: 'Onson' };

console.log('taken, and the dialog');
{
  const s = await play();
  ok(s.justice.settlement()?.id === 'c1' && !!byId(s, 'Gar'), 'in the town, with the guard about');
  s.law.crime(place, 'assault', 'Cob', 2, s.game.time);
  const purse = s.player!.need(Inventory).money();
  dialogs = 0;
  s.justice.arrest(byId(s, 'Gar'));
  const v = s.court.view();
  ok(dialogs === 1 && v?.stage === 'taken', 'taken, the arrest is a dialog, not only lines in the log');
  ok(!!v && v.options.map((o) => o.id).join() === 'quietly,break,fight' && /assault/.test(v.charges), `who holds them, the charges, and three choices (${v?.options.map((o) => o.id)})`);
  const t0 = s.game.time;
  s.court.choose('quietly');
  const c = s.court.view();
  ok(s.game.time - t0 >= 10 * 60, `led to the court, the minutes pass (${Math.round((s.game.time - t0) / 60)} min)`);
  ok(c?.stage === 'court' && c.fine > 0 && c.options[0].id === 'pay' && c.options.some((o) => o.id === 'break') && c.options.some((o) => o.id === 'fight'), 'before the magistrate, a fine: pay it, or break free, or fight');
  s.court.choose('pay');
  ok(s.player!.need(Inventory).money() < purse && !s.law.wanted('c1') && s.court.view()?.stage === 'done', 'paid, the record is clear and they are let go');
  s.court.choose('close');
  ok(!s.court.view() && /under arrest/.test(logText(s)) && /magistrate of Onson/.test(logText(s)), 'closed, and the log has it all to read again');
  s.dispose();
}

console.log('breaking free, and fighting on');
{
  const s = await play();
  s.law.crime(place, 'assault', 'Cob', 2, s.game.time);
  s.justice.arrest(byId(s, 'Gar'));
  s.player!.need(Skills).d100 = () => 1;
  s.court.choose('break');
  ok(s.court.view()?.stage === 'done' && byId(s, 'Gar').fight?.intent === 'arrest' && !s.state.yielded, 'broken free, the yield is over and the watch come after them');
  ok(/resisting/.test(s.law.sentence('c1', 1).for), 'and resisting arrest is on the record');
  s.court.choose('close');
  s.player!.need(Skills).d100 = () => 100;
  s.justice.arrest(byId(s, 'Gar'));
  const bruises = () => s.player!.need(Health).d.wounds.filter((w) => w.cause === 'a beating by the watch').length;
  s.court.choose('break');
  ok(s.court.view()?.stage === 'taken' && bruises() >= 1, 'failing to break free, beaten, and held all the same');
  s.court.choose('fight');
  ok(s.court.view()?.stage === 'done' && byId(s, 'Gar').fight?.foe === 'player', 'fighting on, the watch are on them again');
  s.dispose();
}

console.log('cut down where they kneel');
{
  const s = await play();
  s.law.crime(place, 'murder', 'Cob', 2, s.game.time);
  (s.justice as unknown as { harshness: () => number }).harshness = () => 1.7;
  s.game.dice.random = () => 0.1;
  s.state.yielded = true;
  dialogs = 0;
  s.justice.arrest(byId(s, 'Gar'));
  ok(dialogs === 0 && byId(s, 'Gar').fight?.intent === 'kill' && !s.state.yielded, 'a harsh law the court would hang them under: the guard means to kill them');
  s.dispose();
  const s2 = await play();
  s2.law.crime(place, 'murder', 'Cob', 2, s2.game.time);
  (s2.justice as unknown as { harshness: () => number }).harshness = () => 0.85;
  s2.game.dice.random = () => 0;
  s2.justice.arrest(byId(s2, 'Gar'));
  ok(s2.court.view()?.stage === 'taken', 'a mild law always takes them alive');
  s2.court.choose('quietly');
  s2.dispose();
}

console.log('the condemned');
{
  const s = await play();
  s.law.crime(place, 'murder', 'Cob', 2, s.game.time);
  s.game.dice.random = () => 0.99;
  s.justice.arrest(byId(s, 'Gar'));
  s.court.choose('quietly');
  ok(s.court.view()?.options[0].id === 'hear' && /hang/.test(s.court.view()?.lines.join(' ') ?? ''), 'sentenced to hang: heard in the court');
  s.court.choose('hear');
  await s.court.settled;
  ok(s.court.view()?.stage === 'cell' && /condemned/.test(s.court.view()?.title ?? '') && !s.state.dead, 'held to wait for the dawn, not hanged at once');
  s.court.choose('dawn');
  ok(!!s.state.dead && Math.round((s.game.time % 86400) / 3600) === 6, 'at dawn, the rope');
  s.dispose();
}

console.log('a cell in the prison keep');
{
  // The worker's prison keep, stood in for: one cell of three by three, its barred gate on the gallery.
  const cell = { x: X + 6, y: Y + 6, door: [X + 6, Y + 4] as [number, number], tiles: [] as [number, number][] };
  for (let dy = 5; dy <= 7; dy++) for (let dx = 5; dx <= 7; dx++) cell.tiles.push([X + dx, Y + dy]);
  const cells = { name: 'the Grey Gaol', z: null as unknown as number, cells: [cell], condemned: null, gate: [X, Y + 12] as [number, number] };
  const s = await flatSession({
    at: [X, Y], sites: [townAt(X, Y)], host,
    people: [person('Cob', 'cooper', [X + 1, Y]), person('Gar', 'guard', [X + 2, Y + 1])],
    objects: [[X + 6, Y + 4, 'bars']],
    world: { request: (async (kind: string) => (kind === 'prisonCells' ? cells : null)) as never },
  });
  (s as unknown as { settlementSite: () => unknown }).settlementSite = () => ({ places: [{ id: 'p', kind: 'civic', role: 'prison', name: 'the Grey Gaol', lon: s.travel.party()[0], lat: s.travel.party()[1], quarter: '', about: '' }] });
  const inv = s.player!.need(Inventory);
  inv.d.copper = 5;
  const things = inv.d.items.length;
  s.player!.need(Health).hurt({ kind: 'cut', sev: 9, part: 'leg.l', cause: 'a blade', now: s.game.time });
  s.law.crime(place, 'murder', 'Cob', 2, s.game.time);
  // (A mild law: sixty days for a killing, and the brand.)
  (s.justice as unknown as { harshness: () => number }).harshness = () => 0.8;
  s.justice.arrest(byId(s, 'Gar'));
  s.court.choose('quietly');
  s.court.choose('hear');
  await s.court.settled;
  const g = s.game;
  ok(s.prison.active && s.prison.d?.kind === 'cell' && g.px === cell.x && g.py === cell.y, `taken to a cell of the prison keep (${g.px - X},${g.py - Y})`);
  ok(inv.d.items.length < things && inv.d.copper === 0 && s.prison.d!.gear.length > 0, `searched: the gear and the purse to the stores (${things} things, ${inv.d.items.length} kept)`);
  ok(s.player!.need(Health).d.wounds.filter((w) => w.cause === 'a blade').every((w) => w.bandaged !== undefined), 'the gaoler sees to the wound they came in with');
  ok(!g.toggle(cell.door[0], cell.door[1], true, true) && s.prison.lockedAt(cell.door[0], cell.door[1]), 'the barred gate will not open: it is locked');
  ok(s.court.view()?.stage === 'cell' && s.court.view()!.options.map((o) => o.id).join() === 'hour,day,week,all,close', 'the cell\'s dialog: wait an hour, a day, a week, the rest of the term, or look about');
  s.toTravel();
  ok(s.state.mode === 'local' && s.prison.active && /going nowhere/.test(logText(s)), 'the road is not a way out of the cell');
  const t0 = g.time;
  s.court.choose('day');
  ok(g.time - t0 >= 23 * 3600 && !s.state.dead && s.prison.active, 'a day waited, and still held');
  ok((s.needs()?.bars().hunger ?? 0) > 0.2 && (s.needs()?.bars().thirst ?? 0) > 0.3, 'fed and watered in the cells');
  const t1 = g.time;
  s.court.choose('week');
  ok(Math.round((g.time - t1) / 86400) === 7 && s.prison.active, 'a week waited at a time');
  s.court.choose('all');
  ok(!s.prison.active && !s.state.dead && !s.law.wanted('c1'), `the term served, let out, alive, the record clear (${Math.round((g.time - t0) / 86400)} days)`);
  ok(g.z === null && Math.max(Math.abs(g.px - cells.gate[0]), Math.abs(g.py - cells.gate[1])) <= 4, `out at the prison's gate, not where they were taken (${g.px - X},${g.py - Y})`);
  ok(inv.d.items.length === things && inv.d.copper === 5, 'and what was taken is given back');
  ok(s.court.view()?.stage === 'done' && /served/.test(s.court.view()!.lines.join(' ')), 'told so in the dialog');
  s.court.choose('close');
  ok(!s.court.view(), 'and it closes');
  s.dispose();
}

console.log('out of the cell before their time');
{
  const s = await flatSession({ at: [X, Y], sites: [townAt(X, Y)] });
  await s.prison.commit({ place, days: 5, stocks: false, deserted: false, condemned: false, charge: 'theft' });
  ok(s.prison.d?.kind === 'guarded' && s.game.heldFast(), 'with no prison keep nor lockup about, held under guard where they stand, chained');
  s.toTravel();
  ok(s.state.mode === 'local' && s.prison.active, 'nor, chained, the road');
  // (A spell, a dug wall: they are elsewhere.)
  s.game.px += 6;
  s.advance(60);
  ok(!s.prison.active && /out of/.test(logText(s)) && /resisting/.test(s.law.sentence('c1', 1).for), 'found out of their place: escaped, and on the record');
  s.dispose();
}

console.log('saved');
{
  const s = await flatSession({ at: [X, Y], sites: [townAt(X, Y)] });
  await s.prison.commit({ place, days: 3, stocks: true, deserted: false, condemned: false, charge: 'theft' });
  const saved = s.snapshot();
  const s2 = await flatSession({ at: [X, Y], save: saved });
  ok(s2.prison.active && s2.prison.d?.until === s.prison.d?.until && s2.prison.d?.gear.length === s.prison.d?.gear.length, 'held in the cells, saved and carried on');
  s.dispose();
  s2.dispose();
}

console.log('no dialog (headless)');
{
  const s = await play(false);
  s.law.crime(place, 'assault', 'Cob', 2, s.game.time);
  s.justice.arrest(byId(s, 'Gar'));
  ok(!s.court.view() && !s.law.wanted('c1') && /magistrate of Onson/.test(logText(s)), 'with no dialog, they go quietly and take the sentence');
  ok(!s.prison.active, 'a fine paid, there is no cell');
  s.dispose();
}

finish('court');
