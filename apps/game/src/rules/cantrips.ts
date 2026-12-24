/**
 * The cantrips (docs/design/magic.md, Stage M11): fifteen small everyday spells, each made of the
 * parts as any spell is, written in an apprentice's primer (sold by those who teach magic, and found
 * among spell books) and among a mage's first spells (data/magic/parts.json, each school's spells).
 */
import type { SpellData } from '../actors/components';
import { makeItem, type Item } from '../actors/items/item';

const C = (name: string, effect: string, elements: string[], emit: string, duration: string, power: number, more: Partial<SpellData> = {}): SpellData =>
  ({ name, effect, elements, emit, duration, power, components: ['verbal', 'signs'], ...more });

export const CANTRIPS: SpellData[] = [
  C('Acid Spatter', 'harm', ['acid'], 'ball', 'instant', 1),
  C('Arcane Pulse', 'harm', ['telekinetic'], 'ray', 'instant', 1),
  C('Turn Blades', 'protect', ['telekinetic'], 'self', 'minute', 2),
  C('Wisp Lights', 'create', ['light'], 'ball', 'held', 1),
  C('Create Fire', 'create', ['fire'], 'target', 'minute', 2),
  C('Move Fire', 'shape', ['fire'], 'target', 'instant', 2),
  C('Touch of Cold', 'harm', ['death'], 'touch', 'instant', 2),
  C('Friendliness', 'alter', ['mind'], 'target', 'minute', 2, { focus: 'regard' }),
  C('Guidance', 'sense', ['spirit'], 'touch', 'minute', 2, { focus: 'deed' }),
  C('Crawling Vermin', 'harm', ['life', 'wind'], 'target', 'instant', 1),
  C('Light', 'create', ['light'], 'self', 'hour', 2),
  C('Lightning Lash', 'harm', ['light', 'wind'], 'ray', 'instant', 1, { toward: true }),
  C('Mending', 'shape', ['earth'], 'touch', 'instant', 2, { focus: 'wear' }),
  C('Message', 'create', ['sound'], 'target', 'instant', 1, { focus: 'words' }),
  C('Disorient', 'alter', ['mind', 'wind'], 'target', 'instant', 1),
];

/**
 * The spells of the first rank (Stage M12): those of the user's list, written
 * in a journeyman's grimoire.
 */
