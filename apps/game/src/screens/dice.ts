/**
 * A table of Three Bones over the scene of the place (backlog N5; game/town/dice-table.ts): the stakes,
 * the wanderer's dice and the moves, and what is said at the table. Keys: the stakes by 1 to 3 (and
 * Enter for the last one played), the moves by their letters (H hold, R raise, L trust to luck,
 * P palm a die, C call a cheat out, A answer a raise, F fold, N another round), Esc to leave.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import { DiceTable, MOVE_KEYS, type TableMove } from '../game/town/dice-table';
import type { PlaySession } from '../game/session';
import type { SiteInfo, SitePlace } from '../worker/protocol';
import DiceView from './views/DiceView.vue';

export class DiceScreen extends Screen {
  readonly view = DiceView;
  popup = true;
  readonly state = reactive({ version: 0 });
  readonly table: DiceTable;
  /** The stake played last (Enter plays it again). */
  last = 0;

  constructor(readonly session: PlaySession, site: SiteInfo, place: SitePlace, private readonly onClose: () => void = () => {}) {
    super();
    this.table = new DiceTable(session, site, place);
  }

  private changed(): void {
    this.state.version++;
    this.session.redraw();
  }

  /** Puts in a stake and throws. */
  stake(n: number): void {
    if (this.table.play(n)) {
      this.last = n;
      this.changed();
    }
  }

  /** A move at the table (leaving closes the screen). */
  move(id: TableMove): void {
    if (!this.table.move(id)) return;
    this.changed();
    if (id === 'leave') this.close();
  }

  close(): void {
    super.close();
    this.onClose();
  }

  key(e: KeyboardEvent): boolean {
    const t = this.table;
    if (e.code === 'Escape') {
      if (t.phase === 'over' || t.phase === 'stake' || t.phase === 'show') {
        if (t.phase !== 'over') t.move('leave');
        this.close();
      }
      return true;
    }
    if (t.phase === 'stake' || t.phase === 'show') {
      const n = /^Digit([1-3])$/.exec(e.code)?.[1];
      if (n) {
        const s = t.stakes()[Number(n) - 1];
        if (s) this.stake(s);
        return true;
      }
      if (e.code === 'Enter' && this.last) {
        this.stake(this.last);
        return true;
      }
    }
    const k = /^Key([A-Z])$/.exec(e.code)?.[1]?.toLowerCase();
    const m = k ? (Object.entries(MOVE_KEYS) as [TableMove, string][]).find(([, v]) => v === k)?.[0] : undefined;
    if (m) {
      this.move(m);
      return true;
    }
    return false;
  }
}
