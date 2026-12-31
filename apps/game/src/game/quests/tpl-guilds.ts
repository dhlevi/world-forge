/**
 * The guilds' own work and the army's (quest depth, from 10 December 2026).
 */
import type { Template } from './template-types';
import { GIVER, LATER, PAID } from './template-types';
/**
 * The army's own work (from 10 December 2026; game/events.ts): a patrol's sergeant, or a camp's,
 * sends a dispatch to the garrison of a town about. Asked only there, never posted.
 */
export const ARMY_JOBS: Template[] = [
  {
    id: 'war_dispatch', title: 'A dispatch for {town}', text: '{Giver} {s:has|have} a dispatch for the garrison of {town}, {km} km to the {dir}, and no rider to spare. Carry it within {days} days; the garrison pays on delivery.',
    baseLevel: 'job', preconditions: ['country.town'], roles: { giver: GIVER, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' } }, start: 'carry', days: 5,
    reward: { base: 10, perKm: 2, regard: 10 },
    beats: [{ id: 'carry', kind: 'hook', title: 'The dispatch', tasks: [{ type: 'deliver', role: 'town', label: 'Carry the dispatch to {town}', item: { def: 'letter', name: 'army dispatch for {town}' } }], next: 'paid' }, PAID],
  },
];

/**
 * The guilds' own work (quest depth, from 10 December 2026): posted at a guild's hall (the merchants'
 * guildhall, and the halls of the smiths, masons, weavers, alchemists, physicians, cartographers,
 * warriors and adventurers) for anyone, member or not; done for a guild, it counts as work for it
 * (game/law/factions.ts). Some hide a turn: a crate short of what was paid for, a thief among the guild's
 * own.
 */
export const GUILD_JOBS: Template[] = [
  {
    id: 'guild_stone', title: 'Stone for the lodge', text: '{Giver} {s:wants|want} {n} good stones, dressed or fit to dress, for the work in hand, within {days} days.',
    baseLevel: 'job', escalatesTo: 'chapter', escalationChance: 0.35, turns: [{ flag: 'quarry', needs: ['quarry'] }],
    preconditions: [], roles: { giver: GIVER, quarry: { source: 'nearLair', kinds: '^(mine|cave|ruin|camp)$', optional: true, onMissing: 'skip', onInvalidated: 'ignore' } }, start: 'bring', days: 7, n: [5, 9], reward: { base: 4, perN: 3, regard: 8 },
    posts: '^guild:masons$', asks: 'mason|quarryman|quarrier',
    beats: [
      { id: 'bring', kind: 'hook', title: 'Stone', tasks: [{ type: 'collect', label: '{n} stones', match: '^stone$', count: 'n', deliverTo: 'giver' }], next: 'paid', onComplete: { ifFlag: 'quarry', escalate: true, next: 'quarry' } },
      // Quest depth: the lodge's own quarry has been taken over.
      { id: 'quarry', kind: 'confrontation', title: 'The quarry at {quarry}', needs: ['quarry'], fallback: 'paid', next: 'paid',
        learnt: 'from {giver} that the lodge\'s old quarry at {quarry}, {quarryKm} km to the {quarryDir}, has been taken over, and no stone comes from it',
        tasks: [{ type: 'defeat', role: 'quarry', at: 'quarry', label: 'Clear {quarry} of what has taken it' }] },
      PAID,
    ],
  },
  {
    // A plant of the region in season, by name (docs/design/alchemy.md, Stage A4b), fresh or dried.
    id: 'guild_reagents', title: 'Simples for the still', text: '{Giver} {s:wants|want} {n} handfuls of {herb}, fresh or dried, for the stills and the alembics, within {days} days.',
    baseLevel: 'job', preconditions: [], simples: 'herb', roles: { giver: GIVER }, start: 'bring', days: 6, n: [4, 7], reward: { base: 5, perN: 4, regard: 8 },
    posts: '^guild:(alchemists|mages)$', asks: 'alchemist|mage|wizard',
    beats: [{ id: 'bring', kind: 'hook', title: 'Simples', tasks: [{ type: 'collect', label: '{n} handfuls of {herb}', match: '\\|ing:{herbId}$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    // Potions of an effect, fair or better (Stage A4b), of the wanderer's own brewing (Stage F3).
    id: 'guild_potions', title: 'Potions for the guild', text: '{Giver} {s:needs|need} {n} potions of {effect}, of fair strength or better, for the guild\'s custom, within {days} days: brewed by your own hand, for the guild sells nothing it cannot vouch for.',
    baseLevel: 'job', preconditions: [], simples: 'potion', roles: { giver: GIVER }, start: 'bring', days: 10, n: [2, 3], reward: { base: 10, perN: 25, regard: 12 },
    posts: '^guild:alchemists$', asks: 'alchemist',
    beats: [{ id: 'bring', kind: 'hook', title: 'Potions', tasks: [{ type: 'make', label: '{n} potions of {effect}, fair or better, of your own brewing', match: '^brew\\|(.*\\|)?{effectId}=([3-9]|\\d\\d)(\\||$)', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  // ---- The halls' own work, made by the wanderer's own hand (docs/design/factions.md, Stage F3) ----
  {
    id: 'guild_dressed', title: 'Dressed stone for the lodge', text: '{Giver} {s:wants|want} {n} blocks of dressed stone, squared and true, within {days} days. The lodge takes only what a mason of its own has dressed: dress them yourself.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 8, n: [3, 6], reward: { base: 6, perN: 6, regard: 10 },
    posts: '^guild:masons$', asks: 'mason|stonecutter',
    beats: [{ id: 'bring', kind: 'hook', title: 'Dressed stone', tasks: [{ type: 'make', label: '{n} blocks of stone of your own dressing', match: '^trade_stone$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'guild_cloth', title: 'Cloth for the guild', text: '{Giver} {s:wants|want} {n} bolts of cloth, woven on a loom by your own hand and none of it poor, for an order the guild has taken, within {days} days.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 10, n: [2, 4], reward: { base: 8, perN: 10, regard: 10 },
    posts: '^guild:weavers$', asks: 'weaver|draper|tailor',
    beats: [{ id: 'bring', kind: 'hook', title: 'Cloth', tasks: [{ type: 'make', label: '{n} bolts of cloth of your own weaving, none poor', match: '^cloth$', count: 'n', quality: 'common', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'guild_bars', title: 'Iron for the forges', text: '{Giver} {s:wants|want} {n} bars of iron for the guild\'s forges, smelted by your own hand from ore, within {days} days.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 10, n: [2, 4], reward: { base: 8, perN: 12, regard: 10 },
    posts: '^guild:smiths$', asks: 'smith|founder|smelter',
    beats: [{ id: 'bring', kind: 'hook', title: 'Iron', tasks: [{ type: 'make', label: '{n} bars of iron of your own smelting', match: '^trade_iron$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    // The forge's own goods (docs/design/crafting.md, The forge).
    id: 'guild_nails', title: 'Nails for the guild', text: '{Giver} {s:has|have} taken an order for nails, more than the guild\'s forges can make in time: {n} bundles, forged by your own hand, within {days} days.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 7, n: [4, 8], reward: { base: 5, perN: 5, regard: 8 },
    posts: '^guild:smiths$', asks: 'smith|nailer',
    beats: [{ id: 'bring', kind: 'hook', title: 'Nails', tasks: [{ type: 'make', label: '{n} bundles of nails of your own forging', match: '^nails$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'guild_farm_tools', title: 'Tools for the harvest', text: '{Giver} {s:wants|want} {n} farm tools (sickles, hoes, spades or shovels), none of them poor, for the villages\' harvest, within {days} days: forged by your own hand.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 10, n: [2, 4], reward: { base: 8, perN: 14, regard: 10 },
    posts: '^guild:smiths$', asks: 'smith|farrier',
    beats: [{ id: 'bring', kind: 'hook', title: 'Farm tools', tasks: [{ type: 'make', label: '{n} sickles, hoes, spades or shovels of your own forging, none poor', match: '^(sickle|hoe|spade|shovel)$', count: 'n', quality: 'common', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    // Jewellery (crafting.md, Jewellery): the smiths' hall keeps the jewellers too.
    id: 'guild_rings', title: 'Rings for a wedding', text: '{Giver} {s:has|have} an order for {n} rings of silver or gold for a great wedding, more than the guild\'s jewellers can make in time: made by your own hand, none of them poor, within {days} days.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 10, n: [2, 4], reward: { base: 10, perN: 30, regard: 10 },
    posts: '^guild:smiths$', asks: 'jeweller|goldsmith|silversmith',
    beats: [{ id: 'bring', kind: 'hook', title: 'Rings', tasks: [{ type: 'make', label: '{n} rings of silver or gold of your own making, none poor', match: '^ring\\|(silver|gold|platinum)$', count: 'n', quality: 'common', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'guild_bandages', title: 'Bandages for the infirmary', text: '{Giver} {s:needs|need} {n} rolls of bandages for the sick and hurt, cut and rolled by your own hand, within {days} days.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 6, n: [4, 8], reward: { base: 4, perN: 3, regard: 8 },
    posts: '^guild:physicians$', asks: 'physician|surgeon|barber|healer',
    beats: [{ id: 'bring', kind: 'hook', title: 'Bandages', tasks: [{ type: 'make', label: '{n} bandages of your own making', match: '^bandages$', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'guild_draughts', title: 'Healing draughts', text: '{Giver} {s:needs|need} {n} healing draughts, to mend or to staunch, for the physicians\' patients, within {days} days: brewed by your own hand, so the guild knows what is in them.',
    baseLevel: 'job', preconditions: [], roles: { giver: GIVER }, start: 'bring', days: 10, n: [2, 3], reward: { base: 10, perN: 20, regard: 12 },
    posts: '^guild:physicians$', asks: 'physician|surgeon|healer',
    beats: [{ id: 'bring', kind: 'hook', title: 'Draughts', tasks: [{ type: 'make', label: '{n} healing draughts (mending or staunching) of your own brewing', match: '^brew\\|(.*\\|)?(mend|staunch)=([2-9]|\\d\\d)(\\||$)', count: 'n', deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'guild_shipment', title: 'The guild\'s crate for {town}', text: '{Giver} {s:sends|send} a crate of the guild\'s wares to the hall of the trade in {town}, {km} km to the {dir}, paid for already. Carry it there within {days} days; the guild pays the carrier.',
    baseLevel: 'job', escalatesTo: 'chapter', escalationChance: 0.35, turns: [{ flag: 'short' }],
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
    baseLevel: 'job', escalatesTo: 'chapter', escalationChance: 0.35, turns: [{ flag: 'inside', needs: ['insider'] }],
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
    id: 'guild_map', title: 'A map of the country about {town}', text: 'The guild has nothing it would put its name to for the country about {town}, {km} km to the {dir}. {Giver} will pay for a map of it, ten kilometres round, true enough to go by, and drawn by whoever walked it. Within {days} days.',
    baseLevel: 'job', preconditions: ['country.town'], start: 'bring', days: 24, reward: { base: 70, perKm: 2, regard: 20 },
    roles: { giver: GIVER, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' } },
    posts: '^(guild:(cartographers|adventurers)|library|university)$', asks: 'cartographer|surveyor|map|scholar',
    beats: [{ id: 'bring', kind: 'hook', title: 'The map', tasks: [{ type: 'make', label: 'A map of your own drawing, of the country about {town}', match: '^map$', count: 1, quality: 'common', chart: { k: 'simple', of: 'town' }, deliverTo: 'giver' }], next: 'paid' }, PAID],
  },
  {
    id: 'guild_survey', title: 'A survey of the country', text: 'The guild would have the country to the {dir} set down truly: {ruin}, {km} km off, and the way on to {town}. {Giver} will pay for both seen and described, within {days} days.',
    baseLevel: 'job', escalatesTo: 'chapter', escalationChance: 0.35, turns: [{ flag: 'beast', needs: ['beast'] }],
    preconditions: ['country.lair', 'country.town'], start: 'go', days: 16, reward: { base: 20, perKm: 2, regard: 10 },
    roles: { giver: GIVER, ruin: { source: 'nearLair', onMissing: 'abort', onInvalidated: 'ignore' }, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' }, beast: { source: 'regionMonster', optional: true, onMissing: 'skip', onInvalidated: 'ignore' } },
    posts: '^guild:(cartographers|adventurers)$', asks: 'cartographer|surveyor|map',
    beats: [
      { id: 'go', kind: 'investigate', title: 'The survey', next: 'report', onComplete: { ifFlag: 'beast', escalate: true, next: 'beast' }, tasks: [{ type: 'explore', role: 'ruin', label: '{ruin} seen' }, { type: 'explore', role: 'town', label: '{town} seen' }] },
      // Quest depth: something lairs in the ruin surveyed.
      { id: 'beast', kind: 'confrontation', title: 'What lairs at {ruin}', needs: ['beast'], fallback: 'report', next: 'report',
        found: 'the signs of a {beast} denning in {ruin}: {beastSigns}. {BeastLore}',
        tasks: [{ type: 'defeat', role: 'beast', waitsAt: 'ruin', near: 'ruin', nearM: 2000, label: 'The {beast} of {ruin} killed, before the survey is safe to publish', count: 1 }] },
      { id: 'report', kind: 'aftermath', title: 'The report', tasks: [{ type: 'talk', role: 'giver', label: 'Describe what you saw to {giver}' }], next: null },
    ],
  },
];
