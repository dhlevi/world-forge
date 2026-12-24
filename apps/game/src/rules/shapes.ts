/**
 * Shapeshifting (docs/design/magic.md, Stage M8): the rules of a form taken by magic. The play is
 * game/magic/shapes.ts.
 *
 * - **The spell:** Alter with Life and Spirit, the focus form, and the form chosen (a species).
 * - **Which forms:** any species the caster knows, of a size the power allows (twice its size rank,
 *   as summoning), a monster two more; living monsters only (never the undead).
 * - **What is worn and carried:** below power 6 it all falls; from 6, what is worn melds into the
 *   form; at 9 and 10, everything does.
 * - **The form's body:** its pace, how much of a wound gets through its bulk, its gifts (a troll's
 *   healing, a ward against steel) and its banes.
 * - **The mind slipping:** past a day in a form, each day risks it.
 *
 * Proposed numbers, to tune in play.
 */
import { SIZE_RANK, SPECIES_BY_ID, type Species } from '@worldforge/core/local/fauna';
import { fightOf } from './beasts';
import type { Arms } from './combat';
import type { SpellData } from '../actors/components';

/** The form of mist (Stage M14: Body of Mist): not a beast, but taken as a beast's form is. */
export const MIST = 'mist';
export const MIST_FORM: Species = {
  id: MIST, name: 'mist', plural: 'mists', plan: 'serpent', size: 'medium', temper: 'timid', diet: 'grazer', group: [1, 1], active: 'any', step: 2.4,
  sight: 10, hearing: 10, smell: 4, flee: 0, habitats: [], home: 'wild', density: 0, yields: [], colour: '#b8c0c8', art: 'A drifting shape of grey mist.',
} as Species;
// Known by its id wherever a form is looked up (it never comes in the wild: no habitats, no density).
if (!SPECIES_BY_ID.has(MIST)) SPECIES_BY_ID.set(MIST, MIST_FORM);
/** Whether a form is the form of mist. */
export const isMist = (s: Species | undefined): boolean => s?.id === MIST;

/** The species a form spell takes, if it is one. */
export const formOf = (sp: SpellData): Species | undefined => (sp.shape ? SPECIES_BY_ID.get(sp.shape) : undefined);

/** Whether a living body can take a species' form (never the undead). */
export const takeable = (s: Species): boolean => s.monster?.kind !== 'undead' && s.monster?.kind !== 'construct';

/** The power it takes to take a species' form: twice its size rank, a monster two more (at least 1). */
export const formPower = (s: Species): number => Math.max(1, SIZE_RANK[s.size] * 2 + (s.monster ? 2 : 0));

/** What of the wanderer's things go into the form, by the power: none, what is worn, or all. */
export type Meld = 'none' | 'worn' | 'all';
export const meldOf = (power: number): Meld => (power >= 9 ? 'all' : power >= 6 ? 'worn' : 'none');

/** What is wrong with a form spell's parts (null: sound; not a form spell: null). */
export function formFault(sp: SpellData): string | null {
  if (sp.focus !== 'form') return sp.shape ? 'only a spell of form takes a shape' : null;
  // A form of mist (Stage M14): misted Water and the Spirit.
  if (sp.shape === MIST) {
    if (!sp.elements.includes('water') || sp.form !== 'mist' || !sp.elements.includes('spirit') || sp.elements.length !== 2) return 'a form of mist is taken with misted Water and the Spirit';
    if (sp.duration === 'instant' || sp.duration === 'held') return 'a form is taken for a set time';
    return null;
  }
  if (!sp.elements.includes('life') || !sp.elements.includes('spirit')) return 'a form is taken with Life and Spirit together';
  const s = formOf(sp);
  if (!s) return 'choose the form it takes';
  if (!takeable(s)) return `a living body cannot take the form of the dead (${s.name})`;
  if (sp.duration === 'instant' || sp.duration === 'held') return 'a form is taken for a set time';
  if (sp.power < formPower(s)) return `the form of a ${s.name} needs power ${formPower(s)}`;
  return null;
}

