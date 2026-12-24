/**
 * The numbered places of the caves, dungeons, groves and caverns about the wanderer (backlog L1 and
 * R3; docs/design/monsters.md, Lairs as built): what the keys say of each (core keys/flavour.ts),
 * brought into play. Part of the session (game/session.ts).
 *
 * - **Told:** stepping into a numbered place for the first time tells its name and what the key
 *   says is there to be seen: its creatures (there too, placed by the worker; worker/denizens.ts) and
 *   the hazards laid on its ground (game/below/ground-hazards.ts). Of its traps nothing: they are
 *   hidden, until noticed or sprung (game/below/hidden.ts).
 * - **Stocked:** its treasure is laid there (game/below/treasure.ts) the first time the wanderer comes
 *   near, in the chest, urn or tomb of the room if it has one, else on its floor; once a game. Now
 *   and then it is hidden in a cache instead (game/below/hidden.ts), and a key in it opens the place's
 *   locks (game/below/locks.ts).
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { OBJECT_TILES } from '@worldforge/core/local/tiles';
import { CHUNK } from '@worldforge/core/local/chunk';
import { STORAGE } from '../ground';
import { treasureOf } from './treasure';
import { plantsFor } from '../quests/places';
import { isCoin } from '../../actors/items/coin';
import { itemName } from '../../actors/items/item';
import { background } from '../../app/errors';
import type { PlaceRoom } from '../../worker/protocol';
import type { PlaySession } from '../session';

/** What is kept in the save: the places told and stocked (`arrived`, kept for older saves, is no longer used). */
export interface BelowData {
  told: string[];
  stocked: string[];
  arrived: string[];
}

/** Within this many tiles of a numbered place, its treasure is laid. */
const STOCK_NEAR = 40;

const roomKey = (r: PlaceRoom) => `${r.place}#${r.z ?? 'g'}#${r.n}`;

export class Below {
  private told = new Set<string>();
  private stocked = new Set<string>();
  private arrived = new Set<string>();
  /** The numbered places asked for, by chunk and level; null while asked. */
  private rooms = new Map<string, PlaceRoom[] | null>();

  constructor(private readonly s: PlaySession) {}

  /** Each turn on the local map: the places about asked for, stocked, told. */
  run(): void {
    const s = this.s, g = s.game;
    if (s.state.mode !== 'local' || !s.world.requestRooms) return;
    const key = `${Math.floor(g.px / CHUNK)},${Math.floor(g.py / CHUNK)},${g.z ?? 'g'}`;
    if (!this.rooms.has(key)) {
      this.rooms.set(key, null);
      background(s.world.requestRooms(g.px, g.py, g.z).then((r) => void this.rooms.set(key, r)), 'the places about');
      return;
    }
    const here = this.rooms.get(key);
    if (!here) return;
    const seen = new Set<string>();
    for (const r of here) {
      if (r.z !== g.z) continue;
      // The place visited (its name and where, for what is said of it after: game/town/talking.ts).
      if (!seen.has(r.place)) {
        seen.add(r.place);
        Object.assign(this.s.sites.visit(r.place, g.time), { title: r.title, kind: r.kind, x: r.x, y: r.y, ...(r.cursed ? { cursed: true } : {}) });
      }
      const k = roomKey(r);
      const d = Math.max(Math.abs(r.x + r.w / 2 - g.px), Math.abs(r.y + r.h / 2 - g.py));
      if (!this.stocked.has(k) && d <= STOCK_NEAR && g.map.loaded(r.x, r.y)) this.stock(r, k);
      if (!this.told.has(k) && g.px >= r.x && g.py >= r.y && g.px < r.x + r.w && g.py < r.y + r.h) this.tell(r, k);
    }
  }

  /** Forgets the places asked for in some chunks, to be asked for again (an endless dungeon made anew: game/below/endless.ts). */
  forgetChunks(chunks: [number, number][]): void {
    const want = new Set(chunks.map(([cx, cy]) => `${cx},${cy},`));
    for (const k of [...this.rooms.keys()]) if (want.has(k.slice(0, k.lastIndexOf(',') + 1))) this.rooms.delete(k);
  }

  /** The numbered places loaded about the wanderer on their level (those asked for so far). */
  roomsAbout(): PlaceRoom[] {
    const g = this.s.game, out: PlaceRoom[] = [];
    for (const [k, list] of this.rooms) if (list && k.endsWith(`,${g.z ?? 'g'}`)) for (const r of list) if (r.z === g.z && !out.includes(r)) out.push(r);
    return out;
  }

  /** The numbered place a tile is in, on a level, if any. */
  roomAt(x: number, y: number, z: number | null): PlaceRoom | null {
    for (const list of this.rooms.values()) for (const r of list ?? []) if (r.z === z && x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h) return r;
    return null;
  }

