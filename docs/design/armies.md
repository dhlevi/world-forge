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
| A3 | **Mounts:** a horse (or the country's own beast) bought, hired, kept and ridden, on the local map and the travel map; the Riding skill; fighting from the saddle. **Built.** | L |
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

## A3, mounts, as built (31 December 2026)

Decided by the player: horses in most places, camels in deserts, reindeer in the far north, ponies and mules for the cheap and slow; feed and
grooming needed on long journeys but no daily chores; charging, striking from above and being thrown now, and shooting or throwing from the
saddle allowed with a penalty. Warhorses and mounted archery as a craft of its own come with battles (A5).

`game/travel/riding.ts`, with its numbers in `rules/mounts.ts`. A mount is a beast of the train (economy.md, E2), so it follows, is tied, has
bags and may be stolen as the pack mule is; and the pack mule can be ridden.

| | Trot | Gallop | Road | Off it | Carries | Best on |
|---|---|---|---|---|---|---|
| Horse | 0.50 | 0.24 | 0.62 | 0.78 | 135 kg | roads |
| Pony | 0.62 | 0.34 | 0.72 | 0.76 | 100 kg | poor grazing |
| Mule | 0.72 | 0.46 | 0.76 | 0.78 | 150 kg | loads |
| Camel | 0.56 | 0.30 | 0.68 | 0.72 | 180 kg | sand |
| Reindeer | 0.64 | 0.33 | 0.74 | 0.74 | 95 kg | snow |

(The time taken, against walking. What it carries is its rider, their pack and its bags.)

- **Riding.** Shift+T up and down; Shift+S in the saddle a gallop, which costs its wind. The rider's own load, wounds and tiredness do not
  slow it. At a door one gets down and it waits outside. It refuses deep water and cliffs. A fence or a hedge is jumped by a check of Riding.
  With friends on foot the party goes at their pace, unless there is a spare mount for each.
- **Keeping.** It grazes when it stands on grass (camels find some in the desert, reindeer under snow); hay, grain, roots and apples feed it
  elsewhere. Fed, its wind and its coat each fall as it is ridden; poor in any, it slows and may go lame for 3 to 9 days, when it must be led.
  Rubbing down takes twenty minutes, and is wanted after about three days of riding. Left quite without food it starves in a few days.
- **In a fight.** +8 to strike one and +6 to be missed, less an unsteady seat under 35 Riding. After four paces at a gallop straight at a foe the
  blow is a charge: +12, and half as heavy again (nearly double with a spear). Shooting and throwing are 4 to 32 harder by Riding, and 12 more at a
  gallop. Three blows in ten that land hurt the mount too. A wound may throw the rider (Riding, by the wound); the mount runs off a little way.
- **The stables.** What the country breeds is sold and hired (a pledge of half its price, less so much a day; given back at any stables). They
  keep one for 3 copper a night, out of reach of thieves, feed and groom it, see to one lame or hurt, and buy. A homestead's grown horse can be
  saddled, and a horse turned out there again.
- **Those who began with a horse or a mule** by their life (a knight's family, a drover) now have it: until now it was only a word on a list.

Not yet: other people riding; saddles and barding as things of their own; breeding for the saddle; mounts in the city view.


## A4, in an army, as built (31 December 2026)

Decided by the player: a soldier enlists for a campaign season, with leave between actions and real consequences for deserting; a mercenary's
contract is for one job or for the time they ask; promotion is by deeds and the officers' opinion, with Leadership needed for the higher ranks,
and noble birth starts higher.

`game/war/soldiering.ts`, with its numbers in `rules/soldiering.ts` and its orders in `game/quests/tpl-army.ts`.

- **The camp.** Every army in the field has one to walk into (`Campaigns.camp`): outside the walls of the town it is at, by a road, or on the
  march where it halted that day. Tents, fires and wagons; its marshal, a sergeant, twelve soldiers and a sutler who sells. It is on the travel
  map within 60 km (160 for a siege). When the army moves the tents go and the ash stays. Kill the marshal, and a stranger has the army, which
  loses heart. The camp of the wayside event is now only for a realm at war with no army near.
- **Taken on** by the sergeant or the marshal; or at a barracks or keep of a realm at war, with 12 days to come up with the army.

| | For | Pay | Gone without leave |
|---|---|---|---|
| Soldier | till winter (45 to 150 days) | by rank, 14 to 90 copper a week | desertion |
| Hired | 14, 30 or 60 days, as asked | by skill at arms, about 30 a week, more for the longer | no pay, a bad name with the realm and with soldiers |
| One job | the one job | half as much again as such work pays | nothing owed |

- **Ranks:** soldier, corporal, sergeant (Leadership 20), ensign (32), captain (45), marshal (60, and a name). Minor gentry begin as sergeants, nobles as ensigns, and one
  who was a soldier in the life before by the rank they had. From sergeant up, men may be taken on an order (2 to 5).
- **Orders:** hold a picket, carry a dispatch, bring in grain, look at an enemy town; from corporal, spoil a store or fetch back a runaway; from
  sergeant, free a prisoner. They help the army: its food, its spirit, the siege, the enemy's food. Villagers and the runaway can be warned, and
  a lie told of it.
- **Days in the ranks:** a day, or up to a week, which stops when something happens. One is fed, drilled and paid, and goes where the army goes.
- **A battle or a storming** with the wanderer there: A5, below.
- **Leave:** four days after each order, and eight for the asking every 24. Away past that one is called for after two days and a deserter after
  seven: the charge, the patrols and the ways to clear it are those of quests.md, The deserter. Soldiers of the camp take a deserter too, or
  take one back who comes of their own will.
- **The end:** the term out, the peace, or a discharge bought for 90 copper, with what is owed paid. An army broken sends its men to another.
- F8, The realms at war: go to the nearest camp, be given deeds and good opinion, be six days gone without leave.

Not yet: an enemy's camp treats one who serves against it like anyone else; a flag for each realm; promotion read out before the company.

## A5, battles and sieges, as built (1 January 2027)

Decided by the player: a few moments chosen from a menu, one of them a real fight on the ground, and those of low rank told what to do and not
asked; one person plays a small part in the result, but for a legendary warrior or a great mage; both sides of a siege can be played; and a
besieged place is neither entered nor left by the travel map.

`game/war/battles.ts` and `game/war/sieges.ts`, with their numbers in `rules/battle.ts`; the window is `screens/battle.ts`.

**A battle.** When the army one serves in meets another, or storms a wall, and one is with it (not away on orders or on leave), the wars wait.

- **Four moments.** Soldiers, corporals and the hired are given an order (hold here, fetch him in, run to the left), and may do it or hang back.
  From sergeant up, or with a warrior's name, there are three things to choose from. What is offered goes by what one has: a bow, a mount,
  spells, Leadership. Each is a check, for deeds and wounds.
- **The third is fought on the ground:** nine beside the wanderer and twelve against, better or worse by how the armies stand in number. At most two
  are at the wanderer at once. It is over when one side is down to a few. Yielding is to be taken prisoner (a ransom by rank, or twenty days);
  falling is to be robbed and left.
- **The result** is weighed as it was before, and what the wanderer did is added to their side: 1 to 3 in a hundred for most, which turns about one
  even battle in thirty and no hopeless one; up to 15 or so for a master at arms (over 75), and up to 28 for a great mage.
  One with 85 or more in a weapon may also go in alone.

**The lines.** About every besieged town, 0.6 km out from a small one and 1.5 km from a city.

- The travel map stops at them, and a route goes round them; from inside, the road cannot be taken until they are crossed on foot.
  No caravan, ship or river boat goes in or out.
- Crossing on foot is a check of Sneak, easier by night and creeping. Caught, a stranger loses a little food and coin. One who serves against
  that army is attacked. One who serves in it is let by.

**A siege,** one day's work a day, in talk with the sergeant or marshal outside, or at a gate, keep, barracks or town hall within:

| Outside (in that army) | Within (anyone) |
|---|---|
| Dig: their food runs out sooner | A watch on the wall: those outside lose heart |
| The mine: a storming likelier | Mend the wall, or dig to meet the mine: less likely |
| Shoot at the wall: fewer on it | A sortie by night: burns their food |
| The postern by night: a storming at once, much likelier | Give food: the town holds out longer |

- **A storming from within** is a battle like the others, on the wall and then in the street.
- **After it:** a sacked town is looted, or one house in it kept safe, by one who came in with the army; one who was in it hides, runs or
  stands in a door. A town that holds out pays those who stood with it, and remembers them.

- F8, The realms at war: join the nearest army as a soldier or a sergeant; a battle now; the nearest besieged town stormed now.

Not yet: fire and siege engines on the map; the mine as a place to walk in; a battle seen on the map by one who is not in it.

## A6, command, as built (1 January 2027)

Decided by the player: a captain has a company of 20 to 60, and says where it stands and who leads it; the realm pays and feeds it, so its supply
must be protected; one may rise to lead a whole army if their reputation fits it, and lose it again; and one may raise a mercenary company,
which is expensive, is kept as a ship's crew is (nobody takes a hundred soldiers into a dungeon), has officers with names, and is dangerous
to turn off unpaid.

`game/war/warband.ts` (the company) and `game/war/command.ts` (the army), with their numbers in `rules/warband.ts`; the window is
`screens/warband.ts`, Shift+J.

**The company.** One at a time: a captain's, of the realm, or the wanderer's own.

- **Where it is.** It falls in behind the wanderer on the travel map, slows them a little (12 to 35 in a hundred), and keeps robbers off. Where the
  wanderer leaves the road it camps, and waits. It can be told to stay. In an army it goes with the army.
- **Officers:** captain (leads them in the wanderer's place), quartermaster (food goes further, and is cheaper), sergeant (drills them), surgeon (more
  of the hurt get up), scout (better roads, and the wagons warned), armourer (fewer fall). Hired in towns, or a companion stands in. The rest
  are counted: how many, how good, in what heart.
- **Raising one,** in any town (Shift+J there): some 30 copper a head, for the coin in the hand and for arms; then about 20 a week each, and food.
  A town has 10 to 45 in a week. Leadership says how many will follow: 15 with none, 90 at 50, 150 at most.
- **Hired out** at an army's camp, for 30, 60 or 90 days: about a fifth more than it costs, and up to 60 in a hundred more with a name. A field won
  brings plunder; the dead must be made good.
- **Heart.** Paid every seventh day out of the wanderer's purse, if they are with it. Unpaid or unfed they grumble, slip away by night, and break.
  Unpaid, they hold for about a month.
- **Turned off unpaid,** or broken: soldiers everywhere think the worse of one, and two of the officers do not forget it. Each comes, with two to
  four others, in one to two weeks, and every twenty days after, until they have had the wanderer's purse, or are sent what is owed, or are dead.

**The realm's wagons.** Every ten days, with food and pay. Three days before, the wanderer is told: they can go and meet them (a quest: keep them at
their halt for four hours), send ten men, or trust to luck. They are taken about one time in eight at home, and two in five abroad.

**In a battle** the company is placed (front, flank or behind; on the ladders, at the gate or behind) and led by the wanderer or its captain. What it
adds goes by its share of the side: forty good men are little among four thousand and a fifth among four hundred. Its officers stand beside
the wanderer in the fight on the ground. Some are lost, by where they stood.

**Marshal,** above captain: 270 of deeds, the officers' good opinion, Leadership 60, and known 50 or more as a warrior or a hero in the realm. The army
then does as it is told:

- March on a town, go to one of its own, halt; storm now, or lift the siege; strip the country for food (and be hated for it). It sends nobody up a
  wall until told. It still turns for home if it starves or loses heart.
- Before a battle the marshal chooses one of three plans. The bolder are harder to carry off, and matter more, either way.
- The court's trust goes up with towns taken and battles won, and down with the rest, and with idleness. Under 20, somebody else has the army.

F8, The realms at war: a captain with a company; a marshal; a company of one's own; its wagons due tomorrow; ten weeks unpaid; those not paid come now.

Not yet: a great foe's lieutenant with a real command; commanding soldiers one by one on the map; a company aboard a ship.
