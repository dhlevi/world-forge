/**
 * The tile registry: every tile the local map (local/chunk.ts) can place, with how it behaves
 * in play and what its art should show. It is the single source of truth for the tile list:
 * the game's placeholder art is drawn from it, a tileset's frames are matched to it by name,
 * and TILESET.md (scripts/tileset-doc.ts) is generated from it.
 *
 * A tile is 1.5 m square (the floor-plan cell, interiors/dwelling.ts). Each map position has a
 * ground tile and, optionally, an object tile on top (a wall, a door, a tree, a bed).
 *
 * Ids are positions in these lists, kept per layer and below 256 (chunks store them as bytes).
 * New tiles go at the end of their list, so saved maps keep their meaning.
 */

export type TileLayer = 'ground' | 'object';

/**
 * How a tile's art joins its neighbours:
 * - none: one picture (variants, if any, are chosen at random per position);
 * - mask4: 16 frames by which of the four sides (N, E, S, W) join a tile of the same group
 *   (walls, fences, hedges, water edges).
 */
export type TileJoin = 'none' | 'mask4';

export interface TileDef {
  /** Stable name: the key a tileset uses for the tile's frame. */
  name: string;
  layer: TileLayer;
  /** What the art should show (for TILESET.md and the artist). */
  art: string;
  /** Shown when the player looks at the tile. */
  look: string;
  /** Can be walked through (ground: can be stood on). */
  pass: boolean;
  /** Blocks sight. */
  opaque: boolean;
  /** Placeholder colour (ground: the fill; object: the glyph). */
  colour: string;
  /** Placeholder glyph (objects). */
  glyph?: string;
  /** Tiles of one group join one another (TileJoin mask4), such as all the walls. */
  group?: string;
  /** Other groups it joins as well (a gate joins town walls, palisades and fences). */
  joins?: readonly string[];
  join?: TileJoin;
  /** Suggested number of variants to draw (default 1). */
  variants?: number;
  /** Water: deep (swim) or shallow (wade). */
  water?: 'shallow' | 'deep';
  /** A door: the name of the tile it turns into when opened or closed. */
  toggle?: string;
  /** Seconds more it takes to push through (a bush, scrub). */
  slow?: number;
  /** The chance, each time it is pushed through, of a scratch (thorns). */
  hurt?: number;
  /**
   * It stands on its own (a tree, a bush, a boulder): one can slip diagonally past it between it
   * and another such thing, as one cannot between two walls.
   */
  gap?: boolean;
}

type Def = Omit<TileDef, 'layer'>;

const g = (name: string, colour: string, look: string, art: string, more: Partial<Def> = {}): Def =>
  ({ name, colour, look, art, pass: true, opaque: false, ...more });
const o = (name: string, glyph: string, colour: string, look: string, art: string, more: Partial<Def> = {}): Def =>
  ({ name, glyph, colour, look, art, pass: false, opaque: false, ...more });

