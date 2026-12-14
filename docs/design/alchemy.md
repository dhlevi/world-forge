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

## Decided (14 December 2026)

- **Every plant its own ingredient:** each plant of the field guide (95) is an ingredient of its own,
  gathered where it grows in its season, with effects drawn from its written uses; besides them, a
  set of minerals and salts, and the parts of beasts.
- **Fresh is best, dried keeps:** a fresh plant is at full strength and spoils within days; dried
  (on a rack), it keeps for months at three quarters of its strength. Minerals keep for ever.
- **Black powder exists:** an alchemist's bursting powder (saltpetre, sulphur, charcoal), for
  grenades that burst, besides flasks and fire-pots (stage A3).
- **Four stages:**
  - **A1, ingredients and knowing them:** the effects, every ingredient's effects and toxicity, the
    ingredients gathered (the local flora, by Herbalism), bought (minerals and the rest, at the
    apothecary) and butchered, eaten raw for a little of one effect, knowledge of their effects (by
    Herbalism, by eating, at the bench) kept and shown, drying, and the body's toxicity.
  - **A2, brewing:** the bench and the still, water, alcohol and oil as bases, potions made from
    the effects ingredients share, drinking them, toxicity at its height, and drunkenness (ale,
    wine and spirits too).
  - **A3, poisons, oils and thrown things:** poison types and immunity to each, oils on blades and
    armour, flasks, fire-pots and black powder grenades, and the law on poisons.
  - **A4, the world's alchemy:** minerals mined and found below, the apothecaries' and the guild's
    trade, prices by effect, teaching, and real ingredients for spells (in place of the pouch of
    reagents).

## Stage A1: ingredients and knowing them (14 December 2026)

- **The effects** (`rules/alchemy.ts`, `ALCH_EFFECTS`): the verbs of alchemy, each good or ill, with
  what it does at a strength (1 to 5) eaten raw, and later in a potion: mending (wounds close),
  staunching (bleeding stops), easing pain, cooling fever, soothing the chest, settling the gut,
  purging, cleaning wounds (infection), drawing venom, nourishing, quenching, warming, cooling,
  sleep, waking (tiredness lifted), calming, courage, sharpening the mind, keen sight (in the dark),
  strengthening, visions, warding against curses, and the ill ones: sickening (vomiting), toxin
  (harm within), numbing (slowed, the hands clumsy), blistering, and madness. Several are shared with
  magic's states (warmth, dark sight, haste).
- **The ingredients:** every field-guide plant, its effects worked out from its written uses (its
  medicine, poison, food and magic lines, by the words in them: "bleeding" staunches, "fever" cools
  fever, "kill" is a strong toxin, "numbs" numbs), one to four effects each, with strengths, and
  toxicity from its poison line; a short list of hand-written effects overrides the words where they
  mislead. A plant's ingredient is the part used (willow bark, foxglove leaves, a handful of yarrow,
  fly agaric caps). Besides: minerals and salts (salt, lime, sulphur, saltpetre, alum, chalk,
  charcoal, copper green, quicksilver, cinnabar, iron filings, amber) bought at the apothecary; and
  beasts' parts (venom, scales and the rest) as they come.
- **Items:** a fresh plant ingredient (perishable: four days at 15 °C), the same dried (half a year,
  three quarters of its strength), and minerals (they keep). Each carries its ingredient, and stacks
  with its own kind.
- **Gathering:** gathering on the land with Herbalism the better skill (game/camping/food.ts) brings
  handfuls of the plants that grow in the region and are in season (the worker tells the local
  flora: `flora`), the common more often than the rare, more and rarer with skill, in place of the
  generic healing herbs (still given as before where the flora is not known).
- **Knowing:** what is known of each ingredient is kept on the wanderer (`Alchemy` component): its
  effects, in order (the first is its strongest). Herbalism tells a plant's effects as it is
  looked at (one known at 10, two at 25, three at 45, all at 65); Alchemy a mineral's the same way;
  eating it raw tells the effect felt. Shown on the item and in the journal (an Ingredients page).
- **Eating raw:** an ingredient eaten raw gives one of its effects at a fifth of its strength (its
  strongest, or a toxin first if it has one), and its toxicity; a dried one less. It takes a minute.
- **Toxicity:** the body bears toxicity (0 to 100, on the `Alchemy` component), falling by a fifth an
  hour; past 30 the stomach turns (a chance to vomit, food lost), past 60 sickness and weakness, past
  90 senselessness, at 100 death; Constitution adds to what is borne. Potions and drink build on it
  in A2.
