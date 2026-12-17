/**
 * The smaller leftovers of 17 December 2026 (docs/backlog.md): townsfolk in drink (game/tipplers.ts);
 * the underworld's poisoned blades (world/belongings.ts); a worked-out stope's roof coming down
 * (game/mining.ts); quarrying bare rock (game/crafting.ts); the elves' mithril (game/mithril.ts); and
 * shellfish, pearls and coral (game/diving.ts).
 * npx tsx apps/game/scripts/smalls-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G, O, OBJECT_TILES, GROUND_TILES } from '@worldforge/core/local/tiles';
import { mulberry32 } from '@worldforge/core/gen/rng';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Skills } from '../src/actors/components';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import { drinkLooks, drinkMods, inDrink } from '../src/game/tipplers';
import { belongingsOf } from '../src/world/belongings';
import { elvenKeeper, mithrilWares } from '../src/game/mithril';
import { Diving } from '../src/game/diving';
import type { PlacedPerson, StartSite } from '../src/worker/protocol';
import type { Resident } from '../src/world/population';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];
const local = (x: number, y: number) => (y - Math.floor(y / CHUNK) * CHUNK) * CHUNK + (x - Math.floor(x / CHUNK) * CHUNK);

/** A session on flat ground (by a function of the tile), with these objects laid. */
async function play(ground: (x: number, y: number) => string = () => 'rock', objects: [number, number, string][] = [], elev = 30): Promise<PlaySession> {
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
  const host = { openCity: async () => {}, toTitle() {}, mercy() {} } satisfies SessionHost;
  const site = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;
  const o: PlayOptions = { site, tile: [restore.player.x, restore.player.y], sites: [], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world, host, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let cy = cy0 - 2; cy <= cy0 + 2; cy++) for (let cx = cx0 - 2; cx <= cx0 + 2; cx++) {
    const gr = new Uint8Array(N), object = new Uint8Array(N);
    for (let ly = 0; ly < CHUNK; ly++) for (let lx = 0; lx < CHUNK; lx++) gr[ly * CHUNK + lx] = G(ground(cx * CHUNK + lx, cy * CHUNK + ly));
    for (const [x, y, nm] of objects) if (Math.floor(x / CHUNK) === cx && Math.floor(y / CHUNK) === cy) object[local(x, y)] = O(nm);
    s.map.add({ cx, cy, ground: gr, object, area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(elev), sites: [], roofs: [], layers: [] } as never);
  }
  s.game.z = null;
  s.state.mode = 'local';
  s.field.stepMs = 0;
  s.advance(1);
  s.game.ambient = { light: 1, range: 30 };
  s.game.refresh();
  (s.field as unknown as { danger: () => string | null }).danger = () => null;
  return s;
}
const skill = (s: PlaySession, id: string, n: number) => {
  s.player!.need(Skills).d.levels[id] = n;
};
const rolls = (s: PlaySession, n: number) => {
  s.player!.need(Skills).d100 = () => n;
};
/** A free tile beside the wanderer, and the one across from it. */
const free = (s: PlaySession): [number, number, number, number] => {
  const { px, py } = s.game;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (s.map.objectAt(px + dx, py + dy, null) === 0 && s.map.objectAt(px - dx, py - dy, null) === 0 && s.map.passable(px + dx, py + dy)) return [px + dx, py + dy, px - dx, py - dy];
  throw new Error('no free tile');
};
const lately = (s: PlaySession) => s.hud.log.slice(-3).map((l) => l.text).join(' | ');
const objAt = (s: PlaySession, x: number, y: number) => OBJECT_TILES[s.map.objectAt(x, y, null)].name;
const count = (s: PlaySession, f: (i: { def: string; stuff?: string }) => boolean) => s.player!.need(Inventory).d.items.filter(f).reduce((t, i) => t + i.qty, 0);

const person = (id: string, trade = 'farmer', kind = 'human', age = 30): PlacedPerson => {
  const at = { x: X, y: Y, z: null };
  return {
    id, name: `${id} Holt`, given: id, female: false, age, culture: 0, people: 'the folk', trade, role: 'head', traits: [], means: 'middling',
    household: `the household of ${id}`, homeId: `h-${id}`, ties: [], template: 'craft', day: 0,
    plan: [{ from: 0, to: 24, act: 'work', place: 'out', at }], home: at, at, facing: 's',
    look: { kind, skin: '#d8b090', hair: '#5a3a20', hairStyle: 'short', beard: 'none', cloth: ['#7a6a50', '#6a5a46', '#4e5a3e'] },
  } as PlacedPerson;
};
const resident = (p: PlacedPerson) => ({ p }) as unknown as Resident;

