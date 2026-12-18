/**
 * Shellfish, pearls and coral (docs/design/crafting.md, Jewellery; from play, 17 December 2026):
 * the beds of oysters and mussels in the shallows, and diving in deep water.
 *
 * - **Shellfish beds** lie here and there in the shallows of the sea and of lakes and rivers (one
 *   shallow tile in twenty-five, the same always). Feeling about for them (wading at the edge of
 *   a bed: half an hour, Survival) brings up a handful (two to six; more on a fine roll), and a bed
 *   is picked bare for a week after. Each shellfish opened holds a pearl, now and then: one in
 *   twenty-five of the sea's oysters, one in sixty of fresh water's mussels.
 * - **Diving** (swimming in deep water): down for the oysters of the deeper beds (a quarter of an
 *   hour, Swimming against 35: three to eight, a pearl in twelve of them) or, in a warm sea (its
 *   coldest month 18 °C or more), for red coral (Swimming against 50: a piece or two). Each dive
 *   tires, and a failed one leaves the diver gasping (a little water in the lungs: actors/health.ts).
 *
 * Pearls and coral are the jewellers' stones `pearl` and `coral` (actors/items/stuff.ts), set as
 * other stones are. Proposed numbers, to tune in play.
 */
import { GROUND_TILES } from '@worldforge/core/local/tiles';
import { hashString } from '@worldforge/core/gen/rng';
import { check, DC } from '../../actors/checks';
import { Health } from '../../actors/health';
import { makeItem, type Item } from '../../actors/items/item';
import type { TileAction } from './fieldcraft';
import { FieldWork } from './fieldwork';
import { cheb } from '../../util';

/** One shallow tile in so many is a bed; minutes to gather, and to dive; days a bed is bare after. */
const BED = 25, GATHER_MIN = 30, DIVE_MIN = 15, BARE_DAYS = 7;
/** One shellfish in so many holds a pearl: the sea's, fresh water's, and the deep beds'. */
const PEARL_SEA = 25, PEARL_FRESH = 60, PEARL_DEEP = 12;
/** A warm sea grows coral: its coldest month at least this (°C). */
const CORAL_COLD = 18;

export interface DivingData {
  /** Beds picked bare (by tile), until when. */
  bare: [string, number][];
}

export class Diving extends FieldWork {
  static readonly IDS = new Set(['dive:shellfish', 'dive:oysters', 'dive:coral']);
  private bare = new Map<string, number>();

  /** Whether a tile is a shellfish bed in the shallows (or, deep, a deeper bed). */
  bedAt(x: number, y: number): boolean {
    const gd = GROUND_TILES[this.g.map.groundAt(x, y, null)];
    if (!gd?.water || gd.name === 'hot_spring' || gd.name === 'black_water') return false;
    return hashString(`${this.s.o.settings.seed}#bed#${x},${y}`) % BED === 0;
  }

  private salt(x: number, y: number): boolean {
    return this.g.map.waterAt(x, y) === 'salt';
  }

  private isBare(x: number, y: number): boolean {
    return (this.bare.get(`${x},${y}`) ?? 0) > this.g.time;
  }

  /** Whether the sea here is warm enough for coral. */
  warmSea(x: number, y: number): boolean {
    return this.salt(x, y) && this.s.weather.climate.cold >= CORAL_COLD;
  }

  actions(x: number, y: number): TileAction[] {
    const g = this.g, out: TileAction[] = [];
    if (this.s.state.mode !== 'local' || g.z !== null || cheb({ x, y }, g.px, g.py) > 1 || !g.map.loaded(x, y)) return out;
    const gd = GROUND_TILES[g.map.groundAt(x, y, null)];
    if (!gd?.water) return out;
    // Wading at a bed in the shallows.
    if (gd.water === 'shallow' && this.bedAt(x, y)) {
      out.push({ id: 'dive:shellfish', label: `Feel about the bed for ${this.salt(x, y) ? 'oysters' : 'mussels'} (Survival, half an hour)`, why: this.isBare(x, y) ? 'The bed has been picked bare lately.' : null });
    }
    // Swimming in deep water: down to the deeper beds, and the coral of a warm sea.
    if (gd.water === 'deep' && x === g.px && y === g.py) {
      out.push({ id: 'dive:oysters', label: 'Dive for oysters on the bottom (Swimming)', why: this.bedAt(x, y) && !this.isBare(x, y) ? null : 'There is no bed under you here: only sand and weed.' });
      if (this.warmSea(x, y)) out.push({ id: 'dive:coral', label: 'Dive for red coral (Swimming, hard)', why: null });
    }
    return out;
  }

