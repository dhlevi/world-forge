# Alchemy: what plants, ores and salts do, and potions made of them

Every plant, mineral and animal part the wanderer can gather or buy has effects of its own. Eaten
raw, a few act a little; worked by an alchemist, their effects are drawn out, combined and
concentrated into potions, oils and thrown things. Read it with [crafting.md](crafting.md) (the
recipes, the window and the benches it shares), [magic.md](magic.md) (the magical effects and
states it shares), [illness.md](illness.md) (immunity, which poisons follow), [survival.md](survival.md)
(food and drink) and [fieldcraft.md](fieldcraft.md) (gathering).

**Status: vision (11 December 2026), from the player's notes.** To be designed in detail after
crafting and magic are built (the order decided 11 December 2026: crafting, magic, alchemy,
religion, then weather and the world). Numbers below are proposed.

## What exists

- **The field guide** (`packages/core/src/nature/flora.ts`): the trees, shrubs, herbs, fungi,
  vines, grasses and water plants of each country, with their uses written out (food, medicine,
  poison, timber, dye, craft, magic) and their seasons.
- **Gathering** herbs, roots, berries and mushrooms, and a generic `herbs` item and `potion` item.
- **The skills** Alchemy (Intelligence, Wisdom) and Herbalism (Wisdom, Smell).
- **Illness** with immunity racing the disease (`actors/illness.ts`), the pattern for poisons.
- **Venom** from beasts (an item), salt (a good and an item), the mines and caves below the land,
  and alchemists' stills in the towns (the guild of alchemists posts work for mushrooms).

## The vision (from the player, 11 December 2026)

### Ingredients have effects

- **Every ingredient has one to four effects:** plants by the regional flora, and ores, salts,
  earths, animal parts (venom, gall, horn) and the like. Effects are of kinds such as healing or
  harming, poison or toxin, a trait or skill raised or lowered, warmth, sleep, wakefulness, sight in
  the dark, and magical effects (shared with [magic.md](magic.md)).
- **Each effect has a strength,** and most ingredients carry some **toxicity** of their own.
- **Eating an ingredient raw** applies a minor form of one of its effects (the strongest, or one
  chosen by chance), with its toxicity. Alchemy combines and concentrates the effects into potions.
- **Knowing what an ingredient does** is learnt. Herbalism tells the effects of plants (more of
  them, and more surely, at higher skill), eating it raw reveals one, and alchemy at the bench
  reveals the rest. A book of herbs or of alchemy teaches some. What is known is kept per
  ingredient in the journal.

### Making potions

- **The base sets what is made:**
  - **Water** dilutes: it weakens the effects, and the poison and toxicity with them.
  - **Alcohol** (spirits, strong wine) keeps or improves the good effects, and raises toxicity.
  - **Oil** is not drunk: it coats a weapon or armour, and puts its effects on the item and on what
    it strikes (a blade oil against a monster's kind, a poison on an arrow, an oil that keeps off
    the cold).
- **The work** (Alchemy, at a still or an alchemist's bench for the harder work; a fire and a pot
  for the simplest): ingredients ground, steeped, boiled and distilled with the base. Effects shared
  by two or more ingredients are drawn out and strengthened; effects found in only one are weakened
  or lost. The roll and the bench set how strong and how pure the result is.
- **Potions to drink** apply their effects for a time. **Potions to throw** carry harmful effects
  and break on what they strike: in a flask, a clay pot or a grenade (a pot of oil and a fuse, or a
  powder that bursts), harming those it strikes and those near.

### Toxicity, drink and poison

- **Toxicity builds up** in the body as potions and raw ingredients are taken, and falls over hours.
  High toxicity brings inebriation (the same state as strong drink: unsteady, slow, bold, sick),
  then vomiting and senselessness, and at its height it kills.
- **Inebriation** is shared with ale, wine and spirits, which do not yet make anyone drunk.
- **Poisons are of types** (proposed: blood, nerve, gut, and the paralysing venoms), each with its own
  course: some act at once, some over hours as an illness does.
- **Immunity to a poison** grows by taking it in small doses and surviving it, as immunity to an
  illness does, and fades over weeks. Each poison type has its own immunity.

### Where ingredients come from

- **Plants** are gathered where they grow, in their season, by the regional flora (the same field
  guide the world is built with), and dried to keep.
- **Salts and ores** are mined in the mines and caves (Mining, with a pick), found in seams and
  outcrops, or bought at alchemists' shops and apothecaries.
- **Animal parts** come from butchery and the monsters: venom, gall, blood, horn, scales.

## Proposed for the design stage

- **Ingredients as data:** an effect table (id, kind, what it does, how long, how strong at each
  potency) and an ingredient table (id, its effects with strengths, toxicity, where found, value).
  The field guide's plants are matched to ingredients by name and by their written uses, so every
  plant the world names has effects.
- **Potions as items** with a list of effects and strengths, a base, a toxicity and a name made
  from their strongest effect ("a strong draught of mending", "a weak oil of frost"). The same
  ingredients and the same roll give the same potion, so a recipe once found can be made again.
- **Prices** follow the effects and their strength, so a strong potion sells well at an
  apothecary, and dangerous ones only to a fence.
- **The alchemists' guild** buys and sells ingredients and potions, teaches the craft, and posts
  work.
- **Law:** poisons are against the law in many realms; carrying or selling them is a crime where
  it is, and poisoning a person is murder if they die.

## Open questions

- The final list of effects, and which are shared with magic.
- Whether ingredients keep their potency fresh or dried, and how long they last.
- How immunity to poison interacts with healing potions and illness.
- How much toxicity a body bears before it kills, by Constitution and size.
- Whether grenades are alchemy alone, or need the smith (a cast pot) or black powder (which may not
  belong in the world).
