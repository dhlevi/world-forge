/**
 * Makes a world and a few quick-start characters, prints them, and checks them: each is whole,
 * saves and loads the same, and the same seed makes the same character; and the messaging service
 * delivers in order (npx tsx apps/game/scripts/creation-test.ts; exits non-zero on a failure).
 */
import { generateWorld } from '@worldforge/core/gen/world';
import { CULTURES } from '@worldforge/core/names/cultures';
import { personName } from '@worldforge/core/lore/names';
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { baronyAt } from '@worldforge/core/export/gamedata';
import { catalogue, cultureOf, regionAt } from '../src/worker/catalogue';
import { quickStart } from '../src/actors/creation/random';
import { scenariosFor } from '../src/actors/creation/scenarios';
import { bodyMods } from '../src/actors/checks';
import { glareFrom, setGlare } from '../src/actors/daylight';
import { deepTowns } from '@worldforge/core/towns/deep-towns';
import { resolve, buildActor, trackOptions } from '../src/actors/creation/resolve';
import { Actor } from '../src/actors/actor';
import { figureOf } from '../src/actors/figure';
import { FIGURE_KINDS, WEAR_SHAPE as SHAPE, WEAR_SHAPES, WEAR_SLOTS as SLOTS, figureLayers } from '@worldforge/core/local/figures';
import { ITEMS } from '../src/actors/items/defs';
const KINDS = new Set<string>(FIGURE_KINDS.map((k) => k.name));
import { Body, BODY_TYPE, History, Identity, Skills, Traits, moneyText } from '../src/actors/components';
import { tieCards } from '../src/game/town/person-card';
import { Health } from '../src/actors/health';
import { PORTRAIT_PX, paintPortrait, portraitOf } from '../src/game/draw/portrait';
import { Inventory } from '../src/actors/items/inventory';
import { FOLK } from '../src/actors/data/folk';
import { tracksFor } from '../src/actors/data/occupations';
import { itemName } from '../src/actors/items/item';
import '../src/actors/cast';
import type { StartSite } from '../src/worker/protocol';
import { MessageDispatcher } from '../src/engine/messages';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  if (!cond) console.log(`FAIL ${what}`);
  else if (process.env.VERBOSE) console.log(`ok   ${what}`);
  if (!cond) failures++;
};
let checks = 0;
/** Equal once item ids (unique by design) are numbered in the order they appear. */
const sameBut = (x: unknown, y: unknown) => {
  const norm = (v: unknown) => {
    const ids = new Map<string, number>();
    return JSON.stringify(v).replace(/"(uid|parent)":"([^"]+)"/g, (_m, k: string, id: string) => {
      if (!ids.has(id)) ids.set(id, ids.size);
      return `"${k}":"#${ids.get(id)}"`;
    });
  };
  return norm(x) === norm(y);
};
const check = (cond: boolean, what: string) => {
  checks++;
  ok(cond, what);
};

