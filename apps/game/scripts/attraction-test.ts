/**
 * Attraction (backlog C6 and C7; rules/attraction.ts, game/attraction.ts): tastes rolled the same
 * every time; no one under 18 drawn or drawn to; none across a sex one is not drawn to, save that
 * disliked looks put one off a little; liked looks draw more; looks read from the body and what is
 * worn; first impressions given once, and shown where strong; the checks of talk moved; the game's
 * content switch taking it all away and back; content saved and checked; and people of differing
 * height and build.
 * npx tsx apps/game/scripts/attraction-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Body } from '../src/actors/components';
import { appeal, ADULT, looksOf, tastesOf, tastesWords, type Looks, type Tastes } from '../src/rules/attraction';
import { LIKED, DISLIKED } from '../src/game/attraction';
import { contentOf, DEFAULT_CONTENT } from '../src/game/content';
import { checkSave } from '../src/game/migrate';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { Resident } from '../src/world/population';
import type { ChunkData, PlacedPerson, StartSite } from '../src/worker/protocol';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

console.log('tastes and appeal');
{
  ok(JSON.stringify(tastesOf('a#1', true)) === JSON.stringify(tastesOf('a#1', true)), 'tastes are the same every time for the same person');
  const all = Array.from({ length: 2000 }, (_, i) => tastesOf(`w#${i}`, i % 2 === 0));
  const other = all.filter((t, i) => t.drawnTo === (i % 2 === 0 ? 'men' : 'women')).length / all.length;
  ok(other > 0.76 && other < 0.88, `most are drawn to the other sex (${Math.round(other * 100)}%)`);
  ok(all.some((t) => t.drawnTo === 'both') && all.some((t) => t.drawnTo === 'none'), 'some to both, a few to neither');
  ok(all.every((t) => t.likes.length >= 1 && t.likes.length <= 2 && t.dislikes.every((d) => !t.likes.includes(d))), 'one or two things liked, none both liked and disliked');
  ok(all.every((t) => !(t.likes.includes('tall') && t.likes.includes('short'))), 'no one likes both the tall and the short');

  const t: Tastes = { drawnTo: 'women', likes: ['tall'], dislikes: ['scarred'], ageSpan: 10, otherFolk: 1 };
  const me = { female: false, age: 30, folk: 'human' };
  const her = (o: Partial<Looks> = {}): Looks => ({ female: true, age: 28, folk: 'human', features: [], ...o });
  const plain = appeal(t, me, her(), 'p1').v, tall = appeal(t, me, her({ features: ['tall'] }), 'p1').v;
  ok(plain > 0 && tall > plain, `drawn to a woman (${plain.toFixed(2)}), more to a tall one (${tall.toFixed(2)})`);
  ok(appeal(t, me, her({ features: ['scarred'] }), 'p1').v < plain, 'less to one with the scars he dislikes');
  ok(appeal(t, me, her({ age: ADULT - 1, features: ['tall'] }), 'p1').v === 0, 'no one under 18 is drawn to');
  ok(appeal(t, { ...me, age: 17 }, her({ features: ['tall'] }), 'p1').v === 0, 'and no one under 18 is drawn');
  ok(appeal(t, me, { ...her({ features: ['tall'] }), female: false }, 'p1').v === 0, 'not drawn to the sex he is not drawn to, whatever their looks');
  ok(appeal(t, me, { ...her({ features: ['scarred'] }), female: false }, 'p1').v < 0, 'though looks he dislikes still put him off a little');
  ok(appeal(t, me, her({ age: 70 }), 'p1').v < plain, 'less drawn to one far from his age');
  ok(/^Drawn to women; taken with the tall; put off by scars\.$/.test(tastesWords(t)), `in words: "${tastesWords(t)}"`);
}

// ---- In play --------------------------------------------------------------------------------------
const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];
const person = (id: string, female: boolean, age: number, dx: number, dy: number): PlacedPerson => {
  const at = { x: X + dx, y: Y + dy, z: null };
  return {
    id, name: `${id} Holt`, given: id, female, age, culture: 0, people: 'the folk', trade: 'weaver', role: 'head', traits: [], means: 'middling',
    household: `the household of ${id}`, homeId: `h-${id}`, ties: [], template: 'craft', day: 0,
    plan: [{ from: 0, to: 24, act: 'work', place: 'out', at }], home: at, at, facing: 's',
    look: { kind: 'human', skin: '#d8b090', hair: '#5a3a20', hairStyle: female ? 'long' : 'short', beard: 'none', cloth: ['#7a6a50', '#6a5a46', '#4e5a3e'] },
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
async function play(people: PlacedPerson[], restore = readSave(fixture)): Promise<PlaySession> {
  const o: PlayOptions = { site, tile: [restore.player.x, restore.player.y], sites: [], gameId: restore.id, settings: restore.settings, restore, character: null };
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

console.log('\nin play');
{
  // Forty grown people about, of both sexes, and a youth.
  const crowd = Array.from({ length: 40 }, (_, i) => person(`P${i}`, i % 2 === 0, 22 + (i % 15), (i % 9) - 4, Math.floor(i / 9) - 2));
  crowd.push(person('Kit', true, 16, 0, 3));
  const s = await play(crowd);
  const all = [...s.people.everyone()] as Resident[];
  ok(s.state.content.attraction && !s.state.content.seedy && JSON.stringify(DEFAULT_CONTENT) === JSON.stringify({ attraction: true, seedy: false, children: false }), 'a game from an older save includes attraction, and not the seedier side');
  ok(!!s.attraction.wandererWords() && /^Drawn to/.test(s.attraction.wandererWords()!), `the wanderer's tastes for the sheet: "${s.attraction.wandererWords()}"`);
  const kit = all.find((r) => r.p.id === 'Kit')!;
  ok(!!kit && s.attraction.toWanderer(kit).v === 0 && s.attraction.fromWanderer(kit) === 0 && s.attraction.mods(kit, 'persuasion').length === 0, 'a youth of 16 is neither drawn nor drawn to');

  const vals = all.map((r) => ({ r, v: s.attraction.toWanderer(r).v }));
  const fond = vals.filter((x) => x.v >= 0.2).sort((a, b) => b.v - a.v)[0];
  ok(!!fond, `someone of the forty is drawn to the wanderer (${fond?.r.p.id}, ${fond?.v.toFixed(2)})`);
  ok(vals.filter((x) => x.v > 0).length < vals.length, 'but not everyone');

  if (fond) {
    const t = s.now(), ops = s.people.opinions;
    const line = s.attraction.impression(fond.r, ops, t);
    const before = ops.of(fond.r.p.id, t);
    ok(before > 0 && ops.recent(fond.r.p.id, LIKED, t, 86400) === 1, `a first impression warms them (${before.toFixed(1)})${line ? `, and shows: ${line}` : ''}`);
    s.attraction.impression(fond.r, ops, t + 3600);
    ok(ops.recent(fond.r.p.id, LIKED, t + 3600, 86400) === 1, 'once only, not every meeting');
    const m = s.attraction.mods(fond.r, 'persuasion');
    ok(m.length === 1 && m[0].value > 0 && /likes the look of you/.test(m[0].why), `persuading them is easier (${m[0]?.why}, +${m[0]?.value})`);
    ok(s.attraction.cardLines(fond.r, true).toward.length + (fond.v < 0.25 ? 1 : 0) >= 1, 'and, met, they seem to like the look of the wanderer');
    ok(s.attraction.cardLines(fond.r, false).toward.length === 0, 'though not before they are met');

    // The switch: all of it goes, and the opinion's cause is kept but counts for nothing.
    s.state.content.attraction = false;
    ok(s.attraction.toWanderer(fond.r).v === 0 && s.attraction.mods(fond.r, 'persuasion').length === 0 && s.attraction.wandererWords() === null, 'with attraction left out: no pull, no change to talk, nothing on the sheet');
    ok(ops.of(fond.r.p.id, t) === 0 && !ops.causes(fond.r.p.id, t).some((c) => c.why === LIKED), 'and the impression counts for nothing');
    ok(s.attraction.impression(fond.r, ops, t + 2 * 365 * 86400) === null && ops.recent(fond.r.p.id, LIKED, t + 2 * 365 * 86400, 365 * 86400) === 0, 'and none is given');
    s.state.content.attraction = true;
    ok(Math.abs(ops.of(fond.r.p.id, t) - before) < 1e-9, 'turned back on, the impression counts again');
  }
  const cold = vals.filter((x) => x.v <= -0.2)[0];
  if (cold) {
    const t = s.now();
    s.attraction.impression(cold.r, s.people.opinions, t);
    ok(s.people.opinions.of(cold.r.p.id, t) < 0 && s.people.opinions.recent(cold.r.p.id, DISLIKED, t, 86400) === 1, `one put off by the wanderer's looks thinks a little less of them (${cold.r.p.id})`);
    ok(s.attraction.mods(cold.r, 'deception').some((m) => m.value < 0), 'and is harder to deceive');
  } else console.log('  (no one of the forty put off by the wanderer\'s looks)');
  const taken = vals.find((x) => s.attraction.fromWanderer(x.r) >= 0.3);
  if (taken) ok(s.attraction.mods(taken.r, 'trading').some((m) => /you are taken with/.test(m.why) && m.value < 0), `haggling with one the wanderer is taken with is harder (${taken.r.p.id})`);
  else console.log('  (the wanderer is taken with no one of the forty)');

  // Saved with the game, and checked on loading.
  s.state.content.seedy = true;
  const snap = JSON.parse(JSON.stringify(s.snapshot()));
  ok(snap.content?.attraction === true && snap.content?.seedy === true, 'what the game includes is saved');
  ok(checkSave(snap).length === 0, 'and the save checks out');
  ok(checkSave({ ...snap, content: { attraction: 'yes' } }).length > 0, 'a damaged content section is refused');
  const again = await play(crowd, readSave(JSON.stringify(snap)));
  ok(again.state.content.seedy && again.state.content.attraction, 'and comes back with the game');
  ok(contentOf({ attraction: false }).seedy === false && contentOf(undefined).attraction, 'content made whole from part or none');
  const off = await play(crowd, readSave(JSON.stringify({ ...snap, content: { attraction: false, seedy: false } })));
  ok(!off.state.content.attraction && off.attraction.wandererWords() === null, 'a game saved without attraction loads without it');

  // People differ in height and build (not all of one size).
  const grown = all.filter((r) => r.p.age >= 18);
  const heights = new Set(grown.map((r) => r.actor.get(Body)?.d.heightCm)), builds = new Set(grown.map((r) => r.actor.get(Body)?.type.id));
  ok(heights.size > 5 && builds.size >= 2, `people differ in height (${heights.size} heights) and build (${[...builds].join(', ')})`);
  const looks = grown.map((r) => looksOf(r.actor, r.p.age).features);
  ok(looks.some((f) => f.includes('tall') || f.includes('short')) && looks.every((f) => f.some((x) => x === 'slender' || x === 'strong' || x === 'stout')), 'their looks read as tall or short, and slender, strong or stout');
  ok(looks.filter((_, i) => !grown[i].p.female).every((f) => f.includes('clean-shaven') || f.includes('bearded')), 'a man is bearded or clean-shaven');
}

console.log(failures ? `\n${failures} failure(s)` : '\nAll attraction checks passed.');
process.exit(failures ? 1 : 0);
