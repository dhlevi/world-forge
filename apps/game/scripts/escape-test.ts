/**
 * Breaking out of gaol (docs/design/justice.md, J4; game/law/prison.ts): small things hidden from the
 * search; the cell's lock picked; loose in the prison, then out, or missed at the turnkey's round,
 * or taken again; the turnkey bribed or talked round at a meal; the cell searched; the wall scraped
 * through; what was taken left at the guard post; escaping a crime of its own, known across the
 * realm, the term left answered for in another of its towns; bounty hunters; saved.
 * npx tsx apps/game/scripts/escape-test.ts (exits non-zero on a failure).
 */
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Skills } from '../src/actors/components';
import type { SessionHost } from '../src/game/session';
import type { PlaySession } from '../src/game/session';
import type { Resident } from '../src/world/population';
import { postersFor, priceOnWanderer } from '../src/game/town/wanted';
import { FX, FY, finish, flatSession, logText, ok, person, stubHost, townAt } from './harness';

const [X, Y] = [FX + 30, FY];
const host: SessionHost = { ...stubHost(), court: () => {} };
const place = { id: 'c1', name: 'Onson' };
const realm = { id: 'k7', name: 'Aster' };

/** A town with a prison keep (stood in for): a cell of three by three with its barred gate, the guard post by it, the gate on the street. */
async function play(): Promise<PlaySession> {
  const cell = { x: X + 6, y: Y + 6, door: [X + 6, Y + 4] as [number, number], tiles: [] as [number, number][] };
  for (let dy = 5; dy <= 7; dy++) for (let dx = 5; dx <= 7; dx++) cell.tiles.push([X + dx, Y + dy]);
  const cells = { name: 'the Grey Gaol', z: null as unknown as number, cells: [cell], condemned: null, gate: [X, Y + 12] as [number, number], stores: [X + 9, Y + 3] as [number, number] };
  const s = await flatSession({
    at: [X, Y], sites: [townAt(X, Y)], host,
    people: [person('Cob', 'cooper', [X + 1, Y]), person('Gar', 'guard', [X + 2, Y + 1])],
    objects: [[X + 6, Y + 4, 'bars']],
    world: { request: (async (kind: string) => (kind === 'prisonCells' ? cells : null)) as never },
  });
  (s as unknown as { settlementSite: () => unknown }).settlementSite = () => ({ places: [{ id: 'p', kind: 'civic', role: 'prison', name: 'the Grey Gaol', lon: s.travel.party()[0], lat: s.travel.party()[1], quarter: '', about: '' }] });
  (s.desertion as unknown as { here: () => unknown }).here = () => realm;
  return s;
}
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
const jail = (s: PlaySession, days = 20) => s.prison.commit({ place, days, stocks: false, deserted: false, condemned: false, charge: 'theft' });
const opts = (s: PlaySession) => s.court.view()?.options.map((o) => o.id) ?? [];

console.log('a pick hidden, the lock picked, and out');
{
  const s = await play();
  const inv = s.player!.need(Inventory);
  inv.stow(makeItem('lockpicks'));
  inv.d.copper = 100;
  s.player!.need(Skills).d100 = () => 1;
  await jail(s);
  ok(inv.d.items.some((i) => i.def === 'lockpicks') && inv.d.copper === 40 && /hidden from the search/.test(logText(s)), `the picks and a little coin hidden from the search (${inv.d.copper} copper kept)`);
  const d = s.prison.d!;
  ok(!!d.stores && (d.stored?.length ?? 0) > 0 && s.game.ground.at(d.stores[0], d.stores[1]).length > 0, 'what was taken lies at the guard post');
  ok(s.locks.lockAt(d.doors[0][0], d.doors[0][1])?.prison === true, "the cell's gate has a lock to pick");
  s.game.py = Y + 5;
  s.player!.need(Skills).d.levels.lockpicking = 50;
  await s.locks.act('pick', d.doors[0][0], d.doors[0][1]);
  ok(!s.prison.lockedAt(X + 6, Y + 4) && s.game.map.objectAt(X + 6, Y + 4, null) !== s.game.map.objectAt(X + 7, Y + 4, null), 'picked, the gate opens');
  s.game.px = X + 6;
  s.game.py = Y + 4;
  s.advance(1);
  ok(!!s.prison.d?.loose && /out of your cell/.test(logText(s)), 'out of the cell: loose in the prison');
  ok(s.heldWhy() === null, 'on the street, the road is open to them');
  // Fetch what was taken from the guard post.
  const got = s.game.ground.at(d.stores![0], d.stores![1]).length;
  ok(got > 0, `the gear is there to be fetched (${got} things)`);
  s.game.px = X + 40;
  s.advance(1);
  ok(!s.prison.active && !!s.prison.fugitive && s.prison.fugitive.realm?.id === 'k7', 'far from the gate: broken out, a fugitive of the realm');
  ok(/escaping from gaol/.test(s.law.sentence('c1', 1).for) && s.law.sentence('c1', 1).days >= 18, `escaping is a crime, the term left with it (${s.law.sentence('c1', 1).days} days)`);
  s.dispose();
}

