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

/** The spells of the fourth rank (Stage M15): D&D's fourth-level spells as the user listed them, written in a warden's folio. */
export const FOURTH_RANK: SpellData[] = [
  C('Ice Storm', 'harm', ['wind', 'water'], 'aerial', 'instant', 6, { form: 'frozen' }),
  C('Starfall', 'harm', ['light', 'earth'], 'aerial', 'instant', 6),
  C('Sticks to Snakes', 'alter', ['life'], 'target', 'minutes', 4),
  C('Summon Beast', 'bind', ['life', 'spirit'], 'target', 'minutes', 6, { focus: 'calling' }),
  C('Summon Fire Elemental', 'bind', ['fire', 'spirit'], 'target', 'minutes', 6, { focus: 'calling' }),
  C('Summon Water Elemental', 'bind', ['water', 'spirit'], 'target', 'minutes', 6, { form: 'flowing', focus: 'calling' }),
  C('Summon Air Elemental', 'bind', ['wind', 'spirit'], 'target', 'minutes', 6, { focus: 'calling' }),
  C('Summon Earth Elemental', 'bind', ['earth', 'spirit'], 'target', 'minutes', 6, { focus: 'calling' }),
  C('Contagion', 'harm', ['life', 'death', 'curse'], 'touch', 'instant', 5),
];

/** The spells of the fifth rank (Stage M15), written in an archmage's libram. The mass spells reach only allies. */
export const FIFTH_RANK: SpellData[] = [
  C('Flame Strike', 'harm', ['fire', 'light'], 'aerial', 'instant', 6),
  C('Hold Person', 'bind', ['telekinetic'], 'target', 'minute', 5),
  C('Insect Plague', 'create', ['life', 'wind'], 'aerial', 'minutes', 5),
  C('Legend Lore', 'sense', ['spirit'], 'target', 'instant', 5, { focus: 'lore' }),
  C('Maelstrom', 'shape', ['water'], 'ground', 'minute', 5, { form: 'flowing' }),
  C('Mass Cure Wounds', 'create', ['life'], 'aura', 'instant', 5, { only: 'allies' }),
  C('Mass Ward', 'protect', ['earth'], 'aura', 'minutes', 5, { only: 'allies' }),
  C('Mass Enhance Ability', 'alter', ['life'], 'aura', 'minutes', 5, { focus: 'trait', trait: 'strength', only: 'allies' }),
  C('Modify Memory', 'shape', ['mind'], 'target', 'instant', 5),
  C('Passwall', 'shape', ['earth'], 'touch', 'minutes', 5),
  C('Scrying', 'sense', ['mind'], 'named', 'instant', 5),
  C('Spirit Lantern', 'create', ['light', 'spirit'], 'aura', 'hour', 5),
  C('Teleportation Circle', 'create', ['space'], 'self', 'day', 6, { focus: 'circle' }),
  C('Step Through the Circle', 'shape', ['space'], 'self', 'instant', 6, { focus: 'circle' }),
  C('Tree Stride', 'shape', ['space', 'life'], 'target', 'instant', 5),
  C('Wave of Exhaustion', 'alter', ['death'], 'cone', 'minute', 5),
  C('Blade Barrier', 'create', ['telekinetic', 'earth'], 'wall', 'minute', 6),
];

/** The spells of the sixth rank (Stage M15), written in the book of the high circle. */
export const SIXTH_RANK: SpellData[] = [
  C('Chain Lightning', 'harm', ['light', 'wind'], 'chain', 'instant', 6),
  C('Circle of Death', 'harm', ['death'], 'ball', 'instant', 7),
  C('Combustion', 'alter', ['fire'], 'target', 'instant', 6),
  C('Disintegrate', 'harm', ['acid', 'space'], 'ray', 'instant', 7),
  C('Druid Grove', 'protect', ['life'], 'ground', 'day', 6),
  C('Eyebite', 'bind', ['mind', 'dark', 'sound'], 'target', 'held', 6),
  C('Find the Path', 'sense', ['space'], 'self', 'hours', 6, { focus: 'way' }),
  C('Flesh to Stone', 'alter', ['earth'], 'target', 'minutes', 7, { focus: 'stone', dir: 'grow' }),
  C('Stone to Flesh', 'alter', ['earth'], 'touch', 'instant', 6, { focus: 'stone', dir: 'shed' }),
  C('Elemental Immunity', 'protect', ['fire'], 'self', 'hour', 8),
  C('Elemental Armour', 'protect', ['water'], 'self', 'minutes', 6, { form: 'frozen' }),
  C('Move Earth', 'shape', ['earth'], 'ground', 'hours', 6),
  C('Mental Prison', 'bind', ['light', 'mind'], 'target', 'minute', 6),
  C('Moonbeam', 'harm', ['light', 'spirit'], 'aerial', 'held', 6),
  C('Sunbeam', 'harm', ['fire', 'light'], 'ray', 'held', 6),
  C('True Seeing', 'alter', ['spirit'], 'self', 'hour', 6),
];

