/**
 * Work for a great foe, given by his captains and himself to one who serves him (docs/design/great-foes.md, Serving a great foe;
 * rules/service.ts, what each is worth; game/story/service.ts, who gives it). No order has only one way to do it: a village may be
 * warned, or a tithe come in short, and a lie told of it after. Their words: {by} what he is called, {he}, {his}, {him}, {foeTown} the town
 * he is upon.
 */
import type { BeatSpec, RoleSpec, TaskSpec, Template } from './template-types';
import { DONE, GIVER, LATER, spot } from './template-types';

const GIVEN: RoleSpec = { source: 'given', onMissing: 'abort', onInvalidated: 'ignore' };
const tell = (label: string): BeatSpec => ({ id: 'tell', kind: 'aftermath', title: 'Back at the fire', tasks: [{ type: 'talk', role: 'giver', label }], next: null });
/** What was not done as told, and the telling of it. */
const lie = (label: string, say: string): BeatSpec => ({
  id: 'lie', kind: 'complication', title: 'What to say of it', next: 'done', branches: { lie: 'done', 'lie:fail': 'done', own: 'done' },
  tasks: [{ type: 'talk', role: 'giver', label, options: [{ id: 'lie', label: say, check: { skill: 'deception', dc: 40 } }, { id: 'own', label: 'Say what you did, and why' }] }],
});
/** What the work brought in, all of it handed over or not. */
const count = (label: string, all: string, gain: number): BeatSpec => ({
  id: 'tell', kind: 'complication', title: 'The count', next: 'done', branches: { all: 'done', skim: 'done', 'skim:fail': 'done' },
  tasks: [{ type: 'talk', role: 'giver', label, options: [{ id: 'all', label: all }, { id: 'skim', label: 'Hand it over, but for a little you have kept back', check: { skill: 'deception', dc: 40 }, gain }] }],
});
const go = (role: string, binds: string, trades: string): BeatSpec => ({ id: 'go', kind: 'hook', title: `The way to {${role}}`, tasks: [{ type: 'explore', role, label: `{${role}} seen`, binds: { role: binds, trades } }], next: 'ask' });
const ask = (role: string, title: string, label: string, options: NonNullable<TaskSpec['options']>, branches: Record<string, string>): BeatSpec => ({
  id: 'ask', kind: 'confrontation', title, needs: [role], fallback: 'tell', next: 'tell', branches, tasks: [{ type: 'talk', role, label, options }],
});
const base = { baseLevel: 'job' as const, preconditions: ['country.land'] as Template['preconditions'] };
const noPayOn = ['lie:fail', 'own', 'skim:fail', 'take:fail', 'frighten:fail', 'mislead:fail', 'talk:fail'];

