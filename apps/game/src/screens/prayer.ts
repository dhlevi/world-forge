/**
 * The prayer window (Shift+P, or a temple's "Call on the gods"; docs/design/religion.md, R1 and R2;
 * game/faith/devotion.ts): the wanderer's faith, their piety, their patron among its gods and saints, a
 * prayer to keep the faith, and the calls they may make, each with its chance and cost.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import { background } from '../app/errors';
import type { PlayScreen } from './play';
import PrayerView from './views/PrayerView.vue';

export class PrayerScreen extends Screen {
  readonly view = PrayerView;
  popup = true;
  readonly state = reactive({ message: '', version: 0, loading: true });

  constructor(readonly play: PlayScreen, readonly temple: string | null = null) {
    super();
  }

  get dv() {
    return this.play.session.devotion;
  }

  enter(): void {
    this.dv.atTemple = this.temple;
    background(this.dv.load().then(() => {
      this.state.loading = false;
      this.state.version++;
    }), 'faith');
    const a = this.play.session.player;
    if (a) this.whileOpen(a.watch(() => this.state.version++));
  }

  leave(): void {
    this.dv.atTemple = null;
  }

  private done(text: string): void {
    if (!text) return;
    this.state.message = text;
    this.play.say(text);
    this.state.version++;
    this.play.session.redraw();
  }

  pray(): void {
    this.done(this.dv.pray());
  }

  choose(name: string): void {
    this.done(this.dv.choose(name));
  }

  teach(id: string): void {
    this.done(this.dv.teach(id));
  }

  vow(site: string): void {
    this.done(this.dv.vow(site));
  }

  preach(): void {
    this.done(this.dv.preach());
  }

  offer(id: string): void {
    this.done(this.dv.offer(id));
  }

  call(id: string, deity: string): void {
    this.done(this.dv.call(id, deity));
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape' || (e.code === 'KeyP' && e.shiftKey)) this.close();
    else if (e.code === 'Enter') this.pray();
    return true;
  }
}