const GROUND: Def[] = [
  g('void', '#000000', 'nothing', 'Unused (id 0).'),
  // ---- Natural ground
  g('grass', '#6f9a4a', 'grass', 'Short meadow grass, a few tufts.', { variants: 4 }),
  g('grass_lush', '#5c9142', 'lush grass', 'Deep green, thick grass by water and in wet country.', { variants: 3 }),
  g('grass_dry', '#a8a25a', 'dry grass', 'Yellowed steppe or savanna grass, patches of bare earth.', { variants: 4 }),
  g('forest_floor', '#5f5a36', 'leaf litter', 'Brown leaf litter with moss under broadleaf trees.', { variants: 4 }),
  g('needle_floor', '#5b5638', 'pine needles', 'Rust-brown needle litter under conifers.', { variants: 3 }),
  g('moss', '#4f7a45', 'moss', 'Wet green moss and ferns (rainforest floor).', { variants: 3 }),
  g('jungle_floor', '#4a6a34', 'jungle floor', 'Dark damp earth, roots and broad fallen leaves.', { variants: 3 }),
  g('tundra', '#8b9a72', 'tundra', 'Low moss, lichen and sedge, grey-green.', { variants: 3 }),
  g('dirt', '#8a7350', 'bare earth', 'Packed brown earth.', { variants: 3 }),
  g('dry_earth', '#b79a6a', 'dry earth', 'Cracked pale earth with stones (cold desert, scrub).', { variants: 3 }),
  g('sand', '#d9c48a', 'sand', 'Beach or dune sand, light and fine.', { variants: 3 }),
  g('desert_sand', '#e0b878', 'desert sand', 'Warm orange desert sand with ripples.', { variants: 3 }),
  g('gravel', '#9a948a', 'gravel', 'Grey stones and grit (riverbeds, scree foot).', { variants: 3 }),
  g('rock', '#80786e', 'bare rock', 'Bare rock with cracks (steep ground, mountains).', { variants: 4 }),
  g('scree', '#958c80', 'scree', 'Loose broken stones on a slope.', { variants: 3 }),
  g('snow', '#eef2f4', 'snow', 'Clean snow with faint blue shadows.', { variants: 3 }),
  g('ice', '#cfe3ec', 'ice', 'Blue-white glacial ice.', { variants: 2 }),
  g('mud', '#6b5a3e', 'mud', 'Wet dark mud with puddles (mangrove, marsh edge).', { variants: 3 }),
  g('marsh', '#5d7451', 'marsh', 'Waterlogged ground, sedge and standing water.', { variants: 3 }),
  g('salt', '#e8e4d8', 'salt crust', 'White salt crust in polygons.', { variants: 2 }),
  // ---- Water
  g('water_shallow', '#5b8fb0', 'shallow water', 'Clear shallow water, the bottom showing. Joins with deep water and the shore.', { water: 'shallow', group: 'water', join: 'mask4', variants: 2 }),
  g('water_deep', '#2f5f86', 'deep water', 'Dark deep water (sea, lake, wide river).', { water: 'deep', pass: false, group: 'water', join: 'mask4', variants: 2 }),
  g('river', '#4f86a8', 'river', 'Flowing river water with ripples, shallow enough to ford.', { water: 'shallow', group: 'water', join: 'mask4', variants: 2 }),
  g('river_deep', '#3a6f95', 'deep river', 'A deep river channel with current lines.', { water: 'deep', pass: false, group: 'water', join: 'mask4', variants: 2 }),
  // ---- Made ground outdoors
  g('road', '#a08a62', 'a road', 'A beaten earth road with wheel ruts.', { variants: 3 }),
  g('track', '#94845f', 'a track', 'A narrow grassy track, two worn lines.', { variants: 2 }),
  g('path', '#9c8b66', 'a path', 'A footpath of trodden earth.', { variants: 2 }),
  g('cobbles', '#aca089', 'cobbles', 'Rounded sandy cobblestones (town streets and paved roads).', { variants: 3 }),
  g('flagstones', '#b0a998', 'flagstones', 'Large square paving stones (squares, plazas).', { variants: 3 }),
  g('lawn', '#7aa552', 'a green', 'Mown common grass (village greens, town gardens).', { variants: 2 }),
  g('garden_bed', '#6f6036', 'a garden bed', 'Dug earth in rows with vegetables or herbs.', { variants: 3 }),
  g('field', '#8c7a46', 'a field', 'Ploughed field with rows of crop (grain colour varies).', { variants: 4 }),
  g('vineyard', '#7a7040', 'a vineyard', 'Earth between rows of vines.', { variants: 2 }),
  g('yard', '#8f7c58', 'a yard', 'Trampled earth yard with straw.', { variants: 2 }),
  g('grave_ground', '#6d8a4c', 'a graveyard', 'Rough grass among graves.', { variants: 2 }),
  g('planks', '#8c6a43', 'planks', 'Weathered wooden planking (piers, jetties, walkways).', { variants: 2 }),
  g('bridge', '#9a7a52', 'a bridge', 'Bridge deck over water: planks or stone, edges on the sides.', { variants: 2 }),
  g('ditch', '#5f5236', 'a ditch', 'A muddy ditch.'),
  g('mound', '#7d9a52', 'a grassy mound', 'Raised turf of a burrow-house mound.'),
  g('spoil', '#7b7262', 'spoil', 'Heaped mine spoil and rubble.'),
  // ---- Floors indoors
  g('floor_flags', '#a59f92', 'a flagstone floor', 'Indoor stone flags, darker joints than outdoor flagstones.', { variants: 2 }),
  g('floor_boards', '#9b7650', 'a board floor', 'Indoor wooden floorboards.', { variants: 2 }),
  g('floor_earth', '#7f6a4a', 'an earth floor', 'Indoor beaten earth with rushes.', { variants: 2 }),
  // Added after the first release go below.
  // Underground (local/under.ts): caves, mines and the rougher dungeons.
  g('cave_floor', '#5e574c', 'a rock floor', 'Uneven natural rock underfoot, grit in the hollows (caves, mines, grottoes).', { variants: 3 }),
  // Special ground (backlog R1, local-map version 15): volcanic country, mushroom forests, canyons.
  g('ash', '#8e8a84', 'grey ash', 'Soft grey volcanic ash in drifts, footprints in it, a few charred stems.', { variants: 3 }),
  g('volcanic_soil', '#4e4339', 'dark volcanic earth', 'Rich black-brown earth with grains of cinder.', { variants: 3 }),
  g('lava_rock', '#3a3633', 'black lava rock', 'Cooled black lava in ropy folds and sharp clinker, cracked.', { variants: 4 }),
  g('lava_crust', '#4a3029', 'a thin lava crust', 'Black crust over molten rock, glowing red in its cracks. Hot underfoot; it may break.', { variants: 2 }),
  g('lava', '#d0461c', 'molten lava', 'Slow-moving molten rock, orange and red with a dark skin; it lights the ground about it.', { pass: false, group: 'lava', join: 'mask4', variants: 2 }),
  g('sinter', '#d9d2b8', 'a sinter crust', 'Pale cream and orange mineral crust round hot springs, in terraces and runnels.', { variants: 3 }),
  g('hot_spring', '#6fb3b0', 'a hot spring', 'Steaming turquoise water over pale mineral, rimmed with orange and yellow.', { water: 'shallow', group: 'water', join: 'mask4', variants: 2 }),
  g('mycelium', '#a89e90', 'mycelium', 'Pale threads of fungus matting the earth, with spore dust in drifts.', { variants: 3 }),
  g('sandstone', '#b4643e', 'banded red rock', 'Red and orange sandstone in level bands (canyon walls and ledges).', { variants: 4 }),
  // Cursed land (backlog R2): the ground of a blight, and black water.
  g('blighted', '#7c776a', 'blighted ground', 'Grey dead grass and bare earth with patches of grey mould.', { variants: 4 }),
  g('black_water', '#2c3532', 'black water', 'Still black water with an oily sheen and dead reeds.', { water: 'shallow', group: 'water', join: 'mask4', variants: 2 }),
  // Open air on a level of the deep (docs/design/underworld.md, U11): nothing underfoot here; the
  // floor below is seen through it, and stepping into it is a climb down, or a fall. Never drawn itself.
  g('air', '#000000', 'open air', 'Nothing: a drop to whatever lies below (never drawn; the floor below is drawn through it).', { pass: false }),  // River crossings off the roads (docs/design/water.md, W3).
  g('footbridge', '#a08058', 'a footbridge', 'Rough planks over trestles, gaps between them and river water glinting through.', { variants: 2 }),
  g('log_bridge', '#6e5236', 'a fallen tree', 'The trunk of a fallen tree lying over the water: grey-brown bark, moss, a broken branch stub.', { variants: 2 }),
  // Ground a fire has passed over (docs/design/weather-and-world.md, X5b).
  g('burnt_ground', '#3e3732', 'burnt ground', 'Blackened earth under grey ash, charred stems and a few embers still glowing.', { variants: 3 }),
  // The waters of the hot springs (lairs/wonders.ts), from the hottest to the coolest, with `hot_spring` second.
  g('pool_blue', '#2f7fb8', 'a deep blue spring', 'Clear water of a deep, bright blue, steaming, over pale stone.', { water: 'shallow', group: 'water', join: 'mask4', variants: 2 }),
  g('pool_green', '#6fae5a', 'a green spring', 'Steaming water, emerald over pale mineral.', { water: 'shallow', group: 'water', join: 'mask4', variants: 2 }),
  g('pool_yellow', '#e0c04a', 'a yellow spring', 'Shallow warm water over sulphur yellow crust.', { water: 'shallow', group: 'water', join: 'mask4', variants: 2 }),
  g('pool_orange', '#d0782e', 'an orange spring', 'A film of warm water over ribbed mats of orange and rust.', { water: 'shallow', group: 'water', join: 'mask4', variants: 2 }),
];

const wall = (mat: string, colour: string, look: string, art: string): Def =>
  o(`wall_${mat}`, '#', colour, look, art, { opaque: true, group: 'wall', join: 'mask4' });

