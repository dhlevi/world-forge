import type { Rng } from '../gen/rng';
import type { KeyNote } from '../keys/flavour';
import { DMath } from '../dmath';

/**
 * Dungeons in the manner of Watabou's One Page Dungeon: a grid of 5 ft squares carved into rooms
 * and corridors, with doors, props, numbered rooms and a written key, on one or more levels
 * joined by stairs, ladders and shafts. Each kind (mine, tower, crypt, ruin, catacomb, sewer, and the
 * caves found under some village wells)
 * has its own generator (kinds.ts) on this shared core.
 */
export type DungeonKind = 'mine' | 'tower' | 'crypt' | 'ruin' | 'catacomb' | 'sewer' | 'well' | 'delve' | 'prison' | 'hold' | 'labyrinth' | 'endless';
export const DUNGEON_KINDS: DungeonKind[] = ['mine', 'tower', 'crypt', 'ruin', 'catacomb', 'sewer', 'well', 'delve', 'prison', 'hold', 'labyrinth', 'endless'];
export const KIND_NAME: Record<DungeonKind, string> = {
  mine: 'Mine', tower: 'Tower', crypt: 'Crypt', ruin: 'Ruin', catacomb: 'Catacombs', sewer: 'Sewers', well: 'Below the well', delve: 'Delve', prison: 'Prison', hold: 'Stronghold', labyrinth: 'Labyrinth', endless: 'The endless dungeon',
};

export interface DungeonSite {
  id: string;
  kind: DungeonKind;
  name: string;
  /** The name in English. */
  en?: string;
  seed: number;
  tags: string[];
  lon: number;
  lat: number;
  /** Index into CULTURES. */
  culture: number;
  /** The town it lies under or beside, if any. */
  town?: string;
  /** A story told of the place (an abandoned village's fate, a curse), used as the key's hook. */
  story?: string;
  /** Its map icon, where not its kind's own (an abandoned village's). */
  icon?: string;
  /** The abandoned village it stands in. */
  village?: string;
  /** Sewers: street centre lines around the grate (local metres, x east, y north, grate at 0,0). */
  streets?: number[][][];
  /** Sewers: where the nearest river or shore lies (local metres), for the outfall. */
  outfall?: number[];
  /** Sewers: the map's size against a small town's (1), larger under great cities. */
  scale?: number;
  /** Sewers: the other grates down from the streets (local metres from the main one). */
  grates?: number[][];
  /** Sewers: the thieves' guild hides in these (one of a city's sewers; a chance under a town's). */
  thieves?: boolean;
  /** Sewers: under a thieves' city, the guild's den is larger and richer. */
  grandDen?: boolean;
  /** Strongholds: the organisation (its key, lore/orders.ts) whose seat it is. */
  order?: string;
}

/**
 * How large each of a town's sewers is, against a small town's (96 x 72 m): larger towns 1.25,
 * and each of a city's several sewers from 1.3 up to 1.8 for the greatest cities (up to 173 x 130 m).
 */
export function sewerScale(tier: string, population: number): number {
  if (tier === 'city') return Math.min(1.8, 1.3 + Math.max(0, population - 6000) / 60000);
  return population >= 8000 ? 1.25 : 1;
}

/** How many separate sewers run under a town: one under a town, two to four under a city (by size). */
export function sewerCount(tier: string, population: number): number {
  return tier === 'city' ? 2 + (population >= 15000 ? 1 : 0) + (population >= 30000 ? 1 : 0) : 1;
}

const COMPASS = ['East', 'North-East', 'North', 'North-West', 'West', 'South-West', 'South', 'South-East'];

/** Battlemap squares (5 ft). */
export const CELL_M = 1.5;

/** Cell types. */
export const VOID = 0, FLOOR = 1, WATER = 2, RUBBLE = 3, GROUND = 4, PIT = 5, CHANNEL = 6;

