/**
 * The travel map driven from the keyboard (from play, 28 November 2026; docs/design/navigation.md,
 * The travel map): the list of places to go to (G), and what lies under the map's cursor (X), in
 * words. Kept apart from the view (components/TravelView.vue) so that it can be tested in Node.
 */
import { FERRY_FARE } from '../water/ferries';
import { dirTo, metres } from '../quests/geo';
import { DUSK_HOUR, type Outlook } from './travel';
import { STEP_M } from '@worldforge/core/local/travel';
import { cap } from '../../util';

type LL = [number, number];

/** What kind of place an entry of the list is, in the order they are listed. */
/** What a grove is said to be on the travel map (worker/place-layout.ts, `groveWord`). */
export const groveNote = (kind?: string): string => (kind && /^an? /.test(kind) ? kind : /^hot/.test(kind ?? '') ? kind! : kind === 'sacred grove' ? 'a sacred grove' : 'a grove in the woods');

export type GoKind = 'quest' | 'fire' | 'camp' | 'trap' | 'game' | 'magic' | 'settlement' | 'stead' | 'pass' | 'grove' | 'lair' | 'way' | 'left';
const ORDER: GoKind[] = ['quest', 'fire', 'camp', 'trap', 'game', 'magic', 'left', 'settlement', 'stead', 'pass', 'grove', 'lair', 'way'];
/** The kinds in words, for the list. */
export const GO_KIND_WORDS: Record<GoKind, string> = { quest: 'For your work', fire: 'Fires burning', camp: 'Your camps', trap: 'Your traps', game: 'Signs of game', magic: 'Your magic', left: 'What is left', settlement: 'Settlements', stead: 'Homesteads', pass: 'Passes', grove: 'Groves', lair: 'Places of ill repute', way: 'Ways down into the deep' };

/** What a keeper of a way down is (U8: core gen/deep-keeps.ts), by its site id and village kind; else undefined. */
export function keepNote(id: string, kind?: string): string | undefined {
  if (!/^deepk\d+$/.test(id)) return undefined;
  return kind === 'deeppost' ? 'a trade post at a way down' : kind === 'camp' ? 'a war camp at a way down' : 'a watch over a way down';
}

/** A place that can be gone to, as the sources give it. */
export interface GoMark {
  id: string;
  kind: GoKind;
  name: string;
  /** A word more (a settlement's size, what the work is). */
  note?: string;
  lon: number;
  lat: number;
  /** A settlement, entered by a gate (game/travel/travel.ts, setDest). */
  site?: { id: string; name: string; tier: string; lon: number; lat: number };
  /** A sign on the map (a camp, traps, game), opened as clicking it would. */
  sign?: string;
  /** Known without being seen (a way down heard of, or known from the life led). */
  known?: boolean;
}

/** An entry of the list: the place, and how far and which way it is from the party. */
export interface GoEntry extends GoMark {
  km: number;
  dir: string;
}

/** How many entries the list shows at most. */
export const GO_MAX = 60;

/**
 * The list of places to go to: the work in hand first, then the wanderer's own camps, traps and
 * signs of game, then settlements and lairs, each kind nearest first; only what has been discovered
 * (`known`), less the party's own place, and as filtered by what was typed (in a name or a note,
 * any case).
 */
