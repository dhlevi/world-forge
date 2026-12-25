/**
 * Great foes (docs/design/quests.md, The Big Bad): someone or something whose work goes forward day by day whether or not the
 * wanderer lifts a hand, and changes the country about as it does. Here are its kinds, what each step of theirs is, and the numbers;
 * game/story/menaces.ts keeps those at work in a world. A new kind is a new entry in `KINDS`. Proposed numbers, to tune in play.
 */

export type Kind = 'warlord';
/** How it ended: brought down by the wanderer, by another in the trade, or by the realm; come to nothing; or had its way, and fell apart in time. */
export type Over = 'you' | 'rival' | 'realm' | 'nothing' | 'spent';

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

export interface KindDef {
  word: string;
  by: string[];
  steps: Step[];
}

const S = (days: number, word: string, told: string, talk: string[], food: number, arms: number, cond: number): Step => ({ days, word, told, talk, food, arms, cond });

export const KINDS: Record<Kind, KindDef> = {
  warlord: {
    word: 'a warlord',
    by: ['the Red Ox', 'Ironwake', 'Crowfeeder', 'the Widower', 'Old Mercy', 'the Tollman', 'Blackthorn', 'the Hangman\'s Son', 'the Reeve', 'Cold Supper', 'the Long Man'],
    steps: [
      S(9, 'gathering men', '', ['There are fewer outlaws on the roads about {town} this month, and nobody likes it. Somebody is feeding them.', 'A man they call {by} is paying in silver for anyone who can hold a spear, and does not ask what they did before.'], 1, 1.05, -2),
      S(11, 'taking toll of the roads', '{name}, called {by}, has put {his} men on the roads about {town}. Nobody passes without paying.', ['{name}, called {by}, has men on every road out of {town}. They have a tally-stick, and write out receipts.', 'The carters will not leave {town} now but in tens, for fear of {by}.'], 1.12, 1.15, -7),
      S(12, 'burning villages', 'Smoke has been seen from the walls of {town}: {name}, called {by}, has begun on the villages.', ['{by} sends a man ahead with a loaf and a torch, and asks a village which it would rather. That is what they say.', 'Half of those sleeping in the churches of {town} had roofs of their own before {by} came.'], 1.25, 1.3, -14),
      S(12, 'holding the country about', '{name}, called {by}, has taken people from the villages about {town}, and sits behind a palisade like a lord.', ['{by} holds the country about {town} now, all but the walls. {He} has begun to hang people for poaching.', 'You can buy your cousin back from {by}, if you have the price of a cousin.'], 1.4, 1.4, -20),
      S(10, 'marching on the town', '{name}, called {by}, has sent to {town} to say when {he} means to dine there.', ['They are carrying stones up to the walls of {town}. {by} is coming, and has said which day.', 'Nobody in {town} buys green cheese any more. Think about it.'], 1.7, 1.6, -28),
    ],
  },
};
/** When it has had its way: what is said, and what it does to the market. */
export const WON: Step = S(90, 'master of the town', '{name}, called {by}, has taken {town}. The council handed over the keys on a cushion.', ['{by} is master of {town}. The taxes are the same, but the collectors knock harder.', 'They say {by} has had {his} portrait begun, in {town}, and that the painter is on his third day without sleep.'], 1.35, 1.3, -24);

/** Not before this many days of a life; the chance of one in a day after that, near, and far off; and days of peace after one has ended. */
export const BEGINS_D = 14, NEAR_DAY = 0.03, FAR_DAY = 0.008, PEACE_D = 60;
/** How near (km) the town one is upon may be, at the least and the most; and a far one's. */
export const NEAR_KM: [number, number] = [0, 90], FAR_FROM: [number, number] = [180, 500];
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
