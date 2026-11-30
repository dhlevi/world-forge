# Monsters

The monsters of the game: what they are, where they are met, what harms them, and the contracts
the notice boards post on them. The first part was built on 29 November 2026 (stage M1). It is
tested by `monster-test.ts`, `quest-test.ts` (the contracts) and `city-test.ts` (the sewers).

## What was asked

- A handful of monsters, taken from the core bestiary (`core/src/nature/bestiary.ts`, the one the
  atlas shows), not a new list.
- City sewers populated by sewer monsters.
- Witcher-style contracts on the notice boards, once the city view and the quests were done.
- A weakness is a big advantage, never a requirement: a monster can be killed without its bane,
  only with more risk.

## The monsters, as built

Monsters are species of the local map (`core/src/local/fauna.ts`), with a `monster` record:

- `kind`: undead, cursed, giant, beast or vermin;
- `weak`: the banes that harm it most, silver or fire;
- `warded`: whether common weapons harm it little;
- `regrows`: whether it mends its wounds;
- `below`: where it lives under the land (sewer, crypt, cave);
- `lore`: what the learned and the hunters say of it;
- `signs`: what it leaves behind, for a hunter reading the ground.

Their fights are in `rules/beasts.ts`. Every monster uses a new way of attacking, `sight`: it sets
on whoever it notices within 14 tiles, and its group joins it. Monsters are slow to break, and
several never do.

| Monster | Where | Bane | Notes |
|---|---|---|---|
| Ghoul | the wild (bestiary), crypts, sewers | silver, fire | packs of two to four, by night |
| Werewolf | the wild (bestiary) | silver | warded, mends its wounds |
| Troll | the wild (bestiary), caves | fire | mends its wounds, keeps out of the sun |
| Giant spider | the wild (bestiary), caves | fire | venomous bite |
| Striga | the wild (bestiary) | silver | mends its wounds, never breaks |
| Barrow-wight | crypts | silver | warded, chilling touch |
| Giant rat | sewers, caves | fire | packs of three to six |
| Sewer leech | sewers | fire | swims, drinks blood |
| Drowned dead | sewers | fire, silver | slow and strong |
| Restless dead | crypts | silver, fire | in ones to fours, never break |
| Wraith | crypts | silver | warded, a cold touch |
| Giant centipede | crypts, caves, the deep | fire | venomous bite |
| Blind cave lizard | the deep | fire | grazes; dangerous cornered |

Monsters of the wild come only where the region's bestiary names them, and they are rare: a few in
a thousand chunks. Most are met where a contract names them. Monsters walk upright with a body like
a person's (body plan `biped`, health plan `humanoid`) and are drawn with a placeholder figure in
`game/animal-art.ts`.

## Banes

- **Silver.** Two new blades carry the silver bane (`bane` on the item definition): the silver
  sword (1,200 copper) and the silvered dagger (160 copper), both sold at smithies.
- **Fire.** A torch held while it still burns is fire. With no weapon in hand it serves as a
  burning club. With a weapon in the other hand, it adds a blow of its own, "Thrust your burning
  torch at it" (blow id `torch`).
