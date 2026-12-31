/**
 * The fey, their two courts, and what is to be had of them (docs/design/fey.md, N60): who is met where, what they say, what they like, and the
 * terms they make. game/fey/fey.ts has them about and keeps the reckoning. Proposed numbers, to tune in play.
 */
export type Court = 'seelie' | 'unseelie';
export type FeyKind = 'dryad' | 'nymph_wood' | 'nymph_water' | 'nymph_oasis' | 'satyr' | 'centaur' | 'brownie' | 'faerie' | 'nixie' | 'boggart' | 'knocker' | 'pixie' | 'will_o_wisp';
export type Hours = 'day' | 'night' | 'dusk' | 'any';
export type Gift = 'veil' | 'bed' | 'water' | 'sight' | 'luck' | 'weeds';
export type Term = 'tree' | 'beast' | 'roof' | 'thanks';
export type Price = 'name' | 'memory';

export interface FeyDef {
  /** Whose they are; a faerie may be of either. */
  court: Court | 'either';
  hours: Hours;
  /** Not seen in the dead of the year. */
  winters?: boolean;
  trade: string;
  /** What is seen when one is first come upon. */
  seen: string;
  /** What it says of itself. */
  what: string;
  /** Its greeting: well disposed, as a stranger, and ill disposed. */
  greets: [string, string, string];
  /** What it likes to be given (item ids). */
  likes: RegExp;
  /** What it will grant in a bargain, and what it asks for it. */
  grants?: Gift[];
  asks?: (Term | Price)[];
}

