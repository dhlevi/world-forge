/**
 * A counting house's clerks (docs/design/economy.md, Coin carried; game/economy/bank.ts): coin left on account and drawn, in large
 * coin or in small; coppers changed for silver and gold; and foreign coin for the coin of the place.
 */
import { reactive } from 'vue';
import { moneyText } from '../actors/components';
import { ALL_METALS, coinWeight, POOR_METALS } from '../actors/items/coin';
import { Inventory } from '../actors/items/inventory';
import { Screen } from '../engine/screens';
import { BANK_FOREIGN, couldBeFewer, recoin, RECOIN_BANK } from '../game/economy/bank';
import type { PlayScreen } from './play';
import BankView from './views/BankView.vue';

export class BankScreen extends Screen {
  readonly view = BankView;
  popup = true;
  readonly state = reactive({ rev: 0, message: '', sum: 0, large: true });

  constructor(readonly play: PlayScreen, readonly name: string) {
    super();
    this.state.sum = this.bank.total();
  }

  get bank() {
    return this.play.session.bank;
  }
  private get coins() {
    return this.play.session.coins;
  }
  private get inv(): Inventory | undefined {
    return this.play.player?.get(Inventory);
  }

  /** The purse by its mint: what is in it, and what the clerks would make of it. */
  purse() {
    const c = this.coins, here = c.here(), keep = this.bank.total() > 0 ? 1 : RECOIN_BANK;
    return (this.inv?.coins() ?? []).filter((x) => x.n > 0).map((x) => {
      const own = x.mint === here || x.mint === '?' || here === '?';
      return {
        mint: x.mint, name: c.name(x.mint), of: x.of, kg: x.kg, amount: c.amount(x.mint, x.n), own,
        change: own ? 0 : Math.floor(((x.n * c.worth(x.mint)) / c.worth(here)) * BANK_FOREIGN),
        large: keep >= 1 ? x.n : Math.min(x.n - 1, Math.floor(x.n * keep)), fewer: couldBeFewer(x.of, x.n, c.poor(x.mint) ? POOR_METALS : ALL_METALS),
      };
    });
  }

  accounts() {
    return this.bank.accounts().map((a) => ({ ...a, name: this.coins.name(a.mint), amount: this.coins.amount(a.mint, a.n) }));
  }

  /** What the sum asked for would weigh, as asked for. */
  weight(): string {
    return coinWeight(this.bank.weighs(Math.min(this.state.sum || 0, this.bank.total()), this.state.large ? 'large' : 'small'));
  }

  private done(text: string): void {
    this.play.advance(600);
    this.play.player?.changed();
    this.state.message = text;
    this.state.rev++;
    this.play.say(text);
  }

  /** Leaves all of a mint's coin; or all but its small change (what is under a hundred copper). */
  deposit(mint: string, all: boolean): void {
    const inv = this.inv, n = inv?.coins().find((c) => c.mint === mint)?.n ?? 0;
    if (!inv || !n) return;
    const put = this.bank.leave(inv, mint, all ? n : Math.max(0, n - 100));
    if (!put) return;
    this.state.sum = this.bank.total();
    this.done(`The clerk weighs it, writes ${this.coins.amount(mint, put)} against your name in the ledger, and gives you a paper with a seal on it.`);
  }

  draw(): void {
    const inv = this.inv;
    if (!inv) return;
    const got = this.bank.draw(inv, this.state.sum, this.state.large ? 'large' : 'small');
    if (!got) return;
    this.state.sum = this.bank.total();
    this.done(`The clerk counts out ${moneyText(got)}${this.state.large ? '' : ' in silver and copper'}, and has you sign for it.`);
  }

  recoin(mint: string, large: boolean): void {
    const inv = this.inv, keep = !large || this.bank.total() > 0 ? 1 : RECOIN_BANK;
    if (!inv) return;
    const got = recoin(inv, mint, large ? 'large' : 'small', keep, this.coins.poor(mint) ? POOR_METALS : ALL_METALS);
    this.done(large ? `The clerk sweeps your small coin into a scale, and gives you ${this.coins.amount(mint, got)} for it.` : 'The clerk breaks your large coin into silver and copper.');
  }

  change(mint: string): void {
    const inv = this.inv, c = this.coins;
    if (!inv) return;
    const name = c.name(mint), got = c.change(inv, mint, (BANK_FOREIGN * c.worth(mint)) / c.worth(c.here()));
    if (got) this.done(`Your ${name} are weighed and written down, and you are given ${moneyText(got)} in the coin of the place.`);
  }

  /** The board of the realms' coin. */
  board() {
    return this.coins.board(this.inv);
  }

  /** Buys coin of another realm, for the road. */
  buy(mint: string, sum: number): void {
    const inv = this.inv, c = this.coins, got = inv ? c.buy(inv, mint, sum, BANK_FOREIGN) : 0;
    if (got) this.done(`You are given ${c.amount(mint, got)} in ${c.name(mint)}, for ${moneyText(sum)} in the coin of the place.`);
  }

  /** How much of the coin of the place is in the purse. */
  own(): number {
    return this.inv?.coins().find((x) => x.mint === this.coins.here())?.n ?? 0;
  }
}
