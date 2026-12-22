# Crafting: making things from things

Turning what the wanderer gathers, fells, quarries and buys into goods: chains of work in which
each step takes things, a skill, tools, a place and time, and gives other things. Read it with
[fieldcraft.md](fieldcraft.md) (felling, gathering, the skill menu), [economy.md](economy.md)
(goods, prices and the workshops of the towns), [skills.md](skills.md) and
[characters.md](characters.md) (items, quality, carrying).

**Status: decided in outline (11 December 2026); stages 1 to 3 built (see Stage 1, 2 and 3, as built); numbers proposed, to tune in play.** The systems to come after it, in the order
decided on 11 December 2026: crafting, magic, alchemy, religion, then weather and the world's
interactions (fire spreading, floods, mining, damming) as a step of their own. Each is designed
first, reviewed, then built and synced on its own.

## What exists

- **Felling** a tree (Survival, with an axe or hatchet) gives poles and firewood or sticks;
  **stakes** are cut from a pole (`game/field/woodcraft.ts`, `world/woodcraft.ts`).
- **Gathering** sticks and stones about the wanderer (M), and herbs, roots and mushrooms.
- **Skinning and butchery** give hides, furs, meat, antler, horn, tusk, teeth and claws.
- **One made thing:** a peg leg carved from firewood (Carpentry, three hours;
  `rules/prosthesis.ts`). It is the pattern for the rest.
- **Items** are data (`src/data/items/*.json`), with a quality (poor, common, fine, masterwork:
  worth half, one, two and a half and six times), a condition, uses, a name of their own and a
  maker (`make`). Their price follows the share of a market good in them (`actors/data/goods.ts`).
- **Crafting skills** exist and are rolled nowhere yet but the peg leg: Carpentry, Masonry,
  Hideworking, Tailoring, Smithing (with Armorsmith and Weaponsmith), Jewelsmith, Artistry,
  Artificing, Mining, Alchemy and Cooking. Workers in the towns already earn with some of them.
- **Workshops** in the towns: the carpenter's, the mason's yard, the smithy, the tannery and more,
  with their people at work.

## Design

### Recipes are data

Each step of a chain is a **recipe**, one JSON file per craft in `src/data/recipes/` (described by
a schema, checked at start as the items are, and open to mods the same way):

| Field | Meaning |
| --- | --- |
| `id`, `name` | `lumber_strip`, "Strip the bark". |
| `inputs` | Items used up, by id or by tag (`wood_block`, or any `#carvable_wood`), with how many. |
| `at` | A thing on the map worked where it lies instead of carried: a `log`, a `boulder`. |
| `tools` | Tools needed, any one of a set (a knife or a tool roll; an axe or a hatchet; a chisel and mallet). The best one carried counts. |
| `place` | Anywhere, by a fire, or at a bench of a kind (a carpenter's bench, a mason's banker, a forge). |
| `skill`, `dc` | The skill rolled and how hard. |
| `minutes` | The time, before the tool and the grade change it. |
| `outputs` | What it gives, with how many; some outputs only on a good roll (more planks from a fine split). |
| `known` | Known to all, known at a skill level, or learnt (from a master, or a book). |

The work goes through the same timed work as felling and trapping: a minute at a time with the
world going on, stopped by danger or the player, and kept to go on with later.

### The first chains (wood and stone)

Wood (Carpentry; the felling stays Survival):

| From | Work | Gives | Tools |
| --- | --- | --- | --- |
| A felled tree | Cut a log | log (on the ground, too heavy to carry far) | axe or saw |
| log | Strip the bark | lumber, bark | knife, axe or drawknife |
| log | Cut into blocks | wood blocks | saw or axe |
| lumber | Cut into blocks | wood blocks | saw or axe |
| lumber | Split into planks | planks | axe and wedge, or saw |
| wood block | Cut into firewood | firewood | axe or hatchet |
| wood block | Carve a cup, bowl, jug, spoon, box or figure | that thing | knife or chisel |
| plank | Shape a pole | wooden pole (the existing `pole`) | knife or drawknife |
| wooden pole | Make a staff | staff | knife |
| staff and a spearhead | Make a spear | spear (stone or iron by the head) | knife, cord |
| wooden pole and thread | Make a fishing rod | fishing rod | knife |

Fibre (Tailoring; shearing is Animal handling), so that thread is made too:

| From | Work | Gives | Tools |
| --- | --- | --- | --- |
| A sheep (or goat) | Shear it | raw wool | shears |
| raw wool | Wash and card | wool | carding combs, water |
| wool | Spin | yarn, or thread | a spindle |
| flax or nettle stalks (gathered) | Ret and break | plant fibre | water, a mallet |
| plant fibre | Spin | thread, or cord | a spindle |
| sinew (from butchery) | Dry and twist | sinew cord | knife |
| thread or yarn | Weave | cloth | a loom (a bench) |
| cloth and thread | Sew | clothing, bags, sacks | needle (sewing kit) |

A sheep is sheared in its season (late spring), once a year; another's sheep only with the owner's
leave (or it is theft, seen as any other).

Stone (Masonry; knapping small tools is Survival):

| From | Work | Gives | Tools |
| --- | --- | --- | --- |
| A boulder on the map | Break into blocks | stone blocks | hammer and wedges, or a pick |
| stone block | Break into rocks | rocks (the existing `stone`) | hammer |
| rock | Knap a spearhead | stone spearhead | another rock, or a hammer |
| rock | Knap a blade | stone knife | another rock, or a hammer |
| stone block | Carve a cup, bowl, jug, mortar or figure | that thing | chisel and mallet |

