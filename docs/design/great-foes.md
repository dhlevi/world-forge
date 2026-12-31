# The world-ender, and serving a great foe

A design, agreed 31 December 2026 (backlog N61). It adds to quests.md, The Big Bad: the warlord there
is built, and what he runs on (`rules/menace.ts`, `game/story/menaces.ts`) is what this builds on.

## Decided (Dylan, 31 December 2026)

- **What ends the world:** a waking god, a spreading blight, an endless winter or an undead empire; any of them.
- **More than one to a world,** but many years apart: great disasters are not commonplace.
- **It never ends the game.** The world stays playable, and gets worse and worse until someone saves it: the wanderer, or another.
- **When:** the first between six months and a year into a life; ten to twenty years from the end of one to the next; and slow, about two
  years from the omens to its height. One can leave it be, or fight it.
- **The order** of building at the end of this page.
- **Joining a great foe:** first as a hired sword; a lieutenant with men of one's own once there are armies; in time, taking its place.

## The cataclysms

The clock and the endless winter are built (31 December 2026: N61b; "As built" below). The other three are proposed.

### One shape for all four

A cataclysm has a clock as a warlord has, but a slow one, and a heart: a place in the world it spreads from.

| Stage | Lasts | Reaches | What it is like |
|---|---|---|---|
| 1. Omens | 120 days | nowhere yet | Dreams, talk, one wrong thing seen. Easily taken for nothing |
| 2. The first signs | 120 days | 40 km | The country at its heart is changed. Its own creatures there; people leave |
| 3. Spreading | 180 days | 150 km | Villages empty; prices up far beyond it; the realms argue whose affair it is |
| 4. The dark years | 300 days | 400 km | Towns fall or shut their gates; roads unsafe; refugees everywhere |
| 5. Its height | until ended | 800 km, then a little more each season | The worst of it. There are always towns that hold, with walls, food and work |

- **Nothing the wanderer needs is ever wholly gone:** some towns in its reach hold out, and lands far off are only poorer.
- **It can be ended at any stage,** harder the later. Early, few believe in it: finding out is the work.
- **After it ends** the land heals from the edge inward, over about a year, as a cursed land does when its curse is lifted.
  What was burnt or emptied is resettled slowly. People go on speaking of it, and of who ended it.

### The four

| | Behind it | What it does to the land | Its creatures | What ends it |
|---|---|---|---|---|
| **Endless winter** | Something old under the ice, that has been let out | Colder each stage, snow in summer; harvests fail; food very dear; rivers freeze | Wendigos, ice bears, wolves, the frozen dead | The first fire, kindled again at its heart |
| **The blight** | Nobody: a wound in the world, at a place where something was done | The cursed land grows; woods die, wells go bad, herds sicken | Fungal shamblers, slimes, leshens gone mad | Its root burnt out, below the ground |
| **The empire of the dead** | A lich, with a name and a past | The dead rise wherever it reaches; fallen towns are kept by them, in good order | Skeletons, wights, ghouls, wraiths, banshees | The thing it keeps its life in, broken; then the lich |
| **The waking god** | A cult, and what it prays to | Bad dreams, madness, tremors; whole villages walk off toward it | Cultists, horrors of the deep, katakan | The rite stopped on its day, or the sleeper sung back down |

### How it is ended

- **Five keys, of which any three will do.** Each makes the last fight easier; it can be tried with none. They are such things as
  its true name, what it fears, the way in, a weapon made for it, and a holy or learned ally who can hold it.
- **Each key has more than one way to it:** a library, a ruin, the deep, a court, a dying witness. So a scholar, a thief or a talker
  can save the world as well as a fighter can.
- **A key can be given away.** Handed to a champion, a temple or a realm, it raises their chance of ending it. To bring the
  right things to the right people is a way to win.

### If the wanderer does nothing

From the third stage, champions and realms try for it, a few times a year: at first with little hope, better as more is known of it.
Most fail, and their fate is news. Left wholly alone it should last two to five years at its height, and then somebody ends it, and is
the one remembered.

### How often

- One at a time in the whole world, on a clock apart from the warlords' (who go on, and do better in bad times).
- **The first** begins between six months and a year into a life; in a game already older than that, one to three months from now.
- **The next** begins ten to twenty years after the last has ended: for a long life, or a new one in the old world.
- Which kind comes is drawn from the world's seed; a second is never the same kind as the first (once there is more than one kind).

### As built (N61b)

`rules/cataclysm.ts` has the numbers and the words, `game/story/cataclysm.ts` the one at work.

- **Its heart** is beside a road, 10 to 22 km out of one of the coldest towns between 70 and 260 km from the wanderer when it begins.
- **The cold:** up to 22 degrees off the warmest month at the heart, at its height. All of it falls within half its reach, thinning to nothing at
  the edge. The snow, the ice on the rivers, the fields, the herbs and the body's cold all follow from the weather.
- **Bread and wood:** up to 2.6 and 1.9 times their price, and a third more for bread beyond the edge.
- **People** leave, up to half of a town; nobody who has given the wanderer work. Others are met on the roads. No town falls or shuts its gates yet.
- **Its beasts:** wolves first, then wendigos and ice bears, then the dead. The land's own beasts grow scarce.
- **Told of** in the towns from the start, as dreams; in the journal, under Great foes; on notice boards from the first snow, with a reward.

