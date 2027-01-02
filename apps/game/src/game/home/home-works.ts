/**
 * What stands about a homestead for its beasts and bees (docs/design/homestead.md, H5): the manger, the
 * trough, the henhouse and the hive, each set up on a tile of its ground.
 *
 * - **A manger** holds feed for all in its pen (put in as in a chest); hay lying out on the homestead's
 *   ground is found without one.
 * - **A trough** holds water, filled from a bucket or by the rain, where no stream runs through the pen.
 * - **A henhouse** keeps the poultry of its pen from the fox, and gathers their eggs. A clutch left in it
 *   is sat on, and hatches if there was a cock among the hens.
 * - **A hive** is a skep, bought with its bees, or set out empty in early summer for a swarm to find. The
 *   honey grows with the warm days and the flowers and fields about; some can be taken and the bees left
 *   their winter's store, or all of it, and the bees with it.
 *
 * The works of the household (H6):
 *
 * - **An oven, a kiln, a furnace and a forge** of one's own are benches (rules/crafting.ts): the oven bakes,
 *   and burns a few bricks hard; the kiln burns many, and pots, charcoal and lime; the furnace, of fired
 *   brick, smelts ore; the forge does all a smith's does. Each firing takes its own wood or charcoal.
 * - **A vat** is set with ale, mead, cider or wine, which works by the warmth of the days and is drawn off when
 *   it is ready (rules/household.ts). It may stand in a house, where it does not freeze.
 * - **A tap** is driven into a tree at the end of winter, and its bucket fills on days of thaw.
 * - **Cheeses** are laid to ripen on a shelf of the wanderer's own house.
 *
 * Proposed numbers, to tune in play (rules/husbandry.ts, rules/household.ts).
 */
import { objectId } from '@worldforge/core/local/tiles';
import { check } from '../../actors/checks';
import { Health } from '../../actors/health';
import { itemDef } from '../../actors/items/defs';
import { makeItem, type Item } from '../../actors/items/item';
import { Skills } from '../../actors/components/index';
import { beeDay, CLUTCH, HONEY_POTS, HONEY_WAX, NEST_MOST, STOCK, type Bees, type StockId } from '../../rules/husbandry';
import { BREWED, BREWS, SAP_DAY, SAP_MOST, sapRuns, soured, vatDay, type Vat } from '../../rules/household';
import { altsOf, BUILDINGS, HOME_R, skillPace } from '../../rules/homestead';
import type { FieldDay } from '../../rules/farming';
import { FLATTENED } from '../../rules/hauling';
import { an, cap, chebXY } from '../../util';
import type { TileAction } from '../field/fieldcraft';
import { FieldWork } from '../field/fieldwork';
import type { Homestead } from './homestead';
import { needWords, toolWords } from './homestead-words';

