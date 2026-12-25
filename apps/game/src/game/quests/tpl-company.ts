/**
 * What a companion would ask of the wanderer (docs/design/party.md, P5; game/party/party-cause.ts): quests of their own, asked by
 * nobody else and posted nowhere, once there is trust between them. No pay: what is won is theirs to give.
 */
import type { Template } from './template-types';
import { DONE, GIVER } from './template-types';

const ASKED = { baseLevel: 'job' as const, reward: { base: 0, regard: 20 } };

export const COMPANY_JOBS: Template[] = [
  {
    id: 'co_home', title: '{giver} would see {town} again', text: '"I have people in {town}, {km} km to the {dir}. We parted badly, and it is years now. I would like to stand in that street again before I am old. Only to see it. If the road ever goes that way."',
    ...ASKED, preconditions: ['country.town'], start: 'go',
    roles: { giver: GIVER, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' } },
    beats: [
      { id: 'go', kind: 'hook', title: 'The road to {town}', next: 'after', tasks: [{ type: 'explore', role: 'town', label: 'Bring {giver} to {town}' }] },
      { id: 'after', kind: 'confrontation', title: 'What was found there', next: 'done', tasks: [{ type: 'talk', role: 'giver', label: 'Ask {giver} how it went' }] },
      DONE,
    ],
  },
  {
    id: 'co_letter', title: 'A letter for {town}', text: '"A friend of mine died on the road, before ever I met you. I have carried a letter for the family since, and not had the heart. They are in {town}, {km} km to the {dir}. Would you hand it over? I will stand behind you. I could not say the words."',
    ...ASKED, preconditions: ['country.town'], start: 'carry',
    roles: { giver: GIVER, town: { source: 'nearTown', onMissing: 'abort', onInvalidated: 'ignore' } },
    beats: [
      { id: 'carry', kind: 'hook', title: 'The letter', next: 'tell', tasks: [{ type: 'deliver', role: 'town', label: 'Leave the letter in {town}', item: { def: 'letter', name: 'worn letter for a family in {town}' } }] },
      { id: 'tell', kind: 'confrontation', title: 'Afterwards', next: 'done', tasks: [{ type: 'talk', role: 'giver', label: 'Tell {giver} it is done' }] },
      DONE,
    ],
  },
  {
    id: 'co_keepsake', title: 'What {giver} left at {ruin}', text: '"I was at {ruin} once, {km} km to the {dir}, with others. We ran, and I dropped the one thing my mother gave me. It is a ring. It is worth nothing. I think about it most nights."',
    ...ASKED, preconditions: ['country.lair'], start: 'find',
    roles: { giver: GIVER, ruin: { source: 'nearLair', kinds: '^(cave|ruin|crypt|catacomb|mine|tower|barrow)$', onMissing: 'abort', onInvalidated: 'ignore' } },
    beats: [
      { id: 'find', kind: 'hook', title: 'Back to {ruin}', next: 'done', tasks: [{ type: 'retrieve', role: 'ruin', at: 'ruin', plant: { def: 'ring', name: 'plain ring of {giver}\u2019s' }, deliverTo: 'giver', label: 'Find {giver}\u2019s ring in {ruin}, and give it back' }] },
      DONE,
    ],
  },
  {
    id: 'co_wolves', title: 'What {giver} owes the {preys}', text: '"It was a winter like any other, and the {preys} came down. My brother was nine. I have been afraid of the dark ever since, and I am tired of it. {preyN}. That is all I ask, and I will call it even."',
    ...ASKED, preconditions: ['country.predator'], start: 'hunt',
    roles: { giver: GIVER, prey: { source: 'regionPredator', onMissing: 'abort', onInvalidated: 'ignore' } },
    beats: [
      { id: 'hunt', kind: 'confrontation', title: 'The reckoning', next: 'tell', tasks: [{ type: 'defeat', role: 'prey', count: 'prey', label: '{preyN} killed' }] },
      { id: 'tell', kind: 'aftermath', title: 'Called even', next: null, tasks: [{ type: 'talk', role: 'giver', label: 'Ask {giver} if it is enough' }] },
    ],
  },
  {
    id: 'co_beast', title: 'The {beast} {giver} has hunted', text: '"You will have heard me stop talking when somebody says {beast}. One took my captain, and left me alive, and I have looked for it since. It has been seen again: {den}, {denKm} km to the {denDir}. I would sooner not go alone. I would sooner not go at all, and I am going."',
    ...ASKED, preconditions: ['country.monster'], start: 'hunt',
    roles: {
      giver: GIVER, beast: { source: 'regionMonster', onMissing: 'abort', onInvalidated: 'ignore' },
      den: { source: 'denNear', kinds: '^(cave|ruin|crypt|catacomb|mine|camp|tower|barrow)$', onMissing: 'abort', onInvalidated: 'ignore' },
    },
    beats: [
      { id: 'hunt', kind: 'confrontation', title: 'The {beast}', next: 'tell', tasks: [{ type: 'defeat', role: 'beast', waitsAt: 'den', label: 'The {beast} killed, at {den}', count: 1 }] },
      { id: 'tell', kind: 'aftermath', title: 'After it', next: null, tasks: [{ type: 'talk', role: 'giver', label: 'Speak with {giver}' }] },
    ],
  },
];
