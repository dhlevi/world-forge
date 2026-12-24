/**
 * A voyage by sea (docs/design/water.md, W4; game/water/voyages.ts): at a port's docks, the passages to
 * be had (a ferry or a ship to each port on its lanes, on deck, in a cabin, or as crew); then the
 * days at sea one after another, what happens on them answered; and ashore at the other port, its
 * city view opened at the docks.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import { CrewScreen } from './crew';
import type { PlayScreen } from './play';
import type { Passage, SeaEvent, VoyageClass } from '../game/water/voyages';
import type { Course, Dest } from '../game/water/ships';
import VoyageView from './views/VoyageView.vue';
import { moneyWords } from '../game/quests/words';

export class VoyageScreen extends Screen {
  readonly view = VoyageView;
  popup = true;
  readonly state = reactive({ rev: 0, message: '', log: [] as string[], event: null as SeaEvent | null, landed: false, places: [] as Dest[], course: null as Course | null });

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

  sellLot(k: number, hot = false): void {
    if (!this.fromId) return;
    const r = this.play.session.cargo.sell(this.fromId, k, hot);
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
      if (!v.own && !v.event && (v.done >= v.hours || v.leaveAt)) this.state.landed = true;
      this.state.log = [v.lying ? `She lies ${this.play.session.ships.port() ? 'at' : 'at anchor by'} ${v.toName}.` : `Aboard for ${v.toName}.`];
      this.look();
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

  /** A ship of one's own, and whether she lies waiting to be told where to go (game/water/ships.ts). */
  get own() {
    void this.state.rev;
    return this.play.session.ships.aboard();
  }
  get lying(): boolean {
    void this.state.rev;
    return !!this.voyages.v?.lying;
  }
  /** Where she might go: asked for as she comes to lie; and the course plotted to one of them. */
  private looked = '';
  look(): void {
    const v = this.voyages.v, key = v?.lying ? `${v.own}@${v.a.join()}` : '';
    if (!key || key === this.looked) return;
    this.looked = key;
    void this.play.session.ships.places().then((l) => (this.state.places = l));
  }
  async plot(to: Dest): Promise<void> {
    this.state.course = null;
    this.state.message = `You bend over the chart, and lay off a course for ${to.name}...`;
    const c = await this.play.session.ships.plot(to);
    this.state.course = typeof c === 'string' ? null : c;
    this.state.message = typeof c === 'string' ? c : '';
    this.state.rev++;
  }
  /** Her crew and stores (screens/crew.ts): a course laid is reckoned again after, since they change her way. */
  crew(): void {
    if (!this.own || this.sailing || this.state.event) return;
    this.manager?.push(new CrewScreen(this.play, this.own, () => {
      this.state.rev++;
      if (this.state.course) void this.plot(this.state.course.to);
    }));
  }
  sail(): void {
    const c = this.state.course, why = c ? this.play.session.ships.sail(c) : 'No course is laid.';
    this.state.message = why ?? '';
    if (!why) {
      this.state.course = null;
      this.state.log.push(`Anchor up, for ${c!.to.name}.`);
    }
    this.state.rev++;
  }
  /** Brought to, wherever she is. */
  heave(): void {
    if (this.sailing || this.state.event) return;
    this.play.session.ships.heave();
    this.state.log.push('She lies to.');
    this.look();
    this.state.rev++;
  }
  /** A day at anchor; or one with everyone at the lines (game/water/crew.ts). */
  bide(lines = false): void {
    const ship = this.own;
    this.voyages.bide(24);
    this.state.log.push(lines && ship ? this.play.session.ships.crew.lines(ship) : 'A day goes by at anchor.');
    this.state.event = this.voyages.v?.event ?? null;
    if (this.state.event) this.state.log.push(this.state.event.text);
    this.state.rev++;
  }
  /** Ashore from one's own: at her port's docks, or in the boat to the nearest land. */
  async land(): Promise<void> {
    const s = this.play.session, port = s.ships.port();
    if (this.onDeck && s.deck.leave(true)) return;
    if (port) {
      const m = s.ships.moor();
      this.close();
      if (m) await this.dockAt(m, 'dock');
      return;
    }
    const why = await s.ships.ashore();
    if (why) {
      this.state.message = why;
      this.state.rev++;
    } else this.close();
  }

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
    if (this.state.event || this.state.landed || this.sailing || this.lying || this.voyages.v?.battle) return;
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
    const over = r.landed || (!r.event && !!this.voyages.v && this.voyages.v.done >= this.voyages.v.hours);
    if (over && this.voyages.v?.own) this.arrive();
    else if (over) this.state.landed = true;
    if (this.play.session.state.dead) this.close();
    this.state.rev++;
  }

  /** One's own come to where she was going. */
  private arrive(): void {
    const s = this.play.session;
    s.ships.heave();
    this.state.log.push(s.ships.port() ? `She comes in to ${this.voyages.v!.toName}, and lies at the quay.` : `She comes to anchor by ${this.voyages.v!.toName}.`);
    this.look();
  }

  answer(id: string): void {
    const out = this.voyages.answer(id);
    if (out) this.state.log.push(out);
    const v = this.voyages.v;
    // (Words have failed: it is put to them again. game/water/crew.ts)
    this.state.event = v?.event ?? null;
    const s = this.play.session;
    // Over the rail, to look at a prize; or given up to a ship of war (game/water/piracy.ts).
    if (id === 'sail:look') {
      this.close();
      if (v && !v.board) v.board = s.piracy.alongside();
      if (!v?.board?.laid) void s.deck.board();
      return;
    }
    if (s.piracy.arrested !== null) {
      this.close();
      void s.piracy.carried().then(() => s.redraw());
      return;
    }
    if (this.state.event) {
      this.state.rev++;
      return;
    }
    // Past saving: she goes down (game/water/ships.ts).
    if (this.play.session.ships.sinking) {
      this.close();
      void this.play.session.ships.founder().then(() => this.play.session.redraw());
      return;
    }
    if (v?.own && !v.board && v.done >= v.hours && !v.lying) {
      this.arrive();
      this.state.rev++;
      return;
    }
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
    if (port) await this.dockAt(port, land ? 'market' : 'dock');
  }
  private async dockAt(port: { id: string; lon: number; lat: number }, kind: 'market' | 'dock'): Promise<void> {
    const play = this.play, r = await play.app.worker.site(port.id, { lon: port.lon, lat: port.lat });
    const dock = r.site?.places.find((p) => p.kind === kind);
    const at = dock ? { lon: dock.lon, lat: dock.lat } : { lon: port.lon, lat: port.lat };
    play.toLocalAt(at.lon, at.lat);
    await play.openCity(port.id, at, true);
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape' && !this.atSea) this.close();
    else if ((e.code === 'Escape' && this.onDeck && !this.state.landed) || (e.code === 'KeyG' && this.atSea && this.hasDeck)) void this.deck();
    else if (e.code === 'KeyC' && this.own) this.crew();
    else if ((e.code === 'Enter' || e.code === 'Space') && this.atSea) {
      if (this.state.landed) void this.ashore();
      else if (this.lying) this.sail();
      else void this.sailOn();
    } else if (/^Digit[1-9]$/.test(e.code) && this.state.event) {
      const o = this.state.event.options[Number(e.code.slice(5)) - 1];
      if (o) this.answer(o.id);
    } else return true;
    return true;
  }
}
