# Weather and the world: storms, floods, fire, and changing the land

Harder weather (storms, blizzards, hail, fog), and the land changed by it and by the wanderer:
floods in the lowlands, forest fires that leave ash behind, a dropped torch that sets the grass
alight, mines and tunnels dug, water dammed and drained. Read it with [survival.md](survival.md)
(the weather as built), [fieldcraft.md](fieldcraft.md) (fire, felling, digging pits),
[navigation.md](navigation.md) (the travel map) and [underworld.md](underworld.md) (what lies below).

**Status: designed in stages and built, X5a to X5d (17 December 2026).** Vision of 11 December 2026 from the player's notes. A step of its own, after religion
(the order decided 11 December 2026: crafting, magic, alchemy, religion, then weather and the
world). Numbers below are proposed.

## What exists

- **Weather systems** born from the seed, moving with the prevailing winds, bringing cloud, rain or
  snow, wind (gales from the strongest), a change of temperature, and thunder from strong systems
  in warm weather; fog on still, damp mornings (`packages/core/src/weather/weather.ts`).
- **The ground** worked out from the last fortnight's weather, not stored: snow lying and melting,
  mud, puddles and their ice, and ice on still water (`game/weather/weather.ts`, `game/weather/wet.ts`).
- **Fire:** a fire lit anywhere is a small camp, burning its fuel; heavy rain puts out an open fire.
- **Changing the land a little:** felling trees and cutting brush, digging pitfalls, setting stakes
  and fences (`game/field/woodcraft.ts`, `game/field/trapping.ts`).
- **Mines and caves** below the land, with their own places, and the deep beneath.

## The vision (from the player, 11 December 2026)

### Weather

- **More kinds of weather:** wind storms and lightning storms (lightning that strikes the tallest
  thing about, a lone tree or a tower, and may start a fire), blizzards (snow driven by a gale, seeing
  little, losing the way), fog (thicker and longer, over marsh and water), and hail (harming those
  out in it without a helm or shelter, and the crops).
- **Flooding** in swampland and the lowlands where rain is heavy: rivers rising over their banks,
  low ground under water for days, fords impassable, roads cut, and the flood telling in the towns.
- **Forest fires** in heavily forested regions in dry, hot, windy weather: spreading with the wind,
  told in rumours, seen on the travel map (smoke by day, a glow by night), leaving a **temporary
  ashland** of burned trees and ash that greens again over the seasons.

### The world changed by the wanderer

- **Fire spreading:** a torch dropped, or a fire lit, in dry grass or brush may spread into a
  brushfire by the dryness of the ground, the wind and what grows there. Smoke drifts with the wind
  and hides what is behind it; it chokes those in it; a fire harms those it reaches, and drives
  beasts before it.
- **Digging:** mining (ore, salt and stone from seams, with a pick: Mining), tunnelling through
  earth and rock (slow, and needing props in loose ground lest it fall in), and pits and ditches.
- **Water:** damming a stream (stones, logs, earth) so the water rises behind it, and draining a
  pool or a marsh by a ditch.

## Proposed for the design stage

- **The weather stays a function of place and time** (deterministic from the seed, worked out on
  demand). New kinds are read from what it already gives: a blizzard is snow with a gale; hail
  comes from the strongest warm-season systems; lightning from thunder, striking by chance near
  the wanderer, more on high ground and the tallest things.
- **Floods and forest fires far away** are also worked out from the seed and the weather: a fire
  starts where a region is forested, the last weeks dry and hot, and lightning or people about;
  it burns for days along the wind; the ash it leaves fades over two to five years. A flood
  follows the rain of the last days over a river's catchment and the lowness of the land. Because
  both are worked out, they cost nothing far from the wanderer and are the same each time.
- **Changes near the wanderer are stored:** the small store of changed ground per chunk proposed in
  the backlog (W1): tiles burnt, trees burnt to stumps, ash, tiles dug out, water dammed or
  drained. It is saved, and changes fade by rules (ash greens, a dam left untended breaks in a
  flood, a tunnel unpropped may fall in).
