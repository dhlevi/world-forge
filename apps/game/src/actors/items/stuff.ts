/**
 * What a made thing is made of (docs/design/crafting.md, What a thing is made of): the wood of the
 * tree it came from, or the stone of the place (stage 2). The stuff names the thing ("pine planks",
 * "an oak bowl") and changes its worth a little: hard woods more, soft and light woods less.
 *
 * The tree kinds of the local map (core local/trees.ts) are broad (a broadleaf, a conifer), so each
 * felled tree is taken as one of the woods of its kind, the same for the same tile every time.
 *
 * Proposed numbers, to tune in play.
 */
import { hashString } from '@worldforge/core/gen/rng';

export interface StuffDef {
  /** As it is said before a thing's name ("oak"). */
  word: string;
  /** Its worth against a common wood (1). */
  worth: number;
  /** Wood, stone, or a gem's kind (an uncut stone's, and the gemstone cut from it). */
  kind: 'wood' | 'stone' | 'gem';
  /** A gem's name for more than one ("rubies"). */
  plural?: string;
  /** A gem's: steps its cut gemstone's quality is raised (or lowered) from the cutting's (an anchor of imbuing). */
  grade?: number;
}

export const STUFF: Record<string, StuffDef> = {
  oak: { word: 'oak', worth: 1.4, kind: 'wood' },
  ash: { word: 'ash', worth: 1.25, kind: 'wood' },
  beech: { word: 'beech', worth: 1.15, kind: 'wood' },
  elm: { word: 'elm', worth: 1.1, kind: 'wood' },
  maple: { word: 'maple', worth: 1.2, kind: 'wood' },
  walnut: { word: 'walnut', worth: 1.6, kind: 'wood' },
  lime: { word: 'limewood', worth: 1.1, kind: 'wood' },
  pine: { word: 'pine', worth: 1, kind: 'wood' },
  spruce: { word: 'spruce', worth: 0.95, kind: 'wood' },
  fir: { word: 'fir', worth: 0.95, kind: 'wood' },
  larch: { word: 'larch', worth: 1.1, kind: 'wood' },
  cedar: { word: 'cedar', worth: 1.3, kind: 'wood' },
  birch: { word: 'birch', worth: 1, kind: 'wood' },
  palm: { word: 'palmwood', worth: 0.8, kind: 'wood' },
  teak: { word: 'teak', worth: 1.6, kind: 'wood' },
  mahogany: { word: 'mahogany', worth: 1.7, kind: 'wood' },
  ebony: { word: 'ebony', worth: 2.2, kind: 'wood' },
  mangrove: { word: 'mangrove', worth: 0.9, kind: 'wood' },
  deadwood: { word: 'weathered', worth: 0.7, kind: 'wood' },
  // Stone (stage 2): worth more than wood for the work in it.
  granite: { word: 'granite', worth: 1.4, kind: 'stone' },
  limestone: { word: 'limestone', worth: 1.2, kind: 'stone' },
  sandstone: { word: 'sandstone', worth: 1.1, kind: 'stone' },
  slate: { word: 'slate', worth: 1.2, kind: 'stone' },
  basalt: { word: 'basalt', worth: 1.3, kind: 'stone' },
  marble: { word: 'marble', worth: 3, kind: 'stone' },
  // Gems (crafting.md, Mining for metals and gems): mined uncut, cut at a jeweller's bench into a gemstone of their kind.
  diamond: { word: 'diamond', plural: 'diamonds', worth: 4, kind: 'gem', grade: 1 },
  ruby: { word: 'ruby', plural: 'rubies', worth: 2.5, kind: 'gem', grade: 1 },
  sapphire: { word: 'sapphire', plural: 'sapphires', worth: 2.5, kind: 'gem', grade: 1 },
  emerald: { word: 'emerald', plural: 'emeralds', worth: 2.2, kind: 'gem', grade: 1 },
  opal: { word: 'opal', plural: 'opals', worth: 1.5, kind: 'gem' },
  topaz: { word: 'topaz', plural: 'topazes', worth: 1.2, kind: 'gem' },
  garnet: { word: 'garnet', plural: 'garnets', worth: 0.8, kind: 'gem' },
  amethyst: { word: 'amethyst', plural: 'amethysts', worth: 0.8, kind: 'gem' },
  quartz: { word: 'rock crystal', plural: 'rock crystals', worth: 0.25, kind: 'gem', grade: -1 },
};

