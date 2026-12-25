/**
 * A cavern of the Underworld as a map site (lairs/deep.ts): where its tunnels lead, its shafts up
 * and down, and its city or its horror. Shared by the atlas's cavern view and the game's way down
 * to the Underworld (local/under.ts).
 */
import { DEEP_LABEL, type Underworld } from '../gen/underworld';
import type { DeepWay, LairSite } from './base';
import { CULTURES } from '../names/cultures';

/** A people of the deep by name ("shadow elves"). */
export const deepFolk = (ci: number) => (CULTURES[ci]?.people ?? CULTURES[ci]?.name ?? 'deep folk').replace(/^the /i, '');

/** A cavern as a map site: where its tunnels lead, its shafts up and down, and its city or horror. */
export function deepSite(u: Underworld, id: number): LairSite {
  const n = u.nodes[id];
  const exits: DeepWay[] = [];
  let up: DeepWay | undefined, down: DeepWay | undefined;
  for (const t of u.tunnels) {
    if (t.a !== id && t.b !== id) continue;
    if (t.b < 0) {
      const x = u.entrances[t.entrance ?? -1];
      if (x && !up) up = { name: x.name, lon: x.lon, lat: x.lat };
      continue;
    }
    const o = t.a === id ? t.b : t.a, other = u.nodes[o];
    const way: DeepWay = { name: other.city ? other.city.name : other.name, node: o };
    if (t.tier === 2) {
      if (n.tier === 0) down ??= way;
      else up ??= way;
    } else exits.push(way);
  }
  const size = n.r > 70 ? 'large' : n.r > 35 ? 'medium' : 'small';
  const realm = n.realm !== undefined ? u.realms?.[n.realm] : undefined;
  const people = n.people !== undefined ? CULTURES[n.people] : undefined;
  const city = n.city && people ? {
    name: n.city.name, en: n.city.en, kind: n.city.kind, pop: n.city.pop, capital: n.city.capital, template: people.id, people: people.people,
    ...(realm ? { realm: realm.name, realmId: realm.id, ruler: realm.ruler, title: realm.title } : {}),
  } : undefined;
  return {
    id: `deep${id}`, kind: 'deep', name: city ? city.name : n.name, ...(city ? (city.en !== city.name ? { en: city.en } : {}) : n.en !== n.name ? { en: n.en } : {}),
    seed: n.seed, lon: n.lon, lat: n.lat,
    tags: [...(city ? [`${city.kind} of the ${people!.name}`] : []), DEEP_LABEL[n.kind].toLowerCase(), n.tier === 0 ? 'upper deep' : 'lower deep', size],
    deep: {
      kind: n.kind, tier: n.tier, exits, ...(up ? { up } : {}), ...(down ? { down } : {}), ...(city ? { city } : {}), ...(n.horror ? { horror: n.horror } : {}),
      ...(n.ruin ? { ruin: { held: n.ruin.held, ...(n.ruin.people !== undefined ? { people: deepFolk(n.ruin.people), band: n.ruin.band } : {}) } } : {}),
      ...(n.sea ? { sea: { ...n.sea, people: n.sea.people !== undefined ? deepFolk(n.sea.people) : undefined } } : {}),
    },
  };
}
