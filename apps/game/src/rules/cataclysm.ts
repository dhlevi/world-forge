/**
 * Cataclysms (docs/design/great-foes.md): what is to end the world, unless someone stops it. One at a time in the whole world, on a slow
 * clock, spreading from a heart; here are its stages, how far and how hard it reaches, what may be found out against it, and how it ends.
 * game/story/cataclysm.ts keeps the one at work. The kinds, and all that is said of them: rules/cataclysm-kinds.ts. Proposed numbers, to tune in play.
 */

import type { Key } from './cataclysm-kinds';

export interface Stage {
  /** Days before the next (the last: until it is ended). */
  days: number;
  /** How far (km) from its heart it has come by the end of the stage. */
  km: number;
  /** How hard it is at its heart, 0 to 1. */
  force: number;
}
export const STAGES: Stage[] = [
  { days: 120, km: 0, force: 0 },
  { days: 120, km: 40, force: 0.3 },
  { days: 180, km: 150, force: 0.5 },
  { days: 300, km: 400, force: 0.75 },
  { days: Infinity, km: 800, force: 1 },
];
/** At its height: the days it takes to come so far, and how much farther (km) in each season after. */
const HEIGHT_D = 180, SEASON_KM = 25;
/** Days into a life the first comes; from the end of one to the next (years); and, in a life already longer than that, from now. */
export const FIRST_IN: [number, number] = [183, 365], NEXT_IN: [number, number] = [10 * 365, 20 * 365], LATE_IN: [number, number] = [30, 90];
/** How far (km) from the wanderer its heart may be; and days for the land to heal once it is ended. */
export const HEART_FROM: [number, number] = [70, 260], WIDER_FROM: [number, number] = [260, 700], HEALS_D = 365;
/** How far (km) it is dreamt of and talked of before it reaches anyone, and beyond its edge after. */
export const TALKED_KM = 400;

/** How far it has come, so many days into a stage. */
export function reachAt(stage: number, days: number): number {
  const s = STAGES[stage], was = STAGES[stage - 1]?.km ?? 0;
  if (stage === STAGES.length - 1) return was + (s.km - was) * Math.min(1, days / HEIGHT_D) + Math.max(0, (days - HEIGHT_D) / 91) * SEASON_KM;
  return was + (s.km - was) * Math.min(1, days / s.days);
}
/** How hard it is at a stage, coming on over the first of its days. */
export function forceAt(stage: number, days: number): number {
  const was = STAGES[stage - 1]?.force ?? 0;
  return was + (STAGES[stage].force - was) * Math.min(1, days / 60);
}
/** How hard it lies on a place so far from its heart: all of it within half its reach, and none at the edge. */
export const depthAt = (km: number, reach: number, force: number): number => (reach <= 0 || km >= reach ? 0 : force * Math.min(1, (reach - km) / (reach * 0.5)));

// ---- What may be found out against it ----------------------------------------------------------------

/** The keys, of which so many will do. */
export const KEYS: Key[] = ['name', 'fear', 'way', 'fire', 'ally'];
export const ENOUGH = 3;

/** The most it takes off the warmest month (°C) at its heart, at its height; the coldest falls by a part of it. */
export const CHILL = 22, CHILL_COLD = 0.6;
/** Food dearer beyond its edge, within twice its reach. */
export const BEYOND = 0.35;
/** The part of a place's people who are gone from it, at the worst: enough always stay. */
export const GONE_MOST = 0.5;

/** The chance the fire takes at its heart: with enough keys it does; with fewer it may. */
export const takesFor = (keys: number, stage: number): number => (keys >= ENOUGH ? 1 : Math.max(0.05, 0.12 + 0.28 * keys - 0.03 * stage));
/** How many wait at its heart, by the stage and by what is known: the way in goes round some; the fear of the fire keeps one back; friends deal with two. */
export const guardsFor = (stage: number, keys: Partial<Record<Key, unknown>>): number => Math.max(1, 1 + stage + (stage > 2 ? 1 : 0) - (keys.way ? 1 : 0) - (keys.fear ? 1 : 0) - (keys.ally ? 2 : 0));
/** Others try for it from this stage: days between (the least, and as many again); the chance of one, by what they have been told and its years at its height. */
export const TRIED_FROM = 2, TRY_EVERY_D = 60;
export const championFor = (told: number, years: number): number => Math.min(0.75, 0.01 + 0.1 * told + 0.05 * Math.max(0, years));

/** Towns that fall to it: from this stage; how deep in it a town must lie; the part of them that ever will; and the days between one and the next. */
export const FALLS = { from: 3, depth: 0.4, most: 0.45, every: 12 };
