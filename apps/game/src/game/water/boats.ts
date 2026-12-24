/**
 * Craft on the water (docs/design/water.md, W2): rafts and punts the wanderer builds, and rowing
 * boats hired at a town's waterside. Each is a thing on a water tile of the local map (core
 * local/tiles.ts: `raft`, `punt`, `rowboat`), saved with the map's changes.
 *
 * - **Launching:** a raft or a punt made (data/recipes/wood.json, "Rafts and boats") is set down
 *   beside the wanderer; right-clicking open water beside it launches it there.
 * - **Boarding:** walking onto it from the shore or the shallows (or climbing on from the water).
 *   Aboard, there is no swimming and the load stays dry.
 * - **Going:** a step onto open water beside it takes the craft and the wanderer along: a raft at
 *   a slow walk (four seconds a tile), a punt at a walk (two and a half), a rowing boat faster (two).
 *   A raft or a punt needs something to push with in hand or carried (a pole, a staff, a spear or a
 *   halberd); a rowing boat has its oars. In a river's current each stroke is tried (Athletics,
 *   harder on a raft): a failure is held back where it is; a raft's fumble
 *   in the current breaks it up and leaves the wanderer swimming.
 * - **Leaving it:** a step onto the shore or the shallows leaves it moored where it is. Beside it
 *   on the shore, a raft or punt of the wanderer's own can be drawn up (an item again: a punt carried
 *   off by the strong, a raft left lying).
 * - **Hired boats** (a fisher, boatman, ferryman or dockhand at work, in talk: game/town/conversation.ts):
 *   a rowing boat for the day, set on the water beside the wanderer. Stepped off once the day is up,
 *   it is taken back.
 *
 * Proposed numbers, to tune in play.
 */
import { GROUND_TILES, OBJECT_TILES, objectId } from '@worldforge/core/local/tiles';
import { check, DC } from '../../actors/checks';
import { makeItem } from '../../actors/items/item';
import type { TileAction } from '../field/fieldcraft';
import { FieldWork } from '../field/fieldwork';
import { cheb } from '../../util';

/** The craft, by their object's name: seconds a tile, whether a pole is needed, the skill for a current, and its difficulty. */
export const CRAFT: Record<string, { s: number; pole: boolean; skill: string; dc: number; item: string | null; name: string }> = {
  raft: { s: 4, pole: true, skill: 'athletics', dc: DC.easy, item: 'raft', name: 'raft' },
  punt: { s: 2.5, pole: true, skill: 'athletics', dc: DC.easy - 10, item: 'punt', name: 'punt' },
  rowboat: { s: 2, pole: false, skill: 'athletics', dc: DC.easy - 10, item: null, name: 'rowing boat' },
};
/** What serves to push a raft or a punt along. */
const POLES = ['pole', 'staff', 'spear', 'halberd'];
/** A hired boat's fee for the day (copper), and how long it is hired. */
export const BOAT_FEE = 12, BOAT_HIRE_S = 86400;

export interface BoatsData {
  hire?: { x: number; y: number; until: number } | null;
}

export class Boats extends FieldWork {
  static readonly IDS = new Set(['boat:launch', 'boat:draw', 'boat:ship']);
  /** The boat hired, where it lies (kept as it moves), and until when. */
  private hire: { x: number; y: number; until: number } | null = null;

  /** The craft on a tile (its object's name), if any; on the land's level only. */
  craftAt(x: number, y: number): string | null {
    if (this.g.z !== null) return null;
    const n = OBJECT_TILES[this.g.map.objectAt(x, y, null)]?.name ?? '';
    return n in CRAFT ? n : null;
  }

  /** Whether a tile is water a craft can go on (deep or shallow, nothing on it). */
  private open(x: number, y: number): boolean {
    const g = this.g;
    return g.z === null && g.map.loaded(x, y) && !!GROUND_TILES[g.map.groundAt(x, y, null)]?.water && g.map.objectAt(x, y, null) === 0;
  }

  /** Whether the wanderer is aboard a craft. */
  aboard(): string | null {
    return this.craftAt(this.g.px, this.g.py);
  }

  /** Something to push a raft or a punt with, carried. */
  private pole(): boolean {
    return (this.inv?.d.items ?? []).some((i) => POLES.includes(i.def));
  }

  /**
   * A step aboard onto open water (game/game.ts asks): the craft goes along, or why not. Returns the
   * seconds it took and whether it moved (null: not aboard, or not onto open water: an ordinary step).
   */
  step(nx: number, ny: number): { moved: boolean; seconds: number; text?: string } | null {
    const g = this.g, kind = this.aboard();
    if (!kind || !this.open(nx, ny)) return null;
    const c = CRAFT[kind], a = this.s.player;
    if (c.pole && !this.pole()) return { moved: false, seconds: 0, text: `You have nothing to push the ${c.name} along with: a pole, a staff or a spear.` };
    const river = GROUND_TILES[g.map.groundAt(nx, ny, null)]?.name === 'river_deep' || GROUND_TILES[g.map.groundAt(g.px, g.py, null)]?.name === 'river_deep';
    if (river && a) {
      const r = check(a, c.skill, { difficulty: c.dc, now: g.time, mods: kind === 'raft' ? [{ why: 'a clumsy raft', value: -5 }] : [] });
      if (r.grade === 'fumble' && kind === 'raft') {
        // The raft breaks up in the current: the wanderer is in the water.
        g.map.setObjectAt(g.px, g.py, null, 0);
        return { moved: false, seconds: c.s, text: 'The current wrenches the logs apart: your raft breaks up beneath you, and you are in the water.' };
      }
      if (!r.ok) return { moved: false, seconds: c.s, text: r.grade === 'fumble' ? 'You lose your stroke, and the current spins you round.' : 'The current holds you back.' };
    }
    const id = objectId(kind)!;
    g.map.setObjectAt(g.px, g.py, null, 0);
    g.map.setObjectAt(nx, ny, null, id);
    this.s.ships.boatMoved(g.px, g.py, nx, ny);
    if (this.hire && this.hire.x === g.px && this.hire.y === g.py) this.hire = { ...this.hire, x: nx, y: ny };
    return { moved: true, seconds: c.s };
  }

