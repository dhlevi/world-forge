/**
 * Pirates with a name (docs/design/water.md, W7; backlog N47): who sails out of each haven and each lawless port, what they are like,
 * and what is offered for them. Worked out from the world's seed, the same each time; what has passed between them and the
 * wanderer is kept by game/water/rovers.ts. Proposed numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import { personName } from '@worldforge/core/lore/names';
import { CULTURES } from '@worldforge/core/names/cultures';
import type { Hull } from './own-ship';

/** How a captain goes about it: with manners and a light hand, for all there is, or for the pleasure of it. */
export type Temper = 'courtly' | 'greedy' | 'cruel';
export interface Captain {
  /** Where they sail from (a port's id), and which of its captains, one after another. */
  home: string;
  gen: number;
  name: string;
  female: boolean;
  culture: number;
  /** Their ship, and how she is known from far off. */
  ship: string;
  hull: Hull;
  look: string;
  temper: Temper;
  hands: number;
  /** Their own skill at arms. */
  skill: number;
  /** What is offered for them (copper). */
  worth: number;
}

/** Ports at least so lawless (0 to 100) have a captain of their own, as every haven has. */
export const LAWLESS = 50;
/** How far from home they are met with and talked of (km); and the chance that a pirate met there is one of them. */
export const RANGE_KM = 900, NAMED = 0.6;
/** Days before one whose ship was taken has another; and before a dead one's place is filled (the least, and as many again). */
export const REFIT_DAYS = 50, EMPTY_DAYS = 70;

const BY = {
  courtly: ['the Gentleman', 'Fairweather', 'the Dancing Master', 'Silk', 'the Bishop', 'Good Morning'],
  greedy: ['Halfshare', 'the Magpie', 'Deep Pockets', 'the Tollman', 'Heavy Hand', 'the Heron'],
  cruel: ['the Knacker', 'Red Tide', 'No Quarter', 'the Widowmaker', 'Saltgrave', 'the Flenser'],
} as const;
const BY_HER: Partial<Record<Temper, string[]>> = { courtly: ['the Duchess', 'Fairweather', 'the Dancing Mistress', 'Silk', 'the Abbess', 'Good Morning'], cruel: ['the Knacker', 'Red Tide', 'No Quarter', 'the Widow', 'Saltgrave', 'the Flenser'] };
const LOOKS = ['a black hull and a patched red sail', 'a sail the colour of old blood', 'a green hull, and a lantern burning at the masthead by day', 'two yellow stripes along her side', 'a white sail with a black hand on it', 'a figurehead with no face', 'a tarred sail, and gulls that never leave her', 'a row of shields along the rail, none of them alike'];
const SHIP1 = ['Carrion', 'Laughing', 'Drowned', 'Hungry', 'Second', 'Crooked', 'Midnight', 'Honest', 'Barren', 'Thirsty'], SHIP2 = ['Crow', 'Bride', 'Saint', 'Wolf', 'Tithe', 'Lady', 'Fox', 'Reckoning', 'Orphan', 'Tooth'];

export function captainOf(seed: string, home: string, gen: number, refits = 0): Captain {
  const r = mulberry32(hashString(`${seed}#rover#${home}#${gen}`)), pick = <T>(l: readonly T[]): T => l[Math.floor(r() * l.length) % l.length];
  const temper = pick(['courtly', 'greedy', 'greedy', 'cruel', 'cruel'] as const), female = r() < 0.3, culture = Math.floor(r() * CULTURES.length), given = personName(culture, female, r).full;
  const by = pick(female ? BY_HER[temper] ?? BY[temper] : BY[temper]), hands = 8 + Math.floor(r() * 5), skill = 46 + Math.floor(r() * 24), hull: Hull = r() < 0.2 ? 'carrack' : 'cog', look = pick(LOOKS);
  const q = mulberry32(hashString(`${seed}#rovership#${home}#${gen}#${refits}`));
  return {
    home, gen, name: `${given}, called ${by}`, female, culture, temper, hands, skill, look, hull: refits ? 'cog' : hull,
    ship: `the ${SHIP1[Math.floor(q() * SHIP1.length)]} ${SHIP2[Math.floor(q() * SHIP2.length)]}`,
    worth: Math.round((250 + hands * 25 + (skill - 46) * 14 + (hull === 'carrack' ? 150 : 0) + (temper === 'cruel' ? 200 : 0)) / 10) * 10,
  };
}
/** Their name without what they are called. */
export const plainName = (c: Pick<Captain, 'name'>): string => c.name.split(',')[0];

/** What each takes to sheer off: of the purse, and of the cargo (the cruel do not deal). */
export const TAKES: Record<Temper, [number, number] | null> = { courtly: [0.15, 0], greedy: [0.3, 0.4], cruel: null };

// ---- Ships left at anchor (game/water/raids.ts) -----------------------------------------------------

/** The chance, each day, that a ship lying at anchor is come after: anywhere; and what a captain whose waters they are adds, at home. */
export const RAID_DAY = 0.008, RAID_ROVER = 0.03;
/** How long from the alarm till it is settled without the wanderer (s); how far word goes in a day (km); and how near is near enough to hear it at once. */
export const RAID_S = 3 * 3600, WORD_KM = 60, HEARD_KM = 40;
/** What a pirate counts for against a hand of the crew, both by their skill. */
export const RAID_HOME = 1.25;
/** The chance that her crew hold her. */
export const holds = (ours: number, theirs: number): number => (ours <= 0 ? 0 : Math.max(0.03, Math.min(0.95, (ours * RAID_HOME) / (ours * RAID_HOME + theirs))));

// ---- Letters of marque (game/water/marque.ts) -------------------------------------------------------

/** The bond laid down for a letter; the crown's part of what is taken; and how long it waits for it (days). */
export const BOND = 1200, CROWN = 0.2, CROWN_WAITS = 60;
/** What a privateer adds to a price on their head in the enemy's realm, against a pirate: and it never comes to the rope. */
export const PRIVATEER = 0.5;
