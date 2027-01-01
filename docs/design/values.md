# Values, and the life that stands on them

Design, from play and the player's answers (1 January 2027). Backlog N67 to N71.

## The order

| Stage | What | Backlog |
|---|---|---|
| 1 | **Values for everyone:** what people hold to, and so what they make of what is done. **Built** (below). | N67 |
| 2 | **Courtship, marriage and a household,** for anyone and not for rulers only. Adults only. | N68 |
| 3 | **Settlements:** from the hamlet by a homestead to a village and a town, run from a council at one's own hall. | N69 |
| 4 | **Heirs, and retiring:** playing on as one's child, grown, or as one adopted. | N70 |
| 5 | **Kingdoms:** a council, people set over towns, laws, succession. | N71 |

Ruling is built from the bottom up. A kingdom is several settlements too many to run oneself, so others are set over them, and how honest they are
comes from their values.

## Decided (1 January 2027)

- **The player decides; the character may mind.** Nothing is forbidden. The wanderer has a conscience that says so, weighs on the mood, and goes
  quiet by use. Where their faith is against a thing, piety goes down.
- **Companions change** with what they see done, and by talk.
- **Dying with no heir** depends on the realm. One won by the sword is likelier to break up. Others may have a crisis over who follows, or risings
  that pull them apart; or somebody else takes the crown, and can be met by the next character. (Stage 5.)

Proposed, not yet decided: years passing when one retires or dies with a young heir; a steward for ordinary days.

## Stage 1, as built (N67, 1 January 2027)

`rules/values.ts` (numbers and words), `game/wanderer/conscience.ts`, `game/party/party-mind.ts`; `scripts/values-test.ts`.

**Seven values,** each from 100 for to 100 against: honesty, mercy, law, loyalty, faith, glory, gain. They come from a person's nature and trade, with a
little chance, and are not saved, but for what has changed them. Each deed has a weight on each. One who is against a value is pleased by what
offends one who is for it, though by less.

`session.did(deed)` is the one way in: the conscience first, and then the company.

**Companions.**
- Past 45 to either side, a value is a thing they are said to care for, with their tastes (the wild, a full pot, good work) as before. New are those
  on the other side: being feared, nobody's law, quick fingers, themselves, being left alone by the gods.
- **Lines.** Something they think badly enough of is over a line. They say so once. A second time within sixty days, or something bad enough, and
  they go: at once where it is safe, else at the next settlement. They cannot be talked out of it.
- **Before it is done,** they say so, in the company's window and over one at the wanderer's mercy. Some are keen.
- **Changed.** Each deed seen moves them a little toward it, the more the better they think of the wanderer. In talk, "Talk to them about right and
  wrong" (Persuasion, every three days). Sixty is the most anyone is moved. The party's window says how they have changed.

**Others.**
- Townsfolk who see a crime, or know the wanderer's name, mind it by what they hold to. One with no love for the law looks the other way at theft,
  burglary, trespass and smuggling, unless it is their own house; never at blood, and never the watch.
- The greedy and the crooked of the watch take a small bribe.
- A warlord's captains are as true as their loyalty, and mind what is ordered. A ship's hands take piracy by their values.

**The wanderer's conscience** starts from the life before (a thief has less of one) and a choice at creation: tender, like most, hard or silent. Older games
have the usual one. A deed it minds is told once in six hours and costs up to 7 of mood for two days. Each time it minds less. Doing better mends
it, more slowly. The character sheet tells how it stands, and can silence it.

**Faith.** Theft, cruelty, extortion and betrayal are judged by the tenets that speak of them (pacifism, charity, sacred law, rebirth and others), and burning people
out by every faith.

F8, Right and wrong: a deed as everyone by would take it, without doing it.

Not built: townsfolk changed by what they see; companions trying to change the wanderer; values in quests, and in who will hire or marry whom.
