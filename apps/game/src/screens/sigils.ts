/**
 * The sigils window (from the cast window; docs/design/magic.md, Stage M7; game/magic/sigils.ts): the
 * names the wanderer knows, whether the true name is known where it is hidden, each name's figure,
 * drawing a sigil of one (an hour), and the sigils carried.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import { background } from '../app/errors';
import { CULTURES } from '@worldforge/core/names/cultures';
import { hidesNames, sigilArt, sigilPoints, type SigilArt } from '../rules/sigils';
import type { PlayScreen } from './play';
import SigilsView from './views/SigilsView.vue';

/** A name as a row of the window. */
export interface SigilRow {
  id: string;
  given: string;
  name: string;
  people: string;
  note: string;
  points: [number, number][];
  art: SigilArt;
  why: string | null;
}

export class SigilsScreen extends Screen {
  readonly view = SigilsView;
  popup = true;
  readonly state = reactive({ message: '', version: 0 });

  constructor(readonly play: PlayScreen) {
    super();
  }

  enter(): void {
    const a = this.play.player;
    if (a) this.whileOpen(a.watch(() => this.state.version++));
  }

  rows(): SigilRow[] {
    void this.state.version;
    const sg = this.play.session.sigils;
    return [...sg.names.values()].sort((a, b) => a.given.localeCompare(b.given)).map((n) => {
      const d = sg.drawnName(n);
      const people = CULTURES[n.culture ?? -1]?.name ?? 'unknown';
      const note = !hidesNames(n.culture) ? 'the name they go by is their true name' : n.trueName ? `their true name is ${n.trueName}` : 'their people keep a hidden true name, which you do not know';
      return { id: n.id, given: n.given, name: d.name, people, note, points: sigilPoints(`${people}`, d.name), art: sigilArt(`${people}`, d.name), why: sg.whyNotDraw(n) };
    });
  }

  carried(): string[] {
    void this.state.version;
    return this.play.session.sigils.carried().map((it) => it.name ?? 'sigil');
  }

  /** Draws a sigil (the window closes while it is drawn). */
  draw(id: string): void {
    const s = this.play.session;
    this.close();
    background(s.sigils.draw(id).then(() => s.redraw()), 'drawing a sigil');
  }

  key(e: KeyboardEvent): boolean {
    if (e.code !== 'Escape') return false;
    this.close();
    return true;
  }
}
