/** The wanderer's family (docs/design/heirs.md; game/home/children.ts): children, who minds them, what is to be settled, and staying at home. From a homestead's window, or in talk with one of them. */
import type { Section } from '../game/war/warband';
import { WarbandScreen } from './warband';

export class FamilyScreen extends WarbandScreen {
  override readonly title = 'The family';
  override get sections(): Section[] {
    void this.state.rev;
    return this.play.session.children.sections();
  }
  /** Handing it on has a window of its own (screens/heir.ts), in this one's place. */
  override act(id: string, sure = false): void {
    if (id !== 'ch:retire|go') return super.act(id, sure);
    this.close();
    this.play.session.host.heir?.();
  }
  protected override does(id: string): string {
    return this.play.session.children.act(id);
  }
}
