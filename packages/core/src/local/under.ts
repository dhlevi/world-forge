/**
 * Caves, dungeons and delves on the local map (docs/design/navigation.md, step 11): their plans
 * (dungeons/kinds.ts on 5 ft squares, lairs/lair.ts in metres) laid on the tile grid as floors
 * below the land (local/chunk.ts, `layers`), at their true places under their entrances.
 *
 * - **Depth.** A place below the land lies under the lowest ground over it, two levels down
 *   (three under a town, clear of the cellars); its lower levels follow a level apart. The way in
 *   from the surface (a cave mouth, a dungeon's stair, a sewer grate, a well's shaft) drops
 *   straight down to it, however deep: a way down always meets the way up at the same tile.
 * - **Walls** are whole tiles: the rock (or masonry) next to any open square. A door on the edge
 *   between two squares stands on whichever of them has wall on both sides.
 * - **Above the land**, a tower is a building: its ground floor on the surface (its floor levelled,
 *   walls round, a door), its storeys and roof as floors above it, its cellar below. A ruin's
 *   ground is drawn on the surface as broken walls (in the wild); a prison's and a stronghold's are
 *   the buildings of their plans; their lower levels lie below.
 * - **Delves** are laid out whole: the gate halls behind the great gate, a great avenue running
 *   east from them with the districts along it, north and south, each joined to it by a tunnel at
 *   the same depth, and the deeps a level below the first forge district.
 * - The Underworld (the caverns deep caves lead down to) is laid out by local/deep.ts: the ways
 *   into it here (a deep cave's last stair, a delve's deep road) lead to its travel map.
 *
 * Pure and deterministic: a place is laid out from its site and the land's height alone, so every
 * chunk that holds a part of it agrees.
 */
import { isSpring, type Wonder, wonderOf } from '../lairs/wonders';
import { type DLevel, type Dungeon, type DungeonKind, type DungeonSite, CHANNEL, FLOOR, GROUND, PIT, RUBBLE, VOID, WATER } from '../dungeons/core';
import { dungeon } from '../dungeons/kinds';
import { lairMap } from '../lairs/lair';
import { inLoops, type LairSite, type LairMap } from '../lairs/base';
import type { Roof } from './roofs';
import type { KeyNote } from '../keys/flavour';
import { isWay, layHazards, openFloor } from '../keys/hazards';
import { STREAM_REACH, streamBeyond } from './grove-stream';
import { G, GROUND_TILES, O, OBJECT_TILES } from './tiles';
import { DMath } from '../dmath';

/** Metres in a level (as local/chunk.ts: the land's height and floors go up in these). */
const LEVEL_M = 3;
const TILE = 1.5;

/** One level of a place, on its own box of tiles (absolute), at a level. */
export interface PlacedLevel {
  z: number;
  x0: number;
  y0: number;
  w: number;
  h: number;
  /** Ground tile per tile (0: nothing of this place), object, and area label (index into `areas`, -1 none). */
  ground: Uint8Array;
  object: Uint8Array;
  area: Int16Array;
  areas: string[];
  /** The numbered places of the level (absolute tiles), with what the key says is there. */
  rooms?: PlacedRoom[];
  /** What kind of place this level is, where it differs from its plan's (a cave's cavern of the Underworld: 'deep'). */
  kind?: string;
}

/**
 * A numbered place of a level, on absolute tiles: its box, its name, and the key's notes on it
 * (creatures, traps and hazards, treasure; keys/flavour.ts), for the game to people and stock.
 */
export interface PlacedRoom {
  n: number;
  x: number;
  y: number;
  w: number;
  h: number;
  name: string;
  notes: KeyNote[];
}

/** A change to the land's surface: a way in, or a tower's ground floor. */
export interface SurfaceEdit {
  x: number;
  y: number;
  ground?: number;
  object?: number;
  /** The tile's height (m): a tower stands on a level floor. */
  elevM?: number;
  area?: string;
  /** Laid on wild ground only: not on a road, a field or a house (a grove's stream, beyond the grove). */
  wild?: boolean;
}

export interface UnderPlan {
  id: string;
  /** What it is: a dungeon's kind, or 'cave'. */
  kind: string;
  levels: PlacedLevel[];
  surface: SurfaceEdit[];
  /** A tower's roof, as the buildings' (local/roofs.ts). */
  roof: Roof | null;
  /** A grove's numbered places, on the surface (absolute tiles), and its name. */
  surfaceRooms?: PlacedRoom[];
  title?: string;
  /** At the heart of a cursed land, or itself cursed (its site's tags). */
  cursed?: boolean;
  /** Its curse's kind (nature/curses.ts), and the land's index if it is the land's heart (site tags `curse:` and `heart:`). */
  curse?: string;
  heart?: number;
  /**
   * Its ways into the deep (docs/design/underworld.md, U2): stairs, shafts and mouths that lead to
   * the travel map of the deep, not to a level of the plan. Where each leads: a cavern (`node`), or
   * a way in from the surface (`entrance`, gen/underworld.ts).
   */
  deepWays?: DeepWayTile[];
  /** A cavern's or a tunnel's: where one coming to it by the travel map of the deep is set down. */
  landing?: { x: number; y: number; z: number };
  /** An endless dungeon's (D5): the depth of its first level laid (from 1). */
  depth0?: number;
}

/** A way into the deep on the local map: its tile and level (null: the surface), and where it leads. */
export interface DeepWayTile {
  x: number;
  y: number;
  z: number | null;
  node?: number;
  entrance?: number;
  name: string;
}

/** A cursed site's curse and heart, from its tags (towns/manager.ts). */
export function curseTags(tags: readonly string[]): { cursed?: true; curse?: string; heart?: number } {
  if (!tags.includes('cursed')) return {};
  const c = tags.find((t) => t.startsWith('curse:'))?.slice(6), h = tags.find((t) => t.startsWith('heart:'))?.slice(6);
  return { cursed: true, ...(c ? { curse: c } : {}), ...(h !== undefined ? { heart: Number(h) } : {}) };
}

/** What the land tells the plans. */
export interface UnderLand {
  /** The lowest level (LEVEL_M steps) of the ground over a box of tiles (inclusive). */
  lowest(x0: number, y0: number, x1: number, y1: number): number;
  /** The ground's height (m) at a tile. */
  heightAt(x: number, y: number): number;
  /** How far (tiles) the nearest river's bank, or a lake or the sea, is from a tile (0: in it), within `max` of it; null if there is none. */
  toRiver?(x: number, y: number, max: number): number | null;
}

/** How each kind is built: its floor, its walls, its way in from the surface. */
interface Style {
  floor: string;
  wall: string;
  entrance: string;
  /** Lived in and lit: torches in sconces along the walls. */
  lit?: boolean;
}
const STYLE: Record<DungeonKind, Style> = {
  crypt: { floor: 'floor_flags', wall: 'wall_stone', entrance: 'dungeon_entrance' },
  catacomb: { floor: 'floor_flags', wall: 'wall_stone', entrance: 'dungeon_entrance' },
  mine: { floor: 'cave_floor', wall: 'rock_wall', entrance: 'mine_entrance' },
  sewer: { floor: 'floor_flags', wall: 'wall_brick', entrance: 'grate' },
  well: { floor: 'cave_floor', wall: 'rock_wall', entrance: 'well' },
  ruin: { floor: 'floor_flags', wall: 'wall_stone', entrance: 'dungeon_entrance' },
  tower: { floor: 'floor_flags', wall: 'wall_stone', entrance: 'dungeon_entrance' },
  prison: { floor: 'floor_flags', wall: 'wall_stone', entrance: 'stairs_down', lit: true },
  hold: { floor: 'floor_flags', wall: 'wall_stone', entrance: 'stairs_down', lit: true },
  delve: { floor: 'floor_flags', wall: 'wall_stone', entrance: 'stairs_down', lit: true },
  // (A labyrinth is dark: those who go in carry their own light. D3.)
  labyrinth: { floor: 'floor_flags', wall: 'wall_stone', entrance: 'stairs_down' },
  endless: { floor: 'floor_flags', wall: 'wall_stone', entrance: 'dungeon_entrance' },
};
/**
 * The way into the Underworld at the bottom of a great city's deeps (D1) or a great ruin's (D2): a
 * stair down in the last level's 'deeps-way' cavern, `entrance` -2 until the chunk names the cavern
 * of the deep it leads to (local/chunk.ts). `skip`: the plan's levels before the first rastered one.
 */
function deepWay(d: Dungeon, out: UnderPlan, skip: number): void {
  const li = d.levels.length - 1, way = d.levels[li]?.rooms.find((r) => r.tags.includes('deeps-way'));
  const pl = out.levels[li - skip];
  if (!way || !pl) return;
  const x = Math.floor(way.lx), y = Math.floor(way.ly), k = (y + 1) * pl.w + x + 1;
  pl.object[k] = O('stairs_down');
  if (!pl.ground[k]) pl.ground[k] = G(ROCK.floor);
  out.deepWays = [{ x: pl.x0 + x + 1, y: pl.y0 + y + 1, z: pl.z, entrance: -2, name: 'the deep' }];
}

/**
 * An endless dungeon (D5: dungeons/kinds.ts, `endlessLevels`): its levels from the one tagged
 * `from:N` (the first rastered: the wanderer's depth less two) down, one level apart, the first
 * under its way in at a depth fixed for the place (not by the levels' size, which changes from one
 * making to the next). Each level is marked as the kind of place it was made as (for what lives in
 * it), and the plan with the depth of its first level (`depth0`, from 1).
 */
