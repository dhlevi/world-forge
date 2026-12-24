/**
 * Work against a great foe (docs/design/quests.md, The Big Bad; game/menaces.ts): posted only while one is at work about, by the step it has
 * come to (`menace`). The campaign is the Story of bringing it down; the rest are jobs, each of which sets it back when done.
 * Their words: {foe} its name, {by} what it is called, {foeTown} the town it is upon.
 */
import type { Template } from './template-types';
import { GIVER } from './template-types';

const CAPTIVE = { source: 'captive', onMissing: 'abort', onInvalidated: 'fail' } as const, HOME = { source: 'giverTown', onMissing: 'abort', onInvalidated: 'ignore' } as const;
const spot = (kinds: string) => ({ source: 'struckSpot', kinds, onMissing: 'abort', onInvalidated: 'ignore' }) as const;

export const MENACE_JOBS: Template[] = [
  {
    id: 'bb_campaign', title: '{foe}, called {by}', text: 'To any who can use a sword, or think. {foe}, called {by}, must be stopped, before {foeTown} is lost and all the country with it. {Giver} will pay for {foeHis} fall, by whatever hand, and more with every week that it does not come.',
    baseLevel: 'story', preconditions: ['country.land'], menace: [1, 5], start: 'word', reward: { base: 300, regard: 60 },
    roles: { giver: GIVER, witness: { source: 'townFolk', trades: 'carter|merchant|drover|pedlar|peddler|farmer|miller|shepherd|innkeeper', optional: true, onMissing: 'skip', onInvalidated: 'ignore' } },
    beats: [
      { id: 'word', kind: 'investigate', title: 'One who has seen them', needs: ['witness'], fallback: 'hands', next: 'hands', tasks: [{ type: 'talk', role: 'witness', label: 'Hear {witness} the {witnessTrade}, who has been among {foe}\'s men and come back' }] },
      { id: 'hands', kind: 'confrontation', title: 'The hands of {by}', next: 'seat', learnt: 'where two of {foe}\'s own captains keep their fires. {by} trusts nobody else',
        tasks: [{ type: 'defeat', foe: 'c0', label: 'Bring down {foeFirst}, who keeps the roads for {by}' }, { type: 'defeat', foe: 'c1', optional: true, label: 'Bring down {foeSecond}, who keeps the stores for {by}' }] },
      { id: 'seat', kind: 'confrontation', title: 'The hold', next: 'told', learnt: 'where {foe} sleeps',
        tasks: [{ type: 'defeat', foe: 'seat', label: 'Bring down {foe}, called {by}' }] },
      { id: 'told', kind: 'aftermath', title: 'It is over', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that {foe} is finished' }], next: null },
    ],
  },
  {
    id: 'bb_stores', title: 'What {by} feeds them on', text: '{foe}\'s men eat three times a day, and {foeTown} does not. What they have taken lies at {camp}, {campKm} km to the {campDir}. {Giver} will pay to have it burnt or spoilt, within {days} days.',
    baseLevel: 'job', preconditions: ['country.land'], menace: [2, 4], start: 'go', days: 9, reward: { base: 85, regard: 25 }, roles: { giver: GIVER, camp: spot('store') },
    beats: [
      { id: 'go', kind: 'confrontation', title: 'The stores', tasks: [{ type: 'sabotage', role: 'camp', spot: 'camp', set: 'store', foes: [3, 5], label: 'Spoil or burn the stores at {camp}' }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'Paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that the stores are gone' }], next: null },
    ],
  },
  {
    id: 'bb_taken', title: '{captive}, taken by {by}', text: '{foe}\'s men have taken {captive}, and hold {captiveHim} at {camp}, {campKm} km to the {campDir}, with a price on {captiveHim} that nobody here has. {Giver} will pay what there is to whoever brings {captiveHim} home, within {days} days.',
    baseLevel: 'job', preconditions: ['country.land', 'town.open'], menace: [3, 5], start: 'free', days: 8, reward: { base: 90, regard: 45 }, roles: { giver: GIVER, captive: CAPTIVE, camp: spot('camp'), home: HOME },
    beats: [
      { id: 'free', kind: 'confrontation', title: 'At {camp}', tasks: [{ type: 'rescue', role: 'captive', spot: 'camp', set: 'camp', held: 'bound', foes: [3, 4], label: 'Free {captive}' }], next: 'home' },
      { id: 'home', kind: 'complication', title: 'The way home', tasks: [{ type: 'escort', role: 'captive', deliverTo: 'home', label: 'Bring {captive} safely home to {home}' }], next: 'word' },
      { id: 'word', kind: 'aftermath', title: 'Home again', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that {captive} is home' }], next: null },
    ],
  },
  {
    id: 'bb_bar', title: 'The road {by} wants next', text: 'The folk of the farms have drawn {bar} across the road, {barKm} km to the {barDir}, and mean to hold it against {foe}\'s men when they come. They are two, with one spear and something that was a scythe. {Giver} will pay whoever stands with them for a night, within {days} days.',
    baseLevel: 'job', preconditions: ['country.land'], menace: [2, 4], start: 'hold', days: 5, reward: { base: 75, regard: 35 }, roles: { giver: GIVER, bar: spot('bar') },
    beats: [
      { id: 'hold', kind: 'confrontation', title: 'The night at the barricade', tasks: [{ type: 'protect', role: 'bar', spot: 'bar', set: 'bar', allies: 2, foes: [3, 4], waves: 2, hours: 7, between: [19, 3], label: 'Hold {bar} through the night' }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'Paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that the road was held' }], next: null },
    ],
  },
  {
    // His last step before the town is his: thrown back here, he has it all to do again.
    id: 'bb_gate', title: 'The defence of {town}', text: '{foe}, called {by}, comes against {town}. {Giver} {s:calls|call} on everyone who can stand to hold {bar} before the gates, {barDir} of the town, through the night. If it holds, {foeHe} will not have the men to come again.',
    baseLevel: 'job', preconditions: ['country.land'], menace: [4, 4], start: 'hold', days: 9, reward: { base: 160, regard: 60 }, roles: { giver: GIVER, bar: { ...spot('gate') } },
    beats: [
      { id: 'hold', kind: 'confrontation', title: 'Before the gates', tasks: [{ type: 'protect', role: 'bar', spot: 'bar', set: 'bar', allies: 4, foes: [4, 5], waves: 3, hours: 8, between: [19, 2], label: 'Hold {bar} until morning' }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'Morning', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} that they are gone' }], next: null },
    ],
  },
];
