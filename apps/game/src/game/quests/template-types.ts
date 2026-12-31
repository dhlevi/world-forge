/**
 * The shape of a story template (docs/design/quests.md, Story templates; stage Q2b): the fixed lists
 * of names a template may use (role sources, policies, preconditions, beat kinds), the types of a
 * role, a task, a beat and a template, and the shapes most templates share. The templates
 * themselves are in game/quests/tpl-*.ts, gathered and checked in game/quests/templates.ts.
 */
import type { MapKind } from '../../actors/items/charts';
import type { Quality } from '../../actors/items/defs';
import type { Level, TaskType } from './model';

/** Where a role is taken from in the world. */
export type RoleSource =
  | 'giver' | 'regionPredator' | 'regionHide' | 'nearTown' | 'nearLair' | 'giverBeasts' | 'deepLair'
  | 'obligationParty' | 'obligationRecord' | 'obligationKin' | 'giverTie' | 'fixedSpecies' | 'regionMonster' | 'belowMonster'
  | 'warAlly' | 'warFoe' | 'warBand' | 'captive' | 'giverTown' | 'deepCavern' | 'deepPrey' | 'belowCity'
  | 'later' | 'townFolk' | 'named' | 'struckSpot' | 'denNear' | 'seaPort' | 'townCursed' | 'given';
export const ROLE_SOURCES: readonly RoleSource[] = ['giver', 'regionPredator', 'regionHide', 'nearTown', 'nearLair', 'giverBeasts', 'deepLair', 'obligationParty', 'obligationRecord', 'obligationKin', 'giverTie', 'fixedSpecies', 'regionMonster', 'belowMonster', 'warAlly', 'warFoe', 'warBand', 'captive', 'giverTown', 'deepCavern', 'deepPrey', 'belowCity', 'later', 'townFolk', 'named', 'struckSpot', 'denNear', 'seaPort', 'townCursed', 'given'];

/** What to do if a role cannot be filled when the quest is made. */
export type OnMissing = 'abort' | 'skip';
/** What to do if a role stops being valid once begun (quests.md, Keeping quests whole). */
export type OnInvalidated = 'reassign' | 'pivot' | 'overtaken' | 'waive' | 'ignore' | 'fail';
export const ON_MISSING: readonly OnMissing[] = ['abort', 'skip'];
export const ON_INVALIDATED: readonly OnInvalidated[] = ['reassign', 'pivot', 'overtaken', 'waive', 'ignore', 'fail'];

/** What must hold in the world for a template to be offered. */
export type Precondition = 'country.predator' | 'country.hide' | 'country.town' | 'country.lair' | 'country.monster' | 'town.sewer' | 'giver.keepsBeasts' | 'obligation' | 'town.plague' | 'town.open' | 'giver.rats' | 'giver.fox' | 'deep.war' | 'deep.ally' | 'deep.beasts' | 'deep.ruin' | 'deep.horror' | 'deep.city' | 'country.below' | 'country.land' | 'season.harvest' | 'town.port' | 'town.vampire' | 'town.were';
export const PRECONDITIONS: readonly Precondition[] = ['giver.rats', 'giver.fox', 'country.predator', 'country.hide', 'country.town', 'country.lair', 'country.monster', 'town.sewer', 'giver.keepsBeasts', 'obligation', 'town.plague', 'town.open', 'deep.war', 'deep.ally', 'deep.beasts', 'deep.ruin', 'deep.horror', 'deep.city', 'country.below', 'country.land', 'season.harvest', 'town.port', 'town.vampire', 'town.were'];

export type BeatKind = 'hook' | 'investigate' | 'complication' | 'confrontation' | 'aftermath';
export const BEAT_KINDS: readonly BeatKind[] = ['hook', 'investigate', 'complication', 'confrontation', 'aftermath'];

