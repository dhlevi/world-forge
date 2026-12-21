/**
 * The trouble of the peoples of the deep with daylight (docs/design/underworld.md, U7): out of doors
 * by day they are dazzled, and see and do worse (the fungus folk dry out and tire instead of being
 * blinded); a hood, dusk or cloud eases it. Penalties only: daylight does them no harm. The session
 * sets how hard the light is on the wanderer now (game/session.ts); skill checks read it.
 */
import { CULTURES } from '@worldforge/core/names/cultures';
import { templateFolk } from '@worldforge/core/names/bundles/index';
import type { Actor } from './actor';
import { Identity } from './components';

/** How the daylight takes each people of the deep: off every skill at full glare, sight lost, and tiring. */
export const GLARE: Record<string, { skill: number; sight: number; tire: number; words: string }> = {
  'Shadow elves': { skill: 20, sight: 0.5, tire: 0, words: 'dazzled by the daylight' },
  'Grey dwarves': { skill: 10, sight: 0.25, tire: 0, words: 'dazzled by the daylight' },
  'Deep gnomes': { skill: 10, sight: 0.25, tire: 0, words: 'dazzled by the daylight' },
  'Fungus folk': { skill: 5, sight: 0, tire: 3, words: 'drying out in the daylight' },
};

const glareOf = new WeakMap<Actor, number>();
/** The sun on one who is not of the deep but suffers it all the same (a vampire, Stage V1: game/magic/vampirism.ts). */
const sunOf = new WeakMap<Actor, (typeof GLARE)[string]>();

/** The pallor of the curse on a face (a vampire: the portrait, game/draw/portrait.ts), 0 to 1. */
const pallorOf = new WeakMap<Actor, number>();
export function setCursePallor(a: Actor, p: number): void {
  if (p > 0) pallorOf.set(a, p);
  else pallorOf.delete(a);
}
export const cursePallor = (a: Actor): number => pallorOf.get(a) ?? 0;

export function setSunSpec(a: Actor, spec: (typeof GLARE)[string] | null): void {
  if (spec) sunOf.set(a, spec);
  else sunOf.delete(a);
}

/** A person's folk ("Shadow elves"), by their people. */
export function folkOfActor(a: Actor): string {
  const ci = a.get(Identity)?.d.culture;
  return ci === undefined ? 'Humans' : templateFolk(CULTURES[ci]?.id ?? '');
}

/** How the daylight takes a person's folk (null: it does not trouble them). */
export function glareSpec(a: Actor): (typeof GLARE)[string] | null {
  return sunOf.get(a) ?? GLARE[folkOfActor(a)] ?? null;
}

/** How hard the daylight is on a person now (0 none to 1 full), as the session last set it. */
export function glare(a: Actor): number {
  return glareOf.get(a) ?? 0;
}

export function setGlare(a: Actor, g: number): void {
  glareOf.set(a, Math.max(0, Math.min(1, g)));
}

/**
 * The glare of the light out of doors (0 to 1 of a full day) on one of the deep: none below half
 * light (dusk, heavy cloud), full at full day; halved by a hood.
 */
export function glareFrom(light: number, hooded: boolean): number {
  return Math.max(0, (light - 0.5) / 0.5) * (hooded ? 0.5 : 1);
}