export interface DRoom {
  /** Key number (1-based), or 0 for an unnumbered space (a corridor junction). */
  n: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Where its number is lettered (cells). */
  lx: number;
  ly: number;
  /** Room type (key heading) and description, filled in by key.ts. */
  name: string;
  text: string;
  /** What the generator put there, for the key: "sarcophagus", "ore", "cistern". */
  tags: string[];
  /** Creature, trap and treasure notes (key.ts). */
  notes: KeyNote[];
}

export type DoorKind = 'arch' | 'door' | 'locked' | 'secret' | 'portcullis' | 'bars';
export interface DDoor {
  /** The door lies on the edge between cell (x, y) and the cell to its west (vertical) or north (horizontal). */
  x: number;
  y: number;
  vertical: boolean;
  kind: DoorKind;
}

export type PropKind =
  | 'sarcophagus' | 'pillar' | 'niche' | 'altar' | 'statue' | 'chest' | 'barrel' | 'crate' | 'bones' | 'bed' | 'table'
  | 'well' | 'grate' | 'tree' | 'bush' | 'brazier' | 'throne' | 'bookcase' | 'cart' | 'support' | 'ore' | 'rubble' | 'urn' | 'skull'
  // (D1: a camp's fire and tents; the light of the deeps.)
  | 'fire' | 'tent' | 'crystal' | 'glowcap';
export interface DProp {
  kind: PropKind;
  /** Centre (cells). */
  x: number;
  y: number;
  /** Rotation (radians) and size (cells) where it matters. */
  a?: number;
  w?: number;
  h?: number;
}

/** passage: a way along to another map at the same depth (a delve's districts and its overview). */
export type LinkStyle = 'stairs' | 'ladder' | 'shaft' | 'spiral' | 'passage';
export interface DLink {
  x: number;
  y: number;
  dir: 'up' | 'down';
  to: number;
  style: LinkStyle;
}

export interface DLevel {
  name: string;
  W: number;
  H: number;
  t: Uint8Array;
  rooms: DRoom[];
  doors: DDoor[];
  props: DProp[];
  links: DLink[];
  /** Ways in from outside: a cell on the edge and the inward direction. */
  entrances: { x: number; y: number; dir: number }[];
  /** Outdoors (ruins, roofs): the ground around is drawn as land, not rock. */
  outdoor: boolean;
  /** Round towers: the outer wall is this circle (cells), not the cell edges. */
  round?: { cx: number; cy: number; r: number };
  /** Extra wall lines (cells): tower partitions, broken walls. */
  walls: [number, number, number, number][];
  /** Mine rails and sewer channels: centre lines (cells). */
  rails: number[][][];
  /** A natural cavern under a built place (a sewer's warrens, the deeps below them): drawn as rock, not as its place's masonry, and peopled as what it is. */
  natural?: 'warren' | 'deeps';
  /** An endless dungeon's level (D5): the kind of place it was made as ('crypt', 'mine', 'cave'...), for its key and what lives in it. */
  source?: string;
}

export interface Dungeon {
  site: DungeonSite;
  title: string;
  hook: string;
  levels: DLevel[];
  /** Prisons: the notable inmates (dungeons/inmates.ts, filled in on the page from the world's lore). */
  roster?: Inmate[];
}

/** A notable inmate of a prison, held in a numbered cell. */
export interface Inmate {
  name: string;
  female: boolean;
  /** Their people and folk ("Varskish (dwarf)"), and the culture (index into CULTURES). */
  people: string;
  culture: number;
  crime: string;
  sentence: string;
  /** The room (key number) and level that hold them. */
  cell: number;
  level: number;
  /** What they know or want, or what is not as it seems. */
  hook: string;
}

// ---- Grid helpers ------------------------------------------------------------------------------

export function newLevel(name: string, W: number, H: number, outdoor = false): DLevel {
  return { name, W, H, t: new Uint8Array(W * H), rooms: [], doors: [], props: [], links: [], entrances: [], outdoor, walls: [], rails: [] };
}