const OBJECT: Def[] = [
  o('none', ' ', '#000000', '', 'Unused (id 0).', { pass: true }),
  // ---- Walls (all join each other)
  wall('timber', '#8a6a48', 'a timber-framed wall', 'Dark timber frame with pale wattle-and-daub panels.'),
  wall('stone', '#8c8780', 'a stone wall', 'Coursed grey stone.'),
  wall('plaster', '#d9cbb0', 'a plastered wall', 'Smooth cream plaster.'),
  wall('whitewash', '#efece4', 'a whitewashed wall', 'Bright white limewash.'),
  wall('adobe', '#c9a274', 'an adobe wall', 'Mud brick, rounded edges, warm ochre.'),
  wall('log', '#8a6440', 'a log wall', 'Horizontal round logs with notched ends.'),
  wall('plank', '#9a7a56', 'a plank wall', 'Vertical boards.'),
  wall('turf', '#7f9250', 'a turf wall', 'Earth and turf, grass on top (burrows, turf houses).'),
  wall('brick', '#a65c45', 'a brick wall', 'Red-brown brick courses.'),
  o('town_wall', '#', '#626a78', 'the town wall', 'Massive slate-grey stone curtain wall, crenellated top seen from above.', { opaque: true, group: 'townwall', join: 'mask4' }),
  o('palisade', '#', '#7d5c3a', 'a palisade', 'Sharpened stakes side by side.', { opaque: true, group: 'palisade', join: 'mask4' }),
  o('tower', 'O', '#565d6a', 'a tower', 'Solid round stone tower base from above (one tile of a larger disc).', { opaque: true, group: 'townwall', join: 'mask4' }),
  // ---- Doors and openings
  o('door', '+', '#b0784a', 'a closed door', 'Wooden door, closed, seen from above: a plank leaf across the opening, the way the wall runs.', { opaque: true, toggle: 'door_open', group: 'wall', join: 'mask4' }),
  o('door_open', "'", '#b0784a', 'an open door', 'Wooden door swung open: the leaf turned against one jamb, the floor showing through.', { pass: true, toggle: 'door', group: 'wall', join: 'mask4' }),
  o('window', '=', '#9fc3d6', 'a window', 'A wall with glazing or shutters along its middle, the way the wall runs: blocks the way, not the view.', { group: 'wall', join: 'mask4' }),
  o('gate', '+', '#c87a34', 'a gate', 'Heavy gate in a town wall or fence, closed: its leaves across the opening, the way the wall runs.', { opaque: true, toggle: 'gate_open', group: 'townwall', joins: ['palisade', 'fence'], join: 'mask4' }),
  o('gate_open', "'", '#e09a3c', 'an open gate', 'A gate standing open, from over it: the great oak beam it hangs from, bound with gilt iron, across the way from wall to wall.', { pass: true, toggle: 'gate', group: 'townwall', joins: ['palisade', 'fence'], join: 'mask4' }),
  // ---- Stairs
  o('stairs_up', '<', '#d8c8a0', 'stairs leading up', 'Wooden steps rising (arrow up hint).', { pass: true }),
  o('stairs_down', '>', '#d8c8a0', 'stairs leading down', 'Steps going down into darkness.', { pass: true }),
  o('ladder_up', '<', '#b89060', 'a ladder leading up', 'A wooden ladder against the wall.', { pass: true }),
  o('ladder_down', '>', '#b89060', 'a ladder down through a hatch', 'A trapdoor with a ladder below.', { pass: true }),
  o('stairs_spiral', '<', '#cfc4aa', 'a spiral stair', 'Stone spiral stair (round).', { pass: true }),
  // ---- Vegetation
  o('tree_broadleaf', 'T', '#3f7a32', 'a broadleaf tree', 'Oak, beech or ash: round crown from above, trunk at the base. Fits one tile.', { gap: true, opaque: true, variants: 4 }),
  o('tree_conifer', 'A', '#2f6a3a', 'a conifer', 'Spruce or pine: pointed dark crown.', { gap: true, opaque: true, variants: 3 }),
  o('tree_palm', 'Y', '#5a8a3a', 'a palm', 'Palm with fronds radiating.', { gap: true, opaque: true, variants: 2 }),
  o('tree_jungle', 'T', '#2c6a2a', 'a jungle tree', 'Huge buttressed tree with vines.', { gap: true, opaque: true, variants: 3 }),
  o('tree_dead', 'T', '#7a6a55', 'a dead tree', 'Bare grey branches.', { gap: true, opaque: false, variants: 2 }),
  o('tree_mangrove', 'T', '#3c6c3c', 'a mangrove', 'Tangle of stilt roots under a low crown.', { gap: true, opaque: true }),
  o('tree_birch', 'T', '#7fa050', 'a birch', 'White trunk, light airy crown.', { gap: true, opaque: true, variants: 2 }),
  o('great_trunk', 'O', '#5d4a32', 'the trunk of a great tree', 'Part of a huge trunk (tree towns): bark, several tiles across.', { opaque: true, group: 'trunk', join: 'mask4' }),
  o('bush', '*', '#4c7a38', 'a bush', 'A round shrub; can be pushed through (slowly), does not stop sight.', { pass: true, slow: 2.5, hurt: 0.04, gap: true, variants: 3 }),
  o('scrub', '*', '#8a8a4a', 'scrub', 'Dry thorny scrub.', { pass: true, slow: 1, hurt: 0.03, variants: 2 }),
  o('tall_grass', '"', '#8aa64e', 'tall grass', 'Waist-high grass stems.', { pass: true, variants: 2 }),
  o('ferns', '"', '#4a8a44', 'ferns', 'Clump of ferns.', { pass: true, variants: 2 }),
  o('reeds', '"', '#8a9a52', 'reeds', 'Reeds and bulrushes (marsh, water edges).', { pass: true, variants: 2 }),
  o('flowers', '.', '#d8a0c0', 'wildflowers', 'Small scattered flowers.', { pass: true, variants: 3 }),
  o('cactus', 'I', '#5a8a4a', 'a cactus', 'A column cactus.', { variants: 2 }),
  o('mushrooms', ',', '#c8b8a0', 'mushrooms', 'A ring of pale mushrooms.', { pass: true }),
  o('crops', '"', '#c8b060', 'crops', 'Standing crop in rows (grain).', { pass: true, variants: 3 }),
  o('vines', '%', '#6a8a3a', 'vines', 'A row of vines on stakes.', { variants: 2 }),
  o('hedge', '%', '#3f6a30', 'a hedge', 'Clipped hedge.', { opaque: true, group: 'hedge', join: 'mask4' }),
  // ---- Stones and earthworks
  o('boulder', 'o', '#8c8680', 'a boulder', 'A large rounded stone.', { gap: true, variants: 3 }),
  o('stones', '.', '#9a948a', 'loose stones', 'A few small stones on the ground.', { pass: true, variants: 2 }),
  o('menhir', 'I', '#8c8a84', 'a standing stone', 'A tall rough standing stone with lichen.'),
  o('totem', 'I', '#a06a3a', 'a carved totem pole', 'A painted carved pole.'),
  o('pyramid', '^', '#c2b08a', 'a pyramid', 'Stepped stone of a pyramid (one tile of the mass).', { opaque: true, group: 'pyramid', join: 'mask4' }),
  o('rubble', ':', '#8a8478', 'rubble', 'Fallen masonry of a ruin.', { pass: true, variants: 2 }),
  o('ruin_wall', '#', '#7a766c', 'a broken wall', 'A broken stub of old wall.', { opaque: true, group: 'wall', join: 'mask4' }),
  // ---- Town things
  o('fence', '-', '#9a7a52', 'a fence', 'A picket fence.', { group: 'fence', join: 'mask4' }),
  o('well', 'o', '#7a8a9a', 'a well', 'Stone well ring with a winch.'),
  o('fountain', 'o', '#7aa0c0', 'a fountain', 'A stone basin with water.'),
  o('grave', '+', '#a8a49a', 'a grave', 'A headstone or wooden cross on a low mound.', { pass: true, variants: 3 }),
  o('tomb', '=', '#a8a49a', 'a tomb', 'A stone chest tomb.'),
  o('stall', '&', '#c8784a', 'a market stall', 'Trestle under a striped awning, seen from above (one tile of it). You can duck under the awning.', { pass: true, variants: 3 }),
  o('tent', '^', '#c8b48a', 'a tent', 'Canvas tent from above.', { variants: 2 }),
  o('wagon', '&', '#8a6a48', 'a wagon', 'Wooden cart (one tile of it).', { variants: 2 }),
  o('boat', 'u', '#8a6a48', 'a boat', 'A small boat drawn up or moored.', { variants: 2 }),
  o('horse', 'h', '#8a5a3a', 'a tethered horse', 'A horse from above (a placeholder until creatures arrive).'),
  o('campfire', '*', '#e07a30', 'a fire', 'A ring of stones with flames.'),
  o('woodpile', '=', '#8a6a48', 'a woodpile', 'Stacked split logs.'),
  o('millwheel', 'O', '#8a6a48', 'a mill wheel', 'A wooden water wheel.'),
  o('mine_entrance', '>', '#5a5048', 'a mine entrance', 'A timbered mine adit going down.', { pass: true }),
  o('cave_mouth', '>', '#4a4038', 'a cave mouth', 'A dark opening in rock.', { pass: true }),
  o('dungeon_entrance', '>', '#6a5a4a', 'a way down', 'Steps or a hatch going down (crypt, cellar, sewer).', { pass: true }),
  o('signpost', '!', '#b08a5a', 'a signpost', 'A wooden fingerpost.'),
  // ---- Furniture (from the floor plans, interiors/dwelling.ts)
  o('altar', '_', '#e0d0a0', 'an altar', 'A stone altar with a cloth.'),
  o('anvil', 'n', '#5a5a60', 'an anvil', 'An iron anvil on a stump.'),
  o('barrel', 'o', '#9a6a3a', 'a barrel', 'A wooden barrel from above.', { variants: 2 }),
  o('bath', 'u', '#a0b0b8', 'a bathtub', 'A wooden or copper tub.'),
  o('bed', '=', '#c87a6a', 'a bed', 'A bed seen from above: pillow at the head, blanket. Joins other beds: a bed two tiles long has its pillow on the end with no bed to the north (or west).', { pass: true, variants: 3, group: 'bed', join: 'mask4' }),
  o('bench', '-', '#9a7048', 'a bench', 'A wooden bench.', { pass: true, group: 'bench', join: 'mask4' }),
  o('bin', 'u', '#8a6a48', 'a bin', 'A wooden storage bin.'),
  o('bookcase', '#', '#7a4a2a', 'a bookcase', 'Shelves of books against a wall.', { group: 'bookcase', join: 'mask4' }),
  o('bucket', 'u', '#8a7a6a', 'a bucket', 'A wooden bucket.', { pass: true }),
  o('candle', '!', '#f0d080', 'a candlestand', 'A tall iron candlestand.', { pass: true }),
  o('cauldron', 'u', '#4a4a4a', 'a cauldron', 'A black iron pot.'),
  o('chair', 'h', '#9a7048', 'a chair', 'A wooden chair.', { pass: true, variants: 2 }),
  o('chest', '=', '#8a5a2a', 'a chest', 'A banded wooden chest.'),
  o('counter', '=', '#8a6038', 'a counter', 'A shop or tavern counter.', { group: 'counter', join: 'mask4' }),
  o('crate', 'x', '#a0804a', 'a crate', 'A wooden crate.', { variants: 2 }),
  o('desk', '=', '#7a5030', 'a desk', 'A writing desk with papers.'),
  o('font', 'o', '#c0bcb0', 'a font', 'A stone font of holy water.'),
  o('forge', '&', '#d06030', 'a forge', 'A brick forge with glowing coals.'),
  o('furnace', '&', '#b05030', 'a furnace', 'A kiln or furnace.'),
  o('hatstand', 'Y', '#7a5030', 'a coat stand', 'A wooden coat stand.'),
  o('hearth', '&', '#e07a30', 'a hearth', 'An open fire in a hearth.'),
  o('logs', '=', '#8a6a48', 'firewood', 'Stacked firewood.'),
  o('millstone', 'O', '#9a948a', 'a millstone', 'A round millstone.'),
  o('oven', '&', '#a05a3a', 'an oven', 'A domed bread oven.'),
  o('pew', '-', '#8a6038', 'a pew', 'A long church bench.', { pass: true, group: 'pew', join: 'mask4' }),
  o('privy', 'u', '#8a7a5a', 'a privy', 'A privy seat.', { pass: true }),
  o('rack', '#', '#7a6048', 'a rack', 'A rack of tools or weapons.'),
  o('rug', '~', '#a04a4a', 'a rug', 'A woven rug (lies under other things).', { pass: true, variants: 2, group: 'rug', join: 'mask4' }),
  o('sack', 'o', '#c0a878', 'sacks', 'Sacks of grain.', { pass: true }),
  o('sawbench', 'n', '#9a7048', 'a sawbench', 'A sawhorse with a log.'),
  o('shelf', '#', '#8a6038', 'a shelf', 'Shelves with jars against a wall.', { group: 'shelf', join: 'mask4' }),
  o('sideboard', '=', '#7a5030', 'a sideboard', 'A sideboard with plates.'),
  o('straw', '"', '#d8c070', 'straw', 'A heap of straw bedding.', { pass: true }),
  o('table', '=', '#9a6a3a', 'a table', 'A wooden table.', { variants: 2, group: 'table', join: 'mask4' }),
  o('trestle', '=', '#9a7a52', 'a trestle table', 'Boards on trestles.', { group: 'trestle', join: 'mask4' }),
  o('wardrobe', '#', '#6a4020', 'a wardrobe', 'A tall cupboard.', { opaque: true }),
  o('workbench', '=', '#8a6a48', 'a workbench', 'A bench with tools.', { group: 'workbench', join: 'mask4' }),
  o('stool', 'h', '#9a7048', 'a stool', 'A three-legged stool.', { pass: true }),
  // Added after the first release go below.
  // Camps (apps/game/src/game/camping/camp.ts).
  o('bedroll', '=', '#8a7a5a', 'a bedroll', 'A blanket laid out to sleep on.', { pass: true }),
  o('fire_out', '*', '#6a6058', 'a dead fire', 'A ring of stones with cold ashes.', { pass: true }),
  o('windbreak', '#', '#7a6a45', 'a windbreak', 'A low wall of woven branches against the wind.'),
  o('lean_to', '^', '#7a6a45', 'a lean-to', 'A slope of branches and bark to lie under.', { pass: true }),
  o('snare', ',', '#b0a080', 'a snare', 'A wire noose set on an animal run.', { pass: true }),
  // Trees across levels (local/trees.ts).
  o('tree_trunk', 'O', '#6a4c30', 'the trunk of an old tree', 'The rest of a trunk two tiles across (drawn with its tree\'s trunk frames, trunk2_<kind>).', { opaque: true, gap: true }),
  // Caves, dungeons and delves (local/under.ts).
  o('rock_wall', '#', '#4a443c', 'solid rock', 'The natural rock face round a cave or a mine gallery, rough and uneven (and the walls of houses cut in the rock below, so that their doors and windows lie the way the wall runs).', { opaque: true, group: 'rock', join: 'mask4', variants: 2, joins: ['wall'] }),
  o('door_locked', '+', '#8a5a3a', 'a locked door', 'A heavy door, iron-bound, a lock plate on it (as a door, closed).', { opaque: true, toggle: 'door_open', group: 'wall', join: 'mask4' }),
  o('door_secret', '#', '#8c8780', 'a stone wall', 'A hidden door: drawn exactly as the wall round it.', { opaque: true, toggle: 'door_open', group: 'wall', join: 'mask4' }),
  o('portcullis', '#', '#5a5550', 'a portcullis', 'An iron grille across the way, lowered: the way the wall runs, the floor showing between its bars.', { toggle: 'portcullis_up', group: 'wall', join: 'mask4' }),
  o('portcullis_up', "'", '#5a5550', 'a raised portcullis', 'The grille drawn up: only its lower spikes show in the arch.', { pass: true, toggle: 'portcullis', group: 'wall', join: 'mask4' }),
  o('bars', '#', '#6a6560', 'iron bars', 'A barred gate in a cell wall, shut.', { toggle: 'bars_open', group: 'wall', join: 'mask4' }),
  o('bars_open', "'", '#6a6560', 'an open barred gate', 'The barred gate swung open.', { pass: true, toggle: 'bars', group: 'wall', join: 'mask4' }),
  o('grate', '#', '#5a5a5a', 'a grate over a shaft', 'An iron grate in the street over a ladder down to the sewers (a way down).', { pass: true }),
  o('pillar', 'O', '#9a948a', 'a pillar', 'A round stone pillar.', { opaque: true }),
  o('statue', '&', '#b0aca0', 'a statue', 'A stone statue on a plinth, seen from above.'),
  o('brazier', '*', '#e08a30', 'a brazier', 'An iron bowl of burning coals on legs.'),
  o('bones', '%', '#d8d0b8', 'bones', 'Scattered old bones and a skull.', { pass: true, variants: 2 }),
  o('urn', 'u', '#a08060', 'an urn', 'A large clay urn.'),
  o('throne', 'h', '#a0802a', 'a throne', 'A great carved stone chair.'),
  o('cart', 'n', '#8a6a48', 'a cart', 'A small handcart or mine cart.'),
  o('support', '|', '#8a6a40', 'a pit prop', 'A timber prop holding up the gallery roof.', { pass: true }),
  o('ore', '*', '#c8a050', 'a vein of ore', 'Glinting ore in the rock, a pick mark beside it.'),
  o('pit', 'o', '#141210', 'a pit', 'A dark hole in the floor.'),
  o('wall_torch', '*', '#f0a040', 'a torch in a sconce', 'A burning torch in an iron sconce on a stone wall (the wall drawn as wall_stone, the flame over it); it lights the room.', { opaque: true, group: 'wall', join: 'mask4' }),
  // Fieldcraft (the wanderer's work, apps/game: fieldcraft.md, stage 3): never placed by the generator.
  o('stump', 'u', '#7a5a38', 'a tree stump', 'The stump of a felled tree, cut low.', { pass: true, slow: 0.5, gap: true }),
  o('pit_dug', 'o', '#3a2a18', 'a dug pit', 'A pit dug in the ground, deep enough to hold a deer, its earth heaped round it.'),
  o('pit_covered', ',', '#6a5a38', 'a covered pit', 'Thin sticks and leaf litter laid over a pit: a pitfall, hard to tell from the ground about it.', { pass: true }),
  o('pit_sprung', 'o', '#2a1e10', 'a sprung pitfall', 'A pitfall whose cover has fallen in: something is in it, or was.'),
  o('stake_fence', '#', '#8a6a42', 'a fence of stakes', 'Stakes driven into the ground close together, a drive fence to steer game.', { group: 'stakes', join: 'mask4' }),
  o('brush_fence', '*', '#5a6a32', 'a brush fence', 'Cut brush piled between stakes, a drive fence to steer game.', { group: 'stakes', join: 'mask4' }),
  o('fire_banked', '*', '#8a4a30', 'a banked fire', 'A ring of stones, the embers banked under ash: warm, and smoking a little (a camp left for a while).'),
  o('drying_rack', '#', '#8a6a42', 'a drying rack', 'Green sticks lashed into a rack, with strips of meat or split fish hung on it to dry in the wind.', { pass: true }),
  o('notice_board', '=', '#a07a4a', 'a notice board', 'A board on two posts under a little roof, with notices pinned to it, some fresh and some curling.'),
  // The hidden things of the places below, once found (the game's: game/below/hidden.ts).
  o('trap_found', '^', '#c84a3a', 'a trap you have found', 'A trap found and marked: a pressure plate, a trip wire or a false flagstone, scratched round with a warning.', { pass: true }),
  o('trap_sprung', '^', '#7a6a5a', 'a sprung trap', 'A trap already set off: a dropped slab, spent darts, a pit open in the floor.', { pass: true }),
  o('cache', '=', '#8a7a5a', 'a hidden cache', 'A loose stone lifted, or a hollow behind a panel: a hiding place, found.'),
  // Special ground (backlog R1): volcanic country, glaciers and mushroom forests.
  o('geyser', 'O', '#cfe0e0', 'a geyser', 'A round vent in a mound of pale sinter, steaming; now and then it throws up a column of boiling water.'),
  o('fumarole', '^', '#d8c860', 'a fumarole', 'A crack in the rock crusted yellow with sulphur, breathing out steam.', { pass: true, slow: 0.5 }),
  o('crevasse', '_', '#2e5a78', 'a crevasse', 'A deep blue crack in the ice, its walls dropping out of sight.', { group: 'crevasse', join: 'mask4' }),
  o('snow_bridge', '.', '#e4ecf0', 'snow', 'Snow lying over a hidden crack in the ice (drawn as plain snow, perhaps a faint sag).', { pass: true }),
  o('mushroom_giant', 'T', '#b08a7a', 'a giant mushroom', 'A mushroom as tall as a tree: a pale fluted stem and a broad cap seen from above.', { gap: true, opaque: true, variants: 3 }),
  o('glowcap', ',', '#7fd8c0', 'glowing fungus', 'Clusters of small caps that glow a soft blue-green in the dark.', { pass: true, variants: 2 }),
  // Cursed land (backlog R2).
  o('gallows_tree', 'T', '#5e5650', 'a gallows tree', 'A twisted, leafless black tree, its branches hooked; it creaks with no wind.', { gap: true, variants: 2 }),
  o('dead_bush', '*', '#77705e', 'a dead bush', 'A grey, brittle bush of dead thorns.', { pass: true, slow: 1, hurt: 0.05, variants: 2 }),
  // The deep's crystal galleries and fields (docs/design/underworld.md, U10).
  o('crystal', '*', '#bfe6f2', 'crystals', 'A cluster of pale crystal points, waist high, that catch and hold any light.', { variants: 2 }),
  // Made by magic for a time (apps/game docs/design/magic.md; game/magic/magic.ts): kept at the end, so the ids before them stand.
  o('ice_wall', '#', '#cfe8f4', 'a wall of ice', 'A wall of clear blue-white ice, rimed and dripping: it bars the way but can be seen through.', { join: 'mask4', group: 'ice_wall' }),
  o('earth_wall', '#', '#6e5a40', 'a wall of earth', 'A wall of packed earth and stone heaved up from the ground, roots and pebbles in it.', { opaque: true, join: 'mask4', group: 'earth_wall' }),
  o('mote', '*', '#fff2b0', 'a glowing mote', 'A small hanging point of warm light, like a star come down.', { pass: true }),
  o('glyph', '%', '#b8a8ff', 'a glyph you have found', 'A spell set on this spot and found: faint lines that glow when looked at sidelong (stage M4).', { pass: true }),
  // Lingering areas left by spells (apps/game docs/design/magic.md, Stage M9; game/magic/spell-effects.ts).
  o('spell_flames', '^', '#f08a30', 'magical flames', 'Flames that burn on bare ground with nothing to feed them, low and bright.', { pass: true }),
  o('acid_pool', '~', '#a8c838', 'a pool of acid', 'A sour green pool that smokes where it touches stone.', { pass: true }),
  o('rime', '.', '#e2f2fa', 'rime', 'Ground glazed with thick white frost, slick underfoot.', { pass: true, slow: 1 }),
  o('spell_fog', '~', '#c8ccd0', 'a thick fog', 'A bank of white fog that hides all within and behind it.', { pass: true, opaque: true }),
  o('spell_dark', '#', '#141018', 'unnatural darkness', 'A darkness no light gets into: those inside see nothing, and are not seen.', { pass: true, opaque: true }),
  o('miasma', '~', '#7a8a5a', 'a miasma', 'A low, sickly haze that smells of graves; things wither in it.', { pass: true }),
  o('spell_brambles', '%', '#4e6a2e', 'brambles', 'Thorny brambles risen from the ground in moments, catching at all who pass.', { pass: true, slow: 1, hurt: 0.05 }),
  o('radiance', '*', '#fff6c8', 'a radiance', 'A patch of air full of hard white light.', { pass: true }),
  o('spell_haze', '~', '#b8a8ff', 'a shimmering haze', 'A shimmer in the air where a spell lingers, like heat over a road.', { pass: true }),
  o('force_wall', '#', '#c8c0ff', 'a wall of force', 'An unseen wall: the air there is hard as glass, and only shimmers when touched.', { join: 'mask4', group: 'force_wall' }),
  // Herb patches noticed (apps/game docs/design/fieldcraft.md, Stage 7; game/field/herbs.ts): the plants of the
  // region's field guide, laid by the worker (local/chunk.ts, `plants`) and shown once noticed. Kept at the end.
  o('herb_patch', '"', '#7aa84a', 'a patch of herbs', 'A thick clump of one herb in leaf, its flower spikes standing up out of it: plainly a plant worth gathering.', { pass: true, variants: 3 }),
  o('shrub_patch', '*', '#5a8a3a', 'a useful shrub', 'A low shrub of one kind, hung with blossom or berries.', { pass: true, slow: 1.5, gap: true, variants: 2 }),
  o('fungus_patch', ',', '#b0805a', 'a cluster of fungi', 'A close cluster of caps of one kind, large and small, in the leaf litter.', { pass: true, variants: 2 }),
  o('water_patch', '"', '#5a9a6a', 'water plants', 'Broad leaves and pale flowers of one water plant among the reeds at the water\'s edge.', { pass: true, variants: 2 }),
  o('patch_bare', '.', '#8a7a52', 'a plant cut back', 'The cut stems and a few leaves of a plant picked over, or out of its season.', { pass: true, variants: 2 }),
  // An outcrop of a mineral noticed on bare rock or salt (apps/game docs/design/alchemy.md, Stage A4c; game/field/mining.ts). Kept at the end.
  o('outcrop', '*', '#c8b878', 'an outcrop', 'A knob of different rock breaking through the ground, streaked and crusted with a mineral of its own colour.', { pass: true, variants: 2 }),
  // Craft on the water, boarded and poled or rowed (apps/game docs/design/water.md, W2; game/water/boats.ts): never placed by the generator. Kept at the end.
  o('raft', '=', '#9a7a4a', 'a raft', 'Logs lashed side by side with rope, riding low in the water: a raft to pole across.'),
  o('punt', '=', '#8a6440', 'a punt', 'A flat-bottomed boat of planks, square at both ends, for poling across still water and slow rivers.'),
  o('rowboat', 'u', '#7a5a3a', 'a rowing boat', 'A small hired boat with its oars shipped.'),  // A ferry over a river (water.md, W3): its flat boat moored by a landing, and the bell to call it.
  o('ferry_boat', '=', '#7d6040', 'the ferry', 'A broad flat ferry boat of planks with a rail along each side, moored at the landing.'),
  o('ferry_bell', 'i', '#b08a3a', 'a ferry bell', 'A brass bell hanging from a post at the landing, its rope tied off: ring it to call the ferryman.'),
  // A fall of rock in a mine (docs/design/alchemy.md, A4c: a worked-out stope's roof come down).
  o('rockfall', '%', '#6e665c', 'fallen rock', 'A heap of broken rock and timber fallen from the roof, filling the gallery: it must be dug through.', { opaque: true, variants: 2 }),
  // A wayside shrine by a road (docs/design/religion.md, R3): a little roofed niche on a post, offerings at its foot.
  // A tree a fire has burnt (weather-and-world.md, X5b): a blackened, leafless trunk.
  o('tree_burnt', 'Y', '#2e2622', 'a burnt tree', 'A tree burnt black, its leaves and twigs gone, its trunk and great limbs charred.', { opaque: false }),
  // A dam across a stream (weather-and-world.md, X5d): stones and logs, the water held behind it; walked along.
  o('dam', '=', '#7a6a52', 'a dam', 'Stones heaped across the stream and bound with logs and earth, the water standing deeper behind it.', { pass: true }),
  o('wayside_shrine', 'T', '#a08a6a', 'a wayside shrine', 'A little roofed shrine on a stone post by the road, a carved image in its niche and small offerings at its foot.'),
  // Stage M14 (apps/game docs/design/magic.md): webbing spun by magic, catching and holding; burnt away at a touch of fire.
  o('spell_web', '#', '#d8d8d0', 'webbing', 'Sticky grey webbing strung across the way, catching all who pass.', { pass: true, slow: 1 }),
  // Stage M15: a barrier of whirling blades raised by magic, cutting all who pass through.
  o('spell_blades', '%', '#c8ccd4', 'whirling blades', 'A blur of whirling blades of stone and iron, glinting as they turn in the air.', { pass: true }),
  // Stage M16: a prismatic wall, light split into its colours: it hides what is behind it.
  o('spell_prism', '#', '#e0c0ff', 'a wall of split light', 'A sheet of light in bands of every colour, too bright to see through.', { pass: true, opaque: true }),
  // The town's stocks (apps/game docs/design/justice.md, J7): set up in the square when the court first sends someone to them.
  o('stocks', 'H', '#8a6a48', 'the stocks', 'A heavy hinged board of oak between two posts, with holes for the neck and wrists; the ground about it is littered with rotten fruit.', { pass: true }),
  // A ship's deck (apps/game docs/design/water.md, W6b; rules/ship.ts): never placed by the generator.
  o('ship_rail', '=', '#8a6844', 'the ship\'s rail', 'A ship\'s bulwark from above: a broad dark plank rail with a paler cap and pegs, tarred on the outer edge.', { group: 'ship_rail', join: 'mask4' }),
  o('mast', 'O', '#a8855a', 'a mast', 'The foot of a tall mast from above: a thick round spar with iron hoops, coils of rope about it, and stays running out.', {}),
  o('tiller', '-', '#8a6844', 'the tiller', 'A ship\'s long wooden tiller on its post, worn pale at the grip.', {}),
  // The hazards of groves, caves, passes and the deep, that the numbered places tell of (keys/hazards.ts; the game's game/below/ground-hazards.ts).
  o('web', '#', '#c8c8c0', 'thick webs', 'Old grey webs hung thick across the way, dusty, with husks caught in them.', { pass: true, slow: 1, variants: 2 }),
  o('numb_brambles', '#', '#6a4a6a', 'thorn-brambles wet with sap', 'Dark tangled brambles, their long thorns beaded with milky violet sap.', { pass: true, slow: 2, variants: 2 }),
  o('snare_vines', '&', '#3e6a2a', 'hanging vines', 'Thick green vines hanging in loops, their ends curled like fingers.', { pass: true, variants: 2 }),
  o('dancing_ring', 'o', '#e8d8b0', 'a ring of mushrooms', 'A ring of pale mushrooms on trodden grass, a faint light within it.', { pass: true }),
  o('sleep_blossoms', '*', '#b8a0e0', 'pale, heavy-headed blossoms', 'Drooping lilac blossoms under a haze of golden pollen.', { pass: true, variants: 2 }),
  o('russet_mold', '%', '#a0502a', 'russet mold', 'A furred patch of rust-red mold over the stone.', { pass: true, variants: 2 }),
  o('blind_fungus', ',', '#d8f070', 'fat glowing puffballs', 'Fat yellow-green puffballs, glowing faintly, ripe to burst.', { pass: true, variants: 2 }),
  o('dream_spores', '*', '#c080d0', 'fungi in a drift of spores', 'Tall thin violet fungi in a drifting haze of bright spores.', { pass: true, variants: 2 }),
  o('quagmire', '~', '#4a4a2a', 'a quaking bog', 'Dark wet mud with a skin of green scum and slow bubbles.', { pass: true, slow: 2, variants: 2 }),
  o('loose_scree', ':', '#a89c8a', 'loose scree', 'A fan of loose broken stones, ready to slide.', { pass: true, slow: 1, variants: 2 }),
  o('slick_stones', ':', '#6a8a7a', 'slick stones', 'Flat stones with a wet, glassy shine.', { pass: true, variants: 2 }),
  o('sleep_vent', '^', '#b0b8c0', 'a crack breathing vapour', 'A crack in the floor with a thin pale vapour curling from it.', { pass: true }),
  o('sharp_crystals', '^', '#b0e0e8', 'a bed of sharp crystals', 'A bed of short clear crystals, points upward, edges like knives.', { pass: true, slow: 1, variants: 2 }),
  o('humming_stone', 'I', '#7a7a90', 'a standing stone that hums', 'A tall dark standing stone, the air about it shivering.'),
  o('ward_stone', 'I', '#7a8a6a', 'a stone carved with a ward', 'A mossy standing stone cut with a spiral ward that glows a dull green.'),
  o('still_pool', '~', '#8ad0e0', 'a still, clear pool', 'Very still, clear water with a faint silver light in it.', { pass: true }),
  o('stale_air', '.', '#5a5a50', 'a hollow of bad air', 'A shallow hollow of the floor where a heavy, dirty haze lies.', { pass: true, variants: 2 }),
  o('hot_stone', '%', '#c05a30', 'scorching stone', 'Cracked dark stone with a dull red glow in the cracks and the air shaking over it.', { pass: true, variants: 2 }),
  // An orchard tree of a homestead (docs/design/homestead.md, H8).
  o('apple_tree', 'T', '#5a8a3a', 'an apple tree', 'A low round fruit tree with a pale leaf and red apples among it.', { gap: true, variants: 3 }),
  // Tents (gen/nomads.ts): last, so that no tile's number changes.
  wall('felt', '#d6cdb6', 'a wall of felt', 'Thick grey-white felt over a lattice, roped about in bands.'),
  wall('hide', '#a87e52', 'a wall of hides', 'Sewn hides stretched over poles, a painted band along them.'),
  // The towers at either hand of a town's gate (local/town-gates.ts); and one barred against an army (apps/game game/war/aftermath.ts).
  o('gate_tower', 'O', '#ffa83a', 'a gate tower', 'The middle of a tower at one side of a town gate: a gilded rim, and a great fire in an iron basket.', { opaque: true, group: 'townwall', join: 'mask4' }),
  o('gate_barred', '#', '#a03a1c', 'a gate, barred', 'A great gate shut fast: broad leaves of dark red oak the whole width of the way, iron bands and a bar across them.', { opaque: true, toggle: 'gate_open', group: 'townwall', joins: ['palisade'], join: 'mask4' }),
];