export type WorkId = 'manger' | 'trough' | 'henhouse' | 'hive' | 'oven' | 'kiln' | 'furnace' | 'forge' | 'vat' | 'tap';
interface WorkKind {
  id: WorkId;
  name: string;
  /** Drawn as this object of the map. */
  object: string;
  needs: Record<string, number>;
  hours: number;
  about: string;
  /** Masonry, with these tools or bare hands (else carpentry, with an axe or the like). */
  stone?: boolean;
  /** May stand in a house; and the bench it is. */
  inside?: boolean;
  bench?: string;
}
const WOODWORK: [string, number][] = [['axe', 1], ['hatchet', 1.2], ['saw', 1], ['stone_axe', 1.8]];
export const WORKS: Record<WorkId, WorkKind> = {
  manger: { id: 'manger', name: 'manger', object: 'bin', needs: { plank: 3 }, hours: 1.5, about: 'A trough of boards for feed: roots, grain and the leavings of the house, for the pigs and poultry of its pen, and hay kept dry.' },
  trough: { id: 'trough', name: 'water trough', object: 'bath', needs: { 'log|stone_block': 1 }, hours: 3, about: 'A log hollowed, or a block cut, to hold water where no stream runs through the pen.' },
  henhouse: { id: 'henhouse', name: 'henhouse', object: 'crate', needs: { plank: 4, 'straw|hay': 2 }, hours: 4, about: 'A little house on legs with nests of straw: the fox does not get into it, and the eggs are all in one place.' },
  hive: { id: 'hive', name: 'hive', object: 'urn', needs: { 'bee_skep|skep': 1 }, hours: 0.5, about: 'A skep on a flat stone, facing the morning sun: with its bees, or empty, for a swarm to find in early summer.' },
  oven: { id: 'oven', name: 'clay oven', object: 'oven', needs: { clay: 8, 'stone|mud_brick': 10 }, hours: 5, stone: true, inside: true, bench: 'oven', about: 'A dome of clay on a stone floor. It bakes bread by the batch, pies and cakes, and burns a few bricks at a time hard enough for a furnace.' },
  kiln: { id: 'kiln', name: 'kiln', object: 'furnace', needs: { mud_brick: 20, clay: 6 }, hours: 8, stone: true, bench: 'kiln', about: 'A tall chamber over a fire pit: bricks by the stack, pots, charcoal and lime.' },
  furnace: { id: 'furnace', name: 'smelting furnace', object: 'furnace', needs: { fired_brick: 24, clay: 6 }, hours: 10, stone: true, bench: 'furnace', about: 'A stack of fired brick with a blast hole at its foot: ore and charcoal go in at the top, and metal comes out at the bottom.' },
  forge: { id: 'forge', name: 'forge', object: 'forge', needs: { fired_brick: 16, clay: 4, stone_block: 2 }, hours: 10, stone: true, inside: true, bench: 'forge', about: 'A hearth of fired brick with a hood, and a block of hard stone to hammer on: all a smith\'s work, with your own hammer.' },
  vat: { id: 'vat', name: 'vat', object: 'barrel', needs: { plank: 5, cord: 2 }, hours: 5, inside: true, about: 'A big lidded tub for ale, mead, cider or wine to work in. In a house it does not freeze.' },
  tap: { id: 'tap', name: 'tap', object: '', needs: { stick: 1, bucket: 1 }, hours: 0.3, about: 'A hollow peg driven into a tree, and a bucket hung under it.' },
};
/** Trees whose sap is worth the boiling. */
const SWEET = /^tree_(broadleaf|birch)$/;
const TROUGH_MOST = 8;

/** One set up: with what is in it. */
export interface Work {
  id: string;
  home: string;
  kind: WorkId;
  x: number;
  y: number;
  /** A trough's water (a cow drinks 1 a day). */
  water?: number;
  /** A henhouse's eggs, whether a cock was among the hens, and the clutch being sat on. */
  eggs?: Partial<Record<StockId, number>>;
  fert?: boolean;
  brood?: { kind: StockId; n: number; due: number; fert: boolean };
  bees?: Bees;
  /** What is in a vat; the sap in a tap's bucket, and the tree it is in. */
  vat?: Vat;
  sap?: number;
  tree?: string;
}

export class HomeWorks extends FieldWork {
  static readonly PREFIX = 'works:';
  list: Work[] = [];
  private n = 0;

  at(x: number, y: number): Work | undefined {
    return this.g.z === null ? this.list.find((w) => w.x === x && w.y === y) : undefined;
  }

  of(home: string, kind?: WorkId): Work[] {
    return this.list.filter((w) => w.home === home && (!kind || w.kind === kind));
  }

  /** One hauled to another tile (game/field/hauling.ts). */
  moved(x: number, y: number, tx: number, ty: number): void {
    const w = this.at(x, y);
    if (w) [w.x, w.y] = [tx, ty];
  }

