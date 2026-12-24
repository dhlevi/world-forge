/**
 * The hamlet about a homestead (docs/design/homestead.md, H8): what its households make in common when the wanderer finds the coin, each a
 * real thing on the ground, and the box they all put into. A hamlet is three households or more (game/neighbours.ts).
 */
import { objectId, OBJECT_TILES } from '@worldforge/core/local/tiles';
import { Inventory } from '../actors/items/inventory';
import { moneyText } from '../actors/components/index';
import { BOX_MOST, COMMONS, DUES, DUES_EVERY_D, DUES_MILL, NEIGHBOURS_MOST, NEIGHBOURS_WELL, type CommonId } from '../rules/home-world';
import { HOME_R } from '../rules/homestead';
import { FLATTENED } from '../rules/hauling';
import { cap, chebXY } from '../util';
import type { HomeState } from './home-world';
import type { Homestead } from './homestead';
import type { PlaySession } from './session';

const DAY = 86400;

/** One thing made or being made in common: where, and the day it is done; `up` once it stands. */
interface Common {
  x: number;
  y: number;
  done: number;
  up?: boolean;
}
export interface HamletState {
  works?: Partial<Record<CommonId, Common>>;
  /** Copper in the box, and the day it was last paid into. */
  box?: number;
  paid?: number;
}

export class Hamlet {
  constructor(private readonly s: PlaySession) {}

  private get g() {
    return this.s.game;
  }
  private of(home: string): HamletState | undefined {
    const h = this.s.homesteads.list.find((x) => x.id === home);
    return h && this.s.homeWorld.state(h).hamlet;
  }

  /** Whether a homestead's hamlet has a thing standing. */
  has(home: string, id: CommonId): boolean {
    return !!this.of(home)?.works?.[id]?.up;
  }
  /** How many households there is room for about it. */
  room(home: string): number {
    return this.has(home, 'well') ? NEIGHBOURS_WELL : NEIGHBOURS_MOST;
  }
  /** What stands at a tile of a hamlet's own. */
  at(x: number, y: number): CommonId | null {
    if (this.g.z !== null) return null;
    for (const h of this.s.homesteads.list) for (const [id, w] of Object.entries(this.of(h.id)?.works ?? {})) if (w.up && w.x === x && w.y === y) return id as CommonId;
    return null;
  }
  words(x: number, y: number): string | null {
    const id = this.at(x, y);
    return id && `the hamlet's ${COMMONS[id].name}`;
  }
  /** The benches of the hamlet's within reach (rules/crafting.ts). */
  benchesBeside(): string[] {
    const g = this.g;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (this.at(g.px + dx, g.py + dy) === 'mill') return ['mill'];
    return [];
  }

  // ---- Having something made --------------------------------------------------------------------------

  /** A clear tile for it, the nearest to where it is wanted, with open ground all round it. */
  private spot(h: Homestead, x: number, y: number): [number, number] | null {
    const g = this.g, s = this.s, taken = Object.values(this.of(h.id)?.works ?? {});
    const clear = (a: number, b: number) => g.map.loaded(a, b) && g.map.passableAt(a, b, null) && FLATTENED.has(OBJECT_TILES[g.map.objectAt(a, b, null)]?.name ?? '') && !s.homesteads.planAt(a, b) && !s.farms.plotAt(a, b);
    let best: [number, number] | null = null, far = Infinity;
    for (let b = h.y - HOME_R; b <= h.y + HOME_R; b++) for (let a = h.x - HOME_R; a <= h.x + HOME_R; a++) {
      const d = Math.hypot(a - x, b - y);
      if (d >= far || (a === h.x && b === h.y) || taken.some((w) => chebXY(w.x, w.y, a, b) < 3)) continue;
      let ok = true;
      for (let dy = -1; dy <= 1 && ok; dy++) for (let dx = -1; dx <= 1 && ok; dx++) ok = clear(a + dx, b + dy);
      if (ok) [best, far] = [[a, b], d];
    }
    return best;
  }

