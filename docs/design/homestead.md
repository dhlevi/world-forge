# Homesteading: a home of one's own in the wild

The user's design (21 December 2026), after UnReal World's cabins: hides tanned into furs and
leather; the tools of the work; a cabin, a stone hut or a mud-brick hut planned, the materials
brought and the work done; fields, gardens and animals; the works of a household (an oven, a kiln,
a dairy, brewing); and the homestead in the world: taxes, visitors, and neighbours who come to
settle, the first steps of a settlement.

## The user's list (21 December 2026)

- **Hideworking:** tanning hides needs bark or animal fat, a knife, water, and a tanning or drying
  rack. A hide becomes a fur or leather, then is used in other recipes.
- **Wilderness homesteading:**
  - **Building:** fell trees into logs for a cabin; carve boulders into stones for a stone hut;
    collect mud and reeds for adobe bricks for a hut.
  - **Planning:** plan the cabin or home, bring the materials to it, and spend the construction
    time. Proper tools reduce the time, and companions or helpers reduce the effort.
- **Tools and furniture:** recipes for hoes, shovels, hammers, saws, chisels, picks and the other
  tools needed; basic furniture (wooden, stone, clay, brick).
- **Fire and stone:**
  - Stone crafted into millstones for grinding flour.
  - A basic clay oven for hardened bricks, and from those, furnaces able to smelt (metalworking at
    home).
- **Fields and gardens:**
  - Till the soil and plant crops. Seeds for basic crops (wheat, oats, barley and others) and for
    vegetables (cabbages, beets and others).
  - The crops of the new and old worlds are found in another world only where trading colonies are
    established.
  - Spice plants for cooking and trade; plants for alchemy in garden beds.
- **Animals:**
  - Fences, and animal husbandry: goats, sheep, cows, chickens and ducks; shearing, making wool.
  - Beekeeping.
- **The household's works:** equipment for advanced cooking and resources: dairy work, incubating
  eggs, brewing beer, a winery, wool, cotton, syrup taps and the like.
- **The homestead in the world:**
  - **Taxes:** a homestead near a city, once its whereabouts are well known, may be required to pay
    taxes to the local government. Refusing is illegal; one may also try to talk one's way out of
    it.
  - **Visitors** may stumble upon it, depending on how remote it is.
  - **Neighbours:** in time it may draw others to settle nearby: the first steps of a settlement,
    and settlement management.

## What exists to build on

- **Skills:** Agriculture, Animal handling, Hideworking, Carpentry, Masonry, Survival
  (`actors/data/skills.ts`).
- **Crafting engine and recipes** (crafting.md):
  - The wood chain: logs felled and hauled, planks and boards, the carpenter's bench.
  - The stone chain: boulders broken, dressed and carved stone, the mason's banker.
  - Fibre, thread and cloth, with shearing and wool.
  - Hides: tanning with bark (or lime), pelts dressed into fur, leather goods.
  - The forge: metals and the smith's work.
- **Items:** hoe, shovel, spade, sickle, saw, hammer, chisel, pick, clay, clay pot, flour and
  cheese exist, bought rather than made. Fur is made but used in nothing yet.
- **Map objects:**
  - Building and furniture: crops, fence, stake fence, brush fence, oven, furnace, kiln, hearth,
    millstone, drying rack, workbench, sawbench, bed, table, chair, bench, chest, barrel and doors.
  - Built by the wanderer: earth and rock walls (magic), and the camp's windbreak and lean-to.
- **Persistence:** changes to objects on the map are kept in the save (`game/map.ts`,
  `exportChanges`), so felled trees stay felled. Camps stand while away and fall into ruin after a
  month unvisited (fieldcraft.md, Stage 5).
- **Livestock:** cattle, sheep and goats as species of the tame kind.
- **Crops by people:** cultures name their foods and goods (`goods.maize`, rice and tea, cacao:
  core `names/bundle.ts`). Realms may be colonies ruled from overseas (core `lore/realm.ts`), the
  hook for crops crossing between the worlds.
- **The law and the realm:** crimes, the watch, fines and courts (justice.md).
- **Shelter:** survival.md already foresaw "a sod or log hut (days of work, the start of a
  homestead)".

