/**
 * The crew of a ship of one's own (docs/design/water.md, W6d): the posts aboard and what each is for, what hands ask, the
 * stores they eat, and their humour, from good heart to mutiny. Numbers and words only; the rest is game/water/crew.ts.
 * Proposed numbers, to tune in play.
 */
import type { Hull } from './own-ship';
import type { Role } from './ship';

export type Post = 'mate' | 'helm' | 'cook' | 'surgeon' | 'carpenter' | 'boatswain' | 'hand';
export interface PostDef {
  name: string;
  trade: string;
  /** What they do on deck (rules/ship.ts). */
  role: Role;
  /** The skill it is done with, for one of the wanderer's company who stands in. */
  skill: string;
  /** Copper a day, before their skill and what labour costs in the port. */
  wage: number;
  about: string;
}
export const POSTS: Record<Post, PostDef> = {
  mate: { name: 'mate', trade: 'ship\'s mate', role: 'mate', skill: 'sailing', wage: 7, about: 'stands for you: keeps them in heart, and works the ship through a storm if you are below' },
  helm: { name: 'helmsman', trade: 'helmsman', role: 'helm', skill: 'sailing', wage: 5, about: 'the ship goes faster, and takes less harm in a storm' },
  boatswain: { name: 'boatswain', trade: 'boatswain', role: 'hand', skill: 'sailing', wage: 5, about: 'keeps them to their work, and drills them for a fight' },
  carpenter: { name: 'carpenter', trade: 'ship\'s carpenter', role: 'hand', skill: 'carpentry', wage: 5, about: 'mends the ship a little every day' },
  surgeon: { name: 'surgeon', trade: 'ship\'s surgeon', role: 'hand', skill: 'medicine', wage: 8, about: 'the hurt and the sick are sooner on their feet, you among them' },
  cook: { name: 'cook', trade: 'ship\'s cook', role: 'cook', skill: 'cooking', wage: 4, about: 'the stores go further, and everyone is the happier' },
  hand: { name: 'sailor', trade: 'sailor', role: 'hand', skill: 'sailing', wage: 3, about: 'hauls, scrubs and climbs' },
};
export const POST_ORDER = Object.keys(POSTS) as Post[];
/** Hands a hull wants to be worked as she should be, and the most she has bunks for. */
export const WANTS: Record<Hull, number> = { boat: 3, cog: 7, carrack: 12 }, BUNKS: Record<Hull, number> = { boat: 5, cog: 11, carrack: 18 };
/** The least that will take her out at all: two, or so much of what she wants. */
export const leastFor = (h: Hull): number => Math.max(2, Math.ceil(WANTS[h] * 0.4));

/** What one asks a day: by the post, how good they are at it, and labour's price there. */
export const wageFor = (post: Post, n: number, labour = 1): number => Math.max(2, Math.round((POSTS[post].wage + (post === 'hand' ? 0 : (n - 40) / 12)) * labour));

/** One of the company standing in for a post does it nearly as well as they know the craft. */
export const STANDS_IN = 0.8;
/** Her way, by how fully she is manned (0 to 1) and the one at the helm (0: whoever is free). */
export const crewWay = (manned: number, helm: number): number => (0.5 + 0.5 * Math.min(1, manned)) * (0.92 + 0.16 * Math.min(1, helm / 60));
/** How much worse a storm is for her, short of hands; and better, for a good helmsman. */
export const stormHarm = (manned: number, helm: number): number => (1.5 - 0.5 * Math.min(1, manned)) * (1.1 - 0.3 * Math.min(1, helm / 60));
/** The chance the mate brings her through a storm as if the wanderer had been at the ropes. */
export const mateHolds = (n: number): number => Math.min(0.85, n / 75);
/** What a carpenter mends in a day, and how sound they can make her without a yard. */
export const patchDay = (n: number): number => 0.001 + n / 8000, PATCH_TO = 0.9;
/** How much sooner the hurt are up, with a surgeon aboard. */
export const healsBy = (n: number): number => 1 + Math.min(1, n / 60);

// ---- Stores ---------------------------------------------------------------------------------------

