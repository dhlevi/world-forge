import type { Faith } from '@worldforge/core/lore/faiths';
import type { LabelCollection } from '@worldforge/core/gen/features';
import type { RiverCollection } from '@worldforge/core/gen/rivers';
import type { RoadCollection, Settlement } from '@worldforge/core/gen/settlements';
import type { Politics } from '@worldforge/core/gen/politics';
import { CULTURES } from '@worldforge/core/names/cultures';
import { namePhrase } from '@worldforge/core/names/names';
import { LAYOUT_LABEL } from '@worldforge/core/towns/layout';
import { townUnderground } from '@worldforge/core/dungeons/core';
import { DEEP_LABEL, type Underworld } from '@worldforge/core/gen/underworld';

/**
 * Place-name search. Entries come from the world (settlements, named features, rivers, roads),
 * from the towns worker's background index (villages, caves and glades, block by block) and
 * from town plans as they are drawn (quarters, districts, notable buildings). Matching is by
 * name, with the kind ("cave", "inn", "river") as a weaker match, so a type can be searched too.
 */
export type SearchCat = 'settlement' | 'water' | 'region' | 'lair' | 'road' | 'place';

export const CAT_LABEL: Record<SearchCat, string> = {
  settlement: 'Settlements', water: 'Water', region: 'Regions', lair: 'Caves & dungeons', road: 'Roads', place: 'In towns',
};

export interface SearchEntry {
  id: string;
  name: string;
  /** Display kind, e.g. "City", "Cave", "Inn". */
  type: string;
  cat: SearchCat;
  lon: number;
  lat: number;
  /** Zoom to fly to. */
  zoom: number;
  /** Importance 0..1 (ties are broken by it, then by distance). */
  rank: number;
  /** Extra detail, e.g. "12,400 people · planned grid" or "large · sealed". */
  info?: string;
  /** Settlement id, for things in a town ("in Anterina"). */
  sid?: string;
  /** The name in English, where it differs from the local one (matched too). */
  alt?: string;
  /** Replaces an entry with the same id (a drawn plan's exact spot for one listed at the town). */
  upgrade?: boolean;
  /** The map layer to show it on (the Underworld's caverns and roads). */
  layer?: 'underworld';
}

export interface SearchHit {
  e: SearchEntry;
  score: number;
  km: number;
}

