/** The settlement about a homestead (docs/design/settlements.md; game/home/village.ts): how it is with it, what is built, what is to be decided. From the homestead's window. */
import { background } from '../app/errors';
import type { Homestead } from '../game/home/homestead';
import type { Section } from '../game/war/warband';
import type { PlayScreen } from './play';
import { WarbandScreen } from './warband';

export class VillageScreen extends WarbandScreen {
  override readonly title = 'The place, and those who live in it';
  constructor(play: PlayScreen, readonly home: Homestead) {
    super(play);
  }
  override get sections(): Section[] {
    void this.state.rev;
    return this.play.session.village.sections(this.home);
  }
  /** The plan of it is the view that other towns have (screens/city.ts), in this window's place. */
  override act(id: string, sure = false): void {
    if (id !== 'vl:plan') return super.act(id, sure);
    this.close();
    const s = this.play.session;
    background(this.play.openCity(s.village.marketId(this.home)), 'the plan of the place');
  }
  protected override does(id: string): string {
    return this.play.session.village.act(this.home, id);
  }
}
