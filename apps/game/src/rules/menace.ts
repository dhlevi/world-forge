/**
 * Great foes (docs/design/quests.md, The Big Bad): someone or something whose work goes forward day by day whether or not the
 * wanderer lifts a hand, and changes the country about as it does. Here are its kinds, what each step of theirs is, and the numbers;
 * game/story/menaces.ts keeps those at work in a world. A new kind is a new entry in `KINDS`. Proposed numbers, to tune in play.
 */

export type Kind = 'warlord';
/** How it ended: brought down by the wanderer, by another in the trade, or by the realm; come to nothing; or had its way, and fell apart in time. Its place taken by the wanderer (game/story/reign.ts); and, the wanderer's own, left, or made a crown. */
export type Over = 'you' | 'rival' | 'realm' | 'nothing' | 'spent' | 'taken' | 'left' | 'crowned';

export interface Step {
  /** Days before the next. */
  days: number;
  /** The journal's word for it. */
  word: string;
  /** What is said of it as it comes ({name}, {by}, {town}, {He}, {he}, {his}). */
  told: string;
  /** What is said of it while it lasts. */
  talk: string[];
  /** What it does to the market of the town it is upon: food's price and arms' multiplied by, its condition moved by. */
  food: number;
  arms: number;
  cond: number;
}

/** The country about the wanderer, as it bears on who rises in it. */
export interface Country {
  /** Of a warlike people; and its realm at war. */
  warlike: boolean;
  war: boolean;
}

export interface KindDef {
  word: string;
  /** How often it comes, against the rest: 1, a warlord in a quiet country. What is to end the world should be a small part of that. */
  often: (c: Country) => number;
  by: string[];
  steps: Step[];
}

const S = (days: number, word: string, told: string, talk: string[], food: number, arms: number, cond: number): Step => ({ days, word, told, talk, food, arms, cond });

export const KINDS: Record<Kind, KindDef> = {
  warlord: {
    word: 'a warlord',
    often: (c) => (c.warlike ? 3 : 1) + (c.war ? 1 : 0),
    by: ['the Red Ox', 'Ironwake', 'Crowfeeder', 'the Widower', 'Old Mercy', 'the Tollman', 'Blackthorn', 'the Hangman\'s Son', 'the Reeve', 'Cold Supper', 'the Long Man'],
    steps: [
      S(6, 'gathering men', '', ['There are fewer outlaws on the roads about {town} this month, and nobody likes it. Somebody is feeding them.', 'A man they call {by} is paying in silver for anyone who can hold a spear, and does not ask what they did before.'], 1, 1.05, -2),
      S(11, 'taking toll of the roads', '{name}, called {by}, has put {his} men on the roads about {town}. Nobody passes without paying.', ['{name}, called {by}, has men on every road out of {town}. They have a tally-stick, and write out receipts.', 'The carters will not leave {town} now but in tens, for fear of {by}.'], 1.12, 1.15, -7),
      S(12, 'burning villages', 'Smoke has been seen from the walls of {town}: {name}, called {by}, has begun on the villages.', ['{by} sends a man ahead with a loaf and a torch, and asks a village which it would rather. That is what they say.', 'Half of those sleeping in the churches of {town} had roofs of their own before {by} came.'], 1.25, 1.3, -14),
      S(12, 'holding the country about', '{name}, called {by}, has taken people from the villages about {town}, and sits behind a palisade like a lord.', ['{by} holds the country about {town} now, all but the walls. {He} has begun to hang people for poaching.', 'You can buy your cousin back from {by}, if you have the price of a cousin.'], 1.4, 1.4, -20),
      S(10, 'marching on the town', '{name}, called {by}, has sent to {town} to say when {he} means to dine there.', ['They are carrying stones up to the walls of {town}. {by} is coming, and has said which day.', 'Nobody in {town} buys green cheese any more. Think about it.'], 1.7, 1.6, -28),
    ],
  },
};
/** When it has had its way: what is said, and what it does to the market. */
export const WON: Step = S(90, 'master of the town', '{name}, called {by}, has taken {town}. The council handed over the keys on a cushion.', ['{by} is master of {town}. The taxes are the same, but the collectors knock harder.', 'They say {by} has had {his} portrait begun, in {town}, and that the painter is on his third day without sleep.'], 1.35, 1.3, -24);

/**
 * How they are spaced (from play, 24 December 2026): one clock for all the kinds, so that a world with more kinds in it has not more of
 * them at once. After one near the wanderer has ended, days of quiet, a year at the most and a season at the least in a quiet country; the
 * fewer the more there is to breed them there (`often`, summed over the kinds). Then one comes, and which kind is by the same measure.
 */
export const QUIET_D: [number, number] = [120, 365];
/** The first in a life, by the same measure: a few days on in a warlike country, weeks in a quiet one. */
export const FIRST_D: [number, number] = [6, 30];
/** The chance in a day of one far off, heard of and no more. */
export const FAR_DAY = 0.004;
const oftenIn = (c: Country): number => (Object.keys(KINDS) as Kind[]).reduce((n, k) => n + KINDS[k].often(c), 0);
/** The days until the next (`u`: 0 to 1, drawn once for each). */
export const quietDays = (c: Country, u: number, first = false): number => {
  const [a, b] = first ? FIRST_D : QUIET_D;
  return (a + u * (b - a)) / Math.max(1, oftenIn(c));
};
/** Which kind it is. */
export function kindIn(c: Country, u: number): Kind {
  let x = u * oftenIn(c);
  for (const k of Object.keys(KINDS) as Kind[]) if ((x -= KINDS[k].often(c)) < 0) return k;
  return 'warlord';
}
/** How near (km) the town one is upon may be, at the least and the most; where none is so near, the next about; and a far one's. */
export const NEAR_KM: [number, number] = [0, 90], WIDER_KM: [number, number] = [90, 180], FAR_FROM: [number, number] = [180, 500];
/** How far (km) it is spoken of, its notices are put up, and its men sit on the roads of other towns (from its fourth step). */
export const TOLD_KM = 110, POSTED_KM = 70, REACH_KM = 35;

/** Its strength: at first, more with each step, the most; and the least with which it can take a town. */
export const STRENGTH = { first: 40, step: 14, most: 100, takes: 55 };
/** What each thing done against it takes from its strength, and the days it is set back. */
export const BLOWS: Record<string, [number, number]> = {
  lieutenant: [18, 7], raid: [10, 4], bb_stores: [12, 5], bb_taken: [8, 3], bb_bar: [8, 4], bb_gate: [30, 12], rival: [6, 2],
};
/** Days between raids on the villages (the least, and as many again); between one adventurer's trying for it and the next; how long an end is remembered, and a burnt village stands half empty. */
export const RAID_D = 5, TRY_D = 7, PAST_D = 120, EMPTY_D = 40;
/** The part of a burnt village's people who are gone from it. */
export const GONE = 0.45;

/** How many are at its hold, and at a lieutenant's camp, by its strength. */
export const holdMen = (strength: number): number => Math.max(3, Math.min(9, Math.round(strength / 11)));
export const campMen = (strength: number): number => Math.max(2, Math.min(5, Math.round(strength / 20)));

/** The chance another in the trade, gone after it, brings it down: by their skill and band against its strength. */
export const triesFor = (skill: number, band: number, strength: number): number => Math.max(0.04, Math.min(0.6, (skill + 10 * (band - 1) + 25 - strength) / 110));
