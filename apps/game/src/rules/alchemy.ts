/**
 * The matter of alchemy (docs/design/alchemy.md, Stage A1): the effects, and every ingredient with
 * its effects (one to four, each with a strength from 1 to 5) and its toxicity.
 *
 * - **Plants:** every plant of the field guide (core nature/flora.ts) is an ingredient, its effects
 *   worked out from the words of its written uses (`fromUses`), save the few written by hand
 *   (`BY_HAND`) where the words mislead or say too little. A plant with no use but timber, dye or
 *   craft has one weak effect by its kind.
 * - **Minerals and salts** (`MINERALS`), bought at the apothecary (and mined, in A4).
 * - **Beasts' parts** (`PARTS`): the items butchery and the hunt already give.
 */
import { PLANTS, type Plant } from '@worldforge/core/nature/flora';
import type { PoisonType } from '../actors/health';

/** An effect of alchemy: good or ill, and its words. */
export interface AlchEffect {
  id: string;
  name: string;
  ill: boolean;
  /** What it does, in words (for the telling). */
  does: string;
}

export const ALCH_EFFECTS: AlchEffect[] = [
  { id: 'mend', name: 'mending', ill: false, does: 'wounds close' },
  { id: 'staunch', name: 'staunching', ill: false, does: 'bleeding slows and stops' },
  { id: 'ease', name: 'easing', ill: false, does: 'pain eases' },
  { id: 'fever', name: 'cooling fever', ill: false, does: 'a fever falls' },
  { id: 'chest', name: 'soothing the chest', ill: false, does: 'a cough and a sore chest ease' },
  { id: 'gut', name: 'settling the gut', ill: false, does: 'a sick stomach settles' },
  { id: 'purge', name: 'purging', ill: false, does: 'the gut is emptied of what is in it' },
  { id: 'cleanse', name: 'cleansing', ill: false, does: 'wounds are kept from festering' },
  { id: 'antidote', name: 'drawing poison', ill: false, does: 'venom and poison are drawn out' },
  { id: 'nourish', name: 'nourishing', ill: false, does: 'it feeds' },
  { id: 'warm', name: 'warming', ill: false, does: 'warmth spreads through the body' },
  { id: 'cool', name: 'cooling', ill: false, does: 'the body cools' },
  { id: 'sleep', name: 'sleep', ill: false, does: 'drowsiness, then sleep' },
  { id: 'wake', name: 'waking', ill: false, does: 'tiredness lifts' },
  { id: 'calm', name: 'calming', ill: false, does: 'fear and worry ease' },
  { id: 'courage', name: 'courage', ill: false, does: 'the heart is lifted' },
  { id: 'wits', name: 'sharpening the wits', ill: false, does: 'the mind is clear and quick' },
  { id: 'nightsight', name: 'night sight', ill: false, does: 'the eyes see in the dark' },
  { id: 'strength', name: 'strengthening', ill: false, does: 'the body is stronger' },
  { id: 'visions', name: 'visions', ill: false, does: 'things unseen are glimpsed' },
  { id: 'ward', name: 'warding', ill: false, does: 'curses and the uncanny are kept off' },
  { id: 'quicken', name: 'quickening', ill: false, does: 'a child is likelier to come of a night together' },
  { id: 'barren', name: 'no consequences', ill: false, does: 'a child is less likely to come of a night together' },
  { id: 'sicken', name: 'sickening', ill: true, does: 'the stomach heaves' },
  { id: 'toxin', name: 'poison', ill: true, does: 'it harms within' },
  { id: 'numb', name: 'numbing', ill: true, does: 'the limbs grow numb and slow' },
  { id: 'blister', name: 'blistering', ill: true, does: 'it burns the skin' },
  { id: 'madness', name: 'raving', ill: true, does: 'the mind wanders and raves' },
  { id: 'hex', name: 'ill fortune', ill: true, does: 'it carries a curse well' },
];
export const ALCH_EFFECT = new Map(ALCH_EFFECTS.map((e) => [e.id, e]));

/**
 * What a point of each effect is worth (Stage A4b, prices by effect): the sought-after 10 (warding,
 * visions, keen sight, drawing poison), the strengthening 8 (courage, wits, strength), the common
 * remedies 6, the ill 5.
 */