**Decoration** (Artistry): any wooden or stone thing can be carved with decoration, which makes it
a *decorated* thing ("a carved birch bowl"), worth one and a half times as much, more for a fine
roll. A thing is decorated once.

### What a thing is made of

The wood keeps the kind of tree it came from (birch, pine, oak and the like from the tree kinds of
the local map: conifer, broadleaf, birch, palm, jungle, mangrove), and stone the rock of the place
(granite, limestone, sandstone and the like, from the country's geology). The material is kept on
the item, names it ("pine planks", "a granite bowl"), and changes its worth a little (hard woods
and fine stone more). This is a new field on an item (`stuff`), saved, and part of stacking.

### Quality

The quality of what is made comes from the roll: a fumble wastes the inputs, a failure gives
nothing (or a poor thing for simple work), a near miss a poor thing, a success a common one, a
fine roll a fine one. A masterwork needs a fine roll by a master (60 or more), good tools and good
inputs. Poor inputs or makeshift tools (a rock for a hammer) cap the quality at common. The
wanderer is named as the maker.

### Where it is done

- **The crafting window** (Shift+M, and a button in the inventory): every recipe the wanderer
  knows, grouped by craft, each showing what it needs, what is missing, the chance and the time.
  It looks at what is carried and on the ground within reach.
- **The skill menu** (right-click on the map) for work on things that lie on the map: a felled
  log, a boulder. Logs and stone blocks are heavy (a log 40 kg or more), so work on them is done
  where they lie, or they are dragged (slowly) or carted.
- **Benches in the workshops** of the towns: a carpenter's bench, a mason's banker, a loom, later
  the forge, the jeweller's bench, the kiln and the still. They give their tools and a bonus, and the work there is quicker. The owner lets the
  wanderer use them for a fee by the hour (or free, for one who works for that guild).

### Tools

New tools as items, sold at the workshops and some made: a saw, a drawknife, a chisel and mallet, a
hammer and wedges, a pick. Tools carried are used; a better tool gives a small bonus and is quicker.
A missing tool says what would do ("You need a saw or an axe to cut it into blocks").

### Selling and use

What is made is an item like any other: carried, used, sold. Its price follows its market good
(wood goods follow timber, stone goods stone) and the work in it, so a carved and decorated bowl
sells for more than its block of wood. Workshops buy the goods of their trade. The quests may ask
for made things later (the masons' stone already does).

### Learning

**Decided (12 December 2026, with magic's stage M2):** recipes of level 20 and above must be
learnt: from a master of the trade (half the level in hours, for a fee), from a book of the craft,
or worked out alone once the skill is 10 above the recipe's level. One way of learning serves the
crafts and magic alike (magic.md, Stage M2).

**As built (12 December 2026):** a taught recipe shows in the crafting window with the reason it
is not known, and "Work it out" where the skill is 10 above it (twice its hours, then a roll of
the skill against its level). The places that teach a craft (`actors/learning.ts`, `taughtAt`)
teach its recipes in the lessons window, in half the level in hours, for a fee. Books of a craft
are not yet built.


Simple work is known to all. Harder work shows at a level of its skill (a staff at Carpentry 10, a
jug at 20, a box at 30). Masterly recipes are taught by a master of the trade (for a fee, or for
work done for the guild) or learnt from a book of the craft. Each roll teaches the skill as the
other checks do.

## Decided (11 December 2026)

1. **Knapping** is Survival; stone blocks and carved stone are Masonry.
2. **Materials** are kept: the wood and stone kinds are a saved field on items (`stuff`), naming
   them and changing their worth.
3. **Logs** are heavy items. They are worked where they fell, or hauled: dragged by one strong
   enough (by Strength and the load, slowly), or carried on a handcart, a sledge or a pack animal.
4. **Benches** and the wanderer's own tools both serve, the bench quicker and better. Complex
   recipes need a bench or particular tools: a loom for cloth, a forge and anvil for metal, a
   jeweller's bench for fine work, a kiln for pottery, a still for spirits. Fine crafts and
   metalwork are done only at their benches.
5. **Thread is made,** not only bought: from wool (raw wool shorn from a sheep, washed, carded and
   spun), from plant fibre (flax or nettle, retted and spun), or sinew. It is also sold. The fibre
   chain is part of the first stage, so a fishing rod can be made from the ground up.
6. **The key** was to be K; as built it is **Shift+M** ("make"), because K already moves north with the h j k l keys.

## The stages

1. **The engine, wood and fibre:** recipes as data and checked, the crafting window, the timed
   work, logs on the map and hauling, the wood chain, decoration, shearing and the fibre chain to
   thread, the fishing rod, the new tools at the carpenter's and the tailor's, a test.
2. **Stone:** boulders broken where they lie, blocks and rocks, knapped tools, carved stone, the
   masons' benches.
3. **Later, from the same engine** (each to be designed briefly when reached): hides (tanning,
   leather, straps), cloth and clothing, fletching (shafts, arrows, a bow), the forge (iron worked
   into heads, blades, nails and tools), jewellery at the jeweller's bench, pottery at a kiln,
   cooking recipes (bread, stew), and building (a hut, a fence, a raft, a sledge). Alchemy uses the
   same recipes and window, with its own rules for effects (see [alchemy.md](alchemy.md)).

## Stage 1, as built (11 December 2026)

The engine, the wood chain and the fibre chain (`rules/crafting.ts`, `game/crafting.ts`,
`screens/crafting.ts`; data in `src/data/recipes/wood.json` and `fibre.json`, items in
`src/data/items/crafts.json`; test `crafting-test.ts`):

- **Recipes as data,** checked at start (a fault in the game's own stops it, naming the recipe and
  the field), described by `recipe.schema.json`, and open to mods: a mod file may carry `recipes`
  beside `items` (`app/mods.ts`). A recipe names its inputs (an item, or any of several, and how
  many), its tools (any of a set, with makeshift ones allowed), a bench it needs or benches that
  help, water or a fire, its skill and difficulty, the minutes, the level it is shown from, and its
  outputs (so many, more on a fine roll, so many by the weight of the first input, or one thing of a
  share of that weight).
- **At hand:** what is carried, what lies on the ground beside the wanderer, and what a handcart or
  mule beside them holds. What is made goes into the pack, or onto the ground at their feet when it
  is heavy (lumber) or there is no room.
- **The work** is timed as felling is: stopped by danger or the player, kept to go on with, and
  done so many times over from the window, each time its own roll.
- **Quality and failure:** a fumble wastes all the inputs, a failure the first of them (simple work
  still gives a poor thing), a near miss a poor thing, a success a common one, a fine roll a fine
  one, and a fine roll at 60 or more with proper tools a masterwork. A makeshift tool (10 harder,
  half again as long) or a poor input holds the work to common; a bench helps (10 easier, a quarter
  quicker), fine tools a little (5 easier, a tenth quicker), poor tools hinder (5 harder).
- **Materials:** a felled grown or old tree leaves a log where it fell (20 kg and 1.2 kg for each
  metre of its height, half again for an old tree), of one of the woods of its kind, the same for
  the same tile: oak, beech, ash, elm, maple, lime or walnut for a broadleaf; pine, spruce, fir,
  larch or cedar for a conifer; birch, palm, teak, mahogany, ebony, mangrove, and weathered deadwood
  (`actors/items/stuff.ts`). The wood passes to all that is made from it ("spruce lumber", "an oak
  bowl") and moves its worth from 0.7 (deadwood) to 2.2 (ebony).
- **Decoration** (Artistry): roughly carved (a near miss, worth 1.2 times as much), carved (a
  success, 1.5) or finely carved (a fine roll, 2); a failure leaves it plain, and a fumble spoils it
  a grade. A thing is carved once; one of a stack is carved apart from the rest.
- **The wood chain** (Carpentry): a log stripped to lumber and bark, a log or lumber sawn into
  blocks (one for each 5 or 4.5 kg), lumber split into planks (one for each 5.5 kg), a block split
  into firewood, a plank shaped into a pole, a pole into a staff, a staff and an iron spearhead
  bound with cord or thread into a spear, a pole and two spools of thread into a fishing rod, and
  blocks carved into spoons, cups (Carpentry 5), a bowl (10), a jug or a figurine (20), and a plank
  made into a lidded box (30).
- **The fibre chain** (Tailoring): a fleece washed and carded (beside water, or with a full
  waterskin) into three rolls of wool; wool spun into yarn or woollen thread; nettle stalks or flax
  retted and broken (beside water) into fibre, spun into thread or twisted into cord; yarn or thread
  woven into cloth at a loom (10); cloth and thread sewn into a sack or a bag.
- **Shearing** (Animal handling, with shears): a sheep in spring or summer, once a year (saved).
  The sheep about the villages are someone's: shorn where anyone sees, it is theft. **Nettles**
  (Survival, with a blade): cut on meadow and woodland ground outside the towns, spring to autumn.
- **Benches:** a carpenter, joiner, cooper, wright, turner, bowyer or woodcarver hires out a
  carpenter's bench, and a weaver, tailor, seamstress, draper or clothier a loom, for 2 copper an
  hour, four hours at a time (asked in a talk); it is the wanderer's while they are in that town,
  saved with the game. A bench gives its tools, water and a fire.
- **The new things:** log, bark, lumber, blocks, planks; cups, bowls, jugs, spoons, boxes and
  figurines; an iron spearhead; a saw, a drawknife, a chisel and mallet, shears, carding combs and a
  drop spindle (at the smithies, stores, markets and tailors); fleeces, carded wool, yarn, thread,
  nettle stalks, flax, fibre, cord and cloth. Their prices follow timber, wool and cloth.
- **The window** (Shift+M, the inventory's Crafting button, or the skill menu's "Work the log"):
  the recipes known by craft, each with what it uses and gives, the tools, the chance and the time,
  and why not where it cannot be done.

Not yet: sinew (with the hides stage), sewing clothes (with cloth and clothing), a shepherd's leave
to shear, and guild members using benches free.

## Stage 2, as built (11 December 2026)

Stone, on the same engine (`src/data/recipes/stone.json`; `game/crafting.ts`; test
`crafting-test.ts`):

- **Boulders** are broken where they lie (the skill menu: Masonry, two and a half hours) with a
  pick, or a hammer and wedges; a crowbar or a hammer alone will do, half again as long and harder.
  A near miss gives three ragged (poor) blocks, a success four, a fine roll five; a failure none, and
  a fumble a bruise from a flying chip. Loose stones lie where the boulder stood, and the blocks
  (25 kg each, carried in both arms) beside them.
- **The stone of the place** (`stoneOf`, actors/items/stuff.ts): sandstone where the ground is
  banded red rock, basalt on old lava, and otherwise one stone over each stretch of some 3 km of
  country: granite, limestone, sandstone, slate, basalt or, rarely, marble. It names what is made
  ("a limestone bowl") and moves its worth from 1.1 (sandstone) to 3 (marble).
- **Masonry:** a block broken into twelve rocks (a hammer or a pick; a crowbar or an axe at need);
  two blocks dressed into a block of dressed stone, as the builders buy it (5); blocks carved with a
  chisel and a hammer (a pick or a rock will do for the hammer) into cups (5), a bowl or a mortar and
  pestle (10), a jug or a figurine (20). Things carved of stone weigh what stone does (a bowl 2 kg,
  a jug 3) and can be decorated as wooden ones are.
- **Knapping** (Survival): two rocks knapped into a stone knife or a stone spearhead, and a stone
  point bound to a staff with cord or thread into a stone-tipped spear (thrust 7 against the iron
  spear's 9). A stone knife does, makeshift, wherever a knife is wanted at the woodwork.
- **The mason's banker,** hired from a mason, stonecutter, quarryman or sculptor as the other
  benches are, gives a chisel, a hammer, wedges and a pick, and helps all the stonework.
- **New things:** blocks of stone, a mortar and pestle, a stone knife, a stone spearhead and a
  stone-tipped spear; a mason's hammer, a set of iron wedges and a pick (at the smithies and stores).

Quarrying bare rock (from play, 17 December 2026; game/crafting.ts `quarry:face`): an open face of
rock, sandstone or lava rock is quarried with a pick, or a hammer and wedges (a crowbar or hammer
alone at a pinch), in six hours, by Masonry against 20, for one block fewer than a boulder gives; the
face is left as scree. (Mining: alchemy.md A4c and Mining for metals and gems, below.)

## Stage 3, as built (11 December 2026)

Hides, bows and arrows, cord and camp gear, charcoal and lime, on the same engine
(`src/data/recipes/hides.json`, `gear.json`, and `wood.json` for the bows; test `crafting-test.ts`).
Two new kinds of input: any item whose id matches a pattern (the hide of any beast), and only
things of certain stuffs (limestone or marble for lime).

- **Hides and leather** (Hideworking): a hide tanned with three strips of bark beside water (eight
  hours; with lime and two strips, five hours and easier, from Hideworking 10) into a piece of
  leather for each 1.5 kg of hide; a pelt dressed with salt or bark into fur. Leather is cut into a
  belt or a sling (with cord), and sewn with thread and an awl (a knife will do, makeshift) into a
  belt pouch, a quiver (5), a satchel or a waterskin (10).
- **Sinew:** a beast of some size with a hide gives sinew when butchered (one hank for a middling
  beast, two for a large, three for a huge), twisted into a bowstring; cord does too.
- **Bows and arrows** (Carpentry): arrows fletched from feathers and a stick or firewood (six, eight
  on a fine roll), now a recipe in the window (the inventory's "Make arrows" opens it); a pole
  shaped into a bow stave (10), strung into a short bow (10) or made into a hunting bow (20).
- **Cord and camp gear:** six lengths of cord laid into a rope, ten knotted into a fishing net (5);
  set lines of thread and a stick (Fishing); cloth torn into bandages, sewn into a blanket; a torch
  of a stick and bark or rag (Survival); splints of sticks and cloth (Medicine). The peg leg is
  carved in the window too (the inventory's entry opens it).
- **Charcoal and lime,** each at a fire, half a day: six armfuls of firewood burnt under earth into
  two baskets of charcoal, three on a fine roll (Survival, with a spade or shovel; a stick will
  do); a block of limestone or marble burnt with four armfuls into four bags of quicklime
  (Masonry). Charcoal waits for the forge; lime speeds the tanning.
- **New things:** leather, dressed fur, sinew, a bowstring, a bow stave, charcoal and quicklime.

Not yet: stone or iron arrowheads (the bows shoot one kind of arrow), the long bow (wants yew),
and snares of cord (the snares are wire).

## Mining for metals and gems (decided and built 14 December 2026)

**Decided** (the user, 14 December 2026): ore, coal and gems mined, with smelting and gem cutting
(the forge's making of things from bars comes later); a mine's metals by its realm's; gems as named
rough stones cut into gemstones of their kind; platinum added, rare and deep.

- **The realm's metals** (worker/markets.ts): each market carries the metals its realm's mountains
  yield (core lore/economy.ts, `metals`: copper, silver, gold, tin, gems); a mine's veins take those
  of the market about (`markets.here()`, within some 50 km).
- **What a vein is of** (game/field/mining.ts; alchemy.md, Stage A4c): in a mine, iron ore (4) and coal
  (3) always, alchemy's minerals besides (alum, sulphur, saltpetre, iron filings), and by the realm's
  metals copper ore (2.5, with copper green), tin ore (2), silver ore (1.5), gold ore (0.8), uncut
  gems (1; else 0.15); from three levels down quicksilver and cinnabar, from five down platinum ore
  (0.5) and diamonds among the gems. In a cave, alchemy's minerals with coal (1) and crystals (0.4);
  in the deep, its minerals, crystals (1), silver (0.6), gold (0.3), and five levels down platinum.
  The same vein the same each time. Told by its look to one with Mining 20 or Alchemy 30 ("a seam of
  black tinstone", "a vein of gold in white quartz"), and in the skill menu ("Work the vein of iron
  ore").
- **What a working gives:** lumps of ore one to three (one more from Mining 40, one more on a fine
  roll; a hammer or crowbar two thirds); coal twice that; silver, gold and platinum ore and uncut
  stones one (two on a fine roll). The rarer are 5 harder to work.
- **Gems** (actors/items/stuff.ts: stuffs of the kind `gem`): an uncut stone (`rough_gem`, "an
  uncut ruby") of diamond, ruby, sapphire, emerald, opal, topaz, garnet, amethyst or rock crystal;
  worth by its kind (diamond 4, ruby and sapphire 2.5, emerald 2.2, opal 1.5, topaz 1.2, garnet and
  amethyst 0.8, rock crystal 0.25). A mine's gems are of all but diamond (that deepest); a cave's and
  the deep's crystals mostly rock crystal and amethyst.
- **The deep's crystals** (the `crystal` tiles of its galleries): broken off with a pick in half an
  hour (Mining against 20) for an uncut stone (two on a fine roll), twice each, then rubble.
- **Items:** lumps of iron, copper, tin, silver, gold and platinum ore (2 kg; worth 2, 6, 12, 70, 150
  and 220; the smithy deals in them), lumps of coal (1 kg, worth 1; the smithy and the market), uncut
  stones (worth 25 by their kind), and a small bar of platinum (0.2 kg, worth 3000).
- **Smelting** (data/recipes/metal.json, "Smelting"; Smithing): at a smith's forge (a bench hired from
  a smith, founder, smelter, farrier, armourer or cutler), ore and coal or charcoal into the economy's
  bars: iron 5 lumps and 2 fuel (against 15, two hours); copper and tin 4 and 1 (20, an hour and a
  half); silver and gold 10 and 2 (35, Smithing 10 to know it); platinum 10 and 3 (50, Smithing 20) to
  a small bar of platinum. The bars are the trade goods the markets deal in.
- **Gem cutting** (the same, "Gem cutting"; Jewelsmith): at a jeweller's bench (hired from a
  jeweller, goldsmith, silversmith or lapidary), an uncut stone into a gemstone of its kind (against
  30, two hours), its quality the cutting's, a step better for a diamond, ruby, sapphire or emerald and
  a step worse for rock crystal: so a gemstone's quality, as an anchor of imbuing, follows its kind.
- **Since built:** the forge's making of things from bars (The forge, below). **Not yet:** jewellery set
  with the stones; the veins of a mine with no market within reach follow no realm (iron and coal,
  and gems seldom).
- **Tests:** `scripts/mining-test.ts`.

## The forge (built 14 December 2026)

The first of the forge's work (data/recipes/forge.json, "Forging"): iron only, at a smith's forge
(hired, or free to a member of the smiths' guild: factions.md, Stage F3), with its hammer. Metalwork
is done only at the forge, as decided.

- **Billets:** a bar of iron (10 kg) is cut into ten billets of a kilogram (`iron_billet`, worth 3,
  sold at the smithy; Smithing against 5, half an hour), the stock for everything else, so a knife
  does not take a whole bar. Each piece below takes its billets and coal or charcoal for the fire.
- **Tools** (Smithing): nails (two bundles to a billet, three on a fine roll; `nails`, a new item
  for building to come, worth 4, sold at the smithy, store and market), a knife, a hammer, a chisel,
  wedges, a sickle, a hoe, a spade, a shovel and a crowbar (against 10 to 15); shears and a drawknife
  (20, from Smithing 5); a pick and a saw (25 and 30, from 10).
- **Blades and heads** (Weaponsmith): a spearhead and a machete (20, from 5), a hatchet (20), an axe
  (25, from 10), a dagger (30, from 10), and a sword (45, three billets and three fuel, six hours; a
  taught recipe, level 20).
- **Armour** (Armorsmith): a helm and greaves (35, from 15; greaves strapped with a leather), and,
  taught, gauntlets (40, with a leather), a mail coif (35, eight hours) and a mail shirt (50, twelve
  billets and four fuel, forty hours of work, level 30).
- **Taught** recipes (level 20 and up) are learnt from a smithy's master or the smiths' hall (its
  journeymen only there), or worked out ten levels above, as the other crafts' are.
- **What is made** carries its maker and the quality of the roll, as everything made does; a master
  of the smiths' guild sells it for a tenth more in the guild's town. The smiths' hall asks for nails
  and farm tools of the wanderer's forging (`guild_nails`, `guild_farm_tools`), beside its iron bars.
- **Not yet:** steel, bronze (copper and tin) and the other metals forged; hafts and grips from the
  carpenter (the forge gives the whole tool for now); shields (wood and iron together); silvering;
  arrowheads and bolts; mending at the forge by the recipe's skill; the wanderer's own forge.
- **Tests:** `scripts/mining-test.ts` (the forge).

## Jewellery (built 14 December 2026)

Jewellery (data/recipes/jewellery.json, "Jewellery", with gem cutting; Jewelsmith at a jeweller's bench,
hired from a jeweller, goldsmith, silversmith or lapidary, or free to a member of the smiths' guild):

- **Metals and clay as stuffs** (actors/items/stuff.ts): iron, pewter (tin), copper, silver, gold
  and platinum, and clay. Each has two worths: a wire's, by its bar (a silver wire a hundredth of a
  bar of silver; gold ten times silver, platinum fifteen), and a jewel's against one of silver, the
  work in it counted (iron 0.15, pewter 0.2, copper 0.3, silver 1, gold 12, platinum 18; clay 0.1). A
  wooden or stone jewel is worth a sixth or so of its wood's or stone's worth. A bought piece, of no
  stuff told, is reckoned silver, as before ("a ring", 30; "a gold ring", 360; "an oak ring", 6).
- **Wire** (`wire`, "a silver wire"), the jeweller's stock: a bar of silver drawn into 100, a small
  bar of gold or of platinum into 20 (from Jewelsmith 5 and 15), a bar of copper or of tin into 100
  heavier, a billet of iron into 20 (against 10 to 35). A recipe's output may now name its stuff
  (`stuff`), so the bar's metal passes to the wire.
- **Chains** (`chain`, "a silver chain"): three wires (against 25, three hours), of any metal.
- **Pieces** of their wire's metal: a ring and earrings from one wire, a bracelet and a brooch from
  two, a torc (a new piece for the neck, twisted from four; from 5) and a circlet (four; from 15), a
  necklace from a chain and a wire for its clasp, an anklet from a chain, and a signet ring (two;
  taught, level 20).
- **Wood and clay:** six rings, three bangles or two strings of beads (with cord) carved from a
  block of wood (Carpentry, with a knife or a chisel, anywhere), of its wood; and rings, bangles and
  bead strings of clay (`clay`, a new item sold at markets and stores) modelled and fired in the embers
  (Artistry, by a fire).
- **Setting a gemstone** (`set_gem`, Jewelsmith against 30, an hour and a half; from 5): a cut
  gemstone set in a piece of metal jewellery chosen in the window, as decoration is (a recipe may now
  be a `setting`). The piece keeps its quality and becomes "a gold ring set with a ruby" (`Item.set`:
  the stone's kind and quality), worth its stone besides; one of a stack is set alone. A failure takes
  the stone out again; a fumble cracks it. Wood, clay and prayer beads take no stone, nor does a piece
  already set.
- **Imbuing:** a set stone anchors a spell in its own piece (as a gemstone of its quality; a crack
  takes the stone from it and leaves the piece), and no other; a named gemstone laid in a piece of
  jewellery as an anchor is set in it. A rune is cut only in metal jewellery.
- **Told together:** like things made at once are said together ("You get 6 oak rings").
- **Since built:** the rest, below (Jewellery, completed).
- **Tests:** `scripts/jewellery-test.ts`.

### Jewellery, completed (14 December 2026)

- **Jewellers' shops** (core towns/naming.ts; generator version 16): a jeweller's shop in each city,
  one to each fifteen thousand or so, in the rich quarter or by the plaza, and one in a town of five
  thousand or more; kept by a jeweller (of the smiths' guild where there is its hall). A jeweller,
  goldsmith, silversmith or lapidary met at work sells from their wares too (`game/economy/jewellers.ts`).
  Their wares of the day: silver and copper wire always, bronze, pewter and gold mostly, platinum
  seldom; silver chains, and gold now and then; two to four stones for setting (the mines' gems,
  amber, and in a port two more, of the sea's); and four to seven pieces of the common and precious
  metals, three in ten set with a stone. They buy jewellery, stones cut and uncut, wire and chains,
  and bars of silver, gold and platinum. A thing bought keeps its stuff and its stones.
- **Engraving** (`engrave`, Artistry against 25, two hours, at a jeweller's bench): decoration in
  metal, on a piece of metal jewellery or a smith's weapon or armour, chosen in the window as carving
  is; "a finely engraved sword", worth as much more as carving (a half, or double for fine work).
  A recipe may now be `engrave` beside `decorate`; decoration is told as carving on wood, stone or
  clay and as engraving otherwise.
- **Several stones** (`rules/crafting.ts`, `STONES`): a ring, a signet ring, a necklace or an
  amulet one; earrings, an anklet or a torc two; a bracelet or a brooch three; a circlet five. Each
  more is set as the first was, of the same kind ("a silver bracelet set with three garnets"); the
  piece keeps the least quality of its stones, and is worth each. A necklace's one stone is its
  pendant ("a gold necklace with a ruby pendant"). A crack in imbuing takes one stone of several.
- **Stones named** for their kind: "a ruby", "3 rubies", "a pearl", "a piece of amber".
- **Bronze** (`alloy_bronze`, Smithing against 20 at a forge, three hours): four bars of copper and
  one of tin, with fuel, cast into five bars of bronze (`bronze_bar`, 5 kg, worth 50, sold at the
  smithy); drawn into bronze wire as copper is (a jewel of it worth 0.35 of one of silver).
- **Amber** (`polish_amber`, Jewelsmith against 10, an hour): alchemy's raw amber (`min:amber`, from
  the alchemists and the mines) polished into a stone to set (worth 0.6 of a common gem). A recipe's
  input may now name an ingredient of alchemy (`ing`).
- **Pearls and coral** (worth 1.6 and 0.5): stones only bought, from the jewellers of the ports, until
  the wanderer can gather shellfish and dive (no mechanic for it yet, nor beds of oysters on the map).
- **The smiths' hall** asks for rings of silver or gold, none poor, of the wanderer's making
  (`guild_rings`); work now asks for a piece by its metal (`questKey`: "ring|gold"; a bought piece is
  silver).
- **Pearls and coral** (from play, 17 December 2026; game/field/diving.ts): shellfish beds lie on one
  shallow water tile in twenty-five (the same always), felt about for by wading at the bed's edge
  (half an hour, Survival against 20: two to five shellfish, two more on a fine roll, a new
  provision eaten raw), and picked bare for a week; one in twenty-five of the sea's oysters holds a
  pearl, one in sixty of fresh water's mussels. Swimming in deep water, a dive (a quarter of an hour,
  tiring) for the oysters of a deeper bed (Swimming against 35: three to eight, a pearl in twelve)
  or, in a warm sea (its coldest month 18 °C or more), for red coral (Swimming against 50: a branch,
  two on a fine roll). A failed dive leaves the diver gasping, a fumble choking (water in the lungs).
  Tests: `smalls-test.ts`.
- **Not yet:** stones of several kinds in one piece; engraving words or arms (a seal's device). (Bronze tools and arms: Bronze, below.)
- **Tests:** `scripts/jewellery-test.ts` (the later sections).

## Bronze (built 14 December 2026; since folded into The metals, below)

Bronze cast in moulds at a forge (data/recipes/forge.json, "Bronze casting"; the forge's hammer):

- **Billets:** a bar of bronze (from the alloy: Jewellery, completed) cut into five billets of a
  kilogram (`bronze_billet`, worth 10, sold at the smithy; Smithing against 5).
- **Tools** (Smithing): two knives, two sickles or two pairs of shears to a billet, a chisel, and a
  saw (from 5); **blades** (Weaponsmith): two spearheads or two daggers to a billet (daggers from 5),
  a hatchet, an axe (two billets; from 5), and a sword (three billets, five hours, from 15: not taught,
  as an iron one is); **plate** (Armorsmith): a helm and greaves (three billets, greaves with a leather;
  from 10). Each one cast is "a bronze sword", of the stuff bronze, by the output's stuff.
- **Softer than iron** (actors/items/stuff.ts, `arms`): a bronze weapon's blows are 0.85 of an iron
  one's (rules/combat.ts, `armsOf`), and bronze armour turns 0.85 as much (`armourOn`); worth 0.9 of
  iron (`ware`). A metal's tools and arms are reckoned by `ware`, its wire by its bar (`worth`), its
  jewels by `jewel`. So bronze serves where there is copper and tin but no iron, or no smith for it.
- **Fixed on the way:** a knife's plural ("knives").
- **Not yet:** bronze fittings for a spear's staff (a spear fitted with a bronze head is named for its
  staff, and strikes as iron); shields; shops selling bronze; other metals' arms (copper).
- **Tests:** `scripts/mining-test.ts` (bronze).

## The metals (built 15 December 2026)

The smithing section completed: six metals for tools, arms and armour, weakest first tin, copper,
bronze, iron, steel and mithril; new armour and shields; every piece made of any of them.

- **Billets of any metal** (`billet`, with its metal as its stuff, worth the metal's price: tin 15,
  copper 8, bronze 10, iron 3, steel 12, mithril 1500): a bar of iron cut into ten, a bar of tin,
  copper, bronze or steel into five, a bar of mithril into one (from Smithing 30). (The iron and
  bronze billets of before are this one item now.)
- **Steel** (`make_steel`, Smithing against 35, from 15, eight hours): a bar of iron packed in four
  baskets of charcoal and kept in the fire, into two bars of steel (`steel_bar`, 5 kg, worth 60).
- **Mithril** (`mithril_ore`, 2 kg, worth 200): the deepest metal, in the veins of the deepest mines
  and of the deep five levels down and more (with platinum: a fifth as often), a precious yield;
  smelted by a master (`smelt_mithril`, six lumps and four fuel, against 55, from 40, six hours) to a
  bar of mithril (`mithril_bar`, 1 kg, worth 1500). Treasured by elves and dwarves: sold where most of
  the townsfolk are of those kinds for half again.
- **One recipe for each piece** (data/recipes/forge.json), of whatever metal its billets are; the
  piece is named for it ("a steel breastplate"). Tools (Smithing): nails, a knife, a hammer, a chisel,
  wedges, shears, a sickle, a drawknife, a hoe, a spade, a shovel, a crowbar, a pick, a saw. Arms
  (Weaponsmith): a spearhead, a machete, a hatchet, an axe, a dagger, a mace, a war hammer (new), a
  sword, a halberd (new; with a pole; taught). Armour (Armorsmith): a helm, a great helm (new, head and
  face; taught), a mail coif (new, now what the coif recipe makes; taught), vambraces (new, the arms),
  gauntlets, greaves, sabatons (new, the feet), a chain shirt (new, the torso, a short shirt of mail;
  taught), a mail shirt, a scale shirt (new, torso and arms, plates on two leathers; taught), a
  breastplate (new, the torso; taught) and a plate harness (new, torso, arms and legs, 22 kg, months
  of work; from 40, taught).
- **Shields:** a buckler (new, all metal), and round, heater, kite (new) and tower (new) shields
  faced with metal (Armorsmith, boards and billets), or of wood (Carpentry, anywhere: boards, a
  leather and nails, of the boards' wood), and a wicker shield (new; six sticks and two cords, with a
  knife or a hatchet).
- **What a metal does** (actors/items/stuff.ts): its blows, a shield's blocking and the armour's
  turning (tin 0.5, copper 0.65, bronze 0.85, iron 1, steel 1.15, mithril 1.35: a sword's cut 4 to
  10.8); its wear (tin three times iron's, copper twice, bronze 1.4, steel 0.6, mithril a quarter);
  its worth (the work: tin 0.5 to mithril 5 times iron's; and the metal in it, a billet's price for
  each kilogram of iron it would weigh); the work's ease (tin +15, copper +10, bronze +5, steel -10,
  mithril -25 on the chance) and who may work it (steel from Smithing 20, mithril only by a master,
  50); and mithril's lightness (half the weight). A thing bought of no metal told is iron.
- **Wear in a fight** (rules/combat.ts): a blow landed wears the weapon (a quarter of a point of its
  condition, by its metal), a parry the weapon, a block the shield (0.4), and a blow taken the armour
  over the part struck (0.4); a weapon's blows and a shield's blocking fall with its condition to six
  tenths when ruined, as armour's turning already did. A smith mends them.
- **Fixed on the way:** "You make an iron knife" (the article); the coif recipe made a padded coif.
- **Tests:** `scripts/mining-test.ts` (the forge and the metals).

### The metals, completed (15 December 2026)

- **Steel and mithril jewellery:** a billet of steel drawn into twenty steel wires (Jewelsmith
  against 25, from 10), a billet of mithril into twenty mithril wires (against 45, from 30; a master
  jeweller only, Jewelsmith 50, as a master smith works it). A mithril wire is worth a twentieth of its
  billet (75); a mithril jewel 25 times one of silver ("a mithril ring", 750, above platinum's 540),
  and takes a stone. The iron wire is drawn from a billet of iron only.
- **Mithril from the dwarves** (`game/economy/mithril.ts`), the one way to buy it: a dwarven smith met at
  work (a smith, armourer or founder of the dwarves, talked to) may keep a little: one in four of
  them, always the same ones. They show it only to one they count a close friend (their regard 60),
  or a good friend (40) whose standing with the town is 40 or more; to anyone else they glance at an
  iron-bound chest and say nothing (a line in the shop). What they part with: a billet of mithril
  half the days, and one day in seven or so a finished piece (a ring, a dagger, a mail coif, a helm, a
  chain shirt, a sword or an axe; fine or a master's work), at half again over its worth.
- **Arrowheads and bolts:** forty arrowheads (`arrowheads`, worth half a copper, stack of a hundred;
  sold at the smithy) made from a billet of any metal (Weaponsmith against 15, an hour and a half;
  fifty on a fine roll); arrows fletched with six heads (Carpentry, as before, now with metal heads),
  and ten crossbow bolts from ten heads and a stick (Carpentry against 20). Both are of the heads'
  metal ("steel arrows"), and a metal head strikes harder (rules/ranged.ts, `headFactor`: 0.85 + 0.3 x
  the metal's strength: tin no better than a fire-hardened point, iron 1.15, mithril 1.255); arrows
  and bolts of no metal told strike as before.
- **The townsfolk's arms worn:** a person's armour struck by the wanderer wears as the wanderer's does
  (by its metal), and their weapon when it lands on the wanderer or is turned. (Their brawls among
  themselves are with fists.)
- **The metal in a thing** is now reckoned by its weight (a billet's price to the kilogram), not by
  whole billets, so that small things (arrowheads) are not dear for it.
- **Spears and halberds named by wood and metal** (an output's `haft`): the thing is of its head's
  metal (which strikes as that metal does) and keeps its staff's or pole's wood as its haft (`Item.haft`):
  "a steel-headed ash spear", "a mithril-headed ash halberd"; a bought head, of no metal told, is
  unsaid ("an oak spear", iron).
- **The merchants of the dwarves' halls** (`game/economy/hall-trade.ts`; a delve's or a grey dwarf hold's
  people, worker/delve.ts): an **ironmonger** in the market hall (billets of iron, steel and bronze,
  nails, arrowheads, coal, and tools and arms of iron and steel; buys metal, ore and metalwork), a **gem
  merchant** in the market hall or a great hall (cut and uncut stones, bars of silver and gold, and
  pieces of the precious metals; buys as a jeweller does), and a **hall trader** in the great halls (the
  deep's own goods, and a little of the halls' best: steel billets, fine stones, a fine piece of steel;
  buys good metalwork and jewellery). Met at work and talked to, each sells from their own wares; each,
  a dwarf, may be one of the few who keep mithril, as a smith may.
- **Elves** (from play, 17 December 2026; game/economy/mithril.ts `elvenKeeper`): an elven smith, jeweller,
  armourer, merchant or trader may keep mithril (one in five of them), shown on the same terms as a
  dwarf's; they part more often with a finished piece (a ring, circlet, necklace, bracelet, brooch,
  dagger, sword or shirt of mail, fine or masterwork) than a billet.
- **Tests:** `scripts/jewellery-test.ts`, `scripts/mining-test.ts` and `scripts/guilds-test.ts` (the
  later sections).

## Hauling (built 22 December 2026)

Decided on 11 December (logs dragged by one strong enough) and built from play: `rules/hauling.ts`,
`game/field/hauling.ts`; test `hauling-test.ts`.

- **Taking hold:** anything loose on the ground of 15 kg or more, from the skill menu on it.
- **How much can be moved:** body weight times (0.5 + 0.08 for each point of Strength), and up to a
  quarter more for Athletics. At 70 kg and Strength 10 that is about 91 kg on grass, where one can lift
  some 45.
  - A rope adds a quarter. Each one following the wanderer or hired, close by, adds three quarters of
    the wanderer's own. A mule beside, with a rope, adds 200 kg.
  - Ice and snow make it easier (1.4), roads and floors a little (1.1); mud, marsh and rock harder (0.7).
- **The try of Strength:** up to half of that comes with no trouble. Past it the chance falls, to none
  at a quarter over the whole. A failure costs a minute, and at worst strains the back.
- **Moving it:** walk, and it is pulled behind; walk into it, and it is pushed ahead. Walking is about
  twice as slow at half of what one can move, and over three times at the whole.
- **Letting go:** from the skill menu; at the site of a building being built; where it bogs down; or
  when it is left behind.
- **In the inventory,** a thing too heavy to lift is no longer shifted from tile to tile by hand; it can
  still be loaded onto a handcart or a mule.
- **What stands on the map** is moved the same way: furniture, barrels and crates (with what they hold)
  and boulders. Barrels and boulders roll, and are felt at 0.4 and 0.35 of their weight (a boulder is 260 kg).
  - Walked at while held, it is shoved ahead if there is open ground behind it. It goes through an
    open door, and is never left standing in one.
  - Not moved: what is another's (in a town or a lived-in house), a locked chest, a table or bed of
    more than one tile, and what is fixed (hearths, altars, anvils).
- **The sledge** (Carpentry: 2 poles, 3 planks, 2 cords; about 4 hours) joins the wanderer's train as a
  handcart does: 350 kg and 550 litres. It slows walking by 1.6 on bare ground and 1.1 on snow or ice
  (1.3 on the road), and half as much with a mule along.
- **Loading:** a log too heavy to lift is rolled onto a sledge or handcart beside, by the same try of
  Strength; the whole load is set down again at one stroke.

## Open questions

- Whether a guild must admit the wanderer before its benches are free to use, or a fee always does.
- How long a bench can be rented, and whether work left at one is kept there.
- How much a decorated thing is worth over a plain one, by the Artistry roll.