/** Lower case, accents off, leading article dropped. */
export function norm(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/^the\s+/, '').replace(/[’']/g, "'").trim();
}

const LABEL_TYPE: Record<string, [string, SearchCat]> = {
  continent: ['Continent', 'region'], island: ['Island', 'region'], isles: ['Isles', 'region'],
  mountains: ['Mountain range', 'region'], hills: ['Hills', 'region'], peak: ['Peak', 'region'], forest: ['Forest', 'region'],
  volcano: ['Volcano', 'region'], ashland: ['Ash land', 'region'], geysers: ['Geysers', 'region'], hotLake: ['Rainbow pools', 'region'], glacier: ['Glacier', 'region'],
  fungalForest: ['Mushroom forest', 'region'], canyon: ['Canyon', 'region'], cliffs: ['Cliffs', 'region'],
  cursedWood: ['Cursed wood', 'region'], cursedMire: ['Cursed mire', 'region'], cursedSands: ['Cursed sands', 'region'], sinkhole: ['Sinkhole', 'region'],
  desert: ['Desert', 'region'], marsh: ['Marsh', 'region'], plains: ['Plains', 'region'],
  ocean: ['Ocean', 'water'], sea: ['Sea', 'water'], inlandSea: ['Inland sea', 'water'], gulf: ['Gulf', 'water'], bay: ['Bay', 'water'],
  bight: ['Bight', 'water'], strait: ['Strait', 'water'], channel: ['Channel', 'water'], lake: ['Lake', 'water'],
};

const VILLAGE_TYPE: Record<string, string> = {
  farming: 'Village', fishing: 'Fishing village', logging: 'Logging camp', mining: 'Mining camp', keep: 'Keep', monastery: 'Monastery', tribal: 'Tribal village',
  camp: 'Army camp', shrine: 'Shrine', abandoned: 'Abandoned village', prison: 'Prison fort', order: 'Stronghold', vineyard: 'Vineyard',
};

const mid = (c: number[][]) => c[c.length >> 1];
const SMALL = new Set(['of', 'the', 'under', 'and', 'in']);
const titleCase = (s: string) => s.toLowerCase().split(' ').map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Entries for everything the world generator named. */
export function worldEntries(w: { settlements: Settlement[]; labels: LabelCollection; rivers: RiverCollection; roads: RoadCollection; politics: Politics; raster?: { W: number; H: number; culture: Uint8Array; underworld?: Underworld } }): SearchEntry[] {
  const cultureAt = (lon: number, lat: number) => {
    const r = w.raster;
    if (!r) return 0;
    const i = ((Math.floor(((lon + 180) / 360) * r.W) % r.W) + r.W) % r.W, j = Math.min(r.H - 1, Math.max(0, Math.floor(((90 - lat) / 180) * r.H)));
    return r.culture[j * r.W + i] ?? 0;
  };
  const out: SearchEntry[] = [];
  const maxPop = Math.max(1, ...w.settlements.map((s) => s.population));
  for (const s of w.settlements) {
    if (s.tier === 'village' || !s.name) continue;
    out.push({
      id: s.id, name: s.name, ...(s.nameEn && s.nameEn !== s.name ? { alt: s.nameEn } : {}), type: s.tier === 'city' ? 'City' : 'Town', cat: 'settlement', lon: s.lon, lat: s.lat,
      zoom: s.tier === 'city' ? 12.4 : 13, rank: 0.5 + 0.5 * Math.sqrt(s.population / maxPop),
      info: `${s.population.toLocaleString('en')} people${s.layout ? ` · ${LAYOUT_LABEL[s.layout]}` : ''}${s.university ? ' · university' : ''}${s.nameOld ? ' · an old name' : ''}`,
    });
    // A mage's tower, at the city until its plan is drawn and gives the tower's spot.
    if (s.tower) {
      out.push({
        id: `tw${s.id}`, name: cap(s.tower.name), ...(s.tower.en !== s.tower.name ? { alt: cap(s.tower.en) } : {}), type: s.tower.college ? 'College of magic' : "Mage's tower", cat: 'place',
        lon: s.lon, lat: s.lat, zoom: 14.6, rank: 0.45, info: `in ${s.name}`,
      });
    }
    // An arena (D4), at the city until its plan is drawn. (An endless dungeon is found with the
    // block's other dungeons, as the towns worker indexes them.)
    if (s.arena) {
      out.push({ id: `ar${s.id}`, name: cap(s.arena.name), ...(s.arena.en !== s.arena.name ? { alt: cap(s.arena.en) } : {}), type: 'Arena', cat: 'place', lon: s.lon, lat: s.lat, zoom: 14.6, rank: 0.45, info: `in ${s.name}` });
    }
    // Sewers and catacombs, at the town until its plan is drawn and gives the entrance's spot.
    const ci = s.culture ?? cultureAt(s.lon, s.lat);
    for (const u of townUnderground(s, (tpl) => namePhrase(ci, tpl, [{ name: s.name ?? '', en: s.nameEn ?? s.name ?? '' }]))) {
      out.push({
        id: u.did, name: cap(u.name), ...(u.en !== u.name ? { alt: cap(u.en) } : {}), type: u.dkind === 'sewer' ? 'Sewers' : u.dkind === 'delve' ? 'Delve' : u.dkind === 'prison' ? 'Prison' : u.dkind === 'labyrinth' ? 'Labyrinth' : 'Catacombs', cat: 'lair', lon: s.lon, lat: s.lat, zoom: 15.2, rank: u.dkind === 'labyrinth' ? 0.45 : 0.3,
        sid: s.id, info: u.tags.filter((t) => !t.includes(':')).join(' · '),
      });
    }
  }
  w.labels.features.forEach((f, k) => {
    const p = f.properties;
    // Water lettering anchors repeat the name; only the main label counts.
    if (p.zlo || !p.name) return;
    const t = LABEL_TYPE[p.kind];
    if (!t) return;
    const c = f.geometry.type === 'Point' ? f.geometry.coordinates : mid(f.geometry.coordinates);
    // Realms are lettered in capitals on the map; search lists them in title case.
    const name = p.kind === 'peak' || p.kind === 'volcano' ? p.name.replace(/\s*\(\d+ m[^)]*\)$/, '') : p.kind === 'realm' ? titleCase(p.name) : p.name;
    out.push({
      id: `f${k}`, name: name.charAt(0) === name.charAt(0).toUpperCase() ? name : cap(name), ...(p.en ? { alt: cap(p.en.replace(/\s*\(\d+ m[^)]*\)$/, '')) } : {}), type: t[0], cat: t[1], lon: c[0], lat: c[1],
      zoom: Math.min(12, Math.max(2.5, (p.minz ?? 4) + 1.4)), rank: 0.9 - 0.15 * (p.rank ?? 2),
      info: p.kind === 'peak' || p.kind === 'volcano' ? p.name.match(/\((\d+ m[^)]*)\)/)?.[1] : undefined,
    });
  });
  // The Underworld: its caverns and deep roads, shown on that layer.
  const u = w.raster?.underworld;
  if (u) {
    for (const n of u.nodes) {
      out.push({
        id: `deep${n.id}`, name: cap(n.name), ...(n.en !== n.name ? { alt: cap(n.en) } : {}), type: DEEP_LABEL[n.kind], cat: 'region', lon: n.lon, lat: n.lat,
        zoom: n.tier ? 4.6 : 5.6, rank: 0.45, info: n.tier ? 'the lower deep' : 'the upper deep', layer: 'underworld',
      });
    }
    for (const n of u.nodes) {
      if (!n.city) continue;
      out.push({
        id: `deepcity${n.id}`, name: cap(n.city.name), ...(n.city.en !== n.city.name ? { alt: cap(n.city.en) } : {}), type: `${cap(n.city.kind)} of the deep`, cat: 'settlement', lon: n.lon, lat: n.lat,
        zoom: 6.5, rank: n.city.capital ? 0.5 : 0.4, info: `about ${n.city.pop.toLocaleString('en')} ${n.people !== undefined ? CULTURES[n.people]?.name ?? '' : ''} in ${n.name}`, layer: 'underworld',
      });
    }
    for (const rm of u.realms ?? []) {
      const c = u.nodes[rm.capital];
      out.push({ id: `deeprealm${rm.id}`, name: cap(rm.name), ...(rm.en !== rm.name ? { alt: cap(rm.en) } : {}), type: 'Realm of the deep', cat: 'region', lon: c.lon, lat: c.lat, zoom: 5.5, rank: 0.5, info: `${rm.title} ${rm.ruler}`, layer: 'underworld' });
    }
    u.tunnels.forEach((t, k) => {
      if (!t.name) return;
      const p = t.pts[Math.floor(t.pts.length / 2)];
      out.push({ id: `deeproad${k}`, name: cap(t.name), ...(t.en ? { alt: cap(t.en) } : {}), type: 'Deep road', cat: 'road', lon: p[0], lat: p[1], zoom: 5.4, rank: 0.3, info: `${Math.round(t.km)} km`, layer: 'underworld' });
    });
  }
  // Realms: every empire, kingdom, duchy and county, at its seat.
  for (const u of w.politics.units) {
    out.push({
      id: `pol${u.id}`, name: cap(u.name), type: u.title, cat: 'region', lon: u.lon, lat: u.lat,
      zoom: u.gov === 'league' ? 4.6 : [10.4, 9, 7, 5, 3.6][u.level], rank: 0.35 + 0.12 * u.level + (u.parent < 0 ? 0.1 : 0), info: `${u.ruler} at ${u.seatName}${u.people ? ` · about ${u.people >= 1e6 ? `${(u.people / 1e6).toFixed(1)} million` : (Math.round(u.people / 1000) * 1000).toLocaleString('en')} people` : ''}`,
    });
  }
  // Cultures, at their hearth.
  for (const c of CULTURES) {
    if (!c.language) continue;
    out.push({ id: `cul${c.index}`, name: c.name, type: c.deep ? 'People of the deep' : 'Culture', cat: 'region', lon: c.hearth[0], lat: c.hearth[1], zoom: c.deep ? 5 : 4, rank: 0.6, info: `their own name: ${c.endonym}`, ...(c.deep ? { layer: 'underworld' as const } : {}) });
  }
  // Rivers: one entry per name, at the middle of its largest stretch.
  const rivers = new Map<string, { c: number[]; order: number; en?: string; old?: string }>();
  for (const f of w.rivers.features) {
    const n = f.properties.name;
    if (!n) continue;
    const r = rivers.get(n);
    if (!r || f.properties.order > r.order) rivers.set(n, { c: mid(f.geometry.coordinates), order: f.properties.order, en: f.properties.en, old: f.properties.old });
  }
  for (const [n, r] of rivers) {
    out.push({ id: `r:${n}`, name: cap(n), ...(r.en ? { alt: cap(r.en) } : {}), type: 'River', cat: 'water', lon: r.c[0], lat: r.c[1], zoom: r.order >= 5 ? 7.5 : 9, rank: Math.min(0.8, 0.3 + r.order / 12), ...(r.old ? { info: r.old } : {}) });
  }
  w.roads.features.forEach((f, k) => {
    const n = f.properties.name;
    if (!n) return;
    const c = mid(f.geometry.coordinates);
    out.push({ id: `rd${k}`, name: cap(n), ...(f.properties.en ? { alt: cap(f.properties.en) } : {}), type: 'Road', cat: 'road', lon: c[0], lat: c[1], zoom: 9.5, rank: 0.3 });
  });
  return out;
}

