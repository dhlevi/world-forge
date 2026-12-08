/**
 * The seedier side (backlog N5; worker/vice.ts, game/vice.ts, game/dice-table.ts, rules/dice.ts):
 * the dice and their hands; luck tilting a die thrown again; where the houses stand; shown only where
 * the game includes them; a table of Three Bones that keeps its coin straight; palming a die and
 * being caught; a cheat seen and called out; credit, a debt growing late and told to the watch; men
 * come to collect it; company, its wording by the wanderer's tastes; raids; and the save.
 * npx tsx apps/game/scripts/vice-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mulberry32 } from '@worldforge/core/gen/rng';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import type { Settlement } from '@worldforge/core/gen/settlements';
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import type { PlanFeature } from '@worldforge/core/towns/plan';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Mood, Skills, Traits } from '../src/actors/components';
import { Inventory } from '../src/actors/items/inventory';
import { bestFace, compareHands, handOf, luckyRethrow, strength, type Throw } from '../src/rules/dice';
import { DiceTable } from '../src/game/dice-table';
import { checkSave } from '../src/game/migrate';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import { DUE_DAYS, TOLD_DAYS } from '../src/game/vice';
import { viceOf } from '../src/worker/vice';
import type { ChunkData, SiteInfo, SitePlace, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

console.log('the dice');
{
  const order: Throw[] = [[1, 2, 4], [6, 5, 3], [2, 2, 1], [6, 6, 5], [1, 2, 3], [4, 5, 6], [1, 1, 1], [6, 6, 6]];
  ok(order.every((t, i) => i === 0 || compareHands(handOf(t), handOf(order[i - 1])) > 0), `hands rank: ${order.map((t) => handOf(t).words).join(' < ')}`);
  ok(compareHands(handOf([3, 1, 2]), handOf([2, 3, 1])) === 0, 'the order of the dice does not matter');
  ok(strength(handOf([6, 6, 6])) > 0.99 && strength(handOf([1, 2, 4])) < 0.02 && strength(handOf([5, 5, 2])) > strength(handOf([4, 4, 6])), 'a hand\'s strength follows its rank');
  ok(handOf(bestFace([6, 6, 2], 2)).words === 'three sixes, the king', 'the best face for a palmed die makes the best hand');
  const r = mulberry32(7);
  let lucky = 0, unlucky = 0;
  for (let i = 0; i < 3000; i++) {
    const t: Throw = [5, 5, 1];
    lucky += strength(handOf(luckyRethrow(t, 2, 90, r)));
    unlucky += strength(handOf(luckyRethrow(t, 2, 10, r)));
  }
  ok(lucky > unlucky * 1.02, `luck tilts a die thrown again (lucky ${(lucky / 3000).toFixed(2)}, unlucky ${(unlucky / 3000).toFixed(2)})`);
}

console.log('\nwhere the houses stand');
const fakeTown = (pop: number, crime?: number) => {
  const sq = (x: number, y: number, ctx: string): PlanFeature => ({ type: 'Feature', properties: { kind: 'building', ctx }, geometry: { type: 'Polygon', coordinates: [[[x, y], [x + 0.0002, y], [x + 0.0002, y + 0.0002], [x, y + 0.0002], [x, y]]] } } as unknown as PlanFeature);
  const feats = Array.from({ length: 80 }, (_, i) => sq(10 + (i % 10) * 0.001, 50 + Math.floor(i / 10) * 0.001, i % 3 === 0 ? 'slum' : i % 3 === 1 ? 'ward' : 'rich'));
  const places: SitePlace[] = [0, 1, 2, 3].map((i) => ({ id: `t/p${i}`, kind: i < 3 ? 'tavern' : 'inn', name: `Tavern ${i}`, lon: 10.02 + i * 0.001, lat: 50.02, quarter: '', about: '' }));
  const s = { id: 't', tier: pop > 20000 ? 'city' : 'town', population: pop, lon: 10, lat: 50 } as unknown as Settlement;
  void crime;
  return { v: viceOf({} as GeneratedWorld, s, feats, places), places };
};
{
  const big = fakeTown(40000), small = fakeTown(1500);
  ok(!!big.v && big.v.houses.length >= 2 && big.v.houses.every((h) => h.kind === 'den' && (h.role === 'gaming' || h.role === 'bawdy')), `a city has gaming dens and bawdy houses (${big.v?.houses.map((h) => h.name).join(', ')})`);
  ok(!!small.v && small.v.houses.length === 0, 'a small town has none of its own');
  ok(JSON.stringify(fakeTown(40000).v) === JSON.stringify(big.v), 'the same every time');
  ok(Object.values(big.v!.at).some((k) => k.includes('dice')), 'some taverns keep dice in a back room');
  const village = viceOf({} as GeneratedWorld, { id: 'v', tier: 'village', population: 200, lon: 0, lat: 0 } as unknown as Settlement, [], []);
  ok(village === undefined, 'a village has no seedier side');
}

// ---- In play ------------------------------------------------------------------------------------------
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
const startSite = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;
async function play(restore = readSave(fixture)): Promise<PlaySession> {
  const o: PlayOptions = { site: startSite, tile: [restore.player.x, restore.player.y], sites: [], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world(), host, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let cy = cy0 - 1; cy <= cy0 + 1; cy++) for (let cx = cx0 - 1; cx <= cx0 + 1; cx++) {
    s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [], ms: 0 } as ChunkData);
  }
  s.game.z = null;
  s.advance(1);
  s.advance(1);
  return s;
}
const tavern: SitePlace = { id: 'c9/p1', kind: 'tavern', name: 'The Plough', lon: 10, lat: 50, quarter: '', about: '' };
const den: SitePlace = { id: 'c9/v0', kind: 'den', role: 'gaming', name: 'The Lucky Bones', lon: 10.001, lat: 50, quarter: '', about: '' };
const bawdy: SitePlace = { id: 'c9/v1', kind: 'den', role: 'bawdy', name: 'The Red Lamp', lon: 10.002, lat: 50, quarter: '', about: '' };
const site: SiteInfo = {
  id: 'c9', name: 'Harrowby', tier: 'city', population: 30000, lon: 10, lat: 50, coreM: 300, radiusM: 900, walls: true, quarters: [], places: [tavern], cultureIndex: 0,
  vice: { crime: 55, prosperity: 50, watch: 3, at: { [tavern.id]: ['dice', 'company'] }, houses: [den, bawdy] },
};

console.log('\nshown only where the game includes it');
{
  const s = await play();
  ok(!s.state.content.seedy && s.vice.places(site).length === 1 && s.vice.offers(site, tavern).length === 0 && s.vice.credit(den) === 0, 'left out by default: no houses, no dice, no credit');
  s.state.content.seedy = true;
  ok(s.vice.places(site).length === 3 && s.vice.view(site).places.some((p) => p.kind === 'den'), 'included: the houses join the town\'s places');
  ok(s.vice.offers(site, tavern).join() === 'dice,company' && s.vice.offers(site, den).join() === 'dice' && s.vice.offers(site, bawdy).join() === 'company', 'and the tavern\'s back room, the den and the house offer theirs');
}

console.log('\nat the table');
{
  const s = await play();
  s.state.content.seedy = true;
  const inv = s.player!.need(Inventory);
  inv.earn(500);
  const before = inv.money();
  const t = new DiceTable(s, site, tavern);
  ok(t.stakes().join() === '1,3' && t.seats.length === 3, `a tavern's back room plays for 1 or 3 copper, with ${t.seats.map((x) => x.name).join(', ')}`);
  for (let i = 0; i < 40 && t.phase !== 'over'; i++) {
    t.play(3);
    if (t.phase === 'throw') t.move(i % 3 === 0 ? 'raise' : 'hold');
    if (t.phase === 'answer') t.move(i % 2 ? 'call' : 'fold');
  }
  ok(inv.money() - before === t.net, `forty rounds, and the coin is kept straight (${t.net >= 0 ? 'won' : 'lost'} ${Math.abs(t.net)})`);
  ok(t.lines.some((l) => /The cups come up/.test(l)) && t.lines.some((l) => /takes? the pot|share the pot/.test(l)), 'the cups come up and the pot is taken');
  ok(t.moves().some((m) => m.id === 'next') || t.phase === 'over', 'after a round, another can be played');
  ok(s.now() > start.time, 'and the rounds take time');

  // Luck: spent trusting to it, and drifting back.
  const tr = s.player!.need(Traits);
  tr.d.luck = 50;
  tr.d.luckRest = 50;
  const lt = new DiceTable(s, site, tavern);
  lt.play(1);
  if (lt.phase === 'throw') lt.move('luck');
  ok(tr.d.luck < 50 && !!lt.moves().find((m) => m.id === 'luck')?.why, `trusting to luck spends it (${tr.d.luck}), once a round`);
  s.advance(3 * 86400);
  ok(s.vice.luck() === 50, 'and it comes back in a few days');
}

console.log('\npalming a die, and cheats');
{
  const s = await play();
  s.state.content.seedy = true;
  const sk = s.player!.need(Skills);
  s.player!.need(Inventory).earn(500);
  sk.d.levels.sleight = 95;
  let palmed = 0, caughtAt = 0;
  for (let i = 0; i < 20; i++) {
    const t = new DiceTable(s, site, tavern);
    t.play(1);
    if (t.phase !== 'throw') continue;
    t.move('palm');
    if ((t.phase as string) === 'over') caughtAt++;
    else if (t.lines.some((l) => /no one is the wiser/.test(l))) palmed++;
  }
  ok(palmed >= 12, `a deft hand palms a die unseen (${palmed} of 20; caught ${caughtAt})`);
  sk.d.levels.sleight = 0;
  let caught: DiceTable | null = null;
  for (let i = 0; i < 60 && !caught; i++) {
    const t = new DiceTable(s, site, den);
    t.play(2);
    if (t.phase !== 'throw') continue;
    t.move('palm');
    if ((t.phase as string) === 'over' && t.lines.some((l) => /Cheat!/.test(l))) caught = t;
  }
  ok(!!caught && s.vice.barredUntil(den.id) !== null, 'a clumsy hand is caught, thrown out and barred from the house');
  ok(s.player!.need(Mood).moodlets.some((m) => m.id === 'caught-cheating'), 'and feels it');

  // A cheat at the table, seen by one who knows the tricks, and called out.
  sk.d.levels.sleight = 95;
  let called = false;
  for (let i = 0; i < 40 && !called; i++) {
    const t = new DiceTable(s, site, tavern);
    for (const x of t.seats) x.cheat = 1;
    t.play(1);
    if (t.phase === 'throw' && t.seen?.real) {
      const purse = s.player!.need(Inventory).money(), pot = t.pot;
      t.move('call-out');
      called = s.player!.need(Inventory).money() === purse + pot && t.seats.length === 2;
    }
  }
  ok(called, 'a cheat seen at the table is called out: thrown out, and the pot is the wanderer\'s');
}

console.log('\ncredit and debts');
{
  const s = await play();
  s.state.content.seedy = true;
  const inv = s.player!.need(Inventory);
  inv.pay(inv.money());
  ok(s.vice.credit(den) === 40 && s.vice.credit(tavern) === 0, 'a low den lends up to 40 copper; a tavern lends nothing');
  const t = new DiceTable(s, site, den);
  ok(t.canStake(10) && t.play(10), 'a stake played on credit');
  if (t.phase === 'throw') t.move('fold');
  const d = s.vice.debtTo(den.id)!;
  ok(!!d && d.owed === 10 && Math.round((d.due - d.since) / 86400) === DUE_DAYS, `a debt of ${d?.owed} copper to the house, due in a week`);
  s.game.time = d.due + 3600;
  ok(s.vice.debtTo(den.id)!.owed === 12 && s.vice.credit(den) === 0, 'late, it grows by a fifth, and the house lends no more');
  ok(!!s.vice.overdueIn(site.id), 'it is overdue in its town (for the men who collect)');
  s.game.time = d.due + TOLD_DAYS * 86400 + 60;
  s.vice.owed();
  ok(s.law.unserved(site.id).some((c) => c.kind === 'debt'), 'three weeks late, the house tells the watch');
  inv.earn(100);
  const left = s.vice.debtTo(den.id)!.owed;
  ok(s.vice.pay(den.id) === left && !s.vice.debtTo(den.id), `paid (${left}), it is struck from the book`);
  s.state.content.seedy = false;
  ok(s.vice.credit(den) === 0 && !s.vice.overdueIn(site.id), 'with the seedier side left out, no credit and no collectors');
}

console.log('\nmen come to collect');
{
  const s = await play();
  s.state.content.seedy = true;
  s.player!.need(Inventory).pay(s.player!.need(Inventory).money());
  const t = new DiceTable(s, site, den);
  t.play(10);
  if (t.phase === 'throw') t.move('fold');
  s.game.time = s.vice.debtTo(den.id)!.due + 60;
  s.game.hud.settlement = { id: site.id, name: site.name, tier: 'city' };
  ok(s.events.candidates('town').some(([k]) => k === 'collector'), 'an overdue debt brings collectors among what may happen in its town');
  const began = await s.events.begin('collector', 'town');
  s.game.hud.settlement = { id: site.id, name: site.name, tier: 'city' };
  const ev = s.events.list.find((e) => e.kind === 'collector');
  ok(began && !!ev && ev.people.length === 2, 'two men of the house come up the street');
  const opts = ev ? s.events.optionsFor(ev.people[0].p.id) : [];
  ok(opts.some((o) => /Pay what you owe/.test(o.label)) && opts.some((o) => /more time/.test(o.label)), `they can be paid or asked for time (${opts.map((o) => o.label).join('; ')})`);
  s.player!.need(Inventory).earn(100);
  const said = ev ? s.events.choose(`ev:${ev.id}:settle`) : '';
  ok(!s.vice.debtTo(den.id) && /pleasure/i.test(said), `paid, they go: ${said}`);
}

console.log('\ncompany');
{
  const s = await play();
  s.state.content.seedy = true;
  const inv = s.player!.need(Inventory);
  inv.earn(500);
  const price = s.vice.companyPrice(bawdy, false);
  const before = inv.money();
  const lines = s.vice.company(site, bawdy, false) ?? [];
  ok(lines.length > 0 && (before - inv.money() >= price || lines.some((l) => /watch/i.test(l))), `an evening in company, paid for (${price} copper): ${lines[0]}`);
  ok(/behind the door|talk and wine|watch/.test(lines.join(' ')), 'told in a single discreet line');
  ok(s.player!.need(Mood).moodlets.some((m) => m.id === 'company') || lines.some((l) => /watch/i.test(l)), 'and the spirits lifted');
  ok(s.vice.companyPrice(bawdy, true) > price && s.vice.companyPrice({ ...bawdy, fine: true }, false) > price, 'a night costs more, and a fine house more again');
  const t = s.attraction.wandererTastes()!;
  const c = s.vice.companion();
  ok(t.drawnTo === 'none' ? c.talk : /a (wo)?man of the house/.test(c.word), `company by the wanderer's tastes (${t.drawnTo}: ${c.word})`);
  s.state.content.attraction = false;
  ok(s.vice.companion().word === 'a companion of the house', 'with attraction left out, a companion of the house');
}

console.log('\nraids');
{
  const s = await play();
  s.state.content.seedy = true;
  const strict: SiteInfo = { ...site, vice: { ...site.vice!, crime: 20, watch: 8 } }, lax: SiteInfo = { ...site, vice: { ...site.vice!, crime: 85, watch: 1 } };
  ok(s.vice.raidChance(strict, den, 3) > s.vice.raidChance(lax, den, 3) * 4, `the watch comes more where it is strict and crime low (${s.vice.raidChance(strict, den, 3).toFixed(3)} against ${s.vice.raidChance(lax, den, 3).toFixed(3)} in three hours)`);
  ok(s.vice.raidChance(site, den, 3) > s.vice.raidChance(site, tavern, 3), 'and more to a house of its own than a tavern\'s back room');
  const inv = s.player!.need(Inventory);
  inv.earn(200);
  s.player!.need(Skills).d.levels.sneak = 0;
  let fined: string[] = [];
  for (let i = 0; i < 10 && !fined.some((l) => /fined/.test(l)); i++) fined = s.vice.raid(site, den);
  ok(fined.some((l) => /fined/.test(l)) && s.law.standing(site.id, s.now()) < 0, `taken, a fine and the town's regard lowered: ${fined.slice(-1)[0]}`);
}

console.log('\nthe save');
{
  const s = await play();
  s.state.content.seedy = true;
  s.player!.need(Inventory).pay(s.player!.need(Inventory).money());
  const t = new DiceTable(s, site, den);
  t.play(5);
  if (t.phase === 'throw') t.move('fold');
  s.vice.bar(tavern.id, 3);
  const snap = JSON.parse(JSON.stringify(s.snapshot()));
  ok(snap.vice?.debts?.length === 1 && snap.vice.barred[tavern.id] > 0, 'debts and barrings are saved');
  ok(checkSave(snap).length === 0, 'and the save checks out');
  ok(checkSave({ ...snap, vice: { debts: [{ placeId: 1 }], barred: {} } }).length > 0, 'a damaged debt is refused');
  const again = await play(readSave(JSON.stringify(snap)));
  ok(again.vice.debtTo(den.id)?.owed === 5 && again.vice.barredUntil(tavern.id) !== null, 'and come back with the game');
}

console.log(failures ? `\n${failures} failure(s)` : '\nAll seedier-side checks passed.');
process.exit(failures ? 1 : 0);