## Stages (proposed)

1. **H1, hides.**
   - **Tanning on a frame** (the drying rack, set up at a camp or a homestead), beside water, with a
     knife. Either bark or animal fat (fat comes from butchering) is the tanning stuff; the work
     takes days on the frame.
   - **Leather or fur:** a hide is tanned as leather (the hair scraped off) or as a fur (the hair
     kept: a bear's, a wolf's, a deer's winter coat).
   - **Fur used:** a fur cloak, hat, mittens and fur-lined boots, a fur blanket or bedroll, warmth
     by the cold rules. Leather shoes and a jerkin added.
2. **H2, tools and the claim.**
   - **Recipes for the tools:** wooden spade and shovel, hoe, stone and iron hammers, saw, chisels,
     picks and axes, with the heads from the forge.
   - **Staking a homestead:** a place in the wild, not within a town's bounds.
   - **Planning a building** on the map (a footprint: walls, a door, a hearth), the materials
     brought to the site, and the work done in hours. The right tools make it shorter; helpers
     (companions, hired hands) share the work.
3. **H3, building.**
   - **Kinds:** a log cabin (logs notched; Carpentry), a stone hut (dressed stone; Masonry), and a
     mud-brick hut (mud and reeds or straw moulded and sun-dried into bricks; Masonry).
   - **Rules:** doors, a roof, and a hearth. Indoor warmth by survival.md's rules, a bed's sleep,
     and things kept safe inside.
   - **Furniture** made in wood, stone or clay.
4. **H4, fields and gardens.**
   - **Fields:** ground cleared and tilled with a hoe or spade; seeds sown in season, grown by the
     weather and the soil, weeded, harvested with a sickle, threshed.
   - **Grain to bread:** a quern or millstone for flour, and bread at the oven.
   - **Crops:**
     - **Grains:** wheat, oats, barley and rye.
     - **Vegetables:** cabbages, beets, turnips, onions, peas and beans.
     - **Gardens:** spice plants, and alchemy's plants in garden beds.
   - **The other world's crops:** maize, potatoes, squash and chillies are the new world's crops,
     bought only where the realm is a colony of, or trades with, the land they come from.
5. **H5, animals.**
   - **Keeping them:** fences and pens; goats, sheep, cows, chickens and ducks bought and kept, fed
     and watered, bred.
   - **What they give:** milk, eggs, wool (shearing), meat. Eggs can be incubated.
   - **Beekeeping:** a skep or hive, honey and wax.
6. **H6, the household's works.**
   - **Fire:** a clay oven; a kiln for fired bricks and pots; a furnace of fired brick for smelting
     at home (the forge's work at one's own hearth).
   - **Food and drink:** dairy (butter, cheese), brewing ale, a winery, syrup taps.
   - **Fibre:** spinning wool and cotton (the fibre chain).
7. **H7, the homestead in the world.**
   - **Known:** a homestead becomes known as people pass. Visitors come by, more often the nearer
     the roads and towns: travellers, traders, beggars, bandits, a tax-collector.
   - **Taxes:** once it is known and near a city, the realm's collector comes. Pay; refuse (a crime,
     and the realm's men in time); or talk your way out of it (Persuasion, a bribe).
   - **Neighbours:** in time, settlers build nearby: a hamlet, the start of a settlement and its
     management.
   - **Others' homesteads** (from play, 22 December 2026): built as the wanderer's are, of the same cabins
     and huts, works, fences, fields and beasts, from a farmstead template the worker lays; the
     neighbours' as they settle, and some already standing in the wild, to be come upon.

## Decided (21 December 2026)

- **Order:** H1 (hides) first, then H2 (tools and the claim), then the rest in order.
- **Building:** plan, haul, build. A footprint is laid out on the map, the materials are hauled to
  the site, then the work goes on for hours or days, as in UnReal World.
- **Crops:** true seasons. Sow in spring, harvest in late summer or autumn; a winter grain is sown in
  autumn; one or two harvests a year.
- **Neighbours:** hamlets, but only near settled lands. A remote homestead stays secluded unless the
  wanderer brings people to settle there themselves (by notices in the towns, or the like). Full
  settlement management is not planned for now.

## Stage H1, as built (21 December 2026)

- **Code and test:** recipes in `apps/game/src/data/recipes/hides.json`; new items (fat, a hide in the
  tan, a fur in the tan, a fur hat, a fur blanket); the frame in `game/field/preserving.ts`
  (`frame`, `TAN_H`); fat in `world/hunting.ts` (`butcher`). Test: `apps/game/scripts/hides-test.ts`.
- **Fat:** butchering a beast gives fat: 1 lump for a medium beast, 2 for a large, 4 for a huge, and
  one more on a fine job. A monster or a fumbled butchering gives none.
- **Tanning,** beside water (or a full waterskin) with a knife (Hideworking):
  - **For leather,** the hair scraped off, with 3 strips of bark or 2 lumps of fat (3 hours), or with
    lime and 2 strips of bark (2 hours, easier, from Hideworking 10). It gives a hide in the tan for
    each 1.5 kg of hide.
  - **As fur,** the hair kept, from a hide or a pelt, with 3 strips of bark or 2 lumps of fat
    (3 hours, harder). It gives a fur in the tan for each 3 kg of skin.
  - **A small pelt** is still dressed with salt alone into a fur at once, with no frame. Bark no
    longer does for that.
- **The frame:**
  - Hides and furs in the tan are stretched on a frame (the drying rack) at a camp: "Stretch the
    hides and furs in the tan on a frame here" (Hideworking, 45 minutes, sticks or the camp's
    wood).
  - They cure in dry weather: 40 hours for leather, 48 for a fur. Rain stops the curing but does not
    spoil it.
  - A fine job is quicker. A fumble tears them, so they come out poor.
  - They lie at the camp, as racked meat does.