export const SERVICE_JOBS: Template[] = [
  {
    ...base, id: 'sv_toll', title: 'The toll at {bar}', text: 'There is {bar} across the road, {barKm} km to the {barDir}. It is ours. Some others have looked at it, and thought it might be theirs. Keep it through a night, take what the carts owe, and bring me the count.',
    start: 'hold', days: 6, reward: { base: 40, regard: 8, noPayOn }, roles: { giver: GIVER, bar: spot('bar') },
    beats: [
      { id: 'hold', kind: 'confrontation', title: 'The night at the toll', tasks: [{ type: 'protect', role: 'bar', spot: 'bar', set: 'bar', allies: 2, foes: [2, 3], waves: 2, hours: 7, between: [19, 3], label: 'Keep {bar} through the night' }], next: 'tell' },
      count('Bring {giver} the toll', 'Hand over all of it', 28), DONE,
    ],
  },
  {
    ...base, id: 'sv_letter', title: 'A letter to {to}', text: 'This goes to {to}, {toKm} km to the {toDir}. Leave it with anyone who keeps a counter there: it will find who it is for. If the watch find it on you, I have never seen you.',
    start: 'carry', days: 10, reward: { base: 25, perKm: 1, regard: 8, noPayOn }, roles: { giver: GIVER, to: GIVEN },
    beats: [
      { id: 'carry', kind: 'confrontation', title: 'Through the lines', tasks: [{ type: 'deliver', role: 'to', item: { def: 'letter', name: 'letter with no name on it', contraband: true }, label: 'Bring the letter to {to}, unseen by the watch' }], next: 'tell' },
      tell('Tell {giver} that the letter is in {to}'),
    ],
  },
  {
    ...base, id: 'sv_tithe', title: 'What {village} owes', text: '{Village} is under our protection, {villageKm} km to the {villageDir}, and it is behind with it. Go and find whoever speaks for them. Come back with what is owed. How you ask is up to you.',
    start: 'go', days: 9, reward: { base: 50, regard: 10, noPayOn }, roles: { giver: GIVER, village: GIVEN, elder: LATER },
    beats: [
      go('village', 'elder', 'reeve|elder|miller|farmer|priest|innkeeper'),
      ask('elder', 'The tithe', 'Speak to {elder}, who answers for {village}', [
        { id: 'take', label: 'Take all of it', check: { skill: 'intimidation', dc: 35 }, regard: -30 },
        { id: 'short', label: 'Take half, and say that was all there was', regard: -5 },
        { id: 'warn', label: 'Take nothing, and tell them to have the grain under the floor by morning', regard: 25 },
      ], { take: 'tell', 'take:fail': 'tell', short: 'lie', warn: 'lie' }),
      tell('Tell {giver} how it went at {village}'), lie('Tell {giver} how it went at {village}', 'Say they had no more than that, and you looked'), DONE,
    ],
  },
  {
    ...base, id: 'sv_store', title: 'Those who will not pay', text: 'There are some others in the trade at {camp}, {campKm} km to the {campDir}, and they have not asked {by}. They live off what they keep there. Burn it, or spoil it, and they will come to us or go away.',
    start: 'spoil', days: 9, reward: { base: 60, regard: 10, noPayOn }, roles: { giver: GIVER, camp: spot('store') },
    beats: [
      { id: 'spoil', kind: 'confrontation', title: 'At {camp}', tasks: [{ type: 'sabotage', role: 'camp', spot: 'camp', set: 'store', foes: [3, 4], label: 'Spoil or burn what they keep at {camp}' }], next: 'tell' },
      count('Tell {giver} that it is done', 'Hand over the silver you found there', 35), DONE,
    ],
  },
  {
    ...base, id: 'sv_talker', title: 'Who is talking in {village}', text: 'Somebody in {village} counts our men and tells {foeTown}. It is {villageKm} km to the {villageDir}. Find them, and see that they stop. {By} does not want to hear how.',
    start: 'go', days: 9, reward: { base: 60, regard: 10, noPayOn }, roles: { giver: GIVER, village: GIVEN, talker: LATER },
    beats: [
      go('village', 'talker', 'pedlar|peddler|carter|shepherd|priest|innkeeper'),
      ask('talker', 'The one who counts', 'Speak to {talker}, who is always at the edge of the road', [
        { id: 'frighten', label: 'Say what happens to those who count', check: { skill: 'intimidation', dc: 40 }, regard: -30 },
        { id: 'take', label: 'Pay them to count wrong. ({cost})', cost: 25 },
        { id: 'warn', label: 'Tell them they are known, and to be gone by morning', regard: 25 },
      ], { frighten: 'tell', 'frighten:fail': 'tell', take: 'tell', warn: 'lie' }),
      tell('Tell {giver} that nobody is counting'), lie('Tell {giver} what you found at {village}', 'Say there was nobody, and never had been'), DONE,
    ],
  },
  {
    ...base, id: 'sv_hunter', title: 'One who asks about {by}', text: 'Somebody is in {to}, {toKm} km to the {toDir}, asking where {by} sleeps. They have a good sword and have paid for their own supper. See that they lose interest. A dead one brings three more, so think of something.',
    start: 'go', days: 7, reward: { base: 80, regard: 10, noPayOn }, roles: { giver: GIVER, to: GIVEN, hunter: LATER },
    beats: [
      go('to', 'hunter', 'soldier|mercenary|hunter|adventurer|guard|sailor'),
      ask('hunter', 'A good sword', 'Speak to {hunter}, who has been asking about {by}', [
        { id: 'mislead', label: 'Tell them where he sleeps, and get every part of it wrong', check: { skill: 'deception', dc: 45 } },
        { id: 'take', label: 'Buy them off. ({cost})', cost: 60 },
        { id: 'warn', label: 'Tell them where he sleeps, and get all of it right', regard: 15 },
      ], { mislead: 'tell', 'mislead:fail': 'tell', take: 'tell', warn: 'lie' }),
      tell('Tell {giver} that they have lost interest'), lie('Tell {giver} how it went in {to}', 'Say they left by the other road, and are nobody\'s trouble now'), DONE,
    ],
  },
  {
    ...base, id: 'sv_gate', title: 'The gate of {to}', text: '{By} would sooner walk into {to} than climb into it. Somebody there has the keys of a gate, and a night when nobody is with them. Find them. When we come, it should be open.',
    start: 'go', days: 8, reward: { base: 200, regard: 20, noPayOn }, roles: { giver: GIVER, to: GIVEN, warden: LATER },
    beats: [
      go('to', 'warden', 'gatekeeper|porter|guard|watch|soldier'),
      ask('warden', 'The keys', 'Speak to {warden}, who has the keys of the north gate', [
        { id: 'take', label: 'Buy the hour before dawn. ({cost})', cost: 120 },
        { id: 'talk', label: 'Say how it went for towns that shut theirs', check: { skill: 'persuasion', dc: 50 } },
        { id: 'warn', label: 'Tell them which night, and to have every spear in {to} behind that gate', regard: 40 },
      ], { take: 'tell', talk: 'tell', 'talk:fail': 'tell', warn: 'lie' }),
      tell('Tell {giver} how it stands with the gate'), lie('Tell {giver} how it stands with the gate', 'Say that it will be open'), DONE,
    ],
  },
];

