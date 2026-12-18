/**
 * Work in a city of the deep at war and in peace, and below a town of the land near a way down (U6, from 4 December 2026).
 */
import type { Template } from './template-types';
import { GIVER, PAID } from './template-types';
import { ESCORT } from './tpl-jobs';
/**
 * Work in a city of the deep whose realm is at war (docs/design/underworld.md, U6): word carried to
 * a friendly city, the enemy's city scouted, a captive ransomed from it, and the enemy's bands struck
 * in the tunnels.
 */
const WAR_POSTS = '^(barracks|command|keep|moot|moot hall|guildhall|townhall|tavern|inn)$', WAR_ASKS = 'warden|captain|guard|soldier|sergeant|merchant|priest|priestess';
export const WAR_JOBS: Template[] = [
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
export const DEEP_JOBS: Template[] = [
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
    ...ESCORT, id: 'deep_caravan', turns: [], escalationChance: 0, title: 'Through the tunnels to {dest}',
    text: 'I must get to {dest}, {km} km through the tunnels, {purpose}. The ways are no place to go alone: will you see me there safely?',
    preconditions: ['deep.city', 'country.town'], reward: { base: 10, perKm: 1, regard: 12 }, asks: 'merchant|trader|priest|priestess|scholar|weaver|jeweller|potter|smith',
  },
];

/**
 * Work below for a town of the land near a way down (game/deep/deep-ties.ts, from 4 December 2026): goods
 * carried down to the nearest city of the deep, and word of one who went down to trade and has not
 * come back.
 */
export const BELOW_JOBS: Template[] = [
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
