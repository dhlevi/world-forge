/**
 * Magic, stage M3 (docs/design/magic.md; rules/imbuing.ts, game/imbuing.ts): the anchors and what
 * they hold, the ways a spell can act and what suits each; a spell laid in a thing by hand at an
 * artificer's bench; a constant ward worn, put off and faded; a wand used and recharged; a blade
 * that freezes the one it strikes; a ward that rises when its bearer is hurt; an artificer's goods,
 * services and work to order; imbued things in treasure and on mages; and what is saved.
 * npx tsx apps/game/scripts/imbuing-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { mulberry32 } from '@worldforge/core/gen/rng';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Magic, Pools, Skills, Traits, type SpellData } from '../src/actors/components';
import { Health } from '../src/actors/health';
import { itemValue } from '../src/actors/items/item';
import { capOf, constantStates, crackChance, imbuedOf, modeWhy, takesRune, vesselWhy } from '../src/rules/imbuing';
import { treasureOf } from '../src/game/treasure';
import { belongingsOf } from '../src/world/belongings';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { PlacedPerson, SiteInfo, SitePlace, StartSite } from '../src/worker/protocol';

let failures = 0;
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
  // Long study is not broken off by hunger and weariness here (the needs are tested elsewhere).
  (s.field as unknown as { danger: () => string | null }).danger = () => null;
  return s;
}

/** Puts the wanderer in a settlement whose news is known (its places, and how it regards magic). */
function inTown(s: PlaySession, info: Partial<SiteInfo>): SiteInfo {
  const site = { id: 'tw1', name: 'Onson', tier: 'city', places: [], ...info } as unknown as SiteInfo;
  s.game.hud.settlement = { id: 'tw1', name: 'Onson', tier: 'city' };
  (s as unknown as { siteCache: Map<string, SiteInfo | null> }).siteCache.set('tw1', site);
  return site;
}

/** A keen mind and a strong will (or not), rested, with coin. */
function scholar(s: PlaySession, int = 15, will = 14): void {
  const a = s.player!, t = a.need(Traits).d.traits;
  t.intelligence = int;
  t.willpower = will;
  const P = a.need(Pools).d;
  for (const p of [P.mentBurst, P.mentDay, P.physBurst, P.physDay]) p.value = p.max;
  a.need(Inventory).earn(5000);
  a.need(Skills).language('0', 'Common', 60, 50);
}
const rolls = (s: PlaySession, n: number) => {
  s.player!.need(Skills).d100 = () => n;
};
const lately = (s: PlaySession) => s.hud.log.slice(-8).map((l) => l.text).join(' | ');


/** A mage of these schools (levels), with artificing, the starting spells and reagents. */
function mage(s: PlaySession, schools: Record<string, number>, artificing = 40): Magic {
  const a = s.player!;
  scholar(s, 16, 15);
  a.remove(Magic);
  for (const [k, v] of Object.entries(schools)) a.need(Skills).d.levels[`spell.${k}`] = v;
  a.need(Skills).d.levels.artificing = artificing;
  a.need(Inventory).stow(makeItem('reagents'));
  return s.magic.ensure()!;
}
const known = (s: PlaySession, name: string): SpellData => s.magic.known().find((k) => k.sp.name === name)!.sp;
const give = (s: PlaySession, id: string, o: Parameters<typeof makeItem>[1] = {}) => {
  const it = makeItem(id, o);
  s.player!.need(Inventory).stow(it);
  return it;
};
const rest = (s: PlaySession) => {
  const P = s.player!.need(Pools).d;
  for (const p of [P.mentBurst, P.mentDay, P.physBurst, P.physDay]) p.value = p.max;
};

// ---- The rules ---------------------------------------------------------------------------------