const w = generateWorld({ seed: process.argv[2] ?? 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
const realmAt = (lon: number, lat: number) => {
  let u = w.politics.units[baronyAt(w, lon, lat)];
  for (let g = 0; u && u.parent >= 0 && g < 12; g++) u = w.politics.units[u.parent];
  return u;
};
const starts: StartSite[] = w.settlements.filter((s) => s.tier !== 'village').sort((a, b) => b.population - a.population).map((s) => {
  const r = realmAt(s.lon, s.lat);
  return { id: s.id, name: s.name ?? s.id, tier: s.tier, population: s.population, lon: s.lon, lat: s.lat, realm: r?.name, realmId: r?.id, culture: CULTURES[cultureOf(w, s) ?? 0]?.name, cultureIndex: cultureOf(w, s), coastal: !!s.coastal, university: !!s.university, region: regionAt(w, s.lon, s.lat) };
});
const t0 = performance.now();
const cat = catalogue(w);
console.log(`Catalogue: ${cat.cultures.length} cultures, ${cat.realms.length} realms, year ${cat.year}, ${(performance.now() - t0).toFixed(0)} ms`);
for (const n of [0, 5, 17, 40, 90]) {
  const home = starts[Math.min(n, starts.length - 1)];
  const ci = home.cultureIndex ?? cat.cultures[0].index;
  const r = mulberry32(hashString(`seed${n}#names#${ci}`));
  const names = { male: [] as ReturnType<typeof personName>[], female: [] as ReturnType<typeof personName>[] };
  for (let i = 0; i < 24; i++) { names.male.push(personName(ci, false, r)); names.female.push(personName(ci, true, r)); }
  const world = { catalogue: cat, starts, names };
  const ch = quickStart(`seed${n}`, ci, home.id, world);
  const res = resolve(ch, world);
  const a = buildActor(res);
  const back = Actor.fromJSON(JSON.parse(JSON.stringify(a.toJSON())));
  const id = back.need(Identity).d, T = back.need(Traits).d, S = back.need(Skills);
  console.log(`\n== ${id.full}, ${id.female ? 'woman' : 'man'} of ${id.people} (${id.folk}), ${id.age}, ${res.family.standing.name}, home ${id.homeName} (${res.home.tier}), faith ${id.faith}`);
  console.log('Cards:', res.cards.map((c) => `${c.draw.position}:${c.card.name}${c.draw.reversed ? ' (rev)' : ''}`).join(', '));
  console.log('Traits:', Object.entries(T.traits).map(([k, v]) => `${k.slice(0, 3)} ${v}`).join(' '), '| luck rest', T.luckRest);
  console.log('Skills:', S.known().slice(0, 8).map((s) => `${s.name} ${s.level.toFixed(0)}`).join(', '));
  console.log('Languages:', Object.values(S.d.languages).map((l) => `${l.name} ${l.speak}/${l.read}`).join(', '), '| knowledge', Object.values(S.d.knowledge).map((k) => `${k.kind}:${k.of} ${k.level.toFixed(0)}`).join(', '));
  const inv = back.need(Inventory);
  console.log('Money:', moneyText(res.copper), '| load', JSON.stringify(inv.loadInfo()));
  for (const it of inv.d.items) console.log('   ', itemName(it), '-', inv.where(it.loc), it.quality, it.make ?? '');
  if (res.leftBehind.length) console.log('   left behind:', res.leftBehind.map((i) => itemName(i)).join(', '));
  console.log('Look:', res.look.heightCm, 'cm', res.look.weightKg, 'kg', res.look.build, res.look.skin[1], 'skin,', res.look.hair[1], res.look.hairStyle, 'hair, beard', res.look.beard);
  console.log('Knows: home', res.knowledge.homeRadiusM, 'm; roads', res.knowledge.roads.length, '; places', res.knowledge.places.length);
  for (const b of res.biography) console.log(`  ${b.age}: ${b.text}`);
  console.log('Open next:', trackOptions(res).filter((o) => !o.reason).map((o) => o.track.name).join(', '));
  check(JSON.stringify(back.toJSON()) === JSON.stringify(a.toJSON()), `${id.full}: saves and loads the same`);
  check(id.full.trim().length > 0 && id.age >= 14, `${id.full}: has a name and an adult's age`);
  check(S.known().length > 0 && Object.keys(S.d.languages).length > 0, `${id.full}: has skills and a language`);
  check(inv.d.items.some((i) => i.loc?.at === 'worn') && inv.loadInfo().load !== 'overloaded', `${id.full}: is dressed, and can carry what they have`);
  // Their figure on the map (game/figure.ts): their kind, looks and what they wear.
  const fig = figureOf(back);
  console.log('Figure:', fig.kind, fig.female ? 'female' : 'male', fig.skin, `hair ${fig.hair.style} ${fig.hair.colour}, beard ${fig.beard.style};`, fig.wear.map((x) => `${x.shape} ${x.colour}`).join(', '));
  check(KINDS.has(fig.kind) && fig.wear.some((x) => x.shape === 'tunic' || x.shape === 'dress' || x.shape === 'robe') && fig.wear.some((x) => x.shape === 'boots' || x.shape === 'shoes' || x.shape === 'sandals'), `${id.full}: drawn as a ${fig.kind}, dressed and shod`);
  check(fig.wear.every((x, i) => i === 0 || SLOTS.indexOf(SHAPE.get(fig.wear[i - 1].shape)!.slot) < SLOTS.indexOf(SHAPE.get(x.shape)!.slot)), `${id.full}: one garment to a place on the figure, in drawing order`);
  // Their body: its type, the parts of their sex, and their portrait (game/draw/portrait.ts).
  const body = back.need(Body), plan = back.need(Health).plan;
  console.log('Body:', body.type.name, `(${res.look.build})`);
  check(!!body.d.type && BODY_TYPE.has(body.d.type) && body.type.id === res.look.type.id, `${id.full}: has a body type`);
  check(plan.some((p) => p.sex === (id.female ? 'f' : 'm')) && !plan.some((p) => p.sex === (id.female ? 'm' : 'f')), `${id.full}: has the body of their sex`);
  const spec = portraitOf(back);
  check(paintPortrait(spec).length === PORTRAIT_PX * PORTRAIT_PX * 4 && spec.kind === fig.kind && spec.type === body.type.id && spec.grime === 0 && spec.blood === 0, `${id.full}: has a portrait, clean and whole`);
  // The people of their life (game/town/person-card.ts): everyone named has a card and a portrait; the dead are faded.
  const people = tieCards(back.need(History).d.ties, id.people);
  console.log('People:', people.cards.map((c) => `${c.name} (${c.lines.join(' ')})`).join('; '));
  check(people.cards.length > 0 && people.cards.every((c) => !!c.portrait && c.sections.length >= 2) && people.cards.some((c) => /father/.test(c.lines[0])), `${id.full}: the people of their life have portraits (${people.cards.length})`);
  check(new Set(people.cards.map((c) => c.name)).size === people.cards.length && people.cards.every((c) => !!c.faded === res.ties.some((t) => t.name === c.name && t.alive === false)), `${id.full}: one card a person, the dead shown so`);
  const father = res.ties.find((t) => t.kind === 'parent' && !t.who?.female)?.who;
  check(!!father && father.age > id.age + 15 && father.skin === res.look.skin[0], `${id.full}: their father is older, and of their colouring`);
  // The same choices make the same person.
  const again = buildActor(resolve(quickStart(`seed${n}`, ci, home.id, world), world));
  check(sameBut(again.toJSON().components, a.toJSON().components), `${id.full}: the same seed makes the same character (item ids aside)`);
}
// Careers that fight and travel (from play, 4 December 2026): soldiers and adventurers begin armoured
// and better at arms; an adventurer knows the roads and places of the region about home.
{
  const home = starts[Math.min(5, starts.length - 1)];
  const ci = home.cultureIndex ?? cat.cultures[0].index;
  const r = mulberry32(hashString(`career#names#${ci}`));
  const names = { male: [] as ReturnType<typeof personName>[], female: [] as ReturnType<typeof personName>[] };
  for (let i = 0; i < 24; i++) { names.male.push(personName(ci, false, r)); names.female.push(personName(ci, true, r)); }
  const world = { catalogue: cat, starts, names };
  const as = (track: string) => {
    const ch = { ...quickStart('career', ci, home.id, world), female: false, terms: [{ track }, { track }] } as Parameters<typeof resolve>[0];
    const res = resolve(ch, world);
    const a = buildActor(res);
    const S = a.need(Skills), inv = a.need(Inventory);
    const martial = ['longblades', 'shortblades', 'axes', 'polearms', 'clubs', 'shield', 'dodge', 'archery', 'brawling'].reduce((t, k) => t + (S.level(k) ?? 0), 0);
    return { res, martial, gear: inv.d.items.map((i) => itemName(i).toLowerCase()) };
  };
  const trade = as('trades'), soldier = as('military'), adv = as('adventuring');
  console.log(`\nCareers: trades martial ${trade.martial.toFixed(0)}, military ${soldier.martial.toFixed(0)}, adventuring ${adv.martial.toFixed(0)}`);
  console.log('  adventurer:', adv.gear.join(', '), '| knows home', adv.res.knowledge.homeRadiusM, 'm, roads', adv.res.knowledge.roads.length, ', places', adv.res.knowledge.places.length);
  check(adv.res.terms.every((t) => t.track.id === 'adventuring' && !t.blocked), `an adventurer's terms are served (${adv.res.terms.map((t) => t.track.ranks[t.rank]).join(', ')})`);
  check(soldier.martial > trade.martial * 1.3 && adv.martial > trade.martial * 1.3, 'soldiers and adventurers are better at arms than tradesfolk');
  const has = (gear: string[], re: RegExp) => gear.some((g) => re.test(g));
  check(has(soldier.gear, /coif|mail|padded|helm/) && has(adv.gear, /jerkin|mail/), 'and begin with armour');
  check(has(adv.gear, /torch|lantern/) && has(adv.gear, /rope/), 'an adventurer carries torches and rope');
  check(adv.res.knowledge.homeRadiusM > trade.res.knowledge.homeRadiusM && adv.res.knowledge.places.length >= trade.res.knowledge.places.length, 'and knows more of the region about home');
}
// A mage's school chosen for each term (from play, 13 December 2026): one term in Evocation, the next in Necromancy.
{
  const home = starts.find((x) => x.tier === 'city') ?? starts[0];
  const ci = home.cultureIndex ?? cat.cultures[0].index;
  const r = mulberry32(hashString(`mage#names#${ci}`));
  const names = { male: [] as ReturnType<typeof personName>[], female: [] as ReturnType<typeof personName>[] };
  for (let i = 0; i < 24; i++) { names.male.push(personName(ci, false, r)); names.female.push(personName(ci, true, r)); }
  const world = { catalogue: cat, starts, names };
  // (A seed whose child was taught to read: a mage must.)
  const tryMage = (seed: string) => {
    const base = quickStart(seed, ci, home.id, world);
    const ch = { ...base, female: false, spend: { ...base.spend, intelligence: 6, willpower: 6 }, terms: [{ track: 'magic', choice: 'evocation' }, { track: 'magic', choice: 'necromancy' }] } as Parameters<typeof resolve>[0];
    return resolve(ch, world);
  };
  let res = tryMage('mage0');
  for (let i = 1; i < 40 && res.terms.some((t) => t.blocked); i++) res = tryMage(`mage${i}`);
  const S = buildActor(res).need(Skills);
  const served = res.terms.filter((t) => t.track.id === 'magic' && !t.blocked).length;
  check(served === 2, `both terms of magic are served (${res.terms.map((t) => (t.blocked ? `blocked: ${t.text.join(' ')}` : t.track.ranks[t.rank])).join('; ')})`);
  if (served === 2) {
    check((S.level('spell.evocation') ?? 0) > 0 && (S.level('spell.necromancy') ?? 0) > 0, `each term teaches its own school (Evocation ${S.level('spell.evocation')?.toFixed(0)}, Necromancy ${S.level('spell.necromancy')?.toFixed(0)})`);
    check(res.biography.some((b) => /turned to the study of Necromancy/.test(b.text)), 'and the life story tells of the turn');
  }
}
// The deep folk's own trades (from play, 4 December 2026): fungus farmers, grub ranchers, lamplighters.
{
  const deepRanks = tracksFor(true).flatMap((t) => t.ranks).join(', ');
  check(/Fungus farmer/.test(deepRanks) && /Grub rancher/.test(deepRanks) && /Lamplighter/.test(deepRanks) && !/Ploughman|Plowman/.test(deepRanks), `the deep folk follow trades of the deep (${tracksFor(true).map((t) => t.name).join(', ')})`);
  check(!tracksFor(false).flatMap((t) => t.ranks).includes('Grub rancher'), 'and the surface folk do not');
}
// Messaging: delayed delivery in order, direct and broadcast.
const bus = new MessageDispatcher();
const got: string[] = [];
const note = (id: string) => ({ id, text: '', value: 0 });
bus.on('actor.moodlet', (p) => got.push(`changed ${p.id}`));
bus.send('actor.moodlet', note('3'), { delay: 60 });
bus.send('actor.moodlet', note('1'));
bus.send('actor.moodlet', note('2'), { delay: 30 });
bus.update(29); bus.update(31); bus.update(100);
console.log('\nMessages:', got.join(', '), '| pending', bus.pending);
check(got.join(', ') === 'changed 1, changed 2, changed 3' && bus.pending === 0, 'messages are delivered at their time, in order');

// The peoples of the deep (docs/design/underworld.md, U7): in the catalogue, from their cities below,
// beginning there or in exile, and dazzled by the daylight.
{
  const deepCul = cat.cultures.filter((c) => c.deep);
  check(new Set(deepCul.map((c) => c.folk)).size === 4, `the four peoples of the deep may be chosen (${deepCul.map((c) => `${c.name}, ${c.folk}`).join('; ')})`);
  const dstarts: StartSite[] = deepTowns(w.raster.underworld!).map((d) => ({ id: d.id, name: d.name ?? d.id, tier: d.tier, population: d.population, lon: d.lon, lat: d.lat, culture: CULTURES[d.culture ?? 0]?.name, cultureIndex: d.culture, coastal: false, deep: { node: d.deep!.node, z: d.deep!.z } }));
  for (const folk of ['Shadow elves', 'Grey dwarves', 'Deep gnomes', 'Fungus folk']) {
    const cul = deepCul.find((c) => c.folk === folk)!;
    const home = dstarts.find((d) => d.cultureIndex === cul.index)!;
    const r = mulberry32(hashString(`deep#names#${cul.index}`));
    const names = { male: [] as ReturnType<typeof personName>[], female: [] as ReturnType<typeof personName>[] };
    for (let i = 0; i < 24; i++) { names.male.push(personName(cul.index, false, r)); names.female.push(personName(cul.index, true, r)); }
    const world = { catalogue: cat, starts: [...starts, ...dstarts], names };
    const ch = quickStart(`deep${folk}`, cul.index, home.id, world);
    const res = resolve(ch, world);
    const a = buildActor(res);
    check(res.home.id === home.id && res.scenarios.map((x) => x.id).join() === 'arrive,hunter,exile', `${folk}: born in ${home.name}, a city of the deep; begins there, as a hunter, or in exile (${res.scenarios.map((x) => x.id).join(', ')})`);
    check(!starts.length || !scenariosFor(false).some((x) => x.id === 'exile'), 'exile is offered only to the peoples of the deep');
    // Their size: as their folk (not shrunk twice); their gear made to it, and not a burden.
    {
      const fk = FOLK[folk], li = a.need(Inventory).loadInfo();
      const tunic = a.need(Inventory).d.items.find((i) => i.def === 'tunic' || i.def === 'dress');
      check(Math.abs(res.look.heightCm / fk.height[ch.female ? 1 : 0] - 1) < 0.2 && li.load !== 'overloaded' && (folk !== 'Deep gnomes' || !!tunic?.small), `${folk}: ${res.look.heightCm} cm, ${res.look.weightKg} kg; carrying ${li.kg} kg (${li.load}, ${li.comfortable} kg comfortable)${tunic?.small ? ', their clothes made small' : ''}`);
    }
    setGlare(a, 0);
    const before = bodyMods(a, 'archery').find((m) => /daylight/.test(m.why));
    setGlare(a, glareFrom(1, false));
    const full = bodyMods(a, 'archery').find((m) => /daylight/.test(m.why));
    setGlare(a, glareFrom(1, true));
    const hood = bodyMods(a, 'archery').find((m) => /daylight/.test(m.why));
    check(!before && !!full && full.value < 0 && (!hood || hood.value > full.value) && glareFrom(0.45, false) === 0, `${folk}: in full daylight, ${full?.why} (${full?.value}); under a hood ${hood?.value ?? 0}; at dusk, nothing`);
  }
  const human = buildActor(resolve(quickStart('human', starts[0].cultureIndex!, starts[0].id, { catalogue: cat, starts, names: null }), { catalogue: cat, starts, names: null }));
  setGlare(human, 1);
  check(!bodyMods(human, 'archery').some((m) => /daylight/.test(m.why)), 'the surface peoples are not troubled by the daylight');
}

// Tongues picked up in a life: in a city of many peoples, and by one that trades, travels or studies.
{
  const world = { catalogue: cat, starts, names: null }, cities = starts.filter((x) => x.tier === 'city' && cat.cultures.some((c) => c.index === x.cultureIndex));
  const life = (track: string, n: number) => {
    let got = 0, most = 0, good = true, told = true;
    for (let i = 0; i < n; i++) {
      const home = cities[i % cities.length], ch = { ...quickStart(`tongue${i}`, home.cultureIndex!, home.id, world), terms: [0, 1, 2].map(() => ({ track: track as never })) };
      const res = resolve(ch, world), l = Object.entries(buildActor(res).need(Skills).d.languages).filter(([k]) => k !== String(home.cultureIndex));
      if (l.length) got++;
      most = Math.max(most, l.length);
      good &&= l.every(([, x]) => x.speak >= 20 && x.speak <= 60);
      told &&= l.every(([, x]) => res.biography.some((b) => b.text.includes(x.name)));
      if (i < 5) check(sameBut(resolve(ch, world), res), `${track}: the same life, the same tongues`);
    }
    check(good && told && most <= 3, `${track}: enough to talk in, told of in the life, and three at most (${most})`);
    return got / n;
  };
  const trader = life('trades', 90), scholar = life('academia', 90), farmer = life('farming', 90);
  check(trader > farmer + 0.1 && scholar > farmer + 0.1 && farmer > 0.05 && farmer < 0.75, `another tongue: ${Math.round(trader * 100)} in 100 traders, ${Math.round(scholar * 100)} scholars, ${Math.round(farmer * 100)} of those who farmed, all born in cities`);
}

// Every worn garment is drawn on the figure as a shape (or deliberately not: underclothes, jewellery).
const HIDDEN = new Set(['undershirt', 'braies', 'socks', 'bracers', 'vambraces', 'greaves']);
const undrawn = ITEMS.filter((d) => d.wear?.regions && !d.figure && !HIDDEN.has(d.id)).map((d) => d.id);
check(undrawn.length === 0, `every garment is drawn on the figure${undrawn.length ? ` (not: ${undrawn.join(', ')})` : ''}`);
const layerNames = figureLayers().map((l) => l.name);
check(new Set(layerNames).size === layerNames.length && WEAR_SHAPES.every((w) => layerNames.includes(`wear_${w.name}`)), `the figure's layers are named once each (${layerNames.length} layers)`);
console.log(failures ? `\n${failures} of ${checks} checks FAILED` : `\nAll ${checks} checks passed`);
if (failures) process.exitCode = 1;