export const FEY: Record<FeyKind, FeyDef> = {
  dryad: {
    court: 'seelie', hours: 'day', winters: true, trade: 'a dryad', seen: 'What you took for the grain of the bark has eyes, and is looking at you.',
    what: 'I am this tree. When it was an acorn I was no bigger than your thumb. If it is ever a table, I shall not be anything.',
    greets: ['You step softly, for one of yours. Come into the shade.', 'Stay where I can see your hands. Is there an axe on you?', 'I have heard your name from the stumps. Go away.'],
    likes: /^(honey|mead|milk|berries|syrup|sap|apple)$/, grants: ['veil', 'bed'], asks: ['tree', 'beast', 'memory'],
  },
  nymph_wood: {
    court: 'seelie', hours: 'day', winters: true, trade: 'a nymph of the wood', seen: 'Somebody in green is sitting where a moment ago there were only ferns.',
    what: 'I look after the flowers. No, nobody told me to. Did somebody tell you to do what you do?',
    greets: ['There you are! The thrushes said you were on your way.', 'Oh. A person. Well, sit down, you are frightening the bees.', 'The ferns lean away from you. They are never wrong.'],
    likes: /^(honey|honey_cake|berries|apple|milk|trinket|pipe|cloth)$/, grants: ['veil', 'bed'], asks: ['beast', 'tree', 'roof'],
  },
  nymph_water: {
    court: 'seelie', hours: 'any', trade: 'a nymph of the water', seen: 'A woman is standing in the water to her knees, and the water is quite still.',
    what: 'I am the spring, on this side of it. On the other side I am something else, and you would not like it: it is dark there, and very old.',
    greets: ['The water is glad of you. So am I, which is the same thing.', 'You may drink, if you ask first. Most forget to ask.', 'I would not drink, if I were you, and had done what you have.'],
    likes: /^(coin_silver|trinket|gem|honey|wine|milk|incense|cup|bowl)$/, grants: ['water', 'bed'], asks: ['beast', 'name', 'memory'],
  },
  nymph_oasis: {
    court: 'seelie', hours: 'any', trade: 'a nymph of the oasis', seen: 'There is a woman under the palms, in blue and gold, and no footprints lead to her.',
    what: 'Where I sit down there is water. I have sat here eight hundred years, and I am still not tired of the dates.',
    greets: ['You have dust on you to the eyes. Sit, and tell me which way you came.', 'Every road out there is a road to me, in the end. The first cup is for the ground.', 'I have let better than you go by thirsty.'],
    likes: /^(wine|spirits|gem|trinket|coin_gold|incense|honey|lute|pipe)$/, grants: ['water', 'luck'], asks: ['name', 'beast', 'memory'],
  },
  satyr: {
    court: 'seelie', hours: 'night', trade: 'a satyr', seen: 'Somebody laughs. There is a man leaning on a tree, and he has the legs of a goat.',
    what: 'From the belt up, a philosopher. From the belt down, a goat. We take it in turns.',
    greets: ['My friend! You will not have brought anything to drink, will you? Say you have.', 'Good evening! You look like a person with a jug about him. Do I look like a liar?', 'It is you. I was happy a moment ago.'],
    likes: /^(wine|mead|ale|cider|spirits|cheese|fresh_cheese|pipe|lute)$/, grants: ['luck', 'bed'], asks: ['roof', 'memory', 'name'],
  },
  centaur: {
    court: 'seelie', hours: 'day', trade: 'one of the horse people', seen: 'You took it for a rider, a long way off. There is no horse under him; or, rather, there is nothing else.',
    what: 'We are the horse people. We had this grass before it had a name in your tongue. We do not carry anybody; it is best to have that said.',
    greets: ['I know your step. Walk with me a little.', 'Stand there, and be looked at. So. What do you want of the grass?', 'My people have a word for you. It is not for saying in front of children.'],
    likes: /^(apple|cider|bread|honey|mead|salt|bow_stave|arrowheads)$/, grants: ['bed', 'sight'], asks: ['beast', 'roof'],
  },
  brownie: {
    court: 'seelie', hours: 'night', trade: 'a brownie', seen: 'Something small and brown is sweeping, where you left nothing to sweep with.',
    what: 'I do for houses. This one wants doing for. Do not stand there; you are on the bit I have done.',
    greets: ['You again. Wipe your feet.', 'You are not meant to see me. Look at something else while we talk.', 'I had sooner sweep a midden.'],
    likes: /^(milk|butter|bread|honey|honey_cake|porridge|cheese|fresh_cheese)$/, grants: ['weeds'], asks: ['thanks'],
  },
  faerie: {
    court: 'either', hours: 'dusk', trade: 'one of the fair folk', seen: 'There is somebody ahead, dressed for a feast, and the long grass does not bend where they walk.',
    what: 'We are the neighbours. It is polite to call us that, and it is safer than being right.',
    greets: ['Neighbour. We were speaking well of you, and there you are; you see how it is done.', 'You may see me, then. How interesting for you. You may speak, too, if you have something to say.', 'You are in arrears with us. It is a good word, arrears. It is one of yours.'],
    likes: /^(wine|mead|honey_cake|gem|trinket|lute|pipe|milk|book|coin_gold)$/, grants: ['sight', 'luck', 'veil'], asks: ['name', 'memory', 'roof', 'tree'],
  },
  nixie: {
    court: 'unseelie', hours: 'dusk', trade: 'a nixie', seen: 'The singing stops. There is a face in the water, and it is not a reflection.',
    what: 'I sing. People come to hear it. Some of them stay.',
    greets: ['It is my dry friend. Come and sit; no, there, where it is firm. I am in a good mood.', 'Come closer. I can hardly hear you. Closer than that.', 'I have a place kept for you. It has a stone on it, to keep it kept.'],
    likes: /^(raw_meat|rabbit|spirits|trinket|gem|shellfish|pipe|lute)$/, grants: ['water', 'sight'], asks: ['memory', 'name', 'roof'],
  },
  boggart: {
    court: 'unseelie', hours: 'night', trade: 'a boggart', seen: 'Something is crouched on the path, grinning, with its arms round its knees.',
    what: 'I am what turned the milk. I am what moved the ladder. Guess what I am going to be next!',
    greets: ['It is you! I have not touched your boots. Do not look at your boots.', 'Did you lose something? No? Give it time.', 'I spat in your water. I did it Tuesday. You have been drinking it since.'],
    likes: /^(milk|spirits|raw_meat|cheese|egg|ale)$/,
  },
  knocker: {
    court: 'unseelie', hours: 'any', trade: 'a knocker', seen: 'Three knocks in the rock, close by; and a candle comes round the corner, about the height of your knee.',
    what: 'We were in the hill before the hill had a door in it. We knock for them that share, and we do not knock for them that whistle.',
    greets: ['Mind your head. Not that way; it comes down on Thursday.', 'You are not one for whistling, are you? Good. What have you got in your bag?', 'You will hear no knocking from us. Not beforehand.'],
    likes: /^(bread|mushroom_bread|meat_pie|cheese|ale|dried_meat|smoked_meat|salt_meat)$/,
  },
  pixie: {
    court: 'seelie', hours: 'day', winters: true, trade: 'a pixie', seen: 'Something hums past your ear, and laughs.',
    what: 'I am a Pixie! It has a big letter. You do not say the big letter, and I can tell.',
    greets: ['It is the nice big one! Hello! Hello! You have a leaf on you! I put it there!', 'You are very big and very slow. Is it nice?', 'We have a game about you. In the game you fall in a hole.'],
    likes: /^(honey|honey_cake|berries|syrup|milk|trinket|sap)$/,
  },
  will_o_wisp: {
    court: 'unseelie', hours: 'night', trade: 'a light', seen: 'There is a light ahead, low down, like a lantern carried by somebody short. It waits when you stop.',
    what: '', greets: ['', '', ''], likes: /^$/,
  },
};

