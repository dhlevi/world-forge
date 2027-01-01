/**
 * The wanderer in a great foe's place, and after it a crown (docs/design/great-foes.md, Taking its place; game/story/reign.ts): what each thing
 * done brings in, and how much the leaders of the country want it stopped. Proposed numbers, to tune in play.
 */
import { garrisonOf } from './war';

/** The fewest men who can sit on a town's roads; and how hard it is to have a dead man's men look at you and not at each other: for one they know, and a stranger. */
export const LEAST = 20, CLAIM = { known: 28, stranger: 46 };
/** How many of them stay. */
export const stays = (strength: number): number => Math.round(12 + strength * 0.42);
export const NAMES = ['the Stranger', 'the Guest', 'Nobody\'s Child', 'the Late Arrival', 'the New Man', 'the Other One', 'the Lodger', 'Small Change'];

/** What the roads about a town bring in a day (copper), with men enough on them; more for each village that pays; and when the town itself pays. */
export const tollOf = (pop: number, men: number, paying: number): number => Math.round((90 + Math.sqrt(pop) * 4.5) * Math.min(1, men / 40) * (1 + 0.12 * paying));
export const taxOf = (pop: number): number => Math.round(Math.sqrt(pop) * 7);

/** How much one is wanted dead (0 to 100), for each thing, and what wears off in a day. */
export const DREAD = { toll: 12, tithe: 4, burn: 10, shelter: 1, town: 25, loot: 15, beaten: 4, crown: 10, day: -0.35 };
export const dreadWord = (v: number): string => (v >= 75 ? 'There is not a lord in the country who does not say your name before he goes to sleep. They are all sending somebody.' : v >= 50 ? 'The lords of the country have sat down in one room about you, which they have not done for anything else.' : v >= 25 ? 'There is a price on you, and it has gone up twice.' : 'You are known of. There is a price on you, and it is not very much.');
/** Days until somebody next comes: the more one is wanted, the sooner. */
export const comesIn = (dread: number, u: number): number => Math.max(3, (17 - dread / 7) * (0.7 + u * 0.6));
/** From so much dread, those who come to kill; and the realm's soldiers, so many. */
export const HEROES = 30, COLUMN = 45;
export const columnOf = (dread: number, men: number, u: number): number => Math.round(Math.max(25, men * (0.55 + dread / 160 + u * 0.35)));

/** What a village gives, taken, burnt for it, or paying to be let alone (copper, the least and as much more; days of food for each man). */
export const VILLAGE = { tithe: [50, 50, 3], burn: [110, 90, 6], shelter: [0, 0, 1] } as const;
/** Days between one village and the next. */
export const REST_D = 2;

/** Those who would stand on a town's wall against a band of outlaws: the watch, and whoever has a spear; fewer, for each village about it that is no longer its own. */
export const watchOf = (pop: number, tier: string, villages: number): number => Math.round(Math.max(30, garrisonOf(pop, tier) * 0.38) * Math.max(0.6, 1 - 0.08 * villages));
/** A wall is worth so many times the men on it; with a gate open, it is not. The price of a gate, and how hard it is to find the man. */
export const WALLED = 1.7, GATE = { coin: 200, dc: 44 };
/** What is in a town, for those who take it (copper). */
export const lootOf = (pop: number): number => Math.round(300 + Math.sqrt(pop) * 16);

// ---- Those nearest to one ------------------------------------------------------------------------------------
/** How true a captain is (0 to 100): at first, his men's and one's own; where it drifts to; what moves it; when they begin to think; and the chance, each day after. */
export const TRUE = { his: 42, own: 64, drift: 46, gift: 16, won: 6, lost: -9, unpaid: -2.5, loot: 10, thinks: 32, day: 0.06 };
export const GIFT = 80;
export const trueWord = (v: number): string => (v >= 65 ? 'would stand in a door for you' : v >= 45 ? 'is with you' : v >= TRUE.thinks ? 'counts your mistakes aloud' : 'has begun to eat alone');

// ---- A crown -----------------------------------------------------------------------------------------------------
export type Tax = 'light' | 'fair' | 'hard';
/** What a town pays in a week, by how hard it is asked; and what it does to the town's temper in a week. */
export const TAX: Record<Tax, { rate: number; temper: number }> = { light: { rate: 18, temper: -6 }, fair: { rate: 32, temper: 0 }, hard: { rate: 50, temper: 7 } };
export const taxWeek = (pop: number, t: Tax): number => Math.round(Math.sqrt(pop) * TAX[t].rate);
/** An army's keep, a week, for each man. */
export const KEEP = 0.8;
/** More of them called up: so many at a time, for so much each, up to so many times what the army set out with; and what the towns think of it. */
export const LEVY = { men: 100, coin: 8, most: 2, temper: 5 };
/** How unruly a town is (0 to 100) newly taken, where it settles, and when it may rise, each week. */
export const TEMPER = { taken: 55, rests: 20, drift: 0.12, war: 2, rises: 70, chance: 0.15, feast: -20 };
export const temperWord = (v: number): string => (v >= 70 ? 'near rising' : v >= 50 ? 'sullen' : v >= 30 ? 'quiet' : 'content');
export const FEAST = (pop: number): number => Math.round(40 + Math.sqrt(pop) * 2);
/** A peace asked for: what it costs, the chance it is taken, by how the two sides stand, and how often one may ask (days). */
export const PEACE = (enemyTowns: number): number => 400 + 80 * Math.min(20, enemyTowns);
export const peaceFor = (mine: number, theirs: number, months: number): number => Math.max(0.08, Math.min(0.85, 0.2 + 0.35 * Math.min(1.5, mine / Math.max(1, theirs)) + 0.05 * Math.min(6, months)));
export const ASK_D = 10;
