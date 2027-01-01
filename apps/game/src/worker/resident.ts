/** One resident of the world, asked for by their id, wherever the wanderer is (game/war/aftermath.ts). */
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import type { LocalWorld } from '@worldforge/core/local/chunk';
import { householdsFor } from '@worldforge/core/people/plan-residents';
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { findSite } from './sites';
import { lookFor } from './people';
import { buildingsOf, withTies } from './ties';
import type { KnownResident } from './protocol';

/** A resident of a plan by their id ("<building>#<household>#<member>"), as they live there, with the looks they have (worker/people.ts). */
export function residentBy(w: GeneratedWorld, local: LocalWorld, id: string): KnownResident | null {
  const [bid, h, m] = id.split('#'), s = findSite(local.towns, bid.split('/')[0]);
  if (!s) return null;
  const all = buildingsOf(local.planFeatures(s)), f = all.find((x) => String(x.properties.bid) === bid);
  if (!f) return null;
  const v = s.tier === 'village' ? { lon: s.lon, lat: s.lat, kind: String(s.kind ?? 'farming'), population: s.population, name: s.name ?? '' } : undefined;
  const hh = withTies(bid, householdsFor(w, f, all, v))[Number(h)], p = hh?.members[Number(m)];
  if (!p) return null;
  const fine = hh.means === 'rich' || hh.means === 'comfortable';
  return { name: p.name, given: p.given, female: p.female, age: p.age, trade: p.trade, look: lookFor(w.raster.seed, p.culture, p, fine ? 'fine' : 'plain', mulberry32(hashString(`${w.raster.seed}#looks#${id}`))) };
}
