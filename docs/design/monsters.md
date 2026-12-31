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
`game/draw/animal-art.ts`.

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

## The sewers and the warrens, as built (4 December 2026)

From play: hostile beasts killed a new character so quickly that there was no way to learn to
fight. As in many roguelikes, the first levels below now hold the easiest foes, and the deeper ones
harder.

- **Tiers.** A monster's record has a `tier`: 1 for the gentlest (giant rat, sewer leech, kobold,
  giant centipede), 2 for those a little harder (goblin, drowned dead), and 3, or none given, for
  the rest. In a sewer, `monstersBelow` (`worker/fauna.ts`) sets out only tier 1 on the top level
  and tiers 1 and 2 in the cisterns; the warrens below take any. Giant rats also come in smaller
  packs (two to four) and fight a little worse than before.
- **Kobolds and goblins** are new monsters of the sewers and caves (`core/src/local/fauna.ts`,
  `rules/beasts.ts`). A kobold is small and wary, jabs with a sharpened stick, and breaks easily
  (its group runs when the first falls). A goblin is quicker and meaner, with a notched knife, and
  holds a little longer. Both fear fire.
- **The minotaur** (D3, 9 December 2026: dungeons.md) keeps the heart of a labyrinth and is met
  nowhere else (the key's notes put it there; it keeps to its lair, and never wanders). It is a
  giant of tier 3: an axe that hews and horns that gore, never breaking, and it hates fire.
- **The warrens.** Under half of a city's deeper sewers (those with cisterns), two more levels of
  natural caverns lie below the cisterns (`dungeons/core.ts`, `townUnderground`, tag `warrens`;
  `dungeons/kinds.ts`, `warrenLevel`). They are rough rock, not masonry: chambers joined by crooked
  passages that loop, each a den, a nest, a midden or a pool cave, and on the lowest the chief's
  hall. The key (`dungeons/key.ts`, `warrenNotes`) puts kobolds in the chambers of the first level,
  goblins below, and the goblin chief and his band in his hall; rats and a giant centipede are
  among them. Wandering groups there are mostly the small folk. The placed levels are of the kind
  `warren`, which counts as a sewer for what lives there.

| Monster | Where | Bane | Notes |
|---|---|---|---|
| Kobold | sewers, caves, the warrens | fire | tier 1; wary, in twos to fives, quick to run |
| Goblin | sewers (cisterns), caves, the warrens | fire | tier 2; in twos to fours, a chief below |

## More monsters, as built (31 December 2026; backlog N59)

Asked from play: wendigo, banshee, leshen, bugbear, owlbear, gryphon, ents, hags, slimes, cockatrice, basilisk. All are species of
the local map with their art; bugbear and treant are new to the bestiary (the last in it, so that what each region had stays). Each has
one thing it does past its blows (`game/combat/powers.ts`), and a way to meet it.

| Monster | Where | Bane | What it does | How it is met |
|---|---|---|---|---|
| Wendigo | boreal and arctic wild, by night | fire | calls from the dark in the voice of a companion, or someone known; the sight of it close shakes the arm; breathes cold; mends | do not go to the voice; will; fire |
| Banshee | wetland, forest, cursed land by night; crypts | silver | wails every half minute: strength gone for a minute; warded | will, a ward on the mind, distance, silver |
| Leshen | the woods | fire | calls the wolves about (or two of its own); roots hold one's legs; comes for one who fells a tree in its hearing; mends | keep moving; cut free with a blade; fire |
| Owlbear | forest, by night | fire | its hug holds while it squeezes | break free (Athletics); kill it fast |
| Griffon | mountain and grass, by day | fire | its stoop bowls one over; hurt enough, it flies | quick feet |
| Bog hag | wetland, cursed land, a witch's grove | silver | hexes blows and guard; mud in the eyes, blind for some seconds | will, quick feet, silver |
| Cockatrice | farmland, grass, dry land | fire | each wound stiffens the body toward stone | a long weapon, or a bow |
| Basilisk | dry land and mountains; caves | silver | its gaze stiffens, every few seconds | the defensive stance (eyes on its feet), the dark |
| Bugbear | forest and mountain by night; caves | fire | lets one come within three paces, and its first blow is hard to turn | a light, a good ear |
| Slime | sewers' cisterns, caves (tier 2) | fire | eats armour where it strikes and the blade that cuts it; cut, it parts in two (once) | blunt weapons, fire, walking away |
| Treant | forest, and the heart of some druids' and dryads' groves | fire | nothing, unless a tree is felled in its hearing, or it is struck | leave it be |

- **The stiffness** is the body's own paralysis (`Health.poison('paralysing')`): it slows, passes in an hour, and does not kill of
  itself; but one who cannot move cannot fight.
- **Held** by roots or arms (`GroundHazards.seize`): as in a web, but only while the monster lives, fights and is near. It is kept in the save.
- **Contracts** name them as they name any monster of the country; not a treant, which harms nobody who does no harm.
- **The notes of places** that spoke of banshees, owlbears, basilisks and the rest now have them there, where before they were only told of
  (a banshee was a wraith).
- **Not done:** a mirror against a basilisk; cold iron against the fey (N60); trophies of their own beyond hide, claws and teeth.
- **Tests:** `powers-test.ts`.

## Contracts, as built

There are three contract templates (`game/quests/templates.ts`, `CONTRACTS`; see quests.md):

- **The beast of a lair** (`contract_lair`) and **what comes by night** (`contract_night`) are
  hunts, each a Chapter (from play, 11 December 2026; quests.md, Monster hunts):
  1. Read its signs where it last struck (Tracking or Survival). The clue found tells what it is
     and what harms it (`clue.said`).
  2. Follow its tracks from there to its lair (one trail sure, one old and false). The night-goer's
     den is a cave, ruin, crypt, mine, camp, tower or barrow within 8 km, or a den of its own.
  3. Kill it at its lair, or by night where it struck.
  4. Claim the bounty.

  A hunt may grow (35 in 100) to a Story: it had a mate, killed at the lair too.
- **The sewers** (`contract_sewer`). It needs a town known to have sewers (`town.sewer`, from its
  ways down). It asks for so many of one sewer monster killed below; the notice gives their lore.

A contract's beast is placed at its place (`waitsAt`; `game/quests/contract.ts`) when the wanderer
comes within 260 m of it on the local map (a night-goer also where it struck, after dark). It is placed once, and again only if it has been left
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
  wolves, boar and the rest are the common beasts. Notes that name people are the people of the
  place (`game/below/dwellers.ts`). Since 23 December 2026 every note names one or the other: those that
  told of what the game has not (a cloaker, a dryad, a gelatinous cube) were written anew. Besides the rooms' own, a few wander the level (one for every
  1,200 open tiles), by the place's kind: the dead most in crypts and catacombs, vermin in sewers
  and caves, beasts in the deep.
