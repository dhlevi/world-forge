/**
 * Spells renamed (from play, 24 December 2026: names of the game's own, in place of those of another), by the name each had: a saved
 * game's spells, books and things imbued take the new ones as it is loaded (game/migrate.ts).
 */
export const RENAMED: Readonly<Record<string, string>> = {
  'Acid Splash': 'Acid Spatter', 'Blade Ward': 'Turn Blades', 'Dancing Lights': 'Wisp Lights', 'Infestation': 'Crawling Vermin',
  'Lightning Lure': 'Lightning Lash', 'Poison Spray': 'Breath of Poison', 'Shocking Grasp': 'Lightning Touch', 'True Strike': 'Sure Aim',
  'Animal Friendship': 'Gentle Beasts', 'Beast Bond': "A Beast's Eyes", 'Find Familiar': 'Call a Familiar', 'Catapult': 'Hurl',
  'Comprehend Language': 'Gift of Tongues', 'Disguise Self': 'Borrowed Face', 'Earth Tremor': 'Shake the Ground', 'Ensnaring Strike': 'Snaring Blow',
  'Entangle': 'Clutching Roots', 'Feather Fall': 'Soft Landing', 'Fog Cloud': 'Raise Fog', 'Freezing Trap': 'Frost Snare',
  'Grease': 'Slick Ground', 'Hail of Thorns': 'Burst of Thorns', 'Hex': 'Ill Wish', 'Heroism': 'Stout Heart',
  'Ice Knife': 'Ice Shard', 'Identify': 'Read a Thing', 'Inflict Wounds': 'Open Wounds', 'Jump': 'Great Leap',
  'Mage Armour': 'Unseen Mail', 'Purify Food and Drink': 'Cleanse Food and Drink', 'Shield': 'Sudden Shield', 'Silent Image': 'Mirage',
  'Animal Messenger': 'Winged Messenger', 'Barkskin': 'Skin of Bark', 'Stoneskin': 'Skin of Stone', 'Blur': 'Shimmer',
  'Calm Emotions': 'Still Tempers', 'Death and Decay': 'Ground of Rot', 'Enhance Ability': 'Heighten', 'Enlarge': 'Grow',
  'Reduce': 'Shrink', 'Enthrall': 'Hold the Crowd', 'Heat Metal': 'Searing Metal', 'Hold Person': 'Hold Fast',
  'Restoration': 'Make Whole', 'Misty Step': 'Short Step', 'See Invisibility': 'See the Unseen', 'Shatter': 'Breaking Note',
  'Web': 'Spin a Web', 'Wither and Bloom': 'Life for Life', 'Blink': 'Flicker', 'Call Lightning': 'Lightning from the Sky',
  'Dispel Magic': 'Unravel Magic', 'Feign Death': 'Seeming Death', 'Life Transference': 'Give of Life', 'Gaseous Form': 'Body of Mist',
  'Plant Growth': 'Green Growth', 'Bestow Curse': 'Lay a Curse', 'Remove Curse': 'Lift a Curse', 'Tidal Wave': 'Great Wave',
  'Water Walk': 'Walk on Water', 'Water Breathing': 'Breathe Water', 'Blight': 'Withering Touch', 'Ice Storm': 'Storm of Hail',
  'Summon Fire Elemental': 'Call a Fire Spirit', 'Summon Water Elemental': 'Call a Water Spirit', 'Summon Air Elemental': 'Call an Air Spirit', 'Summon Earth Elemental': 'Call an Earth Spirit',
  'Contagion': 'Plague Touch', 'Flame Strike': 'Pillar of Fire', 'Insect Plague': 'Cloud of Locusts', 'Legend Lore': 'Old Tales',
  'Mass Cure Wounds': 'Heal the Company', 'Mass Ward': 'Ward the Company', 'Mass Enhance Ability': 'Heighten the Company', 'Modify Memory': 'Unwrite Memory',
  'Passwall': 'Door in the Wall', 'Teleportation Circle': 'Draw a Waygate', 'Step Through the Circle': 'Step Through the Waygate', 'Tree Stride': 'Walk Through Trees',
  'Blade Barrier': 'Wall of Blades', 'Chain Lightning': 'Leaping Lightning', 'Circle of Death': 'Ring of Death', 'Disintegrate': 'Unmake',
  'Druid Grove': 'Guarded Grove', 'Eyebite': 'Evil Eye', 'Find the Path': 'Know the Way', 'Flesh to Stone': 'Turn to Stone',
  'Stone to Flesh': 'Turn from Stone', 'Move Earth': 'Heave Earth', 'Mental Prison': 'Prison of the Mind', 'Moonbeam': 'Shaft of Moonlight',
  'Sunbeam': 'Shaft of Sunlight', 'True Seeing': 'Clear Sight', 'Delayed Blast Fireball': 'Waiting Fire', 'Fire Storm': 'Storm of Fire',
  'Finger of Death': 'Pointing Death', 'Project Image': 'Send a Likeness', 'Regenerate': 'Grow Anew', 'Mass Wilting': 'Great Withering',
  'Clone': 'Second Body', 'Control Weather': 'Command the Weather', 'Feeblemind': 'Empty the Mind', 'Incendiary Cloud': 'Burning Cloud',
  'Iron Body': 'Body of Iron', 'Prismatic Wall': 'Wall of Seven Colours', 'Time Stop': 'Stop Time', 'Wail of the Banshee': 'The Keening',
  'Weird': 'Waking Nightmare',
};

/** The spells within something saved renamed (anything with a name, an effect and its elements is a spell), and what is named for one. */
export function renameSpells(x: unknown): void {
  if (!x || typeof x !== 'object') return;
  if (Array.isArray(x)) {
    for (const y of x) if (y && typeof y === 'object') renameSpells(y);
    return;
  }
  const o = x as Record<string, unknown>, to = typeof o.name === 'string' && typeof o.effect === 'string' && Array.isArray(o.elements) ? own(o.name) : undefined;
  if (to) o.name = to;
  // (A condition or a mark says which spell laid it.)
  if (typeof o.spell === 'string' && own(o.spell)) o.spell = own(o.spell);
  for (const v of Object.values(o)) if (v && typeof v === 'object') renameSpells(v);
}
const own = (name: string): string | undefined => (Object.hasOwn(RENAMED, name) ? RENAMED[name] : undefined);
