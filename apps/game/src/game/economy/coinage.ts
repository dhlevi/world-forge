/**
 * The realms' coin (docs/design/economy.md, E5): each realm of the land mints its own, in up to four
 * metals named in its people's way (crowns, dinars, ingots...), ten to one (10 copper to a silver,
 * 10 silver to a gold, 10 gold to a platinum). A poor realm mints only copper and silver: its coin is
 * told in those alone.
 *
 * - **The wanderer's purse** holds the coin of each realm as it was taken in, in the metals it was taken in (actors/items/inventory.ts, coin.ts):
 *   what they earn is the coin of the realm they are in; what they had before the realm was known
 *   (an older save, a new character) is the coin of the first realm they are in.
 * - **Each realm's coin has its own worth.** In its own realm a coin goes at its face. Abroad it is worth the silver in it (a realm at
 *   war thins its coin) times how the realm stands: its wealth, its harvest, war and murrain (game/economy/realms.ts, `worthOf`).
 *   A seller takes it for less than that, by how the two realms stand to each other (`SELLER_TAKES`): a friend's coin at near its
 *   worth, a stranger's at a fifth or a quarter off, an enemy's at half, under the counter. A money changer at a town's market
 *   takes three or four in a hundred of any, and sells the coin of the realms about for the road.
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
import type { Travel } from '../travel/travel';
import type { Realms } from './realms';
import type { Markets } from './markets';

/** What a seller takes foreign coin at (of what it is worth), by how the realms stand to each other; and of a realm that is no neighbour, and in a village, less. */
export const SELLER_TAKES: Record<string, number> = { league: 0.95, alliance: 0.95, friendly: 0.92, neutral: 0.85, truce: 0.8, rival: 0.75, war: 0.5 };
const FAR_COIN = 0.93, VILLAGE_COIN = 0.95;
/** What a money changer pays for foreign coin, of what it is worth (in a town, in a city). */
export const CHANGER_TOWN = 0.96, CHANGER_CITY = 0.97;
/** Realms poorer than this share of them (by their rank in wealth) mint only copper and silver. */
const POOR_RANK = 0.6;

/** What the coin asks of the game (docs/architecture.md): the realms and their coin, the market about, where the wanderer is, and the wanderer. */
export interface CoinsCtx {
  realms: Pick<Realms, 'info' | 'realm' | 'fineOf' | 'worthOf' | 'standing' | 'kind'>;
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

  /** What a mint's coin is worth against the usual: its silver, and how its realm stands. */
  worth(mint: string): number {
    const r = Coins.realmOf(mint);
    return r >= 0 ? this.s.realms.worthOf(r) : 1;
  }

  /** What a hundred of a mint's coin is worth in the coin of the place, before anyone's share, and why. */
  against(mint: string): { at: number; why: string } {
    const r = Coins.realmOf(mint), why = r >= 0 ? [...this.s.realms.standing(r).why] : [];
    if (this.fine(mint) < 0.97) why.push('its coin thinned');
    return { at: Math.round((this.worth(mint) / this.worth(this.here())) * 1000) / 10, why: why.join(', ') };
  }

  /** How a seller here takes a mint's coin: what share of its worth. */
  private taken(mint: string, here: string): number {
    const a = Coins.realmOf(mint), b = Coins.realmOf(here), realms = this.s.realms;
    const village = this.s.markets.here()?.tier === 'village' ? VILLAGE_COIN : 1;
    if (a < 0 || b < 0) return (SELLER_TAKES.rival ?? 0.75) * village;
    const k = realms.kind(a, b);
    return (SELLER_TAKES[k] ?? SELLER_TAKES.neutral) * (k === 'neutral' && !realms.realm(b)?.nb.includes(a) ? FAR_COIN : 1) * village;
  }

  /** What a copper of a mint is worth here, as a seller takes it. */
  rate(mint: string): number {
    const here = this.here();
    // Where no realm's coin is the coin of the place (the wilds, or before the realms are known), every coin goes at its face.
    if (mint === '?' || mint === here || here === '?') return 1;
    return (this.taken(mint, here) * this.worth(mint)) / this.worth(here);
  }

  /** What a money changer here pays for a copper of a mint, in the coin of the place (0: none here). */
  changeRate(mint: string): number {
    const m = this.s.markets.here();
    if (!m || m.tier === 'village' || mint === '?' || mint === this.here()) return 0;
    return ((m.tier === 'city' ? CHANGER_CITY : CHANGER_TOWN) * this.worth(mint)) / this.worth(this.here());
  }

  /** The realms whose coin the changers here keep: those about, and any whose coin the wanderer has; their worth, and why. */
  board(inv?: Inventory): { mint: string; name: string; at: number; why: string; how: string }[] {
    const here = this.here(), r = Coins.realmOf(here);
    if (r < 0) return [];
    const ids = new Set(this.s.realms.realm(r)?.nb.map((x) => `r${x}`) ?? []);
    for (const c of inv?.coins() ?? []) if (c.mint !== '?' && c.mint !== here) ids.add(c.mint);
    return [...ids].map((mint) => {
      const b = Coins.realmOf(mint), k = b >= 0 ? this.s.realms.kind(b, r) : 'neutral';
      const v = this.against(mint);
      return { mint, name: this.name(mint), at: v.at, why: k === 'war' ? v.why.replace(/(, )?\bat war\b/, '').replace(/^, /, '') : v.why, how: k === 'war' ? 'at war with this realm' : k === 'rival' ? 'no friend of this realm' : k === 'alliance' || k === 'league' ? 'an ally' : k === 'friendly' ? 'a friend' : '' };
    }).sort((a, b) => b.at - a.at);
  }

  /** Buys coin of another realm with so much of the coin of the place (its copper), at a changer who keeps `1 - keep`. Returns how much is given (of its copper). */
  buy(inv: Inventory, mint: string, sum: number, keep: number): number {
    const here = this.here(), have = inv.coins().find((c) => c.mint === here)?.n ?? 0;
    if (mint === here || Coins.realmOf(here) < 0 || sum <= 0 || have < sum) return 0;
    const got = Math.floor((sum * keep * this.worth(here)) / this.worth(mint));
    if (got <= 0) return 0;
    inv.takeMint(here);
    if (have > sum) inv.earn(have - sum, here, 'large');
    inv.earn(got, mint, 'large');
    return got;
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
