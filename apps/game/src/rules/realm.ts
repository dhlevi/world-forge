/**
 * How a realm is ruled (docs/design/kingdoms.md; game/war/rule.ts): its laws, those who hold its towns, and who follows when its ruler dies. The same for the
 * realms of the world and for one of the wanderer's. Numbers and words; proposed numbers, to tune in play.
 */
import type { Value, Values } from './values';

type Holds = Partial<Record<Value, number>>;
// ---- Laws -------------------------------------------------------------------------------------------------------------
export interface Laws { tax: 'light' | 'fair' | 'hard'; levy: 'none' | 'some' | 'all'; magic: 'free' | 'custom' | 'banned'; faith: 'any' | 'custom' | 'one'; justice: 'mild' | 'custom' | 'harsh' }
export type LawId = keyof Laws;
export const PLAIN_LAWS: Laws = { tax: 'fair', levy: 'some', magic: 'custom', faith: 'custom', justice: 'custom' };
export interface LawDef {
  name: string;
  opts: Record<string, {
    /** As it is done; as it is (a line of an account), where it is out of the way; and what is said when it is cried. */
    label: string; is: string; cried: string;
    /** What it does to the temper of a town in a week; whom it pleases (for, or against). */
    temper: number; holds: Holds;
  }>;
}
export const LAWS: Record<LawId, LawDef> = {
  tax: { name: 'Taxes', opts: {
    light: { label: 'Make the taxes light', is: 'The taxes are light.', cried: 'There is some cheering, and then somebody asks what the catch is.', temper: -6, holds: { mercy: 0.5, gain: -0.5 } },
    fair: { label: 'Make the taxes fair', is: '', cried: 'Everybody complains, and nobody means it.', temper: 0, holds: { law: 0.3, honesty: 0.3 } },
    hard: { label: 'Make the taxes hard', is: 'The taxes are hard.', cried: 'Nobody says anything. They are all looking at the crier, who is not paid for this.', temper: 7, holds: { gain: 0.6, mercy: -0.8 } },
  } },
  levy: { name: 'The army', opts: {
    none: { label: 'Take none but those who ask to come', is: 'Nobody is taken for a soldier who does not ask to be.', cried: 'The sergeants go home. Some of them have to be told where that is.', temper: -2, holds: { mercy: 0.6, glory: -0.5 } },
    some: { label: 'Take one man from each ten houses', is: '', cried: 'It is what it has always been. They draw straws, and the same man always holds the straws.', temper: 0, holds: { law: 0.2 } },
    all: { label: 'Take one from every house', is: 'One is taken for a soldier from every house.', cried: 'By evening there is not a man in the street who is not limping.', temper: 5, holds: { glory: 0.7, mercy: -0.6, loyalty: 0.3 } },
  } },
  magic: { name: 'Magic', opts: {
    free: { label: 'Let magic be', is: 'Magic is nobody\'s business here but the mage\'s.', cried: 'Three people come out of their houses, for the first time in years, and look at the sky.', temper: 1, holds: { faith: -0.8, law: -0.2 } },
    custom: { label: 'Leave magic to the custom of each town', is: '', cried: 'Each town is to do as it has always done. This is taken by each of them as a victory.', temper: 0, holds: {} },
    banned: { label: 'Forbid magic', is: 'Magic is forbidden.', cried: 'There is a fire in the market, of books. Somebody is asked to stop reading the titles out.', temper: 2, holds: { faith: 0.8, law: 0.3, mercy: -0.4 } },
  } },
  faith: { name: 'The gods', opts: {
    any: { label: 'Let them pray to whom they like', is: 'People may pray to whom they like.', cried: 'The priest reads it out himself, very fast, and then reads out the notices.', temper: 1, holds: { faith: -0.7, mercy: 0.4 } },
    custom: { label: 'Leave the gods to the custom of each town', is: '', cried: 'It is agreed that the gods will see to it.', temper: 0, holds: {} },
    one: { label: 'Have one faith, and no other', is: 'There is one faith, and the watch sees to it.', cried: 'Everybody was of that faith already, it turns out. They had always been of it.', temper: 3, holds: { faith: 0.9, law: 0.2, mercy: -0.5 } },
  } },
  justice: { name: 'The courts', opts: {
    mild: { label: 'Have the courts be mild', is: 'The courts are mild.', cried: 'The hangman asks if he is to keep the rope. He is told that he may.', temper: -2, holds: { mercy: 0.9, law: -0.5 } },
    custom: { label: 'Leave the courts as they were', is: '', cried: 'The judges say that this was wise. They would have said so whatever it was.', temper: 0, holds: { law: 0.2 } },
    harsh: { label: 'Have the courts be harsh', is: 'The courts are harsh.', cried: 'It is very quiet in the town, and a great many things are put back where they came from.', temper: 2, holds: { law: 0.6, mercy: -0.9 } },
  } },
};
export const LAW_IDS = Object.keys(LAWS) as LawId[];
/** What a law does: to what is asked of a homestead; to an army; to a sentence; to how a town does; and how likely a town is to rise, for fear of the courts. */
export const ASKED = { light: 0.7, fair: 1, hard: 1.5 }, RAISED = { none: 0.65, some: 1, all: 1.45 }, SENTENCE = { mild: 0.65, custom: 1, harsh: 1.5 }, DOES = { tax: { light: 4, fair: 0, hard: -7 }, levy: { none: 2, some: 0, all: -5 } }, COWED = { mild: 1.15, custom: 1, harsh: 0.7 };
/** What one who holds to these makes of a law (about -1 to 1). */
export const thinks = (v: Values, id: LawId, opt: string): number => Object.entries(LAWS[id].opts[opt].holds).reduce((t, [k, n]) => t + (n * v[k as Value]) / 60, 0);
export const thinksAll = (v: Values, l: Laws): number => Math.max(-2, Math.min(2, LAW_IDS.reduce((t, id) => t + thinks(v, id, l[id]), 0)));
export const thinkWord = (x: number): string => (x > 0.45 ? 'is all for it' : x > 0.12 ? 'would not mind' : x > -0.12 ? 'says that it is for you to say' : x > -0.45 ? 'does not like it' : 'will not forget it');

