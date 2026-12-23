/**
 * The party (docs/design/party.md, P1): the sorts of people for hire, their wages and terms, how many one can
 * lead, and who of friends and kin will come. Numbers and words only; the company itself is game/party.ts.
 *
 * Proposed numbers, to tune in play.
 */
import type { PlacedPerson } from '../worker/protocol';

const DAY = 86400;

export type HireSort = 'porter' | 'guide' | 'spear' | 'archer' | 'sellsword';
export type Sort = HireSort | 'friend' | 'kin';
/** What they come for: a wage, an equal share of what the company makes, half a wage and a share; or for reasons of their own. */
export type Terms = 'wage' | 'share' | 'both' | 'own';

export interface SortDef {
  name: string;
  trade: string;
  /** Copper a day, before what labour costs in the town. */
  wage: number;
  /** Skill at arms: the least and the most. */
  skill: [number, number];
  arms: string[];
  /** How much of the load they take off the wanderer (kg). */
  carries: number;
  /** Will come for a share alone. */
  gambles: boolean;
  about: string;
}
export const SORTS: Record<HireSort, SortDef> = {
  porter: { name: 'porter', trade: 'porter', wage: 10, skill: [8, 20], arms: ['staff'], carries: 25, gambles: false, about: 'takes 25 kg of your load' },
  guide: { name: 'guide', trade: 'guide for hire', wage: 16, skill: [22, 34], arms: ['staff', 'leather_jerkin'], carries: 8, gambles: false, about: 'knows the wild, and the ways through it' },
  spear: { name: 'spear for hire', trade: 'spear for hire', wage: 18, skill: [32, 44], arms: ['spear', 'round_shield', 'padded_coat', 'coif'], carries: 5, gambles: false, about: 'steady, with spear and shield' },
  archer: { name: 'archer', trade: 'archer for hire', wage: 22, skill: [36, 54], arms: ['hunting_bow', 'hatchet', 'arrows', 'leather_jerkin'], carries: 5, gambles: false, about: 'a bow and two dozen arrows' },
  sellsword: { name: 'sellsword', trade: 'sellsword', wage: 28, skill: [44, 62], arms: ['sword', 'heater_shield', 'mail_shirt', 'helm'], carries: 5, gambles: true, about: 'well armed, and has seen blood' },
};

/** What a place has for hire, by its role or kind: the sorts, and how many (the least and the most) in a week. */
export function hiresAt(p: { kind: string; role?: string }): { sorts: HireSort[]; n: [number, number] } | null {
  if (p.role === 'guild:adventurers') return { sorts: ['sellsword', 'spear', 'archer', 'guide', 'sellsword', 'porter'], n: [2, 5] };
  if (p.role === 'guild:warriors') return { sorts: ['spear', 'sellsword', 'archer', 'spear'], n: [2, 5] };
  if (p.kind === 'market') return { sorts: ['porter'], n: [1, 3] };
  if (p.kind === 'inn') return { sorts: ['spear', 'porter', 'archer', 'guide', 'sellsword'], n: [0, 2] };
  return null;
}

/** A sellsword's wage goes by their skill. */
export const wageBase = (sort: HireSort, skill: number): number => SORTS[sort].wage + (sort === 'sellsword' ? Math.round((skill - 44) * 0.8) : 0);
/** What is paid a day on these terms. */
export const wageOn = (terms: Terms, wage: number): number => (terms === 'wage' ? wage : terms === 'both' ? Math.ceil(wage / 2) : 0);
export const shares = (terms: Terms): boolean => terms === 'share' || terms === 'both';

/** Days a contract runs; days paid in hand on hiring; days between reckonings after that. */
export const CONTRACT_DAYS = [7, 28], IN_HAND = 3, PAY_DAYS = 7;
/** Days a wage may be late before they grumble, and before they give notice. */
export const LATE_GRUMBLE = 3, LATE_LEAVE = 7;
/** Days one will wait where they were left. */
export const WAIT_DAYS = 5;

/** How many one can lead and keep content, by Leadership; one more may be taken, at a cost (P4). */
export const leads = (leadership: number): number => 1 + Math.floor(Math.max(0, leadership) / 15);
export const mostFor = (option: number, leadership: number): number => Math.min(option, leads(leadership) + 1);

