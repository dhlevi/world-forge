/**
 * The quests of a life (stage Q3): the creditor's terms, and the templates of the ties made at character creation, trouble at home and the deserter among them.
 */
import type { Template } from './template-types';
import { DONE, GIVER, KIN, LATER, TIE } from './template-types';
/**
 * The creditor's terms (quests.md, template 2): an obligation from the task log, with leverage, an
 * errand and a turning point. Settled as proposed: the creditor's death passes the debt to their
 * household (Reassign), or waives it if there is no one; the third party is the creditor's agent in a
 * nearby town, and the clearance token a sealed note carried there; paying in full is offered only to
 * one who can pay; defiance is Survive (three days with the creditor's men about), and a feud may
 * follow (the quest grows to a Story; its own beats are a later template).
 */
export const CREDITOR: Template = {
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

/**
 * The quests of a life (stage Q3; docs/design/quests.md, The task log): from the ties made at
 * character creation, each person a resident of their town (worker/ties.ts).
 */
export const LIFE: Template[] = [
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
      kin: KIN, other: LATER,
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
          { id: 'pay', label: 'Pay it yourself ({cost})', cost: 'amount', regard: 20 },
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
          { id: 'wergild', label: 'Offer blood money ({cost})', cost: 'amount', regard: 50 },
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
    // The deserter's start (game/law/desertion.ts): settled from outside the engine, the way it went.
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
