/**
 * Holding, freeing, spoiling, performing and labouring (docs/design/quests.md, the task types; stage
 * N49.3): the quests whose tasks are checked in game/quests/deeds.ts and game/quests/labour.ts.
 */
import type { Template } from './template-types';
import { GIVER, PAID } from './template-types';

const WATCH_POSTS = '^(inn|tavern|barracks|command|watchhouse|townhall|guildhall|market|order:knights|order:mercenaries)$';
/** A spot out in the country, with what lies there. */
const spot = (kinds: string) => ({ source: 'struckSpot', kinds, onMissing: 'abort', onInvalidated: 'ignore' }) as const;

export const DEED_JOBS: Template[] = [
  // ---- Protect ----
  {
    // A turn: the robbers' own camp, told of by the carter, its stores spoilt so that they must move on.
    id: 'hold_wagon', title: 'A night by a broken wagon', text: 'A carter sits by {wagon}, {wagonKm} km to the {wagonDir}, with a full load and no way to move it until the wheelwright comes. Outlaws have been seen there. {Giver} will pay someone to keep watch over it through a night, within {days} days.',
    baseLevel: 'job', escalatesTo: 'chapter', escalationChance: 0.3, turns: [{ flag: 'camp' }], preconditions: ['country.land'], start: 'watch', days: 4, reward: { base: 45, regard: 18 },
    roles: { giver: GIVER, wagon: spot('wagon'), camp: spot('store') }, posts: '^(market|warehouse|chandlery|countinghouse|guildhall|inn|guild:merchants)$', asks: 'merchant|carter|trader|wagoner|chandler',
    beats: [
      { id: 'watch', kind: 'confrontation', title: 'The watch', next: 'claim', onComplete: { ifFlag: 'camp', escalate: true, next: 'camp' },
        tasks: [{ type: 'protect', role: 'wagon', spot: 'wagon', set: 'wagon', keeper: 'carter', foes: [2, 3], waves: 2, hours: 7, between: [19, 3], label: 'Keep watch over {wagon} through the night' }] },
      { id: 'camp', kind: 'complication', title: 'Where they came from', next: 'claim',
        learnt: 'from the carter that he knows where they came from: {camp}, {campKm} km to the {campDir} of {town}. Without their stores they could not stay the week',
        tasks: [{ type: 'sabotage', role: 'camp', spot: 'camp', set: 'store', foes: [3, 4], label: 'Spoil or burn the stores at {camp}' }] },
      { id: 'claim', kind: 'aftermath', title: 'Paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that the load is safe' }], next: null },
    ],
  },
  {
    id: 'hold_fold', title: 'The {beasts} at the fold', text: 'The {beasts} have found {fold}, {foldKm} km to the {foldDir}, and come back each night for more. {Giver} will pay someone to keep it through a night, within {days} days.',
    baseLevel: 'job', preconditions: ['country.land', 'country.predator'], start: 'watch', days: 5, reward: { base: 35, regard: 18 },
    roles: { giver: GIVER, beast: { source: 'regionPredator', onMissing: 'abort', onInvalidated: 'ignore' }, fold: spot('fold') }, posts: '^(townhall|market|butcher|tavern)$', asks: 'shepherd|goatherd|herder|drover|farmer|cottar|reeve',
    beats: [
      { id: 'watch', kind: 'confrontation', title: 'The watch', tasks: [{ type: 'protect', role: 'beast', spot: 'fold', set: 'fold', keeper: 'shepherd', foes: [2, 3], waves: 2, hours: 7, between: [19, 3], label: 'Keep {fold} through the night' }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'Paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} how the night went' }], next: null },
    ],
  },
  {
    id: 'hold_tithe', title: 'The tithe wagon', text: 'The tithe for {town} is held at {wagon}, {wagonKm} km to the {wagonDir}, and the escort sent for will not come before evening. {Giver} {s:asks|ask} someone to stand by it from now until then, within {days} days. There are more than a few who would like it.',
    baseLevel: 'job', preconditions: ['country.land'], start: 'watch', days: 3, reward: { base: 70, regard: 25 },
    roles: { giver: GIVER, wagon: spot('wagon') }, posts: '^(temple|shrine|monastery|barracks|command|order:knights|order:mercenaries|watchhouse)$', asks: 'priest|sergeant|bailiff|steward|captain',
    beats: [
      { id: 'watch', kind: 'confrontation', title: 'By the tithe', tasks: [{ type: 'protect', role: 'wagon', spot: 'wagon', set: 'wagon', keeper: 'lay brother', foes: [3, 4], waves: 1, hours: 5, label: 'Stand by the tithe at {wagon} until the escort comes' }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'Paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that the tithe is safe' }], next: null },
    ],
  },
  // ---- Rescue ----
  {
    id: 'free_taken', title: '{captive}, taken by outlaws', text: 'Outlaws have taken {captive}, and hold {captiveHim} at {camp}, {campKm} km to the {campDir}. {Giver} cannot raise what they ask. Whoever brings {captive} home alive, within {days} days, will be paid what there is.',
    baseLevel: 'job', preconditions: ['country.land', 'town.open'], start: 'free', days: 8, reward: { base: 80, regard: 40 },
    roles: { giver: GIVER, captive: { source: 'captive', onMissing: 'abort', onInvalidated: 'fail' }, camp: spot('camp'), home: { source: 'giverTown', onMissing: 'abort', onInvalidated: 'ignore' } },
    posts: WATCH_POSTS, asks: 'merchant|farmer|miller|weaver|innkeeper|carter|widow|priest|reeve',
    beats: [
      { id: 'free', kind: 'confrontation', title: 'At {camp}', tasks: [{ type: 'rescue', role: 'captive', spot: 'camp', set: 'camp', held: 'bound', foes: [2, 4], label: 'Free {captive}' }], next: 'home' },
      { id: 'home', kind: 'complication', title: 'The way home', tasks: [{ type: 'escort', role: 'captive', deliverTo: 'home', label: 'Bring {captive} safely home to {home}' }], next: 'word' },
      { id: 'word', kind: 'aftermath', title: 'Home again', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that {captive} is home' }], next: null },
    ],
  },
  {
    id: 'free_hurt', title: '{captive} has not come back', text: '{captive} went to look over {ruin}, {ruinKm} km to the {ruinDir}, and has not come back. {Giver} {s:fears|fear} {captiveHe} is lying hurt in there, and will pay whoever brings {captiveHim} home, within {days} days.',
    baseLevel: 'job', preconditions: ['country.land', 'country.lair', 'town.open'], start: 'free', days: 7, reward: { base: 60, perKm: 3, regard: 35 },
    roles: { giver: GIVER, captive: { source: 'captive', onMissing: 'abort', onInvalidated: 'fail' }, ruin: { source: 'nearLair', kinds: '^(tower|ruin|crypt|catacomb|mine|cave)$', onMissing: 'abort', onInvalidated: 'ignore' }, home: { source: 'giverTown', onMissing: 'abort', onInvalidated: 'ignore' } },
    posts: '^(inn|tavern|library|university|temple|guild:(adventurers|cartographers|warriors))$', asks: 'scholar|hunter|herder|shepherd|innkeeper|widow|labourer|mason',
    beats: [
      { id: 'free', kind: 'investigate', title: 'In {ruin}', tasks: [{ type: 'rescue', role: 'captive', at: 'ruin', held: 'hurt', label: 'Find {captive} in {ruin}, and get {captiveHim} on {captiveHis} feet' }], next: 'home' },
      { id: 'home', kind: 'complication', title: 'The way home', tasks: [{ type: 'escort', role: 'captive', deliverTo: 'home', label: 'Bring {captive} safely home to {home}' }], next: 'word' },
      { id: 'word', kind: 'aftermath', title: 'Home again', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that {captive} is home' }], next: null },
    ],
  },
  // ---- Sabotage ----
  {
    id: 'spoil_stores', title: 'What the outlaws live on', text: 'Outlaws have settled in at {camp}, {campKm} km to the {campDir}, with stores enough for a season. {Giver} will pay to have those stores burnt or spoilt, within {days} days, and more if nobody there can say who did it.',
    baseLevel: 'job', preconditions: ['country.land'], start: 'go', days: 10, reward: { base: 65, regard: 20 },
    roles: { giver: GIVER, camp: spot('store') }, posts: WATCH_POSTS, asks: 'sergeant|watchman|bailiff|reeve|carter|merchant|steward',
    beats: [
      { id: 'go', kind: 'confrontation', title: 'The stores', tasks: [{ type: 'sabotage', role: 'camp', spot: 'camp', set: 'store', foes: [3, 4], label: 'Spoil or burn the stores at {camp}' }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'Paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that their stores are gone' }], next: null },
    ],
  },
  {
    // The underworld's (reputation.md): a thing left where it will be found, and the blame with it.
    id: 'plant_blame', title: 'Something of {mark}\'s', text: '{Giver} {s:wants|want} a stolen ring found at the house of {mark}, the {markTrade}, by somebody else. Leave it there within {days} days, and be seen by nobody.',
    baseLevel: 'job', preconditions: ['country.land'], start: 'leave', days: 6, reward: { base: 40, regard: 10 }, rogue: { criminal: 15 },
    roles: { giver: GIVER, mark: { source: 'townFolk', trades: 'merchant|trader|innkeeper|goldsmith|pawnbroker|chandler|steward|bailiff', onMissing: 'abort', onInvalidated: 'overtaken' } },
    beats: [{ id: 'leave', kind: 'hook', title: 'The ring', tasks: [{ type: 'sabotage', role: 'mark', item: { def: 'ring', name: 'stolen ring', contraband: true }, label: 'Leave the stolen ring at {mark}\'s house, unseen' }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'Paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that it is done' }], next: null }],
  },
  // ---- Perform ----
  {
    id: 'perform_evening', title: 'An evening\'s company', text: '{Giver} {s:wants|want} someone to keep the company merry for an evening: a song, a tale or a dance, as you can. Any evening within {days} days.',
    baseLevel: 'job', preconditions: ['country.land'], start: 'play', days: 6, reward: { base: 22, regard: 10 }, roles: { giver: GIVER }, posts: '^(inn|tavern)$', asks: 'innkeeper|tapster|alewife|brewer',
    beats: [{ id: 'play', kind: 'hook', title: 'The evening', tasks: [{ type: 'perform', role: 'giver', skills: ['music', 'storytelling', 'dance'], dc: 25, between: [18, 22], shift: 2, said: 'The benches fill, and the talk dies down', label: 'Keep the company at {giver} merry for an evening' }], next: 'paid' }, PAID],
  },
  {
    id: 'perform_burial', title: 'Words over {dead}', text: '{dead} is to be laid in the ground, and has no kin here to speak for {deadHim}. {Giver} {s:asks|ask} someone to stand by the grave and say what should be said, of a morning, within {days} days.',
    baseLevel: 'job', preconditions: ['country.land'], start: 'speak', days: 4, reward: { base: 14, regard: 20 }, roles: { giver: GIVER, dead: { source: 'named', trades: 'traveller', onMissing: 'abort', onInvalidated: 'ignore' } },
    posts: '^(temple|shrine|chapel|monastery)$', asks: 'priest|sexton|gravedigger|friar|monk|nun',
    beats: [{ id: 'speak', kind: 'hook', title: 'By the grave', tasks: [{ type: 'perform', role: 'giver', skills: ['storytelling', 'persuasion', 'leadership'], dc: 25, between: [6, 12], shift: 1, said: 'A few people have come after all, and stand with their hats in their hands', label: 'Speak for {dead} at the graveside', as: { storytelling: 'Tell who {dead} might have been', persuasion: 'Speak from the heart', leadership: 'Say the plain words, gravely' } }], next: 'paid' }, PAID],
  },
  {
    id: 'perform_wedding', title: 'Music for a wedding', text: 'There is a wedding at {giver}, and the piper has broken his arm. Whoever will play, or lead the dancing, of an afternoon within {days} days will be fed and paid.',
    baseLevel: 'job', preconditions: ['country.land'], start: 'play', days: 5, reward: { base: 30, regard: 15 }, roles: { giver: GIVER }, posts: '^(guildhall|townhall|guild:.*)$',
    beats: [{ id: 'play', kind: 'hook', title: 'The wedding', tasks: [{ type: 'perform', role: 'giver', skills: ['music', 'dance'], dc: 30, between: [12, 18], shift: 4, said: 'The bride\'s grandmother is on her feet before the first tune is out', label: 'Play for the wedding at {giver}', as: { dance: 'Lead the dancing' } }], next: 'paid' }, PAID],
  },
  // ---- Work ----
  {
    id: 'work_shop', title: 'Someone to mind the shop', text: 'The one who keeps the counter is away, and {giver} {s:wants|want} someone honest to mind it for {n} days, within {days} days.',
    baseLevel: 'job', preconditions: ['country.land'], start: 'mind', days: 7, n: [2, 3], reward: { base: 5, perN: 13, regard: 12 }, roles: { giver: GIVER }, posts: '^(store|pawnshop|chandlery|bakery|tailor)$', asks: 'shopkeeper|chandler|grocer|draper|pawnbroker|baker|tailor',
    beats: [{ id: 'mind', kind: 'hook', title: 'Behind the counter', tasks: [{ type: 'work', role: 'giver', skills: ['trading', 'stewardship'], count: 'n', shift: 8, between: [6, 12], said: 'You serve, weigh, and keep the tally', label: 'Mind the shop' }], next: 'paid' }, PAID],
  },
  {
    id: 'work_harvest', title: 'Hands for the harvest', text: 'The corn is standing, the weather will not hold, and there are not the hands. {Giver} will pay and feed anyone who will work {n} days of the harvest, within {days} days.',
    baseLevel: 'job', preconditions: ['country.land', 'season.harvest'], start: 'reap', days: 8, n: [2, 4], reward: { base: 5, perN: 14, regard: 15 }, roles: { giver: GIVER }, posts: '^(townhall|market|granary|monastery)$', asks: 'farm|tenant|cottar|crofter|reeve|freeholder|plough',
    beats: [{ id: 'reap', kind: 'hook', title: 'The harvest', tasks: [{ type: 'work', role: 'giver', skills: ['agriculture', 'athletics'], count: 'n', shift: 9, between: [5, 10], said: 'You reap, bind and stook until your back will not straighten', label: 'Work in the harvest' }], next: 'paid' }, PAID],
  },
  {
    id: 'work_wall', title: 'The night watch', text: '{Giver} {s:is|am} short of a man on the wall, for {n} nights, dusk to the small hours, within {days} days, and the pay is a watchman\'s and half again.',
    baseLevel: 'job', preconditions: ['country.land'], start: 'stand', days: 8, n: [2, 3], reward: { base: 6, perN: 15, regard: 12 }, roles: { giver: GIVER }, posts: '^(watchhouse|barracks|command|keep)$', asks: 'watchman|sergeant|guard|constable',
    beats: [{ id: 'stand', kind: 'hook', title: 'On the wall', tasks: [{ type: 'work', role: 'giver', skills: ['survival', 'athletics', 'intimidation'], count: 'n', shift: 8, between: [18, 22], said: 'You walk the wall in the wind, there and back, and nothing comes', label: 'Stand the night watch' }], next: 'paid' }, PAID],
  },
];
