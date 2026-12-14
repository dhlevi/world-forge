/**
 * Herbs in the wild (docs/design/fieldcraft.md, Stage 7; core local/chunk.ts `plants`,
 * game/herbs.ts): the worker's herb patches, from the region's field guide, where their kind grows,
 * the same each time, the tiles left as they were; in play, a patch noticed (Herbalism) and shown,
 * recognised by name, told by the look, gathered, cut back until its season comes round, out of
 * season; a deep search finding a patch near by, or by luck a plant of the region; a place searched
 * once a season; an hour's search from the travel map and at a camp; foraging without herbs; and
 * what is saved.
 * npx tsx apps/game/scripts/herbs-test.ts (exits non-zero on a failure).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHUNK, LocalWorld, type ChunkPlant } from '@worldforge/core/local/chunk';
import { G, GROUND_TILES, O, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { generateWorld } from '@worldforge/core/gen/world';
import { MessageDispatcher } from '../src/engine/messages';
import '../src/actors/cast';
import { Inventory } from '../src/actors/items/inventory';
import { Skills } from '../src/actors/components';
import { readSave } from '../src/game/save';
import { PlaySession, type PlayOptions, type SessionHost, type SessionWorld } from '../src/game/session';
import { forage, searchHerbs } from '../src/game/camping/food';
import type { CampData } from '../src/game/camp';
import type { LocalPlant, StartSite } from '../src/worker/protocol';
import { plantIngredientId } from '../src/rules/alchemy';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

// ---- The worker's patches ----------------------------------------------------------------------

{
  const w = generateWorld({ seed: 'forge', landFraction: 0.3, plates: 14, erosion: 0.5, settled: 0.6, drift: 0.3, races: true, resolution: 512 } as never, () => {});
  const towns = w.settlements.filter((s) => s.tier === 'town').slice(0, 3);
  const ON = new Set(['none', 'bush', 'scrub', 'ferns', 'flowers', 'tall_grass', 'reeds', 'mushrooms']);
  let n = 0, chunks = 0, wrongFlora = 0, trees = 0, badTile = 0, wetOk = 0, wet = 0;
  for (const t of towns) {
    const lw = new LocalWorld(w, t);
    for (let cy = 2; cy <= 6; cy++) for (let cx = 2; cx <= 6; cx++) {
      const c = lw.chunk(cx, cy);
      chunks++;
      const flora = lw.floraAt(...(lw.tileLL(cx * CHUNK + CHUNK / 2, cy * CHUNK + CHUNK / 2) as [number, number]));
      for (const p of c.plants ?? []) {
        n++;
        if (!flora.some((f) => f.name === p.name && f.kind === p.kind)) wrongFlora++;
        if (p.kind === 'tree') trees++;
        const gd = GROUND_TILES[c.ground[p.k]], on = OBJECT_TILES[c.object[p.k]].name;
        if (gd.water || !gd.pass || !ON.has(on) || c.area[p.k]) badTile++;
        if (p.kind === 'water plant') {
          wet++;
          // At the water's edge, in marsh or mud, or among reeds.
          const x = p.k % CHUNK, y = Math.floor(p.k / CHUNK);
          let near = gd.name === 'marsh' || gd.name === 'mud' || on === 'reeds';
          for (let dy = -6; dy <= 6 && !near; dy++) for (let dx = -6; dx <= 6 && !near; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < CHUNK && yy < CHUNK && GROUND_TILES[c.ground[yy * CHUNK + xx]].water) near = true;
          }
          if (near || x < 6 || y < 6 || x > CHUNK - 7 || y > CHUNK - 7) wetOk++;
        }
      }
    }
    const again = new LocalWorld(w, t).chunk(4, 4), first = lw.chunk(4, 4);
    ok(JSON.stringify(again.plants ?? []) === JSON.stringify(first.plants ?? []), `${t.name}: the same patches each time the land is made`);
  }
  ok(n >= chunks / 2, `herb patches lie about the towns' country, fewer near the towns (${n} in ${chunks} chunks)`);
  ok(wrongFlora === 0 && trees === 0, `every patch is of its region's field guide, and none a tree (${wrongFlora} wrong, ${trees} trees)`);
  ok(badTile === 0, `none on water, made ground or a building, or under anything but low greenery (${badTile})`);
  ok(wetOk === wet, `water plants grow by the water or in marsh (${wetOk} of ${wet})`);
}

// ---- In play -----------------------------------------------------------------------------------

const fixture = readFileSync(fileURLToPath(new URL('./fixtures/save-v1-camps.json', import.meta.url)), 'utf8');
const start = readSave(fixture);
const [X, Y] = [start.player.x, start.player.y];
const local = (x: number, y: number) => (y - Math.floor(y / CHUNK) * CHUNK) * CHUNK + (x - Math.floor(x / CHUNK) * CHUNK);
const YARROW: LocalPlant = { name: 'yarrow', found: 'common', kind: 'herb' };
const GARLIC: LocalPlant = { name: 'garlic', found: 'common', kind: 'herb', season: 'spring' };

/** A session on flat grass, with these patches (by tile) and these objects laid. */
async function play(patches: [number, number, Omit<ChunkPlant, 'k'>][] = [], objects: [number, number, string][] = []): Promise<PlaySession> {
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
    const object = new Uint8Array(N);
    for (const [x, y, nm] of objects) if (Math.floor(x / CHUNK) === cx && Math.floor(y / CHUNK) === cy) object[local(x, y)] = O(nm);
    const plants = patches.filter(([x, y]) => Math.floor(x / CHUNK) === cx && Math.floor(y / CHUNK) === cy).map(([x, y, p]) => ({ k: local(x, y), ...p }));
    s.map.add({ cx, cy, ground: new Uint8Array(N).fill(G('grass')), object, area: new Uint16Array(N), areas: [''], elev: new Int16Array(N).fill(30), sites: [], roofs: [], layers: [], ...(plants.length ? { plants } : {}) } as never);
  }
  s.game.z = null;
  s.state.mode = 'local';
  s.game.ambient = { light: 1, range: 30 };
  s.field.stepMs = 0;
  s.advance(1);
  // Broad day, whatever the hour of the save (patches are noticed only in sight).
  s.game.ambient = { light: 1, range: 30 };
  s.game.refresh();
  (s.field as unknown as { danger: () => string | null }).danger = () => null;
  return s;
}
const herbalism = (s: PlaySession, n: number) => {
  s.player!.need(Skills).d.levels.herbalism = n;
};
const rolls = (s: PlaySession, n: number) => {
  s.player!.need(Skills).d100 = () => n;
};
const dice = (s: PlaySession, r: number) => {
  s.game.dice.random = () => r;
};
const seasonIs = (s: PlaySession, season: string) => {
  s.herbs.season = () => season;
};
const lately = (s: PlaySession) => s.hud.log.slice(-4).map((l) => l.text).join(' | ');
const objAt = (s: PlaySession, x: number, y: number) => OBJECT_TILES[s.map.objectAt(x, y, null)].name;
const held = (s: PlaySession, id: string) => s.player!.need(Inventory).d.items.filter((i) => i.ing === id).reduce((t, i) => t + i.qty, 0);

