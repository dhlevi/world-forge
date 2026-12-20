/**
 * The cantrips (docs/design/magic.md, Stage M11): fifteen small spells after D&D's, each made of the
 * parts as any spell is, written in an apprentice's primer (sold by those who teach magic, and found
 * among spell books) and among a mage's first spells (data/magic/parts.json, each school's spells).
 */
import type { SpellData } from '../actors/components';
import { makeItem, type Item } from '../actors/items/item';

const C = (name: string, effect: string, elements: string[], emit: string, duration: string, power: number, more: Partial<SpellData> = {}): SpellData =>
  ({ name, effect, elements, emit, duration, power, components: ['verbal', 'signs'], ...more });

export const CANTRIPS: SpellData[] = [
  C('Acid Splash', 'harm', ['acid'], 'ball', 'instant', 1),
  C('Arcane Pulse', 'harm', ['telekinetic'], 'ray', 'instant', 1),
  C('Blade Ward', 'protect', ['telekinetic'], 'self', 'minute', 2),
  C('Dancing Lights', 'create', ['light'], 'ball', 'held', 1),
  C('Create Fire', 'create', ['fire'], 'target', 'minute', 2),
  C('Move Fire', 'shape', ['fire'], 'target', 'instant', 2),
  C('Touch of Cold', 'harm', ['death'], 'touch', 'instant', 2),
  C('Friendliness', 'alter', ['mind'], 'target', 'minute', 2, { focus: 'regard' }),
  C('Guidance', 'sense', ['spirit'], 'touch', 'minute', 2, { focus: 'deed' }),
  C('Infestation', 'harm', ['life', 'wind'], 'target', 'instant', 1),
  C('Light', 'create', ['light'], 'self', 'hour', 2),
  C('Lightning Lure', 'harm', ['light', 'wind'], 'ray', 'instant', 1, { toward: true }),
  C('Mending', 'shape', ['earth'], 'touch', 'instant', 2, { focus: 'wear' }),
  C('Message', 'create', ['sound'], 'target', 'instant', 1, { focus: 'words' }),
  C('Disorient', 'alter', ['mind', 'wind'], 'target', 'instant', 1),
];

/**
 * The spells of the first rank (Stage M12): D&D's first-level spells (Ceremony left out), written
 * in a journeyman's grimoire.
 */
export const FIRST_RANK: SpellData[] = [
  C('Illusion', 'create', ['light', 'mind'], 'target', 'minute', 2),
  C('Poison Spray', 'harm', ['life', 'acid'], 'cone', 'instant', 2),
  C('Resistance', 'protect', ['spirit'], 'touch', 'minute', 2),
  C('Shocking Grasp', 'harm', ['light', 'wind'], 'touch', 'instant', 2),
  C('Staunch Bleeding', 'create', ['life'], 'touch', 'instant', 2),
  C('Open Door', 'shape', ['acid'], 'touch', 'instant', 2),
  C('Phantom Sound', 'create', ['sound'], 'target', 'instant', 2),
  C('Booming Voice', 'alter', ['sound'], 'self', 'minutes', 2, { focus: 'voice' }),
  C('True Strike', 'sense', ['spirit'], 'self', 'minute', 3, { focus: 'deed' }),
  C('Mockery', 'harm', ['mind', 'sound'], 'target', 'instant', 2),
  C('Alarm', 'create', ['sound'], 'placed', 'hours', 2, { when: 'cross', who: 'others' }),
  C('Animal Friendship', 'bind', ['life', 'mind'], 'target', 'minutes', 2),
  C('Beast Bond', 'sense', ['life', 'mind'], 'target', 'minutes', 2, { focus: 'bond' }),
  C('Find Familiar', 'bind', ['life', 'spirit'], 'self', 'instant', 2, { focus: 'familiar' }),
  C('Catapult', 'harm', ['telekinetic'], 'target', 'instant', 3),
  C('Chains of Ice', 'bind', ['water'], 'target', 'minute', 2, { form: 'frozen' }),
  C('Charm', 'alter', ['mind'], 'target', 'hour', 3, { focus: 'regard' }),
  C('Comprehend Language', 'sense', ['mind'], 'self', 'hour', 2, { focus: 'tongues' }),
  C('Disguise Self', 'alter', ['light'], 'self', 'hour', 2, { focus: 'face' }),
  C('Earth Tremor', 'harm', ['earth'], 'burst', 'instant', 2),
  C('Ensnaring Strike', 'bind', ['life'], 'target', 'minute', 2, { trigger: 'strike' }),
  C('Entangle', 'bind', ['life'], 'ground', 'minute', 2),
  C('Speed', 'alter', ['time'], 'self', 'minute', 2),
  C('Feather Fall', 'alter', ['wind'], 'self', 'minute', 2),
  C('Fog Cloud', 'create', ['water'], 'ball', 'minutes', 2, { form: 'mist' }),
  C('Freezing Trap', 'harm', ['water'], 'placed', 'hours', 2, { form: 'frozen', when: 'cross', who: 'others' }),
  C('Conjure Food', 'create', ['life'], 'self', 'instant', 2, { focus: 'food' }),
  C('Grease', 'create', ['water'], 'ground', 'minute', 2, { form: 'frozen' }),
  C('Hail of Thorns', 'harm', ['life', 'earth'], 'ball', 'instant', 2, { trigger: 'strike' }),
  C('Hex', 'alter', ['curse'], 'target', 'minutes', 2),
  C('Heroism', 'protect', ['mind'], 'touch', 'minutes', 2),
  C('Ice Knife', 'harm', ['water'], 'ball', 'instant', 2, { form: 'frozen' }),
  C('Identify', 'sense', ['spirit'], 'touch', 'instant', 1, { focus: 'lore' }),
  C('Inflict Wounds', 'harm', ['death'], 'touch', 'instant', 4),
  C('Jump', 'shape', ['wind'], 'target', 'instant', 2),
  C('Mage Armour', 'protect', ['telekinetic'], 'self', 'hours', 2),
  C('Purify Food and Drink', 'unbind', ['water'], 'touch', 'instant', 1),
  C('Sickness', 'harm', ['death', 'life'], 'ray', 'instant', 2),
  C('Shield', 'protect', ['telekinetic'], 'self', 'minute', 3, { trigger: 'hurt' }),
  C('Silent Image', 'create', ['light', 'mind'], 'ball', 'held', 2),
];

