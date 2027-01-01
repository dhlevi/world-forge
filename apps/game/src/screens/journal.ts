/**
 * The journal (Shift+Q; docs/design/quests.md; game/quests.ts): the work taken up and what is left
 * to do for it, and what has been done, given up or lost, told from the facts kept.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import type { Quest } from '../game/quests';
import type { PlayScreen } from './play';
import JournalView from './views/JournalView.vue';

/** The journal's page of the wanderer's name, among the quests' ids. */
export const NAME = '#name';

export class JournalScreen extends Screen {
  readonly view = JournalView;
  popup = true;
  readonly state = reactive({ version: 0, selected: '' });

  constructor(readonly play: PlayScreen) {
    super();
    this.state.selected = this.inHand[0]?.id ?? this.past[0]?.id ?? '';
  }

  get inHand(): Quest[] {
    void this.state.version;
    return [...this.play.session.quests.active()].sort((a, b) => Number(!!b.featured) - Number(!!a.featured));
  }

  get past(): Quest[] {
    void this.state.version;
    return this.play.session.quests.list.filter((q) => q.state !== 'active' && q.state !== 'offered').reverse();
  }

  get chosen(): Quest | undefined {
    void this.state.version;
    return this.play.session.quests.list.find((q) => q.id === this.state.selected);
  }

  todo(q: Quest): string[] {
    void this.state.version;
    return this.play.session.quests.todo(q);
  }

  leads(q: Quest): { text: string; where: string; found?: string }[] {
    void this.state.version;
    return this.play.session.quests.leads(q);
  }

  tell(q: Quest): string[] {
    return this.play.session.quests.tell(q);
  }

  /** Why the quest cannot be given up (a debt), or null. */
  binding(q: Quest): string | null {
    void this.state.version;
    return this.play.session.quests.bindingOf(q);
  }

  /** Others in the trade: those heard of or met (game/story/rivals.ts). */
  get rivals() {
    void this.state.version;
    return this.play.session.rivals.known();
  }

  /** The great foes at work, as far as is known, and those past (game/story/menaces.ts). */
  get foes() {
    void this.state.version;
    return [...this.play.session.reign.known(), ...this.play.session.crown.known(), ...this.play.session.cataclysm.known(), ...this.play.session.menaces.known(), ...this.play.session.fey.known()];
  }

  /** The wars of the realm the wanderer is in (game/war/campaigns.ts). */
  get wars() {
    void this.state.version;
    const s = this.play.session, gone = s.aftermath.lines();
    return [...s.soldiering.known(), ...s.campaigns.known(), ...(gone.length ? [{ id: 'driven', name: 'Those you know, driven from their homes', who: `${gone.length}`, word: '', lines: gone }] : [])];
  }

  /** The wanderer's own notices, wherever they are up (game/story/contracts.ts). */
  get posted(): { id: string; title: string; line: string }[] {
    void this.state.version;
    const c = this.play.session.contracts;
    return c.at().map((x) => ({ id: x.id, title: x.title, line: c.line(x) }));
  }

  /** Who else is after a quest in hand, if it is open to all (game/story/rivals.ts). */
  race(q: Quest): string | null {
    void this.state.version;
    return this.play.session.rivals.race(q);
  }

  // ---- Your name (docs/design/reputation.md; from review, 10 December 2026) ------------------------

  /** What is known of the ingredients met (docs/design/alchemy.md, Stage A1; game/alchemy/alchemy.ts). */
  get herbs() {
    void this.state.version;
    return this.play.session.alchemy.journal();
  }

  /** The wanderer's reputation by place, each disguise's, where they are wanted, and the deeds told of lately. */
  get name() {
    void this.state.version;
    const s = this.play.session, rep = s.reputation;
    return { own: rep.lines(), personas: rep.personas(), wanted: s.law.wantedIn(), told: rep.toldOf(), onTheWay: rep.store.onTheWay('self'), here: rep.knownWords(), factions: s.factions.lines() };
  }

  /** Answers an invitation to join a faction, or leaves one (game/law/factions.ts). */
  accept(id: string): void {
    const t = this.play.session.factions.accept(id);
    if (t) this.play.say(t);
    this.state.version++;
  }

  decline(id: string): void {
    this.play.session.factions.decline(id);
    this.state.version++;
  }

  leaveFaction(id: string): void {
    const t = this.play.session.factions.leave(id);
    if (t) this.play.say(t);
    this.state.version++;
  }

  giveUp(q: Quest): void {
    const no = this.play.session.quests.giveUp(q);
    this.play.say(no ?? `You give up the work: ${q.title}.`);
    this.state.version++;
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape' || e.code === 'Enter' || (e.code === 'KeyQ' && e.shiftKey)) this.close();
    if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
      const all = [{ id: NAME }, ...this.inHand, ...this.past], i = all.findIndex((q) => q.id === this.state.selected);
      const next = all[Math.max(0, Math.min(all.length - 1, i + (e.code === 'ArrowDown' ? 1 : -1)))];
      if (next) this.state.selected = next.id;
    }
    return true;
  }
}