export const GROUND_TILES: readonly TileDef[] = GROUND.map((d) => ({ ...d, layer: 'ground' as const }));
export const OBJECT_TILES: readonly TileDef[] = OBJECT.map((d) => ({ ...d, layer: 'object' as const }));

const gIndex = new Map(GROUND_TILES.map((d, i) => [d.name, i]));
const oIndex = new Map(OBJECT_TILES.map((d, i) => [d.name, i]));
if (gIndex.size !== GROUND_TILES.length || oIndex.size !== OBJECT_TILES.length || GROUND_TILES.length > 255 || OBJECT_TILES.length > 255) {
  throw new Error('Tile registry: duplicate names or too many tiles.');
}
// A name belongs to one tile in one layer, so that a tileset's frame names say which.
for (const d of OBJECT_TILES) if (gIndex.has(d.name)) throw new Error(`Tile registry: ${d.name} is both ground and an object.`);

/** Ground tile id by name (throws on a misspelt name, so mistakes show at once). */
export function G(name: string): number {
  const i = gIndex.get(name);
  if (i === undefined) throw new Error(`Unknown ground tile ${name}`);
  return i;
}

/** Object tile id by name. */
export function O(name: string): number {
  const i = oIndex.get(name);
  if (i === undefined) throw new Error(`Unknown object tile ${name}`);
  return i;
}

