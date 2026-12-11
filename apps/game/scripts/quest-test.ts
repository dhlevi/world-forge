/**
 * Quests (docs/design/quests.md; stages Q2 and Q2b; game/quests.ts, game/quests/templates.ts): the
 * templates checked against the fixed lists and themselves; the country about and a notice board;
 * the jobs (a bounty claimed, game handed over, a letter carried, a ruin looked into); the missing
 * herd as a Job (a false lead ruled out, the beasts found and driven home), grown to a Chapter (the
 * deeper cause found, investigated and put down), and gone wrong (left too long, the fetching turns
 * to telling: Pivot); a giver dead (Reassign to the household, or Overtaken); the creditor's terms
 * by each branch (paid, an errand, defiance lived through) and waived; the marks and their pay; the
 * journal; and all of it kept in a save, with a quest of the old shape brought forward.
 * npx tsx apps/game/scripts/quest-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { Skills } from '../src/actors/components';
import { makeItem, type Item } from '../src/actors/items/item';
import { Needs } from '../src/actors/needs';
import { Health } from '../src/actors/health';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import { Conversation } from '../src/game/conversation';
import { Quests, type Country, type Quest, type RoleRef } from '../src/game/quests';
import { O, objectId } from '@worldforge/core/local/tiles';
import { CULTURES } from '@worldforge/core/names/cultures';
import { generateWorld } from '@worldforge/core/gen/world';
import { written } from '../src/game/writing';
import type { SiteInfo as Site } from '../src/worker/protocol';
import { plantsFor } from '../src/game/quests/places';
import { checkTemplates, TEMPLATE_BY_ID, TEMPLATES, type Template } from '../src/game/quests/templates';
import { CHECKED_TYPES } from '../src/game/quests/checks';
import { BUILT_TYPES } from '../src/game/quests/model';
import type { Resident } from '../src/world/population';
import type { ChunkData, LocalSite, PlaceRoom, PlacedPerson, SiteInfo, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];

/** People of the street about the wanderer (the worker's stand-in places them). */
const person = (id: string, trade: string, dx: number, dy: number, o: Partial<PlacedPerson> = {}): PlacedPerson => {
  const at = { x: X + dx, y: Y + dy, z: null };
  return {
    id, name: `${id} Holt`, given: id, female: false, age: 30, culture: 0, people: 'the folk', trade, role: 'head', traits: [], means: 'middling',
    household: `the household of ${id}`, homeId: `h-${id}`, ties: [], template: /guard/.test(trade) ? 'guard' : 'craft', day: 0,
    plan: [{ from: 0, to: 24, act: 'work', place: 'out', at }], home: at, at, facing: 's',
    look: { kind: 'human', skin: '#d8b090', hair: '#5a3a20', hairStyle: 'short', beard: 'none', cloth: ['#7a6a50', '#6a5a46', '#4e5a3e'] }, ...o,
  };
};

/** The numbered places the worker's stand-in tells of (game/below.ts), set by a test. */
let roomsAbout: PlaceRoom[] = [];
function world(people: PlacedPerson[]): SessionWorld {
  return {
    requestRooms: async (_x, _y, z) => roomsAbout.filter((r) => r.z === z),
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people, radius: 96 }),
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
    // The country about: wolves and deer, a barrow 3 km to the north, and a town 10 km to the east.
    game: async () => [{ id: 'wolf', density: 1 }, { id: 'red_deer', density: 2 }],
    requestArea: async (box) => {
      const lon = (box.west + box.east) / 2, lat = (box.south + box.north) / 2;
      return { roads: [], places: [{ id: 'l1', name: 'the Old Barrow', tier: 'lair', lon, lat: lat + 0.027 }, { id: 'c2', name: 'Ashby', tier: 'town', lon: lon + 0.14, lat }] };
    },
  };
}
const host = { openCity: async () => {}, toTitle() {}, mercy() {} } satisfies SessionHost;
const site = { id: 's12', name: 'Onson', tier: 'city', population: 40000, lon: 10, lat: 50 } as StartSite;
/** The town about the wanderer. */
const town: LocalSite = { id: 'c1', name: 'Onson', tier: 'town', x: (X + 0.5) * TILE_M, y: -(Y + 0.5) * TILE_M, radiusM: 400 };

/** A session in a grassy town square, with these people about. */
async function play(people: PlacedPerson[], text = fixture): Promise<PlaySession> {
  const restore = readSave(text);
  const o: PlayOptions = { site, tile: [restore.player.x, restore.player.y], sites: [town], gameId: restore.id, settings: restore.settings, restore, character: null };
  const s = new PlaySession(world(people), host, o);
  const N = CHUNK * CHUNK;
  const [cx0, cy0] = [Math.floor(X / CHUNK), Math.floor(Y / CHUNK)];
  for (let cy = cy0 - 1; cy <= cy0 + 1; cy++) for (let cx = cx0 - 1; cx <= cx0 + 1; cx++) {
    s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object: new Uint8Array(N), area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [], ms: 0 } as ChunkData);
  }
  s.game.z = null;
  s.advance(1);
  // The people come from the worker's stand-in: wait for them, then let them be placed.
  for (let i = 0; i < 20 && s.people.size < people.length; i++) await new Promise((r) => setTimeout(r, 5));
  s.advance(1);
  return s;
}
const byId = (s: PlaySession, id: string) => [...s.people.everyone()].find((r) => r.p.id === id) as Resident;

