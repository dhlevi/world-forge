/**
 * What can be built at a spot of the homestead, or made for a house there (docs/design/homestead.md, H3):
 * each with its materials, its work, and why it cannot be done here. Choosing one goes to it
 * (game/home/homestead.ts, game/home/home-pieces.ts). And the homestead's own list: what is built and planned,
 * and giving up a plan or the whole of it.
 */
import { Screen } from '../engine/screens';
import { background } from '../app/errors';
import type { BuildPlan } from '../game/home/homestead';
import type { CommonId } from '../rules/home-world';
import type { PlayScreen } from './play';
import HomesteadView from './views/HomesteadView.vue';

type Offer = ReturnType<PlayScreen['session']['homesteads']['offers']>[number];

export class HomesteadScreen extends Screen {
  readonly view = HomesteadView;
  popup = true;

  constructor(readonly play: PlayScreen, readonly x: number, readonly y: number, readonly what: 'build' | 'furnish' | 'manage') {
    super();
  }

  offers(): Offer[] {
    const h = this.play.session.homesteads;
    return this.what === 'build' ? h.offers(this.x, this.y) : h.pieces.offers(this.x, this.y);
  }

  /** Goes to it: at the spot asked about, or (a building with no room there) the nearest place it fits. */
  choose(id: string, at?: { x: number; y: number }): void {
    this.close();
    background(this.play.session.field.act(id, at?.x ?? this.x, at?.y ?? this.y), 'the homestead');
  }

  /** The homestead itself (`manage`): its buildings and plans, and giving one up, or all of it. */
  get home() {
    return this.play.session.homesteads.at(this.x, this.y);
  }
  overview() {
    return this.home ? this.play.session.homesteads.overview(this.home) : [];
  }
  standing() {
    return this.home ? this.play.session.homesteads.standing(this.home) : null;
  }
  /** Its hamlet, if there is one: what it has in common, and its box. */
  hamlet() {
    return this.home ? this.play.session.hamlet.view(this.home) : null;
  }
  common(id: CommonId | 'box'): void {
    const s = this.play.session, h = this.home;
    if (!h) return;
    const text = id === 'box' ? s.hamlet.empty(h) : s.hamlet.order(h, id, this.x, this.y);
    this.close();
    s.say(text);
    s.redraw();
  }
  whyNoGiveUp(): string | null {
    return this.home ? this.play.session.homesteads.whyNoGiveUp(this.home) : null;
  }
  giveUp(what: 'home' | BuildPlan): void {
    const s = this.play.session, h = this.home;
    if (what === 'home' && !h) return;
    const text = what === 'home' ? s.homesteads.giveUp(h!) : s.homesteads.giveUpPlan(what);
    this.close();
    s.say(text);
    s.redraw();
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape') this.close();
    return true;
  }
}
