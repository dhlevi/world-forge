/**
 * A company of soldiers under the wanderer (docs/design/armies.md, stage A6; game/war/warband.ts): a captain's, whom the realm pays and feeds,
 * or the wanderer's own, hired out to whoever is at war; and the command of a whole army (game/war/command.ts). Numbers and words only.
 * Proposed numbers, to tune in play.
 */
export type Post = 'captain' | 'quartermaster' | 'sergeant' | 'surgeon' | 'scout' | 'smith';
export interface PostDef {
  name: string;
  trade: string;
  skill: string;
  /** Copper a day, before how good they are at it. */
  wage: number;
  about: string;
}
export const POSTS: Record<Post, PostDef> = {
  captain: { name: 'captain', trade: 'mercenary leader', skill: 'leadership', wage: 9, about: 'leads them in a battle if you do not, and keeps them in heart while you are away' },
  quartermaster: { name: 'quartermaster', trade: 'quartermaster', skill: 'stewardship', wage: 7, about: 'the food goes further, and is bought for less' },
  sergeant: { name: 'sergeant', trade: 'drillmaster', skill: 'polearms', wage: 6, about: 'drills them, every day, until they are as good as the sergeant' },
  surgeon: { name: 'surgeon', trade: 'field surgeon', skill: 'medicine', wage: 8, about: 'more of the hurt get up again, and sooner' },
  scout: { name: 'scout', trade: 'scout', skill: 'tracking', wage: 6, about: 'finds them the good roads, and sees what lies in wait for the wagons' },
  smith: { name: 'armourer', trade: 'armourer', skill: 'armorsmith', wage: 6, about: 'their arms and coats are kept mended, and turn more blows' },
};
export const POST_ORDER = Object.keys(POSTS) as Post[];
/** One of the wanderer's own companions stands in for a post nearly as well as they know the craft. */
export const STANDS_IN = 0.8;

/** The most who will follow one of so much Leadership; the fewest that are a company, for hire; and a captain's of a realm. */
export const mostFor = (lead: number): number => Math.min(150, Math.round(15 + lead * 1.5)), LEAST = 15;
export const granted = (lead: number, regard: number): number => Math.max(20, Math.min(60, Math.round(22 + Math.max(0, lead - 40) * 0.8 + Math.max(0, regard) * 0.3)));
/** Taking on a soldier: the coin in the hand, and arms and a coat; and what they want a day, by how good they are. */
export const BOUNTY = 12, ARMS = 20;
export const wageOf = (n: number): number => 2.4 + n * 0.02;
export const officerWage = (post: Post, n: number): number => Math.max(3, Math.round(POSTS[post].wage + (n - 40) / 10));
/** Those who would come, in a week, in a place of a size; and how good they are. */
export const offered = (pop: number, tier: string, r: number): number => Math.round((tier === 'village' ? 3 : Math.min(45, 6 + Math.sqrt(pop) * 0.17)) * (0.7 + r * 0.6));
export const GREEN = 18;

/** A day's food for one (copper, at the usual price); what a good quartermaster saves of it; living off the country: days of it for each, and what the country thinks. */
export const FOOD_COPPER = 1.2, FORAGE = { days: 3, regard: -12, mood: -2 };
export const saves = (n: number): number => 1 - 0.3 * Math.min(1, n / 60), cheaper = (n: number): number => 1 - 0.15 * Math.min(1, n / 60);

/** What a realm pays for them: copper a week for each, by how good they are, and what is said of them (0 to 100). And the terms. */
export const PRICE = (n: number, fame: number): number => (34 + n * 0.35) * (1 + fame * 0.006);
export const TERMS = [30, 60, 90];
export const FAME = { won: 5, lost: -2, served: 8, walked: -15 };
/** Their share of what lies on a field that is won (copper a head). */
export const PLUNDER = 5;

// ---- In heart, and out of it ---------------------------------------------------------------------------------
export const MOOD_START = 58, GRUMBLES = 40, DESERTS = 30, BREAKS = 14;
export const moodWord = (v: number): string => (v >= 72 ? 'in good heart' : v >= 50 ? 'content' : v >= GRUMBLES ? 'uneasy' : v >= DESERTS ? 'grumbling' : v >= BREAKS ? 'slipping away by night' : 'about to break');
export const DAY_MOOD = { hungry: -7, half: -2.5, unpaid: -1.2, near: 0.3, idle: -0.3 } as const;
/** They are paid by the week; owed for longer, they mind it. */
export const PAY_D = 7, IDLE_D = 30, HALF_D = 3;
export const HAPPENS = { won: 9, lost: -9, purse: 12, paid: 2, drill: -1 } as const;
export const DESERT_SHARE = 0.04;
/** What a soldier is worth in the line, against one of the army's own: by how good, in what heart, and the armourer. */
export const worth = (n: number, mood: number, smith: number): number => (0.5 + n / 70) * (0.6 + mood / 150) * (1 + Math.min(1, smith / 60) * 0.15);
export const qualityWord = (n: number): string => (n < 20 ? 'green' : n < 30 ? 'drilled' : n < 42 ? 'seasoned' : n < 55 ? 'veterans' : 'the best there are');