export interface RoleSpec {
  source: RoleSource;
  /** giverTie: the kinds of tie to the asker it takes (a pattern on resident ties: feud, rival, owes, owed, sweetheart, kin, friend, partner). */
  tie?: string;
  /** fixedSpecies: the beast (core local/fauna.ts). */
  species?: string;
  /** nearLair: the kinds of place it takes (a pattern on their kind: crypt, tower, cave...), and only those a curse lies on. */
  kinds?: string;
  cursed?: boolean;
  /**
   * nearLair: only a cursed land's heart under a curse of these kinds (a pattern on the kind,
   * core nature/curses.ts; an empty match takes cursed places whose kind is not known).
   */
  curse?: string;
  /** belowMonster: the kind of place below whose monsters it takes (core local/fauna.ts `monstersOf`). */
  below?: 'sewer' | 'crypt' | 'cave';
  /** townCursed: the kind of cursed one the town has seen (game/magic/sightings.ts). */
  cursedKind?: 'vampire' | 'were';
  /** struckSpot: 'wagon', 'fold', 'camp', 'store' are spots held, or held by others (game/quests/deeds.ts). */
  /** townFolk: the trades wanted (a pattern); later: the trades preferred. */
  trades?: string;
  /**
   * denNear: the role whose place it is found near (a lair of the country within 8 km of it, else
   * a den made there); struckSpot: what kind of place it struck ('night': a fold, a byre, a lane).
   */
  near?: string;
  optional?: boolean;
  onMissing: OnMissing;
  onInvalidated: OnInvalidated;
}

export interface TaskSpec {
  type: TaskType;
  /** The role it is about. */
  role?: string;
  label: string;
  optional?: boolean;
  /** Made only if this role was filled. */
  when?: string;
  /** Collect: a pattern on item ids ({hide} is the prey's hide); and how many ('n' the quest's number, 'prey' by the prey's size). */
  match?: string;
  count?: number | 'n' | 'prey';
  /** Make: the least quality wanted (things of the wanderer's own making: docs/design/factions.md, Stage F3). */
  quality?: Quality;
  /** Make: a map, of a sort (or a greater), of the country about a role's place (game/travel/survey.ts). */
  chart?: { k: MapKind; of: string };
  /** To whom (a role) it is handed. */
  deliverTo?: string;
  /** A thing given into the wanderer's hands to carry (an item id, and its name). */
  item?: { def: string; name: string; contraband?: boolean };
  /**
   * Talk: the ways it can go. An option may need coin (the debt) or a role filled, be tried with a
   * skill (failing, its outcome is "<id>:fail"), give coin (a number, or 'amount': the obligation's),
   * and change how the one talked to regards the wanderer.
   */
  options?: { id: string; label: string; needs?: 'debt' | string; check?: { skill: string; dc: number }; gain?: number | 'amount'; regard?: number; cost?: number | 'amount' }[];
  /**
   * Explore or investigate: leads at the role's place ('role'), a herd's trail with a false lead
   * besides ('trail'), or a beast's tracks from where it struck (`from`) to its place, with older
   * tracks that lead nowhere besides ('track').
   */
  leads?: 'role' | 'trail' | 'track';
  /** Track: the role whose place the tracks start from (where it struck). */
  from?: string;
  /** The clue check; `said` is what a found clue tells, in the quest's words (else the herd's words). */
  clue?: { skills: string[]; dc: number; flag?: string; need?: number; said?: string };
  /** Defeat: the beast waits at this role's place (a contract's lair; game/quests/contract.ts), there only by night if `byNight`. */
  waitsAt?: string;
  byNight?: boolean;
  /** Defeat: it may also be met by night at this role's place (where it struck), waited for after dark. */
  alsoAt?: string;
  /**
   * Defeat: where the kills must be made to count. With no `near`, anywhere (a bounty on wolves
   * taking from the flocks: any wolf will do). With it, only within `nearM` metres (300 if not
   * given) of that role's place: 'place' the vermin's (game/sickness/pests.ts), 'giver' the giver's, or a
   * lair's role.
   */
  near?: string;
  nearM?: number;
  /** Defeat, Lift or Retrieve at a place: the role whose place it is (game/quests/places.ts). */
  at?: string;
  /** Retrieve: the thing put in that place to be found and brought back (an item id, and its name). */
  plant?: { def: string; name: string };
  /**
   * Dispose: how the thing is done away with (game/quests/places.ts): burnt in a fire, buried in a
   * graveyard, set back by a road, or (kindle) a fire lit at the place `at` with firewood carried.
   */
  by?: 'burn' | 'bury' | 'set' | 'kindle';
  /** Done, it lifts the curse on the place `at` and its land (game/below/curses.ts). */
  lifts?: boolean;
  /** Survive or protect: for how many hours. */
  hours?: number;
  /** Protect, rescue or sabotage: the role whose spot it is (a struckSpot), what lies there, and whose it is (a trade). */
  spot?: string;
  set?: 'wagon' | 'fold' | 'camp' | 'store' | 'bar';
  /** Protect: how many hold it with the wanderer. */
  allies?: number;
  /** Defeat: the great foe the quest is about (words.menace): at their hold, or one of their lieutenants (game/story/menaces.ts). */
  foe?: 'seat' | 'c0' | 'c1';
  keeper?: string;
  /** Protect: how many come at a time, and how often (a role's beasts, if `role` is a species); rescue, sabotage: how many hold it. */
  foes?: [number, number];
  waves?: number;
  /** Rescue: how the one in `role` is held: bound at the `spot`, or hurt in the place `at`. */
  held?: 'bound' | 'hurt';
  /** Perform, work: the skills (any one), how hard (DC.easy if not given), the hours of the day it is done in, how long a time, what is told of it, and what each skill is offered as. `count`: the shifts. */
  skills?: string[];
  dc?: number;
  between?: [number, number];
  shift?: number;
  said?: string;
  as?: Record<string, string>;
  /** A flag set when done, if the quest has a deeper cause. */
  flagOnDone?: string;
  /**
   * Done in a town (a letter handed over, a talk, a town reached): one of its people takes up a role
   * bound later (`later`), by trade where one fits (quest depth, from 10 December 2026).
   */
  binds?: { role: string; trades?: string; ifFlag?: string };
  /** What it becomes if its role stops being valid. */
  pivot?: { type: TaskType; label: string };
}

