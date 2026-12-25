/** The wanderer called back from the dead (game/party/party-fate.ts): what became of the company, and what it cost. */
import { Screen } from '../engine/screens';
import FateView from './views/FateView.vue';

export class FateScreen extends Screen {
  readonly view = FateView;
  popup = true;

  constructor(readonly story: string[]) {
    super();
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape' || e.code === 'Enter') this.close();
    return true;
  }
}
