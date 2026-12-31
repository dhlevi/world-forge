# Navigating the world

How the player moves through the world at its different scales: walking the local map, travelling
the world map, camping, and visiting cities. Part of the design vision ([vision.md](vision.md)).
Each part is marked **Decided** (the user's design) or **Proposed** (a suggestion to agree or
change).

## Two scales

*Built so far (the travel map's base): the three scales, routes by chunk with costs by ground and
slope, travel with the clock running and stopping for arrival, the player, dusk and placeholder
events, and zooming in; see the README.*

**Decided.**

- **The local map:** the world in chunks of 1.5 m tiles, walked turn by turn (built in Phase 2,
  `packages/core/src/local/`).
- **The travel map:** a world map for fast travel between places, as in RimWorld and UnReal
  World. Travel can stop at any time and **zoom in** to the local map where the party stands.

**Proposed: one travel step is one chunk.** The travel map's grid is the local map's chunk grid
(96 m on a side), so zooming in loads exactly the chunk the party is in, and the chunks around it,
with nothing to reconcile between the two.

**Decided: travel runs on its own.** Click a place, choose Travel, and time ticks forward by
itself, in real time on the screen, until the player stops it, the party arrives, or an event
forces a stop. **Proposed:** the route follows roads and tracks where it can; the token moves
step by step with the clock running visibly (a few game minutes per real tenth of a second, with
a speed control); hunger, weariness, nightfall and weather are reported as they come and can be
set to pause travel.

**Proposed: travel time and cost.** Each step takes time by terrain (road, track, field, forest,
marsh, hills, snow), weather, season, the slowest member of the party and how loaded they are,
and draws on the physical day pool, food and water as walking would. Rivers are forded where
shallow, swum or crossed by bridge or ferry; mounts, carts and boats change speed and where one
can go (carts keep to roads).

## What the travel map looks like

**Decided (to refine in play): the atlas's style, drawn by the game.** The core already renders the world as
images in several styles (`render/tiles.ts`, `render/fantasy.ts`), and the illustrated town plans
draw every settlement (`towns/illustrate.ts`). The travel map would be those images, drawn by the
game's own renderer (PixiJS) at a few zoom levels, with the party as a token on top and the chunk
grid invisible beneath for movement and events. This keeps the look of a hand-drawn map, which
suits travel, and needs no second set of tile art. Tiles remain possible if the art direction
later prefers them; the travel rules do not depend on the look.

*Built* (backlog W8, 21 November 2026): roads show as far as they have been seen, in short steps
along each stretch, and a road is seen further than the land about it (half again the sight, at
least 1.5 km), so the road the party is on shows ahead of it (`components/TravelView.vue`).

**Decided: zoom levels.** Three fixed levels, not free zoom:

| Level | Shows | Used for |
|---|---|---|
| Country | About 10 km across: roads, tracks, fields, woods, streams, villages, every travel step | Short trips, hunting and tracking, finding a camp site |
| Realm | About 200 km: towns and cities, roads, rivers, mountains, borders | Most journeys |
| World | The whole world (the atlas's globe or flat map) | Voyages and seeing where you are |

Fixed levels keep each one drawn well and readable (the right labels and symbols at each),
and stop the map from becoming a zoom without end; the atlas itself remains for exploring the
world freely.

### Using the travel map, and the keyboard

*Built (from play, 28 November 2026; `components/TravelView.vue`, `game/travel/travel-ui.ts`,
`Travel.outlook`; `travelui-test.ts`).*

- **Names.** The map's looks are **Map** (the fantasy style), **Terrain** and **Biomes**. The local
  map is reached by one control, **Back on foot** (T; Z also works), and **Exit** saves and goes back
  to the title.
- **Keyboard only.** Every control has its key, shown beside it: Space or Enter travels or stops;
  1, 2 and 3 the scale (or + and -); M the map's look; [ and ] the pace; R the route (fastest,
  direct, keep to roads); N stop at dusk; A avoid rivers; C clear the route; H hunt for an hour;
  F find the party; Shift+C camp.
- **Go to (G).** A list of the places to go to: the places of the work in hand first
  (`Quests.destinations`: leads not yet followed, places to reach, the towns and lairs the tasks
  are about, the homes of people to be talked to where they are known), then the wanderer's camps,
  traps and signs of game, then settlements and lairs, each nearest first with its distance and
  direction; only what has been discovered. Typed letters filter it; the arrows, Page Up and Down
  choose; Enter sets the route (a settlement by its gate) or opens a sign's panel. While it is open
  it takes every key, so typing cannot open the inventory or leave the map. On the travel map G is
  this list; the inventory is on I.
- **Point (X, or an arrow).** A cursor over the map, moved by the arrows (Shift four times as far),
  the view moving with it near an edge. A line names what lies under it (a place, a sign, open or
  unknown country) and how far and which way it is from the party; Enter goes there, Esc puts it
  away. A sign's panel, opened either way, does its first deed on Enter and closes on Esc.
- **The journey at a glance.** With a route, the bar and the side panel say how far and how long
  (by the load carried), when the party arrives (today, tomorrow or on a day), and what to know
  before setting out: a stop at dusk short of the end, arriving after dark, rivers to ford, swim or
  raft, and no water carried on a way of more than four hours. With none, they say how to choose
  one. The side panel shows the ground the party is on in place of the local map's yard or street.
- **The log** (29 November 2026): a line said again within the last four lines and ten minutes (the
  weather turning back and forth) is moved to the end and counted ("The wind drops. ×2"), never a
  fight's lines (`Game.say`); the log folds to its newest line and back (L on the travel map, or
  its corner button anywhere), remembered in the browser.
- **The party's marker** is the city view's pennant on the travel map too (`game/draw/markers.ts`).

## Land and sea: caravans and voyages

**Decided:** voyages by sea and caravans by land share the one travel map, each with a process of
its own.

