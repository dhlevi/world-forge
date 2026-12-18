/**
 * The towns and cities of the world, and the roads between them, as illness sees them
 * (game/sickness/epidemics.ts; docs/design/illness.md, People and the towns): each with its people, its
 * sanitation (core people/town.ts) and its neighbours by road, with how busy each road is (a road
 * busier than a track, between larger places busier). Made once for a world, and kept. The
 * sanitation is worked out from the place itself (its size, climate, water, walls and roads), not
 * its realm's wealth or wars, which the full account of a town (people/town-context.ts) would take
 * seconds over for the whole world.
 */
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import { townStats } from '@worldforge/core/people/town';
import type { TownNode } from './protocol';
import { marketGraph } from './markets';

let forWorld: GeneratedWorld | null = null;
let graph: TownNode[] = [];

/** How much a road carries, by its class (core gen/settlements.ts). */
const ROAD_WEIGHT: Record<string, number> = { major: 1, minor: 0.6, track: 0.3 };

export function townGraph(w: GeneratedWorld): TownNode[] {
  if (forWorld === w) return graph;
  forWorld = w;
  const list = w.settlements.filter((s) => !s.delve);
  const index = new Map(list.map((s, i) => [s.id, i]));
  const roads = new Map<string, number>();
  for (const f of w.roads.features) for (const e of [f.properties.a, f.properties.b]) if (e) roads.set(e, (roads.get(e) ?? 0) + 1);
  const R = w.raster;
  graph = list.map((s) => {
    const c = Math.min(R.H - 1, Math.max(0, Math.floor(((90 - s.lat) / 180) * R.H))) * R.W + ((Math.floor(((s.lon + 180) / 360) * R.W) % R.W) + R.W) % R.W;
    const san = townStats({
      seed: R.seed, id: s.id, name: s.name ?? '', tier: s.tier, kind: s.kind, population: s.population, coastal: s.coastal, river: s.river, walls: s.walls,
      culture: 0, minorities: [], atWar: false, gov: 'none', capital: false, koppen: R.koppen[c], roads: roads.get(s.id) ?? 0, university: s.university,
    }).sanitation.value;
    return { id: s.id, name: s.name ?? s.id, tier: s.tier, pop: s.population, lon: s.lon, lat: s.lat, san: Math.round(san), ...(s.coastal ? { port: true } : {}), nb: [] };
  });
  for (const f of w.roads.features) {
    const a = index.get(f.properties.a), b = index.get(f.properties.b);
    if (a === undefined || b === undefined || a === b) continue;
    const big = Math.sqrt(graph[a].pop * graph[b].pop);
    const traffic = Math.min(1, (ROAD_WEIGHT[f.properties.cls] ?? 0.4) * Math.min(1, 0.3 + big / 20000));
    const add = (x: number, y: number) => {
      const e = graph[x].nb.find((n) => n[0] === y);
      if (e) e[1] = Math.max(e[1], traffic);
      else graph[x].nb.push([y, Math.round(traffic * 100) / 100]);
    };
    add(a, b);
    add(b, a);
  }
  // The sea lanes between ports (worker/markets.ts), with the days' sailing (water.md, W5).
  const mk = marketGraph(w);
  for (const m of mk) {
    const a = index.get(m.id);
    if (a === undefined) continue;
    for (const [j, km, sea] of m.nb) {
      const b = sea === 1 ? index.get(mk[j]?.id ?? '') : undefined;
      if (b === undefined || b === a) continue;
      (graph[a].sea ??= []).push([b, Math.max(1, Math.ceil(km / 140))]);
    }
  }
  return graph;
}