/** Why one will not come along for reasons of their own, or null: by who they are, and what they think of the wanderer. */
export function whyNotCome(p: PlacedPerson, regard: number): string | null {
  const kin = p.tie === 'parent' || p.tie === 'sibling';
  if (p.age < 16 || p.age > 60) return p.age < 16 ? 'They are too young for the road.' : 'They are too old for the road.';
  if (p.template === 'guard' || /priest|abbot|abbess|prior/.test(p.trade)) return 'Their duty keeps them here.';
  if (p.shop) return 'They have a shop to mind.';
  if (regard < (kin ? 20 : 40)) return 'They do not think enough of you to leave everything and follow you.';
  return null;
}
/** Whether one is close enough to be asked at all (else it is not offered). */
export const askable = (p: PlacedPerson, regard: number): boolean => p.age >= 14 && p.template !== 'bandit' && (p.tie === 'parent' || p.tie === 'sibling' || p.tie === 'friend' || regard >= 30);

/** Copper owed by now to one paid up to a time. */
export const owedBy = (now: number, paidTo: number, perDay: number): number => Math.max(0, Math.floor(((now - paidTo) / DAY) * perDay));

/** Goods count toward the company's makings, and pass as pay, at this part of their worth: about what a trader gives. */
export const GOODS_SHARE = 0.5;
/** Arrows an archer sets out with, and buys up to in a settlement. */
export const QUIVER = 24;

// ---- Orders (P2) ----------------------------------------------------------------------------------

export type Order = 'follow' | 'quiet' | 'hold' | 'attack' | 'defend' | 'back' | 'stand';
export const ORDERS: Record<Order, { key: string; label: string; call: string; word: string; about: string }> = {
  follow: { key: 'f', label: 'Follow', call: 'with me!', word: '', about: 'Keep near, and fight whoever sets on the company' },
  quiet: { key: 'q', label: 'Quiet', call: 'softly now.', word: 'going quietly', about: 'Keep near and go softly, and strike no blow till one is struck (taken up when you sneak)' },
  hold: { key: 'h', label: 'Hold', call: 'hold here!', word: 'holding', about: 'Stand on this spot; strike what comes in reach, shoot what comes in sight' },
  attack: { key: 'a', label: 'Attack', call: 'at them!', word: 'attacking', about: 'Go at the foe, wherever they stand (right-click on one to choose whom)' },
  defend: { key: 'd', label: 'Defend', call: 'close about me!', word: 'defending', about: 'Stay beside you, and take on who comes at you (right-click on one of yours to have them guarded)' },
  back: { key: 'b', label: 'Fall back', call: 'fall back!', word: 'falling back', about: 'Break off, and come away with you' },
  stand: { key: 's', label: 'Stand down', call: 'weapons down!', word: 'standing down', about: 'No blow at anyone, whatever comes' },
};
/** Seconds before an order given in a fight is heeded: by Leadership, their regard, how badly hurt they are (0 to 1), and chance. */
export const heeds = (leadership: number, regard: number, hurt: number, roll: number): number => Math.max(0, Math.round((roll * 6 + hurt * 4 - leadership / 20 - regard / 40) * 10) / 10);

// ---- Parted (P4) ----------------------------------------------------------------------------------

/** Km a day one goes home on foot, and how much longer the road is than the crow's way. */
export const HOME_KM_DAY = 28, ROAD_WINDS = 1.25;
/** Days until one who has parted is at their hall again: a day to rest, and the road there. */
export const homeDays = (km: number): number => 1 + (km * ROAD_WINDS) / HOME_KM_DAY;
/** The chance that one so far from their hall looks for work nearer by instead: none within three days' walk, three in four at a month's; the more for one who hopes to be found again. */
export const settlesChance = (km: number, fond: boolean): number => (km < 70 ? 0 : Math.min(0.75, (km - 70) / 700 + 0.15) + (fond ? 0.1 : 0));
/** Km about in which they look for a hall to settle at. */
export const SETTLE_KM = 60;
