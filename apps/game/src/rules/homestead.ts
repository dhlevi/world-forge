/**
 * Homesteading (docs/design/homestead.md, H2; the user's design, 21 December 2026): the numbers of
 * a homestead staked, and of the buildings planned, hauled for and built. Proposed, to tune in play.
 */
import type { RoofMaterial } from '@worldforge/core/local/roofs';

/** A homestead's ground: so many tiles about its heart; and so far apart two homesteads of the wanderer's must be (m). */
export const HOME_R = 24, HOME_APART_M = 1500;
/** The most hours of building in one go (more is done by going on). */
export const SESSION_H = 4;
/** Each helper at the work (one following the wanderer) adds so much again, up to so many helpers. */
export const HELPER = 0.75, HELPERS_MOST = 3;
/** Minutes to lay out a plan, and more for each stump or bush cleared from its ground. */
export const LAYOUT_MIN = 20, CLEAR_MIN = 10;

/** A stage of a building's work: done up to a share of its hours, and the materials it takes all told (a key may name kinds that serve alike: "reeds|straw"). */
export interface BuildPhase {
  upTo: number;
  needs: Record<string, number>;
  what: string;
}

/** A kind of building: its size (walls included), skill and hours, what it is made of, and the tools of the work. */
export interface BuildingKind {
  id: string;
  name: string;
  w: number;
  h: number;
  skill: string;
  dc: number;
  hours: number;
  /** The wall object, the floor's ground, and the roof. */
  wall: string;
  floor: string;
  roof: RoofMaterial;
  /** How much of the difference between the air outside and a cellar's mild air it keeps out, with no fire (0 to 1). */
  keeps: number;
  phases: BuildPhase[];
  /** The tools that do the work (one of them, by how slow each is: 1 the right one), those that speed it, and how slow with bare hands (if it can be). */
  tools: [string, number][];
  speed: [string, number][];
  bare?: number;
  /** What goes wrong on a fumble. */
  mishap: string;
  about: string;
}

/** The kinds, at their middling size (five paces by five). */
const KINDS: Omit<BuildingKind, 'w' | 'h'>[] = [
  {
    id: 'log_cabin', name: 'log cabin', skill: 'carpentry', dc: 25, hours: 60, wall: 'wall_log', floor: 'floor_earth', roof: 'shingle', keeps: 0.4,
    phases: [
      { upTo: 0.7, needs: { log: 12 }, what: 'the walls, log on notched log' },
      { upTo: 1, needs: { pole: 6, bark: 12 }, what: 'the roof, poles and bark' },
    ],
    tools: [['axe', 1], ['hatchet', 1.3], ['stone_axe', 1.8]],
    speed: [['adze', 0.85], ['auger', 0.9], ['saw', 0.9]],
    mishap: 'A log slips and catches your arm.',
    about: 'Notched logs and a roof of poles and bark: quick to raise where there are trees.',
  },
  {
    id: 'stone_hut', name: 'stone hut', skill: 'masonry', dc: 30, hours: 90, wall: 'wall_stone', floor: 'floor_earth', roof: 'thatch', keeps: 0.35,
    phases: [
      { upTo: 0.8, needs: { stone_block: 20, mud: 10 }, what: 'the walls, blocks bedded in mud' },
      { upTo: 1, needs: { pole: 6, 'reeds|straw': 12 }, what: 'the roof, poles and thatch' },
    ],
    tools: [['hammer', 1], ['pick', 1.3], ['stone_hammer', 1.5]],
    speed: [['chisel', 0.85], ['wedges', 0.95]],
    mishap: 'A block slips and catches your arm.',
    about: 'Blocks of stone bedded in mud, under thatch: slow and heavy work, and it will stand for ever.',
  },
  {
    id: 'mud_hut', name: 'mud-brick hut', skill: 'masonry', dc: 15, hours: 45, wall: 'wall_adobe', floor: 'floor_earth', roof: 'thatch', keeps: 0.5,
    phases: [
      { upTo: 0.75, needs: { mud_brick: 60, mud: 10 }, what: 'the walls, brick on brick' },
      { upTo: 1, needs: { pole: 6, 'reeds|straw': 12 }, what: 'the roof, poles and thatch' },
    ],
    tools: [['shovel', 1], ['spade', 1], ['wooden_spade', 1.1]],
    speed: [],
    bare: 1.4,
    mishap: 'A course of bricks slumps onto your arm.',
    about: 'Sun-dried bricks laid in mud, under thatch: the easiest to build, once the bricks are dry.',
  },
  {
    id: 'byre', name: 'byre', skill: 'carpentry', dc: 20, hours: 32, wall: 'wall_log', floor: 'floor_earth', roof: 'thatch', keeps: 0.25,
    phases: [
      { upTo: 0.6, needs: { log: 8 }, what: 'the walls, logs set with gaps between' },
      { upTo: 1, needs: { pole: 6, 'reeds|straw': 8 }, what: 'the roof, poles and thatch' },
    ],
    tools: [['axe', 1], ['hatchet', 1.3], ['stone_axe', 1.8]],
    speed: [['adze', 0.85], ['saw', 0.9]],
    mishap: 'A log slips and catches your arm.',
    about: 'A rough shed of logs under thatch, for beasts: leave its door open to their pen, and they come in out of the frost.',
  },
];

