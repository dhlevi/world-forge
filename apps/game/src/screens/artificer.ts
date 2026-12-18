/**
 * An artificer's workshop at a mages' tower or college (docs/design/magic.md, Stage M3;
 * game/magic/imbuing.ts): imbued goods for sale (changing each week), renewing and recharging the
 * wanderer's imbued things, laying a spell in one of them to order, and the bench let by the hour.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import { moneyText } from '../actors/components';
import { Inventory } from '../actors/items/inventory';
import { itemName } from '../actors/items/item';
import { imbuedWords } from '../rules/imbuing';
import { BENCH_FEE, BENCH_HOURS } from '../game/crafting';
import type { SitePlace } from '../worker/protocol';
import { ImbueScreen } from './imbue';
import type { PlayScreen } from './play';
import ArtificerView from './views/ArtificerView.vue';

export class ArtificerScreen extends Screen {
  readonly view = ArtificerView;
  popup = true;
  readonly state = reactive({ message: '', version: 0 });

  constructor(readonly play: PlayScreen, readonly place: SitePlace) {
    super();
  }

  enter(): void {
    const a = this.play.player;
    if (a) this.whileOpen(a.watch(() => this.state.version++));
  }

  private get im() {
    return this.play.session.imbuing;
  }

  /** The goods for sale, with what each holds and why it cannot be bought. */
  goods(): { key: string; name: string; holds: string; price: string; why: string | null }[] {
    void this.state.version;
    const money = this.play.player?.get(Inventory)?.money() ?? 0;
    return this.im.stock(this.place).map((o) => ({
      key: o.key, name: itemName(o.it), holds: imbuedWords(o.it.imbued!, true, this.play.now()), price: moneyText(o.price), why: money < o.price ? `It costs ${moneyText(o.price)}.` : null,
    }));
  }

  services(): { key: string; label: string; fee: string; why: string | null }[] {
    void this.state.version;
    return this.im.services().map((s) => ({ ...s, fee: moneyText(s.fee) }));
  }

  /** The bench by the hour: its label and why not. */
  bench(): { label: string; why: string | null } {
    void this.state.version;
    const fee = BENCH_FEE * BENCH_HOURS, money = this.play.player?.get(Inventory)?.money() ?? 0;
    const have = this.play.session.crafting.benches().includes('artificer');
    return { label: `${have ? 'Keep' : 'Hire'} the artificer's bench (${moneyText(fee)} for ${BENCH_HOURS} hours)`, why: money < fee ? 'You have not the coin.' : null };
  }

  buy(key: string): void {
    this.say(this.im.buy(this.place, key));
  }

  serve(key: string): void {
    this.say(this.im.serve(key));
  }

  hire(): void {
    this.say(this.play.session.crafting.hire('artificer') ? `The bench is yours for ${BENCH_HOURS} hours: open the imbuing window (from the cast window) to work at it.` : 'You cannot hire the bench.');
  }

  /** The imbuing window, with the artificer doing the work to order. */
  order(): void {
    this.play.manager?.push(new ImbueScreen(this.play, this.place));
  }

  private say(text: string): void {
    if (!text) return;
    this.play.say(text);
    this.state.message = text;
    this.state.version++;
    this.play.session.redraw();
  }

  key(e: KeyboardEvent): boolean {
    if (e.code !== 'Escape') return false;
    this.close();
    return true;
  }
}
