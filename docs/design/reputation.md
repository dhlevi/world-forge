# Reputation, disguises and outfits

*Design agreed 10 December 2026 (from play and review). Stages R1, R2 and R3 built the same day.* This takes up npcs.md, Reputation (standing with places, disguises) and replaces its
proposals where they differ. Proposed numbers, to tune in play.

## Decisions taken

- **Levels:** Global, Kingdom, Region and City. The Region is the duchy or county the place lies in
  (the political unit under the kingdom, as the atlas names it: "Realm of Saeril · Duchy of
  Tirirost"); a kingdom with no duchies under it uses its counties, and a realm with neither is its
  own region. A city of the deep belongs to its realm of the deep.
- **Types:** Warrior (fighting), Hero (helping people), Criminal (crimes against property and the
  law), Villainy (hurting people), Trader (dealing), Academic (learning). Each is 0 to 100 at each
  level: 0 is unknown, 100 is legendary.
- **Seen, or nothing:** a deed changes reputation only if someone sees it (or, for work done, the
  one it is done for hears of it). Unseen deeds change nothing (they may still spoil the quests'
  Clean mark).
- **Disguises:** deeds done in a disguise go to the disguise's own name. A disguise is exposed by a
  notice check: each witness of a crime, and each who talks closely with the wanderer, tests it
  against its quality; one who sees through it exposes it to the place, and the word spreads. Being
  arrested or knocked down always exposes it. Once exposed in a place, the disguise's reputation
  there joins the wanderer's own, and later deeds in it there go to the wanderer directly.
- **Effects:** all four: how strangers greet and regard the wanderer (the settlements' existing
  regard folded in); the law and the watch; prices and trade; and the work offered, and the doors
  opened (knocking).
- **The inventory screen** is remade (stage R3) with outfits, a body diagram, tabs and filters, a
  fuller details panel, and quicker actions.

## Stage R1: reputation (built)

`world/reputation.ts` (the store and its arithmetic) and `game/law/reputation.ts` (`session.reputation`:
where a deed is done, who saw it, and the effects).

- **Where:** the worker gives each settlement its kingdom and region (`LocalSite.realm`,
  `LocalSite.region`, from core gen/politics.ts, `chainOf`). A deed in a settlement counts in the
  city, its region, its kingdom and the world; a deed out in the country counts in the region and
  kingdom of the nearest settlement within 10 km, and the world.
- **How much:** each deed has a size (a theft 3, a murder 10, a robber killed 4, a bounty or
  contract done 4 to 8, a market sale 1 for every 200 copper). Seen by one, it counts three
  quarters; by four or more, half as much again. It counts in full in the city, half in the region,
  a quarter in the kingdom and a tenth in the world. Gains shrink as a reputation grows (a gain is
  scaled by what is left to 100), so legend is hard won.
- **Fading:** reputation fades by half in 120 days in a city, 240 in a region, a year in a kingdom
  and two years in the world.
- **Known here:** what people make of the wanderer is the best of the city's reputation, the
  region's at nine tenths, the kingdom's at four fifths and the world's at seven tenths. Words: heard
  of (5), known (20), well known (40), renowned (60), famed (80), legendary (95).
- **What counts as which:**
  - *Warrior:* robbers and footpads beaten off or killed, beasts and monsters killed in sight of
    people, bounties and contracts done, bouts won in the arena (more for the champion or to the
    death).
  - *Hero:* work done for people (deliveries of physic, fetching, a missing person brought home),
    robbers handed to the watch, a thief caught, a fire put out, the fallen spared or tended.
  - *Criminal:* theft, burglary, trespass, picking pockets, resisting arrest, a debt left unpaid,
    caught at the dice or in a bawdy house by the watch, cheating at dice.
  - *Villainy:* assault, murder, killing another's beast, killing a prisoner, the stocks.
  - *Trader:* buying and selling at markets, shops and stalls, and caravan cargo; goods carried
    for a merchant.
  - *Academic:* lessons from a teacher in the knowledge skills, tongues and spellcraft (half a
    point an hour), ruins looked into and reported on. (Books read alone are unseen.)
- **Effects:**
  - *Greetings and opinion:* a stranger's regard is half the settlement's old regard (world/law.ts,
    standing) plus a share of each type known: Hero +0.5, Warrior +0.15, Trader +0.1 (+0.3 for
    merchants), Academic +0.1 (+0.3 for scholars and priests), Criminal -0.3 (+0.2 for thieves and
    robbers), Villainy -0.6 (and fear: the timid keep away).
  - *Law and the watch:* a wanderer known as a criminal or villain (known 40 or more: notorious)
    is warned off by the watch who see them, once a day in each settlement ("We know you. Keep your
    hands to yourself while you are here."), and when wanted, is known by the watch twice as
    readily; sentences are harsher by up to a third for a known criminal or villain, and lighter by
    up to a sixth for a known hero. (The watch's questions and searches: The medium batch, below.)
  - *Prices:* a known trader buys up to a twentieth cheaper and is given up to a tenth more for used
    things; a known criminal pays up to a tenth more (merchants watch their goods); a feared villain
    is given up to a twentieth off. Trade goods are only ever made dearer by a name (never cheaper,
    nor sold dearer), so that a stall's price to buy stays above what it gives. The same buying factor
    holds for an inn's and a tavern's meals, drink and rooms, baths and the barber (game/town/hospitality.ts,
    `localPrice`), and for lessons. A quest's pay is up to a tenth more for one known for that kind of
    work where the giver lives. (The stakes at the gaming tables are the wanderer's own to choose.)
  - *Help in a fight* (game/law/rescue.ts): the bold among onlookers are readier to help a known hero and
    slower to help a known villain (their nerve's bar is moved by a quarter of the Hero known, less
    three eighths of the Villainy); the watch come all the same. Unhelped, a villain is told so.
  - *The city view's account* of a town says what the wanderer is known for there ("You are renowned
    as a fighter and known as a friend to the folk here.").
  - *Work and doors:* the folk do not ask a known villain (40 or more) for help; a known warrior is
    asked first for bounties and contracts, a known trader for carrying goods, a known scholar for
    looking into ruins; a known hero is asked more often. Knocking: a hero is let in more readily, a
    criminal or villain less.
  - *Who saw:* deeds in the street take whoever sees the wanderer then; a crime takes its
    witnesses and its victim; a market deal, a lesson or a quest done is seen by the one dealt with
    (a quest by its giver and those about them, as two); a bout by the arena's crowd.
- **Shown:** the character sheet lists the wanderer's reputation by level and type, in words, with
  the numbers on hover.
- **Saved:** every reputation, by persona (the wanderer's own, and each disguise's), level and
  place, with when it was last changed.

## Stage R2: outfits and disguises (built)

`game/law/outfits.ts` (`session.outfits`), with the persona's record kept apart by the law
(`world/law.ts`, `who` and `merge`); the inventory screen's Outfits section (to be laid out again in
R3); `reputation-test.ts`.

- **Outfits:** a named set of worn things, kept with the wanderer's belongings
  (`InventoryData.outfits`), made from what is worn ("Keep what I wear"). Changing into one takes
  off what is worn and not in it (into the pack, where there is room; outer layers first), then puts
  on what of it is carried (inner layers first), taking the time of each change. What is missing,
  what cannot be put on and what there was no room to take off are said. Held things are not part of
  an outfit (weapons stay as they are).
- **A disguise** is an outfit kept as one, with the name of whom it makes the wanderer out to be
  ("the grey friar") and, if wished, a trade it claims. It holds while all of it is worn; taking
  anything of it off ends it. Kept from what is worn, it is worn at once.
- **Its quality** is a Disguise check against routine when it is put on: fine 90, success 75,
  near 55, fail 35, fumble 15 (masterly, good, fair, thin, poor). A hood, veil or scarf worn (+10)
  and a disguise kit carried (+15, at apothecaries and tailors) help; a height hard to hide (195 cm
  or more, 150 or less), a scar on the face, a stranger's looks where the folk are of another people
  (each -10) and a name of the wanderer's own known 60 or more here (-10) hinder. The form says
  what helps and hinders before it is kept.
- **Holding it:**
  - each witness of a crime done in it (up to six) sees through it with a chance of (70 - quality)
    in a hundred (3 at the least, 60 at the most);
  - each person who talks with the wanderer looks them over once a wearing: (60 - quality) in a
    hundred (2 to 50), twice that for one who has met them, and 40 more for one of their own people;
  - arrest, or being knocked senseless where people see it, always gives it away.
- **Its name:** while it holds, deeds are the persona's, with its own reputation at each level, its
  own regard and its own record with the law in each settlement (a wanted friar is not a wanted
  wanderer, and the watch know the friar's face, not theirs). Seen through in a place, its
  reputation there (the city, its region and kingdom, and the world) joins the wanderer's own, its
  record of crimes and regard in that settlement become theirs, and it is burnt there (in that city,
  or out in the country that region): in it there, the wanderer is taken for themselves.
- **Shown:** the inventory screen names the disguise worn and how good it is; the character sheet
  lists each persona's reputation ("As the grey friar").
- **Saved:** outfits with the belongings; the disguise worn, its quality, and where each persona is
  burnt with the reputation.
- **From review (10 December 2026):**
  - *Personal opinions* are kept per persona too (world/opinions.ts, `who`): what someone thinks of
    the grey friar, and whether they have met him, is apart from what they think of the wanderer.
    What people have told the wanderer of themselves is the wanderer's to know, whatever they wore.
    Seen through, what those about thought of the disguise joins what they think of the wanderer.
  - *Debts* are always the wanderer's own: on their own record and name, whatever they wore when
    they ran them up.
  - *Close looks* are also had by whoever serves the wanderer face to face at a place opened from
    the city view: a shopkeeper or stall-holder, an innkeeper, a tapster, the keeper of a den, and a
    teacher (once a wearing at each place).

## The medium batch (from review, 10 December 2026; built)

- **Word travels:** a deed is known at once where it was done (its city, or out in the country its
  region); the word reaches the wider circles in time: the region in two days, the kingdom in a
  week, the world in three weeks (world/reputation.ts, `pending`; saved). A disguise seen through
  takes the word of its deeds still on the way with it, as the wanderer's.
- **Rumour:** notable deeds are told of (`told`: the robber killed, the fire fought, the monster
  slain, the bout to the death won, the work seen to, and crimes: stolen from honest folk, broke
  into a house, set on someone, did murder, fought the watch, was caught smuggling). People in talk
  pass on up to two from this town in the last month, and the bigger ones (4 or more) of the region
  once the word has reached it: "They say the grey friar broke into a house in Onson." Of the
  wanderer's own, to their face: "They say it was you who killed a robber. Is it so?"
- **Spoken of on meeting:** a stranger who knows the wanderer for something (40 or more here) says
  so, once a day each, by what they are best known for (a hero welcomed, a warrior respected, a
  villain told to say their piece and go, a rogue watched; a rogue greets a rogue as one of their
  own).
- **The watch's questions** (`watchLooks`): once a day in each settlement a watchman within six
  tiles stops the wanderer: always when they are notorious here, and on a fifth of days when they
  wear a thin disguise (under 60) or carry stolen goods or contraband. He looks a disguise over
  more keenly than talk does (15 in a hundred more), knows a wanted face (an arrest), and searches:
  stolen goods and contraband are found unless the wanderer passes a hard Sleight of hand check;
  found, they are taken, and it is theft (or smuggling: a fine of twice what was carried) on the
  record, and an arrest. Nothing found: let go with a warning, and a little less thought of.
- **The underworld's work** (game/quests/templates.ts, `rogue`): rogues (a cutpurse, or one who
  fences stolen goods, runs with the smugglers or picks pockets) ask a wanderer known as a criminal
  (15 or more) for it first, and always have some: a parcel carried to a town unseen (contraband:
  the watch take it, if they find it), or small valuables bought, no questions asked. Done, it is a
  name as a criminal (not told of in the streets). Rogues ask a known villain too.
- **Shunned:** a known villain (40 or more, and more than as a hero) is refused by those who serve
  the public: inns and taverns will not serve them, and no notice on a board may be taken.
- **The arena:** its prizes are raised by up to half by a name as a fighter there (the crowd it
  draws), and a renowned fighter (60 or more) may challenge the champion with two fewer wins.
- **The gates of the deep:** where a city of the deep would bar the wanderer, one renowned there as
  a hero or a fighter (60 or more, above any bad name) may give their name and be let in; a
  notorious one pays half again to bribe the wardens.
- **The journal** has a page of the wanderer's name: what they are known for here and by place,
  word still on its way, each disguise's name, where they are wanted, and what people tell of.

## Stage R3: the inventory screen (built)

`screens/inventory.ts` and `screens/views/InventoryView.vue`, checked in the browser.

- **Tabs** (1 to 4): On you, Bags, Nearby, Outfits. The chosen thing is always shown beside them.
- **On you:** a body diagram over a figure: head, face, body, belt, legs and feet down the middle;
  the right hand, arms and hands on one side; the left hand (or both hands), the back and what
  hangs from the belt on the other; jewellery beneath. Each part lists what is worn there, outermost
  first. Dropping on a part wears, on a hand holds, on the back carries, on the belt hangs.
- **Bags:** each bag and pack with its room, weight and straps, and an "Empty it out" button.
- **Nearby:** the ground and furniture about, each with "Take all" (marked when any of it is a
  household's, since taking it is theft).
- **Filters and sorting** (Bags and Nearby): All, Weapons, Clothes and armour, Food and drink, Tools
  and gear, Goods and books; sorted as packed, or by name, weight or worth.
- **Details:** what it is, its weight, room, size, condition, soil, fit, uses and worth; whose it is
  (theirs, stolen); what it gives worn (the parts and layer, warmth, armour, rain, wind, sun, warm
  when wet), in the hand (skill, cut, thrust, bash, reach, seconds, parry, block) or shooting (range,
  seconds); and how it compares with what it would replace (worn things in the same layer on the
  same parts; a weapon against the one in hand).
- **Quicker actions:**
  - Ctrl or Shift and a click chooses several things (all carried, or all lying about); then take
    them, drop them, or put them in a bag, together. Escape chooses none.
  - Take out any number from a stack.
  - A right-click opens a menu of what can be done with a thing.
  - A thing put down beside (not underfoot) says on which side, rather than a second "Drop".