/** Object tile id by name, or undefined. */
export function objectId(name: string): number | undefined {
  return oIndex.get(name);
}

// ---- Terrains: soft edges between kinds of ground --------------------------------------------

/**
 * A terrain: ground tiles that are one kind of ground for drawing edges (all the grasses, all the
 * bare earth). Where two terrains meet on one level, the one later in TERRAINS spreads a ragged
 * edge over the other (grass over earth, earth over sand, sand over water). Tiles in no terrain
 * (paving, floors, planks) keep straight edges.
 */
export interface TerrainDef {
  name: string;
  /** Its ground tiles. */
  tiles: readonly string[];
  /** What its edge frames should show (for TILESET.md). */
  art: string;
}

/** The terrains, in drawing order: each spreads over those before it. */
export const TERRAINS: readonly TerrainDef[] = [
  { name: 'deep', tiles: ['water_deep', 'river_deep'], art: 'Deep water reaching into the shallows.' },
  { name: 'shallow', tiles: ['water_shallow', 'river', 'hot_spring', 'pool_blue', 'pool_green', 'pool_yellow', 'pool_orange', 'black_water'], art: 'Shallow water lapping over deep.' },
  { name: 'mud', tiles: ['mud', 'marsh', 'ditch'], art: 'Wet mud and puddles at the water\'s edge.' },
  { name: 'sand', tiles: ['sand', 'desert_sand', 'salt'], art: 'Sand spreading over the shallows, with a wet rim.' },
  { name: 'earth', tiles: ['dirt', 'dry_earth', 'volcanic_soil', 'ash', 'blighted', 'mycelium', 'road', 'track', 'path', 'yard', 'field', 'garden_bed', 'vineyard', 'grave_ground', 'spoil'], art: 'Bare earth with a crumbling edge.' },
  { name: 'stone', tiles: ['gravel', 'rock', 'scree', 'lava_rock', 'lava_crust', 'sandstone', 'sinter'], art: 'Rock and stones breaking through.' },
  { name: 'litter', tiles: ['forest_floor', 'needle_floor', 'jungle_floor', 'moss'], art: 'Leaf litter and moss spreading out from under the trees.' },
  { name: 'grass', tiles: ['grass', 'grass_lush', 'grass_dry', 'lawn', 'mound', 'tundra'], art: 'Grass with a ragged, tufted edge.' },
  { name: 'snow', tiles: ['snow', 'ice'], art: 'Snow with a soft, drifted edge.' },
];

