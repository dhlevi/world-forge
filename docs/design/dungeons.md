# Dungeons

The traditional roguelike's places below and within: deeper sewers, great caves and ruins,
labyrinths, arenas and an endless dungeon (from the user's notes, 9 December 2026). Part of the
design vision ([vision.md](vision.md)); the places below as they were before are in
[monsters.md](monsters.md) and [underworld.md](underworld.md).

## What there was (9 December 2026)

- Natural caves of one to four levels; a deep cave's last chamber opens on a stair down to a cavern
  of the Underworld. The caverns of the deep have their crystal grottos and glowcaps.
- City sewers: a level of tunnels, a cistern level under the larger, the thieves' guild's den in one
  sewer of most cities, and (4 December 2026) the warrens of kobolds and goblins below the cisterns
  of half the deeper ones.
- Catacombs and undercrofts of one to three levels; crypts, ruins, towers, mines, delves, prisons
  and strongholds.
- No labyrinths, arenas, cult temples, nor a dungeon made anew.

## The stages (decided 9 December 2026)

1. **D1. The deeper sewers.** A city's sewers grow a fuller underside: a cult's hidden temple
   behind a secret way, the thieves' den as it is, the warrens with a camp of their own, and under
   some great cities natural caves going on down below the warrens to a way into the Underworld.
2. **D2. Great caves and ruins.** Some caves and ruins become great: five to ten levels of
   caverns, underground rivers and chasms between levels, glowing fungus and crystal lighting their
   stretches, a ruin's cellars giving way to caves, many ending in a way into the Underworld; their
   creatures harder with depth.
3. **D3. Labyrinths.** A few cities keep a great maze as a challenge: levels of twisting walls,
   dead ends, traps, keys and locked shortcuts, a guardian at the heart and a prize, a fee to enter
   and a record of those who came out.
4. **D4. Arenas.** Most great cities, and peoples with a taste for it, have an arena: fight days
   (bouts of gladiators, beast fights, grand games on feast days), betting on the bouts by the
   fighters' records, and fighting in them for prize money and fame against named gladiators of
   rising rank.
5. **D5. The endless dungeon.** One or two places in a world lead down into a dungeon made anew
   each time it is entered, level by level, with no bottom: deeper is harder and richer, its levels
   drawn from all the kinds above, and the deepest reached is remembered.

**Decided:**

- **The order:** D1, D2, D3, D4, D5.
- **The endless dungeon** is endless and made anew on each visit (as ADOM's Infinite Dungeon).
- **How many:** rare and famous. An endless dungeon or two in a world, a labyrinth in a handful of
  cities, an arena in most great cities, great caves in each region.
- **Death in the arena:** most bouts are fought until one side yields or falls; the crowd and the
  games' master may spare or condemn the beaten. Bouts to the death are rare, named, and pay dearly.

## D1: The deeper sewers, as built (9 December 2026)

- **Which sewers** (`dungeons/core.ts`, `townUnderground`): a city's sewer with cisterns has a cult's
  hidden temple off them three times in ten. A great city's (25,000 people or more) sewer with
  warrens goes on down, six times in ten, by two levels of deeps to a way into the Underworld: six
  levels in all (tunnels, cisterns, two of warrens, two of deeps). In the default world some 70 of
  the 390 cities have such a sewer. (Built after generator version 10 and local map version 29 were
  raised for the towns' ways through and their inns (navigation.md, item 9), and released without
  versions of its own; given them on 10 December 2026: generator version 15, local map version 34,
  so that a game saved before is told its town's sewers have changed.)
- **The cult's temple** (`dungeons/kinds.ts`, `cultTemple`): off a room of the cisterns, a passage
  ends at a secret door. Beyond it, an antechamber (robes on pegs, a basin, the cult's ledger in
  cipher), the temple (an altar of black stone between pillars and braziers), and two cells, the last
  kept locked. Its cultists are in the key's notes (`dungeons/key.ts`, `cultNotes`): a watch at the
  door, five at their rites before the altar, two asleep. They are people (game/below/dwellers.ts:
  hostile, as the cultists of the lairs are). Cleared, a room people lived in is taken by people
  again in time (smugglers, bandits or cultists; game/below/residents.ts), and a sewer's other rooms now
  and then (eight in a hundred).
- **The warrens' camps:** a warren chamber may be a camp of hide tents about a fire, peopled as a den
  or a nest is. The chief's hall (a fire, a seat of crates, a chest) is on the warrens' lowest level,
  the sewer's fourth, whether or not the deeps go on below it.
- **The deeps** (`caveDeepsLevel`, shared with the great ruins of D2): natural caverns larger than the warrens', joined by wide winding
  passages: caverns of flowstone and old bones, crystal caverns, fungus caverns lit blue-green, pool
  caverns of black water, here and there a little light in the dark (glowing fungus and crystal give
  light: game/game.ts, `LIGHTS`). They are rock, and what lives in them is what lives in the caves,
  without the sewers' gentleness (worker/fauna.ts: a level of the kind `deeps` counts as a cave); the
  key gives them the caves' creatures. On the last level, the cavern farthest from the way down
  holds a crack in the floor opening on a stair down: a way into the Underworld, to the nearest
  cavern of the upper deep within 300 km (`local/chunk.ts`), as a deep cave's last stair is. Where
  none is near enough, the stair is only a stair.
- **Tests:** under-test lays out such a sewer (its six levels and their kinds, the temple and its
  cultists, the camps and the chief's hall, the lights of the deeps, the way into the deep); the
  deep-on-foot test finds one under a city of the default world, and the cavern it leads to.

## D2: Great caves and ruins, as built (9 December 2026)

- **Which caves** (`towns/manager.ts`, `GREAT_CAVE`): one large cave in five, unless sealed, is a
  great cave of five to ten levels (tagged `great`). Three in four of them go on down to the
  Underworld if a cavern of the upper deep lies within 300 km (an ordinary deep cave: one in two,
  within 150 km). A cave's levels may now number up to ten (`lairs/base.ts`, `lairLevels`).
- **Their levels** (`lairs/lair.ts`, `buildCave`): a quarter more chambers to a level. On a level
  below the first, four times in ten, a river runs from one side of the map to the other, cutting its
  own channel; it is rastered as river water, deep in the middle of its stretches with a shallow ford
  every 30 m or so, so that the far bank is always reached on foot. From the second level down, a
  chamber may hold a chasm (45 in 100 levels): its tiles are open air (`air`), and the level below
  has a cavern placed under it, so that one who steps in falls to the floor below and one standing
  there can climb back up (game/game.ts, `ledgeAt`). Crystal and glowing fungus grow in some
  chambers, more of them the deeper the level; both give light. The key's text for a chamber tells
  of its chasm, river, crystal or fungus, and the cave's hook tells that it is a great cave and how
  deep it goes.
- **Which ruins** (`GREAT_RUIN`): a large ruin, 15 times in 100, is a great ruin of six to eight
  levels (tagged `great` and `deeps`): the ruin on the ground, two levels of cellars, then the caves
  the builders dug into (`dungeons/kinds.ts`, `caveDeepsLevel`, the deeps of D1), the first of them
  entered through a breach in the cellar wall. A dungeon's levels may now number up to ten when it is
  great. The last cave holds the way into the Underworld, resolved by the chunk to the nearest cavern
  of the upper deep within 300 km (`local/chunk.ts`, `deepOf`, shared with the sewers of D1).
- **Harder with depth** (`worker/fauna.ts`): in a great cave or a great ruin's caves (five levels or
  more), the first level holds only monsters of tier 2 or below; from the fourth level down, the
  monsters of the deep that wander its tunnels are met as well, in groups one larger.
- **Versions:** generator version 11, local map version 30.
- **Tests:** under-test lays out four great caves of eight levels (all reached on foot; rivers;
  chasms each over open floor on the level below; crystal and fungus; a way into the deep from each)
  and a great ruin (two levels of cellars, four of caves, the breach, the way into the deep).

## D3: Labyrinths, as built (9 December 2026)

- **Which cities** (`gen/labyrinths.ts`): about one city in sixty, two at the least and six at the
  most, chosen after everything else on a random stream of their own, the larger more often and no
  two within 900 km. Each is named ("the Labyrinth of X", "the Maze of X", "the Great Maze", "the
  Winding Halls"). The default world has six.
- **On the plan** (`towns/city.ts`): a ward within the city, away from the wall and the market (the
  last such in the plan's order, as the prison keep's is), becomes the labyrinth's precinct: a green
  within a low wall, trees about it, and the gatehouse (a squat stone hall, role `labyrinth`) in the
  middle of a paved court. The stair down is in the gatehouse (`towns/manager.ts`, `dentry`).
- **The maze** (`dungeons/labyrinth.ts`): three rings, four under cities of 40,000 or more, each a
  maze of 15 by 11 cells (17 by 13 under the greater cities), the passages two paces wide between
  walls a pace thick. Each ring is grown from its way in as one long winding maze; about one dead
  end in eight is opened on into a loop. The way down is in the cell farthest from the way in, and
  the next ring is entered there. It is dark: those who go in carry their own light.
- **The keeper's hall:** below the first ring, at the foot of the gatehouse stair, with the keeper's
  table, his book, a chest and two braziers. The gate from it into the maze is a locked door.
- **What the maze holds** (`dungeons/key.ts`, `labyrinthNotes`): the farthest dead ends of each ring
  are keyed, five on the first and one more on each ring below. The farthest of the first two rings
  holds a key; the rest hold the bones of the lost, a little treasure, or a trap, and deeper the lost
  are more often not alone (the restless dead, a giant spider, giant rats). Traps lie in the
  passages on the way through, two on the first ring and one more on each below. Through the walls
  between passages that lie far apart by the way round, the shortcuts: a locked door and a secret
  one on the first ring, two locked doors and a secret one on each below. The keys found in the maze
  open the locked doors (game/below/locks.ts).
- **The heart:** a hall of eight paces square in the middle of the last ring, pillars at its corners,
  entered by one passage from the cell beside it farthest from the way in. The guardian is there:
  a minotaur (`core/src/local/fauna.ts`, `rules/beasts.ts`; monsters.md). So is the prize, a gilded
  chest of gold crowns, jewels, and a good blade or a potion.
- **In play** (game/below/labyrinth.ts):
  - **The keeper.** On coming into his hall, the keeper tells the fee (30 copper), the city's
    purse (500 copper) and what his book holds: how many have come out from the heart since it was
    begun, how long ago the last of them did, and the quickest (all fixed for each labyrinth).
  - **The gate.** The skill menu on the gate pays the fee, and the keeper unlocks it. The keys of
    the maze do not open it. It can be picked or forced as any lock, but one who goes in without
    paying is told that their name will not go in the book.
  - **The run.** It is from the gate to coming back into the keeper's hall, and reaching the heart
    is marked. Coming back out from the heart, the keeper writes the wanderer's name in his book,
    with the hours it took (and says so if it was the quickest the book has known), and pays the
    city's purse if the fee was paid. Either way he locks the gate behind them.
  - **The record.** The times the wanderer came out from the heart are kept in the save
    (`places.labyrinths`).
  - **The notice.** In a city with a labyrinth, the keeper's notice is on the notice board most
    weeks (game/town/gossip.ts).
- **Versions:** generator version 12, local map version 31.
- **Tests:**
  - under-test lays out a labyrinth of three rings and one of four: their halls and locked gates,
    the stairs down and the heart, the guardian and the prize, traps, keys, locked and secret doors,
    the dead ends, and every tile reached on foot.
  - The dungeon test plays one through: the keeper's words, the gate locked and not opened by the
    maze's key, the fee paid, the heart reached, the purse and the book on coming out, the gate
    locked again, the record saved, and a run without paying.
  - The deep-on-foot test finds the labyrinths of the default world, and the stair down to the
    keeper's hall under one of them.

### The keepers of the gate (from play, 9 December 2026)

The keeper is now a real townsperson, and there are three of them, who keep the gate in watches.

- **Who:** the gatehouse's household is its three keepers of the labyrinth (core
  `people/residents.ts`), each with a watch of their own: day (6 to 14), evening (14 to 22) or night
  (22 to 6). They turn every three days, as the town watch does (`people/routine.ts`). Between
  watches they go home to eat and sleep.
- **Where:** a keeper's work is at the keeper's hall below the gatehouse, at the table
  (worker/people.ts), so one of them is there at any hour. The game knows them by `keeperOf` (the
  labyrinth's settlement and their watch).
- **Talking to the keeper:** the fee is paid to the keeper in talk as well as at the gate
  (game/town/conversation.ts asks `Labyrinths.talkOptions`): "I would go into the labyrinth" pays and opens
  the gate, and "Tell me of the book" tells its count, its quickest and the wanderer's own runs. A
  keeper off watch sends the wanderer to whoever is at the table.
- **On watch** means at work by the plan, awake, unhurt and not fighting, in the hall or within six
  tiles of it: a keeper who steps away from the table for a moment still keeps the gate. When the
  wanderer comes down, the keeper on watch is already at the table (world/population.ts), not walked in
  from out of sight round the hall as other residents are.
- **At the gate** (game/below/labyrinth.ts): only a keeper on watch in the hall (awake, unhurt, not
  fighting) greets the wanderer by name and takes the fee. With none at the table, the gate cannot
  be paid for, and walking into it says so. Coming out from the heart with no keeper there, the book
  and the purse wait until one comes on watch. The keeper on watch locks the gate again once the
  wanderer is out.
- **One dead:** another of the city's people is made keeper at the dead one's watch. It is someone
  who is about: an adult of 18 to 60, not of the watch, a stranger, a child, a beggar or one of the
  wanderer's own people. Word goes round the town. The worker is told (the `appointed` of a people
  request), and from then on places them at the gate for their watch, in the keeper's trade, while
  they keep their own home. The keepers as known, and those made keepers, are kept in the save.
- **Tests:**
  - The dungeon test now plays the labyrinth with a keeper of the town on watch, the gate shut with
    none on watch, and a cooper made keeper when the keeper is killed, kept in the save.
  - A new labyrinth test, on the default world, checks the three keepers with a watch each, one of
    them at the hall by day, by evening and by night, and a townsman made keeper keeping the watch at
    the hall.

## D4: Arenas, as built (9 December 2026)

- **Which cities** (`gen/arenas.ts`): a city of 25,000 or more keeps an arena eight times in ten.
  Among a warlike people (a bellicose outlook, or the warrior culture tradition), a lesser city does
  half the time, and a town of 6,000 or more one time in five. They are chosen after everything
  else, on a random stream of their own. The default world has 138, about three in four of its great
  cities, and no towns.
- **On the plan** (`towns/city.ts`): the largest ward within the city, not one already taken,
  becomes the arena. It is paved, with an oval of sand (the plan's `sand`) inside a ring of stone
  stands (two arcs, `stands`, with a gate at either end of the long way). The gladiators' school, a
  hall of role `arena`, stands along one side; its scene is where the games are offered. On the
  local map the sand is sand and the stands are stone walls (`local/chunk.ts`). The city view draws
  both.
- **The gladiators** (game/below/arena.ts):
  - Twelve to an arena, each with a name and an epithet ("Harold the Wall", "Leofric
    Quick-Knife"). Each fights in a style: sword and shield, the spear, the axe, two blades, or net
    and spear.
  - Each has a rating, and a record of wins, losses and kills. By rating they are tyros, fighters
    and veterans, and the best living one is the champion.
  - Winners grow better. The dead are replaced by new tyros, and only the last twelve of the dead
    are kept.
- **Fight days:**
  - **When:** once a week, on a weekday of the arena's own. Every fourth fight day is the grand
    games.
  - **The card:** three bouts, an hour apart from one o'clock. The grand games have five, a fight
    with a beast (a bear, a great boar, wolves or a wild bull), and a bout to the death between the
    two best below the champion.
  - **How bouts end:** most end when one side yields; some when one falls; now and then one dies of
    it. In a bout to the death the crowd spares the beaten one time in three.
  - **Unseen games:** games the wanderer does not see are fought all the same, up to the last
    half-year, and the records change.
- **Betting** (screens/arena.ts, the games over the school's scene):
  - On either side of a bout not yet begun, for 10, 50 or 200 copper.
  - The odds come from the two ratings (the chance of the first side winning is
    1 / (1 + e^(-(a - b) / 8))), with the house keeping a tenth.
  - Watching a bout takes half an hour and tells it in a few lines. A bet pays when the bout is
    fought.
  - The screen also shows the board of gladiators and the wanderer's own record.
- **Fighting** (the school's scene, then the local map):
  - **When:** on a fight day, between noon and seven, once a day, and not while hurt.
  - **The opponent:** the master of the games matches the wanderer against a gladiator of the
    wanderer's rank (a tyro to begin with), for a prize by rank: 30, 80 or 200 copper, and 600 for
    the champion. Two wins make the wanderer a fighter and five a veteran. A veteran with seven
    wins is matched against the champion, and beating them makes the wanderer the champion.
  - **The bout:** it is fought on the sand of the local map. The gladiator is a person armed for
    their style, with skill at arms as good as their rating, fighting with the intent `bout`
    (world/folk-fight.ts, world/strife.ts). They yield when their courage fails. The wanderer's
    blows in a bout are no assault.
  - **The end:** the wanderer wins when the other yields or falls. The wanderer loses by
    yielding, by falling, or by leaving the sand (30 tiles from its middle).
  - **What it brings:** a win pays the prize and is spoken of in the city (world/law.ts, `deed`).
- **To the death:**
  - **Who:** at the grand games, a fighter or better may fight a veteran to the death, for 1,500
    copper.
  - **The other:** does not yield. If they fall, the attendants finish them at the master's sign.
  - **The wanderer:** yielding, they are spared if they fought well (the other badly hurt) or if
    the crowd is kind (about one time in three). Otherwise they must fight on.
  - **The law:** the killing in such a bout is no murder (game/law/justice.ts).
- **The notice:** in a city with an arena, the master of the games' notice is on the board in the
  three days before the games (game/town/gossip.ts).
- **The save:** each arena's roster and records, the wanderer's record there, and the bets laid
  are kept (`arena`). A bout broken off by saving is not taken up again.
- **Versions:** generator version 13, local map version 32.
- **Tests:**
  - The arena test checks:
    - the roster and its ranks, and the same roster each time;
    - a fight day each week and the grand games every fourth;
    - the cards, the odds, and bets laid and paid;
    - the games fought while the wanderer is away;
    - the wanderer's bouts: won, a fighter after two, lost by yielding;
    - a bout to the death, with the prize and no murder;
    - the save.
  - The deep-on-foot test checks the share of great cities with an arena, and the sand, the stands
    and the school on a plan.

## D5: The endless dungeon, as built (9 December 2026)

- **Where** (`gen/endless.ts`): one in a world, or two when it has sixty cities or more, each a few
  kilometres (four to eight) out from a city chosen at random. They lie 2,500 km apart at the least,
  and none within 30 km of a cavern of the deep. Each has a name of its own ("the Endless Deep", "the
  Bottomless Stair", "the Stair Without End", "the Pit of X", "the Well of Ages"). Its stair is set on
  gentle ground near that spot (`towns/manager.ts`). The default world has two: the Bottomless Stair
  near Old Metropolis, and the Endless Deep near Golden Field.
- **Its levels** (`dungeons/kinds.ts`, `endlessLevels`):
  - Each level is made as one of the kinds of place below. The first is forgotten cellars; after
    that crypts, catacombs and cellars near the top, mines throughout, then warrens and natural
    caverns, more of them the deeper. By the thirtieth level they are mostly caverns and warrens.
  - Each level has its own random stream, so laying more levels below leaves those above as they
    were.
  - Every level is joined to the next by a stair. The ways down are kept within the part that every
    kind of level has, so that the level below can hold them.
  - Levels are named by depth and kind ("12th level: caverns"), and keyed as the kind of place they
    were made as.
  - From the fifth level down, a room now and then holds a forgotten cache of gold, more of it the
    deeper (`dungeons/key.ts`). Below the twelfth, the cache may hold a jewelled ring as well.
- **Laid as deep as the wanderer goes** (`local/under.ts`, `planEndless`; `local/chunk.ts`,
  `setEndless`):
  - Only the levels about the wanderer are laid: from two above their level to five below it (the
    first six when a visit begins; the first five before the game has asked, as in a fresh world).
  - The first level sits at a depth fixed for the place, three levels under the lowest ground within
    50 tiles of the stair. Every level after is one below the last.
  - When the wanderer comes within three levels of the last one laid, or goes far enough up, the
    levels laid follow them. The worker makes the chunks about the stair again, and the game keeps
    the old ones until the new come, so the level stood on is never lost meanwhile.
- **Made anew each visit** (game/below/endless.ts):
  - **A visit:** it begins at the stair on the surface and ends on coming back up it.
  - **Before going down:** the dungeon is made with a new seed, the changes made in it and what was
    left on its levels are cleared, and the wanderer goes down when the new chunks have come.
  - **What is said:** the first time, that it is said to have no bottom; on each later visit, that
    it is made anew, and the deepest the wanderer has been.
- **Harder and richer deeper:**
  - **The kinds of monster** (worker/fauna.ts): on the first two levels, only the lesser monsters
    (tier 1); to the fifth, tier 2 as well; below that, all. From the tenth level, the monsters of
    the deep are met as well.
  - **How many:** more groups the deeper (a level holds one more group for every fifteen levels of
    depth, and the most to a level rises by one every ten levels), and groups one larger every twelve
    levels.
  - **Treasure:** more of it deeper, as said above.
- **The deepest reached:**
  - At each endless dungeon, the deepest level the wanderer has reached is remembered, and spoken of
    every fifth level, and on passing the city's record.
  - The city keeps a record of its own, the deepest any have gone and come back (9 to 22, fixed for
    the place). Its notice board tells of it, and names the wanderer once they have gone deeper
    (game/town/gossip.ts).
  - The save keeps each dungeon's visits and deepest level, and a visit under way, which is laid
    again as it was on loading.
- **Versions:** generator version 14, local map version 33.
- **Tests:**
  - under-test checks five levels laid and all reached on foot, the levels above unchanged when more
    are laid below, the levels one apart, a window from the twenty-first level, a new seed making
    other levels, the kinds by depth, and the treasure deep.
  - The endless test checks:
    - in play: a visit begun at the stair, with the dungeon made anew first; the levels laid
      following the wanderer to the seventh level; the record and a visit under way in the save; the
      visit over on the surface; a second visit made anew;
    - in the default world: the two dungeons and their stairs, the way in over the first levels, a
      new visit made anew, and the levels laid as deep as asked.

## In the atlas (10 December 2026)

- **Labyrinths:** the gatehouse's stair down is marked on the city's plan with a maze icon
  (`dun-labyrinth`, from zoom 13.6), and opens the labyrinth's rings in the dungeon view, as a
  sewer's grate does. The city's title line names it ("its labyrinth, the Labyrinth of X"), and
  search finds it (type Labyrinth).
- **Arenas:** the plan draws the sand (`plan-sand`) and the stands (`plan-stands` on the plain plan;
  the illustrated plan builds them up as three stone tiers stepping out from the sand). The school
  is lettered as the plan's other notable buildings are. The title line names the arena, and search
  finds it (type Arena). The map key shows the arena.
- **Endless dungeons:** their stair is marked with an icon of a stair winding down into the dark
  (`dun-endless`, from the zoom at which caves show), and found by search with the block's other
  dungeons (type Endless dungeon). The dungeon view shows its first six levels as a first visit would
  find them, and says that it goes on without end. The title line of the city near it says that it
  opens nearby.
- **The map key** lists the labyrinth and the endless dungeon among the caves and dungeons.

