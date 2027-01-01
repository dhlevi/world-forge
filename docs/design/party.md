# The party

Companions on land: people who travel with the wanderer, fight beside them, eat from the same pot, and
have minds of their own. The first stage of the ship and crew ([water.md](water.md), W6a), which stand
on it. Each part is marked **Decided** (the user's answers, 22 December 2026) or **Proposed** (to agree
or change in review; the numbers to tune in play).

## Decided (22 December 2026)

- **How many:** up to five beside the wanderer (a party of six), set by an option of the world. Within it,
  how many one can really keep goes by one's ability to lead, and to feed, pay and equip them.
- **In a fight** they act for themselves, under simple orders: Follow, Hold, Attack, Defend, Fall back, and
  others as they prove useful.
- **Who joins:** hired hands (from the adventurers' guild and the like), and friends, kin and others who
  owe the wanderer, who may be asked.
- **They can die, and they can leave** for good: when their contract is done, or when they no longer wish to
  follow. They do not abandon the wanderer in a dangerous place (it is dangerous for them as well).
- **Their belongings are theirs.** The wanderer has no hand in them, save what was lent, which can be taken back, and is
  given back when they leave the party. They can be asked to wear a thing, not made to.
- **Pay** is by the contract: a wage, a share of the value of what is found, or both.
- **The wanderer's death is a death.** Nobody plays on as a companion: this is a game of one character, with a party
  beside them. But the party does not vanish. Its chances in the straits it is left in are played through, briefly and unseen;
  if enough of them come through, and can carry the wanderer off, the wanderer wakes some time later, raised at a temple
  (P5). If they do not, that is the end of it.
- **Anyone can hurt anyone.** A companion is no different from any other person of the world: blows gone wide,
  arrows, fire, burst flasks and spells harm whoever they meet, by whoever's hand (P2).

## What is there to build on

| Have | Where | What the party takes from it |
|---|---|---|
| People as full actors: traits, skills, belongings, wounds | `world/population.ts`, `actors/` | A companion is a resident kept, not a new kind of being |
| One person following, on the map and the road | `game/quests/escort.ts` | The following, waiting and catching up |
| Hands hired by the day | `game/home/hands.ts` | Hiring in talk, wages by the market's price of labour |
| Servants of magic who fight on orders | `game/magic/servants.ts` | Wait and follow; going at those who set on the wanderer |
| Townsfolk who come to the wanderer's aid | `game/law/rescue.ts`, `world/strife.ts` | People fighting people, and beasts |
| What each person thinks of the wanderer, and why | `world/opinions.ts` | Their regard, with causes that fade |
| Friends, kin, debts and masters from the life before | `History.ties` | Who may be asked to come |
| Adventurers' and warriors' halls, in towns of 4,000 and 6,000 | core `towns/naming.ts` | Where swords are hired |

**The gap:** robbers, the angry and beasts today go only for the wanderer (some 46 places in the code take
the foe to be them). Companions are of no use in a fight until foes choose whom to go for. That comes
before anything clever (P2).

## Who can be asked (Proposed)

**Hired,** each with a trade, a wage and a contract (a week, a month, or until a place is reached or a task
is done). The first three days are paid in hand. Before hiring, the wanderer sees what they claim to be good at;
how true that is shows in time, or to a keen judge (Persuasion or Trading).

| Sort | Found at | Good for | A day, before the market |
|---|---|---|---|
| Porter | Markets, docks | Carrying: 25 kg over their own gear | 10 copper |
| Guide | Adventurers' hall, inns, villages near the wild | Tracking, Survival; the way kept, less risk of being lost or ambushed | 16 |
| Guard | Warriors' hall, inns | Steady with shield and spear | 18 |
| Sellsword | Adventurers' or warriors' hall | Better armed and braver; will go below ground | 28 and up, by skill |
| Healer, hedge mage, scout | Rarely, at the halls | Medicine; a few spells; Sneak and locks | 35 and up |

Two to five are at a hall at a time, changing by the week, fewer in a time of war (they have work) and more
after one. A bad name keeps the honest away and draws the other sort.

**Asked for their own reasons:** no wage, but their keep, and a wish of their own.

- **Friends and kin** (`History.ties`, and those come to be friends in play): with regard of 40 or more, or
  kin at 20, and nothing tying them down (small children, a shop alone, great age).
- **Those who owe:** a life saved, a debt, a captive freed, a quest done for them. They come for a time, and
  the debt is then paid.
- **Those with a cause:** now and then someone whose quest the wanderer has taken up asks to come and see it done.

**Not companions, but in the same company:** one escorted, a homestead's hands on their way, servants of magic
and led beasts. They do not count against the number, though they eat and must be defended.

## How many (Proposed)

The world's option sets the most (none to eight; five if not said). Within it, by Leadership:

| Leadership | 0 | 15 | 30 | 45 | 60 |
|---|---|---|---|---|---|
| Kept well | 1 | 2 | 3 | 4 | 5 |

One more than that can be taken, but every one of them is then harder to please, and slower to obey. Leadership is
learnt by leading: orders given in a fight and followed, quarrels settled, a hard journey brought to a good end.

## Keep (Proposed)

- **Pay** falls due each week, from the purse, in any coin. Late by three days, they grumble; by a week, those
  hired give notice. What is owed is remembered, and follows the wanderer's name.
- **Or a share:** an equal share of what the company makes, alone or with half the wage.
- **Food and drink:** each eats a day's food from their own pack, then from what the wanderer has set aside
  for the party. The camp's cooking and an inn's table serve all at once, for a price by the head. They forage
  and hunt for themselves where they have the skill. Hunger tells on their mood before it tells on their body.
- **Sleep, cold, sickness and wounds** are theirs as they are the wanderer's, reckoned by the day and not by
  the minute. They tend one another, by who is best at it, and can tend the wanderer.
- **Gear:** they come with their own. What the wanderer gives them stays the wanderer's, and they hand it back on
  leaving; a gift said to be one is theirs, and pleases them. They wear and wield the best of what they have,
  unless told otherwise. They carry for the party up to a comfortable load.

## Orders (Proposed)

Given to all or to one: by keys on the map (`Shift+O`, then a letter, and 1 to 5 for one of them), or from a
right-click on them, on a foe or on a place. An order costs the wanderer a second, a shout: heard by foes too,
or a sign of the hand where they are in sight and quiet matters.

| Order | What they do |
|---|---|
| **Follow** | Keep near, out of the way in doors and passages; fight whoever sets on the party |
| **Hold** | Stay on this spot or in this doorway; strike what comes in reach, shoot what comes in sight |
| **Attack** | Go at this foe, or at any (on open ground, together) |
| **Defend** | Stay beside this one (the wanderer, the wounded, one escorted) and take on who comes at them |
| **Fall back** | Break off and come away with the wanderer, shields last |
| **Quiet** | Sneak when the wanderer does; weapons sheathed; no blow till one is struck or an order given |
| **Stand down** | Weapons away; no blow at anyone (before the watch, in talk) |

Whether they obey at once goes by Leadership, their regard and how frightened they are. They will not throw their
lives away: badly hurt, or against hopeless odds, they fall back on their own, and call it out.

## In a fight (Proposed)

- **Foes choose:** the nearest, whoever struck them last, the weakest looking, or (robbers) whoever has the
  purse. A shield beside the wanderer draws some of what would have come to them. Fewer robbers dare a party of
  six; those who do come in numbers.
- **Companions choose** by their order, then by what they are: a bowman keeps his distance, a spearman stands
  behind a shield, a healer goes to the fallen. They look before they shoot, and hold when a friend is in the way, by
  their skill; but an arrow loosed into a mêlée may strike anyone in it, the wanderer's or theirs.
- **Down is not dead.** One fallen can be tended, or carried off. The dead are dead: their body, their gear, a
  grave or a pyre, word to be taken to their kin, and what the others think of how it came about.
- **Yours is the party's name:** what a companion does on the wanderer's order is the wanderer's deed too, before
  the law and in repute. Hired hands do not fight the watch, nor murder; a friend may stand by the wanderer
  against the law, and an outlaw will think nothing of it.

## What they think (Proposed)

- **Regard** is the opinion they already keep of the wanderer (`world/opinions.ts`), with the causes of the road:
  paid well, fed poorly, tended when hurt, left behind, a fight won, a friend lost.
- **Their nature** (the traits they have now, and their faith) weighs what the wanderer does: the pious mind a temple
  robbed, the kind a prisoner killed, the greedy a gift to beggars. Two or three things each cares about, learnt by
  talking and by watching them.
- **Among themselves:** a liking or a grudge for each other, from their peoples, faiths and natures, and from what they
  have been through. Seen in what they say at the fire.
- **Mood** in five steps (content, steady, uneasy, sour, leaving), with its reasons told plainly in the party's window.

## Leaving (Proposed)

- **A contract ends** at the next town after its day, with a week's warning and an offer to stay on. It is kept
  open until then, in the wild or below ground.
- **Sour,** they say so first, and what would mend it. Unmended for some days, they give notice, and go at the **first safe
  place**: a settlement at peace, or a road by day within a few hours of one. Until then they hold to the party.
- **Never in danger:** not in a fight, below ground, in the wild by night, in a blizzard, on the water, nor while the
  wanderer lies helpless.
- **What breaks that:** the wanderer turning on them or their kin, or betraying the party to its death. Then they fight, or run.
- **They remain in the world:** they go home, or back to the hall, and can be met again, thanked, hired or answered to.

## On the road (Proposed)

- **The travel map** goes at the slowest one's pace. The best of each skill serves all: the tracker's eyes against an
  ambush, the forager's for food, the boatman's at the pole. Watches are shared, so all sleep better.
- **Fares, beds, tolls and crossings** are by the head, with the escort's code for it.
- **Towns:** they go about with the wanderer, or are told to take their ease until called for. A large armed company is
  watched at the gate, and is no help in a delicate talk; one good speaker among them is.
- **Work:** at the wanderer's side they share it (building, hauling a log, digging, harvesting), by the rule the
  homestead's hands have now.
- **Left behind:** told to wait at a camp or a homestead, they keep it for as long as they have food and patience.

## The party's window (Proposed)

A window (P from the orders, `Shift+O`; or a click on their health at the side of the map): each companion with their portrait, health, mood and why, order, contract and what is owed. For
each, their sheet and belongings (to give, take back and tell them what to wear), talk, orders, pay and dismissal. Their
health shows in short at the side of the map.

## Stages (Proposed)

Each to be built, tested and played before the next.

| Stage | What | Size |
|---|---|---|
| **P1** | **Company.** The party kept and saved; following and waiting for several; hiring guards and porters at the halls, friends and kin asked; pay, contract and dismissal; the travel map, fares and beds; the party's window, first form. The escort's and the hands' following made one with it. | L |
| **P2** | **Fighting together.** Foes choose whom to go for (people and beasts); companions fight with what they carry, bows among them; the orders; falling back, tending the fallen, death; arrows and blows that go astray, for everyone; robbers weigh the party's strength. | XL |
| **P3** | **Keep and gear.** Food, camp and inn for all; belongings shared, gear lent and given; carrying; wounds and sickness by the day; skills used for the party; shared watches and work. | L |
| **P4** | **Minds of their own.** Mood and its reasons; what each cares about; likings and grudges; talk at the fire; notice, leaving in a safe place, and those who come back. | L |
| **P5** | **The rarer sort.** Healers, scouts, hedge mages and guides; those with a cause or a debt; quests of a companion's own; the wanderer fallen, what becomes of the party, and waking raised at a temple. | L |

Then W6b, the deck ([water.md](water.md)), whose crew are companions with a post.

## Stage P1, as built (22 December 2026)

`rules/party.ts`, `game/party/party.ts` (`session.company`), `game/party/following.ts`, `screens/party.ts`; `scripts/party-test.ts`.
Numbers to tune in play.

- **For hire:** two to five a week at an adventurers' or a warriors' hall, one to three porters at a market, up to two at an inn
  ("Ask who is looking for work"). Porters (10 copper a day, 25 kg of the wanderer's load), spears for hire (18; spear,
  shield, padded coat) and sellswords (28 to 42 by skill; sword, shield, mail and helm), at the town's price of labour.
- **Terms:** for 7 or 28 days, three days paid in hand. A wage; half a wage and a share; or a share alone, which only a
  sellsword will chance. Shares are reckoned each week, of what the company has gained since the last time, wages paid
  (from P2: in coin and in goods).
- **Asked in talk:** kin at a regard of 20, others at 40, of 16 to 60 years, with no shop or post to keep. They come for their
  keep, and stay until sent home.
- **How many:** the world's option (five; none to eight, at the start or on the keys screen), and Leadership: one, and one more
  for each 15 points, with one over that allowed (what it costs comes with P4). Leadership is learnt slowly by leading.
- **They follow** on the map, up stairs and onto the road, and are kept as they are (wounds and gear) on the map or off
  it. Told to wait, they do for five days. One escorted and a homestead's hands follow by the same code.
- **Set on,** the wanderer has them at their side: those within 14 tiles go at the attacker, person or beast. Not against the
  watch, nor for a fight the wanderer began. (Foes went only for the wanderer until P2.)
- **Pay** comes from the purse by the week. Three days late they grumble, seven days late they give notice, until paid.
- **Leaving** is only ever in a settlement, with no one in pursuit and not below ground, whether by notice, by the contract's end
  or by the wanderer's word. A hired one does not yet go back to the hall (P4).
- **By the head:** beds at an inn (six in ten of a room's price each) and fares by water.
- **The window** (`Shift+O`, or a click on their health at the side of the map): health, terms, what is owed, what they
  think, and what can be asked of them.
- **Not yet:** guides, healers and scouts (P3, P5); food, and gear lent (P3).

## Stage P2, as built (22 December 2026)

`rules/threat.ts`, `game/combat/threats.ts` (`session.threats`), `game/party/party-fight.ts` (`session.company.fight`), `game/combat/mishaps.ts`
(`session.mishaps`); `scripts/company-fight-test.ts`. Numbers to tune in play.

- **Whom to go for** is a trait of everyone in a fight, not of the party's foes alone (the user, 22 December): robbers, the
  watch, townsfolk and beasts. Each weighs those hostile to them, every three seconds, and at once when struck by another:
  the nearest, whoever struck them last, whoever is at them; a robber leans to the purse, a hunting beast to the
  weak; the fallen come last. Hostile are the one they fight, whoever is at them or at one of their side, and, to those out to
  kill or rob, anyone of the other side standing by. The watch leave the one they came for only for one who sets on
  them, and then go back to it. Brawls and bouts are between two.
- **Orders** (`Shift+O`, then F, H, A, D, B or S; 1 to 8 first for one of them; or a right-click on a foe): Follow, Hold, Attack,
  Defend, Fall back, Stand down. A second's time and a shout, or a sign when sneaking. In a fight, how soon they are heeded
  goes by Leadership, regard, wounds and chance. (Quiet waits for P3, with sneaking together.)
- **They will not** fight the watch, nor for a quarrel the wanderer began, nor be set on one who has done nothing.
- **Courage gone,** they fall back and say so, for a minute; none kneels to a foe or runs off. Against three times their
  strength they keep close about the wanderer.
- **Down is not dead:** the fight over, whoever is free binds the worst bleeding, the wanderer's too; the wanderer can tend them (a
  right-click, or walking into one who is down); and they get up when they come round.
- **Bows:** archers for hire (22 copper), and the robbers and hunters who carried bows already now use them, from two tiles off,
  never with one of their own in the way; a robber only once the purse has been asked for.
- **Harm astray,** for everyone: a blow that misses may land on another beside both (3 to 12 in 100, by skill); an arrow may strike
  whoever is in its way, in the press about its mark, or beyond it. The wanderer is warned of one in the way, and can loose
  all the same. One of the company struck by mischance lets it pass and thinks the less of the wanderer, but not four times in an
  hour; struck on purpose, they are no companion any more.
- **What people wear** now turns the blows of other people too, not the wanderer's alone.
- **Robbers weigh the company:** a band too weak for it lets it by, and ambushes on the road are fewer.
- **In narrow places** the wanderer changes places with one of their own by walking into them.
- **Shares count what is found** (the user, 22 December): coin, and goods carried by the wanderer and the pack beasts at half
  their worth, about what a trader gives. Paid from the purse as far as it goes; the rest is owed, and grows late after a week. Any debt can
  be paid in goods from the window; more than is owed is a gift, and remembered as one.

## Stage P3, as built (22 December 2026)

`rules/party-keep.ts`, `game/party/party-keep.ts` (`session.company.keep`), `game/party/party-gear.ts` (`session.company.gear`);
`scripts/company-keep-test.ts`. Numbers to tune in play.

- **Food:** each carries three days' of their own, and looks after themselves in a settlement (a friend or kin at the wanderer's
  cost, 4 copper a day). On the road, their own gone, they eat of the wanderer's, carried or on the pack beasts: what is
  ready to eat first, the cheapest first, and never the last day's. A tick in the window (`Shift+O`) shares it or not, and
  says how many days it would keep all. One who knows Survival finds some for all, by the season. A day short, they are hungry and
  say so; three, famished: worse in a fight, and they give notice until fed. A camp's supper and a meal at an inn feed all.