function planEndless(site: DungeonSite, d: Dungeon, ent: [number, number], land: UnderLand, out: UnderPlan, title: string): UnderPlan | null {
  const from = Math.max(0, Number(site.tags.find((t) => t.startsWith('from:'))?.slice(5) ?? 0));
  const L0 = d.levels[0], up = L0.links.find((l) => l.dir === 'up' && l.to < 0);
  // (The way in comes down in the middle of the room of the first level farthest from its way down.)
  const down = L0.links.find((l) => l.dir === 'down');
  const far = (r: { x: number; y: number; w: number; h: number }) => (down ? DMath.hypot2(r.x + r.w / 2 - down.x, r.y + r.h / 2 - down.y) : 0);
  const first = [...L0.rooms].filter((r) => r.n && !r.tags.some((t) => t.startsWith('down:'))).sort((a, b) => far(b) - far(a))[0];
  let anchor: [number, number] = up ? [up.x, up.y] : first ? [Math.floor(first.x + first.w / 2), Math.floor(first.y + first.h / 2)] : [Math.floor(L0.W / 2), Math.floor(L0.H / 2)];
  // (On open floor, and never on the way down: else the open floor farthest from it.)
  if (!up && (L0.t[anchor[1] * L0.W + anchor[0]] !== FLOOR || (down && Math.abs(anchor[0] - down.x) + Math.abs(anchor[1] - down.y) < 3))) {
    let best = -1;
    for (let y = 0; y < L0.H; y++) for (let x = 0; x < L0.W; x++) {
      if (L0.t[y * L0.W + x] !== FLOOR) continue;
      const d = down ? DMath.hypot2(x - down.x, y - down.y) : 0;
      if (d > best) {
        best = d;
        anchor = [x, y];
      }
    }
  }
  const z0 = endlessTop(land, ent);
  out.depth0 = from + 1;
  out.levels = d.levels.slice(from).map((L, i) => {
    const k = from + i, kind = L.natural === 'warren' ? 'warren' : L.source === 'cave' ? 'deeps' : L.source === 'mine' ? 'mine' : L.source === 'ruin' ? 'ruin' : 'crypt';
    return { ...place(rasterDLevel(L, L.natural || L.source === 'cave' || L.source === 'mine' ? ROCK : STYLE.endless, title), anchor[0], anchor[1], ent[0], ent[1], z0 - k), kind };
  });
  // The way in from the surface, over the first level.
  if (from === 0) {
    const top = out.levels[0];
    putWay(top, ent[0], ent[1], 'stairs_up', G(STYLE.endless.floor));
  }
  out.surface.push({ x: ent[0], y: ent[1], object: O('dungeon_entrance'), area: title });
  return out;
}

/** The level of an endless dungeon's first level: below the lowest ground about its way in, fixed for the place. */
export function endlessTop(land: UnderLand, ent: [number, number]): number {
  return land.lowest(ent[0] - 50, ent[1] - 50, ent[0] + 50, ent[1] + 50) - 3;
}

/** The deeps and the rough cellars below a ruin are rock. */
const ROCK: Style = { floor: 'cave_floor', wall: 'rock_wall', entrance: 'dungeon_entrance' };

/** The plan's props, as object tiles (none: left out). */
const PROP_TILE: Record<string, string> = {
  sarcophagus: 'tomb', pillar: 'pillar', altar: 'altar', statue: 'statue', chest: 'chest', barrel: 'barrel', crate: 'crate', bones: 'bones',
  bed: 'bed', table: 'table', well: 'well', tree: 'bush', bush: 'bush', brazier: 'brazier', throne: 'throne', bookcase: 'bookcase', cart: 'cart',
  support: 'support', ore: 'ore', rubble: 'rubble', urn: 'urn', skull: 'bones',
  fire: 'campfire', tent: 'tent', crystal: 'crystal', glowcap: 'glowcap',
};
/** Doors by kind (an arch is an opening). */
const DOOR_TILE: Record<string, string> = { door: 'door', locked: 'door_locked', secret: 'door_secret', portcullis: 'portcullis', bars: 'bars' };

const lower = (s: string) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/** A level of a dungeon on tiles (cells are tiles), with a tile of margin all round for its walls. */
export interface Raster {
  w: number;
  h: number;
  ground: Uint8Array;
  object: Uint8Array;
  area: Int16Array;
  areas: string[];
  /** The numbered places, in the raster's squares (tile (x + 1, y + 1) of its box). */
  rooms?: PlacedRoom[];
}

/** Doors of every kind, and pieces that can be walked over (bones, rubble, pit props). */
const DOOR_IDS = new Set(['door', 'door_open', 'door_locked', 'door_secret', 'portcullis', 'portcullis_up', 'bars', 'bars_open'].map((n) => O(n)));
const PASS_IDS = new Set(['rubble', 'bones', 'support', 'stones', 'stairs_up', 'stairs_down', 'ladder_up', 'ladder_down', 'stairs_spiral'].map((n) => O(n)));
/** A piece of furniture or a prop that stands in the way (not a wall, a door, or what can be walked over). */
const blockingPiece = (o: number | undefined) => !!o && !WALLS.has(o) && !DOOR_IDS.has(o) && !PASS_IDS.has(o) && !(OBJECT_TILES[o]?.pass);

/**
 * Makes every open tile of a level reachable from one tile (its first way in): a piece standing
 * between what is reached and what is not is taken away; failing that, a passage is cut through
 * the rock from what is reached to the nearest open tile that is not, walled on either side.
 */
function joinUp(ground: Uint8Array, object: Uint8Array, w: number, h: number, seed: number, floor: number, wall: number): void {
  const N = w * h;
  const nbs = (k: number) => {
    const x = k % w, out: number[] = [];
    if (x + 1 < w) out.push(k + 1);
    if (x > 0) out.push(k - 1);
    if (k + w < N) out.push(k + w);
    if (k - w >= 0) out.push(k - w);
    return out;
  };
  const free = (k: number) => ground[k] > 0 && !WALLS.has(object[k]) && !blockingPiece(object[k]);
  if (seed < 0 || seed >= N || !ground[seed]) return;
  if (!free(seed)) object[seed] = 0;
  for (let guard = 0; guard < 600; guard++) {
    const seen = new Uint8Array(N), st = [seed];
    seen[seed] = 1;
    while (st.length) {
      const k = st.pop()!;
      for (const n of nbs(k)) if (!seen[n] && free(n)) {
        seen[n] = 1;
        st.push(n);
      }
    }
    let lost = false;
    for (let k = 0; k < N && !lost; k++) if (free(k) && !seen[k]) lost = true;
    if (!lost) return;
    // A piece between what is reached and what is not.
    let cut = -1;
    for (let k = 0; k < N && cut < 0; k++) {
      if (!blockingPiece(object[k]) || !ground[k]) continue;
      const ns = nbs(k);
      if (ns.some((n) => seen[n]) && ns.some((n) => free(n) && !seen[n])) cut = k;
    }
    if (cut >= 0) {
      object[cut] = 0;
      continue;
    }
    // A passage through the rock to the nearest open tile not reached (inside the box's margin).
    const prev = new Int32Array(N).fill(-2), q: number[] = [];
    for (let k = 0; k < N; k++) if (seen[k]) {
      prev[k] = -1;
      q.push(k);
    }
    let end = -1;
    for (let qi = 0; qi < q.length && end < 0; qi++) {
      for (const n of nbs(q[qi])) {
        if (prev[n] !== -2) continue;
        const x = n % w, y = Math.floor(n / w);
        if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
        prev[n] = q[qi];
        if (free(n)) {
          end = n;
          break;
        }
        q.push(n);
      }
    }
    if (end < 0) return;
    const path: number[] = [];
    for (let k = prev[end]; k >= 0 && !seen[k]; k = prev[k]) path.push(k);
    for (const k of path) {
      ground[k] = ground[k] || floor;
      object[k] = 0;
    }
    for (const k of path) {
      const x = k % w, y = Math.floor(k / w);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const n = yy * w + xx;
        if (!ground[n]) {
          ground[n] = floor;
          object[n] = wall;
        }
      }
    }
  }
}

/** Ways up. */
const UPS = new Set(['stairs_up', 'ladder_up', 'stairs_spiral'].map((n) => O(n)));
/** Whether an object is a wall (of masonry or rock). */
const WALLS = new Set(['wall_stone', 'wall_brick', 'rock_wall', 'ruin_wall', 'wall_torch'].map((n) => O(n)));

/**
 * A dungeon level on tiles: its open squares as floor (water, rubble and pits as they are), wall
 * next to every open square, partitions and doors, the props, and the ways up and down.
 */
