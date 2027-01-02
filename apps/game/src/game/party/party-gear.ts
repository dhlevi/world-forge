/**
 * What the company wears and wields (docs/design/party.md, P3): theirs is theirs. The wanderer can lend them a thing, which
 * they take up if it is better than their own (or, asked, all the same), and take it back; or give it for good. What
 * was lent comes back when they part. Their own, put by for something lent, is kept and put on again after.
 */
import { figureOf } from '../../actors/figure';
import { Inventory } from '../../actors/items/inventory';
import { defOf, itemName, itemValue, type Item } from '../../actors/items/item';
import { LAYERS } from '../../actors/items/defs';
import { armsFactor } from '../../actors/items/stuff';
import { moneyText } from '../../actors/components/index';
import { an, listAnd } from '../../util';
import type { Companion, Party } from './party';
import type { PlaySession } from '../session';

const AMMO = new Set(['arrows', 'bolts']);
const rank = (it: Item) => LAYERS.indexOf(defOf(it).wear?.layer as never);
/** How good a thing is at what it is for: a weapon's worst blow, or what armour turns, over all it covers. */
export function goodAt(it: Item): number {
  const d = defOf(it), cond = 0.5 + (it.condition ?? 100) / 200;
  if (d.wear) return (d.wear.armour ?? 0) * (d.wear.regions?.length ?? 1) * cond * armsFactor(it.stuff);
  if (d.ranged) return d.ranged.sev * cond;
  if (d.melee?.block) return d.melee.block * cond;
  return d.melee ? Math.max(d.melee.cut ?? 0, d.melee.thrust ?? 0, d.melee.bash ?? 0) * cond * armsFactor(it.stuff) : 0;
}
type Slot = 'wear' | 'shield' | 'bow' | 'weapon';
const slotOf = (it: Item): Slot | null => {
  const d = defOf(it);
  return d.wear && !d.wear.jewel ? 'wear' : d.melee?.block ? 'shield' : d.ranged ? 'bow' : d.melee ? 'weapon' : null;
};

export class PartyGear {
  constructor(private readonly s: PlaySession, private readonly party: Party) {}

  private inv(c: Companion): Inventory | undefined {
    return this.party.actor(c.p.id)?.get(Inventory);
  }
  private get mine(): Inventory | undefined {
    return this.s.player?.get(Inventory);
  }

  /** What one wears and wields, and what is lent them. */
  of(c: Companion): { item: Item; name: string; lent: boolean; where: string }[] {
    const inv = this.inv(c);
    if (!inv) return [];
    const shown = inv.d.items.filter((i) => c.lent?.includes(i.uid) || (slotOf(i) && (i.loc?.at === 'hand' || i.loc?.at === 'back' || i.loc?.at === 'belt' || (i.loc?.at === 'worn' && !!defOf(i).wear?.armour))) || AMMO.has(i.def));
    return shown.map((item) => ({ item, name: itemName(item), lent: !!c.lent?.includes(item.uid), where: item.loc?.at === 'worn' ? 'worn' : item.loc?.at === 'hand' ? 'in hand' : 'carried' }));
  }

  /** What the wanderer carries that could be lent: arms, armour, clothes, arrows. */
  toLend(): { item: Item; name: string }[] {
    const inv = this.mine;
    return !inv ? [] : inv.d.items.filter((i) => i.loc?.at !== 'worn' && (slotOf(i) || AMMO.has(i.def)) && !defOf(i).container && !inv.children(i.uid).length).map((item) => ({ item, name: itemName(item) }));
  }

  /** What is out of the wanderer's packs, lent: still the wanderer's (for the company's reckoning). */
  worth(): number {
    return this.party.list.reduce((t, c) => t + (this.inv(c)?.d.items ?? []).filter((i) => c.lent?.includes(i.uid)).reduce((n, i) => n + itemValue(i), 0), 0);
  }

  /** What stands where a thing would go: worn in the same place and layer, or in the hands. */
  private rivals(inv: Inventory, it: Item): Item[] {
    const slot = slotOf(it), d = defOf(it);
    if (slot === 'wear') return inv.worn().filter((w) => w.uid !== it.uid && defOf(w).wear?.layer === d.wear!.layer && (defOf(w).wear?.regions ?? []).some((r) => d.wear!.regions?.includes(r)));
    return inv.d.items.filter((i) => i.uid !== it.uid && i.loc?.at === 'hand' && (slotOf(i) === slot || (slot !== 'shield' && slotOf(i) !== 'shield') || (d.hands === 2 && slot !== 'shield')));
  }

