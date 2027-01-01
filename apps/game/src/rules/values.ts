/**
 * What people hold to (docs/design/values.md): seven values, each for or against, by a person's nature and trade; what each deed is to each of them;
 * and so what anyone makes of a deed. The same for everyone: the company, townsfolk who see a thing done, officers, and the wanderer's own conscience.
 * Numbers and words only. Proposed numbers, to tune in play.
 */

/** What the wanderer does (or what befalls them all) that someone may mind, or be glad of. */
export type Seen =
  | 'mercy' | 'cruelty' | 'murder' | 'theft' | 'crime' | 'victory' | 'alms' | 'profit' | 'prayer' | 'heresy' | 'felling' | 'forage' | 'fireside' | 'table' | 'coldcamp' | 'learning' | 'sorcery' | 'finework' | 'drunk' | 'arson'
  | 'burning' | 'extortion' | 'betrayal' | 'kept' | 'conquest';

export const VALUES = ['honesty', 'mercy', 'law', 'loyalty', 'faith', 'glory', 'gain'] as const;
export type Value = (typeof VALUES)[number];
/** How far one is for each (to 100), or against it (to -100). */
export type Values = Record<Value, number>;
/** So far to either side, a value is a thing one cares about, and is known for. */
export const HELD = 45;

/** What a deed is to each value, for one who holds to it at 60. */
export const DEEDS: Partial<Record<Seen, Partial<Values>>> = {
  mercy: { mercy: 6, glory: -1 }, alms: { mercy: 3, faith: 1, gain: -4 }, kept: { loyalty: 6, honesty: 4 },
  prayer: { faith: 4 }, heresy: { faith: -12, law: -2 }, sorcery: { faith: -3 },
  victory: { glory: 5 }, conquest: { glory: 6, mercy: -2 }, profit: { gain: 5 },
  theft: { honesty: -6, law: -5, gain: 2 }, crime: { law: -5 }, extortion: { honesty: -4, mercy: -5, law: -4, gain: 4 },
  cruelty: { mercy: -14, honesty: -1 }, murder: { mercy: -12, law: -8, faith: -5 }, arson: { mercy: -6, law: -7 }, burning: { mercy: -18, law: -6, faith: -3 },
  betrayal: { loyalty: -14, honesty: -6 },
};

/** What most people are, before their nature and their trade; and how far chance moves each. */
const PLAIN: Values = { honesty: 15, mercy: 20, law: 15, loyalty: 20, faith: 15, glory: 0, gain: 5 }, CHANCE = 15;
export const BY_NATURE: Record<string, Partial<Values>> = {
  Pious: { faith: 55, mercy: 10 }, Zealous: { faith: 75, mercy: -15 }, Cynical: { faith: -45, loyalty: -15, honesty: -10 }, Just: { law: 50, mercy: 35, honesty: 20 }, Honest: { honesty: 60, law: 20 },
  Generous: { mercy: 50, gain: -40 }, Greedy: { gain: 60, honesty: -20, loyalty: -10 }, Brave: { glory: 50, loyalty: 15 }, Craven: { loyalty: -30, glory: -40 }, Ambitious: { glory: 60, gain: 30, loyalty: -15 },
  Content: { glory: -30, gain: -30 }, Cruel: { mercy: -85, glory: 15 }, Cunning: { honesty: -70, law: -35 }, Wrathful: { mercy: -20, glory: 20 }, Patient: { mercy: 15 }, Calm: { mercy: 10 }, Trusting: { honesty: 20, mercy: 20 },
  Paranoid: { loyalty: -20 }, Gregarious: { loyalty: 15 }, Slothful: { glory: -20 },
};
const BY_TRADE: [RegExp, Partial<Values>][] = [
  [/thief|cutpurse|fence|smuggler|pirate|brigand|robber|outlaw/, { honesty: -75, law: -80, gain: 30 }], [/priest|monk|nun|friar/, { faith: 50, mercy: 20 }], [/physician|healer|midwife|herbalist/, { mercy: 35 }],
  [/sellsword/, { gain: 35, law: -10 }], [/soldier|guard|watch|spear for hire|sergeant|warden/, { law: 35, loyalty: 30 }], [/magistrate|judge|lawyer|notary|bailiff/, { law: 50 }], [/merchant|trader|pedlar|money/, { gain: 35 }], [/knight/, { glory: 30, loyalty: 30 }],
  [/beggar/, { law: -15 }],
];

/** FNV, for a number of one's own on each value. */
function chanceOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  return (((h ^ (h >>> 13)) >>> 0) / 4294967296) * 2 - 1;
}
const clamp = (v: number): number => Math.max(-100, Math.min(100, v));

