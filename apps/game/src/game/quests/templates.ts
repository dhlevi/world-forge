/**
 * Story templates as typed data (docs/design/quests.md, Story templates; stage Q2b). Each turns a
 * premise taken from the world, and the roles bound to it, into beats; each beat becomes a part
 * (a Job of a Chapter, or the steps of a Job) with one to three tasks, made only when the wanderer
 * reaches it. The names a template may use (task types, role sources, policies, preconditions,
 * beat kinds) are fixed lists, and `checkTemplates` checks every template against them and against
 * itself when the game starts and in the tests: a mistyped name fails a test, not a quest in play.
 *
 * Words in a template's text are filled in when it is made: {giver}, {n}, {days}, a role's name
 * ({prey}, {town}), and a verb for the giver as {s:wants|want} (a notice's place, or a person's
 * own "I").
 */
import { SPECIES_BY_ID } from '@worldforge/core/local/fauna';
import { BUILT_TYPES, LEVELS, TASK_TYPES, type Level, type TaskType } from './model';

/** Where a role is taken from in the world. */
export type RoleSource =
  | 'giver' | 'regionPredator' | 'regionHide' | 'nearTown' | 'nearLair' | 'giverBeasts' | 'deepLair'
  | 'obligationParty' | 'obligationRecord' | 'obligationKin' | 'giverTie' | 'fixedSpecies' | 'regionMonster' | 'belowMonster'
  | 'warAlly' | 'warFoe' | 'warBand' | 'captive' | 'giverTown' | 'deepCavern' | 'deepPrey' | 'belowCity'
  | 'later' | 'townFolk' | 'named';
export const ROLE_SOURCES: readonly RoleSource[] = ['giver', 'regionPredator', 'regionHide', 'nearTown', 'nearLair', 'giverBeasts', 'deepLair', 'obligationParty', 'obligationRecord', 'obligationKin', 'giverTie', 'fixedSpecies', 'regionMonster', 'belowMonster', 'warAlly', 'warFoe', 'warBand', 'captive', 'giverTown', 'deepCavern', 'deepPrey', 'belowCity', 'later', 'townFolk', 'named'];

/** What to do if a role cannot be filled when the quest is made. */
export type OnMissing = 'abort' | 'skip';
/** What to do if a role stops being valid once begun (quests.md, Keeping quests whole). */
export type OnInvalidated = 'reassign' | 'pivot' | 'overtaken' | 'waive' | 'ignore' | 'fail';
export const ON_MISSING: readonly OnMissing[] = ['abort', 'skip'];
export const ON_INVALIDATED: readonly OnInvalidated[] = ['reassign', 'pivot', 'overtaken', 'waive', 'ignore', 'fail'];

/** What must hold in the world for a template to be offered. */
export type Precondition = 'country.predator' | 'country.hide' | 'country.town' | 'country.lair' | 'country.monster' | 'town.sewer' | 'giver.keepsBeasts' | 'obligation' | 'town.plague' | 'town.open' | 'giver.rats' | 'giver.fox' | 'deep.war' | 'deep.ally' | 'deep.beasts' | 'deep.ruin' | 'deep.horror' | 'deep.city' | 'country.below';
export const PRECONDITIONS: readonly Precondition[] = ['giver.rats', 'giver.fox', 'country.predator', 'country.hide', 'country.town', 'country.lair', 'country.monster', 'town.sewer', 'giver.keepsBeasts', 'obligation', 'town.plague', 'town.open', 'deep.war', 'deep.ally', 'deep.beasts', 'deep.ruin', 'deep.horror', 'deep.city', 'country.below'];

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
  /** townFolk: the trades wanted (a pattern); later: the trades preferred. */
  trades?: string;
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
  /** To whom (a role) it is handed. */
  deliverTo?: string;
  /** A thing given into the wanderer's hands to carry (an item id, and its name). */
  item?: { def: string; name: string; contraband?: boolean };
  /**
   * Talk: the ways it can go. An option may need coin (the debt) or a role filled, be tried with a
   * skill (failing, its outcome is "<id>:fail"), give coin (a number, or 'amount': the obligation's),
   * and change how the one talked to regards the wanderer.
   */
  options?: { id: string; label: string; needs?: 'debt' | string; check?: { skill: string; dc: number }; gain?: number | 'amount'; regard?: number; cost?: number }[];
  /** Explore or investigate: leads at the role's place ('role'), or a trail with a false lead besides ('trail'). */
  leads?: 'role' | 'trail';
  /** The clue check; `said` is what a found clue tells, in the quest's words (else the herd's words). */
  clue?: { skills: string[]; dc: number; flag?: string; need?: number; said?: string };
  /** Defeat: the beast waits at this role's place (a contract's lair; game/quests/contract.ts), there only by night if `byNight`. */
  waitsAt?: string;
  byNight?: boolean;
  /**
   * Defeat: where the kills must be made to count. With no `near`, anywhere (a bounty on wolves
   * taking from the flocks: any wolf will do). With it, only within `nearM` metres (300 if not
   * given) of that role's place: 'place' the vermin's (game/pests.ts), 'giver' the giver's, or a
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
  /** Done, it lifts the curse on the place `at` and its land (game/curses.ts). */
  lifts?: boolean;
  /** Survive: for how many hours. */
  hours?: number;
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
  /** Pay: a base, so much for each of n, each km to the town, each by the prey's size; regard won. */
  reward: { base: number; perN?: number; perKm?: number; perPrey?: boolean; regard: number; ifFlag?: { flag: string; factor: number }; noPayOn?: string[] };
  /**
   * Vermin at the giver's place (game/pests.ts): the rats there (as many as there are), or the fox
   * they have drawn; offered only where they are.
   */
  pests?: 'rats' | 'fox';
  /** Places that post it (their role or kind, a pattern), and trades that ask it. */
  posts?: string;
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

const GIVER: RoleSpec = { source: 'giver', onMissing: 'abort', onInvalidated: 'overtaken' };
const PAID: BeatSpec = { id: 'paid', kind: 'aftermath', title: 'Paid', tasks: [], next: null };

