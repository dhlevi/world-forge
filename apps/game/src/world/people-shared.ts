/**
 * What the people modules share (world/population.ts, people-moves.ts, people-voices.ts): the
 * eight ways out of a tile, a tile's key, and the noisy trades.
 */
import { LOUD } from './senses';

/** Noisy work: the trade, its loudness a tile away, and the noise in words. */
export const NOISY: [RegExp, number, string][] = [
  [/smith|founder/, LOUD.hammer, 'hammering on an anvil'], [/cooper/, 65, 'the knock of a mallet on staves'],
  [/carpenter|joiner|wheelwright|shipwright|boatwright|sawyer/, 60, 'sawing and hammering'], [/mason/, 60, 'the chink of a chisel on stone'],
  [/hawker/, LOUD.shout, 'a hawker crying their wares'], [/tavern|innkeeper|tapster/, 55, 'voices and laughter'], [/weaver/, 50, 'the clack of a loom'],
];
export const DIRS8: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]];
export const tileKey = (x: number, y: number, z: number | null) => `${x},${y},${z ?? 'g'}`;
