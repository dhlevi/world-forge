/**
 * The kinds of cataclysm (docs/design/great-foes.md; rules/cataclysm.ts, their clock and numbers): what each is called and does, what is said
 * of it at each stage, the five keys against it and who may have them, its heart and how it is ended there, and the towns that fall to it.
 * A new kind is a new entry in `CATACLYSMS`. Words filled in: {name}, {town} (by its heart), {dir}, and those named where they are used.
 */

export type CataclysmKind = 'winter' | 'dead' | 'blight' | 'god';
/** The five keys, of which any three will do. */
export type Key = 'name' | 'fear' | 'way' | 'fire' | 'ally';

/** A way to a key: who may have it, what it costs or how hard it is to get out of them, and what they say. */
export interface Way {
  id: string;
  key: Key;
  who: 'sage' | 'holy' | 'wild' | 'high' | 'old' | 'smith';
  say: string;
  cost?: number;
  /** A check, and the name as a hero that does without it. */
  check?: [string, number];
  hero?: number;
  /** Hours it takes. */
  hours?: number;
  /** Not from the first stage; or not until something else is known: a key, or so many of them; and what is said of that. */
  later?: boolean;
  needs?: Key | number;
  not?: string;
  /** Written in a book, to be fetched (game/quests/tpl-menace.ts, `ct_book`). */
  book?: boolean;
  yes: string;
  no: string;
}
export interface CataclysmDef {
  word: string;
  title: string[];
  /** What each stage is called in the journal, told as it comes, and talked of. */
  stages: { word: string; told: string; talk: string[] }[];
  /** What each key is, once had; and, before, where it might be had. */
  keys: Record<Key, { has: string; hint: string }>;
  ways: Way[];
  /** What is asked of the learned about it, at first and later; and what they say ({need}: what is still to be found). */
  ask: { first: string; then: string; says: string };
  /** What is at its heart, by the kind of beast (core local/fauna.ts), in turn. */
  guards: string[];
  /** What it does to a market under it, all of it: food's price multiplied by, wood's, and the condition moved by; and why, in the traders' words. */
  dear: { food: number; wood: number; cond: number };
  why: string;
  /** Whether it is cold. */
  chill?: boolean;
  /**
   * Its heart: what lies there (game/quests/deeds.ts, `SETS`), its name, what is seen on coming to it (and with friends there); and what is
   * done there: the hours it takes (and with the name known), the firewood, why not twice in a day, and how it goes ({fire}, {called}: of the keys had).
   */
  heart: { set: string; name: string; seen: string; friends: string; act: string; doing: string; hours: [number, number]; wood: number; bring: string; again: string; fails: string; takes: string; fire: string; called: string };
  /** When it is over: by the wanderer; by another ({by}); and as strangers tell of the wanderer's doing it. */
  ends: { you: string; other: string; talk: string };
  /** A town fallen to it ({fell}): as it is heard of, on coming there, and what keeps it. */
  fallen: { news: string; seen: string; keepers: string[] };
  /** Put up on the boards of towns deep under it, at its edge, and beyond it. */
  boards: Record<'deep' | 'under' | 'beyond', [string, string, string]>;
  /** What the notice against it says of how it might be ended. */
  notice: string;
}

const TWO = 'They would want to know that you have some idea what you are doing. (Two things known against it)';

/** The nine ways, as they are for every kind, with its own words: asked; and what is said by one who has it, and by one who has not (or, of the smith's, what is wanting first). */
type WayWords = Record<'book' | 'old' | 'saw' | 'coal' | 'stand' | 'spears' | 'basket', [string, string, string]> & Record<'books' | 'map', [string, string]>;
const waysOf = (w: WayWords): Way[] => [
  { id: 'book', key: 'name', who: 'sage', say: w.book[0], book: true, yes: w.book[1], no: w.book[2] },
  { id: 'old', key: 'name', who: 'old', say: w.old[0], check: ['persuasion', 35], yes: w.old[1], no: w.old[2] },
  { id: 'books', key: 'fear', who: 'sage', say: w.books[0], cost: 90, hours: 4, yes: w.books[1], no: '' },
  { id: 'saw', key: 'fear', who: 'wild', say: w.saw[0], later: true, check: ['persuasion', 30], yes: w.saw[1], no: w.saw[2] },
  { id: 'map', key: 'way', who: 'wild', say: w.map[0], later: true, cost: 40, yes: w.map[1], no: '' },
  { id: 'basket', key: 'fire', who: 'smith', say: w.basket[0], cost: 180, hours: 6, needs: 'fear', not: w.basket[1], yes: w.basket[2], no: '' },
  { id: 'coal', key: 'fire', who: 'holy', say: w.coal[0], check: ['persuasion', 45], hero: 25, yes: w.coal[1], no: w.coal[2] },
  { id: 'stand', key: 'ally', who: 'holy', say: w.stand[0], needs: 2, not: TWO, check: ['persuasion', 40], yes: w.stand[1], no: w.stand[2] },
  { id: 'spears', key: 'ally', who: 'high', say: w.spears[0], needs: 2, not: TWO, check: ['persuasion', 50], hero: 30, yes: w.spears[1], no: w.spears[2] },
];

