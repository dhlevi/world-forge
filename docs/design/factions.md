# Factions

*Design agreed 10 December 2026 (from review). Stages F1 and F2 built the same day.* This
takes up npcs.md, Reputation (Factions) and works beside reputation.md: reputation is what the
wanderer is known for in a place; a faction's standing is what that group thinks of them.

## Decisions taken

- **Every group that can exist:** social standing, professions and the guilds of the towns, the
  towns, regions and realms, the faiths, the orders, a realm's rebels, hidden cults, the beggars,
  the thieves, the watch and the outlaws.
- **Standing** with each starts neutral and moves with what the wanderer does for or against its
  people. A good name in a city does not make a faction that hates the wanderer trust them.
- **Rivalries and wars** between factions make their people distrust, or come at, one known to
  belong to an enemy. Graded: distrust and refusal first; at war and hated (-60 or worse), those
  who know of the membership may attack on sight. A secret membership is known only if exposed.
- **Secret factions** (cults, thieves, assassins, rebels): only fellow members know one another.
- **Many memberships**, for the wanderer and for everyone else; a person's opinion weighs the
  wanderer's standing with each of their factions, beside their own dealings and the wanderer's
  reputation.
- **Joining:** born into some; by asking at a faction's house on its terms; the secret ones by
  invitation; and through work.
- **Rebels** come from a realm's history: a ruling house that took the throne by force, a war, or
  poverty.
- **Two stages:** F1 below; F2 brings people of warring factions fighting one another in the
  streets, faction work (quests of their own), and ranks.

## Stage F1 (built)

`world/factions.ts` (the book of standings and memberships), `game/factions.ts`
(`session.factions`); the worker gives each resident their people's faith and the order whose house
they live in (`PlacedPerson.faith`, `.order`), each order's house its key (`SitePlace.order`), and
each realm its rebels (`RealmNode.rebels`); `factions-test.ts`.

- **Who belongs to what:**
  - *Social standing* by means: the destitute, the common folk, the well-to-do, the gentry and
    nobility.
  - *Profession* by trade (clergy, scholars and clerks, healers, merchants and traders, craftsfolk,
    victuallers, soldiers, farmers and herders, seafolk, labourers, players and minstrels, hunters
    and foresters), and in a town or city its *guild* (for the trades that keep guilds).
  - The *town*, *region* and *realm* they live in; their people's *faith*; the *order* whose house
    they live in (secret for the secret orders).
  - In a settlement: *the watch*; *the beggars*; *the thieves* (cutpurses, fences, smugglers:
    secret); in a town or city one grown person in a hundred belongs to its *hidden cult* (secret);
    in a realm with rebels, some of its poorer folk (up to six in a hundred at full unrest) are
    *rebels* (secret).
  - Robbers and footpads are *outlaws* of the region, and nothing more.
- **Rebels:** a realm whose house took the throne by usurpation, conquest or rebellion within two
  centuries ("the friends of" the house put down), or at war ("the Peace Brotherhood"), or among
  the poorest ("the Free Companions"); unrest from how recent and how bad (43 of 327 realms in the
  default world).
- **Standing:** -100 to 100 with each, each deed fading by half in 180 days. In words: hated,
  disliked, mistrusted, neutral, well thought of, trusted, honoured.
- **What a person thinks of the wanderer** adds 0.6 of their factions' view to their own regard and
  the wanderer's reputation (game/reputation.ts, `attitude`). The view: their factions' standings,
  weighed by kind (a cult 1.5; an order, the thieves or the rebels 1.3; the watch and the outlaws 1.2;
  a guild, a faith or the beggars 1; a profession 0.6; social standing and the town 0.5; region and
  realm 0.4); 12 more for each faction they share with the wanderer (not region, realm or standing;
  25 at most); 35 less for each of theirs at war with one the wanderer is known to belong to, and 10
  less for each rival.
- **Rivalries and wars:** the watch against the thieves, the outlaws, the rebels and the cults; a
  realm against its own rebels, and against the realms it is at war with (rivals, or allies, as the
  realms stand); the nobility against the rebels; knights against assassins and thieves; a cult a
  rival of the faith; one pair in six of a town's guilds rivals, and the merchants' guild of the
  thieves; one pair in ten of towns rivals.
- **Hostility:** once a day each, one of a faction at war with one the wanderer is known to belong
  to, who thinks them hated (-60 or worse) and is within eight tiles in sight, comes at them: the
  watch to arrest; soldiers, rebels, outlaws, cultists and the orders of arms (knights, mercenaries,
  assassins, hunters) to kill; the rest with fists.