export const at = (L: DLevel, x: number, y: number) => (x < 0 || y < 0 || x >= L.W || y >= L.H ? VOID : L.t[y * L.W + x]);
export const set = (L: DLevel, x: number, y: number, v: number) => {
  if (x >= 0 && y >= 0 && x < L.W && y < L.H) L.t[y * L.W + x] = v;
};
export const open = (v: number) => v !== VOID && v !== PIT;

export function carveRect(L: DLevel, x: number, y: number, w: number, h: number, v = FLOOR): void {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(L, i, j, v);
}

export function carveCircle(L: DLevel, cx: number, cy: number, r: number, v = FLOOR): void {
  for (let j = Math.floor(cy - r); j <= Math.ceil(cy + r); j++) {
    for (let i = Math.floor(cx - r); i <= Math.ceil(cx + r); i++) if (DMath.hypot2(i + 0.5 - cx, j + 0.5 - cy) <= r) set(L, i, j, v);
  }
}

/** An L-shaped corridor (width w) between two cells, horizontal leg first or not. */
export function carveCorridor(L: DLevel, x0: number, y0: number, x1: number, y1: number, hFirst: boolean, w = 1, v = FLOOR): [number, number][] {
  const path: [number, number][] = [];
  const step = (x: number, y: number) => {
    path.push([x, y]);
    for (let a = 0; a < w; a++) for (let b = 0; b < w; b++) if (at(L, x + a, y + b) === VOID) set(L, x + a, y + b, v);
  };
  let x = x0, y = y0;
  const hor = () => {
    while (x !== x1) {
      step(x, y);
      x += Math.sign(x1 - x);
    }
  };
  const ver = () => {
    while (y !== y1) {
      step(x, y);
      y += Math.sign(y1 - y);
    }
  };
  if (hFirst) {
    hor();
    ver();
  } else {
    ver();
    hor();
  }
  step(x, y);
  return path;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export const overlaps = (a: Rect, b: Rect, m = 1) => a.x - m < b.x + b.w && b.x - m < a.x + a.w && a.y - m < b.y + b.h && b.y - m < a.y + a.h;
export const centre = (r: Rect): [number, number] => [Math.floor(r.x + r.w / 2), Math.floor(r.y + r.h / 2)];

/** Rooms scattered without overlapping (keeping `margin` cells of rock between them). */
export function scatterRooms(W: number, H: number, n: number, rnd: Rng, size: [number, number], margin = 2, border = 2): Rect[] {
  const out: Rect[] = [];
  for (let t = 0; t < n * 60 && out.length < n; t++) {
    const w = size[0] + Math.floor(rnd() * (size[1] - size[0] + 1)), h = size[0] + Math.floor(rnd() * (size[1] - size[0] + 1));
    const r = { x: border + Math.floor(rnd() * (W - w - 2 * border)), y: border + Math.floor(rnd() * (H - h - 2 * border)), w, h };
    if (r.x < border || r.y < border) continue;
    if (out.every((o) => !overlaps(o, r, margin))) out.push(r);
  }
  return out;
}

/** Minimum spanning tree over points, plus some extra edges for loops. */
export function connectAll(pts: [number, number][], rnd: Rng, extra = 0.2): [number, number][] {
  const edges: [number, number][] = [];
  if (pts.length < 2) return edges;
  const inTree = new Set([0]);
  while (inTree.size < pts.length) {
    let best: [number, number] | null = null, bd = Infinity;
    for (const a of inTree) {
      for (let b = 0; b < pts.length; b++) {
        if (inTree.has(b)) continue;
        const d = Math.abs(pts[a][0] - pts[b][0]) + Math.abs(pts[a][1] - pts[b][1]);
        if (d < bd) {
          bd = d;
          best = [a, b];
        }
      }
    }
    if (!best) break;
    edges.push(best);
    inTree.add(best[1]);
  }
  for (let a = 0; a < pts.length; a++) {
    if (rnd() > extra) continue;
    const order = pts.map((_, b) => b).filter((b) => b !== a && !edges.some(([p, q]) => (p === a && q === b) || (p === b && q === a)))
      .sort((p, q) => Math.abs(pts[p][0] - pts[a][0]) + Math.abs(pts[p][1] - pts[a][1]) - (Math.abs(pts[q][0] - pts[a][0]) + Math.abs(pts[q][1] - pts[a][1])));
    if (order[0] !== undefined) edges.push([a, order[0]]);
  }
  return edges;
}

/**
 * Doors where corridors meet rooms: for each room, every opening in its outline (a floor cell
 * just outside the room next to a floor cell inside) gets a door of a kind drawn from `pick`.
 */
export function doorsForRooms(L: DLevel, rooms: Rect[], rnd: Rng, pick: () => DoorKind): void {
  const seen = new Set<string>();
  for (const r of rooms) {
    const add = (x: number, y: number, vertical: boolean) => {
      const k = `${x},${y},${vertical}`;
      if (seen.has(k)) return;
      seen.add(k);
      L.doors.push({ x, y, vertical, kind: pick() });
    };
    for (let i = r.x; i < r.x + r.w; i++) {
      if (open(at(L, i, r.y - 1)) && open(at(L, i, r.y)) && !open(at(L, i - 1, r.y - 1)) && !open(at(L, i + 1, r.y - 1))) add(i, r.y, false);
      if (open(at(L, i, r.y + r.h)) && open(at(L, i, r.y + r.h - 1)) && !open(at(L, i - 1, r.y + r.h)) && !open(at(L, i + 1, r.y + r.h))) add(i, r.y + r.h, false);
    }
    for (let j = r.y; j < r.y + r.h; j++) {
      if (open(at(L, r.x - 1, j)) && open(at(L, r.x, j)) && !open(at(L, r.x - 1, j - 1)) && !open(at(L, r.x - 1, j + 1))) add(r.x, j, true);
      if (open(at(L, r.x + r.w, j)) && open(at(L, r.x + r.w - 1, j)) && !open(at(L, r.x + r.w, j - 1)) && !open(at(L, r.x + r.w, j + 1))) add(r.x + r.w, j, true);
    }
  }
  void rnd;
}

export function roomOf(r: Rect, n: number, tags: string[] = []): DRoom {
  return { n, x: r.x, y: r.y, w: r.w, h: r.h, lx: r.x + r.w / 2, ly: r.y + r.h / 2, name: '', text: '', tags, notes: [] };
}

/** Cells reachable from (x, y) through open cells. */
export function reach(L: DLevel, x: number, y: number): Uint8Array {
  const seen = new Uint8Array(L.W * L.H);
  const q = [y * L.W + x];
  seen[q[0]] = 1;
  for (let k = 0; k < q.length; k++) {
    const c = q[k], i = c % L.W, j = (c / L.W) | 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= L.W || b >= L.H) continue;
      const n = b * L.W + a;
      if (!seen[n] && open(L.t[n])) {
        seen[n] = 1;
        q.push(n);
      }
    }
  }
  return seen;
}

