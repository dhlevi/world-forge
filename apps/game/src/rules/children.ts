/**
 * Children (docs/design/heirs.md; game/home/children.ts): how they come, who minds them, how they are brought up, and what they ask. Numbers and words;
 * proposed numbers, to tune in play. What a grown child can do comes of `learn`, and what they hold to of `v` (rules/values.ts).
 */
import type { Value } from './values';

export const YEAR_D = 365;
// ---- How they come ------------------------------------------------------------------------------------------------
/** What the two of them have settled on; and the chance of it in a night together. */
export type Wish = 'hoped' | 'open' | 'careful';
export const NIGHT: Record<Wish, number> = { hoped: 0.03, open: 0.006, careful: 0.0008 };
/** An evening in together counts for a night and more. A draught, by its strength (to a point), and for how many days to each of strength. */
export const EVENING = 1.5, DRAUGHT = { quicken: 1.2, barren: 0.05, days: 10, most: 4 };
export const MOTHER: [number, number] = [18, 46], FATHER: [number, number] = [18, 75];
/** Past thirty-five it is less likely, and then a good deal less. */
export const byAge = (age: number): number => (age < 35 ? 1 : age < 40 ? 0.6 : 0.25);
export const DUE_D = 270, TOLD_D = 45, SHOWS_D = 150, TWINS = 0.012, AGAIN_D = 120;
/** How much one wants a child (0 to 1), and how much is enough to say yes. */
export const WANTS = 0.35, ASK_AGAIN_D = 30;
/** What a temple is given for one of those in its care; and how old the wanderer must be. */
export const ADOPT = { gift: 30, from: 21, ages: [1, 11] as [number, number], most: 3 };
export const MOST = 8;

// ---- Who minds them ---------------------------------------------------------------------------------------------------
export type How = 'spouse' | 'self' | 'kin' | 'nurse' | 'given' | 'away' | 'trade' | 'grown';
/** Under this, somebody has to. */
export const MINDED = 12;
export const NURSE = 45, KIN_LIVING = 0.8, KIN_STRAIN = 60, LEFT_D = 2;
/** Days a child can be away from the wanderer before it tells on them; what it costs each day; and how little they can come to think. */
export const MISSES = { after: 20, day: 0.15, floor: { spouse: 20, self: 20, kin: 12, nurse: 8, given: 0, away: 5, trade: 25, grown: 25 } as Record<How, number> };
export const BOND = { born: 30, unseen: 12, adopted: 15, hour: 4, teach: 1.5, home: 0.12, given: -60, fetched: 10 };
export const bondWord = (v: number, n: string): string => (v >= 75 ? `${n} would follow you off a roof.` : v >= 50 ? `${n} tells you things, and waits to see what you do.` : v >= 28 ? `${n} is pleased when you come home, and then goes back to what it was.` : v >= 12 ? `${n} is polite to you.` : `${n} looks at you as at a picture of somebody.`);
/** Given up: each year, the chance that it goes hard with them, and that they run away; and, from this age, that they come to find out who you were. */
export const LOT = { hard: 0.14, ran: 0.07, back: 14, comes: 0.02 };
export const PAID_OFF = 100;

