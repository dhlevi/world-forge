/**
 * Cataclysms (docs/design/great-foes.md): what is to end the world, unless someone stops it. One at a time in the whole world, on a slow
 * clock, spreading from a heart; here are its stages, how far and how hard it reaches, what may be found out against it, and how it ends.
 * game/story/cataclysm.ts keeps the one at work. A new kind is a new entry in `CATACLYSMS`. Proposed numbers, to tune in play.
 */

export type CataclysmKind = 'winter';
export interface Stage {
  /** Days before the next (the last: until it is ended). */
  days: number;
  /** How far (km) from its heart it has come by the end of the stage. */
  km: number;
  /** How hard it is at its heart, 0 to 1. */
  force: number;
}
export const STAGES: Stage[] = [
  { days: 120, km: 0, force: 0 },
  { days: 120, km: 40, force: 0.3 },
  { days: 180, km: 150, force: 0.5 },
  { days: 300, km: 400, force: 0.75 },
  { days: Infinity, km: 800, force: 1 },
];
/** At its height: the days it takes to come so far, and how much farther (km) in each season after. */
const HEIGHT_D = 180, SEASON_KM = 25;
/** Days into a life the first comes; from the end of one to the next (years); and, in a life already longer than that, from now. */
export const FIRST_IN: [number, number] = [183, 365], NEXT_IN: [number, number] = [10 * 365, 20 * 365], LATE_IN: [number, number] = [30, 90];
/** How far (km) from the wanderer its heart may be; and days for the land to heal once it is ended. */
export const HEART_FROM: [number, number] = [70, 260], WIDER_FROM: [number, number] = [260, 700], HEALS_D = 365;
/** How far (km) it is dreamt of and talked of before it reaches anyone, and beyond its edge after. */
export const TALKED_KM = 400;

/** How far it has come, so many days into a stage. */
export function reachAt(stage: number, days: number): number {
  const s = STAGES[stage], was = STAGES[stage - 1]?.km ?? 0;
  if (stage === STAGES.length - 1) return was + (s.km - was) * Math.min(1, days / HEIGHT_D) + Math.max(0, (days - HEIGHT_D) / 91) * SEASON_KM;
  return was + (s.km - was) * Math.min(1, days / s.days);
}
/** How hard it is at a stage, coming on over the first of its days. */
export function forceAt(stage: number, days: number): number {
  const was = STAGES[stage - 1]?.force ?? 0;
  return was + (STAGES[stage].force - was) * Math.min(1, days / 60);
}
/** How hard it lies on a place so far from its heart: all of it within half its reach, and none at the edge. */
export const depthAt = (km: number, reach: number, force: number): number => (reach <= 0 || km >= reach ? 0 : force * Math.min(1, (reach - km) / (reach * 0.5)));

// ---- What may be found out against it ----------------------------------------------------------------

/** The five keys, of which any three will do. */
export type Key = 'name' | 'fear' | 'way' | 'fire' | 'ally';
export const KEYS: Key[] = ['name', 'fear', 'way', 'fire', 'ally'];
export const ENOUGH = 3;

export interface CataclysmDef {
  word: string;
  title: string[];
  /** What each stage is called in the journal, told as it comes, and talked of ({heart}, {town}, {dir}). */
  stages: { word: string; told: string; talk: string[] }[];
  /** What each key is, once had; and, before, where it might be had. */
  keys: Record<Key, { has: string; hint: string }>;
  /** What is at its heart, by the kind of beast (core local/fauna.ts); and those that come with it. */
  guards: string;
  /** Why food is dear. */
  why: string;
}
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
    guards: 'wendigo', why: 'the snow',
  },
};

/** The most it takes off the warmest month (°C) at its heart, at its height; the coldest falls by a part of it. */
export const CHILL = 22, CHILL_COLD = 0.6;
/** What it does to a market under it, all of it: food's price multiplied by, wood's, and the condition moved by; and food beyond its edge, within twice its reach. */
export const DEAR = { food: 2.6, wood: 1.9, cond: -45, beyond: 0.35 };
/** The part of a place's people who are gone from it, at the worst: enough always stay. */
export const GONE_MOST = 0.5;

/** The chance the fire takes at its heart: with enough keys it does; with fewer it may. */
export const takesFor = (keys: number, stage: number): number => (keys >= ENOUGH ? 1 : Math.max(0.05, 0.12 + 0.28 * keys - 0.03 * stage));
/** How many wait at its heart, by the stage and by what is known: the way in goes round some; the fear of the fire keeps one back; friends deal with two. */
export const guardsFor = (stage: number, keys: Partial<Record<Key, unknown>>): number => Math.max(1, 1 + stage + (stage > 2 ? 1 : 0) - (keys.way ? 1 : 0) - (keys.fear ? 1 : 0) - (keys.ally ? 2 : 0));
/** Firewood it takes, and hours (fewer with its name). */
export const WOOD = 4, RITE_H = { plain: 2, named: 1 };

/** Others try for it from this stage: days between (the least, and as many again); the chance of one, by what they have been told and its years at its height. */
export const TRIED_FROM = 2, TRY_EVERY_D = 60;
export const championFor = (told: number, years: number): number => Math.min(0.75, 0.01 + 0.1 * told + 0.05 * Math.max(0, years));
