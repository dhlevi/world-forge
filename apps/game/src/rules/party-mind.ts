/**
 * Minds of their own (docs/design/party.md, P4): what one of the company may care about and what touches it, moods and their
 * bounds, how two get on, and what they say at the fire. Numbers and words only; the rest is in game/party/party-mind.ts.
 * Proposed numbers, to tune in play.
 */

import { HELD, VALUES, type Seen, type Value, type Values } from './values';

// ---- What they care about ---------------------------------------------------------------------------

export interface Care {
  /** As one says it: "What matters to me? ..." */
  says: string;
  /** In the window: "Cares for ...". */
  name: string;
  /** How much each thing moves them. */
  by: Partial<Record<Seen, number>>;
}
export const CARES: Record<string, Care> = {
  // (What one holds to: what moves them is in rules/values.ts.)
  mercy: { name: 'mercy', says: 'That the beaten are let live. Anyone can kill a man on his knees.', by: {} },
  hard: { name: 'being feared', says: 'That they are afraid of us. Then you need only do it once.', by: {} },
  law: { name: 'the law', says: 'That a thing is done rightly. I will not be hanged for another\'s crimes.', by: {} },
  free: { name: 'nobody\'s law', says: 'That nobody tells me what I may do. Least of all a man in a hat.', by: {} },
  honest: { name: 'an honest word', says: 'That you mean what you say, and leave what is not yours.', by: {} },
  sharp: { name: 'quick fingers', says: 'That you look at a lock and see a door. Most people see a lock.', by: {} },
  word: { name: 'standing by one\'s own', says: 'That you do not leave your own behind. I was left, once.', by: {} },
  self: { name: 'themselves', says: 'Me. I would not want there to be any confusion about it.', by: {} },
  glory: { name: 'a name worth having', says: 'To be spoken of. I did not leave home to grow old on a stool.', by: {} },
  coin: { name: 'coin', says: 'Coin. You may smile, but you have never been without it.', by: {} },
  gods: { name: 'the gods', says: 'That the gods are given their due. We go nowhere without them.', by: {} },
  nogods: { name: 'being left alone by the gods', says: 'That nobody prays at me. I have been prayed at by experts.', by: {} },
  wild: { name: 'the wild places', says: 'The woods, and quiet. Take what you need of them, and no more.', by: { felling: -3, forage: 2, arson: -10 } },
  hearth: { name: 'a fire and a full pot', says: 'A fire, a full pot, and somewhere dry to lie. The rest is talk.', by: { fireside: 4, table: 5, coldcamp: -4 } },
  learning: { name: 'learning', says: 'To know a thing I did not know yesterday. It is why I walk.', by: { learning: 4, finework: 1, arson: -6 } },
  craft: { name: 'good work', says: 'A thing well made. You can tell a man by what leaves his hands.', by: { finework: 5, learning: 1, arson: -6 } },
  plain: { name: 'there being no sorcery', says: 'No sorcery. I have seen what comes of it.', by: { sorcery: -6 } },
  cheer: { name: 'good company', says: 'Songs, and talk, and somebody to drink with. It is a long road else.', by: { fireside: 4, table: 4, drunk: 2 } },
};

/** What one who holds to a value, or against it, is said to care for. */
const HELD_AS: Record<Value, [string, string | null]> = { mercy: ['mercy', 'hard'], law: ['law', 'free'], honesty: ['honest', 'sharp'], loyalty: ['word', 'self'], faith: ['gods', 'nogods'], glory: ['glory', null], gain: ['coin', null] };
/** What one cares for by what they hold to, the strongest first. */
export const caresBy = (v: Values): string[] => VALUES.filter((k) => Math.abs(v[k]) >= HELD).sort((a, b) => Math.abs(v[b]) - Math.abs(v[a])).map((k) => HELD_AS[k][v[k] > 0 ? 0 : 1]).filter((x): x is string => !!x);
/** And by one of them. */
export const careFor = (v: Values, k: Value): string | null => (Math.abs(v[k]) >= HELD ? HELD_AS[k][v[k] > 0 ? 0 : 1] : null);
/** Tastes, which are nobody's business: what one may care for besides. */
export const TASTES = ['wild', 'hearth', 'learning', 'craft', 'plain', 'cheer'];

