/**
 * What can be built at a spot of the homestead, or made for a house there (docs/design/homestead.md, H3):
 * each with its materials, its work, and why it cannot be done here. Choosing one goes to it
 * (game/homestead.ts, game/home-pieces.ts).
 */
import { Screen } from '../engine/screens';
import { background } from '../app/errors';
import type { PlayScreen } from './play';
import HomesteadView from './views/HomesteadView.vue';

export class HomesteadScreen extends Screen {
  readonly view = HomesteadView;
  popup = true;

  constructor(readonly play: PlayScreen, readonly x: number, readonly y: number, readonly what: 'build' | 'furnish') {
    super();
  }

  offers() {
    const h = this.play.session.homesteads;
    return this.what === 'build' ? h.offers(this.x, this.y) : h.pieces.offers(this.x, this.y);
  }

  choose(id: string): void {
    this.close();
    background(this.play.session.field.act(id, this.x, this.y), 'the homestead');
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape') this.close();
    return true;
  }
}
