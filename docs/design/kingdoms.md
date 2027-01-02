# Kingdoms

Design and as built: stage 5 of [values.md](values.md). Backlog N71.

## Decided (1 January 2027)

- **One way of ruling for every realm,** those of the world and the player's. So a town taken, or a crown inherited, comes with somebody who holds it already.
- **Those who hold the towns** are honest, true or skimming by what they hold to. The player may set over a town a companion, a husband or wife, or grown children.
- **Laws:** a handful, each of which can be seen to do something: taxes, conscription, magic, the gods, the courts. To be made more of, once the ground is laid.
- **When a ruler dies,** a weak or disputed heir may mean war, with towns taking sides: by how the crown was won, how true those who hold the towns are, and who was passed over.

## As built (N71, 1 January 2027)

`rules/realm.ts` (numbers and words), `game/war/rule.ts` (`session.rule`), `game/story/crown.ts`; `scripts/kingdoms-test.ts`.

**A ruler.** At first the atlas's own (`RealmNode.ruler`, from core `lore/realm.ts`, `rulerNow`). Each month one may die, by age, or, where they are chosen, go out after six years. Another follows, and is kept in the save. One in three
changes a law, by what they hold to. A league has a council, and no ruler.

**Who holds a town.** In the world's realms this is worked out from the town and the year, and not saved: a new one each six to sixteen years. Nobody holds a village. A town the wanderer takes keeps
the one it had, who is not very true at first; from then on they are saved.

**Laws** (`Laws`), and where each is felt:

| Law | Is | Felt in |
|---|---|---|
| Taxes | light, fair, hard | how a town does; a homestead's tax (0.7, 1, 1.5) |
| The army | none, some, one from every house | the size of armies (0.65, 1, 1.45); how a town does |
| Magic | let be, the town's custom, forbidden | what each school is there, and so the law and the witch-finders |
| The gods | any, the town's custom, one | whether preaching another is a crime |
| The courts | mild, as they were, harsh | every sentence and bribe (0.65, 1, 1.5) |

As the world is made, only taxes differ. What is out of the way is told on coming to a town, and by those asked of the realm.

**One's own realm,** in the window for soldiers (Shift+J).
- *Those who hold the towns:* how true and how able, in words. The books can be looked at (30 copper), which shows what has been kept back; they can be made to pay, sent a gift from the treasury, or have the town taken from them. Any town can be given to
  a husband or wife, a grown child, a brother or sister, a companion (who leaves the company), or one of the place. One with nobody brings in about half, and frets.
- *The law:* before one is changed, those who hold the towns say what they think of it. It changes how true they are, and the temper of every town.
- *Each week,* how true they are moves toward what they are by nature, by the laws, and by kin and liking. Under 24, they may open the gates to whoever had the town before. They age and die.

**When a ruler dies.** In the world's realms the chance of two sides is from unrest and from how true those who hold the towns are. If it comes to it, up to six in ten of the towns make *the True Kingdom* of it, at war with the rest.
It ends as any war does: by conquest, or a peace.

**When the wanderer's crown passes** (heirs.md): the chance is from having been won by the sword (less each year, for twenty), each child passed over who minds it, no heir named, one not of age, those who hold the towns, and suddenness. The window for handing it on says how it
stands and why. With a rival, the towns that go over are theirs, and there is a war. With none, they go back to the realm they were of.
In the years between, the realm is ruled as it was, and its army goes where it likes.

**Nobody to follow:** in a new life in that world, the ablest of those who held its towns has the crown, and about half of the rest go back to where they were. A new life now also keeps whose each town is, which it did not before.

F8, Who rules here.

Not built: meeting a ruler or a governor in person; the wanderer as one of those who hold a town for somebody else; asking a ruler to change a law; the village of one's own in one's own realm; a law's effect on prices of single goods.