// ---- Townsfolk in drink ------------------------------------------------------------------------

{
  const day = 40 * 86400;
  const folk = Array.from({ length: 2000 }, (_, i) => resident(person(`p${i}`)));
  const at = (h: number) => folk.map((r) => inDrink(r, day + h * 3600));
  const noon = at(12), evening = at(21), late = at(23);
  ok(noon.every((d) => d === null), 'at noon no one is in drink');
  const share = evening.filter(Boolean).length / folk.length;
  ok(share > 0.17 && share < 0.27, `of an evening about a fifth of grown folk have been drinking (${(share * 100).toFixed(0)}%)`);
  ok(evening.every((d) => d !== 'drunk'), 'at nine, tipsy at most');
  const drunk = late.filter((d) => d === 'drunk').length / folk.length;
  ok(drunk > 0.06 && drunk < 0.14, `by eleven some are drunk (${(drunk * 100).toFixed(0)}%)`);
  ok(folk.every((r, i) => (evening[i] === null) === (late[i] === null)), 'the same ones all evening');
  ok(folk.every((r) => inDrink(r, day + 23 * 3600) === inDrink(r, day + 86400 + 1 * 3600)), 'past midnight, still the evening before');
  const watch = Array.from({ length: 300 }, (_, i) => resident(person(`w${i}`, 'watchman')));
  const kids = Array.from({ length: 300 }, (_, i) => resident(person(`c${i}`, 'farmer', 'human', 10)));
  ok([...watch, ...kids].every((r) => inDrink(r, day + 23 * 3600) === null), 'the watch and children are sober');
  ok(/drinking/.test(drinkLooks('tipsy', false) ?? '') && /she stands.*drunk/.test(drinkLooks('drunk', true) ?? '') && drinkLooks(null, false) === null, 'it shows on the card');
  const v = (d: Parameters<typeof drinkMods>[0], sk: string) => drinkMods(d, sk).reduce((t, m) => t + m.value, 0);
  ok(v('tipsy', 'persuasion') === 6 && v('drunk', 'deception') === 12 && v('drunk', 'trading') === -6 && v('tipsy', 'trading') === 0 && v(null, 'persuasion') === 0, 'easier to talk round, harder to bargain with when drunk');
}

// ---- Poisoned blades ---------------------------------------------------------------------------

{
  const coated = (trade: string, template: string, n: number) => {
    let c = 0, armed = 0;
    for (let i = 0; i < n; i++) {
      const inv = belongingsOf({ ...person(`${trade}${i}`, trade), template } as PlacedPerson, 'seed');
      if (inv.d.items.some((it) => it.coat)) c++;
      if (inv.d.items.some((it) => /knife|dagger|sword|axe|blade/.test(it.def))) armed++;
    }
    return { c, armed };
  };
  const cut = coated('cutthroat', 'craft', 200), farm = coated('farmer', 'craft', 200), band = coated('bandit', 'bandit', 400);
  ok(cut.c > 40 && cut.c <= cut.armed, `cutthroats' blades are often oiled with poison (${cut.c} of 200, ${cut.armed} armed)`);
  ok(farm.c === 0, 'a farmer\'s never');
  ok(band.c > 10 && band.c < 120, `a robber's now and then (${band.c} of 400)`);
  const one = Array.from({ length: 200 }, (_, i) => belongingsOf({ ...person(`cutthroat${i}`, 'cutthroat') } as PlacedPerson, 'seed')).flatMap((inv) => inv.d.items).find((it) => it.coat);
  ok(!!one && one.coat!.doses > 0 && one.coat!.effects.length > 0, `the coat is of a poison, with doses (${one?.coat?.name} on a ${one?.def})`);
  const coats = (id: string) => JSON.stringify(belongingsOf(person(id, 'cutthroat'), 'seed').d.items.map((i) => i.coat ?? null));
  ok(Array.from({ length: 20 }, (_, i) => `cutthroat${i}`).every((id) => coats(id) === coats(id)), 'the same each time');
}

// ---- A stope's roof comes down -----------------------------------------------------------------