export const EFFECT_PRICE: Record<string, number> = { ward: 10, visions: 10, nightsight: 10, antidote: 10, courage: 8, wits: 8, strength: 8 };
export const effectPrice = (id: string): number => EFFECT_PRICE[id] ?? (ALCH_EFFECT.get(id)?.ill ? 5 : 6);
/** An ingredient's strongest effect, by what it is worth (its strength times its price, as a common remedy's). */
const dearest = (effects: { id: string; str: number }[]): number => Math.max(...effects.map((e) => (e.str * effectPrice(e.id)) / 6));

/** An ingredient: what it is, its effects (strongest first), its toxicity (what eating a dose adds), and what it is worth. */
export interface Ingredient {
  id: string;
  /** "willow bark", "a handful of yarrow" (plural forms made by the item). */
  name: string;
  kind: 'plant' | 'mineral' | 'part';
  effects: { id: string; str: number }[];
  /** Toxicity a dose eaten raw adds (0 to 100). */
  tox: number;
  /** Copper, fresh (dried and minerals as they are). */
  value: number;
  /** The field guide's plant (for plants). */
  plant?: string;
  /** An item it is already (salt, lime, venom), for minerals and parts that have one. */
  item?: string;
  /** What its poison is (Stage A3): the kind of harm its poison effect does in the body. */
  poison?: PoisonType;
}

/** Hand-written effects for the plants whose words mislead or say too little. */
const BY_HAND: Record<string, [string, number][]> = {
  hawthorn: [['strength', 3], ['quicken', 2]],
  'date palm': [['quicken', 3], ['nourish', 1]],
  'wild wheat': [['quicken', 2], ['nourish', 1]],
  feverfew: [['fever', 3], ['ease', 3], ['barren', 2]],
  'water lily': [['calm', 3], ['barren', 3]],
  willow: [['ease', 3], ['fever', 2]],
  'arctic willow': [['ease', 3], ['nourish', 1]],
  birch: [['ease', 2], ['wake', 1]],
  poppy: [['ease', 4], ['sleep', 3], ['toxin', 2]],
  foxglove: [['toxin', 5], ['strength', 1]],
  yarrow: [['staunch', 4], ['mend', 1]],
  comfrey: [['mend', 4], ['ease', 1]],
  valerian: [['sleep', 3], ['calm', 2]],
  garlic: [['cleanse', 3], ['ward', 2], ['nourish', 1]],
  kingsfoil: [['antidote', 4], ['cleanse', 3], ['wits', 2]],
  'fly agaric': [['visions', 4], ['madness', 3], ['sleep', 2], ['toxin', 2]],
  'death cap': [['toxin', 5]],
  hemlock: [['numb', 4], ['toxin', 4]],
  wolfsbane: [['toxin', 5], ['ward', 3]],
  'deadly nightshade': [['toxin', 5], ['nightsight', 2]],
  mandrake: [['sleep', 4], ['toxin', 3], ['visions', 1]],
  'dreamspore puffball': [['sleep', 5], ['visions', 3], ['toxin', 1]],
  moonpetal: [['visions', 4], ['nightsight', 3]],
  emberbloom: [['warm', 5], ['courage', 1]],
  'snow lotus': [['fever', 4], ['chest', 3], ['mend', 2]],
  coca: [['wake', 3], ['nourish', 2], ['warm', 2]],
  aloe: [['mend', 3], ['cool', 2]],
  'sphagnum moss': [['cleanse', 3], ['staunch', 2]],
  mint: [['gut', 3], ['cool', 1]],
  hemp: [['ease', 2], ['calm', 2], ['visions', 1]],
  'drowning weed': [['chest', 2], ['calm', 1]],
  glowcap: [['nightsight', 2], ['nourish', 1]],
  'blight mould': [['toxin', 3], ['hex', 3], ['sicken', 2]],
  'gallows tree': [['hex', 4], ['blister', 2]],
  'saffron crocus': [['courage', 3], ['calm', 1]],
  'tea bush': [['wake', 2], ['calm', 1]],
  cacao: [['wake', 2], ['courage', 1], ['nourish', 1]],
  silverbark: [['wits', 3], ['ward', 2]],
  sweetgrass: [['ward', 2], ['calm', 2]],
  sage: [['chest', 2], ['ward', 2]],
  rowan: [['ward', 3], ['nourish', 1]],
  'desert rose': [['toxin', 4], ['numb', 2]],
  'strangler vine': [['numb', 3], ['toxin', 1]],
  juniper: [['barren', 3], ['cleanse', 2], ['gut', 1], ['ward', 1]],
};

