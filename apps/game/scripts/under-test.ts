/**
 * Caves, dungeons and delves on the local map (core local/under.ts), on flat land at 33 m (level
 * 11): every kind laid out below the land (a tower above it), every way up meeting a way down at the
 * same tile on the nearest level above that has one (the way in on the surface for the first
 * level), every open tile reached on foot from the ways in on the surface, and the same layout every time.
 * npx tsx apps/game/scripts/under-test.ts (exits non-zero on a failure).
 */
import { DUNGEON_KINDS, type DungeonKind, type DungeonSite } from '@worldforge/core/dungeons/core';
import type { LairSite } from '@worldforge/core/lairs/base';
import { OBJECT_TILES, GROUND_TILES } from '@worldforge/core/local/tiles';
import { placeLayout } from '../src/worker/place-layout';
import { planCave, planDungeon, planGrove, planPass, type UnderLand, type UnderPlan } from '@worldforge/core/local/under';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

const GROUND_LEVEL = 11;
const land: UnderLand = { lowest: () => GROUND_LEVEL, heightAt: () => 33 };
const UP = new Set(['stairs_up', 'ladder_up', 'stairs_spiral']);
const DOWN = new Set(['stairs_down', 'ladder_down', 'stairs_spiral', 'dungeon_entrance', 'mine_entrance', 'cave_mouth', 'grate', 'well']);
const WALLS = new Set(['wall_stone', 'wall_brick', 'rock_wall', 'ruin_wall']);

/** A plan's levels laid one over another as a chunk lays them (open floor breaking through walls), and its surface. */
function composite(p: UnderPlan) {
  const tiles = new Map<string, { g: number; o: number }>();
  for (const l of p.levels) for (let j = 0; j < l.h; j++) for (let i = 0; i < l.w; i++) {
    const q = j * l.w + i;
    if (!l.ground[q]) continue;
    const k = `${l.x0 + i},${l.y0 + j},${l.z}`, had = tiles.get(k);
    if (had && !(WALLS.has(OBJECT_TILES[had.o].name) && !WALLS.has(OBJECT_TILES[l.object[q]].name))) continue;
    tiles.set(k, { g: l.ground[q], o: l.object[q] });
  }
  const surface = new Map<string, number>();
  for (const e of p.surface) if (e.object !== undefined) surface.set(`${e.x},${e.y}`, e.object);
  const nameAt = (x: number, y: number, z: number) => {
    const t = tiles.get(`${x},${y},${z}`);
    if (t) return OBJECT_TILES[t.o].name;
    return z === GROUND_LEVEL ? OBJECT_TILES[surface.get(`${x},${y}`) ?? 0].name : '';
  };
  return { tiles, nameAt };
}

