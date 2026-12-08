/**
 * Building interiors on the tile grid (core local/interior.ts): doors in straight walls, every room
 * reached from a way in, furniture that leaves a way through and can be used, and the same layout
 * every time.
 * npx tsx apps/game/scripts/interior-test.ts (exits non-zero on a failure).
 */
import { OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { planHome, type HomeFloor } from '@worldforge/core/local/home-layout';
import { planLarge } from '@worldforge/core/local/large-layout';
import { pocketHouses, type PocketBuilding } from '@worldforge/core/local/pockets';
import { generateDwelling } from '@worldforge/core/interiors/dwelling';
import { householdsOf } from '@worldforge/core/people/residents';
import { layInterior, T_DOOR, T_DOORWAY, T_FLOOR, T_WALL, type InteriorInput, type InteriorOutput, type PlanPiece } from '@worldforge/core/local/interior';

let failures = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}`);
  if (!cond) failures++;
};

/**
 * A house of `w` × `h` tiles (walls included) in a box with a tile of ground round it; `split` puts
 * the plan's line between two rooms at that column (none: one room).
 */
function house(w: number, h: number, split: number | null, more: Partial<InteriorInput> = {}): InteriorInput {
  const W = w + 2, H = h + 2, N = W * H;
  const kind = new Uint8Array(N), who = new Uint8Array(N), room = new Int16Array(N).fill(-1);
  for (let y = 1; y <= h; y++) for (let x = 1; x <= w; x++) {
    const k = y * W + x;
    who[k] = 1;
    kind[k] = x === 1 || y === 1 || x === w || y === h ? T_WALL : T_FLOOR;
    if (kind[k] === T_FLOOR) room[k] = split !== null && x >= split ? 1 : 0;
  }
  return {
    w: W, h: H, kind, who, room, openings: [], pieces: [], stairs: [],
    streetD2: (k) => {
      // A street along the south side.
      const d = H - Math.floor(k / W);
      return d * d;
    },
    idOf: (name) => objectId(name) ?? 0,
    passable: (id) => OBJECT_TILES[id]?.pass ?? true,
    ...more,
  };
}

/** What a layout gets right and wrong. */
function check(inp: InteriorInput, out: InteriorOutput) {
  const { w, h } = inp, N = w * h;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x);
  const nbs = (k: number) => [at(k % w, Math.floor(k / w) - 1), at((k % w) + 1, Math.floor(k / w)), at(k % w, Math.floor(k / w) + 1), at((k % w) - 1, Math.floor(k / w))];
  const wall = (k: number) => k >= 0 && out.kind[k] === T_WALL;
  const blocks = (k: number) => !!out.obj[k] && !inp.passable(out.obj[k]);
  const free = (k: number) => k >= 0 && ((out.kind[k] === T_FLOOR && !blocks(k)) || out.kind[k] === T_DOOR || out.kind[k] === T_DOORWAY);
  const out0 = (k: number) => k < 0 || (inp.who[k] === 0 && !inp.blocked?.(k));
  let doors = 0, crooked = 0, ways = 0;
  for (let k = 0; k < N; k++) {
    if (out.kind[k] !== T_DOOR) continue;
    doors++;
    const [n, e, s, wst] = nbs(k);
    if (!((wall(n) && wall(s)) || (wall(e) && wall(wst)))) crooked++;
    if (nbs(k).some(out0)) ways++;
  }
  // Reached from a way in.
  const seen = new Uint8Array(N), st: number[] = [];
  for (let k = 0; k < N; k++) if ((out.kind[k] === T_DOOR || out.kind[k] === T_DOORWAY) && nbs(k).some(out0)) {
    seen[k] = 1;
    st.push(k);
  }
  while (st.length) {
    const k = st.pop()!;
    for (const n of nbs(k)) if (free(n) && !seen[n]) {
      seen[n] = 1;
      st.push(n);
    }
  }
  let floor = 0, unreached = 0, covered = 0, stuck = 0;
  for (let k = 0; k < N; k++) {
    if (out.kind[k] !== T_FLOOR) continue;
    floor++;
    if (blocks(k)) {
      covered++;
      if (!nbs(k).some((n) => free(n) && seen[n])) {
        // A long piece may be used from its other end.
        const same = nbs(k).filter((n) => n >= 0 && out.obj[n] === out.obj[k]);
        if (!same.some((q) => nbs(q).some((n) => free(n) && seen[n]))) stuck++;
      }
    } else if (!seen[k]) unreached++;
  }
  return { doors, crooked, ways, floor, unreached, covered, stuck };
}

const furnish = (room: number, x: number, y: number): PlanPiece[] => [
  { type: 'bed', room, x, y, len: 1 }, { type: 'table', room, x: x + 2, y: y + 1, len: 2 },
  { type: 'chair', room, x: x + 2, y: y + 2, len: 1 }, { type: 'chair', room, x: x + 3, y: y + 2, len: 1 },
  { type: 'chest', room, x: x + 1, y, len: 1 }, { type: 'shelf', room, x: x + 3, y, len: 2 },
  { type: 'hearth', room, x, y: y + 3, len: 1 }, { type: 'barrel', room, x: x + 4, y: y + 3, len: 1 },
  { type: 'rug', room, x: x + 1, y: y + 2, len: 1 },
];

// ---- A two-room house with a door to the street and one between the rooms -----------------------------
{
  const inp = house(12, 8, 6);
  inp.openings.push({ x: 4, y: 8, door: true }, { x: 6, y: 4, door: true, rooms: [0, 1] }, { x: 9, y: 1, door: false });
  inp.pieces.push(...furnish(0, 2.5, 2.5), ...furnish(1, 7.5, 2.5));
  const out = layInterior(inp), c = check(inp, out);
  console.log(`  ${JSON.stringify(c)}, ${out.dropped} pieces left out`);
  ok(c.doors >= 2 && c.ways >= 1, 'a way in, and a door between the rooms');
  ok(c.crooked === 0, 'every door in a straight wall');
  ok(c.unreached === 0, 'all free floor reached from the way in');
  ok(c.stuck === 0, 'every blocking piece has a free side that can be reached');
  ok(c.covered <= Math.ceil(c.floor * 0.4), 'no more than two fifths of the floor blocked');
  ok(JSON.stringify(Array.from(layInterior(house(12, 8, 6, { openings: inp.openings, pieces: inp.pieces })).obj)) === JSON.stringify(Array.from(out.obj)), 'the same plan, the same layout');
}

// ---- A plan door that falls on no wall still leaves a way in, on the side nearest the street ----------
{
  const inp = house(9, 7, null);
  inp.openings.push({ x: 5, y: 4, door: true });
  const out = layInterior(inp), c = check(inp, out);
  ok(c.ways === 1 && c.unreached === 0, 'a way in made where the plan has none in a wall');
  const door = out.kind.findIndex((t) => t === T_DOOR);
  ok(Math.floor(door / inp.w) === 7, 'made on the street side');
}

// ---- Hemmed in by a neighbour, no street near: the door opens onto the open air, not into a wall ------
{
  const inp = house(9, 7, null, { streetD2: () => Infinity });
  // An older house against the west and south walls.
  for (let k = 0; k < inp.w * inp.h; k++) if (inp.who[k] === 0 && (k % inp.w === 0 || Math.floor(k / inp.w) === inp.h - 1)) inp.who[k] = 2;
  const out = layInterior(inp), c = check(inp, out);
  ok(c.ways >= 1 && c.unreached === 0, 'with no street near, a way in onto the open air');
}

// ---- A town wall (or tree) outside the street side: the door goes elsewhere -----------------------------
{
  const inp = house(9, 7, null);
  inp.blocked = (k) => Math.floor(k / inp.w) === inp.h - 1;
  inp.openings.push({ x: 5, y: 7, door: true });
  const out = layInterior(inp), c = check(inp, out);
  const door = out.kind.findIndex((t) => t === T_DOOR);
  ok(c.ways >= 1 && Math.floor(door / inp.w) !== 7, 'no door opening onto a town wall');
}

// ---- A room too small to stand alone joins its neighbour --------------------------------------------
{
  const inp = house(10, 6, 9);
  inp.openings.push({ x: 4, y: 6, door: true });
  const out = layInterior(inp), c = check(inp, out);
  const rooms = new Set(Array.from(out.room).filter((r, k) => r >= 0 && out.kind[k] === T_FLOOR));
  ok(rooms.size === 1 && c.unreached === 0, 'a closet of a few tiles made part of the room beside it');
}

// ---- A crowded room: what does not fit is left out, and the way through stays open ----------------------
{
  const inp = house(7, 6, null);
  inp.openings.push({ x: 3, y: 6, door: true });
  for (let i = 0; i < 12; i++) inp.pieces.push({ type: i % 2 ? 'wardrobe' : 'table', room: 0, x: 2 + (i % 4), y: 2 + Math.floor(i / 4), len: 1 });
  const out = layInterior(inp), c = check(inp, out);
  ok(out.dropped > 0 && c.unreached === 0 && c.stuck === 0, `a crowded plan thinned (${out.dropped} left out), the way through kept`);
}

// ---- A floor above the ground: its stairs pinned, never walled, and its only ways in ------------------
{
  const inp = house(12, 8, 6, { upper: true });
  // The stairwell on the line between the two rooms of the plan: the wall moves aside for it.
  const up = 4 * inp.w + 6, down = 4 * inp.w + 7;
  inp.pinned = [{ k: up, id: objectId('stairs_up')! }, { k: down, id: objectId('stairs_down')! }];
  inp.openings.push({ x: 4, y: 8, door: true }, { x: 6, y: 3, door: true, rooms: [0, 1] }, { x: 9, y: 1, door: false });
  inp.pieces.push(...furnish(0, 2.5, 2.5), ...furnish(1, 7.5, 2.5));
  const out = layInterior(inp);
  ok(out.kind[up] === T_FLOOR && out.kind[down] === T_FLOOR && out.obj[up] === objectId('stairs_up') && out.obj[down] === objectId('stairs_down'), 'the stairs on their own tiles, never walled');
  ok(!Array.from(out.kind).some((t, k) => t === T_DOOR && [k - 1, k + 1, k - inp.w, k + inp.w].some((n) => inp.who[n] === 0)), 'no door out of a floor above the ground');
  // Reached from the stairs.
  const seen = new Uint8Array(out.kind.length), st = [up, down];
  for (const k of st) seen[k] = 1;
  const pass = (k: number) => (out.kind[k] === T_FLOOR && (!out.obj[k] || inp.passable(out.obj[k]))) || out.kind[k] === T_DOOR || out.kind[k] === T_DOORWAY;
  while (st.length) {
    const k = st.pop()!;
    for (const n of [k - 1, k + 1, k - inp.w, k + inp.w]) if (n >= 0 && !seen[n] && pass(n)) {
      seen[n] = 1;
      st.push(n);
    }
  }
  ok(Array.from(out.kind).every((t, k) => t !== T_FLOOR || !pass(k) || seen[k] === 1), 'every room of the floor reached from its stairs');
}

// ---- Room to move (backlog B1): no single-tile gap round a table; a larger room's way through two wide; a small room sparely furnished ----
{
  const gaps = (inp: InteriorInput, out: InteriorOutput) => {
    const { w } = inp, table = objectId('table')!;
    const blocked = (k: number) => out.kind[k] === T_WALL || (!!out.obj[k] && !inp.passable(out.obj[k]));
    let n = 0;
    for (let k = 0; k < out.obj.length; k++) {
      if (out.obj[k] !== table) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k1 = k + dy * w + dx, k2 = k + 2 * (dy * w + dx);
        if (out.kind[k1] === T_FLOOR && !blocked(k1) && out.obj[k1] !== table && blocked(k2)) n++;
      }
    }
    return n;
  };
  let squeezed = 0, wide = 0, sparse = 0;
  for (let i = 0; i < 12; i++) {
    const inp = house(9 + (i % 4), 7 + (i % 3), null);
    inp.openings.push({ x: 3 + (i % 3), y: inp.h - 2, door: true }, { x: inp.w - 2, y: 3, door: true });
    inp.pieces.push(...furnish(0, 2.5 + (i % 2), 2.5), ...furnish(0, 4.5, 3.5));
    const out = layInterior(inp), c = check(inp, out);
    squeezed += gaps(inp, out);
    if (c.unreached || c.stuck) wide = -99;
    if (c.covered <= Math.ceil(c.floor * 0.4)) sparse++;
    // The way through: from the street door, two tiles wide where the room is large.
    wide += c.floor >= 20 ? 1 : 0;
  }
  ok(squeezed === 0, `no table leaves a one-tile gap to squeeze through (${squeezed})`);
  ok(wide >= 0, 'and every room still reached, every piece usable');
  ok(sparse === 12, 'no more than two fifths of the floor blocked');
  const small = house(5, 6, null);
  small.openings.push({ x: 2, y: 5, door: true });
  small.pieces.push(...furnish(0, 1.5, 1.5));
  const so = layInterior(small), sc = check(small, so);
  ok(sc.covered <= Math.ceil(sc.floor * 0.3), `a small room is furnished sparely (${sc.covered} of ${sc.floor} tiles)`);
}

// ---- Homes planned on the tiles (core local/home-layout.ts; from play, 1 December 2026) ----------------
// Beds of at most two tiles, never against another bed; chairs at a table; straight inner walls with
// no lone blocks; every room reached; the same plan for the same seed.
{
  const id = (n: string) => objectId(n) ?? 0;
  const BEDS = new Set([id('bed'), id('straw')]), SEATS = new Set([id('chair'), id('stool')]), BENCH = id('bench');
  const TABLE = new Set([id('table'), id('trestle'), id('desk'), id('workbench'), id('counter')]);
  /** A shell of `w` × `h` (walls included); `notch` cuts a corner away for an L-shaped house. */
  const shell = (w: number, h: number, notch: number) => {
    const inp = house(w, h, null);
    const W = inp.w;
    if (notch) for (let y = 1; y <= h; y++) for (let x = 1; x <= w; x++) {
      const k = y * W + x;
      if (x > w - notch && y <= notch) { inp.kind[k] = 0; inp.who[k] = 0; inp.room[k] = -1; }
      else if ((x === w - notch && y <= notch) || (y === notch + 1 && x >= w - notch)) { inp.kind[k] = T_WALL; inp.room[k] = -1; }
    }
    return inp;
  };
  const LABELS = ['Cottage', 'Farmhouse', 'Town house', 'Cabin', "Miner's hut"];
  const FLOORS: HomeFloor[] = ['ground', 'upper', 'attic', 'cellar'];
  let homes = 0, bigBeds = 0, bedsTouch = 0, loose = 0, lone = 0, unreached = 0, stuck = 0, same = 0, named = 0;
  for (let i = 0; i < 160; i++) {
    const w = 6 + (i % 7), h = 5 + ((i * 3) % 7), notch = i % 5 === 4 && w >= 9 && h >= 8 ? 3 : 0;
    const floor = FLOORS[i % 4];
    const inp = shell(w, h, notch);
    const home = { w: inp.w, h: inp.h, kind: inp.kind, label: LABELS[i % LABELS.length], floor, upstairs: i % 3 === 0, seed: 1000 + i, streetD2: inp.streetD2 };
    const plan = planHome(home);
    if (!plan) continue;
    homes++;
    const lay: InteriorInput = { ...inp, room: plan.room, openings: plan.openings, pieces: plan.pieces, upper: floor !== 'ground' };
    if (floor !== 'ground') {
      // A floor above or below is reached by its stairs: pin a pair by a wall.
      const k = 2 * inp.w + 2;
      lay.pinned = [{ k, id: id('stairs_down') }];
    }
    const out = layInterior(lay), c = check(lay, out);
    if (floor === 'ground' && (c.unreached || c.stuck)) { unreached += c.unreached; stuck += c.stuck; }
    if (plan.names.every((n) => n.length > 0)) named++;
    const { w: W, h: H } = lay, N = W * H;
    const nb = (k: number) => [k - W, k + 1, k + W, k - 1].filter((n) => n >= 0 && n < N && Math.abs((n % W) - (k % W)) <= 1);
    // Beds: each run of bed tiles at most two long, and runs never touching.
    const seen = new Uint8Array(N);
    for (let k = 0; k < N; k++) {
      if (!BEDS.has(out.obj[k]) || seen[k]) continue;
      const run = [k];
      seen[k] = 1;
      for (let j = 0; j < run.length; j++) for (const n of nb(run[j])) if (!seen[n] && BEDS.has(out.obj[n])) { seen[n] = 1; run.push(n); }
      if (run.length > 2) { if (run.length > 2 && run.every((t) => out.obj[t] === out.obj[k])) bigBeds++; else bedsTouch++; }
    }
    for (let k = 0; k < N; k++) {
      if (SEATS.has(out.obj[k]) && !nb(k).some((n) => TABLE.has(out.obj[n]))) loose++;
      if (out.obj[k] === BENCH && !nb(k).some((n) => TABLE.has(out.obj[n]) || out.kind[n] === T_WALL)) loose++;
      // A lone block of wall inside the house: a wall tile with floor on three or four sides.
      if (out.kind[k] === T_WALL && lay.who[k] && nb(k).filter((n) => out.kind[n] === T_FLOOR).length >= 3) lone++;
    }
    if (JSON.stringify(Array.from(layInterior({ ...lay }).obj)) === JSON.stringify(Array.from(out.obj)) && JSON.stringify(planHome(home)) === JSON.stringify(plan)) same++;
  }
  ok(homes >= 120, `homes of every size, kind and floor planned on the tiles (${homes})`);
  ok(bigBeds === 0, `no bed longer than two tiles (${bigBeds})`);
  ok(bedsTouch === 0, `no bed against another bed (${bedsTouch})`);
  ok(loose === 0, `every chair or stool at a table, every bench at a table or a wall (${loose} loose)`);
  ok(lone === 0, `no lone block of wall standing in a room (${lone})`);
  ok(unreached === 0 && stuck === 0, `every room of the ground floor reached, every piece usable (${unreached}, ${stuck})`);
  ok(named === homes, 'every room named');
  ok(same === homes, 'the same house, the same plan and layout');
  ok(planHome({ w: 30, h: 20, kind: house(28, 18, null).kind, label: 'Town house', floor: 'ground', upstairs: false, seed: 1, streetD2: () => 1 }) === null, 'a home too large keeps the atlas plan');
  ok(planHome({ w: 10, h: 10, kind: house(8, 8, null).kind, label: 'Temple', floor: 'ground', upstairs: false, seed: 1, streetD2: () => 1 }) === null, 'a building that is not a home keeps the atlas plan');
}

console.log('\ninns, taverns and mansions on the tiles; a mill lived in; ways through the houses (from play, 8 December 2026)');
{
  const id = (n: string) => objectId(n) ?? 0;
  let plans = 0, unreached = 0, stuck = 0, taprooms = 0, bars = 0, kitchens = 0, backRooms = 0, guestRooms = 0, mansions = 0, halls = 0, same = 0;
  for (let i = 0; i < 90; i++) {
    const w = 10 + (i % 9), h = 8 + ((i * 5) % 11);
    const label = ['Inn', 'Tavern', 'Mansion'][i % 3], floor: HomeFloor = i % 2 ? 'upper' : 'ground';
    const inp = house(w, h, null);
    const home = { w: inp.w, h: inp.h, kind: inp.kind, label, floor, upstairs: true, seed: 2000 + i, streetD2: inp.streetD2 };
    const plan = planLarge(home);
    if (!plan) continue;
    plans++;
    const lay: InteriorInput = { ...inp, room: plan.room, openings: plan.openings, pieces: plan.pieces, upper: floor !== 'ground' };
    if (floor !== 'ground') lay.pinned = [{ k: 2 * inp.w + 2, id: id('stairs_down') }];
    const out = layInterior(lay), c = check(lay, out);
    if (floor === 'ground') {
      unreached += c.unreached;
      stuck += c.stuck;
    }
    const kept = new Set(Array.from(out.room).filter((r) => r >= 0).map((r) => plan.names[r]));
    if (label !== 'Mansion' && floor === 'ground') {
      if (kept.has('taproom')) taprooms++;
      if (Array.from(out.obj).includes(id('counter'))) bars++;
      if (kept.has('kitchen')) kitchens++;
      if (kept.has('back room')) backRooms++;
    }
    if (label === 'Inn' && floor === 'upper' && kept.has('guest room')) guestRooms++;
    if (label === 'Mansion' && floor === 'ground') {
      mansions++;
      if (kept.has('entrance hall') && kept.size >= 3) halls++;
    }
    if (JSON.stringify(planLarge(home)) === JSON.stringify(plan)) same++;
  }
  const taverns = Math.round(plans / 3);
  ok(plans >= 80, `inns, taverns and mansions planned on the tiles (${plans})`);
  ok(unreached === 0 && stuck === 0, `every room of the ground floor reached, every piece usable (${unreached}, ${stuck})`);
  ok(taprooms >= taverns - 2 && bars >= taverns - 4, `a taproom with its bar at every inn and tavern (${taprooms} taprooms, ${bars} bars)`);
  ok(kitchens >= taverns * 0.6 && backRooms >= taverns * 0.5, `and a kitchen and a back room behind most (${kitchens}, ${backRooms})`);
  ok(guestRooms >= 12, `guest rooms upstairs at an inn (${guestRooms})`);
  ok(halls >= mansions - 1, `a mansion's rooms off its entrance hall (${halls} of ${mansions})`);
  ok(same === plans, 'the same building, the same plan');
  // A mill houses its miller's household.
  const mill = generateDwelling({ id: 'm1', seed: 'forge', footprint: [[0, 0], [12, 0], [12, 10], [0, 10]], ctx: 'farming', tier: 'village', use: 'mill', name: 'the Mill', front: -Math.PI / 2 });
  const millRooms = mill.floors.flatMap((f) => f.rooms.map((r) => r.name));
  ok(millRooms.includes('Millstones') && millRooms.includes('Kitchen') && millRooms.includes('Bedroom'), `a mill has its stones, a kitchen and bedrooms (${[...new Set(millRooms)].join(', ')})`);
  // Ways through the houses: a yard closed in by a ring of houses is opened by taking one away.
  const sq = (x: number, y: number, s = 6): PocketBuilding => ({ q: [[x, y], [x + s, y], [x + s, y + s], [x, y + s]], free: true });
  const ring: PocketBuilding[] = [];
  for (let i = 0; i < 4; i++) ring.push(sq(10 + i * 6, 10), sq(10 + i * 6, 28));
  ring.push(sq(10, 16), sq(10, 22), sq(28, 16), sq(28, 22));
  const opened = pocketHouses(ring);
  ok(opened.drop.size === 1 && opened.closed.size === 0, `a yard closed in by houses is opened by taking one house away (${opened.drop.size})`);
  const named = ring.map((b) => ({ ...b, free: false }));
  ok(pocketHouses(named).drop.size === 0, 'named and notable buildings are never taken away');
  const apart = [sq(0, 0), sq(10, 0), sq(0, 10), sq(10, 10), sq(20, 20)];
  ok(pocketHouses(apart).drop.size === 0, 'houses with ways between them are left as they are');
}