/** Which rooms of a place have whose company, how likely one of them is ever there (0 to 1), by the room's name. */
export const HAUNTS: [RegExp, FeyKind, number][] = [
  [/^The (heart tree|elder oak)$/, 'dryad', 1], [/^The (mirror pool|sacred spring)$/, 'nymph_water', 1], [/^The (blossom|quiet) lawn$/, 'satyr', 0.8],
  [/^The gardens$/, 'nymph_oasis', 1], [/^Palm shade$/, 'nymph_oasis', 0.5], [/^Toadstool ring$/i, 'pixie', 0.8], [/^The great tree$/i, 'dryad', 0.4], [/^(Meadow|Clearing|Garden)$/i, 'nymph_wood', 0.35],
];
/** In a cave or a mine: how likely it has knockers. */
export const KNOCKERS = 0.2;
/** Met in the country: by the land about, and how likely in its hours, for each stretch of country and four hours. */
export type Land = 'wood' | 'marsh' | 'water' | 'open' | 'home';
export const MEETS: Record<Land, [FeyKind, number][]> = {
  wood: [['satyr', 0.04], ['nymph_wood', 0.03], ['pixie', 0.04], ['faerie', 0.04]],
  marsh: [['will_o_wisp', 0.3], ['boggart', 0.1]],
  water: [['nixie', 0.1], ['nymph_water', 0.03]],
  open: [['centaur', 0.04], ['faerie', 0.03]],
  home: [['brownie', 0.15], ['boggart', 0.06]],
};
/** The court whose season it is comes out the more, and the other the less. */
export const SEASON = { own: 1.4, other: 0.5 };
/** Of those of a place: how likely one is there on a day in its hours, in its court's season and out of it. */
export const AT_HOME = { own: 0.9, other: 0.45 };

/** What moves a court's regard (-100 to 100). What one gains, the other loses a part of. */
export const REGARD = { gift: 6, liked: 9, name: 8, falseTold: 2, falseCaught: -10, taken: 5, kept: 25, broken: -40, struck: -40, killed: -60, grove: -8, thanks: -10, iron: 15, other: 0.25 };
/** At so much, friends: their small folk let one be, and leave things. At so little, there are tricks in the night. */
export const FRIEND = 25, FOE = -25;
/** What the gifts are worth: how much less one is noticed; how far one sees in the dark; by how much luck rests higher. */
export const VEIL = 0.7, SIGHT = 9, LUCK = 12, ILL = 10;
/** A year and a day; and the days the ill luck of a broken word lasts. */
export const TERM_D = 366, ILL_D = 30;
/** The share of a skill that goes for a price of memory, and the least one must know to have anything worth asking. */
export const MEMORY = 0.25, MEMORY_LEAST = 12;