{
  const [px, py] = [X - 2, Y - 1];
  const s = await play([[px, py, { name: 'yarrow', kind: 'herb', found: 'common' }]], [[px, py, 'flowers']]);
  seasonIs(s, 'summer');
  ok(!!s.herbs.patchAt(px, py) && !s.herbs.noticed(px, py) && objAt(s, px, py) === 'flowers', 'a patch lies hidden among the wildflowers, the tile as it was');
  ok(!s.herbs.actions(px, py).some((a) => a.id === 'herbs:gather'), 'not to be gathered before it is noticed');

  herbalism(s, 0);
  dice(s, 0.99);
  s.game.time += 3601;
  s.herbs.run();
  ok(!s.herbs.noticed(px, py), 'an unskilled eye passes it by');
  dice(s, 0);
  s.herbs.run();
  ok(!s.herbs.noticed(px, py), 'and does not try again within the hour');
  s.game.time += 3601;
  s.herbs.run();
  ok(s.herbs.noticed(px, py) && objAt(s, px, py) === 'herb_patch', `an hour on, noticed, and shown as a patch of herbs (${objAt(s, px, py)})`);
  ok(/You notice a herb you do not know/.test(lately(s)), `not known by sight without Herbalism (${lately(s)})`);
  herbalism(s, 30);
  ok(/^A clump of yarrow, ready to gather\.$/.test(s.game.describe(px, py).find((l) => /yarrow/.test(l)) ?? ''), `with Herbalism, the look tells it (${s.game.describe(px, py)[0]})`);

  const gather = s.herbs.actions(px, py).find((a) => a.id === 'herbs:gather');
  ok(!!gather && !gather.why && /Gather the yarrow \(Herbalism\)/.test(gather.label), `gathered from the skill menu (${gather?.label})`);
  rolls(s, 2);
  const t0 = s.game.time;
  await s.herbs.act('herbs:gather', px, py);
  ok(held(s, plantIngredientId('yarrow')) >= 3 && s.game.time - t0 >= 600, `a good roll gathers three or four handfuls of yarrow in ten minutes (${held(s, plantIngredientId('yarrow'))}: ${lately(s)})`);
  ok(objAt(s, px, py) === 'patch_bare' && /picked over/.test(s.herbs.actions(px, py).find((a) => a.id === 'herbs:gather')?.why ?? ''), 'then cut back, and picked over');
  s.game.time += 20 * 86400;
  ok(!s.herbs.ready(px, py, s.herbs.patchAt(px, py)!), 'still picked over later in the same season');
  seasonIs(s, 'autumn');
  ok(s.herbs.ready(px, py, s.herbs.patchAt(px, py)!), 'in its next season (yarrow grows all but winter), ready again');
  seasonIs(s, 'winter');
  ok(/out of season/.test(s.herbs.words(px, py) ?? ''), `out of season in winter (${s.herbs.words(px, py)})`);
  s.game.time += 3601;
  s.herbs.run();
  ok(objAt(s, px, py) === 'patch_bare', 'and shown bare');

  // Saved and loaded.
  const d = JSON.parse(JSON.stringify(s.herbs.export()));
  const s2 = await play([[px, py, { name: 'yarrow', kind: 'herb', found: 'common' }]], [[px, py, 'flowers']]);
  s2.herbs.import(d);
  ok(s2.herbs.noticed(px, py) && s2.herbs.recognises('yarrow'), 'what was noticed and handled is saved');
}

