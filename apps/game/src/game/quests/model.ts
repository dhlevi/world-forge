/**
 * The shape of a quest (docs/design/quests.md, Structure; stage Q2b): the levels, the task types
 * and what the engine checks for each, the roles a quest binds from the world, the parts made as
 * the wanderer reaches them, and the plain facts its journal is told from. Saved with the game.
 */
import type { Quality } from '../../actors/items/defs';
import type { MapKind } from '../../actors/items/charts';
import type { PlacedPerson } from '../../worker/protocol';

/** The five levels, smallest first. */
export type Level = 'task' | 'job' | 'chapter' | 'story' | 'epic';
export const LEVELS: readonly Level[] = ['task', 'job', 'chapter', 'story', 'epic'];
/** The level of the parts a quest of a level is made of (a Chapter's parts are Jobs; a Job's are its steps). */
export const partLevel = (l: Level): Level => (l === 'job' || l === 'task' ? 'task' : LEVELS[LEVELS.indexOf(l) - 1]);
/** The level above (for escalation), or the same at the top. */
export const levelAbove = (l: Level): Level => LEVELS[Math.min(LEVELS.length - 1, LEVELS.indexOf(l) + 1)];

/** Every task type of the design's table (quests.md, A task), one check each. */
export type TaskType =
  | 'collect' | 'retrieve' | 'make' | 'deliver' | 'escort' | 'explore' | 'talk' | 'perform' | 'work'
  | 'defeat' | 'protect' | 'sabotage' | 'rescue' | 'survive' | 'investigate' | 'lift' | 'dispose';
export const TASK_TYPES: readonly TaskType[] = ['collect', 'retrieve', 'make', 'deliver', 'escort', 'explore', 'talk', 'perform', 'work', 'defeat', 'protect', 'sabotage', 'rescue', 'survive', 'investigate', 'lift', 'dispose'];
/** The types the engine can check so far; a template using another fails the load-time check. */
export const BUILT_TYPES: ReadonlySet<TaskType> = new Set<TaskType>(['collect', 'make', 'retrieve', 'deliver', 'escort', 'explore', 'talk', 'defeat', 'survive', 'investigate', 'lift', 'dispose', 'protect', 'rescue', 'sabotage', 'perform', 'work']);

/** The four marks of how a task was done (quests.md, Rewards). */
export type Mark = 'fast' | 'clean' | 'thorough' | 'secret';
/** The marks that count for each type. */
export const TYPE_MARKS: Record<TaskType, Mark[]> = {
  collect: ['fast', 'thorough'], retrieve: ['fast', 'clean', 'secret'], make: ['thorough'], deliver: ['fast', 'secret'], escort: ['fast', 'clean'],
  explore: ['fast', 'thorough'], talk: ['clean'], perform: ['thorough'], work: ['thorough'], defeat: ['fast', 'clean'], protect: ['clean'],
  sabotage: ['clean', 'secret'], rescue: ['fast', 'clean'], survive: ['clean'], investigate: ['thorough', 'secret'], lift: ['clean'], dispose: ['clean', 'secret'],
};

/** What fills a role: a person, a place of a town, a settlement, a lair or ruin, beasts, an obligation. */
export interface RoleRef {
  kind: 'person' | 'place' | 'site' | 'lair' | 'beasts' | 'species' | 'debt';
  id: string;
  /** A person's trade ("farmer"), a place's or site's name, a species' name. */
  name: string;
  /** A person's given name. */
  given?: string;
  placeId?: string;
  siteId?: string | null;
  siteName?: string;
  lon?: number;
  lat?: number;
  /** Beasts: their kind and how many; a debt: its amount (copper). */
  species?: string;
  count?: number;
  /** A person's means (for what they can pay). */
  means?: string;
  /** Beasts: alive and astray, found, driven by the wanderer, or dead. */
  state?: 'astray' | 'found' | 'driven' | 'dead' | 'delivered';
  /** Those who would take a person's role if they died (their household), by id, name and given name. */
  heirs?: { id: string; name: string; given: string }[];
  /** The one who held the role before it passed on. */
  was?: string;
  /** A lair: the kind of curse on it, and its land's index if it is the land's heart. */
  curse?: string;
  /** A place of the deep: its level (a cavern of the upper or the lower deep). */
  z?: number;
  heart?: number;
}

/** The given name of a person, or the name of anything else (for the telling). */
export const whoOf = (r: RoleRef | null | undefined): string => (!r ? 'someone' : r.kind === 'person' ? r.given ?? r.name : r.name);

