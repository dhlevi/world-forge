/**
 * Keeping a company (docs/design/party.md, P3): what each eats and what hunger does, what each is good at besides
 * fighting and how far it helps, and the work they share. Numbers and words only; the rest is in game/party/party-keep.ts
 * and game/party/party-gear.ts. Proposed numbers, to tune in play.
 */
import type { HireSort } from './party';

/** What one eats in a day (kcal), and what they set out with of their own: three days'. */
export const DAY_KCAL = 2400, OWN_KCAL = 3 * DAY_KCAL;
/** They sit down to eat once they have gone short by so much; go hungry; and are famished. */
export const EATS_AT = 800, HUNGRY = DAY_KCAL, FAMISHED = 3 * DAY_KCAL, MOST_HUNGER = 6 * DAY_KCAL;
/** What the wanderer keeps back of the food shared: a day's. */
export const KEPT_KCAL = DAY_KCAL;
/** A friend's keep in a settlement (copper a day, before the town's prices). */
export const KEEP_COPPER = 4;

export const hungerWord = (kcal: number): string => (kcal >= FAMISHED ? 'famished' : kcal >= HUNGRY ? 'hungry' : '');
/** What is left of their fighting, hungry, sick or both (1: all of it). */
export const weary = (hunger: number, sick: number): number => (hunger >= FAMISHED ? 0.75 : hunger >= HUNGRY ? 0.92 : 1) * (sick >= 3 ? 0.6 : sick >= 2 ? 0.8 : 1);

/** What each sort for hire knows, besides arms. */
export const KNOWS: Record<HireSort, Record<string, number>> = {
  porter: { athletics: 40, survival: 20, cooking: 20 },
  spear: { survival: 20, athletics: 30 },
  archer: { tracking: 30, survival: 28, trapping: 25 },
  sellsword: { athletics: 30, intimidation: 35 },
  guide: { tracking: 52, survival: 55, trapping: 38, climbing: 42, herbalism: 26, cooking: 28, cartography: 34 },
  healer: { medicine: 58, herbalism: 46, cooking: 24 },
  scout: { lockpicking: 52, trapping: 48, climbing: 46, tracking: 44, survival: 38 },
  mage: { herbalism: 34, cartography: 30, cooking: 12 },
};
/** How quietly each sort goes, going quietly; anyone else, 20. */
export const SOFTLY: Partial<Record<string, number>> = { scout: 58, guide: 40, archer: 40 };
/** What a trade teaches, for friends and kin. */
const TRADES: [RegExp, Record<string, number>][] = [
  [/hunter|trapper|forester|ranger/, { tracking: 48, survival: 45, trapping: 45 }],
  [/physician|healer|surgeon|midwife|leech/, { medicine: 48, herbalism: 40 }],
  [/herbalist|apothecary/, { herbalism: 50, medicine: 28 }],
  [/priest|monk|nun|friar/, { medicine: 28, herbalism: 24 }],
  [/cook|innkeeper|baker|tapster|brewer/, { cooking: 45 }],
  [/merchant|trader|pedlar|shopkeeper|chapman/, { trading: 45 }],
  [/shepherd|drover|groom|farmer|ostler/, { animals: 40, survival: 25 }],
  [/fisher|sailor|boatman|ferryman|ship's mate|helmsman|boatswain/, { fishing: 42, sailing: 35 }],
  [/smith/, { smithing: 45 }], [/carpenter|joiner|cooper|wright/, { carpentry: 45 }], [/mason/, { masonry: 45 }], [/tailor|weaver|seamstress/, { tailoring: 45 }], [/tanner|leather|furrier/, { hideworking: 45 }],
  [/labourer|ploughman|ploughwoman|porter|miner|quarry|woodcutter/, { athletics: 38, survival: 20 }],
];
export const tradeKnows = (trade: string): Record<string, number> => Object.assign({ cooking: 15 }, ...TRADES.filter(([re]) => re.test(trade.toLowerCase())).map(([, k]) => k));

/** The skills in which one beside the wanderer can lend a hand or an eye. */
export const LENDS = new Set(['tracking', 'survival', 'trapping', 'medicine', 'herbalism', 'cooking', 'trading', 'animals', 'fishing', 'sailing', 'smithing', 'carpentry', 'masonry', 'tailoring', 'hideworking', 'cartography', 'climbing', 'lockpicking']);
/** What it adds to a check, by their skill and the wanderer's own: a little from any who know the work, more from one who knows it better. */
export const lends = (theirs: number, mine: number): number => (theirs < 20 ? 0 : Math.min(25, 3 + Math.round(Math.max(0, theirs - mine) * 0.5)));
/** Of their own eyes or knowledge, what serves the wanderer. */
export const LENT_EYES = 0.85;

/** How much faster work goes with so many hands to share it. */
export const SHARE = 0.35, SHARE_MOST = 4;
export const sharedWork = (hands: number): number => 1 + SHARE * Math.min(SHARE_MOST, Math.max(0, hands));

/** How quietly the company goes when it goes quietly: the wanderer's Sneak, held back by the clumsiest and by their number. */
export const quietly = (mine: number, theirs: number[]): number => (theirs.length ? Math.max(0, Math.round((mine + Math.min(...theirs)) / 2 - 3 * (theirs.length - 1))) : mine);
