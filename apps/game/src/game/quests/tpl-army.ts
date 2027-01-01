/**
 * Orders in a realm's army, and the same work for hire (docs/design/armies.md, stage A4; rules/soldiering.ts, what each is worth;
 * game/war/soldiering.ts, who gives it). As with a great foe's work, an order may be done as told, or otherwise, and a lie told of it.
 * Their words: {realm} whose army it is, {foe} whom it is at war with.
 */
import type { Template } from './template-types';
import { CAPTIVE, DONE, GIVEN, GIVER, LATER, spot } from './template-types';
import { ask, base, go, lie, noPayOn, tell } from './tpl-service';

export const SOLDIER_JOBS: Template[] = [
  {
    ...base, id: 'ar_picket', title: 'The picket at {bar}', text: 'We have {bar} across the way, {barKm} km to the {barDir}, and {foe} would like it gone. Hold it through a night. If they come, they come. If nobody does, come back and say so, and do not sound disappointed.',
    start: 'hold', days: 6, reward: { base: 22, regard: 6, noPayOn }, roles: { giver: GIVER, bar: spot('bar') },
    beats: [
      { id: 'hold', kind: 'confrontation', title: 'The night on picket', tasks: [{ type: 'protect', role: 'bar', spot: 'bar', set: 'bar', allies: 2, foes: [2, 3], waves: 2, hours: 7, between: [19, 3], label: 'Hold {bar} through the night' }], next: 'tell' },
      tell('Report to {giver} that {bar} was held'),
    ],
  },
  {
    ...base, id: 'ar_dispatch', title: 'A dispatch for {to}', text: 'This is for the garrison at {to}, {toKm} km to the {toDir}. If you are stopped by {foe}, eat it. That is not a joke; the last one was quite short.',
    start: 'carry', days: 9, reward: { base: 18, perKm: 1, regard: 6, noPayOn }, roles: { giver: GIVER, to: GIVEN },
    beats: [
      { id: 'carry', kind: 'confrontation', title: 'On the road with it', tasks: [{ type: 'deliver', role: 'to', item: { def: 'letter', name: 'army dispatch for {to}' }, label: 'Carry the dispatch to {to}' }], next: 'tell' },
      tell('Tell {giver} that the dispatch is in {to}'),
    ],
  },
  {
    ...base, id: 'ar_forage', title: 'Grain from {village}', text: 'There are mouths here, and {village} has barns. It is {villageKm} km to the {villageDir}. You will have a paper that says {realm} will pay. {Realm} will, I expect. Come back with carts.',
    start: 'go', days: 8, reward: { base: 20, regard: 6, noPayOn }, roles: { giver: GIVER, village: GIVEN, elder: LATER },
    beats: [
      go('village', 'elder', 'reeve|elder|miller|farmer|priest|innkeeper'),
      ask('elder', 'The paper', 'Speak to {elder}, who answers for {village}', [
        { id: 'fair', label: 'Ask for what they can spare, and say when it will be paid for', check: { skill: 'persuasion', dc: 35 }, regard: 5 },
        { id: 'take', label: 'Read them the paper, and load the carts', check: { skill: 'intimidation', dc: 25 }, regard: -25 },
        { id: 'pay', label: 'Pay for it out of your own purse. ({cost})', cost: 30, regard: 25 },
        { id: 'warn', label: 'Tell them to have it under the floor before the next ones come', regard: 30 },
      ], { fair: 'tell', 'fair:fail': 'tell', take: 'tell', 'take:fail': 'tell', pay: 'tell', warn: 'lie' }),
      tell('Tell {giver} what came from {village}'), lie('Tell {giver} what came from {village}', 'Say that somebody had been there before you'), DONE,
    ],
  },
  {
    ...base, id: 'ar_scout', title: 'What is in {to}', text: 'Somebody has to go and look at {to}. It is {toKm} km to the {toDir}. Count what is on the wall, and find somebody inside who is tired of it. You are a pedlar, or a pilgrim, or whatever you can keep up.',
    start: 'go', days: 9, reward: { base: 32, regard: 8, noPayOn }, roles: { giver: GIVER, to: GIVEN, talker: LATER },
    beats: [
      go('to', 'talker', 'soldier|guard|porter|carter|innkeeper|tapster|baker'),
      ask('talker', 'Somebody who is tired of it', 'Speak to {talker}, in {to}', [
        { id: 'talk', label: 'Ask how things are, and let them say it all', check: { skill: 'persuasion', dc: 40 } },
        { id: 'mislead', label: 'Say you are selling to the garrison, and need to know how many', check: { skill: 'deception', dc: 38 } },
        { id: 'take', label: 'Stand them supper, and as many jugs as it takes. ({cost})', cost: 15 },
        { id: 'warn', label: 'Tell them who is coming, and how many', regard: 30 },
      ], { talk: 'tell', 'talk:fail': 'tell', mislead: 'tell', 'mislead:fail': 'tell', take: 'tell', warn: 'lie' }),
      tell('Tell {giver} what is in {to}'), lie('Tell {giver} what is in {to}', 'Say there are twice as many as there are'), DONE,
    ],
  },
  {
    ...base, id: 'ar_store', title: 'What {foe} eats', text: 'Some of {foe}\'s people have made a dump at {camp}, {campKm} km to the {campDir}. Flour, mostly, and men who did not expect to be looked for. Burn it, or spoil it. An army that has not eaten is only a crowd.',
    start: 'spoil', days: 8, reward: { base: 45, regard: 8, noPayOn }, roles: { giver: GIVER, camp: spot('store') },
    beats: [
      { id: 'spoil', kind: 'confrontation', title: 'At {camp}', tasks: [{ type: 'sabotage', role: 'camp', spot: 'camp', set: 'store', foes: [3, 4], label: 'Spoil or burn what {foe} keeps at {camp}' }], next: 'tell' },
      tell('Report to {giver} that it is done'),
    ],
  },
  {
    ...base, id: 'ar_runaway', title: 'One who went home', text: 'A man of ours was seen in {village}, {villageKm} km to the {villageDir}, in his own clothes. It is harvest, and he has a mother. They all have mothers. Bring him back, or bring back a reason.',
    start: 'go', days: 8, reward: { base: 28, regard: 8, noPayOn }, roles: { giver: GIVER, village: GIVEN, man: LATER },
    beats: [
      go('village', 'man', 'labourer|farmer|shepherd|carter|miller'),
      ask('man', 'In his own clothes', 'Speak to {man}, in {village}', [
        { id: 'talk', label: 'Say what it costs to come back, and what it costs not to', check: { skill: 'persuasion', dc: 38 } },
        { id: 'frighten', label: 'Say you have a rope with you', check: { skill: 'intimidation', dc: 32 }, regard: -25 },
        { id: 'warn', label: 'Say you did not find him, and that he should see to it that the next one does not', regard: 40 },
      ], { talk: 'tell', 'talk:fail': 'tell', frighten: 'tell', 'frighten:fail': 'tell', warn: 'lie' }),
      tell('Tell {giver} about the man at {village}'), lie('Tell {giver} about the man at {village}', 'Say that he was never there'), DONE,
    ],
  },
  {
    ...base, id: 'ar_convoy', title: 'The wagons at {wagon}', text: 'They have stopped for the day at {wagon}, {wagonKm} km to the {wagonDir}, and {foe} knows it as well as we do. Get there, and stay by them until they are fit to move.',
    start: 'hold', days: 3, reward: { base: 0, regard: 3 }, roles: { giver: GIVER, wagon: spot('wagon') },
    beats: [
      { id: 'hold', kind: 'confrontation', title: 'By the wagons', tasks: [{ type: 'protect', role: 'wagon', spot: 'wagon', set: 'wagon', keeper: 'carter', allies: 3, foes: [3, 4], waves: 2, hours: 4, label: 'Keep the wagons at {wagon} until they can move' }], next: 'done' }, DONE,
    ],
  },
  {
    ...base, id: 'ar_rescue', title: 'Taken on the road', text: 'One of our own was taken, {captive}, and {foe}\'s people have them at {camp}, {campKm} km to the {campDir}, till somebody decides what they are worth. I have decided. Go and get them.',
    start: 'free', days: 6, reward: { base: 60, regard: 12, noPayOn }, roles: { giver: GIVER, camp: spot('camp'), captive: CAPTIVE },
    beats: [
      { id: 'free', kind: 'confrontation', title: 'At {camp}', tasks: [{ type: 'rescue', role: 'captive', spot: 'camp', set: 'camp', held: 'bound', foes: [3, 4], label: 'Free {captive} at {camp}' }], next: 'tell' },
      tell('Tell {giver} that {captive} is free'),
    ],
  },
];
