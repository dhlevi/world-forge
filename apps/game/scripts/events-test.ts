/**
 * Events and ad-hoc quests (stage Q4; game/events.ts): the storyteller's choice by place and by how
 * the wanderer fares, and its pace; each event's people in the world and what can be done with them
 * (a cart mended, a wounded traveller tended, a beast hunted for a shepherd's child, a letter brought
 * by a messenger, a rival met away from home, men of a feuding house, a thief caught, a brawl, a
 * fire, a festival); a road event stopping a journey; and events kept in a save.
 * npx tsx apps/game/scripts/events-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { Skills, Mood } from '../src/actors/components';
import { History, type Tie } from '../src/actors/components/history';
import { tieKey } from '../src/actors/creation/hooks';
import { Needs } from '../src/actors/needs';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import { Conversation } from '../src/game/conversation';
import { Events, type EventKind } from '../src/game/events';
import type { Resident } from '../src/world/population';
import type { ChunkData, LocalSite, PlacedPerson, RouteStep, StartSite, TieFolk, TiePlaced } from '../src/worker/protocol';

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

function world(people: PlacedPerson[]): SessionWorld {
  return {
    bus: new MessageDispatcher(),
    requestChunk: () => {},
    climate: async () => ({ warm: 18, cold: 2, precipSummer: 700, precipWinter: 700, windU: 0.6, windV: 0 }),
    requestRoute: async () => ({ steps: null, partial: false }),
    requestPeople: async () => ({ people, radius: 96 }),
    site: async () => ({ site: null, gates: [] }),
    starts: () => [],
    // The people of the life: each placed at a house of the town (where it is does not matter here).
    ties: async (folk: TieFolk[]) => folk.map((f, i): TiePlaced => ({ key: f.key, name: f.name ?? `Hroth Feuder`, given: f.given ?? 'Hroth', trade: f.trade ?? 'farmer', siteId: f.kind === 'rival' || f.kind === 'feud' ? 'c9' : 'c1', siteName: f.kind === 'rival' || f.kind === 'feud' ? 'Ashby' : 'Onson', household: f.name ? `the household of ${f.name}` : 'the household of Hroth Feuder', lon: 10 + i * 0.001, lat: 50 })),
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


const LIFE: Tie[] = [
  { kind: 'parent', name: 'Orm Haldsson', text: 'Your father, Orm Haldsson, a cooper.', alive: true },
  { kind: 'sibling', name: 'Brand Ormsson', text: 'Your elder brother, Brand Ormsson.', alive: true },
  { kind: 'rival', name: 'Ketil Grimsson', text: 'Ketil Grimsson has hated you since your days as a carter.', alive: true },
  { kind: 'feud', text: 'A feud with another family of your home, over a death neither side forgives.' },
];

async function main(): Promise<void> {
  const s = await play([person('Orm', 'cooper', 2, 0, { id: tieKey(LIFE[0]), name: 'Orm Haldsson' }), person('Ulf', 'cooper', -3, 1)]);
  s.field.stepMs = 0;
  const g = s.game, ev = s.events, inv = s.player!.get(Inventory)!, sk = s.player!.get(Skills)!;
  const h = s.player!.get(History)!;
  h.d.ties = LIFE.map((t) => ({ ...t }));
  h.d.start = { id: 'clean', kind: 'clean', label: '', about: '' };
  await s.life.begin(false);
  await s.quests.prepareHere();
  const rested = () => Object.assign(s.player!.need(Needs).d, { hydrated: 100, hydrationL: 2, stomachL: 0.5, nourish: 100, stomachKcal: 800, reserveKcal: 2000, fatigue: 0, debt: 0, heat: 0 });
  /** Brings an event's person beside the wanderer (in place of their walking up). */
  const beside = (r: Resident) => s.people.setNear(r, g, { x: g.px, y: g.py, z: null }, 1, 1.5, () => g.dice.random());
  const res = (id: string) => [...s.people.everyone()].find((r) => r.p.id === id)!;
  const lastLog = () => g.hud.log[g.hud.log.length - 1]?.text ?? '';
  const start = async (k: EventKind, where: 'road' | 'wilds' | 'town' = 'road') => {
    const ok2 = await ev.begin(k, where);
    return ok2 ? ev.list[ev.list.length - 1] : null;
  };
  const finish = (e: { state: string; ends: number }) => {
    e.state = 'done';
    e.ends = g.time;
  };

  // ---- What can happen, and the pace ----
  const town = ev.candidates('town').map(([k]) => k), road = ev.candidates('road').map(([k]) => k);
  ok(town.includes('thief') && town.includes('festival') && !town.includes('cart'), `in town: ${town.join(', ')}`);
  ok(road.includes('cart') && road.includes('pedlar') && road.includes('messenger') && !road.includes('thief'), `on the road: ${road.join(', ')}`);
  ok(road.includes('rival') && road.includes('feud'), 'a rival and a feuding house, who live elsewhere, may be met here');
  inv.d.copper = 5;
  const poorCart = ev.candidates('road').find(([k]) => k === 'cart')![1];
  inv.d.copper = 500;
  ok(poorCart === 2 * ev.candidates('road').find(([k]) => k === 'cart')![1], 'one who is poor is offered more work');
  s.health()!.hurt({ kind: 'cut', sev: 30, cause: 'a test', region: 'arms', now: g.time });
  ok(!ev.candidates('road').some(([k]) => k === 'feud') && !ev.candidates('town').some(([k]) => k === 'thief'), 'one who is hurt is spared ambushes and chases');
  s.health()!.d.wounds = [];
  ev.run();
  ok(ev.nextAt >= g.time + 11 * 3600, 'the first event not before half a day of play');

  // ---- A carter with a wheel off ----
  const cart = await start('cart');
  ok(!!cart && res(cart.people[0].p.id)?.present === true && /a wheel has come off/.test(lastLog()), `a carter is set down near the wanderer: ${lastLog()}`);
  ok(!!ev.pressing() && ev.nextAt >= g.time + 23 * 3600, 'it presses, and a quiet stretch follows it');
  sk.d.levels.carpentry = 90;
  const carter = new Conversation(s, res(cart!.people[0].p.id));
  carter.begin(1);
  const c0 = inv.d.copper;
  carter.ask(carter.options().find((o) => o.id.endsWith(':help'))!.id);
  ok(inv.d.copper > c0 && cart!.done === 'helped', `helped, the carter pays (${inv.d.copper - c0} copper)`);
  finish(cart!);

  // ---- A wounded traveller ----
  const hurt = await start('wounded');
  const wr = res(hurt!.people[0].p.id);
  ok(wr.plight === 'down' && /calls out weakly/.test(lastLog()), 'a wounded traveller lies by the way');
  sk.d.levels.medicine = 90;
  inv.stow((await import('../src/actors/items/item')).makeItem('bandages', { qty: 3 }));
  rested();
  s.justice.mercy(wr, 'tend');
  ev.run();
  ok(hurt!.done === 'tended' && wr.plight === undefined, `tended, they thank the wanderer: ${lastLog()}`);
  finish(hurt!);

  // ---- A shepherd's child: a beast at the flock ----
  const boyEv = await start('wolfboy');
  ok(!!boyEv, 'a shepherd child comes running');
  const boy = res(boyEv!.people[0].p.id);
  beside(boy);
  ev.run();
  ok(boyEv!.done === 'asked' && /at our flock/.test(lastLog()), `beside the wanderer, the child asks for help: ${lastLog()}`);
  const talkBoy = new Conversation(s, boy);
  talkBoy.begin(1);
  talkBoy.ask(talkBoy.options().find((o) => o.id.endsWith(':hunt'))!.id);
  const bounty = s.quests.list.find((q) => q.id === boyEv!.quest)!;
  ok(!!bounty && bounty.template === 'job_bounty' && bounty.deadline! - g.time <= 86400 + 60, `an ad-hoc bounty, to be done today: ${bounty?.text}`);
  for (let i = 0; i < (s.quests.current(bounty)!.tasks[0].count ?? 1); i++) s.quests.onKill(bounty.roles.prey!.species!);
  const claim = new Conversation(s, boy);
  claim.begin(1);
  const c1 = inv.d.copper;
  claim.ask(claim.options().find((o) => o.id.startsWith(`q:${bounty.id}`))!.id);
  ok(bounty.state === 'done' && inv.d.copper > c1, 'the beast killed, the child pays what the family promised');
  finish(boyEv!);

  // ---- A pedlar ----
  const ped = await start('pedlar');
  g.time += 60;
  s.people.run(g);
  const pedTalk = new Conversation(s, res(ped!.people[0].p.id));
  pedTalk.begin(1);
  ok(pedTalk.options().some((o) => o.id === 'trade'), 'a pedlar by the way has wares to see');
  finish(ped!);

  // ---- Word from the life: a messenger ----
  const msg = await start('messenger');
  ok(!!msg, 'a messenger is sent');
  beside(res(msg!.people[0].p.id));
  ev.run();
  ok(msg!.done === 'delivered' && /hands you a letter from/.test(g.hud.log.slice(-3).map((l) => l.text).join(' ')), `the letter is handed over: ${g.hud.log.slice(-3).map((l) => l.text).join(' ')}`);
  ok(!!msg!.quest && s.quests.list.some((q) => q.id === msg!.quest && q.template === 'tpl_family_ill'), 'word that a parent is ill: home to their bedside, and herbs for them, in the journal');
  for (const k of Object.keys(sk.d.languages)) sk.d.languages[k].read = 0;
  finish(msg!);

  // ---- A rival met away from home ----
  const rv = await start('rival');
  ok(!!rv && rv.people[0].p.id === tieKey(LIFE[2]), 'the rival comes, as themselves');
  const rq = s.quests.list.find((q) => q.id === rv!.quest);
  ok(rq?.template === 'tpl_rival' && rq.state === 'active' && /come looking for me/.test(rq.text), `the matter of the rival, to settle: ${rq?.text}`);
  beside(res(rv!.people[0].p.id));
  ev.run();
  ok(rv!.done === 'met' && /We meet again/.test(lastLog()), 'they stop in front of the wanderer');
  const face = new Conversation(s, res(rv!.people[0].p.id));
  face.begin(1);
  ok(face.options().some((o) => o.id.endsWith(':peace')), 'and the ways to settle it are there in the talk');
  sk.d.levels.persuasion = 100;
  face.ask(face.options().find((o) => o.id.endsWith(':peace'))!.id);
  ev.run();
  ok(rq!.state === 'done' && rv!.state === 'done', 'peace made, the rival goes their way');
  ok(!ev.candidates('road').some(([k]) => k === 'rival'), 'and a rival at peace is not met again');

  // ---- Men of a feuding house ----
  const fd = await start('feud');
  const fighting = fd ? fd.people.filter((x) => res(x.p.id)?.fight?.foe === 'player').length : 0;
  ok(!!fd && fighting >= 1 && /This is for what your family did/.test(lastLog()), `men of the feuding house set on the wanderer (${fighting})`);
  for (const x of fd!.people) {
    const r = res(x.p.id);
    if (r) s.people.release(r);
  }
  ev.run();
  ok(fd!.state === 'done', 'when the fight is over, so is the event');

  // ---- In town: a thief, a brawl, a fire, a festival ----
  const th = await start('thief', 'town');
  const thief = res(th!.people.find((x) => x.part === 'thief')!.p.id);
  ok(thief.plight === 'fleeing' && /Stop, thief/.test(lastLog()), 'a thief runs with a purse');
  thief.plight = 'down';
  const c2 = inv.d.copper;
  ev.run();
  ok(th!.done === 'caught' && inv.d.copper > c2, `caught, the stall-holder pays: ${lastLog()}`);
  finish(th!);
  const br = await start('brawl', 'town');
  const fists = br!.people.map((x) => res(x.p.id)?.fight?.foe);
  ok(fists[0] === br!.people[1].p.id && fists[1] === br!.people[0].p.id, 'two men brawl, each with the other');
  finish(br!);
  const fire = await start('fire', 'town');
  const before = s.law.standing('c1', g.time);
  const hh = new Conversation(s, res(fire!.people[0].p.id));
  hh.begin(1);
  hh.ask(hh.options().find((o) => o.id.endsWith(':buckets'))!.id);
  ok(fire!.done === 'helped' && s.law.standing('c1', g.time) > before, 'helping with the buckets, the town thinks the better of the wanderer');
  finish(fire!);
  const fest = await start('festival', 'town');
  ok(!!fest && s.player!.get(Mood)!.moodlets.some((m) => m.id === 'festival'), `a festival: ${lastLog()}`);
  finish(fest!);

  // ---- A caravan, and a lost traveller (more on the road) ----
  const car = await start('caravan');
  ok(!!car && car.people.length >= 2 && /caravan has halted/.test(lastLog()), `a caravan halted by the way: ${lastLog()}`);
  g.time += 60;
  s.people.run(g);
  const mer = new Conversation(s, res(car!.people[0].p.id));
  mer.begin(1);
  ok(mer.options().some((o) => o.id === 'trade'), 'its merchant has wares to see');
  finish(car!);
  const lost = await start('lost', 'wilds');
  ok(!!lost && /lost the way/.test(lastLog()), `a lost traveller: ${lastLog()}`);
  sk.d.levels.survival = 90;
  const pil = new Conversation(s, res(lost!.people[0].p.id));
  pil.begin(1);
  const c5 = inv.d.copper;
  pil.ask(pil.options().find((o) => o.id.endsWith(':way'))!.id);
  ok(lost!.done === 'helped' && inv.d.copper > c5, `set on the right way, they pay a little (${inv.d.copper - c5} copper)`);
  finish(lost!);

  // ---- The road's wardens, and pilgrims (backlog T1, 17 December 2026) ----
  const evOpt = (id: string, what: string) => ev.optionsFor(id).find((o) => o.id.endsWith(`:${what}`));
  const meet = (r: Resident) => Object.assign(r, { x: g.px + 1, y: g.py, z: g.z });
  const war = await start('wardens');
  ok(!!war && war.people.length === 3 && /wardens of the road/.test(lastLog()), `wardens ride along the road: ${lastLog()}`);
  if (war) {
    const w = res(war.people[0].p.id);
    meet(w);
    ev.run();
    ok(war.done === 'stopped' && /Your business/.test(lastLog()), `the warden stops the wanderer: ${lastLog()}`);
    const road2 = ev.choose(evOpt(w.p.id, 'road')!.id);
    ok(!!road2 && /"/.test(road2), `how the road is: ${road2}`);
    const work = ev.choose(evOpt(w.p.id, 'work')!.id);
    ok(!!work, `and work, if there is any: ${work}`);
    finish(war);
  }
  // A notorious face: the fine on the road.
  (s.reputation as unknown as { notorious: () => boolean }).notorious = () => true;
  let known: typeof war = null;
  for (let i = 0; i < 12 && !known; i++) {
    g.time += 3600;
    const e = await start('wardens');
    if (!e) break;
    meet(res(e.people[0].p.id));
    ev.run();
    if (e.done === 'known') known = e;
    else finish(e);
  }
  ok(!!known && /I know that face/.test(lastLog()), `a notorious face is known: ${lastLog()}`);
  if (known) {
    const w = res(known.people[0].p.id);
    inv.d.copper = 500;
    const paid = ev.choose(evOpt(w.p.id, 'fine')!.id);
    ok(known.done === 'fined' && inv.d.copper === 470, `the fine paid on the road: ${paid}`);
    finish(known);
  }
  delete (s.reputation as unknown as { notorious?: unknown }).notorious;
  const pg = await start('pilgrims');
  ok(!!pg && pg.people.length >= 4 && /pilgrims rests/.test(lastLog()), `a company of pilgrims: ${lastLog()}`);
  if (pg) {
    const pr = res(pg.people[0].p.id);
    const news = ev.choose(evOpt(pr.p.id, 'news')!.id);
    ok(!!news && /shrine/.test(news), `where they are bound: ${news}`);
    const c0 = inv.d.copper;
    const alms = ev.choose(evOpt(pr.p.id, 'alms')!.id);
    ok(inv.d.copper === c0 - 3 && /Bless you/.test(alms ?? '') && !evOpt(pr.p.id, 'alms'), `alms given: ${alms}`);
    ok(!evOpt(pr.p.id, 'bless'), 'no blessing offered to one with no curse on them');
    finish(pg);
  }

  // ---- The town after dark ----
  const day = ev.candidates('town').map(([k]) => k);
  g.time += ((22 - ((g.time % 86400) / 3600)) + 24) % 24 * 3600;
  const night = ev.candidates('town').map(([k]) => k);
  ok(!day.includes('cry') && night.includes('cry') && night.includes('drunk') && !night.includes('festival'), `after dark in town: ${night.join(', ')}`);
  const cry = await start('cry', 'town');
  ok(!!cry && /Help! Thieves!/.test(lastLog()), `a cry for help: ${lastLog()}`);
  const pads = cry!.people.filter((x) => x.part === 'footpad').map((x) => res(x.p.id)).filter((r) => !!r);
  ok(pads.length >= 1 && pads.every((r) => r.fight?.foe === cry!.people[0].p.id), 'footpads set on someone in the street');
  const c6 = inv.d.copper;
  for (const r of pads) {
    r.fight = undefined;
    r.plight = 'down';
  }
  ev.run();
  ok(cry!.done === 'saved' && inv.d.copper > c6, `the footpads beaten off, the one saved pays: ${lastLog()}`);
  finish(cry!);
  const drunk = await start('drunk', 'town');
  ok(!!drunk && /drunk lurches/.test(lastLog()), `a drunk: ${lastLog()}`);
  sk.d.levels.persuasion = 95;
  const dt = new Conversation(s, res(drunk!.people[0].p.id));
  dt.begin(1);
  dt.ask(dt.options().find((o) => o.id.endsWith(':calm'))!.id);
  ok(drunk!.done === 'calmed' || drunk!.done === 'swung', `talked to: ${dt.lines.at(-1)?.text}`);
  finish(drunk!);

  // ---- The storyteller: one pressing event at a time ----
  const c3 = await start('cart');
  ev.nextAt = g.time - 1;
  const n = ev.list.length;
  ev.run();
  ok(ev.list.length === n, 'while an event presses, no other begins');
  finish(c3!);
  ev.run();
  ok(ev.list.filter((e) => e.state !== 'done').length <= 1, 'with none pressing, one due begins (if anything can happen here)');

  // ---- On the road: an event due stops the journey ----
  const ev2 = new Events(s);
  ev2.nextAt = g.time - 1;
  const st = { way: 'road', cx: 0, cy: 0 } as unknown as RouteStep;
  let stopped = false;
  const stop = s.travel.stop.bind(s.travel);
  s.travel.stop = () => {
    stopped = true;
    stop();
  };
  for (let i = 0; i < 200 && !stopped; i++) ev2.roadside(st);
  ok(stopped, 'travelling a road with an event due, the journey stops for it');
  s.people.extra = () => ev.people();

  // ---- Kept in a save ----
  const c4 = await start('cart');
  const saved = s.snapshot();
  const ev3 = new Events(s);
  ev3.import(JSON.parse(JSON.stringify(saved.story!.events)));
  ok(ev3.list.some((e) => e.id === c4!.id && e.people[0].p.id === c4!.people[0].p.id) && ev3.nextAt === ev.nextAt, 'events under way, their people, and the clock are kept in a save');
  s.people.extra = () => ev.people();

  const texts = g.hud.log.map((l) => l.text);
  const bad = texts.filter((t) => /\b(\w+n't|\w+'(re|ve|ll|d|m)|(it|that|there|what|he|she|who|here|where)'s)\b|\u2014/i.test(t));
  ok(bad.length === 0, `every line in plain words${bad.length ? `: ${bad.slice(0, 3).join(' | ')}` : ''}`);

  console.log(failures ? `\n${failures} failure(s)` : '\nall ok');
  process.exit(failures ? 1 : 0);
}

void main();
