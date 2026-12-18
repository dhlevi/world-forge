/**
 * Work of the sea lanes (docs/design/water.md, W5): jobs between ports joined by a lane
 * (worker/markets.ts; game/water/voyages.ts), posted at a port's docks and in its harbour taverns and
 * asked by its seafolk and merchants. The port at the far end (`seaPort`) is one of the ports its
 * ships sail to, a voyage away: the work is done there and brought or told back.
 *
 * - **A cargo to see delivered:** a chest of goods into the hands of a factor at the far port.
 * - **A letter by sea:** carried over; its reader may have an answer to send back.
 * - **A deserter fled by sea:** a sailor run from his ship, found in the far port and talked round,
 *   handed to its watch, or let be.
 * - **A debt owed in the other port:** a merchant who sailed without settling, found and made to pay.
 */
import type { RoleSpec, Template } from './template-types';
import { GIVER, LATER, PAID } from './template-types';

/** A port at the far end of one of the town's sea lanes. */
const PORT: RoleSpec = { source: 'seaPort', onMissing: 'abort', onInvalidated: 'ignore' };
/** Where sea work is posted, and who asks it. */
const SEA_POSTS = '^(dock|tavern|inn|chandlery|countinghouse|warehouse)$';
const SEA_ASKS = 'sailor|mariner|boatswain|ship|master|mate|dockhand|stevedore|harbour|factor|merchant|chandler';

