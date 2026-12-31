/**
 * Those behind the cataclysms who can be talked to, and served (docs/design/great-foes.md; game/story/masters.ts): the king of the dead, and the
 * voice of what sleeps under the world. What each is, what each says, and what each gives. (Nobody is behind the winter or the blight.)
 */
import type { CataclysmKind } from './cataclysm-kinds';

export interface MasterDef {
  /** What he is, on the map: his form, if not a person's (core local/fauna.ts); his trade, his age and skill; and what he is called in passing. */
  form?: string;
  trade: string;
  age: number;
  skill: number;
  of: string;
  /** Whose people he has the ear of, in any town (a pattern on their trade). */
  ears: string;
  /** Killed: what is said; how many days it sets all this back; and the days until he is there again, or another in his place. */
  slain: string;
  back: number;
  returns: number;
  heir?: boolean;
  /** He must die as well, after what is done at the heart: what he does then. */
  last?: string;
  why: { ask: string; says: string[] };
  /** Taken on: asked of one with his ear, and of himself; what each says to it; and what is told. */
  join: { ear: string; him: string; earSays: string; himSays: string; told: string };
  asks: { ear: string; him: string; idle: string; pays: string; take: string; taken: string };
  leave: { early: string; late: string; gone: string; kept: string };
  struck: string;
  caught: string;
  out: string;
  /** The beasts that let his people by (a pattern on their ids, or their kind). */
  spares: string;
  /** The ranks, and what each brings; and the gifts: sight in the dark (tiles), how much less one is noticed, and what is done to the traits. */
  ranks: { name: string; told: string }[];
  sight?: number;
  veil?: number;
  traits: Partial<Record<'constitution' | 'charm' | 'wisdom', number>>;
  /** One death given back: what is said on getting up. */
  wakes: string;
  /** For the journal. */
  lines: { serve: string; changed: string; once: string; spent: string; slain: string; last?: string; left: string; over: string };
  /** The first letters of his jobs' ids (game/quests/tpl-service.ts). */
  jobs: string;
}