**Proposed.**

- **On foot or mounted:** the party moves step by step as above.
- **Caravans:** pack animals, carts and wagons, drivers and guards; slower, tied to roads for
  wheels, with animals to feed and water, goods to guard, tolls at borders and bridges, and a
  bigger target for bandits. Trading at each stop is the point.
- **Voyages:** passage on a ship between ports, or later a ship of one's own; the route follows
  the sea, with winds and currents (the generator already models both), storms, pirates, and
  landfall to resupply. Time aboard passes in days rather than steps; events at sea can zoom
  into the local map of the deck.
- **Rivers:** boats and barges on navigable rivers, between the two.

## Discovering the world

**Decided:** the world is explored and discovered. Regions travelled through show on the travel
map, shaded a little where they are out of sight now; undiscovered land is covered in cloud, as on
the map of Kingdom Come: Deliverance.

*Built:* cells of 768 m; a new game knows the country within 8 km of home; walking uncovers
about 400 m around the party; out of sight is dimmed; places and roads show only where
discovered; saved with the game.

**Decided: sight by terrain.** How far the party sees depends on the land it stands on.

*Built:* each travel step uncovers the land within a distance set by its biome (about 6 km on a
salt flat, 5 km on desert, snow and alpine ground, 4 km on grassland, 1.5 km in forest, under
1 km in jungle and mangrove), lengthened by how far the step stands above the country about it
(up to three times as far from a hill or ridge, at most 12 km).

**Proposed, to come:** weather (fog, rain, snow) and night shorten it; towers, lookouts and
peaks give the furthest views, and climbing a tree or a hill is an action on the local map.

**Decided: maps as goods.** Maps can be bought, found, copied, made and sold.

**Proposed.**

- **Buying and finding maps:** a map reveals the land it shows when read, without the party
  having been there. Maps are sold by traders, booksellers and chandlers, kept in libraries,
  colleges and monasteries (to be copied, at a fee or by favour), and found in ruins and on the
  dead.
- **Each map has a maker, an age and a reach:** a local map of a barony, a road map of a realm, a
  sea chart of a coast. Its quality follows its maker's Cartography and literacy.
- **Old maps are wrong:** a map shows the world as it was when drawn. The generator already
  knows abandoned villages, ruins and old names, so an old map shows a village that is now a
  ruin, a road that has fallen out of use, a ford that has shifted, a place under the name of a
  former realm. A poor map also misplaces things and leaves gaps. What the map says is drawn in
  the map's own manner until the party sees the truth, which then replaces it.
- **Making maps:** the party's own travels can be drawn up into a map (time, paper and ink, and
  the Cartography skill), which can be sold to traders, guides and lords, or given in a quest.
  Fresh, accurate maps of little-known country sell for most; a trader buys what he does not
  already know.
- **Guides and pilots** know their country as a map in their heads: hiring one shows the way and
  reveals the land as the party goes.

### Making maps

**Done** (backlog N63, 31 December 2026; `actors/items/charts.ts`, `game/travel/survey.ts`, `screens/chart.ts`; `scripts/survey-test.ts`). *Proposed numbers, to tune in play.*

- **Surveying** (Y on the travel map) wants a **mapmaker's case**: paper for eight sheets, ink, a rule and a compass; 45 copper at the cartographers' hall or a library, and now and then in a market. The way takes half as long again, down to 15% longer for a good hand. Each hour is a use of Cartography, and how it goes says how true that hour's ground is set down. A better hand also sets down more of what is in sight; dark, fog and rain cut it as they cut sight. It goes on aboard a ship or with a caravan at no cost in time, and close about one on foot.
- **Drawing** is done from the case, in the inventory, anywhere on the local map above ground. It draws what has been surveyed about where one stands; stopped, it can be gone on with.