- **Goods** (Hideworking, with an awl or a makeshift knife):
  - From leather: sandals (with cord), shoes, gloves (5), boots (10) and a leather jerkin (20).
  - From fur: fur mittens, a fur hat, a fur blanket (5) and a fur cloak (15).
  - What one makes to wear is cut to one's own body, near enough. This holds for all crafted
    clothes and armour, the forge's included.
- **Furs as bedding:** a fur blanket is the best bedding carried (sleep 0.85, against a wool
  blanket's 0.8), and makes a bed at camp as a blanket does.
- **Changed:** tanning no longer gives leather at once (`crafting-test.ts` updated).

## Stage H2, as built (21 December 2026)

- **Code and test:** `apps/game/src/game/home/homestead.ts` (`PlaySession.homesteads`, saved in its own
  section, `homestead`); numbers in `rules/homestead.ts`. Test: `apps/game/scripts/homestead-test.ts`.
- **Tools** (new items and recipes):
  - **Knapping (Survival):** a stone hammer (a stone, a stick, cord or sinew) and a stone axe (two
    stones, a stick, cord or sinew; from 5).
  - **Carpentry:** a wooden spade (a plank or a block) and a wooden hoe (a pole).
  - **Hideworking:** an awl of antler.
  - **The forge:** an adze (10), an auger (15) and a scythe (15), of any metal.
  - **The stone hammer** does for a hammer, makeshift, wherever a recipe wants one, the forge's
    included, so the first iron hammer can be made with it. It also breaks boulders and outcrops,
    slowly.
  - **The stone axe** fells trees at 2.5 times the time.
  - **The wooden spade** digs as a spade does.
- **Staking a homestead** (the skill menu, on the wanderer's own tile):
  - **Where:** in the wild, on the surface, out of any town's bounds, and 1.5 km from another of the
    wanderer's.
  - **Its ground:** 24 tiles about its heart.
  - **What it gives:** a drying rack or a tanning frame may be put up there as at a camp, and it is
    marked on the travel map (as a camp is, for now), with what is built and when last visited, and
    gone to as a camp is.
- **Planning** (the skill menu, on its ground): "Plan a log cabin here, 5 by 5, the door toward you".
  - **The footprint** is laid out about the tile chosen, its door on the side facing the wanderer. It
    must be on the homestead's ground, dry and open, and not on another building. Trees must be
    felled first; stumps, bushes, ferns and stones are cleared as it is laid out (20 minutes, and 10
    more for each).
  - **The ground** is marked bare earth.
- **Hauling:** materials count when they lie on the footprint or the ring of tiles about it (heavy ones may be
  dragged there: crafting.md, Hauling). A log
  cabin wants 12 logs for the walls, then 6 poles and 12 strips of bark for the roof. Logs are felled
  and carried in both arms. "Look over the plan" tells what is used, what is at the site and what is
  wanted.
- **Building:** "Work on the log cabin" goes on for up to 4 hours at a time, with a Carpentry check
  (DC 25) each time.
  - **The tools:** an axe, a hatchet (1.3 times as long) or a stone axe (1.8) does the work. An adze
    (0.85), an auger (0.9) and a saw (0.9) each speed it.
  - **Pace:** 60 hours alone with an axe at middling skill, from 0.7 times as fast with no skill to
    1.5 at a hundred. Each helper (one following the wanderer, nearby) adds 0.75 again, up to three.
  - **The check:** a fine job goes a fifth faster; a failure loses two fifths of the time; a fumble
    loses more, and bruises an arm.
  - **The walls** rise length by length round from the doorway as the logs are used. The doorway is
    left open, and one standing where a wall goes steps inside.
  - **Materials short:** the work stops where they run out, and says what to bring.
  - **Finished:** the door is hung, an earth floor laid inside (under cover: the indoor rules) and a
    shingle roof put on. The roof is put back whenever the map is loaded.
- **Not yet (H3):** stone huts and mud-brick huts, other sizes, furniture, a hearth inside, and hired
  hands.

## Stage H3, as built (21 December 2026)

- **Code and tests:** kinds and numbers in `apps/game/src/rules/homestead.ts` (`BUILDINGS`, `PIECES`,
  `HAND_TRADES`); building in `game/home/homestead.ts`; furniture and hearths in `game/home/home-pieces.ts`;
  hired hands in `game/home/hands.ts`; mud, reeds and bricks in `game/field/earthwork.ts`; the window in
  `screens/homestead.ts`. All saved in the `homestead` section. Test: `apps/game/scripts/homehouse-test.ts`.
- **Mud, reeds and bricks:**
  - **Mud** is dug from mud, marsh, or soft ground at the water's edge: half an hour for 10 lumps with
    a spade, 5 by hand. 35 times in 100 it brings 1 to 3 lumps of clay.
  - **Reeds and dry grass** are cut from reed beds (3 bundles) and tall grass (2), one more with a
    blade. They do not grow back.
  - **Mud bricks** are a recipe (Masonry): 4 mud and a bundle make 6 wet bricks, 8 on a fine job. Laid
    out in the open they dry in 48 hours of dry weather; rain only holds them back.
- **Buildings,** chosen in a window ("Plan a building here"), each in three sizes: small (4 by 4),
  middling (5 by 5) and large (7 by 5). Materials and hours go by the length of the walls (about 0.73,
  1 and 1.27). At the middling size:

  | Kind | Skill (DC) | Hours | Walls | Roof | Tools |
  |---|---|---|---|---|---|
  | Log cabin | Carpentry (25) | 60 | 12 logs | 6 poles, 12 bark | as in H2 |
  | Stone hut | Masonry (30) | 90 | 20 blocks, 10 mud | 6 poles, 12 reeds or dry grass | hammer, pick (1.3) or stone hammer (1.5); a chisel and wedges speed it |
  | Mud-brick hut | Masonry (15) | 45 | 60 bricks, 10 mud | 6 poles, 12 reeds or dry grass | shovel, spade, wooden spade (1.1) or bare hands (1.4) |

- **Furniture** ("Make something for the house here", on a bare floor tile of a house built), of what
  is carried, lies in the house or lies close by: a bed, a mud-brick sleeping bench, a stool, a chair,
  a bench, a table, a shelf, a chest, a stone table and a stone bench.
  - A poor job takes half as long again; a fumble spoils a third of the first material.
  - The doorway is kept clear. A piece can be broken up for half its materials.
  - Beds are slept in; chests (120 litres) and shelves (40) hold things.
- **Benches of one's own:** a workbench (carpentry) and a mason's banker (masonry). Beside one, the
  recipes it helps go easier and quicker, as at a hired bench, but one's own tools are needed.
- **The hearth,** of 24 stones, or of 12 mud bricks and 2 mud. It is laid with firewood (3 hours an
  armful, 5 armfuls at most; blocks of wood if there is no firewood) and lit with a flint. It cooks,
  and it warms the whole house.
- **Warmth:** with no fire a house keeps out part of the cold or heat, against a mild 12 degrees: logs
  0.4, stone 0.35, mud brick 0.5. A lit hearth brings it most of the way to 20.
- **Hired hands** (in talk, in a settlement, once a homestead is staked within 60 km): labourers and the
  like (12 copper a day), carpenters and masons (18), by the town's wages; for 3, 7 or 14 days, paid at
  once; three at most.
  - They follow the wanderer, on the travel map too, and add 0.75 each to the work, or 1.1 at their
    own craft.
  - Told to stay, they work 8 hours a day by themselves, near or far, on the first building not done
    there, as far as the materials at its site go. What they did is told on coming back.
  - They can be paid to stay on, or sent home. While hired they are gone from their town.
- **Fixed from H2:** a roof that fell in a fire no longer comes back by itself.
- **Not yet:** board floors, windows, doors that lock, hands that
  fell trees, and what a hired hand eats.
- **Added 22 December 2026:** hands told to stay first fetch to the site what it still wants of what lies
  loose on the homestead (120 kg an hour each), leaving what is in houses, drying or another's.
- **Fixed 22 December 2026:** a chest made for one's own house could turn out to be locked.

## Stage H4, as built (22 December 2026)

`actors/data/crops.ts` (the crops, their items and threshing), `rules/farming.ts`, `game/field/farming.ts`,
`data/recipes/cooking.json`; test `farming-test.ts`. Numbers are proposed, to tune in play.

- **Breaking ground,** on the homestead's own ground, three paces by three from the skill menu, with a hoe
  or a spade: a field (about 8 minutes a pace), or garden beds (half as long again, and a fifth better).
  Spices and herbs grow only in beds. Soil goes by the ground: volcanic earth and lush grass best, sand
  hardly at all. Not where trees or stumps stand, beside a building, or in frozen ground.
- **The crops** (one seed to a pace):
  - **Grains:** wheat, rye, barley, oats, millet; the grain is its own seed.
  - **Vegetables:** cabbage, beet, turnip, carrot, onion, leek, garlic, peas, broad beans.
  - **Spices:** mustard, coriander, cumin, caraway, saffron, pepper (hot countries only).
  - **The New World's:** maize, potatoes, squash, kidney beans, tomatoes, chillies.
  - **Herbs of alchemy:** a fresh handful is planted in a bed. Herbs, shrubs, vines and grasses take;
    trees, fungi and water plants do not. They grow again after cutting.
- **True seasons** come of the climate, not of fixed dates. A crop grows by each day's warmth and light
  between its own limits, and the menu says when it should be ripe or why it is no use to sow it (too
  cold yet, too late, never here).
  - In a country like England, April wheat is ripe in August, and October wheat in June.
  - In a Mediterranean one, spring wheat withers in the drought, and grain is sown in autumn.
  - In the tropics anything not needing cold is sown at any time.
- **Each day's own weather there** passes over the fields, near or far. Dry ground stops growth and in
  the end kills; frost kills the tender; weeds come up and can cost half the crop. Weeding is quicker
  with a hoe; watering needs a bucket (or a pot, waterskin or jug) and water within 30 paces.
- **Reaping:** scythe, sickle, knife or bare hands for grain; the rest is lifted. Left a month past ripe, it
  starts to go. Nine paces of well-kept wheat give some 15 to 20 sheaves. Vegetables and spices give
  their seed back.
- **The ground tires:** each crop takes a tenth, peas and beans put 0.08 back, a fallow year 0.25. The same
  crop twice running bears a fifth less.
- **Sheaf to loaf:** 4 sheaves thresh to 8 measures of grain and 2 of straw (a flail); 2 measures grind to
  a pouch of flour at a hand quern (a mortar, badly); flour, porridge and pottage are cooked at a fire.
  Two dressed millstones make a mill for one's own house, which is quicker.
- **Seed is sold in the markets,** as are the vegetables. Each world has its own. The other's are sold only
  once there are colonies: in the colonies and the towns trading with them, and in the ports and
  cities of the Old World.
- **Hired hands** with nothing to build hoe the weeds and bring in what is ripe (not the herbs).
- **Plant Growth** cast on one's own crops brings them on by a third.
- **Not yet:** rice. (Orchards: H8, below.)

## Stage H5, as built (22 December 2026)

`actors/data/livestock.ts` (the kinds and their items), `rules/husbandry.ts`, `game/home/livestock.ts`,
`game/home/home-works.ts` (mangers, troughs, henhouses, hives), `game/field/stockcraft.ts` (the work, fences and hay);
test `livestock-test.ts`. Numbers are proposed, to tune in play.

- **Fences:** mark a post, then run the fence to another tile, straight or round one corner (30 paces at
  most; 12 minutes a pace), and on from there. A pole does two paces; with an axe a log splits into four
  poles. Trees and walls in the line are made part of it. A gate takes 2 poles or planks.
- **Pens** are found from the map, not declared: the ground a beast can reach before something stops it. If
  that runs off the homestead's ground, it is open. An open gate or door joins what is on both sides.
- **The kinds:** cattle, sheep, goats, pigs, hens and ducks, sold in the markets (a cow 240 copper, a ewe 40,
  a hen 4). The four-footed are led, six at most, on the road too. Poultry are carried, tied.
- **Feed:** some fifty paces of good grass keep a cow in summer; a sheep or goat needs a quarter or a
  fifth of that. When the grass stops growing they eat hay lying anywhere out of doors on the homestead
  (a bundle a day for a cow). Pigs and poultry find part of their feed, and want a manger for the rest: roots
  and grain for pigs, grain for poultry.
- **Hay** is mown from the homestead's own grass with a scythe or sickle: some 6 bundles from nine paces, again
  after 40 days, not in winter or rain.
- **Water:** a stream, pond or well in the pen, or a trough (filled by hand or by rain). Without it they
  die in about a week; without feed in about two weeks.
- **A byre** (a new building, three sizes; or any house with its door open to the pen) keeps the tender from
  hard frost, and helps against wolves.
- **What they give:** milk after a birth (a cow 4 jugs a day, a goat 1.5, a ewe 0.6), into a bucket, pot or jug;
  eggs by the length of the day; wool (sheared as before, and no theft from one's own); meat and hides.
  Closed pens make dung, dug into fields for 0.12 of soil a pace.
- **Young:** with a male in the same pen and all in good flesh. Sheep and goats breed in autumn. Cattle carry
  280 days, sheep and goats 150, pigs 115. A clutch of up to ten eggs left in a henhouse hatches in 21
  days (ducks 28) if there was a cock.
- **Losses:** foxes take poultry with no henhouse (0.7 in 100 a night); wolves now and then, mostly from open
  pens; beasts in open ground stray, and more than half come back.
- **At the crops:** one's own beasts eat any field they can reach. Deer and hares now and then come to a field
  that is not fenced.
- **Bees:** a skep is bought with its bees (45 copper), or coiled from straw and set out empty for a swarm
  in early summer. A good summer fills it (10 pots of honey, 3 cakes of wax). Taking some leaves the bees
  their winter's store; taking all ends them. A torch carried, for its smoke, saves stings. Bees better the
  vegetables, spices and herbs by an eighth. Candles are dipped from wax or fat.
- **Hired hands** left at the homestead keep the troughs filled.
- **Sold** to the drovers in any town with a market, by age and condition.
- **Not yet:** riding, names for beasts, sickness in one's own
  herd as such, thieves (H7), and butter and cheese (H6).

## Stage H6, as built (22 December 2026)

`game/home/home-works.ts` (the works), `rules/household.ts` (brewing, sap), recipes in `cooking.json`, `stone.json`,
`fibre.json` and `wood.json`; test `household-test.ts`. Numbers are proposed, to tune in play. The works are
chosen in the "Build something here" window. They are benches of one's own: beside one, its recipes
are in the crafting window.

- **From mud to metal:**
  1. **A clay oven:** 8 clay and 10 stones or mud bricks. It burns 8 mud bricks into 6 hard ones, for 3
     firewood.
  2. **A kiln** (20 mud bricks, 6 clay): 24 bricks at a firing, cooking pots, small pots, jugs, bowls, and
     charcoal and lime for less wood.
  3. **A smelting furnace** (24 fired bricks, 6 clay): iron, copper, tin, silver, gold, platinum, bronze and
     steel. Mithril still wants a forge.
  4. **A forge** (16 fired bricks, 4 clay, 2 blocks of stone, one the anvil): all a smith's work, with one's
     own hammer.
  - Clay is dug at the water's edge, where mud is: 5 to 7 lumps an hour with a spade.
  - One's own oven or forge is cold between firings, so it is no fire to roast or warm oneself at.
- **The oven's baking:** 6 flour make 8 loaves (on the hearthstones, 2 make 2); meat pies; honey cakes. A pie,
  a cake or a spiced stew eaten fresh lifts the spirits. Spices have a use in the stew.
- **Dairy:** 4 jugs of milk churn into butter, or make a fresh cheese. Laid on a shelf of one's own house, a
  fresh cheese ripens in three weeks into one that keeps.
- **The vat** (5 planks, 2 cords; indoors or out), with a bucket and water near:

| Brew | Of | Days in the warm | Gives |
|---|---|---|---|
| Ale | 6 malt, 2 firewood | 8 | 6 jugs; sours after 60 days |
| Mead | 5 honey, 1 firewood | 25 | 6 jugs; betters with half a year |
| Cider | 30 apples | 14 | 6 jugs; sours after 150 days |
| Wine | 16 bunches of grapes | 30 | 5 bottles; betters with half a year |

  - Malt is barley wetted and dried. A vat works from 10 degrees, slowly from 3, and not in the cold. In
    a house it never falls below 10.
- **Vines:** cuttings from the markets of the Old World. They bear after a summer or more in a warm country,
  later in a cool one and never in a cold one, and each summer after. Grapes left into the frost are lost.
- **Syrup:** a broadleaf tree or a birch is tapped with a stick and a bucket. The sap runs from late January
  to April on days of thaw after a night of frost; ten jugs boil down to a pot.
- **Fibre:** flax and cotton are grown (cotton only where it is hot). A spinning wheel and a loom are made for
  one's own house; the wheel needs no spindle.
- **Not yet:** hops, a still, dyes, fulling and felt, glazes, and hired hands who bake
  or brew.

## From play (22 December 2026)

Tests in `playnotes-test.ts`.

- **Seen on the map:** a post with a red rag where the homestead was staked out. Each building planned and not
  yet built has pegs and cord about it, its doorway marked. They are drawn over the map, so they bar
  nothing, and older games have them too.
- **Never stuck:** "Plan or build something here" can be chosen anywhere on the homestead's ground. Where a
  building does not fit, the window says why, and offers to lay it out at the nearest place it does.
- **Your homestead** (the skill menu, anywhere on its ground): its buildings and plans, how far each has come and
  which way it lies. A plan can be given up there, or the whole homestead (not while beasts are kept on
  it). What is built stands, and belongs to the next homestead staked over it.
- Within 5 km of a homestead, the skill menu on one's own tile tells the way to it.

## Stage H7, as built (22 December 2026)

Numbers in `rules/home-world.ts`; tests in `homeworld-test.ts`.

- **Homesteads in the wild** (core `local/steads.ts`, `worker/stead-folk.ts`): built as the wanderer's are, of the
  same cabins and huts (four paces by four, five by five, seven by five; log, stone or mud brick, by the land).
  - **A farm** near the settled lands: a house, a byre and a fenced pen, a field, a garden, a well, an oven. **A
    croft** farther out: a house, a garden and a small field. **A lodge** beyond: a hunter's or hermit's hut.
  - **How many:** some one to every fifty square kilometres about the towns, most of them hard by a settlement, few past
    6 km, hardly any in the deep wild (thinned from play, 23 December 2026). On level, dry ground, clear of roads, tracks, lairs
    and cursed land; the land about each graded to it for 40 tiles; and beyond that
    there must be a dry way on, clear of rock faces, for 160 tiles, or none stands there.
  - **Who:** a family of the land's people, at work by day and abed by night, with a herd in the pen, hens and
    a dog. The rules of any private house hold (knocking, trespass, theft).
  - They are marked on the travel map once their country has been seen, and listed under G as Homesteads.
  - None is laid within 40 tiles of a homestead of the wanderer's, and none may be staked on another's ground.
- **Becoming known** (`game/home/home-world.ts`): by how near a settlement and a road are, what stands there, who
  calls and who lives by it. By a road near a village it is talked of in a month or two. Far from everyone it
  stays a secret for good. "Your homestead" (the skill menu) says how known it is.
- **Callers,** when the wanderer is at home (`game/events/homestead.ts`): every few days at a well-known place,
  every week or two at an obscure one.
  - **A traveller** asks a bed for the night, brings news, and leaves a few coppers in the morning.
  - **A beggar** asks for food or a coin. **A pedlar** brings wares.
  - **Robbers** come where it is worth it, no more than once in twelve days.
- **Thieves,** while the wanderer is away: the best of what lies out of doors, or a beast. What is inside a
  house is safe. Each neighbour halves the chance, and a hired hand left there does more.
- **The realm's tax,** twice a year, from a place well enough known within 30 km of a town of a realm: 12 copper
  for the ground, 10 a building, 3 a beast (not poultry), 4 a work, and a half for each tilled tile.
  - Pay it; pay part, and the rest in a month; argue it down (Persuasion); or bribe the collector, who takes it
    three times in five.
  - Away when he calls, it is owed with a quarter more. Three calls in vain count as a refusal.
  - Refused, it is a crime in the town, and in one to two weeks four bailiffs come for twice the sum. Taken by
    them, it comes out of the purse, then the pens, then days in the town's cells.
- **Neighbours** (`game/home/neighbours.ts`): within 12 km of a settlement, once the place is known, a household
  comes about every six weeks and asks leave. Farther out, none come unless a notice is put up at a town's
  notice board (5 copper). Four households at the most.
  - They camp at first. Their house stands after two weeks, and a farm's byre and field after six.
  - They sell bread, eggs and cheese, and one who thinks well of the wanderer lends a day's work every ten days.
  - Three households make a hamlet, called after the wanderer.
- **Not yet:** a hamlet's own trades, callers who come while the wanderer sleeps, neighbours' quarrels, and tax
  paid in kind.

## Stage H8, as built (23 December 2026; backlog N48)

- **Apple trees:** a sapling from a market (12 copper), planted on a pace of tilled ground by itself. It bears in two to
  four years by the country, about thirty apples a year, in lands too cold for vines, and is hurt by no common frost.
- **The plough** (made of poles, planks and cord, or bought): with a grown cow, bull or horse on its halter beside the
  wanderer, it turns five paces by five in about an hour, new ground and bare field alike. It tires the beast a little.
- **Geese** graze, lay a few eggs, and cry out at strangers: thieves come four times in ten less. **Horses** are dear, eat
  nearly what a cow does, and plough half as fast again. They are not ridden yet.
- **A great size** of every building, nine paces by seven.
- **Rooms:** lengths of inner wall and an inner door, made as furniture is.
- **Doorways** cut through a finished house's wall (two planks, some three hours): out into the open, or through into a
  house built wall to wall with it, so that the two are one.
- **The hamlet, in common** (`game/home/hamlet.ts`; "Your homestead" in the skill menu), once there are three households. Each
  is paid for by the wanderer, made by the households in some days, and stands on the ground near where it was asked for.
  - **A well** (90 copper): water for gardens and pens near it, and room for seven households instead of four.
  - **A hand mill** (120 copper): grain is ground at it, and the households pay half as much again into the box.
  - **A watch bell** (70 copper): thieves come a third as often, and robbers half as often.
  - **The box:** each household puts in 6 copper a month, for the wanderer to take.
