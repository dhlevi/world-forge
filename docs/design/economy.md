# Economy

Goods, prices, trade and money: how the world's markets work and how the player takes part. Part
of the design vision ([vision.md](vision.md)). Each part is marked **Decided** (the user's design)
or **Proposed** (a suggestion to agree or change). **The proposals below for markets, goods, the
market's condition, trade routes, money, the player's part and simulation have been adopted**
(decided as a whole, details to refine when built), except where marked open.

## Principles

**Decided.**

- The economy can be fairly complex.
- **Prices follow local supply and demand,** shaped by regional trade and events: a city that
  grows much grain has cheap, plentiful grain, and cheaper things made from it.
- **Politics shapes trade,** as the generator sets it out (realms, relations, wars).
- **War** brings, among its other troubles, less farming, so grain grows scarce and dear, while
  demand for iron and weapons booms.
- **Other events** (plague and the like) can shift the economy sharply.
- **A region's basic economy is what it produces.**
- **Trade routes and politics are dynamic:** regions try to balance their needs, all of them
  securing a steady supply of basic goods first and reaching for finer goods as they prosper.
- **A simplifying measure** such as a region's devastation or economic strength may be needed in
  place of a pure supply-and-demand simulation.
- **Currencies differ** between nations and regions, with exchange between them; coins follow
  the classic copper, silver, gold and platinum, under each culture's own names.

## What the generator already gives

The generator already works out each realm's economy (`lore/economy.ts`, `lore/world.ts`):

| Already made | Holds |
|---|---|
| Goods | About 35, each a **staple**, **material** or **luxury**: grain, rice, maize, cattle, salt fish, salt, timber, wool, horses, furs, iron, building stone, marble, wine, olive oil, spices, sugar, cotton, dates, incense, ivory, tea, silk, pearls, amber, whale oil, honey and wax, dyes, cacao, silver, gold, copper, tin, gemstones, cloth, tools and arms |
| Production | What each realm grows, mines and makes, from its biomes, climate, coast and uplands, scaled by its people and its culture's crafts; metals in its mountains |
| Exports and imports | Goods it makes far more of than the world does, and staples and luxuries it lacks |
| Trade partners | Realms whose exports meet its imports, nearer and by sea counting more, allies more, rivals less, enemies at war not at all |
| Coin and revenue | Each culture's coin name (crowns, dinars, ingots, leaves...) and the ruler's yearly revenue |
| Wealth | Each realm's wealth per head and rank; each town's prosperity (`people/town.ts`) |
| Wars and relations | Alliances, rivalries, leagues and wars between realms |
| Roads | The road and track network between settlements, and the sea |

## Markets

**Proposed.** Each settlement is a **market** with, for each good it deals in:

- **Stock** on hand and a **target** (what the place wants to have, from its people and trades);
- **Supply** coming in: its own hinterland's production (the realm's production shared out by
  land and people), and what traders bring;
- **Demand** going out: what its people eat, burn and wear, what its crafts use up, and what
  traders carry away;
- **A price:** the good's base value times how short or long the stock is against the target
  (dear when scarce, cheap when plentiful, within limits), adjusted for the market's condition
  (below) and the local coin.

Villages deal in a few staples and what they grow; towns in more; cities in nearly everything.

## Goods: from staples to finer things

**Decided:** chains of made goods follow crafting (grain to flour to bread), and can be fairly
rich without being needlessly deep.

**Proposed: two or three steps at most,** each step a craft and a place that does it:

| Raw | Made | Finished |
|---|---|---|
| Grain | Flour (a mill) | Bread (a baker); ale (a brewer) |
| Grapes, barley, honey | | Wine, beer, mead |
| Cattle, sheep, pigs | Meat, hides, wool, tallow | Salted and smoked meat; leather; candles |
| Hides | Leather (a tanner) | Shoes, belts, saddles, armour |
| Wool, flax, cotton | Yarn, cloth (a weaver) | Clothes (a tailor) |
| Iron ore | Iron (a smelter) | Tools, nails, arms, armour (smiths) |
| Timber | Planks (a sawmill) | Furniture, carts, barrels, ships |
| Herbs | Dried herbs | Remedies, tinctures (herbalism, alchemy) |
| Clay, stone | Bricks, cut stone | Buildings |

