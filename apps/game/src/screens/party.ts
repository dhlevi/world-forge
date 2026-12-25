/**
 * The party's window (Shift+O; docs/design/party.md, P1): each companion, how they are, their terms and what is owed,
 * and what can be asked of them; and, at a hall, an inn or a market (HireScreen), those there for hire.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import type { Companion, Recruit } from '../game/party/party';
import { ORDERS, type Order, type Terms } from '../rules/party';
import type { SiteInfo, SitePlace } from '../worker/protocol';
import type { PlayScreen } from './play';
import HireView from './views/HireView.vue';
import PartyView from './views/PartyView.vue';

export class PartyScreen extends Screen {
  readonly view = PartyView;
  popup = true;
  /** `pick`: the one an order goes to (none: all of them); `goods`: whom something is being handed to. */
  readonly state = reactive({ message: '', rev: 0, pick: null as string | null, goods: null as string | null, gear: null as string | null, ask: null as string | null });

  constructor(readonly play: PlayScreen) {
    super();
  }

  /** An order called to all, or to the one picked: and back to the map, to see it done. */
  give(order: Order): void {
    const co = this.play.session.company, one = this.state.pick ? co.of(this.state.pick) : undefined, was = this.play.session.game.time;
    this.state.message = co.fight.give(order, one);
    this.state.rev++;
    if (this.play.session.game.time === was) return;
    this.close();
    this.play.session.game.refresh();
  }

  hand(c: Companion, uid: string): void {
    this.state.message = `${c.p.given}: "${this.play.session.company.handOver(c, uid)}"`;
    if (this.play.session.company.owes(c) <= 0) this.state.goods = null;
    this.state.rev++;
  }

  act(c: Companion, id: string): void {
    this.state.message = `${c.p.given}: "${this.play.session.company.order(c, id)}"`;
    this.state.rev++;
    this.play.session.redraw();
  }

  /** Lends one a thing (`asked`: to be used, though they would sooner have their own); takes it back; gives it for good. */
  gear(c: Companion, what: 'lend' | 'ask' | 'back' | 'give', uid: string): void {
    const g = this.play.session.company.gear;
    this.state.ask = null;
    let text: string;
    if (what === 'back') text = g.takeBack(c, uid);
    else if (what === 'give') text = g.give(c, uid);
    else {
      const r = g.lend(c, uid, what === 'ask');
      text = r.text;
      if (!r.took && what === 'lend') this.state.ask = uid;
    }
    this.state.message = `${c.p.given}: "${text}"`;
    this.state.rev++;
  }

  share(on: boolean): void {
    this.play.session.company.keep.share = on;
    this.state.rev++;
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape' || (e.code === 'KeyO' && e.shiftKey)) this.close();
    else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      const o = (Object.keys(ORDERS) as Order[]).find((k) => ORDERS[k].key === e.key.toLowerCase()), n = Number(e.key), list = this.play.session.company.list;
      if (o) this.give(o);
      else if (n >= 1 && n <= list.length) this.state.pick = this.state.pick === list[n - 1].p.id ? null : list[n - 1].p.id;
      else if (e.key === '0') this.state.pick = null;
    }
    return true;
  }
}

export class HireScreen extends Screen {
  readonly view = HireView;
  popup = true;
  readonly state = reactive({ message: '', rev: 0, ready: false });
  list: Recruit[] = [];

  constructor(readonly play: PlayScreen, readonly site: SiteInfo, readonly place: SitePlace) {
    super();
    void this.look();
  }

  private async look(): Promise<void> {
    this.list = await this.play.session.company.recruits(this.site, this.place);
    this.state.ready = true;
    this.state.rev++;
  }

  hire(x: Recruit, terms: Terms, days: number): void {
    this.state.message = `${x.p.given}: "${this.play.session.company.hire(x, terms, days, { id: this.site.id, name: this.site.name, lon: this.site.lon, lat: this.site.lat, place: this.place.id, placeName: this.place.name })}"`;
    void this.look();
    this.play.session.redraw();
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape') this.close();
    return true;
  }
}