/** Compact entries the towns worker sends for villages, caves and glades. */
/** City themes (from the lore): a city's entry is listed again with its theme as a word to find it by. */
export function themeEntries(settlements: Settlement[], themes: Map<string, { theme: string }>, label: Record<string, string>): SearchEntry[] {
  const out: SearchEntry[] = [];
  for (const s of settlements) {
    const t = themes.get(s.id);
    if (!t || !s.name) continue;
    out.push({ id: `th:${s.id}`, name: s.name, ...(s.nameEn && s.nameEn !== s.name ? { alt: s.nameEn } : {}), type: cap(label[t.theme].replace(/^an? /, '')), cat: 'settlement', lon: s.lon, lat: s.lat, zoom: 12.4, rank: 0.45, info: `${s.population.toLocaleString('en')} people` });
  }
  return out;
}

/** The world's organisations (lore/orders.ts): each opens its window, at its seat. */
export function orderEntries(orders: { key: string; name: string; en: string; kind: string; seat: { kind: string; lon: number; lat: number; name: string } }[], label: Record<string, string>): SearchEntry[] {
  return orders.map((o) => ({
    id: `ord${o.key}`, name: cap(o.en), ...(o.name !== o.en ? { alt: cap(o.name) } : {}), type: label[o.kind] ?? 'Order', cat: 'region' as SearchCat,
    lon: o.seat.lon, lat: o.seat.lat, zoom: o.seat.kind === 'hold' ? 13 : o.seat.kind === 'hidden' ? 6 : 12, rank: 0.5, info: o.seat.kind === 'hidden' ? 'seat unknown' : o.seat.name,
  }));
}