export const GIFTS: Record<Gift, { offer: string; have: string; wish: string }> = {
  veil: { offer: 'the woods shall look the other way when you go by', have: 'You are less noticed, out of doors.', wish: 'to go unnoticed in the woods' },
  bed: { offer: 'the ground shall be a bed to you, wherever you lie down on it', have: 'You sleep on the bare ground as in a bed.', wish: 'to sleep soft on any ground' },
  water: { offer: 'no water shall do you harm, black or still or bitter', have: 'No water you drink makes you ill.', wish: 'that no water should do me harm' },
  sight: { offer: 'you shall see in the dark as we do', have: 'You see in the dark.', wish: 'to see in the dark' },
  luck: { offer: 'things shall fall out your way, a little oftener than they should', have: 'You are luckier than you were.', wish: 'a little luck' },
  weeds: { offer: 'I will see to that field of yours of a night, for I cannot sleep for the state of it', have: 'The weeds are gone from your fields in the morning.', wish: 'help in the fields' },
};
export const ASKS: Record<Term | Price, { ask: string; keep: string; broken: string }> = {
  tree: { ask: 'fell no living tree, for a year and a day', keep: 'Fell no living tree', broken: 'The tree is down, and you had said you would not.' },
  beast: { ask: 'take the life of no beast, for a year and a day', keep: 'Kill no beast', broken: 'The beast is dead, and you had said you would not.' },
  roof: { ask: 'sleep under no roof, for a year and a day', keep: 'Sleep under no roof', broken: 'You have slept under a roof, and you had said you would not.' },
  thanks: { ask: 'never thank me for it. Not for a year and a day; and after that I would sooner you did not', keep: 'Never thank it', broken: 'You have thanked it, and you had said you would not.' },
  name: { ask: 'give me your name. You may go on using it', keep: '', broken: '' },
  memory: { ask: 'give me something you know. A quarter of what you know of {skill}. You will not miss it; that is how you will know it is gone', keep: '', broken: '' },
};

/** What each court is, as one of its people tells it. */
export const COURTS: Record<Court, { name: string; says: string; season: string }> = {
  seelie: { name: 'the Seelie court', season: 'spring and summer', says: 'We are of the Seelie court, that has the year from the thaw to the harvest. We are the kind ones. It is as well to remember that when you meet us, and wonder.' },
  unseelie: { name: 'the Unseelie court', season: 'autumn and winter', says: 'The other court has the leaves. We have them when they come down. From harvest to the thaw the year is ours, and we are not cruel, whatever they say: we only do not mind.' },
};
export const standing = (n: number): string => (n >= 60 ? 'a friend, and spoken of as one' : n >= FRIEND ? 'well thought of' : n >= 8 ? 'thought of kindly' : n > -8 ? 'nobody in particular' : n > FOE ? 'not much liked' : n > -60 ? 'ill thought of' : 'hated');

/** What is done in the night to one a court is ill disposed to; and what is left for a friend. */
export const TRICKS = ['Your hair has been plaited in the night, into something it takes you a quarter of an hour to undo.', 'Your boots are on the wrong way round, and laced to one another. Something laughs, a good way off.', 'Everything you own has been turned inside out, and then folded.'];
export const STOLEN = 'Your purse is lighter than it was when you lay down, by {coin}. There are very small footprints in the dew.';
export const LEFT = 'There is something by your head that was not there last night, laid on a leaf: {what}.';

/** The names they give. (Not their names.) */
export const NAMES: Record<Court, string[]> = {
  seelie: ['Meadowsweet', 'Larkspur', 'Alder', 'Tansy', 'Silverleaf', 'Dapple', 'Marigold', 'Linden', 'Columbine', 'Fennel', 'Harebell', 'Rowan', 'Yarrow', 'Sorrel', 'Betony', 'Quickset'],
  unseelie: ['Nightshade', 'Hoar', 'Blackthorn', 'Rue', 'Lack', 'Sedge', 'Bittersweet', 'Henbane', 'Rime', 'Wormwood', 'Last-Leaf', 'Mould', 'Peg-under-Water', 'Hemlock', 'Gall', 'Unkind'],
};