/** A flag that turns the quest when a beat ends: to another beat, growing it a level (or to a level named). */
export interface OnComplete {
  ifFlag: string;
  escalate?: boolean;
  to?: Level;
  next: string;
}

/** The onComplete turns of a beat, as a list. */
export const turnsOf = (b: BeatSpec): OnComplete[] => (b.onComplete ? [b.onComplete].flat() : []);

export interface BeatSpec {
  id: string;
  kind: BeatKind;
  title: string;
  level?: Level;
  tasks: TaskSpec[];
  /** The next beat (null: the quest ends here). */
  next?: string | null;
  /** The next beat by how a talk ended. */
  branches?: Record<string, string>;
  /** The next beat if a flag is set as it ends, and whether the quest grows a level. */
  onComplete?: OnComplete | OnComplete[];
  /**
   * What the wanderer finds, or learns, as the beat begins (a phrase: "a letter sealed for..."),
   * told in the log and kept in the journal (quest depth).
   */
  found?: string;
  learnt?: string;
  /** The beat taken when this one cannot be made (a role it needs is missing or no longer valid). */
  fallback?: string;
  /** Roles it needs. */
  needs?: string[];
}

export interface Template {
  id: string;
  title: string;
  /** The notice's or the asker's words. */
  text: string;
  baseLevel: Level;
  escalatesTo?: Level;
  /** The chance (rolled when the quest is made) of a deeper cause, which the deeper beats need. */
  escalationChance?: number;
  preconditions: Precondition[];
  roles: Record<string, RoleSpec>;
  beats: BeatSpec[];
  start: string;
  /** Days allowed (none: no deadline), and a fair time for the Fast mark without one. */
  days?: number;
  fairDays?: number;
  /** The quest's number ({n}): from min to max. */
  n?: [number, number];
  /**
   * The guild's simples (docs/design/alchemy.md, Stage A4b): `herb`, a plant of the region in season
   * (the words {herb} and {herbId}; not offered while the region's plants are not known); `potion`, a
   * potion of an effect (the words {effect} and {effectId}).
   */
  simples?: 'herb' | 'potion';
  /** Pay: a base, so much for each of n, each km to the town, each by the prey's size; regard won. */
  reward: { base: number; perN?: number; perKm?: number; perPrey?: boolean; regard: number; ifFlag?: { flag: string; factor: number }; noPayOn?: string[] };
  /**
   * Vermin at the giver's place (game/sickness/pests.ts): the rats there (as many as there are), or the fox
   * they have drawn; offered only where they are.
   */
  pests?: 'rats' | 'fox';
  /** Places that post it (their role or kind, a pattern), and trades that ask it. */
  posts?: string;
  /** Posted before all else where it holds (the watch's bounty on a vampire or a were). */
  urgent?: boolean;
  /** Posted only for a great foe at work about (game/story/menaces.ts), from which step of theirs, and until which. */
  menace?: [number, number];
  asks?: string;
  /** Days until something is due (a debt), from when it was taken (an obligation may set its own). */
  dueDays?: number;
  /**
   * Changes to the world on a clock, counted from when it was taken (or from when it is due): a
   * role's state, or an effect (a debt's interest, the creditor's men, the law).
   */
  clocks?: { days: number; flag: string; role?: string; state?: 'dead'; ifRole?: string; whileState?: string; fromDue?: boolean; effect?: 'interest' | 'dun' | 'law' }[];
  /**
   * Why it cannot be given up from the journal, if it cannot (a debt: giving it up would stop its
   * clocks, so it is ended only as its own beats end it: paid, cleared or refused to the creditor).
   */
  binding?: string;
  /**
   * Words by the asker's trade (a pattern on it, and the words it gives), the first that matches:
   * one template told for many askers (an escort for a pilgrim, a merchant, one going to kin).
   */
  wordsByTrade?: [string, Record<string, string>][];
  /**
   * Work of the underworld (docs/design/reputation.md, from review): asked by rogues (a cutpurse,
   * one who fences stolen goods or runs with the smugglers), of a wanderer known as a criminal at
   * least so well here.
   */
  rogue?: { criminal: number };
  /**
   * Work of a faction for its members (docs/design/factions.md, F2): asked only by a fellow of one
   * of these kinds of faction (a guild, an order, a faith, a cult, the rebels) that the wanderer
   * belongs to, before other work. Done, it counts toward a rank there.
   */
  faction?: string[];
  /**
   * The hidden turns a quest may take (quest depth, from 10 December 2026): when its deeper cause is
   * rolled (escalationChance), one of these, whose roles are filled, is chosen and its flag set; the
   * beats it turns (onComplete) are reached only as the wanderer comes to them.
   */
  turns?: { flag: string; weight?: number; needs?: string[] }[];
}

