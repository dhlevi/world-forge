/**
 * The realms' coin (docs/design/economy.md, E5): each realm of the land mints its own, in up to four
 * metals named in its people's way (crowns, dinars, ingots...), ten to one (10 copper to a silver,
 * 10 silver to a gold, 10 gold to a platinum). A poor realm mints only copper and silver: its coin is
 * told in those alone.
 *
 * - **The wanderer's purse** holds the coin of each realm as it was taken in, in the metals it was taken in (actors/items/inventory.ts, coin.ts):
 *   what they earn is the coin of the realm they are in; what they had before the realm was known
 *   (an older save, a new character) is the coin of the first realm they are in.
 * - **Coin is worth its silver.** In its own realm a coin goes at its face. Abroad, a seller takes it
 *   at a tenth off, and for what silver it holds against the coin of the place (a realm at war thins
 *   its coin: game/economy/realms.ts); a money changer at a town's market takes three or four in a hundred,
 *   and so pays more for it.
 * - **Barter.** Where coin is scarce (a village, the New World, the tribes) a seller has little of it:
 *   past a little coin a day, they pay in trade at their stall (screens/shop.ts).
 *
 * Coin of no realm named (the folk about keep their money so) goes at its face anywhere.
 */
import { ALL_METALS, POOR_METALS, type Mix } from '../../actors/items/coin';
import { Inventory, type Coinage } from '../../actors/items/inventory';
import { moneyText } from '../../actors/components/index';
import type { Actor } from '../../actors/actor';
import type { Game } from '../game';
import type { Travel } from '../travel';
import type { Realms } from './realms';
import type { Markets } from './markets';

/** What a seller takes foreign coin at (of what it is worth), and what a money changer pays (in a town, in a city). */
export const FOREIGN_TAKEN = 0.9, CHANGER_TOWN = 0.96, CHANGER_CITY = 0.97;
/** Realms poorer than this share of them (by their rank in wealth) mint only copper and silver. */
const POOR_RANK = 0.6;

/** What the coin asks of the game (docs/architecture.md): the realms and their coin, the market about, where the wanderer is, and the wanderer. */
export interface CoinsCtx {
  realms: Pick<Realms, 'info' | 'realm' | 'fineOf'>;
  markets: Pick<Markets, 'nodes' | 'here'>;
  state: { mode: string };
  game: Pick<Game, 'z' | 'hud'>;
  travel: Pick<Travel, 'party'>;
  readonly player: Actor | null;
}

export class Coins implements Coinage {
  private hereKey = '';
  private hereMint = '?';

  constructor(private readonly s: CoinsCtx) {}

  /** The realm's id of a mint ("r12"), or -1. */
  static realmOf(mint: string): number {
    return /^r\d+$/.test(mint) ? Number(mint.slice(1)) : -1;
  }

  /** The mint of the realm the wanderer is in ('?': none known; in the deep, 'deep'). */
  here(): string {
    const s = this.s;
    if (!s.realms.info || !s.markets.nodes) return '?';
    if (s.state.mode === 'deep' || (s.game.z !== null && s.game.z <= -60)) return 'deep';
    const [lon, lat] = s.travel.party();
    const key = `${s.state.mode}|${s.game.hud.town?.id ?? ''}|${Math.round(lon * 20)}|${Math.round(lat * 20)}`;
    if (key !== this.hereKey) {
      this.hereKey = key;
      const r = s.markets.here()?.realm ?? -1;
      this.hereMint = r >= 0 ? `r${r}` : '?';
    }
    return this.hereMint;
  }

  /** The silver in a mint's coin against its due (debased in war). */
  fine(mint: string): number {
    const r = Coins.realmOf(mint);
    return r >= 0 ? this.s.realms.fineOf(r) : 1;
  }

  /** The wanderer's coin is counted out in coins once the realms, and so its mint, are known. */
  get counted(): boolean {
    return !!this.s.realms.info;
  }