/** The words of a job: its title and what is asked; then, where someone is spoken to, the task, and what may be done (as told, for coin, or the other way); and what is said of it after. */
interface Asked { title: string; text: string; beat: string; task: string; does: string; pays?: string; warns: string; back: string; lies: string }
interface MasterWords { terms: Asked; seeker: Asked; town: Asked; bones: { title: string; text: string; thing: string } }
/**
 * Work for whoever is behind a cataclysm (game/story/masters.ts; rules/cataclysm-masters.ts, `MASTER_WORK`): the same four for each, in his own
 * words. As with a warlord's, those it is done to may be told, and he may be lied to.
 */
const masterJobs = (p: string, w: MasterWords): Template[] => {
  const spoken = (id: keyof MasterWords, x: Asked, who: string, trades: string, days: number, pay: number, skill: string, dc: number): Template => ({
    ...base, id: `${p}_${id}`, title: x.title, text: x.text, start: 'go', days, reward: { base: pay, regard: 10, noPayOn }, roles: { giver: GIVER, to: GIVEN, [who]: LATER },
    beats: [
      go('to', who, trades),
      ask(who, x.beat, x.task, [
        { id: 'talk', label: x.does, check: { skill, dc }, regard: -20 },
        ...(x.pays ? [{ id: 'take', label: `${x.pays} ({cost})`, cost: 60 }] : []),
        { id: 'warn', label: x.warns, regard: 35 },
      ], { talk: 'tell', 'talk:fail': 'tell', ...(x.pays ? { take: 'tell' } : {}), warn: 'lie' }),
      tell(x.back), lie(x.back, x.lies), DONE,
    ],
  });
  return [
    spoken('terms', w.terms, 'elder', 'reeve|mayor|councillor|steward|captain|innkeeper|priest', 14, 70, 'persuasion', 40),
    spoken('seeker', w.seeker, 'seeker', 'scholar|scribe|priest|monk|physician|teacher', 12, 80, 'intimidation', 40),
    spoken('town', w.town, 'warden', 'gatekeeper|porter|guard|watch|soldier', 14, 220, 'persuasion', 45),
    {
      ...base, id: `${p}_bones`, title: w.bones.title, text: w.bones.text, preconditions: ['country.lair'], start: 'fetch', reward: { base: 110, regard: 15 },
      roles: { giver: GIVER, ruin: { source: 'nearLair', kinds: '^(tower|ruin|crypt|catacomb|mine|cave)$', onMissing: 'abort', onInvalidated: 'ignore' } },
      beats: [{ id: 'fetch', kind: 'confrontation', title: 'Into {ruin}', tasks: [{ type: 'retrieve', role: 'ruin', at: 'ruin', plant: { def: 'trinket', name: w.bones.thing }, deliverTo: 'giver', label: `Bring the ${w.bones.thing} from {ruin} to {giver}` }], next: 'done' }, DONE],
    },
  ];
};

