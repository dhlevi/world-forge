/**
 * Conveniences from play (13 December 2026): the foes defeated counted for the character sheet;
 * drinking from a carried waterskin when there is no water at hand, and eating the next food ready
 * to eat; a spell told before it is cast (rules/spell-words.ts); a sigil drawn (rules/sigils.ts
 * sigilArt); and being told when set upon, wherever the wanderer is (world/strife.ts onAttack).
 * npx tsx apps/game/scripts/conveniences-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK } from '@worldforge/core/local/chunk';
import { G } from '@worldforge/core/local/tiles';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { History, type SpellData } from '../src/actors/components';
import { Needs } from '../src/actors/needs';
import { makeItem } from '../src/actors/items/item';
import { sigilArt, sigilPoints } from '../src/rules/sigils';
import { describeSpell, describeText, harmSev } from '../src/rules/spell-words';
import { SCHOOLS } from '../src/rules/magic';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import type { PlacedPerson, StartSite } from '../src/worker/protocol';

let failures = 0;
const told: string[] = [];
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];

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
  const host = { openCity: async () => {}, toTitle() {}, mercy() {}, attacked: (why: string) => void told.push(why) } satisfies SessionHost;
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



const lately = (s: PlaySession) => s.hud.log.slice(-6).map((l) => l.text).join(' | ');
const S = (o: Partial<SpellData>): SpellData => ({ name: 'Test', effect: 'harm', elements: ['fire'], emit: 'target', duration: 'instant', power: 3, components: ['verbal', 'signs'], ...o });

// ---- Foes defeated ------------------------------------------------------------------------------------

{
  const s = await play([person('Rok', 3, 0)]);
  const wolf = SPECIES_BY_ID.get('wolf') ?? [...SPECIES_BY_ID.values()][0];
  s.fights.defeated({ kind: 'beast', s: wolf });
  s.fights.defeated({ kind: 'beast', s: wolf });
  const r = [...s.people.all()][0];
  if (r) {
    r.p.template = 'bandit';
    s.fights.defeated({ kind: 'person', r });
  }
  const k = s.player!.get(History)?.d.kills ?? {};
  ok(k[wolf.name] === 2, `beasts killed are counted by kind (${JSON.stringify(k)})`);
  ok(!r || k.robbers === 1, 'and people by what they were (a robber)');
}

// ---- Drinking and eating from the pack ---------------------------------------------------------------

{
  const s = await play();
  const a = s.player!, inv = a.need(Inventory), n = a.need(Needs).d;
  inv.d.items = inv.d.items.filter((i) => !i.def.includes('skin') && !(i as { uses?: number }).uses);
  n.stomachL = 0;
  n.hydrationL = 0.5;
  s.body.drinkHere();
  ok(/no water here|puddle/i.test(lately(s)), `with nothing carried, there is nothing to drink (${lately(s)})`);
  const skin = makeItem('waterskin');
  skin.uses = 8;
  inv.d.items.push(skin);
  const t0 = s.game.time;
  s.body.drinkHere();
  ok((skin.uses ?? 0) < 8 && n.stomachL > 0, `with none at hand, the waterskin is drunk from (${skin.uses} left; ${lately(s)})`);
  ok(s.game.time > t0, 'and it takes a little time');
  skin.uses = 8;
  n.stomachL = a.need(Needs).stomachCap().litres;
  s.body.drinkHere();
  ok(skin.uses === 8 && /drunk your fill/.test(s.hud.log.slice(-1)[0]?.text ?? ''), `slaked, one drinks no more (${lately(s)})`);

  // Eating: the next food ready to eat, not raw and not rotten; told when there is none.
  inv.d.items = inv.d.items.filter((i) => !(i.def in { bread: 1, cheese: 1, raw_meat: 1, dried_meat: 1, apple: 1, berries: 1, nuts: 1 }));
  for (const i of [...inv.d.items]) if ((i.def && /meat|fish|bread|cheese|caps|apple|berr|nut|roots|green|rabbit/.test(i.def))) inv.d.items = inv.d.items.filter((x) => x !== i);
  n.stomachKcal = 0;
  const raw = makeItem('raw_meat');
  inv.d.items.push(raw);
  s.body.eatSomething();
  ok(/raw/.test(lately(s)) && inv.d.items.includes(raw), `only raw food: nothing is eaten, and it is said why (${lately(s)})`);
  const bread = makeItem('bread');
  inv.d.items.push(bread);
  const k0 = n.stomachKcal;
  s.body.eatSomething();
  ok(n.stomachKcal > k0 && ((bread.uses ?? 4) < 4 || !inv.d.items.includes(bread)), `bread is eaten, not the raw meat (${lately(s)})`);
}

// ---- A spell told before it is cast --------------------------------------------------------------------

{
  const bolt = describeSpell(S({}));
  const harm = bolt.find((l) => l.label === 'Harm');
  ok(!!harm && harm.text.includes(String(Math.round(harmSev(3) * 10) / 10)), `a firebolt tells its burn (${harm?.text})`);
  ok(bolt.some((l) => l.label === 'Falls' && /10 paces/.test(l.text)), 'and its reach');
  ok(/fall as lightly/.test(describeText(S({ effect: 'alter', elements: ['wind'], emit: 'self', duration: 'minutes' }))), 'falling softly is told');
  ok(/Holds those struck fast/.test(describeText(S({ effect: 'bind', elements: ['telekinetic'], duration: 'minute' }))), 'holding is told, with how long');
  ok(/lightning leaps on/.test(describeText(S({ elements: ['wind', 'water', 'sound'] }))), 'a Tempest tells what it does more');
  ok(/Lays/.test(describeText(S({ effect: 'bind', elements: ['curse'], curse: { type: 'ill-luck', lift: 'moon' }, duration: 'day' }))), 'a curse tells what it lays, and how it is lifted');
  let bare = 0;
  for (const sc of SCHOOLS) for (const sp of sc.spells) if (!describeSpell(sp).some((l) => l.label === 'Does' && !/nothing of this kind/.test(l.text))) bare++;
  ok(bare === 0, `every spell a school begins with tells what it does (${bare} do not)`);
  ok(!/\u2014|n't|'re|'ll/.test(SCHOOLS.flatMap((sc) => sc.spells).map(describeText).join(' ')), 'in plain words, without dashes or contractions');
}

// ---- A sigil drawn ---------------------------------------------------------------------------------------

{
  const a = sigilArt('Nordic', 'Asta');
  ok(JSON.stringify(a) === JSON.stringify(sigilArt('Nordic', 'Asta')), 'a sigil is drawn the same each time');
  ok(a.rings.length === 2 && a.paths.filter((p) => p.main).length === 1 && a.paths.filter((p) => p.w >= 2).length >= 2, 'in a double ring, its figure and its mirror');
  const pts = sigilPoints('Arabic', 'Yusuf');
  ok(Math.max(...pts.map(([x, y]) => Math.hypot(x - 50, y - 50))) > 30, 'a figure of few points is grown to fill its rings');
  ok(pts.every(([x]) => x >= 49.9), 'its points lie on one half, to be mirrored');
}

// ---- Set upon ---------------------------------------------------------------------------------------------

{
  told.length = 0;
  const s = await play([person('Grim', 2, 0)]);
  const r = [...s.people.all()][0];
  ok(!!r, 'one stands near');
  if (r) {
    s.strife.start(r, 'rob', 'player', s.game.time);
    ok(told.some((t) => /robbers/.test(t)), `the wanderer is told at once when set upon (${told.join(' | ')})`);
    const n = told.length;
    s.strife.start(r, 'rob', 'player', s.game.time);
    ok(told.length === n, 'once, not at every blow');
  }
}

console.log(failures ? `\n${failures} failure(s)` : '\nAll passed.');
process.exit(failures ? 1 : 0);
