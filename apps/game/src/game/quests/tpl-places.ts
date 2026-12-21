/**
 * Contracts on monsters, work in the places below and about, curses lifted, and the work of a town the plague has come to (stages Q2d, from play, and illness stage 5).
 */
import type { BeatSpec, Template } from './template-types';
import { GIVER, PAID } from './template-types';
import { ESCORT } from './tpl-jobs';
/**
 * Contracts on monsters (stage Q2d; docs/design/monsters.md): the notice boards' work for monster
 * hunters. The beast is one the country's bestiary has (or one of the sewers below); it waits where
 * the contract says; its signs, read on the ground, tell what it is and what harms it most.
 */
/**
 * The beats of a monster hunted down, to where it lairs (`lair`, a role): where it struck, its
 * tracks, the kill (at its lair, or where it struck by night), and, if it has one, its mate.
 */
function HUNT(lair: string): BeatSpec[] {
  return [
    { id: 'struck', kind: 'investigate', title: 'Where it struck', next: 'track',
      tasks: [{ type: 'investigate', role: 'struck', label: 'Look over {struck} for the signs of what did it', leads: 'role', clue: { skills: ['tracking', 'survival'], dc: 30, need: 1, said: '{beastSigns}: the work of a {beast}. {BeastLore}' } }] },
    { id: 'track', kind: 'investigate', title: 'On its tracks', next: 'hunt',
      tasks: [{ type: 'explore', role: lair, leads: 'track', from: 'struck', label: `Follow the tracks of the {beast} from {struck} to where it lairs` }] },
    { id: 'hunt', kind: 'confrontation', title: 'The hunt', next: 'claim', onComplete: { ifFlag: 'mate', escalate: true, next: 'mate' },
      tasks: [{ type: 'defeat', role: 'beast', waitsAt: lair, alsoAt: 'struck', label: `The {beast} killed, at {${lair}} or where it comes by night`, count: 1 }] },
    { id: 'mate', kind: 'confrontation', title: 'Its mate', next: 'claim',
      learnt: `that the {beast} was not alone: the tracks of a second, its mate, go back into {${lair}}`,
      tasks: [{ type: 'defeat', role: 'beast', waitsAt: lair, alsoAt: 'struck', label: `Its mate killed, at {${lair}}`, count: 1 }] },
    { id: 'claim', kind: 'aftermath', title: 'The bounty', tasks: [{ type: 'talk', role: 'giver', label: 'Claim the bounty from {giver}' }], next: null },
  ];
}

