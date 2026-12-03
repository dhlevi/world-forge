/**
 * How clothes and armour fit (backlog C3). A garment is cut to a measure: off the peg to the
 * middling body of the wearer's folk, or fitted by a tailor (an armourer, for armour) to one body,
 * whose height and weight it keeps (`Item.fit`). Worn, it fits the wearer:
 *
 * - **tailored:** fitted to this body (within 3 cm and 8 % of its weight);
 * - **fair:** off the peg on a middling body, or fitted to one much like it;
 * - **poor:** off the peg on a tall, short, stout or slight body, or fitted to another;
 * - **bad:** made for a body far from this one (a big man's coat on a small one, a dwarf's mail on a man).
 *
 * Clothes, armour, weapons and tools are made in two sizes: for the small folk (halflings and deep
 * gnomes; `Item.small`, lighter) and for everyone else. A thing of the other size cannot be worn
 * (a tailor or an armourer can cut a big one down to a small body, not the reverse), and a weapon
 * of the other size is wielded badly (`fitMods`).
 *
 * What it does (only for what shows and bears: not under-things, not cloaks):
 *
 * - **Armour:** tailored armour turns more (+15 %), ill-fitting less (poor -10 %, bad -25 %).
 * - **The impression made** (the social skills): well-fitted clothes +3; clothes that hang badly
 *   -2, or -4 if any fits badly.
 * - **Moving** (Acrobatics, Sneak, Climbing, Dodge): tailored throughout +2; armour that fits
 *   poorly -3 (badly -6); clothes that fit badly -3.
 */
import type { Actor } from '../actor';
import { Body } from '../components/body';
import { Identity } from '../components/identity';
import { folkOf } from '../data/folk';
import type { Mod } from '../checks';
import { defOf, sized, type Item } from './item';
import type { Inventory } from './inventory';

export type Fit = 'tailored' | 'fair' | 'poor' | 'bad';

/** The measure of a body (cm, kg). */
export interface Measure {
  h: number;
  kg: number;
}

/** The small folk (halflings, deep gnomes): their clothes, armour, weapons and tools are made small. */
export const smallFolk = (folk: string): boolean => folkOf(folk).weight[0] < 45;

/** Whether a person is of the small folk. */
export const isSmall = (a: Actor): boolean => smallFolk(a.get(Identity)?.d.folk ?? '');

/**
 * Whether a thing is of the wrong size for a person (null: the right size, or not a thing made in
 * sizes): 'big' made for bigger folk than they, 'small' made for the small folk.
 */
export function wrongSize(it: Item, a: Actor): 'big' | 'small' | null {
  if (!sized(it)) return null;
  const small = isSmall(a);
  return !!it.small === small ? null : small ? 'big' : 'small';
}

/** What a garment's fit makes of the armour it gives. */
export const ARMOUR_FIT: Record<Fit, number> = { tailored: 1.15, fair: 1, poor: 0.9, bad: 0.75 };

/** Whether a thing is cut to a body (clothes and armour that show; not under-things, not cloaks). */
export function cut(it: Item): boolean {
  const d = defOf(it), w = d.wear;
  return (d.kind === 'clothing' || d.kind === 'armour') && !!w?.layer && w.layer !== 'under' && w.layer !== 'cloak';
}

/** A body's measure. */
export function measureOf(a: Actor): Measure | null {
  const b = a.get(Body)?.d;
  return b ? { h: b.heightCm, kg: b.weightKg } : null;
}

/** The middling body of a person's folk and sex: what clothes off the peg are cut to. */
export function middling(a: Actor): Measure {
  const id = a.get(Identity)?.d;
  const f = folkOf(id?.folk ?? '');
  const i = id?.female ? 1 : 0;
  return { h: f.height[i], kg: f.weight[i] };
}

/** How near two measures are, as a fit. */
function between(m: Measure, to: Measure, exact: boolean): Fit {
  const dh = Math.abs(m.h - to.h), dw = Math.abs(m.kg / Math.max(1, to.kg) - 1);
  if (exact && dh <= 3 && dw <= 0.08) return 'tailored';
  if (dh <= (exact ? 8 : 12) && dw <= (exact ? 0.15 : 0.25)) return 'fair';
  if (dh <= (exact ? 15 : 22) && dw <= (exact ? 0.3 : 0.45)) return 'poor';
  return 'bad';
}