export const SEA_JOBS: Template[] = [
  {
    // A passenger to see over the sea (from play, 17 December 2026): they go along as the escort
    // does, and the wanderer pays the fares of the party (game/water/voyages.ts), paid back in the reward.
    id: 'sea_escort', title: 'Passage to {dest}', text: 'I must get to {dest}, {km} km over the sea, {purpose}. I know nothing of ships and less of sailors: will you see me there safely? Pay my fare with yours, and I will make it good when we land, and more.',
    baseLevel: 'job', escalatesTo: 'chapter', escalationChance: 0.3, turns: [{ flag: 'word', needs: ['home'] }],
    preconditions: ['town.port'], start: 'voyage', fairDays: 10,
    reward: { base: 14, perKm: 0.16, regard: 14 },
    asks: 'priest|acolyte|monk|nun|friar|pilgrim|merchant|trader|chandler|draper|weaver|tailor|seamstress|scholar|scribe|clerk|widow|factor',
    wordsByTrade: [
      ['priest|acolyte|monk|nun|friar|pilgrim', { purpose: 'to make my devotions at the temples there' }],
      ['merchant|trader|chandler|draper|factor', { purpose: 'with business for the counting-houses there, and coin about me' }],
      ['scholar|scribe|clerk', { purpose: 'where a library holds books I must see' }],
      ['.', { purpose: 'where my kin are' }],
    ],
    roles: {
      giver: { source: 'giver', onMissing: 'abort', onInvalidated: 'fail' },
      dest: { source: 'seaPort', onMissing: 'abort', onInvalidated: 'ignore' },
      home: { source: 'giverTown', optional: true, onMissing: 'skip', onInvalidated: 'ignore' },
    },
    beats: [
      { id: 'voyage', kind: 'hook', title: 'Over the sea to {dest}', next: 'paid', onComplete: { ifFlag: 'word', escalate: true, next: 'word' },
        tasks: [{ type: 'escort', role: 'giver', deliverTo: 'dest', label: 'Take ship with {giver}, and see them safely to {dest}' }] },
      // Quest depth: safe over the sea, they would have word carried back home.
      { id: 'word', kind: 'complication', title: 'Word for {home}', needs: ['home'], fallback: 'paid', next: 'paid',
        learnt: 'from {giver}, safe in {dest}, that there is word to be carried back over the sea to {home}, for those waiting to hear, and coin for the carrying',
        tasks: [{ type: 'deliver', role: 'home', label: 'Carry the word of {giver} back to {home}', item: { def: 'letter', name: 'letter from {giver} for {home}' } }] },
      PAID,
    ],
  },
  {
    id: 'sea_cargo', title: 'A cargo for {port}', text: '{Giver} {s:has|have} a chest of goods to go by sea to {port}, {km} km by the sea lane, and {s:wants|want} a trusty hand to see it there and into the factor\'s hands, within {days} days. Paid on delivery.',
    baseLevel: 'job', preconditions: ['town.port'], roles: { giver: GIVER, port: PORT, factor: LATER }, start: 'carry', days: 24,
    reward: { base: 12, perKm: 0.12, regard: 8 }, posts: SEA_POSTS, asks: 'merchant|factor|chandler|trader|vintner|draper',
    escalatesTo: 'chapter', escalationChance: 0.3, turns: [{ flag: 'short' }],
    beats: [
      { id: 'carry', kind: 'hook', title: 'The chest', next: 'paid', onComplete: { ifFlag: 'short', escalate: true, next: 'short' },
        tasks: [{ type: 'deliver', role: 'port', label: 'Take the chest by sea to {port}', item: { def: 'supplies', name: 'sealed chest of goods for {port}' }, binds: { role: 'factor', ifFlag: 'short', trades: 'merchant|factor|trader|clerk|chandler|draper' } }] },
      // Quest depth: the factor opens it, and there is less in it than the bill says.
      { id: 'short', kind: 'complication', title: 'Short weight', needs: ['factor'], fallback: 'paid', next: 'paid',
        learnt: 'that {factor}, the {factorTrade} who took the chest, found it lighter than its bill of lading, and will not pay until it is made good',
        tasks: [{ type: 'talk', role: 'factor', label: 'Settle the short weight with {factor}', options: [
          { id: 'plead', label: 'Swear it was so when it came aboard, and have the bill paid (Persuasion)', check: { skill: 'persuasion', dc: 40 }, regard: 5 },
          { id: 'pay', label: 'Make it good out of your own purse ({cost})', cost: 10, regard: 20 },
          { id: 'leave', label: 'Leave it for {giver} and the factor to quarrel over' },
        ] }],
        branches: { plead: 'paid', 'plead:fail': 'paid', pay: 'paid', leave: 'paid' } },
      PAID,
    ],
  },
  {
    id: 'sea_letter', title: 'A letter by sea to {port}', text: '{Giver} {s:wants|want} a letter carried by sea to {port}, {km} km by the sea lane, within {days} days. Whoever receives it there will pay on delivery.',
    baseLevel: 'job', preconditions: ['town.port'], roles: { giver: GIVER, port: PORT, reader: LATER }, start: 'carry', days: 20,
    reward: { base: 8, perKm: 0.08, regard: 5 }, posts: SEA_POSTS, asks: SEA_ASKS,
    escalatesTo: 'chapter', escalationChance: 0.35, turns: [{ flag: 'reply' }],
    beats: [
      { id: 'carry', kind: 'hook', title: 'The letter', next: 'paid', onComplete: { ifFlag: 'reply', escalate: true, next: 'reply' },
        tasks: [{ type: 'deliver', role: 'port', label: 'Carry the letter by sea to {port}', item: { def: 'letter', name: 'sealed letter for {port}' }, binds: { role: 'reader', ifFlag: 'reply', trades: 'merchant|trader|clerk|sailor|mariner|innkeeper|widow|chandler' } }] },
      // Quest depth: the one it was for has an answer to send back over the sea.
      { id: 'reply', kind: 'complication', title: 'The answer', needs: ['reader'], fallback: 'paid', next: 'back',
        learnt: 'that the letter was for {reader}, the {readerTrade}, who would have an answer carried back over the sea to {giver}, and will pay for it',
        tasks: [{ type: 'talk', role: 'reader', label: 'Take the answer from {reader}', options: [{ id: 'took', label: 'Take the answer, and the coin for carrying it', gain: 10, regard: 10 }] }],
        branches: { took: 'back' } },
      { id: 'back', kind: 'aftermath', title: 'Back over the sea', next: 'paid',
        tasks: [{ type: 'deliver', role: 'giver', label: 'Carry the answer of {reader} back to {giver}', item: { def: 'letter', name: 'answer from {reader} of {port}' } }] },
      PAID,
    ],
  },
  {
    id: 'sea_deserter', title: 'Deserted at {port}', text: 'A hand ran from {s:a|my} ship at {port}, {km} km by the sea lane, with his advance in his pocket. {Giver} will pay to have him found there and talked back aboard, or handed to the watch, within {days} days.',
    baseLevel: 'job', preconditions: ['town.port'], roles: { giver: GIVER, port: PORT, deserter: LATER }, start: 'go', days: 24,
    reward: { base: 20, perKm: 0.1, regard: 12, noPayOn: ['free'] }, posts: '^(dock|tavern)$', asks: 'master|mate|boatswain|captain|ship',
    beats: [
      { id: 'go', kind: 'investigate', title: 'To {port}', next: 'find',
        tasks: [{ type: 'explore', role: 'port', label: '{port} reached by sea, and the deserter asked after on the quays', binds: { role: 'deserter', trades: 'sailor|mariner|dockhand|stevedore|labourer|porter|fisher|net-mender' } }] },
      { id: 'find', kind: 'confrontation', title: 'The deserter', needs: ['deserter'], fallback: 'none', branches: { back: 'word', watch: 'word', 'back:fail': 'none', 'watch:fail': 'none', free: 'none' },
        tasks: [{ type: 'talk', role: 'deserter', label: 'Find {deserter}, working now as a {deserterTrade}, and speak with him', options: [
          { id: 'back', label: 'Talk him into going back aboard on the next ship (Persuasion)', check: { skill: 'persuasion', dc: 40 } },
          { id: 'watch', label: 'Hand him over to the watch for a deserter (Intimidation)', check: { skill: 'intimidation', dc: 35 }, regard: -30 },
          { id: 'free', label: 'Hear why he ran, and let him be', regard: 25 },
        ] }] },
      { id: 'word', kind: 'aftermath', title: 'Word to {giver}', next: 'paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} the deserter is dealt with' }] },
      { id: 'none', kind: 'aftermath', title: 'Not coming back', next: null, tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} the deserter will not come back' }] },
      PAID,
    ],
  },
  {
    id: 'sea_debt', title: 'A debt in {port}', text: 'A merchant took goods on credit and sailed for {port}, {km} km by the sea lane, without settling. {Giver} will give you a share of what you bring back, within {days} days.',
    baseLevel: 'job', preconditions: ['town.port'], roles: { giver: GIVER, port: PORT, debtor: LATER }, start: 'go', days: 28,
    reward: { base: 25, perKm: 0.12, regard: 12, noPayOn: ['forgive'] }, posts: '^(countinghouse|warehouse|chandlery|dock)$', asks: 'merchant|factor|trader|chandler|draper|vintner|money-lender',
    beats: [
      { id: 'go', kind: 'investigate', title: 'To {port}', next: 'find',
        tasks: [{ type: 'explore', role: 'port', label: '{port} reached by sea, and the debtor asked after', binds: { role: 'debtor', trades: 'merchant|trader|factor|chandler|draper|vintner|grocer' } }] },
      { id: 'find', kind: 'confrontation', title: 'The debtor', needs: ['debtor'], fallback: 'none', branches: { demand: 'purse', persuade: 'purse', 'demand:fail': 'none', 'persuade:fail': 'none', forgive: 'forgiven' },
        tasks: [{ type: 'talk', role: 'debtor', label: 'Find {debtor}, the {debtorTrade}, and have the debt out of them', options: [
          { id: 'demand', label: 'Demand it, with the law of the port behind you (Intimidation)', check: { skill: 'intimidation', dc: 40 }, regard: -15 },
          { id: 'persuade', label: 'Remind them their name in trade rides on it (Persuasion)', check: { skill: 'persuasion', dc: 45 } },
          { id: 'forgive', label: 'Hear them out: they cannot pay, and you tell them to forget it', regard: 30 },
        ] }] },
      { id: 'purse', kind: 'aftermath', title: 'The debt paid', next: 'paid',
        tasks: [{ type: 'deliver', role: 'giver', label: 'Carry what {debtor} paid back over the sea to {giver}', item: { def: 'pouch', name: 'purse from {debtor} of {port}' } }] },
      { id: 'none', kind: 'aftermath', title: 'Not to be had', next: null, tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} the debt is not to be had' }] },
      { id: 'forgiven', kind: 'aftermath', title: 'Forgiven', next: null, tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that {debtor} cannot pay' }] },
      PAID,
    ],
  },
];