// ---- How they are brought up --------------------------------------------------------------------------------------------
type Learn = Record<string, number>;
type Holds = Partial<Record<Value, number>>;
export interface Way { id: string; label: string; v?: Holds; learn?: Learn; bond?: number; cost?: number; /** Away from home for it. */ trade?: string; said: string }
export interface Step { age: number; ask: (n: string) => string; ways: Way[] }
/** Left so long (days), whoever minds them decides. */
export const DECIDES_D = 60;
export const STEPS: Step[] = [
  { age: 3, ask: (n) => `${n} will not go to sleep without being told something.`, ways: [
    { id: 'saints', label: 'The gods, and what they do to people', v: { faith: 15, law: 5 }, learn: { theology: 3 }, said: 'There are a great many questions about the smiting.' },
    { id: 'heroes', label: 'Heroes, and how they died', v: { glory: 15, loyalty: 5 }, learn: { storytelling: 3 }, said: 'A broom has been killed twice since morning.' },
    { id: 'true', label: 'What happened today, and nothing added', v: { honesty: 15 }, learn: { stewardship: 2 }, bond: 3, said: 'It is a short story about a fence. It is asked for again.' },
    { id: 'foxes', label: 'The fox who got away with it', v: { honesty: -12, law: -8, gain: 6 }, learn: { deception: 3 }, said: 'You are asked where the fox lives now.' },
  ] },
  { age: 6, ask: (n) => `${n} is old enough to be taught something, and has begun to teach it to the hens.`, ways: [
    { id: 'temple', label: 'The temple school', cost: 60, v: { faith: 12, law: 10 }, learn: { theology: 10, history: 6, law: 4 }, said: 'They come home able to read, and to tell you what is wrong with the way you say grace.' },
    { id: 'dame', label: 'Letters, from an old woman who has some', cost: 30, v: { honesty: 5 }, learn: { history: 6, stewardship: 6, trading: 4 }, said: 'The letter B is brought home, and shown to everybody.' },
    { id: 'yard', label: 'The work of the house and the yard', v: { loyalty: 8, gain: 3 }, learn: { agriculture: 8, cooking: 5, animals: 6 }, bond: 3, said: 'The work takes twice as long now, with the help.' },
    { id: 'wild', label: 'Nothing. Let them run about', v: { law: -8, glory: 5 }, learn: { athletics: 7, survival: 6, climbing: 6, tracking: 4 }, said: 'They come home at dusk with one shoe. It is not one of theirs.' },
  ] },
  { age: 9, ask: (n) => `${n} has hit another child, who had it coming, or had not. There are two accounts.`, ways: [
    { id: 'sorry', label: 'Have them go and say that they are sorry', v: { mercy: 14, honesty: 5 }, said: 'It is said. It is said to the gatepost, but the other child was behind it.' },
    { id: 'pay', label: 'Have them work off what it cost', v: { law: 14, gain: 4 }, learn: { stewardship: 3 }, said: 'They keep a tally on the wall. It is very fair, and very bitter.' },
    { id: 'again', label: 'Show them how to do it properly', v: { glory: 12, mercy: -12 }, learn: { unarmed: 8, dodge: 5 }, bond: 4, said: 'Thumb outside. They nod, like somebody being told where the treasure is.' },
    { id: 'asks', label: 'Ask them what happened, and listen', v: { honesty: 12, mercy: 5 }, bond: 8, said: 'It takes an hour. There was a frog in it, and it was about the frog.' },
  ] },
  { age: 13, ask: (n) => `${n} is thirteen, and it is time to think of what they are to do. They have thought of it already. It was pirates.`, ways: [
    { id: 'land', label: 'Keep them at home, on the land', v: { loyalty: 8, glory: -6 }, learn: { agriculture: 16, animals: 12, carpentry: 8 }, bond: 5, said: 'They say that it is all right. They go and look at the road for a while.' },
    { id: 'craft', label: 'Put them to a smith', cost: 120, trade: 'a smith', v: { gain: 6, honesty: 4 }, learn: { smithing: 20, weaponsmith: 6, trading: 5 }, said: 'They leave with a bag and an apron. The apron comes down to the ground.' },
    { id: 'trade', label: 'Put them to a merchant', cost: 150, trade: 'a merchant', v: { gain: 15, honesty: -4 }, learn: { trading: 20, stewardship: 12, persuasion: 10 }, said: 'They shake your hand, and you find that you have agreed to send socks.' },
    { id: 'arms', label: 'Put them to a master of arms', cost: 150, trade: 'a master of arms', v: { glory: 15, loyalty: 6 }, learn: { longblades: 18, shield: 12, dodge: 10, athletics: 10, riding: 6 }, said: 'They do not look back at the gate. You see them decide not to.' },
    { id: 'school', label: 'Send them to be a scholar', cost: 200, trade: 'a house of scholars', v: { honesty: 6, glory: -4 }, learn: { history: 18, law: 12, medicine: 12, alchemy: 8 }, said: 'They take all your candles.' },
    { id: 'faith', label: 'Give them to the temple', trade: 'the temple', v: { faith: 20, mercy: 8 }, learn: { theology: 22, medicine: 8, music: 6 }, said: 'They look very clean. It does not seem to be anything to do with them.' },
    { id: 'hunt', label: 'Send them out with a hunter', trade: 'a hunter', v: { law: -5 }, learn: { archery: 16, tracking: 16, survival: 14, trapping: 10 }, said: 'They are gone before it is light. There is a rabbit on the step on the fourth day, with nobody near it.' },
  ] },
];
/** At eighteen they are grown. */
export const GROWN = 18;
export const LEARN_MOST = 45;
/** What one of the skills that can be taught at home gives in an afternoon: from this age, by how good the wanderer is at it. */
export const TEACH = { from: 6, skill: 20, hours: 3, gives: (level: number): number => 0.4 + level / 120 };