/** Contractions and em dashes (a possessive is allowed). */
const NO_CONTRACTIONS = /\b(\w+n't|\w+'(re|ve|ll|d|m)|(it|that|there|what|he|she|who|here|where)'s)\b|\u2014/i;

async function main(): Promise<void> {
  const s = await play([person('Ewan', 'shepherd', 2, 0, { homeId: 'h-ewan' }), person('Ailsa', 'shepherd', 3, 0, { homeId: 'h-ewan', role: 'wife' }), person('Mora', 'moneylender', -2, 0), person('Brec', 'shepherd', 0, 2),
    person('Garth', 'cooper', -3, 2, { ties: [{ kind: 'owed', text: 'Owed money by Wyn Holt (weaver), two doors down.' }, { kind: 'feud', text: 'At feud with Wyn Holt (weaver), two doors down, over a boundary stone.' }] }),
    person('Wyn', 'weaver', -5, 2)]);
  s.field.stepMs = 0;
  const inv = s.player!.get(Inventory)!;
  const skills = s.player!.get(Skills)!;
  const [lon, lat] = s.travel.party();
  const Q = s.quests;
  /** Brings a lead, a place or beasts to where the wanderer stands (in place of walking there). */
  const here = (p: { lon?: number; lat?: number }) => {
    p.lon = lon;
    p.lat = lat;
  };
  const tick = (secs = 60) => {
    s.game.time += secs;
    rested();
    Q.run();
  };
  /** Fed, watered, rested and warm again (after the clock is moved on). */
  const rested = (): void => refresh();
  const refresh = () => {
    Object.assign(s.player!.need(Needs).d, { hydrated: 100, hydrationL: 2, stomachL: 0.5, nourish: 100, stomachKcal: 800, reserveKcal: 2000, fatigue: 0, debt: 0, heat: 0 });
    const h = s.health();
    if (h) {
      Object.assign(h.d, { wounds: [], cond: {}, blood: Math.max(h.d.blood, Health.fresh(75).blood) });
      delete h.d.dead;
      h.setNow(s.game.time);
    }
  };
  const texts: string[] = [];

  // ---- The templates checked ----
  ok(checkTemplates().length === 0, `every template passes the load-time check${checkTemplates().length ? `: ${checkTemplates().join('; ')}` : ''}`);
  const broken: Template = JSON.parse(JSON.stringify(TEMPLATE_BY_ID.get('tpl_missing_herd')));
  broken.beats[0].tasks[0].type = 'explor' as never;
  broken.beats[1].next = 'nowhere';
  broken.beats.push({ id: 'lost', kind: 'hook', title: 'Lost', tasks: [], next: null });
  broken.roles.obstacle.onMissing = 'abort';
  broken.beats[3].tasks[0].type = 'rescue';
  broken.beats[0].tasks.push({ type: 'defeat', role: 'obstacle', nearM: 500, label: 'x' } as never);
  const faults = checkTemplates([broken]);
  ok(faults.some((f) => /a distance for kills, but no place to measure it from/.test(f)), 'a distance for kills with no place is caught');
  ok(faults.some((f) => /unknown task type "explor"/.test(f)) && faults.some((f) => /"nowhere" that does not exist/.test(f)) && faults.some((f) => /beat lost cannot be reached/.test(f)) && faults.some((f) => /lost: the quest ends here, but it is not an aftermath/.test(f)) && faults.some((f) => /optional, so it must be skipped/.test(f)) && faults.some((f) => /"rescue" is not checked by the engine yet/.test(f)), `a broken template is caught (${faults.length} faults)`);

  // Every type the templates may use has a check, and every check is for a type they may use.
  const unchecked = [...BUILT_TYPES].filter((t) => !CHECKED_TYPES.has(t)), unlisted = [...CHECKED_TYPES].filter((t) => !BUILT_TYPES.has(t));
  ok(!unchecked.length && !unlisted.length, `the types built are the types checked (${[...CHECKED_TYPES].join(', ')})${unchecked.length ? `; no check for ${unchecked.join(', ')}` : ''}${unlisted.length ? `; not listed as built: ${unlisted.join(', ')}` : ''}`);

  // ---- The country about, and a notice board ----
  await Q.prepareHere();
  const c = Q.countryOf('c1')!;
  ok(!!c && c.beasts.length === 2 && c.lairs.length === 1 && c.towns.length === 1, 'the country about holds its beasts, its barrow and its neighbouring town');
  const P = (id: string, kind: SiteInfo['places'][number]['kind'], role?: string) => ({ id, kind, name: `the ${id}`, lon, lat, quarter: '', about: '', role });
  const townSite = { id: 'c1', name: 'Onson', tier: 'town', population: 3000, lon, lat, coreM: 200, radiusM: 400, walls: false, culture: 'the folk', quarters: [],
    places: [P('Golden Goose', 'inn'), P('shambles', 'shop', 'butcher'), P('barracks', 'civic', 'barracks'), P('temple', 'temple'), P('counting-house', 'civic', 'countinghouse'), P('apothecary', 'shop', 'apothecary'), P('market', 'market')] } as unknown as SiteInfo;
  const board = Q.notices(townSite);
  ok(board.length >= 3 && board.length <= 5 && board.every((q) => q.state === 'offered' && TEMPLATE_BY_ID.has(q.template)), `the board has three to five notices from the templates (${board.map((q) => q.template).join(', ')})`);
  ok(JSON.stringify(Q.notices(townSite).map((q) => q.id)) === JSON.stringify(board.map((q) => q.id)), 'the same notices are up through the week');
  texts.push(...board.map((q) => q.text));
  console.log(board.map((q) => `     ${q.title}: ${q.text}`).join('\n'));

  // ---- Work in a city of the deep at war (docs/design/underworld.md, U6) ----
  {
    const city = (id: number, realmId: number, dlon: number, dlat: number) => ({ id, tier: 0, kind: 'cavern', label: 'Great cavern', name: `Deep${id}`, lon: lon + dlon, lat: lat + dlat, r: 40, realmId, city: { name: `Deep${id}`, kind: 'city', people: realmId ? 'Quel' : 'Ilyth', template: 'shadowelf' } });
    const realm = (id: number, other: number, name: string, people: string) => ({ id, name, template: 'shadowelf', culture: 0, people, ruler: 'Matron', title: 'Matron', capital: id, relations: [{ realm: other, stance: 'war' as const }], delves: [] });
    const cave = (id: number, kind: string, dlon: number, o: Record<string, unknown> = {}) => ({ id, tier: kind === 'rift' ? 1 : 0, kind, label: kind, name: `Cave${id}`, lon: lon + dlon, lat, r: 10, ...o });
    const atlas = { places: [city(0, 0, 0, 0), city(1, 1, 2, 0), city(2, 0, 0, 2), cave(3, 'fungal', 0.3), cave(4, 'ruins', 0.5, { ruin: { held: 'monsters' } }), cave(5, 'rift', 0.7, { horror: 'the Burning Maw' })], paths: [{ a: 3, b: -1, entrance: 0, tier: 0, road: false, km: 2, title: 'the way down from the Black Sink', parts: 1 }], mouths: [{ kind: 'sinkhole', lon: lon + 0.2, lat, node: 3, name: 'the Black Sink' }], realms: [realm(0, 1, 'the Ilythi Matronage', 'Ilyth'), realm(1, 0, 'the Quel Matronage', 'Quel')] };
    (s.world as { deepAtlas?: () => Promise<unknown> }).deepAtlas = async () => atlas;
    const dc = await Q.prepare('deeptown0', lon, lat);
    ok(!!dc?.deep && dc.deep.foe.map((x) => x.id).join() === 'deeptown1' && dc.deep.ally.map((x) => x.id).join() === 'deeptown2' && dc.deep.foeRealm?.people === 'Quel' && !dc.beasts.length, 'a city of the deep at war: its friends and its foes are the cities of the deep, not the land about');
    const deepSite = { ...townSite, id: 'deeptown0', name: 'Deep0', places: [P('barracks', 'civic', 'barracks'), P('tavern', 'tavern'), P('guildhall', 'civic', 'guildhall'), P('inn', 'inn')] } as unknown as SiteInfo;
    const war = Q.notices(deepSite);
    ok(war.some((q) => q.template.startsWith('war_')) && war.every((q) => /^(war_|deep_)/.test(q.template)), `its boards offer war work, and the deep's own (${war.map((q) => `${q.template}: ${q.title}`).join('; ')})`);
    texts.push(...war.map((q) => q.text));
    // Peacetime work (from 4 December 2026): bounties on the caverns' beasts, a fallen city cleared, a horror slain.
    ok((dc?.deep?.caverns ?? []).length === 3 && dc!.deep!.caverns!.some((x) => x.beasts.includes('fungal_shambler')) && dc!.deep!.caverns!.some((x) => x.ruin === 'monsters' && x.z === -120) && dc!.deep!.caverns!.some((x) => x.horror && x.z === -320), `the caverns about a city of the deep, their beasts, a fallen city's holders and a horror (${dc?.deep?.caverns?.map((x) => `${x.name}: ${x.beasts.join('/') || x.ruin || x.horror}`).join('; ')})`);
    const dgiver: RoleRef = { kind: 'person', id: 'w1', name: 'warden', given: 'Ilra', siteId: 'deeptown0', siteName: 'Deep0', lon, lat };
    const deepJob = (id: string) => {
      for (let i = 0; i < 50; i++) {
        const q = Q.make(TEMPLATE_BY_ID.get(id)!, dgiver, dc, 900 + i, { lon, lat });
        if (q) return q;
      }
      return null;
    };
    const bounty = deepJob('deep_bounty'), clear = deepJob('deep_clear'), horror = deepJob('deep_horror');
    ok(!!bounty && bounty.roles.cavern?.z === -120 && !!bounty.roles.beast?.species && /through the tunnels/.test(bounty.text), `a bounty on a beast of the caverns: "${bounty?.text}"`);
    ok(!!clear && (clear.roles.beast?.species ?? '').split(',').includes('troll') && /fallen city/.test(clear.text), `a fallen city cleared of its holders: "${clear?.text}"`);
    ok(!!horror && horror.roles.beast?.species === 'deep_horror' && /Burning Maw/.test(horror.text), `a horror slain: "${horror?.title}"`);
    if (clear) {
      Q.take(clear);
      const k = Q.current(clear)!.tasks[0];
      Q.onKill('troll');
      Q.onKill('ghoul');
      Q.onKill('wolf');
      ok(k.got === 2 && (k.species ?? []).length >= 4, `any of the fallen city's holders count toward it, a wolf does not (${k.got} of ${k.count})`);
      Q.giveUp(clear);
    }
    // Ties to the land (from 4 December 2026): a town near a way down knows the deep.
    s.deep.atlas = (await s.deep.load()) ?? (atlas as never);
    const way = s.ties.wayNear(lon, lat);
    ok(way?.mouth.name === 'the Black Sink' && way.city?.city?.name === 'Deep0', `a town near a way down: ${way?.mouth.name}, ${Math.round(way?.km ?? 0)} km off, and below it ${way?.city?.city?.name}`);
    const words = s.ties.gossip(lon, lat, 'c9').map(([t]) => t);
    ok(words.length > 0 && words.every((t) => /^(Lights below|Traders from below|War below)$/.test(t)), `word of the deep on its board: ${words.join(', ')}`);
    // The way down heard of in the town (from 4 December 2026): known, and marked on the travel map.
    const mi = way ? s.deep.atlas!.mouths.indexOf(way.mouth) : -1;
    const before = s.deep.mouthKnown(`deepe${mi}`);
    const told: string[] = [];
    const say = s.game.say.bind(s.game);
    s.game.say = (t: string) => {
      told.push(t);
      say(t);
    };
    const hud = s.game.hud.town;
    s.game.hud.town = { id: 'c9', name: 'Onson' } as never;
    const pz = s.game.z;
    s.game.z = null as never;
    s.ties.hear();
    s.ties.hear();
    s.game.hud.town = hud;
    s.game.z = pz;
    s.game.say = say;
    const heard = told.filter((t) => /a way down into the deep/.test(t));
    ok(mi >= 0 && !before && s.deep.mouthKnown(`deepe${mi}`) && heard.length === 1 && !s.deep.knowMouth(mi), `a way down heard of in the town, once: ${heard[0]}`);
    // In the deep away from its cities, the country is the deep's, not the ruins of the land above
    // (from play, 4 December 2026).
    {
      const g = s.game, pz = g.z, hs = g.hud.settlement, hh = g.hud.halls;
      g.z = -320 as never;
      g.hud.settlement = null;
      g.hud.halls = null;
      const here = Q.hereKey();
      const dc = await Q.prepare(here.key, here.lon, here.lat);
      g.hud.halls = { id: 'deeptown0', name: 'Deep0' };
      const inHalls = Q.hereKey().key;
      g.z = pz;
      g.hud.settlement = hs;
      g.hud.halls = hh;
      ok(/^deepwild:/.test(here.key) && !!dc && dc.lairs.length === 0 && inHalls === 'deeptown0', `the deep's own country (${here.key}: ${dc?.lairs.length} ruins of the land), and a hold's halls are the hold's (${inHalls})`);
    }
    const lc = await Q.prepare('c9', lon, lat);
    ok(lc?.below?.city.id === 'deeptown0' && /Black Sink/.test(lc.below.mouth), `the country about knows the city below (${lc?.below?.city.name}, ${lc?.below?.city.km} km by ${lc?.below?.mouth})`);
    const lgiver: RoleRef = { kind: 'person', id: 'm1', name: 'merchant', given: 'Hob', siteId: 'c9', siteName: 'Onson', lon, lat };
    const goods = Q.make(TEMPLATE_BY_ID.get('below_goods')!, lgiver, lc, 4242, { lon, lat }), word = Q.make(TEMPLATE_BY_ID.get('below_word')!, lgiver, lc, 4243, { lon, lat });
    ok(!!goods && goods.roles.city?.siteId === 'deeptown0' && /Black Sink/.test(goods.text) && !!word && /has not come back/.test(word.text), `work below: "${goods?.title}", "${word?.title}"`);
    const raid = war.find((q) => q.template === 'war_raid');
    if (raid) {
      Q.take(raid);
      Q.onKill('wolf');
      const before = Q.current(raid)?.tasks[0]?.got ?? 0;
      for (let i = 0; i < 6; i++) Q.onKill('foe:1');
      ok(before === 0 && raid.state === 'active' && /^Claim the reward/.test(Q.current(raid)?.tasks[0]?.label ?? ''), `the raid: warriors of the Quel struck down count toward it, a wolf does not (now: ${Q.current(raid)?.tasks[0]?.label})`);
      // (Given up again, so the tests that follow have the journal to themselves.)
      Q.giveUp(raid);
    }
  }

  const place = (id: string): RoleRef => ({ kind: 'place', id, placeId: id, name: `the ${id}`, siteId: 'c1', siteName: 'Onson', lon, lat });
  let seedN = 1;
  const make = (tpl: string, giver: RoleRef, test: (q: Quest) => boolean = () => true, o = {}) => {
    for (let i = 0; i < 400; i++) {
      const q = Q.make(TEMPLATE_BY_ID.get(tpl)!, giver, c, seedN++, { lon, lat }, o);
      if (q && test(q)) return q;
    }
    throw new Error(`no ${tpl} quest made`);
  };

  // ---- A bounty: the hunt, then the claim at the barracks ----
  const bounty = make('job_bounty', place('barracks'), (q) => q.roles.prey?.species === 'wolf');
  texts.push(bounty.text);
  Q.take(bounty);
  ok(bounty.parts.length === 1 && Q.current(bounty)!.tasks[0].type === 'defeat', `a bounty begins with the hunt: ${bounty.text}`);
  Q.onKill('red_deer');
  ok((Q.current(bounty)!.tasks[0].got ?? 0) === 0, 'a deer killed does not count toward a bounty on wolves');
  const wolves = Q.current(bounty)!.tasks[0].count ?? 1;
  for (let i = 0; i < wolves; i++) s.fights.carcass(SPECIES_BY_ID.get('wolf')!, s.game.px + 3, s.game.py, null);
  ok(bounty.parts.length === 2 && Q.current(bounty)!.tasks[0].type === 'talk', `the wolves killed (${wolves}), the next part is to claim it`);
  const claim = Q.optionsFor({ placeId: 'barracks', siteId: 'c1' });
  ok(claim.length === 1 && Q.optionsFor({ placeId: 'temple', siteId: 'c1' }).length === 0, `it is claimed at the barracks, not elsewhere: "${claim[0]?.label}"`);
  const before = inv.d.copper;
  const said = Q.choose(claim[0].id);
  ok(bounty.state === 'done' && inv.d.copper > before, `claimed, the bounty is paid: ${said}`);
  ok(!!bounty.marks?.includes('fast') && !!bounty.marks?.includes('clean') && inv.d.copper - before > bounty.reward.copper, `done quickly and cleanly, it pays more than promised (${inv.d.copper - before} for ${bounty.reward.copper})`);

  // ---- Game handed over; a crime spoils the Clean mark ----
  const game = make('job_game', place('shambles'));
  // (Plain game, without the turn it may hide: depth-test.ts tries that.)
  game.flags = [];
  Q.take(game);
  const hand = () => Q.optionsFor({ placeId: 'shambles', siteId: 'c1' })[0];
  ok(/You have 0 of the/.test(hand()?.why ?? ''), `game not yet brought cannot be handed over: ${hand()?.why}`);
  inv.stow(makeItem('raw_meat', { qty: 3 }));
  inv.stow(makeItem('raw_meat', { qty: 3 }));
  inv.stow(makeItem('raw_meat', { qty: 3 }));
  const meat = () => inv.d.items.filter((i) => i.def === 'raw_meat').reduce((k, i) => k + i.qty, 0);
  const had = meat();
  s.law.crime({ id: 'c1', name: 'Onson' }, 'theft', 'a stall', 0, s.game.time);
  Q.choose(hand().id);
  ok(game.state === 'done' && meat() === had - game.n, `the game wanted is taken, the rest kept (${had} less ${game.n} leaves ${meat()})`);
  ok(!game.marks?.includes('clean'), 'a theft, even unseen, spoils the Clean mark');

  // ---- A letter carried, and handed over at an inn of its town ----
  const letter = make('job_letter', place('counting-house'));
  Q.take(letter);
  const note = inv.d.items.find((i) => i.quest === letter.id);
  ok(!!note && /Ashby, 10 km to the east/.test(letter.text), `the letter is in hand: ${note?.name}; ${letter.text}`);
  ok(Q.optionsFor({ placeId: 'Golden Goose', siteId: 'c1', handover: true }).length === 0, 'it cannot be handed over in the wrong town');
  const there = Q.optionsFor({ placeId: 'inn', siteId: 'c2', handover: true });
  ok(there.length === 1 && Q.optionsFor({ placeId: 'smithy', siteId: 'c2', handover: false }).length === 0, `in Ashby, at an inn: "${there[0]?.label}"`);
  Q.choose(there[0].id);
  ok(letter.state === 'done' && !inv.d.items.some((i) => i.quest === letter.id), 'handed over, the letter is paid for, and gone from the pack');

  // ---- A ruin looked into, and told of ----
  const scout = make('job_scout', place('temple'));
  Q.take(scout);
  tick();
  ok(scout.parts.length === 1, 'not reached from the town');
  here(Q.current(scout)!.tasks[0]);
  tick();
  ok(scout.parts.length === 2, 'reached, the next part is to tell of it');
  Q.choose(Q.optionsFor({ placeId: 'temple', siteId: 'c1' })[0].id);
  ok(scout.state === 'done', 'and told of, it is done');

  // ---- Time run out; work given up ----
  const fish = make('job_fish', place('Golden Goose'));
  Q.take(fish);
  fish.deadline = s.game.time - 1;
  Q.run();
  ok(fish.state === 'expired', 'work not done in time runs out');
  const herbs = make('job_herbs', place('apothecary'));
  Q.take(herbs);
  ok(Q.giveUp(herbs) === null && herbs.state === 'failed' && !Q.active().includes(herbs), 'work given up is no longer in hand');

  // ---- The missing herd: a Job ----
  const ewan = byId(s, 'Ewan'), ailsa = byId(s, 'Ailsa');
  const shepherd = (r: Resident): RoleRef => ({ kind: 'person', id: r.p.id, name: 'shepherd', given: r.p.given, means: 'middling', siteId: 'c1', siteName: 'Onson', lon, lat });
  const heirs = [{ id: ailsa.p.id, name: 'shepherd', given: ailsa.p.given }];
  const herd = make('tpl_missing_herd', shepherd(ewan), (q) => !q.deep && !!q.roles.obstacle, { heirs });
  texts.push(herd.text);
  Q.take(herd);
  const trail = Q.current(herd)!.tasks[0];
  ok(herd.level === 'job' && trail.type === 'explore' && trail.leads?.length === 2 && trail.leads.filter((l) => l.sure).length === 1, `the herd begins as a Job: a trail with two leads (${trail.leads?.map((l) => l.text).join('; ')})`);
  const wrong = trail.leads!.find((l) => !l.sure)!, right = trail.leads!.find((l) => l.sure)!;
  here(wrong);
  tick();
  ok(wrong.followed === true && !!wrong.found && !trail.done && herd.facts.some((f) => f.act === 'false-lead'), `a false lead is ruled out by what is there: ${wrong.found}`);
  wrong.lon! += 1;
  here(right);
  tick();
  ok(trail.done === true && herd.roles.prize!.state === 'found' && herd.parts.length === 2, `the sure lead finds them: ${right.found}`);
  const recover = Q.current(herd)!;
  ok(recover.tasks.length === 2 && recover.tasks[0].type === 'defeat' && recover.tasks[0].optional === true && recover.tasks[1].type === 'retrieve', `the next part: ${recover.tasks.map((k) => k.label).join('; ')}`);
  ok(Q.optionsFor({ personId: ewan.p.id })[0]?.why === 'They are not with you: you must round them up first.', 'found is not yet brought home');
  here(herd.roles.prize!);
  rested();
    for (let i = 0; i < 6 && herd.roles.prize!.state !== 'driven'; i++) await Q.fieldAct(Q.fieldActions()[0].id);
  ok(herd.roles.prize!.state === 'driven', 'rounded up (Animal handling), they are driven along');
  const home = Q.optionsFor({ personId: ewan.p.id });
  Q.choose(home[0].id);
  ok(herd.state === 'done' && herd.level === 'job' && !herd.marks?.includes('thorough'), `brought home, the Job is done (marks: ${herd.marks?.join(', ') || 'none'}; the culprit not killed, so not Thorough)`);

  // ---- The missing herd grown to a Chapter ----
  skills.d.levels.tracking = 95;
  skills.d.levels.survival = 95;
  const deep = make('tpl_missing_herd', shepherd(ewan), (q) => q.deep && !!q.roles.deeperCause && !!q.roles.obstacle, { heirs });
  Q.take(deep);
  const t2 = Q.current(deep)!.tasks[0];
  here(t2.leads!.find((l) => l.sure)!);
  for (let i = 0; i < 20 && deep.parts.length < 2; i++) tick(1800);
  ok(deep.flags.includes('foundDeeperSign') && deep.level === 'chapter' && Q.current(deep)?.beat === 'delve', `a sign of something worse grows the Job to a Chapter: ${deep.facts.find((f) => f.act === 'clue')?.what}`);
  const delve = Q.current(deep)!.tasks[0];
  ok(delve.type === 'investigate' && !!delve.leads?.[0]?.text.startsWith('The Old Barrow'), `the next Job is to find out what lairs there: ${delve.label}`);
  here(delve.leads![0]);
  for (let i = 0; i < 20 && deep.parts.length < 3; i++) tick(1800);
  const reck = Q.current(deep)!;
  ok(reck?.beat === 'reckoning' && reck.tasks[0].type === 'defeat' && reck.tasks[0].count === 2, `clues found, the reckoning: ${reck?.tasks.map((k) => k.label).join('; ')}`);
  const obstacle = deep.roles.obstacle!.species!;
  Q.onKill(obstacle);
  Q.onKill(obstacle);
  here(deep.roles.prize!);
  rested();
  for (let i = 0; i < 6 && deep.roles.prize!.state !== 'driven'; i++) await Q.fieldAct(Q.fieldActions()[0].id);
  Q.choose(Q.optionsFor({ personId: ewan.p.id })[0].id);
  ok(deep.state === 'done' && deep.level === 'chapter' && deep.parts.map((p) => p.beat).join(',') === 'trail,delve,reckoning,aftermath', `the Chapter is done, part by part (${deep.parts.map((p) => `${p.title} (${p.level})`).join(', ')})`);

  // ---- Left too long: the beasts are dead, and the fetching becomes the telling (Pivot) ----
  const late = make('tpl_missing_herd', shepherd(ewan), (q) => !q.deep && !!q.roles.obstacle, { heirs });
  Q.take(late);
  tick(5 * 86400);
  ok(late.roles.prize!.state === 'dead' && late.flags.includes('herdLost'), 'four days on, whatever took them has killed them (a clock)');
  here(Q.current(late)!.tasks[0].leads!.find((l) => l.sure)!);
  tick();
  const told = Q.current(late)!.tasks.find((k) => k.id.startsWith('recover.1'))!;
  ok(told.type === 'talk' && /what became of/.test(told.label), `found dead, the fetching turns to telling: "${told.label}"`);
  const c0 = inv.d.copper;
  Q.choose(Q.optionsFor({ personId: ewan.p.id })[0].id);
  ok(late.state === 'done' && inv.d.copper - c0 < late.reward.copper, `told, it is done, for less (${inv.d.copper - c0} of ${late.reward.copper})`);

  // ---- A giver dead: the household takes it up (Reassign), or it is no more (Overtaken) ----
  const ward = make('tpl_missing_herd', shepherd(ewan), () => true, { heirs });
  Q.take(ward);
  s.people.dead.add(ewan.p.id);
  tick();
  ok(ward.state === 'active' && ward.giver.id === ailsa.p.id && ward.giver.was === 'Ewan' && ward.facts.some((f) => f.act === 'reassigned'), `Ewan dead, Ailsa takes the matter up (${Q.tell(ward).slice(-1)[0]})`);
  const brec = byId(s, 'Brec');
  const lone = make('tpl_missing_herd', shepherd(brec));
  Q.take(lone);
  s.people.dead.add(brec.p.id);
  tick();
  ok(lone.state === 'overtaken', 'with no one to take it up, it is overtaken');

  // ---- The creditor's terms ----
  const mora = byId(s, 'Mora');
  const party: RoleRef = { kind: 'person', id: mora.p.id, name: 'moneylender', given: 'Mora', siteId: 'c1', siteName: 'Onson', lon, lat };
  const debt = (id: string, amount: number, p = party) => Q.fromObligation({ id, template: 'tpl_creditor_terms', party: p, amount, what: `${amount} copper lent` })!;
  const d1 = debt('debt-1', 500);
  ok(d1.state === 'active' && Q.current(d1)?.beat === 'demand', `an obligation is a quest of its own: ${d1.text}`);
  const opts = new Conversation(s, mora);
  opts.begin(1);
  const said1 = opts.options().filter((o) => o.id.startsWith('q:'));
  ok(said1.length === 3 && !!said1[0].why && !said1[1].why, `three ways to settle with Mora (paying needs the coin: ${said1[0].why})`);
  opts.ask(said1[1].id);
  ok(Q.current(d1)?.beat === 'errand' && inv.d.items.some((i) => i.quest === d1.id), `asked what else would do: an errand, a sealed note to carry (${Q.current(d1)?.tasks.map((k) => k.label).join('; ')})`);
  Q.choose(Q.optionsFor({ placeId: 'inn', siteId: 'c2', handover: true })[0].id);
  Q.choose(Q.optionsFor({ personId: mora.p.id })[0].id);
  ok(d1.state === 'done' && /cleared by the errand/.test(Q.tell(d1).slice(-1)[0]), `the note delivered, the debt is cleared: ${Q.tell(d1).slice(-1)[0]}`);

  inv.d.copper += 100;
  const d2 = debt('debt-2', 60);
  const c1 = inv.d.copper;
  Q.choose(Q.optionsFor({ personId: mora.p.id }).find((o) => o.id.endsWith('payInFull'))!.id);
  ok(d2.state === 'done' && c1 - inv.d.copper === 60, 'paid in full, the debt is settled and the coin gone');

  const d3 = debt('debt-3', 60);
  Q.choose(Q.optionsFor({ personId: mora.p.id }).find((o) => o.id.endsWith('refuseAndDefy'))!.id);
  ok(Q.current(d3)?.beat === 'defiance' && Q.current(d3)?.tasks[0].type === 'survive', `refused: ${Q.current(d3)?.tasks[0].label}`);
  tick(73 * 3600);
  ok(d3.state === 'done', 'three days lived through, it is settled (for now)');

  const d4 = debt('debt-4', 60, { ...party, id: 'gone-lender', given: 'Odo' });
  s.people.dead.add('gone-lender');
  tick();
  ok(d4.state === 'waived', `a creditor dead with no one to claim it: ${Q.tell(d4).slice(-1)[0]}`);

  // ---- Asked of a person ----
  let asked: Quest | null = null;
  for (let w = 0; w < 20 && !asked; w++) {
    s.game.time += 7 * 86400;
    asked = Q.askOf(byId(s, 'Ailsa'));
  }
  ok(!!asked && asked.giver.kind === 'person' && /^(job_bounty|tpl_missing_herd)$/.test(asked.template), `a shepherd asks in her own words: ${asked?.text}`);
  ok(!!asked && / I /.test(` ${asked.text}`) && !asked.text.includes('Ailsa'), 'and in the first person');

  // ---- From the asker's own ties, and the town's trades (stage Q2c) ----
  const garth = byId(s, 'Garth'), wyn = byId(s, 'Wyn');
  const asPerson = (r: Resident): RoleRef => ({ kind: 'person', id: r.p.id, name: r.p.trade, given: r.p.given, means: 'middling', siteId: 'c1', siteName: 'Onson', lon, lat });
  const owed = make('tie_debt', asPerson(garth));
  ok(owed.roles.other?.id === wyn.p.id && /Wyn, the weaver, owes me/.test(owed.text), `a debt owed to the asker names the one who owes it: ${owed.text}`);
  ok(Array.from({ length: 40 }, (_, i) => Q.make(TEMPLATE_BY_ID.get('tie_debt')!, asPerson(brec), c, 9000 + i, { lon, lat })).every((x) => !x), 'one with no such tie has no such thing to ask');
  Q.take(owed);
  const purse = inv.d.copper;
  Q.choose(Q.optionsFor({ personId: wyn.p.id }).find((o) => o.id.endsWith('spare'))!.id);
  ok(Q.current(owed)?.beat === 'unpaid', 'the debt let be, there is only word to bring back');
  Q.choose(Q.optionsFor({ personId: garth.p.id })[0].id);
  ok(owed.state === 'done' && inv.d.copper === purse, `and Garth pays nothing for it (${Q.tell(owed).slice(-1)[0]})`);
  const peace = make('tie_mediate', asPerson(garth));
  ok(peace.roles.other?.id === wyn.p.id, `a feud gives a peace to make: ${peace.text}`);
  // ---- Vermin at the stores (game/pests.ts; from play, 2 December 2026) ----
  const granary = P('granary', 'shop', 'granary');
  const keepSite = s.hereSite.bind(s);
  s.hereSite = () => ({ ...townSite, places: [granary] }) as SiteInfo;
  const t0 = s.game.time;
  let clean = -1, inf = null as ReturnType<typeof s.pests.at>;
  for (let w = 0; w < 60 && (!inf || clean < 0); w++) {
    s.game.time = t0 + w * 7 * 86400;
    const x = s.pests.at('c1', granary);
    if (x && !inf) inf = x;
    if (!x && clean < 0) clean = s.game.time;
  }
  ok(!!inf && inf.rats >= 6 && clean >= 0, `now and then rats get into the granary (${inf?.rats} of them), and at other times it is clear`);
  s.game.time = clean;
  ok(Array.from({ length: 30 }, (_, i) => Q.make(TEMPLATE_BY_ID.get('job_rats')!, place('granary'), c, 4000 + i, { lon, lat })).every((x) => !x), 'with no rats at the place, nobody asks for its rats killed');
  s.game.time = inf!.began + 3600;
  const rats = make('job_rats', place('granary'));
  const atStart = s.pests.at('c1', granary)!.rats;
  ok(rats.roles.prey?.species === 'rat' && rats.n === atStart && /Rats have got into the stores at the granary/.test(rats.text), `with rats there, the job is for as many as there are: ${rats.text}`);
  Q.take(rats);
  const ratTask = Q.current(rats)!.tasks[0];
  Q.onKill('rat', s.game.px + 3000, s.game.py);
  ok((ratTask.got ?? 0) === 0, 'a rat killed in another town does not count');
  Q.onKill('rat', s.game.px + 4, s.game.py);
  s.pests.onKill('rat', s.game.px + 4, s.game.py);
  ok(ratTask.got === 1 && s.pests.at('c1', granary)!.rats === atStart - 1, 'one killed at the granary counts, and there is one fewer there');
  s.game.time += 15 * 86400;
  const left = s.pests.at('c1', granary)!;
  ok(left.fox !== undefined && left.rats > atStart - 1 - 4, `left alone, there are more of them, and they draw a fox (${left.rats} rats)`);
  const fox = make('job_fox', place('granary'));
  ok(/drawn a fox/.test(fox.text), `then the fox is a job of its own: ${fox.text}`);
  // A anyBounty counts its beasts wherever they are killed; a contract only near the beast's lair.
  const anyBounty = make('job_bounty', place('inn'));
  Q.take(anyBounty);
  const bt = Q.current(anyBounty)!.tasks[0];
  Q.onKill(anyBounty.roles.prey!.species!, s.game.px + 20000, s.game.py);
  ok(bt.got === 1 && !bt.near, 'a bounty counts its beasts killed anywhere');
  Q.list.splice(Q.list.indexOf(anyBounty), 1);
  const huntOf = (id: string) => TEMPLATE_BY_ID.get(id)!.beats.flatMap((b) => b.tasks).find((k) => k.type === 'defeat')!;
  ok(huntOf('contract_night').waitsAt === 'den' && huntOf('contract_night').alsoAt === 'struck' && huntOf('contract_lair').waitsAt === 'ruin' && huntOf('contract_lair').alsoAt === 'struck', 'a contract\'s beast waits where it lairs, and comes by night to where it struck');
  s.hereSite = keepSite;
  Q.list.splice(Q.list.indexOf(rats), 1);
  s.game.time = t0;
  let tied: Quest | null = null;
  for (let w = 0; w < 30 && !tied; w++) {
    s.game.time += 7 * 86400;
    tied = Q.askOf(garth);
  }
  ok(!!tied && /^tie_/.test(tied.template) && tied.roles.other?.id === wyn.p.id, `a cooper asks about his own people: ${tied?.text}`);
  texts.push(owed.text, peace.text, rats.text, ...TEMPLATES.filter((t) => /^(job|tie)_/.test(t.id)).flatMap((t) => [t.title, t.text]).map((x) => x.replace(/\{[^}]*\}/g, 'x')));

  // ---- A contract on a monster (stage Q2d; docs/design/monsters.md) ----
  const cm: Country = { ...c, beasts: [...c.beasts, { id: 'ghoul', density: 0.004 }] };
  let con: Quest | null = null;
  for (let i = 0; i < 200 && !con; i++) {
    const q = Q.make(TEMPLATE_BY_ID.get('contract_lair')!, place('inn'), cm, 7000 + i, { lon, lat });
    if (q?.roles.beast?.species === 'ghoul') con = q;
  }
  ok(!!con && /ghoul/.test(con.text) && /^Wanted/.test(con.text), `a contract on a monster of the country: ${con?.text}`);
  ok(Array.from({ length: 30 }, (_, i) => Q.make(TEMPLATE_BY_ID.get('contract_lair')!, place('inn'), c, 8000 + i, { lon, lat })).every((x) => !x), 'where the bestiary has no monster, there is no such contract');
  // (Without the mate it may have: depth-test.ts tries that.)
  con!.flags = [];
  Q.take(con!);
  ok(con!.level === 'chapter' && /the last at /.test(con!.text), `a Chapter from the start, beginning where it last struck: ${con!.text}`);
  const signs = Q.current(con!)!.tasks[0];
  for (const l of signs.leads ?? []) here(l);
  skills.d.levels.tracking = 95;
  for (let i = 0; i < 12 && !signs.done; i++) tick(1800);
  ok(!!signs.done && Q.tell(con!).some((t) => /gnawed clean: the work of a ghoul\. Ghouls dig/.test(t)), `its signs read tell what it is, and what harms it: ${Q.tell(con!).find((t) => /ghoul/.test(t) && /Silver/.test(t))}`);
  const tracks = Q.current(con!)!.tasks[0];
  ok(tracks.type === 'explore' && (tracks.leads ?? []).length === 2 && tracks.leads!.filter((l) => l.sure).length === 1, `then its tracks, one way true and one old: ${tracks.leads?.map((l) => l.text).join('; ')}`);
  for (const l of tracks.leads ?? []) here(l);
  tick();
  const hunt = Q.current(con!)!.tasks[0];
  ok(hunt.type === 'defeat' && !!hunt.lair && !!hunt.ambush, 'then the hunt, where it lairs (or where it struck, by night)');
  ok(Q.todo(con!).some((t) => /lairs at .*: hunt it there\. Or wait for it after dark at /.test(t)), `the journal says where to find it: ${Q.todo(con!)[0]}`);
  here(hunt.lair!);
  // (Where kills count is the lair too, brought here with it.)
  if (hunt.near) here(hunt.near);
  tick();
  const lurking = [...s.fauna.all()].filter((a) => a.g.id === `quest:${con!.id}:${hunt.id}`);
  ok(lurking.length >= 1 && lurking.every((a) => a.s.id === 'ghoul'), `come near its lair, the wanderer finds it there (${lurking.length} ${lurking[0]?.s.plural})`);
  tick();
  ok([...s.fauna.all()].filter((a) => a.g.id === `quest:${con!.id}:${hunt.id}`).length === lurking.length, 'and it is not placed twice');
  for (let i = 0; i < (hunt.count ?? 1); i++) s.fights.carcass(SPECIES_BY_ID.get('ghoul')!, s.game.px + 4, s.game.py, null);
  ok(Q.current(con!)?.tasks[0].type === 'talk', 'killed, the bounty is to be claimed');
  const night = Q.make(TEMPLATE_BY_ID.get('contract_night')!, place('inn'), cm, 9100, { lon, lat });
  ok(!!night && /Onson/.test(night.text), `one that comes to the town by night: ${night?.text}`);
  ok(!Q.make(TEMPLATE_BY_ID.get('contract_sewer')!, place('inn'), cm, 9200, { lon, lat }), 'a town with no sewers known has no sewer contract');
  texts.push(con!.text, night!.text);

  // ---- A numbered place: told on stepping in, its treasure laid (game/below.ts) ----
  roomsAbout = [{ place: 'g1', kind: 'grove', title: 'Wyrmwood', z: null, n: 1, x: s.game.px - 2, y: s.game.py - 2, w: 5, h: 5, name: 'The standing stones', notes: [
    { label: 'Creature', text: 'A pair of wolves rests in the long grass, wary but not hostile.' },
    { label: 'Treasure', text: 'A leather pouch containing twelve silver groschen and a polished quartz pebble.' },
  ] }];
  (s.below as unknown as { rooms: Map<string, unknown> }).rooms.clear();
  const heard: string[] = [];
  const say0 = s.game.say.bind(s.game);
  s.game.say = (t, tip, tone) => {
    heard.push(t);
    say0(t, tip, tone);
  };
  s.advance(1);
  await new Promise((r) => setTimeout(r, 5));
  s.advance(1);
  s.advance(1);
  s.game.say = say0;
  let pouch: Item | undefined, inPouch: Item[] = [];
  for (let y = s.game.py - 2; y < s.game.py + 3 && !pouch; y++) for (let x = s.game.px - 2; x < s.game.px + 3 && !pouch; x++) {
    pouch = s.game.ground.at(x, y).find((i) => i.def === 'pouch');
    if (pouch) inPouch = s.game.ground.inside(x, y, pouch.uid);
  }
  ok(!!pouch && inPouch.some((i) => i.def === 'coins' && i.qty === 120), `its treasure is laid there, as the key says: a pouch with ${inPouch.map((i) => `${i.qty} ${i.def}`).join(', ')}`);
  ok(heard.some((t) => /^Wyrmwood: the standing stones\. A pair of wolves/.test(t)), `stepping in, it is told (${heard.find((t) => /Wyrmwood/.test(t))})`);
  const n0 = heard.filter((t) => /Wyrmwood/.test(t)).length;
  s.game.say = (t, tip, tone) => {
    heard.push(t);
    say0(t, tip, tone);
  };
  s.advance(1);
  s.game.say = say0;
  ok(heard.filter((t) => /Wyrmwood/.test(t)).length === n0 && s.below.export().stocked.length === 1, 'and only once');
  roomsAbout = [];

  // ---- The journal; and plain words throughout ----
  for (const q of Q.list) texts.push(q.title, ...Q.tell(q), ...q.parts.flatMap((p) => p.tasks.map((k) => k.label)));
  const bad = texts.filter((t) => NO_CONTRACTIONS.test(t) || /\{|\}/.test(t));
  ok(bad.length === 0, `every text in plain words, with nothing left unfilled${bad.length ? `: ${bad.slice(0, 3).join(' | ')}` : ''}`);
  console.log(Q.tell(deep).map((l) => `     ${l}`).join('\n'));

  // ---- Notices written in the town's language, and the board in the square ----
  // The peoples of a world, and their languages and scripts.
  generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 256 } as never, () => {});
  const ci = CULTURES.findIndex((x) => !!x.language);
  const langs = skills.d.languages;
  const saved0 = JSON.parse(JSON.stringify(langs));
  for (const k of Object.keys(langs)) delete langs[k];
  const notice = board[0].text;
  const w0 = written(notice, ci, skills);
  ok(w0.reading === 'none' && w0.read === null && w0.svg.startsWith('<svg') && w0.said !== notice, `one who cannot read sees only the letters (in ${w0.tongue}: "${w0.said.slice(0, 40)}...")`);
  langs['999'] = { name: 'Other', speak: 100, read: 80 };
  langs[String(ci)] = { name: CULTURES[ci].name, speak: 100, read: 0 };
  ok(written(notice, ci, skills).reading === 'none', 'one who reads another language, and speaks this one, cannot read it');
  langs[String(ci)] = { name: CULTURES[ci].name, speak: 0, read: 15 };
  const w1 = written(notice, ci, skills);
  ok(w1.reading === 'letters' && w1.read === w1.said && w1.understood === 0, `one who knows its letters sounds them out: "${w1.read?.slice(0, 50)}..."`);
  langs[String(ci)].speak = 60;
  const w1b = written(notice, ci, skills);
  ok(w1b.reading === 'letters' && w1b.understood > 0.3 && w1b.read !== w1.read, `and knows some of the words from hearing them spoken: "${w1b.read?.slice(0, 60)}..."`);
  langs[String(ci)] = { name: CULTURES[ci].name, speak: 0, read: 30 };
  const w2 = written(notice, ci, skills), w3 = (langs[String(ci)].read = 50, written(notice, ci, skills));
  ok(w2.reading === 'some' && w2.understood > 0 && w3.understood > w2.understood && w2.read !== notice, `one who reads it understands some words in English, more as they read better (${Math.round(w2.understood * 100)} then ${Math.round(w3.understood * 100)} in 100): "${w2.read?.slice(0, 60)}..."`);
  langs[String(ci)].read = 75;
  // The English is the notice's own, in its own order: the words not understood left in the language.
  const ownWords = notice.split(/[^\p{L}'\u2019]+/u).filter(Boolean);
  const kept = (w3.read ?? '').split(/[^\p{L}'\u2019]+/u).filter((x) => ownWords.includes(x));
  let at = 0;
  const inOrder = kept.every((x) => (at = ownWords.indexOf(x, at)) >= 0 && ++at > 0);
  ok(inOrder && kept.length >= ownWords.length * 0.4 && !/\b(PL|PST|SG)\b/.test(w3.read ?? ''), `what is read is the notice itself, in its order, not word senses one by one: "${w3.read}"`);
  let nearly = 50;
  while (nearly < 60 && (langs[String(ci)].read = nearly, written(notice, ci, skills)).understood < 0.85) nearly++;
  const wn = written(notice, ci, skills);
  ok(wn.understood < 0.85 || wn.read === notice, `following nine words in ten or more, it is read as written (at ${nearly}: ${Math.round(wn.understood * 100)} in 100)`);
  ok(written(notice, ci, skills).read === notice, 'one who reads it well reads it all');
  // A board on the ground beside the wanderer, in the town (its plan from the worker).
  const bx = s.game.px + 1, by = s.game.py;
  s.map.setObject(bx, by, objectId('notice_board')!);
  (s.world as { site: SessionWorld['site'] }).site = async () => ({ site: { ...townSite, cultureIndex: ci } as Site, gates: [] });
  s.game.updateHud();
  (s as unknown as { siteCache: Map<string, unknown> }).siteCache.delete('c1');
  s.field.actions(bx, by);
  await new Promise((r) => setTimeout(r, 5));
  let opened: Site | null = null;
  (s.host as { notices?: (x: Site) => void }).notices = (x) => (opened = x);
  const act = s.field.actions(bx, by).find((a) => a.id === 'notices');
  ok(!!act && !act.why, `at a notice board: "${act?.label}"`);
  await s.field.act('notices', bx, by);
  ok((opened as Site | null)?.id === 'c1', 'reading it opens the notices of the town');
  for (const k of Object.keys(langs)) delete langs[k];
  ok(!s.field.actions(bx, by).find((a) => a.id === 'notices')?.why, 'one who cannot read can still look at the board');
  Object.assign(langs, saved0);

  // ---- Kept in a save, and an old quest brought forward ----
  const saved = s.snapshot();
  const q2 = new Quests(s);
  q2.import(JSON.parse(JSON.stringify(saved.story!.quests)));
  ok(q2.list.length === Q.list.length && q2.list.find((q) => q.id === deep.id)?.level === 'chapter', `the quests are kept in a save, and come back as they were (${q2.list.length})`);
  const old = { id: 'qold', kind: 'game', title: 'Game for the table', text: 'The shambles will pay for game.', giver: { kind: 'place', siteId: 'c1', siteName: 'Onson', placeId: 'shambles', name: 'the shambles', lon, lat },
    tasks: [{ type: 'bring', what: 'three cuts of raw meat', match: '^(raw_meat|carcass)$', count: 3 }], reward: { copper: 12, regard: 5 }, state: 'active', posted: 0, took: 0, deadline: s.game.time + 86400,
    facts: [{ t: 0, act: 'took', what: 'three cuts of raw meat', where: 'the shambles', pay: 12 }] };
  q2.import({ list: [old as unknown as Quest] });
  const back = q2.list[0];
  ok(!!back && back.template === 'job_game' && back.parts[0].tasks[0].type === 'collect' && q2.optionsFor({ placeId: 'shambles', siteId: 'c1' }).length === 1, 'a quest saved before the templates is brought forward and can be finished');
  void TEMPLATES;
  void (null as unknown as Country);

  // ---- Work in the places below and about (game/quests/places.ts) ----
  console.log('\nwork in the places');
  {
    const cp: Country = { ...c, lairs: [
      { id: 'crypt9', name: 'the Old Crypt', kind: 'crypt', lon: lon + 0.03, lat },
      { id: 'tower9', name: 'the Black Tower', kind: 'tower', lon, lat: lat + 0.03 },
      { id: 'heart9', name: 'the Burnt Hall', kind: 'ruin', cursed: true, story: 'A witch was burned there, and cursed the ground with her last breath.', lon: lon - 0.03, lat },
      { id: 'heart10', name: 'the Hollow Chapel', kind: 'ruin', cursed: true, curse: 'wasting', heart: 4, story: 'Grave goods were stolen from the barrows there.', lon: lon - 0.04, lat: lat + 0.01 },
    ] };
    const mk = (id: string, giver: RoleRef) => {
      for (let i = 0; i < 50; i++) {
        const q = Q.make(TEMPLATE_BY_ID.get(id)!, giver, cp, 9100 + i, { lon, lat });
        if (q) return q;
      }
      return null;
    };
    const room = (place: string, cleared: boolean) => s.sites.rooms.set(`r:${place}:8:1:0`, { species: 'skeleton', n: 2, dead: cleared ? 2 : 0, since: 0, ...(cleared ? { clearedAt: s.game.time } : {}) });
    // Clearing a tower.
    const clear = mk('job_clear', place('inn'))!;
    const ruin = clear?.roles.ruin?.placeId ?? '';
    ok(['tower9', 'heart9', 'heart10'].includes(ruin) && /^Something has taken the/.test(clear.text), `a place to clear (not the crypt): ${clear?.text}`);
    Q.take(clear);
    room(ruin, false);
    tick();
    ok(!Q.current(clear)!.tasks[0].done, 'not cleared while something lives there');
    room(ruin, true);
    tick();
    ok(Q.current(clear)?.beat === 'claim', 'cleared, it is to be told');
    const tell = Q.optionsFor({ placeId: 'inn', siteId: 'c1' }).find((o) => o.id.startsWith(`q:${clear.id}:`));
    Q.choose(tell!.id);
    ok(clear.state === 'done', `and told ("${tell?.label}"), it is paid`);
    // Laying the dead of a crypt to rest.
    const rest = mk('job_rest', place('temple'))!;
    ok(rest?.roles.ruin?.placeId === 'crypt9', `the dead of a crypt: ${rest?.text}`);
    Q.take(rest);
    s.sites.cleanse('crypt9', s.game.time);
    tick();
    ok(Q.current(rest)?.beat === 'claim', 'its dead laid to rest, it is to be told');
    // An heirloom fetched from where it was lost.
    const heir = mk('job_heirloom', { kind: 'person', id: 'Garth', name: 'merchant', given: 'Garth', siteId: 'c1', siteName: 'Onson', lon, lat })!;
    ok(!!heir && ['tower9', 'crypt9', 'heart9', 'heart10'].includes(heir.roles.ruin?.placeId ?? ''), `an heirloom to fetch: ${heir?.text}`);
    Q.take(heir);
    const at = heir.roles.ruin!.placeId!;
    ok(Q.optionsFor({ personId: 'Garth' }).some((o) => !!o.why), 'not yet found, it cannot be handed over');
    const found = plantsFor(Q, at);
    ok(found.length === 1 && found[0].quest === heir.id && plantsFor(Q, at).length === 0, `it is put in ${heir.roles.ruin!.name} once: the ${found[0]?.name}`);
    s.player!.need(Inventory).d.items.push(found[0]);
    const give = Q.optionsFor({ personId: 'Garth' }).find((o) => !o.why);
    ok(!!give && /Hand over the family reliquary/.test(give.label), `found and carried back: "${give?.label}"`);
    Q.choose(give!.id);
    ok(heir.state === 'done' && !s.player!.need(Inventory).d.items.some((i) => i.quest === heir.id), 'handed over, it is done and paid');
    // A curse lifted at its heart.
    const curse = mk('job_curse', place('temple'))!;
    ok(curse?.roles.ruin?.placeId === 'heart9' && /witch was burned there/.test(curse.text), `a curse to lift: ${curse?.text}`);
    Q.take(curse);
    s.sites.cleanse('heart9', s.game.time);
    tick();
    ok(Q.current(curse)?.beat === 'claim', 'lifted at its heart, it is to be told');
    ok(curse?.roles.ruin?.placeId !== 'heart10', 'the rites job does not take a curse lifted in its own way');
    // A curse lifted in its own way: the Wasting, by burning the wax image (game/quests/places.ts, dispose).
    const wax = mk('curse_wasting', place('temple'))!;
    ok(wax?.roles.ruin?.placeId === 'heart10' && /wax image/.test(wax.text), `a curse of its own kind to lift: ${wax?.text}`);
    Q.take(wax);
    const image = plantsFor(Q, 'heart10');
    ok(image.length === 1 && image[0].name === 'wax image', 'the wax image is put in its heart');
    s.player!.need(Inventory).d.items.push(image[0]);
    const [px, py] = [s.game.px, s.game.py];
    s.game.z = null;
    ok(!s.quests.fieldActions().some((a) => a.id.startsWith('quest:dispose:')), 'away from a fire, it cannot be burned');
    s.map.setObjectAt(px + 1, py, null, O('campfire'));
    const burn = s.quests.fieldActions().find((a) => a.id.startsWith('quest:dispose:'));
    ok(!!burn && !burn.why && /Burn the wax image/.test(burn.label), `beside a fire: "${burn?.label}"`);
    s.field.stepMs = 0;
    // (The work itself undisturbed: the beasts, robbers and thirst of the long tests before would stop it.)
    s.field.work = async () => ({ done: true, spent: 600, why: null });
    await s.quests.fieldAct(burn!.id);
    tick();
    ok(Q.current(wax)?.beat === 'claim' && s.curses.lifted.has(4) && !s.player!.need(Inventory).d.items.some((i) => i.quest === wax.id), 'burnt, the curse on its land is lifted, and it is to be told');
    texts.push(clear.text, rest.text, heir.text, curse.text, wax.text);
  }

  console.log(failures ? `\n${failures} failure(s)` : '\nall ok');
  process.exit(failures ? 1 : 0);
}

void main();
