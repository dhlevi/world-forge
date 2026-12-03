/**
 * A settlement's coat of arms for the city view (as the atlas's location title and cartouches show
 * them): a town's barony's own if it is the barony's seat, otherwise arms derived from the
 * barony's; a city of the deep bears its realm's (docs/design/underworld.md).
 */
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import type { Settlement } from '@worldforge/core/gen/settlements';
import { chainOf } from '@worldforge/core/gen/politics';
import { type Arms, vassalArms } from '@worldforge/core/heraldry/arms';
import { CULTURES } from '@worldforge/core/names/cultures';
import { mulberry32 } from '@worldforge/core/gen/rng';

const cache = new Map<string, Arms | null>();
let cacheWorld: unknown = null;

export function siteArms(w: GeneratedWorld, s: Settlement): Arms | null {
  if (cacheWorld !== w) {
    cache.clear();
    cacheWorld = w;
  }
  if (cache.has(s.id)) return cache.get(s.id)!;
  let a: Arms | null = null;
  if (s.deep) {
    const n = w.raster.underworld?.nodes[s.deep.node];
    a = n?.realm !== undefined ? w.raster.underworld?.realms?.[n.realm]?.arms ?? null : null;
  } else {
    const P = w.politics;
    const i = ((Math.floor(((s.lon + 180) / 360) * P.W) % P.W) + P.W) % P.W, j = Math.min(P.H - 1, Math.max(0, Math.floor(((90 - s.lat) / 180) * P.H)));
    const barony = chainOf(P.units, P.baronyOf[j * P.W + i])[0];
    if (barony) a = s.id === barony.seat ? barony.arms : vassalArms(mulberry32(s.seed ^ 0x7a11), barony.arms, CULTURES[barony.culture]?.id ?? 'anglo');
  }
  cache.set(s.id, a);
  return a;
}