/** How a garment fits a person (null: not a thing that is cut to a body). */
export function fitOf(it: Item, a: Actor): Fit | null {
  if (!cut(it)) return null;
  if (wrongSize(it, a)) return 'bad';
  const m = measureOf(a);
  if (!m) return 'fair';
  return it.fit ? between(m, it.fit, !it.fit.rough) : between(m, middling(a), false);
}

/** Fits a garment to a body (by a tailor, an armourer or one's own hand); `rough`: near enough, not close. */
export function fitTo(it: Item, a: Actor, rough = false): void {
  const m = measureOf(a);
  if (m) it.fit = { ...m, ...(rough ? { rough: true } : {}) };
  // Cut down for one of the small folk (or, made small, kept so).
  if (sized(it)) {
    if (isSmall(a)) it.small = true;
    else delete it.small;
  }
}

/** What wearing them does to a check (the impression made, and moving). */
export function fitMods(a: Actor, inv: Inventory, skill: string, group: string | undefined): Mod[] {
  const out0: Mod[] = [];
  // A weapon of the other size: a big one is unwieldy in small hands, a small one a toy in big ones.
  if (group === 'Combat') {
    const h = inv.hands();
    for (const it of [h.both, h.left, h.right]) {
      const d = it && defOf(it);
      if (!it || !d || (d.melee?.skill !== skill && d.ranged?.skill !== skill)) continue;
      const wrong = wrongSize(it, a);
      if (wrong) {
        out0.push(wrong === 'big' ? { why: 'a weapon made for bigger folk', value: -10 } : { why: 'a weapon made for the small folk', value: -5 });
        break;
      }
    }
  }
  const worn = inv.worn().filter(cut);
  if (!worn.length) return out0;
  const fits = worn.map((it) => ({ it, f: fitOf(it, a)!, armour: defOf(it).kind === 'armour' }));
  const out: Mod[] = out0;
  if (group === 'Social') {
    if (fits.some((x) => x.f === 'bad')) out.push({ why: 'clothes that fit you badly', value: -4 });
    else if (fits.filter((x) => x.f === 'poor').length >= 2) out.push({ why: 'clothes that hang badly on you', value: -2 });
    else if (fits.filter((x) => x.f === 'tailored').length >= 2 && fits.every((x) => x.f === 'tailored' || x.f === 'fair')) out.push({ why: 'well-fitted clothes', value: 3 });
  }
  if (['acrobatics', 'sneak', 'climbing', 'dodge'].includes(skill)) {
    const arm = fits.filter((x) => x.armour);
    if (arm.some((x) => x.f === 'bad')) out.push({ why: 'armour that fits you badly', value: -6 });
    else if (arm.some((x) => x.f === 'poor')) out.push({ why: 'ill-fitting armour', value: -3 });
    if (fits.some((x) => !x.armour && x.f === 'bad')) out.push({ why: 'clothes that fit you badly', value: -3 });
    if (fits.every((x) => x.f === 'tailored')) out.push({ why: 'clothes that move with you', value: 2 });
  }
  return out;
}

/** In words, for the item's look ("fitted to you", "too big for you"). */
export function fitWords(it: Item, a: Actor): string | null {
  const wrong = wrongSize(it, a);
  if (wrong) return wrong === 'big' ? 'made for bigger folk' : 'made for the small folk';
  const f = fitOf(it, a);
  if (!f) return null;
  if (f === 'tailored') return 'fitted to you';
  if (f === 'fair') return it.fit ? 'fitted to someone much your size' : null;
  const m = measureOf(a), to = it.fit ?? middling(a);
  const big = m ? to.h - m.h + (to.kg - m.kg) * 0.6 > 0 : true;
  return f === 'poor' ? (big ? 'a little big for you' : 'a little small for you') : big ? 'far too big for you' : 'far too small for you';
}
