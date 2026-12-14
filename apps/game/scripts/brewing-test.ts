/**
 * Stage A2 of alchemy (docs/design/alchemy.md): brewing two to four ingredients in water or spirits
 * with a mortar and the carried apparatus (the alembic, retort and calcinator over a fire) or at an
 * alchemist's bench; what is shared drawn out, what is not weakened or lost; the roll; potions as
 * items, named, stacked and drunk; the brews and their effects learnt; distilling spirits from wine;
 * ale, wine and spirits, drunkenness and its stages and how it wears off; saved.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G, O } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Alchemy, DEPENDENCE, DRUNK, Mood, Skills, Traits, withdrawalAt } from '../src/actors/components';
import { bodyMods } from '../src/actors/checks';
import { itemName, makeItem, stacksWith, type Item } from '../src/actors/items/item';
import { Inventory } from '../src/actors/items/inventory';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { PlacedPerson, StartSite } from '../src/worker/protocol';
import { INGREDIENTS, type Ingredient } from '../src/rules/alchemy';
import { brewDifficulty, brewFault, brewPotion, drawOut, type Apparatus } from '../src/rules/brewing';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];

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
  const host = { openCity: async () => {}, toTitle() {}, mercy() {} } satisfies SessionHost;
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
  return s;
}





/** Two plants that share their first effect, and a third that shares nothing with them. */
function pair(): [Ingredient, Ingredient, Ingredient] {
  const plants = INGREDIENTS.filter((i) => i.kind === 'plant' && i.tox < 10);
  for (const a of plants) for (const b of plants) {
    if (a === b || a.effects[0].id !== b.effects[0].id || ALL_ILL.has(a.effects[0].id)) continue;
    const c = plants.find((x) => x !== a && x !== b && !x.effects.some((e) => a.effects.some((f) => f.id === e.id) || b.effects.some((f) => f.id === e.id)));
    if (c) return [a, b, c];
  }
  throw new Error('no pair');
}
const ALL_ILL = new Set(['sicken', 'toxin', 'numb', 'blister', 'madness', 'hex', 'purge', 'visions']);

const bare: Apparatus = { mortar: 1, alembic: null, retort: null, calcinator: null };

console.log('the rules');
{
  const [a, b, c] = pair();
  const out = drawOut([{ id: a.id }, { id: b.id }]);
  const shared = out.find((e) => e.id === a.effects[0].id)!;
  ok(shared && shared.shared === 2 && shared.str > Math.max(a.effects[0].str, b.effects[0].str) * 0.6, `${a.name} and ${b.name} share ${a.effects[0].id}, drawn out at ${shared?.str.toFixed(2)}`);
  ok(out.every((e) => e.shared >= 2 || e.str < shared.str), 'what only one has is weaker');
  ok(brewFault([{ id: a.id }], bare) !== null && brewFault([{ id: a.id }, { id: a.id }], bare) !== null && brewFault([{ id: a.id }, { id: b.id }], { ...bare, mortar: null }) !== null && brewFault([{ id: a.id }, { id: b.id }], bare) === null, 'two to four, each once, and a mortar');
  ok(brewDifficulty([{ id: a.id }, { id: b.id }, { id: c.id }]) > brewDifficulty([{ id: a.id }, { id: b.id }]), `more ingredients, harder (${brewDifficulty([{ id: a.id }, { id: b.id }])} to ${brewDifficulty([{ id: a.id }, { id: b.id }, { id: c.id }])})`);
  const w = brewPotion([{ id: a.id }, { id: b.id }], 'water', bare, 'success')!;
  const sp = brewPotion([{ id: a.id }, { id: b.id }], 'spirits', bare, 'success')!;
  const top = (p: typeof w) => p.effects.find((e) => e.id === a.effects[0].id)!.str;
  ok(top(sp) > top(w) && sp.tox > w.tox && sp.drink > 0 && !w.drink, `spirits stronger and more toxic, and go to the head (${top(w).toFixed(2)} / ${top(sp).toFixed(2)}; tox ${w.tox.toFixed(1)} / ${sp.tox.toFixed(1)})`);
  const ret = brewPotion([{ id: a.id }, { id: b.id }], 'water', { ...bare, retort: 1.15 }, 'success')!;
  ok(top(ret) > top(w), `a retort draws more out (${top(ret).toFixed(2)})`);
  const tox = brewPotion([{ id: a.id }, { id: b.id }], 'water', bare, 'success')!.tox, ale = brewPotion([{ id: a.id }, { id: b.id }], 'water', { ...bare, alembic: 1.15 }, 'success')!.tox;
  ok(ale <= tox, `an alembic purifies (toxicity ${tox.toFixed(2)} to ${ale.toFixed(2)})`);
  ok(brewPotion([{ id: a.id }, { id: b.id }], 'water', bare, 'fail') === null, 'a failed roll comes to nothing');
  ok(/draught/.test(w.name) && /tincture/.test(sp.name), `named: "${w.name}", "${sp.name}"`);
}

