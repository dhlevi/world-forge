/**
 * A voyage by sea (docs/design/water.md, W4; game/voyages.ts): at a port's docks, the passages to
 * be had (a ferry or a ship to each port on its lanes, on deck, in a cabin, or as crew); then the
 * days at sea one after another, what happens on them answered; and ashore at the other port, its
 * city view opened at the docks.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import type { PlayScreen } from './play';
import type { Passage, SeaEvent, VoyageClass } from '../game/voyages';
import VoyageView from './views/VoyageView.vue';

export class VoyageScreen extends Screen {
  readonly view = VoyageView;
  popup = true;
  readonly state = reactive({ rev: 0, message: '', log: [] as string[], event: null as SeaEvent | null, landed: false });

  /** From the docks of this port (none: a voyage under way, taken up again from a save). */
  constructor(readonly play: PlayScreen, readonly fromId: string | null = null) {
    super();
  }

  get voyages() {
    return this.play.session.voyages;
  }

  get atSea(): boolean {
    void this.state.rev;
    return this.voyages.active;
  }

  passages(): Passage[] {
    void this.state.rev;
    return this.fromId ? this.voyages.passages(this.fromId) : [];
  }

  /** Whether the sea lanes are still being asked after (the markets not yet known). */
  asking(): boolean {
    void this.state.rev;
    return !this.voyages.ready();
  }

  private poll = 0;

  enter(): void {
    // The markets asked of the worker, if not yet: looked for again till they come.
    if (!this.voyages.ready()) {
      this.poll = window.setInterval(() => {
        if (!this.voyages.ready()) return;
        window.clearInterval(this.poll);
        this.state.rev++;
      }, 200);
      this.whileOpen(() => window.clearInterval(this.poll));
    }
    const v = this.voyages.v;
    if (v) {
      this.state.event = v.event ?? null;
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
    // Out to sea: the town's windows put away, the travel map beneath.
    const m = this.manager;
    if (m) for (const sc of [...m.stack]) if (sc !== this && sc !== this.play) m.remove(sc);
    this.state.message = '';
    this.state.log = [`Cast off for ${p.toName}.`];
    this.state.rev++;
  }

  /** The next day at sea. */
  sailOn(): void {
    if (this.state.event || this.state.landed) return;
    const r = this.voyages.nextDay();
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
    if (v && v.done >= v.hours) this.state.landed = true;
    this.state.rev++;
  }

  /** Ashore: the voyage over, and the port's city view opened at its docks. */
  async ashore(): Promise<void> {
    const port = this.voyages.land();
    this.close();
    if (!port) return;
    const play = this.play, r = await play.app.worker.site(port.id, { lon: port.lon, lat: port.lat });
    const dock = r.site?.places.find((p) => p.kind === 'dock');
    const at = dock ? { lon: dock.lon, lat: dock.lat } : { lon: port.lon, lat: port.lat };
    play.toLocalAt(at.lon, at.lat);
    await play.openCity(port.id, at, true);
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape' && !this.atSea) this.close();
    else if ((e.code === 'Enter' || e.code === 'Space') && this.atSea) {
      if (this.state.landed) void this.ashore();
      else this.sailOn();
    } else if (/^Digit[1-4]$/.test(e.code) && this.state.event) {
      const o = this.state.event.options[Number(e.code.slice(5)) - 1];
      if (o) this.answer(o.id);
    } else return true;
    return true;
  }
}
