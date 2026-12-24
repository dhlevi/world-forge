/**
 * A cargo of one's own (docs/design/water.md, from play, 17 December 2026): goods bought by the lot at
 * a town's docks, at its market's price (game/economy/markets.ts), shipped with the wanderer on a passage
 * (by sea or river: game/water/voyages.ts) for a freight charge by the weight and the way, and sold by the
 * lot at the docks where it lands, at that market's price. What is bought and sold moves the
 * markets' stocks as other trade does.
 *
 * - **A lot** is a hundredweight (100 kg) of a market good; bought at a little over the market's
 *   price, sold at a little under it.
 * - **Freight:** paid with the fare when it goes aboard (a lot, by the km).
 * - **At sea:** a storm may spoil a lot in the hold (sea-water in it); pirates who have their way
 *   take half of it; bought off, they leave it be.
 * - **Kept** where it was landed, in the port's warehouse, until it is sold or shipped on.
 *
 * Proposed numbers, to tune in play.
 */
import { GOODS } from '../../actors/data/goods';
import { Inventory } from '../../actors/items/inventory';
import type { MarketNode } from '../../worker/protocol';
import { moneyWords } from '../quests/words';
import { HULLS } from '../../rules/own-ship';
import { FENCE } from '../../rules/piracy';
import type { OwnShip } from '../water/ships';
import type { PlaySession } from '../session';

/** A lot's weight (kg), what a buyer pays over the market's price and a seller gets under it, and the freight (copper a kg and a km). */
export const LOT_KG = 100, BUY_OVER = 1.08, SELL_UNDER = 0.92, FREIGHT = 0.0002;
/** The most goods offered at the docks at once (the cheapest here against the world first). */
const OFFERED = 8;

export interface CargoLot {
  /** The good (index into GOODS), how many lots, and what they cost (copper, all told). */
  k: number;
  n: number;
  paid: number;
  /** The town whose warehouse holds it, or 'aboard'. */
  at: string;
  /** Another's mark on it (taken at sea: game/water/piracy.ts): to be sold only where nobody asks. */
  hot?: boolean;
}

export interface CargoData {
  lots: CargoLot[];
}

export class Cargo {
  lots: CargoLot[] = [];

  constructor(private readonly s: PlaySession) {}

  private market(id: string): MarketNode | undefined {
    return this.s.markets.at(id);
  }

  /** A lot's price at a market (copper), to buy or to sell; null if it is not dealt in there. */
  price(id: string, k: number, buy: boolean): number | null {
    const m = this.market(id);
    if (!m || !m.f[k]) return null;
    return Math.max(1, Math.round(GOODS[k].base * LOT_KG * this.s.markets.goodFactor(m, k) * (buy ? BUY_OVER : SELL_UNDER)));
  }

  /** The goods to be had by the lot at a town's docks: the cheapest here against the world's price first. */
  offers(id: string): { k: number; name: string; price: number }[] {
    const m = this.market(id);
    if (!m) return [];
    const out: { k: number; name: string; price: number; f: number }[] = [];
    for (let k = 0; k < GOODS.length; k++) {
      const p = this.price(id, k, true);
      if (p !== null) out.push({ k, name: GOODS[k].name, price: p, f: this.s.markets.goodFactor(m, k) });
    }
    return out.sort((a, b) => a.f - b.f).slice(0, OFFERED).map(({ k, name, price }) => ({ k, name, price }));
  }

  /** The lots lying at a town's warehouse (or aboard). */
  at(id: string): CargoLot[] {
    return this.lots.filter((l) => l.at === id && l.n > 0);
  }

  /** Buys a lot of a good at a town's docks; returns why not, or null. */
  buy(id: string, k: number): string | null {
    const inv = this.s.player?.get(Inventory), m = this.market(id), price = this.price(id, k, true);
    if (!inv || !m || price === null) return 'It is not to be had here.';
    if (inv.money() < price) return `A lot of ${GOODS[k].name} costs ${moneyWords(price)}, and you have not got it.`;
    inv.pay(price);
    const have = this.lots.find((l) => l.at === id && l.k === k && !l.hot);
    if (have) {
      have.n++;
      have.paid += price;
    } else this.lots.push({ k, n: 1, paid: price, at: id });
    this.s.markets.shift(m, k, -LOT_KG / this.s.markets.target(m, k));
    this.s.player?.changed();
    return null;
  }

  /** What a lot lying there would fetch (marked ones only in a haven, and for less), or null. */
  fetches(id: string, l: { k: number; hot?: boolean }): number | null {
    const p = this.price(id, l.k, false);
    return p === null || !l.hot ? p : this.s.piracy.haven(id) ? Math.max(1, Math.round(p * FENCE)) : null;
  }
  /** Goods taken at sea, into the hold. */
  take(k: number, n: number, hot: boolean): void {
    this.lots.push({ k, n, paid: 0, at: 'aboard', ...(hot ? { hot } : {}) });
    this.merge();
  }

