/**
 * Traits that grow with use (docs/design/characters.md, Traits that grow; quick wins of 23 December 2026): labour hardens the body and
 * study sharpens the mind, by a little over a season, and disuse lets it go again. Numbers only; kept on the actor's traits
 * (actors/components/traits.ts), fed by the hours gone by (game/wanderer/growth.ts) and by the skills practised. Proposed, to tune in play.
 *
 * Each day moves a trait a small part of the way toward what that day's use would keep it at: nothing done, where the person began; a
 * full day of it, as far above that as their age and their nature allow.
 */
import type { Activity } from '../components/time';

export const GROWS = ['strength', 'constitution', 'agility', 'intelligence'] as const;
export type Grows = (typeof GROWS)[number];

/** A full day's use of each: hours of labour, or practice (rules: about a third of a point a use, one an hour with a book or a teacher). */
export const FULL_DAY: Record<Grows, number> = { strength: 5, constitution: 6, agility: 2.5, intelligence: 3 };
/** What an hour of each kind of doing is worth to the body. */
const HOUR: Record<Activity, { strength: number; constitution: number }> = {
  rest: { strength: 0, constitution: 0 }, sleep: { strength: 0, constitution: 0 }, walk: { strength: 0.1, constitution: 0.4 }, travel: { strength: 0.15, constitution: 0.8 }, swim: { strength: 0.8, constitution: 1.5 }, work: { strength: 1, constitution: 0.7 },
};
/** An hour's doing under a load (1: none; it goes the slower by so much), as use of the body. */
export function bodyHour(act: Activity, load: number): { strength: number; constitution: number } {
  const h = HOUR[act], over = act === 'walk' || act === 'travel' ? Math.min(1, Math.max(0, load - 1)) : 0;
  return { strength: h.strength + over * 1.2, constitution: h.constitution + over * 0.4 };
}
/** How much a use of a skill (what it taught) tells on a strength it leans on: a blow struck is worth more than a paper cut. */
export const PRACTICE: Record<Grows, number> = { strength: 2, constitution: 1.5, agility: 1, intelligence: 1 };

/** The most a trait may be raised above where the person began: less with the years, and the less the better it was. */
export function mostGrown(age: number, start: number): number {
  const years = age <= 25 ? 2 : age <= 45 ? 2 - (age - 25) / 20 : age <= 60 ? 1 - ((age - 45) / 15) * 0.5 : 0.5;
  return Math.round(years * Math.max(0.4, 1 - Math.max(0, start - 12) * 0.1) * 100) / 100;
}
/** The part of the way it goes in a day, up and down; and how low want and sickness bring the body, and how fast. */
export const RISES = 0.015, FALLS = 0.006, WASTES = 0.02, WASTED = -1.5;

/** A trait after a day: `use` 0 to 1 of a full day; `fed`: eating well enough to build on; `wasting`: starving, or laid low by sickness. */
export function dayGrown(now: number, use: number, most: number, o: { fed: boolean; wasting: boolean; body: boolean }): number {
  if (o.wasting && o.body) return Math.max(WASTED, now + (WASTED - now) * WASTES);
  const to = most * Math.min(1, use);
  if (to > now) return o.fed || !o.body ? now + (to - now) * (now < 0 ? WASTES : RISES) : now;
  return now + (to - now) * FALLS;
}
/** Said when it is felt (a half point gone by either way). */
export const FELT = 0.5;
export const FEELS: Record<Grows, [string, string]> = {
  strength: ['The work has told on you: you are stronger than you were.', 'You are not as strong as you were.'],
  constitution: ['You are hardier than you were: you tire later, and mend sooner.', 'You are not as hardy as you were: you feel it on the stairs.'],
  agility: ['Your hands and feet go where you mean them to, sooner than they did.', 'You are stiffer than you were, and slower.'],
  intelligence: ['Things come to you quicker than they did: you have the habit of it now.', 'Your mind is not as quick as it was, for want of use.'],
};
