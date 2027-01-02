# Backlog

Improvements and fixes found in playtesting, sorted by kind and placed in the order they should be
built. Each item says what the game does now, how large the work is, and what it depends on. When
an item is built, it moves to its design document (in [design/](design/)) with the decisions taken,
and its row here is marked **Done**.

Read it with [architecture.md](architecture.md) (where the code for each kind of work goes) and the
design documents named in each row.

**Sizes:** S, an afternoon (a rule changed, a few lines in a few files); M, a day or two (a new
module or screen on existing systems); L, a stage of its own (several modules, a test script, a
design round); XL, several stages (a new system that others build on).

**Status:** *Bug*, the game does not do what it says or should; *Partial*, some of it exists;
*New*, nothing of it exists yet.

## Order of work (decided: bugs first, then quick wins, then larger systems by dependency)

1. **Phase 1, bugs:** what is broken or blocks play.
2. **Phase 2, quick wins:** high value for little work, built on systems that exist.
3. **Phase 3, systems on what exists:** medium work that extends existing systems.
4. **Phase 4, new systems:** large work, in dependency order.
5. **Parked:** waits on a system that does not exist yet (as combat stage 5 does).

### Phase 1: bugs

| ID | Item | Size |
|---|---|---|
| N1 | People who say they step aside do not let the wanderer pass. **Done** (21 November 2026). | S |
| B2 | People crowd buildings until the wanderer cannot move through them (temples, guildhalls). **Done** (21 November 2026). | M |
| W8 | On the travel map, roads appear too late, after the wanderer has walked off them. **Done** (21 November 2026). | S |
| D1 | Dwarven cities (delves) have no people in them. **Done** (21 November 2026). | M |
| W4 | The sea can be drunk from; it should be salt and undrinkable (lakes and rivers stay fresh). **Done** (21 November 2026; lakes below the sea's level no longer taken for the sea, and a well in every settlement, 24 November 2026). | S |
| J1 | Giving up a debt in the journal stopped its interest, the creditor's men and the law. **Done** (28 November 2026). | S |
| J2 | A debt waived by the creditor's death showed as "(undefined)" in the journal. **Done** (28 November 2026). | S |
| N6 | A failed Persuasion could be rolled again for nothing by ending the talk and beginning another. **Done** (28 November 2026). | S |
| N7 | With ten or more options in a talk, the later ones (Deception, the bribes, Farewell) had no key. **Done** (28 November 2026). | S |
| N8 | People who fled the wanderer walked back to their place and could be set on again. **Done** (29 November 2026). | S |
| N9 | Bystanders only stood and watched a killing in the street. **Done** (29 November 2026). | M |
| C9 | A body's belongings could not be taken one at a time, only the whole body lifted. **Done** (29 November 2026). | S |
| F6 | Skinning a bird said a blade was wanted, though a knife was carried (birds have no hide). **Done** (29 November 2026). | S |
| I9 | A place's menu (a tavern's, an inn's) could be opened from the sewers below it. **Done** (8 December 2026): no place's menu below the ground (`session.belowGround`). | S |
| N10 | A rabid dog killed the wanderer in a city street while onlookers stood and watched. **Done** (8 December 2026): those about come to the aid of a wanderer set on unprovoked, by a beast or a person: the watch and the bold fight, children run, the rest cry for the watch, and more are sent for (`game/law/rescue.ts`; npcs.md, Help for the wanderer). | M |
| I10 | The city view showed neither the time nor the wanderer's needs. **Done** (8 December 2026): the clock and the needs at the head of its panel, and a meal, drink or night's rest says what it did. | S |
| F8 | The wanderer seemed to miss often, even with a high chance. **Checked** (8 December 2026): the chance shown and the roll agree (tested over many blows); a blow that landed without harm was told in the colour of a miss, and is now told as a hit; a miss shows its chance and the roll. | S |
| B5 | Towns from play (8 December 2026): yards and gaps closed in by houses with no way in (and back doors on them, and a citadel with no gate); inns and taverns too small and laid out as houses; mansions without sensible rooms; the miller's household standing outside the mill. **Done** (8 December 2026): navigation.md, item 9 (Ways through the towns); local-map version 29, generator version 10. | L |
| B6 | Lit ground showed only when the light itself was in sight: a hearth through a doorway lit nothing. **Done** (11 December 2026): every light within reach casts light, stopped by walls, seen or not (survival.md, Day, night and light; `light-test.ts`). | S |
| C11 | Set on by robbers, the wanderer could take to the travel map at once and leave them behind. **Done** (10 December 2026): not while any who are set on the wanderer (a person fighting them, not only fending them off, or a beast attacking them) are within 30 tiles on the same floor and still a threat (not down, bound, yielded or fleeing) (`session.pursuer`; `house-test.ts`). | S |
| N11 | Anyone's house could be walked into and its cupboards and fire used; doors were never locked; its chests and shelves were empty. **Done** (10 December 2026): npcs.md, Homes and households (`game/town/households.ts`): leave by knocking, work or kin; told to go, then the watch where the people's law makes trespass a crime, or the household's fists; outer doors barred by night and when no one is in; furniture stocked by the household's means and taking it theft, while what the wanderer puts down stays theirs. | M |
| N12 | A proper reputation: Global, Kingdom, Region and City; Warrior, Hero, Criminal, Villainy, Trader and Academic, 0 to 100; only what is seen counts; disguises carry their own (outfits); the inventory screen remade. **Done** (10 December 2026): reputation.md, stages R1 to R3, and the review's small and medium batches (`world/reputation.ts`, `game/law/reputation.ts`, `game/law/outfits.ts`, the inventory screen; `reputation-test.ts`). | L |
| N13 | Factions: every group (standing, professions, guilds, towns, regions, realms, rebels, faiths, cults, beggars, thieves, the watch...), standings and memberships (many, some secret), rivalries and wars, opinions weighed across them. **Done** (10 December 2026): factions.md, stages F1 and F2 (`world/factions.ts`, `game/law/factions.ts`, `factions-test.ts`): moving unrest, the factions' quarrels in the streets, taking sides, ranks and what they give, the factions' own work, fences. **F3 done** (14 December 2026): a guild for each guild hall in each town (its craft's townsfolk its fellows); the hall's bench free and half-price lessons to members, members' teaching and stock from journeyman, better work and a master's mark from master; dear gifts toward a rank instead of dues; the `make` quest task, the guild's work of the wanderer's own making (factions.md, Stage F3). | L |
| N14 | Quest depth: guild quests, more family quests when asked home (growing to a Chapter or Epic), jobs that grow into chapters (a beast's victim's letter, its recipient's request, and so on), and a Deserter start for a soldier. **Done** (10 December 2026): quests.md, Quest depth (`game/quests.ts` hidden turns, roles bound later, found and learnt; the guilds' work; trouble at home; `game/law/desertion.ts`, patrols and camps; `depth-test.ts`). From review the same day: the family's trouble costs by its standing; place work only on places of the map; the save's later sections checked; the wanderer held in peace in the cells, fed and watered; quest making and the templates split, and the session's save sections and road wiring moved out. | L |
| N15 | From play: work felt like a single task, and a night contract's beast could not be looked for. **Done** (11 December 2026): quests.md, Monster hunts (contracts as Chapters: where it struck, tracks to its lair, the kill there or by night, sometimes a mate making a Story; turns at 35 in 100 on more templates; a Wisdom hint; where a beast waits in the journal and on the travel map; `depth-test.ts`). | M |
| C12 | From play: set upon by robbers while an inn's menu or another window was open, the wanderer was wounded and robbed without knowing. **Done** (13 December 2026): one coming at the wanderer anew, or a beast striking, closes every window over the map at once and says so (`world/strife.ts` onAttack, `screens/play.ts` underAttack; `conveniences-test.ts`). | S |
| N16 | From play, the conveniences: a count of the foes defeated on the character sheet; the crafting window in a tab for each skill; Q drinking from a carried waterskin with no water at hand, and Shift+E eating the next food ready to eat. **Done** (13 December 2026): README, Needs and Crafting (`game/combat/fights.ts` defeated, `game/wanderer/body-care.ts`; `conveniences-test.ts`). | S |
| N17 | From play, magic: spells in the spell book and the spellcraft window did not say what they would do; the sigils were small and looked like dots and lines; tracing a figure was too small to do. **Done** (13 December 2026): magic.md, Stage M7 (A spell told; Figures drawn): `rules/spell-words.ts`, `sigilArt`, `SigilFigure.vue`, a tracing page with a pen. | M |
| N18 | From play (15 December 2026), the town: the city view shows the sky, the clock and the weather (the side panel's dial); opening it keeps the party where it stands (not moved to a gate), and it is put aside on foot (Esc) or for the travel map from there; charges told once each ("witchcraft (3 counts)"); a household shuts a door left open behind the wanderer (and bars a picked lock again), and a door forced with them at home rouses them at once (burglary, charged once: the watch, or the head of the house); Shift+D draws or puts away a weapon, one set upon draws at once, and a blade carried bare in a settlement is a threat (folk think the worse; the watch tell the wanderer to put it away, then the town thinks the worse). **Done** (15 December 2026): `game/law/arms-drawn.ts`, `game/town/households.ts`, `screens/city.ts`, `world/law.ts`; `house-test.ts`. | M |
| N19 | Water (from play, 15 December 2026; decided with the user): [water.md](design/water.md). W1 the risk of deep water: keeping afloat by the load, the gear's weight against the body, armour, the cold and wounds; tiring, going under and drowning; a warning at the water's edge, and the odds on the travel map's swim. **W1 done** (15 December 2026; `water-test.ts`). **W2 done** (15 December 2026): rafts and punts built, launched, boarded and poled across deep water, held back by a river's current; rowing boats hired for the day. **W3 done** (15 December 2026; generator version 17; `crossings-test.ts`): a bridge to every part of a town a river runs through; footbridges, timber bridges and ferries (a bell to ring, a fare) near settlements where no road crosses; fallen trees over small rivers in the remote wild; the route's warning with the odds of swimming. **W4 done** (16 December 2026; `voyage-test.ts`): passage from a port's docks by ferry or ship, on deck, in a cabin or worked as crew; the days at sea with storms, pirates, sickness, a man overboard and a passenger's word; landing at the other port's docks. **W5 done** (16 December 2026): work at the docks between ports (a cargo, a letter, a deserter, a debt); news over the sea in days; sickness carried by ship, and a quarantined port shut to ships. Water plan complete. **From play** (16–17 December 2026): nautical sea routes with stops on the way, the ship on the travel map, a passenger escorted over the sea (the party's fares), a passage asked of a sailor in talk, riverboats between river towns, and a cargo of one's own bought, shipped and sold by the lot. | XL |
| N20 | From play (17 December 2026), the smaller leftovers: townsfolk in drink of an evening (shown, easier to talk round, harder to bargain with); poisoned blades on the underworld's rogues and some robbers; a worked-out stope's roof falling behind the miner; quarrying bare rock; the elves' mithril; shellfish beds, pearls and coral (wading and diving); a bird's or swimming form passing rivers on the travel map. **Done** (17 December 2026; `smalls-test.ts`, `river-test.ts`). (The alchemists' members' half price, a Storm striking the tallest and the wanderer's own drink were already built.) | M |
| N21 | A ship of one's own, a crew and a party (decided with the user, 17 December 2026): [water.md](design/water.md), W6, in five stages: **W6a** the party ([party.md](design/party.md), P1 to P5; **all five built 22 December 2026**: company, fighting together, keep and gear, minds of their own, the rarer sort; companions on land: hired or joined, following and fighting, wages and food, their own talk; escorts as one kind); **W6b** (**built 23 December 2026**) the deck as a local map, gone to at any time at sea, walked about, crew and passengers talked to, pirates fought there; **W6c** (**built 23 December 2026**, but for the taking of one: W6e) a ship bought or taken, sailed freely, moored and kept in repair; **W6d** (**built 23 December 2026**) the crew hired to posts (mate, helmsman, cook, surgeon, carpenter, boatswain), paid and fed, their humour, desertion and mutiny, any of them brought ashore in the party; **W6e** (**built 23 December 2026**) pirates hunted, and being one (prizes, a price on one's head, a pirates' haven). | XL |
| N22 | A fish's form in magic (and swimming in it): fish are catches only, not beasts of the world, so there is none to learn; wants fish as creatures in the water (and the deep's), with a form that cannot leave it. | M |
| N23 | From play (18 December 2026): the city view's buildings by the minutes to walk there; tracks spotted on the road in passing only from Tracking 22, and passing learns a quarter as much, with a "Look for tracks" setting on the journey (T) that looks often but slows the walk (three times as long unskilled, half again at 60); walking into flames warned of once, and burning at once and every 5 seconds there; townsfolk going to a fire and beating it out (up to 10, each beside it a 30 in 100 chance a minute), and the watch some minutes after arson rather than at once; every blow at a beast alarms those about, even one already fighting; a dirty wanderer smelt downwind further and on every side close by, sneaking or veiled; a beast killed no sin to a faith of nature (only a tenet against hunting or meat would make it one, and no faith holds one yet); the season a game begins in chosen at creation (the south's half a year on; kept in the save). **Done** (18 December 2026; `fromplay-test.ts`). Then (18 December 2026): a beast frightened or set to fight acts at once, whatever it was about, so a hare at rest no longer sits out blow after blow with its neighbours (`world/beast-fights.ts`, `startled`). | M |
| N24 | Arrest, the court and prison (from play, 19 December 2026; decided with the user): [justice.md](design/justice.md), in five stages: **J1** the arrest and the court (a harsh law cutting down one it would hang; the arrest and the magistrate as dialogs: go quietly, break free, fight on, pay the fine; led to the court in real minutes; the condemned held until dawn; the cells feeding, watering and tending); **J2** a real cell in the prison keep or the lockup, the gear to the stores, a day at a time, let out at the gate; **J3** carted to the nearest prison for long terms; **J4** escape (the lock, a turnkey, the wall, the pit's tunnel; wanted across the realm, bounty hunters); **J5** rescue by someone from the wanderer's life. **Done** (19 and 20 December 2026; `court-test.ts`, `escape-test.ts`, `pit-test.ts`): J1 to J4, with pursuit by what the watch see or are told, the prison's turnkeys hunting a missed prisoner, wanted posters, and the pit (its cellmate and old tunnel); J5, rescue by one of the wanderer's people. | XL |
| N25 | The cantrips (20 December 2026; decided with the user): fifteen small spells after D&D's, each crafted from the parts, with what was missing added: a fire on one place, held lights that go with the caster, Move Fire, a "towards you" way, the Vertigo and Swarm compounds, and the focuses of regard, the next deed, wear and words; in an apprentice's primer and among the first spells. [magic.md](design/magic.md), Stage M11. **Done** (`cantrips-test.ts`). | L |
| N26 | The spells of the first rank (20 December 2026; decided with the user): forty after D&D's first-level spells (Ceremony left out), crafted from the parts, with what was missing added: a trigger when you strike, the Venom and Thorns compounds, Jump, the focuses of the voice, tongues, lore, food, a familiar and a beast's senses (seeing through its eyes), frost that trips, slick ice, food purified; in a journeyman's grimoire. [magic.md](design/magic.md), Stage M12. **Done** (`firstrank-test.ts`). | L |
| N27 | The spells of the second rank (20 December 2026; decided with the user): twenty-two after D&D's second-level spells, crafted from the parts, with what was missing added: silence over a place and on a person, Blur, Dust Devil, lifting another, Misty Step, the Fury and Rapture compounds, the focuses of metal, a trait, size and a message (Animal Messenger answering the quests that wait on word); in an adept's tome. [magic.md](design/magic.md), Stage M13. **Done** (`secondrank-test.ts`). | L |
| N28 | The spells of the third rank (20 December 2026; decided with the user): twenty-eight after D&D's third-level spells, with the gaps M13 left. **Done** (20 December 2026): magic.md, Stage M14, as built: Flicker and Flight, the focuses being seen and the sky (the weather turned, a warden's part), a form of mist, Daylight, Dispel Magic by power, Life Transference, Plant Growth, Call Lightning held, a wave, Weather Ward and Water Breathing, walls of sand and wind, Grasping Vines, Hallucinations, webbing of its own, Wither and Bloom; the unseen in mages' and thieves' hands; Shatter breaking what is brittle; *A Master's Codex* (`thirdrank-test.ts`). | L |
| N29 | The spells of the fourth, fifth and sixth ranks (20 December 2026; decided with the user): forty-two after D&D's spells of those levels. **Done** (20 December 2026): magic.md, Stage M15, as built: the compounds Starfall, Sunfire, Moonlight, Treeway, Blades and Unmaking; the focuses a calling (beasts and four elementals from nowhere), the way, stone and a circle (circles of passage, the colleges' among them); whom a spell over an area reaches (only allies, or only foes: the mass spells); Sticks to Snakes, Contagion (a real sickness), a whirlpool, Modify Memory, Passwall, Move Earth, a lantern of moonlight, Tree Stride, Wave of Exhaustion, Blade Barrier, a grove, Eyebite, Mental Prison, True Seeing, harming spells held (Moonbeam, Sunbeam), Combustion, Disintegrate, Elemental Immunity and Armour, Flesh to Stone and back, Legend Lore of people and places; Call Lightning sent where the wanderer chooses; three books (`highrank-test.ts`). | L |
| N30 | The spells of the seventh, eighth and ninth ranks (20 December 2026; decided with the user): eighteen after D&D's spells of those levels. **Done** (20 December 2026): magic.md, Stage M16, as built: the compounds Wail and Prism; the focuses a second body, a body of iron and a wish; the trigger after a while (Delayed Blast Fireball); Finger of Death and the Wail killing on a failed resisting; Project Image, Regenerate, Resurrection (and priests who raise the dead), Clone (waking in a second body at death), Mass Wilting, Feeblemind, a drifting Incendiary Cloud, Iron Body, Invulnerability, Prismatic Wall, Time Stop, Weird, and a wish (a boon or a lesser spell, at a terrible cost); three books (`toprank-test.ts`). | L |
| N31 | The loose ends of magic (20 December 2026; decided with the user): all that Stages M11 to M16 left open, with werefolk, a familiar's errands (scouting, fetching, keeping watch), Water Walk on anyone, and Plant Growth on any plant (others' crops bettering a farm's pay and market). **Done** (20 December 2026): magic.md, Stage M17, as built (`looseends-test.ts`); the plain werefolk to give way to the user's lycanthropy. | L |
| N32 | Lycanthropy (20 December 2026; the user's design, decided in review): a curse caught from a were's wounds, five kinds, the change on the nights of the full moon, gear dropped and clothes torn, silver and healing, a frenzy the game drives until Willpower masters it, an unseen change as a disguise, an amulet to hold it off, and four cures (Remove Curse at power 9, slaying the were that bit, a wolfsbane draught, a temple's rite). **Done** (20 December 2026): magic.md, Stage L1, as built (`lycan-test.ts`); the plain werefolk of Stage M17 replaced; the weres of the world try their Willpower at the change and, failing, frenzy at the nearest living thing with claws and teeth; the watch called whenever a person is set on, and a frenzied were fought to the death. | L |
| N33 | The law and the beasts for the people as for the wanderer (20 December 2026; asked by the user, decided in review): one set on is answered as the wanderer is, the watch take attackers to the full court (fine, cells, stocks, brand, rope), and beasts set on the people by their ways. **Done** (20 December 2026): justice.md, J6, as built (`folklaw-test.ts`). | L |
| N34 | Robbers who rob, and the stocks (20 December 2026; asked by the user, decided in review): an NPC robber takes the purse, jewellery and weapon of one who yields or falls, given back when the watch take them; the stocks set up in the square when first needed. **Done** (20 December 2026): justice.md, J7, as built (`folklaw-test.ts`). | M |
| N35 | Pictures for two spell tiles (20 December 2026; asked by the user): the whirling blades (Stage M15) and the wall of split light (Stage M16), each in three frames. **Done** (20 December 2026): scripts/tileset-art/things.ts (`animated`), the tileset made again; Stage M14's webbing drawn 22 December 2026. | S |
| N36 | Fixes and additions from play (21 December 2026; decided with the user): a body's gear taken a thing at a time; the cast window put away while a place is chosen; Shift+X reads a notice board, a signpost or a sign; the market's tethered horses become real horses; fire (one picture, magic's flames spreading, folk and beasts burnt and fleeing, fought in the country, marked on the travel map, burning on while away); going naked (J8); hunters of what the people fear (J9); a new life in the same world. **Done** (21 December 2026): justice.md J8 and J9, combat.md (a new life), weather-and-world.md (fire, from play) (`playfixes-test.ts`). | L |
| N37 | Witches denounced, shop numbers, and caravans (21 December 2026; asked by the user, decided in review): townsfolk naming the wanderer and their own to the watch and the witch-finders where witchcraft or sorcery is banned; a shop's weights and litres rounded; caravans by land from the markets, as passenger or guard, the attacks fought on the local map. **Done** (21 December 2026): justice.md J10, economy.md E6 (`roads-test.ts`). | L |
| N38 | Provisions for the road from an inn or a tavern (21 December 2026; asked by the user): a day, three or five days' food, at a fifth over market. **Done** (21 December 2026): economy.md, Provisions for the road (`roads-test.ts`). | S |

### Phase 2: quick wins

| ID | Item | Size |
|---|---|---|
| W9 | Tracking and Survival let the wanderer avoid a road ambush. **Done** (21 November 2026). | S |
| W10 | The risk of robbers falls farther from the large towns. **Done** (21 November 2026). | S |
| W11 | The weather panel shows an underground view below the land. **Done** (21 November 2026). | S |
| W2 | Snow leaves trails that are very easy to follow. **Done** (21 November 2026). | S |
| C5 | Being dirty, or wearing dirty clothes, makes social checks harder. **Done** (21 November 2026). | S |
| N4 | Beggars, the homeless and brigands in the streets, by the town's figures. **Done** (21 November 2026). | M |
| N3 | Streets feel more alive: more people about, some simply walking. **Done** (21 November 2026). | M |
| N39 | Vampirism (21 December 2026; the user's design, decided in review): a curse from a vampire's bite; no food or drink, no ageing; silver; blood keeps one human, and the thirst makes one stronger, more monstrous and weaker to the sun; a craving; the end a katakan (the life over); the amulet; hard cures; drinking from the helpless and the willing; the drained rising; higher vampires in towers and cities, katakan in the wild. [vampirism.md](design/vampirism.md): **V1** the curse and the thirst; **V2** the vampires of the world (both built 21 December 2026); then the cursed seen and hunted (sightings, the watch's bounty, the hunters' search; built the same day). | XL |
| N40 | Homesteading (21 December 2026; the user's design, after UnReal World): hides tanned on a frame with bark or fat into leather or furs; tools made; a cabin, stone hut or mud-brick hut planned, the materials brought and built; furniture; fields, gardens and the crops of the worlds; animals, fences and bees; the oven, kiln, furnace, dairy and brewing; taxes, visitors and neighbours settling. [homestead.md](design/homestead.md): H1 to H7. **H1 done** (21 December 2026; `hides-test.ts`): fat from butchery; tanning for leather or as fur with bark or fat beside water; cured on a frame at a camp; leather and fur goods; furs as bedding. **H2 done** (21 December 2026; `homestead-test.ts`): stone, wooden and forged tools; a homestead staked; a log cabin planned, hauled for and built. **H3 done** (21 December 2026; `homehouse-test.ts`): stone and mud-brick huts, three sizes, mud bricks, furniture, own benches, hearths and warmth, hired hands. **H4 done** (22 December 2026; `farming-test.ts`): fields and garden beds, 26 crops and the herbs of alchemy through true seasons, threshing, milling and bread, seed by world and colony. Hauling of furniture and boulders, a sledge, and hands that haul (`hauling-test.ts`). **H5 done** (22 December 2026; `livestock-test.ts`): fences and pens, six kinds of livestock fed, bred, milked and led, henhouses, hay, dung, byres, bees. **H6 done** (22 December 2026; `household-test.ts`): oven, kiln, furnace and forge of one's own, pottery, baking, butter and cheese, ale, mead, cider and wine, vines, syrup, flax, cotton, a loom and a wheel. **H7 done** (22 December 2026; `homeworld-test.ts`): homesteads found in the wild, built as the wanderer's are; a homestead becoming known; callers, thieves and robbers; the realm's tax; neighbours and a hamlet. | XL |
| ~~N41~~ | **Done (22 December 2026):** every one of the 551 things has a picture of its own (`scripts/tileset-art/items.ts`, `items.png`), several of it drawn as a heap; clothing, jewellery, gems and metal in the colour of what they are of; the top thing shown, a small gold + in the corner where more lies beneath (`game/draw/item-looks.ts`). What lies in an open doorway, a crop, long grass, on stairs, a rug or a drying rack is drawn over it (`inView`, `game/ground.ts`); what is put away in furniture is not. The same pictures stand beside the names in the inventory, the shops and the crafting window (`screens/item-icons.ts`). *As asked:* things on the ground each with a tile of their own (from play, 22 December 2026): now all show a `*`. A picture for each kind of thing (a log, a blade, a sack, a loaf, a hide, coins), so that what lies about is told at a glance; the top thing shown, with a mark where there is more beneath it. Needs art for some 300 items, or for each kind first and the common ones after. | L |
| ~~N42~~ | **Done (22 December 2026):** npcs.md, Focused senses (Z; `game/wanderer/focus.ts`, `focus-test.ts`). *As asked:* focused senses (from play, 22 December 2026): a key that darkens the map and brings out what is hard to see: things on the ground, tracks and blood by the wanderer's Tracking, what makes a noise and where, smells and where they come from on the wind. What is shown goes by the wanderer's senses and skills; it takes a moment, and moving or being struck ends it. | L |
| N43 | From play (23 December 2026), the first of five runs, **ways out and over**: one yielded, fallen or bound dealt with from a talk (E); homesteads of the wild rarer (some one in fifty square kilometres near the settled lands, hardly any in the deep wild) and never in a pit of cliffs (the land about each graded to it); no taking to the travel map from where nobody could walk out (`game/travel/ways-out.ts`), and a slow, surer way up a rock face (falls still to be had, and the more laden the likelier); fences, hedges and stakes gone over (`game/combat/feats.ts`). **Done** (23 December 2026): `scripts/ways-test.ts`. | M |
| N44 | The second run, **the road**: following a road by itself on the travel map (on, till a fork, a settlement or something met with); road signs at crossroads and at the gates of towns, naming the places each way leads to, and how far. **Done** (23 December 2026): W on the travel map, and fingerposts (navigation.md, Following a road): `scripts/wayfaring-test.ts`. | M |
| N45 | The third run, **coin and keys**: coins as things carried, each of its own metal, in a money-pouch on the belt or in the pack, dropped and taken up like anything else, never turning into dearer ones by themselves; changed at a bank or a money-changer (for a small cut), or as change from a trader; banks to leave it with; gems worth more for their weight, as a way to carry wealth; and a keyring for the keys. **Done** (23 December 2026; economy.md, Coin carried): `scripts/coin-test.ts`. | L |
| N46 | The fourth run, **places that are what they say**: the numbered rooms of groves, caves and dungeons, whose words tell of things that are not there: each thing named to be found and to do what it says (brambles whose sap numbs), or not told of. And a grove's stream that comes from somewhere and goes somewhere: to a river near by, or from a spring or a cleft and into a pond or a sink. **Done** (23 December 2026; monsters.md, Hazards underfoot): `scripts/underfoot-test.ts`. | L |
| N47 | The fifth run, **the sea again**: letters of marque; pirates known by name in a region, met more than once, out of its worst ports and havens; and one's own ship attacked at anchor while one is ashore. **Done** (23 December 2026; water.md, W7): `scripts/rovers-test.ts`. | L |
| N48 | Quick wins before the Big Bads (from play, 23 December 2026): **traits that grow with use**; **homestead extras** (apple trees, the plough, geese and horses, great houses, rooms and doorways, a hamlet's well, mill and bell); **what was left of the sea** (fishing over the side and for the stores, a hand raised to a post, the ship's boat ashore). **Done** (23 December 2026; characters.md, homestead.md H8, water.md W8): `scripts/growth-test.ts`, `scripts/orchard-test.ts`, `scripts/seafare-test.ts`. | M |
| N49 | **Big Bads, rivals and contracts**, in four stages. The first, **rivals**: other adventurers who take work from the same boards, race the wanderer for what is open to all, are met, joined, hired, misled or fought, and sometimes do not come back. **Done** (23 December 2026; quests.md, Rivals, as built): `scripts/rivals-test.ts`. The second, **contracts**: notices of the wanderer's own, for them to take. **Done** (23 December 2026; quests.md, Contracts, as built): `scripts/contracts-test.ts`. The third, the **task types still missing** (Protect, Rescue, Sabotage, Perform, Work) and thirteen jobs that use them. **Done** (23 December 2026; quests.md, Holding, freeing, spoiling, performing and labouring, as built): `scripts/deeds-test.ts`. The fourth, the **Big Bad**: its clock, and the first kind, the **warlord**. **Done** (24 December 2026; quests.md, The warlord, as built): `scripts/menaces-test.ts`. To come: more kinds (the world's end, the city's thieves, a noble plot, and others listed there). | L |
| N50 | **From play, 24 December 2026.** Notices pinned up only by one who can write the town's tongue, or has someone with them who can (quests.md, Contracts); other tongues picked up in a life before play (creation.md); people speak of the wanderer's wounds, in passing and in talk (npcs.md); pirates by the waters: thick off colonies and among a sea power's islands, scarce off the wild New World (water.md, W7); spells given names of the game's own (magic.md); and memory: what is made of towns, maps and chunks is let go of once far behind (architecture.md). **Done** (24 December 2026). | M |
| N51 | **Architecture review** (asked for 24 December 2026): one copy of each helper and a check that keeps it so, `game/` by subject again, unused code removed (architecture.md, Review of 24 December 2026). **Done** (24 December 2026). | M |
| N52 | *Bug.* A **ward on the mind** (Stout Heart, or laid in a thing) was laid and shown but guarded against nothing, and no hostile mage cast at the mind. **Done** (24 December 2026): magic.md, The mind warded. (**Walk on Water** on a beast, listed here at first, worked: only an unused method beside it did not. It has a test now.) | S |
| N53 | *From play, 24 December 2026:* no warlord was ever seen. The first is now sure and early, the next town about serves where none is near, and what it does is told on coming to a town. **Done** (24 December 2026): quests.md, The warlord. | S |
| N54 | *From play, 24 December 2026:* sleepers slept through a fight beside them, and lay in the way with no means past but a blow. Noise wakes them, less when the wanderer sneaks; they can be woken by hand or stepped over; and they keep out of doorways. **Done** (24 December 2026): npcs.md, Sleepers and noise. | M |
| N55 | *From play, 24 December 2026:* great foes must not crowd each other, and a warlord is no monthly thing but among the warlike. One clock for all the kinds, with long and uneven quiet. **Done** (24 December 2026): quests.md, The warlord (How often). | S |
| N56 | *From play, 31 December 2026:* **talk with more in it.** Greetings and lines are few (some two or three to a trade), and the questions are the same for all. More lines, by trade, mood, place and season, not repeated by one person; the busy put the wanderer off; new questions on the realm and its quarrels, the law of the place, its plants, its beasts and its prices, answered as well as the person's trade and standing let them, and what is told goes into the wanderer's own knowledge. Changes no world: works in games begun. **Done** (31 December 2026): npcs.md, Talk with more in it. | L |
| N57 | *From play, 31 December 2026:* **more beasts.** To add to the local map: arctic hare, arctic fox, reindeer, ice bear, grizzly, bobcat, fennec fox, great serpents, hippopotamus, monkeys and apes. (There already: lynx, brown bear, wolverine, elk, and the cougar as the mountain lion.) **Done** (31 December 2026): npcs.md, More beasts. | M |
| N58 | *From play, 31 December 2026:* **the peoples of the world, generator version 18.** A slider for how thickly the land is peopled; about half as much steppe, with more Slavic peoples; nomads, a way of life a people may have: camps of yurts, hide tents or black tents in place of villages, few towns, and most of those taken from others; some woodland nations the same, others keeping their longhouses. A game begun with version 17 keeps its world. **Done** (31 December 2026): weather-and-world.md, The peoples of the land. | XL |
| N58b | *From play, 31 December 2026:* **places worth finding, generator version 19.** Druids', dryads' and witches' groves, great oases, stepped pools, basins of geysers and lakes of many colours, each walked into, with its keeper. A game begun before keeps its world. N60 and N62 build on them. **Done** (31 December 2026): weather-and-world.md, Places worth finding. | L |
| N59 | *From play, 31 December 2026:* **more monsters to meet.** In the atlas's bestiary, but not on the local map: wendigo, banshee, leshy (the leshen), owlbear, griffon, bog hag, slime, cockatrice, basilisk. Wholly new: bugbear, treant. Each with its fight, bane, signs, lore and contracts (monsters.md). **Done** (31 December 2026): monsters.md, More monsters. | L |
| N60 | *From play, 31 December 2026:* **the fey.** Dryad, nymph, sprite, pixie and boggart are in the bestiary only; new are nixies, brownies, knockers, satyrs, centaurs and will-o'-the-wisps. Nymphs of wood, water and oasis, each with looks of their own. Hidden villages of faeries in groves and by springs, dryads' trees, nymphs' groves. The Seelie court (spring and summer) and the Unseelie (autumn and winter), with a regard for the wanderer, bargains and quests of each. Needs N58's places. *Designed in docs/design/fey.md. **N60a done, 31 December 2026:** thirteen kinds of them, met at their haunts and in the country by hour and season; each court's regard; gifts, names, bargains; iron. **N60b done, 31 December 2026:** rings by the settlements, the villages in them, their lords, the dance and its days, a gift for nothing, and work for each court.* | done |
| N61 | *From play, 23 and 31 December 2026:* **the world-ender**, and **serving a great foe** as well as fighting one. Designed and agreed 31 December 2026: great-foes.md. In stages: **a** serving the warlord (*built 31 December 2026*); **b** the cataclysm's clock and the endless winter (*built 31 December 2026*); **c** the empire of the dead (*built 31 December 2026*); **d** the blight and the waking god (*built 31 December 2026*). | XL |
| N62 | *From T1, and play, 31 December 2026:* **events that last, and places worth finding.** A cart left on the road or a house burnt stays on the map, with an icon; the storyteller heeds how the wanderer makes a living. The places themselves are laid by N58. *Done, 31 December 2026: quests.md, What is left, and who comes.* | done |
| N63 | *From play, 31 December 2026:* **making maps.** The skill and the cartographers' guild exist, but nobody can draw a map. Surveying while walking or sailing, slower, gives one to keep, sell, hand in for work or give the guild for standing. Three sorts, made or bought: simple (the country about), traveller's (towns and roads over a wide land), detailed (a large piece of land uncovered). *Done, 31 December 2026: navigation.md, Making maps.* | done |
| N64 | *Found 31 December 2026:* **streets along town walls.** Where a street runs beside a town's wall, the wall is laid over its edge as one long row of open gates, and folk who live beyond it have far to go round (Tamatpur, in the default world; one town in 14 looked at). The street should keep clear of the wall, or the wall be whole there. *From play, the same day:* where the gates are is hard to tell, and wall and cobbles look alike. *Done, 31 December 2026: every city looked at had the fault, about half of its wall drawn as gates. weather-and-world.md, Town walls and their gates.* | done |
| N65 | *From play, 31 December 2026:* **armies**, in stages (armies.md): the wars on the ground (A1, **done**, 31 December 2026); what a war leaves, and refugees (A2, **done**, the same day); mounts (A3, **done**, the same day); service in an army (A4, **done**, the same day); battles and sieges (A5, **done**, 1 January 2027); command (A6, **done**, 1 January 2027; but for a great foe's lieutenant, which goes with N66). | XL |
| N66 | *From play, 31 December 2026:* **taking a great foe's place**: the warlord's, and a kingdom after it. **Done**, 1 January 2027 (great-foes.md, Taking a warlord's place). Later: a lich's or a prophet's place; a great foe's lieutenant; more of ruling. | XL |
| N67 | *From play, 1 January 2027:* **values for everyone**, and the wanderer's conscience ([values.md](design/values.md)). **Done**, 1 January 2027. | L |
| N68 | *From play, 1 January 2027:* **courtship, marriage and a household** (values.md, stage 2). **Done**, 1 January 2027. Later: more ways of courting; the third person met. | L |
| N69 | *From play, 1 January 2027:* **settlements**: from a hamlet to a town, run from one's own hall ([settlements.md](design/settlements.md)). **Run 1 done**, 1 January 2027: the land, growth, building, the box, votes, the temple, the realm's claim, leading and not. **Run 2 done**, the same day: its name, streets, a town, a market among the world's, war. **The plan of it**, as other towns have, the same day. | XL |
| N70 | *From play, 1 January 2027:* **heirs, and retiring** (values.md, stage 4; [heirs.md](design/heirs.md)). **Run 1 done**, 1 January 2027: children, who minds them, how they are brought up, giving one up, staying at home. **Run 2 done**, the same day: retiring, dying, the years between, and playing on as one of them. | L |
| N71 | *From play, 1 January 2027:* **kingdoms**: governors, laws, succession (values.md, stage 5; [kingdoms.md](design/kingdoms.md)). **Done**, 1 January 2027. Later: meeting rulers and governors; holding a town for another. | XL |
| N2 | People speak their own language, or one they share with the wanderer. **Done** (21 November 2026). | M |
| T2 | Route choices on the travel map: fastest, direct, keep to roads, cross rivers or not. **Done** (21 November 2026). | M |
| I1 | Arriving in a town or city from the travel map always opens the in-town view. **Done** (22 November 2026). | S |
| I2 | On arrival, a short account of the town: its people, how it fares, what is going on. **Done** (22 November 2026). | M |
| I3 | A clearer marker for the party on the town's plan. **Done** (22 November 2026). | S |
| I4 | Going to a place walks the marker there as the clock runs, instead of jumping. **Done** (22 November 2026). | M |

### Now: fieldcraft (decided 23 November 2026, ahead of the rest of Phase 3)

The core of living off the land, before more flavour: see [design/fieldcraft.md](design/fieldcraft.md).

| ID | Item | Size |
|---|---|---|
| F1 | The skill menu (right-click on the local map), a fire anywhere, roasting meat. **Done** (23 November 2026). | M |
| F2 | Tracking and trails on both maps, Hunt on the travel map; skinning (Hideworking). **Done** (23 November 2026). | L |
| F3 | Traps: felling saplings, stakes, digging and pitfalls, snares anywhere, drive fences. **Done** (25 November 2026; see fieldcraft.md). | L |
| F4 | Fishing: with a rod or a spear for a time, and lines or nets set and left. **Done** (27 November 2026; see fieldcraft.md). | M |
| F5 | The camp: leave it lit, mark it on the travel map, go back to it. **Done** (27 November 2026; see fieldcraft.md). | M |
| E7 | Inns and taverns: a tavern's drink hardly quenched thirst; some taverns should serve food; prices should follow the town. **Done** (8 December 2026): a tankard, or one's fill; pottage at six taverns in ten; food and drink by the town's staple food and wages, rooms, baths and the barber by wages (`game/town/hospitality.ts`). | S |
| C10 | Content options together: harm to children (off by default: no one can strike, shoot, shove or fight a child), with the fantasy peoples beside attraction and the seedier side. **Done** (8 December 2026): game/content.ts. | S |

### Phase 3: systems on what exists

| ID | Item | Size |
|---|---|---|
| W1 | Rain leaves puddles and mud in places, which dry in the sun or freeze to ice. **Done** (22 November 2026). | L |
| W3 | Rivers and lakes freeze over. **Done** (22 November 2026). | M |
| T3 | Deep rivers need a raft, a swim or a bridge; routes avoid them where they can. **Done** (22 November 2026). | M |
| C4 | Clothes get dirty and stained; they can be washed, but stains lower their value for good. **Done** (22 November 2026). | M |
| C3 | Clothes tailored to fit give bonuses (to armour, to charm, and to the skills it makes sense for). **Done** (2 December 2026): clothes and armour cut to a body, fitted by a tailor, an armourer or one's own hand; badly fitting things the opposite (`actors/items/fit.ts`, `game/wanderer/fitting.ts`). | M |
| C8 | Lost limbs replaced: peg legs and hook hands. **Done** (2 December 2026): bought at a smithy, or a peg leg carved from firewood; strapped to a healed stump, they give back part of the walking or the handling (`rules/prosthesis.ts`). | M |
| B3 | Signs on workshops and inns, in the local language, read if the wanderer can read it. **Done** (2 December 2026): a picture and words in the town's tongue, in the in-town view and at the door on foot (`game/draw/signs.ts`). | M |
| W12 | Hospitals in towns and cities (the atlas and the game). **Done** (2 December 2026): a hospital, infirmary or house of healing in every city and town of 3,000 or more, with its wards, staff and sick; looked over, wounds dressed, a bed for the night; healers dress wounds in talk (`game/town/hospital.ts`; generator version 5). | M |
| B1 | Better layouts for the inside of houses: some are cramped and hard to move through. **Done** (30 November 2026): wider ways through, no one-tile gaps round tables, small rooms sparer, every room reached (navigation.md, item 9). Homes laid out on the tiles, beds of two tiles, chairs at tables (1 December 2026). | L |
| C1 | Starting scenarios. **Done** (30 November 2026): eight, from arriving in town to robbed, lost, shipwrecked, hunting, fishing, monster hunting and exploring (creation.md, Where it begins); a kidnapped kin not yet. | L |
| I5 | A place's scene in a central panel with a picture (as in Darklands), closed to return to the plan. **Done** (29 November 2026). | M |
| I6 | The town's plan drawn as the atlas draws it, with the name on a banner and its outline. **Done** (verified 17 December 2026): the atlas's title scroll over the plan with the town's arms above it (`components/CityBanner.vue`), the atlas's bird's-eye border (`CityFrame.vue`), the quarters lettered across the plan, and the plan drawn from the same illustrated faces (walls, towers and gatehouses included) in the atlas's palette (worker/sites.ts `planImage`). | M |
| I7 | Walking about a town can meet with events: robbers at night, and the like. **Done** (30 November 2026): after dark, footpads robbing someone and a drunk spoiling for a fight (quests.md, Events), and the brigands of the streets. | M |
| I8 | On foot, a building with things to do offers them: by speaking to its keeper, or a dismissible prompt on entering. **Done** (29 November 2026). | M |

### Phase 4: new systems, in dependency order

| ID | Item | Size | Depends on |
|---|---|---|---|
| D2 | Dwarven cities in full, a fortress at work (as in Dwarf Fortress), with districts. **Done** (2 December 2026): underworld.md, U4. | XL | D1 |
| B4 | Notice boards in the squares: quests, and gossip and nonsense, in the local language. **Done** (30 November 2026): work, and gossip and nonsense (quests.md, Gossip on the boards). | L | N2, quests |
| T1 | Travel events: random encounters, caravans, lost travellers, quests on the road. **Done** (17 December 2026): the storyteller's events on the road, caravans and lost travellers (30 November 2026); escorting a stranger (the road-escort job, which a lost pilgrim may ask for); the army's patrols in a realm at war (10 December 2026); and the road's wardens in a realm at peace and companies of pilgrims bound for a shrine (game/events/wayfarers.ts; `events-test.ts`, `depth-test.ts`). Left for later (quests.md, Not yet): events that leave lasting places on the map, and the storyteller watching how the wanderer lives. | L | quests (in part) |
| M1 | Monsters: a handful from the bestiary, banes (silver, fire), the sewers populated, contracts on the boards. **Done** (29 November 2026): see monsters.md. | L | quests |
| L1 | Caves, towers and groves have residents, and their treasure. **Done** (29 November 2026) for caves, dungeons and groves: the key's creatures, told and treasure (monsters.md, Lairs); towers and the lived-in places too (30 November 2026: monsters.md, People in the places). | L | monsters |
| L4 | Groves on the local map: clearings, paths, stones, huts, the hollow tree. **Done** (29 November 2026). | M | |
| L5 | Mountain passes on the local and travel maps: the shelf, the trail, bridges, cairns, the waystation. **Done** (30 November 2026): navigation.md, Mountain passes; routes take the road over a pass, and wild mountain off the ways is slow and dangerous. | M | |
| F7 | Climbing: trees, walls, climbing tools, looking out, being aloft. **Done** (30 November 2026): fieldcraft.md, Stage 6; in and out at a house's upper windows too. | M | |
| F10 | Herbs in the wild: herb patches of the region's field guide laid by the worker, noticed and recognised by Herbalism, gathered, growing back by season; a deep search of greenery; Herbs, an hour on the travel map; the camp's foraging and herb search apart. **Done** (14 December 2026): fieldcraft.md, Stage 7. Next: planting them. | M | X3 (A1) |
| F11 | Mining for metals and gems: iron, copper, tin, silver, gold and platinum ore, coal and named uncut gems from the veins by the realm's metals and the depth; the deep's crystals broken off; ore smelted to bars at a forge, stones cut at a jeweller's bench. **Done** (14 December 2026): crafting.md, Mining for metals and gems. **The forge done** (14 December 2026): billets, tools, blades and armour from iron (crafting.md, The forge). **Jewellery done** (14 December 2026): wire of every metal, chains, rings to circlets and torcs, wooden and clay pieces, gemstones set, several to a piece and pendants; engraving; bronze; amber, and pearls and coral bought in the ports; jewellers' shops in the cities (generator 16) (crafting.md, Jewellery). **The metals done** (15 December 2026): tin, copper, bronze, iron, steel and mithril (the deepest ore, treasured by elves and dwarves), each for every tool, weapon, armour and shield, by strength, wear and worth; new armour (great helm, mail coif, vambraces, sabatons, chain shirt, scale shirt, breastplate, plate harness), weapons (mace, war hammer, halberd) and shields (buckler, kite, tower, wooden, wicker); arms worn in a fight; then (15 December 2026) steel and mithril jewellery, mithril bought only from a dwarven smith who counts the wanderer a friend, arrowheads and bolts of any metal, the townsfolk's arms worn too; spears named by wood and metal, and the merchants of the dwarves' halls (crafting.md, The metals, completed). Next: shellfish, oyster beds and diving for pearls and coral. | M | X1, X3 (A4c) |
| L6 | Locks, keys, traps, secret doors, hidden caches and searching in the places below; burglary in towns. **Done** (30 November 2026): monsters.md, Locks, traps and hidden things. | L | |
| L7 | Work in the places: clear a ruin, lay a crypt's dead to rest, fetch an heirloom, lift a curse. **Done** (30 November 2026): monsters.md, Work in the places. | M | |
| L3 | Abandoned crypts and ruins, cursed and haunted by the undead. **Done** (29 November 2026): the restless dead and wraiths, crypts weighted to the dead. | L | L1, undead |
| R1 | Mushroom forests, ash lands, canyons and the like on the local map. **Done** (1 December 2026): ash, lava, volcanic ground, hot springs, glaciers, mushroom forests, canyons and cliffs, with their hazards (navigation.md, Special ground). | L | |
| R2 | Cursed regions. **Done** (1 December 2026): the land blighted by its curse, each curse's effects (the Long Winter and the Endless Maze too; cursed deserts), its creatures, each curse lifted by its own quest, and the land healing from the heart once lifted (monsters.md, Cursed lands). The Poisoned Spring too, with illness stage 1 (illness.md). | L | R1 |
| H1 | Illness: the body's fight, symptoms, healers, bad water, the people and towns sick, outbreaks spreading along the roads. **Done** (1 December 2026), stages 1 to 4, the sick keeping to bed, quarantines, and illnesses from animals (illness.md); the plague (stage 5), deaths in the towns and the world's own illnesses on 2 December 2026. The deaths' toll on the towns' work and prices, murrain on the herds, and the world's own great sicknesses on 7 December 2026 (illness.md). | L | |
| E1 | The economy (economy.md), in six stages: markets and prices (E1), trading goods with a pack mule and a handcart (E2), trade flows between markets (E3), events: harvests, plague, banditry, and wars and peace (E4), the realms' own coin (E5), and earning (E6). **Done:** E1 and E2 (4 December 2026), E3 to E6 (7 December 2026). | XL | |
| C6 | Attraction: who finds whom attractive, and what it changes. **Done** (7 December 2026): characters.md, Attraction; a content option, on by default. | M | |
| C7 | Further attractions: scars, particular features, kinds of clothes. **Done** (7 December 2026), with C6. | S | C6 |
| N5 | A seedier side, behind a world option: brothels and gambling. **Done** (8 December 2026): npcs.md, The seedier side; a content option, off by default. | M | N4 |
| DG1 | The deeper sewers: a cult's hidden temple off the cisterns, camps in the warrens, the deeps under great cities down to the Underworld. **Done** (9 December 2026): dungeons.md, D1. (dungeons.md numbers its stages D1 to D5; here they are DG1 to DG5, as D1 and D2 were taken.) | L | |
| DG2 | Great caves and great ruins: five to ten levels, rivers, chasms, crystal and glowing fungus, harder with depth, down to the deep. **Done** (9 December 2026): dungeons.md, D2. | L | DG1 |
| DG3 | Labyrinths in a few great cities: the maze in rings, keys, shortcuts, traps, the minotaur at the heart, the keepers, the fee, the purse and the book. **Done** (9 December 2026): dungeons.md, D3. | L | |
| DG4 | Arenas: gladiators, fight days and the grand games, betting, the wanderer's bouts and the bout to the death. **Done** (9 December 2026): dungeons.md, D4. | L | |
| DG5 | The endless dungeon, made anew each visit, its levels laid as deep as the wanderer goes, harder and richer deeper. **Done** (9 December 2026): dungeons.md, D5. | L | DG1, DG2 |
| F9 | The beginner's fights: a beginner lost to one giant rat, two kobolds or a ghoul. **Done** (9 December 2026): combat.md, The beginner's fights. | M | |

### Phase 5: the major systems (decided 11 December 2026)

In this order, each designed first, reviewed, then built and synced on its own.

| ID | Item | Size | Depends on |
|---|---|---|---|
| X1 | Crafting: recipes as data, chains of work (wood, fibre and thread, stone; later hides, cloth, fletching, the forge, jewellery, pottery, cooking, building), tools and benches, materials kept, quality by the roll, logs hauled. Design decided: [crafting.md](design/crafting.md). **Stage 1 done** (11 December 2026): the engine, the wood chain and the fibre chain to thread and cloth, logs, shearing, nettles, benches hired (crafting.md, Stage 1, as built; `crafting-test.ts`). **Stage 2 done** (11 December 2026): boulders broken into blocks of the stone of the place, rocks, dressed stone, carved stone, knapped knives and spearheads, the mason's banker (crafting.md, Stage 2, as built). **Stage 3 done** (11 December 2026): hides and leather, sinew and bows, arrows as a recipe, cord and camp gear, charcoal and lime (crafting.md, Stage 3, as built). Next for crafting: clothing from cloth; metal and gems after mining (ingots by material and quality). | XL | |
| X2 | Magic: as designed in [magic.md](design/magic.md): spells crafted from elements, effects and components, spell books, imbuing, schools, the cost and the miscast. **M1 done** (12 December 2026): the parts as data, sixteen elements (Water and Ice one), nine schools (Restoration added), casting with cost, overcasting and miscasts, the effects in the world, the cast and spellcrafting windows (magic.md, Stage M1, as built). **M2 done** (12 December 2026): learning shared with the crafts (taught recipes), colleges joined as guilds with ranks, tower masters and true witches, treatises, found spell books decoded, each place's view of each school, the crimes of witchcraft and sorcery, and a name as a mage (magic.md, Stage M2, as built). **M3 done** (12 December 2026): imbuing (the four ways, gem, rune and relic anchors, charges and fading, wands, artificers' goods and services, imbued things in treasure and on mages; magic.md, Stage M3, as built). **M4 done** (12 December 2026): placed spells with conditions (glyphs, wards, alarms; lasting with an anchor), towers' warded doors and trapped hoards, curses laid on people, places and things and lifted by magic, the moon, a blessing, a gift or a death, and hostile mages' curses (magic.md, Stage M4, as built). **M5 done** (12 December 2026): the six compounds of three, the raised dead and summoned beasts as servants, wards on others, counterspells against hostile mages, stone to mud, pits, levitation and falling slowly, names in the caster's tongue, and curses on beasts (magic.md, Stage M5, as built). **M6 done** (12 December 2026): the focus as a part, cleansing, hair, scars and brands, a face of magic, lost parts regrown and the body's sex (magic.md, Stage M6, as built). **M7 done** (12 December 2026): names known and hidden true names, sigils drawn, cursing at a distance, scrying and calling through them, spell figures and their tracing, foreign scripts in found books (magic.md, Stage M7, as built). **M8 done** (13 December 2026): shapeshifting, forms known from the hunt, gear melding by the power, monster forms with their gifts, the mind slipping, others changed (magic.md, Stage M8, as built). **M9 done** (13 December 2026): every combination of effect and elements does something (riders by property, lingering areas, the compounds of two, the cells), aura, cone and burst mended (magic.md, Stage M9, as built). **M10 done** (13 December 2026): golems of stone, clay and wood; conditions on ordinary spells (held ready on a trigger, and endings); a Storm striking the tallest, the wanderer held and blinded, short spells saved, and beast forms that fly, swim and smell (magic.md, Stage M10, as built). | XL | X1 (components, imbuing) |
| X3 | Alchemy: every ingredient with one to four effects and toxicity, eaten raw for a little, potions, oils and thrown things made with water, alcohol or oil, inebriation, poison types and immunity, salts and ores mined or bought. Vision: [alchemy.md](design/alchemy.md). **A1 done** (14 December 2026): every plant an ingredient with effects and toxicity, minerals and parts, gathering the local flora, knowing them, eating raw, toxicity, drying, the apothecary (alchemy.md, Stage A1, as built). **A2 done** (14 December 2026): brewing two to four ingredients in water or spirits with a carried mortar, alembic, retort and calcinator (the heated ones over a fire) or at a hired alchemist's bench; potions drunk; spirits distilled from wine; ale, wine and spirits and drunkenness, slowed by Constitution, and dependence on drink with cravings and withdrawal (alchemy.md, Stage A2, as built). **A3 done** (14 December 2026): the four poison types with immunity, oils coating blades and missiles or rubbed on, thrown flasks, fire-pots and grenades, black powder made, and the poison law (alchemy.md, Stage A3, as built; `oils-test.ts`). **A4 decided** (14 December 2026), to build: real ingredients for spells by element affinities, the apothecaries' and guild's trade with prices by effect and poisons to fences, veins mined below, and teaching (alchemy.md, Stage A4); the guild's free bench waits for guild memberships. **A4a done** (14 December 2026): spells cast over ingredients that answer their elements, the pouch the lesser choice, guesses learnt or wasted, imbuing and the witch's gift too (alchemy.md, Stage A4a, as built; `alchemy-world-test.ts`). **A4b done** (14 December 2026): prices by effect; the apothecary, a witch and the guild buying and selling ingredients and their potions of the day (at twice their worth), the rare minerals at the guild; poison bought only where the law allows, and by fences, who sell it too; the guild asking for named simples and potions (alchemy.md, Stage A4b, as built). **A4c done** (14 December 2026): veins of ore worked with a pick for minerals by where they lie, spent after their workings; outcrops on bare rock and salt noticed and broken out (alchemy.md, Stage A4c, as built; `mining-test.ts`). **A4d done** (14 December 2026): what ingredients do and brews taught by the apothecary, a witch and the guild; the herbal's and a new book of alchemy's lore; how each virtue was learnt, in the journal (alchemy.md, Stage A4d, as built). **Alchemy's four stages are built**; the guild's free bench and half-price teaching wait for guild memberships. | XL | X1, X2 (shared effects) |
| X4 | Religion: a favoured deity, piety by prayer, offering and the tenets, divine intervention by the deity's domain. Vision: [religion.md](design/religion.md). Designed in stages with the user (17 December 2026): R1 piety and the patron, R2 calling on the gods, R3 tenets and offerings, R4 the clergy, holy days and miracles, R5 other faiths and conversion. **R1 and R2 done** (17 December 2026; `devotion-test.ts`): piety kept by prayer and worn by neglect, a patron among the faith's gods and saints, the prayer window (Shift+P) with the calls of the patron's spheres and the others', their odds and costs, and their answers felt rather than seen. **R3 done** (17 December 2026): the faith's tenets weighing deeds (murder, blood, beasts, trees, alms, drink, dirt, craft, study, pilgrimage) and spells it fears or forbids; offerings by the faith's custom; wayside shrines by the roads (local map version 37); the clergy refusing a known mage where magic is feared. **R4 done** (17 December 2026): prayers taught by the clergy and holy books (any sphere's, asked of the patron; the vigil; a true tongue), holy days kept, pilgrimages vowed, and a great miracle at a holy place or with a relic, once a year. **R5 done** (17 December 2026): the faith known town by town (by prayer, offerings or preaching seen, or spoken of) and hidden otherwise; other faiths' regard by their zeal; zealous temples shut to an open unbeliever; passing at another faith's rites, at a cost in piety; preaching (heresy in a zealous town of another faith); conversion by instruction, the old faith offended and its folk knowing an apostate. Religion plan complete. | L | X2 (shared states) |
| X5 | Weather and the world: storms, lightning, blizzards, fog, hail; floods in the lowlands; forest fires and ashland on the travel map; fire spreading from a torch or a fire, and smoke; mining, tunnelling, damming and draining. Vision: [weather-and-world.md](design/weather-and-world.md). Designed in stages with the user (17 December 2026): X5a harder weather, X5b fire on the local map, X5c floods and forest fires afar (touching the economy), X5d digging (shafts down from anywhere) and water. **X5a done** (17 December 2026; `storms-test.ts`): lightning taking the tallest (trees blasted, the wanderer struck where they stand out, a warning first), hail, blizzards cutting sight and losing the way, fog thicker over water. **X5b done** (17 December 2026; `fires-test.ts`): fire on the local map spreading by fuel, dryness and wind; smoke; burnt ground, burnt trees and fallen-in roofs kept and saved (the ground's changes kept at last); started by a light in hand, lightning, fire-pots and camp sparks; fought by beating, water and townsfolk; arson. **X5c done** (17 December 2026; `hazards-test.ts`): forest fires and floods afar worked out from the seed and the weather; drawn on the travel map with ash land; journeys stopped or slowed; the fire coming on the wind and the floodwater on the local map, ash land greening over the years; food and timber dearer in the towns about, and talked of. **X5d done** (17 December 2026; `digging-test.ts`): shafts sunk from anywhere (into what lies below, or a chamber dug), tunnels and pit props (earth falling in unpropped), ditches draining small pools, dams raising the water and broken by floods; the dug ground below kept and saved. Weather and the world complete. | XL | W1 (changed ground) |

### Parked

| ID | Item | Waits on |
|---|---|---|
| L2 | New residents move into cleared lairs (bandits where it is poor, deserters near wars, beasts and monsters in the wilds). **Done** (30 November 2026; by the times, 7 December 2026): beasts, vermin and the restless dead, and bandits (more far from the towns), deserters, smugglers and cultists move into cleared rooms, and are talked of (monsters.md, Lairs that change); and by the country's wars, poverty and hunger (monsters.md, Lairs that change). | the economy (economy.md), L1 |
| R3 | The underworld: caverns, their plants and their creatures. **Done** (3 December 2026, fleshed out 4 December 2026): the travel map of the deep, its cities, the lower deep, deep politics, every tunnel walkable, waypoints, caravans and a bestiary of the deep; living off the deep, its work, goods and ties to the land (underworld.md). | the underworld made playable |
| C2 | Underworld peoples in character creation (filtered as the Old and New Worlds are). **Done** (2 December 2026): underworld.md, U7. | R3 |

## The items in full

### Weather and the world

**W1. Puddles, mud and ice.** *Done (22 November 2026):* see survival.md, The ground. Worked out
from the place and the weather rather than stored, so nothing is saved. *Was partial:* The weather already keeps mud and snow cover for the
whole local map, and mud and snow slow walking (`game/weather/weather.ts`, `game/session.ts`). What is
missing is ground that changes in places: puddles where rain gathers in hollows and on paths,
drying in the sun, freezing to ice in the cold (ice is slippery: Acrobatics checks, falls). Mud
and ice tiles exist (core `local/tiles.ts`); puddles need a tile or decoration of their own. *Work:* a small store of
changed ground per chunk, kept by the weather over time and drawn over the baseline. *Phase 3, L.*
See survival.md (weather) and navigation.md.

**W2. Snow trails.** *Partial.* Snow already slows walking by its depth. Tracks are kept and read
(`world/senses.ts`); in snow they should be plain to anyone (a large bonus to read, long-lasting
until fresh snow falls). *Phase 2, S.* **Done** (21 November 2026): see npcs.md, Tracks.

**W3. Frozen waterways.** *Done (22 November 2026):* see survival.md, Frozen water. Holes broken
in the ice are not saved, and people and beasts do not yet walk on the ice. *Was new:* In a hard frost, still and slow water freezes: shallow first, then
deep, over days. Ice can be walked on (thin ice may break: a fall into freezing water); it thaws.
Uses the weather's temperature history. Pairs with W1. *Phase 3, M.*

**W4. Fresh and salt water.** *Bug.* Drinking takes any water tile, and the sea is drinkable. The
sea should be salt (drinking it makes thirst worse); lakes and rivers are fresh. The worker knows
which water is sea (the world's land and lake grids); a chunk needs to say which of its water tiles
are sea. *Phase 1, S.* **Done** (21 November 2026): see survival.md, Food and drink.

**W8. Roads appear too late on the travel map.** *Bug.* The travel map reveals what lies within
sight of each step (`game/travel/travel.ts`, `game/discovery.ts`), so a road only shows once the party is
on it, and a route can leave it before it is seen. Roads and tracks within sight should show at
once, and the way ahead along the road the party is on should show further. *Phase 1, S.*
**Done** (21 November 2026): see navigation.md, What the travel map looks like.

**W9. Skills against ambushes.** *New.* Road ambushes are rolled by the danger of the ground alone
(`game/law/justice.ts`). Tracking (signs of the band) and Survival (choosing the way) should give a
chance to see them first: the journey stops with a warning, and the wanderer can go round, wait,
or go on. *Phase 2, S.* See combat.md, stage 4. **Done** (21 November 2026): seen first, the
journey stops short and the band is gone round.

**W10. Fewer robbers far from the towns.** *Partial.* A band cell's danger rises with the nearest
town's lawlessness and near roads, but deep in the wilds it is still four fifths of the usual
(`worker/bandits.ts`). Robbers live off travellers, so their numbers should fall with distance from
the large towns and their roads. *Phase 2, S.* **Done** (21 November 2026): see navigation.md, Events on the road.

**W11. An underground view in the weather panel.** *New.* The panel shows the sky outdoors and an
indoor view indoors; below the land (cellars, caves, delves) it should show the rock: no sky, the
light of what the wanderer carries, the cold or warmth of the deep. *Phase 2, S.* **Done** (21
November 2026).

**W12. Hospitals.** *New.* No town or city has a hospital; physicians exist among the residents.
Large towns and cities should have one (a hospital, an infirmary, or a temple's house of healing,
by the culture), in the atlas's plans and inside in the game, where wounds can be treated for a
fee and the sick can rest. *Phase 3, M.* Core towns and interiors.

### Dwarven cities

**D1. Delves have no people.** *Bug.* A dwarven city is a gate on the surface and halls dug below
(core `towns/manager.ts`, `local/chunk.ts`). Residents are placed only in the plans' buildings
(`worker/people.ts`), and the halls below are not buildings, so nobody lives or works there. The
halls need households and workplaces as the buildings have: smiths at the forges, miners in the
workings, people walking the halls. *Phase 1, M.* **Done** (21 November 2026): see npcs.md,
Dwarven delves.

**D2. A fortress at work.** *Done (2 December 2026; underworld.md, U4).* Entering a delve should feel like a fortress in Dwarf Fortress:
everyone at their work. The halls need districts: a hospital, a tavern, underground farms (mushroom
fields), more housing and workshops, a market, cisterns and pump stations, and in the largest a
magma forge. This is a round of design (layouts, districts, how the halls are generated) and of
work in the core's generator and the game. *Phase 4, XL.* Depends on D1.

### Character and creation

**C1. Starting scenarios.** *New.* A choice at creation of how the game begins: none, fisherman,
huntsman, monster hunter, explorer, a kidnapped family member, robbed and wounded, lost in the
woods, shipwrecked. Each sets the place, the gear, the wanderer's state and a first aim. The ones
with a quest need the quest system; the rest can come first. *Phase 3, L.* See creation.md and
quests.md.

**C2. Underworld peoples.** *Done (2 December 2026; underworld.md, U7):* shadow elves, deep
gnomes, fungus folk and grey dwarves can be chosen under the Underworld in creation, beginning in a
city of their people or exiled to the surface, with dark sight and trouble with daylight.

**C3. Tailored clothes.** *New.* Clothes fitted by a tailor to the wearer: better armour where
worn, a better impression (charm, and the social skills), and less hindrance to the skills it
matters for (Acrobatics, Sneak). Badly fitting clothes the opposite. *Phase 3, M.*

**C4. Dirty and stained clothes.** *Done (22 November 2026):* see characters.md, Keeping clean.
The residents' clothes are always clean for now. *Was new:* The wanderer gets dirty (`actors/needs.ts`); clothes do
not. Clothes should take dirt and blood from what the wanderer does, be washed (with soap, at
water), and keep stains that lower their worth for good. Dirty clothes sell for less. *Phase 3, M.*

**C5. Dirt and social checks.** *New.* Being dirty or wearing dirty clothes should make the social
skills harder (more so among the rich, less among labourers and in the wilds). The dirt is already
measured. *Phase 2, S.* **Done** (21 November 2026): dirt, blood and an unkempt head already
made social checks harder (actors/checks.ts); now filth and blood also sour a first impression in
talk, the well-to-do most. Dirty clothes wait on C4.

**C6. Attraction.** *New.* Each person is drawn more or less to each sex and body type. Those who
find the wanderer attractive are easier to persuade and like them sooner; the wanderer attracted to
someone is easier to persuade by them. A design round first (what is shown to the player, how it
stays tasteful and optional). *Phase 4, M.* **Done** (7 December 2026): characters.md, Attraction.
Shown in hints only; a content option chosen with a new world (on by default) and changeable in play
from the keys screen; the wanderer's tastes rolled, not chosen, and shown on the sheet.

**C7. Further attractions.** *New.* Scars, particular features, kinds of clothes. *Phase 4, S.*
Depends on C6. **Done** (7 December 2026), with C6: height, build, beards, hair, scars, fine and rough
clothes and armour are liked or disliked; the residents now differ in height and build.

**C8. Peg legs and hook hands.** *Partial.* Parts are lost for good (`actors/health.ts`), and
the loss hobbles walking or handling. A peg leg or a hook, made or bought, should give back part of
what was lost. Losing a limb outright (a severed leg, not only a foot or hand) may need a check of
the body plan. *Phase 3, M.*

### People

**N1. Stepping aside.** *Bug.* Walking into someone who is standing still makes them step aside
("Ana steps aside."), and the wanderer does not move with the bump. By the wanderer's next step
the person has most likely walked back to the spot their day has them at, so the way is blocked
again. Someone who has stepped aside should keep out of the way until the
wanderer has passed (or for a few seconds). *Phase 1, S.* `world/population.ts`. **Done** (21
November 2026): see npcs.md, Talking and dealing.

**N2. Languages.** *Partial.* The wanderer's languages, spoken and read, are kept
(`actors/components/skills.ts`), and each people has its language (core `lang/`). People should
speak their own language, or one they share with the wanderer; what is not understood shows as
the language's words, and what is half understood, in part. *Phase 2, M.* See characters.md.
**Done** (21 November 2026): see characters.md, Languages.

**N3. Livelier streets.** *Partial.* People keep their day's plan, and many days keep them indoors.
More should be out (errands, visits, idling in the square), and some should simply walk about the
town. *Phase 2, M.* See npcs.md. **Done** (21 November 2026): passers-by; see npcs.md, People
of the streets.

**N4. Beggars, the homeless and brigands.** *Partial.* Beggars exist as a kind of resident. Their
numbers, the homeless sleeping rough, and brigands in the streets by night should follow the town's
poverty and crime (core `people/town.ts`). *Phase 2, M.* **Done** (21 November 2026), with
cutpurses by day: see npcs.md, People of the streets.

**N5. A seedier side.** *New.* Behind a world-creation option: brothels and gambling dens by the
town's crime and trade, with what goes on there kept off-screen and in good taste. *Phase 4, M.*
Depends on N4. **Done** (8 December 2026): npcs.md, The seedier side. Dice in taverns' back rooms
and gaming dens (Three Bones, on its own screen: luck, palming a die, cheats at the table), company
in inns, taverns and bawdy houses, the house's gossip, credit and debts with men to collect them,
and raids by the watch.

**N6. Persuasion rolled again.** *Bug.* Each social skill could be tried once a talk, but a talk
could be ended and begun again at once, so a failed Persuasion (which costs nothing) could be
rolled until it worked. *Phase 1, S.* **Done** (28 November 2026): see npcs.md, Talking with people.

**N7. Talk options without keys.** *Bug.* Only the first nine options had a key, and a talk has
thirteen or more. *Phase 1, S.* **Done** (28 November 2026): the social skills and coin are a list
of their own (Tab), and every option has a key (1 to 9, 0, then letters).

### Buildings

**B1. House layouts.** *Done (30 November 2026; homes on the tiles, 1 December 2026):* see navigation.md, item 9 (Room to move; Homes on the tiles). *Was partial:* Some interiors are cramped and hard to move through. They need
better layout templates (wider ways between rooms, furniture kept off the ways through), and a
check that every room can be reached with the furniture in it. *Phase 3, L.* Core `interiors/`.

**B2. Crowded buildings.** *Bug.* People fill temples, guildhalls and the like until the wanderer
cannot move. Places in a building should be limited by its size; people should keep clear of doors
and the ways through; the wanderer should be able to squeeze past (as the watch now can).
*Phase 1, M.* **Done** (21 November 2026): see npcs.md, Talking and dealing.

**B3. Signs.** *New.* Workshops, inns and shops show a sign in the local language; it is read and
translated if the wanderer can read that language. *Phase 3, M.* Depends on the languages being
shown in the world (N2 helps).

**B4. Notice boards.** *Done for work (27 November 2026):* see quests.md, The quest engine, as
built (Notice boards, and Written in the town's language). Gossip and nonsense on the boards are
still to come. *Was new:* In the squares: work offered, quests, gossip and nonsense, in the
local language. *Phase 4, L.* Depends on N2 and the quest system (quests.md).

### Quests and the journal

**J1. Giving up a debt.** *Bug.* "Give it up" in the journal ended any quest, and a quest's clocks
run only while it is in hand, so giving up a debt escaped its interest, the creditor's men and the
law. *Phase 1, S.* **Done** (28 November 2026): see quests.md, The task log, as built.

**J2. A state with no word.** *Bug.* The journal had no word for a debt waived (its creditor dead
with no one to claim it), and showed "(undefined)". *Phase 1, S.* **Done** (28 November 2026):
every quest state has its word.

### Caves, towers and groves

**L1. Residents and treasure.** *Partial.* The atlas describes each lair's creatures, hazards and
treasure (core `lairs/`), but none of it is placed in the game. The creatures should be there, and
the treasure. *Phase 4, L.* *Partly done (29 November 2026):* monsters now live below the land by
the kind of place (sewers, crypts, caves; monsters.md, Below the land). *Done (29 November 2026)
for caves, dungeons and groves:* each numbered place's creatures from the key are there (those the
game has), its other notes told on entering, and its treasure laid (monsters.md, Lairs, as built).
Towers, prisons, strongholds and delves are lived in, and keep their keys as words for now.

**L2. New residents.** *Parked.* Once a lair is abandoned or cleared, others may move in: bandits
where it is poor, deserters near a war, beasts and monsters in the wilds. Tied to the economy.

**L3. Crypts and ruins.** *Done (29 November 2026):* the restless dead and wraiths walk the
crypts, catacombs and ruins below, as their keys say and as the crypts' own weighting favours the
dead (monsters.md). *Was new:* Abandoned crypts and ruins, cursed and haunted by the undead.
*Phase 4, L.* Depends on L1 and on undead (bodies, how they fight).

### Regions

**R1. Special ground on the local map.** *Done (1 December 2026):* see navigation.md, Special ground. *Was partial.* The world already has ash lands, lava,
glaciers, mushroom forests and canyons (core `gen/special.ts`), shown in the atlas, but the local
map draws ordinary biomes there. Each needs its ground, plants and objects, and what lives there.
*Phase 4, L.*

**R2. Cursed regions.** *Done (1 December 2026):* see monsters.md, Cursed lands. *Was partial.* The atlas has cursed woods among its groves. Cursed regions need
a design: what the curse does to the land, its creatures and those who enter. *Phase 4, L.*
Depends on R1.

**R3. The underworld.** *Done (3 December 2026; underworld.md):* begun on 29 November 2026 with a
deep cave's last stair down to its cavern. Since then: glowing fungus and dark sight (U1); the
travel map of the deep, every cavern laid out under its own place (U2); the cities of the deep
peoples (U3); the delves' districts at work (U4, D2); the lower deep, its seas, fallen cities and
horrors (U5); the deep realms' politics in play (U6); the deep peoples in creation (U7, C2); every
tunnel laid end to end on the local map, waypoints, caravans and a bestiary of the deep; and on 4
December 2026 the deep cities' own names, the landings' boatmen, the following warden, the ransomed
captive, living off the deep (fire, camps, foraging, snares, fishing), peacetime work, the goods of
the deep and its ties to the land (underworld.md, Fleshing out the deep). Still to come
(underworld.md, Still to come): pictures for the horrors and the deep's new things.

### Travel

**T1. Travel events.** *Done (17 December 2026): see the table row; the rest below is history.* *Partly done (28 November 2026):* the storyteller's events stop a journey
on a road or track and set the wanderer down for them: a carter with a wheel off, a wounded
traveller, a shepherd's child with a bounty, a pedlar, a rival, men of a feuding house, a messenger
(see quests.md, Events and the storyteller, as built). Still to come: caravans, lost travellers,
pilgrims and patrols, and escorting a stranger. *Was partial:* Journeys have weather, fords, steep
ground and now robbers. They need random encounters and events: caravans, lost travellers,
pilgrims, patrols, and quests found on the road. *Phase 4, L.* The ones that give quests depend on
quests.md.

**T2. Route choices.** *New.* The route is the fastest by the travel grid. The player should choose:
fastest, most direct, keep to roads, and whether to cross rivers. *Phase 2, M.*
`game/travel/travel.ts` and the worker's route. **Done** (21 November 2026): see navigation.md, Events on
the road.

**T3. Deep rivers.** *Done (22 November 2026), on the travel map:* see navigation.md, Deep rivers.
On the local map, deep water is swum as before (harder with a load). *Was partial:* Fords take an Athletics check and can soak or sweep the wanderer.
Large and deep rivers should need a raft or a swim (with what that means for what is carried), so
routes avoid them where they can and seek bridges (which the plans have on roads). *Phase 3, M.*
Pairs with T2.

### The in-town view

The in-town view (`screens/city.ts`, `screens/views/CityView.vue`; navigation.md, Cities and
towns) shows a town or city as its illustrated plan, with its places of note in a list on the
right. Choosing a place and going there passes the time the walk takes and opens that place's
short menu of things to do in the same right-hand panel; the wanderer can walk in on the local map
anywhere, or leave by a gate. The on-foot view stays as it is: the player can always walk in.

**I1. Opening on arrival.** *Done (22 November 2026):* a journey that ends anywhere inside a
town or city opens its view, and so does a new game begun in one. *Was partial:* The view opens when a journey on the travel map ends at a
town or city (at its gate). It does not open when a journey ends elsewhere inside a town, nor when
a game begins in one. Any arrival from the travel map inside a town or city should open it. Walking
in on foot from the local map stays on foot. *Phase 2, S.* `game/session.ts` (`onArrive`).

**I2. A word on arrival.** *Done (22 November 2026):* `townAccount` in `worker/sites.ts`, with the
wanderer's standing from the law's record, shown over the plan until put aside. *Was new:* A short, dismissible account when the view opens: what the town
is and who lives there (its peoples, its trades, its rule), how it fares (prosperous or poor, safe
or lawless, clean or foul), and anything plainly going on (a war, the wanderer wanted there, its
regard for them). The figures exist (core `people/town.ts`, `people/town-context.ts`; the law's
record); festivals, plague and other events come later with their systems. *Phase 2, M.*

**I3. The party's marker.** *Done (22 November 2026):* a pennant over a gold token, drawn last.
*Was partial:* The party's place on the plan should be plain at any zoom: a
token (the wanderer's portrait or a banner) with a ring, drawn above the plan's labels.
*Phase 2, S.*

**I4. Walking the plan.** *Done (22 November 2026), in a straight line:* `screens/stroll.ts`, at
Slow, Steady or Brisk, to be stopped, hurried or turned aside. Following the plan's streets is
left for later. *Was partial:* Going to a place now passes the walk's minutes at once and the
marker jumps there. The marker should walk the streets to it, step by step, as the game's clock
runs (at a pace that can be hurried, as the travel map's), and the walk can be stopped on the way.
*Phase 2, M.* The way through the streets can follow the plan's streets (the plan knows them).

**I5. Scenes in the middle.** *Done (29 November 2026):* see navigation.md, Cities and towns, The city view as rebuilt. *Was new:* A place's scene (its description, what it offers, its people)
in a panel in the middle of the screen with a picture above it, as in Darklands, closed to return
to the plan; the right-hand panel keeps the list of places. Pictures by the kind of place (an inn,
a smithy, a temple, a market), drawn as placeholders until painted, in the tileset's manner.
*Phase 3, M.*

**I6. The plan as the atlas draws it.** *Done (verified 17 December 2026): see the table row.* *Was partial.* The plan is the core's illustrated plan. It
should match the atlas's town map: the town's name on a banner, its outline and walls, the quarters
named, and the same palette. *Phase 3, M.* Core `towns/illustrate.ts`; the atlas's town view.

**I7. Events in the streets.** *New.* Walking the plan (I4) can meet with what the on-foot streets
hold: cutpurses in the crowds by day, brigands after dark in a lawless town, the watch who know a
wanted face, a brawl spilling out of a tavern. Met, the view goes to the local map with the
wanderer set down where the marker stands, as a road ambush does. *Phase 3, M.* Depends on I4; uses
`worker/streets.ts`, `world/strife.ts` and `game/law/justice.ts`.

**I5 and I8, from play (9 December 2026).** A long scene keeps its text in view: the picture
shrinks on a short screen, the text above the deeds no longer gives way to them, and the deeds
scroll on their own, with a shade and a "More below" line where they run on out of sight. The
arrows, Page Up and Page Down, Space, Home and End scroll the deeds of a scene and the notice board
(`screens/scroll-keys.ts`). An inn's "Ask the travellers for news" and a tavern's "Listen to the
talk" now tell the rumours the people tell (`Talking.roomTalk`, game/town/talking.ts): lairs and ruins
about, places cleared or taken, sickness, prices in the markets about, the realms' wars and
harvests, bandits on the roads, the law's hunt for the wanderer, and the weather. Travellers tell
three at a time and know the markets of the road; locals tell two. Each is told once a day.

**I8. A building's offers on foot.** *Done (29 November 2026):* Enter (or Shift+V) at a place on foot opens its scene over the local map, in villages too; a keeper's talk offers "What is to be had here?". *Was new:* On the local map, the things a place offers (an inn's
room and meals, a shop's goods, a temple's healing, lessons) are reached only from the in-town view.
Entering such a building on foot should offer them: by speaking to its keeper (who says what is on
offer), or a dismissible prompt on stepping in (which can be turned off). The same scenes as the
in-town view (I5). *Phase 3, M.* Depends on I5.