- **What they know:** each sort for hire and each trade has its skills besides arms, shown in the window and when hiring. One
  beside the wanderer who knows the work adds to the wanderer's own check (up to 25, by how much the better they are), named among
  its reasons; and tracks are read with the best eyes among them. **Guides** are for hire (16 copper: Survival, Tracking, Climbing).
- **Nursing:** whoever knows Medicine best cleans, binds and splints a wound an hour, the wanderer's too, and brings the sick through
  sooner. One who catches what goes about has it for its course, and is the weaker for it, as any of the people now are.
- **Watches** are shared at night: with two or more, what comes is always met awake, and with one, more often than not; and the wanderer
  sleeps the better.
- **Work** is shared by those beside the wanderer: digging, felling and mining, and a camp's firewood and foraging, a third faster for
  each, up to four (building, farming and hauling shared it already).
- **The road** goes at the slowest one's pace, when one is badly hurt.
- **Gear:** the window lends arms, armour, clothes and arrows. They take up what is better than their own; what is not, they would
  sooner not, but can be asked to, and will unless they think ill of the wanderer. Their own is put by, and put on again after. What is lent
  can be taken back, or given for good, which is remembered by its worth; and it comes back when they part. It stays the
  wanderer's in the reckoning of shares.
- **Quiet** (Q), taken up by itself when the wanderer sneaks: they go softly, and strike no blow till one is struck. The wanderer
  hides the worse for each of them, and for mail; and not at all with one beside them who goes loudly.