{
  const s = await play();
  mage(s, { abjuration: 30, evocation: 30, transmutation: 30 });
  const ward = known(s, 'Ward of Fire'), bolt = known(s, 'Firebolt'), haste = { ...known(s, 'Warmth'), name: 'Haste', effect: 'alter', elements: ['time'] };
  ok(capOf('gem', 3).complexity > capOf('gem', 1).complexity && capOf('rune', 1).complexity < capOf('gem', 1).complexity && capOf('relic', 4).fadeDays === 0, 'a better gem holds more, a rune less, a relic for good');
  ok(takesRune(makeItem('sword')) && takesRune(makeItem('ring')) && !takesRune(makeItem('staff')), 'runes are cut in metal and jewels, not a wooden staff');
  ok(!!vesselWhy(makeItem('arrows', { qty: 10 }), 'use') && !vesselWhy(makeItem('wand'), 'use') && !!vesselWhy(makeItem('wand'), 'strike') && !vesselWhy(makeItem('sword'), 'strike'), 'a wand for use, a blade for strikes, not a stack');
  ok(!modeWhy(ward, 'constant') && !!modeWhy(bolt, 'constant') && !!modeWhy(haste, 'constant'), 'a ward can be constant; a firebolt and haste cannot');
  ok(!modeWhy(bolt, 'strike') && !modeWhy(ward, 'trigger') && !!modeWhy(bolt, 'trigger') && !modeWhy(bolt, 'use'), 'a firebolt on a blow or a wand; a ward triggered');
  ok(constantStates(ward, 3, 100).some((x) => x.kind === 'ward' && x.wounds?.includes('burn')), 'a constant ward of fire wards against burns');
  ok(crackChance(10, capOf('gem', 1)) === 0 && (crackChance(14, capOf('gem', 1)) ?? 0) > 0 && crackChance(20, capOf('gem', 1)) === null, 'within the cap no crack; a little over, a chance; far over, not to be tried');
  const u = imbuedOf(bolt, 'use', 'gem', 1, 0), c = imbuedOf(ward, 'constant', 'gem', 1, 0), r = imbuedOf(ward, 'constant', 'relic', 4, 0);
  ok(u.charges === 5 && u.until === undefined && c.until === 30 * 86400 && r.until === undefined, 'charges for a wand; a gem\'s ward fades in a month; a relic\'s holds');
  const ring = makeItem('ring');
  const plain = itemValue(ring);
  ring.imbued = c;
  ok(itemValue(ring) > plain * 5, `an imbued ring is worth far more (${plain} to ${itemValue(ring)})`);
}

// ---- By hand: a ring of fire warding -------------------------------------------------------------