/** A lead: a place to look, which may be wrong, but never ends on nothing (quests.md, Keeping quests whole). */
export interface Lead {
  text: string;
  lon: number;
  lat: number;
  radiusM: number;
  /** Where it really leads (true), or a lead that a clue there rules out. */
  sure: boolean;
  followed?: boolean;
  /** What was found there, once followed. */
  found?: string;
}

export interface QTask {
  id: string;
  type: TaskType;
  /** The role it is about (its target), if any. */
  role?: string;
  /** What is wanted, in words. */
  label: string;
  optional?: boolean;
  /** Collect: so many of an item (a pattern on item ids), and how many so far; Defeat: so many of a kind killed. */
  match?: string;
  count?: number;
  got?: number;
  /** Make: the least quality wanted of things of the wanderer's own making (docs/design/factions.md, Stage F3). */
  quality?: Quality;
  /** Make: a map of the country about a place (game/travel/survey.ts). */
  chart?: { k: MapKind; lon: number; lat: number };
  species?: string[];
  /** Explore or deliver: a place to reach, or a settlement (and its id) to hand something over in. */
  lon?: number;
  lat?: number;
  radiusM?: number;
  siteId?: string;
  /** To whom (a role) things are brought or handed. */
  deliverTo?: string;
  /** A thing the quest gave into the wanderer's hands (its item's id), to carry and hand over. */
  item?: string;
  /** Talk: the ways it can go, and the way it went. */
  options?: { id: string; label: string; needsCopper?: number; check?: { skill: string; dc: number }; gain?: number; regard?: number }[];
  outcome?: string;
  /** Explore or investigate: leads to follow, and the clue check made at a sure one (the better skill). */
  leads?: Lead[];
  clue?: { skills: string[]; dc: number; flag?: string; need?: number; said?: string };
  score?: number;
  /** Defeat at a place (a contract): where the beast waits, and when it was put there (game/quests/contract.ts). */
  lair?: { lon: number; lat: number; z?: number; name?: string };
  /** Defeat: where it may also be met by night, waited for after dark (where it struck), and its name. */
  ambush?: { lon: number; lat: number; name?: string };
  placedAt?: number;
  /** Defeat: only kills within `m` metres of this place count (a town's rats are not another's). */
  near?: { lon: number; lat: number; m: number };
  byNight?: boolean;
  /**
   * A place below or about (game/below/sites.ts, its id): Defeat there, to clear it of all that lives
   * there; Lift there, its dead laid to rest or its curse lifted; Retrieve from there, the thing
   * planted in it (game/quests/places.ts).
   */
  place?: string;
  /** Retrieve: a thing put in the place for the wanderer to find (an item id, its name), and whether it has been. */
  plant?: { def: string; name: string };
  planted?: boolean;
  /** Dispose: how the thing is done away with; whether that lifts the curse on the place, and its land (by its heart's index). */
  by?: 'burn' | 'bury' | 'set' | 'kindle';
  lifts?: boolean;
  heart?: number;
  /** Survive or protect: how long, from when. */
  seconds?: number;
  since?: number;
  /**
   * Protect, rescue or sabotage (game/quests/deeds.ts): the spot out in the country, what lies there
   * (`set`), whose it is (`keeper`, a trade), where it was laid on the map, and the stores left.
   */
  spot?: { lon: number; lat: number; name: string; set: string; keeper?: string; laid?: { x: number; y: number }; stores?: [number, number][] };
  /** Those who hold it, or come for it: how many (at each coming, `waves` of them), of a species if beasts. */
  foes?: { n: number; waves?: number; species?: string };
  /** The people of it now, and the one whose place it is. */
  folk?: PlacedPerson[];
  keeper?: PlacedPerson;
  /** Protect: how many hold it with the wanderer, and who. */
  allies?: number;
  mates?: PlacedPerson[];
  /** Defeat: a great foe's, or one of their lieutenants (game/story/menaces.ts): which foe, and which camp of theirs. */
  foe?: { id: string; camp: string };
  /** Protect: each coming (when, come, last looked at, seconds at what they came for, how it ended), and when last looked. */
  waves?: { at: number; came?: boolean; saw?: number; warned?: boolean; harm?: number; end?: 'held' | 'lost' }[];
  looked?: number;
  told?: boolean;
  /** Rescue: the ruin they are in. */
  at?: { lon: number; lat: number; name: string };
  /** Rescue: how they are held, who they are, once on the map, and whether they have been seen. */
  held?: { how: 'bound' | 'hurt'; p?: PlacedPerson; seen?: boolean };
  /** Perform or work (game/quests/labour.ts): the skills it takes, how hard, the hours it is done in and how many it takes; the last day done, and whether any of it was poor. */
  skills?: string[];
  dc?: number;
  between?: [number, number];
  shift?: number;
  said?: string;
  as?: Record<string, string>;
  lastDay?: number;
  poor?: boolean;
  /** A type it becomes if its role stops being valid (Pivot), and the words then. */
  pivot?: { type: TaskType; label: string };
  /** Done in a town, one of its people takes up a role bound later (quest depth). */
  binds?: { role: string; trades?: string; ifFlag?: string };
  done?: boolean;
  failed?: boolean;
}

