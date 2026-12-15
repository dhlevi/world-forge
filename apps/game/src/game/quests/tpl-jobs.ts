/**
 * The jobs of the towns and their people (stages Q2 to Q2c, and quest depth): the notice boards' single jobs and those that grow, the missing herd, escort, the trades' work and the work of the askers' own ties.
 */
import type { RoleSpec, Template } from './template-types';
import { GIVER, LATER, PAID } from './template-types';
/** The single-step jobs of a town's notice boards and its people (stage Q2), as templates. */
export const JOBS: Template[] = [
  {
    id: 'job_game', title: 'Game for the table', text: '{giver} will pay for fresh game: {n} cuts of raw meat, or a carcass, within {days} days.',
    baseLevel: 'job', escalatesTo: 'chapter', escalationChance: 0.35, turns: [{ flag: 'mauled', needs: ['pest'] }],
    preconditions: [], roles: { giver: GIVER, pest: { source: 'regionPredator', optional: true, onMissing: 'skip', onInvalidated: 'ignore' } }, start: 'bring', days: 4, n: [3, 6], reward: { base: 0, perN: 4, regard: 5 },
    posts: '^(butcher|inn|tavern)$', asks: 'innkeeper|tapster|cook|alewife|butcher',
    beats: [
      { id: 'bring', kind: 'hook', title: 'Game for the table', tasks: [{ type: 'collect', label: '{n} cuts of raw meat (a carcass counts for three)', match: '^(raw_meat|carcass)$', count: 'n', deliverTo: 'giver' }], next: 'paid',
        onComplete: { ifFlag: 'mauled', escalate: true, next: 'mauled' } },
      // Quest depth: the last hunter who brought game was mauled, and the beasts are still about.
      { id: 'mauled', kind: 'confrontation', title: 'The {pests} in the woods', needs: ['pest'], fallback: 'paid', next: 'told',
        learnt: 'from {giver} that the last hunter who brought game was mauled by {pests} in the woods, and that there is more to be paid to be rid of them',
        tasks: [{ type: 'defeat', role: 'pest', label: 'Two of the {pests} killed', count: 2 }] },
      { id: 'told', kind: 'aftermath', title: 'Rid of them', next: 'paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} the {pests} are dealt with' }] },
      PAID,
    ],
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
    baseLevel: 'job', escalatesTo: 'chapter', escalationChance: 0.35, turns: [{ flag: 'fever', needs: ['town'] }],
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
    baseLevel: 'job', escalatesTo: 'chapter', escalationChance: 0.35,
    turns: [{ flag: 'victim', weight: 2, needs: ['kinTown', 'victim'] }, { flag: 'den', needs: ['den'] }],
    preconditions: ['country.predator'], start: 'hunt', days: 14,
    roles: {
      giver: GIVER, prey: { source: 'regionPredator', onMissing: 'abort', onInvalidated: 'ignore' },
      victim: { source: 'named', optional: true, onMissing: 'skip', onInvalidated: 'ignore' },
      kinTown: { source: 'nearTown', optional: true, onMissing: 'skip', onInvalidated: 'ignore' },
      kin: LATER,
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
    baseLevel: 'job', preconditions: ['country.town'], roles: { giver: GIVER, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' }, reader: LATER }, start: 'carry', days: 10,
    reward: { base: 6, perKm: 1.5, regard: 5, noPayOn: ['hush'] }, posts: '^(inn|countinghouse|guildhall|chandlery|guild:.*)$', asks: 'merchant|trader|clerk|scribe|reeve|steward|bailiff',
    escalatesTo: 'chapter', escalationChance: 0.35, turns: [{ flag: 'reply' }, { flag: 'plea' }],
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
    baseLevel: 'job', escalatesTo: 'chapter', escalationChance: 0.35, turns: [{ flag: 'vault' }, { flag: 'beast', needs: ['beast'] }],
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
export const MISSING_HERD: Template = {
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
export const ESCORT: Template = {
  id: 'job_escort', title: 'The road to {dest}',
  text: 'I must get to {dest}, {km} km to the {dir}, {purpose}. The roads are no place to go alone: will you see me there safely?',
  baseLevel: 'job', escalatesTo: 'chapter', escalationChance: 0.35, turns: [{ flag: 'word', needs: ['home'] }],
  preconditions: ['country.town'], start: 'road', fairDays: 3,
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
    home: { source: 'giverTown', optional: true, onMissing: 'skip', onInvalidated: 'ignore' },
  },
  beats: [
    { id: 'road', kind: 'hook', title: 'On the road to {dest}', next: 'paid', onComplete: { ifFlag: 'word', escalate: true, next: 'word' },
      tasks: [{ type: 'escort', role: 'giver', deliverTo: 'dest', label: 'See {giver} safely to {dest}' }] },
    // Quest depth: safe there, they would have word carried back home, and pay for it.
    { id: 'word', kind: 'complication', title: 'Word for {home}', needs: ['home'], fallback: 'paid', next: 'paid',
      learnt: 'from {giver}, safe in {dest}, that there is word to be carried back to {home}, for those waiting to hear, and coin for the carrying',
      tasks: [{ type: 'deliver', role: 'home', label: 'Carry the word of {giver} back to {home}', item: { def: 'letter', name: 'letter from {giver} for {home}' } }] },
    PAID,
  ],
};

/**
 * More jobs from the town and its trades (stage Q2c): what the asker's own work wants, or what the
 * town about them is short of. Only built task types; the world supplies the who and where.
 */
export const TRADE_JOBS: Template[] = [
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
    beats: [{ id: 'bring', kind: 'hook', title: 'The goods', tasks: [{ type: 'collect', label: '{n} rings, trinkets or other small valuables', match: '^(ring|signet_ring|trinket|necklace|brooch|earrings|bracelet|anklet|gem|circlet|torc)(\\|.*)?$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'job_supplies', title: 'Goods for {town}', text: '{giver} {s:has|have} a pack of goods sold to a buyer in {town}, {km} km to the {dir}. Carry it there within {days} days; the buyer pays the carrier.',
    baseLevel: 'job', preconditions: ['country.town'], roles: { giver: GIVER, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'carry', days: 8,
    reward: { base: 4, perKm: 2, regard: 5 }, posts: '^(market|chandlery|countinghouse|warehouse|guildhall|guild:.*)$', asks: 'merchant|trader|chandler|carter|pedlar|peddler|grocer|draper',
    beats: [{ id: 'carry', kind: 'hook', title: 'The goods', tasks: [{ type: 'deliver', role: 'town', label: 'Carry the goods to {town}', item: { def: 'supplies', name: 'pack of goods for {town}' } }], next: 'paid' }, PAID],
  },
  {
    id: 'job_rats', title: 'Rats at {place}', text: 'Rats have got into the stores at {place}: {preyN} or more. {Giver} will pay for each one killed there, within {days} days.',
    baseLevel: 'job', escalatesTo: 'chapter', escalationChance: 0.35, turns: [{ flag: 'nest', needs: ['king'] }],
    preconditions: ['giver.rats'], pests: 'rats', roles: { giver: GIVER, prey: { source: 'fixedSpecies', species: 'rat', onMissing: 'abort', onInvalidated: 'ignore' }, king: { source: 'fixedSpecies', species: 'giant_rat', optional: true, onMissing: 'skip', onInvalidated: 'ignore' } }, start: 'hunt', days: 5,
    reward: { base: 2, perPrey: true, regard: 5 }, posts: '^(granary|mill|warehouse|inn|tavern|bakery|brewery)$', asks: 'miller|baker|innkeeper|grocer|chandler|brewer',
    beats: [
      { id: 'hunt', kind: 'confrontation', title: 'The rats', tasks: [{ type: 'defeat', role: 'prey', near: 'place', label: '{preyN} killed at {place}', count: 'prey' }], next: 'claim',
        onComplete: { ifFlag: 'nest', escalate: true, next: 'nest' } },
      // Quest depth: the nest they come from, and what breeds there.
      { id: 'nest', kind: 'confrontation', title: 'The nest', needs: ['king'], fallback: 'claim', next: 'claim',
        found: 'a nest under the floor of {place}, and among the droppings the tracks of something far bigger than a rat',
        tasks: [{ type: 'defeat', role: 'king', waitsAt: 'place', near: 'place', nearM: 400, label: 'The giant rat of the nest at {place} killed', count: 1 }] },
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
export const TIE_JOBS: Template[] = [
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
