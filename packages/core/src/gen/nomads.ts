/**
 * The nomads (from play, 31 December 2026; generator version 18): peoples who live in camps and go with their herds, or the game. Which
 * peoples do is settled as the world's cultures are (names/culture-map.ts, `nomad`): all those of the steppe, some of the woodlands', the
 * orcs' and the desert's. In their country there are few cities and towns (gen/settlements.ts), and of the Old World's nearly all were
 * built by others and taken: the people of such a town are not those who rule it.
 */
import { type Grid, cellAt, distKm } from './grid';
import { hashString } from './rng';
import type { Settlement } from './settlements';
import type { CultureSpec } from '../names/world-cultures';
import { TEMPLATES } from '../names/cultures';
import { templateFolk } from '../names/bundles';

/** The share of a kind of people that are nomads. */
export const NOMADS: Partial<Record<string, number>> = { steppe: 1, woodland: 0.5, orcish: 0.4, desert: 0.3 };
/** How much farther apart cities and towns stand in a nomad country, in the Old World and the New. */
export const APART = { city: 2.4, town: 2.3, newTown: 1.35 };
/** Of the towns of an Old World nomad country, the share taken from others. */
const TAKEN = 0.85;

/** Whether the hearth `k` of a world is a nomad people's. */
export const isNomad = (seed: string, k: number, template: string): boolean => (hashString(`${seed}#nomad#${k}`) % 1000) / 1000 < (NOMADS[template] ?? 0);

/** The towns of the nomad countries of the Old World: whose they were (`culture`, whose names and houses they keep), and who took them (`rulers`). */
export function takenTowns(settlements: Settlement[], specs: CultureSpec[], culture: Uint8Array, g: Grid): void {
  if (!specs.some((x) => x.nomad)) return;
  for (const s of settlements) {
    if (s.newWorld || s.colony) continue;
    const k = culture[cellAt(g, s.lon, s.lat)];
    if (!specs[k]?.nomad || (hashString(`taken#${s.id}#${s.seed}`) % 1000) / 1000 >= TAKEN) continue;
    let best = -1, bd = Infinity;
    specs.forEach((x, i) => {
      if (x.nomad || x.nw || x.deep) return;
      // (Of men, where there are any near enough: no dwarf hall stands on the plain.)
      const d = distKm(s.lon, s.lat, x.lon, x.lat) * (templateFolk(TEMPLATES[x.template]?.id ?? '') === 'Humans' ? 1 : 2.5);
      if (d < bd) [best, bd] = [i, d];
    });
    if (best < 0) continue;
    s.culture = best;
    s.rulers = k;
  }
}
