/**
 * Attraction (docs/design/characters.md, Attraction; backlog C6 and C7): who is drawn to whom, and
 * how much. Pure rules on actors; the game asks them (game/town/attraction.ts) where they matter.
 *
 * - **Tastes.** Each person (and the wanderer) is drawn to men, women, both or neither, rolled from
 *   who they are (the same every time); to someone near their own age (how near, their own); more or
 *   less to their own folk; and they like one or two things in looks, and may be put off by one
 *   (C7: height, build, a beard or a clean-shaven face, long or shorn hair, scars, fine clothes,
 *   armour, rough clothes).
 * - **Appeal** (`appeal`), from -1 to 1: none at all where either is under 18 or one is not drawn
 *   to the other's sex, save that looks a person dislikes put them off a little whatever their
 *   tastes; for one drawn to the other, a spark of its own between the two, by age and folk, and
 *   more for each thing liked, less for each disliked.
 *
 * Nothing here is shown as a number: the game speaks of it in hints (game/town/attraction.ts).
 * Proposed numbers, to tune in play.
 */
import { hashString, mulberry32 } from '@worldforge/core/gen/rng';
import type { Actor } from '../actors/actor';
import { Body, Identity } from '../actors/components';
import { Inventory } from '../actors/items/inventory';
import { clothesLook } from '../actors/items/soil';
import { defOf } from '../actors/items/item';
import { folkOf } from '../actors/data/folk';

/** The things in looks that some like and some do not (C7). */
export type Feature = 'tall' | 'short' | 'slender' | 'strong' | 'stout' | 'bearded' | 'clean-shaven' | 'long hair' | 'shorn' | 'scarred' | 'finery' | 'armour' | 'rough clothes';

export const FEATURES: readonly Feature[] = ['tall', 'short', 'slender', 'strong', 'stout', 'bearded', 'clean-shaven', 'long hair', 'shorn', 'scarred', 'finery', 'armour', 'rough clothes'];

/** Each feature in words, as a taste for it ("taken with the tall"; "put off by scars"). */
export const FEATURE_WORDS: Record<Feature, string> = {
  tall: 'the tall', short: 'the short', slender: 'the slender', strong: 'the strongly built', stout: 'the stout',
  bearded: 'a beard', 'clean-shaven': 'a clean-shaven face', 'long hair': 'long hair', shorn: 'a shorn head', scarred: 'scars',
  finery: 'fine clothes', armour: 'armour', 'rough clothes': 'rough clothes',
};

/** Features that cannot both be liked, or one liked and the other disliked, by one person. */
const OPPOSED: [Feature, Feature][] = [['tall', 'short'], ['slender', 'stout'], ['bearded', 'clean-shaven'], ['long hair', 'shorn'], ['finery', 'rough clothes']];
const opposed = (a: Feature, b: Feature) => a === b || OPPOSED.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

export type DrawnTo = 'men' | 'women' | 'both' | 'none';

export interface Tastes {
  drawnTo: DrawnTo;
  likes: Feature[];
  dislikes: Feature[];
  /** How many years apart in age still draw them fully. */
  ageSpan: number;
  /** How much they are drawn to folk not their own (0 to 1). */
  otherFolk: number;
}

/** The youngest age at which anyone is drawn to anyone, or drawn to. */
export const ADULT = 18;

/**
 * A person's tastes, rolled from a key of their own (their id and the world's seed) and their sex:
 * most are drawn to the other sex, some to their own, some to both, a few to neither.
 */
export function tastesOf(key: string, female: boolean): Tastes {
  const r = mulberry32(hashString(`taste#${key}`));
  r();
  r();
  const x = r();
  const other: DrawnTo = female ? 'men' : 'women', same: DrawnTo = female ? 'women' : 'men';
  const drawnTo: DrawnTo = x < 0.82 ? other : x < 0.89 ? same : x < 0.95 ? 'both' : 'none';
  const pick = (from: Feature[]): Feature => from[Math.floor(r() * from.length) % from.length];
  const likes: Feature[] = [];
  const nLikes = r() < 0.5 ? 2 : 1;
  for (let i = 0; i < nLikes; i++) {
    const free = FEATURES.filter((f) => !likes.some((l) => opposed(l, f)));
    if (free.length) likes.push(pick(free));
  }
  const dislikes: Feature[] = [];
  if (r() < 0.6) {
    const free = FEATURES.filter((f) => !likes.some((l) => opposed(l, f)));
    if (free.length) dislikes.push(pick(free));
  }
  return { drawnTo, likes, dislikes, ageSpan: 6 + Math.floor(r() * 16), otherFolk: 0.25 + r() * 0.75 };
}

