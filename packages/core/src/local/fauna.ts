/**
 * The animals of the local map (docs/design/npcs.md, Animals; Stage 2): the species that live
 * about a place, wild, kept and in the streets, with what the game needs to bring them to life:
 * their body plan, size, temperament, diet, how they go about (alone, in pairs, herds, packs or
 * flocks), when they are about, how fast they go, how keen their senses are and how near they let
 * anything come before they flee; where they live (the bestiary's habitats, nature/habitat.ts);
 * and what can be taken from them.
 *
 * Wild species that the regional bestiary names (nature/bestiary.ts) come only where the bestiary
 * has them; the everyday ones (hares, foxes, crows, sparrows) wherever their habitats are.
 * Deterministic: no Math.random.
 */
import type { Habitat, Region } from '../nature/habitat';
import { fit } from '../nature/habitat';
import { FACINGS } from './tiles';

export type BodyPlan = 'quad' | 'small' | 'bird' | 'serpent' | 'biped';
export type AnimalSize = 'tiny' | 'small' | 'medium' | 'large' | 'huge';
/** How it takes to people and other beasts: tame (lets people near), timid and skittish (flee early), wary (keeps away), aggressive (holds its ground, threatens). */
export type Temper = 'tame' | 'timid' | 'skittish' | 'wary' | 'aggressive';
export type Diet = 'grazer' | 'browser' | 'seeds' | 'omnivore' | 'predator' | 'scavenger';
export type Active = 'day' | 'night' | 'dusk' | 'any';
export type Home = 'wild' | 'kept' | 'street' | 'under';

/** What harms a monster most (docs/design/monsters.md): a silver blade, fire (a burning torch), or common iron (the fey). */
export type Bane = 'silver' | 'fire' | 'iron';
/** The places below the land a monster lives in (worker/fauna.ts). */
export type Below = 'sewer' | 'crypt' | 'cave' | 'deep';

/**
 * A monster's nature: what it is, what harms it most (a great advantage to know, never the only
 * way), whether common weapons harm it little (warded), whether it mends its wounds (unless struck
 * with its bane), where it lives below, and what the learned and the hunters say of it.
 */
export interface Monster {
  /** A construct: a golem animated by a mage (apps/game docs/design/magic.md, Stage M10); none in the wild. An elemental: called by a mage (Stage M15); none in the wild. */
  kind: 'undead' | 'cursed' | 'giant' | 'beast' | 'vermin' | 'construct' | 'elemental' | 'fey';
  weak: Bane[];
  warded?: boolean;
  regrows?: boolean;
  below?: Below[];
  lore: string;
  /** What it leaves behind, for a hunter reading the ground ("a grave dug open from below"). */
  signs: string;
  /** In the deep: the kinds of cavern it lives in ('tunnel': a tunnel's stopping places); all, if not said. */
  caverns?: string[];
  /**
   * How dangerous it is to one starting out (from play, 4 December 2026): 1 the sewers' top level
   * (rats, leeches, kobolds), 2 their cisterns and the warrens below (goblins, the drowned), 3 (or
   * unsaid) the rest. The sewers keep to it level by level (worker/fauna.ts, `monstersBelow`).
   */
  tier?: 1 | 2 | 3;
}

export interface Species {
  id: string;
  name: string;
  plural: string;
  plan: BodyPlan;
  size: AnimalSize;
  temper: Temper;
  diet: Diet;
  /** How many go about together (1, 1: alone), and whether they keep together as a herd or flock. */
  group: [number, number];
  herd?: boolean;
  /** When it is about (asleep in cover the rest of the time). */
  active: Active;
  /** Seconds a step takes walking; running is twice as fast. */
  step: number;
  /** How far (tiles) it sees, hears (as a hearing to compare with a noise's loudness) and smells. */
  sight: number;
  hearing: number;
  smell: number;
  /** How near (tiles) it lets a person come before it moves off. */
  flee: number;
  /** Birds: flies, perches in trees. Others: climbs trees, swims. */
  fly?: boolean;
  perch?: boolean;
  climbs?: boolean;
  swims?: boolean;
  /** Lives in the water and by it: never found out of reach of any. */
  atWater?: boolean;
  /** Sleeps through the winter. */
  winters?: boolean;
  /** What a hunter of it takes (predators): prey sizes. */
  prey?: AnimalSize[];
  /** Where it lives (wild), and how many groups to a chunk where it fits well. */
  habitats: Habitat[];
  home: Home;
  density: number;
  /** Keeps to its lair (a horror of the deep: U5): roused only there, and turns back if drawn far from it. */
  lair?: boolean;
  /** Taken in a snare. */
  snared?: boolean;
  /** What butchery gives: item ids from the game's item data, with how many. */
  yields: [string, number][];
  /** The bestiary's name for it, where it is the bestiary's (it lives only where the bestiary has it). */
  bestiary?: string;
  /** Its colour (placeholder and art tint), and its noise in words. */
  colour: string;
  call?: string;
  /** For the artist (TILESET.md). */
  art: string;
  /** A monster (docs/design/monsters.md). */
  monster?: Monster;
}

const S = (id: string, name: string, plural: string, plan: BodyPlan, size: AnimalSize, temper: Temper, diet: Diet, group: [number, number], active: Active, step: number, senses: [number, number, number], flee: number, habitats: Habitat[], home: Home, density: number, yields: [string, number][], colour: string, art: string, o: Partial<Species> = {}): Species => ({
  id, name, plural, plan, size, temper, diet, group, active, step, sight: senses[0], hearing: senses[1], smell: senses[2], flee, habitats, home, density, yields, colour, art, ...o,
});

const SMALL_MEAT: [string, number][] = [['raw_meat', 1], ['hide', 1]];
const DEER: [string, number][] = [['raw_meat', 8], ['hide', 1], ['antler', 1]];

