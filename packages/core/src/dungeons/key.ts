import type { Rng } from '../gen/rng';
import { type DRoom, type Dungeon, KIND_NAME, pick } from './core';
import { hookTail, type KeyNote, roomNotes, senseDetail, type SiteKind } from '../keys/flavour';

/**
 * The written key: a hook for the whole site, then a heading and a short description for every
 * numbered room, drawn from what the generator placed there (its tags) and the kind of site.
 */

const EPITAPHS = [
  'What you are, I was; what I am, you will be.',
  'Here lies one who kept faith. Let none disturb her rest.',
  'Gone before. Waiting.',
  'He paid every debt but one.',
  'Sleep, and do not wake until the horn.',
  'Taken by the sea, returned by the sea.',
];

const HOOKS: Record<string, string[]> = {
  endless: [
    'A stair goes down here into a dungeon that is never the same twice: those who go down again find other halls, and no one has found the bottom.',
    'Every time the stair is taken it leads somewhere new, and deeper is worse, and richer. The city keeps a tally of the deepest any have gone and come back.',
  ],
  labyrinth: [
    'The city keeps its labyrinth as a challenge: any who pay the keeper may go in, and those who come out from its heart are written in his book, and paid the city\'s purse.',
    'Few have come out of the labyrinth from its heart in living memory; the keeper\'s book holds more names crossed out than not.',
    'Something keeps the heart of the labyrinth, and the city feeds it when it must; those who have seen it and come out do not agree on what it is.',
  ],
  crypt: [
    'The family that raised this crypt died out a century ago; lately its door has been found open at dawn.',
    'A ring of the old lord, needed to prove an inheritance, was buried with him below.',
    'Gravediggers refuse to work near the crypt after one of them heard knocking from inside a sealed tomb.',
    "A scholar wants a rubbing of the inscription on the founder's tomb, and will not say why.",
    'Bodies in the village churchyard have been found disturbed, and the trail leads here.',
  ],
  catacomb: [
    'The bone galleries beneath the town are older than its walls, and nobody has mapped the deepest of them.',
    'Smugglers have been using the catacombs to move goods past the gate; one of them never came back up.',
    'A relic stolen from the cathedral was traced to an ossuary somewhere in the galleries.',
    'The bishop wants the bones of a saint moved to the new cathedral, and the gravediggers refuse to go down.',
    'Pilgrims report a new passage opened in the deep galleries after the last earthquake.',
  ],
  mine: [
    'The miners broke into a natural cavern on the lowest level and sealed the drift the same day.',
    'The mine was abandoned after a collapse; its last cart of silver ore was never brought up.',
    'Strange lights are seen at the adit mouth at night, and the mine owner pays well for answers.',
    'The miners struck a vault of worked stone in the deepest working; the foreman wants to know whose it is.',
    'Ore carts have been coming up empty, and the night shift tells stories of small grey men.',
  ],
  tower: [
    'The tower belonged to a scholar who vanished with her apprentice; her books are said to remain.',
    'A signal fire burns on the tower roof some nights, though the garrison left long ago.',
    'The keeper of the tower has stopped sending tithes, and the steward wants to know why.',
    'The tower appeared on the hill a month ago. Nobody saw it built.',
    "A wizard's heir needs the deed kept in the tower study to claim her inheritance.",
  ],
  ruin: [
    'Treasure hunters say the old manor kept its strongroom below ground, beyond the collapsed cellar stair.',
    'Shepherds avoid the ruins after dark; their dogs will not go near the chapel wall.',
    'Bandits have taken over the ruins and raid the road from behind its broken walls.',
    "The ruins were a lord's hall until a single night of fire; the family's fate was never known.",
    'A herb-woman pays for nightcap mushrooms that grow only in the ruined cellars.',
  ],
  well: [
    'The village well has begun to taste of iron and smoke, and a bucket came up with a cut rope.',
    'A child who climbed down the well for a dare came back up speaking of lights and voices below.',
    'Goods vanish from the village and turn up for sale in the next town; the trail ends at the well.',
    'On still nights the well echoes with chanting, though no one in the village admits to hearing it.',
    "An old woman swears her grandfather hid the lord's silver down the well when the raiders came.",
  ],
  sewer: [
    'Something has been taking cats, and lately a child, through the gratings of the lower town.',
    'A thieves\' guild runs its business from the drains; the watch would pay for a map of them.',
    'The sewers have started to back up, and the city engineer suspects a blockage that is not natural.',
    "A noble's daughter fled into the sewers rather than marry; her father wants her back unharmed.",
    'Strange chanting rises through the gratings under the old temple at midnight.',
  ],
  school: [
    'A hunter of the school went out on a contract a month ago and his horse came back alone.',
    'The school has caught something it cannot kill, and it is getting out of its cage.',
    'A village wants its child back: the school took her in payment, as the old contract allowed.',
    'The master is dying, and the hunters are choosing sides for the succession.',
  ],
  commandery: [
    'The order\'s treasury is said to hold enough gold to buy a kingdom, and a king means to find out.',
    'A knight-brother has broken his vows and fled with a relic; the order wants him back quietly.',
    'The grandmaster has been summoned to answer a charge of heresy, and the commandery is preparing to resist.',
    'Pilgrims escorted by the order keep disappearing on one stretch of the road.',
  ],
  retreat: [
    'A traveller sheltering at the monastery noticed the monks do not pray, and has not been seen since.',
    'A contract has been taken on someone you know, and the trail leads to a quiet house in the hills.',
    'An old brother wants to leave the brotherhood alive, and needs help to do it.',
    'Someone has stolen the ledger of contracts, and the brotherhood will pay anything to have it back.',
  ],
  camp: [
    'The company has not been paid in three months, and the captains are talking about taking it from the employer by force.',
    'A captain of the company has sold its plans to the enemy; the captain-general wants him found.',
    'The company holds a noble hostage against its pay, and her family wants her back without paying.',
    'Deserters from the company are raiding the villages, and the locals blame the whole company.',
  ],
  prison: [
    'A prisoner in the cells claims to know where the crown jewels went, and will say so only to someone who gets her out.',
    'The warden has been selling releases to the highest bidder; a family wants proof before the next assize.',
    'An innocent man hangs at the end of the week unless someone finds the real culprit, or gets him out first.',
    'Prisoners have been vanishing from the pit, and the turnkeys swear none of them went out of the gate.',
    'A riot is brewing in the galleries, and the governor wants it stopped before it starts, by any means.',
    'Someone is paying good coin for a message carried to a prisoner in the condemned cell, and no questions asked.',
  ],
  delve: [
    'The clan has closed its gate to the surface folk, and no one will say why; the merchants who trade with it want to know.',
    'The miners of the deeps broke into something old and walled it up again; the king wants it looked at by someone who is not of the clan.',
    'A dwarven heir has gone missing between the gate and the forges, and the clans are close to blows over it.',
    'The great forge has gone cold for the first time in three hundred years.',
    'A surface lord owes the clan more than he can pay, and asks for the ledger to disappear.',
  ],
};