// ---- Those who hold the towns ----------------------------------------------------------------------------------------------
/** How long one holds a town in the realms of the world (days, the least and as much more). */
export const TERM: [number, number] = [2200, 3800];
/** How true one is (0 to 100): where it rests, and what moves it in a week; kin; new masters; what a gift does, a word about the books, and being asked to pay it back. */
export const TRUE = { rests: 52, loyal: 0.25, law: 9, kin: 18, moves: 0.05, taken: 30, own: 58, gift: 12, caught: -10, back: -18, others: -3, turns: 24, chance: 0.1 };
/** What the good sort cost to keep sweet (copper). */
export const GIFT = 120, BOOKS = 30;
/** The share of a town's tax that stays with the one who gathers it, by what they hold to. */
export const skims = (v: Values): number => Math.max(0, Math.min(0.5, (10 - v.honesty) / 260 + Math.max(0, v.gain) / 320));
/** What is got in of what is owed, by how good they are at it; with nobody to do it; and by one who sits there. */
export const gathers = (skill: number): number => 0.72 + skill / 250;
export const NOBODY = { gathers: 0.55, temper: 2 }, SELF = 0.95;
/** What they do to the temper of the place in a week. */
export const keeps = (v: Values, skill: number): number => (45 - skill) / 25 + (v.mercy < -20 ? 2 : v.mercy > 45 ? -1 : 0);
export const trueWord = (v: number): string => (v >= 75 ? 'would hold it for you against anybody' : v >= 55 ? 'is true to you' : v >= 38 ? 'is true, as things are' : v >= TRUE.turns ? 'writes letters, and does not say who to' : 'is waiting for somebody to ask');
export const skillWord = (v: number): string => (v >= 70 ? 'very good at it' : v >= 50 ? 'good at it' : v >= 32 ? 'getting by' : 'out of their depth');

// ---- When a ruler dies -----------------------------------------------------------------------------------------------------------
/** In the realms of the world: what there is always of trouble; for unrest; for those who are not true; and so many towns are needed to make two sides. */
export const CRISIS = { base: 0.07, unrest: 0.35, untrue: 0.5, towns: 3, law: 0.35, elected: 6 };
/** After the wanderer: won by the sword, and not long ago (years until it is forgotten); each child passed over who minds it; one not named; not of age; and how it is told. */
export const AFTER = { base: 0.05, sword: 0.3, forgets: 20, sore: 0.22, unnamed: 0.08, young: 0.15, untrue: 0.6, died: 0.08, most: 0.92 };
export const riskWord = (x: number, rival: boolean): string => (x >= 0.6 ? (rival ? 'There will be two of them by the end of the week, and a war.' : 'Some of the towns will be somebody else\'s by the end of the week.') : x >= 0.35 ? (rival ? 'It may come to two sides, and a war between them.' : 'Some of the towns may go back to where they came from.') : x >= 0.15 ? 'There are some who would sooner it were somebody else.' : 'Nobody is likely to say that it should be anybody else.');
/** One goes over to another: how likely, by how true they are. */
export const goesOver = (loyal: number): number => Math.max(0.02, Math.min(0.9, (62 - loyal) / 55));