/** The spells of the seventh rank (Stage M16), written in a grand grimoire. */
export const SEVENTH_RANK: SpellData[] = [
  C('Delayed Blast Fireball', 'harm', ['fire'], 'ball', 'instant', 7, { trigger: 'delay', wait: 12 }),
  C('Fire Storm', 'harm', ['fire', 'wind', 'earth'], 'aerial', 'instant', 7),
  C('Finger of Death', 'harm', ['death'], 'target', 'instant', 7),
  C('Project Image', 'create', ['light', 'mind'], 'target', 'held', 7),
  C('Regenerate', 'create', ['life'], 'touch', 'hours', 7),
  C('Resurrection', 'unbind', ['death'], 'touch', 'instant', 7),
  C('Mass Wilting', 'harm', ['life', 'death'], 'ball', 'instant', 7),
  C('Clone', 'create', ['life'], 'self', 'lasting', 8, { focus: 'clone' }),
  C('Control Weather', 'alter', ['wind'], 'self', 'hours', 8, { focus: 'sky', dir: 'grow' }),
];

/** The spells of the eighth rank (Stage M16), written in the book of the eighth seal. */
export const EIGHTH_RANK: SpellData[] = [
  C('Feeblemind', 'alter', ['mind'], 'target', 'instant', 8),
  C('Incendiary Cloud', 'create', ['fire', 'wind', 'earth'], 'aerial', 'minute', 8),
  C('Iron Body', 'alter', ['earth'], 'self', 'hour', 8, { focus: 'iron' }),
];

/** The spells of the ninth rank (Stage M16), written in the last book. A wish is taught by no college: only this book holds it. */
export const NINTH_RANK: SpellData[] = [
  C('Invulnerability', 'protect', ['spirit'], 'self', 'held', 9),
  C('Prismatic Wall', 'create', ['light', 'fire', 'water'], 'wall', 'hour', 9),
  C('Time Stop', 'alter', ['time'], 'self', 'instant', 9),
  C('Wail of the Banshee', 'harm', ['death', 'sound'], 'burst', 'instant', 9),
  C('Weird', 'bind', ['mind', 'dark', 'sound'], 'ball', 'held', 9),
  C('Wish', 'create', ['spirit'], 'self', 'instant', 9, { focus: 'wish' }),
];

/** The books of the top ranks (Stage M16): their names, prices where magic is taught (copper), and one spell book found in so many. The last is never sold. */
export const GRAND = 'The Grand Grimoire', GRAND_PRICE = 25000, GRAND_FOUND = 150;
export const SEAL = 'The Book of the Eighth Seal', SEAL_PRICE = 50000, SEAL_FOUND = 250;
export const LAST = 'The Last Book', LAST_FOUND = 400;

/** The books of the high ranks (Stage M15): their names, prices where magic is taught (copper), and one spell book found in so many. */
export const FOLIO = "A Warden's Folio", FOLIO_PRICE = 3000, FOLIO_FOUND = 40;
export const LIBRAM = "An Archmage's Libram", LIBRAM_PRICE = 6000, LIBRAM_FOUND = 60;
export const HIGHBOOK = 'The Book of the High Circle', HIGHBOOK_PRICE = 12000, HIGHBOOK_FOUND = 90;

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
/** A spell book of a rank: false the primer, true the grimoire, then the tome, the codex, and the books of the high ranks. */
export type BookKind = boolean | 'tome' | 'codex' | 'folio' | 'libram' | 'highbook' | 'grand' | 'seal' | 'last';
const BOOKS: Record<string, { name: string; spells: SpellData[] }> = {
  false: { name: PRIMER, spells: CANTRIPS }, true: { name: GRIMOIRE, spells: FIRST_RANK }, tome: { name: TOME, spells: SECOND_RANK }, codex: { name: CODEX, spells: THIRD_RANK },
  folio: { name: FOLIO, spells: FOURTH_RANK }, libram: { name: LIBRAM, spells: FIFTH_RANK }, highbook: { name: HIGHBOOK, spells: SIXTH_RANK },
  grand: { name: GRAND, spells: SEVENTH_RANK }, seal: { name: SEAL, spells: EIGHTH_RANK }, last: { name: LAST, spells: NINTH_RANK },
};

/** A primer (or, `grimoire`, a book of a higher rank): a spell book named so, with its spells written in it (in a people's script, where given). */
export function primerBook(script?: number, grimoire: BookKind = false): Item {
  const b = BOOKS[String(grimoire)];
  const it = makeItem('spell_book', { name: b.name });
  it.spells = b.spells.map((sp) => ({ ...sp, elements: [...sp.elements], components: [...sp.components] }));
  if (script !== undefined) it.script = script;
  return it;
}

/** Which book of a rank a found spell book is, by a roll from 0 to 1 (null: a mage's own few spells). */
export function bookFound(roll: number): BookKind | null {
  let at = 0;
  for (const [kind, n] of [[false, PRIMER_FOUND], [true, GRIMOIRE_FOUND], ['tome', TOME_FOUND], ['codex', CODEX_FOUND], ['folio', FOLIO_FOUND], ['libram', LIBRAM_FOUND], ['highbook', HIGHBOOK_FOUND], ['grand', GRAND_FOUND], ['seal', SEAL_FOUND], ['last', LAST_FOUND]] as [BookKind, number][]) {
    at += 1 / n;
    if (roll < at) return kind;
  }
  return null;
}