type Entry = [name: string, text: string[]];
const ROOMS: Record<string, Entry> = {
  // A labyrinth (D3, dungeons/labyrinth.ts).
  'lab-hall': ["The keeper's hall", ['A low hall at the foot of the stair, lit by two braziers. The keeper of the labyrinth sits at his table by the gate, the great book of those who came out open before him; beyond the gate the passages go off into the dark.', 'A bare stone hall at the foot of the stair, where the keeper keeps his table, his book and the key to the iron-bound gate into the maze.']],
  'lab-dead': ['Dead end', ['The passage ends in a blank wall.', 'A dead end; tallies are scratched in the stone, many of them, by someone who stopped counting.', 'The passage stops short at a wall, scored with the marks of a blade.']],
  'lab-passage': ['Passage', ['A stretch of passage, two paces wide, its walls of close-fitted stone.', 'The passage turns here, and turns again; the stone underfoot is worn smooth.']],
  'lab-down': ['Stair down', ['The passage opens on a stair going down, deeper into the labyrinth.', 'At the end of a long winding passage a stair goes down into the next ring.']],
  'lab-heart': ['The heart of the labyrinth', ['A square hall at the very middle of the maze, four great pillars at its corners, the floor strewn with old bones. A chest stands in the middle: the prize of the labyrinth.', 'The passages end at last in a high hall, ringed by pillars, its floor dark with old stains; in its middle, the chest that holds the prize.']],
  hall: ['Hall', ['Pillars hold up a vaulted ceiling. Dust lies thick, broken by recent footprints.', 'A wide hall with a cracked flagstone floor and faded paintings on the walls.', 'Banners hang in rags from the beams; the device on them has been slashed through.', 'Stone benches line the walls, worn hollow by generations of the faithful.', 'The floor is a mosaic of a ship on a black sea, half its tiles prised away.']],
  vault: ['Burial vault', ['Stone sarcophagi rest here, their lids carved with effigies. One lid lies askew.', 'The tombs of a noble line; the names have been chiselled out of every lid.', 'Niches in the walls hold urns of ashes, each sealed with wax.', "A single great tomb stands here, its effigy's face worn away by many hands.", 'The coffins here are wooden and have mostly rotted, spilling their contents.', 'Iron bands hold the lids of these sarcophagi shut. Someone wanted them to stay closed.']],
  ossuary: ['Ossuary', ['Skulls are stacked along the walls in neat rows; long bones fill the alcoves below.', 'Bones are arranged in patterns on the walls. Some patterns look newer than others.', 'Thigh bones are stacked like firewood to the roof, skulls set among them in crosses.', 'A chandelier made of bones hangs from the ceiling.', 'Bones are sorted by kind into bins along the walls, each bin labelled in a faded hand.']],
  chapel: ['Chapel', ['An altar stands before a defaced icon. Old wax pools around two braziers.', 'A small shrine with a cold altar. Offerings left here have not rotted.', 'Prayer cards and dried flowers lie heaped before a small altar.', 'A bell with no clapper hangs above the altar.']],
  treasury: ['Treasury', ['A heavy chest sits on a plinth, guarded by an urn of ashes.', 'Grave goods are stored here: a chest bound in iron and funeral urns.']],
  guard: ['Guard room', ['A table, overturned stools and an empty barrel. Graffiti covers one wall.', 'A guard post. The weapons rack is empty and the table is set for a meal never eaten.', 'Weapon racks stand empty except for a broken halberd.', 'A rough table holds a game of dice abandoned mid-throw.']],
  shrine: ['Shrine', ['A statue of a forgotten saint watches the doorway, its face worn smooth.', 'A niche shrine with a weathered statue and coins pressed into the mortar.', 'Votive candles are still burning. Someone was here today.']],
  stope: ['Worked stope', ['A worked-out chamber; tool marks score the walls and a seam of ore still shows.', 'Timbers prop up the roof of this stope; fresh dust trickles from a crack above.', 'The roof of this stope is low and braced with fresh-cut props.', 'Picks and shovels lie where they were dropped, rusted to the stone.']],
  ore: ['Ore face', ['A rich seam glitters in the lamplight. Someone has been working it recently.', 'The vein widens here. Abandoned picks lie where they were dropped.']],
  flooded: ['Flooded chamber', ['Black water fills the chamber to the knee and drips from the roof.', 'The pumps failed long ago; the chamber is flooded and cold.']],
  camp: ['Miners\' camp', ['Crates and barrels of supplies, a cold hearth and bedrolls.', 'A resting place with crates of tallow candles and a barrel of stale water.']],
  collapse: ['Collapse', ['Rubble chokes half the chamber. A hand protrudes from beneath a slab.', 'The roof has come down here; a narrow gap leads over the fall.']],
  collapsed: ['Collapsed tunnel', ['Fallen masonry blocks most of the way. The air smells of damp earth.', 'The vault has fallen in; daylight shows through a crack in the street above.']],
  store: ['Storeroom', ['Barrels and crates, most broken open and empty.', 'Shelves of rotting sacks; rats scatter from the light.', 'Sacks of grain have burst and sprouted pale shoots in the dark.', 'Broken crockery and empty bottles cover the floor.']],
  library: ['Library', ['Bookcases line the walls; a reading table holds an open ledger.', 'Shelves of mouldering books, and a few that are curiously well kept.', 'One shelf has been emptied in haste; the dust shows the outlines of the missing books.']],
  study: ['Study', ['A writing table under the window, ink long dried, a locked chest beside it.', 'Papers are scattered as if someone searched the room in a hurry.', 'An astrolabe on the desk is set to a date some years in the future.']],
  bedchamber: ['Bedchamber', ['A curtained bed and a travelling chest.', 'A narrow bed and a chest with a broken lock.']],
  laboratory: ['Laboratory', ['A long bench of glassware, a brazier and a barrel of something that smells of vinegar.', 'Burn marks scar the floor around a workbench of alembics.']],
  armoury: ['Armoury', ['Crates of spearheads and a barrel of arrows.', 'Racks and crates; most of the weapons are rusted through.']],
  cistern: ['Cistern', ['A deep tank of still water fills the room; steps lead down into it.', 'The cistern is full. Something moves beneath the surface.', 'Stone steps lead down into still water of unknown depth.', 'The water is clear, and coins glint on the bottom.']],
  dungeon: ['Cell', ['Chains hang from the wall above a heap of bones.', 'A cell with a rusted grille and scratched tallies on every wall.']],
  roof: ['Roof', ['A crenellated parapet and a beacon brazier. The view reaches for miles.', 'The roof is open to the sky; birds nest in the merlons.']],
  chamber: ['Chamber', ['Roofless walls enclose a room choked with weeds.', 'A ruined room; a hearth survives in one wall.', 'Bird droppings whiten the floor below a gap in the wall.', 'A collapsed fireplace still holds the ashes of a last fire.']],
  kitchen: ['Kitchen', ['A well and a collapsed hearth. Broken pottery crunches underfoot.', 'The old kitchen, with a well still holding water.']],
  court: ['Courtyard', ['An open court overgrown with brambles.', 'A paved court with a dry fountain basin.']],
  cell: ['Cell', ['A locked cell with straw on the floor.', 'A cramped cell; the door has a hatch for food.', 'Manacles hang from the wall, one pair still closed.', 'A cot, a bucket and a name scratched over and over into the door.']],
  den: ['Den', ['Bedrolls, a stolen cask and a cold fire: someone lives here.', 'A hideout with crates of stolen goods.', 'A nest of rags and straw, and the remains of many meals.', 'Someone has hung curtains and laid a rug: a home, of sorts.']],
  'warren-way': ['Warren mouth', ['The brick gives way to raw rock: a crack widened by small hands, the walls scratched with crude signs.', 'Rough rock, low and close; little footprints come and go in the muck.']],
  'warren-nest': ['Nest', ['Heaps of rags, straw and stolen sacking line the floor, warm and stinking.', 'Small beds of filthy straw in hollows scraped into the rock; bones and crusts lie about.']],
  'warren-midden': ['Midden', ['A heap of refuse, bones and broken pots, crawling with flies.', 'The warren\'s rubbish heap; rats burrow in it, and something glints among the bones.']],
  'warren-pool': ['Pool cave', ['Water seeps from the rock into a black pool; little bones lie along its edge.', 'A pool of cold water fills the hollow of the floor; crude fish-traps of reed lie beside it.']],
  'warren-chief': ['Chief\'s hall', ['A bigger cave, its walls hung with stolen banners and skulls; a heap of furs serves as a throne.', 'The warren\'s heart: a smoky fire, a throne of crates, and a chest of whatever was worth the stealing.']],
  'warren-camp': ['Camp', ['A ring of hide shelters about a smoky fire; scraps of meat hang drying on a line.', 'Tents of stolen sacking and rat-hide crowd about a fire pit, and the smell is beyond words.']],
  'cult-ante': ['Antechamber', ['A bare room behind the secret door: hooks for robes, a basin of dark water, and a symbol daubed on the far door.', 'The air is thick with old incense. Hooded robes hang from pegs, and a ledger lists names in a cipher.']],
  'cult-temple': ['Hidden temple', ['Pillars hold up a low vault painted with a faceless god; an altar of black stone stands between two braziers, its top stained dark.', 'A temple no priest of the city would know: a carved altar, candles of black tallow, and offerings that are not all from animals.']],
  'cult-cell': ['Cell', ['A narrow cell with a straw pallet and a shelf of forbidden books.', 'A cell where someone has been kept, not lived: a chain on the wall and scratches by the door.']],
  'deeps-mouth': ['Cavern', ['The worked rock of the warrens gives way to a cavern no hand made: cold, high and still.', 'A natural cavern below the warrens; the ladder\'s foot is on a slope of fallen stone.']],
  'cellar-deeps-mouth': ['Cavern', ['The cellars end in a breach in their wall, and beyond it a cavern no hand made: the builders dug into it and walled it off again.', 'A rough stair cut by the old builders leads down from the cellars into a natural cavern, cold and still.']],
  'deeps-cavern': ['Cavern', ['A great cavern; the lamplight does not reach its roof, and water drips somewhere far off.', 'Flowstone curtains and broken columns fill a cavern older than the city above.', 'A cavern whose floor slopes away into the dark; old bones lie among the stones.']],
  'deeps-crystal': ['Crystal cavern', ['Crystal points as tall as a man grow from the walls, holding a faint light of their own.', 'The walls glitter: clusters of pale crystal catch the light and throw it back in colours.']],
  'deeps-fungus': ['Fungus cavern', ['Glowing fungus covers the floor and the lower walls in a soft blue-green light.', 'Caps as broad as shields grow here, some of them glowing; spores drift in the still air.']],
  'deeps-pool': ['Pool cavern', ['A black lake fills most of the cavern; blind white fish turn in its depths.', 'A cold pool, fed by a thread of water from the roof, ripples though there is no wind.']],
  'deeps-way': ['The way into the deep', ['A crack in the floor opens on a stair of natural rock going down beyond any light. Warm air rises from it, smelling of fungus: the way into the Underworld.']],
  junction: ['Junction', ['Tunnels meet at a vaulted chamber where the channels join with a roar.', 'A brick junction chamber; old chalk marks point the way.', 'Three tunnels meet here; the current is strong where they join.', 'A vaulted chamber where the channels mingle in a slow, foul whirlpool.']],
  'thieves-hall': ['Thieves\' guildhall', ['Behind the false wall, a lamplit hall: a long table, a map of the city above pinned with daggers, and a chair at its head no one else sits in.', 'The guild meets here. Chalk marks on the wall tally debts and the names of marks; a bell on a cord rings if the secret door is opened.', 'A warm, dry hall that smells of pipe smoke and wine, strange after the sewer. Cards and coin lie where a game was left.']],
  'thieves-vault': ['Guild vault', ['Chests of coin and stolen plate, a strongbox of letters useful for blackmail, and a ledger in a cipher.', 'The guild\'s takings, sorted and tagged for the fences: silverware, rings, a reliquary that will be missed.', 'Locked chests and a trapped strongbox. A list of the city watch and the price of each of them is nailed to the wall.']],
  'thieves-fence': ['Fences\' market', ['Trestles of stolen goods under lanterns: plate, cloth, a saddle, a church\'s candlesticks. A fence haggles in whispers with a buyer in a good cloak.', 'A low vaulted room where the guild\'s fences sell what the street brings in; every item bears a chalked price and no name.']],
  'thieves-master': ['Guildmaster\'s rooms', ['Rich hangings over damp stone, a carved bed, a desk with a ledger kept in cipher, and a strongbox chained to the floor.', 'The master\'s private rooms: wine from a good cellar, a shelf of stolen books, and a bolt-hole behind the bed.']],
  'thieves-dorm': ['Thieves\' quarters', ['Bunks for the guild\'s apprentices, picks and dark cloaks hung on pegs.', 'Bedrolls and a practice lock bolted to a table, its brass worn bright by many hands.']],
  'delve-gatehall': ['Gate hall', ['Behind the great gate, a pillared hall of dressed stone where caravans unload and wardens keep watch from a gallery.', 'The first hall inside the mountain: carts, porters, a toll table, and a carved face of the first king looking down on every newcomer.']],
  'delve-hall': ['Great hall', ['A hall of pillars carved as bearded giants holding up the roof; a well of cold water rises in the middle.', 'The heart of the level: a pillared hall where the avenues meet and the clans gather on feast days.']],
  'delve-throne': ['King\'s hall', ['A long hall of polished stone, a throne of black basalt at its head and a table for the clan chiefs before it.', 'Banners of every clan hang between the pillars; the throne is carved from a single block of the mountain.']],
  'delve-district': ['District', ['A district of the delve.']],
  'delve-clanhall': ['Clan hall', ['The clan\'s great hall: a long table under the banners of its founders, and the chief\'s chair at its head.', 'Here the clan feasts, judges its own and counts its kin; a roll of every name since the founding hangs on the wall.']],
  'delve-shrine': ['Ancestor shrine', ['A small shrine where the clan\'s dead are named; candles burn before carved faces of stone.', 'An alcove of the ancestors: a stone face, a lamp, and small offerings of iron and ale.']],
  'delve-tomb': ['Tomb', ['A king\'s tomb: a sarcophagus of black stone carved with his likeness, his axe laid across it.', 'The tomb of a great smith, his hammer set in the wall above him and runes of his works around it.']],
  'delve-moot': ['Moot hall', ['The clan chiefs meet here at a ring of stone seats round a carved hearth; the records of every judgement line the walls.', 'A moot hall where disputes between the clans are heard, under a ceiling painted with the deeds of the founders.']],
  'delve-barracks': ['Wardens\' barracks', ['Bunks for the gate wardens, axes racked by the door, and a roll of names carved on the wall.', 'A barrack of the hearthguard, neat as a forge; mail hangs oiled on its stand.']],
  'delve-brewery': ['Brewery', ['Great barrels of dark ale and a copper still that hisses gently over a banked fire.', 'Mash tuns and barrels; the brewer swears the water of the deep wells is the secret.']],
  'delve-stable': ['Pony stables', ['Stalls for the sure-footed ponies that haul the carts, and a store of feed and harness.', 'Mountain ponies, shaggy and patient, and an ore cart waiting for its team.']],
  'delve-market': ['Market hall', ['Stalls of ironmongery, gems, ale and mushrooms from the farms below; the scales are checked by a warden.', 'A covered market under the mountain, loud with haggling in three tongues.']],
  'delve-temple': ['Hall of the ancestors', ['Statues of the founders line the walls; the altar holds a flame that has not gone out in a thousand years.', 'The clan\'s dead are named here, row upon row of runes, and the living leave small offerings of iron.']],
  'delve-tavern': ['Alehouse', ['Low tables, deep mugs and a fire in a hearth carved like a dragon\'s mouth.', 'A smoky alehouse where miners and smiths drink after the shift, singing songs older than the delve.']],
  'delve-home': ['Clan home', ['A family\'s rooms cut from the rock: a box bed, a table, a chest of heirlooms and a shrine to the ancestors.', 'A snug home with a carved door; a child\'s wooden axe lies on the table.', 'The rooms of an old smith, hung with tools too fine to sell.', 'A crowded home of three generations: bunks cut in the walls, a long table, and a grandmother asleep by the hearth.', 'A neat home with a loom and a rack of bright-dyed wool; the family weaves cloth for the market.', 'A miner\'s home: muddy boots by the door, a lamp on the table, and a jar of uncut stones on the shelf.', 'A home shut up and silent, its door chalked with the rune of mourning.', 'A brewer\'s home that smells of malt; a small cask of the family ale stands by the door for guests.']],
  'delve-hospital': ['House of healing', ['Clean cots in rows under lamps, a table of salves and bandages, and a healer grinding herbs who looks up as you come in.', 'The miners hurt in the deeps are brought here: splints, poultices and a quiet that the rest of the delve never knows.']],
  'delve-farm': ['Mushroom farm', ['Long beds of dark soil where pale mushrooms grow in rows; the farmers walk between them with baskets and lamps.', 'A warm, damp cavern of fungus beds, the air thick with spores; a channel of water runs along the far wall.']],
  'delve-cistern': ['Cistern', ['A great tank cut in the living rock, full of still, black water; a walkway runs round its edge.', 'Water seeps from the roof into a cistern deep enough to drown a cart; a stone lip keeps the children out.']],
  'delve-pump': ['Pump station', ['A great wheel turned by a pair of ponies lifts water from the cisterns to the halls above; it groans and drips without end.', 'Chains of buckets on a wheel, pipes of beaten copper, and a keeper who knows every leak by its sound.']],
  'delve-workshop': ['Workshop', ['A mason\'s workshop: chisels on the bench and a half-carved face of an ancestor in the corner.', 'A carpenter\'s shop, rare under the mountain: the wood is precious, and every shaving is kept.', 'Looms clatter: the weavers make the bright cloth of the clans.', 'A potter\'s wheel and a kiln, rows of jugs drying on the shelves.', 'A jeweller\'s bench, tiny tools and a lens, and a locked box of uncut stones.', 'A glassmaker\'s furnace and the glowing gather on the end of a pipe.']],
  'delve-magma': ['Magma forge', ['A river of molten rock, brought up from the deep by channels the founders cut, runs through the hall; the greatest smiths of the delve work its heat.', 'The heart of the delve\'s craft: magma glows in its stone channel, and great anvils stand along it under hoods of black iron.']],
  'delve-forge': ['Forge', ['Twin hearths roar under the bellows; hammers ring on anvils in a rhythm that never stops.', 'A forge of the master smiths: blades cool in oil, and a half-finished helm waits on the anvil.']],
  'delve-smelter': ['Smelter', ['Ore carts tip into a furnace that glows white; slag runs out along a stone channel.', 'Heat and noise: the smelters pour bright metal into ingot moulds.']],
  'delve-vault': ['Clan vault', ['An iron door, a rune-lock, and behind it the clan\'s wealth in ingots and gems.', 'The treasury of the delve, guarded by a door no surface thief has opened.']],
  'delve-sealed': ['Sealed working', ['A wall of fresh masonry closes this working, carved with runes of warning; something scratches beyond it.', 'The dwarves walled this stope up in haste; their tools still lie where they were dropped.']],
  wellpool: ['Bottom of the well', ['The shaft opens into a grotto; the rope hangs down into a cold, clear pool, and a ledge runs round it.', 'Daylight falls in a pale column from the well mouth far above onto black water and a shelf of wet stone.', 'A dropped bucket floats in the pool beneath the shaft; scratches on the rock show where others have climbed down.']],
  grotto: ['Grotto', ['A low natural cave; water drips from pale stone teeth into small pools.', 'A cavern of flowstone, its walls slick and shining in the lamplight.', 'A dry grotto where the passages meet; something has scraped a sleeping hollow in the floor.']],
  pooled: ['Pool cave', ['Still water fills most of this cave; a narrow shelf runs along one wall.', 'The floor drops away into a pool so clear the bottom looks close enough to touch. It is not.']],
  smugglers: ["Smugglers' cache", ['Behind the hidden door, a dry room of worked stone stacked with casks and bales that never paid a toll.', 'Crates marked with the stamps of three different ports; a tally board on the wall lists names from the village.']],
  'hidden-shrine': ['Hidden shrine', ['A shrine to a god the village claims to have forgotten: an altar, fresh offerings and a ring of burnt candles.', 'The walls are painted with eyes and spirals; the altar stone is stained dark and still tacky.']],
  hoard: ['Forgotten hoard', ['A sealed chamber, its door hidden for generations; an iron-bound chest waits beneath the dust.', 'Funeral urns and a rotted chest of coin: someone hid their wealth here long ago and never came back for it.']],
  'prison-yard': ['Exercise yard', ['A bare yard of beaten earth under the high walls, where prisoners walk in a slow ring an hour a day.', 'An open yard with a well in the middle and a gallows against the north wall, its rope taken in.', 'The yard is crowded with prisoners trading, gambling and quarrelling under the eyes of the guards on the walls.']],
  'prison-warden': ["Warden's hall", ["The warden's hall: a long table under a painted ceiling, a ledger of every prisoner, and a good fire.", 'A comfortable room, too comfortable for a prison; the carpets and the plate came from the families of prisoners.', "The warden keeps his accounts here; a strongbox under the table holds the fees the prisoners pay for their keep."]],
  'prison-turnkey': ["Turnkeys' room", ['Rings of keys hang on numbered hooks, and a slate lists who is in which cell; the stair to the cells goes down from the corner.', 'A cramped room where the turnkeys eat and sleep between rounds, by the stair to the galleries below.']],
  'prison-debtors': ["Debtors' ward", ['A long room of bunks for those who owe more than they can pay; families visit by day, and some live here with them.', 'Debtors are kept apart from the felons: the beds are better, and the debts are written on a board by the door.']],
  'prison-infirmary': ['Infirmary', ['A few cots, a table of bandages and bitter herbs, and a prisoner coughing behind a screen.', "Fever is the prison's real hangman; the infirmary is never empty."]],
  'prison-barracks': ['Guards\' barracks', ['Bunks for the guards off watch, their cloaks on pegs and their crossbows racked by the door.', 'The guards sleep here in shifts; a game of dice goes on at the end table at all hours.']],
  'prison-watch': ['Watchtower', ['A corner tower with a brazier and a view over the yard and the country beyond the walls.', 'A tower stair winds up to the wall walk; a guard keeps watch from the arrow slits.']],
  'hold-hall': ['Great hall', ['A long hall with a high table and benches, banners of the order on the walls.', 'The hall where the whole house eats; a fire burns at each end.']],
  'hold-chapterhall': ['Chapter hall', ['A vaulted hall where the knights meet in chapter, ranked by seniority on stone benches round the walls.', 'The order\'s rule is read here each morning; the grandmaster\'s chair stands under the banner.']],
  'hold-trophy': ['Trophy hall', ['Skulls and hides of beasts the school has killed hang from every wall, each with a name and a year.', 'A wyvern\'s skeleton hangs from the rafters; the school\'s greatest kills are painted round it.']],
  'hold-kitchen': ['Kitchen', ['A busy kitchen with a great hearth and a cook who rules it.', 'Bread, broth and ale for the whole house, and something better for the masters.']],
  'hold-armoury': ['Armoury', ['Racks of weapons and harness, oiled and counted.', 'Swords, crossbows and spears for the whole house, and a smith\'s bench for repairs.']],
  'hold-lab': ['Alchemist\'s room', ['Shelves of jars holding things best not named; the stair down to the undercroft opens in the corner.', 'Stills and retorts bubble over a brazier: the school\'s draughts are brewed here.']],
  'hold-library': ['Library', ['Bestiaries, chronicles and treatises, chained to the shelves.', 'A small library of the order\'s rule, its histories and its accounts.']],
  'hold-dorm': ['Dormitory', ['Rows of narrow beds, a chest at the foot of each.', 'A long dormitory where the brothers sleep in their clothes, ready for the bell.']],
  'hold-kennels': ['Kennels', ['Hounds trained to the scent of the things the school hunts; they do not bark at men.', 'Pens and runs for the school\'s dogs, and a cage for something that is not a dog.']],
  'hold-stables': ['Stables', ['Warhorses in a row of stalls, each with its name painted above.', 'Stables and tack for the house\'s horses.']],
  'hold-store': ['Storeroom', ['Barrels, sacks and crates, counted and tallied.', 'Stores for a long siege: grain, salt meat and oil.']],
  'hold-watch': ['Watchtower', ['A tower over the wall with a brazier and a view of every road.', 'A lookout keeps watch here day and night.']],
  'hold-training': ['Training ground', ['A practice ground with pells, posts and a course of swinging logs.', 'Here novices learn to fight, fall and get up again.']],
  'hold-tiltyard': ['Tiltyard', ['A yard of beaten sand for the lance and the sword, with a tilt barrier down the middle.', 'Knights at practice in the yard, horses wheeling, dust everywhere.']],
  'hold-drill': ['Drill yard', ['A muddy yard where the company drills with pike and crossbow.', 'Tents and wagons fill half the yard; the rest is kept clear for drill.']],
  'hold-cloister': ['Cloister', ['A quiet cloister round a garden of herbs and flowers; brothers walk it in silence.', 'A colonnade round a well; it is very peaceful, and every corner can be watched from somewhere.']],
  'hold-porter': ['Porter\'s lodge', ['The porter greets every visitor kindly and remembers every face.', 'A lodge by the gate where guests are welcomed, and counted.']],
  'hold-gm': ['Master\'s rooms', ['Plain rooms for the head of the house: a bed, a desk, a chest of letters.', 'The master\'s rooms, richer than the rule allows.']],
  'hold-infirmary': ['Infirmary', ['Beds for the sick and wounded, and a shelf of remedies.', 'A quiet room of cots where the old and the hurt are nursed.']],
  'hold-paymaster': ['Paymaster\'s office', ['The company\'s ledgers and an iron-bound chest; the stair to the cellars goes down from here.', 'Every man\'s pay, debts and fines are written here.']],
  'hold-landing': ['Stair foot', ['The foot of the stair, with a lamp and a bench.', 'A small vaulted room at the stair foot.']],
  'hold-trials': ['Chamber of trials', ['A stone table with straps, a brazier and a drain: where trainees are given the draughts that make them hunters. Not all survive.', 'The walls are scratched with the names of those who did not come through the trials.']],
  'hold-cells': ['Cells', ['Iron-barred cells; one holds something still alive.', 'Cells for prisoners, hostages, or things brought back for study.']],
  'hold-crypt': ['Crypt', ['The house\'s dead lie here in stone, with their swords on their breasts.', 'A crypt of the masters of the order; the newest tomb is not yet sealed.']],
  'hold-vault': ['Vault', ['A locked vault of the house\'s treasures.', 'An iron door and, behind it, chests and a strongbox.']],
  'hold-treasury': ['Treasury', ['The order\'s wealth in coin, plate and letters of credit.', 'Chests of coin and a ledger of loans to half the kings of the world.']],
  'hold-reliquary': ['Reliquary', ['The order\'s holiest relic, in a shrine of gold behind a grille.', 'A shrine of relics where a candle has burned without going out since the order was founded.']],
  'hold-wine': ['Wine cellar', ['Racks of casks; the house keeps a good cellar.', 'Barrels of wine and ale, and a few bottles hidden behind them.']],
  'hold-shrine': ['Shrine of the Master', ['A hidden shrine to the god of quiet endings, its altar a block of black stone.', 'Here new blades swear their oath, in the dark, before the masked master.']],
  'hold-poison': ['Poison room', ['Jars of dried leaves and roots, a mortar, and a list of doses in a careful hand.', 'The garden\'s harvest ends here, distilled into things with no taste.']],
  'hold-archive': ['Archive of contracts', ['Every contract the brotherhood has taken, sealed and shelved; some of the names would shake thrones.', 'A locked room of ledgers and letters, the brotherhood\'s memory and its insurance.']],
  'prison-kitchen': ['Kitchen', ['A smoky kitchen where a cauldron of thin pottage feeds the whole prison; the guards eat better, from a separate pot.', 'Bread for the prisoners is baked here, coarse and grey; the cook sells better to those who can pay.']],
  'prison-store': ['Storeroom', ['Sacks of meal, barrels of small beer and a stack of chains waiting for new prisoners.', 'Bales of straw for the cells, lamp oil and spare manacles, all counted by the warden himself.', 'Prisoners\' belongings in tagged bundles, waiting for release or sale.']],
  'prison-landing': ['Guard post', ['The foot of the stair: a table, a lamp, and a guard who takes the name of everyone who passes.', 'A guard post at the stair foot, with a bench, a slate of names and a bell to ring for the turnkeys.']],
  'prison-held': ['Cell', ['A narrow cell with a plank bed, a bucket and a barred door onto the gallery.', 'Tally marks cover one wall of this cell, many hundreds of them.', 'A cell kept neat as a monk\'s, with a few books and a candle stub.', 'A damp cell where the straw is black with mould.', 'The walls of this cell are covered with drawings in charcoal: ships, faces, a map of somewhere.']],
  'prison-cell': ['Cell', ['A cell.']],
  'prison-common': ['Common cell', ['Thirty prisoners share a room meant for ten; the strongest have the bunks, the rest the floor.', 'A crowded cell where petty thieves, vagrants and drunks wait for the magistrate.']],
  'prison-condemned': ['Condemned cell', ['The cell of those who will hang: a bench, a chain, and a window that looks out on nothing.', 'A small cell apart from the rest, with a chaplain\'s stool by the door.']],
  'prison-pitstair': ['Pit stair', ['A locked room over the stair to the pit; the guards here are the warden\'s own men.', 'Behind an iron door, a stair goes down into the pit; a list of who is below is chalked on the wall, and some names are crossed out.']],
  'prison-question': ['Question room', ['A table with straps, a brazier and a scribe\'s desk: the room where confessions are made.', 'The question room. The tools on the wall are cleaner than anything else in the prison.']],
  'prison-oubliette': ['Oubliette', ['A grate in the floor covers a narrow shaft; whoever is at the bottom is lowered bread once a day, when someone remembers.', 'The oubliette: a bottle-shaped pit under a barred grate, deep enough that a voice from it sounds far away.']],
  'prison-deep': ['Deep cell', ['A cell cut into the rock, without light; the door has no window, only a slot for food.', 'A deep cell for those the warden does not want found. Fresh straw: someone is held here now.', 'An empty deep cell; the chains on the wall have been cut through.']],
  'prison-forgotten': ['Forgotten cell', ['A cell no one has opened in years; the lock is rusted solid and the bones within are long past caring.', 'The door gives onto a cell half filled by a fall of the roof; something lies under the stones.']],
  'prison-tunnel': ['Escape tunnel', ['Behind a loose stone, a narrow tunnel scraped out with a spoon over years; it ends in loose earth, not far from the outer wall.', 'A crawlway dug from the cell, its spoil hidden in the straw; another month and it would have reached the drain.']],
  outfall: ['Outfall', ['Iron bars close the outfall where the sewer empties toward the water.', 'The outfall: a rusted grille, one bar bent wide enough to squeeze through.']],
};

