# Religion: faith, prayer and the gods' favour

The world's faiths are already made by the generator: their gods or saints, clergy, temples,
scriptures, beliefs, holy sites and sects. This adds the wanderer's own faith in play: a favoured
deity, piety kept by prayer and offering, and calling on the deity for help. Read it with
[vision.md](vision.md) (low magic, felt rather than seen), [magic.md](magic.md) (the true magic of
mages, which this is not), [factions.md](factions.md) (faiths as factions) and
[reputation.md](reputation.md).

**Status: designed in stages and built, R1 to R5 (17 December 2026).** Vision of 11 December 2026 from the player's notes. To be designed in detail after
alchemy (the order decided 11 December 2026: crafting, magic, alchemy, religion, then weather and
the world). Numbers below are proposed.

## What exists

- **The faiths** (`packages/core/src/lore/faiths.ts`): fifteen families (a church, the crescent, a
  pantheon, the old gods, druids, the stars, the ancestors, the sky, heaven, kami, spirits, the
  sun, the serpent, the veiled and the mycelium), each faith with its deities (name and domain),
  clergy, temple, scripture, symbol, beliefs, doctrines, tenets, holy sites and sects, and the
  peoples who keep it.
- **The wanderer's faith** is set at creation from their people (`Identity.faith`), with
  Theology known for it; clergy start with more.
- **Temples** in the towns, with their clergy; a temple's healing reached from the in-town view;
  prayer beads, holy books and vestments as items; faiths as factions with standing.

## The vision (from the player, 11 December 2026)

- **A favoured deity:** where the wanderer's faith has more than one deity (a pantheon, the old
  gods, the spirits, the ancestors and the like), they choose one to favour, at creation or later
  at a temple or shrine. A faith of one god (or of saints) has that god, and saints to call on.
- **Divine intervention:** the wanderer calls on their deity for help, such as:
  - healing wounds, or easing an illness;
  - a skill or trait raised for a time;
  - strength, courage or skill in a fight for a time;
  - and other help by the deity's domain (a sea god at sea, a god of the hunt in the hunt).
- **Piety (faith):** calling on the deity needs piety, and spends it. Piety grows by:
  - praying regularly (daily prayer, more at a temple, shrine or holy site);
  - offerings and sacrifices (coin, goods, food, a beast, by the faith's custom);
  - keeping the faith's tenets, and its holy days and pilgrimages;
  and falls by neglect and by acts against the tenets.

## Proposed for the design stage

- **Low magic, felt rather than seen** (a pillar of [vision.md](vision.md)): an answered prayer is
  never a light from the sky. Wounds close faster than they should, a fever breaks in the night, a
  hand steadies at the right moment. The wanderer may believe; a sceptic may call it luck. Large
  help is rare, slow and costly.
- **Piety** is a gauge (0 to 100) per faith, kept by the wanderer, with **favour** with the chosen
  deity rising and falling with it. The chance a call is answered follows piety, the deity's
  domain fitting the need, the place (a holy site, a temple of the faith), and Theology. A call
  unanswered still spends a little piety; calling too often in a short time angers the deity.
- **The deity's domain** sets what it can give: healing from a god of healing or a mother goddess,
  strength in battle from a war god, luck at sea from a sea god, a good harvest from a god of the
  fields. Domains are read from the generator's deity domains.
- **Tenets** from the faith's data become rules that raise or lower piety: a faith against
  drinking, against killing beasts, against magic, for charity, for pilgrimage.
- **Offerings** at altars and shrines (a new place on the map for faiths that keep them by the
  roads and in the wilds), by the faith's custom: coin, bread, a beast's blood, incense, a burnt
  offering.
- **Holy days** from the calendar, observed at temples for piety and standing with the faith.
- **The clergy** can bless the wanderer for a gift, teach prayers (some calls are learnt, not known
  to all), and send them on pilgrimages and errands for the faith (quests).
- **Other faiths** look on the wanderer by their zeal: a devout follower of a rival faith may be
  unwelcome in its temples, and preaching may be dangerous.

## Decided (the user, 17 December 2026)

- **Answers are felt, and great miracles rare:** an answered prayer looks like luck or nature (a
  fever breaks in the night, a hand steadies, the wind comes round); a rare great miracle only at a
  holy site, or with a saint's relic, at a great cost of piety.
- **Conversion is possible, at a cost:** instructed and received by a priest of the new faith;
  piety in it starts low, the old faith's standing falls, and its folk (kin among them) think the
  worse of the wanderer.
- **Faith and magic:** a faith's tenets judge casting (a faith against magic costs piety for it,
  one of witchcraft does not mind); the clergy of faiths that fear mages (magic.md, How the world
  regards mages) will not bless, heal or pray for a known mage; a deity may be called on to lift a
  curse, beside the ways already built; otherwise the two stay apart (prayer never counters a
  spell, and a spell never touches piety).