  /**
   * Lends one a thing. They take it up if it is better than what they have there; if it is not, they say so (`asked`: they
   * are asked to all the same, and do, but for one who thinks ill of the wanderer). Returns their answer, and whether it was taken.
   */
  lend(c: Companion, uid: string, asked = false): { text: string; took: boolean } {
    const my = this.mine, inv = this.inv(c), x = this.toLend().find((y) => y.item.uid === uid);
    if (!my || !inv || !x) return { text: 'I do not see it.', took: false };
    const it = x.item, now = this.s.game.time;
    if (AMMO.has(it.def)) {
      my.drop(uid);
      it.loc = undefined;
      const n = it.qty;
      if (inv.stow(it)) {
        my.stow(it);
        return { text: 'I have nowhere to carry them.', took: false };
      }
      this.changed(c);
      return { text: `${n} more. They will not go to waste.`, took: true };
    }
    const rivals = this.rivals(inv, it), had = rivals.reduce((t, r) => t + (slotOf(r) === slotOf(it) ? goodAt(r) : 0), 0);
    if (goodAt(it) <= had && rivals.length) {
      if (!asked) return { text: `I would sooner keep my ${itemName(rivals[0])}.`, took: false };
      if (this.s.people.opinions.of(c.p.id, now) < -10) return { text: 'I will not, and you have no call to ask it.', took: false };
    }
    my.drop(uid);
    it.loc = undefined;
    const why = this.use(c, inv, it);
    if (why) {
      this.refit(c);
      if (my.stow(it)) this.s.game.ground.put(this.s.game.px, this.s.game.py, [it]);
      this.changed(c);
      return { text: `I cannot: ${why.replace(/\byour\b/gi, 'my').replace(/\byou are\b/gi, 'I am').replace(/\byou\b/gi, 'I')}`, took: false };
    }
    c.lent = [...(c.lent ?? []), it.uid];
    this.changed(c);
    return { text: rivals.length && asked ? `As you ask. I will use the ${x.name}, and you shall have it back.` : rivals.length ? `The ${x.name}? Better than what I had. You shall have it back.` : `My thanks for the ${x.name}. You shall have it back.`, took: true };
  }

  /** Puts a thing on, or in hand, what is in its way put by. Returns why not, or null. */
  private use(c: Companion, inv: Inventory, it: Item): string | null {
    if (slotOf(it) === 'wear') {
      const w = defOf(it).wear!, over = inv.worn().filter((x) => rank(x) > rank(it) && (defOf(x).wear?.regions ?? []).some((r) => w.regions?.includes(r))).sort((a, b) => rank(b) - rank(a));
      for (const x of over) inv.drop(x.uid);
      for (const x of this.rivals(inv, it)) this.putBy(c, inv, x);
      const why = inv.put(it, { at: 'worn' });
      for (const x of over.reverse()) {
        x.loc = undefined;
        if (inv.put(x, { at: 'worn' })) this.putBy(c, inv, x);
      }
      return why;
    }
    for (const x of this.rivals(inv, it)) this.putBy(c, inv, x);
    const shield = slotOf(it) === 'shield', two = defOf(it).hands === 2 || !!defOf(it).ranged;
    if (two) for (const h of ['left', 'right'] as const) {
      const x = inv.held(h);
      if (x) this.putBy(c, inv, x);
    }
    return inv.put(it, { at: 'hand', hand: shield ? 'left' : two ? 'both' : 'right' });
  }

  /** Something of theirs out of the way: in their pack, or, with no room, kept with the company's baggage. */
  private putBy(c: Companion, inv: Inventory, it: Item): void {
    const from = it.loc?.at;
    if (inv.get(it.uid)) inv.drop(it.uid);
    it.loc = undefined;
    // (Out of the hands and off the back: it is not to go where the new thing goes.)
    if (from === 'hand' && defOf(it).belt && !inv.put(it, { at: 'belt' })) return;
    if (from === 'hand' && defOf(it).back && !inv.put(it, { at: 'back' })) return;
    it.loc = undefined;
    (c.spare ??= []).push(it);
  }