/** The world's faiths (from the lore): each opens the faith window. */
export function faithEntries(faiths: Faith[]): SearchEntry[] {
  return faiths.map((f) => {
    const at = f.holySites[0] ?? { lon: f.head.lon, lat: f.head.lat };
    return { id: `fai${f.id}`, name: f.name.charAt(0).toUpperCase() + f.name.slice(1), ...(f.native && f.native !== f.name ? { alt: f.native } : {}), type: 'Faith', cat: 'region' as SearchCat, lon: at.lon, lat: at.lat, zoom: 6, rank: 0.55, info: f.kind };
  });
}

export function blockEntry(o: { id: string; name: string; tier: string; kind: string; lon: number; lat: number; info?: string; en?: string }): SearchEntry {
  const alt = o.en ? { alt: cap(o.en) } : {};
  if (o.tier === 'lair') {
    return { id: o.id, name: cap(o.name), type: LAIR_TYPE[o.kind] ?? 'Ruin', cat: 'lair', lon: o.lon, lat: o.lat, zoom: o.kind === 'mine' || o.kind === 'tower' ? 15.2 : 15.6, rank: 0.25, info: o.info, ...alt };
  }
  return { id: o.id, name: o.name, type: VILLAGE_TYPE[o.kind] ?? 'Village', cat: 'settlement', lon: o.lon, lat: o.lat, zoom: 14.2, rank: 0.35, info: o.info, ...alt };
}

const LAIR_TYPE: Record<string, string> = {
  cave: 'Cave', glade: 'Glade', pass: 'Mountain pass', tower: 'Tower', crypt: 'Crypt', ruin: 'Ruin', mine: 'Mine', sewer: 'Sewers', catacomb: 'Catacombs', delve: 'Delve', prison: 'Prison', hold: 'Stronghold',
  labyrinth: 'Labyrinth', endless: 'Endless dungeon',
};

const PLAN_TYPE: Record<string, string> = { qlabel: 'Quarter', dlabel: 'District', blabel: 'Building' };

