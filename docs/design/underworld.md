# The Underworld and the delves

Completing the world below before the economy and the politics that move above it (backlog R3, D2,
C2). Each part is marked **Decided** (the user's design) or **Proposed** (a suggestion to agree or
change). What exists is in monsters.md (The Underworld, begun) and npcs.md (Dwarven delves).

## Where it stands (3 December 2026)

All seven stages below are built (U1 to U7), with travelling the deep on foot, its waypoints,
caravans and bestiary (built 3 December 2026). What is still missing is gathered under **Still to
come** at the end. The backlog's R3, C2 and D2 are done. The generator version is 6, the local map
version 22 and the save version 6. The world fingerprint (core `diagnostics/fingerprint.ts`) now
covers the Underworld (its caverns, tunnels, ways in, peoples, realms and every tunnel's waypoints)
and the lair grid about the largest city and the first town of the hot deserts (its caves, glades,
oases and dungeons), so a change to them shows as a new fingerprint.

## What exists

- **The world generator** makes the Underworld (core `gen/underworld.ts`): caverns on two tiers (the
  upper deep under the mountains and hills; the lower deep, further down and further apart) joined
  by tunnels and, between the dwarven halls, by built deep roads; great shafts between the tiers; and
  ways in from the surface (the delves' deep roads, lava tubes from volcanoes, sinkholes).
- **The peoples of the deep** (core `gen/deep-peoples.ts`): shadow elves, deep gnomes, fungus folk
  and grey dwarves, each grown from a hearth cavern, with a city in every cavern they hold, gathered
  into realms with rulers, arms, relations (war, feud, truce, trade, alliance, raids, peace) and a
  chronicle. The abysses and the burning deep hold nameless horrors.
- **In the game (before this round):** a deep cave's last stair went down to the cavern it names,
  laid out ten levels below the cave (core `local/under.ts`, `lairs/deep.ts`), with its numbered
  places, creatures and treasure; its own tunnels and shafts led nowhere. Delves have their halls
  (gate halls, an avenue, districts from the dungeon generator, the deeps) and their people at
  work (D1). (U2 replaced the cavern under the cave: see below.)

## Decided (2 December 2026)

- **A travel map of the deep.** Caverns are places and the tunnels and deep roads are routes, as on
  the surface travel map: travel takes time and has its dangers; arriving at a cavern, or stopping
  in a tunnel, sets the wanderer down on its local map.
- **Deep cities by people.** Shadow elf cities and deep gnome warrens are town plans inside their
  cavern (streets, buildings, a city view, residents), built of stone and fungus, with no sky. Grey
  dwarf holds are carved halls, as the delves are. Fungus folk rings are village-like circles.
- **Dark, with glowing fungus.** The caverns are dark but for glowing fungus and lichen, lava, and
  the cities' own lamps; the wanderer needs a light. The deep peoples and the dwarves see in the dark,
  and some of them are troubled by bright light.
- **Also in this round:** the deep peoples in character creation (C2), the lower deep, and the deep
  realms' politics in play.

## Decided for the lower deep (2 December 2026)

- **Crossing a sunless sea:** every way across. The wanderer may take a boat or raft and steer it
  across, hire a boat and its boatman at a landing, find and ride a ferry run by one of the deep
  peoples, or walk the long way round by the tunnels.
- **Fallen cities:** some empty and abandoned, ruins to explore; others held by monsters, beasts or
  dwellers of the deep (survivors, scavengers, squatters).
- **The horrors:** they keep to their lairs unless disturbed. One lured or driven out too far turns
  back and returns to its lair.

## Decided for deep politics (2 December 2026)

- **A graded welcome.** How a city of the deep treats a surface wanderer follows its realm's stance
  toward the wanderer's kind (and toward the delves, for a dwarf). A friendly realm trades freely; a
  wary one charges more and its watch follows the wanderer; a hostile one bars its gates, or seizes
  the wanderer as a slave unless they pay, slip in unseen, or fight.
- **Patrols and raiders** are met both as events on the travel map of the deep (stop, talk, pay a
  toll, flee or fight) and as people on the local map when the wanderer sets down near them.
- **War between realms is felt:** in contested tunnels (more patrols, war bands, the dead of
  skirmishes); in cities at war (more guards, gates shut to the enemy's kind, dearer goods,
  refugees, war news on the boards); in relations that change over the months; and in work for the
  wanderer (messages, scouting, raids, ransoming captives).

## Decided for the deep peoples in creation (2 December 2026)

- **Daylight:** penalties only. In daylight a deep folk is dazzled: worse sight, aim and skills by
  day, eased by a hood, dusk or cloud; no harm to health. The shadow elves suffer most, the grey
  dwarves and deep gnomes less; the fungus folk dry out and tire instead.
- **Where they begin:** in a city of their people in the deep; or, as a chosen background, as an
  exile or wanderer already on the surface near a way down.
- **The surface's welcome:** mistrust by kind. Surface towns are wary of deep folk (higher prices, a
  watchful watch); shadow elves and grey dwarves are feared and may be refused at the gates; deep
  gnomes and fungus folk are tolerated.

## Stages (decided order; all built)

| Stage | What | Size |
| --- | --- | --- |
| U1 | **Light and sight below.** Glowing fungus and lichen in the caverns by their kind (thick in the fungal forests, along the damp walls elsewhere), lava giving light below the land as it does above, and dark sight for the peoples who have it. | M |
| U2 | **The deep travel map.** Every cavern of the deep laid out under its own place, reached from any other along the tunnels and deep roads on a travel map of the deep; the ways in from the surface (delves, lava tubes, sinkholes) and the cave stairs joined to it. | XL |
| U3 | **Deep cities.** Shadow elf cities and gnome warrens as town plans in their caverns; grey dwarf holds as carved halls; fungus folk rings; their residents, lamps, markets and city views. | XL |
| U4 | **The delves at work (D2).** Districts: a hospital, a tavern, mushroom farms, more housing and workshops, a market, cisterns and pump stations, and in the largest a magma forge; everyone at their work. | XL |
| U5 | **The lower deep.** The great shafts down; sunless seas, burning rifts, fallen cities and abysses, and the horrors in them. | L |
| U6 | **Deep politics in play.** How each people meets a surface wanderer (by the realm's stance toward their kind and toward the delves), patrols on the deep roads, raids in the tunnels, war between realms felt in the caverns. | L |
| U7 | **Deep peoples in creation (C2).** Shadow elves, deep gnomes, fungus folk and grey dwarves as peoples a character can be, beginning in a city of the deep; their dark sight and their trouble with daylight. | M |

## U1: Light and sight below (built 2 December 2026)

- **Glowing fungus** in the caverns (core `local/under.ts`, `glowDeep`): in a fungal forest about one
  open tile in six, in clusters; in the great caverns, lakes, seas, chasms and abysses along the
  damp foot of the walls (about one wall-side tile in twenty-five); none in the burning rifts, which
  have their lava. Each cluster gives a little light (two tiles), as in the mushroom forests above.
- **Lava below the land** gives light as it does above (four tiles).
- **Dark sight:** the deep peoples (shadow elves, deep gnomes, fungus folk, grey dwarves) and the
  dwarves see in the dark within six tiles: dimly, without colour, but enough to walk and to see who
  comes. Others below the land see only what fire, glowing fungus, lava or what they carry lights.
  (The player has it by their people: characters of these peoples come in U7.)

## U2: The deep travel map (built 2 December 2026)

- **Laid out under its own place** (core `local/deep.ts`): every cavern's heart (its cave map,
  lairs/deep.ts) is laid on the local map with its middle on the cavern's place, the upper deep at
  level -120 everywhere and the lower deep at -320, with its glowing fungus, its numbered places and
  its creatures. Its shafts are ladders: up to the surface (or the upper deep), down to the lower.
- **Tunnels** have a stopping place about every eight kilometres: a stretch of passage some hundred
  metres long along the tunnel (dressed stone on a deep road, rough rock in a natural tunnel), at
  the tunnel's level (a tunnel up to the surface climbs toward it; a great shaft falls from the upper
  deep to the lower). Its creatures are the deep's.
