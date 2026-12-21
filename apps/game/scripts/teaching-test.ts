/**
 * Magic, stage M2 (docs/design/magic.md; rules/teaching.ts, game/magic/teaching.ts): who may begin magic;
 * the parts' hours and a college's ranks; the schools each kind of teacher knows; the world's view
 * of each school; a college joined and its parts taught by rank, with treatises for its members; a
 * tower's master and a true witch taking a pupil; the crafts' taught recipes, taught and worked out;
 * a found spell book filled and its spells decoded; and magic worked where it is feared or
 * forbidden: the crime, its sentence, and a name as a mage.
 * npx tsx apps/game/scripts/teaching-test.ts (exits non-zero on a failure).
 */
import { CHUNK } from '@worldforge/core/local/chunk';
import { CODEX, FOLIO, GRAND, GRIMOIRE, HIGHBOOK, LAST, LIBRAM, PRIMER, SEAL, TOME } from '../src/rules/cantrips';
import { G } from '@worldforge/core/local/tiles';
import { hashString } from '@worldforge/core/gen/rng';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { Needs } from '../src/actors/needs';
import { makeItem } from '../src/actors/items/item';
import { Learnt, Magic, Pools, Skills, Traits, type SpellData } from '../src/actors/components';
import { RECIPE } from '../src/rules/crafting';
import { SCHOOLS } from '../src/rules/magic';
import {
  canWorkOut, knowsRecipe, partHours, rankFor, schoolsTaught, stanceFor, stancesFor, treatisePart, trueWitch, whyNotBegin,
} from '../src/rules/teaching';
import { REP_TYPES } from '../src/world/reputation';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { PlacedPerson, SiteInfo, SitePlace, StartSite } from '../src/worker/protocol';
import { CAMPS, failures, FX, FY, ok } from './harness';


const fixture = CAMPS;
const [X, Y] = [FX, FY];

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

// ---- The rules -------------------------------------------------------------------------------

{
  const s = await play();
  scholar(s, 12, 15);
  ok(!!whyNotBegin(s.player!), 'Intelligence 12: magic cannot be begun');
  scholar(s, 13, 13);
  ok(whyNotBegin(s.player!) === null, 'Intelligence and Willpower 13: it can');
  ok(partHours('elements', 'fire') === 12 && partHours('effects', 'harm') >= 4 && partHours('emits', 'self') >= 2, `a part's hours by its weight (fire ${partHours('elements', 'fire')})`);
  ok(rankFor('elements', 'fire') === 0 && rankFor('elements', 'mind') === 1 && rankFor('effects', 'bind') === 2 && rankFor('elements', 'time') === 3, 'a college opens the parts by rank');
  const col = schoolsTaught('college', 'pX'), tow = schoolsTaught('tower', 'pX');
  ok(col.length >= 6 && col.length <= 8 && tow.length >= 2 && tow.length <= 4, `a college teaches ${col.length} schools, a tower ${tow.length}`);
  ok(JSON.stringify(schoolsTaught('college', 'pX')) === JSON.stringify(col), 'the same schools each time for a place');
  ok(schoolsTaught('witch', 'any').join() === 'necromancy,enchantment,transmutation,restoration', 'a witch teaches the four old schools');
  const church = { id: 3, family: 'church', tenets: [], zeal: 1 };
  ok(stanceFor(church, 'necromancy') === 'forbidden' || stanceFor(church, 'necromancy') === 'feared', `a faith of one god forbids witchcraft (${stanceFor(church, 'necromancy')})`);
  const witchy = { id: 4, family: 'spirits', tenets: ['witchcraft'], zeal: 1 };
  ok(['embraced', 'tolerated'].includes(stanceFor(witchy, 'necromancy')), `a faith that holds witchcraft embraces it (${stanceFor(witchy, 'necromancy')})`);
  ok(stanceFor(null, 'evocation') === 'tolerated', 'no faith known: tolerated');
  ok(Object.keys(stancesFor(church)).length === SCHOOLS.length, 'a stance on every school');
  const tp = treatisePart('abc');
  ok(JSON.stringify(tp) === JSON.stringify(treatisePart('abc')) && rankFor(tp.kind, tp.id) <= 2, 'a found treatise teaches the same part each time, not the rarest');
  ok((REP_TYPES as readonly string[]).includes('mage'), 'a name as a mage is kept');
}

