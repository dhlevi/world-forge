/**
 * The labyrinths of the great cities (D3, 9 December 2026: docs/design/dungeons.md; core
 * dungeons/labyrinth.ts), in play. Part of the session (game/session.ts).
 *
 * - **The keepers** (from play, 9 December 2026): three townsfolk of the gatehouse (core
 *   people/residents.ts), who keep the gate in watches, day, evening and night (people/routine.ts),
 *   at the keeper's hall below (worker/people.ts), and go home to eat and sleep. The one on watch, in
 *   the hall, tells the fee, the city's purse and what the book holds; takes the fee and opens the
 *   gate; writes the wanderer in the book and pays the purse; and locks the gate again. With no
 *   keeper at the table the gate cannot be paid for, and a claim waits for one.
 * - **One dead:** another townsperson of the city (an adult, not of the watch, a stranger or a
 *   child) is made keeper in their place, at their watch, and it is talked of.
 * - **The gate:** locked. The keeper opens it for the fee (the skill menu on the gate); a key found
 *   in the maze does not open it. It can be picked or forced as any lock can, but one who goes in so
 *   is not written in the book, whatever they do.
 * - **The run:** from going through the gate to coming back into the keeper's hall. Reaching the
 *   heart of the labyrinth is marked; coming back out from it, the keeper writes the wanderer's name
 *   in his book (with the hours it took, and whether it was the quickest the book has known), and,
 *   if the fee was paid, the city's purse is paid. Coming out, the keeper locks the gate behind them.
 * - **The record:** each time the wanderer came out from the heart, kept in the save.
 */
