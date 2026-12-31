/**
 * Work for the courts of the fey, given by the lord or lady of a village of theirs (docs/design/fey.md; game/fey/courts.ts, who gives it and
 * what it is worth). As with other masters, those it is done to may be told, and the lord lied to.
 */
import { ask, base, go, lie, noPayOn, tell } from './tpl-service';
import { DONE, GIVER, GIVEN, LATER, type Template } from './template-types';

interface Fetch { id: string; title: string; text: string; thing: string }
const fetch = (x: Fetch): Template => ({
  ...base, id: x.id, title: x.title, text: x.text, preconditions: ['country.lair'], start: 'fetch', reward: { base: 40, regard: 15 },
  roles: { giver: GIVER, ruin: { source: 'nearLair', kinds: '^(tower|ruin|crypt|catacomb|mine|cave)$', onMissing: 'abort', onInvalidated: 'ignore' } },
  beats: [{ id: 'fetch', kind: 'confrontation', title: 'Into {ruin}', tasks: [{ type: 'retrieve', role: 'ruin', at: 'ruin', plant: { def: 'trinket', name: x.thing }, deliverTo: 'giver', label: `Bring the ${x.thing} from {ruin} to {giver}` }], next: 'done' }, DONE],
});

export const FEY_JOBS: Template[] = [
  {
    ...base, id: 'fs_axe', title: 'An axe in {to}', text: 'There is a person in {to}, {toKm} km to the {toDir}, who has been walking among our oaks with a piece of chalk. We are very fond of those oaks. One of them is somebody\'s aunt. See that the chalk washes off.',
    start: 'go', days: 14, reward: { base: 40, regard: 15, noPayOn }, roles: { giver: GIVER, to: GIVEN, cutter: LATER },
    beats: [
      go('to', 'cutter', 'woodcutter|forester|carpenter|charcoal|sawyer|builder|cooper'),
      ask('cutter', 'Chalk', 'Speak to {cutter}, who has marked the oaks', [
        { id: 'talk', label: 'Say what the wood is like with the tops off, and where there is better', check: { skill: 'persuasion', dc: 40 } },
        { id: 'frighten', label: 'Say what happened to the last one', check: { skill: 'intimidation', dc: 35 }, regard: -20 },
        { id: 'take', label: 'Pay for the oaks as they stand. ({cost})', cost: 60, regard: 10 },
        { id: 'warn', label: 'Tell them whose oaks they are, and to go in by daylight with iron on', regard: 20 },
      ], { talk: 'tell', 'talk:fail': 'tell', frighten: 'tell', 'frighten:fail': 'tell', take: 'tell', warn: 'lie' }),
      tell('Tell {giver} about the oaks'), lie('Tell {giver} about the oaks', 'Say that the chalk was only a child, playing'), DONE,
    ],
  },
  {
    ...base, id: 'fs_bell', title: 'The bell of {to}', text: 'They have a new bell in {to}, {toKm} km to the {toDir}. It is iron all through, and they ring it at dusk, when we are just getting up. It goes through us like a tooth. Dusk is a great many hours before anyone needs waking. Do ask them.',
    start: 'go', days: 14, reward: { base: 40, regard: 15, noPayOn }, roles: { giver: GIVER, to: GIVEN, ringer: LATER },
    beats: [
      go('to', 'ringer', 'priest|monk|sexton|bell|reeve|innkeeper'),
      ask('ringer', 'The dusk bell', 'Speak to {ringer}, who has the ringing of it', [
        { id: 'talk', label: 'Say that nobody in {to} can hear themselves pray', check: { skill: 'persuasion', dc: 40 } },
        { id: 'take', label: 'Give something toward a bronze one. ({cost})', cost: 70, regard: 15 },
        { id: 'warn', label: 'Tell them who minds the bell, and to ring it twice', regard: 20 },
      ], { talk: 'tell', 'talk:fail': 'tell', take: 'tell', warn: 'lie' }),
      tell('Tell {giver} about the bell'), lie('Tell {giver} about the bell', 'Say that it has a crack in it, and will not last the year'), DONE,
    ],
  },
  fetch({ id: 'fs_cup', title: 'A cup at {ruin}', text: 'We lent somebody a cup, for a wedding. The people are dead and so is the house: {ruin}, {km} km to the {dir}. It was a loan. We have been very patient. Would you see if they have finished with it?', thing: 'cup that is never quite empty' }),
  {
    ...base, id: 'fu_name', title: 'A name out of {to}', text: 'There is somebody in {to}, {toKm} km to the {toDir}, who comes and shouts at my river. Every evening! I should like to be able to shout back. I need their name for it: the one their mother used. Do not tell them what it is for.',
    start: 'go', days: 14, reward: { base: 45, regard: 15, noPayOn }, roles: { giver: GIVER, to: GIVEN, shouter: LATER },
    beats: [
      go('to', 'shouter', 'fisher|boatman|ferryman|miller|washer|farmer|shepherd|labourer'),
      ask('shouter', 'What your mother called you', 'Speak to {shouter}, who shouts at the river', [
        { id: 'talk', label: 'Get them on to when they were small', check: { skill: 'persuasion', dc: 40 }, regard: -5 },
        { id: 'mislead', label: 'Say you are writing down the names of the parish', check: { skill: 'deception', dc: 40 }, regard: -10 },
        { id: 'warn', label: 'Tell them who is listening in the river, and to give no one that name', regard: 25 },
      ], { talk: 'tell', 'talk:fail': 'tell', mislead: 'tell', 'mislead:fail': 'tell', warn: 'lie' }),
      tell('Bring {giver} the name'), lie('Bring {giver} the name', 'Give the name of a horse'), DONE,
    ],
  },
  {
    ...base, id: 'fu_prank', title: 'A present for {to}', text: 'Somebody in {to}, {toKm} km to the {toDir}, put salt on a doorstep, and one of ours was on it. So here is a little doll. Find out who sweeps that step, and leave it at the house, where it will be found. It does not do anything. That is what is so good about it: they will wait, and wait.',
    start: 'go', days: 14, reward: { base: 45, regard: 15, noPayOn }, roles: { giver: GIVER, to: GIVEN, mark: LATER },
    beats: [
      go('to', 'mark', 'baker|innkeeper|merchant|cook|widow|farmer|weaver|potter'),
      { id: 'ask', kind: 'confrontation', title: 'The doll', needs: ['mark'], fallback: 'tell', next: 'tell', tasks: [{ type: 'sabotage', role: 'mark', item: { def: 'trinket', name: 'little doll with no face' }, label: 'Leave the doll at {mark}\'s house, unseen' }] },
      tell('Tell {giver} that the doll is there'),
    ],
  },
  fetch({ id: 'fu_cup', title: 'What was left at {ruin}', text: 'I had a tooth of mine in a box, and somebody carried it off to {ruin}, {km} km to the {dir}, to keep me from the place. And it does! It is quite unfair. Do bring it. You may look in the box, if you like. I would not.', thing: 'small box tied shut with hair' }),
];