/** Gives the wanderer a mortar, a vial, water and the two ingredients; skilled. */
function kit(s: PlaySession, a: Ingredient, b: Ingredient): Item[] {
  const inv = s.player!.need(Inventory);
  s.player!.need(Skills).d.levels.alchemy = 90;
  s.player!.need(Skills).d.levels.herbalism = 90;
  for (const d of ['mortar', 'vial', 'vial', 'waterskin']) inv.stow(makeItem(d));
  inv.d.items.filter((i) => i.def === 'waterskin').forEach((i) => (i.uses = 5));
  const x = s.alchemy.make(a.id)!, y = s.alchemy.make(b.id)!;
  inv.stow(x);
  inv.stow(y);
  return [x, y];
}

console.log('\nbrewing in play');
{
  const s = await play();
  const [a, b] = pair();
  const inv = s.player!.need(Inventory);
  ok(s.alchemy.whyNotBrew([], 'water') !== null, 'nothing chosen, nothing brewed');
  const items = kit(s, a, b);
  const app = s.alchemy.apparatus();
  ok(app.mortar === 1 && app.alembic === null && app.water, 'a mortar carried, water in the skin');
  const fc = s.alchemy.forecast(items);
  ok(fc.chance > 50 && fc.known.some((k) => k.id === a.effects[0].id), `the forecast, known by Herbalism (${fc.known.map((k) => k.name).join(', ')}; ${fc.chance} in 100)`);
  const t0 = s.game.time;
  let t = '';
  for (let i = 0; i < 6 && !inv.d.items.some((i) => i.def === 'brew'); i++) {
    const [x, y] = kit(s, a, b);
    t = await s.alchemy.brew([x, y], 'water');
  }
  const pot = inv.d.items.find((i) => i.def === 'brew');
  ok(!!pot?.potion && s.game.time - t0 >= 3600, `brewed in an hour: ${t}`);
  ok(!!pot && /draught/.test(itemName(pot)), `the potion named (${pot && itemName(pot, true)})`);
  ok((s.player!.get(Alchemy)!.d.brews ?? []).length === 1 && s.alchemy.brews().length === 1, 'the brew is kept, to make again');
  ok(!!pot && stacksWith(pot, JSON.parse(JSON.stringify(pot))) && !stacksWith(pot, makeItem('brew')), 'potions stack with their like');
  const vials = inv.d.items.filter((i) => i.def === 'vial').reduce((n, i) => n + i.qty, 0);
  const said = s.alchemy.drinkPotion(pot!);
  ok(/You drink/.test(said) && inv.d.items.filter((i) => i.def === 'vial').reduce((n, i) => n + i.qty, 0) === vials + 1, `drunk, and the vial kept: ${said}`);
  // The heated pieces want a fire; a bench gives all, fine.
  inv.stow(makeItem('alembic'));
  ok(s.alchemy.apparatus().alembic === null, 'an alembic with no fire is no use');
  s.map.setObject(X + 1, Y, O('campfire'));
  ok(s.alchemy.apparatus().alembic === 1, 'over a fire it is');
}

console.log('\ndistilling');
{
  const s = await play();
  const inv = s.player!.need(Inventory);
  ok(/alembic/.test(await s.alchemy.distil()), 'no alembic, no spirits');
  inv.stow(makeItem('alembic'));
  inv.stow(makeItem('wine'));
  s.map.setObject(X + 1, Y, O('campfire'));
  const t = await s.alchemy.distil();
  ok(inv.d.items.some((i) => i.def === 'spirits') && !inv.d.items.some((i) => i.def === 'wine'), `wine to spirits: ${t}`);
}

console.log('\ndrink');
{
  const s = await play();
  const a = s.player!, inv = a.need(Inventory), m = s.alchemy.mine()!;
  const con = (n: number) => ((a.need(Traits).d.traits as Record<string, number>).constitution = n);
  con(10);
  inv.stow(makeItem('spirits'));
  const sp = inv.d.items.find((i) => i.def === 'spirits')!;
  const t = s.alchemy.drinkFrom(sp)!;
  ok(m.drunk() > 0 && (sp.uses ?? 0) === 3, `a swallow of spirits (${m.drunk()}): ${t}`);
  s.alchemy.drinkFrom(sp);
  ok(m.drunk() >= DRUNK.tipsy, `two, tipsy (${m.drunk()})`);
  const sum = (skill: string) => bodyMods(a, skill).filter((x) => /tipsy|drunk/.test(x.why)).reduce((n, x) => n + x.value, 0);
  ok(sum('persuasion') > 0 && sum('archery') < 0, `tipsy: a little bolder, a little clumsier (persuasion ${sum('persuasion')}, archery ${sum('archery')})`);
  m.d.drunk = 50;
  ok(sum('archery') < -3 && s.alchemy.slow() > 1, `drunk: worse aim, slower (${sum('archery')}, ×${s.alchemy.slow()})`);
  s.alchemy.tick(s.game.time);
  s.game.time += 3 * 3600;
  s.alchemy.tick(s.game.time);
  ok(m.drunk() <= 21 && m.drunk() >= 19, `it wears off, ten an hour (${m.drunk().toFixed(1)})`);
  m.d.drunk = 95;
  const before = s.game.time;
  s.alchemy.tick(s.game.time + 1);
  ok(s.game.time - before >= 3 * 3600 && /senseless/.test(s.hud.log.slice(-3).map((x) => x.text).join(' ')), 'senseless, they sleep it off');
  // Constitution: the hardy hold their drink, and sober sooner.
  m.d.drunk = 0;
  con(16);
  s.alchemy.addDrink(30);
  const hardy = m.drunk();
  m.d.drunk = 0;
  con(5);
  s.alchemy.addDrink(30);
  const frail = m.drunk();
  ok(hardy < 30 && frail > 30 && hardy < DRUNK.tipsy * 1.1 && frail >= DRUNK.tipsy, `the same drink: Constitution 16 to ${hardy.toFixed(1)}, 5 to ${frail.toFixed(1)}`);
  con(10);
  m.d.drunk = 33;
  const back = Alchemy.fromJSON(JSON.parse(JSON.stringify(m.toJSON())));
  ok(back.drunk() === 33, 'kept in the save');
}

