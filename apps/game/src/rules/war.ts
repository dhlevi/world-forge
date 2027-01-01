/**
 * The numbers of the realms' wars (docs/design/armies.md, stage A1; game/war/campaigns.ts): how many armies a realm sends out and how many
 * men are in them, what they eat, how fast they go, how a battle and a siege go, and what a peace gives back. Proposed numbers, to tune in play.
 */

/** An army's food (days of it) and its spirit (0 to 100), as it sets out; and what it makes good again at home, a day. */
export const FOOD_FULL = 40, SPIRIT_FULL = 70, REST = { food: 5, spirit: 2, men: 0.02 };
/** It eats a day of food a day; so much of that is found in the enemy's country as it goes, and as it sits before a town. */
export const FORAGE = { march: 0.5, siege: 0.75 };
/** With this little food, or this little spirit, it turns for home. */
export const TURN = { food: 4, spirit: 22 };
/** Starving: the men and the spirit it loses a day. Fewer men than this, and it is an army no more. */
export const STARVE = { men: 0.02, spirit: 5 }, LEAST_MEN = 120;
/** What an army marches in a day (km), by road and by sea. */
export const MARCH_KM = 22, SAIL_KM = 110;

/** A realm's armies when it goes to war, by the towns it has; and the men of each, of its people. */
export const armiesOf = (towns: number): number => (towns <= 0 ? 0 : towns < 8 ? 1 : towns < 30 ? 2 : 3);
export const menOf = (people: number, armies: number): number => Math.round(Math.max(250, Math.min(14000, (people * 0.009) / Math.max(1, armies))));
/** An army broken is raised again after so many days, while the realm has lost less than this many times the men it first sent. */
export const RAISED_AGAIN_D = 90, BLED = 2;

/** The men who hold a town, and what its walls are worth to them. */
export const garrisonOf = (pop: number, tier: string): number => Math.round(Math.max(120, pop * (tier === 'city' ? 0.05 : 0.045)));
export const WALLS = 3;
/** The days a town can eat with its gates shut (r from 0 to 1). */
export const storesOf = (r: number, harvest: number): number => Math.round((45 + r * 90) * Math.max(0.6, Math.min(1.2, harvest)));

/** What an army is worth in the field: its men, by their spirit, and the day's luck (r from 0 to 1). */
export const worth = (men: number, spirit: number, r: number): number => men * (0.55 + spirit / 130) * (0.75 + 0.5 * r);

export interface Fought {
  /** The share of its men each side loses, and whether the first has the field. */
  won: boolean;
  a: number;
  b: number;
}
/** A battle in the open between two armies; `luck`: three rolls from 0 to 1; `lean`: what somebody in it has added to a side (rules/battle.ts). The closer it was, the more the winner pays. */
export function fight(a: { men: number; spirit: number }, b: { men: number; spirit: number }, luck: [number, number, number], lean: [number, number] = [0, 0]): Fought {
  const x = worth(a.men, a.spirit, luck[0]) * (1 + lean[0]), y = worth(b.men, b.spirit, luck[1]) * (1 + lean[1]), won = x >= y, close = Math.min(x, y) / Math.max(x, y, 1);
  const win = 0.03 + 0.12 * close, lose = 0.16 + 0.2 * luck[2];
  return won ? { won, a: win, b: lose } : { won, a: lose, b: win };
}

/** A day of a siege: whether the walls are stormed today, the chance that the storming carries them, and that a town with nothing left to eat opens its gates. */
export function stormToday(men: number, spirit: number, garrison: number, days: number, r: number): boolean {
  return days >= 25 && spirit > 45 && men > garrison * 3 && r < 0.012 + Math.min(0.02, days / 5000);
}
export const stormChance = (men: number, spirit: number, garrison: number): number => Math.max(0.05, Math.min(0.8, (men * (0.55 + spirit / 130)) / (garrison * WALLS * 2.6)));
/** The men a storming costs, carried or thrown back; and the chance the town is sacked, stormed or starved out. */
export const STORM = { won: 0.12, lost: 0.2 }, SACK = { storm: 0.4, yield: 0.08 }, YIELD_DAY = 0.05;
/** Whether an army thinks a town can be had. */
export const dares = (men: number, garrison: number): boolean => men > garrison * 2;

/** Having taken a town an army stays in it so many days; and past this latitude none sets out from its own towns in the winter months. */
export const STAYS_D = 45, WINTER_LAT = 28;
export function winter(doy: number, lat: number): boolean {
  const d = ((lat < 0 ? doy + 182 : doy) % 365 + 365) % 365;
  return Math.abs(lat) > WINTER_LAT && (d >= 320 || d < 65);
}

/** A realm's name as it is spoken of in a sentence ("the Kingdom of Ash", "Ruchsolek Raj"). */
export const spoken = (name: string): string => (/ of /.test(name) && !/^the /i.test(name) ? `the ${name}` : name);

/** At the peace, each town taken is given back by this chance: by the side that had the better of it, and by the other. */
export const GIVEN_BACK = { better: 0.5, worse: 0.9 };
/** What brings the peace on, added to each month's chance: a third of a realm's towns gone, and a realm bled white. */
export const STRAIN = { towns: 0.2, blood: 0.12 };

/** A month's chance that a town held by a stranger rises (while its old realm stands, and when it is gone); and that a town of an unruly realm breaks away. */
export const RISING = { held: 1 / 150, gone: 1 / 90 }, BREAK_MONTH = 1 / 1500, UNRULY = 0.4;
/** How long a sack is felt, and a peace with a new lord is uneasy (days). */
export const SACK_D = 730, UNEASY_D = 180;

// ---- What a war leaves (stage A2; game/war/aftermath.ts) ------------------------------------------------------

/** An army that sits down before a town burns the villages about it: how likely, and how many of them. */
export const RAID = { chance: 0.6, of: 0.35 };
/** The houses burnt when a town is sacked, and when a village is; of those spared, the share whose people have gone; and how long till all is made good (days). */
export const BURNT = { town: 0.3, village: 0.75 }, GONE = 0.25, HEALS = { town: SACK_D, village: 900 };
/** One burnt village in so many is never lived in again; and from so many days on, the grass has it. */
export const LEFT = 0.3, GRASS_D = 400;
/** How ill a place still is after so many days: 1 at first, 0 when all is made good. */
export const ill = (days: number, heals: number): number => Math.max(0, Math.min(1, 1 - Math.max(0, days) / heals));
/** Those the wanderer knows in a place struck: how likely each goes, at most how many; what they make in a day (km), and the days before they set out and find a roof. */
export const UPROOT = { chance: 0.7, most: 10, km: 18, days: 4 };
/** How warmly (or ill) someone must think of the wanderer to count as known; and how warmly to write. */
export const KNOWN = 12, WRITES = 5;
/** People are on the roads within so far of a place struck, for so many days; and a new lord's soldiers stand in a town so long. */
export const ROADS = { km: 80, days: 45 }, SOLDIERS_D = 180;
/** What the men on the wall want to let someone by (copper), and the portions of food that will do as well. */
export const LET_IN = { coin: 60, food: 3 };
