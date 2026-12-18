/**
 * The calendar (docs/design/survival.md, Day, night and light): a game begins on the 110th day of
 * the year (late spring in the north, late autumn in the south), or in the season chosen at
 * character creation; and the air's temperature in words. (The air itself is the weather's:
 * game/weather/weather.ts.)
 */

export const START_DAY_OF_YEAR = 110;
const YEAR = 365;

/** The season a new game begins in (chosen at character creation: from play, 18 December 2026). */
export type StartSeason = 'spring' | 'summer' | 'autumn' | 'winter';
/** The day of the year each begins on in the north (spring the old 110th; the south half a year on). */
export const SEASON_START_DOY: Record<StartSeason, number> = { spring: 110, summer: 190, autumn: 280, winter: 10 };

/** This game's day 0 as a day of the year (set by game/session.ts from the save or the new character). */
let startDoy = START_DAY_OF_YEAR;
export function startDay(): number {
  return startDoy;
}
export function setStartDay(doy: number): void {
  startDoy = ((Math.round(doy) % YEAR) + YEAR) % YEAR;
}
/** The day of the year a game begun in a season at a latitude starts on. */
export function seasonStartDoy(season: StartSeason | undefined, lat: number): number {
  const d = SEASON_START_DOY[season ?? 'spring'];
  return lat < 0 ? (d + 182) % YEAR : d;
}

/** A place's climate as the worker gives it (worker/game.worker.ts). */
export interface PlaceClimate {
  warm: number;
  cold: number;
  precipSummer: number;
  precipWinter: number;
  windU: number;
  windV: number;
  /** The cursed land the place lies in, if any (core local/chunk.ts, `curseAtLL`): the Long Winter changes its weather (game/below/curses.ts). */
  curse?: { heart: number; type: string; km: number };
}

/** Day of the year (0 to 364) at a game time (s). */
export function dayOfYear(time: number): number {
  return (startDoy + Math.floor(time / 86400)) % YEAR;
}

export function seasonOf(time: number, lat: number): string {
  let d = dayOfYear(time);
  if (lat < 0) d = (d + 182) % YEAR;
  return d < 59 || d >= 334 ? 'winter' : d < 151 ? 'spring' : d < 243 ? 'summer' : 'autumn';
}


/** A temperature in words. */
export function airWord(t: number): string {
  if (t < -15) return 'bitter cold';
  if (t < -2) return 'freezing';
  if (t < 6) return 'cold';
  if (t < 13) return 'cool';
  if (t < 21) return 'mild';
  if (t < 28) return 'warm';
  if (t < 34) return 'hot';
  return 'scorching';
}