| Key | One way | Another |
|---|---|---|
| Its name | A priest or scholar knows of a book in a ruin near by | Someone of 62 or more, won over |
| What it fears | A scholar's shelves, for 90 copper | A hunter, shepherd or pedlar near the snow, won over |
| The way in | One of the same, for a map (40 copper) | Go there: within 4 km it is found |
| The first fire | A smith's iron basket (180 copper), once it is known what it fears | A coal from a temple's altar: won over, or for a known hero |
| An ally | A priest or a mage | A town's reeve or captain: won over, or for a known hero. Both want two keys known first |

- **The end:** a fire of four bundles of firewood lit among the three stones. It takes two hours, or one with the name. Wendigos keep the place: up
  to six, fewer for the way, the fear and the ally. With three keys the fire always takes; with fewer it may.
- **Others** try from the third stage, about every three months. What the wanderer has a reeve or a priest write down makes each likelier to do it.
  Left alone, it is ended two to three years into its height, as a rule.
- **To try it out** in a development build: `__session.cataclysm.to(3)` in the browser's console brings it to a stage, 1 to 5.

## Serving a great foe

The warlord first (built 31 December 2026: N61a; "As built" below).

- **Taken on:** answer the notice that nobody signed (his first step), ask at a toll camp, or yield to his men and offer.
- **Trust,** from 0 to 100, which his work raises and refusals, failures and being seen with the wrong people lower.

| Rank | Trust | What it brings |
|---|---|---|
| Hired sword | 0 | Pay by the job; his men let you by; no toll |
| Sworn | 30 | A bed at the hold, a share of the tolls, a say in how a job is done |
| Captain | 65 | A camp of your own and four to eight men, who go with you on his work |
| Right hand | 90 | His counsel: which village, which road, whether to march. When he has a town, an office in it |

- **The work:** keep a toll, bring in the tithe, carry a letter through the lines, find who is talking, stop an adventurer sent after him,
  take a village's grain, open a gate.
- **No order has only one way to do it.** A village can be warned, a captive let slip, a tithe taken short. Done unseen it costs nothing;
  found out, it costs trust, or worse.
- **What it costs:** the law and the towns about hear of it, by what is seen. Hunters come. Companions of good conscience object, then leave.
- **His work is really done:** what you do for him adds to his strength, as what you do against him takes from it.
- **Betrayal,** at any rank, and worth more the higher: sell his plans, open the hold, poison the well, turn a captain, or kill him at
  his own table. It ends the service, and his men do not forget.
- **Of the cataclysms,** the lich and the cult can be served, with ranks of their own and gifts that change you. The winter and the blight
  want no servants.

### As built (N61a)

`rules/service.ts` has the numbers, `game/quests/tpl-service.ts` the seven jobs, `game/story/service.ts` the service, which is kept with the
foe it is under (`Menace.serve`), so games already begun have it.

- **Taken on.** Read "Men wanted" on a town's board, and anyone there but the watch can be asked where to go; once he is known of, no notice
  is needed. For ten days his men let you up to their fires. Or yield to them on the road, and they let you speak to their captain.
- **The work** is given by either captain, or by him, one piece at a time: keep a toll, a letter to a town, a village's tithe; a rival band's
  stores; then, for the sworn, someone who talks, someone who hunts him, and the town's gate when he marches on it.
- **Another way.** At a village or a town, warn them or take half, then lie to the captain (Deception). Believed, you are trusted almost as
  much as if you had done it, and he is no stronger. Caught, it costs 20 trust and the pay. A toll or a store can be skimmed the same way.
- **Pay** goes up a quarter with each rank. The share (sworn and up) is put by for four weeks at most.
- **A captain's men,** four to eight, are asked for at a camp for the work in hand, and go home when it ends. They come
  whatever your limit on companions is.
- **The right hand** has his ear every three days: spare the villages for ten days, name the next one, wait a week, or march tomorrow.
- **When he takes a town,** a captain or his right hand has an office in it: twice the share, and its law drops the charge.
- **What it costs.** Tithes and tolls are seen. When enough has been, the town he is upon has your name, and charges you with riding with
  outlaws. A disguise keeps it from your own name.
- **Against him.** Tell the watch or an officer of a town what he means to do (once a week, for coin; the charge is dropped). From sworn, open
  the hold to the town's spears, poison the pot, or try a knife at his table. From captain, talk one of his captains round. The higher
  the rank, the better each goes, but for the selling: the higher, the likelier he hears of it.
- **Leaving.** A hired sword may go, and come back. The sworn may not: his men are then enemies, and look out for you on his roads.

Not built: a camp of one's own as a captain (it comes with armies, N65).

## Later: lieutenant, and taking the place

Each needs what comes before it.

- **Armies:** bodies of men on the travel map, with numbers, food and spirit; the wanderer's own among them. A captain becomes a lieutenant
  with a real command, and towns can be besieged and held.
- **Taking its place:** by killing him before his men, by being the one they choose when he falls, or by raising a band alone. Then his
  clock is yours: the same steps, taken when you choose, with tolls to live on, captains who may turn on you, and rivals and realms who
  come for you as they came for him. A lich's or a prophet's place could be taken in the same way, much later.

## The order

1. **N61a, serving the warlord.** Built 31 December 2026. Works in games already begun.
2. **N61b, the cataclysm's clock, and the endless winter.** Built 31 December 2026.
3. **N61c, the empire of the dead,** with the lich to be served or ended.
4. **N61d, the blight and the waking god.**
5. **N65, armies;** then **N66, taking a great foe's place.**
