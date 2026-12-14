/**
 * The world's alchemy, Stage A4 (docs/design/alchemy.md; rules/magic.ts `spellReagents`,
 * game/magic.ts, game/imbuing.ts, game/teaching.ts). A4a: real ingredients for spells: the
 * affinities of each element; what a spell is cast over (the best known match, the pouch, a guess);
 * the share of the cost and the step of power each gives; ingredients used up, a right guess
 * learnt and a wrong one wasted; one ingredient for two elements used once; imbuing over
 * ingredients; and the witch's gift of plants whose magic is known. A4b: prices by effect; who buys
 * alchemy's goods and for what, poison only where the law allows; the apothecary's, the guild's and a
 * witch's wares and potions of the day; a fence buying and selling poison; the guild's named simples
 * and potions asked for. A4d: how each effect was learnt; the apothecary, a witch and the guild
 * teaching what ingredients do and their brews, at their prices; an herbal's and a book of alchemy's
 * lore, read once.
 * npx tsx apps/game/scripts/alchemy-world-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { makeItem } from '../src/actors/items/item';
import { Magic, Pools, Skills, Traits, type SpellData } from '../src/actors/components';
import { AFFINITY, affinityOf, costOf, ELEMENTS, REAGENT_F, spellReagents, whyNotCast } from '../src/rules/magic';
import { ALCH_EFFECT, effectPrice, INGREDIENT, plantIngredientId } from '../src/rules/alchemy';
import { potionValue } from '../src/rules/brewing';
import { alchemyOffer, buysAlchemy, POTION_MARKUP } from '../src/game/alchemy-trade';
import { forbidsPoison } from '../src/world/law';
import { poisonous } from '../src/rules/oils';
import { offerPrice } from '../src/game/stall-prices';
import { itemValue } from '../src/actors/items/item';
import type { Resident } from '../src/world/population';
import { trueWitch } from '../src/rules/teaching';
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

const person = (id: string, trade: string, dx: number, dy: number, o: Partial<PlacedPerson> = {}): PlacedPerson => {
  const at = { x: X + dx, y: Y + dy, z: null };
  return {
    id, name: `${id} Holt`, given: id, female: false, age: 30, culture: 0, people: 'the folk', trade, role: 'head', traits: [], means: 'middling',
    household: `the household of ${id}`, homeId: `h-${id}`, ties: [], template: 'craft', day: 0,
    plan: [{ from: 0, to: 24, act: 'work', place: 'out', at }], home: at, at, facing: 's',
    look: { kind: 'human', skin: '#d8b090', hair: '#5a3a20', hairStyle: 'short', beard: 'none', cloth: ['#7a6a50', '#6a5a46', '#4e5a3e'] }, ...o,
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


/** A mage of these schools (levels), with artificing and the starting spells (no reagents). */
function mage(s: PlaySession, schools: Record<string, number>, artificing = 40): Magic {
  const a = s.player!;
  scholar(s, 16, 15);
  a.remove(Magic);
  for (const [k, v] of Object.entries(schools)) a.need(Skills).d.levels[`spell.${k}`] = v;
  a.need(Skills).d.levels.artificing = artificing;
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


const EMBER = plantIngredientId('emberbloom'), SAFFRON = plantIngredientId('saffron crocus');
/** An ingredient carried (fresh, or dried), and whether its effects are known. */
const carry = (s: PlaySession, id: string, qty = 2, dried = false) => {
  const it = s.alchemy.make(id, qty, dried)!;
  s.player!.need(Inventory).stow(it);
  return it;
};
const know = (s: PlaySession, id: string) => {
  const ing = INGREDIENT.get(id)!;
  s.alchemy.mine()!.learn(id, ing.effects.map((e) => e.id), ing.effects.map((e) => e.id));
};
const withIngredients = (sp: SpellData): SpellData => ({ ...sp, components: ['verbal', 'signs', 'ingredients'] });
const qtyOf = (s: PlaySession, uid: string) => s.player!.need(Inventory).get(uid)?.qty ?? 0;

// ---- The affinities --------------------------------------------------------------------------

{
  ok(ELEMENTS.length > 0 && ELEMENTS.every((e) => affinityOf(e.id).length >= 2), 'every element has two or more affinities');
  ok(Object.values(AFFINITY).flat().every((e) => ALCH_EFFECT.has(e)), 'every affinity is an effect of alchemy');
  ok(affinityOf('fire').includes('warm') && affinityOf('death').includes('toxin') && affinityOf('spirit').includes('ward'), 'fire warms, death poisons, spirit wards');
  ok(!!INGREDIENT.get(EMBER) && !!INGREDIENT.get(SAFFRON), 'the test\'s plants are ingredients');
}

// ---- What a spell is cast over ---------------------------------------------------------------

{
  const s = await play();
  mage(s, { transmutation: 40, evocation: 40 });
  const a = s.player!;
  const warmth = withIngredients(known(s, 'Warmth'));
  const plain = known(s, 'Warmth');
  ok(spellReagents(a, plain).uses.length === 0 && spellReagents(a, plain).costF === 1, 'a spell without ingredients wants none');
  const why = whyNotCast(a, warmth) ?? '';
  ok(/Fire asks for something of warming or of courage/.test(why), `nothing carried: it cannot be cast, and says what fire asks for (${why})`);

  const pouch = give(s, 'reagents');
  let p = spellReagents(a, warmth);
  ok(!whyNotCast(a, warmth) && p.uses[0].pouch === true && p.costF === REAGENT_F.weak && p.power === 0, 'the pouch serves at the lesser rate (a sixth off)');

  const ember = carry(s, EMBER, 3);
  p = spellReagents(a, warmth);
  ok(p.uses[0].pouch === true, 'an ingredient whose effects are not known is not chosen of itself');
  know(s, EMBER);
  p = spellReagents(a, warmth);
  ok(p.uses[0].uid === ember.uid && p.uses[0].tier === 'strong' && p.costF === REAGENT_F.strong && p.power === 1, 'emberbloom known: a strong match, a third off and a step of power');
  ok(costOf(warmth, p.costF).mind < costOf(warmth, REAGENT_F.weak).mind && costOf(warmth, REAGENT_F.weak).mind < costOf(warmth, 1).mind, 'the cost falls with the match');
  ok(spellReagents(a, warmth, { fire: 'pouch' }).uses[0].pouch === true, 'the pouch can be chosen instead');

  const dried = carry(s, EMBER, 1, true);
  p = spellReagents(a, warmth, { fire: dried.uid });
  ok(p.uses[0].tier === 'good' && p.power === 0 && p.costF === REAGENT_F.good, 'dried emberbloom (three quarters): a fair match, no step of power');

  const saffron = carry(s, SAFFRON, 1);
  know(s, SAFFRON);
  p = spellReagents(a, warmth, { fire: saffron.uid });
  ok(p.uses[0].effect === 'courage' && p.uses[0].tier === 'good', 'saffron answers fire with courage');
  void pouch;
}

// ---- Casting over ingredients ----------------------------------------------------------------

{
  const s = await play();
  mage(s, { transmutation: 40 });
  const a = s.player!;
  const warmth = withIngredients(known(s, 'Warmth'));
  const ember = carry(s, EMBER, 3);
  know(s, EMBER);
  rolls(s, 2);
  const P = a.need(Pools).d, before = P.mentBurst.value;
  const plan = s.magic.plan(warmth);
  ok(!plan.why && plan.reagents.power === 1 && plan.cost.mind === costOf(warmth, REAGENT_F.strong).mind, 'the plan shows the strong match and its cost');
  s.magic.cast(warmth, { kind: 'self' });
  ok(qtyOf(s, ember.uid) === 2, 'a handful of emberbloom is used up');
  ok(Math.abs(before - P.mentBurst.value - plan.cost.mind) < 1, `the mind pays the lesser cost (${before - P.mentBurst.value} of ${costOf(warmth, 1).mind})`);
  ok(/cast it over a handful of emberbloom/.test(lately(s)), `told what it was cast over (${lately(s)})`);

  // A failed casting still uses them up.
  rest(s);
  rolls(s, 100);
  s.magic.cast(warmth, { kind: 'self' });
  ok(qtyOf(s, ember.uid) === 1, 'a casting that fails uses them up all the same');
}

// ---- Guesses ---------------------------------------------------------------------------------

{
  const s = await play();
  mage(s, { transmutation: 40 });
  const a = s.player!;
  const warmth = withIngredients(known(s, 'Warmth'));
  const ember = carry(s, EMBER, 2);
  const chalk = carry(s, 'min:chalk', 2);
  rolls(s, 2);

  const right = s.magic.plan(warmth, { fire: ember.uid });
  ok(!right.why && !right.reagents.uses[0].known && right.cost.mind === costOf(warmth, 1).mind, 'a guess is allowed, and its cost shown as if it were wrong');
  const P = a.need(Pools).d, before = P.mentBurst.value;
  s.magic.cast(warmth, { kind: 'self' }, { fire: ember.uid });
  ok(Math.abs(before - P.mentBurst.value - costOf(warmth, REAGENT_F.strong).mind) < 1, 'a right guess pays the lesser cost');
  ok(s.alchemy.mine()!.knownOf(EMBER).includes('warm'), 'and teaches that emberbloom warms');
  ok(/emberbloom answers Fire: it is warming/.test(lately(s)), `told so (${lately(s)})`);

  rest(s);
  const before2 = P.mentBurst.value;
  s.magic.cast(warmth, { kind: 'self' }, { fire: chalk.uid });
  ok(qtyOf(s, chalk.uid) === 1, 'a wrong guess is used up');
  ok(Math.abs(before2 - P.mentBurst.value - costOf(warmth, 1).mind) < 1, 'and gives no help: the whole cost');
  ok(/does not answer Fire, and is wasted/.test(lately(s)), `told so (${lately(s)})`);
}

// ---- Two elements ----------------------------------------------------------------------------

{
  const s = await play();
  mage(s, { transmutation: 40 });
  const a = s.player!;
  const two = withIngredients({ ...known(s, 'Warmth'), elements: ['fire', 'earth'] });
  const ember = carry(s, EMBER, 2);
  know(s, EMBER);
  let p = spellReagents(a, two);
  ok(p.uses[1].tier === 'none' && p.costF === 1 && !p.why, 'fire answered and earth not: no less, but it can be cast');
  const iron = carry(s, 'min:iron_filings', 2);
  know(s, 'min:iron_filings');
  p = spellReagents(a, two);
  ok(p.uses[1].uid === iron.uid && p.costF === REAGENT_F.good && p.power === 0, 'iron filings answer earth (strength, fair): a third off, no step');
  s.magic.useReagents(p);
  ok(qtyOf(s, ember.uid) === 1 && qtyOf(s, iron.uid) === 1, 'each ingredient used once');
  const sound = withIngredients({ ...known(s, 'Warmth'), elements: ['fire', 'sound'] });
  const saffron = carry(s, SAFFRON, 2);
  know(s, SAFFRON);
  p = spellReagents(a, sound, { fire: saffron.uid, sound: saffron.uid });
  s.magic.useReagents(p);
  ok(qtyOf(s, saffron.uid) === 1, 'one ingredient answering two elements (courage: fire and sound) is used once');
}

// ---- Imbuing ---------------------------------------------------------------------------------

{
  const s = await play();
  mage(s, { abjuration: 30, transmutation: 30 }, 60);
  const ward = known(s, 'Ward of Fire');
  const p = spellReagents(s.player!, ward, {}, true);
  ok(!!p.why && p.uses.length === ward.elements.length, 'imbuing always wants something to lay it over');
  give(s, 'reagents');
  ok(!spellReagents(s.player!, ward, {}, true).why, 'the pouch serves');
}

// ---- The witch's gift ------------------------------------------------------------------------

{
  const s = await play();
  scholar(s);
  inTown(s, {});
  let wid = 0;
  while (!trueWitch(`hut${wid}`)) wid++;
  const hut: SitePlace = { id: `hut${wid}`, name: 'a hut', kind: 'house', role: 'witch', lon: 0, lat: 0 } as unknown as SitePlace;
  const T = s.teaching;
  const ember = carry(s, EMBER, 3);
  ok(/no herbs or reagents/.test(T.askOption(hut)?.why ?? ''), 'plants whose magic is not known are no gift');
  know(s, EMBER);
  ok(!T.askOption(hut)?.why, 'three handfuls of emberbloom, known to warm, are');
  T.ask(hut);
  ok(T.accepted(hut) && !s.player!.need(Inventory).get(ember.uid), 'given: taken on, and the three handfuls gone');
}

// ---- A4b: prices by effect ------------------------------------------------------------------

{
  ok(effectPrice('ward') === 10 && effectPrice('courage') === 8 && effectPrice('mend') === 6 && effectPrice('toxin') === 5, 'a point of warding is worth 10, of courage 8, of mending 6, of poison 5');
  ok(potionValue([{ id: 'ward', str: 3 }]) === 30 && potionValue([{ id: 'mend', str: 3 }]) === 18, 'a fair draught of warding is worth more than one of mending (30, 18)');
  ok(potionValue([{ id: 'mend', str: 4 }]) === 36, 'a strong one half again (4 × 6 × 1.5 = 36)');
  ok(potionValue([{ id: 'mend', str: 3 }], 30) === Math.round(18 * 0.7) && potionValue([{ id: 'mend', str: 3 }], 90) === 9, 'toxicity takes a tenth off for each 10, at most half');
  const rowan = INGREDIENT.get(plantIngredientId('rowan'))!, sorrel = [...INGREDIENT.values()].find((i) => i.kind === 'plant' && i.effects.length === 1 && i.effects[0].id === 'gut' && i.effects[0].str === rowan.effects[0].str);
  ok(rowan.value >= 1 && (!sorrel || rowan.value >= sorrel.value), `a warding plant is worth at least a common remedy as strong (${rowan.value}${sorrel ? ` against ${sorrel.value}` : ''})`);
  ok([...INGREDIENT.values()].every((i) => i.value >= 1), 'every ingredient is worth something');
}

// ---- A4b: who buys, and for what -------------------------------------------------------------

{
  const s = await play();
  const herb = s.alchemy.make(EMBER, 1)!, dried = s.alchemy.make(EMBER, 1, true)!, min = s.alchemy.make('min:sulphur', 1)!;
  const potion = makeItem('brew');
  potion.potion = { effects: [{ id: 'mend', str: 3 }], base: 'water', tox: 4, drink: 0, name: 'draught of mending', plural: 'draughts of mending', value: 18 };
  const poison = makeItem('brew');
  poison.potion = { effects: [{ id: 'toxin', str: 3 }], base: 'water', poison: 'nerve', tox: 30, drink: 0, name: 'draught of poison', plural: 'draughts of poison', value: 10 };
  const apothecary = new Set(['shop', 'apothecary']), market = new Set(['market']), guild = new Set(['guild', 'guild:alchemists']), witch = new Set(['house', 'witch']);
  let legal = 'c0', banned = 'c0';
  for (let i = 0; i < 50; i++) {
    if (!forbidsPoison(`c${i}`)) legal = `c${i}`;
    else banned = `c${i}`;
  }
  ok([herb, dried, min, potion].every((it) => buysAlchemy(it, apothecary, legal) === true && buysAlchemy(it, guild, legal) === true && buysAlchemy(it, witch, legal) === true), 'the apothecary, the guild and a witch buy herbs, minerals and potions');
  ok(buysAlchemy(herb, market, legal) === undefined, 'a market buys them as it buys anything');
  ok(buysAlchemy(poison, apothecary, legal) === true && buysAlchemy(poison, apothecary, banned) === false && buysAlchemy(poison, market, legal) === false && buysAlchemy(poison, witch, legal) === false, 'poison: bought by an apothecary only where the law allows it; never at a market');
  ok(alchemyOffer(potion, apothecary, 'near') === Math.floor(18 * 0.84), `the apothecary gives near a potion's worth (${alchemyOffer(potion, apothecary, 'near')} of 18)`);
  ok(alchemyOffer(poison, apothecary, 'near') === Math.floor(itemValue(poison) * 0.84 * 0.5), 'poison at half that');
  const atMarket = alchemyOffer(herb, market, 'near')!;
  ok(atMarket === Math.floor(offerPrice(itemValue(herb), herb.def, 'near', 1) * 0.5) && atMarket < (alchemyOffer(herb, apothecary, 'near') ?? 0) + 1, `a market gives half the usual for a fresh plant (${atMarket})`);
  ok(alchemyOffer(dried, market, 'near') === undefined, 'and its usual for a dried one');
}

// ---- A4b: the wares --------------------------------------------------------------------------

{
  const s = await play();
  s.alchemy.setFlora([{ name: 'yarrow', found: 'common', kind: 'herb' }, { name: 'comfrey', found: 'common', kind: 'herb' }, { name: 'willow', found: 'common', kind: 'tree' }]);
  let q = 7;
  const rnd = () => ((q = (q * 9301 + 49297) % 233280) / 233280);
  const RARE = ['min:quicksilver', 'min:cinnabar', 'min:amber'];
  let apoRare = 0, days = 0;
  for (let d = 0; d < 20; d++) {
    days++;
    const g = s.alchemy.wares(rnd, true).map((i) => i.ing);
    ok(d > 0 || RARE.every((r) => g.includes(r)), 'the guild always has quicksilver, cinnabar and amber');
    apoRare += s.alchemy.wares(rnd).filter((i) => RARE.includes(i.ing ?? '')).length;
  }
  ok(apoRare > 0 && apoRare < days * 3 * 0.5, `an apothecary has them only now and then (${apoRare} in ${days} days)`);
  let ok1 = true, first = true, local = 0, all = 0;
  for (let d = 0; d < 20; d++) {
    const pots = s.alchemy.potionWares(rnd, 'apothecary');
    if (pots.length < 1 || pots.length > 5) ok1 = false;
    if (!['mend', 'staunch', 'ease', 'fever'].some((fx) => pots[0]?.potion?.effects.some((e) => e.id === fx))) first = false;
    for (const p of pots) {
      all++;
      if (p.potion?.effects.some((e) => e.id === 'mend' || e.id === 'staunch')) local++;
    }
  }
  ok(ok1 && first, 'an apothecary has a few potions of the day, a common remedy first');
  ok(all > 0 && local > 0, `brewed from the region's plants where they serve (${local} of ${all} mend or staunch, as yarrow and comfrey do)`);
  let leaks = 0;
  for (let d = 0; d < 30; d++) for (const p of [...s.alchemy.potionWares(rnd, 'apothecary'), ...s.alchemy.potionWares(rnd, 'guild'), ...s.alchemy.potionWares(rnd, 'witch')]) if (poisonous(p)) leaks++;
  ok(leaks === 0, `nothing an apothecary, the guild or a witch who does not trust the wanderer sells is poison (${leaks})`);
  const trusted = s.alchemy.potionWares(rnd, 'witch', true);
  ok(trusted.some((p) => p.potion?.effects.some((e) => e.id === 'toxin')), `a witch who trusts the wanderer has a poison (${trusted.map((p) => p.potion?.name).join(', ')})`);
  ok(POTION_MARKUP === 2, 'potions of the day are sold at twice their worth');
}

// ---- A4b: the fence --------------------------------------------------------------------------

{
  const s = await play([person('Fen', 'pedlar', 1, 0, { note: 'secretly fences stolen goods' })]);
  scholar(s);
  const fen = [...s.people.everyone()].find((r) => r.p.id === 'Fen') as Resident;
  ok(!!fen && s.factions.fences(fen), 'one who fences stolen goods');
  const o = s.factions.poisonFor(fen);
  ok(!!o && o.item.potion!.effects.some((e) => e.id === 'toxin') && o.price === Math.round(itemValue(o.item) * 1.5), `sells a draught of poison at half again its worth (${o?.item.potion?.name}, ${o?.price})`);
  const inv = s.player!.need(Inventory), m0 = inv.money();
  s.factions.buyPoison(fen);
  const got = inv.d.items.find((i) => i.potion?.effects.some((e) => e.id === 'toxin'));
  ok(!!got && m0 - inv.money() === o!.price, 'bought');
  const worth = itemValue(got!), m1 = inv.money();
  const said = s.factions.fence(fen);
  ok(inv.money() - m1 === worth && !inv.get(got!.uid) && /full worth of the poison/.test(said), `and buys poison back at its full worth (${said})`);
}

// ---- A4b: the guild's work -------------------------------------------------------------------

{
  const s = await play();
  const { questKey } = await import('../src/game/quests/checks');
  const herb = s.alchemy.make(plantIngredientId('yarrow'), 2)!, dried = s.alchemy.make(plantIngredientId('yarrow'), 1, true)!;
  const fair = makeItem('brew');
  fair.potion = { effects: [{ id: 'mend', str: 2.6 }, { id: 'ease', str: 1 }], base: 'water', tox: 2, drink: 0, name: 'draught of mending', plural: 'draughts of mending', value: 20 };
  const weak = makeItem('brew');
  weak.potion = { effects: [{ id: 'mend', str: 2.2 }], base: 'water', tox: 2, drink: 0, name: 'weak draught of mending', plural: 'weak draughts of mending', value: 13 };
  const herbRe = new RegExp('\\|ing:plant:yarrow$'), potRe = new RegExp('^brew\\|(.*\\|)?mend=([3-9]|\\d\\d)(\\||$)');
  ok(herbRe.test(questKey(herb)) && herbRe.test(questKey(dried)) && !herbRe.test(questKey(s.alchemy.make(EMBER, 1)!)), `the guild's simples are asked for by name, fresh or dried (${questKey(herb)})`);
  ok(potRe.test(questKey(fair)) && !potRe.test(questKey(weak)), `and its potions by their effect, fair or better (${questKey(fair)}; not ${questKey(weak)})`);
  ok(questKey(makeItem('stone')) === 'stone', 'other things as before');
  const { GUILD_JOBS } = await import('../src/game/quests/tpl-guilds');
  const reagents = GUILD_JOBS.find((t) => t.id === 'guild_reagents')!, potions = GUILD_JOBS.find((t) => t.id === 'guild_potions');
  ok(reagents.simples === 'herb' && /\{herb\}/.test(reagents.text) && potions?.simples === 'potion' && /\{effect\}/.test(potions.text), 'the guild asks for a herb of the region, and for potions');
  const { makeQuest } = await import('../src/game/quests/making');
  const giver = { kind: 'place' as const, id: 'pl-alch', name: 'the Hall of the Alchemists', placeId: 'pl-alch' };
  const at = { lon: 10, lat: 50 };
  ok(makeQuest(s, reagents, giver, null, 11, at) === null, 'not asked while the region\'s plants are not known');
  s.alchemy.setFlora([{ name: 'garlic', found: 'common', kind: 'herb', season: 'spring' }, { name: 'yarrow', found: 'common', kind: 'herb' }, { name: 'willow', found: 'common', kind: 'tree' }]);
  const q = makeQuest(s, reagents, giver, null, 11, at);
  const season = s.sky.snowCm >= 10 ? 'winter' : s.sky.season;
  ok(!!q && (q.words.herbId === plantIngredientId('yarrow') || (season === 'spring' && q.words.herbId === plantIngredientId('garlic'))) && /handfuls of /.test(q.text ?? JSON.stringify(q)), `the guild asks for a plant of the region in season, not a tree (${q?.words.herb} in ${season})`);
  const qp = makeQuest(s, potions!, giver, null, 12, at);
  ok(!!qp && !!ALCH_EFFECT.get(qp.words.effectId) && qp.reward.copper >= 10 + 25 * 2, `and for potions of an effect (${qp?.words.effect}, ${qp?.reward.copper} copper)`);
}

// ---- A4d: teaching ---------------------------------------------------------------------------

{
  const s = await play();
  scholar(s);
  const site = inTown(s, {});
  s.alchemy.setFlora([
    { name: 'yarrow', found: 'common', kind: 'herb' }, { name: 'comfrey', found: 'common', kind: 'herb' },
    { name: 'foxglove', found: 'common', kind: 'herb' }, { name: 'mandrake', found: 'rare', kind: 'herb' }, { name: 'willow', found: 'common', kind: 'tree' },
  ]);
  const apo = { id: 'pl-apo', name: 'the apothecary', kind: 'shop', role: 'apothecary', lon: 0, lat: 0 } as unknown as SitePlace;
  const guild = { id: 'pl-gld', name: 'the Hall of the Alchemists', kind: 'guild', role: 'guild:alchemists', lon: 0, lat: 0 } as unknown as SitePlace;
  let wid = 0;
  while (!trueWitch(`hut${wid}`)) wid++;
  const hut = { id: `hut${wid}`, name: 'a hut', kind: 'house', role: 'witch', lon: 0, lat: 0 } as unknown as SitePlace;
  const T = s.teaching;
  const keys = (pl: SitePlace) => T.teachables(pl, site).map((t) => t.key);
  const Y_ = `ingredient:${plantIngredientId('yarrow')}`, F_ = `ingredient:${plantIngredientId('foxglove')}`, M_ = `ingredient:${plantIngredientId('mandrake')}`;
  ok(keys(apo).includes(Y_) && !keys(apo).includes(F_), 'the apothecary teaches what the region\'s remedies are good for, not its poisons');
  ok(keys(hut).includes(F_) && keys(hut).includes(M_) && !keys(hut).includes(Y_), 'a witch teaches the ill and uncanny plants');
  ok(keys(guild).includes(Y_) && keys(guild).includes(F_) && keys(guild).includes('ingredient:min:sulphur') && !keys(apo).includes('ingredient:min:sulphur'), 'the guild teaches any plant of the region, and the minerals');
  ok(!keys(apo).some((k) => k.includes('willow')), 'not trees');
  const price = (pl: SitePlace, k: string) => T.teachables(pl, site).find((t) => t.key === k)!.price;
  ok(price(guild, 'ingredient:min:quicksilver') === 2 * price(guild, 'ingredient:min:sulphur'), `a rare mineral twice the price (${price(guild, 'ingredient:min:quicksilver')}, ${price(guild, 'ingredient:min:sulphur')})`);
  ok(price(hut, M_) > price(hut, F_), 'a rare plant dearer');

  const inv = s.player!.need(Inventory), m0 = inv.money(), p = price(apo, Y_);
  await T.teach(apo, site, Y_, (sec) => s.advance(sec));
  const al = s.alchemy.mine()!;
  ok(al.knownOf(plantIngredientId('yarrow')).length === 2 && m0 - inv.money() === p && al.howOf(plantIngredientId('yarrow'), 'staunch') === 'taught', `taught: every effect of yarrow, paid (${p})`);
  ok(!keys(apo).includes(Y_), 'and not offered again');
  ok(s.alchemy.journal().some((j) => /yarrow/.test(j.name) && j.effects.some((e) => /\(taught\)/.test(e))), `the journal tells how it was learnt (${s.alchemy.journal().find((j) => /yarrow/.test(j.name))?.effects.join(', ')})`);

  // Brews.
  const brewAt = (pl: SitePlace, fx: string) => T.teachables(pl, site).find((t) => t.key === `brew:${fx}`);
  s.player!.need(Skills).d.levels.alchemy = 0;
  ok(!!brewAt(apo, 'mend') && /Alchemy 5/.test(brewAt(apo, 'mend')!.why ?? ''), `the apothecary teaches a remedy's brew, to one with a little Alchemy (${brewAt(apo, 'mend')?.label})`);
  s.player!.need(Skills).d.levels.alchemy = 10;
  ok(!brewAt(apo, 'mend')!.why && /comfrey|yarrow/.test(brewAt(apo, 'mend')!.label), `from the region's own plants (${brewAt(apo, 'mend')!.label})`);
  ok(!brewAt(apo, 'ward') && !!brewAt(guild, 'ward'), 'the dearer potions at the guild');
  ok(/only to one she has taken as a pupil/.test(brewAt(hut, 'ward')?.why ?? ''), 'a witch\'s brews only to her pupil');
  const before = (al.d.brews ?? []).length;
  await T.teach(apo, site, 'brew:mend', (sec) => s.advance(sec));
  ok((al.d.brews ?? []).length === before + 1 && !brewAt(apo, 'mend'), 'a brew taught is kept with the brews, to make again');
  ok(s.alchemy.brews().length > 0, 'and can be made from the brewing window');
}

// ---- A4d: books ------------------------------------------------------------------------------

{
  const s = await play();
  scholar(s);
  const herbal = makeItem('herbal');
  herbal.herbs = [plantIngredientId('yarrow'), plantIngredientId('foxglove')];
  const lore = s.alchemy.bookLore(herbal) ?? '';
  const al = s.alchemy.mine()!;
  ok(/virtues/.test(lore) && al.knownOf(plantIngredientId('yarrow')).length === 2 && al.howOf(plantIngredientId('foxglove'), 'toxin') === 'read', `an herbal tells the two strongest virtues of the plants of the country it was bought in (${lore.trim()})`);
  ok(s.alchemy.bookLore(herbal) === null, 'once');
  const book = makeItem('alchemy_book');
  const said = s.alchemy.bookLore(book) ?? '';
  const minerals = [...INGREDIENT.values()].filter((i) => i.kind === 'mineral');
  ok(minerals.every((i) => al.knownOf(i.id).length === i.effects.length), `a book of alchemy tells every virtue of every mineral (${said.trim()})`);
  ok((al.d.brews ?? []).length >= 3, `and sets out brews (${(al.d.brews ?? []).map((b) => b.name).join(', ')})`);
  const s2 = await play();
  s2.player!.need(Skills).d.languages = {};
  ok(s2.alchemy.bookLore(makeItem('alchemy_book')) === null, 'not for one who cannot read');
}

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nall alchemy world tests passed');
