# Illness

How sickness works: in the wanderer, in the people about them, and across the towns of the world.
It carries out the decision in [characters.md](characters.md#conditions-addiction-and-disease)
(disease as in RimWorld: the body's immunity races the disease) and the plague in
[economy.md](economy.md#the-worlds-events).

**Status: decided in outline (1 December 2026); the open questions answered in play the same
day (see *Decided* below); numbers proposed, to tune in play.** Asked for in play: the Poisoned Spring
(monsters.md, Cursed lands) needs a sickness to give, and the game needs illness in general.
What was asked:

- Illness spreads from person to person, and from town to town.
- It has effects on the body: weakness, dizziness, vomiting and the like.
- It progresses steadily towards 100 %, while immunity grows steadily as long as one is sick.
  When immunity reaches 100 %, the illness stops and recedes. Once recovered, the immunity to
  that illness wanes over time.
- Plague comes to cities as an event, touches their economy (later), and spreads from them along
  the trade routes.

## The two numbers

Each illness a person has is two numbers, as RimWorld has it.

- **Severity** (0 to 100 %) rises each day by the illness's own rate. It sets the **stage**,
  and the stage sets the symptoms. **Reaching 100 % does not kill.** It is the illness at its
  worst, held until immunity wins: the worst of its symptoms, a high fever, the blood's flow or
  the mind failing (Health's capacities: circulation, consciousness), so that one cannot eat,
  drink or get up. Death comes as it would from that state: from thirst and hunger without
  someone's care, from a collapse in the cold, as a wound's does here.
- **Immunity** (0 to 100 %) rises each day while the illness lasts, by the illness's own rate
  and the person's body:
  - Constitution, as characters.md already says it resists disease;
  - rest (sleeping, lying abed) more than walking the roads;
  - warmth and food (cold, hunger and thirst slow it);
  - treatment (a physician, herbs, the right remedy) more.
- **Immunity reaching 100 %** turns the illness: severity then falls each day (faster with rest)
  until it is gone. The symptoms ease as the stages pass back down.
- **Afterwards** the person keeps an immunity to that illness, which wanes over months, more slowly
  for some illnesses (pox: for life) than others (the common cold: weeks). A partial immunity
  gives a head start against the same illness caught again.
- **Some leave marks:** pox scars (a feature, as the scars of wounds are), a weakened chest, a
  lost eye.

**Proposed rates.** A dangerous illness is one whose severity can outrun an average immunity: for
a strong, rested, fed and treated body the immunity wins in time; for a weak, cold, hungry,
untreated one it may not. Each illness's two rates are set so that this holds.

## Stages and symptoms

Each illness has three or four stages by severity (for example: *incubating*, *mild*,
*serious*, *extreme*). Each stage gives symptoms, and each symptom has effects in the rules
that are already there:

| Symptom | Effect |
|---|---|
| Fever | Body heat runs high (survival.md, Body heat): thirst faster; chills at night. |
| Weakness | Lower physical pools and capacities (Health): carrying, fighting, climbing. |
| Dizziness | Checks of balance (Climbing, Athletics, fighting) harder; now and then a stumble. |
| Vomiting | Now and then: the stomach emptied (food and drink lost), thirst. |
| Cough | Spreads it more (see below); noise when hiding; sleep broken. |
| Delirium | Mental checks harder; sometimes a false thing seen or heard (a message). |
| Pain | As the pain of wounds (Health, `pain`). |
| Rash or sores | Seen by others (opinion, and they keep their distance). |
| Sleepiness | Tired faster; sleep needed. |

**What the wanderer knows of it:** only the symptoms ("feverish, weak, vomiting"), shown as wounds
are. To know the illness itself (its name, how bad it is, how the fight is going), they must be
**assessed**: by a physician or a surgeon, at a temple, a hospital or an infirmary (for a fee, or
a gift), or by a companion who knows medicine. Once assessed, the character sheet names it, and
says how it goes for as long as it lasts.

## Catching it

Each illness spreads in one or more ways:

- **Breath** (coughs, colds, fevers, plague of the lungs): from the sick within a few tiles,
  more indoors and in crowds, a chance each minute in their company.
- **Touch** (pox, flux): from touching the sick or their things, treating them, sharing a bed.
- **Water and food** (flux, the Poisoned Spring): drinking bad water (a cursed land's, a
  stagnant pool's, a filthy town's well), eating spoiled food.
- **Wounds** (wound fever): an open wound left dirty.
- **Vermin and bites** (plague of the fleas, the fever of a rat's bite): rats and fleas, a
  beast's bite.

Sanitation (`people/town.ts` already rates each town's) raises or lowers the chances in a town.
Washing, clean water and keeping away from the sick lower them.

## People and the towns

The people of the game are made fresh about the wanderer from each town's records
(`worker/people.ts`), so sickness among them is drawn from **the town's own state**, and only
the wanderer and those met keep their own numbers:

- **A town's sickness** is a share of its people sick with each illness, and a share recovered
  (immune). Each day the shares move as an epidemic does: the sick infect others in proportion to
  how many are still open to it (and to sanitation and crowding); the sick recover or die.
- **The people met** are drawn sick in that share: their symptoms show (coughing, pale, a rash),
  they keep to their beds or the streets are emptier, and they can pass it to the wanderer, who
  can pass it to others (who then carry it as the town's share does).
- **Between towns** illness travels as people do: along the roads and the sea lanes, more along
  busy routes between large towns (the trade routes of economy.md, and for now the roads), each
  day a chance in proportion to the sick at one end and the traffic between. A town can close its
  gates (a quarantine) and so slow it, and stops trading for a while.

## Plague

A **plague** is an event (the storyteller's, and the world's: economy.md, The world's events):

- **Where it begins:** most often a port or a great city, filthy or crowded, or one at war or in
  famine; sometimes a ship from abroad.
- **How it goes:** many sick at once, many dead; it spreads along the routes to the towns about,
  week by week, then burns out as the living grow immune.
- **What the wanderer sees:** news and rumour ahead of it; in a stricken town, shut houses, carts
  of the dead, physicians in masks, a quarantine at the gates, beggars and prices gone wild; and
  work (physicians wanting help, the dead to bury, a cure sought, a lord fleeing).
- **What it does to a town** (when the economy is built): fewer hands, so less made; medicine and
  herbs dear; trade with it shunned.

## How bad an illness is

Illnesses differ as a cold, a fever and the black plague do: in how fast severity climbs against
immunity, how hard their worst stage is, and how readily they spread. Each has a **deadliness**
(mild, serious, grave, deadly) that sets those rates and which symptoms its stages bring.

- **The known illnesses** (the list below) have their deadliness fixed.
- **The world's own illnesses:** each world also has a few illnesses of its own, made from its
  seed: their deadliness drawn at random (most mild, few deadly), their ways of spreading, their
  symptoms, the animals that carry them, and their names in the local tongues ("the sweating
  sickness", "the red cough"). A plague's outbreak may be of one of these as well as of *the*
  plague.

## Animals

Some animals carry illnesses: rats and their fleas, bats, foxes and dogs (a madness of the bite),
cattle and sheep (a fever caught from them or their milk), marsh insects. Whether a kind of
animal carries an illness, and how many of them do, is drawn with the illness and weighed by its
deadliness (a deadly illness is carried by few). A bite, a scratch, eating their meat ill cooked,
or living among them may pass it on. Animals may fall sick and die of their own illnesses too
(later).

## The first illnesses (proposed)

| Illness | Spreads by | Deadly | Notes |
|---|---|---|---|
| A cold | Breath | No | Common, short; weeks of immunity. |
| Marsh fever | Bites (marsh, jungle) | Rarely | Comes back for years. |
| The flux | Water, food, touch | Sometimes | Vomiting; filthy towns, camps, sieges. |
| Wound fever | Wounds | Yes | Open wounds left dirty. |
| The pox | Breath, touch | Yes | Scars; immune for life. |
| The plague | Fleas, then breath | Often | The great one. |
| Bitter-water sickness | Water | Rarely | The Poisoned Spring's: fever, vomiting, weakness. |

## Building it (proposed order)

1. **The two numbers in the wanderer**, with stages and symptoms, and caught from bad water (the
   Poisoned Spring), so the curse can be built.
2. **Treatment:** rest, herbs (Herbalism), a physician in town (Healing).
3. **People met carry it**, drawn from the town's share, and pass it on.
4. **The towns' shares**, day by day, and spreading along the roads.
5. **Plague** as an event, with its sights and its work.

## Built: stage 1 (1 December 2026)

`actors/illness.ts` (the `Illness` component, on the wanderer), `illness-test.ts`.

- **The two numbers** for each illness a person has, day by day: severity by the illness's rate;
  immunity by its rate and the body (Constitution: 4 in 100 faster or slower a point from 10;
  sleeping a third faster, resting a sixth; slower hungry, thirsty, too cold or too hot; half as
  fast again while treated). Full immunity turns it; severity then falls (faster at rest) until
  it is gone, and the immunity kept wanes to half in the illness's own time (a cold 40 days, the
  flux 120, the pox a lifetime).
- **Stages:** incubating (under 15 %: nothing shows), mild, serious (from 45 %), extreme (from
  80 %), each with the illness's symptoms. Fever raises body heat and thirst; weakness tires; now
  and then vomiting empties the stomach; fever, dizziness, weakness and delirium make checks
  harder. From the serious stage the mind dims (Health's condition `illness`), at the worst near
  to senseless (consciousness about a quarter): no death outright.
- **Known:** the health line shows the symptoms ("feverish, weak"); a healer named in
  conversation ("I am not well. Will you look me over?"; physicians, surgeons, apothecaries,
  herbalists, cunning folk and midwives for 15 copper, priests, monks and nuns for nothing)
  names it, says how it goes, and treats it for three days.
- **Caught** from bad water (`game/wanderer/body-care.ts`, `foulWater`): the bitter water of a land under
  the Poisoned Spring (bitter-water sickness, 6 in 10 drinks), black water (the flux, 3 in 10),
  still shallows and marsh (the flux, 3 in 100). Water carried in a waterskin from there carries
  it too. The body's own defence (Constitution, and any immunity kept) lowers each chance.
- **The Poisoned Spring** is now chosen with cursed woods and mires (monsters.md, Cursed lands).

## Built: stages 2 to 4 (1 December 2026)

**Treatment** (stage 2; `rules/treatment.ts`, the health screen, D):

- **A draught of healing herbs**, brewed with Herbalism (harder for a graver illness): the body
  fights half as fast again for a day (a day and a half done well, half a day done barely); a
  failure wastes the herbs.
- **Bed rest:** asleep, immunity comes faster the better the bed (up to nearly half as fast
  again in a good bed, less on the ground); resting awake, a sixth faster; walking the roads or
  working, slower.
- **A healer** (stage 1) treats for three days as well as naming the illness.

**The people about** (stage 3; `game/sickness/epidemics.ts`):

- Each person is sick or not in the share their town has of each illness, drawn for the person
  and the day (the same all day), at a stage (half mild, most of the rest serious, one in ten at
  its worst). A sick person shows it on their card ("They cough, deep and wet, and look
  flushed"), and a bad cough is heard now and then.
- **Catching it from them:** an illness of the breath from anyone sick within two tiles, a chance
  each minute (a quarter in a hundred a minute, times the stage); of touch, from one beside.
- **Passing it on:** the wanderer, sick with an illness of the breath or touch, may make the
  people about sick the same way; they stay sick some days, and each adds to their town's share.

**The towns** (stage 4; `game/sickness/epidemics.ts`, `worker/towns.ts`):

- **The towns and the roads between them** come from the worker once (about 8,700 in a test
  world, in some 40 ms): each town's people, its sanitation (worked out from the place itself:
  its size, climate, water, walls and roads) and its neighbours by road, each road with its
  traffic (a major road more than a track, between large places more).
- **Everyday sickness** of every place: colds (3 in 100 in winter, 1 otherwise) and the flux
  (more where the sanitation is poor).
- **Outbreaks**, a day at a time as an epidemic goes (sick, open to it, recovered): each illness
  with its own reproduction and length (the flux 1.1 and 10 days, the pox 2.6 and 18, the
  plague 3 and 12, a cold 1.3 and 7); more in a city, and the illnesses of dirt and water more
  where sanitation is poor. An outbreak burns out as the town grows immune, and is then
  forgotten (the save stays small: some 13 KB after a world's year).
- **Beginning:** of themselves, now and then (the flux in filthy towns; the pox a few times a
  year in the world); and brought by the wanderer.
- **Spreading** down the roads, a day at a time, more along a busy road and from a town with many
  sick (the flux, of water and dirt, less so).
- **Told:** coming into a town where an outbreak is bad, the wanderer is told of it; people talk
  of sickness in the towns within some 120 km ("They say there is the pox in Ashby, and many are
  dying of it").
- In a test world's year: some 200 towns with the flux at one time or another, 50 with the pox,
  and about 20 with many sick at once.

**The sick keep to their beds; towns shut** (1 December 2026, from play; `game/sickness/epidemics.ts`,
`goalFor`, world/population.ts):

- **Badly sick** (the serious stage), a person keeps to their home instead of their day's places;
  one with no home (a street trader) goes off.
- **At their worst**, they go to the healer about nearest their home (a physician, a surgeon, an
  apothecary, a herbalist, cunning folk, a midwife, a priest, a monk or a nun, not sick
  themselves), or keep to their bed if there is none. A healer stays at their own work.
- **Quarantine:** a town where one in twenty are sick with an outbreak (or one in a hundred with
  the plague) shuts itself, until fewer than one in a hundred are:
  - its gates are barred to those coming from the road (the party waits outside them);
  - the watch turn back those who would leave by its gates (one can still go over the wall, or
    out where there is none);
  - half its people keep indoors from the streets and squares on any day;
  - the council's order is posted on its boards ("Keep to your houses. Mark a red cross on the
    door of any house where the sick lie...");
  - the sickness goes down its roads a fifth as readily;
  - coming into it, the wanderer is told it is shut.

## Built: illnesses from animals (1 December 2026)

`game/sickness/zoonoses.ts`; three new illnesses in `actors/illness.ts`.

| Illness | Deadliness | Carried by | Caught by |
|---|---|---|---|
| The biting madness | Deadly (slow, and the body seldom wins untreated) | Foxes, wolves, dogs, hyenas, cats | A wounding bite (1 in 2); the carcass, the meat (1 in 20) |
| Rat fever | Serious | Rats, giant rats | A bite (3 in 10); the meat raw (1 in 4); the carcass |
| Herd fever | Serious, long | Cattle, sheep, goats, pigs | The meat raw (3 in 10); butchering (1 in 8); keeping close to a sick beast (a chance each minute) |
| Marsh fever | Serious | The marsh's biting insects | Out at night in marsh or mire (3 in 100 an hour; not under a roof or in a tent) |

- **Drawn for each world**, weighed by deadliness: the share of a kind that carries its illness
  (the biting madness in about 1 to 3 in 100 foxes, wolves and the rest; rat fever in 5 to 20 in
  100 rats; herd fever in 2 to 10 in 100 herd beasts), and which kinds carry it (each but the
  first in three worlds out of four). Which beast carries it is fixed for each beast.
- **Seen:** a carrier's look says so: a mad beast "foams at the mouth, and staggers as it goes"; a
  sick rat is thin and mangy; a sick herd beast listless, its head low.
- **Mad beasts** set on whoever comes within ten tiles, without fear, and fight to kill.
- **The meat:** a carrier's carcass carries its illness; the raw meat cut from it carries it on;
  cooked, smoked or salted (a new dish) it does not.

## Built: stage 5, the plague (2 December 2026)

`game/sickness/epidemics.ts`, `game/sickness/zoonoses.ts`, `game/quests/templates.ts` (`illness-test.ts`, the plague):

- **When and where:** when no plague is abroad, one may begin on any day (about one chance in 700,
  so once in two years or so). It comes most often to a port, then a city, and to the filthiest
  (the towns are weighted by trade, size and want of sanitation); about 3 in 1,000 of the town fall
  sick at first.
- **Deaths:** each illness kills a share of those who recover in a town: none of a cold, 2 in 100 of
  the flux, 15 of the pox and 35 of the plague. A town keeps its count of the dead for 120 days
  after its outbreak has passed, and its dead residents are not met: their houses stand empty.
- **Spread:** the plague goes down the roads as any outbreak does, and its news carries two and a
  half times as far ("They say the plague has come to X, and the dead lie in the streets there").
  A town shuts itself in quarantine when one in a hundred is sick of the plague (five of any other).
- **In a stricken town:** a third of its rats carry the plague's fleas (their bite, handling them,
  their meat, and standing within two tiles of one may give it), and the streets show it every so
  often: carts of the dead, red crosses on the doors, beaked physicians, bonfires of bedding.
- **Work:** the physicians want healing herbs; the council wants its rats killed and a letter carried
  out to the next town (the council's letter lets its bearer through the shut gates); and those who
  can pay want to be taken out before the gates close. The boards carry the council's count of the
  dead and a "sure remedy" sold by some rogue, beside the quarantine order.

## Built: the world's own illnesses (2 December 2026)

`game/sickness/world-illnesses.ts` (`illness-test.ts`, the world's own illnesses):

- **Drawn from the seed:** two to four a world, the same each time it is played; the save keeps
  only their ids. Of 400 worlds' illnesses, about 47 in a hundred were mild, 27 serious, 17 grave
  and 8 deadly.
- **Deadliness** sets immunity's pace against severity (a mild one is outrun by the body, a grave
  or deadly one outruns it), how long the immunity is kept, delirium at the worst of a grave one,
  and how many die of it in a town (none of a mild one, up to 3 in 10 of a deadly one).
- **The way it spreads:** by the breath (its outbreaks more in winter), by touch, by water and food
  (more in a filthy town; a third of the pools and black waters carry it instead of the flux), or
  carried by animals (rodents, fowl, the herds, the deer and boar, the hunting beasts): their
  bites, their meat, butchering them, keeping close to a sick herd or flock. A kind of beast
  carries one illness, the known before the world's own. The animals' illnesses pass little from
  person to person.
- **Symptoms and name:** the symptom it is known by gives its name ("the sweating sickness", "the
  red cough", "the grey wasting"); about one in four is instead named after a town of the world
  once the towns are known ("Varn fever", "Daqu spots").
- **In the towns:** each has its course (how readily it passes on, how long one is sick, how far
  it goes down the roads), begins of itself now and then, and is treated, talked of and quarantined
  as the others are. Over two years of play on two worlds of 9,000 and 11,000 towns, the world's
  illnesses reached 15 to 270 towns each; the save's illness part was 28 KB and 55 KB.

## Built: hospitals (2 December 2026)

Every city and town of 3,000 or more has a hospital, an infirmary or a temple's house of healing
(backlog W12; `game/town/hospital.ts`): it looks the sick over (the illness named, and five days of
its care), dresses wounds, and gives a bed in its wards for the night (a draught in the night for
the sick). A house kept by the faith asks nothing, and takes alms. Its sick lie in the wards,
sick with what goes about the town (or the flux), and may pass it on.

## Built: the dead, the herds and the world's great sicknesses (7 December 2026; backlog H1)

- **What the dead do to a town** (`game/sickness/epidemics.ts`, `losses`; `game/economy/markets.ts`): an outbreak's
  dead (a share of the town) are remembered when it is forgotten, less and less over three years as
  the town fills again. While they are, hands are short: work costs more (three times the share dead,
  up to half again: a town that lost a tenth pays three tenths more for a day's work, economy.md E6),
  the staples are less wanted (fewer mouths), and the town's condition is down. The boards ask for
  hands at good wages. Kept in a save.
- **Murrain** (`game/economy/realms.ts`): a sickness of the herds comes to a realm now and then (about once
  in 25 years, half as often again after a poor harvest), goes to the realms about (three in a
  hundred a month from each neighbour that has it), and passes after four to nine months. While it
  lasts, half the realm's herds about the wanderer are dead (cattle, sheep, goats, pigs:
  `thinHerds`), meat and hides are 70% dearer and wool 20%, the condition is down, the boards carry
  the council's order, and it is told and talked of. In the default world some four realms in a
  hundred have one at a time. Kept in a save.
- **The world's own great sickness:** of the great sicknesses that come now and then (the plague, about
  once in two years in a world), one in three is instead one of the world's own deadly or grave
  illnesses, where it has one: it begins in a town as the plague does, and shuts the towns it
  strikes as the plague does.

## Decided (1 December 2026, in play)

- **At 100 %** an illness does not kill outright: it is at its worst (fever, the blood or the mind
  failing), and death comes from that state without care (thirst, hunger, cold).
- **Knowing it:** only the symptoms, until a physician, a temple or a hospital assesses it.
- **Animals** carry some illnesses, drawn with the illness and weighed by its deadliness.
- **How bad:** illnesses range from a cold to the black plague; besides the known ones, each world
  has its own, their deadliness drawn at random.
