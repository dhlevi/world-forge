/** A screen drawn again after each change to the wanderer (their goods, skills, purse). */
import type { Actor } from '../actors/actor';
import { Screen } from '../engine/screens';

export abstract class FollowingScreen extends Screen {
  abstract readonly state: { version: number };
  /** Who is followed (none: nothing is). */
  protected abstract followed(): Actor | null | undefined;

  enter(): void {
    const a = this.followed();
    if (a) this.whileOpen(a.watch(() => this.state.version++));
  }
}