- **Fire on the local map** spreads tile by tile by fuel (grass, brush, trees, a house's thatch),
  dryness (from the weather's last days) and the wind, each tile burning a while and then out;
  smoke is carried downwind, thinning. Rain, water carried and a cleared break stop it. A fire in
  a town is a disaster the town fights (and the watch wants whoever set it).
- **The travel map** shows fires (smoke, glow) and floods (water over the low land), and ash after
  fire; journeys go round them or are stopped by them. Rumours and the boards tell of them, with
  work (clearing, rebuilding, carrying help).
- **Digging** goes through the crafting and fieldcraft menus: so many hours a tile, by the ground
  (earth, clay, stone), the tool (spade, pick) and Mining. Seams of ore and salt lie in the rock
  of the places below, by the country's geology.

## Decided (the user, 17 December 2026)

- **First, the harder weather;** fire, floods and digging follow, each a stage of its own.
- **Digging down anywhere:** a shaft may be sunk from the land wherever the wanderer stands (slow,
  propped), down to the level below, and may break into a cave, a mine or the deep.
- **Floods and forest fires touch the economy:** a flooded or burnt region's harvests and timber
  fall for a season, prices rise in its towns, with rumours and work in relief.
- **A fire set in a town is a disaster and a crime:** it spreads through thatch and timber, the
  townsfolk fight it with buckets, houses burn out; arson where seen, and the town remembers.

## The stages

- **X5a, harder weather:** lightning in a thunderstorm striking the tallest thing near (a lone tree
  blasted; the wanderer, if they are the tallest about, in armour or holding a polearm, or on open
  high ground: a warning first); hail from the strongest warm-season storms, bruising those out
  in it without a helm or shelter; blizzards (snow driven by a gale) that cut sight to a few paces
  and lose the way on a journey; fog thicker over marsh and water.
- **X5b, fire on the local map:** fire spreading tile by tile by fuel, dryness and wind; smoke
  downwind; burnt ground and trees kept with the map's changes (the ground's changes saved at
  last); lightning and dropped torches starting it; a town's fire, fought by its folk, and arson.
- **X5c, floods and forest fires afar:** worked out from the seed and the weather; the travel map
  showing them, journeys stopped or turned; ashland greening over the years; harvests and prices.
- **X5d, digging and water:** tunnels with props, shafts down from anywhere to the level below,
  ditches, dams and drainage.

## X5a, as built (17 December 2026)

Built in `apps/game/src/game/weather/storms.ts`; tested in `storms-test.ts`. Read from the weather as it
is (core weather/weather.ts), without changing it.

- **Lightning** (a thunderstorm, out under the sky on the local map): two strikes an hour within
  22 paces of the wanderer, each taking the tallest thing within 4 paces of where it falls. A tall
  tree there is blasted (left a dead tree, smoking: X5b will have it catch). With no tree, the
  wanderer, if within reach, by how they stand out (`lightningRod`: 1, and 1 more each for armour of
  4 or more, a long weapon in hand, and standing 4 m above the land about): a chance of 15 in 100 for
  each; with a tree, only one who stands out three times over. Struck: a burn of 12 to 22 to the
  torso, and ten minutes lost on the ground. Where they are the tallest about (standing out at all, no tree
  near), their hair prickles first, a warning, once in half an hour.
- **Hail:** an hour of thunder with the air at 4 °C or more and rain over 1 mm brings hail one time in
  three, the same each time for its hour. Out in it, a bruise to the head (1 to 3) six times in a
  hundred minutes bare-headed, three with a hood, cap or light helm, none under a helm of armour 3
  or more.
- **Blizzards:** snow on a wind of 12 m/s or more: sight at most 4 paces; the sky called a blizzard,
  and its coming and going told; a journey stopped by it; the travel map's sight a fifth.
- **Lost in a blizzard or fog:** a journey's step off the roads in a blizzard, or fog of 0.6 or more,
  one time in five asks Survival (hard in a blizzard, routine in fog); failed, the way is lost, an
  hour or two with it.
- **Fog over water:** where a quarter of the ground about is water, mud or marsh, the fog counts
  half again as thick (sight shortened the more).

## X5b, as built (17 December 2026)

Built in `apps/game/src/game/weather/fires.ts`; tested in `fires-test.ts`.

- **Ground changes kept** (game/map.ts `setGroundKept`, `removeRoof`; game/save.ts `kept`,
  `roofsGone`): a surface tile's ground changed and saved, put back over the worker's baseline as
  its chunk comes; a roof gone. Used by fire, and now by the quarried rock face.
- **Fuel:** grass and the forest's floor, lawn, fields and gardens (3 minutes); brush, reeds,
  crops, hedges, straw (8); timber and furniture, doors, gates, fences, palisades, carts, tents,
  stalls, woodpiles (25, gone after); trees (40, left a burnt tree: new tile `tree_burnt`); a house's
  floorboards (20). Water, mud, stone, sand, snow, bare earth, roads do not burn.
- **Dryness** (0 to 1): 1 less 1.3 × the ground's mud and its standing water; a third of that below
  2 °C, a little more above 25 °C; nearly none in rain or snow. Under 0.15 nothing catches.
- **Spreading:** each minute, from each tile alight to each about it, by the fuel's readiness
  (grass 0.25, brush 0.3, timber 0.18, a tree 0.1, boards 0.22), × dryness, × the wind (up to 2.5
  times downwind in a gale, a fifth upwind); sparks a tile further downwind in a strong wind.
- **Burnt out:** grass and boards to burnt ground (new tile `burnt_ground`), brush and timber gone,
  trees burnt; a house whose floorboards burn loses its roof.
- **Put out:** heavy rain (a quarter or half of the flames a minute), townsfolk with buckets in a
  settlement (three or more about: a twentieth a minute, and told); beaten out (grass and brush: a
  minute, Athletics, easy; failing, a scorched hand); doused with a waterskin.
- **Started:** "Set it alight" beside anything that burns, with a light in hand; lightning on a tree
  when the dryness is 0.25 or more (game/weather/storms.ts); a fire-pot's flames (game/alchemy/oils.ts); sparks from
  a camp's fire in dry (0.5), windy (6 m/s) weather, a chance an hour.
- **Harm:** standing in the flames, a burn of 2 to 5 a minute; folk in them burnt and running, beasts
  burnt; in thick smoke (downwind of the fire), sight to 3 paces, weariness, coughing.
- **Arson:** a fire set in a settlement where it is seen: "Fire-raiser!", the watch called (three),
  a crime (a fine of 150 and twenty days in the cells by the law's harshness, the rope where it is
  harsh), regard −40, a name for villainy.
- **Drawn:** tongues of flame on the tiles alight, grey smoke downwind (game/draw/renderer.ts).
- **Kept in a save:** the fires burning.
- **Not yet:** smoke hiding what is behind it from sight (only the wanderer's own sight in it);
  beasts driven before a fire; burnt ground greening again (X5c, with the ashland); spell fire
  setting things alight.

## X5c, as built (17 December 2026)

Worked out in `apps/game/src/worker/hazards.ts` (from the seed and the weather, the same function
play's own weather is: the same each time, nothing kept); met in play in `game/weather/hazards.ts`; tested
in `hazards-test.ts`. Asked of the worker once a game day, within 4° of the wanderer.

- **Forest fires:** the land in cells of a quarter degree; a cell with four ninths or more of forest
  (boreal, temperate, montane, tropical dry, shrubland, savanna; not the rainforests), whose warmest
  month is 12 °C or more, may catch on a day: a chance of 0.0005 × its forest × the fortnight's
  dryness (no fire over 25 mm of rain) × the warmth over 12 °C (to 27) × the wind. A fire burns three
  to ten days, its reach growing 2 km a day to 4 to 20 km; a day of 15 mm of rain puts it out. Fires
  are read from the weather for the last 120 days; older ones (whose ash still lies) by the climate
  alone (a dry forest burns once in some decades).
- **Ash land:** for two to five years after; drawn grey on the travel map, fading; on the local map
  (as its chunks come) grass burnt and trees left burnt, by how far it has greened (the ground the
  quicker: (1 − greened)², the trees 0.9 × (1 − greened)).
- **Floods:** a river town floods when the last five days' rain there passes 45 mm and 2.5 times
  what the season brings in five days (sooner on land under 150 m, later over 400 m); it lasts the
  rain and two days after, over 4 to 12 km about the town (half again on low land).
- **On the travel map:** fires drawn (a red glow under smoke), floods (water over the land), ash
  (grey). A journey stops at the edge of a fire; a river in flood cannot be forded or swum; the
  going through floodwater takes twice as long; each told once.
- **On the local map:** within a fire's reach, once an hour, a front of flame 30 paces upwind (the
  fire comes on the wind: game/weather/fires.ts); in a flood, mud, marsh, lush grass, sand and gravel under
  shallow water (as chunks come).
- **The towns** (decided with the user: they touch the economy): a town within 20 km of a fire's or a
  flood's reach in the season (90 days) after it began: after a flood, food 1.25 times dearer; after
  a fire, timber 1.5 times and food 1.08; its market's condition 10 worse each; the cause named.
  Talked of (game/town/talking.ts) within 150 km.
- **Not yet:** relief work at the boards; journeys planned round a fire (they stop at it); the local
  map's flood or ash on chunks already loaded when it begins.

## X5d, as built (17 December 2026)

Built in `apps/game/src/game/weather/digging.ts`; tested in `digging-test.ts`.

- **The levels below kept** (game/map.ts `setFloorGroundKept`; game/save.ts `dug`): a tile's ground
  on a level below, dug out, kept and saved; the level made in a chunk that had none, and put back
  as the chunk comes.
- **A shaft** (decided with the user: anywhere): sunk where the wanderer stands, on the land or a
  floor below, down a level: through soft ground with a spade, shovel or pick, six hours, four poles
  to prop it; through rock (or below the first level) with a pick, sixteen; the hours by Mining (1.25
  times at none, down to two thirds). A cave, mine, cellar or the deep there (a floor that is not
  rock): broken into, a ladder let down. Else a chamber at its foot, its tile rock floor, solid rock
  about it. A ladder down at its head, up at its foot.
- **A tunnel** on a level below, through the rock or into the dark beside (not on a slant): a pick,
  three hours; through the earth of the first level under soft land, a spade will do, an hour and a
  half, and with no pit prop within three paces it falls in one time in four (a fall of earth to dig
  through again, and a bruise). **A pit prop** set with a pole.
- **A ditch** in soft ground, an hour with a spade, shovel or pick: where a run of four or more ditch
  tiles touches a small still pool (shallow water or marsh, eighty tiles or fewer; no river, deep
  water or sea) and its lowest tile lies below the pool, the pool drains to mud.
- **A dam** across a stream's shallows (river ground near): eight stones and two logs or poles, four
  hours, Masonry (a fumble washes it away): a new tile, `dam`, walked along. Within twelve paces, the
  banks beside the stream upstream (as high as the dam or a metre more) go under shallow water; the
  stream's deep channel below runs shallow, and a third of its shallows away from the deep dry to mud.
  A flood there (game/weather/hazards.ts) breaks it: its ground put back, the dam gone. Kept in the save.
- **Not yet:** the water of a dam spreading by flow rather than by height and reach; tunnels in
  earth falling in later, not only as they are dug; seams of ore met while tunnelling (mining's veins
  are the worker's).

## Open questions

- Whether a wanderer can dig all the way from the land into the caves and the deep below, or only
  within a place below and on the land's surface.
- How far a fire may spread before it becomes a forest fire on the travel map, and how that is
  joined to the worked-out fires.
- Whether floods and fires change the economy of the towns about (harvests lost, prices).
- How much stored change the save can bear, and how long changes are kept far from the wanderer.

## Fire, from play (21 December 2026)

- **One picture:** a fire's flames are drawn with the magical flames' picture (game/draw/renderer.ts).
- **Magical flames** set what will burn under them alight (game/magic/magic.ts, `place`), and the fire
  spreads as any fire does.
- **Folk and beasts:** those in the flames are burnt and wake; those within three tiles (beasts five)
  run from the nearest flames (`Resident.fleeFrom`; a herd frightened from it), unless held fast by
  magic. Folk burnt to death die as any death.
- **Fought anywhere:** grown, able folk within thirty paces of the flames come to fight them, in town
  or country (the farm folk with wet sacks), ten at most; those fighting it stay by it, unless in
  the flames. A fire set where it is seen out in the country: those who saw it think the worse.
- **On the travel map:** each fire burning is marked (`Fires.travelMarks`), with how large it has
  grown, among the places to go.
- **While away:** the fire's minutes are kept and burnt through on coming back to the local map,
  four hours at most at once (`CATCH_UP_MIN`).
- **Tests:** `playfixes-test.ts`.

## The peoples of the land, from play (31 December 2026; generator version 18)

From play: too many hordes and khanates, and the steppe's nomads as settled as anyone, in great cities.

- **Old worlds stay as they were.** `WorldSettings.gen` says which generator makes a world (the latest
  if left out), and what version 18 changes is done only from 18 on. A saved game or a world file of
  version 17 is made again as it was; its fingerprint was checked to be the one recorded. A new world
  is always made by the latest (`GameApp.newWorld`).
- **Population** (`WorldSettings.density`, 0.2 to 1.5; a slider in the game and the atlas): cities and
  towns stand farther apart by its root, and that share of the villages and homesteads is left. At
  0.4 the default world has 3,200 cities and towns, against 7,900.
- **Fewer hordes, more Slavic peoples** (`names/culture-map.ts`): the steppe's peoples choose fewer
  hearths, and seldom a second in one world; Slavic peoples take to the cold grassland. In six seeds
  the steppe holds about 5% of the Old World's land (10% before), Slavic peoples 11% (8%).
- **Nomads** (`gen/nomads.ts`; `CultureSpec.nomad`): each people is nomad or not, by the world's seed:
  all those of the steppe, half of the woodlands', two in five of the orcs', three in ten of the desert's.
  - **Towns:** cities and towns stand more than twice as far apart in their country. In the Old
    World 85% of them were built by others and taken: `Settlement.culture` is the nearest settled
    people's, whose names, houses and folk they keep, and `Settlement.rulers` the nomads', whose realm
    it is. The town's account says so, and so does the atlas.
  - **Camps** (village kind `nomad`, `towns/village.ts nomads`) in place of farming and logging
    villages, about a third fewer, and with half the people: rings or crescents of tents about
    trodden ground, the headman's great tent, a guest tent (an inn) and a smith's tent in the larger;
    horse lines and wagons on the plains, drying racks in the woods; no fields, no palisade.
  - **Tents:** round felt yurts, tall hide tents (woodland and orcish), low black tents (desert):
    one room, no windows, walls and roofs of felt and hide (tiles `wall_felt`, `wall_hide`).
  - **Beasts and folk:** herds of horses, sheep and goats about the camps of the plains, and dogs;
    herders, felt-makers, saddlers and bowyers.
- **Not done:** the camps do not move with the seasons.
- **Tests:** `nomads-test.ts`.

## Places worth finding, from play (31 December 2026; generator version 19)

From play: druid and dryad groves, witches' huts hidden in the swamps, rainbow lakes, geysers, stepped
pools, oases in the deserts, and more of them.

- **What was there:** groves with a random feature or two, small oases, and geothermal fields with a
  geyser here and there and hot springs in patches; nothing laid as a place to come to.
- **Laid** by `TownManager.wonders` on a grid of their own (37 km), after everything else in a block,
  so that nothing made before them moves. Each is a glade (`LairSite`) with its kind among its tags
  (core `lairs/wonders.ts`), so names, the atlas, the travel map and the local map take it as any grove.

| Kind | Where | What it is |
|---|---|---|
| A druid's grove | woods, river woods | a ring of stones, a sacred spring, an elder oak; the druid's hut, and the druid |
| A dryads' grove | the same, in fantasy worlds | moss, birches and blossom about a heart tree, a mirror pool; tame beasts, nobody to be seen (N60 brings the dryads) |
| A witch's grove | half the spots in swamps and mangroves, a few low woods | dead trees and black water, plank ways, a hut with its cauldron, and the witch |
| A great oasis | deserts | a pool, gardens, an old palm, a caravan's camp |
| Stepped pools | geothermal and volcanic ground, now and then the hills | a mound of sinter six steps high, a row of pools on each, blue at the top to orange at the foot |
| A geyser basin | the same | six to nine geysers among small deep pools; they erupt as any geyser does |
| A coloured lake | the same, salt flats, a few deserts | rings of orange, yellow, green and turquoise about a deep blue eye |

- **How many:** about one or two to a degree of latitude and longitude of the woods and swamps.
- **Waters:** four new ground tiles (`pool_blue`, `pool_green`, `pool_yellow`, `pool_orange`) beside
  `hot_spring`: shallow, hot, not for diving in.
- **Who is there:** the keepers are people of the place (`game/below/dwellers.ts`; druids are a kind
  of their own now, where they were hedge mages), to be talked to. No bandits, golems or ghosts.
- **Not done:** bathing does nothing yet; a witch or a druid does not trade.
- **Tests:** `places-test.ts`.

## Town walls and their gates, from play (31 December 2026; local map version 38, backlog N64)

`packages/core/src/local/town-gates.ts` works out a settlement's gates once, from its whole plan, so
that the chunks agree about them. All worlds have them: it is a repair to the tiles, not to the world.

- **A gate** is a gap the plan leaves in the wall for a road or a street, or a place where a way goes
  through the wall from one side to the other. A street that only runs along under the wall has none,
  and the wall is whole there.
- **A postern** (a small gate) is put where a stretch of wall has no gate within 120 m and houses
  within 45 m on both sides, clear of houses, towers and water.
- **How they look:** an oak beam bound with gilt iron across the way, flagstones under it, and a tower
  at each hand with a fire on it (`gate_tower`), which lights the gate at night. A village's palisade
  has the beam and no towers. The town wall and its towers are slate blue, and cobbles are sandy.
- **Nobody walled in:** the walls count when the houses that close in a yard are left out
  (`local/pockets.ts`), with the gates as ways through. A city loses a few more houses by it.
- The cities of the deep have the same gates.

