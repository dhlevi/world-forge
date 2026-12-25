/**
 * What the game remembers of the places below and about (from play, 30 November 2026; docs/design/
 * monsters.md, Lairs that change): the atlas's key says who lived in each numbered place when the
 * world was made; this record says who lives there now, and what the wanderer has done there.
 *
 * - **Residents** (game/below/residents.ts): for each group the key put in a room, how many there were,
 *   how many have died, when the last of them did, and who has moved in since.
 * - **The hidden things** (game/below/hidden.ts) and **the locks** (game/below/locks.ts): traps found,
 *   disarmed or sprung, hidden caches found (and what is in them until then), chests unlocked.
 * - **Each place:** when the wanderer first and last came, and whether its curse was lifted.
 *
 * Saved with the game (game/save.ts, `people.sites`).
 */
import type { Item } from '../../actors/items/item';

/** Who lives in a room now: a group of one kind, how many, and how many of them are dead. */
export interface Dwellers {
  species: string;
  n: number;
  dead: number;
  /** When they came (game seconds; 0 for those of the key). */
  since: number;
  /** When the last of them died or left (game seconds), if they are all gone. */
  clearedAt?: number;
  /** Resettlings so far (none from the key). */
  wave?: number;
}

/** A trap's state, once anything has happened to it. */
export type TrapState = 'found' | 'disarmed' | 'sprung';

/** A place's own record. */
export interface PlaceRecord {
  first: number;
  last: number;
  /** Its name ("the crypt of Saint Edda"), kind, and a tile of it (for rumours of it: game/town/talking.ts). */
  title?: string;
  kind?: string;
  x?: number;
  y?: number;
  /** At the heart of a cursed land. */
  cursed?: boolean;
  /** Its curse lifted, or its dead laid to rest: the restless dead do not come back. */
  cleansed?: boolean;
  /** Cleared out by others, and what was in it carried off (game seconds; game/story/rivals.ts, game/story/contracts.ts). */
  swept?: number;
}

export interface SitesData {
  places: Record<string, PlaceRecord>;
  rooms: Record<string, Dwellers>;
  traps: Record<string, TrapState>;
  /** Hidden caches: their things, until found (then they lie in the cache on the map). */
  caches: Record<string, { found: boolean; items: Item[] }>;
  /** Chests (by tile) unlocked or broken open. */
  opened: string[];
}

/** A tile's key, on a floor or on the ground. */
export const tileKey = (x: number, y: number, z: number | null) => `${x},${y},${z ?? 'g'}`;

export class Sites {
  readonly places = new Map<string, PlaceRecord>();
  readonly rooms = new Map<string, Dwellers>();
  readonly traps = new Map<string, TrapState>();
  readonly caches = new Map<string, { found: boolean; items: Item[] }>();
  readonly opened = new Set<string>();

  /** A place visited now (its record made the first time). */
  visit(id: string, now: number): PlaceRecord {
    let p = this.places.get(id);
    if (!p) this.places.set(id, (p = { first: now, last: now }));
    p.last = now;
    return p;
  }

  /** Lifts a place's curse (or lays its dead to rest): its restless dead do not return. */
  cleanse(id: string, now: number): void {
    this.visit(id, now).cleansed = true;
  }

  /** A place cleared out by others: whoever lived there dead, and its treasure gone with them. In time it fills again, as any does. */
  sweep(id: string, now: number): void {
    const p = this.places.get(id) ?? { first: now, last: now };
    p.swept = now;
    this.places.set(id, p);
    for (const [k, d] of this.rooms) if (k.split(':')[1] === id && d.clearedAt === undefined) Object.assign(d, { dead: d.n, clearedAt: now });
  }
  /** When a room's place was cleared out by others, if it has been. */
  sweptAt(room: string): number | undefined {
    return this.places.get(room.split(':')[1])?.swept;
  }

  export(): SitesData {
    return {
      places: Object.fromEntries(this.places),
      rooms: Object.fromEntries(this.rooms),
      traps: Object.fromEntries(this.traps),
      caches: Object.fromEntries(this.caches),
      opened: [...this.opened].slice(-4000),
    };
  }

  import(d: SitesData | undefined): void {
    this.places.clear();
    this.rooms.clear();
    this.traps.clear();
    this.caches.clear();
    this.opened.clear();
    if (!d) return;
    for (const [k, v] of Object.entries(d.places ?? {})) this.places.set(k, v);
    for (const [k, v] of Object.entries(d.rooms ?? {})) this.rooms.set(k, v);
    for (const [k, v] of Object.entries(d.traps ?? {})) this.traps.set(k, v);
    for (const [k, v] of Object.entries(d.caches ?? {})) this.caches.set(k, v);
    for (const k of d.opened ?? []) this.opened.add(k);
  }
}
