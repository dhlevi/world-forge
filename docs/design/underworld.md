# The Underworld and the delves

Completing the world below before the economy and the politics that move above it (backlog R3, D2,
C2). Each part is marked **Decided** (the user's design) or **Proposed** (a suggestion to agree or
change). What exists is in monsters.md (The Underworld, begun) and npcs.md (Dwarven delves).

## Where it stands (4 December 2026)

All seven stages below are built (U1 to U7), with travelling the deep on foot, its waypoints,
caravans and bestiary (built 3 December 2026), and the deep fleshed out (built 4 December 2026:
its cities' own names, the landings' people, the following warden and the ransomed captive, living
off the deep, peacetime work, its goods, and its ties to the land). What is still missing is
gathered under **Still to come** at the end. The backlog's R3, C2 and D2 are done. The generator
version is 8, the local map version 27 and the save version 6. The world fingerprint (core
`diagnostics/fingerprint.ts`) covers the Underworld (its caverns, tunnels, ways in, peoples, realms
and every tunnel's waypoints, and the plan of its first city laid out as a town) and the lair grid
about the largest city and the first town of the hot deserts (its caves, glades, oases and
dungeons), so a change to them shows as a new fingerprint.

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
- **The travel map of the deep** (game `game/deep/deep.ts`, `components/DeepView.vue`): the caverns known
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
  nearest it. Since generator version 8 (4 December 2026, from play: a shaft of 794 km, twenty days
  on its stair with no water), a shaft's stair never runs far: where the cavern above is more than
  40 km off, the shaft falls from a chasm of the upper deep of its own, 24 km from the cavern
  below, unless a cavern of the upper deep already reaches over that place, when it falls from that
  cavern. The chasm is joined to the cavern above by a tunnel of the upper deep, with its
  waypoints, where one could be (up to 1,260 km). Then every cavern is reached from the land, by a
  way in of its own or by the tunnels: a part of the deep that nothing reaches (a far chasm, or a
  few caverns of the upper deep that were cut off before) is joined from its cavern nearest to one
  that is reached, by a tunnel of the upper deep, or down a great shaft to a cavern of the lower
  deep where that is nearer (from a chasm of its own if far), when that is no longer than 600 km
  (`JOIN_KM`). Further off, it is given a sinkhole from the land near it instead, since weeks in
  the dark are more than a new wanderer can carry water for; only where no land lies near is it
  joined however far. A shaft's stopping places (core `local/deep.ts`) are a stair cut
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
- **Crossing a sea** (game `game/deep/deep.ts`): a journey that leaves a sea by another shore than the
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
- **At a city's gates** (game `game/deep/deep.ts`):
  - **Welcome:** in as at any town.
  - **Wary:** the wardens let the wanderer in, but one follows them about, and strangers pay half as
    much again in its shops and markets.
  - **Hostile:** the gates are barred, and a choice is put on the travel map of the deep: pay the
    wardens (5 silver at a hold or warren, 8 at a city), slip in unseen (a hard stealth check),
    fight through the gate (an assault on its wardens: the watch comes), give up, or turn back.
  - **Seized** (giving up, or caught slipping in): stripped of weapons and coin, two to four days in
    chains on scraps and water, then out at the edge of the cavern (game `game/deep/deep-politics.ts`).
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
- **The surface's welcome** (game `game/deep/deep-politics.ts`): surface towns are wary of all the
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
- **On the travel map** (game `game/deep/deep.ts`, `components/DeepView.vue`): waypoints are drawn as
  diamonds on their tunnels, with their names. Stopping at one, the party drinks, fills its
  waterskins and gathers or is given food; at a cavern with water (a lake, a sea, a fungus
  cavern, a cavern, a hall, a chasm) and at a city the party drinks and fills its skins too. A camp
  gives nothing freely: its raiders are met instead (slavers, on a slaver realm's tunnel).
- **Going to a waypoint** (game `game/deep/deep.ts` `planStop`): a waypoint on a known tunnel can be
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

## Fleshing out the deep (built 4 December 2026)

The known limits of U3, U5 and U6 closed, and the deep made a place to live in and work in.

- **The deep cities' own names** (core `towns/naming.ts`, `deepLabels`): a city of the deep laid out
  as a town names its inns and taverns as its people do (shadow elves "The Veiled Web", "The Pale
  Serpent"; deep gnomes "The Lucky Pick", "The Glimmering Lamp"), its guilds' halls ("the Delvers'
  Hall", "the Spore-Wrights' Hall", "the Conclave of Shadows"), its council's hall ("the Court of
  Whispers", "the Council Warren"), its house of healing ("the House of Menders") and its pens
  ("Lizard Pens": there are no horses below); and the land's market squares, greens, graveyards and
  quarters become "the Fungus Market", "the Glowing Garden", "the Ossuary", "the Low Tunnels" and
  the like. Drawn from generators of their own, so the plan is as it was.
- **The landings of the sunless seas** (core `lairs/deep.ts`, `local/under.ts`; game
  `worker/ruins.ts`, `seaFolkIn`): the ferry's and the boatmen's boats are drawn up on the shore by
  the landing (and an old boat where one is left), and the ferryman with a hand, and two or three
  boatmen, keep the landing. In talk they take the wanderer across: their fare is told, and the
  travel map of the deep opens to say where (the crossing chosen at the landing as before). The
  altars and shrines of the fallen cities' temples are on the local map too. (A sea with a city on
  it has no landing of its own: its boatmen are not placed.)
- **The warden at the wanderer's heels** (game `game/deep/deep-politics.ts`, `watch`): in a city that is
  wary of the wanderer, one of its wardens falls in three to six steps behind on the local map and
  follows them about its streets, and turns back to the gate when they leave.
- **The captive ransomed** (game `game/quests/templates.ts` war_ransom, `game/quests/escort.ts`):
  the captive is named in the notice; when the ransom is left in the enemy's city, the captive is
  brought out to the wanderer and follows them home, as one escorted, and the giver is told.
- **Living off the deep** (game `game/camp.ts`, `openGround` and `inTheDeep`): on the natural floor
  of a cavern or tunnel of the deep (rock, mycelium, sand, gravel, mud, ash), outside its cities, a
  fire may be made and a camp kept (a camp is at the level it was made on, and the rain does not
  reach it), of the giant mushrooms' dry stalks where there is no wood; sticks are gathered among
  the giant mushrooms and on the mycelium; foraging at a camp finds edible caps and pale roots the
  year round; snares are set on the cavern floor, and hold the blind cave crabs and glow beetles;
  and the lakes, streams and seas of the deep are fished (never frozen) for fish of their own: the
  blind cavefish, the pale eel, the cave crayfish and the ghost pike. Tracks are read below as above.
- **Peacetime work in a city of the deep** (game `game/quests/templates.ts`, DEEP_JOBS; the
  caverns about it in `game/quests.ts`, `deepCountry`): a bounty on a beast of the caverns about (a
  deep hound, a rock lurker, a fungal shambler, an umber burrower, a fire salamander), placed in its
  cavern at the deep's level when the wanderer comes near; a fallen city held by beasts or monsters
  cleared (any of its holders count); the horror of an abyss or a burning rift slain, for a fortune;
  and a merchant seen safely through the tunnels to another city of the deep.
- **Goods of the deep** (game `data/items`, `screens/shop.ts`): mushroom bread, dried caps, a glowcap
  lamp (a light that needs no fire: four tiles, sixty hours) and a spider-silk cloak, sold in the
  cities of the deep (their sold tags `deep:market`, `deep:tailor` and the like); the cities of the
  deep sell the land's tools, weapons and clothes but not its food and drink, and the wild caps and
  roots are sold in their markets.
- **Ties to the surface** (game `game/deep/deep-ties.ts`): in a town of the land within 60 km of a way
  down, traders from the nearest city of the deep stand at its market two days in three, selling
  the goods of the deep from their packs; its board carries word of the deep (lights and singing in
  the way down, the traders, the war of the realms below); and it offers work below: goods carried
  down to that city, and word sought of one who went down to trade and did not come back.
- **The work of the deep's own country** (game `game/quests.ts` `hereKey`): in a hold's halls
  below its city's level, the hold is the place for its boards and its folk's asks; in the deep
  away from its cities, the work is that of the caverns and cities of the deep about, never that
  of the land's ruins above (from play: a priest in a grey dwarf hold sent the wanderer to a ruin
  of the land 10 km above).
- **Ways down on the travel map of the land** (game `worker/game.worker.ts` area, `WorldView.vue`,
  `TravelView.vue`, `game/deep/deep.ts` `mouthKnown`/`knowMouth`, `game/deep/deep-ties.ts` `hear`): the
  sinkholes and lava tubes are drawn on the travel map from zoom 8 as a dark hole ringed with
  hatching (a lava tube in red), named closer in, and listed in G under "Ways down into the deep"
  with what they are and the cavern they lead to ("sinkhole, down toward the Glimmering Deep").
  Choosing one takes the party to its mouth; a delve's deep road is listed too, and choosing it
  goes to the delve's gate. A way down shows once it has been seen (the fog lifted over it), or
  once it is known without being seen: its folk speak of it in a town of the land within 60 km
  (told once, with how far and which way, and marked on the map; its tunnel down then shows on the
  deep's map as well), or an exile of the deep knows the way back down from the start.
- **Versions:** the generator version is 8 (7: the deep cities' names, the boats and altars on the
  local map; 8: the short great shafts), the local map version 23. The world fingerprint now covers the plan of the first city
  of the deep laid out as a town.

## Still to come

Gathered from the known limits above (4 December 2026; the deep cities' names, the boatmen, the
warden and the captive were done that day):

- The horrors have no pictures of their own; the game draws a placeholder in their colours (U5).
- A sea with a city on it has no landing of its own on the local map, so its boatmen are not placed.
- The new deep fish, the glowcap lamp and the spider-silk cloak have no pictures of their own; nor
  have the crystals of the deep's galleries and fields (U10).

## Next: the deep as a country (planned 4 December 2026)

From play: the deep's tunnels are long roads from one great cavern to the next and little else;
on foot they are narrow and straight; the cities and waypoints are laid on one level; and a way
down from the land is a bare hole. What follows makes the deep a country to wander in, as the
land is: places off the road, small settlements, wild ground to explore, the height and depth of
the dark, and guarded or busy ways in. The stages are in a proposed order; each is a body of work
of its own.

### U8: Gates of the deep (built 4 December 2026)

Each way in from the land (a sinkhole or a lava tube; a delve's deep road is kept by the delve)
may have a keeper, decided once for the world by core `gen/deep-keeps.ts` from the realm below
(the realm holding the cavern the way leads to, else that of the nearest city of the deep within
350 km) and its stance toward the folk of the land as the world began:

- **A war camp** where that realm is at war (more often where it is hostile to the land): tents,
  palisade and ditch, a little off the hole (`camp`, as the land's war camps).
- **A watch** where the realm is hostile, or wary and no town of the land is near: a walled yard
  about the hole, a gate toward the road with a tower either side, a watchtower, a guardhouse and
  a store, and a few huts outside (`deepGate` in `towns/village.ts`). Its folk are all of the realm
  below: a sergeant and soldiers in the guardhouse, guards and a gatekeeper in the huts.
- **A trade post** where the realm deals with the land and a town of the land lies within 60 km
  (or, now and then, where none does): a palisaded yard about the hole with crates at its edge and
  stalls about it, and outside along the road an inn, a storehouse, the factor's house, stables and
  lodgings (`deepPost`). Its folk are of the land, with the realm's people among them (some 45 in
  every hundred): traders from below, who sell the goods of the deep, porters, carters and guards.
- **Nothing** at the rest: about four ways in of five on the worlds tried (20 of 111), most of them
  far from any city of the deep.

The keepers are villages of their own (`deepk<n>`), made with the villages of their 1° block
(`towns/manager.ts`); a farming or fishing village standing within 1.2 km of one makes way for it,
and none is made where a settlement of the land already stands about the hole. They are named for
the way in: "the Watch at the Nunanichu Swallow", "Pit of Chawbamba Post", "the War Camp at the
Pit of Punipa". The atlas of the deep carries each way in's keeper (`DeepMouth.keep`).

In play (game `game/deep/deep.ts`, `atGate`): going down a way kept by a watch or a war camp, a friend
of the realm below (by the welcome rules of U6) is waved through. One it mistrusts is stopped at the
head of the way, on the travel map of the deep: pay the toll (10 copper, 20 at a war camp), talk
their way past (Persuasion), or turn back. One it is hostile to finds the way barred: bribe the
captain (40 copper, 60 at a camp), slip past (Stealth, hard; caught, a slave-taking people's
guards seize the wanderer for days in chains, the others throw them out), or turn back. Turning
back puts the wanderer on the land again where they stood. Once let by, the way is open to them for
the rest of the session. The travel map of the land lists a keeper in G as "a watch over a way
down", "a trade post at a way down" or "a war camp at a way down"; the folk of a town near the way
speak of its keeper; and its board may carry word of the watch or the soldiers at the hole. The
local map version is 24.

**Limits.** The keepers stand on the land side only; the deep side of the way is as it was. The
traders from below in the land's towns still come to the towns' markets as well as the posts. A
keeper is decided by the realms' stances at the start, so a watch stays a watch though its realm
later makes peace (the welcome at its gate follows the stance of the day).

### U9: Branches and the lesser places of the deep (built 4 December 2026)

The tunnels have **branches** (core `gen/deep-branches.ts`): at some stopping places a side
passage leads off, a fifth of a kilometre to two kilometres, to a place of its own. A pure function
of the Underworld and the tunnel, as the waypoints are, so no world changes; a branch leaves on the
left of the way from the tunnel's first end, a waypoint's chamber on the right. None leaves a great
shaft or a way up to the surface. On the first world tried, 621 tunnels have 1,869 branches:

- **Hamlets of the deep** (267): small settlements of the people of a city at a tunnel's end (20 to
  150 folk), at most one on each tunnel out of a city, within 90 km of it and thinning further off.
  They live by what is near: cave fishers by a lake or a sea, miners in the lower deep or under the
  dwarven halls and chasms, else mushroom farmers or a waystation. They are named in English from
  word lists ("Glow Beds", "Spore Pool", "Ember Cut", "Lantern Rest"). Each is a settlement of the
  deep (`deeph<t>s<k>`, `towns/deep-towns.ts` `deepHamlets`), laid as its people lay a village (a
  fungus folk ring, the others' houses about mushroom farms) on the floor of a round hall of rock
  of its own, with its residents (`deephamlet` trades: mushroom farmers, spore-tenders, cave
  fishers, miners, lizard-herds, gatherers, carvers).
- **Places to explore** (1,264): a crystal cave, a mushroom forest, a lake shore, a fallen outpost
  and a beast's den, each a small cavern of its kind (lairs/deep.ts, laid as the caverns are; a den
  strewn with bones), with the deep's beasts by its kind (a crystal cave or a den as a cavern, a
  mushroom forest as a fungal cavern, a lake shore as a lake, an outpost as ruins); and a **maze of
  passages**: a grid of cells carved as a winding maze from its door, with loops and chambers, and
  in its farthest chamber a chest or bones. Named from lists ("the Glittering Grotto", "the Spore
  Groves", "the Knot").
- **Dead ends** (338): a side passage that gives out in a small chamber (loose stones, and
  sometimes a trickle of water or old bones). Found on foot only, not on the travel map.

On the local map (`local/deep.ts` `planDeepBranch`, `local/tunnels.ts`, `local/chunk.ts`): the
side passage is laid as a narrow tunnel at the tunnel's level, from the stop (breaking through
the tunnel's wall there) to the place: into the middle of a cavern or a dead end's chamber, just
inside a hamlet's hall, to the door of a maze. One coming by the travel map of the deep is set down
where the passage comes in (a maze's door, a hamlet's hall), or at a cavern's heart; the tests walk
each kind back to the tunnel. The local map version is 25.

On the travel map of the deep (game `game/deep/deep.ts`, `components/DeepView.vue`): a branch is known
once seen (passing its stop, the side passage is seen: "Lamps glimmer down a side passage here:
Glow Beds, a hamlet of shadow elf mushroom farmers, 1.3 km off the way"), or heard of (coming into a
city, its folk speak of the hamlets on its tunnels). Known branches are drawn at the near and middle
scales as a dot at the end of a dashed side passage from the tunnel (hamlets named at both, the
others close in), listed in G with what they are and how far down the passage, and travelled to:
along the tunnel to the stop, then down the passage (at a tunnel's pace); leaving, back up the
passage to the tunnel first. They are kept in the save (`DeepData.sides`). A hamlet is a place of its
people for the work of the boards (its country is the deep's: game `game/quests.ts`).

**Limits.** A hamlet has no city view, and its realm's welcome rules (U6) are not applied at it.
The places to explore have the deep's beasts and its forage, but no loot of their own beyond a
maze's chest; there are no loops of passage rejoining the tunnel further on. A side passage may
cross another tunnel's line on the local map.

### U10: The wild deep on foot (built 4 December 2026)

The tunnels and caverns laid on the local map are no longer corridors and single halls.

**The tunnels** (core `local/tunnels.ts`, `shapeAt`): a natural tunnel's passage is worked out over
each chunk from the line's own noise, and its walls are laid wherever rock meets it, so it may take
any shape:

- **Chambers:** where the line's noise runs high (not within 24 tiles of its ends) the passage
  widens by up to nine tiles either side, its edge rough; in a wide chamber, blocks of rock stand
  off the middle so that the way splits round them and joins again. A deep road widens instead
  into pillared halls, their columns in two rows; a great shaft keeps its width; a branch's side
  passage (U9) widens a little.
- **Blind pockets:** about every 70 tiles, nearly half the time, a short passage of 8 to 22 tiles
  leads off to one side and ends in a small chamber.
- **Stretches:** the line's slower noise passes it through stretches of **fungus wood** (mycelium
  underfoot, caps, glowing fungus, giant mushrooms off the middle), **crystal** (clusters of
  crystals off the middle) and **flooded reach** (shallow water, deep pools in the chambers), and
  plain rock between. The middle of the line is never closed, so a tunnel can always be walked.

**The caverns** (core `local/deep-wild.ts`): every cavern is now its heart (as before) and **wild
ground** about it at its level, from about 900 m to 1.8 km out (a sunless sea's to 2.2 km), its edge
rough, laid chunk by chunk where nothing else is (a city's plan and a cavern's heart are left as
they are). Rock masses stand about open floor, with smaller pillars and spurs of rock among it, the
rock thickening toward the edge; the floor and what stands on it are of the cavern's kind:

- **A great cavern:** rough floor, stalagmites and loose stones, still pools, and here and there a
  field of crystals. A third of them are **warrens** instead: a maze of winding passages and small
  rooms (as are a quarter of the chasms).
- **A fungal forest:** mycelium, stands of giant mushrooms, caps and glowing fungus.
- **A lake:** dark water toward the middle, shallows, islands, and shores of sand and gravel.
- **A sunless sea:** water out to near its walls, islands, a shore of sand with boulders.
- **A burning rift:** cooled lava, ribbons of molten lava with a crust beside them, fumaroles.
- **Ruins:** the broken walls of the fallen city's streets on a grid, flagged floors, rubble,
  pillars and the odd statue.
- **A chasm or an abyss:** cracks across the floor (an abyss has a great pit in its middle).
- **A dwarven hall:** flagged floors with rows of pillars.

Each of the cavern's tunnels crosses it as a **trail**: along its line the floor is open (shoals of
sand across water, a bridge over a crack or the molten lava), so the cavern can always be crossed by
its ways; the rest is found. The tests walk out from the hearts of a fungal forest and a burning
rift along a way to beyond the edge. One walking in the wild ground is in the cavern for the travel
map of the deep (`deepWhere`). The deep's beasts of the cavern's kind roam it, about one group to
every chunk and a half of open ground about the wanderer (none in a city's cavern; game
`worker/fauna.ts`). A new object, **crystals** (`crystal`, a faint light), is drawn as a
placeholder for now. Laying a chunk of wild ground takes some 8 to 19 ms. The local map version is
26.

**Limits.** The places of U9 are laid as before (a small cavern, a maze, a hall), not as wild
ground. A cavern's wild ground is not yet shaped by what lies about it (a neighbouring cavern's
reaches may meet another's). The heart of a cavern keeps its own ring of rock, opened only where
the trails go through.

### U11: Height and depth (built 4 December 2026)

The deep uses its levels.

**Open air** (core `local/tiles.ts`, ground `air`): a tile of a level of the deep with nothing
underfoot. It is never drawn itself: the renderer (game `game/draw/renderer.ts`) draws the floor below
it, as many as twelve levels down, darker the further down (`BELOW_SLICE` a level), or darkness if
nothing is that near. It cannot be walked on (nothing finds its way onto it), but lets the eye
through, so from a ledge the floor below is seen.

**Climbing up and down** (game `game/game.ts`, `ledgeAt`, `climbLedge`): on a level of the deep,
walking into open air is a drop to the floor it falls to; the first time it is told ("The floor
ends at a drop of 6 m. Walk on again to climb down."), the second it is climbed down (the Climbing
check of the land's rock faces: done well, slowly, or fallen with its hurt) into whatever is there,
water included. Walking into a rock face with open floor one to four levels above it is climbed up
the same way, but only from under open air (a cavern's, or a drop's), never through the rock
between a hold's halls.

**The caverns' levels** (core `local/deep-wild.ts`): the wild ground of U10 is laid on its levels.

- **Terraces** rise one to three levels in the great caverns, the fungal forests and the ruins (two
  at most in the ruins; none in a warren, nor on a trail), with rock where a terrace's side meets
  the floor below, and open air over everything up to the top of the highest terrace.
- **What is sunk:** a lake's water lies two levels down below cliffs; a chasm's cracks are four
  levels deep (an abyss's maw eight), their floors strewn with stones and bones; a burning rift's
  lava runs in channels a level down. Open air lies above them up to the cavern's level.
- **Bridges:** where a trail crosses what is sunk, it crosses on a bridge at the cavern's level,
  open air either side (a sea's trails keep to their shoals, as before).
- **Stairs:** here and there (one tile in fifty along a terrace's foot or a cliff's edge) a stair
  goes up a terrace or down to a lake's shore or a crack's floor, its two ends on the same tile (the
  game's stairs lead to the nearest level with the way back).

**The cities:** open air lies over a city of the deep's streets and squares (and a hamlet's), three
levels up wherever nothing is built, so that from the upper floors of its buildings and its towers
the streets are seen below.

**The tunnels** (core `local/tunnels.ts`): every 500 tiles or so, a third of the time, the floor of
a natural tunnel falls away for five to nine tiles: a bridge two or three tiles wide crosses the
middle, with open air either side down to the drop's floor three levels below (rock, or shallow
water, with stones and now and then bones).

The tests climb a terrace and back down on a made-up cavern (`floors-test.ts`), and find the
terraces, the sunk lake and cracks with their bridges and stairs, the air over a city and a bridged
drop on a real world (`deepfoot-test.ts`, apart from `deep-test.ts` so that each keeps within its
memory). The local map version is 27.

**Limits.** The cities' plans are still laid on one level (their buildings have their storeys):
the shadow elf spires, grey dwarf terraces and deep gnome warrens stacked in the rock of the plan
above are not built yet, nor bridges between buildings. The places of U9 and the waypoints have no
levels of their own (no grotto on a ledge, no pool at the foot of a stair). A fall into open air
is only ever taken on purpose (a step into it twice); nothing knocks the wanderer off a ledge.
The open air over a terrace cavern adds up to three levels to each of its chunks (some 48 KB).

### Decided (4 December 2026)

- **The deep is denser** (core `gen/underworld.ts`, generator version 8). The upper deep has a
  cavern to every 450,000 km² of land (up to 420; before, one to 1.6 million, up to 140), at least
  170 km apart (before, 330), joined to neighbours up to 420 km off (before, 700) and, to join what
  is left apart, up to 756 km. The lower deep has one to every 2.2 million km² (up to 110; before,
  one to 7 million, up to 40), at least 380 km apart (before, 700), joined up to 700 km off, and
  its parts are no longer joined by longer tunnels, since each has its great shaft. A sinkhole is
  made near a cavern with no way in one time in five or so (before, more than half), the caverns
  being more. On the worlds tried, a tunnel now runs some 190 to 210 km at the first quartile and
  235 to 270 km at the median (about four days on foot; before, 450 to 600), and the longest about
  730 km (before, over 2,000). There are some 400 caverns above, 70 below, and 100 to 150 cities.
  The making of the deep was sped up to match (each distance reckoned once; a lower bound by
  latitude before the great-circle distance): some 0.3 seconds a world, against 0.2 before.
- **The order:** U8, then U9, then U10 and U11 together.

## From play (4 December 2026)

- **Talk below.** The folk of the deep do not speak of the surface's weather or season. Below the
  upper deep (60 m down and more), a rumour's opening line is drawn from talk of the deep instead:
  the lamps, the damp, the fungus crop, the tremors (`game/town/talking.ts`, `DEEP_TALK`).
- **Trades of the deep.** One born in a city of the deep begins in the deep's own trades: fungus
  farmer, grub rancher, lamplighter and the rest ([creation.md](creation.md#occupations)).