- **Struck with its bane**, a monster takes twice the harm and one point more
  (`rules/combat.ts`, `strikeBeast`). The telling says so ("The silver bites, and the flesh smokes
  about the wound.").
- **A warded monster** (werewolf, barrow-wight) takes 0.4 of the harm from anything else. It can
  still be killed with steel, only slowly.
- **Mending.** A monster that mends closes its wounds by 1.5 severity points a minute when it is
  not fighting (it has broken off, or lies up), and its blood comes back. A mortal wound does not
  stay mortal. Struck with its bane, it does not mend for an hour (`world/fauna.ts`, `regrow`). A
  fight carried through can kill it with steel. One that runs comes back whole unless its bane has
  struck it.

## Below the land

The animal bubble now holds one level at a time, the wanderer's (`Fauna.lv`). Going down a sewer
grate, a crypt stair or a cave mouth clears the bubble, as going onto the road does, and asks the
worker for that level's beasts. Coming back up asks for the ground's again, and the beasts there
come back where they were.

Below, the worker (`worker/fauna.ts`, `monstersBelow`) finds the places under the chunks about
the wanderer (core `LocalWorld.placesBelow`) and takes each one's kind:

- sewers;
- crypts, catacombs and ruins;
- caves, mines and wells.

It places one group for every 600 open tiles of a level, at most six. Each group is drawn from
that kind's monsters, weighted so that vermin are the most common, then beasts and the dead, and
the cursed are rare. The same place, level and week give the same monsters, so a cleared sewer
fills again the week after.

## Contracts, as built

There are three contract templates (`game/quests/templates.ts`, `CONTRACTS`; see quests.md):

- **The beast of a lair** (`contract_lair`). It needs a monster in the country's bestiary and a
  lair near.
  1. Read its signs at the lair (Tracking or Survival). The clue found tells what it is and what
     harms it (`clue.said`).
  2. Kill it where it lairs.
  3. Claim the bounty.
- **What comes by night** (`contract_night`). It is posted in a town whose country has a monster.
  The monster comes to the town by night (`byNight`) and is killed there. Then the bounty is
  claimed.
- **The sewers** (`contract_sewer`). It needs a town known to have sewers (`town.sewer`, from its
  ways down). It asks for so many of one sewer monster killed below; the notice gives their lore.

A contract's beast is placed at its place (`waitsAt`; `game/quests/contract.ts`) when the wanderer
comes within 260 m of it on the local map. It is placed once, and again only if it has been left
behind for six hours. A night-going monster at its lair is found asleep by day, which is a great
advantage. One that comes to a town by night comes only after dark.

## Not yet

- Monster parts as trophies and alchemical ingredients, and blade oils against each kind.
- Silver arrows and fire arrows.
- Monsters that fear a torch and keep from it.
- Fey, spirits, dragons and giants beyond the troll, and the atlas lairs' own creatures (backlog L1).
- Hunters' lore learned from books, and a skill check to know a monster by sight.
- Crypt and cave contracts beyond the lair, and contracts that ask for the monster's head as proof.

## Lairs, as built (backlog L1, L3)

The atlas's keys (core `keys/flavour.ts`) give each numbered place of a cave, dungeon, grove or
cavern its notes: creatures, traps or hazards, and treasure. The game now uses them.

- **The numbered places** come with the placed levels (core `local/under.ts`, `PlacedRoom`: a box
  of tiles, a name, its notes), and a grove's on the surface (`UnderPlan.surfaceRooms`).
- **Creatures** (`worker/denizens.ts`): a creature note is read for what it names and how many
  ("three skeletons", "a pack of ghouls", "giant spiders"), and that group is placed in its room.
  Ghosts, spectres and shades are wraiths; the shambling dead are the restless dead; bears,
  wolves, boar and the rest are the common beasts. What the game has no creature for (a hermit,
  goblins, a cloaker) is only told. Besides the rooms' own, a few wander the level (one for every
  1,200 open tiles), by the place's kind: the dead most in crypts and catacombs, vermin in sewers
  and caves, beasts in the deep.
- **Told** (`game/below.ts`): stepping into a numbered place for the first time tells its name and
  its notes (not its treasure), once a game.
- **Treasure** (`game/treasure.ts`): a treasure note is read for the things it names (coin by its
  count and metal, rings, necklaces, gems, potions, maps, books, blades, trinkets), made in the
  chest or pouch it names, and laid in the room's chest, urn or tomb, or on its floor, when the
  wanderer first comes within 40 tiles. Two new things: the gemstone (150 copper) and the trinket
  (a chalice, a figure, a candlestick; 45 copper).
- **New monsters for them:** the restless dead (silver, fire), the wraith (silver; warded), the
  giant centipede (fire), and the blind cave lizard of the deep (a grazer, dangerous cornered).

## Groves, as built

The atlas's glades (core `lairs/lair.ts`, `buildGlade`) are laid on the local map
(`local/under.ts`, `planGrove`):

- **The land:** the clearings opened to grass, the paths worn, and the forest round them as trees.
- **Water:** pools, springs and the stream as shallow water.
- **What stands there:** standing stones, an altar, a shrine (a totem), a well, huts of wattle
  with a hearth, a camp with its fire and tents, and broken walls.
- **The great tree** stands at the grove's heart. Where it is hollow, a rope goes down beside it to
  the chamber among its roots, a level below.

The grove's numbered places hold their creatures and treasure as a cave's do.

## The Underworld, begun (backlog R3)

A deep cave's last stair (lairs/lair.ts, the way down to the cavern named in its tags) now leads
to that cavern of the Underworld. The cavern is laid out ten levels below the cave's deepest
(`local/under.ts`, `DEEP_BELOW`; its map from `lairs/deep.ts`, its site from `lairs/deep-site.ts`,
shared with the atlas). It comes out on open floor nearest the cavern's heart. The first time down
is a long descent: three hours pass, and the cavern is named.

It has its numbered places, creatures and treasure, and wandering beasts of the deep:

- blind cave lizards;
- cave trolls;
- great spiders;
- giant centipedes.

The cavern's own tunnels and shafts lead nowhere yet. Its plants, its light, its peoples and
cities, and the lower deep are still to come.