- **Guard another:** Defend can be given for one of the company or one escorted (a right-click on them).
- **Not yet:** healers, scouts and hedge mages for hire (P5); their thirst, and cold at night, reckoned apart.

## Stage P4, as built (22 December 2026)

`rules/party-mind.ts` (the cares, the bounds, the words), `game/party/party-mind.ts` (`session.company.mind`);
`scripts/company-mind-test.ts`. Numbers to tune in play.

- **Mood** in five steps (content, steady, uneasy, sour, leaving): what they think of the wanderer, and what weighs on them now (hunger,
  wounds, sickness, late pay, grief, a quarrel, those they like and cannot abide, and more of them than can be led well). The window
  gives the five weightiest reasons; "How is it with you?" in talk gives them in their own words.
- **What each cares for** (since 1 January 2027 by their values: [values.md](values.md))**:** two or three of eleven things (mercy, the law, a name, coin, the gods, the wild, a full pot, learning, good
  work, plain dealing, good company), by their nature and trade. What the wanderer does before them is felt and remembered: alms, a
  prisoner spared or killed, theft and murder, prayer and heresy, sorcery, trees felled, a cold camp, a fight won. Learnt
  by how they take it, by asking ("What matters to you?"), and at the fire. Those for hire now each have a nature.
- **Among themselves** each pair has a liking or a grudge, from their natures, peoples and faiths, which grows by the road, by fights
  come through, by the fire, and by blows gone astray. Bad blood breaks out in quarrels, which sour both; the wanderer can settle one (Leadership).