export const pickW = <T>(rnd: Rng, items: [T, number][]): T => {
  let t = rnd() * items.reduce((a, [, w]) => a + w, 0);
  for (const [v, w] of items) if ((t -= w) < 0) return v;
  return items[items.length - 1][0];
};
export const pick = <T>(rnd: Rng, a: T[]): T => a[Math.floor(rnd() * a.length)];

/** Street lines packed as "x,y x,y|x,y x,y" (local metres, rounded), for a plan feature property. */
export function packLines(lines: number[][][]): string {
  return lines.map((l) => l.map(([x, y]) => `${Math.round(x)},${Math.round(y)}`).join(' ')).join('|');
}

export function unpackLines(s: string): number[][][] {
  return s.split('|').filter(Boolean).map((l) => l.split(' ').map((p) => p.split(',').map(Number)));
}

/**
 * A dungeon from a map feature's properties: a standalone site (kind tower, crypt, ruin, mine and
 * the like, with its id) or an entrance drawn on a town plan (kind 'dentry', with `did` and
 * `dkind`), at (lon, lat). Null if the properties name no dungeon.
 */
export function dungeonSiteOf(p: Record<string, unknown>, lon: number, lat: number): DungeonSite | null {
  const kind = p.kind === 'dentry' ? p.dkind : p.kind;
  if (!DUNGEON_KINDS.includes(kind as DungeonKind)) return null;
  const id = p.kind === 'dentry' ? p.did : p.id;
  if (typeof id !== 'string') return null;
  const site: DungeonSite = {
    id, kind: kind as DungeonKind, name: String(p.name ?? ''), ...(p.en ? { en: String(p.en) } : {}), seed: Number(p.seed), lon, lat,
    tags: String(p.tags ?? '').split(',').filter(Boolean), culture: Number(p.culture ?? 0),
  };
  if (typeof p.sid === 'string') site.town = p.sid;
  if (typeof p.story === 'string' && p.story) site.story = p.story;
  if (typeof p.streets === 'string') site.streets = unpackLines(p.streets);
  if (typeof p.outfall === 'string' && p.outfall) site.outfall = p.outfall.split(',').map(Number);
  if (p.scale !== undefined && Number(p.scale) > 0) site.scale = Number(p.scale);
  if (typeof p.grates === 'string' && p.grates) site.grates = p.grates.split(';').map((g) => g.split(',').map(Number));
  if (p.thieves) site.thieves = true;
  if (typeof p.order === 'string' && p.order) site.order = p.order;
  if (Number(p.thieves) >= 2) site.grandDen = true;
  return site;
}

