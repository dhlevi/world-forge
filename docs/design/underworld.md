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
- **In the game:** a deep cave's last stair goes down to the cavern it names, laid out ten levels
  below the cave (core `local/under.ts`, `lairs/deep.ts`), with its numbered places, creatures and
  treasure. Its own tunnels and shafts lead nowhere yet. Delves have their halls (gate halls, an
  avenue, districts from the dungeon generator, the deeps) and their people at work (D1).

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