- **Told** (`game/below/below.ts`): stepping into a numbered place for the first time tells its name,
  who is there and what hazards lie on its ground, once a game; not its treasure, nor its traps,
  which are hidden.
- **Treasure** (`game/below/treasure.ts`): a treasure note is read for the things it names (coin by its
  count and metal, rings, necklaces, gems, potions, maps, books, blades, trinkets), made in the
  chest or pouch it names, and laid in the room's chest, urn or tomb, or on its floor, when the
  wanderer first comes within 40 tiles. Two new things: the gemstone (150 copper) and the trinket
  (a chalice, a figure, a candlestick; 45 copper).
- **New monsters for them:** the restless dead (silver, fire), the wraith (silver; warded), the
  giant centipede (fire), and the blind cave lizard of the deep (a grazer, dangerous cornered).

## Locks, traps and hidden things, as built (30 November 2026)

Decided with the user: traps are found and disarmed with **Trapping**, and those with a mechanism
need **Artificing** too; a few traps kill outright, but they are rare, and noticing and searching
give the wanderer a fair chance; breaking into houses is **burglary**.

- **Locked doors** (core `door_locked`, `game/below/locks.ts`): walking into one says it is locked, and
  its make (poor, common, fine or masterwork, by its tile). The skill menu offers:
  - **Pick the lock** (Lockpicking, with lockpicks; a fumble snaps a pick);
  - **Force it** (Athletics; a crowbar adds 15): loud, and the lock is broken for good;
  - **Unlock it** with a key from the place, which also opens it when walked into.