- **Drying:** fresh ingredients hang on a camp's drying rack beside meat and fish, and dry in 12
  hours of dry weather (game/preserving.ts).
- **Tests:** `alchemy-test.ts`.

### Stage A1, as built (14 December 2026)

- **The matter** (`rules/alchemy.ts`): 27 effects (`ALCH_EFFECTS`), and the ingredients
  (`INGREDIENTS`): the 95 plants of the field guide (effects by the words of their uses, `fromUses`,
  or by hand for 38 of them, `BY_HAND`; a plant with no use but timber, dye or craft has a weak
  staunching or nourishing; the part named by the plant's kind: bark, berries, leaves, caps, or the
  herb itself), 12 minerals, and 5 beasts' parts that are items already (venom, antler as
  hartshorn, scales, teeth, claws; salt, lime and charcoal are minerals that are items already).
  Toxicity of a dose: 8 for each point of a toxin, 4 for each point of another ill effect, 2 for a
  strong good one, at most 60.
- **Items** (`data/items/goods.json`): `ingredient` (a fresh plant, "a handful of yarrow"; keeps 4
  days), `dried_ingredient` ("a bundle of dried willow bark"; 180 days, three quarters strong),
  `mineral` ("a pouch of sulphur"; keeps). An item carries `ing`, `ingName` and `ingValue`; it stacks
  only with its own ingredient and is worth what the ingredient is.
- **The local flora** (`worker/lore.ts`, `localFlora`; the `flora` message): the plants of the region
  about a place, cached by the half degree (`Alchemist.localPlants`).