function check(what: string, make: () => UnderPlan | null) {
  const p = make();
  ok(!!p && p.levels.length > 0, `${what}: laid out (${p?.levels.length ?? 0} levels)`);
  if (!p) return;
  const { tiles, nameAt } = composite(p);
  let ways = 0, lost = 0, open = 0, reached = 0, above = 0;
  for (const [k, t] of tiles) {
    const [x, y, z] = k.split(',').map(Number), n = OBJECT_TILES[t.o].name;
    if (z >= GROUND_LEVEL && p.kind !== 'tower') above++;
    if (n === 'well') continue;
    if (UP.has(n) || DOWN.has(n)) {
      ways++;
      const meets = (up: boolean) => {
        for (let d = 1; d <= 48; d++) if ((up ? DOWN : UP).has(nameAt(x, y, up ? z + d : z - d))) return true;
        return false;
      };
      if (n === 'stairs_spiral' ? !meets(true) && !meets(false) : UP.has(n) ? !meets(true) : !meets(false)) lost++;
    }
  }
  // The surface's ways in all lead down.
  let ins = 0, insOk = 0;
  for (const e of p.surface) {
    if (e.object === undefined || !DOWN.has(OBJECT_TILES[e.object].name) || OBJECT_TILES[e.object].name === 'stairs_spiral') continue;
    ins++;
    for (let d = 1; d <= 48; d++) if (UP.has(nameAt(e.x, e.y, GROUND_LEVEL - d))) {
      insOk++;
      break;
    }
  }
  // Reached from the surface: walking from each way in, and up and down every way met on the way.
  const pass = (k: string) => {
    const t = tiles.get(k);
    if (!t) return false;
    const o = OBJECT_TILES[t.o];
    return o.pass || !!o.toggle;
  };
  const seen = new Set<string>(), st: string[] = [];
  const visit = (k: string) => {
    if (!seen.has(k) && tiles.has(k)) {
      seen.add(k);
      st.push(k);
    }
  };
  for (const e of p.surface) {
    if (e.object === undefined || !DOWN.has(OBJECT_TILES[e.object].name)) continue;
    for (let d = 1; d <= 48; d++) if (UP.has(nameAt(e.x, e.y, GROUND_LEVEL - d))) {
      visit(`${e.x},${e.y},${GROUND_LEVEL - d}`);
      break;
    }
  }
  while (st.length) {
    const [x, y, z] = st.pop()!.split(',').map(Number);
    const n = nameAt(x, y, z);
    // Up or down the way here, to the level it meets.
    for (const up of [true, false]) {
      if (!(up ? UP : DOWN).has(n)) continue;
      for (let d = 1; d <= 48; d++) {
        const t = up ? z + d : z - d;
        if ((up ? DOWN : UP).has(nameAt(x, y, t))) {
          visit(`${x},${y},${t}`);
          break;
        }
      }
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = `${x + dx},${y + dy},${z}`;
      if (pass(k)) visit(k);
    }
  }
  for (const [k, t] of tiles) if (OBJECT_TILES[t.o].pass && !GROUND_TILES[t.g].water) {
    open++;
    if (seen.has(k)) reached++;
  }
  console.log(`  ${what}: levels ${p.levels.map((l) => l.z).join(',')}, ${ways} ways, ${ins} ways in, ${reached}/${open} open tiles reached`);
  ok(lost === 0, `${what}: every way up meets a way down above it (and back), however deep (${lost} lost)`);
  ok(ins > 0 && insOk === ins, `${what}: its ways in from the surface lead down to it (${insOk}/${ins})`);
  ok(reached >= open * 0.995, `${what}: its floors reached on foot from its ways in on the surface (${reached}/${open})`);
  ok(above === 0, `${what}: below the land, clear of the cellars (${above} tiles at the ground's level or above)`);
  ok(JSON.stringify(make()?.levels.map((l) => [l.z, l.x0, l.y0, Array.from(l.object).join('')])) === JSON.stringify(p.levels.map((l) => [l.z, l.x0, l.y0, Array.from(l.object).join('')])), `${what}: the same layout every time`);
  return p;
}