  /** A step off a craft onto the shore: a hired boat whose day is up is taken back. */
  steppedOff(x: number, y: number): void {
    const g = this.g, h = this.hire;
    if (!h || h.x !== x || h.y !== y || g.time < h.until) return;
    g.map.setObjectAt(x, y, null, 0);
    this.hire = null;
    g.say('Your day with the hired boat is up: a boatman rows it away.');
  }

  /** A rowing boat hired for the day, set on open water beside the wanderer; or why not. */
  hireBoat(): string | null {
    const g = this.g, inv = this.inv;
    if (!inv) return 'There is no one to hire it.';
    if (this.hire && g.time < this.hire.until) return 'You have a boat hired already.';
    const spot = this.waterBeside();
    if (!spot) return 'There is no open water beside you to bring a boat to.';
    if (inv.money() < BOAT_FEE) return `It costs ${BOAT_FEE} copper.`;
    inv.pay(BOAT_FEE);
    g.map.setObjectAt(spot.x, spot.y, null, objectId('rowboat')!);
    this.hire = { x: spot.x, y: spot.y, until: g.time + BOAT_HIRE_S };
    this.s.player?.changed();
    g.refresh();
    return null;
  }

  /** Open water beside the wanderer (the nearest), for a craft to be put on. */
  private waterBeside(): { x: number; y: number } | null {
    const g = this.g;
    // The nearest first, straight before slant (in the way the wanderer faces, where it is open).
    const spots: [number, number][] = [];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if ((dx || dy) && this.open(g.px + dx, g.py + dy)) spots.push([dx, dy]);
    spots.sort((p, q) => Math.max(Math.abs(p[0]), Math.abs(p[1])) - Math.max(Math.abs(q[0]), Math.abs(q[1])) || (Math.abs(p[0]) + Math.abs(p[1])) - (Math.abs(q[0]) + Math.abs(q[1])));
    return spots[0] ? { x: g.px + spots[0][0], y: g.py + spots[0][1] } : null;
  }

  /** A raft or a punt of the wanderer's lying at hand (carried, or on the ground within a step). */
  private craftItem(): { it: ReturnType<typeof makeItem>; x?: number; y?: number } | null {
    const g = this.g;
    const carried = this.inv?.d.items.find((i) => i.def === 'raft' || i.def === 'punt');
    if (carried) return { it: carried };
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const it = g.ground.at(g.px + dx, g.py + dy).find((i) => (i.def === 'raft' || i.def === 'punt') && !i.owner);
      if (it) return { it, x: g.px + dx, y: g.py + dy };
    }
    return null;
  }

  actions(x: number, y: number): TileAction[] {
    const g = this.g, out: TileAction[] = [];
    if (this.s.state.mode !== 'local' || g.z !== null || cheb({ x, y }, g.px, g.py) > 1) return out;
    const item = this.craftItem();
    if (item && this.open(x, y)) out.push({ id: 'boat:launch', label: `Launch your ${item.it.def} here` });
    const ship = this.s.ships.boatOf(x, y);
    if (ship) out.push({ id: 'boat:ship', label: `Row out to ${ship.name} (she lies ${this.s.ships.whereOff(ship)})`, why: this.s.ships.whyNotBoard(ship) });
    const k = this.craftAt(x, y);
    if (k && CRAFT[k].item && !this.aboard() && !GROUND_TILES[g.map.groundAt(g.px, g.py, null)]?.water) out.push({ id: 'boat:draw', label: `Draw the ${CRAFT[k].name} up onto the shore` });
    return out;
  }

  async act(id: string, x: number, y: number): Promise<void> {
    const g = this.g;
    if (id === 'boat:ship') {
      const ship = this.s.ships.boatOf(x, y), why = ship && this.s.ships.board(ship);
      if (why) g.say(why);
      else if (ship) this.s.host.voyage?.();
    } else if (id === 'boat:launch') {
      const item = this.craftItem();
      if (!item || !this.open(x, y)) return;
      if (item.x !== undefined) g.ground.take(item.x, item.y!, item.it.uid);
      else this.inv?.drop(item.it.uid);
      g.map.setObjectAt(x, y, null, objectId(item.it.def)!);
      g.time += 60;
      g.say(`You push the ${item.it.def} out into the water. Step aboard to go out on it.`);
    } else if (id === 'boat:draw') {
      const k = this.craftAt(x, y);
      if (!k || !CRAFT[k].item) return;
      g.map.setObjectAt(x, y, null, 0);
      g.ground.put(g.px, g.py, [makeItem(CRAFT[k].item!)]);
      g.time += 120;
      g.say(`You haul the ${CRAFT[k].name} up out of the water.`);
    }
    this.s.player?.changed();
    g.refresh();
    this.s.advance(0);
  }

  export(): BoatsData {
    return { hire: this.hire };
  }

  import(d: BoatsData | undefined): void {
    this.hire = d?.hire ?? null;
  }
}
