/**
 * What the country about a spot would give a settlement (docs/design/settlements.md; rules/village.ts): how much of it, within a couple of
 * kilometres, is land for the plough, for grazing, woods, water and bare stone; and whether there is anything in the stone.
 */
import { Biome } from '@worldforge/core/gen/biomes';
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import type { LocalWorld } from '@worldforge/core/local/chunk';
import type { Gives } from '../rules/village';

/** Tiles from one look to the next, and how many each way. */
const STEP = 160, N = 6;
/** What each kind of country is: for the plough, for grazing, woods. */
const LAND: Partial<Record<Biome, [number, number, number]>> = {
  [Biome.Grassland]: [0.75, 0.9, 0.05], [Biome.TemperateForest]: [0.55, 0.4, 0.9], [Biome.Riparian]: [0.85, 0.7, 0.4], [Biome.Shrubland]: [0.35, 0.7, 0.15], [Biome.Savanna]: [0.4, 0.8, 0.15], [Biome.TropicalDryForest]: [0.5, 0.4, 0.7],
  [Biome.TemperateRainforest]: [0.35, 0.3, 1], [Biome.TropicalRainforest]: [0.3, 0.15, 1], [Biome.BorealForest]: [0.15, 0.25, 1], [Biome.MontaneForest]: [0.15, 0.4, 0.8], [Biome.Wetland]: [0.15, 0.3, 0.2], [Biome.Mangrove]: [0.05, 0.05, 0.6],
  [Biome.ColdDesert]: [0.08, 0.5, 0], [Biome.HotDesert]: [0.02, 0.12, 0], [Biome.Tundra]: [0, 0.3, 0], [Biome.Alpine]: [0, 0.3, 0.05],
};

export function landGives(l: LocalWorld, x: number, y: number): Gives {
  const sp = l.towns.sampler, r = l.world.raster, g: Gives = { field: 0, graze: 0, wood: 0, water: 0, stone: 0, ore: null };
  let n = 0;
  for (let j = -N; j <= N; j++) for (let i = -N; i <= N; i++) {
    if (i * i + j * j > N * N) continue;
    n++;
    const tx = x + i * STEP, ty = y + j * STEP, ll = l.tileLL(tx, ty), h = sp.height(ll[0], ll[1], 0.004);
    if (sp.isWater(ll[0], ll[1], h)) {
      g.water++;
      continue;
    }
    const bank = sp.riverBank(ll[0], ll[1], 200), a = ((Math.floor(((ll[0] + 180) / 360) * r.W) % r.W) + r.W) % r.W, b = Math.min(r.H - 1, Math.max(0, Math.floor(((90 - ll[1]) / 180) * r.H)));
    if (bank) g.water += 0.4;
    if (l.craggy(tx, ty, ll)) {
      g.stone++;
      g.graze += 0.1;
      continue;
    }
    const [field, graze, wood] = LAND[r.biome[b * r.W + a] as Biome] ?? [0, 0, 0], high = Math.max(0, 1 - Math.max(0, h - 500) / 1200);
    // (By a river the soil is better; high up there is little of it, and more of what is under it.)
    g.field += Math.min(1, field * (bank ? 1.2 : 1)) * high;
    g.graze += graze;
    g.wood += wood;
    g.stone += (1 - high) * 0.5;
  }
  for (const k of ['field', 'graze', 'wood', 'water', 'stone'] as const) g[k] = Math.round((Math.min(n, g[k]) / n) * 100) / 100;
  // What is in the stone, if there is stone: the same for all the country about.
  const ro = mulberry32(hashString(`${r.seed}#ore#${Math.floor(x / 2000)}#${Math.floor(y / 2000)}`));
  if (ro() < Math.min(0.75, 0.06 + g.stone * 3)) {
    const u = ro();
    g.ore = u < 0.42 ? 'iron' : u < 0.66 ? 'coal' : u < 0.82 ? 'copper' : u < 0.92 ? 'tin' : 'silver';
  }
  return g;
}