function rasterDLevel(L: DLevel, style: Style, title: string): Raster {
  const w = L.W + 2, h = L.H + 2, N = w * h;
  const ground = new Uint8Array(N), object = new Uint8Array(N), area = new Int16Array(N).fill(-1);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= L.W || y >= L.H ? VOID : L.t[y * L.W + x]);
  const ix = (x: number, y: number) => (y + 1) * w + x + 1;
  const floor = G(style.floor), wall = O(style.wall);
  const isOpen = (v: number) => v !== VOID;
  for (let y = -1; y <= L.H; y++) for (let x = -1; x <= L.W; x++) {
    const v = at(x, y), k = ix(x, y);
    if (L.outdoor && v === GROUND) continue;
    if (isOpen(v)) {
      ground[k] = v === WATER || v === CHANNEL ? G('water_shallow') : v === GROUND ? G('dirt') : floor;
      if (v === RUBBLE) object[k] = O('rubble');
      if (v === PIT) object[k] = O('pit');
      continue;
    }
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1 && !near; dx++) {
      const u = at(x + dx, y + dy);
      if (isOpen(u) && !(L.outdoor && u === GROUND)) near = true;
    }
    if (near) {
      ground[k] = floor;
      object[k] = wall;
    }
  }
  // Partitions (a tower's inner walls): the squares along the line, east of a north-south line
  // and south of an east-west one.
  for (const [x0, y0, x1, y1] of L.walls) {
    if (Math.abs(x0 - x1) < 1e-6) {
      const g = Math.round(x0);
      for (let y = Math.floor(Math.min(y0, y1)); y < Math.ceil(Math.max(y0, y1)); y++) if (ground[ix(g, y)] && !object[ix(g, y)]) object[ix(g, y)] = wall;
    } else if (Math.abs(y0 - y1) < 1e-6) {
      const g = Math.round(y0);
      for (let x = Math.floor(Math.min(x0, x1)); x < Math.ceil(Math.max(x0, x1)); x++) if (ground[ix(x, g)] && !object[ix(x, g)]) object[ix(x, g)] = wall;
    }
  }
  const blocks = (x: number, y: number) => !ground[ix(x, y)] || WALLS.has(object[ix(x, y)]) || x < -1 || y < -1 || x > L.W || y > L.H;
  // Doors: on the square of the two beside the edge that has wall on both sides.
  for (const d of L.doors) {
    const a: [number, number] = [d.x, d.y], b: [number, number] = d.vertical ? [d.x - 1, d.y] : [d.x, d.y - 1];
    const frame = ([x, y]: [number, number]) => ground[ix(x, y)] > 0 && (d.vertical ? blocks(x, y - 1) && blocks(x, y + 1) : blocks(x - 1, y) && blocks(x + 1, y));
    const c = frame(a) ? a : frame(b) ? b : WALLS.has(object[ix(a[0], a[1])]) ? a : b;
    const k = ix(c[0], c[1]);
    if (!ground[k]) continue;
    object[k] = d.kind === 'arch' ? 0 : O(DOOR_TILE[d.kind] ?? 'door');
  }
  // Props, one tile each, on open floor.
  for (const p of L.props) {
    const name = PROP_TILE[p.kind];
    const x = Math.floor(p.x), y = Math.floor(p.y), k = ix(x, y);
    if (!name || ground[k] !== floor || object[k]) continue;
    object[k] = O(name);
  }
  // The ways up and down (a spiral stair goes both ways).
  for (const l of L.links) {
    if (l.style === 'passage') continue;
    const k = ix(l.x, l.y);
    if (!ground[k] || ground[k] === G('water_shallow')) ground[k] = floor;
    object[k] = l.style === 'spiral' ? O('stairs_spiral') : l.style === 'ladder' || l.style === 'shaft' ? O(l.dir === 'up' ? 'ladder_up' : 'ladder_down') : O(l.dir === 'up' ? 'stairs_up' : 'stairs_down');
  }
  // Nothing that blocks the way just inside a door; every open tile reached from the level's first
  // way (joinUp).
  for (let k = 0; k < N; k++) if (DOOR_IDS.has(object[k])) for (const d of [1, -1, w, -w]) if (blockingPiece(object[k + d])) object[k + d] = 0;
  const first = L.links[0] ?? L.entrances[0];
  if (first) joinUp(ground, object, w, h, ix(Math.max(0, Math.min(L.W - 1, Math.floor(first.x))), Math.max(0, Math.min(L.H - 1, Math.floor(first.y)))), floor, wall);
  // A lived-in place is lit: a torch in a sconce every few paces along its walls.
  if (style.lit) {
    const torch = O('wall_torch');
    for (let y = -1; y <= L.H; y++) for (let x = -1; x <= L.W; x++) {
      const k = ix(x, y);
      if (object[k] !== wall || ((x * 3 + y * 5) % 9 + 9) % 9 !== 0) continue;
      // On a straight run of wall, facing a floor (not in a corner, not beside a door).
      const side = (dx: number, dy: number) => x + dx >= -1 && y + dy >= -1 && x + dx <= L.W && y + dy <= L.H ? object[ix(x + dx, y + dy)] : 0;
      const faces = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const q = ix(x + dx, y + dy); return x + dx >= -1 && y + dy >= -1 && x + dx <= L.W && y + dy <= L.H && ground[q] === floor && !object[q]; });
      const straight = (side(1, 0) === wall && side(-1, 0) === wall) || (side(0, 1) === wall && side(0, -1) === wall);
      if (faces && straight) object[k] = torch;
    }
  }
  // Areas: the numbered rooms (and the unnumbered spaces) by name, the rest the level's.
  const areas = [`${title}, ${lower(L.name)}`];
  for (let y = -1; y <= L.H; y++) for (let x = -1; x <= L.W; x++) if (ground[ix(x, y)]) area[ix(x, y)] = 0;
  for (const r of L.rooms) {
    if (!r.name) continue;
    const ai = areas.push(`${title}: ${lower(r.name)}`) - 1;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (ground[ix(x, y)] && !WALLS.has(object[ix(x, y)])) area[ix(x, y)] = ai;
  }
  const rooms: PlacedRoom[] = L.rooms.filter((r) => r.n > 0).map((r) => ({ n: r.n, x: r.x, y: r.y, w: r.w, h: r.h, name: r.name, notes: r.notes ?? [] }));
  return { w, h, ground, object, area, areas, rooms };
}

/** A raster set at a place: its square (cx, cy) on the tile (tx, ty), at level z. */
export function place(r: Raster, cx: number, cy: number, tx: number, ty: number, z: number): PlacedLevel {
  // The raster's square (cx, cy) is tile (cx + 1, cy + 1) of its box.
  const x0 = tx - cx - 1, y0 = ty - cy - 1;
  return { z, x0, y0, w: r.w, h: r.h, ground: r.ground, object: r.object, area: r.area, areas: r.areas, ...(r.rooms ? { rooms: r.rooms.map((q) => ({ ...q, x: x0 + q.x + 1, y: y0 + q.y + 1 })) } : {}) };
}

/** The box (tiles) a set of placed levels covers. */
function boxOf(levels: PlacedLevel[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of levels) {
    x0 = Math.min(x0, l.x0);
    y0 = Math.min(y0, l.y0);
    x1 = Math.max(x1, l.x0 + l.w - 1);
    y1 = Math.max(y1, l.y0 + l.h - 1);
  }
  return [x0, y0, x1, y1];
}

/** Sets a placed level's tile (absolute) to a way up or down on its floor. */
function putWay(l: PlacedLevel, x: number, y: number, obj: string, floor: number): void {
  const i = x - l.x0, j = y - l.y0;
  if (i < 0 || j < 0 || i >= l.w || j >= l.h) return;
  const k = j * l.w + i;
  if (!l.ground[k] || l.ground[k] === G('water_shallow')) l.ground[k] = floor;
  l.object[k] = O(obj);
  if (l.area[k] < 0) l.area[k] = 0;
  // Its neighbours open, so that it can be stepped off (a way in at a level's very edge).
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const ii = i + dx, jj = j + dy;
    if (ii < 0 || jj < 0 || ii >= l.w || jj >= l.h) continue;
    const q = jj * l.w + ii;
    if (l.ground[q] && !WALLS.has(l.object[q])) return;
  }
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const ii = i + dx, jj = j + dy;
    if (ii < 0 || jj < 0 || ii >= l.w || jj >= l.h) continue;
    const q = jj * l.w + ii;
    if (l.ground[q] && WALLS.has(l.object[q])) {
      l.object[q] = 0;
      return;
    }
  }
}

/**
 * Lays out a dungeon whose way in is at tile `ent` (and, for sewers, more ways in at its other
 * grates). `town`: under a town (deeper, clear of the cellars).
 */
export function planDungeon(site: DungeonSite, ent: [number, number], town: boolean, land: UnderLand): UnderPlan | null {
  const d = dungeon(site);
  if (!d.levels.length) return null;
  const style = STYLE[site.kind];
  const title = site.en ?? site.name;
  const out: UnderPlan = { id: site.id, kind: site.kind, levels: [], surface: [], roof: null, ...curseTags(site.tags) };
  const below = town ? 3 : 2;
  switch (site.kind) {
    case 'tower': return planTower(d, ent, land, style, title);
    case 'delve': return planDelve(d, ent, land, title);
    case 'endless': return planEndless(site, d, ent, land, out, title);
    case 'ruin': case 'prison': case 'hold': {
      // The first level is on the ground (the ruin, the prison's yard, the stronghold's court);
      // the rest lie below, under its way down.
      const L0 = d.levels[0], down = L0.links.find((l) => l.dir === 'down');
      if (!down || d.levels.length < 2) return null;
      const rs = d.levels.slice(1).map((L) => rasterDLevel(L, site.kind === 'ruin' ? ROCK : style, title));
      const probe = rs.map((r, i) => place(r, down.x, down.y, ent[0], ent[1], -i));
      const z0 = land.lowest(...boxOf(probe)) - below;
      out.levels = rs.map((r, i) => ({ ...place(r, down.x, down.y, ent[0], ent[1], z0 - i), ...(d.levels[i + 1].natural ? { kind: d.levels[i + 1].natural } : {}) }));
      deepWay(d, out, 1);
      // The first level's way up (from its link to the ground level) is under the way in.
      const top = out.levels[0], k0 = (ent[1] - top.y0) * top.w + ent[0] - top.x0;
      if (!UPS.has(top.object[k0])) putWay(top, ent[0], ent[1], 'stairs_up', G(site.kind === 'ruin' ? ROCK.floor : style.floor));
      out.surface.push({ x: ent[0], y: ent[1], object: O(site.kind === 'ruin' ? 'dungeon_entrance' : 'stairs_down') });
      if (site.kind === 'ruin' && !site.village && !town) out.surface.push(...ruinSurface(L0, down.x, down.y, ent, title));
      return out;
    }
    default: {
      // Every level below the land: the first under its way in.
      const L0 = d.levels[0];
      let anchor: [number, number];
      if (site.kind === 'sewer') anchor = [Math.round(L0.W / 2), Math.round(L0.H / 2)];
      else {
        const up = L0.links.find((l) => l.dir === 'up' && l.to < 0);
        const e = L0.entrances[0];
        anchor = up ? [up.x, up.y] : e ? [Math.max(0, Math.min(L0.W - 1, Math.floor(e.x))), Math.max(0, Math.min(L0.H - 1, Math.floor(e.y)))] : [Math.floor(L0.W / 2), Math.floor(L0.H / 2)];
      }
      // (A sewer's warrens and its deeps are natural rock, and count as what they are for what lives in them.)
      const rs = d.levels.map((L) => rasterDLevel(L, L.natural ? ROCK : style, title));
      const probe = rs.map((r, i) => place(r, anchor[0], anchor[1], ent[0], ent[1], -i));
      const z0 = land.lowest(...boxOf(probe)) - below;
      out.levels = rs.map((r, i) => ({ ...place(r, anchor[0], anchor[1], ent[0], ent[1], z0 - i), ...(d.levels[i].natural ? { kind: d.levels[i].natural } : {}) }));
      // The way into the Underworld at the bottom of a great city's deeps (D1): a stair down in its last
      // cavern; the chunk names the cavern of the deep it leads to (local/chunk.ts).
      deepWay(d, out, 0);
      const top = out.levels[0], floor = G(style.floor);
      // The ways up to the surface: every ladder up to it (a sewer's grates), or the way in.
      const ups = L0.links.filter((l) => l.dir === 'up' && l.to < 0).map((l) => [l.x + ent[0] - anchor[0], l.y + ent[1] - anchor[1]] as [number, number]);
      if (!ups.length) ups.push(ent);
      for (const [x, y] of ups) {
        putWay(top, x, y, site.kind === 'sewer' || site.kind === 'well' ? 'ladder_up' : 'stairs_up', floor);
        out.surface.push({ x, y, object: O(style.entrance) });
      }
      return out;
    }
  }
}