- **Deeds:**
  - A crime against a person, seen or told by them: their factions think the worse of the wanderer
    (assault 15, theft 10, murder 40...; their close factions in full, profession, standing, faith
    and town by half, region and realm by a quarter), and the watch the better, by three tenths, for
    a deed against thieves, outlaws or cultists.
  - Theft from a household, seen: the household's factions, 8.
  - A robber killed: the outlaws 15 the worse, the watch 5 the better.
  - Work done (a quest's pay): the giver's factions (a person's, or a place's: a guildhall's guild,
    an order's house its order, a temple the faith of the town, the town hall the town) by the
    quest's regard (5 at the least), and it counts as work for them.
- **Joining:**
  - *Born:* the standing of the wanderer's birth, their home town (and its region and realm, once
    the home's place is known), their people's faith, and the professions of their past (and the
    thieves of their home town, for a thief's life).
  - *Asking* (a place's menu, in the city view): at a guildhall its guild (50 copper, and 20 in one
    of its craft's skills), at a temple its faith (10; one faith at a time: forsake the old first),
    at an order's house its order (80; not the secret ones), at the town hall the town as a burgess
    (100, and well thought of there). A standing of 25 or more waives the fee and the terms; any
    standing below nothing bars it.
  - *Invited* (secret factions): one of them, met in talk, asks the wanderer in quietly when the
    wanderer's standing with them is 30 or more, or they think well of the wanderer (50), or (the
    thieves) the wanderer is known as a criminal (30).
  - *Through work:* three pieces of work for a faction and a standing of 25 bring an invitation.
  - Invitations are answered, and memberships left (a faith forsaken), on the journal's page of the
    wanderer's name. Leaving costs 20 standing.
- **Secret signs:** a fellow member of a secret faction makes its sign on meeting the wanderer, once
  each. A secret membership is exposed when the watch find stolen goods or contraband on a member of
  the thieves; then the watch know them for a thief.
- **Effects:** strangers' regard (above); prices (a fellow of the keeper's guild pays a tenth less, a
  member of the town's merchants' guild a twentieth; the merchants' standing moves prices by up to a
  tenth); work (one whose factions think the wanderer -30 or worse asks nothing; a fellow is the
  readier to ask); the law (sentences lighter or heavier by up to a quarter by the watch's standing);
  knocking at doors (a third of the household's view).
- **Shown:** the character sheet lists the factions the wanderer belongs to; the journal's page of
  their name lists memberships (with Leave or Forsake), invitations (Join or Decline) and the
  standings of note with others.
- **Saved:** standings, memberships, invitations, work counted (`factions`).

## Stage F2 (built)

In `game/factions.ts` and `world/factions.ts` (ranks), with the factions' work in
`game/quests/templates.ts` (`faction`), the fence in a talk (game/conversation.ts), and stolen goods
known in their own town (screens/shop.ts, `Item.stolenAt`); `factions-test.ts`.

- **Unrest moves** (`unrest`): a realm's rebels' unrest is what its history gave it, a fifth more in
  a failed harvest (0.8 of a usual one or worse: game/realms.ts) and a tenth more in a war. A realm
  with no rebels at the start gets them, "the Hungry" (for bread, and an end to the lords' taxes),
  when hunger and war raise its unrest to a quarter. The share of its poorer folk who are rebels
  follows the unrest.
- **The factions' quarrels** (`incidents`), once an hour in a settlement, within 25 tiles of the
  wanderer:
  - a brawl between people of two rival guilds (8 in a hundred hours, where two such are near each
    other): "an old quarrel between the guild of healers and the guild of victuallers";
  - the rebels falling on one of the watch, a soldier or one of the rich (12 in a hundred hours at
    full unrest): "For the friends of House Ash!";
  - the rebels' cause chalked on the walls overnight, told in the morning (once a day, half the
    unrest in a hundred).
  People fight one another with fists (world/strife.ts); the watch near by break it up. One fellow
  of each side's factions near by joins in.
- **Taking sides:** the wanderer striking one of two people at blows has taken the other's side:
  the other's factions think the better of them (8), as well as the crime the blow may be.
- **Ranks:** each membership has a rank, earned by work done for the faction and a standing with it:
  the second rank at 3 pieces of work and 30, the third at 8 and 50, the fourth at 15 and 70. Names
  by kind: a guild's apprentice, journeyman, master and warden; an order's novice, sworn member,
  officer and commander; the thieves' runner, hand, fingersmith and master thief; a cult's seeker,
  initiate, adept and hierophant; the rebels' sympathiser, sworn, captain and leader; a faith's
  layman, devout, lay elder and pillar of the faith; a town's burgess, common councillor, alderman
  and elder; otherwise member, trusted, respected member and elder. A new rank is told.
- **What a rank gives:** a master of a guild pays a fellow of it three twentieths less (a journeyman
  a tenth); a master of the town's merchants' guild a tenth less everywhere in town (a member a
  twentieth). An officer of an order (not a secret one) is given its arms: a fine sword with the
  order's mark. A hand of the thieves may sell stolen goods to any fellow thief, and a fingersmith
  is paid more for them.
- **The factions' work:** a fellow of a faction the wanderer belongs to asks its own work before any
  other (and is readier to ask): the guild's goods carried to a fellow of the trade in another town
  (a guild or a trade); an order's charge to put down beasts troubling the country (an order); food
  for the poor of the faith (a faith); a rite at an old place, told of to no one else (a cult); the
  rebels' word carried to friends in another town (contraband: the watch take it if they find it,
  and the wanderer's membership of the rebels is then known). Done, it counts as work toward a rank.
- **Fences:** one who fences stolen goods (and, to a hand of the thieves or better, any fellow thief)
  buys the wanderer's stolen goods in talk, quietly, for two fifths of their worth (eleven twentieths
  to a fingersmith or better). Honest merchants will not buy a thing stolen in their own town ("They
  know whose that is: it was stolen here"); elsewhere they do not know it.
- **Shown:** each membership's rank on the journal's page.
- **Not yet:** a faction's people taking sides in the wanderer's own fights; ranks that lead a
  faction's people (a rebel captain's band); assassins' contracts.