/** The spells of the second rank (Stage M13): D&D's second-level spells, written in an adept's tome. */
export const SECOND_RANK: SpellData[] = [
  C('Animal Messenger', 'bind', ['life', 'mind'], 'target', 'instant', 2, { focus: 'message' }),
  C('Barkskin', 'protect', ['life', 'earth'], 'touch', 'hour', 3),
  C('Stoneskin', 'protect', ['earth'], 'self', 'hour', 4),
  C('Blindness', 'alter', ['dark'], 'target', 'minute', 3),
  C('Deafness', 'shape', ['sound'], 'target', 'minute', 3),
  C('Silence', 'alter', ['sound'], 'ball', 'minutes', 3),
  C('Blur', 'alter', ['light', 'mind'], 'self', 'minute', 3),
  C('Calm Emotions', 'bind', ['life', 'mind'], 'burst', 'minute', 3),
  C('Madness', 'bind', ['mind', 'fire'], 'target', 'minute', 3),
  C('Darkness', 'create', ['dark'], 'ball', 'minutes', 3),
  C('Death and Decay', 'create', ['death'], 'ground', 'minute', 3),
  C('Dust Devil', 'create', ['wind', 'earth'], 'ball', 'minute', 3),
  C('Enhance Ability', 'alter', ['life'], 'touch', 'hour', 3, { focus: 'trait', trait: 'strength' }),
  C('Enlarge', 'alter', ['life'], 'touch', 'minute', 3, { focus: 'size', dir: 'grow' }),
  C('Reduce', 'alter', ['life'], 'touch', 'minute', 3, { focus: 'size', dir: 'shed' }),
  C('Enthrall', 'bind', ['mind', 'sound'], 'cone', 'minute', 3),
  C('Sense Traps', 'sense', ['earth'], 'self', 'instant', 3),
  C('Heat Metal', 'alter', ['fire'], 'target', 'minute', 3, { focus: 'metal' }),
  C('Hold Person', 'bind', ['telekinetic'], 'target', 'minute', 3),
  C('Invisibility', 'alter', ['light'], 'self', 'hour', 3),
  C('Restoration', 'unbind', ['life'], 'touch', 'instant', 3),
  C('Levitate', 'shape', ['telekinetic'], 'target', 'minutes', 3),
  C('Misty Step', 'shape', ['water'], 'target', 'instant', 3, { form: 'mist' }),
  C('See Invisibility', 'alter', ['spirit'], 'self', 'hour', 3),
  C('Shatter', 'harm', ['sound'], 'ball', 'instant', 3),
  // Web (Stage M14): Bind with a Swarm over an area, webbing of its own (Entangle's brambles are Bind with Life).
  C('Web', 'bind', ['life', 'wind'], 'ground', 'minutes', 3),
];

