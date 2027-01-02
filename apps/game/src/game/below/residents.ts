/**
 * Residents that change (from play, 30 November 2026; docs/design/monsters.md, Lairs that change):
 * the creatures the atlas's key put in each numbered place are only its first residents. The game
 * keeps who lives there now (game/below/sites.ts) and shapes the worker's groups by it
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
 *   again (game/below/below.ts): the dead the wanderer left, or those who have moved in.
 * - **People** (game/below/dwellers.ts): a room of a tower, a ruin, a camp or a lived-in place may be
 *   taken by people instead (`PEOPLE_MOVE`): bandits (likelier far from the towns), deserters,
 *   smugglers, and cultists in towers and in crypts not laid to rest; a room people lived in is
 *   taken by people again.
 * - **Laying the dead to rest:** in a crypt or catacomb all of whose rooms about are cleared, at
 *   its altar or a tomb, an hour of rites (Theology) cleanses it (game/below/sites.ts, `cleanse`).
 */
import { hashString } from '@worldforge/core/gen/rng';
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { Skills } from '../../actors/components/index';
import type { AnimalGroup } from '../../worker/protocol';
import type { TileAction } from '../field/fieldcraft';
import { FieldWork } from '../field/fieldwork';
import type { Dwellers } from './sites';
import { FOLK_BY_ID } from './dwellers';
import { an, cap } from '../../util';

/** Weeks before a cleared room fills again (a range, by the room), and for the restless dead. */
const RESETTLE_WEEKS: [number, number] = [4, 8], UNDEAD_WEEKS: [number, number] = [1, 2];
/** In a hundred: rooms that stay empty once cleared (not the restless dead's). */
const STAY_EMPTY = 15;
const WEEK_S = 7 * 86400;
/** Seconds the rites for the dead take. */
const RITES_S = 3600;

