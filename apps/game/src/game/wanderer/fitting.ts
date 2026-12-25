/**
 * Having clothes and armour fitted (backlog C3; actors/items/fit.ts): by a tailor (clothes), an
 * armourer or a smith (armour), for a fee, or by one's own hand with the skill that mends the
 * thing (Tailoring and a sewing kit, Hideworking and an awl, Smithing at a forge).
 *
 * - A tailor's or armourer's fitting makes it fit close (tailored), for about a fifth of what the
 *   thing is worth (a quarter, armour), and takes some hours.
 * - One's own: a check of the skill, harder for finer things and for armour; done well it fits
 *   close, near enough it fits roughly (fair), a fumble spoils it a little.
 * - A thing far too small cannot be let out enough; anything else can be taken in or let out.
 * - A thing made for bigger folk is cut down for one of the small folk (lighter then); a thing made
 *   for the small folk cannot be made big.
 */
import type { Actor } from '../../actors/actor';
import { check, type Grade } from '../../actors/checks';
import { cut, fitOf, fitTo, measureOf, middling, wrongSize } from '../../actors/items/fit';
import type { Inventory } from '../../actors/items/inventory';
import { defOf, itemName, type Item } from '../../actors/items/item';
import { usePortion } from '../../rules/tasks';
import { SKILL } from '../../actors/data/skills';

export type Fitter = 'tailor' | 'armourer';

/** Who fits what, by their trade (null: no one who fits). */
export function fitterOf(trade: string): Fitter | null {
  if (/tailor|seamstress|clothier|draper/i.test(trade)) return 'tailor';
  if (/armourer|armorer|\bsmith\b|blacksmith/i.test(trade)) return 'armourer';
  return null;
}

/** Whether a thing is far too small to be let out to fit (null: it can be fitted). */
export function tooSmall(it: Item, a: Actor): boolean {
  const wrong = wrongSize(it, a);
  if (wrong) return wrong === 'small';
  if (fitOf(it, a) !== 'bad') return false;
  const m = measureOf(a), to = it.fit ?? middling(a);
  return !!m && to.h - m.h + (to.kg - m.kg) * 0.6 < 0;
}

/** The things a fitter would fit for the wanderer (carried or worn, not yet close-fitted). */
export function toFit(a: Actor, inv: Inventory, who: Fitter): Item[] {
  // (Things made for bigger folk, cloaks and under-things too, cut down for one of the small folk.)
  const can = (it: Item) => cut(it) || (!!defOf(it).wear && wrongSize(it, a) === 'big');
  return inv.d.items.filter((it) => can(it) && (defOf(it).kind === 'armour') === (who === 'armourer') && fitOf(it, a) !== 'tailored' && !tooSmall(it, a));
}

/** A fitter's price for a thing (copper). */
export function fitFee(it: Item): number {
  const d = defOf(it);
  return d.kind === 'armour' ? Math.max(5, Math.round(d.value * 0.25)) : Math.max(2, Math.round(d.value * 0.2));
}

/** A fitter fits them all; the hours it takes. */
export function fitAll(a: Actor, items: Item[]): number {
  for (const it of items) fitTo(it, a);
  a.changed();
  return Math.min(6, 1 + items.length * (items.some((i) => defOf(i).kind === 'armour') ? 1.5 : 0.75));
}

/** What fitting a thing oneself needs (null: nothing; or why not). */
export function alterNeeds(a: Actor, inv: Inventory, it: Item, beside: (names: string[]) => boolean): { why: string | null; kit?: Item } {
  const m = defOf(it).mend;
  if (!cut(it) || !m) return { why: 'It cannot be altered.' };
  if (fitOf(it, a) === 'tailored') return { why: 'It fits you already.' };
  if (tooSmall(it, a)) return { why: 'It is far too small for you to let out.' };
  if (it.loc?.at === 'worn') return { why: 'Take it off first.' };
  if (m.at?.length && !beside(m.at)) return { why: `You need ${m.at.map((x) => `a ${x}`).join(' or ')} to work at.` };
  if (m.kit) {
    const kit = inv.d.items.find((x) => x.def === m.kit && (x.uses === undefined || x.uses > 0) && x.condition > 0);
    if (!kit) return { why: 'You need the tools to alter it.' };
    return { why: null, kit };
  }
  return { why: null };
}

const ALTERED: Record<Grade, string> = {
  fine: 'You take your $ apart at the seams and put it together again to your own measure. It fits you as if made for you.',
  success: 'You let out and take in your $ until it fits you close.',
  near: 'You alter your $; it fits you better, if not closely.',
  fail: 'You fuss over your $ for an hour, and it fits no better.',
  fumble: 'You cut your $ wrong, and spoil it a little.',
};

/** Alters a thing to fit oneself (the skill that mends it): an hour or two, and a use of the kit. */
export function alterToFit(a: Actor, inv: Inventory, it: Item, now: number, kit?: Item): { text: string; seconds: number; ok: boolean } {
  const d = defOf(it), m = d.mend!;
  const qual = { poor: -5, common: 0, fine: 8, masterwork: 15 }[it.quality];
  const res = check(a, m.skill, { difficulty: 18 + qual + (d.kind === 'armour' ? 10 : 0) + (fitOf(it, a) === 'bad' ? 8 : 0), now });
  if (res.grade === 'fine' || res.grade === 'success') fitTo(it, a);
  else if (res.grade === 'near') fitTo(it, a, true);
  else if (res.grade === 'fumble') it.condition = Math.max(0, it.condition - 15);
  if (kit) {
    if (defOf(kit).uses) usePortion(inv, kit);
    else kit.condition = Math.max(0, kit.condition - 1);
  }
  a.changed();
  return { text: ALTERED[res.grade].replace('$', itemName(it)), seconds: (d.kind === 'armour' ? 120 : 75) * 60, ok: res.grade !== 'fail' && res.grade !== 'fumble' };
}

/** The skill's name, for the menu. */
export function alterSkill(it: Item): string {
  const m = defOf(it).mend;
  return m ? SKILL.get(m.skill)?.name ?? m.skill : '';
}
