/**
 * How the wanderer lives, by what they practise (docs/design/quests.md, The storyteller; backlog N62): the ways of life, the skills of each, and
 * what the storyteller makes of them. game/events/livings.ts keeps the reckoning. Proposed numbers, to tune in play.
 */
export type Living = 'trade' | 'craft' | 'land' | 'wild' | 'arms' | 'shadows' | 'healing' | 'magic';
export const LIVINGS: Record<Living, { name: string; skills: RegExp }> = {
  trade: { name: 'buying and selling', skills: /^(trading|persuasion|stewardship|riding|sailing)$/ },
  craft: { name: 'a craft', skills: /^(carpentry|masonry|cooking|alchemy|hideworking|tailoring|mining|smithing|armorsmith|weaponsmith|jewelsmith|artistry|artificing)$/ },
  land: { name: 'the land', skills: /^(agriculture|animals)$/ },
  wild: { name: 'the wild', skills: /^(fishing|trapping|tracking|survival|herbalism|archery|cartography|climbing)$/ },
  arms: { name: 'fighting', skills: /^(shield|shortblades|longblades|clubs|axes|polearms|throwing|crossbow|sling|unarmed|dodge|intimidation)$/ },
  shadows: { name: 'what is not spoken of', skills: /^(sneak|sleight|lockpicking|disguise|deception)$/ },
  healing: { name: 'healing', skills: /^medicine$/ },
  magic: { name: 'magic', skills: /^spell\./ },
};
export const livingOf = (skill: string): Living | null => (Object.keys(LIVINGS) as Living[]).find((k) => LIVINGS[k].skills.test(skill)) ?? null;
/** What of a day's practice still counts the day after; and the share of it all that makes a way of life. */
export const FADES = 0.88, LIVES_BY = 0.22;
/** So much practice before anything is made of it. */
export const ENOUGH = 3;
/** The events already told, the likelier (or less) for each way of life: at a share of the whole, that much of the way to this many times as likely. */
export const HEEDS: Record<Living, Record<string, number>> = {
  trade: { pedlar: 2, caravan: 3, thief: 2, cart: 1.6, messenger: 1.4 },
  craft: { cart: 2.5, caravan: 1.5, pedlar: 1.5, fire: 1.5 },
  land: { wolfboy: 2.5, festival: 2, pedlar: 1.4 },
  wild: { wolfboy: 2.5, lost: 2.5, wounded: 1.6 },
  arms: { cry: 2.5, brawl: 2, drunk: 1.8, feud: 1.6, adventurer: 1.8, wardens: 1.3 },
  shadows: { thief: 0.4, wardens: 1.8, drunk: 1.5, caravan: 1.4 },
  healing: { wounded: 3, messenger: 1.3 },
  magic: { slayers: 1.6, adventurer: 1.4, messenger: 1.3 },
};
/** Those who come because of it: the kind of event, and where. */
export type Caller = 'factor' | 'customer' | 'farmhand' | 'furrier' | 'challenger' | 'tip' | 'patient' | 'pupil';
export const CALLS: Record<Living, { kind: Caller; where: ('road' | 'wilds' | 'town')[] }> = {
  trade: { kind: 'factor', where: ['road', 'town'] },
  craft: { kind: 'customer', where: ['road', 'town'] },
  land: { kind: 'farmhand', where: ['road', 'town'] },
  wild: { kind: 'furrier', where: ['road', 'wilds', 'town'] },
  arms: { kind: 'challenger', where: ['road', 'town'] },
  shadows: { kind: 'tip', where: ['town'] },
  healing: { kind: 'patient', where: ['road', 'town'] },
  magic: { kind: 'pupil', where: ['road', 'town'] },
};
/** How likely one of these is, beside the rest, for one who lives by it wholly. */
export const CALL_W = 6;

/** What a customer has brought to be put right, by the skill it wants; and what is said when it is, and is not. */
export const BROUGHT: Record<string, [string, string, string]> = {
  carpentry: ['a chair with three legs, that was his mother\'s', 'It stands. He sits in it, there in the road, and does not get up for some time.', 'It stands, but it leans, and he looks at it with his head on one side.'],
  masonry: ['the top stone of a well, in two pieces', 'You cannot see the join. He runs his thumb over it, and cannot find it either.', 'It holds, but not for long, and you both know it.'],
  cooking: ['a goose, a wedding tomorrow, and no notion what to do with either', 'The smell brings two people out of their way to ask.', 'It is cooked. That is as much as can be said.'],
  alchemy: ['a bottle that hums, and that nobody will have in the house', 'It stops. You both listen to it not humming.', 'It hums a little lower. He thanks you, and carries it away at arm\'s length.'],
  hideworking: ['a saddle that has split along the seat', 'It is sounder than the day it was made.', 'It will do, if he does not go far.'],
  tailoring: ['a coat to be married in, and the moth has got there first', 'He puts it on, and stands differently.', 'It meets in the middle, which is more than it did.'],
  mining: ['a lump of something heavy, and a question', 'You break it, and show him the line in it. He writes down where he found it, and will not say it aloud.', 'It might be anything. You say so, at some length.'],
  smithing: ['a ploughshare cracked across, and rain coming', 'It rings when he knocks it. He knocks it several times.', 'It is a ploughshare again, of a kind.'],
  armorsmith: ['a helm with a dent in it, on the inside too', 'It is round again, and he can hear out of it.', 'It fits, if he keeps his head to the left.'],
  weaponsmith: ['his father\'s sword, in two pieces', 'It is one sword. He does not say anything. He bows, a little.', 'It is one piece, and shorter.'],
  jewelsmith: ['a ring with the stone gone out of it, and the stone', 'It catches the light, and he puts it away quickly.', 'It is in; and you would not like to say for how long.'],
  artistry: ['a sign for an inn, and no money for a painter', 'It is a very good pig. People will come from miles about.', 'It is a pig. It says so underneath.'],
  artificing: ['a little box that used to play a tune', 'It plays it. He has to go and stand by himself for a minute.', 'It plays something.'],
};
