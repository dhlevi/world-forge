/**
 * How a settlement's people regard each school of magic (docs/design/magic.md, Stage M2), from the
 * faith they keep: worked out here, where the world's lore is, and sent with the site's other news.
 */
import { worldLore } from '@worldforge/core/lore/current';
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import { stancesFor, type Stance } from '../rules/teaching';

/** The stances of a people (by their culture's index) on every school; undefined where the people are not known. */
export function magicStances(w: GeneratedWorld, culture: number | undefined): Record<string, Stance> | undefined {
  if (culture === undefined) return undefined;
  const L = worldLore(w).L;
  const id = L.faiths.ofCulture[culture];
  const f = L.faiths.faiths.find((x) => x.id === id);
  return stancesFor(f ? { id: f.id, family: f.family, tenets: [...f.tenets], zeal: f.zeal } : null);
}

/** Whether a people's faith is zealous (its zeal 1.3 or more): where the law is harsh too, forbidden magic is death. */
export function faithZealous(w: GeneratedWorld, culture: number | undefined): boolean {
  if (culture === undefined) return false;
  const L = worldLore(w).L;
  const id = L.faiths.ofCulture[culture];
  return (L.faiths.faiths.find((x) => x.id === id)?.zeal ?? 0) >= 1.3;
}