  async act(id: string, x: number, y: number): Promise<void> {
    const g = this.g, a = this.s.player;
    if (!a) return;
    const why = this.actions(x, y).find((t) => t.id === id)?.why;
    if (why) return void this.s.say(why);
    const salt = this.salt(x, y);
    if (id === 'dive:shellfish') {
      if (!(await this.spend(GATHER_MIN * 60, 'Feeling about for shellfish', `bed:${x},${y}`))) return;
      const r = check(a, 'survival', { difficulty: DC.easy, now: g.time });
      if (!r.ok) return void this.s.say('You grope about in the cold mud and weed, and come up with nothing but a cut finger.');
      const n = 2 + Math.floor(g.dice.random() * 4) + (r.grade === 'fine' ? 2 : 0);
      this.bare.set(`${x},${y}`, g.time + BARE_DAYS * 86400);
      this.gathered(n, salt ? PEARL_SEA : PEARL_FRESH, salt ? 'oysters' : 'mussels');
      return;
    }
    // Down into deep water: the dive itself, tiring, and gasping when it goes wrong.
    if (!(await this.spend(DIVE_MIN * 60, id === 'dive:coral' ? 'Diving for coral' : 'Diving for oysters'))) return;
    const P = this.s.needs()?.pools();
    if (P) P.physBurst.value = Math.max(0, P.physBurst.value - P.physBurst.max * 0.2);
    const coral = id === 'dive:coral';
    const r = check(a, 'swimming', { difficulty: coral ? DC.hard : DC.routine, now: g.time });
    if (!r.ok) {
      a.get(Health)?.choke(r.grade === 'fumble' ? 0.3 : 0.12);
      return void this.s.say(r.grade === 'fumble' ? 'You stay down too long, and come up choking, the sea in your throat.' : 'Your breath gives out before you reach the bottom; you come up gasping, empty-handed.');
    }
    if (coral) {
      const n = 1 + (r.grade === 'fine' ? 1 : 0);
      const left = this.stow([makeItem('gem', { stuff: 'coral', qty: n, quality: r.grade === 'fine' ? 'fine' : 'common' })]);
      this.s.say(`You come up with ${n === 1 ? 'a branch' : 'two branches'} of red coral, broken from the reef below${left.length ? ', and set it down by you' : ''}.`);
      return;
    }
    const n = 3 + Math.floor(g.dice.random() * 6);
    this.bare.set(`${x},${y}`, g.time + BARE_DAYS * 86400);
    this.gathered(n, PEARL_DEEP, 'oysters');
  }

  /** Shellfish gathered, and opened: any pearls they held. */
  private gathered(n: number, pearlIn: number, what: string): void {
    const g = this.g;
    let pearls = 0;
    for (let i = 0; i < n; i++) if (g.dice.random() < 1 / pearlIn) pearls++;
    const got: Item[] = [makeItem('shellfish', { qty: n })];
    if (pearls) got.push(makeItem('gem', { stuff: 'pearl', qty: pearls, quality: g.dice.random() < 0.2 ? 'fine' : 'common' }));
    const left = this.stow(got);
    this.s.say(`You bring up ${n} ${what}${pearls ? `, and opening them find ${pearls === 1 ? 'a pearl' : `${pearls} pearls`}!` : '.'}${left.length ? ' What will not go in your pack lies by you.' : ''}`);
  }

  export(): DivingData | undefined {
    const now = this.g.time, bare = [...this.bare].filter(([, t]) => t > now);
    return bare.length ? { bare } : undefined;
  }

  import(d: DivingData | undefined): void {
    this.bare = new Map(d?.bare ?? []);
  }
}