  whyNot(h: Homestead, id: CommonId): string | null {
    const c = COMMONS[id], w = this.of(h.id)?.works?.[id];
    if (w) return w.up ? 'It stands.' : `They are at work on it: some ${Math.max(1, Math.ceil(w.done - this.g.time / DAY))} days yet.`;
    if (!this.s.neighbours.hamlet(h.id)) return 'There are not households enough to make it.';
    return (this.s.player?.get(Inventory)?.money() ?? 0) < c.cost ? `It wants ${moneyText(c.cost)}, for what they cannot make themselves.` : null;
  }
  /** Asked for, at or near a tile. */
  order(h: Homestead, id: CommonId, x: number, y: number): string {
    const why = this.whyNot(h, id), c = COMMONS[id], at = why ? null : this.spot(h, x, y);
    if (why) return why;
    if (!at) return 'There is no clear ground for it on your homestead.';
    this.s.player!.need(Inventory).pay(c.cost);
    this.s.player!.changed();
    const st = this.s.homeWorld.state(h);
    ((st.hamlet ??= {}).works ??= {})[id] = { x: at[0], y: at[1], done: Math.floor(this.g.time / DAY) + c.days };
    return `You go round the doors, and by evening it is settled: a ${c.name}, and your ${moneyText(c.cost)} toward it. They pace out the place among them, and disagree about it, and will have it done in ${c.days} days or so.`;
  }

  // ---- The box ----------------------------------------------------------------------------------------

  box(h: Homestead): number {
    return Math.floor(this.of(h.id)?.box ?? 0);
  }
  empty(h: Homestead): string {
    const n = this.box(h), st = this.of(h.id);
    if (!n || !st) return 'There is nothing in it.';
    st.box = 0;
    this.s.player!.need(Inventory).earn(n);
    this.s.player!.changed();
    return `You empty the box: ${moneyText(n)}. Somebody has put in a button.`;
  }

  passDay(h: Homestead, st: HomeState, day: number): void {
    if (!this.s.neighbours.hamlet(h.id)) return;
    const c = (st.hamlet ??= {}), n = this.s.neighbours.of(h.id).length;
    c.paid ??= day;
    if (day - c.paid < DUES_EVERY_D) return;
    c.paid = day;
    c.box = Math.min(BOX_MOST, (c.box ?? 0) + n * DUES * (c.works?.mill?.up ? DUES_MILL : 1));
  }

  /** What is due is set up on the ground, once its place is on the map and nothing is in the way of it. */
  tick(now: number): void {
    const g = this.g, today = now / DAY, s = this.s;
    if (s.state.mode !== 'local') return;
    for (const h of s.homesteads.list) for (const [id, w] of Object.entries(this.of(h.id)?.works ?? {}) as [CommonId, Common][]) {
      if (w.up || today < w.done || !g.map.loaded(w.x, w.y)) continue;
      // (Something has come to stand there meanwhile: near it.)
      if (!g.map.passableAt(w.x, w.y, null) || s.farms.plotAt(w.x, w.y) || s.homesteads.planAt(w.x, w.y)) {
        const to = this.spot(h, w.x, w.y);
        if (!to) continue;
        [w.x, w.y] = to;
      }
      if ((g.px === w.x && g.py === w.y) || g.personAt(w.x, w.y, null) || s.fauna.at(w.x, w.y)) continue;
      g.map.setObjectAt(w.x, w.y, null, objectId(COMMONS[id].object)!);
      w.up = true;
      s.stock.dirty = true;
      if (s.homesteads.at(g.px, g.py) === h) g.say(`The hamlet's ${COMMONS[id].name} is done${id === 'bell' ? ', and has been rung, several times, to see' : ''}.`);
      g.refresh();
    }
  }

  /** For the homestead's window. */
  view(h: Homestead): { box: string; room: number; works: { id: CommonId; name: string; about: string; cost: string; days: number; up: boolean; why: string | null }[] } | null {
    if (!this.s.neighbours.hamlet(h.id)) return null;
    return { box: this.box(h) ? moneyText(this.box(h)) : '', room: this.room(h.id), works: Object.values(COMMONS).map((c) => ({ id: c.id, name: cap(c.name), about: c.about, cost: moneyText(c.cost), days: c.days, up: this.has(h.id, c.id), why: this.whyNot(h, c.id) })) };
  }
}
