/**
 * Residents that change (from play, 30 November 2026; docs/design/monsters.md, Lairs that change):
 * the creatures the atlas's key put in each numbered place are only its first residents. The game
 * keeps who lives there now (game/sites.ts) and shapes the worker's groups by it
 * (worker/denizens.ts, world/fauna.ts).
 *
 * - **Killed for good:** a resident group's id no longer changes with the week, so those killed
 *   (the fauna's `gone`) stay dead; when the last of a group dies, its room is cleared.
 * - **Resettled:** a cleared room fills again after four to eight weeks (the same for a room each
 *   time, by its key), with creatures that suit the place: beasts in caves and groves, vermin and
 *   the drowned dead in sewers, the dead in crypts. About one room in seven stays empty. A crypt
 *   or catacomb whose dead have not been laid to rest fills again with the restless dead within one
 *   or two weeks; one laid to rest draws only vermin.
 * - **Told:** stepping into a room whose residents have changed since it was last told tells it
 *   again (game/below.ts): the dead the wanderer left, or those who have moved in.
 * - **Laying the dead to rest:** in a crypt or catacomb all of whose rooms about are cleared, at
 *   its altar or a tomb, an hour of rites (Theology) cleanses it (game/sites.ts, `cleanse`).
 */
import { hashString } from '@worldforge/core/gen/rng';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Skills } from '../actors/components';
import type { AnimalGroup } from '../worker/protocol';
import type { TileAction } from './fieldcraft';
import { FieldWork } from './fieldwork';
import type { Dwellers } from './sites';

/** Weeks before a cleared room fills again (a range, by the room), and for the restless dead. */
const RESETTLE_WEEKS: [number, number] = [4, 8], UNDEAD_WEEKS: [number, number] = [1, 2];
/** In a hundred: rooms that stay empty once cleared (not the restless dead's). */
const STAY_EMPTY = 15;
const WEEK_S = 7 * 86400;
/** Seconds the rites for the dead take. */
const RITES_S = 3600;

/** Who moves into a cleared room, by the kind of place. */
const NEWCOMERS: Record<string, string[]> = {
  crypt: ['skeleton', 'ghoul', 'wraith', 'barrow_wight'],
  catacomb: ['skeleton', 'ghoul', 'wraith'],
  sewer: ['giant_rat', 'sewer_leech', 'drowned_dead'],
  cave: ['wolf', 'brown_bear', 'giant_spider', 'cave_lizard', 'troll'],
  deep: ['giant_spider', 'cave_lizard', 'troll'],
  mine: ['giant_centipede', 'giant_spider', 'cave_lizard', 'ghoul'],
  grove: ['wolf', 'boar', 'brown_bear', 'giant_spider'],
  pass: ['wolf', 'brown_bear'],
  tower: ['giant_spider', 'giant_rat', 'ghoul'],
  ruin: ['giant_rat', 'wolf', 'giant_spider'],
};
/** Vermin, for a crypt laid to rest. */
const VERMIN = ['giant_rat', 'giant_centipede'];
const DEAD_PLACES = new Set(['crypt', 'catacomb']);

/** A resident group's room key ("r:<place>:<z>:<room>:<note>") from a group's id (with its week, or its wave). */
export function roomOf(groupId: string): string | null {
  if (!groupId.startsWith('r:')) return null;
  const parts = groupId.split(':');
  return parts.length >= 6 ? parts.slice(0, 5).join(':') : null;
}

export class Residents extends FieldWork {
  static readonly IDS = new Set(['rites']);

  /** The kind of place a room key's place is (from the rooms asked for), if known. */
  private kindOf(room: string): string {
    const place = room.split(':')[1];
    return this.s.below.roomsAbout().find((r) => r.place === place)?.kind ?? '';
  }

  /** The record of a room's residents, made from the worker's group the first time. */
  private record(room: string, gr: AnimalGroup): Dwellers {
    let d = this.s.sites.rooms.get(room);
    if (!d) this.s.sites.rooms.set(room, (d = { species: gr.species, n: gr.members.length, dead: 0, since: 0 }));
    return d;
  }

  /** How long a cleared room stays empty (s), or null if it stays empty. */
  private delay(room: string, kind: string, wave: number): number | null {
    const h = hashString(`resettle#${room}#${wave}`);
    const place = room.split(':')[1];
    const restless = DEAD_PLACES.has(kind) && !this.s.sites.places.get(place)?.cleansed;
    if (!restless && h % 100 < STAY_EMPTY) return null;
    const [a, b] = restless ? UNDEAD_WEEKS : RESETTLE_WEEKS;
    return (a + ((h >>> 8) % (b - a + 1))) * WEEK_S;
  }

  /** Who moves into a cleared room. */
  private newcomer(room: string, kind: string, wave: number): { species: string; n: number } | null {
    const place = room.split(':')[1];
    const list = (DEAD_PLACES.has(kind) && this.s.sites.places.get(place)?.cleansed ? VERMIN : NEWCOMERS[kind] ?? VERMIN).filter((id) => SPECIES_BY_ID.has(id));
    if (!list.length) return null;
    const h = hashString(`newcomer#${room}#${wave}`);
    const sp = SPECIES_BY_ID.get(list[h % list.length])!;
    return { species: sp.id, n: sp.group[0] + ((h >>> 8) % (sp.group[1] - sp.group[0] + 1)) };
  }