Raw goods are the generator's goods; made and finished goods are what the crafting skills make
([skills.md](skills.md#crafting)), so the player's own work fits the same chains.


- **Needs first:** every market tries to keep staples (grain or its local equivalent, salt,
  fuel, cloth, tools) in stock before anything else, as the generator's realms already import
  their missing staples first.
- **Made goods** come from raw ones by trades: grain to flour to bread and ale; hides to leather;
  wool and flax to cloth to clothes; iron to tools, nails and arms; timber to carts and barrels.
  These are the crafting skills' recipes ([skills.md](skills.md)), so what the player makes enters
  the same markets.
- **Finer goods** follow prosperity: as a market's staples are secure and its condition good, its
  demand for luxuries, fine clothes, books and spices rises; in hard times it falls away.

## The world's events

**Decided:** the world at the start is fixed by the seed, as the generator makes it; from then
on it changes through the simulation: new wars, alliances, plagues and so on arise as the game
goes on.

**Proposed:** the simulation draws on what the generator already knows (relations, claims,
rivalries, a realm's wealth and hunger, sanitation, the weather) to decide what happens next, so
events have causes the player can see coming in rumours: a long rivalry turns to war, a bad
harvest after a hard winter turns to famine, a filthy port takes a plague from a ship. Events are
drawn from the world's seed with the simulation's state, so a game is reproducible until the
player acts.

## The market's condition

The simplifying measure: each market (and region) has a **condition** from 0 to 100, built from
the generator's prosperity, that moves with events and recovers slowly. It scales production,
demand for finer goods and how much money is about, without simulating every cause in detail.

**Events change it, and push particular goods:**

| Event | Condition | Supply | Demand |
|---|---|---|---|
| War in the region | Falls | Food falls (fields untended, men taken); trade cut on hostile routes | Iron, arms, horses, food for armies rise |
| Siege | Collapses in the city | Nothing comes in | Everything that keeps people alive |
| Plague | Falls | Labour short: everything made falls | Medicine and herbs rise; luxuries fall; later, wages rise |
| Famine, drought, a bad harvest (from the weather) | Falls | Food falls | Food rises; people leave |
| Banditry on the roads, piracy | Slips | Trade on those routes falls | |
| A good harvest, peace, a new trade route | Rises | | Finer goods rise |
| A Big Bad (a dragon, a necromancer, [quests.md](quests.md#the-big-bad)) | Falls where it strikes | Routes close | Arms, guards and remedies rise |

## Trade routes

- **Traders are flows, not people,** away from the player: goods move between markets along
  roads, rivers and sea lanes when the price difference beats the cost of carrying them (distance,
  terrain, tolls, risk). Near the player they become real caravans and ships to meet, rob, guard or
  join.
- **Politics sets the costs:** routes across a realm at war are closed; allies and leagues charge
  low tolls; rivals high ones; embargoes stop a good outright. The generator's trade partners are
  the starting routes, and they change as relations do.
- **Regions balance their needs:** a market short of a staple raises its price until traders
  come; a realm cut off from its grain turns to dearer suppliers, or goes hungry.
- **The player moves prices:** selling a cart of grain in one town lowers the price there; buying
  up all the salt raises it. Trading as a way of life ([vision.md](vision.md#freedom-ways-to-live))
  is buying where something is cheap and carrying it to where it is dear, at the risk of the road.

## Money

**Decided:** currencies differ between nations and regions, with exchange; coins are loosely
copper, silver, gold and platinum, named by culture.

**Proposed.**

- **Decided: poor realms mint only copper and silver;** gold and platinum in their markets are
  foreign coin. **Proposed:** "poor" by the generator's wealth ranking of realms
  (`lore/world.ts`).
- **Each realm mints its own coin** in up to four metals, named in its culture's way (the
  generator's coin names: crowns, dinars, ingots, leaves, and so on, with lesser coins named to
  match). Platinum is rare and mostly for great trade.
- **How coins relate** (**decided: 10 to 1**, after weighing the user's suggestion of 5 to 1):

  | Ratio | A copper : silver : gold : platinum | For |
  |---|---|---|
  | 5 to 1 | 1 : 5 : 25 : 125 | Simple sums; but a house costing thousands of copper needs dozens of platinum, and small prices crowd into coppers |
  | 10 to 1 | 1 : 10 : 100 : 1000 | Easy sums with room from a loaf (a copper or two) to a manor (some platinum) |
  | By culture | e.g. 12 pence to the shilling, 20 shillings to the pound | Period flavour, at the cost of harder sums |

  **Decided:** a **10 to 1 baseline** for every realm, so prices read easily; a few cultures may
  name an odd ratio for flavour (shown converted), and the game always shows a price in the coins
  the player carries. Depth comes from each realm's coins being worth their metal, exchange fees
  and debasement (below), not from the ratios.
- **Coin is worth its metal:** within a realm prices are in its own coin; abroad, coins are taken
  at a discount by weight, or changed at a **money changer** in a town (for a fee).
- **Debasement:** a realm at war or short of silver thins its coin, and its exchange value falls.
- **Barter** where coin is scarce: villages, the New World, the wilds.
- **What things cost** keeps to a sense of the period: a day's labour, a loaf, a night at an inn, a
  horse, a sword, a house, each in the coin of the realm.

## The player in the economy

- **Buying and selling** with traders who have limited coin and stock and their own needs;
  **haggling** by Trading and Persuasion; what a thing is worth judged by Trading (in hardcore
  realism the price of a thing is known, its fair value only as well as the skill allows).
- **Earning:** wages for work (a harvest, a shift at the docks, a season with a company), fees
  for skills (healing, performing, scribing), rewards, and later rents and profits.
- **Spending:** food, lodging, tolls, taxes, repairs, tools, animals, property.
- **Owning:** a stall, a shop or a workshop (management), which buys, makes and sells in the same
  markets.

## Simulation and saving

- **Detail where it matters:** markets near the player tick daily; the rest in coarse steps
  (weekly), as in the navigation design's summary of the rest of the world
  ([navigation.md](navigation.md#the-rest-of-the-world)).
- **The baseline comes from the seed:** each market's production, target stocks and starting
  prices come from the generated world, and so do the world's own events as it goes on (wars,
  plagues, harvests, from the seed and the date).
- **A save keeps only what has moved:** markets the player has dealt in, and the changes their
  deeds have caused, laid over that baseline, like the map's changes.

## The stages (decided 4 December 2026)

The economy is built in six stages, each tried in play before the next:

1. **E1. Markets and prices.** Every town and city a market; prices by what the land about makes
   and by stock; items priced by the goods they are made of; buying and selling moving a market.
2. **E2. Trading goods.** Goods by the sack, bolt, bar and cask, bought and sold at a market's trade
   stall; **decided:** a pack mule and a handcart to carry them (80 to 200 kg), which follow the
   wanderer on the local and travel maps and can be stolen. Riding stays deferred.
3. **E3. Trade flows.** Goods carried between markets along roads, rivers and sea lanes where the
   difference in price pays for the carrying, with tolls and closures by relations and war; the
   caravans met on the road carrying real cargo.
4. **E4. Events.** **Decided, all four:** harvests from the weather; the plague and the other
   outbreaks from the epidemics (game/sickness/epidemics.ts); banditry on the roads; and new wars and peace
   between the realms of the land, from their rivalries, claims and wealth, told in rumours.
5. **E5. Money.** **Decided:** the realms' own coins in the purse, not one value under local
   names: foreign coin taken at a discount, money changers for a fee, debasement in war, barter in
   the villages. Saves are carried over.
6. **E6. Earning.** Wages for day work and fees for skills.

## E1: Markets and prices, as built (4 December 2026)

- **The goods** (`apps/game/src/actors/data/goods.ts`) are the generator's 36, each reckoned by weight:
  a base price a kilogram in copper (grain 0.3, iron 2, silk 120, gold 10,000), how much a head of
  the people use a day the world over, and how many days' use a market likes to keep (staples 30,
  materials 45, luxuries 60).
- **The markets as the seed makes them** (`worker/markets.ts`, `marketGraph`): every town and city
  of the land, some 8,700 in a world, made in a quarter of a second. Each has its realm, its
  condition (its prosperity, 0 to 100, its realm's wars and seat counted: core people/town.ts) and,
  for each good it deals in, its price before trade as a share of the usual. That price follows how
  plentiful the good is there against the world, a head of its people: `(plenty)^-0.45`, from 0.45 to
  2.8 times. Until the flows of E3, what a market can get is half its own barony's output (core
  lore/economy.ts, `production`, its metals those its realm mines), three tenths its realm's and a
  fifth the world's. A town deals in all but the luxuries hardly to be had there (silver and gold it
  always has); a city, or a town of 8,000 or more, in everything. In the default world grain runs
  from 0.85 to 2 times the usual between the plentiful and the wanting tenth of the markets, and
  salt fish costs half as much on the coast as inland.
- **Villages** are laid on the local map, not by the world. A village's market is made in play from
  the nearest town's (within some 50 km): its staples, salt, timber, cloth and tools, and what the
  country makes plenty of, at that town's prices, for 300 people (`game/economy/markets.ts`, `villageOf`).
- **In play** (`game/economy/markets.ts`, `Markets`): each market's stock of each good is kept as a share
  of its target (so many days of its people's use). A good's price there is its price before trade
  times `(stock)^-0.7`, from half to two and a half times. Day by day a stock goes a twentieth of the
  way back to its target, so a market drained or glutted is itself again in a few months. Only the
  markets that have moved are kept, and only they are saved (`people.markets`).
- **Items** are priced by what they are made of (`itemGood`): bread by the staple food (the
  cheapest of grain, rice, maize and dates there), meat and cheese by cattle, fish by salt fish, a
  sword or a tool by tools and arms, clothes by cloth, boots and packs by cattle (their hides), a fur
  cloak by furs, rings by silver, firewood by timber; a book or a remedy by the work alone. A thing's
  price is its worth times its good's share times the good's price there, and the rest times the
  work's price there (0.85 to 1.15 by the condition). Some three in four of the things for sale are
  made of a good.
- **The shops** (`screens/shop.ts`) price by the market, on top of the day's haggling and a city of
  the deep's mistrust. What is bought takes the good in it from the market's stock (its weight
  times the good's share), and what is sold adds to it, so a hunter selling a cartload of meat in a
  village brings its price down. A thing of a good the market does not deal in is not sold there,
  and fetches 0.6 of its worth. The shop says what is cheap and dear in the market, and a new tab,
  **The market**, lists every good dealt in there, how it stands against the usual, and whether
  there is little to be had or a glut. The cities of the deep keep their own prices for now.

## E2: Trading goods, as built (4 December 2026)

- **Trade goods** (`actors/data/goods.ts`, `TRADE_UNITS`): an item for every good but horses, by
  its trader's unit: a sack of grain (40 kg, 12 copper at the usual price), a barrel of salt fish, a
  bundle of planks, a bar of iron (10 kg), a cask of wine, a bolt of cloth, a bag of spices (1 kg),
  a bolt of silk, a small bar of gold (0.2 kg, 2,000 copper), a pouch of gemstones, and the rest. A
  unit is worth its weight times its good's base price, and is all of its good, so its price follows
  the market wholly. They stack to twenty; the heavy ones take both hands.
- **The trade stall.** A town's market sells every good it deals in, by the unit, as much as it can
  spare (half its stock, at most thirty units), at the market's price on top of the day's haggling;
  the price and what is left move as one buys, and as one sells. A market buys trade goods near
  their price there (0.73 to 0.88 of it by the haggling, against a third to a half for things used; see the fixes below),
  so a good carried from where it is cheap to where it is dear pays.
- **The pack mule and the handcart** (`game/economy/train.ts`): bought at the stables or the market (320
  and 70 copper), they join the wanderer's train. A mule carries 100 kg and 160 litres, a handcart
  200 kg and 300 litres, and what they carry weighs nothing on the wanderer. Led, a beast follows a
  step behind on the local map, each in the steps of the one before; where the wanderer goes that it
  cannot (a climb, a leap, a swim, a stair or ladder), it waits where it is, tied, and says so. On the
  road it goes with the party, and it comes off the road beside the wanderer. A handcart pushed slows
  the wanderer a quarter on foot and a tenth on the road. Beside the wanderer, a beast's load shows in
  the inventory as a place to put things (**Load onto the mule**), with a button to lead it on or leave
  it tied; looking at it says whose it is and what it carries. At a market, what the beasts near by
  carry can be sold from where they stand, and what the wanderer buys and cannot carry goes onto
  them.
- **Theft.** A beast left tied, out of the wanderer's sight for more than two hours, may be stolen
  with all it carries: one chance in a hundred an hour in a town, three in a thousand in the wild,
  twice that at night. Coming back within a few steps of where it was, the wanderer finds it gone.
- **Prices elsewhere.** The prices of every market whose stalls the wanderer looks over are kept in
  mind (the last 80). Folk talk of prices in the towns about (within some 250 km): a good much dearer
  or cheaper in a town near than here, with how far and which way; a merchant, trader, carter or
  innkeeper knows three such things, others one (`Markets.news`). What is told is kept as heard. The
  market's tab of the shop now reckons where its goods are known to fetch much more, or cost much
  less ("Salt fetches 140% more in Varn, 36 km east (heard today)"), so the wanderer can plan a run.
- **Saved:** the train, its loads, the beasts stolen and not yet found gone (`people.train`), and the
  prices known (`people.markets.known`).
- **Not yet:** a beast does not eat, tire or fall to wolves; one cannot sell a mule back, nor stable
  it in a town to keep it safe; the cities of the deep have no trade stall yet.

## E3: Trade flows, as built (7 December 2026)

- **The ways** (`worker/markets.ts`, `tradeWays`): the roads between towns, km along the road (a
  minor road counted a quarter longer, a track 1.7 times), and sea lanes between ports, each to its
  four nearest within 700 km (a quarter longer than straight). In the default world some 11,400
  ways, 570 of them by sea; nearly every market has its ways. Each way has its toll by the relation
  of the realms at its ends: none within a realm, 2% in a league, 3% between allies, 5% friendly, 7%
  neutral, 10% in a truce, 15% between rivals; between realms at war it is shut.
- **The carrying** (`actors/data/goods.ts`, `wayCost`): a kilogram costs 0.001 copper a km to carry
  overland and 0.0002 by sea. What a way adds to a good's price is the carrying over its base price,
  and the toll: a hundred km of road adds a third to grain's price, and nothing to speak of to
  spices'.
- **The world's trade's reach.** What a market can get of a good is, beside its own country's and
  its realm's, what the world's trade brings: at least a fifth, and nearly all for a good light and
  dear enough to be carried the world over. Spices, silver and silk cost much the same everywhere;
  grain still runs from 0.86 to 1.8 times the usual between the plentiful and the wanting tenth of the
  markets, and salt fish costs 0.76 on the coast against 1.25 inland. (E1's split of a half, three
  tenths and a fifth is replaced by this.) A town deals in a luxury its own country makes, and in the
  rest if it has 5,000 people or more.
- **The prices trade settles at** (`settle`): round after round, wherever a good costs more in one
  market than in its neighbour by more than the carrying and the tolls, traders carry it, and the two
  prices come together, the smaller market's the more. After sixty rounds no way pays more than a few
  hundredths over its costs. The whole of it takes about half a second for a world, in the worker.
- **In play** (`game/economy/markets.ts`): a market moved off its balance (by the wanderer, and by the events
  of E4) trades with its neighbours day by day: where a good is dearer in one than the other by more
  than the costs, a share of it is carried across, so a glut or a want spreads to the country about
  and eases sooner (`carry`).
- **What the trade is** (`routes`, `tradeLines`): along each way, the goods whose difference in price
  meets the costs go from the cheap market to the dear. The market's tab of the shop says what comes
  in from where and what goes out ("Grain comes in from Holt (by road, 107 km).").
- **Caravans with real cargo.** A merchant's caravan met on the road carries the trade of the
  busiest way of the nearest market (a way drawn by how much it earns its carriers): at most three
  goods going that way, four to twenty units of each, from one town to the other. It is told so ("a
  laden wagon, bound from Holt to Varn with salt and timber"), and its merchant sells its load at a
  tenth over the price where it came from, so buying from a caravan and carrying on to where it was
  bound pays. What is bought from it is gone from its load, and the load is kept in a save with the
  event.
- **Not yet:** rivers as ways of their own (a river town's road is its way); the tolls move with the
  realms' relations only from E4, when wars begin and end in play.

## E4: Events, as built (7 December 2026)

The realms of the land in play (`game/economy/realms.ts`), from the seed's (`worker/realms.ts`: each
independent realm, its seat and the climate there, its neighbours, its relations and claims, and the
wars going on at the start).

- **Wars and peace.** Month by month, two realms that border each other may go to war: rivals one
  chance in a hundred a month, neutrals one in 1,500, a truce one in 3,000, the friendly one in 6,000,
  allies never; twice as likely with a claim between them, a third as likely for a realm already at
  war. The claimant, or else the richer, attacks; each ally of the defender joins it one time in two.
  A war lasts six months at the least, then ends with a chance of a twentieth a month, rising as it
  goes on, in a truce; a truce is plain neutrality after five years. In the default world (327
  realms) some eleven wars begin a year and as many end, with at most twenty or so at once.
- **Harvests from the weather.** Each realm's harvest is reckoned from the weather at its seat (core
  weather/weather.ts): the rain and warmth of the five months before harvest (late August in the
  north, early March in the south) against the same months a year before and after. A summer much
  drier or wetter than usual, or a cold one, gives a poor harvest (down to 0.45 of a usual one); a
  kind one a good harvest (up to 1.25). It holds until the next harvest. In the default world about
  one realm-year in four or five is poor, one in twenty fails, and one in five is plentiful. Working
  out every realm's harvest takes about a third of a second, twice a year.
- **What they do to the markets** (`Markets.mods`):
  - a harvest moves the staples' prices (`harvest^-0.9`: a failed one makes grain half as dear again
    or more), olive oil and wine half as much, and the condition (down to -20 for a failed harvest);
  - a war makes tools and arms, iron and horses 30% dearer, food 12% (25% on a border with the
    enemy), and the luxuries 10% cheaper, less wanted; the condition falls by 10, or 20 on the border;
  - sickness in a town (game/sickness/epidemics.ts, `sickIn`) makes cloth and tools dearer as hands are short
    (up to half again), the luxuries less wanted, and the condition fall (up to 40 in a plague);
  - the toll on a way follows the realms' relation now, and a way between realms at war is shut;
  - bandits: each month a road's chance of bandits on it is 1.5%, twice where a town at either end is
    poor (condition under 35), three times where either realm is at war. A way with bandits costs 15%
    of a good's price more to carry along, and the robbers met on the road about it are two and a half
    times as likely (game/law/justice.ts, `roadside`).
- **The traders answer.** The markets the world's events move trade with their neighbours too, day
  by day (`carry`): grain goes into a hungry realm across its borders, where the ways are open. With
  a few thousand markets moved, a day of the world's markets takes some 50 ms; only the goods moved
  are saved (about 140 kB at the most moved).
- **Told.** A war begun or ended, and a harvest failed or plentiful, in the realm the wanderer is in
  are told as they happen; the news of the realms about (the wanderer's, those it borders, and any
  within 1,200 km) is talked of for four months, with the wars still going on, the harvests of the
  realms about, and the roads with bandits on them. The shop says what is moving its prices ("Prices
  here are moved by a failed harvest and the war on the border.").
- **Saved:** the relations changed, the wars in play and the news (`people.realms`). The harvests are
  worked out again from the weather.
- **Since:** wars change borders, and a town's law and coin go with it (armies.md, A1). **Not yet:** the
  quests' foes still follow the seed's wars, not those of play.

## E5: Money, as built (7 December 2026)

- **The realms' coin** (`game/economy/coinage.ts`): each independent realm of the land mints its own, named
  as the generator names it (crowns, dinars, iron teeth, leaves...), ten to one in every realm. A
  realm in the poorer two fifths by wealth mints only copper and silver, and its coin is told in those
  alone ("347 silver and 1 copper"). The cities of the deep have a coin of their own ("coin of the
  deep").
- **The purse** (`actors/items/inventory.ts`): the wanderer's coin is kept by the realm that minted
  it. What they earn is the coin of the realm they are in; what they had before a realm was known (a
  new character, an older save) becomes the coin of the first realm they are in. The folk about keep
  coin of no realm named, which goes at its face anywhere; coin taken from them becomes the coin of the
  place. `money()` is what the purse is worth here; `pay` spends the coin of the place first, then
  foreign coin for what it is taken at; `earn`, `lose` and `loseAll` take in and lose it. Every price,
  fee, fine and theft in the game is now paid this way.
- **Coin is worth its silver** (and, since 23 December 2026, how its realm fares: Coin carried, below). In its own realm a coin goes at its face. Abroad, a seller takes it at
  a tenth off, and for the silver in it against the coin of the place; a money changer at a town's
  market pays 96 in a hundred of its worth, a city's 97 (the shop's **Coin** tab lists the purse by
  coinage, with what each is worth to a seller and what the changer gives).
- **Debasement** (`game/economy/realms.ts`): a realm at war thins its coin by 0.6% of its silver a month, to
  no less than 0.6 of it, and makes it good again at peace at half that pace. It is told when its
  coin falls below nine parts in ten. At home its prices rise as `fineness^-0.8`; abroad its coin is
  taken for the silver it holds. The trade between markets reckons in silver, so a thinned coin moves
  no goods. The fineness of each realm's coin is saved.
- **Barter** where coin is scarce: a village, and the markets of the New World and of the tribes. A
  seller there has 30 copper and a tenth of a copper a head of the place to pay out in a day; past
  that, they pay in trade at their stall, which the wanderer spends there on the same day (the shop
  says so, and what is owed).
- **The open questions, settled:** no culture keeps an odd ratio of coins (ten to one everywhere);
  "poor" is the poorer two fifths of the realms by wealth.
- **Not yet:** the deep's coin is one for all its cities; a village's barter is in credit at the
  stall, not in goods chosen by the seller.

## Coin carried (23 December 2026, from play)

**Done** (backlog N45; `actors/items/coin.ts`, `actors/items/inventory.ts`, `game/economy/bank.ts`, `screens/bank.ts`; `scripts/coin-test.ts`).
The wanderer's money was a sum; it is now coins, each a thing of a metal and a mint.

- **Coins** are carried in stacks by metal and by the realm that struck them: copper (10 g), silver (5 g), gold (8 g) and platinum (10 g),
  worth 1, 10, 100 and 1000. Five hundred coppers are five kilograms; the same in gold, forty grams. A poor realm strikes no gold, so a fortune there is heavy.
- **Nothing changes by being carried.** Coin found is in the metals it was found in: a treasure's as its words say, a dead man's or a
  thief's takings with their coppers. Folk pay in silver and copper, and in gold for a sum of 500 copper and over.
- **Paying** counts out the smallest coin first, the place's own before foreign; the last coin may be too much, and change is given in silver and copper.
- **Where it goes:** a **money pouch** first (new; at the belt or in a pack; 5 kg, coin and stones only), then a pouch at the belt, then any bag, as much as
  each holds, and the rest tucked in the clothes. Coin earned is never turned away for its weight. It is moved, put down (some or all)
  and taken up in the inventory like anything else; what is left in a chest or on a mule is not in the purse.
- **A keyring** (new) takes keys of itself. New characters have both; a market sells them. A belt has a loop more than it had.
- **The money changer** at a town's or city's market (the shop's Coin tab) gives large coin for small for two in a hundred, breaks gold for nothing, and changes foreign coin as before.
- **Counting houses,** in the merchant towns, and at a table in the market of any other city: coin **left on account** and drawn at any
  other of them, in large coin or small; abroad for the silver in it, less two in a hundred. They change small coin for large for one in a hundred, and for nothing to those
  with an account; foreign coin for two in a hundred.
- **Gemstones** are worth more (240 copper for a common stone, was 150; uncut 40, was 25) and weigh less (2 g), and a jeweller or gem merchant deals in cut stones
  near their price, buying a little under what they sell for.
- The folk about keep their money as a sum, as before; it becomes coins when it changes hands. An older save's purse is counted out on loading, worth the same.
- **Each realm's coin has its own worth** (`Realms.worthOf`): the silver in it (thinned in war, as before) times how the realm stands: its wealth
  (12 in a hundred up for the richest, down for the poorest), its last harvest (down as much as 12, up as much as 5), war (8 down) and murrain (3 down).
  At home it goes at its face, and prices answer: a strong coin buys more there, a weak one less. Folk tell of a neighbour's coin that has gone far from one's own.
- **Sellers take foreign coin by how the realms stand:** an ally's at 95 in a hundred of its worth, a friend's 92, a neighbour's 85, a truce's 80, a rival's 75, an enemy's 50; a
  distant realm's, or in a village, a little less. A money changer gives 96 or 97, a counting house 98, for any. So it pays to change at the border, and an enemy's coin above all.
- **The changers' board** (the Coin tab, and at a counting house): what a hundred of each neighbour's coin is worth here, and why; and that coin sold, for the road.
- *Not yet:* a pickpocket takes from the whole purse, wherever it is carried; companions' money is theirs, uncounted; the deep has no counting houses.

## E6: Earning, as built (7 December 2026)

- **A day's work** (`game/economy/earning.ts`): the places of a town offer work, for half a day or a day:
  loading the ships at the docks (10 copper a day at the usual price of work), carrying for the
  stallholders (7) or writing letters (12, for one who can read and write) at the market, the
  bellows (6) or, for one who knows the anvil, the anvil (14) at a smithy, the foundry, the bakery
  (with a meal), the butcher, the tailor, the stables, the apothecary, the winepress, a store or
  pawnshop's counter, serving at an inn or a tavern (with a meal), a shift in the hospital's wards
  (13, with some medicine), the counting-house's ledgers (16), copying at a library or university,
  and sweeping a temple. The folk at their work about the country give a day's work at their trade
  when they have no greater work to ask ("Is there any work going?"): the harvest (10, with a meal;
  6 in the fields at other times), the nets, the woodpile, the carts, the building, the carpenter's
  bench, the mine, the tanning pits.
- **The pay** is the day's wage by the hours worked, by what work costs in the market there (its
  condition, and a thinned coin), and by how well it was done: a check of the job's skill (plain
  labour is easy to do well enough, skilled work harder), from 0.35 of the wage done very badly to
  1.3 done very well. The hours pass as work, and the check teaches the skill by the hours. Skilled
  work asks for some of its skill to be taken on at all, writing work for letters. Where coin is
  scarce (a village, the New World), half the pay is in bread. Once a day at each place, and for
  each person.
- **Fees for the skills:** playing for coin and telling tales (as before) now pay by what work fetches
  in the market there; writing letters, the wards and the ledgers are fees for skills in all but name.
- **Not yet:** rents and profits from owning a stall, a shop or a workshop.

## Fixes after the first review (7 December 2026)

- **A stall lives on the difference** (`game/economy/stall-prices.ts`): trade goods are bought at 0.93 to
  1.12 of the market's price by the day's haggling (`TRADE_BUY`) and sold for 0.73 to 0.88 of it
  (`TRADE_SELL`), each always below the other, and the price asked is rounded up: a good bought and
  sold again at once at one stall always loses (before, a good haggle bought at 0.82 and sold at
  0.93). Things used are as before (bought at 0.82 to 1.15 of their worth, sold for 0.35 to 0.55).
  A caravan's merchant sells its load and buys nothing.
- **Open country is no market of its own:** away from a settlement, the market about is the nearest
  town's within some 50 km (its realm, coin and prices), and none further off. Before, a small
  "village" market was made every five km or so of the way.
- **Where no realm's coin is the coin of the place** (the wilds, or before the realms are known),
  every coin goes at its face.
- **Prices kept in mind and talked of are in silver** (`Markets.silverFactor`), so a realm's thinned
  coin does not make its markets look dear against another's.
- **A thing's own weight moves the stock** when it is bought or sold (a carcass, a fish, a thing
  made small), not its kind's.
- **What things are made of:** a fishing rod, a fish spear and prayer beads are wood; a fish gutted
  or roasted is fish; a cow's pelt is a hide.
- **A day's work is paid** at the wage and in the coin of the place where it was taken on.
- **A damaged save** whose markets, realms, pack beasts or purse are not as the game writes them is
  refused with a plain message (`checkSave`).
- **The day's dealings are saved** (`game/economy/dealings.ts`, `Earning.export`, `MarketsData.barters`):
  the haggling at each stall and the persuasion at an inn, the work done at each place or for each
  person, and what a seller has paid out and owes in trade where coin is scarce. A reload rolls
  none of them again; each is fresh the next day.

## Open questions

- None for now.

## E6: caravans by land (decided 21 December 2026)

Asked by the user: caravans to sign up with at the markets, as the ships and riverboats; to be hired
as a guard, dealing with monsters, bandits and highwaymen in dangerous country. Decided in review:
as the ships (passage, a wagon, or a guard), and the attacks fought on the local map.

## E6, as built (21 December 2026)

- **Where:** a town's or city's market (screens/place-scene.ts: "Ask after the caravans"), to each
  town on its trade roads within 300 km (game/water/voyages.ts, `caravans`; the roads charted by the
  worker's routes, `chartRoads`), none to a realm at war or a town shut by a sickness. One leaves
  every other day at seven, by the road and the day; 28 km a day.
- **How:** walk with the wagons (2 copper, and 3 more each hundred km; your own food), ride in a wagon
  (twice that and 4 a day; the caravan's meals), or be hired as a guard (fed; 4 copper a day, docked
  only for a watch slept through; for one with a weapon at 20 or better). Your own cargo by the lot,
  for freight, as by sea. Those escorted go with you.
- **The days** (the voyage window, the party moving along the road on the travel map): good going,
  word from a merchant or the guards, a broken axle (mend it: Carpentry; else half a day), mud (half a
  day), a lord's toll, a sickness; and where the country is dangerous, highwaymen (16 in the odds on
  a road the robbers work, else 3) and beasts or monsters (10 where predators run, else 2).
- **Attacked:** a passenger may stand and fight, hide in a wagon (Sneak; else robbed) or pay a share
  (highwaymen), or keep in a wagon (beasts); a guard stands, or runs (and loses the caravan and the
  pay).
- **The fight on the local map** (game/economy/caravan-fight.ts): the map laid out where the caravan
  is; three wagons drawn up; three drovers and two sellswords of the caravan, armed; three to five
  highwaymen (one in three at the wanderer, the rest at the caravan's people), or a pack or a great
  beast of the country (else wolves). It is over when none of the attackers fights on: a guard who
  struck a blow is given 12 copper, a minute to loot the fallen, and the caravan rolls on (the
  window again). One who goes forty paces from the wagons is left behind. A game loaded mid-fight
  finds it over.
- **Tests:** `roads-test.ts`.
- **Not yet:** the caravan's own goods robbed (the highwaymen take only the wanderer's cargo and
  purse); hiring on as a guard with a caravan met on the road.

## Provisions for the road (21 December 2026, from play)

- **Where:** an inn, or a tavern that serves food (screens/place-scene.ts): "Buy provisions for the
  road", for a day, three or five (game/town/hospitality.ts, `buyProvisions`). Useful in a village,
  where there is little to buy at market.
- **What:** a loaf of bread and a strip of dried meat a day, and a cheese every other day (about 2,250
  kcal a day, more over several), packed into the pack; what there is no room for is not bought.
- **The price:** what it is worth at market, a fifth over, by the town's food prices (6 copper for a
  day at the usual prices). An innkeeper who will not serve a known villain will not sell it either.
- **Tests:** `roads-test.ts`.