/** A part made as the wanderer reaches it: one beat of the story, a Job of a Chapter or the steps of a Job. */
export interface Part {
  beat: string;
  level: Level;
  title: string;
  tasks: QTask[];
  state: 'active' | 'done' | 'skipped';
  outcome?: string;
  began: number;
  ended?: number;
}

export type QuestState = 'offered' | 'active' | 'done' | 'failed' | 'expired' | 'overtaken' | 'waived';

/** A fact of a quest (who did what, how much, and why), told in words when shown. */
export interface Fact {
  t: number;
  act: string;
  who?: string;
  what?: string;
  where?: string;
  n?: number;
  of?: number;
  pay?: number;
  why?: string;
}

export interface Quest {
  id: string;
  template: string;
  level: Level;
  title: string;
  /** The notice's or the giver's words. */
  text: string;
  giver: RoleRef;
  roles: Record<string, RoleRef | null>;
  parts: Part[];
  /** The beat now under way (null once ended). */
  beat: string | null;
  flags: string[];
  state: QuestState;
  posted: number;
  took?: number;
  deadline?: number;
  /** Fair time for the Fast mark when there is no deadline (s). */
  fair?: number;
  /** When something is due (a debt): the clocks of the template may count from it. */
  due?: number;
  /** The quest a life began with (stage Q3), shown first in the journal. */
  featured?: boolean;
  reward: { copper: number; regard: number };
  /** Marks spoilt along the way (Clean, Secret), and marks met at the end. */
  spoilt: Mark[];
  marks?: Mark[];
  facts: Fact[];
  /** The seed it was made from (for the parts made later). */
  seed: number;
  /** The quest's number ({n}), and whether it has a deeper cause (rolled when made). */
  n: number;
  deep: boolean;
  /** The words its text and parts are filled with (names, distances, directions). */
  words: Record<string, string>;
  /** A person escorted, once the quest is under way. */
  escort?: EscortState;
  /** What the pay and the regard won are cut to (robbed on the way: a half). */
  payFactor?: number;
}

/** A thing that can be said or done for a quest (in a talk, or at a place of a town). */
export interface QuestOption {
  id: string;
  label: string;
  why?: string | null;
}

/**
 * With whom, or where, things are said or handed over: the person talked to, or a place of a town;
 * the town they are in, and whether things carried to that town can be left there.
 */
export interface QuestWho {
  personId?: string;
  placeId?: string;
  siteId?: string | null;
  handover?: boolean;
}

/**
 * A person escorted (docs/design/quests.md, Escort): who they are (kept, so that they can be set down
 * wherever the wanderer is), and how they go: following the wanderer, waiting where they were asked
 * to, gone on alone by the road, or arrived. Saved with the quest.
 */
export interface EscortState {
  ward: PlacedPerson;
  mode: 'follow' | 'wait' | 'alone' | 'arrived';
  /** Where they wait (a tile, and the place in the world). */
  wait?: { x: number; y: number; z: number | null; lon: number; lat: number };
  /** When they began to wait, or set off alone; when, alone, they arrive (game seconds). */
  since?: number;
  arrives?: number;
  /** Alone: whether robbers will have met them on the way (rolled when they set off). */
  robbedAlone?: boolean;
  /** Following: when they fell behind (game seconds), and whether they are on the travel map with the party. */
  apart?: number;
  travelling?: boolean;
  /** When they last moved after the wanderer (game seconds). */
  movedAt?: number;
  /** Robbed with the wanderer on the way. */
  robbed?: boolean;
}

export interface QuestsData {
  list: Quest[];
}

/** Whether a role is this person or this place. */
export function isRole(r: RoleRef | null | undefined, who: QuestWho): boolean {
  return !!r && ((r.kind === 'person' && r.id === who.personId) || (r.kind === 'place' && !!who.placeId && r.placeId === who.placeId));
}