  /** The dearest metal a mint strikes (actors/items/coin.ts). */
  most(mint: string): number {
    return this.poor(mint) ? POOR_METALS : ALL_METALS;
  }

  /** What a copper of a mint is worth here, as a seller takes it. */
  rate(mint: string): number {
    const here = this.here();
    // Where no realm's coin is the coin of the place (the wilds, or before the realms are known), every coin goes at its face.
    if (mint === '?' || mint === here || here === '?') return 1;
    return (FOREIGN_TAKEN * this.fine(mint)) / this.fine(here);
  }

  /** What a money changer here pays for a copper of a mint, in the coin of the place (0: none here). */
  changeRate(mint: string): number {
    const m = this.s.markets.here();
    if (!m || m.tier === 'village' || mint === '?' || mint === this.here()) return 0;
    return ((m.tier === 'city' ? CHANGER_CITY : CHANGER_TOWN) * this.fine(mint)) / this.fine(this.here());
  }

  /** Whether a realm mints only copper and silver. */
  poor(mint: string): boolean {
    const r = Coins.realmOf(mint), info = this.s.realms.info;
    const node = r >= 0 ? this.s.realms.realm(r) : undefined;
    return !!node && !!info && node.wealth > info.realms.length * POOR_RANK;
  }

  /** A mint's coin by name ("crowns of the Kingdom of Varn"; "coin of the place" for none named). */
  name(mint: string): string {
    if (mint === '?') return 'coin of the place';
    if (mint === 'deep') return 'coin of the deep';
    const r = this.s.realms.realm(Coins.realmOf(mint));
    return r ? `${r.coin} of ${r.name}` : 'foreign coin';
  }

  /** Whose coin a mint's is, for a coin of any metal ("struck in the Kingdom of Varn"). */
  struck(mint: string): string {
    const r = this.s.realms.realm(Coins.realmOf(mint));
    return r ? `struck in ${/^(kingdom|duchy|free city|caliphate|empire|republic|sultanate|principality|county|league|confederation|khanate|emirate)\b/i.test(r.name) ? 'the ' : ''}${r.name}` : mint === 'deep' ? 'struck in the deep' : 'of no realm you know';
  }

  /** An amount of a mint's coin in words, in the metals it mints. */
  amount(mint: string, n: number): string {
    return moneyText(n, this.poor(mint) ? 2 : 4);
  }

  /** The wanderer's purse in words, mint by mint, with what foreign coin is worth here. */
  purseLines(inv: Inventory): string[] {
    const here = this.here();
    return inv.coins().map((c) => `${this.amount(c.mint, c.n)} in ${this.name(c.mint)}${c.mint !== here && c.mint !== '?' ? ` (worth ${moneyText(c.worth)} here)` : ''}`);
  }

  /** Whether coin is scarce in the market here (a village, the New World, the tribes): its sellers barter. */
  scarce(): boolean {
    const m = this.s.markets.here();
    if (!m) return false;
    return m.tier === 'village' || (m.realm >= 0 && !!this.s.realms.realm(m.realm)?.scarce);
  }

  /** Changes all of a mint's coin into the coin of the place, at a money changer here (or at the rate given); returns what it came to. */
  change(inv: Inventory, mint: string, rate = this.changeRate(mint), how: Mix = 'large'): number {
    if (!rate || !inv.coins().some((c) => c.mint === mint && c.n > 0)) return 0;
    const got = Math.floor(inv.takeMint(mint) * rate);
    inv.earn(got, this.here(), how);
    return got;
  }

  /** The wanderer's purse reckons by this coinage (each turn, so a character made or loaded since is given it). */
  attach(): Inventory | undefined {
    const inv = this.s.player?.get(Inventory);
    if (inv && inv.coinage !== this) inv.coinage = this;
    return inv;
  }

  /** Called each turn: the coin of no realm in the wanderer's purse is minted as the coin of the realm they are in. */
  run(): void {
    this.attach()?.mintLoose();
  }
}
