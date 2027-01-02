/**
 * Handing it on (docs/design/heirs.md, run 2; game/story/heirs.ts): who follows, what they have of it, and when; the years between, going by; and the
 * new life begun. From the family's window, for one who retires, or from the window that says that the wanderer is dead.
 */
import { reactive } from 'vue';
import { background } from '../app/errors';
import { Identity } from '../actors/components';
import { Screen } from '../engine/screens';
import { before, succeed, years, type Before } from '../game/story/heirs';
import { WAITS } from '../rules/heirs';
import type { Section } from '../game/war/warband';
import type { PlayScreen } from './play';
import HeirView from './views/HeirView.vue';

export class HeirScreen extends Screen {
  readonly view = HeirView;
  popup = true;
  readonly state = reactive({ step: 'ask' as 'ask' | 'years' | 'done' | 'begun', wait: 0, done: 0, of: 0, lines: [] as string[], died: false });
  private was: Before | null = null;
  private diedAt: number | undefined;
  /** Who it is: settled as the window opens, so that it is not somebody else by the end of it. */
  readonly who;

  constructor(readonly play: PlayScreen, readonly dead = false) {
    super();
    this.who = play.session.kin.heir();
  }
  get name(): string {
    return this.play.session.player?.get(Identity)?.d.given ?? 'The wanderer';
  }
  /** What passes to them, in words. */
  get section(): Section | null {
    return this.play.session.kin.handing();
  }
  /** The years that go by first: till they are of age, and as many more as the wanderer would wait. */
  get years(): number {
    return this.who ? this.play.session.kin.short(this.who.c) + this.state.wait : 0;
  }
  readonly waits = WAITS;
  age(): number {
    return this.who ? this.play.session.children.age(this.who.c) : 0;
  }
  cancel(): void {
    if (this.state.step === 'ask') this.close();
  }
  go(): void {
    if (this.state.step === 'ask' && this.who) background(this.passes(), 'the years between');
  }
  private async passes(): Promise<void> {
    const s = this.play.session, st = this.state, n = this.years;
    // (As it was, kept: if this is left in the middle, it has not happened.)
    if (!this.dead) await s.save(true);
    this.was = before(s);
    Object.assign(st, { step: 'years', of: n, done: 0 });
    // (From here on this game is not saved: it is the other's that will be.)
    s.state.saving = true;
    if (this.dead) s.children.orphaned();
    const r = n ? await years(s, n, (done, line) => {
      st.done = done;
      if (line) st.lines.push(line);
    }) : { lines: [] as string[] };
    st.lines = r.lines;
    this.diedAt = 'died' in r ? r.died : undefined;
    st.died = this.diedAt !== undefined;
    st.step = 'done';
    if (!n) this.begin();
  }
  /** Taken up by the other. */
  begin(): void {
    if (this.state.step !== 'done' || !this.who || !this.was) return;
    this.state.step = 'begun';
    const save = succeed(this.play.session, this.who.c, { how: this.dead ? 'died' : 'retired', was: this.was, years: this.state.lines, died: this.diedAt }), app = this.play.app;
    this.close();
    background(app.takeUp(save), 'the new life');
  }
  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape') this.cancel();
    else if (e.code === 'Enter' && this.state.step === 'done') this.begin();
    return true;
  }
}