| Map | Reach | Ground surveyed first | Work | Worth, rough to fine |
| --- | --- | --- | --- | --- |
| Simple | 10 km | 80 km² (about a day's walk) | 2 hours, 1 sheet | 30 to 60 |
| Traveller's | 60 km | 250 km² | 6 hours, 2 sheets | 105 to 210 |
| Detailed | 30 km | 700 km² (about a week's) | 14 hours, 3 sheets | 340 to 675 |

- A traveller's map also has all the country the wanderer knows, surveyed or not. Worth falls for one with little on it.
- **Opened,** a map is a window of its own: its ground as the travel map draws it, under cloud where it has nothing. What was not known of it is uncovered for good.
- **Bought:** all three sorts at the cartographers' and adventurers' halls, the first two at a library, and one or the other now and then in a market; of the country about, truer where they are dearer. A traveller's shows the roads and the settlements. The less true a map, the more of it is left out, a valley at a time.
- **Found:** an old map can be opened too: a rough one of somewhere 15 to 60 km off.
- **Sold** near their worth to the halls and libraries, and for less at a market. A town that has had the same ground of the wanderer once gives 15% for it.
- **Given** to the cartographers' hall, one of one's own making is standing with the guild (4, 10 or 22, by its truth) and a piece of work toward a rank.
- **Wanted:** the halls, libraries and universities post for a simple map or better of the country about a town, true enough to go by, its middle within 8 km.

**Not done:** old maps that are wrong rather than only wanting; a sea chart of a coast as a sort of its own; copying a map; guides.

**Decided: rumours and directions.** People tell the party of places they have not seen.

**Proposed.**

- **A rumour or a direction marks a place on the map** (a name and a rough spot, shown as a
  faint mark with a ring of doubt) without lifting the cloud. "Two days north along the river,
  past the mill" narrows the ring; a drunk's tale leaves it wide.
- **Asking the way** is an action in a village or an inn, or of travellers on the road: the
  answer depends on how far the place is, how well known, and the speaker's own travels, and
  some answers are wrong or out of date.
- **Rumours carry news** as well as places (see the rest of the world below): a lair, a ruin
  with treasure, a war, a sickness, a market short of salt. Quests begin from them.
- **The mark firms up** as the party comes near it, or turns out to be false.

**Decided: the starting map comes from the character.** Background, character creation and
occupation set what the character knows of the world at the start.

**Proposed.**

- **Everyone knows home:** the country around the place of birth and of the last years (the
  8 km of today, more for a rural life spent roaming).
- **Occupations add their own knowledge:** a peddler or carter knows the roads and market towns
  of a region; a sailor or fisher the coasts and ports; a soldier the places of past campaigns;
  a pilgrim the road to a shrine; a hunter or forester a wide stretch of wild country; a scholar
  or clerk owns a map or two (with their errors); a noble knows the realm's seats by name.
- **Some knowledge comes as rumour only:** places heard of but never seen are marked, not
  uncovered.
- **The quick start** draws the same from its random background.

## Following a road (23 December 2026, from play)

**Done** (backlog N44; core `local/way-net.ts`, `game/travel/wayfaring.ts`, `game/travel/fingerposts.ts`; `scripts/wayfaring-test.ts`).

- **W on the travel map** asks which way, of the roads and tracks where the party is: each by its direction, with the nearest
  place along it, the nearest town beyond and the nearest city beyond that, and how far. Chosen (arrows and Enter, or a number),
  the party goes on by itself until the road forks, comes to a settlement or ends, and is asked again, the way it came last.
- The tracks that leave a road for the villages do not stop it: each is told of as it is passed. Along a track, the road it joins is a fork.
- At a settlement the first choice is to go into it; the rest are the roads out of it.
- What stops any journey stops this one (dusk, travellers, a river too deep); Space goes on.
- **Fingerposts** stand beside every fork, and beside each way where it leaves a settlement, with an arm for each way naming the
  same places and distances. One come by within three paces is read in the log; Shift+X or looking reads it again. The names are
  in the land's script, made out as well as the wanderer reads it, and one name read tells the country's name. In a land cursed with wandering
  roads they say something else each time.
- Villages are named within 30 km by road; towns and cities within 500 km. Some of the world's roads end at water: there the way ends.
- A village's track that ran into the next 1° block used to stop at its edge, on both maps; it now runs on.

## Events on the road

**Decided.** Travel can trigger events that force a zoom in (other travellers, and so on).

*Route choices* (backlog T2, 21 November 2026; decided: all four; core `local/travel.ts`): the
travel bar chooses how the way is found: Fastest (the quickest by the ground), Direct (as straight
as the land allows, slower over rough ground), or Keep to roads (roads and tracks wherever they
go); and Avoid rivers goes round fords where there is a way. Changing a choice finds the way again
from where the party stands. *Deep rivers* (backlog T3, 22 November 2026; core `local/travel.ts`,
`rules/crossing.ts`): a river is forded up to 24 m across; from there to 120 m it is too deep to
ford but can be swum or rafted; wider, it blocks, as the sea and lakes do. Roads bridge them all.
A swim costs a route eight hours' worth on top of its time, so the way goes round by a bridge or a
ford within that detour; with Avoid rivers it never swims. Where it must, the party stops at the
bank and the travel bar offers **Swim across** (Swimming, harder laden and in the cold: across and
soaked through; a near miss across but far downstream and spent; a failure turns back; a fumble is
swept away half drowned and bruised, and the river takes what was held or strapped to the pack)
or **Build a raft** (an axe or a hatchet and wood about; Survival, with rope or else withies, and
Carpentry: about two hours, then poled across with the load kept dry; a failure wastes the work and
a fumble breaks up midstream). A river wider than one step is crossed at one go. *Proposed numbers,
to tune in play.* *Robbers* (combat.md, stage 4): a band's danger is greatest within a
day's walk of a town (more of a city) and falls off beyond, to little in the deep wilds; Tracking
or Survival may see a band lying in wait first, stopping the journey short so the party can go
round it. *Below the land,* the weather panel shows the rock and the light carried, and the air
keeps near 11°C whatever the weather above.

**Proposed.**

- **Each step rolls for events** by where and when: the region's danger (war, banditry, the
  bestiary of that land, curses), roads or wilds, time of day, weather, and how visible the party
  is (size, fire, mounts). The storyteller (see the vision's quest generator) paces them so quiet
  journeys stay quiet and trouble comes in turn.
- **Some events force a zoom in:** an ambush, an animal attack, a storm that drives you to
  shelter. The local map opens with the event already set up (attackers placed, travellers on the
  road).
- **Others offer a choice** from the travel map: travellers on the road (talk, trade, pass by,
  avoid), a column of soldiers, smoke on the horizon, a wayside shrine, a body in the ditch. A
  choice can lead to a zoom in or be dealt with from the map.
- **Discoveries** appear as the party passes near them: villages, ruins, caves, lairs and
  landmarks the generator has placed, marked on the map once seen.

## Hunting and tracking from the travel map

**Decided.** Travel should allow hunting and tracking, as in UnReal World.

**Proposed.**

- **Wildlife lives in the land** as a density per kind (from the region's bestiary and the
  biome), not as individual animals far from the player.
- **Signs appear as you travel:** each step, Tracking, the senses (sight, hearing, smell) and
  how quietly the party moves decide whether signs show (tracks, droppings, a carcass, a sighting
  at the edge of a wood), with how fresh they are.
- **Following tracks** is done step by step on the travel map, each step another tracking check,
  until the animal is close; then the local map opens with the animal there and the hunt plays out
  in turns.
- **Traps and snares** can be set from the travel map and checked on a later visit, as in
  UnReal World.
- **Foraging and fishing** work the same way: a travel-map action with time spent and the
  region's flora and waters deciding what is found.

## Camping

**Decided.** The travel map has a camping option for you and your party, as in Owlcat's
Pathfinder games, so resting does not require zooming in.

**Proposed.**

- **Making camp** chooses a site (shelter, water and firewood nearby, a hidden spot or a
  visible one), then the night's tasks for each member of the party: keep watch, gather wood, cook,
  tend wounds, mend gear, hunt or forage nearby, rest. Each task uses the same skills and pools as
  on the local map, worked out in summary.
- **Sleep and recovery** follow the character rules (sleep debt, day pools, wounds, illness),
  helped or hindered by shelter, fire, warmth, food and weather.
- **The night can be interrupted:** a night event (animals at the stores, thieves, a storm, a
  stranger at the fire) zooms into the local map with the camp laid out (fire, bedrolls, tents,
  tethered animals) and the watch awake.
- **A camp can be kept** for several days as a base for hunting or work, and can grow into a
  homestead.

*Built (a first pass; `game/camping/camp.ts`, `game/camping/`, `screens/camp.ts`; numbers proposed, to
tune in play):*

- **One camp, from either map.** Shift+C (or Camp on the travel map) looks about for a site: on
  foot within about 60 m, from the travel map within about 120 m (the local map there is made
  first). Up to five are offered: where you stand, the best all round, the most sheltered, by
  water, and the most hidden, each described in words (shelter from the wind by the trees, rocks
  and walls close by; wood by the trees and brush about; the nearest water; how hidden, by how
  little can be seen from it and how far from a road or path). The camp is laid out on the local
  map (a fire ring, a woodpile, a bedroll if a blanket is carried, the shelter, the snares) and
  kept in the save; within 3 km, the camp screen offers to go back to it.
- **Wood and fire.** Gathering wood (an hour, Survival) brings in more where the land is wooded
  and with an axe or hatchet; it is stacked on the woodpile, as is firewood carried. Lighting the
  fire needs flint and steel (Survival, harder in an exposed spot). A fire burns about 1 kg of wood
  an hour, warms those within a few steps (up to 10°C, more in a sheltered spot, less in deep
  cold), and burns out unless tended (waiting at the camp until evening keeps it fed; asleep, only if the night
  plan says so, from the woodpile, at a small cost to sleep).
- **Shelter.** A carried tent (20 minutes), a windbreak (40 minutes, Survival, where there is wood
  to build with) or a lean-to (2 hours, Survival with Carpentry helping, and a blade). Each adds
  warmth (tent 5°C, lean-to 3°C, windbreak 2°C) and better sleep; the tent and lean-to keep off
  the rain.
- **Food from the land.** Foraging (an hour, the better of Survival and Herbalism) finds what the
  season and the land give: greens, roots and mushrooms in spring, berries in summer, nuts,
  mushrooms and berries in autumn, little in winter, and now and then healing herbs. Snares
  (Trapping, a quarter hour each, up to six) are set on runs with cover about the camp, and may
  hold a rabbit when walked, by how well each was set, the land and the time. Roots, mushrooms
  and rabbit are better cooked: eaten raw they give half as much and an unpleasant moodlet.
- **The night.** From 18:00 (before then, wait until evening, keeping the fire in), the night is
  settled in one step: cook up to two meals at the fire (raw food first), mend one worn thing,
  keep watch for up to four hours, and keep the fire in; then sleep until seven. The site's
  shelter and the fire add to the bedding (blanket or ground) and to warmth.
- **What the night brings** (placeholders until creatures and people roam the map; about one
  night in three): animals at the food (kept off by a fire or the watch), rain (kept off by a
  tent or lean-to; otherwise soaked, and an unwatched fire put out), a stranger (welcome at the
  fire on watch; otherwise perhaps a theft, more likely at a site in plain view), and wolves
  (kept off by the fire or the watch; otherwise a sleepless night).
- **Striking camp** packs the tent, takes up the snares (with anything in them), puts out the
  fire, and leaves the ashes.

## Cities and towns

The user's idea: cities reached through a **travel map of the city with menu choices**, as in
Darklands, zooming in on a place for combat, scouting and so on, to keep the volume of people in
a city of 50,000 contained, with an artistic city map.

**Decided (to refine in play): a city view first, the streets always there to walk.**

*Built (a first pass):*

- **Settlements on the travel map:** at the Country scale, every discovered town, city and
  village is drawn as its own plan (walls, streets, buildings, fields).
- **Arriving:** travelling to a settlement makes for its way in nearest the party (a gate in its
  walls, or where a road reaches its edge) and stops there, never in a building. Zooming in
  anywhere puts the party on open ground out of doors.
- **Towns and cities open the city view; villages open straight onto the local map.** A journey
  on the travel map that ends anywhere inside a town or city opens its city view, and so does a
  new game begun in one. On the local map, V opens the city view of the town the party is in;
  walking in on foot stays on foot.
- **The account on arriving** (`worker/sites.ts`, `townAccount`): arriving opens the view with a
  short account of the place, put aside with a button: what it is and how it is ruled, its
  peoples, how it fares (wealth, streets, order, and why), its watch, its realm's trade, a war, a
  holy place or a university, and how the wanderer stands there (wanted, or their regard).
- **The city view:** the illustrated plan, panned and zoomed, with the places of note marked:
  gates and ways in, markets, inns, taverns, temples, the keep, guilds and orders, halls,
  workshops and shops, the docks, and districts (from the generator's labels). The party is
  marked by a pennant over a gold token, drawn above the places and their names. Going to a place
  walks the marker there along a dashed line while the clock runs (`screens/stroll.ts`), at a
  pace of Slow, Steady or Brisk (2, 6 or 20 game minutes each second); the walk can be stopped
  (the party then stands at the nearest place), hurried to its end, or turned toward another
  place on the way, and it waits while a shop or lesson is open. Each place has a short menu scene: a meal, a room for the night
  or news at an inn, a drink at a tavern, prayer at a temple, a look at the goods in a market or
  shop (trade to come), looking around, walking in on the local map at that place, or leaving by
  a gate onto the travel map.

*The city view as rebuilt (29 November 2026; `screens/city.ts`, `screens/place-scene.ts`,
`screens/scene.ts`, `game/travel/streets.ts`):*

- **The plan** has the town's name on a banner (the atlas's title scroll, in its blackletter),
  its districts labelled, and its sewer grates and catacomb stairs marked.
- **The list of places** is a panel on the left, by kind. The arrows move along it, a letter
  jumps to the next place whose name begins with it, Enter goes there (or opens its scene when
  the party is there), Space opens the scene of the place the party stands at, and Esc leaves.
- **Walking follows the streets:** a walking grid of the plan (cells of 3 m, 4 m in the great
  cities; buildings closed, streets cheaper) gives the way and its length, drawn as a dashed
  path; the walk's minutes come from that length. Places inside buildings are reached by their
  doors.
- **A place's scene** opens as a popup over the plan, with a placeholder picture by the kind of
  place, its offers as keyed choices, and Esc to close it and return to the plan.
- **On foot**, Enter (or Shift+V) at a place opens the same scene over the local map, in villages
  as well as towns, and a keeper's talk offers "What is to be had here?", which opens it too.
- **Picking up** in the inventory lists the ground beside the wanderer as well as underfoot, by
  side (north, south-east and so on), and the contents of a container on the ground can be taken
  one by one.

- **The city view:** entering a city or large town opens its illustrated plan (the atlas's
  illustrated style), with its quarters and its places of note: gates, market, taverns and inns,
  temples, guildhalls, the keep, the docks, workshops, the homes of people you know. Places are
  chosen from the map or from Darklands-style menus, and moving between them takes time by
  distance.
- **Visiting a place from the menu:** shopping, eating and drinking, finding work, taking
  lodgings, asking around, busking in a square, praying, are done as menu scenes with text and
  choices, without the local map.
- **Zooming in:** any place, or any street, can be opened on the local map (for a fight, a
  chase, a burglary, scouting, or just to walk), with that part of the city and its people there.
  Villages and small towns open straight onto the local map.
- **People in the city:** only the people present where the player is are made in full: the
  household of the building, the staff and customers of a shop, the crowd in a square, drawn from
  the generator's residents and the time of day. The rest of the city lives in summary (its
  households, trades, prices, rumours and troubles), which keeps a city of 50,000 manageable.
- **Where the line falls** between "city view first" and "walk straight in" (by population, or
  for walled towns only) is a choice to make in play.

## Mountain passes

**Done (30 November 2026).** The atlas marks the passes where the roads cross the mountains. Each
is laid out on the local map where the road meets it (`core local/under.ts`, `planPass`), and the
wanderer simply walks into it, as into a grove.

- **The shelf:** the trail runs over a shelf of gravel (of snow, on a high pass) laid at the
  land's smooth height, so it climbs and falls with the mountain but never in a step the wanderer
  cannot take. Where the way goes through the rock, it runs as a tunnel.
- **On the way:** a stream crossed by a rope bridge or a ford of stones, boulders, cairns marking
  the trail, the ruins of an old wall, a wayside shrine, and on many passes a waystation: a stone
  hut with a door, a hearth and a bed ("{the pass}: the waystation"), and a campfire outside.
- **Its creatures:** the pass's places hold the animals of the mountain, as a grove's rooms do.
- **On the travel map:** a saddle marker ("a pass over the mountains"), with the pass's layout
  (the shelf, the trail, the bridges and cairns) drawn as a grove's is. Passes are listed under
  **Passes** among the places to go, and the keyboard cursor names them.

**Crossing the mountains** (30 November 2026; core `local/travel.ts`, `wildness`). Every pass
lies on a road, so a route over the mountains is a route by a pass. Off the roads and tracks,
mountain ground is **wild**: above 1,800 m, or in alpine country (scree, rock and cliff), and
**high** above 2,600 m or on ice (snow, ice and thin air).

- **Slower:** wild ground is walked at a little over half its biome's pace, and high ground at a
  third; a slope steeper than 30 % off the ways is a scramble, slower still the steeper it is.
- **The route avoids it:** but for the most direct route (chosen knowingly), each step of wild
  ground costs the search half an hour beyond its minutes, and of high ground two hours, so the
  quickest route takes the road over a pass when there is one within a day's detour. When the
  straight way crosses wild ground, the search looks some 25 km either side of it for that road.
- **The journey ahead** warns of it: "1.2 km over high, snowbound mountain with no path: slow, and a
  fall is likely".
- **Dangerous:** each step of wild ground tires the wanderer, and is a Climbing check (harder high
  up and on a steep slope; climbing spikes and a rope help). A failure costs half the step again,
  turning back to find another way; a fumble is a fall on the scree (1.5 to 4.5 m) or, high up,
  through the snow onto the rocks (3 to 9 m), halved with a rope.

## Special ground

**Done (1 December 2026; backlog R1, local-map version 15).** The world's special ground (core
`gen/special.ts`: volcanic country, glaciers, mushroom forests, canyons and cliffs) is laid on the
local map (`core local/chunk.ts`, `specialCover`). Each tile takes its special ground from the same
world cell as its biome, so it meets the ordinary land in the same ragged edge as one biome meets
another.

