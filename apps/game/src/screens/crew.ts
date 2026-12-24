/**
 * The crew and stores of a ship of one's own (docs/design/water.md, W6d; game/water/crew.ts): who holds which post, how it is with
 * them, and what they are owed; hands to be taken on or paid off at a port; and her stores. From the voyage's window (C), or
 * the shipwright's at the docks.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import type { Post } from '../rules/crew';
import type { OwnShip } from '../game/water/ships';
import type { PlayScreen } from './play';
import CrewView from './views/CrewView.vue';

export class CrewScreen extends Screen {
  readonly view = CrewView;
  popup = true;
  readonly state = reactive({ rev: 0, message: '', ready: false, sure: null as string | null });

  /** `done`: called as it is put away. */
  constructor(readonly play: PlayScreen, readonly ship: OwnShip, private readonly done: () => void = () => {}) {
    super();
  }
  get crew() {
    return this.play.session.ships.crew;
  }

  enter(): void {
    this.whileOpen(this.done);
    const port = this.crew.portOf(this.ship);
    void (port ? this.crew.ask(port) : Promise.resolve()).finally(() => {
      this.state.ready = true;
      this.state.rev++;
    });
  }

  said(text: string): void {
    this.state.message = text;
    this.state.sure = null;
    this.state.rev++;
    this.play.session.redraw();
  }
  async makeUp(): Promise<void> {
    this.said(await this.crew.makeUp(this.ship));
  }
  raise(post: Post): void {
    this.said(this.crew.raise(this.ship, post));
  }
  /** Asked twice. */
  dismiss(id: string): void {
    if (this.state.sure !== id) this.state.sure = id;
    else this.said(this.crew.dismiss(this.ship, id));
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape' || e.code === 'KeyC') this.close();
    return true;
  }
}
