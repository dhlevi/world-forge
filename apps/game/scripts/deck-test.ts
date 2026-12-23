/**
 * The deck (docs/design/water.md, W6b; game/water/deck.ts, boarding.ts; rules/ship.ts): a ship under sail walked about as a
 * place, those aboard and their days, the voyage going on meanwhile, pirates fought at the rail, a fall overboard, and
 * leaving it, landing, and a game loaded on it.
 */
import { OBJECT_TILES, GROUND_TILES } from '@worldforge/core/local/tiles';
import { Skills } from '../src/actors/components/index';
import { Health } from '../src/actors/health';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { exportParts } from '../src/game/session-parts';
import { checkSave } from '../src/game/migrate';
import type { PlaySession } from '../src/game/session';
import type { VoyageData } from '../src/game/water/voyages';
import type { PlacedPerson } from '../src/worker/protocol';
import { CREW, OBJ, PLANS, shipName, type ShipKind } from '../src/rules/ship';
import { findPath } from '../src/world/paths';
import { finish, flatSession, FX as CX, FY, logText, ok, person } from './harness';

const FX = CX + 40, DAY = 86400;
const obj = (s: PlaySession, x: number, y: number, z: number | null = null) => OBJECT_TILES[s.map.objectAt(x, y, z)]?.name;
const voyage = (s: PlaySession, o: Partial<VoyageData> = {}): VoyageData => {
  const [lon, lat] = s.travel.party();
  const v: VoyageData = { from: 'A', fromName: 'Onson', to: 'C', toName: 'Farport', kind: 'ship', cls: 'cabin', km: 420, done: 5, hours: 72, base: 72, moved: 5, hold: 0, leg: 5, a: [lon, lat], b: [lon + 5, lat], path: [[lon, lat], [lon + 5, lat]], cum: [0, 356], pay: 0, event: null, seed: 4242, stops: [], ...o };
  s.voyages.v = v;
  return v;
};
const start = async (o: Partial<VoyageData> = {}, people: PlacedPerson[] = [], hour = 10) => {
  let windows = 0;
  const s = await flatSession({ at: [FX, FY], people, host: { openCity: async () => {}, toTitle() {}, mercy() {}, voyage: () => void windows++ } });
  s.game.time = (Math.floor(s.game.time / DAY) + 1) * DAY + hour * 3600;
  const sk = s.player!.get(Skills)!, was = sk.effective.bind(sk);
  sk.effective = (id: string) => (id === 'leadership' ? 60 : was(id));
  for (const p of people) s.company.choose(s.people.person(p.id)!, 'party:ask', 90);
  s.advance(1);
  return { s, v: voyage(s, o), windows: () => windows, g: s.game };
};

// The plans.
for (const k of Object.keys(PLANS) as ShipKind[]) {
  const p = PLANS[k], at = (rows: string[], x: number, y: number) => rows[y]?.[x] ?? ' ';
  let leaks = 0;
  for (const rows of [p.deck, p.below ?? []]) rows.forEach((r, y) => [...r].forEach((c, x) => {
    if (!' =#'.includes(c)) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (at(rows, x + dx, y + dy) === ' ') leaks++;
  }));
  ok(!leaks && at(p.deck, ...p.start) === '.' && Object.values(OBJ).every((n) => OBJECT_TILES.some((o) => o.name === n)), `the ${k}: railed all about`);
}
ok(/^the \w+ \w+$/.test(shipName(7)) && shipName(7) === shipName(7), `each ship has a name: ${shipName(7)}`);

