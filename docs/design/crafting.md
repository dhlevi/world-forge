# Crafting: making things from things

Turning what the wanderer gathers, fells, quarries and buys into goods: chains of work in which
each step takes things, a skill, tools, a place and time, and gives other things. Read it with
[fieldcraft.md](fieldcraft.md) (felling, gathering, the skill menu), [economy.md](economy.md)
(goods, prices and the workshops of the towns), [skills.md](skills.md) and
[characters.md](characters.md) (items, quality, carrying).

**Status: decided in outline (11 December 2026); numbers proposed, to tune in play.** The systems to come after it, in the order
decided on 11 December 2026: crafting, magic, alchemy, religion, then weather and the world's
interactions (fire spreading, floods, mining, damming) as a step of their own. Each is designed
first, reviewed, then built and synced on its own.

## What exists

- **Felling** a tree (Survival, with an axe or hatchet) gives poles and firewood or sticks;
  **stakes** are cut from a pole (`game/woodcraft.ts`, `world/woodcraft.ts`).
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

- **The crafting window** (a new key, K, and a button in the inventory): every recipe the wanderer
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
6. **The key** is K for the crafting window (to adjust if needed).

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

## Open questions

- Whether a guild must admit the wanderer before its benches are free to use, or a fee always does.
- How long a bench can be rented, and whether work left at one is kept there.
- How much a decorated thing is worth over a plain one, by the Artistry roll.