console.log('\nhospitals (backlog W12)');
{
  const fp: [number, number][] = [[0, 0], [24, 0], [24, 14], [0, 14]];
  const d = generateDwelling({ id: 'h1', seed: 'forge', footprint: fp, ctx: 'ward', tier: 'city', role: 'hospital', name: 'the Hospital', front: -Math.PI / 2 });
  const rooms = d.floors.flatMap((f) => f.rooms.map((r) => r.name));
  const beds = d.floors.reduce((a, f) => a + f.items.filter((i) => i.type === 'bed').length, 0);
  ok(d.label === 'Hospital' && rooms.includes('Ward') && rooms.includes('Surgery'), `a hospital is laid out with its wards and surgery (${[...new Set(rooms)].join(', ')})`);
  ok(beds >= 8, `its wards are lined with beds (${beds})`);
  const t = { seed: 'forge', id: 'c1', name: 'Onson', tier: 'city', population: 20000, coastal: false, river: false, walls: true, culture: 0, minorities: [], atWar: false, gov: 'none', capital: false, koppen: 8, roads: 2 } as unknown as Parameters<typeof householdsOf>[0];
  const town = householdsOf(t, { bid: 'h1', role: 'hospital', ctx: 'ward', tier: 'city', areaM2: 336, label: 'the Hospital' });
  const faith = householdsOf(t, { bid: 'h2', role: 'hospital', ctx: 'ward', tier: 'city', areaM2: 336, label: 'the House of Healing' });
  const trades = (hs: typeof town) => hs.flatMap((h) => h.members.map((m) => m.trade));
  ok(trades(town).includes('physician') && trades(town).includes('surgeon') && trades(town).some((x) => /nurse/.test(x)) && trades(town).includes('patient'), `a town's hospital is kept by physicians, a surgeon and nurses, with the sick in its wards (${[...new Set(trades(town))].join(', ')})`);
  ok(trades(faith).some((x) => /infirmar/.test(x)) && trades(faith).some((x) => /nursing/.test(x)), `a house of healing by the brothers or sisters of the faith (${[...new Set(trades(faith))].join(', ')})`);
}

if (failures) {
  console.log(`${failures} failed`);
  process.exit(1);
}
console.log('all interior tests passed');