const site = (kind: DungeonKind, more: Partial<DungeonSite> = {}): DungeonSite => ({ id: `t-${kind}`, kind, name: `The ${kind}`, seed: 12345 + kind.length * 77, tags: ['medium', '2 levels', 'pop:6000'], lon: 0, lat: 0, culture: 0, ...more });
for (const kind of DUNGEON_KINDS) {
  if (kind === 'tower') continue;
  const town = kind === 'sewer' || kind === 'catacomb' || kind === 'prison' || kind === 'delve' || kind === 'hold';
  const p = check(kind, () => planDungeon(site(kind, kind === 'sewer' ? { streets: [[[-60, 0], [60, 0]], [[0, -40], [0, 40]]], grates: [[30, 0]] } : {}), [100, 200], town, land));
  if (p && town) ok(Math.max(...p.levels.map((l) => l.z)) <= GROUND_LEVEL - 3, `${kind}: under a town, three levels down at least (clear of the cellars)`);
}
// A tower stands on the land: its ground floor on the surface, storeys above.
{
  const p = planDungeon(site('tower', { tags: ['large', '3 levels'] }), [50, 50], false, land)!;
  const ground = p.surface.filter((e) => e.object !== undefined && e.elevM === 33);
  ok(ground.length > 20 && ground.some((e) => OBJECT_TILES[e.object!].name === 'door'), 'a tower\'s ground floor on the surface, levelled, with a door');
  ok(p.levels.some((l) => l.z > GROUND_LEVEL) && !!p.roof && p.roof.floorM === 33, `a tower's storeys and roof above it (levels ${p.levels.map((l) => l.z).join(',')})`);
  const spirals = p.levels.map((l) => Array.from(l.object).filter((o) => OBJECT_TILES[o].name === 'stairs_spiral').length);
  ok(spirals.every((n) => n === 1), 'one spiral stair through every floor');
}
// Every tower can be walked into from the land: its door in the outer wall, the floor within reached
// from the open ground outside it.
{
  let bad = 0, n = 0;
  const why: string[] = [];
  for (let seed = 1; seed <= 120; seed++) for (const size of ['small', 'medium', 'large']) {
    const p = planDungeon({ ...site('tower', { tags: [size, `${2 + (seed % 3)} levels`] }), id: `t-tower-${seed}-${size}`, seed: seed * 7919 }, [50, 50], false, land);
    if (!p) continue;
    n++;
    const tiles = new Map(p.surface.filter((e) => e.object !== undefined).map((e) => [`${e.x},${e.y}`, e]));
    // The way in: a door with the open land beside it (the rest are doors within).
    const door = [...tiles.values()].find((e) => OBJECT_TILES[e.object!].name === 'door' && [[0, 1], [1, 0], [0, -1], [-1, 0]].some(([dx, dy]) => !tiles.has(`${e.x + dx},${e.y + dy}`)));
    if (!door) {
      bad++;
      why.push(`${seed}/${size}: no door in the outer wall`);
      continue;
    }
    const seen = new Set([`${door.x},${door.y}`]);
    const q = [[door.x, door.y]];
    while (q.length) {
      const [x, y] = q.pop()!;
      for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        const k = `${x + dx},${y + dy}`, t = tiles.get(k);
        if (seen.has(k) || !t) continue;
        const o = OBJECT_TILES[t.object!];
        if (t.object && !o.pass && !o.toggle) continue;
        seen.add(k);
        q.push([x + dx, y + dy]);
      }
    }
    const open = [...tiles.values()].filter((t) => !t.object || OBJECT_TILES[t.object].pass || OBJECT_TILES[t.object].toggle);
    if (seen.size < open.length * 0.9) {
      bad++;
      why.push(`${seed}/${size}: ${seen.size} of ${open.length} reached`);
    }
  }
  ok(bad === 0, `every tower (${n}) has a door in its outer wall, and its floor is reached through it${bad ? ` (${why.slice(0, 4).join('; ')})` : ''}`);
}
// A cave: below the land under its mouth.
for (const [seed, tags] of [[987, ['large']], [31, ['small', 'sealed']], [4242, ['medium', 'wet', '3 levels']], [77, ['large', '2 levels']], [1234, ['small']]] as [number, string[]][]) {
  const cave: LairSite = { id: `t-cave-${seed}`, kind: 'cave', name: 'The cave', seed, tags, lon: 0, lat: 0 };
  check(`cave (${tags.join(', ')})`, () => planCave(cave, [-40, 70], land));
}
// A cave's and a dungeon's numbered places come with the key's notes, for the game to people and stock.
{
  const cave = planCave({ id: 't-cave-notes', kind: 'cave', name: 'The cave', seed: 4242, tags: ['large', '2 levels'], lon: 0, lat: 0 }, [-40, 70], land)!;
  const rooms = cave.levels.flatMap((l) => l.rooms ?? []);
  ok(rooms.length >= 3 && rooms.some((r) => r.notes.length > 0) && rooms.every((r) => cave.levels.some((l) => r.x >= l.x0 && r.y >= l.y0 && r.x < l.x0 + l.w && r.y < l.y0 + l.h)), `a cave's numbered places, on its levels, with their notes (${rooms.length}: ${rooms.flatMap((r) => r.notes.map((n) => n.label)).join(', ')})`);
  const crypt = planDungeon(site('crypt'), [100, 200], false, land)!;
  const cr = crypt.levels.flatMap((l) => l.rooms ?? []);
  ok(cr.length >= 3 && cr.some((r) => r.notes.some((n) => n.label === 'Treasure' || n.label === 'Creature')), `and a crypt's (${cr.length} rooms, ${cr.reduce((a, r) => a + r.notes.length, 0)} notes)`);
}
// A deep cave: its last stair goes down to a cavern of the Underworld, laid out far below it.
const glows: Record<string, number> = {};
for (const [seed, kind] of [[555, 'fungal'], [9001, 'cavern'], [77, 'lake'], [31, 'rift']] as [number, string][]) {
  const cave: LairSite = { id: `t-deep-${seed}`, kind: 'cave', name: 'The deep cave', seed, tags: ['large', '3 levels', 'deep way'], lon: 0, lat: 0, deepTo: 'the Glimmering', deepNode: 0 };
  const deep: LairSite = { id: `deep${seed}`, kind: 'deep', name: 'The Glimmering', seed: seed * 3, tags: [kind, 'upper deep', 'medium'], lon: 0, lat: 0, deep: { kind, tier: 0, exits: [] } };
  const p = check(`deep cave to a ${kind} cavern`, () => planCave(cave, [-40, 70], land, deep));
  const cav = p?.levels.find((l) => l.kind === 'deep');
  const caveLow = Math.min(...(p?.levels.filter((l) => l.kind !== 'deep').map((l) => l.z) ?? [0]));
  ok(!!cav && cav.z === caveLow - 10 && cav.areas[0] === 'The Glimmering' && (cav.rooms?.length ?? 0) >= 2, `the cavern lies ten levels below the cave's deepest, named, with its numbered places (${cav?.rooms?.length})`);
  // Its glowing fungus (docs/design/underworld.md, U1): share of open floor.
  const glowId = OBJECT_TILES.findIndex((o) => o.name === 'glowcap');
  let open = 0, glow = 0;
  if (cav) for (let k = 0; k < cav.ground.length; k++) {
    if (!cav.ground[k] || GROUND_TILES[cav.ground[k]]?.water) continue;
    if (cav.object[k] === glowId) glow++;
    if (!cav.object[k] || cav.object[k] === glowId) open++;
  }
  glows[kind] = open ? glow / open : 0;
}
ok(glows.fungal > 0.08 && glows.cavern > 0 && glows.cavern < glows.fungal && glows.lake > 0 && glows.rift === 0, `glowing fungus: thick in a fungal forest, along the walls of the others, none in a burning rift (${Object.entries(glows).map(([k, v]) => `${k} ${Math.round(v * 1000) / 10}%`).join(', ')})`);
// A mountain pass: its shelf and trail on the surface at the land's smooth height, the trail whole
// from one edge to the other, its waystation or shrine, cairn, stream crossing; snow on high passes.
for (const [seed, tags] of [[71, ['medium']], [3003, ['large', 'snow']], [512, ['small', 'wooded']], [88, ['medium']]] as [number, string[]][]) {
  const slope: UnderLand = { lowest: () => GROUND_LEVEL, heightAt: (x, y) => 900 + x * 0.6 + y * 0.3 };
  const ps: LairSite = { id: `t-pass-${seed}`, kind: 'pass', name: 'The pass', seed, tags, lon: 0, lat: 0, dir: seed % 7 };
  const p = planPass(ps, [10, 10], slope)!;
  const byXY = new Map(p.surface.map((e) => [`${e.x},${e.y}`, e]));
  const trackId = GROUND_TILES.findIndex((g) => g.name === 'track');
  const tracks = p.surface.filter((e) => e.ground === trackId);
  // Walk the track and the shelf from one track tile; how much of the track is reached.
  const open = (k: string) => {
    const e = byXY.get(k);
    return !!e && e.elevM !== undefined && (e.object === undefined || e.object === 0 || !!OBJECT_TILES[e.object]?.pass || OBJECT_TILES[e.object]?.name === 'door');
  };
  const seen = new Set<string>(), st = [`${tracks[0].x},${tracks[0].y}`];
  seen.add(st[0]);
  while (st.length) {
    const [x, y] = st.pop()!.split(',').map(Number);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const k = `${x + dx},${y + dy}`;
      if (!seen.has(k) && (open(k) || byXY.get(k)?.ground === GROUND_TILES.findIndex((g) => g.name === 'bridge') || byXY.get(k)?.ground === GROUND_TILES.findIndex((g) => g.name === 'water_shallow') || byXY.get(k)?.object === OBJECT_TILES.findIndex((o) => o.name === 'stones'))) {
        seen.add(k);
        st.push(k);
      }
    }
  }
  const reached = tracks.filter((e) => seen.has(`${e.x},${e.y}`)).length;
  const graded = tracks.every((e) => e.elevM === Math.round(900 + e.x * 0.6 + e.y * 0.3));
  const names = new Set(p.surface.map((e) => (e.object ? OBJECT_TILES[e.object].name : '')));
  ok(tracks.length > 40 && reached >= tracks.length * 0.9 && graded && (p.surfaceRooms?.length ?? 0) >= 4 && (names.has('altar') || names.has('wall_stone')) && names.has('stones'), `pass ${seed} (${tags.join(', ')}): ${tracks.length} tiles of trail, ${reached} of them reached along it, at the land's grade; ${p.surfaceRooms?.length} numbered places; ${[...names].filter(Boolean).join(', ')}`);
  if (tags.includes('snow')) ok(p.surface.some((e) => e.ground === GROUND_TILES.findIndex((g) => g.name === 'snow')), 'a high pass lies under snow');
}
// A grove (a glade): its clearings, paths, trees and stones on the surface, the hollow tree's chamber below.
{
  let hollows = 0;
  for (const seed of [11, 205, 3070, 48, 999, 1717]) {
    const g: LairSite = { id: `t-grove-${seed}`, kind: 'glade', name: 'The grove', seed, tags: seed % 2 ? ['large', 'tree'] : ['medium'], lon: 0, lat: 0 };
    const p = planGrove(g, [10, 10], land)!;
    const names = p.surface.map((e) => (e.object !== undefined ? OBJECT_TILES[e.object].name : ''));
    const grass = p.surface.filter((e) => e.ground !== undefined && /^grass/.test(GROUND_TILES[e.ground].name)).length;
    ok(grass > 200 && names.filter((n) => /^tree_/.test(n)).length > 20 && (p.surfaceRooms?.length ?? 0) >= 2, `grove ${seed}: ${grass} tiles of clearing, ${names.filter((n) => /^tree_/.test(n)).length} trees, ${new Set(names.filter((n) => n && !/^tree_/.test(n))).size} kinds of thing, ${p.surfaceRooms?.length} numbered places`);
    if (p.levels.length) {
      hollows++;
      check(`grove ${seed}'s hollow tree`, () => planGrove(g, [10, 10], land));
    }
  }
  ok(hollows >= 1, `some groves have a hollow tree to go down into (${hollows} of 6)`);
  // Its layout for the travel map (worker/place-layout.ts): metres from its middle, within its size.
  const gs = placeLayout({ id: 't-grove-shape', kind: 'glade', name: 'The grove', seed: 205, tags: ['large', 'tree'], lon: 0, lat: 0 });
  const pts = [...gs.clearings.flat(), ...gs.paths.flat(), ...gs.things.map((t) => t.at)];
  ok(gs.clearings.length >= 1 && gs.paths.length >= 1 && gs.things.length >= 2 && pts.every(([x, y]) => Math.abs(x) <= gs.w / 2 + 6 && Math.abs(y) <= gs.h / 2 + 6), `a grove's layout for the travel map: ${gs.clearings.length} clearings, ${gs.paths.length} paths, ${gs.things.map((t) => t.kind).join(', ')}`);
}

if (failures) {
  console.log(`${failures} failed`);
  process.exit(1);
}
console.log('all under tests passed');
