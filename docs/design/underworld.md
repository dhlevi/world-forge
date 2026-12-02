# The Underworld and the delves

Completing the world below before the economy and the politics that move above it (backlog R3, D2,
C2). Each part is marked **Decided** (the user's design) or **Proposed** (a suggestion to agree or
change). What exists is in monsters.md (The Underworld, begun) and npcs.md (Dwarven delves).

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

## Stages (proposed)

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
  from where the game began, as on the surface.