// ---- Figures: people and creatures ------------------------------------------------------------

/** The four ways a figure faces. */
export const FACINGS = ['n', 'e', 's', 'w'] as const;
export type Facing = (typeof FACINGS)[number];

// ---- Decorations ----------------------------------------------------------------------------

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

/**
 * A decoration: a small thing scattered over the ground (a tuft of grass, pebbles, fallen leaves)
 * that is drawn only. It is not part of the map, blocks nothing and is not saved: where one lies
 * is worked out from the position (apps/game/src/game/draw/decor.ts), on tiles with no object.
 */
export interface DecorDef {
  /** Stable name: the key a tileset uses for its frame (distinct from every tile's name). */
  name: string;
  /** What the art should show (for TILESET.md). */
  art: string;
  /** The ground tiles it lies on. */
  on: readonly string[];
  /** The share of those tiles it lies on (0 to 1). */
  chance: number;
  /** Only in these seasons (all year if none). */
  seasons?: readonly Season[];
  /** Placeholder colour, and the kind of mark drawn for it until there is art. */
  colour: string;
  mark: 'tuft' | 'dots' | 'stones' | 'sticks' | 'caps' | 'stalks' | 'crack' | 'pool' | 'smear' | 'sheet';
  /** Suggested number of variants to draw. */
  variants?: number;
  /**
   * Left by the weather, not scattered (chance 0): where it lies is worked out from the position and
   * the ground's state (apps/game/src/game/weather/wet.ts, backlog W1).
   */
  weather?: 'puddle' | 'ice' | 'mud';
}

