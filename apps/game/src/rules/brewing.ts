/**
 * Brewing (docs/design/alchemy.md, Stage A2): what a brew of two to four ingredients draws out, as
 * the apparatus, the base and the roll make it.
 *
 * - An effect two or more ingredients share is drawn out: the mean of their strengths, a quarter
 *   more for each one past the first; an effect only one has is weakened to a quarter, and lost
 *   below half a point.
 * - The mortar's quality sets the whole; the retort strengthens the good effects, the calcinator
 *   every effect and the toxicity, the alembic lowers the toxicity and weakens the ill effects.
 * - Water weakens a little, and the toxicity much (a draught); spirits strengthen the good effects
 *   and add toxicity and drink (a tincture); oil (Stage A3) is not drunk, but coats a weapon with
 *   its harm or is rubbed on for its good, and sharpens the ill effects a little.
 * - A brew's poison is of the kind (blood, gut, nerve) with the most strength behind it.
 */
import type { PotionData } from '../actors/items/item';
import { POISON_NAMES, type PoisonType } from '../actors/health';
import type { Grade } from '../actors/checks';
import { ALCH_EFFECT, effectPrice, DRIED_SHARE, INGREDIENT } from './alchemy';

/** The apparatus at hand: each one's quality factor, or none. */
export interface Apparatus {
  mortar: number | null;
  alembic: number | null;
  retort: number | null;
  calcinator: number | null;
}

/** A quality's factor for apparatus (poor to masterwork). */
export const APPARATUS_F: Record<string, number> = { poor: 0.8, common: 1, fine: 1.15, masterwork: 1.3 };
/** The apparatus that wants a fire under it. */
export const HEATED = ['alembic', 'retort', 'calcinator'] as const;
/** The most an effect can be brewed to. */
export const MOST = 7;

/** What a brew is made in: water (a draught), spirits (a tincture), oil (an oil, not drunk). */
export type BrewBase = 'water' | 'spirits' | 'oil';

/** An ingredient put in: its id, and whether dried. */
export interface BrewIn {
  id: string;
  dried?: boolean;
}

/** The effects a set of ingredients gives, before the apparatus, base and roll: shared ones drawn out, single ones weakened. */
export function drawOut(ins: BrewIn[]): { id: string; str: number; shared: number }[] {
  const by = new Map<string, number[]>();
  for (const x of ins) {
    const ing = INGREDIENT.get(x.id);
    for (const e of ing?.effects ?? []) by.set(e.id, [...(by.get(e.id) ?? []), e.str * (x.dried ? DRIED_SHARE : 1)]);
  }
  const out: { id: string; str: number; shared: number }[] = [];
  for (const [id, strs] of by) {
    const mean = strs.reduce((t, v) => t + v, 0) / strs.length;
    const str = strs.length >= 2 ? mean * (1 + 0.25 * (strs.length - 1)) : mean / 4;
    if (str >= 0.5) out.push({ id, str, shared: strs.length });
  }
  return out.sort((a, b) => b.str - a.str);
}

/** How hard a brew is: Alchemy against 20, and 5 for each ingredient, and three times the strongest effect drawn out. */
export function brewDifficulty(ins: BrewIn[]): number {
  const top = drawOut(ins)[0]?.str ?? 0;
  return Math.round(20 + 5 * ins.length + top * 3);
}

/** Why a brew cannot be made from these (null: it can). */
export function brewFault(ins: BrewIn[], app: Apparatus): string | null {
  if (ins.length < 2) return 'A brew wants two ingredients at least.';
  if (ins.length > 4) return 'A brew takes four ingredients at most.';
  if (new Set(ins.map((x) => x.id)).size < ins.length) return 'Each ingredient once.';
  if (!app.mortar) return 'You need a mortar and pestle to grind them.';
  if (!drawOut(ins).length) return 'They have nothing in common, and nothing strong enough alone: the brew would be water.';
  return null;
}