/** What is laid on the surface, by tile: a second edit of a tile adds to the first. */
function surfaceEdits(): { edits: Map<string, SurfaceEdit>; set: (x: number, y: number, e: Omit<SurfaceEdit, 'x' | 'y'>) => void } {
  const edits = new Map<string, SurfaceEdit>();
  const set = (x: number, y: number, e: Omit<SurfaceEdit, 'x' | 'y'>) => {
    const k = `${x},${y}`, had = edits.get(k);
    edits.set(k, { ...(had ?? { x, y }), ...e });
  };
  return { edits, set };
}

/** A wild ruin's ground on the surface: its floors, broken walls round them, rubble. */
function ruinSurface(L: DLevel, ax: number, ay: number, ent: [number, number], title: string): SurfaceEdit[] {
  const out: SurfaceEdit[] = [];
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= L.W || y >= L.H ? VOID : L.t[y * L.W + x]);
  const ox = ent[0] - ax, oy = ent[1] - ay;
  // A small stream of chance from the place, for the gaps in the walls.
  let s = (L.W * 7919 + L.H * 104729 + ent[0] * 31 + ent[1] * 17) | 0;
  const rnd = () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) | 0;
    return ((s ^ (s >>> 13)) >>> 0) / 4294967296;
  };
  for (let y = -1; y <= L.H; y++) for (let x = -1; x <= L.W; x++) {
    if (x + ox === ent[0] && y + oy === ent[1]) continue;
    const v = at(x, y);
    if (v === FLOOR || v === RUBBLE) {
      out.push({ x: x + ox, y: y + oy, ground: G('flagstones'), object: v === RUBBLE || rnd() < 0.08 ? O('rubble') : 0, area: title });
      continue;
    }
    let near = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (at(x + dx, y + dy) === FLOOR || at(x + dx, y + dy) === RUBBLE) near = true;
    if (near && rnd() < 0.7) out.push({ x: x + ox, y: y + oy, object: O('ruin_wall') });
  }
  return out;
}

/** A tower: its ground floor on the surface, storeys and roof above, its cellar below. */
function planTower(d: Dungeon, ent: [number, number], land: UnderLand, style: Style, title: string): UnderPlan {
  const g = d.levels.findIndex((L) => L.name === 'Ground floor');
  const G0 = d.levels[g], c = Math.floor(G0.W / 2);
  const floorM = Math.round(land.heightAt(ent[0], ent[1]));
  const zg = Math.floor(floorM / LEVEL_M);
  const out: UnderPlan = { id: d.site.id, kind: d.site.kind, levels: [], surface: [], roof: null, ...curseTags(d.site.tags) };
  const rs = d.levels.map((L) => rasterDLevel(L, style, title));
  // The door: in the outer wall (a wall square with the open land on one side), the nearest to the
  // way in that leads straight to the floor within; where the wall is thick, a passage is cut through
  // it to the floor (a door on an inner partition, or into the thickness of the wall, leads nowhere).
  const e = G0.entrances[0], r0 = rs[g];
  if (e) {
    const W = r0.w, H = r0.h;
    const out = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H || !r0.ground[y * W + x];
    let best: number[] | null = null, bd = Infinity;
    for (let k = 0; k < W * H; k++) {
      if (!WALLS.has(r0.object[k])) continue;
      const x = k % W, y = Math.floor(k / W);
      for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        if (!out(x + dx, y + dy)) continue;
        // Inward from the open side: through the wall to the first open floor.
        const run = [k];
        let ix = x - dx, iy = y - dy, reached = false;
        for (let n = 0; n < 4 && !out(ix, iy); n++) {
          const q = iy * W + ix;
          if (!WALLS.has(r0.object[q])) {
            reached = !r0.object[q] || !!OBJECT_TILES[r0.object[q]]?.pass;
            break;
          }
          run.push(q);
          ix -= dx;
          iy -= dy;
        }
        if (!reached) continue;
        const cx = x - 1 + 0.5, cy = y - 1 + 0.5, dd = Math.sqrt((cx - e.x) * (cx - e.x) + (cy - e.y) * (cy - e.y)) + 4 * (run.length - 1);
        if (dd < bd) {
          bd = dd;
          best = run;
        }
      }
    }
    if (best) {
      r0.object[best[0]] = O('door');
      for (const q of best.slice(1)) r0.object[q] = 0;
    }
  }
  d.levels.forEach((L, k) => {
    const p = place(rs[k], c, c, ent[0], ent[1], zg + (g - k) * -1);
    // Levels are listed cellar first, then up from the ground floor (the roof last).
    p.z = zg + (k - g);
    if (k !== g) {
      out.levels.push(p);
      return;
    }
    // The ground floor on the surface, the floor levelled.
    for (let j = 0; j < p.h; j++) for (let i = 0; i < p.w; i++) {
      const q = j * p.w + i;
      if (!p.ground[q]) continue;
      out.surface.push({ x: p.x0 + i, y: p.y0 + j, ground: p.ground[q], object: p.object[q], elevM: floorM, area: p.area[q] >= 0 ? p.areas[p.area[q]] : title });
    }
  });
  // The roof, over the ground floor's tiles, at the roof's level (the battlements walked on).
  const p0 = place(r0, c, c, ent[0], ent[1], zg);
  const cover = new Uint8Array(p0.w * p0.h);
  for (let q = 0; q < cover.length; q++) cover[q] = p0.ground[q] ? 1 : 0;
  const storeys = d.levels.length - g - 1;
  out.roof = { id: d.site.id, x0: p0.x0, y0: p0.y0, w: p0.w, h: p0.h, cover, floorM, heightM: Math.max(1, storeys) * LEVEL_M, storeys, shape: 'flat', material: 'slate', ridge: 'ew' };
  return out;
}

/**
 * The rooms of a delve at work (docs/design/underworld.md, U4), laid on the tiles: a mushroom farm's
 * beds of dark soil with mushrooms in rows, a cistern's water within a walkway round its edge, a
 * pump station's wheel, and a magma forge's channel of magma down the middle with forges and anvils
 * along it.
 */
function dressDelve(r: Raster): Raster {
  const { w, ground, object } = r;
  const at = (x: number, y: number) => (y + 1) * w + x + 1;
  const floorIn = (k: number) => ground[k] !== 0 && !WALLS.has(object[k]) && object[k] !== O('door') && object[k] !== O('door_locked');
  for (const room of r.rooms ?? []) {
    const name = room.name.toLowerCase();
    const x0 = room.x, y0 = room.y, x1 = room.x + room.w - 1, y1 = room.y + room.h - 1;
    const inner = (x: number, y: number) => x > x0 && y > y0 && x < x1 && y < y1;
    if (name === 'mushroom farm') {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const k = at(x, y);
        if (!floorIn(k) || object[k]) continue;
        ground[k] = G('mycelium');
        if (inner(x, y) && (y - y0) % 2 === 1) object[k] = O('mushrooms');
      }
    } else if (name === 'cistern') {
      for (let y = y0 + 1; y < y1; y++) for (let x = x0 + 1; x < x1; x++) {
        const k = at(x, y);
        if (floorIn(k) && !object[k]) ground[k] = G('water_deep');
      }
    } else if (name === 'pump station') {
      const k = at(Math.floor((x0 + x1) / 2), Math.floor((y0 + y1) / 2));
      if (floorIn(k)) object[k] = O('millwheel');
    } else if (name === 'magma forge') {
      // The channel along the room's length, two tiles wide, a tile in from each end.
      const across = room.w >= room.h;
      const mid = across ? Math.floor((y0 + y1) / 2) : Math.floor((x0 + x1) / 2);
      const half = Math.floor(((across ? x0 + x1 : y0 + y1)) / 2);
      for (let t = (across ? x0 : y0) + 1; t < (across ? x1 : y1); t++) {
        for (const d of [0, 1]) {
          const k = across ? at(t, mid + d) : at(mid + d, t);
          if (floorIn(k)) {
            // A stone bridge across it in the middle.
            ground[k] = Math.abs(t - half) <= 1 ? G('bridge') : G('lava');
            object[k] = 0;
          }
        }
        // Forges and anvils along its banks, every few tiles.
        if ((t - (across ? x0 : y0)) % 4 === 2) for (const [d, o] of [[-1, 'forge'], [2, 'anvil']] as const) {
          const k = across ? at(t, mid + d) : at(mid + d, t);
          if (floorIn(k) && !object[k]) object[k] = O(o);
        }
      }
    }
  }
  return r;
}

