/**
 * The wanderer's train (docs/design/economy.md, E2): a pack mule and a handcart, bought in town, to
 * carry trade goods and whatever else will not go on the back.
 *
 * - **Following.** A beast led walks behind the wanderer on the local map, each in the step of the
 *   one before (the first where the wanderer last stood), so it goes where they went. Where they go
 *   that it cannot (up a wall, over a gap, into deep water, up or down a stair or ladder), it stays
 *   where it is, tied, and says so. On the road it goes with the party, and it comes off the road
 *   beside the wanderer. A handcart is pushed: it slows the wanderer a quarter on foot, and a tenth on
 *   the road.
 * - **Its load.** Each holds so much (a mule 100 kg and 160 litres, a handcart 200 kg and 300 litres),
 *   reached when it is beside the wanderer: it shows in the inventory as a place to put things, as a
 *   chest beside would (screens/inventory.ts). What it carries is no weight to the wanderer.
 * - **A sledge** (from play, 22 December 2026; made, not bought: data/recipes/wood.json) carries the most, 350 kg
 *   and 550 litres, and heavy things are rolled onto it without lifting (game/field/hauling.ts). It drags on
 *   bare ground, runs light over snow, and drags half as much with a mule to draw it.
 * - **Left untended,** tied up out of the wanderer's sight, a beast and all it carries may be stolen:
 *   more readily in a town than in the wild, and at night. The wanderer finds it gone on coming back.
 */
import { Ground } from '../ground';
import { defOf, ownBulk, ownWeight, type Item } from '../../actors/items/item';
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import type { Game } from '../game';
import type { Justice } from '../law/justice';
import { chebXY } from '../../util';

export type BeastKind = 'mule' | 'cart' | 'sledge';

export interface BeastDef {
  name: string;
  /** The item sold for it (screens/shop.ts). */
  item: string;
  kg: number;
  litres: number;
  /** Drawn as this beast (game/draw/animal-art.ts). */
  art: string;
  /** Its load's place, in the inventory. */
  hold: string;
}

export const BEASTS: Record<BeastKind, BeastDef> = {
  mule: { name: 'pack mule', item: 'pack_mule', kg: 100, litres: 160, art: 'donkey', hold: 'packs' },
  cart: { name: 'handcart', item: 'handcart', kg: 200, litres: 300, art: 'handcart', hold: 'bed' },
  sledge: { name: 'sledge', item: 'sledge', kg: 350, litres: 550, art: 'sledge', hold: 'bed' },
};
export const BEAST_BY_ITEM = new Map(Object.entries(BEASTS).map(([k, d]) => [d.item, k as BeastKind]));

/** How a handcart pushed slows the wanderer, on foot and on the road. */
export const CART_SLOW = 1.25, CART_ROAD_SLOW = 1.1;
/** A sledge drawn, on bare ground and over snow or ice, on foot and on the road; with a mule along to draw it, half the drag. */
export const SLEDGE_SLOW = 1.6, SLEDGE_SNOW = 1.1, SLEDGE_ROAD_SLOW = 1.3, SLEDGE_MULE = 0.5;
/** Each hour a beast is left untended out of sight: the chance it is stolen, in a town and in the wild (twice at night). */
export const THEFT_TOWN = 0.01, THEFT_WILD = 0.003;
/** The hours a beast may be left before thieves notice it. */
const THEFT_AFTER_H = 2;
/** Where the beasts' loads stand in the inventory's places (virtual tiles, far off any map). */
export const VX = -1_000_000, VY = -1_000_000;

export interface Beast {
  id: string;
  kind: BeastKind;
  x: number;
  y: number;
  z: number | null;
  facing: 'n' | 'e' | 's' | 'w';
  /** Left where it stands (not following); since when, and whether in a town. */
  tied: boolean;
  since: number;
  town: boolean;
  /** Its load (kept at the tile 0, 0 of a store of its own). */
  store: Ground;
}

