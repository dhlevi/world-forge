/**
 * Quest depth (from 10 December 2026; docs/design/quests.md, Quest depth; game/quests.ts,
 * game/quests/templates.ts, game/desertion.ts): a bounty that turns into a victim's letter carried to
 * their kin, who are found in the town and asked; a letter that turns into a plea; a guild's
 * interloper and runaway apprentice; trouble at home (a debt paid; a curse that grows the visit to an
 * Epic); the deserter offered only to a soldier, wanted in the realm, fled abroad, taken by the army
 * and made to serve, and pardoned; and the army's patrols and camps in a realm at war.
 * npx tsx apps/game/scripts/depth-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { Skills } from '../src/actors/components';
import { Needs } from '../src/actors/needs';
import { Health } from '../src/actors/health';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { Quest, RoleRef } from '../src/game/quests';
import { checkTemplates, TEMPLATE_BY_ID } from '../src/game/quests/templates';
import { scenariosFor } from '../src/actors/creation/scenarios';
import type { Resident } from '../src/world/population';
import type { ChunkData, LocalSite, PlacedPerson, SitePlace, StartSite } from '../src/worker/protocol';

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

function world(people: PlacedPerson[]): SessionWorld {
  return {
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people, radius: 96 }),
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
    game: async () => [{ id: 'wolf', density: 1 }],
    // A cave 3 km north, a cursed barrow at the land's heart 4 km south, and a town 10 km east.
    requestArea: async (box) => {
      const lon = (box.west + box.east) / 2, lat = (box.south + box.north) / 2;
      return { roads: [], places: [
        { id: 'l1', name: 'the Wolf Cave', tier: 'lair', kind: 'cave', lon, lat: lat + 0.027 },
        { id: 'l3', name: 'the Black Barrow', tier: 'lair', kind: 'barrow', lon, lat: lat - 0.036, cursed: true, curse: 'blight', heart: 2, story: 'A king was buried there unshriven.' },
        { id: 'c2', name: 'Ashby', tier: 'town', lon: lon + 0.14, lat },
      ] };
    },
  };
}

const host = { openCity: async () => {}, toTitle() {}, mercy() {} } satisfies SessionHost;
const site = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50, realm: 'the Kingdom of Ard', realmId: 7 } as StartSite;
const town: LocalSite = { id: 'c1', name: 'Onson', tier: 'town', x: (X + 0.5) * TILE_M, y: -(Y + 0.5) * TILE_M, radiusM: 400, realm: { id: 'k7', name: 'the Kingdom of Ard' } };

async function play(people: PlacedPerson[]): Promise<PlaySession> {
  const restore = readSave(fixture);
  const o: PlayOptions = { site, tile: [restore.player.x, restore.player.y], sites: [town], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world(people), host, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let cy = cy0 - 1; cy <= cy0 + 1; cy++) for (let cx = cx0 - 1; cx <= cx0 + 1; cx++) {
    s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [], ms: 0 } as ChunkData);
  }
  s.game.z = null;
  s.advance(1);
  for (let i = 0; i < 20 && s.people.size < people.length; i++) await new Promise((r) => setTimeout(r, 5));
  s.advance(1);
  return s;
}

async function main(): Promise<void> {
  const s = await play([person('Ewan', 'shepherd', 2, 0), person('Mora', 'moneylender', -2, 0), person('Pell', 'pedlar', 0, 3), person('Tam', 'apprentice', 3, 3), person('Wyn', 'weaver', -5, 2)]);
  const inv = s.player!.get(Inventory)!, skills = s.player!.get(Skills)!;
  for (const k of ['persuasion', 'intimidation', 'deception', 'survival', 'history', 'tracking']) skills.gain(k, 100);
  const [lon, lat] = s.travel.party();
  const Q = s.quests;
  const refresh = () => {
    Object.assign(s.player!.need(Needs).d, { hydrated: 100, hydrationL: 2, stomachL: 0.5, nourish: 100, stomachKcal: 800, reserveKcal: 2000, fatigue: 0, debt: 0, heat: 0 });
    const h = s.health();
    if (h) {
      Object.assign(h.d, { wounds: [], cond: {}, blood: Math.max(h.d.blood, Health.fresh(75).blood) });
      delete h.d.dead;
      h.setNow(s.game.time);
    }
  };
  const tick = (secs = 60) => {
    s.game.time += secs;
    refresh();
    Q.run();
  };
  const said: string[] = [];
  const say0 = s.game.say.bind(s.game);
  s.game.say = (t: string) => {
    said.push(t);
    say0(t);
  };
  const giverOf = (id: string): RoleRef => ({ kind: 'person', id, name: 'shepherd', given: id, means: 'comfortable', siteId: 'c1', siteName: 'Onson', lon, lat });
  const placeOf = (id: string): RoleRef => ({ kind: 'place', id, placeId: id, name: `the ${id}`, siteId: 'c1', siteName: 'Onson', lon, lat });
  /** A quest of a template made with its hidden turn (trying seeds until it has it). */
  const withTurn = (tpl: string, giver: RoleRef, flag: string): Quest | null => {
    for (let i = 0; i < 400; i++) {
      const q = Q.make(TEMPLATE_BY_ID.get(tpl)!, giver, Q.countryOf('c1'), 5000 + i, { lon, lat });
      if (q?.flags.includes(flag)) return q;
    }
    return null;
  };
  const talk = (personId: string, opt?: string) => {
    const o = Q.optionsFor({ personId, siteId: 'c1' }).find((x) => !opt || x.id.endsWith(`:${opt}`));
    return o ? Q.choose(o.id) : null;
  };

  ok(checkTemplates().length === 0, `every template passes the load-time check${checkTemplates().length ? `: ${checkTemplates().join('; ')}` : ''}`);
  await Q.prepareHere();
  ok((Q.countryOf('c1')?.lairs.length ?? 0) === 2, 'the country about holds a cave and a cursed barrow');

  // ---- A bounty that grows: the victim's letter, their kin, and what the kin ask ----
  const bounty = withTurn('job_bounty', giverOf('Ewan'), 'victim');
  ok(!!bounty && !!bounty.roles.victim && !!bounty.roles.kinTown, `a bounty with a hidden turn (${bounty?.flags.join()}): "${bounty?.text}"`);
  if (bounty) {
    // (The kin live here, in Onson, for the test.)
    bounty.roles.kinTown = { kind: 'site', id: 'c1', name: 'Onson', siteId: 'c1', siteName: 'Onson', lon, lat };
    bounty.words.kinTown = 'Onson';
    Q.take(bounty);
    ok(bounty.level === 'job', 'it begins as a plain job');
    for (let i = 0; i < (Q.current(bounty)!.tasks[0].count ?? 1); i++) Q.onKill(bounty.roles.prey!.species!);
    ok(bounty.level === 'chapter' && bounty.beat === 'remains', `the beast killed, it grows to a Chapter: ${said.find((t) => /^You find what the/.test(t))}`);
    const letter = inv.d.items.find((i) => i.quest === bounty.id);
    ok(!!letter && /letter of/.test(letter.name ?? ''), `the victim's letter is in hand: ${letter?.name}`);
    const hand = Q.optionsFor({ placeId: 'inn', siteId: 'c1', handover: true });
    Q.choose(hand[0].id);
    const kin = bounty.roles.kin;
    ok(bounty.beat === 'kin' && kin?.kind === 'person' && !!s.whereabouts.of(kin.id), `handed over in the town, one of its people is the kin, and their home is told (${kin?.given}, the ${kin?.name})`);
    talk(kin!.id, 'tell');
    ok(bounty.beat === 'errand' && /strongbox/.test(Q.current(bounty)!.tasks[0].label), `told how it was, the kin ask more: ${Q.current(bounty)?.tasks[0].label}`);
    // (The strongbox fetched: the planted thing handed over.)
    const k = Q.current(bounty)!.tasks[0];
    k.done = true;
    tick();
    ok(bounty.beat === 'thanks', 'the strongbox brought, the kin give thanks');
    const c0 = inv.money();
    talk(kin!.id, 'thanked');
    ok(bounty.beat === 'claim' && inv.money() > c0, 'and pay for it; then the bounty is claimed');
    talk('Ewan');
    ok(bounty.state === 'done' && Q.tell(bounty).some((l) => /I learned from/.test(l)), `done, its journal telling the whole of it (${Q.tell(bounty).length} lines)`);
  }

  // ---- A letter that turns into a plea ----
  const plea = withTurn('job_letter', placeOf('counting-house'), 'plea');
  ok(!!plea, 'a letter with a plea hidden in it');
  if (plea) {
    Q.take(plea);
    Q.choose(Q.optionsFor({ placeId: 'inn', siteId: 'c2', handover: true })[0].id);
    const reader = plea.roles.reader;
    ok(plea.level === 'chapter' && plea.beat === 'plea' && reader?.kind === 'person', `delivered, the one it was for begs help: ${said.find((t) => /demand for money/.test(t))}`);
    talk(reader!.id, 'carry');
    ok(plea.beat === 'payment' && inv.d.items.some((i) => i.quest === plea.id && i.def === 'pouch'), 'their payment is carried back');
    Q.choose(Q.optionsFor({ placeId: 'counting-house', siteId: 'c1' })[0].id);
    ok(plea.state === 'done', 'and handed to the counting-house, it is done');
  }

  // ---- The guilds' work ----
  const inter = Q.make(TEMPLATE_BY_ID.get('guild_interloper')!, placeOf('guildhall'), Q.countryOf('c1'), 77, { lon, lat });
  ok(!!inter && inter.roles.interloper?.id === 'Pell', `an interloper selling without the guild's leave: "${inter?.text}"`);
  if (inter) {
    Q.take(inter);
    talk('Pell', 'dues');
    const went = Q.current(inter)?.beat;
    Q.choose(Q.optionsFor({ placeId: 'guildhall', siteId: 'c1' })[0].id);
    ok(inter.state === 'done' && (went === 'tell' || went === 'refused'), `spoken to, and the guild told (${went})`);
  }
  const app = Q.make(TEMPLATE_BY_ID.get('guild_apprentice')!, placeOf('guildhall'), Q.countryOf('c1'), 78, { lon, lat });
  ok(!!app, `a runaway apprentice: "${app?.text}"`);
  if (app) {
    Q.take(app);
    const k = Q.current(app)!.tasks[0];
    k.lon = lon;
    k.lat = lat;
    tick();
    const run = app.roles.runaway;
    ok(app.beat === 'find' && run?.id === 'Tam', `the town reached, the runaway is found among its people (${run?.given}, the ${run?.name})`);
    talk('Tam', 'free');
    const c0 = inv.money();
    Q.choose(Q.optionsFor({ placeId: 'guildhall', siteId: 'c1' })[0].id);
    ok(app.state === 'done' && inv.money() === c0, 'let be, the guild is told, and pays nothing');
  }
  const notices = Q.notices({ id: 'c1', name: 'Onson', places: [{ id: 'gh', kind: 'guild', role: 'guild:masons', name: 'Masons\' Lodge', lon, lat }, { id: 'gh2', kind: 'civic', role: 'guildhall', name: 'the Exchange', lon, lat }] } as never);
  ok(notices.some((q) => /^guild_/.test(q.template)), `a guild's hall posts the guild's own work (${notices.map((q) => q.template).join(', ')})`);

  // ---- Trouble at home ----
  const ob = (flags: string[]) => {
    const kin = giverOf('Ewan');
    const q = Q.make(TEMPLATE_BY_ID.get('tpl_family_visit')!, kin, Q.countryOf('c1'), 999, { lon, lat }, { ob: { id: `ob:t:${flags[0]}`, template: 'tpl_family_visit', party: kin, kin, amount: 0, what: 'trouble at home', deep: true, words: { town: 'Onson', why: 'There is trouble at home.' } } });
    if (q) q.flags = flags;
    return q;
  };
  const debt = ob(['debt']);
  ok(!!debt && debt.deep, 'asked home to trouble, the visit has its deeper cause');
  if (debt) {
    Q.take(debt);
    talk('Ewan');
    ok(debt.level === 'chapter' && debt.beat === 'debt' && debt.roles.other?.id === 'Mora', `home, the trouble is a debt to ${debt.roles.other?.given}, the ${debt.roles.other?.name}: ${said.find((t) => /owes/.test(t))}`);
    inv.earn(200);
    const c0 = inv.money();
    talk('Mora', 'pay');
    ok(debt.beat === 'eased' && c0 - inv.money() === 120, 'the debt paid out of the wanderer\'s own purse');
    talk('Ewan');
    ok(debt.state === 'done', 'and the family told, it is done');
  }
  const heart = ob(['heart']);
  if (heart) {
    Q.take(heart);
    talk('Ewan');
    ok(heart.level === 'chapter' && heart.beat === 'heart' && heart.roles.heart?.name === 'the Black Barrow', `the fields wither: the sickness comes from ${heart.roles.heart?.name} (a Chapter)`);
    const k = Q.current(heart)!.tasks[0];
    for (const l of k.leads ?? []) {
      l.lon = lon;
      l.lat = lat;
    }
    for (let i = 0; i < 12 && heart.beat === 'heart'; i++) tick(1800);
    ok(heart.level === 'epic' && heart.beat === 'whole', `its signs read, the curse lies on the whole land: the visit home is an Epic (${heart.level})`);
  }

  // ---- The deserter ----
  ok(scenariosFor(false, false, true).some((x) => x.id === 'deserter') && !scenariosFor(false, false, false).some((x) => x.id === 'deserter') && !scenariosFor(false, true, true).some((x) => x.id === 'deserter'), 'the Deserter is offered only to one whose last career was a soldier\'s, and not in the deep');
  const D = s.desertion;
  D.begin();
  const dq = Q.list.find((q) => q.template === 'tpl_deserter');
  ok(D.wanted && D.d?.realm.id === 'k7' && !!dq && dq.featured === true && Q.bindingOf(dq) !== null, `wanted by ${D.d?.realm.name}, with a quest that cannot be given up: "${dq?.text}"`);
  ok(s.factions.book.standing('realm:k7', s.game.time) <= -25 && s.factions.book.standing('trade:soldiers', s.game.time) <= -25, 'the realm and the soldiers think much the worse of them');
  D.run();
  ok(s.law.charged('c1', 'desertion') && s.law.wanted('c1'), 'in a town of the realm, the charge is posted against them');
  ok(s.law.sentence('c1', 1).days === 20 && s.law.sentence('c1', 1.35).hang, 'weeks in the cells, or the rope where the law is harsh');
  const keep = { id: 'keep', kind: 'civic', role: 'keep', name: 'the keep', lon, lat } as unknown as SitePlace;
  const opts = D.optionsAt(keep);
  ok(opts.length === 3 && !!opts.find((o) => o.id === 'desert:deed')?.why, `at the keep: ${opts.map((o) => `${o.label}${o.why ? ` (${o.why})` : ''}`).join('; ')}`);
  // Abroad for a week: fled for good.
  town.realm = { id: 'k8', name: 'the March of Vell' };
  D.run();
  // (A week and more has passed out there.)
  D.d!.abroad! -= 8 * 86400;
  D.run();
  ok(D.d?.state === 'fled' && dq?.state === 'done', `a week beyond the borders, the flight is for good: ${said.find((t) => /behind you/.test(t))}`);
  ok(D.optionsAt(keep).length === 0, 'abroad, there is no court of the realm to answer to');
  town.realm = { id: 'k7', name: 'the Kingdom of Ard' };
  // Taken by the army's own: flogged, the stockade, and the term served.
  refresh();
  const t0 = s.game.time;
  const taken = D.takenBy({ p: { id: 'ev:soldier:1', culture: 0, given: 'Brann' } } as unknown as Resident);
  ok(taken && D.d?.state === 'cleared' && D.d.how === 'served' && s.game.time - t0 >= 44 * 86400 && !s.law.charged('c1', 'desertion'), `taken by a patrol, the deserter is flogged, held, and made to serve out the term (${Math.round((s.game.time - t0) / 86400)} days)`);
  // A pardon bought.
  D.d!.state = 'wanted';
  D.run();
  inv.earn(300);
  const c1 = inv.money();
  D.act('desert:pardon');
  ok((D.d?.state as string) === 'cleared' && D.d?.how === 'pardon' && c1 - inv.money() === 200 && !s.law.charged('c1', 'desertion'), 'or a pardon bought at the keep, and the charge struck everywhere');

  // ---- Patrols and camps in a realm at war ----
  (s.realms as unknown as { atWar: () => boolean }).atWar = () => true;
  const road = s.events.candidates('road').map(([k]) => k), wild = s.events.candidates('wilds').map(([k]) => k), inTown = s.events.candidates('town').map(([k]) => k);
  ok(road.includes('patrol') && road.includes('camp') && wild.includes('camp') && !wild.includes('patrol') && !inTown.includes('patrol'), `at war: patrols on the roads, camps by them and in the wilds (${road.join(', ')})`);

  // ---- Kept in a save ----
  const ex = D.export();
  D.import(undefined);
  ok(!D.d, 'a save without a deserter has none');
  D.import(ex);
  ok(D.d?.how === 'pardon', 'and one with a deserter keeps the state');

  if (failures) {
    console.log(`\n${failures} failure(s)`);
    process.exit(1);
  }
  console.log('\nall quest depth tests passed');
  process.exit(0);
}

void main();