- **Ash lands:** grey ash underfoot, dead trees, a little scrub and stones.
- **Lava fields:** black lava rock, with ribbons of **molten lava** that cannot be walked and light
  the land about them, and a **thin crust** beside them that can be crossed but may break
  underfoot (a burnt foot, 7 in 100 steps). Bridges of cooled crust cross the ribbons, so that no
  part of a field is walled in.
- **Volcanic ground:** dark volcanic earth under the biome's own plants, and more boulders.
- **Hot springs:** pale sinter with steaming pools of hot water, fumaroles crusted with sulphur, and
  **geysers**. A geyser erupts for two minutes every forty to eighty minutes, each to its own time;
  anyone beside it then is scalded, and an eruption in sight is told.
- **Glaciers:** bare ice with snow lying in patches, and **crevasses** in lines across the ice:
  open where the ice is bare, **hidden** under the snow. A step onto a hidden crevasse may break
  through (35 in 100): a good Survival check throws the wanderer back to safety; otherwise a fall
  of 3 to 9 m (halved with a rope) and a Climbing check to get out, slow if it fails. Either way
  the crevasse is open from then on.
- **Mushroom forests:** pale mycelium underfoot, giant mushrooms in place of most trees, and
  **glowing fungus** that gives a little light at night.
- **Canyons and cliffs:** the land's terraces (see *Local relief* below) all along them and three
  times as tall, with rock faces of banded red sandstone in a canyon (bare rock along cliffs): the
  canyon floor follows its river, and its walls are climbed as any rock face is.