// Up on deck.
{
  const { s, v, g, windows } = await start(), [lon] = s.travel.party();
  ok(await s.deck.enter() && s.deck.on && s.state.mode === 'local', 'up on deck');
  s.advance(1);
  const d = v.deck!, on = d.on!, here = [...s.people.all()];
  ok(g.px === on.ox + PLANS.ship.start[0] && GROUND_TILES[s.map.groundAt(g.px, g.py, null)].name === 'planks' && GROUND_TILES[s.map.groundAt(g.px, g.py - 20, null)].name === 'water_deep' && s.map.waterAt(g.px, g.py - 20) === 'salt', 'planks underfoot, and the sea all about');
  ok(/The deck of the/.test(g.hud.place), `(${g.hud.place})`);
  ok(d.folk.length >= CREW.ship.length + 2 && here.length === d.folk.length, `${d.folk.length} aboard, each somewhere`);
  ok(here.some((r) => r.z !== null) && here.filter((r) => r.z === null).length >= 4, 'some on deck and some below');
  const bad = here.filter((r) => !s.map.passableAt(r.x, r.y, r.z));
  ok(!bad.length, `nobody in the water or a wall${bad.map((r) => ` ${r.p.trade} ${r.x - on.ox},${r.y - on.oy},${r.z}`).join('')}`);
  const cut = here.filter((r) => !findPath(s.map as never, { x: g.px, y: g.py, z: null }, { x: r.x, y: r.y, z: r.z }, 6000) && !(r.x === g.px && r.y === g.py));
  ok(!cut.length, `every one of them can be walked to${cut.map((r) => ` ${r.p.trade}`).join('')}`);
  // Below.
  g.px = on.ox + 13;
  g.py = on.oy + 3;
  ok(obj(s, g.px, g.py) === 'ladder_down' && g.climbStairs(false) && g.z === 0 && s.indoors() && !s.belowLand(), 'down the hatch, and under cover, but not under the earth');
  s.advance(1);
  ok(/hold/.test(g.hud.place), `(${g.hud.place})`);
  ok(g.climbStairs(true) && g.z === null, 'and up again');
  // Talk.
  const who = (role: string) => here.find((r) => d.roles[r.p.id] === role)!;
  const pax = who('passenger'), cook = who('cook'), mate = who('mate');
  ok(s.deck.options(pax)[0].id === 'deck:why' && /./.test(s.deck.choose(pax, 'deck:why')) && !/\{/.test(d.why[pax.p.id]), `a passenger's story: "${d.why[pax.p.id]}"`);
  ok(/Farport/.test(s.deck.choose(mate, 'deck:way')), `"${s.deck.choose(mate, 'deck:way')}"`);
  ok(s.deck.choose(mate, 'deck:talk').length > 10 && s.deck.options(cook).some((o) => o.id === 'deck:bowl'), 'the talk aboard, and a bowl from the cook');
  const done0 = v.done;
  s.deck.choose(mate, 'deck:hand');
  ok(v.done === done0 + 1 && !!s.deck.options(mate).find((o) => o.id === 'deck:hand')!.why, 'an hour at the ropes, and the ship an hour on');
  // The voyage goes on.
  g.ground.put(on.ox + 5, on.oy + 7, [makeItem('torch')]);
  const [x, y] = [g.px, g.py];
  for (let i = 0; i < 10 && !v.event; i++) s.advance(3600);
  ok(v.done >= done0 + 8 && v.moved! > 10 && g.px === x && g.py === y, `the ship makes way under one's feet (${v.done} hours)`);
  ok(/bell goes/.test(logText(s)), 'the bell goes for meals');
  const night = [...s.people.all()].filter((r) => r.where === 'asleep').length;
  s.advance(3600 * 5);
  const abed = () => [...s.people.all()].filter((r) => r.where === 'asleep').length;
  ok(night >= 0 && abed() >= 6 && abed() < here.length - 1, `by night they sleep, turn about (${abed()} of ${here.length}, at ${Math.floor((g.time % DAY) / 3600)})`);
  // (Another day aboard: up and about again.)
  v.event = null;
  v.hours = 400;
  while (Math.floor((g.time % DAY) / 3600) !== 10) {
    v.event = null;
    s.advance(1800);
  }
  s.advance(60);
  ok(abed() <= 5 && [...s.people.all()].filter((r) => r.z === null).length >= 5 && s.people.person(cook.p.id)!.where !== 'asleep', `and in the morning are up and about (${abed()} asleep)`);
  v.event = null;
  s.toTravel();
  ok(!s.deck.on && (s.state.mode as string) === 'travel' && windows() >= 1 && s.travel.party()[0] > lon && !s.map.loaded(on.ox, on.oy), 'T: back to the voyage, farther along, and the sea as it was');
  ok(v.deck!.left?.length === 1 && !g.ground.hasAt(on.ox + 5, on.oy + 7, null), 'what was left aboard kept with the ship');
  const names = v.deck!.folk.map((p) => p.name).join();
  await s.deck.enter();
  const on2 = v.deck!.on!;
  ok(v.deck!.folk.map((p) => p.name).join() === names && g.ground.hasAt(on2.ox + 5, on2.oy + 7, null), 'on deck again: the same people, and the thing where it was left');
  s.advance(1);
  // Overboard.
  g.px = on2.ox + 10;
  g.py = on2.oy - 5;
  s.advance(1);
  s.advance(30);
  ok(g.px === on2.ox + PLANS.ship.start[0] && /haul you up/.test(logText(s)), 'over the side, a line, and back aboard');
  // Saved on deck, loaded in the window.
  const save = JSON.parse(JSON.stringify(s.snapshot()));
  checkSave(save);
  ok(!!exportParts(s).voyage?.deck?.on && save.scene.folk.length === v.deck!.folk.length, 'all aboard are in the save');
  const t = await flatSession({ save, at: [g.px, g.py] }), was = [...s.people.all()].map((r) => `${r.p.id}@${r.x},${r.y},${r.z}`).sort().join(' ');
  ok(t.deck.on && t.state.mode === 'local' && GROUND_TILES[t.map.groundAt(t.game.px, t.game.py, null)].name === 'planks', 'loaded, still on deck');
  ok([...t.people.all()].length === d.folk.length && [...t.people.all()].every((r) => t.map.passableAt(r.x, r.y, r.z)) && was.length > 0, 'with everyone aboard');
  const h0 = t.voyages.v!.done;
  t.voyages.v!.event = null;
  t.advance(3700);
  ok(t.voyages.v!.done > h0 && t.deck.leave() === null && !t.deck.on, 'and the voyage goes on from there');
  t.dispose();
  s.dispose();
}
// What comes up is answered in the window.
{
  const { s, v, windows } = await start({ leg: 20, done: 20, moved: 20 });
  await s.deck.enter();
  for (let i = 0; i < 80 && !v.event && v.done < v.hours; i++) s.advance(3600);
  await new Promise((r) => setTimeout(r, 5));
  ok((!!v.event || v.done >= v.hours) && windows() === 1, `something comes up, and the window opens on it (${v.event?.kind ?? 'landed'})`);
  const at = v.done;
  s.advance(7200);
  ok(v.done === at, 'and the ship waits on the answer');
  s.dispose();
}
// The other boats, and one's company.
for (const kind of ['river', 'ferry'] as const) {
  const { s, v } = await start({ kind }, [person('p0', 'hunter', [FX + 1, FY + 1])]);
  await s.deck.enter();
  s.advance(1);
  s.advance(1);
  const here = [...s.people.all()], p0 = s.people.person('p0');
  ok(here.every((r) => s.map.passableAt(r.x, r.y, r.z)) && here.length === v.deck!.folk.length + 1 && !!p0?.present, `the ${kind}: ${v.deck!.folk.length} aboard, and one's own company`);
  s.dispose();
}
// Pirates.
const fight = async (o: { strong: boolean }) => {
  const r = await start({ event: { kind: 'pirates', text: 'Pirates.', options: [] } }, [person('p0', 'sellsword', [FX + 1, FY + 1], { skill: 60, traits: ['Brave'] })]), { s, v } = r;
  s.voyages.answer('fight');
  ok(!!v.board && !v.board.laid, 'stood up to');
  await s.deck.board();
  const b = v.board!, on = v.deck!.on!;
  ok(b.laid === true && b.foes.length >= 3 && s.deck.boarding.fighting && obj(s, on.ox + 12, on.oy) === 'none', `${b.foes.length} come over the rail`);
  s.advance(1);
  ok([...s.people.all()].filter((x) => x.fight && v.deck!.roles[x.p.id]).length >= 3, 'the crew stand to it');
  ok(!!s.deck.leave() && s.deck.on, 'and there is no leaving');
  if (o.strong) for (const id of b.foes) s.people.person(id)!.actor.get(Health)!.d.blood = 0.5;
  return { ...r, b, on };
};
{
  const { s, v, b, on } = await fight({ strong: true });
  b.stood = true;
  const coin = s.player!.get(Inventory)!.money();
  for (const id of b.foes) s.justice.personDied(s.people.person(id)!, null);
  s.advance(1);
  ok(!!b.over && s.player!.get(Inventory)!.money() > coin && /last of the pirates/.test(logText(s)), 'the last of them down: the master pays');
  s.advance(300);
  ok(!v.board && obj(s, on.ox + 12, on.oy) === 'ship_rail' && GROUND_TILES[s.map.groundAt(on.ox + 12, on.oy - 2, null)].name === 'water_deep', 'their boat cut loose, the rail mended');
  ok(s.deck.leave() === null && !s.deck.on, 'and the voyage goes on');
  s.dispose();
}
{
  const { s, v } = await fight({ strong: false });
  s.state.yielded = true;
  s.advance(1);
  ok(!v.board && /They have the ship/.test(logText(s)), 'yielded: the ship is plundered, and they go');
  s.dispose();
}
// A fight left to itself comes to an end.
{
  const { s, v, b } = await fight({ strong: false });
  let n = 0;
  for (; n < 900 && !b.over && !s.state.dead; n++) s.advance(2);
  ok(!!b.over || !!s.state.dead || !v.board, `left to itself it is over in ${n * 2} seconds (${logText(s).match(/The last of the pirates[^.]*\.|They have the ship/)?.[0] ?? 'dead'})`);
  s.dispose();
}
// Killed at sea, the company by.
{
  const { s, v } = await start({}, [person('p0', 'hunter', [FX + 1, FY + 1])]);
  await s.deck.enter();
  s.advance(1);
  s.advance(1);
  const [lon, lat] = v.b, t = { id: 'C', name: 'Farport', tier: 'town', lon, lat, places: [{ id: 't', name: 'the House of Tides', kind: 'temple', lon, lat }] };
  s.world.site = (async () => ({ site: t, gates: [] })) as never;
  s.world.sitesNear = (async () => [{ id: 'C', name: 'Farport', tier: 'town', x: 0, y: 0, radiusM: 400 }]) as never;
  s.health()!.d.dead = { cause: 'a cutlass', at: s.game.time } as never;
  s.body.die();
  await s.company.fate.carrying;
  ok(!s.state.dead && !s.voyages.v && !s.deck.on && /House of Tides in Farport/.test(logText(s)), 'killed at sea with a friend by: carried on from the port she was bound for');
  s.dispose();
}
finish('deck');