/** The sizes a building may have: paces by paces, and its materials and hours against the middling size (by the length of its walls). */
const SIZES: { tag: string; word: string; w: number; h: number; by: number }[] = [
  { tag: '_small', word: 'small ', w: 4, h: 4, by: 11 / 15 },
  { tag: '', word: '', w: 5, h: 5, by: 1 },
  { tag: '_large', word: 'large ', w: 7, h: 5, by: 19 / 15 },
  { tag: '_great', word: 'great ', w: 9, h: 7, by: 27 / 15 },
];

export const BUILDINGS: Record<string, BuildingKind> = Object.fromEntries(KINDS.flatMap((k) => SIZES.map((z) => {
  const id = `${k.id}${z.tag}`;
  const phases = k.phases.map((p) => ({ ...p, needs: Object.fromEntries(Object.entries(p.needs).map(([d, n]) => [d, Math.ceil(n * z.by - 1e-9)])) }));
  return [id, { ...k, id, name: `${z.word}${k.name}`, w: z.w, h: z.h, hours: Math.round(k.hours * z.by), phases }];
})));

// ---- Furniture, and the hearth (H3) -------------------------------------------------------------

/** A piece made for a homestead, where it stands: its map object, skill, hours, materials and tools. */
export interface PieceKind {
  id: string;
  name: string;
  object: string;
  skill: string;
  dc: number;
  hours: number;
  needs: Record<string, number>;
  tools: [string, number][];
  bare?: number;
  /** The bench it serves as (rules/crafting.ts, BENCHES), for the recipes done or helped there. */
  bench?: string;
  /** A part of a wall between rooms. */
  room?: 'wall' | 'door';
  about: string;
}

/** Cutting a doorway through the wall of a finished house (into the open, or into one built against it): hours, and the tools. */
export const DOORWAY_H = 3, DOORWAY_TOOLS: [string, number][] = [['axe', 1], ['pick', 1], ['saw', 1], ['hammer', 1.3], ['hatchet', 1.3], ['stone_axe', 1.8], ['stone_hammer', 1.8]];

const WOODWORK: [string, number][] = [['saw', 1], ['axe', 1.2], ['hatchet', 1.4], ['stone_axe', 2]];
const STONEWORK: [string, number][] = [['chisel', 1], ['hammer', 1.3], ['pick', 1.5], ['stone_hammer', 1.7]];
const W = (id: string, name: string, object: string, dc: number, hours: number, needs: Record<string, number>, about: string, o: Partial<PieceKind> = {}): PieceKind => ({ id, name, object, skill: 'carpentry', dc, hours, needs, tools: WOODWORK, about, ...o });

export const PIECES: Record<string, PieceKind> = Object.fromEntries([
  W('hearth', 'stone hearth', 'fire_out', 10, 3, { stone: 24 }, 'A ring and back of stones for a fire indoors: it warms the house, and cooks.', { skill: 'masonry', tools: [], bare: 1 }),
  W('brick_hearth', 'mud-brick hearth', 'fire_out', 10, 3, { mud_brick: 12, mud: 2 }, 'A low hearth of mud bricks: it warms the house, and cooks.', { skill: 'masonry', tools: [], bare: 1 }),
  W('bed', 'bed', 'bed', 20, 5, { plank: 4, 'reeds|straw': 3 }, 'A bed of planks with a mattress of reeds: the best sleep there is.'),
  W('brick_bed', 'mud-brick sleeping bench', 'bed', 10, 4, { mud_brick: 12, 'reeds|straw': 4 }, 'A bench of bricks spread deep with reeds: as good as a bed, with no carpentry.', { skill: 'masonry', tools: [], bare: 1 }),
  W('partition', 'length of inner wall', 'wall_plank', 10, 2, { plank: 2, pole: 1 }, 'A pace of boarded wall within the house, to part one room from another.', { room: 'wall' }),
  W('inner_door', 'inner door', 'door', 15, 3, { plank: 2, cord: 1 }, 'A door in an inner wall: it goes between two lengths of wall.', { room: 'door' }),
  W('stool', 'stool', 'stool', 10, 1.5, { wood_block: 1, stick: 3 }, 'Three legs and a seat.'),
  W('chair', 'chair', 'chair', 20, 3, { plank: 2 }, 'A chair with a back to it.'),
  W('bench', 'bench', 'bench', 10, 2, { plank: 2 }, 'A plain bench.'),
  W('table', 'table', 'table', 15, 4, { plank: 4 }, 'A table of planks.'),
  W('shelf', 'shelf', 'shelf', 15, 2, { plank: 2 }, 'Shelves against the wall: they hold forty litres.'),
  W('chest', 'chest', 'chest', 25, 6, { plank: 5 }, 'A stout chest: it holds a hundred and twenty litres.'),
  W('stone_table', 'stone table', 'table', 20, 5, { stone_block: 3 }, 'A slab on two blocks. Nobody will carry it off.', { skill: 'masonry', tools: STONEWORK }),
  W('stone_bench', 'stone bench', 'bench', 15, 3, { stone_block: 2 }, 'A block squared for a seat.', { skill: 'masonry', tools: STONEWORK }),
  W('workbench', 'workbench', 'workbench', 20, 6, { plank: 5, wood_block: 2 }, 'A carpenter\'s bench of one\'s own: carpentry goes easier and quicker at it (bring your own tools).', { bench: 'carpenter' }),
  W('banker', 'mason\'s banker', 'workbench', 15, 4, { stone_block: 2, plank: 2 }, 'A bench to dress stone on: masonry goes easier and quicker at it (bring your own tools).', { skill: 'masonry', tools: STONEWORK, bench: 'mason' }),
  W('loom', 'loom', 'rack', 30, 14, { pole: 4, plank: 3, cord: 4 }, 'A standing loom: cloth is woven at it, as at a weaver\'s.', { bench: 'loom' }),
  W('wheel', 'spinning wheel', 'sawbench', 35, 10, { plank: 2, wood_block: 2, cord: 2 }, 'A great wheel turned by hand: wool, flax and cotton are spun at it, quicker than with a spindle, and it needs none.', { bench: 'wheel' }),
  W('mill', 'pair of millstones', 'millstone', 25, 6, { millstone: 2, pole: 2 }, 'Two dressed stones, one turned on the other by a pole: grain is ground at it, and quicker than at a quern.', { skill: 'masonry', tools: STONEWORK, bench: 'mill' }),
].map((p) => [p.id, p]));