/**
 * Who lives in a warren's chamber (under a sewer, from play, 4 December 2026): kobolds on its first
 * level, goblins below them and their chief in the lowest hall, with rats and crawling things among
 * them. These take the place of the sewer's own creatures there.
 */
const WARREN_FOLK: Record<'top' | 'low' | 'chief', string[]> = {
  top: ['A band of kobolds squabbles over a dead dog.', 'Three kobolds keep watch here with sharpened sticks, yapping at any light.', 'A family of kobolds sleeps in a heap of rags.', 'A pack of kobolds is skinning rats over a smoky fire.', 'Two kobolds dig at the rock with stolen spoons.', 'A pack of rats nests in the rags.'],
  low: ['A band of goblins plays at knucklebones for a stolen ring.', 'Three goblins sharpen notched knives and argue about the last raid.', 'A pair of goblins sleeps here, one eye open.', 'A band of goblins drives two kobolds before them with whips.', 'A giant centipede has made its nest in the rubbish here.', 'Four goblins crouch in ambush behind a heap of stones.'],
  chief: ['A band of goblins guards their chief, a big brute in stolen mail on a throne of crates.', 'The goblin chief and a band of his best lie about the fire, gnawing bones.'],
};
/** Who is in a cult's hidden temple (D1): its cultists, at their rites, watch or rest. */
const CULT_FOLK: Record<string, string[]> = {
  'cult-ante': ['A cultist in a hooded robe keeps watch at the secret door.', 'Two cultists argue in whispers over the ledger.'],
  'cult-temple': ['Five cultists in hooded robes chant before the altar, their faces hidden.', 'Four cultists kneel before the altar while a fifth reads from a black book.', 'A band of cultists is at its rites; something is bound upon the altar.'],
  'cult-cell': ['Two cultists sleep here.', 'A cultist sits reading by a single candle.'],
};
function cultNotes(r: DRoom, rnd: Rng): void {
  const list = CULT_FOLK[r.tags[0]];
  if (!list) return;
  const notes = r.notes.filter((nt) => nt.label !== 'Creature' && nt.label !== 'Who is here');
  if (r.tags[0] === 'cult-temple' || rnd() < 0.7) notes.unshift({ label: 'Who is here', text: pick(rnd, list) });
  r.notes = notes;
}

