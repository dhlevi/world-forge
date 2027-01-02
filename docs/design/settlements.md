# Settlements of one's own

From a few neighbours by a homestead to a village, and in time a town. Design, from play and the player's answers (1 January 2027). Backlog N69;
it stands on [homestead.md](homestead.md), H7 and H8, and comes before kingdoms ([values.md](values.md), stage 5).

## Decided (1 January 2027)

- **It grows by what the land about it can give** in food and work.
- **The people build for themselves:** their homes, then shared buildings, businesses and mines, as they need them. The player can have them built too, as the
  place's own, and has no ownership of them.
- **Temples** are raised by someone of a faith who comes and asks. **Walls** are a decision of the whole place.
- **The realm claims it** once it is a village: swear to it, pay to be let alone, or refuse and risk a fight.
- **Leading it can be given up at any time,** to live there as anybody. Away long enough, somebody else is chosen, and it goes on growing.

## Run 1, as built (N69, 1 January 2027)

`rules/village.ts` (numbers), `worker/land.ts` (what the land gives), `game/home/village.ts` (`session.village`), `screens/village.ts`; `scripts/village-test.ts`. Opened from
the homestead's window.

**The land.** Within about two kilometres: shares of plough land, grazing, woods, water and stone, and now and then iron, coal, copper, tin or silver in the
rock. From these, how many households it can feed, and how many it can give work to. The smaller is the limit, and never more than 24. What is built adds
to one or the other. Without a well it stops at seven.

**Who comes.** Each day there is a chance of another household, more for a place that is liked, easy to reach and already growing. The leader has them ask, lets anyone
come, or lets nobody. With the wanderer away a month, those who ask are let in. Too many for the land, or badly disliked, and now and then a household goes, leaving
its house empty.

**What is built,** out of the box, one at a time, by what is holding the place back: granary, sawpit, fishers' house, smithy, alehouse, stonecutters' yard, healer's house,
mine, moot hall, market house. Each needs so many households, and some need woods, water, stone or ore. Somebody of the place keeps it, with the trade for it, so
a smith sells and lets out the forge. The wanderer can pay for one sooner, have it put where they stand, and work on it. Things finished while nobody is by are set on the ground
when the wanderer comes near.

**The box.** Each household pays 3, 7 or 13 copper a month, and the works pay too. The leader can take from it, which is disliked, or add to it.

**Decisions.**
- *A wall:* wanted after two raids, or at twelve households. Each head of a household votes by their own values and by how often there have been robbers. The wanderer
  can speak for or against (Leadership). It is a ring of stakes with a way in on each side, and robbers come a third as often.
- *A temple:* from eight households a priest of the country's faith may ask for ground. Unanswered for twenty days, it is taken for a yes.
- *The realm's claim,* at eight households. Sworn: a third of the dues, and the title of reeve. Paid: a sum each year. Refused: its men come in three weeks or so, and again
  with more; beaten off twice, the place belongs to nobody but itself. Taken by them, it is the realm's.

**Leading.** Given up, the most honest and loyal head of a household is chosen. It can be asked for back after a month (Leadership). Away for 120 days, one is chosen.

From eight households it is a village on the map, and has its law like any other.

F8, A settlement.

## Run 2, as built (N69, 1 January 2027): a town

Decided: villagers suggest names, and the player may use their own; the town arranges itself about its market, and the streets that are marked say where houses and
businesses go; its market is part of the world's trade, and can take it from the towns about.

**A name.** Five suggestions, or words of the player's own (28 letters).

**Streets** (up to four). The leader stands where one should run, and says which way; 92 tiles long, three wide. The first is the main street: trade fronts on its middle. Houses go
on the others and on its ends: cottages with a garden behind (a new kind in core `local/steads.ts`, never found in the wild). On a street that runs east and west, trade is on
the north side, as the doors of the works look south. Those who farm still go out to land of their own. A work asked for well away from the street goes where it was asked for. At
ten households with no street, they lay one. A town that can afford it cobbles them (300 copper each).

**A town** at twenty households, and as many as forty. New works: weavers' house, bakehouse, joiner's shop, inn.

**Trade.** With a market house standing, the place is a market among the world's (`Markets.keeps`), with ways to the three nearest towns within 70 km. It makes goods by its land, its works
and its people, which are cheaper there, and are put on its market each day; the traders carry them to the towns about, whose prices fall. It is saved with the markets, and sent to the
worker with each reckoning (`TradeSnapshot.added`). Its dues gain by what its goods fetch, so a glut brings in less. A caravan halts every six days or so while the wanderer
is there.

**Outdoing others.** A town about that lives by the same goods loses up to 18 of its condition. When it is enough, its merchants come: agree on prices for a year (less than half the trade), or
sell for less still (they think ill of it, and there is trouble on the roads), or say nothing.

**War.** As a town it is one of its realm's, and armies may come for it. Taken, it is sworn to whoever took it. Sacked, some of its works burn, a third of its households go, and the box is
emptied. Belonging to nobody, no realm's war comes to it. Great foes and world-enders do not choose it yet.

It is in the travel map's list of places. F8: a town at once; merchants come about prices.

## The plan of it, as built (1 January 2027)

The view that other towns have (`screens/city.ts`), for a place no seed made. `game/home/village-plan.ts` takes it from what stands there, each time it is asked
for: streets, houses, byres, fields, works, the homestead, the wall. `game/draw/village-plan.ts` draws it. Nothing of it is saved but the land about (open, trees,
water, rock: a letter to each six metres), kept as it is seen from the ground. What has not been seen is left blank.

- Each work is a place of its kind, so what a market, inn, alehouse, temple, smithy, bakehouse, weaver, healer and hall offer elsewhere is to be had here, in the view
  and on foot. There is a notice board at the hall, or else the market or the alehouse. Every household is listed, and can be called on.
- From the village's window ("Look over the plan"), from a hamlet up; for a town, with V, and on coming to it by the travel map.
- `session.askSite` is the one way to ask after a settlement: the worker's, or one's own.
- As a town it has a town's law about it, but the wanderer may build and camp there (`LocalSite.mine`).

Not built: a coat of arms; quarters; joining a caravan from it; walls of stone; the wanderer's deeds moving how the place likes them; a realm of one's own claiming it; soldiers of its own.