export const SPECIES: Species[] = [
  // ---- Small game and the small wild ----
  S('hare', 'hare', 'hares', 'small', 'small', 'timid', 'grazer', [1, 1], 'dusk', 0.6, [10, 12, 6], 9, ['grass', 'farmland', 'temperate', 'arctic', 'arid'], 'wild', 0.5, SMALL_MEAT, '#9a7a52', 'A brown hare, long ears up, crouched or bounding.', { snared: true }),
  S('rabbit', 'rabbit', 'rabbits', 'small', 'small', 'timid', 'grazer', [2, 5], 'dusk', 0.6, [8, 12, 6], 7, ['grass', 'farmland', 'temperate', 'forest'], 'wild', 0.5, SMALL_MEAT, '#8c7a62', 'A grey-brown rabbit with a white scut.', { snared: true, herd: true }),
  S('squirrel', 'squirrel', 'squirrels', 'small', 'tiny', 'timid', 'seeds', [1, 1], 'day', 0.7, [10, 10, 4], 6, ['forest', 'boreal', 'temperate'], 'wild', 0.5, [['hide', 1]], '#a0522d', 'A red squirrel, bushy tail curled over its back.', { climbs: true, snared: true }),
  S('fox', 'fox', 'foxes', 'quad', 'small', 'wary', 'predator', [1, 1], 'night', 0.8, [12, 14, 14], 12, ['forest', 'temperate', 'farmland', 'grass', 'boreal', 'arctic'], 'wild', 0.15, [['hide', 1]], '#c0602a', 'A red fox with a white-tipped brush.', { prey: ['tiny', 'small'] }),
  S('badger', 'badger', 'badgers', 'quad', 'small', 'wary', 'omnivore', [1, 1], 'night', 1.1, [6, 10, 14], 8, ['forest', 'temperate'], 'wild', 0.1, SMALL_MEAT, '#7a7a7a', 'A grey badger with a black-and-white striped face.'),
  S('roe_deer', 'roe deer', 'roe deer', 'quad', 'medium', 'timid', 'browser', [1, 3], 'dusk', 0.9, [14, 14, 12], 14, ['forest', 'temperate', 'farmland'], 'wild', 0.15, [['raw_meat', 5], ['hide', 1]], '#a0784a', 'A small reddish deer with a pale rump; the buck has short spiked antlers.', { herd: true }),
  // ---- The bestiary's beasts ----
  S('red_deer', 'red deer', 'red deer', 'quad', 'large', 'skittish', 'grazer', [3, 8], 'dusk', 0.9, [16, 14, 12], 16, ['forest', 'temperate', 'grass', 'boreal'], 'wild', 0.1, DEER, '#8a5a36', 'A red deer: the stag with branching antlers, the hinds without.', { herd: true, bestiary: 'red deer' }),
  S('elk', 'elk', 'elk', 'quad', 'large', 'wary', 'browser', [1, 3], 'dusk', 1.0, [12, 14, 12], 12, ['boreal', 'wetland', 'arctic'], 'wild', 0.06, DEER, '#5a4630', 'A towering dark deer with broad flat antlers and a hanging dewlap.', { herd: true, bestiary: 'elk', swims: true }),
  S('wild_horse', 'wild horse', 'wild horses', 'quad', 'large', 'skittish', 'grazer', [4, 10], 'day', 0.7, [18, 14, 12], 18, ['grass', 'arid'], 'wild', 0.06, [['raw_meat', 10], ['hide', 1]], '#8a6a40', 'A small, tough dun horse with a dark mane.', { herd: true, bestiary: 'wild horse' }),
  S('bison', 'bison', 'bison', 'quad', 'large', 'wary', 'grazer', [6, 14], 'day', 1.1, [12, 12, 12], 10, ['grass', 'arid'], 'wild', 0.05, [['raw_meat', 16], ['hide', 1], ['horn', 2]], '#4a3424', 'A great humped bison, shaggy at the shoulders, short curved horns.', { herd: true, bestiary: 'bison' }),
  S('aurochs', 'aurochs', 'aurochs', 'quad', 'large', 'aggressive', 'grazer', [3, 8], 'day', 1.0, [12, 12, 12], 8, ['grass', 'forest', 'temperate'], 'wild', 0.04, [['raw_meat', 16], ['hide', 1], ['horn', 2]], '#2a2420', 'Wild cattle black as soot, with lyre-shaped horns.', { herd: true, bestiary: 'aurochs' }),
  S('camel', 'camel', 'camels', 'quad', 'large', 'wary', 'browser', [2, 6], 'day', 1.0, [16, 10, 14], 10, ['arid'], 'wild', 0.04, [['raw_meat', 12], ['hide', 1]], '#b08a5a', 'A long-legged camel with a hump and a haughty face.', { herd: true, bestiary: 'camel' }),
  S('mountain_goat', 'mountain goat', 'mountain goats', 'quad', 'medium', 'skittish', 'browser', [3, 8], 'day', 0.8, [16, 12, 10], 14, ['mountain'], 'wild', 0.08, [['raw_meat', 5], ['hide', 1], ['horn', 2]], '#d8d0c0', 'A shaggy white goat with short black horns.', { herd: true, bestiary: 'mountain goat' }),
  S('boar', 'wild boar', 'wild boar', 'quad', 'medium', 'aggressive', 'omnivore', [2, 6], 'dusk', 0.9, [8, 12, 16], 6, ['forest', 'temperate', 'farmland'], 'wild', 0.07, [['raw_meat', 8], ['hide', 1], ['tusk', 2]], '#4a3a30', 'A bristled dark boar with tusks curving from its jaw.', { herd: true, bestiary: 'boar' }),
  S('beaver', 'beaver', 'beavers', 'small', 'small', 'timid', 'browser', [1, 3], 'dusk', 1.0, [6, 12, 10], 8, ['river', 'wetland', 'boreal'], 'wild', 0.08, [['raw_meat', 2], ['hide', 1]], '#6a4a2a', 'A brown beaver with a flat scaly tail.', { swims: true, bestiary: 'beaver', snared: true }),
  S('wolverine', 'wolverine', 'wolverines', 'quad', 'small', 'aggressive', 'predator', [1, 1], 'any', 1.0, [8, 12, 16], 6, ['boreal', 'arctic', 'mountain'], 'wild', 0.02, [['hide', 1]], '#3a2a20', 'A squat dark wolverine with a pale band along its flank.', { prey: ['tiny', 'small'], bestiary: 'wolverine' }),
  S('wolf', 'wolf', 'wolves', 'quad', 'medium', 'wary', 'predator', [3, 7], 'dusk', 0.7, [16, 16, 20], 16, ['forest', 'boreal', 'grass', 'mountain', 'arctic'], 'wild', 0.02, [['hide', 1], ['tooth', 2]], '#8a8a86', 'A grey wolf, lean and long-legged, its tail low.', { herd: true, prey: ['small', 'medium', 'large'], bestiary: 'wolf', call: 'a wolf howling' }),
  S('lynx', 'lynx', 'lynxes', 'quad', 'small', 'wary', 'predator', [1, 1], 'night', 0.8, [16, 14, 12], 14, ['boreal', 'forest', 'mountain'], 'wild', 0.02, [['hide', 1]], '#b09a70', 'A tufted-eared spotted lynx with a short black-tipped tail.', { prey: ['tiny', 'small'], climbs: true, bestiary: 'lynx' }),
  S('mountain_lion', 'mountain lion', 'mountain lions', 'quad', 'medium', 'wary', 'predator', [1, 1], 'dusk', 0.8, [16, 14, 12], 14, ['mountain', 'forest', 'arid'], 'wild', 0.01, [['hide', 1], ['claw', 4]], '#b8925a', 'A tawny long-tailed cat of the crags.', { prey: ['small', 'medium'], climbs: true, bestiary: 'mountain lion' }),
  S('brown_bear', 'brown bear', 'brown bears', 'quad', 'large', 'wary', 'omnivore', [1, 1], 'day', 1.2, [8, 12, 20], 10, ['forest', 'boreal', 'mountain'], 'wild', 0.015, [['raw_meat', 20], ['hide', 1], ['claw', 4]], '#5a3a22', 'A great shaggy brown bear with a hump at the shoulders.', { winters: true, prey: ['small', 'medium'], bestiary: 'brown bear', call: 'a bear grunting' }),
  S('lion', 'lion', 'lions', 'quad', 'large', 'aggressive', 'predator', [3, 6], 'dusk', 0.8, [16, 14, 14], 12, ['grass', 'arid', 'tropical'], 'wild', 0.01, [['hide', 1], ['claw', 4]], '#c8a060', 'A maned lion, or a sleek lioness.', { herd: true, prey: ['medium', 'large'], bestiary: 'lion', call: 'a lion roaring' }),
  S('tiger', 'tiger', 'tigers', 'quad', 'large', 'wary', 'predator', [1, 1], 'night', 0.8, [14, 14, 14], 12, ['jungle', 'tropical', 'wetland'], 'wild', 0.008, [['hide', 1], ['claw', 4]], '#d07a2a', 'A striped tiger, orange and black.', { prey: ['medium', 'large'], swims: true, bestiary: 'tiger' }),
  S('hyena', 'hyena', 'hyenas', 'quad', 'medium', 'wary', 'scavenger', [3, 8], 'night', 0.8, [12, 16, 18], 12, ['grass', 'arid', 'tropical'], 'wild', 0.02, [['hide', 1]], '#9a8a6a', 'A spotted hyena, high-shouldered, with a heavy jaw.', { herd: true, prey: ['small', 'medium'], bestiary: 'hyena', call: 'hyenas whooping' }),
  S('elephant', 'elephant', 'elephants', 'quad', 'huge', 'wary', 'browser', [3, 8], 'day', 1.0, [10, 16, 18], 10, ['tropical', 'grass', 'jungle'], 'wild', 0.02, [['raw_meat', 40], ['hide', 1], ['tusk', 2]], '#8a8a8a', 'A great grey elephant with trunk and tusks (a picture two tiles across).', { herd: true, bestiary: 'elephant', call: 'an elephant trumpeting' }),
  S('crocodile', 'crocodile', 'crocodiles', 'serpent', 'large', 'aggressive', 'predator', [1, 1], 'any', 1.4, [10, 10, 10], 4, ['river', 'wetland'], 'wild', 0.08, [['raw_meat', 10], ['hide', 1], ['tooth', 4]], '#4a5a30', 'A long armoured crocodile, low to the ground.', { prey: ['small', 'medium', 'large'], swims: true, atWater: true, bestiary: 'crocodile' }),
  S('viper', 'viper', 'vipers', 'serpent', 'tiny', 'aggressive', 'predator', [1, 1], 'day', 1.5, [4, 6, 8], 2, ['arid', 'grass', 'temperate', 'tropical'], 'wild', 0.05, [['venom', 1]], '#6a6a3a', 'A small zigzag-backed viper, coiled or gliding.', { prey: ['tiny'], bestiary: 'viper' }),
  S('seal', 'seal', 'seals', 'small', 'medium', 'timid', 'predator', [2, 6], 'day', 1.6, [10, 12, 10], 10, ['coast', 'arctic'], 'wild', 0.05, [['raw_meat', 6], ['hide', 1]], '#6a6a70', 'A sleek grey seal hauled out on the shore.', { herd: true, swims: true, bestiary: 'seal', prey: ['tiny'] }),
  // ---- Of the cold, the desert, the marsh and the jungle, and of the New World (backlog N57) ----
  S('arctic_hare', 'arctic hare', 'arctic hares', 'small', 'small', 'timid', 'grazer', [1, 6], 'dusk', 0.6, [12, 12, 6], 9, ['arctic', 'ice'], 'wild', 0.4, SMALL_MEAT, '#e8e8ec', 'A thick-furred white hare with black ear-tips, hunched against the wind.', { snared: true, bestiary: 'arctic hare' }),
  S('arctic_fox', 'arctic fox', 'arctic foxes', 'quad', 'small', 'wary', 'predator', [1, 2], 'any', 0.8, [12, 16, 16], 10, ['arctic', 'ice'], 'wild', 0.1, [['hide', 1]], '#eceef0', 'A small round-eared white fox with a great brush.', { prey: ['tiny', 'small'], bestiary: 'arctic fox', call: 'an arctic fox yapping' }),
  S('reindeer', 'reindeer', 'reindeer', 'quad', 'large', 'skittish', 'grazer', [8, 20], 'day', 0.9, [14, 14, 14], 14, ['arctic', 'boreal'], 'wild', 0.06, DEER, '#8a7a68', 'A grey-brown deer with a pale neck and long swept antlers, stag and hind alike.', { herd: true, swims: true, bestiary: 'reindeer', call: 'the click of many hooves' }),
  S('ice_bear', 'ice bear', 'ice bears', 'quad', 'large', 'aggressive', 'predator', [1, 1], 'any', 1.1, [14, 12, 24], 10, ['ice', 'arctic', 'coast'], 'wild', 0.012, [['raw_meat', 24], ['hide', 1], ['claw', 4]], '#ece8d8', 'A huge yellow-white bear, long in the neck, black at the nose.', { swims: true, prey: ['medium', 'large'], bestiary: 'ice bear', call: 'a bear huffing' }),
  S('grizzly_bear', 'grizzly bear', 'grizzly bears', 'quad', 'large', 'aggressive', 'omnivore', [1, 1], 'day', 1.1, [8, 12, 20], 10, ['forest', 'boreal', 'mountain', 'grass'], 'wild', 0.012, [['raw_meat', 24], ['hide', 1], ['claw', 4]], '#7a5c3c', 'A massive hump-shouldered bear, its brown coat grizzled with silver.', { winters: true, prey: ['small', 'medium'], bestiary: 'grizzly bear', call: 'a bear grunting' }),
  S('bobcat', 'bobcat', 'bobcats', 'quad', 'small', 'wary', 'predator', [1, 1], 'dusk', 0.8, [16, 14, 12], 14, ['forest', 'temperate', 'arid', 'mountain'], 'wild', 0.03, [['hide', 1]], '#a87c4c', 'A stocky spotted cat with a bobbed black-tipped tail.', { prey: ['tiny', 'small'], climbs: true, bestiary: 'bobcat', call: 'a bobcat screaming' }),
  S('fennec_fox', 'fennec fox', 'fennec foxes', 'quad', 'small', 'timid', 'omnivore', [1, 4], 'night', 0.6, [12, 20, 12], 12, ['arid'], 'wild', 0.12, [['hide', 1]], '#e0c08a', 'A tiny sand-coloured fox, all ears.', { prey: ['tiny'], bestiary: 'fennec fox' }),
  S('python', 'python', 'pythons', 'serpent', 'medium', 'wary', 'predator', [1, 1], 'dusk', 1.6, [6, 6, 14], 3, ['jungle', 'tropical', 'wetland'], 'wild', 0.05, [['raw_meat', 4], ['hide', 1]], '#8a7238', 'A long heavy snake blotched brown and gold.', { prey: ['tiny', 'small', 'medium'], climbs: true, swims: true, bestiary: 'python' }),
  S('great_serpent', 'great serpent', 'great serpents', 'serpent', 'huge', 'aggressive', 'predator', [1, 1], 'any', 1.4, [8, 8, 16], 4, ['jungle', 'wetland'], 'wild', 0.04, [['raw_meat', 16], ['hide', 1], ['tooth', 2]], '#4e5c32', 'A snake thick as a man\'s waist, dark green, ringed with black.', { prey: ['small', 'medium', 'large'], climbs: true, swims: true, atWater: true, bestiary: 'great serpent' }),
  S('hippopotamus', 'hippopotamus', 'hippopotamuses', 'quad', 'huge', 'aggressive', 'grazer', [3, 8], 'any', 1.0, [8, 12, 12], 6, ['river', 'wetland'], 'wild', 0.15, [['raw_meat', 30], ['hide', 1], ['tusk', 2]], '#7a6468', 'A vast grey-purple barrel of a beast on short legs, all mouth (a picture two tiles across).', { herd: true, swims: true, atWater: true, bestiary: 'hippopotamus', call: 'a hippopotamus bellowing' }),
  S('monkey', 'monkey', 'monkeys', 'small', 'small', 'skittish', 'omnivore', [5, 14], 'day', 0.6, [16, 14, 6], 6, ['jungle', 'tropical'], 'wild', 0.12, [['hide', 1]], '#6e5234', 'A small brown long-tailed monkey with a pale face.', { herd: true, climbs: true, bestiary: 'monkey', call: 'monkeys chattering' }),
  S('baboon', 'baboon', 'baboons', 'quad', 'medium', 'aggressive', 'omnivore', [6, 16], 'day', 0.8, [16, 14, 10], 7, ['grass', 'arid', 'tropical', 'mountain'], 'wild', 0.03, [['hide', 1], ['tooth', 2]], '#8a7c58', 'An olive-brown dog-faced ape on all fours, maned at the shoulders.', { herd: true, climbs: true, prey: ['tiny'], bestiary: 'baboon', call: 'baboons barking' }),
  S('gorilla', 'gorilla', 'gorillas', 'biped', 'large', 'wary', 'browser', [3, 7], 'day', 1.1, [12, 12, 12], 7, ['jungle'], 'wild', 0.02, [['raw_meat', 12], ['hide', 1]], '#3a3638', 'A black, heavy-shouldered great ape leaning on its knuckles; the old male silver at the back.', { herd: true, bestiary: 'gorilla', call: 'a drumming, as of fists on a chest' }),
  // ---- Wild birds ----
  S('sparrow', 'sparrow', 'sparrows', 'bird', 'tiny', 'skittish', 'seeds', [4, 10], 'day', 0.5, [10, 10, 2], 5, ['farmland', 'temperate', 'grass', 'forest'], 'wild', 0.25, [], '#8a6a4a', 'A small brown sparrow; flying, wings out.', { fly: true, perch: true, herd: true, call: 'sparrows chirping' }),
  S('crow', 'crow', 'crows', 'bird', 'small', 'wary', 'scavenger', [3, 8], 'day', 0.6, [16, 12, 4], 10, ['farmland', 'temperate', 'forest', 'grass', 'boreal'], 'wild', 0.25, [['feathers', 1]], '#1e1e24', 'A black crow; flying, wings out.', { fly: true, perch: true, herd: true, call: 'crows cawing' }),
  S('raven', 'raven', 'ravens', 'bird', 'small', 'wary', 'scavenger', [1, 2], 'day', 0.6, [18, 12, 6], 12, ['boreal', 'mountain', 'arctic', 'forest'], 'wild', 0.08, [['feathers', 1]], '#141418', 'A great black raven with a heavy beak; flying, wings out.', { fly: true, perch: true, bestiary: 'raven', call: 'a raven croaking' }),
  S('pheasant', 'pheasant', 'pheasants', 'bird', 'small', 'timid', 'seeds', [1, 4], 'day', 0.7, [10, 12, 4], 7, ['farmland', 'temperate', 'forest'], 'wild', 0.15, [['raw_meat', 1], ['feathers', 1]], '#a0502a', 'A long-tailed pheasant, the cock bronze with a green head.', { fly: true, snared: true }),
  S('duck', 'wild duck', 'wild ducks', 'bird', 'small', 'skittish', 'seeds', [3, 10], 'day', 0.7, [12, 12, 4], 10, ['wetland', 'river', 'coast'], 'wild', 0.3, [['raw_meat', 1], ['feathers', 1]], '#5a6a3a', 'A mallard: the drake green-headed, the duck brown; swimming or flying.', { fly: true, swims: true, herd: true, call: 'ducks quacking', snared: true }),
  S('heron', 'heron', 'herons', 'bird', 'medium', 'wary', 'predator', [1, 1], 'day', 0.9, [16, 10, 4], 14, ['wetland', 'river', 'coast'], 'wild', 0.08, [['feathers', 1]], '#9a9aa4', 'A tall grey heron standing in the shallows; flying, neck drawn back.', { fly: true, prey: ['tiny'] }),
  S('gull', 'gull', 'gulls', 'bird', 'small', 'wary', 'scavenger', [4, 12], 'day', 0.6, [14, 10, 4], 8, ['coast'], 'wild', 0.4, [['feathers', 1]], '#e0e0e0', 'A white gull with grey wings; flying, wings out.', { fly: true, herd: true, call: 'gulls crying' }),
  S('owl', 'owl', 'owls', 'bird', 'small', 'wary', 'predator', [1, 1], 'night', 0.7, [18, 18, 2], 10, ['forest', 'boreal', 'temperate', 'farmland'], 'wild', 0.06, [['feathers', 1]], '#8a7a62', 'A round-faced owl; flying, wings out.', { fly: true, perch: true, prey: ['tiny'], call: 'an owl hooting' }),
  S('hawk', 'hawk', 'hawks', 'bird', 'small', 'wary', 'predator', [1, 1], 'day', 0.5, [24, 10, 2], 14, ['grass', 'farmland', 'forest', 'temperate', 'arid', 'mountain'], 'wild', 0.05, [['feathers', 1]], '#7a5a3a', 'A brown hawk; soaring, wings spread.', { fly: true, perch: true, prey: ['tiny', 'small'], call: 'a hawk screaming' }),
  // ---- Kept ----
  S('cattle', 'cow', 'cattle', 'quad', 'large', 'tame', 'grazer', [3, 10], 'day', 1.1, [10, 10, 10], 2, [], 'kept', 0, [['raw_meat', 14], ['hide', 1], ['horn', 2]], '#8a6a4a', 'A brown or dappled cow with short horns.', { herd: true, call: 'cattle lowing' }),
  S('sheep', 'sheep', 'sheep', 'quad', 'medium', 'tame', 'grazer', [5, 16], 'day', 1.0, [10, 10, 8], 3, [], 'kept', 0, [['raw_meat', 5], ['hide', 1]], '#e0dccc', 'A woolly sheep, white or brown, with a dark face.', { herd: true, call: 'sheep bleating' }),
  S('goat', 'goat', 'goats', 'quad', 'medium', 'tame', 'browser', [2, 8], 'day', 0.9, [10, 10, 8], 2, [], 'kept', 0, [['raw_meat', 4], ['hide', 1], ['horn', 2]], '#c8b89a', 'A goat with a beard and backswept horns.', { herd: true, call: 'goats bleating' }),
  S('pig', 'pig', 'pigs', 'quad', 'medium', 'tame', 'omnivore', [1, 4], 'day', 1.1, [6, 10, 14], 2, [], 'kept', 0, [['raw_meat', 8], ['hide', 1]], '#d8a0a0', 'A pink or spotted pig, snout to the ground.', { herd: true, call: 'pigs grunting' }),
  S('hen', 'hen', 'hens', 'bird', 'small', 'tame', 'seeds', [3, 10], 'day', 0.7, [8, 8, 2], 2, [], 'kept', 0, [['raw_meat', 1], ['feathers', 1]], '#c8a070', 'A brown hen pecking; a cockerel with a red comb.', { herd: true, call: 'hens clucking' }),
  S('goose', 'goose', 'geese', 'bird', 'medium', 'aggressive', 'grazer', [3, 8], 'day', 0.9, [10, 12, 4], 3, [], 'kept', 0, [['raw_meat', 3], ['feathers', 2]], '#e8e8e0', 'A white goose with an orange bill, neck out.', { herd: true, call: 'geese honking' }),
  S('farm_duck', 'duck', 'ducks', 'bird', 'small', 'tame', 'seeds', [3, 8], 'day', 0.8, [8, 8, 2], 2, [], 'kept', 0, [['raw_meat', 1], ['feathers', 1]], '#e6e2d2', 'A white farmyard duck with an orange bill, waddling.', { herd: true, swims: true, call: 'ducks quacking' }),
  S('horse', 'horse', 'horses', 'quad', 'large', 'tame', 'grazer', [1, 4], 'day', 0.8, [12, 12, 12], 2, [], 'kept', 0, [['raw_meat', 12], ['hide', 1]], '#6a4a2a', 'A bay, black or grey horse, saddled or not.', { call: 'a horse whinnying' }),
  S('donkey', 'donkey', 'donkeys', 'quad', 'medium', 'tame', 'grazer', [1, 2], 'day', 1.0, [10, 12, 10], 2, [], 'kept', 0, [['raw_meat', 6], ['hide', 1]], '#8a8070', 'A grey donkey with long ears and a dark cross on its back.', { call: 'a donkey braying' }),
  // ---- Monsters (docs/design/monsters.md): the bestiary's, where it has them, and those below ----
  // The wild ones come only where the regional bestiary names them, and are rare; most are met at
  // the places a contract names. Those below live in sewers, crypts and caves (worker/fauna.ts).
  S('ghoul', 'ghoul', 'ghouls', 'biped', 'medium', 'aggressive', 'scavenger', [2, 4], 'night', 0.9, [10, 14, 22], 1, ['farmland', 'temperate', 'arid', 'cursed'], 'wild', 0.004, [['claw', 2]], '#7a8270', 'A grey, stooped eater of the dead, long-clawed, its jaw hanging loose.', {
    bestiary: 'ghoul', monster: { kind: 'undead', signs: 'a grave dug open from below, and bones gnawed clean', weak: ['silver', 'fire'], below: ['crypt', 'sewer'], lore: 'Ghouls dig at fresh graves by night and go in packs. Silver cuts them as if they were wet clay, and they fear fire.' },
  }),
  S('werewolf', 'werewolf', 'werewolves', 'biped', 'medium', 'aggressive', 'predator', [1, 1], 'night', 0.7, [14, 18, 24], 1, ['forest', 'boreal', 'farmland', 'cursed'], 'wild', 0.002, [['hide', 1], ['claw', 4]], '#4a4038', 'A great grey wolf that runs on two legs as well as four, with a man\'s eyes.', {
    bestiary: 'werewolf', monster: { signs: 'tracks that are a wolf\'s, then a man\'s barefoot, and a sheep torn open and left', kind: 'cursed', weak: ['silver'], warded: true, regrows: true, lore: 'A werewolf\'s wounds close as fast as they are cut, and steel hardly harms it. Silver does, and its wounds from silver do not close.' },
  }),
  // The katakan (Stage V1: vampirism): a vampire gone to the beast. Rare, at night, and only where the
  // bestiary has vampires; a vampire's end leaves one more.
  S('katakan', 'katakan', 'katakan', 'biped', 'medium', 'aggressive', 'predator', [1, 1], 'night', 0.6, [14, 16, 20], 1, ['forest', 'mountain', 'cursed', 'temperate'], 'wild', 0.0008, [['claw', 4], ['tooth', 2]], '#5a4650', 'A hairless grey thing in the shape of a man, long-armed and bat-faced, its fangs as long as fingers.', {
    bestiary: 'vampire', monster: { kind: 'undead', signs: 'beasts and travellers found white and empty of blood, with two wounds at the throat', weak: ['silver', 'fire'], regrows: true, lore: 'A katakan is a vampire that has given itself wholly to the thirst. It heals as it is cut, and only silver and fire hurt it for good; the sun burns it, and it goes to ground by day.' },
  }),
  S('troll', 'troll', 'trolls', 'biped', 'large', 'aggressive', 'omnivore', [1, 1], 'night', 1.0, [8, 12, 18], 1, ['mountain', 'forest', 'boreal'], 'wild', 0.002, [['tooth', 2]], '#6a7064', 'A grey, warty giant twice the height of a man, with arms to its knees.', {
    bestiary: 'troll', monster: { signs: 'footprints the length of an arm, and a tree pulled up by its roots', kind: 'giant', weak: ['fire'], regrows: true, below: ['cave', 'deep'], lore: 'A troll mends its wounds while you watch, unless they are burned. It keeps out of the sun.' },
  }),
  S('giant_spider', 'giant spider', 'giant spiders', 'quad', 'large', 'aggressive', 'predator', [1, 2], 'night', 0.7, [8, 10, 8], 1, ['forest', 'jungle', 'cursed'], 'wild', 0.003, [['venom', 2]], '#2e2a26', 'A black spider the size of a pony, its legs bristling, its fangs wet.', {
    bestiary: 'giant spider', climbs: true, monster: { signs: 'webs strung between the trees as thick as rope, and husks wrapped in them', kind: 'beast', weak: ['fire'], below: ['cave', 'deep'], lore: 'The great spiders lie up in webs in the dark places and the deep woods. Their bite numbs and sickens. They shrink from fire.' },
  }),
  S('striga', 'striga', 'strigas', 'biped', 'medium', 'aggressive', 'predator', [1, 1], 'night', 0.6, [12, 16, 20], 1, ['cursed', 'farmland', 'forest'], 'wild', 0.0015, [['claw', 4]], '#b0a898', 'A hairless, long-fanged thing in the shape of a woman, grey as ash, hunched and quick.', {
    bestiary: 'striga', monster: { signs: 'claw marks gouged in a door, and a cow opened from throat to belly', kind: 'cursed', weak: ['silver'], regrows: true, lore: 'A striga is a curse given flesh. It heals as a troll does, and is strong past its size. Silver hurts it, and its wounds from silver stay open.' },
  }),
  // ---- The monsters of N59 (31 December 2026): what each does past its blows is game/combat/powers.ts's.
  S('wendigo', 'wendigo', 'wendigos', 'biped', 'large', 'aggressive', 'predator', [1, 1], 'night', 0.6, [14, 18, 22], 1, ['boreal', 'arctic'], 'wild', 0.0012, [['claw', 4], ['tooth', 2]], '#8a8478', 'A starved giant, grey skin over bare bone, a stag\'s antlers on its skull and its lips gnawed away.', {
    bestiary: 'wendigo', monster: { kind: 'cursed', weak: ['fire'], regrows: true, signs: 'long bare footprints in the frost, far apart, and marrow-bones gnawed to splinters', lore: 'A wendigo was a man once, who ate what no man may in a hungry winter. It calls from the dark in the voice of someone you know: do not go to it. Cold is nothing to it, and its wounds close; fire ends it.' },
  }),
  S('banshee', 'banshee', 'banshees', 'biped', 'medium', 'aggressive', 'predator', [1, 1], 'night', 0.7, [14, 16, 0], 1, ['wetland', 'cursed', 'forest'], 'wild', 0.001, [], '#c0d0cc', 'A pale woman in grave-clothes, her hair adrift as if in water, her mouth open wider than a mouth goes.', {
    bestiary: 'banshee', monster: { kind: 'undead', weak: ['silver'], warded: true, below: ['crypt'], signs: 'wailing heard over the marsh three nights together, and dogs that will not go out', lore: 'A banshee is a grief that has outlived the one who bore it. Her wail takes the strength from the arm and the heart from the breast; those who stand near her feel it worst. Steel hardly touches her. Silver does.' },
  }),
  S('leshen', 'leshen', 'leshens', 'biped', 'large', 'aggressive', 'browser', [1, 1], 'any', 1.0, [12, 16, 16], 1, ['forest', 'boreal', 'cursed'], 'wild', 0.0009, [['antler', 1]], '#5e5238', 'A thing of bark and roots taller than a cottage door, a stag\'s skull for a head, crows about its shoulders.', {
    bestiary: 'leshy', monster: { kind: 'fey', weak: ['fire'], regrows: true, signs: 'trees marked with a sign no axe made, and wolves that watch and do not run', lore: 'A leshen keeps the old woods, and hates an axe. It bids roots take hold of those it means to kill, and calls the wolves of the wood to it. Keep moving, and burn it: it is timber, after all.' },
  }),
  S('owlbear', 'owlbear', 'owlbears', 'quad', 'large', 'aggressive', 'predator', [1, 2], 'night', 0.8, [12, 16, 16], 1, ['forest', 'boreal'], 'wild', 0.0022, [['raw_meat', 20], ['hide', 1], ['claw', 4]], '#7a6248', 'A great bear with an owl\'s round face and hooked beak, feathers thick on its neck and shoulders.', {
    call: 'a deep hooting, like no owl', prey: ['medium', 'large'], bestiary: 'owlbear', monster: { kind: 'beast', weak: ['fire'], signs: 'pellets the size of a loaf, with hooves in them, and bark torn away at the height of a man\'s head', lore: 'An owlbear hoots, and then it comes. Do not let it get its arms round you: it crushes what it holds. It fears fire, and little else.' },
  }),
  S('griffon', 'griffon', 'griffons', 'quad', 'large', 'aggressive', 'predator', [1, 2], 'day', 0.6, [14, 12, 8], 1, ['mountain', 'grass'], 'wild', 0.0014, [['raw_meat', 16], ['claw', 4]], '#b08c50', 'A lion\'s body behind an eagle\'s head and wings, its beak as long as a forearm.', {
    fly: true, call: 'a scream high overhead', prey: ['medium', 'large'], bestiary: 'griffon', monster: { kind: 'beast', weak: ['fire'], signs: 'half a horse in the top of a tree, and feathers as long as an arm', lore: 'Griffons nest on the crags and hunt over the open grass. One stoops from the air and bowls its prey over before it can turn. Hurt enough, it takes wing; it does not like fire near its feathers.' },
  }),
  S('bog_hag', 'bog hag', 'bog hags', 'biped', 'medium', 'aggressive', 'predator', [1, 1], 'night', 0.9, [12, 14, 16], 1, ['wetland', 'cursed'], 'wild', 0.0025, [['claw', 2]], '#6a7a4a', 'A bent green-skinned crone with arms too long for her and weed in her hair, water running from her rags.', {
    bestiary: 'bog hag', monster: { kind: 'fey', weak: ['silver'], signs: 'little shoes hung in a dead tree, and a path trodden down into deep water', lore: 'The hags of the fens throw mud in the eyes and curses after it: one hexed strikes wide and stumbles. They come close to those who cannot see. Silver burns them.' },
  }),
  S('cockatrice', 'cockatrice', 'cockatrices', 'bird', 'small', 'aggressive', 'omnivore', [1, 2], 'day', 0.6, [12, 10, 6], 1, ['farmland', 'grass', 'arid'], 'wild', 0.0016, [['raw_meat', 1]], '#8a5a34', 'A gaunt cock with a serpent\'s scaled tail and leathery wings, its comb the red of raw meat.', {
    call: 'a cock crowing, cracked and wrong', bestiary: 'cockatrice', monster: { kind: 'beast', weak: ['fire'], signs: 'a stone sparrow in the grass, every feather of it perfect', lore: 'It is no bigger than a cock, and it has killed knights. Each peck stiffens the flesh a little further toward stone. The stiffness passes in an hour if you live; so keep it at the end of a spear.' },
  }),
  S('basilisk', 'basilisk', 'basilisks', 'quad', 'large', 'aggressive', 'predator', [1, 1], 'any', 1.1, [10, 10, 14], 1, ['arid', 'mountain'], 'wild', 0.0011, [['raw_meat', 14], ['hide', 1], ['venom', 1]], '#6e7a52', 'A squat lizard as long as a cart, eight-legged and thick-scaled, its pale eyes lidded like a toad\'s.', {
    bestiary: 'basilisk', monster: { kind: 'beast', weak: ['silver'], below: ['cave'], signs: 'statues about a cave mouth, of people who were running', lore: 'A basilisk\'s gaze turns flesh to stone, a little with every look. Fight it with your eyes on its feet (a defensive stance), or in the dark, or not at all. It is slow, and its hide turns most blades.' },
  }),
  S('bugbear', 'bugbear', 'bugbears', 'biped', 'medium', 'aggressive', 'predator', [1, 3], 'night', 0.8, [12, 16, 14], 1, ['forest', 'mountain', 'temperate'], 'wild', 0.0018, [], '#8a5a34', 'A shaggy goblin grown as tall as a man and twice as broad, a spiked club in its fist, making no sound at all.', {
    bestiary: 'bugbear', monster: { kind: 'beast', weak: ['fire'], below: ['cave'], signs: 'a big soft footprint by the path, turned toward it, where something stood and waited', lore: 'Bugbears are the goblins\' great cousins, and for all their size they move like cats. One lets you walk right up to it before it strikes. A lantern and a good ear are worth more than armour.' },
  }),
  S('slime', 'slime', 'slimes', 'small', 'medium', 'aggressive', 'scavenger', [1, 2], 'any', 1.8, [2, 8, 14], 1, [], 'under', 0, [], '#7aa84a', 'A quivering heap of green jelly, half-eaten things turning slowly in it.', {
    monster: { tier: 2, kind: 'vermin', weak: ['fire'], below: ['sewer', 'cave'], signs: 'a clean wet track over the floor, with the very moss eaten off the stone', lore: 'Slime eats metal and leather as gladly as meat: spare your good blade, and your mail. Cut it, and there are two of it. It is slow; walk away, or burn it.' },
  }),
  S('treant', 'treant', 'treants', 'biped', 'huge', 'tame', 'grazer', [1, 1], 'any', 2.2, [10, 14, 8], 1, ['forest'], 'wild', 0.0022, [], '#5a4a2e', 'An old tree that is not a tree: bark in folds like a face, roots for feet, moss down its back.', {
    call: 'a long creaking, though there is no wind', bestiary: 'treant', monster: { kind: 'fey', weak: ['fire'], signs: 'great furrows in the leaf-mould, where something with roots has walked', lore: 'The treants are the oldest herdsmen there are, and their herd is the wood. They do no harm to one who does none. Take an axe to a living tree within their hearing, and they will come.' },
  }),
  S('barrow_wight', 'barrow-wight', 'barrow-wights', 'biped', 'medium', 'aggressive', 'predator', [1, 1], 'any', 1.0, [10, 10, 0], 1, [], 'under', 0, [], '#a0a8b0', 'A dead chieftain in rotten mail, cold light in his eyes, a sword in his bony hand.', {
    bestiary: 'barrow-wight', monster: { signs: 'frost on the stones though the day is warm, and old coins scattered at the door', kind: 'undead', weak: ['silver'], warded: true, below: ['crypt'], lore: 'A wight walks its grave and guards its grave-goods. Steel bites it poorly. Silver bites it well.' },
  }),
  // The king of the dead (game's story/masters.ts): only ever himself, in his court.
  S('lich', 'lich', 'liches', 'biped', 'medium', 'aggressive', 'predator', [1, 1], 'any', 0.9, [14, 14, 0], 1, [], 'under', 0, [], '#c8c0a0', 'A dead king upright in his robes, dry as a winter leaf, a crown on the bare bone and a cold light behind the eyes.', {
    monster: { tier: 3, kind: 'undead', weak: ['silver'], warded: true, signs: 'a swept floor in a ruined hall, and candles all of one height', lore: 'A lich keeps its life outside itself, where a sword will not find it. Kill it, and it comes back. Break what it is kept in, and it dies as other men do.' },
  }),
  // The fey (apps/game docs/design/fey.md, N60): none in the wild's reckoning (density 0, no habitat); game/fey/fey.ts has them where they are met.
  S('dryad', 'dryad', 'dryads', 'biped', 'medium', 'wary', 'omnivore', [1, 1], 'day', 0.9, [14, 14, 6], 3, [], 'wild', 0, [], '#8a6a48', 'A woman with skin like bark and leaves for hair, who does not leave the sight of one tree.', {
    monster: { tier: 2, kind: 'fey', weak: ['iron'], signs: 'one old tree in leaf before the others, and no axe-mark within a stone\'s throw of it', lore: 'A dryad has a tree, and lives while it stands. She will forgive a trespasser, and never a woodcutter.' },
  }),
  S('nymph_wood', 'wood nymph', 'wood nymphs', 'biped', 'medium', 'wary', 'omnivore', [1, 1], 'day', 1.1, [14, 14, 6], 3, [], 'wild', 0, [], '#c8a078', 'A slight figure in green, with ivy in her hair and nothing on her feet.', {
    monster: { tier: 2, kind: 'fey', weak: ['iron'], signs: 'footprints with no weight in them, and flowers out of their month', lore: 'Nymphs of the wood dance where nobody planted. They like honey, and dislike to be followed.' },
  }),
  S('nymph_water', 'water nymph', 'water nymphs', 'biped', 'medium', 'wary', 'omnivore', [1, 1], 'any', 1.0, [14, 14, 6], 3, [], 'wild', 0, [], '#9cc0c8', 'A pale woman, wet to the skin and not cold, her hair moving as if there were a current in the air.', {
    monster: { tier: 2, kind: 'fey', weak: ['iron'], signs: 'a pool with no leaf on it in autumn', lore: 'She keeps the water, and the water keeps well. Bring her something before you drink.' },
  }),
  S('nymph_oasis', 'oasis nymph', 'oasis nymphs', 'biped', 'medium', 'wary', 'omnivore', [1, 1], 'any', 1.0, [14, 14, 6], 3, [], 'wild', 0, [], '#a8683c', 'A dark woman in blue and gold, in the shade of the palms. The sand about her is damp.', {
    monster: { tier: 2, kind: 'fey', weak: ['iron'], signs: 'green ground where there was none last year', lore: 'Where one lives in the desert, there is water; when she goes, it goes. The caravans leave her the first cup.' },
  }),
  S('satyr', 'satyr', 'satyrs', 'biped', 'medium', 'wary', 'omnivore', [1, 1], 'night', 1.1, [14, 14, 6], 3, [], 'wild', 0, [], '#a87850', 'A man to the waist and a goat below it, with small horns, and a look of having just stopped laughing.', {
    monster: { tier: 2, kind: 'fey', weak: ['iron'], signs: 'goat\'s tracks two by two, and an empty jug hung in a tree', lore: 'Satyrs drink, sing and give bad advice. Nobody has ever left one\'s company with more than he brought, and few are sorry.' },
  }),
  S('centaur', 'centaur', 'centaurs', 'biped', 'large', 'wary', 'omnivore', [1, 1], 'day', 1.8, [14, 14, 6], 3, [], 'wild', 0, [], '#7a5030', 'A horse as far as the shoulders, and from there a grave man with a bow on his back.', {
    monster: { tier: 3, kind: 'fey', weak: ['iron'], signs: 'unshod hoofprints that go round a village and never into it', lore: 'The horse people have walked the grass since before there were roads. They remember who was kind, for a long time.' },
  }),
  S('brownie', 'brownie', 'brownies', 'biped', 'small', 'wary', 'omnivore', [1, 1], 'night', 0.8, [14, 14, 6], 3, [], 'wild', 0, [], '#8a5a38', 'A brown man no higher than a table, in a brown hood, with somebody\'s broom.', {
    monster: { tier: 1, kind: 'fey', weak: ['iron'], signs: 'a floor swept in the night', lore: 'A brownie does the work of a house for a bowl of milk. Put out clothes for it, or thank it, and it goes.' },
  }),
  S('faerie', 'faerie', 'faeries', 'biped', 'medium', 'wary', 'omnivore', [1, 1], 'dusk', 1.2, [14, 14, 6], 3, [], 'wild', 0, [], '#d8c8d8', 'Tall and thin, and as fine as anyone you have seen, with wings like a dragonfly\'s that do not catch the light as they should.', {
    monster: { tier: 2, kind: 'fey', weak: ['iron'], signs: 'a ring in the grass where the dew does not lie', lore: 'The people of the hills keep their word to the letter. So must you. Mind the letters.' },
  }),
  S('nixie', 'nixie', 'nixies', 'biped', 'medium', 'wary', 'omnivore', [1, 1], 'dusk', 0.9, [14, 14, 6], 3, [], 'wild', 0, [], '#6a9c84', 'A green face above the water, and long green hair on it. She is smiling, with a great many teeth.', {
    monster: { tier: 2, kind: 'fey', weak: ['iron'], signs: 'singing over water, where there is no boat', lore: 'Nixies sing by deep water at evening. Those who go to see are found lower down.' },
  }),
  S('boggart', 'boggart', 'boggarts', 'biped', 'small', 'wary', 'omnivore', [1, 1], 'night', 0.9, [14, 14, 6], 3, [], 'wild', 0, [], '#5a5040', 'A hunched dark thing with long arms and yellow eyes, grinning at something you have not found out yet.', {
    monster: { tier: 1, kind: 'fey', weak: ['iron'], signs: 'milk turned, tools moved, and a laugh in the wall', lore: 'A boggart is a brownie that was badly used, some say. It means you harm, but nothing that would spoil the joke.' },
  }),
  S('knocker', 'knocker', 'knockers', 'biped', 'small', 'wary', 'omnivore', [1, 1], 'any', 0.7, [14, 14, 6], 3, [], 'wild', 0, [], '#7a7068', 'A little old man of the rock, with a big head, a candle on his hat and a pick on his shoulder.', {
    monster: { tier: 1, kind: 'fey', weak: ['iron'], signs: 'three knocks in the rock, and then three more', lore: 'Knockers mine what men have not found. Leave them the last of your bread, and listen where they knock.' },
  }),
  S('pixie', 'pixie', 'pixies', 'biped', 'tiny', 'wary', 'omnivore', [1, 1], 'day', 1.4, [14, 14, 6], 3, [], 'wild', 0, [], '#d8a060', 'No longer than your hand, winged like a moth, and already behind you.', {
    monster: { tier: 1, kind: 'fey', weak: ['iron'], signs: 'laughter at the height of your ear', lore: 'Pixies take things for the fun of being asked for them back.' },
  }),
  S('will_o_wisp', 'will-o\'-the-wisp', 'will-o\'-the-wisps', 'biped', 'tiny', 'wary', 'omnivore', [1, 1], 'night', 1.0, [14, 14, 6], 3, [], 'wild', 0, [], '#bfe8c8', 'A small cold light, the height of a lantern in a hand, with no hand.', {
    monster: { tier: 1, kind: 'fey', weak: ['iron'], signs: 'a light on the marsh where there is no house', lore: 'Some say they are the lost, looking for company. It is best to know which way the water is.' },
  }),
  S('giant_rat', 'giant rat', 'giant rats', 'small', 'small', 'aggressive', 'scavenger', [2, 4], 'any', 0.6, [6, 14, 18], 1, [], 'under', 0, [['hide', 1]], '#4a4038', 'A rat the size of a dog, scabbed and yellow-toothed.', {
    monster: { tier: 1, kind: 'vermin', weak: ['fire'], below: ['sewer', 'cave', 'crypt'], signs: 'droppings the size of a thumb, and a dog\'s bones gnawed through', lore: 'Rats grown huge on what the city throws away. They come in packs, and their bites fester. A torch drives them back.' },
  }),
  // The small folk of the sewers and the warrens below them (from play, 4 December 2026): foes a
  // beginner can stand against, in numbers.
  S('kobold', 'kobold', 'kobolds', 'biped', 'small', 'wary', 'omnivore', [2, 5], 'any', 0.8, [10, 12, 10], 5, [], 'under', 0, [], '#8a6a3a', 'A small scaly creature with a dog\'s face, in a scrap of hide, a sharpened stick in its claws.', {
    monster: { tier: 1, kind: 'beast', weak: ['fire'], below: ['sewer', 'cave'], signs: 'scratched signs on the walls, and little spear-marks in the mud', lore: 'Kobolds: small, cowardly and cunning. They fight in numbers and run when the first of them falls; many a guard first learned to hold a blade against them.' },
  }),
  S('goblin', 'goblin', 'goblins', 'biped', 'small', 'aggressive', 'omnivore', [2, 4], 'any', 0.9, [12, 12, 10], 3, [], 'under', 0, [], '#5a7a3a', 'A wiry grey-green creature with a long nose and long ears, a notched knife in its fist.', {
    monster: { tier: 2, kind: 'beast', weak: ['fire'], below: ['sewer', 'cave'], signs: 'filthy rags, gnawed bones and the smoke of small fires', lore: 'Goblins: quick, mean and greedy. They lie in wait and steal, and fight harder in a pack; they keep a chief, bigger and crueller than the rest.' },
  }),
  // The guardian at the heart of a labyrinth (D3, 9 December 2026): met there and nowhere else.
  S('minotaur', 'minotaur', 'minotaurs', 'biped', 'large', 'aggressive', 'predator', [1, 1], 'any', 1.1, [10, 12, 12], 1, [], 'under', 0, [['hide', 2]], '#5a4030', 'A bull-headed giant taller than a door, in rags of old mail, a notched axe in its fists.', {
    lair: true, monster: { tier: 3, kind: 'giant', weak: ['fire'], below: ['crypt'], signs: 'hoofprints in the dust of a passage, and bones cracked for their marrow', lore: 'A minotaur keeps the heart of a labyrinth, and knows every turn of it. It is as strong as a bull and as cunning as a man, and its axe can split a shield. Only fire it hates, as any beast does; it does not leave its maze.' },
  }),
  S('sewer_leech', 'sewer leech', 'sewer leeches', 'serpent', 'small', 'aggressive', 'predator', [2, 4], 'any', 1.4, [2, 10, 16], 1, [], 'under', 0, [], '#3a3a2a', 'A black leech as long as an arm, swimming in the filth.', {
    swims: true, monster: { tier: 1, kind: 'vermin', signs: 'drained rats floating in the channel, pale as paper', weak: ['fire'], below: ['sewer'], lore: 'Great leeches of the sewers. They drop from the vaults and fasten on, and drink until they are burned off.' },
  }),
  S('drowned_dead', 'drowned dead', 'drowned dead', 'biped', 'medium', 'aggressive', 'predator', [1, 3], 'any', 1.1, [8, 12, 10], 1, [], 'under', 0, [], '#6a7a6a', 'A bloated, weed-hung corpse that walks up out of the black water.', {
    monster: { tier: 2, kind: 'undead', weak: ['fire', 'silver'], below: ['sewer'], signs: 'wet footprints going up out of the water, and weed caught on the rungs', lore: 'The drowned of the city, risen in the sewers and the cisterns. They are slow, and strong, and dry wood and fire finish them.' },
  }),
  S('skeleton', 'restless dead', 'restless dead', 'biped', 'medium', 'aggressive', 'predator', [1, 4], 'any', 1.0, [8, 10, 0], 1, [], 'under', 0, [], '#d8d0b8', 'Bones in rotten grave-clothes and rusted mail, held together by nothing you can see.', {
    bestiary: 'restless dead', monster: { tier: 2, kind: 'undead', weak: ['silver', 'fire'], below: ['crypt'], signs: 'coffin lids pushed aside from within, and bony prints in the dust', lore: 'The dead that will not lie still: they rise in old crypts and cursed ground. A heavy blow breaks them; silver and fire put them down for good.' },
  }),
  // The dead of a cursed land, risen from its graves by night (backlog R2): none in the wild's
  // own reckoning (density 0); worker/fauna.ts sets them out where the curse is the Unquiet Grave.
  S('risen_dead', 'risen dead', 'risen dead', 'biped', 'medium', 'aggressive', 'predator', [1, 3], 'night', 1.0, [8, 10, 0], 1, ['cursed'], 'wild', 0, [], '#b8b09a', 'Grave-dead risen from the earth of a cursed land, clay in their hair and roots through their ribs.', {
    bestiary: 'restless dead', monster: { kind: 'undead', weak: ['silver', 'fire'], signs: 'graves found open in the morning, and grave earth on the paths', lore: 'Where a curse will not let the dead lie, they rise from the earth on dark nights and walk to the places they knew. Silver and fire put them down; lifting the curse lets them rest.' },
  }),
  // Golems animated by a mage (apps/game docs/design/magic.md, Stage M10; game/magic/servants.ts): none in
  // the wild's reckoning (density 0, no habitat); they stand only while the spell holds them.
  S('stone_golem', 'stone golem', 'stone golems', 'biped', 'large', 'aggressive', 'predator', [1, 1], 'any', 1.6, [8, 8, 0], 1, [], 'wild', 0, [], '#8c8680', 'A hulking figure of stone blocks, moss in its joints, slow and heavy.', {
    monster: { kind: 'construct', weak: [], warded: true, signs: 'deep square footprints, and stone dust', lore: 'Stone made to walk by a mage\'s binding. Steel turns on it; it does not tire, fear or bleed, and falls back to rubble when the binding ends.' },
  }),
  S('clay_golem', 'clay golem', 'clay golems', 'biped', 'medium', 'aggressive', 'predator', [1, 1], 'any', 1.2, [8, 8, 0], 1, [], 'wild', 0, [], '#7a5a3e', 'A rough figure of packed earth and clay, roots and pebbles in it.', {
    monster: { kind: 'construct', weak: [], signs: 'clods of earth shed along a path', lore: 'Earth bound into a shape and made to serve. It neither fears nor tires, and slumps back into the ground when the binding ends.' },
  }),
  S('wood_golem', 'wood golem', 'wood golems', 'biped', 'medium', 'aggressive', 'predator', [1, 1], 'any', 0.9, [8, 8, 0], 1, [], 'wild', 0, [], '#8a6a48', 'A creaking figure of split logs and branches bound together by no rope you can see.', {
    monster: { kind: 'construct', weak: ['fire'], signs: 'splinters and bark on the ground', lore: 'Wood made to walk by a binding: quick and tireless, but fire takes it as it takes any timber.' },
  }),
  S('wraith', 'wraith', 'wraiths', 'biped', 'medium', 'aggressive', 'predator', [1, 1], 'any', 0.8, [12, 14, 0], 1, [], 'under', 0, [], '#9aa8c0', 'A pale shape in the form of the one it was, cold light where its eyes should be.', {
    bestiary: 'wraith', monster: { kind: 'undead', weak: ['silver'], warded: true, below: ['crypt'], signs: 'cold spots in still air, and candles that will not stay lit', lore: 'The haunting dead: a wraith is the hate or the grief of one who died here, given a shape. Steel passes through it as through smoke; silver does not.' },
  }),
  S('giant_centipede', 'giant centipede', 'giant centipedes', 'serpent', 'small', 'aggressive', 'predator', [1, 3], 'any', 0.9, [4, 10, 12], 1, [], 'under', 0, [['venom', 1]], '#8a4a2a', 'A many-legged red-brown thing as long as a man, its feelers busy.', {
    monster: { tier: 1, kind: 'vermin', weak: ['fire'], below: ['crypt', 'cave', 'deep'], signs: 'shed husks in the cracks, and the clicking of many legs', lore: 'Centipedes and beetles grown huge in the dark. The bite burns and swells. They hate the light and the fire.' },
  }),
  S('cave_lizard', 'blind cave lizard', 'blind cave lizards', 'quad', 'large', 'wary', 'grazer', [2, 5], 'any', 1.1, [2, 14, 16], 6, [], 'under', 0, [['raw_meat', 12], ['hide', 1]], '#d8d8cc', 'A white, eyeless lizard the size of an ox, grazing the fungus.', {
    monster: { kind: 'beast', weak: ['fire'], below: ['deep'], signs: 'fungus cropped short, and long tracks of a heavy tail', lore: 'The cattle of the deep, blind and pale; the deep folk herd them. Gentle unless cornered, and then their tails break bones.' },
  }),
  // A horror of the lowest deep (docs/design/underworld.md, U5): one to a lair (an abyss's or a
  // burning rift's), placed by the key of its cavern, never met wandering (`lair`).
  S('deep_horror', 'horror of the deep', 'horrors of the deep', 'quad', 'huge', 'aggressive', 'predator', [1, 1], 'any', 1.2, [10, 16, 20], 1, [], 'under', 0, [], '#3a2f45', 'A shape too large for the dark to hold: limbs, mouths and pale eyes, never all seen at once.', {
    lair: true, monster: { kind: 'cursed', weak: ['fire'], warded: true, regrows: true, below: ['deep'], signs: 'the bones of whole war-bands in drifts, and stone scored by marks no tool made', lore: 'The horrors of the lowest deep have no names of their own; the deep peoples give them names and stay away. A horror keeps to its lair and follows no one far from it. Steel hardly harms one; fire does, and its burns do not close.' },
  }),
  // ---- The deep bestiary (docs/design/underworld.md, the deep's creatures): beasts, vermin and
  // monsters of the caverns, met by the kind of cavern (`caverns`).
  S('cave_bat', 'cave bat', 'cave bats', 'bird', 'small', 'skittish', 'omnivore', [5, 12], 'any', 0.5, [4, 20, 8], 6, [], 'under', 0, [['raw_meat', 1]], '#4a3a3e', 'A leathery bat as wide as a cloak, its ears huge, its eyes small and milky.', {
    fly: true, herd: true, call: 'the shrill of bats', monster: { kind: 'beast', weak: ['fire'], below: ['deep'], caverns: ['cavern', 'chasm', 'abyss', 'fungal', 'tunnel'], signs: 'guano heaped under the roof, and a stir of wings in the dark above', lore: 'Bats of the deep, big enough to carry off a rat. They take fright at a torch, and a cloud of them going up is warning enough that something comes.' },
  }),
  S('deep_hound', 'deep hound', 'deep hounds', 'quad', 'medium', 'aggressive', 'predator', [3, 6], 'any', 0.6, [2, 16, 22], 1, [], 'under', 0, [['raw_meat', 4], ['hide', 1], ['tooth', 2]], '#9a948a', 'A lean, eyeless hound, grey as ash, its long head forever turned to the scent.', {
    prey: ['small', 'medium'], monster: { kind: 'beast', weak: ['fire'], below: ['deep'], caverns: ['cavern', 'ruins', 'hall', 'tunnel', 'chasm'], signs: 'the prints of a pack, close together, along a tunnel floor', lore: 'Blind hounds that hunt the tunnels in packs by smell alone. Light does not trouble them; strong scent and fire do. The deep folk keep them to guard their gates.' },
  }),
  S('rock_lurker', 'rock lurker', 'rock lurkers', 'quad', 'large', 'aggressive', 'predator', [1, 1], 'any', 1.4, [3, 12, 10], 1, [], 'under', 0, [['raw_meat', 10], ['hide', 1], ['claw', 4]], '#6e6860', 'A hump of grey stone that is not stone: a squat, plated thing with a mouth across its whole front.', {
    prey: ['small', 'medium'], monster: { kind: 'giant', weak: ['fire'], below: ['deep'], caverns: ['cavern', 'chasm', 'rift', 'tunnel'], signs: 'a boulder where there was none before, and bones in a ring about it', lore: 'A rock lurker lies still for days as a boulder by the way, and strikes at whatever passes close. Walk wide of stones that sit alone; prod them with a spear from a distance.' },
  }),
  S('fungal_shambler', 'fungal shambler', 'fungal shamblers', 'biped', 'large', 'aggressive', 'omnivore', [1, 3], 'any', 1.7, [2, 8, 14], 1, [], 'under', 0, [], '#7a6a8a', 'A heap of fungus the height of a man that walks, slow and lurching, trailing spores.', {
    monster: { kind: 'cursed', weak: ['fire'], below: ['deep'], caverns: ['fungal', 'ruins'], signs: 'a trail of spores and crushed caps, and a body grown over with mould', lore: 'Shamblers are fungus that has learned to walk and to feed. They are slow, and blows sink into them as into dough; fire takes them like dry straw.' },
  }),
  S('cave_crab', 'blind cave crab', 'blind cave crabs', 'quad', 'small', 'wary', 'scavenger', [2, 6], 'any', 0.9, [1, 10, 12], 3, [], 'under', 0, [['raw_meat', 1]], '#d8d0c0', 'A pale, eyeless crab the size of a dish, picking along the water\'s edge.', {
    // (Small enough for a snare: from 4 December 2026, living off the deep.)
    snared: true,
    monster: { kind: 'vermin', weak: ['fire'], below: ['deep'], caverns: ['lake', 'sea'], signs: 'scratched tracks in the shore sand, and shells cracked open', lore: 'The crabs of the sunless shores, good eating if well cooked. They nip if trodden on, and no worse.' },
  }),
  S('umber_burrower', 'umber burrower', 'umber burrowers', 'quad', 'huge', 'aggressive', 'predator', [1, 1], 'any', 1.3, [4, 14, 12], 1, [], 'under', 0, [['raw_meat', 30], ['hide', 1], ['claw', 6]], '#5a4430', 'A beetle-backed digger as big as a cart, with mandibles like scythes and claws that tunnel through rock.', {
    prey: ['medium', 'large'], monster: { kind: 'giant', weak: ['fire'], warded: true, below: ['deep'], caverns: ['cavern', 'ruins', 'rift', 'hall'], signs: 'a round tunnel freshly bored through solid rock, and a heap of spoil', lore: 'Burrowers tunnel through the deep as moles through earth, and come out of a wall without warning. Their shell turns most blades; their joints do not, and they fear fire.' },
  }),
  S('fire_salamander', 'fire salamander', 'fire salamanders', 'serpent', 'medium', 'aggressive', 'predator', [1, 2], 'any', 0.8, [8, 10, 10], 1, [], 'under', 0, [['hide', 1]], '#d06a2a', 'A long lizard glowing like a coal, smoke rising from its back as it moves.', {
    prey: ['small'], monster: { kind: 'beast', weak: ['silver'], below: ['deep'], caverns: ['rift'], signs: 'scorched rock in long streaks, and molten droplets cooled on the stones', lore: 'Salamanders live in the burning rifts and swim in the lava itself. Their bite burns. They do not mind fire at all; cold water and silver hurt them.' },
  }),
  S('glow_beetle', 'glow beetle', 'glow beetles', 'small', 'tiny', 'timid', 'grazer', [3, 8], 'any', 0.7, [2, 6, 8], 3, [], 'under', 0, [['raw_meat', 1]], '#c8e07a', 'A beetle the size of a fist whose back glows a soft green.', {
    herd: true, snared: true, monster: { kind: 'vermin', weak: ['fire'], below: ['deep'], caverns: ['fungal', 'cavern', 'lake', 'tunnel'], signs: 'cropped fungus, and a faint green gleam moving in the dark', lore: 'Harmless beetles that graze the fungus. Their glow fades soon after death; the deep folk keep them in jars for a little light.' },
  }),
  // ---- The streets ----
  S('dog', 'dog', 'dogs', 'quad', 'medium', 'tame', 'scavenger', [1, 1], 'any', 0.7, [12, 16, 20], 1, [], 'street', 0, [], '#7a5a3a', 'A dog: a brown mongrel, a hound, a mastiff.', { call: 'a dog barking' }),
  S('cat', 'cat', 'cats', 'small', 'small', 'wary', 'predator', [1, 1], 'any', 0.7, [14, 16, 10], 5, [], 'street', 0, [], '#8a8a80', 'A cat: tabby, black or ginger, tail up.', { climbs: true, prey: ['tiny'] }),
  S('rat', 'rat', 'rats', 'small', 'tiny', 'timid', 'scavenger', [1, 3], 'night', 0.6, [6, 14, 14], 6, [], 'street', 0, [], '#5a5048', 'A brown rat, long tail behind.', { snared: true }),
  S('pigeon', 'pigeon', 'pigeons', 'bird', 'small', 'skittish', 'seeds', [6, 18], 'day', 0.6, [10, 10, 2], 4, [], 'street', 0, [], '#9a9aa8', 'A grey pigeon with a green-purple sheen at the neck; flying, wings out.', { fly: true, perch: true, herd: true, call: 'pigeons cooing' }),
];

