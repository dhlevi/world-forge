/**
 * The labyrinths of the great cities (D3, 9 December 2026: docs/design/dungeons.md; core
 * dungeons/labyrinth.ts), in play. Part of the session (game/session.ts).
 *
 * - **The keeper:** in his hall at the foot of the gatehouse stair. Coming into it he tells the fee,
 *   the city's purse, and what his book holds: how many have come out from the heart since it was
 *   begun, when the last of them did, and the quickest.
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
import { Inventory } from '../actors/items/inventory';
import { Identity } from '../actors/components';
import type { TileAction } from './fieldcraft';
import type { PlaceRoom } from '../worker/protocol';
import type { PlaySession } from './session';
import { moneyWords } from './quests/words';
import { cheb } from '../util';

/** The keeper's fee to go in, and the city's purse for coming out from the heart (copper). */
export const LAB_FEE = 30, LAB_PURSE = 500;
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
  /** The labyrinths whose keeper has spoken this visit (not kept). */
  private greeted = new Set<string>();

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
    const near = s.below.placeNear(g.px, g.py, g.z);
    if (!near || !near.place.endsWith('/labyrinth')) {
      this.greeted.clear();
      return;
    }
    const place = near.place, title = near.title;
    const room = s.below.roomAt(g.px, g.py, g.z);
    const inHall = room?.place === place && room.name === HALL;
    if (inHall) {
      if (this.going?.place === place) this.end();
      if (!this.greeted.has(place)) {
        this.greeted.add(place);
        this.greet(place, title);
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

  /** The keeper's words on coming into his hall. */
  private greet(place: string, title: string): void {
    const b = bookOf(place), mine = this.done.filter((d) => d.place === place).length;
    const name = this.s.player?.get(Identity)?.d.given;
    this.g.say(`The keeper of ${title} looks up from his book. "The fee is ${moneyWords(LAB_FEE)}. Go in, find the heart, and come out again, and I write your name here with the ${b.n} who have done it since the book was begun, and the city pays you its purse of ${moneyWords(LAB_PURSE)}. The last of them came out ${b.years === 1 ? 'a year' : `${b.years} years`} ago; the quickest took ${b.quickest} hours. Most never come out at all."${mine ? ` Your own name${name ? `, ${name},` : ''} is in it already${mine > 1 ? `, ${mine} times` : ''}.` : ''}`);
  }

  /** Back in the keeper's hall from the maze: written in the book if the heart was reached; the gate locked behind. */
  private end(): void {
    const run = this.going!, g = this.g;
    this.going = null;
    if (run.heart !== null) {
      const hours = Math.max(1, Math.round((g.time - run.start) / 3600));
      if (run.paid) {
        const b = bookOf(run.place), quickest = Math.min(b.quickest, ...this.done.filter((d) => d.place === run.place && d.paid).map((d) => d.hours));
        this.done.push({ place: run.place, title: run.title, at: g.time, hours, paid: true });
        this.s.player?.get(Inventory)?.earn(LAB_PURSE);
        g.say(`You come back out of ${run.title} from its heart, in ${hours} hour${hours === 1 ? '' : 's'}. The keeper writes your name in his book${hours < quickest ? ', the quickest it has known' : ''}, and counts out the city's purse: ${moneyWords(LAB_PURSE)}.`);
      } else {
        this.done.push({ place: run.place, title: run.title, at: g.time, hours, paid: false });
        g.say(`You come back out of ${run.title} from its heart. The keeper looks at you a long while, and does not pick up his pen: you did not go in by his gate.`);
      }
    } else g.say(`You come back out of ${run.title}, and the keeper nods: most come back the way they went in, or not at all.`);
    this.lockGate(run.place);
  }

  /** The keeper locks the gate again. */
  private lockGate(place: string): void {
    const g = this.g, hall = this.hallOf(place);
    if (!hall) return;
    const locked = objectId('door_locked');
    for (let x = hall.x; x < hall.x + hall.w; x++) {
      const o = this.objName(x, hall.y - 1);
      if ((o === 'door' || o === 'door_open') && locked !== undefined && !(g.px === x && g.py === hall.y - 1)) g.map.setObjectAt(x, hall.y - 1, g.z, locked);
    }
    g.refresh();
  }

  /** Walking into the locked gate: what the keeper says. */
  bump(x: number, y: number): string | null {
    if (!this.gateAt(x, y, this.g.z) || this.objName(x, y) !== 'door_locked') return null;
    return `The gate is locked. "The fee is ${moneyWords(LAB_FEE)}," says the keeper; right-click the gate to pay him.`;
  }

  actions(x: number, y: number): TileAction[] {
    if (!this.gateAt(x, y, this.g.z) || this.objName(x, y) !== 'door_locked') return [];
    const money = this.s.player?.get(Inventory)?.money() ?? 0;
    return [{ id: 'lab-pay', label: `Pay the keeper the fee of ${moneyWords(LAB_FEE)}, and go in`, why: money < LAB_FEE ? `You have only ${moneyWords(money)}.` : null }];
  }

  async act(id: string, x: number, y: number): Promise<void> {
    const g = this.g, place = this.gateAt(x, y, g.z);
    if (id !== 'lab-pay' || !place || cheb({ x, y }, g.px, g.py) > 1) return;
    if (!this.s.player?.get(Inventory)?.pay(LAB_FEE)) return g.say('You have not the fee.');
    this.paid = place;
    const open = objectId('door_open');
    if (open !== undefined) g.map.setObjectAt(x, y, g.z, open);
    g.say('The keeper takes your coin, writes the day in his book, and unlocks the gate. "Mark your way," he says. "Few do."');
    g.refresh();
  }

  export(): LabyrinthData {
    return { run: this.going, done: this.done, paid: this.paid };
  }

  import(d: LabyrinthData | undefined): void {
    this.going = d?.run ?? null;
    this.done = d?.done ?? [];
    this.paid = d?.paid ?? null;
  }
}