/** What the wanderer did, as it is remembered against or for them. */
export const SEEN_WORDS: Record<Seen, string> = {
  mercy: 'showed mercy', cruelty: 'was cruel to the helpless', murder: 'did murder', theft: 'stole', crime: 'broke the law', victory: 'won us a fight', alms: 'gave to the poor', profit: 'made us richer', prayer: 'honoured the gods',
  heresy: 'spoke against the gods', felling: 'felled living trees', forage: 'lived off the land', fireside: 'kept us a fire', table: 'fed us well', coldcamp: 'left us to a cold camp', learning: 'sought after learning', sorcery: 'worked sorcery', finework: 'made a fine thing', drunk: 'drank with a will', arson: 'set fires', burning: 'burnt people out of their homes', extortion: 'took from those who could not say no', betrayal: 'turned on one who trusted you', kept: 'kept your word', conquest: 'took a town',
};

/** The leanings of a nature (a trait), or of a trade, toward tastes. */
export const LEANS: Record<string, string[]> = {
  Diligent: ['craft'], Gregarious: ['cheer'], Content: ['hearth'], Paranoid: ['plain'], Patient: ['learning'], Scholarly: ['learning'], Calm: ['wild'], Shy: ['wild'], Craven: ['hearth'], Slothful: ['hearth'],
};
export const TRADE_LEANS: [RegExp, string[]][] = [
  [/hunter|trapper|forester|guide|shepherd|archer|scout/, ['wild']], [/mage/, ['learning']], [/physician|healer|midwife|herbalist/, ['learning']], [/smith|carpenter|mason|joiner|weaver|tailor|potter|cooper/, ['craft']],
  [/scholar|scribe|librarian|apothecary/, ['learning']], [/cook|baker|innkeeper|porter|labourer/, ['hearth']], [/minstrel|player|tapster|brewer/, ['cheer']],
];
/** The natures one for hire may have, besides their boldness. */
export const NATURES = ['Pious', 'Greedy', 'Just', 'Generous', 'Honest', 'Gregarious', 'Diligent', 'Cynical', 'Patient', 'Wrathful', 'Calm', 'Cruel', 'Ambitious', 'Content', 'Cunning'];

// ---- Moods ------------------------------------------------------------------------------------------

export type Mood = 'content' | 'steady' | 'uneasy' | 'sour' | 'leaving';
export const moodOf = (v: number): Mood => (v >= 25 ? 'content' : v >= 3 ? 'steady' : v >= -14 ? 'uneasy' : v >= -38 ? 'sour' : 'leaving');
/** What everyone brings to it: a whole skin and a road ahead. Then what weighs on it, besides what they think of the wanderer. */
export const HALE = 10, THINKS = 0.6;
/** Days sour before they say what is wrong, and before they give notice. */
export const SOUR_SAYS = 1, SOUR_LEAVES = 4;
/** What each over the number the wanderer can lead well costs everyone; and how much slower orders are heeded for it (s). */
export const CROWD = -8, CROWD_SLOW = 1.5;
/** Days for grief to halve. */
export const GRIEF_HALF = 8;

// ---- Between themselves -----------------------------------------------------------------------------

/** Natures that sit ill together. */
const CLASH: [string, string][] = [['Cruel', 'Generous'], ['Cruel', 'Just'], ['Greedy', 'Generous'], ['Pious', 'Cynical'], ['Zealous', 'Cynical'], ['Wrathful', 'Wrathful'], ['Wrathful', 'Calm'], ['Honest', 'Cruel'], ['Honest', 'Cunning'], ['Just', 'Cunning'], ['Gregarious', 'Shy'], ['Ambitious', 'Content'], ['Ambitious', 'Ambitious'], ['Diligent', 'Content'], ['Brave', 'Craven']];
export const clash = (a: string[], b: string[]): number => CLASH.filter(([x, y]) => (a.includes(x) && b.includes(y)) || (a.includes(y) && b.includes(x))).length;
export const alike = (a: string[], b: string[]): number => a.filter((t) => t !== 'Wrathful' && t !== 'Ambitious' && b.includes(t)).length;
/** How two take to each other at first (-40 to 40), by their natures, their peoples and faiths, and chance (0 to 1). */
export const firstLiking = (a: { traits: string[]; culture: number; faith?: string }, b: { traits: string[]; culture: number; faith?: string }, roll: number): number =>
  Math.max(-40, Math.min(40, Math.round(-10 + roll * 24 - 16 * clash(a.traits, b.traits) + 9 * alike(a.traits, b.traits) + (a.culture === b.culture ? 4 : -3) + (a.faith && b.faith && a.faith !== b.faith && (a.traits.includes('Pious') || b.traits.includes('Pious')) ? -10 : 0))));
