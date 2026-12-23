/**
 * A voyage by sea (docs/design/water.md, W4; game/water/voyages.ts): at a port's docks, the passages to
 * be had (a ferry or a ship to each port on its lanes, on deck, in a cabin, or as crew); then the
 * days at sea one after another, what happens on them answered; and ashore at the other port, its
 * city view opened at the docks.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import type { PlayScreen } from './play';
import type { Passage, SeaEvent, VoyageClass } from '../game/water/voyages';
import VoyageView from './views/VoyageView.vue';
import { moneyWords } from '../game/quests/words';

export class VoyageScreen extends Screen {
  readonly view = VoyageView;
  popup = true;
  readonly state = reactive({ rev: 0, message: '', log: [] as string[], event: null as SeaEvent | null, landed: false });

  /** From the docks of this port (none: a voyage under way, taken up again from a save); `market`: a caravan from its market (E6). */
  constructor(readonly play: PlayScreen, readonly fromId: string | null = null, readonly market = false) {
    super();
    // At sea, kept to a corner, so that the ship is seen on the travel map as she sails.
    this.docked = !fromId && this.play.session.voyages.active;
  }

  get voyages() {
    return this.play.session.voyages;
  }

  /** Whether a day is being sailed now (its hours going by). */
  get busy(): boolean {
    void this.state.rev;
    return this.sailing;
  }

  get atSea(): boolean {
    void this.state.rev;
    return this.voyages.active;
  }

  passages(): Passage[] {
    void this.state.rev;
    return this.fromId ? (this.market ? this.voyages.caravans(this.fromId) : this.voyages.allPassages(this.fromId)) : [];
  }

  /** By land (a caravan): the passages from a market, or a caravan under way. */
  get byLand(): boolean {
    void this.state.rev;
    return this.market || this.voyages.v?.kind === 'caravan';
  }

  /** A cargo of one's own (game/economy/cargo.ts): a lot bought or sold here. */
  buyLot(k: number): void {
    if (!this.fromId) return;
    this.state.message = this.play.session.cargo.buy(this.fromId, k) ?? '';
    this.state.rev++;
  }

  sellLot(k: number): void {
    if (!this.fromId) return;
    const r = this.play.session.cargo.sell(this.fromId, k);
    this.state.message = 'why' in r ? r.why : `Sold for ${moneyWords(r.got)}.`;
    this.state.rev++;
  }

  /** Whether the sea lanes are still being asked after (the markets not yet known, or the courses not yet charted). */
  asking(): boolean {
    void this.state.rev;
    return !this.voyages.ready() || (!!this.fromId && !(this.market ? this.voyages.roadsCharted(this.fromId) : this.voyages.charted(this.fromId)));
  }

  /** The courses of the lanes charted (their true lengths), once the markets are known. */
  private charting = false;
  private chart(): void {
    if (!this.fromId || this.charting || !this.voyages.ready()) return;
    this.charting = true;
    void (this.market ? this.voyages.chartRoads(this.fromId) : this.voyages.chart(this.fromId)).finally(() => this.state.rev++);
  }

  private poll = 0;

  enter(): void {
    // The markets asked of the worker, if not yet: looked for again till they come.
    if (!this.voyages.ready()) {
      this.poll = window.setInterval(() => {
        if (!this.voyages.ready()) return;
        window.clearInterval(this.poll);
        this.chart();
        this.state.rev++;
      }, 200);
      this.whileOpen(() => window.clearInterval(this.poll));
    } else this.chart();
    const v = this.voyages.v;
    if (v) {
      this.state.event = v.event ?? null;
      if (!v.event && (v.done >= v.hours || v.leaveAt)) this.state.landed = true;
      this.state.log = [`Aboard for ${v.toName}.`];
    }
  }

  book(p: Passage, cls: VoyageClass): void {
    if (!this.fromId) return;
    const why = this.voyages.book(this.fromId, p, cls);
    if (why) {
      this.state.message = why;
      this.state.rev++;
      return;
    }
    // Out to sea: the town's windows put away, the travel map beneath, this window to a corner of it.
    this.docked = true;
    const m = this.manager;
    if (m) for (const sc of [...m.stack]) if (sc !== this && sc !== this.play) m.remove(sc);
    this.state.message = '';
    this.state.log = [`Cast off for ${p.toName}.`];
    this.state.rev++;
  }

  /** Hours sailed a frame apart, so that the ship is seen to move on the travel map (ms). */
  static readonly HOUR_MS = 70;
  private sailing = false;

  /** Whether the wanderer is up on deck (game/water/deck.ts), this window over it; and whether there is a deck to go to now. */
  get onDeck(): boolean {
    void this.state.rev;
    return this.play.session.deck.on;
  }
  get hasDeck(): boolean {
    void this.state.rev;
    return !this.play.session.deck.whyNot();
  }
  /** Up on deck, or back to it. */
  async deck(): Promise<void> {
    if (this.sailing || this.state.event) return;
    const d = this.play.session.deck;
    if (d.on || (await d.enter())) this.close();
  }

  /** The next day at sea: its hours sailed one by one, the ship moving along the lane, then what came of it. */
  async sailOn(): Promise<void> {
    if (this.state.event || this.state.landed || this.sailing || this.voyages.v?.battle) return;
    // (Off the deck, if on it: the days go by faster from below.)
    if (this.onDeck && this.play.session.deck.leave(true)) return;
    this.sailing = true;
    this.state.rev++;
    try {
      while (this.voyages.hoursLeftToday() > 0 && !this.play.session.state.dead && this.manager) {
        this.voyages.sailHour();
        await new Promise((res) => setTimeout(res, VoyageScreen.HOUR_MS));
      }
    } finally {
      this.sailing = false;
    }
    const r = this.voyages.endDay();
    if (r.text) this.state.log.push(r.text);
    if (r.event) {
      this.state.event = r.event;
      this.state.log.push(r.event.text);
    }
    if (r.landed) this.state.landed = true;
    else if (!r.event && this.voyages.v && this.voyages.v.done >= this.voyages.v.hours) this.state.landed = true;
    if (this.play.session.state.dead) this.close();
    this.state.rev++;
  }

  answer(id: string): void {
    const out = this.voyages.answer(id);
    if (out) this.state.log.push(out);
    this.state.event = null;
    const v = this.voyages.v;
    // A caravan attacked, stood and fought: the window put away, the fight laid out on the local map
    // (game/economy/caravan-fight.ts); it comes back when the caravan rolls on.
    if (v?.battle && !v.battle.laid) {
      this.close();
      void this.play.session.caravanFight.begin();
      return;
    }
    // Pirates stood up to: fought on deck (game/water/boarding.ts).
    if (v?.board && !v.board.laid) {
      this.close();
      void this.play.session.deck.board();
      return;
    }
    // A guard who ran: the caravan gone on without them.
    if (!v) {
      this.close();
      return;
    }
    // (Gone ashore at a port on the way, or come in.)
    if (v && (v.leaveAt || v.done >= v.hours)) this.state.landed = true;
    this.state.rev++;
  }

  /** Ashore: the voyage over, and the port's city view opened at its docks (a caravan's town at its market). */
  async ashore(): Promise<void> {
    const land = this.voyages.v?.kind === 'caravan';
    if (this.onDeck && this.play.session.deck.leave(true)) return;
    const port = this.voyages.land();
    this.close();
    if (!port) return;
    const play = this.play, r = await play.app.worker.site(port.id, { lon: port.lon, lat: port.lat });
    const dock = r.site?.places.find((p) => p.kind === (land ? 'market' : 'dock'));
    const at = dock ? { lon: dock.lon, lat: dock.lat } : { lon: port.lon, lat: port.lat };
    play.toLocalAt(at.lon, at.lat);
    await play.openCity(port.id, at, true);
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape' && !this.atSea) this.close();
    else if ((e.code === 'Escape' && this.onDeck && !this.state.landed) || (e.code === 'KeyG' && this.atSea && this.hasDeck)) void this.deck();
    else if ((e.code === 'Enter' || e.code === 'Space') && this.atSea) {
      if (this.state.landed) void this.ashore();
      else void this.sailOn();
    } else if (/^Digit[1-4]$/.test(e.code) && this.state.event) {
      const o = this.state.event.options[Number(e.code.slice(5)) - 1];
      if (o) this.answer(o.id);
    } else return true;
    return true;
  }
}