/** The gems of a mine's veins (with how often each is met), the deep's crystals, and those only deep down. */
export const MINE_GEMS: [string, number][] = [['quartz', 4], ['garnet', 3], ['amethyst', 3], ['topaz', 2], ['opal', 1], ['emerald', 1], ['sapphire', 1], ['ruby', 1]];
export const CRYSTAL_GEMS: [string, number][] = [['quartz', 6], ['amethyst', 3], ['topaz', 1], ['opal', 0.5]];
export const DEEP_GEMS: [string, number][] = [['diamond', 0.6]];

/** The woods of each tree kind of the local map, with how often each is met. */
const WOODS_OF: Record<string, [string, number][]> = {
  broadleaf: [['oak', 4], ['beech', 3], ['ash', 3], ['elm', 2], ['maple', 2], ['lime', 1], ['walnut', 1]],
  conifer: [['pine', 4], ['spruce', 3], ['fir', 2], ['larch', 2], ['cedar', 1]],
  birch: [['birch', 1]],
  palm: [['palm', 1]],
  jungle: [['teak', 3], ['mahogany', 3], ['ebony', 1]],
  mangrove: [['mangrove', 1]],
  dead: [['deadwood', 1]],
};

/** The wood of a tree of a kind (its short name: "broadleaf") standing on a tile: the same each time. */
export function woodOf(treeKind: string, x: number, y: number): string {
  const list = WOODS_OF[treeKind] ?? [['pine', 1]];
  const total = list.reduce((t, [, w]) => t + w, 0);
  let r = (hashString(`wood:${treeKind}:${x},${y}`) % 10000) / 10000 * total;
  for (const [id, w] of list) if ((r -= w) < 0) return id;
  return list[0][0];
}

/** The stones of a country, where its ground does not say: one stone over each stretch of some 3 km. */
const STONES: [string, number][] = [['granite', 4], ['limestone', 4], ['sandstone', 3], ['slate', 2], ['basalt', 1], ['marble', 0.4]];
/** Tiles to a stretch of country with one stone (about 3 km). */
const STONE_SPAN = 2048;

/**
 * The stone of a boulder or rock on a tile: what the ground shows (banded red rock is sandstone,
 * old lava basalt), else the stone of that stretch of country, the same each time.
 */
export function stoneOf(ground: string, x: number, y: number): string {
  if (ground === 'sandstone') return 'sandstone';
  if (/^lava/.test(ground)) return 'basalt';
  const total = STONES.reduce((t, [, w]) => t + w, 0);
  let r = ((hashString(`stone:${Math.floor(x / STONE_SPAN)},${Math.floor(y / STONE_SPAN)}`) % 10000) / 10000) * total;
  for (const [id, w] of STONES) if ((r -= w) < 0) return id;
  return STONES[0][0];
}

/** The word for a thing's stuff ("oak"), or nothing. */
export const stuffWord = (id: string | undefined): string => (id ? STUFF[id]?.word ?? id : '');

/** What a thing's stuff does to its worth. */
export const stuffWorth = (id: string | undefined): number => (id ? STUFF[id]?.worth ?? 1 : 1);

/** How decoration is told and what it adds to a thing's worth (crafting.md, Decoration; 1 to 3). */
export const DECOR: Record<number, { word: string; worth: number }> = {
  1: { word: 'roughly carved', worth: 1.2 },
  2: { word: 'carved', worth: 1.5 },
  3: { word: 'finely carved', worth: 2 },
};
