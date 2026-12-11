/**
 * The arenas (D4, docs/design/dungeons.md; game/arena.ts): an arena's gladiators and their ranks,
 * its fight days and grand games, a day's card, the odds, bets laid and paid, the games fought
 * while the wanderer is away, and the wanderer's own bouts on the sand: won, lost, and to the death
 * (no crime); the records kept in the save.
 * npx tsx apps/game/scripts/arena-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { readSave } from '../src/game/save';
import { Arenas, oddsFor, pWin, PRIZE } from '../src/game/arena';
import { folkFight, folkSkills } from '../src/world/folk-fight';
import { PlaySession, type PlayOptions, type SessionWorld } from '../src/game/session';
import type { ChunkData, SiteInfo, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];
const SITE = { id: 'c1', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50, coreM: 300, radiusM: 600, walls: true, quarters: [], places: [], cultureIndex: 0, arena: { name: 'the Arena of Onson', lon: 10, lat: 50 } } as SiteInfo;

function session(): PlaySession {
  const restore = readSave(fixture);
  const world: SessionWorld = {
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people: [], radius: 96 }),
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
  };
  const o: PlayOptions = { site: { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite, tile: [X, Y], sites: [{ id: 'c1', name: 'Onson', tier: 'city', x: (X + 0.5) * TILE_M, y: -(Y + 0.5) * TILE_M, radiusM: 400 }], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world, { openCity: async () => {}, toTitle() {} }, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let cy = cy0 - 2; cy <= cy0 + 2; cy++) for (let cx = cx0 - 2; cx <= cx0 + 2; cx++) {
    s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('sand')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [], ms: 0 } as ChunkData);
  }
  s.game.z = null;
  s.state.mode = 'local';
  s.game.ambient = { light: 1, range: 30 };
  s.field.stepMs = 0;
  return s;
}
const money = (s: PlaySession) => s.player!.need(Inventory).money();
/** The first fight day (grand or not) from a day on, at two in the afternoon. */
const toGames = (s: PlaySession, grand: boolean | null, from = Arenas.dayOf(s.game.time) + 1) => {
  for (let d = from; d < from + 200; d++) {
    const on = s.arenas.gamesOn('c1', d);
    if (on.games && (grand === null || on.grand === grand)) {
      s.game.time = d * 86400 + 14 * 3600;
      return d;
    }
  }
  return -1;
};

console.log('the gladiators and the games');
{
  const s = session(), a = s.arenas;
  const roster = a.roster(SITE);
  const ranks = roster.map((x) => a.rankOf(SITE, x));
  ok(roster.length === 12 && ranks[0] === 'champion' && ranks.includes('tyro') && ranks.includes('fighter') && ranks.includes('veteran'), `twelve gladiators, a champion among them: ${roster.slice(0, 3).map((x) => `${x.name} (${a.rankOf(SITE, x)}, ${x.style}, ${x.wins}-${x.losses})`).join('; ')}`);
  const again = session().arenas.roster(SITE);
  ok(again.map((x) => x.name).join() === roster.map((x) => x.name).join(), 'the same gladiators in the same world');
  let games = 0, grand = 0;
  for (let d = 0; d < 280; d++) {
    const on = a.gamesOn('c1', d);
    if (on.games) games++;
    if (on.grand) grand++;
  }
  ok(games === 40 && grand === 10, `a fight day a week (${games} in 40 weeks), the grand games every fourth (${grand})`);
  toGames(s, false);
  s.game.time -= 2 * 3600;
  const card = a.card(SITE);
  ok(card.length === 3 && card.every((b) => !b.result) && new Set(card.flatMap((b) => [b.a, b.b])).size === 6, `a fight day's card: three bouts (${card.map((b) => `${a.sideName(SITE, b.a)} v ${a.sideName(SITE, b.b)}`).join('; ')})`);
  toGames(s, true);
  s.game.time -= 2 * 3600;
  const gc = a.card(SITE);
  ok(gc.length === 7 && gc.some((b) => b.death) && gc.some((b) => b.b.startsWith('beast:')), `the grand games: five bouts, a beast fight and a bout to the death (${gc.length})`);
  ok(pWin(60, 40) > 0.9 && pWin(40, 40) === 0.5 && oddsFor(0.5) === 1.8 && oddsFor(0.9) === 1.05, `odds by rating, the house keeping a tenth (even: ${oddsFor(0.5)}; a favourite: ${oddsFor(0.9)})`);
}

console.log('\nbetting');
{
  const s = session(), a = s.arenas;
  toGames(s, false);
  s.game.time = Arenas.dayOf(s.game.time) * 86400 + 12 * 3600;
  s.player!.need(Inventory).d.items.push({ ...makeItem('coins', { qty: 500 }), loc: { at: 'pack' } } as never);
  let won = 0, lost = 0;
  for (let i = 0; i < 3; i++) {
    const b = a.card(SITE)[i], o = a.odds(SITE, b), before = money(s);
    ok(a.bet(SITE, i, 'a', 50) === null && money(s) === before - 50, `a bet of 50 on ${a.sideName(SITE, b.a)} at ${o.a}`);
    const lines = a.watch(SITE);
    const r = a.card(SITE)[i].result!;
    if (r.winner === 'a') won++;
    else lost++;
    const paid = money(s) - (before - 50);
    ok(r.winner === 'a' ? paid === Math.round(50 * o.a) && lines.some((l) => /Your bet pays/.test(l)) : paid === 0 && lines.some((l) => /is lost/.test(l)), `watched: ${lines.join(' ')}`);
  }
  ok(a.bet(SITE, 0, 'b', 10) !== null && a.nextBout(SITE) === -1, 'no bet on a bout fought; the games over for the day');
  void won;
  void lost;
}

