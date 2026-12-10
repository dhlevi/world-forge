# Reputation, disguises and outfits

*Design agreed 10 December 2026 (from play and review). Stage R1 built the same day; R2 and R3 to
follow.* This takes up npcs.md, Reputation (standing with places, disguises) and replaces its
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

`world/reputation.ts` (the store and its arithmetic) and `game/reputation.ts` (`session.reputation`:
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
    up to a sixth for a known hero. (Questioning and searching by the watch: later, with R2.)
  - *Prices:* a known trader buys up to a twentieth cheaper and is given up to a tenth more for used
    things; a known criminal pays up to a tenth more (merchants watch their goods); a feared villain
    is given up to a twentieth off. Trade goods are only ever made dearer by a name (never cheaper,
    nor sold dearer), so that a stall's price to buy stays above what it gives.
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

## Stage R2: outfits and disguises

- **Outfits:** a named set of worn things (and what is held, if wished), saved on the character.
  Putting one on takes the time of each change; what is missing is said, and the rest put on.
- **A disguise** is an outfit marked as one, with a name for the persona ("the grey friar"), a manner
  (a trade it claims), and changes the outfit cannot make (hair, beard, a face kit). Its quality is
  a Disguise check when it is put on: fitting clothes, a hood or mask, and a disguise kit help; a
  body hard to hide (very tall or short, a kind of people rare here, a famous scar) and a reputation
  far known hinder.
- **Holding it:** a witness to a crime, the watch who look the wanderer over, and anyone who talks
  with them at length test it (their notice, how well they know the wanderer: kin and friends see
  through it soonest; light and distance help). Arrest or being knocked down always exposes it.
- **Its name:** while it holds, deeds are the persona's, with its own reputation at each level and
  its own wanted record. Exposed, its reputation joins the wanderer's where it is exposed (that
  city, region and kingdom), and it is burnt there.

## Stage R3: the inventory screen

- **Tabs:** On you (the body diagram and what is held and hung), Bags, Nearby, Outfits.
- **The body diagram:** a figure with slots (head, face, neck, body, arms, hands, belt, legs, feet,
  back, each hand); dragging onto a slot wears or holds; layers shown by slot.
- **Filters and sorting:** by kind (weapons, armour, clothes, food and drink, tools, goods), and by
  name, weight or worth.
- **Details:** comparison with what is worn in the same place, warmth and protection, fit,
  condition, soil, worth, and whose it is (theirs, stolen).
- **Quicker actions:** take all from a container, stow or drop many at once, split a stack by a
  chosen amount, and a menu on right-click.