- **What it is like** is told on first coming onto each kind of ground (at most once in six
  hours).
- **On the travel map:** special ground is slower to cross off the ways (lava fields and canyons
  by half again, glaciers by half, ash and cliffs by a third, hot springs and mushroom forests by a
  fifth), and a wild step on a glacier falls into a crevasse rather than down the scree.

`apps/game/scripts/land-test.ts` checks each kind on a real world, and the hazards in play.

## The rest of the world

**Decided.** While the player travels, the world moves on in summary rather than in detail:

- **Near the player** (the chunks loaded on the local map), everything is simulated in full.
- **In the region**, people, prices, weather and events advance in coarse ticks (hourly or
  daily): a market's stock and prices, a sickness spreading, a war's front, travellers and
  caravans on the roads as numbers rather than people.
- **Further away**, news is all that matters: events happen at the realm level (a battle, a
  succession, a plague, a famine) and reach the player as rumours, late and changed.
- **On arrival**, a place is brought up to date from its summary before it is shown.

## How the local map is drawn: levels, trees and roofs

*Built: phase 1, the tileset format (several sheets, stand-ins, animation, sprites larger than a
tile) and the decoration layer (see apps/game/TILESET.md); phase 2, levels, with local relief in
the map generator (see below); phase 3, soft edges between kinds of ground; phase 4, trees across
levels; phase 5, top-down walls, doors and furniture; phase 6, the character sprite; phase 7,
seasonal frames; phase 8, roofs.*

