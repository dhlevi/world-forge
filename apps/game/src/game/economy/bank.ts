/**
 * The counting houses (from play, 23 December 2026; docs/design/economy.md, Coin carried): in the towns and cities that have one, coin
 * is left on account and drawn again, in the metal asked for, there or at any other counting house of the land, for they honour
 * one another's letters. What is left is kept by the realm whose coin it was. In its own realm it is drawn at its face; abroad, in
 * the coin of the place for what it is worth there, less two in a hundred for the letter.
 *
 * Coin is changed there too: small for large and large for small, free to those who keep an account, and foreign coin at a better
 * rate than the market's money changers give.
 */
import type { Inventory } from '../../actors/items/inventory';
import { ALL_METALS, coinsOf, mixOf, POOR_METALS, weightOfMix, type Mix } from '../../actors/items/coin';
import type { Coins } from './coinage';

/** What a counting house gives for foreign coin (of what it is worth), and for a letter drawn abroad. */
export const BANK_FOREIGN = 0.98, LETTER = 0.98;
/** What changing coppers for silver and gold costs at a market's money changer, and at a counting house with no account there (of the sum). */
export const RECOIN_MARKET = 0.98, RECOIN_BANK = 0.99;

export interface BankData {
  /** What is on account, by the mint of the coin (its own copper). */
  held: Record<string, number>;
}

/** Whether the coins a sum is held in could be fewer (changing them is worth the while). */
export function couldBeFewer(of: readonly number[], n: number, most: number): boolean {
  const best = mixOf(n, 'large', most);
  return of.reduce((a, b) => a + b, 0) > best.reduce((a, b) => a + b, 0);
}

export class Bank {
  held = new Map<string, number>();

  constructor(private readonly s: { coins: Coins }) {}

  /** What an account is worth drawn here, in the coin of the place. */
  drawn(mint: string, n: number): number {
    const c = this.s.coins, here = c.here();
    return mint === here || mint === '?' || here === '?' ? Math.floor(n) : Math.floor(((n * c.worth(mint)) / c.worth(here)) * LETTER);
  }

  /** The accounts: whose coin, how much, and what it comes to here. */
  accounts(): { mint: string; n: number; here: number }[] {
    return [...this.held].filter(([, n]) => n > 0).map(([mint, n]) => ({ mint, n, here: this.drawn(mint, n) }));
  }

  /** All that could be drawn here. */
  total(): number {
    return this.accounts().reduce((t, a) => t + a.here, 0);
  }

  /** Leaves coin of a mint on account: all of it, or so much of it (its own copper). Returns how much was left. */
  leave(inv: Inventory, mint: string, n?: number): number {
    const all = inv.takeMint(mint), put = Math.min(all, Math.max(0, Math.floor(n ?? all)));
    if (all > put) inv.earn(all - put, mint, 'large');
    const at = mint === '?' ? this.s.coins.here() : mint;
    if (put) this.held.set(at, (this.held.get(at) ?? 0) + put);
    return put;
  }

  /** Draws a sum in the coin of the place, from the realm's own account first. Returns how much was given. */
  draw(inv: Inventory, sum: number, how: Mix): number {
    const here = this.s.coins.here();
    let left = Math.min(Math.floor(sum), this.total());
    const given = left;
    if (given <= 0) return 0;
    for (const a of this.accounts().sort((x, y) => Number(y.mint === here) - Number(x.mint === here))) {
      if (left <= 0) break;
      const take = Math.min(left, a.here);
      const rest = take >= a.here ? 0 : Math.max(0, a.n - Math.ceil((a.n * take) / a.here));
      if (rest > 0) this.held.set(a.mint, rest);
      else this.held.delete(a.mint);
      left -= take;
    }
    inv.earn(given - left, here, how);
    return given - left;
  }

  /** What a sum weighs, drawn in the fewest coins or in small. */
  weighs(n: number, how: Mix): number {
    return weightOfMix(mixOf(n, how, this.s.coins.poor(this.s.coins.here()) ? POOR_METALS : ALL_METALS));
  }

  export(): BankData {
    return { held: Object.fromEntries(this.held) };
  }
  import(d: BankData | undefined): void {
    this.held = new Map(Object.entries(d?.held ?? {}).filter(([, n]) => Number.isFinite(n) && n > 0));
  }
}

/** Coin of a mint in other metals, less a fee (`keep`: the share kept by the owner). Returns what is left of the sum. */
export function recoin(inv: Inventory, mint: string, how: Mix, keep: number, most = ALL_METALS): number {
  const n = inv.takeMint(mint), got = keep >= 1 ? n : Math.max(0, Math.min(n - 1, Math.floor(n * keep)));
  if (got > 0) inv.putCoins(coinsOf(got, { how, mint, most }));
  return got;
}