- **Ways in:** a deep cave's last stair, a delve's deep road (a stair down at the far end of its
  deeps), and the mouths of sinkholes and lava tubes on the land. Taking one opens the travel map of
  the deep at that way, bound for the cavern it leads to. A deep cave's stair is a long way down
  (some four hours) to the cavern it names; the cavern is no longer laid out under the cave.
- **The travel map of the deep** (game `game/deep.ts`, `components/DeepView.vue`): the caverns known
  and the tunnels known between them, on the dark at three scales; the upper and the lower deep in
  their own colours, deep roads, tunnels and great shafts each drawn their own way. A place is
  chosen by clicking it or from the list (G); the quickest way along known tunnels is planned, and
  the party goes from stopping place to stopping place with the clock running: about four
  kilometres an hour on a deep road, two and a half in a tunnel, one and a half on a great shaft's
  stair, half as fast with no light and no dark sight.
- **On the way:** things seen and heard (a fall of rock to squeeze past, a stream to wade, lamps on
  the road, something moving in the dark); some stop the party. It stops after twelve hours on its
  feet, and when hunger, thirst, weariness or wounds must be seen to. Set down (T) at a stopping
  place, it stands in the tunnel; T there takes up the journey again.
- **Arriving** at a cavern sets the wanderer down in its heart and names it (its city and realm, if
  it has one); its tunnels then become known, and the caverns they lead to by name. Coming to a way
  in brings the wanderer out by it (onto the land, or into a delve's deeps).
- **Below the land, the sky is not seen:** the log tells only the seasons, not the sun or the wind.
  The deep is warm by the heat of the earth: about 18°C in the upper deep, 27°C in the lower.
- **Known limits:** the cities of the deep are still only named on the map and in the key (U3 lays
  them out); the deep folk on the roads come in U6. The local map's chunk keys reach about 3,000 km
  from where the game began, as on the surface. (Since done: the cities in U3, the deep folk on the
  roads in U6. The chunk keys' reach stands.)

## U3: Deep cities (built 2 December 2026)

- **Settlements of their own** (core `towns/deep-towns.ts`): every city of a deep people is a
  settlement laid out in its cavern at the deep's level, named in English as the travel map of the
  deep names it. They are not among the land's settlements (not on the land's travel map), and
  nothing above changes. The greatest are laid out at the size of a city of 25,000.
- **By people:**
  - **Shadow elves:** a round town plan (the land's city builder), walled if a city, of stone with
    dark slate spires; glowing violet and blue fungus for its trees and along its streets.
  - **Deep gnomes:** a warren: a crowded hill-town plan, never walled, its houses cut in the rock.
  - **Fungus folk:** a ring: round lodges about an open dancing ground (the tribal village plan),
    glowing caps thick along its ways.
  - **Grey dwarves:** a hold of carved halls laid out as a delve's (gate halls, avenue, districts,
    deeps), its gate road running from the cavern's heart; its people at work as a delve's are.
- **The cavern** (core `local/deep.ts`): a rough round hall of rock a little wider than the city,
  glowing fungus at the foot of its walls, its shafts at its edge; those coming by a tunnel are set
  down where it comes in. The plan (core `towns/manager.ts`, deepPlan) is built on its level floor
  with nothing beyond its wall, its streets running out toward the tunnels.
- **On the local map** (core `local/chunk.ts`, layDeepTowns): streets and roads cobbled, squares
  flagstoned with braziers, yards bare, fields and greens mushroom beds (mycelium, with mushrooms
  in rows), trees giant mushrooms or glowing fungus, wells, fountains, stalls, notice boards and
  walls with gates where the ways run through; every building's floors at the deep's level, stone
  walled (rock in a warren), with no roofs.
- **Its people** (game `worker/people.ts`): residents placed by their day plans as in the land's
  towns, at the city's level and of its people (a sellsword or two from elsewhere); none of the
  land's people are placed in the deep, nor the deep's on the land above.
- **Being there:** the city is the settlement about the wanderer only at its level (game
  `game/game.ts`); its law, notice boards and places work as a town's. Arriving by the travel map of
  the deep opens its city view (a hold's hall view, from U4), drawn dark: the rock about it, the cavern's floor,
  stone houses, mushroom beds and glowing fungus. Its account tells its realm of the deep and who
  rules it.
- **Fixed on the way:** the search for paths and the tracks on the ground held levels only within
  63 of the land's (a mountain town's floors, and the deep, are hundreds of levels from it); both
  now hold any level.
- **Known limits:** the names of inns and guilds are still the land's; the deep folk on the roads
  and their dealings with a surface wanderer come in U6. (Since done: the deep folk and their
  dealings, in U6. The names of inns and guilds stand.)

## U4: The delves at work (built 2 December 2026)

- **Districts** (core `dungeons/core.ts`, delveDistricts): a delve's districts are chosen by its
  size from a list in order of need: the halls, a forge (where there is ore), the mushroom farms,
  the cisterns, the workshops, the market, a temple (from 8 districts) and a magma forge (from 10),
  then more forges; clan homes fill the rest, at least a quarter of the districts in a great delve.
  A delve of 9,000 has halls, a forge and farms; one of 18,000 adds cisterns, workshops and a
  market; one of 30,000 has a temple, a magma forge and clan homes too.
- **What each holds** (core `dungeons/kinds.ts`, DELVE_LEVELS):
  - **The mushroom farms:** long farm halls, a store, a brewery and homes.
  - **The cisterns:** great cisterns, pump stations and their farms and homes.
  - **The workshops:** many workshops, a store, an alehouse, a house of healing and homes.
  - **The magma forge:** one great hall over a channel of magma, with forges, smelters, an
    armoury, a store and homes.
  - The halls and the mixed districts gain a house of healing; the mixed gain farms and a cistern.
- **On the local map** (core `local/under.ts`, dressDelve): the farms' floors are mycelium with
  mushrooms in rows; a cistern's middle is deep water; a pump station has its wheel; the magma
  forge has a channel of lava two tiles wide along the hall, a bridge over it at the middle, and
  forges and anvils along it.
- **Everyone at their work** (game `worker/delve.ts`): healers in the houses of healing, mushroom
  farmers in the farms, pump-keepers at the cisterns, masons, carpenters, weavers, potters and
  jewellers in the workshops, and smiths at the magma forge, each by their day plan.
- **The hall view** (game `worker/halls.ts`): a delve's halls, and a grey dwarf hold's, have a view
  as a town has its city view, drawn from the halls as laid out (the rock dark, the floors,
  water, magma and the farms' beds). It lists the places of note with their districts (the great
  gate, the market hall, the alehouses, the halls of the ancestors, the houses of healing, the
  forges, workshops, farms and cisterns), and walking to one sets the wanderer down on its floor.
  It opens with V below the land in a delve or a hold, and on arriving at a hold by the travel map
  of the deep; leaving by its gate (or a deep city's) goes to that gate on the local map.
- **The local map's version** is now 20 (the delves' halls are laid out anew).

## U5: The lower deep (built 2 December 2026)

- **The great shafts down** (core `gen/underworld.ts`): every part of the lower deep is now reached
  from the upper. A part with no shaft within 900 km of the upper deep gets one from its cavern
  nearest it, however long. A shaft's stopping places (core `local/deep.ts`) are a stair cut
  straight along the shaft's wall, with the drop into the shaft on its open side.
- **Who holds the fallen cities** (core `gen/deep-peoples.ts`, `ruin`): a fallen city with no city
  of the living in it is empty (three in ten), the den of beasts (giant spiders, centipedes, cave
  lizards, rats), haunted by monsters (a troll, ghouls, the restless dead, a wraith), or held by a
  band of a people of the deep (the people of the nearest city by the tunnels). The key of its
  cavern (core `lairs/deep.ts`) puts them in its streets, temple and palace; a band lives in its own
  hall in the ruins.
  - **Survivors** keep to themselves; **scavengers** rob those who come among them, as the
    robbers of the land do (game `worker/ruins.ts`).
- **The horrors** (core `local/fauna.ts`, `deep_horror`): each horror of an abyss or a burning rift
  is a monster in its lair, huge, warded against steel, mending its wounds unless burned. It is set
  only by its cavern's key, never met wandering.
  - **It keeps to its lair:** it notices and comes at the wanderer only within a few tiles of its
    lair. If drawn more than twenty tiles past its lair's bounds, it gives up the fight and goes
    back (game `world/fauna.ts`).
- **The sunless seas** (core `gen/deep-peoples.ts`, `sea`): a people living on a sea's shores (a
  city on it, or one tunnel from it) hires out boats there and, at most seas, runs a ferry; half
  the seas have an old boat drawn up at the landing. Its landing's key tells which.