function warrenNotes(r: DRoom, k: number, rnd: Rng): void {
  const tag = r.tags[0] ?? '';
  const notes = r.notes.filter((nt) => nt.label !== 'Creature' && nt.label !== 'Who is here');
  const p = tag === 'warren-chief' ? 1 : tag === 'warren-nest' || tag === 'warren-camp' ? 0.8 : tag === 'den' ? 0.7 : 0.35;
  if (rnd() < p) notes.unshift({ label: 'Creature', text: pick(rnd, WARREN_FOLK[tag === 'warren-chief' ? 'chief' : k <= 2 ? 'top' : 'low']) });
  r.notes = notes;
}

/** What a labyrinth's places hold (D3): the keeper, the lost, traps, a key, treasure, and the guardian and prize at the heart. */
const LAB: Record<string, string[]> = {
  keeper: ['The keeper of the labyrinth, an old man with a ring of keys at his belt, who takes the fee and opens the gate.', 'The keeper of the labyrinth, a veteran with one eye, who takes the fee, opens the gate, and writes in his book the names of those who come out.'],
  bones: ['The bones of one who did not come out lie curled against the wall, a guttered lamp beside them.', 'Bones in rotten leather, and a scratched message on the wall: the way is not the way.', 'Two skeletons lie together, one with a dagger still in the other.'],
  treasure: ['A purse on a dead man\'s belt holding 14 silver pieces.', 'A pouch dropped in the dark holding 30 silver pieces and a ring.', 'A leather satchel holding a potion of healing and 8 silver pieces.', 'A dagger of good steel, dropped and never found.'],
  key: ['A heavy iron key on a dead man\'s belt: a key to the locked doors of the labyrinth.', 'A key of black iron, hung on a nail driven into the wall.'],
  trap: ['A false flagstone gives way over a pit of spikes.', 'A trip wire across the passage sets off darts from the walls.', 'A pressure plate swings a blade out of the wall at waist height.', 'A loose stone in the roof falls when the flag beneath it is stepped on.'],
  guardian: ['The guardian of the labyrinth: a minotaur, a bull-headed giant in rags of mail, with a great axe notched from long use.', 'The guardian of the labyrinth: a minotaur, half bull and half man, taller than a door, pacing among the bones.'],
  prize: ['A gilded chest holding 60 gold crowns, a crown of gold set with rubies, and a sword of old make.', 'A gilded chest holding 80 gold crowns, a necklace of pearls, and a potion of healing.', 'A gilded chest holding 50 gold crowns, an amulet of silver and jet, and a dagger of elven make.'],
};
function labyrinthNotes(r: DRoom, k: number, rnd: Rng): void {
  const tag = r.tags[0], what = r.tags[1];
  const notes: KeyNote[] = [];
  if (tag === 'lab-hall') notes.push({ label: 'Keeper', text: pick(rnd, LAB.keeper) });
  else if (tag === 'lab-heart') notes.push({ label: 'Who is here', text: pick(rnd, LAB.guardian) }, { label: 'Treasure', text: pick(rnd, LAB.prize) });
  else if (what === 'trap') notes.push({ label: 'Trap', text: pick(rnd, LAB.trap) });
  else if (what === 'key') notes.push({ label: 'Treasure', text: pick(rnd, LAB.key) });
  else if (what === 'treasure') notes.push({ label: 'Treasure', text: pick(rnd, LAB.treasure) });
  else if (what === 'bones') notes.push({ label: 'The lost', text: pick(rnd, LAB.bones) });
  // Deeper, the lost are more often not alone.
  if (tag === 'lab-dead' && rnd() < 0.1 + 0.08 * k) notes.push({ label: 'Who is here', text: pick(rnd, ['The restless dead of one who never found the way out, still searching.', 'A giant spider has strung its web across the end of the passage.', 'A pack of giant rats gnaw at old bones.']) });
  r.notes = notes;
}

