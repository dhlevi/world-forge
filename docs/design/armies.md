# Armies, the realms' wars, and mounts

Design, from play and the player's answers (31 December 2026). Backlog N65, and N66 after it.

## Decided

1. **The wanderer's part.** One rises through the ranks. One may also stay outside them: a mercenary with no rank, or a messenger.
2. **A battle.** The wanderer fights their own corner tile by tile, with a few dozen about them. The rest is reckoned out of sight, and
   what they do tips it. Other moments of a battle come as events in a window, played by skills and traits, not shown on the map.
3. **What a war changes.** Towns change hands, though rarely. Realms can be ended, and live on only as rebels; rebels can overthrow a lord
   and make a new realm. There are refugees, sacked cities, and villages destroyed, which heal in time or are left for good. The people of
   those places become refugees and settle elsewhere in the end, those the wanderer knows above all.
4. **Mounts** come with armies.

## The stages

| Stage | What | Size |
|---|---|---|
| A1 | **The wars on the ground:** armies on the map, battles, sieges, towns taken, realms ended and made. **Built.** | L |
| A2 | **What a war leaves:** the towns and villages themselves: gates shut in a siege, burnt quarters after a sack, a new lord's guards and law, villages burnt that heal or are left; refugees on the roads, and the people the wanderer knows among them, who settle elsewhere and can be found again. **Built.** | L |
| A3 | **Mounts:** a horse (or the country's own beast) bought, hired, kept and ridden, on the local map and the travel map; the Riding skill; fighting from the saddle | L |
| A4 | **In an army:** camps that are really there, to walk into; taking service, ranks and pay, orders; the mercenary's contract and the messenger's errands; leaving, and deserting | L |
| A5 | **Battles and sieges:** the wanderer's corner of the field, the rest reckoned, and the moments played in a window; walls stormed and held | XL |
| A6 | **Command:** men of one's own on the map; a great foe's lieutenant with a real command. Then N66. | L |

Mounts come before service, so that messengers, scouts and horsemen have them when they are wanted.

## A1, as built (31 December 2026)

`game/war/campaigns.ts`, with its numbers in `rules/war.ts`. Who is at war with whom is still `game/economy/realms.ts` (economy.md, E4).
It works in games already begun: the wars going on raise their armies on the first day.

- **Armies.** A realm at war raises one to three, by the towns it has, of 250 to 14,000 men by its people. Each has a leader, men, food (40
  days at most) and spirit. They gather in the towns nearest the enemy and march the roads between the towns at 22 km a day (by sea where
  there is no other way). An army broken is raised again after 90 days, until the realm has lost twice the men it first sent.
- **Food and spirit.** An army eats a day's food a day, and finds half of it in the enemy's country, or three quarters as it sits before a
  town. Short of either, it goes home to make them good; starving, it melts away. In winter, outside the warm lands, none sets out.
- **Battles** are fought where two meet at a town or on a road: by their men, their spirit and luck. The loser loses 16 to 36 men in a
  hundred, the winner 3 to 15, the more the closer it was. An army will march to a besieged town of its own side, if it dares.
- **Sieges.** An army sits down before a town if it has twice its garrison. The town has food for 45 to 135 days (by its harvest). It falls
  by storm, or when it has nothing left to eat. Two in five of those stormed are sacked, and about one in twelve of those that open their gates.
- **A town taken** is the other realm's: its coin, prices, tolls and law, its place in talk, and the villages' about it.
- **The peace** comes the sooner where a realm has lost a third of its towns, or is bled white. By its terms each town taken is kept or
  given back: by the side that had the better of it one in two, by the other nine in ten.
- **The end of a realm.** One that loses its last town is no more. Its friends are the rebels of the realm that has it (factions.md).
- **Risings.** A town held by a stranger may rise after half a year: to its old realm, or, where that is gone, to proclaim it again. And a
  far town of an unruly realm may break away as a realm of its own ("the Free Commons of ..."). Either is a war.
- **How often** (the default world, 7,783 towns, 357 realms, ten years): some 100 towns taken a year in some 20 wars, three in ten of
  them sacked; about 22 more each year in other hands than they began in; two or three realms ended a year, one raised again, and one new.
  It takes about 1.7 ms for a day of all the world's wars.
- **Seen and heard.** Told as it happens within 120 km, and a town fallen or a realm ended anywhere in the wanderer's own; in talk and on
  notice boards within 700 km for a hundred days; in a town's account on coming to it; in the journal (The war); and on the travel map,
  armies within 60 km and sieges within 160 km. Near an army on the local map, the camp met by the road is most likely its own.
- **Markets.** A besieged town's bread is two and a half times as dear and no carter will go there. A sack is felt for two years.
- **To try it:** F8, The realms at war.

Not yet: the atlas's own pages (the lore window) tell of the world as it began.

## A2, as built (31 December 2026)

`game/war/aftermath.ts`, with its numbers in `rules/war.ts`. What is burnt, and who has gone, is worked out from the seed and the day it
happened as the map comes, so the save holds none of it; only the people the wanderer knows are kept.

- **Gates barred.** While an army lies before a walled town its gates are shut fast (`gate_barred`, broad red leaves with a bar). Coming by the
  road, one is set down before the nearest gate, outside. The men on the wall may be talked to there: Persuasion (hard to get in, routine to
  get out), 60 copper, or three portions of food to be let in; refused, not again for a day. The wall can be climbed as always. A town with no
  walls is walked into through the besiegers. No caravan leaves, and no work is given that needs the town open.
- **A sack** burns three houses in ten: stubs of wall, rubble, black floors, no roof. They are built up again over two years. The people of
  those houses have gone, and a quarter of the rest, coming back as the town mends.
- **Villages.** Three armies in five burn the country as they sit down before a town: about a third of its villages, three houses in four.
  They mend in two and a half years. Three burnt villages in ten are never lived in again: every house down, and after a year the grass in them.
- **Those the wanderer knows.** The people of their life, those who think well or ill enough of them, and whoever has given them work: seven
  in ten leave a place struck. They go to the nearest whole town, their own realm's for choice, at 18 km a day, and settle there with the same
  trade, face and mind about the wanderer; work they gave goes with them. Those on good terms write, and their door is marked; of others there
  is only word. The journal (The war) lists them. **None of them is killed by it,** so that nobody dear to the wanderer dies out of sight.
- **On the roads:** within 80 km of a place struck, for 45 days, refugees are met; they stand in the market places of towns near by too. In a
  town newly taken, the new lord's soldiers stand in the market place for half a year.
- **On the travel map:** burnt villages and sacked towns within 60 km.

Not yet: a new lord's arms over the gate; work of rebuilding, or of bringing the lost home; a siege seen from the wall (A5).
