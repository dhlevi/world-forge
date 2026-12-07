/**
 * The realms of the land as the seed makes them (docs/design/economy.md, E4), for the game's own
 * reckoning of their wars and peace and their harvests (game/realms.ts): each independent realm with
 * its name, seat and the climate there, its people and wealth, the realms it borders, its relations
 * (all but the neutral), the realms it has claims on, and the wars going on when the game begins.
 */
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import { worldLore } from '@worldforge/core/lore/current';
import type { RealmNode, RealmsInfo } from './protocol';

let forWorld: GeneratedWorld | null = null;
let info: RealmsInfo = { year: 0, realms: [], wars: [] };

export function realmGraph(w: GeneratedWorld): RealmsInfo {
  if (forWorld === w) return info;
  forWorld = w;
  const lore = worldLore(w);
  if (!lore) return (info = { year: 0, realms: [], wars: [] });
  const L = lore.L, units = w.politics.units, R = w.raster;
  const cell = (lon: number, lat: number) => Math.min(R.H - 1, Math.max(0, Math.floor(((90 - lat) / 180) * R.H))) * R.W + ((Math.floor(((lon + 180) / 360) * R.W) % R.W) + R.W) % R.W;
  const realms: RealmNode[] = L.tops.map((t) => {
    const u = units[t], c = cell(u.lon, u.lat);
    const rel: Record<number, string> = {};
    for (const [b, r] of L.relations.get(t) ?? []) if (r.kind !== 'neutral' && L.topOf[b] === b) rel[b] = r.kind;
    const claims = [...new Set(L.claims.filter((x) => x.by === t).map((x) => L.topOf[x.on]).filter((x) => x >= 0 && x !== t))];
    return {
      id: t, name: u.name, lon: u.lon, lat: u.lat, people: u.people, wealth: L.wealthRank(t),
      clim: { warm: R.tempWarm[c], cold: R.tempCold[c], precipSummer: R.precipSummer[c], precipWinter: R.precipWinter[c], windU: R.windU[c], windV: R.windV[c] },
      nb: [...(L.neighbours.get(t)?.keys() ?? [])].filter((b) => b !== t && L.topOf[b] === b),
      rel, claims,
      coin: L.econ.get(t)?.coin ?? 'crowns', ...(u.nw || u.gov === 'tribal' ? { scarce: true } : {}),
    };
  });
  const wars = L.wars.filter((x) => x.end === undefined).map((x) => ({ name: x.name, a: x.attackers, d: x.defenders, start: x.start }));
  info = { year: L.year, realms, wars };
  return info;
}
