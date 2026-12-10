/**
 * Talking with people (from play, 27 November 2026; game/conversation.ts): a greeting gives a name
 * to the well disposed; questions answered by regard (who, about themselves, where, what is near,
 * news); persuasion, intimidation, deception and coin; a seller's wares; names and details hidden
 * until told. And fixes from play: running a step at a time, the town known for its city view.
 * npx tsx apps/game/scripts/talk-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { CULTURES } from '@worldforge/core/names/cultures';
import { nativeOf } from '../src/world/speech';
import { gossipFor, NONSENSE } from '../src/game/gossip';
import { written } from '../src/game/writing';
import { signLine, signOf } from '../src/game/signs';
import { Actor } from '../src/actors/actor';
import { Skills as SkillsC } from '../src/actors/components';
import { givenName } from '@worldforge/core/lore/names';
import { mulberry32 } from '@worldforge/core/gen/rng';
import type { SiteInfo } from '../src/worker/protocol';
import { generateWorld } from '@worldforge/core/gen/world';
import { fileURLToPath } from 'node:url';
import { CHUNK, TILE_M } from '@worldforge/core/local/chunk';
import { G, O } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { Skills } from '../src/actors/components';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { Resident } from '../src/world/population';
import type { ChunkData, LocalSite, PlacedPerson, StartSite } from '../src/worker/protocol';

import { AGAIN_S, Conversation, shownOptions } from '../src/game/conversation';
import { residentCard } from '../src/game/person-card';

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



const talkTo = (s: PlaySession, r: Resident) => {
  const c = new Conversation(s, r);
  c.begin(0);
  return c;
};
const said = (c: Conversation) => c.lines.map((l) => l.text).join(' / ');

console.log('names and greetings');
{
  const s = await play([person('Cob', 'cooper', 1, 0), person('Ada', 'baker', -1, 0, { traits: ['Kind'] })]);
  const cob = byId(s, 'Cob');
  ok(!/Cob/.test(residentCard(cob, s.people, s.now()).name), `before a word, a stranger is known by sight ("${residentCard(cob, s.people, s.now()).name}")`);
  const c = talkTo(s, cob);
  ok(s.people.opinions.has('Cob', 'name') && /Cob/.test(said(c)), `greeted, a neutral cooper gives his name: ${said(c)}`);
  ok(residentCard(cob, s.people, s.now()).name.startsWith('Cob'), 'and his card then has it');
  c.ask('self');
  ok(s.people.opinions.has('Cob', 'trade') && !s.people.opinions.has('Cob', 'family'), `asked about himself, a neutral man tells his trade but not his family: ${c.lines[c.lines.length - 1].text}`);
  // Well disposed: more.
  s.people.opinions.add('Ada', 'Ada Holt', 'a kindness', 45, s.now(), 30);
  const a = talkTo(s, byId(s, 'Ada'));
  a.ask('self');
  ok(['trade', 'family', 'traits', 'history'].every((w) => s.people.opinions.has('Ada', w as never)), `a warmly disposed baker tells of her family, her character and her past: ${said(a)}`);
  a.ask('where');
  ok(/Onson/.test(a.lines[a.lines.length - 1].text), `asked where this is: ${a.lines[a.lines.length - 1].text}`);
  a.ask('news');
  ok(a.lines.length >= 7, `and she has news (${a.lines.slice(-3).map((l) => l.text).join(' / ')})`);
  // Hostile: they turn away.
  s.people.opinions.add('Cob', 'Cob Holt', 'struck me', -60, s.now(), 30);
  const h = talkTo(s, cob);
  ok(h.over && /turns away/.test(said(h)), `one hostile turns away: ${said(h)}`);
}

console.log('\nthe talk of an inn\'s common room (from play, 9 December 2026)');
{
  const s = await play([]);
  const inn = s.talking.roomTalk('c1/inn1', true);
  ok(/^A [a-z' ]+: "/.test(inn) && !/still to come/.test(inn), `the travellers tell their news: ${inn}`);
  const n = (inn.match(/: "/g) ?? []).length;
  ok(n >= 1 && n <= 3, `a few things at a time (${n})`);
  let last = inn, rounds = 0;
  while (!/nothing new/.test(last) && rounds++ < 20) last = s.talking.roomTalk('c1/inn1', true);
  ok(/nothing new/.test(last), `asked again and again, the news runs out for the day: ${last}`);
  s.game.time += 86400;
  ok(!/nothing new/.test(s.talking.roomTalk('c1/inn1', true)), 'and there is news again the next day');
  ok(/^(A|An|The) [a-z ]+: "/.test(s.talking.roomTalk('c1/tavern1', false)), 'a tavern\'s talk is told by its locals');
}

console.log('\nthe social skills');
{
  const s = await play([person('Bea', 'weaver', 1, 0), person('Gar', 'guard', -1, 0), person('Tam', 'labourer', 0, 1, { means: 'poor' })]);
  const sk = s.player!.need(Skills);
  sk.d.levels.persuasion = 90;
  s.people.opinions.add('Bea', 'Bea Holt', 'a slight', -20, s.now(), 30);
  const b = talkTo(s, byId(s, 'Bea'));
  b.ask('self');
  ok(/Nothing you need/.test(b.lines[b.lines.length - 1].text), 'a cool weaver will not talk of herself');
  const before = b.regard();
  b.ask('persuade');
  ok(b.regard() > before && !!b.options().find((o) => o.id === 'persuade')?.why, `won over by a fine talker (regard ${Math.round(before)} to ${Math.round(b.regard())}), and only once a talk`);
  // A guard takes a small bribe amiss; a poor labourer takes it gladly.
  const purse = s.player!.need(Inventory).d.copper;
  s.player!.need(Inventory).d.copper = Math.max(purse, 50);
  const g = talkTo(s, byId(s, 'Gar'));
  const gr = g.regard();
  g.ask('bribe:2');
  ok(g.regard() < gr && /buy me/.test(g.lines[g.lines.length - 1].text), 'a guard takes two copper amiss');
  const t = talkTo(s, byId(s, 'Tam'));
  const tr = t.regard(), c0 = s.player!.need(Inventory).d.copper;
  t.ask('bribe:5');
  ok(t.regard() > tr + 10 && s.player!.need(Inventory).d.copper === c0 - 5, `a poor labourer takes five copper gladly (regard ${Math.round(tr)} to ${Math.round(t.regard())})`);
  // Leaning on the watch angers them.
  sk.d.levels.intimidation = 30;
  const g2 = talkTo(s, byId(s, 'Gar'));
  const o0 = s.people.opinions.of('Gar', s.now());
  g2.ask('intimidate');
  ok(s.people.opinions.of('Gar', s.now()) < o0 - 10, 'threatening a guard costs his regard');
}

console.log('\nwares');
{
  const s = await play([person('Ned', 'baker', 1, 0)]);
  const ned = byId(s, 'Ned');
  const c = talkTo(s, ned);
  ok(c.options().some((o) => o.id === 'trade'), `a baker at work offers his wares (${c.options().map((o) => o.id).join(', ')})`);
  const r = c.ask('trade');
  ok(!!r && r.open === 'shop' && r.place?.role === 'bakery', `asking opens his shop (${r && r.place?.name}, ${r && r.place?.role})`);
}

console.log('\nthe town, and running');
{
  const s = await play([]);
  ok(s.game.hud.town?.id === 'c1', 'in the town, it is known for its city view');
  // A step at a time: the run goes tile by tile until something stops it.
  s.field.stepMs = 0;
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 20; dx++) if (s.map.object(X + dx, Y + dy)) s.map.setObject(X + dx, Y + dy, 0);
  s.map.setObject(X + 9, Y, O('wall_stone'));
  const x0 = s.game.px, steps0 = s.game.steps;
  await s.field.run(1, 0);
  ok(s.game.px === X + 8 && s.game.steps - steps0 === s.game.px - x0, `running east goes a tile at a time to the wall (${s.game.px - x0} tiles, ${s.game.steps - steps0} steps)`);
}

console.log('\na failure is not rolled again at once, and every option has a key');
{
  const s = await play([person('Ivo', 'weaver', 1, 0), person('Ula', 'weaver', -1, 0)]);
  const sk = s.player!.need(Skills);
  sk.d.levels.persuasion = 0;
  s.people.opinions.add('Ivo', 'Ivo Marl', 'a slight', -30, s.now(), 30);
  let fails = 0;
  for (let i = 0; i < 6 && !fails; i++) {
    const a = talkTo(s, byId(s, 'Ivo'));
    const r0 = a.regard();
    a.ask('persuade');
    if (a.regard() <= r0) fails++;
    a.ask('bye');
  }
  ok(fails === 1, 'a poor talker fails to win over a cool weaver');
  const again = talkTo(s, byId(s, 'Ivo'));
  const why = again.options().find((o) => o.id === 'persuade')?.why ?? '';
  ok(/not long ago/.test(why), `a new talk does not let it be tried again at once: ${why}`);
  s.game.time += AGAIN_S + 60;
  const later = talkTo(s, byId(s, 'Ivo'));
  ok(!later.options().find((o) => o.id === 'persuade')?.why, 'after a while it can be tried again');
  // Every option of a long talk can be reached by a key, and the ways are a list of their own.
  const u = talkTo(s, byId(s, 'Ula'));
  const all = u.options();
  const main = shownOptions(all, false, u.over), ways = shownOptions(all, true, u.over);
  const keys = new Set([...main, ...ways].map((o) => o.key));
  ok(main.every((o) => o.key) && ways.every((o) => o.key), `every option shown has a key (${main.length} questions, ${ways.length} other ways)`);
  ok(main.some((o) => o.id === '@ways') && !main.some((o) => o.group === 'ways') && ways.some((o) => o.id === 'persuade') && ways.some((o) => o.id === '@back'), 'the social skills and coin are a list of their own');
  ok(main[main.length - 1].id === 'bye' && keys.size > 0, 'farewell is last among the questions');
  const reach = new Set([...main, ...ways].map((o) => o.id));
  ok(all.every((o) => reach.has(o.id)), 'no option is left out of both lists');
}

console.log('\nthe log: a line said again is counted, not repeated');
{
  const s = await play([]);
  const log = s.game.hud.log;
  s.game.say('The wind drops.');
  s.game.say('The rain stops.');
  s.game.time += 60;
  s.game.say('The wind drops.');
  ok(log[log.length - 1].text === 'The wind drops.' && log[log.length - 1].n === 2 && log.filter((m) => m.text === 'The wind drops.').length === 1, 'said again a minute later, two lines back: moved to the end, counted twice');
  s.game.say('You miss.', undefined, 'miss');
  s.game.say('You miss.', undefined, 'miss');
  ok(log.filter((m) => m.text === 'You miss.').length === 2, "a fight's lines are never merged");
  s.game.time += 3600;
  s.game.say('The wind drops.');
  ok(log.filter((m) => m.text === 'The wind drops.').length === 2, 'an hour later, a line of its own');
}

console.log('\nthe skill menu on a person');
{
  const s = await play([person('Pip', 'baker', 2, 0), person('Wat', 'cooper', -2, 0)]);
  s.field.stepMs = 0;
  const pip = byId(s, 'Pip');
  const acts = s.field.actions(pip.x, pip.y);
  ok(['p:talk', 'p:look', 'p:pick', 'p:fight'].every((id, i) => acts[i]?.id === id), `right-clicked, a person: ${acts.slice(0, 4).map((a) => a.label).join('; ')}`);
  let looked: [number, number] | null = null;
  (s.host as { lookAt?: (x: number, y: number) => void }).lookAt = (x, y) => (looked = [x, y]);
  await s.field.act('p:look', pip.x, pip.y);
  ok(!!looked && looked[0] === pip.x && s.game.px === X, 'looked over from where the wanderer stands');
  // A purse cut: a deft hand takes some of a baker's coin, unfelt.
  const sk = s.player!.need(Skills), inv = s.player!.need(Inventory);
  sk.d.levels.sleight = 100;
  pip.actor.need(Inventory).d.copper = 200;
  pip.facing = 'e';
  const had = inv.d.copper;
  for (let i = 0; i < 5 && inv.d.copper === had; i++) {
    pip.pickedAt = undefined;
    await s.field.act('p:pick', pip.x, pip.y);
  }
  ok(inv.d.copper > had && pip.actor.need(Inventory).d.copper < 200, `a deft hand takes coin unfelt (${inv.d.copper - had} copper)`);
  ok(!!s.field.actions(pip.x, pip.y).find((a) => a.id === 'p:pick')?.why, 'and then they clutch their purse a while');
  // A clumsy hand is felt: they cry thief, and think the worse of the wanderer.
  const wat = byId(s, 'Wat');
  sk.d.levels.sleight = 0;
  wat.actor.need(Inventory).d.copper = 50;
  let caught = false;
  for (let i = 0; i < 8 && !caught; i++) {
    wat.pickedAt = undefined;
    await s.field.act('p:pick', wat.x, wat.y);
    caught = s.people.opinions.of('Wat', s.now()) <= -30;
  }
  ok(caught, `a clumsy hand is felt, and Wat thinks the worse of the wanderer (${Math.round(s.people.opinions.of('Wat', s.now()))})`);
}

console.log('\ngossip on the boards');
{
  const s = await play([person('Ida', 'baker', 2, 0), person('Rolf', 'cooper', -2, 0)]);
  const site = { id: 'c1', name: 'Onson', places: [], cultureIndex: 0, lon: 10, lat: 50 } as unknown as SiteInfo;
  const notes = gossipFor(s, site);
  ok(notes.length >= 2 && notes.length <= 5 && notes.every((n) => n.title && n.text), `pinned up: ${notes.map((n) => `${n.title}: ${n.text}`).join(' / ')}`);
  ok(JSON.stringify(gossipFor(s, site)) === JSON.stringify(notes), 'the same through the week');
  ok(notes.every((n) => !/\b(\w+n't|\w+'(re|ve|ll|d|m))\b|\u2014/.test(n.text)), 'in plain words');
  s.law.crime({ id: 'c1', name: 'Onson' }, 'burglary', 'a household', 2, s.now());
  const wanted = gossipFor(s, site).find((n) => n.title === 'Wanted' && n.by === 'the watch');
  ok(!!wanted && /Wanted for burglary: a stranger/.test(wanted.text), `wanted in the town, the watch posts it: ${wanted?.text}`);
}

console.log('\nnames on the boards, written as names');
{
  // From play, 1 December 2026: the second name of a note went missing, or was read as a word.
  generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 256 } as never, () => {});
  const r = mulberry32(5);
  let lost = 0, total = 0, example = '';
  for (let ci = 0; ci < CULTURES.length; ci++) {
    if (!CULTURES[ci].language) continue;
    for (const read of [100, 40, 15]) {
      const sk = { literate: () => true, d: { languages: { [String(ci)]: { speak: read, read } } } } as unknown as Skills;
      for (let i = 0; i < 10; i++) {
        const a = givenName(ci, r() < 0.5, r), b = givenName(ci, r() < 0.5, r);
        const [, text] = NONSENSE[i % NONSENSE.length](a, b);
        const w = written(text, ci, sk, { names: [a, b] });
        total++;
        const want = [a, b].filter((n) => text.includes(n));
        if (want.some((n) => !w.said.includes(n) || !(w.read ?? '').includes(n))) {
          lost++;
          example ||= `${a} / ${b}: ${w.read}`;
        }
        if (/[‹›]/.test(`${w.said} ${w.read}`)) lost++;
      }
    }
  }
  ok(lost === 0, `every name on a note kept as it is, read well or badly (${lost} of ${total} lost${example ? `; e.g. ${example}` : ''})`);
  const s = await play([person('Ida', 'baker', 2, 0), person('Rolf', 'cooper', -2, 0)]);
  const site = { id: 'c1', name: 'Onson', places: [], cultureIndex: 0, lon: 10, lat: 50 } as unknown as SiteInfo;
  ok(gossipFor(s, site).every((n) => n.names.every((x) => n.text.includes(x) || n.title.includes(x))), 'each note knows the names in it');
}

console.log('\na tongue not shared');
{
  // A world's peoples, with their languages (core names/world-cultures.ts): set by making a small world.
  generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 256 } as never, () => {});
  const s = await play([person('Chu', 'merchant', 1, 0), person('Mol', 'cooper', -1, 0)]);
  const sk = s.player!.need(Skills);
  // A people whose tongue the wanderer has none of (nor the town: its people are the wanderer's).
  const other = CULTURES.findIndex((c, k) => !!c?.language && !sk.d.languages[String(k)]);
  for (const r of [byId(s, 'Chu'), byId(s, 'Mol')]) r.p.culture = other;
  const tongue = CULTURES[other].name;
  const c = talkTo(s, byId(s, 'Mol'));
  const why = (id: string) => c.options().find((o) => o.id === id)?.why ?? null;
  ok(/share no language/.test(said(c)), `with no tongue in common, it is said: ${c.lines.at(-1)?.text}`);
  ok(['self', 'where', 'near', 'news', 'work', 'persuade', 'deceive'].every((id) => !!why(id)) && why('bye') === null && why('intimidate') === null, `nothing can be asked but by signs (${why('work')})`);
  const before = c.lines.length;
  c.ask('work');
  ok(c.lines.length === before, 'and asking after work does nothing');
  // A little of it: the simplest questions only.
  sk.language(String(other), tongue, 25);
  const d = talkTo(s, byId(s, 'Mol'));
  const why2 = (id: string) => d.options().find((o) => o.id === id)?.why ?? null;
  ok(why2('where') === null && why2('near') === null && !!why2('work') && !!why2('news'), `knowing a little ${tongue}: where and what is near, not work (${why2('work')})`);
  // Enough of it: work can be asked after, and taken up.
  sk.language(String(other), tongue, 45);
  const e = talkTo(s, byId(s, 'Mol'));
  ok(e.options().find((o) => o.id === 'work')?.why === null, 'knowing enough, work can be asked after');
  // Speak in…: Chu speaks Tisish, his own, and the town's tongue, which is the wanderer's own; he speaks the latter, until asked to speak his own.
  const native = nativeOf(sk)!;
  s.townCulture = () => native;
  const chu = byId(s, 'Chu');
  const f = talkTo(s, chu);
  ok(f.grasp().culture === native, `by itself, the talk is in the tongue the wanderer knows best (${CULTURES[native].name})`);
  const opt = f.options().find((o) => o.id === `tongue:${other}`);
  ok(!!opt && opt.group === 'ways', `the wanderer may choose to speak ${tongue} instead: "${opt?.label}"`);
  const before2 = f.regard();
  f.ask(`tongue:${other}`);
  ok(f.grasp().culture === other && Math.round(f.regard()) === Math.round(before2) + 5, `spoken to in his own tongue, he warms to the wanderer (${Math.round(before2)} to ${Math.round(f.regard())}): ${f.lines.at(-1)?.text}`);
  ok(s.spokenWith.get('Chu') === other && talkTo(s, chu).grasp().culture === other, 'the choice is kept for him, in the next talk too');
  ok(s.snapshot().people?.tongues?.Chu === other, 'and saved with the game');
  const g2 = talkTo(s, chu);
  g2.ask('tongue:auto');
  ok(!s.spokenWith.has('Chu') && g2.grasp().culture === native, 'and the wanderer can go back to the tongue that suits best');
}

console.log('\nsigns over the doors (backlog B3)');
{
  const ci = CULTURES.findIndex((c) => !!c.language);
  const place = (role: string, name: string) => ({ id: 'p', kind: 'shop', name, lon: 0, lat: 0, quarter: '', about: '', role }) as never;
  const reader = (read: number) => {
    const a = new Actor('person');
    const sk = a.add(new SkillsC(SkillsC.empty()));
    sk.d.languages[String(ci)] = { name: CULTURES[ci].name, speak: read, read } as never;
    return a;
  };
  const pawn = place('pawnshop', 'Pawnshop'), inn = place('inn', 'the Red Lion'), home = place('', 'a house');
  ok(signOf(pawn)?.picture === 'three golden balls' && signOf(inn)?.picture === 'a painted red lion' && signOf(home) === null, `a shop hangs out a picture anyone can read (${signOf(pawn)?.picture}; an inn, ${signOf(inn)?.picture}); a house none`);
  const fluent = signLine(pawn, ci, reader(80)) ?? '', none = signLine(pawn, ci, reader(0)) ?? '', some = signLine(pawn, ci, reader(30)) ?? '';
  ok(/money lent on pledges/i.test(fluent) && fluent.includes(CULTURES[ci].name), `read in the town's tongue: ${fluent}`);
  ok(/cannot read/.test(none) && /golden balls/.test(none), `unread, the picture still tells: ${none}`);
  ok(some !== fluent && some !== none, `half read: ${some}`);
}

console.log(failures ? `\n${failures} failed` : '\nall talk tests passed');
process.exit(failures ? 1 : 0);