/** What shows of a person's looks: their sex, age, folk, and the features of C7 that they have now. */
export interface Looks {
  female: boolean;
  age: number;
  folk: string;
  features: Feature[];
}

/** A person's looks as they are now (their body, hair and beard, scars and what they wear). */
export function looksOf(a: Actor, age?: number): Looks {
  const id = a.get(Identity)?.d, body = a.get(Body), female = !!id?.female;
  const f: Feature[] = [];
  if (body) {
    const mid = folkOf(id?.folk ?? '').height[female ? 1 : 0];
    if (body.d.heightCm >= mid * 1.05) f.push('tall');
    else if (body.d.heightCm <= mid * 0.95) f.push('short');
    const t = body.type.id;
    f.push(t === 'ectomorph' ? 'slender' : t === 'endomorph' ? 'stout' : 'strong');
    if (!female) f.push(body.d.beard === 'none' ? 'clean-shaven' : 'bearded');
    if (body.d.hairStyle === 'bald' || body.d.hairStyle === 'shaved') f.push('shorn');
    else if (/long|braid|plait|tail|bun/.test(body.d.hairStyle)) f.push('long hair');
    if (body.scars.length) f.push('scarred');
  }
  const inv = a.get(Inventory);
  if (inv) {
    const worn = inv.worn();
    if (worn.some((i) => defOf(i).kind === 'armour' && defOf(i).wear?.layer !== 'under')) f.push('armour');
    const outer = worn.filter((i) => defOf(i).kind === 'clothing' && defOf(i).wear?.layer !== 'under');
    const look = clothesLook(inv);
    if (outer.some((i) => i.quality === 'fine' || i.quality === 'masterwork') && !look) f.push('finery');
    else if (look === 'filthy' || look === 'stained' || outer.some((i) => i.quality === 'poor' || i.condition < 40)) f.push('rough clothes');
  }
  return { female, age: age ?? id?.age ?? 30, folk: id?.folk ?? '', features: f };
}

/** How a person of some tastes is drawn to another (-1 to 1), and the features that move it. */
export function appeal(t: Tastes, taster: Pick<Looks, 'female' | 'age' | 'folk'>, other: Looks, pairKey: string): { v: number; liked: Feature[]; disliked: Feature[] } {
  const none = { v: 0, liked: [] as Feature[], disliked: [] as Feature[] };
  if (taster.age < ADULT || other.age < ADULT) return none;
  const drawn = t.drawnTo === 'both' || (t.drawnTo === 'men' && !other.female) || (t.drawnTo === 'women' && other.female);
  const liked = drawn ? t.likes.filter((f) => other.features.includes(f)) : [];
  const disliked = t.dislikes.filter((f) => other.features.includes(f));
  let v = 0;
  if (drawn) {
    const spark = ((hashString(`spark#${pairKey}`) % 1000) / 1000) * 2 - 1;
    const age = Math.max(0, 1 - Math.max(0, Math.abs(taster.age - other.age) - t.ageSpan) / 15);
    const folk = !taster.folk || !other.folk || taster.folk === other.folk ? 1 : t.otherFolk;
    v = (0.25 + 0.2 * spark) * age * folk + 0.25 * liked.length;
  }
  v -= (drawn ? 0.25 : 0.15) * disliked.length;
  return { v: Math.max(-1, Math.min(1, v)), liked, disliked };
}

/** Tastes in words, for the character sheet ("Drawn to women; taken with the tall and fine clothes; put off by scars."). */
export function tastesWords(t: Tastes): string {
  const and = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0]);
  const who = t.drawnTo === 'both' ? 'Drawn to men and women alike' : t.drawnTo === 'none' ? 'Drawn to no one in particular' : `Drawn to ${t.drawnTo}`;
  const parts = [who];
  if (t.drawnTo !== 'none' && t.likes.length) parts.push(`taken with ${and(t.likes.map((f) => FEATURE_WORDS[f]))}`);
  if (t.dislikes.length) parts.push(`put off by ${and(t.dislikes.map((f) => FEATURE_WORDS[f]))}`);
  return `${parts.join('; ')}.`;
}