export interface TrainData {
  beasts: { id: string; kind: BeastKind; x: number; y: number; z: number | null; facing: Beast['facing']; tied: boolean; since: number; town: boolean; cargo: Item[] }[];
  lost?: { name: string; x: number; y: number; z: number | null }[];
  n?: number;
}

const facingOf = (dx: number, dy: number): Beast['facing'] => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : dy < 0 ? 'n' : 's');

/** What the train asks of the game (docs/architecture.md): the map and the wanderer on it, which map is shown, and whether the wanderer is in a settlement. */
export interface TrainCtx {
  game: Game;
  state: { mode: string };
  justice: Pick<Justice, 'settlement'>;
  readonly skyNow: { snowCm: number };
}

export class Train {
  beasts: Beast[] = [];
  /** Beasts stolen, to be found gone when the wanderer comes back. */
  lost: { name: string; x: number; y: number; z: number | null }[] = [];
  /** Where the wanderer last stood (for those following to step into). */
  private last: { x: number; y: number; z: number | null } | null = null;
  private n = 0;
  private hourDone = -1;

  constructor(private readonly s: TrainCtx) {}

  private get g() {
    return this.s.game;
  }

  /** A beast's name with the article ("the pack mule"). */
  the(b: Beast): string {
    return `the ${BEASTS[b.kind].name}`;
  }

  following(): Beast[] {
    return this.beasts.filter((b) => !b.tied);
  }

  /** Whether a beast can stand on a tile: open, and not deep water. */
  private standable(x: number, y: number, z: number | null): boolean {
    const g = this.g;
    return g.map.passableAt(x, y, z) && GROUND_TILES[g.map.groundAt(x, y, z)]?.water !== 'deep';
  }