export const FRIENDS = 30, GRUDGE = -25, HATRED = -60;
export const bondWords = (v: number, name: string): string => (v >= 60 ? `would die for ${name}` : v >= FRIENDS ? `close with ${name}` : v <= HATRED ? `hates ${name}` : v <= GRUDGE ? `cannot abide ${name}` : '');

/** What two fall out over. */
export const QUARRELS = ['whose turn it was to fetch water', 'a word said at supper', 'who snored', 'a lost whetstone', 'the way to load a pack', 'an old war their grandfathers fought', 'a game of dice', 'who slept on watch', 'the last of the cheese', 'a joke that was no joke'];

// ---- At the fire ------------------------------------------------------------------------------------

/** What one tells of before, by their sort or trade. */
export const TALES: [RegExp, string[]][] = [
  [/sellsword/, ['"I was at a siege once. Nine weeks. We ate the horses, and then we ate the harness."', '"The best captain I served under never raised his voice. The worst one never stopped."', '"I have been paid in coin, in cloth, and once in turnips. The turnips were the honest one."']],
  [/spear/, ['"You learn the wall first. Shoulder to shoulder. After that, everything else is only walking."', '"My mother wanted me a cooper. There are days I think of barrels."']],
  [/archer|hunter/, ['"There was a white hart I followed for three days. I had it at forty paces, and could not loose."', '"Wind first, then the ground, then the beast. My father said it so often I say it in my sleep."']],
  [/guide/, ['"There is a valley north of here on no map. I will not tell you where, either."', '"The fog came down on us for two days once. We walked in a circle about our own fire."']],
  [/scout/, ['"Everyone looks at the lock. Look at the hinges. Nobody ever oils the thing they mean you not to open."', '"I lay in a hedge for two days once, counting carts. There were eleven. I was paid for ten."']],
  [/mage/, ['"They would not have me at the college. I asked what fire was for, and they told me what fire was."', '"The first time it worked I burnt off my eyebrows, and laughed until I cried."']],
  [/porter|labourer/, ['"I carried a statue of a saint over a pass once. It was the lightest load I had: it never once complained."', '"A pack sits well or it sits ill. People are the same."']],
  [/physician|healer|midwife|herbalist/, ['"I have brought forty into the world. I remember the names of the ones I could not."', '"Half of healing is keeping other people away from the bed."']],
  [/smith|carpenter|mason|weaver|tailor/, ['"There is a thing I made in a house back home that will outlast me. I think about that more than I ought."', '"You want to know a town? Look at its hinges."']],
  [/baker|cook|innkeeper|brewer/, ['"Up before the birds, all my life. And now I am up before the birds in a ditch."', '"Give me an oven and an hour, and I would show you what bread is."']],
  [/./, ['"When I was small I thought the world stopped at the river. I would like to tell that child about today."', '"We had a dog who could tell a liar. I have missed her in every town since."', '"My sister and I once stole a boat. We only got as far as the bend. I still think of it as my first voyage."']],
];
/** Between two who get on, two who do not, and of the day. */
export const WARM = ['{a} and {b} share a blanket and an old joke, and will tell nobody else what it was.', '{a} is teaching {b} a song. It has a great many verses, not all of them decent.', '{a} mends the strap of {b}\'s pack without being asked.', '{a} and {b} talk low by the embers long after the rest have lain down.'];
export const COLD = ['{a} sits on the far side of the fire from {b}, and both of them seem to have chosen it.', '{b} says something, and {a} spits into the fire.', '{a} counts the spoons aloud, looking at {b}.', '{a} and {b} have each told you, apart, that the other took the best of the wood.'];
