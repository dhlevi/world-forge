/**
 * The brewing window (docs/design/alchemy.md, Stage A2; game/alchemy/alchemy.ts): two to four ingredients
 * carried, a base (water, spirits or lamp oil), the apparatus at hand, what the brew is known to draw out and
 * the chance, and the brews made before to make again; spirits distilled from wine. Opened from the
 * mortar in the inventory, or by hiring an alchemist's bench. Keys: 1 to 9 pick ingredients, W, S and
 * O the base, Enter brews, Esc closes.
 */
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import { itemName, type Item } from '../actors/items/item';
import type { BrewBase } from '../rules/brewing';
import type { PlayScreen } from './play';
import BrewingView from './views/BrewingView.vue';

export class BrewingScreen extends Screen {
  readonly view = BrewingView;
  popup = true;
  readonly state = reactive({ version: 0, picked: [] as string[], base: 'water' as BrewBase, lines: [] as string[], busy: false });

  constructor(readonly play: PlayScreen) {
    super();
  }

  private get al() {
    return this.play.session.alchemy;
  }

  /** The ingredients carried, each with what is known of it. */
  get ingredients(): { uid: string; name: string; known: string }[] {
    void this.state.version;
    return this.al.brewables().map((i) => ({ uid: i.uid, name: itemName(i), known: this.al.lines(i)[0] ?? '' }));
  }

  /** The ingredients picked (as items). */
  picked(): Item[] {
    const all = this.al.brewables();
    return this.state.picked.map((u) => all.find((i) => i.uid === u)).filter((i): i is Item => !!i);
  }

  toggle(uid: string): void {
    const p = this.state.picked;
    this.state.picked = p.includes(uid) ? p.filter((x) => x !== uid) : p.length < 4 ? [...p, uid] : p;
    this.state.version++;
  }

  base(b: BrewBase): void {
    this.state.base = b;
    this.state.version++;
  }

  /** The apparatus at hand, in words. */
  get apparatus(): string[] {
    void this.state.version;
    const a = this.al.apparatus();
    const q = (f: number | null, heated: boolean) => (f === null ? (heated && !a.fire ? 'no (wants a fire)' : 'no') : f >= 1.3 ? 'masterwork' : f >= 1.15 ? 'fine' : f >= 1 ? 'yes' : 'poor');
    return [
      `${a.bench ? 'At the alchemist\'s bench. ' : ''}Mortar and pestle: ${q(a.mortar, false)}; alembic: ${q(a.alembic, true)}; retort: ${q(a.retort, true)}; calcinator: ${q(a.calcinator, true)}.`,
      `Fire: ${a.fire ? 'yes' : 'no'}; water: ${a.water ? 'yes' : 'no'}.`,
    ];
  }

  /** What the brew is known to draw out, the chance, and why not. */
  get forecast() {
    void this.state.version;
    const items = this.picked();
    return { ...this.al.forecast(items), why: this.al.whyNotBrew(items, this.state.base) };
  }

  /** The brews made before. */
  get brews() {
    void this.state.version;
    return this.al.brews();
  }

  again(i: number): void {
    const b = this.brews[i];
    if (!b?.items) return;
    this.state.picked = b.items.map((x) => x.uid);
    this.state.base = b.base;
    this.state.version++;
  }

  async brew(): Promise<void> {
    if (this.state.busy) return;
    this.state.busy = true;
    const t = await this.al.brew(this.picked(), this.state.base);
    this.state.busy = false;
    this.state.lines.push(t);
    this.play.say(t);
    this.state.picked = this.state.picked.filter((u) => this.al.brewables().some((i) => i.uid === u));
    this.state.version++;
  }

  /** Black powder, fire-pots and grenades (Stage A3; game/alchemy/oils.ts): what each wants, and why not. */
  get makes() {
    void this.state.version;
    return this.play.session.oils.makes();
  }

  async make(id: string): Promise<void> {
    if (this.state.busy) return;
    this.state.busy = true;
    const t = await this.play.session.oils.make(id);
    this.state.busy = false;
    this.state.lines.push(t);
    this.play.say(t);
    this.state.version++;
  }

  async distil(): Promise<void> {
    if (this.state.busy) return;
    this.state.busy = true;
    const t = await this.al.distil();
    this.state.busy = false;
    this.state.lines.push(t);
    this.play.say(t);
    this.state.version++;
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape') {
      this.close();
      return true;
    }
    const n = /^Digit([1-9])$/.exec(e.code)?.[1];
    if (n) {
      const ing = this.ingredients[Number(n) - 1];
      if (ing) this.toggle(ing.uid);
    } else if (e.code === 'KeyW') this.base('water');
    else if (e.code === 'KeyS') this.base('spirits');
    else if (e.code === 'KeyO') this.base('oil');
    else if (e.code === 'Enter') void this.brew();
    return true;
  }
}