export const FIRST_RANK: SpellData[] = [
  C('Illusion', 'create', ['light', 'mind'], 'target', 'minute', 2),
  C('Breath of Poison', 'harm', ['life', 'acid'], 'cone', 'instant', 2),
  C('Resistance', 'protect', ['spirit'], 'touch', 'minute', 2),
  C('Lightning Touch', 'harm', ['light', 'wind'], 'touch', 'instant', 2),
  C('Staunch Bleeding', 'create', ['life'], 'touch', 'instant', 2),
  C('Open Door', 'shape', ['acid'], 'touch', 'instant', 2),
  C('Phantom Sound', 'create', ['sound'], 'target', 'instant', 2),
  C('Booming Voice', 'alter', ['sound'], 'self', 'minutes', 2, { focus: 'voice' }),
  C('Sure Aim', 'sense', ['spirit'], 'self', 'minute', 3, { focus: 'deed' }),
  C('Mockery', 'harm', ['mind', 'sound'], 'target', 'instant', 2),
  C('Alarm', 'create', ['sound'], 'placed', 'hours', 2, { when: 'cross', who: 'others' }),
  C('Gentle Beasts', 'bind', ['life', 'mind'], 'target', 'minutes', 2),
  C("A Beast's Eyes", 'sense', ['life', 'mind'], 'target', 'minutes', 2, { focus: 'bond' }),
  C('Call a Familiar', 'bind', ['life', 'spirit'], 'self', 'instant', 2, { focus: 'familiar' }),
  C('Hurl', 'harm', ['telekinetic'], 'target', 'instant', 3),
  C('Chains of Ice', 'bind', ['water'], 'target', 'minute', 2, { form: 'frozen' }),
  C('Charm', 'alter', ['mind'], 'target', 'hour', 3, { focus: 'regard' }),
  C('Gift of Tongues', 'sense', ['mind'], 'self', 'hour', 2, { focus: 'tongues' }),
  C('Borrowed Face', 'alter', ['light'], 'self', 'hour', 2, { focus: 'face' }),
  C('Shake the Ground', 'harm', ['earth'], 'burst', 'instant', 2),
  C('Snaring Blow', 'bind', ['life'], 'target', 'minute', 2, { trigger: 'strike' }),
  C('Clutching Roots', 'bind', ['life'], 'ground', 'minute', 2),
  C('Speed', 'alter', ['time'], 'self', 'minute', 2),
  C('Soft Landing', 'alter', ['wind'], 'self', 'minute', 2),
  C('Raise Fog', 'create', ['water'], 'ball', 'minutes', 2, { form: 'mist' }),
  C('Frost Snare', 'harm', ['water'], 'placed', 'hours', 2, { form: 'frozen', when: 'cross', who: 'others' }),
  C('Conjure Food', 'create', ['life'], 'self', 'instant', 2, { focus: 'food' }),
  C('Slick Ground', 'create', ['water'], 'ground', 'minute', 2, { form: 'frozen' }),
  C('Burst of Thorns', 'harm', ['life', 'earth'], 'ball', 'instant', 2, { trigger: 'strike' }),
  C('Ill Wish', 'alter', ['curse'], 'target', 'minutes', 2),
  C('Stout Heart', 'protect', ['mind'], 'touch', 'minutes', 2),
  C('Ice Shard', 'harm', ['water'], 'ball', 'instant', 2, { form: 'frozen' }),
  C('Read a Thing', 'sense', ['spirit'], 'touch', 'instant', 1, { focus: 'lore' }),
  C('Open Wounds', 'harm', ['death'], 'touch', 'instant', 4),
  C('Great Leap', 'shape', ['wind'], 'target', 'instant', 2),
  C('Unseen Mail', 'protect', ['telekinetic'], 'self', 'hours', 2),
  C('Cleanse Food and Drink', 'unbind', ['water'], 'touch', 'instant', 1),
  C('Sickness', 'harm', ['death', 'life'], 'ray', 'instant', 2),
  C('Sudden Shield', 'protect', ['telekinetic'], 'self', 'minute', 3, { trigger: 'hurt' }),
  C('Mirage', 'create', ['light', 'mind'], 'ball', 'held', 2),
];