console.log('\nthe games fought while away');
{
  const s = session(), a = s.arenas;
  const all = () => {
    a.roster(SITE);
    return (a.export().arenas!.c1 as unknown as { glads: { wins: number; losses: number }[] }).glads.reduce((t, x) => t + x.wins + x.losses, 0);
  };
  const before = all();
  s.game.time += 120 * 86400;
  const after = all();
  ok(after > before + 80 && a.roster(SITE).length === 12, `four months of games fought, the records grown (${before} bouts to ${after}); ${a.roster(SITE).length} on the board`);
}

console.log('\nthe wanderer on the sand');
{
  const s = session(), a = s.arenas;
  s.game.time = Arenas.dayOf(s.game.time) * 86400;
  while (a.gamesOn('c1', Arenas.dayOf(s.game.time)).games) s.game.time += 86400;
  const no = a.offer(SITE);
  ok('why' in no && /next games are in/.test(no.why), `no bout but on a fight day (${'why' in no ? no.why : ''})`);
  toGames(s, false);
  const o = a.offer(SITE);
  ok(!('why' in o) && o.rank === 'tyro' && o.prize === PRIZE.tyro, `on a fight day, set against a tyro for ${'why' in o ? '' : o.prize}`);
  const before = money(s);
  ok(await a.goOut(SITE, false, { here: true }), 'out onto the sand');
  const foe = [...s.people.everyone()].find((r) => r.p.id.startsWith('arena:'))!;
  ok(!!foe && foe.fight?.intent === 'bout' && folkSkills(foe).weapon === foe.p.skill && folkFight(foe, 'bout').blows[0]?.name !== 'fist', `the other armed, as good as their record, fighting a bout (${foe?.p.name}, ${foe?.p.trade}, skill ${foe?.p.skill}, ${folkFight(foe, 'bout').blows[0]?.name})`);
  ok('why' in a.offer(SITE), 'one bout at a time');
  foe.fight = null;
  foe.plight = 'yielded';
  a.run();
  ok(money(s) - before === PRIZE.tyro && a.mine(SITE).wins === 1 && !a.fighting, `the other yields: the prize paid (${money(s) - before}), a win on the wanderer's record`);
  ok('why' in a.offer(SITE) && /fought today/.test((a.offer(SITE) as { why: string }).why), 'once a day');
  // A second win makes a fighter; a loss when the wanderer yields.
  toGames(s, false);
  await a.goOut(SITE, false, { here: true });
  const f2 = [...s.people.everyone()].find((r) => r.p.id.startsWith('arena:') && r.fight)!;
  f2.fight = null;
  f2.plight = 'down';
  a.run();
  ok(a.mine(SITE).rank === 'fighter', `two wins: a fighter now (${a.mine(SITE).rank})`);
  toGames(s, false);
  await a.goOut(SITE, false, { here: true });
  s.state.yielded = true;
  a.run();
  ok(a.mine(SITE).losses === 1 && !s.state.yielded && !a.fighting, 'yielding: the bout lost, and over');
  // To the death, at the grand games: the kill is no crime.
  toGames(s, true);
  const d = a.offer(SITE, true);
  ok(!('why' in d) && d.prize === a.purse(SITE, 1500) && d.prize >= 1500, `at the grand games, a fighter may fight to the death (${'why' in d ? d.why : `against ${d.foe.name}`})`);
  const crimes = s.law.export();
  await a.goOut(SITE, true, { here: true });
  const f3 = [...s.people.everyone()].find((r) => r.p.id.startsWith('arena:') && r.fight)!;
  ok(f3.p.toDeath === true && a.sanctioned(f3), 'the other fights to the death, and may be killed');
  f3.harmedBy = 'player';
  s.justice.personDied(f3, null);
  const m0 = money(s);
  a.run();
  ok(money(s) - m0 === ('why' in d ? 1500 : d.prize) && JSON.stringify(s.law.export().records) === JSON.stringify(crimes.records) && a.mine(SITE).kills === 1, `killed in the bout to the death: no murder, the prize paid (${money(s) - m0})`);
  // Kept in the save.
  const t = new Arenas(s);
  t.import(JSON.parse(JSON.stringify(a.export())));
  ok(t.mine(SITE).wins === a.mine(SITE).wins && t.roster(SITE).length === a.roster(SITE).length, 'the records kept in the save');
}

console.log(failures ? `\n${failures} failed` : '\nall arena tests passed');
process.exit(failures ? 1 : 0);
