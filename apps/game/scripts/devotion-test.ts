/**
 * Religion, R1 and R2 (docs/design/religion.md; game/devotion.ts, rules/devotion.ts): a deity's
 * domain read into spheres; piety begun from Theology, raised by a day's prayer (more at a temple,
 * more at a holy place, once a week), worn by neglect; the patron chosen; the calls of the patron's
 * spheres and of the faith's other gods, their odds and costs; answered calls and their help (a
 * check the better, wounds mending, the weather held, the road safe), unanswered ones, and the deity
 * angered by asking too often; a curse lifted; the save.
 * npx tsx apps/game/scripts/devotion-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G, O, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { LocalWorld, SHRINE_EVERY_M, TILE_M, waysideShrine } from '@worldforge/core/local/chunk';
import { ROAD_W } from '@worldforge/core/local/chunk-shared';
import { generateWorld } from '@worldforge/core/gen/world';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Alchemy, Devotion, Identity, Magic, Skills } from '../src/actors/components';
import { Inventory } from '../src/actors/items/inventory';
import { chanceFor } from '../src/actors/checks';
import { Health } from '../src/actors/health';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import { CALL, OFFERINGS, callOdds, deedPiety, faithRegard, holyDays, offeringFor, spheresOf } from '../src/rules/devotion';
import { makeItem } from '../src/actors/items/item';
import type { FaithView } from '../src/worker/faith-view';
import type { StartSite } from '../src/worker/protocol';

let failures = 0;
const inv = (a: { need: (c: typeof Inventory) => Inventory }) => a.need(Inventory);
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];

async function play(): Promise<PlaySession> {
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
    s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [] } as never);
  }
  s.game.z = null;
  s.state.mode = 'local';
  s.field.stepMs = 0;
  s.advance(1);
  s.game.refresh();
  return s;
}

const FAITH: FaithView = {
  id: 1, name: 'the Old Ways', family: 'pantheon', kind: 'pantheon', adherents: 'the faithful', clergy: 'priests', temple: 'temples', scripture: 'the Lays', symbol: 'an oak',
  deities: [
    { name: 'Aud', domain: 'king of the gods and the sky' },
    { name: 'Breca', domain: 'goddess of the hearth and weavers' },
    { name: 'Cyn', domain: 'god of war and archery' },
    { name: 'Dagr', domain: 'the Great Bear, spirit of healing' },
  ],
  tenets: ['charity'], holySites: [{ name: 'the Oak of Aud', lon: 30, lat: 40, what: 'a great oak' }], zeal: 0.5,
};

// ---- Domains into spheres ----------------------------------------------------------------------

{
  const t = (d: string) => spheresOf(d).spheres.join(',');
  ok(t('god of the sea') === 'sea' && t('patron saint of healers') === 'healing' && t('god of war and iron weapons') === 'war' && t('goddess of the hunt and the moon') === 'hunt,fate', `domains read into spheres (sea; healing; war; ${t('goddess of the hunt and the moon')})`);
  ok(spheresOf('the One God, creator of all').all && spheresOf('the One God, creator of all').spheres.length === 12, 'a creator answers every sphere, less surely');
  ok(t('the Great Bear, spirit of healing') === 'healing' && t('god of travelers, thieves, and merchants') === 'road' && t('prophet and martyr') === 'wisdom', `the bear heals, the god of travellers keeps the road, a prophet is wisdom (${t('prophet and martyr')})`);
  const a = callOdds({ piety: 50, theology: 20, place: 'none', fit: 'own', recent: 0 }), b = callOdds({ piety: 50, theology: 20, place: 'holy', fit: 'own', recent: 0 }), c = callOdds({ piety: 50, theology: 20, place: 'none', fit: 'other', recent: 2 });
  ok(a.chance === 56 && b.chance > a.chance && c.chance < a.chance, `the chance by piety, place, patron and asking (${a.chance}, at a holy place ${b.chance}, another god asked twice lately ${c.chance})`);
}

// ---- In play -----------------------------------------------------------------------------------

{
  const s = await play();
  const a = s.player!;
  a.need(Identity).d.faith = FAITH.name;
  a.need(Skills).know('theology', FAITH.name, 30);
  s.devotion.setView(FAITH);
  const dv = s.devotion;
  const th = dv.theology();
  ok(Math.round(dv.piety()) === Math.round(15 + th / 3), `piety begins from Theology (${dv.piety()}, Theology ${th})`);
  ok(dv.favoured()?.name === 'Aud' && !dv.chose(), 'the faith\'s first god stands as patron until one is chosen');
  // Prayer.
  const p0 = dv.piety(), t0 = s.game.time;
  const said = dv.pray();
  ok(dv.piety() === p0 + 2 && s.game.time - t0 >= 15 * 60, `a day's prayer, anywhere: a quarter of an hour, piety 2 (${said})`);
  dv.pray();
  ok(dv.piety() === p0 + 2, 'once a day');
  dv.atTemple = 'the temple of Aud';
  s.game.time += 86400;
  dv.pray();
  ok(dv.piety() === p0 + 6, `at a temple, 4 (${dv.piety()})`);
  dv.atTemple = null;
  (s.travel as unknown as { party: () => [number, number] }).party = () => [30.01, 40];
  ok(dv.place().at === 'holy', 'near a holy place of the faith');
  dv.pray();
  ok(dv.piety() === p0 + 14, `at a holy place, 8, even the same day (${dv.piety()})`);
  dv.pray();
  ok(dv.piety() === p0 + 14, 'and once a week there');
  (s.travel as unknown as { party: () => [number, number] }).party = () => [10, 50];
  // Neglect.
  const d = a.need(Devotion), before = d.pietyIn(FAITH.name);
  s.advance(5 * 86400);
  const worn = before - d.pietyIn(FAITH.name);
  ok(worn >= 2 && worn <= 4, `days without prayer wear piety away (${worn.toFixed(1)} in five days)`);
  d.d.piety[FAITH.name] = 60;
  // The patron.
  ok(!dv.whyNoChoice(), 'the first choice of patron, anywhere');
  dv.choose('Cyn');
  ok(dv.favoured()?.name === 'Cyn' && dv.chose(), 'Cyn of war chosen');
  ok(!!dv.whyNoChoice() && dv.choose('Breca') !== '' && dv.favoured()?.name === 'Cyn', 'changed only at a temple or holy place');
  dv.atTemple = 'the temple';
  dv.choose('Dagr');
  ok(dv.favoured()?.name === 'Dagr', 'changed at a temple');
  dv.atTemple = null;
  // The calls.
  const calls = dv.calls();
  const heal = calls.find((c) => c.call.id === 'heal'), courage = calls.find((c) => c.call.id === 'courage'), sky = calls.find((c) => c.call.id === 'sky');
  ok(!!heal && heal.deity === 'Dagr' && !!courage && courage.deity === 'Cyn' && !!sky && sky.deity === 'Aud' && calls.some((c) => c.call.id === 'help') && calls.some((c) => c.call.id === 'lift'), `the patron's calls, the other gods' less surely, and those of any deity (${calls.map((c) => `${c.call.id}:${c.deity}:${c.chance}`).join(', ')})`);
  ok(courage!.chance < heal!.chance, 'another god is asked less surely');
  ok(/No curse/.test(calls.find((c) => c.call.id === 'lift')!.whyNot ?? ''), 'no curse to lift');
  // Answered.
  s.game.dice.random = () => 0.01;
  const h = a.need(Health);
  const p1 = dv.piety();
  const r1 = dv.call('heal', 'Dagr');
  ok(dv.piety() === p1 - CALL.get('heal')!.cost && (h.d.graceUntil ?? 0) > s.game.time + 20 * 3600, `healing answered: wounds mend the faster for a day (${r1})`);
  const base = chanceFor(a, 'longblades', { difficulty: 35 }).score;
  const r2 = dv.call('courage', 'Cyn');
  const after = chanceFor(a, 'longblades', { difficulty: 35 }).score;
  ok(after - base === 10 && dv.piety() === p1 - 20 - 30, `courage asked of another god: fighting the better, at twice the cost (${r2}; ${base} to ${after})`);
  s.advance(2 * 3600);
  ok(chanceFor(a, 'longblades', { difficulty: 35 }).score === base, 'and it passes in its time');
  // Asked too often.
  d.d.piety[FAITH.name] = 60;
  dv.call('help');
  const p2 = dv.piety();
  const r3 = dv.call('help');
  ok(/too much, too often/.test(r3) && dv.piety() === p2 - 10, `a fourth call in three days angers the deity (${r3})`);
  // Unanswered.
  s.advance(4 * 86400);
  d.d.piety[FAITH.name] = 60;
  s.game.dice.random = () => 0.99;
  const r4 = dv.call('help');
  ok(/Nothing comes of it/.test(r4) && dv.piety() === 57, `unanswered, a little piety lost (${r4})`);
  // The weather held; the road kept.
  s.game.dice.random = () => 0.01;
  d.d.calls = [];
  dv.atTemple = 'the temple';
  dv.choose('Aud');
  dv.atTemple = null;
  dv.call('sky', 'Aud');
  ok(s.weather.weather(s.game.time / 3600 + 2).rainMm === 0 && !s.weather.weather(s.game.time / 3600 + 2).thunder, 'the weather holds');
  // A curse lifted.
  d.d.calls = [];
  d.d.piety[FAITH.name] = 80;
  (a.get(Magic) ?? a.add(new Magic(Magic.empty()))).d.curses = [{ type: 'misfortune', lift: 'moon', byId: 'x', by: 'a witch', at: s.game.time } as never];
  const lift = dv.calls().find((c) => c.call.id === 'lift');
  ok(!!lift && !lift.whyNot, 'with a curse on them, the devout may ask to be freed of it');
  const r5 = dv.call('lift');
  ok(!(a.need(Magic).d.curses ?? []).length && dv.piety() === 45, `a curse lifted (${r5})`);
  // The save.
  const saved = JSON.parse(JSON.stringify(a.need(Devotion).toJSON()));
  const back = Devotion.fromJSON(saved);
  ok(back.pietyIn(FAITH.name) === 45 && back.deityOf(FAITH.name) === 'Aud', 'piety and the patron are saved');
}

// ---- R3: the tenets, offerings and shrines -------------------------------------------------------

{
  const d1 = deedPiety(['pacifism', 'charity'], 'murder'), d2 = deedPiety(['charity'], 'alms'), d3 = deedPiety([], 'killBeast');
  ok(d1.value === -15 && d1.by.join() === 'pacifism' && d2.value === 2 && d3.value === 0, 'murder a sin in every faith, the worse where blood is not to be shed; alms where charity is a duty; a beast\'s death nothing where life is not held holy');
  const church = { family: 'church', tenets: [] }, old = { family: 'pantheon', tenets: ['ritualSacrifice'] };
  const blood = OFFERINGS.find((o) => o.id === 'blood')!;
  ok(!!offeringFor(church, blood).why && offeringFor(old, blood).piety === 6, 'a beast\'s blood refused by a faith of one god, welcome twice over where the gods are fed so');
}

{
  const s = await play();
  const a = s.player!;
  const F2: FaithView = { ...FAITH, family: 'church', tenets: ['pacifism', 'charity', 'craft'] };
  a.need(Identity).d.faith = F2.name;
  s.devotion.setView(F2);
  const dv = s.devotion, d = dv.comp()!;
  d.d.piety[F2.name] = 50;
  dv.deed('alms');
  dv.deed('alms');
  ok(dv.piety() === 52 && /think well of that \(Alms\)/.test(s.hud.log.map((l) => l.text).join(' ')), 'alms once a day, and the wanderer told');
  dv.deed('murder');
  ok(dv.piety() === 37 && /sits ill with your faith \(Pacifism\)/.test(s.hud.log.at(-1)?.text ?? ''), `a murder: ${s.hud.log.at(-1)?.text}`);
  dv.deed('masterwork');
  ok(dv.piety() === 41, 'a masterwork an offering where craft is worship');
  // Magic, by how the faith regards it.
  const before = dv.piety();
  dv.cast('necromancy');
  ok(dv.piety() < before && /forbids|fears/.test(s.hud.log.at(-1)?.text ?? ''), `a faith of one god and necromancy (${before} to ${dv.piety()}): ${s.hud.log.at(-1)?.text}`);
  ok(dv.teaching().some((t) => t.name === 'Pacifism') && dv.teaching().some((t) => t.name === 'Magic'), `the faith's teaching shown (${dv.teaching().map((t) => t.name).join(', ')})`);
  // Drink.
  const F3: FaithView = { ...FAITH, name: 'the Spare Way', tenets: ['asceticism'] };
  a.need(Identity).d.faith = F3.name;
  s.devotion.setView(F3);
  dv.comp()!.d.piety[F3.name] = 30;
  (a.get(Alchemy) ?? a.add(new Alchemy(Alchemy.empty()))).d.drunk = 60;
  dv.tick();
  ok(dv.piety() === 27, 'drunk, where the flesh is to be denied');
  a.need(Alchemy).d.drunk = 0;
  a.need(Identity).d.faith = F2.name;
  // Offerings.
  ok(!!dv.whyNoOffering(), 'no offering made out in the open');
  dv.atTemple = 'the church';
  const inv = a.need(Inventory);
  inv.d.copper = 200;
  const offs = dv.offerings();
  ok(!!offs.find((o) => o.id === 'blood')?.why && !offs.find((o) => o.id === 'purse')?.why, `at a temple: coin, not blood, for a faith of one god (${offs.map((o) => `${o.id}${o.why ? '-' : '+'}`).join(' ')})`);
  const p0 = dv.piety();
  const r1 = dv.offer('purse');
  ok(dv.piety() === p0 + 3 && inv.d.copper === 180, `a gift of silver (${r1})`);
  dv.offer('gift');
  const r2 = dv.offer('purse');
  ok(dv.piety() === p0 + 6 && /given enough today/.test(r2), `no more than 6 a day (${r2})`);
  dv.atTemple = null;
  // A wayside shrine by the wanderer.
  const g = s.game;
  s.map.setObjectAt(g.px + 1, g.py, null, O('wayside_shrine'));
  dv.setLandFaith(F2.name);
  ok(dv.place().at === 'temple' && dv.actions(g.px + 1, g.py).length === 2 && !dv.whyNoOffering(), 'a wayside shrine of the faith: prayer and offerings there as at a temple');
  dv.setLandFaith('the Other Faith');
  ok(dv.place().at === 'none', "another faith's shrine is no temple of one's own");
  // The clergy and a known mage.
  (s as unknown as { settlementSite: () => unknown }).settlementSite = () => ({ magic: { necromancy: 'forbidden', evocation: 'feared', abjuration: 'feared', restoration: 'tolerated' } });
  ok(!dv.clergyRefuse(), 'the clergy bless one not known for magic');
  (s.reputation as unknown as { known: () => number }).known = () => 30;
  ok(/will not bless/.test(dv.clergyRefuse() ?? ''), 'but not a known mage where magic is feared');
}

// ---- R4: prayers taught, holy days, pilgrimage, miracles ------------------------------------------

{
  const hd = holyDays(FAITH), hd2 = holyDays({ ...FAITH, tenets: ['feastDays'] });
  ok(hd.length === 4 && new Set(hd.map((h) => h.doy)).size === 4 && hd2.length === 6 && JSON.stringify(holyDays(FAITH)) === JSON.stringify(hd), `a feast for each god, and two great feasts where the year turns on them (${hd.map((h) => `${h.name} ${h.doy}`).join(', ')})`);
  const s = await play();
  const a = s.player!;
  a.need(Identity).d.faith = FAITH.name;
  a.need(Skills).know('theology', FAITH.name, 30);
  s.devotion.setView(FAITH);
  const dv = s.devotion, d = dv.comp()!;
  d.d.piety[FAITH.name] = 50;
  dv.atTemple = null;
  ok(!dv.teachable().length && !dv.vowable().length, 'no priest to teach or hear a vow out on the road');
  dv.atTemple = 'the temple of Aud';
  const inv = a.need(Inventory);
  inv.d.copper = 100;
  const tl = dv.teachable();
  ok(tl.some((t) => t.id === 'vigil') && tl.some((t) => t.id === 'heal') && !tl.some((t) => t.id === 'sky'), `the priest teaches prayers beyond the patron's own (${tl.map((t) => t.id).join(', ')})`);
  const t0 = s.game.time;
  const r1 = dv.teach('heal');
  ok((d.d.prayers ?? []).includes('heal') && inv.d.copper === 85 && s.game.time - t0 >= 3600, `the prayer for healing learnt (${r1})`);
  ok(/one prayer today/.test(dv.teachable()[0]?.why ?? ''), 'one a day');
  const heal = dv.calls().find((c) => c.call.id === 'heal');
  ok(!!heal && heal.deity === 'Aud' && heal.why.some((w) => /learnt/.test(w)), `asked of the patron, a little less surely (${heal?.chance}, ${heal?.why.join('; ')})`);
  // A holy book.
  inv.stow(makeItem('holy_book'));
  const book = inv.d.items.find((i) => i.def === 'holy_book')!;
  a.need(Skills).language('test', 'Test', 50, 50);
  const r2 = dv.readHolyBook(book.uid);
  ok((d.d.prayers ?? []).length === 2 && book.lore === true, `a prayer learnt from a holy book (${r2})`);
  ok(/before/.test(dv.readHolyBook(book.uid)), 'once each book');
  // A vow of pilgrimage.
  const vs = dv.vowable();
  ok(vs.length === 1 && vs[0].name === 'the Oak of Aud', 'the priest hears a vow to a holy place');
  dv.vow('the Oak of Aud');
  ok(!!d.d.vow && !!dv.vowable()[0]?.why, 'vowed, and one vow at a time');
  dv.atTemple = null;
  (s.travel as unknown as { party: () => [number, number] }).party = () => [30, 40];
  const p0 = dv.piety();
  const r3 = dv.pray();
  ok(!d.d.vow && dv.piety() >= p0 + 15 && /vow is kept/.test(r3), `the vow kept at the holy place (${r3})`);
  // A miracle there.
  const mir = () => dv.calls().find((c) => c.call.id === 'miracle');
  d.d.piety[FAITH.name] = 50;
  ok(!!mir() && /devout/.test(mir()!.whyNot ?? ''), 'a miracle asked only by the most devout');
  d.d.piety[FAITH.name] = 90;
  d.d.calls = [];
  a.need(Health).hurt({ kind: 'cut', sev: 20, cause: 'a test', region: 'arms', now: s.game.time });
  s.game.dice.random = () => 0.01;
  const r4 = dv.call('miracle');
  ok(!a.need(Health).d.wounds.length && dv.piety() === 30 && /fall to their knees/.test(r4), `a great miracle at a holy place (${r4})`);
  d.d.piety[FAITH.name] = 90;
  ok(/one wonder/.test(mir()?.whyNot ?? ''), 'once a year');
  d.d.piety[FAITH.name] = 30;
  (s.travel as unknown as { party: () => [number, number] }).party = () => [10, 50];
  ok(!mir(), 'none asked away from a holy place, without a relic');
  inv.stow(makeItem('relic'));
  ok(!!mir(), 'but with a relic, anywhere');
  // A holy day kept.
  const today = Math.floor(s.weather.sky(s.game.time).doy);
  s.devotion.setView({ ...FAITH, name: FAITH.name, deities: FAITH.deities });
  const feast = holyDays(FAITH)[0];
  s.game.time += (((feast.doy - today + 365) % 365) + 1) * 86400;
  // (on the day or the next; find it)
  let kept = '';
  for (let i = 0; i < 3 && !kept; i++) {
    if (dv.holyDay().today) {
      dv.atTemple = 'the temple';
      kept = dv.pray();
      dv.atTemple = null;
    } else s.game.time -= 86400;
  }
  ok(/you keep it as the faithful do/.test(kept), `a holy day kept at a temple (${kept})`);
  // A vow lapsed.
  d.d.vow = { site: 'the Oak of Aud', lon: 30, lat: 40, at: s.game.time - 121 * 86400 };
  const p1 = dv.piety();
  dv.tick();
  ok(!d.d.vow && dv.piety() === p1 - 5, 'a vow left too long lapses');
}

// ---- R5: other faiths, and conversion ------------------------------------------------------------

{
  ok(faithRegard({ theirs: 'A', mine: 'A', zeal: 2, hospitality: false, clergy: false, apostate: false }) === 5 && faithRegard({ theirs: 'B', mine: 'A', zeal: 1.5, hospitality: false, clergy: false, apostate: false }) === -12 && faithRegard({ theirs: 'B', mine: 'A', zeal: 1.5, hospitality: true, clergy: true, apostate: false }) === -9 && faithRegard({ theirs: 'B', mine: 'A', zeal: 0, hospitality: false, clergy: false, apostate: true }) === -15, 'a fellow believer, an unbeliever by the zeal of their faith, a guest, a priest, one who left them');
  const s = await play();
  const a = s.player!;
  const ZEAL: FaithView = { ...FAITH, id: 2, name: 'the Burning Church', family: 'church', zeal: 1.6, tenets: [] };
  a.need(Identity).d.faith = FAITH.name;
  s.devotion.setView(FAITH);
  s.devotion.setView(ZEAL);
  const dv = s.devotion, d = dv.comp()!;
  d.d.piety[FAITH.name] = 50;
  const town = { id: 'c9', name: 'Vel' };
  (s.justice as unknown as { settlement: () => unknown }).settlement = () => town;
  (s.factions as unknown as { townFaith: () => string }).townFaith = () => ZEAL.name;
  const folk = { p: { id: 'r1', name: 'Ama Vel', faith: ZEAL.name, trade: 'baker', template: 'craft' } } as never;
  ok(!dv.knownHere() && dv.regardOf(folk) === 0, 'a faith kept hidden: no one thinks anything of it');
  // Prayer unseen keeps it hidden; seen, it is known.
  (s.justice as unknown as { seers: () => unknown[] }).seers = () => [];
  dv.pray();
  ok(!dv.knownHere(), 'prayer with no one by keeps it hidden');
  (s.justice as unknown as { seers: () => unknown[] }).seers = () => [{ p: { id: 'r2', name: 'B', faith: ZEAL.name, trade: 'smith' } }];
  s.game.time += 86400;
  dv.pray();
  ok(dv.knownHere() && /known now for one of/.test(s.hud.log.map((l) => l.text).join(' ')), 'seen at prayer, the faith is known in the town');
  ok(dv.regardOf(folk) === -13, `folk of a zealous faith think the worse of it (${dv.regardOf(folk)})`);
  ok(/will not have you at their rites/.test(dv.unwelcome() ?? ''), 'and its temple will not have an open unbeliever');
  // Hidden in another town, kneeling at its rites.
  const t2 = { id: 'c10', name: 'Ost' };
  (s.justice as unknown as { settlement: () => unknown }).settlement = () => t2;
  ok(!dv.knownHere() && !dv.unwelcome(), 'in another town it is not known');
  const p0 = dv.piety();
  const f1 = dv.feign();
  ok(dv.piety() === p0 - 3 && /hidden/.test(f1), `kneeling at another faith's rites, the own hidden: piety lost (${f1})`);
  // Preaching where the faith is zealous: heresy.
  inv(a).d.copper = 0;
  const pr = dv.preach();
  ok(dv.knownHere() && s.law.charged('c10', 'heresy') && /Heretic/.test(s.hud.log.map((l) => l.text).join(' ')), `preaching in a zealous town of another faith is heresy (${pr})`);
  ok(/today already/.test(dv.whyNoPreach() ?? ''), 'once a day');
  // Conversion.
  (s.justice as unknown as { settlement: () => unknown }).settlement = () => ({ id: 'c11', name: 'Nor' });
  const ins = dv.instruction()!;
  ok(!!ins && ins.faith === ZEAL.name && !ins.ready, 'instruction in the temple\'s faith');
  for (let i = 0; i < 6 && !dv.instruction()!.ready; i++) {
    dv.instruct();
    s.game.time += 86400;
  }
  ok(dv.instruction()!.ready, `ready to be received after some days (Theology ${Math.round(dv.instruction()!.theology)})`);
  const r = dv.convert();
  ok(dv.faithName() === ZEAL.name && Math.round(dv.piety()) === 10 && s.factions.book.standing(`faith:${FAITH.name}`, s.game.time) <= -30 && /received into/.test(r), `received into the new faith, the old offended (${r})`);
  (s.justice as unknown as { settlement: () => unknown }).settlement = () => town;
  const oldFolk = { p: { id: 'r3', name: 'Old', faith: FAITH.name, trade: 'baker', template: 'craft' } } as never;
  ok(dv.regardOf(oldFolk) === -15 && dv.regardOf(folk) === 0, 'where the old faith was known, its folk know an apostate; the new faith not yet known there');
}

// ---- Wayside shrines on the map ------------------------------------------------------------------

{
  const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
  const st = w.settlements.filter((x) => x.tier === 'town' && !x.delve)[0];
  const lw = new LocalWorld(w, st);
  const seed = (lw as unknown as { seed: number }).seed;
  let km = 0, chosen = 0;
  let first: { ax: number; ay: number; bx: number; by: number; hw: number } | null = null;
  for (const f of w.roads.features) {
    if (f.properties.cls === 'track') continue;
    const c = f.geometry.coordinates;
    for (let i = 0; i + 1 < c.length; i++) {
      const sg = { ax: c[i][0], ay: c[i][1], bx: c[i + 1][0], by: c[i + 1][1] };
      const a = lw.frame.fromLL(sg.ax, sg.ay), b = lw.frame.fromLL(sg.bx, sg.by), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      km += len / 1000;
      if (waysideShrine(seed, sg, len)) {
        chosen++;
        if (!first && Math.hypot(a[0], a[1]) < 20000) first = { ...sg, hw: (ROAD_W[f.properties.cls] ?? 3.5) / 2 };
      }
    }
  }
  ok(chosen > 0 && Math.abs(chosen - (km * 1000) / SHRINE_EVERY_M) < (km * 1000) / SHRINE_EVERY_M * 0.25, `about one wayside shrine in ${SHRINE_EVERY_M / 1000} km of road (${chosen} on ${Math.round(km)} km)`);
  let found = false;
  if (first) {
    const a = lw.frame.fromLL(first.ax, first.ay), b = lw.frame.fromLL(first.bx, first.by);
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, tx = Math.floor(mx / TILE_M), ty = Math.floor(-my / TILE_M);
    for (let dy = -6; dy <= 6 && !found; dy++) for (let dx = -6; dx <= 6 && !found; dx++) {
      const x = tx + dx, y = ty + dy, c = lw.chunk(Math.floor(x / CHUNK), Math.floor(y / CHUNK));
      if (OBJECT_TILES[c.object[(y - Math.floor(y / CHUNK) * CHUNK) * CHUNK + (x - Math.floor(x / CHUNK) * CHUNK)]].name === 'wayside_shrine') found = true;
    }
  }
  ok(found, 'and one stands on the map beside its road');
}

console.log(failures ? `\n${failures} failure(s)` : '\nall passed');
process.exit(failures ? 1 : 0);