  /** Sells a lot of a good lying at a town's docks; returns what it fetched, or why not. */
  sell(id: string, k: number, hot = false): { got: number } | { why: string } {
    const inv = this.s.player?.get(Inventory), m = this.market(id), lot = this.lots.find((l) => l.at === id && l.k === k && l.n > 0 && !!l.hot === hot);
    if (!inv || !m || !lot) return { why: 'You have none of it here.' };
    const price = this.fetches(id, lot);
    if (price === null) return { why: hot && !this.s.piracy.haven(id) ? 'The factor turns a bale over, finds the mark, and turns it back again. "No," he says, very quietly.' : `No one here deals in ${GOODS[k].name}.` };
    const cost = lot.paid / lot.n;
    lot.n--;
    lot.paid -= cost;
    if (lot.n <= 0) this.lots.splice(this.lots.indexOf(lot), 1);
    inv.earn(price);
    this.s.markets.shift(m, k, LOT_KG / this.s.markets.target(m, k));
    this.s.player?.changed();
    return { got: price };
  }

  /** The freight for the lots lying at a town, over so many km (copper). */
  freight(id: string, km: number): number {
    const n = this.at(id).reduce((t, l) => t + l.n, 0);
    return n ? Math.max(1, Math.round(n * LOT_KG * km * FREIGHT)) : 0;
  }

  /** The lots lying at a town go aboard with the wanderer. */
  load(id: string): number {
    let n = 0;
    for (const l of this.at(id)) {
      l.at = 'aboard';
      n += l.n;
    }
    this.merge();
    return n;
  }

  /** The lots aboard are landed at a town, into its warehouse. */
  land(id: string): number {
    let n = 0;
    for (const l of this.lots) if (l.at === 'aboard') {
      l.at = id;
      n += l.n;
    }
    this.merge();
    return n;
  }

  /** Lots moved from one place to another (a ship of one's own put to sea, or come in: game/water/ships.ts), as many as there is room for. */
  move(from: string, to: string, room = Infinity): number {
    let n = 0;
    for (const l of [...this.lots]) {
      if (l.at !== from || n >= room) continue;
      const k = Math.min(l.n, room - n);
      if (k < l.n) {
        const paid = Math.round((l.paid / l.n) * k);
        l.n -= k;
        l.paid -= paid;
        this.lots.push({ k: l.k, n: k, paid, at: to, ...(l.hot ? { hot: true } : {}) });
      } else l.at = to;
      n += k;
    }
    this.merge();
    return n;
  }
  /** One's cargo at a port into the hold of a ship lying there, or out of it. */
  stow(port: string, ship: OwnShip, load: boolean): string {
    const n = load ? this.move(port, `ship:${ship.id}`, HULLS[ship.hull].hold - this.s.ships.held(ship)) : this.move(`ship:${ship.id}`, port);
    return !n ? 'There is nothing to move, or no room for it.' : load ? `${n === 1 ? 'A lot is' : `${n} lots are`} swung aboard, and stowed.` : `${n === 1 ? 'A lot is' : `${n} lots are`} swung out onto the quay, and into the warehouse: to be sold at the docks.`;
  }

  /** Lots aboard lost (a share of each, rounded; at least one if any): what was lost, in words. */
  lose(share: number, r: () => number, at = 'aboard'): string {
    const aboard = this.lots.filter((l) => l.at === at && l.n > 0);
    if (!aboard.length) return '';
    const lost: string[] = [];
    for (const l of aboard) {
      let n = Math.floor(l.n * share + r());
      n = Math.min(l.n, n);
      if (!n) continue;
      l.paid -= (l.paid / l.n) * n;
      l.n -= n;
      lost.push(`${n === 1 ? 'a lot' : `${n} lots`} of ${GOODS[l.k].name}`);
    }
    this.lots = this.lots.filter((l) => l.n > 0);
    return lost.length ? lost.join(' and ') : '';
  }

  /** All that lay in a place gone with it. */
  drop(at: string): void {
    this.lots = this.lots.filter((l) => l.at !== at);
  }

  /** Lots of the same good in the same place kept as one. */
  private merge(): void {
    const out: CargoLot[] = [];
    for (const l of this.lots) {
      const o = out.find((x) => x.at === l.at && x.k === l.k && !!x.hot === !!l.hot);
      if (o) {
        o.n += l.n;
        o.paid += l.paid;
      } else out.push({ ...l });
    }
    this.lots = out;
  }

  /** The lots, in words ("3 lots of salt fish"). */
  words(lots: CargoLot[]): string {
    return lots.map((l) => `${l.n === 1 ? 'a lot' : `${l.n} lots`} of ${GOODS[l.k].name}${l.hot ? ' (marked)' : ''}`).join(', ');
  }

  export(): CargoData | undefined {
    return this.lots.length ? { lots: this.lots.map((l) => ({ ...l })) } : undefined;
  }

  import(d: CargoData | undefined): void {
    this.lots = d?.lots.map((l) => ({ ...l })) ?? [];
  }
}