console.log('\ndependence');
{
  ok(withdrawalAt(10, 48) === 0 && withdrawalAt(30, 10) === 0 && withdrawalAt(30, 20) === 1 && withdrawalAt(60, 12) === 2 && withdrawalAt(90, 9) === 2 && withdrawalAt(90, 22) === 3, 'withdrawal comes sooner and worse the deeper the habit');
  const s = await play();
  const a = s.player!, m = s.alchemy.mine()!;
  (a.need(Traits).d.traits as Record<string, number>).constitution = 10;
  s.alchemy.tick(s.game.time);
  // A night's drinking now and then: a taste, no more.
  s.alchemy.addDrink(30);
  const once = m.dependence();
  ok(once > 0 && once < DEPENDENCE.craving, `one night's drinking, a little (${once.toFixed(1)})`);
  m.d.drunk = 0;
  // Every day for a month, and heavily: dependent, then addicted.
  let t = '';
  for (let day = 0; day < 40; day++) {
    for (let i = 0; i < 5; i++) t = s.alchemy.addDrink(10) || t;
    s.game.time += 6 * 3600;
    s.alchemy.tick(s.game.time);
    m.d.drunk = 0;
    s.game.time += 18 * 3600;
    s.alchemy.tick(s.game.time);
  }
  const dep = m.dependence();
  ok(dep >= DEPENDENCE.addicted, `a month of hard drinking, addicted (${dep.toFixed(1)}; "${t}")`);
  // Going without: a craving, the shakes, the worst.
  s.alchemy.addDrink(10);
  m.d.drunk = 0;
  const used = m.d.usedAt!.alcohol;
  s.game.time = used + 9 * 3600;
  s.alchemy.tick(s.game.time);
  const mood = a.get(Mood)!;
  ok((m.d.withdrawal?.alcohol ?? 0) === 2 && mood.moodlets.some((x) => x.id === 'crave-alcohol' && x.value < 0), `nine hours without: withdrawal, and a black mood (${mood.moodlets.find((x) => x.id === 'crave-alcohol')?.text})`);
  const shakes = bodyMods(a, 'archery').find((x) => /withdrawal/.test(x.why))?.value ?? 0;
  s.game.time = used + 24 * 3600;
  s.alchemy.tick(s.game.time);
  const worse = bodyMods(a, 'archery').find((x) => /withdrawal/.test(x.why))?.value ?? 0;
  ok(shakes < 0 && worse < shakes && (m.d.withdrawal?.alcohol ?? 0) === 3, `the shakes (${shakes}), then worse a day on (${worse})`);
  ok(s.alchemy.bodyLines().some((l) => /addicted to drink, and are in the grip of withdrawal/.test(l)), `the health window says so (${s.alchemy.bodyLines().join(' ')})`);
  // A drink eases it.
  const eased = s.alchemy.addDrink(10);
  ok(/craving eases/.test(eased) && !m.withdrawn() && !mood.moodlets.some((x) => x.id === 'crave-alcohol'), `a drink, and it eases: ${eased}`);
  // Dry for weeks: it passes.
  m.d.drunk = 0;
  for (let h = 0; h < 24 * 30; h += 6) {
    s.game.time += 6 * 3600;
    s.alchemy.tick(s.game.time);
  }
  ok(m.dependence() < DEPENDENCE.dependent && m.dependence() > DEPENDENCE.craving && (m.d.withdrawal?.alcohol ?? 0) === 1, `a month dry, it lessens, but the craving lingers (${m.dependence().toFixed(1)})`);
  for (let h = 0; h < 24 * 30; h += 6) {
    s.game.time += 6 * 3600;
    s.alchemy.tick(s.game.time);
  }
  ok(m.dependence() < DEPENDENCE.craving && !m.withdrawn(), `two, and it is gone (${m.dependence().toFixed(1)})`);
  const back = Alchemy.fromJSON(JSON.parse(JSON.stringify(m.toJSON())));
  ok(back.dependence() === m.dependence(), 'kept in the save');
}

console.log(failures ? `\n${failures} failed` : '\nall brewing tests passed');
process.exit(failures ? 1 : 0);