/** A city sewer with cisterns: the chance of a cult's temple off them (D1). */
const CULT_SEWER = 0.3;
/** A great city (so many people): the chance a sewer with warrens goes on down to the Underworld (D1). */
const DEEPS_CITY = 25000, DEEPS_SEWER = 0.6;

/**
 * What lies under a town (decided from the town alone, so search can list it before the plan is
 * drawn): sewers under cities and towns of 4,000 or more, catacombs under every city and about
 * half the towns. A city has several separate sewers, each draining its own quarter of the city
 * (in the direction `angle`, radians from east, from the centre), named for it ("the North Sewers
 * of X"); the thieves' guild hides in one of them. The plan then places the entrances (grates on
 * the streets of each quarter; a stair in the graveyard, by the temple, or in the market).
 */
export function townUnderground(
  s: { id: string; tier: string; population: number; seed: number; name?: string; kind?: string; delve?: boolean; prison?: { name: string; en: string }; labyrinth?: { name: string; en: string } },
  /** Names from an English pattern ({0} the town), in the local language and in English. */
  named: (tpl: string) => { name: string; en: string } = (tpl) => ({ name: tpl.replace('{0}', s.name ?? ''), en: tpl.replace('{0}', s.name ?? '') }),
): Underground[] {
  if ((s.tier !== 'city' && s.tier !== 'town') || s.kind === 'tribal') return [];
  const out: Underground[] = [];
  const u = (k: number) => hash(s.seed ^ k) / 4294967296;
  // A delve: the town is its halls under the mountain, entered by the great gate.
  if (s.delve) {
    const n = delveDistricts(s.seed, s.population).length;
    const r = u(0xde1);
    return [{ dkind: 'delve', did: `${s.id}/delve`, ...named(r < 0.4 ? 'the Halls of {0}' : r < 0.7 ? 'the Deeps of {0}' : 'the Delve of {0}'), tags: [s.tier === 'city' ? 'large' : 'medium', `${n} ${n === 1 ? 'district' : 'districts'}`, `pop:${s.population}`] }];
  }
  const size = s.tier === 'city' ? 'large' : 'medium';
  if (s.tier === 'city' || s.population >= 4000) {
    const n = sewerCount(s.tier, s.population);
    const base = u(0x5e2) * Math.PI * 2;
    // Under most cities (and a few large towns) the thieves' guild, in one of the sewers.
    const den = s.tier === 'city' ? (u(0x5e4) < 0.85 ? Math.floor(u(0x5e5) * n) : -1) : u(0x5e6) < (s.population >= 8000 ? 0.35 : 0.1) ? 0 : -1;
    for (let k = 0; k < n; k++) {
      const angle = n > 1 ? base + (k * Math.PI * 2) / n : undefined;
      const levels = s.tier === 'city' && u(0x5e1 + k * 0x101) < 0.5 ? 2 : 1;
      // Under half of a city's deeper sewers, natural warrens below the cisterns: two more levels of
      // caverns where kobolds and goblins live, foes to learn a blade against (from play, 4 December 2026).
      const warrens = levels > 1 && u(0x5e7 + k * 0x101) < 0.5;
      // The deeper sewers (D1, 9 December 2026: docs/design/dungeons.md): a cult's hidden temple off
      // the cisterns of some; under the warrens of a great city's, natural caves going on down to a way
      // into the Underworld.
      const cult = levels > 1 && u(0x5ea + k * 0x101) < CULT_SEWER;
      const deeps = warrens && s.population >= DEEPS_CITY && u(0x5eb + k * 0x101) < DEEPS_SEWER;
      const dir = angle === undefined ? '' : COMPASS[Math.round((((angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (Math.PI / 4)) % 8];
      out.push({
        dkind: 'sewer', did: k ? `${s.id}/sewer${k + 1}` : `${s.id}/sewer`, ...named(dir ? `the ${dir} Sewers of {0}` : 'the Sewers of {0}'),
        tags: [size, ...(deeps ? ['6 levels', 'warrens', 'deeps'] : warrens ? ['4 levels', 'warrens'] : levels > 1 ? ['2 levels'] : []), ...(cult ? ['cult'] : [])], angle, k, thieves: den === k,
      });
    }
  }
  if (s.tier === 'city' || u(0xca7a) < 0.55) {
    const r = u(0xca7b);
    const levels = s.tier === 'city' ? (r < 0.4 ? 2 : r < 0.8 ? 3 : 1) : r < 0.6 ? 1 : 2;
    const nm = named(u(0xca7c) < 0.6 ? 'the Catacombs of {0}' : 'the Undercroft of {0}');
    out.push({ dkind: 'catacomb', did: `${s.id}/catacomb`, ...nm, tags: [size, ...(levels > 1 ? [`${levels} levels`] : [])] });
  }
  // A prison keep (gen/prisons.ts), entered at the prison block on the plan.
  if (s.prison) out.push({ dkind: 'prison', did: `${s.id}/prison`, name: s.prison.name, en: s.prison.en, tags: ['large', '3 levels', 'city prison'] });
  // A labyrinth (gen/labyrinths.ts, D3), entered at its gatehouse on the plan: three rings, four
  // under the greatest cities.
  if (s.labyrinth) out.push({ dkind: 'labyrinth', did: `${s.id}/labyrinth`, name: s.labyrinth.name, en: s.labyrinth.en, tags: ['large', `${s.population >= 40000 ? 4 : 3} levels`, `pop:${s.population}`] });
  return out;
}

export interface Underground {
  dkind: 'sewer' | 'catacomb' | 'delve' | 'prison' | 'labyrinth';
  did: string;
  name: string;
  en: string;
  tags: string[];
  /** Sewers: the direction of its quarter from the centre (radians from east), for a city's several. */
  angle?: number;
  /** Sewers: which of the town's sewers (0 the first). */
  k?: number;
  thieves?: boolean;
}

/** A district of a delve: what it holds, and its name. */
export interface DelveDistrict {
  kind: 'halls' | 'clan' | 'market' | 'forge' | 'temple' | 'farms' | 'waters' | 'works' | 'magma';
  name: string;
}
const CLANS = ['Ironbrow', 'Stonehelm', 'Deepdelver', 'Goldvein', 'Anvilborn', 'Coalbeard', 'Granitehand', 'Silverseam', 'Hammerfell', 'Brightaxe',
  'Copperkettle', 'Flintheart', 'Blackforge', 'Oakenshield', 'Runecarver', 'Boulderbrow', 'Steelgrip', 'Glimmerdeep'];
/**
 * The districts of a delve, from its people (decided from the town alone, so the plan's outline
 * on the map and the delve's maps agree): about one for every 2,800 people, up to fourteen. The
 * first holds the market and the hall of the ancestors; about one in three are forges; the rest
 * are the homes of the clans, with a market quarter and a temple district in the larger delves.
 */
export function delveDistricts(seed: number, population: number): DelveDistrict[] {
  const u = (k: number) => hash(seed ^ k) / 4294967296;
  const n = Math.max(1, Math.min(14, Math.round(population / 2800)));
  const clans = CLANS.slice().sort((a, b) => hash(seed ^ hashStr(a)) - hash(seed ^ hashStr(b)));
  const forgeNames = ['the Smiths\' Deep', 'the Foundries', 'the Anvil Halls', 'the Hammer Deeps', 'the Smelting Halls'];
  const forges = n >= 3 ? Math.max(1, Math.round(n / 3)) : n === 2 ? 1 : 0;
  // A fortress at work (docs/design/underworld.md, U4): after the halls and the first forges, the
  // mushroom farms that feed it, the cisterns and pumps that water it, the workshops of its crafts,
  // its market, the halls of the ancestors, in the greatest a forge on the magma, then more forges;
  // the clans' halls make up the rest. (A delve of one district keeps a little of each in its halls.)
  const want: DelveDistrict[] = [{ kind: 'halls', name: n === 1 ? 'the Halls' : 'the Great Halls' }];
  if (forges) want.push({ kind: 'forge', name: forgeNames[0] });
  want.push({ kind: 'farms', name: u(0xd17) < 0.5 ? 'the Mushroom Deeps' : 'the Fungus Farms' });
  want.push({ kind: 'waters', name: u(0xd18) < 0.5 ? 'the Cisterns' : 'the Deep Wells' });
  want.push({ kind: 'works', name: u(0xd19) < 0.5 ? 'the Workshops' : 'the Craft Halls' });
  want.push({ kind: 'market', name: u(0xd15) < 0.5 ? 'the Market Vaults' : 'the Merchants\' Deep' });
  if (n >= 8) want.push({ kind: 'temple', name: u(0xd16) < 0.5 ? 'the Halls of the Fathers' : 'the Tombs of the Kings' });
  if (n >= 10) want.push({ kind: 'magma', name: u(0xd1a) < 0.5 ? 'the Magma Forge' : 'the Fire Deep' });
  for (let k = 1; k < forges; k++) want.push({ kind: 'forge', name: forgeNames[k % forgeNames.length] });
  // At least a clan hall in a delve of seven districts or more (the homes of the great clans).
  const out = want.slice(0, n >= 7 ? Math.min(want.length, n - Math.max(1, Math.floor(n / 4))) : n);
  let c = 0;
  while (out.length < n) out.push({ kind: 'clan', name: `the Halls of Clan ${clans[c++ % clans.length]}` });
  return out;
}
const hashStr = (s: string) => {
  let h = 2166136261;
  for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619);
  return h >>> 0;
};

/** Integer hash (as gen/rng hash32, repeated here to keep this module free of imports with side effects). */
function hash(n: number): number {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
}
