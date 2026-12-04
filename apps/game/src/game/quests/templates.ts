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
import { BUILT_TYPES, TASK_TYPES, type Level, type TaskType } from './model';

/** Where a role is taken from in the world. */
export type RoleSource =
  | 'giver' | 'regionPredator' | 'regionHide' | 'nearTown' | 'nearLair' | 'giverBeasts' | 'deepLair'
  | 'obligationParty' | 'obligationRecord' | 'obligationKin' | 'giverTie' | 'fixedSpecies' | 'regionMonster' | 'belowMonster'
  | 'warAlly' | 'warFoe' | 'warBand' | 'captive' | 'giverTown' | 'deepCavern' | 'deepPrey' | 'belowCity';
export const ROLE_SOURCES: readonly RoleSource[] = ['giver', 'regionPredator', 'regionHide', 'nearTown', 'nearLair', 'giverBeasts', 'deepLair', 'obligationParty', 'obligationRecord', 'obligationKin', 'giverTie', 'fixedSpecies', 'regionMonster', 'belowMonster', 'warAlly', 'warFoe', 'warBand', 'captive', 'giverTown', 'deepCavern', 'deepPrey', 'belowCity'];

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
  item?: { def: string; name: string };
  /**
   * Talk: the ways it can go. An option may need coin (the debt) or a role filled, be tried with a
   * skill (failing, its outcome is "<id>:fail"), give coin (a number, or 'amount': the obligation's),
   * and change how the one talked to regards the wanderer.
   */
  options?: { id: string; label: string; needs?: 'debt' | string; check?: { skill: string; dc: number }; gain?: number | 'amount'; regard?: number }[];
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
  /** What it becomes if its role stops being valid. */
  pivot?: { type: TaskType; label: string };
}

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
  onComplete?: { ifFlag: string; escalate?: boolean; next: string };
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
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 10, n: [3, 6], reward: { base: 0, perN: 5, regard: 5 },
    posts: '^(apothecary|temple|shrine|bakery)$', asks: 'herbalist|apothecary|physician|wise woman|midwife',
    beats: [{ id: 'bring', kind: 'hook', title: 'Herbs', tasks: [{ type: 'collect', label: '{n} bundles of healing herbs', match: '^herbs$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'job_bounty', title: 'A bounty on {preys}', text: '{troubled} been taking from the flocks. {Giver} {s:offers|offer} a bounty for {them}, killed within {days} days.',
    baseLevel: 'job', preconditions: ['country.predator'], roles: { giver: GIVER, prey: { source: 'regionPredator', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'hunt', days: 14,
    reward: { base: 0, perPrey: true, regard: 10 }, posts: '^(inn|tavern|barracks|command|order:knights|order:hunters|order:mercenaries)$', asks: 'farmer|shepherd|herder|swineherd|cottar|plough|drover|goatherd',
    beats: [
      { id: 'hunt', kind: 'confrontation', title: 'The hunt', tasks: [{ type: 'defeat', role: 'prey', label: '{preyN} killed', count: 'prey' }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'The bounty', tasks: [{ type: 'talk', role: 'giver', label: 'Claim the bounty from {giver}' }], next: null },
    ],
  },
  {
    id: 'job_letter', title: 'A letter for {town}', text: '{giver} {s:wants|want} a sealed letter carried to {town}, {km} km to the {dir}, within {days} days. Whoever receives it there will pay on delivery.',
    baseLevel: 'job', preconditions: ['country.town'], roles: { giver: GIVER, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'carry', days: 10,
    reward: { base: 6, perKm: 1.5, regard: 5 }, posts: '^(inn|countinghouse|guildhall|chandlery|guild:.*)$', asks: 'merchant|trader|clerk|scribe|reeve|steward|bailiff',
    beats: [{ id: 'carry', kind: 'hook', title: 'The letter', tasks: [{ type: 'deliver', role: 'town', label: 'Carry the letter to {town}', item: { def: 'letter', name: 'sealed letter for {town}' } }], next: 'paid' }, PAID],
  },
  {
    id: 'job_scout', title: 'Look into {ruin}', text: 'Strange talk comes from {ruin}, {km} km to the {dir}. {Giver} will pay someone to go and look, and come back to tell of it, within {days} days.',
    baseLevel: 'job', preconditions: ['country.lair'], roles: { giver: GIVER, ruin: { source: 'nearLair', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'go', days: 14,
    reward: { base: 15, perKm: 2, regard: 10 }, posts: '^(temple|shrine|barracks|command|order:knights|order:hunters|order:mercenaries)$', asks: 'priest|monk|nun|acolyte|sexton',
    beats: [
      { id: 'go', kind: 'investigate', title: 'The ruin', tasks: [{ type: 'explore', role: 'ruin', label: '{ruin} seen' }], next: 'report' },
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
    id: 'tpl_family_visit', title: 'Home to {kin}', text: '{why} The family is in {town}.',
    baseLevel: 'task', preconditions: ['obligation'], start: 'visit', fairDays: 7, reward: { base: 0, regard: 15 },
    roles: { kin: KIN },
    beats: [{ id: 'visit', kind: 'hook', title: 'Home', tasks: [{ type: 'talk', role: 'kin', label: 'Go home to {kin} in {town}' }], next: 'done' }, DONE],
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

export const TEMPLATES: readonly Template[] = [...JOBS, ...TRADE_JOBS, ...TIE_JOBS, ...CONTRACTS, ...PLACE_JOBS, ESCORT, MISSING_HERD, CREDITOR, ...LIFE, ...PLAGUE_JOBS, ...WAR_JOBS, ...DEEP_JOBS, ...BELOW_JOBS];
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
      const nexts = [b.next, b.fallback, b.onComplete?.next, ...Object.values(b.branches ?? {})].filter((x): x is string => typeof x === 'string');
      for (const n of nexts) if (!beats.has(n)) at(`beat ${b.id}: names a beat "${n}" that does not exist`);
      if (b.next === undefined && !b.branches) at(`beat ${b.id}: no next beat and no branches`);
      if (b.next === null && b.kind !== 'aftermath') at(`beat ${b.id}: the quest ends here, but it is not an aftermath`);
      if (b.onComplete?.escalate && !t.escalatesTo) at(`beat ${b.id}: escalates, but the template names no level to grow to`);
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
      for (const n of [b.next, b.fallback, b.onComplete?.next, ...Object.values(b.branches ?? {})]) if (typeof n === 'string') stack.push(n);
    }
    for (const b of t.beats) if (!seen.has(b.id)) at(`beat ${b.id} cannot be reached`);
    if (!t.beats.some((b) => b.kind === 'aftermath' && b.next === null)) at('no aftermath ends it');
    if (t.escalatesTo && !t.beats.some((b) => b.onComplete?.escalate)) at('it names a level to grow to, but no beat grows it');
  }
  return bad;
}