/** What the words of a plant's uses give (medicine first, then poison, then magic, then food). */
const MEDICINE_WORDS: [RegExp, string][] = [
  [/bleed|staunch/, 'staunch'], [/pain|ache/, 'ease'], [/fever/, 'fever'], [/cough|throat|chest|colds|lung|mountain sickness/, 'chest'],
  [/stomach|bladder|gut/, 'gut'], [/wound|knit|bone|heal|salve|burns|dressing/, 'mend'], [/clean/, 'cleanse'], [/poison|venom|draws out/, 'antidote'],
  [/sleep|surgery/, 'sleep'], [/calm|nerve/, 'calm'], [/heart/, 'strength'], [/scurvy|hunger/, 'nourish'], [/warm|\bcold\b/, 'warm'],
  [/cheer|spirits/, 'courage'], [/eyes/, 'nightsight'], [/tonic/, 'wake'],
];
const POISON_WORDS: [RegExp, string][] = [[/numb|paralys/, 'numb'], [/blister/, 'blister'], [/rav|mad/, 'madness']];
const MAGIC_WORDS: [RegExp, string][] = [
  [/ward|protect|drives off|spirits|evil|witches/, 'ward'], [/vision|seeing|reveal|dream/, 'visions'], [/wakes/, 'wits'], [/curse/, 'hex'], [/warms|fire/, 'warm'],
];