/** The spells of the second rank (Stage M13): those of the user's list, written in an adept's tome. */
export const SECOND_RANK: SpellData[] = [
  C('Winged Messenger', 'bind', ['life', 'mind'], 'target', 'instant', 2, { focus: 'message' }),
  C('Skin of Bark', 'protect', ['life', 'earth'], 'touch', 'hour', 3),
  C('Skin of Stone', 'protect', ['earth'], 'self', 'hour', 4),
  C('Blindness', 'alter', ['dark'], 'target', 'minute', 3),
  C('Deafness', 'shape', ['sound'], 'target', 'minute', 3),
  C('Silence', 'alter', ['sound'], 'ball', 'minutes', 3),
  C('Shimmer', 'alter', ['light', 'mind'], 'self', 'minute', 3),
  C('Still Tempers', 'bind', ['life', 'mind'], 'burst', 'minute', 3),
  C('Madness', 'bind', ['mind', 'fire'], 'target', 'minute', 3),
  C('Darkness', 'create', ['dark'], 'ball', 'minutes', 3),
  C('Ground of Rot', 'create', ['death'], 'ground', 'minute', 3),
  C('Dust Devil', 'create', ['wind', 'earth'], 'ball', 'minute', 3),
  C('Heighten', 'alter', ['life'], 'touch', 'hour', 3, { focus: 'trait', trait: 'strength' }),
  C('Grow', 'alter', ['life'], 'touch', 'minute', 3, { focus: 'size', dir: 'grow' }),
  C('Shrink', 'alter', ['life'], 'touch', 'minute', 3, { focus: 'size', dir: 'shed' }),
  C('Hold the Crowd', 'bind', ['mind', 'sound'], 'cone', 'minute', 3),
  C('Sense Traps', 'sense', ['earth'], 'self', 'instant', 3),
  C('Searing Metal', 'alter', ['fire'], 'target', 'minute', 3, { focus: 'metal' }),
  C('Hold Fast', 'bind', ['telekinetic'], 'target', 'minute', 3),
  C('Invisibility', 'alter', ['light'], 'self', 'hour', 3),
  C('Make Whole', 'unbind', ['life'], 'touch', 'instant', 3),
  C('Levitate', 'shape', ['telekinetic'], 'target', 'minutes', 3),
  C('Short Step', 'shape', ['water'], 'target', 'instant', 3, { form: 'mist' }),
  C('See the Unseen', 'alter', ['spirit'], 'self', 'hour', 3),
  C('Breaking Note', 'harm', ['sound'], 'ball', 'instant', 3),
  // Web (Stage M14): Bind with a Swarm over an area, webbing of its own (Clutching Roots's brambles are Bind with Life).
  C('Spin a Web', 'bind', ['life', 'wind'], 'ground', 'minutes', 3),
];

/** The spells of the third rank (Stage M14): those of the user's list, written in a master's codex. */
export const THIRD_RANK: SpellData[] = [
  C('Life for Life', 'harm', ['life', 'death'], 'ball', 'instant', 4),
  C('Flicker', 'protect', ['space', 'spirit'], 'self', 'minute', 3),
  C('Lightning from the Sky', 'harm', ['light', 'wind'], 'aerial', 'held', 4),
  C('Chilling Fog', 'create', ['wind', 'water'], 'ground', 'minutes', 3, { form: 'frozen' }),
  C('Daylight', 'create', ['light'], 'aura', 'hour', 5),
  C('Unravel Magic', 'unbind', ['spirit'], 'target', 'instant', 5),
  C('Seeming Death', 'shape', ['death'], 'self', 'hour', 3),
  C('Fly', 'shape', ['telekinetic', 'wind'], 'self', 'minutes', 4),
  C('Give of Life', 'create', ['life', 'death'], 'touch', 'instant', 4),
  C('Body of Mist', 'alter', ['water', 'spirit'], 'self', 'minutes', 4, { form: 'mist', focus: 'form', shape: 'mist' }),
  C('Green Growth', 'create', ['life'], 'ground', 'minutes', 3),
  C('Rain of Fire', 'harm', ['fire'], 'aerial', 'minute', 4),
  C('Call Rain', 'alter', ['water'], 'self', 'hours', 6, { form: 'flowing', focus: 'sky', dir: 'grow' }),
  C('Lay a Curse', 'bind', ['curse'], 'target', 'day', 3, { curse: { type: 'ill-luck', lift: 'moon' } }),
  C('Lift a Curse', 'unbind', ['curse'], 'touch', 'instant', 4),
  C('Great Wave', 'harm', ['water'], 'wall', 'instant', 4, { form: 'flowing' }),
  C('Weather Ward', 'protect', ['wind'], 'self', 'hours', 3),
  C('Walk on Water', 'shape', ['water'], 'self', 'hour', 3, { form: 'flowing' }),
  C('Breathe Water', 'protect', ['water'], 'self', 'hour', 3, { form: 'flowing' }),
  C('Wall of Sand', 'create', ['wind', 'earth'], 'wall', 'minutes', 3),
  C('Wall of Wind', 'create', ['wind'], 'wall', 'minutes', 3),
  C('Wall of Fire', 'create', ['fire'], 'wall', 'minute', 4),
  C('Wall of Ice', 'create', ['water'], 'wall', 'minutes', 3, { form: 'frozen' }),
  C('Wall of Stone', 'create', ['earth'], 'wall', 'hour', 4),
  C('Withering Touch', 'harm', ['death'], 'target', 'instant', 5),
  C('Grasping Vines', 'bind', ['life'], 'target', 'minute', 3, { toward: true }),
  C('Hallucinations', 'alter', ['light', 'mind'], 'target', 'minutes', 3),
  C('Veil Another', 'alter', ['light'], 'touch', 'hour', 3, { focus: 'unseen' }),
];

