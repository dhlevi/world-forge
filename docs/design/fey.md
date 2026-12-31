# The fey and their courts

From play, 31 December 2026 (backlog N60): more of the fair folk, hidden villages of faeries, and the Seelie and Unseelie courts. Only in worlds with other peoples than humankind (the setting for elves and dwarves).

## What they are for

A third thing to be on terms with, beside towns and monsters: found by going where nobody lives, and dealt with by manners rather than by coin or steel. They give what nobody else can, for things nobody else asks for.

## Who, where and when

| Who | Court | Where | When |
| --- | --- | --- | --- |
| Dryad | Seelie | the heart tree of a dryads' grove, a druids' oak, some great trees | by day, not in winter |
| Wood nymph | Seelie | clearings and gardens of groves, woods | by day, not in winter |
| Water nymph | Seelie | mirror pools and sacred springs, now and then a shore | any hour |
| Oasis nymph | Seelie | the gardens of an oasis | any hour |
| Satyr | Seelie | the lawns of a dryads' grove, woods | by night |
| Centaur | Seelie | open grass | by day |
| Pixie | Seelie | toadstool rings, woods | by day, not in winter |
| Brownie | Seelie | the wanderer's homestead | by night |
| Faerie | either | woods, open grass | dusk and dawn |
| Nixie | Unseelie | by water | dusk and dawn |
| Boggart | Unseelie | marshes, the homestead | by night |
| Knocker | Unseelie | the second room of one cave or mine in five | any hour |
| Will-o'-the-wisp | Unseelie | marshes | by night |

Spring and summer are the Seelie court's, autumn and winter the Unseelie's. A court's own folk are out more in its half of the year (at a haunt nine days in ten against fewer than five), and like gifts better then.

Those of a haunt are the same ones each time. Those met in the country come by the stretch of ground (450 m) and the four hours: in the woods, about one every second day of walking.

They speak anyone's tongue.

## Regard

Each court has its own, -100 to 100. A quarter of what is gained with one is lost with the other.

| What | Regard |
| --- | --- |
| A gift it likes (one a day each) | +6, or +9 in its season |
| Your true name | +8 |
| A false name, believed; found out | +2; -10 |
| A bargain made; kept to the end | +5; +25 |
| A word broken | -40 (-60 if they have your true name) |
| One of them struck; killed | -40; -60 |
| A tree felled in or by a grove, or before a dryad | -8 |

At 25, friends: pixies let the purse be, a dryad or a nymph will mend all one's hurts once a month, and now and then there is something left by one's head in the morning. At -25, about one night in three out of doors goes badly: hair plaited, things turned out, coins gone. At -50 those of the haunts are not to be found.

**Iron** in the hand is taken ill (-15 while it is there): no bargains and no mending. It is also their bane: an iron or steel blade does twice the harm. Bronze, stone, wood and silver do not.

## Bargains

A gift, for a thing asked. The offer is one's own for the day.

- **Gifts:** less noticed out of doors; sleep on bare ground as in a bed; no water does harm; see in the dark; luck; the fields weeded by night (a brownie).
- **For a word kept a year and a day:** fell no living tree; kill no beast; sleep under no roof; never thank it (a brownie).
- **Or at once:** your name; or a quarter of what you know of something you know well.

Kept, the gift is for good and the promise is over. Broken, the gift goes, the court is angered, and luck is bad for thirty days.

Not bargained with: a **knocker** gives ore for food; a **pixie** gives back what it took if it is asked politely; a **boggart** can be bought off with milk; a **will-o'-the-wisp** can be followed, to somebody's lost purse one time in three, and otherwise into the water.

## As built

**N60a, 31 December 2026.** All of the above. Thirteen creatures and their pictures; `rules/fey.ts` (words and numbers), `game/fey/fey.ts` (who is about, regard, talk, bargains), `scripts/fey-test.ts`. The journal's page of great foes is now *Great foes and the fey*. The window for trying things out (F8) brings any of them beside you.

They are people of the bubble with a creature's shape, as the king of the dead is; who one is comes from its id, so nothing about them is saved but what they think. The king of the dead was named and fought as a lich but was still drawn as a man: he is drawn as a lich now, and silver harms him.

**N60b, 31 December 2026.** The villages, the dance and the courts' work, below. `rules/fey-courts.ts`, `game/fey/courts.ts`, `game/quests/tpl-fey.ts`, `scripts/fey-courts-test.ts`.

## The hidden villages

**A ring of mushrooms,** 1.5 to 4 km out from a little under half of the settlements, each one court's. One is found by coming upon it, or told of (and marked on the map) by one of a court's folk who likes one a little (regard 12).

**Stepped into** at dusk, by night or at dawn, and by a friend (25) at any hour, there is a village about it: doors in great mushrooms, tables, lights, five of its folk and the lord or lady in the high seat. Nobody steps in with iron in their hand. One in ill favour (-25) is turned about, and it is tomorrow. Stepped out of, or walked away from (17 tiles), there is the ring and the grass, as they were.

**Time.** To look and to talk takes no longer than it does anywhere. To eat at their table is a day or two; to join the dance, three to nine days, and worth 8 of regard. It is found out on leaving. For a friend the meal takes no time, and the dance one day. Nobody hungers there; but quests, promises and winters go on.

**A gift for nothing:** at 60, one from each court, of one's own choosing, with no promise to keep.

## Their work

Asked of the lord or lady, one piece at a time, and told of there. The Seelie: oaks marked for felling, an iron bell rung at dusk, a cup lent and not returned. The Unseelie: a name to be got out of somebody, a doll to be left on a doorstep, a tooth in a box. Those it is done to may be warned instead, and the lord lied to.

| How it went | Regard |
| --- | --- |
| Done | +14 |
| Bungled | +3 |
| Not done, and the lie believed; found out; owned to | +6; -20; -4 |
| Given up, or out of time | -12 |

**Portraits, 31 December 2026.** Each kind has its own in the talk window and on its card (`game/draw/portrait-others.ts`): a face of the common sort with what is theirs about it (bark and leaves, horns, wings, a candle), and for a will-o'-the-wisp no face at all. Colours, hair and beards vary from one to the next; the Unseelie are painted colder, and a lord or lady wears a crown. The king of the dead has one too.

**Not done:** the two courts at odds with one another where both can see; a wanderer taken for a year and a day.
