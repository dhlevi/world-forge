/**
 * The wanderer's health (actors/health.ts): blood, pain and the capacities, the wounds and what
 * has been done for them, and first aid (game/treatment.ts). Opened with D.
 */
import { fittedOn, unstrap } from '../rules/prosthesis';
import { itemName } from '../actors/items/item';
import { reactive } from 'vue';
import { Screen } from '../engine/screens';
import type { PlayScreen } from './play';
import type { Actor } from '../actors/actor';
import { Health } from '../actors/health';
import { Illness } from '../actors/illness';
import { Inventory } from '../actors/items/inventory';
import { materials, TREATS, TREAT_NAMES, unsuited, type Treat } from '../rules/treatment';
import HealthView from './views/HealthView.vue';

export class HealthScreen extends Screen {
  readonly view = HealthView;
  popup = true;
  /** The last thing done, in words; and a count that changes when anything does (for the view). */
  readonly state = reactive({ message: '', rev: 0 });

  constructor(readonly play: PlayScreen, readonly actor: Actor) {
    super();
  }

  get health(): Health | undefined {
    return this.actor.get(Health);
  }

  /**
   * The treatments that suit a wound, each with what is missing to do it (null: it can be done).
   * Water to clean with may be beside the wanderer, which the session finds when it is tried.
   */
  options(woundId: number): { t: Treat; name: string; missing: string | null }[] {
    const w = this.health?.d.wounds.find((x) => x.id === woundId);
    const inv = this.actor.get(Inventory);
    if (!w || !inv) return [];
    return TREATS.filter((t) => !unsuited(w, t)).map((t) => {
      const m = materials(inv, t, t === 'clean');
      return { t, name: TREAT_NAMES[t], missing: 'missing' in m ? m.missing : null };
    });
  }

  treat(woundId: number, t: Treat): void {
    this.state.message = this.play.session.body.treatWound(woundId, t);
    this.state.rev++;
    if (this.play.session.state.dead) this.close();
  }

  remedy(): void {
    this.state.message = this.play.session.body.takeRemedy();
    this.state.rev++;
  }

  /** The illness in words (its name once a healer has named it), and whether a draught can be brewed for it. */
  illness(): string[] {
    void this.state.rev;
    return this.actor.get(Illness)?.words() ?? [];
  }

  /** Drink, poison and habits (docs/design/alchemy.md). */
  habits(): string[] {
    void this.state.rev;
    return this.play.session.alchemy.bodyLines();
  }

  canBrew(): boolean {
    return !!this.actor.get(Illness)?.cases.length && !!this.actor.get(Inventory)?.d.items.some((i) => i.def === 'herbs');
  }

  /** What is strapped to a stump (backlog C8): a peg leg, a hook. */
  fitted(): { part: string; text: string }[] {
    void this.state.rev;
    return fittedOn(this.actor).map((f) => ({ part: f.part, text: `${itemName(f.item)} on the stump of the ${f.name}` }));
  }

  /** Takes one off, into the pack (or to the ground if there is no room). */
  unstrap(part: string): void {
    const inv = this.actor.get(Inventory);
    if (!inv) return;
    const left = unstrap(this.actor, inv, part);
    const g = this.play.session.game;
    if (left) g.ground.put(g.px, g.py, [left]);
    this.state.message = left ? 'You take it off, and set it on the ground: you have no room to carry it.' : 'You take it off and put it away.';
    this.state.rev++;
  }

  brew(): void {
    this.state.message = this.play.session.body.brewDraught();
    this.state.rev++;
  }

  hasRemedy(): boolean {
    return !!this.actor.get(Inventory)?.d.items.some((i) => i.def === 'potion');
  }

  key(e: KeyboardEvent): boolean {
    if (e.code === 'Escape' || e.code === 'KeyD') this.close();
    else return false;
    return true;
  }
}