export const CATACLYSMS: Record<CataclysmKind, CataclysmDef> = {
  winter: {
    word: 'an endless winter', title: ['the Long Night', 'the White Door', 'the Winter Under the Hill', 'the Cold That Walks', 'the Last Snow'],
    stages: [
      { word: 'A bad dream that many people have had', told: '', talk: [
        'I dreamed of snow again. I was not cold. That was what woke me.',
        'My neighbour\'s child draws the same door every day. It is white, and there is nothing on either side of it.',
        'The geese went over in the wrong month. They were not flying in any order.',
        'Somebody found ice in a well {dir}, in good weather. A piece as big as a bread oven, they say, and something had been in it.'] },
      { word: 'Snow, where there should be none', told: 'They are talking of snow about {town}, and it is not the season for it. It does not melt, and what comes down out of it by night is not wolves, or not only.', talk: [
        'There is snow about {town}. They have had to dig out the bees.',
        'People from {town} way are selling their land. Nobody asks why it is cheap.',
        'It is only weather. That is what my brother said, and he has sold his cow.'] },
      { word: 'Spreading', told: 'The snow about {town} has not stopped. It is a country of it now, and it is coming outward, as steady as a man walking.', talk: [
        'It comes a little further every week. You can see the edge of it, if you stand on a roof. It is quite straight.',
        'The realms have sent letters to each other about whose snow it is.',
        'They burned the pews at {town} for warmth, and then the altar rail, and then they left.'] },
      { word: 'The dark years', told: 'There are towns that have not been heard from since the snow came to them. Nobody calls it weather now. They call it {name}.', talk: [
        'Those who can walk have walked. Those who cannot have a fire, and somebody to feed it, if they are lucky.',
        'The bread is half bark. You get used to it. The children think that is what bread is.',
        'They say it has a middle. They say something sits there. If somebody put a fire in its lap I would give them my house.'] },
      { word: 'At its height', told: 'It is the same month everywhere now, and has been for a long time. {Name} lies on more of the world than it does not.', talk: [
        'My mother told me about summer. I thought she had made it up to pass the time.',
        'We keep one stove for the street. Nobody has let it go out in two years. It has a name.',
        'Somebody will go and end it. Somebody always says so.'] },
    ],
    keys: {
      name: { has: 'You know what it was called, before anyone was afraid to say it.', hint: 'Its name: a priest or a scholar may know of a book; the very old may have it from their grandmothers.' },
      fear: { has: 'You know what it is afraid of: the first fire, that was lit before there were hearths to put it in.', hint: 'What it fears: a scholar\'s shelves, for coin; or hunters and shepherds who live near the snow, and have watched what it goes round.' },
      way: { has: 'You know the way in: the stones at its heart, and how to come at them.', hint: 'The way in: a hunter, a shepherd or a pedlar from near the snow might draw it; or go and find it.' },
      fire: { has: 'You carry a coal of the first fire, in an iron basket. It has never gone out.', hint: 'The first fire: a smith can make the basket, once you know what it is for; or a temple with an old altar may give you a coal.' },
      ally: { has: 'There are those who will stand at the stones with you when it is lit.', hint: 'Someone to stand with you: a priest or a mage; or the spears of a town, from its reeve or its captain. They will want to see that you know what you are doing.' },
    },
    ask: { first: 'What is it that people dream of?', then: 'What is this snow?', says: 'It is old, and it is not weather. {Name}, some of the books say, and then they stop, usually in the middle of a line. It has a middle, by {town}, and a fire lit there would end it, if it were the right fire, and the one who lit it knew enough. {need}' },
    ways: waysOf({
      book: ['Is it written of anywhere, by its own name?', '', 'It was, in a book this house had. There was a fire. It is odd how often there was a fire.'],
      old: ['Did your grandmother have a name for it?', 'She did. She only said it once, and she put her hand over my mouth, not over hers. Come here. I will not say it loudly.', 'She had a name for everything. Mostly for my grandfather. I do not remember one for snow.'],
      books: ['Look through what you have here, for what it fears.', 'Here. It is in the margin, in another hand. "It came to every hearth but one, and that was the first." It has been underlined, and then somebody has tried to scratch it out.'],
      saw: ['What does it go round? What will it not come near?', 'There is an old burnt place on the hill where nothing grows. The snow stops a yard off, all the way round. My dog sleeps there now. I cannot get him to come home.', 'Nothing. It does not go round anything. You did not lose a dog to it, so I will say no more.'],
      map: ['Draw me the way in to the middle of it.', 'Three stones, here, and you do not come at them from the front. Go round by the stream, while it is still a stream. I went as far as this mark. You can see where the pen stops.'],
      basket: ['Make me an iron basket, to carry a fire that must not go out.', 'You could not tell them what it is for. (You do not know yet what it fears.)', 'There. I put a coal in it from my own forge, that my father lit, and his. You say it is all the one fire, if you go back far enough. I should like that to be true.'],
      coal: ['Let me have a coal of your altar\'s fire, for where I am going.', 'Take it, then. It was lit from the one before it, and that from the one before. Do not breathe on it. It has been breathed on by better people.', 'It has been alight since before there were walls round it. I do not give it to people because they ask nicely.'],
      stand: ['Will you stand at the stones with me when I light it?', 'I have told other people to be brave for thirty years. I suppose I had better come and see what it is like. I will be there before you.', 'I would be no use to you. I know what I am like in the cold.'],
      spears: ['Lend me spears, to hold the stones while I light it.', 'Twelve. I would send more if there were more. They will wait for you by the stones, and they will not wait long, so do not stop to look at the view.', 'I have walls to keep, and not enough people to stand on them. Ask me when it is over.'],
    }),
    guards: ['wendigo'], dear: { food: 2.6, wood: 1.9, cond: -45 }, why: 'the snow', chill: true,
    heart: {
      set: 'heart', name: 'the three stones', seen: 'Three stones, with the snow lying smooth between them, as if it were waiting to be written on. There is no wind here. Something is breathing, and it is not you.',
      friends: 'Those who said they would come are here, and have not lit a fire of their own. They were waiting for yours.',
      act: 'Light the fire that ends {name}', doing: 'Feeding the fire', hours: [2, 1], wood: 4, bring: 'Bring 4 bundles of firewood', again: 'The ground is still smoking. It will not take again today.',
      fails: 'It catches, and stands up, and for a moment there are three shadows behind the three stones, all of them yours. Then it lies down again like a dog that has been told to. The snow closes over the place.',
      takes: 'The fire takes. {fire}{called}The first drop falls from the nearest stone, and then all of them are running with it, and you can hear water, under the snow, going somewhere.',
      fire: 'It goes from your basket as if it knew the way. ', called: 'You say the name, and something that has not been spoken to for a very long time stops what it is doing. ',
    },
    ends: {
      you: '{Name} is over. You ended it.', other: '{Name} is over. {By} went in among the stones by {town} with a fire in a basket, and did not come out, but the fire did not go out either.',
      talk: '{Name} is over. Somebody walked in there with a fire. They say it was nobody you would look at twice.',
    },
    fallen: {
      news: 'Nobody has come out of {fell} since the snow went over the gates.', seen: 'The gate of {fell} is open, and the snow has gone in. It lies up to the sills, quite clean. There is a table laid in the first house. Nobody is here.', keepers: ['wolf', 'wendigo'],
    },
    boards: {
      deep: ['The stove', 'The stove in the hall is for everyone. Bring wood if you have it. If you are the last awake, wake somebody else.', 'the council'],
      under: ['Firewood', 'Nobody is to be charged for wood who has a child or a cough. We will know.', 'the council'],
      beyond: ['Room', 'Those coming from {town} way will want a floor. Say how many you can take, and do not say none.', 'the temple'],
    },
    notice: 'It has a heart, and a fire lit there would end it, if it were the right fire.',
  },
  // The empire of the dead: a king who would not stop (game/story/masters.ts, himself, and those who serve him).
  dead: {
    word: 'the empire of the dead', title: ['the Quiet Realm', 'the Long Reign', 'the Second Reign', 'the Kingdom of Tallow', 'the Swept Kingdom'],
    stages: [
      { word: 'A bad dream that many people have had', told: '', talk: [
        'I dreamed my father came home. He sat down and asked what there was to eat. He has been dead nine years, and he never asked before.',
        'They dug a grave {dir}, and found the one under it empty. They have decided it was always empty.',
        'My aunt says somebody is reading out names, at night. She says it is a list. She will not say whose.',
        'The sexton has started leaving the lych-gate open. He says it is quicker than mending it.'] },
      { word: 'The first of them are up', told: 'The dead have got up about {town}. They have not hurt anyone who kept out of their way. They are mending the walls.', talk: [
        'There are dead men working on the road by {town}. They do not stop for dinner. It is a very good road.',
        'A woman from {town} way saw her husband go by with a pike on his shoulder. She waved. He was always bad at waving.',
        'They have a king again at {town}, they say. They had him before.'] },
      { word: 'Spreading', told: 'It is a realm, now, about {town}, with borders, and it keeps them. Everyone who dies there is counted, and called up the next night.', talk: [
        'They do not burn anything. I would like it better if they burned things.',
        'They sent a tax man to my cousin\'s village. He was very polite, and he had no jaw.',
        'The realms have sent an envoy to {town}. He has written home to say that he is staying.'] },
      { word: 'The dark years', told: 'Whole towns have gone over to {name}, and are kept in good order, and nobody in them breathes. The roads there are swept.', talk: [
        'You can still buy bread there, somebody told me. He could not say who for.',
        'We burn ours now, the same day. My mother asked me to promise. I did it before the kettle was cold.',
        'It has a middle, like anything. Somebody sits in it with a crown on. Take away whatever keeps him there and he will fall down like a coat.'] },
      { word: 'At its height', told: '{Name} is the largest realm there is, and it has never lost a subject.', talk: [
        'There are more of them than of us. My daughter worked it out. She is good at sums, and I wish she were not.',
        'They say he is not cruel. They say it as if it were a comfort.',
        'Somebody will go and end it. Somebody always says so. Then he works for him.'] },
    ],
    keys: {
      name: { has: 'You know who he was, and what his mother called him.', hint: 'Who he was: a priest or a scholar may know of a book; the very old may have it from their grandmothers.' },
      fear: { has: 'You know what he keeps his life in, and why nobody is let move the lamp.', hint: 'What he keeps his life in: a scholar\'s shelves, for coin; or hunters and shepherds who live near his borders, and have watched what his guards stand round.' },
      way: { has: 'You know the way in to his court, by the side the living used.', hint: 'The way in: a hunter, a shepherd or a pedlar from near his borders might draw it; or go and find it.' },
      fire: { has: 'You carry a hammer that was made to be used once.', hint: 'Something to break it with: a smith can run silver into a hammer, once you know what it is for; or a temple may lend you what it was founded with.' },
      ally: { has: 'There are those who will stand in his court with you, and see that you are not hurried.', hint: 'Someone to stand with you: a priest or a mage; or the spears of a town, from its reeve or its captain. They will want to see that you know what you are doing.' },
    },
    ask: { first: 'What is it that people dream of?', then: 'Who do the dead get up for?', says: 'For a king. He was one before, and he was told that he would have to stop, and he said that he would see about it. He has a court, by {town}, and he keeps his life in something there, and not in himself. Break it, and then he can be killed like anyone. {need}' },
    ways: waysOf({
      book: ['Is it written down who he was?', '', 'There was a list of kings here. Somebody has been through it with a very small knife.'],
      old: ['Did your grandmother know who he was?', 'She sang it, to make us eat. It had his name in it, the short one, that his mother used. I will say it, but not after dark, and not twice.', 'She said he was a good king. She said that was the trouble with him. That is all I have.'],
      books: ['Look through what you have here, for what keeps him.', 'Here, in the accounts, of all places. Oil, for one lamp, every day for four hundred years. Nobody sees by it. Ask yourself what is in the lamp.'],
      saw: ['What do his guards stand round?', 'Not him. I lay up on the ridge two nights. He went out, and they stayed where they were, all facing in, round a little lamp on a stone. It was not even bright.', 'I did not count his guards. I counted my steps, going the other way.'],
      map: ['Draw me the way in to his court.', 'They come and go by the front, so you do not. There is a side where the living used to bring in the wood. Nobody has told the guards about wood. They have not needed any.'],
      basket: ['Run silver into the face of a hammer for me.', 'You could not tell them what it is for. (You do not know yet what he keeps his life in.)', 'There. It is a bad hammer now. Silver is soft: it will do one thing, once. I have not asked what, and I notice that I have not asked.'],
      coal: ['Lend me what this house was founded with, for where I am going.', 'It is only the mallet they used on the first stone. But they meant it, that day, and it has kept. Bring it back. If you do not, I shall know why, and I shall be sorry, and I shall still want it back.', 'It has not been off that wall since the wall was there. I do not hand it to people because they are in a hurry.'],
      stand: ['Will you stand in his court with me when I break it?', 'I have buried four hundred people from this parish, and I am told that some of them are there. Yes. I should like a word with them.', 'I said the words over them. I cannot go and look them in the face.'],
      spears: ['Lend me spears, to hold his court while I break it.', 'Twelve, and none of them with family on the other side. You would be surprised how long that took to find out.', 'Every man I lose there I have to fight the week after. No.'],
    }),
    guards: ['skeleton', 'skeleton', 'barrow_wight'], dear: { food: 1.7, wood: 1.2, cond: -50 }, why: 'the dead',
    heart: {
      set: 'court', name: 'the court of the dead king', seen: 'Pillars, and a floor between them that has been swept today. There are candles, all the same height. By the high seat, on a stone, is a small lamp, burning.',
      friends: 'Those who said they would come are here, standing very close together, and looking at the faces of the guards.',
      act: 'Break the lamp', doing: 'Breaking the lamp', hours: [0.5, 0.25], wood: 0, bring: 'Go to his court, and break the lamp', again: 'The lamp is out of your reach, and they are watching your hands. Not again today.',
      fails: 'It rings like a bell, and does not break. Every head in the court turns round at once. The flame has not even moved.',
      takes: '{called}{fire}It breaks like an egg. What was in it goes up past your face, and it is not smoke, and it is in a great hurry.',
      fire: 'The hammer comes down once, and there is no silver on it after. ', called: 'You say his name, the short one, and the king looks up like a boy who has been called in. ',
    },
    ends: {
      you: '{Name} is over. You ended it.', other: '{Name} is over. {By} came out of the court by {town} with a broken lamp, sat down on the steps, and has not said a word since.',
      talk: '{Name} is over. Somebody broke his lamp. They all lay down together, wherever they were. It took a week to bury them, and nobody complained.',
    },
    fallen: {
      news: '{Fell} has gone over to the dead. They say the gates were opened from the inside, and shut again after.', seen: 'The gate of {fell} opens for you, and closes behind you. The street has been swept. Nobody comes to a window. Further on there are people about their work, and they do not look up, and not one of them is breathing.', keepers: ['skeleton', 'skeleton', 'barrow_wight'],
    },
    boards: {
      deep: ['Those who die', 'Those who die in the night are to be brought to the square before light, whoever they are, and whatever you promised them.', 'the council'],
      under: ['Watchers wanted', 'For the churchyard wall, by night, in pairs. You are to face inwards.', 'the temple'],
      beyond: ['Room', 'Those coming from {town} way will want a floor. Look at them first by daylight. Then do not ask them anything.', 'the temple'],
    },
    notice: 'It has a court, and a king in it, and what he keeps his life in; and if that were broken he could be killed like anyone.',
  },
  // The blight: nobody's doing now, and somebody's once.
  blight: {
    word: 'a blight upon the world', title: ['the Grey', 'the Softening', 'the Long Rot', 'the Root', 'the Quiet Mould'],
    stages: [
      { word: 'A bad dream that many people have had', told: '', talk: [
        'I dreamed that I leaned on a tree, and my arm went in. It was quite warm in there.',
        'There is a field {dir} that nobody ploughs. This year it has got bigger, and nobody can say who moved the wall.',
        'My bread was grey this morning. All through, not only the crust. I baked it last night.',
        'The bees have gone. They did not swarm. They left it all behind, honey and everything, like people who have heard a noise.'] },
      { word: 'The first woods are down', told: 'The woods have died about {town}, all in a fortnight, and did not fall. They are standing there grey, and if you knock on one it sounds like a loaf.', talk: [
        'They are selling timber cheap from {town} way. Do not buy it. Do not have it in the house.',
        'My brother keeps pigs near {town}. He kept pigs. They lay down and grew together. I am not going to say any more about it.',
        'Something came out of the wood by {town}, walking, and it had the woodcutter\'s hat on. It was not that he was wearing it.'] },
      { word: 'Spreading', told: 'The grey has come out past the farms about {town}. It goes under walls and under rivers, and it does not hurry. It comes up in the wells first.', talk: [
        'Smell your water. If it smells of cellars, do not drink it, and do not boil it either. That only makes it interested.',
        'They burned a strip a mile wide to stop it. It stopped, too, for a week. It was coming up under the ash.',
        'The realms have each sent a learned man to look at it. They agree it is a mushroom. They are quite pleased about it.'] },
      { word: 'The dark years', told: 'You can walk for three days in it now and not see a leaf. {Name}, they call it. There are towns in there. You can still see the shapes of the roofs.', talk: [
        'We grow things in boxes, on the roof, in soil that my grandfather would know. We weigh it every night.',
        'It has a root. Everything has. Somewhere there is a hole with one great grey root in it, as thick as a church, and all the rest is only fingers.',
        'My neighbour coughed, and it was a small cloud. He laughed about it. We have moved house.'] },
      { word: 'At its height', told: '{Name} has more of the world than the sea has. The sun comes up yellow, through the dust off it.', talk: [
        'Somebody showed my son a picture of a wood. He asked why they had painted it that colour.',
        'It is not wicked. It is only hungry, and it got a good start.',
        'Somebody will go down that hole and burn it out. Somebody always says so. We save our lamp oil, in case.'] },
    ],
    keys: {
      name: { has: 'You know what was done there, and to whom, and what was put in the hole after.', hint: 'What was done there: a priest or a scholar may know of a book; the very old may have it from their grandmothers.' },
      fear: { has: 'You know what it cannot stomach: quicklime, wet, and all at once.', hint: 'What it cannot stomach: a scholar\'s shelves, for coin; or hunters and shepherds who live near it, and have seen where it does not go.' },
      way: { has: 'You know the way in: an old quarry road, that is mostly stone, and still holds.', hint: 'The way in: a hunter, a shepherd or a pedlar from near it might draw it; or go and find it.' },
      fire: { has: 'You carry a sealed iron pot, that is heavier than it looks, and that you do not shake.', hint: 'Something to burn the root with: a smith can fill and seal a pot, once you know what goes in it; or a temple may give you the oil it keeps for the worst of the dead.' },
      ally: { has: 'There are those who will hold the rope for you, and the axes, and will not breathe in.', hint: 'Someone to go with you: a priest or a mage; or the axes of a town, from its reeve or its captain. They will want to see that you know what you are doing.' },
    },
    ask: { first: 'What is it that people dream of?', then: 'What is this grey?', says: 'It is one thing. That is what nobody likes to hear. All of it, from here to there, is one thing, and it has a root, in a hole by {town}, where something was done once that was not put right. Burn the root, all the way down, and the rest is only mushrooms. {need}' },
    ways: waysOf({
      book: ['Is it written down, what was done there?', '', 'There was a court record. I went to look. The shelf was soft.'],
      old: ['Did your grandmother know what was done there?', 'She did, because her own grandmother held a lantern for it. They all agreed it was for the best. They filled the hole in, and planted a tree on it, and nobody ever ate the fruit. Come here, and I will say who it was.', 'She said it was a shame about that place. She said it as you would say it of a person. That is all.'],
      books: ['Look through what you have here, for what it cannot stomach.', 'Here, in a mason\'s notebook. "The lime pit we left open, and the grey came to the edge of it, and thought, and went round." He has drawn it thinking. It is not a bad drawing.'],
      saw: ['Where does it not go?', 'There is a lime pit up by us. Grey to the lip of it on every side, and then white, and nothing on the white at all. My goats stand in the middle and shout.', 'It goes everywhere. I have a hut left, and half a dog. Ask somebody else.'],
      map: ['Draw me the way in to the root of it.', 'You go in by the quarry road, here. Keep to the stone. When the stone stops, you are nearly there, and I would sing, if I were you. It covers the noise your feet make.'],
      basket: ['Fill me an iron pot with quicklime, and seal it so that it will not open till I want.', 'You could not tell them what to put in it. (You do not know yet what it cannot stomach.)', 'There. Break the seal and throw it, and do not be there. I have put a handle on it. I thought about the handle for a long time.'],
      coal: ['Give me the oil you keep for the plague dead, for where I am going.', 'It was blessed for people. But it burns whatever it is poured on, and it does not go out for asking. Take all of it. I hope that we are not both here when I need it.', 'It is for the dead of this parish. If I give it to you, and they come, what do I pour?'],
      stand: ['Will you come down with me when I burn it?', 'I have told people all my life that something can be put right. I had better see it done once. I will hold the rope.', 'I have a weak chest. I am ashamed of it. But I would only be one more of them, by morning.'],
      spears: ['Lend me axes, to hold the hole while I burn it.', 'Twelve, with axes, and wet cloths for their faces. They are foresters. You need not tell them to be angry.', 'They are up on the roofs, keeping the gardens. If I send them, we do not eat. Do you see?'],
    }),
    guards: ['fungal_shambler', 'fungal_shambler', 'leshen'], dear: { food: 2.4, wood: 1.6, cond: -45 }, why: 'the grey',
    heart: {
      set: 'wound', name: 'the hole where it began', seen: 'The ground goes soft, and then it goes down. There is a hole here as wide as a barn, and something grey comes up out of it and goes off in every direction, like the roads out of a town. It is warm. It moves a little, as a sleeper does.',
      friends: 'Those who said they would come are here, with cloths over their faces, sitting on the only stone. Nobody has put anything down.',
      act: 'Burn out the root of {name}', doing: 'Burning out the root', hours: [2, 1], wood: 4, bring: 'Bring 4 bundles of firewood', again: 'It is too hot to go near, and too wet to burn. Not again today.',
      fails: 'It burns, and shrinks, and for a while there is a hole with nothing in it. Then the side of the hole puts out a finger, and another one takes hold of it, quite tenderly, and they pull.',
      takes: 'It takes. {called}{fire}The fire goes down, and keeps going, and you hear it a long way off under the ground, going home along every one of the roads it sent out. The smell is of bread.',
      fire: 'The seal goes, and the root draws itself up from it like a lip. ', called: 'You say the name that nobody said at the time. Nothing answers, but the ground stops moving, as if it had been waiting for that. ',
    },
    ends: {
      you: '{Name} is over. You ended it.', other: '{Name} is over. {By} went down the hole by {town} with a pot in each hand, and it burned for nine days.',
      talk: '{Name} is over. Somebody burned it out by the root. My mother has a seedling on the sill. We all go and look at it.',
    },
    fallen: {
      news: '{Fell} has gone grey. They held the walls. It did not come over the walls.', seen: 'The gate of {fell} gives, softly, when you push it, and stays the shape of your hand. All the houses are here, and round at the corners. Nobody is here, or else everybody is, and has been for some time, and is up to your ankles.', keepers: ['fungal_shambler', 'slime', 'fungal_shambler'],
    },
    boards: {
      deep: ['The gardens', 'Nobody is to go up on the roofs in the shoes they wear in the street. We should not have to say this again.', 'the council'],
      under: ['Water', 'From the north well only. A child has been put there to smell it, and is to be believed.', 'the council'],
      beyond: ['Room', 'Those coming from {town} way are to be washed, and given new clothes, and then a floor. Burn the old ones. Be kind about it.', 'the temple'],
    },
    notice: 'It has a root, and if that were burned out, all the way down, the rest would die of it.',
  },
  // The waking god: what sleeps under the world, and those who sing to it (game/story/masters.ts, its voice).
  god: {
    word: 'something waking', title: ['the Long Breath', 'the One Underneath', 'the Turning Sleeper', 'the Dream Below', 'the Morning Under the World'],
    stages: [
      { word: 'A bad dream that many people have had', told: '', talk: [
        'Do you hear breathing, at night? No. It will be the wind, then. It is a very regular wind.',
        'I dreamed I was in a big room with everyone in the town, and we were all humming. My wife was next to me. She had the same dream, and I was next to her.',
        'The cat sleeps facing {dir}. So does next door\'s cat. I have started to notice.',
        'All the cups on the shelf had moved a finger\'s width this morning, all the same way. I moved them back.'] },
      { word: 'It has turned over', told: 'The ground shook about {town}, three times, slowly, and people came out into the street in their night things and were not frightened. That is what frightens me. They hummed.', talk: [
        'People are walking out to {town}. They take nothing. They leave the door open, and the pot on.',
        'There is singing by {town}, day and night. It is not a bad tune. Do not learn it.',
        'My sister went to {town} to fetch her boy back from the singers. She writes that they are both very well, and that we should come.'] },
      { word: 'Stirring', told: 'Whole villages have got up and walked to {town}, in the night, in a line, holding hands. Something under it has begun to breathe out.', talk: [
        'We tie the children to the bed. We tie ourselves, too. My husband ties me, and then I do not know who ties him.',
        'It dreams things, and they get up and walk about. You would know one if you saw it. It looks as if somebody had been told about an animal.',
        'The realms have forbidden the song. You would be surprised how many people that has taught it to.'] },
      { word: 'The dark years', told: 'There are towns with nobody in them now, and the beds all made. They have gone to {name}. You can hear the singing from the coast.', talk: [
        'I have not slept for more than an hour at a time since the spring. An hour is safe. In an hour you only get as far as the door.',
        'It is not going to be angry when it wakes. It is going to stretch.',
        'They are singing it awake. So it stands to reason somebody could sing it back. You would have to be right in the middle of them, and you would have to know another song.'] },
      { word: 'At its height', told: 'It is nearly morning, down there. {Name} moves, and the hills move with it, and more of the world is singing than is not.', talk: [
        'I have decided that I am dreaming it, and not the other way about. It is a comfort. I do not look into it too closely.',
        'My father says it will be over in a moment, for it, and all of our time, for us. He has taken up whittling.',
        'Somebody will go and sing it back to sleep. Somebody always says so. Can you sing?'] },
    ],
    keys: {
      name: { has: 'You know what it is called, by those who first put it to sleep. It is a child\'s name.', hint: 'Its name: a priest or a scholar may know of a book; the very old may have it from their grandmothers.' },
      fear: { has: 'You know the other song: the one that was sung the first time. It is a lullaby, and not a long one.', hint: 'The other song: a scholar\'s shelves, for coin; or hunters and shepherds who live near the singing, and have heard what makes it falter.' },
      way: { has: 'You know the way in among the stones, with the singers all facing the other way.', hint: 'The way in: a hunter, a shepherd or a pedlar from near the singing might draw it; or go and find it.' },
      fire: { has: 'You carry a small bell with no clapper. It rings all the same.', hint: 'Something to keep you awake among them: a smith can cast a bell, once you know what it must be in tune with; or a temple may lend you the one it was given.' },
      ally: { has: 'There are those who will stand among the stones with you, and sing your song and not theirs.', hint: 'Someone to sing with you: a priest or a mage; or the spears of a town, from its reeve or its captain, with wax in their ears. They will want to see that you know what you are doing.' },
    },
    ask: { first: 'What is it that people dream of?', then: 'What is it that they are singing to?', says: 'Something asleep. It was here first. It was put to sleep, once, by people who knew how, and we built on top of it, and forgot. Now it is nearly morning for it, and there are fools by {town} singing it awake. It could be sung back down, from in among their stones, by someone who knew enough. {need}' },
    ways: waysOf({
      book: ['Is it written of anywhere, by its own name?', '', 'It is in all of them. They all say that it is in one of the others. I have been round four times.'],
      old: ['Did your grandmother have a name for it?', 'She did, and she used it on us, at bedtime. I thought it was mine. Come here. You say it as you would to a child that has woken up in the night.', 'She used to say, do not stamp. We never asked. You do not ask, do you, and then they are gone.'],
      books: ['Look through what you have here, for how it was put to sleep.', 'Here. It is in a book of nursery songs, of all things, and next to one of them somebody has written: "This one works." It is underlined. Whoever it was did not write anything else, in the whole book.'],
      saw: ['What makes the singing falter?', 'Lambs. I lost a ewe up by there, and sat with the lamb and sang it what you sing to a lamb. And the whole hill went quiet. I never sang so well in my life. Then I stopped, and it started again, and I ran.', 'Nothing does. I have stood and listened for it to stop until I had to be fetched. I do not go up there any more.'],
      map: ['Draw me the way in among the stones.', 'They all face in, and they shut their eyes for the high part. So: here, on the high part, and then stand still, and then here. Hum something. It does not matter what. No. It does matter what.'],
      basket: ['Cast me a small bell, to this note.', 'You could not tell them the note. (You do not know the other song yet.)', 'There. I left out the clapper, because you hummed it to me twice, and both times the metal rang by itself before I had finished pouring. I would like you to take it away now.'],
      coal: ['Lend me the bell this house was given, for where I am going.', 'We do not ring it. It was given to us not to ring. I think that you are what it was for. I shall sleep better without it, and I am sorry, because I see that you will not.', 'It has a cloth round it, and a note that says no. I have always found that a very complete note.'],
      stand: ['Will you stand among the stones with me, and sing?', 'I have led the singing here for thirty years, and nobody has ever listened to it. Yes. I should like, once, to be sung at by something that was paying attention.', 'If I started to sing there, I know which song it would be. I have caught myself at it in the bath.'],
      spears: ['Lend me spears, to keep the singers off me.', 'Twelve, and wax for their ears. I have picked the ones who cannot carry a tune. My own son is one. It is the first time it has ever been of use.', 'I had forty. Eleven went up there on my orders. They are very happy. I had a letter.'],
    }),
    guards: ['katakan', 'deep_hound', 'deep_hound', 'deep_horror'], dear: { food: 1.6, wood: 1.2, cond: -50 }, why: 'the singing',
    heart: {
      set: 'choir', name: 'the singing stones', seen: 'A ring of stones, all humming, and a trodden floor inside it, as smooth as a plate. It is a very simple tune. You notice that you have been walking in time to it for some way. The ground goes up, a little, and then, after a while, down.',
      friends: 'Those who said they would come are here, with wax in their ears, all making signs to each other that they have not agreed on.',
      act: 'Sing {name} back to sleep', doing: 'Singing', hours: [2, 1], wood: 0, bring: 'Go in among the stones, and sing', again: 'You have no voice left. Not again today.',
      fails: 'You sing, and it goes well, and you are pleased with how well it goes, and how many people have joined in. It takes you a long while to notice which song it is. You get out on your hands and knees.',
      takes: 'You sing it. {fire}{called}One of the singers stops, and then another, and they look about them like people who have come into a room and forgotten why. The ground goes down, slowly, and you wait for it to come up again, and it does not.',
      fire: 'The bell rings every time that you begin to go wrong. ', called: 'At the end of each line you say its name, as you would to a child. ',
    },
    ends: {
      you: '{Name} is over. You ended it.', other: '{Name} is over. {By} walked in among the stones by {town} and sang to it, all of one night, and is still singing, in case.',
      talk: '{Name} is over. Somebody sang it back to sleep. I slept for eleven hours. I woke up in my own bed, and I cried like a child.',
    },
    fallen: {
      news: '{Fell} got up in the night and walked away. All of it. The lamps were still lit.', seen: 'The gate of {fell} is standing open. Every door in the street is open too, and there is a slipper on a step. The beds have been slept in, and got out of, all on the same side. Something is walking about upstairs that does not know how stairs work.', keepers: ['striga', 'deep_hound', 'katakan'],
    },
    boards: {
      deep: ['Sleep', 'Nobody is to sleep alone, or for longer than the candle. If your neighbour hums, wake them. They will thank you, or they will not.', 'the council'],
      under: ['Rope', 'Rope will be given out at the hall to every household with children. Tie it to the bed, not to the door.', 'the council'],
      beyond: ['Room', 'Those coming from {town} way will want a floor. Those going to {town} are to be stopped, given soup, and talked to about something else.', 'the temple'],
    },
    notice: 'There is a place where they sing to it, and it could be sung back to sleep there, by one who knew the song.',
  },
};