// ---- A college ---------------------------------------------------------------------------------

{
  const s = await play();
  scholar(s);
  const college: SitePlace = { id: 'pl-col', name: "The Mages' Guild", kind: 'guild', role: 'guild:mages', lon: 0, lat: 0 } as unknown as SitePlace;
  const site = inTown(s, { places: [college] });
  const T = s.teaching;
  ok(T.teacherAt(college) === 'college', 'a mages\' guild teaches as a college');
  ok(/members/.test(T.whyNotTaught(college) ?? ''), `not a member: not taught (${T.whyNotTaught(college)})`);
  ok(T.teachables(college, site).filter((t) => t.kind === 'part').every((t) => !!t.why), 'its parts offered, but not yet to the wanderer');
  const join = s.factions.joinOptions(college).find((o) => o.id === 'join:college:pl-col');
  ok(!!join && !join.why, `the college can be joined (${join?.label}; ${join?.why ?? 'no bar'})`);
  s.factions.joinAt(college, 'join:college:pl-col');
  ok(T.accepted(college) && T.whyNotTaught(college) === null, 'a member is taught');
  const parts = T.teachables(college, site).filter((t) => t.kind === 'part');
  const open = parts.find((t) => !t.why), shut = parts.find((t) => /journeymen|masters|wardens/.test(t.why ?? ''));
  ok(!!open, `an apprentice's part is open (${open?.label})`);
  ok(!!shut || parts.every((t) => !t.why), `a higher rank's part is shut to an apprentice (${shut?.label ?? 'none taught here'})`);
  const money = s.player!.need(Inventory).money(), t0 = s.game.time;
  const learnt = await T.teach(college, site, open!.key, (sec) => s.advance(sec));
  const [, kind, id] = open!.key.split(':') as [string, 'elements' | 'effects' | 'emits', string];
  ok(learnt && !!s.player!.get(Magic)?.knows(kind, id), `the part is learnt (${open!.label})`);
  ok(s.player!.need(Inventory).money() < money && s.game.time - t0 >= open!.hours * 3600 - 2, `paid for (${money - s.player!.need(Inventory).money()} copper), and the hours passed`);
  ok(!T.teachables(college, site).some((t) => t.key === open!.key), 'a part known is no longer offered');
  const tr = T.teachables(college, site).find((t) => t.kind === 'treatise' && !t.why);
  ok(!!tr, `a member may buy a treatise (${tr?.label}, ${tr?.price} copper)`);
  await T.teach(college, site, tr!.key);
  const book = s.player!.need(Inventory).d.items.find((i) => i.def === 'treatise');
  ok(!!book?.part, `the treatise is carried (${book?.name})`);
  ok(T.whyNotStudy(book!) === null, 'and can be studied');
  await T.studyTreatise(book!);
  ok(!!s.player!.get(Magic)?.knows(book!.part!.kind, book!.part!.id), 'studied through, its part is known');
  ok(T.spellSkillsAt(college)!.length >= 6, 'its spell lessons are those of the schools it teaches');
}

// ---- A tower's master and a true witch -------------------------------------------------------