/** The spells of the third rank (Stage M14): D&D's third-level spells as the user listed them, written in a master's codex. */
export const THIRD_RANK: SpellData[] = [
  C('Wither and Bloom', 'harm', ['life', 'death'], 'ball', 'instant', 4),
  C('Blink', 'protect', ['space', 'spirit'], 'self', 'minute', 3),
  C('Call Lightning', 'harm', ['light', 'wind'], 'aerial', 'held', 4),
  C('Chilling Fog', 'create', ['wind', 'water'], 'ground', 'minutes', 3, { form: 'frozen' }),
  C('Daylight', 'create', ['light'], 'aura', 'hour', 5),
  C('Dispel Magic', 'unbind', ['spirit'], 'target', 'instant', 5),
  C('Feign Death', 'shape', ['death'], 'self', 'hour', 3),
  C('Fly', 'shape', ['telekinetic', 'wind'], 'self', 'minutes', 4),
  C('Life Transference', 'create', ['life', 'death'], 'touch', 'instant', 4),
  C('Gaseous Form', 'alter', ['water', 'spirit'], 'self', 'minutes', 4, { form: 'mist', focus: 'form', shape: 'mist' }),
  C('Plant Growth', 'create', ['life'], 'ground', 'minutes', 3),
  C('Rain of Fire', 'harm', ['fire'], 'aerial', 'minute', 4),
  C('Call Rain', 'alter', ['water'], 'self', 'hours', 6, { form: 'flowing', focus: 'sky', dir: 'grow' }),
  C('Bestow Curse', 'bind', ['curse'], 'target', 'day', 3, { curse: { type: 'ill-luck', lift: 'moon' } }),
  C('Remove Curse', 'unbind', ['curse'], 'touch', 'instant', 4),
  C('Tidal Wave', 'harm', ['water'], 'wall', 'instant', 4, { form: 'flowing' }),
  C('Weather Ward', 'protect', ['wind'], 'self', 'hours', 3),
  C('Water Walk', 'shape', ['water'], 'self', 'hour', 3, { form: 'flowing' }),
  C('Water Breathing', 'protect', ['water'], 'self', 'hour', 3, { form: 'flowing' }),
  C('Wall of Sand', 'create', ['wind', 'earth'], 'wall', 'minutes', 3),
  C('Wall of Wind', 'create', ['wind'], 'wall', 'minutes', 3),
  C('Wall of Fire', 'create', ['fire'], 'wall', 'minute', 4),
  C('Wall of Ice', 'create', ['water'], 'wall', 'minutes', 3, { form: 'frozen' }),
  C('Wall of Stone', 'create', ['earth'], 'wall', 'hour', 4),
  C('Blight', 'harm', ['death'], 'target', 'instant', 5),
  C('Grasping Vines', 'bind', ['life'], 'target', 'minute', 3, { toward: true }),
  C('Hallucinations', 'alter', ['light', 'mind'], 'target', 'minutes', 3),
  C('Veil Another', 'alter', ['light'], 'touch', 'hour', 3, { focus: 'unseen' }),
];

/** The codex's name, its price where magic is taught (copper), and one spell book found in so many. */
export const CODEX = "A Master's Codex";
export const CODEX_PRICE = 1500;
export const CODEX_FOUND = 24;

/** The tome's name, its price where magic is taught (copper), and one spell book found in so many. */
export const TOME = "An Adept's Tome";
export const TOME_PRICE = 600;
export const TOME_FOUND = 16;

/** The grimoire's name, its price where magic is taught (copper), and one spell book found in so many. */
export const GRIMOIRE = "A Journeyman's Grimoire";
export const GRIMOIRE_PRICE = 240;
export const GRIMOIRE_FOUND = 10;

/** The primer's name, as a spell book's. */
export const PRIMER = "An Apprentice's Primer";
/** Its price where magic is taught (copper). */
export const PRIMER_PRICE = 80;
/** One spell book found in so many is a primer. */
export const PRIMER_FOUND = 6;

/** A primer (or, `grimoire`, the grimoire): a spell book named so, with its spells written in it (in a people's script, where given). */
export function primerBook(script?: number, grimoire: boolean | 'tome' | 'codex' = false): Item {
  const it = makeItem('spell_book', { name: grimoire === 'codex' ? CODEX : grimoire === 'tome' ? TOME : grimoire ? GRIMOIRE : PRIMER });
  it.spells = (grimoire === 'codex' ? THIRD_RANK : grimoire === 'tome' ? SECOND_RANK : grimoire ? FIRST_RANK : CANTRIPS).map((sp) => ({ ...sp, elements: [...sp.elements], components: [...sp.components] }));
  if (script !== undefined) it.script = script;
  return it;
}