export const CONTRACTS: Template[] = [
  // A monster hunted down (from review, 11 December 2026): where it last struck looked over and its
  // signs read, its tracks followed to where it lairs, and the kill there (or, by night, where it
  // struck). A Chapter from the start; now and then it has a mate (a Story).
  {
    id: 'contract_lair', title: 'Contract: the {beast} of {ruin}', text: 'Wanted: a hunter of monsters. A {beast} has been seen about {ruin}, {km} km to the {dir}, and people have died of it, the last at {struck}. {Giver} will pay whoever kills it, within {days} days.',
    baseLevel: 'chapter', escalatesTo: 'story', escalationChance: 0.35, turns: [{ flag: 'mate' }],
    preconditions: ['country.monster', 'country.lair'], start: 'struck', days: 28, reward: { base: 90, perKm: 3, regard: 25 },
    roles: {
      giver: GIVER, beast: { source: 'regionMonster', onMissing: 'abort', onInvalidated: 'ignore' }, ruin: { source: 'nearLair', onMissing: 'abort', onInvalidated: 'ignore' },
      struck: { source: 'struckSpot', kinds: 'lair', onMissing: 'abort', onInvalidated: 'ignore' },
    },
    posts: '^(inn|tavern|barracks|command|townhall|guildhall|watchhouse|order:knights|order:hunters|order:mercenaries)$', asks: 'reeve|bailiff|headman|elder|steward|alderman|sergeant|watchman',
    beats: HUNT('ruin'),
  },
  {
    id: 'contract_night', title: 'Contract: what comes by night', text: 'Something comes to {town} by night, takes the beasts in their pens and has killed a man on the road; the last it struck was {struck}, {struckKm} km to the {struckDir}. Those who saw it say it was a {beast}. {Giver} will pay whoever kills it, within {days} days.',
    baseLevel: 'chapter', escalatesTo: 'story', escalationChance: 0.35, turns: [{ flag: 'mate' }],
    preconditions: ['country.monster'], start: 'struck', days: 21, reward: { base: 80, regard: 30 },
    roles: {
      giver: GIVER, beast: { source: 'regionMonster', onMissing: 'abort', onInvalidated: 'ignore' },
      struck: { source: 'struckSpot', kinds: 'night', onMissing: 'abort', onInvalidated: 'ignore' },
      den: { source: 'denNear', near: 'struck', kinds: '^(cave|ruin|crypt|catacomb|mine|camp|tower|barrow)$', onMissing: 'abort', onInvalidated: 'ignore' },
    },
    posts: '^(inn|tavern|temple|shrine|townhall|watchhouse|barracks)$', asks: 'farmer|shepherd|herder|swineherd|cottar|reeve|headman|elder|priest',
    beats: HUNT('den'),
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
 * Each kind of curse lifted in its own way (core nature/curses.ts, `lifting`; game/below/curses.ts): the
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
export const PLACE_JOBS: Template[] = [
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
 * The work of a town the plague has come to (docs/design/illness.md, stage 5; game/sickness/epidemics.ts):
 * herbs for the physicians and the priests who tend the sick; the rats that bring it, killed; the
 * council's letter carried out to a town about, begging physicians and bread (its bearer let out
 * through the gates of a town shut); and the rich who would flee, seen safely away while the gates
 * are open.
 */
export const PLAGUE_JOBS: Template[] = [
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
    ...ESCORT, id: 'plague_flee', turns: [], escalationChance: 0, title: 'Away from the plague', preconditions: ['country.town', 'town.plague', 'town.open'],
    text: 'The plague is in the town, and I will not stay to die of it. I must get to {dest}, {km} km to the {dir}, before they shut the gates. Will you see me there safely?',
    asks: 'merchant|trader|banker|goldsmith|noble|lord|lady|steward|widow|scholar', wordsByTrade: [], reward: { base: 20, perKm: 1.5, regard: 12 },
  },
  // The watch's bounty on the town's vampire or were (21 December 2026; game/magic/sightings.ts): posted first where one has been seen.
  {
    id: 'watch_vampire', title: 'By order of the watch: the vampire', text: 'One of the dead that walk is among the folk of {town}: it has been seen, and sleepers wake pale.{preyNamed} By order of the watch, {giver} will pay for it destroyed, within {days} days. Silver, fire, and the stake.',
    baseLevel: 'job', preconditions: ['town.vampire'], roles: { giver: GIVER, prey: { source: 'townCursed', cursedKind: 'vampire', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'hunt', days: 21, urgent: true,
    reward: { base: 80, regard: 25 }, posts: '^(barracks|command|moot|moot hall|guildhall|inn|tavern|temple)$', asks: 'sergeant|watch|captain|reeve|bailiff|alderman',
    beats: [
      { id: 'hunt', kind: 'confrontation', title: 'The vampire', tasks: [{ type: 'defeat', role: 'prey', label: 'The vampire of {town} destroyed', count: 1 }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'Paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} the vampire is destroyed' }], next: null },
    ],
  },
  {
    id: 'watch_were', title: 'By order of the watch: the were', text: 'A were runs among the folk of {town}: a beast under the moon, and one of us by day.{preyNamed} By order of the watch, {giver} will pay for it killed, within {days} days. Silver bites where steel does not.',
    baseLevel: 'job', preconditions: ['town.were'], roles: { giver: GIVER, prey: { source: 'townCursed', cursedKind: 'were', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'hunt', days: 30, urgent: true,
    reward: { base: 60, regard: 25 }, posts: '^(barracks|command|moot|moot hall|guildhall|inn|tavern|temple)$', asks: 'sergeant|watch|captain|reeve|bailiff|alderman',
    beats: [
      { id: 'hunt', kind: 'confrontation', title: 'The were', tasks: [{ type: 'defeat', role: 'prey', label: 'The were of {town} killed', count: 1 }], next: 'claim' },
      { id: 'claim', kind: 'aftermath', title: 'Paid', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} the were is dead' }], next: null },
    ],
  },
];
