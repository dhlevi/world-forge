/** Hauling a heavy thing along the ground (docs/design/crafting.md, Hauling): how much can be moved, and how hard it is. Proposed numbers, to tune in play. */

/** A thing this heavy (kg) can be taken hold of, to be dragged. */
export const HAUL_MIN_KG = 15;
/** A rope to pull by, each one helping, and a mule with a rope to hitch it by (kg more). */
export const ROPE = 1.25, HELPING = 0.75, MULE_KG = 200;
/** Up to this share of what can be moved, it comes with no trouble; past the most, not at all. */
export const EASY = 0.5, MOST = 1.25;

/** What one can drag over level grass (kg), by their weight, Strength, and a little for Athletics. */
export const dragKg = (bodyKg: number, strength: number, athletics = 0): number => bodyKg * (0.5 + strength * 0.08) * (1 + Math.min(100, athletics) / 400);

/**
 * What stands on the map that can be shoved about: its weight (kg), and for what rolls, the share of it
 * felt. Nothing fixed (a hearth, an anvil on its stump, an altar), nor what is lashed or built up.
 */
export const MOVABLE: Readonly<Record<string, { kg: number; roll?: number }>> = {
  boulder: { kg: 260, roll: 0.35 }, barrel: { kg: 70, roll: 0.4 }, crate: { kg: 35 }, chest: { kg: 40 }, sack: { kg: 50 }, urn: { kg: 45 }, bin: { kg: 25 },
  table: { kg: 40 }, trestle: { kg: 25 }, desk: { kg: 50 }, bed: { kg: 50 }, bench: { kg: 18 }, pew: { kg: 45 }, chair: { kg: 6 }, stool: { kg: 3 }, throne: { kg: 300 },
  shelf: { kg: 35 }, bookcase: { kg: 110 }, sideboard: { kg: 80 }, wardrobe: { kg: 90 }, workbench: { kg: 80 }, rack: { kg: 35 }, sawbench: { kg: 25 }, hatstand: { kg: 8 },
  cauldron: { kg: 30 }, bath: { kg: 60 }, brazier: { kg: 40 }, millstone: { kg: 160, roll: 0.5 }, statue: { kg: 600 },
};
/** Low growth and litter that a thing is dragged over, and flattens. */
export const FLATTENED = new Set(['none', 'tall_grass', 'flowers', 'ferns', 'stones', 'mushrooms', 'straw', 'twigs', 'pebbles', 'patch_bare']);

/** How a thing slides over a kind of ground, against grass (more is easier). */
export function slides(ground: string, snowCm: number): number {
  if (/^(ice|snow)$/.test(ground) || snowCm >= 3) return 1.4;
  if (/^(mud|marsh|scree|rock)$/.test(ground)) return 0.7;
  if (/floor|road|path|track|flag|cobble|plank|bridge/.test(ground) && !/forest|needle|jungle/.test(ground)) return 1.1;
  return 1;
}

/** The chance in a hundred to get it moving, by its weight against what can be moved. */
export function haulChance(ratio: number): number {
  if (ratio <= EASY) return 100;
  return ratio > MOST ? 0 : Math.max(5, Math.round(100 - ((ratio - EASY) / (MOST - EASY)) * 95));
}

/** How much slower one walks with it. */
export const haulSlow = (ratio: number): number => 1 + 2.2 * Math.min(MOST, ratio);