/** The potion a brew makes, or null if the roll spoils it. */
export function brewPotion(ins: BrewIn[], base: BrewBase, app: Apparatus, grade: Grade): PotionData | null {
  if (grade === 'fail' || grade === 'fumble' || !app.mortar) return null;
  const roll = grade === 'fine' ? 1.2 : grade === 'near' ? 0.8 : 1;
  const effects = drawOut(ins).map(({ id, str }) => {
    const ill = !!ALCH_EFFECT.get(id)?.ill;
    let s = str * app.mortar! * roll;
    if (app.calcinator) s *= 1 + 0.15 * app.calcinator;
    if (!ill && app.retort) s *= 1 + 0.25 * app.retort;
    if (ill && app.alembic) s *= 1 - 0.35 * app.alembic;
    s *= base === 'water' ? 0.9 : base === 'oil' ? (ill ? 1.1 : 1) : ill ? 1 : 1.2;
    return { id, str: Math.round(Math.min(MOST, s) * 10) / 10 };
  }).filter((e) => e.str >= 0.5);
  if (!effects.length) return null;
  let tox = ins.reduce((t, x) => t + (INGREDIENT.get(x.id)?.tox ?? 0) * (x.dried ? DRIED_SHARE : 1), 0) * 0.4;
  if (app.calcinator) tox *= 1 + 0.15 * app.calcinator;
  if (app.alembic) tox *= 1 - 0.35 * app.alembic;
  tox = base === 'water' ? tox * 0.5 : base === 'oil' ? tox * 0.8 : tox * 1.2 + 5;
  const poison = effects.some((e) => e.id === 'toxin') ? poisonOfBrew(ins) : undefined;
  const named = potionName(effects, base, poison);
  return { effects, base, tox: Math.round(tox), drink: base === 'spirits' ? 15 : 0, ...named, value: potionValue(effects, tox), ...(poison ? { poison } : {}) };
}

/** The kind of a brew's poison: the one with the most strength behind it among the ingredients. */
export function poisonOfBrew(ins: BrewIn[]): PoisonType {
  const by = new Map<PoisonType, number>();
  for (const x of ins) {
    const ing = INGREDIENT.get(x.id), e = ing?.effects.find((f) => f.id === 'toxin');
    if (ing?.poison && e) by.set(ing.poison, (by.get(ing.poison) ?? 0) + e.str);
  }
  return [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'gut';
}

/** A potion's name from its strongest effect: "a strong draught of mending" (water), "a weak tincture of sleep" (spirits). */
export function potionName(effects: { id: string; str: number }[], base: BrewBase, poison?: PoisonType): { name: string; plural: string } {
  const top = effects[0];
  const how = top.str < 1.5 ? 'weak ' : top.str < 3 ? '' : top.str < 4.5 ? 'strong ' : 'potent ';
  const what = base === 'water' ? ['draught', 'draughts'] : base === 'oil' ? ['oil', 'oils'] : ['tincture', 'tinctures'];
  const of = top.id === 'toxin' && poison ? POISON_NAMES[poison] : (ALCH_EFFECT.get(top.id)?.name ?? top.id);
  return { name: `${how}${what[0]} of ${of}`, plural: `${how}${what[1]} of ${of}` };
}

/**
 * What a potion is worth (copper, each; Stage A4b, prices by effect): each effect's strength times
 * what a point of it is worth (rules/alchemy.ts, `effectPrice`), half again for a strong potion (an
 * effect of 4 or more), and a tenth less for each 10 of its toxicity (at most half off).
 */
export function potionValue(effects: { id: string; str: number }[], tox = 0): number {
  const base = effects.reduce((t, e) => t + e.str * effectPrice(e.id), 0);
  const strong = effects.some((e) => e.str >= 4) ? 1.5 : 1;
  return Math.max(3, Math.round(base * strong * Math.max(0.5, 1 - tox / 100)));
}