/** The shapes most templates share: the one who gives it, the person of a tie, kin, a role bound later, the endings. */
export const GIVER: RoleSpec = { source: 'giver', onMissing: 'abort', onInvalidated: 'overtaken' };
export const TIE: RoleSpec = { source: 'obligationParty', onMissing: 'abort', onInvalidated: 'overtaken' };
export const KIN: RoleSpec = { source: 'obligationKin', onMissing: 'abort', onInvalidated: 'reassign' };
export const LATER: RoleSpec = { source: 'later', optional: true, onMissing: 'skip', onInvalidated: 'ignore' };
/** Settled by whoever gives the work (`MakeOptions.roles`). */
export const GIVEN: RoleSpec = { source: 'given', onMissing: 'abort', onInvalidated: 'ignore' };
export const PAID: BeatSpec = { id: 'paid', kind: 'aftermath', title: 'Paid', tasks: [], next: null };
export const DONE: BeatSpec = { id: 'done', kind: 'aftermath', title: 'Done', tasks: [], next: null };

/** Parts that several quests have alike: a spot out in the country with what lies there; one taken, and the town they are brought home to; and the bringing. */
export const spot = (kinds: string) => ({ source: 'struckSpot', kinds, onMissing: 'abort', onInvalidated: 'ignore' }) as const;
export const CAPTIVE = { source: 'captive', onMissing: 'abort', onInvalidated: 'fail' } as const;
export const HOME = { source: 'giverTown', onMissing: 'abort', onInvalidated: 'ignore' } as const;
export const BROUGHT_HOME: Template['beats'] = [
  { id: 'home', kind: 'complication', title: 'The way home', tasks: [{ type: 'escort', role: 'captive', deliverTo: 'home', label: 'Bring {captive} safely home to {home}' }], next: 'word' },
  { id: 'word', kind: 'aftermath', title: 'Home again', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that {captive} is home' }], next: null },
];