- **Locked chests:** 55 in 100 of the chests in a place below, 35 in a house, 15 out of doors (by
  their tiles). A locked chest is left out of the inventory screen's places until it is opened;
  forcing one may break a potion inside. A chest opened stays open (`game/below/sites.ts`).
- **Keys:** a key in a place's treasure is that place's (`Item.opens`), named for it.
- **New things:** the crowbar (15 copper, at the smithy and the store); lockpicks are now sold at
  the smithy.
- **Secret doors** (core `door_secret`): taken for wall until found; found, they are doors.
- **Traps** (`game/below/hidden.ts`): each trap a room's key tells of is laid in the room, on a floor
  tile, or in the lock of its chest, tomb or door when its words say so (a needle in a latch, a
  weighted lid). Its words say what it does: darts, a pit, a blade, a fall of stone, gas, a
  poisoned needle, an alarm, a cage, a ward.
  - **Deadly:** a blade, a fall of stone, a pit or a needle may be deadly: one in four of those
    whose words are cruel (spikes, stakes, scythes, poison), one in sixteen of the rest. A deadly
    trap kills unless the wanderer dodges (Dodge, hard); a deadly needle poisons.
  - **Others** maim: a dodge (Dodge) takes the worst off. An alarm rouses the place; a cage shuts
    the wanderer in for a quarter or three quarters of an hour.
- **Noticing:** coming within three tiles of a trap in sight, a Trapping check against how well it
  is hidden (hard; harder for a deadly one or a mechanism; the dark below makes it harder without
  a light); a secret door within two tiles, harder still. Once an hour for each.
