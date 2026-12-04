/**
 * The cities of the deep as settlements (docs/design/underworld.md, U3): every city of a deep people
 * (gen/deep-peoples.ts) made a settlement of its own, laid out in its cavern at the deep's level
 * (local/deep.ts, local/chunk.ts), by the people who built it:
 *
 * - **Shadow elves:** a town plan of streets and buildings (a round town, its spires and walled
 *   houses), walled if it is a city.
 * - **Deep gnomes:** a warren: a crowded town of winding lanes (a hill town's plan), never walled.
 * - **Fungus folk:** a ring: round lodges about an open dancing ground (a tribal village's plan).
 * - **Grey dwarves:** a hold of carved halls, laid out as a delve is (local/under.ts), not a plan.
 *
 * Made from the Underworld alone, after everything else, so nothing above changes. The cities are
 * not among the world's settlements (they are not on the travel map of the land), only here.
 */
import type { Underworld } from '../gen/underworld';
import { DMath } from '../dmath';
import type { Settlement, Tier, VillageKind } from '../gen/settlements';
import type { CityLayout } from './layout';
import { SETTLEMENTS as S } from '../gen/config';
import { hashString } from '../gen/rng';
import { CULTURES } from '../names/cultures';
import { deepBranches } from '../gen/deep-branches';

/** The levels of the upper and the lower deep (as local/deep.ts). */
const Z: readonly [number, number] = [-120, -320];

/** How a people builds: its tier by numbers, its layout, its kind of village, walls. */
const BUILT: Record<string, { layout: CityLayout; village?: VillageKind; walls: boolean; dense: number }> = {
  shadowelf: { layout: 'radial', walls: true, dense: 1.3 },
  deepgnome: { layout: 'organic', walls: false, dense: 1.8 },
  fungusfolk: { layout: 'organic', village: 'tribal', walls: false, dense: 1 },
  greydwarf: { layout: 'grid', walls: true, dense: 1.5 },
};

/** The id of the city in a cavern of the deep. */
export const deepTownId = (node: number) => `deeptown${node}`;

/** The cities of the deep, as settlements laid out in their caverns. */
export function deepTowns(u: Underworld): Settlement[] {
  const out: Settlement[] = [];
  for (const n of u.nodes) {
    if (!n.city || n.people === undefined) continue;
    const tpl = CULTURES[n.people]?.id ?? '';
    const b = BUILT[tpl];
    if (!b) continue;
    const pop = n.city.pop;
    // A fungus folk ring is a village whatever its numbers; the others by their numbers.
    const tier: Tier = b.village ? 'village' : pop >= 8000 ? 'city' : pop >= 1200 ? 'town' : 'village';
    const density = (tier === 'village' ? S.villageDensityPerHa : S.cityDensityPerHa) * b.dense;
    // (The greatest cities are laid out at the size of a large one: a cavern holds only so much.)
    const coreM = Math.sqrt(((Math.min(pop, 25000) / density) * 10000) / Math.PI);
    const seed = hashString(`deeptown#${n.id}#${n.seed}`);
    out.push({
      // (Named in English, as the travel map of the deep names it.)
      id: deepTownId(n.id), name: n.city.en, nameEn: n.city.en, ...(n.city.name !== n.city.en ? { nameOld: n.city.name } : {}), tier, ...(b.village ? { kind: b.village } : {}),
      culture: n.people, lon: n.lon, lat: n.lat, population: pop, coreM,
      // No fields: the cavern ends a little beyond the houses.
      radiusM: coreM * 1.25 + 40,
      walls: b.walls && tier !== 'village', citadel: n.city.capital && tier === 'city', coastal: false, river: false, seed,
      layout: b.layout, deep: { node: n.id, z: Z[n.tier], people: tpl },
    });
  }
  return out;
}

/**
 * The hamlets of the deep (U9: gen/deep-branches.ts), as settlements: each in a small hall of its
 * own at the end of a side passage off a tunnel, at the tunnel's level, built as its people build
 * a village (a fungus folk ring; the others' houses about a few mushroom farms).
 */
export function deepHamlets(u: Underworld): Settlement[] {
  const out: Settlement[] = [];
  for (const b of deepBranches(u)) {
    if (b.kind !== 'hamlet' || b.people === undefined) continue;
    const tpl = CULTURES[b.people]?.id ?? '';
    const bb = BUILT[tpl];
    if (!bb) continue;
    const pop = b.population ?? 60;
    const coreM = Math.sqrt(((pop / (S.villageDensityPerHa * bb.dense)) * 10000) / Math.PI);
    out.push({
      id: `deeph${b.ti}s${b.k}`, name: b.name, nameEn: b.name, tier: 'village', kind: 'deephamlet',
      culture: b.people, lon: b.lon, lat: b.lat, population: pop, coreM, radiusM: Math.max(45, coreM * 1.25 + 30),
      walls: false, citadel: false, coastal: false, river: false, seed: hashString(`deeph#${b.id}`),
      deep: { node: -1, z: Z[u.tunnels[b.ti].tier === 1 ? 1 : 0], people: tpl, hamlet: true },
    });
  }
  return out;
}

/** The settlements of the deep: its cities, and its hamlets (U9). */
export function deepSettlements(u: Underworld): Settlement[] {
  return [...deepTowns(u), ...deepHamlets(u)];
}

/**
 * The floor of a deep city's cavern, in the plan's local metres about its middle: a rough round
 * hall a little wider than the town (the same shape every time).
 */
export function deepCave(s: Pick<Settlement, 'radiusM' | 'seed'>): (p: [number, number]) => boolean {
  const ph = [(s.seed % 997) / 997 * 6.28, (s.seed % 991) / 991 * 6.28, (s.seed % 983) / 983 * 6.28];
  const R = s.radiusM * 1.12;
  return (p) => {
    const a = DMath.atan2(p[1], p[0]);
    const r = R * (1 + 0.08 * DMath.sin(3 * a + ph[0]) + 0.05 * DMath.sin(5 * a + ph[1]) + 0.03 * DMath.sin(9 * a + ph[2]));
    return p[0] * p[0] + p[1] * p[1] < r * r;
  };
}