{
  const s = await play();
  const site = inTown(s, {});
  void site;
  mage(s, { abjuration: 30 });
  const ward = known(s, 'Ward of Fire');
  const ring = give(s, 'ring'), gem = give(s, 'gem');
  const im = s.imbuing;
  const order = { spell: ward, mode: 'constant' as const, vessel: ring.uid, anchor: gem.uid };
  ok(/bench/.test(im.plan(order).why ?? ''), `without a bench it cannot be done (${im.plan(order).why})`);
  ok(s.crafting.hire('artificer'), 'the artificer\'s bench hired');
  const p = im.plan(order);
  ok(p.why === null && p.hours === p.complexity && p.crack === 0, `the plan holds (complexity ${p.complexity}, ${p.chance} in 100, ${p.hours} hours)`);
  ok(!!im.plan({ ...order, spell: known(s, 'Ward of Fire'), mode: 'strike' }).why, 'a ward cannot ride a blow');
  rolls(s, 5);
  const t0 = s.game.time, gems = s.player!.need(Inventory).d.items.filter((i) => i.def === 'gem').length;
  await im.imbue(order);
  ok(ring.imbued?.mode === 'constant' && ring.imbued.spell.name === 'Ward of Fire', `the ring holds the ward (${lately(s).slice(-160)})`);
  ok(s.game.time - t0 >= p.hours * 3600 - 2 && s.player!.need(Inventory).d.items.filter((i) => i.def === 'gem').length === gems - 1, 'the hours passed, and the gem is set');
  ok(/Ward of Fire/.test(im.words(ring) ?? ''), `a mage reads what it holds (${im.words(ring)})`);
  const a = s.player!, inv = a.need(Inventory);
  inv.put(ring, { at: 'worn' });
  s.advance(30);
  ok(!!a.get(Magic)?.has('ward', s.game.time) && (a.get(Magic)?.ward('burn', s.game.time) ?? 1) < 1, 'worn, it wards against burns');
  inv.put(ring, { at: 'pack' } as never);
  inv.stow(ring);
  s.advance(200);
  ok(!a.get(Magic)?.has('ward', s.game.time), 'put off, the ward ends soon after');
  ring.imbued!.until = s.game.time + 30;
  s.advance(120);
  ok(!ring.imbued, `in its time it fades (${lately(s).slice(-120)})`);
  // Too much for a poor gem.
  const poor = give(s, 'gem', { quality: 'poor' }), ring2 = give(s, 'ring');
  const big = { ...ward, power: 9, name: 'Great Ward' };
  const p2 = im.plan({ spell: big, mode: 'constant', vessel: ring2.uid, anchor: poor.uid });
  ok(p2.power <= capOf('gem', 0).power, `a poor gem holds only power ${p2.power}`);
  // A fumble cracks the anchor.
  rest(s);
  rolls(s, 100);
  inTown(s, {});
  s.crafting.hire('artificer');
  const fine = give(s, 'gem', { quality: 'fine' }), ring3 = give(s, 'ring');
  await im.imbue({ spell: ward, mode: 'constant', vessel: ring3.uid, anchor: fine.uid });
  ok(!ring3.imbued && !s.player!.need(Inventory).get(fine.uid), `a fumble cracks the gem (${lately(s).slice(-100)})`);
}

// ---- A wand, recharged; a blade; a triggered ward -------------------------------------------------

{
  const s = await play([person('Ada', 0, 3)]);
  mage(s, { evocation: 30, abjuration: 30 });
  const a = s.player!, inv = a.need(Inventory), im = s.imbuing;
  const wand = give(s, 'wand');
  wand.imbued = imbuedOf(known(s, 'Firebolt'), 'use', 'gem', 1, s.game.time);
  const ada = [...s.people.all()].find((r) => r.p.given === 'Ada')!;
  const mind = a.need(Pools).d.mentBurst.value;
  s.game.refresh();
  ok(im.usable().includes(wand), 'the wand is offered in the cast window');
  im.useAt(wand, { kind: 'foe', f: { kind: 'person', r: ada } });
  ok(wand.imbued!.charges === 4, `a charge used (${lately(s).slice(-140)})`);
  ok(a.need(Pools).d.mentBurst.value === mind, 'and nothing from the mind');
  ok(!!im.whyNotRecharge(makeItem('ring')) && im.whyNotRecharge(wand) === null, 'a mage who knows Firebolt can recharge the wand');
  await im.recharge(wand);
  ok(wand.imbued!.charges === 5 && a.need(Pools).d.mentBurst.value < mind, 'recharged, for the spell\'s cost');
  wand.imbued!.charges = 0;
  ok(!im.useAt(wand, { kind: 'self' }), 'a spent wand does nothing');

  // A blade of frost.
  {
  const s = await play([person('Bel', 0, 1)]);
  mage(s, { evocation: 30 });
  const inv = s.player!.need(Inventory);
  const sword = give(s, 'sword');
  sword.imbued = imbuedOf(known(s, 'Frost Dart'), 'strike', 'gem', 2, s.game.time);
  inv.put(sword, { at: 'hand', hand: 'right' });
  const bel = [...s.people.all()].find((r) => r.p.given === 'Bel')!;
  rolls(s, 3);
  s.fights.attack({ kind: 'person', r: bel });
  ok(/flares/.test(lately(s)), `the blade's spell goes into the one struck (${lately(s).slice(-200)})`);
  }

  // A ward that rises when struck.
  const amulet = give(s, 'amulet');
  amulet.imbued = imbuedOf(known(s, 'Ward of Fire'), 'trigger', 'gem', 1, s.game.time);
  inv.put(amulet, { at: 'worn' });
  a.get(Magic)!.end();
  s.advance(5);
  a.need(Health).hurt({ kind: 'bruise', sev: 2, part: 'torso', cause: 'a test', now: s.game.time });
  s.advance(5);
  ok(amulet.imbued!.charges === 4 && !!a.get(Magic)?.has('ward', s.game.time), `struck, the amulet's ward rises (${lately(s).slice(-140)})`);
}