/** Who moves into a cleared room, by the kind of place. */
const NEWCOMERS: Record<string, string[]> = {
  crypt: ['skeleton', 'ghoul', 'wraith', 'barrow_wight', 'banshee'],
  catacomb: ['skeleton', 'ghoul', 'wraith'],
  sewer: ['giant_rat', 'sewer_leech', 'drowned_dead', 'slime'],
  cave: ['wolf', 'brown_bear', 'giant_spider', 'cave_lizard', 'troll', 'bugbear', 'basilisk', 'slime'],
  deep: ['giant_spider', 'cave_lizard', 'troll'],
  mine: ['giant_centipede', 'giant_spider', 'cave_lizard', 'ghoul'],
  grove: ['wolf', 'boar', 'brown_bear', 'giant_spider', 'owlbear', 'bugbear'],
  pass: ['wolf', 'brown_bear'],
  tower: ['giant_spider', 'giant_rat', 'ghoul'],
  ruin: ['giant_rat', 'wolf', 'giant_spider', 'bugbear', 'cockatrice'],
};
/** People who take places, by kind: their chance in a hundred (more far from the towns), and who. */
const PEOPLE_MOVE: Record<string, { chance: number; who: string[] }> = {
  tower: { chance: 35, who: ['bandits', 'cultists', 'deserters'] },
  ruin: { chance: 40, who: ['bandits', 'bandits', 'deserters', 'smugglers'] },
  camp: { chance: 70, who: ['deserters', 'bandits'] },
  prison: { chance: 50, who: ['bandits', 'smugglers'] },
  school: { chance: 30, who: ['bandits', 'deserters'] },
  commandery: { chance: 30, who: ['deserters', 'bandits'] },
  retreat: { chance: 30, who: ['cultists', 'bandits'] },
  crypt: { chance: 10, who: ['cultists'] },
  catacomb: { chance: 10, who: ['cultists', 'smugglers'] },
  // (D1: the cult's temple and the sewers' dry rooms are taken by people again once cleared.)
  sewer: { chance: 8, who: ['smugglers', 'bandits', 'cultists'] },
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

/** Curses lifted only in their own way, not by the rites (game/quests/templates.ts, CURSE_JOBS). */
const OWN_WAY: Record<string, string> = {
  'eternal-winter': 'kindling the summer fire again at its heart',
  madness: 'finding the thing that whispers, and burning it',
  wasting: 'finding the wax image that was made, and burning it',
  drowning: 'raising the bones of the drowned and burying them in holy ground',
  'wandering-roads': 'setting the old boundary stone back by the road',
};

export class Residents extends FieldWork {
  static readonly IDS = new Set(['rites']);

  /** The kind of place a room key's place is (from the rooms asked for), if known. */
  kindOf(room: string): string {
    const place = room.split(':')[1];
    return this.s.below.roomsAbout().find((r) => r.place === place)?.kind ?? '';
  }

  /** Whether a place (by its rooms asked for) is at the heart of a curse. */
  private cursedPlace(place: string): boolean {
    return this.s.below.roomsAbout().some((r) => r.place === place && r.cursed);
  }

  /** The record of a room's residents, made from the worker's group the first time. */
  private record(room: string, gr: AnimalGroup): Dwellers {
    let d = this.s.sites.rooms.get(room);
    if (!d) {
      // (Cleared out by others before the wanderer ever came: game/below/sites.ts, `sweep`.)
      const swept = this.s.sites.sweptAt(room), n = gr.members.length;
      this.s.sites.rooms.set(room, (d = { species: gr.species, n, dead: swept === undefined ? 0 : n, since: 0, ...(swept === undefined ? {} : { clearedAt: swept }) }));
    }
    return d;
  }

  /** How long a cleared room stays empty (s), or null if it stays empty. */
  private delay(room: string, kind: string, wave: number): number | null {
    const h = hashString(`resettle#${room}#${wave}`);
    const place = room.split(':')[1];
    const restless = (DEAD_PLACES.has(kind) || this.cursedPlace(place)) && !this.s.sites.places.get(place)?.cleansed;
    if (!restless && h % 100 < STAY_EMPTY) return null;
    const [a, b] = restless ? UNDEAD_WEEKS : RESETTLE_WEEKS;
    return (a + ((h >>> 8) % (b - a + 1))) * WEEK_S;
  }

  /**
   * Who moves into a cleared room: beasts or the dead that suit the place, or people (game/
   * dwellers.ts) in towers, ruins, camps and the lived-in places: bandits, more often the farther
   * the place is from the towns; deserters; cultists in towers and in crypts not laid to rest. A
   * room people lived in is taken by people again.
   */
  private newcomer(room: string, kind: string, wave: number, folkRoom: boolean): { species: string; n: number } | null {
    const place = room.split(':')[1];
    const cleansed = !!this.s.sites.places.get(place)?.cleansed;
    const h = hashString(`newcomer#${room}#${wave}`), roll = (h >>> 16) % 100;
    const folk = PEOPLE_MOVE[kind];
    const times = this.times();
    if (folk && (folkRoom || roll < folk.chance + this.remoteness() + times.more)) {
      // Who comes, by the times (L2): deserters in a war or after one, bandits where folk are poor or
      // hungry, smugglers by a border with tolls to dodge.
      const list = folk.who.filter((id) => id !== 'cultists' || !cleansed);
      const weights = list.map((id) => times.weight[id] ?? 1);
      let x = ((h % 10007) / 10007) * weights.reduce((a, b) => a + b, 0), id = list[0];
      for (let i = 0; i < list.length; i++) if ((x -= weights[i]) < 0) {
        id = list[i];
        break;
      }
      return { species: `folk:${id}`, n: 2 + ((h >>> 8) % 4) + (times.more >= 15 ? 1 : 0) };
    }
    if (folkRoom) return null;
    const list = (DEAD_PLACES.has(kind) && cleansed ? VERMIN : NEWCOMERS[kind] ?? VERMIN).filter((id) => SPECIES_BY_ID.has(id));
    if (!list.length) return null;
    const sp = SPECIES_BY_ID.get(list[h % list.length])!;
    return { species: sp.id, n: sp.group[0] + ((h >>> 8) % (sp.group[1] - sp.group[0] + 1)) };
  }

  /**
   * The times about the wanderer, as they bear on who takes an empty place (L2: the economy, E4 and
   * E5): a war in the realm, or one ended within two years (deserters, and more folk on the move); a
   * poor or hungry country (bandits); a border where the tolls are high or the way shut (smugglers).
   */
  times(): { more: number; weight: Record<string, number> } {
    const s = this.s, m = s.markets.here();
    const weight: Record<string, number> = {};
    let more = 0;
    if (!m || m.realm < 0 || !s.realms.info) return { more, weight };
    const r = m.realm, now = this.g.time;
    const war = s.realms.atWar(r);
    const lately = [...s.realms.rel].some(([k, v]) => v.kind === 'truce' && now - v.since < 2 * 365 * 86400 && k.split('|').map(Number).includes(r));
    if (war || lately) {
      weight.deserters = war ? 4 : 2.5;
      more += war ? 15 : 8;
    }
    const cond = s.markets.condition(m), hungry = s.realms.harvest(r) < 0.75;
    if (cond < 35 || hungry) {
      weight.bandits = (weight.bandits ?? 1) * (cond < 35 ? 2 : 1) * (hungry ? 1.5 : 1);
      more += 10;
    }
    const nodes = s.markets.nodes ?? [];
    const border = m.nb.some((n) => {
      const o = nodes[n[0]];
      if (!o || o.realm === r) return false;
      const k = s.realms.kind(r, o.realm);
      return k === 'rival' || k === 'war' || k === 'truce';
    });
    if (border) weight.smugglers = 3;
    return { more, weight };
  }

  /** How much likelier people are to take a place far from the towns (outlaws keep away from the law): 0 to 30. */
  private remoteness(): number {
    const c = this.s.quests.countryOf(this.s.quests.hereKey().key);
    const near = Math.min(...(c?.towns ?? []).map((t) => t.km), 99);
    return Math.max(0, Math.min(30, Math.round((near - 5) * 1.5)));
  }

  /**
   * A cleared room filled again, if its time has come (by its place's kind, and whether people lived
   * there): its new record, or null. Shared by the beasts (`shape`) and the people (game/below/dwellers.ts).
   */
  refill(room: string, d: Dwellers, kind: string): Dwellers | null {
    if (d.clearedAt === undefined) return d;
    const wave = d.wave ?? 0, folkRoom = d.species.startsWith('folk:');
    const wait = this.delay(room, kind, wave);
    if (wait === null || this.g.time < d.clearedAt + wait) return null;
    const nc = this.newcomer(room, kind, wave, folkRoom);
    if (!nc) return null;
    const next = { species: nc.species, n: nc.n, dead: 0, since: d.clearedAt + wait, wave: wave + 1 };
    this.s.sites.rooms.set(room, next);
    this.s.below.forget(room);
    return next;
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
      const d = this.refill(room, this.record(room, gr), this.kindOf(room));
      // Not yet filled again; or people have moved in (game/below/dwellers.ts places them).
      if (!d || !SPECIES_BY_ID.has(d.species)) continue;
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
   * What is told of a room's creature note (game/below/below.ts): the key's words while its first
   * residents live, else who lives there now, or that they are dead.
   */
  told(room: string, keyText: string): string {
    const d = this.s.sites.rooms.get(room);
    if (!d) return keyText;
    const sp = SPECIES_BY_ID.get(d.species), folk = FOLK_BY_ID.get(d.species.replace(/^folk:/, ''));
    const name = sp ? (d.n > 1 ? sp.plural : sp.name) : folk ? (d.n > 1 ? folk.many : folk.one) : 'creatures';
    if (d.clearedAt !== undefined) return d.wave ? `The ${name} that had moved in here lie dead.` : `${keyText.replace(/\.$/, '')}: so the tale went. They lie dead now, and nothing has moved in yet.`;
    if (d.wave) return folk ? `${cap(d.n > 1 ? `${d.n} ${name} have` : `${an(name)} has`)} taken this place for their own.` : `${d.n > 1 ? `${d.n} ${name} have` : `${cap(an(name))} has`} made this place ${d.n > 1 ? 'their' : 'its'} lair.`;
    return keyText;
  }

  // ---- Laying the dead to rest ------------------------------------------------------------------

  /**
   * The crypt or catacomb about, or the cursed place (the heart of a cursed land), if all its
   * rooms' residents known here are dead: and whether it is cursed.
   */
  private restingPlace(): { place: string; cursed: boolean; curse?: string; heart?: number } | null {
    const rooms = this.s.below.roomsAbout().filter((r) => DEAD_PLACES.has(r.kind) || r.cursed);
    if (!rooms.length) return null;
    const place = rooms[0].place, cursed = !!rooms[0].cursed;
    if (this.s.sites.places.get(place)?.cleansed) return null;
    for (const [k, d] of this.s.sites.rooms) if (k.split(':')[1] === place && d.clearedAt === undefined) return null;
    return { place, cursed, ...(rooms[0].curse ? { curse: rooms[0].curse } : {}), ...(rooms[0].heart !== undefined ? { heart: rooms[0].heart } : {}) };
  }

  /**
   * Why the rites will not lift a land's curse at its heart, if they will not: some curses are lifted
   * only in their own way (game/quests/templates.ts, CURSE_JOBS).
   */
  private ritesWont(at: { cursed: boolean; curse?: string; heart?: number }): string | null {
    const way = at.cursed && at.heart !== undefined && at.curse ? OWN_WAY[at.curse] : undefined;
    return way ? `The rites alone will not lift this curse: it is said to be lifted by ${way}.` : null;
  }

  /** The chance (in a hundred) of the rites going well: the wanderer's best knowledge of any faith (Theology). */
  private ritesChance(): number {
    const k = Object.values(this.s.player?.get(Skills)?.d.knowledge ?? {}).filter((v) => v.kind === 'theology');
    return Math.max(20, Math.min(95, 30 + Math.max(0, ...k.map((v) => v.level))));
  }

  actions(x: number, y: number): TileAction[] {
    const g = this.g, a = this.s.player;
    if (!a || g.z === null) return [];
    const o = g.map.objectName(x, y, g.z);
    const at = this.restingPlace();
    // At an altar or a tomb; at the heart of a curse, anywhere in it (where the wanderer stands).
    if (!at || !(o === 'altar' || o === 'tomb' || (at.cursed && x === g.px && y === g.py))) return [];
    return [{ id: 'rites', label: `${at.cursed ? 'Lift the curse on this place' : 'Lay the dead of this place to rest'}, an hour of rites (Theology: ${this.ritesChance()} in 100)`, why: this.ritesWont(at) }];
  }

  async act(_id: string, _x: number, _y: number): Promise<void> {
    const g = this.g, a = this.s.player, at = this.restingPlace();
    if (!a || !at) return;
    const place = at.place;
    if (this.ritesWont(at)) return;
    if (!(await this.spend(RITES_S, 'The rites for the dead'))) return;
    if (g.dice.random() * 100 < this.ritesChance()) {
      this.s.sites.cleanse(place, g.time);
      g.say(at.cursed ? 'You speak the rites at the heart of the curse. Something heavy goes out of the air, and far off a bird begins to sing: the curse is lifted.' : 'You speak the rites over the bones, and the cold in the air seems to lift. The dead here will rest now.');
      // At the heart of a cursed land, the land's own curse is lifted, and it begins to heal (game/below/curses.ts).
      if (at.cursed) this.s.curses.liftAt(g.px, g.py);
    } else g.say('You stumble over the rites, and the silence that answers is not a peaceful one. You may try again.');
    this.s.advance(0);
  }
}