- **The fire:** two things said or seen as the company settles for the night, and an hour given to them at a camp ("Sit with your company"),
  which mends more. Tales by trade, a care confided, a friend's kindness, a grudge, a cup set by for the dead.
- **Soured** for a day, they say what is wrong and what would mend it; for four, they give notice, and go at the next settlement and never
  before. Mended, they think better of it; or they can be talked round (Persuasion or Leadership), which holds only while things improve.
- **Over the number** the wanderer can lead well: a cost to every mood, and orders heeded slower.
- **Death:** friends grieve for some weeks, and nearly all remember who led them there. The fallen are kept in the window.
- **Those who part** are still in the world. The hired go back to where they were hired, as they were (their gear, their wounds, what they
  think), and can be found at the halls there and hired again: for less after a good road, not at all after a bad one. Word comes of one who
  thinks well of the wanderer, on coming to their town. Friends and kin go home.
- **Not yet:** a friend standing by the wanderer against the law; word taken to the kin of the dead; quests of their own (P5).

## Stage P5, as built (22 December 2026)

- **The wanderer fallen** (`rules/fate.ts`, `game/party/party-fate.ts`). With any of the company by and on their feet, a death is not told at once.
  What becomes of them is played through unseen, by the strength of those set on them and their own: they hold the field, get away with the
  body (one may stay to hold the way), or are beaten. Some die, some are hurt, and those who care little for the wanderer run.
  - If they come through, they carry the wanderer to the nearest temple in a town within 180 km, 24 km a day. The priests can do nothing after ten
    days. The wanderer wakes there weak, tended and in low spirits.
  - **The cost:** the temple's fee (3000 copper) from the purse, then from what is loose in the packs, sold at half its worth; what is still wanting is
    forgiven. If they had to run, about a third of what was loose in hand and pack is left where the wanderer fell, and can be gone back for.
  - **The thread wears thin:** the first time is sure; then 85, 65, 40, 20 and 10 in 100.
  - Not for one the law put to death, nor in prison, nor with a caravan, nor where nothing is left of the body. A second body grown (Clone) comes first.
  - **At sea** (W6b) there is nowhere to run: the company and the crew hold the deck or the ship is lost; if they hold it, the wanderer is carried
    on from the port she was bound for.
  - If they do not come through, or there is no temple near enough, that is the end, and the last page says what became of them.