const GRASSES = ['grass', 'grass_lush', 'grass_dry', 'lawn', 'mound'];
const BARE = ['dirt', 'path', 'track', 'road', 'gravel', 'dry_earth', 'grass_dry', 'rock', 'scree', 'yard'];
const LITTER = ['forest_floor', 'needle_floor', 'jungle_floor', 'moss'];
/** Ground where rain stands in puddles: ruts and trodden earth most, paving and turf less. */
export const PUDDLE_GROUND: Readonly<Record<string, number>> = {
  road: 1, track: 1, path: 1, dirt: 1, yard: 1, field: 0.7, cobbles: 0.6, flagstones: 0.5, gravel: 0.4,
  grass: 0.3, grass_lush: 0.4, lawn: 0.3, mound: 0.15, forest_floor: 0.25,
};
/** Ground that turns to mud in patches when the soil is wet. */
export const MUD_GROUND: Readonly<Record<string, number>> = {
  road: 1, track: 1, path: 1, dirt: 1, yard: 1, field: 1, grass: 0.35, grass_lush: 0.5, lawn: 0.3, forest_floor: 0.3,
};

export const DECOR: readonly DecorDef[] = [
  { name: 'grass_tuft', art: 'A small tuft of longer grass, a few blades.', on: [...GRASSES, 'tundra'], chance: 0.14, colour: '#4f7a34', mark: 'tuft', variants: 3 },
  { name: 'wildflowers', art: 'Two or three small flowers (white, yellow, blue) in the grass.', on: ['grass', 'grass_lush', 'lawn', 'mound'], chance: 0.05, seasons: ['spring', 'summer'], colour: '#f0e070', mark: 'dots', variants: 3 },
  { name: 'pebbles', art: 'Two or three small stones.', on: [...BARE, 'sand', 'desert_sand'], chance: 0.08, colour: '#8a8478', mark: 'stones', variants: 3 },
  { name: 'twigs', art: 'Fallen twigs and a stick.', on: LITTER, chance: 0.1, colour: '#6a5232', mark: 'sticks', variants: 2 },
  { name: 'toadstools', art: 'A small cluster of mushrooms.', on: LITTER, chance: 0.03, seasons: ['autumn'], colour: '#d8a050', mark: 'caps', variants: 2 },
  { name: 'fronds', art: 'A young fern or a few broad leaves.', on: ['moss', 'jungle_floor', 'forest_floor', 'grass_lush'], chance: 0.06, colour: '#4a8a3a', mark: 'tuft', variants: 2 },
  { name: 'shells', art: 'A few small shells.', on: ['sand'], chance: 0.03, colour: '#f0e8d8', mark: 'dots', variants: 2 },
  { name: 'sedge', art: 'Stalks of sedge or rush.', on: ['marsh', 'mud'], chance: 0.12, colour: '#6a7a3a', mark: 'stalks', variants: 2 },
  { name: 'lichen', art: 'Patches of pale lichen.', on: ['rock', 'tundra', 'scree'], chance: 0.06, colour: '#b8c090', mark: 'dots', variants: 2 },
  { name: 'cracks', art: 'Cracks in dry ground or ice.', on: ['dry_earth', 'salt', 'ice'], chance: 0.06, colour: '#6a5a40', mark: 'crack', variants: 2 },
  { name: 'puddle', art: 'A shallow puddle of rainwater, grey-blue with a lighter rim; a few sizes and shapes.', on: Object.keys(PUDDLE_GROUND), chance: 0, colour: '#7f97a8', mark: 'pool', variants: 3, weather: 'puddle' },
  { name: 'puddle_ice', art: 'A frozen puddle: pale blue-white ice with a crack or two, the same shapes as the puddles.', on: Object.keys(PUDDLE_GROUND), chance: 0, colour: '#d4e6ee', mark: 'pool', variants: 3, weather: 'ice' },
  { name: 'mud_patch', art: 'A patch of wet dark mud with footprints or ruts in it, its edge soft.', on: Object.keys(MUD_GROUND), chance: 0, colour: '#5a4a32', mark: 'smear', variants: 3, weather: 'mud' },
  { name: 'ice_sheet', art: 'Water frozen over, thick enough to walk on: grey-white ice covering the whole tile, with snow-dusted cracks and scratches. Joins seamlessly with its neighbours.', on: ['water_shallow', 'water_deep', 'river', 'river_deep'], chance: 0, colour: '#c8d8e0', mark: 'sheet', variants: 3, weather: 'ice' },
  { name: 'ice_thin', art: 'Thin new ice over water, the whole tile: dark and glassy, the water showing through, with pale cracks. Walking on it is a risk.', on: ['water_shallow', 'water_deep', 'river', 'river_deep'], chance: 0, colour: '#6f8fa2', mark: 'sheet', variants: 2, weather: 'ice' },
  { name: 'fallen_leaves', art: 'A few fallen leaves (autumn colours).', on: ['grass', 'lawn', 'cobbles', 'flagstones', 'path', 'road', 'forest_floor'], chance: 0.08, seasons: ['autumn'], colour: '#d07a30', mark: 'dots', variants: 3 },
];
{
  const inTerrain = new Set<string>();
  for (const t of TERRAINS) for (const n of t.tiles) {
    if (!gIndex.has(n)) throw new Error(`Tile registry: the terrain ${t.name} names unknown ground ${n}.`);
    if (inTerrain.has(n)) throw new Error(`Tile registry: ${n} is in two terrains.`);
    inTerrain.add(n);
  }
}
for (const d of DECOR) {
  if (gIndex.has(d.name) || oIndex.has(d.name) || DECOR.filter((e) => e.name === d.name).length > 1) throw new Error(`Tile registry: the decoration ${d.name} shares its name.`);
  for (const n of d.on) if (!gIndex.has(n)) throw new Error(`Tile registry: the decoration ${d.name} lies on unknown ground ${n}.`);
}

/** Whether two joining tiles join each other (the same group, or one joins the other's group too). */
export function joinsWith(a: TileDef, b: TileDef): boolean {
  if (!a.group || !b.group) return false;
  return a.group === b.group || !!a.joins?.includes(b.group) || !!b.joins?.includes(a.group);
}

/** Groups of things that stand tall enough to cast a shadow (and walls have a face on the south). */
const TALL_GROUPS = new Set(['wall', 'townwall', 'palisade', 'hedge', 'trunk']);

/** Whether an object stands tall: walls and the like, and anything else that hides what is behind it. */
export function standsTall(d: TileDef): boolean {
  return (!!d.group && TALL_GROUPS.has(d.group)) || (d.opaque && !d.name.startsWith('tree_'));
}

/** Whether a position with these tiles can be walked into. */
export function passable(ground: number, object: number): boolean {
  return GROUND_TILES[ground].pass && OBJECT_TILES[object].pass;
}

/** Whether a position with these tiles blocks sight. */
export function opaque(ground: number, object: number): boolean {
  return GROUND_TILES[ground].opaque || OBJECT_TILES[object].opaque;
}