{
  const s = await play();
  scholar(s);
  const tower: SitePlace = { id: 'pl-tow', name: 'The Grey Tower', kind: 'guild', role: 'magetower', lon: 0, lat: 0 } as unknown as SitePlace;
  inTown(s, { places: [tower] });
  const T = s.teaching;
  ok(T.teacherAt(tower) === 'tower' && !T.accepted(tower), 'a tower has a master, who has not taken the wanderer');
  rolls(s, 99);
  T.ask(tower);
  ok(!T.accepted(tower), 'a word that does not persuade: not taken');
  ok(/again today/.test(T.askOption(tower)?.why ?? ''), 'and not asked again the same day');
  s.advance(86400);
  rolls(s, 2);
  const money = s.player!.need(Inventory).money();
  T.ask(tower);
  ok(T.accepted(tower) && money - s.player!.need(Inventory).money() === 100, 'the next day, persuaded: taken on, for the fee');

  let wid = 0;
  while (!trueWitch(`hut${wid}`)) wid++;
  const hut: SitePlace = { id: `hut${wid}`, name: 'a hut', kind: 'house', role: 'witch', lon: 0, lat: 0 } as unknown as SitePlace;
  const plain: SitePlace = { id: `hut${wid + 1}`, name: 'a hut', kind: 'house', role: 'witch', lon: 0, lat: 0 } as unknown as SitePlace;
  ok(T.teacherAt(hut) === 'witch' && (trueWitch(plain.id) || T.teacherAt(plain) === null), 'a true witch teaches magic; a hedge witch does not');
  ok(/no herbs or reagents/.test(T.askOption(hut)?.why ?? ''), 'a witch wants a gift');
  s.player!.need(Inventory).stow(makeItem('herbs', { qty: 3 }));
  T.ask(hut);
  ok(T.accepted(hut), 'herbs given: taken on by the witch');
  ok(T.spellSkillsAt(hut)!.includes('spell.necromancy'), 'a witch teaches the old schools\' spell skills');
}

// ---- Taught recipes ----------------------------------------------------------------------------

{
  const s = await play();
  scholar(s);
  const guild: SitePlace = { id: 'pl-mas', name: "The Masons' Hall", kind: 'guild', role: 'guild:masons', lon: 0, lat: 0 } as unknown as SitePlace;
  const site = inTown(s, { places: [guild] });
  const a = s.player!, jug = RECIPE.get('carve_jug')!;
  a.need(Skills).d.levels.carpentry = 22;
  ok(!knowsRecipe(a, jug), 'carving a jug (level 20) is not known by skill alone');
  ok(!canWorkOut(a, jug), 'nor can it be worked out at 22');
  const c0 = s.teaching.teachables(guild, site).find((t) => t.key === 'recipe:carve_jug');
  ok(!!c0 && /journeymen/.test(c0.why ?? ''), `the masons' hall keeps its higher recipes for its journeymen (${c0?.why}; docs/design/factions.md, Stage F3)`);
  s.factions.book.join(s.factions.hallGuild('masons', { id: 'tw1', name: 'Onson' }), 'asked', s.game.time);
  s.factions.book.members.get('guild:masons@tw1')!.rank = 1;
  const c = s.teaching.teachables(guild, site).find((t) => t.key === 'recipe:carve_jug');
  ok(!!c && !c.why, `the masons' hall teaches it to a journeyman (${c?.label}, ${c?.hours} hours)`);
  await s.teaching.teach(guild, site, 'recipe:carve_jug', (sec) => s.advance(sec));
  ok(knowsRecipe(a, jug) && !!a.get(Learnt)?.knowsRecipe('carve_jug'), 'taught, it is known');
  const box = RECIPE.get('make_box')!;
  ok(!!s.teaching.teachables(guild, site).find((t) => t.key === 'recipe:make_box')?.why, 'a recipe above the skill is not taught yet');
  a.need(Skills).d.levels.carpentry = 41;
  ok(canWorkOut(a, box), '10 above its level, it can be worked out alone');
  rolls(s, 5);
  await s.crafting.workOut('make_box');
  ok(knowsRecipe(a, box), `worked out, it is known (${lately(s).slice(-300)})`);
}

// ---- A found spell book, decoded ---------------------------------------------------------------