console.log('missed at the round, and taken again');
{
  const s = await play();
  await jail(s);
  s.game.time = Math.floor(s.game.time / 86400) * 86400 + 10 * 3600;
  s.prison.d!.hourAt = Math.floor(s.game.time / 3600);
  s.prison.unlock(X + 6, Y + 4, false);
  s.game.px = X + 6;
  s.game.py = Y + 3;
  s.advance(1);
  ok(!!s.prison.d?.loose, 'loose in the prison');
  const until = s.prison.d!.until;
  s.justice.arrest(byId(s, 'Gar'));
  ok(!s.prison.d!.loose && s.prison.d!.until === until + 5 * 86400 && s.game.px === X + 5, 'taken again: back in the cell, days added');
  s.prison.unlock(X + 6, Y + 4, false);
  s.game.px = X + 6;
  s.game.py = Y + 3;
  s.advance(1);
  s.advance(8 * 3600);
  await new Promise((res) => setTimeout(res, 20));
  s.advance(1);
  const keys = [...s.people.everyone()].filter((o) => o.p.id.startsWith('gaol:turnkey:'));
  ok(!!s.prison.d?.missed && /missed/.test(logText(s)) && keys.length > 0 && keys.every((k) => k.fight?.intent === 'arrest'), `still within at the turnkey's round: missed, the bell rung, the turnkeys out looking (${keys.length})`);
  ok(keys.every((k) => k.fight?.seen && Math.abs(k.fight.seen.x - (X + 5)) <= 1), 'they look from the empty cell, not knowing where the prisoner is');
  s.game.px = X + 40;
  s.advance(1);
  ok(!s.prison.active && !!s.prison.fugitive, 'out and away: escaped');
  s.dispose();
}

console.log('the turnkey, the cell searched');
{
  const s = await play();
  const inv = s.player!.need(Inventory);
  inv.d.copper = 0;
  await jail(s);
  s.game.time = Math.floor(s.game.time / 86400) * 86400 + 12 * 3600;
  s.prison.d!.hourAt = Math.floor(s.game.time / 3600);
  ok(opts(s).includes('turnkey') && opts(s).includes('search') && opts(s).includes('dig'), `the ways out offered (${opts(s)})`);
  s.court.choose('turnkey');
  ok(Math.round((s.game.time % 86400) / 3600) === 18 && opts(s).includes('bribe') && opts(s).includes('talk'), 'waited to the turnkey\'s round: a bribe, or talk');
  ok(!!s.court.view()!.options.find((o) => o.id === 'bribe')?.why, 'no coin about them, no bribe');
  s.player!.need(Skills).d100 = () => 100;
  const until = s.prison.d!.until;
  s.court.choose('talk');
  ok(s.prison.d!.until > until && s.prison.lockedAt(X + 6, Y + 4), 'a fumble: reported, days added, the gate locked as ever');
  ok(!opts(s).includes('talk'), 'and once a meal');
  s.player!.need(Skills).d100 = () => 1;
  s.court.choose('turnkey');
  s.court.choose('talk');
  ok(!s.prison.lockedAt(X + 6, Y + 4) && /not locked behind him/.test(logText(s)), 'talked round: the gate left unlocked');
  s.dispose();
  const s2 = await play();
  await jail(s2);
  s2.player!.need(Skills).d100 = () => 1;
  s2.court.choose('search');
  ok(s2.player!.need(Inventory).d.items.some((i) => i.def === 'lockpicks') && !!s2.court.view()!.options.find((o) => o.id === 'search')?.why, 'the cell searched: picks found, and once a day');
  s2.dispose();
}

console.log('the wall');
{
  const s = await play();
  s.player!.need(Skills).d100 = () => 100;
  await jail(s, 60);
  ok(!!s.court.view()!.options.find((o) => o.id === 'dig')?.why, 'nothing to dig with: no scraping');
  s.player!.need(Inventory).stow(makeItem('knife'));
  s.game.dice.random = () => 0.5;
  for (let n = 0; n < 20 && s.prison.active; n++) s.court.choose('dig');
  ok(!s.prison.active && !!s.prison.fugitive && /old drain/.test(logText(s)) && s.game.z === null, 'two weeks of nights scraping with a knife: out by the old drain, beyond the walls');
  s.dispose();
}