- **Calling on the deity:** both: the calls of the deity's own domain known to all the faithful,
  chosen from a prayer window by need with their odds and cost shown; and further prayers learnt
  from the clergy and holy books.

## The stages

- **R1, piety and the favoured deity:** piety a gauge (0 to 100) for each faith the wanderer has
  kept; the favoured deity chosen at a temple or shrine, or in the prayer window; each deity's
  domain read into a sphere (healing, war, the sea, the hunt, the fields, the road, the hearth,
  wisdom, fate, the dead, craft, the sky; a creator god all of them, less surely); prayer anywhere
  (a quarter of an hour, once a day counts), more at a temple of the faith, more again at one of
  its holy places (once a week each); neglect wears piety away.
- **R2, calling on the deity:** the prayer window (Shift+P): the calls of the favoured deity's
  sphere, and of the faith's other gods and saints less surely; for each, its chance and its cost in
  piety. The chance by piety, Theology, the place, and how lately the deity was asked; answered,
  the cost spent; unanswered, a little; asked too often, the deity is angered. The calls (felt, not
  seen): healing (wounds mend twice as fast for a day, an illness eased), courage in a fight
  (fighting and dodging the better for an hour), fair winds (a voyage's next day kind; a swimmer
  surer), the hunt, the fields and wild food, a safe road (no robbers for a day), the hearth (rest
  and warmth), wisdom (learning and lore), fate (a little luck in everything), the dead (courage
  and will), craft (better work); and of any deity, help in need (a little), and lifting a curse
  (dear).
- **R3, tenets and offerings:** the faith's tenets as rules for piety (drink, the shedding of
  blood, magic, charity, holy groves and waters, the hunt, fasting, the masterwork as an offering);
  offerings at altars, shrines and temples by the faith's custom (coin, bread, incense, a beast);
  wayside shrines and altars on the map for the faiths that keep them; the clergy refusing a mage.
- **R4, the clergy, holy days and miracles:** prayers taught by the clergy and holy books (calls
  beyond the domain's own); holy days in the calendar, kept at a temple; pilgrimages to the holy
  places and errands for the faith (quests); a great miracle at a holy site or with a relic.
- **R5, other faiths and conversion:** how other faiths regard the wanderer by their zeal (a devout
  follower of a rival faith unwelcome in its temples; preaching dangerous); conversion, and what it
  costs with the old faith.

## R1 and R2, as built (17 December 2026)

- **The faith in play** (worker/faith-view.ts): the wanderer's faith (`Identity.faith`) asked of the
  worker by name: its gods and saints with their domains, its tenets and holy places.
- **Spheres** (rules/devotion.ts `spheresOf`): a domain read by its words into at most two of
  twelve spheres (healing, war, the waters, the hunt, the fields, the road, the hearth, wisdom,
  fate, the dead, craft, the sky); a creator ("the One God, creator of all", "the Great Spirit")
  answers all twelve, less surely; a domain of no sphere (a martyr) is fate; prophets, apostles and
  imams are wisdom.
- **Piety** (actors/components/devotion.ts, by faith): begun at 15 and a third of Theology in the
  faith. A day's prayer (Shift+P, or a temple's "Pray a while"; game/faith/devotion.ts `pray`): anywhere
  a quarter of an hour for 2; in a temple of the faith (its town's faith the wanderer's) twenty
  minutes for 4; within 3 km of one of its holy places 8, once a week each, whatever else that day.
  Two days after the last prayer it wears a point a day.
- **The patron:** the faith's first god (its one god) until another of its gods or saints is
  chosen; the first choice anywhere, a change only at a temple or holy place.
- **Calls** (the prayer window, `calls`): those of the patron's spheres; of any deity, help in need
  (8 piety: +4 to everything for an hour) and to be freed of a curse (35, piety 40 at least: any
  curse on the wanderer lifted); and those of the faith's other gods and saints for spheres the
  patron does not answer, at 20 less and twice the cost. Asked only with half the cost in piety.
  The chance: 20 + 0.6 × piety + 0.3 × Theology, +10 in a temple, +25 at a holy place, −10 of a
  creator, −20 of another god, −15 for each call in the last three days (5 to 95). Answered, the
  cost is spent; unanswered, 3; a fourth call in three days angers the deity (10, and no answer).
