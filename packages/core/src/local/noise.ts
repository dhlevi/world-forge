/** Chance over the tiles of the local map, the same each time: rough (a hash of the tile), and smooth. */

/** A small hash of a tile, for the walls' wandering and the loose stones. */
export function tileNoise(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** A smooth noise over the tiles (0 to 1). */
export function smoothNoise(x: number, y: number, key: number): number {
  const i = Math.floor(x), j = Math.floor(y), qx = x - i, qy = y - j, ex = qx * qx * (3 - 2 * qx), ey = qy * qy * (3 - 2 * qy);
  const a = tileNoise(i, j, key), b = tileNoise(i + 1, j, key), c = tileNoise(i, j + 1, key), d = tileNoise(i + 1, j + 1, key);
  return (a + (b - a) * ex) * (1 - ey) + (c + (d - c) * ex) * ey;
}