/** How much longer a step takes in the form than on two feet (below 1: quicker). */
export const formPace = (s: Species): number => Math.max(0.35, Math.min(2.5, s.step / 1.2));

/** How much of a wound gets through the form's bulk (a bear's shrugs off more than a cat's). */
export function formBulk(s: Species): number {
  const kg = fightOf(s).kg;
  return Math.max(0.45, Math.min(1.8, Math.cbrt(70 / Math.max(1, kg))));
}

/** A monster's gifts kept in its form: wounds closing, a ward against steel; and its banes. */
export function formGifts(s: Species): { regrows: boolean; warded: boolean; weak: string[] } {
  return { regrows: !!s.monster?.regrows, warded: !!s.monster?.warded, weak: [...(s.monster?.weak ?? [])] };
}

/** Whether the form sees in the dark (a beast of the night or the dusk, or of the deep). */
export const formDarkSight = (s: Species): boolean => s.active === 'night' || s.active === 'dusk' || !!s.monster?.below?.includes('deep');

/** The chance a day held past the first lets the mind slip (Willpower against the days held). */
export const slipChance = (days: number, will: number): number => Math.max(0.03, Math.min(0.9, (days * 12 + 10 - will * 2) / 100));

/** Hours a slipped mind keeps the beast's form, by the days it was held. */
export const slipHours = (days: number): number => 2 + 2 * Math.max(1, days);

/** A form's name in words ("a wolf", "an owl"). */
export const aForm = (s: Species): string => `${/^[aeiou]/i.test(s.name) ? 'an' : 'a'} ${s.name}`;

/** The verb of a natural blow, for the wanderer's own strike ("You bite the deer"). */
function natVerb(name: string): string {
  if (/teeth|jaw|fang|bite|mouth/.test(name)) return 'bite';
  if (/claw|talon/.test(name)) return 'claw';
  if (/horn|tusk|antler/.test(name)) return 'gore';
  if (/hoof|hooves|kick/.test(name)) return 'kick';
  if (/beak/.test(name)) return 'peck';
  if (/tail/.test(name)) return 'lash';
  if (/sting/.test(name)) return 'sting';
  return 'strike';
}

/**
 * The wanderer's arms in a form: its natural blows, at its own strength (so the wanderer's
 * strength is taken out of the reckoning), with no parrying or blocking. `strength`: the
 * wanderer's, which the blow would otherwise be scaled by (rules/combat.ts strikeBeast).
 */
export function formArms(s: Species, strength: number): Arms {
  // A form of mist (Stage M14) has nothing to strike with.
  if (isMist(s)) return { weapon: null, shield: null, parrySkill: null, parry: 0, block: 0, blows: [] };
  const f = fightOf(s), k = Math.pow(Math.max(3, strength) / 10, 0.6);
  return {
    weapon: null, shield: null, parrySkill: null, parry: 0, block: 0,
    blows: f.blows.map((b) => ({
      id: `natural:${b.name}` as const, name: `${natVerb(b.name)[0].toUpperCase()}${natVerb(b.name).slice(1)} (${b.name})`, kind: b.kind, sev: b.sev / k, seconds: b.seconds, deep: b.deep,
      reach: b.reach ?? 1, skill: 'unarmed', with: `your ${b.name}`, verb: natVerb(b.name),
    })),
  };
}

/** How much better the form fights and dodges than the wanderer's own unarmed skill and dodging: the modifiers (0 or more). */
export function formSkill(s: Species, unarmed: number, dodge: number): { attack: number; dodge: number } {
  const f = fightOf(s);
  return { attack: Math.max(0, Math.round((f.attack - unarmed) * 0.6)), dodge: Math.max(0, Math.round((f.dodge - dodge) * 0.6)) };
}