  /** Their own put on again, where there is room for it now. */
  private refit(c: Companion): void {
    const inv = this.inv(c);
    if (!inv) return;
    c.spare = (c.spare ?? []).filter((it) => {
      it.loc = undefined;
      if (this.rivals(inv, it).length) return true;
      const slot = slotOf(it);
      if (slot === 'wear') {
        const w = defOf(it).wear!, over = inv.worn().filter((x) => rank(x) > rank(it) && (defOf(x).wear?.regions ?? []).some((r) => w.regions?.includes(r))).sort((a, b) => rank(b) - rank(a));
        for (const x of over) inv.drop(x.uid);
        const why = inv.put(it, { at: 'worn' });
        for (const x of over.reverse()) {
          x.loc = undefined;
          inv.put(x, { at: 'worn' });
        }
        return !!why;
      }
      return !!inv.put(it, { at: 'hand', hand: slot === 'shield' ? 'left' : defOf(it).hands === 2 || slot === 'bow' ? 'both' : 'right' });
    });
    // A weapon at the belt or on the back taken in hand again.
    if (!inv.held('right')) {
      const w = inv.d.items.find((i) => (i.loc?.at === 'belt' || i.loc?.at === 'back') && (slotOf(i) === 'weapon' || slotOf(i) === 'bow') && i.def !== 'knife');
      if (w) inv.put(w, { at: 'hand', hand: defOf(w).hands === 2 || defOf(w).ranged ? 'both' : 'right' });
    }
    if (!c.spare.length) c.spare = undefined;
  }

  /** Takes back something lent. Returns what is said. */
  takeBack(c: Companion, uid: string): string {
    const inv = this.inv(c), my = this.mine, it = inv?.get(uid);
    if (!inv || !my || !it || !c.lent?.includes(uid)) return 'That is not yours to take.';
    inv.drop(uid);
    it.loc = undefined;
    c.lent = c.lent.filter((x) => x !== uid);
    this.refit(c);
    const left = my.stow(it);
    if (left) this.s.game.ground.put(this.s.game.px, this.s.game.py, [it]);
    this.changed(c);
    return left ? `Here is your ${itemName(it)}. (You have no room for it: it lies at your feet.)` : `Here is your ${itemName(it)}.`;
  }

  /** Something lent given for good: theirs, and remembered, by its worth. */
  give(c: Companion, uid: string): string {
    const it = this.inv(c)?.get(uid);
    if (!it || !c.lent?.includes(uid)) return 'It is mine already.';
    c.lent = c.lent.filter((x) => x !== uid);
    this.s.people.opinions.add(c.p.id, c.p.name, `gave me ${an(itemName(it))}`, Math.min(15, 3 + Math.floor(itemValue(it) / 40)), this.s.game.time, 90);
    this.changed(c);
    return `Mine? For good? I will not forget it.`;
  }

  /** On parting: what was lent comes back, to the wanderer's pack, or the ground; sold for them where neither will do. */
  returnAll(c: Companion, at?: { x: number; y: number }): void {
    const inv = this.inv(c), my = this.mine, g = this.s.game;
    if (!inv || !my || !c.lent?.length) return;
    const back: string[] = [], sold: string[] = [], lies: string[] = [];
    for (const uid of [...c.lent]) {
      const it = inv.get(uid);
      if (!it) continue;
      inv.drop(uid);
      it.loc = undefined;
      const name = itemName(it);
      if (at) {
        g.ground.put(at.x, at.y, [it]);
        lies.push(name);
      } else if (!my.stow(it)) back.push(name);
      else if (this.s.state.mode === 'local') {
        g.ground.put(g.px, g.py, [it]);
        lies.push(name);
      } else {
        const n = Math.floor(itemValue(it) / 2);
        my.earn(n);
        sold.push(`${name} (${moneyText(n)})`);
      }
    }
    c.lent = undefined;
    this.refit(c);
    if (back.length) g.say(`${c.p.given} gives back what you lent: ${listAnd(back)}.`);
    if (lies.length) g.say(at ? `What you lent ${c.p.given} lies where ${c.p.female ? 'she' : 'he'} waited: ${listAnd(lies)}.` : `${c.p.given} lays down what you lent, for you have no room for it: ${listAnd(lies)}.`);
    if (sold.length) g.say(`You have no room for what you lent ${c.p.given}, and sell it: ${listAnd(sold)}.`);
    this.s.player?.changed();
  }

  /** Their figure on the map as they are dressed now. */
  private changed(c: Companion): void {
    const r = this.s.people.person(c.p.id);
    if (r) r.figure = figureOf(r.actor);
    this.s.player?.changed();
    this.s.redraw();
  }
}