/** A hearth: the hours an armful of firewood burns, the most armfuls laid on at once, and what else burns in it (in armfuls). */
export const HEARTH_H = 3, HEARTH_MOST = 5;
export const FUEL: Record<string, number> = { firewood: 1, wood_block: 0.7 };
/** The mild air a closed house drifts to with no fire (°C), and what a burning hearth brings it to, and how nearly. */
export const HOUSE_C = 12, HEARTH_C = 20, HEARTH_SHARE = 0.85;

// ---- Hired hands (H3) ---------------------------------------------------------------------------

/** Who will hire out to build, what they ask a day (copper, before the town's wages), and the skill they bring to the work. */
export const HAND_TRADES: [RegExp, { wage: number; skill: string | null }][] = [
  [/carpenter|joiner|wright\b|sawyer/i, { wage: 18, skill: 'carpentry' }],
  [/mason|bricklayer|stonecutter|quarr/i, { wage: 18, skill: 'masonry' }],
  [/labourer|farm ?hand|porter|woodcutter|lumber|thatcher|digger|dockhand|drover|servant|ploughman/i, { wage: 12, skill: null }],
];
/** What a hired hand fetches to a building's site in an hour, of what lies about the homestead (kg). */
export const HAND_HAUL = 120;
/** Days they hire for; the most at once; the farthest homestead they will walk to (km); the hours a day they work left to themselves. */
export const HIRE_DAYS = [3, 7, 14], HANDS_MOST = 3, HAND_KM = 60, HAND_HOURS = 8;
/** What a hand adds at the wanderer's side: a craftsman at their own craft more than another. */
export const HAND_CRAFT = 1.1;

/** How much faster the work goes for skill (0.7 at none to 1.5 at a hundred). */
export const skillPace = (skill: number): number => 0.7 + Math.min(100, Math.max(0, skill)) * 0.008;

/** The materials a kind needs all told, by item. */
export function needsOf(k: BuildingKind): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of k.phases) for (const [id, n] of Object.entries(p.needs)) out[id] = (out[id] ?? 0) + n;
  return out;
}

/** How many of a material a building needs to have been used by a share of the work done. */
export function usedBy(k: BuildingKind, def: string, progress: number): number {
  let from = 0, n = 0;
  for (const p of k.phases) {
    const want = p.needs[def] ?? 0;
    if (want) n += Math.ceil(want * Math.max(0, Math.min(1, (progress - from) / (p.upTo - from))) - 1e-9);
    from = p.upTo;
  }
  return n;
}

/** How far the work can go with the materials there are (used and at the site), from a share done. */
export function reachable(k: BuildingKind, has: Record<string, number>): number {
  let from = 0;
  for (const p of k.phases) {
    let share = 1;
    for (const [def, want] of Object.entries(p.needs)) {
      const before = usedBy(k, def, from), got = Math.max(0, (has[def] ?? 0) - before);
      share = Math.min(share, got / want);
    }
    if (share < 1) return from + (p.upTo - from) * share;
    from = p.upTo;
  }
  return 1;
}

/** The kinds a material's key names. */
export const altsOf = (key: string): string[] => key.split('|');