- **Crossing a sea** (game `game/deep.ts`): a journey that leaves a sea by another shore than the
  one come to stops at the landing, and the wanderer chooses how to cross:
  - **The ferry:** 5 copper; it sails every six hours (a wait), at 7 km an hour.
  - **A hired boat and boatman:** 2 silver and half a copper a kilometre, at 8 km an hour.
  - **The old boat at the landing:** rowed by the party, at 3.5 km an hour.
  - **A raft:** five hours to lash together from drift fungus, then 2.5 km an hour.
  - **The long way round:** on foot by the shore, a winding arc, at the pace of a natural tunnel.
  The way across is the chord between the two tunnels' shores, the way round the arc between them.
  Rowed or ferried, the party rests its legs.
- **Coming to them:** the first sight of a sea tells its ways across; of a fallen city, who holds it.
- **Known limits:** the deep peoples on the boats and ferries are not yet placed as people on the
  local map (they are met only on the travel map of the deep); the horrors have no pictures of their
  own yet (the game draws a placeholder in their colours); the local map version is now 21 (22 since
the tunnels were laid on foot).

## U6: Deep politics in play (built 2 December 2026)

- **Relations over the months** (core `gen/deep-politics.ts`): each relation between realms (and
  each realm's stance toward a delve) may shift once a month, drawn the same for the same pair and
  month: wars wear down into truces; truces break into war, open into trade or turn to raids;
  raids are given up for a while or grow into war; feuds flare or cool; trade grows into alliance.
- **How a realm meets the wanderer** (`welcomeOf`), by the wanderer's kind:
  - **A dwarf:** as the realm meets the delves above (the worst of its stances toward them).
  - **An elf:** the shadow elves are hostile, above all others.
  - **A gnome:** the deep gnomes take gnomes for kin; the grey dwarves war on them.
  - **Others:** the shadow elves (seven realms in ten) and the grey dwarves (six in ten) take surface
    folk for slaves; the rest of them, and the deep gnomes, are wary; the fungus folk welcome all.
- **At a city's gates** (game `game/deep.ts`):
  - **Welcome:** in as at any town.
  - **Wary:** the wardens let the wanderer in, but one follows them about, and strangers pay half as
    much again in its shops and markets.
  - **Hostile:** the gates are barred, and a choice is put on the travel map of the deep: pay the
    wardens (5 silver at a hold or warren, 8 at a city), slip in unseen (a hard stealth check),
    fight through the gate (an assault on its wardens: the watch comes), give up, or turn back.
  - **Seized** (giving up, or caught slipping in): stripped of weapons and coin, two to four days in
    chains on scraps and water, then out at the edge of the cavern (game `game/deep-politics.ts`).
- **The tunnels** (`tunnelStrife`): a tunnel between realms at war (or in a feud) is fought over;
  one between a realm and those it raids has its raiders; one of a single realm is patrolled.
  - **On the travel map:** on each stretch, a band may be met (one stretch in six on a tunnel at
    war, one in ten where raiders go, one in twenty-five where a realm patrols), and the dead of
    a skirmish may be passed on a tunnel at war. A band of a realm that welcomes the wanderer lets
    them by. A wary patrol asks a toll (talk past it, pay, run, or fight). A hostile band, and
    raiders always, come for the wanderer (throw them the purse, run, fight, or give up).
  - **Fighting** sets the party down at the stopping place with the band about it, as robbers.
  - **On the local map** (game `worker/deep-war.ts`): the tunnels' stopping places have their
    patrols, raiders and war bands now and then (the same through a week).
- **Cities at war** (a realm at war with another): six more wardens about the streets and four
  refugees from the fighting; prices a quarter higher; and the war news in the city's account and on
  its notice boards (whom it fights, raids or feuds with, and who its friends are).
- **Work for the wanderer** (game `game/quests/templates.ts`, war jobs): the boards of a city at
  war offer a message carried to a friendly city, the enemy's city scouted, a ransom carried to the
  enemy, and the enemy's warriors struck down in the tunnels (each one counts, as a beast's kill
  does). A city of the deep's work is with the cities of the deep, no longer with the land's towns.