interface Who { id: string; traits: string[]; trade: string }
const kept = new WeakMap<object, Values>();
/** What someone holds to: the same always, but for what life with the wanderer has done to them (`drift`). */
export function valuesOf(p: Who, drift?: Partial<Values>): Values {
  let v = kept.get(p);
  if (!v) {
    const trade = p.trade.toLowerCase(), by = [...p.traits.map((t) => BY_NATURE[t] ?? {}), ...BY_TRADE.filter(([re]) => re.test(trade)).map(([, x]) => x)];
    v = Object.fromEntries(VALUES.map((k) => [k, clamp(Math.round(PLAIN[k] + chanceOf(`${p.id}#${k}`) * CHANCE + by.reduce((t, x) => t + (x[k] ?? 0), 0)))])) as Values;
    kept.set(p, v);
  }
  return drift ? (Object.fromEntries(VALUES.map((k) => [k, clamp(v[k] + (drift[k] ?? 0))])) as Values) : v;
}

/** One who is against a thing takes less pleasure in it than one who is for it takes offence. */
const RELISH = 0.6;
/** What a deed is to one who holds to these: for it or against it, and the value that weighs most. */
export function feeling(v: Values, what: Seen, k = 1): { v: number; by: Value | null } {
  let sum = 0, most = 0, by: Value | null = null;
  for (const [id, w] of Object.entries(DEEDS[what] ?? {}) as [Value, number][]) {
    const x = (w * v[id] * (v[id] < 0 ? RELISH : 1) * k) / 60;
    sum += x;
    if (Math.abs(x) > Math.abs(most)) [most, by] = [x, id];
  }
  return { v: sum, by };
}
const COMMON = { ...PLAIN };
/** How much more, or less, than most people one minds a deed (1: as most do; 0: not at all; under 0: thinks the better of it). */
export function minds(v: Values, what: Seen): number {
  const most = feeling(COMMON, what).v;
  return most ? Math.max(-0.5, Math.min(2, 0.4 + 0.6 * (feeling(v, what).v / most))) : 1;
}
/** One who has no love for the law, and looks at the sky when a purse is cut. */
export const looksAway = (v: Values): boolean => v.law <= -40;

// ---- Lines ----------------------------------------------------------------------------------------------------
/** So ill thought of, a deed is over a line: told once, and the second time within so many days they go; and so ill, they go at once. And, so well thought of, they say so. */
export const LINE = -13, PAST = -20, LINE_DAYS = 60, KEEN = 4;

// ---- What a life does to them ---------------------------------------------------------------------------------
/** How far seeing (or doing) a deed moves one toward it, for each ten that it weighs; and how far anyone can be moved in all. */
export const MOVES = 1.5, MOVED_MOST = 60;
/** How much a companion is moved, by what they think of the wanderer: one who thinks the world of them goes their way. */
export const swayed = (regard: number): number => Math.max(0.2, Math.min(1.3, (regard + 20) / 60));
/** So far moved: shown. */
export const SHOWN = 12;
/** What a deed moves, and by how much. */
export const movedBy = (what: Seen, k = 1): [Value, number][] => (Object.entries(DEEDS[what] ?? {}) as [Value, number][]).filter(([id, w]) => Math.abs(w) >= 3 && id !== 'gain' && id !== 'glory').map(([id, w]) => [id, (w / 10) * MOVES * k]);

/** Talked to about right and wrong: what can be said, for and against; how far it moves them; and how long before it can be said again. */
export const ARGUE: { value: Value; up: string; down: string }[] = [
  { value: 'mercy', up: 'A man on his knees is done. Let him be done.', down: 'Those you let go come back. They always come back.' },
  { value: 'honesty', up: 'What is not ours is not ours.', down: 'They will not miss it. Nobody ever does.' },
  { value: 'law', up: 'If everybody did as they liked, we would not like it.', down: 'The law was written by somebody, for somebody. Not for us.' },
  { value: 'loyalty', up: 'You do not leave your own. That is all there is.', down: 'Look to yourself. Everybody else is.' },
  { value: 'faith', up: 'Somebody is keeping count, you know.', down: 'Nobody is listening. I have checked.' },
];
export const ARGUES = { fine: 9, good: 5, days: 3 };

const MORE: Record<Value, [string, string]> = {
  honesty: ['more honest', 'less honest'], mercy: ['gentler', 'harder'], law: ['more law-abiding', 'less careful of the law'], loyalty: ['truer', 'less true'], faith: ['more devout', 'less devout'], glory: ['bolder', 'less bold'], gain: ['greedier', 'less greedy'],
};
/** How one is not as they were. */
export const changedWords = (drift: Partial<Values> | undefined): string[] => VALUES.filter((k) => Math.abs(drift?.[k] ?? 0) >= SHOWN).map((k) => MORE[k][(drift?.[k] ?? 0) > 0 ? 0 : 1]);

