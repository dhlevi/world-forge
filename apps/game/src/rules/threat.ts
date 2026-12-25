/**
 * Whom to go for (docs/design/party.md, P2; docs/design/combat.md): how one in a fight weighs those they
 * count as hostile, person or beast, the wanderer among them. The most immediate threat comes first: who is near,
 * who struck them last, who is at them now. Numbers only; who is hostile to whom is told in game/combat/threats.ts.
 *
 * Proposed numbers, to tune in play.
 */
export interface Threat {
  /** Tiles off. */
  dist: number;
  /** They are fighting the one who weighs them. */
  onMe: boolean;
  /** Seconds since they last struck them (Infinity: never). */
  struckAgo: number;
  /** How dangerous they look: skill and arms (0 to 1). */
  danger: number;
  /** Cannot fight back: fallen, asleep, bound. */
  helpless: boolean;
  /** The one they are at now (nobody changes their mind at every step). */
  current: boolean;
  /** Hurt, slow, or small: what a hunter picks out. */
  weak: boolean;
  /** Carries the purse a robber came for. */
  purse: boolean;
}
export type Mind = 'person' | 'robber' | 'hunter' | 'beast';

export function threatScore(t: Threat, mind: Mind): number {
  let v = Math.max(0, 12 - t.dist * 1.6);
  if (t.dist <= 1) v += 3;
  if (t.onMe) v += 4;
  if (t.struckAgo < 30) v += 7 * (1 - t.struckAgo / 30);
  if (mind === 'person' || mind === 'robber') v += t.danger * 3;
  if (mind === 'hunter' && t.weak) v += 5;
  if (mind === 'robber' && t.purse) v += 3;
  if (t.helpless) v -= 20;
  if (t.current) v += 3;
  return v;
}

/** Seconds between second thoughts. */
export const THINK_S = 3;
/** Tiles within which one in a fight looks for others hostile to them. */
export const LOOK_R = 14;

/** What a fighter adds to their side's strength, as those who mean to rob it reckon it. */
export const worthInFight = (skill: number): number => 0.35 + Math.min(1.4, skill / 50);
/** Whether a band dares go for a company (1 for each of the band). */
export const dares = (band: number, company: number): boolean => band * 1.1 >= company * 0.85;

/** The chance a blow gone wide lands on someone else beside both, by the striker's skill (0 to 100). */
export const strayChance = (skill: number): number => Math.max(0.03, Math.min(0.12, 0.12 - skill * 0.001));
/** The chance of a person's shot, by skill and range, and against one dodging. */
export const folkShot = (skill: number, dist: number, good: number, dodge: number): number => Math.max(0.05, Math.min(0.88, 0.5 + (skill - 30) * 0.011 - Math.min(dist, good) * 0.012 - Math.max(0, dist - good) * 0.04 - dodge * 0.001));