/**
 * A delve laid out whole: the gate halls behind the gate (their way in at the gate), a great
 * avenue running east from them, the districts along it to the north and south, each joined to it
 * by a tunnel to the passage at its west end, all at one depth; the deeps a level below the first
 * forge district, under its way down.
 */
function planDelve(d: Dungeon, ent: [number, number], land: UnderLand, title: string): UnderPlan {
  const out: UnderPlan = { id: d.site.id, kind: d.site.kind, levels: [], surface: [], roof: null, ...curseTags(d.site.tags) };
  // Levels: the overview (not to scale, not laid out), the gate halls, the districts, the deeps.
  const gate = d.levels[1];
  if (!gate) return out;
  const districts = d.levels.slice(2).filter((L) => L.name !== 'The deeps');
  const deeps = d.levels.find((L) => L.name === 'The deeps');
  const style = STYLE.delve;
  const e = gate.entrances[0] ?? { x: 0, y: Math.floor(gate.H / 2) };
  const anchor: [number, number] = [Math.max(0, Math.floor(e.x)), Math.floor(e.y)];
  // Positions (tiles of each map's square 0, 0).
  const gx = ent[0] - anchor[0], gy = ent[1] - anchor[1];
  const ay = gy + Math.floor(gate.H / 2);
  const maxW = Math.max(0, ...districts.map((L) => L.W));
  const pos = districts.map((L, k) => {
    const col = Math.floor(k / 2), north = k % 2 === 0;
    const x = gx + gate.W + 6 + col * (maxW + 8);
    const y = north ? ay - 4 - L.H : ay + 5;
    return [x, y] as [number, number];
  });
  // The avenue and the tunnels, as a level of their own.
  const ax0 = gx + gate.W - 4, ax1 = Math.max(ax0 + 6, ...pos.map(([x]) => x - 2));
  let minX = ax0 - 2, maxX = ax1 + 2, minY = ay - 3, maxY = ay + 3;
  const tunnels: [number, number, number, number][] = [];
  districts.forEach((L, k) => {
    const pass = L.links.find((l) => l.style === 'passage');
    const py = pos[k][1] + (pass ? pass.y : Math.floor(L.H / 2)), px = pos[k][0] + (pass ? pass.x : 1);
    const tx = pos[k][0] - 3;
    tunnels.push([tx, ay, tx, py], [tx, py, px, py]);
    minY = Math.min(minY, py - 2);
    maxY = Math.max(maxY, py + 2);
    minX = Math.min(minX, tx - 2);
    maxX = Math.max(maxX, px + 2);
  });
  const W = maxX - minX + 1, H = maxY - minY + 1;
  const av: DLevel = { name: 'The great avenue', W, H, t: new Uint8Array(W * H), rooms: [], doors: [], props: [], links: [], entrances: [], outdoor: false, walls: [], rails: [] };
  const open = (x: number, y: number) => {
    const i = x - minX, j = y - minY;
    if (i >= 0 && j >= 0 && i < W && j < H) av.t[j * W + i] = FLOOR;
  };
  for (let x = ax0; x <= ax1; x++) for (let dy = -1; dy <= 1; dy++) open(x, ay + dy);
  for (let x = ax0 + 4; x < ax1; x += 6) for (const dy of [-2, 2]) av.props.push({ kind: 'statue', x: x - minX + 0.5, y: ay + dy - minY + 0.5 });
  for (const [x0, y0, x1, y1] of tunnels) {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) {
      open(x, y);
      if (x0 === x1) open(x + 1, y);
      else open(x, y + 1);
    }
  }
  const rGate = rasterDLevel(gate, style, title);
  const rAv = rasterDLevel(av, style, title);
  const rDs = districts.map((L) => dressDelve(rasterDLevel(L, style, title)));
  const probe = [place(rGate, 0, 0, gx, gy, 0), place(rAv, 0, 0, minX, minY, 0), ...rDs.map((r, k) => place(r, 0, 0, pos[k][0], pos[k][1], 0))];
  const z0 = land.lowest(...boxOf(probe)) - 3;
  // The maps first, the avenue and tunnels after (they open their way into the maps' ends).
  out.levels.push(place(rGate, 0, 0, gx, gy, z0), ...rDs.map((r, k) => place(r, 0, 0, pos[k][0], pos[k][1], z0)), place(rAv, 0, 0, minX, minY, z0));
  if (deeps) {
    const fk = districts.findIndex((L) => L.links.some((l) => l.dir === 'down' && l.style !== 'passage'));
    if (fk >= 0) {
      const dl = place(rasterDLevel(deeps, ROCK, title), 0, 0, pos[fk][0], pos[fk][1], z0 - 1);
      out.levels.push(dl);
      // The deep road down into the Underworld (docs/design/underworld.md, U2): a stair at the
      // deeps' far end from the way down to them (the delve's way into the deep, `entrance` -1 until
      // the chunk knows which it is).
      const up = deeps.links.find((l) => l.dir === 'up');
      const ux = up ? pos[fk][0] + Math.floor(up.x) + 1 : dl.x0, uy = up ? pos[fk][1] + Math.floor(up.y) + 1 : dl.y0;
      let best = -1, bd = -1;
      for (let j = 1; j < dl.h - 1; j++) for (let i = 1; i < dl.w - 1; i++) {
        const q = j * dl.w + i;
        if (!dl.ground[q] || dl.object[q] || GROUND_TILES[dl.ground[q]]?.water) continue;
        const d = Math.abs(dl.x0 + i - ux) + Math.abs(dl.y0 + j - uy);
        if (d > bd) {
          bd = d;
          best = q;
        }
      }
      if (best >= 0) {
        const x = dl.x0 + (best % dl.w), y = dl.y0 + Math.floor(best / dl.w);
        dl.object[best] = O('stairs_down');
        out.deepWays = [{ x, y, z: dl.z, entrance: -1, name: 'the deep road' }];
      }
    }
  }
  putWay(out.levels[0], ent[0], ent[1], 'stairs_up', G(style.floor));
  out.surface.push({ x: ent[0], y: ent[1], object: O('stairs_down') });
  return out;
}

