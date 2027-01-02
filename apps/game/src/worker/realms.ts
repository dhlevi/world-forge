/**
 * The realms of the land as the seed makes them (docs/design/economy.md, E4), for the game's own
 * reckoning of their wars and peace and their harvests (game/economy/realms.ts): each independent realm with
 * its name, seat and the climate there, its people and wealth, the realms it borders, its relations
 * (all but the neutral), the realms it has claims on, and the wars going on when the game begins.
 */
import type { GeneratedWorld } from '@worldforge/core/gen/world';
import { worldLore } from '@worldforge/core/lore/current';
import { rulerNow } from '@worldforge/core/lore/realm';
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
      id: t, name: u.name, lon: u.lon, lat: u.lat, people: u.people, culture: u.culture, wealth: L.wealthRank(t),
      clim: { warm: R.tempWarm[c], cold: R.tempCold[c], precipSummer: R.precipSummer[c], precipWinter: R.precipWinter[c], windU: R.windU[c], windV: R.windV[c] },
      nb: [...(L.neighbours.get(t)?.keys() ?? [])].filter((b) => b !== t && L.topOf[b] === b),
      rel, claims,
      coin: L.econ.get(t)?.coin ?? 'crowns', ...(u.nw || u.gov === 'tribal' ? { scarce: true } : {}),
      ...((q) => (q ? { ruler: q } : {}))(rulerNow(lore, t)),
      ...rebelsOf(t),
    };
  });
  const wars = L.wars.filter((x) => x.end === undefined).map((x) => ({ name: x.name, a: x.attackers, d: x.defenders, start: x.start }));
  // Rebels (factions: game/law/factions.ts): where the ruling house took the throne by force within two
  // centuries (loyal to the line it put down), or the realm is at war or among the poorest.
  function rebelsOf(t: number): { rebels?: RealmNode['rebels'] } {
    const hs = L.pastHouses(t), cur = hs.at(-1), prev = hs.at(-2);
    const forced = !!cur && !!prev && /usurpation|conquest|rebellion/.test(cur.how) ? Math.max(0, 1 - (L.year - cur.from) / 200) : 0;
    const atWar = L.wars.some((x) => x.end === undefined && (x.attackers.includes(t) || x.defenders.includes(t))) ? 0.25 : 0;
    const poor = L.wealthRank(t) > L.tops.length * 0.7 ? 0.15 : 0;
    const unrest = Math.min(1, forced * 0.7 + atWar + poor);
    if (unrest < 0.25) return {};
    const name = forced >= 0.3 && prev ? `the friends of ${prev.house.name}` : atWar ? 'the Peace Brotherhood' : 'the Free Companions';
    const cause = forced >= 0.3 && prev ? `to restore ${prev.house.name}, put down when the present house ${cur!.how === 'conquest' ? 'conquered the realm' : cur!.how === 'rebellion' ? 'rose against it' : 'seized the throne'}` : atWar ? 'to end the war, by any means' : 'to throw off the lords and their taxes';
    return { rebels: { name, cause, unrest: Math.round(unrest * 100) / 100 } };
  }
  info = { year: L.year, realms, wars };
  return info;
}
