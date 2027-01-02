/**
 * The wanderer's company of soldiers, and the army they lead (docs/design/armies.md, stage A6; game/war/warband.ts, game/war/command.ts): how it is
 * with them, what may be done, and who is to be had in the town one is in. Shift+J, or by asking one of them.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import type { Section } from '../game/war/warband';
import type { PlayScreen } from './play';
import WarbandView from './views/WarbandView.vue';

export class WarbandScreen extends Screen {
  readonly view = WarbandView;
  popup = true;
  readonly state = reactive({ rev: 0, message: '', sure: null as string | null });

  readonly title: string = 'Soldiers';

  constructor(readonly play: PlayScreen) {
    super();
  }
  get sections(): Section[] {
    void this.state.rev;
    const s = this.play.session;
    return [...s.reign.sections(), ...s.crown.sections(), ...s.command.sections(), ...s.warband.sections()];
  }
  /** What cannot be taken back is asked twice. */
  act(id: string, sure = false): void {
    const s = this.play.session;
    if (sure && this.state.sure !== id) this.state.sure = id;
    else {
      this.state.sure = null;
      this.state.message = this.does(id);
      s.redraw();
    }
    this.state.rev++;
  }
  protected does(id: string): string {
    const s = this.play.session;
    return id.startsWith('reign:') ? s.reign.act(id) : id.startsWith('crown:') ? s.crown.act(id) : id.startsWith('army:') ? s.command.act(id) : s.warband.act(id);
  }
  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape' || (e.code === 'KeyJ' && e.shiftKey)) this.close();
    return true;
  }
}
