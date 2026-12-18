/**
 * A faith as play needs it (docs/design/religion.md, R1): its gods and saints with their domains,
 * its tenets, its holy places, and what its clergy and houses are called, from the generator's lore
 * (core lore/faiths.ts). Asked by name (`Identity.faith`).
 */
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import { worldLore } from '@worldforge/core/lore/current';
import { DMath } from '@worldforge/core/dmath';

export interface FaithView {
  /** The faith's id (rules/teaching.ts `stanceFor`, how it regards magic). */
  id: number;
  name: string;
  family: string;
  kind: string;
  adherents: string;
  clergy: string;
  temple: string;
  scripture: string;
  symbol: string;
  deities: { name: string; domain: string }[];
  tenets: string[];
  holySites: { name: string; lon: number; lat: number; what: string }[];
  /** Hostility to other faiths, about 0 to 2. */
  zeal: number;
}

export function faithViewOf(w: GeneratedWorld, name: string): FaithView | null {
  const bare = (s: string) => s.replace(/^the /i, '');
  const f = worldLore(w).L.faiths.faiths.find((x) => x.name === name || bare(x.name) === bare(name));
  if (!f) return null;
  return {
    id: f.id, name: f.name, family: f.family, kind: f.kind, adherents: f.adherents, clergy: f.clergy, temple: f.temple, scripture: f.scripture, symbol: f.symbol,
    deities: f.deities.map((d) => ({ name: d.name, domain: d.domain })),
    tenets: [...f.tenets],
    holySites: f.holySites.map((h) => ({ name: h.name, lon: h.lon, lat: h.lat, what: h.what })),
    zeal: f.zeal,
  };
}

/** The faith of the land about a place: that of the people of the nearest settlement (a wayside shrine's). */
export function faithOfLand(w: GeneratedWorld, lon: number, lat: number): string | null {
  let best: { d: number; c: number } | null = null;
  const k = DMath.cos((lat * Math.PI) / 180), k2 = k * k;
  for (const st of w.settlements) {
    if (st.culture === undefined || st.delve) continue;
    const dl = ((((st.lon - lon) % 360) + 540) % 360) - 180, dn = st.lat - lat, d = dl * dl * k2 + dn * dn;
    if (!best || d < best.d) best = { d, c: st.culture };
  }
  if (!best) return null;
  const L = worldLore(w).L, id = L.faiths.ofCulture[best.c];
  return L.faiths.faiths.find((f) => f.id === id)?.name ?? null;
}