- **The answers** (felt, not seen): healing (24 hours of wounds mending twice as fast, festering
  fought off half again as well, an illness treated); courage (+10 to Combat for an hour); fair
  winds (two days of kindly days at sea; swimming and sailing +15); the hunt (+12 to tracking,
  trapping, stalking and shooting, half a day); the fields (+12 to farming, herbs and survival);
  a safe road (no robbers for a day; cartography and survival +8); the hearth (weariness eased by
  30, the cold warmed, at peace for a day); wisdom (+12 to Knowledge, half a day); fortune (+5 to
  everything, four hours); the dead (+6 to Combat and +10 to Intimidation, two hours); craft (+12
  to Crafting, half a day); the sky (no rain, storm or fog for half a day where the wanderer is).
- **Saved** with the wanderer: piety, patron, the last prayers, the holy places prayed at, recent
  calls and what they still give.
- Tests: `devotion-test.ts`.

## R3, as built (17 December 2026)

- **The tenets** (rules/devotion.ts `TENET_DEEDS`; game/faith/devotion.ts `deed`): what the wanderer does,
  weighed by the faith's tenets, piety up or down, told the first time in a day:
  - every faith: murder −5;
  - Pacifism: murder −10 more, a robber killed −6, blood drawn from a person −2 (once a day);
  - Sanctity of Nature: a beast killed −1, a tree felled −1; Sacred Groves: a tree felled −4;
  - Alms: alms given +2 (once a day), Mendicant Preachers +1;
  - Asceticism: drunk −3, tipsy −1 (once a day); Ritual Purity: filthy −1, drunk −1;
  - Hedonism, Carnalism: tipsy +1 (once a day);
  - Craft as Worship: fine work +1 (once a day), a masterwork +4;
  - Warrior Paradise: a robber killed +2; Holy War +1;
  - Sacred Learning: study +2, Monastic Orders +1 (once a day);
  - Pilgrimage: the first prayer ever at each holy place +5.
  Drink and dirt are looked at once an hour. Where the deeds happen: a person struck or killed
  (game/law/justice.ts), a beast struck down (game/combat/fights.ts), a tree felled, a thing made, a book
  studied, alms at a house of healing or to pilgrims.
- **Magic:** a spell cast costs piety where the wanderer's own faith fears its school (−2) or forbids
  it (−5), by the same stances as the towns' (rules/teaching.ts `stanceFor`): a faith of witchcraft
  embraces witchcraft, and loses nothing.
- **Offerings** (the prayer window, at a temple, wayside shrine or altar of the faith, or a holy
  place): a few coins (5 copper, +1), silver (20, +3), a rich gift (60, +6), bread or other food (+2,
  +3 where the flesh is denied), a candle (+2), incense (new: a stick, 2 copper, at markets and
  apothecaries; +3), a beast's blood and flesh (raw meat, +3, twice over where the gods are fed with
  sacrifice; refused by the faiths of one god, and where life is held holy). At most 6 piety a day.
- **Wayside shrines** (core local/chunk.ts `waysideShrine`; local map version 37): by a road, about
  one in 6 km of it, on one side, the same from every chunk; a new tile, `wayside_shrine`. Its faith
  is that of the land about it (the nearest settlement's people: worker/faith-view.ts
  `faithOfLand`), a town's in a town. Beside one (or an altar), the wanderer may pray and open the
  prayer window; one of their own faith counts as a temple, for prayer, offerings and calls.
- **The clergy and a known mage:** where the people fear magic (most schools feared or forbidden)
  and the wanderer is known as a mage (15 or more there), the priests will not bless them against a
  curse, the brothers and sisters of a faith's house of healing will not tend them, and a pilgrims'
  priest will not bless them.
- **The prayer window** shows the faith's teaching as it weighs deeds, and the offerings where they
  can be made.
- Tests: `devotion-test.ts` (R3).

## R4, as built (17 December 2026)

