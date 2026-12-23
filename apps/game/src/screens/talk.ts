/**
 * Talking with someone (from play, 27 November 2026; game/town/conversation.ts): their portrait and
 * how they regard the wanderer, what has been said, and what can be asked or tried; a seller's
 * wares open over it.
 *
 * The questions are shown first; the social skills and coin are a second list ("Try another way",
 * Tab), so the list stays short. Each shown option has a key: 1 to 9, then 0, then the letters
 * (from play, 28 November 2026: with ten or more options, the last could not be reached by key).
 */
import { VoyageScreen } from './voyage';
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import { shownOptions, type Conversation, type ShownOption } from '../game/town/conversation';
import { residentCard } from '../game/town/person-card';
import type { PlayScreen } from './play';
import { ShopScreen } from './shop';
import TalkView from './views/TalkView.vue';

export class TalkScreen extends Screen {
  readonly view = TalkView;
  popup = true;
  readonly state = reactive({ version: 0, ways: false });

  constructor(readonly play: PlayScreen, readonly talk: Conversation) {
    super();
  }

  /** The talk done, however it was closed: they go on about their day. */
  leave(): void {
    this.talk.end();
  }

  get card() {
    void this.state.version;
    return residentCard(this.talk.r, this.play.session.people, this.play.now());
  }

  /** The options shown now (the questions, or the other ways), each with its key. */
  get shown(): ShownOption[] {
    void this.state.version;
    return shownOptions(this.talk.options(), this.state.ways, this.talk.over);
  }

  ask(id: string): void {
    if (id === '@ways' || id === '@back') {
      this.state.ways = id === '@ways';
      this.state.version++;
      return;
    }
    const r = this.talk.ask(id);
    this.state.ways = false;
    this.state.version++;
    this.play.session.game.updateHud();
    this.play.session.redraw();
    if (r?.open === 'shop' && r.place) this.manager?.push(new ShopScreen(this.play, r.place, this.play.session.townMake(), r.keeper));
    if (r?.open === 'mercy') {
      const who = this.talk.r;
      this.close();
      this.play.session.host.mercy?.(who);
      return;
    }
    if (r?.open === 'deep') {
      // Across the water: the map of the deep, to say where (its crossing chosen at the landing).
      this.close();
      this.play.session.deep.open();
      return;
    }
    if (r?.open === 'voyage' && r.port) {
      // The passages from the port's docks (screens/voyage.ts), asked of the seafolk.
      this.manager?.push(new VoyageScreen(this.play, r.port));
      return;
    }
    if (r?.open === 'brewing') {
      this.close();
      this.play.showBrewing();
      return;
    }
    if (r?.open === 'crafting') {
      this.close();
      this.play.showCrafting();
      return;
    }
    if (r?.open === 'scene') {
      this.close();
      this.play.openPlaceScene();
      return;
    }
    if (id === 'bye') this.close();
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape') {
      this.ask(this.state.ways ? '@back' : 'bye');
      return true;
    }
    if (e.code === 'Tab') {
      this.ask(this.state.ways ? '@back' : '@ways');
      return true;
    }
    // A key picks the option shown with it.
    const k = /^Digit([0-9])$/.exec(e.code)?.[1] ?? /^Key([A-Z])$/.exec(e.code)?.[1]?.toLowerCase();
    if (k) {
      const o = this.shown.find((x) => x.key === k);
      if (o && !o.why) this.ask(o.id);
    }
    return true;
  }
}