/** The spells of the fourth rank (Stage M15): those of the user's list, written in a warden's folio. */
export const FOURTH_RANK: SpellData[] = [
  C('Storm of Hail', 'harm', ['wind', 'water'], 'aerial', 'instant', 6, { form: 'frozen' }),
  C('Starfall', 'harm', ['light', 'earth'], 'aerial', 'instant', 6),
  C('Sticks to Snakes', 'alter', ['life'], 'target', 'minutes', 4),
  C('Summon Beast', 'bind', ['life', 'spirit'], 'target', 'minutes', 6, { focus: 'calling' }),
  C('Call a Fire Spirit', 'bind', ['fire', 'spirit'], 'target', 'minutes', 6, { focus: 'calling' }),
  C('Call a Water Spirit', 'bind', ['water', 'spirit'], 'target', 'minutes', 6, { form: 'flowing', focus: 'calling' }),
  C('Call an Air Spirit', 'bind', ['wind', 'spirit'], 'target', 'minutes', 6, { focus: 'calling' }),
  C('Call an Earth Spirit', 'bind', ['earth', 'spirit'], 'target', 'minutes', 6, { focus: 'calling' }),
  C('Plague Touch', 'harm', ['life', 'death', 'curse'], 'touch', 'instant', 5),
];

/** The spells of the fifth rank (Stage M15), written in an archmage's libram. The mass spells reach only allies. */
export const FIFTH_RANK: SpellData[] = [
  C('Pillar of Fire', 'harm', ['fire', 'light'], 'aerial', 'instant', 6),
  C('Hold Fast', 'bind', ['telekinetic'], 'target', 'minute', 5),
  C('Cloud of Locusts', 'create', ['life', 'wind'], 'aerial', 'minutes', 5),
  C('Old Tales', 'sense', ['spirit'], 'target', 'instant', 5, { focus: 'lore' }),
  C('Maelstrom', 'shape', ['water'], 'ground', 'minute', 5, { form: 'flowing' }),
  C('Heal the Company', 'create', ['life'], 'aura', 'instant', 5, { only: 'allies' }),
  C('Ward the Company', 'protect', ['earth'], 'aura', 'minutes', 5, { only: 'allies' }),
  C('Heighten the Company', 'alter', ['life'], 'aura', 'minutes', 5, { focus: 'trait', trait: 'strength', only: 'allies' }),
  C('Unwrite Memory', 'shape', ['mind'], 'target', 'instant', 5),
  C('Door in the Wall', 'shape', ['earth'], 'touch', 'minutes', 5),
  C('Scrying', 'sense', ['mind'], 'named', 'instant', 5),
  C('Spirit Lantern', 'create', ['light', 'spirit'], 'aura', 'hour', 5),
  C('Draw a Waygate', 'create', ['space'], 'self', 'day', 6, { focus: 'circle' }),
  C('Step Through the Waygate', 'shape', ['space'], 'self', 'instant', 6, { focus: 'circle' }),
  C('Walk Through Trees', 'shape', ['space', 'life'], 'target', 'instant', 5),
  C('Wave of Exhaustion', 'alter', ['death'], 'cone', 'minute', 5),
  C('Wall of Blades', 'create', ['telekinetic', 'earth'], 'wall', 'minute', 6),
];