/** The single-step jobs of a town's notice boards and its people (stage Q2), as templates. */
const JOBS: Template[] = [
  {
    id: 'job_game', title: 'Game for the table', text: '{giver} will pay for fresh game: {n} cuts of raw meat, or a carcass, within {days} days.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 4, n: [3, 6], reward: { base: 0, perN: 4, regard: 5 },
    posts: '^(butcher|inn|tavern)$', asks: 'innkeeper|tapster|cook|alewife|butcher',
    beats: [{ id: 'bring', kind: 'hook', title: 'Game for the table', tasks: [{ type: 'collect', label: '{n} cuts of raw meat (a carcass counts for three)', match: '^(raw_meat|carcass)$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'job_fish', title: 'Fresh fish wanted', text: '{giver} {s:wants|want} {n} fresh fish for the kitchen, within {days} days.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 3, n: [3, 6], reward: { base: 0, perN: 3, regard: 5 },
    posts: '^(inn|tavern|chandlery|countinghouse|guildhall|guild:.*)$', asks: 'innkeeper|tapster|cook|alewife',
    beats: [{ id: 'bring', kind: 'hook', title: 'Fresh fish', tasks: [{ type: 'collect', label: '{n} fresh fish', match: '^(fish|gutted)_(?!guts$|spear$)', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'job_pelts', title: '{Prey} {hides} wanted', text: '{giver} will buy {n} {prey} {hides}, of any quality, within {days} days.',
    baseLevel: 'job', preconditions: ['country.hide'], roles: { giver: GIVER, prey: { source: 'regionHide', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'bring', days: 14, n: [2, 4],
    reward: { base: 0, perN: 10, regard: 5 }, posts: '^(butcher|tailor|pawnshop)$', asks: 'hunter|trapper|furrier|tanner|tailor',
    beats: [{ id: 'bring', kind: 'hook', title: 'Hides', tasks: [{ type: 'collect', role: 'prey', label: '{n} {prey} {hides}', match: '^{hide}$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'job_herbs', title: 'Herbs wanted', text: '{giver} {s:needs|need} {n} bundles of healing herbs, gathered in the country about, within {days} days.',
    baseLevel: 'job', escalatesTo: 'chapter', escalationChance: 0.2, turns: [{ flag: 'fever', needs: ['town'] }],
    preconditions: [], roles: { giver: GIVER, town: { source: 'nearTown', optional: true, onMissing: 'skip', onInvalidated: 'ignore' } }, start: 'bring', days: 10, n: [3, 6], reward: { base: 0, perN: 5, regard: 5 },
    posts: '^(apothecary|temple|shrine|bakery|guild:physicians)$', asks: 'herbalist|apothecary|physician|wise woman|midwife',
    beats: [
      { id: 'bring', kind: 'hook', title: 'Herbs', tasks: [{ type: 'collect', label: '{n} bundles of healing herbs', match: '^herbs$', count: 'n', deliverTo: 'giver' }], next: 'paid', onComplete: { ifFlag: 'fever', escalate: true, next: 'fever' } },
      // Quest depth: the herbs were for a fever in a town about, and the physic must go there.
      { id: 'fever', kind: 'complication', title: 'The fever in {town}', needs: ['town'], fallback: 'paid', next: 'paid',
        learnt: 'that the herbs are for a fever in {town}, {townKm} km to the {townDir}, and that {giver} has no one else to carry the physic there',
        tasks: [{ type: 'deliver', role: 'town', label: 'Carry the physic to {town}', item: { def: 'bandages', name: 'physic for the fever in {town}' } }] },
      PAID,
    ],
  },
  {
    id: 'job_bounty', title: 'A bounty on {preys}', text: '{troubled} been taking from the flocks. {Giver} {s:offers|offer} a bounty for {them}, killed within {days} days.',
    baseLevel: 'job', escalatesTo: 'chapter', escalationChance: 0.3,
    turns: [{ flag: 'victim', weight: 2, needs: ['kinTown', 'victim'] }, { flag: 'den', needs: ['den'] }],
    preconditions: ['country.predator'], start: 'hunt', days: 14,
    roles: {
      giver: GIVER, prey: { source: 'regionPredator', onMissing: 'abort', onInvalidated: 'ignore' },
      victim: { source: 'named', optional: true, onMissing: 'skip', onInvalidated: 'ignore' },
      kinTown: { source: 'nearTown', optional: true, onMissing: 'skip', onInvalidated: 'ignore' },
      kin: { source: 'later', optional: true, onMissing: 'skip', onInvalidated: 'ignore' },
      ruin: { source: 'nearLair', kinds: '^(tower|ruin|crypt|catacomb|mine|cave|camp)$', optional: true, onMissing: 'skip', onInvalidated: 'ignore' },
      den: { source: 'nearLair', kinds: '^(cave|ruin|camp|mine)$', optional: true, onMissing: 'skip', onInvalidated: 'ignore' },
    },
    reward: { base: 0, perPrey: true, regard: 10 }, posts: '^(inn|tavern|barracks|command|order:knights|order:hunters|order:mercenaries|guild:(warriors|adventurers))$', asks: 'farmer|shepherd|herder|swineherd|cottar|plough|drover|goatherd',
    beats: [
      { id: 'hunt', kind: 'confrontation', title: 'The hunt', tasks: [{ type: 'defeat', role: 'prey', label: '{preyN} killed', count: 'prey' }], next: 'claim',
        onComplete: [{ ifFlag: 'victim', escalate: true, next: 'remains' }, { ifFlag: 'den', escalate: true, next: 'den' }] },
      // Quest depth (from 10 December 2026): a victim of the beast, and the letter on them; the one it was for; what they ask.
      { id: 'remains', kind: 'complication', title: 'The letter of {victim}', needs: ['kinTown'], fallback: 'claim', next: 'kin',
        found: 'what the {prey} left of a traveller, {victim}, and on {victimHim} a letter, sealed and still dry, for {victimHis} kin in {kinTown}, {kinTownKm} km to the {kinTownDir}',
        tasks: [{ type: 'deliver', role: 'kinTown', label: 'Carry the letter of {victim} to {victimHis} kin in {kinTown}', item: { def: 'letter', name: 'letter of {victim}, for kin in {kinTown}' }, binds: { role: 'kin' } }] },
      { id: 'kin', kind: 'investigate', title: 'The kin of {victim}', needs: ['kin'], fallback: 'claim', next: 'claim',
        tasks: [{ type: 'talk', role: 'kin', label: 'Tell {kin} how {victim} died', options: [
          { id: 'tell', label: 'Tell {kin} how {victim} died, and that the beast is dead' },
          { id: 'spare', label: 'Tell {kin} only that {victim} died quickly (Persuasion)', check: { skill: 'persuasion', dc: 35 }, regard: 10 },
        ] }],
        branches: { tell: 'errand', spare: 'errand', 'spare:fail': 'errand' } },
      { id: 'errand', kind: 'complication', title: 'What {victim} carried', needs: ['ruin', 'kin'], fallback: 'claim', next: 'thanks',
        learnt: 'from {kin} that {victim} had gone to {ruin} for the family\'s strongbox, hidden there in bad times, and never came back with it',
        tasks: [{ type: 'retrieve', role: 'ruin', at: 'ruin', plant: { def: 'trinket', name: 'strongbox of the family of {victim}' }, deliverTo: 'kin', label: 'Bring the strongbox from {ruin} to {kin}' }] },
      { id: 'thanks', kind: 'aftermath', title: 'The thanks of {kin}', needs: ['kin'], fallback: 'claim', next: 'claim',
        tasks: [{ type: 'talk', role: 'kin', label: 'Hear {kin} out', options: [{ id: 'thanked', label: 'Take what {kin} offers for it', gain: 30, regard: 25 }, { id: 'refused', label: 'Take nothing for it', regard: 45 }] }],
        branches: { thanked: 'claim', refused: 'claim' } },
      // Or: the beast's den, and its young grown enough to hunt.
      { id: 'den', kind: 'confrontation', title: 'The den', needs: ['den'], fallback: 'claim', next: 'claim',
        found: 'tracks going back to a den at {den}, {denKm} km to the {denDir}, and the tracks of younger beasts with them',
        tasks: [{ type: 'defeat', role: 'prey', waitsAt: 'den', near: 'den', nearM: 2500, label: 'The rest of the {preys} at {den} killed', count: 2 }] },
      { id: 'claim', kind: 'aftermath', title: 'The bounty', tasks: [{ type: 'talk', role: 'giver', label: 'Claim the bounty from {giver}' }], next: null },
    ],
  },
  {
    id: 'job_letter', title: 'A letter for {town}', text: '{giver} {s:wants|want} a sealed letter carried to {town}, {km} km to the {dir}, within {days} days. Whoever receives it there will pay on delivery.',
    baseLevel: 'job', preconditions: ['country.town'], roles: { giver: GIVER, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' }, reader: { source: 'later', optional: true, onMissing: 'skip', onInvalidated: 'ignore' } }, start: 'carry', days: 10,
    reward: { base: 6, perKm: 1.5, regard: 5, noPayOn: ['hush'] }, posts: '^(inn|countinghouse|guildhall|chandlery|guild:.*)$', asks: 'merchant|trader|clerk|scribe|reeve|steward|bailiff',
    escalatesTo: 'chapter', escalationChance: 0.25, turns: [{ flag: 'reply' }, { flag: 'plea' }],
    beats: [
      { id: 'carry', kind: 'hook', title: 'The letter', next: 'paid', onComplete: [{ ifFlag: 'reply', escalate: true, next: 'reply' }, { ifFlag: 'plea', escalate: true, next: 'plea' }],
        tasks: [{ type: 'deliver', role: 'town', label: 'Carry the letter to {town}', item: { def: 'letter', name: 'sealed letter for {town}' }, binds: { role: 'reader', ifFlag: 'reply|plea', trades: 'merchant|trader|clerk|scribe|steward|widow|innkeeper|smith|weaver' } }] },
      // Quest depth: the one it was for has an answer to send back by the same hand...
      { id: 'reply', kind: 'complication', title: 'The answer', needs: ['reader'], fallback: 'paid', next: 'back',
        learnt: 'that the letter was for {reader}, the {readerTrade}, who would have an answer carried back to {giver}, and will pay for it',
        tasks: [{ type: 'talk', role: 'reader', label: 'Take the answer from {reader}', options: [{ id: 'took', label: 'Take the answer, and the coin for carrying it', gain: 8, regard: 10 }] }],
        branches: { took: 'back' } },
      { id: 'back', kind: 'aftermath', title: 'Back to {giver}', next: 'paid',
        tasks: [{ type: 'deliver', role: 'giver', label: 'Carry the answer of {reader} back to {giver}', item: { def: 'letter', name: 'answer from {reader} of {town}' } }] },
      // ...or it is a demand they cannot meet, and they beg the bearer's help.
      { id: 'plea', kind: 'complication', title: 'A plea', needs: ['reader'], fallback: 'paid', next: 'paid',
        learnt: 'that the letter was for {reader}, the {readerTrade}: a demand for money owed to {giver}, more than they have, and they beg you to carry back what they can pay',
        tasks: [{ type: 'talk', role: 'reader', label: 'Hear {reader} out', options: [
          { id: 'carry', label: 'Carry back what they can pay, and a plea for time', regard: 20 },
          { id: 'press', label: 'Tell them {giver} will have it all (Intimidation)', check: { skill: 'intimidation', dc: 40 }, regard: -20 },
          { id: 'hush', label: 'Take a little for yourself, and say you never found them (Deception)', check: { skill: 'deception', dc: 45 }, gain: 15 },
        ] }],
        branches: { carry: 'payment', press: 'payment', 'press:fail': 'payment', hush: 'hushed', 'hush:fail': 'payment' } },
      { id: 'payment', kind: 'aftermath', title: 'What {reader} could pay', next: 'paid',
        tasks: [{ type: 'deliver', role: 'giver', label: 'Carry what {reader} could pay back to {giver}', item: { def: 'pouch', name: 'purse from {reader} of {town}' } }] },
      { id: 'hushed', kind: 'aftermath', title: 'Never found', next: null,
        tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that no one in {town} would own the letter' }] },
      PAID,
    ],
  },
  {
    id: 'job_scout', title: 'Look into {ruin}', text: 'Strange talk comes from {ruin}, {km} km to the {dir}. {Giver} will pay someone to go and look, and come back to tell of it, within {days} days.',
    baseLevel: 'job', escalatesTo: 'chapter', escalationChance: 0.3, turns: [{ flag: 'vault' }, { flag: 'beast', needs: ['beast'] }],
    preconditions: ['country.lair'], roles: { giver: GIVER, ruin: { source: 'nearLair', onMissing: 'abort', onInvalidated: 'ignore' }, beast: { source: 'regionMonster', optional: true, onMissing: 'skip', onInvalidated: 'ignore' } }, start: 'go', days: 14,
    reward: { base: 15, perKm: 2, regard: 10 }, posts: '^(temple|shrine|barracks|command|order:knights|order:hunters|order:mercenaries|guild:(cartographers|adventurers|mages))$', asks: 'priest|monk|nun|acolyte|sexton',
    beats: [
      { id: 'go', kind: 'investigate', title: 'The ruin', tasks: [{ type: 'explore', role: 'ruin', label: '{ruin} seen' }], next: 'report',
        onComplete: [{ ifFlag: 'vault', escalate: true, next: 'vault' }, { ifFlag: 'beast', escalate: true, next: 'beast' }] },
      // Quest depth: an earlier seeker's journal, and the vault it tells of; or the thing that has made its lair there.
      { id: 'vault', kind: 'confrontation', title: 'The vault of {ruin}', next: 'report',
        found: 'an old journal among the stones, its last pages telling of a vault beneath {ruin} and of what keeps it',
        tasks: [
          { type: 'defeat', role: 'ruin', at: 'ruin', label: 'Clear {ruin} of what keeps the vault' },
          { type: 'retrieve', role: 'ruin', at: 'ruin', plant: { def: 'book', name: 'chronicle from the vault of {ruin}' }, deliverTo: 'giver', label: 'Bring the chronicle from the vault to {giver}' },
        ] },
      { id: 'beast', kind: 'confrontation', title: 'What lairs at {ruin}', needs: ['beast'], fallback: 'report', next: 'report',
        found: 'the signs of a {beast} denning in {ruin}: {beastSigns}. {BeastLore}',
        tasks: [{ type: 'defeat', role: 'beast', waitsAt: 'ruin', near: 'ruin', nearM: 2000, label: 'The {beast} of {ruin} killed', count: 1 }] },
      { id: 'report', kind: 'aftermath', title: 'The report', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} what you saw' }], next: null },
    ],
  },
];

/**
 * The missing herd (quests.md, template 1): a Job for one whose beasts are gone, which can grow into
 * a Chapter when the trail leads to a lair. Settled as proposed there: the clue check is Tracking
 * or Survival (the better); the giver's death passes the work to their household (Reassign); a herd
 * may simply have strayed (no culprit, found unharmed); beasts dead when found turn the fetching into
 * telling the giver their fate (Pivot) for half the pay; the chance of a deeper cause is rolled when
 * the quest is made, and the deeper beats are reached only if the wanderer finds its sign.
 */
const MISSING_HERD: Template = {
  id: 'tpl_missing_herd', title: 'The missing {kept}', text: 'Some of my {kept} are gone: {n} of them, strayed or taken, and I cannot leave the rest to look. Find them and bring them home, and I will pay you for it.',
  baseLevel: 'job', escalatesTo: 'chapter', escalationChance: 0.35, preconditions: ['giver.keepsBeasts'], start: 'trail', fairDays: 3,
  asks: 'farmer|shepherd|herder|swineherd|goatherd|cottar|drover|plough', n: [2, 5],
  reward: { base: 10, perN: 4, regard: 15, ifFlag: { flag: 'herdLost', factor: 0.5 } },
  roles: {
    giver: { source: 'giver', onMissing: 'abort', onInvalidated: 'reassign' },
    prize: { source: 'giverBeasts', onMissing: 'abort', onInvalidated: 'pivot' },
    obstacle: { source: 'regionPredator', optional: true, onMissing: 'skip', onInvalidated: 'ignore' },
    deeperCause: { source: 'deepLair', optional: true, onMissing: 'skip', onInvalidated: 'ignore' },
  },
  // Left four days, beasts that something took are dead.
  clocks: [{ days: 4, flag: 'herdLost', role: 'prize', state: 'dead', ifRole: 'obstacle', whileState: 'astray' }],
  beats: [
    {
      id: 'trail', kind: 'hook', title: 'The trail', next: 'recover', fallback: 'recover',
      tasks: [{ type: 'explore', role: 'prize', label: 'Find where the {kept} went', leads: 'trail', clue: { skills: ['tracking', 'survival'], dc: 35, flag: 'foundDeeperSign' } }],
      onComplete: { ifFlag: 'foundDeeperSign', escalate: true, next: 'delve' },
    },
    {
      id: 'recover', kind: 'confrontation', title: 'Bringing them home', next: 'aftermath',
      tasks: [
        { type: 'defeat', role: 'obstacle', when: 'obstacle', optional: true, label: 'the {obstacle} that took them killed', count: 1 },
        { type: 'retrieve', role: 'prize', deliverTo: 'giver', label: 'Drive the {kept} home to {giver}', pivot: { type: 'talk', label: 'Tell {giver} what became of the {kept}' } },
      ],
    },
    {
      id: 'delve', kind: 'investigate', title: 'What took them', level: 'job', needs: ['deeperCause'], fallback: 'recover', next: 'reckoning',
      tasks: [{ type: 'investigate', role: 'deeperCause', label: 'Find out what lairs at {deeperCause}', leads: 'role', clue: { skills: ['tracking', 'survival'], dc: 35, need: 1 } }],
    },
    {
      id: 'reckoning', kind: 'confrontation', title: 'The reckoning', level: 'job', needs: ['obstacle'], fallback: 'recover', next: 'aftermath',
      tasks: [
        { type: 'defeat', role: 'obstacle', label: 'the {obstacles} of {deeperCause} killed', count: 2 },
        { type: 'retrieve', role: 'prize', deliverTo: 'giver', label: 'Drive the {kept} home to {giver}', pivot: { type: 'talk', label: 'Tell {giver} what became of the {kept}' } },
      ],
    },
    { id: 'aftermath', kind: 'aftermath', title: 'Home again', tasks: [], next: null },
  ],
};

/**
 * Escort (quests.md, the task types: Escort or guide; decided 28 November 2026): someone who must
 * get to a town nearby and will not go the roads alone asks to be seen there safely. They follow the
 * wanderer (on the travel map too), and can be asked to wait, or to go on alone by the road. Their
 * death, or their being lost (fallen far behind, and not found again within the hour), fails it;
 * robbers on the way halve the pay. Sent on alone, they make their own way, and nothing is owed.
 * One template for many askers: what takes them there is by their trade.
 */
const ESCORT: Template = {
  id: 'job_escort', title: 'The road to {dest}',
  text: 'I must get to {dest}, {km} km to the {dir}, {purpose}. The roads are no place to go alone: will you see me there safely?',
  baseLevel: 'job', preconditions: ['country.town'], start: 'road', fairDays: 3,
  reward: { base: 6, perKm: 0.8, regard: 12 },
  asks: 'priest|acolyte|monk|nun|friar|pilgrim|merchant|trader|chandler|draper|weaver|tailor|seamstress|scholar|scribe|clerk|widow',
  wordsByTrade: [
    ['priest|acolyte|monk|nun|friar|pilgrim', { purpose: 'to make my devotions at the temple there' }],
    ['merchant|trader|chandler|draper', { purpose: 'with goods for the market there, and coin about me' }],
    ['.', { purpose: 'where my kin are' }],
  ],
  roles: {
    giver: { source: 'giver', onMissing: 'abort', onInvalidated: 'fail' },
    dest: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' },
  },
  beats: [
    { id: 'road', kind: 'hook', title: 'On the road to {dest}', next: 'paid',
      tasks: [{ type: 'escort', role: 'giver', deliverTo: 'dest', label: 'See {giver} safely to {dest}' }] },
    PAID,
  ],
};

/**
 * The creditor's terms (quests.md, template 2): an obligation from the task log, with leverage, an
 * errand and a turning point. Settled as proposed: the creditor's death passes the debt to their
 * household (Reassign), or waives it if there is no one; the third party is the creditor's agent in a
 * nearby town, and the clearance token a sealed note carried there; paying in full is offered only to
 * one who can pay; defiance is Survive (three days with the creditor's men about), and a feud may
 * follow (the quest grows to a Story; its own beats are a later template).
 */
const CREDITOR: Template = {
  id: 'tpl_creditor_terms', title: 'What I owe {creditor}', text: 'I owe {creditor} {amount}, and {creditor} will want it.',
  baseLevel: 'job', escalatesTo: 'story', escalationChance: 0.15, preconditions: ['obligation'], start: 'demand', fairDays: 14,
  reward: { base: 0, regard: 10 },
  binding: 'A debt is not put aside so easily: it is paid, cleared, or refused to the creditor\u2019s face.',
  // Left unpaid (stage Q3): due in three weeks; then a tenth more each week, the creditor's men a
  // week after it falls due, and the law a fortnight after that.
  dueDays: 21,
  clocks: [
    { days: 0, fromDue: true, flag: 'overdue', effect: 'interest' },
    { days: 7, fromDue: true, flag: 'dunned', effect: 'dun' },
    { days: 7, fromDue: true, flag: 'interest2', effect: 'interest' },
    { days: 14, fromDue: true, flag: 'interest3', effect: 'interest' },
    { days: 21, fromDue: true, flag: 'law', effect: 'law' },
  ],
  roles: {
    creditor: { source: 'obligationParty', onMissing: 'abort', onInvalidated: 'reassign' },
    debt: { source: 'obligationRecord', onMissing: 'abort', onInvalidated: 'waive' },
    agent: { source: 'nearTown', optional: true, onMissing: 'skip', onInvalidated: 'ignore' },
  },
  beats: [
    {
      id: 'demand', kind: 'hook', title: 'The demand',
      tasks: [{ type: 'talk', role: 'creditor', label: 'Settle with {creditor}', options: [
        { id: 'payInFull', label: 'Pay what I owe ({amount})', needs: 'debt' },
        { id: 'negotiateTerms', label: 'Ask what else would clear the debt', needs: 'agent' },
        { id: 'refuseAndDefy', label: 'Refuse to pay' },
      ] }],
      branches: { payInFull: 'settled', negotiateTerms: 'errand', refuseAndDefy: 'defiance' },
    },
    {
      id: 'errand', kind: 'complication', title: 'The errand', needs: ['agent'], fallback: 'defiance', next: 'settled',
      tasks: [
        { type: 'deliver', role: 'agent', label: 'Carry {creditor}’s sealed note to {agent}', item: { def: 'letter', name: 'sealed note for {agent}' } },
        { type: 'talk', role: 'creditor', label: 'Tell {creditor} the note is delivered' },
      ],
    },
    {
      id: 'defiance', kind: 'confrontation', title: 'Defiance', next: 'settled', fallback: 'settled',
      tasks: [{ type: 'survive', label: 'Live through what {creditor} sends after you', hours: 72, flagOnDone: 'feud' }],
      onComplete: { ifFlag: 'feud', escalate: true, next: 'settled' },
    },
    { id: 'settled', kind: 'aftermath', title: 'Settled', tasks: [], next: null },
  ],
};

/** A tie's own person, for the templates of a life (stage Q3): lost if they die. */
const TIE: RoleSpec = { source: 'obligationParty', onMissing: 'abort', onInvalidated: 'overtaken' };
const KIN: RoleSpec = { source: 'obligationKin', onMissing: 'abort', onInvalidated: 'reassign' };
const DONE: BeatSpec = { id: 'done', kind: 'aftermath', title: 'Done', tasks: [], next: null };

/**
 * The quests of a life (stage Q3; docs/design/quests.md, The task log): from the ties made at
 * character creation, each person a resident of their town (worker/ties.ts).
 */
const LIFE: Template[] = [
  {
    id: 'tpl_love_waits', title: 'Word for {love}', text: '{love} waits for word of me in {town}{why}.',
    baseLevel: 'task', preconditions: ['obligation'], start: 'go', fairDays: 10, reward: { base: 0, regard: 20 },
    roles: { love: TIE },
    beats: [{ id: 'go', kind: 'hook', title: 'Going back', tasks: [{ type: 'talk', role: 'love', label: 'Go back to {love} in {town}' }], next: 'done' }, DONE],
  },
  {
    id: 'tpl_lost_love', title: 'What became of {love}', text: 'I loved {love}, and lost them. {kin} may know what became of them.',
    baseLevel: 'job', preconditions: ['obligation'], start: 'ask', fairDays: 10, reward: { base: 0, regard: 10 },
    roles: { love: { source: 'obligationParty', onMissing: 'abort', onInvalidated: 'ignore' }, kin: KIN },
    beats: [
      { id: 'ask', kind: 'investigate', title: 'Asking after them', tasks: [{ type: 'talk', role: 'kin', label: 'Ask {kin} what became of {love}' }], onComplete: { ifFlag: 'alive', next: 'find' }, next: 'grief' },
      { id: 'find', kind: 'confrontation', title: 'Finding them', needs: ['love'], fallback: 'grief', tasks: [{ type: 'talk', role: 'love', label: 'Find {love} in {town}' }], next: 'done' },
      { id: 'grief', kind: 'aftermath', title: 'Their grave', tasks: [], next: null },
      DONE,
    ],
  },
  {
    // Home to the family (quest depth, from 10 December 2026): half the time there is trouble at home,
    // learnt only on arriving: a debt and the bailiffs, a feud flaring, a cousin gone missing, beasts
    // at the fold, or a curse on the land (a Chapter; the curse at the land's heart, an Epic).
    id: 'tpl_family_visit', title: 'Home to {kin}', text: '{why} The family is in {town}.',
    baseLevel: 'task', escalatesTo: 'epic', escalationChance: 0.5, preconditions: ['obligation'], start: 'visit', fairDays: 7, reward: { base: 0, regard: 15 },
    turns: [
      { flag: 'debt', weight: 2 }, { flag: 'feud' }, { flag: 'missing', weight: 2, needs: ['missing', 'ruin'] },
      { flag: 'land', weight: 2, needs: ['beast'] }, { flag: 'blight', needs: ['blight'] }, { flag: 'heart', needs: ['heart'] },
    ],
    roles: {
      kin: KIN, other: { source: 'later', optional: true, onMissing: 'skip', onInvalidated: 'ignore' },
      missing: { source: 'named', trades: 'cousin', optional: true, onMissing: 'skip', onInvalidated: 'ignore' },
      ruin: { source: 'nearLair', kinds: '^(tower|ruin|crypt|catacomb|mine|cave|camp)$', optional: true, onMissing: 'skip', onInvalidated: 'ignore' },
      beast: { source: 'regionPredator', optional: true, onMissing: 'skip', onInvalidated: 'ignore' },
      blight: { source: 'nearLair', cursed: true, optional: true, onMissing: 'skip', onInvalidated: 'ignore' },
      heart: { source: 'nearLair', cursed: true, curse: '.+', optional: true, onMissing: 'skip', onInvalidated: 'ignore' },
    },
    beats: [
      { id: 'visit', kind: 'hook', title: 'Home', next: 'done',
        tasks: [{ type: 'talk', role: 'kin', label: 'Go home to {kin} in {town}', binds: { role: 'other', ifFlag: 'debt|feud', trades: 'money|merchant|steward|reeve|bailiff|miller|goldsmith|landlord|innkeeper|smith|brewer' } }],
        onComplete: [
          { ifFlag: 'debt', to: 'chapter', next: 'debt' }, { ifFlag: 'feud', to: 'chapter', next: 'feud' }, { ifFlag: 'missing', to: 'chapter', next: 'missing' },
          { ifFlag: 'land', to: 'chapter', next: 'land' }, { ifFlag: 'blight', to: 'chapter', next: 'blight' }, { ifFlag: 'heart', to: 'chapter', next: 'heart' },
        ] },
      // A debt, and the bailiffs.
      { id: 'debt', kind: 'complication', title: 'What the family owes', needs: ['other'], fallback: 'done',
        learnt: 'from {kin} that the family owes {other}, the {otherTrade}, more than it can pay, and that {other}\'s bailiffs are to come for what the house holds',
        tasks: [{ type: 'talk', role: 'other', label: 'Settle the family\'s debt with {other}', options: [
          { id: 'pay', label: 'Pay it yourself ({cost})', cost: 120, regard: 20 },
          { id: 'time', label: 'Ask for time to pay (Persuasion)', check: { skill: 'persuasion', dc: 50 } },
          { id: 'threaten', label: 'Tell {other} what comes to those who strip a family bare (Intimidation)', check: { skill: 'intimidation', dc: 50 }, regard: -30 },
        ] }],
        branches: { pay: 'eased', time: 'eased', 'time:fail': 'bailiffs', threaten: 'eased', 'threaten:fail': 'bailiffs' } },
      { id: 'bailiffs', kind: 'confrontation', title: 'The bailiffs', next: 'eased', tasks: [{ type: 'survive', label: 'Stand by the family while {other}\'s bailiffs come', hours: 48 }] },
      // A feud flares.
      { id: 'feud', kind: 'complication', title: 'The feud', needs: ['other'], fallback: 'done',
        learnt: 'from {kin} that the family is at feud with the household of {other}, the {otherTrade}, over a death on the road last winter, and that blood will be spilt again unless it is ended',
        tasks: [{ type: 'talk', role: 'other', label: 'Speak with {other} for the family', options: [
          { id: 'peace', label: 'Seek an end to it (Persuasion)', check: { skill: 'persuasion', dc: 55 }, regard: 50 },
          { id: 'wergild', label: 'Offer blood money ({cost})', cost: 100, regard: 50 },
          { id: 'defy', label: 'Tell them the family will not bow to them', regard: -30 },
        ] }],
        branches: { peace: 'eased', wergild: 'eased', 'peace:fail': 'vendetta', defy: 'vendetta' } },
      { id: 'vendetta', kind: 'confrontation', title: 'Blood on the step', next: 'eased', tasks: [{ type: 'survive', label: 'Live through what the household of {other} sends against the family', hours: 72 }] },
      // A cousin gone missing.
      { id: 'missing', kind: 'investigate', title: 'Gone to {ruin}', needs: ['ruin'], fallback: 'done', next: 'rescue',
        learnt: 'from {kin} that {missing}, a cousin, went to {ruin}, {ruinKm} km to the {ruinDir}, a week ago, and has not come back',
        tasks: [{ type: 'investigate', role: 'ruin', label: 'Look for the trail of {missing} about {ruin}', leads: 'role', clue: { skills: ['tracking', 'survival'], dc: 35, need: 1, said: 'the tracks of {missing}, and signs of a struggle, going into {ruin}' } }] },
      { id: 'rescue', kind: 'confrontation', title: 'In {ruin}', needs: ['ruin'], fallback: 'done', next: 'found', tasks: [{ type: 'defeat', role: 'ruin', at: 'ruin', label: 'Clear {ruin} of what holds {missing}' }] },
      { id: 'found', kind: 'aftermath', title: 'Found', next: 'done', found: '{missing} alive in a corner of {ruin}, starved and frightened, but able to walk home with you',
        tasks: [{ type: 'talk', role: 'kin', label: 'Bring {missing} home to {kin}' }] },
      // Beasts at the fold.
      { id: 'land', kind: 'confrontation', title: 'The {beasts} at the fold', needs: ['beast'], fallback: 'done', next: 'eased',
        learnt: 'from {kin} that {beasts} come by night to the family\'s fold and fields, and that the beasts lost will ruin them by spring',
        tasks: [{ type: 'defeat', role: 'beast', waitsAt: 'kin', byNight: true, near: 'kin', nearM: 3000, label: 'The {beasts} killed when they come by night', count: 2 }] },
      // A curse on the land: its source...
      { id: 'blight', kind: 'investigate', title: 'The withering', needs: ['blight'], fallback: 'done', next: 'lift',
        learnt: 'from {kin} that the family\'s fields wither and its beasts sicken, and that the old folk say the sickness comes from {blight}, {blightKm} km to the {blightDir}',
        tasks: [{ type: 'investigate', role: 'blight', label: 'Find what comes out of {blight}', leads: 'role', clue: { skills: ['survival', 'history'], dc: 40, need: 1, said: 'the curse of {blight} reaching out over the country about. {blightStory}' } }],
        onComplete: { ifFlag: 'blight', to: 'story', next: 'lift' } },
      { id: 'lift', kind: 'confrontation', title: 'The curse of {blight}', needs: ['blight'], fallback: 'done', next: 'healed', tasks: [{ type: 'lift', role: 'blight', at: 'blight', label: 'Lift the curse at {blight}' }] },
      // ...or the curse at the land's heart, which lies on the whole land (an Epic).
      { id: 'heart', kind: 'investigate', title: 'The withering', needs: ['heart'], fallback: 'done', next: 'whole',
        learnt: 'from {kin} that the family\'s fields wither and its beasts sicken, and that the old folk say the sickness comes from {heart}, {heartKm} km to the {heartDir}',
        tasks: [{ type: 'investigate', role: 'heart', label: 'Find what comes out of {heart}', leads: 'role', clue: { skills: ['survival', 'history'], dc: 40, need: 1, said: 'the curse of {heart} reaching out far beyond the family\'s fields. {heartStory}' } }],
        onComplete: { ifFlag: 'heart', to: 'epic', next: 'whole' } },
      { id: 'whole', kind: 'confrontation', title: 'The heart of the curse', needs: ['heart'], fallback: 'done', next: 'healed',
        learnt: 'that the curse of {heart} lies on the whole land, not on the family\'s fields alone, and that it will end only when it is lifted at its heart',
        tasks: [{ type: 'lift', role: 'heart', at: 'heart', label: 'Lift the curse at the heart of {heart}' }] },
      { id: 'healed', kind: 'aftermath', title: 'The land heals', next: 'done', tasks: [{ type: 'talk', role: 'kin', label: 'Go home to {kin}, and see the fields green again' }] },
      { id: 'eased', kind: 'aftermath', title: 'Home again', next: 'done', tasks: [{ type: 'talk', role: 'kin', label: 'Tell {kin} how it stands now' }] },
      DONE,
    ],
  },
  {
    // An ill parent (the start "Word from home"): their bedside, and the herbs the physician wants for them.
    id: 'tpl_family_ill', title: '{parent} is ill', text: '{parent} has fallen ill, and lies abed at home in {town}. The physician says healing herbs might bring the fever down, if there were anyone to fetch them.',
    baseLevel: 'task', preconditions: ['obligation'], start: 'bedside', fairDays: 7, n: [2, 3], reward: { base: 0, regard: 25 },
    roles: { kin: KIN },
    beats: [
      { id: 'bedside', kind: 'hook', title: 'At the bedside', tasks: [{ type: 'talk', role: 'kin', label: 'Go to {parent}\'s bedside, and hear from {kin} how it is with them' }], next: 'herbs' },
      { id: 'herbs', kind: 'confrontation', title: 'The herbs', tasks: [{ type: 'collect', label: '{n} bundles of healing herbs, for {parent}', match: '^herbs$', count: 'n', deliverTo: 'kin' }], next: 'mended' },
      { id: 'mended', kind: 'aftermath', title: 'On the mend', tasks: [], next: null },
    ],
  },
  {
    id: 'tpl_parent_affairs', title: 'The affairs of {parent}', text: '{parent} is dead, and what was left is still to be settled with {kin} in {town}.',
    baseLevel: 'task', preconditions: ['obligation'], start: 'settle', fairDays: 14, reward: { base: 0, regard: 10 },
    roles: { kin: KIN },
    beats: [{
      id: 'settle', kind: 'hook', title: 'Settling it', next: 'done',
      tasks: [{ type: 'talk', role: 'kin', label: 'Settle the affairs of {parent} with {kin}', options: [
        { id: 'inherit', label: 'Take what was left to you ({amount})', gain: 'amount' },
        { id: 'waive', label: 'Leave it all to the family', regard: 15 },
      ] }],
    }, DONE],
  },
  {
    id: 'tpl_favour', title: 'What {contact} owes me', text: '{contact} owes me a favour, from the old days. It can be called in once.',
    baseLevel: 'task', preconditions: ['obligation'], start: 'call', reward: { base: 0, regard: 0 },
    roles: { contact: TIE },
    beats: [{
      id: 'call', kind: 'hook', title: 'Calling it in', next: 'done',
      tasks: [{ type: 'talk', role: 'contact', label: 'Call in the favour from {contact}', options: [
        { id: 'coin', label: 'Ask for coin to set you on your way ({amount})', gain: 'amount' },
        { id: 'word', label: 'Ask them to speak well of you about the town' },
      ] }],
    }, DONE],
  },
  {
    id: 'tpl_rival', title: 'The matter of {rival}', text: '{rival} has hated me since {since}, and {s:speaks|speaks} against me in {town}{why}.',
    baseLevel: 'task', preconditions: ['obligation'], start: 'face', fairDays: 14, reward: { base: 0, regard: 0 },
    roles: { rival: TIE },
    beats: [
      {
        id: 'face', kind: 'confrontation', title: 'Facing {rival}',
        tasks: [{ type: 'talk', role: 'rival', label: 'Have it out with {rival}', options: [
          { id: 'peace', label: 'Offer to put the past behind you (Persuasion)', check: { skill: 'persuasion', dc: 50 }, regard: 50 },
          { id: 'warn', label: 'Warn them off (Intimidation)', check: { skill: 'intimidation', dc: 50 }, regard: -10 },
          { id: 'leave', label: 'Walk away' },
        ] }],
        branches: { peace: 'done', 'peace:fail': 'standing', warn: 'done', 'warn:fail': 'standing', leave: 'standing' },
      },
      { id: 'standing', kind: 'aftermath', title: 'The rivalry stands', tasks: [], next: null },
      DONE,
    ],
  },
  {
    id: 'tpl_feud', title: 'The feud with {house}', text: 'My family and {house} of {town} have been at feud over a death neither side forgives{why}.',
    baseLevel: 'job', preconditions: ['obligation'], start: 'face', fairDays: 21, reward: { base: 0, regard: 0 },
    roles: { head: TIE },
    beats: [
      {
        id: 'face', kind: 'confrontation', title: 'The feud',
        tasks: [{ type: 'talk', role: 'head', label: 'Speak with {head}, head of {house}', options: [
          { id: 'peace', label: 'Seek an end to it (Persuasion)', check: { skill: 'persuasion', dc: 65 }, regard: 60 },
          { id: 'wergild', label: 'Offer blood money ({amount})', needs: 'debt', regard: 60 },
          { id: 'defy', label: 'Tell them it will never be forgiven', regard: -20 },
        ] }],
        branches: { peace: 'done', 'peace:fail': 'standing', wergild: 'done', defy: 'standing' },
      },
      { id: 'standing', kind: 'aftermath', title: 'The feud goes on', tasks: [], next: null },
      DONE,
    ],
  },
  {
    // The deserter's start (game/desertion.ts): settled from outside the engine, the way it went.
    id: 'tpl_deserter', title: 'Deserter', text: 'I was {rank} in the army of {realm}, and I ran. They hang deserters there, or worse. I must clear my name, or leave {realm} behind for good.',
    baseLevel: 'job', preconditions: ['obligation'], start: 'clear', reward: { base: 0, regard: 0 },
    binding: 'A deserter does not stop being one by forgetting it: the name is cleared, or the realm left behind.',
    roles: { realm: { source: 'obligationParty', onMissing: 'abort', onInvalidated: 'ignore' } },
    beats: [
      { id: 'clear', kind: 'hook', title: 'Clearing my name',
        tasks: [{ type: 'talk', role: 'realm', label: 'Buy a pardon or give yourself up to serve out your term (at a keep, barracks or town hall of {realm}, or an army camp), win a pardon by great deeds, or leave {realm} behind for good (a week beyond its borders)' }],
        branches: { pardon: 'cleared', served: 'cleared', deed: 'cleared', sentence: 'cleared', fled: 'fled' } },
      { id: 'cleared', kind: 'aftermath', title: 'My name cleared', tasks: [], next: null },
      { id: 'fled', kind: 'aftermath', title: 'Gone for good', tasks: [], next: null },
    ],
  },
  {
    id: 'tpl_omen', title: 'The sign in the cards', text: 'The cards said: {omen} {ruin}, {km} km to the {dir}, seems to answer them.',
    baseLevel: 'task', preconditions: ['country.lair'], start: 'go', fairDays: 7, reward: { base: 0, regard: 0 },
    roles: { giver: GIVER, ruin: { source: 'nearLair', onMissing: 'abort', onInvalidated: 'ignore' } },
    beats: [{ id: 'go', kind: 'investigate', title: 'The sign', tasks: [{ type: 'explore', role: 'ruin', label: '{ruin} seen' }], next: 'done' }, DONE],
  },
];


/**
 * More jobs from the town and its trades (stage Q2c): what the asker's own work wants, or what the
 * town about them is short of. Only built task types; the world supplies the who and where.
 */
const TRADE_JOBS: Template[] = [
  {
    id: 'job_firewood', title: 'Firewood wanted', text: '{giver} {s:needs|need} {n} bundles of firewood for the fires, within {days} days.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 5, n: [3, 6], reward: { base: 0, perN: 2, regard: 5 },
    posts: '^(bakery|inn|tavern|smithy|forge|bathhouse)$', asks: 'baker|smith|innkeeper|cook|alewife|potter|widow|laundress',
    beats: [{ id: 'bring', kind: 'hook', title: 'Firewood', tasks: [{ type: 'collect', label: '{n} bundles of firewood', match: '^firewood$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'job_mushrooms', title: 'Mushrooms for the pot', text: '{giver} will pay for {n} handfuls of mushrooms from the woods, within {days} days.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 4, n: [3, 5], reward: { base: 0, perN: 3, regard: 5 },
    posts: '^(inn|tavern)$', asks: 'cook|innkeeper|tapster|alewife',
    beats: [{ id: 'bring', kind: 'hook', title: 'Mushrooms', tasks: [{ type: 'collect', label: '{n} handfuls of mushrooms', match: '^mushrooms$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'job_fruit', title: 'Fruit and nuts for the ovens', text: '{giver} {s:wants|want} {n} measures of berries, nuts or apples for pies and loaves, within {days} days.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 5, n: [3, 6], reward: { base: 0, perN: 2, regard: 5 },
    posts: '^(bakery|market)$', asks: 'baker|confectioner|miller|cook',
    beats: [{ id: 'bring', kind: 'hook', title: 'Fruit and nuts', tasks: [{ type: 'collect', label: '{n} measures of berries, nuts or apples', match: '^(berries|nuts|apple)$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'job_feathers', title: 'Feathers for fletching', text: 'I need {n} bunches of good feathers to fletch arrows, within {days} days.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 7, n: [2, 4], reward: { base: 0, perN: 4, regard: 5 },
    asks: 'fletcher|bowyer|archer|hunter',
    beats: [{ id: 'bring', kind: 'hook', title: 'Feathers', tasks: [{ type: 'collect', label: '{n} bunches of feathers', match: '^feathers$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'job_horn', title: 'Antler and horn wanted', text: 'I work in horn and antler, and I am short of it. Bring me {n} pieces, within {days} days.',
    baseLevel: 'job', preconditions: ['country.hide'], roles: { giver: GIVER }, start: 'bring', days: 14, n: [2, 3], reward: { base: 0, perN: 8, regard: 5 },
    asks: 'carver|comb|horner|cutler|bowyer|turner',
    beats: [{ id: 'bring', kind: 'hook', title: 'Antler and horn', tasks: [{ type: 'collect', label: '{n} pieces of antler or horn', match: '^(antler|horn)$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'job_venom', title: 'Venom for the still', text: '{giver} will pay well for {n} venom sacs, taken with care, within {days} days.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 14, n: [1, 2], reward: { base: 5, perN: 15, regard: 5 },
    posts: '^(apothecary|college|tower)$', asks: 'apothecary|alchemist|physician|mage|wizard',
    beats: [{ id: 'bring', kind: 'hook', title: 'Venom', tasks: [{ type: 'collect', label: '{n} venom sacs', match: '^venom$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'job_physic', title: 'Physic for {town}', text: 'There is sickness in {town}, {km} km to the {dir}. {Giver} {s:sends|send} bandages and simples there, and {s:wants|want} them carried within {days} days.',
    baseLevel: 'job', preconditions: ['country.town'], roles: { giver: GIVER, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'carry', days: 6,
    reward: { base: 8, perKm: 1.5, regard: 10 }, posts: '^(apothecary|temple|shrine|hospital|almshouse)$', asks: 'apothecary|physician|herbalist|midwife|priest|nun',
    beats: [{ id: 'carry', kind: 'hook', title: 'The physic', tasks: [{ type: 'deliver', role: 'town', label: 'Carry the physic to {town}', item: { def: 'bandages', name: 'bundle of physic for {town}' } }], next: 'paid' }, PAID],
  },
  // Work of the factions for their members (F2: docs/design/factions.md).
  {
    id: 'job_guild_errand', title: 'For the guild: goods to {town}', text: '{Giver} {s:needs|need} a parcel of the guild\'s goods carried to a fellow of the trade in {town}, {km} km to the {dir}, within {days} days. The guild pays, and remembers who serves it.',
    baseLevel: 'job', preconditions: ['country.town'], roles: { giver: GIVER, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'carry', days: 8,
    reward: { base: 10, perKm: 2, regard: 10 }, faction: ['guild', 'trade'],
    beats: [{ id: 'carry', kind: 'hook', title: 'The guild\'s goods', tasks: [{ type: 'deliver', role: 'town', label: 'Carry the guild\'s goods to {town}', item: { def: 'supplies', name: 'guild parcel for {town}' } }], next: 'paid' }, PAID],
  },
  {
    id: 'job_order_charge', title: 'The order\'s charge: {preys}', text: '{Giver} {s:lays|lay} a charge on you, as one of the order: {troubled} been troubling the country. Put them down within {days} days, and report.',
    baseLevel: 'job', preconditions: ['country.predator'], roles: { giver: GIVER, prey: { source: 'regionPredator', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'hunt', days: 14,
    reward: { base: 10, perPrey: true, regard: 12 }, faction: ['order'],
    beats: [
      { id: 'hunt', kind: 'confrontation', title: 'The charge', tasks: [{ type: 'defeat', role: 'prey', label: '{preyN} killed', count: 'prey' }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'The report', tasks: [{ type: 'talk', role: 'giver', label: 'Report to {giver}' }], next: null },
    ],
  },
  {
    id: 'job_alms', title: 'Bread for the poor', text: '{Giver} {s:gathers|gather} food for the poor of the faith: bring {n} loaves, cheeses or the like within {days} days.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 7, n: [3, 6], reward: { base: 4, perN: 1, regard: 10 }, faction: ['faith'],
    beats: [{ id: 'bring', kind: 'hook', title: 'The alms', tasks: [{ type: 'collect', label: '{n} loaves, cheeses or other food that keeps', match: '^(bread|cheese|dried_meat|dried_fish|salt_meat|salt_fish|smoked_meat|smoked_fish|apple|nuts)$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'job_cult_rite', title: 'A rite at {ruin}', text: '{Giver} {s:whispers|whisper} of a rite: go to {ruin}, {km} km to the {dir}, and come back to tell of what waits there. Speak of it to no one else.',
    baseLevel: 'job', preconditions: ['country.lair'], roles: { giver: GIVER, ruin: { source: 'nearLair', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'go', days: 14,
    reward: { base: 20, perKm: 2, regard: 12 }, faction: ['cult'],
    beats: [
      { id: 'go', kind: 'investigate', title: 'The rite', tasks: [{ type: 'explore', role: 'ruin', label: '{ruin} seen' }], next: 'report' },
      { id: 'report', kind: 'aftermath', title: 'What waits there', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver}, and no one else' }], next: null },
    ],
  },
  {
    id: 'job_rebel_word', title: 'Word for friends in {town}', text: '{Giver} {s:has|have} word for friends of the cause in {town}, {km} km to the {dir}. Carry it within {days} days, and let no one read it: the watch hang those who carry such things.',
    baseLevel: 'job', preconditions: ['country.town'], roles: { giver: GIVER, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'carry', days: 8,
    reward: { base: 15, perKm: 2, regard: 12 }, faction: ['rebels'],
    beats: [{ id: 'carry', kind: 'hook', title: 'The word', tasks: [{ type: 'deliver', role: 'town', label: 'Carry the word to {town}, unread and unseen', item: { def: 'letter', name: 'sealed word for {town}', contraband: true } }], next: 'paid' }, PAID],
  },
  // Work of the underworld (from review, 10 December 2026): asked by rogues, of a known criminal.
  {
    id: 'job_smuggle', title: 'A parcel for {town}', text: '{Giver} {s:has|have} a parcel that must reach {town}, {km} km to the {dir}, without the watch looking inside it. Within {days} days; the one who waits there pays.',
    baseLevel: 'job', preconditions: ['country.town'], roles: { giver: GIVER, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'carry', days: 8,
    reward: { base: 20, perKm: 4, regard: 8 }, rogue: { criminal: 15 },
    beats: [{ id: 'carry', kind: 'hook', title: 'The parcel', tasks: [{ type: 'deliver', role: 'town', label: 'Carry the parcel to {town}, unopened and unseen', item: { def: 'supplies', name: 'wrapped parcel for {town}', contraband: true } }], next: 'paid' }, PAID],
  },
  {
    id: 'job_fence', title: 'No questions asked', text: '{Giver} will take {n} rings, trinkets or other small valuables off your hands, no questions asked, within {days} days.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 10, n: [2, 4], reward: { base: 0, perN: 22, regard: 8 }, rogue: { criminal: 15 },
    beats: [{ id: 'bring', kind: 'hook', title: 'The goods', tasks: [{ type: 'collect', label: '{n} rings, trinkets or other small valuables', match: '^(ring|signet_ring|trinket|necklace|brooch|earrings|bracelet|anklet|gem|circlet)$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'job_supplies', title: 'Goods for {town}', text: '{giver} {s:has|have} a pack of goods sold to a buyer in {town}, {km} km to the {dir}. Carry it there within {days} days; the buyer pays the carrier.',
    baseLevel: 'job', preconditions: ['country.town'], roles: { giver: GIVER, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'carry', days: 8,
    reward: { base: 4, perKm: 2, regard: 5 }, posts: '^(market|chandlery|countinghouse|warehouse|guildhall|guild:.*)$', asks: 'merchant|trader|chandler|carter|pedlar|peddler|grocer|draper',
    beats: [{ id: 'carry', kind: 'hook', title: 'The goods', tasks: [{ type: 'deliver', role: 'town', label: 'Carry the goods to {town}', item: { def: 'supplies', name: 'pack of goods for {town}' } }], next: 'paid' }, PAID],
  },
  {
    id: 'job_rats', title: 'Rats at {place}', text: 'Rats have got into the stores at {place}: {preyN} or more. {Giver} will pay for each one killed there, within {days} days.',
    baseLevel: 'job', preconditions: ['giver.rats'], pests: 'rats', roles: { giver: GIVER, prey: { source: 'fixedSpecies', species: 'rat', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'hunt', days: 5,
    reward: { base: 2, perPrey: true, regard: 5 }, posts: '^(granary|mill|warehouse|inn|tavern|bakery|brewery)$', asks: 'miller|baker|innkeeper|grocer|chandler|brewer',
    beats: [
      { id: 'hunt', kind: 'confrontation', title: 'The rats', tasks: [{ type: 'defeat', role: 'prey', near: 'place', label: '{preyN} killed at {place}', count: 'prey' }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'Paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} the rats are dealt with' }], next: null },
    ],
  },
  {
    id: 'job_fox', title: 'The fox at {place}', text: 'The rats at {place} have drawn a fox: it comes by night, and has taken the hens as well as the rats. {Giver} will pay to be rid of it, within {days} days.',
    baseLevel: 'job', preconditions: ['giver.fox'], pests: 'fox', roles: { giver: GIVER, prey: { source: 'fixedSpecies', species: 'fox', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'hunt', days: 6,
    reward: { base: 6, regard: 6 }, posts: '^(granary|mill|warehouse|inn|tavern|bakery|brewery)$', asks: 'miller|baker|innkeeper|grocer|chandler|brewer',
    beats: [
      { id: 'hunt', kind: 'confrontation', title: 'The fox', tasks: [{ type: 'defeat', role: 'prey', near: 'place', label: 'The fox killed at {place}, when it comes by night', count: 1 }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'Paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} the fox is dead' }], next: null },
    ],
  },
  {
    id: 'job_watch', title: 'A night by {ruin}', text: 'Lights are seen at {ruin}, {km} km to the {dir}. {Giver} will pay someone to watch it through a night and a day, and say what comes and goes, within {days} days.',
    baseLevel: 'job', preconditions: ['country.lair'], roles: { giver: GIVER, ruin: { source: 'nearLair', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'go', days: 14,
    reward: { base: 20, perKm: 2, regard: 10 }, posts: '^(barracks|command|watchhouse|order:knights|order:mercenaries)$', asks: 'reeve|bailiff|sergeant|watchman|guard|constable',
    beats: [
      { id: 'go', kind: 'investigate', title: 'Getting there', tasks: [{ type: 'explore', role: 'ruin', label: '{ruin} reached' }], next: 'watch' },
      { id: 'watch', kind: 'complication', title: 'The watch', tasks: [{ type: 'survive', label: 'Keep watch on {ruin} for a day and a night', hours: 24 }], next: 'report' },
      { id: 'report', kind: 'aftermath', title: 'The report', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} what you saw at {ruin}' }], next: null },
    ],
  },
];

/**
 * Jobs from the asker's own people (stage Q2c): the ties every resident has (core people ties:
 * friend, rival, owes, owed, feud, sweetheart, kin, partner) make the premise, and the one tied is
 * a real resident of the town, found at home. An asker without such a tie, or whose tied
 * neighbour is not about, simply has nothing of this kind to ask.
 */
const OTHER = (tie: string): RoleSpec => ({ source: 'giverTie', tie, onMissing: 'abort', onInvalidated: 'overtaken' });
const TIE_JOBS: Template[] = [
  {
    id: 'tie_debt', title: 'What {other} owes', text: '{Other}, the {otherTrade}, owes me money and will not pay. Get it from them, and I will give you a share.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER, other: OTHER('owed') }, start: 'press', days: 10, reward: { base: 12, regard: 10, noPayOn: ['press:fail', 'threaten:fail', 'spare'] },
    asks: '.',
    beats: [
      {
        id: 'press', kind: 'confrontation', title: 'The debt',
        tasks: [{ type: 'talk', role: 'other', label: 'Ask {other} for what they owe', options: [
          { id: 'press', label: 'Tell them it is owed, and fairly (Persuasion)', check: { skill: 'persuasion', dc: 45 } },
          { id: 'threaten', label: 'Tell them what comes of not paying (Intimidation)', check: { skill: 'intimidation', dc: 40 }, regard: -15 },
          { id: 'spare', label: 'Hear them out, and let it be', regard: 15 },
        ] }],
        branches: { press: 'bring', threaten: 'bring', 'press:fail': 'unpaid', 'threaten:fail': 'unpaid', spare: 'unpaid' },
      },
      { id: 'bring', kind: 'aftermath', title: 'The money', tasks: [{ type: 'talk', role: 'giver', label: 'Bring the money to {giver}' }], next: 'paid' },
      { id: 'unpaid', kind: 'aftermath', title: 'Not paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} the debt is not paid' }], next: null },
      PAID,
    ],
  },
  {
    id: 'tie_mediate', title: 'Peace with {other}', text: '{Other}, the {otherTrade}, and I have been at odds too long. Speak to them for me; I would have it ended.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER, other: OTHER('feud|rival') }, start: 'speak', days: 14, reward: { base: 8, regard: 20, noPayOn: ['mend:fail', 'gift:fail'] },
    asks: '.',
    beats: [
      {
        id: 'speak', kind: 'confrontation', title: 'Speaking for {giver}',
        tasks: [{ type: 'talk', role: 'other', label: 'Speak with {other} for {giver}', options: [
          { id: 'mend', label: 'Ask them to let the quarrel go (Persuasion)', check: { skill: 'persuasion', dc: 55 }, regard: 10 },
          { id: 'gift', label: 'Tell them {giver} is sorry, and say it well (Deception)', check: { skill: 'deception', dc: 45 } },
        ] }],
        branches: { mend: 'word', gift: 'word', 'mend:fail': 'refused', 'gift:fail': 'refused' },
      },
      { id: 'word', kind: 'aftermath', title: 'Their answer', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that {other} will make peace' }], next: 'paid' },
      { id: 'refused', kind: 'aftermath', title: 'Refused', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that {other} will not hear of it' }], next: null },
      PAID,
    ],
  },
  {
    id: 'tie_letter', title: 'A letter for {other}', text: 'Will you carry a letter to {other}, the {otherTrade}? Into their own hands, and say nothing of it to anyone.',
    baseLevel: 'task', preconditions: [], roles: { giver: GIVER, other: OTHER('sweetheart') }, start: 'carry', days: 3, reward: { base: 3, regard: 15 },
    asks: '.',
    beats: [{ id: 'carry', kind: 'hook', title: 'The letter', tasks: [{ type: 'deliver', role: 'other', label: 'Give the letter to {other}', item: { def: 'letter', name: 'folded letter for {other}' } }], next: 'paid' }, PAID],
  },
  {
    id: 'tie_parcel', title: 'A parcel for {other}', text: 'My kin {other}, the {otherTrade}, has gone without. Take this parcel to them for me; my legs are not what they were.',
    baseLevel: 'task', preconditions: [], roles: { giver: GIVER, other: OTHER('kin') }, start: 'carry', days: 3, reward: { base: 2, regard: 10 },
    asks: '.',
    beats: [{ id: 'carry', kind: 'hook', title: 'The parcel', tasks: [{ type: 'deliver', role: 'other', label: 'Take the parcel to {other}', item: { def: 'bread', name: 'parcel for {other}' } }], next: 'paid' }, PAID],
  },
  {
    id: 'tie_repay', title: 'Paying {other} back', text: 'I owe {other}, the {otherTrade}, and I have it now. Carry it to them with my thanks, and I will see you right.',
    baseLevel: 'task', preconditions: [], roles: { giver: GIVER, other: OTHER('owes') }, start: 'carry', days: 4, reward: { base: 4, regard: 10 },
    asks: '.',
    beats: [{ id: 'carry', kind: 'hook', title: 'The repayment', tasks: [{ type: 'deliver', role: 'other', label: 'Carry the repayment to {other}', item: { def: 'pouch', name: 'sealed purse for {other}' } }], next: 'paid' }, PAID],
  },
  {
    id: 'tie_look_in', title: 'Looking in on {other}', text: 'I have not seen {other}, the {otherTrade}, for days. Look in on them, will you, and tell me how they are?',
    baseLevel: 'task', preconditions: [], roles: { giver: GIVER, other: OTHER('friend|partner') }, start: 'visit', days: 3, reward: { base: 1, regard: 10 },
    asks: '.',
    beats: [
      { id: 'visit', kind: 'hook', title: 'Looking in', tasks: [{ type: 'talk', role: 'other', label: 'Look in on {other}' }], next: 'tell' },
      { id: 'tell', kind: 'aftermath', title: 'Word back', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} how {other} is' }], next: 'paid' },
      PAID,
    ],
  },
];

/**
 * Contracts on monsters (stage Q2d; docs/design/monsters.md): the notice boards' work for monster
 * hunters. The beast is one the country's bestiary has (or one of the sewers below); it waits where
 * the contract says; its signs, read on the ground, tell what it is and what harms it most.
 */
const CONTRACTS: Template[] = [
  {
    id: 'contract_lair', title: 'Contract: the {beast} of {ruin}', text: 'Wanted: a hunter of monsters. A {beast} has been seen about {ruin}, {km} km to the {dir}, and people have died of it. {Giver} will pay whoever kills it, within {days} days.',
    baseLevel: 'job', preconditions: ['country.monster', 'country.lair'], start: 'signs', days: 21, reward: { base: 80, perKm: 3, regard: 25 },
    roles: { giver: GIVER, beast: { source: 'regionMonster', onMissing: 'abort', onInvalidated: 'ignore' }, ruin: { source: 'nearLair', onMissing: 'abort', onInvalidated: 'ignore' } },
    posts: '^(inn|tavern|barracks|command|townhall|guildhall|watchhouse|order:knights|order:hunters|order:mercenaries)$', asks: 'reeve|bailiff|headman|elder|steward|alderman|sergeant|watchman',
    beats: [
      { id: 'signs', kind: 'investigate', title: 'The signs', tasks: [{ type: 'investigate', role: 'ruin', label: 'Read the signs of the {beast} about {ruin}', leads: 'role', clue: { skills: ['tracking', 'survival'], dc: 35, need: 1, said: '{beastSigns}: the work of a {beast}. {BeastLore}' } }], next: 'hunt' },
      { id: 'hunt', kind: 'confrontation', title: 'The hunt', tasks: [{ type: 'defeat', role: 'beast', waitsAt: 'ruin', near: 'ruin', nearM: 2000, label: 'The {beast} of {ruin} killed', count: 1 }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'The bounty', tasks: [{ type: 'talk', role: 'giver', label: 'Claim the bounty from {giver}' }], next: null },
    ],
  },
  {
    id: 'contract_night', title: 'Contract: what comes by night', text: 'Something comes to {town} by night, takes the beasts in their pens and has killed a man on the road. Those who saw it say it was a {beast}. {Giver} will pay whoever kills it, within {days} days.',
    baseLevel: 'job', preconditions: ['country.monster'], start: 'watch', days: 14, reward: { base: 70, regard: 30 },
    roles: { giver: GIVER, beast: { source: 'regionMonster', onMissing: 'abort', onInvalidated: 'ignore' } },
    posts: '^(inn|tavern|temple|shrine|townhall|watchhouse|barracks)$', asks: 'farmer|shepherd|herder|swineherd|cottar|reeve|headman|elder|priest',
    beats: [
      { id: 'watch', kind: 'confrontation', title: 'The night watch', tasks: [{ type: 'defeat', role: 'beast', waitsAt: 'giver', byNight: true, near: 'giver', nearM: 3000, label: 'The {beast} killed when it comes by night', count: 1 }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'The bounty', tasks: [{ type: 'talk', role: 'giver', label: 'Claim the bounty from {giver}' }], next: null },
    ],
  },
  {
    id: 'contract_sewer', title: 'Contract: the sewers of {town}', text: 'The sewers of {town} are not safe: {beasts} have been seen below, and the men who clear the drains will not go down. {BeastLore} {Giver} will pay for {n} of them killed, within {days} days.',
    baseLevel: 'job', preconditions: ['town.sewer'], start: 'down', days: 10, n: [2, 4], reward: { base: 20, perN: 10, regard: 15 },
    roles: { giver: GIVER, beast: { source: 'belowMonster', below: 'sewer', onMissing: 'abort', onInvalidated: 'ignore' } },
    posts: '^(townhall|guildhall|watchhouse|barracks|command|inn|tavern)$', asks: 'alderman|steward|bailiff|sergeant|watchman|constable|tanner|dyer|reeve',
    beats: [
      { id: 'down', kind: 'confrontation', title: 'Below', tasks: [{ type: 'defeat', role: 'beast', near: 'giver', nearM: 3000, label: '{n} {beasts} killed in the sewers', count: 'n' }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'The bounty', tasks: [{ type: 'talk', role: 'giver', label: 'Claim the bounty from {giver}' }], next: null },
    ],
  },
];

/** A curse's own work (from play, 1 December 2026): a job lifting a curse of one kind, in its own way. */
function curseJob(id: string, curse: string, title: string, text: string, beats: BeatSpec[], start: string): Template {
  return {
    id, title, text: `A curse lies on the country about {ruin}, {km} km to the {dir}. {ruinStory} ${text} {Giver} will pay whoever lifts it, within {days} days.`,
    baseLevel: 'job', preconditions: ['country.lair'], start, days: 40, reward: { base: 80, perKm: 3, regard: 30 },
    roles: { giver: GIVER, ruin: { source: 'nearLair', cursed: true, curse: `^${curse}$`, onMissing: 'abort', onInvalidated: 'ignore' } },
    posts: '^(temple|shrine|chapel|monastery|order:.*)$', asks: 'priest|wise woman|cunning|hermit|druid|monk|friar',
    beats: [...beats, { id: 'claim', kind: 'aftermath', title: 'Paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that the curse is lifted' }], next: null }],
  };
}

/**
 * Each kind of curse lifted in its own way (core nature/curses.ts, `lifting`; game/curses.ts): the
 * Long Winter by the summer fire kindled again at its heart; the Whispering by burning the thing that
 * whispers; the Wasting by burning the wax image; the Drowned Call by burying the drowned; the
 * Endless Maze by setting a boundary stone back by the road; the Beast Shape by breaking the
 * witch's power at its heart, then the rites. (The Withering and the Unquiet Grave: the rites, job_curse.)
 */
const CURSE_JOBS: Template[] = [
  curseJob('curse_winter', 'eternal-winter', 'The winter at {ruin}', 'They say it will end only when the summer fire is kindled again at its heart.', [
    { id: 'kindle', kind: 'confrontation', title: 'The summer fire', tasks: [{ type: 'dispose', role: 'ruin', at: 'ruin', by: 'kindle', lifts: true, label: 'Carry firewood to {ruin} and kindle the summer fire there' }], next: 'claim' },
  ], 'kindle'),
  curseJob('curse_whisper', 'madness', 'The whispering at {ruin}', 'Something in it whispers, and it must be found and burned.', [
    { id: 'burn', kind: 'confrontation', title: 'The thing that whispers', tasks: [{ type: 'dispose', role: 'ruin', at: 'ruin', by: 'burn', plant: { def: 'statue', name: 'whispering idol' }, lifts: true, label: 'Find the whispering idol in {ruin} and burn it in a fire' }], next: 'claim' },
  ], 'burn'),
  curseJob('curse_wasting', 'wasting', 'The wasting at {ruin}', 'A wax image was made there to waste the living, and while it lasts the curse will hold.', [
    { id: 'burn', kind: 'confrontation', title: 'The wax image', tasks: [{ type: 'dispose', role: 'ruin', at: 'ruin', by: 'burn', plant: { def: 'trinket', name: 'wax image' }, lifts: true, label: 'Find the wax image in {ruin} and burn it in a fire' }], next: 'claim' },
  ], 'burn'),
  curseJob('curse_drowned', 'drowning', 'The drowned of {ruin}', 'The drowned will not rest until their bones are raised and buried in holy ground.', [
    { id: 'bury', kind: 'confrontation', title: 'The bones of the drowned', tasks: [{ type: 'dispose', role: 'ruin', at: 'ruin', by: 'bury', plant: { def: 'trinket', name: 'bones of the drowned' }, lifts: true, label: 'Raise the bones of the drowned from {ruin} and bury them in a graveyard' }], next: 'claim' },
  ], 'bury'),
  curseJob('curse_maze', 'wandering-roads', 'The lost ways of {ruin}', 'The old boundary stone was taken from its place, and the ways will not run straight until it is set back by the road.', [
    { id: 'set', kind: 'confrontation', title: 'The boundary stone', tasks: [{ type: 'dispose', role: 'ruin', at: 'ruin', by: 'set', plant: { def: 'stone', name: 'boundary stone' }, lifts: true, label: 'Find the boundary stone in {ruin} and set it back by a road' }], next: 'claim' },
  ], 'set'),
  curseJob('curse_beast', 'beast-shape', 'The beasts of {ruin}', 'Whatever laid it still lives at its heart; its power must be broken, and the rites spoken there.', [
    { id: 'clear', kind: 'confrontation', title: 'Breaking its power', tasks: [{ type: 'defeat', role: 'ruin', at: 'ruin', label: 'Break the power at {ruin}: kill all that lives there' }], next: 'lift' },
    { id: 'lift', kind: 'confrontation', title: 'The rites', tasks: [{ type: 'lift', role: 'ruin', at: 'ruin', label: 'Lift the curse at {ruin}' }], next: 'claim' },
  ], 'clear'),
];

/**
 * Work in the places below and about (from play, 30 November 2026; game/quests/places.ts): a ruin
 * or a tower cleared of what has taken it, the dead of a crypt laid to rest, a family's heirloom
 * fetched from where it was lost, and a curse lifted at its heart.
 */
const PLACE_JOBS: Template[] = [
  {
    id: 'job_clear', title: 'Clear {ruin}', text: 'Something has taken {ruin}, {km} km to the {dir}, and folk are afraid to pass it. {Giver} will pay to have it cleared of whatever lives there, within {days} days.',
    baseLevel: 'job', preconditions: ['country.lair'], start: 'go', days: 21, reward: { base: 30, perKm: 3, regard: 15 },
    roles: { giver: GIVER, ruin: { source: 'nearLair', kinds: '^(tower|ruin|camp|mine|cave|prison|school|commandery|retreat)$', onMissing: 'abort', onInvalidated: 'ignore' } },
    posts: '^(inn|tavern|barracks|command|order:knights|order:mercenaries|guildhall)$', asks: 'reeve|bailiff|steward|miller|carter|drover',
    beats: [
      { id: 'go', kind: 'confrontation', title: 'Clearing {ruin}', tasks: [{ type: 'defeat', role: 'ruin', at: 'ruin', label: 'Clear {ruin} of all that lives there' }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'Paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that {ruin} is cleared' }], next: null },
    ],
  },
  {
    id: 'job_rest', title: 'The dead of {ruin}', text: 'The dead of {ruin}, {km} km to the {dir}, do not lie quiet. {Giver} will pay whoever puts down what walks there and lays them to rest with the proper rites, within {days} days.',
    baseLevel: 'job', preconditions: ['country.lair'], start: 'go', days: 21, reward: { base: 25, perKm: 3, regard: 20 },
    roles: { giver: GIVER, ruin: { source: 'nearLair', kinds: '^(crypt|catacomb)$', onMissing: 'abort', onInvalidated: 'ignore' } },
    posts: '^(temple|shrine|chapel|monastery|order:.*)$', asks: 'priest|monk|nun|sexton|gravedigger|friar',
    beats: [
      { id: 'go', kind: 'confrontation', title: 'Laying them to rest', tasks: [{ type: 'lift', role: 'ruin', at: 'ruin', label: 'Lay the dead of {ruin} to rest' }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'Paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that the dead of {ruin} rest' }], next: null },
    ],
  },
  {
    id: 'job_heirloom', title: 'The heirloom in {ruin}', text: 'My family\'s reliquary was lost in {ruin}, {km} km to the {dir}, when we fled it long ago. Whatever is there now, bring it back to me within {days} days, and I will pay well.',
    baseLevel: 'job', preconditions: ['country.lair'], start: 'fetch', days: 28, reward: { base: 45, perKm: 3, regard: 20 },
    roles: { giver: GIVER, ruin: { source: 'nearLair', kinds: '^(tower|ruin|crypt|catacomb|mine|cave)$', onMissing: 'abort', onInvalidated: 'ignore' } },
    asks: 'merchant|noble|lord|lady|widow|steward|squire|knight',
    beats: [
      { id: 'fetch', kind: 'confrontation', title: 'Into {ruin}', tasks: [{ type: 'retrieve', role: 'ruin', at: 'ruin', plant: { def: 'trinket', name: 'family reliquary' }, deliverTo: 'giver', label: 'Bring the family reliquary from {ruin} to {giver}' }], next: 'paid' },
      PAID,
    ],
  },
  {
    id: 'job_curse', title: 'The curse on {ruin}', text: 'A curse lies on the country about {ruin}, {km} km to the {dir}. {ruinStory} {Giver} will pay whoever lifts it: clear what haunts its heart, and speak the rites there, within {days} days.',
    baseLevel: 'job', preconditions: ['country.lair'], start: 'lift', days: 30, reward: { base: 70, perKm: 3, regard: 30 },
    roles: { giver: GIVER, ruin: { source: 'nearLair', cursed: true, curse: '^(blight|restless-dead|bitter-water)?$', onMissing: 'abort', onInvalidated: 'ignore' } },
    posts: '^(temple|shrine|chapel|monastery)$', asks: 'priest|wise woman|cunning|hermit|druid',
    beats: [
      { id: 'lift', kind: 'confrontation', title: 'The heart of the curse', tasks: [{ type: 'lift', role: 'ruin', at: 'ruin', label: 'Lift the curse at {ruin}' }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'Paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that the curse is lifted' }], next: null },
    ],
  },
  ...CURSE_JOBS,
];

/**
 * The work of a town the plague has come to (docs/design/illness.md, stage 5; game/epidemics.ts):
 * herbs for the physicians and the priests who tend the sick; the rats that bring it, killed; the
 * council's letter carried out to a town about, begging physicians and bread (its bearer let out
 * through the gates of a town shut); and the rich who would flee, seen safely away while the gates
 * are open.
 */
const PLAGUE_JOBS: Template[] = [
  {
    id: 'plague_herbs', title: 'Herbs for the sick', text: 'The plague is on us, and the sick lie in every street. {Giver} {s:needs|need} {n} bundles of healing herbs, and soon, within {days} days.',
    baseLevel: 'job', preconditions: ['town.plague'], roles: { giver: GIVER }, start: 'bring', days: 5, n: [4, 8], reward: { base: 10, perN: 8, regard: 15 },
    posts: '^(apothecary|temple|shrine|hospital|almshouse|infirmary)$', asks: 'physician|apothecary|herbalist|priest|monk|nun|friar|midwife|surgeon',
    beats: [{ id: 'bring', kind: 'hook', title: 'Herbs', tasks: [{ type: 'collect', label: '{n} bundles of healing herbs', match: '^herbs$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'plague_rats', title: 'The rats that bring it', text: 'The rats are thick with fleas, and where they run the plague follows. {Giver} will pay for {preyN} killed, within {days} days. Burn what you kill.',
    baseLevel: 'job', preconditions: ['town.plague'], roles: { giver: GIVER, prey: { source: 'fixedSpecies', species: 'rat', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'hunt', days: 5,
    reward: { base: 4, perPrey: true, regard: 10 }, posts: '^(moot|moot hall|guildhall|barracks|command|granary|warehouse)$', asks: 'reeve|alderman|bailiff|steward|sergeant|watch|miller|baker',
    beats: [
      { id: 'hunt', kind: 'confrontation', title: 'The rats', tasks: [{ type: 'defeat', role: 'prey', waitsAt: 'giver', near: 'giver', nearM: 1500, label: '{preyN} killed in {town}', count: 'prey' }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'Paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} the rats are dealt with' }], next: null },
    ],
  },
  {
    id: 'plague_letter', title: 'Word to {town}', text: 'The plague is in the town. {Giver} {s:needs|need} a letter carried to {town}, {km} km to the {dir}, begging physicians, herbs and bread. The bearer will be let out through the gates. Within {days} days.',
    baseLevel: 'job', preconditions: ['town.plague', 'country.town'], roles: { giver: GIVER, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'carry', days: 6,
    reward: { base: 12, perKm: 2, regard: 15 }, posts: '^(moot|moot hall|guildhall|temple|hospital)$', asks: 'reeve|alderman|bailiff|steward|priest|physician',
    beats: [{ id: 'carry', kind: 'hook', title: 'The letter', tasks: [{ type: 'deliver', role: 'town', label: 'Carry the council\'s letter to {town}', item: { def: 'letter', name: 'council\'s letter to {town}' } }], next: 'paid' }, PAID],
  },
  {
    ...ESCORT, id: 'plague_flee', title: 'Away from the plague', preconditions: ['country.town', 'town.plague', 'town.open'],
    text: 'The plague is in the town, and I will not stay to die of it. I must get to {dest}, {km} km to the {dir}, before they shut the gates. Will you see me there safely?',
    asks: 'merchant|trader|banker|goldsmith|noble|lord|lady|steward|widow|scholar', wordsByTrade: [], reward: { base: 20, perKm: 1.5, regard: 12 },
  },
];

/**
 * The army's own work (from 10 December 2026; game/events.ts): a patrol's sergeant, or a camp's,
 * sends a dispatch to the garrison of a town about. Asked only there, never posted.
 */
const ARMY_JOBS: Template[] = [
  {
    id: 'war_dispatch', title: 'A dispatch for {town}', text: '{Giver} {s:has|have} a dispatch for the garrison of {town}, {km} km to the {dir}, and no rider to spare. Carry it within {days} days; the garrison pays on delivery.',
    baseLevel: 'job', preconditions: ['country.town'], roles: { giver: GIVER, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'carry', days: 5,
    reward: { base: 10, perKm: 2, regard: 10 },
    beats: [{ id: 'carry', kind: 'hook', title: 'The dispatch', tasks: [{ type: 'deliver', role: 'town', label: 'Carry the dispatch to {town}', item: { def: 'letter', name: 'army dispatch for {town}' } }], next: 'paid' }, PAID],
  },
];

/**
 * Work in a city of the deep whose realm is at war (docs/design/underworld.md, U6): word carried to
 * a friendly city, the enemy's city scouted, a captive ransomed from it, and the enemy's bands struck
 * in the tunnels.
 */
const WAR_POSTS = '^(barracks|command|keep|moot|moot hall|guildhall|townhall|tavern|inn)$', WAR_ASKS = 'warden|captain|guard|soldier|sergeant|merchant|priest|priestess';
const WAR_JOBS: Template[] = [
  {
    id: 'war_message', title: 'Word to {ally}', text: 'The war with the {foePeople} goes hard. {Giver} {s:needs|need} a sealed message carried to our friends in {ally}, {km} km away through the tunnels, within {days} days.',
    baseLevel: 'job', preconditions: ['deep.war', 'deep.ally'], roles: { giver: GIVER, ally: { source: 'warAlly', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'carry', days: 20,
    reward: { base: 20, perKm: 0.3, regard: 15 }, posts: WAR_POSTS, asks: WAR_ASKS,
    beats: [{ id: 'carry', kind: 'hook', title: 'The message', tasks: [{ type: 'deliver', role: 'ally', label: 'Carry the message to {ally}', item: { def: 'letter', name: 'sealed message for {ally}' } }], next: 'paid' }, PAID],
  },
  {
    id: 'war_scout', title: 'Scout {foe}', text: 'We must know what the {foePeople} are about. {Giver} will pay someone to go to {foe}, {km} km away, look the place over, and come back to tell of it, within {days} days.',
    baseLevel: 'job', preconditions: ['deep.war'], roles: { giver: GIVER, foe: { source: 'warFoe', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'go', days: 24,
    reward: { base: 30, perKm: 0.4, regard: 20 }, posts: WAR_POSTS, asks: WAR_ASKS,
    beats: [
      { id: 'go', kind: 'investigate', title: 'The enemy', tasks: [{ type: 'explore', role: 'foe', label: '{foe} seen' }], next: 'report' },
      { id: 'report', kind: 'aftermath', title: 'The report', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} what you saw in {foe}' }], next: null },
    ],
  },
  {
    id: 'war_ransom', title: 'A ransom for {foe}', text: 'One of ours, {captive}, is held captive in {foe}, {km} km away. {Giver} {s:asks|ask} someone to carry the ransom there, leave it with those who hold {captive}, and bring {captive} home, within {days} days.',
    baseLevel: 'job', preconditions: ['deep.war'], roles: { giver: GIVER, foe: { source: 'warFoe', onMissing: 'abort', onInvalidated: 'ignore' }, captive: { source: 'captive', onMissing: 'abort', onInvalidated: 'fail' }, home: { source: 'giverTown', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'carry', days: 30,
    reward: { base: 35, perKm: 0.6, regard: 25 }, posts: WAR_POSTS, asks: WAR_ASKS,
    beats: [
      { id: 'carry', kind: 'hook', title: 'The ransom', tasks: [{ type: 'deliver', role: 'foe', label: 'Carry the ransom to {foe}', item: { def: 'pouch', name: 'ransom purse for {foe}' } }], next: 'free' },
      // Paid, the captive is let go to the wanderer, to be seen safely home (game/quests/escort.ts).
      { id: 'free', kind: 'hook', title: 'Home with {captive}', tasks: [{ type: 'escort', role: 'captive', deliverTo: 'home', label: 'Bring {captive} safely home to {home}' }], next: 'word' },
      { id: 'word', kind: 'aftermath', title: 'Home again', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that {captive} is home' }], next: null },
    ],
  },
  {
    id: 'war_raid', title: 'Strike at the {foePeople}', text: 'The {foePeople} send their bands through the tunnels against us. {Giver} will pay for every one of their warriors struck down, {n} at the least, within {days} days.',
    baseLevel: 'job', preconditions: ['deep.war'], roles: { giver: GIVER, band: { source: 'warBand', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'raid', days: 20, n: [2, 4],
    reward: { base: 15, perN: 12, regard: 20 }, posts: WAR_POSTS, asks: WAR_ASKS,
    beats: [
      { id: 'raid', kind: 'confrontation', title: 'The raid', tasks: [{ type: 'defeat', role: 'band', label: '{n} {band} struck down', count: 'n' }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'Paid', tasks: [{ type: 'talk', role: 'giver', label: 'Claim the reward from {giver}' }], next: null },
    ],
  },
];

/**
 * Work in a city of the deep in peace (from 4 December 2026; docs/design/underworld.md): a bounty on
 * the beasts of the caverns about, a fallen city cleared of what holds it, the horror of an abyss
 * or a burning rift slain, and a merchant seen safely through the tunnels to another city.
 */
const DEEP_POSTS = '^(barracks|command|keep|moot|moot hall|guildhall|townhall|tavern|inn|guild:.*)$', DEEP_ASKS = 'warden|captain|guard|merchant|priest|priestess|reeve|elder|farmer|hunter';
const DEEP_JOBS: Template[] = [
  {
    id: 'deep_bounty', title: 'Bounty: the {beast} of {cavern}', text: 'A {beast} lairs in {cavern}, {km} km off through the tunnels, and has taken travellers there. {BeastLore} {Giver} will pay whoever kills it, within {days} days.',
    baseLevel: 'job', preconditions: ['deep.beasts'], start: 'hunt', days: 21, reward: { base: 60, perKm: 1.5, regard: 20 }, posts: DEEP_POSTS, asks: DEEP_ASKS,
    roles: { giver: GIVER, cavern: { source: 'deepCavern', onMissing: 'abort', onInvalidated: 'ignore' }, beast: { source: 'deepPrey', onMissing: 'abort', onInvalidated: 'ignore' } },
    beats: [
      { id: 'hunt', kind: 'confrontation', title: 'The hunt', tasks: [{ type: 'defeat', role: 'beast', waitsAt: 'cavern', near: 'cavern', nearM: 3000, label: 'The {beast} of {cavern} killed', count: 1 }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'The bounty', tasks: [{ type: 'talk', role: 'giver', label: 'Claim the bounty from {giver}' }], next: null },
    ],
  },
  {
    id: 'deep_clear', title: 'Clear {cavern}', text: 'The fallen city of {cavern}, {km} km away, is held by {beasts}, and they come out into the tunnels. {Giver} will pay for {n} of them killed there, within {days} days.',
    baseLevel: 'job', preconditions: ['deep.ruin'], start: 'clear', days: 24, n: [3, 6], reward: { base: 40, perN: 15, perKm: 1, regard: 25 }, posts: DEEP_POSTS, asks: DEEP_ASKS,
    roles: { giver: GIVER, cavern: { source: 'deepCavern', kinds: 'ruin', onMissing: 'abort', onInvalidated: 'ignore' }, beast: { source: 'deepPrey', onMissing: 'abort', onInvalidated: 'ignore' } },
    beats: [
      { id: 'clear', kind: 'confrontation', title: 'The fallen city', tasks: [{ type: 'defeat', role: 'beast', near: 'cavern', nearM: 4000, label: '{n} of the {beasts} of {cavern} killed', count: 'n' }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'Paid', tasks: [{ type: 'talk', role: 'giver', label: 'Claim the reward from {giver}' }], next: null },
    ],
  },
  {
    id: 'deep_horror', title: 'The horror of {cavern}', text: 'In {cavern}, {km} km below and beyond, lairs {horror}. It has stirred, and the tunnels near it are empty of all who could flee. {Giver} will give a fortune to whoever ends it, within {days} days. Steel alone will not do it.',
    baseLevel: 'chapter', preconditions: ['deep.horror'], start: 'slay', days: 45, reward: { base: 400, perKm: 2, regard: 60 }, posts: DEEP_POSTS, asks: 'warden|captain|priest|priestess|elder',
    roles: { giver: GIVER, cavern: { source: 'deepCavern', kinds: 'horror', onMissing: 'abort', onInvalidated: 'ignore' }, beast: { source: 'deepPrey', onMissing: 'abort', onInvalidated: 'ignore' } },
    beats: [
      { id: 'slay', kind: 'confrontation', title: 'Into its lair', tasks: [{ type: 'defeat', role: 'beast', near: 'cavern', nearM: 6000, label: '{horror} of {cavern} slain', count: 1 }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'Its end', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that {horror} is dead' }], next: null },
    ],
  },
  {
    ...ESCORT, id: 'deep_caravan', title: 'Through the tunnels to {dest}',
    text: 'I must get to {dest}, {km} km through the tunnels, {purpose}. The ways are no place to go alone: will you see me there safely?',
    preconditions: ['deep.city', 'country.town'], reward: { base: 10, perKm: 1, regard: 12 }, asks: 'merchant|trader|priest|priestess|scholar|weaver|jeweller|potter|smith',
  },
];

/**
 * Work below for a town of the land near a way down (game/deep-ties.ts, from 4 December 2026): goods
 * carried down to the nearest city of the deep, and word of one who went down to trade and has not
 * come back.
 */
const BELOW_JOBS: Template[] = [
  {
    id: 'below_goods', title: 'Goods for {city}, below', text: '{Giver} {s:has|have} a pack of goods sold to the {belowPeople} of {city}, down in the deep: {km} km by {mouth} and the tunnels beyond. Carry it there within {days} days; their factor pays the carrier.',
    baseLevel: 'job', preconditions: ['country.below'], roles: { giver: GIVER, city: { source: 'belowCity', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'carry', days: 20,
    reward: { base: 15, perKm: 0.8, regard: 8 }, posts: '^(market|chandlery|countinghouse|warehouse|guildhall|guild:.*|inn|tavern)$', asks: 'merchant|trader|chandler|draper|grocer|vintner|miller',
    beats: [{ id: 'carry', kind: 'hook', title: 'The goods', tasks: [{ type: 'deliver', role: 'city', label: 'Carry the goods down to {city}', item: { def: 'supplies', name: 'pack of goods for {city}' } }], next: 'paid' }, PAID],
  },
  {
    id: 'below_word', title: 'Gone below', text: 'My brother went down by {mouth} with a pack of wine to trade with the {belowPeople} of {city}, {km} km into the deep, and has not come back. {Giver} will pay for word of him: go to {city}, ask after him, and come back within {days} days.',
    baseLevel: 'job', preconditions: ['country.below'], roles: { giver: GIVER, city: { source: 'belowCity', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'go', days: 30,
    reward: { base: 25, perKm: 1, regard: 20 }, posts: '^(inn|tavern|temple|shrine|market)$', asks: 'widow|farmer|cottar|baker|brewer|weaver|potter|carter|alewife|seamstress',
    beats: [
      { id: 'go', kind: 'investigate', title: 'Below', tasks: [{ type: 'explore', role: 'city', label: 'Go down to {city} and ask after him' }], next: 'tell' },
      { id: 'tell', kind: 'aftermath', title: 'Word of him', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} what became of him: he trades in {city} now, and sends his love' }], next: null },
    ],
  },
];

/**
 * The guilds' own work (quest depth, from 10 December 2026): posted at a guild's hall (the merchants'
 * guildhall, and the halls of the smiths, masons, weavers, alchemists, physicians, cartographers,
 * warriors and adventurers) for anyone, member or not; done for a guild, it counts as work for it
 * (game/factions.ts). Some hide a turn: a crate short of what was paid for, a thief among the guild's
 * own.
 */
const LATER: RoleSpec = { source: 'later', optional: true, onMissing: 'skip', onInvalidated: 'ignore' };
const GUILD_JOBS: Template[] = [
  {
    id: 'guild_stone', title: 'Stone for the lodge', text: '{Giver} {s:wants|want} {n} good stones, dressed or fit to dress, for the work in hand, within {days} days.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 7, n: [5, 9], reward: { base: 4, perN: 3, regard: 8 },
    posts: '^guild:masons$', asks: 'mason|quarryman|quarrier',
    beats: [{ id: 'bring', kind: 'hook', title: 'Stone', tasks: [{ type: 'collect', label: '{n} stones', match: '^stone$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'guild_reagents', title: 'Simples for the still', text: '{Giver} {s:wants|want} {n} handfuls of mushrooms from the deep woods for the stills and the alembics, within {days} days.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 6, n: [4, 7], reward: { base: 5, perN: 4, regard: 8 },
    posts: '^guild:(alchemists|mages)$', asks: 'alchemist|mage|wizard',
    beats: [{ id: 'bring', kind: 'hook', title: 'Mushrooms', tasks: [{ type: 'collect', label: '{n} handfuls of mushrooms', match: '^mushrooms$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'guild_shipment', title: 'The guild\'s crate for {town}', text: '{Giver} {s:sends|send} a crate of the guild\'s wares to the hall of the trade in {town}, {km} km to the {dir}, paid for already. Carry it there within {days} days; the guild pays the carrier.',
    baseLevel: 'job', escalatesTo: 'chapter', escalationChance: 0.25, turns: [{ flag: 'short' }],
    preconditions: ['country.town'], roles: { giver: GIVER, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' }, factor: LATER }, start: 'carry', days: 9,
    reward: { base: 8, perKm: 2, regard: 10 }, posts: '^(guildhall|guild:(smiths|weavers|masons))$', asks: 'merchant|smith|weaver|draper|mason',
    beats: [
      { id: 'carry', kind: 'hook', title: 'The crate', next: 'paid', onComplete: { ifFlag: 'short', escalate: true, next: 'short' },
        tasks: [{ type: 'deliver', role: 'town', label: 'Carry the guild\'s crate to {town}', item: { def: 'supplies', name: 'crate of guild wares for {town}' }, binds: { role: 'factor', ifFlag: 'short', trades: 'merchant|trader|smith|weaver|draper|mason|factor|clerk' } }] },
      // Quest depth: the crate is short of what was paid for, and the one who took it wants an answer.
      { id: 'short', kind: 'complication', title: 'Short weight', needs: ['factor'], fallback: 'paid', next: 'paid',
        learnt: 'from {factor}, the {factorTrade} who took the crate, that it is a third short of what was paid for, and that the trade of {town} will want an answer',
        tasks: [{ type: 'talk', role: 'factor', label: 'Answer {factor} for the guild', options: [
          { id: 'vouch', label: 'Swear it left full, and must have been pilfered on the road (Persuasion)', check: { skill: 'persuasion', dc: 45 }, regard: 10 },
          { id: 'carry', label: 'Promise to carry their complaint back to the guild' },
        ] }],
        branches: { vouch: 'paid', 'vouch:fail': 'complaint', carry: 'complaint' } },
      { id: 'complaint', kind: 'aftermath', title: 'The complaint', next: 'paid',
        tasks: [{ type: 'deliver', role: 'giver', label: 'Carry the complaint of {factor} back to {giver}', item: { def: 'letter', name: 'complaint of {factor} of {town}' } }] },
      PAID,
    ],
  },
  {
    id: 'guild_interloper', title: 'Selling without leave', text: '{Interloper}, a {interloperTrade}, has been selling in the town without the guild\'s leave or paying its dues. {Giver} will pay to have it put right, within {days} days.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER, interloper: { source: 'townFolk', trades: 'pedlar|peddler|hawker|tinker|chapman|huckster|trader', onMissing: 'abort', onInvalidated: 'overtaken' } }, start: 'face', days: 7,
    reward: { base: 15, regard: 10, noPayOn: ['side'] }, posts: '^(guildhall|guild:(smiths|weavers|masons))$', asks: 'merchant|draper|grocer|chandler|smith|weaver',
    beats: [
      { id: 'face', kind: 'confrontation', title: 'The interloper',
        tasks: [{ type: 'talk', role: 'interloper', label: 'Speak with {interloper} about the guild\'s dues', options: [
          { id: 'dues', label: 'Persuade them to pay the guild\'s dues (Persuasion)', check: { skill: 'persuasion', dc: 45 }, regard: 5 },
          { id: 'warn', label: 'Warn them off the town (Intimidation)', check: { skill: 'intimidation', dc: 40 }, regard: -20 },
          { id: 'side', label: 'Take a share of their takings, and tell the guild they were not to be found (Deception)', check: { skill: 'deception', dc: 45 }, gain: 15, regard: 15 },
        ] }],
        branches: { dues: 'tell', warn: 'tell', side: 'lied', 'dues:fail': 'refused', 'warn:fail': 'refused', 'side:fail': 'refused' } },
      { id: 'tell', kind: 'aftermath', title: 'Put right', next: null, tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} it is put right' }] },
      { id: 'lied', kind: 'aftermath', title: 'Not to be found', next: null, tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that {interloper} was not to be found' }] },
      { id: 'refused', kind: 'aftermath', title: 'Refused', next: null, tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that {interloper} will not hear of it' }] },
    ],
  },
  {
    id: 'guild_apprentice', title: 'The runaway apprentice', text: 'An apprentice of the guild has run off before the end of their articles, and is said to be in {town}, {km} km to the {dir}. {Giver} will pay to have them persuaded home, within {days} days.',
    baseLevel: 'job', preconditions: ['country.town'], roles: { giver: GIVER, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' }, runaway: LATER }, start: 'go', days: 12,
    reward: { base: 18, perKm: 1, regard: 12, noPayOn: ['free', 'home:fail'] }, posts: '^(guildhall|guild:.*)$', asks: 'master smith|master weaver|master mason|alchemist|guildmaster|warden of the guild',
    beats: [
      { id: 'go', kind: 'investigate', title: 'To {town}', next: 'find',
        tasks: [{ type: 'explore', role: 'town', label: '{town} reached, and the runaway asked after', binds: { role: 'runaway', trades: 'apprentice|labourer|porter|servant|groom|journeyman|helper|sweeper' } }] },
      { id: 'find', kind: 'confrontation', title: 'The runaway', needs: ['runaway'], fallback: 'none', branches: { home: 'word', free: 'none', 'home:fail': 'none' },
        tasks: [{ type: 'talk', role: 'runaway', label: 'Find {runaway}, working now as a {runawayTrade}, and speak with them', options: [
          { id: 'home', label: 'Persuade them to go home and finish their articles (Persuasion)', check: { skill: 'persuasion', dc: 45 } },
          { id: 'free', label: 'Hear why they ran, and let them be', regard: 25 },
        ] }] },
      { id: 'word', kind: 'aftermath', title: 'Coming home', next: 'paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} the apprentice is coming home' }] },
      { id: 'none', kind: 'aftermath', title: 'Not coming back', next: null, tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} the apprentice will not come back' }] },
      PAID,
    ],
  },
  {
    id: 'guild_masterwork', title: 'The stolen masterwork', text: 'A masterwork was stolen from the hall, and the thieves are said to lie up in {ruin}, {km} km to the {dir}. {Giver} will pay for its return, within {days} days.',
    baseLevel: 'job', escalatesTo: 'chapter', escalationChance: 0.3, turns: [{ flag: 'inside', needs: ['insider'] }],
    preconditions: ['country.lair'], start: 'fetch', days: 21, reward: { base: 40, perKm: 2, regard: 15 },
    roles: { giver: GIVER, ruin: { source: 'nearLair', kinds: '^(tower|ruin|camp|cave|mine)$', onMissing: 'abort', onInvalidated: 'ignore' }, insider: { source: 'townFolk', trades: 'apprentice|journeyman|clerk|servant|labourer|porter|smith|weaver|mason', optional: true, onMissing: 'skip', onInvalidated: 'ignore' } },
    posts: '^(guildhall|guild:(smiths|weavers|masons|alchemists|mages|cartographers))$', asks: 'smith|weaver|mason|jeweller|goldsmith|alchemist',
    beats: [
      { id: 'fetch', kind: 'confrontation', title: 'Into {ruin}', next: 'paid', onComplete: { ifFlag: 'inside', escalate: true, next: 'inside' },
        tasks: [{ type: 'retrieve', role: 'ruin', at: 'ruin', plant: { def: 'statue', name: 'stolen masterwork of the guild' }, deliverTo: 'giver', label: 'Bring the masterwork from {ruin} to {giver}' }] },
      // Quest depth: a note among the thieves' things names the one who let them in.
      { id: 'inside', kind: 'complication', title: 'One of their own', needs: ['insider'], fallback: 'paid', next: 'paid',
        learnt: 'from a note left among the thieves\' things that it was {insider}, the {insiderTrade}, who let them into the hall',
        tasks: [{ type: 'talk', role: 'insider', label: 'Have it out with {insider}', options: [
          { id: 'confess', label: 'Make them confess it to the guild (Intimidation)', check: { skill: 'intimidation', dc: 45 }, regard: -10 },
          { id: 'spare', label: 'Hear their reasons, and keep the name to yourself', regard: 30 },
        ] }],
        branches: { confess: 'paid', 'confess:fail': 'paid', spare: 'paid' } },
      PAID,
    ],
  },
  {
    id: 'guild_survey', title: 'A survey of the country', text: 'The guild would have the country to the {dir} set down truly: {ruin}, {km} km off, and the way on to {town}. {Giver} will pay for both seen and described, within {days} days.',
    baseLevel: 'job', preconditions: ['country.lair', 'country.town'], start: 'go', days: 16, reward: { base: 20, perKm: 2, regard: 10 },
    roles: { giver: GIVER, ruin: { source: 'nearLair', onMissing: 'abort', onInvalidated: 'ignore' }, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' } },
    posts: '^guild:(cartographers|adventurers)$', asks: 'cartographer|surveyor|map',
    beats: [
      { id: 'go', kind: 'investigate', title: 'The survey', next: 'report', tasks: [{ type: 'explore', role: 'ruin', label: '{ruin} seen' }, { type: 'explore', role: 'town', label: '{town} seen' }] },
      { id: 'report', kind: 'aftermath', title: 'The report', tasks: [{ type: 'talk', role: 'giver', label: 'Describe what you saw to {giver}' }], next: null },
    ],
  },
];

export const TEMPLATES: readonly Template[] = [...GUILD_JOBS, ...ARMY_JOBS, ...JOBS, ...TRADE_JOBS, ...TIE_JOBS, ...CONTRACTS, ...PLACE_JOBS, ESCORT, MISSING_HERD, CREDITOR, ...LIFE, ...PLAGUE_JOBS, ...WAR_JOBS, ...DEEP_JOBS, ...BELOW_JOBS];
export const TEMPLATE_BY_ID: ReadonlyMap<string, Template> = new Map(TEMPLATES.map((t) => [t.id, t]));

/**
 * Checks templates against the fixed lists and against themselves: every name known, every role a
 * beat or task uses declared, every beat named exists, every way through reaches an aftermath, a
 * beat that needs an optional role has a fallback, and only the types the engine checks are used.
 * Returns the faults found (none: all is well).
 */
export function checkTemplates(list: readonly Template[] = TEMPLATES): string[] {
  const bad: string[] = [];
  const ids = new Set<string>();
  for (const t of list) {
    const at = (s: string) => bad.push(`${t.id}: ${s}`);
    if (ids.has(t.id)) at('the id is used twice');
    ids.add(t.id);
    for (const p of t.preconditions) if (!PRECONDITIONS.includes(p)) at(`unknown precondition "${p}"`);
    for (const [k, r] of Object.entries(t.roles)) {
      if (!ROLE_SOURCES.includes(r.source)) at(`role ${k}: unknown source "${r.source}"`);
      if (!ON_MISSING.includes(r.onMissing)) at(`role ${k}: unknown onMissing "${r.onMissing}"`);
      if (!ON_INVALIDATED.includes(r.onInvalidated)) at(`role ${k}: unknown onInvalidated "${r.onInvalidated}"`);
      if (r.optional && r.onMissing !== 'skip') at(`role ${k}: optional, so it must be skipped when missing`);
      if (r.source === 'giverTie' && !r.tie) at(`role ${k}: a tie to the asker, but no kind of tie named`);
      if (r.source === 'fixedSpecies' && !SPECIES_BY_ID.has(r.species ?? '')) at(`role ${k}: unknown species "${r.species}"`);
    }
    if (!Object.values(t.roles).some((r) => r.source === 'giver' || r.source === 'obligationParty' || r.source === 'obligationKin')) at('no one to give it (a giver, or the person of an obligation)');
    const beats = new Map(t.beats.map((b) => [b.id, b]));
    if (beats.size !== t.beats.length) at('a beat id is used twice');
    if (!beats.has(t.start)) at(`the start beat "${t.start}" does not exist`);
    const role = (where: string, r: string | undefined) => r && !t.roles[r] && at(`${where}: undeclared role "${r}"`);
    for (const b of t.beats) {
      if (!BEAT_KINDS.includes(b.kind)) at(`beat ${b.id}: unknown kind "${b.kind}"`);
      const nexts = [b.next, b.fallback, ...turnsOf(b).map((o) => o.next), ...Object.values(b.branches ?? {})].filter((x): x is string => typeof x === 'string');
      for (const n of nexts) if (!beats.has(n)) at(`beat ${b.id}: names a beat "${n}" that does not exist`);
      if (b.next === undefined && !b.branches) at(`beat ${b.id}: no next beat and no branches`);
      if (b.next === null && b.kind !== 'aftermath') at(`beat ${b.id}: the quest ends here, but it is not an aftermath`);
      for (const o of turnsOf(b)) {
        if ((o.escalate || o.to) && !t.escalatesTo) at(`beat ${b.id}: escalates, but the template names no level to grow to`);
        if (o.to && t.escalatesTo && LEVELS.indexOf(o.to) > LEVELS.indexOf(t.escalatesTo)) at(`beat ${b.id}: grows to ${o.to}, above what the template allows`);
      }
      for (const r of b.needs ?? []) {
        role(`beat ${b.id}`, r);
        if (t.roles[r]?.optional && !b.fallback) at(`beat ${b.id}: needs the optional role ${r}, so it needs a fallback`);
      }
      for (const k of b.tasks) {
        if (!TASK_TYPES.includes(k.type)) at(`beat ${b.id}: unknown task type "${k.type}"`);
        else if (!BUILT_TYPES.has(k.type)) at(`beat ${b.id}: task type "${k.type}" is not checked by the engine yet`);
        role(`beat ${b.id}`, k.role);
        role(`beat ${b.id}`, k.deliverTo);
        role(`beat ${b.id}`, k.when);
        // Where kills count: a role's place (or the vermin's, for a vermin job), only on a defeat.
        if (k.near === 'place') {
          if (!t.pests) at(`beat ${b.id}: kills near "place", but it is not a vermin job`);
        } else role(`beat ${b.id}`, k.near);
        if ((k.near || k.nearM !== undefined) && k.type !== 'defeat') at(`beat ${b.id}: only a defeat counts kills near a place`);
        if (k.nearM !== undefined && !k.near) at(`beat ${b.id}: a distance for kills, but no place to measure it from`);
        if (k.role && t.roles[k.role]?.optional && !k.when && !k.optional && !(b.needs ?? []).includes(k.role)) at(`beat ${b.id}: a task on the optional role ${k.role} must be optional, or made only when it is filled`);
        if (k.pivot && !BUILT_TYPES.has(k.pivot.type)) at(`beat ${b.id}: pivots to "${k.pivot.type}", which is not checked yet`);
        if (k.options && k.type !== 'talk') at(`beat ${b.id}: only a talk has options`);
        if (k.binds) {
          role(`beat ${b.id} binds`, k.binds.role);
          if (t.roles[k.binds.role] && t.roles[k.binds.role].source !== 'later') at(`beat ${b.id}: binds ${k.binds.role}, which is not a role bound later`);
        }
        for (const o of k.options ?? []) {
          if (o.needs && o.needs !== 'debt') role(`beat ${b.id} option ${o.id}`, o.needs);
          if (o.needs === 'debt' && !t.roles.debt && !t.preconditions.includes('obligation')) at(`beat ${b.id} option ${o.id}: needs the debt, but there is none`);
        }
        if (b.branches) for (const o of k.options ?? []) {
          if (!b.branches[o.id]) at(`beat ${b.id}: option ${o.id} has no branch`);
          if (o.check && !b.branches[`${o.id}:fail`]) at(`beat ${b.id}: option ${o.id} can fail, but has no branch for it`);
        }
      }
    }
    // Every way through ends in an aftermath, and every beat can be reached.
    const seen = new Set<string>(), stack = [t.start];
    while (stack.length) {
      const id = stack.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      const b = beats.get(id);
      if (!b) continue;
      for (const n of [b.next, b.fallback, ...turnsOf(b).map((o) => o.next), ...Object.values(b.branches ?? {})]) if (typeof n === 'string') stack.push(n);
    }
    for (const b of t.beats) if (!seen.has(b.id)) at(`beat ${b.id} cannot be reached`);
    if (!t.beats.some((b) => b.kind === 'aftermath' && b.next === null)) at('no aftermath ends it');
    if (t.escalatesTo && !t.beats.some((b) => turnsOf(b).some((o) => o.escalate || o.to))) at('it names a level to grow to, but no beat grows it');
    // A role bound later is made only when a task binds it: every beat on it needs it, with a fallback.
    for (const [k, r] of Object.entries(t.roles)) if (r.source === 'later') {
      if (!r.optional) at(`role ${k}: bound later, so it must be optional`);
      if (!t.beats.some((b) => b.tasks.some((x) => x.binds?.role === k))) at(`role ${k}: bound later, but no task binds it`);
    }
    for (const tu of t.turns ?? []) {
      if (!t.beats.some((b) => turnsOf(b).some((o) => o.ifFlag === tu.flag))) at(`turn ${tu.flag}: no beat turns on it`);
      for (const r of tu.needs ?? []) role(`turn ${tu.flag}`, r);
    }
    if (t.turns?.length && !t.escalationChance) at('it has turns, but no chance of a deeper cause to take them');
  }
  return bad;
}