export function goList(party: LL, marks: GoMark[], known: (lon: number, lat: number) => boolean, filter = ''): GoEntry[] {
  const f = filter.trim().toLowerCase();
  const here = { lon: party[0], lat: party[1] };
  const seen = new Set<string>();
  const out: GoEntry[] = [];
  for (const m of marks) {
    const key = `${m.kind}:${m.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (m.kind !== 'quest' && m.kind !== 'fire' && m.kind !== 'camp' && m.kind !== 'trap' && m.kind !== 'magic' && !m.known && !known(m.lon, m.lat)) continue;
    if (f && !`${m.name} ${m.note ?? ''}`.toLowerCase().includes(f)) continue;
    const km = metres(here, m) / 1000;
    if (km < 0.15 && (m.kind === 'settlement' || m.kind === 'lair' || m.kind === 'grove' || m.kind === 'pass' || m.kind === 'stead' || m.kind === 'way')) continue;
    out.push({ ...m, km, dir: km < 0.05 ? 'here' : dirTo(here, m) });
  }
  out.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.km - b.km);
  return out.slice(0, GO_MAX);
}

/** A distance in words for the list and the cursor ("350 m", "4.2 km", "120 km"). */
export function distWords(km: number): string {
  return km < 1 ? `${Math.max(10, Math.round(km * 100) * 10)} m` : km < 20 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

/**
 * What lies under the cursor, in words: the place there (as hovering would find it), or the land
 * (unknown, or open country), with how far and which way from the party.
 */
export function cursorWords(party: LL, at: LL, place: { name: string; tier: string; kind?: string } | null, sign: string | null, fog: number): string {
  const km = metres({ lon: party[0], lat: party[1] }, { lon: at[0], lat: at[1] }) / 1000;
  const where = km < 0.05 ? 'where the party stands' : `${distWords(km)} to the ${dirTo({ lon: party[0], lat: party[1] }, { lon: at[0], lat: at[1] })}`;
  const what = sign ? cap(sign) : place ? `${place.name}, ${place.tier === 'lair' ? 'a place of ill repute' : place.tier === 'grove' ? groveNote(place.kind) : place.tier === 'pass' ? 'a pass over the mountains' : place.tier === 'stead' ? 'a homestead' : `a ${place.tier}`}` : fog === 0 ? 'Unknown country' : 'Open country';
  return `${what}, ${where}.`;
}


/** The next index in a list of `n`, moved by `by` and kept within it (the list's arrows, Page Up and Down). */
export function moveIn(n: number, i: number, by: number): number {
  return n ? Math.max(0, Math.min(n - 1, i + by)) : 0;
}

/** A game time as the clock shows it ("15:50"). */
export function clockWords(t: number): string {
  return `${String(Math.floor((t % 86400) / 3600)).padStart(2, '0')}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}`;
}

/**
 * The journey ahead in words, for the travel bar and the side panel: how far and how long, when it
 * ends (today, tomorrow, or on a day), and what is worth knowing before setting out (a stop at dusk
 * short of it, arriving after dark, rivers to swim or ford, no water carried on a long way).
 */
export function journeyWords(o: Outlook, now: number, carriesWater: boolean, swimPct?: number): { far: string; when: string; notes: string[] } {
  const h = o.seconds / 3600;
  const day = Math.floor(o.arrives / 86400), today = Math.floor(now / 86400);
  const notes: string[] = [];
  if (o.duskShortKm !== null) notes.push(`you will stop at dusk (${DUSK_HOUR}:00), ${distWords(o.duskShortKm)} short`);
  else if (o.dark) notes.push('arriving after dark');
  // A deep river with no bridge or ferry near, and the chance of swimming it as the wanderer is now (water.md, W3).
  if (o.swims) notes.push(`${o.swims === 1 ? 'a deep river' : `${o.swims} deep rivers`} with no bridge or ferry, to swim or raft${swimPct !== undefined ? ` (${swimPct}% to swim across${swimPct < 50 ? ': you may drown' : ''})` : ''}`);
  if (o.ferries) notes.push(o.ferries === 1 ? `a ferry (${FERRY_FARE} copper)` : `${o.ferries} ferries (${FERRY_FARE} copper each)`);
  if (o.fords) notes.push(o.fords === 1 ? 'a ford' : `${o.fords} fords`);
  if (o.wild) notes.push(`${distWords((o.wild * STEP_M) / 1000)} over ${o.high ? 'high, snowbound' : 'wild'} mountain with no path: slow, and a fall is likely`);
  if (o.seconds > 4 * 3600 && !carriesWater) notes.push('you carry no water');
  return {
    far: `${distWords(o.km)}, ${h < 1 ? `${Math.round(h * 60)} min` : `${h.toFixed(1)} h`}${o.roadShare >= 0.6 ? ' by road' : o.roadShare < 0.2 ? ' across country' : ''}`,
    when: `${o.partial ? 'this leg ending' : 'arriving'} ${day === today ? '' : day === today + 1 ? 'tomorrow ' : `on day ${day + 1} `}about ${clockWords(o.arrives)}`,
    notes,
  };
}

/** Water carried for the road: a waterskin not empty. */
export function carriesWater(items: readonly { def: string; uses?: number }[]): boolean {
  return items.some((i) => i.def === 'waterskin' && (i.uses ?? 1) > 0);
}