**Decided: a top-down map.** The local map stays top-down, as in RimWorld and Dwarf Fortress, which
suits turn-by-turn play: walls, doors, furniture and floors are drawn straight down, with a darker
lip on the south side of a wall to give it some body. Characters, animals and small objects may
rise a few pixels above their tile; nothing is drawn at a three-quarter angle across other tiles.

**Decided: height becomes levels, as in Dwarf Fortress.**

- **A level is 3 m**, one storey, so that cellars and upper floors line up with the levels of the
  land. The local map already stores the height of every tile (metres); a tile's level is worked out
  from it, so the world's data and its fingerprint do not change.
- **Ramps and cliffs** are worked out too: beside a tile one level higher, the ground is a ramp and
  can be walked up (a little more slowly); where the difference is two levels or more, it is a
  cliff, which blocks the way. Walking into a rock face says how high it is; walking into it again
  climbs it, up or down, by a Climbing check (harder for a higher face and a heavier load): a
  success gets there, a near miss gets there slowly, a failure finds no way, and a fumble is a
  fall.
- **Decided: local relief in the map generator** (local-map version 3). The world's terrain alone
  is smooth at this scale (neighbouring tiles differ by a metre at most), so the generator adds
  relief: terraces with risers, gentle banks in mild country, narrowing to rock faces of a level or
  more where the land is rugged (mountains, mesas). It comes in patches, more where the land is
  steep and by how rugged the biomes there are (blended smoothly, so it does not jump where biomes
  meet); it fades out round settlements and near water, roads keep an even grade through it, and
  every building stands on one level floor. Rock faces are bare rock or scree. *To tune in play:*
  how much relief, and how often cliffs (about 0.1 to 0.4% of tile edges in alpine country now).
- **Decided (after measuring the land): the surface view.** The land at tile scale is gentle, so
  drawn strictly as slices every gentle rise would be a wall of earth hiding the field beyond it.
  Instead the open land is drawn as **one surface**, whatever its level: ground lower than the
  wanderer's is darker, a level at a time, and a line marks every change of level (a thin line
  for a ramp, a heavy one for a rock face).
- **Slices for looking up and down.** `<` and `>` look up and down a level at a time (up to four)
  without moving, as in Dwarf Fortress: ground above the slice is drawn as solid earth, ground
  below it is seen through the open air, darker the further down. Moving, or Esc, comes back to the
  surface. Upper floors, cellars, caves and the tops of trees will be seen this way.
- **Sight follows height:** a tile is seen only if no ground between rises above the line from the
  wanderer's eyes (1.6 m up) to it. From high ground the wanderer sees over lower ground; a ridge
  or the top of a rock face hides what lies behind it; a low bank hides nothing.
- **Saves:** while there is only the surface, the wanderer's level is always the ground's, so
  nothing more is saved. Changes made on other levels (digging, upper floors) will need the save to
  record a level for the wanderer and for each change, and an upgrade of older saves, when they
  come. Saves made before local-map version 3 load with a note that places may have changed a
  little.
- **Later:** cellars, upper floors, caves and dungeons as levels above and below, joined by the
  stairs, ladders and openings already in the tile list.

**Decided: trees across levels**, as in Dwarf Fortress's tilesets.

- On the ground level a tree shows its **trunk and roots**; on the levels above, its **branches and
  leaves**. Old trees may have trunks two tiles across.
