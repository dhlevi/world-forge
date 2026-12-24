/**
 * The loose ends of magic (docs/design/magic.md, Stage M17): what the earlier stages left open, as the
 * casting (game/magic/loose-ends.ts) and the spell's telling (rules/spell-words.ts) read it.
 */
import type { SpellData } from '../actors/components';
import { compoundOf, emit } from './magic';

/** Touch of Cold: Harm with Death alone, by touch; the healing it stops lasts so long (seconds), and so much more a point of power. */
export const NO_MEND_S = 60, NO_MEND_PER = 20;
/** Flour shows the unseen within so many tiles, for so long (seconds). */
export const FLOUR_R = 2, FLOUR_S = 120;
/** A fire grown spreads to so many tiles at most (and one more for every two points of power). */
export const FLAME_SPREAD = 2;
/** A fall into a pit when flight ends: its wound. */
export const PIT_FALL = 6;

/** Whether a spell stops the healing of those it strikes (Touch of Cold). */
export const stopsHealing = (sp: SpellData): boolean => sp.effect === 'harm' && sp.elements.length === 1 && sp.elements[0] === 'death' && emit(sp.emit)?.kind === 'touch';

/** Whether a spell lays Walk on Water on another (Shape with flowing Water, at one). */
export function waterWalkOther(sp: SpellData): boolean {
  const k = emit(sp.emit)?.kind;
  return sp.effect === 'shape' && sp.elements.length === 1 && sp.elements[0] === 'water' && (sp.form ?? 'flowing') === 'flowing' && (k === 'touch' || k === 'target');
}

/** Whether a spell grows what grows (Create with Life over an area or at a place): herbs, trees and crops. */
export function growsPlants(sp: SpellData): boolean {
  const k = emit(sp.emit)?.kind ?? '';
  return sp.effect === 'create' && sp.elements.length === 1 && sp.elements[0] === 'life' && ['ground', 'aerial', 'ball', 'burst'].includes(k) && !sp.focus;
}

/** Whether a spell scries a place (Sense with the Mind or the Spirit, cast at a circle or a known town). */
export function scriesPlace(sp: SpellData): boolean {
  return sp.effect === 'sense' && !sp.focus && (sp.elements.includes('mind') || sp.elements.includes('spirit')) && !compoundOf(sp);
}

/** What the loose ends add to a spell, in words (its "Also" line), or null. */
export function looseAlsoWords(sp: SpellData): string | null {
  const bits: string[] = [];
  if (stopsHealing(sp)) bits.push(`the one struck is not healed, by magic or by time, for ${NO_MEND_S} seconds and ${NO_MEND_PER} more a point of power`);
  if (waterWalkOther(sp)) bits.push('the one touched walks on water for its time, as you can');
  if (growsPlants(sp)) bits.push('the crops of a field it reaches bear the better this season: farm work about there pays more, and food is cheaper in the market');
  if (scriesPlace(sp)) bits.push('cast at one of your circles or a town you know, it shows you the people there for a moment');
  return bits.length ? `${bits.join('; ')}.`.replace(/^./, (c) => c.toUpperCase()) : null;
}

/** The words of the focus a fire. */
export function flameWords(sp: SpellData): string | null {
  if (sp.focus !== 'flame') return null;
  return sp.dir === 'grow'
    ? `A fire at the place grows: it spreads to what will burn beside it (${FLAME_SPREAD} tiles, and one more for every two points of power).`
    : 'A fire at the place is damped: it burns the lower, and is the sooner out.';
}