- **Searching** (the skill menu, on the wanderer's tile): ten minutes, and every trap, secret door
  and cache within five tiles looked for, with 25 added to the chance.
- **A trap found** is marked on the map. Stepping on it is done with care (Acrobatics; only a
  fumble sets it off). The skill menu offers:
  - **Disarm it** (Trapping, routine; a mechanism adds 15, and Artificing helps by a third of its
    level, or it is 20 harder without any; a deadly trap adds 10): a fumble sets it off;
  - **Set it off from a step away** with a pole, staff, spear or stick: safe, but for an alarm's
    noise and a gas's cloud.
- **A trapped lock** goes off when picked (but for a fine success) or forced, unless found and
  disarmed; the key does not set it off.
- **Hidden caches:** a quarter of the treasure below the land is hidden in a cache against a wall
  instead of its chest or floor. Searching finds it (very hard), and it opens as a cache with the
  things in it.
- **Burglary** (`world/law.ts`, `game/law/justice.ts`): a lock picked or forced in a house in a
  settlement, or a window climbed in at (`game/field/climbing.ts`), is a crime when seen: those who saw
  it think the worse of the wanderer and the watch is called. The fine is 50 copper (by the
  place's harshness), with days in the cells for a second. A house's outer door is now barred by
  night and when no one is in, and is picked or forced the same way (npcs.md, Homes and households,
  10 December 2026).

## Hazards underfoot, as built (23 December 2026; backlog N46)

From play: a place that spoke of brambles with a numbing sap had no brambles in it. What a key
tells of is now there, and does what it says.

- **Seen or hidden:** a key's note of danger is a **Hazard** if it lies in plain sight and a **Trap**
  if it does not (core `keys/hazards.ts`, `HAZARDS`; `keys/flavour.ts`). Traps are laid, noticed and
  sprung as above, and no longer told of on entering. Notes that could not be honoured were written anew.
- **Laid** (`placeHazards`, core `local/under.ts`): a patch of the hazard's own tiles on the floor of
  its place, the same each time, never against a stair or a door, nor on a path. One there is no room
  for is not told of.
- **Stepping on one** (`game/below/ground-hazards.ts`): the first step says what is there and stops, a
  second goes in; a run stops short.
  - *Held:* webs and hanging vines and bogs, until struggled out of (Athletics; easier each try, a
    blade helps with webs and vines, a load hinders). Vines let go from a height.
  - *Numbed:* thorn-brambles scratch, and the sap may take the use of the limbs for a minute or more:
    no step, no blow, no guard. Acrobatics picks a way between the thorns.
  - *Asleep:* sleep-blossoms and vapour vents, an hour to three (constitution).
  - *Other:* puffballs blind, dream spores show what is not there, mold and bad air choke, scree and slick
    stones throw, crystals cut, hot stone burns (worse in mail); a mushroom ring dances its guest till
    they tear free, or till dawn.
  - *Stones:* one hums, and sickens whoever stands beside it; a druids' ward weighs on iron within four tiles.
  - *The still pool:* drunk of, it takes some hours and leaves the drinker light of heart.
- **Cut away:** webs, brambles and vines, with a blade, two minutes a tile. Being held is kept in the save.
- People and beasts are not caught by them.
- Tests: `scripts/underfoot-test.ts`.

**A grove's stream** (core `local/grove-stream.ts`) runs on beyond the grove: up the land to a spring among
rocks, and down it to a river, a lake or the sea within some ninety tiles, or else to a pond among reeds or
a cleft where it goes under the ground. Roads and houses stand clear of it.

## Lairs that change, as built (30 November 2026; backlog L2)

The atlas's key gives each place its first residents; the game keeps who lives there now
(`game/below/sites.ts`, saved with the game) and shapes the worker's groups by it (`game/below/residents.ts`).

- **Killed for good:** a room's group keeps one id from week to week, so its dead stay dead; when
  the last dies the room is cleared.
- **Filled again:** a cleared room fills again after four to eight weeks (the same for a room each
  time), with what suits the place: beasts in caves, groves and passes; vermin and the drowned
  dead in sewers; spiders, rats and ghouls in towers and ruins; the dead in crypts and catacombs.
  One room in seven stays empty.
- **The restless dead:** a crypt or catacomb whose dead have not been laid to rest fills again with
  the dead within one or two weeks.
- **Laying the dead to rest:** once the rooms known in a crypt or catacomb are all cleared, the
  skill menu at its altar or a tomb offers an hour of rites (the wanderer's best Theology of any
  faith: 30 in 100 and more). Done well, the place is cleansed, and only vermin move in after.
- **Told:** a room whose residents have changed is told again on stepping in: the key's creatures
  dead ("so the tale went. They lie dead now"), or those who have moved in.
- **People move in too** (30 November 2026): a room of a tower, a ruin, a camp or a lived-in place
  may be taken by people instead of beasts: bandits (more likely the farther the place is from the
  towns, up to 30 in 100 more), deserters, smugglers, and cultists in towers and in crypts not laid
  to rest. A room people lived in is taken by people again.
- **Talked of** (`game/town/talking.ts`, `placeNews`): people within 30 km of a place the wanderer has
  been in say who has moved in, that it was cleared out, that its dead rest, or that its curse is
  lifted, among their rumours.
- **By the times** (7 December 2026; `game/below/residents.ts`, `times`): who takes an empty place follows
  the country about (the realm of the market nearest the wanderer, economy.md E4). In a war,
  deserters are four times as likely, and folk fifteen in a hundred likelier to take a place at all
  (and one more of them); within two years of a war's end, deserters two and a half times, eight
  more in a hundred. Where the country is poor (its market's condition under 35) or hungry (its
  harvest under 0.75), bandits are twice (or one and a half times) as likely, and ten more in a
  hundred. By a border with a rival, an enemy or a realm lately at war, smugglers three times.
- **Told on the boards:** the word of the places about was already pinned up (game/town/gossip.ts); the
  boards now carry the realm's notices too: a call to arms in a war, the order of a murrain, the
  council's price of bread in a dearth, and hands wanted after a great sickness.

## People in the places, as built (30 November 2026; backlog L1)

The keys of towers, ruins, camps, prisons, schools, commanderies and retreats name people as often
as beasts. Those are placed in their rooms as people (`game/below/dwellers.ts`; world/population.ts,
`extra`), standing about the room:

- **Read from the note:** the people it names and how many ("three bandits", "a band of
  stragglers", "soldiers dicing"; a plural with no number is three).
- **Hostile:** outlaws and bandits, deserters and mercenaries, cultists, smugglers. They are a
  band (one home), and set on the wanderer and rob them as robbers on the road do.
- **Not hostile:** hermits, hedge witches, scholars and apprentices, witch hunters, brothers and
  priests, knights, soldiers, turnkeys, prisoners, hunters, and travellers, to be talked to.
- A note that names a beast the game has is the beasts' (`worker/denizens.ts`).
- **Killed for good:** their ids do not change; the dead stay dead, and the room is cleared with
  the last of them, to be filled again in time as above.

## Work in the places, as built (30 November 2026)

Four kinds of work on the boards and asked by people (`game/quests/templates.ts`, `PLACE_JOBS`;
`game/quests/places.ts`). The country's ruins and lairs now carry their id, kind, and curse.

- **Clear a place** (`job_clear`; inns, taverns, barracks, the orders; reeves, stewards, millers,
  carters, drovers): a tower, ruin, camp, mine, cave or lived-in place. Done when every resident
  group found there is dead (those of a level not yet gone down to are not counted); then told.
- **Lay the dead to rest** (`job_rest`; temples and shrines; priests, monks, sextons): a crypt or a
  catacomb. Done when its dead are laid to rest (the rites at an altar or tomb, once cleared).
- **Fetch an heirloom** (`job_heirloom`; merchants, nobles, widows, stewards): a family
  reliquary lost in a tower, ruin, crypt, mine or cave. It is put in the first numbered place
  beyond the entrance that is stocked (its chest, or its floor), marked as the quest's; carried
  back, it is handed over.
- **Lift a curse** (`job_curse`; temples and shrines; priests, wise women, hermits): the ruin or
  crypt at the heart of a cursed land (core `under.ts`, `UnderPlan.cursed`), told with the curse's
  story. Once what haunts it is cleared, the skill menu offers **Lift the curse on this place**
  where the wanderer stands (the rites, by Theology); done, the curse is lifted (talked of after),
  and its dead do not return.
- The cursed land itself changes when its curse is lifted at its heart: see *Cursed lands*.

## Cursed lands, as built (1 December 2026; backlog R2)

The world's cursed woods, mires and deserts (core `gen/special.ts`) are laid on the local map as
their curse has made them, and the curse does to the wanderer what its kind does (`game/below/curses.ts`).

- **Each land's curse is chosen with it** (generator version 4), by its kind of land, and its story
  is told from that curse's own causes: a wood withers, its dead walk, it whispers, it wastes, its
  beasts are not beasts, its ways twist, or winter never leaves it; a mire drowns (or any of the
  wood's but the beasts and the maze); a **cursed desert** (one or two in a world, where there are
  deserts far from the towns) leads astray, or its dead walk, or it whispers, or it freezes. A
  wood or (more often) a mire may lie under the Poisoned Spring. Worlds made before keep their
  kind read from the story.

- **The land** (core `local/chunk.ts`, local-map version 15): the land is first laid as it was,
  and kept; then grey **blighted ground** in place of grass and leaf litter, **dead trees** and
  twisted **gallows trees** in place of living ones, **dead thorn bushes** in place of green
  growth, and **black water** in a cursed mire. Where the dead walk, open graves and bones lie
  about; where the whispering is, standing stones carved with what no one remembers carving.
- **Coming in and going out** is told: the land's name, its curse, and one of its signs ("No bird
  or insect is heard near it.").
- **Every curse** weighs on the spirits while the wanderer is in the land, and doubles its own
  creatures (the cursed and the undead) while it halves the rest (`worker/fauna.ts`).
- **The Withering** (blight): nothing can be foraged, and the beasts and birds are few (a seventh
  of their number); no bird sings.
- **The Unquiet Grave** (the restless dead): the **risen dead** come up out of the earth and walk
  by night (a new creature, `risen_dead`: nocturnal, weak to silver and fire).
- **The Drowned Call** (a mire): by night, within ten tiles of water, voices call from it. Each
  hour the wanderer's will (Willpower) may hold; if not, they come to themselves standing in the
  water with no memory of walking there. Asleep, it is a dream of the water.
- **The Whispering:** the longer one stays, the worse the spirits, and tunes not one's own.
- **The Wasting:** tiredness grows by the hour, and rest does not lift it.
- **The Beast Shape:** its beasts are not quite beasts (its creatures doubled).
- **The Poisoned Spring** (woods and mires): its waters are bitter, and black in the mires;
  drinking them, or water carried from them, is likely to give **bitter-water sickness**
  ([illness.md](illness.md)). Lifted by the rites at its heart (`job_curse`).
- **The Long Winter** (any land): the weather is deep winter all the year (the climate the weather
  is made from is the coldest: the warmest month below freezing), so body heat, clothes, fire and
  shelter decide whether one lives through it; the land lies under snow and its shallows are ice
  (core `local/chunk.ts`), its broadleaf trees dead and its pines under snow.
- **The Endless Maze** (woods and deserts): off the roads, every sixty steps a Survival check
  (hard) keeps the wanderer's bearings, or they come out somewhere else, 40 to 110 tiles off,
  having walked a while. On the travel map, each step through the land off a road may lead astray
  (a third of them are tested): the journey stops 1.5 to 5 km off, some hours later, and going on
  plans the way again from there. Old boundary stones lie about the land.
- **Lifting it:** each kind of curse has its own work on the boards and from the priests and
  wise folk (`game/quests/templates.ts`, `CURSE_JOBS`; see *Work in the places*):
  - the Withering and the Unquiet Grave: clear the heart, and the rites there (`job_curse`);
  - the Beast Shape: break its power (clear the heart), then the rites (`curse_beast`);
  - the Long Winter: carry firewood to the heart and kindle the summer fire there (`curse_winter`);
  - the Whispering: find the whispering idol at the heart and burn it in a fire (`curse_whisper`);
  - the Wasting: find the wax image at the heart and burn it in a fire (`curse_wasting`);
  - the Drowned Call: raise the bones of the drowned from the heart and bury them in a
    graveyard (`curse_drowned`);
  - the Endless Maze: find the boundary stone at the heart and set it back by a road
    (`curse_maze`).

  The rites alone do not lift the curses that have their own way (the skill menu says what is
  said to lift it). The heart is the cursed land's own ruin, crypt or village (its site's tags
  `curse:` and `heart:`); a cursed place elsewhere in the land is cleansed alone. The land then **heals from the heart outward, 3 km a day**, a tile at a time along a
  ragged front: the grass and the living trees come back, the curse's effects stop where it has
  healed, its creatures go, and the beasts and birds return. A land 120 km across heals in about
  six weeks. Which lands are lifted, and when, is kept in the save.

`apps/game/scripts/land-test.ts` checks the land, its creatures, the curses in play and the
healing.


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

**On the travel map** (30 November 2026), groves are places of their own (tier `grove`; a sacred
grove where a druid circle keeps it):

- **Close out:** a small tree marks one, named when close enough.
- **Close in:** its layout is drawn over the land once it is more than 28 pixels across: the
  clearings in pale grass, the paths, the water, and its huts, shrines, altar, well, standing stones,
  camp and great tree (`worker/grove-shape.ts`, `components/WorldView.vue`).
- **Going there:** groves are listed under "Groves" in the travel list (G). A journey ends at the
  grove itself, to be walked into: there is no way below to enter.

## The Underworld, begun (backlog R3; since built out in underworld.md)

A deep cave's last stair (lairs/lair.ts, the way down to the cavern named in its tags) leads to
that cavern of the Underworld. Since U2 (docs/design/underworld.md) it is a way into the deep: it
opens the travel map of the deep, and the cavern is laid out under its own place (`local/deep.ts`;
its map from `lairs/deep.ts`, its site from `lairs/deep-site.ts`, shared with the atlas). The way
down takes some four hours, and the cavern is named on arriving.

It has its numbered places, creatures and treasure, and wandering beasts of the deep:

- blind cave lizards;
- cave trolls;
- great spiders;
- giant centipedes.

The cavern's own tunnels and shafts lead nowhere yet. Its plants, its light, its peoples and
cities, and the lower deep are still to come.