- **Prayers taught** (game/faith/devotion.ts `teachable`, `teach`): in a temple of the faith (not at a
  wayside shrine, which has no priest), the priest teaches a prayer a day to one of piety 20 or
  more, for a gift of 15 copper to the temple and an hour: the prayer of any sphere the patron does
  not answer (asked of the patron thereafter, at 10 less than their own and at the usual cost,
  rather than of another god at 20 less and twice the cost), and two known only by teaching: the
  prayer of the vigil (10 piety: weariness eased by 40, as if slept) and the prayer for a true
  tongue (10: +10 to Social for two hours). A known mage is refused where magic is feared.
- **Holy books** (`readHolyBook`; the inventory's "Read and pray over it"): a holy book read and
  prayed over, an hour, once each book: a prayer not yet known learnt from it, and Theology.
- **Holy days** (rules/devotion.ts `holyDays`): a feast of each of the faith's gods (at most six),
  and with Great Feasts two more, on days of the year fixed for the faith. On one, the first prayer
  at a temple, shrine or holy place keeps it: piety 6 more, the faith's regard 3, and a good mood.
  The prayer window says what day it is, or which comes next.
- **Pilgrimage vowed** (`vowable`, `vow`): before a priest, a vow to pray at one of the faith's
  holy places not yet reached (the three nearest offered), one vow at a time; kept by praying there
  within 120 days (piety 15, the faith's regard 10, and the first prayer there a pilgrimage made, R3),
  lapsed after (piety 5 lost).
- **A great miracle** (the call `miracle`): only at a holy place, or with a relic carried; piety 80
  to ask, 60 spent; once a year. Every wound, illness, poison and curse is taken away, weariness with
  them; it is seen (the faith's regard 15, a name as a hero).
- **Not built:** errands for the faith beyond the alms already asked by its clergy (relics carried,
  word taken to another temple), and pilgrimages kept in the journal.
- Tests: `devotion-test.ts` (R4).

## R5, as built (17 December 2026)

Decided with the user: another faith regards the wanderer's only once it is known; a faith may be
kept hidden, and is, until the wanderer shows it.

- **Known town by town** (game/faith/devotion.ts `reveal`; `Devotion.known`): the wanderer's faith is
  known in a settlement once someone there sees them at prayer, calling on their gods or making an
  offering (or a priest of a temple, or the crowd they preach to), or once they speak of it (a talk
  option, "Speak of your faith"). Unseen, or out on the land, it stays hidden. The prayer window
  says whether it is known where they are.
- **What folk think** (`regardOf`, in game/law/reputation.ts `attitude`): of a faith known, a fellow
  believer +5; one of another faith −8 for each point of their faith's zeal (0 to 2), half that where
  guests are sacred (Sacred Hospitality), half again more of its clergy; where the wanderer was
  known for a faith they have left, its folk −15.
- **Temples of another faith** (screens/place-scene.ts): a zealous faith (zeal 1.3 or more) will
  not have an open unbeliever at its rites (its prayer, blessing and instruction shut to them), nor
  one who left it. Hidden, the wanderer may kneel at another faith's rites to pass as one of them:
  piety −3 once a day, −6 where their own faith calls for open witness (zealous, or Holy War,
  Mendicant Preachers, Dualism, the End of Days). Known, they are only a stranger kneeling.
- **Preaching** (the prayer window, once a day, an hour, Persuasion against 35 + 10 for each point
  of the town's other faith's zeal): the faith is known after. Among the faithful, or heard well,
  piety (2; twice for a preaching faith; half again among another faith) and a little regard; heard
  ill, a little less. In a town of a zealous other faith, seen, it is a crime: heresy (a fine of 30
  and three days in the cells, by the law's harshness), the watch called.
- **Conversion** (a temple of another faith: `instruction`, `instruct`, `convert`): a priest of it
  instructs the wanderer an hour a day (Theology in it, 5 a day); at Theology 15 they may be
  received. The new faith is theirs: piety in it 10 (or half what it was, returning to one once
  left), its patron unchosen, prayers to be learnt anew, a vow and the gods' boons gone; the old
  faith is left (its regard −20, and −30 more for abandoning it), and where they were known for
  it they are known now as one who left it. A known mage is not instructed where magic is feared.
- Tests: `devotion-test.ts` (R5).

## Open questions

- How visible intervention may be, and whether there are rare great miracles (a saint's relic).
- Whether the wanderer can change faith (conversion), and what it costs with the old one.
- Whether the gods are real in the world, or the effects come from belief alone; the game need
  never say.
- How religion and magic regard each other: faiths that fear mages (magic.md, How the world regards
  mages), and priests who will not pray for one.
- Whether curses (already built) can be lifted by prayer as well as by the work at their heart.