export const MASTERS: Partial<Record<CataclysmKind, MasterDef>> = {
  dead: {
    form: 'lich', trade: 'king of the dead', age: 60, skill: 70, of: 'the king of the dead', ears: 'gravedigger|sexton|undertaker',
    slain: 'He comes down like a coat off a peg. The guards look at him, and go on standing where they were. On its stone the little lamp burns up a shade brighter. (He keeps his life in it. He will be back.)', back: 0, returns: 3,
    last: 'The king gets up. It takes him some time, and he looks at his hands as he does it, one and then the other, as if he had only now been told whose they are.',
    why: { ask: 'Why did you not stop?', says: ['I had not finished. Have you ever finished?', 'I was told that I must. I asked by whom, and there was only an old man, and a book.', 'They needed someone. They still do. Go and look at the roads.', 'I did stop. It was dark, and nobody was doing anything.'] },
    join: {
      ear: 'They say he has work for the living. Tell him I am willing.', him: 'I would serve you.',
      earSays: 'I will tell him. I tell him most things. He is very interested in drains. You will find they do not mind you, now, any of them.',
      himSays: 'You are warm. I had forgotten how one can tell. Yes. There are doors that open to the warm, and I have a great many doors.', told: 'You serve {who}, who was a king, and is. His dead will let you by.',
    },
    asks: { ear: 'What does he want done?', him: 'What is your will?', idle: 'He is thinking. It can take a day. It took a year, once.', pays: 'The coin is old, but it is good.', take: 'It will be done.', taken: 'He knows already.' },
    leave: { early: 'Then go. He says there is no hurry. He says he will have you in any case.', late: 'He asks if you are sure. He asks if you know what the list is for. Then he says to let you have as far as the gate.', gone: 'You are nobody\'s, and the dead will see you again.', kept: 'What he gave you he has not asked for back.' },
    struck: 'He has struck out your name. He does not write it twice.', caught: 'He knew before you had finished saying it. You feel it as you feel a door open behind you.', out: 'Your name has been struck off the list. The dead will see you again.',
    spares: '^undead$',
    ranks: [
      { name: 'a hand of the king', told: '' },
      { name: 'his steward', told: 'He has lent you his eyes, for the dark. You do not blink as much as you did. And you have been told of his court, and where he sits, and what stands by him.' },
      { name: 'his reeve', told: 'Your heart has slowed. It is a gift: there is less in you to hurt. People you have known for years have begun to stand a little further off.' },
      { name: 'the living voice of the king', told: 'He has put your name on the list himself, near the top. If you die in his service you will be sent for, and you will be yourself. Once. He was quite clear about once.' },
    ],
    sight: 7, traits: { constitution: 2, charm: -2 },
    wakes: 'Somebody reads out your name. You get up, because it is your name. You are in the court of {who}, with a candle at your head and one at your feet, and he is already looking at the next line. Once, he said.',
    lines: {
      serve: 'The dead let you by.', changed: 'Your heart beats eleven times in a minute.', once: 'If you die, you will be sent for, once.', spent: 'You have been sent for once, and will not be again.', slain: 'You have killed him, and it has not helped. He keeps his life in something else.',
      last: 'His lamp is broken. He can be killed, now.', left: 'You served him for a time.', over: 'You served him, and he has struck out your name.',
    },
    jobs: 'lk',
  },
  god: {
    trade: 'voice of the sleeper', age: 44, skill: 55, of: 'the voice of the sleeper', ears: 'beggar|pilgrim|minstrel|astrologer|cunning|wise woman|fisher|net-mender',
    slain: 'It is only a person, after all, and there is a great deal of blood, and none of it does anything out of the way. The singing stops. It will be some time before they agree who starts it again. (It has been set back a month and a half. There will be another voice.)', back: 45, returns: 30, heir: true,
    why: { ask: 'What is it that you hear?', says: ['Breathing. You hear it too. You have been breathing along with it since you came in.', 'It is not angry. People ask that. Are you angry with what you dream?', 'It is nearly morning, down there. I wanted there to be somebody up.', 'I used to mend nets. I slept so badly. Now I sleep very well, and so will everyone.'] },
    join: {
      ear: 'You have had the dream. So have I. What do we do?', him: 'Let me listen with you.',
      earSays: 'We? Oh, that is good. That is the hard part, saying we. You do not do anything. You are asked, now and then, to do a small thing. And you will sleep. You will not believe how you sleep.',
      himSays: 'Sit. There is room. There is a great deal more room than there was, when you are not trying so hard to be one person.', told: 'You listen, with {who}, for what sleeps under {town}. What it dreams will let you by.',
    },
    asks: { ear: 'Is there anything I should do?', him: 'What does it want?', idle: 'It has turned over. We wait, when it turns over.', pays: 'People have been generous. They will not need it.', take: 'I will go.', taken: 'It dreamed that you would.' },
    leave: { early: 'You will still have the dream. But you will have it by yourself.', late: 'You cannot leave a thing that you are inside of. But go and stand somewhere else, if it helps.', gone: 'You are awake, and by yourself, and what it dreams can see you again.', kept: 'You still hear it. You have stopped expecting not to.' },
    struck: 'They will not sing with you in the room. It put the whole choir off.', caught: 'The voice listens to you to the end, very kindly, and then says what you really did, in your own words.', out: 'Nobody sent you away. They only stopped making room. What it dreams can see you again.',
    spares: '^(katakan|deep_hound|deep_horror|striga)$',
    ranks: [
      { name: 'one who listens', told: '' },
      { name: 'one who sleeps', told: 'You sleep like a stone in a river. And people have begun not to see you: they look at the wall, a little to one side, and are vaguely sorry. You have been told where the stones are, and what the singing is for.' },
      { name: 'one who is dreamed', told: 'You woke knowing how a tide works, and four other things that you have no words for. You are thinner than you were. You keep forgetting which of you it is that eats.' },
      { name: 'the second voice', told: 'It has dreamed of you by name. If you die, it will dream you again, as near as it can remember. It has only the one good dream of anyone in it.' },
    ],
    veil: 0.6, traits: { wisdom: 3, constitution: -2 },
    wakes: 'You are standing among the stones, in wet clothes, with your mouth open, and a note is coming out of it that you did not start. {Who} nods to you. Your hands are right, and your scars are nearly in the right places. It has remembered you as well as it could. It will not do it again.',
    lines: {
      serve: 'What it dreams lets you by, and people do not quite see you.', changed: 'You are wiser than you were, and there is less of you.', once: 'If you die, it will dream you again, once.', spent: 'It has dreamed you once, and will not again.', slain: 'You have killed the one who spoke for it. There will be another.',
      left: 'You listened with them for a time.', over: 'You listened with them, and put the choir off.',
    },
    jobs: 'gd',
  },
};
/** The work any of them gives (game/quests/tpl-service.ts), by the end of its id: the rank and the stages it is given at, the trust it wins, the days it brings all this on, and how much is seen of it. */
export const MASTER_WORK: Record<string, { rank: number; stages: [number, number]; trust: number; days: number; seen: number }> = {
  terms: { rank: 0, stages: [1, 4], trust: 12, days: 6, seen: 2 },
  bones: { rank: 0, stages: [0, 4], trust: 14, days: 8, seen: 0 },
  seeker: { rank: 0, stages: [0, 4], trust: 11, days: 4, seen: 1 },
  town: { rank: 1, stages: [2, 4], trust: 20, days: 15, seen: 3 },
};
export const isMasterWork = (id: string): boolean => /^(lk|gd)_/.test(id);