import { hashString } from '@worldforge/core/gen/rng';
import { OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { Inventory } from '../../actors/items/inventory';
import { Identity } from '../../actors/components/index';
import type { TileAction } from '../field/fieldcraft';
import type { PlaceRoom } from '../../worker/protocol';
import type { PlaySession } from '../session';
import { moneyWords } from '../quests/words';
import { callName } from '../../world/folk-fight';
import type { Resident } from '../../world/population';
import type { PlacedPerson } from '../../worker/protocol';
import { cap, cheb } from '../../util';

/** The keeper's fee to go in, and the city's purse for coming out from the heart (copper). */
export const LAB_FEE = 30, LAB_PURSE = 500;
/** How far (tiles) from the keeper's hall a keeper on their watch may step and still keep the gate. */
const WATCH_NEAR = 6;
const HALL = "The keeper's hall", HEART = 'The heart of the labyrinth';

/** A time the wanderer came out from the heart of a labyrinth. */
export interface LabyrinthDone {
  place: string;
  title: string;
  at: number;
  hours: number;
  paid: boolean;
}
interface Run {
  place: string;
  title: string;
  paid: boolean;
  start: number;
  heart: number | null;
}
export interface LabyrinthData {
  run?: Run | null;
  done?: LabyrinthDone[];
  paid?: string | null;
  /** Townsfolk made keepers in the place of the dead, by their id: the labyrinth's settlement and the watch. */
  appointed?: Record<string, { site: string; slot: number }>;
  /** Each labyrinth's keepers as last known, by settlement and watch: their id and name. */
  keepers?: Record<string, Record<number, { id: string; name: string }>>;
  /** Come out from the heart with no keeper at the table: the book and the purse wait for one. */
  owed?: Run | null;
}

/** What the keeper's book holds of those before the wanderer: how many came out, how long ago the last, the quickest (hours). */
export function bookOf(place: string): { n: number; years: number; quickest: number } {
  const h = hashString(`book#${place}`);
  return { n: 3 + (h % 9), years: 1 + ((h >>> 4) % 12), quickest: 3 + ((h >>> 8) % 6) };
}

export class Labyrinths {
  static readonly IDS = new Set(['lab-pay']);
  private going: Run | null = null;
  private done: LabyrinthDone[] = [];
  /** The labyrinth whose fee is paid, for the next going in. */
  private paid: string | null = null;
  /** The labyrinths whose keeper has spoken this visit (not kept): by place and keeper. */
  private greeted = new Set<string>();
  private appointedIds: Record<string, { site: string; slot: number }> = {};
  private keepers = new Map<string, Map<number, { id: string; name: string }>>();
  private owed: Run | null = null;

  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }

  /** The times the wanderer came out from the heart of a labyrinth. */
  get record(): readonly LabyrinthDone[] {
    return this.done;
  }

  /** The keeper's hall of the labyrinth a room belongs to, if it is loaded about. */
  private hallOf(place: string): PlaceRoom | null {
    return this.s.below.roomsAbout().find((r) => r.place === place && r.name === HALL) ?? null;
  }

  /** The gate of a labyrinth (the door in the wall above its keeper's hall), if a tile is one. */
  gateAt(x: number, y: number, z: number | null): string | null {
    const near = this.s.below.placeNear(x, y, z);
    if (!near || !near.place.endsWith('/labyrinth')) return null;
    const hall = this.hallOf(near.place);
    return hall && hall.z === z && y === hall.y - 1 && x >= hall.x && x < hall.x + hall.w ? near.place : null;
  }

  private objName(x: number, y: number): string {
    return OBJECT_TILES[this.g.map.objectAt(x, y, this.g.z)]?.name ?? 'none';
  }

  /** Each turn on the local map: the keeper's words, the run begun, the heart reached, the run ended. */
  run(): void {
    const s = this.s, g = this.g;
    if (s.state.mode !== 'local') return;
    this.succeed();
    const near = s.below.placeNear(g.px, g.py, g.z);
    if (!near || !near.place.endsWith('/labyrinth')) {
      this.greeted.clear();
      return;
    }
    const place = near.place, title = near.title;
    const room = s.below.roomAt(g.px, g.py, g.z);
    const inHall = room?.place === place && room.name === HALL;
    if (inHall) {
      const keeper = this.onWatch(place);
      if (this.going?.place === place) {
        const run = this.going;
        this.going = null;
        if (keeper) this.end(run, keeper);
        else if (run.heart !== null) {
          this.owed = run;
          g.say(`You come back out of ${run.title} from its heart, but there is no keeper at the table to write it in the book. One will come on watch.`);
        } else g.say(`You come back out of ${run.title}. The keeper's table stands empty.`);
      } else if (keeper && this.owed?.place === place) {
        const run = this.owed;
        this.owed = null;
        this.end(run, keeper);
      } else if (keeper && !this.going && this.paid !== place) this.lockGate(place);
      const k = `${place}#${keeper?.p.id ?? ''}`;
      if (!this.greeted.has(k)) {
        this.greeted.add(k);
        if (keeper) this.greet(place, title, keeper);
        else g.say(`The keeper's table in ${title} stands empty, the book shut upon it: no one is on watch.`);
      }
      return;
    }
    // In the maze: the run begun, if it was not.
    if (this.going?.place !== place) {
      const paid = this.paid === place;
      this.paid = null;
      this.going = { place, title, paid, start: g.time, heart: null };
      if (!paid) g.say('You are in the labyrinth without the keeper\'s leave: whatever you find in it, your name will not go in his book.');
    }
    if (room?.place === place && room.name === HEART && this.going.heart === null) {
      this.going.heart = g.time;
      g.say(`You stand at the heart of ${title}. Now to find the way out again.`);
    }
  }

  /**
   * The keeper on watch in a labyrinth's hall, if one is there: on their watch (their plan's work),
   * awake and at ease, in the hall or a few paces from it (a keeper who steps away from the table for
   * a moment is still on watch: from play, 9 December 2026).
   */
  onWatch(place: string): Resident | null {
    const hall = this.hallOf(place), site = place.slice(0, -'/labyrinth'.length);
    if (!hall) return null;
    for (const r of this.s.people.all()) {
      if (r.p.keeperOf?.site !== site || r.z !== hall.z || r.plight || r.fight || r.where === 'asleep' || (r.stop && r.stop.act !== 'work') || this.s.people.dead.has(r.p.id)) continue;
      if (r.x >= hall.x - WATCH_NEAR && r.x < hall.x + hall.w + WATCH_NEAR && r.y >= hall.y - WATCH_NEAR && r.y < hall.y + hall.h + WATCH_NEAR) return r;
    }
    return null;
  }

  /** The labyrinth a keeper keeps, as its place id (its settlement's), if they are one. */
  private placeOf(r: Resident): string | null {
    return r.p.keeperOf ? `${r.p.keeperOf.site}/labyrinth` : null;
  }

  /** What may be asked of a keeper when talking to them (game/town/conversation.ts): to pay the fee and go in, and of the book. */
  talkOptions(r: Resident): { id: string; label: string; why?: string | null }[] {
    const place = this.placeOf(r);
    if (!place) return [];
    const k = this.onWatch(place), money = this.s.player?.get(Inventory)?.money() ?? 0;
    const why = k !== r ? 'I am not on watch. Ask whoever keeps the gate now, at the table below.'
      : this.paid === place ? 'You have paid; the gate is open to you.'
        : !this.gateTile(place) ? 'Come down to the gate first.'
          : money < LAB_FEE ? `You have only ${moneyWords(money)}.` : null;
    return [
      { id: 'lab-pay', label: `I would go into the labyrinth. (Pay the fee of ${moneyWords(LAB_FEE)})`, why },
      { id: 'lab-book', label: 'Tell me of the book.' },
    ];
  }

  /** A keeper asked (game/town/conversation.ts). Returns what they say. */
  talk(id: string, r: Resident): string | null {
    const place = this.placeOf(r);
    if (!place) return null;
    if (id === 'lab-book') {
      const b = bookOf(place), mine = this.done.filter((d) => d.place === place && d.paid);
      return `${b.n} names since the book was begun, of those who came out from the heart. The last was ${b.years === 1 ? 'a year' : `${b.years} years`} ago, and the quickest took ${b.quickest} hours.${mine.length ? ` Yours is here too, ${mine.length === 1 ? 'once' : `${mine.length} times`}: ${Math.min(...mine.map((d) => d.hours))} hours at your best.` : ' Most who go in never come out at all.'}`;
    }
    if (id !== 'lab-pay' || this.onWatch(place) !== r) return null;
    const gate = this.gateTile(place);
    if (!gate || !this.s.player?.get(Inventory)?.pay(LAB_FEE)) return null;
    this.open(place, gate);
    return `${moneyWords(LAB_FEE)}, then. There: the gate is open. Mark your way. Few do.`;
  }

  /** A labyrinth's gate, if its hall is loaded about: the tile of the door in the wall above the hall. */
  private gateTile(place: string): { x: number; y: number } | null {
    const hall = this.hallOf(place), g = this.g;
    if (!hall || hall.z !== g.z) return null;
    for (let x = hall.x; x < hall.x + hall.w; x++) if (/^door/.test(this.objName(x, hall.y - 1))) return { x, y: hall.y - 1 };
    return null;
  }

  /** The fee paid: the gate unlocked and opened for the wanderer. */
  private open(place: string, gate: { x: number; y: number }): void {
    const g = this.g, open = objectId('door_open');
    this.paid = place;
    if (open !== undefined) g.map.setObjectAt(gate.x, gate.y, g.z, open);
    g.refresh();
  }

  /** What the keeper on watch is called in the telling ("Hild, the keeper", or "the keeper"). */
  private keeperName(k: Resident): string {
    const n = callName(k, this.s.people.opinions);
    return /^the /.test(n) ? 'the keeper' : `${n}, the keeper`;
  }

  /** The keeper's words on coming into his hall. */
  private greet(place: string, title: string, keeper: Resident): void {
    const b = bookOf(place), mine = this.done.filter((d) => d.place === place).length;
    const name = this.s.player?.get(Identity)?.d.given;
    const her = keeper.p.female ? 'her' : 'his';
    this.g.say(`${cap(this.keeperName(keeper))} of ${title}, on watch, looks up from ${her} book. "The fee is ${moneyWords(LAB_FEE)}. Go in, find the heart, and come out again, and I write your name here with the ${b.n} who have done it since the book was begun, and the city pays you its purse of ${moneyWords(LAB_PURSE)}. The last of them came out ${b.years === 1 ? 'a year' : `${b.years} years`} ago; the quickest took ${b.quickest} hours. Most never come out at all."${mine ? ` Your own name${name ? `, ${name},` : ''} is in it already${mine > 1 ? `, ${mine} times` : ''}.` : ''}`);
  }

  /** Back in the keeper's hall from the maze (or a claim waiting for a keeper): written in the book if the heart was reached; the gate locked behind. */
  private end(run: Run, keeper: Resident): void {
    const g = this.g, who = this.keeperName(keeper), her = keeper.p.female ? 'her' : 'his';
    if (run.heart !== null) {
      const hours = Math.max(1, Math.round((g.time - run.start) / 3600));
      if (run.paid) {
        const b = bookOf(run.place), quickest = Math.min(b.quickest, ...this.done.filter((d) => d.place === run.place && d.paid).map((d) => d.hours));
        this.done.push({ place: run.place, title: run.title, at: g.time, hours, paid: true });
        this.s.player?.get(Inventory)?.earn(LAB_PURSE);
        g.say(`You come back out of ${run.title} from its heart, in ${hours} hour${hours === 1 ? '' : 's'}. ${cap(who)} writes your name in the book${hours < quickest ? ', the quickest it has known' : ''}, and counts out the city's purse: ${moneyWords(LAB_PURSE)}.`);
      } else {
        this.done.push({ place: run.place, title: run.title, at: g.time, hours, paid: false });
        g.say(`You come back out of ${run.title} from its heart. ${cap(who)} looks at you a long while, and does not pick up ${her} pen: you did not go in by the gate.`);
      }
    } else g.say(`You come back out of ${run.title}, and ${who} nods: most come back the way they went in, or not at all.`);
    this.lockGate(run.place);
  }

  /** The keeper locks the gate again. */
  private lockGate(place: string): void {
    const g = this.g, hall = this.hallOf(place);
    if (!hall) return;
    const locked = objectId('door_locked');
    let changed = false;
    for (let x = hall.x; x < hall.x + hall.w; x++) {
      const o = this.objName(x, hall.y - 1);
      if ((o === 'door' || o === 'door_open') && locked !== undefined && !(g.px === x && g.py === hall.y - 1)) {
        g.map.setObjectAt(x, hall.y - 1, g.z, locked);
        changed = true;
      }
    }
    // (Only when something changed: this runs each turn, and a refresh runs the turn.)
    if (changed) g.refresh();
  }

  /** Walking into the locked gate: what the keeper says (or that there is none on watch). */
  bump(x: number, y: number): string | null {
    const place = this.gateAt(x, y, this.g.z);
    if (!place || this.objName(x, y) !== 'door_locked') return null;
    const k = this.onWatch(place);
    return k ? `The gate is locked. "The fee is ${moneyWords(LAB_FEE)}," says ${this.keeperName(k)}; right-click the gate to pay.` : 'The gate is locked, and no keeper is at the table to open it.';
  }

  actions(x: number, y: number): TileAction[] {
    const place = this.gateAt(x, y, this.g.z);
    if (!place || this.objName(x, y) !== 'door_locked') return [];
    const money = this.s.player?.get(Inventory)?.money() ?? 0, k = this.onWatch(place);
    return [{ id: 'lab-pay', label: `Pay the keeper the fee of ${moneyWords(LAB_FEE)}, and go in`, why: !k ? 'No keeper is on watch at the table; the gate stays locked until one comes.' : money < LAB_FEE ? `You have only ${moneyWords(money)}.` : null }];
  }

  async act(id: string, x: number, y: number): Promise<void> {
    const g = this.g, place = this.gateAt(x, y, g.z);
    if (id !== 'lab-pay' || !place || cheb({ x, y }, g.px, g.py) > 1) return;
    const k = this.onWatch(place);
    if (!k) return g.say('No keeper is on watch to take the fee.');
    if (!this.s.player?.get(Inventory)?.pay(LAB_FEE)) return g.say('You have not the fee.');
    this.open(place, { x, y });
    g.say(`${cap(this.keeperName(k))} takes your coin, writes the day in the book, and unlocks the gate. "Mark your way," ${k.p.female ? 'she' : 'he'} says. "Few do."`);
  }

  // ---- The keepers: who keeps each gate, and another made keeper when one dies --------------------

  /** Those made keepers in the place of the dead (for the worker, which places them so: worker/people.ts). */
  appointed(): Record<string, { site: string; slot: number }> {
    return this.appointedIds;
  }

  /** The people the worker has placed: each labyrinth's keepers noted, by watch (the living before the dead). */
  observe(people: PlacedPerson[]): void {
    for (const p of people) {
      const k = p.keeperOf;
      if (!k) continue;
      let m = this.keepers.get(k.site);
      if (!m) this.keepers.set(k.site, (m = new Map()));
      const had = m.get(k.slot);
      const dead = this.s.people.dead.has(p.id);
      if (!had || (!dead && (this.s.people.dead.has(had.id) || this.appointedIds[p.id]))) m.set(k.slot, { id: p.id, name: p.name });
    }
  }

  /** A keeper dead: another of the city's people made keeper at their watch, if any of them is about. Returns whether one was. */
  succeed(): boolean {
    let done = false;
    for (const [site, m] of this.keepers) for (const [slot, k] of m) {
      if (!this.s.people.dead.has(k.id)) continue;
      const cands = [...this.s.people.all()].filter((r) => r.present && r.p.homeId.startsWith(`${site}/`) && r.p.age >= 18 && r.p.age <= 60 && !r.p.keeperOf && !r.p.tie && !r.plight && !r.fight
        && !['bandit', 'guard', 'guest', 'child', 'beggar'].includes(r.p.template) && !this.s.people.dead.has(r.p.id) && !this.appointedIds[r.p.id]);
      if (!cands.length) continue;
      const pickd = cands.sort((a, b) => hashString(`keeper#${site}#${slot}#${a.p.id}`) - hashString(`keeper#${site}#${slot}#${b.p.id}`))[0];
      this.appointedIds[pickd.p.id] = { site, slot };
      for (const [id, a] of Object.entries(this.appointedIds)) if (a.site === site && a.slot === slot && id === k.id) delete this.appointedIds[id];
      m.set(slot, { id: pickd.p.id, name: pickd.p.name });
      pickd.p.keeperOf = { site, slot };
      const trade = pickd.p.trade;
      pickd.p.trade = 'keeper of the labyrinth';
      this.g.say(`Word goes round the town: ${pickd.p.name}, ${/^[aeiou]/.test(trade) ? 'an' : 'a'} ${trade}, is to keep the labyrinth's gate in the place of ${k.name}, who is dead.`);
      done = true;
    }
    if (done) this.s.people.reask();
    return done;
  }

  export(): LabyrinthData {
    const keepers: Record<string, Record<number, { id: string; name: string }>> = {};
    for (const [site, m] of this.keepers) keepers[site] = Object.fromEntries(m);
    return { run: this.going, done: this.done, paid: this.paid, appointed: this.appointedIds, keepers, owed: this.owed };
  }

  import(d: LabyrinthData | undefined): void {
    this.going = d?.run ?? null;
    this.done = d?.done ?? [];
    this.paid = d?.paid ?? null;
    this.appointedIds = { ...(d?.appointed ?? {}) };
    this.keepers = new Map(Object.entries(d?.keepers ?? {}).map(([site, m]) => [site, new Map(Object.entries(m).map(([k, v]) => [Number(k), v]))]));
    this.owed = d?.owed ?? null;
  }
}