  /** A free tile beside a place for a beast to stand (none: the place itself). */
  private besideFree(x: number, y: number, z: number | null, taken: Set<string>): [number, number] {
    for (let r = 1; r <= 3; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = x + dx, ny = y + dy;
        if (taken.has(`${nx},${ny}`) || !this.standable(nx, ny, z)) continue;
        return [nx, ny];
      }
    }
    return [x, y];
  }

  /** A beast bought: it stands beside the wanderer, following. */
  add(kind: BeastKind): Beast {
    const g = this.g;
    const taken = new Set([`${g.px},${g.py}`, ...this.beasts.map((b) => `${b.x},${b.y}`)]);
    const [x, y] = this.s.state.mode === 'local' ? this.besideFree(g.px, g.py, g.z, taken) : [g.px, g.py];
    const b: Beast = { id: `b${++this.n}`, kind, x, y, z: g.z, facing: 's', tied: false, since: g.time, town: false, store: new Ground() };
    this.beasts.push(b);
    return b;
  }

  /** The beasts beside the wanderer (whose loads can be reached). */
  beside(): Beast[] {
    const g = this.g;
    if (this.s.state.mode !== 'local') return [];
    return this.beasts.filter((b) => b.z === g.z && chebXY(b.x, b.y, g.px, g.py) <= 1);
  }

  /** The beasts near the wanderer (at a market: their loads to buy into and sell from). */
  near(r = 4): Beast[] {
    const g = this.g;
    if (this.s.state.mode !== 'local') return [];
    return this.beasts.filter((b) => b.z === g.z && chebXY(b.x, b.y, g.px, g.py) <= r);
  }

  /** A beast's place in the inventory (a virtual tile), and back. */
  spotOf(b: Beast): { x: number; y: number } {
    return { x: VX - this.beasts.indexOf(b), y: VY };
  }

  beastAt(x: number, y: number): Beast | undefined {
    return y === VY ? this.beasts[VX - x] : undefined;
  }

  /** What a beast carries (kg and litres). */
  load(b: Beast): { kg: number; litres: number } {
    const all = b.store.all(0, 0);
    return { kg: all.reduce((t, i) => t + ownWeight(i), 0), litres: b.store.bulk(0, 0) };
  }

  /** Why a thing (with what is inside it) will not go on a beast, or null. */
  whyNot(b: Beast, it: Item, tree: Item[] = []): string | null {
    const d = BEASTS[b.kind], l = this.load(b);
    const kg = ownWeight(it) + tree.reduce((t, c) => t + ownWeight(c), 0);
    if (l.kg + kg > d.kg) return `${this.the(b)[0].toUpperCase()}${this.the(b).slice(1)} can carry no more (${Math.round(l.kg)} of ${d.kg} kg).`;
    if (l.litres + (defOf(it).container ? ownBulk(it) : defOf(it).bulk * it.qty) > d.litres) return `There is no room for it on ${this.the(b)}.`;
    return null;
  }

  /** Loads a thing on a beast (true), if it will go. */
  put(b: Beast, it: Item, tree: Item[] = []): boolean {
    if (this.whyNot(b, it, tree)) return false;
    b.store.put(0, 0, [it, ...tree]);
    return true;
  }

  /** Leads a beast on (it follows), or leaves it tied where it stands. */
  lead(b: Beast): void {
    b.tied = false;
    this.g.say(b.kind === 'mule' ? `You take ${this.the(b)}'s lead.` : `You take up ${this.the(b)}.`);
  }

  tie(b: Beast, why?: string): void {
    if (b.tied) return;
    b.tied = true;
    b.since = this.g.time;
    b.town = !!this.s.justice.settlement();
    this.g.say(why ?? `You leave ${this.the(b)} here${b.kind === 'mule' ? ', tied' : ''}.`);
  }

  /** Slower for a handcart pushed or a sledge drawn: on foot, and less on the road. */
  slow(): number {
    const kinds = new Set(this.following().map((b) => b.kind)), local = this.s.state.mode === 'local';
    const cart = kinds.has('cart') ? (local ? CART_SLOW : CART_ROAD_SLOW) : 1;
    const sledge = kinds.has('sledge') ? 1 + ((this.snowy() ? SLEDGE_SNOW : local ? SLEDGE_SLOW : SLEDGE_ROAD_SLOW) - 1) * (kinds.has('mule') ? SLEDGE_MULE : 1) : 1;
    return cart * sledge;
  }

  /** Whether the ground about is snow or ice, for a sledge to run on. */
  private snowy(): boolean {
    const g = this.g;
    if (g.z !== null) return false;
    return this.s.skyNow.snowCm >= 3 || (this.s.state.mode === 'local' && /^(snow|ice)$/.test(GROUND_TILES[g.map.groundAt(g.px, g.py, null)]?.name ?? ''));
  }

  /**
   * The wanderer has stepped (game/game.ts `onStep`): those following walk on, each into the step of
   * the one before. One that cannot (the wanderer climbed, leapt, swam or took a stair) stays.
   */
  stepped(x: number, y: number, z: number | null): void {
    const prev = this.last;
    this.last = { x, y, z };
    if (this.lost.length) this.tellLost(x, y, z);
    if (!prev || !this.beasts.length) return;
    let to = prev;
    for (const b of this.following()) {
      const from = { x: b.x, y: b.y, z: b.z };
      const walked = to.z === z && b.z === to.z && chebXY(prev.x, prev.y, x, y) <= 1 && chebXY(b.x, b.y, to.x, to.y) <= 2;
      if (!walked || !this.standable(to.x, to.y, to.z)) {
        this.tie(b, `${this.the(b)[0].toUpperCase()}${this.the(b).slice(1)} cannot follow you there; it waits where it is.`);
        continue;
      }
      if (from.x !== to.x || from.y !== to.y) b.facing = facingOf(to.x - from.x, to.y - from.y);
      b.x = to.x;
      b.y = to.y;
      to = from;
    }
  }

  /** Off the road (or out of the deep): those following come too, beside the wanderer. */
  arrived(): void {
    const g = this.g;
    this.last = { x: g.px, y: g.py, z: g.z };
    const taken = new Set([`${g.px},${g.py}`]);
    for (const b of this.following()) {
      [b.x, b.y] = this.besideFree(g.px, g.py, g.z, taken);
      b.z = g.z;
      taken.add(`${b.x},${b.y}`);
    }
  }

  /** Onto the road: the beasts led go with the party; those tied stay. */
  departed(): void {
    this.last = null;
  }

  /** Each hour: thieves at the beasts left untended out of sight. */
  run(): void {
    const g = this.g, h = Math.floor(g.time / 3600);
    if (h === this.hourDone) return;
    const from = this.hourDone < 0 ? h : Math.max(this.hourDone + 1, h - 72);
    this.hourDone = h;
    for (let k = from; k <= h; k++) {
      const night = ((k % 24) + 24) % 24 < 6 || ((k % 24) + 24) % 24 >= 21;
      for (const b of [...this.beasts]) {
        if (!b.tied || g.time - b.since < THEFT_AFTER_H * 3600) continue;
        const seen = this.s.state.mode === 'local' && b.z === g.z && chebXY(b.x, b.y, g.px, g.py) <= 12 && g.isVisible(b.x, b.y);
        if (seen) continue;
        const p = (b.town ? THEFT_TOWN : THEFT_WILD) * (night ? 2 : 1);
        if (g.dice.random() < p) {
          this.beasts.splice(this.beasts.indexOf(b), 1);
          this.lost.push({ name: BEASTS[b.kind].name, x: b.x, y: b.y, z: b.z });
        }
      }
    }
  }

  /** Coming back to where a beast was stolen from: found gone. */
  private tellLost(x: number, y: number, z: number | null): void {
    for (const l of [...this.lost]) {
      if (l.z !== z || chebXY(l.x, l.y, x, y) > 6) continue;
      this.lost.splice(this.lost.indexOf(l), 1);
      this.g.say(`The ${l.name} you left here is gone, and all it carried: only a cut rope and hoofprints in the mud.`.replace(' and hoofprints', l.name === 'handcart' ? ' and the marks of its wheels' : l.name === 'sledge' ? ' and the marks of its runners' : ' and hoofprints'));
    }
  }

  /** A beast of the wanderer's at a tile, in words (for looking). */
  describe(x: number, y: number): string[] | null {
    const b = this.s.state.mode === 'local' ? this.beasts.find((q) => q.x === x && q.y === y && q.z === this.g.z) : undefined;
    if (!b) return null;
    const l = this.load(b), d = BEASTS[b.kind];
    return [`Your ${d.name}${b.tied ? (b.kind === 'mule' ? ', tied here' : ', left here') : ', following you'}.`, `It carries ${Math.round(l.kg)} of ${d.kg} kg.`];
  }

  /** The beasts to draw (on the wanderer's level, on the local map). */
  shown(): { x: number; y: number; facing: Beast['facing']; art: string }[] {
    if (this.s.state.mode !== 'local') return [];
    return this.beasts.filter((b) => b.z === this.g.z).map((b) => ({ x: b.x, y: b.y, facing: b.facing, art: BEASTS[b.kind].art }));
  }

  export(): TrainData {
    return {
      beasts: this.beasts.map((b) => ({ id: b.id, kind: b.kind, x: b.x, y: b.y, z: b.z, facing: b.facing, tied: b.tied, since: b.since, town: b.town, cargo: b.store.all(0, 0).map((i) => ({ ...i, loc: i.loc ? { ...i.loc } : undefined })) })),
      lost: this.lost.slice(-10),
      n: this.n,
    };
  }

  import(d: TrainData | undefined): void {
    this.beasts = [];
    this.lost = [];
    this.last = null;
    if (!d) return;
    this.n = d.n ?? d.beasts.length;
    for (const x of d.beasts) {
      const store = new Ground();
      if (x.cargo.length) store.import([[0, 0, x.cargo]]);
      this.beasts.push({ id: x.id, kind: x.kind, x: x.x, y: x.y, z: x.z, facing: x.facing, tied: x.tied, since: x.since, town: x.town, store });
    }
    this.lost = d.lost ?? [];
  }
}