console.log('the watch go by what they know');
{
  const s = await play();
  const gar = byId(s, 'Gar'), cob = byId(s, 'Cob');
  s.law.crime(place, 'assault', 'Cob', 1, s.game.time);
  // The wanderer far off; the guard told of them where they were, by the cooper's house.
  s.game.px = X + 30;
  s.game.py = Y + 20;
  s.advance(1);
  s.strife.start(gar, 'arrest', 'player', s.game.time);
  gar.fight!.seen = { x: X - 6, y: Y, z: null, t: s.game.time };
  for (let i = 0; i < 10; i++) s.advance(1);
  const toTold = Math.max(Math.abs(gar.x - (X - 6)), Math.abs(gar.y - Y)), toThem = Math.max(Math.abs(gar.x - s.game.px), Math.abs(gar.y - s.game.py));
  ok(toTold < toThem && gar.fight?.seen?.x === X - 6, `out of sight, the guard goes where they were told, not to the wanderer (${toTold} from it, ${toThem} from them)`);
  // A bystander by the wanderer sees them, and points them out.
  s.game.ambient = { light: 1, range: 30 };
  s.game.refresh();
  // (Kept where they stand, out of the run of their day.)
  cob.kept = 'wait';
  cob.path = null;
  [cob.x, cob.y] = [s.game.px - 2, s.game.py];
  for (let i = 0; i < 12; i++) s.advance(1);
  ok(gar.fight?.seen?.x === s.game.px && /pointing you out/.test(logText(s)), 'a bystander who sees them points them out: the guard knows where they are');
  s.dispose();
}

console.log('known across the realm, and hunted');
{
  const s = await play();
  s.prison.fugitive = { realm, place: { id: 'c9', name: 'Lund' }, prison: 'the Black Keep', days: 12, since: s.game.time, charge: 'theft' };
  s.law.crime({ id: 'c9', name: 'Lund' }, 'escape', 'the Black Keep', 1, s.game.time, 12);
  // In another town of the same realm: the watch know the face.
  for (let i = 0; i < 40 && !byId(s, 'Gar').fight; i++) {
    s.justice.recognise();
    s.game.time += 31;
  }
  ok(byId(s, 'Gar').fight?.intent === 'arrest', 'in another town of the realm, the watch know the face of one broken out of its gaol');
  s.justice.arrest(byId(s, 'Gar'));
  ok(/escaping from gaol/.test(s.court.view()?.charges ?? '') && !s.prison.fugitive && !s.law.wanted('c9'), 'taken there, the escape and the term left are answered for there');
  s.court.choose('quietly');
  ok((s.court.view()?.lines.join(' ') ?? '').includes('days in the cells'), 'and the term is to be served again, and more');
  s.dispose();
  const s2 = await play();
  s2.prison.fugitive = { realm, place, prison: 'the Grey Gaol', days: 12, since: s2.game.time, charge: 'theft' };
  ok(s2.events.candidates('road').some(([k]) => k === 'hunters') && !s2.events.candidates('town').some(([k]) => k === 'hunters'), 'bounty hunters on the roads of the realm, not in its towns');
  const saved = s2.snapshot();
  const s3 = await flatSession({ at: [X, Y], save: saved });
  ok(s3.prison.fugitive?.prison === 'the Grey Gaol' && s3.prison.fugitive.days === 12, 'a fugitive, saved and carried on');
  s2.dispose();
  s3.dispose();
}

console.log('wanted posters');
{
  const s = await play();
  const site = { ...townAt(X, Y), id: 'c1', name: 'Onson' } as unknown as Parameters<typeof postersFor>[1];
  const before = postersFor(s, site);
  ok(before.length >= 1 && before.every((p) => !p.self && p.price > 0 && /WANTED/.test(p.title) && p.portrait.skin.startsWith('#')), 'the town\'s own outlaws on its board, a face and a price each');
  ok(JSON.stringify(postersFor(s, site).map((p) => p.text)) === JSON.stringify(before.map((p) => p.text)), 'the same posters through the week');
  ok(priceOnWanderer(s, 'c1') === 0, 'no price on the wanderer, who has done nothing');
  s.law.crime(place, 'theft', 'a loaf', 5, s.game.time);
  const mine = postersFor(s, site).find((p) => p.self);
  ok(!!mine && mine.price > 0 && /wanted for/.test(mine.text) && mine.portrait.grime === 0 && mine.portrait.blood === 0, 'wanted here, the wanderer\'s own face on the board (clean), and a price');
  const was = mine!.price;
  s.prison.fugitive = { realm, place, prison: 'the Grey Gaol', days: 12, since: s.game.time, charge: 'theft' };
  const fled = postersFor(s, site).find((p) => p.self);
  ok(!!fled && fled.price > was && /escaping from the Grey Gaol/.test(fled.text), 'broken out of a gaol of the realm: the price goes up, and says so');
  s.dispose();
}

finish('escape');
