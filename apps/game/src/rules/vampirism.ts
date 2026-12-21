/**
 * Vampirism (docs/design/vampirism.md; the user's design, 21 December 2026): the stages of the thirst,
 * and the numbers. The world's curse "The Red Thirst" (core nature/curses.ts, `vampirism`) is the curse
 * the bitten bear.
 */

/** The stages of the thirst, by the days since the last full drink. */
export type ThirstStage = 'sated' | 'thirsting' | 'starved' | 'ravenous';
export const THIRST_STAGES: { id: ThirstStage; from: number; name: string; str: number; agi: number; heal: number; dark: number; looks: string; pallor: number }[] = [
  { id: 'sated', from: 0, name: 'Sated', str: 1, agi: 0, heal: 1, dark: 4, looks: 'pale', pallor: 0.35 },
  { id: 'thirsting', from: 2, name: 'Thirsting', str: 2, agi: 1, heal: 2, dark: 6, looks: 'grey-skinned and red-eyed', pallor: 0.55 },
  { id: 'starved', from: 5, name: 'Starved', str: 3, agi: 2, heal: 3, dark: 8, looks: 'gaunt, with the fangs bared', pallor: 0.75 },
  { id: 'ravenous', from: 9, name: 'Ravenous', str: 4, agi: 3, heal: 4, dark: 10, looks: 'a monster, all bone and hunger', pallor: 0.95 },
];
/** At so many days of thirst, the change: the life is over, and a katakan stands there. */
export const THE_END_DAYS = 14;

/** The stage at so many days of thirst. */
export function stageAt(days: number): (typeof THIRST_STAGES)[number] {
  let s = THIRST_STAGES[0];
  for (const t of THIRST_STAGES) if (days >= t.from) s = t;
  return s;
}

/** A vampire's or katakan's wounding bite passes the curse so often, before the body's resisting (Constitution). */
export const INFECT = 0.3;
/** The beasts whose bite passes it. */
export const VAMPIRE_BEASTS = new Set(['katakan']);
/** The wanderer's own fangs, a vampire's (an unarmed blow; their wounding bite passes the curse as any vampire's does). */
export const FANGS_SEV = 5;

/** Drinking: how long it takes (seconds), the days of thirst it takes away, and the blood it takes (litres). */
export const DRINKS = {
  sip: { s: 60, days: 2, litres: 0.5, name: 'Take a sip of their blood' },
  full: { s: 180, days: 99, litres: 1.6, name: 'Drink deep' },
  drain: { s: 300, days: 99, litres: 99, name: 'Drain them' },
} as const;
export type DrinkKind = keyof typeof DRINKS;
/** Drained, a day of thirst more is held off (below sated). */
export const DRAIN_SPARE = 1;
/** A beast's blood (one held, or fresh-killed) takes so many days of thirst away. */
export const BEAST_DAYS = 0.5;
/** The craving: so much taken a drink (game/alchemy takeSubstance: about ten points of dependence a full drink). */
export const CRAVE = { sip: 40, full: 80, drain: 120 } as const;

/** One fond enough of the wanderer (opinion) lets them drink, a sip or a full drink, never to death. */
export const WILLING = 40;
/** Unbind with Curse lifts it at this power; slaying the vampire that gave the bite, within so many days. */
export const CURE_POWER = 10, SLAY_DAYS = 30;
/** An amulet against the curse (worn, Protect with Curse): the thirst slowed a twentieth a point of power, half at most. */
export const AMULET_PER = 0.05, AMULET_MOST = 0.5;
/** A silver blade's wound on the cursed, more (as on the were). */
export const SILVER_SEV = 5;

/** The sun: dazzled (as the folk of the deep, off every skill at full glare), and from Starved, burnt (a wound's severity an hour, by stage). */
export const SUN_SKILL = 15, SUN_TIRE = 2;
export const SUN_BURN: Record<ThirstStage, number> = { sated: 0, thirsting: 0, starved: 1.5, ravenous: 6 };
/** Seen for what they are: from Starved, by those within so many paces; Ravenous, the watch come to kill. */
export const KNOWN_R = 6;

/** Whether a thing is of silver. */
export const isSilver = (it: { def: string; stuff?: string }): boolean => it.stuff === 'silver' || /silver/.test(it.def);

// ---- Stage V2: the vampires of the world --------------------------------------------------------

/** Hidden among the folk of a town: one in so many grown townsfolk (never the watch, the clergy or the hunters). */
export const HIDDEN_ONE = 250;
/** Towers kept by a vampire: one in so many; with so many thralls beside the master. */
export const TOWER_ONE = 4, THRALLS = 2;
/** The master of a tower comes at a stranger in the tower by night within so many paces. */
export const MASTER_R = 10;
/** A hidden vampire feeds on a sleeper of the town each night: so much blood (litres). */
export const PALE_LITRES = 0.7;
/** The wanderer asleep in a town with a hidden vampire: fed on, a night in so many. */
export const FED_ON = 0.12;
/** One drained (by the wanderer) rises at the next nightfall, so often; of those, so many a higher vampire (the rest katakan). */
export const RISE = 0.1, RISE_HIGHER = 0.1;
/** A higher vampire in a fight: so much better at attack and dodge, and its fangs; its wounds close so fast (severity an hour), but not a burn. */
export const HIGHER_ATTACK = 20, HIGHER_DODGE = 15, HIGHER_HEAL = 4;
/** The pallor the curse puts on a face (the portrait), for a higher vampire. */
export const HIGHER_PALLOR = 0.45;
/** Vampire hunters see what one is at a meeting, so often (a mirror, garlic, a silver coin pressed to the skin); at once from Thirsting. */
export const HUNTERS_FIND = 0.35;

// ---- Seen, and hunted (21 December 2026: the user's ask, after V2) ------------------------------

/** A sighting is talked of, and a town counted haunted by it, for so many days. */
export const SIGHTING_DAYS = 60, RUMOUR_DAYS = 30;
/** A hidden vampire's feeding is seen (one of the household wakes), a night in so many. */
export const FEED_SEEN = 0.15;
/** The hunters in a town search out its hidden one: a chance an hour. */
export const HUNTERS_SEARCH = 0.25;
/** The watch's bounty on a town's vampire or were (copper). */
export const WATCH_BOUNTY = { vampire: 80, were: 60 } as const;