- **Gathering** (`Alchemist.gather`, through the camp's `herbs`): an hour's foraging that does not
  fail finds one to three handfuls (four from Herbalism 40) of the plants in season, weighted by how
  they are found (everywhere 6, common 4, in places 1.5, rare 0.4, the rarer more with skill). In
  winter, bark and fungus only. The generic healing herbs still come where the flora is not known.
- **Knowing** (`Alchemy` component: `known`, `tox`): Herbalism (plants) or Alchemy (minerals and
  parts) tells the first one to four effects as the item is looked at (`look`); eating tells the one
  felt. The inventory shows what is known and how strong ("easing (fair)"), and the journal has an
  Ingredients page.
- **Eating raw** (the inventory's "Eat it raw"; `eatRaw`): a minute; the toxin if it has one, else
  its strongest effect, at a fifth (dried, three quarters of that); half its toxicity. The effects
  at play (`apply`): wounds eased, bleeding slowed (as a bandage), pain eased, an illness fought,
  the gut emptied, infection lessened, toxicity drawn off, food, warmth and coolness, drowsiness and
  waking, moodlets (calm, courage, clear-headed, visions, raving, ill fortune), dark sight, the
  body's strength, a ward against curses, sickness (vomiting), a toxin's wound, numbness (slowed),
  and blistering.
- **Toxicity** (`tox`, `tick`): falls by a fifth an hour; thresholds 30, 60, 90 and 100, each times
  (1 + 0.04 per point of Constitution over 10): the stomach turns (now and then sick), sickness and
  weakness, senselessness (half an hour lost), death.
- **Drying** (game/preserving.ts): fresh herbs hang on the rack with meat and fish (the rack is
  offered with herbs alone), and dry in 12 hours of dry weather.
- **The apothecary** (screens/shop.ts, `Alchemist.wares`): an apothecary or a witch sells, each day,
  most of the minerals and some dried herbs of strong effect.
- **Tests:** `alchemy-test.ts`; the flora of the default world's towns checked against the
  ingredients (12 to 46 plants a region, every one an ingredient).

## Stage A2: brewing (decided 14 December 2026)

Decided: carried apparatus besides the alchemist's bench (the user, 14 December 2026).

- **Apparatus,** carried, each with its quality (poor to masterwork):
  - **mortar and pestle** (exists): needed for any brewing; its quality sets the potion's strength;
  - **alembic:** distils: lowers the toxicity and weakens the ill effects; and makes spirits of wine;
  - **retort:** strengthens the good effects;
  - **calcinator:** roasts the matter down: strengthens every effect, toxicity with it.
  The alembic, retort and calcinator need a fire beside the alchemist. They are sold by apothecaries
  and alchemists.
- **The alchemist's bench** (hired from an apothecary or an alchemist, as the other benches; free to
  the alchemists' guild): all four at fine quality, a fire and water, and the work a third quicker.
- **Bases:** **water** (a waterskin or water at hand) weakens the effects a little and the toxicity
  much (a draught); **spirits** strengthen the good effects and add toxicity and drink (a tincture).
  Oil waits for A3.
- **Brewing** (the brewing window, from the mortar in the inventory): two to four ingredients (a
  handful or a pouch each), a base, and an empty vial. An effect two or more ingredients share is
  drawn out: the mean of their strengths, a quarter more for each further one; an effect only one has
  is weakened to a quarter, and lost below half a point. Then the apparatus, the base and the roll
  (Alchemy against 20, and 5 for each ingredient, and the strongest effect's strength times 3). A
  failure is a cloudy brew that does nothing; a fumble wastes the ingredients and the vial. An
  hour, two thirds at a bench.
- **What brewing teaches:** every effect drawn out is learnt for each ingredient that has it; a brew
  once made is kept, and can be made again from the window.
- **The potion:** an item (a vial) with its effects and strengths, its base, its toxicity and its
  drink, named from its strongest effect and how strong ("a strong draught of mending", "a weak
  tincture of sleep"); the same brew stacks. Worth its effects. Drinking it gives each effect at its
  strength, its toxicity and its drink, and leaves the empty vial.
- **Drink:** **ale** (a jug), **wine** (a bottle) and **spirits** (a flask), sold at taverns, inns and
  markets; a tavern's tankard counts as ale. Drink builds drunkenness (0 to 100, falling by a tenth
  an hour): tipsy (bolder, a little worse at fine work), drunk (worse at everything but courage,
  unsteady), very drunk (much worse, slow, the stomach turns), and senseless (asleep where they fall).
  Potions' toxicity at its heights is still toxicity (A1).

### Stage A2, as built (14 December 2026)

- **Apparatus.** New items in `data/items/crafts.json`: the alembic, the retort, the calcinator, the empty vial (sold in tens) and the potion (`brew`). The mortar and pestle that already existed is the one piece a brew requires. The quality of each piece carried sets its factor (`APPARATUS_F` in `rules/brewing.ts`: poor 0.8, common 1, fine 1.15, masterwork 1.3); the best of each kind counts. The alembic, retort and calcinator count only with a fire beside the wanderer (a campfire, hearth, oven or brazier, or a lit camp fire).
- **The alchemist's bench.** `BENCHES.alchemist` in `rules/crafting.ts`, hired at an apothecary or alchemist (`BENCH_TRADES`). It gives every piece at fine quality, a fire and water, and brewing there takes two thirds of the time. Asking for the bench in conversation opens the brewing window instead of the crafting window.
- **The rules** (`rules/brewing.ts`): `drawOut` gathers each effect over the ingredients (dried at three quarters); an effect shared by n of them is their mean × (1 + 0.25·(n − 1)); one held by a single ingredient is a quarter of its strength and is dropped below 0.5. `brewFault` asks for two to four ingredients, each once, and a mortar. `brewDifficulty` is 20 + 5 per ingredient + 3 × the strongest effect. `brewPotion` applies the roll (fine ×1.2, near ×0.8, failure nothing), the calcinator (all effects and toxicity ×(1 + 0.15q)), the retort (good effects ×(1 + 0.25q)), the alembic (ill effects and toxicity ×(1 − 0.35q)) and the base: water ×0.9 with toxicity halved, spirits good effects ×1.2 with toxicity ×1.2 + 5 and 15 drink. Toxicity is 0.4 × the ingredients' toxicity. `potionName` gives "draught of warding", "strong tincture of mending"; `potionValue` prices it.
- **Brewing in play** (`Alchemist` in `game/alchemy.ts`): `apparatus()`, `brewables()`, `whyNotBrew()`, `forecast()` (the effects known of every ingredient that has them, the number unknown, the chance), `brew()` (an hour, or forty minutes at the bench; the Alchemy check; one of each ingredient, a portion of water from a skin or of spirits, and the vial; a fumble cracks the vial and wastes all; a failure goes cloudy and keeps the vial), the effects drawn out learnt of each ingredient that has them, and the brew kept in `Alchemy.brews` to make again (`brews()`). `drinkPotion()` applies each effect at its strength with the A1 `apply`, adds the toxicity and the drink, and gives back the empty vial. `distil()` turns a full bottle of wine into a flask of spirits over an hour and a half, with an alembic and a fire.
- **Potions as items.** `Item.potion` (`PotionData`: effects, base, toxicity, drink, name, plural, value) names the item, keeps like with like in a stack, and sets its value.
- **Drink.** Ale, wine and spirits in `data/items/provisions.json`. Drinking one from the inventory (`drinkFrom`) is a draught: its food and water, and drink (`DRINK_OF`: ale 10, wine 9, spirits 16). A tankard at the inn adds a draught of ale; drinking one's fill, three. Drunkenness (`Alchemy.drunk`, 0 to 100) falls ten an hour. Its stages (`DRUNK`): tipsy at 20 (+2 social, −3 crafting, archery and sleight), drunk at 45 (−8, social −3, walking ×1.15), very drunk at 70 (−15 to all, walking ×1.4, now and then sick), senseless at 90 (asleep where they stand for three hours). The modifiers are in `bodyMods`; the walking pace in the session's `loadSlow`.
- **Constitution and drink** (from play, 14 December 2026). The drink that goes to the head is scaled by `holdsDrink()`: 1 − 0.05 × (Constitution − 10), between one half and one and a half (Constitution 16 takes seven tenths, 5 takes a quarter more). The same factor speeds or slows sobering: ten an hour × (2 − the factor).
- **Dependence** (from play, 14 December 2026). A general habit, kept per substance (`Alchemy.dep`, `usedAt`, `withdrawal`; `SUBSTANCES` in `actors/components/alchemy.ts` has alcohol, and drugs will be added there). Each point of drink adds 0.12 dependence, half again when already drunk: a night's drinking adds three or four, and five drinks a day for a month brings addiction. It falls a point a day, two and a half once a day has passed without, so the worst takes about six weeks to pass. The stages (`DEPENDENCE`): a taste for it at 15, dependent at 50, addicted at 80. Withdrawal (`withdrawalAt`) begins after sixteen hours without at the least, eight when addicted: at a taste for it, a craving (mood −3); dependent, withdrawal (mood −6, the shakes −5 to physical and crafting skills, archery and sleight, −2 to the rest); addicted, after half a day more, severe withdrawal (mood −10, −12 and −6, and now and then a fit of the shakes and retching). A drink eases it at once. The modifiers are in `bodyMods`, the mood a moodlet (`crave-alcohol`), and the health window tells how drunk, how poisoned and how dependent the wanderer is (`bodyLines`). Tested in `scripts/brewing-test.ts`.
- **The window** (`screens/brewing.ts`, `views/BrewingView.vue`): the ingredients carried (keys 1 to 9), the base (W, S), the apparatus at hand, the forecast and the chance, Brew (Enter), the brews made before, and Distil. It opens from the mortar in the inventory ("Brew (Alchemy)") and from the alchemist's bench. A potion in the inventory has "Drink the potion".
- **Saved.** The brews kept and the drunkenness are in the `Alchemy` component; the first turn after loading does not count the time since the save.
- **Tests:** `scripts/brewing-test.ts` (the rules, brewing in play, the apparatus and the fire, distilling, drink and its stages, the save), in the chain after the alchemy test.

## Stage A3: poisons, oils and thrown things (design, 14 December 2026; built the same day, below)

- **Four poisons, each its own course** (in the body, `actors/health.ts`, so they work alike on the wanderer, on people and on beasts, and are told among the body's conditions):
  - **Blood poison** (the old snake venom is one): part of the dose at once, the rest spreading over an hour or two; thrown off slowly; enough kills.
  - **Gut poison** (the death cap, the blight mould, copper green, quicksilver): slow, spreading over three or four hours, as an illness does, with sickness and vomiting; slow to pass; enough kills.
  - **Nerve poison** (wolfsbane, hemlock, the nightshades, foxglove, yew, the fly agaric): the whole dose at once; it clumsies the hands and legs and, deep enough, stops the breath; it passes within hours.
  - **Paralysing venom** (the numbing effect: hemlock, the strangler vine, the desert rose, venom): at once; the body cannot move for some minutes, the mind still awake; it does not kill.
- **Which poison:** the poison effect of an ingredient has a type (`Ingredient.poison`: the deadly plants by what they are, minerals of the gut, venom of the blood); a brew's poison is the type with the most strength behind it. The sickening effect is a gut poison, numbing a paralysing one, raving a little nerve poison, and sleep on a blade a drowsing (a little paralysis).
- **Immunity** to each type, kept in the body: surviving a dose raises it (a quarter of the worst the poison reached, up to four fifths at most), and it fades by a twentieth a week. A dose is cut by the immunity. Drawing poison (the antidote effect) draws these poisons out too.
- **Oil, the third base:** a flask of lamp oil. An oil is not drunk. Its harmful effects go on a weapon (**Coat a weapon**): three blows of a blade, or a coat on a stack of up to ten arrows, bolts or throwing knives, one hit each; each hit that wounds delivers the oil's effects. Its kind effects are rubbed on the skin (**Rub it on**): their effects, and no toxicity.
- **Thrown things** (thrown with Throwing at a foe, as a stone is; they break where they land and burst there):
  - **A flask:** any potion thrown; its effects on the one struck and, at half, on those beside.
  - **A fire-pot:** a clay pot of lamp oil with a rag in its neck, lit as thrown: it bursts into flames over the tiles about it for some seconds, burning those in them.
  - **A black powder grenade:** a clay pot of black powder with a cord fuse: it bursts for two tiles about, with blast and sherds (worst at its heart), heard far off; beasts flee it and people come to see.
- **Black powder:** saltpetre, sulphur and charcoal ground together with a mortar (Alchemy, hard; a fumble flares in the face). Fire-pots and grenades are made in the brewing window too. New items: lamp oil, a clay pot, black powder, the fire-pot, the grenade.
- **The law:** two settlements in three forbid poison (a potion or oil whose harm is poison, or a weapon coated with one). The watch's search finds it as it finds stolen goods: it is taken, and **carrying poison** is on the record (a fine). **Poisoning** a person, seen, is a crime of its own beside the assault (a fine and days in the cells, doubled where the law is harsh); murder if they die.

### Stage A3, as built (14 December 2026)

- **The body** (`actors/health.ts`): the four poisons, each with its course, immunity built by
  surviving a dose and fading by a twentieth a week, and drawing poison (the antidote effect).
  Drunk or eaten, a poison effect gives its type (game/alchemy.ts).
- **Oils** (rules/oils.ts, game/oils.ts): lamp oil is the third base in the brewing window (O). An
  oil is not drunk; in the inventory it offers **Coat your ... with it** for each edged weapon (an
  edge, or a point that is more than its blunt end) and each stack of arrows, bolts or throwing
  blades carried (ten of a stack, the rest kept apart), and **Rub it on** (its kind effects at four
  fifths, with no toxicity). A coat holds the oil's harmful effects: three wounding blows on a
  blade, one hit on each missile; a bruise does not open the skin to it.
- **What a coat or a splash does in a body** (`deliver`, the same for the wanderer, people and
  beasts): a poison effect gives its type, 0.08 of a point of its strength a hit; sickening a gut
  poison (0.04), numbing a paralysing venom (0.12), sleep a drowsing (0.06), raving a nerve poison
  (0.03), blistering a burn; a thrown flask's kind effects (mending, staunching, drawing poison,
  cleansing) work too. Poisoning a person, where it is seen, is the crime of **poisoning**.
- **Thrown things** (game/fights.ts `shoot`, rules/ranged.ts `Shot.at`): a flask, a fire-pot and a
  grenade burst where they end (struck, landed, or broken on a wall short of the mark, which may
  be close to the thrower). A flask: its effects on the one struck, half on those beside. A
  fire-pot: a burn of 5 at its heart and 3 beside, then flames over the tiles about it for 20
  seconds (shown as fire there), 0.6 a second to anyone standing in them. A grenade: blast,
  sherds and, close in, a flash (24 at its heart, 13 a pace off, 5 two paces off), heard far off,
  beasts within 20 tiles fleeing. A fire-pot or a grenade wants a flame to light it: a light in
  hand or a fire beside (a second), or a flint (four).
- **Making** (the brewing window, Fire and powder): black powder from saltpetre, sulphur and
  charcoal with a mortar (Alchemy against 50, half an hour; a failure spoils it, a fumble flares in
  the face); a fire-pot from a clay pot, lamp oil and cloth (15, ten minutes); a grenade from a clay
  pot, black powder and cord (35, twenty minutes; a fumble flares over the hands).
- **The law** (world/law.ts): two settlements in three forbid poison (`forbidsPoison`, the same
  each time). The watch's search (game/reputation.ts) finds a potion or oil of poison, or a weapon
  coated with one, as it finds stolen goods: taken, and **carrying poison** on the record (a fine of
  25, by the law's harshness). **Poisoning**: a fine of 60 and six days in the cells, by the law's
  harshness; murder if they die.
- **Not yet:** missiles keep a coat through a miss but lose it on a hit; residents do not yet use
  oils or throw pots themselves; and a grenade's fuse bursts as it lands, without a delay.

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
