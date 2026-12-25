/**
 * What the skill menu's kinds of work share (game/field/woodcraft.ts, game/field/trapping.ts): the things
 * carried, counted, used up and stowed, and the time the work takes.
 */
import { sharedWork } from '../../rules/party-keep';
import { Inventory } from '../../actors/items/inventory';
import type { Item } from '../../actors/items/item';
import type { PlaySession } from '../session';

export abstract class FieldWork {
  constructor(protected readonly s: PlaySession) {}

  protected get g() {
    return this.s.game;
  }

  protected get inv(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }

  /** The object on a tile, by name (on the ground). */
  protected objName(x: number, y: number): string {
    return this.g.map.objectName(x, y, null);
  }

  /** The object on a tile of a floor (null: the ground), by name. */
  protected objOn(x: number, y: number, z: number | null): string {
    return this.g.map.objectName(x, y, z);
  }

  /** Says why a kind of work cannot be done here, if it cannot: then it is not done. */
  protected refused(list: readonly { id: string; why?: string | null }[], id: string): boolean {
    const why = list.find((t) => t.id === id)?.why;
    if (why) this.s.say(why);
    return !!why;
  }

  /** Counts the items of a kind carried. */
  protected count(def: string): number {
    return (this.inv?.d.items ?? []).filter((i) => i.def === def).reduce((n, i) => n + i.qty, 0);
  }

  /** Uses up so many of a kind carried. */
  protected use(def: string, n: number): void {
    const inv = this.inv;
    if (!inv) return;
    for (const it of [...inv.d.items]) {
      if (n <= 0) break;
      if (it.def !== def) continue;
      const take = Math.min(n, it.qty);
      n -= take;
      if (take >= it.qty) inv.drop(it.uid);
      else it.qty -= take;
    }
    this.s.player?.changed();
  }

  /** Puts things in the pack, and what will not go on the ground at the wanderer's feet. Returns what was left. */
  protected stow(items: Item[]): Item[] {
    const inv = this.inv, left: Item[] = [];
    for (const it of items) if (!inv || inv.stow(it)) left.push(it);
    if (left.length) this.g.ground.put(this.g.px, this.g.py, left);
    this.s.player?.changed();
    return left;
  }

  /** Work that the company beside the wanderer shares (digging, felling, mining: rules/party-keep.ts). */
  protected shared = false;

  /**
   * Time spent at work, a minute at a time with the world going on (game/field/fieldcraft.ts, `work`):
   * whether it was done, or stopped by the player or by danger (and with a `key`, kept to go on with).
   */
  protected async spend(seconds: number, label = 'Working', key?: string): Promise<boolean> {
    if (this.shared) seconds = Math.max(30, Math.round(seconds / sharedWork(this.s.company.keep.hands())));
    return (await this.s.field.work(seconds, label, { key })).done;
  }
}