/** A plant's effects, worked out from the words of its uses. */
function fromUses(p: Plant): [string, number][] {
  const u = p.uses, out = new Map<string, number>();
  const add = (id: string, str: number) => out.set(id, Math.max(out.get(id) ?? 0, str));
  const med = (u.medicine ?? '').toLowerCase(), poi = (u.poison ?? '').toLowerCase(), mag = (u.magic ?? '').toLowerCase(), food = (u.food ?? '').toLowerCase();
  if (med) {
    const weak = /tiny|mild|spring/.test(med);
    for (const [re, id] of MEDICINE_WORDS) if (re.test(med)) add(id, weak ? 1 : 3);
  }
  if (poi) {
    const deadly = /kill|deadly|stops the heart|does not end|of days/.test(poi), mild = /mild/.test(poi);
    let named = false;
    for (const [re, id] of POISON_WORDS) if (re.test(poi)) {
      add(id, deadly ? 4 : 3);
      named = true;
    }
    if (deadly || mild || !named || /excess|bulb|arrow/.test(poi)) add('toxin', deadly ? 5 : mild ? 1 : 2);
  }
  if (mag) for (const [re, id] of MAGIC_WORDS) if (re.test(mag)) add(id, 1);
  if (food && !med && !poi) add('nourish', /excellent|prized|rich|silver/.test(food) ? 2 : 1);
  // No medicine, poison, magic or food: one weak effect by its kind (bark binds; leaves and stalks feed).
  if (!out.size) add(p.kind === 'tree' || p.kind === 'shrub' || p.kind === 'vine' ? 'staunch' : 'nourish', 1);
  return [...out.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
}

/** A plant's ingredient: the part an herbalist takes. */
function partName(p: Plant): string {
  const food = (p.uses.food ?? '').toLowerCase();
  if (p.kind === 'tree') return `${p.name} bark`;
  if (p.kind === 'shrub') return /berr|haws|sloes|grapes/.test(food) ? `${p.name} berries` : `${p.name} leaves`;
  if (p.kind === 'vine') return `${p.name} leaves`;
  if (p.kind === 'fungus') return `${p.name} caps`;
  return p.name;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, '_').replace(/^_|_$/g, '');

/** Toxicity of a dose: the ill effects', and a little for any strong medicine. */
function toxOf(effects: { id: string; str: number }[]): number {
  let t = 0;
  for (const e of effects) {
    if (e.id === 'toxin') t += e.str * 8;
    else if (ALCH_EFFECT.get(e.id)?.ill) t += e.str * 4;
    else if (e.str >= 4) t += 2;
  }
  return Math.min(60, t);
}

const plantIngredient = (p: Plant): Ingredient => {
  const effects = (BY_HAND[p.name] ?? fromUses(p)).map(([id, str]) => ({ id, str }));
  const rare = p.rarity === 'rare' ? 4 : p.rarity === 'uncommon' ? 2 : 1;
  // Worth by how rare it is and its dearest effect (Stage A4b).
  return { id: `plant:${slug(p.name)}`, name: partName(p), kind: 'plant', effects, tox: toxOf(effects), value: Math.max(1, Math.round(rare * dearest(effects) * 0.8)), plant: p.name };
};

/** Minerals and salts (bought at the apothecary; mined in A4). */
const MINERALS: Ingredient[] = ([
  ['salt', 'salt', [['gut', 1], ['purge', 1]], 'salt'],
  ['lime', 'quicklime', [['cleanse', 2], ['blister', 3]], 'lime'],
  ['charcoal', 'charcoal', [['antidote', 2], ['gut', 1]], 'charcoal'],
  ['sulphur', 'sulphur', [['cleanse', 2], ['ward', 2], ['toxin', 1]]],
  ['saltpetre', 'saltpetre', [['cool', 2], ['toxin', 1]]],
  ['alum', 'alum', [['staunch', 3], ['gut', 1]]],
  ['chalk', 'chalk', [['gut', 2]]],
  ['verdigris', 'copper green', [['cleanse', 3], ['toxin', 2], ['sicken', 1]]],
  ['quicksilver', 'quicksilver', [['toxin', 4], ['mend', 1], ['madness', 2]]],
  ['cinnabar', 'cinnabar', [['toxin', 3], ['ward', 2]]],
  ['iron_filings', 'iron filings', [['strength', 2], ['ward', 1]]],
  ['amber', 'amber', [['calm', 2], ['ward', 2]]],
] as [string, string, [string, number][], string?][]).map(([id, name, ef, item]) => {
  const effects = ef.map(([e, str]) => ({ id: e, str }));
  return { id: `min:${id}`, name, kind: 'mineral' as const, effects, tox: toxOf(effects), value: Math.round(4 + dearest(effects) * 3), ...(item ? { item } : {}) };
});

/** Beasts' parts that are ingredients (the items they already are). */
const PARTS: Ingredient[] = ([
  ['venom', 'venom', [['toxin', 4], ['numb', 2]], 'venom'],
  ['antler', 'hartshorn', [['wake', 3], ['strength', 1]], 'antler'],
  ['scales', 'scales', [['ward', 2], ['mend', 1]], 'scales'],
  ['tooth', 'teeth', [['courage', 2]], 'tooth'],
  ['claw', 'claws', [['strength', 2]], 'claw'],
] as [string, string, [string, number][], string][]).map(([id, name, ef, item]) => {
  const effects = ef.map(([e, str]) => ({ id: e, str }));
  return { id: `part:${id}`, name, kind: 'part' as const, effects, tox: toxOf(effects), value: 6, item };
});

/**
 * The poisons of the ingredients (Stage A3): the deadly plants by what they are (the nightshades,
 * wolfsbane, hemlock, foxglove and yew of the nerves; the death cap and the moulds of the gut), the
 * minerals of the gut, venom of the blood; the rest of the plants, of the gut.
 */
const NERVE_POISON = /wolfsbane|hemlock|nightshade|belladonna|mandrake|poppy|foxglove|yew|agaric|dreamspore|desert rose|henbane|datura/;
export function poisonOf(i: Pick<Ingredient, 'id' | 'name' | 'kind'>): PoisonType {
  if (i.id === 'part:venom') return 'blood';
  if (i.kind === 'plant' && NERVE_POISON.test(i.name)) return 'nerve';
  return 'gut';
}

export const INGREDIENTS: Ingredient[] = [...PLANTS.map(plantIngredient), ...MINERALS, ...PARTS].map((i) => (i.effects.some((e) => e.id === 'toxin') ? { ...i, poison: poisonOf(i) } : i));
export const INGREDIENT = new Map(INGREDIENTS.map((i) => [i.id, i]));
/** The ingredient a plant of the field guide gives. */
export const plantIngredientId = (plant: string): string => `plant:${slug(plant)}`;
/** The ingredient an item already is (salt, lime, venom...), by its def. */
export const INGREDIENT_OF_DEF = new Map(INGREDIENTS.filter((i) => i.item).map((i) => [i.item!, i.id]));

/** How much of its strength a dried plant keeps. */
export const DRIED_SHARE = 0.75;
/** How many of an ingredient's effects Herbalism (plants) or Alchemy (minerals, parts) tells, at a skill. */
export const effectsKnownAt = (skill: number): number => (skill >= 65 ? 4 : skill >= 45 ? 3 : skill >= 25 ? 2 : skill >= 10 ? 1 : 0);