// ---- An artificer ----------------------------------------------------------------------------------

{
  const s = await play();
  mage(s, { abjuration: 30 });
  const tower: SitePlace = { id: 'pl-tow', name: 'The Grey Tower', kind: 'guild', role: 'magetower', lon: 0, lat: 0 } as unknown as SitePlace;
  inTown(s, { places: [tower] });
  const im = s.imbuing, inv = s.player!.need(Inventory);
  ok(im.artificerAt(tower) === 'tower', 'a tower keeps an artificer');
  const stock = im.stock(tower);
  ok(stock.length >= 2 && stock.every((o) => !!o.it.imbued), `goods for sale (${stock.map((o) => `${o.it.def}: ${o.it.imbued!.spell.name}`).join('; ')})`);
  const money = inv.money();
  im.buy(tower, stock[0].key);
  ok(inv.money() === money - stock[0].price && !im.stock(tower).some((o) => o.key === stock[0].key), 'bought, and not sold twice');
  const ring = give(s, 'ring'), gem = give(s, 'gem');
  const sp = im.orderSpells(tower).find((x) => !modeWhy(x, 'constant'));
  if (sp) {
    const before = inv.money();
    const text = im.order(tower, { spell: sp, mode: 'constant', vessel: ring.uid, anchor: gem.uid }, (sec) => s.advance(sec));
    ok(!!ring.imbued && inv.money() < before, `laid to order (${text.slice(0, 120)})`);
    ring.imbued!.until = s.game.time + 86400;
    const renew = im.services().find((x) => x.key === `renew:${ring.uid}`);
    ok(!!renew, 'a fading spell can be renewed');
    im.serve(renew!.key);
    ok((ring.imbued!.until ?? 0) > s.game.time + 10 * 86400, 'renewed');
  } else ok(true, 'this tower lays no constant spells to order');
  const save = s.imbuing.export();
  ok((save.sold ?? []).includes(stock[0].key), 'the goods bought are saved');
}

// ---- In the world ------------------------------------------------------------------------------------

{
  const r = mulberry32(5);
  const found = treasureOf('an old wand of twisted yew and a reliquary', r);
  ok(found.some((i) => !!i.imbued) && found.some((i) => i.def === 'relic'), `treasure holds an imbued thing and a relic (${found.map((i) => i.def).join(', ')})`);
  const archmage = { ...person('Mor', 0, 0), trade: 'archmage', means: 'rich' } as PlacedPerson;
  const inv = belongingsOf(archmage, 'seed');
  ok(inv.d.items.filter((i) => i.imbued).length === 2, 'an archmage carries two imbued things');
  const s = await play();
  scholar(s, 8, 8);
  s.player!.remove(Magic);
  const ring = give(s, 'ring');
  ring.imbued = imbuedOf({ name: 'Ward of Fire', effect: 'protect', elements: ['fire'], emit: 'self', duration: 'hour', power: 3, components: ['verbal', 'signs'] }, 'constant', 'gem', 1, 0);
  delete ring.imbued.until;
  ok(/strange/.test(s.imbuing.words(ring) ?? ''), 'one who knows no magic senses only something strange');
  s.advance(5);
  ok(ring.imbued.until !== undefined, 'a found ward begins to fade once it is the wanderer\'s');
}

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