- **Known limits:** the deep peoples as characters (and how the realms meet their own kind and their
  enemies' kind) come in U7. A warden who follows a wary wanderer is told, not placed. A captive
  ransomed is not met. (Since done: the deep peoples as characters, in U7.)

## U7: Deep peoples in creation (built 2 December 2026)

- **The world view** (game `screens/menus.ts`, `screens/views/StartView.vue`): in a world with
  deep starts, **Underworld** (U) shows the caverns, tunnels and cities of the deep in place of the
  land, and lists their cities as the homes to choose from.
- **Choosing one** (game `worker/catalogue.ts`, `screens/creation.ts`): the peoples of the deep
  (shadow elves, deep gnomes, fungus folk, grey dwarves) are among the peoples a character may be
  born to, under the Underworld in character creation, each with the folk's own build, traits and
  skills (game `actors/data/folk.ts`). Their homes are the cities of their people in the deep (sent
  with the world as starts of their own, not on the land's map).
- **Where they begin** (game `game/scenario.ts`, `actors/creation/scenarios.ts`):
  - **At home:** set down in their city's cavern, its view open, its tunnels known (as one arriving
    there); as a hunter of monsters, the same with the hunter's gear.
  - **Exiled to the surface** (for the peoples of the deep only): under the open sky by the way
    down nearest their city (a sinkhole or a lava tube; else a delve's gate), the way back down
    known, low in spirit for some days.
  - The land's other scenarios (robbed on the road, lost in the wilds, shipwrecked and the rest)
    are not offered to them.
- **Dark sight** they have by their people (U1).
- **Daylight** (game `actors/daylight.ts`): out of doors by day they are dazzled, from half light
  (none at dusk or under heavy cloud) to full day: every skill check worse (shadow elves by up to
  20, grey dwarves and deep gnomes by 10, fungus folk by 5) and sight shorter (shadow elves by
  half, grey dwarves and deep gnomes by a quarter). The fungus folk dry out and tire instead. A
  hood, hat or cap worn halves it. No harm to health. The log says so when it begins.
- **The surface's welcome** (game `game/deep-politics.ts`): surface towns are wary of all the
  peoples of the deep (traders ask a fifth more), and fear the shadow elves and the grey dwarves
  (half as much again, the watch's eye on them; about half the towns' and cities' gate watches turn
  them away, though on foot they may yet slip in unseen).
- **The realms' welcome of their own** (`welcomeBy`): their own realm welcomes them (an exile, warily);
  another realm by its stance toward theirs (at war or raiding: hostile; truce or feud: wary;
  trade, peace or alliance: welcome); with no dealings, another realm of their own people is wary,
  the shadow elves take other peoples for slaves, grey dwarves and deep gnomes are old enemies,
  and the fungus folk welcome all. The patrols and bands of the tunnels meet them the same way.


## Travelling the deep, and the bestiary (built 3 December 2026)

Decided: every tunnel laid end to end on the local map and walkable; a bestiary of the deep of
about eight creatures; oases in the deep and in the surface deserts.

- **Waypoints** (core `gen/deep-ways.ts`): places on a tunnel where a traveller finds water, and
  sometimes food or company, at its stopping places. A pure function of the Underworld and the
  tunnel. A stop has one with a chance of three in ten, and never more than three stops (some
  24 km) pass without one; none on a way up to the surface or a great shaft's stair. Kinds: a pool
  or watering hole, a fungus oasis, a mushroom grove, a crystal grove, a hermit's grotto, the ruins
  of a lost city, and a raiders' or slavers' camp (more often on the tunnels of the shadow elves
  and the grey dwarves). Every kind gives water; the oases, mushroom groves, grottos and camps give
  food.
- **On the local map** (core `local/deep.ts` `planDeepStop`): a waypoint is a chamber off the
  passage, dressed by its kind (pools of shallow and deep water; giant mushrooms, mycelium and
  edible caps; crystal ore; a hermit's bedroll, fire and chest; ruined walls and a well; the tents,
  fires and chests of a camp). A hermit lives in a grotto, and slavers keep a camp (game
  `worker/deep-war.ts`).
- **On the travel map** (game `game/deep.ts`, `components/DeepView.vue`): waypoints are drawn as
  diamonds on their tunnels, with their names. Stopping at one, the party drinks, fills its
  waterskins and gathers or is given food; at a cavern with water (a lake, a sea, a fungus
  cavern, a cavern, a hall, a chasm) and at a city the party drinks and fills its skins too. A camp
  gives nothing freely: its raiders are met instead (slavers, on a slaver realm's tunnel).
- **Going to a waypoint** (game `game/deep.ts` `planStop`): a waypoint on a known tunnel can be
  chosen as where to go (clicked on the map, or from the list of places, G): the way runs to the
  quicker end of its tunnel (across a sea first if need be) and along the tunnel to it, or straight
  along the tunnel from a stop of the same one. Arriving, the party is set down there.
- **Caravans:** between two cities of the deep whose realms do not turn the wanderer away, a
  caravan leaves every two days at the sixth hour, for a fare of 10 copper and 0.15 a kilometre.
  With it, the party is fed and watered on the way, meets no bands, crosses seas by ferry for
  nothing, and camps at night; stopping leaves the caravan.
- **The tunnels on foot** (core `local/tunnels.ts`): every tunnel between two caverns is laid on
  the local map along its line, at its level: about four tiles wide in a natural tunnel (its walls
  wandering), five on a deep road (dressed stone), with walls of rock. It breaks only through rock
  and the walls of caverns and stopping places, never a building or a street, so the party can
  walk out of a city's cavern and on to the next. A great shaft goes down in flights of 40 levels,
  with a stair down on the upper level and a stair up on the lower. Opening the travel map of the
  deep from a corridor puts the party at the nearest stop of that tunnel (`deepWhere`).
- **The bestiary of the deep** (core `local/fauna.ts`, game `rules/beasts.ts`): the cave bat, the
  deep hound, the rock lurker, the fungal shambler, the cave crab, the umber burrower, the fire
  salamander and the glow beetle, each with its lore, signs and yields, and each keeping to the
  caverns that suit it (`caverns`: the crabs on the shores of lakes and seas, the shamblers in the
  fungus caverns and the ruins, the salamanders in the rifts; the tunnels' stops as 'tunnel'). No
  beast wanders a city's cavern.
- **Oases of the surface** (core `towns/manager.ts`, `lairs/lair.ts`, `local/under.ts`): in the
  hot deserts about one site of the lair grid in eight, in the cold deserts one in sixteen, is an
  oasis: a glade tagged `oasis`, its pool at its heart, palms about it, now and then a caravan
  camp or a ruined caravanserai. On the atlas and the travel map it has an icon of its own (a pool
  ringed by palms), and a name of its own ("the Sweet Wells").
- **Local map version** 22.

## Smaller fixes of the same round

- **Written language** (game `screens/views/LanguageView.vue`): the script is drawn on a pale paper
  ground, so its blue ink can be read on the dark screen.
- **Arms in the lore** (core `render/heraldry.ts`, game `app/heraldry.ts`): the "Its arms" section
  of a realm or a lord shows the arms drawn. The drawing moved to the core (no DOM types), and the
  atlas draws from it.
- **The city view** (game `components/CityFrame.vue`, `worker/arms.ts`): the border of the atlas's
  illustrated plans round it, and the arms of the place in the top corner (a city of the deep its
  realm's, a town of the land its lord's).

## Still to come

Gathered from the known limits above (3 December 2026):

- The names of the deep cities' inns and guilds are still the land's (U3).
- The people of the boats and ferries on the sunless seas are not placed on the local map; they are
  met only on the travel map of the deep (U5).
- The horrors have no pictures of their own; the game draws a placeholder in their colours (U5).
- A warden who follows a wary wanderer is told, not placed; a captive ransomed is not met (U6).