  /** The place a tile belongs to (the room it is in, or the nearest within 80 tiles on its level), if any. */
  placeNear(x: number, y: number, z: number | null): PlaceRoom | null {
    let best: PlaceRoom | null = null, bd = 80;
    for (const list of this.rooms.values()) for (const r of list ?? []) {
      if (r.z !== z) continue;
      const d = Math.max(Math.max(r.x - x, 0, x - (r.x + r.w - 1)), Math.max(r.y - y, 0, y - (r.y + r.h - 1)));
      if (d < bd || (d === 0 && bd === 0)) {
        bd = d;
        best = r;
      }
    }
    return best;
  }

  /** Lays a numbered place's treasure: in its chest, urn or tomb if it has one, else on a free tile of its floor. */
  private stock(r: PlaceRoom, k: string): void {
    this.stocked.add(k);
    const g = this.s.game, rnd = mulberry32(hashString(`treasure#${k}`));
    const tiles: { x: number; y: number; store: boolean }[] = [];
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      if (!g.map.loaded(x, y)) continue;
      const o = OBJECT_TILES[g.map.objectAt(x, y, g.z)];
      if (o && STORAGE[o.name]) tiles.push({ x, y, store: true });
      else if (g.map.passableAt(x, y, g.z)) tiles.push({ x, y, store: false });
    }
    if (!tiles.length) return;
    const stores = tiles.filter((t) => t.store);
    // What a quest wants fetched from the place (game/quests/places.ts): in the first room beyond its entrance.
    if (r.n > 1) {
      const wanted = plantsFor(this.s.quests, r.place);
      if (wanted.length) {
        const t = stores.length ? stores[Math.floor(rnd() * stores.length)] : tiles[Math.floor(rnd() * tiles.length)];
        g.ground.put(t.x, t.y, wanted);
      }
    }
    // (Cleared out by others, who took what they found: game/below/sites.ts, `sweep`.)
    if (this.s.sites.places.get(r.place)?.swept !== undefined) return;
    for (const n of r.notes) {
      if (n.label !== 'Treasure') continue;
      const things = treasureOf(n.text, rnd);
      if (!things.length) continue;
      // A key found in a place opens its locks (game/below/locks.ts).
      for (const it of things) if (it.def === 'key') {
        it.opens = r.place;
        it.name = `key from ${r.title}`;
      }
      // Now and then hidden in a cache, to be found by searching (game/below/hidden.ts).
      if (this.s.hidden.hideCache(r, things, rnd)) continue;
      const t = stores.length ? stores[Math.floor(rnd() * stores.length)] : tiles[Math.floor(rnd() * tiles.length)];
      g.ground.put(t.x, t.y, things);
      // Now and then set with a glyph that goes off when it is taken (game/magic/placed.ts).
      this.s.placed.guard(t.x, t.y, g.z, rnd);
    }
  }

  /**
   * A room to be told again when next stepped into (its residents changed: game/below/residents.ts), by
   * its residents' key ("r:<place>:<z>:<room>:<note>").
   */
  forget(room: string): void {
    const [, place, z, n] = room.split(':');
    this.told.delete(`${place}#${z}#${n}`);
  }

  /** Tells a numbered place stepped into: its name, and what is to be seen there (its creatures as they are now). */
  private tell(r: PlaceRoom, k: string): void {
    this.told.add(k);
    const g = this.s.game;
    const seen = r.notes.map((n, i) => ({ n, i })).filter(({ n }) => n.label !== 'Treasure' && n.label !== 'Trap' && n.text).map(({ n, i }) => (n.label === 'Creature' || n.label === 'Who is here' ? this.s.residents.told(`r:${r.place}:${r.z ?? 'g'}:${r.n}:${i}`, n.text) : n.text));
    g.say(`${r.title}: ${r.name.charAt(0).toLowerCase()}${r.name.slice(1)}.${seen.length ? ` ${seen.join(' ')}` : ''}`);
    // A hint of what lies about, if it was laid where the eye falls.
    const glint = [...g.ground.at(g.px, g.py)].find((i) => i.def === 'coins' || isCoin(i) || i.def === 'gem');
    if (glint) g.say(`Something glints at your feet: ${itemName(glint)}.`);
  }

  export(): BelowData {
    return { told: [...this.told].slice(-2000), stocked: [...this.stocked].slice(-2000), arrived: [...this.arrived] };
  }

  import(d: BelowData | undefined): void {
    this.told = new Set(d?.told ?? []);
    this.stocked = new Set(d?.stocked ?? []);
    this.arrived = new Set(d?.arrived ?? []);
  }
}
