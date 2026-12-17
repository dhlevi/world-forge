/**
 * Quest depth (from 10 December 2026; docs/design/quests.md, Quest depth; game/quests.ts,
 * game/quests/templates.ts, game/desertion.ts): a bounty that turns into a victim's letter carried to
 * their kin, who are found in the town and asked; a letter that turns into a plea; a guild's
 * interloper and runaway apprentice; trouble at home (a debt paid; a curse that grows the visit to an
 * Epic), its cost by the family's standing, and a letter asking the wanderer home to it; place work
 * only on places of the map; the deserter offered only to a soldier, wanted in the realm, fled
 * abroad, taken by the army and made to serve, and pardoned; a long sentence lived through; and the
 * army's patrols and camps in a realm at war, met as a deserter and as anyone else.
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
import { Identity } from '../src/actors/components/identity';
import { Traits } from '../src/actors/components/traits';
import { makeItem } from '../src/actors/items/item';
import { FAMILY_STAKE } from '../src/game/life';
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
    game: async () => [{ id: 'wolf', density: 1 }, { id: 'ghoul', density: 0.004 }],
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

  // ---- A monster hunted down (from review, 11 December 2026) ----
  {
    let night: Quest | null = null;
    for (let i = 0; i < 400 && !night; i++) {
      const q = Q.make(TEMPLATE_BY_ID.get('contract_night')!, placeOf('inn'), Q.countryOf('c1'), 12000 + i, { lon, lat });
      if (q?.flags.includes('mate') && q.roles.beast?.species === 'ghoul') night = q;
    }
    ok(!!night && night.level === 'chapter' && !!night.roles.struck && night.roles.den?.name === 'the Wolf Cave', `a night contract is a Chapter: where it struck (${night?.roles.struck?.name}), and its den among the country's caves (${night?.roles.den?.name})`);
    const open = { beasts: [{ id: 'ghoul', density: 0.004 }], towns: [], lairs: [] };
    const made = Q.make(TEMPLATE_BY_ID.get('contract_night')!, placeOf('inn'), open, 12001, { lon, lat });
    ok(made?.roles.den?.name === "the ghoul's den" && made.roles.den.lon !== undefined, `with no cave or ruin about, a den is made for it, so the hunt never ends on nothing (${made?.roles.den?.name})`);
    if (night) {
      Q.take(night);
      const signs = Q.current(night)!.tasks[0];
      for (const l of signs.leads ?? []) Object.assign(l, { lon, lat });
      for (let i = 0; i < 12 && !signs.done; i++) tick(1800);
      ok(night.beat === 'track' && Q.tell(night).some((t) => /the work of a ghoul/.test(t)), 'where it struck, its signs tell what it is');
      const tr = Q.current(night)!.tasks[0];
      ok((tr.leads ?? []).some((l) => l.sure && /tracks of the ghoul/.test(l.text)) && Q.destinations().some((d) => d.note === night!.title), `its tracks lead off, marked on the travel map: ${tr.leads?.map((l) => l.text).join('; ')}`);
      for (const l of tr.leads ?? []) Object.assign(l, { lon, lat });
      tick();
      const hunt = Q.current(night)!.tasks[0];
      ok(night.beat === 'hunt' && !!hunt.lair && !!hunt.ambush && Q.destinations().some((d) => /by night/.test(d.name)), `found its lair; the hunt is on, there or where it struck by night: ${Q.todo(night)[0]}`);
      // By night, where it struck: it comes there.
      Object.assign(hunt.ambush!, { lon, lat });
      Object.assign(hunt.lair!, { lon: lon + 1, lat: lat + 1 });
      const pres = s.senses.presence.bind(s.senses);
      s.senses.presence = () => ({ ...pres(), light: 0.1 });
      tick();
      s.senses.presence = pres;
      ok([...s.fauna.all()].some((a) => a.g.id === `quest:${night!.id}:${hunt.id}` && a.s.id === 'ghoul'), 'after dark, it comes to where it struck, and can be waited for there');
      Q.onKill('ghoul');
      ok(night.level === 'story' && night.beat === 'mate' && said.some((t) => /its mate/.test(t)), `killed, it was not alone: ${said.find((t) => /its mate/.test(t))}`);
      Q.onKill('ghoul');
      talk(night.giver.id);
      Q.choose(Q.optionsFor({ placeId: 'inn', siteId: 'c1' }).find((o) => o.id.includes(night!.id))?.id ?? '');
      ok(night.state === 'done', 'its mate killed too, the bounty is claimed');
      // (The ghouls set down for the test go: they are not the ones counted dead.)
      for (const a of [...s.fauna.all()]) if (a.s.id === 'ghoul') s.fauna.remove(a);
    }
  }

  // ---- More work hides a turn, and a wise wanderer may sense it ----
  {
    const game = withTurn('job_game', giverOf('Ewan'), 'mauled');
    ok(!!game && !!game.roles.pest, `game for the table may hide beasts in the woods (${game?.roles.pest?.name})`);
    if (game) {
      Q.take(game);
      inv.stow(makeItem('raw_meat', { qty: game.n }));
      talk('Ewan');
      ok(game.beat === 'mauled' && game.level === 'chapter', `the game handed over, there is more: ${said.find((t) => /mauled/.test(t))}`);
      Q.onKill(game.roles.pest!.species!);
      Q.onKill(game.roles.pest!.species!);
      talk('Ewan');
      ok(game.state === 'done', 'the beasts killed and told of, it is done');
    }
    const stone = withTurn('guild_stone', placeOf('lodge'), 'quarry');
    ok(!!stone && stone.roles.quarry?.name === 'the Wolf Cave', `the lodge's stone may hide its quarry taken over (${stone?.roles.quarry?.name})`);
    const esc = withTurn('job_escort', giverOf('Ewan'), 'word');
    ok(!!esc && !!esc.roles.home, 'an escort may end in word carried back home');
    // A wise wanderer senses a hidden turn more often; work with none never hints.
    const tr = s.player!.get(Traits)!;
    const wis0 = tr.get('wisdom');
    tr.d.traits.wisdom = 20;
    let hinted = 0, plain = 0, plainHinted = 0;
    for (let i = 0; i < 120; i++) {
      const q = Q.make(TEMPLATE_BY_ID.get('job_letter')!, placeOf('counting-house'), Q.countryOf('c1'), 20000 + i, { lon, lat });
      if (!q) continue;
      const deep = q.flags.length > 0;
      const msg = Q.take(q);
      if (/does not add up/.test(msg)) (deep ? hinted++ : plainHinted++);
      if (!deep) plain++;
      Q.giveUp(q);
    }
    tr.d.traits.wisdom = wis0;
    ok(hinted > 0 && plainHinted === 0 && plain > 0, `the wise sometimes sense a hidden turn (${hinted} sensed), and never where there is none (${plain} plain)`);
    // How often a board's work hides a turn now.
    let deep = 0, all = 0;
    const tw = s.game.time;
    for (let w = 0; w < 40; w++) {
      s.game.time += 7 * 86400;
      const site = { id: 'c1', name: 'Onson', places: ['inn', 'butcher', 'apothecary', 'countinghouse', 'temple', 'guildhall', 'barracks', 'market'].map((r, i) => ({ id: `p${i}`, kind: r === 'inn' ? 'inn' : 'civic', role: r, name: r, lon, lat })) } as never;
      for (const q of Q.notices(site)) {
        all++;
        if (TEMPLATE_BY_ID.get(q.template)?.turns?.some((x) => q.flags.includes(x.flag))) deep++;
      }
    }
    // (The clock put back: the weeks were only for the boards.)
    s.game.time = tw;
    ok(all > 0 && deep / all > 0.12, `about one notice in ${Math.round(all / Math.max(1, deep))} now hides a turn (${deep} of ${all})`);
  }

  // ---- Trouble at home ----
  // What trouble at home costs goes by the family's standing (game/life.ts, FAMILY_STAKE).
  const ident = s.player!.get(Identity)!;
  const was = ident.d.standing;
  ident.d.standing = 'peasant';
  const poor = [0, 0.5, 1].map((x) => s.life.stake(x));
  ident.d.standing = 'noble';
  const rich = [0, 0.5, 1].map((x) => s.life.stake(x));
  ident.d.standing = was;
  ok(poor[1] === FAMILY_STAKE.peasant && rich[1] === FAMILY_STAKE.noble && poor[0] < poor[1] && poor[2] > poor[1] && rich[0] > poor[2], `what the family owes goes by its standing: a peasant family ${poor.join('/')}, a noble house ${rich.join('/')} copper`);
  const stake = s.life.stake(0.5);
  const ob = (flags: string[]) => {
    const kin = giverOf('Ewan');
    const q = Q.make(TEMPLATE_BY_ID.get('tpl_family_visit')!, kin, Q.countryOf('c1'), 999, { lon, lat }, { ob: { id: `ob:t:${flags[0]}`, template: 'tpl_family_visit', party: kin, kin, amount: stake, what: 'trouble at home', deep: true, words: { town: 'Onson', why: 'There is trouble at home.' } } });
    if (q) q.flags = flags;
    return q;
  };
  const debt = ob(['debt']);
  ok(!!debt && debt.deep, 'asked home to trouble, the visit has its deeper cause');
  if (debt) {
    Q.take(debt);
    talk('Ewan');
    ok(debt.level === 'chapter' && debt.beat === 'debt' && debt.roles.other?.id === 'Mora', `home, the trouble is a debt to ${debt.roles.other?.given}, the ${debt.roles.other?.name}: ${said.find((t) => /owes/.test(t))}`);
    inv.earn(stake + 50);
    const c0 = inv.money();
    const payOpt = Q.optionsFor({ personId: 'Mora', siteId: 'c1' }).find((x) => x.id.endsWith(':pay'));
    talk('Mora', 'pay');
    ok(debt.beat === 'eased' && c0 - inv.money() === stake && /\(.+\)$/.test(payOpt?.label ?? ''), `the debt paid out of the wanderer's own purse: "${payOpt?.label}"`);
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

  // ---- A letter from home asking the wanderer back to trouble (game/life.ts) ----
  if (heart) Q.giveUp(heart);
  {
    const kinTie = { kind: 'sibling', name: 'Ewan Holt', text: 'A brother.' } as never;
    const life = s.life as unknown as { ties: () => unknown[]; family: () => unknown[]; role: () => RoleRef };
    const [t0, f0, r0] = [life.ties, life.family, life.role];
    life.ties = () => [];
    life.family = () => [kinTie];
    life.role = () => ({ ...giverOf('Ewan'), siteId: 'c2', siteName: 'Ashby' });
    const letter = s.life.letter(() => 0);
    const home = letter?.then();
    [life.ties, life.family, life.role] = [t0, f0, r0];
    ok(!!letter && /trouble at home/.test(letter.text) && !!home && home.template === 'tpl_family_visit' && home.deep && home.flags.length === 1 && Number(home.words.amountN) > 0, `a letter asks the wanderer home to trouble ("${letter?.text}"), and the visit has its trouble waiting (${home?.flags.join()}, ${home?.words.amount})`);
    if (home) Q.giveUp(home);
  }

  // ---- Work in a place is only on a place of the map (from review, 10 December 2026) ----
  {
    const country = (id?: string) => ({ beasts: [], towns: [], lairs: [{ name: 'the Lost Tower', lon, lat: lat + 0.02, kind: 'tower', ...(id ? { id } : {}) }] });
    const unmapped = Q.make(TEMPLATE_BY_ID.get('job_clear')!, placeOf('inn'), country(), 31, { lon, lat });
    const mapped = Q.make(TEMPLATE_BY_ID.get('job_clear')!, placeOf('inn'), country('l9'), 31, { lon, lat });
    const looked = Q.make(TEMPLATE_BY_ID.get('job_watch')!, placeOf('inn'), country(), 31, { lon, lat });
    ok(!unmapped && !!mapped && mapped.roles.ruin?.placeId === 'l9' && !!looked, 'a ruin to be cleared must be one on the map; one only watched from outside need not be');
    const bad = JSON.parse(JSON.stringify(TEMPLATE_BY_ID.get('job_clear')));
    bad.roles.ruin = { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' };
    ok(checkTemplates([bad]).some((f) => /not a place of the country about/.test(f)), 'and a template working in anything else is caught');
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
  const peace = s.events.candidates('road').map(([k]) => k);
  ok(peace.includes('wardens') && !peace.includes('patrol'), `at peace, the road's wardens ride it, not the army (${peace.join(', ')})`);
  (s.realms as unknown as { atWar: () => boolean }).atWar = () => true;
  const road = s.events.candidates('road').map(([k]) => k), wild = s.events.candidates('wilds').map(([k]) => k), inTown = s.events.candidates('town').map(([k]) => k);
  ok(road.includes('patrol') && road.includes('camp') && wild.includes('camp') && !wild.includes('patrol') && !inTown.includes('patrol') && !road.includes('wardens'), `at war: patrols on the roads, camps by them and in the wilds (${road.join(', ')})`);

  // (No other events begun by the storyteller while these are tried.)
  s.events.nextAt = 1e15;

  // A patrol on the road, met by one who is not a deserter: news, and a dispatch to carry.
  const res = (id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;
  const meet = (r: Resident) => {
    r.x = s.game.px + 1;
    r.y = s.game.py;
    r.z = s.game.z;
  };
  /** No one about at blows with anyone (the town's events of the weeks just passed), and the wanderer whole. */
  const calm = () => {
    for (const r of s.people.everyone()) if (r.fight) s.people.release(r);
    for (const e of s.events.list) if (e.kind !== 'camp' && e.kind !== 'patrol') e.state = 'done';
    // (The body brought up to the clock first: the test moves time on without it.)
    refresh();
    s.advance(1);
    refresh();
  };
  const evOpt = (id: string, what: string) => s.events.optionsFor(id).find((o) => o.id.endsWith(`:${what}`));
  const patrol = await s.events.begin('patrol', 'road') ? s.events.list.at(-1)! : null;
  ok(!!patrol && patrol.people.length === 3 && /patrol of the Kingdom of Ard/i.test(said.at(-1) ?? ''), `a patrol comes along the road: ${said.at(-1)}`);
  if (patrol) {
    const sgt = res(patrol.people[0].p.id);
    meet(sgt);
    s.events.run();
    ok(patrol.done === 'stopped' && /Seen anything of the enemy/.test(said.at(-1) ?? ''), `the sergeant stops the wanderer: ${said.at(-1)}`);
    const news = s.events.choose(evOpt(sgt.p.id, 'news')!.id);
    const job = s.events.choose(evOpt(sgt.p.id, 'dispatch')!.id);
    const dq = Q.list.find((q) => q.template === 'war_dispatch');
    ok(!!news && !!dq && dq.state === 'active' && inv.d.items.some((i) => i.quest === dq.id), `news of the war ("${news}"), and a dispatch to carry: ${job}`);
  }
  // Met again as a deserter: known, seized, and taken by the army.
  D.d!.state = 'wanted';
  const knows = D.knows.bind(D);
  D.knows = () => true;
  s.events.list = [];
  (s.events as unknown as { last: Record<string, number> }).last = {};
  const patrol2 = await s.events.begin('patrol', 'road') ? s.events.list.at(-1)! : null;
  if (patrol2) {
    const sgt = res(patrol2.people[0].p.id);
    meet(sgt);
    s.events.run();
    const soldiers = patrol2.people.map((x) => res(x.p.id)).filter(Boolean);
    ok(patrol2.done === 'seize' && soldiers.every((r) => r.fight?.intent === 'arrest' && r.fight.foe === 'player') && /Take the deserter/.test(said.at(-1) ?? ''), `the sergeant knows the deserter, and the patrol comes to take them: ${said.at(-1)}`);
    calm();
    const t1 = s.game.time;
    s.justice.arrest(sgt);
    refresh();
    ok((D.d?.state as string) === 'cleared' && D.d?.how === 'served' && s.game.time - t1 >= 44 * 86400, 'yielded to the patrol, the deserter is flogged, held in the stockade, and made to serve out the term');
  }
  // A long sentence is lived through: water and bread enough (game/justice.ts).
  calm();
  const lived = s.justice.jail(60);
  ok(lived && !s.state.dead, 'sixty days in the cells are lived through, on bread and water');
  // A camp: known by its soldiers; or, given up there, the term served.
  D.d!.state = 'wanted';
  s.events.list = [];
  (s.events as unknown as { last: Record<string, number> }).last = {};
  const camp = await s.events.begin('camp', 'wilds') ? s.events.list.at(-1)! : null;
  ok(!!camp && camp.people.some((x) => x.part === 'sutler') && camp.people.filter((x) => x.part === 'soldier').length === 4 && /camp of an army/.test(said.at(-1) ?? ''), `an army's camp lies by the way: ${said.at(-1)}`);
  if (camp) {
    const sgt = res(camp.people[0].p.id);
    ok(!!evOpt(sgt.p.id, 'surrender') && !evOpt(sgt.p.id, 'enlist'), 'its sergeant will take a deserter who gives themself up');
    const soldier = res(camp.people.find((x) => x.part === 'soldier')!.p.id);
    meet(soldier);
    (s.game as unknown as { isVisible: () => boolean }).isVisible = () => true;
    s.events.run();
    ok(camp.done === 'seize' && soldier.fight?.intent === 'arrest', 'near the camp, its soldiers know the deserter and come to take them');
    camp.done = undefined;
    // (Not known this time: the deserter walks up of their own will.)
    D.knows = () => false;
    calm();
    const said0 = s.events.choose(evOpt(sgt.p.id, 'surrender')!.id);
    refresh();
    ok((D.d?.state as string) === 'cleared' && /serve out your term/.test(said0), `given up at the camp, the term is served: ${said0.slice(0, 90)}...`);
  }
  D.knows = knows;
  // One who is no deserter may take service there.
  s.events.list = [];
  (s.events as unknown as { last: Record<string, number> }).last = {};
  const camp2 = await s.events.begin('camp', 'wilds') ? s.events.list.at(-1)! : null;
  if (camp2) {
    const sgt = res(camp2.people[0].p.id);
    calm();
    const c2 = inv.money(), t2 = s.game.time;
    const did = s.events.choose(evOpt(sgt.p.id, 'enlist')!.id);
    refresh();
    ok(inv.money() - c2 === 60 && s.game.time - t2 >= 30 * 86400 && /serve a month/.test(did), `and anyone else may take service for a month: ${did}`);
  }

  // ---- Kept in a save ----
  const ex = D.export();
  D.import(undefined);
  ok(!D.d, 'a save without a deserter has none');
  D.import(ex);
  ok(D.d?.how === 'served', 'and one with a deserter keeps the state');

  if (failures) {
    console.log(`\n${failures} failure(s)`);
    process.exit(1);
  }
  console.log('\nall quest depth tests passed');
  process.exit(0);
}

void main();