- A tree's shape is **worked out from its kind, its age and its position**, so nothing more is
  saved.
- On the ground level, the ground under the leaves is **lightly shaded**, so that a forest still
  reads as a forest when only its trunks are on the wanderer's level.

**Decided: roofs are an option** (Shift+R in play, kept in the save): *Always off*, *Always on*,
or (the default) *On unless the wanderer is inside*. *(Built.)*

- **What a roof is.** Every building has one, worked out by the map generator from what the world
  already holds, so nothing more is saved: its footprint, its ground floor's height and the
  roof's height above it (the building's storeys), its shape (gable, hip, flat, cone, dome) and
  material (tile, slate, shingle, thatch, flat, turf), chosen by its climate and use as the atlas's
  town pictures choose them, and its ridge along the building's longer side.
- **Drawn from above** by planes: slopes facing north, east, south and west, the ridge, flat, a
  peak; lit from the north (slopes facing north lighter), with the eaves where the roof ends.
  Roofs cover the furniture beneath; a figure standing south of a building is in front of its
  roof's edge. Roofs change neither movement nor sight.
- **Auto:** the roof of the building the wanderer is in is hidden; another building's roof is
  faded over any of its inside in sight through a door or window, rather than vanishing.
  Remembered buildings keep their roofs.
- **Buildings of more than one storey.** On the surface a roof is drawn at the top of its
  building, however many storeys. Looking up and down, a roof shows in the slice at its own level
  (darker below it), and slices between a building's ground floor and its roof show its outer
  walls round a dark, unexplored inside until upper floors are made. When they are, being on an
  upper floor hides one's own roof and shows that floor.
- **Later:** a building's lower wings with roofs of their own (the generator gives one roof per
  building now).

**Proposed: the art.** 16 × 16 tiles, in the manner of the classic pixel-art RPG packs for ground,
water, crops, decorations, small objects and characters; trees (trunks, branches, leaves) and walls
need art made for the top-down, level-by-level style, as packs drawn at a three-quarter angle do
not fit it.

**The plan.**

1. **Tileset foundation:** several sheets, stand-ins for tiles without art, animated frames, the
   decoration layer, sprites larger than a tile. *(Built.)*
2. **Levels:** local relief; levels, ramps and cliffs from height; moving between levels and
   climbing; sight across levels; the surface view and slices; looking up and down. *(Built.)*
3. **Ground blending within a level:** soft edges between kinds of ground (corner-based frames by
   terrain group and drawing order), and an edge line where the level changes. *(Built: nine
   terrains, from deep water up to snow, each spreading a ragged edge over those before it, on a
   grid offset by half a tile. Edge frames can be drawn in the tileset (`edge_grass#5`); where
   they are not, they are made from each tile's own art, so any tileset blends from the start.
   Paving and floors keep straight edges, and so does a change of level.)*
4. **Trees across levels**, with the ground shaded under the leaves. *(Built: seven kinds with
   their own heights and crowns (round, a cone narrowing upward, a tuft of fronds, bare);
   young, grown and old trees; old broadleaf and jungle trees get trunks two tiles across where
   there is room (local-map version 4); roots about the foot; trunks, branches and leaves on the
   levels above, seen with < and >; and a tree's age and height when it is looked at. Until a
   tileset has trunk art for a kind, its picture of the whole tree is drawn on the ground as
   before.)*
5. **Top-down walls, doors and furniture.** *(Built: walls seen from straight above, with a face
   on the south where nothing joins there; doors, gates and windows lying across the wall the way
   it runs (gates join palisades and fences too); long furniture (beds, benches, tables, counters,
   shelves, rugs) joining its own kind, a bed with its pillow at the head; and a short shadow cast
   south by walls and other tall things. The placeholders are drawn this way, and TILESET.md
   tells the artist how.)*
6. **The character sprite**, with the way it faces. *(Built: figures in the tileset by facing,
   standing and walking (a figure drawn facing east only is turned about for west); the wanderer
   faces the way they last moved or turned to; a single step is shown as a short walk from tile
   to tile with the view following; without art, a placeholder person in the wanderer's own skin
   and hair. Later: other people and creatures as figures, clothes and gear shown on the figure.)*
7. **Seasonal frames** (autumn leaves, snow), preferred to tinting where they exist. *(Built: any
   frame may be drawn for a season or for snow lying (`grass@autumn`, `grass@snow`); snow's frames
   are used first out of doors when it lies, then the season's, then the plain frame tinted as
   before. Snow lying on ground with no snow frame is a white cover, and when it lies deep the
   snow tile itself; edges made from a tile's art use its season's art too.)*