// ---- What they ask --------------------------------------------------------------------------------------------------------
export interface Ask { id: string; ages: [number, number]; text: string; says: { id: string; label: string; v?: Holds; learn?: Learn; bond?: number; said: string }[] }
/** The chance of one in a day at home with them. */
export const ASKS_DAY = 0.09;
export const ASKS: Ask[] = [
  { id: 'dog', ages: [4, 11], text: '{n} has found a dog. It is not clear which of them is the wetter.', says: [
    { id: 'keep', label: 'It can stay', v: { mercy: 8 }, bond: 6, said: 'The dog is called Gerald. It was not discussed.' }, { id: 'owner', label: 'It is somebody\'s. Find out whose', v: { law: 6, honesty: 6 }, bond: -1, said: 'It takes three days to find the man. He says that they can keep it.' },
    { id: 'no', label: 'No', v: { mercy: -5 }, bond: -5, said: 'The dog goes. {n} says nothing about it, at supper, for a week.' } ] },
  { id: 'egg', ages: [4, 9], text: '{n} has an egg. It is next door\'s egg. It is explained to you that the hen gave it to them.', says: [
    { id: 'back', label: 'Walk back with them and return it', v: { honesty: 10, law: 5 }, said: 'The neighbour says thank you, and gives {n} the egg.' }, { id: 'eat', label: 'Eat the egg', v: { honesty: -8, gain: 5 }, bond: 4, said: 'It is a very good egg. You are both quiet about how good it is.' },
    { id: 'hen', label: 'Ask to hear the hen\'s side of it', learn: { persuasion: 2 }, bond: 5, said: 'The hen\'s side of it is quite convincing.' } ] },
  { id: 'blood', ages: [6, 15], text: '{n} has been looking at what you carry at your belt. "Have you ever killed anybody?"', says: [
    { id: 'yes', label: 'Yes. It was not like the stories', v: { mercy: 10, honesty: 8, glory: -5 }, bond: 4, said: '{n} thinks about that. "Were they sorry?" says {n}. You do not know which of you is meant.' },
    { id: 'proud', label: 'Yes, and I will tell you how', v: { glory: 12, mercy: -8 }, learn: { longblades: 2 }, bond: 4, said: 'You tell it well. You tell it rather better than it was.' }, { id: 'lie', label: 'No', v: { honesty: -6 }, bond: -3, said: '"All right," says {n}, in exactly the voice that you use.' } ] },
  { id: 'dead', ages: [5, 12], text: '{n} wants to know where people go when they are dead.', says: [
    { id: 'gods', label: 'To the gods', v: { faith: 10 }, learn: { theology: 1 }, said: '"All of them?" says {n}. "It must be very full."' }, { id: 'idk', label: 'I do not know', v: { honesty: 8 }, bond: 5, said: '{n} seems relieved. It is the first thing that anybody has said about it that sounded true.' },
    { id: 'ground', label: 'Into the ground. It is good for the beans', v: { faith: -10, honesty: 3 }, learn: { agriculture: 1 }, said: '{n} will not eat the beans.' } ] },
  { id: 'poor', ages: [6, 14], text: 'There was a beggar at the gate. {n} has given him your other boots.', says: [
    { id: 'good', label: 'Good', v: { mercy: 10, gain: -6 }, bond: 5, said: 'You see the man some days later. They fit him better.' }, { id: 'ask', label: 'Ask first, next time', v: { law: 5, mercy: 3 }, said: '"You would have said no," says {n}. It is not an accusation. It is only bookkeeping.' },
    { id: 'get', label: 'Go and get them back', v: { mercy: -8, gain: 8 }, bond: -6, said: 'They are got back. They are never quite comfortable again.' } ] },
  { id: 'work', ages: [7, 14], text: '{n} would like to know why they have to do the work, when you go away and do none of it.', says: [
    { id: 'tell', label: 'Tell them what you do, all day, on the road', v: { honesty: 6, glory: 4 }, bond: 6, said: '"So you walk," says {n}. "And then you are tired. And then it rains." You had thought that there was more to it.' },
    { id: 'because', label: 'Because I say so', v: { law: 6 }, bond: -4, said: 'The work is done. It is done at you.' }, { id: 'pay', label: 'Pay them for it', v: { gain: 10 }, learn: { trading: 2 }, said: 'By evening there is a list of charges. One of them is for waiting.' } ] },
  { id: 'night', ages: [3, 8], text: '{n} is standing by your bed. There is something in the dark. It has been described to you, with its arms out.', says: [
    { id: 'look', label: 'Go and look for it, with a lamp', bond: 7, v: { loyalty: 5 }, said: 'You look in the chest, and behind the door. It has gone. {n} says that it heard you coming.' }, { id: 'bed', label: 'There is nothing there. Go to bed', v: { glory: 3 }, bond: -2, said: 'There are footsteps, and a long silence, and then more footsteps.' },
    { id: 'in', label: 'Move over', bond: 8, v: { mercy: 3 }, said: 'They take up the whole of the bed. You had not known that they had so many knees.' } ] },
  { id: 'secret', ages: [9, 17], text: '{n} tells you that they know something about the neighbour\'s son, and that they promised not to say what.', says: [
    { id: 'keep', label: 'Then do not say it', v: { loyalty: 12 }, bond: 4, said: '{n} looks at you with surprise, and some respect. You find out what it was in the spring. It was a badger.' }, { id: 'tell', label: 'Tell me', v: { loyalty: -8, law: 5 }, bond: -3, said: 'You are told. You wish that you had not been. It was a badger.' } ] },
  { id: 'leave', ages: [5, 16], text: '{n} has hidden one of your boots. They will not say that it is so that you cannot go away.', says: [
    { id: 'stay', label: 'Stay in, and do not look for it', bond: 9, v: { loyalty: 5 }, said: 'It is found in the morning, standing beside the other one.' }, { id: 'promise', label: 'Say when you will be back', bond: 4, v: { honesty: 3 }, said: '{n} makes you say it twice, and watches your mouth.' },
    { id: 'find', label: 'Find the boot', bond: -5, said: 'It is in the bread oven. It was a good place. You say so. It does not help.' } ] },
  { id: 'thief', ages: [10, 16], text: 'A man was put in the stocks today. {n} did not throw anything, and was asked why not.', says: [
    { id: 'right', label: 'You were right not to', v: { mercy: 12 }, bond: 4, said: '"He looked at me," says {n}. "He knew that I had a turnip."' }, { id: 'law', label: 'He broke the law. That is what it is for', v: { law: 12, mercy: -4 }, said: '{n} says that they know. They say that it was still a turnip.' },
    { id: 'wrong', label: 'The law is not always right', v: { law: -10, honesty: 4 }, bond: 3, said: '"Does the law know that?" says {n}.' } ] },
];

// ---- Word of them ------------------------------------------------------------------------------------------------------
export const LETTERS = {
  spouse: ['"{n} has a tooth," it says. "{n} has shown it to everybody, including the collector of taxes."', '"{n} asked where you were. I pointed. {n} has been looking at that hedge all morning."', '"{n} has learned a word. I do not know who from. I think that it was from you."'],
  kin: ['"The child is well," it says. "The child is well fed. I do not know what the two of you had been giving it."', '"{n} is no trouble. I only mention the barn because you will see it."'],
  nurse: ['"{n} is in good health, and has been spoken to about the jam."', '"I have been asked to say that {n} is not crying. I was asked to say it by {n}."'],
  trade: ['"I am well. The work is well. Send socks," it says. It is signed in full, as if there might be some doubt.', '"They let me do a real one. It broke. They said that it was a good break."'],
};
export const fill = (t: string, n: string): string => t.replaceAll('{n}', n);
