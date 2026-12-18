/**
 * The games at an arena over the scene of its school (D4: game/below/arena.ts): today's card, the odds and
 * the bets, the bouts watched one by one, and the board of its gladiators. Keys: A and B choose a
 * side of the next bout, 1 to 3 stake on it, W watches it, Esc leaves.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import type { PlaySession } from '../game/session';
import { STAKES } from '../game/below/arena';
import type { SiteInfo } from '../worker/protocol';
import ArenaView from './views/ArenaView.vue';


export class ArenaScreen extends Screen {
  readonly view = ArenaView;
  popup = true;
  readonly state = reactive({ version: 0, side: 'a' as 'a' | 'b', lines: [] as string[] });

  constructor(readonly session: PlaySession, readonly site: SiteInfo, private readonly onClose: () => void = () => {}) {
    super();
  }

  private changed(): void {
    this.state.version++;
    this.session.redraw();
  }

  private say(...lines: string[]): void {
    this.state.lines.push(...lines);
    if (this.state.lines.length > 40) this.state.lines.splice(0, this.state.lines.length - 40);
  }

  side(s: 'a' | 'b'): void {
    this.state.side = s;
    this.changed();
  }

  /** Stakes on the chosen side of the next bout. */
  stake(n: number): void {
    const a = this.session.arenas, i = a.nextBout(this.site);
    if (i < 0) return;
    const why = a.bet(this.site, i, this.state.side, n);
    const b = a.card(this.site)[i];
    this.say(why ?? `You stake ${n} copper on ${a.sideName(this.site, this.state.side === 'a' ? b.a : b.b)}.`);
    this.changed();
  }

  /** Watches the next bout. */
  watch(): void {
    for (const l of this.session.arenas.watch(this.site)) {
      this.say(l);
      this.session.say(l);
    }
    this.changed();
  }

  close(): void {
    super.close();
    this.onClose();
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape') {
      this.close();
      return true;
    }
    if (e.code === 'KeyA' || e.code === 'KeyB') {
      this.side(e.code === 'KeyA' ? 'a' : 'b');
      return true;
    }
    if (e.code === 'KeyW') {
      this.watch();
      return true;
    }
    const n = /^Digit([1-3])$/.exec(e.code)?.[1];
    if (n) {
      this.stake(STAKES[Number(n) - 1]);
      return true;
    }
    return false;
  }
}