  /** What is at hand to build with: carried, beside the wanderer, or on a cart or sledge beside. */
  atHand(): { it: Item; take: (n: number) => void }[] {
    const g = this.g, inv = this.inv, out: { it: Item; take: (n: number) => void }[] = [];
    for (const it of inv?.d.items ?? []) if (!it.quest) out.push({ it, take: (n) => void (n >= it.qty ? inv!.drop(it.uid) : (it.qty -= n)) });
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = g.px + dx, y = g.py + dy;
      for (const it of g.ground.at(x, y)) if (!it.owner && !it.quest && it.drying === undefined) out.push({ it, take: (n) => void (n >= it.qty ? g.ground.take(x, y, it.uid) : (it.qty -= n)) });
    }
    for (const b of this.s.train.beside()) for (const it of b.store.at(0, 0)) out.push({ it, take: (n) => void (n >= it.qty ? b.store.take(0, 0, it.uid) : (it.qty -= n)) });
    return out;
  }

  /** How many of a material (or its alternatives) are at hand. */
  have(key: string): number {
    return this.atHand().reduce((n, o) => n + (altsOf(key).includes(o.it.def) ? o.it.qty : 0), 0);
  }

  /** Uses up so many of a material at hand: the kind of the last taken. */
  spendAt(key: string, n: number): string | null {
    let of: string | null = null;
    // (The first of the alternatives first: a skep with bees before an empty one.)
    for (const def of altsOf(key)) for (const o of this.atHand()) {
      if (n <= 0) break;
      if (o.it.def !== def) continue;
      const k = Math.min(n, o.it.qty);
      n -= k;
      of = def;
      o.take(k);
    }
    this.g.ground.version++;
    this.s.player?.changed();
    return of;
  }

  // ---- Setting up -----------------------------------------------------------------------------------

  whyNot(kind: WorkId, x: number, y: number): string | null {
    const g = this.g, k = WORKS[kind], h = this.s.homesteads.at(x, y);
    if (!h) return 'Only on the ground of your homestead.';
    const on = this.objName(x, y), house = this.s.homesteads.houseAt(x, y);
    if (kind === 'tap') return !SWEET.test(on) ? 'Only a broadleaf tree or a birch gives sap worth the having.' : this.at(x, y) ? 'It is tapped already.' : this.short(k);
    if (house && k.inside) {
      const [dx, dy] = house.door;
      if (chebXY(x, y, dx, dy) <= 1 && (x === dx || y === dy)) return 'It would block the doorway.';
    } else if (house || this.s.homesteads.planAt(x, y)) return k.inside ? 'It stands on the floor of a finished house, or out of doors clear of any building.' : 'It stands out of doors, clear of any building.';
    if (!g.map.passableAt(x, y, null) || !FLATTENED.has(on) || this.s.farms.plotAt(x, y)) return 'There is something in the way there.';
    return this.short(k) ?? (kind !== 'hive' && !k.stone && !WOODWORK.some(([id]) => this.count(id)) ? `You need ${toolWords(WOODWORK)}.` : null);
  }

  private short(k: WorkKind): string | null {
    return Object.entries(k.needs).some(([key, n]) => this.have(key) < n) ? `It wants ${needWords(k.needs)}, carried or beside you.` : null;
  }

  /** The benches of these within reach (rules/crafting.ts, Stock.own). */
  benchesBeside(): string[] {
    const g = this.g;
    return g.z === null ? this.list.filter((w) => WORKS[w.kind].bench && chebXY(w.x, w.y, g.px, g.py) <= 1).map((w) => WORKS[w.kind].bench!) : [];
  }

  /** Whether there is room for any of them at a tile, whatever is at hand. */
  fits(x: number, y: number): boolean {
    return !!this.s.homesteads.at(x, y) && (!this.s.homesteads.planAt(x, y) || !!this.s.homesteads.houseAt(x, y)) && this.g.map.passableAt(x, y, null) && FLATTENED.has(this.objName(x, y)) && !this.s.farms.plotAt(x, y);
  }

  offers(x: number, y: number): { id: string; name: string; needs: string; work: string; about: string; why: string | null }[] {
    const house = !!this.s.homesteads.houseAt(x, y);
    return Object.values(WORKS).filter((k) => k.id !== 'tap' && (!house || k.inside)).map((k) => ({ id: `works:make:${k.id}`, name: cap(k.name), needs: needWords(k.needs), work: k.id === 'hive' ? 'Half an hour' : `${k.stone ? 'Masonry' : 'Carpentry'}, about ${k.hours} hours`, about: k.about, why: this.whyNot(k.id, x, y) }));
  }

  async make(kind: WorkId, x: number, y: number): Promise<string> {
    const why = this.whyNot(kind, x, y);
    if (why) return why;
    const g = this.g, k = WORKS[kind], slow = kind === 'hive' || kind === 'tap' || k.stone ? 1 : WOODWORK.find(([id]) => this.count(id))![1];
    const pace = kind === 'hive' || kind === 'tap' ? 1 : skillPace(this.s.player?.get(Skills)?.effective(k.stone ? 'masonry' : 'carpentry') ?? 0);
    if (!(await this.spend(Math.round((k.hours * 3600 * slow) / pace), `Setting up ${an(k.name)}`, `works:${kind}:${x},${y}`))) return '';
    const late = this.whyNot(kind, x, y);
    if (late) return late;
    let last: string | null = null;
    for (const [key, n] of Object.entries(k.needs)) last = this.spendAt(key, n);
    const w: Work = { id: `w${Math.floor(g.time).toString(36)}${++this.n}`, home: this.s.homesteads.at(x, y)!.id, kind, x, y };
    if (kind === 'trough') w.water = 0;
    if (kind === 'hive' && last === 'bee_skep') w.bees = { strong: 0.5, honey: 0.35 };
    if (kind === 'tap') {
      w.sap = 0;
      w.tree = this.objName(x, y);
    } else {
      const house = g.px === x && g.py === y ? this.s.homesteads.houseAt(x, y) : undefined;
      if (house) this.s.homesteads.stepInside(house, x, y);
      else if (g.px === x && g.py === y) this.aside(x, y);
      g.map.setObject(x, y, objectId(k.object)!);
    }
    this.list.push(w);
    this.s.stock.dirty = true;
    g.refresh();
    if (kind === 'tap') return 'You bore into the tree, drive in a hollow peg and hang the bucket under it. The sap runs on the days of thaw after nights of frost, at the end of winter.';
    return kind === 'hive' ? (w.bees ? 'You set the skep down, untie the cloth and step back: the bees come out by ones and twos, and look about them.' : 'You set the empty skep out on a flat stone. In early summer a swarm may find it.') : `You set up the ${k.name}.${kind === 'trough' ? ' It wants filling, or a good rain.' : k.bench ? ` Beside it, its work is in the crafting window.` : ''}`;
  }

  /** The wanderer steps off a tile where something is to stand. */
  aside(x: number, y: number, not: (x: number, y: number) => boolean = () => false): void {
    const g = this.g;
    for (let r = 1; r <= 2; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const tx = x + dx, ty = y + dy;
      if ((dx || dy) && g.map.passable(tx, ty) && !not(tx, ty) && !this.s.people.at(tx, ty, null) && !this.s.fauna.at(tx, ty)) {
        [g.px, g.py] = [tx, ty];
        return;
      }
    }
  }

  // ---- The skill menu -------------------------------------------------------------------------------

  private eggs(w: Work): number {
    return Object.values(w.eggs ?? {}).reduce((a, b) => a + b, 0);
  }

  look(w: Work): string {
    if (w.kind === 'manger') {
      const n = this.g.ground.at(w.x, w.y).reduce((t, i) => t + i.qty, 0);
      return `A manger, ${n ? 'with feed in it' : 'empty'}. (Put feed in it as in a chest: the inventory, beside it.)`;
    }
    if (w.kind === 'trough') return `A water trough, ${(w.water ?? 0) < 0.3 ? 'dry' : (w.water ?? 0) < TROUGH_MOST * 0.6 ? 'part full' : 'full'}.`;
    if (w.kind === 'henhouse') return `A henhouse. ${w.brood ? `${cap(an(STOCK[w.brood.kind].f))} sits tight on her eggs: ${Math.max(1, w.brood.due - this.today())} more days. ` : ''}${this.eggs(w) ? `There are ${this.eggs(w)} eggs in the nests.` : 'There are no eggs in the nests.'}`;
    if (w.kind === 'tap') return `A tap in the tree, ${(w.sap ?? 0) < 1 ? 'its bucket empty' : (w.sap ?? 0) > SAP_MOST - 1 ? 'its bucket brimming with sap' : `some ${Math.floor(w.sap ?? 0)} jugs of sap in its bucket`}.`;
    if (w.kind === 'vat') return this.vatWords(w.vat);
    if (WORKS[w.kind].bench) return `Your ${WORKS[w.kind].name}. What can be made at it is in the crafting window, beside it.`;
    const b = w.bees;
    return b ? `A hive, ${b.strong > 0.7 ? 'loud with bees' : b.strong > 0.35 ? 'its bees coming and going' : 'with few bees about it'}. By its weight, ${b.honey > 0.9 ? 'it is full of honey' : b.honey > 0.5 ? 'there is good honey in it' : b.honey > 0.2 ? 'there is a little honey in it' : 'there is next to nothing in it'}.` : 'An empty skep, waiting for a swarm.';
  }

  /** Its name at a tile, for the look of it (game/session-wiring.ts); null if it is none of these. */
  words(x: number, y: number): string | null {
    const w = this.at(x, y);
    if (!w) return null;
    if (w.kind === 'tap') return `a tree tapped for its sap${(w.sap ?? 0) >= 1 ? `, ${Math.floor(w.sap ?? 0)} jugs in the bucket` : ''}`;
    if (w.kind === 'vat') return `a vat${w.vat ? ` of ${BREWS[w.vat.brew].name}${w.vat.at >= 1 ? ', ready' : ', working'}` : ', empty'}`;
    return w.kind === 'hive' ? (w.bees ? 'a hive of bees' : 'an empty skep') : w.kind === 'trough' ? `a water trough${(w.water ?? 0) < 0.3 ? ', dry' : ''}` : `${an(WORKS[w.kind].name)}`;
  }

  private today(): number {
    return Math.floor(this.g.time / 86400);
  }

  actions(x: number, y: number): TileAction[] {
    const w = this.at(x, y), out: TileAction[] = [];
    if (this.s.state.mode !== 'local' || this.g.z !== null) return out;
    if (!w) {
      if (this.s.homesteads.at(x, y) && SWEET.test(this.objName(x, y))) out.push({ id: 'works:make:tap', label: 'Tap the tree for its sap (a stick and a bucket)', why: this.whyNot('tap', x, y) });
      if (this.s.homesteads.pieces.at(x, y)?.kind === 'shelf' && this.count('fresh_cheese')) out.push({ id: 'works:ripen', label: 'Lay your fresh cheeses on the shelf to ripen (three weeks)' });
      return out;
    }
    out.push({ id: 'works:look', label: `Look over the ${WORKS[w.kind].name}` });
    if (w.kind === 'tap') out.push({ id: 'works:sap', label: `Empty the bucket (${Math.floor(w.sap ?? 0)} jugs of sap)`, why: (w.sap ?? 0) >= 1 ? null : 'There is nothing in it.' });
    if (w.kind === 'vat') {
      if (w.vat) out.push({ id: 'works:draw', label: w.vat.at >= 1 ? `Draw off the ${BREWS[w.vat.brew].name}` : `Tip out the ${BREWS[w.vat.brew].name}, unfinished` });
      else for (const b of Object.values(BREWS)) {
        const lack = Object.entries(b.needs).find(([key, n]) => this.have(key) < n);
        // (Only what there is something of to hand for, so the list is short.)
        if (!Object.keys(b.needs).some((key) => key !== 'firewood' && this.have(key))) continue;
        out.push({ id: `works:brew:${b.id}`, label: `Set ${b.name} to work (${needWords(b.needs)}; Cooking, about ${b.days} days in the warm)`, why: lack ? `It wants ${needWords(b.needs)}, carried or beside you.` : this.s.farms.whyNoWater(x, y) });
      }
      if (!w.vat && !out.some((a) => a.id.startsWith('works:brew:'))) out.push({ id: 'works:brew:', label: 'Set something to work in it', why: 'It wants malt for ale, honey for mead, apples for cider or grapes for wine, carried or beside you.' });
    }
    if (w.kind === 'trough') out.push({ id: 'works:water', label: 'Fill the trough', why: (w.water ?? 0) > TROUGH_MOST - 0.5 ? 'It is full.' : this.s.farms.whyNoWater(x, y) });
    if (w.kind === 'henhouse') {
      out.push({ id: 'works:eggs', label: `Gather the eggs (${this.eggs(w)})`, why: this.eggs(w) ? null : 'There are none.' });
      for (const [k, n] of Object.entries(w.eggs ?? {}) as [StockId, number][]) if (n >= 3) {
        const hen = this.s.stock.list.some((b) => b.home === w.home && b.kind === k && b.female && !b.astray);
        out.push({ id: `works:sit:${k}`, label: `Leave a clutch of ${Math.min(CLUTCH, n)} for a ${STOCK[k].f} to sit on (${STOCK[k].sits} days)`, why: w.brood ? 'One is sitting already.' : hen ? null : 'There is none to sit on them.' });
      }
    }
    if (w.kind === 'hive' && w.bees) {
      const why = w.bees.honey < 0.25 ? 'There is not enough in it to be worth the stings.' : null;
      out.push({ id: 'works:honey', label: 'Take some of the honey, and leave the bees their winter\'s store (Animal handling)', why: why ?? (w.bees.honey < 0.55 ? 'They need all they have, to live through the winter.' : null) });
      out.push({ id: 'works:honeyall', label: 'Take all the honey, and the bees\' lives with it', why });
    }
    out.push({ id: 'works:break', label: `Take down the ${WORKS[w.kind].name}`, why: this.g.ground.at(x, y).length || this.eggs(w) || w.vat ? 'Empty it first.' : w.bees ? 'Not with the bees in it.' : null });
    return out;
  }

  async act(id: string, x: number, y: number): Promise<void> {
    if (id.startsWith('works:make:')) {
      const said = await this.make(id.slice(11) as WorkId, x, y);
      return said ? this.s.say(said) : undefined;
    }
    const w = this.at(x, y), a = this.actions(x, y).find((t) => t.id === id);
    if (!a) return;
    if (a.why) return this.s.say(a.why);
    if (id === 'works:ripen') return this.ripen(x, y);
    if (!w) return;
    if (id.startsWith('works:brew:')) return this.brew(w, id.slice(11));
    if (id === 'works:draw') return this.draw(w);
    if (id === 'works:sap') {
      const n = Math.floor(w.sap ?? 0);
      w.sap = (w.sap ?? 0) - n;
      this.g.time += 120;
      const left = this.stow([makeItem('sap', { qty: n })]);
      return this.s.say(`You empty the bucket: ${n} jug${n > 1 ? 's' : ''} of sap.${left.length ? ' What you cannot carry you set down.' : ''}`);
    }
    if (id === 'works:look') return this.s.say(this.look(w));
    if (id === 'works:water') {
      const off = this.s.farms.waterOff(x, y) ?? 30;
      if (!(await this.spend(600 + off * 60 * (this.count('bucket') ? 1 : 2), 'Carrying water'))) return;
      w.water = TROUGH_MOST;
      return this.s.say('You fill the trough to the brim.');
    }
    if (id === 'works:eggs') {
      const got = Object.entries(w.eggs ?? {}).reduce((n, [, q]) => n + q, 0);
      this.g.time += 120;
      w.eggs = {};
      this.stow([makeItem('egg', { qty: got })]);
      return this.s.say(`You reach into the nests and gather ${got} eggs.`);
    }
    if (id.startsWith('works:sit:')) {
      const k = id.slice(10) as StockId, n = Math.min(CLUTCH, w.eggs?.[k] ?? 0);
      w.eggs = { ...w.eggs, [k]: (w.eggs?.[k] ?? 0) - n };
      w.brood = { kind: k, n, due: this.today() + STOCK[k].sits!, fert: !!w.fert };
      this.g.time += 120;
      return this.s.say(`You leave ${n} eggs in a nest by themselves, and before long a ${STOCK[k].f} has settled on them.${w.fert ? '' : ` But there has been no ${STOCK[k].m} among them: you doubt anything will come of it.`}`);
    }
    if (id === 'works:break') {
      this.list = this.list.filter((q) => q !== w);
      if (w.kind !== 'tap') this.g.map.setObject(x, y, 0);
      this.s.stock.dirty = true;
      this.g.time += 15 * 60;
      // (Of brickwork, half its bricks can be used again.)
      const brick = WORKS[w.kind].needs.fired_brick ? 'fired_brick' : WORKS[w.kind].needs.mud_brick ? 'mud_brick' : null;
      const back = w.kind === 'hive' ? [makeItem('skep')] : w.kind === 'tap' ? [makeItem('bucket')] : brick ? [makeItem(brick, { qty: Math.floor(WORKS[w.kind].needs[brick] / 2) })] : w.kind === 'trough' || w.kind === 'oven' ? [] : [makeItem('plank', { qty: 1 })];
      this.g.ground.put(w.kind === 'tap' ? this.g.px : x, w.kind === 'tap' ? this.g.py : y, back);
      this.g.refresh();
      return this.s.say(`You take down the ${WORKS[w.kind].name}${back.length ? `, and save ${back[0].def === 'skep' ? 'the skep' : back[0].def === 'bucket' ? 'the bucket' : back[0].qty > 1 ? 'half its bricks' : 'a plank of it'}` : ''}.`);
    }
    return this.honey(w, id === 'works:honeyall');
  }

  // ---- The vat, and the shelf ---------------------------------------------------------------------------

  private vatWords(v: Vat | undefined): string {
    if (!v) return 'A vat, clean and empty.';
    const b = BREWS[v.brew], left = Math.ceil((1 - v.at) * b.days);
    if (v.at < 1) return `A vat of ${b.name}, working: ${v.at < 0.1 ? 'hardly begun' : v.at < 0.6 ? 'it froths and hisses under its lid' : 'it is going quiet'}. In warm weather, some ${left} more day${left > 1 ? 's' : ''}.`;
    return soured(v) ? `A vat of ${b.name}, and it smells of vinegar.` : `A vat of ${b.name}, clear and ready to be drawn.`;
  }

  private async brew(w: Work, id: string): Promise<void> {
    const b = BREWS[id], a = this.s.player;
    if (!b || !a) return;
    if (!(await this.spend(b.hours * 3600, `Setting ${b.name} to work`, `brew:${id}:${w.id}`))) return;
    if (w.vat || Object.entries(b.needs).some(([key, n]) => this.have(key) < n)) return;
    for (const [key, n] of Object.entries(b.needs)) this.spendAt(key, n);
    const r = check(a, 'cooking', { difficulty: b.dc, now: this.g.time });
    w.vat = { brew: id, at: 0, grade: r.grade };
    // (How it was set is found out when it is drawn: but a fine hand knows.)
    this.s.say(`You fill the vat, and put the lid on ${b.name === 'wine' ? 'the trodden grapes' : 'it'}.${r.grade === 'fine' ? ' It could not have gone better.' : r.grade === 'fail' || r.grade === 'fumble' ? ' You are none too sure of it.' : ''} It wants about ${b.days} days in the warm.`);
  }

  private draw(w: Work): void {
    const v = w.vat!, b = BREWS[v.brew];
    w.vat = undefined;
    this.g.time += 20 * 60;
    if (v.at < 1) return this.s.say('You tip it out on the ground, and scour the vat.');
    const how = BREWED[v.grade], n = soured(v) ? 0 : Math.max(1, Math.round(b.n * how.share));
    if (!n) return this.s.say(`The ${b.name} has turned to vinegar, and there is nothing for it but to tip it out.`);
    // (Kept long, mead and wine better.)
    const q = how.quality === 'common' && b.keeps === undefined && (v.over ?? 0) > 180 ? 'fine' : how.quality;
    const left = this.stow(Array.from({ length: n }, () => makeItem(b.gives, { quality: q })));
    this.s.say(`You draw off ${n} ${n > 1 ? itemDef(b.gives).plural : itemDef(b.gives).name}${q === 'fine' ? ', as good as any you have drunk' : q === 'poor' ? ', thin and cloudy' : ''}.${left.length ? ' What you cannot carry you set down.' : ''}`);
  }

  private ripen(x: number, y: number): void {
    const inv = this.inv, g = this.g;
    let n = 0;
    for (const it of [...(inv?.d.items ?? [])]) if (it.def === 'fresh_cheese') {
      inv!.drop(it.uid);
      it.loc = undefined;
      it.drying = 0;
      n += it.qty;
      g.ground.put(x, y, [it]);
    }
    g.time += 120;
    g.ground.version++;
    this.s.player?.changed();
    this.s.say(`You lay ${n > 1 ? `the ${n} cheeses` : 'the cheese'} on the shelf, rubbed with ash and turned to the wall. In three weeks ${n > 1 ? 'they' : 'it'} will be ripe.`);
  }

  private async honey(w: Work, all: boolean): Promise<void> {
    const a = this.s.player, b = w.bees;
    if (!a || !b) return;
    if (!(await this.spend(30 * 60, 'At the hive'))) return;
    const smoke = this.count('torch') > 0;
    const r = check(a, 'animals', { difficulty: all ? 10 : 25, now: this.g.time, mods: smoke ? [{ why: 'smoke', value: 20 }] : [] });
    const take = (all ? b.honey : Math.max(0, b.honey - 0.4)) * (r.grade === 'fumble' ? 0.5 : 1);
    const stung = { fine: 0, success: 0, near: 1, fail: 3, fumble: 6 }[r.grade];
    for (let i = 0; i < Math.min(3, stung); i++) a.get(Health)?.hurt({ kind: 'bruise', sev: 0.6 + stung / 6, part: i ? 'arms' : 'head', cause: 'bee stings', now: this.g.time });
    if (all) w.bees = undefined;
    else {
      b.honey -= take;
      if (r.grade === 'fumble') b.strong = Math.max(0.1, b.strong - 0.3);
    }
    const pots = Math.max(1, Math.round(take * HONEY_POTS)), wax = Math.round(take * HONEY_WAX);
    const left = this.stow([...Array.from({ length: Math.ceil(pots / (itemDef('honey').stack ?? 1)) }, (_, i) => makeItem('honey', { qty: Math.min(itemDef('honey').stack ?? 1, pots - i * (itemDef('honey').stack ?? 1)) })), ...(wax ? [makeItem('beeswax', { qty: wax })] : [])]);
    this.s.say(`You ${all ? 'smother the bees with smoke and cut out all their comb' : 'lift the skep and cut away the outer comb'}: ${pots} pot${pots > 1 ? 's' : ''} of honey${wax ? `, and ${wax} cake${wax > 1 ? 's' : ''} of wax` : ''}.${stung ? ` ${stung > 3 ? 'They set on you in a cloud, and you are stung again and again.' : 'You are stung for it.'}` : ''}${left.length ? ' What you cannot carry lies at your feet.' : ''}`);
  }

  // ---- As the days go by ------------------------------------------------------------------------------

  /** A day goes over a homestead's works: rain in the troughs, and the bees. What is worth telling. */
  passDay(h: Homestead, w: FieldDay, doy: number, dice: () => number): string[] {
    const news: string[] = [], hives = this.of(h.id, 'hive');
    for (const v of this.of(h.id, 'vat')) if (v.vat) {
      const was = v.vat.at;
      // (Within the walls of a house, no colder than a cellar.)
      const housed = this.s.homesteads.plans.some((p) => p.done && v.x >= p.x0 && v.y >= p.y0 && v.x < p.x0 + BUILDINGS[p.kind].w && v.y < p.y0 + BUILDINGS[p.kind].h);
      vatDay(v.vat, housed ? Math.max(10, w.mean) : w.mean);
      if (was < 1 && v.vat.at >= 1) news.push(`The ${BREWS[v.vat.brew].name} in your vat is ready to be drawn.`);
    }
    if (sapRuns(w.low, w.mean, doy)) for (const t of this.of(h.id, 'tap')) t.sap = Math.min(SAP_MOST, (t.sap ?? 0) + SAP_DAY);
    for (const t of this.of(h.id, 'trough')) t.water = Math.min(TROUGH_MOST, (t.water ?? 0) + w.rainMm * 0.05);
    if (!hives.length) return news;
    const near = this.s.farms.plots.filter((p) => p.crop && !p.dead && (p.grow ?? 0) > 0.4 && chebXY(p.x, p.y, h.x, h.y) <= HOME_R).length;
    const flowers = Math.min(1.3, 0.8 + near / 80), early = doy >= 125 && doy <= 200 && w.mean > 12 && w.rainMm < 3;
    for (const q of hives) {
      if (!q.bees) {
        if (early && dice() < 0.02) {
          q.bees = { strong: 0.4, honey: 0.1 };
          news.push('A swarm has come to the empty skep, and taken it for its own.');
        }
        continue;
      }
      if (!beeDay(q.bees, w.mean, w.rainMm, flowers)) {
        q.bees = undefined;
        news.push('The bees have starved, and their hive stands silent.');
      } else if (early && q.bees.strong > 0.85 && dice() < 0.03) {
        q.bees.strong = 0.5;
        q.bees.honey *= 0.7;
        const empty = hives.find((o) => !o.bees);
        if (empty) empty.bees = { strong: 0.5, honey: 0.15 };
        news.push(empty ? 'Your bees have swarmed, and settled in the empty skep.' : 'Your bees have swarmed, and half of them are gone: an empty skep might have kept them.');
      }
    }
    return news;
  }

  /** Whether bees fly at a homestead (its crops set the better for them: game/field/farming.ts). */
  flown(home: string): boolean {
    return this.of(home, 'hive').some((w) => (w.bees?.strong ?? 0) > 0.3);
  }

  /** One gone from the map (burnt, broken) is gone. */
  tick(): void {
    const g = this.g;
    if (!this.list.length || this.s.state.mode !== 'local') return;
    for (const w of [...this.list]) if (g.map.loaded(w.x, w.y) && g.map.objectName(w.x, w.y, null) !== (w.tree ?? WORKS[w.kind].object)) this.list = this.list.filter((q) => q !== w);
  }

  /** Eggs laid into a henhouse. */
  lay(w: Work, kind: StockId, cock: boolean): void {
    if (this.eggs(w) >= NEST_MOST) return;
    w.eggs = { ...w.eggs, [kind]: (w.eggs?.[kind] ?? 0) + 1 };
    w.fert = cock;
  }

  export(): Work[] {
    return this.list.map((w) => JSON.parse(JSON.stringify(w)) as Work);
  }

  import(d: Work[] | undefined): void {
    this.list = (d ?? []).filter((w) => w.kind in WORKS).map((w) => JSON.parse(JSON.stringify(w)) as Work);
    this.n = this.list.length;
  }
}