export function writeKey(d: Dungeon, rnd: Rng): void {
  // The caves under a well take their creatures, traps and treasure from the natural caves.
  // A stronghold keys by what it is (its kind is one of its tags).
  const hold = d.site.kind === 'hold' ? (['school', 'commandery', 'retreat', 'camp'].find((t) => d.site.tags.includes(t)) ?? 'commandery') : '';
  const kind = (d.site.kind === 'well' ? 'cave' : d.site.kind === 'labyrinth' ? 'crypt' : hold || d.site.kind) as SiteKind;
  d.title = d.site.name;
  d.hook = [pick(rnd, HOOKS[hold || d.site.kind] ?? HOOKS.crypt), hookTail(rnd)].filter(Boolean).join(' ');
  // A place with a story of its own (an abandoned village, a cursed land's heart) tells it first.
  if (d.site.story) d.hook = `${d.site.story} ${d.hook}`;
  const used = new Set<string>();
  d.levels.forEach((L, k) => {
    // (An endless dungeon's levels are keyed as the places they were made as: D5.)
    const lk = (d.site.kind === 'endless' && L.source ? L.source : kind) as SiteKind;
    for (const r of L.rooms) {
      if (!r.n) continue;
      const entry = k === 0 || L.entrances.length > 0 ? L.entrances.length > 0 && isNear(r, L.entrances[0]) : false;
      describe(r, lk, rnd, entry, used);
      r.notes = roomNotes(lk, rnd, { tag: r.tags[0], entry, depth: kind === 'tower' ? 0 : k, used });
      if (L.natural === 'warren') warrenNotes(r, k, rnd);
      // The deeps take the caves' creatures, and the cult its own (D1).
      else if (L.natural === 'deeps' && !entry) r.notes = roomNotes('cave', rnd, { tag: r.tags[0], entry, depth: k, used });
      if (r.tags[0]?.startsWith('cult-')) cultNotes(r, rnd);
      if (r.tags[0]?.startsWith('lab-')) labyrinthNotes(r, k, rnd);
      // Deep in an endless dungeon, more to be had, and more of it (D5).
      if (d.site.kind === 'endless' && k >= 4 && rnd() < 0.15 + 0.01 * Math.min(k, 40)) r.notes.push({ label: 'Treasure', text: `A forgotten cache holding ${10 + Math.floor(k * (2 + rnd() * 3))} gold pieces${k >= 12 && rnd() < 0.4 ? ' and a ring set with a jewel' : ''}.` });
    }
  });
  void KIND_NAME;
}

