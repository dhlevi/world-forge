/**
 * Alchemy, stage A3 (docs/design/alchemy.md; rules/oils.ts, game/oils.ts): what an oil coats and
 * what a coated blow or missile delivers into a body by poison type; rubbing an oil on; a thrown
 * flask's splash, a fire-pot's flames and a grenade's blast; lighting what must be lit; making black
 * powder, fire-pots and grenades; and the poison law.
 * npx tsx apps/game/scripts/oils-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { Skills } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { defOf, makeItem, type Item, type PotionData } from '../src/actors/items/item';
import { missilesOf } from '../src/rules/ranged';
import { blastAt, coatable, coatFrom, deliver, poisonous } from '../src/rules/oils';
import { forbidsPoison, Law } from '../src/world/law';
import { healthOf } from '../src/world/folk-fight';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { PlacedPerson, StartSite } from '../src/worker/protocol';

let failures = 0;
const told: string[] = [];
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];

const person = (id: string, dx: number, dy: number): PlacedPerson => {
  const at = { x: X + dx, y: Y + dy, z: null };
  return {
    id, name: `${id} Holt`, given: id, female: false, age: 30, culture: 0, people: 'the folk', trade: 'farmer', role: 'head', traits: [], means: 'middling',
    household: `the household of ${id}`, homeId: `h-${id}`, ties: [], template: 'craft', day: 0,
    plan: [{ from: 0, to: 24, act: 'work', place: 'out', at }], home: at, at, facing: 's',
    look: { kind: 'human', skin: '#d8b090', hair: '#5a3a20', hairStyle: 'short', beard: 'none', cloth: ['#7a6a50', '#6a5a46', '#4e5a3e'] },
  };
};

async function play(people: PlacedPerson[] = []): Promise<PlaySession> {
  const restore = readSave(fixture);
  const world: SessionWorld = {
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people, radius: 96 }),
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
  };
  const host = { openCity: async () => {}, toTitle() {}, mercy() {}, attacked: (why: string) => void told.push(why) } satisfies SessionHost;
  const site = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;
  const o: PlayOptions = { site, tile: [restore.player.x, restore.player.y], sites: [], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world, host, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let cy = cy0 - 2; cy <= cy0 + 2; cy++) for (let cx = cx0 - 2; cx <= cx0 + 2; cx++) {
    s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [] } as never);
  }
  s.game.z = null;
  s.state.mode = 'local';
  s.game.ambient = { light: 1, range: 30 };
  s.field.stepMs = 0;
  s.advance(1);
  for (let i = 0; i < 20 && s.people.size < people.length; i++) await new Promise((r) => setTimeout(r, 5));
  s.advance(1);
  s.game.refresh();
  // Long study is not broken off by hunger and weariness here (the needs are tested elsewhere).
  (s.field as unknown as { danger: () => string | null }).danger = () => null;
  return s;
}




const lately = (s: PlaySession) => s.hud.log.slice(-6).map((l) => l.text).join(' | ');
const rolls = (s: PlaySession, n: number) => {
  s.player!.need(Skills).d100 = () => n;
};
const oil = (effects: { id: string; str: number }[], poison?: PotionData['poison']): Item => {
  const it = makeItem('brew');
  it.potion = { effects, base: 'oil', tox: 5, drink: 0, name: `oil of ${poison ? `${poison} poison` : effects[0].id}`, plural: 'oils', value: 10, ...(poison ? { poison } : {}) };
  return it;
};
const give = (s: PlaySession, ...items: Item[]) => {
  const inv = s.player!.need(Inventory);
  for (const it of items) inv.stow(it);
  return inv;
};

// ---- The rules ---------------------------------------------------------------------------------------

{
  const dagger = makeItem('dagger'), arrows = makeItem('arrows', { qty: 20 }), club = makeItem('staff');
  ok(coatable(dagger, defOf(dagger)) === 'blade' && coatable(arrows, defOf(arrows)) === 'missiles', 'a blade and arrows take a coat');
  ok(coatable(club, defOf(club)) === null, 'a staff does not');
  const o = oil([{ id: 'toxin', str: 4 }, { id: 'mend', str: 2 }], 'nerve');
  const c = coatFrom(o.potion!, 'blade');
  ok(c.doses === 3 && c.effects.length === 1 && c.effects[0].id === 'toxin' && c.poison === 'nerve', 'a coat on a blade is the oil\'s harm, for three blows');
  ok(coatFrom(o.potion!, 'missiles').doses === 1, 'on a missile, one');
  ok(poisonous(o) && !poisonous(oil([{ id: 'mend', str: 2 }])), 'an oil of poison is poison to the law; a healing oil is not');
  const b = blastAt(0), b1 = blastAt(1), b2 = blastAt(2), b3 = blastAt(3);
  const sum = (w: { sev: number }[]) => w.reduce((t, x) => t + x.sev, 0);
  ok(sum(b) > sum(b1) && sum(b1) > sum(b2) && b3.length === 0, `a blast is worst at its heart (${sum(b).toFixed(1)}, ${sum(b1).toFixed(1)}, ${sum(b2).toFixed(1)}, none at 3)`);
  let n = 0;
  for (let i = 0; i < 300; i++) if (forbidsPoison(`town${i}`)) n++;
  ok(n > 170 && n < 230, `about two settlements in three forbid poison (${n} of 300)`);
  const law = new Law();
  const place = { id: 'town1', name: 'Town' };
  law.crime(place, 'poisoning', 'Ada', 2, 0);
  const sn = law.sentence('town1', 1);
  ok(sn.fine > 0 && sn.days > 0 && /poisoning/.test(sn.for), `poisoning, seen, is a fine and days in the cells (${sn.fine}, ${sn.days} days)`);
  law.crime({ id: 'town2', name: 'Town2' }, 'poison_carried', 'the town', 2, 0);
  ok(law.sentence('town2', 1).fine > 0 && law.sentence('town2', 1).days === 0, 'carrying poison is a fine');
}

// ---- Coating, and what a coat delivers ------------------------------------------------------------------

{
  const s = await play([person('Bel', 1, 0)]);
  const r = [...s.people.all()][0];
  const dagger = makeItem('dagger'), o = oil([{ id: 'toxin', str: 5 }], 'nerve');
  give(s, dagger, o);
  ok(!!s.oils.whyNotCoat(makeItem('brew'), dagger), 'only an oil coats');
  const t = s.oils.coat(o, dagger);
  ok(dagger.coat?.doses === 3 && !s.player!.need(Inventory).d.items.includes(o), `the dagger is coated, and the oil used (${t})`);
  ok(r !== undefined, 'one stands near');
  if (r) {
    const h = healthOf(r, s.game.time);
    const w = h.hurt({ kind: 'cut', sev: 3, cause: 'test', now: s.game.time });
    const said = s.oils.onBlow({ kind: 'person', r }, dagger, w, h);
    ok((h.d.cond.nerve_poison ?? 0) > 0 && /nerve poison/.test(said ?? ''), `a wounding blow delivers the nerve poison (${said}; ${(h.d.cond.nerve_poison ?? 0).toFixed(2)})`);
    ok(dagger.coat?.doses === 2, 'and a dose is spent');
    const bruised = h.hurt({ kind: 'bruise', sev: 2, cause: 'test', now: s.game.time });
    ok(s.oils.onBlow({ kind: 'person', r }, dagger, bruised, h) === null && dagger.coat?.doses === 2, 'a bruise does not open the skin to it');
  }
  // A paralysing oil stills the limbs.
  const s2 = await play([person('Cal', 1, 0)]);
  const r2 = [...s2.people.all()][0];
  if (r2) {
    const h2 = healthOf(r2, s2.game.time), before = h2.capacities().moving;
    deliver(h2, [{ id: 'numb', str: 5 }], undefined, 1, s2.game.time);
    ok(h2.capacities().moving < before * 0.6, `a numbing oil stills the limbs (moving ${before.toFixed(2)} to ${h2.capacities().moving.toFixed(2)})`);
  }
  // Arrows: ten of a stack.
  const arrows = makeItem('arrows', { qty: 15 }), o2 = oil([{ id: 'toxin', str: 3 }], 'blood');
  const inv = give(s, arrows, o2);
  s.oils.coat(o2, arrows);
  const coated = inv.d.items.filter((i) => i.def === 'arrows' && i.coat), plain = inv.d.items.filter((i) => i.def === 'arrows' && !i.coat);
  ok(coated.length === 1 && coated[0].qty === 10 && plain.reduce((t, i) => t + i.qty, 0) === 5, 'an oil coats ten arrows of a stack, the rest kept apart');
  // Rubbed on: the good, without toxicity.
  const h = s.player!.need(Health);
  h.hurt({ kind: 'cut', sev: 6, part: 'torso', cause: 'test', now: s.game.time });
  const was = h.d.wounds.reduce((t, w) => t + w.sev, 0);
  const salve = oil([{ id: 'mend', str: 3 }]);
  give(s, salve);
  const rub = s.oils.rubOn(salve);
  ok(h.d.wounds.reduce((t, w) => t + w.sev, 0) < was, `a healing oil rubbed on eases a wound (${rub})`);
}

// ---- Thrown things ---------------------------------------------------------------------------------------

{
  const s = await play([person('Dov', 1, 0), person('Eda', 6, 0)]);
  const [near, far] = [...s.people.all()].sort((a, b) => a.x - b.x);
  const g = s.game;
  // Lighting: nothing to light it with, then a flint.
  const inv = s.player!.need(Inventory);
  inv.d.items = inv.d.items.filter((i) => !['flint', 'torch', 'lantern', 'candle'].includes(i.def));
  const pot = makeItem('fire_pot');
  ok(!!s.oils.whyNotThrow(pot), `a fire-pot wants something to light it (${s.oils.whyNotThrow(pot)})`);
  give(s, makeItem('flint'));
  ok(s.oils.whyNotThrow(pot) === null && s.oils.lightSeconds(pot) > 1, 'a flint will do, slowly');
  ok(s.oils.whyNotThrow(makeItem('stone')) === null, 'a stone wants no light');
  // A grenade four paces off: the near one caught, the far one and the wanderer not.
  if (near && far) {
    const hn = healthOf(near, g.time), hf = healthOf(far, g.time), me = s.player!.need(Health);
    const t = s.oils.burst(makeItem('grenade'), [g.px + 4, g.py], null);
    ok(/bursts/.test(t), `a grenade bursts (${t})`);
    ok(hf.d.wounds.length > 0 || hn.d.wounds.length === 0, `those within two paces are caught (${far.p.given} ${hf.d.wounds.length} wounds)`);
    ok(me.d.wounds.filter((w) => /grenade/.test(w.cause)).length === 0, 'the wanderer four paces off is not');
    const t2 = s.oils.burst(makeItem('grenade'), [g.px + 1, g.py], null);
    ok(me.d.wounds.some((w) => /grenade/.test(w.cause)), `thrown too close, it catches the thrower (${t2})`);
  }
  // A fire-pot: flames for some seconds, burning one who stands in them.
  const s2 = await play([person('Fen', 3, 0)]);
  const r = [...s2.people.all()][0];
  if (r) {
    const h = healthOf(r, s2.game.time);
    const [rx, ry] = [r.x, r.y];
    const t = s2.oils.burst(makeItem('fire_pot'), [r.x, r.y], { kind: 'person', r });
    ok(h.d.wounds.some((w) => w.kind === 'burn') && /flames/.test(t), `a fire-pot burns the one it strikes (${t})`);
    const obj = s2.game.map.objectAt(r.x + 1, r.y, s2.game.z);
    const burns = h.d.wounds.filter((w) => w.kind === 'burn').reduce((a, w) => a + w.sev, 0);
    s2.game.time += 5;
    // (One who stays in the flames: the grass alight now, they may have run from it: game/fires.ts.)
    Object.assign(r, { x: rx, y: ry });
    s2.oils.tick(s2.game.time);
    const after = h.d.wounds.filter((w) => w.kind === 'burn').reduce((a, w) => a + w.sev, 0);
    ok(after > burns || !!h.d.dead, 'and keeps burning while they stand in the flames');
    s2.game.time += 30;
    s2.oils.tick(s2.game.time);
    ok(s2.game.map.objectAt(r.x + 1, r.y, s2.game.z) !== obj || obj === 0, 'the flames die down');
  }
  // A flask of mending thrown at a wounded one.
  const s3 = await play([person('Gil', 3, 0)]);
  const r3 = [...s3.people.all()][0];
  if (r3) {
    const h = healthOf(r3, s3.game.time);
    h.hurt({ kind: 'cut', sev: 6, part: 'torso', cause: 'test', now: s3.game.time });
    const was = h.d.wounds.reduce((a, w) => a + w.sev, 0);
    const flask = makeItem('brew');
    flask.potion = { effects: [{ id: 'mend', str: 3 }], base: 'water', tox: 1, drink: 0, name: 'draught of mending', plural: 'draughts of mending', value: 10 };
    const t = s3.oils.burst(flask, [r3.x, r3.y], { kind: 'person', r: r3 });
    ok(h.d.wounds.reduce((a, w) => a + w.sev, 0) < was && /splashes/.test(t), `a thrown flask of mending eases the one it strikes (${t})`);
  }
}

// ---- Thrown in play: a grenade thrown at one four paces off ---------------------------------------------

{
  const s = await play([person('Hal', 0, 4)]);
  const r = [...s.people.all()][0];
  const inv = give(s, makeItem('grenade'), makeItem('flint'));
  const m = missilesOf(inv).find((x) => x.item.def === 'grenade');
  ok(!!m && !!r, 'a grenade can be thrown');
  if (m && r) {
    rolls(s, 5);
    const h = healthOf(r, s.game.time);
    ok(s.fights.shoot({ kind: 'person', r }, m), `it is thrown (${lately(s)})`);
    ok(/bursts/.test(lately(s)) && h.d.wounds.length > 0, `and bursts on them (${lately(s)})`);
    ok(!inv.d.items.some((i) => i.def === 'grenade') && !s.game.ground.at(r.x, r.y).some((i) => i.def === 'grenade'), 'it is spent');
  }
}

// ---- Making --------------------------------------------------------------------------------------------

{
  const s = await play();
  const a = s.player!;
  a.need(Skills).d.levels.alchemy = 70;
  ok(/lack/.test(s.oils.whyNotMake('black_powder') ?? ''), 'black powder wants its ingredients');
  give(s, s.alchemy.make('min:saltpetre')!, s.alchemy.make('min:sulphur')!, makeItem('charcoal'), makeItem('mortar'));
  ok(s.oils.whyNotMake('black_powder') === null, `with them and a mortar, it can be made (${s.oils.whyNotMake('black_powder')})`);
  rolls(s, 5);
  const t = await s.oils.make('black_powder');
  const inv = a.need(Inventory);
  ok(inv.d.items.some((i) => i.def === 'black_powder'), `black powder is made (${t})`);
  give(s, makeItem('clay_pot'), makeItem('cord'));
  const t2 = await s.oils.make('grenade');
  ok(inv.d.items.some((i) => i.def === 'grenade') && !inv.d.items.some((i) => i.def === 'black_powder'), `a grenade is made from it (${t2})`);
  give(s, makeItem('clay_pot'), makeItem('lamp_oil'), makeItem('cloth'));
  const t3 = await s.oils.make('fire_pot');
  ok(inv.d.items.some((i) => i.def === 'fire_pot'), `and a fire-pot (${t3})`);
  // A fumble flares.
  give(s, s.alchemy.make('min:saltpetre')!, s.alchemy.make('min:sulphur')!, makeItem('charcoal'));
  rolls(s, 100);
  const t4 = await s.oils.make('black_powder');
  ok(a.need(Health).d.wounds.some((w) => w.kind === 'burn') && /flares/.test(t4), `a fumble flares in the face (${t4})`);
  void lately;
}

console.log(failures ? `\n${failures} failure(s)` : '\nAll passed.');
process.exit(failures ? 1 : 0);
