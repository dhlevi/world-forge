/**
 * The hall view (docs/design/underworld.md, U4): the halls of a delve, or of a grey dwarf hold in
 * the deep, as a city view shows a town: their places of note (the gate, the market hall, the
 * alehouses, the halls of the ancestors, the house of healing, the forges, workshops, farms and
 * cisterns), each with its district, a picture of the halls drawn from their tiles as laid out on
 * the local map, and a grid of where one can walk in them. Asked for as the site `<id>~halls`.
 */
import type { Settlement } from '@worldforge/core/gen/settlements';
import { CHUNK, TILE_M, type LocalWorld } from '@worldforge/core/local/chunk';
import type { PlacedLevel, PlacedRoom, UnderPlan } from '@worldforge/core/local/under';
import { GROUND_TILES, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { CULTURES } from '@worldforge/core/names/cultures';
import type { PlaceKind, PlanImage, SiteInfo, SitePlace } from './protocol';

/** The suffix of a hall view's site id. */
export const HALLS = '~halls';

/** The halls of a delve (under its gate) or of a grey dwarf hold (in its cavern), as laid out. */
export function hallsOf(local: LocalWorld, s: Settlement): UnderPlan | null {
  if (s.deep) return s.deep.people === 'greydwarf' ? local.deepPlan(`deep${s.deep.node}`) : null;
  if (!s.delve) return null;
  const [x, y] = local.tileAt(s.lon, s.lat);
  for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
    for (const p of local.placesBelow(x + dx * CHUNK, y + dy * CHUNK)) if (p.id === `${s.id}/delve`) return p;
  }
  return null;
}

/** The levels of the halls themselves (their main level: the gate halls, avenue and districts), and that level. */
function mainLevels(p: UnderPlan, s: Settlement): { levels: PlacedLevel[]; z: number } {
  // A hold's plan begins with its cavern and the gate road; the halls are those of a delve's style.
  const halls = p.levels.filter((l) => l.kind !== 'deep' && !(s.deep && /the gate road$/.test(l.areas[0] ?? '')));
  const z = Math.max(...halls.map((l) => l.z));
  return { levels: halls.filter((l) => l.z === z), z };
}

/** What each named room of the halls is as a place of note (none: not listed). */
const ROOM_PLACE: [RegExp, PlaceKind, string?][] = [
  [/^gate hall$/i, 'gate'], [/^alehouse$/i, 'tavern', 'tavern'], [/^market hall$/i, 'market'], [/^(hall of the ancestors|ancestor shrine)$/i, 'temple'],
  [/^house of healing$/i, 'civic', 'hospital'], [/^(forge|magma forge|smelter|armoury)$/i, 'shop', 'smithy'], [/^workshop$/i, 'shop', 'workshop'],
  [/^brewery$/i, 'shop', 'brewery'], [/^(king's hall|moot hall|clan hall|great hall)$/i, 'civic'], [/^wardens' barracks$/i, 'civic', 'barracks'],
  [/^(mushroom farm|cistern|pump station|pony stables)$/i, 'civic'],
];

const ABOUT: Record<string, string> = {
  gate: 'The great gate, and the way out.', tavern: 'Ale, a hearth and talk after the shift.', market: 'Stalls of ironmongery, gems, ale and mushrooms.',
  temple: 'The ancestors named in stone.', hospital: 'The healers of the delve.', smithy: 'Smiths at the anvil.', workshop: 'The crafts of the delve.',
  brewery: 'Dark ale brewed with the water of the deep wells.', barracks: 'The wardens off watch.',
};

/** The tiles that several levels take up together. */
function boundsOf(levels: readonly { x0: number; y0: number; w: number; h: number }[]): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of levels) {
    x0 = Math.min(x0, l.x0);
    y0 = Math.min(y0, l.y0);
    x1 = Math.max(x1, l.x0 + l.w);
    y1 = Math.max(y1, l.y0 + l.h);
  }
  return { x0, y0, x1, y1 };
}