- **Healers, scouts, hedge mages:** one at most in a week at an adventurers' hall (every other week), a warriors' hall (a healer or a scout, one week in four)
  or an inn (one in eight); healers at temples too (three in ten). 35 to 45 copper a day.
  - A **healer** binds wounds while the fight goes on, better than others do, and nurses the sick; keeps away from blades.
  - A **scout** has Lockpicking and Trapping to lend, their own picks, and the softest foot of the company; a short bow.
  - A **hedge mage** casts from behind the others: a dart of fire, or a word that holds a foe beside the wanderer; every eight seconds, and one in
    twenty-five goes wrong on whoever is nearest. Those who care for plain dealing like them the less for it.
- **A debt:** one the wanderer raised, tended, spared, woke from stone or saved on the road may be asked for two weeks of their company, unpaid, though no
  friend. **A cause:** one whose quest is in hand may come to see it done. Either, if they have grown fond of the wanderer by the end, stays as a friend.
- **A wish:** after five days together, one who thinks well of the wanderer lets it show that there is something they would ask. Asked, they tell it, and it is a
  quest like any other (`game/quests/tpl-company.ts`): to see a town again, a dead friend's letter, a ring dropped in a ruin, a reckoning with the beasts that took a
  brother, the monster that took a captain. Done, they are sworn to the wanderer: no more wages, and slow to sour. A word given and broken
  is not forgotten.
- **Friends and family** let go walk home too (asked for in play, 22 December 2026): 28 km a day, a day's rest first, or no time at all if they live
  hard by. Their town is without them till they arrive, and they come home as they left, wounds and belongings. They do not settle elsewhere.

## From play (22 December 2026)

- **A companion flickered** at each step the wanderer took: the map slides under the wanderer for the time of a step, and everyone else
  was drawn at once on their new tile. People and beasts are now shown walking there by the same clock (`game/draw/glide.ts`).
- **The road home:** one let go goes back on foot, 28 km a day with a day's rest first, and cannot be hired there until they arrive. More than some 70 km
  off, they may look for work nearer by instead, the likelier the farther (three in four at most, a little more for one fond of the wanderer): where they
  parted, if it has a hall, an inn or a market for them, else at the nearest town within 60 km that has one. They say which, and the window tells where
  they are bound and how many days they have yet to go.
- **Found again at the same place:** one hired goes back to the hall, inn or market where they were hired, and is there three weeks in five
  (four in five for one who thinks well of the wanderer); else away at other work. The window says which.
- **One's own people** (companions, hands hired, those escorted) come last, and apart, in the lists of whom to strike, shoot and
  cast at; Tab passes over them; and striking or shooting one asks first whether it is meant.