{
  // A plant of one season: garlic, in spring.
  const [px, py] = [X - 2, Y + 1];
  const s = await play([[px, py, { name: 'garlic', kind: 'herb', found: 'rare' }]]);
  herbalism(s, 40);
  seasonIs(s, 'spring');
  dice(s, 0);
  // The turn the session began with tried already; an hour on.
  s.game.time += 3601;
  s.herbs.run();
  ok(s.herbs.noticed(px, py) && /clump of garlic/.test(lately(s)), `a rare plant noticed by a skilled eye (${lately(s)})`);
  rolls(s, 2);
  await s.herbs.act('herbs:gather', px, py);
  seasonIs(s, 'summer');
  ok(/out of season \(it is gathered in spring\)/.test(s.herbs.words(px, py) ?? ''), `out of its season, it says when it is gathered (${s.herbs.words(px, py)})`);
  seasonIs(s, 'spring');
  ok(!s.herbs.ready(px, py, s.herbs.patchAt(px, py)!), 'the same spring, still picked over');
  s.game.time += 365 * 86400;
  ok(s.herbs.ready(px, py, s.herbs.patchAt(px, py)!), 'the next spring, come again');
}

{
  // Searching: a patch near by found; else luck.
  const [px, py] = [X + 3, Y + 3];
  const s = await play([[px, py, { name: 'yarrow', kind: 'herb', found: 'rare' }]], [[px - 1, py, 'flowers'], [X - 10, Y, 'flowers'], [X - 20, Y, 'bush']]);
  seasonIs(s, 'summer');
  herbalism(s, 20);
  s.alchemy.setFlora([YARROW, GARLIC, { name: 'elder', found: 'common', kind: 'shrub' }]);
  const search = s.herbs.actions(px - 1, py).find((a) => a.id === 'herbs:search');
  ok(!!search && /Search the wildflowers for herbs/.test(search.label), `greenery can be searched (${search?.label})`);
  await s.herbs.act('herbs:search', px - 1, py);
  ok(s.herbs.noticed(px, py) && /Searching, you come on/.test(lately(s)), `searching finds the patch near by (${lately(s)})`);
  ok(/already this season/.test(s.herbs.actions(px - 1, py).find((a) => a.id === 'herbs:search')?.why ?? ''), 'a place is searched once a season');

  rolls(s, 99);
  await s.herbs.act('herbs:search', X - 10, Y);
  ok(/find nothing worth taking/.test(lately(s)), 'with no patch near, a poor roll finds nothing');
  rolls(s, 2);
  const before = held(s, plantIngredientId('yarrow'));
  await s.herbs.act('herbs:search', X - 20, Y);
  ok(held(s, plantIngredientId('elder')) >= 1 && held(s, plantIngredientId('yarrow')) === before, `a good roll, by luck: a plant of the region of the kind that grows there (the bush: elder) (${lately(s)})`);
  ok(held(s, plantIngredientId('garlic')) === 0, 'and never one out of season');
}

{
  // From the travel map, and at a camp.
  const s = await play();
  seasonIs(s, 'summer');
  herbalism(s, 40);
  s.alchemy.setFlora([YARROW, GARLIC]);
  rolls(s, 2);
  const t0 = s.game.time;
  await s.herbs.searchTravel();
  ok(s.game.time - t0 === 3600 && held(s, plantIngredientId('yarrow')) >= 1 && held(s, plantIngredientId('garlic')) === 0, `an hour's search from the travel map finds the region's plants in season (${lately(s)})`);

  const ctx = (s.field as unknown as { ctx(): Parameters<typeof forage>[0] }).ctx();
  (ctx as { season: () => string }).season = () => 'summer';
  const camp = { x: X, y: Y, z: null, site: { wood: 0.6 }, bedAt: [X, Y] } as unknown as CampData;
  const was = held(s, plantIngredientId('yarrow'));
  const r = searchHerbs(ctx, camp);
  ok(r.ok && held(s, plantIngredientId('yarrow')) > was, `at a camp, searching for herbs: ${r.text}`);
  const f = forage(ctx, camp);
  ok(!/yarrow|garlic|herbs/.test(f.text), `foraging is for food alone: ${f.text}`);
}

if (failures) {
  console.log(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\nall herb tests passed');
