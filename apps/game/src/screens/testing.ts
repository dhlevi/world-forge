/** Trying things out (F8; game/testing.ts): what comes slowly, or far off, brought about at once. */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import type { PlayScreen } from './play';
import TestingView from './views/TestingView.vue';

export class TestingScreen extends Screen {
  readonly view = TestingView;
  popup = true;
  readonly state = reactive({ rev: 0, message: '' });

  constructor(readonly play: PlayScreen) {
    super();
  }
  groups() {
    return this.play.session.testing.groups();
  }
  run(id: string): void {
    this.state.message = this.play.session.testing.run(id);
    this.state.rev++;
    this.play.session.redraw();
  }
  key(e: KeyboardEvent): boolean {
    if (e.code !== 'Escape' && e.code !== 'F8') return false;
    this.close();
    return true;
  }
}
