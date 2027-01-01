/**
 * A battle, from where one stands in it (game/war/battles.ts): what has happened so far, what is asked, and what may be done, each with a key.
 * It cannot be closed: there is nowhere to go. The fight on the ground puts it away, and it comes back after.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import { TALK_KEYS } from '../game/town/conversation';
import type { PlayScreen } from './play';
import BattleView from './views/BattleView.vue';

export class BattleScreen extends Screen {
  readonly view = BattleView;
  popup = true;
  readonly state = reactive({ rev: 0 });

  constructor(readonly play: PlayScreen) {
    super();
  }
  get battles() {
    return this.play.session.battles;
  }
  get shown(): { id: string; label: string; why: string | null; key: string }[] {
    void this.state.rev;
    return this.battles.options().map((o, i) => ({ ...o, key: TALK_KEYS[i] ?? '' }));
  }
  answer(id: string): void {
    const b = this.battles;
    b.answer(id);
    this.state.rev++;
    if (this.play.session.state.dead || !b.b) this.close();
    else if (b.b.stage === 'fray') {
      // To the ground: every window over the map put away (a town's view, a talk).
      const m = this.manager;
      if (m) for (const sc of [...m.stack]) if (sc !== this && sc !== this.play) m.remove(sc);
      this.close();
      void b.begin();
    }
    this.play.session.redraw();
  }
  key(e: KeyboardEvent): boolean {
    const k = /^Digit([0-9])$/.exec(e.code)?.[1], o = k && !e.ctrlKey && !e.metaKey ? this.shown.find((x) => x.key === k) : undefined;
    if (o && !o.why) this.answer(o.id);
    return true;
  }
}