{
  const s = await play();
  scholar(s);
  const a = s.player!;
  a.remove(Magic);
  s.magic.ensure();
  const book = makeItem('spell_book');
  a.need(Inventory).stow(book);
  s.magic.fill(book);
  // (Its script read: Stage M7.)
  if (book.script !== undefined) a.need(Skills).language(String(book.script), 'its tongue', 60, 60);
  const n = book.spells?.length ?? 0;
  // (Or one of the named books: the primer, the grimoire, the tome: Stages M11 to M13.)
  ok((n >= 2 && n <= 5) || [PRIMER, GRIMOIRE, TOME, CODEX, FOLIO, LIBRAM, HIGHBOOK, GRAND, SEAL, LAST].includes(book.name ?? ''), `a found book holds ${n} spells${book.name ? ` (${book.name})` : ''}`);
  const again = makeItem('spell_book');
  again.uid = book.uid;
  s.magic.fill(again);
  ok(JSON.stringify(again.spells) === JSON.stringify(book.spells), 'the same spells each time for the book');
  const sp: SpellData = book.spells![0];
  const T = s.teaching;
  ok(T.unknownParts(sp).length > 0 && T.whyNotDecode(sp) === null, `its parts are strange, and it can be decoded (${sp.name}, ${T.decodeHours(sp).total} hours)`);
  ok(s.magic.plan(sp).why !== null, 'it cannot be cast before');
  rolls(s, 100);
  await T.decodeDay(sp);
  ok(T.decodeHours(sp).done === 0, `a bad day counts for nothing (${lately(s).slice(-120)})`);
  rolls(s, 1);
  for (let i = 0; i < 20 && T.unknownParts(sp).length; i++) {
    const P = a.need(Pools).d;
    for (const p of [P.mentBurst, P.mentDay, P.physBurst, P.physDay]) p.value = p.max;
    // (Fed, watered and rested between days: the needs are tested elsewhere.)
    const n = a.need(Needs).d;
    n.hydrated = 100;
    n.nourish = 100;
    n.fatigue = 0;
    await T.decodeDay(sp);
  }
  ok(T.unknownParts(sp).length === 0, `day by day, its parts are learnt (${s.hud.log.slice(-12).map((l) => l.text).join(' | ').slice(-600)})`);
  ok(/gives up its secrets/.test(lately(s)), 'told when it is decoded');
}

// ---- Magic where it is feared or forbidden -------------------------------------------------------

{
  const s = await play([person('Ada', 0, 3), person('Bel', 2, 3)]);
  scholar(s);
  const a = s.player!;
  a.remove(Magic);
  a.need(Skills).d.levels['spell.evocation'] = 40;
  s.magic.ensure();
  const sp = s.magic.known().find((k) => k.sp.components.includes('verbal') && k.sp.effect !== 'harm')?.sp ?? s.magic.known()[0].sp;
  inTown(s, { magic: Object.fromEntries(SCHOOLS.map((x) => [x.id, 'forbidden'])) as never, zealous: true });
  rolls(s, 2);
  s.magic.cast(sp, { kind: 'self' });
  const crimes = s.law.unserved('tw1');
  ok(crimes.some((c) => c.kind === 'sorcery' || c.kind === 'witchcraft'), `cast before folk where it is forbidden: a crime (${crimes.map((c) => c.kind).join(', ') || 'none'}; ${lately(s).slice(-120)})`);
  ok(s.law.sentence('tw1', 1.4).hang, 'where the law is harsh and the faith zealous, the rope');
  ok(!s.law.sentence('tw1', 1).hang && s.law.sentence('tw1', 1).fine >= 60, 'where the law is usual, a fine and the cells');
  const k = hashString('x');
  void k;

  const s2 = await play([person('Cal', 0, 3)]);
  scholar(s2);
  s2.player!.remove(Magic);
  s2.player!.need(Skills).d.levels['spell.evocation'] = 40;
  s2.magic.ensure();
  const sp2 = s2.magic.known()[0].sp;
  inTown(s2, { magic: Object.fromEntries(SCHOOLS.map((x) => [x.id, 'feared'])) as never });
  rolls(s2, 2);
  s2.magic.cast(sp2, { kind: 'self' });
  const cal = [...s2.people.all()][0];
  const v = s2.people.opinions.of(cal.p.id, s2.game.time);
  ok(s2.law.unserved('tw1').length === 0, 'where it is feared, no crime');
  ok(v < 0, `but those who see it think the worse of the caster (${v})`);
  const mageName = s2.reputation.knownAll(s2.reputation.scopeOf('tw1')).mage;
  ok(mageName > 0, `and the caster has a name as a mage there (${mageName.toFixed(2)})`);
}

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