8. **Roofs**, with the option above. *(Built.)*
9. **Interiors on the tile grid** (local-map version 5, `packages/core/src/local/interior.ts`).
   *(Built: a floor plan drawn with thin walls is squeezed onto tiles where a wall is a whole tile
   thick, which left doors in the middle of rooms, furniture blocking furniture and rooms with no
   way in. Each building's ground floor is now laid out again on the grid: rooms too small to
   stand alone join a neighbour; walls between rooms run straight; every door stands in a frame
   (wall on both sides, floor or open ground across it) with none beside another opening; a way
   in opens onto clear open ground (not into a neighbour's wall, a town wall or a tree, and the
   ground outside every door is kept clear); every room is reached from a way in; and furniture
   is placed from the plan's positions only where it leaves every free tile reachable and has a
   free side to be used from, no more than two fifths of a room blocked. What does not fit is
   left out. The atlas still draws each building from its own plan, so its picture of a house
   may differ from the game's tiles. `apps/game/scripts/interior-test.ts` checks the rules.)*
   *(Room to move, 30 November 2026; backlog B1, local-map version 13: in a room of 20 tiles or
   more the ways between its doors and stairs are kept two tiles wide; a table, bench or other
   piece in the open leaves no gap of a single tile between itself and a wall or another piece,
   and nothing placed after it leaves one; a room of 14 tiles or fewer is blocked by furniture on
   no more than three tenths of its floor; a room cut off behind a double wall gets a way through
   it, and a sliver that still cannot be reached is walled up. Over the towns of a test world the
   free floor went from 77 to 80 in a hundred, the tiles squeezed between furniture or walls on
   both sides from 30 to 25 in a hundred, and the rooms that could not be reached from 31 in 9,200
   to none.)*
   *(Homes on the tiles, 1 December 2026; backlog B1, local-map version 14: a cottage, farmhouse,
   town house, cabin or hut with no more than 110 tiles of floor is no longer squeezed from the
   atlas's plan but planned on the tiles themselves (`packages/core/src/local/home-layout.ts`).
   The front faces the nearest street, with the door in the middle of that side and windows beside
   it. A house of a single room keeps one room; a deeper house has its main room at the front,
   cut at a half to three fifths of its depth, and one or two rooms behind it (a bedroom, a
   kitchen, a pantry or a store, by the kind of house and whether it has an upper floor); a
   shallow, wide house sets its rooms side by side. Every room is a rectangle, so the walls
   between rooms run straight from wall to wall and leave no lone blocks. Upper floors are one or
   two bedrooms, attics hold straw beds among crates, and cellars hold the stores. Each room is
   furnished for its use. In every building, a bed is now at most two tiles, one tile wide (a
   double bed included), with its head against a wall; no bed stands beside or end to end with
   another, since beds drawn together join into one; beds count against the share of a room that
   furniture may cover. A chair or stool is placed only beside a table, and a bench beside a table
   or against a wall; a seat with neither is left out.)*
   *(Ways through the towns; inns, taverns and mansions on the tiles, 8 December 2026; local-map
   version 29, generator version 10: from play, yards and gaps closed in by houses, back doors on
   them, inns and taverns too small to be taverns, mansions all hall and no rooms, and the miller's
   household standing outside the mill.*
   - *Ways through (`local/pockets.ts`): a town's buildings are laid on the tiles as the local map
     lays them (turned square to the grid); open ground not reached from the edge of the town is a
     pocket, and each pocket of four tiles or more is opened by leaving out the smallest ordinary
     house between it and the ground that is reached (or, deeper in, the smallest about it). Named
     and notable buildings stay. No outer door is put onto the small gaps left (`blocked`). A
     citadel's curtain has a gate on the side nearest a street or road, and its inner ward a gate
     facing the bailey, with no range built against either. The plans the city view draws, and the
     homes of the wanderer's people, are the local map's (`LocalWorld.planFeatures`). In the largest
     city of the test world, the outdoor ground reached went from 89 to 99.5 in a hundred, and the
     outer doors onto ground no one could reach from 337 to 10.*
   - *Inns and taverns stand in the larger buildings (the largest fifth, and 120 m² or more), and
     take in the house beside them in their row where that gives room (to about 180 m² for a tavern,
     200 to 260 for an inn); a village's inn is the largest house near its middle. They are laid
     out on the tiles (`local/large-layout.ts`): the taproom across the front, with the bar along
     its back wall, the hearth, and tables with benches and stools; behind it the kitchen, a back
     room (where the dice are played: backlog N5) and a store, or bedrooms where there is no floor
     above; upstairs a landing through the middle with guest rooms (an inn) or the household's
     bedrooms (a tavern) either side.*
   - *A mansion (now 150 m² or more; a smaller house of the rich quarter is a well-to-do town
     house, its household comfortable, without servants) has an entrance hall from the front door
     through the house, four tiles wide, with the parlour, dining room, study, kitchen and pantry
     off it (a narrower one, the hall along one side); upstairs a landing with the master bedroom
     and bedrooms off it.*
   - *A mill has a kitchen and bedrooms for the miller's household, by the stones or beside the
     grain floor.*
10. **Stairs and floors above and below the ground** (local-map version 6). *(Built: every
    building's cellar, upper storeys and attic, on the same tiles one level up or down, as
    Dwarf Fortress's z-levels. A chunk keeps them as layers by level, which caves, dungeons and
    delves will share. A building's stairwell is two tiles, the same on every floor, the flights
    taking them in turn, so that a stair up always meets a stair down on the same tile above.
    Upper floors and cellars are walled round their own tiles, reached only by their stairs, and
    laid out by the interior rules. In the game, `<` and `>` on stairs go up and down; the
    wanderer's floor is drawn as a slice, with the ground below seen darker through the windows
    and the earth all round a cellar; roofs give way to the floor within; floors not explored are
    dark inside their outer walls. Saves keep the floor, and the changes and things on each.)*
11. **Caves, dungeons and delves on the same layers** (local-map version 7). *(Built: every
    dungeon kind and every cave laid out on the tile grid at its true place below the land, two
    levels under the lowest ground over it (three under a town, clear of the cellars), its levels
    a level apart. A way in on the surface meets the way up below at the same tile however deep;
    the game finds the nearest level with the way back. Walls are whole tiles of masonry or rock;
    doors stand in frames; a piece in the way of a room is taken away. Towers stand on the land as
    buildings (ground floor, storeys, a walkable roof, a cellar); a wild ruin's ground is drawn as
    broken walls; prisons and strongholds keep their plans' buildings above, their levels below.
    Delves are laid out whole: gate halls, a great avenue east, the districts north and south of
    it joined by tunnels at one depth, the deeps below. Below the land no daylight reaches.)*
12. **The Underworld** (next): the great caverns that deep caves and delves' deep roads lead down
    to, with their cities, joined across the world.

## Open questions

- Where cities switch to the city view, and how much of daily city life happens in menus rather
  than on the local map.
- How often the regional ticks run and what each tracks, which will follow from the economy and
  the quest generator.
