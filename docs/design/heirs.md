# Heirs, and retiring

Design and as built: stage 4 of [values.md](values.md). Backlog N70.

## Decided (1 January 2027)

- **Having children** is both a choice and a chance: settled between the two of them, or by nights spent together. Draughts make it likelier, or less so.
  Anyone may take a child in.
- **Bringing them up** depends on how much one is there. At home there are choices, and things they ask. Away, whoever minds them decides. A husband or wife who is minding
  children will not go on the road, unless somebody else has them, or they are given up, at a risk. Being away, or losing them, comes back later.
- **The years between.** One who retires early has the years lived through properly: wars, towns, prices.
- **Who follows:** whoever was named; or whom the husband or wife would have; or the eldest. One passed over who is not close to the wanderer minds it.
- **What passes:** the land and any title to the heir; coin shared among all the children; belongings; some of the name, good and bad; and enemies.
- **One who has retired** lives on at home, can be talked to, grows old and dies.
- **Dying with no heir** depends on the realm ([kingdoms.md](kingdoms.md)).

## Run 1, as built (N70, 1 January 2027): children

`rules/children.ts` (numbers and words), `game/home/children.ts` (`session.children`), `screens/family.ts`; `scripts/children-test.ts`.

**How they come.** To a man and a woman married to each other and living as such, the mother from 18 to 46, where the game includes attraction. Each night together has a chance: 0.6 in a hundred with
nothing settled, 3 if they are hoping, hardly any if they are careful; less past thirty-five. An evening in counts for one and a half. Asked, a husband or wife may say not yet. It is nine months. Told
after six weeks, by letter if the wanderer is away. From the fifth month a wife will not travel, and goes home. The wanderer may be the one to bear it. Nobody dies of it, and none is lost.

**Draughts.** Two effects of alchemy: quickening (hawthorn, date palm, wild wheat) and no consequences (juniper, feverfew, water lily). Ten days to each point of strength. Apothecaries sell both.

**Taken in.** A temple has up to three in its care each month, from one to eleven years old. For 30 copper, by one of twenty-one or more who has somewhere for them to sleep.

**Who minds them,** under twelve: the husband or wife; the wanderer, who must be at home (gone two days, the neighbours take the child in, and say so); the husband's or wife's people, if living and on
terms; a nurse, for 45 copper a month, out of the jar or the purse; or the temple, for good. If the two of them part, children go with whoever minded them, and come back with them.

**Brought up.** At three, six, nine and thirteen something is to be settled: what they are told at night, their schooling, what is done when they hit somebody, and a trade. The wanderer settles it at home. After sixty
days, whoever minds them does, by what they hold to. At home they also ask things (ten so far, each once). An afternoon with them, or a lesson in something the wanderer is good at, once a day.
It goes into three things, kept for when they are grown: what they hold to (the seven values, from both parents and from this), what they have begun to learn, and what they make of the wanderer, which wears
off after twenty days apart.

**Given up,** they may do well, or have it hard, or run away. It is not heard of. They can be sent for, if they are still there. From fourteen they may come to find out why.

**Staying at home.** A month, or a season, at a homestead with a house, until something wants settling. The world goes on by the day.

The family's window is opened from the homestead's, or in talk with a husband, wife or child. Children are about the house, and can be talked to. F8, Children.

Not built: the nurse as a person; a child at the wanderer's side on the road; children taken by enemies; what a grown child does of their own; a cradle.

## Run 2, as built (N70, 1 January 2027): handing it on

`rules/heirs.ts` (numbers and words), `game/home/kin.ts` (`session.kin`), `game/story/heirs.ts`, `screens/heir.ts`; `scripts/heirs-test.ts`.

**When.** Retiring is in the family's window, at home or in a town: now, or when the heir is of age (eighteen), or five or ten years after. Dead, the wanderer's window offers it beside a new life.

**Who.** Any child not given up. Named in the family's window; else the one most like the husband or wife in what they hold to, if there is one living; else the eldest.

**The years between** (`years`) go five days at a time, with nothing of the map or the body. Sickness, realms, campaigns, markets, great foes, world-enders, rivals, the homestead, the settlement,
the marriage and the children all go on. Taxes are taken as paid. Trade between markets and harvests are left out until play begins again. Once a year what has changed is looked at, within 400 km, and made into a line: births, callings, towns taken,
wars, foes, what fell. People may die of age. Sixteen years took 12 seconds on the slow test machine, in a world of 7,800 towns.

**The new life** (`succeed`) is a save made from this one, with another in the wanderer's place. It takes the old save's place in the list.
- *Passes:* land, buildings, beasts, ships, camps, maps, a settlement and how it stands; a crown and its army; coin (purse, jar and bank) in equal shares; 35 in a hundred of a good name and 45 of a bad one; 45 in a hundred
  of what anyone thought who thought strongly (a robber's grudge, a friend); soldiers' grudges; rivals.
- *Ends:* crimes, work in hand, companions, memberships, debts to the houses, vows, spells, bargains with the fey, the marriage.
- One who retires leaves their things in a heap by the door of the house. The dead lie where they fell, with what they had on them, and their purse.

**The heir.** Traits half from the parent and half by chance (an adopted child's all by chance), and one or two points by calling. Skills from what they learned. Reads if schooled. Conscience from what they were brought up to. Sets out with the gear of their calling.

**Their people.** Parents live at the homestead, if it has a house. An hour's advice a day teaches what they were good at, to a little short of what they knew. They die by the year, seldom under sixty.
Brothers and sisters passed over, fourteen or more, who thought less than 40 of the parent, come within five months to say so, in a town. Given a third of one's coin, or a place (Persuasion), it is settled. If not, they tell the watch of some town that it was stolen.

F8, Children: a brother or sister comes about it.

Not built: brothers and sisters as people to be met; the old wanderer asked along; a grave; the fields kept sown.
