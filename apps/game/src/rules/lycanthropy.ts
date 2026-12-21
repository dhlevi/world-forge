/**
 * Lycanthropy (docs/design/magic.md, Stage L1; the user's design, 20 December 2026): the kinds of
 * were, the nights of the change, and the numbers. The world's curse "The Wolf's Bite" (core
 * nature/curses.ts, `lycanthropy`) is the curse the infected bear.
 */

/** The kinds of were: what each is called, the beast it becomes (a species), and where they are found. */
export type WereKind = 'wolf' | 'bear' | 'boar' | 'rat' | 'tiger';
export const WERE: Record<WereKind, { name: string; beast: string; species: string }> = {
  wolf: { name: 'werewolf', beast: 'wolf', species: 'werewolf' },
  bear: { name: 'werebear', beast: 'bear', species: 'brown_bear' },
  boar: { name: 'wereboar', beast: 'boar', species: 'boar' },
  rat: { name: 'wererat', beast: 'rat', species: 'giant_rat' },
  tiger: { name: 'weretiger', beast: 'tiger', species: 'tiger' },
};
export const WERE_KINDS = Object.keys(WERE) as WereKind[];

/** The kind a born were is, by a roll (0 to 1): in a town most are rats; in the wild, wolves most, tigers only in warm lands. */
export function kindFor(roll: number, town: boolean, warm: boolean): WereKind {
  if (town) return roll < 0.7 ? 'rat' : 'wolf';
  if (warm && roll < 0.2) return 'tiger';
  return roll < 0.55 ? 'wolf' : roll < 0.75 ? 'bear' : roll < 0.95 ? 'boar' : 'rat';
}

/** Whether the moon is full (its phase, 0 new to 0.5 full): about two nights a month. */
export const fullMoon = (phase: number): boolean => phase >= 0.47 && phase <= 0.53;

/** One person in so many is a were by birth (never the watch). */
export const WERE_ONE = 200;
/** A wounding blow of a were passes the curse on so often, before the body's resisting (Constitution). */
export const INFECT = 0.4;
/** A silver blade's wound on a were, more. */
export const SILVER_SEV = 5;
/** The full moons within which slaying the were that gave the bite lifts the curse. */
export const SLAY_MOONS = 3;
/** Unbind with Curse lifts it at this power or more. */
export const CURE_POWER = 9;
/** A great temple's rite: the offering (copper), the piety it asks, and the days of prayer and fasting. */
export const RITE_FEE = 5000, RITE_PIETY = 40, RITE_DAYS = 3;
/** A wolfsbane draught's chance to cure: before the first change, and after. */
export const DRAUGHT_CURE = { before: 0.8, after: 0.35 } as const;
/** Mastery gained with each change survived (and a little more for each point of Willpower over 10); a try at control so often (seconds). */
export const MASTERY_STEP = 0.06, CONTROL_TRY_S = 60;
/** The beast's frenzy acts so often in real time (milliseconds), and hunts so far (tiles). */
export const FRENZY_MS = 450, FRENZY_R = 16;
/** An amulet against the curse (worn, Protect with Curse): its chance to hold the change off, a tenth a point of power. */
export const AMULET_PER = 0.1;

/** The chance the beast is mastered at a try: by mastery and Willpower. */
export const controlChance = (mastery: number, will: number): number => Math.max(0, Math.min(0.95, mastery * 0.6 + (will - 10) * 0.02));