// ---- In a battle ----------------------------------------------------------------------------------------------
export interface Place {
  label: string;
  /** How much they count for there; the share of them hurt or dead; and how hard it is to lead them there. */
  weight: number;
  loss: number;
  dc: number;
}
export const PLACES: Record<'field' | 'storm' | 'wall', Record<string, Place>> = {
  field: {
    front: { label: 'In the front, in the middle', weight: 1.4, loss: 0.2, dc: 42 },
    flank: { label: 'Out on the flank, among the trees', weight: 1.2, loss: 0.13, dc: 50 },
    reserve: { label: 'Behind, to be sent for', weight: 0.6, loss: 0.05, dc: 30 },
  },
  storm: {
    ladders: { label: 'On the ladders, with the first', weight: 1.5, loss: 0.28, dc: 46 },
    gate: { label: 'At the gate, with the ram', weight: 1.1, loss: 0.16, dc: 40 },
    reserve: { label: 'Behind, to go in when there is an in', weight: 0.5, loss: 0.05, dc: 30 },
  },
  wall: {
    wall: { label: 'On the wall, where they will come', weight: 1.4, loss: 0.16, dc: 40 },
    gate: { label: 'Behind the gate', weight: 1.1, loss: 0.12, dc: 38 },
    reserve: { label: 'In the square, for whoever gets in', weight: 0.7, loss: 0.06, dc: 30 },
  },
};
/** Of those who fall, the share who are only hurt, by the surgeon; the days till they stand again; and an officer's chance to be one of them. */
export const onlyHurt = (surgeon: number): number => 0.45 + 0.3 * Math.min(1, surgeon / 60), HURT_D = 12, OFFICER_LOSS = 0.3;

// ---- The wagons -------------------------------------------------------------------------------------------------
/** The realm's wagons come so often, with so many days' food; told of so long before; and the chance they are taken, at home, in the enemy's land, and before a town. */
export const WAGONS = { every: 10, days: 14, told: 3, risk: { home: 0.12, abroad: 0.4, siege: 0.5 }, army: 8, armyLost: -4 };
/** What a guard sent to meet them takes from that; and the scout. */
export const GUARD = { men: 10, less: 0.28 }, scouted = (n: number): number => 0.15 * Math.min(1, n / 60);

// ---- Those who were not paid ---------------------------------------------------------------------------------------
/** They come for it, after so many days, and again; so many of them. */
export const GRUDGE = { first: [5, 14] as const, again: 20, men: [2, 4] as const, least: 20 };

// ---- An army ---------------------------------------------------------------------------------------------------------
/** What is thought of one who leads it (0 to 100): at the start, and by what happens; under the last, one is relieved. */
export const TRUST = { start: 55, took: 16, won: 11, lost: -18, thrown: -11, lifted: -8, idle: -0.5, idleAfter: 12, least: 20 };
export const trustWord = (v: number): string => (v >= 75 ? 'They would follow you anywhere, at court, as long as somebody else went first.' : v >= 50 ? 'You are well thought of at court.' : v >= 33 ? 'There are letters from court. They are polite.' : 'There are letters from court. They have stopped being polite.');
export interface Plan {
  label: string;
  dc: number;
  lean: number;
  good: string;
  ill: string;
}
/** How one means to fight it: the bolder, the harder to do, and the more there is in it, either way. */
export const PLANS: Record<'field' | 'storm', Record<string, Plan>> = {
  field: {
    stand: { label: 'Stand on the rise, and let them come', dc: 32, lean: 0.07, good: 'They come, and it is uphill, and it goes on being uphill.', ill: 'They do not come. They go round.' },
    wings: { label: 'Weight the wings, and close on them', dc: 46, lean: 0.14, good: 'The middle gives, as it was told to, and the two ends meet behind them like a door.', ill: 'The middle gives, as it was told to, and goes on giving.' },
    dawn: { label: 'Go at them in the dark, before they have eaten', dc: 58, lean: 0.24, good: 'They are in their shirts.', ill: 'It is very dark. A good part of your army attacks another part of it.' },
  },
  storm: {
    all: { label: 'All along the wall at once', dc: 34, lean: 0.05, good: 'They have not men enough to be everywhere, and you have.', ill: 'They do not need to be everywhere. They only need to be where the ladders are.' },
    feint: { label: 'Make a noise at the gate, and go in by the mill', dc: 48, lean: 0.12, good: 'By the time they have understood the gate there are four hundred men by the mill.', ill: 'They know about the mill.' },
    night: { label: 'By night, with no horns, and everyone\'s boots off', dc: 60, lean: 0.2, good: 'The first they hear of it is their own bell.', ill: 'Somebody has kept his boots on.' },
  },
};
/** How near the towns are that an army may be sent to (km), and how many are offered. */
export const REACH_KM = 260, TARGETS = 7;
/** Food got by stripping the country (days), and what it is thought of. */
export const STRIP = { food: 8, regard: -25, every: 10 };