{
  const s = await play();
  const mining = s.mining as unknown as { mayCollapse(x: number, y: number): void };
  skill(s, 'mining', 0);
  s.game.dice.random = () => 0.01;
  const [fx, fy, vx, vy] = free(s);
  mining.mayCollapse(vx, vy);
  ok(objAt(s, fx, fy) === 'rockfall', `the worked-out roof comes down behind the miner (${objAt(s, fx, fy)})`);
  ok(/gives way/.test(lately(s)), 'and they are told');
  ok(!s.map.passable(fx, fy), 'the fallen rock blocks the way');
  const clear = () => s.mining.actions(fx, fy).find((a) => a.id === 'mine:clear');
  ok(!!clear() && /pick or a shovel/.test(clear()!.why ?? ''), 'without a pick or shovel it cannot be dug through');
  s.player!.need(Inventory).stow(makeItem('shovel'));
  ok(!!clear() && !clear()!.why, 'a shovel will dig it');
  const t0 = s.game.time;
  await s.mining.act('mine:clear', fx, fy);
  ok(objAt(s, fx, fy) !== 'rockfall' && s.game.time - t0 >= 3600, `dug through in an hour or two (${objAt(s, fx, fy)}, ${((s.game.time - t0) / 3600).toFixed(1)} h)`);
  const s2 = await play();
  skill(s2, 'mining', 60);
  s2.game.dice.random = () => 0.1;
  const [gx, gy, wx, wy] = free(s2);
  (s2.mining as unknown as { mayCollapse(x: number, y: number): void }).mayCollapse(wx, wy);
  ok(objAt(s2, gx, gy) !== 'rockfall', 'a skilled miner is less often caught');
}

// ---- Quarrying bare rock -----------------------------------------------------------------------

{
  const s = await play();
  const [x, y] = free(s);
  const face = () => s.crafting.actions(x, y).find((a) => a.id === 'quarry:face');
  ok(!!face() && !!face()!.why, 'bare rock may be quarried, given the tools');
  s.player!.need(Inventory).stow(makeItem('pick'));
  ok(!!face() && !face()!.why, `with a pick (${face()?.label})`);
  skill(s, 'masonry', 60);
  rolls(s, 5);
  const t0 = s.game.time;
  await s.crafting.act('quarry:face', x, y);
  const blocks = count(s, (i) => /block/.test(i.def)) + s.game.map.objectAt(x, y, null);
  ok(blocks > 0, `blocks of stone come out of it (${lately(s)})`);
  ok(s.game.time - t0 >= 5 * 3600, `half a day's work (${((s.game.time - t0) / 3600).toFixed(1)} h)`);
  ok(GROUND_TILES[s.map.groundAt(x, y, null)].name === 'scree', `the face is left as scree (${GROUND_TILES[s.map.groundAt(x, y, null)].name})`);
  ok(!s.crafting.actions(x, y).some((a) => a.id === 'quarry:face'), 'and cannot be quarried again');
  const grass = await play(() => 'grass');
  const [qx, qy] = free(grass);
  ok(!grass.crafting.actions(qx, qy).some((a) => a.id === 'quarry:face'), 'grass is not quarried');
}

// ---- The elves' mithril ------------------------------------------------------------------------

{
  ok(elvenKeeper(resident(person('e1', 'jeweller', 'elf'))) && elvenKeeper(resident(person('e2', 'merchant', 'elf'))), 'an elven jeweller or merchant may keep mithril');
  ok(!elvenKeeper(resident(person('e3', 'farmer', 'elf'))) && !elvenKeeper(resident(person('h1', 'jeweller'))), 'not an elven farmer, nor a human jeweller');
  const r = mulberry32(3);
  let pieces = 0, billets = 0, dPieces = 0, dBillets = 0;
  for (let i = 0; i < 2000; i++) {
    for (const w of mithrilWares(r, true)) w.item.def === 'billet' ? billets++ : pieces++;
    for (const w of mithrilWares(r, false)) w.item.def === 'billet' ? dBillets++ : dPieces++;
  }
  ok(pieces > billets && dBillets > dPieces, `elves part with finished pieces, dwarves with billets (elf ${pieces}/${billets}, dwarf ${dPieces}/${dBillets})`);
  const all = Array.from({ length: 400 }, () => mithrilWares(r, true)).flat();
  ok(all.every((w) => w.item.stuff === 'mithril'), 'all of mithril');
}

// ---- Shellfish, pearls and coral ---------------------------------------------------------------

