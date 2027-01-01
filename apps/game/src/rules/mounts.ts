/**
 * Mounts (docs/design/armies.md, stage A3; game/travel/riding.ts): what can be ridden, how fast and how far each goes, what it can carry and
 * eat, what wears it, and what riding does to a fight. Proposed numbers, to tune in play.
 */
export type MountKind = 'horse' | 'pony' | 'mule' | 'camel' | 'reindeer';

export interface MountDef {
  /** The time a pace takes against a walk: at a trot, and at a gallop; and a journey's against walking it, on a road and off one. */
  trot: number;
  gallop: number;
  road: number;
  rough: number;
  /** What it carries before it slows (kg): its rider, what they carry, and its own bags. */
  kg: number;
  /** How readily it goes over sand, and over snow: 1 as on firm ground, more the slower. */
  sand: number;
  snow: number;
  /** What it finds to eat where there is no grass: in the desert, and under snow (a share of good grazing). */
  desert: number;
  tundra: number;
  /** How long it keeps going without food, against a horse. */
  hardy: number;
  /** What a day's hire of it costs (copper). */
  hire: number;
}
export const MOUNTS: Record<MountKind, MountDef> = {
  horse: { trot: 0.5, gallop: 0.24, road: 0.62, rough: 0.78, kg: 135, sand: 1.35, snow: 1.3, desert: 0, tundra: 0.1, hardy: 1, hire: 10 },
  pony: { trot: 0.62, gallop: 0.34, road: 0.72, rough: 0.76, kg: 100, sand: 1.35, snow: 1.15, desert: 0, tundra: 0.3, hardy: 1.4, hire: 6 },
  mule: { trot: 0.72, gallop: 0.46, road: 0.76, rough: 0.78, kg: 150, sand: 1.25, snow: 1.25, desert: 0.1, tundra: 0.15, hardy: 1.5, hire: 6 },
  camel: { trot: 0.56, gallop: 0.3, road: 0.68, rough: 0.72, kg: 180, sand: 1, snow: 1.6, desert: 0.6, tundra: 0, hardy: 3, hire: 11 },
  reindeer: { trot: 0.64, gallop: 0.33, road: 0.74, rough: 0.74, kg: 95, sand: 1.6, snow: 1, desert: 0, tundra: 0.9, hardy: 1.4, hire: 7 },
};
export const isMount = (k: string): k is MountKind => k in MOUNTS;

/** Where each is bred and sold, by the year's warmest and coldest month (°C) and its rain (mm). */
export function bredHere(k: MountKind, c: { warm: number; cold: number; rain: number }): boolean {
  const dry = c.rain < 380 && c.warm > 20, cold = c.cold < -12 && c.warm < 16;
  if (k === 'camel') return dry;
  if (k === 'reindeer') return cold;
  return k === 'horse' ? !cold : true;
}

/** How a mount is, each from 0 to 100: fed and watered, its wind, its coat and feet; and how badly hurt. */
export interface MountState {
  fed: number;
  wind: number;
  coat: number;
  hurt: number;
  /** Lame until then (game seconds). */
  lame?: number;
  name: string;
  /** Hired: of which stables' town, what was left with them (copper), and the day it is paid to. */
  hire?: { site: string; town: string; deposit: number; day: number };
  /** Left at a stables: whose, and the day since when it is owed for. */
  stall?: { site: string; day: number };
}
export const fresh = (name: string): MountState => ({ fed: 90, wind: 100, coat: 85, hurt: 0, name });

/** Fed: lost an hour as it stands, and more as it is ridden; found an hour where the grazing is good. */
export const FED = { stands: 0.7, ridden: 1.4, grazes: 4 };
/** Its wind: lost a pace at a gallop (a wanderer's hundred and fifty metres, one in a hundred); lost an hour on the road; won back an hour at rest. */
export const WIND = { gallop: 0.11, road: 3, rests: 14 };
/** Its coat and feet: lost an hour ridden; a grooming (minutes, and what it does). */
export const COAT = { ridden: 2, groom: 20, by: 60 };
/** Below this much of each, it goes ill. */
export const POOR = { fed: 25, wind: 15, coat: 35 };
/** The chance an hour on the road that it goes lame: at its best, and for each thing amiss; off the road, twice. */
export const LAME = { base: 0.0008, coat: 0.012, wind: 0.01, fed: 0.004, days: [3, 9] as const };
/** Starved quite, what it suffers an hour; and what it mends an hour, fed and at rest. */
export const STARVES = 1.2, MENDS = 0.35;

export function lameChance(m: MountState, rough: boolean): number {
  return (LAME.base + (m.coat < POOR.coat ? LAME.coat : 0) + (m.wind < POOR.wind ? LAME.wind : 0) + (m.fed < POOR.fed ? LAME.fed : 0)) * (rough ? 2 : 1);
}

/** What makes it slower than it might be: its load, what ails it, and a rider who does not know how. */
export function ailSlow(k: MountKind, m: MountState, kg: number, riding: number): number {
  const over = Math.max(0, kg - MOUNTS[k].kg) / MOUNTS[k].kg;
  return (1 + over * 2) * (m.fed < POOR.fed ? 1.25 : 1) * (m.wind < POOR.wind ? 1.35 : 1) * (1 + Math.min(0.6, m.hurt / 120)) * (riding < 15 ? 1.15 : 1);
}

// ---- Fighting from the saddle -------------------------------------------------------------------------------

/** Striking down at one on foot, and being struck at; an unsteady seat takes from both, below this much Riding. */
export const SADDLE = { strike: 8, defend: 6, steady: 35 };
export const seat = (riding: number): number => Math.round(Math.min(0, (riding - SADDLE.steady) * 0.6));
/** Shooting or throwing from the saddle: harder by so much with no skill in Riding, less with more; and harder again at a gallop. */
export const shotFrom = (riding: number, gallop: boolean): number => -Math.round(Math.max(4, 32 - riding * 0.4) + (gallop ? 12 : 0));
/** A charge: after so many paces at a gallop straight at a foe, a blow surer and so much heavier; and with a spear or a lance. */
export const CHARGE = { paces: 4, sure: 12, heavy: 1.5, spear: 1.9 };
/** Keeping the saddle when struck: how hard, by the wound; and the part of blows that land on the mount instead. */
export const keepSeat = (sev: number): number => Math.round(Math.min(75, 12 + sev * 5));
export const MOUNT_STRUCK = 0.3, MOUNT_HURT = 4;
/** Over a fence or a hedge. */
export const LEAP_DC = 30;

// ---- The stables (copper) -----------------------------------------------------------------------------------

/** A night's keep; a feed and a rubbing down now; a smith and a horse-leech for one lame; what is left with them for a hire, and given for one sold, as shares of its price. */
export const STABLES = { night: 3, tend: 5, lame: 12, deposit: 0.5, sells: 0.45 };
