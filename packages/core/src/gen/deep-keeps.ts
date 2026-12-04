/**
 * The keepers of the ways in from the land (docs/design/underworld.md, U8): at a sinkhole or a lava
 * tube, by what lies nearest below and above it, a **gate** (a walled watch of the realm below,
 * where it mistrusts or preys on the folk of the land), a **war camp** (where the realm below is
 * at war), a **trade post** (where the realm below deals with the land and a town of the land is
 * near), or nothing at the wildest. A delve's deep road is kept by the delve.
 *
 * A pure function of the Underworld and the land's settlements, decided once for the world (the
 * realms' stances as they stood at the start: gen/deep-politics.ts), so the same world always has
 * the same keepers. Laid on the land as villages of their own (towns/manager.ts, `generateBlock`;
 * towns/village.ts, `deepGate`, `deepPost` and the war camp).
 */
import { distKm } from './grid';
import { hashString, mulberry32 } from './rng';
import type { Settlement } from './settlements';
import type { Underworld } from './underworld';
import { foesOf, welcomeOf } from './deep-politics';
import { CULTURES } from '../names/cultures';
import { DMath } from '../dmath';

export type KeepKind = 'gate' | 'post' | 'camp';

export interface DeepKeep {
  /** The way in kept (index into the Underworld's entrances). */
  e: number;
  kind: KeepKind;
  /** The realm of the deep that keeps it (index into its realms). */
  realm: number;
  /** The realm's people (its template: shadowelf, deepgnome, fungusfolk, greydwarf) and culture. */
  people: string;
  culture: number;
  /** Its name ("the Watch at the Black Sink", "Black Sink Post", "the War Camp at the Red Throat"). */
  name: string;
  /** Where it stands: the way in's mouth (a war camp stands a little off it). */
  lon: number;
  lat: number;
  /** A war camp's foe (its realm's name). */
  foe?: string;
  /** How many keep it. */
  population: number;
}

/** How far from a way in a city of the deep may be and still keep it (km); how near a town of the land for a trade post. */
export const KEEP_CITY_KM = 350;
export const POST_TOWN_KM = 60;

const cache = new WeakMap<Underworld, DeepKeep[]>();

/** "the Black Sink" → "Black Sink". */
const bare = (s: string) => s.replace(/^the /i, '');

/** The keepers of every way in that has one (cached for the Underworld). */
export function deepKeeps(u: Underworld, settlements: readonly Settlement[]): DeepKeep[] {
  const hit = cache.get(u);
  if (hit) return hit;
  const out: DeepKeep[] = [];
  const realms = u.realms ?? [];
  const towns = settlements.filter((s) => s.tier === 'town' || s.tier === 'city');
  u.entrances.forEach((x, e) => {
    if (x.kind === 'delve') return;
    const node = u.nodes[x.node];
    if (!node) return;
    // (Not where a settlement of the land stands about the hole: it is theirs.)
    if (settlements.some((s) => Math.abs(s.lat - x.lat) * 111 < 20 && distKm(s.lon, s.lat, x.lon, x.lat) < s.radiusM / 1000 + 0.8)) return;
    // The realm below: the one that holds the cavern the way leads to, else the nearest city's.
    let realm = node.realm;
    if (realm === undefined) {
      let bd = KEEP_CITY_KM;
      for (const n of u.nodes) {
        if (n.realm === undefined || !n.city || Math.abs(n.lat - x.lat) * 111 >= bd) continue;
        const d = distKm(n.lon, n.lat, x.lon, x.lat);
        if (d < bd) {
          bd = d;
          realm = n.realm;
        }
      }
    }
    const r = realm !== undefined ? realms[realm] : undefined;
    if (!r) return;
    const rnd = mulberry32(hashString(`keep#${e}#${x.name}`));
    const h = rnd();
    const welcome = welcomeOf(r, 'human', 0).welcome;
    const foe = foesOf(realms, r.id, 0).find((f) => f.stance === 'war');
    const town = towns.some((s) => Math.abs(s.lat - x.lat) * 111 < POST_TOWN_KM && distKm(s.lon, s.lat, x.lon, x.lat) < POST_TOWN_KM);
    let kind: KeepKind | null;
    if (foe && h < (welcome === 'hostile' ? 0.45 : 0.25)) kind = 'camp';
    else if (welcome === 'hostile') kind = 'gate';
    else if (welcome === 'wary') kind = town ? (h < 0.6 ? 'post' : 'gate') : h < 0.55 ? 'gate' : null;
    else kind = town || h < 0.4 ? 'post' : null;
    if (!kind) return;
    const mouth = bare(x.en);
    const name = kind === 'gate' ? `the Watch at the ${mouth}` : kind === 'post' ? `${mouth} Post` : `the War Camp at the ${mouth}`;
    let lon = x.lon, lat = x.lat;
    if (kind === 'camp') {
      // A camp stands a little off the hole, on its own ground.
      const a = rnd() * Math.PI * 2, d = 0.32;
      lon += (DMath.cos(a) * d) / (111.2 * Math.max(0.1, DMath.cos((lat * Math.PI) / 180)));
      lat += (DMath.sin(a) * d) / 111.2;
    }
    const population = kind === 'gate' ? 14 + Math.floor(rnd() * 18) : kind === 'post' ? 40 + Math.floor(rnd() * 60) : 120 + Math.floor(rnd() * 200);
    out.push({
      e, kind, realm: r.id, people: r.template, culture: r.culture, name, lon, lat, population,
      ...(foe ? { foe: realms[foe.realm]?.en ?? realms[foe.realm]?.name } : {}),
    });
  });
  cache.set(u, out);
  return out;
}

/** The keeper of a way in (by its entrance index), if any. */
export function keepOf(u: Underworld, settlements: readonly Settlement[], e: number): DeepKeep | undefined {
  return deepKeeps(u, settlements).find((k) => k.e === e);
}

/** The people's name for the folk of a keeper ("shadow elves"). */
export const keepFolk = (k: DeepKeep): string => CULTURES[k.culture]?.people ?? 'folk of the deep';