{
  // The sea's shallows to the west of the wanderer, deep water to the east.
  const sea = (x: number) => (x < X - 1 ? 'water_shallow' : x > X + 1 ? 'water_deep' : 'sand');
  const s = await play((x) => sea(x), [], 0);
  const d = s.diving;
  let beds = 0, shallows = 0;
  for (let y = Y - 40; y <= Y + 40; y++) for (let x = X - 40; x < X - 1; x++) {
    shallows++;
    if (d.bedAt(x, y)) beds++;
  }
  ok(beds > 0 && Math.abs(beds - shallows / 25) < shallows / 50, `a bed in about one shallow tile in twenty-five (${beds} of ${shallows})`);
  ok(!d.bedAt(X, Y), 'none on the sand');
  // Walk to a bed by the shore.
  let bed: [number, number] | null = null;
  for (let r = 0; r < 60 && !bed; r++) for (let y = Y - r; y <= Y + r && !bed; y++) if (d.bedAt(X - 2, y)) bed = [X - 2, y];
  ok(!!bed, 'a bed by the shore');
  s.game.px = bed![0] + 1;
  s.game.py = bed![1];
  const gather = () => d.actions(bed![0], bed![1]).find((a) => a.id === 'dive:shellfish');
  ok(!!gather() && /oysters/.test(gather()!.label) && !gather()!.why, `at a bed in the sea: oysters (${gather()?.label})`);
  ok(!d.actions(bed![0], bed![1] + 3).some((a) => a.id === 'dive:shellfish') || d.bedAt(bed![0], bed![1] + 3), 'none off the bed');
  skill(s, 'survival', 40);
  rolls(s, 10);
  const t0 = s.game.time;
  await d.act('dive:shellfish', bed![0], bed![1]);
  const shells = count(s, (i) => i.def === 'shellfish');
  ok(shells >= 2 && shells <= 8 && s.game.time - t0 >= 1800, `a handful of shellfish in half an hour (${shells}: ${lately(s)})`);
  ok(/picked bare/.test(gather()?.why ?? ''), 'the bed is bare after');
  const saved = d.export();
  ok(!!saved && saved.bare.length === 1, 'which is saved');
  const d2 = new Diving(s);
  d2.import(saved);
  ok(/picked bare/.test(d2.actions(bed![0], bed![1]).find((a) => a.id === 'dive:shellfish')?.why ?? ''), 'and loaded');
  s.game.time += 8 * 86400;
  ok(!gather()?.why, 'a week on, it has grown again');
  s.game.time -= 8 * 86400;
  // Pearls, now and then.
  const bare = (d as unknown as { bare: Map<string, number> }).bare;
  for (let i = 0; i < 40; i++) {
    bare.clear();
    s.player!.need(Inventory).d.items = s.player!.need(Inventory).d.items.filter((it) => it.def !== 'shellfish' || i === 0);
    await d.act('dive:shellfish', bed![0], bed![1]);
  }
  const pearls = count(s, (i) => i.def === 'gem' && i.stuff === 'pearl');
  const opened = 40 * 4;
  ok(pearls > 0 && pearls < opened / 8, `a pearl in some of the oysters (${pearls} in about ${opened}: ${lately(s)})`);
  // Diving from deep water.
  s.game.px = X + 3;
  s.game.py = Y;
  const dives = () => d.actions(X + 3, Y).map((a) => a.id);
  ok(dives().includes('dive:oysters') && !dives().includes('dive:coral'), `in deep water a swimmer may dive; no coral in a cold sea (${dives().join(', ')})`);
  Object.defineProperty(s.weather, 'climate', { get: () => ({ warm: 29, cold: 22 }) });
  ok(dives().includes('dive:coral'), 'in a warm sea, coral');
  skill(s, 'swimming', 0);
  rolls(s, 99);
  await d.act('dive:coral', X + 3, Y);
  ok(/choking|gasping/.test(lately(s)) && count(s, (i) => i.stuff === 'coral') === 0, `a poor swimmer comes up empty, gasping (${lately(s)})`);
  const t = await play((x) => sea(x), [], 0);
  t.game.px = X + 3;
  t.game.py = Y;
  Object.defineProperty(t.weather, 'climate', { get: () => ({ warm: 29, cold: 22 }) });
  skill(t, 'swimming', 70);
  rolls(t, 5);
  await t.diving.act('dive:coral', X + 3, Y);
  ok(count(t, (i) => i.stuff === 'coral') >= 1, `a strong one brings up coral (${lately(t)})`);
  rolls(t, 5);
  await t.diving.act('dive:oysters', X + 3, Y);
  ok(/no bed under you/.test(lately(t)) || count(t, (i) => i.def === 'shellfish') >= 3, `the deeper beds, where there are any (${lately(t)})`);
  // Fresh water: mussels.
  const lake = await play((x) => (x < X - 1 ? 'water_shallow' : 'sand'), [], 40);
  let lb: [number, number] | null = null;
  for (let r = 0; r < 60 && !lb; r++) for (let y = Y - r; y <= Y + r && !lb; y++) if (lake.diving.bedAt(X - 2, y)) lb = [X - 2, y];
  lake.game.px = lb![0] + 1;
  lake.game.py = lb![1];
  ok(/mussels/.test(lake.diving.actions(lb![0], lb![1]).find((a) => a.id === 'dive:shellfish')?.label ?? ''), 'in a lake, mussels');
}

console.log(failures ? `\n${failures} failure(s)` : '\nall passed');
process.exit(failures ? 1 : 0);
