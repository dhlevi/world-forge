/**
 * One's own ships (docs/design/water.md, W6c; game/water/ships.ts): at a port's docks, its yard (a ship bought, sold, mended) and
 * those of one's own lying there, loaded and gone aboard of; anywhere else (Shift+B), where each lies, and back aboard one at
 * anchor by the shore.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import type { OwnShip } from '../game/water/ships';
import type { Hull } from '../rules/own-ship';
import { CrewScreen } from './crew';
import type { PlayScreen } from './play';
import ShipView from './views/ShipView.vue';
import { VoyageScreen } from './voyage';

export class ShipScreen extends Screen {
  readonly view = ShipView;
  popup = true;
  readonly state = reactive({ rev: 0, message: '', ready: false, name: null as string | null, sell: null as string | null });

  /** `port`: at that port's docks. */
  constructor(readonly play: PlayScreen, readonly port: string | null = null, readonly portName = '') {
    super();
  }
  get ships() {
    return this.play.session.ships;
  }

  enter(): void {
    const v = this.play.session.voyages;
    const go = () => void (this.port ? v.chart(this.port) : Promise.resolve()).finally(() => {
      this.state.ready = true;
      this.state.rev++;
    });
    if (v.ready()) return go();
    const poll = window.setInterval(() => {
      if (!v.ready()) return;
      window.clearInterval(poll);
      go();
    }, 200);
    this.whileOpen(() => window.clearInterval(poll));
  }

  private said(text: string): void {
    this.state.message = text;
    this.state.sell = null;
    this.state.rev++;
    this.play.session.redraw();
  }
  buy(h: Hull): void {
    if (this.port) this.said(this.ships.buy(h, this.port));
  }
  mend(x: OwnShip): void {
    this.said(this.ships.mend(x));
  }
  /** Asked twice. */
  sell(x: OwnShip): void {
    if (this.state.sell !== x.id) this.state.sell = x.id;
    else this.said(this.ships.sell(x));
  }
  rename(x: OwnShip, name: string): void {
    this.ships.rename(x, name);
    this.state.name = null;
    this.state.rev++;
  }
  cargo(x: OwnShip, load: boolean): void {
    if (this.port) this.said(this.play.session.cargo.stow(this.port, x, load));
  }

  /** Her crew and stores. */
  hands(x: OwnShip): void {
    this.manager?.push(new CrewScreen(this.play, x, () => this.state.rev++));
  }

  board(x: OwnShip): void {
    const why = this.ships.board(x, this.port ?? undefined), m = this.manager;
    if (why) return this.said(why);
    // Out of the town's windows, onto the travel map, the voyage's window over it.
    if (m) for (const sc of [...m.stack]) if (sc !== this.play) m.remove(sc);
    this.play.manager?.push(new VoyageScreen(this.play));
  }

  key(e: KeyboardEvent): boolean {
    if (this.state.name !== null && e.code !== 'Escape') return false;
    if (e.code === 'Escape' && this.state.name !== null) this.state.name = null;
    else if (e.code === 'Escape' || (e.code === 'KeyB' && e.shiftKey)) this.close();
    return true;
  }
}