/** A cave's (or a cavern's) level as tiles: its floor and water, rock walls round it, its ways, and its numbered places. */
type Pt2 = [number, number];
/** Distance from a point to a segment. */
function distSeg2(p: number[], a: number[], b: number[]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return DMath.hypot2(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

export function caveRaster(L: LairMap, first: number[] | undefined, mouths: number[][], ttl: string): Raster {
  const floor = G('cave_floor'), wall = O('rock_wall'), water = G('water_shallow');
  const tileOf = (p: number[]): [number, number] => [Math.floor(p[0] / TILE), Math.floor(p[1] / TILE)];
  const tw = Math.ceil(L.W / TILE) + 2, th = Math.ceil(L.H / TILE) + 2, N = tw * th;
  const ground = new Uint8Array(N), object = new Uint8Array(N), area = new Int16Array(N).fill(-1);
  const isOpen = (i: number, j: number) => i >= 0 && j >= 0 && i < tw - 2 && j < th - 2 && L.open([(i + 0.5) * TILE, (j + 0.5) * TILE]);
  const areas = [ttl];
  const roomArea = L.rooms.map((r) => (r.name ? areas.push(`${ttl}: ${lower(r.name)}`) - 1 : 0));
  for (let j = -1; j < th - 1; j++) for (let i = -1; i < tw - 1; i++) {
    const k = (j + 1) * tw + i + 1;
    if (isOpen(i, j)) {
      const p: [number, number] = [(i + 0.5) * TILE, (j + 0.5) * TILE];
      ground[k] = inLoops(L.water, p) ? water : floor;
      // The nearest numbered place within 8 m names the tile.
      let best = 0, bd = 64;
      L.rooms.forEach((r, q) => {
        const dd = (r.p[0] - p[0]) * (r.p[0] - p[0]) + (r.p[1] - p[1]) * (r.p[1] - p[1]);
        if (dd < bd) {
          bd = dd;
          best = roomArea[q];
        }
      });
      area[k] = best;
      continue;
    }
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1 && !near; dx++) if (isOpen(i + dx, j + dy)) near = true;
    if (near) {
      ground[k] = floor;
      object[k] = wall;
      area[k] = 0;
    }
  }
  const put = (p: number[], name: string, onlyFloor = true) => {
    const [i, j] = tileOf(p), k = (j + 1) * tw + i + 1;
    if (i < -1 || j < -1 || i >= tw - 1 || j >= th - 1) return;
    if (onlyFloor && (ground[k] !== floor || object[k])) return;
    object[k] = O(name);
  };
  for (const r of L.rocks) if (r.length) put([r.reduce((a, q) => a + q[0], 0) / r.length, r.reduce((a, q) => a + q[1], 0) / r.length], 'boulder');
  for (const dt of L.dots) put(dt.p, 'stones');
  // A great cave (D2): its river (deep in the middle of its stretches, with fords between), its
  // chasms (open air down to the cavern below), its crystal and its glowing fungus.
  if (L.site.tags.includes('great')) {
    const river = G('river'), riverDeep = G('river_deep'), air = G('air');
    if (L.river) {
      const pts = L.river.pts, w = L.river.w;
      for (let j = 0; j < th - 2; j++) for (let i = 0; i < tw - 2; i++) {
        const k = (j + 1) * tw + i + 1;
        if (ground[k] !== floor || object[k]) continue;
        const p: Pt2 = [(i + 0.5) * TILE, (j + 0.5) * TILE];
        let best = Infinity, along = 0, run = 0;
        for (let q = 1; q < pts.length; q++) {
          const d = distSeg2(p, pts[q - 1], pts[q]);
          if (d < best) {
            best = d;
            along = run;
          }
          run += DMath.hypot2(pts[q][0] - pts[q - 1][0], pts[q][1] - pts[q - 1][1]);
        }
        if (best > w / 2) continue;
        // A ford every 30 m or so: shallow across the whole stream.
        const ford = along % 30 < 6;
        ground[k] = !ford && best < w * 0.28 ? riverDeep : river;
      }
    }
    for (const c of L.chasms ?? []) for (let j = 0; j < th - 2; j++) for (let i = 0; i < tw - 2; i++) {
      const k = (j + 1) * tw + i + 1;
      if (ground[k] === floor && !object[k] && inLoops([c], [(i + 0.5) * TILE, (j + 0.5) * TILE])) ground[k] = air;
    }
    for (const c of L.crystals ?? []) if (c.length) put([c.reduce((a, q) => a + q[0], 0) / c.length, c.reduce((a, q) => a + q[1], 0) / c.length], 'crystal');
    for (const p of L.glow ?? []) put(p, 'glowcap');
  }
  for (const l of L.links ?? []) {
    const [i, j] = tileOf(l.p), k = (j + 1) * tw + i + 1;
    if (i < -1 || j < -1 || i >= tw - 1 || j >= th - 1) continue;
    if (!ground[k] || ground[k] === water) ground[k] = floor;
    object[k] = O(l.style === 'shaft' ? (l.dir === 'up' ? 'ladder_up' : 'ladder_down') : l.dir === 'up' ? 'stairs_up' : 'stairs_down');
  }
  // The way into the deep, down to the Underworld (its travel map: docs/design/underworld.md, U2).
  for (const gt of L.gotos ?? []) put(gt.p, 'stairs_down', false);
  // Its things: a fallen temple's altars and shrines, a well, the boats drawn up at a sea's landing.
  for (const t of L.things ?? []) {
    if (t.kind === 'altar') put(t.p, 'altar');
    else if (t.kind === 'shrine') put(t.p, 'totem');
    else if (t.kind === 'well') put(t.p, 'well');
    else if (t.kind === 'boat') put(t.p, 'boat');
  }
  // Every mouth and way (the first mouth on the entrance level, else the way down to it) joined
  // to the whole of the level: a mouth on the map's edge may end short of the caves.
  if (first) {
    const [i, j] = tileOf(first);
    const ci = Math.max(0, Math.min(tw - 3, i)), cj = Math.max(0, Math.min(th - 3, j)), k = (cj + 1) * tw + ci + 1;
    if (!ground[k] || object[k] === wall) {
      ground[k] = floor;
      object[k] = 0;
      area[k] = 0;
    }
    // Every other mouth's tile open too, so each joins the rest.
    for (const mp of mouths) {
      const [a, b] = tileOf(mp), q = (Math.max(0, Math.min(th - 3, b)) + 1) * tw + Math.max(0, Math.min(tw - 3, a)) + 1;
      if (!ground[q] || object[q] === wall) {
        ground[q] = floor;
        object[q] = 0;
        area[q] = 0;
      }
    }
    joinUp(ground, object, tw, th, k, floor, wall);
    for (let q = 0; q < ground.length; q++) if (ground[q] && area[q] < 0) area[q] = 0;
  }
  // The numbered places: a few paces about each one's point.
  const rooms: PlacedRoom[] = L.rooms.map((r) => {
    const [i, j] = tileOf(r.p);
    return { n: r.n, x: i - 2, y: j - 2, w: 5, h: 5, name: r.name, notes: r.notes ?? [] };
  });
  return { w: tw, h: th, ground, object, area, areas, rooms };
}

/**
 * Lays out a cave (lairs/lair.ts) whose mouth is at tile `ent`: every level below the land, the
 * first under the mouth; any other mouth opens on the surface above it. A deep cave's way down to
 * the Underworld is a stair down into the deep (its travel map: docs/design/underworld.md, U2),
 * a way of the deep to the cavern it names (`deepTo`).
 */
export function planCave(site: LairSite, ent: [number, number], land: UnderLand, deepTo?: { node: number; name: string }): UnderPlan | null {
  const m: LairMap = lairMap(site);
  const levels = m.levels?.length ? m.levels : [m];
  const title = site.en ?? site.name;
  const mouth = m.mouths[0]?.p ?? [m.W / 2, m.H / 2];
  const tileOf = (p: number[]): [number, number] => [Math.floor(p[0] / TILE), Math.floor(p[1] / TILE)];
  const [ax, ay] = tileOf(mouth);
  const floor = G('cave_floor');
  const rasterOf = (L: LairMap, ttl: string): Raster => caveRaster(L, L === levels[0] ? (m.mouths[0]?.p ?? [m.W / 2, m.H / 2]) : (L.links?.find((l) => l.dir === 'up')?.p ?? L.links?.[0]?.p), L === levels[0] ? m.mouths.map((mo) => mo.p) : [], ttl);
  const rs = levels.map((L) => rasterOf(L, title));
  const probe = rs.map((r, i) => place(r, ax, ay, ent[0], ent[1], -i));
  const z0 = land.lowest(...boxOf(probe)) - 2;
  const out: UnderPlan = { ...curseTags(site.tags), id: site.id, kind: 'cave', levels: rs.map((r, i) => place(r, ax, ay, ent[0], ent[1], z0 - i)), surface: [], roof: null };
  out.levels[0].areas[0] = title;
  m.mouths.forEach((mo, q) => {
    const [i, j] = tileOf(mo.p);
    const x = ent[0] + i - ax, y = ent[1] + j - ay;
    putWay(out.levels[0], x, y, 'stairs_up', floor);
    out.surface.push({ x, y, object: O('cave_mouth'), ...(q ? { area: title } : {}) });
  });
  if (!m.mouths.length) {
    putWay(out.levels[0], ent[0], ent[1], 'stairs_up', floor);
    out.surface.push({ x: ent[0], y: ent[1], object: O('cave_mouth') });
  }
  // The way down to the Underworld (a deep cave's last stair, lairs/lair.ts): a way into the deep,
  // to the cavern it names.
  const gi = levels.findIndex((L) => (L.gotos ?? []).length > 0);
  if (deepTo && gi >= 0) {
    const gt = levels[gi].gotos![0], lv = out.levels[gi];
    const [ti, tj] = tileOf(gt.p);
    out.deepWays = [{ x: lv.x0 + ti + 1, y: lv.y0 + tj + 1, z: lv.z, node: deepTo.node, name: deepTo.name }];
  }
  return out;
}

/**
 * The glowing fungus of a cavern of the deep (docs/design/underworld.md, U1): in a fungal forest
 * about one open tile in six, in clusters; in the great caverns, lakes, seas, chasms and abysses
 * along the damp foot of the walls; none in a burning rift (its lava gives light enough).
 */
export function glowDeep(pl: PlacedLevel, site: LairSite): void {
  const kind = site.deep?.kind ?? 'cavern';
  if (kind === 'rift') return;
  const glow = O('glowcap'), w = pl.w, h = pl.h;
  let st = 0;
  for (let i = 0; i < site.id.length; i++) st = (Math.imul(st, 31) + site.id.charCodeAt(i)) | 0;
  const rnd = () => {
    st = (st + 0x6d2b79f5) | 0;
    let t = Math.imul(st ^ (st >>> 15), 1 | st);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const open = (k: number) => pl.ground[k] !== 0 && pl.object[k] === 0 && !GROUND_TILES[pl.ground[k]]?.water;
  const wallBy = (x: number, y: number) => {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const i = x + dx, j = y + dy;
      if (i < 0 || j < 0 || i >= w || j >= h) return true;
      const q = j * w + i, o = pl.object[q];
      // Rock: the edge of the cavern (nothing of it there), or a wall.
      if (!pl.ground[q] || (o && !OBJECT_TILES[o].pass && /wall|rock/.test(OBJECT_TILES[o].name))) return true;
    }
    return false;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x;
    if (!open(k)) continue;
    const p = kind === 'fungal' ? 0.16 : wallBy(x, y) ? 0.04 : 0;
    if (p && rnd() < p) pl.object[k] = glow;
  }
}

/** Lays the hazards the places' keys tell of on their floors (keys/hazards.ts), once, as a plan is made. */
export function placeHazards(p: UnderPlan): void {
  const by = (at: (x: number, y: number) => number) => (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (isWay(at(x + dx, y + dy))) return true;
    return false;
  };
  for (const l of p.levels) {
    const k = (x: number, y: number) => (x < l.x0 || y < l.y0 || x >= l.x0 + l.w || y >= l.y0 + l.h ? -1 : (y - l.y0) * l.w + x - l.x0);
    const way = by((x, y) => l.object[k(x, y)] ?? 0);
    for (const r of l.rooms ?? []) layHazards(p.id, String(l.z), r, {
      free: (x, y) => k(x, y) >= 0 && openFloor(l.ground[k(x, y)], l.object[k(x, y)]) && !way(x, y),
      lay: (x, y, object, ground) => {
        l.object[k(x, y)] = object;
        if (ground) l.ground[k(x, y)] = ground;
      },
    });
  }
  if (!p.surfaceRooms?.some((r) => r.notes.some((n) => n.label === 'Hazard'))) return;
  const on = new Map(p.surface.map((e) => [`${e.x},${e.y}`, e])), trodden = new Set([G('path'), G('track')]);
  const way = by((x, y) => on.get(`${x},${y}`)?.object ?? 0);
  for (const r of p.surfaceRooms) layHazards(p.id, 'g', r, {
    // (Never on the path itself: whoever keeps to it comes to no harm.)
    free: (x, y) => {
      const e = on.get(`${x},${y}`);
      return !!e && !e.wild && e.ground !== undefined && e.object === 0 && !trodden.has(e.ground) && openFloor(e.ground, 0) && !way(x, y);
    },
    lay: (x, y, object, ground) => {
      const e = on.get(`${x},${y}`)!;
      e.object = object;
      if (ground) e.ground = ground;
    },
  });
}

/** What the groves worth finding are made of (lairs/wonders.ts): their floor, paths, water, trees, what grows in them, and what stands in the keeper's hut. */
const GROVE_LOOK: Partial<Record<Wonder, { floor?: string; path?: string; water?: string; trees?: string[]; small?: string[]; tufts?: string[]; hut?: string }>> = {
  druid: { trees: ['tree_broadleaf', 'tree_broadleaf', 'tree_broadleaf', 'tree_birch'], tufts: ['ferns', 'flowers'], hut: 'rack' },
  dryad: { floor: 'moss', trees: ['tree_birch', 'tree_birch', 'tree_broadleaf'], tufts: ['ferns', 'flowers', 'flowers'] },
  witch: { floor: 'moss', path: 'planks', water: 'black_water', trees: ['tree_dead', 'tree_broadleaf', 'tree_dead', 'gallows_tree'], small: ['mushrooms'], tufts: ['mushrooms', 'reeds', 'glowcap', 'ferns'], hut: 'cauldron' },
  oasis: { trees: ['tree_palm'], tufts: ['flowers', 'bush', 'tall_grass'] },
};

/**
 * Lays out a grove (lairs/lair.ts, a glade) about tile `ent` on the land's surface (backlog: groves):
 * its clearings opened to grass, its paths worn, the forest round them as trees, its pools and its
 * stream as shallow water, its standing stones, altar, shrine, well, huts, camp and ruined walls;
 * the great tree at its heart, and (where the tree is hollow) the chamber among its roots, a level
 * below, reached down a rope. The numbered places are the plan's rooms, on the surface.
 */
export function planGrove(site: LairSite, ent: [number, number], land: UnderLand): UnderPlan | null {
  const m = lairMap(site);
  const title = site.en ?? site.name;
  const out: UnderPlan = { id: site.id, kind: 'grove', levels: [], surface: [], roof: null, surfaceRooms: [], title, ...curseTags(site.tags) };
  const tw = Math.ceil(m.W / TILE), th = Math.ceil(m.H / TILE);
  // The map's middle on the way in's tile.
  const ox = ent[0] - Math.floor(tw / 2), oy = ent[1] - Math.floor(th / 2);
  const at = (p: number[]): [number, number] => [ox + Math.floor(p[0] / TILE), oy + Math.floor(p[1] / TILE)];
  const { edits, set } = surfaceEdits();
  const dry = site.tags.includes('dry'), oasis = site.tags.includes('oasis');
  // The places worth finding (lairs/wonders.ts) have ground, water and trees of their own.
  const won = wonderOf(site.tags), spring = isSpring(won), look = won ? GROVE_LOOK[won] : undefined;
  const grass = G(spring ? 'sinter' : look?.floor ?? (dry ? 'grass_dry' : 'grass_lush')), path = G(look?.path ?? 'path'), shallow = G(look?.water ?? 'water_shallow');
  // Ground: the clearings and paths, and the forest left as it is (its trees placed below).
  for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
    const p = [(i + 0.5) * TILE, (j + 0.5) * TILE];
    const onPath = m.paths.some((l) => l.some((q, k) => k > 0 && distSeg2(p, l[k - 1], q) < 0.8));
    if (m.open(p as [number, number])) set(ox + i, oy + j, { ground: onPath ? path : grass, object: 0, area: title });
    else if (onPath) set(ox + i, oy + j, { ground: path, object: 0 });
    if ((m.water.length && inLoops(m.water, p as [number, number])) || (m.stream && m.stream.pts.some((q, k) => k > 0 && distSeg2(p, m.stream!.pts[k - 1], q) < m.stream!.w))) set(ox + i, oy + j, { ground: shallow, object: 0 });
  }
  const put = (p: number[], name: string, onClearing = false) => {
    const [x, y] = at(p);
    if (x < ox || y < oy || x >= ox + tw || y >= oy + th) return;
    if (onClearing && edits.get(`${x},${y}`)?.ground === shallow) return;
    set(x, y, { object: O(name) });
  };
  for (const t of m.trees) {
    const [x, y] = at(t.p);
    if (x >= ox && y >= oy && x < ox + tw && y < oy + th && !edits.get(`${x},${y}`)) set(x, y, { object: O(look?.trees ? look.trees[Math.floor(t.shade * look.trees.length) % look.trees.length] : oasis ? 'tree_palm' : t.shade < 0.25 ? 'tree_conifer' : 'tree_broadleaf') });
  }
  for (const [i, f] of m.flowers.entries()) put(f.p, look?.small ? look.small[i % look.small.length] : 'flowers', true);
  if (look?.tufts) for (const [i, p] of m.tufts.entries()) if (i % 9 === 0) put(p, look.tufts[i % look.tufts.length], true);
  for (const r of m.rocks) if (r.length) put([r.reduce((a, q) => a + q[0], 0) / r.length, r.reduce((a, q) => a + q[1], 0) / r.length], 'boulder', true);
  for (const s of m.stones) put(s.p, 'menhir', true);
  for (const w of m.ruins) {
    const [a, b] = w, n = Math.max(1, Math.ceil(DMath.hypot2(b[0] - a[0], b[1] - a[1]) / TILE));
    for (let k = 0; k <= n; k++) put([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], 'ruin_wall', true);
  }
  for (const t of m.things) {
    if (t.kind === 'altar') put(t.p, 'altar', true);
    else if (t.kind === 'well') put(t.p, 'well', true);
    else if (t.kind === 'shrine') put(t.p, 'totem', true);
    else {
      // A hut: a ring of wattle with a gap for its door, a hearth in the middle.
      const rw = Math.max(2, Math.round(t.w / TILE / 2)), rh = Math.max(2, Math.round(t.h / TILE / 2));
      const [cx, cy] = at(t.p);
      for (let dy = -rh; dy <= rh; dy++) for (let dx = -rw; dx <= rw; dx++) {
        const ring = Math.abs(dx) === rw || Math.abs(dy) === rh;
        if (ring && !(dy === rh && dx === 0)) set(cx + dx, cy + dy, { object: O('brush_fence'), ground: G('floor_earth') });
        else set(cx + dx, cy + dy, { object: 0, ground: G('floor_earth'), area: `${title}: hut` });
      }
      set(cx, cy, { object: O('hearth') });
      // Lived in, by a druid or a witch.
      if (look?.hut) {
        set(cx - rw + 1, cy - rh + 1, { object: O('straw') });
        set(cx + rw - 1, cy - rh + 1, { object: O(look.hut) });
      }
    }
  }
  // Springs: their waters one over another, their vents, and the mound they have built.
  if (spring) for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
    const p: [number, number] = [(i + 0.5) * TILE, (j + 0.5) * TILE], x = ox + i, y = oy + j;
    if (!m.open(p)) continue;
    const pool = [...(m.pools ?? [])].reverse().find((q) => inLoops(q.loops, p));
    set(x, y, { ...(pool ? { ground: G(pool.ground) } : {}), elevM: Math.round(land.heightAt(x, y)) + (m.rise?.(p) ?? 0) });
  }
  for (const v of m.vents ?? []) {
    const [x, y] = at(v);
    set(x, y, { ground: G('sinter'), object: O('geyser') });
  }
  if (m.camp) {
    put(m.camp.fire, 'campfire', true);
    for (const t of m.camp.tents) put(t.p, 'tent', true);
  }
  let trunk: { x: number; y: number; r: number } | null = null;
  if (m.bigTree) {
    const [cx, cy] = at(m.bigTree.p), r = Math.max(1, Math.round((m.bigTree.r * 0.35) / TILE));
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= (r + 0.45) * (r + 0.45)) set(cx + dx, cy + dy, { object: O('great_trunk') });
    trunk = { x: cx, y: cy, r };
  }
  // The numbered places on the surface: a few paces about each.
  for (const r of m.rooms) {
    const [x, y] = at(r.p);
    out.surfaceRooms!.push({ n: r.n, x: x - 2, y: y - 2, w: 5, h: 5, name: r.name, notes: r.notes ?? [] });
  }
  // The hollow among the roots: a level below the great tree, entered by a rope inside its trunk,
  // through a gap in the bark on a side that opens on the clearing.
  const down = m.links.find((l) => l.dir === 'down');
  const inside = m.levels[1];
  if (down && inside) {
    const [sx, sy] = trunk ? [trunk.x, trunk.y] : at(down.p);
    const iw = Math.ceil(inside.W / TILE) + 2, ih = Math.ceil(inside.H / TILE) + 2, N = iw * ih;
    const ground = new Uint8Array(N), object = new Uint8Array(N), area = new Int16Array(N).fill(-1);
    const floor = G('floor_earth'), wall = O('rock_wall');
    for (let j = -1; j < ih - 1; j++) for (let i = -1; i < iw - 1; i++) {
      const k = (j + 1) * iw + i + 1;
      const open = (a: number, b: number) => a >= 0 && b >= 0 && a < iw - 2 && b < ih - 2 && inside.open([(a + 0.5) * TILE, (b + 0.5) * TILE]);
      if (open(i, j)) {
        ground[k] = floor;
        area[k] = 0;
      } else {
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1 && !near; dx++) if (open(i + dx, j + dy)) near = true;
        if (near) {
          ground[k] = floor;
          object[k] = wall;
          area[k] = 0;
        }
      }
    }
    const up = inside.links.find((l) => l.dir === 'up');
    const [ui, uj] = up ? [Math.floor(up.p[0] / TILE), Math.floor(up.p[1] / TILE)] : [Math.floor(iw / 2) - 1, Math.floor(ih / 2) - 1];
    const x0 = sx - ui - 1, y0 = sy - uj - 1;
    const z = land.lowest(x0, y0, x0 + iw - 1, y0 + ih - 1) - 1;
    const rooms: PlacedRoom[] = inside.rooms.map((r) => ({ n: r.n, x: x0 + Math.floor(r.p[0] / TILE) - 1, y: y0 + Math.floor(r.p[1] / TILE) - 1, w: 4, h: 4, name: r.name, notes: r.notes ?? [] }));
    const lvl: PlacedLevel = { z, x0, y0, w: iw, h: ih, ground, object, area, areas: [`${title}, ${lower(inside.levelName ?? 'the hollow')}`], rooms };
    putWay(lvl, sx, sy, 'ladder_up', floor);
    out.levels.push(lvl);
    // The rope down, within the trunk, and the gap leading in to it.
    set(sx, sy, { object: O('ladder_down'), ground: floor });
    if (trunk) {
      const r = trunk.r, open = (x: number, y: number) => {
        const e = edits.get(`${x},${y}`);
        return !!e && (e.ground === grass || e.ground === path) && !e.object;
      };
      const sides: [number, number][] = [[0, 1], [1, 0], [-1, 0], [0, -1]];
      const [dx, dy] = sides.find(([a, b]) => open(sx + a * (r + 1), sy + b * (r + 1)) && open(sx + a * (r + 2), sy + b * (r + 2))) ?? sides.find(([a, b]) => open(sx + a * (r + 1), sy + b * (r + 1))) ?? sides[0];
      for (let k = 1; k <= r; k++) set(sx + dx * k, sy + dy * k, { object: 0, ground: floor });
      // (Whatever stood before the gap is cleared from it.)
      if (!open(sx + dx * (r + 1), sy + dy * (r + 1))) set(sx + dx * (r + 1), sy + dy * (r + 1), { object: 0, ground: grass });
    }
  }
  // The stream beyond the grove, up to where it rises and down to where it goes.
  if (m.stream) {
    const inside = m.stream.pts.map((p) => [ox + p[0] / TILE, oy + p[1] / TILE]).filter(([x, y]) => x >= ox && y >= oy && x < ox + tw && y < oy + th);
    const box = (x: number, y: number) => x >= ox && y >= oy && x < ox + tw && y < oy + th;
    if (inside.length > 1) for (const e of streamBeyond(site.id, inside, m.stream.w > 1 ? 2 : 1, box, land)) if (!edits.has(`${e.x},${e.y}`)) edits.set(`${e.x},${e.y}`, e);
  }
  out.surface = [...edits.values()];
  return out;
}

