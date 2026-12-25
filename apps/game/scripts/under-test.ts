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
import { DEEP_Z, planDeep, planDeepEntrance, planDeepStop } from '@worldforge/core/local/deep';
import type { Underworld, DeepKind } from '@worldforge/core/gen/underworld';
import { failures, ok } from './harness';
import { tunnelParts } from '@worldforge/core/gen/deep-line';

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
    // A way into the deep leads to its travel map, not to a level of the plan.
    if (p.deepWays?.some((w) => w.x === x && w.y === y && w.z === z)) continue;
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
// A city sewer with warrens below its cisterns (from play, 4 December 2026): two levels of natural
// rock, kobolds and goblins in their chambers, and a chief in the lowest.
{
  const p = check('a sewer with warrens', () => planDungeon(site('sewer', { id: 't-sewer-warrens', tags: ['large', '4 levels', 'warrens', 'pop:20000'], streets: [[[-60, 0], [60, 0]], [[0, -40], [0, 40]]], grates: [[30, 0]] }), [100, 200], true, land));
  if (p) {
    const kinds = p.levels.map((l) => l.kind ?? '-');
    ok(p.levels.length === 4 && kinds[0] === '-' && kinds[1] === '-' && kinds[2] === 'warren' && kinds[3] === 'warren', `four levels, the lower two warrens (${kinds.join(', ')})`);
    const rock = p.levels.slice(2).every((l) => { let n = 0; for (let q = 0; q < l.ground.length; q++) if (l.ground[q] && GROUND_TILES[l.ground[q]]?.name === 'cave_floor') n++; return n > 100; });
    ok(rock, 'the warrens are floored with rough rock');
    const notes = p.levels.slice(2).flatMap((l) => l.rooms ?? []).flatMap((r) => r.notes ?? []).filter((nt) => nt.label === 'Creature').map((nt) => nt.text);
    ok(notes.some((t) => /kobold/.test(t)) && notes.some((t) => /goblin/.test(t)) && notes.some((t) => /chief/.test(t)), `kobolds above, goblins below, and their chief (${notes.length} notes)`);
    ok((p.levels[3].rooms ?? []).some((r) => /Chief/.test(r.name)), 'the chief\'s hall is on the lowest level');
  }
}
// The deeper sewers (D1, 9 December 2026): a cult's hidden temple off the cisterns, the warrens with
// their camps, and under a great city's the deeps going on down to a way into the Underworld.
{
  const p = check('a great city\'s sewer with its deeps', () => planDungeon(site('sewer', { id: 't-sewer-deeps', tags: ['large', '6 levels', 'warrens', 'deeps', 'cult', 'pop:40000'], streets: [[[-60, 0], [60, 0]], [[0, -40], [0, 40]]], grates: [[30, 0]] }), [100, 200], true, land));
  if (p) {
    const kinds = p.levels.map((l) => l.kind ?? '-');
    ok(p.levels.length === 6 && kinds.join() === '-,-,warren,warren,deeps,deeps', `six levels: tunnels, cisterns, two of warrens, two of deeps (${kinds.join(', ')})`);
    const names = (i: number) => (p.levels[i].rooms ?? []).map((r) => r.name);
    ok(names(1).includes('Hidden temple') && names(1).includes('Antechamber'), `a cult's hidden temple off the cisterns (${names(1).filter((n) => /temple|Ante|Cell/.test(n)).join(', ')})`);
    const cult = (p.levels[1].rooms ?? []).flatMap((r) => r.notes ?? []).filter((nt) => nt.label === 'Who is here').map((nt) => nt.text);
    ok(cult.some((t) => /cultist/i.test(t)), `its cultists (${cult[0] ?? ''})`);
    ok(names(2).concat(names(3)).includes('Camp') && names(3).includes('Chief\'s hall'), 'the warrens have their camps, and the chief\'s hall on their lowest level');
    const lights = p.levels.slice(4).reduce((t, l) => t + [...l.object].filter((o) => OBJECT_TILES[o]?.name === 'glowcap' || OBJECT_TILES[o]?.name === 'crystal').length, 0);
    ok(lights > 4, `the deeps are lit here and there by glowing fungus and crystal (${lights})`);
    ok(p.deepWays?.length === 1 && p.deepWays[0].z === p.levels[5].z && p.deepWays[0].entrance === -2, 'and the last of them opens on a way into the deep (named by the chunk)');
  }
}
// Great caves and ruins (D2, 9 December 2026): many levels down, with rivers, chasms open to the level
// below, crystal and glowing fungus, and a way into the Underworld at the bottom.
{
  const tile = (pl: UnderPlan, z: number, x: number, y: number) => {
    const L = pl.levels.find((l) => l.z === z);
    if (!L || x < L.x0 || y < L.y0 || x >= L.x0 + L.w || y >= L.y0 + L.h) return null;
    const k = (y - L.y0) * L.w + x - L.x0;
    return { g: GROUND_TILES[L.ground[k]]?.name ?? '', o: OBJECT_TILES[L.object[k]]?.name ?? '' };
  };
  let rivers = 0, chasms = 0, under = 0, lights = 0, levels = 0, ways = 0;
  for (const seed of [9001, 9002, 9003, 9004]) {
    const cave: LairSite = { id: `t-great-cave-${seed}`, kind: 'cave', name: 'The great cave', seed, tags: ['large', 'great', '8 levels', 'deep way'], lon: 0, lat: 0, deepTo: 'the Glimmering', deepNode: 0 };
    const p = check(`a great cave (${seed})`, () => planCave(cave, [-40, 70], land, { node: 0, name: 'The Glimmering' }));
    if (!p) continue;
    levels += p.levels.length;
    if (p.deepWays?.[0]?.node === 0) ways++;
    for (const L of p.levels) for (let k = 0; k < L.ground.length; k++) {
      const g = GROUND_TILES[L.ground[k]]?.name, o = OBJECT_TILES[L.object[k]]?.name;
      if (g === 'river' || g === 'river_deep') rivers++;
      if (o === 'glowcap' || o === 'crystal') lights++;
      if (g === 'air') {
        chasms++;
        const b = tile(p, L.z - 1, L.x0 + (k % L.w), L.y0 + Math.floor(k / L.w));
        if (b && b.g && b.g !== 'air' && !WALLS.has(b.o)) under++;
      }
    }
  }
  ok(levels === 32, `great caves go down eight levels (${levels} in four)`);
  ok(rivers > 200, `rivers run through some of their levels (${rivers} tiles)`);
  ok(chasms > 20 && under >= chasms * 0.9, `their chasms open on open floor on the level below (${under} of ${chasms})`);
  ok(lights > 40, `crystal and glowing fungus light them (${lights})`);
  ok(ways === 4, 'each goes on down into the deep');
  const ruin = check('a great ruin', () => planDungeon(site('ruin', { id: 't-ruin-great', tags: ['large', '7 levels', 'cellars', 'great', 'deeps'] }), [100, 200], false, land));
  if (ruin) {
    const kinds = ruin.levels.map((l) => l.kind ?? '-');
    ok(kinds.join() === '-,-,deeps,deeps,deeps,deeps', `a great ruin: two levels of cellars, then four of caves (${kinds.join(', ')})`);
    const names = (ruin.levels[2].rooms ?? []).map((r) => r.name);
    ok(names.includes('Cavern'), 'its cellars break into a cavern');
    ok(ruin.deepWays?.length === 1 && ruin.deepWays[0].z === ruin.levels[5].z && ruin.deepWays[0].entrance === -2, 'and its last cave opens on a way into the deep');
  }
}
// A labyrinth (D3, 9 December 2026): its rings of maze, the keeper's hall and its locked gate, the
// way down at the far end of each ring, the heart in the middle of the last with its guardian and
// prize; dead ends, traps, keys, and locked and secret shortcuts.
for (const [pop, rings] of [[30000, 3], [60000, 4]] as [number, number][]) {
  const p = check(`a labyrinth (${pop})`, () => planDungeon(site('labyrinth', { id: `t-lab-${pop}`, seed: 777 + pop, tags: ['large', `${rings} levels`, `pop:${pop}`] }), [100, 200], true, land));
  if (!p) continue;
  const names = p.levels.map((l) => (l.rooms ?? []).map((r) => r.name));
  const objs = (l: (typeof p.levels)[number], name: string) => [...l.object].filter((o) => OBJECT_TILES[o]?.name === name).length;
  ok(p.levels.length === rings, `${rings} rings`);
  ok(names[0].includes("The keeper's hall") && objs(p.levels[0], 'door_locked') >= 2, `the keeper's hall below the first ring, its gate locked (${objs(p.levels[0], 'door_locked')} locked doors on the first ring)`);
  ok(names.slice(0, -1).every((n) => n.includes('Stair down')) && names[rings - 1].includes('The heart of the labyrinth'), 'a stair down at the far end of each ring but the last, and the heart in the last');
  const notes = p.levels.flatMap((l) => (l.rooms ?? []).flatMap((r) => r.notes ?? []));
  ok(notes.some((n) => n.label === 'Who is here' && /minotaur/.test(n.text)) && notes.some((n) => n.label === 'Treasure' && /gilded chest/.test(n.text)), 'the guardian and the prize at the heart');
  const traps = notes.filter((n) => n.label === 'Trap').length, keys = notes.filter((n) => n.label === 'Treasure' && /key/.test(n.text)).length;
  ok(traps >= rings * 2 && keys >= 1, `traps in the passages and dead ends (${traps}), and keys to the locked doors (${keys})`);
  const secret = p.levels.reduce((t, l) => t + objs(l, 'door_secret'), 0), locked = p.levels.reduce((t, l) => t + objs(l, 'door_locked'), 0);
  ok(secret >= rings - 1 && locked >= rings + 1, `shortcuts: ${locked} locked doors (the gate among them) and ${secret} secret ones`);
  const dead = names.flat().filter((n) => n === 'Dead end').length;
  ok(dead >= rings * 4, `dead ends keyed (${dead})`);
}
// An endless dungeon (D5, 9 December 2026): its levels laid from a depth down, one apart, those above
// the same however many are asked for, made anew with a new seed; harder kinds of place deeper.
{
  const es = (seed: number, from: number, to: number) => site('endless', { id: `t-endless-${seed}`, seed, tags: ['large', 'endless', `${to + 1} levels`, `from:${from}`] });
  const p = check('an endless dungeon (its first five levels)', () => planDungeon(es(4321, 0, 4), [100, 200], false, land));
  const deeper = planDungeon(es(4321, 0, 9), [100, 200], false, land)!;
  const same = (a: (typeof deeper.levels)[number], b: (typeof deeper.levels)[number]) => a.z === b.z && a.x0 === b.x0 && a.y0 === b.y0 && [...a.ground].every((v, k) => v === b.ground[k]);
  ok(!!p && p.levels.length === 5 && p.levels.every((l, i) => same(l, deeper.levels[i]) || i === 4) && p.depth0 === 1, 'the levels above the same however many are laid below (the last of the five given its way down)');
  ok(deeper.levels.every((l, i) => i === 0 || l.z === deeper.levels[i - 1].z - 1), 'one level apart');
  const window = planDungeon(es(4321, 20, 24), [100, 200], false, land)!;
  ok(window.levels.length === 5 && window.depth0 === 21 && window.levels[0].z === deeper.levels[0].z - 20, `laid from the twenty-first level down (at level ${window.levels[0].z})`);
  const again = planDungeon(es(9999, 0, 4), [100, 200], false, land)!;
  ok(!same(again.levels[1], deeper.levels[1]), 'made anew with a new seed');
  const kinds = (n: number) => planDungeon(es(4321, n, n + 9), [100, 200], false, land)!.levels.map((l) => l.kind);
  const top = kinds(0), deep = kinds(30);
  ok(top.filter((k) => k === 'crypt' || k === 'ruin').length > deep.filter((k) => k === 'crypt' || k === 'ruin').length && deep.filter((k) => k === 'deeps' || k === 'warren').length >= 5, `crypts and cellars near the top (${top.join(', ')}), caverns and warrens deep (${deep.join(', ')})`);
  const notes = planDungeon(es(4321, 20, 24), [100, 200], false, land)!.levels.flatMap((l) => (l.rooms ?? []).flatMap((r) => r.notes ?? []));
  ok(notes.filter((n) => n.label === 'Treasure').length >= 5 && notes.some((n) => /forgotten cache/.test(n.text)), `richer deep (${notes.filter((n) => n.label === 'Treasure').length} treasures on five levels)`);
}
// A great delve at work (docs/design/underworld.md, U4): its mushroom farms, cisterns, pumps,
// workshops, house of healing and magma forge, all reached on foot.
{
  const p = check('a great delve (30,000)', () => planDungeon(site('delve', { id: 't-delve-great', tags: ['large', 'pop:30000'] }), [100, 200], true, land));
  const count = (g?: string, o?: string) => (p?.levels ?? []).reduce((n, l) => n + Array.from(l.ground).filter((v, k) => (!g || GROUND_TILES[v]?.name === g) && (!o || OBJECT_TILES[l.object[k]]?.name === o) && v > 0).length, 0);
  const rooms = new Set((p?.levels ?? []).flatMap((l) => (l.rooms ?? []).map((r) => r.name)));
  const want = ['Mushroom farm', 'Cistern', 'Pump station', 'Workshop', 'House of healing', 'Magma forge', 'Market hall', 'Alehouse'];
  ok(want.every((n) => rooms.has(n)), `its rooms: ${want.map((n) => `${n}${rooms.has(n) ? '' : ' (missing)'}`).join(', ')}`);
  ok(count('mycelium') > 100 && count(undefined, 'mushrooms') > 30 && count('water_deep') > 40 && count('lava') > 10 && count('bridge') > 0 && count(undefined, 'millwheel') > 0 && count(undefined, 'anvil') > 0,
    `on its tiles: ${count('mycelium')} of mushroom beds (${count(undefined, 'mushrooms')} rows of mushrooms), ${count('water_deep')} of cistern water, ${count('lava')} of magma with a bridge, pump wheels and anvils`);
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
// The Underworld (docs/design/underworld.md, U1 and U2): a cavern laid out under its own place, its
// shafts ways of the deep; a tunnel's stopping place; a sinkhole's mouth; a deep cave's last stair.
const ring = [[0, 0], [1, 0], [1, 1], [0, 0]];
const uworld = (kind: DeepKind, seed: number): Underworld => ({
  nodes: [
    { id: 0, tier: 0, kind, lon: 10, lat: 45, r: 40, name: 'The Glimmering', en: 'The Glimmering', seed, culture: 0, ring },
    { id: 1, tier: 1, kind: 'sea', lon: 11, lat: 44, r: 120, name: 'The Black Water', en: 'The Black Water', seed: seed + 1, culture: 0, ring },
    { id: 2, tier: 0, kind: 'cavern', lon: 12, lat: 46, r: 40, name: 'The Hollow', en: 'The Hollow', seed: seed + 2, culture: 0, ring },
  ],
  tunnels: [
    { a: 0, b: 1, tier: 2, road: false, km: 130, pts: [[10, 45], [10.5, 44.5], [11, 44]] },
    { a: 0, b: -1, tier: 0, road: false, entrance: 0, km: 60, pts: [[10, 45], [10.4, 45.3]] },
    { a: 0, b: 2, tier: 0, road: true, km: 200, name: 'Khaz Road', en: 'the Old Road', pts: [[10, 45], [11, 45.5], [12, 46]] },
  ],
  entrances: [{ kind: 'sinkhole', lon: 10.4, lat: 45.3, node: 0, name: 'Gorm Pit', en: 'Gorm Pit' }],
});
const glows: Record<string, number> = {};
for (const [seed, kind] of [[555, 'fungal'], [9001, 'cavern'], [77, 'lake'], [31, 'rift']] as [number, DeepKind][]) {
  const u = uworld(kind, seed * 3);
  const p = planDeep(u, 0, [5000, -7000]);
  const cav = p.levels[0];
  const at = (x: number, y: number) => (y - cav.y0) * cav.w + (x - cav.x0);
  const land = p.landing!, lk = at(land.x, land.y);
  ok(cav.z === DEEP_Z[0] && land.z === DEEP_Z[0] && land.x === 5000 && land.y === -7000 && cav.ground[lk] > 0 && (!cav.object[lk] || OBJECT_TILES[cav.object[lk]].pass) && cav.areas[0] === 'The Glimmering' && (cav.rooms?.length ?? 0) >= 2,
    `a ${kind} cavern lies under its own place in the upper deep, named, with its numbered places, landing on open floor (${cav.rooms?.length})`);
  const ways = p.deepWays ?? [];
  const wayName = (w: { x: number; y: number }) => OBJECT_TILES[cav.object[at(w.x, w.y)]]?.name;
  ok(ways.some((w) => w.entrance === 0 && wayName(w) === 'ladder_up') && ways.some((w) => w.node === 1 && wayName(w) === 'ladder_down'), `its shafts are ways of the deep: up to the sinkhole, down to the lower deep (${ways.map((w) => `${wayName(w)} to ${w.node ?? `entrance ${w.entrance}`}`).join(', ')})`);
  // Its glowing fungus (U1): share of open floor.
  const glowId = OBJECT_TILES.findIndex((o) => o.name === 'glowcap');
  let open = 0, glow = 0;
  for (let k = 0; k < cav.ground.length; k++) {
    if (!cav.ground[k] || GROUND_TILES[cav.ground[k]]?.water) continue;
    if (cav.object[k] === glowId) glow++;
    if (!cav.object[k] || cav.object[k] === glowId) open++;
  }
  glows[kind] = open ? glow / open : 0;
  ok(JSON.stringify(Array.from(planDeep(u, 0, [5000, -7000]).levels[0].object)) === JSON.stringify(Array.from(cav.object)), `a ${kind} cavern: the same layout every time`);
}
ok(glows.fungal > 0.08 && glows.cavern > 0 && glows.cavern < glows.fungal && glows.lake > 0 && glows.rift === 0, `glowing fungus: thick in a fungal forest, along the walls of the others, none in a burning rift (${Object.entries(glows).map(([k, v]) => `${k} ${Math.round(v * 1000) / 10}%`).join(', ')})`);
{
  const u = uworld('cavern', 4242);
  // Stops on a tunnel: a passage along it, open where one is set down, walled, most of it one piece.
  for (const [ti, what] of [[2, 'a deep road'], [0, 'the great shaft'], [1, 'a tunnel up to the surface']] as [number, string][]) {
    const t = u.tunnels[ti], k = Math.max(1, Math.floor(tunnelParts(t) / 2));
    if (tunnelParts(t) < 2) continue;
    const p = planDeepStop(u, ti, k, [300, 400]), L = p.levels[0];
    const at = (x: number, y: number) => (y - L.y0) * L.w + (x - L.x0);
    const passable = (q: number) => L.ground[q] > 0 && (!L.object[q] || OBJECT_TILES[L.object[q]].pass);
    let open = 0;
    for (let q = 0; q < L.ground.length; q++) if (passable(q)) open++;
    const seen = new Set([at(300, 400)]), st = [at(300, 400)];
    while (st.length) {
      const q = st.pop()!, x = q % L.w, y = Math.floor(q / L.w);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const i = x + dx, j = y + dy, r = j * L.w + i;
        if (i < 0 || j < 0 || i >= L.w || j >= L.h || seen.has(r) || !passable(r)) continue;
        seen.add(r);
        st.push(r);
      }
    }
    const zOk = t.tier === 2 ? L.z < DEEP_Z[0] && L.z > DEEP_Z[1] : t.b < 0 ? L.z > DEEP_Z[0] && L.z < 0 : L.z === DEEP_Z[0];
    ok(passable(at(300, 400)) && open > 120 && seen.size >= open * 0.95 && zOk && /between The Glimmering and/.test(L.areas[0]), `${what}: a stopping place, a passage of ${open} open tiles (${seen.size} reached from where one stands) at level ${L.z}: "${L.areas[0]}"`);
  }
  const e = planDeepEntrance(u, 0, [10, 20])!;
  ok(e.surface.length === 1 && OBJECT_TILES[e.surface[0].object!].name === 'cave_mouth' && e.deepWays?.[0]?.entrance === 0 && e.deepWays[0].z === null, `a sinkhole: a mouth on the surface, a way into the deep (${e.surface[0].area})`);
  // A deep cave's last stair: a way of the deep to its cavern.
  const cave: LairSite = { id: 't-deep-cave', kind: 'cave', name: 'The deep cave', seed: 555, tags: ['large', '3 levels', 'deep way'], lon: 0, lat: 0, deepTo: 'the Glimmering', deepNode: 0 };
  const p = check('a deep cave', () => planCave(cave, [-40, 70], land, { node: 0, name: 'The Glimmering' }));
  const w = p?.deepWays?.[0], lv = p?.levels.find((l) => l.z === w?.z);
  ok(!!w && !!lv && w.node === 0 && OBJECT_TILES[lv.object[(w.y - lv.y0) * lv.w + (w.x - lv.x0)]].name === 'stairs_down', `its last stair is a way into the deep, to the cavern it names (${w?.name})`);
  const delve = planDungeon(site('delve'), [100, 200], true, land)!;
  const dw = delve.deepWays?.[0], dl = delve.levels.find((l) => l.z === dw?.z);
  ok(!!dw && !!dl && dw.entrance === -1 && OBJECT_TILES[dl.object[(dw.y - dl.y0) * dl.w + (dw.x - dl.x0)]].name === 'stairs_down' && dl.z === Math.min(...delve.levels.map((l) => l.z)), `a delve's deep road: a stair down at the far end of its deeps, a way into the deep`);
}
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
      // The way in can be walked to: in by a gap in the trunk, straight on (never slantwise), from the clearing.
      const by = new Map(p.surface.map((e) => [`${e.x},${e.y}`, e])), on = (x: number, y: number) => OBJECT_TILES[by.get(`${x},${y}`)?.object ?? 0].name;
      const rope = p.surface.find((e) => e.object !== undefined && OBJECT_TILES[e.object].name === 'ladder_down')!;
      const seen = new Set([`${rope.x},${rope.y}`]), todo: [number, number][] = [[rope.x, rope.y]];
      for (const [x, y] of todo) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = `${x + dx},${y + dy}`, e = by.get(k);
        if (seen.has(k) || !e || (e.object && !OBJECT_TILES[e.object].pass)) continue;
        seen.add(k);
        todo.push([x + dx, y + dy]);
      }
      let bark = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (on(rope.x + dx, rope.y + dy) === 'great_trunk') bark++;
      ok(seen.size > 100 && bark >= 5, `grove ${seed}'s hollow tree: a rope inside a trunk (${bark} of 8 sides bark), reached from the clearing (${seen.size} tiles)`);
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