/** The spells of the sixth rank (Stage M15), written in the book of the high circle. */
export const SIXTH_RANK: SpellData[] = [
  C('Leaping Lightning', 'harm', ['light', 'wind'], 'chain', 'instant', 6),
  C('Ring of Death', 'harm', ['death'], 'ball', 'instant', 7),
  C('Combustion', 'alter', ['fire'], 'target', 'instant', 6),
  C('Unmake', 'harm', ['acid', 'space'], 'ray', 'instant', 7),
  C('Guarded Grove', 'protect', ['life'], 'ground', 'day', 6),
  C('Evil Eye', 'bind', ['mind', 'dark', 'sound'], 'target', 'held', 6),
  C('Know the Way', 'sense', ['space'], 'self', 'hours', 6, { focus: 'way' }),
  C('Turn to Stone', 'alter', ['earth'], 'target', 'minutes', 7, { focus: 'stone', dir: 'grow' }),
  C('Turn from Stone', 'alter', ['earth'], 'touch', 'instant', 6, { focus: 'stone', dir: 'shed' }),
  C('Elemental Immunity', 'protect', ['fire'], 'self', 'hour', 8),
  C('Elemental Armour', 'protect', ['water'], 'self', 'minutes', 6, { form: 'frozen' }),
  C('Heave Earth', 'shape', ['earth'], 'ground', 'hours', 6),
  C('Prison of the Mind', 'bind', ['light', 'mind'], 'target', 'minute', 6),
  C('Shaft of Moonlight', 'harm', ['light', 'spirit'], 'aerial', 'held', 6),
  C('Shaft of Sunlight', 'harm', ['fire', 'light'], 'ray', 'held', 6),
  C('Clear Sight', 'alter', ['spirit'], 'self', 'hour', 6),
];

/** The spells of the seventh rank (Stage M16), written in a grand grimoire. */
export const SEVENTH_RANK: SpellData[] = [
  C('Waiting Fire', 'harm', ['fire'], 'ball', 'instant', 7, { trigger: 'delay', wait: 12 }),
  C('Storm of Fire', 'harm', ['fire', 'wind', 'earth'], 'aerial', 'instant', 7),
  C('Pointing Death', 'harm', ['death'], 'target', 'instant', 7),
  C('Send a Likeness', 'create', ['light', 'mind'], 'target', 'held', 7),
  C('Grow Anew', 'create', ['life'], 'touch', 'hours', 7),
  C('Resurrection', 'unbind', ['death'], 'touch', 'instant', 7),
  C('Great Withering', 'harm', ['life', 'death'], 'ball', 'instant', 7),
  C('Second Body', 'create', ['life'], 'self', 'lasting', 8, { focus: 'clone' }),
  C('Command the Weather', 'alter', ['wind'], 'self', 'hours', 8, { focus: 'sky', dir: 'grow' }),
];

/** The spells of the eighth rank (Stage M16), written in the book of the eighth seal. */
export const EIGHTH_RANK: SpellData[] = [
  C('Empty the Mind', 'alter', ['mind'], 'target', 'instant', 8),
  C('Burning Cloud', 'create', ['fire', 'wind', 'earth'], 'aerial', 'minute', 8),
  C('Body of Iron', 'alter', ['earth'], 'self', 'hour', 8, { focus: 'iron' }),
];

/** The spells of the ninth rank (Stage M16), written in the last book. A wish is taught by no college: only this book holds it. */
export const NINTH_RANK: SpellData[] = [
  C('Invulnerability', 'protect', ['spirit'], 'self', 'held', 9),
  C('Wall of Seven Colours', 'create', ['light', 'fire', 'water'], 'wall', 'hour', 9),
  C('Stop Time', 'alter', ['time'], 'self', 'instant', 9),
  C('The Keening', 'harm', ['death', 'sound'], 'burst', 'instant', 9),
  C('Waking Nightmare', 'bind', ['mind', 'dark', 'sound'], 'ball', 'held', 9),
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