/** Days of one's food and water in a lot of the hold, and what a day's costs (copper) at the usual price of food. */
export const RATIONS_LOT = 30, RATION_COPPER = 1.2;
/** What of a day's stores is eaten, with a cook; and at anchor, where there is water to be fetched and fish. */
export const cookSaves = (n: number): number => 1 - 0.3 * Math.min(1, n / 60), ANCHOR_EATS = 0.5;
/** Rations are cut to half with less than so many days left. */
export const SHORT_DAYS = 3;
/** What a hand takes in a day at the lines (kg, the least and as much again), and how many days of one's food a kilogram of fish is. */
export const LINES_KG: [number, number] = [0.8, 1.4], FISH_DAYS = 0.7;
/** Days with nothing to eat before they begin to die of it, and the chance of it each day after. */
export const STARVES = 7, STARVE_CHANCE = 0.25;

// ---- Raised to a post --------------------------------------------------------------------------------

/** A sailor raised to a post begins with a part of what they know of ropes, and a turn of their own for it; and learns it, day by day, so far. */
export const RAISED_MOST = 60, RAISED_DAY = 0.25, RAISED_MOOD = 45;
export const raisedTo = (post: Post, n: number, turn: number): number => Math.round(POSTS[post].skill === 'sailing' ? n * 0.75 + turn * 8 : 6 + turn * 26);

// ---- Humour ---------------------------------------------------------------------------------------

/** From 0 (a knife in the hand) to 100 (they sing). */
export const MOOD_START = 60, GRUMBLES = 40, DESERTS = 25, ANGRY = 25, MUTINY = 24;
export const DESERT_CHANCE = 0.35, MUTINY_CHANCE = 0.35;
export const moodWord = (v: number): string => (v >= 72 ? 'in good heart' : v >= 50 ? 'content' : v >= GRUMBLES ? 'uneasy' : v >= ANGRY ? 'grumbling' : 'ugly');
/** What a day does to it. */
export const DAY_MOOD = { hungry: -8, half: -3, unpaid: -3, long: -1, short: -1.5, noCook: -0.6, port: 1.5 } as const;
/** Days at sea before they long for a port. */
export const LONG_DAYS = 25;
/** What happens, and what it does to it. */
export const HAPPENS = { storm: -2, badStorm: -6, held: 9, lost: -14, death: -7, saved: 6, sickness: -3, drunk: 12, purse: 12, paid: 2 } as const;
/** A night ashore, stood them (copper a head), and how often it is worth anything (days); and a purse shared out: so many days' pay. */
export const DRINK = 4, DRINK_EVERY = 7, PURSE_DAYS = 7, PURSE_EVERY = 14;
/** Days they give one who has talked them round, or promised. */
export const TRUCE = 10;
/** Days a crew left in harbour go unpaid before they drift away. */
export const DRIFTS = 21;

export type Cause = 'hungry' | 'half' | 'unpaid' | 'long' | 'short' | 'noCook' | 'low';
export const GRIPES: Record<Cause, string[]> = {
  hungry: ['I boiled my belt last night. It was not a good belt.', 'There is nothing left but the smell of the barrel. We have been taking turns at it.'],
  half: ['Half a biscuit. The weevils had the other half, and they looked better for it than I do.', 'You can see the bottom of the bread cask. I do not like the look of it.'],
  unpaid: ['I have a pocket for money. I keep it empty, out of respect for you.', 'My wages are ashore, I am told. So I have been thinking of joining them.'],
  long: ['I dreamt of a tree. Only a tree, standing there. I woke up weeping.', 'How long is it since we saw a port? I have forgotten how to walk uphill.'],
  short: ['There are not hands enough for her. I slept two hours, and I was hauling in the dream.', 'I am doing the work of two, and neither of us is any good at it.'],
  noCook: ['It was my turn at the pot. I am sorry. I am very sorry.', 'We want a cook. We have wanted one since Tuesday\'s soup.'],
  low: ['It is nothing. It is the weather, and the food, and the ship, and you.', 'I have sailed with worse. He drowned.'],
};
export const PRAISE = ['I have had worse berths. I have had worse beds ashore, come to that.', 'She is a good ship, and we are paid. I keep waiting to hear what is wrong with it.', 'Ask me when it rains. But today, yes: well enough.'];
/** What they say as they come at the wanderer, by what weighs on them most. */
export const DEMANDS: Record<Cause, string> = {
  hungry: 'We are starving', half: 'We will not be starved to death by inches', unpaid: 'We have worked for nothing long enough', long: 'We want a port, and we want it now', short: 'We are worked to the bone', noCook: 'We have had enough', low: 'We have had enough of you',
};
