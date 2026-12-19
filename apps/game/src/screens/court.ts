/**
 * The arrest and the court as a dialog (docs/design/justice.md, J1; game/law/court.ts): who holds
 * the wanderer and the charges, then the magistrate's sentence, with what can be done at each.
 * It cannot be put aside (Escape does nothing): the law has the wanderer by the arm.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import type { PlayScreen } from './play';
import type { CourtChoice } from '../game/law/court';
import CourtView from './views/CourtView.vue';

export class CourtScreen extends Screen {
  readonly view = CourtView;
  popup = true;
  readonly state = reactive({ rev: 0 });

  constructor(readonly play: PlayScreen) {
    super();
  }

  shown() {
    void this.state.rev;
    return this.play.session.court.view();
  }

  choose(id: CourtChoice): void {
    const closes = this.play.session.court.choose(id);
    this.state.rev++;
    if (closes) this.close();
  }

  key(e: KeyboardEvent): boolean {
    if (/^Digit[1-6]$/.test(e.code)) {
      const o = this.shown()?.options[Number(e.code.slice(5)) - 1];
      if (o && !o.why) this.choose(o.id);
    }
    return true;
  }
}