function isNear(r: DRoom, e: { x: number; y: number }): boolean {
  return e.x >= r.x - 3 && e.x <= r.x + r.w + 3 && e.y >= r.y - 3 && e.y <= r.y + r.h + 3;
}

function describe(r: DRoom, kind: SiteKind, rnd: Rng, entry: boolean, used: Set<string>): void {
  const tag = r.tags[0] ?? 'chamber';
  const e = ROOMS[tag] ?? ROOMS.chamber;
  r.name = entry && tag !== 'junction' ? `Entrance ${e[0].toLowerCase()}` : e[0];
  // A description not yet used in this site, if one is left.
  const fresh = e[1].filter((t) => !used.has(t));
  const base = pick(rnd, fresh.length ? fresh : e[1]);
  used.add(base);
  const parts = [base];
  const ep = EPITAPHS.filter((t) => !used.has(t));
  if (tag === 'vault' && ep.length && rnd() < 0.4) {
    const t = pick(rnd, ep);
    used.add(t);
    parts.push(`An epitaph reads: "${t}"`);
  }
  const down = r.tags.find((t) => t.startsWith('down:'));
  if (down) {
    const s = down.slice(5);
    parts.push(s === 'shaft' ? 'A winding shaft drops to the level below.' : s === 'ladder' ? 'A ladder leads down into the dark.' : 'Stairs descend to the level below.');
  }
  // A detail for the senses, used at most twice in a site.
  const sense = senseDetail(kind, rnd);
  if (sense && !used.has(`2:${sense}`)) {
    used.add(used.has(`1:${sense}`) ? `2:${sense}` : `1:${sense}`);
    parts.push(sense);
  }
  r.text = parts.join(' ');
}