export const SPECIES_BY_ID = new Map(SPECIES.map((s) => [s.id, s]));
/** The monsters that live below the land in a kind of place (sewers, crypts, caves). */
export function monstersOf(where: Below): Species[] {
  // (One that keeps to its lair is set only where a key puts it, never met wandering.)
  return SPECIES.filter((s) => s.monster?.below?.includes(where) && !s.lair);
}

export const SIZE_RANK: Record<AnimalSize, number> = { tiny: 0, small: 1, medium: 2, large: 3, huge: 4 };

/**
 * The wild species of a region and how many groups of each to a chunk: the everyday ones where
 * their habitats are, the bestiary's only where the region's bestiary has them; the density by how
 * well the habitats fit, fewer in winter for the birds that leave.
 */
export function wildSpecies(region: Region, inBestiary: (name: string) => boolean, winter: boolean): { s: Species; density: number }[] {
  const out: { s: Species; density: number }[] = [];
  for (const s of SPECIES) {
    if (s.home !== 'wild') continue;
    if (s.bestiary && !inBestiary(s.bestiary)) continue;
    const f = fit(region, s.habitats);
    if (f < 0.1) continue;
    // (Those of the water are laid only where there is some, however little of the country that is.)
    let d = s.density * (s.atWater ? 1 : Math.min(1, f * 1.4));
    if (winter && s.plan === 'bird' && s.id !== 'crow' && s.id !== 'raven' && s.id !== 'owl' && s.id !== 'sparrow') d *= 0.4;
    out.push({ s, density: d });
  }
  return out;
}

/** Whether a species is about at an hour (dusk: two hours either side of dawn and dusk, and the night's edges). */
export function awake(s: Species, hour: number, rise: number, set: number): boolean {
  const day = hour >= rise && hour < set;
  const dusk = Math.abs(hour - rise) < 2 || Math.abs(hour - set) < 2;
  switch (s.active) {
    case 'day': return day;
    case 'night': return !day || dusk;
    case 'dusk': return dusk || (day ? hour < rise + 3 || hour > set - 3 : true);
    default: return true;
  }
}

/** An animal's frames (TILESET.md, Animals): standing and moving each way; birds also flying, and perched. */
export function animalFrameNames(): string[] {
  return SPECIES.flatMap((s) => FACINGS.flatMap((d) => [`animal_${s.id}_${d}`, `animal_${s.id}_walk_${d}`, ...(s.fly ? [`animal_${s.id}_fly_${d}`] : [])]));
}