export const MASTER_JOBS: Template[] = [
  // The king of the dead.
  ...masterJobs('lk', {
    terms: {
      title: 'Terms for {to}', text: 'He has written to {to}, {toKm} km to the {toDir}. They may keep their houses, their names and their market day. Somebody warm has to read it to them, or they do not listen to the end.',
      beat: 'The terms', task: 'Read the king\'s letter to {elder}, who can answer for {to}', does: 'Read it to the end, and tell them it is a fair offer', warns: 'Burn it in front of them, and tell them to bar the gates and burn their dead',
      back: 'Tell {giver} what {to} said', lies: 'Say they are thinking about it',
    },
    bones: { title: 'A crown out of {ruin}', text: 'He had a crown, the first time. It went into the ground with somebody else, at {ruin}, {km} km to the {dir}. He would like it back. He says it was never comfortable, but one gets used to a thing.', thing: 'old iron crown' },
    seeker: {
      title: 'Somebody reading in {to}', text: 'There is somebody in {to}, {toKm} km to the {toDir}, who has asked three libraries the same question about a lamp. He would like them to stop reading. He does not want them hurt. He says he has enough scholars.',
      beat: 'A question about a lamp', task: 'Speak to {seeker}, who has been asking', does: 'Tell them who else has read it, and where they are now', pays: 'Buy the book from under them.', warns: 'Tell them that they are right about the lamp, and to write to everyone',
      back: 'Tell {giver} how it went in {to}', lies: 'Say there was only a man who collects lamps',
    },
    town: {
      title: 'The gates of {to}', text: 'It is time for {to}, {toKm} km to the {toDir}. He would rather that nobody was hurt: they are all going to be useful. Somebody there has the keys, and goes home to an empty house. Speak to them. He can do something about the house.',
      beat: 'An empty house', task: 'Speak to {warden}, who has the keys of {to}', does: 'Say that she could be there when he gets home', warns: 'Tell him what would be in the house, and to keep the gates shut whoever knocks',
      back: 'Tell {giver} how it stands with {to}', lies: 'Say that the gates will be opened',
    },
  }),
  // The voice of the sleeper.
  ...masterJobs('gd', {
    terms: {
      title: 'A song for {to}', text: 'They are sleeping so badly in {to}, {toKm} km to the {toDir}, all alone, each in their own head. Go and hum it to somebody whom people listen to. Only the once. It does the rest by itself.',
      beat: 'The tune', task: 'Hum it to {elder}, whom people in {to} listen to', does: 'Hum it, and say how well you sleep', warns: 'Sing them something else, very loudly, and tell them what the tune is for',
      back: 'Tell {giver} how they liked it in {to}', lies: 'Say that you caught two of them at it in the street',
    },
    bones: { title: 'The one who would not face the wall', text: 'There is a little stone person at {ruin}, {km} km to the {dir}. They turned it to the wall when they left, and it has been trying to turn round ever since. Bring it here. It will be glad of the company. Put a cloth over it if you mean to sleep.', thing: 'little stone sleeper' },
    seeker: {
      title: 'Somebody awake in {to}', text: 'There is somebody in {to}, {toKm} km to the {toDir}, collecting nursery songs. Very old ones. They go from door to door with a pencil. It is keeping people up. We would so like them to rest.',
      beat: 'A book of nursery songs', task: 'Speak to {seeker}, who has been asking for songs', does: 'Stand too close, and hum, till they put the pencil down', pays: 'Buy the book, for a child you say you have.', warns: 'Sing them the one your own mother sang, and tell them which hill to try it on',
      back: 'Tell {giver} how it went in {to}', lies: 'Say they have run out of pencil',
    },
    town: {
      title: 'A walk for {to}', text: 'They are ready in {to}, {toKm} km to the {toDir}. Every one of them has got as far as the door. But there is a gate, and it is shut at night, and they stand there, poor things, with their faces against it. Somebody has the key. They must be so tired.',
      beat: 'Somebody very tired', task: 'Speak to {warden}, who has the keys of {to}', does: 'Say that they could leave it on the latch, for one night, and sleep', warns: 'Tell them who is at the gate, every night, and why, and to throw the key down the well',
      back: 'Tell {giver} how it stands with {to}', lies: 'Say that it will be on the latch',
    },
  }),
];
