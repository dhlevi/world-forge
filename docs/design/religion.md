# Religion: faith, prayer and the gods' favour

The world's faiths are already made by the generator: their gods or saints, clergy, temples,
scriptures, beliefs, holy sites and sects. This adds the wanderer's own faith in play: a favoured
deity, piety kept by prayer and offering, and calling on the deity for help. Read it with
[vision.md](vision.md) (low magic, felt rather than seen), [magic.md](magic.md) (the true magic of
mages, which this is not), [factions.md](factions.md) (faiths as factions) and
[reputation.md](reputation.md).

**Status: vision (11 December 2026), from the player's notes.** To be designed in detail after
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

## Open questions

- How visible intervention may be, and whether there are rare great miracles (a saint's relic).
- Whether the wanderer can change faith (conversion), and what it costs with the old one.
- Whether the gods are real in the world, or the effects come from belief alone; the game need
  never say.
- How religion and magic regard each other: faiths that fear mages (magic.md, How the world regards
  mages), and priests who will not pray for one.
- Whether curses (already built) can be lifted by prayer as well as by the work at their heart.