/**
 * Lays out a mountain pass (lairs/pass.ts) about tile `ent` on the land's surface, its trail running
 * the way the road does: the shelf the trail follows, worn to gravel with the trail itself a
 * track, laid at the land's smooth height so that it can be walked (the terraces and faces the
 * local map cuts into the slopes are not cut along it); the stream, with its rope bridge or ford; the waystation (a stone hut with a door and
 * a hearth) or wayside shrine, the cairn on the saddle, the lookout's broken walls, boulders and
 * scree, and snow on the high passes. Its numbered places are the plan's rooms, on the surface.
 */
export function planPass(site: LairSite, ent: [number, number], land: UnderLand): UnderPlan | null {
  const m = lairMap(site);
  const title = site.en ?? site.name;
  const out: UnderPlan = { id: site.id, kind: 'pass', levels: [], surface: [], roof: null, surfaceRooms: [], title };
  const tw = Math.ceil(m.W / TILE), th = Math.ceil(m.H / TILE);
  const ox = ent[0] - Math.floor(tw / 2), oy = ent[1] - Math.floor(th / 2);
  const at = (p: number[]): [number, number] => [ox + Math.floor(p[0] / TILE), oy + Math.floor(p[1] / TILE)];
  const { edits, set } = surfaceEdits();
  const snowy = site.tags.includes('snow');
  const shelf = G(snowy ? 'snow' : 'gravel'), track = G('track'), shallow = G('water_shallow');
  // The land's own smooth height (without the terraces and rock faces the local map cuts into it):
  // the trail's grade, with no steps or faces along it.
  const smooth = (x: number, y: number) => land.heightAt(x, y);
  const trail = m.trail ?? [];
  for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
    const p = [(i + 0.5) * TILE, (j + 0.5) * TILE];
    if (!m.open(p as [number, number])) continue;
    const x = ox + i, y = oy + j;
    const onTrail = trail.some((q, k) => k > 0 && distSeg2(p, trail[k - 1], q) < 1.1);
    set(x, y, { ground: onTrail ? track : shelf, object: 0, elevM: Math.round(smooth(x, y)), area: title });
  }
  // A tunnel through a spur: the trail runs on through the rock, dark underfoot.
  for (const tn of m.tunnels ?? []) for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
    const p = [(i + 0.5) * TILE, (j + 0.5) * TILE];
    if (tn.some((q, k) => k > 0 && distSeg2(p, tn[k - 1], q) < 1.4)) {
      const x = ox + i, y = oy + j;
      set(x, y, { ground: G('cave_floor'), object: 0, elevM: Math.round(smooth(x, y)), area: `${title}: the tunnel` });
    }
  }
  // The stream across the land, its crossing a rope bridge or a ford.
  if (m.stream) {
    for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
      const p = [(i + 0.5) * TILE, (j + 0.5) * TILE];
      if (m.stream.pts.some((q, k) => k > 0 && distSeg2(p, m.stream!.pts[k - 1], q) < m.stream!.w + 0.4)) set(ox + i, oy + j, { ground: shallow, object: 0 });
    }
  }
  for (const b of m.bridges ?? []) {
    const n = Math.max(1, Math.ceil(DMath.hypot2(b.b[0] - b.a[0], b.b[1] - b.a[1]) / TILE));
    for (let k = 0; k <= n; k++) {
      const [x, y] = at([b.a[0] + ((b.b[0] - b.a[0]) * k) / n, b.a[1] + ((b.b[1] - b.a[1]) * k) / n]);
      set(x, y, { ground: G('bridge'), object: 0 });
    }
  }
  for (const f of m.fords ?? []) {
    const [x, y] = at(f);
    set(x, y, { ground: G('gravel'), object: O('stones') });
  }
  const put = (p: number[], name: string) => {
    const [x, y] = at(p);
    if (x < ox || y < oy || x >= ox + tw || y >= oy + th) return;
    if (edits.get(`${x},${y}`)?.ground === track) return;
    set(x, y, { object: O(name) });
  };
  for (const r of m.rocks) if (r.length) put([r.reduce((a, q) => a + q[0], 0) / r.length, r.reduce((a, q) => a + q[1], 0) / r.length], 'boulder');
  for (const c of m.cairns ?? []) put(c, 'stones');
  for (const w of m.ruins) {
    const [a, b] = w, n = Math.max(1, Math.ceil(DMath.hypot2(b[0] - a[0], b[1] - a[1]) / TILE));
    for (let k = 0; k <= n; k++) put([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], 'ruin_wall');
  }
  for (const t of m.things) {
    if (t.kind === 'shrine') put(t.p, 'altar');
    else if (t.kind === 'hut') {
      // The waystation: a stone hut with a door toward the trail and a hearth within.
      const rw = Math.max(2, Math.round(t.w / TILE / 2)), rh = Math.max(2, Math.round(t.h / TILE / 2));
      const [cx, cy] = at(t.p), floorM = Math.round(smooth(cx, cy));
      for (let dy = -rh; dy <= rh; dy++) for (let dx = -rw; dx <= rw; dx++) {
        const ring = Math.abs(dx) === rw || Math.abs(dy) === rh;
        const door = dy === rh && dx === 0;
        set(cx + dx, cy + dy, { ground: G('floor_flags'), object: door ? O('door') : ring ? O('wall_stone') : 0, elevM: floorM, area: ring && !door ? undefined : `${title}: the waystation` });
      }
      set(cx, cy - rh + 1, { object: O('hearth') });
      set(cx + rw - 1, cy, { object: O('bed') });
    }
  }
  if (m.camp) put(m.camp.fire, 'campfire');
  // Snow lying on the high passes, off the trail.
  if (snowy) for (const s of m.snow ?? []) for (const q of s) {
    const [x, y] = at(q);
    if (!edits.has(`${x},${y}`)) set(x, y, { ground: G('snow') });
  }
  for (const r of m.rooms) {
    const [x, y] = at(r.p);
    out.surfaceRooms!.push({ n: r.n, x: x - 2, y: y - 2, w: 5, h: 5, name: r.name, notes: r.notes ?? [] });
  }
  out.surface = [...edits.values()];
  return out;
}

/** How far (tiles) a place of a kind may reach from its way in: chunks further off need not lay it out. */
export function reachOf(kind: DungeonKind | 'cave' | 'grove' | 'pass'): number {
  switch (kind) {
    // (Its stream runs on beyond it: local/grove-stream.ts.)
    case 'grove': return 90 + STREAM_REACH;
    case 'pass': return 100;
    case 'delve': return 900;
    case 'sewer': return 160;
    case 'cave': return 110;
    case 'mine': case 'crypt': case 'catacomb': case 'prison': case 'hold': case 'labyrinth': case 'endless': return 80;
    default: return 50;
  }
}