// ---- The wanderer's own (game/wanderer/conscience.ts) -----------------------------------------------------------
export type Temper = 'tender' | 'usual' | 'hard' | 'none';
export const TEMPERS: { id: Temper; name: string; about: string; by: number }[] = [
  { id: 'tender', name: 'Tender', about: 'It keeps you awake. You will feel it for some time if you do what you think wrong.', by: 30 },
  { id: 'usual', name: 'Like most', about: 'It says something, and can be got used to.', by: 0 },
  { id: 'hard', name: 'Hard', about: 'It speaks up for murder, and not for much else.', by: -25 },
  { id: 'none', name: 'Silent', about: 'You never hear from it. What others think of you is another matter.', by: 0 },
];
export const OWN: Values = { honesty: 35, mercy: 35, law: 30, loyalty: 35, faith: 20, glory: 0, gain: 0 };
/** What the life before made of it, by the callings followed (actors/data/occupations.ts). */
export const BY_LIFE: Record<string, Partial<Values>> = {
  outlaw: { honesty: -40, law: -55, mercy: -15 }, thief: { honesty: -60, law: -50 }, religion: { faith: 40, mercy: 20 }, military: { law: 15, loyalty: 25 }, healing: { mercy: 30 }, civil: { law: 25, honesty: 10 }, adventuring: { law: -10 }, seafaring: { law: -10 }, magic: { faith: -15 },
};
/** So bad, and it is felt. How much it weighs on the mood, at most, and for how long (days). */
export const PANG = { faint: -3, plain: -5, sore: -8, most: 7, days: 2 };
export const GLAD = 2;
/** The deeds a conscience has a view of. */
export const ON_IT = new Set<Seen>(['mercy', 'alms', 'kept', 'cruelty', 'murder', 'theft', 'crime', 'extortion', 'arson', 'burning', 'betrayal', 'heresy']);
/** What it says: sore, plain, faint. */
export const SAYS: Partial<Record<Seen, [string, string, string]>> = {
  theft: ['You did not need it. You knew that when you took it, and you know it now.', 'You tell yourself that they will not miss it. They will, about Thursday.', 'It bothers you a little. Less than it used to.'],
  murder: ['You keep thinking about what they were going to say.', 'You wash your hands. A little later you wash them again.', 'It was quick, this time. You notice that you thought "this time".'],
  cruelty: ['They had stopped. That is the thing you come back to.', 'It had to be done, you say. There is nobody there to agree.', 'You have already forgotten the face. That is new.'],
  burning: ['There was a dog. You wish you had not looked at the dog.', 'The smell stays in your coat.', 'It was not such a big fire as the last one.'],
  extortion: ['They counted it twice, to be sure that you had all of it.', 'They said thank you. You wish they had not.', 'It is only money. It was only ever theirs.'],
  betrayal: ['They believed you. It was the easiest part.', 'You find that you are explaining it, to yourself, in the third person.', 'They would have done the same. Somebody would have.'],
};
export const SAYS_ELSE: [string, string, string] = ['That was not like you. You had thought.', 'You would sooner not think about it, and so you do.', 'It hardly troubles you.'];
export const SAYS_NOTHING = 'You wait to feel bad about it, and you do not.';
const KEEPS: Partial<Record<Value, [string, string, string, string]>> = {
  honesty: ['Your word is good, and you leave what is not yours.', 'You are honest, when it does not cost too much.', 'You say what serves, and take what you need.', 'If it was not nailed down, it was left for you.'],
  mercy: ['You cannot see a thing hurt and walk by.', 'You would sooner not hurt anybody, all else being equal.', 'People get hurt. You have stopped counting.', 'You do not see what all the noise is about.'],
  law: ['You keep the law when nobody is looking.', 'You keep the law, mostly.', 'The law is for when there is somebody there.', 'The law is a thing that happens to other people.'],
  loyalty: ['You do not leave your own.', 'You stand by people, if they stand by you.', 'You look to yourself first.', 'Everybody is for sale, and you got in early.'],
  faith: ['You are sure that somebody is keeping count.', 'You think that somebody may be keeping count.', 'If anybody is keeping count, they have said nothing.', 'Nobody is keeping count.'],
};
/** One's conscience, for the character sheet. */
export const conscienceWords = (v: Values): string[] => (Object.entries(KEEPS) as [Value, string[]][]).map(([k, w]) => w[v[k] >= 50 ? 0 : v[k] >= 20 ? 1 : v[k] >= -15 ? 2 : 3]);