/** Entries for the lettering of a drawn town or village plan. */
export function planEntries(features: { geometry: { type: string; coordinates: unknown }; properties: Record<string, string | number> }[]): SearchEntry[] {
  const out: SearchEntry[] = [];
  const seen = new Set<string>();
  for (const f of features) {
    const p = f.properties;
    if (p.kind === 'dentry' && f.geometry.type === 'Point') {
      // A sewer has several grates; the first (the main one) stands for it.
      if (seen.has(String(p.did))) continue;
      seen.add(String(p.did));
      const [lon, lat] = f.geometry.coordinates as number[];
      out.push({
        id: String(p.did), name: cap(String(p.name)), ...(p.en ? { alt: cap(String(p.en)) } : {}), type: LAIR_TYPE[String(p.dkind)] ?? 'Dungeon', cat: 'lair', lon, lat, zoom: 16.4, rank: 0.3,
        sid: p.sid ? String(p.sid) : undefined, info: String(p.tags ?? '').split(',').filter((t) => t && !t.includes(':')).join(' · '), upgrade: true,
      });
      continue;
    }
    const t = PLAN_TYPE[String(p.kind)];
    if (!t || f.geometry.type !== 'Point' || !p.name) continue;
    const [lon, lat] = f.geometry.coordinates as number[];
    const role = typeof p.role === 'string' ? p.role : '';
    out.push({
      id: `p:${p.sid}:${p.kind}:${p.name}:${lon.toFixed(5)}`, name: String(p.name), type: role ? cap(role === 'townhall' ? 'town hall' : role) : t,
      cat: 'place', lon, lat, zoom: p.kind === 'blabel' ? 18 : p.kind === 'dlabel' ? 16.2 : 14.6, rank: p.kind === 'qlabel' ? 0.2 : 0.15,
      sid: p.sid ? String(p.sid) : undefined,
    });
  }
  return out;
}

function distKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Compass direction from a to b ("NE"). */
export function bearing(lon1: number, lat1: number, lon2: number, lat2: number): string {
  const r = Math.PI / 180;
  const y = Math.sin((lon2 - lon1) * r) * Math.cos(lat2 * r);
  const x = Math.cos(lat1 * r) * Math.sin(lat2 * r) - Math.sin(lat1 * r) * Math.cos(lat2 * r) * Math.cos((lon2 - lon1) * r);
  const deg = ((Math.atan2(y, x) / r) + 360) % 360;
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];
}

export class SearchIndex {
  private entries = new Map<string, SearchEntry & { key: string; words: string[]; tkey: string; akey: string; awords: string[] }>();
  /** Settlement names by id, for "in Anterina". */
  readonly places = new Map<string, string>();
  version = 0;

  clear(): void {
    this.entries.clear();
    this.places.clear();
    this.version++;
  }

  get size(): number {
    return this.entries.size;
  }

  add(list: SearchEntry[]): void {
    for (const e of list) {
      if (this.entries.has(e.id) && !e.upgrade) continue;
      const key = norm(e.name), akey = e.alt ? norm(e.alt) : '';
      this.entries.set(e.id, { ...e, key, words: key.split(/[\s-]+/), tkey: norm(e.type), akey, awords: akey ? akey.split(/[\s-]+/) : [] });
      if (e.cat === 'settlement') this.places.set(e.id, e.name);
    }
    this.version++;
  }

  /**
   * Best matches for a query: exact names, then names starting with it, then words starting
   * with it, then names containing it; the kind matches more weakly. Ties go to the more
   * important and then the nearer place.
   */
  search(q: string, cats: Set<SearchCat> | null, center: [number, number] | null, limit = 40): SearchHit[] {
    const nq = norm(q);
    if (!nq) return [];
    const hits: SearchHit[] = [];
    for (const e of this.entries.values()) {
      if (cats && !cats.has(e.cat)) continue;
      let s = 0;
      // A search for a kind ("cave", "inns") lists that kind nearest first, whatever the names say.
      if (e.tkey === nq || `${e.tkey}s` === nq || (nq.length >= 3 && e.tkey.startsWith(nq) && e.key !== nq && !e.key.startsWith(nq))) s = 70;
      else if (e.key === nq || e.akey === nq) s = 100;
      else if (e.key.startsWith(nq) || (e.akey && e.akey.startsWith(nq))) s = 80;
      else if (e.words.some((w) => w.startsWith(nq)) || e.awords.some((w) => w.startsWith(nq))) s = 72;
      else if (nq.length >= 4 && (e.key.includes(nq) || e.akey.includes(nq))) s = 40;
      else continue;
      const km = center ? distKm(center[0], center[1], e.lon, e.lat) : 0;
      // Nearer and more important places first among equals (a type search lists the nearest).
      hits.push({ e, km, score: s + 8 * e.rank - (center ? Math.min(12, Math.log10(1 + km) * (s === 70 ? 6 : 3)) : 0) });
    }
    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, limit);
  }
}