/** The halls as a site of the city view: their places of note, their middle, and where one can walk. */
export function hallsSite(local: LocalWorld, s: Settlement): SiteInfo | null {
  const p = hallsOf(local, s);
  if (!p) return null;
  const { levels, z } = mainLevels(p, s);
  if (!levels.length) return null;
  const { x0, y0, x1, y1 } = boundsOf(levels);
  const cx = Math.floor((x0 + x1) / 2), cy = Math.floor((y0 + y1) / 2);
  const [lon, lat] = local.tileLL(cx, cy);
  const id = `${s.id}${HALLS}`;
  const places: SitePlace[] = [];
  const seen = new Set<string>();
  for (const l of levels) {
    const quarter = (l.areas[0] ?? '').split(', ').slice(1).join(', ').replace(/^./, (c) => c.toUpperCase());
    for (const r of l.rooms ?? []) {
      const hit = ROOM_PLACE.find(([re]) => re.test(r.name));
      if (!hit) continue;
      const [, kind, role] = hit;
      // One of each in a district (its forges, its farms), the first found.
      const key = `${r.name}#${quarter}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const [fx, fy] = floorIn(l, r);
      const [plon, plat] = local.tileLL(fx, fy);
      const name = kind === 'gate' ? 'The great gate' : r.name;
      places.push({ id: `${id}/r${places.length}`, kind, name, lon: plon, lat: plat, quarter, about: ABOUT[role ?? kind] ?? '', ...(role ? { role } : {}), z });
    }
  }
  // A name found in more than one district is told with its district ("Brewery, the mushroom farms").
  const count = new Map<string, number>();
  for (const q of places) count.set(q.name, (count.get(q.name) ?? 0) + 1);
  for (const q of places) if ((count.get(q.name) ?? 0) > 1 && q.quarter) q.name = `${q.name}, ${/^The /.test(q.quarter) ? q.quarter.replace(/^The /, 'the ') : `the ${q.quarter.replace(/^./, (c) => c.toLowerCase())}`}`;
  // The districts' names, as the quarters of the halls.
  const quarters = levels.map((l) => {
    const [qlon, qlat] = local.tileLL(l.x0 + Math.floor(l.w / 2), l.y0 + Math.floor(l.h / 2));
    return { name: (l.areas[0] ?? '').split(', ').slice(1).join(', '), lon: qlon, lat: qlat };
  }).filter((q) => q.name);
  const R = (Math.max(x1 - x0, y1 - y0) * TILE_M) / 2;
  const ci = s.culture;
  const named = s.nameEn ?? s.name ?? s.id;
  return {
    id, name: s.deep ? named : p.title ?? `The halls of ${named}`, tier: s.tier, population: s.population, lon, lat, coreM: R * 0.8, radiusM: R,
    walls: false, kindName: s.deep ? 'Hold' : 'Delve', halls: true, quarters, places, walk: walkOf(levels, x0, y0, x1, y1, cx, cy),
    ...(ci !== undefined ? { culture: CULTURES[ci]?.name, cultureIndex: ci } : {}),
    account: [
      `${s.deep ? named : p.title ?? 'The halls'}: the halls of ${s.deep ? 'a hold of the grey dwarves' : `${named}, a delve of the dwarves`}, cut from the living rock, of ${s.population.toLocaleString('en-GB')} souls.`,
      work(places),
    ],
  };
}

/** The fortress at work, as its places show it: its smiths, farmers, pump-keepers and crafts. */
function work(places: SitePlace[]): string {
  const has = (re: RegExp) => places.some((p) => re.test(p.name));
  const parts = [
    has(/^(Forge|Magma forge)/) ? `its smiths at the forges${has(/^Magma forge/) ? ' and over the magma' : ''}` : '',
    has(/^Mushroom farm/) ? 'its farmers among the mushroom beds' : '',
    has(/^(Cistern|Pump station)/) ? 'its pump-keepers at the wheels that lift the water from the cisterns' : '',
    has(/^Workshop/) ? 'its crafts in their workshops' : '',
    has(/^Market hall/) ? 'its merchants in the market hall' : '',
  ].filter(Boolean);
  if (!parts.length) return 'The fortress is at work.';
  return `The fortress is at work: ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0]}.`;
}

/** Whether a tile of a level is open floor (walked on: not rock, a wall, deep water or what stands in the way). */
function openAt(l: PlacedLevel, x: number, y: number): boolean {
  const i = x - l.x0, j = y - l.y0;
  if (i < 0 || j < 0 || i >= l.w || j >= l.h) return false;
  const q = j * l.w + i, g = l.ground[q], o = l.object[q];
  return !!g && !!GROUND_TILES[g]?.pass && (!o || !!OBJECT_TILES[o]?.pass || !!OBJECT_TILES[o]?.toggle);
}

/** The open floor of a room nearest its middle (where one walking there stops). */
function floorIn(l: PlacedLevel, r: PlacedRoom): [number, number] {
  const mx = r.x + Math.floor(r.w / 2), my = r.y + Math.floor(r.h / 2);
  let best: [number, number] = [mx, my], bd = Infinity;
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
    const d = (x - mx) ** 2 + (y - my) ** 2;
    if (d < bd && openAt(l, x, y)) {
      bd = d;
      best = [x, y];
    }
  }
  return best;
}

/**
 * Where one can walk in the halls (the city view's walks follow it): each cell 1.5 m (a tile), its
 * floor open (2), the rock and the walls not (1). Metres east and north of the halls' middle.
 */
function walkOf(levels: PlacedLevel[], x0: number, y0: number, x1: number, y1: number, cx: number, cy: number): NonNullable<SiteInfo['walk']> {
  const w = x1 - x0, h = y1 - y0, data = new Uint8Array(w * h).fill(1);
  for (const l of levels) for (let j = 0; j < l.h; j++) for (let i = 0; i < l.w; i++) {
    if (!openAt(l, l.x0 + i, l.y0 + j)) continue;
    // Grid rows run north from its south-west corner; tiles run south.
    const gx = l.x0 + i - x0, gy = y1 - 1 - (l.y0 + j);
    data[gy * w + gx] = 2;
  }
  return { cell: TILE_M, w, h, x0: (x0 - cx - 0.5) * TILE_M, y0: -(y1 - cy - 0.5) * TILE_M, data };
}

/** Colours of the halls' picture, by ground and by what stands there. */
const GROUND_COLOUR: Record<string, string> = {
  floor_flags: '#9a8f82', cave_floor: '#6d655c', mycelium: '#6a5a7a', water_deep: '#3d6f9a', water_shallow: '#5f8fb0', lava: '#e0561c', bridge: '#b09a78', floor_boards: '#8a7458',
};
const OBJECT_COLOUR: Record<string, string> = {
  wall_stone: '#2c2824', rock_wall: '#2c2824', wall_torch: '#e8a040', door: '#a0784a', door_locked: '#a0784a', mushrooms: '#c8b8d8', millwheel: '#8d6b47',
  forge: '#d06030', anvil: '#4a4a52', brazier: '#e08a30', pillar: '#55504a', statue: '#b5ada0', well: '#5f8fb0',
};

/** The halls drawn from their tiles: the rock dark, the floors, water, magma and the farms' beds. */
export function hallsImage(local: LocalWorld, s: Settlement, radiusM = 0): PlanImage | null {
  const p = hallsOf(local, s);
  if (!p) return null;
  const { levels } = mainLevels(p, s);
  if (!levels.length) return null;
  let { x0, y0, x1, y1 } = boundsOf(levels);
  // The rock about the halls too, as far as the view asks (at least a margin about them); drawn
  // finer for small halls. (Beyond it the city view draws the rock dark.)
  const cx = Math.floor((x0 + x1) / 2), cy = Math.floor((y0 + y1) / 2), r = Math.ceil(radiusM / TILE_M), M = 12;
  const PX = Math.max(x1 - x0, y1 - y0, 2 * r) > 1200 ? 2 : 3;
  x0 = Math.min(x0 - M, cx - r);
  y0 = Math.min(y0 - M, cy - r);
  x1 = Math.max(x1 + M, cx + r);
  y1 = Math.max(y1 + M, cy + r);
  const cv = new OffscreenCanvas((x1 - x0) * PX, (y1 - y0) * PX);
  const g = cv.getContext('2d')!;
  g.fillStyle = '#16131b';
  g.fillRect(0, 0, cv.width, cv.height);
  for (const l of levels) for (let j = 0; j < l.h; j++) for (let i = 0; i < l.w; i++) {
    const q = j * l.w + i, gr = l.ground[q];
    if (!gr) continue;
    const o = l.object[q], on = o ? OBJECT_TILES[o]?.name ?? '' : '';
    const colour = OBJECT_COLOUR[on] ?? (o && !OBJECT_TILES[o]?.pass ? '#7a6f62' : GROUND_COLOUR[GROUND_TILES[gr]?.name ?? ''] ?? '#857a6c');
    g.fillStyle = colour;
    g.fillRect((l.x0 + i - x0) * PX, (l.y0 + j - y0) * PX, PX, PX);
  }
  const sw = local.tileLL(x0, y1), ne = local.tileLL(x1, y0);
  return { id: `${s.id}${HALLS}`, bitmap: cv.transferToImageBitmap(), west: sw[0], south: sw[1], east: ne[0], north: ne[1] };
}