  /**
   * The worker's groups shaped by the record (world/fauna.ts, `shape`): a room's group by who lives
   * there now, under an id that does not change with the week (so the dead stay dead); none for a
   * room cleared and not yet filled again.
   */
  shape(groups: AnimalGroup[]): AnimalGroup[] {
    const g = this.g, out: AnimalGroup[] = [];
    for (const gr of groups) {
      const room = roomOf(gr.id);
      if (!room || /:w\d+$/.test(gr.id)) {
        out.push(gr);
        continue;
      }
      let d = this.record(room, gr);
      if (d.clearedAt !== undefined) {
        const kind = this.kindOf(room), wave = d.wave ?? 0;
        const wait = this.delay(room, kind, wave);
        const nc = wait !== null && g.time >= d.clearedAt + wait ? this.newcomer(room, kind, wave) : null;
        if (!nc) continue;
        d = { species: nc.species, n: nc.n, dead: 0, since: d.clearedAt + (wait ?? 0), wave: wave + 1 };
        this.s.sites.rooms.set(room, d);
        this.s.below.forget(room);
      }
      // Where the key's group stood, and about them for more.
      const members = gr.members.slice(0, d.n);
      for (let i = 0; members.length < d.n && i < gr.members.length * 4; i++) {
        const m = gr.members[i % gr.members.length], dx = ((i >> 1) % 3) - 1, dy = (i % 3) - 1;
        const spot = { x: m.x + dx, y: m.y + dy, z: m.z };
        if (g.map.passableAt(spot.x, spot.y, spot.z) && !members.some((o) => o.x === spot.x && o.y === spot.y)) members.push(spot);
      }
      out.push({ ...gr, id: `${room}:w${d.wave ?? 0}`, species: d.species, members });
    }
    return out;
  }

  /** A beast killed (world/fauna.ts, `onKilled`): one of a room's residents dead; the room cleared with the last. */
  killed(groupId: string): void {
    const room = roomOf(groupId);
    const d = room ? this.s.sites.rooms.get(room) : undefined;
    if (!room || !d || d.clearedAt !== undefined) return;
    d.dead++;
    if (d.dead >= d.n) {
      d.clearedAt = this.g.time;
      this.s.below.forget(room);
    }
  }

  /**
   * What is told of a room's creature note (game/below.ts): the key's words while its first
   * residents live, else who lives there now, or that they are dead.
   */
  told(room: string, keyText: string): string {
    const d = this.s.sites.rooms.get(room);
    if (!d) return keyText;
    const sp = SPECIES_BY_ID.get(d.species);
    const name = sp ? (d.n > 1 ? sp.plural : sp.name) : 'creatures';
    if (d.clearedAt !== undefined) return d.wave ? `The ${name} that had moved in here lie dead.` : `${keyText.replace(/\.$/, '')}: so the tale went. They lie dead now, and nothing has moved in yet.`;
    if (d.wave) return `${d.n > 1 ? `${d.n} ${name} have` : `A ${name} has`} made this place ${d.n > 1 ? 'their' : 'its'} lair.`;
    return keyText;
  }

  // ---- Laying the dead to rest ------------------------------------------------------------------

  /** The crypt or catacomb about, if all its rooms' residents known here are dead. */
  private restingPlace(): string | null {
    const rooms = this.s.below.roomsAbout().filter((r) => DEAD_PLACES.has(r.kind));
    if (!rooms.length) return null;
    const place = rooms[0].place;
    if (this.s.sites.places.get(place)?.cleansed) return null;
    for (const [k, d] of this.s.sites.rooms) if (k.split(':')[1] === place && d.clearedAt === undefined) return null;
    return place;
  }

  /** The chance (in a hundred) of the rites going well: the wanderer's best knowledge of any faith (Theology). */
  private ritesChance(): number {
    const k = Object.values(this.s.player?.get(Skills)?.d.knowledge ?? {}).filter((v) => v.kind === 'theology');
    return Math.max(20, Math.min(95, 30 + Math.max(0, ...k.map((v) => v.level))));
  }

  actions(x: number, y: number): TileAction[] {
    const g = this.g, a = this.s.player;
    if (!a || g.z === null) return [];
    const o = OBJECT_TILES[g.map.objectAt(x, y, g.z)]?.name;
    if (o !== 'altar' && o !== 'tomb') return [];
    const place = this.restingPlace();
    if (!place) return [];
    return [{ id: 'rites', label: `Lay the dead of this place to rest, an hour of rites (Theology: ${this.ritesChance()} in 100)` }];
  }

  async act(_id: string, _x: number, _y: number): Promise<void> {
    const g = this.g, a = this.s.player, place = this.restingPlace();
    if (!a || !place) return;
    if (!(await this.spend(RITES_S, 'The rites for the dead'))) return;
    if (g.dice.random() * 100 < this.ritesChance()) {
      this.s.sites.cleanse(place, g.time);
      g.say('You speak the rites over the bones, and the cold in the air seems to lift. The dead here will rest now.');
    } else g.say('You stumble over the rites, and the silence that answers is not a peaceful one. You may try again.');
    this.s.advance(0);
  }
}
